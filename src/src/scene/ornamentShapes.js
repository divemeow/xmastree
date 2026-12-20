import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 小雪人、姜饼人、礼物盒、圣诞袜、蝴蝶结、松果这六种挂饰各由许多小零件组成。
// 为了让每件挂饰只画一次，同一挂饰的全部零件先各自涂上颜色，再合并成一个几何体，全树共用这一份。
// 坐标约定：挂点是原点，挂饰垂在它的下方，正面朝向 +z。

// 挂绳的长度。
export const STRING = 0.1;

// 涂色挂饰共用的材质：颜色来自几何体自带的顶点色。
export const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.04, envMapIntensity: 0.7 });

const TAU = Math.PI * 2;
const place = new THREE.Matrix4();
const offset = new THREE.Vector3();
const angles = new THREE.Euler();
const spin = new THREE.Quaternion();
const size = new THREE.Vector3();
const tint = new THREE.Color();

// 给一个零件涂上单一的颜色，并把它摆到指定的位置、角度和大小，返回可以参与合并的几何体。
function part(geometry, color, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  // 合并要求所有零件都不带索引。
  const piece = geometry.index ? geometry.toNonIndexed() : geometry;
  offset.set(...position);
  angles.set(...rotation);
  spin.setFromEuler(angles);
  size.set(...scale);
  place.compose(offset, spin, size);
  piece.applyMatrix4(place);
  tint.set(color);
  const count = piece.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([tint.r, tint.g, tint.b], i * 3);
  piece.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return piece;
}

function snowman() {
  const snow = '#f1f5ff';
  const wool = '#c8203c';
  const coal = '#1c1c24';
  const carrot = '#f08a24';
  const twig = '#6b4a2e';
  const button = (y, z) => part(new THREE.SphereGeometry(0.007, 8, 6), coal, [0, y, z]);
  return mergeGeometries([
    part(new THREE.SphereGeometry(0.082, 20, 14), snow, [0, -0.196, 0]),
    part(new THREE.SphereGeometry(0.058, 18, 12), snow, [0, -0.092, 0]),
    part(new THREE.TorusGeometry(0.05, 0.014, 8, 18), wool, [0, -0.143, 0], [Math.PI / 2, 0, 0]),
    part(new THREE.ConeGeometry(0.046, 0.07, 16), wool, [0.006, -0.043, 0], [0, 0, -0.14]),
    part(new THREE.SphereGeometry(0.015, 10, 8), snow, [0.011, -0.009, 0]),
    part(new THREE.ConeGeometry(0.011, 0.044, 10), carrot, [0, -0.094, 0.072], [Math.PI / 2, 0, 0]),
    part(new THREE.SphereGeometry(0.0065, 8, 6), coal, [-0.02, -0.083, 0.052]),
    part(new THREE.SphereGeometry(0.0065, 8, 6), coal, [0.02, -0.083, 0.052]),
    button(-0.17, 0.081),
    button(-0.198, 0.082),
    button(-0.226, 0.076),
    part(new THREE.CylinderGeometry(0.004, 0.004, 0.08, 6), twig, [0.1, -0.158, 0], [0, 0, -1.1]),
    part(new THREE.CylinderGeometry(0.004, 0.004, 0.08, 6), twig, [-0.1, -0.158, 0], [0, 0, 1.1]),
  ]);
}

// 姜饼人由压扁的球和胶囊叠成：头、身子、两条胳膊和两条腿，上面点出白色的糖霜。
function gingerbread() {
  const dough = '#a5622f';
  const icing = '#fbf4e6';
  const dark = '#3a2414';
  const top = -STRING - 0.047;
  const at = (x, y, z = 0) => [x, top + y, z];
  const flat = [1, 1, 0.5];
  return mergeGeometries([
    part(new THREE.SphereGeometry(0.047, 18, 12), dough, at(0, 0), [0, 0, 0], flat),
    part(new THREE.SphereGeometry(0.052, 18, 12), dough, at(0, -0.088), [0, 0, 0], [0.84, 1.22, 0.42]),
    part(new THREE.CapsuleGeometry(0.021, 0.05, 4, 10), dough, at(0.076, -0.074), [0, 0, -2.03], flat),
    part(new THREE.CapsuleGeometry(0.021, 0.05, 4, 10), dough, at(-0.076, -0.074), [0, 0, 2.03], flat),
    part(new THREE.SphereGeometry(0.029, 14, 10), dough, at(0.104, -0.088), [0, 0, 0], flat),
    part(new THREE.SphereGeometry(0.029, 14, 10), dough, at(-0.104, -0.088), [0, 0, 0], flat),
    part(new THREE.CapsuleGeometry(0.022, 0.045, 4, 10), dough, at(0.034, -0.166), [0, 0, -0.3], flat),
    part(new THREE.CapsuleGeometry(0.022, 0.045, 4, 10), dough, at(-0.034, -0.166), [0, 0, 0.3], flat),
    part(new THREE.SphereGeometry(0.028, 14, 10), dough, at(0.045, -0.198), [0, 0, 0], [1.1, 0.8, 0.5]),
    part(new THREE.SphereGeometry(0.028, 14, 10), dough, at(-0.045, -0.198), [0, 0, 0], [1.1, 0.8, 0.5]),
    part(new THREE.SphereGeometry(0.0225, 12, 8), icing, at(0.098, -0.084), [0, 0, -2.03], [0.5, 1, 0.52]),
    part(new THREE.SphereGeometry(0.0225, 12, 8), icing, at(-0.098, -0.084), [0, 0, 2.03], [0.5, 1, 0.52]),
    part(new THREE.SphereGeometry(0.0235, 12, 8), icing, at(0.041, -0.184), [0, 0, 0], [1, 0.5, 0.52]),
    part(new THREE.SphereGeometry(0.0235, 12, 8), icing, at(-0.041, -0.184), [0, 0, 0], [1, 0.5, 0.52]),
    part(new THREE.SphereGeometry(0.006, 8, 6), dark, at(-0.017, 0.008, 0.0215)),
    part(new THREE.SphereGeometry(0.006, 8, 6), dark, at(0.017, 0.008, 0.0215)),
    part(new THREE.SphereGeometry(0.005, 8, 6), icing, at(-0.011, -0.016, 0.0225)),
    part(new THREE.SphereGeometry(0.005, 8, 6), icing, at(0, -0.019, 0.023)),
    part(new THREE.SphereGeometry(0.005, 8, 6), icing, at(0.011, -0.016, 0.0225)),
    part(new THREE.SphereGeometry(0.0065, 8, 6), icing, at(0, -0.062, 0.0205)),
    part(new THREE.SphereGeometry(0.0065, 8, 6), icing, at(0, -0.104, 0.0205)),
  ]);
}

// 礼物盒：盒身、盒盖、两条交叉的金色丝带，顶上一个小蝴蝶结。
function gift() {
  const paper = '#c2152f';
  const ribbon = '#e8b64c';
  const top = -STRING - 0.008;
  return mergeGeometries([
    part(new THREE.BoxGeometry(0.14, 0.116, 0.14), paper, [0, top - 0.064, 0]),
    part(new THREE.BoxGeometry(0.15, 0.028, 0.15), paper, [0, top - 0.014, 0]),
    part(new THREE.BoxGeometry(0.154, 0.122, 0.024), ribbon, [0, top - 0.064, 0]),
    part(new THREE.BoxGeometry(0.024, 0.122, 0.154), ribbon, [0, top - 0.064, 0]),
    part(new THREE.SphereGeometry(0.024, 12, 8), ribbon, [0.027, top + 0.006, 0], [0, 0, -0.5], [1.3, 0.6, 0.8]),
    part(new THREE.SphereGeometry(0.024, 12, 8), ribbon, [-0.027, top + 0.006, 0], [0, 0, 0.5], [1.3, 0.6, 0.8]),
    part(new THREE.SphereGeometry(0.013, 10, 8), ribbon, [0, top + 0.006, 0]),
  ]);
}

// 圣诞袜：一只红色袜子，袜口一圈米白色的翻边。
function stocking() {
  const red = '#c2152f';
  const cream = '#f6f1e6';
  const top = -STRING - 0.006;
  const shape = new THREE.Shape();
  shape.moveTo(-0.052, 0);
  shape.lineTo(0.052, 0);
  shape.lineTo(0.052, -0.1);
  shape.bezierCurveTo(0.052, -0.15, 0.07, -0.166, 0.1, -0.172);
  shape.bezierCurveTo(0.136, -0.179, 0.152, -0.198, 0.15, -0.222);
  shape.bezierCurveTo(0.148, -0.252, 0.124, -0.268, 0.094, -0.266);
  shape.lineTo(-0.016, -0.248);
  shape.bezierCurveTo(-0.044, -0.244, -0.052, -0.228, -0.052, -0.2);
  shape.lineTo(-0.052, 0);
  const body = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 2, curveSegments: 10 });
  return mergeGeometries([
    part(body, red, [0, top, -0.025]),
    part(new THREE.BoxGeometry(0.126, 0.042, 0.08), cream, [0, top - 0.018, 0]),
  ]);
}

// 蝴蝶结：两个红色的环、两条垂下的飘带，中间一粒金色的结。
function bow() {
  const velvet = '#c8203c';
  const gold = '#e8b64c';
  const middle = -STRING - 0.062;
  return mergeGeometries([
    part(new THREE.SphereGeometry(0.046, 16, 12), velvet, [0.058, middle, 0], [0, 0, -0.36], [1.32, 0.62, 0.5]),
    part(new THREE.SphereGeometry(0.046, 16, 12), velvet, [-0.058, middle, 0], [0, 0, 0.36], [1.32, 0.62, 0.5]),
    part(new THREE.ConeGeometry(0.026, 0.078, 10), velvet, [0.026, middle - 0.056, 0], [0, 0, 0.3], [1, 1, 0.45]),
    part(new THREE.ConeGeometry(0.026, 0.078, 10), velvet, [-0.026, middle - 0.056, 0], [0, 0, -0.3], [1, 1, 0.45]),
    part(new THREE.SphereGeometry(0.023, 14, 10), gold, [0, middle, 0], [0, 0, 0], [1, 0.9, 0.85]),
  ]);
}

// 松果：七层鳞片，每层七片，螺旋错开；越靠上颜色越浅。
function pinecone() {
  const pieces = [];
  const bottom = -STRING - 0.205;
  const scale = new THREE.SphereGeometry(0.024, 8, 6);
  for (let row = 0; row < 7; row++) {
    const t = row / 6;
    const y = bottom + t * 0.185;
    const ring = 0.066 * Math.sin(Math.PI * (0.14 + 0.78 * t));
    for (let j = 0; j < 7; j++) {
      const angle = (j / 7) * TAU + row * 0.45;
      const shade = (0.78 + t * 0.34) * (0.94 + ((j * 5 + row * 3) % 4) * 0.04);
      pieces.push(part(scale, new THREE.Color('#7a4b27').multiplyScalar(shade), [Math.cos(angle) * ring, y, Math.sin(angle) * ring], [0, Math.PI / 2 - angle, 0], [1, 0.62, 0.4]));
    }
  }
  pieces.push(part(new THREE.SphereGeometry(0.02, 8, 6), '#6b3f20', [0, bottom + 0.2, 0]));
  pieces.push(part(new THREE.SphereGeometry(0.022, 8, 6), '#6b3f20', [0, bottom - 0.004, 0]));
  return mergeGeometries(pieces);
}

const BUILDERS = { snowman, gingerbread, gift, stocking, bow, pinecone };
const cache = {};

// 每种挂饰的大致球心与半径，点击判定用。
export const SHAPE_BOUNDS = {
  snowman: { center: [0, -0.16, 0], radius: 0.13 },
  gingerbread: { center: [0, -0.2, 0], radius: 0.14 },
  gift: { center: [0, -STRING - 0.07, 0], radius: 0.11 },
  stocking: { center: [0.02, -STRING - 0.13, 0], radius: 0.14 },
  bow: { center: [0, -STRING - 0.07, 0], radius: 0.12 },
  pinecone: { center: [0, -STRING - 0.1, 0], radius: 0.11 },
};

export const SHAPE_TYPES = Object.keys(BUILDERS);

// 取某种挂饰合并好的几何体。第一次用到时才搭建，之后所有挂饰共用。
export function shapeGeometry(type) {
  if (!cache[type]) cache[type] = BUILDERS[type]();
  return cache[type];
}
