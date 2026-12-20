import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { snowHeight, snowPatch, getShadeMaterial } from './ground.js';
import { createRandom } from '../lib/noise.js';

// 礼物盒最多有 14 件。
export const MAX_GIFTS = 14;

// 包装纸在画布上画出来：圆点、条纹、格纹各一种，再加两种纯色。
const PAPERS = {
  dots: { base: '#a8162a', ink: '#f6e7cf' },
  stripe: { base: '#b9855a', ink: '#fdf5ea' },
  plaid: { base: '#1d3557', ink: '#e9f0f8' },
  cream: { base: '#f1e7d6', ink: '#f1e7d6' },
  pine: { base: '#14523a', ink: '#14523a' },
};
export const PAPER_NAMES = Object.keys(PAPERS);
export const RIBBON_COLORS = ['#f2d08a', '#a8162a', '#1f6a4a', '#f6efe2'];

function paperTexture(kind) {
  const { base, ink } = PAPERS[kind];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  if (kind === 'dots') {
    ctx.fillStyle = ink;
    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 8; column++) {
        ctx.beginPath();
        ctx.arc(column * 32 + (row % 2 ? 16 : 0) + 8, row * 32 + 8, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (kind === 'stripe') {
    ctx.fillStyle = ink;
    for (let x = 0; x < 256; x += 32) ctx.fillRect(x, 0, 11, 256);
  } else if (kind === 'plaid') {
    ctx.fillStyle = 'rgba(233,240,248,0.2)';
    for (let p = 0; p < 256; p += 64) {
      ctx.fillRect(p, 0, 26, 256);
      ctx.fillRect(0, p, 256, 26);
    }
    ctx.fillStyle = ink;
    for (let p = 46; p < 256; p += 64) {
      ctx.fillRect(p, 0, 3, 256);
      ctx.fillRect(0, p, 256, 3);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// 同一种包装纸、同一种丝带颜色共用一份材质，礼物再多也不会多出重复的贴图。
const materials = new Map();
const materialFor = (key, create) => {
  if (!materials.has(key)) materials.set(key, create());
  return materials.get(key);
};
const paperMaterial = (paper) => materialFor(`paper:${paper}`, () => new THREE.MeshStandardMaterial({ map: paperTexture(paper), roughness: 0.72, envMapIntensity: 0.4 }));
const ribbonMaterial = (ribbon) => materialFor(`ribbon:${ribbon}`, () => new THREE.MeshStandardMaterial({ color: ribbon, roughness: 0.42, metalness: 0.15, envMapIntensity: 0.6 }));

// 礼物盒：盒身、两条交叉的丝带，顶上一个蝴蝶结。// 同一种材质的零件合并成一个网格，所以一件礼物只画两次。override 是用来画半透明预览的材质。
export function makeGift({ size: [w, h, d], paper, ribbon, override = null }) {
  const gift = new THREE.Group();
  const band = Math.min(w, d) * 0.16;

  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), override || paperMaterial(paper));
  // 丝带和蝴蝶结合并成一个几何体。
  const knot = [
    new THREE.BoxGeometry(w + 0.012, h + 0.012, band),
    new THREE.BoxGeometry(band, h + 0.012, d + 0.012),
  ];
  const loopGeometry = new THREE.SphereGeometry(band * 0.78, 14, 10);
  for (const side of [-1, 1]) {
    const loop = loopGeometry.clone();
    loop.scale(1.25, 0.55, 0.8);
    loop.applyMatrix4(new THREE.Matrix4().makeRotationZ(side * -0.5));
    loop.translate(side * band * 0.8, h / 2 + band * 0.3, 0);
    knot.push(loop);
  }
  loopGeometry.dispose();
  const core = new THREE.SphereGeometry(band * 0.42, 10, 8).translate(0, h / 2 + band * 0.3, 0);
  knot.push(core);
  const ties = new THREE.Mesh(mergeGeometries(knot), override || ribbonMaterial(ribbon));
  for (const piece of knot) piece.dispose();

  gift.add(box, ties);
  gift.userData.height = h;
  return gift;
}

// 把一件礼物放到雪地上：底面略陷进雪里，看起来像是放了有一阵子了。
export function settleGift(gift, x, z, rotation, lift = 0) {
  gift.position.set(x, snowHeight(x, z) + gift.userData.height / 2 - 0.025 + lift, z);
  gift.rotation.y = rotation;
  for (const mesh of gift.children) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
  return gift;
}

export function createGifts() {
  const group = new THREE.Group();
  // 前六件的位置是安排好的，其余八件按固定的随机种子生成，按数量依次出现。
  const specs = [
    { size: [0.64, 0.5, 0.64], paper: 'dots', ribbon: '#f2d08a', x: 1.08, z: 1.12, rotation: 0.42 },
    { size: [0.34, 0.3, 0.34], paper: 'cream', ribbon: '#a8162a', x: 1.02, z: 1.16, rotation: 0.95, lift: 0.5 },
    { size: [0.5, 0.62, 0.5], paper: 'cream', ribbon: '#a8162a', x: -1.16, z: 0.94, rotation: -0.5 },
    { size: [0.8, 0.34, 0.54], paper: 'plaid', ribbon: '#f6efe2', x: -0.34, z: 1.78, rotation: 0.14 },
    { size: [0.42, 0.42, 0.42], paper: 'stripe', ribbon: '#1f6a4a', x: 1.62, z: 0.3, rotation: 0.8 },
    { size: [0.56, 0.44, 0.56], paper: 'pine', ribbon: '#f2d08a', x: -1.95, z: -0.15, rotation: 0.3 },
  ];
  const random = createRandom(31);
  for (let i = specs.length; i < MAX_GIFTS; i++) {
    const angle = random() * Math.PI * 2;
    const radius = 1.7 + random() * 0.8;
    const width = 0.3 + random() * 0.3;
    specs.push({
      size: [width, 0.26 + random() * 0.3, width * (0.8 + random() * 0.4)],
      paper: PAPER_NAMES[Math.floor(random() * PAPER_NAMES.length)],
      ribbon: RIBBON_COLORS[Math.floor(random() * RIBBON_COLORS.length)],
      x: Math.sin(angle) * radius,
      z: Math.cos(angle) * radius,
      rotation: random() * Math.PI,
    });
  }
  // 每件礼物外面套一层，连同它脚下那圈阴影一起显示和隐藏。
  const gifts = specs.map((spec) => {
    const holder = new THREE.Group();
    holder.add(settleGift(makeGift(spec), spec.x, spec.z, spec.rotation, spec.lift || 0));
    if (!spec.lift) holder.add(new THREE.Mesh(snowPatch(spec.x, spec.z, spec.size[0] * 0.95, spec.size[2] * 0.95), getShadeMaterial()));
    group.add(holder);
    return holder;
  });

  // 每件礼物（不含它脚下那圈阴影）原来的位置和朝向，树散开时从这里飘出去。
  const homes = gifts.map((holder) => ({ position: holder.children[0].position.clone(), quaternion: holder.children[0].quaternion.clone(), floating: false }));
  const floatOffset = new THREE.Vector3();
  const floatTurn = new THREE.Quaternion();

  return {
    group,
    // count 是礼物盒的总件数，从 0 到最多。
    setCount(count) {
      gifts.forEach((gift, index) => {
        gift.visible = index < count;
      });
    },
    // 树散开时礼物跟着飘起来，合拢时回到原位。每帧调用。
    float(scatter) {
      const amount = scatter.amount;
      // 礼物飘在空中时，真实影子也收掉（脚下那圈假的阴影是另一回事，下面单独管）。
      const lit = amount < 0.05;
      gifts.forEach((holder, index) => {
        const gift = holder.children[0];
        const home = homes[index];
        // 礼物飘走以后，雪地上那圈阴影先收起来，回来时再出现。
        if (holder.children[1]) holder.children[1].visible = amount < 0.3;
        gift.traverse((node) => {
          if (!('restShadow' in node.userData)) node.userData.restShadow = node.castShadow;
          node.castShadow = lit && node.userData.restShadow;
        });
        if (amount > 0) {
          scatter.pose(home.position, floatOffset, floatTurn);
          gift.position.copy(home.position).add(floatOffset);
          gift.quaternion.copy(home.quaternion).multiply(floatTurn);
          home.floating = true;
        } else if (home.floating) {
          gift.position.copy(home.position);
          gift.quaternion.copy(home.quaternion);
          home.floating = false;
        }
      });
    },
  };
}
