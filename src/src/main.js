import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

import { createState } from './state.js';
import { watchAppearance } from './appearance.js';
import { createIntro, INTRO } from './intro.js';
import { createAudio, renderSong } from './audio.js';
import { createUI, getAbout } from './ui.js';
import { BLESSING, GROUND_ITEMS, GROUND_PLACEABLE, DRESSING, MAX_GROUND_ITEMS, MAX_ORNAMENTS, ORNAMENTS, PLAYLIST, PROPS, SCENES, TOPPERS } from './palette.js';
import { createPhotos } from './photos.js';
import { createPhotoPanel } from './photoPanel.js';
import { createGesturePanel } from './gesture/panel.js';
import { christmasCountdown } from './lib/countdown.js';
import { load as loadStored, save as saveStored } from './lib/storage.js';
import { createRandom } from './lib/noise.js';
import { createSky } from './scene/sky.js';
import { createGround, snowHeight, snowPatch, getShadeMaterial } from './scene/ground.js';
import { createSnowfall } from './scene/snowfall.js';
import { createLighting } from './scene/lighting.js';
import { createStringLights } from './scene/stringLights.js';
import { createTree } from './scene/tree.js';
import { createOrnaments } from './scene/ornaments.js';
import { createStar } from './scene/star.js';
import { createGarland } from './scene/garland.js';
import { createGifts } from './scene/gifts.js';
import { createProps } from './scene/props.js';
import { createLanterns } from './scene/lanterns.js';
import { createHouse } from './scene/house.js';
import { createHouseFallback } from './scene/houseFallback.js';
import { canPlaceAt, createGroundItems } from './scene/groundItems.js';
import { GradePass } from './scene/grade.js';
import { glowTexture } from './scene/textures.js';
import { TREE } from './scene/treeProfile.js';
import { createScatter } from './scene/scatter.js';

const LABELS = Object.fromEntries([...ORNAMENTS, ...GROUND_ITEMS]);
const TREE_ITEMS = ORNAMENTS.map(([type]) => type);
const DRESSING_COUNT = Object.fromEntries(DRESSING.map(([name, , count]) => [name, count]));
const DRESSING_SEED = Object.fromEntries(DRESSING.map(([name], index) => [name, index + 1]));
// 每一档在雪地上配好的摆件件数。
const DRESSING_GROUND = Object.fromEntries(DRESSING.map(([name, , , ground]) => [name, ground]));
const PROP_NAMES = PROPS.map(([name]) => name);
// 三档画质：像素比上限，以及持续偏慢时是否自动降低分辨率。
// “流畅”也保留自动降分辨率：否则在像素比为 1 的屏幕上，它反而不如“自动”流畅。
const QUALITY = { auto: { ratio: 2, adapt: true }, high: { ratio: 2, adapt: false }, low: { ratio: 1.25, adapt: true } };
// 三档风力：摆动的幅度，以及雪花被风吹走的速度。
const WIND = { calm: { sway: 0, drift: 0.05 }, breeze: { sway: 1, drift: 0.3 }, gusty: { sway: 2.4, drift: 1.1 } };
const FULL_CIRCLE = Math.PI * 2;
// 操作栏离窗口右边缘的距离。画面往左让开操作栏，树就不会被挡住。
const RAIL_MARGIN = 16;
// 雪地上的摆件能放的离树最远的距离。
const FIELD_RADIUS = 15;
// 小屋里已经找到的彩蛋记在单独的一份存档里，不放进设置那一份。
const HOUSE_KEY = 'xmastree.house.v1';
// 照片自动挂树时落点的高度和方位。前几张偏向正对镜头的一面，看得见。
const PHOTO_HEIGHTS = [2.5, 1.4, 3.3, 2.0, 1.0, 2.9, 1.7, 3.6];
const PHOTO_ANGLES = [0.3, -0.75, 0.95, -0.25, 0.65, -1.15, 1.3, 0];
// 现在在哪个场景：'tree' 是树下，'house' 是小屋。页面每次打开都在树下。
let where = 'tree';
let gesture = null;

// 浏览器画不出三维画面时，说明原因，并收起那些已经不起作用的操作栏和提示。
function showFallback() {
  document.documentElement.classList.add('no-webgl');
  // 入场没有播成，标题要照常显示。
  document.documentElement.removeAttribute('data-intro');
  document.getElementById('fallback').hidden = false;
  document.getElementById('scene').hidden = true;
  // 许可全文在关于页面里，画不出画面时也要能打开它。
  const opener = document.getElementById('btn-about-fallback');
  opener.hidden = false;
  getAbout().addOpener(opener);
}

async function boot() {
  const canvas = document.getElementById('scene');
  const state = createState();
  // 照片要先把上次保存的读出来，挂饰才知道树上有哪些照片。
  const photos = createPhotos();
  await photos.ready();
  const random = createRandom(Date.now() % 100000);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  } catch (error) {
    showFallback();
    return;
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // 统计整帧的绘制次数和三角形数，而不是最后一个通道的。
  renderer.info.autoReset = false;

  // 辉光和环境贴图都要往半浮点缓冲里画。只查询扩展还不够，这里实际建一个缓冲并检查它是否完整，
  // 设备不支持时退回到直接渲染，并且不生成环境贴图，画面仍然完整，控制台也不会报错。
  const gl = renderer.getContext();
  function floatTargetWorks(samples) {
    const probe = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples });
    renderer.setRenderTarget(probe);
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    renderer.setRenderTarget(null);
    probe.dispose();
    return complete;
  }
  const hasFloatExtension = Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  const canBloom = hasFloatExtension && floatTargetWorks(4);
  const canEnvironment = hasFloatExtension && floatTargetWorks(0);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 220);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 2.15, 0);
  Object.assign(controls, {
    enableDamping: true,
    dampingFactor: 0.075,
    enablePan: false,
    rotateSpeed: 0.55,
    zoomSpeed: 0.7,
    minPolarAngle: 0.5,
    maxPolarAngle: 1.5,
    autoRotateSpeed: 0.45,
  });

  const scene = new THREE.Scene();
  const sky = createSky();
  const ground = createGround();
  const snowfall = createSnowfall();
  const lighting = createLighting(scene);
  // 打散与合拢：张开手掌时树散成一片悬浮在空中，握拳时合拢（见 scene/scatter.js）。
  const scatter = createScatter();
  const lights = createStringLights(scatter);
  const tree = createTree(lights, scatter);
  const ornaments = createOrnaments({ photoOf: photos.canvasOf });
  const star = createStar();
  const garland = createGarland();
  const gifts = createGifts();
  const props = createProps();
  const lanterns = createLanterns(random);
  const groundItems = createGroundItems({
    snowHeight,
    pickGeometry: ornaments.kit.pickGeometry,
    pickMaterial: ornaments.kit.pickMaterial,
    ghostMaterial: ornaments.ghostMaterial,
  });
  // 树脚下也垫一圈阴影；再铺一片跟着灯色变的暖光，像彩灯的光落在了树下的雪地上。
  const treeShade = new THREE.Mesh(snowPatch(0, 0, 1.5), getShadeMaterial());
  const treeGlow = new THREE.Mesh(
    snowPatch(0, 0, 2.5, 2.5, 0.02),
    new THREE.MeshBasicMaterial({ map: glowTexture(64, 0.3, 2), color: '#ffd27a', transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  );
  // 小屋是另一个场景，和树下的东西不放在同一个场景里。进屋时才换过去画它。
  // 小屋是独立的一部分。万一它在某台设备上搭建出错，树下的一切照常可用，只是进屋以后是一间空屋子。
  let house;
  try {
    house = createHouse();
  } catch (error) {
    console.error(error);
    house = createHouseFallback();
  }
  // 小木屋门上的点击范围：一个看不见的球，挂在门的中央。在树下点一下门就进屋。
  const doorPick = new THREE.Mesh(new THREE.SphereGeometry(0.62, 8, 6), new THREE.MeshBasicMaterial());
  doorPick.visible = false;
  props.cabinDoor.add(doorPick);
  const overDoor = () => Boolean(state.get('cabin')) && raycaster.intersectObject(doorPick, false).length > 0;
  star.group.position.y = TREE.top + 0.31;
  // 树顶的星和彩带原来的位置与朝向，树散开时从这里飘出去。
  const floatOffset = new THREE.Vector3();
  const floatTurn = new THREE.Quaternion();
  const starHome = { position: star.group.position.clone(), quaternion: star.group.quaternion.clone(), away: false };
  // 让一样东西跟着树散开、合拢。home 记着它原来的位置和朝向。
  // 树顶这些单独的物件散开时飘在空中：真实影子跟着收掉，合拢时再恢复。
  // （树自己的影子是树芯投的，见 tree.js；礼物在 gifts.js 里同样处理。）
  function floatPiece(object, home) {
    if (scatter.amount > 0) {
      scatter.pose(home.position, floatOffset, floatTurn);
      object.position.copy(home.position).add(floatOffset);
      object.quaternion.copy(home.quaternion).multiply(floatTurn);
      home.away = true;
    } else if (home.away) {
      object.position.copy(home.position);
      object.quaternion.copy(home.quaternion);
      home.away = false;
    }
    const lit = scatter.amount < 0.05;
    object.traverse((node) => {
      if (!('restShadow' in node.userData)) node.userData.restShadow = node.castShadow;
      node.castShadow = lit && node.userData.restShadow;
    });
  }
  scene.add(sky.group, ground.group, treeShade, treeGlow, snowfall.group, lights.group, tree.group, garland.group, ornaments.group, star.group, gifts.group, props.group, groundItems.group, lanterns.group);
  scene.fog = new THREE.FogExp2(0x123668, 0.03);

  let grade = null;
  // dirty 为真表示画面和上一帧画出来的不一样了，需要重画。画面暂停时就靠它决定要不要画。
  let dirty = true;

  // 环境贴图：用夜空、月亮和几团暖光搭一个小场景烘焙出来，彩球和铃铛靠它才有反射。
  function buildEnvironment() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), sky.material));
    const moon = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(5, 5, 5.6) }));
    moon.position.set(-24, 21, -34);
    envScene.add(moon);
    const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.4, 1.4, 0.6) });
    for (let i = 0; i < 10; i++) {
      const blob = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), warm);
      const angle = (i / 10) * FULL_CIRCLE;
      blob.position.set(Math.sin(angle) * 1.9, 0.9 + (i % 3) * 1.3, Math.cos(angle) * 1.9);
      envScene.add(blob);
    }
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    pmrem.dispose();
  }

  function buildHouseEnvironment() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const glow = (color) => new THREE.MeshBasicMaterial({ color });
    envScene.add(new THREE.Mesh(new THREE.BoxGeometry(12, 7, 12), new THREE.MeshBasicMaterial({ color: '#4a2e1a', side: THREE.BackSide })));
    const fire = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 8), glow(new THREE.Color().setRGB(6, 2.6, 0.8)));
    fire.position.set(-4.5, -1.2, 0.5);
    const windowLight = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.2), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.5, 0.9, 1.9), side: THREE.DoubleSide }));
    windowLight.position.set(2, 1.4, -5.9);
    envScene.add(fire, windowLight);
    house.scene.environment = pmrem.fromScene(envScene, 0.25).texture;
    pmrem.dispose();
  }

  // 一种夜色（雪夜、极光、暮色）配一种外观（深色或浅色），天空、雾、天光和雪地一起换。
  function applyLook() {
    const mode = appearance.mode;
    sky.setScene(state.get('scene'), mode);
    lighting.setScene(state.get('scene'), mode);
    ground.setScene(state.get('scene'));
    scene.fog.color.copy(sky.fogColor);
    scene.fog.density = mode === 'light' ? 0.016 : 0.03;
    scene.environmentIntensity = mode === 'light' ? 0.95 : 0.7;
    // 小屋窗外的夜色和屋里的明暗跟着一起换。
    house.setNight(state.get('scene'));
    house.setAppearance(mode);
    house.scene.environmentIntensity = mode === 'light' ? 1.1 : 0.85;
    if (grade) grade.setAppearance(mode);
    dirty = true;
  }

  const appearance = { mode: 'dark', reduced: false };
  const pendingTicks = [];
  // 系统关闭了动画效果时，在“显示”设置里留一条说明，并在打开页面时提示一次该去哪里打开。
  let motionNoticed = false;
  // 上面那条通知什么时候收起（0 表示这次打开页面不弹它）。
  let motionToastUntil = 0;
  function noticeMotion(reduced) {
    document.getElementById('notice-motion').hidden = !reduced;
    if (!reduced || motionNoticed) return;
    motionNoticed = true;
    motionToastUntil = performance.now() + 1600 + 2800;
    setTimeout(() => ui.announce('系统关着动画效果，画面很平静。想让它动起来，可以去系统设置里打开动画'), 1600);
  }
  watchAppearance(
    (next) => {
      appearance.mode = next.mode;
      appearance.reduced = next.reduced;
      noticeMotion(next.reduced);
      applyLook();
    },
    (register) => {
      pendingTicks.push(register);
    },
  );
  // 动效被暂停、或系统要求减少动态效果时不播入场，直接是亮好灯的完整画面。
  const skipIntro = Boolean(state.get('motionPaused') || appearance.reduced);
  if (skipIntro) document.documentElement.removeAttribute('data-intro');
  if (canEnvironment) {
    buildEnvironment();
    buildHouseEnvironment();
  }

  // 后期：多重采样抗锯齿 → 辉光 → 色调映射、调色与输出。
  // 高分屏上每个像素已经很细，抗锯齿的采样数可以少一半，显存占用也跟着减半。
  let composer = null;
  let bloom = null;
  let renderPass = null;
  if (canBloom) {
    const samples = Math.min(window.devicePixelRatio || 1, 2) >= 1.5 ? 2 : 4;
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples }));
    renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);
    bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.6, 0.62, 0.62);
    // 辉光在模糊时会扩散：画面里只要有一个亮度大到无穷的像素，整帧都会被染成黑色。
    // 所以在提取亮部之前，先把无穷大的像素清零，并把过亮的像素限制在安全的范围内。
    bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace(
      /vec4 texel = texture2D\(\s*tDiffuse,\s*vUv\s*\);/,
      `vec4 texel = texture2D( tDiffuse, vUv );
			if ( any( isinf( texel ) ) ) texel = vec4( 0.0 );
			texel = clamp( texel, 0.0, 64.0 );`,
    );
    composer.addPass(bloom);
    grade = new GradePass();
    composer.addPass(grade);
  }
  applyLook();

  // ---------- 画面的大小与取景 ----------
  let pixelRatio = 1;
  let resolutionScale = 1;
  let adapt = true;
  let interacted = false;
  // 画面往左让开操作栏的像素数，在目标值之间平滑过渡。
  let viewShift = 0;
  const railEdge = () => state.get('hideUi') ? 0 : (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rail-edge')) || 0);
  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const cap = (QUALITY[state.get('quality')] || QUALITY.auto).ratio;
    pixelRatio = Math.min(window.devicePixelRatio || 1, cap) * resolutionScale;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // 树画在操作栏左边那一片的正中：相当于把镜头往右挪半个操作栏的宽度。
    camera.setViewOffset(width + viewShift * 2, height, viewShift * 2, 0, width, height);
    if (composer) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
    }
    // 小屋里的火星、雪和光点是按像素画大小的，像素比变了要告诉它。
    house.setPixelRatio(pixelRatio);
    // 画面是宽是窄，决定树散开时碎片往哪个方向摊开。
    scatter.setSpread((width - viewShift * 2) / height);
    dirty = true;
  }
  function frameCamera() {
    // 竖屏时把镜头拉远一些，让树、标题和操作栏互不遮挡。
    const aspect = (window.innerWidth - railEdge() - RAIL_MARGIN) / window.innerHeight;
    const pullback = aspect < 1 ? 1 + (1 - aspect) * 0.5 : aspect < 1.5 ? 1 + (1.5 - aspect) * 0.12 : 1;
    const distance = 9.6 * pullback;
    camera.position.set(0.0001, 2.7 + (distance - 9.6) * 0.1, distance);
    controls.minDistance = 5;
    // 散开（镜头退到 1.52 倍）加上入场开头的推近（1.18 倍）最多到 1.79 倍左右；上限留给 2 倍，
    // 不然控制器会把镜头悄悄拉回来，入场结束时镜头就比平时更近了。
    controls.maxDistance = distance * 2;
    controls.update();
    interacted = false;
    dirty = true;
  }

  // ---------- 挂装饰、摆东西与点选 ----------
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const audio = createAudio({ avoid: state.played });
  // 音乐默认是打开的。浏览器通常要等用户在页面上操作过一次才允许出声：页面准备好时先试着播放，
  // 被拦下的话不算关掉，等用户第一次操作时再开始。musicPending 记着“该放但还没放出来”。
  let musicPending = false;
  // 视线碰到的东西里，哪一件是真的能点到的。
  // 树上的挂饰都挂在树冠外面，可是代表树身的那个面比树冠还要宽一些，视线总是先“打到树身”、再打到挂饰。
  // 只要挂饰在树朝着镜头的这一面，它其实就在针叶的前面，应该算点到了它；背着镜头的那一面被树挡着，不算。
  // 雪地上的摆件要真的在树的前面才算。
  function reachable(candidate, hitTree) {
    const item = candidate.object.userData.item;
    if (item.ground) return !hitTree || candidate.distance < hitTree.distance;
    const dx = item.pivot.position.x - camera.position.x;
    const dz = item.pivot.position.z - camera.position.z;
    const toAxis = camera.position.x ** 2 + camera.position.z ** 2;
    return dx * dx + dz * dz < toAxis || !hitTree || candidate.distance < hitTree.distance + 0.35;
  }

  // 这条视线碰到了哪些挂饰和摆件，由近到远排列。
  // 挂饰和摆件的清单会随着挂上、取下而变化，所以每次都回到它们各自的清单里去找。
  // 不能在页面打开时抄一份留着用：抄下来的那份不会跟着变，后来挂上去的东西就都点不到了。
  function hitThings() {
    const found = [...raycaster.intersectObjects(ornaments.pickables, false), ...raycaster.intersectObjects(groundItems.pickables, false)];
    return found.length > 1 ? found.sort((a, b) => a.distance - b.distance) : found;
  }
  const groundSpot = new THREE.Vector3();

  // 树上的照片挂饰单独记到照片那一份存档里，不混进旧版本用的那一份。
  const photoItems = () => ornaments.list.filter((item) => item.type === 'photo' && photos.canvasOf(item.text));
  function persist() {
    photos.setHanging(photoItems().map(({ text, y, angle }) => ({ id: text, y, a: angle })));
    state.decorations = ornaments.serialize().filter((item) => item.type !== 'photo');
    state.ground = groundItems.serialize();
    state.persist();
  }
  // 摆上某一档配好的那套雪地摆件：件数不多，就按角度均匀撒开、距离分三条环带，再加一点抖动，
  // 免得挤成一堆。位置由这一档的种子决定，同一档每次摆出来都一样。
  // 礼物盒朝向随机，小雪人和小圣诞树朝着镜头，跟用户自己摆时一致。
  function dressGround(total, seed) {
    const random = createRandom(seed);
    for (let index = 0; index < total; index++) {
      const kind = GROUND_PLACEABLE[index % GROUND_PLACEABLE.length];
      const angle = (index / total) * Math.PI * 2 + (random() - 0.5) * 0.9;
      const distance = 3 + (index % 3) * 3.7 + random() * 2.2;
      const x = Math.cos(angle) * distance;
      const z = Math.sin(angle) * distance;
      if (!canPlaceAt(x, z)) continue;
      const yaw = kind === 'present' ? random() * Math.PI * 2 : Math.atan2(camera.position.x - x, camera.position.z - z);
      groundItems.add(kind, x, z, yaw, { variant: Math.floor(random() * 1000), silent: true });
    }
  }
  const photoHanging = () => photoItems().map(({ text, y, angle }) => ({ type: 'photo', text, y, a: angle }));

  function hang(type, text, y, angle) {
    if (type === 'wish' && !text) {
      ui.needWish();
      return false;
    }
    // 照片要用它的编号找到缩小后的那一张；找不到时（还没有选过照片，或者照片已经删掉）打开照片面板。
    if (type === 'photo' && !photos.canvasOf(text)) {
      ui.showPanel('photo', true);
      ui.announce('先选一张照片');
      return false;
    }
    if (ornaments.count() >= MAX_ORNAMENTS) {
      ui.announce(`树上已经挂满啦（${MAX_ORNAMENTS} 件），先撤销几件吧`);
      return false;
    }
    const item = ornaments.add(type, text, y, angle);
    ornaments.burst(item.pivot.position);
    lights.pulse();
    audio.chime(type);
    persist();
    ui.announce(type === 'photo' ? `照片挂上去了，树上一共 ${ornaments.count()} 件` : text ? `心愿卡“${text}”挂上去了` : `${LABELS[type]}挂上去了，树上一共 ${ornaments.count()} 件`);
    ui.dismissHint();
    dirty = true;
    return true;
  }

  function hangPhoto(id) {
    if (!photos.canvasOf(id) || ornaments.count() >= MAX_ORNAMENTS) return false;
    const count = photoItems().length;
    const y = PHOTO_HEIGHTS[count % PHOTO_HEIGHTS.length] + Math.floor(count / PHOTO_HEIGHTS.length) * 0.35;
    const item = ornaments.add('photo', id, Math.min(3.9, y), PHOTO_ANGLES[count % PHOTO_ANGLES.length] + (count >= PHOTO_ANGLES.length ? 1.7 : 0));
    ornaments.burst(item.pivot.position);
    lights.pulse();
    audio.chime('wish');
    persist();
    dirty = true;
    return true;
  }
  const hungPhotoIds = () => new Set(photoItems().map((item) => item.text));
  function takeDownPhoto(id) {
    for (const item of ornaments.list.filter((one) => one.type === 'photo' && one.text === id)) ornaments.remove(item);
    persist();
    dirty = true;
  }

  function place(kind, x, z) {
    if (kind === 'lantern') {
      const distance = Math.hypot(x, z);
      const scale = distance > FIELD_RADIUS ? FIELD_RADIUS / distance : 1;
      lanterns.release(x * scale, z * scale);
      audio.chime('lantern');
      ui.announce('放了一盏许愿灯');
      ui.dismissHint();
      dirty = true;
      return;
    }
    if (groundItems.count() >= MAX_GROUND_ITEMS) {
      ui.announce(`雪地上摆满啦（${MAX_GROUND_ITEMS} 件），先撤销几件吧`);
      return;
    }
    // 礼物盒随便朝哪边都行；小雪人和小圣诞树要脸朝着看的人。
    const yaw = kind === 'present' ? random() * Math.PI : Math.atan2(camera.position.x - x, camera.position.z - z);
    groundItems.add(kind, x, z, yaw, { variant: groundItems.count() });
    audio.chime(kind);
    persist();
    ui.announce(`${LABELS[kind]}摆好了，雪地上一共 ${groundItems.count()} 件`);
    ui.dismissHint();
    dirty = true;
  }

  function cast(clientX, clientY) {
    pointer.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
  }

  // 这条视线落在雪地上的位置。点到天上时，取视线方向上不远处的雪面。
  function spotOnSnow(out) {
    const hit = raycaster.intersectObject(ground.picker, false)[0];
    if (hit) return out.set(hit.point.x, 0, hit.point.z);
    const ray = raycaster.ray;
    if (ray.direction.y < -0.02) {
      const along = -ray.origin.y / ray.direction.y;
      out.copy(ray.origin).addScaledVector(ray.direction, along);
    } else out.copy(ray.origin).addScaledVector(ray.direction, 9);
    out.y = 0;
    const distance = Math.hypot(out.x, out.z);
    if (distance > FIELD_RADIUS) out.multiplyScalar(FIELD_RADIUS / distance);
    return out;
  }

  function tap(clientX, clientY) {
    cast(clientX, clientY);
    // 在小屋里，点的是屋里的东西。
    if (where === 'house') return useSpot(spotAt());
    // 在树下点到了小木屋的门：进屋。
    if (overDoor()) {
      go('house');
      return;
    }
    // 树散开的时候没有树身可点。
    const hitTree = scatter.amount > 0.01 ? null : raycaster.intersectObject(tree.picker, false)[0];
    // 射线会穿过树身命中背面的挂饰，那些是不该响应的；所以挂饰只有比树更靠前才算点到。
    const hit = hitThings().find((candidate) => reachable(candidate, hitTree));
    if (hit) {
      const item = hit.object.userData.item;
      // 点到的是树上的照片：放大看看，大图里可以把它取下来。
      if (!item.ground && item.type === 'photo' && photos.dataOf(item.text)) {
        ornaments.push(item);
        shownPhoto = item;
        ui.openPhoto(item.text, photos.dataOf(item.text));
        dirty = true;
        return;
      }
      if (item.ground) groundItems.bop(item);
      else ornaments.push(item);
      audio.chime(item.type);
      dirty = true;
      return;
    }
    const kind = state.get('ornament');
    if (TREE_ITEMS.includes(kind)) {
      if (!hitTree) {
        // 选的是挂饰却点了雪地：提醒一下该选哪一栏。
        if (raycaster.intersectObject(ground.picker, false)[0]) ui.nudge('这一件要挂在树上。想摆在雪地上，选右边“放雪地”里的');
        return;
      }
      const { x, y, z } = hitTree.point;
      hang(kind, kind === 'photo' ? photoPanel.current : ui.wishText, THREE.MathUtils.clamp(y, 0.8, 3.95), Math.atan2(x, z));
      return;
    }
    const spot = spotOnSnow(groundSpot);
    if (kind !== 'lantern' && !canPlaceAt(spot.x, spot.z)) {
      ui.nudge('这里放不下，稍微离树远一点、也别太靠边');
      return;
    }
    place(kind, spot.x, spot.z);
  }

  // 点按判定：按下和抬起的位置几乎不变才算点击。双指缩放时后按下的手指几乎不动，
  // 右键也不该挂东西，所以出现第二个触点或非左键时，这次按下就不算点按。
  let press = null;
  let pointers = 0;
  canvas.addEventListener('pointerdown', (event) => {
    pointers += 1;
    if (press) press.cancelled = true;
    else press = { x: event.clientX, y: event.clientY, id: event.pointerId, time: performance.now(), cancelled: event.button !== 0 };
    ornaments.hideGhost();
    groundItems.hideGhost();
    interacted = true;
    lastInteract = performance.now();
    dirty = true;
  });
  canvas.addEventListener('pointerup', (event) => {
    pointers = Math.max(0, pointers - 1);
    if (!press || press.id !== event.pointerId) return;
    const current = press;
    press = null;
    const moved = Math.hypot(event.clientX - current.x, event.clientY - current.y);
    const quick = performance.now() - current.time < 700;
    if (!current.cancelled && moved < 8 && quick) tap(event.clientX, event.clientY);
  });
  const cancelPress = () => {
    pointers = Math.max(0, pointers - 1);
    press = null;
  };
  canvas.addEventListener('pointercancel', cancelPress);

  // 悬停时在落点显示一个半透明的预览：挂饰预览在树身上，摆件预览在雪地上。
  let hoverPending = false;
  let hoverEvent = null;
  function updateHover() {
    hoverPending = false;
    if (!hoverEvent) return;
    hoverAt(hoverEvent.clientX, hoverEvent.clientY);
  }
  // 鼠标落到某个位置时，看看它下面是什么。
  function hoverAt(clientX, clientY) {
    if (where === 'house') return hoverHouse(clientX, clientY);
    cast(clientX, clientY);
    const kind = state.get('ornament');
    const hitTree = TREE_ITEMS.includes(kind) && scatter.amount <= 0.01 ? raycaster.intersectObject(tree.picker, false)[0] : null;
    const hitGround = TREE_ITEMS.includes(kind) ? null : raycaster.intersectObject(ground.picker, false)[0];
    const overTree = Boolean(hitTree) && hitTree.point.y > 0.7 && hitTree.point.y < 4.05;
    const overGround = kind === 'lantern' ? Boolean(hitGround) || raycaster.ray.direction.y > -0.02 : Boolean(hitGround) && canPlaceAt(hitGround.point.x, hitGround.point.z);
    const overThing = hitThings().some((candidate) => reachable(candidate, hitTree));
    // 停在小木屋的门上时光标也变成手的形状。
    const over = overTree || overGround || overThing || overDoor();
    const was = canvas.classList.contains('is-hover');
    canvas.classList.toggle('is-hover', over);
    if (was !== over) dirty = true;
    if (overTree) {
      groundItems.hideGhost();
      // 照片的预览要用当前选中的那张（和真正挂上去时用的一样），不是心愿卡上写的字。
      ornaments.rebuildGhost(kind, kind === 'photo' ? photoPanel.current : ui.wishText);
      ornaments.moveGhost(THREE.MathUtils.clamp(hitTree.point.y, 0.8, 3.95), Math.atan2(hitTree.point.x, hitTree.point.z));
      dirty = true;
      return;
    }
    ornaments.hideGhost();
    if (overGround && kind !== 'lantern') {
      groundItems.showGhost(kind, hitGround.point.x, hitGround.point.z, Math.atan2(camera.position.x - hitGround.point.x, camera.position.z - hitGround.point.z));
      dirty = true;
      return;
    }
    groundItems.hideGhost();
  }
  // 小屋里的悬停：停在能互动的东西上时，由小屋让它亮起来，光标变成手的形状。
  let hoverSpot = null;
  function hoverHouse(clientX, clientY) {
    const id = spotAt(clientX, clientY);
    if (id === hoverSpot) return;
    hoverSpot = id;
    house.hover(id);
    canvas.classList.toggle('is-hover', Boolean(id));
    dirty = true;
  }
  // 这条视线落在哪个互动点上，没有落在任何互动点上时返回 null。
  // 视线落在小屋的哪个互动点上。视线先被墙或家具挡住的不算，哪怕它的点击范围伸到了家具后面；
  // 藏在东西后面的小精灵，要点它露出来的那一部分。
  function spotAt(clientX, clientY) {
    if (clientX !== undefined) cast(clientX, clientY);
    const hits = raycaster.intersectObjects(house.pickables, false);
    if (!hits.length) return null;
    const blocks = raycaster.intersectObjects(house.occluders, false);
    const seen = hits.find((hit) => !blocks.some((block) => block.distance < hit.distance - 0.03));
    return seen ? seen.object.userData.spot : null;
  }
  // 触发小屋里的一个互动点。
  function useSpot(id) {
    if (!id || switching) return null;
    if (id === 'door') {
      // 门先开一条缝，再把人带回树下。画面不动的时候直接回去。
      house.trigger('door');
      if (appearance.reduced || state.get('motionPaused')) go('tree');
      else {
        switching = true;
        setTimeout(() => {
          switching = false;
          go('tree');
        }, 420);
      }
      return null;
    }
    // 唱机换歌；点灯牌时，像做 OK 手势一样把那句祝福亮出来。
    if (id === 'record') actions.nextSong();
    if (id === 'sign') ui.bless(BLESSING);
    const result = house.trigger(id);
    if (!result) return null;
    // 座钟顺便报一下离圣诞节还有几天。
    const message = id === 'clock' ? `座钟敲响了。${christmasCountdown()}` : result.message;
    ui.announce(message);
    audio.effect(result.sound);
    // 相框里是上传过的照片，点它就放大看。
    const frame = /^photo(\d)$/.exec(id);
    if (frame) {
      const photo = housePhotos[Number(frame[1]) - 1];
      if (photo) {
        shownPhoto = null;
        ui.openPhoto(photo.id, photos.dataOf(photo.id));
      }
    }
    if (result.found) saveHouseProgress();
    dirty = true;
    // 把实际显示给用户的那句说明一起返回，座钟的说明里有补充的内容。
    return { ...result, message };
  }
  // 大图里显示的是树上的哪一件挂饰。从大图里取下时，只取下被点的这一件（同一张照片可能挂了几处）。
  let shownPhoto = null;
  // 已经找到的彩蛋记在本机，下次打开还在。
  let houseFound = Array.isArray(loadStored(HOUSE_KEY)) ? loadStored(HOUSE_KEY) : [];
  let housePhotos = [];
  function saveHouseProgress() {
    houseFound = house.serialize();
    saveStored(houseFound, HOUSE_KEY);
    updateHunt();
  }
  function updateHunt() {
    const found = house.serialize();
    ui.setHunt(found.length, house.spots.length);
  }
  function hint() {
    const found = house.serialize();
    const missing = house.spots.filter((spot) => spot.id !== 'door' && !found.includes(spot.id) && !/^photo/.test(spot.id));
    if (!missing.length) return ui.announce('都找到啦，这间屋子里没有你还没碰过的东西了');
    const spot = missing[Math.floor(Math.random() * missing.length)];
    ui.announce(`提示：${spot.hint}`);
  }

  canvas.addEventListener('pointermove', (event) => {
    if (event.buttons !== 0) {
      interacted = true;
      ui.dismissHint();
      lastInteract = performance.now();
    }
    if (event.pointerType !== 'mouse') return;
    if (event.buttons !== 0) {
      hoverEvent = null;
      ornaments.hideGhost();
      groundItems.hideGhost();
      canvas.classList.remove('is-hover');
      return;
    }
    hoverEvent = event;
    if (!hoverPending) {
      hoverPending = true;
      requestAnimationFrame(updateHover);
    }
  });
  canvas.addEventListener('pointerleave', () => {
    hoverEvent = null;
    // 小屋里的悬停状态也一并放下：不然移回画面时还落在同一个互动点上，光标会一直保持普通的样子。
    hoverSpot = null;
    ornaments.hideGhost();
    groundItems.hideGhost();
    canvas.classList.remove('is-hover');
    dirty = true;
  });
  canvas.addEventListener('wheel', () => {
    lastInteract = performance.now();
  }, { passive: true });
  // 按住 Ctrl 或 Command 滚动是浏览器自己的页面缩放，不拿来缩放镜头。
  // 触控板的双指捏合也会带来带 ctrlKey 的滚轮事件，但那时并没有真的按着按键，所以要看的是按键有没有按下。
  let zoomKeyHeld = false;
  const trackZoomKey = (event) => {
    if (event.key === 'Control' || event.key === 'Meta') zoomKeyHeld = event.type === 'keydown';
  };
  window.addEventListener('keydown', trackZoomKey, true);
  window.addEventListener('keyup', trackZoomKey, true);
  window.addEventListener('blur', () => {
    zoomKeyHeld = false;
  });
  canvas.addEventListener('wheel', (event) => {
    if (zoomKeyHeld) event.stopImmediatePropagation();
  }, { capture: true, passive: true });

  // 键盘：方向键转动视角，加减号缩放，回车或空格把东西放在画面正中。
  const orbitOffset = new THREE.Vector3();
  const orbitSpherical = new THREE.Spherical();
  function orbitBy(deltaTheta, deltaPhi, zoom = 1) {
    orbitOffset.copy(camera.position).sub(controls.target);
    orbitSpherical.setFromVector3(orbitOffset);
    orbitSpherical.theta += deltaTheta;
    orbitSpherical.phi = THREE.MathUtils.clamp(orbitSpherical.phi + deltaPhi, controls.minPolarAngle, controls.maxPolarAngle);
    orbitSpherical.radius = THREE.MathUtils.clamp(orbitSpherical.radius * zoom, controls.minDistance, controls.maxDistance);
    orbitOffset.setFromSpherical(orbitSpherical);
    camera.position.copy(controls.target).add(orbitOffset);
    controls.update();
    // 立即更新镜头矩阵，这样紧接着的点击或回车命中的就是转动之后的位置。
    camera.updateMatrixWorld();
  }
  canvas.addEventListener('keydown', (event) => {
    // 按着 Ctrl、Command 或 Alt 的按键组合是留给浏览器和系统的（比如 Ctrl 加加减号缩放页面），不拿来操作镜头。
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const step = { ArrowLeft: [-0.16, 0], ArrowRight: [0.16, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[event.key];
    lastInteract = performance.now();
    if (step) {
      event.preventDefault();
      orbitBy(step[0], step[1]);
      interacted = true;
      ui.dismissHint();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const free = window.innerWidth - railEdge() - RAIL_MARGIN;
      tap(free / 2, window.innerHeight / 2);
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      orbitBy(0, 0, 0.86);
    } else if (event.key === '-') {
      event.preventDefault();
      orbitBy(0, 0, 1.16);
    }
  });
  let lastChange = 0;
  controls.addEventListener('change', () => {
    dirty = true;
    lastChange = performance.now();
  });

  // ---------- 动作 ----------
  const songName = (id) => (PLAYLIST.find((song) => song.id === id) || {}).name || '';
  const actions = {
    toggleMusic() {
      // 手动关掉以后，这次打开页面期间不再自己开始播放。
      audio.toggle().then(
        () => {
          if (!audio.playing) musicPending = false;
        },
        () => ui.announce('这台设备暂时放不出声音'),
      );
    },
    nextSong() {
      // 换一首之后接着随机往下放。本来就在随机播放、或者音乐还没开时，由这里直接换；
      // 从单曲循环切过来时，上面那句设置会触发切换，这里不再换一次——换两次会白扔一首。
      const wasAuto = state.get('song') === 'auto';
      state.set('song', 'auto');
      if (!audio.playing || wasAuto) audio.next().catch(() => ui.announce('这台设备暂时放不出声音'));
    },
    async save() {
      // 入场还没结束时先让它收尾，截图里就是平时的亮度、取景和亮好灯的样子。
      const entering = intro.playing || lightTime < INTRO.end;
      intro.finish();
      lightTime = Math.max(lightTime, INTRO.end);
      applyIntro(null);
      // 彩灯的亮度是主循环每帧更新的，等一帧它才跟得上。
      if (entering) await new Promise(requestAnimationFrame);
      render();
      canvas.toBlob((blob) => {
        if (!blob) {
          ui.announce('图片没存上，再试一次吧');
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        const now = new Date();
        const stamp = `${now.getMonth() + 1}月${now.getDate()}日 ${String(now.getHours()).padStart(2, '0')}时${String(now.getMinutes()).padStart(2, '0')}分`;
        link.href = url;
        link.download = `圣诞树 ${stamp}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        ui.announce('图片存好了');
      }, 'image/png');
    },
    undo() {
      // 取下最后放上去的那一件：树上的和雪地上的一起比先后。
      const lastOf = (list) => list.reduce((latest, item) => (!latest || item.born > latest.born ? item : latest), null);
      const onTree = lastOf(ornaments.list);
      const onSnow = lastOf(groundItems.list);
      const last = onTree && (!onSnow || onTree.born > onSnow.born) ? onTree : onSnow;
      if (!last) {
        ui.announce('树上和雪地上都没有东西了');
        return;
      }
      if (last.ground) {
        groundItems.remove(last);
        ui.announce(`收起了${LABELS[last.kind]}，雪地上还有 ${groundItems.count()} 件`);
      } else {
        ornaments.remove(last);
        ui.announce(last.type === 'photo' ? `取下了一张照片，树上还有 ${ornaments.count()} 件` : last.text ? `取下了心愿卡“${last.text}”，树上还有 ${ornaments.count()} 件` : `取下了${LABELS[last.type]}，树上还有 ${ornaments.count()} 件`);
      }
      persist();
      dirty = true;
    },
    reset() {
      const dressing = state.get('dressing');
      ornaments.load(null, DRESSING_COUNT[dressing] || 84, DRESSING_SEED[dressing] || 1);
      groundItems.load([]);
      dressGround(DRESSING_GROUND[dressing] || 18, DRESSING_SEED[dressing] || 1);
      persist();
      ui.announce('恢复成默认的样子了');
      dirty = true;
    },
    go,
    hint,
    // 彩蛋重新找一遍：屋里的进度和本机存档一起清零。
    resetHunt() {
      houseFound = [];
      saveStored(houseFound, HOUSE_KEY);
      house.reset();
      updateHunt();
      dirty = true;
      ui.announce('彩蛋都藏回去了，重新找吧');
    },
    present: enterPresentation,
  };
  // 画面暂停、不渲染的时候，也定时看一眼宿主有没有改掉明暗或动效设置。
  setInterval(() => {
    for (const tick of pendingTicks) tick();
  }, 1000);
  const ui = createUI({ state, actions });
  // ---------- 照片面板 ----------
  const photoPanel = createPhotoPanel({
    photos,
    state,
    ui,
    hooks: {
      hang: hangPhoto,
      hungIds: hungPhotoIds,
      takeDown: takeDownPhoto,
      takeDownAll() {
        const items = [...photoItems()];
        for (const item of items) ornaments.remove(item);
        persist();
        dirty = true;
        return items.length;
      },
    },
  });
  photoPanel.current = photos.list().at(-1)?.id || '';
  photoPanel.render();
  ui.onPhotoRemoved = (id) => {
    if (shownPhoto) {
      const item = shownPhoto;
      shownPhoto = null;
      if (ornaments.list.includes(item)) ornaments.remove(item);
      persist();
      dirty = true;
      // 照片面板里缩略图上的"已挂"标记跟着刷新，不然显示的还是取下之前的样子。
      photoPanel.render();
      return;
    }
    takeDownPhoto(id);
    photoPanel.render();
  };

  // ---------- 摄像头手势 ----------
  // 一共三种手势：握拳保持一秒进入展示；张开手掌让树散开，再握拳让它合拢；OK 显示一句祝福。
  // 识别在后台静默进行：画面上不显示摄像头拍到的画面，也不显示任何光标或图标。
  gesture = createGesturePanel({
    state,
    ui,
    hooks: {
      // 手势稳定下来了：张开手掌让树散开，握拳让它合拢。只在树下生效：
      // 小屋里树不画，散开状态记下来也看不到反馈，回树下时会整个跳变过去。
      stable(gesture) {
        if (where !== 'tree') return;
        if (gesture === 'open') scatter.set(true);
        else if (gesture === 'fist') scatter.set(false);
      },
      command: runGesture,
      edge: edgeHint,
    },
  });
  // 手贴着摄像头画面的边时，只看得到一部分手，认不准手势。手势面板开着时，面板里会提醒；
  // 面板收起来时看不到，所以这里每过几秒钟用一条通知提醒一次。
  const EDGE_NOTES = {
    bottom: '看到手了。把手再抬高一点，让手腕也进入摄像头的画面',
    top: '看到手了。把手放低一点，让手腕也进入摄像头的画面',
    left: '看到手了。手往画面中间挪一挪，让整只手都在摄像头的画面里',
    right: '看到手了。手往画面中间挪一挪，让整只手都在摄像头的画面里',
  };
  let edgeNoteAt = -Infinity;
  function edgeHint(side) {
    const now = performance.now();
    // 平时把手放在键盘附近时，手也会偶尔出现在摄像头画面的下沿。所以这条通知不勤发：第一次马上提醒，之后半分钟最多一次。
    if (now - edgeNoteAt < 30000) return;
    edgeNoteAt = now;
    ui.announce(EDGE_NOTES[side] || EDGE_NOTES.bottom);
  }
  function runGesture(name) {
    if (name === 'present') {
      enterPresentation();
      return;
    }
    // OK：浮现一句祝福，星光从树顶撒下来。
    ui.bless(BLESSING);
    for (let i = 0; i < 3; i++) setTimeout(() => ornaments.burst(star.group.position), i * 120);
    audio.chime('wish');
    dirty = true;
  }

  // 展示模式：界面全部收起，只留下画面；能进入全屏时顺便用上整个屏幕。
  // 按 Esc 或 H 键、点右上角的按钮，都可以退出。
  let presented = false;
  function enterPresentation() {
    presented = true;
    state.set('hideUi', true);
    // 浏览器只允许在用户刚点过页面时进入全屏。刚点过（比如点的是手势面板里的按钮）就顺便进入全屏；
    // 用手势进入时通常已经过了可以请求的时间，那就不去请求，只是界面收起、画面占满整个浏览器窗口。
    if (navigator.userActivation?.isActive) state.set('fullscreen', true);
  }
  function leavePresentation() {
    if (!presented) return;
    presented = false;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    // 进展示时全屏请求被拒过的话，"全屏"这项设置还停在"开"上，现在把它改回去，设置面板里才是真的。
    else if (state.get('fullscreen')) state.set('fullscreen', false);
  }

  // 显卡临时收回画面（比如驱动重置、电脑睡醒）时，Three.js 会自己等它恢复并接着画；这里只是让用户知道发生了什么。
  canvas.addEventListener('webglcontextlost', () => ui.announce('画面暂时中断了，正在等它恢复'));
  canvas.addEventListener('webglcontextrestored', () => ui.announce('画面回来了'));
  // 页面刚准备好、音乐自己开始播放时不弹通知，标题下出现曲名就够了。
  let quietStart = false;
  audio.onSong((id) => {
    // 音乐是不是正在播放，以音频这一边为准：按钮、曲名和存档都跟着这一次通知更新。
    if (id) {
      musicPending = false;
      // 记下听到的是哪一首，下次打开时第一首避开它。
      state.played = id;
      state.persist();
    }
    state.set('music', Boolean(id));
    ui.setPlaying(id);
    if (!quietStart) ui.announce(id ? `正在播放：${songName(id)}` : '音乐停了');
  });
  function startMusic() {
    // 页面是在后台标签页里打开的：等看到页面时再开始。
    if (document.hidden) {
      document.addEventListener('visibilitychange', startMusic, { once: true });
      return;
    }
    quietStart = true;
    audio.tryStart().then((result) => {
      quietStart = false;
      if (result === 'playing') return;
      musicPending = result === 'blocked';
      if (!musicPending) {
        ui.announce('这台设备暂时放不出声音');
        return;
      }
      // “去系统设置里打开动画”的通知还在时，这条等它收起再出现，免得被它顶掉。期间用户已经点过、音乐已经放起来的话就不用再提示。
      const wait = Math.max(0, motionToastUntil - performance.now());
      const suggest = () => {
        if (musicPending) ui.announce('点一下页面，音乐就开始');
      };
      if (wait) setTimeout(suggest, wait);
      else suggest();
    });
  }
  // 用户第一次在页面上操作时开始播放。点的如果是音乐按钮，就交给按钮自己处理：
  // 那时按钮上显示的是“关”，点下去应该是打开，而不是先放出来又关掉。
  function unlockMusic(event) {
    if (!musicPending || event.target.closest?.('#btn-music')) return;
    audio.play();
  }
  window.addEventListener('pointerdown', unlockMusic, true);
  window.addEventListener('keydown', unlockMusic, true);
  window.addEventListener('resize', () => {
    resize();
    if (where === 'house') frameHouse(true);
    else if (!interacted) frameCamera();
  });

  // ---------- 设置 → 场景 ----------
  function applyDensity() {
    lights.setDensity(state.get('density'));
    tree.relink(lights.bulbs, lights.range);
  }
  function applyQuality() {
    const level = QUALITY[state.get('quality')] || QUALITY.auto;
    adapt = level.adapt;
    resolutionScale = 1;
    resize();
  }
  lights.setTheme(state.get('theme'), true);
  lights.setMode(state.get('mode'));
  lights.setGlow(state.get('glow') / 100);
  applyDensity();
  snowfall.setAmount(state.get('snow') / 100);
  snowfall.setWind((WIND[state.get('wind')] || WIND.breeze).drift);
  ornaments.load(state.decorations, DRESSING_COUNT[state.get('dressing')] || 84, DRESSING_SEED[state.get('dressing')] || 1, photos.hanging().map(({ id, y, a }) => ({ type: 'photo', text: id, y, a })));
  groundItems.load(state.ground);
  star.setTopper(state.get('topper'));
  garland.set(state.get('garland'));
  gifts.setCount(state.get('gifts'));
  audio.setVolume(state.get('volume') / 100);
  audio.setEffects(state.get('sfx'));
  audio.setAmbience(state.get('ambience'));
  audio.setSong(state.get('song'));
  for (const name of PROP_NAMES) props.set(name, state.get(name));
  applyQuality();
  resize();
  frameCamera();
  // 存档里雪地上一件摆件也没有（第一次打开，或者从旧版本升上来还没摆过）：摆上这一档配好的那套。
  // 位置由种子决定，两次打开摆出来也一样；下一次有任何变动时会随存档一起记下来。
  if (!state.ground.length) dressGround(DRESSING_GROUND[state.get('dressing')] || 18, DRESSING_SEED[state.get('dressing')] || 1);

  // ---------- 树下与小屋之间切换 ----------
  let switching = false;
  // 树下镜头的位置和转动范围。进屋之前记下来，出屋时还原。
  const treeView = { position: new THREE.Vector3(), target: new THREE.Vector3(), fov: 38, min: 5, max: 14.4, polar: [0.5, 1.5], azimuth: [-Infinity, Infinity] };
  // 小屋自己算好了镜头该在哪里、能转到哪里，把它们用到页面用的这一台镜头上。
  function frameHouse(keepOrbit = false) {
    // 镜头的转动记在页面用的这一台镜头上，小屋自己那台不知道用户转过多少，所以先把现在的位置告诉它。
    if (keepOrbit) house.camera.position.copy(camera.position);
    house.frame(Math.max(0.4, (window.innerWidth - railEdge() - RAIL_MARGIN) / window.innerHeight), keepOrbit);
    // 把上一次拖动留下的惯性走完，镜头才不会在进屋后又自己滑一段。
    for (let i = 0; i < 4; i++) controls.update();
    camera.fov = house.camera.fov;
    camera.updateProjectionMatrix();
    controls.minDistance = house.limits.minDistance;
    controls.maxDistance = house.limits.maxDistance;
    controls.minPolarAngle = house.limits.minPolarAngle;
    controls.maxPolarAngle = house.limits.maxPolarAngle;
    controls.minAzimuthAngle = house.limits.minAzimuthAngle;
    controls.maxAzimuthAngle = house.limits.maxAzimuthAngle;
    controls.target.copy(house.target);
    camera.position.copy(house.camera.position);
    camera.lookAt(house.target);
    controls.update();
  }
  // 去树下或者去小屋。切换时先用一层遮罩把画面盖住，换好以后再掀开；系统要求减少动效、或者动效被暂停时直接换。
  async function go(next) {
    if (next === where || switching) return;
    switching = true;
    ui.closePanels();
    // 换场景时把悬停状态放下：鼠标没动的话，光标不该把上一个场景里的样子带进新场景。
    hoverSpot = null;
    canvas.classList.remove('is-hover');
    const veil = document.getElementById('veil');
    const animated = !appearance.reduced && !state.get('motionPaused');
    if (animated) {
      veil.classList.add('is-on');
      await new Promise((resolve) => setTimeout(resolve, 520));
    }
    where = next;
    if (next === 'house') {
      treeView.position.copy(camera.position);
      treeView.target.copy(controls.target);
      treeView.fov = camera.fov;
      treeView.min = controls.minDistance;
      treeView.max = controls.maxDistance;
      treeView.polar = [controls.minPolarAngle, controls.maxPolarAngle];
      treeView.azimuth = [controls.minAzimuthAngle, controls.maxAzimuthAngle];
      // 墙上的相框放上传过的照片，灯牌显示那句固定的祝福。
      housePhotos = photos.list().slice(0, 3);
      house.setPhotos(housePhotos.map(({ id, canvas }) => ({ id, image: canvas })));
      house.setText(BLESSING);
      house.load(houseFound);
      frameHouse();
    } else {
      for (let i = 0; i < 4; i++) controls.update();
      camera.fov = treeView.fov;
      camera.updateProjectionMatrix();
      controls.minDistance = treeView.min;
      controls.maxDistance = treeView.max;
      controls.minPolarAngle = treeView.polar[0];
      controls.maxPolarAngle = treeView.polar[1];
      controls.minAzimuthAngle = treeView.azimuth[0];
      controls.maxAzimuthAngle = treeView.azimuth[1];
      controls.target.copy(treeView.target);
      camera.position.copy(treeView.position);
      controls.update();
    }
    // 从这一帧起画新的场景：后期处理的第一个通道负责画三维场景，把它指向小屋或者树下。
    if (renderPass) renderPass.scene = activeScene();
    ui.setPlace(next);
    describeScene();
    updateHunt();
    dirty = true;
    // 先把新的场景画出来，掀开遮罩时看到的已经是它了。
    render();
    if (animated) await new Promise((resolve) => setTimeout(resolve, 80));
    veil.classList.remove('is-on');
    switching = false;
  }

  // 画面的无障碍描述要跟着夜色和树顶装饰一起变，读屏软件听到的才和画面一致。
  const SCENE_NAMES = Object.fromEntries(SCENES);
  const TOPPER_NAMES = Object.fromEntries(TOPPERS);
  function describeScene() {
    if (where === 'house') {
      canvas.setAttribute('aria-label', '一间圣诞小屋的里面。屋里的壁炉、袜子、蜡烛、猫、树下的礼物、窗户和许多别的东西都可以点。拖动或按方向键可以转动视角。');
      return;
    }
    canvas.setAttribute('aria-label', `${SCENE_NAMES[state.get('scene')] || '雪夜'}里的一棵圣诞树，缠着彩灯，挂着装饰，树顶是${TOPPER_NAMES[state.get('topper')] || '星星'}。拖动或按方向键可以转动视角，滚轮、双指或加减号可以缩放。选中画面后按回车或空格，选好的东西会落在画面正中。`);
  }
  describeScene();
  state.subscribe((key, value) => {
    dirty = true;
    if (key === 'theme') lights.setTheme(value);
    else if (key === 'mode') lights.setMode(value);
    else if (key === 'density') applyDensity();
    else if (key === 'snow') snowfall.setAmount(value / 100);
    else if (key === 'wind') snowfall.setWind((WIND[value] || WIND.breeze).drift);
    else if (key === 'glow') lights.setGlow(value / 100);
    else if (key === 'scene') {
      applyLook();
      describeScene();
    } else if (key === 'hideUi' && !value) {
      leavePresentation();
    } else if (key === 'topper') {
      star.setTopper(value);
      describeScene();
    } else if (key === 'garland') garland.set(value);
    else if (key === 'gifts') gifts.setCount(value);
    else if (key === 'volume') audio.setVolume(value / 100);
    else if (key === 'sfx') audio.setEffects(value);
    else if (key === 'ambience') audio.setAmbience(value);
    else if (key === 'song') audio.setSong(value).catch(() => ui.announce('这台设备暂时放不出声音'));
    else if (key === 'quality') applyQuality();
    else if (PROP_NAMES.includes(key)) props.set(key, value);
    // 换一档装饰密度：用对应件数的一套新装饰替下树上现有的全部装饰（照片保留），
    // 雪地上的摆件也换成这一档配好的那套。
    else if (key === 'dressing') {
      ornaments.load(null, DRESSING_COUNT[value] || 84, DRESSING_SEED[value] || 1, photoHanging());
      groundItems.load([]);
      dressGround(DRESSING_GROUND[value] || 18, DRESSING_SEED[value] || 1);
      dirty = true;
      persist();
    }
    // 开场还没结束就暂停时，直接跳到亮好灯、镜头就位的状态，避免停在半路。
    else if (key === 'motionPaused' && value) {
      lightTime = Math.max(lightTime, INTRO.end);
      intro.finish();
    }
    else if (key === 'fullscreen') {
      // 想进入全屏、而现在还不是全屏时才去请求；已经在全屏里时，浏览器自己发来的通知会再把这项设置成“开”，
      // 这时不能重复请求：没有用户刚点过页面，浏览器会拒绝，反而把全屏退掉。
      if (value && !document.fullscreenElement) setFullscreen(true);
      // 展示的时候退出了全屏（比如按了 Esc）：界面一起回来，退出展示。
      if (!value && presented) state.set('hideUi', false);
      // 只是在设置里把"全屏"关掉（不是展示、也不是浏览器自己退出的）：现在就退出全屏。
      // 少了这一步，全屏中点"窗口"什么都不发生。
      else if (!value && document.fullscreenElement) setFullscreen(false);
    }
  });
  document.getElementById('btn-rotate').addEventListener('click', () => state.set('autoRotate', !state.get('autoRotate')));
  document.getElementById('btn-rotate').setAttribute('aria-pressed', String(state.get('autoRotate')));

  async function setFullscreen(on) {
    try {
      if (on) await document.documentElement.requestFullscreen();
      else if (document.fullscreenElement) await document.exitFullscreen();
    } catch (error) {
      // 全屏请求被拒。正在展示时不改设置：展示改用窗口模式继续，界面不跟着一起退出
      // （设置面板这时本来就藏着的；那项状态由 leavePresentation 里补正）。
      if (!presented) state.set('fullscreen', false);
      ui.announce('这台设备不允许全屏显示');
    }
  }
  document.addEventListener('fullscreenchange', () => state.set('fullscreen', Boolean(document.fullscreenElement)));

  // ---------- 渲染循环 ----------
  // lightTime 只在动效暂停时停下；sceneTime 控制摆动和旋转；snowTime 控制飘雪。
  let lightTime = skipIntro ? INTRO.end : 0;
  let sceneTime = state.get('motionPaused') ? 12 : 0;
  let snowTime = sceneTime;
  let previous = -1;
  let azimuth = 0;
  let frames = 0;
  let frameTime = 0;
  let fps = 0;
  let elapsed = 0;
  // 没人操作的时候不必跟着显示器一秒画一百多帧：按显示器的刷新间隔挑一个最接近每秒 60 帧的节奏来画。
  let lastInteract = -Infinity;
  let lastRender = 0;
  let refresh = 16.7;
  let refreshSamples = 0;
  let stride = 1;
  let uncapped = false;
  let idle = false;

  function render() {
    if (composer) composer.render();
    else renderer.render(activeScene(), camera);
  }
  // 现在所在的场景：树下或者小屋。
  const activeScene = () => (where === 'house' ? house.scene : scene);

  function frame(now) {
    // 头几帧顺便量一下显示器多久刷新一次。
    if (refreshSamples < 45) {
      if (refreshSamples > 0 && now > lastRender && now - lastRender < 40) refresh = refresh * 0.88 + (now - lastRender) * 0.12;
      if (++refreshSamples === 45) stride = Math.max(1, Math.round(1000 / 60 / refresh));
    }
    idle = !uncapped && now - lastInteract > 1200;
    // 画面暂停、没有任何东西在动的时候，不重复画同一张图。换灯色的渐变和刚放出去的许愿灯
    // 在暂停时也照常播放（见 stringLights.js、lanterns.js），它们没走完之前照常画。
    const still = state.get('motionPaused') === true;
    if (still && !dirty && !lights.fading && !lanterns.rising && !scatter.moving && now - lastChange > 140 && ornaments.isResting() && !groundItems.active() && Math.abs(viewShift - shiftTarget()) < 0.05) {
      previous = now;
      return;
    }
    if (idle && now - lastRender < stride * refresh - 2) return;
    lastRender = now;
    // 第一帧要编译着色器，可能卡上半秒。场景动画的步长封顶在 0.05 秒，免得一帧跳太远；
    // 灯光的计时（lightTime）按真实流逝的时间走，才能和入场的时间表对上（彩灯亮到树顶、星星亮起都在入场结束之前）。
    // 第一帧没有上一帧可比：直接把这一帧的时间记为起点，步长算 0。
    if (previous < 0) previous = now;
    const rawDt = Math.max(0, (now - previous) / 1000);
    const dt = Math.min(0.05, rawDt);
    previous = now;
    // 系统要求减少动态效果时保留缓慢的飘雪和灯光明暗，关掉自动旋转和风吹摆动。
    const calm = still || appearance.reduced;
    const motion = still ? 0 : dt;
    const sway = (WIND[state.get('wind')] || WIND.breeze).sway * (calm ? 0 : 1);
    renderer.info.reset();
    lightTime += still ? 0 : Math.min(rawDt, 1);
    sceneTime += still ? 0 : dt;
    snowTime += still ? 0 : dt * (appearance.reduced ? 0.55 : 1);

    // 操作栏出现、消失或换宽度时，画面平滑地让开或回到正中。
    const target = shiftTarget();
    if (Math.abs(viewShift - target) > 0.05) {
      viewShift += (target - viewShift) * Math.min(1, dt * 9);
      if (Math.abs(viewShift - target) < 0.2) viewShift = target;
      resize();
    }

    // 入场：画面由暗转亮，镜头从稍远处推近。不播入场（动效被暂停、系统要求减少动态效果）时什么都不做；
    // 系统在途中切到“减少动态效果”时直接收尾。
    if (intro.playing && appearance.reduced) intro.finish();
    applyIntro(skipIntro ? null : intro.update(now));
    applyScatterView();

    controls.autoRotate = state.get('autoRotate') && !calm;
    controls.update();
    const next = controls.getAzimuthalAngle();
    let delta = next - azimuth;
    if (delta > Math.PI) delta -= FULL_CIRCLE;
    else if (delta < -Math.PI) delta += FULL_CIRCLE;
    azimuth = next;
    if (Math.abs(delta) > 1e-6) ornaments.impulse(delta * 14 * Math.sin(azimuth), delta * 14 * Math.cos(azimuth));

    starFlash = 0;
    if (where === 'tree') {
    lights.update(lightTime, dt);
    lighting.update(lights.colors, lights.average);
    // 树散开和合拢的过程照常走完；画面暂停或者系统要求减少动态效果时，散开的碎片停在原地，不再慢慢转。
    scatter.update(now, calm ? 0 : dt);
    // 树散开时，树下那圈暖光和树的影子跟着消失，合拢时再回来。
    treeGlow.material.color.copy(lights.colors[0]).multiplyScalar(0.22 + lights.average * 0.2);
    treeGlow.material.opacity = (0.1 + lights.average * 0.14) * (1 - Math.min(1, scatter.amount / 0.3));
    treeShade.visible = scatter.amount < 0.3;
    tree.update(sceneTime, sway, scatter);
    // 挂饰的入场、摆动和星光是对用户操作的回应，按真实时间推进，动效暂停时也照常播放。
    ornaments.update(dt, sceneTime, sway, scatter);
    const starLevel = Math.min(1, Math.max(0, (lightTime - 2.4) / 0.9));
    // 星星刚亮起的那一下闪光（0 → 1 → 0）：光晕放大、整幅画面的辉光冲一下，再回到平时的样子。
    starFlash = Math.sin(Math.PI * starLevel) ** 2;
    star.update(lightTime, motion, starLevel, starFlash);
    floatPiece(star.group, starHome);
    // 彩带拆成一小截一小截，跟着树散开、合拢（见 garland.js）。
    garland.update(scatter);
    gifts.float(scatter);
    sky.update(lightTime, pixelRatio);
    ground.update(lightTime, pixelRatio);
    snowfall.update(snowTime, pixelRatio, camera);
    props.update(lightTime, motion, sway, pixelRatio);
    groundItems.update(dt);
    // 画面暂停时，天上原本在飘的灯也停住；自己刚放出去的那一盏还是会飞起来。
    lanterns.update(dt, lightTime, still);
    } else {
      // 在小屋里只更新小屋，树下的东西不更新也不画。先把镜头现在的位置告诉小屋，它据此判断哪面墙正对着镜头、要隐藏。
      house.camera.position.copy(camera.position);
      house.update(dt, sceneTime, { paused: still, reduced: appearance.reduced });
    }
    if (bloom) bloom.strength = 0.14 + (state.get('glow') / 100) * 0.8 + starFlash * 0.3;
    for (const tick of pendingTicks) tick();
    render();
    dirty = false;

    // 帧率统计；自动画质下持续偏慢时降低一次分辨率。
    elapsed += dt;
    frames++;
    frameTime += dt;
    if (frames >= 60) {
      fps = frames / frameTime;
      frames = 0;
      frameTime = 0;
      if (adapt && fps < 40 && resolutionScale > 0.56 && elapsed > 4) {
        resolutionScale = Math.max(0.56, resolutionScale * 0.72);
        resize();
      }
    }
  }
  const shiftTarget = () => (state.get('hideUi') ? 0 : (railEdge() + RAIL_MARGIN) / 2);

  // ---------- 入场 ----------
  // 动效被暂停、或系统要求减少动态效果时不播入场，直接是亮好灯的完整画面。
  const INTRO_EVENTS = ['pointerdown', 'keydown', 'wheel'];
  const INTRO_LISTENER = { capture: true, passive: true };
  // 用户一开始操作，入场就尽快收尾。
  function hurryIntro() {
    intro.hurry();
    ui.hurryIntro();
  }
  const intro = createIntro({
    onStart() {
      // 画面出来前的着色器编译可能卡上半秒到一两秒；入场的时间从这一刻起算，灯光的时间也重新起算，
      // 彩灯亮到树顶、星星亮起才和入场的时间表对得上。
      lightTime = 0;
      ui.playIntro();
      for (const type of INTRO_EVENTS) window.addEventListener(type, hurryIntro, INTRO_LISTENER);
    },
    onEnd() {
      for (const type of INTRO_EVENTS) window.removeEventListener(type, hurryIntro, INTRO_LISTENER);
      // 入场结束时（包括被操作提前收尾、暂停时直接收尾），灯一定是全部亮好的样子。
      lightTime = Math.max(lightTime, INTRO.end);
      ui.endIntro();
      // 入场结束时星星正好亮起来，音乐从这里开始。
      startMusic();
    },
  });
  // 这次打开是跳过入场的（动效暂停、或系统要求减少动态效果）：把入场没有机会走的收尾现在就走掉，
  // 该出现的提示出现、该摘掉的监听摘掉。不做的话，之后第一次保存图片或切换动效设置时，
  // 它会突然补一次收尾，提示闪一下。
  if (skipIntro) intro.finish();
  let introDistance = 1;
  let introScatter = false; // 入场还在替碎片散开的程度做主
  let starFlash = 0; // 星星刚亮起时那一下闪光的强度，0 到 1
  const introOffset = new THREE.Vector3();
  // 把这一帧的亮度、镜头距离和碎片散开的程度用到画面上；pose 为空表示回到平时的样子。
  function applyIntro(pose) {
    if (grade) grade.setExposure(pose ? pose.exposure : 1);
    // 入场开头碎片是散开的，聚拢成树以后把散开的程度交还给平时的手势（见 scatter.preview）。
    if (pose) {
      scatter.preview(pose.scatter);
      introScatter = true;
    } else if (introScatter) {
      scatter.preview(0);
      introScatter = false;
    }
    const distance = pose ? pose.distance : 1;
    if (distance === introDistance) return;
    // 沿着视线把镜头挪远或挪近，所以这期间拖着转、滚轮缩放都照常有效。
    introOffset.copy(camera.position).sub(controls.target).multiplyScalar(distance / introDistance);
    camera.position.copy(controls.target).add(introOffset);
    introDistance = distance;
  }
  // 树散开以后占的地方更大。镜头沿着视线往后退一点，整片碎片都落在画面里；合拢时再回来。
  // 入场开头的散开由入场的镜头距离（见 intro.js）管，这里不重复拉远。
  let scatterDistance = 1;
  const scatterView = new THREE.Vector3();
  function applyScatterView() {
    const want = introScatter ? 1 : 1 + scatter.amount * 0.52;
    if (Math.abs(want - scatterDistance) < 1e-4) return;
    scatterView.copy(camera.position).sub(controls.target).multiplyScalar(want / scatterDistance);
    camera.position.copy(controls.target).add(scatterView);
    scatterDistance = want;
    camera.updateMatrixWorld();
  }
  if (skipIntro) startMusic();

  // 调试与核对用：只读的状态快照。
  const screenPositions = (type) => ornaments.list.filter((item) => item.type === type).map((item) => {
    const point = item.pick.getWorldPosition(new THREE.Vector3()).project(camera);
    return [((point.x + 1) / 2) * window.innerWidth, ((1 - point.y) / 2) * window.innerHeight];
  });
  window.__xmastree = {
    state,
    scene,
    camera,
    // 只用于排查画面问题：后期处理的各个通道。
    passes: () => (composer ? composer.passes.map((pass) => ({ name: pass.constructor.name, enabled: pass.enabled })) : []),
    stats: () => ({
      fps: Math.round(fps),
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      // 渲染器一共画过多少次（每一帧后期处理会画好几次）。画面暂停时它应该不再增长。
      renders: renderer.info.render.frame,
      ornaments: ornaments.count(),
      ground: groundItems.count(),
      lanterns: lanterns.count,
      bulbs: lights.bulbs.length,
      theme: state.get('theme'),
      mode: state.get('mode'),
      scene: state.get('scene'),
      item: state.get('ornament'),
      place: where,
      // 正在从一个场景换到另一个场景。
      switching,
      bloom: canBloom,
      pixelRatio: Math.round(pixelRatio * 100) / 100,
      idle,
      // 入场进行到第几秒；没在入场时是 null。
      intro: intro.playing ? Math.round(intro.time * 100) / 100 : null,
      lightTime,
      sceneTime,
      snowTime,
      azimuth,
      camera: camera.position.toArray().map((value) => Math.round(value * 100) / 100),
    }),
    bulb: (index) => Array.from(lights.uniform.value.image.data.slice(index * 4, index * 4 + 4)).map((value) => Math.round((value / 255) * 1000) / 1000),
    // 探测屏幕上某一点的射线命中情况，仅用于核对。
    probe: (clientX, clientY) => {
      cast(clientX, clientY);
      const treeHit = raycaster.intersectObject(tree.picker, false)[0];
      const snowHit = raycaster.intersectObject(ground.picker, false)[0];
      const thingHits = hitThings().slice(0, 3).map((hit) => ({ distance: Math.round(hit.distance * 100) / 100, type: hit.object.userData.item.type || hit.object.userData.item.kind }));
      return { tree: treeHit ? Math.round(treeHit.distance * 100) / 100 : null, point: treeHit ? treeHit.point.toArray().map((value) => Math.round(value * 100) / 100) : null, snow: snowHit ? [snowHit.point.x, snowHit.point.z].map((value) => Math.round(value * 100) / 100) : null, ornaments: thingHits };
    },
    // 最后挂上的一件挂饰现在的显示比例，用来核对其入场过程在动效暂停时是否照常完成。
    lastOrnament: () => {
      const item = ornaments.list[ornaments.list.length - 1];
      return item ? { type: item.type, scale: Math.round(item.swing.scale.x * 100) / 100 } : null;
    },
    // 各类挂饰现在各有多少件，用来核对“换一档装饰多少”是否生效。
    ornamentTypes: () => ornaments.list.reduce((counts, item) => ({ ...counts, [item.type]: (counts[item.type] || 0) + 1 }), {}),
    groundKinds: () => groundItems.list.reduce((counts, item) => ({ ...counts, [item.kind]: (counts[item.kind] || 0) + 1 }), {}),
    renderSong,
    // 画一帧，然后直接从显卡读出画面上 64 个点的平均亮度，用来核对有没有出现整帧发黑的情况。
    brightness: () => {
      render();
      const context = renderer.getContext();
      const pixel = new Uint8Array(4);
      let sum = 0;
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          context.readPixels(Math.floor(((x + 0.5) / 8) * context.drawingBufferWidth), Math.floor(((y + 0.5) / 8) * context.drawingBufferHeight), 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
          sum += pixel[0] + pixel[1] + pixel[2];
        }
      }
      return Math.round((sum / (64 * 3)) * 10) / 10;
    },
    // 显卡上现有的几何体和贴图数量，用来核对反复添加、取下东西后有没有越积越多。
    memory: () => ({ ...renderer.info.memory }),
    // 只在测量性能时使用：打开后不再给空闲时的帧率设上限。
    // 现在在树下还是小屋，以及两个场景各自的只读状态。
    get place() {
      return where;
    },
    go,
    // 只用于排查画面问题：小屋的场景。
    houseScene: () => house.scene,
    house: () => {
      const info = house.stats();
      return { objects: info.objects, drawCalls: info.drawCalls, spots: house.spots, found: house.serialize(), walls: house.walls };
    },
    // 现在正在晃动的挂饰有几件，用来核对“点一下挂饰，它会晃一晃”。
    swinging: () => ornaments.list.filter((item) => Math.abs(item.ax) + Math.abs(item.az) > 0.01 || Math.abs(item.vx) + Math.abs(item.vz) > 0.2).length,
    // 树下小木屋的门在屏幕上的位置，用来核对“点门进屋”。
    doorScreen: () => {
      const point = doorPick.getWorldPosition(new THREE.Vector3()).project(camera);
      return [((point.x + 1) / 2) * window.innerWidth, ((1 - point.y) / 2) * window.innerHeight];
    },
    // 树上某一种挂饰的第一件在屏幕上的位置，用来核对点击。
    screenOf: (type) => screenPositions(type)[0] || null,
    // 树上某一种挂饰的每一件在屏幕上的位置，按挂上的先后排列。背着镜头的那几件也在里面，核对时要注意区分。
    screenOfAll: (type) => screenPositions(type),
    // 小屋里某个互动点在屏幕上的位置，用来核对点击。
    spotScreen: (id) => {
      const pick = house.pickables.find((mesh) => mesh.userData.spot === id);
      if (!pick) return null;
      const point = pick.getWorldPosition(new THREE.Vector3()).project(camera);
      return [((point.x + 1) / 2) * window.innerWidth, ((1 - point.y) / 2) * window.innerHeight];
    },
    // 不经过鼠标，直接触发小屋里的一个互动点。
    trigger: (id) => useSpot(id),
    photos: () => ({ count: photos.count, hung: photoItems().length, ids: photoItems().map((item) => item.text) }),
    hangPhoto,
    // 现在树散开的程度，0 是原样，1 是完全散开。scatterSet 用来直接让它散开或者合拢。
    scatter: () => scatter.amount,
    scatterSet: (value) => scatter.set(value),
    gesture: {
      get running() {
        return gesture.running;
      },
      // 不经过摄像头，直接把一组关键点送去识别（21 个点，或者 null）。
      feed: (points, now) => gesture.feed(points, now),
      // 摄像头最新一帧识别出的关键点（21 个点，或者 null），只用于排查问题。
      get last() {
        return gesture.last;
      },
      get score() {
        return gesture.score;
      },
      // 最近几百帧的识别结果，只用于排查问题。
      get recent() {
        return gesture.recent;
      },
    },
    setUncapped: (value) => {
      uncapped = value;
    },
  };
  // 从第一帧画面本身的时间戳起算（见 frame 里的 previous）：搭场景花的时间不算进去，
  // 灯光的时间（lightTime）才能和入场的时间表从同一刻起算。
  renderer.setAnimationLoop(frame);
}

boot().catch((error) => {
  console.error(error);
  showFallback();
});
