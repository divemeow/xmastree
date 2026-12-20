import * as THREE from 'three';

// 打散与合拢：张开手掌时，圣诞树散成一片，悬浮在空中慢慢转；握拳时再合拢成原来的样子。
//
// 把树看成许多“小碎片”：针叶束、灯泡、挂饰、礼物、树顶的星……每块碎片由它原来的位置算出一个固定的目标点
// 和一种固定的转动，所以每次散开的样子都一样，合拢时也都能回到原位。
// 目标点散布在树心周围的一大片范围里，整片碎片缓缓地围着树心转，每一块还各自绕着自己转、轻轻上下浮动。
// 针叶束和灯泡是实例化网格，数量很多，它们的飘动放在显卡上做（改一下材质的着色器）；
// 挂饰、礼物这些本来就是单独的物体，由主循环挪动它们（见 pose）。
// 打散的程度 amount 从 0（原样）到 1（完全散开），在张开手掌和握拳之间用一秒多平滑过渡。

// 碎片散开以后围着这个点飘（大致是树冠的中心）。
const MIDDLE = new THREE.Vector3(0, 3.2, 0);
const uniforms = {
  uScatter: { value: 0 },
  uScatterTime: { value: 0 },
  // 这一片碎片在水平方向和竖直方向上各摊多开。画面是竖着的时候，水平方向收窄一些，竖直方向拉长一些。
  uScatterSpread: { value: new THREE.Vector2(1, 1) },
  uScatterMiddle: { value: MIDDLE },
};
const DURATION = 1400; // 从原样到完全散开（或者反过来）用多少毫秒

// 加进着色器的代码。由一块碎片原来的位置算出它飘出去的偏移和绕着自己转的矩阵。
const GLSL = /* glsl */ `
uniform float uScatter;
uniform float uScatterTime;
uniform vec2 uScatterSpread;
uniform vec3 uScatterMiddle;
// 由一个位置算出一个 0 到 1 之间的随机数，同一个位置每次算出来的都一样。
float scatterHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
// 绕任意一根轴旋转的矩阵。
mat3 scatterSpin(vec3 axis, float angle) {
  float s = sin(angle);
  float c = cos(angle);
  float oc = 1.0 - c;
  // 构造器按列填（九个数依次是三列）。这是标准的罗德里格斯旋转矩阵；原先各 sin 项的符号与它相反
  // （等于转置），显卡算的碎片和处理器算的碎片绕树心转的方向一正一反，散开一会儿就分家。
  return mat3(
    oc * axis.x * axis.x + c, oc * axis.x * axis.y + axis.z * s, oc * axis.x * axis.z - axis.y * s,
    oc * axis.x * axis.y - axis.z * s, oc * axis.y * axis.y + c, oc * axis.y * axis.z + axis.x * s,
    oc * axis.x * axis.z + axis.y * s, oc * axis.y * axis.z - axis.x * s, oc * axis.z * axis.z + c
  );
}
// base 是这块碎片原来的位置。offset 是它从原位挪出去的位移，spin 是它绕着自己转的矩阵。
void scatterPiece(vec3 base, out vec3 offset, out mat3 spin) {
  float a = scatterHash(base);
  float b = scatterHash(base + vec3(17.1, 0.0, 0.0));
  float c = scatterHash(base + vec3(0.0, 31.7, 0.0));
  float d = scatterHash(base + vec3(0.0, 0.0, 47.3));
  // 目标点散布在树心周围：离树心 2.2 到 5.6，各个方向都有；原来靠外的碎片还是偏向它所在的那一侧。
  vec3 dir = (base - uScatterMiddle) * 0.45 + vec3(b - 0.5, (c - 0.38) * 0.8, d - 0.5) * 1.25 + vec3(0.0001, 0.0, 0.0001);
  vec3 around = normalize(dir) * (2.2 + 3.4 * a);
  around.xz *= uScatterSpread.x;
  around.y *= uScatterSpread.y;
  // 整片碎片围着树心缓缓地转，每一块还各自轻轻上下浮动。
  around = scatterSpin(vec3(0.0, 1.0, 0.0), uScatterTime * 0.07) * around;
  vec3 target = uScatterMiddle + around;
  target.y += sin(uScatterTime * 0.8 + b * 6.2831) * 0.2;
  // 碎片从原位沿直线飞到目标点。各块出发的时间略有先后，看起来是陆续散开的。
  float leave = clamp((uScatter - 0.3 * a) / (1.0 - 0.3 * a), 0.0, 1.0);
  offset = (target - base) * leave;
  spin = scatterSpin(normalize(vec3(c - 0.5, a - 0.5, b - 0.5) + vec3(0.0001)), leave * (uScatterTime * (0.35 + 0.75 * d) + a * 6.2831));
}
`;

// 实例化网格里，一个实例就是一块碎片。
const PIECE_OF_INSTANCE = 'scatterPiece((instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, pieceOffset, pieceSpin);';
const DECLARE_PIECE = '\nvec3 pieceOffset;\nmat3 pieceSpin;\n';

// 下面三段替换掉 Three.js 自带的同名片段，让每一块碎片先绕着自己转，再平移到飘出去以后的位置。
const NORMAL_VERTEX = `vec3 transformedNormal = objectNormal;
#ifdef USE_TANGENT
	vec3 transformedTangent = objectTangent;
	vec3 transformedBitangent = objectBitangent;
#endif
#ifdef USE_INSTANCING
	mat3 im = pieceSpin * mat3( instanceMatrix );
	transformedNormal = im * transformedNormal;
#endif
transformedNormal = normalMatrix * transformedNormal;
#ifdef FLIP_SIDED
	transformedNormal = - transformedNormal;
#endif`;
const PROJECT_VERTEX = `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
	mat4 piece = instanceMatrix;
	piece[0].xyz = pieceSpin * piece[0].xyz;
	piece[1].xyz = pieceSpin * piece[1].xyz;
	piece[2].xyz = pieceSpin * piece[2].xyz;
	piece[3].xyz += pieceOffset;
	mvPosition = piece * mvPosition;
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`;
const WORLDPOS_VERTEX = `#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
	vec4 worldPosition = vec4( transformed, 1.0 );
	#ifdef USE_INSTANCING
		worldPosition = piece * worldPosition;
	#endif
	worldPosition = modelMatrix * worldPosition;
#endif`;

// 给实例化网格的材质加上打散效果。lit 为真表示这种材质要算光照（法线也要跟着碎片转）。
// 材质如果已经改过着色器，先照它原来的改法改，再接上打散的代码。
export function scatterInstanced(material, lit) {
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (compile) compile.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    // 要算光照的材质，法线的计算在位置之前，所以碎片的信息要更早算出来。
    const hook = lit ? '#include <beginnormal_vertex>' : '#include <begin_vertex>';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${GLSL}`)
      .replace(hook, `${hook}${DECLARE_PIECE}${PIECE_OF_INSTANCE}`)
      .replace('#include <defaultnormal_vertex>', NORMAL_VERTEX)
      .replace('#include <project_vertex>', PROJECT_VERTEX)
      .replace('#include <worldpos_vertex>', WORLDPOS_VERTEX);
  };
  return material;
}

// 给普通网格（不是实例化网格）的材质加上打散效果：每个顶点带一个 aPieceBase 属性，
// 记着它所属碎片原来的位置。同一块碎片的所有顶点绕着自己转，再一起飞到散开后的位置。
// 彩带就是用它拆成一小截一小截飘出去的（见 garland.js）。
export function scatterPieces(material) {
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (compile) compile.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${GLSL}\nattribute vec3 aPieceBase;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
vec3 pieceOffset;
mat3 pieceSpin;
scatterPiece(aPieceBase, pieceOffset, pieceSpin);
objectNormal = pieceSpin * objectNormal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
transformed = pieceSpin * (transformed - aPieceBase) + aPieceBase + pieceOffset;`);
  };
  return material;
}

const fract = (value) => value - Math.floor(value);
// 和着色器里的 scatterHash 是同一个算法。
function hash(x, y, z) {
  const a = fract(x * 0.3183099 + 0.1) * 17;
  const b = fract(y * 0.3183099 + 0.1) * 17;
  const c = fract(z * 0.3183099 + 0.1) * 17;
  return fract(a * b * c * (a + b + c));
}

const around = new THREE.Vector3();
const axis = new THREE.Vector3();

export function createScatter() {
  let amount = 0;
  let from = 0;
  let to = 0;
  let started = -1;

  return {
    uniforms,
    glsl: GLSL,
    // 打散的程度，0 是原样，1 是完全散开。
    get amount() {
      return amount;
    },
    // 现在是不是散开的状态（或者正在散开）。
    get scattered() {
      return to > 0.5;
    },
    // 正在散开或者合拢的途中。
    get moving() {
      return started >= 0;
    },
    // 让树散开（value 为真）或者合拢（value 为假）。
    set(value) {
      const target = value ? 1 : 0;
      if (target === amount && started < 0) return;
      started = performance.now();
      from = amount;
      to = target;
    },
    // 入场动画用：直接摆到某个散开的程度（不走过渡动画，0 是原样），让碎片聚拢成树（见 intro.js）。
    preview(value) {
      amount = value;
      uniforms.uScatter.value = value;
    },
    // 画面是宽是窄决定这一片碎片往哪个方向摊开：画面窄的时候水平方向收窄、竖直方向拉长，整片都落在画面里。
    setSpread(aspect) {
      const wide = Math.min(1, Math.max(0.42, aspect / 1.35));
      uniforms.uScatterSpread.value.set(wide, 1 + (1 - wide) * 0.7);
    },
    // 每帧调用。now 是当前时间，motion 是这一帧过去了多少秒（画面要求静止时传 0，碎片就停在原地不再转）。
    update(now, motion) {
      if (started >= 0) {
        const k = Math.min(1, (now - started) / DURATION);
        const eased = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
        amount = from + (to - from) * eased;
        uniforms.uScatter.value = amount;
        if (k >= 1) started = -1;
      }
      if (amount > 0) uniforms.uScatterTime.value += motion;
    },
    // 一块碎片在打散以后的位移和转动的姿态，给挂在处理器上挪动的物体用。
    // base 是它原来的位置。amount 为 0 时位移是 0、姿态是原来的样子。
    pose(base, outOffset, outQuat) {
      const x = base.x;
      const y = base.y;
      const z = base.z;
      const a = hash(x, y, z);
      const b = hash(x + 17.1, y, z);
      const c = hash(x, y + 31.7, z);
      const d = hash(x, y, z + 47.3);
      const time = uniforms.uScatterTime.value;
      const spread = uniforms.uScatterSpread.value;
      around.set(
        (x - MIDDLE.x) * 0.45 + (b - 0.5) * 1.25 + 0.0001,
        (y - MIDDLE.y) * 0.45 + (c - 0.38) * 0.8 * 1.25,
        (z - MIDDLE.z) * 0.45 + (d - 0.5) * 1.25 + 0.0001,
      ).normalize().multiplyScalar(2.2 + 3.4 * a);
      around.x *= spread.x;
      around.z *= spread.x;
      around.y *= spread.y;
      const turn = time * 0.07;
      const cosine = Math.cos(turn);
      const sine = Math.sin(turn);
      const spinX = around.x * cosine + around.z * sine;
      const spinZ = -around.x * sine + around.z * cosine;
      const leave = Math.min(1, Math.max(0, (amount - 0.3 * a) / (1 - 0.3 * a)));
      outOffset.set(MIDDLE.x + spinX - x, MIDDLE.y + around.y + Math.sin(time * 0.8 + b * 6.2831) * 0.2 - y, MIDDLE.z + spinZ - z).multiplyScalar(leave);
      // 着色器里是 vec3(c - 0.5, a - 0.5, b - 0.5) + vec3(0.0001)：三个分量都加了这个很小的数，这里保持一致。
      axis.set(c - 0.5 + 0.0001, a - 0.5 + 0.0001, b - 0.5 + 0.0001).normalize();
      outQuat.setFromAxisAngle(axis, leave * (time * (0.35 + 0.75 * d) + a * 6.2831));
    },
  };
}
