import * as THREE from 'three';
import { HALF, ball, stick, box, cyl, rbox, paint, merge, pose, put, createRandom } from './houseKit.js';
import { createMist, createSparkle } from './houseEffects.js';
import { ROOM } from './houseRoom.js';

// 屋子补上四面墙以后，右墙和前墙那一带新添的东西。
// 右墙（从靠门的那一头往前提）：门边的挂衣钩，挂着大衣、围巾、帽子和手套；靠在墙上的雪橇；墙上一块搁板，
// 摆着一座小木头房子、一棵小树和一个雪人；墙脚下一只玩具箱；屋子右前角一匹摇摇马。
// 前墙（从左往右）：一只柜子，上面摆着茶壶、杯子和一小盘点心，上面的搁板立着盘子；扶手椅身后挂着一副雪鞋；
// 一张长凳，上面叠着拼布毯；一个塞满书的书架。两面墙上各挂了一串彩灯。原来那两面墙（后墙和左墙）上的东西一样没动。
//
// 和别的文件一样，不会动的零件放进 kit 的桶里。这里的东西都靠着墙：挂在墙上的（灯串、挂衣钩、搁板、雪鞋的挂钩）和
// 立在墙脚下的家具（玩具箱、摇摇马、柜子、长凳、书架）都放进那一面墙自己的那一套桶。
// 镜头转到哪一侧，那面墙为了让开镜头藏起来时，这些东西跟着一起让开：家具背对着镜头立在屋子里，和墙一样挡视线。
// 会动的部分（围巾、雪橇、箱盖、摇摇马、茶壶、拼布毯……）各自成一个网格，由这里的 update 去动，house.js 每帧调用它。

const RIGHT = ROOM.right;
const FRONT = ROOM.front;
const BULBS = [[1.7, 1.1, 0.42], [1.7, 0.38, 0.32], [0.45, 1.5, 0.65], [0.75, 1.2, 1.8]];
const C = {
  brass: '#e6b34f', cream: '#f1e7d6', red: '#c8203c', leaf: '#1f5a35', walnut: '#5a371f', pine: '#a87444', pale: '#d2b183',
  iron: '#2a2d35', black: '#1b1c22', leather: '#8f6038', snow: '#f4f7ff', blue: '#2b4f8f', twine: '#d9c9a2', copper: '#b87333',
};
const BOOK_COLORS = ['#a8563a', '#2f6b4a', '#2b4f8f', '#f1e7d6', '#d98a2b', '#8c2a1e', '#5a371f', '#3a7d8f'];
const PATCHES = ['#a8563a', '#f1e7d6', '#2f6b4a', '#d98a2b', '#8c2a1e', '#3a6ea5'].map((color) => new THREE.Color(color));

// 几样东西摆在屋里的什么地方（x、y、z）。
export const SCARF = [RIGHT - 0.105, 1.84, -4.88];
export const SLED = [RIGHT - 0.2, 0, -3.57];
export const MINIATURE = [RIGHT - 0.1, 2.065, -3.0];
export const CHEST = [RIGHT - 0.26, 0, -1.42];
export const HORSE = [2.84, 0.52, -0.64];
export const TEAPOT = [-2.96, 0.945, -0.27];
export const MUG = [-2.64, 0.945, -0.36];
export const SNOWSHOES = [-1.1, 2.66, -0.05];
export const BENCH = [0.46, 0, -0.25];
export const BOOKCASE = [2.0, 0, -0.18];

// 右墙和前墙这一带补的互动点。写法和 house.js 里的那一份相同：
// [编号, 名字, 找不到时给的提示, 判定体的形状, [中心 x, y, z, 半宽 x, y, z], 归哪一面墙]。
// 最后一项只在东西挂在墙上时才写：那面墙为了让开镜头藏起来时，这个互动点点不到。
// 判定范围不伸到旁边别的互动点上去，不然点的时候分不清点的是哪个。
export const WALL_SPOTS = [
  ['scarf', '围巾', '门边的墙上钉着一排挂衣钩，挂着大衣和一条红围巾', 'ball', [SCARF[0] - 0.01, 1.52, SCARF[2], 0.07, 0.3, 0.09], 'right'],
  ['sled', '雪橇', '右边那面墙跟前立着一副雪橇，横杆上拴着几只小铃铛', 'ball', [SLED[0] - 0.01, 0.45, SLED[2], 0.13, 0.44, 0.26], 'right'],
  ['miniature', '小木头房子', '右边墙上的搁板里摆着一座小木头房子，窗里亮着灯', 'ball', [MINIATURE[0] - 0.03, MINIATURE[1] + 0.11, MINIATURE[2], 0.09, 0.13, 0.1], 'right'],
  // 玩具箱和摇摇马靠着右墙，柜子、长凳和书架靠着前墙：那面墙让开的时候它们跟着一起让开。
  ['toychest', '玩具箱', '右墙脚下放着一只木箱，上面扣着盖子', 'ball', [CHEST[0] - 0.02, 0.28, CHEST[2], 0.28, 0.28, 0.49], 'right'],
  ['horse', '摇摇马', '屋子右前角站着一匹摇摇马', 'ball', [HORSE[0], 0.56, HORSE[2], 0.42, 0.5, 0.3], 'right'],
  ['teapot', '茶壶', '前墙边的柜子上摆着一把茶壶和两只杯子', 'ball', [TEAPOT[0], TEAPOT[1] + 0.08, TEAPOT[2], 0.12, 0.11, 0.12], 'front'],
  ['snowshoes', '雪鞋', '扶手椅身后那面墙上挂着一副雪鞋', 'ball', [SNOWSHOES[0], 2.35, -0.09, 0.25, 0.3, 0.07], 'front'],
  ['quilt', '拼布毯', '前墙边的长凳上叠着一块方块拼起来的毯子', 'ball', [BENCH[0] + 0.4, 0.52, BENCH[2], 0.27, 0.07, 0.2], 'front'],
  ['bookcase', '书架', '前墙右边立着一个书架，格子里塞满了书', 'ball', [BOOKCASE[0], 0.98, BOOKCASE[2], 0.56, 0.9, 0.2], 'front'],
];

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const ease = (value) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
const easeOut = (value) => 1 - Math.pow(1 - clamp01(value), 3);
const easeInOut = (value) => {
  const t = clamp01(value);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
// 摆动、抖动这类动作的幅度：刚点下去最大，慢慢变小，到 end 秒左右停住。
const dying = (since, speed, phase = 0, end = 5) => (since < end ? Math.sin(since * speed + phase) * Math.exp(-since * 1.9) : 0);

// 墙上的一串彩灯：一段一段垂下来的灯线，挂在几颗铜钉上。做法和后墙上那串一样，只是换了一面墙。
// axis 是墙沿着的那条轴（右墙是 'z'，前墙是 'x'），at 是墙里面的那个面的位置，from、to 是灯串两头沿着墙的位置。
function stringLights(set, bulbs, axis, at, from, to, spans, shift) {
  const hooks = Array.from({ length: spans + 1 }, (_, i) => from + ((to - from) * i) / spans);
  const height = 2.98;
  const onWall = (along, y, out) => (axis === 'z' ? [at - out, y, along] : [along, y, at - out]);
  for (let i = 0; i < spans; i++) {
    const [a, b] = [hooks[i], hooks[i + 1]];
    const path = Array.from({ length: 9 }, (_, k) => {
      const t = k / 8;
      return new THREE.Vector3(...onWall(a + (b - a) * t, height - Math.sin(t * Math.PI) * 0.2, 0.07));
    });
    set.add('pine', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 20, 0.006, 5), '#0a3326');
    for (let k = 0; k < 5; k++) {
      const t = (k + 0.5) / 5;
      bulbs.push({ position: onWall(a + (b - a) * t, height - Math.sin(t * Math.PI) * 0.2 - 0.035, 0.08), color: BULBS[(i * 5 + k + shift) % BULBS.length], size: 0.85, phase: (i * 5 + k) * 0.37 + shift });
    }
  }
  for (const hook of hooks) set.add('metal', ball(0.016, 0.016, 0.016, ...onWall(hook, height + 0.01, 0.05), 7, 5), C.brass);
}

// ---------- 门边的挂衣钩 ----------
// 右墙靠门的一头钉着一条木板，板上四根木钉，分别挂着一件大衣、一条围巾、一顶帽子和一双手套；下面的托盘里放着一双靴子。
// 围巾点了会晃，所以它自己成一个网格，以挂着它的那根钉子为原点（见下面的 scarf）。
function pegRail(set) {
  const pegs = [-5.15, -4.88, -4.6, -4.33];
  set.add('wood', box(0.028, 0.085, 1.06, RIGHT - 0.014, 1.84, -4.74), C.walnut);
  for (const z of pegs) {
    set.add('wood', merge([paint(stick([RIGHT - 0.025, 1.82, z], [RIGHT - 0.115, 1.848, z], 0.013, 0.011, 8), C.pale), paint(ball(0.018, 0.018, 0.018, RIGHT - 0.122, 1.849, z, 8, 6), C.pale)]));
  }
  // 大衣：深绿色的呢子，上窄下宽，前后是扁的。肩、两只袖子和领口另外拼上去。
  const wool = '#3b5c4a';
  const x = RIGHT - 0.115;
  set.add('cloth', merge([
    paint(cyl(0.078, 0.17, 0.76, 0, 0, 0, 14).scale(0.55, 1, 1).translate(x, 1.435, -5.15), wool),
    paint(ball(0.062, 0.075, 0.165, 0, 0, 0, 12, 8).scale(0.7, 1, 1).translate(x, 1.79, -5.15), wool),
    paint(cyl(0.047, 0.052, 0.5, 0, 0, 0, 10).scale(0.7, 1, 1).rotateX(0.1).translate(x, 1.52, -5.27), wool),
    paint(cyl(0.047, 0.052, 0.5, 0, 0, 0, 10).scale(0.7, 1, 1).rotateX(-0.1).translate(x, 1.52, -5.03), wool),
    paint(new THREE.TorusGeometry(0.05, 0.016, 6, 14).rotateX(0.35).scale(0.75, 1, 1.2).translate(x, 1.812, -5.15), '#2c4638'),
  ]));
  for (const y of [1.6, 1.42, 1.24]) set.add('metal', ball(0.012, 0.012, 0.007, x - 0.045, y, -5.1, 7, 5), C.brass);
  // 帽子：帽檐挂在钉子上，毛线帽的帽身垂在下面，顶上一个绒球
  set.add('cloth', merge([
    paint(ball(0.08, 0.125, 0.08, 0, 0, 0, 12, 8).scale(0.6, 1, 1).translate(RIGHT - 0.115, 1.7, -4.6), '#d9b56c'),
    paint(new THREE.TorusGeometry(0.086, 0.016, 6, 16).rotateX(HALF).scale(0.64, 1, 1).translate(RIGHT - 0.115, 1.815, -4.6), '#b98f48'),
    paint(ball(0.032, 0.032, 0.032, RIGHT - 0.11, 1.62, -4.6, 8, 6), C.red),
  ]));
  // 手套：两只红手套用一根细绳拴在钉子上
  set.add('cloth', merge([
    paint(stick([RIGHT - 0.11, 1.83, -4.33], [RIGHT - 0.13, 1.715, -4.37], 0.003, 0.003, 4), C.twine),
    paint(stick([RIGHT - 0.11, 1.83, -4.33], [RIGHT - 0.12, 1.715, -4.28], 0.003, 0.003, 4), C.twine),
  ]));
  for (const [dx, z] of [[-0.01, -4.375], [0.01, -4.28]]) {
    set.add('cloth', merge([
      paint(ball(0.024, 0.045, 0.034, 0, 0, 0, 8, 6).translate(RIGHT - 0.13 + dx, 1.67, z), C.red),
      paint(ball(0.016, 0.02, 0.016, 0, 0, 0, 7, 5).translate(RIGHT - 0.13 + dx - 0.004, 1.696, z + (z > -4.33 ? 0.028 : -0.028)), C.red),
      paint(ball(0.026, 0.012, 0.036, RIGHT - 0.13 + dx, 1.708, z, 8, 5), C.cream),
    ]));
  }
  // 靴子托盘和一双靴子
  set.add('metal', box(0.3, 0.028, 0.5, RIGHT - 0.19, 0.014, -4.74), C.iron);
  for (const z of [-4.86, -4.62]) {
    set.add('wood', merge([paint(cyl(0.05, 0.058, 0.22, 0, 0, 0, 12).scale(0.85, 1, 1).translate(RIGHT - 0.19, 0.138, z), '#5a3a24'), paint(ball(0.075, 0.045, 0.056, RIGHT - 0.245, 0.073, z, 10, 7), '#5a3a24')]));
    set.add('cloth', new THREE.TorusGeometry(0.047, 0.014, 5, 12).rotateX(HALF).scale(0.85, 1, 1).translate(RIGHT - 0.19, 0.248, z), C.cream);
  }
}

// 围巾：对折搭在钉子上，两条长短不一样的尾巴垂下来，底下带着穗子。以钉子为原点，点了以后整条围巾摆一摆。
function scarf(kit) {
  const stripe = new THREE.Color(C.red);
  const light = new THREE.Color(C.cream);
  const parts = [];
  for (const [x, z, length] of [[0, 0.034, 0.62], [-0.016, -0.034, 0.5]]) {
    parts.push(paint(rbox(0.024, length, 0.112, 0.011, x, -length / 2 - 0.02, z), (px, py) => (Math.floor(-py / 0.085) % 3 === 1 ? light : stripe)));
    for (const dz of [-0.036, -0.012, 0.012, 0.036]) parts.push(paint(stick([x, -length - 0.02, z + dz], [x + 0.004, -length - 0.052, z + dz], 0.004, 0.003, 4), light));
  }
  parts.push(paint(ball(0.022, 0.03, 0.088, -0.004, -0.004, 0, 8, 6), stripe));
  const mesh = kit.mesh('cloth', parts);
  mesh.position.set(...SCARF);
  return mesh;
}

// ---------- 雪橇 ----------
// 一副木雪橇靠在右墙上，橇面朝着屋里，横杆上拴着三只铜铃铛。
// 整副雪橇是一个网格，原点在它落地的地方，点了以后往屋里滑出去一截，再溜回墙边。
function sled(kit) {
  const parts = [];
  const add = (geometry, color) => parts.push(paint(geometry, color));
  for (const side of [-1, 1]) {
    add(stick([0, 0.025, side * 0.2], [0, 0.8, side * 0.2], 0.016, 0.016, 8), C.pine);
    add(stick([0, 0.8, side * 0.2], [-0.07, 0.885, side * 0.2], 0.016, 0.013, 8), C.pine);
    add(ball(0.018, 0.018, 0.018, -0.07, 0.885, side * 0.2, 8, 6), C.pine);
  }
  for (const y of [0.15, 0.29, 0.43, 0.57, 0.71]) add(box(0.014, 0.072, 0.44, 0, y, 0), C.pale);
  add(stick([0, 0.84, -0.2], [0, 0.84, 0.2], 0.013, 0.013, 7), C.pine);
  // 坐垫：一块红色的厚垫子，卡在下面三块橇板前面
  add(rbox(0.064, 0.3, 0.38, 0.024, -0.042, 0.31, 0), C.red);
  for (const z of [-0.13, 0, 0.13]) {
    add(stick([0, 0.84, z], [-0.024, 0.778, z], 0.003, 0.003, 4), C.twine);
    add(ball(0.026, 0.028, 0.026, -0.024, 0.75, z, 10, 7), C.brass);
    add(ball(0.008, 0.01, 0.008, -0.024, 0.724, z, 6, 4), '#b9864a');
  }
  const mesh = kit.mesh('wood', parts);
  mesh.position.set(...SLED);
  mesh.rotation.z = 0.2;
  return mesh;
}

// ---------- 搁板和上面的小东西 ----------
// 右墙上的一块木搁板，上面从里往外摆着一座小木头房子、一棵小小的瓶刷树、一个雪人和一截蜡烛。
// 小房子的两扇窗是自己发光的。点了它，烟囱里会冒出一缕烟（烟自己是一个点集，见 buildWalls）。
function shelf(set, bulbs) {
  set.add('wood', box(0.2, 0.03, 1.12, RIGHT - 0.1, 2.05, -2.72), C.walnut);
  for (const z of [-3.2, -2.24]) {
    set.add('wood', merge([paint(box(0.016, 0.14, 0.016, RIGHT - 0.012, 1.965, z), C.walnut), paint(box(0.14, 0.016, 0.016, RIGHT - 0.078, 1.902, z), C.walnut)]));
  }
  // 小木头房子：奶白色的墙，雪白的两坡屋顶，一扇门，一扇亮着的窗
  const [hx, hy, hz] = MINIATURE;
  set.add('gloss', box(0.11, 0.1, 0.15, hx, hy + 0.05, hz), '#f1e3c8');
  set.add('pine', merge([
    paint(box(0.084, 0.012, 0.17, 0, 0, 0).rotateZ(0.62).translate(hx - 0.027, hy + 0.1195, hz), C.snow),
    paint(box(0.084, 0.012, 0.17, 0, 0, 0).rotateZ(-0.62).translate(hx + 0.027, hy + 0.1195, hz), C.snow),
  ]));
  set.add('wood', box(0.024, 0.06, 0.024, hx + 0.02, hy + 0.15, hz - 0.052), '#8d5a3a');
  set.add('wood', box(0.005, 0.052, 0.034, hx - 0.0565, hy + 0.027, hz + 0.04), C.walnut);
  // 窗：颜色比 1 大，辉光会把它点亮
  set.add('glow', merge([paint(box(0.005, 0.032, 0.028, hx - 0.0565, hy + 0.06, hz - 0.028), new THREE.Color().setRGB(2.2, 1.5, 0.6)), paint(box(0.005, 0.032, 0.028, hx - 0.0565, hy + 0.06, hz + 0.004), new THREE.Color().setRGB(2.2, 1.5, 0.6))]));
  bulbs.push({ position: [hx - 0.075, hy + 0.06, hz - 0.012], color: [1.7, 1.15, 0.5], size: 0.55, phase: 0.7 });
  // 瓶刷树
  set.add('pine', new THREE.ConeGeometry(0.055, 0.15, 10).translate(hx, hy + 0.1, hz + 0.2), C.leaf);
  set.add('wood', cyl(0.008, 0.008, 0.03, hx, hy + 0.013, hz + 0.2, 6), '#5a371f');
  // 雪人：两个雪白的球，戴一顶黑帽子，一个胡萝卜鼻子朝着屋里
  set.add('gloss', merge([paint(ball(0.04, 0.036, 0.04, 0, 0, 0, 10, 7), C.snow), paint(ball(0.027, 0.025, 0.027, 0, 0.048, 0, 10, 7), C.snow)]).translate(hx, hy + 0.037, hz + 0.37));
  set.add('gloss', new THREE.ConeGeometry(0.005, 0.018, 5).rotateZ(HALF).translate(hx - 0.032, hy + 0.086, hz + 0.37), '#ef8a24');
  set.add('wood', merge([paint(box(0.04, 0.026, 0.04, 0, 0, 0), C.black), paint(box(0.054, 0.005, 0.054, 0, -0.013, 0), C.black)]).translate(hx, hy + 0.112, hz + 0.37));
  // 一截蜡烛，立在铜烛台上
  set.add('metal', cyl(0.03, 0.034, 0.012, hx, hy + 0.006, hz + 0.52, 14), C.brass);
  set.add('gloss', cyl(0.014, 0.015, 0.12, hx, hy + 0.072, hz + 0.52, 12), C.cream);
  bulbs.push({ position: [hx, hy + 0.142, hz + 0.52], color: [2.0, 1.35, 0.5], size: 0.7, phase: 0.2 });
}

// ---------- 玩具箱 ----------
// 右墙脚下的一只木箱。箱身不动，箱盖绕着靠墙那条上边翻开，里面的皮球和积木从箱子里冒出来。
// 箱盖和玩具各自成一个网格，和箱身一起归在右墙那一组里。
function toyChest(set) {
  const [x, , z] = CHEST;
  const straps = [];
  for (const dz of [-0.3, 0.3]) straps.push(paint(box(0.472, 0.4, 0.046, 0, 0, dz), C.iron));
  for (const dx of [-0.19, 0.19]) for (const dz of [-0.43, 0.43]) straps.push(paint(box(0.07, 0.024, 0.07, dx, 0.012, dz), C.iron));
  set.add('wood', merge([paint(rbox(0.46, 0.4, 0.92, 0.02, 0, 0.22, 0), '#7a5230'), ...straps]).translate(x, 0, z));
  // 箱盖这一组的原点在靠墙那条上边上
  const lid = new THREE.Group();
  lid.position.set(x + 0.22, 0.415, z);
  const bands = [];
  for (const dz of [-0.3, 0.3]) bands.push(paint(box(0.486, 0.064, 0.048, -0.24, 0.03, dz), C.iron));
  bands.push(paint(box(0.012, 0.05, 0.05, -0.478, 0.02, 0), C.brass));
  lid.add(set.mesh('wood', [paint(rbox(0.48, 0.06, 0.94, 0.02, -0.24, 0.03, 0), '#865a33'), ...bands]));
  // 玩具先缩成一个小点藏在箱子里
  const toys = new THREE.Group();
  toys.position.set(x - 0.02, 0.26, z);
  const color = new THREE.Color();
  const ball_ = paint(ball(0.082, 0.082, 0.082, 0, 0.1, -0.24, 16, 10), (px, py, pz) => color.set(Math.floor((Math.atan2(pz + 0.24, px) + Math.PI) / (Math.PI / 2)) % 2 ? C.cream : C.blue));
  const blocks = [[C.red, -0.07, 0.045, 0.03], [C.leaf, 0.075, 0.045, 0.08], [C.brass, 0, 0.045, 0.25]].map(([paint_, dx, dy, dz]) => paint(box(0.078, 0.088, 0.078, dx, dy, dz), paint_));
  toys.add(set.mesh('gloss', [ball_, ...blocks]));
  toys.scale.setScalar(0.01);
  return { lid, toys };
}

// ---------- 摇摇马 ----------
// 一匹漆成棕色的木马，立在两片弯弯的摇弧上，红鞍子，奶白色的鬃毛和尾巴。马头朝着屋子中间。
// 整匹马连摇弧是同一个网格。摇的时候它绕着摇弧的圆心转（圆弧在地面上滚，不会打滑），所以外面还套着一层，
// 原点在圆心那里，转动加在这一层上。
function rockingHorse(set) {
  const parts = [];
  const add = (geometry, color) => parts.push(paint(geometry, color));
  const coat = '#b97a45';
  // 两片摇弧：一段朝下弯的圆弧。半径是 0.5，圆心在 y=0.52，所以弧的最低点刚好落在地上。
  for (const side of [-1, 1]) {
    add(new THREE.TorusGeometry(0.5, 0.018, 6, 30, Math.PI - 1.2).rotateZ(Math.PI + 0.6).rotateY(HALF).translate(side * 0.14, 0.52, 0), C.pine);
    for (const dz of [-0.2, 0.2]) add(stick([side * 0.14, 0.07, dz], [side * 0.1, 0.5, dz * 0.85], 0.02, 0.025, 7), C.pine);
  }
  add(ball(0.125, 0.135, 0.31, 0, 0.54, 0, 16, 10), coat);
  add(stick([0, 0.6, 0.22], [0, 0.86, 0.36], 0.078, 0.06, 10), coat);
  add(ball(0.078, 0.08, 0.15, 0, 0, 0, 12, 8).rotateX(0.55).translate(0, 0.9, 0.43), coat);
  add(ball(0.06, 0.055, 0.07, 0, 0.845, 0.54, 10, 7), '#e8c9a0');
  for (const side of [-1, 1]) {
    add(new THREE.ConeGeometry(0.022, 0.06, 6).rotateZ(-side * 0.25).translate(side * 0.046, 1.0, 0.37), coat);
    add(ball(0.012, 0.012, 0.012, side * 0.064, 0.93, 0.47, 7, 5), C.black);
  }
  // 鬃毛贴在脖子的后脖颈上，顺着脖子往前倾（脖子是从身子往前上方长出去的）
  add(rbox(0.03, 0.36, 0.07, 0.014, 0, 0, 0).rotateX(0.48).translate(0, 0.75, 0.2), C.cream);
  add(ball(0.036, 0.055, 0.036, 0, 1.0, 0.415, 8, 6), C.cream);
  add(stick([0, 0.62, -0.28], [0, 0.4, -0.43], 0.036, 0.02, 8), C.cream);
  // 鞍子底下垫着一块绿毯子
  add(box(0.29, 0.014, 0.34, 0, 0.648, 0), C.leaf);
  add(rbox(0.24, 0.05, 0.22, 0.02, 0, 0.678, 0), C.red);
  add(stick([-0.19, 0.84, 0.4], [0.19, 0.84, 0.4], 0.01, 0.01, 6), C.brass);
  add(ball(0.018, 0.018, 0.018, -0.19, 0.84, 0.4, 7, 5), C.brass);
  add(ball(0.018, 0.018, 0.018, 0.19, 0.84, 0.4, 7, 5), C.brass);
  const body = set.mesh('gloss', parts);
  body.position.y = -0.52;
  const swing = new THREE.Group();
  swing.add(body);
  const root = new THREE.Group();
  // 马头朝着屋里：把它转过来，让马身顺着左右方向站
  root.position.set(...HORSE);
  root.rotation.y = -HALF;
  root.add(swing);
  return { root, swing };
}

// ---------- 前墙边的柜子和茶具 ----------
// 一只三抽屉两门的木柜，上面摆着两只杯子、一盘点心和一截蜡烛（茶壶点了会动，自己成一个网格，见下面的 teapot）。
// 柜子上方的墙上还有一块搁板，立着一摞蓝边的盘子和三只铜罐子，摆着一小盆绿萝。
function dresser(set, bulbs) {
  const top = 0.945;
  set.add('wood', merge([
    paint(rbox(1.7, 0.78, 0.5, 0.02, -2.65, 0.5, -0.27), '#6a4426'),
    paint(box(1.76, 0.045, 0.55, -2.65, 0.9225, -0.295), '#7d5230'),
    ...[-3.16, -2.65, -2.14].map((x) => paint(box(0.46, 0.24, 0.018, x, 0.73, -0.529), '#734827')),
    paint(box(0.72, 0.38, 0.018, -3.02, 0.35, -0.529), '#734827'),
    paint(box(0.72, 0.38, 0.018, -2.28, 0.35, -0.529), '#734827'),
    ...[[-0.8, -0.2], [0.8, -0.2], [-0.8, 0.2], [0.8, 0.2]].map(([dx, dz]) => paint(stick([-2.65 + dx, 0.12, -0.27 + dz], [-2.65 + dx * 1.03, 0, -0.27 + dz * 1.15], 0.024, 0.018, 6), C.walnut)),
  ]));
  const knobs = [];
  for (const x of [-3.16, -2.65, -2.14]) for (const dx of [-0.14, 0.14]) knobs.push(paint(ball(0.016, 0.016, 0.012, x + dx, 0.73, -0.545, 8, 6), C.brass));
  for (const x of [-2.7, -2.6]) knobs.push(paint(ball(0.016, 0.016, 0.012, x, 0.38, -0.545, 8, 6), C.brass));
  set.add('metal', merge(knobs));
  // 两只带把的杯子，各放在一只小碟子上
  const mugs = [];
  for (const [x, z, color] of [[MUG[0], MUG[2], C.cream], [-2.5, -0.2, C.red]]) {
    mugs.push(paint(cyl(0.06, 0.06, 0.006, x, top + 0.003, z, 18), color === C.red ? C.cream : C.red));
    mugs.push(paint(cyl(0.037, 0.033, 0.078, x, top + 0.045, z, 16), color));
    mugs.push(paint(cyl(0.03, 0.03, 0.004, x, top + 0.08, z, 14), '#5a3420'));
    mugs.push(paint(new THREE.TorusGeometry(0.024, 0.007, 5, 12).translate(x + 0.048, top + 0.05, z), color));
  }
  // 点心：一只高脚盘，上面一个小圆蛋糕，缀着几颗红果子和一小枝冬青
  mugs.push(paint(cyl(0.014, 0.026, 0.085, -2.14, top + 0.0425, -0.27, 10), '#dfe8f0'));
  mugs.push(paint(cyl(0.105, 0.1, 0.008, -2.14, top + 0.089, -0.27, 24), '#dfe8f0'));
  mugs.push(paint(cyl(0.07, 0.07, 0.062, -2.14, top + 0.124, -0.27, 20), '#f6efe0'));
  for (const [dx, dz] of [[-0.03, 0.025], [0.028, 0.022], [0.0, -0.038], [0.04, -0.02]]) mugs.push(paint(ball(0.012, 0.012, 0.012, -2.14 + dx, top + 0.158, -0.27 + dz, 7, 5), C.red));
  mugs.push(paint(ball(0.02, 0.004, 0.012, -2.18, top + 0.158, -0.25, 6, 4), C.leaf));
  set.add('gloss', merge(mugs));
  // 蜡烛
  set.add('metal', cyl(0.034, 0.04, 0.012, -3.36, top + 0.006, -0.17, 14), C.brass);
  set.add('gloss', cyl(0.015, 0.016, 0.16, -3.36, top + 0.092, -0.17, 12), C.cream);
  bulbs.push({ position: [-3.36, top + 0.182, -0.17], color: [2.0, 1.35, 0.5], size: 0.75, phase: 0.5 });

  // 墙上的搁板和上面的小东西
  set.add('wood', merge([paint(box(1.5, 0.03, 0.2, -2.65, 1.9, -0.1), C.walnut), paint(box(0.016, 0.14, 0.016, -3.3, 1.815, -0.012), C.walnut), paint(box(0.016, 0.14, 0.016, -2.0, 1.815, -0.012), C.walnut), paint(box(0.14, 0.016, 0.016, -3.238, 1.752, -0.012), C.walnut), paint(box(0.14, 0.016, 0.016, -2.062, 1.752, -0.012), C.walnut)]));
  const plates = [];
  for (let i = 0; i < 4; i++) {
    plates.push(paint(cyl(0.095, 0.095, 0.01, 0, 0, 0, 22).rotateX(HALF).translate(-3.24 + i * 0.1, 2.012, -0.1 - i * 0.016), (px, py) => (Math.hypot(px, py) > 0.076 ? C.blue : C.cream)));
  }
  set.add('gloss', merge(plates));
  set.add('metal', merge([paint(stick([-3.3, 1.925, -0.05], [-2.86, 1.925, -0.05], 0.005, 0.005, 5), C.brass), paint(stick([-3.3, 2.02, -0.062], [-2.86, 2.02, -0.062], 0.005, 0.005, 5), C.brass)]));
  const jars = [];
  for (const [x, height] of [[-2.6, 0.15], [-2.45, 0.11], [-2.3, 0.13]]) {
    jars.push(paint(cyl(0.045, 0.045, height, x, 1.915 + height / 2, -0.1, 16), C.copper));
    jars.push(paint(cyl(0.048, 0.048, 0.012, x, 1.915 + height + 0.006, -0.1, 16), '#d98a3a'));
    jars.push(paint(ball(0.012, 0.01, 0.012, x, 1.915 + height + 0.022, -0.1, 8, 6), C.brass));
  }
  set.add('metal', merge(jars));
  set.add('gloss', cyl(0.042, 0.034, 0.075, -2.08, 1.9525, -0.1, 12), '#b5542c');
  const leaves = [];
  for (const [dx, dy, dz] of [[0, 0.07, 0], [-0.035, 0.05, 0.02], [0.034, 0.055, -0.012], [0.012, 0.045, 0.035], [-0.02, 0.095, -0.02], [0.045, 0.02, 0.025]]) leaves.push(paint(ball(0.026, 0.009, 0.018, 0, 0, 0, 7, 4).rotateZ(dy * 9).rotateY(dx * 30).translate(-2.08 + dx, 1.99 + dy, -0.1 + dz), C.leaf));
  set.add('pine', merge(leaves));
}

// 茶壶：奶白色的壶身，一道蓝边，铜的壶盖顶。以壶底为原点。点了以后它提起来，歪着身子往一只杯子里倒茶。
function teapot(kit) {
  const blue = new THREE.Color(C.blue);
  const cream = new THREE.Color(C.cream);
  const profile = [[0.03, 0], [0.078, 0.012], [0.092, 0.052], [0.078, 0.1], [0.046, 0.12], [0.04, 0.126]].map(([radius, height]) => new THREE.Vector2(radius, height));
  const parts = [
    paint(new THREE.LatheGeometry(profile, 22), (px, py) => (py > 0.036 && py < 0.062 ? blue : cream)),
    paint(cyl(0.042, 0.047, 0.014, 0, 0.132, 0, 18), cream),
    paint(ball(0.014, 0.012, 0.014, 0, 0.146, 0, 8, 6), C.brass),
    paint(stick([0, 0.045, 0.08], [0, 0.115, 0.17], 0.02, 0.009, 8), cream),
    paint(new THREE.TorusGeometry(0.042, 0.009, 6, 14, 1.9).rotateZ(-0.95).rotateY(HALF).translate(0, 0.072, -0.074), cream),
  ];
  const body = kit.mesh('gloss', parts);
  const root = new THREE.Group();
  root.position.set(...TEAPOT);
  // 壶嘴朝着放杯子的那一边
  root.rotation.y = HALF;
  root.add(body);
  return { root, body };
}

// ---------- 雪鞋 ----------
// 一副木框雪鞋挂在扶手椅身后的墙上。两只鞋交叉着，用一根皮绳拴在墙上的木钉上。
// 整副鞋是一个网格，以木钉为原点，点了以后左右摆一摆，抖下一点雪。
function snowshoes(kit) {
  const parts = [];
  const add = (geometry, color, matrix) => parts.push(paint(geometry, color).applyMatrix4(matrix));
  for (const [side, tilt, dz] of [[-1, 0.3, 0.014], [1, -0.3, -0.014]]) {
    const matrix = new THREE.Matrix4().makeRotationZ(tilt).setPosition(side * 0.082, -0.33, dz);
    add(new THREE.TorusGeometry(0.17, 0.011, 5, 30).scale(0.62, 1.25, 1), C.pale, matrix);
    for (const x of [-0.062, 0, 0.062]) add(stick([x, -0.172, 0], [x, 0.172, 0], 0.0035, 0.0035, 4), '#e6dcc8', matrix);
    for (const [y, reach] of [[-0.13, 0.08], [-0.045, 0.1], [0.045, 0.1], [0.13, 0.08]]) add(stick([-reach, y, 0], [reach, y, 0], 0.0035, 0.0035, 4), '#e6dcc8', matrix);
    add(rbox(0.076, 0.05, 0.024, 0.01, 0, -0.03, 0.014), '#b8703c', matrix);
    // 两根粗一点的横木，把鞋框分成三段
    for (const y of [-0.088, 0.088]) add(stick([-0.098, y, 0], [0.098, y, 0], 0.008, 0.008, 5), C.pale, matrix);
  }
  for (const side of [-1, 1]) add(stick([0, 0, 0], [side * 0.05, -0.1, 0], 0.004, 0.004, 4), C.leather, new THREE.Matrix4());
  const mesh = kit.mesh('wood', parts);
  mesh.position.set(...SNOWSHOES);
  return mesh;
}

// ---------- 长凳和拼布毯 ----------
// 前墙边一张窄长的木凳，左半边放着一只绿坐垫，右半边叠着一块方块拼的毯子。
// 毯子最上面一层点了会掀起来，自己成一个网格，绕着靠墙那条边立起来（见 buildWalls）。
// 一层毯子：底下一块布，上面一格一格贴着不同颜色的小方布（横着五格、竖着四格，交错着配色）。
// 拼布的花样是用一块块小方布拼出来的，不是涂在几个顶点上的颜色：一块布只有几个顶点，颜色会慢慢过渡开，看不出格子。
function quiltLayer(base) {
  const parts = [paint(rbox(0.5, 0.035, 0.34, 0.012, 0, 0.0175, 0), base)];
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 4; j++) parts.push(paint(box(0.097, 0.005, 0.082, -0.2 + i * 0.1, 0.0365, -0.1275 + j * 0.085), PATCHES[(i * 2 + j) % PATCHES.length]));
  }
  return parts;
}
function bench(set) {
  const [x, , z] = BENCH;
  set.add('wood', merge([
    paint(rbox(1.5, 0.07, 0.42, 0.02, x, 0.43, z), C.walnut),
    ...[[-0.66, -0.13], [0.66, -0.13], [-0.66, 0.13], [0.66, 0.13]].map(([dx, dz]) => paint(stick([x + dx, 0.4, z + dz], [x + dx * 1.04, 0, z + dz * 1.4], 0.022, 0.018, 6), C.walnut)),
    paint(stick([x - 0.68, 0.17, z], [x + 0.68, 0.17, z], 0.014, 0.014, 6), C.walnut),
  ]));
  set.add('cloth', rbox(0.68, 0.06, 0.38, 0.025, x - 0.37, 0.495, z), '#2f6b4a');
  // 叠着的头两层是不动的
  const layers = [];
  for (const [height, base] of [[0.465, PATCHES[1]], [0.5, PATCHES[4]]]) layers.push(merge(quiltLayer(base)).translate(x + 0.4, height, z));
  set.add('cloth', merge(layers));
  // 最上面那一层：原点在靠墙那条边上
  const pivot = new THREE.Group();
  pivot.position.set(x + 0.4, 0.535, z - 0.17);
  const top = set.mesh('cloth', merge(quiltLayer(PATCHES[2])).translate(0, 0, 0.17));
  pivot.add(top);
  return pivot;
}

// ---------- 书架 ----------
// 前墙右边一个四层的书架，格子里塞满了书。有一本书点了会自己抽出来一点又插回去，它自己成一个网格（见 buildWalls）。
const LOOSE_BOOK = [1.92, 0.4525, -0.2];
function bookcase(set) {
  const [x, , z] = BOOKCASE;
  set.add('wood', merge([
    paint(box(0.03, 1.8, 0.34, x - 0.535, 0.9, z), C.walnut),
    paint(box(0.03, 1.8, 0.34, x + 0.535, 0.9, z), C.walnut),
    paint(box(1.1, 0.03, 0.36, x, 1.815, z - 0.01), C.walnut),
    paint(box(1.04, 1.77, 0.012, x, 0.9, -0.026), '#3e2414'),
    ...[0.06, 0.44, 0.82, 1.2].map((y) => paint(box(1.04, 0.025, 0.32, x, y, z), C.walnut)),
  ]));
  const random = createRandom(17);
  const books = [];
  for (const base of [0.0725, 0.4525, 0.8325, 1.2125]) {
    let cursor = x - 0.51;
    const limit = base > 1.2 ? x - 0.1 : x + 0.5;
    while (cursor < limit) {
      const width = 0.028 + random() * 0.03;
      // 第二层里给那本会动的书留一个位置
      if (base === 0.4525 && cursor < LOOSE_BOOK[0] && cursor + width > LOOSE_BOOK[0] - 0.03) {
        cursor = LOOSE_BOOK[0] + 0.03;
        continue;
      }
      const height = 0.17 + random() * 0.1;
      const color = BOOK_COLORS[Math.floor(random() * BOOK_COLORS.length)];
      books.push(paint(box(width - 0.003, height, 0.2, cursor + width / 2, base + height / 2, z), color));
      books.push(paint(box(width - 0.003, 0.014, 0.204, cursor + width / 2, base + height - 0.05, z), color === '#f1e7d6' ? '#c8203c' : '#f1e7d6'));
      cursor += width;
    }
  }
  set.add('cloth', merge(books));
  // 最上面一层没有放满书：还摆着一小盆绿萝和一只木头做的小星星
  set.add('gloss', cyl(0.05, 0.04, 0.085, x + 0.3, 1.8725, z, 12), '#b5542c');
  set.add('pine', merge([[0, 0.1, 0], [-0.05, 0.07, 0.02], [0.05, 0.075, -0.015], [0.02, 0.06, 0.05], [-0.03, 0.14, -0.03]].map(([dx, dy, dz]) => paint(ball(0.034, 0.012, 0.024, 0, 0, 0, 7, 4).rotateZ(dy * 9).rotateY(dx * 40).translate(x + 0.3 + dx, 1.915 + dy, z + dz), C.leaf))));
  const star = new THREE.Shape();
  for (let k = 0; k < 10; k++) {
    const radius = k % 2 ? 0.03 : 0.07;
    const angle = Math.PI / 2 + (k * Math.PI) / 5;
    if (k === 0) star.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    else star.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  star.closePath();
  set.add('wood', new THREE.ExtrudeGeometry(star, { depth: 0.02, bevelEnabled: false }).translate(x + 0.1, 1.88, z + 0.02), C.pale);
  // 那本会动的书
  const loose = set.mesh('cloth', [paint(box(0.04, 0.24, 0.2, 0, 0, 0), (px, py) => (py > 0.115 ? C.cream : C.red)), paint(box(0.042, 0.02, 0.204, 0, 0.08, 0), C.cream)]);
  loose.position.set(LOOSE_BOOK[0], LOOSE_BOOK[1] + 0.12, LOOSE_BOOK[2]);
  return loose;
}

// ---------- 前墙上的一只花环 ----------
// 一圈松枝，缀着红果子和一个红蝴蝶结，挂在长凳上方的墙上。做法和壁炉架上那只一样。
function wreath(set) {
  const [x, y, z] = [BENCH[0], 2.3, -0.07];
  const parts = [paint(new THREE.TorusGeometry(0.22, 0.056, 8, 28), C.leaf)];
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2;
    parts.push(paint(ball(0.045, 0.02, 0.034, Math.cos(angle) * 0.22, Math.sin(angle) * 0.22, 0.04 + (i % 2) * 0.016, 7, 4).rotateZ(angle + 0.6), i % 2 ? C.leaf : '#2f7a48'));
  }
  for (const [dx, dy] of [[-0.16, 0.14], [0.02, 0.24], [0.19, 0.05], [-0.12, -0.18], [0.15, -0.16]]) parts.push(paint(ball(0.03, 0.03, 0.03, dx, dy, 0.055, 8, 6), C.red));
  for (const side of [-1, 1]) parts.push(paint(ball(0.075, 0.042, 0.026).rotateZ(side * 0.55).translate(side * 0.068, -0.27, 0.045), C.red));
  parts.push(paint(ball(0.03, 0.026, 0.026, 0, -0.262, 0.055, 8, 5), '#9a1628'));
  set.add('pine', merge(put(parts, pose(x, y, z))));
}

// ---------- 墙顶上的松枝 ----------
// 一条松枝挂在墙顶的横梁下面，和彩灯串一上一下：一根波浪形的藤条，上面一簇簇松针、几颗松果和红果子。
// 做法和壁炉架前沿那条一样，只是换成沿着墙走。axis、at 的意思和 stringLights 里的一样。
function garland(set, axis, at, from, to, seed) {
  const random = createRandom(seed);
  const height = 3.07;
  const onWall = (along, dy, out) => (axis === 'z' ? [at - out, height + dy, along] : [along, height + dy, at - out]);
  const wave = (t) => Math.sin(t * 31.4) * 0.035;
  const path = Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    return new THREE.Vector3(...onWall(from + (to - from) * t, wave(t), 0.11));
  });
  set.add('pine', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 72, 0.022, 5), C.leaf);
  const tufts = [];
  const count = Math.round((to - from) * 9);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const along = from + (to - from) * t;
    const dy = wave(t);
    tufts.push(paint(ball(0.056, 0.014, 0.02, 0, 0, 0, 6, 4), i % 3 ? C.leaf : '#2f7a48').applyMatrix4(pose(...onWall(along, dy + (i % 2 ? 0.014 : -0.032), 0.115 + (random() - 0.5) * 0.04), random() * 3, (random() - 0.5) * 1.2, (random() - 0.5) * 0.8)));
    // 每隔几簇垂下来一颗松果
    if (i % 6 === 2) tufts.push(paint(new THREE.ConeGeometry(0.024, 0.056, 6), '#7a4a26').applyMatrix4(pose(...onWall(along, dy - 0.052, 0.125), 0, Math.PI, 0)));
    if (i % 5 === 1) tufts.push(paint(ball(0.015, 0.015, 0.015, 0, 0, 0, 7, 5), C.red).applyMatrix4(pose(...onWall(along + 0.03, dy - 0.026, 0.145))));
  }
  set.add('pine', merge(tufts));
}

// ---------- 墙上的烛台 ----------
// 铜托架从墙上伸出来，托着一只铜碟，碟子上立着一截蜡烛。火苗画成一个发光的小点（记进这面墙的灯泡里）。
// 两面新墙离炉火和落地灯都远，靠这几支蜡烛，墙上的东西才看得清。
function sconce(set, bulbs, axis, at, along, y) {
  const foot = axis === 'z' ? [at - 0.012, y, along] : [along, y, at - 0.012];
  const dish = axis === 'z' ? [at - 0.17, y + 0.035, along] : [along, y + 0.035, at - 0.17];
  set.add('metal', merge([
    paint(box(axis === 'z' ? 0.024 : 0.05, 0.1, axis === 'z' ? 0.05 : 0.024, ...foot), C.brass),
    paint(stick(foot, dish, 0.009, 0.008, 6), C.brass),
    paint(cyl(0.046, 0.036, 0.012, ...dish, 14), C.brass),
  ]));
  set.add('gloss', cyl(0.016, 0.017, 0.13, dish[0], dish[1] + 0.07, dish[2], 12), C.cream);
  bulbs.push({ position: [dish[0], dish[1] + 0.15, dish[2]], color: [1.7, 1.15, 0.45], size: 0.6, phase: along });
}

// ---------- 墙上的画 ----------
// 画在画布上的一幅冬夜小画：深蓝的天、一轮月亮、层层远山、几棵松树，山脚下有一座亮着窗的小木屋。
// 装在胡桃木的画框里，挂在新补的墙上。画自己带一点点亮，屋里暗的时候也看得出画的是什么。
function landscapeTexture(width, height, seed) {
  const sheet = document.createElement('canvas');
  sheet.width = width;
  sheet.height = height;
  const ctx = sheet.getContext('2d');
  const random = createRandom(seed);
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#16233f');
  sky.addColorStop(0.7, '#3d5480');
  sky.addColorStop(1, '#6f86ad');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  // 星星
  ctx.fillStyle = 'rgba(255, 246, 220, 0.85)';
  for (let i = 0; i < 46; i++) {
    const size = random() < 0.2 ? 2 : 1;
    ctx.fillRect(random() * width, random() * height * 0.5, size, size);
  }
  // 月亮和它周围淡淡的一圈光
  const moonX = width * (0.2 + random() * 0.6);
  const moonY = height * (0.14 + random() * 0.08);
  const halo = ctx.createRadialGradient(moonX, moonY, 4, moonX, moonY, height * 0.3);
  halo.addColorStop(0, 'rgba(255, 244, 214, 0.5)');
  halo.addColorStop(1, 'rgba(255, 244, 214, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#fff4d6';
  ctx.beginPath();
  ctx.arc(moonX, moonY, height * 0.07, 0, Math.PI * 2);
  ctx.fill();
  // 三层远山，一层比一层浅、一层比一层近
  const hills = [['#4c6190', 0.5, 0.1], ['#7389b0', 0.58, 0.07], ['#a9b9d3', 0.66, 0.05]];
  for (const [color, base, bump] of hills) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += width / 40) ctx.lineTo(x, height * (base - Math.abs(Math.sin(x / width * 9 + base * 20)) * bump * 2));
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();
  }
  // 雪地
  ctx.fillStyle = '#eef2fa';
  ctx.beginPath();
  ctx.moveTo(0, height * 0.78);
  ctx.quadraticCurveTo(width * 0.5, height * 0.72, width, height * 0.8);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();
  // 松树：近的大、远的小
  const pine = (x, ground, tall) => {
    ctx.fillStyle = '#1d4a34';
    for (let layer = 0; layer < 3; layer++) {
      const top = ground - tall * (1 - layer * 0.24);
      const half = tall * (0.2 + layer * 0.1);
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x - half, top + tall * 0.42);
      ctx.lineTo(x + half, top + tall * 0.42);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#4a2f1f';
    ctx.fillRect(x - tall * 0.03, ground - tall * 0.08, tall * 0.06, tall * 0.1);
  };
  for (const [x, ground, tall] of [[0.08, 0.8, 0.3], [0.2, 0.78, 0.22], [0.84, 0.8, 0.34], [0.72, 0.78, 0.2], [0.94, 0.82, 0.22]]) pine(width * x, height * ground, height * tall);
  // 山脚下的小木屋：深色的墙、雪白的屋顶、两扇暖黄的窗
  const hx = width * (0.38 + random() * 0.2);
  const hy = height * 0.84;
  const house = height * 0.2;
  ctx.fillStyle = '#6b452a';
  ctx.fillRect(hx - house * 0.5, hy - house * 0.5, house, house * 0.55);
  ctx.fillStyle = '#f4f7ff';
  ctx.beginPath();
  ctx.moveTo(hx - house * 0.66, hy - house * 0.48);
  ctx.lineTo(hx, hy - house * 1.02);
  ctx.lineTo(hx + house * 0.66, hy - house * 0.48);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.fillRect(hx - house * 0.32, hy - house * 0.34, house * 0.2, house * 0.22);
  ctx.fillRect(hx + house * 0.12, hy - house * 0.34, house * 0.2, house * 0.22);
  // 天上飘着的雪
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  for (let i = 0; i < 70; i++) {
    ctx.beginPath();
    ctx.arc(random() * width, random() * height, 0.8 + random() * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(sheet);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
// 把画装进框里挂到墙上。along 是画沿着墙的位置，y 是高度，wide、tall 是画连框一起的宽和高。
function painting(axis, at, along, y, wide, tall, seed) {
  const frame = [];
  const bar = 0.035;
  const [cx, cy, cz] = axis === 'z' ? [at - 0.03, y, along] : [along, y, at - 0.03];
  // 画框的四条边（按墙的方向，横边和竖边互换）
  if (axis === 'z') {
    frame.push(paint(box(0.04, tall, bar, cx, cy, cz - wide / 2 + bar / 2), C.walnut), paint(box(0.04, tall, bar, cx, cy, cz + wide / 2 - bar / 2), C.walnut));
    frame.push(paint(box(0.04, bar, wide, cx, cy - tall / 2 + bar / 2, cz), C.walnut), paint(box(0.04, bar, wide, cx, cy + tall / 2 - bar / 2, cz), C.walnut));
  } else {
    frame.push(paint(box(bar, tall, 0.04, cx - wide / 2 + bar / 2, cy, cz), C.walnut), paint(box(bar, tall, 0.04, cx + wide / 2 - bar / 2, cy, cz), C.walnut));
    frame.push(paint(box(wide, bar, 0.04, cx, cy - tall / 2 + bar / 2, cz), C.walnut), paint(box(wide, bar, 0.04, cx, cy + tall / 2 - bar / 2, cz), C.walnut));
  }
  const texture = landscapeTexture(Math.round(wide * 640), Math.round(tall * 640), seed);
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(wide - bar * 1.4, tall - bar * 1.4), new THREE.MeshStandardMaterial({ map: texture, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.22, roughness: 0.85, envMapIntensity: 0.2 }));
  picture.position.set(axis === 'z' ? at - 0.016 : cx, cy, axis === 'z' ? cz : at - 0.016);
  // 画面要朝着屋里：右墙上的画朝着左，前墙上的画朝着屋子里面
  picture.rotation.y = axis === 'z' ? -HALF : Math.PI;
  return { frame, picture };
}

// ---------- 滑雪板和雪杖 ----------
// 一副滑雪板和两根雪杖，靠在右墙上、搁板的下面。板头翘起来，板身上一道红一道白，上面装着黑色的固定器。
function skis(set) {
  for (const [z, lean] of [[-2.68, 0.17], [-2.6, 0.11]]) {
    const parts = [
      paint(box(0.02, 1.26, 0.056, 0, 0.65, 0), C.cream),
      paint(box(0.022, 1.26, 0.014, 0, 0.65, 0), C.red),
      paint(box(0.018, 0.17, 0.05, 0, 0, 0).rotateZ(-0.7).translate(-0.052, 1.33, 0), C.cream),
      paint(box(0.016, 0.05, 0.062, -0.017, 0.52, 0), C.black),
      paint(box(0.016, 0.05, 0.062, -0.017, 0.92, 0), C.black),
    ];
    // 下头立在地上，上头斜靠着墙
    set.add('gloss', merge(put(parts, pose(RIGHT - 0.2, 0, z, 0, 0, lean))));
  }
  for (const z of [-2.46, -2.41]) {
    set.add('metal', merge([paint(stick([RIGHT - 0.2, 0, z], [RIGHT - 0.04, 1.24, z], 0.007, 0.006, 6), '#c9ced6'), paint(new THREE.TorusGeometry(0.03, 0.005, 4, 12).rotateX(HALF).translate(RIGHT - 0.178, 0.16, z), '#c9ced6'), paint(cyl(0.011, 0.011, 0.1, RIGHT - 0.052, 1.19, z, 6), C.leather)]));
  }
}

export function buildWalls(kit, room) {
  const right = kit.scope('right');
  const front = kit.scope('front');
  const bulbs = room.hanging;
  // 两面新墙上的灯串和墙顶的松枝
  stringLights(right, bulbs.right, 'z', RIGHT, -5.45, -0.55, 4, 1);
  stringLights(front, bulbs.front, 'x', FRONT, -3.2, 3.2, 5, 2);
  garland(right, 'z', RIGHT, -5.5, -0.5, 41);
  garland(front, 'x', FRONT, -3.3, 3.3, 42);
  // 墙上的烛台：右墙靠门的一头一只，前墙上的花环两边各一只
  sconce(right, bulbs.right, 'z', RIGHT, -4.1, 2.06);
  sconce(front, bulbs.front, 'x', FRONT, -0.1, 2.3);
  sconce(front, bulbs.front, 'x', FRONT, 1.02, 2.3);
  pegRail(right);
  shelf(right, bulbs.right);
  skis(right);
  wreath(front);
  // 墙上的两幅画：右墙上那幅挂在雪橇上方，前墙上那幅横着的挂在书架上方
  const scenes = [[right, 'z', RIGHT, -3.62, 1.62, 0.78, 0.6, 51], [front, 'x', FRONT, 2.42, 2.36, 0.92, 0.46, 52]];
  const pictures = scenes.map(([set, axis, at, along, y, wide, tall, seed]) => {
    const { frame, picture } = painting(axis, at, along, y, wide, tall, seed);
    set.add('wood', merge(frame));
    return picture;
  });
  // 雪鞋挂的那根木钉
  front.add('wood', merge([paint(stick([FRONT - 0.02, SNOWSHOES[1], SNOWSHOES[2]], [FRONT - 0.1, SNOWSHOES[1] + 0.02, SNOWSHOES[2]], 0.012, 0.01, 8), C.pale), paint(ball(0.017, 0.017, 0.017, FRONT - 0.105, SNOWSHOES[1] + 0.021, SNOWSHOES[2], 8, 6), C.pale)]));
  dresser(front, bulbs.front);

  // 立在墙脚下的家具：不动的零件进各自那一面墙的桶
  const chest = toyChest(kit.scope('right'));
  const horse = rockingHorse(kit.scope('right'));
  const quilt = bench(kit.scope('front'));
  const book = bookcase(kit.scope('front'));

  // 会动的部分
  const scarf_ = scarf(kit);
  const sled_ = sled(kit);
  const pot = teapot(kit);
  const shoes = snowshoes(kit);
  const house = MINIATURE;
  // 烟和雪沫各只有一个点集，几处轮流用：哪一样东西刚被点过，就把它挪到那一样东西跟前。
  // 每多一个点集，每帧就多一次绘制；而这几样东西很少会同时动，就算同时动了，也只给最后点到的那一处画。
  // 它们不归任何一面墙（放在一直在屋里的那一组里），所以哪一处该画的时候，要先看那一面墙是不是正让开着。
  // 一缕烟：小木头房子的烟囱冒的烟，茶壶倒茶时杯口的白汽。
  const wisp = createMist([[0, 0, 0]], { count: 18, rise: 0.25, spread: 0.027, seed: 14 });
  wisp.points.visible = false;
  const wisps = {
    miniature: { at: [house[0] + 0.02, house[1] + 0.19, house[2] - 0.052], color: [0.78, 0.8, 0.86], rise: 0.26, spread: 0.024, side: 'right' },
    teapot: { at: [MUG[0], MUG[1] + 0.09, MUG[2]], color: [0.86, 0.9, 0.98], rise: 0.24, spread: 0.03, side: 'front' },
  };
  // 一片雪沫：围巾上抖下来的、雪鞋上抖下来的，雪橇滑出去时滑板底下的。at 是从哪儿落下来，reach 是撒多开，lift 是往上飘还是往下落。
  const puff = createSparkle([0, 0, 0], 20, { color: [1.0, 1.1, 1.3], reach: [0.1, 0.14], size: [0.7, 0.9], life: 0.9, lift: -0.14 });
  puff.points.visible = false;
  const puffs = {
    scarf: { at: [SCARF[0], 1.26, SCARF[2]], reach: [0.06, 0.1], lift: -0.14, side: 'right', until: 0.9 },
    sled: { at: [SLED[0] - 0.2, 0.05, SLED[2]], reach: [0.1, 0.18], lift: 0.06, side: 'right', until: 1.9 },
    snowshoes: { at: [SNOWSHOES[0], 2.3, -0.12], reach: [0.12, 0.16], lift: -0.2, side: 'front', until: 1.2 },
  };
  const puffIds = Object.keys(puffs);
  // 这一会儿点集摆在哪一样东西跟前（没有东西要用它时是空）
  let puffAt = '';
  let wispAt = '';

  // 烟和雪沫放在一直在屋里的那一组里。靠着右墙的那几样归右墙，靠着前墙的那几样归前墙。
  const meshes = [puff.points, wisp.points];
  const wall = {
    right: [scarf_, sled_, chest.lid, chest.toys, horse.root, pictures[0]],
    front: [shoes, quilt, book, pot.root, pictures[1]],
  };
  // 前墙上的烛光。炉火和落地灯离这面墙远，墙上只靠发光的小蜡烛点看着亮，东西本身还是暗的，
  // 所以在两只烛台中间放一盏很弱的暖色点光，柜子上那截蜡烛旁边再放一盏，当作蜡烛照出来的光。
  // 右墙正对着壁炉，炉火照得到，就不用再加灯了。灯由 house.js 来建，一共两盏，加上落地灯和树灯，屋里一共四盏点光。
  const lamps = [
    { at: [0.46, 2.05, -0.5], power: 1.6, reach: 6, side: 'front' },
    { at: [-3.28, 1.2, -0.42], power: 0.9, reach: 4, side: 'front' },
  ];

  // 玩具箱的开合。别的几样点了只是动一下，不用记状态。
  const state = { open: false };
  // 箱盖这次从什么角度开始动。动画半路上反向再点一次时，从当前角度接着动，不会跳。
  let lidFrom = 0;

  function reset() {
    state.open = false;
    chest.lid.rotation.z = 0;
    chest.toys.scale.setScalar(0.01);
    chest.toys.position.y = 0.26;
    horse.swing.rotation.x = 0;
    quilt.rotation.x = 0;
    book.position.set(LOOSE_BOOK[0], LOOSE_BOOK[1] + 0.12, LOOSE_BOOK[2]);
    book.rotation.x = 0;
    pot.root.position.set(...TEAPOT);
    pot.body.rotation.x = 0;
    scarf_.rotation.set(0, 0, 0);
    sled_.position.set(...SLED);
    sled_.rotation.z = 0.2;
    shoes.rotation.set(0, 0, 0);
    puff.points.visible = false;
    puffAt = '';
    wisp.points.visible = false;
    wispAt = '';
  }

  // 触发这一带的一个互动点。只负责写下这句话和声音，再记下该记的状态；第一次找到之类的事由 house.js 处理。
  function trigger(id, result) {
    switch (id) {
      case 'scarf':
        result.message = '把挂着的围巾抖了抖，上面没化完的雪沫子落了下来';
        result.sound = 'whoosh';
        break;
      case 'sled':
        result.message = '雪橇顺着地板滑出去一截，铃铛叮叮当当地响，又溜回了墙边';
        result.sound = 'sleigh';
        break;
      case 'miniature':
        result.message = '搁板上那座小木头房子的烟囱冒出了一缕烟，窗里的灯也晃了一下';
        result.sound = 'chime';
        break;
      case 'toychest':
        lidFrom = chest.lid.rotation.z;
        state.open = !state.open;
        result.message = state.open ? '箱盖“啪”地翻开，皮球和积木从玩具箱里冒了出来' : '把玩具一件件放回箱子里，合上了盖子';
        result.sound = 'pop';
        break;
      case 'horse':
        result.message = '摇摇马摇了起来，摇了好一会儿才慢慢停住';
        result.sound = 'chime';
        break;
      case 'teapot':
        result.message = '提起茶壶往杯子里倒了一杯热茶，杯口冒起一股白汽，茶壶又放回了原处';
        result.sound = 'chime';
        break;
      case 'snowshoes':
        result.message = '把墙上的雪鞋摘下来抖了抖，抖落一小片雪，又挂了回去';
        result.sound = 'whoosh';
        break;
      case 'quilt':
        result.message = '掀起长凳上拼布毯的最上面一层看了一眼，又轻轻地放了回去';
        result.sound = 'whoosh';
        break;
      case 'bookcase':
        result.message = '书架里有一本书自己抽出来一截，像是想让你看见它，停了停又插了回去';
        result.sound = 'paper';
        break;
      default:
        return false;
    }
    return true;
  }

  // age 是每个互动点上一次被点以后过了几秒，step 是这一帧走了多久，clock 是炉火用的时间（烟和热气跟着它飘），
  // away 是四面墙此刻是不是正让开着（按墙的名字查）。
  // calm 为真时只留缓慢的动效：抖下来的雪沫省掉，东西自己的动作放慢、放小。
  function update({ age, clock, step, calm, away }) {
    // 围巾：像被抖了一下，左右来回摆，越摆越小
    const s = age.scarf;
    scarf_.rotation.x = 0.34 * dying(s, 8.5);
    scarf_.rotation.z = 0.12 * dying(s, 6.1, 0.5);

    // 雪橇：先滑出去，停一小会儿，再溜回来
    const d = age.sled;
    const slide = easeInOut(d / 0.55) * (1 - easeInOut((d - 1.15) / 0.6));
    sled_.position.x = SLED[0] - 0.46 * slide;
    sled_.rotation.z = 0.2 - 0.1 * slide;

    // 玩具箱：开的时候箱盖向后翻开，玩具冒出来，弹得高一点再落回箱口；关的时候顺序倒过来
    const c = age.toychest;
    if (state.open) {
      chest.lid.rotation.z = lidFrom + (-1.45 - lidFrom) * easeOut(c / 0.6);
      const pop = c / 0.9;
      chest.toys.scale.setScalar(Math.max(0.01, pop < 0.6 ? 1.25 * easeOut(pop / 0.6) : 1.25 - 0.25 * ease((pop - 0.6) / 0.4)));
      chest.toys.position.y = 0.26 + 0.2 * easeOut(pop);
    } else {
      chest.lid.rotation.z = lidFrom * (1 - ease(c / 0.5));
      chest.toys.scale.setScalar(Math.max(0.01, 1 - ease(c / 0.45)));
      chest.toys.position.y = 0.26 + 0.2 * (1 - ease(c / 0.45));
    }

    // 摇摇马：前后摇，越摇越小，慢慢停下。减少动效时只轻轻晃几下
    const h = age.horse;
    const settle = h < 6.5 ? 1 - ease((h - 3.2) / 3.3) : 0;
    horse.swing.rotation.x = (calm ? 0.05 * Math.sin(h * 1.7) : 0.16 * Math.sin(h * 3.4)) * Math.min(1, h / 0.5) * settle;

    // 茶壶：提起来，挪到杯子上面，歪着身子倒茶，杯口冒白汽，最后放回原处
    const t = age.teapot;
    const lift = Math.sin(Math.PI * Math.min(1, t / 2.6));
    const pour = Math.sin(Math.PI * clamp01((t - 0.45) / 1.7));
    pot.root.position.set(TEAPOT[0] + 0.2 * lift, TEAPOT[1] + 0.1 * lift, TEAPOT[2] - 0.06 * lift);
    pot.body.rotation.x = 1.05 * pour;

    // 雪鞋：挂着摆一摆
    const w = age.snowshoes;
    shoes.rotation.x = 0.26 * dying(w, 5.2);
    shoes.rotation.z = 0.1 * dying(w, 4.1, 0.7);

    // 拼布毯：最上面一层绕着靠墙那条边立起来，露出下面一层的花色，停一停，再倒回去。
    // 长凳紧挨着墙，这一层只能立起来，没法整个摊开。
    quilt.rotation.x = -1.5 * easeInOut(Math.sin(Math.PI * Math.min(1, age.quilt / 2.8)));

    // 书架里那本书：抽出来一点，歪着头停一停，再插回去
    const b = age.bookcase;
    const out = Math.sin(Math.PI * Math.min(1, b / 1.8));
    book.position.z = LOOSE_BOOK[2] + 0.15 * easeInOut(out);
    book.rotation.x = -0.28 * easeInOut(out);

    // 雪沫：三处里最后点到的那一处。雪橇是动的，它底下那片雪沫跟着雪橇走；那一面墙正让开着的时候不画。
    let puffNow = '';
    if (!calm) {
      let youngest = 99;
      for (const id of puffIds) {
        if (age[id] < puffs[id].until && age[id] < youngest && !away[puffs[id].side].away) {
          youngest = age[id];
          puffNow = id;
        }
      }
    }
    puff.points.visible = puffNow !== '';
    if (puff.points.visible) {
      if (puffNow !== puffAt) {
        puffAt = puffNow;
        puff.points.position.set(...puffs[puffNow].at);
        puff.uniforms.uReach.value.set(...puffs[puffNow].reach);
        puff.uniforms.uLift.value = puffs[puffNow].lift;
      }
      // 雪橇滑出去又溜回来，雪沫断断续续地冒
      puff.uniforms.uAge.value = puffNow === 'sled' ? age.sled % 0.6 : age[puffNow];
      if (puffNow === 'sled') puff.points.position.x = sled_.position.x - 0.2;
    }

    // 烟：小木头房子的烟囱冒一阵烟，慢慢散掉；茶壶倒茶的时候杯口冒白汽。两处同时有烟时画浓的那一处。
    const smoke_ = age.miniature < 5 && !away.right.away ? Math.sin(Math.min(1, age.miniature / 5) * Math.PI) : 0;
    const steam_ = pour > 0.25 && !away.front.away ? pour : 0;
    const wispNow = smoke_ >= steam_ ? 'miniature' : 'teapot';
    wisp.points.visible = Math.max(smoke_, steam_) > 0;
    if (wisp.points.visible) {
      if (wispNow !== wispAt) {
        wispAt = wispNow;
        const one = wisps[wispNow];
        wisp.points.position.set(...one.at);
        wisp.uniforms.uColor.value.setRGB(...one.color);
        wisp.uniforms.uRise.value = one.rise;
        wisp.uniforms.uSpread.value = one.spread;
      }
      wisp.uniforms.uTime.value = clock;
      wisp.uniforms.uAmount.value = Math.max(smoke_, steam_);
    }
  }

  reset();
  return { meshes, wall, lamps, state, trigger, update, reset };
}
