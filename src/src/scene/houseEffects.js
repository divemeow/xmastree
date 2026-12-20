import * as THREE from 'three';
import { createRandom } from './houseKit.js';
import { glowTexture, puffTexture, flakeTexture, streakTexture, moonTexture, backdropTexture, NIGHTS } from './houseTextures.js';

// 小屋里“会动的光和气”：炉火、火星、热气、烟、星光、窗外的雪和极光。
// 这些都用自己写的小着色器画在点集或面片上，每一样只画一次；每帧只改几个数，不新建任何对象。
// 着色器里的“时间”由外面传进来，外面让它停，画面就完全静止。
// 鼠标停在互动点上时不再显示任何光点，所以这里没有悬停用的东西。

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
`;

const PIXEL = { value: 1 };

// 炉火和烛火：几片竖着的火苗，始终正对着镜头。
// 每片火苗有自己的宽、高和相位，高度和左右摇摆都按相位错开，火才不会整团一起抖。
const flameVertex = /* glsl */ `
  attribute vec3 aOffset;
  attribute vec3 aShape;
  uniform float uTime;
  uniform float uLevel;
  uniform float uBoost;
  varying vec2 vUv;
  varying float vPhase;
  void main() {
    float phase = aShape.z;
    float lick = 0.84 + 0.16 * sin(uTime * (5.0 + phase * 3.0) + phase * 17.0) + 0.08 * sin(uTime * (11.0 + phase * 5.0) + phase * 9.0);
    float height = aShape.y * lick * uLevel * uBoost;
    float width = aShape.x * (0.92 + 0.08 * sin(uTime * 4.0 + phase * 5.0)) * (0.85 + 0.3 * uBoost);
    vec3 anchor = (modelMatrix * vec4(aOffset, 1.0)).xyz;
    vec3 toCam = normalize(cameraPosition - anchor);
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
    float sway = sin(uTime * (2.2 + phase) + phase * 11.0) * 0.14 * height * position.y * position.y;
    vec3 world = anchor + right * (position.x * width + sway) + vec3(0.0, position.y * height, 0.0);
    vUv = uv;
    vPhase = phase;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const flameFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCore;
  uniform vec3 uEdge;
  uniform float uBoost;
  varying vec2 vUv;
  varying float vPhase;
  ${NOISE}
  void main() {
    vec2 p = vUv;
    float n = noise(vec2(p.x * 2.6 + vPhase * 9.0, p.y * 2.2 - uTime * (2.4 + vPhase * 1.5)));
    float n2 = noise(vec2(p.x * 6.0 + vPhase * 3.0 + uTime * 0.7, p.y * 5.0 - uTime * 4.0));
    float x = (p.x - 0.5) * 2.0 + (n - 0.5) * 0.7 * p.y;
    // 火苗的轮廓：底下圆，越往上越尖
    float taper = (1.0 - p.y) * (0.62 + 0.7 * sqrt(max(0.0, 1.0 - p.y)));
    float body = 1.0 - smoothstep(taper * 0.3, taper, abs(x) + (n2 - 0.5) * 0.35 * p.y);
    body *= smoothstep(0.0, 0.1, p.y + (n - 0.5) * 0.1);
    body *= 1.0 - smoothstep(0.6, 1.0, p.y + (n - 0.5) * 0.35);
    float core = (1.0 - smoothstep(0.0, taper * 0.5, abs(x))) * (1.0 - smoothstep(0.05, 0.62, p.y));
    vec3 color = mix(uEdge, uCore, core * core) * (0.9 + 0.9 * uBoost);
    gl_FragColor = vec4(color, clamp(body, 0.0, 1.0) * 0.62);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// tongues 是 [{ position, width, height, phase }]。
export function createFlames(tongues, { core, edge, level = 1 } = {}) {
  const pieces = [];
  for (const tongue of tongues) {
    const quad = new THREE.PlaneGeometry(1, 1, 1, 6).translate(0, 0.5, 0);
    const count = quad.attributes.position.count;
    quad.setAttribute('aOffset', new THREE.BufferAttribute(new Float32Array(count * 3).map((_, i) => tongue.position[i % 3]), 3));
    quad.setAttribute('aShape', new THREE.BufferAttribute(new Float32Array(count * 3).map((_, i) => [tongue.width, tongue.height, tongue.phase ?? 0][i % 3]), 3));
    pieces.push(quad);
  }
  const uniforms = {
    uTime: { value: 0 },
    uLevel: { value: level },
    uBoost: { value: 1 },
    uCore: { value: new THREE.Color().setRGB(...core) },
    uEdge: { value: new THREE.Color().setRGB(...edge) },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: flameVertex, fragmentShader: flameFragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const mesh = new THREE.Mesh(mergeQuads(pieces), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return { mesh, uniforms };
}

function mergeQuads(pieces) {
  const positions = [];
  const uvs = [];
  const offsets = [];
  const shapes = [];
  const indices = [];
  let base = 0;
  for (const piece of pieces) {
    const position = piece.attributes.position;
    for (let i = 0; i < position.count; i++) {
      positions.push(position.getX(i), position.getY(i), position.getZ(i));
      uvs.push(piece.attributes.uv.getX(i), piece.attributes.uv.getY(i));
      offsets.push(piece.attributes.aOffset.getX(i), piece.attributes.aOffset.getY(i), piece.attributes.aOffset.getZ(i));
      shapes.push(piece.attributes.aShape.getX(i), piece.attributes.aShape.getY(i), piece.attributes.aShape.getZ(i));
    }
    const index = piece.index;
    for (let i = 0; i < index.count; i++) indices.push(index.getX(i) + base);
    base += position.count;
    piece.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aOffset', new THREE.Float32BufferAttribute(offsets, 3));
  geometry.setAttribute('aShape', new THREE.Float32BufferAttribute(shapes, 3));
  geometry.setIndex(indices);
  return geometry;
}

// 火星：炉膛里的一小把点，各自按自己的节奏往上升、变淡。平时只有零星几颗，拨一下火以后全都飞起来。
export function createEmbers(origin, count = 40) {
  const random = createRandom(12);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Array(count * 3).fill(0), 3));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(Array.from({ length: count * 4 }, () => random()), 4));
  const uniforms = { uTime: { value: 0 }, uBurst: { value: 0 }, uPixelRatio: PIXEL, uMap: { value: glowTexture(32, 0.3, 2) } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uBurst;
      uniform float uPixelRatio;
      varying float vAlpha;
      void main() {
        float speed = mix(0.22, 0.9, uBurst) * (0.6 + aSeed.x * 0.8);
        float life = fract(uTime * speed + aSeed.y);
        vec3 p = position + vec3(sin(life * 7.0 + aSeed.z * 6.2831) * 0.05 + (aSeed.z - 0.5) * 0.3 * life * uBurst, life * mix(0.5, 1.9, uBurst), cos(life * 5.0 + aSeed.x * 6.2831) * 0.04);
        float few = step(aSeed.w, 0.3);
        vAlpha = sin(life * 3.1416) * mix(few * 0.55, 1.0, uBurst);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.6 + aSeed.w * 2.2) * (1.0 + uBurst) * uPixelRatio * 34.0 / max(0.3, -mv.z);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying float vAlpha;
      void main() {
        float mask = texture2D(uMap, gl_PointCoord).a;
        gl_FragColor = vec4(vec3(2.0, 0.9, 0.26), mask * vAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.position.set(...origin);
  points.frustumCulled = false;
  points.renderOrder = 5;
  return { points, uniforms };
}

// 一缕缕往上飘的东西：热可可的热气、吹灭蜡烛后的烟。amount 是浓淡，0 就看不见。
// origins 是这些气从哪里冒出来。给出几个地方时，点轮流从各个地方冒出来。
export function createMist(origins, { count = 22, rise = 0.36, spread = 0.05, color = [0.86, 0.9, 0.98], seed = 5 } = {}) {
  const random = createRandom(seed);
  const list = Array.isArray(origins[0]) ? origins : [origins];
  const geometry = new THREE.BufferGeometry();
  const positions = [];
  for (let i = 0; i < count; i++) positions.push(...list[i % list.length]);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(Array.from({ length: count * 3 }, () => random()), 3));
  const uniforms = { uTime: { value: 0 }, uAmount: { value: 1 }, uPixelRatio: PIXEL, uRise: { value: rise }, uSpread: { value: spread }, uMap: { value: puffTexture() }, uColor: { value: new THREE.Color().setRGB(...color) } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uAmount;
      uniform float uPixelRatio;
      uniform float uRise;
      uniform float uSpread;
      varying float vAlpha;
      varying float vLife;
      void main() {
        float life = fract(uTime * (0.16 + aSeed.x * 0.1) + aSeed.y);
        vec3 p = position + vec3(sin(life * 5.0 + aSeed.y * 6.2831) * uSpread * (0.3 + life), life * uRise, cos(life * 4.0 + aSeed.x * 6.2831) * uSpread * (0.3 + life));
        vLife = life;
        vAlpha = sin(life * 3.1416) * uAmount * (0.4 + aSeed.z * 0.6);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.0 + aSeed.z * 1.2 + life * 5.5) * uPixelRatio * 30.0 / max(0.3, -mv.z);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uColor;
      varying float vAlpha;
      varying float vLife;
      void main() {
        float mask = texture2D(uMap, gl_PointCoord).a;
        gl_FragColor = vec4(uColor, mask * vAlpha * 0.9);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 6;
  return { points, uniforms };
}

// 点的大小是按像素算的，画面区域的像素比变了，就要告诉这里的每一个着色器。
export function setPixelRatio(value) {
  PIXEL.value = value > 0 ? value : 1;
}

// 一片撒出去的小亮点：从 origin 向四面八方撒出去，飞一小段就熄灭。age 是撒出去以后过了几秒。
// 树顶的星撒的是金色的星光，这是默认的样子。别的几处（槲寄生下的小红心、日历开门时的几点金粉、
// 地垫上的雪沫）也是它，只是换了颜色、飞的远近和多久熄灭；map 换成一张小图，点就成了那个形状。
// lift 大于 0 时亮点往上飘（红心），小于 0 时往下落（星光），等于 0 时只往外飞。
// size 是亮点的大小（近处的像素数），reach 是飞出去的远近，两项都是 [最小的, 再加上多少]。
export function createSparkle(origin, count = 70, { color = [2.4, 1.8, 0.7], map = glowTexture(32, 0.3, 2), reach = [0.45, 0.75], size = [2, 3.2], life = 1.7, lift = -0.3 } = {}) {
  const random = createRandom(23);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Array(count * 3).fill(0), 3));
  const directions = [];
  const seeds = [];
  for (let i = 0; i < count; i++) {
    const y = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const ring = Math.sqrt(1 - y * y);
    directions.push(Math.cos(angle) * ring, y * 0.75, Math.sin(angle) * ring);
    seeds.push(random(), random());
  }
  geometry.setAttribute('aDir', new THREE.Float32BufferAttribute(directions, 3));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 2));
  const uniforms = { uAge: { value: 99 }, uPixelRatio: PIXEL, uMap: { value: map }, uColor: { value: new THREE.Color().setRGB(...color) }, uReach: { value: new THREE.Vector2(reach[0], reach[1]) }, uSize: { value: new THREE.Vector2(size[0], size[1]) }, uLife: { value: life }, uLift: { value: lift } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aDir;
      attribute vec2 aSeed;
      uniform float uAge;
      uniform float uLife;
      uniform float uLift;
      uniform vec2 uReach;
      uniform vec2 uSize;
      uniform float uPixelRatio;
      varying float vAlpha;
      void main() {
        float t = clamp(uAge / uLife, 0.0, 1.0);
        float ease = 1.0 - pow(1.0 - t, 3.0);
        vec3 p = position + aDir * ease * (uReach.x + aSeed.x * uReach.y);
        p.y += uLift * mix(t * t, 1.0 - (1.0 - t) * (1.0 - t), step(0.0, uLift));
        vAlpha = (1.0 - t) * step(uAge, uLife);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (uSize.x + aSeed.y * uSize.y) * uPixelRatio * 40.0 / max(0.3, -mv.z);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        float mask = texture2D(uMap, gl_PointCoord).a;
        gl_FragColor = vec4(uColor, mask * vAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.position.set(...origin);
  points.frustumCulled = false;
  points.renderOrder = 5;
  return { points, uniforms };
}

// 一个方框里不停往下落的雪。窗外的雪和水晶球里的雪都是它，只是方框的大小不同。
// 落多快由外面决定：外面按想要的速度累加时间再传进来。
export function createSnow(center, size, count, { alpha = 0.9, scale = 26, seed = 8, round = false } = {}) {
  const random = createRandom(seed);
  const geometry = new THREE.BufferGeometry();
  const positions = [];
  const seeds = [];
  for (let i = 0; i < count; i++) {
    const point = [random() - 0.5, random() - 0.5, random() - 0.5];
    // 要求是圆的（水晶球里）：落到球外面的点重新取一个
    if (round && point[0] * point[0] + point[1] * point[1] + point[2] * point[2] > 0.25) {
      i--;
      continue;
    }
    positions.push(point[0] * size[0] * 2, point[1] * size[1] * 2, point[2] * size[2] * 2);
    seeds.push(random(), random(), random());
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 3));
  const uniforms = { uTime: { value: 0 }, uAlpha: { value: alpha }, uPixelRatio: PIXEL, uScale: { value: scale }, uFall: { value: size[1] * 2 }, uMap: { value: flakeTexture() } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uFall;
      uniform float uPixelRatio;
      uniform float uScale;
      varying float vAlpha;
      void main() {
        float fall = fract(aSeed.y + uTime * (0.1 + aSeed.x * 0.12));
        vec3 p = position;
        p.y = mod(p.y - fall * uFall + uFall * 3.5, uFall) - uFall * 0.5;
        p.x += sin(uTime * 0.9 + aSeed.y * 6.2831) * uFall * 0.03;
        // 快落到框的上边和下边时渐隐，雪不会凭空出现、凭空消失
        float height = p.y / uFall + 0.5;
        vAlpha = smoothstep(0.0, 0.12, height) * smoothstep(1.0, 0.88, height);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uScale * (0.5 + aSeed.z) * uPixelRatio / max(0.2, -mv.z);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uAlpha;
      varying float vAlpha;
      void main() {
        float mask = texture2D(uMap, gl_PointCoord).a;
        gl_FragColor = vec4(vec3(0.86, 0.92, 1.0), mask * vAlpha * uAlpha * (0.55 + 0.45 * mask));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.position.set(...center);
  points.frustumCulled = false;
  return { points, uniforms };
}

// 极光：一条横在窗外天空里的光带，下缘亮、往上渐淡，光柱缓缓漂移。
export function createAurora(width, height, position) {
  const uniforms = { uTime: { value: 0 }, uStrength: { value: 0 }, uLow: { value: new THREE.Color('#4dffb4') }, uHigh: { value: new THREE.Color('#62c8ff') } };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uStrength;
        uniform vec3 uLow;
        uniform vec3 uHigh;
        varying vec2 vUv;
        ${NOISE}
        void main() {
          float x = vUv.x * 26.0;
          float t = uTime * 0.035;
          float ridge = 0.3 + 0.1 * sin(vUv.x * 12.566 + 1.3) + 0.12 * (noise(vec2(x * 0.35 + t * 2.0, t)) - 0.5);
          float d = vUv.y - ridge;
          float rays = noise(vec2(x * 2.6 + t * 5.0, d * 0.8 + t * 1.5)) * 0.55 + noise(vec2(x * 6.5 - t * 3.0, d * 1.6 + t)) * 0.45;
          rays = pow(rays, 3.0) * 2.2;
          float band = exp(-d * d * 70.0) * 0.9 + smoothstep(0.0, 0.25, d) * exp(-max(d, 0.0) * 5.0) * 0.55;
          float alpha = band * rays * smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.55, vUv.y) * uStrength;
          vec3 color = mix(uLow, uHigh, smoothstep(-0.05, 0.5, d));
          gl_FragColor = vec4(color * alpha, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  mesh.position.set(...position);
  mesh.renderOrder = 1;
  return { mesh, uniforms };
}

// 把一块面片沿横向裁窄，贴图上对应的那一段保持不变：贴图坐标按裁掉的比例重新对齐。
function cropAcross(geometry, from, to) {
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, from + uv.getX(i) * (to - from));
  return geometry;
}

// 窗外的整个世界：一块画着夜景的板子、月亮、极光、一直在下的雪，和拉开窗帘时划过的那颗流星。
// 夜景的板子和极光比窗洞宽出一些，屋子里的镜头偏到哪一边，透过窗看到的都是完整的夜景。
// 但也不能太宽：屋子四面都是墙，镜头转到侧面时旁边那面墙会让开，板子伸出后墙尽头的那一截就会露出来。
// 所以板子只比窗洞两边各宽出一米多，贴图取原来那一大块里对着窗的这一段，窗里看到的夜景和原来一样。
export function createWindowView() {
  const group = new THREE.Group();
  const textures = {};
  const boardMaterial = new THREE.MeshBasicMaterial({ map: backdropTexture('night') });
  const board = new THREE.Mesh(cropAcross(new THREE.PlaneGeometry(4.3, 3.35), 0.128, 0.917), boardMaterial);
  board.position.set(0.85, 1.375, -6.64);
  group.add(board);

  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  moon.position.set(1.0, 2.24, -6.62);
  // 月亮的圆盘和光晕画在同一张图上，圆盘的直径大约是 0.3
  moon.scale.setScalar(0.78);
  moon.renderOrder = 1.5;
  group.add(moon);

  const aurora = createAurora(4.3, 1.95, [0.85, 2.075, -6.62]);
  cropAcross(aurora.mesh.geometry, 0.128, 0.917);
  group.add(aurora.mesh);

  const snow = createSnow([1.6, 1.55, -6.42], [1.3, 1.4, 0.15], 240);
  snow.points.renderOrder = 2;
  group.add(snow.points);

  const meteor = new THREE.Sprite(new THREE.SpriteMaterial({ map: streakTexture(), color: new THREE.Color(1.6, 1.7, 2.0), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  meteor.scale.set(0.75, 0.16, 1);
  meteor.material.rotation = Math.PI + 0.42;
  meteor.position.set(0.4, 2.1, -6.6);
  meteor.visible = false;
  meteor.renderOrder = 3;
  group.add(meteor);

  let night = NIGHTS.night;
  return {
    group,
    snow,
    meteor,
    // 夜色换成雪夜、极光或暮色；浅色外观时整块板子提亮一点。
    setNight(name, light) {
      night = NIGHTS[name] || NIGHTS.night;
      if (!textures[name]) textures[name] = backdropTexture(name);
      boardMaterial.map = textures[name];
      boardMaterial.color.setScalar(light ? 1.32 : 1);
      moon.material.color.setRGB(...night.moon);
      aurora.mesh.visible = night.aurora > 0;
      aurora.uniforms.uStrength.value = night.aurora * (light ? 0.55 : 1);
      snow.uniforms.uAlpha.value = light ? 1 : 0.85;
    },
    // drift 是极光漂移用的时间，fall 是雪下落用的时间。两个都由外面按想要的速度累加好了传进来。
    update(drift, fall) {
      aurora.uniforms.uTime.value = drift;
      snow.uniforms.uTime.value = fall;
    },
  };
}

// 一片淡淡的光，加法混合叠在墙上或地板上。炉火照在炉前地面上的那圈暖光、灯牌照在墙上的光晕、
// 门缝里漏进来的冷光都是它。真要靠灯光算出这些光的话得再加好几盏灯，贴一片光上去省得多。
export function createGlowPatch(width, height, color, opacity = 0.3, softness = 2) {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: glowTexture(64, 0.3, softness), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
}
