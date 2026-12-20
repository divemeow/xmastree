import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRandom } from '../lib/noise.js';
import { THEMES } from '../palette.js';
import { TREE, crownRadius } from './treeProfile.js';
import { glowTexture } from './textures.js';
import { scatterInstanced } from './scatter.js';

const TURNS = 7.25;
const BRIGHT = 1.3;
const FULL_CIRCLE = Math.PI * 2;
const WIRE_POINTS = 260;

// 三档密度各有灯泡数量和“针叶受光范围”。针叶按离自己最近的几颗灯泡受光，
// 灯泡少了，范围要放大，树才不会出现暗块。
const DENSITY = {
  sparse: { count: 150, range: 1.1 },
  normal: { count: 260, range: 0.82 },
  dense: { count: 400, range: 0.64 },
};

// 灯泡沿一条螺旋灯线绕在树冠表面。按灯线的弧长等距取点，树顶周长小，灯泡就不会挤在一起。
function layoutBulbs(count) {
  const random = createRandom(3);
  const pointOnWire = (s, out) => {
    const y = TREE.base + 0.14 + s * (TREE.top - TREE.base - 0.8);
    const angle = s * FULL_CIRCLE * TURNS;
    const radius = crownRadius(y) + 0.075;
    return out.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
  };
  const steps = 1200;
  const lengths = new Float64Array(steps + 1);
  const previous = new THREE.Vector3();
  const current = new THREE.Vector3();
  pointOnWire(0, previous);
  for (let i = 1; i <= steps; i++) {
    pointOnWire(i / steps, current);
    lengths[i] = lengths[i - 1] + previous.distanceTo(current);
    previous.copy(current);
  }
  const bulbs = [];
  let cursor = 1;
  for (let i = 0; i < count; i++) {
    const goal = ((i + 0.5) / count) * lengths[steps];
    while (lengths[cursor] < goal) cursor++;
    const s = (cursor - (lengths[cursor] - goal) / (lengths[cursor] - lengths[cursor - 1])) / steps;
    pointOnWire(s, current);
    bulbs.push({
      s: (current.y - TREE.base) / (TREE.top - TREE.base),
      x: current.x + (random() - 0.5) * 0.05,
      y: current.y + (random() - 0.5) * 0.04,
      z: current.z + (random() - 0.5) * 0.05,
      rate: FULL_CIRCLE * (0.28 + random() * 0.34),
      phase: random() * FULL_CIRCLE,
    });
  }
  return bulbs;
}

function paint(geometry, shade) {
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3).fill(shade);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

// 灯泡：倒挂的小玻璃球，上面一个深色灯座。
function bulbGeometry() {
  // 灯泡很小，在屏幕上只有十来个像素，面数少一些看不出来，却省下不少三角形。
  const glass = new THREE.SphereGeometry(0.03, 8, 6).scale(1, 1.25, 1).translate(0, -0.036, 0);
  const holder = new THREE.CylinderGeometry(0.012, 0.016, 0.032, 6).translate(0, 0.012, 0);
  paint(glass, 1);
  paint(holder, 0.05);
  return mergeGeometries([glass, holder]);
}

// 每颗灯泡的颜色与亮度每帧写进一张一维贴图；针叶和光晕都直接读它，和灯泡保持同步。
// 颜色放在 RGB，亮度放在 A，用普通的 8 位贴图就够了，不依赖设备对浮点贴图的支持；亮度倍数在着色器里乘。
const bulbUniform = { value: null };

export function createStringLights(scatter) {
  const group = new THREE.Group();

  // 灯线：沿螺旋走的一根细管。它与灯泡数量无关，只建一次。
  const wirePoints = [];
  for (let i = 0; i <= WIRE_POINTS; i++) {
    const s = i / WIRE_POINTS;
    const y = TREE.base + 0.14 + s * (TREE.top - TREE.base - 0.8);
    const angle = s * FULL_CIRCLE * TURNS;
    const radius = crownRadius(y) + 0.065;
    wirePoints.push(new THREE.Vector3(Math.sin(angle) * radius, y + 0.016, Math.cos(angle) * radius));
  }
  const wire = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePoints), 1000, 0.008, 4),
    new THREE.MeshStandardMaterial({ color: '#0a3326', roughness: 0.7 }),
  );
  group.add(wire);

  // 灯泡本体：一个实例化网格画完所有灯泡，颜色和亮度从贴图里读。
  const bulbMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  bulbMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uBulbs = bulbUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aIndex;\nuniform sampler2D uBulbs;\nvarying vec3 vBulb;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvec4 bulbData = texelFetch(uBulbs, ivec2(int(aIndex), 0), 0);\nvBulb = bulbData.rgb * bulbData.a * ${BRIGHT.toFixed(2)};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBulb;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vBulb * diffuseColor.rgb;');
  };
  // 树散开时，每颗灯泡各自飘出去，像一群萤火虫（见 scatter.js）。
  scatterInstanced(bulbMaterial, false);

  // 光晕：面向镜头的柔光面片，加法混合，被前面的针叶正常遮挡。
  const haloMaterial = new THREE.ShaderMaterial({
    // uScatterSpread 和 uScatterMiddle 也得带上：顶点着色器里用得到，缺了的话它们一直是 0，
    // 散开时所有光晕会一起飞向树脚的原点，而不是跟着各自的灯泡走。
    uniforms: { uBulbs: bulbUniform, uMap: { value: glowTexture(128, 0.2, 3) }, uStrength: { value: 0.3 }, uSize: { value: 0.36 }, uScatter: scatter.uniforms.uScatter, uScatterTime: scatter.uniforms.uScatterTime, uScatterSpread: scatter.uniforms.uScatterSpread, uScatterMiddle: scatter.uniforms.uScatterMiddle },
    vertexShader: /* glsl */ `
      attribute float aIndex;
      ${scatter.glsl}
      uniform sampler2D uBulbs;
      uniform float uSize;
      uniform float uStrength;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 bulbData = texelFetch(uBulbs, ivec2(int(aIndex), 0), 0);
        vec3 bulb = bulbData.rgb * bulbData.a * ${BRIGHT.toFixed(2)};
        // 光晕跟着它的灯泡一起飘。
        vec3 pieceOffset;
        mat3 pieceSpin;
        scatterPiece((instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, pieceOffset, pieceSpin);
        vec4 center = modelViewMatrix * (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0) + vec4(pieceOffset, 0.0));
        float luminance = dot(bulb, vec3(0.299, 0.587, 0.114));
        vColor = bulb;
        vAlpha = uStrength * smoothstep(0.0, 0.8, luminance);
        vUv = uv;
        gl_Position = projectionMatrix * (center + vec4(position.xy * uSize, 0.0, 0.0));
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float mask = texture2D(uMap, vUv).a;
        gl_FragColor = vec4(vColor * 0.38, mask * vAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  let bulbs = [];
  let data = new Uint8Array(0);
  let texture = null;
  let bulbMesh = null;
  let haloMesh = null;
  let range = DENSITY.normal.range;
  const matrix = new THREE.Matrix4();

  // 按密度重建灯泡和光晕。灯线不动，旧的两个网格和贴图释放掉。
  function applyDensity(kind) {
    const level = DENSITY[kind] || DENSITY.normal;
    for (const mesh of [bulbMesh, haloMesh]) {
      if (mesh) {
        group.remove(mesh);
        // 实例化网格自己还占着一份“每个实例的位置”的显卡缓冲，要一并释放。
        mesh.dispose();
        mesh.geometry.dispose();
      }
    }
    if (texture) texture.dispose();
    bulbs = layoutBulbs(level.count);
    range = level.range;
    data = new Uint8Array(bulbs.length * 4);
    texture = new THREE.DataTexture(data, bulbs.length, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    bulbUniform.value = texture;

    const indexData = Float32Array.from(bulbs, (_, i) => i);
    const geometry = bulbGeometry();
    geometry.setAttribute('aIndex', new THREE.InstancedBufferAttribute(indexData, 1));
    bulbMesh = new THREE.InstancedMesh(geometry, bulbMaterial, bulbs.length);
    bulbMesh.frustumCulled = false;
    bulbs.forEach((bulb, i) => {
      matrix.makeTranslation(bulb.x, bulb.y, bulb.z);
      bulbMesh.setMatrixAt(i, matrix);
    });
    group.add(bulbMesh);

    const plane = new THREE.PlaneGeometry(1, 1);
    plane.setAttribute('aIndex', new THREE.InstancedBufferAttribute(indexData, 1));
    haloMesh = new THREE.InstancedMesh(plane, haloMaterial, bulbs.length);
    haloMesh.frustumCulled = false;
    haloMesh.renderOrder = 3;
    bulbs.forEach((bulb, i) => {
      matrix.makeTranslation(bulb.x, bulb.y - 0.04, bulb.z);
      haloMesh.setMatrixAt(i, matrix);
    });
    group.add(haloMesh);
  }
  applyDensity('normal');

  // 主题切换时颜色渐变过去，不突然跳变。调色板按颜色最多的主题准备，短一些的主题循环取色。
  const palettes = {};
  let paletteSize = 1;
  for (const theme of Object.values(THEMES)) paletteSize = Math.max(paletteSize, theme.colors.length);
  for (const [name, theme] of Object.entries(THEMES)) {
    palettes[name] = theme.colors.map((hex) => new THREE.Color(hex));
  }
  const colorOf = (name, i) => palettes[name][i % palettes[name].length];
  const makePalette = (name) => Array.from({ length: paletteSize }, (_, i) => colorOf(name, i).clone());
  const from = makePalette('gold');
  const to = makePalette('gold');
  const current = makePalette('gold');
  const scratch = new THREE.Color();
  let fade = 1;
  let mode = 'breathe';
  let waveAge = Infinity;
  const state = { average: 1 };

  function levelOf(bulb, i, time) {
    let level;
    if (mode === 'steady') level = 0.94 + 0.06 * Math.sin(time * 1.7 + i * 1.3);
    else if (mode === 'breathe') level = 0.36 + 0.64 * Math.pow(0.5 + 0.5 * Math.sin((time * FULL_CIRCLE) / 5.6 - Math.PI / 2), 1.5);
    else if (mode === 'twinkle') level = 0.28 + 0.72 * Math.pow(0.5 + 0.5 * Math.sin(time * bulb.rate + bulb.phase), 2.2);
    else if (mode === 'chase') level = 0.26 + 0.74 * Math.pow(0.5 + 0.5 * Math.sin((bulb.s * 3.2 - time * 0.22) * FULL_CIRCLE), 4);
    // 交替：单双号灯泡轮流亮起，每秒不到一次。
    else level = 0.22 + 0.78 * Math.pow(0.5 + 0.5 * Math.sin(time * 4.2 + (i % 2) * Math.PI), 1.6);
    // 开场：灯从树底到树顶依次亮起。
    const delay = 0.4 + 1.9 * bulb.s;
    level *= delay >= time ? 0 : Math.min(1, (time - delay) / 0.7);
    return level;
  }

  return {
    group,
    get bulbs() {
      return bulbs;
    },
    get range() {
      return range;
    },
    uniform: bulbUniform,
    setDensity(kind) {
      applyDensity(kind);
    },
    setTheme(name, instant = false) {
      if (instant) {
        for (const palette of [from, to, current]) palette.forEach((color, i) => color.copy(colorOf(name, i)));
        fade = 1;
        return;
      }
      from.forEach((color, i) => color.copy(current[i]));
      to.forEach((color, i) => color.copy(colorOf(name, i)));
      fade = 0;
    },
    setMode(value) {
      mode = value;
    },
    setGlow(value) {
      haloMaterial.uniforms.uStrength.value = 0.1 + value * 0.42;
    },
    // 挂上装饰时，让一道光从树底跑到树顶。它按真实时间走，动效暂停时也照常播放。
    pulse() {
      waveAge = 0;
    },
    // 调色板的当前颜色（线性色），供点光源和雪花使用。
    get colors() {
      return current;
    },
    get average() {
      return state.average;
    },
    // 换灯色时的渐变还没走完。画面暂停时主循环靠它知道还要不要再画几帧，不然新灯色会停在旧颜色上。
    get fading() {
      return fade < 1;
    },
    update(time, dt) {
      // 树散开时灯线跟着散掉：先淡出，散开以后不再画它；合拢到最后再淡回来。
      const amount = scatter.amount;
      wire.visible = amount < 0.3;
      wire.material.transparent = amount > 0;
      wire.material.opacity = 1 - Math.min(1, amount / 0.3);
      if (fade < 1) fade = Math.min(1, fade + dt / 1.2);
      const eased = fade * fade * (3 - 2 * fade);
      current.forEach((color, i) => color.copy(from[i]).lerp(to[i], eased));

      let sum = 0;
      if (waveAge < 1.3) waveAge += dt;
      for (let i = 0; i < bulbs.length; i++) {
        const bulb = bulbs[i];
        let level = levelOf(bulb, i, time);
        if (waveAge < 1.3) {
          const distance = bulb.s - waveAge / 1.1;
          level += 1.0 * Math.exp(-(distance * distance) / 0.012) * (1 - waveAge / 1.3);
          // 亮度封顶在 1：亮度写在 8 位贴图里，超过 1 会按 256 回绕，被光扫到的灯泡反而变得几乎全黑。
          if (level > 1) level = 1;
        }
        sum += level;
        scratch.copy(current[i % current.length]);
        const k = i * 4;
        data[k] = Math.round(scratch.r * 255);
        data[k + 1] = Math.round(scratch.g * 255);
        data[k + 2] = Math.round(scratch.b * 255);
        data[k + 3] = Math.round(level * 255);
      }
      state.average = sum / bulbs.length;
      texture.needsUpdate = true;
    },
  };
}
