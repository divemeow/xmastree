// 在真实的 Edge 浏览器里把网页的各项操作实际操作一遍，逐项记录通过与否。
// 用法：node tools/verify.mjs
// 依赖本机已安装的 playwright 和 Edge；截图输出到系统临时目录下的 xmastree-build/v5/shots。
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const version = (await import(pathToFileURL(path.join(here, '..', 'src', 'version.js')).href)).VERSION;
const file = path.resolve(here, '..', '..', 'release', `圣诞树 ${version}.html`);
const url = pathToFileURL(file).href;
const shots = path.join(os.tmpdir(), 'xmastree-build', 'v5', 'shots');
fs.mkdirSync(shots, { recursive: true });

const results = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function record(name, pass, detail) {
  results.push({ name, pass });
  console.log(`${pass ? '通过' : '失败'}  ${name}${detail ? `  （${detail}）` : ''}`);
}

async function openPage(context) {
  const tab = await context.newPage();
  const errors = [];
  const requests = [];
  tab.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(`${message.type()}: ${message.text()}`);
  });
  tab.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  tab.on('request', (request) => requests.push(request.url()));
  await tab.goto(url);
  await tab.waitForFunction(() => Boolean(window.__xmastree), null, { timeout: 20000 });
  return { tab, errors, requests };
}

const stats = (tab) => tab.evaluate(() => window.__xmastree.stats());
const state = (tab, key) => tab.evaluate((name) => window.__xmastree.state.get(name), key);
const count = async (tab) => (await stats(tab)).ornaments;
const onSnow = (tab) => tab.evaluate(() => window.__xmastree.stats().ground);
const distance = (position) => Math.hypot(position[0], position[1] - 2.15, position[2]);
const pressed = (tab, selector) => tab.evaluate((target) => document.querySelector(target).getAttribute('aria-pressed'), selector);
const songName = (tab) => tab.evaluate(() => document.getElementById('playing-name').textContent);
// 等入场动画结束再量画面：入场的头一帧要编译着色器，冷启动时会卡一秒多。
const settled = (tab) => tab.waitForFunction(() => window.__xmastree.stats().intro === null, null, { timeout: 20000 });

// 1440×900 的窗口里，树的中轴大约在这个横坐标上（操作栏在右边，树让到了它左边的正中）。
const CENTER = 649;

// 控件必须完整地落在窗口内。
const withinViewport = (tab, selector) =>
  tab.evaluate((target) => {
    const rect = document.querySelector(target).getBoundingClientRect();
    return rect.left >= -0.5 && rect.top >= -0.5 && rect.right <= window.innerWidth + 0.5 && rect.bottom <= window.innerHeight + 0.5 && rect.width > 0;
  }, selector);

const rectOf = (tab, selector) => tab.evaluate((target) => {
  const rect = document.querySelector(target).getBoundingClientRect();
  return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}, selector);

// 打开设置面板并切到指定的标签页。
async function openSettings(tab, tabName = 'lights') {
  if (await tab.evaluate(() => document.getElementById('panel-more').hidden)) {
    await tab.click('#btn-more');
    await wait(400);
  }
  await tab.click(`#tab-${tabName}`);
  await wait(200);
}
async function closeSettings(tab) {
  if (!(await tab.evaluate(() => document.getElementById('panel-more').hidden))) {
    await tab.click('#btn-close-more');
    await wait(350);
  }
}

// 在树身上不同的位置连续点击，直到挂满或用完点击次数。
async function clickTree(tab, times, from = 0) {
  for (let i = 0; i < times; i++) {
    const n = from + i;
    const y = 330 + ((n * 67) % 470);
    const half = ((y - 130) / 670) * 185 * 0.8;
    const x = CENTER + (((n * 97) % 200) / 200 - 0.5) * 2 * half;
    await tab.mouse.click(x, y);
  }
}

// 在树身上找一个前面没有挂饰挡着的位置，用来挂新的装饰。
// 射线会穿过树身打到背面的挂饰，那些不算挡着；只有比树更靠前的挂饰才算。
const frontOnly = (hit) => hit.ornaments.filter((item) => !hit.tree || item.distance < hit.tree + 0.35);
async function bareSpot(tab, candidates) {
  for (const [x, y] of candidates) {
    const hit = await tab.evaluate(([px, py]) => window.__xmastree.probe(px, py), [x, y]);
    if (hit.tree && frontOnly(hit).length === 0) return [x, y];
  }
  return candidates[0];
}
const TREE_SPOTS = [[CENTER, 470], [CENTER + 50, 500], [CENTER - 50, 500], [CENTER + 90, 560], [CENTER - 90, 560], [CENTER + 130, 620], [CENTER - 130, 620], [CENTER + 30, 640], [CENTER - 30, 640], [CENTER + 160, 690], [CENTER - 160, 690], [CENTER + 70, 700], [CENTER - 70, 700]];

// 桌面窗口里几处肯定点得到雪地的位置。
// 左下角从 V0.0.5 起有“树下 / 小屋 / 手势”的按钮，这些位置都让开了它。
const SNOW = [[300, 840], [470, 885], [1150, 885], [140, 790], [1000, 890], [1290, 880]];

async function run() {
  // 成品开头的版权与许可声明。
  const html = fs.readFileSync(file, 'utf8');
  const head = html.slice(0, 1200);
  record('成品开头写有版本、作者和双许可声明', head.includes(version) && head.includes('潜水喵喵鱼') && head.includes('MIT') && head.includes('Apache') && head.includes('MIT OR Apache-2.0'));
  record('成品保留了 Three.js 的版权注释，并带有它的许可全文', (html.match(/Copyright 2010-2026 Three\.js Authors/g) || []).length >= 2 && html.includes('Copyright © 2010-2026 three.js authors') && /^<!doctype html>/i.test(html));
  record('成品里没有本机的用户文件夹路径', !/AppData/i.test(html) && !/(?:Users|Documents and Settings)[\\/]+[^\\"'`\s<>]+/i.test(html));

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true, reducedMotion: 'no-preference' });
    const { tab, errors, requests } = await openPage(context);

    await wait(4300);
    await settled(tab);
    await wait(900);
    const first = await stats(tab);
    record('画面渲染出三维场景', first.bloom === true && first.ornaments === 84, `辉光 ${first.bloom}，${first.drawCalls} 次绘制，${first.triangles} 个三角形`);
    // 页面自己生成的 blob: 地址（判断手势识别能不能用的那一小段后台脚本）不算外部请求。
    record('外部请求为 0', requests.every((address) => address.startsWith('file:') || address.startsWith('blob:')), `共 ${requests.length} 个请求${requests.filter((address) => !address.startsWith('file:') && !address.startsWith('blob:')).join(' ') ? `：${requests.filter((address) => !address.startsWith('file:') && !address.startsWith('blob:')).join(' ')}` : ''}`);
    record('默认是密集档：树上 84 件装饰，彩灯 260 颗，雪地上配好 18 件摆件', first.ornaments === 84 && first.bulbs === 260 && first.ground === 18 && (await state(tab, 'dressing')) === 'dense', `${first.ornaments} 件，${first.bulbs} 颗，雪地上 ${first.ground} 件`);
    // 音乐默认是打开的。这台机器上的无界面浏览器允许直接出声；不允许的浏览器上会提示点一下再开始。
    const defaultMusic = await tab.evaluate(() => ({ on: document.getElementById('btn-music').getAttribute('aria-pressed'), song: document.getElementById('playing-name').textContent, shown: !document.getElementById('btn-skip').hidden, toast: document.getElementById('toast').textContent }));
    record('打开页面、入场结束后音乐自己开始播放，左上角显示曲名', defaultMusic.on === 'true' && defaultMusic.shown && defaultMusic.song.length > 0, `按钮 ${defaultMusic.on}，曲名“${defaultMusic.song}”`);
    record('入场结束后操作提示出现，标题和操作栏完整显示', (await tab.evaluate(() => Math.min(parseFloat(getComputedStyle(document.getElementById('hint')).opacity), parseFloat(getComputedStyle(document.querySelector('.masthead__title')).opacity), parseFloat(getComputedStyle(document.getElementById('rail')).opacity)))) === 1, '');
    record('桌面尺寸下帧率不低于 50', first.fps >= 50, `${first.fps} 帧/秒`);
    const types = await tab.evaluate(() => window.__xmastree.ornamentTypes());
    record('默认装饰里包含各种挂饰', Object.keys(types).length >= 9, Object.entries(types).map(([name, total]) => `${name}×${total}`).join('，'));
    await tab.screenshot({ path: path.join(shots, 'desktop-1440.png') });

    // 界面的位置
    const rail = await rectOf(tab, '#rail');
    record('操作栏竖着贴在窗口右侧', rail.right > 1400 && rail.right <= 1440 && rail.bottom - rail.top > 300 && rail.right - rail.left < 140, `左 ${Math.round(rail.left)}，右 ${Math.round(rail.right)}，高 ${Math.round(rail.bottom - rail.top)}`);
    const mast = await rectOf(tab, '.masthead');
    record('标题在左上角，没有被操作栏挡住', mast.left < 80 && mast.top < 60 && mast.right < rail.left, `标题右边 ${Math.round(mast.right)}，操作栏左边 ${Math.round(rail.left)}`);
    await tab.click('#btn-more');
    await wait(500);
    const panel = await rectOf(tab, '#panel-more');
    record('“更多设置”从操作栏旁边展开，不挡在画面正中', panel.right <= rail.left + 1 && panel.x > 1440 * 0.55 && panel.right - panel.left > 300, `面板左右 ${Math.round(panel.left)}–${Math.round(panel.right)}，画面中线 720，操作栏左边 ${Math.round(rail.left)}`);
    record('设置面板落在窗口内', await withinViewport(tab, '#panel-more'));
    await tab.screenshot({ path: path.join(shots, 'panel.png') });
    await tab.click('#btn-close-more');
    await wait(350);

    // 拖动旋转
    const beforeDrag = await stats(tab);
    await tab.mouse.move(CENTER, 450);
    await tab.mouse.down();
    await tab.mouse.move(CENTER + 220, 470, { steps: 14 });
    await tab.mouse.up();
    await wait(500);
    const afterDrag = await stats(tab);
    record('拖动可以转动视角', Math.abs(afterDrag.azimuth - beforeDrag.azimuth) > 0.25, `方位角 ${beforeDrag.azimuth.toFixed(2)} → ${afterDrag.azimuth.toFixed(2)}`);
    record('拖动不会误挂东西', afterDrag.ornaments === beforeDrag.ornaments && afterDrag.ground === beforeDrag.ground, `树上 ${afterDrag.ornaments} 件，雪地上 ${afterDrag.ground} 件`);

    // 滚轮缩放
    await tab.mouse.move(CENTER, 450);
    await tab.mouse.wheel(0, -500);
    await wait(900);
    const afterWheel = await stats(tab);
    record('滚轮可以拉近', distance(afterWheel.camera) < distance(afterDrag.camera) - 0.4, `距离 ${distance(afterDrag.camera).toFixed(2)} → ${distance(afterWheel.camera).toFixed(2)}`);

    // 悬停与点击
    await tab.reload();
    await tab.waitForFunction(() => Boolean(window.__xmastree));
    await wait(1500);
    await tab.mouse.move(CENTER, 470);
    await wait(400);
    const hover = await tab.evaluate(() => document.getElementById('scene').classList.contains('is-hover'));
    await tab.mouse.move(60, 330);
    await wait(400);
    const hoverOut = await tab.evaluate(() => document.getElementById('scene').classList.contains('is-hover'));
    record('悬停在树身时显示可以挂东西的状态', hover === true && hoverOut === false, `树身 ${hover}，空白处 ${hoverOut}`);

    const beforeClick = await count(tab);
    await tab.mouse.click(60, 330);
    await wait(300);
    record('点到空白处不会挂东西', (await count(tab)) === beforeClick && (await onSnow(tab)) === 18, `树上 ${beforeClick} 件，雪地上 ${await onSnow(tab)} 件`);

    // 密集档的树挂得满，原来固定的那一点可能正被挂饰挡着：找一个前面没有挂饰挡着的位置再点。
    const firstHang = await bareSpot(tab, TREE_SPOTS);
    await tab.mouse.click(firstHang[0], firstHang[1]);
    await wait(600);
    record('点击树身挂上一件装饰', (await count(tab)) === beforeClick + 1, `${beforeClick} → ${await count(tab)} 件`);
    record('操作后收起首次提示', await tab.evaluate(() => document.getElementById('hint').classList.contains('is-hidden')));

    // 六种小挂饰都能挂上树
    for (const type of ['snowman', 'gingerbread', 'gift', 'stocking', 'bow', 'pinecone']) {
      await tab.click(`.rail [data-item="${type}"]`);
      await wait(200);
      const before = await count(tab);
      await clickTree(tab, 3);
      await wait(500);
      record(`挂饰“${type}”可以选中并挂上树`, (await state(tab, 'ornament')) === type && (await count(tab)) > before && (await tab.evaluate((name) => window.__xmastree.ornamentTypes()[name] > 0, type)), `树上共有 ${await count(tab)} 件`);
    }
    await tab.screenshot({ path: path.join(shots, 'desktop-ornaments.png') });

    // 摆到雪地上
    await tab.click('.rail [data-item="present"]');
    await wait(200);
    await tab.mouse.move(SNOW[0][0], SNOW[0][1]);
    await wait(400);
    const ghostHover = await tab.evaluate(([x, y]) => ({ pointer: document.getElementById('scene').classList.contains('is-hover'), snow: Boolean(window.__xmastree.probe(x, y).snow) }), SNOW[0]);
    await tab.screenshot({ path: path.join(shots, 'ghost.png') });
    record('选了摆件后，鼠标指到雪地上会显示可以摆放的状态和半透明的预览', ghostHover.pointer && ghostHover.snow, JSON.stringify(ghostHover));
    await tab.mouse.click(SNOW[0][0], SNOW[0][1]);
    await wait(600);
    record('礼物盒可以摆到雪地上', (await onSnow(tab)) === 19, `雪地上 ${await onSnow(tab)} 件`);
    for (const [kind, spot] of [['snowpal', SNOW[1]], ['sapling', SNOW[2]]]) {
      await tab.click(`.rail [data-item="${kind}"]`);
      await tab.mouse.click(spot[0], spot[1]);
      await wait(600);
    }
    const kinds = await tab.evaluate(() => window.__xmastree.groundKinds());
    record('小雪人和小圣诞树可以摆到雪地上', kinds.present === 7 && kinds.snowpal === 7 && kinds.sapling === 7, JSON.stringify(kinds));
    await tab.screenshot({ path: path.join(shots, 'desktop-placed.png') });

    // 许愿灯。密集档的树挂得满，原来固定的那一点可能正被挂饰挡着（挡住就不放灯了）：找一个射线干净的点。
    await tab.click('.rail [data-item="lantern"]');
    const skySpot = await tab.evaluate(() => {
      for (const [x, y] of [[1150, 260], [1180, 210], [1080, 190], [1210, 300], [1000, 240], [1150, 150], [900, 210]]) {
        const hit = window.__xmastree.probe(x, y);
        if (hit.ornaments.length === 0) return [x, y];
      }
      return [1150, 260];
    });
    await tab.mouse.click(skySpot[0], skySpot[1]);
    await wait(400);
    const lanterns = await stats(tab);
    record('选许愿灯再点一下画面，就放出一盏灯', lanterns.lanterns === 1 && lanterns.ground === 21, `许愿灯 ${lanterns.lanterns} 盏，雪地上 ${lanterns.ground} 件`);
    await wait(2500);
    await tab.screenshot({ path: path.join(shots, 'desktop-lantern.png') });

    // 选了挂饰却点雪地：不会摆放，并提醒一句
    await tab.click('.rail [data-item="bauble"]');
    await tab.mouse.click(SNOW[3][0], SNOW[3][1]);
    await wait(300);
    const nudged = await tab.evaluate(() => ({ ground: window.__xmastree.stats().ground, toast: document.getElementById('toast').textContent }));
    record('选了挂饰去点雪地，不会摆放，并提醒该选哪一栏', nudged.ground === 21 && nudged.toast.includes('挂在树上'), `提示“${nudged.toast}”`);

    // 撤销的先后：树上和雪地上的东西一起排
    const beforeUndo = await stats(tab);
    await tab.mouse.click(CENTER - 40, 560);
    await wait(500);
    const afterHang = await stats(tab);
    await tab.click('.rail [data-item="sapling"]');
    await tab.mouse.click(SNOW[4][0], SNOW[4][1]);
    await wait(500);
    await tab.click('#btn-more');
    await wait(350);
    await tab.click('#tab-dress');
    await tab.click('#btn-undo');
    await wait(400);
    const undoOne = await stats(tab);
    await tab.click('#btn-undo');
    await wait(400);
    const undoTwo = await stats(tab);
    record('撤销先取下最后放上去的：先收起雪地上的摆件，再取下树上的挂饰', afterHang.ornaments === beforeUndo.ornaments + 1 && undoOne.ground === beforeUndo.ground && undoOne.ornaments === afterHang.ornaments && undoTwo.ornaments === beforeUndo.ornaments && undoTwo.ground === beforeUndo.ground, `挂一件、摆一件后：撤销一次 树上 ${undoOne.ornaments} 雪地上 ${undoOne.ground}；再撤销一次 树上 ${undoTwo.ornaments} 雪地上 ${undoTwo.ground}（之前 树上 ${beforeUndo.ornaments} 雪地上 ${beforeUndo.ground}）`);
    await closeSettings(tab);

    // 刷新后，自己挂的和摆的都还在
    await tab.reload();
    await tab.waitForFunction(() => Boolean(window.__xmastree));
    await wait(1500);
    const kept = await stats(tab);
    record('刷新后，挂上和摆上的东西都还在', kept.ornaments === undoTwo.ornaments && kept.ground === undoTwo.ground, `树上 ${kept.ornaments} 件，雪地上 ${kept.ground} 件`);

    // 键盘：逐个 Tab，记录焦点落在哪里
    await tab.reload();
    await tab.waitForFunction(() => Boolean(window.__xmastree));
    await wait(1200);
    const focusTrail = [];
    for (let i = 0; i < 30; i++) {
      await tab.keyboard.press('Tab');
      focusTrail.push(
        await tab.evaluate(() => {
          const element = document.activeElement;
          if (element === document.body || element === document.documentElement) return '(离开页面)';
          const name = element.getAttribute('aria-label') || element.textContent.trim() || (element.labels && element.labels[0] ? element.labels[0].textContent.trim() : '');
          const outline = getComputedStyle(element).outlineStyle;
          return `${element.tagName.toLowerCase()}:${(name || '(无名称)').slice(0, 14)}:outline=${outline}`;
        }),
      );
    }
    const unnamed = focusTrail.filter((entry) => entry.includes('(无名称)'));
    const noOutline = focusTrail.filter((entry) => entry.endsWith('outline=none'));
    const nameless = await tab.evaluate(() => Array.from(document.querySelectorAll('.rail button, .sheet button')).filter((button) => !(button.getAttribute('aria-label') || button.textContent.trim())).length);
    const duplicateIds = await tab.evaluate(() => { const seen = new Set(); return Array.from(document.querySelectorAll('[id]')).map((element) => element.id).filter((id) => seen.has(id) || !seen.add(id)); });
    record('操作栏和面板里的每个按钮都有可读名称', nameless === 0, `${nameless} 个没有名称`);
    record('页面里没有重复的 id', duplicateIds.length === 0, duplicateIds.join('，'));
    record('画面的无障碍描述会跟着夜色和树顶变化', await tab.evaluate(() => document.getElementById('scene').getAttribute('aria-label').includes('树顶是星星')), await tab.evaluate(() => document.getElementById('scene').getAttribute('aria-label')));
    record('Tab 能走到画布和操作栏的全部控件', focusTrail.some((entry) => entry.startsWith('canvas')) && focusTrail.filter((entry) => entry.startsWith('button')).length >= 20, `依次经过 ${focusTrail.length} 个焦点`);
    record('获得焦点的控件都有可见的焦点环', noOutline.length === 0, noOutline.join('；'));
    record('每个控件都有无障碍名称', unnamed.length === 0, unnamed.join('；'));

    // 键盘操作画面。画面中央如果已经有挂饰，回车会让它摆动而不是再挂一件，所以转动视角后再试。
    // 上一步存档里选中的是一件摆件，这里先选回挂饰。
    await tab.click('.rail [data-item="bauble"]');
    await wait(200);
    await tab.evaluate(() => document.getElementById('scene').focus());
    const beforeKeys = await stats(tab);
    let hungByEnter = false;
    for (let attempt = 0; attempt < 10 && !hungByEnter; attempt++) {
      await tab.keyboard.press('ArrowRight');
      await wait(120);
      // 画面正中如果正对着一件已有的挂饰，回车会让它摆动；转到一个空位置再按。
      const hit = await tab.evaluate((x) => window.__xmastree.probe(x, window.innerHeight / 2), CENTER);
      const blocked = frontOnly(hit).length > 0;
      if (blocked && attempt < 9) continue;
      await tab.keyboard.press('Enter');
      await wait(250);
      hungByEnter = (await count(tab)) === beforeKeys.ornaments + 1;
    }
    const afterKeys = await stats(tab);
    record('方向键转动视角、回车挂上装饰', Math.abs(afterKeys.azimuth - beforeKeys.azimuth) > 0.1 && hungByEnter, `方位角 ${beforeKeys.azimuth.toFixed(2)} → ${afterKeys.azimuth.toFixed(2)}`);

    // 右键不该挂东西。
    const beforeRightClick = await count(tab);
    await tab.mouse.click(CENTER + 60, 470, { button: 'right' });
    await wait(300);
    record('右键点击树身不会挂东西', (await count(tab)) === beforeRightClick);

    // 动效暂停时挂上的装饰要立刻看得到；画面静止后不再重复绘制。
    await openSettings(tab, 'view');
    await tab.click('[data-motion="true"]');
    await wait(300);
    await closeSettings(tab);
    await tab.click('.rail [data-item="bauble"]');
    await wait(200);
    const beforePausedHang = await count(tab);
    const pausedSpot = await bareSpot(tab, TREE_SPOTS);
    await tab.mouse.click(pausedSpot[0], pausedSpot[1]);
    await wait(900);
    const pausedHang = await tab.evaluate(() => ({ count: window.__xmastree.stats().ornaments, last: window.__xmastree.lastOrnament(), paused: window.__xmastree.state.get('motionPaused') }));
    record('动效暂停时挂上的装饰照常显示', pausedHang.paused === true && pausedHang.count === beforePausedHang + 1 && pausedHang.last.scale === 1, JSON.stringify(pausedHang));
    await wait(4200);
    const stillA = (await stats(tab)).renders;
    await wait(1600);
    const stillB = (await stats(tab)).renders;
    await tab.mouse.move(CENTER, 450);
    await tab.mouse.down();
    await tab.mouse.move(CENTER + 60, 450, { steps: 6 });
    await tab.mouse.up();
    await wait(700);
    const stillC = (await stats(tab)).renders;
    record('画面暂停且没有变化时不再重复绘制，一有操作就接着画', stillA === stillB && stillC > stillB, `静止时绘制计数 ${stillA} → ${stillB}，拖动后 ${stillC}`);

    // 动效暂停时换灯色：渐变照常走完，灯真的换成新颜色，走完以后画面又停下来。
    const goldBulb = await tab.evaluate(() => window.__xmastree.bulb(0));
    await openSettings(tab, 'lights');
    await tab.click('#choice-themes [data-theme="candy"]');
    await closeSettings(tab);
    await wait(1800);
    const candyBulb = await tab.evaluate(() => window.__xmastree.bulb(0));
    record('动效暂停时换灯色：灯照常换成新颜色', (await state(tab, 'theme')) === 'candy' && candyBulb[1] < goldBulb[1] * 0.5 && candyBulb[2] < goldBulb[2], `绿 ${goldBulb[1]} → ${candyBulb[1]}，蓝 ${goldBulb[2]} → ${candyBulb[2]}`);
    const fadedA = (await stats(tab)).renders;
    await wait(900);
    const fadedB = (await stats(tab)).renders;
    record('灯色渐变走完以后，暂停的画面又不再重画', fadedA === fadedB, `绘制计数 ${fadedA} → ${fadedB}`);

    // 动效暂停时放一盏许愿灯：它照常往上飞，画面跟着继续画。
    await tab.click('.rail [data-item="lantern"]');
    const pauseSky = await tab.evaluate(() => {
      const door = window.__xmastree.doorScreen();
      const candidates = [[1150, 260], [1180, 210], [1080, 190], [1210, 300], [1000, 240], [1150, 150], [900, 210], [300, 200], [200, 160], [1300, 330], [820, 150], [1340, 200]];
      for (const [x, y] of candidates) {
        if (Math.hypot(x - door[0], y - door[1]) > 120 && window.__xmastree.probe(x, y).ornaments.length === 0) return [x, y];
      }
      return candidates[0];
    });
    const lanternsBefore = (await stats(tab)).lanterns;
    await tab.mouse.click(pauseSky[0], pauseSky[1]);
    await wait(150);
    const lanternsAfter = (await stats(tab)).lanterns;
    const flyA = (await stats(tab)).renders;
    await wait(700);
    const flyB = (await stats(tab)).renders;
    record('动效暂停时放出的许愿灯照常往上飞', lanternsAfter === lanternsBefore + 1 && flyB > flyA, `许愿灯 ${lanternsBefore} → ${lanternsAfter}，绘制计数 ${flyA} → ${flyB}`);
    await tab.click('.rail [data-item="bauble"]');
    await openSettings(tab, 'view');
    await tab.click('[data-motion="false"]');
    await closeSettings(tab);

    // 心愿卡片可以反复打开。
    await tab.click('.rail [data-item="wish"]');
    await wait(400);
    const wishOpen1 = await tab.evaluate(() => !document.getElementById('panel-wish').hidden);
    const wishBox = await rectOf(tab, '#panel-wish');
    await tab.keyboard.press('Escape');
    await wait(300);
    const wishClosed = await tab.evaluate(() => document.getElementById('panel-wish').hidden);
    await tab.click('.rail [data-item="wish"]');
    await wait(400);
    const wishOpen2 = await tab.evaluate(() => !document.getElementById('panel-wish').hidden);
    record('心愿卡片可以再次打开，并且出现在操作栏旁边而不是画面正中', wishOpen1 && wishClosed && wishOpen2 && wishBox.right <= rail.left + 1 && wishBox.x > 1440 * 0.5, `打开 ${wishOpen1}，按 Esc 收起 ${wishClosed}，再点打开 ${wishOpen2}；卡片中心横坐标 ${Math.round(wishBox.x)}`);
    await tab.fill('#input-wish', '岁岁平安');
    await tab.click('#btn-wish');
    await wait(400);
    const focusAfterWish = await tab.evaluate(() => document.activeElement.id);
    record('写好心愿后焦点回到画面', focusAfterWish === 'scene', `焦点在 ${focusAfterWish}`);
    await tab.mouse.click(CENTER - 120, 640);
    await wait(500);
    record('心愿卡可以挂到树上', await tab.evaluate(() => window.__xmastree.ornamentTypes().wish === 1));
    await tab.click('.rail [data-item="bauble"]');
    await wait(200);

    // 灯色、灯效、滑块
    await tab.click('.rail [data-theme="aurora"]');
    await wait(1500);
    const aurora = await tab.evaluate(() => [0, 1, 2, 3].map((index) => window.__xmastree.bulb(index).slice(0, 3).map((value) => Math.round(value * 10) / 10)));
    record('切换灯色后灯泡颜色改变', (await state(tab, 'theme')) === 'aurora' && aurora[0][1] > aurora[0][0], JSON.stringify(aurora));
    await tab.click('.rail [data-theme="candy"]');
    await wait(1500);
    const candy = await tab.evaluate(() => [0, 4, 5].map((index) => window.__xmastree.bulb(index).slice(0, 3).map((value) => Math.round(value * 10) / 10)));
    record('“糖果”主题里的第五种颜色也会用到', JSON.stringify(candy[1]) !== JSON.stringify(candy[0]) && JSON.stringify(candy[2]) === JSON.stringify(candy[0]), `第 1、5、6 颗灯泡的颜色 ${JSON.stringify(candy)}`);

    await openSettings(tab, 'lights');
    await tab.click('.sheet--settings [data-theme="crimson"]');
    await wait(1200);
    record('面板里的灯色可以用，并与操作栏保持同步', (await state(tab, 'theme')) === 'crimson' && (await pressed(tab, '.rail [data-theme="gold"]')) === 'false' && (await pressed(tab, '.sheet--settings [data-theme="crimson"]')) === 'true');
    await tab.click('.sheet--settings [data-theme="gold"]');
    await wait(600);

    await tab.click('[data-light-mode="alternate"]');
    await wait(900);
    let widest = 0;
    for (let sample = 0; sample < 3; sample++) {
      await wait(300);
      const pair = await tab.evaluate(() => [10, 11].map((index) => window.__xmastree.bulb(index)[3]));
      widest = Math.max(widest, Math.abs(pair[0] - pair[1]));
    }
    record('“交替”灯效：单双号灯泡轮流亮起', (await state(tab, 'mode')) === 'alternate' && widest > 0.4, `单双号灯泡的最大亮度差 ${widest.toFixed(2)}`);

    // 彩灯密度：灯泡数量随之变化，针叶仍然被照亮。
    for (const [density, bulbs] of [['sparse', 150], ['dense', 400], ['normal', 260]]) {
      await tab.click(`[data-density="${density}"]`);
      await wait(1500);
      const lit = await tab.evaluate(() => [0.04, 0.23, 0.42, 0.62, 0.85].reduce((sum, fraction) => sum + window.__xmastree.bulb(Math.floor(fraction * (window.__xmastree.stats().bulbs - 1)))[3], 0));
      record(`彩灯密度“${density}”：灯泡 ${bulbs} 颗，画面正常`, (await stats(tab)).bulbs === bulbs && lit > 0.5, `合计亮度 ${lit.toFixed(2)}`);
    }
    await tab.click('[data-light-mode="chase"]');
    await wait(1200);
    record('灯光模式生效', (await state(tab, 'mode')) === 'chase');
    await tab.click('[data-light-mode="twinkle"]');
    for (const garland of ['none', 'silver', 'red', 'gold']) {
      await tab.click(`[data-garland="${garland}"]`);
      await wait(250);
      record(`彩带可以换成“${garland}”`, (await state(tab, 'garland')) === garland);
    }

    await tab.focus('#range-glow');
    await tab.keyboard.press('End');
    await wait(300);
    record('光晕滑块可以用键盘调整', (await state(tab, 'glow')) === 100, `光晕 ${await state(tab, 'glow')}`);
    await tab.focus('#range-glow');
    await tab.keyboard.press('ArrowLeft');
    await tab.keyboard.press('ArrowLeft');
    await tab.keyboard.press('ArrowLeft');
    await tab.click('#btn-close-more');
    await wait(350);
    record('关闭按钮收起设置面板并把焦点还回去', await tab.evaluate(() => document.getElementById('panel-more').hidden && document.activeElement.id === 'btn-more'));

    // 装扮：树顶、装饰多少、礼物
    await openSettings(tab, 'dress');
    for (const topper of ['snowflake', 'bow', 'star']) {
      await tab.click(`[data-topper="${topper}"]`);
      await wait(250);
      const shown = await tab.evaluate(() => window.__xmastree.scene.children.find((item) => item.isGroup && item.children.length === 3 && item.children.every((part) => part.isGroup)).children.findIndex((part) => part.visible));
      record(`树顶可以换成“${topper}”，树上显示的确实是这一种`, (await state(tab, 'topper')) === topper && shown === ['star', 'snowflake', 'bow'].indexOf(topper), `树上显示的是第 ${shown + 1} 种`);
    }
    for (const [dressing, total, onGround] of [['sparse', 24, 6], ['medium', 48, 12], ['dense', 84, 18]]) {
      await tab.click(`[data-dressing="${dressing}"]`);
      await wait(500);
      record(`装饰密度“${dressing}”：树上 ${total} 件、雪地上 ${onGround} 件`, (await count(tab)) === total && (await onSnow(tab)) === onGround, `实际 树上 ${await count(tab)} 件，雪地上 ${await onSnow(tab)} 件`);
    }
    await tab.focus('#range-gifts');
    await tab.keyboard.press('End');
    await wait(300);
    record('礼物数量滑块可以用键盘调整', (await state(tab, 'gifts')) === 14, `${await state(tab, 'gifts')} 件`);
    await tab.focus('#range-gifts');
    await tab.keyboard.press('Home');
    await wait(200);
    // 换档以后照样能挂新的装饰；挂上以后撤销，取下的是刚挂的这件。
    // 先选一件普通的挂饰：万一当前选中的是心愿卡，点树会弹心愿卡面板，把设置面板收走。
    await tab.click('.rail [data-item="bauble"]');
    await wait(200);
    const hangSpot = await bareSpot(tab, TREE_SPOTS);
    await tab.mouse.click(hangSpot[0], hangSpot[1]);
    await wait(500);
    record('换到新的一档以后照样能挂新的装饰', (await count(tab)) === 85 && (await onSnow(tab)) === 18, `树上 ${await count(tab)} 件，雪地上 ${await onSnow(tab)} 件`);
    // 在操作栏里选挂饰会收起设置面板（好去点画面）；要用面板里的“撤销”和“恢复默认”，先把它再打开。
    await openSettings(tab, 'dress');
    await tab.click('#btn-undo');
    await wait(300);
    record('撤销会取下刚挂上的那件装饰', (await count(tab)) === 84 && (await onSnow(tab)) === 18, `树上 ${await count(tab)} 件，雪地上 ${await onSnow(tab)} 件`);
    await tab.click('#btn-reset');
    const armedText = await tab.evaluate(() => document.getElementById('btn-reset').textContent);
    await wait(200);
    await tab.click('#btn-reset');
    await wait(400);
    record('恢复默认需要点两次，然后回到这一档的样子：树上 84 件、雪地上 18 件', armedText.includes('再点一次') && (await count(tab)) === 84 && (await onSnow(tab)) === 18, `第一次点击后按钮文字“${armedText}”`);

    // 换到中等档再重开页面：树上的装饰和地上的摆件都按存档恢复。
    await tab.click('[data-dressing="medium"]');
    await wait(500);
    await tab.reload();
    await tab.waitForFunction(() => Boolean(window.__xmastree));
    await wait(2500);
    record('换档以后重开页面，装饰和摆件都还在', (await count(tab)) === 48 && (await onSnow(tab)) === 12 && (await state(tab, 'dressing')) === 'medium', `树上 ${await count(tab)} 件，雪地上 ${await onSnow(tab)} 件`);
    await openSettings(tab, 'dress');
    await tab.click('[data-dressing="dense"]');
    await wait(500);

    // 标签页的键盘用法：左右方向键切换，两端循环。
    await tab.focus('#tab-dress');
    await tab.keyboard.press('ArrowRight');
    await tab.keyboard.press('ArrowRight');
    const tabRight = await tab.evaluate(() => document.querySelector('[role="tab"][aria-selected="true"]').id);
    await tab.keyboard.press('ArrowRight');
    await tab.keyboard.press('ArrowRight');
    const tabWrapped = await tab.evaluate(() => document.querySelector('[role="tab"][aria-selected="true"]').id);
    await tab.keyboard.press('ArrowLeft');
    const tabLeft = await tab.evaluate(() => document.querySelector('[role="tab"][aria-selected="true"]').id);
    record('标签页可以用左右方向键切换，末端循环', tabRight === 'tab-sound' && tabWrapped === 'tab-lights' && tabLeft === 'tab-view', `右两次到 ${tabRight}，再右两次到 ${tabWrapped}，左一次到 ${tabLeft}`);
    record('同一时间只显示一个标签页的内容', await tab.evaluate(() => document.querySelectorAll('[role="tabpanel"]:not([hidden])').length === 1));

    // 声音
    await openSettings(tab, 'sound');
    const songs = await tab.evaluate(() => Array.from(document.querySelectorAll('#select-song option')).map((option) => option.value));
    record('曲目列表里有十一首歌，外加随机播放', songs.length === 12 && songs[0] === 'auto', songs.join('，'));
    await tab.focus('#range-volume');
    await tab.keyboard.press('Home');
    await wait(200);
    await tab.keyboard.press('ArrowRight');
    await wait(200);
    record('音量滑块可以用键盘调整', (await state(tab, 'volume')) === 1, `音量 ${await state(tab, 'volume')}`);
    await tab.click('[data-sfx="false"]');
    await tab.click('[data-sfx="true"]');
    record('挂饰音效可以开关', (await state(tab, 'sfx')) === true);
    await tab.click('[data-ambience="false"]');
    await tab.click('[data-ambience="true"]');
    record('风声可以开关', (await state(tab, 'ambience')) === true);
    await tab.selectOption('#select-song', 'silent');
    await wait(700);
    record('可以选择单曲循环', (await state(tab, 'song')) === 'silent');
    await tab.selectOption('#select-song', 'auto');
    await wait(400);
    await closeSettings(tab);

    // 音乐：打开页面时已经在放（上面检查过）。这里先关掉再打开，并确认点曲名会换一首不同的歌。
    await tab.click('#btn-music');
    await wait(500);
    const musicOff = await pressed(tab, '#btn-music');
    const pillHidden = await tab.evaluate(() => document.getElementById('btn-skip').hidden);
    await tab.click('#btn-music');
    await wait(1200);
    const musicOn = await pressed(tab, '#btn-music');
    const firstSong = await songName(tab);
    await tab.screenshot({ path: path.join(shots, 'music.png') });
    const names = [firstSong];
    for (let i = 0; i < 5; i++) {
      await tab.click('#btn-skip');
      await wait(900);
      names.push(await songName(tab));
    }
    const secondSong = names[names.length - 1];
    record('音乐可以关掉再打开，左上角显示曲名，点曲名换下一首', musicOff === 'false' && pillHidden && musicOn === 'true' && firstSong.length > 0 && secondSong.length > 0 && secondSong !== firstSong, `先放“${firstSong}”，换了几次之后是“${secondSong}”`);
    record('随机播放时连着换歌不会重复上一首', names.every((name, i) => i === 0 || name !== names[i - 1]), names.join('、'));
    // 一首放完会自己接上下一首。挑最短的一首《铃儿响叮当》来等：没在播放时选中它，再切回随机播放，然后开始播放。
    await tab.click('#btn-music');
    await wait(500);
    await openSettings(tab, 'sound');
    await tab.selectOption('#select-song', 'jingle');
    await tab.selectOption('#select-song', 'auto');
    await closeSettings(tab);
    await tab.click('#btn-music');
    await wait(1500);
    const playingFirst = await songName(tab);
    await wait(28500);
    const playingNext = await songName(tab);
    await tab.click('#btn-music');
    await wait(400);
    record('一首放完会自己接着放下一首，而且不是同一首', playingFirst === '铃儿响叮当' && playingNext.length > 0 && playingNext !== playingFirst, `先放“${playingFirst}”，放完后接着是“${playingNext}”`);
    const rendered = await tab.evaluate(async (list) => {
      const out = {};
      for (const id of list) out[id] = await window.__xmastree.renderSong(id, 6);
      return out;
    }, songs.slice(1));
    const quiet = Object.entries(rendered).filter(([, result]) => !result || result.rms < 0.02);
    const loud = Object.entries(rendered).filter(([, result]) => result && result.peak >= 0.99);
    record('十一首歌每一首都离线渲染出了声音（旋律和伴奏都有），音量正常、没有爆音', quiet.length === 0 && loud.length === 0 && Object.values(rendered).every((result) => result.notes > 100), Object.entries(rendered).map(([id, result]) => `${id} 平均 ${result.rms.toFixed(3)} 峰值 ${result.peak.toFixed(2)}，${result.seconds} 秒`).join('；'));

    // 场景：夜色、雪量、风、树下摆件
    await openSettings(tab, 'scene');
    for (const scene of ['aurora', 'dusk', 'night']) {
      await tab.click(`[data-scene="${scene}"]`);
      await wait(900);
      record(`夜色可以换成“${scene}”，画面正常`, (await state(tab, 'scene')) === scene);
      await tab.screenshot({ path: path.join(shots, `scene-${scene}.png`) });
    }
    await tab.focus('#range-snow');
    await tab.keyboard.press('End');
    await tab.keyboard.press('Home');
    await tab.keyboard.press('ArrowRight');
    await wait(200);
    record('雪量滑块可以用键盘调整', (await state(tab, 'snow')) === 1, `雪量 ${await state(tab, 'snow')}`);
    await tab.click('[data-wind="gusty"]');
    await tab.click('[data-wind="calm"]');
    record('风力可以调节', (await state(tab, 'wind')) === 'calm');
    await tab.click('[data-wind="breeze"]');
    for (const prop of ['snowman', 'reindeer', 'cabin', 'lamps']) {
      await tab.click(`[data-prop="${prop}"]`);
      await wait(150);
      const off = await state(tab, prop);
      await tab.click(`[data-prop="${prop}"]`);
      await wait(150);
      record(`树下摆件“${prop}”可以收起和摆出来`, off === false && (await state(tab, prop)) === true);
    }
    await closeSettings(tab);

    // 显示：自动旋转与操作栏同步、画质、隐藏界面
    await tab.click('#btn-rotate');
    await openSettings(tab, 'view');
    record('操作栏上的自动旋转按钮与设置面板保持同步', (await state(tab, 'autoRotate')) === true && (await pressed(tab, '[data-auto-rotate="true"]')) === 'true' && (await pressed(tab, '#btn-rotate')) === 'true');
    await tab.click('[data-auto-rotate="false"]');
    await wait(200);
    record('在设置面板里关闭自动旋转，操作栏按钮随之复原', (await pressed(tab, '#btn-rotate')) === 'false');
    await tab.click('[data-quality="low"]');
    await tab.click('[data-quality="high"]');
    await tab.click('[data-quality="auto"]');
    record('画质可以在三档之间切换', (await state(tab, 'quality')) === 'auto');
    await openSettings(tab, 'view');
    await tab.click('#btn-hide-ui');
    await wait(1400);
    const quietView = await tab.evaluate(() => ({ quiet: document.body.classList.contains('is-quiet'), rail: getComputedStyle(document.getElementById('rail')).display, reveal: !document.getElementById('btn-show-ui').hidden, camera: window.__xmastree.camera.position.x }));
    await tab.screenshot({ path: path.join(shots, 'quiet.png') });
    await tab.keyboard.press('h');
    await wait(600);
    const loudView = await tab.evaluate(() => ({ quiet: document.body.classList.contains('is-quiet'), rail: getComputedStyle(document.getElementById('rail')).display, reveal: !document.getElementById('btn-show-ui').hidden }));
    record('隐藏界面后只剩画面，树回到正中，按 H 键找回界面', quietView.quiet && quietView.rail === 'none' && quietView.reveal && !loudView.quiet && loudView.rail !== 'none' && !loudView.reveal, JSON.stringify({ quietView, loudView }));
    await openSettings(tab, 'view');
    await tab.click('#btn-hide-ui');
    await wait(400);
    await tab.click('#btn-show-ui');
    await wait(400);
    record('点右上角的按钮也能找回界面', !(await tab.evaluate(() => document.body.classList.contains('is-quiet'))));

    // 关于页面
    await openSettings(tab, 'view');
    await tab.click('#btn-about');
    await wait(400);
    const aboutOpen = await tab.evaluate(() => ({ shown: !document.getElementById('modal-about').hidden, inside: document.getElementById('modal-about').contains(document.activeElement) }));
    const aboutText = await tab.evaluate(() => document.getElementById('about-body').textContent);
    // 版本记录要把每一个版本都列出来：从 V0.0.5 到 V0.0.7 的说明一度漏了，最后一条还错标成了当时的版本号。
    const history = await tab.evaluate(() => Array.from(document.querySelectorAll('#about-body ul li')).map((li) => ({ version: li.querySelector('b')?.textContent || '', text: li.querySelector('span')?.textContent || '' })));
    record('关于页面的版本记录列出了每一个版本，最后一条是当前版本', history.map((item) => item.version).join(',') === 'V0.0.1,V0.0.2,V0.0.3,V0.0.4,V0.0.5,V0.0.6,V0.0.7,V1.0.0' && history.every((item) => item.text.length > 10) && history[history.length - 1].version === version, history.map((item) => item.version).join(' '));
    let stayedInside = true;
    for (let i = 0; i < 4; i++) {
      await tab.keyboard.press('Tab');
      stayedInside &&= await tab.evaluate(() => document.getElementById('modal-about').contains(document.activeElement));
    }
    await tab.screenshot({ path: path.join(shots, 'about.png') });
    await tab.keyboard.press('Escape');
    await wait(300);
    const aboutClosed = await tab.evaluate(() => ({ hidden: document.getElementById('modal-about').hidden, focus: document.activeElement.id, panelOpen: !document.getElementById('panel-more').hidden }));
    record('关于页面可以打开，内容包含版本、作者、创作说明、音乐来源和许可', aboutOpen.shown && [version, '潜水喵喵鱼', 'MIT OR Apache-2.0', 'MIT License', 'Copyright (c) 2026 潜水喵喵鱼', 'Copyright © 2010-2026 three.js authors', 'Apache License', 'Version 2.0, January 2004', '创作说明', '十一首'].every((text) => aboutText.includes(text)), `正文 ${aboutText.length} 字`);
    record('关于页面打开时焦点留在页面内，按 Esc 关闭后回到“关于”按钮', aboutOpen.inside && stayedInside && aboutClosed.hidden && aboutClosed.focus === 'btn-about' && aboutClosed.panelOpen, JSON.stringify(aboutClosed));
    await tab.click('#btn-about');
    await wait(300);
    await tab.mouse.click(20, 20);
    await wait(300);
    record('点关于页面的暗处也能关闭它', await tab.evaluate(() => document.getElementById('modal-about').hidden));
    record('设置面板底部的“关于”按钮显示版本号', (await tab.evaluate(() => document.querySelector('.about-link__version').textContent)) === version);
    await closeSettings(tab);

    // 装饰上限：在树身上不同的位置连续点击，直到挂满。
    await tab.click('.rail [data-item="bauble"]');
    let clicks = 0;
    let full = await stats(tab);
    while (full.ornaments < 160 && clicks < 1400) {
      await clickTree(tab, 20, clicks);
      clicks += 20;
      full = await stats(tab);
    }
    full = await stats(tab);
    await tab.mouse.click(CENTER, 620);
    await wait(200);
    const capped = await tab.evaluate(() => ({ count: window.__xmastree.stats().ornaments, toast: document.getElementById('toast').textContent }));
    record('装饰数量有上限（160 件）', capped.count === 160, `点击 ${clicks} 次后 ${capped.count} 件；再点一次的提示“${capped.toast}”`);
    record('挂满后帧率仍不低于 25', full.fps >= 25, `${full.fps} 帧/秒，${full.drawCalls} 次绘制，${full.triangles} 个三角形`);
    await tab.screenshot({ path: path.join(shots, 'desktop-full.png') });

    // 雪地上的摆件也有上限。
    await tab.click('.rail [data-item="present"]');
    // 摆件是可以点到的：点在已经摆好的摆件上，它只会跳一下，不会再摆一件。所以在雪地上换着位置摆，直到摆满。
    for (const y of [748, 784, 820, 856, 886]) {
      // 左下角有"树下 / 小屋 / 手势"三个按钮（约 y 834 到 880）：856 这一行从它们右边开始点，
      // 不然会点进小屋、把手势面板打开，后面的检查全乱。
      for (let x = y === 856 ? 260 : 36; x <= 1400 && (await onSnow(tab)) < 40; x += 44) {
        // 树下堆着礼物的地方不放。
        if (x > 290 && x < 770 && y < 880) continue;
        await tab.mouse.click(x, y);
      }
      if ((await onSnow(tab)) >= 40) break;
    }
    // 摆满以后再点一次，应该提示已经摆满了。
    await tab.mouse.click(1000, 890);
    await wait(600);
    const snowFull = await tab.evaluate(() => ({ ground: window.__xmastree.stats().ground, toast: document.getElementById('toast').textContent }));
    record('雪地上的摆件有上限（40 件）', snowFull.ground === 40 && snowFull.toast.includes('摆满'), `${snowFull.ground} 件；提示“${snowFull.toast}”`);
    await tab.click('.rail [data-item="lantern"]');
    for (let i = 0; i < 30; i++) await tab.mouse.click(1150 - (i % 3) * 90, 260 + (i % 5) * 10);
    await wait(600);
    const lanternCap = (await stats(tab)).lanterns;
    record('许愿灯同时最多 23 盏，不会越放越多', lanternCap <= 23 && lanternCap > 0, `${lanternCap} 盏`);

    // 挂满之后恢复默认
    await openSettings(tab, 'dress');
    await tab.click('#btn-reset');
    await wait(200);
    await tab.click('#btn-reset');
    await wait(400);
    record('挂满后仍能恢复默认，雪地上的摆件也换成这一档配好的那套', (await count(tab)) === 84 && (await onSnow(tab)) === 18, `树上 ${await count(tab)} 件，雪地上 ${await onSnow(tab)} 件`);

    // 密集档给用户留的余量：默认那套之外，至少还能再摆 20 件。开一个全新的页面来量，不带前面检查留下的东西。
    {
      const margin = await browser.newContext();
      const fresh = await margin.newPage();
      await fresh.goto(url);
      await fresh.waitForFunction(() => Boolean(window.__xmastree), null, { timeout: 20000 });
      await fresh.waitForFunction(() => window.__xmastree.stats().intro === null, null, { timeout: 20000 });
      await fresh.click('.rail [data-item="present"]');
      await wait(300);
      let marginPlaced = 0;
      let marginRounds = 0;
      while (marginPlaced < 20 && marginRounds < 70) {
        marginRounds += 1;
        // 转一下视角再点同一个雪地落点：世界里的落点跟着转，才摆得开。
        if (marginRounds > 1) {
          await fresh.keyboard.press('ArrowLeft');
          await fresh.keyboard.press('ArrowLeft');
          await wait(280);
        }
        await fresh.mouse.click(272, 684);
        await wait(260);
        const now = await fresh.evaluate(() => window.__xmastree.stats());
        // 转着转着点到小木屋的门会进屋：退回来接着摆。
        if (now.place !== 'tree') {
          await fresh.click('[data-place="tree"]');
          await wait(1600);
          continue;
        }
        marginPlaced = now.ground - 18;
      }
      record('密集档默认之外还能再摆 20 件', marginPlaced >= 20, `多摆了 ${marginPlaced} 件（${marginRounds} 轮），雪地上共 ${marginPlaced + 18} 件`);
      await margin.close();
    }

    // 反复挂上、取下心愿卡和摆件之后，显卡上的几何体和贴图数量不应该增加。
    // 第一张心愿卡会让显卡上多一个一直复用的小几何体（V0.0.5 起就这样，只多这一个、不累积）。
    // 先挂一张再取下把它建好，之后量的才是“反复挂取”的净变化。
    await tab.click('.rail [data-item="wish"]');
    await wait(250);
    await tab.fill('#input-wish', '预备一张');
    await tab.click('#btn-wish');
    await wait(250);
    const warmSpot = await bareSpot(tab, TREE_SPOTS);
    await tab.mouse.click(warmSpot[0], warmSpot[1]);
    await wait(400);
    await openSettings(tab, 'dress');
    await tab.click('#btn-undo');
    await wait(300);
    await closeSettings(tab);
    const memoryBefore = await tab.evaluate(() => window.__xmastree.memory());
    const countBeforeCards = await count(tab);
    for (let i = 0; i < 12; i++) {
      await tab.click('.rail [data-item="wish"]');
      await wait(250);
      await tab.fill('#input-wish', `心愿${i}`);
      await tab.click('#btn-wish');
      await wait(250);
      const spot = await bareSpot(tab, TREE_SPOTS);
      await tab.mouse.click(spot[0], spot[1]);
      await wait(350);
    }
    const memoryAfterWish = await tab.evaluate(() => window.__xmastree.memory());
    const cardsHung = (await count(tab)) - countBeforeCards;
    await openSettings(tab, 'dress');
    for (let i = 0; i < 12; i++) {
      await tab.click('#btn-undo');
      await wait(120);
    }
    const memoryAfterUndo = await tab.evaluate(() => window.__xmastree.memory());
    record('每挂一张心愿卡只多一张贴图，取下后全部释放', cardsHung > 0 && memoryAfterWish.textures - memoryBefore.textures === cardsHung && memoryAfterUndo.textures === memoryBefore.textures && memoryAfterUndo.geometries === memoryBefore.geometries, `挂上 ${cardsHung} 张心愿卡；贴图 ${memoryBefore.textures} → ${memoryAfterWish.textures} → ${memoryAfterUndo.textures}，几何体 ${memoryBefore.geometries} → ${memoryAfterUndo.geometries}`);
    await closeSettings(tab);

    // 省电：没人操作时帧率有上限；测量时可以解除。
    await wait(2600);
    const idleFps = (await stats(tab)).fps;
    await tab.evaluate(() => window.__xmastree.setUncapped(true));
    await wait(2300);
    const freeFps = (await stats(tab)).fps;
    await tab.evaluate(() => window.__xmastree.setUncapped(false));
    record('没人操作时不再追着显示器的刷新率画', freeFps < 80 || idleFps <= 75, `空闲 ${idleFps} 帧/秒，解除上限后 ${freeFps} 帧/秒`);

    // 保存图片
    const downloading = tab.waitForEvent('download', { timeout: 10000 });
    await tab.click('#btn-save');
    const download = await downloading;
    const saved = path.join(shots, 'saved.png');
    await download.saveAs(saved);
    const bytes = fs.readFileSync(saved);
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    record('保存图片得到一张与窗口等大的 PNG', bytes.subarray(1, 4).toString() === 'PNG' && width === 1440 && height === 900, `${download.suggestedFilename()}，${width}×${height}，${(bytes.length / 1024).toFixed(0)} KB`);

    // 全屏
    await openSettings(tab, 'view');
    await tab.click('[data-full="true"]');
    await wait(800);
    const fullscreen = await tab.evaluate(() => ({ active: Boolean(document.fullscreenElement), chosen: window.__xmastree.state.get('fullscreen'), toast: document.getElementById('toast').textContent }));
    record('全屏显示（被浏览器拒绝时会给出提示）', fullscreen.active === true || fullscreen.chosen === false, `实际全屏 ${fullscreen.active}；提示“${fullscreen.toast}”`);
    if (fullscreen.active) {
      await tab.keyboard.press('Escape');
      await wait(500);
    }
    await closeSettings(tab);

    // 宿主外观：浅色
    await tab.evaluate(() => document.documentElement.style.setProperty('--zwork-preview-mode', 'light'));
    await wait(1600);
    const light = await tab.evaluate(() => document.documentElement.dataset.appearance);
    await tab.screenshot({ path: path.join(shots, 'light-1440.png') });
    record('宿主设为浅色外观时页面跟随', light === 'light', `外观 ${light}`);
    await tab.evaluate(() => document.documentElement.style.removeProperty('--zwork-preview-mode'));
    await wait(1600);

    // 文字放大一倍
    await tab.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
    await wait(500);
    record('文字放大一倍后操作栏仍在窗口内', await withinViewport(tab, '#rail'));
    await tab.evaluate(() => { document.documentElement.style.fontSize = ''; });

    record('整个过程控制台没有报错和警告', errors.length === 0, errors.slice(0, 5).join('；'));
    await context.close();

    // 系统的“减少动态效果”
    for (const reducedMotion of ['reduce', 'no-preference']) {
      const reduced = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion });
      const opened = await openPage(reduced);
      await wait(2200);
      // “去系统设置里打开动画”的通知在打开页面约 1.6 秒后出现、显示 2.8 秒，之后可能被别的通知接替，所以要在这个时候读。
      const earlyToast = await opened.tab.evaluate(() => document.getElementById('toast').textContent);
      const a = await stats(opened.tab);
      const paused = await opened.tab.evaluate(() => window.__xmastree.state.get('motionPaused'));
      const snowA = await opened.tab.evaluate(() => window.__xmastree.stats().snowTime);
      await wait(700);
      const b = await stats(opened.tab);
      const snowB = await opened.tab.evaluate(() => window.__xmastree.stats().snowTime);
      const levels = await opened.tab.evaluate(() => [10, 90, 170, 240].map((index) => window.__xmastree.bulb(index)[3]));
      const motionLevel = await opened.tab.evaluate(() => document.documentElement.dataset.motionLevel);
      const expectedCalm = reducedMotion === 'reduce';
      await wait(1800);
      const notice = await opened.tab.evaluate(() => ({ shown: !document.getElementById('notice-motion').hidden, toast: document.getElementById('toast').textContent }));
      record(`系统${expectedCalm ? '开启' : '未开启'}“减少动态效果”时，${expectedCalm ? '显示' : '不显示'}“去系统设置里打开动画”的提示`, notice.shown === expectedCalm && (expectedCalm ? earlyToast.includes('系统设置里打开动画') : !earlyToast.includes('动画效果') && !notice.toast.includes('动画效果')), `说明${notice.shown ? '显示' : '隐藏'}；刚打开时的通知“${earlyToast}”，后来“${notice.toast}”`);
      // 不播入场时，灯的计时直接从入场结束的时刻（3.4 秒）开始。
      const passes = paused === false && snowB > snowA && levels.every((value) => value > 0.05) && motionLevel === (expectedCalm ? 'reduced' : 'full') && (expectedCalm ? a.lightTime >= 3.4 : true);
      record(`系统${expectedCalm ? '开启' : '未开启'}“减少动态效果”时默认都有飘雪且灯已亮`, passes, `动效暂停 ${paused}，飘雪时间 ${snowA.toFixed(1)} → ${snowB.toFixed(1)}，灯的计时 ${a.lightTime.toFixed(1)}，灯亮度 ${levels.map((value) => value.toFixed(2)).join('，')}，页面识别到的动效级别 ${motionLevel}`);
      await reduced.close();
    }

    // 系统设置在页面打开之后才改变：页面要立刻做出反应，不需要刷新。
    {
      const live = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
      const opened = await openPage(live);
      await wait(1500);
      const before = await opened.tab.evaluate(() => document.documentElement.dataset.motionLevel);
      await opened.tab.emulateMedia({ reducedMotion: 'reduce' });
      await wait(1600);
      const during = await opened.tab.evaluate(() => ({ level: document.documentElement.dataset.motionLevel, notice: !document.getElementById('notice-motion').hidden, toast: document.getElementById('toast').textContent }));
      await opened.tab.emulateMedia({ reducedMotion: 'no-preference' });
      await wait(1600);
      const after = await opened.tab.evaluate(() => ({ level: document.documentElement.dataset.motionLevel, notice: !document.getElementById('notice-motion').hidden }));
      record('系统动画设置在打开页面后改变时，页面立即跟随并更新提示', before === 'full' && during.level === 'reduced' && during.notice && after.level === 'full' && !after.notice, `之前 ${before}，关闭动画后 ${during.level}（提示${during.notice ? '显示' : '隐藏'}），重新打开后 ${after.level}（提示${after.notice ? '显示' : '隐藏'}）；通知“${during.toast}”`);
      await live.close();
    }

    // 画面暂停期间，宿主切换明暗也要生效。
    {
      const still = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
      const opened = await openPage(still);
      await opened.tab.evaluate(() => window.__xmastree.state.set('motionPaused', true));
      await wait(1200);
      await opened.tab.evaluate(() => document.documentElement.style.setProperty('--zwork-preview-mode', 'light'));
      await wait(1800);
      const followed = await opened.tab.evaluate(() => document.documentElement.dataset.appearance);
      record('画面暂停时宿主切换到浅色外观，页面照样跟随', followed === 'light', `外观 ${followed}`);
      await still.close();
    }

    // 平板、笔记本与手机。窗口窄于 720 像素或矮于 680 像素时，操作栏是精简形态（第三个参数为 true）。
    for (const [name, options, mini] of [
      ['tablet-768', { viewport: { width: 768, height: 1024 } }, false],
      ['laptop-1024', { viewport: { width: 1024, height: 768 } }, false],
      ['laptop-1366x650', { viewport: { width: 1366, height: 650 } }, true],
      ['laptop-1440x700', { viewport: { width: 1440, height: 700 }, deviceScaleFactor: 1 }, false],
      ['phone-390', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, true],
      ['phone-320', { viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, true],
    ]) {
      const mobile = await browser.newContext({ ...options, reducedMotion: 'no-preference' });
      const opened = await openPage(mobile);
      await wait(2600);
      const railInside = await withinViewport(opened.tab, '#rail');
      const overflow = await opened.tab.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      const fps = (await stats(opened.tab)).fps;
      const touch = Boolean(options.hasTouch);
      const tap = async (selector) => (touch ? opened.tab.tap(selector) : opened.tab.click(selector));
      const center = await opened.tab.evaluate(() => (window.innerWidth - parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rail-edge')) - 16) / 2);
      await opened.tab.screenshot({ path: path.join(shots, `${name}.png`) });
      // 选一件挂饰
      if (mini) {
        await tap('#btn-mini-item');
        await wait(450);
        await tap('#sheet-items [data-item="gingerbread"]');
      } else await tap('.rail [data-item="gingerbread"]');
      await wait(300);
      if (touch) await opened.tab.touchscreen.tap(center, options.viewport.height * 0.52);
      else await opened.tab.mouse.click(center, options.viewport.height * 0.52);
      await wait(600);
      const hung = await count(opened.tab);
      // 选一件摆件放到雪地上
      if (mini) {
        await tap('#btn-mini-item');
        await wait(450);
        await tap('#sheet-items [data-item="sapling"]');
      } else await tap('.rail [data-item="sapling"]');
      await wait(300);
      // 左下角有“树下 / 小屋 / 手势”的按钮，点的位置要在它的右边。
      const snowX = mini ? options.viewport.width * 0.22 : Math.max(options.viewport.width * 0.26, 272);
      const snowY = options.viewport.height * 0.95;
      if (touch) await opened.tab.touchscreen.tap(snowX, snowY);
      else await opened.tab.mouse.click(snowX, snowY);
      await wait(600);
      const placed = await onSnow(opened.tab);
      const sheetsInside = [];
      if (mini) {
        await tap('#btn-mini-theme');
        await wait(450);
        sheetsInside.push(await withinViewport(opened.tab, '#sheet-themes'), await opened.tab.evaluate(() => { const a = document.getElementById('sheet-themes').getBoundingClientRect(); const b = document.getElementById('rail').getBoundingClientRect(); return a.right <= b.left + 1; }));
        await opened.tab.screenshot({ path: path.join(shots, `${name}-themes.png`) });
        await tap('#btn-mini-theme');
        await wait(350);
      }
      await tap('#btn-more');
      await wait(500);
      for (const tabName of ['lights', 'dress', 'scene', 'sound', 'view']) {
        await tap(`#tab-${tabName}`);
        await wait(200);
        sheetsInside.push(await withinViewport(opened.tab, '#panel-more'));
        if (tabName === 'sound') await opened.tab.screenshot({ path: path.join(shots, `${name}-sound.png`) });
      }
      await tap('#btn-about');
      await wait(400);
      const aboutInside = await withinViewport(opened.tab, '.modal__card');
      await opened.tab.screenshot({ path: path.join(shots, `${name}-about.png`) });
      await opened.tab.keyboard.press('Escape');
      await wait(250);
      await tap('#btn-close-more');
      await wait(400);
      if (mini) {
        await tap('#btn-mini-item');
        await wait(450);
        await tap('#sheet-items [data-item="wish"]');
      } else await tap('.rail [data-item="wish"]');
      await wait(500);
      const wishInside = await withinViewport(opened.tab, '#panel-wish');
      await opened.tab.screenshot({ path: path.join(shots, `${name}-wish.png`) });
      if (touch) {
        // 双指缩放不算点按，不应该挂上东西。
        await opened.tab.evaluate(() => { document.getElementById('panel-wish').hidden = true; });
        const session = await mobile.newCDPSession(opened.tab);
        const beforePinch = (await stats(opened.tab)).ornaments + (await onSnow(opened.tab));
        const x = options.viewport.width / 2;
        const y = options.viewport.height / 2;
        await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
        await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }, { x: x + 55, y: y + 50, id: 2 }] });
        await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 60, y: y + 10, id: 1 }, { x: x + 56, y: y + 51, id: 2 }] });
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: x - 60, y: y + 10, id: 1 }] });
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await wait(600);
        const afterPinch = (await stats(opened.tab)).ornaments + (await onSnow(opened.tab));
        record(`${name}：双指缩放不会误挂东西`, afterPinch === beforePinch, `${beforePinch} → ${afterPinch}`);
        await session.detach();
      }
      record(`${name}：操作栏、各面板、心愿卡片和关于页面都在窗口内，${touch ? '点按' : '点击'}能挂装饰、能摆摆件`, railInside && sheetsInside.every(Boolean) && wishInside && aboutInside && !overflow && hung === 85 && placed === 19, `操作栏 ${railInside}，各面板 ${sheetsInside.join('/')}，心愿卡片 ${wishInside}，关于页面 ${aboutInside}，横向溢出 ${overflow}，挂饰后 ${hung} 件，雪地上 ${placed} 件，${fps} 帧/秒`);
      record(`${name}：控制台没有报错和警告`, opened.errors.length === 0, opened.errors.slice(0, 3).join('；'));
      await mobile.close();
    }

    // 存档被改坏，或来自旧版本
    {
      const broken = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await broken.addInitScript(() => {
        localStorage.setItem('xmastree.v2', JSON.stringify({ settings: { theme: 'hacked', snow: 'abc', mode: 7, motionPaused: 'yes', density: 'nope', gifts: 999, volume: -5, ornament: 'bomb', song: 'nope' }, decorations: [{ type: '<img src=x>', y: 'x', a: null }, { type: 'bauble', y: 2, a: 1 }, null], ground: [{ kind: 'bomb', x: 1, z: 1 }, { kind: 'sapling', x: 'a', z: 1 }, { kind: 'present', x: 90, z: 0 }] }));
      });
      const opened = await openPage(broken);
      await wait(1500);
      const recovered = await opened.tab.evaluate(() => ({ theme: window.__xmastree.state.get('theme'), snow: window.__xmastree.state.get('snow'), mode: window.__xmastree.state.get('mode'), density: window.__xmastree.state.get('density'), gifts: window.__xmastree.state.get('gifts'), volume: window.__xmastree.state.get('volume'), song: window.__xmastree.state.get('song'), item: window.__xmastree.state.get('ornament'), ornaments: window.__xmastree.stats().ornaments, ground: window.__xmastree.stats().ground }));
      record('存档被改坏时回到默认设置，只保留合法的挂饰，地上的摆件回到这一档配好的那套', recovered.theme === 'gold' && recovered.snow === 55 && recovered.mode === 'twinkle' && recovered.density === 'normal' && recovered.gifts === 14 && recovered.volume === 0 && recovered.song === 'auto' && recovered.item === 'bauble' && recovered.ornaments === 1 && recovered.ground === 18 && opened.errors.length === 0, JSON.stringify(recovered));
      await broken.close();
    }
    {
      const legacy = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await legacy.addInitScript(() => {
        localStorage.setItem('xmastree.v2', JSON.stringify({ version: 3, settings: { theme: 'ice', snow: 20, glow: 80 }, decorations: [{ type: 'candy', y: 2, a: 1, text: '' }, { type: 'wish', y: 2.5, a: 2, text: '旧版本的心愿' }] }));
      });
      const opened = await openPage(legacy);
      await wait(1500);
      const kept = await opened.tab.evaluate(() => ({ theme: window.__xmastree.state.get('theme'), snow: window.__xmastree.state.get('snow'), glow: window.__xmastree.state.get('glow'), ornaments: window.__xmastree.stats().ornaments, ground: window.__xmastree.stats().ground }));
      record('上一版本的存档可以原样读入，地上的摆件按新默认补一套', kept.theme === 'ice' && kept.snow === 20 && kept.glow === 80 && kept.ornaments === 2 && kept.ground === 18, JSON.stringify(kept));
      await legacy.close();
    }

    // 设备不支持浮点渲染缓冲：退回到不带辉光的直接渲染
    {
      const plain = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await plain.addInitScript(() => {
        const original = WebGL2RenderingContext.prototype.getExtension;
        WebGL2RenderingContext.prototype.getExtension = function (name) {
          return name === 'EXT_color_buffer_float' || name === 'EXT_color_buffer_half_float' ? null : original.call(this, name);
        };
      });
      const opened = await openPage(plain);
      await wait(2500);
      const plainStats = await stats(opened.tab);
      await opened.tab.screenshot({ path: path.join(shots, 'no-bloom.png') });
      record('设备不支持浮点渲染缓冲时退回到不带辉光的渲染', plainStats.bloom === false && plainStats.fps > 0 && opened.errors.filter((message) => !message.includes('EXT_color_buffer_float extension not supported')).length === 0, `辉光 ${plainStats.bloom}，${plainStats.fps} 帧/秒；控制台信息 ${opened.errors.length} 条（来自 Three.js 内部的一张贴图）`);
      await plain.close();
    }

    // 旧版本升上来：存档里的装饰档位还是旧的四档之一，打开时按新的默认档（密集）重新挂一套。
    {
      const upgrade = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await upgrade.addInitScript(() => {
        localStorage.setItem('xmastree.v2', JSON.stringify({ version: 4, settings: { dressing: 'normal' }, decorations: [{ type: 'bauble', y: 2, a: 0.5, text: '' }], ground: [] }));
      });
      const opened = await openPage(upgrade);
      await wait(2500);
      const upgraded = await opened.tab.evaluate(() => ({ dressing: window.__xmastree.state.get('dressing'), ornaments: window.__xmastree.stats().ornaments, ground: window.__xmastree.stats().ground }));
      record('旧版本的装饰档位升上来时按密集档重新挂：树上 84 件、雪地上补好 18 件', upgraded.dressing === 'dense' && upgraded.ornaments === 84 && upgraded.ground === 18, JSON.stringify(upgraded));
      await upgrade.close();
    }
  } finally {
    await browser.close();
  }

  // 连续加载多次，确认没有出现整帧全黑的画面。
  {
    const steady = await chromium.launch({ channel: 'msedge', headless: true });
    let dark = 0;
    const loads = 12;
    for (let i = 0; i < loads; i++) {
      const context = await steady.newContext({ viewport: { width: i % 2 ? 520 : 1440, height: i % 2 ? 900 : 900 } });
      const opened = await openPage(context);
      await wait(2600);
      // 直接从显卡读出画面的平均亮度（0 到 255）。正常的夜景在 30 以上，整帧发黑时接近 0。
      const bright = await opened.tab.evaluate(() => window.__xmastree.brightness());
      if (!(bright > 12)) dark++;
      await context.close();
    }
    await steady.close();
    record(`连续加载 ${loads} 次，没有出现整帧发黑的画面`, dark === 0, `${dark} 次偏暗`);
  }

  const failed = results.filter((result) => !result.pass);
  console.log(`\n共 ${results.length} 项，通过 ${results.length - failed.length} 项，失败 ${failed.length} 项。截图在 ${shots}`);
  process.exitCode = failed.length ? 1 : 0;
}

run().catch((error) => {
  console.error('检查脚本本身出错：', error);
  process.exitCode = 2;
});
