// 手势识别的后台线程：MediaPipe 的手部关键点识别在这里运行，主画面不会被识别的耗时卡住。
//
// 这个文件由 build.mjs 单独打包成一段文本，放在主程序里。网页打开摄像头时，主程序把它和
// 识别引擎的启动代码拼在一起，启动一个后台线程（见 tracker.js）。
// 这样做是因为网页直接双击打开时，后台线程不能按地址去加载任何脚本，只能运行交给它的源码。
import { HandLandmarker } from '@mediapipe/tasks-vision';

// 找手的判定标准。默认的 0.5 偏严，手离镜头远一些或者握着拳时常常找不到；放宽到 0.25 以后，
// 正对着镜头的拳头和远一些的手都能找到，手在画面里时的稳定性在十几种手部照片上核对过。
const DETECT = 0.1;
let landmarker = null;
// 识别用显卡算还是用处理器算。能用的显卡快得多：实测每帧 19 毫秒左右，用处理器要 110 毫秒以上，手势会慢半拍。
// 有的电脑不支持，或者显卡驱动有问题，那就退回用处理器。
let device = null;
// 上一帧有没有手被跟着。没有的时候，每换一帧就换一种远近去找手。
let tracking = false;
let level = 0;

// 找手时轮流试的三种画面：原样；把画面中间的一块放大到整幅（手离镜头比较远时用）；
// 把整幅画面缩小以后摆在中间（手离镜头比较近时用）。
// 识别引擎找手掌时，对手在画面里占多大一块是有偏好的：占得太大或者太小，都可能找不到，握着的手尤其明显。
// 所以找不到手时换一换远近再找；找到以后就固定用这一种，直到手跟丢了为止。三种画面轮流一遍只要三帧。
const SCALES = [1, 1.65, 0.62];
let canvas = null;
let context = null;

// MediaPipe 会往控制台写几条无害的提示。它们只在打开摄像头时出现，但看起来像出了错，
// 所以在这个线程里把这几条拦下，其余的照常输出。
const QUIET = /gl_context\.cc|inference_feedback_manager|landmark_projection_calculator|XNNPACK delegate/;
for (const name of ['warn', 'error']) {
  const original = console[name].bind(console);
  console[name] = (...args) => {
    if (args.some((item) => typeof item === 'string' && QUIET.test(item))) return;
    original(...args);
  };
}

const reply = (message, transfer) => self.postMessage(message, transfer || []);

// 按比例改变一帧画面里手的大小。factor 大于 1 时截取画面中间的一块，放大到整幅；
// 小于 1 时把画面缩小后摆在中间，四周填上灰色。画面的大小始终和摄像头送来的一样。
function rescale(bitmap, factor) {
  if (!canvas) {
    canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    context = canvas.getContext('2d');
  } else if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
  }
  const width = bitmap.width;
  const height = bitmap.height;
  if (factor > 1) {
    const side = width / factor;
    const tall = height / factor;
    context.drawImage(bitmap, (width - side) / 2, (height - tall) / 2, side, tall, 0, 0, width, height);
  } else {
    context.fillStyle = '#808080';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, (width * (1 - factor)) / 2, (height * (1 - factor)) / 2, width * factor, height * factor);
  }
  return canvas;
}

// 在改变过远近的画面里量出的位置，换算回摄像头原来的画面。缩放都是围绕画面中心进行的。
const restore = (value, factor) => Math.min(1, Math.max(0, 0.5 + (value - 0.5) / factor));

// 识别引擎要靠“加载脚本”启动。那份脚本已经接在这段源码的后面，启动时它把自己登记成 self.ModuleFactory。
// 引擎本身的二进制不按地址下载，而是放进 self.Module 的 wasmBinary 里直接交给它。
// 这两点用到了识别库 0.10.21 版内部的做法；升级识别库以后要重新确认这里还能用。
let engine = null;
async function init({ wasm, model }) {
  if (typeof self.ModuleFactory !== 'function') throw new Error('loader');
  engine = { wasm, model };
  // 先试显卡，不行再用处理器。两种都用不了时，把最后一次的报错交出去。
  await build('GPU').catch(() => build('CPU'));
}

async function build(kind) {
  const previous = landmarker;
  landmarker = null;
  let made;
  // 引擎每次启动都要重新拿一遍它的二进制（见上面 init 前面的说明）。
  self.Module = { wasmBinary: engine.wasm };
  try {
    made = await HandLandmarker.createFromOptions(
      { wasmBinaryPath: '' },
      { baseOptions: { modelAssetBuffer: engine.model, delegate: kind }, runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: DETECT, minHandPresenceConfidence: DETECT, minTrackingConfidence: 0.3 },
    );
  } finally {
    self.Module = undefined;
  }
  previous?.close();
  landmarker = made;
  device = kind;
  tracking = false;
}

self.onmessage = async (event) => {
  const message = event.data;
  try {
    if (message.type === 'init') {
      await init(message);
      reply({ type: 'ready', device });
      return;
    }
    if (message.type === 'frame') {
      const started = performance.now();
      let landmarks = null;
      let factor = 1;
      let confidence = 0;
      if (landmarker) {
        if (!tracking) level = (level + 1) % SCALES.length;
        factor = SCALES[level];
        // 送去识别的是摄像头原来的画面（不缩小）：手在画面里占的地方本来就不大，缩小以后引擎看不清手指的关节。
        const picture = factor === 1 ? message.bitmap : rescale(message.bitmap, factor);
        let result;
        try {
          result = landmarker.detectForVideo(picture, message.time);
        } catch (error) {
          // 显卡模式用着用着出错（比如显卡驱动的问题）：换回处理器接着用，这一帧丢掉不要紧。
          if (device !== 'GPU') throw error;
          await build('CPU');
          reply({ type: 'device', device });
          message.bitmap.close();
          return;
        }
        const hand = result.landmarks[0];
        tracking = Boolean(hand);
        confidence = hand ? result.handednesses[0][0].score : 0;
        // 21 个点，每个点三个数（x、y、z），都是相对于摄像头画面宽高的比例。
        if (hand) landmarks = hand.map((point) => [restore(point.x, factor), restore(point.y, factor), point.z]);
      }
      // 输入的画面用完就关掉，显存和内存不会越积越多。
      message.bitmap.close();
      reply({ type: 'result', landmarks, score: confidence, spent: performance.now() - started, device });
    }
  } catch (error) {
    reply({ type: 'error', message: String((error && error.message) || error) });
  }
};
