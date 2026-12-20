import * as THREE from 'three';
import { createRandom } from '../lib/noise.js';
import { TREE, crownRadius } from './treeProfile.js';
import { scatterInstanced } from './scatter.js';

// 树冠由几千束“针叶束”组成：每束是一根短枝加上两侧排列的针叶，整棵树只用一个实例化网格绘制。
// 针叶还记下离自己最近的几颗灯泡，每帧读取灯泡的亮度，所以灯光会真实地照亮周围的针叶。
const SHOOTS = 4200;
const NEEDLES = 15;
const GOLDEN = 2.39996;
const Z_AXIS = new THREE.Vector3(0, 0, 1);

// 一束针叶的几何：枝条沿 z 轴，针叶按黄金角轮流长在两侧，略微下垂。
function shootGeometry() {
  const random = createRandom(11);
  const positions = [];
  const normals = [];
  const tips = [];
  const indices = [];
  const origin = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const side = new THREE.Vector3();
  const facing = new THREE.Vector3();
  const spine = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const edge = [new THREE.Vector3(), new THREE.Vector3()];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();

  const pushVertex = (point, normal, tip) => {
    positions.push(point.x, point.y, point.z);
    normals.push(normal.x, normal.y, normal.z);
    tips.push(tip);
    return positions.length / 3 - 1;
  };
  // 统一绕序，保证每个三角形的正面都朝向它的法线。
  const pushTriangle = (i0, i1, i2, normal) => {
    a.fromArray(positions, i0 * 3);
    b.fromArray(positions, i1 * 3).sub(a);
    c.fromArray(positions, i2 * 3).sub(a);
    if (b.cross(c).dot(normal) < 0) indices.push(i0, i2, i1);
    else indices.push(i0, i1, i2);
  };

  for (let j = 0; j < NEEDLES; j++) {
    const t = 0.14 + 0.82 * (j / (NEEDLES - 1));
    const roll = j * GOLDEN + (random() - 0.5) * 0.4;
    const tilt = THREE.MathUtils.lerp(1.2, 0.55, t) + (random() - 0.5) * 0.18;
    const length = THREE.MathUtils.lerp(0.46, 0.3, t) * (0.85 + random() * 0.3);
    const width = 0.055 + random() * 0.02;
    origin.set(0, 0, t);
    radial.set(Math.cos(roll), Math.sin(roll), 0);
    direction.copy(radial).multiplyScalar(Math.sin(tilt)).addScaledVector(Z_AXIS, Math.cos(tilt));
    direction.y -= 0.22;
    direction.normalize();
    side.crossVectors(direction, radial).normalize();
    facing.crossVectors(side, direction).normalize();
    for (let k = 0; k < 3; k++) {
      const along = k / 2;
      spine[k].copy(origin).addScaledVector(direction, length * along);
      spine[k].y -= 0.06 * length * along * along;
    }
    // 左右两半各自折起一点，形成浅 V 形，受光后明暗不同。
    for (const sign of [1, -1]) {
      const halfNormal = facing.clone().applyAxisAngle(direction, sign * 0.75);
      const s0 = pushVertex(spine[0], halfNormal, 0);
      const s1 = pushVertex(spine[1], halfNormal, 0.5);
      const s2 = pushVertex(spine[2], halfNormal, 1);
      edge[0].copy(spine[0]).addScaledVector(side, sign * width).addScaledVector(facing, -width * 0.3);
      edge[1].copy(spine[1]).addScaledVector(side, sign * width * 0.62).addScaledVector(facing, -width * 0.2);
      const e0 = pushVertex(edge[0], halfNormal, 0);
      const e1 = pushVertex(edge[1], halfNormal, 0.55);
      pushTriangle(s0, e0, s1, halfNormal);
      pushTriangle(s1, e0, e1, halfNormal);
      pushTriangle(s1, e1, s2, halfNormal);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('aTip', new THREE.Float32BufferAttribute(tips, 1));
  geometry.setIndex(indices);
  return geometry;
}

// 把针叶束铺在树冠表面：按表面积均匀分布，方位角按黄金角错开，低处的枝条下垂得更多。
function placeShoots(mesh, bulbs, attributes, range) {
  const random = createRandom(23);
  const position = new THREE.Vector3();
  const xAxis = new THREE.Vector3();
  const yAxis = new THREE.Vector3();
  const zAxis = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const pine = new THREE.Color('#13803c');
  const spruce = new THREE.Color('#0f6a58');

  for (let i = 0; i < SHOOTS; i++) {
    const t = 1 - Math.pow(1 - (i + 0.5) / SHOOTS, 1 / 1.92);
    const y = TREE.base + t * (TREE.top - TREE.base);
    const angle = i * GOLDEN + (random() - 0.5) * 0.25;
    const depth = 0.84 + random() * 0.16;
    const radius = crownRadius(y) * depth;
    const heading = angle + (random() - 0.5) * 0.3;
    const droop = THREE.MathUtils.lerp(0.95, 0.2, t) + (random() - 0.5) * 0.3;

    position.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
    zAxis.set(Math.sin(heading) * Math.cos(droop), -Math.sin(droop), Math.cos(heading) * Math.cos(droop)).normalize();
    xAxis.crossVectors(up, zAxis).normalize();
    yAxis.crossVectors(zAxis, xAxis).normalize();
    const size = THREE.MathUtils.lerp(0.34, 0.19, t) * (0.88 + random() * 0.24);
    matrix.makeBasis(xAxis, yAxis, zAxis).setPosition(position);
    scale.setScalar(size);
    matrix.scale(scale);
    mesh.setMatrixAt(i, matrix);

    color.copy(pine).lerp(spruce, random() * 0.38).multiplyScalar(0.78 + random() * 0.5);
    mesh.setColorAt(i, color);
    attributes.shade[i] = 0.4 + 0.6 * (depth - 0.84) / 0.16;
    attributes.snow[i] = random() < 0.5 ? 0.6 + random() * 0.38 : 0;
    attributes.phase[i] = random();

    linkShoot(attributes, i, position, bulbs, range);
  }
}

// 找出离一束针叶最近的四颗灯泡，记下编号和随距离衰减的权重。灯泡数量改变后可以按新的灯泡重新算一遍。
const weights = [0, 0, 0, 0];
const index = [0, 0, 0, 0];
function linkShoot(attributes, i, position, bulbs, range) {
  weights.fill(0);
  index.fill(0);
  for (let b = 0; b < bulbs.length; b++) {
    const dx = bulbs[b].x - position.x;
    const dy = bulbs[b].y - position.y;
    const dz = bulbs[b].z - position.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (distance >= range) continue;
    const weight = Math.pow(1 - distance / range, 2);
    let slot = 3;
    while (slot > 0 && weights[slot - 1] < weight) slot--;
    if (slot === 3 && weights[3] >= weight) continue;
    for (let k = 3; k > slot; k--) {
      weights[k] = weights[k - 1];
      index[k] = index[k - 1];
    }
    weights[slot] = weight;
    index[slot] = b;
  }
  for (let k = 0; k < 4; k++) {
    attributes.bulbIndex[i * 4 + k] = index[k];
    attributes.bulbWeight[i * 4 + k] = weights[k];
  }
}

export function createTree(lights, scatter) {
  const group = new THREE.Group();

  // 树芯：一层深色的实体，挡住视线，针叶之间露出的是它的暗部。
  const profile = [];
  for (let k = 0; k <= 28; k++) {
    const y = TREE.base + (k / 28) * (TREE.top - TREE.base);
    profile.push(new THREE.Vector2(Math.max(0.012, crownRadius(y) * 0.9), y));
  }
  const core = new THREE.Mesh(new THREE.LatheGeometry(profile, 48), new THREE.MeshStandardMaterial({ color: '#06281c', roughness: 1, envMapIntensity: 0.1 }));
  core.castShadow = true;
  group.add(core);

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.19, 0.8, 12), new THREE.MeshStandardMaterial({ color: '#4a2f1f', roughness: 0.95, envMapIntensity: 0.3 }));
  trunk.position.y = 0.38;
  trunk.castShadow = true;
  group.add(trunk);

  const uniforms = {
    uBulbs: lights.uniform,
    uTime: { value: 0 },
    uSway: { value: 1 },
  };
  const material = new THREE.MeshStandardMaterial({ roughness: 0.64, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.16 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aBulbIndex;
        attribute vec4 aBulbWeight;
        attribute float aTip;
        attribute float aSnow;
        attribute float aPhase;
        attribute float aShade;
        uniform sampler2D uBulbs;
        uniform float uTime;
        uniform float uSway;
        varying vec3 vBulbLight;
        varying float vSnowMix;
        varying float vTip;
        varying float vShade;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 lit = vec3(0.0);
        vec4 bulb = texelFetch(uBulbs, ivec2(int(aBulbIndex.x), 0), 0);
        lit += bulb.rgb * bulb.a * aBulbWeight.x;
        bulb = texelFetch(uBulbs, ivec2(int(aBulbIndex.y), 0), 0);
        lit += bulb.rgb * bulb.a * aBulbWeight.y;
        bulb = texelFetch(uBulbs, ivec2(int(aBulbIndex.z), 0), 0);
        lit += bulb.rgb * bulb.a * aBulbWeight.z;
        bulb = texelFetch(uBulbs, ivec2(int(aBulbIndex.w), 0), 0);
        lit += bulb.rgb * bulb.a * aBulbWeight.w;
        vBulbLight = lit;
        vSnowMix = aSnow;
        vTip = aTip;
        vShade = aShade;
        transformed.y += sin(uTime * 1.5 + aPhase * 6.2831) * 0.05 * aTip * uSway;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBulbLight;
        varying float vSnowMix;
        varying float vTip;
        varying float vShade;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= vShade;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.85, 0.94), vSnowMix * smoothstep(0.74, 1.0, vTip));`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(1.0), 0.35) * vBulbLight * 0.125;`,
      );
  };
  material.customProgramCacheKey = () => 'pine-needles';
  // 张开手掌让树散开时，每一束针叶各自飘出去、绕着自己转（见 scatter.js）。
  scatterInstanced(material, true);

  const geometry = shootGeometry();
  const attributes = {
    bulbIndex: new Float32Array(SHOOTS * 4),
    bulbWeight: new Float32Array(SHOOTS * 4),
    snow: new Float32Array(SHOOTS),
    phase: new Float32Array(SHOOTS),
    shade: new Float32Array(SHOOTS),
  };
  geometry.setAttribute('aBulbIndex', new THREE.InstancedBufferAttribute(attributes.bulbIndex, 4));
  geometry.setAttribute('aBulbWeight', new THREE.InstancedBufferAttribute(attributes.bulbWeight, 4));
  geometry.setAttribute('aSnow', new THREE.InstancedBufferAttribute(attributes.snow, 1));
  geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(attributes.phase, 1));
  geometry.setAttribute('aShade', new THREE.InstancedBufferAttribute(attributes.shade, 1));
  const needles = new THREE.InstancedMesh(geometry, material, SHOOTS);
  // 月光在树的后面，正面的针叶本来就照不到；针叶之间细碎的影子在画面里也看不出来，
  // 所以投影只由里面深色的树芯来投（它就是树落在雪地上的那片影子），针叶自己不投影，每帧少画三十多万个三角形。
  needles.castShadow = false;
  needles.receiveShadow = true;
  needles.frustumCulled = false;
  placeShoots(needles, lights.bulbs, attributes, lights.range);
  group.add(needles);

  // 点击判定用的轮廓：比树冠略大，不可见，但能被射线命中。
  const pickerProfile = profile.map((point) => new THREE.Vector2(point.x * 1.3 + 0.04, point.y));
  const picker = new THREE.Mesh(new THREE.LatheGeometry(pickerProfile, 48), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  picker.visible = false;
  picker.updateMatrixWorld(true);
  group.add(picker);

  const linkPosition = new THREE.Vector3();
  const linkMatrix = new THREE.Matrix4();
  // 树干原来的位置，以及树散开时它的偏移和转动。
  const trunkHome = trunk.position.clone();
  const trunkOffset = new THREE.Vector3();
  const trunkTurn = new THREE.Quaternion();
  let trunkAway = false;
  return {
    group,
    picker,
    // 灯泡的数量或位置变了（比如调整了彩灯密度），让每束针叶重新认领离自己最近的灯泡。
    relink(bulbs, range) {
      for (let i = 0; i < SHOOTS; i++) {
        needles.getMatrixAt(i, linkMatrix);
        linkPosition.setFromMatrixPosition(linkMatrix);
        linkShoot(attributes, i, linkPosition, bulbs, range);
      }
      geometry.attributes.aBulbIndex.needsUpdate = true;
      geometry.attributes.aBulbWeight.needsUpdate = true;
    },
    update(time, sway, scatter) {
      uniforms.uTime.value = time;
      uniforms.uSway.value = sway;
      // 树散开时，树芯在头一小段里缩到看不见（它只是用来挡住视线的，散开以后不需要了），树干跟着飘起来；
      // 合拢时它们再回来。树落在雪地上的影子是树芯投的，所以影子也跟着一起消失和出现。
      const amount = scatter.amount;
      core.visible = amount < 0.4;
      core.scale.setScalar(Math.max(0.001, 1 - amount / 0.4));
      // 树干飘在空中时，它的真实影子也收掉，不然雪地上还拖着一道影子；合拢时再恢复。
      trunk.castShadow = amount < 0.05;
      if (amount > 0) {
        scatter.pose(trunkHome, trunkOffset, trunkTurn);
        trunk.position.copy(trunkHome).add(trunkOffset);
        trunk.quaternion.copy(trunkTurn);
        trunkAway = true;
      } else if (trunkAway) {
        trunk.position.copy(trunkHome);
        trunk.quaternion.identity();
        trunkAway = false;
      }
    },
  };
}
