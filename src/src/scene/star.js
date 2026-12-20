import * as THREE from 'three';
import { glowTexture, rayTexture } from './textures.js';

// 多角星或雪花的截面，挤出后带倒角。
function pointedGeometry(points, outer, inner, depth) {
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = Math.PI / 2 + (i * Math.PI) / points;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.012,
    bevelSegments: 3,
  });
  geometry.center();
  return geometry;
}

const gold = new THREE.MeshStandardMaterial({ color: '#e8b04a', metalness: 1, roughness: 0.3 });

// 每一种树顶装饰都是“本体、一圈柔光、四射的光芒”，接口一致。
// glow 和 rays 是三种颜色的倍数，随整体亮度 level（0 到 1）一起变化。
function topper(meshes, glowScale, rayScale, glow, rays) {
  const group = new THREE.Group();
  group.add(...meshes);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(128, 0.16, 3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  halo.scale.setScalar(glowScale);
  const beams = new THREE.Sprite(new THREE.SpriteMaterial({ map: rayTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  beams.scale.setScalar(rayScale);
  group.add(halo, beams);
  return { group, halo, beams, glowScale, rayScale, glow, rays };
}

function buildStar() {
  const body = new THREE.Mesh(
    pointedGeometry(5, 0.23, 0.1, 0.05),
    new THREE.MeshStandardMaterial({ color: '#ffd98a', emissive: '#ffae2e', emissiveIntensity: 1.0, metalness: 0.5, roughness: 0.32 }),
  );
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 0.16, 10), gold);
  collar.position.y = -0.2;
  const parts = topper([body, collar], 1.4, 2.6, [0.62, 0.42, 0.16], [0.5, 0.34, 0.14]);
  return {
    ...parts,
    update(time, dt, level, flash = 0) {
      body.rotation.y += dt * 0.35;
      const pulse = 0.88 + 0.12 * Math.sin(time * 1.1);
      // flash 是星星刚亮起的那一下闪光：本体更亮，光晕和光芒放大。
      const shine = level * (1 + 0.8 * flash);
      body.material.emissiveIntensity = 1.0 * shine * pulse;
      parts.halo.material.color.setRGB(0.62 * shine, 0.42 * shine, 0.16 * shine);
      parts.beams.material.color.setRGB(0.5 * shine, 0.34 * shine, 0.14 * shine);
      parts.beams.material.rotation = Math.sin(time * 0.15) * 0.2;
      parts.halo.scale.setScalar(0.7 * (0.94 + 0.06 * pulse) * (0.4 + 0.6 * level) * (1 + 1.1 * flash));
      parts.beams.scale.setScalar(1.6 * (0.92 + 0.08 * pulse) * (0.4 + 0.6 * level) * (1 + 0.6 * flash));
    },
  };
}

// 一片很大的冰晶雪花，带淡蓝色的光。
function buildFlake() {
  const body = new THREE.Mesh(
    pointedGeometry(6, 0.34, 0.085, 0.03),
    new THREE.MeshStandardMaterial({ color: '#eaf8ff', emissive: '#9fdcff', emissiveIntensity: 1.5, metalness: 0.55, roughness: 0.22 }),
  );
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.18, 10), gold);
  collar.position.y = -0.3;
  const parts = topper([body, collar], 1.7, 3, [0.78, 0.96, 1.3], [0.62, 0.84, 1.12]);
  return {
    ...parts,
    update(time, dt, level, flash = 0) {
      body.rotation.y += dt * 0.28;
      const pulse = 0.9 + 0.1 * Math.sin(time * 0.9 + 1.5);
      const shine = level * (1 + 0.8 * flash);
      body.material.emissiveIntensity = 1.5 * shine * pulse;
      parts.halo.material.color.setRGB(0.78 * shine, 0.96 * shine, 1.3 * shine);
      parts.beams.material.color.setRGB(0.62 * shine, 0.84 * shine, 1.12 * shine);
      parts.halo.scale.setScalar(1 * (0.95 + 0.05 * pulse) * (0.4 + 0.6 * level) * (1 + 1.1 * flash));
      parts.beams.scale.setScalar(2 * (0.94 + 0.06 * pulse) * (0.4 + 0.6 * level) * (1 + 0.6 * flash));
    },
  };
}

// 一只红丝绒的大蝴蝶结，两条飘带垂在树尖上。
function buildBow() {
  const velvet = new THREE.MeshPhysicalMaterial({ color: '#c8203c', roughness: 0.55, clearcoat: 0.6, clearcoatRoughness: 0.3 });
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 18, 12), gold);
  knot.scale.set(1, 0.9, 0.85);
  const meshes = [knot];
  for (const side of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 14), velvet);
    loop.scale.set(1.3, 0.62, 0.6);
    loop.position.set(side * 0.19, 0.02, 0);
    loop.rotation.z = side * -0.3;
    meshes.push(loop);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.32, 4), velvet);
    tail.position.set(side * 0.09, -0.21, 0.03);
    tail.rotation.set(0.12, Math.PI / 4, side * 0.3);
    tail.scale.z = 0.35;
    meshes.push(tail);
  }
  const parts = topper(meshes, 1.3, 2.2, [1.25, 0.5, 0.5], [0.9, 0.42, 0.4]);
  return {
    ...parts,
    update(time, dt, level, flash = 0) {
      const pulse = 0.92 + 0.08 * Math.sin(time * 1.1);
      const shine = level * (1 + 0.8 * flash);
      parts.halo.material.color.setRGB(1.25 * shine, 0.5 * shine, 0.5 * shine);
      parts.beams.material.color.setRGB(0.9 * shine, 0.42 * shine, 0.4 * shine);
      parts.halo.scale.setScalar(0.8 * (0.95 + 0.05 * pulse) * (0.4 + 0.6 * level) * (1 + 1.1 * flash));
      parts.beams.scale.setScalar(1.5 * (0.95 + 0.05 * pulse) * (0.4 + 0.6 * level) * (1 + 0.6 * flash));
    },
  };
}

// 树顶的装饰。三种各成一组，同一时间只显示一种。level 是 0 到 1 的整体亮度，开场时从 0 亮起。
export function createStar() {
  const kinds = { star: buildStar(), snowflake: buildFlake(), bow: buildBow() };
  const group = new THREE.Group();
  for (const parts of Object.values(kinds)) group.add(parts.group);
  let kind = kinds.star;

  return {
    group,
    setTopper(value) {
      kind = kinds[value] || kinds.star;
      for (const [name, parts] of Object.entries(kinds)) parts.group.visible = parts === kind;
    },
    update(time, dt, level, flash = 0) {
      kind.update(time, dt, level, flash);
    },
  };
}
