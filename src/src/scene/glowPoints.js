import * as THREE from 'three';

// 一组会发光的小点：木屋檐口的彩灯、远处村庄的灯火、小圣诞树上的灯泡。
// 全部画在一个点集里，所以不管有多少个点都只画一次。每个点自带颜色、大小和相位，亮度按各自的节奏轻轻起伏。
const vertexShader = /* glsl */ `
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

const fragmentShader = /* glsl */ `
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

// points 是 [{ position: [x, y, z], color: [r, g, b], size, phase }]，颜色是线性的倍数，可以大于 1。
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
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const object = new THREE.Points(geometry, material);
  object.frustumCulled = false;
  return {
    object,
    set visible(value) {
      object.visible = value;
    },
    update(time, pixelRatio) {
      uniforms.uTime.value = time;
      uniforms.uPixelRatio.value = pixelRatio;
    },
  };
}
