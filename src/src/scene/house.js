import * as THREE from 'three';
import { createKit, createGlowPoints } from './houseKit.js';
import { glowTexture, frostTexture, NIGHTS, paintPhoto, paintArtwork, paintSign } from './houseTextures.js';
import { createFlames, createEmbers, createMist, createSparkle, createWindowView, createGlowPatch, setPixelRatio as setEffectPixelRatio } from './houseEffects.js';
import { buildRoom, WINDOW, FIRE, TABLE_TOP, LAMP, LOGS, ROOM } from './houseRoom.js';
import { buildProps, NEON, GIFTS, STOCKINGS, STAR, CAT, COCOA, COOKIES, GLOBE, LETTER, RECORD, SIGN, PHOTOS, ELVES } from './houseProps.js';
import { createExtras, EXTRA_SPOTS } from './houseExtras.js';
import { buildWalls, WALL_SPOTS } from './houseWalls.js';

// 圣诞小屋的整个场景：一间四面墙齐全的原木小屋的里面，炉火、彩灯、窗外是夜色。镜头能绕着它转一整圈。
// 房间和家具在 houseRoom.js，小摆件在 houseProps.js，火苗、热气、窗外的雪这些会动的光和气在 houseEffects.js，
// 拼模型的工具在 houseKit.js，画贴图的办法在 houseTextures.js，后来加的彩蛋在 houseExtras.js，
// 右墙和前墙上的家具和摆设在 houseWalls.js。这个文件把它们装到一起，
// 再对外提供 createHouse() 这一个入口：镜头、灯光、互动点、进度和每帧的更新都在这里。
//
// 镜头转到哪一侧，正对着镜头的那面墙就连同挂在它上面的东西一起藏起来，视线进得去；转走以后再立回来。
// 屋里的东西分成五组：不归任何一面墙的一组，四面墙各一组。每一组里的东西都按原来的办法合并成几个网格，
// 所以藏起一面墙只是把几个网格整个藏掉，不会多出绘制来。

// 灯光的强度。炉火是屋里唯一会投影的光；月光从窗外斜着照进来；落地灯可以关掉。
const FIRE_POWER = 16;
const LAMP_POWER = 7.5;
const MOON_POWER = 6;
const TREE_POWER = 0.9;
const AMBIENT = 0.42;
// 镜头平时停在哪里：方位角（从正对着后墙往右转多少）、仰角（从正上方往下量多少）、距离，以及看着屋子里的哪一点。
// 现在看着的是屋子正中偏前一点：这样从右边、前边和背后转过去看，四面的东西都在画面里。
const VIEW = { azimuth: 0.52, polar: 1.27, distance: 9.3, target: [0.3, 0.9, -3.75] };
// 镜头能转到的范围。方位角不设限，可以绕着屋子转一整圈；仰角比原来放宽了一些，视线能再抬高或者压低一点。
const ORBIT = { minPolar: 0.86, maxPolar: 1.52 };

// 四面墙：名字、墙沿着哪条轴、墙里面的那一个面在哪里、墙外是哪一边（+1 或 -1）。
// 镜头在墙外时（离墙里面的那个面朝外超过 HIDE_AT），这面墙就藏起来；
// 要回到墙里超过 SHOW_AT 这么深才重新立起来。两个数之间留了一段缓冲，镜头在墙角来回一点点时墙不会忽隐忽现。
const WALLS = [
  ['back', 'z', ROOM.back, -1],
  ['front', 'z', ROOM.front, 1],
  ['left', 'x', ROOM.left, -1],
  ['right', 'x', ROOM.right, 1],
];
const HIDE_AT = 0.06;
const SHOW_AT = 0.5;
// 一面墙藏下去或者立起来用多久
const WALL_TIME = 0.26;

// 全部互动点：编号、名字、找不到时给的提示、点选用的判定范围，以及它归哪一面墙（靠墙放着的才算，屋子中间的不算）。
// 归某一面墙的互动点，那面墙为了让开镜头藏起来的时候点不到，也触发不了（见下面的 followCamera）。
// 鼠标停在互动点上时不显示任何光点或高亮，所以这里不记光点该浮在什么地方。
// 判定范围写成 [中心 x, y, z, 半宽 x, y, z]；第四项是 'box' 的用方的判定体（壁炉的洞口、窗、门），其余是拉长的球。
const HANG = FIRE.face + 0.2;
const SPOTS = [
  ['fire', '壁炉', '左墙的石头壁炉里，炉火正烧着', 'box', [-3.35, 0.4, -3.5, 0.1, 0.24, 0.34], 'left'],
  ['logs', '柴堆', '壁炉前面靠墙码着一堆木柴', 'ball', [LOGS[0] + 0.05, 0.25, LOGS[1], 0.4, 0.25, 0.36], 'left'],
  ['stocking1', '红袜子', '壁炉架上挂着三只袜子，这是最靠里的一只', 'ball', [HANG + 0.02, 1.25, STOCKINGS[0], 0.07, 0.19, 0.15], 'left'],
  ['stocking2', '绿袜子', '壁炉架中间挂着一只绿袜子', 'ball', [HANG + 0.02, 1.25, STOCKINGS[1], 0.07, 0.19, 0.15], 'left'],
  ['stocking3', '花袜子', '壁炉架最外侧挂着一只浅色的袜子', 'ball', [HANG + 0.02, 1.25, STOCKINGS[2], 0.07, 0.19, 0.15], 'left'],
  ['candles', '蜡烛', '壁炉架上有一小排点着的蜡烛', 'ball', [FIRE.face + 0.1, 1.6, -4.07, 0.09, 0.17, 0.09], 'left'],
  ['clock', '座钟', '壁炉架正中摆着一座小钟', 'ball', [FIRE.face + 0.1, 1.57, -3.58, 0.09, 0.15, 0.13], 'left'],
  ['cat', '睡猫', '扶手椅的坐垫上蜷着一个毛茸茸的家伙', 'ball', [CAT[0], CAT[1] + 0.11, CAT[2], 0.23, 0.12, 0.2]],
  ['cocoa', '热可可', '矮桌上有一杯冒着热气的可可', 'ball', [COCOA[0], TABLE_TOP + 0.06, COCOA[2], 0.09, 0.08, 0.09]],
  ['cookies', '饼干盘', '矮桌上那杯可可旁边是一盘姜饼', 'ball', [COOKIES[0], TABLE_TOP + 0.03, COOKIES[2], 0.15, 0.04, 0.15]],
  ...GIFTS.map(({ at, size: [, h] }, i) => [`gift${i + 1}`, ['红礼物盒', '绿礼物盒', '蓝礼物盒'][i], ['小树前面有一只扁扁的红盒子', '小树左边、靠近壁炉的地方有一只绿色的礼物盒', '小树和沙发之间立着一只高高的盒子'][i], 'ball', [at[0], h / 2, at[2], 0.2, h / 2 + 0.05, 0.2], 'back']),
  ['star', '树顶的星', '小树最顶上有一颗金色的星', 'ball', [STAR[0], STAR[1], STAR[2], 0.2, 0.2, 0.2], 'back'],
  ['globe', '水晶球', '窗下的矮柜上放着一只水晶球', 'ball', [GLOBE[0], GLOBE[1] + 0.16, GLOBE[2], 0.16, 0.17, 0.16], 'back'],
  // 窗帘的判定框不盖到窗台以下：矮柜上那些东西的判定范围挨着窗台，两个框叠在一起时分不清点的是哪个。
  // 窗台上后来立了一支蜡烛，它的判定范围在窗帘的下沿附近，所以窗帘的判定框下边又抬高了一些。
  ['curtains', '窗帘', '那扇大窗的两边各挂着一幅红窗帘', 'box', [1.6, 2.075, -5.86, 0.9, 0.755, 0.07], 'back'],
  ['lamp', '落地灯', '沙发和窗之间立着一盏落地灯', 'ball', [LAMP[0], 1.0, LAMP[1], 0.2, 0.72, 0.2], 'back'],
  ['record', '唱机', '矮柜靠窗的那一头放着一台唱机', 'ball', [RECORD[0], RECORD[1] + 0.07, RECORD[2], 0.26, 0.08, 0.22], 'back'],
  ['sign', '灯牌', '沙发上方的墙上有一块发光的灯牌', 'ball', [SIGN[0], SIGN[1], -5.9, 1.1, 0.36, 0.06], 'back'],
  ['letter', '一封信', '矮柜上压着一封带红蜡印的信', 'ball', [LETTER[0], LETTER[1] + 0.03, LETTER[2], 0.12, 0.04, 0.09], 'back'],
  ...PHOTOS.map((x, i) => [`photo${i + 1}`, ['左边的相框', '中间的相框', '右边的相框'][i], ['灯牌上方，最靠里的是左边那个相框', '灯牌上方正中挂着那个相框', '灯牌上方，靠窗的那个相框'][i], 'ball', [x, 2.36, -5.95, 0.3, 0.37, 0.05], 'back']),
  ...ELVES.map(({ at, hide, rise, pick }, i) => [`elf${i + 1}`, ['树后的小精灵', '唱机后的小精灵', '柴堆后的小精灵'][i], ['小树的右边、树影的边缘上好像有一点红色', '唱机后面有东西动了一下', '柴堆后面、紧挨着壁炉的夹缝里'][i], 'ball', [...(pick || [at[0], at[1] + (rise - hide) / 2 + 0.2, at[2]]), 0.11, (rise + hide) / 2 + 0.12, 0.11], ['back', 'back', 'left'][i]]),
  // 后来加的十三个彩蛋：倒数日历、卡片串这些，名字、提示和判定范围写在 houseExtras.js 里。
  ...EXTRA_SPOTS,
  // 右墙和前墙上补的几样东西：挂在墙上的围巾和雪鞋、靠着墙的雪橇这些，写在 houseWalls.js 里。
  ...WALL_SPOTS,
];
// 门不算在互动点里：它是回到树下的出口，不计入“找到了几个”。
// 不过它照样能被点选（编号 'door'），trigger('door') 也照样让门开一条缝、返回一句说明，只是不会算作“第一次找到”。
// 门在后墙上，后墙藏起来的时候它也跟着藏起来，那会儿点不到它。
const EXIT = ['door', '木门', '右边那扇挂着花环的木门', 'box', [3.11, 1.1, -6.05, 0.39, 1.07, 0.06], 'back'];

// 按类分好的编号。每帧要查“某个互动点上一次触发以后过了几秒”，从这里直接取编号，不用每次现拼字符串。
const IDS = { stocking: ['stocking1', 'stocking2', 'stocking3'], gift: ['gift1', 'gift2', 'gift3'], photo: ['photo1', 'photo2', 'photo3'], elf: ['elf1', 'elf2', 'elf3'] };
// 落地灯罩亮着和熄了时的两种布色
const SHADE_LIT = new THREE.Color('#f1d6a4');
const SHADE_DIM = new THREE.Color('#cdb98f');

const clamp01 = (value) => Math.min(1, Math.max(0, value));
// 先慢后快再慢下来的过渡
const ease = (value) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
// 一上来很快、然后慢慢停下的过渡
const easeOut = (value) => 1 - Math.pow(1 - clamp01(value), 3);
const lerp = THREE.MathUtils.lerp;

// 背景是一层很暗的渐变，房间像是摆在夜色里。
function backgroundTexture(light) {
  const sheet = document.createElement('canvas');
  sheet.width = 8;
  sheet.height = 256;
  const ctx = sheet.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  const stops = light ? ['#232a3c', '#3a4259', '#161a28'] : ['#05070e', '#0c111f', '#03040a'];
  gradient.addColorStop(0, stops[0]);
  gradient.addColorStop(0.55, stops[1]);
  gradient.addColorStop(1, stops[2]);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 8, 256);
  const texture = new THREE.CanvasTexture(sheet);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createHouse({ pixelRatio } = {}) {
  // 点的大小按像素算。没人告诉小屋画面区域的像素比时，按屏幕的像素比估计（上限和主场景一样是 2）。
  // 屋子里的灯点（houseKit.js 的 createGlowPoints 建出来的那几组）各自带着一份 uPixelRatio，
  // 和 houseEffects.js 里那几组效果一样，像素比变了要一起更新。
  let pixelRatioNow = 1;
  const glowPoints = [];
  function setPixelRatio(value) {
    pixelRatioNow = value > 0 ? value : 1;
    setEffectPixelRatio(pixelRatioNow);
    for (const points of glowPoints) points.uniforms.uPixelRatio.value = pixelRatioNow;
  }
  setPixelRatio(pixelRatio || Math.min(globalThis.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1.6, 0.1, 120);
  const target = new THREE.Vector3();
  const limits = { minDistance: 5, maxDistance: 26, minAzimuthAngle: -Infinity, maxAzimuthAngle: Infinity, minPolarAngle: ORBIT.minPolar, maxPolarAngle: ORBIT.maxPolar };
  const backgrounds = { dark: backgroundTexture(false), light: backgroundTexture(true) };
  scene.background = backgrounds.dark;

  // ---------- 把房间和摆件搭出来 ----------
  const kit = createKit();
  const room = buildRoom(kit);
  const props = buildProps(kit, room);
  // 后来加的彩蛋。它们不动的零件也是放进 kit 的几只桶里，所以要在桶合并成网格之前搭好。
  const extras = createExtras(kit, room);
  // 右墙和前墙上的家具、挂饰和灯串，同样要在桶合并之前搭好。
  const walls = buildWalls(kit, room);
  const root = new THREE.Group();
  root.name = 'house';
  scene.add(root);
  // 屋里的东西分成五组。center 这一组是不归任何一面墙的：地板、屋子中间的家具（矮桌、扶手椅）、地毯和地上零碎的小东西，
  // 它们一直在。四面墙各有一组：墙上的原木和房梁，挂在墙上的窗、门、相框、灯串，壁炉，还有靠着那面墙放的家具
  // （后墙边的沙发、矮柜、小树，左墙边的柴堆，右墙边的玩具箱，前墙边的柜子、书架……）。镜头转到哪一侧，那一组就让开。
  // 靠墙的家具也跟着墙一起让开：它们背对着镜头立在屋子里的时候，和墙一样挡住视线。
  const center = new THREE.Group();
  center.name = 'house-center';
  const sides = {};
  for (const [name, axis, at, sign] of WALLS) {
    const group = new THREE.Group();
    group.name = `house-side-${name}`;
    sides[name] = { name, axis, at, sign, group, away: false, level: 1, picks: [], meshes: {} };
  }
  const { back, left, right, front } = sides;
  // 不动的零件：每一种质感一个网格。主体里的小木头、石头、布和松针要给炉火投影。
  const buckets = kit.build(['wood', 'stone', 'cloth', 'pine']);
  center.add(...Object.values(buckets));
  // 归墙的零件也是每种质感一个网格，跟着各自那面墙。壁炉四周的石头和柴堆要投影，炉火的光才是只从洞口照出来的；
  // 靠着后墙的沙发、小树这些照旧给炉火投影，它们落在地板上的长影子一直在。别的小东西离炉火远，投不投影看不出来，就不投了。
  const CASTERS = { back: ['wood', 'cloth', 'pine'], left: ['stone', 'wood'] };
  for (const side of Object.values(sides)) {
    side.meshes = kit.buildScope(side.name, CASTERS[side.name] || []);
    side.group.add(...Object.values(side.meshes));
  }

  // 一直在屋里的：扶手椅、矮桌上的饼干和字条、猫、地毯，还有地上的拖鞋、地垫、毛线团和摊开的书
  center.add(room.armchair, ...room.rugs, room.shadows);
  center.add(...props.stockings.items.map((item) => item.mesh));
  center.add(props.cookies.note, props.cookies.plate, props.cat.group);
  center.add(...extras.meshes);
  // 右墙和前墙上的雪沫、烟和热气（houseWalls.js 里的两组点集）也放在一直在屋里的这一组里。
  center.add(...walls.meshes);
  // 归后墙的：门（卡片串挂在门扇上，跟着门走）、窗帘、相框、灯牌，倒数日历、槲寄生和窗台上的蜡烛；
  // 还有靠着后墙的落地灯、小树和树下的礼物、矮柜上的水晶球、信和唱机，以及躲在树后和唱机后的两个小精灵
  back.group.add(room.door, ...room.curtains, props.sign, ...props.frames.map((frame) => frame.mesh), ...extras.wall.back);
  back.group.add(room.lamp.shade, room.backShadows, props.star.pivot, props.globe.group, props.letter, props.disc);
  back.group.add(...props.gifts.flatMap((gift) => [gift.lid, gift.pop]), ...props.elves.filter((elf) => elf.side === 'back').map((elf) => elf.group));
  // 归左墙的：壁炉架上的袜子、蜡烛、座钟和胡桃夹子兵，还有躲在柴堆后面的那个小精灵
  left.group.add(...props.stockings.socks, props.clock.dial, ...extras.wall.left);
  left.group.add(...props.elves.filter((elf) => elf.side === 'left').map((elf) => elf.group));
  // 归右墙和前墙的那些（挂衣钩、雪橇、搁板、玩具箱、摇摇马、柜子、长凳、书架……）由 houseWalls.js 列好
  right.group.add(...walls.wall.right);
  front.group.add(...walls.wall.front);
  root.add(center, back.group, left.group, right.group, front.group);

  // ---------- 会动的光和气 ----------
  // 发光的小灯点：挂在四面墙上的各一组，小树上的那串跟着后墙。灯点全画在一个点集里，每一组只画一次。
  const bulb = glowTexture(32, 0.3, 2);
  const bulbOptions = { map: bulb, strength: 1, blink: 0.45, scale: 72, maxSize: 60 };
  const glows = [];
  for (const side of Object.values(sides)) {
    const bulbs = room.hanging[side.name];
    if (!bulbs.length) continue;
    const points = createGlowPoints(bulbs, bulbOptions);
    points.uniforms.uPixelRatio.value = pixelRatioNow;
    glowPoints.push(points);
    side.group.add(points.object);
    glows.push(points);
  }
  const { face, floor: mouthFloor } = FIRE;
  const middle = (FIRE.back + FIRE.front) / 2;
  // 九片火苗沿着炉膛的宽度排开，有前有后、有高有矮。每片都不太亮，叠在一起才是旺火的样子。
  const tongues = [
    [-0.17, -0.3, 0.2, 0.26], [-0.16, -0.17, 0.24, 0.34], [-0.18, -0.04, 0.22, 0.3], [-0.15, 0.09, 0.2, 0.34], [-0.17, 0.22, 0.18, 0.26],
    [-0.27, -0.1, 0.2, 0.22], [-0.27, 0.12, 0.2, 0.24], [-0.08, -0.02, 0.18, 0.28], [-0.1, 0.2, 0.16, 0.22],
  ].map(([dx, dz, width, height], i) => ({ position: [face + dx, mouthFloor + 0.07, middle + dz], width, height, phase: i * 0.29 }));
  const flames = createFlames(tongues, { core: [1.7, 1.05, 0.4], edge: [1.25, 0.26, 0.03] });
  const embers = createEmbers([face - 0.18, mouthFloor + 0.05, middle]);
  // 炉火、火星、烛火和壁炉架上的蜡烛都跟着壁炉走，所以都归在左墙那一组里。
  left.group.add(flames.mesh, embers.points, ...room.fire.logs);
  // 炉火照在炉前石头地台上的那一圈暖光
  const hearthGlow = createGlowPatch(1.25, 1.75, '#ff7a2e', 0.12, 1.8);
  hearthGlow.rotation.x = -Math.PI / 2;
  hearthGlow.position.set(face + 0.52, 0.086, middle);
  const mouthGlow = createGlowPatch(1.05, 0.9, '#ff8a3c', 0.2, 1.6);
  mouthGlow.rotation.y = Math.PI / 2;
  mouthGlow.position.set(face + 0.045, 0.62, middle);
  left.group.add(hearthGlow, mouthGlow);

  const candleFlames = createFlames(props.flameTips, { core: [2.4, 2.1, 1.3], edge: [1.9, 0.75, 0.18] });
  const candleGlow = createGlowPoints(props.flameTips.map((tip) => ({ position: tip.position, color: [1.9, 1.3, 0.5], size: 0.9, phase: 0.2 })), { map: bulb, strength: 1, scale: 60, maxSize: 44 });
  candleGlow.uniforms.uPixelRatio.value = pixelRatioNow;
  glowPoints.push(candleGlow);
  const candleSmoke = createMist(props.wicks, { count: 24, rise: 0.3, spread: 0.028, color: [0.72, 0.74, 0.8], seed: 6 });
  left.group.add(candleFlames.mesh, candleGlow.object, candleSmoke.points);
  const steam = createMist([[COCOA[0], TABLE_TOP + 0.1, COCOA[2]]], { count: 26, rise: 0.38, spread: 0.04, seed: 5 });
  center.add(steam.points);
  const sparkle = createSparkle(STAR, 80);
  back.group.add(sparkle.points);

  // 窗外的夜色、窗玻璃、门缝里的光和灯牌的光晕都在后墙上，跟着后墙一起藏起来。
  // 不然后墙藏起来以后，窗外那块画着夜景的大板子会孤零零地悬在屋子背后。
  const view = createWindowView();
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.64, 1.7), new THREE.MeshBasicMaterial({ map: frostTexture(), transparent: true, opacity: 0.92, depthWrite: false }));
  glass.position.set((WINDOW.left + WINDOW.right) / 2, (WINDOW.bottom + WINDOW.top) / 2, -6.2);
  glass.renderOrder = 3;
  back.group.add(view.group, glass);

  // 门缝里漏进来的冷光、灯牌照在底板上的光晕。
  // 门前铺了一块地垫，这片冷光要浮在地垫上面，所以离地面稍微高一点。地垫铺在地上，不跟门走。
  const spill = createGlowPatch(1.1, 0.9, '#6f9dff', 0);
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(3.11, 0.026, -5.66);
  const signGlow = createGlowPatch(3.1, 1.25, NEON, 0.16);
  signGlow.position.set(SIGN[0], SIGN[1], -5.905);
  signGlow.renderOrder = 1.5;
  back.group.add(spill, signGlow);

  // ---------- 灯光 ----------
  // 炉火是一盏很宽的聚光灯，放在炉膛里。灯膛四周的石头都投影，所以光只能从洞口照出来，
  // 落在地上是长长的一片。整间屋只有这一盏灯投影，阴影贴图是 1024。
  // 衰减取得比真实的平方衰减平缓一些（1.7 而不是 2）：炉膛口和炉前的石头不会被照成一片惨白，
  // 离得远一些的地方亮度差不多，柴禾和石头被火照着的颜色才看得出来。
  const fireLight = new THREE.SpotLight('#ff8a3c', FIRE_POWER, 0, 1.35, 0.45, 1.7);
  fireLight.position.set(...room.fire.light);
  fireLight.target.position.set(...room.fire.aim);
  fireLight.castShadow = true;
  fireLight.shadow.mapSize.set(1024, 1024);
  fireLight.shadow.camera.near = 0.08;
  fireLight.shadow.camera.far = 18;
  fireLight.shadow.bias = -0.0004;
  fireLight.shadow.normalBias = 0.02;
  const lampLight = new THREE.PointLight('#ffc48a', LAMP_POWER, 0, 2);
  // 灯挪到灯罩下沿的下面一点：罩子的料子自己会发亮（见 floorLamp），灯要是贴在罩子里面，
  // 罩子的内壁会被照成一片白；挪出来才照得到屋里。（three.js 里灯光的 layer 只决定它对哪个镜头生效，
  // 没有"只照某几层东西"的用法；原先按那个意思写的层设置，实际让这盏灯一直没有亮过。）
  lampLight.position.set(room.lamp.light[0], room.lamp.light[1] - 0.24, room.lamp.light[2]);
  // 从镜头这一侧补一点很弱的暖光，当作炉光照在地板上又反弹回来的光。
  // 扶手椅和矮桌朝着镜头的一面背对着炉火和落地灯，没有这一点补光就是一团黑。
  // 镜头能绕着屋子转一整圈，所以这盏灯每次都挪到镜头此刻所在的位置上（见下面的 followCamera）：
  // 不管从哪一侧看，朝着镜头的那一面都有这一点补光。
  const fill = new THREE.DirectionalLight('#ffb27a', 0.32);
  fill.position.set(6, 4.5, 7);
  fill.target.position.set(0, 0.6, -3);
  scene.add(fill, fill.target);
  const treeLight = new THREE.PointLight('#ffd27a', TREE_POWER, 3.2, 2);
  treeLight.position.set(-2.45, 0.9, -4.7);
  // 前墙上的烛光（花环两边的两只烛台、柜子上的一截蜡烛）。它跟着那面墙：墙压下去的时候光也跟着暗下去。
  // 衰减取得比真实的平方衰减平缓一些，烛台自己的蜡烛才不会被照成一片白，离得稍远一点的地方也还有一点亮。
  const candleLights = walls.lamps.map((lamp) => {
    const light = new THREE.PointLight('#ffc48a', lamp.power, lamp.reach, 1.3);
    light.position.set(...lamp.at);
    light.userData.power = lamp.power;
    return { light, side: sides[lamp.side], power: lamp.power };
  });
  // 月光从窗外斜着照进来，落在矮柜前的地板上。它不投影，所以光锥收得比较窄，只从窗洞里过去。
  const moonLight = new THREE.SpotLight('#c9dcff', MOON_POWER, 0, 0.38, 0.65, 2);
  moonLight.position.set(1.3, 4.6, -8.2);
  moonLight.target.position.set(1.9, 0, -4.6);
  const ambient = new THREE.HemisphereLight('#6f8fcf', '#3a2416', AMBIENT);
  scene.add(fireLight, fireLight.target, lampLight, treeLight, moonLight, moonLight.target, ambient, ...candleLights.map((candle) => candle.light));

  // ---------- 互动点 ----------
  const ids = SPOTS.map(([id]) => id);
  const spots = SPOTS.map(([id, label, hint]) => ({ id, label, hint }));
  // 需要记着“上一次触发以后过了几秒”的，除了互动点还有门
  const timed = [...ids, EXIT[0]];
  const pickGeometry = { ball: new THREE.SphereGeometry(1, 8, 6), box: new THREE.BoxGeometry(2, 2, 2) };
  const pickMaterial = new THREE.MeshBasicMaterial();
  // 每个互动点归哪一面墙。不挂在墙上的（猫、矮桌上的可可、地毯边上的拖鞋这些）没有这一项。
  const sideOf = {};
  const pickables = [...SPOTS, EXIT].map(([id, , , shape, [x, y, z, rx, ry, rz], side]) => {
    const pick = new THREE.Mesh(pickGeometry[shape], pickMaterial);
    pick.position.set(x, y, z);
    pick.scale.set(rx, ry, rz);
    pick.visible = false;
    pick.userData.spot = id;
    // 顺便记下它挂在哪一面墙上（不挂在墙上的没有这一项），检查脚本用得上
    if (side) pick.userData.wall = side;
    scene.add(pick);
    if (side) {
      sideOf[id] = side;
      sides[side].picks.push(pick);
    }
    return pick;
  });

  // ---------- 哪面墙朝着镜头 ----------
  // 镜头的位置由接入的一方在每帧调用 update 之前写在 camera.position 里。这里按它来判断：
  // 镜头在某一面墙的外面，这面墙就压下去藏起来，直到镜头回到墙里面才重新立起来。
  // 两头各留了一段缓冲（HIDE_AT 和 SHOW_AT 之间），所以镜头停在两面墙交界的墙角附近时，
  // 相邻的两面墙要么都立着、要么都藏着，不会来回闪。
  // 判定体在墙藏起来的那段时间里点不到：判定体本身是看不见的，射线照样能打到它，
  // 所以把它挪到一个没人用的层上，射线就当它不存在了。
  const AWAY_LAYER = 31;
  // 遮挡用的名单：屋里几块大的、不透明的东西。躲在树后、唱机后、柴堆后的小精灵，要点它露出来的部分才算点到。
  // 每面墙的那一份只在这面墙立着的时候才算数，所以墙藏起来、立起来的时候要重新拼一份（见下面的 refreshBlockers）。
  // 后墙和左墙这两份和原来一样（沙发、小树、矮柜、壁炉、柴堆都在里面，还是木头、石头、布和松针这几种）。
  // 右墙和前墙上的家具不放进去：它们后面没有藏着东西，而书架、玩具箱这些互动点自己的判定中心就在家具身体里，
  // 放进去的话从某些角度看会被自己挡住。
  let occluders = [];
  const SOLID = ['wood', 'stone', 'cloth', 'pine'];
  const blockers = {
    center: [...Object.values(buckets), ...room.rugs],
    // 窗帘是挂在转轴（组）下的网格：射线只能打到网格本身，所以要取它的网格而不是组。
    back: [...SOLID.map((name) => back.meshes[name]).filter(Boolean), ...room.curtains.map((pivot) => pivot.children[0]).filter(Boolean)],
    left: SOLID.map((name) => left.meshes[name]).filter(Boolean),
  };
  function refreshBlockers() {
    occluders = [...blockers.center];
    for (const side of Object.values(sides)) if (!side.away) occluders.push(...(blockers[side.name] || []));
  }
  function setAway(side, away) {
    side.away = away;
    for (const pick of side.picks) pick.layers.set(away ? AWAY_LAYER : 0);
    refreshBlockers();
  }
  refreshBlockers();
  // 镜头每挪一下都要走一遍：看看哪面墙该藏、哪面墙该立，再把正在藏或者正在立的那面墙压到合适的高度。
  // 同时把补光挪到镜头此刻的位置上。
  // instant 为真时（画面暂停、或者系统要求减少动效）墙直接藏好或者立好，不做压下去、立起来的过程；
  // 这时画面里没有任何东西在动，只有镜头转到了哪里这一件事变了。
  function followCamera(step, instant) {
    fill.position.copy(camera.position);
    for (const side of Object.values(sides)) {
      const outside = (camera.position[side.axis] - side.at) * side.sign;
      if (!side.away && outside > HIDE_AT) setAway(side, true);
      else if (side.away && outside < -SHOW_AT) setAway(side, false);
      const goal = side.away ? 0 : 1;
      if (instant) side.level = goal;
      else if (side.level < goal) side.level = Math.min(goal, side.level + step / WALL_TIME);
      else if (side.level > goal) side.level = Math.max(goal, side.level - step / WALL_TIME);
      // 墙是绕着地面压下去的：整组在竖直方向上压扁，最后薄得看不见了再整个藏掉。
      side.group.scale.y = Math.max(0.001, side.level);
      side.group.visible = side.level > 0.001;
      for (const candle of candleLights) if (candle.side === side) candle.light.intensity = candle.power * side.level;
    }
  }

  // ---------- 进度 ----------
  const found = new Set();
  const SETTLED = 1e4;
  const age = Object.fromEntries(timed.map((id) => [id, SETTLED]));
  const state = { lit: true, open: true, lampOn: true, logs: 0, eaten: 0, stockings: [false, false, false], elves: [false, false, false] };
  let appearance = 'dark';
  let night = 'night';
  // 慢慢过渡的几个量：烛火的亮度、窗帘的开合、灯的亮度
  let candle = 1;
  let curtain = 1;
  let lampLevel = 1;
  const clocks = { fire: 0, snow: 0, mist: 0, globe: 0, drift: 0 };

  function applyAppearance() {
    scene.background = backgrounds[appearance] || backgrounds.dark;
    view.setNight(night, appearance === 'light');
    const palette = NIGHTS[night] || NIGHTS.night;
    ambient.color.set(palette.air).multiplyScalar(0.55);
    moonLight.color.set(palette.beam);
  }

  function setAppearance(mode) {
    appearance = mode === 'light' ? 'light' : 'dark';
    applyAppearance();
  }

  function setNight(name) {
    night = NIGHTS[name] ? name : 'night';
    applyAppearance();
  }

  function setText(text) {
    paintSign(props.sheet, text, NEON);
    props.texture.needsUpdate = true;
  }

  // 相框里放上照片。最多显示前三张；不够三张的相框里放默认的小画。照片没换过就什么都不做。
  let photoKey = '';
  function setPhotos(photos) {
    const list = Array.isArray(photos) ? photos.slice(0, 3) : [];
    const key = list.map((photo) => photo && photo.id).join('|');
    if (key === photoKey) return;
    photoKey = key;
    props.frames.forEach((frame, i) => {
      if (list[i] && list[i].image) paintPhoto(frame.sheet, list[i].image);
      else paintArtwork(frame.sheet, i);
      frame.texture.needsUpdate = true;
    });
  }

  function load(saved) {
    reset();
    for (const id of Array.isArray(saved) ? saved : []) {
      if (!ids.includes(id)) continue;
      found.add(id);
      // 只发生一次的互动按“已经发生过”的样子摆好；可以来回切换的互动回到默认的样子。
      // 倒数日历、书、纸星星罐、卡片串也是这样：门都合上、书回到第一页，读到第几句这件事进度里没有记。
      const index = '123'.indexOf(id.slice(-1));
      if (id.startsWith('stocking')) state.stockings[index] = true;
      else if (id.startsWith('gift')) props.gifts[index].open = true;
      else if (id === 'cookies') state.eaten = 5;
      else if (id.startsWith('elf')) state.elves[index] = true;
    }
    // 马上把屋里摆成和进度一致的样子。动效暂停时每帧的 update 不干活，只等它的话，
    // 带着进度重新进屋时会一直停在上次离开时的样子（比如盘子里剩下的饼干、关着的灯）。
    update(0.016, 0, {});
  }

  const serialize = () => ids.filter((id) => found.has(id));

  function reset() {
    found.clear();
    Object.assign(state, { lit: true, open: true, lampOn: true, logs: 0, eaten: 0, stockings: [false, false, false], elves: [false, false, false] });
    for (const id of timed) age[id] = SETTLED;
    for (const gift of props.gifts) gift.open = false;
    candle = curtain = lampLevel = 1;
    props.clock.turn = 0;
    props.clock.shown = 0;
    props.clock.paint(0);
    // 几个计时也归零，唱片放回原处。这样恢复以后画面和刚打开时完全一样，不会因为上一次停在什么时候而有差别。
    for (const key of Object.keys(clocks)) clocks[key] = 0;
    props.disc.rotation.y = 0;
    // 后来加的那些彩蛋也回到刚打开的样子：日历的门都合上，书翻回第一页，罐里装满纸星星……
    extras.reset();
    walls.reset();
    // 同上：立刻把重置后的样子摆出来，动效暂停时“重新找”也能看到屋里回到初见的模样。
    update(0.016, 0, {});
  }

  // 鼠标正停在哪个互动点上。这个函数按约定留着，但它什么都不做：鼠标停在能互动的东西上时，
  // 屋里不显示任何光点，也不让那件东西发亮。鼠标指针变成手的形状，由接入的一方负责。
  function hover() {}

  // 触发一个互动点。第一次触发时记入进度，并在返回值里说明这是第一次找到它。
  function trigger(id) {
    // 挂在某一面墙上的互动点，那面墙正让开镜头、藏着的这一会儿不能触发：平时点不到它，这里也不替它回应。
    const side = sideOf[id];
    if (side && sides[side].away) return null;
    // 门是出口，不计入进度；点它只是开一条缝，说一句话。
    if (id === EXIT[0]) {
      age[id] = 0;
      return { message: '门开了一条缝，外面是雪夜的冷风。再点一下门，就回到树下', sound: 'bell', found: false };
    }
    if (!ids.includes(id)) return null;
    const first = !found.has(id);
    found.add(id);
    age[id] = 0;
    const result = { message: '', sound: 'chime', found: first };
    // 后来加的十三个彩蛋各自怎么回应，写在 houseExtras.js 里；右墙和前墙上的那几样在 houseWalls.js 里。
    if (extras.trigger(id, result)) return result;
    if (walls.trigger(id, result)) return result;
    const index = '123'.indexOf(id.slice(-1));
    switch (true) {
      case id === 'fire':
        result.message = first ? '炉火腾地蹿高了一截，火星跟着飞了起来' : '炉火又蹿高了一截';
        result.sound = 'whoosh';
        break;
      case id === 'logs':
        if (state.logs < 3) {
          state.logs += 1;
          result.message = state.logs === 3 ? '最后一把柴也添进去了，炉火烧得又高又旺' : `往壁炉里添了一根柴，火更旺了（已添 ${state.logs} 根）`;
        } else result.message = '壁炉里的柴已经添满了，火烧得正旺，不用再添了';
        result.sound = 'whoosh';
        break;
      case id.startsWith('stocking'): {
        const gifts = ['一根拐杖糖', '一只橘子', '一只红白相间的小陀螺'];
        if (state.stockings[index]) result.message = '这只袜子里的小东西已经掉出来了，里面空空的';
        else {
          state.stockings[index] = true;
          result.message = `袜口一松，掉出来${gifts[index]}，落在炉前的地毯上`;
        }
        result.sound = 'pop';
        break;
      }
      case id === 'candles':
        state.lit = !state.lit;
        result.message = state.lit ? '蜡烛重新点亮了' : '一口气吹灭了蜡烛，烛芯上冒起一缕青烟';
        result.sound = state.lit ? 'chime' : 'whoosh';
        break;
      case id === 'clock':
        props.clock.turn += 1 / 12;
        result.message = '座钟当当地敲了几下，指针往前走了一格';
        result.sound = 'bell';
        break;
      case id === 'cat':
        result.message = '猫醒了，伸了一个长长的懒腰，又蜷回椅子上接着睡';
        result.sound = 'purr';
        break;
      case id === 'cocoa':
        result.message = '热可可还冒着热气，这会儿冒得更浓了';
        break;
      case id === 'cookies':
        if (state.eaten < 5) {
          state.eaten += 1;
          result.sound = 'pop';
          if (state.eaten === 5) {
            result.message = '最后一块姜饼也吃完了，盘子底下露出一张字条';
            result.sound = 'paper';
          } else result.message = `拿走一块姜饼，盘子里还剩 ${5 - state.eaten} 块`;
        } else result.message = '盘子空了，只剩那张字条立在那里';
        break;
      case id.startsWith('gift'): {
        const toys = ['一只小熊', '一面小鼓', '一个机器人'];
        if (props.gifts[index].open) result.message = `盒盖已经打开了，${toys[index]}站在盒口上`;
        else {
          props.gifts[index].open = true;
          result.message = `盒盖“啪”地翻开，里面弹出${toys[index]}`;
        }
        result.sound = 'pop';
        break;
      }
      case id === 'star':
        result.message = '树顶的星转了一圈，撒下一片星光';
        result.sound = 'sleigh';
        break;
      case id === 'globe':
        result.message = '轻轻摇了摇水晶球，球里下起雪来，过了一会儿才慢慢停住';
        break;
      case id === 'curtains':
        state.open = !state.open;
        result.message = state.open ? '窗帘拉开了，窗外正好划过一颗流星' : '窗帘合上了，屋里安静下来';
        result.sound = 'whoosh';
        break;
      case id === 'lamp':
        state.lampOn = !state.lampOn;
        result.message = state.lampOn ? '落地灯又亮了' : '落地灯关了，屋里只剩下炉火、树灯和灯牌的光';
        result.sound = 'pop';
        break;
      case id === 'record':
        result.message = '唱针落到唱片上，唱片转了起来';
        break;
      case id === 'sign':
        result.message = '灯牌眨了几下，墙上那句“圣诞快乐，愿你被温柔以待”又亮了一遍';
        break;
      case id === 'letter':
        result.message = '信纸从信封里抽出来，展开给你看，又折了回去';
        result.sound = 'paper';
        break;
      case id.startsWith('photo'):
        result.message = `相框凑近看了一下，又挂回了墙上（第 ${index + 1} 张）`;
        break;
      case id.startsWith('elf'):
        state.elves[index] = true;
        result.message = first ? ['小树背后藏着一个小精灵，它探出头来朝你挥了挥手', '唱机后面躲着一个小精灵，它举起手向你打招呼', '柴堆后面藏着一个小精灵，它从缝隙里探出头来挥手'][index] : '小精灵又朝你挥了挥手';
        result.sound = 'pop';
        break;
      default:
        result.message = '这里什么都没有发生';
    }
    return result;
  }

  // ---------- 镜头 ----------
  const offset = new THREE.Vector3();
  const spherical = new THREE.Spherical();
  // 按画面区域的宽高比算出镜头该停在哪里。画面越窄，镜头拉得越远、抬得越高，像隔着再远一点看一个娃娃屋。
  function poseFor(aspect) {
    const narrow = 1 - ease((aspect - 0.55) / 0.65);
    // 距离按画面宽度算：屋子从左墙到右墙都要放得下（画面宽高比在 1.35 左右时，刚好就是默认的距离）。
    // 竖屏时屋子是横长的，硬要整间都放进来，它只会占画面中间窄窄的一条。所以竖屏时镜头拉近一些，
    // 只保证屋子中间这一段完整，左右两头各露出一部分；转动视角或者拉远就能看到它们。
    const distance = Math.max(VIEW.distance, 12.6 / aspect) * lerp(1, 0.7, narrow);
    return {
      // 画面窄时镜头摆正一点、抬高一点：从斜上方看下来，屋子的前后深浅用得上画面的高度，
      // 前后的东西也错得开，不会挤成一团
      azimuth: lerp(VIEW.azimuth, 0.28, narrow),
      polar: lerp(VIEW.polar, 1.0, narrow),
      distance,
      // 画面窄时看着的地方往左挪一点：两头放不下整间屋子，优先让壁炉到窗这一带完整，门露出一部分
      target: [lerp(VIEW.target[0], -0.45, narrow), lerp(VIEW.target[1], 1.0, narrow), VIEW.target[2]],
    };
  }
  function applyPose(pose) {
    target.set(...pose.target);
    spherical.set(pose.distance, pose.polar, pose.azimuth);
    offset.setFromSpherical(spherical);
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
    limits.minDistance = 5;
    limits.maxDistance = Math.max(pose.distance * 1.4, 26);
    // 方位角不设上下限，镜头可以一直往同一个方向转下去，转到正背面也不会停住。
    limits.minAzimuthAngle = -Infinity;
    limits.maxAzimuthAngle = Infinity;
    limits.minPolarAngle = ORBIT.minPolar;
    limits.maxPolarAngle = ORBIT.maxPolar;
  }
  let posed = null;
  // keepOrbit 为真时，用户已经转过的角度和缩放过的距离都保留下来，只按新的画面形状重新对准。
  function frame(aspect, keepOrbit = false) {
    const safe = Math.min(3.2, Math.max(0.3, aspect > 0 ? aspect : 1.6));
    const next = poseFor(safe);
    let keep = null;
    if (keepOrbit && posed) {
      offset.copy(camera.position).sub(target);
      spherical.setFromVector3(offset);
      let turn = spherical.theta - posed.azimuth;
      if (turn > Math.PI) turn -= Math.PI * 2;
      else if (turn < -Math.PI) turn += Math.PI * 2;
      keep = { turn, tilt: spherical.phi - posed.polar, zoom: spherical.radius / posed.distance };
    }
    applyPose(next);
    if (keep) {
      spherical.set(next.distance * keep.zoom, next.polar + keep.tilt, next.azimuth + keep.turn);
      // 新的方位角可能转出了 -π 到 π 这一圈（比如原来是 3.1，默认角度变了以后加起来超过了 π），
      // 先折回这一圈里再限制，不然会被硬生生卡在 π 上。
      if (spherical.theta > Math.PI) spherical.theta -= Math.PI * 2;
      else if (spherical.theta < -Math.PI) spherical.theta += Math.PI * 2;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi, limits.minPolarAngle, limits.maxPolarAngle);
      spherical.theta = THREE.MathUtils.clamp(spherical.theta, limits.minAzimuthAngle, limits.maxAzimuthAngle);
      spherical.radius = THREE.MathUtils.clamp(spherical.radius, limits.minDistance, limits.maxDistance);
      offset.setFromSpherical(spherical);
      camera.position.copy(target).add(offset);
      camera.lookAt(target);
    }
    camera.aspect = safe;
    camera.updateProjectionMatrix();
    posed = next;
    // 镜头挪到了新的位置上，马上按它把该让开的墙让开，不等下一帧。
    followCamera(0, true);
  }

  // ---------- 每帧 ----------
  // paused 为真时画面完全静止，任何东西都不动。reduced 为真时只留下缓慢的动效：火苗轻轻晃、雪慢慢下、彩灯慢慢明暗。
  function update(dt, time, opts = {}) {
    const still = opts.paused === true;
    const step = Math.min(dt, 0.05);
    // 先做只跟镜头在哪有关的两件事：哪面墙该让开，补光该从哪一侧照过来。
    // 画面暂停的时候镜头照样可以转，所以这两件事不看 paused；不然一转到背面，看到的就是墙的背面了。
    // 暂停或者减少动效的时候，墙直接藏好或者立好，不做压下去、立起来的过程，画面里没有东西在动。
    followCamera(step, still || opts.reduced === true);
    if (still || !(dt > 0)) return;
    const calm = opts.reduced === true;
    if (opts.pixelRatio) setPixelRatio(opts.pixelRatio);
    for (const id of timed) age[id] += step;
    clocks.fire += step * (calm ? 0.5 : 1);
    clocks.snow += step * (calm ? 0.35 : 1);
    clocks.mist += step * (calm ? 0.6 : 1);
    clocks.drift += step * (calm ? 0.45 : 1);
    const light = appearance === 'light';
    const palette = NIGHTS[night] || NIGHTS.night;

    // 炉火：平时轻轻地跳，拨动以后猛地蹿高，过两秒落回来。添的柴越多火越大、越亮。
    const flare = Math.min(1, age.fire / 0.15) * (1 - ease((age.fire - 0.3) / 1.7));
    const calmFire = calm ? 0.4 : 1;
    const flicker = 1 + 0.1 * Math.sin(clocks.fire * 9.3) + 0.06 * Math.sin(clocks.fire * 17.1 + 1.3) + 0.04 * Math.sin(clocks.fire * 29.7 + 2.1);
    const burning = 1 + 0.2 * state.logs;
    flames.uniforms.uTime.value = clocks.fire;
    flames.uniforms.uLevel.value = burning;
    flames.uniforms.uBoost.value = 1 + 0.65 * flare * calmFire;
    embers.uniforms.uTime.value = clocks.fire;
    embers.uniforms.uBurst.value = flare * calmFire;
    fireLight.intensity = FIRE_POWER * burning * (1 + 0.5 * flare * calmFire) * flicker;
    hearthGlow.material.opacity = 0.12 * burning * (1 + 0.6 * flare * calmFire) * flicker;
    mouthGlow.material.opacity = 0.2 * burning * (1 + 0.5 * flare * calmFire) * flicker;
    for (let i = 0; i < room.fire.logs.length; i++) room.fire.logs[i].visible = i < state.logs;

    // 袜子里掉出来的小东西：从袜口翻出来，在空中转半圈，落在炉前再轻轻弹一下
    for (let i = 0; i < props.stockings.items.length; i++) {
      const item = props.stockings.items[i];
      if (!state.stockings[i]) {
        item.mesh.visible = false;
        continue;
      }
      const a = age[IDS.stocking[i]];
      const t = clamp01(a / 0.85);
      const bounce = a > 0.85 && a < 1.15 ? Math.abs(Math.sin(((a - 0.85) / 0.3) * Math.PI)) * 0.03 : 0;
      item.mesh.visible = true;
      item.mesh.position.set(lerp(item.from[0], item.rest[0], easeOut(t)), lerp(item.from[1], item.rest[1], t * t) + Math.sin(Math.PI * t) * 0.14 + bounce, lerp(item.from[2], item.rest[2], easeOut(t)));
      item.mesh.rotation.set(0, (1 - t) * 2.2, (1 - t) * 1.4);
    }

    // 蜡烛：点亮和吹灭之间慢慢过渡。吹灭以后的头几秒，烛芯上冒出一缕烟。
    candle += ((state.lit ? 1 : 0) - candle) * Math.min(1, step * 7);
    candleFlames.uniforms.uTime.value = clocks.fire;
    candleFlames.uniforms.uLevel.value = candle;
    candleGlow.uniforms.uStrength.value = candle;
    candleSmoke.uniforms.uTime.value = clocks.mist;
    candleSmoke.uniforms.uAmount.value = state.lit ? 0 : Math.sin(Math.min(1, age.candles / 3.6) * Math.PI);
    steam.uniforms.uTime.value = clocks.mist;
    steam.uniforms.uAmount.value = 0.62 + 1.1 * (age.cocoa < 3.2 ? Math.exp(-age.cocoa / 1.2) * Math.min(1, age.cocoa / 0.2) : 0);

    // 座钟的指针慢慢走到新的位置。指针画在钟面的贴图上，走动的时候才重画一遍。
    const { clock } = props;
    if (Math.abs(clock.shown - clock.turn) > 0.0004) {
      clock.shown += (clock.turn - clock.shown) * Math.min(1, step * 2.6);
      clock.paint(clock.shown);
    }

    // 猫：睡着时身体随呼吸轻轻起伏。点它一下：先抬头睁眼，再前伸后拱地伸一个懒腰，然后蜷回去接着睡。
    const a = age.cat;
    const wake = ease(a / 0.6) * (1 - ease((a - 3.7) / 0.7));
    const stretch = ease((a - 0.6) / 0.8) * (1 - ease((a - 2.4) / 1.2));
    const breath = Math.sin(time * 2.1) * 0.035 * (1 - stretch);
    const { cat } = props;
    cat.body.scale.set(1 + stretch * 0.3 - breath * 0.4, 1 + breath - stretch * 0.14, 1 - stretch * 0.08);
    cat.head.position.set(cat.home.x + stretch * 0.14, cat.home.y + wake * 0.05 + stretch * 0.01, cat.home.z);
    cat.head.rotation.set(-wake * 0.36, 0, 0);
    cat.eyes.scale.setScalar(Math.max(0.01, wake));
    cat.tail.rotation.set(0, 0.05 * Math.sin(time * 0.9) + stretch * 0.5, 0.07 * Math.sin(time * 0.63 + 1));

    // 饼干一块一块少下去，吃完后盘子上立起一张字条
    props.cookies.plate.count = 5 - state.eaten;
    props.cookies.note.visible = state.eaten >= 5 && age.cookies > 0.5;

    // 礼物：盒盖向后翻开，玩具从盒子里弹出来，弹得比最后高一点再落回盒口
    for (let i = 0; i < props.gifts.length; i++) {
      const gift = props.gifts[i];
      if (!gift.open) {
        gift.lid.rotation.x = 0;
        gift.pop.scale.setScalar(0.01);
        continue;
      }
      const g = age[IDS.gift[i]];
      gift.lid.rotation.x = -1.95 * easeOut(g / 0.7);
      const t = g / 0.9;
      gift.pop.scale.setScalar(Math.max(0.01, t < 0.55 ? 1.2 * easeOut(t / 0.55) : 1.2 - 0.2 * ease((t - 0.55) / 0.45)));
    }

    // 树顶的星：平时慢慢转、微微闪；点一下转满一圈，同时撒出一片星光
    const { star } = props;
    star.body.rotation.y = clocks.drift * 0.35 + Math.PI * 2 * easeOut(age.star / 1.3);
    const pulse = 0.9 + 0.1 * Math.sin(clocks.drift * 1.1);
    star.material.emissiveIntensity = 1.05 * pulse * (1 + 0.6 * Math.max(0, 1 - age.star / 1.4));
    star.halo.scale.setScalar(0.62 * (0.95 + 0.05 * pulse) * (1 + 0.35 * Math.max(0, 1 - age.star / 1.4)));
    star.beams.scale.setScalar(1.1 * (0.96 + 0.04 * pulse));
    star.beams.material.rotation = Math.sin(clocks.drift * 0.15) * 0.2;
    sparkle.uniforms.uAge.value = calm ? 99 : age.star;

    // 水晶球：先摇一摇，球里下起雪；下了一阵以后雪越下越慢，最后停住
    const { globe } = props;
    const shake = age.globe < 1.2 ? Math.sin(age.globe * 17) * 0.2 * (1 - age.globe / 1.2) : 0;
    const falling = age.globe < 3 ? 1 : Math.max(0, 1 - (age.globe - 3) / 4);
    clocks.globe += step * falling * (calm ? 0.5 : 1);
    globe.group.rotation.z = shake;
    globe.group.position.x = globe.home.x + shake * 0.03;
    globe.snow.uniforms.uTime.value = clocks.globe;
    globe.snow.uniforms.uAlpha.value = falling * 0.95;

    // 窗帘：拉开或合上时布从两头向中间滑过去。合上以后月光也跟着被挡住
    curtain += ((state.open ? 1 : 0) - curtain) * Math.min(1, step * 1.5);
    for (let i = 0; i < room.curtains.length; i++) room.curtains[i].scale.x = 1 - 0.64 * curtain;
    moonLight.intensity = MOON_POWER * palette.level * (light ? 1.5 : 1) * (0.2 + 0.8 * curtain);
    const meteor = view.meteor;
    meteor.visible = state.open && age.curtains < 1.5 && age.curtains > 0.25;
    if (meteor.visible) {
      const t = (age.curtains - 0.25) / 0.9;
      meteor.position.set(lerp(2.55, 0.75, t), lerp(2.62, 1.82, t), -6.6);
      meteor.material.opacity = Math.sin(Math.PI * clamp01(t));
    }

    // 落地灯：开关时亮度慢慢变。关灯以后屋里那一层淡淡的环境光也跟着暗下去，但还看得清东西
    lampLevel += ((state.lampOn ? 1 : 0) - lampLevel) * Math.min(1, step * 6);
    lampLight.intensity = LAMP_POWER * lampLevel * (light ? 1.15 : 1) * (1 + 0.02 * Math.sin(time * 2.1));
    room.lamp.material.emissiveIntensity = 0.5 * lampLevel;
    room.lamp.material.color.copy(lampLevel > 0.5 ? SHADE_LIT : SHADE_DIM);
    ambient.intensity = AMBIENT * (light ? 1.7 : 1) * (1 - 0.4 * (1 - lampLevel));
    fill.intensity = 0.32 * (light ? 1.4 : 1) * (0.6 + 0.4 * lampLevel);
    treeLight.intensity = TREE_POWER * (light ? 1.2 : 1) * (0.85 + 0.15 * Math.sin(clocks.drift * 1.3));

    // 唱片转一会儿，快到头时慢下来停住
    props.disc.rotation.y += step * 5.6 * (age.record < 12 ? 1 : Math.max(0, 1 - (age.record - 12) / 2)) * (calm ? 0.5 : 1);

    // 灯牌闪几下
    const blink = age.sign < 1.3 ? 0.3 + 0.7 * (0.5 + 0.5 * Math.cos(age.sign * 21)) : 1;
    props.material.emissiveIntensity = 0.95 * blink;
    signGlow.material.opacity = 0.16 * blink;

    // 信纸展开又合上
    props.letter.rotation.x = ease(age.letter / 0.7) * (1 - ease((age.letter - 2.6) / 0.7)) * 1.45;

    // 相框放大一下再回去
    for (let i = 0; i < props.frames.length; i++) {
      const frame = props.frames[i];
      const p = age[IDS.photo[i]];
      const zoom = p < 1 ? Math.sin(Math.PI * clamp01(p)) : 0;
      frame.mesh.scale.setScalar(1 + 0.2 * zoom);
      frame.mesh.position.z = frame.home.z + 0.05 * zoom;
    }

    // 小精灵：没找到时躲在遮挡物后面，只露出帽尖或半个头；找到以后站起来（或探出身来），举起手挥一挥再放下
    for (let i = 0; i < props.elves.length; i++) {
      const elf = props.elves[i];
      if (!state.elves[i]) {
        elf.group.position.y = elf.base - elf.hide;
        elf.arm.rotation.z = 0;
        continue;
      }
      const e = age[IDS.elf[i]];
      elf.group.position.y = elf.base - elf.hide + (elf.hide + elf.rise) * easeOut(e / 0.45);
      const raise = easeOut(e / 0.4) * (1 - ease((e - 2.4) / 0.5));
      elf.arm.rotation.z = 2.3 * raise + (e > 0.4 && e < 2.4 ? Math.sin((e - 0.4) * 12) * 0.35 : 0);
    }

    // 门开一条缝，停一会儿再合上；门缝里的冷光落在地板上
    const opening = easeOut(age.door / 0.5) * (1 - ease((age.door - 3.6) / 0.8));
    room.door.rotation.y = 0.32 * opening;
    spill.material.opacity = 0.55 * opening;

    // 后来加的那些彩蛋怎么动；右墙和前墙上的那几样也是
    extras.update({ age, clock: clocks.fire, step, calm });
    walls.update({ age, clock: clocks.fire, step, calm, away: sides });

    for (const points of glows) points.uniforms.uTime.value = clocks.drift;
    view.update(clocks.drift, clocks.snow);
  }

  // 给检查脚本读的数字。drawCalls 是画面里看得见的网格、点集和面片的总数，不含投影和后期处理，是个估计值。
  function stats() {
    let objects = 0;
    let drawCalls = 0;
    scene.traverseVisible((object) => {
      objects += 1;
      if (object.isMesh || object.isPoints || object.isSprite) drawCalls += 1;
    });
    return { objects, spots: spots.length, found: found.size, drawCalls };
  }

  setNight('night');
  setAppearance('dark');
  load(null);
  frame(1.6);
  update(0.016, 0, {});

  return {
    scene,
    camera,
    target,
    limits,
    pickables,
    spots,
    // 四面墙此刻的状态（名字、离屋子中心多远、是不是正让开镜头藏着），以及每面墙上挂着哪些互动点。检查脚本用。
    get walls() {
      return Object.values(sides).map((side) => ({ name: side.name, away: side.away, spots: side.picks.map((pick) => pick.userData.spot) }));
    },
    // 可选的帮忙：房间里几块大的、不透明的东西。判定体本身是看不见的，射线会穿过前面的东西直接打到它。
    // 想让“藏在东西后面的互动点”必须点在露出来的部分才算数，就用射线对这些网格再测一次，近处有东西挡着就不算点到。
    // 挂在墙上的那几块（窗帘）只在那一面墙立着的时候才算数，所以这份名单会随着镜头变，每次用都重新读一遍。
    get occluders() {
      return occluders;
    },
    frame,
    setAppearance,
    setNight,
    setText,
    setPhotos,
    load,
    serialize,
    reset,
    hover,
    trigger,
    update,
    stats,
    // 可选：画面区域的像素比变了（比如换了画质）时调用，点状的火光和雪的大小才会跟着对。
    setPixelRatio,
  };
}
