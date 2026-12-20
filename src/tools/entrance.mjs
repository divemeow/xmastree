// 入场动画和默认音乐的行为检查：逐项实际操作，记录通过与否。
// 用法：node tools/entrance.mjs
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
const file = path.resolve(here, '..', '..', 'release', `xmastree-${version}.html`);
const url = pathToFileURL(file).href;
const out = path.join(os.tmpdir(), 'xmastree-build', 'v5', 'shots');
fs.mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function record(name, pass, detail) {
  results.push({ name, pass });
  console.log(`${pass ? '通过' : '失败'}  ${name}${detail ? `  （${detail}）` : ''}`);
}
const distance = (p) => Math.round(Math.hypot(p[0], p[1] - 2.15, p[2]) * 100) / 100;
const view = (tab) => tab.evaluate(() => {
  const s = window.__xmastree.stats();
  const opacity = (sel) => Math.round(parseFloat(getComputedStyle(document.querySelector(sel)).opacity) * 100) / 100;
  const toast = document.getElementById('toast');
  return {
    intro: s.intro,
    light: Math.round(s.lightTime * 100) / 100,
    camera: s.camera,
    title: opacity('.masthead__title'),
    rail: opacity('#rail'),
    hint: opacity('#hint'),
    marker: document.documentElement.getAttribute('data-intro'),
    scatter: Math.round(window.__xmastree.scatter() * 100) / 100,
    music: document.getElementById('btn-music').getAttribute('aria-pressed'),
    song: document.getElementById('playing-name').textContent,
    pill: !document.getElementById('btn-skip').hidden,
    toast: toast.classList.contains('is-hidden') ? '' : toast.textContent,
  };
}).then((v) => ({ ...v, distance: distance(v.camera) }));

async function open(browser, options = {}, init) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'no-preference', acceptDownloads: true, ...options });
  if (init) await context.addInitScript(init);
  const tab = await context.newPage();
  const errors = [];
  tab.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
  tab.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await tab.goto(url);
  await tab.waitForFunction(() => Boolean(window.__xmastree), null, { timeout: 20000 });
  return { context, tab, errors };
}
const settled = (tab) => tab.waitForFunction(() => window.__xmastree.stats().intro === null, null, { timeout: 12000 });

// 模拟“浏览器要等用户操作过才允许出声”：操作之前 audio 环境一直是挂起的。
const BLOCKED = () => {
  let unlocked = false;
  const mark = () => { unlocked = true; };
  window.addEventListener('pointerdown', mark, true);
  window.addEventListener('keydown', mark, true);
  Object.defineProperty(Navigator.prototype, 'userActivation', {
    configurable: true,
    get() {
      return { get hasBeenActive() { return unlocked; }, get isActive() { return unlocked; } };
    },
  });
  const Native = window.AudioContext || window.webkitAudioContext;
  window.AudioContext = class extends Native {
    resume() { return unlocked ? super.resume() : new Promise(() => {}); }
  };
};

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });

  // A. 正常入场
  {
    const { context, tab, errors } = await open(browser);
    await wait(250);
    const early = await view(tab);
    await wait(500);
    const hintLater = (await view(tab)).hint;
    await wait(1600);
    const mid = await view(tab);
    await tab.screenshot({ path: path.join(out, 'beh-mid.png') });
    await settled(tab);
    const end = await view(tab);
    await wait(1400);
    const after = await view(tab);
    record('入场进行中：标题和操作栏从透明开始出现', early.marker === 'play' && early.title === 0 && early.rail === 0 && early.intro !== null && early.intro < 0.6, JSON.stringify(early));
    record('入场刚开始时操作提示不显示，也不会闪一下', early.hint === 0 && hintLater === 0, `0.25 秒时 ${early.hint}，0.75 秒时 ${hintLater}`);
    record('入场开头圣诞树是散开的一团星尘，聚拢成树以后才回到原位', early.scatter > 0.8 && mid.scatter === 0 && end.scatter === 0, `散开的程度：0.25 秒时 ${early.scatter}，中途 ${mid.scatter}，结束 ${end.scatter}`);
    record('入场途中镜头由远及近，标题在 1.4 秒后、操作栏在 1.78 秒后出现', early.distance > end.distance + 0.5 && mid.distance < early.distance && mid.title > 0.5 && mid.rail > 0.5, `镜头距离 ${early.distance} → ${mid.distance} → ${end.distance}；中途标题 ${mid.title}，操作栏 ${mid.rail}`);
    record('入场结束后镜头回到平时的取景，标题和操作栏完全显示', end.marker === null && end.title === 1 && end.rail === 1, JSON.stringify(end));
    record('入场结束后操作提示出现', after.hint === 1, `提示透明度 ${after.hint}，通知“${after.toast}”`);
    record('入场结束时音乐自动开始：按钮显示开着，左上角出现曲名，不弹通知', end.music === 'true' && end.pill && end.song.length > 0 && end.toast === '', JSON.stringify(end));
    await tab.click('#btn-music');
    await wait(500);
    const off = await view(tab);
    await tab.click('#btn-music');
    await wait(700);
    const on = await view(tab);
    record('音乐按钮可以手动关掉再打开', off.music === 'false' && !off.pill && on.music === 'true' && on.pill, `关：按钮 ${off.music}、通知“${off.toast}”；开：按钮 ${on.music}、曲名“${on.song}”`);
    record('入场过程控制台没有报错和警告', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // B. 一开始操作就尽快收尾，镜头不硬跳
  {
    const { context, tab } = await open(browser);
    await tab.waitForFunction(() => { const t = window.__xmastree.stats().intro; return t !== null && t > 0.45; }, null, { timeout: 12000 });
    await tab.mouse.move(649, 450);
    await tab.mouse.down();
    await tab.mouse.move(700, 460, { steps: 4 });
    const samples = [];
    for (let i = 0; i < 18; i++) {
      samples.push((await view(tab)).distance);
      await wait(55);
    }
    await tab.mouse.up();
    const state = await view(tab);
    const largest = Math.max(...samples.slice(1).map((value, i) => samples[i] - value));
    record('入场途中拖动画面：入场很快收尾，镜头平滑到位而不是硬跳', state.intro === null && state.title === 1 && state.rail === 1 && largest < 0.45, `镜头距离 ${samples.join(' → ')}；相邻两次采样最多变化 ${largest.toFixed(2)}`);
    await context.close();
  }

  // C. 系统开启“减少动态效果”
  {
    const { context, tab, errors } = await open(browser, { reducedMotion: 'reduce' });
    await wait(500);
    const state = await view(tab);
    await wait(6000);
    const later = await view(tab);
    record('系统开启“减少动态效果”时不播入场：一打开就是亮好灯的完整画面，界面直接显示', state.intro === null && state.marker === null && state.light >= 3.4 && state.title === 1 && state.rail === 1, JSON.stringify(state));
    // 音乐同样是默认打开的：浏览器允许就直接放，不允许时提示点一下，点一下就开始。
    const direct = later.music === 'true' && later.pill;
    if (!direct) await tab.mouse.click(400, 760);
    await wait(800);
    const playing = await view(tab);
    record('这时音乐同样是默认打开的：直接放，或者点一下就开始', playing.music === 'true' && playing.pill && (direct || later.toast === '点一下页面，音乐就开始'), `${direct ? '直接开始' : '提示后开始'}；按钮 ${playing.music}，曲名“${playing.song}”`);
    record('减少动态效果时控制台没有报错和警告', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // D. 上次把动效暂停了
  {
    const { context, tab } = await open(browser, {}, () => localStorage.setItem('xmastree.v2', JSON.stringify({ version: 4, settings: { motionPaused: true } })));
    await wait(400);
    const state = await view(tab);
    record('动效被暂停时不播入场，界面直接显示', state.intro === null && state.marker === null && state.title === 1 && state.rail === 1, JSON.stringify(state));
    await context.close();
  }

  // E. 入场途中暂停动效
  {
    const { context, tab } = await open(browser);
    await tab.waitForFunction(() => window.__xmastree.stats().intro > 0.8, null, { timeout: 12000 });
    await tab.evaluate(() => window.__xmastree.state.set('motionPaused', true));
    await wait(400);
    const state = await view(tab);
    record('入场途中暂停动效：直接到亮好灯、镜头就位的样子，界面完整显示', state.intro === null && state.marker === null && Math.abs(state.distance - 9.68) < 0.02 && state.light >= 3.4 && state.title === 1 && state.rail === 1, JSON.stringify(state));
    await context.close();
  }

  // F. 入场途中保存图片
  {
    const { context, tab } = await open(browser);
    await tab.waitForFunction(() => window.__xmastree.stats().intro > 0.7, null, { timeout: 12000 });
    const before = (await view(tab)).distance;
    const [first] = await Promise.all([tab.waitForEvent('download', { timeout: 8000 }), tab.click('#btn-save')]);
    await first.saveAs(path.join(out, 'save-during-intro.png'));
    await settled(tab);
    const [second] = await Promise.all([tab.waitForEvent('download', { timeout: 8000 }), tab.click('#btn-save')]);
    await second.saveAs(path.join(out, 'save-after-intro.png'));
    const state = await view(tab);
    record('入场途中保存图片：能存下来，画面随即回到平时的取景和亮度', before > 10 && Math.abs(state.distance - 9.68) < 0.01 && state.light >= 3.4, `保存前镜头距离 ${before}，保存后 ${state.distance}、灯的计时 ${state.light}`);
    await context.close();
  }

  // G. 随机播放
  {
    const { context, tab } = await open(browser);
    await settled(tab);
    const names = [await tab.evaluate(() => document.getElementById('playing-name').textContent)];
    for (let i = 0; i < 23; i++) {
      await tab.click('#btn-skip');
      await wait(520);
      names.push(await tab.evaluate(() => document.getElementById('playing-name').textContent));
    }
    const repeats = names.filter((name, i) => i > 0 && name === names[i - 1]).length;
    const distinct = new Set(names.slice(0, 11)).size;
    record('随机播放：连着换 23 次，没有一次和上一首相同', repeats === 0, `顺序：${names.join('、')}`);
    record('随机播放：头 11 首正好把十一首歌各放一遍', distinct === 11, `头 11 首里有 ${distinct} 首不同的歌`);
    // 存档里记的是曲目的编号，这里换成曲名再比。
    const ID_OF = { 铃儿响叮当: 'jingle', 平安夜: 'silent', 装饰大厅: 'deck', 第一支圣诞歌: 'noel', 齐来崇拜: 'faithful', 我们祝你圣诞快乐: 'wish', 绿袖子: 'child', 普世欢腾: 'joy', 圣婴诞生: 'ilnest', 天使歌唱: 'angels', 寒冬月中旬: 'bleak' };
    const saved = await tab.evaluate(() => JSON.parse(localStorage.getItem('xmastree.v2')).played);
    record('存档里记下了正在听的那一首', saved === ID_OF[names[names.length - 1]], `存档 ${saved}，正在放 ${names[names.length - 1]}`);
    await context.close();
  }

  // H. 每次打开的第一首
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
    const seen = [];
    for (let i = 0; i < 7; i++) {
      const tab = await context.newPage();
      await tab.goto(url);
      await tab.waitForFunction(() => window.__xmastree && window.__xmastree.stats().intro === null && !document.getElementById('btn-skip').hidden, null, { timeout: 15000 });
      seen.push(await tab.evaluate(() => document.getElementById('playing-name').textContent));
      await tab.close();
    }
    const repeats = seen.filter((name, i) => i > 0 && name === seen[i - 1]).length;
    record('连续打开 7 次：每次的第一首都不和上一次相同', repeats === 0, `依次是：${seen.join('、')}`);
    await context.close();
  }

  // I. 浏览器要等用户操作过才允许出声
  {
    const first = await open(browser, {}, BLOCKED);
    await settled(first.tab);
    await wait(400);
    const waiting = await view(first.tab);
    record('声音被浏览器拦下时：按钮显示关着，不显示曲名，并提示点一下就开始', waiting.music === 'false' && !waiting.pill && waiting.toast === '点一下页面，音乐就开始', JSON.stringify(waiting));
    await wait(3000);
    const hintAfterToast = await view(first.tab);
    record('这条提示收起之后，操作提示才出现', hintAfterToast.toast === '' && hintAfterToast.hint === 1, `通知“${hintAfterToast.toast}”，提示透明度 ${hintAfterToast.hint}`);
    await first.tab.mouse.click(649, 600);
    await wait(700);
    const started = await view(first.tab);
    record('之后在画面上点一下，音乐就开始，按钮变成开着', started.music === 'true' && started.pill && started.song.length > 0, `按钮 ${started.music}，曲名“${started.song}”，通知“${started.toast}”`);
    await first.tab.click('#btn-music');
    await wait(500);
    const closed = await view(first.tab);
    await first.tab.mouse.click(400, 500);
    await wait(600);
    const stays = await view(first.tab);
    record('手动关掉以后，继续操作页面也不会自己再放起来', closed.music === 'false' && stays.music === 'false', `关掉后 ${closed.music}，再点画面 ${stays.music}`);
    record('声音被拦下时控制台没有报错和警告', first.errors.length === 0, first.errors.join(' | '));
    await first.context.close();

    const second = await open(browser, {}, BLOCKED);
    await settled(second.tab);
    await wait(400);
    await second.tab.click('#btn-music');
    await wait(700);
    const viaButton = await view(second.tab);
    record('第一次操作就是点音乐按钮：音乐打开并保持打开', viaButton.music === 'true' && viaButton.pill, `按钮 ${viaButton.music}，曲名“${viaButton.song}”`);
    await second.context.close();

    const third = await open(browser, {}, BLOCKED);
    await settled(third.tab);
    await wait(400);
    await third.tab.keyboard.press('ArrowRight');
    await wait(700);
    const viaKey = await view(third.tab);
    record('第一次操作是按键盘：音乐也开始', viaKey.music === 'true' && viaKey.pill, `按钮 ${viaKey.music}，曲名“${viaKey.song}”`);
    await third.context.close();
  }

  await browser.close();
  const failed = results.filter((result) => !result.pass);
  console.log(`\n一共 ${results.length} 项，失败 ${failed.length} 项`);
  process.exit(failed.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
