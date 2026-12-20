// 核对照片功能：选照片、挂到树上、保存、取下，拖拽和粘贴，以及照片太多时的情况。
// 用法：node tools/photos.mjs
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
// 默认检查「release」里的成品；设置环境变量 XMAS_HTML 可以改成别的文件（比如排查问题时生成的调试版）。
const url = pathToFileURL(process.env.XMAS_HTML || path.resolve(here, '..', '..', 'release', `xmastree-${version}.html`)).href;
const shots = path.join(os.tmpdir(), 'xmastree-build', 'v5', 'shots');
const files = path.join(os.tmpdir(), 'xmastree-build', 'v5', 'photos');
fs.mkdirSync(shots, { recursive: true });
fs.mkdirSync(files, { recursive: true });

const results = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function record(name, pass, detail) {
  results.push({ name, pass });
  console.log(`${pass ? '通过' : '失败'}  ${name}${detail ? `  （${detail}）` : ''}`);
}

// 生成一张测试用的图片：不压缩的 BMP 格式，写起来简单。横向渐变，三种颜色各占一头。
function bitmap(width, height, hue) {
  const row = width * 3 + ((4 - (width * 3) % 4) % 4);
  const pixels = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (height - 1 - y) * row + x * 3;
      const shade = [x / width, y / height, hue].map((value) => Math.round(40 + value * 190));
      pixels[at] = shade[2];
      pixels[at + 1] = shade[1];
      pixels[at + 2] = shade[0];
    }
  }
  const header = Buffer.alloc(54);
  header.write('BM');
  header.writeUInt32LE(54 + pixels.length, 2);
  header.writeUInt32LE(54, 10);
  header.writeUInt32LE(40, 14);
  header.writeInt32LE(width, 18);
  header.writeInt32LE(height, 22);
  header.writeUInt16LE(1, 26);
  header.writeUInt16LE(24, 28);
  header.writeUInt32LE(pixels.length, 34);
  return Buffer.concat([header, pixels]);
}
const images = [0.05, 0.5, 0.95].map((hue, index) => {
  const file = path.join(files, `测试照片 ${index + 1}.bmp`);
  fs.writeFileSync(file, bitmap(520 + index * 260, 420 + index * 60, hue));
  return file;
});
// 一张不是图片的文件。
const notImage = path.join(files, '说明.txt');
fs.writeFileSync(notImage, '这不是图片');
const broken = path.join(files, '坏图.bmp');
fs.writeFileSync(broken, 'BM这不是一张能读出来的图片');

async function open(browser, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport });
  const tab = await context.newPage();
  const errors = [];
  tab.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(`${message.type()}: ${message.text().slice(0, 300)}`);
  });
  tab.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await tab.goto(url);
  await tab.waitForFunction(() => Boolean(window.__xmastree), null, { timeout: 20000 });
  await wait(4200);
  return { tab, errors };
}

const photos = (tab) => tab.evaluate(() => window.__xmastree.photos());
const toast = (tab) => tab.evaluate(() => document.getElementById('toast').textContent);
const thumbs = (tab) => tab.evaluate(() => document.querySelectorAll('#photo-thumbs .thumb').length);

async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const { tab, errors } = await open(browser);

    // ---------- 原有的功能：点一下挂饰，它会晃一晃 ----------
    // 这个功能在 V0.0.3 和 V0.0.4 里是点不到的（点击时用的清单没有跟着挂饰更新），V0.0.5 修好了。在这里核对，防止它再坏。
    // 树朝着镜头的那一面上的彩球：视线先碰到它，再碰到树身。
    const bauble = await tab.evaluate(() => {
      for (const [cx, cy] of window.__xmastree.screenOfAll('bauble')) {
        const hit = window.__xmastree.probe(cx, cy);
        if (hit.ornaments.length && hit.ornaments[0].type === 'bauble' && (!hit.tree || hit.ornaments[0].distance < hit.tree)) return [cx, cy];
      }
      return null;
    });
    record('能找到树前面的彩球在屏幕上的位置，视线先碰到它再碰到树身', Boolean(bauble), JSON.stringify(bauble));
    if (bauble) {
      await tab.mouse.click(bauble[0], bauble[1]);
      await wait(200);
      const swinging = await tab.evaluate(() => window.__xmastree.swinging());
      record('点一下树上的挂饰：它晃了起来，树上的件数不变', swinging > 0 && (await tab.evaluate(() => window.__xmastree.stats().ornaments)) === 84, `晃动着 ${swinging} 件`);
      await wait(2500);
    }

    // ---------- 入口 ----------
    record('操作栏里有“照片”这一件挂饰', (await tab.getAttribute('.rail__full [data-item="photo"]', 'aria-label')) === '挂饰：照片', '');
    await tab.click('.rail__full [data-item="photo"]');
    await wait(400);
    record('点“照片”会打开照片面板', await tab.evaluate(() => !document.getElementById('panel-photo').hidden), '');
    record('选中的是“照片”', (await tab.getAttribute('.rail__full [data-item="photo"]', 'aria-pressed')) === 'true', '');
    await tab.click('.rail__full [data-item="photo"]');
    await wait(300);
    record('再点一次“照片”会收起照片面板', await tab.evaluate(() => document.getElementById('panel-photo').hidden), '');
    await tab.click('.rail__full [data-item="photo"]');
    await wait(300);

    // 没有照片时点树身：打开照片面板，不会挂上一个空的东西。
    await tab.evaluate(() => document.getElementById('btn-close-photo').click());
    await tab.mouse.click(620, 430);
    await wait(400);
    record('还没有选过照片时点树身：打开照片面板，树上不会多出东西', (await tab.evaluate(() => !document.getElementById('panel-photo').hidden)) && (await photos(tab)).hung === 0, `通知“${await toast(tab)}”`);

    // ---------- 选照片并挂上 ----------
    await tab.setInputFiles('#file-photo', [notImage, broken]);
    await wait(700);
    record('选进来的文件不是图片时：说明原因，不加进照片', (await photos(tab)).count === 0 && (await toast(tab)).includes('读不出图片'), `通知“${await toast(tab)}”`);
    await tab.setInputFiles('#file-photo', images);
    await wait(1000);
    let state = await photos(tab);
    record('一次选中三张照片：都加进来并自动挂到树上', state.count === 3 && state.hung === 3, `${state.count} 张，树上 ${state.hung} 张`);
    record('树上一共 87 件（原来 84 件加 3 张照片）', (await tab.evaluate(() => window.__xmastree.stats().ornaments)) === 87, '');
    record('照片面板里有三个缩略图', (await thumbs(tab)) === 3, '');
    record('保存下来的照片是缩小过的 JPEG，每张不到 120 KB', await tab.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('xmastree.photos.v1'));
      return Object.values(saved.photos).every((photo) => photo.d.length < 160000 && photo.d.startsWith('data:image/jpeg;base64,') && photo.w <= 512 && photo.h <= 512);
    }), '');
    record('照片没有混进旧版本用的那份存档', await tab.evaluate(() => JSON.parse(localStorage.getItem('xmastree.v2')).decorations.every((item) => item.type !== 'photo')), '');
    await tab.screenshot({ path: path.join(shots, 'photos-panel.png') });

    // 再挂一处：选一张，点树身。密集档的树挂得满，找一个前面没有挂饰挡着的位置再点。
    await tab.click('#photo-thumbs .thumb:nth-child(1) .thumb__pick');
    await wait(200);
    const hangAt = await tab.evaluate(() => {
      for (const [x, y] of [[560, 520], [600, 480], [520, 560], [640, 540], [500, 460], [620, 420], [560, 600], [660, 480], [520, 640], [600, 660], [480, 520], [640, 380]]) {
        const hit = window.__xmastree.probe(x, y);
        if (hit.tree && hit.ornaments.every((item) => item.distance > hit.tree + 0.35)) return [x, y];
      }
      return [560, 520];
    });
    await tab.mouse.click(hangAt[0], hangAt[1]);
    await wait(500);
    state = await photos(tab);
    record('选中一张缩略图再点树身：同一张照片又挂了一处', state.hung === 4, `树上 ${state.hung} 张`);

    // ---------- 大图与取下 ----------
    // 树上第一张照片在屏幕上的位置。附近可能还有别的挂饰挡着，所以找一个点下去首先碰到的确实是照片的位置。
    const photoSpot = await tab.evaluate(() => {
      const [cx, cy] = window.__xmastree.screenOf('photo');
      for (let r = 0; r <= 48; r += 4) {
        for (const [dx, dy] of r ? [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]] : [[0, 0]]) {
          const hit = window.__xmastree.probe(cx + dx, cy + dy);
          if (hit.ornaments.length && hit.ornaments[0].type === 'photo') return [cx + dx, cy + dy];
        }
      }
      return null;
    });
    record('能找到树上的照片在屏幕上的位置', Boolean(photoSpot), JSON.stringify(photoSpot) + ' 中心处 ' + JSON.stringify(await tab.evaluate(() => { const at = window.__xmastree.screenOf('photo'); return at ? window.__xmastree.probe(at[0], at[1]) : null; })));
    if (photoSpot) {
      await tab.mouse.click(photoSpot[0], photoSpot[1]);
      await wait(500);
      record('点树上的照片：打开大图', await tab.evaluate(() => !document.getElementById('lightbox').hidden && document.getElementById('lightbox-img').naturalWidth > 0), '');
      record('大图打开时背后的界面锁住，焦点在“关闭”上', await tab.evaluate(() => document.getElementById('rail').inert && document.activeElement?.id === 'btn-close-lightbox'), '');
      await tab.screenshot({ path: path.join(shots, 'photo-lightbox.png') });
      await tab.keyboard.press('Escape');
      await wait(300);
      record('按 Esc 收起大图，界面恢复可用', await tab.evaluate(() => document.getElementById('lightbox').hidden && !document.getElementById('rail').inert), '');
      // 进入展示时大图一起收起、展示里按 Esc 退出（V0.0.6 的回归核对）。
      await tab.mouse.click(photoSpot[0], photoSpot[1]);
      await wait(400);
      const quietShot = await tab.evaluate(() => {
        window.__xmastree.state.set('hideUi', true);
        return { lightbox: document.getElementById('lightbox').hidden, quiet: document.body.classList.contains('is-quiet') };
      });
      record('看着大图时进入展示：大图一起收起', quietShot.lightbox && quietShot.quiet, JSON.stringify(quietShot));
      await tab.keyboard.press('Escape');
      await wait(300);
      record('展示（窗口模式）里按 Esc：退出展示，界面回来', await tab.evaluate(() => !document.body.classList.contains('is-quiet') && document.getElementById('lightbox').hidden), '');
      await tab.mouse.click(photoSpot[0], photoSpot[1]);
      await wait(400);
      await tab.click('#btn-photo-remove');
      await wait(400);
      state = await photos(tab);
      record('在大图里点“从树上取下”：只取下被点的这一件，照片面板里还留着', state.hung === 3 && state.count === 3, `树上 ${state.hung} 张，共 ${state.count} 张`);
    }

    // ---------- 面板里的两个按钮 ----------
    await tab.click('.rail__full [data-item="photo"]');
    await wait(300);
    await tab.click('#btn-photo-clear');
    await wait(400);
    state = await photos(tab);
    record('“把树上的照片取下来”：树上没有照片，照片都还留着', state.hung === 0 && state.count === 3 && (await tab.evaluate(() => window.__xmastree.stats().ornaments)) === 84, `树上 ${state.hung} 张`);
    await tab.click('#btn-photo-hang-all');
    await wait(500);
    state = await photos(tab);
    record('“都挂上去”：三张照片重新挂回树上', state.hung === 3, `树上 ${state.hung} 张`);
    await tab.click('#photo-thumbs .thumb:nth-child(2) .thumb__remove');
    await wait(400);
    state = await photos(tab);
    record('点缩略图角上的按钮：这张照片被删掉，树上对应的那一张也取下来', state.count === 2 && state.hung === 2, `共 ${state.count} 张，树上 ${state.hung} 张`);

    // 从大图里取下以后，照片面板里缩略图上的“挂着”标记跟着刷新（V0.0.6 的回归核对）。
    {
      const spot = await tab.evaluate(() => {
        const [cx, cy] = window.__xmastree.screenOf('photo');
        for (let r = 0; r <= 48; r += 4) {
          for (const [dx, dy] of r ? [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]] : [[0, 0]]) {
            const hit = window.__xmastree.probe(cx + dx, cy + dy);
            if (hit.ornaments.length && hit.ornaments[0].type === 'photo') return [cx + dx, cy + dy];
          }
        }
        return null;
      });
      if (spot) {
        const markedBefore = await tab.evaluate(() => document.querySelectorAll('#photo-thumbs .thumb[data-hung="true"]').length);
        await tab.mouse.click(spot[0], spot[1]);
        await wait(400);
        await tab.click('#btn-photo-remove');
        await wait(400);
        state = await photos(tab);
        const markedAfter = await tab.evaluate(() => document.querySelectorAll('#photo-thumbs .thumb[data-hung="true"]').length);
        record('在大图里取下最后一处：照片面板里“挂着”的标记跟着少一个', state.hung === 1 && markedAfter === markedBefore - 1, `标记 ${markedBefore} → ${markedAfter}，树上 ${state.hung} 张`);
      }
    }

    // ---------- 重新打开 ----------
    await tab.reload();
    await tab.waitForFunction(() => Boolean(window.__xmastree), null, { timeout: 20000 });
    await wait(600);
    state = await photos(tab);
    record('重新打开页面：照片和它们在树上的位置都还在', state.count === 2 && state.hung === 1, `共 ${state.count} 张，树上 ${state.hung} 张`);

    // 同一张照片挂在两处：重新打开后两处都在（V0.0.6 的回归核对）。
    await tab.evaluate((id) => window.__xmastree.hangPhoto(id), state.ids[0]);
    state = await photos(tab);
    record('把还挂着的一张照片又挂了一处', state.hung === 2, `树上 ${state.hung} 张`);
    await tab.reload();
    await tab.waitForFunction(() => Boolean(window.__xmastree), null, { timeout: 20000 });
    await wait(600);
    state = await photos(tab);
    record('重新打开：同一张照片挂着的两处都还在', state.count === 2 && state.hung === 2, `共 ${state.count} 张，树上 ${state.hung} 张`);

    // ---------- 拖拽与粘贴 ----------
    const bytes = (file) => Array.from(fs.readFileSync(file));
    await tab.evaluate(([first, second]) => {
      const make = (data, name) => new File([new Uint8Array(data)], name, { type: 'image/bmp' });
      const transfer = new DataTransfer();
      transfer.items.add(make(first, '拖进来的一.bmp'));
      transfer.items.add(make(second, '拖进来的二.bmp'));
      window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    }, [bytes(images[0]), bytes(images[2])]);
    record('拖着图片经过画面时出现“松手，把照片挂到树上”的提示', await tab.evaluate(() => !document.getElementById('drop-veil').hidden), '');
    await tab.evaluate(([first, second]) => {
      const make = (data, name) => new File([new Uint8Array(data)], name, { type: 'image/bmp' });
      const transfer = new DataTransfer();
      transfer.items.add(make(first, '拖进来的一.bmp'));
      transfer.items.add(make(second, '拖进来的二.bmp'));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    }, [bytes(images[0]), bytes(images[2])]);
    await wait(1000);
    state = await photos(tab);
    record('把两张图片拖到画面上松手：自动挂到树上，提示收起', state.count === 4 && state.hung === 4 && (await tab.evaluate(() => document.getElementById('drop-veil').hidden)), `共 ${state.count} 张，树上 ${state.hung} 张`);

    await tab.evaluate((data) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(data)], '粘贴的.bmp', { type: 'image/bmp' }));
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
    }, bytes(images[1]));
    await wait(800);
    state = await photos(tab);
    record('粘贴剪贴板里的图片：也会加进来并挂到树上', state.count === 5 && state.hung === 5, `共 ${state.count} 张，树上 ${state.hung} 张`);

    // 拖进来的是别的文件（不是图片）：说明要用图片（V0.0.6 的回归核对）。
    await tab.evaluate((data) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(data)], '不是图片.txt', { type: 'text/plain' }));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    }, Array.from(fs.readFileSync(notImage)));
    await wait(700);
    state = await photos(tab);
    record('拖进来的是别的文件（不是图片）：说明要用图片，照片数不变', state.count === 5 && (await toast(tab)).includes('拖进来的不是图片'), `共 ${state.count} 张，通知“${await toast(tab)}”`);

    // ---------- 照片太多 ----------
    const many = Array.from({ length: 24 }, (_, index) => {
      const file = path.join(files, `多出来的 ${index}.bmp`);
      fs.writeFileSync(file, bitmap(200, 150, index / 24));
      return file;
    });
    await tab.setInputFiles('#file-photo', many);
    await wait(2500);
    state = await photos(tab);
    record(`照片最多 24 张：再多选也只留到上限`, state.count === 24, `共 ${state.count} 张，通知“${await toast(tab)}”`);
    record('树上的挂饰总数不超过 160 件', (await tab.evaluate(() => window.__xmastree.stats().ornaments)) <= 160, `${(await tab.evaluate(() => window.__xmastree.stats().ornaments))} 件`);

    record('整个过程控制台没有报错和警告', errors.length === 0, errors.join('；'));
    await tab.close();

    // ---------- 窄窗口 ----------
    const narrow = await open(browser, { width: 390, height: 780 });
    await narrow.tab.click('#btn-mini-item');
    await wait(300);
    await narrow.tab.click('#sheet-items [data-item="photo"]');
    await wait(400);
    record('窄窗口里：从选单里选“照片”，照片面板横跨窗口', await narrow.tab.evaluate(() => {
      const rect = document.getElementById('panel-photo').getBoundingClientRect();
      // 面板横跨窗口，右边给操作栏让出位置。
      return !document.getElementById('panel-photo').hidden && rect.left < 16 && rect.right > 250 && rect.right < window.innerWidth - 60;
    }), '');
    record('窄窗口里照片面板落在窗口内', await narrow.tab.evaluate(() => {
      const rect = document.getElementById('panel-photo').getBoundingClientRect();
      return rect.top >= -0.5 && rect.bottom <= window.innerHeight + 0.5;
    }), '');
    await narrow.tab.screenshot({ path: path.join(shots, 'photos-narrow.png') });
    record('窄窗口里操作没有报错', narrow.errors.length === 0, narrow.errors.join('；'));
  } finally {
    await browser.close();
  }

  const failed = results.filter((item) => !item.pass).length;
  console.log(`一共 ${results.length} 项，失败 ${failed} 项`);
  process.exit(failed ? 1 : 0);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
