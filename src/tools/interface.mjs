// 界面细节的检查：焦点管理、层叠顺序、缩放按键、画不出三维画面时的提示等：逐项实际操作，记录通过与否。
// 用法：node tools/interface.mjs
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
const settle = (tab) => tab.waitForFunction(() => window.__xmastree && window.__xmastree.stats().intro === null, null, { timeout: 15000 });
const distance = (tab) => tab.evaluate(() => { const p = window.__xmastree.camera.position.toArray(); return Math.round(Math.hypot(p[0], p[1] - 2.15, p[2]) * 100) / 100; });
const focused = (tab) => tab.evaluate(() => (document.activeElement ? document.activeElement.id || document.activeElement.className || document.activeElement.tagName : 'null'));
const toast = (tab) => tab.evaluate(() => (document.getElementById('toast').classList.contains('is-hidden') ? '' : document.getElementById('toast').textContent));

async function open(browser, options = {}, init) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'no-preference', ...options });
  if (init) await context.addInitScript(init);
  const tab = await context.newPage();
  const errors = [];
  tab.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
  tab.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await tab.goto(url);
  await tab.waitForFunction(() => Boolean(window.__xmastree), null, { timeout: 20000 });
  await settle(tab);
  return { context, tab, errors };
}
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });

  // 样式表里的静态检查
  {
    const css = fs.readFileSync(file, 'utf8');
    const before = css.indexOf('<!--INLINE');
    // 每一条用 dvh 的高度上限，前面都要有一条相同的 vh 规则：不认识 dvh 的旧浏览器会忽略后一条。
    const vhRules = (css.match(/max-height: calc\(100vh - \d+px\);/g) || []).length;
    const dvhRules = (css.match(/max-height: calc\(100dvh - \d+px\);/g) || []).length;
    record('高度上限都有 vh 作为回退', vhRules === dvhRules && vhRules >= 4, `${vhRules} 处 vh，${dvhRules} 处 dvh`);
    record('悬停样式只在支持悬停的设备上生效', /@media \(hover: hover\)/.test(css), '');
    void before;
  }

  // 层叠顺序与配色方案
  {
    const { context, tab } = await open(browser);
    const title = await tab.locator('.masthead__title').boundingBox();
    const clip = { x: Math.floor(title.x), y: Math.floor(title.y), width: Math.ceil(title.width), height: Math.ceil(title.height) };
    const withScrim = await tab.screenshot({ clip });
    await tab.evaluate(() => { document.querySelector('.scrim').style.display = 'none'; });
    const withoutScrim = await tab.screenshot({ clip });
    fs.writeFileSync(path.join(out, 'title-dark-with-scrim.png'), withScrim);
    fs.writeFileSync(path.join(out, 'title-dark-without-scrim.png'), withoutScrim);
    record('标题盖在暗角上面（深色外观）', (await tab.evaluate(() => getComputedStyle(document.querySelector('.masthead')).zIndex)) === '1', '');
    record('深色外观下页面声明自己是深色配色', (await tab.evaluate(() => getComputedStyle(document.documentElement).colorScheme)) === 'dark', '');
    record('地址栏颜色在深色外观下是夜空的深蓝', (await tab.evaluate(() => document.querySelector('meta[name="theme-color"]').content)) === '#060b1c', '');
    await tab.evaluate(() => document.documentElement.style.setProperty('--zwork-preview-mode', 'light'));
    await tab.waitForFunction(() => document.documentElement.dataset.appearance === 'light', null, { timeout: 5000 });
    await tab.evaluate(() => { document.querySelector('.scrim').style.display = ''; });
    await wait(300);
    fs.writeFileSync(path.join(out, 'title-light-with-scrim.png'), await tab.screenshot({ clip }));
    await tab.evaluate(() => { document.querySelector('.scrim').style.display = 'none'; });
    fs.writeFileSync(path.join(out, 'title-light-without-scrim.png'), await tab.screenshot({ clip }));
    record('浅色外观下页面声明自己是浅色配色', (await tab.evaluate(() => getComputedStyle(document.documentElement).colorScheme)) === 'light', '');
    record('地址栏颜色跟着外观变浅', (await tab.evaluate(() => document.querySelector('meta[name="theme-color"]').content)) === '#eef2f9', '');
    const glass = await tab.evaluate(() => getComputedStyle(document.body).getPropertyValue('--glass').trim());
    const reduced = await tab.evaluate(() => window.matchMedia('(prefers-reduced-transparency: reduce)').matches);
    record('系统要求降低透明度时，浅色外观下的玻璃底色也是实色', !reduced || glass === '#fafbfd', `系统要求降低透明度：${reduced}；浅色外观下 --glass 是 ${glass}`);
    record('操作栏有“灯色”的可见小标题', (await tab.locator('.rail__cap').textContent()) === '灯色', '');
    record('没有用到的全屏图标已经删掉', (await tab.evaluate(() => Boolean(document.getElementById('i-full')))) === false, '');
    await context.close();
  }

  // 强制配色
  {
    const { context, tab } = await open(browser, { forcedColors: 'active' });
    await tab.click('.rail [data-item="bauble"]');
    const info = await tab.evaluate(() => {
      const pick = document.querySelector('.rail__full [data-item="bauble"]');
      const style = getComputedStyle(pick);
      return { outline: style.outlineStyle, width: style.outlineWidth, color: style.outlineColor, adjust: getComputedStyle(document.querySelector('.swatch i')).forcedColorAdjust };
    });
    record('高对比度主题下，选中的按钮有一圈轮廓，灯色色点保留颜色', info.outline === 'solid' && info.width === '2px' && info.adjust === 'none', JSON.stringify(info));
    await context.close();
  }

  // 触屏上的悬停、窄屏下的文字、安全区
  {
    const { context, tab } = await open(browser, PHONE);
    const hoverNone = await tab.evaluate(() => window.matchMedia('(hover: none)').matches);
    await tab.tap('#btn-mini-item');
    await wait(400);
    await tab.tap('#sheet-items [data-item="bell"]');
    await wait(500);
    const sheetAfterPick = await tab.evaluate(() => document.getElementById('sheet-items').hidden);
    record('触屏上点过的按钮不会一直留着悬停时的底色', hoverNone, `设备不支持悬停：${hoverNone}；挑好后选单收起：${sheetAfterPick}`);
    const sizes = await tab.evaluate(() => {
      document.getElementById('panel-wish').hidden = false;
      const input = document.getElementById('input-wish');
      const select = document.getElementById('select-song');
      return { input: parseFloat(getComputedStyle(input).fontSize), height: input.getBoundingClientRect().height, select: parseFloat(getComputedStyle(select).fontSize) };
    });
    record('输入框和下拉框的字号不小于 16px', sizes.input >= 16 && sizes.select >= 16, `输入框 ${sizes.input}px，下拉框 ${sizes.select}px`);
    record('窄窗口里心愿输入框的高度是 44px', Math.round(sizes.height) === 44, `${sizes.height}px`);
    await tab.evaluate(() => { document.getElementById('panel-wish').hidden = true; });
    const client = await context.newCDPSession(tab);
    let safe = '没有模拟';
    try {
      await client.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 47, top: 0, right: 47, bottom: 0 } });
      await wait(400);
      const right = await tab.evaluate(() => document.getElementById('rail').getBoundingClientRect().right);
      safe = `操作栏右边缘在 ${Math.round(right)}，窗口宽 ${390}`;
      record('横屏刘海机型上操作栏避开右侧安全区', right <= 390 - 47 + 0.5, safe);
    } catch (error) {
      record('横屏刘海机型上操作栏避开右侧安全区', false, `没法模拟安全区：${error.message.split('\n')[0]}`);
    }
    await context.close();
  }

  // 曲名太长、关于页面在放大字号时、操作栏在矮窗口里
  {
    const { context, tab } = await open(browser, { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    await tab.waitForFunction(() => !document.getElementById('btn-skip').hidden, null, { timeout: 8000 });
    const pill = await tab.evaluate(() => { const name = document.querySelector('.playing__name'); return { lines: name.getBoundingClientRect().height, style: getComputedStyle(name).textOverflow, inside: document.getElementById('btn-skip').getBoundingClientRect().height }; });
    record('曲名太长时用省略号，不折成两行', pill.lines < 24 && pill.style === 'ellipsis' && pill.inside === 34, JSON.stringify(pill));
    await tab.evaluate(() => document.documentElement.style.setProperty('--zwork-preview-type-scale', '1.6'));
    await tab.evaluate(() => document.getElementById('modal-about').hidden = false);
    await wait(300);
    const card = await tab.locator('.modal__card').boundingBox();
    record('字号放大 1.6 倍时，关于页面的卡片仍在窗口内', card.x >= 0 && card.x + card.width <= 320.5, `卡片横向 ${Math.round(card.x)}–${Math.round(card.x + card.width)}`);
    await context.close();

    const short = await open(browser, { viewport: { width: 1440, height: 650 }, deviceScaleFactor: 1 });
    const mini = await short.tab.evaluate(() => getComputedStyle(document.querySelector('.rail__mini')).display !== 'none');
    record('650 像素高的窗口里操作栏换成精简形态，不需要滚动', mini, '');
    await short.context.close();
    const tall = await open(browser, { viewport: { width: 1440, height: 700 }, deviceScaleFactor: 1 });
    const rail = await tall.tab.evaluate(() => { const rail = document.getElementById('rail'); return { full: getComputedStyle(document.querySelector('.rail__full')).display !== 'none', scroll: rail.scrollHeight - rail.clientHeight }; });
    record('700 像素高的窗口里操作栏是完整形态，不需要滚动', rail.full && rail.scroll <= 0, JSON.stringify(rail));
    // 面板内容变高后重新安排位置
    await tall.tab.click('#btn-more');
    await wait(500);
    const beforeGrow = await tall.tab.evaluate(() => document.getElementById('panel-more').getBoundingClientRect().bottom);
    await tall.tab.click('.help__title');
    await wait(600);
    const panel = await tall.tab.evaluate(() => { const r = document.getElementById('panel-more').getBoundingClientRect(); return { bottom: r.bottom, view: window.innerHeight, scrolls: document.getElementById('panel-more').scrollHeight > document.getElementById('panel-more').clientHeight }; });
    record('设置面板里的内容变高后，面板的底边仍在窗口内（放不下时在面板内部滚动）', panel.bottom <= panel.view + 0.5 && panel.bottom >= beforeGrow - 1, `展开前底边 ${Math.round(beforeGrow)}，展开后 ${Math.round(panel.bottom)}，窗口高 ${panel.view}，面板内部${panel.scrolls ? '需要' : '不需要'}滚动`);
    await tall.context.close();
    // “怎么玩”从 V0.0.5 起多了两条说明，窗口要再高一些才能不用滚动。
    const large = await open(browser, { viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
    await large.tab.click('#btn-more');
    await wait(500);
    await large.tab.click('.help__title');
    await wait(600);
    const roomy = await large.tab.evaluate(() => { const r = document.getElementById('btn-about').getBoundingClientRect(); const p = document.getElementById('panel-more').getBoundingClientRect(); return { bottom: r.bottom, panel: p.top, view: window.innerHeight }; });
    record('窗口够高时，展开“怎么玩”后面板上移，“关于这件作品”不用滚动就点得到', roomy.bottom <= roomy.view && roomy.panel >= 11, `面板顶边 ${Math.round(roomy.panel)}，按钮底边 ${Math.round(roomy.bottom)}，窗口高 ${roomy.view}`);
    await large.context.close();
  }

  // 说明性文字可以选中复制
  {
    const { context, tab } = await open(browser);
    const select = await tab.evaluate(() => ['fallback', 'toast', 'panel-more', 'hint'].map((id) => `${id}:${getComputedStyle(document.getElementById(id)).userSelect}`).join('，') + `，说明:${getComputedStyle(document.querySelector('.field__hint')).userSelect}，怎么玩:${getComputedStyle(document.querySelector('.help__list')).userSelect}`);
    record('提示、说明和“怎么玩”里的文字可以选中复制', /怎么玩:text/.test(select) && /说明:text/.test(select) && /toast:text/.test(select) && /fallback:text/.test(select), select);
    await context.close();
  }

  // 没有开启脚本时
  {
    const context = await browser.newContext({ viewport: { width: 844, height: 390 }, javaScriptEnabled: false });
    const tab = await context.newPage();
    await tab.goto(url);
    await wait(500);
    const hint = await tab.locator('.noscript-hint').boundingBox();
    const title = await tab.locator('.masthead__eyebrow').boundingBox();
    const apart = hint.y >= title.y + title.height - 0.5 || hint.y + hint.height <= title.y;
    record('没有开启脚本时，说明文字不和左上角的标题叠在一起', apart, `说明在纵向 ${Math.round(hint.y)}–${Math.round(hint.y + hint.height)}，标题在 ${Math.round(title.y)}–${Math.round(title.y + title.height)}`);
    await context.close();
  }

  // 焦点管理
  {
    const phone = await open(browser, PHONE);
    await phone.tab.tap('#btn-more');
    await wait(500);
    const opened = await phone.tab.evaluate(() => ({ modal: document.getElementById('panel-more').getAttribute('aria-modal'), inert: document.querySelector('main.stage').inert, rail: document.getElementById('rail').inert, focus: document.activeElement.id }));
    for (let i = 0; i < 16; i++) await phone.tab.keyboard.press('Tab');
    const inside = await phone.tab.evaluate(() => document.getElementById('panel-more').contains(document.activeElement));
    record('窄窗口里设置面板打开后：背后的界面不再响应，按 Tab 走不到它背后', opened.modal === 'true' && opened.inert && opened.rail && opened.focus.startsWith('tab-') && inside, `${JSON.stringify(opened)}；按了 16 次 Tab 后焦点${inside ? '仍在' : '跑出了'}面板`);
    await phone.tab.tap('#btn-about');
    await wait(500);
    const stacked = await phone.tab.evaluate(() => ({ about: !document.getElementById('modal-about').hidden, panelInert: document.getElementById('panel-more').inert }));
    await phone.tab.keyboard.press('Escape');
    await wait(400);
    const afterAbout = await phone.tab.evaluate(() => ({ about: document.getElementById('modal-about').hidden, panel: !document.getElementById('panel-more').hidden, modal: document.getElementById('panel-more').getAttribute('aria-modal'), panelInert: document.getElementById('panel-more').inert, focus: document.activeElement.id }));
    await phone.tab.keyboard.press('Escape');
    await wait(500);
    const afterPanel = await phone.tab.evaluate(() => ({ panel: document.getElementById('panel-more').hidden, modal: document.getElementById('panel-more').getAttribute('aria-modal'), inert: document.querySelector('main.stage').inert, focus: document.activeElement.id }));
    record('关于页面开在设置面板上面时：第一下 Esc 只关关于页面，设置面板仍然锁着背后的界面', stacked.about && stacked.panelInert && afterAbout.about && afterAbout.panel && afterAbout.modal === 'true' && afterAbout.focus === 'btn-about' && afterPanel.panel && afterPanel.modal === null && !afterPanel.inert && afterPanel.focus === 'btn-more', `${JSON.stringify(stacked)} → ${JSON.stringify(afterAbout)} → ${JSON.stringify(afterPanel)}`);

    // 选单和心愿卡片
    await phone.tab.tap('#btn-mini-item');
    await wait(450);
    const menuFocus = await phone.tab.evaluate(() => document.getElementById('sheet-items').contains(document.activeElement));
    await phone.tab.tap('#sheet-items [data-item="wish"]');
    await wait(500);
    const firstOpen = await phone.tab.evaluate(() => ({ open: !document.getElementById('panel-wish').hidden, focus: document.activeElement.id }));
    await phone.tab.evaluate(() => document.getElementById('panel-wish').hidden = true);
    await phone.tab.tap('#btn-mini-item');
    await wait(450);
    await phone.tab.tap('#sheet-items [data-item="wish"]');
    await wait(500);
    const reopened = await phone.tab.evaluate(() => ({ open: !document.getElementById('panel-wish').hidden, focus: document.activeElement.id }));
    record('窄窗口里打开选单后焦点直接进选单；再次打开心愿卡片时焦点在输入框里', menuFocus && firstOpen.open && firstOpen.focus === 'input-wish' && reopened.open && reopened.focus === 'input-wish', `选单焦点${menuFocus ? '在' : '不在'}选单里；第一次 ${JSON.stringify(firstOpen)}；再次打开 ${JSON.stringify(reopened)}`);
    await phone.tab.evaluate(() => document.getElementById('panel-wish').hidden = true);
    await phone.tab.tap('#btn-mini-theme');
    await wait(450);
    await phone.tab.tap('#sheet-themes [data-theme="candy"]');
    await wait(500);
    const themePicked = await phone.tab.evaluate(() => ({ hidden: document.getElementById('sheet-themes').hidden, theme: window.__xmastree.state.get('theme') }));
    record('窄窗口里在灯色选单里挑好之后，选单自动收起', themePicked.hidden && themePicked.theme === 'candy', JSON.stringify(themePicked));
    record('这一轮操作控制台没有报错和警告', phone.errors.length === 0, phone.errors.join(' | '));
    await phone.context.close();

    const desk = await open(browser);
    await desk.tab.click('#btn-more');
    await wait(500);
    await desk.tab.click('#btn-about');
    await wait(400);
    await desk.tab.click('.modal__title');
    await desk.tab.keyboard.press('Shift+Tab');
    const trapped = await desk.tab.evaluate(() => document.querySelector('.modal__card').contains(document.activeElement));
    const background = await desk.tab.evaluate(() => document.getElementById('rail').inert && document.querySelector('main.stage').inert);
    await desk.tab.keyboard.press('Escape');
    await wait(400);
    const closed = await desk.tab.evaluate(() => ({ hidden: document.getElementById('modal-about').hidden, inert: document.getElementById('rail').inert, focus: document.activeElement.id }));
    record('关于页面：点一下卡片空白处再往回按 Shift+Tab，焦点仍留在卡片里；按 Esc 关闭后焦点回到入口', trapped && background && closed.hidden && !closed.inert && closed.focus === 'btn-about', `焦点${trapped ? '留在' : '跑出了'}卡片；背景锁住 ${background}；关闭后 ${JSON.stringify(closed)}`);
    await desk.tab.keyboard.press('Escape');
    await wait(500);

    await desk.tab.focus('#btn-music');
    await desk.tab.keyboard.press('h');
    await wait(500);
    const quiet = await desk.tab.evaluate(() => ({ focus: document.activeElement.id, toast: getComputedStyle(document.getElementById('toast')).display, text: document.getElementById('toast').textContent }));
    await desk.tab.keyboard.press('h');
    await wait(500);
    const back = await desk.tab.evaluate(() => document.activeElement.id);
    record('隐藏界面后焦点交给“显示界面”按钮，读屏提示还在；界面回来后焦点回到原来的按钮', quiet.focus === 'btn-show-ui' && quiet.toast !== 'none' && quiet.text.includes('H 键') && back === 'btn-music', `隐藏后焦点在 ${quiet.focus}，通知${quiet.toast === 'none' ? '被隐藏' : '保留'}“${quiet.text}”；回来后焦点在 ${back}`);
    // 按住 H 不放（系统自动重复的 keydown）不会来回切界面（V0.0.6 的回归核对）。
    await desk.tab.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', repeat: true, bubbles: true })));
    await wait(200);
    record('按住 H 键不放时，自动重复的按键不会把界面藏起来', await desk.tab.evaluate(() => !document.body.classList.contains('is-quiet')), '');

    await desk.tab.evaluate(() => document.getElementById('panel-wish').hidden = false);
    await desk.tab.focus('#input-wish');
    await desk.tab.evaluate(() => document.getElementById('input-wish').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true })));
    const composing = await desk.tab.evaluate(() => !document.getElementById('panel-wish').hidden);
    await desk.tab.keyboard.press('Escape');
    const normalClose = await desk.tab.evaluate(() => document.getElementById('panel-wish').hidden);
    record('用输入法打字时按 Esc 不会关掉心愿卡片，普通 Esc 会关', composing && normalClose, `组合期间仍打开 ${composing}，普通 Esc 后关闭 ${normalClose}`);

    await desk.tab.click('#btn-more');
    await wait(500);
    await desk.tab.click('#tab-dress');
    await wait(300);
    await desk.tab.click('#btn-reset');
    const armed = await desk.tab.evaluate(() => ({ armed: document.getElementById('btn-reset').getAttribute('data-armed'), pressed: document.getElementById('btn-reset').getAttribute('aria-pressed'), text: document.getElementById('btn-reset').textContent }));
    record('“恢复默认”的第一步用“待确认”状态表示，不再用“已按下”', armed.armed === 'true' && armed.pressed === null && armed.text === '再点一次，确认恢复', JSON.stringify(armed));
    await desk.tab.click('#tab-view');
    await wait(200);
    await desk.tab.evaluate(() => { window.__xmastree.state.set('motionPaused', true); window.__xmastree.state.set('autoRotate', true); });
    await wait(300);
    const said = await toast(desk.tab);
    await desk.tab.evaluate(() => window.__xmastree.state.set('autoRotate', false));
    record('动效暂停时打开自动旋转，提示里说明现在还不会转', said.includes('动效继续播放后才会转'), `通知“${said}”`);
    const slider = await desk.tab.evaluate(() => document.getElementById('range-gifts').getAttribute('aria-valuetext'));
    record('滑块读出来带单位', slider === '6 件', slider);
    const label = await desk.tab.evaluate(() => ({ text: document.getElementById('scene').getAttribute('aria-label'), role: document.getElementById('scene').getAttribute('aria-roledescription'), about: document.getElementById('about-body').getAttribute('role'), button: document.getElementById('btn-wish').textContent }));
    record('画面的读屏说明里有键盘的做法，关于页面的正文区域有合适的角色', label.text.includes('回车或空格') && label.role === '互动圣诞树' && label.about === 'document' && label.button === '写好了', JSON.stringify(label));
    await desk.context.close();
  }

  // 缩放按键与滚轮
  {
    const constext = await open(browser);
    const tab = constext.tab;
    await tab.focus('#scene');
    await tab.evaluate(() => { window.__prevented = []; document.getElementById('scene').addEventListener('keydown', (event) => { window.__prevented.push(`${event.key}:${event.defaultPrevented}`); }); });
    const before = await distance(tab);
    await tab.keyboard.down('Control');
    await tab.keyboard.press('Equal');
    await tab.mouse.move(649, 450);
    await tab.mouse.wheel(0, -400);
    await wait(600);
    const after = await distance(tab);
    await tab.keyboard.up('Control');
    const prevented = await tab.evaluate(() => window.__prevented);
    await tab.mouse.wheel(0, -400);
    await wait(700);
    const zoomed = await distance(tab);
    record('按住 Ctrl 按加减号或滚动时，留给浏览器做页面缩放，镜头不动', Math.abs(after - before) < 0.02 && prevented.includes('=:false'), `镜头距离 ${before} → ${after}；Ctrl 加“=”有没有被拦下：${prevented.join('，') || '没有收到按键'}`);
    record('不按 Ctrl 时滚轮仍然缩放镜头', zoomed < after - 0.4, `${after} → ${zoomed}`);
    await constext.context.close();
  }

  // 显卡临时收回画面
  {
    const { context, tab, errors } = await open(browser);
    await tab.evaluate(() => { const gl = document.getElementById('scene').getContext('webgl2'); window.__loser = gl.getExtension('WEBGL_lose_context'); window.__loser.loseContext(); });
    await wait(600);
    const lost = await toast(tab);
    await tab.evaluate(() => window.__loser.restoreContext());
    await wait(1500);
    const restored = await toast(tab);
    const bright = await tab.evaluate(() => window.__xmastree.brightness());
    record('显卡临时收回画面时有提示，恢复后画面回来', lost.includes('画面暂时中断') && restored.includes('画面回来了') && bright > 12, `提示“${lost}”“${restored}”，恢复后画面平均亮度 ${bright}`);
    record('这一过程没有未捕获的报错', errors.filter((message) => message.startsWith('pageerror')).length === 0, errors.join(' | ').slice(0, 300));
    await context.close();
  }

  // 画不出三维画面时（这时页面上没有 window.__xmastree，所以不用上面的 open）
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
    await context.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /^webgl/.test(type) ? null : original.call(this, type, ...rest); };
    });
    const tab = await context.newPage();
    const errors = [];
    tab.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
    tab.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await tab.goto(url);
    await tab.waitForFunction(() => !document.getElementById('fallback').hidden, null, { timeout: 20000 });
    await wait(800);
    const fallback = await tab.evaluate(() => ({ shown: !document.getElementById('fallback').hidden, about: !document.getElementById('btn-about-fallback').hidden, title: getComputedStyle(document.querySelector('.masthead')).opacity }));
    await tab.click('#btn-about-fallback');
    await wait(400);
    const about = await tab.evaluate((expected) => ({ open: !document.getElementById('modal-about').hidden, text: document.getElementById('about-body').textContent.includes('MIT License'), version: document.getElementById('about-body').textContent.includes(expected) }), version);
    await tab.keyboard.press('Escape');
    await wait(400);
    const closed = await tab.evaluate(() => ({ hidden: document.getElementById('modal-about').hidden, focus: document.activeElement.id }));
    record('画不出三维画面时：有说明卡片，标题照常显示，也能打开关于页面看到许可全文', fallback.shown && fallback.about && fallback.title === '1' && about.open && about.text && about.version && closed.hidden && closed.focus === 'btn-about-fallback', `${JSON.stringify(fallback)} ${JSON.stringify(about)} 关闭后焦点在 ${closed.focus}`);
    record('这时控制台只有浏览器关于“不支持三维画面”的报错', errors.every((message) => /WebGL|webgl/i.test(message)), errors.join(' | ').slice(0, 300));
    await context.close();
  }

  await browser.close();
  const failed = results.filter((result) => !result.pass);
  console.log(`\n一共 ${results.length} 项，失败 ${failed.length} 项`);
  process.exit(failed.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
