import * as THREE from 'three';
import { createRandom } from '../lib/noise.js';
import { flakeTexture } from './textures.js';

const FALL_HEIGHT = 13;

const flakeVertex = /* glsl */ `
  uniform float uTime;
  uniform float uAmount;
  uniform float uPixelRatio;
  uniform float uScale;
  uniform float uMaxSize;
  uniform vec3 uTint;
  uniform vec3 uOrigin;
  uniform float uWind;
  uniform float uSpan;
  attribute float aRand;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  varying float vAlpha;
  varying vec3 vTint;
  void main() {
    vec3 p = position;
    p.y = mod(p.y - uTime * aSpeed, 13.0);
    p.x += sin(uTime * 0.45 + aPhase * 6.2831) * 0.4;
    p.z += cos(uTime * 0.37 + aPhase * 9.1) * 0.3;
    // 风把雪花整体往一边吹，吹出范围后从另一边回来。
    p.x = mod(p.x + uTime * uWind * aSpeed + uSpan * 0.5, uSpan) - uSpan * 0.5;
    float on = step(aRand, uAmount);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float dist = max(0.2, -mv.z);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min(aSize * uPixelRatio * uScale / dist, uMaxSize * uPixelRatio) * on;
    vAlpha = smoothstep(0.0, 1.2, p.y) * smoothstep(13.0, 11.6, p.y) * smoothstep(0.5, 2.0, dist);
    float r = length(p.xz + uOrigin.xz);
    vTint = mix(vec3(1.0), uTint, (1.0 - smoothstep(1.2, 3.6, r)) * 0.5);
  }
`;

const flakeFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uAlpha;
  varying float vAlpha;
  varying vec3 vTint;
  void main() {
    float mask = texture2D(uMap, gl_PointCoord).a;
    gl_FragColor = vec4(vTint, mask * vAlpha * uAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function makeLayer(random, { count, size, speed, alpha, spread, scale, maxSize }) {
  const positions = [];
  const rands = [];
  const sizes = [];
  const phases = [];
  const speeds = [];
  for (let i = 0; i < count; i++) {
    positions.push((random() - 0.5) * spread.x, random() * FALL_HEIGHT, (random() - 0.5) * spread.z);
    rands.push(random());
    sizes.push(size[0] + random() * (size[1] - size[0]));
    phases.push(random());
    speeds.push(speed[0] + random() * (speed[1] - speed[0]));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aRand', new THREE.Float32BufferAttribute(rands, 1));
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  geometry.setAttribute('aSpeed', new THREE.Float32BufferAttribute(speeds, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAmount: { value: 0.55 },
      uPixelRatio: { value: 1 },
      uScale: { value: scale },
      uMaxSize: { value: maxSize },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uOrigin: { value: new THREE.Vector3() },
      uAlpha: { value: alpha },
      uWind: { value: 0.3 },
      uSpan: { value: spread.x },
      uMap: { value: flakeTexture() },
    },
    vertexShader: flakeVertex,
    fragmentShader: flakeFragment,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 5;
  return points;
}

// 飘雪分两层：远处的小雪花铺满整个场景，近处少量又大又软的雪片跟着镜头走，制造景深感。
export function createSnowfall() {
  const random = createRandom(5);
  const group = new THREE.Group();
  const far = makeLayer(random, { count: 4200, size: [0.065, 0.13], speed: [0.5, 0.95], alpha: 0.92, spread: { x: 36, z: 36 }, scale: 150, maxSize: 12 });
  const near = makeLayer(random, { count: 46, size: [0.5, 1.0], speed: [0.9, 1.5], alpha: 0.2, spread: { x: 9, z: 9 }, scale: 150, maxSize: 46 });
  group.add(far, near);
  return {
    group,
    setAmount(value) {
      for (const layer of [far, near]) layer.material.uniforms.uAmount.value = value;
    },
    setTint(color) {
      for (const layer of [far, near]) layer.material.uniforms.uTint.value.copy(color);
    },
    // 风力 0 到 1，决定雪花被吹得多快。
    setWind(value) {
      for (const layer of [far, near]) layer.material.uniforms.uWind.value = value;
    },
    update(time, pixelRatio, camera) {
      for (const layer of [far, near]) {
        layer.material.uniforms.uTime.value = time;
        layer.material.uniforms.uPixelRatio.value = pixelRatio;
      }
      near.position.copy(camera.position);
      near.material.uniforms.uOrigin.value.copy(camera.position);
    },
  };
}
