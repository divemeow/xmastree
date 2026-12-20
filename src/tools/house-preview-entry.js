import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createSky } from '../src/scene/sky.js';
import { GradePass } from '../src/scene/grade.js';
import { createHouse } from '../src/scene/house.js';

// 只在开发小屋时用的预览页面：把小屋场景画出来，模拟主页面右侧的操作栏，
// 并在 window 上放出 __preview，供 house-preview.mjs 截图和读取绘制次数。成品里不包含这个文件。
// 小屋的镜头能绕着屋子转一整圈：转到哪一侧，那一面墙和靠墙的东西就让开。所以这里除了默认镜头，
// 还有把镜头摆到任意位置（stand）、凑到某个互动点跟前（focus）的办法，以及读出哪几面墙让开了（away）。

function boot() {
  const params = new URLSearchParams(location.search);
  // 像素比。平时是 1；想凑近看细节时在地址里写 dpr=2，像在高分屏上一样画得更细。
  const ratio = Number(params.get('dpr')) || 1;
  globalThis.__previewRatio = ratio;
  const canvas = document.getElementById('scene');
  const rail = document.getElementById('rail');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // 统计整帧的绘制次数和三角形数，而不是最后一个通道的。
  renderer.info.autoReset = false;

  const house = createHouse();
  const scene = house.scene;

  // 环境贴图。默认（env=house）照 main.js 里 buildHouseEnvironment 的做法：一间棕色的屋子、
  // 左边一团炉火似的暖光、后面一块窗子似的冷光，深色外观时强度 0.85，浅色时 1.1。这最接近接入后的样子。
  // env=night 改用树下那套夜空的环境，env=room 用 Three.js 自带的房间环境，env=none 不用环境贴图，都是用来对比的。
  const env = params.get('env') || 'house';
  const pmrem = new THREE.PMREMGenerator(renderer);
  if (env === 'room') {
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.2;
  } else if (env === 'night') {
    const envScene = new THREE.Scene();
    const sky = createSky();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), sky.material));
    const moon = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(5, 5, 5.6) }));
    moon.position.set(-24, 21, -34);
    envScene.add(moon);
    const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.4, 1.4, 0.6) });
    for (let i = 0; i < 10; i++) {
      const blob = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), warm);
      const angle = (i / 10) * Math.PI * 2;
      blob.position.set(Math.sin(angle) * 1.9, 0.9 + (i % 3) * 1.3, Math.cos(angle) * 1.9);
      envScene.add(blob);
    }
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    scene.environmentIntensity = 0.7;
  } else if (env !== 'none') {
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.BoxGeometry(12, 7, 12), new THREE.MeshBasicMaterial({ color: '#4a2e1a', side: THREE.BackSide })));
    const fire = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(6, 2.6, 0.8) }));
    fire.position.set(-4.5, -1.2, 0.5);
    const windowLight = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.2), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.5, 0.9, 1.9), side: THREE.DoubleSide }));
    windowLight.position.set(2, 1.4, -5.9);
    envScene.add(fire, windowLight);
    scene.environment = pmrem.fromScene(envScene, 0.25).texture;
    scene.environmentIntensity = 0.85;
    // 和 main.js 一样，外观换了，环境贴图的强度也跟着换。
    const setAppearance = house.setAppearance;
    house.setAppearance = (mode) => {
      setAppearance(mode);
      scene.environmentIntensity = mode === 'light' ? 1.1 : 0.85;
    };
  }
  pmrem.dispose();

  // 后期：多重采样抗锯齿 → 辉光 → 调色与输出，用的就是 main.js 的那几个通道和参数。
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, house.camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.65, 0.62, 0.62);
  // 和 main.js 一样：提取亮部之前先把无穷大的像素清零，免得整帧被染黑。
  bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace(
    /vec4 texel = texture2D\(\s*tDiffuse,\s*vUv\s*\);/,
    'vec4 texel = texture2D( tDiffuse, vUv );\n\t\t\t\tif ( any( isinf( texel ) ) ) texel = vec4( 0.0 );\n\t\t\t\ttexel = clamp( texel, 0.0, 64.0 );',
  );
  composer.addPass(bloom);
  const grade = new GradePass();
  composer.addPass(grade);
  const applyLook = house.setAppearance;
  house.setAppearance = (mode) => {
    applyLook(mode);
    grade.setAppearance(mode === 'light' ? 'light' : 'dark');
  };

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(ratio);
    composer.setSize(width, height);
    house.frame(width / Math.max(1, height), params.has('keep'));
  }
  window.addEventListener('resize', resize);
  resize();

  let time = 0;
  let previous = performance.now();
  let paused = false;
  let reduced = false;
  const opts = { paused: false, reduced: false, pixelRatio: 1 };
  function render() {
    renderer.info.reset();
    composer.render();
    dirty = false;
  }
  let dirty = true;
  function loop(now) {
    const dt = Math.min(0.05, (now - previous) / 1000);
    previous = now;
    if (!paused) time += dt;
    opts.paused = paused;
    opts.reduced = reduced;
    opts.pixelRatio = ratio;
    house.update(dt, time, opts);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const world = new THREE.Vector3();
  // 从镜头朝某个互动点的判定范围中心发一条视线，看这一点点下去会触发哪个互动点。
  // 判断的办法和 main.js 里的 spotAt 完全一样：视线先碰到哪个判定体，并且它前面没有墙或家具（house.occluders 里那几块）挡着。
  // 所以“前面有东西挡着”只算那些大的不透明的东西，互动点自己的身体不算。
  function probe(id) {
    const pick = house.pickables.find((item) => item.userData.spot === id);
    if (!pick) return null;
    pick.getWorldPosition(world);
    world.project(house.camera);
    pointer.set(world.x, world.y);
    raycaster.setFromCamera(pointer, house.camera);
    const hits = raycaster.intersectObjects(house.pickables, false);
    const blocks = raycaster.intersectObjects(house.occluders, false);
    const covered = (hit) => blocks.filter((block) => block.distance < hit.distance - 0.03).map((block) => block.object.name || block.object.type);
    const first = hits[0];
    const seen = hits.find((hit) => !covered(hit).length);
    return {
      hit: seen ? seen.object.userData.spot : null,
      // 判定范围的中心前面有没有东西挡着（挡着的话，这一点点下去不算点到它）
      blockers: first ? covered(first) : [],
      screen: [Math.round(((world.x + 1) / 2) * canvas.clientWidth), Math.round(((1 - world.y) / 2) * canvas.clientHeight)],
    };
  }

  // 量一下这一帧画了多少次、多少个三角形。frame 是连同投影和后期处理的整帧，scene 只算场景本身（含投影）。
  function measure() {
    renderer.info.reset();
    composer.render();
    const frame = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    renderer.shadowMap.autoUpdate = false;
    renderer.info.reset();
    renderer.render(scene, house.camera);
    const plain = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    renderer.shadowMap.autoUpdate = true;
    renderer.info.reset();
    renderer.render(scene, house.camera);
    const withShadow = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    render();
    return { frame, scene: withShadow, shadows: withShadow.calls - plain.calls, objects: house.stats().objects };
  }

  // 不等真实时间，直接让小屋往前走几秒再画一张。截图前后对比时用，画面是确定的。
  function step(seconds = 0) {
    const frames = Math.round(seconds * 30);
    for (let i = 0; i < frames; i++) {
      time += 1 / 30;
      house.update(1 / 30, time, { paused: false, reduced, pixelRatio: globalThis.__previewRatio || 1 });
    }
    render();
    return house.serialize();
  }

  window.__preview = {
    scene,
    camera: house.camera,
    house,
    renderer,
    ready: true,
    pause(value) {
      paused = value;
    },
    calm(value) {
      reduced = value;
    },
    step,
    measure,
    probe,
    // 把镜头转到指定的方位角、仰角和距离（绕着小屋看着的那一点转）。转过去以后让小屋按新的镜头位置先走一帧：
    // 哪面墙该让开、补光从哪一侧照过来，都是看着镜头的位置决定的。
    look(azimuth, polar, distance) {
      const offset = new THREE.Vector3().setFromSpherical(new THREE.Spherical(distance, polar, azimuth));
      house.camera.position.copy(house.target).add(offset);
      house.camera.lookAt(house.target);
      house.camera.updateMatrixWorld();
      house.update(0, time, { paused, reduced, pixelRatio: globalThis.__previewRatio || 1 });
      render();
    },
    // 把镜头直接摆到一个位置上（看着小屋平时看着的那一点），再让小屋按这个位置走一帧。
    stand(x, y, z, still = paused) {
      house.camera.position.set(x, y, z);
      house.camera.lookAt(house.target);
      house.camera.updateMatrixWorld();
      house.update(0, time, { paused: still, reduced, pixelRatio: globalThis.__previewRatio || 1 });
      render();
    },
    // 把镜头凑到某个互动点跟前：绕着它的判定范围中心，按方位角、仰角和距离摆好，正对着它的中心。
    focus(id, azimuth, polar, distance) {
      const pick = house.pickables.find((item) => item.userData.spot === id);
      if (!pick) return false;
      const center = pick.position;
      const reach = Math.sin(polar) * distance;
      house.camera.position.set(center.x + Math.sin(azimuth) * reach, center.y + Math.cos(polar) * distance, center.z + Math.cos(azimuth) * reach);
      house.camera.lookAt(center.x, center.y, center.z);
      house.camera.updateMatrixWorld();
      house.update(0, time, { paused, reduced, pixelRatio: globalThis.__previewRatio || 1 });
      render();
      return true;
    },
    // 此刻为了让开镜头藏起来的那几面墙的名字（back、front、left、right）。
    away() {
      const names = [];
      scene.traverse((object) => {
        if (/^house-side-/.test(object.name) && !object.visible) names.push(object.name.slice(11));
      });
      return names;
    },
    // 某一面墙那一组此刻的显隐和高度（压下去的过程中高度在 0 和 1 之间）。
    side(name) {
      const group = scene.getObjectByName(`house-side-${name}`);
      return group ? { visible: group.visible, height: group.scale.y } : null;
    },
    render,
    // 把计时定在某一秒上。核对“悬停不改变任何东西”时，要比的两次得走同样长的时间。
    seek(seconds) {
      time = seconds;
    },
    // 把场景里每一样东西此刻的位置、朝向、大小、显隐，还有着色器里的那些数，都记成一段文字。
    // 先后两段文字一模一样，就说明这两次之间画面没有任何差别。
    snapshot() {
      const lines = [];
      scene.updateMatrixWorld(true);
      scene.traverse((object) => {
        lines.push(object.type, object.visible ? 1 : 0, ...object.matrixWorld.elements.map((value) => value.toFixed(5)));
        if (object.geometry && object.geometry.drawRange) lines.push('draw', object.geometry.drawRange.start, object.geometry.drawRange.count);
        const materials = object.material ? (Array.isArray(object.material) ? object.material : [object.material]) : [];
        for (const material of materials) {
          if (material.uniforms) for (const [key, uniform] of Object.entries(material.uniforms)) {
            if (typeof uniform.value === 'number') lines.push(key, uniform.value.toFixed(5));
          }
          for (const key of ['opacity', 'emissiveIntensity']) if (typeof material[key] === 'number') lines.push(key, material[key].toFixed(5));
        }
      });
      return lines.join(',');
    },
  };
}

try {
  boot();
} catch (error) {
  console.error(error);
  document.getElementById('broken').hidden = false;
  document.getElementById('broken').textContent = `小屋场景没能启动：${error && error.message}`;
}
