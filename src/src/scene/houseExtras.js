import * as THREE from 'three';
import { HALF, ball, stick, box, cyl, rbox, paint, merge, pose, put, solid, createRandom } from './houseKit.js';
import { createFlames, createMist, createSparkle } from './houseEffects.js';
import { calendarFaceTexture, cardAtlasTexture, heartTexture, CARD_PIXELS } from './houseTextures.js';
import { CALENDAR_WORDS, BOOK_WORDS, STAR_WORDS, CARD_WORDS } from './houseWords.js';
import { ROOM, FIRE, WINDOW, CARDS, CARD_HANGS, cardRopeY, TABLE_TOP, SIDEBOARD_TOP, SOFA } from './houseRoom.js';
import { nutcrackerParts, nutcrackerArm } from './houseProps.js';

// 后来加进小屋的一批彩蛋。
// 能读到暖心话的有四处：墙上的倒数日历（二十四扇小门）、矮桌上摊开的书、矮柜上的纸星星罐、门上的卡片串。
// 另有九处好玩的小东西：沙发上的抱枕、扶手椅上的格子毯、门口的地垫、拖鞋、水果篮、房梁上的槲寄生、
// 窗台上的蜡烛、壁炉架上的胡桃夹子兵、篮子里的毛线团。
// 这个文件负责把它们搭出来、记住每一处走到了哪一步、点了以后怎么动。句子在 houseWords.js 里；
// 每一处的名字和提示写在下面的 EXTRA_SPOTS 里，由 house.js 并进全部互动点。

// 每一样东西摆在屋里的什么地方（x、y、z）。
export const CALENDAR = [-2.45, 2.37, ROOM.back + 0.012];
export const BOOK = [0.25, TABLE_TOP, -3.76];
export const JAR = [1.95, SIDEBOARD_TOP, -5.7];
export const CUSHION = [SOFA[0] - 0.62, 0.74, SOFA[1] - 0.14];
export const BLANKET = [-0.56, 0.5, -1.06];
export const MAT = [3.11, 0, -5.66];
export const SLIPPERS = [-1.045, 0, -0.33];
export const FRUIT = [0.75, SIDEBOARD_TOP, -5.72];
export const MISTLETOE = [0.45, 3.15, -4.66];
export const SILL_CANDLE = [1.33, WINDOW.bottom, -5.9];
export const NUTCRACKER = [FIRE.face + 0.105, FIRE.mantel, -3.08];
export const YARN = [-0.51, 0.21, -1.49];

// 新增的十三个互动点。写法和 house.js 里的那一份相同：
// [编号, 名字, 找不到时给的提示, 判定体的形状, [中心 x, y, z, 半宽 x, y, z], 归哪一面墙]。
// 最后一项只在互动点挂在某一面墙上时才写（back、left、right、front）：那面墙为了让开镜头藏起来时，这个互动点点不到。
// 判定范围都要伸到自己身体的前面，而且不和旁边互动点的判定范围叠在一起，不然点的时候会分不清点的是哪个。
export const EXTRA_SPOTS = [
  ['calendar', '倒数日历', '小树顶上那颗星的右边、相框的旁边，墙上挂着一扇扇小门的日历', 'box', [CALENDAR[0], CALENDAR[1], ROOM.back + 0.06, 0.33, 0.4, 0.065], 'back'],
  ['book', '摊开的书', '矮桌上那盘姜饼的右边摊着一本书', 'box', [BOOK[0], TABLE_TOP + 0.012, BOOK[2], 0.15, 0.038, 0.11]],
  ['jar', '纸星星罐', '矮柜上有一只玻璃罐，里面装着折好的纸星星', 'ball', [JAR[0], JAR[1] + 0.125, JAR[2], 0.09, 0.135, 0.09], 'back'],
  // 卡片挂在门扇的上半截，判定框整块都在门的判定框前面，点卡片不会被当成点门。门变窄以后，绳子也跟着短了一些。
  ['cards', '卡片串', '门的上半截横着一根绳子，上面挂着一串小卡片', 'box', [3.105, 1.92, -6.02, 0.27, 0.1, 0.08], 'back'],
  ['cushion', '抱枕', '沙发左边靠着一只米白色的抱枕', 'ball', [CUSHION[0], CUSHION[1], CUSHION[2], 0.23, 0.23, 0.14], 'back'],
  ['blanket', '格子毯', '扶手椅的扶手上搭着一条红格子毯', 'ball', [BLANKET[0], BLANKET[1], BLANKET[2], 0.15, 0.28, 0.3]],
  ['mat', '门口的地垫', '门跟前的地上铺着一块地垫', 'ball', [MAT[0], 0.06, MAT[2], 0.34, 0.08, 0.22]],
  ['slippers', '拖鞋', '扶手椅前面的地上有一双红色的拖鞋', 'ball', [SLIPPERS[0], 0.05, SLIPPERS[2], 0.17, 0.07, 0.11]],
  // 判定范围把“滚出来的那只橘子停的地方”也包了进去，橘子拿出以后点它还是算点这篮水果。
  ['fruit', '水果篮', '矮柜靠沙发的那一头放着一小篮橘子', 'ball', [FRUIT[0] - 0.01, FRUIT[1] + 0.055, FRUIT[2] + 0.06, 0.09, 0.075, 0.15], 'back'],
  ['mistletoe', '槲寄生', '抬头看，横梁上垂下来一小束系着红绳的绿枝', 'ball', [MISTLETOE[0], 3.22, MISTLETOE[2], 0.2, 0.24, 0.2], 'back'],
  ['sillcandle', '窗台的蜡烛', '窗台上立着一支点着的蜡烛', 'ball', [SILL_CANDLE[0], SILL_CANDLE[1] + 0.1, SILL_CANDLE[2] + 0.02, 0.07, 0.14, 0.07], 'back'],
  ['nutcracker', '胡桃夹子兵', '壁炉架的最右边站着一个戴黑帽子的士兵', 'ball', [NUTCRACKER[0] + 0.02, NUTCRACKER[1] + 0.2, NUTCRACKER[2], 0.08, 0.21, 0.08], 'left'],
  ['yarn', '毛线团', '扶手椅旁边的篮子里有一团红毛线', 'ball', [YARN[0], YARN[1], YARN[2], 0.1, 0.08, 0.1]],
];

const C = { brass: '#e6b34f', cream: '#f1e7d6', red: '#c8203c', leaf: '#1f5a35', walnut: '#5a371f', twine: '#d9c9a2' };
const DOOR_COLORS = ['#c8203c', '#f1e7d6', '#2f6b4a', '#2b4f8f', '#d98a2b', '#f4f4f6'].map((color) => new THREE.Color(color));
const STAR_COLORS = ['#d8323f', '#f6efe2', '#2f9a5c', '#f4b642', '#3a78d6', '#f08aa0', '#f6efe2', '#2f9a5c'];
const CARD_TILT = [-0.06, 0.05, -0.03, 0.07, -0.05, 0.04];
// 日历的小门打开以后停下的角度：绕着上边那条边向屋里翻上来，比翻开还多翘起一点，像一个小盖子掀开着。
const DOOR_OPEN = -1.95;

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const ease = (value) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
const easeOut = (value) => 1 - Math.pow(1 - clamp01(value), 3);
const easeInOut = (value) => {
  const t = clamp01(value);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
// 一上来冲过头一点，再弹回来停住。小门、卡片这类轻东西这样动才像真的。
const spring = (value) => {
  const t = clamp01(value);
  return 1 + 2.3 * Math.pow(t - 1, 3) + 1.3 * Math.pow(t - 1, 2);
};
const lerp = THREE.MathUtils.lerp;

// 一块扁扁的五角星，面朝着 +z，厚度居中。
function starShape(outer, inner, depth) {
  const shape = new THREE.Shape();
  for (let k = 0; k < 10; k++) {
    const radius = k % 2 ? inner : outer;
    const angle = Math.PI / 2 + (k * Math.PI) / 5;
    if (k === 0) shape.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    else shape.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}

// ---------- 倒数日历 ----------
// 一块深绿色的板子挂在后墙上、小树顶上那颗星的右边，和三个相框差不多一样高。板子里四列六行共二十四扇小门。
// 门后那块板子上画着二十四幅小画，贴在一张画布贴图上；二十四扇小门是二十四个实例合成的一个网格，
// 平时合着把小画挡住，点一次开一扇，开的时候门绕着上边那条边向屋里掀起来。
function calendar(kit) {
  const [cx, cy, cz] = CALENDAR;
  kit.add('cloth', box(0.64, 0.78, 0.014, cx, cy, cz + 0.007), '#e9dcc3');
  kit.add('cloth', box(0.61, 0.75, 0.02, cx, cy, cz + 0.024), '#24503c');
  // 顶上一根木杆，用一根绳子挂在铜钉上；木杆正下方贴着一颗小金星
  kit.add('wood', cyl(0.012, 0.012, 0.7, 0, 0, 0, 8).rotateZ(HALF).translate(cx, cy + 0.41, cz + 0.022), C.walnut);
  for (const side of [-1, 1]) kit.add('cloth', stick([cx + side * 0.32, cy + 0.41, cz + 0.022], [cx, cy + 0.545, cz + 0.012], 0.0035, 0.0035, 4), C.twine);
  kit.add('metal', ball(0.012, 0.012, 0.01, cx, cy + 0.55, cz + 0.012, 8, 5), C.brass);
  kit.add('gloss', starShape(0.04, 0.017, 0.008).translate(cx, cy + 0.333, cz + 0.038), '#f2d08a');

  const group = new THREE.Group();
  group.position.set(cx, cy, cz);
  const face = calendarFaceTexture();
  // 门后的板子自己带一点点亮，关了灯、门开着的时候也看得出画的是什么
  const board = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.64), new THREE.MeshStandardMaterial({ map: face, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.13, roughness: 0.95, envMapIntensity: 0.1 }));
  board.position.set(0, -0.03, 0.0346);
  group.add(board);

  // 小门的转轴在格子上边那条边上：门打开时下面这条边朝屋里翻上来，像掀开一个小盖子。
  // 镜头差不多和日历一样高，这样开的门看起来只是一条窄边，不会把旁边格子里的画挡住；
  // 要是让门绕着侧面的边左右翻开，从镜头这个方向看，打开的门正好盖住旁边那一格的画。
  const doors = new THREE.InstancedMesh(paint(box(0.113, 0.094, 0.012).translate(0, -0.047, 0), '#ffffff'), kit.materials.gloss, CALENDAR_WORDS.length);
  doors.frustumCulled = false;
  const doorX = new Float32Array(CALENDAR_WORDS.length);
  const doorY = new Float32Array(CALENDAR_WORDS.length);
  for (let i = 0; i < CALENDAR_WORDS.length; i++) {
    // 格子是四列六行，每扇门盖住自己那一格，四面各留一条窄缝。这里记的是每扇门转轴的中点。
    doorX[i] = -0.25 + ((i % 4) + 0.5) * 0.125;
    doorY[i] = 0.29 - Math.floor(i / 4) * (0.64 / 6);
    doors.setColorAt(i, DOOR_COLORS[i % DOOR_COLORS.length]);
  }
  group.add(doors);
  // 开门时从门后撒出的一点金粉
  const sparkle = createSparkle([0, 0, 0], 14, { color: [2.4, 1.7, 0.5], reach: [0.02, 0.08], size: [1, 1.2], life: 0.8, lift: 0.06 });
  sparkle.points.visible = false;
  group.add(sparkle.points);
  return { group, doors, doorX, doorY, sparkle };
}

// ---------- 摊开的书 ----------
// 书摊在矮桌靠右的那一头，书脊顺着桌子前后方向。两边的书页是钉死的，上面压着一行行“字”；
// 翻动的那一页单独是一个很薄的板子，绕着书脊从右边翻到左边，不翻的时候藏起来。
function book(kit) {
  const [x, y, z] = BOOK;
  const matrix = pose(x, y, z, -0.3);
  kit.add('gloss', merge(put([paint(rbox(0.272, 0.006, 0.192, 0.002, 0, 0.003, 0), '#7a1f2b'), paint(cyl(0.01, 0.01, 0.19, 0, 0, 0, 8).rotateX(HALF).translate(0, 0.007, 0), '#6a1a24')], matrix)));
  const pages = [];
  const lines = [];
  for (const side of [-1, 1]) {
    pages.push(paint(rbox(0.118, 0.018, 0.176, 0.003, side * 0.064, 0.015, 0), '#f3ead8'));
    for (let k = 0; k < 6; k++) lines.push(paint(box(k === 5 ? 0.05 : 0.088, 0.0012, 0.0035, side * (0.064 - (k === 5 ? 0.02 : 0)), 0.0246, -0.064 + k * 0.0245), '#7a6a58'));
  }
  // 一根红色的书签带，一头压在书页里，一头从书的前边垂下来
  pages.push(paint(box(0.012, 0.0012, 0.05, 0.03, 0.0245, 0.07), C.red));
  pages.push(paint(box(0.012, 0.034, 0.0012, 0, 0, 0).rotateX(-0.5).translate(0.03, 0.0091, 0.1), C.red));
  kit.add('cloth', merge(put([...pages, ...lines], matrix)));

  const sheet = [paint(box(0.118, 0.0022, 0.176, 0.064, 0, 0), '#f6efe0')];
  for (let k = 0; k < 6; k++) sheet.push(paint(box(k === 5 ? 0.05 : 0.088, 0.0008, 0.0035, 0.064 - (k === 5 ? 0.02 : 0), 0.0015, -0.064 + k * 0.0245), '#7a6a58'));
  const pivot = new THREE.Group();
  pivot.position.set(x, y + 0.0242, z);
  pivot.rotation.y = -0.3;
  const leaf = kit.mesh('cloth', sheet);
  leaf.visible = false;
  pivot.add(leaf);
  return { pivot, leaf };
}

// ---------- 纸星星罐 ----------
// 一只带铜盖子的玻璃罐，里面立着八颗颜色不同的纸星星，一颗挨着一颗斜着码上去，颗颗都看得出是星星。
// 点一次，最上面那颗从罐口飞出来、转着展开，然后不见。罐里的星星从上往下一颗颗少下去：
// 八颗星星合在一个网格里，按从上到下的顺序排，少一颗就少画一段。
function jar(kit) {
  const [x, y, z] = JAR;
  kit.add('metal', merge([paint(cyl(0.056, 0.058, 0.014, x, y + 0.252, z, 20), '#b9864a'), paint(ball(0.014, 0.012, 0.014, x, y + 0.265, z, 10, 6), '#b9864a')]));
  const profile = [[0.066, 0], [0.082, 0.014], [0.084, 0.2], [0.074, 0.234], [0.05, 0.246]].map(([radius, height]) => new THREE.Vector2(radius, height));
  // 玻璃只画正面：从外面看进去，罐里的星星照常能看见。玻璃不能太浓，太浓就像蒙了一层白雾，星星的颜色看不出来了。
  // 罐身上部那一圈另外加一道浅色的细边，玻璃的轮廓才看得出来。
  const glass = new THREE.Mesh(new THREE.LatheGeometry(profile, 24), new THREE.MeshPhysicalMaterial({ color: '#e6f3ff', transparent: true, opacity: 0.15, roughness: 0.05, metalness: 0, envMapIntensity: 1.4, depthWrite: false }));
  glass.position.set(x, y, z);
  glass.renderOrder = 3;
  kit.add('gloss', new THREE.TorusGeometry(0.0805, 0.003, 5, 24).rotateX(HALF).translate(x, y + 0.212, z), '#dcebf7');
  // 罐子颈上拴着一个小纸签
  kit.add('cloth', box(0.04, 0.026, 0.002, 0, 0, 0).rotateY(-0.5).rotateZ(0.25).translate(x + 0.062, y + 0.19, z + 0.05), '#f6efe0');

  const count = STAR_WORDS.length;
  const shape = starShape(0.044, 0.018, 0.008);
  // 合并以后的网格里每颗星星占多少个顶点。往后要按“取走了几颗”决定画到哪儿，所以先量一下。
  const perStar = solid(shape).attributes.position.count;
  const parts = [];
  for (let i = 0; i < count; i++) {
    // 八颗星星一颗压着一颗摞在罐里，都大致朝着屋里的这边。一颗正着放、一颗斜着放交替开来，
    // 尖角就互相错开，从前面看得出是一颗颗的星星；越靠下的越靠前一点，上面的星星从它身后探出尖角来。
    const lift = count - 1 - i;
    parts.push(paint(shape.clone(), STAR_COLORS[i]).applyMatrix4(pose((i % 2 ? 0.004 : -0.004), 0.048 + lift * 0.022, 0.014 - i * 0.0035, 0.2, (i % 3 - 1) * 0.1, i % 2 ? 0.63 : 0)));
  }
  const stars = kit.mesh('gloss', parts);
  // 星星是按罐子里的位置摆的，整个网格要和罐子一起挪到矮柜上
  stars.position.set(x, y, z);
  // 飞出来的那颗星星。它的颜色每次取星星的时候按取到的那一颗换。
  const flying = new THREE.Mesh(solid(starShape(0.046, 0.02, 0.01)), new THREE.MeshStandardMaterial({ roughness: 0.7, envMapIntensity: 0.4 }));
  flying.visible = false;
  return { glass, stars, flying, perStar, count };
}

// ---------- 门上的卡片串 ----------
// 六张小卡片拴在门扇上半截的一根麻绳上，合成一个网格（每张是网格里的一个实例），所以只画一次。
// 正面的图案排在一张图里，六张各取一块：着色器里按每张卡片自己的序号，把贴图坐标挪到那一块上。
function cards(door) {
  const atlas = cardAtlasTexture();
  // 卡片是一张有厚度的纸：朝屋里的一面画着图，背面是素的。两面各是一个只画正面的面。
  const front = new THREE.PlaneGeometry(0.088, 0.072).translate(0, -0.036, 0.0009);
  const back = new THREE.PlaneGeometry(0.088, 0.072).rotateY(Math.PI).translate(0, -0.036, -0.0009);
  const uv = back.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.03);
  const geometry = merge([front, back]);
  geometry.setAttribute('aCard', new THREE.InstancedBufferAttribute(new Float32Array(CARD_WORDS.length).map((_, i) => i), 1));
  const material = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.92, envMapIntensity: 0.2 });
  material.onBeforeCompile = (shader) => {
    // 六张卡片在贴图里排成 3 列 2 行，每格 108 像素高（画布共 232 像素高）。
    // 画布贴图默认上下翻转，v=0 对着画布的最下边，所以行号要从上往下倒着算：
    // 第 row 行占 v 上的一段 [(124 - row*108)/232, (232 - row*108)/232]。原先直接往上加 row 的偏移，
    // 六张卡片取到的都成了另一行的图，还被裁掉一截。
    shader.vertexShader = `attribute float aCard;\n${shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n\t\t\t\tvMapUv = vec2( ( uv.x + mod( aCard, 3.0 ) ) / 3.0, ( ${CARD_PIXELS[1] - 108}.0 - floor( aCard / 3.0 ) * 108.0 + uv.y * 108.0 ) / ${CARD_PIXELS[1]}.0 );`)}`;
  };
  const mesh = new THREE.InstancedMesh(geometry, material, CARD_WORDS.length);
  mesh.frustumCulled = false;
  const hang = CARD_HANGS.map((x) => new THREE.Vector3(x, cardRopeY(x) - 0.014, CARDS.z));
  const rest = hang.map((at, i) => new THREE.Matrix4().makeRotationZ(CARD_TILT[i]).setPosition(at.x, at.y, at.z));
  for (let i = 0; i < rest.length; i++) mesh.setMatrixAt(i, rest[i]);
  // 卡片是门扇的一部分：门开一条缝的时候，卡片跟着一起转
  door.add(mesh);
  return { mesh, hang, rest };
}

// ---------- 抱枕 ----------
function cushion(kit) {
  const mesh = kit.mesh('cloth', paint(rbox(0.36, 0.36, 0.13, 0.07).rotateX(-0.26).rotateZ(0.1), C.cream));
  // 网格的原点放在抱枕自己的中心上，这样它鼓起来的时候是从中间往外鼓，不会整只飞出去
  mesh.position.set(...CUSHION);
  return mesh;
}

// ---------- 门口的地垫 ----------
// 草编的长方形地垫，四边一圈深色的边。整块垫子绕着自己靠屋里那条边翻一个跟头再落回原处。
function mat(kit) {
  const parts = [paint(rbox(0.62, 0.02, 0.36, 0.006, 0, 0.01, 0), '#c9a56d')];
  for (const side of [-1, 1]) {
    parts.push(paint(box(0.62, 0.003, 0.03, 0, 0.0215, side * 0.165), '#7d5732'));
    parts.push(paint(box(0.03, 0.003, 0.3, side * 0.295, 0.0215, 0), '#7d5732'));
  }
  for (const x of [-0.13, 0, 0.13]) parts.push(paint(box(0.05, 0.003, 0.3, x, 0.0215, 0), '#a9824f'));
  const pivot = new THREE.Group();
  pivot.position.set(MAT[0], 0, MAT[2] + 0.18);
  const mesh = kit.mesh('cloth', parts);
  mesh.position.z = -0.18;
  pivot.add(mesh);
  // 翻起来的时候抖落的一小片雪沫
  const dust = createSparkle([MAT[0], 0.04, MAT[2]], 18, { color: [1.0, 1.1, 1.3], reach: [0.12, 0.2], size: [0.7, 0.9], life: 0.75, lift: 0.12 });
  dust.points.visible = false;
  return { pivot, dust };
}

// ---------- 拖鞋 ----------
// 扶手椅前面的一双红拖鞋。原来和别的零碎合在一个网格里，现在两只合成一个单独的网格，点了才能一起转身。
function slippers(kit) {
  const parts = [];
  for (const [x, z, yaw] of [[-1.16, -0.36, 0.4], [-0.93, -0.3, 0.2]]) {
    const matrix = pose(x - SLIPPERS[0], 0, z - SLIPPERS[2], yaw);
    parts.push(paint(merge(put([ball(0.056, 0.028, 0.115, 0, 0.028, 0, 10, 6), ball(0.05, 0.036, 0.052, 0, 0.034, 0.062, 10, 6)], matrix)), C.red));
    parts.push(paint(ball(0.02, 0.016, 0.02, 0, 0.064, 0.07, 7, 5).applyMatrix4(matrix), C.cream));
  }
  const mesh = kit.mesh('cloth', parts);
  mesh.position.set(SLIPPERS[0], 0, SLIPPERS[2]);
  return mesh;
}

// ---------- 水果篮 ----------
// 一只带提手的小篮子，放在矮柜靠沙发的那一头，里面放着几只橘子。点一次，有一只从篮口滚出来停在篮子前面；再点一次滚回去。
function fruit(kit) {
  const [x, y, z] = FRUIT;
  const weave = [new THREE.Color('#c08c58'), new THREE.Color('#8f6038')];
  const profile = [[0.058, 0], [0.076, 0.024], [0.086, 0.064], [0.09, 0.082], [0.08, 0.082], [0.068, 0.058], [0.05, 0.014]].map(([radius, height]) => new THREE.Vector2(radius, height));
  kit.add('wood', new THREE.LatheGeometry(profile, 18).translate(x, y, z), (px, py) => weave[Math.floor(py / 0.022) % 2]);
  kit.add('wood', new THREE.TorusGeometry(0.083, 0.006, 6, 18, Math.PI).translate(x, y + 0.072, z), C.walnut);
  const tangerine = (dx, dy, dz) => [paint(ball(0.043, 0.04, 0.043, dx, dy, dz, 12, 8), '#f5952e'), paint(ball(0.016, 0.004, 0.009, dx + 0.005, dy + 0.039, dz, 7, 4), '#2f8a48'), paint(cyl(0.003, 0.003, 0.008, dx - 0.005, dy + 0.039, dz, 5), '#5a3a24')];
  kit.add('gloss', merge([...tangerine(-0.036, 0.078, 0.016), ...tangerine(0.038, 0.078, 0.008), ...tangerine(0.002, 0.082, -0.038)].map((part) => part.translate(x, y, z))));
  // 滚出来的那一只
  const loose = kit.mesh('gloss', tangerine(0, 0, 0));
  loose.visible = false;
  return { loose };
}

// ---------- 槲寄生 ----------
// 一小束槲寄生用红缎带吊在横梁下面。整束绕着缎带的上端晃，所以做成一个以吊点为原点的一组。
function mistletoe(kit) {
  const pivot = new THREE.Group();
  pivot.position.set(MISTLETOE[0], 3.435, MISTLETOE[2]);
  const parts = [paint(box(0.016, 0.2, 0.004, 0, -0.1, 0), C.red)];
  for (const side of [-1, 1]) parts.push(paint(ball(0.04, 0.022, 0.012, 0, 0, 0, 8, 5).rotateZ(side * 0.5).translate(side * 0.035, -0.2, 0.004), C.red));
  parts.push(paint(ball(0.016, 0.014, 0.014, 0, -0.2, 0.008, 8, 5), '#8f1527'));
  // 叶子从中间往四面八方长，果子结在几片叶子的尖上
  const random = createRandom(31);
  for (let i = 0; i < 18; i++) {
    const yaw = random() * Math.PI * 2;
    const pitch = (random() - 0.5) * 1.5;
    const reach = 0.025 + random() * 0.05;
    const matrix = pose(Math.cos(yaw) * Math.cos(pitch) * reach, -0.3 + Math.sin(pitch) * reach, Math.sin(yaw) * Math.cos(pitch) * reach, -yaw, 0, pitch);
    parts.push(paint(ball(0.062, 0.009, 0.026, 0.05, 0, 0, 8, 4).applyMatrix4(matrix), i % 2 ? '#8fb07a' : '#6f9560'));
    if (i % 3 === 0) {
      const tip = pose(Math.cos(yaw) * Math.cos(pitch) * (reach + 0.095), -0.3 + Math.sin(pitch) * (reach + 0.095), Math.sin(yaw) * Math.cos(pitch) * (reach + 0.095));
      for (const [dx, dy] of [[0, 0], [0.018, -0.014]]) parts.push(paint(ball(0.015, 0.015, 0.015, dx, dy, 0.004, 8, 5).applyMatrix4(tip), '#f6f3e6'));
    }
  }
  pivot.add(kit.mesh('gloss', parts));
  // 晃的时候从叶子底下飘出几颗小红心
  const hearts = createSparkle([MISTLETOE[0], MISTLETOE[1] - 0.05, MISTLETOE[2]], 14, { color: [2.2, 0.55, 0.85], map: heartTexture(), reach: [0.1, 0.2], size: [1.4, 1], life: 1.7, lift: 0.5 });
  hearts.points.visible = false;
  return { pivot, hearts };
}

// ---------- 窗台上的蜡烛 ----------
// 烛台底下围着一小圈松枝。蜡烛的火苗单独是一个网格，吹灭就藏起来；吹灭以后头几秒，烛芯上冒一缕烟。
function sillCandle(kit) {
  const [x, y, z] = SILL_CANDLE;
  kit.add('metal', cyl(0.052, 0.058, 0.01, x, y + 0.005, z, 18), C.brass);
  kit.add('gloss', cyl(0.026, 0.028, 0.22, x, y + 0.12, z, 14), '#f4ead6');
  kit.add('gloss', cyl(0.0015, 0.0015, 0.014, x, y + 0.236, z, 4), '#2a1a10');
  kit.add('pine', new THREE.TorusGeometry(0.046, 0.012, 6, 18).rotateX(HALF).translate(x, y + 0.015, z), C.leaf);
  for (const angle of [0.4, 2.5, 4.4]) kit.add('gloss', ball(0.012, 0.012, 0.012, x + Math.cos(angle) * 0.046, y + 0.028, z + Math.sin(angle) * 0.046, 7, 5), C.red);
  const flame = createFlames([{ position: [x, y + 0.242, z], width: 0.034, height: 0.09, phase: 0.5 }], { core: [2.4, 2.1, 1.3], edge: [1.9, 0.75, 0.18] });
  const smoke = createMist([[x, y + 0.25, z]], { count: 14, rise: 0.26, spread: 0.028, color: [0.72, 0.74, 0.8], seed: 9 });
  smoke.points.visible = false;
  return { flame, smoke };
}

// ---------- 胡桃夹子兵 ----------
// 站在壁炉架的最右边，面朝着屋里。右臂以肩膀为转轴单独成一个网格，敬礼的时候抬起来。
function nutcracker(kit) {
  const body = kit.mesh('gloss', nutcrackerParts());
  body.position.set(...NUTCRACKER);
  body.rotation.y = HALF;
  const arm = new THREE.Group();
  arm.position.set(0.058, 0.245, 0);
  arm.add(kit.mesh('gloss', nutcrackerArm()));
  body.add(arm);
  return { body, arm };
}

// ---------- 毛线团 ----------
// 一团红毛线躺在扶手椅旁边的篮子里。点一下，它翻过篮子边滚到地板上，身后拖出一条红线；再点一下顺着线滚回去。
function yarn(kit) {
  const winding = new THREE.Color(C.red);
  const dark = new THREE.Color('#9a1628');
  const color = new THREE.Color();
  // 毛线团很小，影子看不出来，不给炉火投影，每帧能少画一次。
  const ball_ = kit.mesh('cloth', paint(ball(0.07, 0.062, 0.07, 0, 0, 0, 16, 10), (x, y, z) => color.copy(winding).lerp(dark, Math.sin(Math.atan2(z, x) * 9 + y * 70) > 0.35 ? 0.75 : 0)));
  ball_.position.set(...YARN);
  // 滚的路线：先翻过篮子边，再落到地板上往前滚一段
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(...YARN), new THREE.Vector3(-0.366, 0.25, -1.4), new THREE.Vector3(-0.25, 0.07, -1.2), new THREE.Vector3(-0.1, 0.066, -0.95)]);
  const thread = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.366, 0.25, -1.4), new THREE.Vector3(-0.25, 0.07, -1.2), new THREE.Vector3(-0.1, 0.066, -0.95)]), 40, 0.0035, 5), new THREE.MeshStandardMaterial({ color: '#d8303f', roughness: 1, envMapIntensity: 0.1 }));
  thread.visible = false;
  return { ball: ball_, curve, thread };
}

export function createExtras(kit, room) {
  // 倒数日历挂后墙上，窗台上的蜡烛在窗台上，它们不动的零件归后墙那一套桶，墙藏起来时跟着一起藏。
  const calendar_ = calendar(kit.scope('back'));
  const book_ = book(kit);
  // 纸星星罐、水果篮在矮柜上，抱枕在沙发上，都靠着后墙：不动的零件归后墙那一套桶，会动的部分也跟着后墙走。
  const jar_ = jar(kit.scope('back'));
  const cards_ = cards(room.door);
  const cushion_ = cushion(kit.scope('back'));
  const mat_ = mat(kit);
  const slippers_ = slippers(kit);
  const fruit_ = fruit(kit.scope('back'));
  const mistletoe_ = mistletoe(kit);
  const sill_ = sillCandle(kit.scope('back'));
  const nutcracker_ = nutcracker(kit);
  const yarn_ = yarn(kit);
  const blanket = room.armchair;
  // 格子毯的几何体是烘焙成世界坐标的，网格自己的原点在屋子正中。转它的时候要绕毯子自己的中心补偿回来，
  // 不然它会绕着屋子正中打转，斜着滑出去几厘米。
  blanket.geometry.computeBoundingBox();
  const blanketPivot = blanket.geometry.boundingBox.getCenter(new THREE.Vector3());

  // 要交给 house.js 放进场景里的网格。卡片的网格已经挂在门扇上了，不在这里。
  // meshes 是不归任何一面墙的，一直在屋里；wall 里是归某一面墙的，按墙分开：倒数日历、槲寄生、窗台上的蜡烛，
  // 还有矮柜上的纸星星罐、水果篮和沙发上的抱枕在后墙上，胡桃夹子兵在壁炉架上、跟着左墙。
  // 镜头转到哪一侧，那一面墙连同这些东西一起让开。
  const meshes = [book_.pivot, mat_.pivot, mat_.dust.points, slippers_, yarn_.ball, yarn_.thread];
  const wall = { back: [calendar_.group, mistletoe_.pivot, mistletoe_.hearts.points, sill_.flame.mesh, sill_.smoke.points, jar_.glass, jar_.stars, jar_.flying, cushion_, fruit_.loose], left: [nutcracker_.body] };

  // 每一处走到了哪一步。doors 是日历已经开了几扇门，page 是书翻到了第几句，stars 是罐里取走了几颗，card 是卡片读到了第几张。
  const state = { doors: 0, page: 0, stars: 0, card: 0, slippers: false, sill: true, fruit: false, yarn: false };
  // 日历的二十四扇小门各自记着三件事：从什么角度开始动、要动到什么角度、从日历自己的计时里的哪一秒开始动。
  // 每扇门各算各的，所以上一扇还没开完就点下一扇，两扇也都能开到位。
  const doorCount = calendar_.doorY.length;
  const doorFrom = new Float32Array(doorCount);
  const doorTo = new Float32Array(doorCount);
  const doorSince = new Float32Array(doorCount).fill(-100);
  const doorAngle = new Float32Array(doorCount);
  let calendarTime = 0;
  // 日历重置那一轮里，第一扇门该在什么时刻重新打开（没有待重开时是 -1）。
  let reopenAt = -1;
  // 开门时撒出的那点金粉跟着哪一扇门、从哪一秒开始
  let sparkleSince = 99;
  let sparkleIndex = 0;
  // 罐子正在做的动作：0 没有，1 一颗星星飞出来，2 星星回到罐里
  let jarMotion = 0;
  // 正在被拿起来看的那张卡片
  let reading = -1;
  let slippersFrom = 0;
  let slippersTo = 0;
  let sill = 1;
  // 毛线团、橘子和地垫都是“从哪儿动到哪儿”：半路上再点一下，就从当前的位置接着动，不会突然跳回去
  let yarnAt = 0;
  let yarnFrom = 0;
  let yarnTo = 0;
  let yarnLength = 0;
  let fruitAt = 0;
  let fruitFrom = 0;
  let fruitTo = 0;
  let matFrom = 0;
  let matTo = 0;

  // 每一帧都要用的几个数和矩阵，提前建好，循环里不新建任何东西
  const matrix = new THREE.Matrix4();
  const euler = new THREE.Euler();
  const point = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const axis = new THREE.Vector3(1, 0, 0);

  function putDoor(index, angle) {
    matrix.makeRotationX(angle);
    matrix.setPosition(calendar_.doorX[index], calendar_.doorY[index], 0.0405);
    calendar_.doors.setMatrixAt(index, matrix);
    calendar_.doors.instanceMatrix.needsUpdate = true;
  }
  function setStars(taken) {
    jar_.stars.geometry.setDrawRange(taken * jar_.perStar, (jar_.count - taken) * jar_.perStar);
  }

  function reset() {
    Object.assign(state, { doors: 0, page: 0, stars: 0, card: 0, slippers: false, sill: true, fruit: false, yarn: false });
    jarMotion = 0;
    reading = -1;
    calendarTime = 0;
    // 日历一轮开完以后约好 0.6 秒后重新打开第一扇门。这个约定要是没清掉，重置以后过一会儿它会自己触发。
    reopenAt = -1;
    sparkleSince = 99;
    for (let i = 0; i < doorCount; i++) {
      doorFrom[i] = 0;
      doorTo[i] = 0;
      doorAngle[i] = 0;
      doorSince[i] = -100;
      putDoor(i, 0);
    }
    calendar_.sparkle.points.visible = false;
    book_.leaf.visible = false;
    book_.pivot.rotation.z = 0;
    setStars(0);
    jar_.stars.scale.setScalar(1);
    jar_.flying.visible = false;
    for (let i = 0; i < cards_.rest.length; i++) cards_.mesh.setMatrixAt(i, cards_.rest[i]);
    cards_.mesh.instanceMatrix.needsUpdate = true;
    cushion_.scale.setScalar(1);
    blanket.position.x = 0;
    blanket.position.y = 0;
    blanket.rotation.z = 0;
    mat_.pivot.rotation.x = 0;
    mat_.dust.points.visible = false;
    slippers_.rotation.y = 0;
    slippers_.position.y = 0;
    fruit_.loose.visible = false;
    mistletoe_.pivot.rotation.set(0, 0, 0);
    mistletoe_.hearts.points.visible = false;
    sill = 1;
    nutcracker_.arm.rotation.z = 0;
    nutcracker_.body.position.y = NUTCRACKER[1];
    yarn_.ball.position.set(...YARN);
    yarn_.ball.quaternion.identity();
    yarn_.thread.visible = false;
    yarnAt = yarnFrom = yarnTo = 0;
    fruitAt = fruitFrom = fruitTo = 0;
    matFrom = matTo = 0;
  }

  // 触发一个新增的互动点。只负责写下这句话和声音，再记下走到了哪一步；第一次找到之类的事由 house.js 处理。
  function trigger(id, result) {
    switch (id) {
      case 'calendar': {
        const total = CALENDAR_WORDS.length;
        // 二十四扇门都开过了：所有门一起合上，隔半秒再从第一扇开起
        if (state.doors >= total) {
          for (let i = 0; i < doorCount; i++) {
            doorFrom[i] = doorAngle[i];
            doorTo[i] = 0;
            doorSince[i] = calendarTime;
          }
          state.doors = 1;
          // 第一扇门也跟着大家一起合上（doorFrom 记的是它此刻开着的角度），半秒后再重新打开。
          // 原先把 doorFrom[0] 直接写成 0，这一扇会瞬间弹回关死、别的门却在平滑地合上，看着跳一格。
          reopenAt = calendarTime + 0.6;
          sparkleSince = calendarTime + 0.6;
          sparkleIndex = 0;
          result.message = `小门全都合上了，又从第一扇开起。门后写着：${CALENDAR_WORDS[0]}`;
        } else {
          const index = state.doors;
          state.doors += 1;
          doorFrom[index] = doorAngle[index];
          doorTo[index] = DOOR_OPEN;
          doorSince[index] = calendarTime;
          sparkleSince = calendarTime;
          sparkleIndex = index;
          const lead = index === total - 1 ? '最后一扇小门也打开了，门后写着' : index === 0 ? '打开了一扇小门，门后写着' : `第 ${index + 1} 扇小门打开了，门后写着`;
          result.message = `${lead}：${CALENDAR_WORDS[index]}`;
        }
        // 开到最后一扇门时换成一声铃铛，别的时候是纸片翻动的声音
        result.sound = state.doors === total ? 'bell' : 'paper';
        break;
      }
      case 'book':
        result.message = `书页翻过一页，这一页上写着：${BOOK_WORDS[state.page]}`;
        state.page = (state.page + 1) % BOOK_WORDS.length;
        result.sound = 'paper';
        break;
      case 'jar':
        if (state.stars >= jar_.count) {
          state.stars = 0;
          setStars(0);
          // 上一颗还在半空飞着就又点了一下：先把它收掉，不然它会停在半空不动。
          jar_.flying.visible = false;
          jarMotion = 2;
          result.message = '罐子空了。把它倒过来摇了摇，纸星星又一颗颗落回了罐里';
          result.sound = 'sleigh';
        } else {
          // 回填的动画还没放完就又点了一下取星星：先把罐里星星的大小复原，免得它一直卡在半途。
          if (jarMotion === 2) jar_.stars.scale.setScalar(1);
          jar_.flying.material.color.set(STAR_COLORS[state.stars]);
          state.stars += 1;
          // 罐里当场少一颗，飞出来的那颗是它的替身
          setStars(state.stars);
          jarMotion = 1;
          result.message = `从罐子里取出一颗纸星星，展开来写着：${STAR_WORDS[state.stars - 1]}`;
          result.sound = 'paper';
        }
        break;
      case 'cards':
        // 上一张还没挂回去就又点了一下：先把它放回原处，再拿下一张
        if (reading >= 0) cards_.mesh.setMatrixAt(reading, cards_.rest[reading]);
        reading = state.card;
        result.message = `第 ${state.card + 1} 张小卡片被拿起来看了一眼，上面写着：${CARD_WORDS[state.card]}`;
        state.card = (state.card + 1) % CARD_WORDS.length;
        result.sound = 'paper';
        break;
      case 'cushion':
        result.message = '拍了拍沙发上的抱枕，它鼓了一下，又软软地塌回去';
        result.sound = 'pop';
        break;
      case 'blanket':
        result.message = '拉了拉扶手椅上的格子毯，把耷拉下来的一角掖好了';
        result.sound = 'whoosh';
        break;
      case 'mat':
        // 从现在翻到的角度接着翻，翻到下一个整圈为止
        matFrom = mat_.pivot.rotation.x;
        matTo = (Math.floor(matFrom / (Math.PI * 2)) + 1) * Math.PI * 2;
        result.message = '拎起门口的地垫抖了抖，上面的雪沫子都落在了门外';
        result.sound = 'whoosh';
        break;
      case 'slippers':
        state.slippers = !state.slippers;
        slippersFrom = slippers_.rotation.y;
        // 转过去以后鞋尖朝着壁炉那一侧
        slippersTo = state.slippers ? -1.3 : 0;
        result.message = state.slippers ? '两只拖鞋自己挪了挪，转过来朝着壁炉' : '两只拖鞋又转了回去，像是等着谁来穿';
        result.sound = 'pop';
        break;
      case 'fruit':
        state.fruit = !state.fruit;
        fruit_.loose.visible = true;
        fruitFrom = fruitAt;
        fruitTo = state.fruit ? 1 : 0;
        result.message = state.fruit ? '从篮子里拿了一只橘子出来，放在了矮柜边上' : '顺手把那只橘子放回了篮子里';
        result.sound = 'pop';
        break;
      case 'mistletoe':
        result.message = '槲寄生晃了晃。站在它下面的人，按规矩要抱一下';
        result.sound = 'sleigh';
        break;
      case 'sillcandle':
        state.sill = !state.sill;
        result.message = state.sill ? '窗台上的蜡烛又点着了，给还没到家的人留着' : '窗台上的蜡烛吹灭了，一缕烟贴着窗玻璃散开';
        result.sound = state.sill ? 'chime' : 'whoosh';
        break;
      case 'nutcracker':
        result.message = '胡桃夹子兵碰了一下鞋跟，抬起手敬了一个礼';
        result.sound = 'bell';
        break;
      case 'yarn':
        state.yarn = !state.yarn;
        yarnFrom = yarnAt;
        yarnTo = state.yarn ? 1 : 0;
        result.message = state.yarn ? '一团红毛线从篮子里滚了出来，在地板上拖出一条长长的线' : '毛线团顺着那条红线，又滚回了篮子里';
        result.sound = 'pop';
        break;
      default:
        return false;
    }
    return true;
  }

  // age 是每个互动点上一次被点以后过了几秒，clock 是炉火用的时间（窗台蜡烛的火苗跟着它跳）。
  // calm 为真时只留缓慢的动效：撒出去的金粉、红心和雪沫都省掉，东西自己的动作照常。
  function update({ age, clock, step, calm }) {
    // 日历：每一扇门从它自己开始动的那一刻算起，先甩过头一点再弹回来停住；已经停住的门不再去动它。
    // 一轮读完时所有门一起合上，隔半秒第一扇再打开。
    calendarTime += step;
    // 到了重置时定下的时刻：把第一扇门重新打开。
    if (reopenAt >= 0 && calendarTime >= reopenAt) {
      doorFrom[0] = doorAngle[0];
      doorTo[0] = DOOR_OPEN;
      doorSince[0] = calendarTime;
      reopenAt = -1;
    }
    for (let i = 0; i < doorCount; i++) {
      const since = calendarTime - doorSince[i];
      const angle = since <= 0 ? doorFrom[i] : since < 0.7 ? lerp(doorFrom[i], doorTo[i], spring(since / 0.6)) : doorTo[i];
      if (Math.abs(angle - doorAngle[i]) > 0.0002) {
        doorAngle[i] = angle;
        putDoor(i, angle);
      }
    }
    // 开门的那一下，门后撒出一点金粉
    const justOpened = calendarTime - sparkleSince;
    calendar_.sparkle.points.visible = !calm && justOpened >= 0 && justOpened < 0.8;
    if (calendar_.sparkle.points.visible) {
      calendar_.sparkle.points.position.set(calendar_.doorX[sparkleIndex], calendar_.doorY[sparkleIndex] - 0.053, 0.09);
      calendar_.sparkle.uniforms.uAge.value = justOpened;
    }

    // 书：那一页从右边立起来，翻过去落在左边
    const b = age.book;
    book_.leaf.visible = b < 0.65;
    if (book_.leaf.visible) book_.pivot.rotation.z = Math.PI * easeInOut(b / 0.65);

    // 纸星星罐：飞出来的星星从罐口升起来，转着，升到最高处慢慢缩没；回罐的时候，罐里的星星一下子涨满
    const j = age.jar;
    if (jarMotion === 1) {
      const t = j / 1.5;
      jar_.flying.visible = t < 1;
      if (jar_.flying.visible) {
        jar_.flying.position.set(JAR[0], JAR[1] + 0.26 + 0.2 * easeOut(t * 1.6), JAR[2]);
        jar_.flying.rotation.set(0.3, j * 4, 0);
        jar_.flying.scale.setScalar(Math.max(0.001, t > 0.72 ? 1 - ease((t - 0.72) / 0.28) : 1));
      } else jarMotion = 0;
    } else if (jarMotion === 2) {
      const t = j / 0.5;
      jar_.stars.scale.setScalar(Math.max(0.001, spring(t)));
      if (t >= 1) {
        jar_.stars.scale.setScalar(1);
        jarMotion = 0;
      }
    }

    // 卡片：正被读的那一张像是从绳子上取了下来，往屋里这边抬起来一点，底边轻轻翘着，看清楚了再挂回去
    if (reading >= 0) {
      const c = age.cards;
      if (c < 1.9) {
        const lift = Math.pow(Math.sin(Math.PI * Math.min(1, c / 1.9)), 0.7);
        euler.set(-0.5 * lift, 0, CARD_TILT[reading] + 0.08 * Math.sin(c * 9) * (1 - c / 1.9));
        matrix.makeRotationFromEuler(euler);
        matrix.setPosition(cards_.hang[reading].x, cards_.hang[reading].y + 0.03 * lift, cards_.hang[reading].z + 0.07 * lift);
        cards_.mesh.setMatrixAt(reading, matrix);
        cards_.mesh.instanceMatrix.needsUpdate = true;
      } else {
        cards_.mesh.setMatrixAt(reading, cards_.rest[reading]);
        cards_.mesh.instanceMatrix.needsUpdate = true;
        reading = -1;
      }
    }

    // 抱枕：鼓起来又塌回去，像被拍了一下
    const p = age.cushion;
    if (p < 1.6) {
      const k = Math.sin(p * 9) * Math.exp(-p * 3.4);
      cushion_.scale.set(1 - 0.09 * k, 1 + 0.2 * k, 1 - 0.07 * k);
    } else if (cushion_.scale.y !== 1) cushion_.scale.setScalar(1);

    // 格子毯：往上提一提再落下。转的时候绕毯子自己的中心转，位移把多出来的那一点抵消掉。
    const t = age.blanket;
    if (t < 1) {
      const k = Math.sin(Math.PI * t);
      const angle = -0.04 * k;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      blanket.rotation.z = angle;
      blanket.position.x = blanketPivot.x - (blanketPivot.x * cos - blanketPivot.y * sin);
      blanket.position.y = 0.06 * k + blanketPivot.y - (blanketPivot.x * sin + blanketPivot.y * cos);
    } else if (blanket.rotation.z !== 0) {
      blanket.rotation.z = 0;
      blanket.position.x = 0;
      blanket.position.y = 0;
    }

    // 地垫：绕着靠屋里的一条边翻一个跟头，翻到一半抖落一片雪沫
    const m = age.mat;
    mat_.pivot.rotation.x = m < 0.9 ? lerp(matFrom, matTo, easeInOut(m / 0.9)) : matTo;
    mat_.dust.points.visible = !calm && m > 0.12 && m < 0.8;
    if (mat_.dust.points.visible) mat_.dust.uniforms.uAge.value = m - 0.12;

    // 拖鞋：轻轻跳一下，落地的时候已经换了个方向
    const s = age.slippers;
    if (s < 0.8) {
      const k = ease(s / 0.8);
      slippers_.rotation.y = lerp(slippersFrom, slippersTo, k);
      slippers_.position.y = 0.06 * Math.sin(Math.PI * k);
    }

    // 橘子：从篮口滚出来，停在篮子前面；再点一下原路滚回去
    const f = age.fruit;
    if (fruit_.loose.visible) {
      const along = lerp(fruitFrom, fruitTo, ease(f / 0.9));
      fruitAt = along;
      if (fruitTo === 0 && f >= 0.9) fruit_.loose.visible = false;
      else {
        fruit_.loose.position.set(lerp(FRUIT[0] + 0.01, FRUIT[0] - 0.03, along), lerp(FRUIT[1] + 0.082, FRUIT[1] + 0.04, along) + Math.sin(Math.PI * along) * 0.05, lerp(FRUIT[2] + 0.01, FRUIT[2] + 0.2, along));
        fruit_.loose.rotation.x = along * 5;
      }
    }

    // 槲寄生：像被碰了一下，左右晃着慢慢停下来，底下飘出几颗小红心
    const w = age.mistletoe;
    const damp = Math.exp(-w * 1.6);
    mistletoe_.pivot.rotation.x = 0.2 * Math.sin(w * 4.4) * damp;
    mistletoe_.pivot.rotation.z = 0.14 * Math.sin(w * 3.6 + 0.9) * damp;
    mistletoe_.hearts.points.visible = !calm && w < 1.7;
    if (mistletoe_.hearts.points.visible) mistletoe_.hearts.uniforms.uAge.value = w;

    // 窗台上的蜡烛：点燃和吹灭之间慢慢过渡。吹灭以后的头几秒，烛芯上冒一缕烟
    sill += ((state.sill ? 1 : 0) - sill) * Math.min(1, step * 7);
    sill_.flame.mesh.visible = sill > 0.02;
    if (sill_.flame.mesh.visible) {
      sill_.flame.uniforms.uTime.value = clock;
      sill_.flame.uniforms.uLevel.value = sill;
    }
    sill_.smoke.points.visible = !state.sill && age.sillcandle < 3.6;
    if (sill_.smoke.points.visible) {
      sill_.smoke.uniforms.uTime.value = clock;
      sill_.smoke.uniforms.uAmount.value = Math.sin(Math.min(1, age.sillcandle / 3.6) * Math.PI);
    }

    // 胡桃夹子兵：先踮一下脚，右臂抬到帽檐边上停一会儿，再放下来
    const n = age.nutcracker;
    nutcracker_.arm.rotation.z = 2.55 * easeOut(n / 0.4) * (1 - ease((n - 1.7) / 0.5));
    nutcracker_.body.position.y = NUTCRACKER[1] + 0.012 * Math.sin(Math.PI * Math.min(1, n / 0.28));

    // 毛线团：沿着来时的那条线滚过去、滚回来。球转了多少由它滚过的路程算，滚到哪儿都对得上
    const y = age.yarn;
    if (y < 1.2 || yarnAt !== yarnTo) {
      if (!yarnLength) yarnLength = yarn_.curve.getLength();
      const at = lerp(yarnFrom, yarnTo, easeInOut(y / 1.2));
      yarn_.curve.getPointAt(Math.max(0.001, Math.min(0.999, at)), point);
      yarn_.curve.getTangentAt(Math.max(0.001, Math.min(0.999, at)), tangent);
      yarn_.ball.position.copy(point);
      // 往回滚的时候路线的方向反过来，所以按走的方向取正负
      const heading = yarnTo > yarnFrom ? 1 : -1;
      axis.set(tangent.z * heading, 0, -tangent.x * heading).normalize();
      yarn_.ball.rotateOnWorldAxis(axis, ((at - yarnAt) * yarnLength) / 0.066);
      yarnAt = at;
    }
    yarn_.thread.visible = state.yarn && yarnAt > 0.999;
  }

  reset();
  return { meshes, wall, state, trigger, update, reset };
}
