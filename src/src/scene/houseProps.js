import * as THREE from 'three';
import { HALF, ball, stick, box, cyl, rbox, paint, merge, pose, put } from './houseKit.js';
import { glowTexture, rayTexture, stockingTexture, createClockFace, paperTexture, paintSign, paintPhoto, paintArtwork, SIGN_PIXELS } from './houseTextures.js';
import { createSnow } from './houseEffects.js';
import { ROOM, FIRE, TABLE_TOP, SIDEBOARD_TOP } from './houseRoom.js';

// 壁炉架上的小东西、小树和树下的礼物、桌上的可可和饼干、矮柜上的唱机、水晶球和信、墙上的相框和灯牌，
// 还有睡着的猫和三个藏起来的小精灵。
// 不动的零件照例放进桶里；每一样会动的东西自己成一个网格或一组，位置交给 house.js 去动。

export const NEON = '#ff6a7d';
export const STOCKINGS = [-3.93, -3.5, -3.07];
export const TREE = [-2.75, 0, -5.1];
export const STAR = [TREE[0], 2.32, TREE[2]];
// 猫蜷在扶手椅的坐垫上（x、y、z 是它身体中心的地板高度）。
export const CAT = [-1.12, 0.565, -1.16];
// 可可和饼干盘摆在矮桌靠左的那一段，桌子靠右的那一头留给一本摊开的书（在 houseExtras.js 里）。
export const COCOA = [-0.6, TABLE_TOP, -3.72];
export const COOKIES = [-0.14, TABLE_TOP, -3.78];
export const GLOBE = [1.68, SIDEBOARD_TOP, -5.68];
export const LETTER = [2.2, SIDEBOARD_TOP, -5.7];
export const RECORD = [1.08, SIDEBOARD_TOP, -5.62];
export const SIGN = [-0.74, 1.64];
export const PHOTOS = [-1.5, -0.74, 0.02];
export const BULBS = [[1.7, 1.1, 0.42], [1.7, 0.38, 0.32], [0.45, 1.5, 0.65], [0.75, 1.2, 1.8]];
export const GIFTS = [
  { at: [-2.17, 0, -4.41], size: [0.3, 0.24, 0.26], yaw: 0.3, paper: '#a8162a', ribbon: '#f1e7d6', toy: 'bear' },
  { at: [-2.83, 0, -4.2], size: [0.24, 0.2, 0.24], yaw: -0.5, paper: '#14523a', ribbon: '#f2d08a', toy: 'drum' },
  { at: [-1.93, 0, -5.03], size: [0.24, 0.34, 0.24], yaw: 0.9, paper: '#1d3557', ribbon: '#f6efe2', toy: 'robot' },
];
// 三个小精灵躲的地方：小树背后、唱机后面、柴堆后面。
// 镜头是从前上方往下看的，东西藏在遮挡物后面时，位置要算过才露得出一点：
// 躲在树后的那个贴着树影的边缘站着，露出半个头和帽尖；柴堆后面的那个蹲着只露帽尖，找到以后才探出头来。
// hide 是没找到时蹲下去的深度，rise 是找到以后往上探出来多少。
export const ELVES = [
  { at: [-2.4, 0, -5.82], yaw: 0.6, hide: 0, rise: 0 },
  // 唱机后面那个精灵只露出帽尖。判定范围放在帽尖上、比唱机的判定范围高一点，
  // 不然从镜头这边看过去，视线会先落进唱机的判定范围里。
  { at: [RECORD[0], SIDEBOARD_TOP, -5.9], yaw: 0.32, hide: 0.075, rise: 0, pick: [RECORD[0], SIDEBOARD_TOP + 0.235, -5.86] },
  { at: [-3.24, 0, -2.2], yaw: 0.9, hide: 0.1, rise: 0.22 },
];
const C = { brass: '#e6b34f', cream: '#f1e7d6', red: '#c8203c', leaf: '#1f5a35', black: '#1b1c22', walnut: '#5a371f', skin: '#f2c9a6' };

function canvasOf(width, height) {
  const sheet = document.createElement('canvas');
  sheet.width = width;
  sheet.height = height;
  return sheet;
}

function textureOf(sheet) {
  const texture = new THREE.CanvasTexture(sheet);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// 三只袜子。各自的侧面轮廓是袜口的宽度、袜腿、脚跟和袜尖连成的一条线，挤出厚度以后像一只塞饱了东西的袜子。
// 袜子里各藏着一样小东西，点一下就从袜口掉出来，落在炉前的石头地台上。
function stockings(kit) {
  const hangX = FIRE.face + 0.2;
  const top = FIRE.mantel;
  const socks = [];
  const shapes = [[1, 0], [-1, 1], [1, 2]];
  STOCKINGS.forEach((z, i) => {
    const [toe, index] = shapes[i];
    const shape = new THREE.Shape();
    const point = (x, y) => [x * toe, y];
    shape.moveTo(...point(-0.085, 0));
    shape.lineTo(...point(-0.085, -0.19));
    shape.quadraticCurveTo(...point(-0.085, -0.3), ...point(-0.02, -0.315));
    shape.lineTo(...point(0.095, -0.315));
    shape.quadraticCurveTo(...point(0.175, -0.315), ...point(0.175, -0.25));
    shape.quadraticCurveTo(...point(0.175, -0.2), ...point(0.105, -0.192));
    shape.lineTo(...point(0.045, -0.18));
    shape.quadraticCurveTo(...point(0.085, -0.16), ...point(0.085, -0.1));
    shape.lineTo(...point(0.085, 0));
    shape.closePath();
    // 袜子的面朝着屋里：挤出时的厚度落在 x 方向上，轮廓里的左右落在 z 方向上。
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 8 }).rotateY(HALF).translate(hangX, top, z);
    const sock = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: stockingTexture(index), roughness: 0.95, envMapIntensity: 0.1 }));
    sock.castShadow = false;
    sock.receiveShadow = true;
    socks.push(sock);
    // 袜口翻边、脚跟和袜尖是另一种颜色
    kit.add('cloth', rbox(0.105, 0.07, 0.2, 0.025, hangX, top - 0.018, z), index === 1 ? C.cream : '#fbf6ec');
    const patch = index === 1 ? C.red : C.leaf;
    kit.add('cloth', ball(0.034, 0.036, 0.04, hangX, top - 0.255, z - toe * 0.145, 8, 6), patch);
    kit.add('cloth', ball(0.034, 0.03, 0.036, hangX, top - 0.285, z + toe * 0.05, 8, 6), patch);
  });

  // 拐杖糖：一根弯出钩子的管子，红白相间。平放在地台上，所以钩子是在水平面里弯的。
  const hook = [new THREE.Vector3(0, 0.014, -0.09), new THREE.Vector3(0, 0.014, 0.025)];
  for (let k = 0; k <= 8; k++) {
    const angle = (k / 8) * Math.PI;
    hook.push(new THREE.Vector3(0.045 - 0.045 * Math.cos(angle), 0.014, 0.065 + 0.045 * Math.sin(angle)));
  }
  const cane = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hook), 44, 0.012, 7);
  const stripes = new Float32Array(cane.attributes.uv.count * 3);
  for (let i = 0; i < cane.attributes.uv.count; i++) stripes.set(Math.floor(cane.attributes.uv.getX(i) * 10) % 2 ? [0.96, 0.93, 0.86] : [0.72, 0.02, 0.05], i * 3);
  cane.setAttribute('color', new THREE.BufferAttribute(stripes, 3));
  const orange = [
    paint(ball(0.05, 0.047, 0.05, 0, 0.047, 0, 14, 9), '#ef8a24'),
    paint(ball(0.021, 0.005, 0.011, 0.014, 0.094, 0.006, 7, 4), '#2f7a48'),
    paint(cyl(0.004, 0.005, 0.014, 0, 0.097, 0, 5), '#5a3a24'),
  ];
  const spinningTop = [
    paint(new THREE.ConeGeometry(0.04, 0.075, 14).rotateX(Math.PI).translate(0, 0.038, 0), C.red),
    paint(ball(0.038, 0.022, 0.038, 0, 0.083, 0, 12, 7), C.cream),
    paint(cyl(0.005, 0.005, 0.036, 0, 0.111, 0, 5), C.red),
  ];
  // 落点在炉前地毯离火远的那一半上。太靠近炉子的话，这么小的东西会被火光盖住，看不出来。
  const restX = FIRE.face + 1.08;
  const items = [cane, ...[orange, spinningTop].map((parts) => merge(parts))].map((geometry, i) => {
    const mesh = new THREE.Mesh(geometry.index ? geometry.toNonIndexed() : geometry, kit.materials.gloss);
    mesh.visible = false;
    mesh.receiveShadow = true;
    return { mesh, from: [hangX, top - 0.05, STOCKINGS[i]], rest: [restX, 0.018, STOCKINGS[i]] };
  });
  return { socks, items };
}

function candles(kit, flames, wicks) {
  const [x, y, z] = [FIRE.face + 0.1, FIRE.mantel, -4.07];
  kit.add('metal', cyl(0.08, 0.086, 0.01, x, y + 0.005, z, 16), C.brass);
  const list = [[-0.036, 0.2, '#f4ead6'], [0.036, 0.26, C.red], [0, 0.15, '#f4ead6']];
  list.forEach(([offset, height, color], i) => {
    const cx = x + (i === 2 ? 0.018 : 0);
    const cz = z + offset;
    kit.add('metal', cyl(0.02, 0.025, 0.02, cx, y + 0.02, cz, 10), C.brass);
    kit.add('gloss', cyl(0.014, 0.015, height, cx, y + 0.03 + height / 2, cz, 12), color);
    kit.add('gloss', cyl(0.0015, 0.0015, 0.014, cx, y + 0.037 + height, cz, 4), '#2a1a10');
    flames.push({ position: [cx, y + 0.043 + height, cz], width: 0.03, height: 0.07 + i * 0.008, phase: i * 0.37 });
    wicks.push([cx, y + 0.05 + height, cz]);
  });
}

// 座钟：木壳的顶是半圆的，钟面朝着屋里。指针和刻度画在同一张钟面贴图上，走针的时候重画一遍，
// 这样整座钟只多画一个面。turn 是分针从十二点起一共转过的圈数。
function clock(kit) {
  const [x, y, z] = [FIRE.face + 0.1, FIRE.mantel, -3.58];
  const shape = new THREE.Shape();
  shape.moveTo(-0.1, 0);
  shape.lineTo(0.1, 0);
  shape.lineTo(0.1, 0.15);
  shape.absarc(0, 0.15, 0.1, 0, Math.PI, false);
  shape.closePath();
  const parts = [paint(new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 }).rotateY(HALF), C.walnut)];
  for (const side of [-1, 1]) parts.push(paint(box(0.07, 0.014, 0.03, 0, 0.007, side * 0.062), C.walnut));
  parts.push(paint(ball(0.015, 0.015, 0.015, 0, 0.268, 0, 8, 6), C.brass));
  parts.push(paint(box(0.004, 0.085, 0.1, 0.05, 0.072, 0), '#1c1410'));
  parts.push(paint(cyl(0.016, 0.016, 0.004, 0.054, 0.066, 0, 12).rotateZ(HALF), C.brass));
  kit.add('wood', merge(put(parts, pose(x - 0.05, y + 0.012, z))));
  const face = createClockFace();
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.072, 28).rotateY(HALF), new THREE.MeshStandardMaterial({ map: face.texture, roughness: 0.6 }));
  dial.position.set(x + 0.05, y + 0.162, z);
  return { dial, paint: face.paint, turn: 0, shown: 0 };
}

// 胡桃夹子兵的零件。它点了会敬礼，右臂要抬起来，所以右臂和身体分开，各自成一个网格（在 houseExtras.js 里装起来）。
// 两样都以脚底为原点，面朝 +z。
export function nutcrackerParts() {
  const parts = [];
  const add = (geometry, color) => parts.push(paint(geometry, color));
  for (const side of [-1, 1]) {
    add(box(0.055, 0.045, 0.075, side * 0.03, 0.0225, 0.012), C.black);
    add(box(0.04, 0.085, 0.045, side * 0.03, 0.0875, 0), '#2b4f8f');
  }
  add(box(0.1, 0.13, 0.075, 0, 0.195, 0), C.red);
  add(box(0.102, 0.02, 0.077, 0, 0.152, 0), C.black);
  for (const side of [-1, 1]) add(box(0.012, 0.13, 0.004, side * 0.022, 0.195, 0.0395), C.cream);
  for (const y of [0.2, 0.235]) add(ball(0.006, 0.006, 0.004, 0, y, 0.042, 6, 4), C.brass);
  // 左臂垂在身边
  add(stick([-0.058, 0.245, 0], [-0.085, 0.17, 0.012], 0.016, 0.014, 7), C.red);
  add(ball(0.016, 0.016, 0.016, -0.086, 0.163, 0.013, 7, 5), C.cream);
  add(box(0.078, 0.03, 0.068, 0, 0.272, 0), '#f4f4f6');
  add(box(0.072, 0.068, 0.062, 0, 0.312, 0), C.skin);
  add(box(0.074, 0.04, 0.012, 0, 0.294, 0.034), '#f4f4f6');
  add(box(0.04, 0.014, 0.006, 0, 0.312, 0.0335), '#8c2a1e');
  for (const side of [-1, 1]) add(ball(0.006, 0.007, 0.004, side * 0.018, 0.328, 0.032, 6, 4), C.black);
  add(box(0.076, 0.095, 0.072, 0, 0.392, -0.004), C.black);
  add(box(0.08, 0.016, 0.076, 0, 0.35, -0.004), C.brass);
  add(box(0.07, 0.008, 0.03, 0, 0.352, 0.045), C.black);
  return parts;
}

// 胡桃夹子兵的右臂：以肩膀为原点，没抬起来的时候垂在身边。
export function nutcrackerArm() {
  return [paint(stick([0, 0, 0], [0.027, -0.075, 0.012], 0.016, 0.014, 7), C.red), paint(ball(0.016, 0.016, 0.016, 0.028, -0.082, 0.013, 7, 5), C.cream)];
}

// 一棵小圣诞树：树干外面一层一层轮生的枝条。每一层下面是背光的深绿，上面受光，外侧朝上的地方积着雪。
function tree(kit, lights) {
  const [x, , z] = TREE;
  const profile = [new THREE.Vector2(0.05, 0.2)];
  const tiers = [];
  for (let k = 0; k < 5; k++) {
    const base = 0.34 + k * 0.38;
    const radius = 0.74 * (1 - k * 0.2);
    const tip = base - 0.15;
    tiers.push({ base, radius, tip });
    profile.push(new THREE.Vector2(0.05, base), new THREE.Vector2(radius * 0.55, tip + 0.05), new THREE.Vector2(radius, tip));
    profile.push(new THREE.Vector2(radius * 0.72, tip + 0.13), new THREE.Vector2(radius * 0.36, base + 0.11), new THREE.Vector2(0.05, base + 0.21));
  }
  profile.push(new THREE.Vector2(0.012, 2.14));
  const geometry = new THREE.LatheGeometry(profile, 44);
  // 枝条的边缘不是整齐的圆：按角度把每个顶点往外或往里推一点
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const px = position.getX(i);
    const pz = position.getZ(i);
    const radius = Math.hypot(px, pz);
    if (radius < 0.12) continue;
    const angle = Math.atan2(pz, px);
    const reach = 1 + 0.07 * Math.sin(angle * 6.3 + radius * 9) + 0.045 * Math.sin(angle * 11 + radius * 17);
    position.setXYZ(i, px * reach, position.getY(i), pz * reach);
  }
  geometry.computeVertexNormals();
  const dark = new THREE.Color('#0b3a22');
  const light = new THREE.Color('#1c7a45');
  const snow = new THREE.Color('#e6edf8');
  const color = new THREE.Color();
  kit.add('pine', geometry.translate(x, 0, z), (px, py, pz, nx, ny) => {
    color.copy(dark).lerp(light, THREE.MathUtils.clamp(ny * 0.9 + 0.35, 0, 1));
    const dust = THREE.MathUtils.smoothstep(ny, 0.3, 0.85) * THREE.MathUtils.smoothstep(Math.hypot(px, pz), 0.25, 0.6);
    return color.lerp(snow, dust * 0.55);
  });
  kit.add('wood', cyl(0.045, 0.07, 0.3, x, 0.15, z, 8), '#4a2f1f');
  // 树下的裙边：红布，外圈一道奶白色的边
  const skirt = [[0.8, 0], [0.78, 0.026], [0.3, 0.046], [0.07, 0.05]].map(([radius, height]) => new THREE.Vector2(radius, height));
  kit.add('cloth', new THREE.LatheGeometry(skirt, 36).translate(x, 0, z), (px, py, pz) => (Math.hypot(px, pz) > 0.755 ? C.cream : C.red));

  // 挂在枝条上的彩球和一串小彩灯
  const paints = [C.red, '#f2d08a', '#bfe4ff', C.red, '#f6efe2'];
  let ornament = 0;
  for (let k = 0; k < 4; k++) {
    const { base, radius, tip } = tiers[k];
    const count = [5, 4, 3, 3][k];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + k * 0.9;
      const reach = radius * (0.58 + (i % 2) * 0.2);
      kit.add('gloss', ball(0.046, 0.046, 0.046, x + Math.cos(angle) * reach, THREE.MathUtils.lerp(tip, base + 0.11, 1 - reach / radius) + 0.045, z + Math.sin(angle) * reach, 12, 8), paints[ornament++ % paints.length]);
    }
  }
  const perTier = [9, 8, 7, 6, 5];
  tiers.forEach(({ radius, tip }, k) => {
    for (let i = 0; i < perTier[k]; i++) {
      const angle = (i / perTier[k]) * Math.PI * 2 + k * 0.7;
      const reach = radius * (0.84 + (i % 2) * 0.08);
      lights.push({ position: [x + Math.cos(angle) * reach, tip + 0.075, z + Math.sin(angle) * reach], color: BULBS[(k * 3 + i) % BULBS.length].map((value) => value * 0.8), size: 0.5, phase: i * 0.31 + k });
    }
  });
}

// 五角星的截面，挤出后带倒角，做法和树下那棵大树顶上的星一样。
function starGeometry(outer, inner, depth) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) shape.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    else shape.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.01, bevelSegments: 2 }).center();
}

// 树顶的星：金星本体、一圈柔光、四射的光芒。
function treeStar() {
  const pivot = new THREE.Group();
  pivot.position.set(...STAR);
  const material = new THREE.MeshStandardMaterial({ color: '#ffd98a', emissive: '#ffae2e', emissiveIntensity: 1.05, metalness: 0.5, roughness: 0.32 });
  const body = new THREE.Mesh(starGeometry(0.15, 0.064, 0.04), material);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(128, 0.16, 3), color: new THREE.Color(0.3, 0.2, 0.07), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  halo.scale.setScalar(0.5);
  const beams = new THREE.Sprite(new THREE.SpriteMaterial({ map: rayTexture(), color: new THREE.Color(0.34, 0.23, 0.09), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  beams.scale.setScalar(0.95);
  pivot.add(body, halo, beams);
  return { pivot, body, material, halo, beams };
}

// 三件礼物：盒身不动，盒盖绕着后面那条上边翻开，玩具从盒子里弹出来，站在盒口上。
function gifts(kit) {
  return GIFTS.map(({ at, size: [w, h, d], yaw, paper, ribbon, toy }) => {
    const band = Math.min(w, d) * 0.16;
    const body = [
      paint(box(w, h - 0.045, d, 0, (h - 0.045) / 2, 0), paper),
      paint(box(w + 0.006, h - 0.045, band, 0, (h - 0.045) / 2, 0), ribbon),
      paint(box(band, h - 0.045, d + 0.006, 0, (h - 0.045) / 2, 0), ribbon),
    ];
    kit.add('gloss', merge(put(body, pose(...at, yaw))));
    // 盒盖这一组的原点在盒子后面那条上边上
    const lid = new THREE.Group();
    lid.position.set(at[0] - Math.sin(yaw) * (d / 2), h - 0.045, at[2] - Math.cos(yaw) * (d / 2));
    lid.rotation.y = yaw;
    const cap = [
      paint(box(w + 0.022, 0.05, d + 0.022, 0, 0.025, d / 2), paper),
      paint(box(w + 0.028, 0.054, band, 0, 0.025, d / 2), ribbon),
      paint(ball(0.03, 0.018, 0.02).rotateZ(0.6).translate(-0.024, 0.062, d / 2), ribbon),
      paint(ball(0.03, 0.018, 0.02).rotateZ(-0.6).translate(0.024, 0.062, d / 2), ribbon),
      paint(ball(0.013, 0.013, 0.013, 0, 0.062, d / 2, 7, 5), ribbon),
    ];
    lid.add(kit.mesh('gloss', cap, false));
    // 玩具先缩成一个小点藏在盒子里，打开时再弹出来
    const pop = new THREE.Group();
    pop.position.set(at[0], h - 0.04, at[2]);
    pop.rotation.y = yaw + 0.4;
    pop.scale.setScalar(0.01);
    pop.add(kit.mesh('gloss', TOYS[toy]()));
    return { lid, pop, h };
  });
}

// 礼物里弹出来的三样玩具。都以脚底为原点，面朝 +z。
const TOYS = {
  // 小熊
  bear() {
    const fur = '#a8683a';
    const parts = [paint(ball(0.07, 0.08, 0.06, 0, 0.088, 0, 12, 8), fur), paint(ball(0.062, 0.06, 0.058, 0, 0.19, 0, 12, 8), fur)];
    for (const side of [-1, 1]) {
      parts.push(paint(ball(0.022, 0.022, 0.014, side * 0.046, 0.238, -0.004, 8, 5), fur));
      parts.push(paint(ball(0.028, 0.036, 0.03, side * 0.072, 0.1, 0.012, 8, 5), fur));
      parts.push(paint(ball(0.034, 0.026, 0.04, side * 0.04, 0.026, 0.03, 8, 5), fur));
      parts.push(paint(ball(0.006, 0.007, 0.005, side * 0.022, 0.202, 0.052, 6, 4), C.black));
    }
    parts.push(paint(ball(0.03, 0.022, 0.024, 0, 0.172, 0.05, 8, 5), '#d9a877'), paint(ball(0.009, 0.007, 0.007, 0, 0.182, 0.072, 6, 4), C.black));
    return parts;
  },
  // 小鼓，上面架着两根鼓槌
  drum() {
    return [
      paint(cyl(0.07, 0.07, 0.09, 0, 0.055, 0, 18), (x, y, z, nx, ny) => (Math.abs(ny) > 0.8 ? C.cream : C.red)),
      paint(cyl(0.073, 0.073, 0.008, 0, 0.098, 0, 18), C.brass),
      paint(cyl(0.073, 0.073, 0.008, 0, 0.012, 0, 18), C.brass),
      paint(stick([-0.05, 0.106, -0.04], [0.05, 0.116, 0.04], 0.005, 0.005, 5), '#e0b070'),
      paint(stick([-0.05, 0.116, 0.04], [0.05, 0.106, -0.04], 0.005, 0.005, 5), '#e0b070'),
      paint(ball(0.009, 0.009, 0.009, 0.05, 0.116, 0.04, 6, 4), '#e0b070'),
      paint(ball(0.009, 0.009, 0.009, 0.05, 0.106, -0.04, 6, 4), '#e0b070'),
    ];
  },
  // 机器人：银灰色的身体，蓝色的眼睛，头顶一根天线
  robot() {
    const parts = [paint(box(0.11, 0.12, 0.075, 0, 0.14, 0), '#b9c2cf'), paint(box(0.085, 0.072, 0.07, 0, 0.24, 0), '#b9c2cf')];
    for (const side of [-1, 1]) {
      parts.push(paint(box(0.03, 0.075, 0.04, side * 0.028, 0.038, 0), '#6f7a8a'));
      parts.push(paint(stick([side * 0.062, 0.185, 0], [side * 0.088, 0.1, 0.012], 0.011, 0.009, 6), '#6f7a8a'));
      parts.push(paint(ball(0.014, 0.014, 0.014, side * 0.09, 0.092, 0.013, 6, 4), C.red));
      parts.push(paint(ball(0.011, 0.011, 0.006, side * 0.021, 0.248, 0.036, 7, 5), '#3fd8ff'));
    }
    parts.push(paint(box(0.05, 0.02, 0.006, 0, 0.222, 0.037), '#2b3240'));
    parts.push(paint(ball(0.012, 0.012, 0.006, 0, 0.16, 0.039, 7, 5), C.red));
    parts.push(paint(cyl(0.003, 0.003, 0.05, 0, 0.3, 0, 5), '#6f7a8a'));
    parts.push(paint(ball(0.012, 0.012, 0.012, 0, 0.33, 0, 7, 5), C.red));
    return parts;
  },
};

// 一杯热可可：红色的杯子，里面是奶泡，上面浮着一颗棉花糖。
function cocoa(kit) {
  const [x, y, z] = COCOA;
  kit.add('gloss', merge([
    paint(cyl(0.046, 0.04, 0.095, x, y + 0.0475, z, 18), C.red),
    paint(cyl(0.038, 0.038, 0.004, x, y + 0.089, z, 16), '#4a2814'),
    paint(cyl(0.03, 0.03, 0.003, x, y + 0.092, z, 14), '#f3e3c6'),
    paint(rbox(0.024, 0.017, 0.024, 0.006, x + 0.009, y + 0.099, z - 0.007), '#fbf6ee'),
    paint(new THREE.TorusGeometry(0.028, 0.008, 6, 14).translate(x + 0.056, y + 0.05, z), C.red),
  ]));
}

// 一盘姜饼：五块饼干画在一个实例化网格里，只画一次。每吃掉一块，画的块数就少一块；吃完后盘子上立起一张字条。
function cookies(kit) {
  const [x, y, z] = COOKIES;
  kit.add('gloss', paint(cyl(0.135, 0.112, 0.014, x, y + 0.007, z, 28), (px, py, pz) => (Math.hypot(px - x, pz - z) > 0.122 ? C.red : C.cream)));
  // 中间那块叠在最上面，最先被拿走，所以排在最后
  const spots = [];
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2;
    spots.push([Math.cos(angle) * 0.062, 0.02, Math.sin(angle) * 0.062]);
  }
  spots.push([0, 0.036, 0]);
  const parts = [paint(cyl(0.036, 0.036, 0.012, 0, 0, 0, 16), (px, py, pz, nx, ny) => (Math.abs(ny) > 0.5 ? '#a3622f' : '#6e3c18'))];
  for (const [ix, iz] of [[-0.012, 0.008], [0.013, 0.006], [0, -0.013]]) parts.push(paint(ball(0.005, 0.003, 0.005, ix, 0.0065, iz, 6, 4), '#f6efe2'));
  const shape = kit.mesh('gloss', parts);
  const plate = new THREE.InstancedMesh(shape.geometry, shape.material, spots.length);
  const matrix = new THREE.Matrix4();
  spots.forEach(([dx, height, dz], i) => {
    matrix.makeTranslation(x + dx, y + height, z + dz);
    plate.setMatrixAt(i, matrix);
  });
  // 字条是一张对折起来立着的纸。前后两面各是一个只画正面的面，合在一个网格里。
  const sheet = new THREE.PlaneGeometry(0.1, 0.062).translate(0, 0.031, 0);
  const note = new THREE.Mesh(merge([sheet.clone().rotateX(-0.2).translate(0, 0, 0.0064), sheet.rotateY(Math.PI).rotateX(0.2).translate(0, 0, -0.0064)]), new THREE.MeshStandardMaterial({ map: paperTexture(256, 160, false), roughness: 0.9 }));
  note.position.set(x, y + 0.014, z);
  note.visible = false;
  return { plate, note };
}

// 水晶球：红色的瓷底座，玻璃球里是一座小房子和几棵小松树。摇一摇，球里下起雪。
function globe(kit) {
  const group = new THREE.Group();
  group.position.set(...GLOBE);
  const base = [new THREE.Vector2(0.1, 0), new THREE.Vector2(0.105, 0.012), new THREE.Vector2(0.092, 0.045), new THREE.Vector2(0.072, 0.072)];
  const parts = [paint(new THREE.LatheGeometry(base, 24), C.red), paint(cyl(0.104, 0.104, 0.006, 0, 0.072, 0, 24), '#f1d6a4')];
  parts.push(paint(ball(0.088, 0.022, 0.088, 0, 0.082, 0, 16, 8), '#f4f7ff'));
  parts.push(paint(box(0.05, 0.04, 0.042, -0.016, 0.108, 0.004), '#f1e3c8'));
  parts.push(paint(new THREE.ConeGeometry(0.042, 0.034, 4).rotateY(Math.PI / 4).translate(-0.016, 0.145, 0.004), '#b3203a'));
  parts.push(paint(box(0.012, 0.014, 0.002, -0.016, 0.108, 0.026), '#ffd27a'));
  for (const [dx, dz, tall] of [[0.045, 0.02, 0.062], [0.034, -0.04, 0.05], [-0.052, -0.038, 0.046]]) {
    parts.push(paint(cyl(0.004, 0.005, 0.014, dx, 0.1, dz, 5), '#4a2f1f'));
    parts.push(paint(new THREE.ConeGeometry(0.02, tall, 8).translate(dx, 0.107 + tall / 2, dz), C.leaf));
  }
  group.add(kit.mesh('gloss', parts, true));
  // 玻璃只画正面：从外面看进去，球里的东西照常能看见
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.105, 28, 18), new THREE.MeshPhysicalMaterial({ color: '#dff1ff', transparent: true, opacity: 0.19, roughness: 0.04, metalness: 0, envMapIntensity: 1.6, depthWrite: false }));
  glass.position.y = 0.158;
  glass.renderOrder = 3;
  const snow = createSnow([0, 0.158, 0], [0.086, 0.084, 0.086], 120, { alpha: 0, scale: 15, seed: 8, round: true });
  snow.points.renderOrder = 4;
  group.add(glass, snow.points);
  return { group, snow, home: group.position.clone() };
}

function letter(kit) {
  const [x, y, z] = LETTER;
  kit.add('cloth', box(0.2, 0.008, 0.14, x, y + 0.004, z), '#f4ecda');
  kit.add('cloth', box(0.2, 0.002, 0.07, x, y + 0.009, z - 0.035), '#ece1c9');
  kit.add('gloss', cyl(0.017, 0.017, 0.005, x, y + 0.0125, z + 0.045, 14), C.red);
  // 信纸以下边为轴：平放时压在信封上，抽出来时绕着这条边立起来
  const pivot = new THREE.Group();
  pivot.position.set(x, y + 0.0105, z + 0.068);
  pivot.add(new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.2).translate(0, 0.1, 0).rotateX(-HALF), new THREE.MeshStandardMaterial({ map: paperTexture(256, 320), roughness: 0.9, envMapIntensity: 0.2 })));
  return pivot;
}

function recordPlayer(kit) {
  const [x, y, z] = RECORD;
  kit.add('wood', merge([paint(rbox(0.46, 0.11, 0.38, 0.012, x, y + 0.055, z), '#7a5230'), paint(box(0.42, 0.008, 0.34, x, y + 0.114, z), '#26221f')]));
  kit.add('metal', merge(put([
    paint(ball(0.014, 0.014, 0.014, 0, 0.008, 0, 8, 6), C.brass),
    paint(stick([0, 0.014, 0], [-0.085, 0.02, 0.11], 0.005, 0.004, 5), '#c9ced6'),
    paint(box(0.014, 0.012, 0.026, -0.088, 0.014, 0.12), C.black),
  ], pose(x + 0.17, y + 0.118, z - 0.12))));
  // 唱片自己成一个网格，播放时绕着竖轴转
  const disc = kit.mesh('gloss', [paint(cyl(0.154, 0.154, 0.008, 0, -0.001, 0, 32), '#c9ced6'), paint(cyl(0.15, 0.15, 0.01, 0, 0.001, 0, 32), '#1a1a1e'), paint(cyl(0.05, 0.05, 0.003, 0, 0.007, 0, 20), C.red), paint(cyl(0.003, 0.003, 0.016, 0, 0.007, 0, 5), '#c9ced6')]);
  disc.position.set(x - 0.05, y + 0.123, z + 0.02);
  return disc;
}

function photosAndSign(kit) {
  const wall = ROOM.back;
  const frames = PHOTOS.map((x, index) => {
    const y = 2.36;
    const parts = [];
    for (const side of [-1, 1]) {
      parts.push(paint(box(0.045, 0.72, 0.035, x + side * 0.2725, y, wall + 0.0325), C.walnut));
      parts.push(paint(box(0.59, 0.045, 0.035, x, y + side * 0.3375, wall + 0.0325), C.walnut));
    }
    kit.add('wood', merge(parts));
    const sheet = canvasOf(256, 320);
    paintArtwork(sheet, index);
    const texture = textureOf(sheet);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.63), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.5, envMapIntensity: 0.5 }));
    mesh.position.set(x, y, wall + 0.046);
    return { mesh, sheet, texture, home: mesh.position.clone() };
  });

  // 灯牌：一块深色的底板，上面是发着光的霓虹字。字只有一块画布，改字时就在这块画布上重画。
  const [sx, sy] = SIGN;
  kit.add('gloss', rbox(2.2, 0.7, 0.045, 0.02, sx, sy, wall + 0.07), '#1b1e27');
  for (const side of [-1, 1]) kit.add('wood', box(0.08, 0.08, 0.05, sx + side * 0.8, sy, wall + 0.025), '#2a1a10');
  const sheet = canvasOf(...SIGN_PIXELS);
  paintSign(sheet, '', NEON);
  const texture = textureOf(sheet);
  // 颜色是黑的，灯光照不出它的亮度；亮度全部来自自发光，倍数大于 1，辉光会把字点亮。
  const material = new THREE.MeshStandardMaterial({ map: texture, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.95, color: 0x000000, transparent: true, roughness: 1, depthWrite: false });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.59), material);
  sign.position.set(sx, sy, wall + 0.1);
  sign.renderOrder = 2;
  return { frames, sign, sheet, texture, material };
}

// 一只蜷成一团睡觉的橘猫。身体、头和尾巴各成一个网格：呼吸时身体轻轻起伏，醒来时抬头、伸懒腰、甩尾巴。
function cat(kit) {
  const group = new THREE.Group();
  group.position.set(...CAT);
  group.rotation.y = -0.6;
  const fur = new THREE.Color('#b3b9c6');
  const stripe = new THREE.Color('#6f7686');
  const pale = new THREE.Color('#f6f5f1');
  const color = new THREE.Color();
  const body = kit.mesh('gloss', [
    paint(ball(0.215, 0.1, 0.18, 0, 0.105, 0, 22, 12), (x, y, z, nx, ny) => color.copy(fur).lerp(stripe, Math.sin(Math.atan2(z, x) * 7) > 0.25 && ny > 0.15 ? 0.85 : 0)),
    paint(ball(0.036, 0.022, 0.046, 0.06, 0.026, 0.125, 8, 5), pale),
    paint(ball(0.036, 0.022, 0.046, 0.128, 0.026, 0.118, 8, 5), pale),
  ], true);
  const head = new THREE.Group();
  head.position.set(0.15, 0.128, 0.1);
  const parts = [paint(ball(0.086, 0.077, 0.08, 0, 0, 0, 16, 10), fur)];
  for (const side of [-1, 1]) {
    parts.push(paint(new THREE.ConeGeometry(0.027, 0.048, 6).rotateZ(-side * 0.32).translate(side * 0.045, 0.062, -0.008), fur));
    parts.push(paint(new THREE.ConeGeometry(0.015, 0.03, 6).rotateZ(-side * 0.32).translate(side * 0.045, 0.06, 0.001), '#e39aa6'));
    parts.push(paint(ball(0.012, 0.009, 0.005, side * 0.032, 0.07, 0.063, 7, 4), '#ef9aa4'));
    // 闭着的眼睛是两条细细的线
    parts.push(paint(box(0.027, 0.0045, 0.005, side * 0.03, 0.013, 0.065).rotateZ(side * 0.2), '#3a2416'));
  }
  parts.push(paint(ball(0.032, 0.022, 0.026, 0, -0.022, 0.056, 9, 6), pale));
  parts.push(paint(ball(0.01, 0.007, 0.007, 0, -0.012, 0.081, 6, 4), '#e3899a'));
  head.add(kit.mesh('gloss', parts, true));
  // 睁开的眼睛平时缩成一个看不见的小点，醒来时才放大
  const eyes = kit.mesh('gloss', [paint(ball(0.011, 0.012, 0.006, -0.03, 0.013, 0.066, 8, 5), '#3f7a2e'), paint(ball(0.011, 0.012, 0.006, 0.03, 0.013, 0.066, 8, 5), '#3f7a2e')]);
  eyes.scale.setScalar(0.01);
  head.add(eyes);
  // 尾巴从身后绕过来，尖子搭在脸旁边
  const path = [[-0.17, 0.07, -0.05], [-0.215, 0.045, 0.07], [-0.12, 0.04, 0.165], [0.05, 0.04, 0.2], [0.17, 0.045, 0.155], [0.215, 0.05, 0.075]].map((point) => new THREE.Vector3(...point));
  const tail = kit.mesh('gloss', paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 36, 0.02, 7), (x, y, z) => color.copy(fur).lerp(stripe, Math.sin(z * 150) > 0.3 ? 0.7 : 0)), true);
  group.add(body, head, tail);
  return { group, body, head, tail, eyes, home: head.position.clone() };
}

// 小精灵：绿上衣、红帽子、红脸蛋，尖尖的帽子顶上一个绒球。右臂单独成一个网格，找到它时举起来挥。
function elf(kit, coat) {
  const parts = [];
  const add = (geometry, color) => parts.push(paint(geometry, color));
  for (const side of [-1, 1]) {
    add(ball(0.02, 0.013, 0.034, side * 0.022, 0.013, 0.012, 8, 5), C.black);
    add(cyl(0.011, 0.011, 0.05, side * 0.022, 0.043, 0, 6), C.red);
  }
  add(cyl(0.046, 0.066, 0.115, 0, 0.122, 0, 14), coat);
  add(cyl(0.068, 0.068, 0.016, 0, 0.082, 0, 14), C.black);
  add(box(0.02, 0.02, 0.008, 0, 0.082, 0.066), C.brass);
  add(cyl(0.05, 0.046, 0.016, 0, 0.172, 0, 14), '#f6efe2');
  add(ball(0.05, 0.048, 0.048, 0, 0.2, 0, 16, 10), C.skin);
  for (const side of [-1, 1]) {
    add(ball(0.018, 0.014, 0.01, side * 0.05, 0.198, 0, 7, 5), C.skin);
    add(ball(0.007, 0.008, 0.005, side * 0.019, 0.207, 0.045, 6, 4), C.black);
    add(ball(0.012, 0.009, 0.005, side * 0.031, 0.188, 0.04, 7, 4), '#ef9aa4');
  }
  add(ball(0.007, 0.006, 0.008, 0, 0.196, 0.049, 6, 4), C.skin);
  add(cyl(0.054, 0.054, 0.02, 0, 0.238, 0, 14), '#f6efe2');
  // 帽子往后歪一点
  add(new THREE.ConeGeometry(0.05, 0.15, 14).rotateX(-0.2).translate(0, 0.315, -0.012), C.red);
  add(ball(0.02, 0.02, 0.02, 0, 0.388, -0.027, 8, 6), '#f6efe2');
  add(stick([-0.05, 0.165, 0], [-0.07, 0.1, 0.025], 0.012, 0.01, 6), coat);
  add(ball(0.013, 0.013, 0.013, -0.071, 0.096, 0.027, 7, 5), C.red);
  const arm = new THREE.Group();
  arm.position.set(0.05, 0.165, 0);
  arm.add(kit.mesh('gloss', [paint(stick([0, 0, 0], [0.035, -0.065, 0.02], 0.012, 0.01, 6), coat), paint(ball(0.013, 0.013, 0.013, 0.036, -0.069, 0.022, 7, 5), C.red)]));
  return { parts, arm };
}

export function buildProps(kit, room) {
  const refs = {};
  // 袜子、蜡烛和座钟都在壁炉架上，相框和灯牌挂在后墙上：它们不动的零件跟着那面墙一起合并，墙藏起来时一起藏。
  refs.stockings = stockings(kit.scope('left'));
  refs.flameTips = [];
  refs.wicks = [];
  candles(kit.scope('left'), refs.flameTips, refs.wicks);
  refs.clock = clock(kit.scope('left'));
  // 壁炉架上的胡桃夹子兵在 houseExtras.js 里装（它点了会敬礼）。
  // 小树、树下的礼物和树顶的星靠着后墙，它们不动的零件归后墙那一套桶，墙让开的时候跟着一起让开；
  // 树上那串小彩灯也一样，记在后墙的灯泡里。
  tree(kit.scope('back'), room.hanging.back);
  refs.star = treeStar();
  refs.gifts = gifts(kit.scope('back'));
  cocoa(kit);
  refs.cookies = cookies(kit);
  // 水晶球、信和唱机都摆在矮柜上，矮柜靠着后墙，它们也归后墙。
  refs.globe = globe(kit.scope('back'));
  refs.letter = letter(kit.scope('back'));
  refs.disc = recordPlayer(kit.scope('back'));
  Object.assign(refs, photosAndSign(kit.scope('back')));
  refs.cat = cat(kit);
  refs.elves = ELVES.map((place, index) => {
    const { parts, arm } = elf(kit, ['#2f6b4a', '#1f6a8f', '#b5542c'][index]);
    const group = new THREE.Group();
    group.position.set(place.at[0], place.at[1] - place.hide, place.at[2]);
    group.rotation.y = place.yaw;
    group.add(kit.mesh('gloss', parts, false), arm);
    return { group, arm, base: place.at[1], hide: place.hide, rise: place.rise, side: ['back', 'back', 'left'][index] };
  });
  return refs;
}
