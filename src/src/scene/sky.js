import * as THREE from 'three';
import { createRandom, fbm } from '../lib/noise.js';
import { glowTexture, moonTexture, cloudTexture } from './textures.js';

// 夜空：渐变天幕、星星、淡淡的银河、月亮和它周围的大光晕、几缕薄云、远山，极光场景下再加一条流动的极光。
// 三种夜色（雪夜、极光、暮色）各有一套颜色；宿主把外观设为浅色时，颜色整体提亮。
const SCENES = {
  night: { zenith: '#020614', horizon: '#123668', below: '#060f22', hill: '#0f2450', fog: '#123668', star: 1, moon: [1.05, 1.15, 1.4], aurora: 0, glow: [0.1, 0.16, 0.36], cloud: [0.3, 0.4, 0.7] },
  aurora: { zenith: '#01050b', horizon: '#0b2f48', below: '#040f17', hill: '#081b29', fog: '#0b2f48', star: 1.3, moon: [0.5, 0.6, 0.8], aurora: 1.7, glow: [0.04, 0.07, 0.14], cloud: [0.14, 0.26, 0.36] },
  dusk: { zenith: '#0c1140', horizon: '#a85c70', below: '#231e48', hill: '#1d1745', fog: '#4c3c68', star: 0.55, moon: [1.0, 0.95, 1.1], aurora: 0, glow: [0.2, 0.13, 0.18], cloud: [0.6, 0.42, 0.56] },
};
const MOON_POSITION = new THREE.Vector3(23, 16.5, -54);

const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const skyFragment = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uBelow;
  uniform vec3 uMoonDir;
  uniform vec3 uMoonGlow;
  varying vec3 vDir;
  void main() {
    float h = vDir.y;
    vec3 color = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.48));
    color += vec3(0.36, 0.48, 0.82) * exp(-abs(h) * 9.0) * 0.1;
    color = mix(color, uBelow, smoothstep(-0.03, -0.16, h));
    // 月亮周围的天空被照亮:贴近月亮的一圈亮,再往外是大范围很淡的一层。
    float toward = max(dot(vDir, uMoonDir), 0.0);
    color += uMoonGlow * (pow(toward, 34.0) * 0.5 + pow(toward, 6.0) * 0.1);
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// 极光：一条环绕整个天边的光带。下缘亮、往上渐淡，沿地平线有缓缓漂移的竖向光柱。
const auroraVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const auroraFragment = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;
  uniform vec3 uLow;
  uniform vec3 uHigh;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    float x = vUv.x * 40.0;
    float t = uTime * 0.035;
    float ridge = 0.46 + 0.1 * sin(vUv.x * 12.566 + 1.3) + 0.12 * (noise(vec2(x * 0.35 + t * 2.0, t)) - 0.5);
    float up = max(vUv.y - ridge, 0.0);
    float rays = noise(vec2(x * 2.6 + t * 5.0, up * 0.8 + t * 1.5)) * 0.55 + noise(vec2(x * 6.5 - t * 3.0, up * 1.6 + t)) * 0.45;
    rays = pow(rays, 3.0) * 2.2;
    float d = vUv.y - ridge;
    float band = exp(-d * d * 60.0) * 0.9 + smoothstep(0.0, 0.25, d) * exp(-max(d, 0.0) * 5.5) * 0.55;
    float alpha = band * rays * smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.55, vUv.y) * uStrength;
    vec3 color = mix(uLow, uHigh, smoothstep(-0.05, 0.5, d));
    gl_FragColor = vec4(color * alpha, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// 远山：一圈高低起伏的幕布，靠雾气融进天边。
function hillGeometry(radius, segments) {
  const positions = [];
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    const cx = Math.cos(angle);
    const sz = Math.sin(angle);
    const peak = 3.5 + fbm(cx * 2.4 + 5, sz * 2.4 + 5, 4) * 8 + Math.sin(angle * 9 + 1.3) * 0.7;
    const r = radius + (fbm(cx * 3 + 9, sz * 3 + 9, 2) - 0.5) * 7;
    positions.push(cx * r, -2, sz * r, cx * r, peak, sz * r);
  }
  for (let i = 0; i < segments; i++) {
    const k = i * 2;
    indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

function starGeometry(random, count, band) {
  const positions = [];
  const sizes = [];
  const phases = [];
  const brights = [];
  const colors = [];
  const normal = new THREE.Vector3(0.5, 0.72, 0.48).normalize();
  const tangent = new THREE.Vector3(1, 0, 0).cross(normal).normalize();
  const bitangent = new THREE.Vector3().crossVectors(normal, tangent);
  const point = new THREE.Vector3();
  const cool = new THREE.Color('#dcebff');
  const warm = new THREE.Color('#ffe6c2');
  const blue = new THREE.Color('#b9dcff');
  let placed = 0;
  while (placed < count) {
    if (band) {
      // 沿一条倾斜的大圆撒开，形成淡淡的银河。
      const angle = random() * Math.PI * 2;
      const spread = (random() + random() + random() - 1.5) * 0.16;
      point.copy(tangent).multiplyScalar(Math.cos(angle)).addScaledVector(bitangent, Math.sin(angle)).addScaledVector(normal, spread);
    } else {
      const y = 0.04 + random() * 0.96;
      const angle = random() * Math.PI * 2;
      const ring = Math.sqrt(1 - y * y);
      point.set(ring * Math.cos(angle), y, ring * Math.sin(angle));
    }
    if (point.y < 0.05) continue;
    point.multiplyScalar(70);
    positions.push(point.x, point.y, point.z);
    const big = !band && random() < 0.06;
    sizes.push(band ? 1 + random() * 0.9 : big ? 2.6 + random() * 1.4 : 1.1 + random() * 1.3);
    phases.push(random() * 2.5);
    brights.push(band ? 0.3 + random() * 0.26 : Math.pow(random(), 2.2) * 0.7 + (big ? 0.5 : 0.2));
    const roll = random();
    const color = roll < 0.12 ? warm : roll < 0.24 ? blue : cool;
    colors.push(color.r, color.g, color.b);
    placed++;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  geometry.setAttribute('aBright', new THREE.Float32BufferAttribute(brights, 1));
  geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

const starVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aSize;
  attribute float aPhase;
  attribute float aBright;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float twinkle = 0.66 + 0.34 * sin(uTime * (0.5 + aPhase) + aPhase * 40.0);
    vAlpha = aBright * twinkle;
    vColor = aColor;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio * (0.8 + 0.2 * twinkle);
  }
`;

const starFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uStrength;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float mask = texture2D(uMap, gl_PointCoord).a;
    gl_FragColor = vec4(vColor * vAlpha * uStrength * 1.5, mask * vAlpha * uStrength);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createSky() {
  const random = createRandom(7);
  const group = new THREE.Group();
  const uniforms = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uBelow: { value: new THREE.Color() },
    uMoonDir: { value: MOON_POSITION.clone().normalize() },
    uMoonGlow: { value: new THREE.Color() },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(78, 40, 24),
    new THREE.ShaderMaterial({ uniforms, vertexShader: skyVertex, fragmentShader: skyFragment, side: THREE.BackSide, depthWrite: false }),
  );
  dome.renderOrder = -10;
  group.add(dome);

  const starMaterial = (strength) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uStrength: { value: strength },
        uMap: { value: glowTexture(64, 0.3, 2.2) },
      },
      vertexShader: starVertex,
      fragmentShader: starFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  const stars = new THREE.Points(starGeometry(random, 1500, false), starMaterial(1));
  const galaxy = new THREE.Points(starGeometry(random, 2600, true), starMaterial(0.62));
  for (const points of [stars, galaxy]) {
    points.frustumCulled = false;
    points.renderOrder = -8;
    group.add(points);
  }

  // 极光光带：从山影上方（约 y=4）一直延伸到高处，从任何角度看都环绕着天边。
  const auroraUniforms = {
    uTime: { value: 0 },
    uStrength: { value: 0 },
    uLow: { value: new THREE.Color('#4dffb4') },
    uHigh: { value: new THREE.Color('#62c8ff') },
  };
  const aurora = new THREE.Mesh(
    new THREE.CylinderGeometry(66, 66, 24, 96, 1, true),
    new THREE.ShaderMaterial({ uniforms: auroraUniforms, vertexShader: auroraVertex, fragmentShader: auroraFragment, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  aurora.position.y = 16;
  aurora.renderOrder = -7;
  aurora.frustumCulled = false;
  group.add(aurora);

  // 月亮分三层：天幕上的一圈光晕（写在天空的着色器里）、一张很大的柔光、一个边缘清晰的圆盘。
  const moonGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTexture(128, 0.12, 2.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }),
  );
  moonGlow.position.copy(MOON_POSITION).multiplyScalar(0.98);
  moonGlow.scale.setScalar(22);
  moonGlow.renderOrder = -6.5;
  group.add(moonGlow);
  const moon = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: moonTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }),
  );
  moon.position.copy(MOON_POSITION);
  moon.renderOrder = -6;
  group.add(moon);

  // 两缕薄云慢慢从月亮附近飘过。
  const cloudMap = cloudTexture();
  const clouds = [
    { sprite: null, base: new THREE.Vector3(12, 15.2, -51), size: [26, 5.2], phase: 0.4, opacity: 0.5 },
    { sprite: null, base: new THREE.Vector3(31, 20.5, -54), size: [20, 4.2], phase: 3.1, opacity: 0.36 },
  ].map((cloud) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudMap, transparent: true, opacity: cloud.opacity, depthWrite: false, fog: false }));
    sprite.position.copy(cloud.base);
    sprite.scale.set(cloud.size[0], cloud.size[1], 1);
    sprite.renderOrder = -5.5;
    group.add(sprite);
    return { ...cloud, sprite };
  });

  const hills = new THREE.Mesh(
    hillGeometry(50, 220),
    new THREE.MeshBasicMaterial({ color: '#0f2450', side: THREE.DoubleSide, fog: true }),
  );
  group.add(hills);

  const scratch = new THREE.Color();
  const pale = new THREE.Color('#dfe9ff');
  let scene = 'night';
  const api = {
    group,
    material: dome.material,
    horizonColor: new THREE.Color(),
    // 雾的颜色：一般取天边的颜色，暮色下取天边与天顶之间的一种，免得整幅画面被染成一片粉红。
    fogColor: new THREE.Color(),
    // scene 是雪夜、极光或暮色；mode 是宿主给的明暗外观。
    setScene(next, mode = 'dark') {
      scene = SCENES[next] ? next : 'night';
      const palette = SCENES[scene];
      const lift = mode === 'light';
      const pick = (hex, amount) => scratch.set(hex).lerp(pale, lift ? amount : 0);
      uniforms.uZenith.value.copy(pick(palette.zenith, 0.3));
      uniforms.uHorizon.value.copy(pick(palette.horizon, 0.22));
      uniforms.uBelow.value.copy(pick(palette.below, 0.3));
      api.horizonColor.copy(uniforms.uHorizon.value);
      api.fogColor.copy(pick(palette.fog, lift ? 0.22 : 0));
      uniforms.uMoonGlow.value.setRGB(...palette.glow).multiplyScalar(lift ? 0.3 : 1);
      stars.material.uniforms.uStrength.value = palette.star * (lift ? 0.5 : 1);
      galaxy.material.uniforms.uStrength.value = palette.star * 0.62 * (lift ? 0.5 : 1);
      moon.material.color.setRGB(...palette.moon);
      moon.scale.setScalar(4.1);
      moonGlow.material.color.setRGB(0.3, 0.42, 0.78).multiplyScalar(palette.glow[2] * 1.1);
      hills.material.color.copy(pick(palette.hill, 0.25));
      auroraUniforms.uStrength.value = palette.aurora * (lift ? 0.55 : 1);
      aurora.visible = palette.aurora > 0;
      for (const cloud of clouds) {
        cloud.sprite.material.color.setRGB(...palette.cloud);
        cloud.sprite.material.opacity = cloud.opacity * (lift ? 1.3 : 1);
      }
    },
    update(time, pixelRatio) {
      for (const points of [stars, galaxy]) {
        points.material.uniforms.uTime.value = time;
        points.material.uniforms.uPixelRatio.value = pixelRatio;
      }
      auroraUniforms.uTime.value = time;
      for (const cloud of clouds) cloud.sprite.position.x = cloud.base.x + Math.sin(time * 0.014 + cloud.phase) * 5;
    },
  };
  api.setScene('night');
  return api;
}
