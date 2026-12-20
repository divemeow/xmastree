import * as THREE from 'three';
import { glowTexture } from './textures.js';
import { snowHeight } from './ground.js';

// 许愿灯：一盏盏暖橙色的小灯从雪地上飘起来，越飘越高，最后在高处慢慢隐去。
// 天上一直有几盏在远处飘着。所有灯共用一个网格和一层柔光，所以不管有多少盏都只画两次。
const MAX_LANTERNS = 30;
const AMBIENT = 7;
const TOP = 26;
const HEIGHT = 0.44;

function lanternGeometry() {
  const profile = [[0.001, 0], [0.075, 0.004], [0.115, 0.05], [0.145, 0.14], [0.15, 0.24], [0.128, 0.34], [0.085, 0.41], [0.001, 0.44]]
    .map(([radius, y]) => new THREE.Vector2(radius, y));
  const geometry = new THREE.LatheGeometry(profile, 18);
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    // 靠近底部的火苗最亮，往上渐暗；竖向的竹骨处略微暗一点，看起来是一盏纸糊的灯。
    const heat = 0.92 - (position.getY(i) / HEIGHT) * 0.42;
    const rib = 0.84 + 0.16 * Math.pow(Math.abs(Math.sin(Math.atan2(position.getZ(i), position.getX(i)) * 9)), 0.4);
    colors[i * 3] = heat * rib;
    colors[i * 3 + 1] = heat * rib * 0.46;
    colors[i * 3 + 2] = heat * rib * 0.14;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

const glowVertex = /* glsl */ `
  attribute vec3 aGlow;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 center = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vColor = vec3(1.0, 0.56, 0.2) * aGlow.x;
    vAlpha = aGlow.z;
    vUv = uv;
    gl_Position = projectionMatrix * (center + vec4(position.xy * aGlow.y, 0.0, 0.0));
  }
`;

const glowFragment = /* glsl */ `
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float mask = texture2D(uMap, vUv).a;
    gl_FragColor = vec4(vColor * 0.26 * mask, mask * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createLanterns(random) {
  const group = new THREE.Group();

  // 灯身：每个实例有自己的亮度和透明度，亮暗由每一帧写入的实例颜色和 aAlpha 决定。
  const bodyMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(MAX_LANTERNS), 1);
  bodyMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aAlpha;\nvarying float vAlpha;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAlpha;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vAlpha;');
  };
  bodyMaterial.customProgramCacheKey = () => 'lantern-body';
  const bodyGeometry = lanternGeometry();
  bodyGeometry.setAttribute('aAlpha', alpha);
  const bodies = new THREE.InstancedMesh(bodyGeometry, bodyMaterial, MAX_LANTERNS);
  bodies.frustumCulled = false;
  bodies.renderOrder = 4;
  group.add(bodies);

  // 每盏灯外面的一团柔光，始终朝向镜头。
  const glowGeometry = new THREE.PlaneGeometry(1, 1);
  const glowAttribute = new THREE.InstancedBufferAttribute(new Float32Array(MAX_LANTERNS * 3), 3);
  glowGeometry.setAttribute('aGlow', glowAttribute);
  const glows = new THREE.InstancedMesh(
    glowGeometry,
    new THREE.ShaderMaterial({
      uniforms: { uMap: { value: glowTexture(64, 0.2, 2.4) } },
      vertexShader: glowVertex,
      fragmentShader: glowFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    MAX_LANTERNS,
  );
  glows.frustumCulled = false;
  glows.renderOrder = 5;
  group.add(glows);

  const lanterns = [];
  const matrix = new THREE.Matrix4();
  const tilt = new THREE.Matrix4();
  const sizing = new THREE.Matrix4();
  const tint = new THREE.Color();

  // ambient 为真的是一开始就在天上的那些，飘到顶上以后从下面重新升起。
  function spawn({ x, z, y, baseY = y, ambient = false }) {
    const lantern = { x, z, y, baseY, ambient, age: 0, phase: random() * Math.PI * 2, rise: ambient ? 0.24 : 0.2, size: ambient ? 0.8 : 0.95 };
    lanterns.push(lantern);
    return lantern;
  }
  for (let i = 0; i < AMBIENT; i++) {
    // 这些灯只在树的后方和右边的远处飘，不跑到左上角的标题那一带去。
    const angle = 0.05 + random() * 1.5;
    const distance = 17 + random() * 11;
    // 一开始就在天上的灯直接是完整的大小，所以 baseY 取得比 y 低。
    spawn({ x: Math.sin(angle) * distance, z: Math.cos(angle) * distance, y: 3 + random() * (TOP - 7), ambient: true, baseY: -3 });
  }

  return {
    group,
    get count() {
      return lanterns.filter((lantern) => !lantern.ambient).length;
    },
    // 自己放出去的许愿灯还在往上飞。画面暂停时它们照常飞（见 update 的 still），主循环靠它知道还要不要再画。
    get rising() {
      for (const lantern of lanterns) if (!lantern.ambient) return true;
      return false;
    },
    // 在雪地上的某一点放一盏灯。放得太多时，最早放走的那一盏让位。
    release(x, z) {
      const ours = lanterns.filter((lantern) => !lantern.ambient);
      if (ours.length >= MAX_LANTERNS - AMBIENT) {
        lanterns.splice(lanterns.indexOf(ours[0]), 1);
      }
      return spawn({ x, z, y: snowHeight(x, z) + 0.05 });
    },
    // still 为真时（画面暂停）原本在天上飘的灯停住不动，自己放出去的照常往上飞。
    update(dt, time, still = false) {
      for (let i = lanterns.length - 1; i >= 0; i--) {
        const lantern = lanterns[i];
        if (still && lantern.ambient) continue;
        lantern.age += dt;
        lantern.y += lantern.rise * dt;
        lantern.x += Math.sin(lantern.age * 0.55 + lantern.phase) * 0.16 * dt;
        lantern.z += Math.cos(lantern.age * 0.43 + lantern.phase) * 0.12 * dt;
        if (lantern.ambient) {
          if (lantern.y > TOP) Object.assign(lantern, { y: 1.5, baseY: 1.5, age: 0 });
        } else {
          lantern.rise = Math.min(0.62, lantern.rise + dt * 0.035);
          if (lantern.y > TOP) lanterns.splice(i, 1);
        }
      }
      bodies.count = glows.count = lanterns.length;
      for (let i = 0; i < lanterns.length; i++) {
        const lantern = lanterns[i];
        const born = lantern.ambient ? Math.min(1, (lantern.y - lantern.baseY) / 2.5) : Math.min(1, lantern.age / 0.9);
        const ease = 1 - Math.pow(1 - born, 3);
        const fade = 1 - THREE.MathUtils.smoothstep(lantern.y, TOP - 4, TOP);
        const flicker = 0.88 + 0.12 * Math.sin(time * 5.2 + lantern.phase) * Math.sin(time * 1.7 + lantern.phase * 3);
        const size = lantern.size * (0.35 + 0.65 * ease);
        tilt.makeRotationZ(Math.sin(lantern.age * 0.7 + lantern.phase) * 0.12);
        matrix.copy(tilt).multiply(sizing.makeScale(size, size, size)).setPosition(lantern.x, lantern.y, lantern.z);
        bodies.setMatrixAt(i, matrix);
        glows.setMatrixAt(i, matrix);
        bodies.setColorAt(i, tint.setScalar(flicker));
        alpha.array[i] = fade * (0.35 + 0.65 * ease);
        // 不在这里新建数组：灯多的时候每帧几十个小数组，主循环里不该有分配。
        const k = i * 3;
        glowAttribute.array[k] = flicker * fade;
        glowAttribute.array[k + 1] = 1.05 * size;
        glowAttribute.array[k + 2] = fade * ease;
      }
      bodies.instanceMatrix.needsUpdate = true;
      glows.instanceMatrix.needsUpdate = true;
      if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
      alpha.needsUpdate = true;
      glowAttribute.needsUpdate = true;
    },
  };
}
