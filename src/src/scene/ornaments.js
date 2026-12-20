import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { crownRadius } from './treeProfile.js';
import { glowTexture } from './textures.js';
import { createRandom } from '../lib/noise.js';
import { STRING, painted, shapeGeometry, SHAPE_TYPES, SHAPE_BOUNDS } from './ornamentShapes.js';
import { nextOrder } from '../lib/sequence.js';

// 挂饰：彩球、拐杖糖、雪花、铃铛、心愿卡、照片，以及合并成一体的六种小挂饰。
// 几何体和材质全树共用，每件挂饰只是一个绕挂点摆动的小组。
const GOLDEN = 2.39996;
const BAUBLES = [
  { color: '#c2152f', kind: 'gloss' },
  { color: '#e9b64a', kind: 'metal' },
  { color: '#f3ece0', kind: 'gloss' },
  { color: '#12724f', kind: 'gloss' },
];

let shared = null;

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function caneTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff8f0';
  ctx.fillRect(0, 0, 256, 32);
  ctx.fillStyle = '#d0203a';
  for (let x = 0; x < 256; x += 64) ctx.fillRect(x, 0, 32, 32);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(5, 1);
  return texture;
}

function tagTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 200;
  const ctx = canvas.getContext('2d');
  ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
  ctx.shadowBlur = 13;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#f8efdc';
  roundedRect(ctx, 9, 9, 302, 182, 23);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#c9a24a';
  roundedRect(ctx, 9, 9, 302, 182, 23);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(160, 39, 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#3b2a18';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const font = '"KaiTi", "STKaiti", "Noto Serif SC", "Songti SC", serif';
  const chars = Array.from(text.trim());
  if (chars.length <= 6) {
    ctx.font = `600 54px ${font}`;
    ctx.fillText(chars.join(''), 160, 122);
  } else {
    const cut = Math.ceil(chars.length / 2);
    ctx.font = `600 41px ${font}`;
    ctx.fillText(chars.slice(0, cut).join(''), 160, 96);
    ctx.fillText(chars.slice(cut).join(''), 160, 147);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// 照片挂饰的正面：米白色的相框，里面是照片，中间夹一道细金线。四角是圆的，圆角以外是透明的。
function photoTexture(canvas) {
  const width = canvas.width;
  const height = canvas.height;
  const side = Math.max(width, height);
  const scale = 256 / side;
  const card = document.createElement('canvas');
  card.width = Math.round(width * scale);
  card.height = Math.round(height * scale);
  const ctx = card.getContext('2d');
  const edge = Math.round(card.width * 0.055);
  const radius = Math.round(card.width * 0.07);
  ctx.fillStyle = '#f4ecdb';
  roundedRect(ctx, 0, 0, card.width, card.height, radius);
  ctx.fill();
  const inner = edge + Math.round(card.width * 0.014);
  ctx.save();
  ctx.beginPath();
  ctx.rect(inner, inner, card.width - inner * 2, card.height - inner * 2);
  ctx.clip();
  ctx.drawImage(canvas, inner, inner, card.width - inner * 2, card.height - inner * 2);
  ctx.restore();
  ctx.lineWidth = Math.max(1, Math.round(card.width * 0.006));
  ctx.strokeStyle = '#c9a24a';
  ctx.strokeRect(inner, inner, card.width - inner * 2, card.height - inner * 2);
  const texture = new THREE.CanvasTexture(card);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// 照片挂饰的背面：所有挂饰共用一张，像相纸的背面。
function photoBackTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#efe5d0';
  roundedRect(ctx, 0, 0, 128, 128, 9);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(201, 162, 74, 0.7)';
  roundedRect(ctx, 9, 9, 110, 110, 5);
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function getShared() {
  if (shared) return shared;
  const gold = new THREE.MeshPhysicalMaterial({ color: '#e3ad48', metalness: 1, roughness: 0.24, envMapIntensity: 1.3 });
  const hanger = mergeGeometries([
    new THREE.CylinderGeometry(0.004, 0.004, STRING, 5).translate(0, -STRING / 2, 0),
    new THREE.TorusGeometry(0.018, 0.005, 6, 12).translate(0, -STRING - 0.014, 0),
  ]);
  const hangerWithCap = mergeGeometries([
    hanger,
    new THREE.CylinderGeometry(0.03, 0.042, 0.05, 12).translate(0, -STRING - 0.052, 0),
  ]);

  const canePoints = [new THREE.Vector3(0, -0.44, 0), new THREE.Vector3(0, -0.31, 0), new THREE.Vector3(0, -0.19, 0)];
  for (let k = 1; k <= 10; k++) {
    const angle = (k / 10) * Math.PI;
    canePoints.push(new THREE.Vector3(-0.075 + 0.075 * Math.cos(angle), -0.19 + 0.075 * Math.sin(angle), 0));
  }
  canePoints.push(new THREE.Vector3(-0.15, -0.23, 0));
  const cane = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(canePoints), 72, 0.027, 10).translate(0, 0.089, 0);

  const flakeShape = new THREE.Shape();
  for (let i = 0; i < 12; i++) {
    const radius = i % 2 === 0 ? 0.14 : 0.034;
    const angle = Math.PI / 2 + (i * Math.PI) / 6;
    if (i === 0) flakeShape.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    else flakeShape.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  flakeShape.closePath();
  const flake = new THREE.ExtrudeGeometry(flakeShape, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 });

  const bellProfile = [
    [0.001, 0], [0.016, 0], [0.03, -0.012], [0.036, -0.035], [0.04, -0.07], [0.046, -0.105],
    [0.062, -0.13], [0.072, -0.14], [0.068, -0.147], [0.05, -0.14], [0.001, -0.13],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const bell = mergeGeometries([
    new THREE.LatheGeometry(bellProfile, 28),
    new THREE.SphereGeometry(0.016, 10, 8).translate(0, -0.15, 0),
    new THREE.TorusGeometry(0.016, 0.005, 6, 12).translate(0, 0.012, 0),
  ]);

  shared = {
    gold,
    hanger,
    hangerWithCap,
    sphere: new THREE.SphereGeometry(0.15, 32, 22),
    cane,
    flake,
    bell,
    tag: new THREE.PlaneGeometry(0.3, 0.1875),
    photoBack: new THREE.MeshStandardMaterial({ map: photoBackTexture(), alphaTest: 0.5, roughness: 0.88 }),
    clip: new THREE.BoxGeometry(0.036, 0.03, 0.014),
    string: new THREE.CylinderGeometry(0.004, 0.004, STRING + 0.03, 5).translate(0, -(STRING + 0.03) / 2, 0),
    caneMaterial: new THREE.MeshPhysicalMaterial({ map: caneTexture(), roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 }),
    flakeMaterial: new THREE.MeshStandardMaterial({ color: '#f4fbff', metalness: 0.55, roughness: 0.28, emissive: '#bfe6ff', emissiveIntensity: 0.4 }),
    pickGeometry: new THREE.SphereGeometry(1, 8, 6),
    pickMaterial: new THREE.MeshBasicMaterial(),
    baubleMaterials: BAUBLES.map(({ color, kind }) =>
      kind === 'metal'
        ? new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: 0.2, envMapIntensity: 1.4 })
        : new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.1 }),
    ),
  };
  return shared;
}

// 按类型拼出一件挂饰的网格，返回网格数组和用于点击判定的大致球心与半径。
// photoOf 用照片的编号取到它缩小后的画布，只在 type 是 photo 时用到。
function build(type, text, variant, override, photoOf) {
  const kit = getShared();
  const meshes = [];
  const materialOf = (material) => override || material;
  let center = new THREE.Vector3(0, -0.29, 0);
  let radius = 0.16;

  if (type === 'candy') {
    meshes.push(new THREE.Mesh(kit.cane, materialOf(kit.caneMaterial)));
    center.set(-0.05, -0.2, 0);
    radius = 0.15;
  } else if (type === 'snowflake') {
    meshes.push(new THREE.Mesh(kit.string, materialOf(kit.gold)));
    const flake = new THREE.Mesh(kit.flake, materialOf(kit.flakeMaterial));
    flake.position.y = -STRING - 0.145;
    meshes.push(flake);
    center.set(0, -STRING - 0.145, 0);
    radius = 0.13;
  } else if (type === 'bell') {
    meshes.push(new THREE.Mesh(kit.hanger, materialOf(kit.gold)));
    const bell = new THREE.Mesh(kit.bell, materialOf(kit.gold));
    bell.position.y = -STRING - 0.028;
    meshes.push(bell);
    center.set(0, -STRING - 0.1, 0);
    radius = 0.09;
  } else if (type === 'wish') {
    meshes.push(new THREE.Mesh(kit.string, materialOf(kit.gold)));
    const texture = override ? null : tagTexture(text);
    const material = override || new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 0.85, side: THREE.DoubleSide });
    const card = new THREE.Mesh(kit.tag, material);
    card.position.y = -STRING - 0.09375;
    // 每张心愿卡都有自己的贴图和材质，取下时需要释放。
    card.userData.disposable = !override;
    meshes.push(card);
    center.set(0, -STRING - 0.094, 0);
    radius = 0.15;
  } else if (type === 'photo') {
    // 照片：一根挂绳和一个金色的小夹子，下面挂着相框。相框很薄、两面都要看得见，所以用两个只画正面的网格，
    // 一个朝前贴着照片，一个朝后贴着相纸的背面，中间留出一点距离。
    const canvas = photoOf(text);
    if (canvas) {
      const wide = canvas.width >= canvas.height;
      const width = wide ? 0.3 : (0.3 * canvas.width) / canvas.height;
      const height = wide ? (0.3 * canvas.height) / canvas.width : 0.3;
      const texture = photoTexture(canvas);
      const plane = new THREE.PlaneGeometry(width, height);
      // 照片自己带一点点亮度，夜里挂在树的背光面也看得清。
      const front = new THREE.Mesh(plane, override || new THREE.MeshStandardMaterial({ map: texture, alphaTest: 0.5, roughness: 0.5, emissive: '#ffffff', emissiveMap: texture, emissiveIntensity: 0.26 }));
      front.position.set(0, -STRING - 0.03 - height / 2, 0.0012);
      const back = new THREE.Mesh(plane, override || kit.photoBack);
      back.rotation.y = Math.PI;
      back.position.set(0, -STRING - 0.03 - height / 2, -0.0012);
      // 正面的贴图和材质是这张照片自己的，取下时需要释放；背面所有照片共用。
      front.userData.disposable = !override;
      // 相片这一片是按这张照片的大小现做的几何体（正面背面共用），取下时跟着释放。
      front.userData.disposableGeometry = true;
      const clip = new THREE.Mesh(kit.clip, materialOf(kit.gold));
      clip.position.y = -STRING - 0.018;
      meshes.push(new THREE.Mesh(kit.string, materialOf(kit.gold)), front, back, clip);
      center.set(0, -STRING - 0.03 - height / 2, 0);
      radius = Math.max(width, height) / 2 + 0.03;
    } else {
      // 找不到这张照片（已经被删掉）时，退回成一个彩球，树上不会留下一个空位。
      meshes.push(new THREE.Mesh(kit.hangerWithCap, materialOf(kit.gold)));
      const ball = new THREE.Mesh(kit.sphere, materialOf(kit.baubleMaterials[variant % BAUBLES.length]));
      ball.position.y = -0.315;
      meshes.push(ball);
      center.set(0, -0.315, 0);
      radius = 0.13;
    }
  } else if (SHAPE_TYPES.includes(type)) {
    // 小雪人、姜饼人等：一根挂绳，加一个涂好颜色、合并成一体的几何体，所以也只画两次。
    meshes.push(new THREE.Mesh(kit.string, materialOf(kit.gold)));
    const body = new THREE.Mesh(shapeGeometry(type), materialOf(painted));
    meshes.push(body);
    const bounds = SHAPE_BOUNDS[type];
    center.set(...bounds.center);
    radius = bounds.radius;
  } else {
    meshes.push(new THREE.Mesh(kit.hangerWithCap, materialOf(kit.gold)));
    const ball = new THREE.Mesh(kit.sphere, materialOf(kit.baubleMaterials[variant % BAUBLES.length]));
    ball.position.y = -0.315;
    meshes.push(ball);
    center.set(0, -0.315, 0);
    radius = 0.13;
  }
  // 挂饰都很小，落在树上的影子看不出来，所以不让它们投影：挂满时每帧能少两百多次绘制。
  for (const mesh of meshes) {
    mesh.castShadow = false;
  }
  return { meshes, center, radius };
}

// 默认装饰按表面积均匀铺在树冠上，各种挂饰按下面的件数比例混在一起，以彩球为主。
const MIX = [
  ['bauble', 17], ['candy', 6], ['snowflake', 5], ['bell', 4], ['gift', 4],
  ['stocking', 3], ['bow', 3], ['pinecone', 3], ['snowman', 2], ['gingerbread', 2],
];
const MIX_TOTAL = MIX.reduce((sum, [, weight]) => sum + weight, 0);

// seed 不同，挂饰的种类和方位就不同，所以“换一套”可以得到不同的排列。
function defaultLayout(count, seed = 1) {
  const random = createRandom(seed);
  const layout = [];
  for (let i = 0; i < count; i++) {
    const t = 1 - Math.pow(1 - (i + 0.5) / count, 1 / 1.9);
    let roll = random() * MIX_TOTAL;
    let type = 'bauble';
    for (const [name, weight] of MIX) {
      roll -= weight;
      if (roll < 0) {
        type = name;
        break;
      }
    }
    layout.push({
      type,
      y: 0.95 + t * 2.7,
      a: i * GOLDEN + 0.6 + (random() - 0.5) * 0.3,
      text: '',
    });
  }
  return layout;
}

function easeOutBack(x) {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export function createOrnaments({ photoOf = () => null } = {}) {
  const kit = getShared();
  const group = new THREE.Group();
  const list = [];
  const pickables = [];
  const bursts = [];
  const ghostMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthWrite: false });
  let variant = 0;
  let ghost = null;
  let ghostKey = '';
  // 树散开时挂饰的偏移和转动。
  const floatOffset = new THREE.Vector3();
  const floatTurn = new THREE.Quaternion();

  // 挂饰垂挂在挂点下方，而树冠越往下越宽，所以按挂饰下端所在的高度来算挂点的半径，
  // 让整件挂饰都落在针叶层外面，不会被前面的针叶挡住。
  function hangRadius(y) {
    return Math.max(crownRadius(y), crownRadius(y - 0.45)) + 0.2;
  }

  function makePivot(y, angle) {
    const pivot = new THREE.Group();
    const radius = hangRadius(y);
    pivot.position.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
    pivot.rotation.y = angle;
    pivot.add(new THREE.Group());
    group.add(pivot);
    return pivot;
  }

  function add(type, text = '', y, angle, silent = false) {
    const pivot = makePivot(y, angle);
    const swing = pivot.children[0];
    const parts = build(type, text, variant, null, photoOf);
    if (type === 'bauble') variant++;
    for (const mesh of parts.meshes) swing.add(mesh);
    // 点击范围略小于挂饰的外观，这样挂饰多了以后，点到树身仍然容易挂上新的。
    const pick = new THREE.Mesh(kit.pickGeometry, kit.pickMaterial);
    pick.position.copy(parts.center);
    pick.scale.setScalar(parts.radius);
    pick.visible = false;
    swing.add(pick);
    const random = Math.random();
    const item = {
      type,
      text,
      y,
      angle,
      pivot,
      swing,
      pick,
      ax: 0,
      az: 0,
      vx: 0,
      vz: 0,
      tilt: (random - 0.5) * 0.12,
      phase: random * Math.PI * 2,
      age: silent ? 1 : 0,
      born: nextOrder(),
      // 挂点的原位和原来的朝向。树散开时挂饰从这里飘出去，合拢时回到这里。
      home: pivot.position.clone(),
      homeQuat: pivot.quaternion.clone(),
      floating: false,
    };
    pick.userData.item = item;
    list.push(item);
    pickables.push(pick);
    if (!silent) {
      item.vx = 1.1;
      item.vz = (random - 0.5) * 0.8;
    }
    return item;
  }

  function remove(item) {
    item.pivot.traverse((node) => {
      if (node.userData.disposable) {
        node.material.map.dispose();
        node.material.dispose();
      }
      if (node.userData.disposableGeometry) node.geometry.dispose();
    });
    group.remove(item.pivot);
    list.splice(list.indexOf(item), 1);
    pickables.splice(pickables.indexOf(item.pick), 1);
  }

  // 挂上装饰时的一次性星光：粒子飞散后消失，不循环。
  let burstTexture = null;
  function burst(point) {
    const count = 26;
    const positions = new Float32Array(count * 3);
    const velocities = [];
    for (let i = 0; i < count; i++) {
      positions.set([point.x, point.y, point.z], i * 3);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 0.9 + Math.random() * 1.1;
      velocities.push(new THREE.Vector3(Math.sin(phi) * Math.cos(theta) * speed, Math.cos(phi) * speed * 0.8 + 0.5, Math.sin(phi) * Math.sin(theta) * speed));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    // 星光的贴图所有粒子共用一张，消失时只释放各自的几何体和材质。
    burstTexture = burstTexture || glowTexture(64, 0.3, 2);
    const material = new THREE.PointsMaterial({ map: burstTexture, color: '#ffe9b0', size: 0.09, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const points = new THREE.Points(geometry, material);
    group.add(points);
    bursts.push({ points, velocities, age: 0 });
  }

  return {
    group,
    list,
    pickables,
    add,
    remove,
    burst,
    kit,
    ghostMaterial,
    // 点一下挂饰：给它一个冲量，它会荡几下再停。
    push(item) {
      item.vx += 1.5;
      item.vz += (Math.random() - 0.5) * 1.2;
    },
    // 所有挂饰都停稳了、也没有正在散开的星光时为真。画面暂停时用它判断还要不要继续画。
    isResting() {
      if (bursts.length) return false;
      return list.every((item) => item.age >= 1 && Math.abs(item.vx) + Math.abs(item.vz) + Math.abs(item.ax) + Math.abs(item.az) < 0.004);
    },
    count: () => list.length,
    serialize: () => list.map(({ type, text, y, angle }) => ({ type, text, y, a: angle })),
    // layout 为空时按 fallbackCount 件默认装饰来挂，seed 决定这一套的排列。extra 接在后面一起挂上（照片挂饰从这里进来）。
    load(layout, fallbackCount = 42, seed = 1, extra = []) {
      for (const item of [...list]) remove(item);
      variant = 0;
      for (const { type, text = '', y, a } of [...(layout || defaultLayout(fallbackCount, seed)), ...extra]) add(type, text, y, a, true);
    },
    rebuildGhost(type, text) {
      const key = `${type}:${text}`;
      if (key === ghostKey) return;
      ghostKey = key;
      // 旧的预览里按大小现做的几何体（比如照片相框）换掉时释放，别越攒越多。
      if (ghost) {
        ghost.traverse((node) => {
          if (node.userData.disposableGeometry) node.geometry.dispose();
        });
        group.remove(ghost);
      }
      ghost = makePivot(2, 0);
      const parts = build(type, text, 0, ghostMaterial, photoOf);
      for (const mesh of parts.meshes) ghost.children[0].add(mesh);
      ghost.visible = false;
    },
    moveGhost(y, angle) {
      if (!ghost) return;
      const radius = hangRadius(y);
      ghost.position.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
      ghost.rotation.y = angle;
      ghost.visible = true;
    },
    hideGhost() {
      if (ghost) ghost.visible = false;
    },
    // 拖动视角时给所有挂饰一个冲量，它们会跟着荡几下。sway 为 0 时没有风。
    impulse(dx, dz) {
      for (const item of list) {
        item.vx += dx;
        item.vz += dz;
      }
    },
    update(dt, time, sway, scatter) {
      // 树散开时挂饰跟着飘起来；合拢以后回到原来的挂点。
      const float = scatter && scatter.amount > 0;
      for (const item of list) {
        if (float) {
          scatter.pose(item.home, floatOffset, floatTurn);
          item.pivot.position.copy(item.home).add(floatOffset);
          item.pivot.quaternion.copy(item.homeQuat).multiply(floatTurn);
          item.floating = true;
        } else if (item.floating) {
          item.pivot.position.copy(item.home);
          item.pivot.quaternion.copy(item.homeQuat);
          item.floating = false;
        }
        item.vx += (-46 * item.ax - 4.2 * item.vx) * dt;
        item.vz += (-46 * item.az - 4.2 * item.vz) * dt;
        item.ax += item.vx * dt;
        item.az += item.vz * dt;
        if (sway) item.az += Math.sin(time * 0.8 + item.phase) * 0.0009 * sway;
        item.age = Math.min(1, item.age + dt / 0.32);
        item.swing.rotation.x = item.ax;
        item.swing.rotation.z = item.az + item.tilt;
        item.swing.scale.setScalar(item.age >= 1 ? 1 : Math.max(0.01, easeOutBack(item.age)));
      }
      for (let i = bursts.length - 1; i >= 0; i--) {
        const { points, velocities, age } = bursts[i];
        const next = age + dt;
        if (next >= 0.85) {
          group.remove(points);
          points.geometry.dispose();
          points.material.dispose();
          bursts.splice(i, 1);
          continue;
        }
        const positions = points.geometry.attributes.position;
        for (let k = 0; k < velocities.length; k++) {
          velocities[k].y -= 1.3 * dt;
          positions.setXYZ(k, positions.getX(k) + velocities[k].x * dt, positions.getY(k) + velocities[k].y * dt, positions.getZ(k) + velocities[k].z * dt);
        }
        positions.needsUpdate = true;
        points.material.opacity = 1 - next / 0.85;
        bursts[i].age = next;
      }
    },
  };
}
