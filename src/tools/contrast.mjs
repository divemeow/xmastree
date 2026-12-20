// 计算界面文字与它背后画面之间的对比度。在真实的 Edge 浏览器里量，深色和浅色外观各量一遍。
// 用法：node tools/contrast.mjs
//
// 做法：
//   1. 把各个面板都打开，记下每段文字的颜色、它自己那层底色、所在面板的玻璃底色，以及它在屏幕上占的位置。
//   2. 把界面全部藏起来，只截三维画面，统计每段文字背后那块画面的颜色：取第 98 位上最亮的颜色和第 2 位上最暗的颜色
//      （不用单个最亮或最暗的像素，因为雪片、星星这类细小的亮点不影响阅读）。
//   3. 把底色一层层叠到这块画面上，算出对比度，取最不利的一次。所以结果是偏保守的。
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const version = (await import(pathToFileURL(path.join(here, '..', 'src', 'version.js')).href)).VERSION;
const file = path.resolve(here, '..', '..', 'release', `xmastree-${version}.html`);
const url = pathToFileURL(file).href;

// 要量的文字，以及它所在的面板（没有面板的直接浮在画面上）。
const TARGETS = [
  ['.masthead__eyebrow', null, '标题上方的一行'],
  ['.masthead__title', null, '标题'],
  ['.masthead__latin', null, '标题下的英文'],
  ['.hint', null, '操作提示'],
  ['.toast', null, '通知'],
  ['.rail__caps span', '.rail', '操作栏的分栏名称'],
  ['.rail .pick:not([aria-pressed="true"])', '.rail', '操作栏上没选中的按钮'],
  ['.rail .pick[aria-pressed="true"]', '.rail', '操作栏上选中的按钮'],
  ['.rail .act:not([aria-pressed="true"])', '.rail', '操作栏上的操作按钮'],
  ['.rail .act[aria-pressed="true"]', '.rail', '操作栏上按下的操作按钮'],
  ['.playing__name', '.playing', '正在播放的曲名'],
  ['.tab:not([aria-selected="true"])', '#panel-more', '没选中的标签'],
  ['.tab[aria-selected="true"]', '#panel-more', '选中的标签'],
  ['.field__label', '#panel-more', '设置的名称'],
  ['.segment__item:not([aria-pressed="true"])', '#panel-more', '没选中的选项'],
  ['.segment__item[aria-pressed="true"]', '#panel-more', '选中的选项'],
  ['.choice:not([aria-pressed="true"])', '#panel-more', '设置里没选中的灯色'],
  ['.choice[aria-pressed="true"]', '#panel-more', '设置里选中的灯色'],
  ['.field__value', '#panel-more', '滑块旁边的数值'],
  ['.field__hint', '#panel-more', '设置下面的说明'],
  ['.btn:not(.btn--primary):not([aria-pressed="true"])', '#panel-more', '普通按钮'],
  ['.btn--primary', '#panel-more', '“挂到树上”按钮'],
  ['.help__title', '#panel-more', '“怎么玩”'],
  ['.about-link', '#panel-more', '“关于这件作品”'],
  ['.about-link__version', '#panel-more', '版本号'],
  ['.select', '#panel-more', '曲目下拉框'],
  ['.notice', '#panel-more', '说明条'],
  ['.sheet--menu .tile:not([aria-pressed="true"])', '#sheet-items', '选单里没选中的项'],
  ['.sheet--menu .tile[aria-pressed="true"]', '#sheet-items', '选单里选中的项'],
  ['.sheet--wish .field__label', '#panel-wish', '“写下一个心愿”'],
  ['.input', '#panel-wish', '心愿输入框'],
  ['.modal__title', '.modal__card', '关于页面的标题'],
  ['.modal__body p', '.modal__card', '关于页面的正文'],
  ['.modal__body h3', '.modal__card', '关于页面的小标题'],
  ['.license', '.modal__card', '许可全文'],
  // V0.0.5 新增的组件。
  ['.place:not([aria-pressed="true"])', '.places', '左下角没选中的按钮'],
  ['.place[aria-pressed="true"]', '.places', '左下角选中的按钮'],
  ['#hunt-count', '#hunt', '彩蛋进度'],
  ['#hunt .btn', '#hunt', '“给点提示”按钮'],
  ['#gesture-status', '#panel-gesture', '手势面板里的状态'],
  ['.gestures li', '#panel-gesture', '手势说明'],
  ['#panel-photo .field__hint', '#panel-photo', '照片面板的说明'],
  ['.drop', '#panel-photo', '选照片的区域'],
  ['.blessing__text', '.blessing', '祝福语'],
  ['.lightbox .btn', '.lightbox__card', '照片大图里的按钮'],
];

const parse = (text) => {
  const numbers = (text.match(/[\d.]+/g) || []).map(Number);
  // 浏览器有时把颜色写成 color(srgb r g b / a)，数值在 0 到 1 之间。
  return numbers.length >= 3 && numbers.slice(0, 3).every((value) => value <= 1) && /color\(/.test(text)
    ? [...numbers.slice(0, 3).map((value) => value * 255), numbers[3] ?? 1]
    : numbers;
};
const alpha = (color) => (color.length > 3 ? color[3] : 1);
const over = (top, bottom) => top.slice(0, 3).map((value, i) => value * alpha(top) + bottom[i] * (1 - alpha(top)));
const luminance = ([r, g, b]) => {
  const channel = (value) => {
    const s = value / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
const contrast = (a, b) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

async function measure(browser, mode) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
  const tab = await context.newPage();
  await tab.goto(url);
  await tab.waitForFunction(() => Boolean(window.__xmastree), null, { timeout: 20000 });
  if (mode === 'light') await tab.evaluate(() => document.documentElement.style.setProperty('--zwork-preview-mode', 'light'));
  await new Promise((resolve) => setTimeout(resolve, 3400));
  const info = await tab.evaluate((targets) => {
    // 把各个面板都打开、把一个操作按钮按下，这些文字才会实际排出来。
    window.__xmastree.state.set('autoRotate', true);
    for (const id of ['panel-more', 'sheet-items', 'panel-wish', 'modal-about', 'panel-photo', 'panel-gesture', 'blessing', 'lightbox', 'hunt']) document.getElementById(id).hidden = false;
    document.getElementById('gesture-status').textContent = '识别到：张开手掌';
    document.getElementById('blessing-text').textContent = '圣诞快乐，愿你被温柔以待';
    document.getElementById('hunt-count').textContent = '彩蛋 3 / 26';
    const toast = document.getElementById('toast');
    toast.classList.remove('is-hidden');
    toast.textContent = '彩球挂上去了，树上一共 85 件';
    document.getElementById('btn-skip').hidden = false;
    document.getElementById('notice-motion').hidden = false;
    return targets.map(([selector, box]) => {
      const element = document.querySelector(selector);
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        color: style.color,
        own: style.backgroundColor,
        box: box ? getComputedStyle(document.querySelector(box)).backgroundColor : null,
        rect: [rect.left, rect.top, rect.right, rect.bottom].map(Math.round),
      };
    });
  }, TARGETS);
  await new Promise((resolve) => setTimeout(resolve, 400));
  // 把界面全部藏起来，只截三维画面。四角和顶部那层用来衬托文字的淡淡渐变（.scrim）是画面的一部分，留着。
  await tab.addStyleTag({ content: 'body > *:not(.stage):not(.scrim) { visibility: hidden !important; }' });
  await new Promise((resolve) => setTimeout(resolve, 600));
  const shot = `data:image/png;base64,${(await tab.screenshot()).toString('base64')}`;
  const scenes = await tab.evaluate(async ({ image, rects }) => {
    const picture = new Image();
    picture.src = image;
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = picture.width;
    canvas.height = picture.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(picture, 0, 0);
    const luma = (p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
    return rects.map(([left, top, right, bottom]) => {
      const pixels = [];
      for (let y = Math.max(0, top); y < Math.min(canvas.height, bottom); y += 2) {
        for (let x = Math.max(0, left); x < Math.min(canvas.width, right); x += 2) pixels.push([...ctx.getImageData(x, y, 1, 1).data].slice(0, 3));
      }
      if (!pixels.length) return { bright: [255, 255, 255], dark: [0, 0, 0] };
      pixels.sort((a, b) => luma(a) - luma(b));
      return { bright: pixels[Math.floor(pixels.length * 0.98)], dark: pixels[Math.floor(pixels.length * 0.02)] };
    });
  }, { image: shot, rects: info.map((item) => item.rect) });
  await context.close();
  return TARGETS.map(([selector, , label], index) => {
    const item = info[index];
    const text = parse(item.color);
    const scene = scenes[index];
    // 从里到外：控件自己的底色、面板的玻璃底色，最下面是三维画面。
    const layers = [parse(item.own), item.box ? parse(item.box) : null].filter((layer) => layer && layer.length >= 3 && alpha(layer) > 0);
    const backgrounds = [scene.bright, scene.dark].map((color) => layers.reduceRight((under, layer) => over(layer, under), color));
    const ratio = Math.min(...backgrounds.map((background) => contrast(text, background)));
    return { label, selector, ratio, layers: layers.length, text: item.color };
  });
}

async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  let rows = [];
  try {
    for (const mode of ['dark', 'light']) {
      const measured = await measure(browser, mode);
      console.log(mode === 'dark' ? '\n深色外观' : '\n浅色外观');
      for (const row of measured) console.log(`  ${row.ratio.toFixed(1).padStart(5)}:1  ${row.ratio >= 4.5 ? '通过' : '不够'}  ${row.label}（${row.selector}，底下 ${row.layers} 层）`);
      rows = [...rows, ...measured.map((row) => ({ ...row, mode }))];
    }
  } finally {
    await browser.close();
  }
  const low = rows.filter((row) => row.ratio < 4.5);
  console.log(`\n共 ${rows.length} 对，最低 ${Math.min(...rows.map((row) => row.ratio)).toFixed(1)}:1，低于 4.5:1 的有 ${low.length} 对。`);
  process.exitCode = low.length ? 1 : 0;
}

run().catch((error) => {
  console.error('检查脚本本身出错：', error);
  process.exitCode = 2;
});
