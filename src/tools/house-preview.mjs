// 小屋场景的开发预览：把 house-preview-entry.js 连同小屋的源码打包成一个 HTML，用本机的 Edge 打开、截图，
// 再把每个互动点触发一遍，把返回的说明和绘制次数记下来。只在开发小屋时用，不参与成品的构建。
//
// 用法：node tools/house-preview.mjs [选项]
//   --quick            只跑最要紧的几段：三种窗口大小、悬停的核对、新彩蛋触发前后的样子、把每个互动点触发一遍
//   --only=名字        只跑其中一段：sizes（三种窗口大小）、hover（悬停）、extras（新彩蛋）、triggers（逐个触发）、probes（判定范围）、
//                      tour（镜头绕一圈）、walls（朝着镜头的墙让开）、closeups（新补的两面墙上的东西凑近看）
//   --sizes=宽x高,...  要截图的窗口大小，默认 1440x900,1024x768,390x844
//   --tag=名字         这次截图的文件名前缀，方便和上一次的对比
//   --env=house|night|room|none  环境贴图的做法（见 house-preview-entry.js），默认 house，也就是 main.js 里的做法
//   --around=编号,...  另外以这几个互动点为中心各截一张凑近看的图，例如 --around=elf1,elf3
//   --dpr=2            像素比改成 2，像在高分屏上一样画，配合 --zoom 凑近看细节
//   --zoom=左,上,宽,高  触发三只袜子以后，按 1440×900 的画面位置再截一张固定的放大图
// 跑完会在系统临时目录的 xmastree-build/house/ 里留下一份 report-*.json，记着每种画面下的绘制次数、
// 三角形数、镜头绕一圈时每个方向的绘制次数、每个互动点触发后返回的说明、悬停是不是真的什么都不改、
// 每个判定范围有没有被挡住，以及墙让开时挂在它上面的互动点是不是真的点不到。
// 依赖（three、esbuild）和检查用的 playwright 都不从这里安装，只按相对路径去找现成的。
// 打包结果和截图都放在系统临时目录下的 xmastree-build/house/ 里，不写进「release」目录。

import { writeFile, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(here, '..');
const nodeModules = path.join(project, 'deps', 'node_modules');
const work = path.join(os.tmpdir(), 'xmastree-build', 'house');
const shots = path.join(work, 'shots');

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, value = true] = arg.replace(/^--/, '').split('=');
  return [key, value];
}));
const tag = args.tag ? `${args.tag}-` : '';
const reportName = args.tag || 'latest';
const sizes = (args.sizes || '1440x900,1024x768,390x844').split(',').map((size) => size.split('x').map(Number));
const quick = Boolean(args.quick) || Boolean(args.only);
// 像素比（--dpr=2 时像高分屏一样画，用来凑近看细节）和一张固定的放大截图（--zoom=左边,上边,宽,高，按 1440×900 的画面）。
const dpr = Number(args.dpr) || 1;
const zoom = args.zoom ? args.zoom.split(',').map(Number) : null;
// 只跑其中一段时，其余的段落跳过。
const only = args.only && args.only !== true ? String(args.only) : '';
const run = (section) => !only || only === section;

// 后来加进小屋的十三个彩蛋。
const NEW_IDS = ['calendar', 'book', 'jar', 'cards', 'cushion', 'blanket', 'mat', 'slippers', 'fruit', 'mistletoe', 'sillcandle', 'nutcracker', 'yarn'];
const SOUNDS = ['chime', 'pop', 'whoosh', 'purr', 'bell', 'paper', 'sleigh'];

const HTML = (script) => `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>圣诞小屋 · 开发预览</title>
<style>
  html, body { margin: 0; height: 100%; background: #05070e; overflow: hidden; }
  body { display: flex; }
  #stage { flex: 1; min-width: 0; height: 100%; }
  canvas { display: block; width: 100%; height: 100%; }
  /* 模拟主页面右侧的操作栏：宽窗口里 110px，窄窗口里 60px，离右边缘 16px。画面区域是它左边的那一块。 */
  #rail { flex: none; width: 110px; height: 440px; margin: auto 16px auto 0; border-radius: 22px; background: rgba(9, 16, 34, 0.74); border: 1px solid rgba(255, 255, 255, 0.16); }
  @media (max-width: 720px), (max-height: 640px) { #rail { width: 60px; height: 300px; } }
  #broken { position: fixed; left: 16px; top: 16px; max-width: 70vw; color: #f3c5c5; font: 15px/1.5 "Microsoft YaHei", sans-serif; white-space: pre-wrap; }
</style>
</head>
<body>
<div id="stage"><canvas id="scene"></canvas></div>
<div id="rail"></div>
<p id="broken" hidden></p>
<script>
${script.replace(/<\/script/gi, '<\\/script')}
</script>
</body>
</html>
`;

async function bundle() {
  const esbuild = await import(pathToFileURL(path.join(nodeModules, 'esbuild', 'lib', 'main.js')).href);
  const result = await esbuild.build({
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2020'],
    write: false,
    nodePaths: [nodeModules],
    charset: 'utf8',
    entryPoints: [path.join(here, 'house-preview-entry.js')],
  });
  const html = HTML(result.outputFiles[0].text);
  await mkdir(work, { recursive: true });
  const file = path.join(work, `house-preview-${args.env || 'house'}.html`);
  await writeFile(file, html, 'utf8');
  return file;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function open(browser, [width, height], url) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(`${message.type()}: ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  await page.goto(url);
  try {
    await page.waitForFunction(() => Boolean(window.__preview && window.__preview.ready), null, { timeout: 60000 });
  } catch (error) {
    // 页面没能启动：把页面上写着的错误和控制台里的头几条消息一起报出来。
    const broken = await page.evaluate(() => document.getElementById('broken').textContent).catch(() => '');
    throw new Error(`预览页面没能启动。${broken}\n${problems.slice(0, 12).join('\n')}`);
  }
  await wait(1500);
  // 停掉按真实时间走的循环，改成一步一步地走，这样每张截图都是确定的。
  await page.evaluate(() => window.__preview.pause(true));
  return { context, page, problems };
}

async function shot(page, name, clip) {
  await page.screenshot({ path: path.join(shots, `${tag}${name}.png`), clip });
}

// 以某个互动点的判定范围中心为准，截一张凑近看的图。wide 是这张图的宽和高。
async function around(page, id, name, wide = 360, tall = 280) {
  const [x, y] = await page.evaluate((spot) => window.__preview.probe(spot).screen, id);
  await shot(page, `around-${name || id}`, { x: Math.max(0, x - wide / 2), y: Math.max(0, y - tall / 2), width: wide, height: tall });
}

// 主尺寸下几个值得凑近看的地方：[名字, 左边, 上边, 宽, 高]（按 1440×900 的画面安排的）。
const CROPS = args.crops === 'off' ? [] : [
  ['局部-壁炉和壁炉架', 40, 150, 380, 400],
  ['局部-扶手椅地毯和猫', 40, 420, 480, 380],
  ['局部-小树礼物和墙角的日历', 230, 110, 380, 400],
  ['局部-相框灯牌沙发和矮桌', 470, 140, 460, 480],
  ['局部-窗矮柜和唱机', 790, 130, 400, 420],
  ['局部-门卡片串和地垫', 1010, 180, 304, 380],
];

// 回到默认的样子：清空进度，雪夜，深色外观。
const fresh = (page, look = {}) => page.evaluate((options) => {
  const { house } = window.__preview;
  house.reset();
  house.setAppearance(options.appearance || 'dark');
  house.setNight(options.night || 'night');
}, look);

// 触发几个互动点，再往前走几秒。triggers 为 null 时把所有互动点各触发一次。
const fire = (page, triggers, seconds) => page.evaluate(([list, forSeconds]) => {
  const { house } = window.__preview;
  for (const id of list || house.pickables.map((pick) => pick.userData.spot)) house.trigger(id);
  window.__preview.step(forSeconds);
}, [triggers, seconds]);

async function main() {
  await rm(shots, { recursive: true, force: true });
  await mkdir(shots, { recursive: true });
  const file = await bundle();
  const url = `${pathToFileURL(file).href}?env=${args.env || 'house'}&dpr=${dpr}`;
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const report = { sizes: {}, looks: {}, spots: [], sequences: {}, probes: {}, problems: [] };
  const [width, height] = sizes[0];
  const label = sizes[0].join('x');
  try {
    let page = null;
    let context = null;
    const openMain = async () => {
      const opened = await open(browser, sizes[0], url);
      page = opened.page;
      context = opened.context;
      report.problems.push(...opened.problems);
    };

    // ---------- 三种窗口大小下的默认画面 ----------
    if (run('sizes')) {
      for (const size of sizes) {
        const opened = await open(browser, size, url);
        const name = size.join('x');
        await opened.page.evaluate(() => window.__preview.step(2));
        report.sizes[name] = await opened.page.evaluate(() => window.__preview.measure());
        await shot(opened.page, `01-雪夜-开灯-${name}`);
        // 凑近看的几张只在主尺寸下截，所以放在这个尺寸打开的这一页里截完。
        for (const [title, x, y, w, h] of name === label ? CROPS : []) await shot(opened.page, title, { x, y, width: w, height: h });
        // 每个新彩蛋在默认的样子下各截一张凑近看的图；想另外看哪几个，用 --around=编号,编号 指定。
        const wanted = name === label ? (args.around ? args.around.split(',') : NEW_IDS) : [];
        for (const id of wanted) {
          const [x, y] = await opened.page.evaluate((spot) => window.__preview.probe(spot).screen, id);
          const out = x < 0 || y < 0 || x > width || y > height;
          if (out) report.problems.push(`提示：默认镜头（${label}）下，${id} 的判定范围中心在画面外面（${x}, ${y}）`);
          await around(opened.page, id);
        }
        report.problems.push(...opened.problems);
        await opened.context.close();
      }
    }

    await openMain();

    // ---------- 各种夜色、开关灯、浅色外观 ----------
    if (run('looks') && !quick) {
      const looks = [
        ['02-雪夜-关灯', { night: 'night', lamp: false }],
        ['03-极光-开灯', { night: 'aurora' }],
        ['04-极光-关灯', { night: 'aurora', lamp: false }],
        ['05-暮色-开灯', { night: 'dusk' }],
        ['06-暮色-关灯', { night: 'dusk', lamp: false }],
        ['07-浅色外观-雪夜', { night: 'night', appearance: 'light' }],
        ['08-浅色外观-暮色-关灯', { night: 'dusk', lamp: false, appearance: 'light' }],
      ];
      for (const [name, look] of looks) {
        await fresh(page, look);
        if (look.lamp === false) await page.evaluate(() => window.__preview.house.trigger('lamp'));
        report.looks[name] = await page.evaluate(() => {
          window.__preview.step(2);
          return window.__preview.measure();
        });
        await shot(page, `${name}-${label}`);
      }
    }
    report.environment = args.env || 'house';

    // ---------- 悬停：停在互动点上时，画面不该有任何变化 ----------
    if (run('hover')) {
      await fresh(page);
      const ids = await page.evaluate(() => window.__preview.house.pickables.map((pick) => pick.userData.spot));
      const changed = [];
      for (const id of ids) {
        // 两次都从同一秒开始、走同样长的时间，一次停在这个互动点上，一次哪儿也不停。场景里每一样东西的状态应当完全一样。
        const same = await page.evaluate((spot) => {
          const { house } = window.__preview;
          const runOnce = (hoverId) => {
            window.__preview.seek(100);
            house.reset();
            house.hover(hoverId);
            window.__preview.step(1.3);
            return window.__preview.snapshot();
          };
          return runOnce(spot) === runOnce(null);
        }, id);
        if (!same) changed.push(id);
      }
      report.hoverChangesNothing = changed.length === 0;
      report.hoverChanged = changed;
      // 再直接比一比截图：停在上面和不停在上面，两张图应当没有差别。
      // 恢复以后先往前走半秒，让恢复的结果作用到画面上；两次走的时间一样长，所以除了悬停以外没有别的差别。
      // 画面的每个颜色值带着一两点上下的随机抖动，所以不能逐字节比，改为逐个像素比，记下最大的差；
      // 再拿“同一个画面连着截两张”的差做对照，悬停带来的差应当不比它大。
      const clip = { x: 300, y: 120, width: 760, height: 620 };
      const picture = async (hoverId) => {
        await page.evaluate((spot) => {
          const { house } = window.__preview;
          window.__preview.seek(100);
          house.reset();
          house.hover(spot);
          window.__preview.step(0.5);
        }, hoverId);
        return page.screenshot({ clip });
      };
      const pixelGap = (a, b) => page.evaluate(async ([x, y]) => {
        const load = (url) => new Promise((resolve) => { const image = new Image(); image.onload = () => resolve(image); image.src = url; });
        const [first, second] = await Promise.all([load(x), load(y)]);
        const canvas = document.createElement('canvas');
        canvas.width = first.width;
        canvas.height = first.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(first, 0, 0);
        const one = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(second, 0, 0);
        const two = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let biggest = 0;
        for (let i = 0; i < one.length; i++) biggest = Math.max(biggest, Math.abs(one[i] - two[i]));
        return biggest;
      }, ['data:image/png;base64,' + a.toString('base64'), 'data:image/png;base64,' + b.toString('base64')]);
      report.hoverPictures = {};
      const floor = await picture(null);
      report.hoverPictures['同一个画面连着截两张（对照）'] = await pixelGap(floor, await page.screenshot({ clip }));
      for (const id of ['cat', 'calendar', 'cards']) {
        await picture(null);
        const still = await page.screenshot({ clip });
        const hovered = await picture(id);
        report.hoverPictures[id] = await pixelGap(still, hovered);
        if (id === 'cat') {
          await shot(page, `09-停在猫上-${label}`, clip);
          await picture(null);
          await shot(page, `10-不停在任何东西上-${label}`, clip);
        }
      }
      report.hoverPicturesClear = Object.entries(report.hoverPictures).filter(([id]) => id !== '同一个画面连着截两张（对照）').every(([, gap]) => gap <= report.hoverPictures['同一个画面连着截两张（对照）'] + 1);
      await page.evaluate(() => window.__preview.house.hover(null));
    }

    // ---------- 触发前后的样子 ----------
    // 第四项是要凑近看的互动点：以它的判定范围中心为准，各截一张局部图。
    if (run('old') && !quick) {
      const moments = [
        ['12-触发-壁炉', ['fire'], 0.45, ['fire']],
        ['13-触发-添满柴', ['logs', 'logs', 'logs'], 1.4, ['fire', 'logs']],
        ['14-触发-三只袜子', ['stocking1', 'stocking2', 'stocking3'], 1.6, ['stocking1', 'stocking3']],
        ['15-触发-吹灭蜡烛', ['candles'], 1.1, ['candles']],
        ['16-触发-猫伸懒腰', ['cat'], 1.5, ['cat']],
        ['17-触发-礼物打开', ['gift1', 'gift2', 'gift3'], 1.6, ['gift1', 'gift2', 'gift3']],
        ['18-触发-树顶的星', ['star'], 0.7, ['star']],
        ['19-触发-窗帘合上', ['curtains'], 2, ['curtains']],
        ['20-触发-信展开', ['letter'], 1.5, ['letter']],
        ['21-触发-三个小精灵', ['elf1', 'elf2', 'elf3'], 1, ['elf1', 'elf2', 'elf3']],
        ['22-触发-门开一条缝', ['door'], 1.4, ['door']],
        ['23-触发-饼干吃完', ['cookies', 'cookies', 'cookies', 'cookies', 'cookies'], 1.2, ['cookies']],
        ['24-触发-水晶球下雪', ['globe'], 1.8, ['globe']],
      ];
      for (const [name, triggers, after, near] of moments) {
        await fresh(page);
        await fire(page, triggers, after);
        await shot(page, `${name}-${label}`);
        if (name.startsWith('14-')) await shot(page, '局部-袜子掉出来的东西', { x: 120, y: 380, width: 440, height: 280 });
        for (const id of near) await around(page, id, `${name}-${id}`);
      }
    }

    // ---------- 新彩蛋触发前后的样子 ----------
    if (run('extras')) {
      const repeat = (id, times) => Array(times).fill(id);
      const moments = [
        ['32-触发-日历开了三扇门', ['calendar', 'calendar', 'calendar'], 0.5, ['calendar'], 300],
        ['33-触发-日历的门全打开', repeat('calendar', 24), 0.7, ['calendar'], 300],
        ['34-触发-日历从头再来', [...repeat('calendar', 24), 'calendar'], 1.6, ['calendar'], 300],
        ['35-触发-书翻页', ['book'], 0.3, ['book'], 300],
        ['36-触发-纸星星飞出来', ['jar'], 0.75, ['jar'], 300],
        ['37-触发-纸星星罐空了', repeat('jar', 8), 2, ['jar'], 300],
        ['38-触发-纸星星回到罐里', [...repeat('jar', 8), 'jar'], 0.3, ['jar'], 300],
        ['39-触发-卡片被拿起来', ['cards'], 0.95, ['cards'], 320],
        ['40-触发-抱枕鼓起来', ['cushion'], 0.18, ['cushion'], 360],
        ['41-触发-格子毯往上提', ['blanket'], 0.5, ['blanket'], 360],
        ['42-触发-地垫翻跟头', ['mat'], 0.45, ['mat'], 320],
        ['43-触发-地垫抖落雪沫', ['mat'], 0.33, ['mat'], 320],
        ['44-触发-拖鞋转身', ['slippers'], 0.4, ['slippers'], 360],
        ['45-触发-橘子滚出来', ['fruit'], 1, ['fruit'], 320],
        ['46-触发-槲寄生晃动', ['mistletoe'], 0.55, ['mistletoe'], 360],
        ['47-触发-窗台蜡烛吹灭', ['sillcandle'], 1.2, ['sillcandle'], 320],
        ['48-触发-胡桃夹子兵敬礼', ['nutcracker'], 1, ['nutcracker'], 300],
        ['49-触发-毛线团滚出来', ['yarn'], 0.6, ['yarn'], 380],
        ['50-触发-毛线团停在地板上', ['yarn'], 1.4, ['yarn'], 380],
        ['51-新彩蛋都动过以后', NEW_IDS, 3, [], 0],
        ['52-新彩蛋都动过以后-关灯', NEW_IDS, 3, [], 0],
      ];
      for (const [name, triggers, after, near, wide] of moments) {
        await fresh(page);
        await fire(page, triggers, after);
        if (name.endsWith('关灯')) await page.evaluate(() => window.__preview.house.trigger('lamp'));
        await page.evaluate((seconds) => window.__preview.step(seconds), name.endsWith('关灯') ? 1.5 : 0);
        await shot(page, `${name}-${label}`);
        for (const id of near) await around(page, id, `${name}-${id}`, wide, Math.round(wide * 0.78));
      }
      report.looks['51-新彩蛋都动过以后'] = await page.evaluate(() => window.__preview.measure());
    }

    // ---------- 每个互动点触发两遍，记下返回的说明 ----------
    // 右墙和前墙上的东西靠着那两面墙，默认镜头下那两面墙是让开的。所以触发之前先把镜头摆到屋子中间：
    // 在屋里四面墙都立着，每个互动点都触发得到。
    if (run('triggers')) {
      await page.evaluate(() => {
        window.__preview.house.reset();
        window.__preview.stand(0, 2.4, -2.6);
      });
      // 门不在 spots 里，但也能触发，所以一起过一遍。
      const ids = await page.evaluate(() => window.__preview.house.pickables.map((pick) => pick.userData.spot));
      for (const id of ids) {
        const first = await page.evaluate((spot) => {
          window.__preview.stand(0, 2.4, -2.6);
          const result = window.__preview.house.trigger(spot);
          window.__preview.step(0.5);
          return result && { ...result, progress: window.__preview.house.serialize().length };
        }, id);
        const again = await page.evaluate((spot) => window.__preview.house.trigger(spot), id);
        report.spots.push({ id, first, again });
      }
      // 能一句一句读下去的那几处，多点几次，看看句子是不是各不相同、读完会不会从头再来。
      for (const [id, times] of [['calendar', 26], ['book', 9], ['jar', 10], ['cards', 7]]) {
        await fresh(page);
        report.sequences[id] = [];
        for (let i = 0; i < times; i++) {
          report.sequences[id].push(await page.evaluate((spot) => {
            const result = window.__preview.house.trigger(spot);
            window.__preview.step(0.5);
            return result;
          }, id));
        }
      }
      // 点得很快：上一扇门还没开完就点下一扇。最后二十四扇门应当都开到位，不能有停在半路的。
      report.rapidCalendar = await page.evaluate(() => {
        const { house } = window.__preview;
        house.reset();
        for (let i = 0; i < 24; i++) {
          house.trigger('calendar');
          window.__preview.step(0.08);
        }
        window.__preview.step(1.2);
        let found = 0;
        let open = 0;
        window.__preview.scene.traverse((object) => {
          if (!object.isInstancedMesh || object.count !== 24) return;
          found += 1;
          // 门绕着水平的轴掀起来，所以看矩阵里第 6 个数（转角的余弦）：合着的时候是 1，掀开以后是负的。
          for (let i = 0; i < 24; i++) if (object.instanceMatrix.array[i * 16 + 5] < 0) open += 1;
        });
        return { found, open };
      });
      await fresh(page);
      // 绘制次数最多的时候：翻着的书页、飞出来的纸星星、金粉、红心、雪沫、烟、毛线、橘子这些会动的东西全都出现。
      report.looks['53-会动的东西同时出现'] = await page.evaluate(() => {
        const { house } = window.__preview;
        house.reset();
        for (const id of ['book', 'jar', 'calendar', 'cards', 'mat', 'mistletoe', 'yarn', 'fruit', 'sillcandle']) house.trigger(id);
        window.__preview.step(0.45);
        return window.__preview.measure();
      });
      await shot(page, `53-会动的东西同时出现-${label}`);
      await fresh(page);
      // 同样先把镜头摆进屋里，靠右墙和前墙的互动点才触发得了；全部找到以后的画面再按默认镜头截。
      await page.evaluate(() => window.__preview.stand(0, 2.4, -2.6));
      for (const id of ids) await page.evaluate((spot) => window.__preview.house.trigger(spot), id);
      await page.evaluate(() => window.__preview.step(5));
      report.progress = await page.evaluate(() => ({ saved: window.__preview.house.serialize(), stats: window.__preview.house.stats() }));
      // 回到默认镜头再截“全部找到”的画面。靠墙的东西跟着墙让开，所以这张图里看不到右墙和前墙上的那几样。
      await page.evaluate(() => {
        window.__preview.house.frame(window.__preview.camera.aspect);
        window.__preview.step(0.5);
      });
      report.looks['25-全部找到-关灯'] = await page.evaluate(() => {
        window.__preview.house.trigger('lamp');
        window.__preview.step(2);
        return window.__preview.measure();
      });
      await shot(page, `25-全部找到-关灯-${label}`);
      report.looks['26-全部找到-减少动效'] = await page.evaluate(() => {
        window.__preview.house.trigger('lamp');
        window.__preview.calm(true);
        window.__preview.house.reset();
        for (const pick of window.__preview.house.pickables) window.__preview.house.trigger(pick.userData.spot);
        window.__preview.step(1.5);
        const measured = window.__preview.measure();
        window.__preview.calm(false);
        return measured;
      });
    }

    // ---------- 判定范围：镜头绕到各个方向，每个互动点的中心是不是点得到 ----------
    if (run('probes')) {
      await fresh(page);
      await page.evaluate(() => window.__preview.house.frame(window.__preview.camera.aspect));
      const range = await page.evaluate(() => ({ distance: window.__preview.camera.position.distanceTo(window.__preview.house.target), high: window.__preview.house.limits.minPolarAngle, low: window.__preview.house.limits.maxPolarAngle }));
      // 每个互动点挂在哪面墙上（不挂墙的没有这一项），以及从某个方向看过去时哪几面墙让开了。
      const walls = await page.evaluate(() => Object.fromEntries(window.__preview.house.pickables.map((pick) => [pick.userData.spot, pick.userData.wall || ''])));
      const ids = Object.keys(walls);
      const views = [['默认', null, null], ['正面', 0, 1.27], ['右侧', Math.PI / 2, 1.27], ['背面', Math.PI - 0.03, 1.27], ['左侧', -Math.PI / 2, 1.27], ['右前角', 0.8, 1.27], ['左后角', -Math.PI + 0.8, 1.27], ['抬到最高', 0.5, range.high], ['压到最低', 0.5, range.low]];
      for (const [name, azimuth, polar] of views) {
        const gone = await page.evaluate(([a, p, d]) => {
          if (a === null) window.__preview.house.frame(window.__preview.camera.aspect);
          else window.__preview.look(a, p, d);
          return window.__preview.away();
        }, [azimuth, polar, range.distance]);
        for (const id of ids) {
          const probe = await page.evaluate((spot) => window.__preview.probe(spot), id);
          (report.probes[id] ||= {})[name] = { ...probe, away: gone.includes(walls[id]) };
        }
      }
      await page.evaluate(() => window.__preview.house.frame(window.__preview.camera.aspect));
    }

    // ---------- 镜头绕一圈：四个方向和四个墙角各看一眼 ----------
    if (run('tour') && !args.quick) {
      await fresh(page);
      await page.evaluate(() => window.__preview.house.frame(window.__preview.camera.aspect));
      const reach = await page.evaluate(() => window.__preview.camera.position.distanceTo(window.__preview.house.target));
      const tour = [['正面', 0], ['右前角', 0.8], ['右侧', Math.PI / 2], ['右后角', Math.PI - 0.8], ['背面', Math.PI - 0.03], ['左后角', -Math.PI + 0.8], ['左侧', -Math.PI / 2], ['左前角', -0.8]];
      report.tour = {};
      for (const [name, azimuth] of tour) {
        await fresh(page);
        await page.evaluate(([a, d]) => {
          window.__preview.look(a, 1.2, d);
          window.__preview.step(1.2);
        }, [azimuth, reach]);
        report.tour[name] = await page.evaluate(() => ({ ...window.__preview.measure(), away: window.__preview.away().join('、') }));
        await shot(page, `60-转一圈-${name}-${label}`);
      }
      // 绘制次数最多的时候：在画得最多的那个方向上，把所有互动点一下子全触发，会动的东西全都冒出来。
      const busiest = Object.entries(report.tour).sort((a, b) => b[1].frame.calls - a[1].frame.calls)[0];
      report.worst = { view: busiest[0], samples: [] };
      for (const wait of [0.25, 0.45, 0.8, 1.3]) {
        await fresh(page);
        report.worst.samples.push({ wait, ...(await page.evaluate(([a, d, seconds]) => {
          window.__preview.look(a, 1.2, d);
          for (const pick of window.__preview.house.pickables) window.__preview.house.trigger(pick.userData.spot);
          window.__preview.step(seconds);
          return window.__preview.measure();
        }, [Object.fromEntries(tour)[busiest[0]], reach, wait])) });
      }
      await shot(page, `64-全部同时动起来-${label}`);
      // 转到新补的那两面墙跟前，换几种设置各看一眼：关灯、浅色外观、极光加减少动效。
      // 屋子补上四面墙以后，右墙和前墙上靠着、挂着不少东西；这两面墙离炉火和落地灯远，要看看暗下来的时候还看不看得清。
      for (const [name, azimuth, look] of [['背面关灯', Math.PI - 0.03, { lamp: false }], ['左侧浅色外观', -Math.PI / 2, { appearance: 'light' }], ['背面极光减少动效', Math.PI - 0.03, { night: 'aurora', calm: true }]]) {
        await fresh(page, look);
        await page.evaluate(([a, d, calm, lampOff]) => {
          window.__preview.calm(calm);
          window.__preview.look(a, 1.2, d);
          if (lampOff) window.__preview.house.trigger('lamp');
          window.__preview.step(1.5);
        }, [azimuth, reach, Boolean(look.calm), look.lamp === false]);
        await shot(page, `65-转到${name}-${label}`);
      }
      await page.evaluate(() => window.__preview.calm(false));
      await page.evaluate(() => {
        window.__preview.house.frame(window.__preview.camera.aspect);
        window.__preview.render();
      });
    }

    // ---------- 朝着镜头的墙让开 ----------
    if (run('walls')) {
      await fresh(page);
      report.walls = await page.evaluate(() => {
        const { house, camera } = window.__preview;
        const preview = window.__preview;
        const place = (x, y, z) => {
          camera.position.set(x, y, z);
          camera.lookAt(house.target);
          camera.updateMatrixWorld();
          house.update(0, 0, { paused: true, reduced: false });
        };
        const picks = house.pickables.map((pick) => ({ id: pick.userData.spot, wall: pick.userData.wall }));
        // 镜头分别摆到每一面墙的外面
        const outside = { back: [0, 3, -11], front: [0, 3, 7], left: [-10, 3, -3], right: [10, 3, -3] };
        const walls = {};
        for (const [name, spot] of Object.entries(outside)) {
          place(...spot);
          const state = preview.side(name);
          const mine = picks.filter((pick) => pick.wall === name);
          const others = picks.filter((pick) => pick.wall !== name);
          // 挂在这面墙上的：视线打不到它，触发也不回应；别处的互动点照常。
          const stillClickable = mine.filter((pick) => preview.probe(pick.id).hit === pick.id).map((pick) => pick.id);
          const stillWorks = mine.filter((pick) => house.trigger(pick.id) !== null).map((pick) => pick.id);
          const broken = others.filter((pick) => house.trigger(pick.id) === null).map((pick) => pick.id);
          house.reset();
          walls[name] = { hidden: state.visible === false, flat: state.height < 0.002, spots: mine.length, stillClickable, stillWorks, broken, away: preview.away().join('、') };
        }
        // 挪回屋子中间：四面墙都立回来，刚才挪到别的层上的判定体也回到镜头和射线用的那一层（第 0 层）。
        // 这里直接看判定体所在的层，不从屋子正中间发视线：在那个位置上，落地灯的判定范围正好挡在水果篮前面，视线本来就打不到水果篮。
        place(0, 2.4, -2.6);
        for (const name of Object.keys(outside)) {
          walls[name].restored = preview.side(name).height === 1;
          walls[name].clickableAgain = house.pickables.filter((pick) => pick.userData.wall === name && pick.layers.mask !== 1).map((pick) => pick.userData.spot);
        }
        // 缓冲：镜头贴着右墙，从墙里慢慢挪到墙外再挪回来，记下每一步右墙在不在。
        // 出去的时候要过了墙外一小段才藏起来，回来的时候要进了墙里一小段才立起来，中间不能忽隐忽现。
        const hysteresis = [3.0, 3.5, 3.63, 3.7, 3.5, 3.2, 3.0].map((x) => {
          place(x, 2, -3);
          return preview.side('right').visible ? 1 : 0;
        });
        // 在墙的里外两边来回蹭（都在缓冲带里），墙的状态一步都不能变
        const jitter = [];
        for (let i = 0; i < 12; i++) {
          place(i % 2 ? 3.2 : 3.58, 2, -3);
          jitter.push(preview.side('right').visible ? 1 : 0);
        }
        // 压下去、立起来的过程：不暂停的时候分几帧走完，高度一点一点变
        place(3.0, 2, -3);
        const drop = [];
        for (let i = 0; i < 14; i++) {
          camera.position.set(3.9, 2, -3);
          camera.updateMatrixWorld();
          house.update(1 / 60, i / 60, { paused: false, reduced: false });
          drop.push(preview.side('right').height);
        }
        const rise = [];
        for (let i = 0; i < 14; i++) {
          camera.position.set(3.0, 2, -3);
          camera.updateMatrixWorld();
          house.update(1 / 60, 1 + i / 60, { paused: false, reduced: false });
          rise.push(preview.side('right').height);
        }
        // 画面暂停的时候镜头挪到墙外：墙直接藏好，没有过程
        house.frame(camera.aspect);
        place(3.9, 2, -3);
        const pausedStep = preview.side('right').height;
        house.frame(camera.aspect);
        return { walls, hysteresis, jitter, drop, rise, pausedStep };
      });
      // 镜头停在四个墙角外面时各截一张：每个墙角都有相邻的两面墙让开，看到的是另外两面墙和靠着它们的东西。
      // [名字, 镜头位置]：镜头都摆在屋子外面一点、比墙略高的地方，像是用户把镜头转到那个墙角时看到的样子。
      for (const [name, spot] of [['前墙和右墙', [5.4, 3.6, 5.6]], ['后墙和左墙', [-5.4, 3.6, -9.4]], ['后墙和右墙', [9.4, 3.6, -8.4]], ['前墙和左墙', [-9.4, 3.6, 4.4]]]) {
        await fresh(page);
        await page.evaluate(([x, y, z]) => {
          window.__preview.stand(x, y, z);
          window.__preview.step(1);
          window.__preview.stand(x, y, z);
        }, spot);
        await shot(page, `63-让开-${name}-${label}`);
      }
      await page.evaluate(() => window.__preview.house.frame(window.__preview.camera.aspect));
    }

    // ---------- 右墙和前墙上的东西凑近看，再看触发以后的样子 ----------
    if (run('closeups') && !args.quick) {
      // [编号, 方位角, 仰角, 距离, 触发以后等几秒]
      const views = [
        ['scarf', -1.0, 1.35, 2.2, 0.3], ['sled', -1.3, 1.4, 2.0, 0.7], ['miniature', -1.2, 1.45, 1.6, 2.0], ['toychest', -1.5, 1.3, 2.2, 1.2],
        ['horse', -2.4, 1.3, 2.4, 1.0], ['teapot', 3.14, 1.35, 1.9, 1.3], ['snowshoes', 3.14, 1.5, 1.8, 0.3], ['quilt', 2.9, 1.35, 1.9, 1.4], ['bookcase', 3.0, 1.35, 2.2, 0.9],
      ];
      const clip = { x: Math.round((width - 600) / 2), y: Math.round((height - 450) / 2), width: 600, height: 450 };
      for (const [id, azimuth, polar, distance, after] of views) {
        await fresh(page);
        await page.evaluate(([spot, a, p, d]) => {
          window.__preview.focus(spot, a, p, d);
          window.__preview.step(0.6);
          window.__preview.focus(spot, a, p, d);
        }, [id, azimuth, polar, distance]);
        await shot(page, `61-凑近-${id}-${label}`, clip);
        await page.evaluate(([spot, a, p, d, wait]) => {
          window.__preview.house.trigger(spot);
          window.__preview.step(wait);
          window.__preview.focus(spot, a, p, d);
        }, [id, azimuth, polar, distance, after]);
        await shot(page, `62-触发-${id}-${label}`, clip);
      }
      await fresh(page);
      await page.evaluate(() => window.__preview.house.frame(window.__preview.camera.aspect));
    }

    // ---------- 改灯牌上的字、往相框里放照片、把镜头转到四个角 ----------
    if (run('rest') && !quick) {
      await fresh(page);
      await page.evaluate(() => {
        const { house } = window.__preview;
        // 两张自己画的“照片”（一张横的、一张竖的），第三个相框里应当还是默认的小画
        const photos = ['#2d6a4f', '#c76b3a'].map((color, index) => {
          const sheet = document.createElement('canvas');
          sheet.width = index ? 180 : 420;
          sheet.height = index ? 420 : 240;
          const ctx = sheet.getContext('2d');
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, sheet.width, sheet.height);
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(sheet.width / 2, sheet.height / 2, 46, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#f4c542';
          ctx.fillRect(sheet.width / 2 - 20, 24, 40, 40);
          return sheet;
        });
        house.setPhotos([{ id: 'a', image: photos[0] }, { id: 'b', image: photos[1] }]);
        house.setText('这是一块可以自己改字的灯牌');
        window.__preview.step(0.5);
      });
      await shot(page, `28-改字和放照片-${label}`, { x: 380, y: 110, width: 460, height: 360 });
      await page.evaluate(() => {
        window.__preview.house.setText('   ');
        window.__preview.house.setPhotos([]);
        window.__preview.step(0.3);
      });
      await shot(page, `30-清空文字和照片-${label}`, { x: 380, y: 110, width: 460, height: 360 });
      // 镜头转到能转到的几个尽头：背面抬到最高、左后角压到最低
      const edges = await page.evaluate(() => ({ high: window.__preview.house.limits.minPolarAngle, low: window.__preview.house.limits.maxPolarAngle, far: window.__preview.house.limits.maxDistance * 0.8 }));
      for (const [name, azimuth, polar] of [['背面最高', Math.PI - 0.03, edges.high], ['左后角最低', -2.4, edges.low], ['左前角最高', -0.8, edges.high], ['右侧最低', Math.PI / 2, edges.low]]) {
        await page.evaluate(([a, p, d]) => window.__preview.look(a, p, d), [azimuth, polar, edges.far]);
        await shot(page, `31-镜头转到-${name}-${label}`);
      }
      await page.evaluate(() => window.__preview.house.frame(window.__preview.camera.aspect));
    }

    // 存档读回来以后，一次性的互动应当是已经发生过的样子。
    if (run('rest') && !quick) {
      await page.evaluate(() => {
        const { house } = window.__preview;
        house.reset();
        house.load(['stocking2', 'gift3', 'cookies', 'elf1', 'logs', 'lamp', 'calendar', 'jar', 'yarn']);
        window.__preview.step(2);
      });
      report.loaded = await page.evaluate(() => ({ saved: window.__preview.house.serialize(), stats: window.__preview.house.stats() }));
      await shot(page, `27-读回进度-${label}`);
    }
    await context.close();

    // 暂停时不该有任何变化：走几帧，比较镜头和进度。再比一比整个场景的状态。
    const still = await open(browser, sizes[0], url);
    const frozen = await still.page.evaluate(() => {
      const { house } = window.__preview;
      house.trigger('calendar');
      house.trigger('yarn');
      const before = window.__preview.snapshot() + JSON.stringify([house.camera.position, house.serialize(), house.stats()]);
      for (let i = 0; i < 20; i++) house.update(1 / 60, i * 2, { paused: true, reduced: false });
      return window.__preview.snapshot() + JSON.stringify([house.camera.position, house.serialize(), house.stats()]) === before;
    });
    report.pausedStaysStill = frozen;
    report.problems.push(...still.problems);
    await still.context.close();
  } finally {
    await browser.close();
  }

  await writeFile(path.join(work, `report-${reportName}.json`), JSON.stringify(report, null, 2), 'utf8');
  console.log(`截图和报告在 ${shots}`);
  for (const [size, stats] of Object.entries(report.sizes)) {
    console.log(`${size}: 整帧 ${stats.frame.calls} 次绘制、${stats.frame.triangles} 个三角形；场景含投影 ${stats.scene.calls} 次、${stats.scene.triangles} 个；场景里可见的对象 ${stats.objects} 个`);
  }
  for (const [name, stats] of Object.entries(report.looks)) {
    console.log(`${name}: 整帧 ${stats.frame.calls} 次绘制、${stats.frame.triangles} 个三角形`);
  }
  for (const { id, first, again } of report.spots) {
    const bad = !first || typeof first.message !== 'string' || !first.message || !SOUNDS.includes(first.sound);
    console.log(`${id.padEnd(11)} ${first && first.found ? '第一次' : '      '} 声音 ${String(first && first.sound).padEnd(7)} 进度 ${first && first.progress}  ${bad ? '【有问题】' : ''}${first && first.message}${again && first && again.message !== first.message ? `\n            再点一次：${again.message}` : ''}`);
  }
  for (const [id, list] of Object.entries(report.sequences)) {
    console.log(`\n${id} 连着点 ${list.length} 次：`);
    list.forEach((result, i) => console.log(`  ${String(i + 1).padStart(2)} 声音 ${result.sound.padEnd(7)} ${result.message}`));
  }
  if (report.rapidCalendar) console.log(`很快地连着点二十四次日历：${report.rapidCalendar.found ? `${report.rapidCalendar.open} / 24 扇门开到位` : '没有找到日历的小门'}`);
  if (report.hoverChangesNothing !== undefined) console.log(`\n停在互动点上时画面有没有变化：${report.hoverChangesNothing ? '没有（每个互动点都比过了）' : `有，${report.hoverChanged.join('、')}`}`);
  if (report.hoverPictures) console.log(`截图逐个像素比（数字是颜色值最大的差，越小越一样）：${Object.entries(report.hoverPictures).map(([id, gap]) => `${id} ${gap}`).join('；')}。悬停没有带来差别：${report.hoverPicturesClear ? '是' : '否'}`);
  if (Object.keys(report.probes).length) {
    const notes = [];
    let resting = 0;
    for (const [id, views] of Object.entries(report.probes)) {
      for (const [view, probe] of Object.entries(views)) {
        // 那面墙正让开的时候，这个互动点点不到是应该的；要紧的是别让视线穿过空着的墙打到它。
        if (probe.away) {
          if (probe.hit === id) notes.push(`${id}（${view}）：它靠着的那面墙正让开，视线却还能打到它`);
          continue;
        }
        if (!probe || probe.hit !== id) notes.push(`${id}（${view}）：视线先碰到的是 ${probe ? probe.hit : '别的'}`);
        else if (probe.blockers.length) notes.push(`${id}（${view}）：前面有 ${probe.blockers.join('、')} 挡着`);
        else resting += 1;
      }
    }
    const hidden = Object.values(report.probes).reduce((sum, views) => sum + Object.values(views).filter((probe) => probe.away).length, 0);
    const viewsCount = Object.keys(Object.values(report.probes)[0]).length;
    const verdict = notes.length ? `\n${notes.join('\n')}` : `每个互动点的中心都点得到，前面没有东西挡着（${resting} 次）`;
    console.log(`\n判定范围从${viewsCount} 个角度看过去：${verdict}；墙让开因而点不到的 ${hidden} 次，视线都没有穿过空着的墙`);
  }
  if (report.tour) {
    console.log('\n镜头绕一圈：');
    for (const [name, stats] of Object.entries(report.tour)) console.log(`  ${name.padEnd(4, '　')} 整帧 ${stats.frame.calls} 次绘制、${stats.frame.triangles} 个三角形；让开的墙：${stats.away || '无'}`);
    console.log(`  最多的一帧：${Math.max(...Object.values(report.tour).map((stats) => stats.frame.calls))} 次绘制、${Math.max(...Object.values(report.tour).map((stats) => stats.frame.triangles))} 个三角形`);
  }
  if (report.worst) {
    const peak = Math.max(...report.worst.samples.map((stats) => stats.frame.calls));
    console.log(`在画得最多的方向（${report.worst.view}）上把所有互动点一下子全触发：${report.worst.samples.map((stats) => `${stats.wait} 秒后 ${stats.frame.calls} 次`).join('，')}；最多 ${peak} 次绘制、${Math.max(...report.worst.samples.map((stats) => stats.frame.triangles))} 个三角形`);
  }
  if (report.walls) {
    const walls = report.walls;
    const bad = [];
    for (const [name, info] of Object.entries(walls.walls)) {
      if (!info.hidden || !info.flat) bad.push(`${name} 没有整组藏起来`);
      if (info.stillClickable.length) bad.push(`${name} 藏起来时 ${info.stillClickable.join('、')} 还点得到`);
      if (info.stillWorks.length) bad.push(`${name} 藏起来时 ${info.stillWorks.join('、')} 还能触发`);
      if (info.broken.length) bad.push(`${name} 藏起来时连别处的 ${info.broken.join('、')} 也触发不了`);
      if (!info.restored) bad.push(`${name} 镜头回到屋里后没有立回来`);
      if (info.clickableAgain.length) bad.push(`${name} 立回来后 ${info.clickableAgain.join('、')} 还是点不到`);
    }
    const steady = (list) => list.every((value) => value === list[0]);
    console.log(`\n朝着镜头的墙让开：${bad.length ? `\n${bad.join('\n')}` : '四面墙各自藏得干干净净，挂在它上面的互动点点不到也触发不了，别处的不受影响；镜头回到屋里都立了回来'}`);
    console.log(`  镜头从屋里挪到右墙外再挪回来，右墙在不在：${walls.hysteresis.join('')}（应当在墙外才消失、回到墙里才出现）`);
    console.log(`  贴着墙来回蹭 12 步：${walls.jitter.join('')}（应当一步都不变：${steady(walls.jitter) ? '是的' : '不是'}）`);
    const shrinking = walls.drop.every((value, index) => index === 0 || value <= walls.drop[index - 1]);
    const growing = walls.rise.every((value, index) => index === 0 || value >= walls.rise[index - 1]);
    console.log(`  不暂停时压下去用的高度：${walls.drop.map((value) => value.toFixed(2)).join(' ')}；立起来：${walls.rise.map((value) => value.toFixed(2)).join(' ')}（一点一点变：${shrinking && growing ? '是的' : '不是'}）`);
    console.log(`  画面暂停时镜头挪到墙外，墙直接藏好（高度 ${walls.pausedStep}）：${walls.pausedStep < 0.002 ? '是' : '否'}`);
  }
  console.log(`暂停时画面静止：${report.pausedStaysStill ? '是' : '否'}`);
  console.log(`控制台的问题：${report.problems.length ? `\n${report.problems.join('\n')}` : '没有'}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
