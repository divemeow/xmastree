import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { snowHeight, snowNormal, snowPatch, getShadeMaterial } from './ground.js';
import { createGlowPoints } from './glowPoints.js';
import { glowTexture, puffTexture, printTexture } from './textures.js';

// 树下摆件：雪人、驯鹿、小木屋和两盏路灯。
// 几何体和材质都在工厂函数里一次建好，同一种材质的零件合并成一个网格；
// 开关某个摆件只是切换它所在小组的 visible，不销毁也不重建。

const UP = new THREE.Vector3(0, 1, 0);
const HALF = Math.PI / 2;
const LAMP_POWER = 1.6;
const LAMP_GLOW = 1.25;
const TAIL_REST = -0.42;

// 单位球拉成椭球，再移到 (x, y, z)。
function ball(rx, ry, rz, x = 0, y = 0, z = 0, sides = 10, rings = 7) {
  return new THREE.SphereGeometry(1, sides, rings).scale(rx, ry, rz).translate(x, y, z);
}

// 窗外墙上那一片暖光的贴图：由亮到透明的圆形渐变，中间留给窗户的位置是透明的。
// 用画布现画，不引用任何外部图片。
function windowGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,0.4)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.32)');
  gradient.addColorStop(0.72, 'rgba(255,255,255,0.11)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  ctx.clearRect(27, 27, 74, 74);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// 椭球面上的一点：a 是方位角（向着本体的左侧为正），e 是仰角。
function onBall(rx, ry, rz, cx, cy, cz, a, e) {
  return [cx + rx * Math.sin(a) * Math.cos(e), cy + ry * Math.sin(e), cz + rz * Math.cos(a) * Math.cos(e)];
}

// 从 point 出发，沿 direction 走 length 这么远。
function reach(point, direction, length) {
  const way = new THREE.Vector3(...direction).normalize();
  return [point[0] + way.x * length, point[1] + way.y * length, point[2] + way.z * length];
}

// 一根从 from 长到 to 的细棍，底端半径 r0，顶端 r1。树枝手臂、鹿角和鹿腿都由它拼成。
function stick(from, to, r0, r1, sides = 5) {
  const start = new THREE.Vector3(...from);
  const way = new THREE.Vector3(...to).sub(start);
  const length = way.length();
  const geometry = new THREE.CylinderGeometry(r1, r0, length, sides, 1);
  geometry.translate(0, length / 2, 0);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, way.normalize()));
  return geometry.translate(start.x, start.y, start.z);
}

// 给几何体涂上顶点色，让颜色不同的零件可以共用一种材质、合并成一次绘制。
// color 可以是一种颜色，也可以是按顶点的位置和法线返回颜色的函数。
function paint(geometry, color) {
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const shade = color.isColor ? color : color(position.getX(i), position.getY(i), position.getZ(i), normal.getX(i), normal.getY(i), normal.getZ(i));
    colors[i * 3] = shade.r;
    colors[i * 3 + 1] = shade.g;
    colors[i * 3 + 2] = shade.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

// 把一段墙沿长度方向挖掉几个洞（[起点, 终点]），返回剩下的各段。
function carve(from, to, holes) {
  const spans = [];
  let cursor = from;
  for (const [start, end] of holes.slice().sort((a, b) => a[0] - b[0])) {
    if (start > cursor) spans.push([cursor, start]);
    cursor = Math.max(cursor, end);
  }
  if (cursor < to) spans.push([cursor, to]);
  return spans;
}

// 让摆件坐落在一个略有起伏的雪坡上。corners 是摆件底面上的几个采样点（摆件自己的坐标），
// 按它们下方的雪面高度拟合出一个斜面，让摆件的底面贴着斜面放，再整体下沉 sink，
// 这样底面各处都不会悬空。只给一个点时摆件保持水平。
function settle(object, x, z, yaw, corners, sink) {
  const cosine = Math.cos(yaw);
  const sine = Math.sin(yaw);
  let meanX = 0;
  let meanZ = 0;
  let meanHeight = 0;
  let spreadXX = 0;
  let spreadZZ = 0;
  let spreadXZ = 0;
  let spreadXH = 0;
  let spreadZH = 0;
  const heights = corners.map(([cx, cz]) => snowHeight(x + cx * cosine + cz * sine, z - cx * sine + cz * cosine));
  for (const [cx, cz] of corners) {
    meanX += cx / corners.length;
    meanZ += cz / corners.length;
  }
  for (const height of heights) meanHeight += height / corners.length;
  // 用最小二乘法拟合出雪面在这个范围内的斜面：高度 = 底 + slopeX * x + slopeZ * z。
  corners.forEach(([cx, cz], i) => {
    const dx = cx - meanX;
    const dz = cz - meanZ;
    const rise = heights[i] - meanHeight;
    spreadXX += dx * dx;
    spreadZZ += dz * dz;
    spreadXZ += dx * dz;
    spreadXH += dx * rise;
    spreadZH += dz * rise;
  });
  // 采样点只有一两个、定不出斜面时，按水平处理。
  const determinant = spreadXX * spreadZZ - spreadXZ * spreadXZ;
  const slopeX = determinant > 1e-9 ? (spreadXH * spreadZZ - spreadZH * spreadXZ) / determinant : 0;
  const slopeZ = determinant > 1e-9 ? (spreadXX * spreadZH - spreadXZ * spreadXH) / determinant : 0;
  object.position.set(x, meanHeight - slopeX * meanX - slopeZ * meanZ - sink, z);
  object.rotation.set(0, yaw, 0);
  const normal = new THREE.Vector3(-slopeX, 1, -slopeZ);
  object.quaternion.multiply(new THREE.Quaternion().setFromUnitVectors(UP, normal.normalize()));
}

// 雪人：三段球身、煤块眼睛和扣子、胡萝卜鼻子、树枝手臂、红围巾和绒线帽。
// 巾尾单独成一个网格，随风轻轻摆动。
function makeSnowman() {
  const group = new THREE.Group();
  const snow = [];
  const coal = [];
  const twigs = [];
  const knit = [];

  // 三段球身，下大上小，相邻两段嵌进一点。越大的球分段越多，轮廓才够圆。
  snow.push(ball(0.3, 0.285, 0.3, 0, 0.275, 0, 18, 8));
  snow.push(ball(0.215, 0.205, 0.215, 0, 0.625, 0, 16, 7));
  snow.push(ball(0.14, 0.135, 0.14, 0, 0.875, 0, 14, 7));

  // 煤块眼睛和三颗扣子，一半嵌进球面。
  for (const side of [-1, 1]) {
    coal.push(ball(0.021, 0.021, 0.02, ...onBall(0.14, 0.135, 0.14, 0, 0.875, 0, side * 0.42, 0.2), 5, 3));
  }
  for (const rise of [0.45, 0.05, -0.35]) {
    coal.push(ball(0.02, 0.02, 0.018, ...onBall(0.215, 0.205, 0.215, 0, 0.625, 0, 0, rise), 5, 3));
  }

  // 胡萝卜鼻子：圆锥的底面贴在脸上，尖端朝前并略微朝下。
  const nose = new THREE.ConeGeometry(0.027, 0.13, 7).rotateX(HALF).translate(0, 0, 0.065).rotateX(0.1);
  nose.translate(0, 0.86, 0.135);

  // 树枝手臂从肩膀里长出来，末端带着两根分叉。
  // 左臂向上举，右臂向斜上方伸出去：左臂外侧正好是近处的路灯柱，举高了才不会被灯柱挡住。
  const arms = [
    { side: -1, aim: [-0.8, 0.6, 0.1], length: 0.34, forks: [[0.55, [-0.25, 0.95, 0.15], 0.12], [0.82, [-0.6, 0.75, -0.25], 0.1]] },
    { side: 1, aim: [0.08, 0.98, 0.18], length: 0.36, forks: [[0.58, [0.5, 0.8, 0.3], 0.1], [0.85, [-0.35, 0.85, 0.4], 0.09]] },
  ];
  for (const { side, aim, length, forks } of arms) {
    const shoulder = onBall(0.215, 0.205, 0.215, 0, 0.625, 0, side * 1.25, 0.3);
    const hand = reach(shoulder, aim, length);
    twigs.push(stick(shoulder, hand, 0.017, 0.009));
    for (const [along, forkAim, forkLength] of forks) {
      const joint = [shoulder[0] + (hand[0] - shoulder[0]) * along, shoulder[1] + (hand[1] - shoulder[1]) * along, shoulder[2] + (hand[2] - shoulder[2]) * along];
      twigs.push(stick(joint, reach(joint, forkAim, forkLength), 0.009, 0.004));
    }
  }

  // 绒线帽：车削出带着卷边的帽身，轮廓自下而上排列，法线才朝外；顶上一个白色绒球。
  const hatProfile = [[0.118, 0], [0.152, 0.006], [0.158, 0.032], [0.145, 0.06], [0.138, 0.096], [0.11, 0.128], [0.06, 0.153], [0, 0.16]];
  knit.push(new THREE.LatheGeometry(hatProfile.map(([radius, height]) => new THREE.Vector2(radius, height)), 12).rotateX(-0.16).rotateZ(0.12).translate(0, 0.93, 0));
  snow.push(ball(0.052, 0.05, 0.052).rotateX(-0.16).rotateZ(0.12).translate(0, 1.125, 0));

  // 围巾绕在脖子上的一圈。
  knit.push(new THREE.TorusGeometry(0.152, 0.042, 5, 12).rotateX(HALF).translate(0, 0.805, 0));

  const snowMaterial = new THREE.MeshStandardMaterial({ color: '#eef2fb', roughness: 0.88, envMapIntensity: 0.35, dithering: true });
  const knitMaterial = new THREE.MeshStandardMaterial({ color: '#c81f33', roughness: 0.85, envMapIntensity: 0.4 });
  const meshes = [
    new THREE.Mesh(mergeGeometries(snow), snowMaterial),
    new THREE.Mesh(mergeGeometries(coal), new THREE.MeshStandardMaterial({ color: '#1b1c22', roughness: 0.45, envMapIntensity: 0.8 })),
    new THREE.Mesh(nose, new THREE.MeshStandardMaterial({ color: '#f07a24', roughness: 0.55 })),
    new THREE.Mesh(mergeGeometries(twigs), new THREE.MeshStandardMaterial({ color: '#4b3728', roughness: 0.95, envMapIntensity: 0.3 })),
    new THREE.Mesh(mergeGeometries(knit), knitMaterial),
  ];

  // 巾尾从围巾前面垂下来，顺着中段球身的弧度斜着贴向球面。
  const tail = new THREE.Group();
  const tailMesh = new THREE.Mesh(
    mergeGeometries([
      new THREE.BoxGeometry(0.085, 0.2, 0.03).translate(0, -0.1, 0),
      new THREE.BoxGeometry(0.032, 0.045, 0.028).translate(-0.023, -0.22, 0),
      new THREE.BoxGeometry(0.032, 0.045, 0.028).translate(0.023, -0.22, 0),
    ]),
    knitMaterial,
  );
  tail.position.set(0.07, 0.8, 0.14);
  tail.rotation.x = TAIL_REST;
  tail.add(tailMesh);

  for (const mesh of [...meshes, tailMesh]) mesh.castShadow = true;
  group.add(...meshes, tail);
  // 面向镜头，略微转向树。
  settle(group, -3.6, 1.9, 0.6, [[0, 0]], 0.03);
  return { group, tail };
}

// 驯鹿：侧身站在树的右边，头转过去望向树。身体沿 x 轴，头在靠树的一端（-x）。
// 头连着耳朵和鹿角单独成组，以便点头。
function makeReindeer() {
  const group = new THREE.Group();
  const hide = [];
  const dark = [];
  const headHide = [];
  const headDark = [];
  const antlers = [];
  const headYaw = -2.07;
  const headPitch = 0.1;

  // 躯干由胸、腹、臀三段椭球接成，侧面看是圆润的长条；脖子从胸口向上伸。
  // 胸部略低于腹部，两段接在脊背上的交线才是平的。
  hide.push(ball(0.36, 0.185, 0.155, 0.02, 0.5, 0, 16, 8));
  hide.push(ball(0.2, 0.18, 0.15, -0.25, 0.475, 0, 10, 7));
  hide.push(ball(0.17, 0.17, 0.14, 0.3, 0.51, 0, 10, 7));
  hide.push(stick([-0.36, 0.55, 0], [-0.505, 0.71, 0], 0.105, 0.078, 8));
  // 短尾巴向上翘。
  hide.push(stick([0.43, 0.6, 0], [0.52, 0.665, 0], 0.04, 0.012));

  // 四条腿各分上下两节，后腿的关节向后弯。蹄子是深色的。
  const legs = [
    [[-0.27, 0.43, 0.095], [-0.275, 0.23, 0.105], [-0.265, 0.06, 0.105]],
    [[-0.34, 0.43, -0.095], [-0.335, 0.23, -0.105], [-0.33, 0.06, -0.105]],
    [[0.31, 0.43, 0.09], [0.37, 0.235, 0.1], [0.345, 0.06, 0.1]],
    [[0.31, 0.43, -0.09], [0.37, 0.235, -0.1], [0.345, 0.06, -0.1]],
  ];
  for (const [hip, knee, ankle] of legs) {
    hide.push(stick(hip, knee, 0.06, 0.037, 6), stick(knee, ankle, 0.033, 0.026, 6));
    dark.push(new THREE.CylinderGeometry(0.037, 0.033, 0.07, 6).translate(ankle[0], ankle[1] - 0.03, ankle[2]));
  }

  // 头的几何体以 +z 为正前方，做好后整组转过去对准树。
  headHide.push(ball(0.075, 0.082, 0.115, 0, 0.045, 0.045, 10, 7));
  headHide.push(ball(0.05, 0.054, 0.08, 0, 0.012, 0.16, 8, 6));
  // 小耳朵向两侧斜着张开；鼻头和眼睛是深色的。
  for (const side of [-1, 1]) {
    headDark.push(ball(0.016, 0.016, 0.014, side * 0.066, 0.064, 0.095, 5, 3));
    headHide.push(ball(0.022, 0.052, 0.034, 0, 0, 0, 6, 4).rotateZ(-side * 0.8).rotateX(-0.5).translate(side * 0.056, 0.118, -0.005));
  }
  headDark.push(ball(0.034, 0.03, 0.03, 0, 0.01, 0.232, 6, 4));

  // 鹿角：一根向上、向后弯的主干，带着三根分叉，像小树枝。
  for (const side of [-1, 1]) {
    const at = (x, y, z) => [side * x, y, z];
    const beam = [at(0.04, 0.105, -0.01), at(0.085, 0.195, -0.05), at(0.15, 0.255, -0.1), at(0.215, 0.28, -0.155)];
    const radii = [0.017, 0.013, 0.009, 0.004];
    for (let i = 0; i < 3; i++) antlers.push(stick(beam[i], beam[i + 1], radii[i], radii[i + 1]));
    antlers.push(stick(beam[1], at(0.062, 0.3, 0.02), 0.011, 0.004));
    antlers.push(stick(beam[2], at(0.13, 0.305, -0.065), 0.01, 0.004));
    antlers.push(stick(beam[1], at(0.2, 0.27, -0.03), 0.011, 0.004));
  }

  const hideMaterial = new THREE.MeshStandardMaterial({ color: '#7b5232', roughness: 0.85, envMapIntensity: 0.45 });
  const darkMaterial = new THREE.MeshStandardMaterial({ color: '#241b17', roughness: 0.55, envMapIntensity: 0.6 });
  const body = new THREE.Mesh(mergeGeometries(hide), hideMaterial);
  const hooves = new THREE.Mesh(mergeGeometries(dark), darkMaterial);
  body.receiveShadow = true;

  const head = new THREE.Group();
  const crown = [
    new THREE.Mesh(mergeGeometries(headHide), hideMaterial),
    new THREE.Mesh(mergeGeometries(headDark), darkMaterial),
    new THREE.Mesh(mergeGeometries(antlers), new THREE.MeshStandardMaterial({ color: '#c4a273', roughness: 0.8, envMapIntensity: 0.4 })),
  ];
  for (const part of [body, hooves, ...crown]) part.castShadow = true;
  head.add(...crown);
  head.position.set(-0.505, 0.71, 0);
  // 先转头再低头，两步互不干扰。
  head.rotation.order = 'YXZ';
  head.rotation.y = headYaw;
  head.rotation.x = headPitch;
  group.add(body, hooves, head);

  // 身体侧对镜头，头的一端略朝向镜头一点，能看见一点胸口。
  settle(group, 2.55, 1.3, 0.75, legs.map(([, , ankle]) => [ankle[0], ankle[2]]), 0.03);
  return { group, head, headYaw, headPitch };
}

// 小木屋：原木墙、覆着厚雪的双坡屋顶、木门、两扇透出灯光的窗和一个烟囱。
// 木件的颜色各不相同，用顶点色画在同一种材质上，合并后只画一次。
function makeCabin() {
  const group = new THREE.Group();
  const wood = [];
  const snow = [];
  const LOG = 0.076; // 原木的半径
  const COURSE = 0.1435; // 每层原木升高多少，八层正好是约 1.15 的墙高
  const BASE = 0.075; // 最下一层原木的轴心高度
  const TOP = BASE + 7 * COURSE + LOG; // 墙顶的高度
  const HALF_W = 0.95; // 正面墙宽的一半
  const HALF_D = 0.75; // 进深的一半
  const STICK = 0.2; // 原木在墙角交叉后伸出去的长度
  const RIDGE = 1.86; // 屋顶木板在屋脊处的下表面高度
  const DOOR_X = -0.1;
  const WINDOW_X = [-0.64, 0.44];
  const COLORS = {
    log: new THREE.Color('#8a5e3a'),
    end: new THREE.Color('#d2b183'),
    door: new THREE.Color('#54341d'),
    doorLight: new THREE.Color('#624025'),
    batten: new THREE.Color('#36200f'),
    knob: new THREE.Color('#e6b34f'),
    trim: new THREE.Color('#eadcc2'),
    stone: new THREE.Color('#8d94a8'),
    cap: new THREE.Color('#5f6576'),
    core: new THREE.Color('#120b07'),
  };

  // 一根横放的原木：along 是它沿着的那条轴，cross 是它在另一条轴上的位置。
  // seal 为真时两端封口；伸到墙角外面的原木头露出浅色的截面。
  const log = (along, from, to, cross, y, seal) => {
    const geometry = new THREE.CylinderGeometry(LOG, LOG, to - from, 6, 1, !seal).rotateZ(HALF).translate((from + to) / 2, y, 0);
    if (along === 'z') geometry.rotateY(-HALF);
    geometry.translate(along === 'x' ? 0 : cross, 0, along === 'x' ? cross : 0);
    return paint(geometry, (x, yy, z, nx, ny, nz) => (Math.abs(along === 'x' ? nx : nz) > 0.9 ? COLORS.end : COLORS.log));
  };

  // 正面墙上的门和两扇窗：[起点, 终点, 底高, 顶高]。门直接落到地面。
  const openings = [[DOOR_X - 0.21, DOOR_X + 0.21, 0, 0.8], ...WINDOW_X.map((cx) => [cx - 0.17, cx + 0.17, 0.5, 0.82])];

  // 前后墙的原木沿 x 轴，侧墙的原木沿 z 轴，两层交错叠放，在墙角互相压住。
  // 正面墙上要给门窗留出洞。
  for (let layer = 0; layer < 8; layer++) {
    const y = BASE + layer * COURSE;
    const holes = openings.filter(([, , bottom, top]) => y + LOG > bottom && y - LOG < top);
    for (const [from, to] of carve(-HALF_W - STICK, HALF_W + STICK, holes)) {
      wood.push(log('x', from, to, HALF_D - LOG, y, from < -HALF_W || to > HALF_W));
    }
    wood.push(log('x', -HALF_W - STICK, HALF_W + STICK, -(HALF_D - LOG), y, true));
  }
  for (let layer = 0; layer < 7; layer++) {
    const y = BASE + (layer + 0.5) * COURSE;
    for (const side of [-1, 1]) wood.push(log('z', -HALF_D - STICK, HALF_D + STICK, side * (HALF_W - LOG), y, true));
  }

  // 屋顶的坡度：每向外出 1 就升高这么多。山墙是侧墙上方的三角形，原木一层比一层短，顶在屋顶下面。
  const pitch = (RIDGE - TOP - 0.015) / HALF_D;
  for (let layer = 7; layer < 13; layer++) {
    const y = BASE + (layer + 0.5) * COURSE;
    const half = (RIDGE - y - LOG) / pitch - 0.015;
    if (half < 0.06) break;
    for (const side of [-1, 1]) wood.push(log('z', -half, half, side * (HALF_W - LOG), y, true));
  }

  // 屋里塞一个深色的芯。原木之间或门窗旁边即使露出缝，看到的也是暗处，不会穿过木屋看到外面。
  wood.push(paint(new THREE.BoxGeometry(HALF_W * 2 - LOG * 4 - 0.01, TOP + 0.05, HALF_D * 2 - LOG * 4 - 0.01).translate(0, (TOP - 0.05) / 2, 0), COLORS.core));
  // 一圈矮石基。侧墙最下面一层原木比前后墙高出半层，靠它把下面的缝填住，木屋才不像悬在雪上。
  wood.push(paint(new THREE.BoxGeometry(HALF_W * 2 - 0.02, 0.13, HALF_D * 2 - 0.02).translate(0, 0.03, 0), COLORS.stone));

  // 一面坡顶：木板、压在上面的厚雪和垂到檐口外面的雪檐。先做出朝前的这一面，再转半圈得到背面。
  const angle = Math.atan(pitch);
  const run = (HALF_D + STICK) / Math.cos(angle); // 从屋脊到檐口的坡长
  const width = (HALF_W + 0.25) * 2; // 屋顶在山墙两头各伸出 0.25
  const slab = new THREE.BoxGeometry(width, 0.045, run).translate(0, 0.0225, run / 2).rotateX(angle).translate(0, RIDGE, 0);
  const cover = mergeGeometries([
    new THREE.BoxGeometry(width + 0.05, 0.095, run + 0.03).translate(0, 0.0825, run / 2 + 0.015),
    new THREE.CylinderGeometry(0.075, 0.075, width + 0.05, 7).rotateZ(HALF).translate(0, 0.075, run + 0.01),
  ]).rotateX(angle).translate(0, RIDGE, 0);
  wood.push(paint(slab, COLORS.batten), paint(slab.clone().rotateY(Math.PI), COLORS.batten));
  snow.push(cover, cover.clone().rotateY(Math.PI));
  // 屋脊上压着一条圆圆的雪。
  snow.push(new THREE.CylinderGeometry(0.07, 0.07, width + 0.05, 7).rotateZ(HALF).translate(0, RIDGE + 0.105, 0));

  // 烟囱立在后面的坡上，比屋脊高出一截；顶上的雪积成一个略大于烟囱的扁圆雪帽，从下方也看得到白色的边。
  wood.push(paint(new THREE.BoxGeometry(0.26, 0.56, 0.26).translate(-0.45, 1.83, -0.3), COLORS.stone));
  wood.push(paint(new THREE.BoxGeometry(0.33, 0.05, 0.33).translate(-0.45, 2.135, -0.3), COLORS.cap));
  snow.push(ball(0.19, 0.075, 0.19, -0.45, 2.16, -0.3, 8, 4));

  // 门：几块竖木板拼成，外面压两道横带，再装一个门把手。
  for (let plank = 0; plank < 4; plank++) {
    wood.push(paint(new THREE.BoxGeometry(0.098, 0.8, 0.04).translate(DOOR_X - 0.15 + plank * 0.1, 0.4, 0.655), plank % 2 ? COLORS.door : COLORS.doorLight));
  }
  for (const y of [0.2, 0.62]) {
    wood.push(paint(new THREE.BoxGeometry(0.4, 0.05, 0.014).translate(DOOR_X, y, 0.682), COLORS.batten));
  }
  wood.push(paint(ball(0.022, 0.022, 0.022, DOOR_X + 0.15, 0.42, 0.69, 6, 4), COLORS.knob));
  // 门口的石阶
  wood.push(paint(new THREE.BoxGeometry(0.56, 0.09, 0.26).translate(DOOR_X, 0.015, 0.87), COLORS.cap));

  // 门框、门楣、窗框、窗棂和窗台是浅色的。
  const trim = (w, h, d, x, y, z) => wood.push(paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), COLORS.trim));
  for (const side of [-1, 1]) trim(0.07, 0.88, 0.05, DOOR_X + side * 0.235, 0.44, 0.765);
  trim(0.54, 0.07, 0.05, DOOR_X, 0.855, 0.765);
  for (const cx of WINDOW_X) {
    for (const side of [-1, 1]) {
      trim(0.055, 0.38, 0.045, cx + side * 0.17, 0.66, 0.765);
      trim(0.395, 0.055, 0.045, cx, 0.66 + side * 0.1625, 0.765);
    }
    trim(0.026, 0.32, 0.03, cx, 0.66, 0.688);
    trim(0.32, 0.026, 0.03, cx, 0.66, 0.688);
    trim(0.47, 0.045, 0.13, cx, 0.43, 0.79);
  }
  // 窗台和门楣上积着雪。
  for (const cx of WINDOW_X) {
    snow.push(new THREE.BoxGeometry(0.48, 0.04, 0.1).translate(cx, 0.472, 0.8));
    snow.push(new THREE.CylinderGeometry(0.03, 0.03, 0.48, 6).rotateZ(HALF).translate(cx, 0.468, 0.845));
  }
  snow.push(new THREE.BoxGeometry(0.58, 0.04, 0.09).translate(DOOR_X, 0.908, 0.78));

  // 墙脚四周堆着雪，压住木屋和雪地的接缝。门前的雪分成左右两堆，不挡门口。
  const drift = (rx, rz, x, z) => snow.push(ball(rx, 0.085, rz, x, -0.025, z, 8, 4));
  for (const side of [-1, 1]) drift(0.5, 0.17, side * 0.62, HALF_D + 0.02);
  drift(HALF_W + 0.12, 0.18, 0, -(HALF_D + 0.02));
  for (const side of [-1, 1]) drift(0.18, HALF_D + 0.12, side * (HALF_W + 0.02), 0);

  // 两扇窗的玻璃，用自发光材质透出暖黄的灯光。
  const glass = mergeGeometries(WINDOW_X.map((cx) => new THREE.PlaneGeometry(0.36, 0.34).translate(cx, 0.66, 0.665)));
  // 窗边的墙面上贴一片暖光：贴在原木外侧的透明面片，用叠加混合画上去，像屋里的灯光洒在墙上。
  // 这面墙背对月光，只有补光照到，没有这片光时原木暗得几乎看不清。
  const glow = mergeGeometries(WINDOW_X.map((cx) => new THREE.PlaneGeometry(0.7, 0.7).translate(cx, 0.66, HALF_D + 0.006)));
  const woodMesh = new THREE.Mesh(mergeGeometries(wood), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, envMapIntensity: 0.5 }));
  const snowMesh = new THREE.Mesh(mergeGeometries(snow), new THREE.MeshStandardMaterial({ color: '#eef2fb', roughness: 0.9, envMapIntensity: 0.35, dithering: true }));
  const glassMesh = new THREE.Mesh(glass, new THREE.MeshStandardMaterial({ color: '#2a1a08', emissive: '#ffa049', emissiveIntensity: 1.35, roughness: 0.4 }));
  const glowMesh = new THREE.Mesh(
    glow,
    new THREE.MeshBasicMaterial({ map: windowGlowTexture(), color: '#ff9a3c', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  for (const mesh of [woodMesh, snowMesh, glassMesh]) mesh.castShadow = true;
  // 屋顶和墙面接收影子，比如烟囱落在雪顶上的影子。
  woodMesh.receiveShadow = snowMesh.receiveShadow = true;
  group.add(woodMesh, snowMesh, glassMesh, glowMesh);

  // 门上挂一只花环：深绿的枝叶编成一圈，点着几粒红果，底下一个小蝴蝶结。
  const wreathParts = [paint(new THREE.TorusGeometry(0.125, 0.036, 8, 22), new THREE.Color('#1f5a35'))];
  for (const [dx, dy] of [[-0.1, 0.05], [0.02, 0.12], [0.11, 0.02], [-0.06, -0.1], [0.09, -0.09]]) {
    wreathParts.push(paint(ball(0.018, 0.018, 0.018, dx, dy, 0.03, 6, 4), new THREE.Color('#d21f36')));
  }
  const red = new THREE.Color('#c8203c');
  const goldBerry = new THREE.Color('#e8b64c');
  // 花环底下的蝴蝶结：两个压扁的小环和一个金色的结。
  for (const side of [-1, 1]) {
    const loop = ball(0.042, 0.022, 0.014, 0, 0, 0, 8, 5);
    loop.rotateZ(side * 0.55).translate(side * 0.036, -0.152, 0.036);
    wreathParts.push(paint(loop, red));
  }
  wreathParts.push(paint(ball(0.016, 0.014, 0.014, 0, -0.145, 0.042, 8, 5), goldBerry));
  const wreath = new THREE.Mesh(mergeGeometries(wreathParts), paintedMaterial);
  wreath.position.set(DOOR_X, 0.5, 0.69);
  group.add(wreath);

  // 屋檐下挂一串小彩灯，颜色沿着檐口轮换，每一颗按自己的节奏明暗。
  const bulbColors = [[1.7, 1.1, 0.42], [1.7, 0.38, 0.32], [0.45, 1.5, 0.65], [0.75, 1.2, 1.8]];
  const eave = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    return {
      position: [-1.08 + t * 2.16, 0.93 - Math.sin(Math.PI * t) * 0.04, 1.05],
      color: bulbColors[i % bulbColors.length],
      size: 1.15,
      phase: i * 0.37,
    };
  });
  const lights = createGlowPoints(eave, { map: glowTexture(32, 0.3, 2), strength: 1, blink: 0.45, scale: 78, maxSize: 64 });
  group.add(lights.object);

  // 屋子转向右前方，让镜头能看到正面上的门和窗。
  // 落点的采样取在前后墙最下一层原木所在的位置，这两条线才是真正压在雪上的地方。
  const footing = [-1.05, 0, 1.05].flatMap((x) => [[x, HALF_D - LOG], [x, -(HALF_D - LOG)]]);
  settle(group, -4.6, -3.2, 0.7, footing, 0.025);
  // 门中央的一个记号，跟着木屋一起摆放。点一下门可以进屋，点击的范围挂在这个记号上（见 main.js）。
  const door = new THREE.Object3D();
  door.position.set(DOOR_X, 0.45, 0.72);
  group.add(door);
  return { group, lights, door };
}

// 涂色零件共用的一种材质：颜色来自几何体自带的顶点色。
const paintedMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, envMapIntensity: 0.6 });

// 雪橇：红色的橇身，前面高高翘起、卷成一个金色的弯钩，底下两根带卷头的滑轨，橇里装着几件礼物。
// 全部零件涂上顶点色后合并成一个网格，只画一次。橇身沿 x 轴，前方（驯鹿那一端）在 -x。
function makeSleigh() {
  const group = new THREE.Group();
  const body = new THREE.Color('#b3203a');
  const trim = new THREE.Color('#e8b64c');
  const seat = new THREE.Color('#5a1624');
  const parts = [];

  const profile = new THREE.Shape();
  profile.moveTo(-0.46, 0.27);
  profile.bezierCurveTo(-0.58, 0.36, -0.66, 0.56, -0.65, 0.78);
  profile.bezierCurveTo(-0.65, 0.9, -0.54, 0.95, -0.45, 0.91);
  profile.bezierCurveTo(-0.39, 0.88, -0.4, 0.81, -0.47, 0.78);
  profile.bezierCurveTo(-0.53, 0.75, -0.54, 0.66, -0.49, 0.6);
  profile.lineTo(0.24, 0.56);
  profile.lineTo(0.3, 0.82);
  profile.bezierCurveTo(0.36, 0.88, 0.46, 0.86, 0.47, 0.77);
  profile.lineTo(0.52, 0.37);
  profile.quadraticCurveTo(0.52, 0.26, 0.4, 0.26);
  profile.lineTo(-0.34, 0.26);
  profile.quadraticCurveTo(-0.43, 0.26, -0.46, 0.27);
  const shell = new THREE.ExtrudeGeometry(profile, { depth: 0.56, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 10 });
  shell.translate(0, 0, -0.28);
  // 橇身一个面一个面地涂色：按顶点涂的话，大块的侧面会被插值成一片模糊的过渡色。
  // 朝上的面是暗红色的座位，底面、卷起的顶和侧面底边的一道边是金色，前壁的内侧也是暗红色，其余是红色。
  const position = shell.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const x = (a.x + b.x + c.x) / 3;
    const y = (a.y + b.y + c.y) / 3;
    const choice = Math.abs(normal.y) > 0.6
      ? (normal.y < 0 || y > 0.84 ? trim : seat)
      : normal.x > 0.5 && x < -0.36 ? seat
        : Math.abs(normal.z) > 0.8 && y < 0.31 ? trim
          : body;
    for (let k = 0; k < 3; k++) colors.set([choice.r, choice.g, choice.b], (i + k) * 3);
  }
  shell.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  parts.push(shell);

  // 两根滑轨，前端卷成一个小圆。
  const rail = new THREE.CatmullRomCurve3([
    [0.6, 0.05], [0.2, 0.035], [-0.4, 0.035], [-0.78, 0.07], [-0.93, 0.2], [-0.88, 0.34], [-0.76, 0.35], [-0.71, 0.26],
  ].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  for (const side of [-1, 1]) {
    parts.push(paint(new THREE.TubeGeometry(rail, 44, 0.022, 6).translate(0, 0, side * 0.34), trim));
    for (const x of [-0.3, 0.3]) parts.push(paint(stick([x, 0.04, side * 0.34], [x, 0.27, side * 0.3], 0.018, 0.018, 6), trim));
  }

  // 橇里的礼物：三种颜色的盒子，每件上面压一条对比色的丝带。
  const presents = [
    [[0.26, 0.24, 0.24], [-0.16, 0.7, 0.05], '#f1e7d6', '#a8162a'],
    [[0.2, 0.2, 0.2], [0.1, 0.68, -0.09], '#1f6a4a', '#f2d08a'],
    [[0.16, 0.15, 0.16], [0.1, 0.67, 0.13], '#a8162a', '#f6efe2'],
  ];
  for (const [[w, h, d], [x, y, z], paper, ribbon] of presents) {
    parts.push(paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), new THREE.Color(paper)));
    parts.push(paint(new THREE.BoxGeometry(w + 0.008, h + 0.008, 0.035).translate(x, y, z), new THREE.Color(ribbon)));
    parts.push(paint(new THREE.BoxGeometry(0.035, h + 0.008, d + 0.008).translate(x, y, z), new THREE.Color(ribbon)));
  }

  // 橇身是挤出来的，不带索引；滑轨和礼物带索引。合并前统一成不带索引的。
  const solid = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const mesh = new THREE.Mesh(mergeGeometries(solid), paintedMaterial);
  for (const part of parts) part.dispose();
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  // 停在驯鹿后面，和驯鹿朝同一个方向。
  settle(group, 3.65, 0.28, 0.75, [[-0.34, -0.34], [0.34, -0.34], [-0.34, 0.34], [0.34, 0.34]], 0.015);
  return { group };
}

// 从木屋门口到树下的一串脚印：左一只右一只，沿着一条弯弯的小路。有人提着礼物，从屋里走到了树旁。
function makeFootprints(from, to) {
  const count = 18;
  const pieces = [];
  const point = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const side = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const middle = new THREE.Vector3(-3.5, 0, -0.9);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    // 二次贝塞尔曲线：起点、中间的弯、终点。
    point.copy(from).multiplyScalar((1 - t) * (1 - t)).addScaledVector(middle, 2 * (1 - t) * t).addScaledVector(to, t * t);
    tangent.copy(middle).sub(from).multiplyScalar(1 - t).addScaledVector(point.clone().copy(to).sub(middle), t).normalize();
    point.y = snowHeight(point.x, point.z);
    snowNormal(point.x, point.z, normal);
    tangent.addScaledVector(normal, -tangent.dot(normal)).normalize();
    side.crossVectors(tangent, normal).normalize();
    point.addScaledVector(side, (i % 2 ? 1 : -1) * 0.085).addScaledVector(normal, 0.012);
    basis.makeBasis(side, tangent, normal).setPosition(point);
    pieces.push(new THREE.PlaneGeometry(0.08, 0.165).applyMatrix4(basis));
  }
  const mesh = new THREE.Mesh(
    mergeGeometries(pieces),
    new THREE.MeshBasicMaterial({ map: printTexture(), color: '#4f6ea8', transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
  );
  for (const piece of pieces) piece.dispose();
  mesh.renderOrder = 1;
  return mesh;
}

// 两盏复古路灯：喇叭形底座、细灯柱、六棱灯罩和尖顶。
// 灯罩的玻璃各用一种自发光材质，两盏灯的明暗起伏错开。
function makeLamps() {
  const group = new THREE.Group();
  const metal = [];
  const list = [];
  const metalMaterial = new THREE.MeshStandardMaterial({ color: '#262a33', roughness: 0.45, metalness: 0.6, envMapIntensity: 0.9 });
  // 灯柱的轮廓，自下而上。
  const profile = [
    [0.13, 0], [0.13, 0.035], [0.09, 0.1], [0.062, 0.2], [0.046, 0.27], [0.034, 0.31],
    [0.032, 1.56], [0.05, 1.59], [0.036, 1.65], [0.036, 1.7], [0.13, 1.74], [0.12, 1.78],
  ].map(([radius, height]) => new THREE.Vector2(radius, height));

  // 两盏路灯不对称：左边那盏陪着木屋，右边那盏挪到雪橇的右前方，免得灯柱正好挡在驯鹿身上。
  for (const [index, x] of [-2.35, 3.45].entries()) {
    const z = index ? 2.2 : 2.05;
    const y = snowHeight(x, z) - 0.03;
    metal.push(new THREE.LatheGeometry(profile, 8).translate(x, y, z));
    // 灯罩的六根棱、上边框、尖顶和顶上的小圆球
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      metal.push(new THREE.BoxGeometry(0.018, 0.4, 0.018).rotateY(angle).translate(x + Math.sin(angle) * 0.127, y + 1.975, z + Math.cos(angle) * 0.127));
    }
    metal.push(new THREE.CylinderGeometry(0.15, 0.15, 0.035, 6).translate(x, y + 2.165, z));
    metal.push(new THREE.ConeGeometry(0.195, 0.13, 6).translate(x, y + 2.245, z));
    metal.push(ball(0.028, 0.028, 0.028, x, y + 2.315, z, 6, 4));

    const glassMaterial = new THREE.MeshStandardMaterial({ color: '#5a3a16', emissive: '#ffb765', emissiveIntensity: LAMP_GLOW, roughness: 0.35 });
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.132, 0.36, 6).translate(x, y + 1.975, z), glassMaterial);
    glass.castShadow = true;
    group.add(glass);

    // 点光源放在灯罩里，不投影。它不放进这个小组，见 createProps。
    const light = new THREE.PointLight('#ffb765', LAMP_POWER, 6, 2);
    light.position.set(x, y + 1.975, z);
    list.push({ glass: glassMaterial, light, phase: index * 1.9 });
  }

  const frame = new THREE.Mesh(mergeGeometries(metal), metalMaterial);
  frame.castShadow = true;
  group.add(frame);
  return { group, list };
}

const smokeVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aPhase;
  varying float vAlpha;
  void main() {
    float life = fract(uTime * 0.08 + aPhase + sin(aPhase * 12.0) * 0.2);
    vec3 p = position;
    p.y += life * 3.4;
    p.x += sin(life * 5.0 + aPhase * 6.2831) * 0.22 + life * 1.5;
    p.z += cos(life * 4.0 + aPhase * 6.2831) * 0.3 + life * 0.25;
    vAlpha = sin(life * 3.1416) * 0.2;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = mix(10.0, 40.0, life) * uPixelRatio;
  }
`;

const smokeFragment = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  void main() {
    float mask = texture2D(uMap, gl_PointCoord).a;
    gl_FragColor = vec4(vec3(0.62, 0.7, 0.9), mask * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createProps() {
  const group = new THREE.Group();
  const snowman = makeSnowman();
  const reindeer = makeReindeer();
  const cabin = makeCabin();
  const lamps = makeLamps();
  const sleigh = makeSleigh();

  // 驯鹿、雪橇和把它们连起来的两根拉索是一组，一起摆出来、一起收起。
  const team = new THREE.Group();
  team.add(reindeer.group, sleigh.group);
  group.add(team);
  group.updateMatrixWorld(true);
  const strapMaterial = new THREE.MeshStandardMaterial({ color: '#3a2a22', roughness: 0.9 });
  for (const side of [-1, 1]) {
    const from = reindeer.group.localToWorld(new THREE.Vector3(-0.44, 0.62, side * 0.07));
    const to = sleigh.group.localToWorld(new THREE.Vector3(-0.46, 0.76, side * 0.24));
    team.add(new THREE.Mesh(stick(from.toArray(), to.toArray(), 0.011, 0.011, 5), strapMaterial));
  }

  // 脚印从木屋门口出发，到树下的礼物旁边为止。
  cabin.group.updateMatrixWorld(true);
  const footprints = makeFootprints(cabin.group.localToWorld(new THREE.Vector3(-0.1, 0, 1.35)), new THREE.Vector3(-1.5, 0, 0.6));
  const homestead = new THREE.Group();
  homestead.add(cabin.group, footprints);

  // 烟囱里的烟：八个烟团轮流升起、变大、散开，全部画在一个点集里。
  const smokeGeometry = new THREE.BufferGeometry();
  smokeGeometry.setAttribute('position', new THREE.Float32BufferAttribute(new Array(8).fill(0).flatMap(() => [-0.45, 2.2, -0.3]), 3));
  smokeGeometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(Array.from({ length: 8 }, (_, i) => i / 8), 1));
  const smokeMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 }, uMap: { value: puffTexture() } },
    vertexShader: smokeVertex,
    fragmentShader: smokeFragment,
    transparent: true,
    depthWrite: false,
  });
  const smoke = new THREE.Points(smokeGeometry, smokeMaterial);
  smoke.frustumCulled = false;
  smoke.renderOrder = 2;
  cabin.group.add(smoke);

  // 每件摆件的脚下垫一圈淡淡的阴影，和摆件放在同一层里，一起摆出来、一起收起。
  const shadowed = (model, x, z, radiusX, radiusZ = radiusX) => {
    const holder = new THREE.Group();
    holder.add(model, new THREE.Mesh(snowPatch(x, z, radiusX, radiusZ), getShadeMaterial()));
    return holder;
  };
  const parts = {
    snowman: shadowed(snowman.group, -3.6, 1.9, 0.62),
    reindeer: shadowed(team, 3.1, 0.8, 1.5, 1.05),
    cabin: shadowed(homestead, -4.6, -3.2, 1.75, 1.6),
    lamps: shadowed(lamps.group, 0.55, 2.1, 4.1, 0.5),
  };
  for (const [name, part] of Object.entries(parts)) part.name = name;
  group.add(...Object.values(parts));
  // 点光源直接挂在总组里，不跟着路灯小组一起隐藏。场景里可见的点光源数量一变，
  // 所有材质都要重新编译着色器，开关一次路灯就会卡一下；关灯时把强度降到 0 就没有这个问题。
  for (const lamp of lamps.list) group.add(lamp.light);
  let lampsOn = true;

  return {
    group,
    // 小木屋门上的那个记号。木屋收起来时它跟着一起看不见。
    get cabinDoor() {
      return cabin.door;
    },
    // 打开或关闭一个摆件。name 取 'snowman'、'reindeer'、'cabin' 或 'lamps'。
    set(name, on) {
      const part = parts[name];
      if (!part) return;
      part.visible = on;
      if (name === 'lamps') {
        lampsOn = on;
        for (const lamp of lamps.list) lamp.light.intensity = on ? LAMP_POWER : 0;
      }
    },
    // 每帧调用：驯鹿轻轻点头，路灯的灯光有极轻微的明暗起伏，雪人的巾尾随风摆动，烟囱冒烟。
    // dt 为 0 时什么都不动，画面完全静止。
    update(time, dt, sway = 0, pixelRatio = 1) {
      cabin.lights.update(time, pixelRatio);
      smokeMaterial.uniforms.uPixelRatio.value = pixelRatio;
      if (!(dt > 0)) return;
      // 风力越大，巾尾摆得越厉害；留一个上限，免得大风时甩得太夸张。
      const wind = Math.min(1.8, Math.max(0, sway));

      reindeer.head.rotation.x = reindeer.headPitch + Math.sin(time * 0.9) * 0.03;
      reindeer.head.rotation.y = reindeer.headYaw + Math.sin(time * 0.37 + 1.3) * 0.035;
      snowman.tail.rotation.x = TAIL_REST + Math.sin(time * 1.7) * 0.05 * wind;
      snowman.tail.rotation.z = Math.sin(time * 1.3 + 1) * 0.04 * wind;
      smokeMaterial.uniforms.uTime.value = time;

      for (const lamp of lamps.list) {
        const flicker = lampsOn ? 1 + Math.sin(time * 2.1 + lamp.phase) * 0.022 + Math.sin(time * 5.3 + lamp.phase * 2.7) * 0.01 : 0;
        lamp.light.intensity = LAMP_POWER * flicker;
        lamp.glass.emissiveIntensity = LAMP_GLOW * flicker;
      }
    },
  };
}
