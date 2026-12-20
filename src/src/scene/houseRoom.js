import * as THREE from 'three';
import { HALF, ball, stick, box, cyl, rbox, paint, merge, pose, put, carve, createRandom, repeatUV } from './houseKit.js';
import { rugTexture, ovalRugTexture, plaidTexture, shadeTexture } from './houseTextures.js';

// 房间本身：地板、四面原木墙、房梁、窗和门，壁炉，以及几件大件家具（扶手椅、沙发、矮桌、矮柜、落地灯）。
// 这里只管把东西搭出来。不会动的零件都放进几只“桶”里（见 houseKit），最后每只桶合并成一个网格：
// 不归任何一面墙的东西放在主体那一套桶里；归某一面墙的东西（墙上的原木、窗、门、壁炉……）放在那一面墙自己的那一套桶里，
// 镜头转到哪一侧，那一面墙连同挂在它上面的东西就能整组藏起来，由 house.js 去做。
// 会动的部分（门扇、窗帘、格子毯、要往炉子里添的柴）各自成一个网格，交给 house.js 去动。
// 后来加的那些点了会动的小东西（抱枕、拖鞋、毛线团、门上的卡片等）不在这里，在 houseExtras.js 里；
// 右墙和前墙上靠着、挂着的家具和摆设在 houseWalls.js 里。

export const ROOM = { left: -3.6, right: 3.6, back: -6, front: 0, top: 3.2, log: 0.115, course: 0.2 };
export const WINDOW = { left: 0.75, right: 2.45, bottom: 1.0, top: 2.75 };
// 门在后墙靠右墙角的地方。屋子补上右墙以后，墙角被原木占住了，所以门比原来窄了一点，门框不伸进墙角里。
export const DOOR = { left: 2.72, right: 3.5, top: 2.14 };
// 门上那根系卡片的麻绳，位置按门扇自己的坐标写（门扇的转轴处是原点，见下面的 door）。
// 绳子中间往下垂一点（sag），cardRopeY 算出绳子上某一点的高度；CARD_HANGS 是六张卡片各自挂在什么位置。
export const CARDS = { from: -0.08, to: -0.62, top: 1.97, sag: 0.06, z: 0.03 };
export const CARD_HANGS = [0, 1, 2, 3, 4, 5].map((i) => -0.14 - i * 0.096);
export const cardRopeY = (x) => CARDS.top - Math.sin(((x - CARDS.from) / (CARDS.to - CARDS.from)) * Math.PI) * CARDS.sag;
// 壁炉在左墙上。face 是石头面的位置，mouth 是炉膛的洞口，mantel 是壁炉架的面。
export const FIRE = { back: -4.2, front: -2.8, face: -3.18, mouthBack: -3.94, mouthFront: -3.06, mouthTop: 0.8, floor: 0.12, mantel: 1.44 };
export const CHAIR = [-1.1, -1.1];
export const SOFA = [-0.74, -5.5];
export const TABLE = [-0.2, -3.75];
export const TABLE_TOP = 0.425;
export const SIDEBOARD = [1.6, -5.72];
export const SIDEBOARD_TOP = 0.845;
export const LAMP = [0.5, -5.3];
export const LOGS = [-3.21, -1.72];

// 木头的颜色沿用树下那座小木屋的（props.js 里的 makeCabin），进到屋里才觉得是同一座木屋。
const C = {
  log: '#8a5e3a', end: '#d2b183', trim: '#eadcc2', door: '#54341d', doorLight: '#624025', batten: '#36200f', knob: '#e6b34f',
  stone: '#8d94a8', cap: '#5f6576', mortar: '#343842', soot: '#0b0705', lintel: '#a7adbd',
  floor: '#70492b', slab: '#1c110a', baseboard: '#4a2d1a', walnut: '#5a371f', beam: '#a87444',
  rust: '#a8563a', rustLight: '#bb6a4c', rustDark: '#8a452a', green: '#2f6b4a', greenLight: '#3a7d59', greenDark: '#26573d',
  cream: '#efe3cc', red: '#c8203c', brass: '#e6b34f', leaf: '#1f5a35', leafLight: '#2f7a48', black: '#1b1c22', iron: '#2a2d35',
  bark: '#5a3a24', curtain: '#a8263a', basket: '#c08c58', basketDark: '#8f6038', twine: '#d9c9a2',
};
const BULBS = [[1.7, 1.1, 0.42], [1.7, 0.38, 0.32], [0.45, 1.5, 0.65], [0.75, 1.2, 1.8]];
// 壁炉用的几种石头：有冷灰，也有带一点暖色的
const STONES = ['#8d94a8', '#9ba1b1', '#7e8698', '#a49b8e', '#8e8b86', '#959cac'];

function floor(kit, random) {
  const { left, right, front, back } = ROOM;
  const columns = 45;
  const pitch = (right - left) / columns;
  const color = new THREE.Color();
  for (let i = 0; i < columns; i++) {
    const x = left + (i + 0.5) * pitch;
    let z = front;
    while (z > back) {
      const length = Math.min(z - back, 0.9 + random() * 0.8);
      // 每块地板的颜色深浅都不一样，接缝处留一条窄缝，灯光落进去才看得出是一块一块的
      color.set(C.floor).multiplyScalar(0.84 + random() * 0.3).offsetHSL((random() - 0.5) * 0.012, 0, 0);
      kit.add('wood', box(pitch - 0.008, 0.04, length - 0.008, x, -0.02, z - length / 2), color.clone());
      z -= length;
    }
  }
  // 地板下面是一块厚木座，比房间四周各宽出一点。从前面看，房间像是摆在展示台上的一个娃娃屋。
  // 木座的顶面比地板低一点点，但比最下一层原木的底还高：这样墙脚不会留出一条缝，从很低的镜头也看不到屋外。
  kit.add('wood', box(right - left + 0.5, 0.26, front - back + 0.3, 0, -0.142, (front + back) / 2 + 0.15), C.slab);
}

function walls(kit, random) {
  const { left, right, back, front, log, course } = ROOM;
  const base = new THREE.Color(C.log);
  const end = new THREE.Color(C.end);
  const tint = new THREE.Color();
  const shade = new THREE.Color();
  // 一根横放的原木。along 是它沿着的那条轴，cross 是它在另一条轴上的位置。两头的截面是浅色的。
  // 左墙、右墙、前墙这三套桶里的小零件并桶：松针放进布那只桶，小铜件放进光滑零件那只桶（见 houseKit 里的 alias）。
  // 后墙那套不并：小树、落地灯这些大件要用自己的质感。
  const soft = { pine: 'cloth', metal: 'gloss' };
  const scope = (name) => kit.scope(name, soft);
  const piece = (set, along, from, to, cross, y) => {
    const geometry = repeatUV(new THREE.CylinderGeometry(log, log, to - from, 10, 1).rotateZ(HALF), 1, (to - from) / 0.45);
    if (along === 'z') geometry.rotateY(HALF);
    if (along === 'x') geometry.translate((from + to) / 2, y, cross);
    else geometry.translate(cross, y, (from + to) / 2);
    const paintLog = (x, yy, z, nx, ny, nz) => {
      if (Math.abs(along === 'x' ? nx : nz) > 0.9) return end;
      // 靠近地面的原木略暗一些，墙脚像是积着一点阴影
      return shade.copy(tint).multiplyScalar(0.74 + 0.26 * Math.min(1, yy / 1.1));
    };
    set.add('wood', geometry, paintLog);
  };
  const vary = (source) => tint.copy(base).multiplyScalar(0.9 + source() * 0.2).offsetHSL((source() - 0.5) * 0.012, (source() - 0.5) * 0.04, 0);

  // 四面墙各归各的一套桶（kit.scope），镜头转到哪一侧，那一面墙就整组藏起来。
  // 每一根原木分成三段：中间一大段归这面墙自己，两头伸进旁边两面墙里的那一小段算在旁边那面墙的名下。
  // 这样旁边的墙让开的时候，那一小段跟着一起走，这面墙到墙角就齐平截断，不会在屋子边上伸出一截原木头。
  // 后墙的原木沿 x 轴，要给窗和门留出洞。它和左右两面墙错开半层，墙角处互相咬住。
  for (let y = 0.1; y <= 3.1; y += course) {
    vary(random);
    const holes = [];
    if (y + log > WINDOW.bottom && y - log < WINDOW.top) holes.push([WINDOW.left, WINDOW.right]);
    if (y - log < DOOR.top) holes.push([DOOR.left, DOOR.right]);
    piece(scope('left'), 'x', left - 0.25, left, back - log, y);
    for (const [from, to] of carve(left, right, holes)) piece(kit.scope('back'), 'x', from, to, back - log, y);
    piece(scope('right'), 'x', right, right + 0.25, back - log, y);
  }
  // 左墙的原木沿 z 轴，两头各有一小段伸进后墙和前墙里。
  for (let y = 0.2; y <= 3.1; y += course) {
    vary(random);
    piece(kit.scope('back'), 'z', back - 0.25, back, left - log, y);
    piece(scope('left'), 'z', back, front, left - log, y);
    piece(scope('front'), 'z', front, front + 0.25, left - log, y);
  }
  // 右墙和前墙是后来补上的，做法和原来那两面一样，只是换了一面。它们用自己的一份随机数，
  // 原来那两面墙上每根原木的深浅、地板和壁炉上的每一块石头都和补墙以前一模一样。
  const later = createRandom(9);
  for (let y = 0.1; y <= 3.1; y += course) {
    vary(later);
    piece(scope('left'), 'x', left - 0.25, left, front + log, y);
    piece(scope('front'), 'x', left, right, front + log, y);
    piece(scope('right'), 'x', right, right + 0.25, front + log, y);
  }
  for (let y = 0.2; y <= 3.1; y += course) {
    vary(later);
    piece(kit.scope('back'), 'z', back - 0.25, back, right + log, y);
    piece(scope('right'), 'z', back, front, right + log, y);
    piece(scope('front'), 'z', front, front + 0.25, right + log, y);
  }
}

function windowFrame(kit) {
  const { left, right, bottom, top } = WINDOW;
  const back = ROOM.back;
  const middle = (left + right) / 2;
  const height = top - bottom;
  const center = bottom + height / 2;
  // 洞口里侧的一圈衬板和窗台是浅色木头，和木屋外面的窗框一样
  kit.add('wood', box(0.035, height, 0.26, left + 0.0175, center, back - 0.115), C.trim);
  kit.add('wood', box(0.035, height, 0.26, right - 0.0175, center, back - 0.115), C.trim);
  kit.add('wood', box(right - left, 0.035, 0.26, middle, top - 0.0175, back - 0.115), C.trim);
  kit.add('wood', box(right - left, 0.035, 0.26, middle, bottom + 0.0175, back - 0.115), C.trim);
  // 窗棂：一竖一横，把窗分成四格
  kit.add('wood', box(0.042, height - 0.07, 0.045, middle, center, back - 0.17), C.trim);
  kit.add('wood', box(right - left - 0.07, 0.042, 0.045, middle, bottom + height * 0.58, back - 0.17), C.trim);
  // 房间里这一面的窗框和窗台
  kit.add('wood', box(0.1, height + 0.2, 0.045, left - 0.038, center + 0.05, back + 0.0275), C.trim);
  kit.add('wood', box(0.1, height + 0.2, 0.045, right + 0.038, center + 0.05, back + 0.0275), C.trim);
  kit.add('wood', box(right - left + 0.18, 0.1, 0.045, middle, top + 0.038, back + 0.0275), C.trim);
  kit.add('wood', box(right - left + 0.24, 0.045, 0.2, middle, bottom - 0.0225, back + 0.11), C.trim);
  // 窗帘杆：两端各有一个铜球，中间用两个托架固定在墙上
  kit.add('metal', cyl(0.013, 0.013, 2.2, 0, 0, 0, 10).rotateZ(HALF).translate(middle, top + 0.2, back + 0.17), C.iron);
  for (const side of [-1, 1]) {
    kit.add('metal', ball(0.03, 0.03, 0.03, middle + side * 1.11, top + 0.2, back + 0.17, 10, 7), C.brass);
    kit.add('metal', stick([middle + side * 0.9, top + 0.2, back + 0.02], [middle + side * 0.9, top + 0.2, back + 0.17], 0.009, 0.009, 6), C.iron);
  }
}

// 一幅窗帘：一条有褶子的薄布。布是有厚度的实体（不是一片双面的薄面），所以只画正面就够了。
// 靠窗帘杆两头的一边固定不动，开合时布从这一边向中间拉开或收拢。
function curtainGeometry(width, height) {
  const samples = 44;
  const amplitude = 0.038;
  const half = 0.008;
  const center = Array.from({ length: samples + 1 }, (_, i) => {
    const t = i / samples;
    return [t * width, Math.sin(t * Math.PI * 12) * amplitude];
  });
  const line = (sign) => center.map(([x, y], i) => {
    const [ax, ay] = center[Math.max(0, i - 1)];
    const [bx, by] = center[Math.min(samples, i + 1)];
    const length = Math.hypot(bx - ax, by - ay) || 1;
    return [x - ((by - ay) / length) * sign * half, y + ((bx - ax) / length) * sign * half];
  });
  const front = line(1);
  const back = line(-1).reverse();
  const shape = new THREE.Shape();
  shape.moveTo(front[0][0], front[0][1]);
  for (const [x, y] of front.slice(1)) shape.lineTo(x, y);
  for (const [x, y] of back) shape.lineTo(x, y);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }).rotateX(-HALF);
  return geometry;
}

function door(kit, lights) {
  const { left, right, top } = DOOR;
  const back = ROOM.back;
  const middle = (left + right) / 2;
  const width = right - left - 0.09;
  // 门楣上一盏小灯：铜托架从墙上伸出来，托着一段蜡烛。门的这一角离炉火和落地灯都远，没有它就是一片黑。
  // 它不真的照明，只是自己亮着，看着像给回来的人留的一盏灯。
  const [lx, ly] = [middle, top + 0.3];
  kit.add('metal', merge([
    paint(box(0.05, 0.09, 0.014, lx, ly - 0.05, back + 0.032), C.brass),
    paint(stick([lx, ly - 0.05, back + 0.04], [lx, ly, back + 0.19], 0.008, 0.008, 6), C.brass),
    paint(cyl(0.032, 0.036, 0.012, lx, ly + 0.004, back + 0.19, 10), C.brass),
  ]));
  kit.add('gloss', cyl(0.02, 0.022, 0.11, lx, ly + 0.066, back + 0.19, 10), '#f4ead6');
  lights.push({ position: [lx, ly + 0.15, back + 0.19], color: [2.0, 1.35, 0.5], size: 1.05, phase: 0.15 });
  // 门洞里侧的衬板和门外的夜色
  kit.add('wood', box(0.03, top, 0.26, left + 0.015, top / 2, back - 0.125), C.batten);
  kit.add('wood', box(0.03, top, 0.26, right - 0.015, top / 2, back - 0.125), C.batten);
  kit.add('wood', box(width, 0.03, 0.26, middle, top - 0.015, back - 0.125), C.batten);
  kit.add('wood', box(width + 0.1, top + 0.1, 0.02, middle, top / 2, back - 0.3), '#070c1e');
  // 门框
  kit.add('wood', box(0.1, top + 0.1, 0.045, left - 0.038, (top + 0.1) / 2, back + 0.0275), C.trim);
  kit.add('wood', box(0.1, top + 0.1, 0.045, right + 0.038, (top + 0.1) / 2, back + 0.0275), C.trim);
  kit.add('wood', box(width + 0.18, 0.1, 0.045, middle, top + 0.038, back + 0.0275), C.trim);
  kit.add('wood', box(width + 0.1, 0.025, 0.24, middle, 0.0125, back + 0.1), C.baseboard);

  // 门扇：竖木板拼成，外面压两道横带，门把是铜的，门上挂着花环。
  // 门扇以靠墙角的一边为轴（坐标原点在这里），整扇门绕着它转。
  const parts = [];
  const plank = width / 4;
  for (let i = 0; i < 4; i++) parts.push(paint(box(plank - 0.004, 2.1, 0.045, -width + plank * (i + 0.5), 1.05, 0), i % 2 ? C.doorLight : C.door));
  for (const y of [0.42, 1.68]) parts.push(paint(box(width - 0.05, 0.075, 0.018, -width / 2, y, 0.0315), C.batten));
  parts.push(paint(ball(0.03, 0.03, 0.03, -width + 0.09, 1.02, 0.05, 10, 7), C.knob));
  for (const y of [0.5, 1.6]) parts.push(paint(box(0.035, 0.11, 0.014, -0.02, y, 0.029), C.black));
  const wreath = [];
  wreath.push(paint(new THREE.TorusGeometry(0.19, 0.052, 8, 24), C.leaf));
  for (const [dx, dy] of [[-0.15, 0.07], [0.02, 0.19], [0.17, 0.03], [-0.09, -0.16], [0.14, -0.14]]) {
    wreath.push(paint(ball(0.026, 0.026, 0.026, dx, dy, 0.04, 7, 5), C.red));
  }
  for (const side of [-1, 1]) {
    wreath.push(paint(ball(0.062, 0.032, 0.02).rotateZ(side * 0.55).translate(side * 0.055, -0.235, 0.045), C.red));
  }
  wreath.push(paint(ball(0.024, 0.02, 0.02, 0, -0.225, 0.055, 8, 5), C.brass));
  parts.push(merge(put(wreath, pose(-width / 2, 1.36, 0.055))));
  // 门的上半截（上面那道横带和门顶之间）横着系一根麻绳，两头用铜钉钉住，绳子中间往下垂一点。
  // 绳子上挂的那串小卡片要一张张动起来，所以不在这里画，在 houseExtras.js 里另外做成一组。
  const line = Array.from({ length: 11 }, (_, k) => {
    const t = k / 10;
    const x = CARDS.from + (CARDS.to - CARDS.from) * t;
    return new THREE.Vector3(x, cardRopeY(x), CARDS.z);
  });
  parts.push(paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 24, 0.0035, 5), C.twine));
  // 每张卡片用一小段线拴在绳子上
  for (const x of CARD_HANGS) parts.push(paint(cyl(0.0012, 0.0012, 0.014, x, cardRopeY(x) - 0.007, CARDS.z, 4), C.twine));
  for (const x of [CARDS.from, CARDS.to]) parts.push(paint(ball(0.011, 0.011, 0.008, x, CARDS.top, CARDS.z - 0.002, 8, 5), C.brass));
  const pivot = new THREE.Group();
  pivot.position.set(right - 0.045, 0.02, back - 0.075);
  // 门扇不用给炉火投影：门嵌在后墙的墙洞里，炉火在屋子另一头斜着照过来，门的影子落在墙角外头，看不出来。
  pivot.add(kit.mesh('wood', parts, false));
  return pivot;
}

function beams(kit) {
  const { left, right, back, front } = ROOM;
  const run = front - back - 0.2;
  const middle = (front + back) / 2;
  // 四面墙顶上各压着一根横梁，各自归那一面墙。前后两面的横梁通到两头，把墙角包住；
  // 左右两面的横梁架在它们中间，两头都藏在前后的横梁里。这样哪一面墙让开，都不会有横梁伸到屋子外面去。
  const across = right - left;
  kit.scope('back').add('wood', box(across, 0.2, 0.2, 0, 3.3, back + 0.1), '#96683c');
  kit.scope('front').add('wood', box(across, 0.2, 0.2, 0, 3.3, front - 0.1), '#96683c');
  kit.scope('left').add('wood', box(0.2, 0.2, run, left - 0.02, 3.3, middle), '#96683c');
  kit.scope('right').add('wood', box(0.2, 0.2, run, right + 0.02, 3.3, middle), '#96683c');
  // 每一面墙顶上都有几根伸进屋里一小截的房梁。屋顶没有画出来，所以它们只伸出一小截，前端的截面是浅色的。
  // 前后两面墙上的顺着屋子前后方向伸，左右两面墙上的顺着左右方向伸，两拨错开，不会撞在一起。
  const stub = (set, axis, at, along) => {
    const geometry = axis === 'z' ? new THREE.CylinderGeometry(0.095, 0.095, 1.5, 10).rotateX(HALF) : new THREE.CylinderGeometry(0.095, 0.095, 1.5, 10).rotateZ(HALF);
    set.add('wood', repeatUV(geometry, 1, 3.4).translate(...(axis === 'z' ? [at, 3.5, along] : [along, 3.5, at])), (px, py, pz, nx, ny, nz) => (Math.abs(axis === 'z' ? nz : nx) > 0.9 ? C.end : C.beam));
  };
  for (const x of [-3.05, -1.52, 0, 1.52, 3.05]) {
    stub(kit.scope('back'), 'z', x, back + 0.65);
    stub(kit.scope('front'), 'z', x, front - 0.65);
  }
  // 左右两面墙上的房梁只立在屋子中段：两头要给前后两面墙上伸过来的房梁让地方
  for (const z of [-4.1, -3.0, -1.9]) {
    stub(kit.scope('left'), 'x', z, left + 0.65);
    stub(kit.scope('right'), 'x', z, right - 0.65);
  }
  // 每一面墙上都有一根檩条，横着把这一面墙上的几根梁连起来。檩条的两头和旁边那面墙的里面对齐，
  // 旁边的墙让开的时候，它看上去像是齐着墙锯断的，不会悬在半空。
  kit.scope('back').add('wood', repeatUV(new THREE.BoxGeometry(across, 0.17, 0.17), 16, 1).translate(0, 3.52, back + 1.34), C.beam);
  kit.scope('front').add('wood', repeatUV(new THREE.BoxGeometry(across, 0.17, 0.17), 16, 1).translate(0, 3.52, front - 1.34), C.beam);
  // 左右两面墙上的檩条只在中段，架在那三根房梁的头上
  for (const [set, x] of [[kit.scope('left'), left + 1.34], [kit.scope('right'), right - 1.34]]) {
    set.add('wood', repeatUV(new THREE.BoxGeometry(0.17, 0.17, 2.7), 6, 1).translate(x, 3.52, -3), C.beam);
  }
}

function baseboards(kit) {
  const { left, right, back, front } = ROOM;
  // 踢脚线沿着四面墙脚绕一圈，门口那里断开。墙藏起来的时候踢脚线留着：地上还有一圈矮矮的边，
  // 看得出墙的边界在哪里，靠墙放着的东西也不会像是摆在一块光秃秃的木板上。
  kit.add('wood', box(DOOR.left - 0.1 - left, 0.1, 0.024, (left + DOOR.left - 0.1) / 2, 0.05, back + 0.012), C.baseboard);
  kit.add('wood', box(0.024, 0.1, front - back, left + 0.012, 0.05, (front + back) / 2), C.baseboard);
  kit.add('wood', box(0.024, 0.1, front - back, right - 0.012, 0.05, (front + back) / 2), C.baseboard);
  kit.add('wood', box(right - left, 0.1, 0.024, 0, 0.05, front - 0.012), C.baseboard);
}

function fireplace(kit, random) {
  const { back, front, face, mouthBack, mouthFront, mouthTop, floor: mouthFloor, mantel } = FIRE;
  const wall = ROOM.left;
  const depth = face - wall;
  const middle = (back + front) / 2;
  const rowHeight = 0.2;
  const rows = 15;
  const jamb = 0.13;
  const tint = new THREE.Color();
  const stone = () => {
    tint.set(STONES[Math.floor(random() * STONES.length)]).multiplyScalar(0.84 + random() * 0.3);
    return tint.clone();
  };
  const inner = 0.05;

  // 石头缝里的芯：深色的泥。炉膛的顶、后墙和底是另外三块，烧得发黑。
  kit.add('stone', box(depth - 0.06, mouthTop, mouthBack - back - inner, wall + (depth - 0.06) / 2, mouthTop / 2, (back + inner + mouthBack) / 2), C.mortar);
  kit.add('stone', box(depth - 0.06, mouthTop, front - mouthFront - inner, wall + (depth - 0.06) / 2, mouthTop / 2, (mouthFront + front - inner) / 2), C.mortar);
  kit.add('stone', box(depth - 0.06, ROOM.top - mouthTop, front - back - inner * 2, wall + (depth - 0.06) / 2, (ROOM.top + mouthTop) / 2, middle), C.soot);
  kit.add('stone', box(0.06, mouthTop, mouthFront - mouthBack, wall + 0.03, mouthTop / 2, middle), C.soot);
  kit.add('stone', box(depth, mouthFloor, mouthFront - mouthBack + 0.04, wall + depth / 2, mouthFloor / 2, middle), C.cap);

  // 正面一层一层地砌石头。每块石头宽窄、深浅都不一样，凸出来多少也不一样，墙面才有凹凸。
  for (let row = 0; row < rows; row++) {
    const y = row * rowHeight + rowHeight / 2;
    let spans = [[back + 0.07, front - 0.07]];
    if (row < 4) {
      spans = [[back + 0.07, mouthBack - jamb], [mouthFront + jamb, front - 0.07]];
      // 洞口两侧是两列长条石头
      for (const z of [mouthBack - jamb / 2, mouthFront + jamb / 2]) kit.add('stone', box(0.11, rowHeight - 0.02, jamb - 0.02, face + 0.02, y, z), C.lintel);
    } else if (row === 4) {
      spans = [[back + 0.07, mouthBack - jamb], [mouthFront + jamb, front - 0.07]];
      // 洞口上面压着一整条过梁石
      kit.add('stone', box(0.12, rowHeight - 0.02, mouthFront - mouthBack + jamb * 2 - 0.02, face + 0.025, y, middle), C.lintel);
    }
    for (const [from, to] of spans) {
      let z = from;
      while (z < to - 0.01) {
        const span = Math.min(to - z, 0.16 + random() * 0.3);
        const proud = random() * 0.016;
        kit.add('stone', box(0.07 + proud, rowHeight - 0.022, span - 0.022, face - 0.035 + proud / 2, y, z + span / 2), stone());
        z += span;
      }
    }
    // 两个侧面的石头，一直包到正面，把墙角占住
    for (const z of [back + 0.035, front - 0.035]) kit.add('stone', box(depth, rowHeight - 0.022, 0.07, wall + depth / 2, y, z), stone());
  }
  // 洞口两侧朝着炉膛的那一面离火最近，被烟熏黑了。不盖一层黑的话，这两条窄面会被炉火照得发白，像两根灯管。
  for (const z of [mouthBack + 0.005, mouthFront - 0.005]) kit.add('stone', box(0.13, mouthTop, 0.012, face + 0.03, mouthTop / 2, z), '#17120e');
  // 顶上一整块石板
  kit.add('stone', box(depth + 0.06, 0.2, front - back + 0.06, wall + (depth + 0.06) / 2, ROOM.top - 0.1, middle), C.lintel);
  // 炉前一块石头地台，比地板高出一小截
  kit.add('stone', box(0.46, 0.08, front - back + 0.2, face + 0.23, 0.04, middle), C.cap);

  // 壁炉架：一块厚木板，底下两个小托架
  kit.add('wood', box(0.2, 0.09, front - back + 0.22, face + 0.09, mantel - 0.045, middle), C.walnut);
  for (const z of [back + 0.13, front - 0.13]) kit.add('wood', box(0.13, 0.11, 0.08, face + 0.065, mantel - 0.145, z), C.walnut);

  // 炉膛里：两根垫柴、烧红的炭。炭是自己发光的，颜色比 1 大，辉光会把它们点亮。
  // 以后添进去的柴先藏着，用到时再摆出来。
  const logAlong = (x, y, z, length) => repeatUV(new THREE.CylinderGeometry(0.06, 0.06, length, 9).rotateX(HALF), 1, length / 0.4).translate(x, y, z);
  kit.add('wood', logAlong(face - 0.25, mouthFloor + 0.06, middle, 0.6), C.bark);
  kit.add('wood', logAlong(face - 0.1, mouthFloor + 0.06, middle + 0.02, 0.56), C.bark);
  const ember = new THREE.Color();
  for (let i = 0; i < 10; i++) {
    ember.setRGB(1.5 + random() * 0.8, 0.3 + random() * 0.3, 0.03 + random() * 0.05);
    kit.add('glow', ball(0.024, 0.014, 0.022, face - 0.26 + random() * 0.24, mouthFloor + 0.012, mouthBack + 0.2 + random() * 0.46, 7, 5), ember.clone());
  }
  const logs = [
    [face - 0.22, mouthFloor + 0.165, middle - 0.01, 0.52],
    [face - 0.09, mouthFloor + 0.165, middle + 0.03, 0.5],
    [face - 0.16, mouthFloor + 0.27, middle, 0.46],
  ].map(([x, y, z, length]) => {
    const mesh = kit.mesh('wood', logAlong(x, y, z, length), false);
    mesh.visible = false;
    return mesh;
  });
  return { logs, light: [face - 0.16, mouthFloor + 0.33, middle], aim: [0, 1.0, middle] };
}

// 壁炉架上的花环和沿着前沿缠的一串松枝彩灯。灯泡的位置收集起来，交给 house.js 画成发光的小点。
function mantelDecor(kit, random, lights) {
  const { back, front, face, mantel } = FIRE;
  const middle = (back + front) / 2;
  // 石头上方挂一只花环
  const wreath = [paint(new THREE.TorusGeometry(0.27, 0.068, 8, 28), C.leaf)];
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2;
    wreath.push(paint(ball(0.05, 0.022, 0.038, Math.cos(angle) * 0.27, Math.sin(angle) * 0.27, 0.045 + (i % 2) * 0.02, 7, 4).rotateZ(angle + 0.6), i % 2 ? C.leafLight : C.leaf));
  }
  for (const [dx, dy] of [[-0.2, 0.16], [0.03, 0.27], [0.22, 0.06], [-0.14, -0.2], [0.17, -0.18], [0.27, -0.06]]) {
    wreath.push(paint(ball(0.034, 0.034, 0.034, dx, dy, 0.06, 8, 6), C.red));
  }
  for (const side of [-1, 1]) wreath.push(paint(ball(0.09, 0.05, 0.03).rotateZ(side * 0.55).translate(side * 0.08, -0.33, 0.05), C.red));
  wreath.push(paint(ball(0.035, 0.03, 0.03, 0, -0.315, 0.065, 8, 5), C.brass));
  kit.add('pine', merge(put(wreath, pose(face + 0.07, 2.22, middle, HALF))));
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + 0.3;
    lights.push({ position: [face + 0.14, 2.22 + Math.sin(angle) * 0.27, middle - Math.cos(angle) * 0.27], color: BULBS[i % BULBS.length], size: 0.8, phase: i * 0.31 });
  }

  // 前沿的松枝：一根波浪形的藤条，上面一簇簇松针和几颗松果
  const path = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16;
    return new THREE.Vector3(face + 0.19 + Math.cos(t * 15.7) * 0.012, mantel + 0.034 + Math.sin(t * 21.99) * 0.022, back - 0.11 + t * (front - back + 0.22));
  });
  kit.add('pine', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 48, 0.03, 6), C.leaf);
  for (let i = 0; i < 22; i++) {
    const t = (i + 0.5) / 22;
    const z = back - 0.1 + t * (front - back + 0.2);
    kit.add('pine', ball(0.05, 0.017, 0.028, face + 0.19 + (random() - 0.5) * 0.03, mantel + 0.05 + Math.sin(t * 21.99) * 0.022 + (i % 2 ? 0.016 : -0.022), z, 7, 4).rotateY(random() * 3), i % 3 ? C.leafLight : C.leaf);
    if (i % 7 === 3) kit.add('pine', new THREE.ConeGeometry(0.026, 0.06, 7).rotateX(HALF).translate(face + 0.24, mantel + 0.055, z), '#7a4a26');
  }
  for (let i = 0; i < 12; i++) {
    const t = (i + 0.5) / 12;
    lights.push({ position: [face + 0.235, mantel + 0.085 + Math.sin(t * 21.99) * 0.022, back - 0.1 + t * (front - back + 0.2)], color: BULBS[(i + 1) % BULBS.length], size: 0.75, phase: i * 0.47 });
  }
}

function armchair(kit) {
  const [x, z] = CHAIR;
  const matrix = pose(x, 0, z, 0.1);
  const body = new THREE.Color(C.green);
  const low = new THREE.Color(C.greenDark);
  const high = new THREE.Color(C.greenLight);
  const cloth = [];
  const legs = [];
  cloth.push(paint(rbox(0.9, 0.3, 0.84, 0.07, 0, 0.27, 0), low));
  cloth.push(paint(rbox(0.62, 0.16, 0.6, 0.06, 0, 0.49, 0.07), high));
  cloth.push(paint(rbox(0.9, 0.82, 0.24, 0.09).rotateX(-0.1).translate(0, 0.74, -0.3), body));
  cloth.push(paint(cyl(0.095, 0.095, 0.86).rotateZ(HALF).translate(0, 1.13, -0.35), high));
  for (const side of [-1, 1]) {
    cloth.push(paint(cyl(0.125, 0.125, 0.78).rotateX(HALF).translate(side * 0.44, 0.58, -0.02), body));
    cloth.push(paint(rbox(0.17, 0.34, 0.56, 0.05, side * 0.44, 0.41, 0.02), low));
    cloth.push(paint(rbox(0.14, 0.5, 0.4, 0.06).rotateY(-side * 0.5).translate(side * 0.4, 0.98, -0.14), body));
    for (const end of [-1, 1]) legs.push(stick([side * 0.36, 0.14, end * 0.33], [side * 0.34, 0, end * 0.31], 0.022, 0.03, 6));
  }
  // 靠着椅背的两只抱枕
  cloth.push(paint(rbox(0.36, 0.36, 0.13, 0.07).rotateX(-0.24).translate(-0.2, 0.72, -0.14), C.cream));
  kit.add('cloth', merge(put(cloth, matrix)));
  kit.add('wood', merge(put(legs, matrix)), C.walnut);

  // 格子毯搭在靠镜头这一边的扶手上，一头垂在外面。它有自己的格子贴图，所以单独成一个网格。
  const top = [[0.665, 0.22], [0.66, 0.42], [0.625, 0.6], [0.565, 0.7], [0.475, 0.738], [0.39, 0.722], [0.35, 0.64], [0.338, 0.54]];
  const shape = new THREE.Shape();
  shape.moveTo(top[0][0], top[0][1]);
  for (const [px, py] of top.slice(1)) shape.lineTo(px, py);
  for (let i = top.length - 1; i >= 0; i--) shape.lineTo(top[i][0], top[i][1] - 0.028);
  shape.closePath();
  const blanket = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: false }).translate(0, 0, -0.16), new THREE.MeshStandardMaterial({ map: plaidTexture(), roughness: 1, envMapIntensity: 0.1 }));
  blanket.geometry.applyMatrix4(matrix);
  blanket.castShadow = true;
  blanket.receiveShadow = true;
  return blanket;
}

function sofa(kit) {
  const [x, z] = SOFA;
  const matrix = pose(x, 0, z);
  const body = new THREE.Color(C.rust);
  const low = new THREE.Color(C.rustDark);
  const high = new THREE.Color(C.rustLight);
  const cloth = [];
  const legs = [];
  cloth.push(paint(rbox(2.0, 0.3, 0.86, 0.07, 0, 0.27, 0), low));
  cloth.push(paint(rbox(2.0, 0.62, 0.22, 0.08).rotateX(-0.08).translate(0, 0.7, -0.33), body));
  cloth.push(paint(cyl(0.09, 0.09, 1.96).rotateZ(HALF).translate(0, 1.02, -0.37), high));
  for (const side of [-1, 1]) {
    cloth.push(paint(rbox(0.78, 0.16, 0.7, 0.06, side * 0.4, 0.5, 0.06), high));
    cloth.push(paint(rbox(0.76, 0.44, 0.17, 0.07).rotateX(-0.14).translate(side * 0.4, 0.8, -0.17), high));
    cloth.push(paint(rbox(0.2, 0.38, 0.86, 0.08, side * 0.9, 0.6, 0), body));
    cloth.push(paint(cyl(0.1, 0.1, 0.86).rotateX(HALF).translate(side * 0.9, 0.79, 0), high));
    for (const end of [-1, 1]) legs.push(stick([side * 0.86, 0.13, end * 0.34], [side * 0.88, 0, end * 0.36], 0.022, 0.028, 6));
  }
  // 沙发右边靠着一只绿色的抱枕。左边那只米白色的抱枕点了会鼓起来，要自己动，所以在 houseExtras.js 里另外做。
  cloth.push(paint(rbox(0.34, 0.34, 0.13, 0.07).rotateX(-0.26).rotateZ(-0.16).translate(0.64, 0.73, -0.14), C.green));
  kit.add('cloth', merge(put(cloth, matrix)));
  kit.add('wood', merge(put(legs, matrix)), C.walnut);
}

function table(kit) {
  const [x, z] = TABLE;
  const parts = [paint(rbox(1.2, 0.05, 0.66, 0.02, 0, TABLE_TOP - 0.025, 0), '#8a5e3a'), paint(box(1.0, 0.07, 0.48, 0, 0.35, 0), C.walnut)];
  for (const side of [-1, 1]) for (const end of [-1, 1]) parts.push(paint(stick([side * 0.52, 0.38, end * 0.26], [side * 0.55, 0, end * 0.29], 0.03, 0.022, 7), C.walnut));
  kit.add('wood', merge(put(parts, pose(x, 0, z, -0.06))));
}

function sideboard(kit) {
  const [x, z] = SIDEBOARD;
  const parts = [
    paint(rbox(1.9, 0.6, 0.5, 0.02, 0, 0.5, 0), '#6a4426'),
    paint(box(1.96, 0.045, 0.55, 0, SIDEBOARD_TOP - 0.0225, 0.01), '#7d5230'),
    paint(box(1.7, 0.1, 0.018, 0, 0.73, 0.253), '#734827'),
    paint(box(0.8, 0.42, 0.018, -0.46, 0.5, 0.253), '#734827'),
    paint(box(0.8, 0.42, 0.018, 0.46, 0.5, 0.253), '#734827'),
  ];
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) parts.push(paint(stick([side * 0.86, 0.2, end * 0.2], [side * 0.88, 0, end * 0.22], 0.022, 0.016, 6), C.walnut));
    parts.push(paint(box(0.012, 0.34, 0.006, side * 0.46, 0.5, 0.264), C.baseboard), paint(box(0.68, 0.012, 0.006, side * 0.46, 0.5, 0.264), C.baseboard));
  }
  const metal = [paint(ball(0.02, 0.02, 0.02, -0.12, 0.5, 0.272, 8, 6), C.brass), paint(ball(0.02, 0.02, 0.02, 0.12, 0.5, 0.272, 8, 6), C.brass)];
  for (const px of [-0.5, 0, 0.5]) metal.push(paint(ball(0.017, 0.017, 0.017, px, 0.73, 0.266, 8, 6), C.brass));
  kit.add('wood', merge(put(parts, pose(x, 0, z))));
  kit.add('metal', merge(put(metal, pose(x, 0, z))));
}

// 落地灯。灯罩自己成一个网格：开着时它发暖光，关掉以后只剩布的颜色。
function floorLamp(kit) {
  const [x, z] = LAMP;
  kit.add('metal', cyl(0.15, 0.17, 0.03, x, 0.015, z, 16), C.iron);
  kit.add('metal', stick([x, 0.03, z], [x, 1.4, z], 0.014, 0.011, 8), C.iron);
  const profile = [[0.2, 1.34], [0.14, 1.64], [0.132, 1.64], [0.192, 1.34], [0.2, 1.34]].map(([radius, height]) => new THREE.Vector2(radius, height));
  const material = new THREE.MeshStandardMaterial({ color: '#f1d6a4', emissive: '#ffa64d', emissiveIntensity: 0.5, roughness: 0.92, envMapIntensity: 0.3 });
  const shade = new THREE.Mesh(new THREE.LatheGeometry(profile, 24), material);
  shade.position.set(x, 0, z);
  kit.add('metal', ball(0.02, 0.02, 0.02, x, 1.66, z, 8, 6), C.brass);
  return { shade, material, light: [x, 1.5, z], top: [x, 1.72, z] };
}

// 柴堆：木柴一根根顺着对着房间的方向码成一堵矮墙，截面朝着屋里，码两层。
// 它和壁炉之间留出一条缝，那是留给一个小精灵的。柴堆不放得再高，是因为镜头从上往下看，
// 柴堆越高，藏在后面的东西能露出来的部分就越少。
function logPile(kit, random) {
  const [x, z] = LOGS;
  const bark = new THREE.Color(C.bark);
  const tint = new THREE.Color();
  const shade = new THREE.Color();
  for (let row = 0; row < 2; row++) {
    for (let k = 0; k < 4; k++) {
      const length = 0.68 + random() * 0.05;
      const shift = (random() - 0.5) * 0.03;
      tint.copy(bark).multiplyScalar(0.8 + random() * 0.45);
      kit.add('wood', repeatUV(new THREE.CylinderGeometry(0.08, 0.082, length, 9).rotateZ(HALF), 1, length / 0.4).translate(x + shift, 0.085 + row * 0.16, z + (k - 1.5) * 0.168 + (row % 2 ? 0.02 : -0.02)), (px, py, pz, nx) => (Math.abs(nx) > 0.9 ? C.end : shade.copy(tint)));
    }
  }
}

function oddsAndEnds(kit) {
  // 毛线篮：一圈一圈编出来的，里面插着两根毛衣针。那团红毛线点了会滚出来，要自己动，
  // 所以在 houseExtras.js 里另外做。扶手椅前面的那双拖鞋也一样，原来放在这里的都挪了过去。
  const [bx, bz] = [-0.5, -1.5];
  const weave = [new THREE.Color(C.basket), new THREE.Color(C.basketDark)];
  const profile = [[0.12, 0], [0.15, 0.08], [0.17, 0.18], [0.175, 0.22], [0.158, 0.22], [0.14, 0.18], [0.125, 0.03]].map(([radius, height]) => new THREE.Vector2(radius, height));
  kit.add('wood', new THREE.LatheGeometry(profile, 20).translate(bx, 0, bz), (px, py) => weave[Math.floor(py / 0.026) % 2]);
  kit.add('wood', new THREE.TorusGeometry(0.165, 0.011, 6, 20, Math.PI).rotateY(0.6).translate(bx, 0.22, bz), C.basketDark);
  // 两根毛衣针放进光滑零件那只桶：主体的桶里要是只有它们两件是金属的，就得为它们多画一次
  kit.add('gloss', stick([bx - 0.05, 0.23, bz], [bx + 0.13, 0.44, bz + 0.03], 0.004, 0.003, 5), '#dfe3ea');
  kit.add('gloss', stick([bx - 0.03, 0.25, bz - 0.04], [bx + 0.15, 0.41, bz - 0.08], 0.004, 0.003, 5), '#dfe3ea');
}

// 每件大件家具脚下垫一圈淡淡的阴影。炉火是斜着照过来的，家具的影子会拖得很长，脚下再压一圈才站得稳。
// 靠着后墙的那几件（沙发、矮柜、落地灯、小树）的阴影另画一块，跟着后墙一起让开；别的都在一块里。
function contactShadows() {
  const make = (spots) => {
    const pieces = spots.map(([x, z, rx, rz]) => new THREE.CircleGeometry(1, 24).rotateX(-HALF).scale(rx, 1, rz).translate(x, 0.004, z));
    const mesh = new THREE.Mesh(merge(pieces), new THREE.MeshBasicMaterial({ map: shadeTexture(), color: '#120a08', transparent: true, opacity: 0.5, depthWrite: false }));
    mesh.renderOrder = 1;
    return mesh;
  };
  return {
    shadows: make([[CHAIR[0], CHAIR[1], 0.68, 0.64], [TABLE[0], TABLE[1], 0.78, 0.5], [LOGS[0], LOGS[1], 0.52, 0.52], [-0.5, -1.5, 0.27, 0.27]]),
    backShadows: make([[SOFA[0], SOFA[1], 1.15, 0.62], [SIDEBOARD[0], SIDEBOARD[1], 1.1, 0.4], [LAMP[0], LAMP[1], 0.3, 0.3], [-2.75, -5.1, 1.0, 1.0]]),
  };
}

// 两块地毯：炉前一块圆形的编织地毯，矮桌下面一块椭圆的深绿地毯。
function rugs() {
  const cloth = (geometry, map) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map, roughness: 0.95, envMapIntensity: 0.1 }));
    mesh.receiveShadow = true;
    return mesh;
  };
  return [
    cloth(new THREE.CircleGeometry(0.84, 48).rotateX(-HALF).translate(-2.42, 0.008, (FIRE.back + FIRE.front) / 2), rugTexture()),
    cloth(new THREE.CircleGeometry(1, 48).rotateX(-HALF).scale(1.12, 1, 0.8).translate(TABLE[0] + 0.05, 0.008, TABLE[1] + 0.1), ovalRugTexture()),
  ];
}

// 后墙上的灯串：一段一段垂下来的灯线，挂在三颗钉子上，从树顶右边一直挂到窗边。
function stringLights(kit, lights) {
  const { back } = ROOM;
  const hooks = [-2.0, -1.1, -0.2, 0.68];
  const height = 2.98;
  for (let i = 0; i < 3; i++) {
    const [from, to] = [hooks[i], hooks[i + 1]];
    const path = Array.from({ length: 9 }, (_, k) => {
      const t = k / 8;
      return new THREE.Vector3(from + (to - from) * t, height - Math.sin(t * Math.PI) * 0.2, back + 0.07);
    });
    kit.add('pine', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 20, 0.006, 5), '#0a3326');
    for (let k = 0; k < 5; k++) {
      const t = (k + 0.5) / 5;
      lights.push({ position: [from + (to - from) * t, height - Math.sin(t * Math.PI) * 0.2 - 0.035, back + 0.08], color: BULBS[(i * 5 + k) % BULBS.length], size: 0.85, phase: (i * 5 + k) * 0.37 });
    }
  }
  for (const x of hooks) kit.add('metal', ball(0.016, 0.016, 0.016, x, height + 0.01, back + 0.05, 7, 5), C.brass);
}

export function buildRoom(kit) {
  const random = createRandom(5);
  // hanging 是挂在四面墙上的灯泡，按墙分开（后墙那一份里有小树上的那串灯）。灯泡最后都画成发光的小点，
  // 挂在哪面墙上的就跟着那面墙一起藏起来。
  const hanging = { back: [], left: [], right: [], front: [] };
  const refs = { hanging };
  floor(kit, random);
  walls(kit, random);
  // 窗、门和门楣上的那盏灯、后墙上的灯串都归后墙；壁炉和壁炉架上的东西都归左墙。
  windowFrame(kit.scope('back'));
  refs.door = door(kit.scope('back'), hanging.back);
  beams(kit);
  baseboards(kit);
  refs.fire = fireplace(kit.scope('left'), random);
  mantelDecor(kit.scope('left'), random, hanging.left);
  stringLights(kit.scope('back'), hanging.back);
  // 靠着哪面墙放的东西就归哪面墙：沙发、矮柜、落地灯靠着后墙，柴堆靠着左墙。镜头转到那一侧、墙让开的时候，
  // 它们也跟着让开，不然背对着镜头挡在屋子中间，什么都看不见。
  refs.armchair = armchair(kit);
  sofa(kit.scope('back'));
  table(kit);
  sideboard(kit.scope('back'));
  refs.lamp = floorLamp(kit.scope('back'));
  logPile(kit.scope('left'), random);
  oddsAndEnds(kit);

  // 两幅窗帘。靠外的一边挂在窗帘杆的两头；合上时布向中间展开，拉开时收到两头。
  const material = kit.materials.cloth;
  const red = new THREE.Color(C.curtain);
  const shade = new THREE.Color();
  const make = (x, yaw) => {
    const geometry = curtainGeometry(1.06, 1.86);
    paint(geometry, (px, py, pz) => shade.copy(red).multiplyScalar(0.86 + 0.2 * ((-pz / 0.046) + 1) / 2));
    const mesh = new THREE.Mesh(geometry.index ? geometry.toNonIndexed() : geometry, material);
    // 只有靠里的那幅投影，两幅都投的话每帧要多画一次，看不出区别。
    mesh.castShadow = x < WINDOW.left;
    mesh.receiveShadow = true;
    const pivot = new THREE.Group();
    pivot.position.set(x, WINDOW.bottom, ROOM.back + 0.17);
    pivot.rotation.y = yaw;
    pivot.add(mesh);
    return pivot;
  };
  refs.curtains = [make(WINDOW.left - 0.17, 0), make(WINDOW.right + 0.17, Math.PI)];
  refs.rugs = rugs();
  Object.assign(refs, contactShadows());
  return refs;
}
