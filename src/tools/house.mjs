// 核对小屋：怎么进去、怎么回来，屋里每一处能不能互动，彩蛋进度会不会保存，以及不同窗口大小下的画面。
// 用法：node tools/house.mjs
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
// 默认检查「release」里的成品；设置环境变量 XMAS_HTML 可以改成别的文件。
const url = pathToFileURL(process.env.XMAS_HTML || path.resolve(here, '..', '..', 'release', `xmastree-${version}.html`)).href;
const shots = path.join(os.tmpdir(), 'xmastree-build', 'v5', 'shots');
fs.mkdirSync(shots, { recursive: true });

const results = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function record(name, pass, detail) {
  results.push({ name, pass });
  console.log(`${pass ? '通过' : '失败'}  ${name}${detail ? `  （${detail}）` : ''}`);
}
const SOUNDS = ['chime', 'pop', 'whoosh', 'purr', 'bell', 'paper', 'sleigh', 'fire'];

async function open(browser, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport, reducedMotion: 'no-preference' });
  const tab = await context.newPage();
  const errors = [];
  tab.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(`${message.type()}: ${message.text().slice(0, 300)}`);
  });
  tab.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await tab.goto(url);
  await tab.waitForFunction(() => Boolean(window.__xmastree), null, { timeout: 20000 });
  await wait(4200);
  return { tab, errors, context };
}

const place = (tab) => tab.evaluate(() => window.__xmastree.place);
const house = (tab) => tab.evaluate(() => window.__xmastree.house());
const toast = (tab) => tab.evaluate(() => document.getElementById('toast').textContent);
const go = async (tab, where) => {
  await tab.click(`[data-place="${where}"]`);
  await tab.waitForFunction((target) => window.__xmastree.place === target && !window.__xmastree.stats().switching, where, { timeout: 10000 });
  await wait(300);
};

async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const { tab, errors } = await open(browser);
    const treeCamera = await tab.evaluate(() => window.__xmastree.stats().camera);

    // ---------- 入口 ----------
    const door = await tab.evaluate(() => window.__xmastree.doorScreen());
    record('在树下能找到小木屋的门在屏幕上的位置', Boolean(door) && door[0] > 0 && door[0] < 1440, JSON.stringify(door));
    if (door) {
      await tab.mouse.click(door[0], door[1]);
      await tab.waitForFunction(() => window.__xmastree.place === 'house' && !window.__xmastree.stats().switching, null, { timeout: 10000 }).catch(() => {});
      await wait(300);
      record('在树下点小木屋的门：进到小屋里', (await place(tab)) === 'house', '');
    }
    if ((await place(tab)) !== 'house') await go(tab, 'house');
    const view = await tab.evaluate(() => ({
      title: document.querySelector('.masthead__title').textContent,
      hint: document.getElementById('hint').textContent,
      body: document.body.dataset.place,
      hunt: !document.getElementById('hunt').hidden,
      count: document.getElementById('hunt-count').textContent,
      rail: getComputedStyle(document.getElementById('rail-hang')).display,
      pressed: document.querySelector('[data-place="house"]').getAttribute('aria-pressed'),
    }));
    await tab.click('#btn-more');
    await wait(400);
    view.tabs = await tab.evaluate(() => Array.from(document.querySelectorAll('.tab')).filter((tab) => getComputedStyle(tab).display !== 'none').map((tab) => tab.textContent));
    await tab.click('#btn-close-more');
    await wait(300);
    record('进屋后标题换成“圣诞小屋”，提示和左下角的按钮跟着变', view.title === '圣诞小屋' && view.hint.includes('能点') && view.body === 'house' && view.pressed === 'true', JSON.stringify(view));
    record('左下角显示彩蛋进度', view.hunt && view.count.startsWith('彩蛋 0 / '), view.count);
    const more = await tab.evaluate(() => document.getElementById('btn-more').getBoundingClientRect().height > 0);
    record('操作栏只留操作按钮，设置面板只剩“声音”和“显示”两页', view.rail === 'none' && more && view.tabs.join() === '声音,显示', `挂饰栏 ${view.rail}，更多设置按钮 ${more ? '显示' : '没有显示'}，设置页 ${view.tabs.join('、')}`);

    const first = await house(tab);
    record('小屋里有 48 个互动点', first.spots.length === 48, `${first.spots.length} 个`);
    record('每一处互动点都有名字和提示', first.spots.every((spot) => spot.id && spot.label && spot.hint), '');
    record('刚进屋时还什么都没找到', first.found.length === 0, '');
    const stats = await tab.evaluate(() => window.__xmastree.stats());
    record('画的是小屋而不是树下的场景', stats.drawCalls > 50 && stats.drawCalls < 130 && stats.triangles < 200000, `${stats.drawCalls} 次绘制，${stats.triangles} 个三角形`);
    await tab.screenshot({ path: path.join(shots, 'house-1440.png') });

    // 暖心的文字：倒数日历、摊开的书、纸星星罐和卡片串，每点一次换一句。
    const sentences = async (id, times) => {
      const lines = [];
      for (let i = 0; i < times; i++) {
        lines.push((await tab.evaluate((spot) => window.__xmastree.trigger(spot), id))?.message || '');
        await wait(80);
      }
      return lines;
    };
    const calendar = await sentences('calendar', 4);
    record('倒数日历：每点一次打开一扇小门，门后有一句暖心的话，每次不一样', calendar.every((line) => line.includes('门后写着')) && new Set(calendar).size === 4, calendar.map((line) => line.slice(0, 24)).join(' / '));
    const book = await sentences('book', 3);
    record('摊开的书：每点一次翻到一句暖心的话', book.every((line) => line.length >= 8) && new Set(book).size === 3, book.join(' / '));
    const jar = await sentences('jar', 2);
    const cards = await sentences('cards', 2);
    record('纸星星罐和卡片串：点下去能读到暖心的话', jar.every((line) => line.length >= 8) && cards.every((line) => line.length >= 8), `${jar[0]} / ${cards[0]}`);

    // 找不到时可以要一条提示。
    await tab.click('#btn-hunt-hint');
    await wait(300);
    const hint = await toast(tab);
    record('找不到时可以要一条提示', hint.startsWith('提示：') && hint.length > 5, `提示“${hint}”`);

    // ---------- 逐个互动 ----------
    // 互动点有的挂在墙上。镜头在墙外的时候，那面墙是藏起来的，挂在它上面的东西这会儿看不见也点不到，
    // 要等镜头转到那一边再点。所以分两步：先点现在看得见的，转到另一边以后再点其余的（见后面“转一圈”那一段）。
    const wallOf = {};
    for (const wall of first.walls) for (const id of wall.spots) wallOf[id] = wall.name;
    const frontSpots = first.walls.find((wall) => wall.name === 'front');
    record('前墙边的茶壶算在前墙那一组里：前墙让开时它跟着藏起来、点不到', Boolean(frontSpots) && frontSpots.spots.includes('teapot'), `前墙上的互动点：${frontSpots ? frontSpots.spots.join('、') : '没有'}`);
    const wallsNow = async () => tab.evaluate(() => window.__xmastree.house().walls);
    const reachable = (walls, id) => !wallOf[id] || walls.some((wall) => wall.name === wallOf[id] && !wall.away);
    const outcome = {};
    const fireSpots = async (ids) => {
      for (const id of ids) {
        try {
          const result = await tab.evaluate((spot) => window.__xmastree.trigger(spot), id);
          const sound = result ? result.sound : null;
          if (!result || typeof result.message !== 'string' || !result.message || !SOUNDS.includes(sound)) outcome[id] = result ? `${sound || '没有声音'}（回应不完整）` : '无';
          else outcome[id] = sound;
        } catch (error) {
          outcome[id] = '出错';
        }
        await wait(60);
      }
    };
    const ids = first.spots.map((spot) => spot.id).filter((id) => id !== 'door');
    const doorsWall = first.walls.find((wall) => wall.spots.includes('door'));
    record('挂着门的那面墙，刚进屋时是立着的（不然看不到门、回不去）', Boolean(doorsWall) && !doorsWall.away, doorsWall ? `${doorsWall.name}：${doorsWall.away ? '藏着' : '立着'}` : '门没有挂在墙上');
    let walls = await wallsNow();
    const seenNow = ids.filter((id) => reachable(walls, id));
    const seenLater = ids.filter((id) => !reachable(walls, id));
    record('刚进屋时正对镜头的墙让开了，挂在它上面的东西这会儿点不到', seenLater.length > 0 && seenLater.every((id) => wallOf[id]), `${seenLater.length} 个，分别在 ${[...new Set(seenLater.map((id) => wallOf[id]))].join('、')}墙上`);
    await fireSpots(seenNow);
    const seenCount = seenNow.length;
    const after = await house(tab);
    record('点过的互动点都计入了进度', after.found.length === seenCount, `点了 ${seenCount} 个，找到 ${after.found.length} 个`);
    record('左下角的彩蛋进度跟着更新', (await tab.evaluate(() => document.getElementById('hunt-count').textContent)) === `彩蛋 ${after.found.length} / ${first.spots.length}`, await tab.evaluate(() => document.getElementById('hunt-count').textContent));

    // 可以来回切换的那几处，再点一次也不出错。挂在让开的墙上的，等转到那一边再点。
    const toggles = ['fire', 'candles', 'curtains', 'lamp', 'cat', 'globe', 'clock', 'letter', 'sign', 'record'];
    const toggled = new Set();
    const toggleAgain = async (group) => {
      let missed = 0;
      for (const id of group) {
        if (!toggles.includes(id) || toggled.has(id)) continue;
        toggled.add(id);
        const result = await tab.evaluate((spot) => window.__xmastree.trigger(spot), id).catch(() => null);
        if (!result) missed++;
      }
      return missed;
    };
    const missedNow = await toggleAgain(seenNow);
    // 用鼠标真的点一处。
    const target = await tab.evaluate(() => window.__xmastree.spotScreen('fire'));
    record('能算出壁炉在屏幕上的位置', Boolean(target) && target[0] > 0 && target[0] < 1440 && target[1] > 0 && target[1] < 900, JSON.stringify(target));
    if (target) {
      await tab.evaluate(() => document.getElementById('toast').classList.add('is-hidden'));
      await tab.mouse.click(target[0], target[1]);
      await wait(400);
      record('用鼠标点壁炉，会触发它', (await toast(tab)).length > 0 && !(await toast(tab)).startsWith('提示'), `通知“${await toast(tab)}”`);
    }

    // 唱机换歌，灯牌打开写字的地方。
    const before = await tab.evaluate(() => document.getElementById('playing-name').textContent);
    await tab.evaluate(() => window.__xmastree.trigger('record'));
    await wait(1300);
    record('点唱机会换一首歌', (await tab.evaluate(() => document.getElementById('playing-name').textContent)) !== before, '');
    await tab.evaluate(() => window.__xmastree.trigger('sign'));
    await wait(300);
    record('点灯牌：像做 OK 手势一样，显示那句固定的祝福', await tab.evaluate(() => !document.getElementById('blessing').hidden && document.getElementById('blessing-text').textContent === '圣诞快乐，愿你被温柔以待！'), '');
    await tab.keyboard.press('Escape');
    await wait(300);

    // 外面的夜色和屋里的灯。
    for (const night of ['aurora', 'dusk', 'night']) {
      await tab.evaluate((name) => window.__xmastree.state.set('scene', name), night);
      await wait(300);
      const bright = await tab.evaluate(() => window.__xmastree.brightness());
      record(`夜色换成“${night}”时小屋照样画得出来`, bright > 5, `平均亮度 ${bright}`);
      await tab.screenshot({ path: path.join(shots, `house-${night}.png`) });
    }
    await tab.evaluate(() => window.__xmastree.trigger('lamp'));
    await wait(400);
    await tab.screenshot({ path: path.join(shots, 'house-lights-off.png') });
    record('关掉屋里的灯以后画面仍然是亮的（还有炉火和树灯）', (await tab.evaluate(() => window.__xmastree.brightness())) > 3, '');
    await tab.evaluate(() => window.__xmastree.trigger('lamp'));

    // 相框里是上传过的照片。先放一张照片进去。
    const photo = path.join(os.tmpdir(), 'xmastree-build', 'v5', 'house-photo.bmp');
    fs.mkdirSync(path.dirname(photo), { recursive: true });
    fs.writeFileSync(photo, makeBitmap(300, 220));
    await go(tab, 'tree');
    await tab.evaluate(() => window.__xmastree.state.set('ornament', 'photo'));
    await tab.setInputFiles('#file-photo', photo);
    await wait(800);
    await go(tab, 'house');
    await tab.evaluate(() => window.__xmastree.trigger('photo1'));
    await wait(300);
    record('上传过照片以后，点屋里的相框能放大看这张照片', await tab.evaluate(() => !document.getElementById('lightbox').hidden && document.getElementById('lightbox-img').naturalWidth > 0), '');
    await tab.keyboard.press('Escape');

    // ---------- 转一圈 ----------
    // 镜头可以绕着屋子转一整圈。拖到另一边时，朝着镜头的那面墙会自己藏起来，照样看得见屋里；
    // 刚才点不到的那一批互动点，到了这一边就点得到了；屋子中间不靠墙的东西从哪边都点得到。
    const cameraNow = async () => (await tab.evaluate(() => window.__xmastree.stats())).camera;
    const drag = async (pixels) => {
      await tab.mouse.move(620, 470);
      await tab.mouse.down();
      for (let step = 0; step < 20; step++) {
        await tab.mouse.move(620 + ((step + 1) * pixels) / 20, 470);
        await wait(16);
      }
      await tab.mouse.up();
      await wait(900);
    };
    const hiddenNames = (list) => list.filter((wall) => wall.away).map((wall) => wall.name).sort().join('、');
    const startView = await cameraNow();
    const hiddenAtStart = hiddenNames(await wallsNow());
    await drag(480);
    for (let round = 0; round < 6; round++) {
      walls = await wallsNow();
      if (seenLater.every((id) => reachable(walls, id))) break;
      await drag(160);
    }
    const turned = await cameraNow();
    walls = await wallsNow();
    const hiddenNow = hiddenNames(walls);
    record('拖动画面，镜头能绕到小屋的另一边', Math.hypot(turned[0] - startView[0], turned[2] - startView[2]) > 10, `从 ${startView.map((value) => value.toFixed(1))} 到 ${turned.map((value) => value.toFixed(1))}`);
    record('到了另一边，换成这一侧的墙让开镜头', hiddenNow.length > 0 && hiddenNow !== hiddenAtStart, `刚进屋时让开的：${hiddenAtStart || '没有'}；现在让开的：${hiddenNow || '没有'}`);
    record('从另一边看，屋里照样亮着、看得见东西', (await tab.evaluate(() => window.__xmastree.brightness())) > 5, `平均亮度 ${await tab.evaluate(() => window.__xmastree.brightness())}`);
    await tab.screenshot({ path: path.join(shots, 'house-other-side.png') });
    const loose = ids.filter((id) => !wallOf[id]);
    record('屋子里不靠墙的东西，转到另一边照样点得到', loose.length > 0 && loose.every((id) => reachable(walls, id)), `${loose.length} 个：${loose.slice(0, 8).join('、')}${loose.length > 8 ? '…' : ''}`);
    await fireSpots(seenLater);
    const missedLater = await toggleAgain(seenLater);
    const broken = ids.filter((id) => !SOUNDS.includes(outcome[id]));
    record('每一处互动点都能触发，并返回一句说明和一种声音', broken.length === 0, broken.length ? broken.map((id) => `${id}=${outcome[id]}`).join(' ') : `${ids.length} 个都回应了`);
    record('壁炉、蜡烛、窗帘这些可以反复点的地方，再点一次也正常', missedNow + missedLater === 0, '');
    const all = await house(tab);
    record('两面都转过以后，互动点全部找到了', all.found.length === first.spots.length, `找到 ${all.found.length} 个，一共 ${first.spots.length} 个（门是出口，不算彩蛋）`);
    record('左下角的彩蛋进度显示全部找到', (await tab.evaluate(() => document.getElementById('hunt-count').textContent)) === `彩蛋 ${first.spots.length} / ${first.spots.length}`, await tab.evaluate(() => document.getElementById('hunt-count').textContent));
    await tab.screenshot({ path: path.join(shots, 'house-all-found.png') });

    // 顺着同一个方向一直拖，镜头能不停顿地转完一整圈，转到正背面也不会停住。
    const azimuthOf = (view) => Math.atan2(view[0], view[2] + 1.5);
    let previous = azimuthOf(turned);
    let total = 0;
    let stalled = 0;
    for (let round = 0; round < 4; round++) {
      await drag(480);
      const now = azimuthOf(await cameraNow());
      const delta = Math.atan2(Math.sin(now - previous), Math.cos(now - previous));
      if (Math.abs(delta) < 1.0) stalled++;
      total += delta;
      previous = now;
    }
    record('顺着同一个方向一直拖，镜头能不停顿地转完一整圈', stalled === 0 && Math.abs(total) > Math.PI * 2, `接着又转了 ${Math.round(Math.abs(total) * 180 / Math.PI)} 度，停顿 ${stalled} 次`);

    // 再拖回原来的方向。一次拖不准，就按镜头现在的方向和原来的差多少，一点一点补。
    await drag(-480);
    for (let round = 0; round < 6; round++) {
      if (hiddenNames(await wallsNow()) === hiddenAtStart) break;
      const now = await cameraNow();
      const angle = Math.atan2(now[0], now[2] + 1.5) - Math.atan2(startView[0], startView[2] + 1.5);
      const delta = Math.atan2(Math.sin(angle), Math.cos(angle));
      // 向右拖，镜头的方位角变小，所以差多少就往相反的方向拖多少。
      await drag(Math.max(-160, Math.min(160, Math.round(delta * (180 / Math.PI) * 3.2))));
    }
    record('再拖回原来的方向，让开的墙换回刚进屋时的那一面', hiddenNames(await wallsNow()) === hiddenAtStart, `现在让开的：${hiddenNames(await wallsNow()) || '没有'}`);
    await tab.screenshot({ path: path.join(shots, 'house-turned-back.png') });

    // ---------- 回来 ----------
    await go(tab, 'tree');
    const back = await tab.evaluate(() => ({
      title: document.querySelector('.masthead__title').textContent,
      hint: document.getElementById('hint').textContent,
      hunt: document.getElementById('hunt').hidden,
      rail: getComputedStyle(document.getElementById('rail-hang')).display,
      camera: window.__xmastree.stats().camera,
    }));
    record('点左下角的“树下”回到树下：标题、提示和操作栏都恢复', back.title === '圣诞快乐' && back.hunt && back.rail !== 'none' && back.hint.includes('挂装饰'), '');
    record('回到树下时镜头回到进屋以前的位置', JSON.stringify(back.camera) === JSON.stringify(treeCamera), `${JSON.stringify(back.camera)}`);
    const beforeHang = (await tab.evaluate(() => window.__xmastree.stats())).ornaments;
    await tab.click('.rail [data-item="bauble"]');
    // 密集档的树挂得满，原来固定的那一点可能正被挂饰挡着：找一个前面没有挂饰挡着的位置再点。
    const hangAt = await tab.evaluate(() => {
      for (const [x, y] of [[600, 400], [560, 430], [640, 430], [520, 460], [680, 460], [600, 500], [540, 380], [660, 380], [600, 340], [500, 500], [700, 500], [600, 550]]) {
        const hit = window.__xmastree.probe(x, y);
        if (hit.tree && hit.ornaments.every((item) => item.distance > hit.tree + 0.35)) return [x, y];
      }
      return [600, 400];
    });
    await tab.mouse.click(hangAt[0], hangAt[1]);
    await wait(500);
    record('回到树下以后还能往树上挂装饰', (await tab.evaluate(() => window.__xmastree.stats())).ornaments === beforeHang + 1, `${beforeHang} → ${(await tab.evaluate(() => window.__xmastree.stats())).ornaments} 件`);
    await go(tab, 'house');
    await tab.evaluate(() => window.__xmastree.trigger('door'));
    await tab.waitForFunction(() => window.__xmastree.place === 'tree' && !window.__xmastree.stats().switching, null, { timeout: 10000 }).catch(() => {});
    record('点小屋的门也能回到树下', (await place(tab)) === 'tree', '');
    record('进出小屋、触发互动的过程中控制台没有报错和警告', errors.length === 0, errors.join('；'));

    // ---------- 进度会保存 ----------
    const found = (await house(tab)).found.length;
    await tab.reload();
    await tab.waitForFunction(() => Boolean(window.__xmastree), null, { timeout: 20000 });
    await wait(4200);
    record('重新打开页面时人在树下', (await place(tab)) === 'tree', '');
    await go(tab, 'house');
    record('重新打开后进屋，上次找到的彩蛋还在', (await house(tab)).found.length === found, `找到 ${(await house(tab)).found.length} 个`);

    // “重新找”：要点两次才生效，把进度和存档一起清零，清零以后还能重新找到。
    await tab.click('#btn-hunt-reset');
    await wait(200);
    const huntArmed = await tab.evaluate(() => document.getElementById('btn-hunt-reset').textContent);
    await tab.click('#btn-hunt-reset');
    await wait(300);
    const huntCleared = await tab.evaluate(() => ({ count: document.getElementById('hunt-count').textContent, saved: localStorage.getItem('xmastree.house.v1'), hidden: document.getElementById('btn-hunt-reset').hidden }));
    record('“重新找”要点两次：进度清零，存档也清掉，按钮跟着藏起来', huntArmed.includes('再点一次') && huntCleared.count === `彩蛋 0 / ${first.spots.length}` && JSON.parse(huntCleared.saved).length === 0 && huntCleared.hidden === true, `第一次点击后按钮文字“${huntArmed}”，之后 ${huntCleared.count}，存档 ${huntCleared.saved}`);
    await tab.evaluate(() => window.__xmastree.trigger('logs'));
    await wait(300);
    record('清零以后彩蛋还能重新找到，按钮也回来了', (await tab.evaluate(() => document.getElementById('hunt-count').textContent)) === `彩蛋 1 / ${first.spots.length}` && !(await tab.evaluate(() => document.getElementById('btn-hunt-reset').hidden)), await tab.evaluate(() => document.getElementById('hunt-count').textContent));

    // “重新找”以后屋里也回到刚进来的样子：日历从第一扇门重新开起，礼物盒重新包好。
    const fresh = await tab.evaluate(() => ({ calendar: window.__xmastree.trigger('calendar')?.message || '', gift: window.__xmastree.trigger('gift1')?.message || '' }));
    record('“重新找”以后屋里回到初见：日历从第一扇门重新开起，礼物盒重新包好', fresh.calendar.includes('打开了一扇小门') && fresh.gift.includes('盒盖“啪”地翻开'), `${fresh.calendar.slice(0, 22)}… / ${fresh.gift.slice(0, 22)}…`);

    // 抖围巾落下的雪沫、小木房子的烟这些点集要真的在屋里才能画出来：
    // 等前面的动画停稳，把镜头转一点让右墙立起来，点一下围巾，看得见的点集应该多出一组。
    await wait(3500);
    await tab.focus('#scene');
    for (let i = 0; i < 6; i++) {
      if (await tab.evaluate(() => window.__xmastree.house().walls.some((wall) => wall.name === 'right' && !wall.away))) break;
      await tab.keyboard.press('ArrowLeft');
      await wait(160);
    }
    const puff = await tab.evaluate(() => {
      const visiblePoints = () => { let n = 0; window.__xmastree.houseScene().traverseVisible((o) => { if (o.isPoints) n += 1; }); return n; };
      const rightUp = window.__xmastree.house().walls.some((wall) => wall.name === 'right' && !wall.away);
      if (!rightUp) return { rightUp, before: 0 };
      const before = visiblePoints();
      window.__xmastree.trigger('scarf');
      return { rightUp, before };
    });
    await wait(260);
    const puffAfter = await tab.evaluate(() => { let n = 0; window.__xmastree.houseScene().traverseVisible((o) => { if (o.isPoints) n += 1; }); return n; });
    record('抖围巾时落下的雪沫画得出来（点集在屋里）', puff.rightUp && puffAfter === puff.before + 1, `右墙立起来以后看得见的点集 ${puff.before} → ${puffAfter}`);
    await tab.close();

    // ---------- 不同的窗口大小 ----------
    for (const [name, viewport] of [['house-1024', { width: 1024, height: 768 }], ['house-390', { width: 390, height: 844 }], ['house-844x390', { width: 844, height: 390 }]]) {
      const opened = await open(browser, viewport);
      await go(opened.tab, 'house');
      const bright = await opened.tab.evaluate(() => window.__xmastree.brightness());
      record(`${name}：小屋画得出来`, bright > 5, `平均亮度 ${bright}`);
      record(`${name}：彩蛋进度和“回到树下”的按钮都在窗口里`, await opened.tab.evaluate(() => {
        const inside = (selector) => {
          const rect = document.querySelector(selector).getBoundingClientRect();
          return rect.left >= -0.5 && rect.top >= -0.5 && rect.right <= window.innerWidth + 0.5 && rect.bottom <= window.innerHeight + 0.5;
        };
        return inside('#hunt') && inside('#places');
      }), '');
      await opened.tab.screenshot({ path: path.join(shots, `${name}.png`) });
      record(`${name}：控制台没有报错和警告`, opened.errors.length === 0, opened.errors.join('；'));
      await opened.context.close();
    }
  } finally {
    await browser.close();
  }

  const failed = results.filter((item) => !item.pass).length;
  console.log(`一共 ${results.length} 项，失败 ${failed} 项`);
  process.exit(failed ? 1 : 0);
}

// 一张测试用的小图片（不压缩的 BMP）。
function makeBitmap(width, height) {
  const row = width * 3 + ((4 - (width * 3) % 4) % 4);
  const pixels = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (height - 1 - y) * row + x * 3;
      pixels[at] = Math.round((y / height) * 200) + 30;
      pixels[at + 1] = 120;
      pixels[at + 2] = Math.round((x / width) * 200) + 30;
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

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
