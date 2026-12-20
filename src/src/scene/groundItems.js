import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeGift, settleGift, PAPER_NAMES, RIBBON_COLORS } from './gifts.js';
import { snowyPineGeometry, createPineMaterial, snowPatch, getShadeMaterial } from './ground.js';
import { GROUND_PLACEABLE, MAX_GROUND_ITEMS } from '../palette.js';
import { nextOrder } from '../lib/sequence.js';

// 可以摆到雪地上的东西：礼物盒、小雪人和小圣诞树。
// 每种东西的零件都合并成尽量少的网格，摆得再多也不会明显拖慢画面。
// 离树太近会被树底和原来的礼物挡住，太远会跑出雪地的中心，所以限定在这个范围里。
const NEAREST = 1.15;
const FARTHEST = 15;

const place = new THREE.Matrix4();
const offset = new THREE.Vector3();
const angles = new THREE.Euler();
const spin = new THREE.Quaternion();
const size = new THREE.Vector3();
const tint = new THREE.Color();

// 给一个零件涂上单一的颜色，并把它摆到指定的位置、角度和大小。
function piece(geometry, color, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  const part = geometry.index ? geometry.toNonIndexed() : geometry;
  offset.set(...position);
  angles.set(...rotation);
  spin.setFromEuler(angles);
  size.set(...scale);
  place.compose(offset, spin, size);
  part.applyMatrix4(place);
  tint.set(color);
  const count = part.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([tint.r, tint.g, tint.b], i * 3);
  part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.dispose();
  return part;
}

const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, envMapIntensity: 0.6 });

// 小雪人：两段雪白的身子、红围巾、绒线帽、胡萝卜鼻子和树枝手臂。正面朝向 +z。
function snowmanGeometry() {
  const snow = '#f1f5ff';
  const wool = '#c8203c';
  const coal = '#1c1c24';
  const carrot = '#f08a24';
  const twig = '#6b4a2e';
  const ball = (radius, x, y, z, width = 1, height = 1) => new THREE.SphereGeometry(radius, 18, 12).scale(width, height, 1).translate(x, y, z);
  return mergeGeometries([
    piece(ball(0.165, 0, 0.15, 0, 1, 0.94), snow),
    piece(ball(0.115, 0, 0.395, 0), snow),
    piece(ball(0.088, 0, 0.575, 0), snow),
    piece(new THREE.CylinderGeometry(0.104, 0.108, 0.018, 16), wool, [0.004, 0.646, 0], [0, 0, -0.08]),
    piece(new THREE.CylinderGeometry(0.07, 0.082, 0.085, 14), wool, [0.009, 0.693, 0], [0, 0, -0.08]),
    piece(ball(0.031, 0.023, 0.741, 0), snow),
    piece(new THREE.TorusGeometry(0.098, 0.025, 8, 18), wool, [0, 0.492, 0], [Math.PI / 2, 0, 0]),
    piece(new THREE.BoxGeometry(0.052, 0.1, 0.022), wool, [0.038, 0.44, 0.1], [0.18, 0, 0.1]),
    piece(new THREE.ConeGeometry(0.012, 0.062, 10), carrot, [0, 0.572, 0.115], [Math.PI / 2, 0, 0]),
    piece(ball(0.0095, -0.03, 0.6, 0.079), coal),
    piece(ball(0.0095, 0.03, 0.6, 0.079), coal),
    piece(ball(0.009, 0, 0.43, 0.109), coal),
    piece(ball(0.009, 0, 0.39, 0.113), coal),
    piece(ball(0.009, 0, 0.35, 0.109), coal),
    piece(new THREE.CylinderGeometry(0.0055, 0.0055, 0.17, 6), twig, [0.175, 0.46, 0], [0, 0, -1.0]),
    piece(new THREE.CylinderGeometry(0.0055, 0.0055, 0.17, 6), twig, [-0.175, 0.46, 0], [0, 0, 1.0]),
    piece(new THREE.CylinderGeometry(0.004, 0.004, 0.07, 5), twig, [0.235, 0.5, 0], [0, 0, -2.1]),
    piece(new THREE.CylinderGeometry(0.004, 0.004, 0.07, 5), twig, [-0.235, 0.5, 0], [0, 0, 2.1]),
  ]);
}

// 小圣诞树上的彩灯和顶上的小星星：颜色亮得会发光，全部合并成一个网格。
function treeLightsGeometry() {
  const palette = [[1.8, 1.15, 0.42], [1.8, 0.4, 0.34], [0.5, 1.6, 0.7], [0.8, 1.3, 1.9], [1.9, 1.75, 1.4]];
  const parts = [];
  const tiers = [[0.02, 0.4], [0.22, 0.33], [0.41, 0.26], [0.57, 0.19]];
  let index = 0;
  for (const [y, radius] of tiers) {
    for (let k = 0; k < 3; k++) {
      const angle = (k / 3) * Math.PI * 2 + index * 0.9;
      parts.push(piece(new THREE.SphereGeometry(0.026, 10, 8), palette[index % palette.length], [Math.cos(angle) * radius, y + 0.03, Math.sin(angle) * radius]));
      index++;
    }
  }
  const star = new THREE.OctahedronGeometry(0.052, 0).scale(1, 1.5, 1).translate(0, 1.075, 0);
  const colors = new Float32Array(star.attributes.position.count * 3).fill(0);
  for (let i = 0; i < star.attributes.position.count; i++) colors.set([2.0, 1.5, 0.5], i * 3);
  star.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  parts.push(star);
  return mergeGeometries(parts);
}

let foliage = null;
let lights = null;
const geometryCache = {};

function geometryOf(kind) {
  if (!geometryCache[kind]) {
    if (kind === 'snowman') geometryCache.snowman = snowmanGeometry();
    else if (kind === 'tree') {
      foliage = snowyPineGeometry().scale(0.5, 0.5, 0.5);
      lights = treeLightsGeometry();
      geometryCache.tree = foliage;
    }
  }
  return geometryCache[kind];
}

// 按种类做出一件东西。override 用来画半透明的落点预览。
function build(kind, variant, override) {
  const group = new THREE.Group();
  if (kind === 'present') {
    const width = 0.34 + ((variant * 37) % 5) * 0.045;
    const gift = makeGift({
      size: [width, 0.26 + ((variant * 53) % 4) * 0.07, width * (0.84 + ((variant * 29) % 3) * 0.1)],
      paper: PAPER_NAMES[variant % PAPER_NAMES.length],
      ribbon: RIBBON_COLORS[(variant * 3 + 1) % RIBBON_COLORS.length],
      override,
    });
    // 礼物盒的盒身和丝带是按各自的大小现做的几何体（小雪人和小树共用缓存），取下时只有它们要释放。
    for (const mesh of gift.children) mesh.userData.disposableGeometry = true;
    group.add(...gift.children);
    group.userData.height = gift.userData.height;
  } else if (kind === 'snowpal') {
    const body = new THREE.Mesh(geometryOf('snowman'), override || painted);
    body.castShadow = !override;
    group.add(body);
  } else {
    const tree = new THREE.Mesh(geometryOf('tree'), override || (geometryCache.material ||= createPineMaterial('#1c6e3c', '#eef3fc')));
    tree.castShadow = !override;
    group.add(tree);
    if (!override) group.add(new THREE.Mesh(lights, geometryCache.bulbs ||= new THREE.MeshBasicMaterial({ vertexColors: true })));
  }
  return group;
}

// 每种东西点击判定用的大致球心与半径。
// spread 是脚下那圈阴影的大小。
const BOUNDS = {
  present: { center: [0, 0.2, 0], radius: 0.3, spread: 0.34 },
  snowpal: { center: [0, 0.38, 0], radius: 0.36, spread: 0.4 },
  sapling: { center: [0, 0.55, 0], radius: 0.5, spread: 0.48 },
};

export function canPlaceAt(x, z) {
  const distance = Math.hypot(x, z);
  return distance >= NEAREST && distance <= FARTHEST;
}

export function createGroundItems({ snowHeight, pickGeometry, pickMaterial, ghostMaterial }) {
  const group = new THREE.Group();
  const list = [];
  const pickables = [];
  const ghosts = {};
  let moving = false;

  function put(item, silent) {
    const { kind, x, z, r } = item;
    const base = snowHeight(x, z) - 0.025;
    item.group.position.set(x, base, z);
    item.group.rotation.y = r;
    item.scale = silent ? 1 : 0.01;
    item.hop = 0;
    item.group.scale.setScalar(item.scale);
  }

  function add(kind, x, z, r, { variant = list.length, silent = false } = {}) {
    const item = { kind, x, z, r, variant, group: build(kind, variant, null), born: nextOrder(), scale: 1, hop: 0, ground: true };
    const bounds = BOUNDS[kind] || BOUNDS.present;
    // 礼物盒的高矮各不相同，点击判定的球心按它自己的高度算。BOUNDS 里这份是所有摆件共用的，
    // 不能原地改它（原来那样改完会一直留在共用那份里），这里复制一份出来用。
    const box = kind === 'present' ? { ...bounds, center: [bounds.center[0], item.group.userData.height / 2, bounds.center[2]] } : bounds;
    const pick = new THREE.Mesh(pickGeometry, pickMaterial);
    pick.position.set(...box.center);
    pick.scale.setScalar(box.radius);
    pick.visible = false;
    pick.userData.item = item;
    item.pick = pick;
    item.group.add(pick);
    put(item, silent);
    // 东西和它脚下那圈阴影套在一层里，收起时一起收走。
    item.root = new THREE.Group();
    item.root.add(item.group, new THREE.Mesh(snowPatch(x, z, bounds.spread, bounds.spread), getShadeMaterial()));
    group.add(item.root);
    list.push(item);
    pickables.push(pick);
    return item;
  }

  function remove(item) {
    item.root.children[1].geometry.dispose();
    item.group.traverse((node) => {
      if (node.userData.disposableGeometry) node.geometry.dispose();
    });
    group.remove(item.root);
    list.splice(list.indexOf(item), 1);
    pickables.splice(pickables.indexOf(item.pick), 1);
  }

  return {
    group,
    list,
    pickables,
    add,
    remove,
    count: () => list.length,
    serialize: () => list.map(({ kind, x, z, r, variant }) => ({ kind, x: round(x), z: round(z), r: round(r), v: variant })),
    load(saved) {
      for (const item of [...list]) remove(item);
      for (const entry of Array.isArray(saved) ? saved.slice(0, MAX_GROUND_ITEMS) : []) {
        if (!entry || !GROUND_PLACEABLE.includes(entry.kind) || !Number.isFinite(entry.x) || !Number.isFinite(entry.z) || !canPlaceAt(entry.x, entry.z)) continue;
        add(entry.kind, entry.x, entry.z, Number.isFinite(entry.r) ? entry.r : 0, { variant: Number.isInteger(entry.v) ? Math.abs(entry.v) : list.length, silent: true });
      }
    },
    // 鼠标指到雪地上时，在落点显示一个半透明的预览。
    showGhost(kind, x, z, yaw) {
      if (!ghosts[kind]) {
        ghosts[kind] = build(kind, 0, ghostMaterial);
        ghosts[kind].visible = false;
        group.add(ghosts[kind]);
      }
      for (const ghost of Object.values(ghosts)) ghost.visible = false;
      const ghost = ghosts[kind];
      ghost.visible = true;
      ghost.position.set(x, snowHeight(x, z) - 0.025, z);
      ghost.rotation.y = yaw;
    },
    hideGhost() {
      for (const ghost of Object.values(ghosts)) ghost.visible = false;
    },
    // 点一下摆好的东西，它会轻轻跳一下。
    bop(item) {
      item.hop = 1;
    },
    // 还有没有摆件正在冒出来或者跳一下。画面暂停时用它判断还要不要继续画。
    active: () => moving,
    update(dt) {
      moving = false;
      for (const item of list) {
        if (item.scale < 1) {
          item.scale = Math.min(1, item.scale + dt / 0.3);
          item.group.scale.setScalar(Math.max(0.01, 1 - Math.pow(1 - item.scale, 3)));
          moving = true;
        } else if (item.hop > 0) {
          item.hop = Math.max(0, item.hop - dt * 2.6);
          item.group.position.y = snowHeight(item.x, item.z) - 0.025 + Math.sin(item.hop * 13) * 0.07 * item.hop;
          moving = true;
        }
      }
    },
  };
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}
