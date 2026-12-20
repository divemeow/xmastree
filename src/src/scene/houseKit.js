import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// 圣诞小屋的绘图小工具：拼模型用的几种基本形状、给零件涂顶点色的办法，
// 以及把零件按“表面质感”分进几只桶、最后每只桶合并成一个网格的做法。
// 这里的 ball、stick、paint、carve 是从 props.js 里照搬过来的，小屋不改动原来的文件，所以自己带一份。
// 屋子是四面墙齐全的，镜头能绕着它转一整圈。所以桶分成五套：屋里那些不归任何一面墙的东西一套，
// 四面墙（连同挂在墙上的东西）各一套，见 createKit 最后的 scope。每套还是每种质感只画一次。

export const HALF = Math.PI / 2;
const UP = new THREE.Vector3(0, 1, 0);

// 可以复现的随机数：带一个种子，每次打开小屋时霜花、石块、地板的样子都一样。
export function createRandom(seed = 1) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 单位球拉成椭球，再移到 (x, y, z)。
export function ball(rx, ry, rz, x = 0, y = 0, z = 0, sides = 10, rings = 7) {
  return new THREE.SphereGeometry(1, sides, rings).scale(rx, ry, rz).translate(x, y, z);
}

// 一根从 from 长到 to 的细棍，底端半径 r0，顶端 r1。
export function stick(from, to, r0, r1, sides = 6) {
  const start = new THREE.Vector3(...from);
  const way = new THREE.Vector3(...to).sub(start);
  const length = way.length();
  const geometry = new THREE.CylinderGeometry(r1, r0, length, sides, 1);
  geometry.translate(0, length / 2, 0);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, way.normalize()));
  return geometry.translate(start.x, start.y, start.z);
}

// 木纹贴图是顺着 v 方向画的。盒子的每个面原本都把整张贴图铺满，大小不同的盒子木纹粗细就不一样，
// 所以按每个面的实际尺寸把贴图的重复次数放大，木纹的粗细才和真实大小对得上。
function grainBox(geometry, w, h, d, unit) {
  const uv = geometry.attributes.uv;
  const sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let face = 0; face < 6; face++) {
    for (let k = 0; k < 4; k++) {
      const i = face * 4 + k;
      uv.setXY(i, (uv.getX(i) * sizes[face][0]) / unit, (uv.getY(i) * sizes[face][1]) / unit);
    }
  }
  return geometry;
}

// 一个盒子，中心在 (x, y, z)。
export function box(w, h, d, x = 0, y = 0, z = 0) {
  return grainBox(new THREE.BoxGeometry(w, h, d), w, h, d, 0.45).translate(x, y, z);
}

// 四个角是圆的盒子，做坐垫、枕头、沙发这一类软乎乎的东西。radius 是圆角的大小。
export function rbox(w, h, d, radius, x = 0, y = 0, z = 0) {
  return new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, w / 2, h / 2, d / 2)).translate(x, y, z);
}

// 竖着放的圆台（上下半径可以不同），中心在 (x, y, z)。
export function cyl(rTop, rBottom, height, x = 0, y = 0, z = 0, sides = 12) {
  return new THREE.CylinderGeometry(rTop, rBottom, height, sides).translate(x, y, z);
}

// 给几何体涂上顶点色，让颜色不同的零件可以共用一种材质、合并成一次绘制。
// color 可以是一种颜色，也可以是按顶点的位置和法线返回颜色的函数。
export function paint(geometry, color) {
  const fixed = typeof color === 'string' ? new THREE.Color(color) : color;
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    let shade = fixed.isColor ? fixed : fixed(position.getX(i), position.getY(i), position.getZ(i), normal.getX(i), normal.getY(i), normal.getZ(i));
    // 按位置给颜色的函数图省事时可以直接返回一种颜色的写法，这里替它转成颜色对象
    if (typeof shade === 'string') shade = new THREE.Color(shade);
    colors[i * 3] = shade.r;
    colors[i * 3 + 1] = shade.g;
    colors[i * 3 + 2] = shade.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

// 把贴图在一个几何体上的重复次数放大。圆木和圆棍的贴图原本把整张图铺满整根，木头越长纹路就被拉得越长。
export function repeatUV(geometry, across, along) {
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * across, uv.getY(i) * along);
  return geometry;
}

// 把带索引的几何体展开成不带索引的。带索引和不带索引的几何体不能合并，所以合并前先统一。
export function solid(geometry) {
  return geometry.index ? geometry.toNonIndexed() : geometry;
}

// 把几个几何体合并成一个。用完的旧几何体顺手释放掉。
export function merge(list) {
  const merged = mergeGeometries(list.map(solid));
  for (const part of list) part.dispose();
  return merged;
}

// 把一段墙沿长度方向挖掉几个洞（[起点, 终点]），返回剩下的各段。
export function carve(from, to, holes) {
  const spans = [];
  let cursor = from;
  for (const [start, end] of holes.slice().sort((a, b) => a[0] - b[0])) {
    if (start > cursor) spans.push([cursor, start]);
    cursor = Math.max(cursor, end);
  }
  if (cursor < to) spans.push([cursor, to]);
  return spans;
}

// 一个“摆放”：先把东西按 pitch（前后仰俯）、yaw（左右转向）、roll（左右倾斜）转好，再移到 (x, y, z)。
export function pose(x, y, z, yaw = 0, pitch = 0, roll = 0, scale = 1) {
  const matrix = new THREE.Matrix4();
  matrix.makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
  if (scale !== 1) matrix.scale(new THREE.Vector3(scale, scale, scale));
  matrix.setPosition(x, y, z);
  return matrix;
}

// 按 matrix 把一组零件（它们在自己的小坐标里拼好）一起搬到房间的位置上。
export function put(list, matrix) {
  for (const part of list) part.applyMatrix4(matrix);
  return list;
}

// 木纹：接近白色的一张图，只有顺着 v 方向的深浅条纹。它和顶点色相乘，顶点色决定木头的颜色，这张图只负责纹路。
export function grainTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const random = createRandom(61);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 420; i++) {
    const x = random() * size;
    const width = 0.6 + random() * 2.2;
    const dark = 0.03 + random() * 0.11;
    ctx.strokeStyle = `rgba(92,58,30,${dark})`;
    ctx.lineWidth = width;
    ctx.beginPath();
    // 纹路不是笔直的，中间稍微弯一点；两头接到画布的另一头，重复铺开时才接得上
    const drift = (random() - 0.5) * 10;
    ctx.moveTo(x, -4);
    ctx.bezierCurveTo(x + drift, size * 0.33, x - drift, size * 0.66, x, size + 4);
    ctx.stroke();
  }
  // 几个节疤
  for (let i = 0; i < 4; i++) {
    const x = random() * size;
    const y = random() * size;
    for (let ring = 5; ring > 0; ring--) {
      ctx.strokeStyle = `rgba(92,58,30,${0.05 + ring * 0.012})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x, y, ring * 2.6, ring * 5.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  return toTexture(canvas, true);
}

// 石头的斑点：同样是接近白色、只负责质感的图。
export function speckleTexture(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const random = createRandom(62);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i++) {
    const shade = random() < 0.5 ? 255 : 70;
    ctx.fillStyle = `rgba(${shade},${shade},${shade},${0.04 + random() * 0.1})`;
    const r = 0.4 + random() * 1.3;
    ctx.fillRect(random() * size, random() * size, r, r);
  }
  return toTexture(canvas, true);
}

export function toTexture(canvas, repeat = false) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

// 一组会发光的小点，做法和 glowPoints.js 相同：全部画在一个点集里，不管有多少个点都只画一次。
// 点的大小跟着画面区域的像素比变化，所以像素比由外面传进来（见 house.js 的 setPixelRatio）。
const glowVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uBlink;
  uniform float uScale;
  uniform float uMaxSize;
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float wave = 1.0 - uBlink * (0.5 + 0.5 * sin(uTime * (0.8 + aPhase * 0.9) + aPhase * 6.2831));
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.2, -mv.z);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min(aSize * uPixelRatio * uScale / dist, uMaxSize * uPixelRatio);
    vColor = aColor;
    vAlpha = wave;
  }
`;

const glowFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uStrength;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float mask = texture2D(uMap, gl_PointCoord).a;
    gl_FragColor = vec4(vColor * uStrength * vAlpha, mask * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// points 是 [{ position, color, size, phase }]，颜色是线性的倍数，可以大于 1，辉光会把它们点亮。
export function createGlowPoints(points, { map, strength = 1, blink = 0, scale = 60, maxSize = 48 } = {}) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((point) => point.position), 3));
  geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(points.flatMap((point) => point.color), 3));
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(points.map((point) => point.size), 1));
  geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(points.map((point) => point.phase ?? Math.random()), 1));
  const uniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: 1 },
    uBlink: { value: blink },
    uScale: { value: scale },
    uMaxSize: { value: maxSize },
    uStrength: { value: strength },
    uMap: { value: map },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: glowVertex,
    fragmentShader: glowFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const object = new THREE.Points(geometry, material);
  object.frustumCulled = false;
  return { object, uniforms };
}

// 几种表面质感。小木头、石头、布、光滑的玩具、金属、松针各用一种材质，
// 颜色全部来自顶点色，所以同一种质感的零件不论多少种颜色，都只画一次。
const FINISH = {
  // 环境贴图带来的反射和那一点均匀的亮，各种材质要的多少不一样：金属和光滑的玩具要多一些，
  // 布和松针只要一点点。环境贴图整体偏亮，这里都取得不大，屋里的明暗主要还是由炉火和几盏灯决定。
  wood: { roughness: 0.76, envMapIntensity: 0.3 },
  stone: { roughness: 0.95, envMapIntensity: 0.14 },
  cloth: { roughness: 1, envMapIntensity: 0.06 },
  gloss: { roughness: 0.34, envMapIntensity: 0.5 },
  metal: { roughness: 0.36, metalness: 0.8, envMapIntensity: 1 },
  pine: { roughness: 0.74, envMapIntensity: 0.08 },
};

// 把一套桶里的零件按质感合并成网格。casters 里列出的质感要给炉火投影，别的小东西不投影，每帧能少画不少。
// tag 用来看出这个网格归哪一组（比如归哪一面墙）。
function buildParts(set, casters, tag) {
  const meshes = {};
  for (const [name, list] of Object.entries(set.parts)) {
    if (!list.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(list), set.materials[name]);
    mesh.castShadow = casters.includes(name);
    mesh.receiveShadow = true;
    mesh.name = `house-${tag || ''}${tag ? '-' : ''}${name}`;
    meshes[name] = mesh;
    for (const part of list) part.dispose();
  }
  return meshes;
}

export function createKit() {
  const grain = grainTexture();
  const speckle = speckleTexture();
  const materials = {};
  for (const [name, options] of Object.entries(FINISH)) {
    materials[name] = new THREE.MeshStandardMaterial({ vertexColors: true, ...options });
  }
  materials.wood.map = grain;
  materials.stone.map = speckle;
  // 自己会发光的小零件（烧红的炭、小屋模型里亮着的窗）：不受灯光影响，顶点色可以大于 1，辉光会把它们点亮。
  materials.glow = new THREE.MeshBasicMaterial({ vertexColors: true });

  // 一套桶：每一种质感一只，另外加一只放自己会发光的零件。这里做出一套“自己的桶”，
  // 同时给出往桶里放零件的 add 和 mesh 两个办法。
  // 小屋的主体用一套，四面墙各用一套（见下面的 scope）：它们共用上面同一套材质，只是零件分开合并成不同的网格，
  // 这样镜头转到哪一侧，那一面墙连同挂在它上面的东西就能整组藏起来，屋里别的东西不受影响。
  // alias 是“并桶”：写明哪种质感的小零件改放进另一种质感的桶里。四面墙各有一套桶以后，一套桶里哪怕只有一个小零件，
  // 也要多画一次；墙上的小铜钉、松针这些芝麻大的东西，改放进质感相近的桶里，看上去没有分别，每帧能少画几次。
  const fork = (alias = {}) => {
    const parts = Object.fromEntries(Object.keys(FINISH).map((name) => [name, []]));
    parts.glow = [];
    return {
      parts,
      materials,
      // 把一个不会动的零件放进某只桶里。color 可以是一种颜色，也可以是 paint 说的那种函数。
      add(bucket, geometry, color) {
        parts[alias[bucket] || bucket].push(solid(color ? paint(geometry, color) : geometry));
      },
      // 需要单独动起来的零件：质感和桶里的一样，但自己成一个网格。
      mesh(bucket, geometries, castShadow = false) {
        const mesh = new THREE.Mesh(merge(Array.isArray(geometries) ? geometries : [geometries]), materials[bucket]);
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        return mesh;
      },
    };
  };
  const kit = fork();
  const scopes = {};
  // 取出（第一次用时新建）一套归某个名字的桶。名字用墙的方向：'back'、'left'、'right'、'front'。
  // alias 是并桶的写法（见上面），第一次取出这套桶时给出。
  kit.scope = (name, alias) => scopes[name] || (scopes[name] = fork(alias));
  // 把小屋主体的那套桶合并成网格。
  kit.build = (casters = []) => buildParts(kit, casters, '');
  // 把归某一面墙的那套桶合并成网格。还没有往里放过东西时返回空对象，不会多出网格来。
  kit.buildScope = (name, casters = []) => (scopes[name] ? buildParts(scopes[name], casters, name) : {});
  return kit;
}
