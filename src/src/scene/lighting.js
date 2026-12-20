import * as THREE from 'three';
import { crownRadius } from './treeProfile.js';

// 每种场景的天光、月光和补光。雪夜是冷蓝的月光，极光偏青绿，暮色是落日留下的暖色。
const MOODS = {
  night: { sky: '#86b0ff', ground: '#aebbe0', skyLevel: 0.15, moon: '#c9dcff', moonLevel: 0.6, fill: '#9fb6e6', fillLevel: 0.24 },
  aurora: { sky: '#7fe0c8', ground: '#9fc4d8', skyLevel: 0.2, moon: '#b9d0ff', moonLevel: 0.45, fill: '#8fd8c8', fillLevel: 0.22 },
  dusk: { sky: '#e6a292', ground: '#70689a', skyLevel: 0.26, moon: '#ffd6b4', moonLevel: 0.5, fill: '#b395c0', fillLevel: 0.22 },
};

// 场景里的真实光源：天光、月光（负责投影）、正面补光，以及树冠外侧的一圈彩色点光源。
// 点光源的颜色每帧跟着彩灯变，让挂饰、礼物和雪地也被灯光照亮。它们放在树冠外面，
// 离针叶足够远，不会把树照成一片黄。
export function createLighting(scene) {
  const sky = new THREE.HemisphereLight('#86b0ff', '#aebbe0', 0.15);

  const moon = new THREE.DirectionalLight('#c9dcff', 0.6);
  moon.position.set(7, 11, -5);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.left = -6;
  moon.shadow.camera.right = 6;
  moon.shadow.camera.top = 7;
  moon.shadow.camera.bottom = -3;
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 36;
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.03;
  moon.shadow.radius = 4;

  const fill = new THREE.DirectionalLight('#9fb6e6', 0.24);
  fill.position.set(-4, 5, 9);

  const points = [];
  for (let i = 0; i < 6; i++) {
    const height = i % 2 === 0 ? 1.2 : 2.6;
    const angle = (i / 6) * Math.PI * 2 + 0.5;
    const radius = crownRadius(height) + 0.5;
    const light = new THREE.PointLight('#ffd27a', 0.9, 4, 2);
    light.position.set(Math.sin(angle) * radius, height, Math.cos(angle) * radius);
    points.push(light);
    scene.add(light);
  }

  scene.add(sky, moon, fill);
  let sceneName = 'night';
  let mode = 'dark';

  function apply() {
    const mood = MOODS[sceneName] || MOODS.night;
    const bright = mode === 'light';
    sky.color.set(mood.sky);
    sky.groundColor.set(mood.ground);
    sky.intensity = mood.skyLevel * (bright ? 2.1 : 1);
    moon.color.set(mood.moon);
    moon.intensity = mood.moonLevel * (bright ? 2.1 : 1);
    fill.color.set(mood.fill);
    fill.intensity = mood.fillLevel * (bright ? 1.4 : 1);
  }

  return {
    // scene 是雪夜、极光或暮色；mode 是宿主给的明暗外观，浅色时整体提亮。
    setScene(scene, appearance = 'dark') {
      sceneName = scene;
      mode = appearance;
      apply();
    },
    // colors 是与点光源数量相同的颜色数组，level 是彩灯整体的明暗。
    update(colors, level) {
      for (let i = 0; i < points.length; i++) {
        points[i].color.copy(colors[i % colors.length]);
        points[i].intensity = 0.55 * level;
      }
    },
  };
}
