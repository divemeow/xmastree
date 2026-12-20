// 核对手势规则和手势判定。
// 用法：node tools/gesture-rules.mjs
//
// 两部分：
//   1. 手势规则（src/gesture/rules.js）：把真实的手部关键点交给它，看判断得对不对。
//      样本一部分在 tools/fixtures/hand-landmarks/ 里，是 MediaPipe 官方公布的数据；
//      另一部分在系统临时目录下的 xmastree-build/hand/fixtures.jsonl，是用识别库从真实照片里取出来的（照片不在项目里），有就一起核对。
//   2. 手势判定（src/gesture/controller.js）：保持多久才算稳定、多久才触发动作，手刚出现和把握程度不高时怎么处理。
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const here = path.dirname(fileURLToPath(import.meta.url));
const { classify, readHand } = await import(pathToFileURL(path.join(here, '..', 'src', 'gesture', 'rules.js')).href);
const { createGestureController } = await import(pathToFileURL(path.join(here, '..', 'src', 'gesture', 'controller.js')).href);
const samples = path.join(here, 'fixtures', 'hand-landmarks');
const photos = path.join(os.tmpdir(), 'xmastree-build', 'hand', 'fixtures.jsonl');

let failed = 0;
function record(name, pass, detail) {
  if (!pass) failed++;
  console.log(`${pass ? '通过' : '失败'}  ${name}${detail ? `  （${detail}）` : ''}`);
}

// 从 pbtxt 文本里读出第一组 21 个点。
function parse(text) {
  const points = [];
  const pattern = /landmark \{\s*x: ([-\d.e]+)\s*y: ([-\d.e]+)\s*z: ([-\d.e]+)/g;
  let match = pattern.exec(text);
  while (match && points.length < 21) {
    points.push([Number(match[1]), Number(match[2]), Number(match[3])]);
    match = pattern.exec(text);
  }
  return points;
}

console.log('== 官方样本');
// 这一版只认握拳、张开手掌和 OK。点赞时四根手指也是握着的，所以算握拳；食指和比耶不是这三种手势里的任何一种。
const EXPECTED = {
  fist: 'fist',
  thumb_up: 'fist',
  thumb_up_rotated: 'fist',
  pointing_up: 'none',
  pointing_up_rotated: 'none',
  victory: 'none',
};
for (const file of (await readdir(samples)).filter((name) => name.endsWith('.pbtxt')).sort()) {
  const name = file.replace('_landmarks.pbtxt', '');
  const points = parse(await readFile(path.join(samples, file), 'utf8'));
  const result = classify(readHand(points));
  record(`${name} 识别为“${result}”`, result === EXPECTED[name], `应为 ${EXPECTED[name]}，读到 ${points.length} 个点`);
}

console.log('== 边界情况');
record('没有手时返回“none”', classify(readHand(null)) === 'none' && classify(readHand([[0, 0]])) === 'none', '');
{
  const hand = readHand(Array.from({ length: 21 }, () => [0.5, 0.5]));
  record('21 个点挤在一起时不会算出无效的数', [hand.palm, hand.gap, ...hand.fingers].every(Number.isFinite) && classify(hand) === 'fist', '');
}
{
  // 画面里的脸被误认成手时的样子：拇指根离手腕特别远，拇指也特别长。
  const face = Array.from({ length: 21 }, (_, index) => [0.5 + index * 0.004, 0.5]);
  face[0] = [0.5, 0.2];
  face[1] = [0.5, 0.5];
  face[2] = [0.5, 0.78];
  face[3] = [0.5, 1.1];
  face[4] = [0.5, 1.4];
  face[5] = [0.4, 0.75];
  face[17] = [0.6, 0.75];
  record('比例不像真手的 21 个点不会被当成手', readHand(face).plausible === false, '');
}

// 照片样本是可选的。
const photoList = await readFile(photos, 'utf8').then(
  (text) => text.split('\n').flatMap((line) => { try { return [JSON.parse(line)]; } catch (error) { return []; } }),
  () => [],
);
const photo = (name) => photoList.find((item) => item.name === name)?.landmarks || null;
console.log('== 照片样本（只在本机核对，不在项目里）');
{
  const WANT = {
    open1: 'open', open5: 'open', 'open2-s20': 'open',
    fist2: 'fist', fist2w34: 'fist', fistA1x20: 'fist', fistA1x30: 'fist', fistA1x45: 'fist', fistA5x20: 'fist', fistA5x45: 'fist', fistA6x30: 'fist', fistA3x30: 'fist',
    ok1: 'ok',
  };
  const NOT = { peace1: ['open', 'ok'], thumb1: ['open', 'ok'], pinch1: ['open', 'ok'] };
  let checked = 0;
  for (const [name, expected] of Object.entries(WANT)) {
    const points = photo(name);
    if (!points) continue;
    checked++;
    const result = classify(readHand(points));
    record(`照片 ${name} 识别为“${result}”`, result === expected, `应为 ${expected}`);
  }
  for (const [name, forbidden] of Object.entries(NOT)) {
    const points = photo(name);
    if (!points) continue;
    checked++;
    const result = classify(readHand(points));
    record(`照片 ${name} 识别为“${result}”，没有被认成别的手势`, !forbidden.includes(result), `不应是 ${forbidden.join('、')}`);
  }
  for (const name of ['open1', 'fistA1x30', 'ok1']) {
    if (photo(name)) record(`照片 ${name} 的比例像一只真手`, readHand(photo(name)).plausible, '');
  }
  record('照片样本读到了', checked >= 6, `${checked} 张；把样本放到 ${photos} 就能核对`);
}

// ---------- 手势判定 ----------
console.log('== 手势判定：保持多久才算稳定、多久才触发');
const open = photo('open1');
const fist = photo('fist2') || parse(await readFile(path.join(samples, 'fist_landmarks.pbtxt'), 'utf8'));
const ok = photo('ok1');
if (open && ok) {
  // 按步骤连续送入关键点，返回触发过的动作和每一次的状态。
  function play(steps) {
    const commands = [];
    const statuses = [];
    const controller = createGestureController({ status: (info) => statuses.push(info), command: (name) => commands.push(name) });
    let clock = 1000;
    for (const [points, seconds, score = 1] of steps) {
      const end = clock + seconds * 1000;
      for (; clock < end; clock += 66) controller.feed(points, clock, 4 / 3, score);
    }
    return { commands, statuses };
  }
  const last = (run) => run.statuses[run.statuses.length - 1] || {};

  let run = play([[open, 1.4]]);
  record('张开手掌保持一小会儿：稳定为“张开手掌”，不触发动作', last(run).stable === 'open' && run.commands.length === 0, `稳定为“${last(run).stable}”，触发 ${run.commands.join('、') || '无'}`);
  // 手刚出现时要先连续认出若干帧，才被当成手。
  run = play([[open, 0.5]]);
  record('手刚出现还不到半秒：先不当成手', !last(run).hand, '');
  run = play([[open, 0.9]]);
  record('手出现半秒以上：被当成手', last(run).hand === true, '');

  // 下面各项都先让手在画面里出现一小会儿，等它被确认是手以后，再开始计时。
  run = play([[open, 0.8], [fist, 0.7]]);
  record('握拳不到一秒：不触发动作', run.commands.length === 0 && last(run).stable === 'fist', `稳定为“${last(run).stable}”，触发 ${run.commands.join('、') || '无'}`);
  run = play([[open, 0.8], [fist, 1.3]]);
  record('握拳保持一秒：触发一次“进入展示”', run.commands.join() === 'present', `触发 ${run.commands.join('、') || '无'}`);
  run = play([[fist, 3]]);
  record('一直握着拳：只触发一次', run.commands.length === 1, `触发 ${run.commands.length} 次`);
  run = play([[fist, 2.2], [open, 0.6], [fist, 2]]);
  record('松开再握拳：第二次握满一秒再触发一次', run.commands.length === 2, `触发 ${run.commands.length} 次`);

  run = play([[open, 0.8], [ok, 0.35]]);
  record('OK 保持得不够久：不触发', run.commands.length === 0, '');
  run = play([[open, 0.8], [ok, 0.8]]);
  record('OK 保持约半秒：触发一次“显示祝福”', run.commands.join() === 'ok', `触发 ${run.commands.join('、') || '无'}`);
  run = play([[ok, 3]]);
  record('一直做着 OK：只触发一次', run.commands.length === 1, `触发 ${run.commands.length} 次`);

  run = play([[open, 1.5], [null, 0.6]]);
  record('手离开画面以后：稳定的手势变回“没有”', last(run).hand === false && last(run).stable === 'none', `状态 ${JSON.stringify(last(run))}`);
  const before = run.statuses.filter((info) => info.stable === 'open').length;
  record('手离开画面之前，张开手掌一直是稳定的', before > 5, `${before} 帧`);

  run = play([[open, 0.5], [fist, 0.066], [open, 0.6]]);
  record('中间夹一帧误认成握拳：稳定的手势一直是“张开手掌”', run.statuses.filter((info) => info.stable !== 'none').every((info) => info.stable === 'open'), '');

  // 每帧约 140 毫秒（识别退到处理器时的速度）时中间夹一帧误认（V0.0.6 的回归核对：去抖按帧数算）。
  {
    const statuses = [];
    const controller = createGestureController({ status: (info) => statuses.push(info), command: () => {} });
    let clock = 1000;
    const step = (points) => {
      clock += 140;
      controller.feed(points, clock, 4 / 3, 1);
    };
    for (let i = 0; i < 12; i++) step(open);
    step(fist);
    for (let i = 0; i < 8; i++) step(open);
    record('每帧约 140 毫秒时中间一帧误认成握拳：不会被当真', statuses.every((info) => info.gesture !== 'fist' && info.stable !== 'fist'), `出现过的手势值：${[...new Set(statuses.map((info) => info.gesture))].join('、')}`);
  }

  // 关掉手势再打开：停掉之前保持到一半的手势不带进重开以后（V0.0.6 的回归核对：关掉时判定清零）。
  {
    const commands = [];
    const controller = createGestureController({ status: () => {}, command: (name) => commands.push(name) });
    let clock = 1000;
    const feed = (points, seconds, gap = 0) => {
      clock += gap;
      const end = clock + seconds * 1000;
      for (; clock < end; clock += 66) controller.feed(points, clock, 4 / 3, 1);
    };
    feed(fist, 0.9);
    controller.reset();
    feed(fist, 0.9, 4000);
    record('关掉（清零）重开、又马上是握拳：前 0.9 秒不触发', commands.length === 0, `触发 ${commands.join('、') || '无'}`);
    feed(fist, 1.2);
    record('重新保持够了时长：照常触发一次', commands.length === 1, `触发 ${commands.length} 次`);
  }

  run = play([[open, 2, 0.6]]);
  record('把握程度不高的“手”连续出现：不会被当成手，也不触发动作', run.statuses.every((info) => info.hand === false) && run.commands.length === 0, '');

  run = play([[fist, 1.6, 0.6]]);
  record('把握程度不高的“握拳”不会进入展示', run.commands.length === 0, '');

  // 把握程度的门槛是 0.8：真实摄像头上真手的把握程度常在 0.8 到 1 之间，有一点波动。
  run = play([[open, 1, 0.85]]);
  record('把握程度 0.85 的手：照样被当成手，认出张开手掌', last(run).hand === true && last(run).stable === 'open', '');
  run = play([[open, 1, 0.7]]);
  record('把握程度不到 0.8：仍然不当成手', run.statuses.every((info) => info.hand === false), '');

  // 手贴着画面的下沿：把手缩小一半，让手腕正好落在画面的最下面一条边上（坐在电脑前抬手时常见的样子）。
  const wrist = open[0];
  const atEdge = open.map(([x, y, z]) => [0.5 + (x - wrist[0]) * 0.5, 1 + (y - wrist[1]) * 0.5, z]);
  run = play([[atEdge, 1.5]]);
  record('手贴着画面下沿、手腕在画面外：不当成完整的手，不认手势，提示把手抬高一点', run.statuses.some((info) => info.edge === 'bottom') && run.statuses.every((info) => info.hand === false) && run.commands.length === 0, '');
  run = play([[atEdge, 1], [open, 1]]);
  record('手抬进画面以后：提示消失，正常认出张开手掌', last(run).hand === true && last(run).edge === null && last(run).stable === 'open', '');
  run = play([[atEdge, 1], [null, 3]]);
  record('贴着边的手离开画面以后：提示收起', last(run).hand === false && !last(run).edge, JSON.stringify(last(run)));
  run = play([[atEdge, 1], [null, 0.5], [open, 1]]);
  record('提示保持一小会儿，不因为某一帧没认出来就跳回“把手举到摄像头前”', run.statuses.filter((info) => info.hand === false && info.edge === 'bottom').length >= 12 && last(run).stable === 'open', '');

  // 画面里很小的一团被识别引擎当成了手。
  const tiny = open.map(([x, y, z]) => [0.5 + (x - wrist[0]) * 0.06, 0.6 + (y - wrist[1]) * 0.06, z]);
  run = play([[tiny, 1.5]]);
  record('掌宽不到画面宽度 2% 的“手”：忽略，也不提示', readHand(tiny).palm < 0.02 && run.statuses.every((info) => info.hand === false && !info.edge), `掌宽占画面宽度的 ${(readHand(tiny).palm * 100).toFixed(1)}%`);
} else {
  record('（没有照片的关键点样本，跳过手势判定的核对）', true, `把样本放到 ${photos} 就能核对`);
}

console.log(failed ? `一共 ${failed} 项失败` : '全部通过');
process.exit(failed ? 1 : 0);
