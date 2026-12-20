import * as THREE from 'three';
import { createRandom, fbm, smoothstep } from '../lib/noise.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glowTexture, shadeTexture } from './textures.js';
import { createGlowPoints } from './glowPoints.js';

const SIZE = 110;
const SEGMENTS = 150;

// 每种夜色里，雪地和远处松树的颜色。
const LOOKS = {
  night: { snow: '#b5c4e2', pine: '#173f55' },
  aurora: { snow: '#a6c1cc', pine: '#123343' },
  dusk: { snow: '#c4b3c4', pine: '#241d55' },
};
const PINE_SNOW = '#e2ebfb';

// 雪地的高度。树下保持平整，远处缓缓起伏成雪丘。
export function snowHeight(x, z) {
  const r = Math.hypot(x, z);
  const open = smoothstep(1.7, 5.5, r);
  const drifts = (fbm(x * 0.13 + 3.1, z * 0.13 + 7.7, 4) - 0.5) * 1.1;
  const far = smoothstep(16, 54, r) * fbm(x * 0.035 + 11, z * 0.035 + 4, 3) * 9;
  return drifts * open + far + 0.16 * Math.exp(-(r * r) / 1.5);
}

// 雪面某一点的朝向，用来把脚印、摆件贴着雪面放。
export function snowNormal(x, z, out = new THREE.Vector3()) {
  const step = 0.08;
  return out.set(snowHeight(x - step, z) - snowHeight(x + step, z), step * 2, snowHeight(x, z - step) - snowHeight(x, z + step)).normalize();
}

// 给一层塔松记下雪的位置：下缘是枝叶，往上渐变成雪，像每一层枝子上都压着雪。
// 结果写在 aSnow（0 到 1，雪盖住了多少）和 aShade（这一处的明暗）两个属性里，颜色由材质决定。
// snowFrom 是雪开始的高度比例（0 是这层的下缘，1 是尖顶）。
export function markSnowCap(geometry, base, height, snowFrom = 0.04, snowTo = 0.26, shade = 1) {
  const position = geometry.attributes.position;
  const snow = new Float32Array(position.count);
  const shades = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const t = (position.getY(i) - base) / height;
    snow[i] = smoothstep(snowFrom, snowTo, t);
    shades[i] = shade * (0.9 + 0.1 * Math.sin(Math.atan2(position.getZ(i), position.getX(i)) * 7 + t * 9));
  }
  geometry.setAttribute('aSnow', new THREE.BufferAttribute(snow, 1));
  geometry.setAttribute('aShade', new THREE.BufferAttribute(shades, 1));
  return geometry;
}

// 塔松的材质：aSnow 为 0 的地方是枝叶的绿色，为 1 的地方是雪的白色。
export function createPineMaterial(pine, snow) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, envMapIntensity: 0.12 });
  const uniforms = { uPine: { value: new THREE.Color(pine) }, uSnow: { value: new THREE.Color(snow) } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSnow;\nattribute float aShade;\nvarying float vSnow;\nvarying float vShade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSnow = aSnow;\nvShade = aShade;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uPine;\nuniform vec3 uSnow;\nvarying float vSnow;\nvarying float vShade;')
      // 松林的实例颜色（setColorAt 设的明暗差异）由 color_fragment 乘进 diffuseColor，这里不能把它覆盖掉：
      // 有实例颜色时（USE_COLOR 由 three 定义）接着乘上 vColor，远处每棵树深浅不一才看得出来。
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(uPine, uSnow, vSnow) * vShade;
        #ifdef USE_COLOR
          diffuseColor.rgb *= vColor.rgb;
        #endif`)
      // 枝叶上的雪被月光照得发亮：让它自己微微发光，在远处的暗处也看得出白雪。
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uSnow * vSnow * 0.075;');
  };
  material.customProgramCacheKey = () => 'snowy-pine';
  material.setColors = (nextPine, nextSnow) => {
    if (nextPine) uniforms.uPine.value.set(nextPine);
    if (nextSnow) uniforms.uSnow.value.set(nextSnow);
  };
  return material;
}

// 远处的塔松：五层下缘略有起伏的锥形枝层，层层压着雪，底下是一根短树干。
export function snowyPineGeometry() {
  const tiers = [[0, 1.0, 0.82], [0.4, 0.92, 0.68], [0.76, 0.84, 0.54], [1.08, 0.76, 0.4], [1.36, 0.66, 0.26]];
  const parts = tiers.map(([y, height, radius], index) => {
    const cone = new THREE.ConeGeometry(radius, height, 14, 1, true);
    const position = cone.attributes.position;
    for (let i = 0; i < position.count; i++) {
      // 枝层的下缘不是完美的圆，各处略微长短不一。
      if (position.getY(i) < 0) {
        const angle = Math.atan2(position.getZ(i), position.getX(i));
        const wobble = 1 + 0.09 * Math.sin(angle * 5 + index * 1.7) + 0.05 * Math.sin(angle * 9 - index);
        position.setX(i, position.getX(i) * wobble);
        position.setZ(i, position.getZ(i) * wobble);
      }
    }
    cone.translate(0, y + height / 2, 0);
    const top = index === tiers.length - 1;
    return markSnowCap(cone, y, height, top ? 0.3 : 0.04, top ? 0.62 : 0.24);
  });
  parts.push(markSnowCap(new THREE.CylinderGeometry(0.045, 0.07, 0.5, 6).translate(0, 0.2, 0), 0, 1, 2, 3, 0.05));
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
}

const sparkleVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  varying float vAlpha;
  void main() {
    float wave = 0.5 + 0.5 * sin(uTime * aSpeed + aPhase);
    vAlpha = pow(wave, 5.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio;
  }
`;

const sparkleFragment = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  void main() {
    float mask = texture2D(uMap, gl_PointCoord).a;
    gl_FragColor = vec4(vec3(0.86, 0.92, 1.0) * vAlpha * 2.2, mask * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// 一片贴着雪面的椭圆形贴片，中心在 (x, z)。雪面有起伏，所以每个顶点的高度都按雪面来算。
export function snowPatch(x, z, radiusX, radiusZ = radiusX, lift = 0.012) {
  const rings = 4;
  const segments = 22;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings;
    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const px = x + Math.cos(angle) * radiusX * t;
      const pz = z + Math.sin(angle) * radiusZ * t;
      positions.push(px, snowHeight(px, pz) + lift, pz);
      uvs.push(0.5 + Math.cos(angle) * t * 0.5, 0.5 + Math.sin(angle) * t * 0.5);
    }
  }
  for (let ring = 0; ring < rings; ring++) {
    for (let i = 0; i < segments; i++) {
      const a = ring * (segments + 1) + i;
      indices.push(a, a + 1, a + segments + 1, a + 1, a + segments + 2, a + segments + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

// 垫在东西脚下的那圈阴影共用的材质。它不受灯光影响，所以浅色外观下也是一团淡蓝的影子。
let shadeMaterial = null;
export function getShadeMaterial() {
  if (!shadeMaterial) {
    shadeMaterial = new THREE.MeshBasicMaterial({
      map: shadeTexture(),
      color: '#24365f',
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
  }
  return shadeMaterial;
}

export function createGround() {
  const random = createRandom(21);
  const group = new THREE.Group();

  const geometry = new THREE.PlaneGeometry(SIZE, SIZE, SEGMENTS, SEGMENTS);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    position.setY(i, snowHeight(position.getX(i), position.getZ(i)));
  }
  // 雪面各处的明暗略有差别，看起来是被风吹过、有些地方厚有些地方薄，而不是一整块平涂的颜色。
  const tint = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const shade = 0.9 + fbm(position.getX(i) * 0.42 + 21, position.getZ(i) * 0.42 + 8, 3) * 0.2;
    tint.set([shade, shade, shade * 1.02], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  geometry.computeVertexNormals();
  const snowMaterial = new THREE.MeshStandardMaterial({ color: LOOKS.night.snow, roughness: 0.84, metalness: 0, dithering: true, envMapIntensity: 0.3, vertexColors: true });
  const snow = new THREE.Mesh(geometry, snowMaterial);
  snow.receiveShadow = true;
  group.add(snow);

  // 点选雪地用的替身：形状和雪地一样，但面数少得多，射线找起来快。它不显示，只用来被射线命中。
  const picker = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE, 72, 72), new THREE.MeshBasicMaterial());
  picker.geometry.rotateX(-Math.PI / 2);
  const pickerPosition = picker.geometry.attributes.position;
  for (let i = 0; i < pickerPosition.count; i++) {
    pickerPosition.setY(i, snowHeight(pickerPosition.getX(i), pickerPosition.getZ(i)));
  }
  picker.visible = false;
  picker.updateMatrixWorld(true);
  group.add(picker);

  // 雪地上的细小闪光，像撒了一层碎钻。
  const count = 620;
  const sparkles = [];
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const radius = 1.9 + Math.pow(random(), 0.6) * 13;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    sparkles.push({ x, y: snowHeight(x, z) + 0.014, z, size: 2.2 + random() * 2.6, phase: random() * Math.PI * 2, speed: 0.4 + random() * 0.9 });
  }
  const sparkleGeometry = new THREE.BufferGeometry();
  sparkleGeometry.setAttribute('position', new THREE.Float32BufferAttribute(sparkles.flatMap(({ x, y, z }) => [x, y, z]), 3));
  sparkleGeometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sparkles.map(({ size }) => size), 1));
  sparkleGeometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(sparkles.map(({ phase }) => phase), 1));
  sparkleGeometry.setAttribute('aSpeed', new THREE.Float32BufferAttribute(sparkles.map(({ speed }) => speed), 1));
  const sparkleMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 }, uMap: { value: glowTexture(32, 0.3, 2) } },
    vertexShader: sparkleVertex,
    fragmentShader: sparkleFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sparklePoints = new THREE.Points(sparkleGeometry, sparkleMaterial);
  sparklePoints.frustumCulled = false;
  group.add(sparklePoints);

  // 远处的松林分两圈：近的一圈高大一些，远的一圈更密、更小，被雾气推远。两圈都只放在侧面和后面，不挡住正面的主角。
  const pineMaterial = createPineMaterial(LOOKS.night.pine, PINE_SNOW);
  const pines = new THREE.InstancedMesh(snowyPineGeometry(), pineMaterial, 58);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const location = new THREE.Vector3();
  const pineTint = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const placePines = (from, to, radius, size, shade) => {
    for (let i = from; i < to; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const angle = side * (0.72 + random() * 2.36);
      const distance = radius[0] + random() * (radius[1] - radius[0]);
      const grown = size[0] + random() * (size[1] - size[0]);
      location.set(Math.sin(angle) * distance, 0, Math.cos(angle) * distance);
      location.y = snowHeight(location.x, location.z) - 0.12;
      quaternion.setFromAxisAngle(up, random() * Math.PI * 2);
      scale.set(grown, grown * (0.9 + random() * 0.35), grown);
      matrix.compose(location, quaternion, scale);
      pines.setMatrixAt(i, matrix);
      pines.setColorAt(i, pineTint.setScalar(shade[0] + random() * (shade[1] - shade[0])));
    }
  };
  placePines(0, 26, [16, 27], [1.5, 3.0], [0.8, 1.08]);
  placePines(26, 58, [29, 47], [1.5, 3.3], [0.86, 1.12]);
  group.add(pines);

  // 松林后面有一点一点的暖光，像山那边的小村庄。它们不受雾的影响，远远地亮着。
  const village = [];
  for (let i = 0; i < 34; i++) {
    const angle = (random() - 0.5) * 3.4 + Math.PI;
    const distance = 43 + random() * 9;
    const x = Math.sin(angle) * distance;
    const z = Math.cos(angle) * distance;
    const warm = random() < 0.8;
    const level = 1.1 + random() * 0.9;
    village.push({
      position: [x, snowHeight(x, z) + 0.3 + random() * 1.1, z],
      color: warm ? [level, level * 0.6, level * 0.24] : [level * 0.7, level * 0.82, level],
      size: 1.5 + random() * 1.1,
      phase: random(),
    });
  }
  const lights = createGlowPoints(village, { map: glowTexture(32, 0.3, 2), strength: 1, blink: 0.35, scale: 210, maxSize: 40 });
  group.add(lights.object);

  return {
    group,
    picker,
    // 三种夜色下，雪地和远处松树的颜色各不相同。
    setScene(name) {
      const look = LOOKS[name] || LOOKS.night;
      snowMaterial.color.set(look.snow);
      pineMaterial.setColors(look.pine, look.snow);
    },
    update(time, pixelRatio) {
      sparkleMaterial.uniforms.uTime.value = time;
      sparkleMaterial.uniforms.uPixelRatio.value = pixelRatio;
      lights.update(time, pixelRatio);
    },
  };
}
