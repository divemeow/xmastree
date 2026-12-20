// 手势识别的调度：打开摄像头，按需加载旁边的模型文件，在后台线程里识别手上的关键点。
//
// 手势识别要用的东西有三样，体积一共十几 MB，所以不放进网页，而是放在网页旁边的
// 「xmastree-<版本号>-gesture-model.js」里。只有打开摄像头手势时才去读它；它不在时，其余功能照常使用。
//
// 为什么这样加载：
//   - 网页直接双击打开时，用 fetch 读旁边的文件会被浏览器拦下，用 <script> 标签加载则可以。
//   - 后台线程不能按地址去加载任何脚本，所以把它的源码（构建时放在主程序里）和模型的启动代码拼在一起，
//     作为一段源码交给它；模型的二进制数据直接递给它。
// 这两点都是在这台电脑的 Edge 里实际试出来的。
import { VERSION } from '../version.js';

// 后台线程的源码。构建时由 build.mjs 把打包好的代码填到这里。
const WORKER_SOURCE = __WORKER_SOURCE__;

// 每隔多久送去一帧画面去识别（毫秒）。上一帧还没识别完时不送新的，所以实际多快取决于识别本身：
// 用显卡算时每帧约 20 毫秒，用处理器时每帧约 110 毫秒。识别在后台线程里做，不影响主画面。
const FRAME_INTERVAL = 33;
// 送去识别的画面最宽多少像素。摄像头原来的画面直接送去识别，不缩小：缩小以后手上的关节看不清。
// 只有分辨率特别高的摄像头才限制一下，免得占内存。
const FRAME_LIMIT = 960;
// 后台线程最长等多久。第一次要编译识别引擎，慢的电脑上会久一些。
const READY_TIMEOUT = 30000;

// 摄像头打不开、手势识别启动不了时的各种原因。
export const CAMERA_REASONS = {
  unsupported: '这个浏览器不支持手势识别，请换用新版的 Chrome、Edge 或 Safari',
  blocked: '这个窗口不允许运行手势识别，这是它自己的安全限制。请在文件夹里双击网页文件，用 Edge 或 Chrome 打开，手势就可以用了',
  'no-model': `没有找到旁边的“xmastree-${VERSION}-gesture-model.js”，手势识别用不了。把它和网页放在同一个文件夹里就可以了`,
  'no-camera': '没有找到能用的摄像头。接上一个摄像头，或者看看是不是被别的程序占用了',
  denied: '摄像头的使用没有被允许。可以在浏览器地址栏旁边的权限设置里打开，再试一次',
  worker: '手势识别没有启动成功，请再试一次；还是不行的话，换用新版的浏览器',
};

// 失败时抛出的错误：code 是 CAMERA_REASONS 里的一个名字。
function fail(code, cause) {
  const error = new Error(code);
  error.code = code;
  if (cause) error.cause = cause;
  return error;
}

export function gestureSupported() {
  return Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof Worker === 'function' && typeof DecompressionStream === 'function' && typeof createImageBitmap === 'function';
}

// 这个窗口是否允许编译 WebAssembly。识别引擎是 WebAssembly 写的；有的软件自带预览窗口，会给里面的网页加上
// 安全限制，不允许运行它。这时无论怎么重试都启动不了，要直接告诉用户换一个地方打开。
export function wasmBlocked() {
  if (typeof WebAssembly !== 'object' || typeof WebAssembly.Module !== 'function') return true;
  try {
    new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
    return false;
  } catch (error) {
    return true;
  }
}

// 这个窗口是否允许启动后台线程。识别要在后台线程里做，有的窗口同样不允许。结果只查一次。
let workerChecked = null;
export function workerBlocked() {
  if (!workerChecked) {
    workerChecked = new Promise((resolve) => {
      try {
        const worker = new Worker(URL.createObjectURL(new Blob(['self.postMessage(1)'], { type: 'text/javascript' })));
        const done = (blocked) => {
          clearTimeout(timer);
          worker.terminate();
          resolve(blocked);
        };
        // 超时不代表这个窗口不允许：电脑正忙的时候，后台线程可能只是启动得慢。真正不允许的窗口会直接报错
        // （下面的 onerror，或者上面创建时的异常）。万一线程确实起不来，正式启动识别时还有一道超时，会给出“没有启动成功”的说明。
        const timer = setTimeout(() => done(false), 2500);
        worker.onmessage = () => done(false);
        worker.onerror = () => done(true);
      } catch (error) {
        resolve(true);
      }
    });
  }
  return workerChecked;
}

// 读出模型文件，把其中压缩过的三样东西解开：识别引擎的启动代码、识别引擎本身、手部模型。
async function loadModel() {
  if (!window.XMAS_HAND_MODEL) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = encodeURI(`./xmastree-${VERSION}-gesture-model.js`);
      script.onload = resolve;
      script.onerror = () => reject(fail('no-model'));
      document.head.appendChild(script);
    });
  }
  if (!window.XMAS_HAND_MODEL) throw fail('no-model');
  return window.XMAS_HAND_MODEL;
}

async function inflate(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// 把用户拒绝授权、找不到摄像头这些情况区分开，各自说明原因。
function openCamera() {
  return navigator.mediaDevices
    .getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false })
    .catch((error) => {
      const name = error && error.name;
      throw fail(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'no-camera', error);
    });
}

// video 是页面上一个不显示出来的 <video>，摄像头的画面放在里面。
export function createTracker(video) {
  let stream = null;
  let worker = null;
  let frameWidth = 0;
  let frameHeight = 0;
  let workerUrl = null;
  let timer = 0;
  let ready = false;
  let running = false;
  let busy = false;
  let lastTime = -1;
  let onResult = null;
  let onError = null;
  // 每次开始或停止一次识别都换一个编号。start() 中途有好几步要等待（读模型、开摄像头、起后台线程），
  // 用户可能正好在等的时候点了“关”：这时 stop() 把编号换掉，还在等待中的 start() 发现编号变了，
  // 就把已经拿到的东西收拾干净直接退出，不再把摄像头重新点亮。
  let session = 0;
  // 等待后台线程准备好时，用它在中途停止时立刻结束等待，而不是干等到超时。
  let bootCancel = null;

  function release() {
    running = false;
    ready = false;
    session++;
    clearTimeout(timer);
    if (bootCancel) {
      const cancel = bootCancel;
      bootCancel = null;
      cancel();
    }
    if (worker) {
      worker.terminate();
      worker = null;
    }
    if (workerUrl) {
      URL.revokeObjectURL(workerUrl);
      workerUrl = null;
    }
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
    video.srcObject = null;
    busy = false;
  }

  function tick() {
    timer = setTimeout(tick, FRAME_INTERVAL);
    // 页面在后台时不识别，回到前台再接着来。上一帧还没识别完时也不送新的。
    if (!running || document.hidden || busy) return;
    // 摄像头还没有送来新的画面时不重复识别。
    if (video.currentTime === lastTime) return;
    lastTime = video.currentTime;
    busy = true;
    const shrink = frameWidth > FRAME_LIMIT ? { resizeWidth: FRAME_LIMIT, resizeHeight: Math.round((FRAME_LIMIT * frameHeight) / frameWidth) } : undefined;
    createImageBitmap(video, shrink)
      .then((bitmap) => {
        if (!worker) {
          bitmap.close();
          return;
        }
        worker.postMessage({ type: 'frame', bitmap, time: performance.now() }, [bitmap]);
      })
      .catch(() => {
        busy = false;
      });
  }

  // 启动后台线程，等它把识别引擎准备好。
  function boot(parts) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(giveUp);
        bootCancel = null;
        if (error) reject(error);
        else resolve();
      };
      const giveUp = setTimeout(() => finish(fail('worker')), READY_TIMEOUT);
      // 中途被停止时（release 会调它），立刻结束这里的等待，别让调用方干等到超时。
      bootCancel = () => finish(fail('worker'));
      workerUrl = URL.createObjectURL(new Blob([WORKER_SOURCE, '\n', new TextDecoder().decode(parts.loader)], { type: 'text/javascript' }));
      worker = new Worker(workerUrl);
      worker.onmessage = (event) => {
        const message = event.data;
        if (message.type === 'ready') {
          ready = true;
          tracker.device = message.device || null;
          finish();
        } else if (message.type === 'result') {
          busy = false;
          if (running) onResult?.(message.landmarks, message.score, message.spent);
        } else if (message.type === 'device') {
          // 识别中途从显卡换成了处理器。这一帧被丢掉了：也把 busy 放下来，下一帧才能继续送去识别，
          // 不然识别会一直停着，面板里却什么都没有说。
          tracker.device = message.device;
          busy = false;
        } else if (message.type === 'error') {
          // 准备阶段出错就放弃；识别途中出错则关掉摄像头并说明原因。
          if (ready) tracker.abort(message.message);
          else finish(fail('worker', message.message));
        }
      };
      worker.onerror = (event) => {
        finish(fail('worker', event.message));
      };
      // 二进制数据交出去以后，主程序这边就不再占着它了。
      worker.postMessage({ type: 'init', wasm: parts.wasm, model: parts.model }, [parts.wasm.buffer, parts.model.buffer]);
    });
  }

  const tracker = {
    get running() {
      return running;
    },
    // 识别现在用显卡算（'GPU'）还是用处理器算（'CPU'）。
    device: null,
    // 摄像头画面的宽高比。关键点的位置是相对于画面宽高的比例，量手上的距离时要把它算进去。
    get aspect() {
      return frameWidth && frameHeight ? frameWidth / frameHeight : 4 / 3;
    },
    // 打开摄像头并开始识别。每识别完一帧调用一次 onResult（没有识别到手时参数是 null）。
    // 打开不成功时抛出错误，错误的 code 对应 CAMERA_REASONS 里的一条说明。
    async start(resultHandler, errorHandler) {
      if (running) return;
      onResult = resultHandler;
      onError = errorHandler;
      const my = ++session;
      if (!gestureSupported()) throw fail('unsupported');
      // 先确认这个窗口允许运行手势识别，再去打开摄像头：不允许的话，摄像头亮着也没有用。
      if (wasmBlocked()) throw fail('blocked');
      if (await workerBlocked()) throw fail('blocked');
      if (session !== my) return;
      // 先读模型文件，再去打开摄像头。模型文件不在时就不去打开摄像头了：没有它，摄像头开着也没有用。
      const parts = await loadModel();
      if (session !== my) return;
      const [loader, wasm, model, camera] = await Promise.all([inflate(parts.loader), inflate(parts.wasm), inflate(parts.model), openCamera()]);
      if (session !== my) {
        // 等待期间被关掉了：把刚拿到的摄像头停掉，别让它一直亮着。
        for (const track of camera.getTracks()) track.stop();
        return;
      }
      stream = camera;
      video.srcObject = stream;
      try {
        await video.play();
      } catch (error) {
        if (session !== my) return;
        release();
        throw fail('no-camera', error);
      }
      // 等摄像头送来第一帧画面。
      for (let i = 0; i < 100 && !video.videoWidth; i++) {
        if (session !== my) {
          release();
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (session !== my) {
        release();
        return;
      }
      if (!video.videoWidth) {
        release();
        throw fail('no-camera');
      }
      frameWidth = video.videoWidth;
      frameHeight = video.videoHeight;
      try {
        await boot({ loader, wasm, model });
      } catch (error) {
        // 启动途中被关掉了：安静地退出，不再报“没有启动成功”。
        if (session !== my) return;
        release();
        throw error;
      }
      if (session !== my) {
        release();
        return;
      }
      lastTime = -1;
      running = true;
      tick();
    },
    stop() {
      release();
      onResult = null;
      onError = null;
    },
    // 识别中途出了错：关掉摄像头，并说明原因。
    abort(cause) {
      if (!running) return;
      release();
      onError?.(fail('worker', cause));
    },
  };
  return tracker;
}
