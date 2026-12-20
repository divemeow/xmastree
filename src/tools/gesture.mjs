// 核对摄像头手势：在真实的 Edge 里打开摄像头手势，核对识别结果、三种手势各自触发的效果，
// 以及摄像头用不了、这个窗口不允许运行时的各种情况。
// 用法：node tools/gesture.mjs
//
// 摄像头的画面用浏览器自带的模拟摄像头。要核对“认得对不对”，需要把手部照片做成模拟摄像头的画面，
// 放在系统临时目录下的 xmastree-build/hand/<名字>.mjpeg，另外把用识别库从照片里取出的关键点放在
// 同一目录的 fixtures.jsonl 里（照片不在项目里）。有这些材料时一并核对，没有时跳过对应的部分。
// 依赖本机已安装的 playwright 和 Edge；截图输出到系统临时目录下的 xmastree-build/v5/shots。
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import http from 'node:http';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const version = (await import(pathToFileURL(path.join(here, '..', 'src', 'version.js')).href)).VERSION;
const product = path.resolve(here, '..', '..', 'release', `xmastree-${version}.html`);
// 默认检查「release」里的成品；设置环境变量 XMAS_HTML 可以改成别的文件。
const url = process.env.XMAS_HTML || pathToFileURL(product).href;
const model = path.resolve(here, '..', '..', 'release', `xmastree-${version}-gesture-model.js`);
const shots = path.join(os.tmpdir(), 'xmastree-build', 'v5', 'shots');
const frames = path.join(os.tmpdir(), 'xmastree-build', 'hand');
fs.mkdirSync(shots, { recursive: true });

const results = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function record(name, pass, detail) {
  results.push({ name, pass });
  console.log(`${pass ? '通过' : '失败'}  ${name}${detail ? `  （${detail}）` : ''}`);
}
const has = (name) => fs.existsSync(path.join(frames, `${name}.mjpeg`));
const live = (name) => (has(name) ? path.join(frames, `${name}.mjpeg`) : undefined);
const base = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];

// 打开一个页面并打开手势。frame 是模拟摄像头画面的文件；pageUrl 不传时打开成品。
async function open(context, pageUrl = url) {
  const tab = await context.newPage();
  const errors = [];
  tab.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(`${message.type()}: ${message.text().slice(0, 300)}`);
  });
  tab.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await tab.goto(pageUrl);
  await tab.waitForFunction(() => Boolean(window.__xmastree), null, { timeout: 60000 });
  await wait(4200);
  await tab.click('#btn-gesture');
  await tab.click('[data-camera="on"]');
  return { tab, errors };
}

const cameraState = (tab) =>
  tab.evaluate(() => ({
    running: window.__xmastree.gesture.running,
    status: document.getElementById('gesture-status').textContent,
    reason: document.getElementById('gesture-reason').textContent,
    row: document.querySelector('.gestures li.is-now')?.getAttribute('data-gesture') || '',
    switch: document.querySelector('[data-camera="on"]').getAttribute('aria-pressed'),
    switchDisabled: document.querySelector('[data-camera="on"]').disabled,
  }));

// 不经过摄像头，直接把一组关键点送去识别。seconds 是模拟的时长；时间一直往前走，每一段都从上一段结束的地方接着算。
const feed = (tab, points, seconds) =>
  tab.evaluate(
    async ([data, milliseconds]) => {
      const start = Math.max(performance.now(), window.__feedClock || 0);
      window.__feedClock = start + milliseconds + 140;
      for (let now = 0; now <= milliseconds; now += 66) {
        window.__xmastree.gesture.feed(data, start + now);
        await new Promise((resolve) => setTimeout(resolve, 4));
      }
      window.__xmastree.gesture.feed(null, start + milliseconds + 70);
    },
    [points, seconds * 1000],
  );

// 等到树的散开程度到达 target（或者超时），返回最后的程度。
async function settledScatter(tab, target) {
  await tab.waitForFunction((value) => Math.abs(window.__xmastree.scatter() - value) < 0.001, target, { timeout: 8000 }).catch(() => {});
  return tab.evaluate(() => Math.round(window.__xmastree.scatter() * 100) / 100);
}

async function run() {
  record('成品旁边有手势模型文件', fs.existsSync(model), path.basename(model));

  // ---------- 打开、关闭、页面上不出现摄像头画面 ----------
  {
    const browser = await chromium.launch({ channel: 'msedge', headless: true, args: base });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const { tab, errors } = await open(context);
    // 引擎准备好以后，第一帧识别还要几秒钟（用显卡时要先编译着色器），这几秒里状态一直是“正在加载手势识别”。
    await tab.waitForFunction(() => window.__xmastree.gesture.running, null, { timeout: 30000 });
    const loading = await cameraState(tab);
    record('点“开”以后，第一帧识别出来之前显示“正在加载手势识别”', loading.status === '正在加载手势识别', `状态“${loading.status}”`);
    await tab.waitForFunction(() => (window.__xmastree.gesture.recent || []).length > 0, null, { timeout: 30000 });
    record('第一帧识别出来以后，状态换成提示', (await cameraState(tab)).status === '把手举到摄像头前', `状态“${(await cameraState(tab)).status}”`);
    await wait(1500);
    const state = await cameraState(tab);
    record('打开手势面板、点“开”以后摄像头开始工作', state.running === true && state.switch === 'true', `状态“${state.status}”`);
    record('摄像头画面里没有手时，提示把手举到摄像头前', state.status.includes('把手举到摄像头前'), `状态“${state.status}”`);
    const shown = await tab.evaluate(() => {
      const video = document.getElementById('camera');
      return {
        noPreview: !document.getElementById('gesture-preview') && !document.querySelector('.camera-float'),
        noCursor: !document.getElementById('hand-cursor'),
        videoHidden: video.hidden || getComputedStyle(video).display === 'none' || video.getBoundingClientRect().width === 0,
        canvases: Array.from(document.querySelectorAll('canvas')).map((canvas) => canvas.id).join(),
      };
    });
    record('页面上不显示摄像头的画面，也没有跟着手走的光标', shown.noPreview && shown.noCursor && shown.videoHidden && shown.canvases === 'scene', JSON.stringify(shown));
    record('手势面板里只有摄像头开关、状态和三种手势的说明', await tab.evaluate(() => !document.getElementById('input-gesture-text') && !document.getElementById('btn-learn') && !document.getElementById('range-gestureSensitivity') && document.querySelectorAll('.gestures li').length === 3 && ['fist', 'open', 'ok'].every((name, index) => document.querySelectorAll('.gestures li')[index].getAttribute('data-gesture') === name)), '');
    // 识别放在后台线程里，主画面的帧率不应该受影响。画面静止时页面自己把帧率限制在每秒 60 帧左右。
    // 刚打开摄像头的头几秒里，显卡在为识别编译着色器，画面会慢一些。等它过去，再量稳定下来以后的帧率。
    await tab.waitForFunction(() => window.__xmastree.stats().fps >= 40, null, { timeout: 15000 }).catch(() => {});
    const fps = (await tab.evaluate(() => window.__xmastree.stats())).fps;
    record('摄像头开着时画面依然流畅（帧率不低于 40）', fps >= 40, `${fps} 帧/秒`);
    record('摄像头开着时页面不发任何网络请求', (await tab.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name).filter((name) => !name.startsWith('file:')))).length === 0, '');
    await tab.screenshot({ path: path.join(shots, 'gesture-panel.png') });
    await tab.click('#btn-close-gesture');
    await wait(400);
    const closed = await tab.evaluate(() => ({ running: window.__xmastree.gesture.running, float: Boolean(document.querySelector('.camera-float')), live: document.getElementById('btn-gesture').classList.contains('is-live'), panel: document.getElementById('panel-gesture').hidden }));
    record('收起手势面板以后摄像头继续识别，画面上不多出任何东西', closed.running && !closed.float && closed.live && closed.panel, JSON.stringify(closed));
    await tab.click('#btn-gesture');
    await tab.click('[data-camera="off"]');
    await wait(300);
    record('点“关”以后摄像头停下来', (await cameraState(tab)).running === false);
    await tab.click('[data-camera="on"]');
    await wait(3000);
    record('关掉以后还能再打开', (await cameraState(tab)).running === true);
    // 启动还没完成就点“关”（V0.0.6 的回归核对）：摄像头要真的停下来、画面流也放掉，之后还能再打开。
    await tab.click('[data-camera="off"]');
    await wait(500);
    await tab.click('[data-camera="on"]');
    // 不等它启动完就点“关”：启动要经过好几步等待，紧接着的这次点按一定落在启动的中途。
    await tab.click('[data-camera="off"]');
    await wait(900);
    const midBoot = await tab.evaluate(() => ({ running: window.__xmastree.gesture.running, stream: Boolean(document.getElementById('camera').srcObject) }));
    record('启动还没完成就点“关”：摄像头停下来，画面流也放掉', midBoot.running === false && midBoot.stream === false, JSON.stringify(midBoot));
    await tab.click('[data-camera="on"]');
    await tab.waitForFunction(() => window.__xmastree.gesture.running, null, { timeout: 30000 });
    record('中途关掉以后再打开：照常运行', (await cameraState(tab)).running === true, '');
    record('开关摄像头的过程中控制台没有报错和警告', errors.length === 0, errors.join('；'));
    await browser.close();
  }

  // ---------- 摄像头画面里是一只张开的手：树散开 ----------
  if (live('open2-s45')) {
    const browser = await chromium.launch({ channel: 'msedge', headless: true, args: [...base, `--use-file-for-fake-video-capture=${live('open2-s45')}`] });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const { tab, errors } = await open(context);
    const state = await (async () => {
      let last;
      for (let i = 0; i < 40; i++) {
        await wait(250);
        last = await cameraState(tab);
        if (last.status.includes('张开手掌') && !last.status.includes('试试')) break;
      }
      return last;
    })();
    record('摄像头画面里是张开的手掌：认出“张开手掌”', state.status.includes('张开手掌') && !state.status.includes('试试'), `状态“${state.status}”`);
    record('手势说明里“张开手掌”那一行亮起来', state.row === 'open', `亮起的是“${state.row}”`);
    record('张开手掌以后圣诞树散开，悬浮在空中', (await settledScatter(tab, 1)) === 1, `散开的程度 ${await tab.evaluate(() => window.__xmastree.scatter())}`);
    await tab.click('#btn-close-gesture');
    await wait(300);
    await tab.screenshot({ path: path.join(shots, 'gesture-scattered.png') });
    record('这一过程中控制台没有报错和警告', errors.length === 0, errors.join('；'));
    await browser.close();
  } else {
    record('（没有手部照片，跳过“摄像头画面里是张开的手掌”的核对）', true, `把照片做成 ${path.join(frames, 'open2-s45.mjpeg')} 就能核对`);
  }

  // ---------- 摄像头画面里只有一张脸：不能被当成手 ----------
  if (live('face3x95') && live('face4x60')) {
    for (const name of ['face3x95', 'face4x60']) {
      const browser = await chromium.launch({ channel: 'msedge', headless: true, args: [...base, `--use-file-for-fake-video-capture=${live(name)}`] });
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const { tab } = await open(context);
      // 第一帧识别出来以前，状态一直是“正在加载手势识别”。等它出来、再让判定跑一会儿，然后看状态。
      await tab.waitForFunction(() => (window.__xmastree.gesture.recent || []).length > 0, null, { timeout: 30000 });
      await wait(2500);
      const state = await cameraState(tab);
      record(`摄像头画面里只有一张脸（${name}）：不会被当成手，树保持原样`, state.status.includes('把手举到摄像头前') && (await tab.evaluate(() => window.__xmastree.scatter())) === 0, `状态“${state.status}”`);
      await browser.close();
    }
  } else {
    record('（没有人脸照片，跳过“脸不会被当成手”的核对）', true, '');
  }

  // ---------- 用关键点逐个核对三种手势 ----------
  {
    const samples = fs.existsSync(path.join(frames, 'fixtures.jsonl'))
      ? fs.readFileSync(path.join(frames, 'fixtures.jsonl'), 'utf8').split('\n').flatMap((line) => {
          try {
            return [JSON.parse(line)];
          } catch (error) {
            return [];
          }
        })
      : [];
    const sample = (name) => samples.find((item) => item.name === name)?.landmarks || null;
    if (sample('open1') && sample('fist2') && sample('ok1')) {
      const args = [...base];
      if (live('open1')) args.push(`--use-file-for-fake-video-capture=${live('open1')}`);
      const browser = await chromium.launch({ channel: 'msedge', headless: true, args });
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const { tab, errors } = await open(context);
      await wait(4000);
      // 后面的核对直接送关键点，先把摄像头关掉，免得两种来源混在一起。
      await tab.click('[data-camera="off"]');
      await wait(400);

      // 先让手“热身”一下：刚出现在画面里时要连续认出若干帧，才开始判断手势。
      await feed(tab, sample('open1'), 0.8);
      await settledScatter(tab, 1);
      await feed(tab, sample('fist2'), 0.5);
      record('再握拳：散开的东西合拢，圣诞树恢复原样', (await settledScatter(tab, 0)) === 0, `散开的程度 ${await tab.evaluate(() => window.__xmastree.scatter())}`);
      record('握拳不到一秒：不会进入展示，界面照常显示', await tab.evaluate(() => !document.body.classList.contains('is-quiet')), '');
      await feed(tab, null, 0.8);

      // 手离开画面时，树保持当时的样子。
      await feed(tab, sample('open1'), 1.4);
      record('张开手掌保持一小会儿：圣诞树散开', (await settledScatter(tab, 1)) === 1, `散开的程度 ${await tab.evaluate(() => window.__xmastree.scatter())}`);
      await feed(tab, null, 1);
      record('手离开画面时，树保持散开的样子', (await tab.evaluate(() => window.__xmastree.scatter())) >= 0.999, `散开的程度 ${await tab.evaluate(() => window.__xmastree.scatter())}`);
      await feed(tab, sample('fist2'), 0.9);
      await settledScatter(tab, 0);

      // 握拳保持一秒：进入展示。
      record('平时界面是显示着的', await tab.evaluate(() => !document.body.classList.contains('is-quiet')), '');
      await feed(tab, sample('fist2'), 1.5);
      record('握拳保持一秒：进入展示，界面全部收起', await tab.evaluate(() => document.body.classList.contains('is-quiet')), '');
      await tab.keyboard.press('h');
      await wait(300);
      record('展示的时候按 H 键：界面回来', await tab.evaluate(() => !document.body.classList.contains('is-quiet')), '');
      // 展示里面：张开手掌散开，握拳合拢。
      await tab.evaluate(() => window.__xmastree.state.set('hideUi', true));
      await feed(tab, sample('open1'), 1.4);
      const inShow = await settledScatter(tab, 1);
      await tab.screenshot({ path: path.join(shots, 'gesture-scattered.png') });
      await feed(tab, sample('fist2'), 1.4);
      record('展示里面张开手掌让树散开，握拳让它合拢', inShow === 1 && (await settledScatter(tab, 0)) === 0, `散开的程度 ${inShow}`);
      await tab.keyboard.press('h');
      await wait(300);

      // OK：固定的祝福语。
      await feed(tab, sample('ok1'), 1.4);
      const blessing = await tab.evaluate(() => (document.getElementById('blessing').hidden ? '' : document.getElementById('blessing-text').textContent));
      record('做 OK 手势：显示固定的那句祝福', blessing === '圣诞快乐，愿你被温柔以待！', `显示的是“${blessing}”`);
      record('做 OK 手势时树不会散开', (await tab.evaluate(() => window.__xmastree.scatter())) === 0, '');
      await tab.screenshot({ path: path.join(shots, 'gesture-blessing.png') });

      // 手贴着画面的下沿：把手缩小一半，让手腕正好落在画面的最下面一条边上（坐在电脑前抬手时常见的样子）。
      const wrist = sample('open1')[0];
      const atEdge = sample('open1').map(([x, y, z]) => [0.5 + (x - wrist[0]) * 0.5, 1 + (y - wrist[1]) * 0.5, z]);
      await feed(tab, atEdge, 0.6);
      const edgeState = await tab.evaluate(() => ({ status: document.getElementById('gesture-status').textContent, scatter: window.__xmastree.scatter() }));
      record('手贴着画面下沿、手腕在画面外时：面板里提醒把手抬高一点，树不会散开', edgeState.status.includes('把手再抬高一点') && edgeState.scatter === 0, `状态“${edgeState.status}”`);
      await feed(tab, null, 2.2);
      record('贴着边的手离开画面一会儿以后：提醒收起', (await cameraState(tab)).status === '把手举到摄像头前', `状态“${(await cameraState(tab)).status}”`);
      // 面板开着就先收起来（前面有的检查已经把它收起来了）。
      if (await tab.evaluate(() => !document.getElementById('panel-gesture').hidden)) {
        await tab.click('#btn-close-gesture');
        await wait(500);
      }
      await feed(tab, atEdge, 0.6);
      const note = await tab.evaluate(() => (document.body.classList.contains('has-toast') ? document.getElementById('toast').textContent : ''));
      record('手势面板收起来时手贴着画面边缘：页面上出现一条提示', note.includes('把手再抬高一点'), note);
      record('触发手势的过程中控制台没有报错和警告', errors.length === 0, errors.join('；'));
      await browser.close();
    } else {
      record('（没有关键点样本，跳过三种手势的逐个核对）', true, `把样本放到 ${path.join(frames, 'fixtures.jsonl')} 就能核对`);
    }
  }

  // ---------- 摄像头用不了的情况 ----------
  {
    // 没有允许使用摄像头。
    const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-fake-device-for-media-stream'] });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const { tab } = await open(context);
    await wait(2500);
    const state = await cameraState(tab);
    record('没有允许使用摄像头时：说明原因，摄像头显示为关着，树照常显示', !state.running && state.switch === 'false' && state.reason.length > 0 && (await tab.evaluate(() => window.__xmastree.stats().ornaments)) === 84, `说明“${state.reason}”`);
    record('这时其他操作照常可用', await tab.evaluate(async () => {
      window.__xmastree.state.set('theme', 'ice');
      return window.__xmastree.state.get('theme') === 'ice';
    }), '');
    await browser.close();
  }
  {
    // 手势模型文件不在网页旁边：把网页单独复制到一个空的文件夹里打开。
    const alone = path.join(os.tmpdir(), 'xmastree-build', 'v5', 'alone');
    fs.mkdirSync(alone, { recursive: true });
    const copy = path.join(alone, path.basename(product));
    fs.copyFileSync(product, copy);
    const browser = await chromium.launch({ channel: 'msedge', headless: true, args: base });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(pathToFileURL(copy).href);
    await page.waitForFunction(() => Boolean(window.__xmastree), null, { timeout: 60000 });
    await page.click('#btn-gesture');
    await page.click('[data-camera="on"]');
    await wait(2500);
    const state = await page.evaluate(() => ({ running: window.__xmastree.gesture.running, reason: document.getElementById('gesture-reason').textContent }));
    record('手势模型文件不在旁边时：说明需要哪一个文件，不打开摄像头', !state.running && state.reason.includes(`xmastree-${version}-gesture-model.js`), `说明“${state.reason}”`);
    record('这时其余功能照常', await page.evaluate(async () => {
      window.__xmastree.state.set('ornament', 'bauble');
      return window.__xmastree.stats().ornaments === 84;
    }), '');
    record('模型文件不在旁边时控制台没有脚本报错', errors.length === 0, errors.join('；'));
    await browser.close();
  }
  {
    // 窗口不允许运行 WebAssembly 和后台线程（软件自带的预览窗口会这样）。
    // 用一个带同样限制的本地服务器打开网页来模拟。
    const server = http.createServer((request, response) => {
      const name = decodeURIComponent(request.url.split('?')[0]).slice(1) || path.basename(product);
      const file = path.join(path.dirname(product), name);
      if (!fs.existsSync(file)) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { 'Content-Type': name.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8', 'Content-Security-Policy': "script-src 'self' 'unsafe-inline'" });
      fs.createReadStream(file).pipe(response);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const browser = await chromium.launch({ channel: 'msedge', headless: true, args: base });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/${encodeURIComponent(path.basename(product))}`);
    await page.waitForFunction(() => Boolean(window.__xmastree), null, { timeout: 60000 });
    await wait(4200);
    await page.click('#btn-gesture');
    await wait(600);
    const state = await cameraState(page);
    record('窗口不允许运行手势识别时：一打开面板就说明原因，不用先去试', state.switchDisabled && state.reason.includes('不允许运行手势识别') && state.reason.includes('用 Edge 或 Chrome 打开'), `说明“${state.reason}”`);
    record('这时不会去打开摄像头', (await page.evaluate(() => Boolean(document.getElementById('camera').srcObject))) === false, '');
    record('这时其余功能照常：可以进小屋、可以挂装饰', await page.evaluate(async () => {
      window.__xmastree.state.set('ornament', 'bauble');
      return window.__xmastree.stats().ornaments === 84 && Boolean(window.__xmastree.house);
    }), '');
    record('窗口不允许运行时控制台没有脚本报错', errors.length === 0, errors.join('；'));
    await page.screenshot({ path: path.join(shots, 'gesture-blocked.png') });
    await browser.close();
    server.close();
  }

  const failed = results.filter((item) => !item.pass).length;
  console.log(`一共 ${results.length} 项，失败 ${failed} 项`);
  process.exit(failed ? 1 : 0);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
