import * as THREE from 'three';
import { TREE, crownRadius } from './treeProfile.js';
import { scatterPieces } from './scatter.js';

// 彩带：一条绕在树冠外侧的缎带，走向与灯线相反，所以它会和灯串交错着绕上去。
// 缎带一边前进一边绕自身翻转：正面朝外时宽而亮，转到侧面时窄而暗，看起来像在闪闪流动。
// 整条彩带切成一小截一小截；树散开时每一截各自飘出去，而不是整条保持着原来的形状浮在空中（见 scatter.js）。
const TURNS = 5.5;
const TWISTS = 30;
const SEGMENTS = 560;
const PIECE_SEGMENTS = 4; // 每一小截占的网格段数
const HALF_WIDTH = 0.046;
const FULL_CIRCLE = Math.PI * 2;

function ribbonGeometry() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const pieceBases = [];
  const indices = [];
  const center = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const outward = new THREE.Vector3();
  const across = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const base = new THREE.Vector3();
  const point = (s, out) => {
    const y = TREE.base + 0.32 + s * (TREE.top - TREE.base - 0.95);
    const angle = 0.8 - s * FULL_CIRCLE * TURNS;
    const radius = crownRadius(y) + 0.115;
    return out.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
  };

  const pieces = Math.ceil(SEGMENTS / PIECE_SEGMENTS);
  for (let p = 0; p < pieces; p++) {
    const from = p * PIECE_SEGMENTS;
    const to = Math.min(SEGMENTS, from + PIECE_SEGMENTS);
    // 这一小截的基准点取它中间那一点的位置：散开时绕着自己转，合拢时回到这里。
    point((from + to) / 2 / SEGMENTS, base);
    const first = positions.length / 3;
    for (let i = from; i <= to; i++) {
      const s = i / SEGMENTS;
      point(s, center);
      // 最后一段向前已经没有点了，改用向后的两点来求方向，避免两点重合得到零向量。
      const forward = s + 0.002 <= 1;
      point(forward ? s + 0.002 : s - 0.002, ahead);
      tangent.subVectors(forward ? ahead : center, forward ? center : ahead).normalize();
      outward.set(center.x, 0, center.z).normalize();
      across.crossVectors(tangent, outward).normalize();
      const twist = s * FULL_CIRCLE * TWISTS;
      across.multiplyScalar(Math.cos(twist)).addScaledVector(outward, Math.sin(twist)).normalize();
      normal.crossVectors(tangent, across).normalize();
      for (const sign of [-1, 1]) {
        positions.push(center.x + across.x * HALF_WIDTH * sign, center.y + across.y * HALF_WIDTH * sign, center.z + across.z * HALF_WIDTH * sign);
        normals.push(normal.x, normal.y, normal.z);
        uvs.push(s * 40, (sign + 1) / 2);
        pieceBases.push(base.x, base.y, base.z);
      }
      if (i < to) {
        const k = first + (i - from) * 2;
        indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aPieceBase', new THREE.Float32BufferAttribute(pieceBases, 3));
  geometry.setIndex(indices);
  return geometry;
}

// 缎带的两面各用一个只画正面的网格：背面那个网格把三角形绕序反过来，法线也取反。
// 这样两面都由正面渲染，不需要双面材质。
function backFace(geometry) {
  const back = geometry.clone();
  const index = back.index.array;
  for (let i = 0; i < index.length; i += 3) {
    const swap = index[i + 1];
    index[i + 1] = index[i + 2];
    index[i + 2] = swap;
  }
  back.index.needsUpdate = true;
  const normal = back.attributes.normal;
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
  normal.needsUpdate = true;
  return back;
}

export function createGarland() {
  const group = new THREE.Group();
  // 金属材质靠环境贴图才有反光；设备不支持环境贴图时，靠这一点自发光保持颜色。
  const metals = [
    ['#e3ad48', 0.28],
    ['#dbe4ee', 0.24],
  ].map(([color, roughness]) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness, envMapIntensity: 1.3, emissive: color, emissiveIntensity: 0.16 }));
  const materials = {
    gold: metals[0],
    silver: metals[1],
    red: new THREE.MeshPhysicalMaterial({ color: '#c2152f', metalness: 0.15, roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.2 }),
  };
  // 树散开时，每一小截彩带各自飘出去（见 scatter.js）。
  for (const material of Object.values(materials)) scatterPieces(material);
  const front = new THREE.Mesh(ribbonGeometry(), materials.gold);
  const back = new THREE.Mesh(backFace(front.geometry), materials.gold);
  for (const face of [front, back]) {
    face.castShadow = true;
    group.add(face);
  }

  return {
    group,
    set(kind) {
      group.visible = kind !== 'none';
      if (materials[kind]) {
        front.material = materials[kind];
        back.material = materials[kind];
      }
    },
    // 每帧调用：碎片的飘动在显卡上做（见 scatter.js），这里只管影子跟着收掉或恢复——
    // 彩带飘在空中时不留在雪地上的影子，合拢到最后再恢复。
    update(scatter) {
      const lit = scatter.amount < 0.05;
      for (const face of [front, back]) face.castShadow = lit;
    },
  };
}
