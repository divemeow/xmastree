import * as THREE from 'three';
import { toTexture } from './houseKit.js';

// 小屋里用到的贴图都在这里用画布画出来，不引用任何外部图片，也不加载网络字体。
// 需要固定样子的地方（霜花、窗外的林子、地毯）用带种子的随机数，每次打开都一样。
// 画面里出现能认出来的文字的只有两处：墙上的灯牌，和相框里没放照片时的默认小画。
// 文件后半部分是几幅用图形拼成的小画（不写字），给倒数日历的门后和门上的卡片用。

const FONT = '"Microsoft YaHei", "PingFang SC", sans-serif';

function canvas(width, height = width) {
  const sheet = document.createElement('canvas');
  sheet.width = width;
  sheet.height = height;
  return sheet;
}

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 把一种颜色调亮或调暗：amount 大于 0 变亮，小于 0 变暗。
function shade(hex, amount) {
  const color = new THREE.Color(hex);
  return amount > 0 ? color.lerp(new THREE.Color('#ffffff'), amount).getStyle() : color.multiplyScalar(1 + amount).getStyle();
}

// 柔和的圆形光点：中心亮，向外衰减。
export function glowTexture(size = 128, core = 0.18, softness = 3.2) {
  const sheet = canvas(size);
  const ctx = sheet.getContext('2d');
  const image = ctx.createImageData(size, size);
  const half = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - half, y + 0.5 - half) / half;
      const alpha = Math.exp(-Math.pow(r, softness) * 4) * (1 - r);
      const hot = Math.exp(-Math.pow(r / core, 2));
      const value = Math.min(1, alpha + hot * 0.9);
      const i = (y * size + x) * 4;
      image.data[i] = 255;
      image.data[i + 1] = 255;
      image.data[i + 2] = 255;
      image.data[i + 3] = Math.round(255 * value);
    }
  }
  ctx.putImageData(image, 0, 0);
  return toTexture(sheet);
}

// 一团边缘很淡的圆，热气、烟和雪花都用它。
export function puffTexture(size = 128) {
  const sheet = canvas(size);
  const ctx = sheet.getContext('2d');
  const half = size / 2;
  for (const [dx, dy, r] of [[0, 0, 0.5], [-0.14, 0.08, 0.3], [0.16, 0.05, 0.32], [0.02, -0.16, 0.28], [-0.02, 0.2, 0.26]]) {
    const gradient = ctx.createRadialGradient(half + dx * size, half + dy * size, 0, half + dx * size, half + dy * size, r * size);
    gradient.addColorStop(0, 'rgba(255,255,255,0.34)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  return toTexture(sheet);
}

// 雪花：中间一个清晰的小圆，边缘略柔。
export function flakeTexture(size = 64) {
  const sheet = canvas(size);
  const ctx = sheet.getContext('2d');
  const half = size / 2;
  const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.42, 'rgba(255,255,255,0.95)');
  gradient.addColorStop(0.7, 'rgba(255,255,255,0.35)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return toTexture(sheet);
}

// 座钟的钟面：奶白的底，十二个粗刻度和一圈细刻度，指针也画在上面。
// 走针时在原来那张画布上重画一遍，钟面始终只有一个面要画。turn 是分针从十二点起一共转过的圈数。
export function createClockFace(size = 128) {
  const sheet = canvas(size);
  const ctx = sheet.getContext('2d');
  const texture = toTexture(sheet);
  const half = size / 2;
  const paint = (turn) => {
    ctx.fillStyle = '#f4ead6';
    ctx.beginPath();
    ctx.arc(half, half, half - 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3b2414';
    ctx.lineCap = 'round';
    for (let i = 0; i < 60; i++) {
      const angle = (i / 60) * Math.PI * 2;
      const hour = i % 5 === 0;
      ctx.lineWidth = hour ? 3 : 1;
      ctx.beginPath();
      ctx.moveTo(half + Math.cos(angle) * (half - 6), half + Math.sin(angle) * (half - 6));
      ctx.lineTo(half + Math.cos(angle) * (half - (hour ? 17 : 11)), half + Math.sin(angle) * (half - (hour ? 17 : 11)));
      ctx.stroke();
    }
    // 从十二点起顺时针量：分针走了 turn 圈，时针跟着走了十二分之一
    const hand = (angle, length, width) => {
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(half, half);
      ctx.lineTo(half + Math.sin(angle) * length, half - Math.cos(angle) * length);
      ctx.stroke();
    };
    hand(turn * Math.PI * 2 + (10 / 60) * Math.PI * 2, half * 0.78, 2.6);
    hand(((10 + 10 / 60) / 12 + turn / 12) * Math.PI * 2, half * 0.5, 4);
    ctx.fillStyle = '#3b2414';
    ctx.beginPath();
    ctx.arc(half, half, 3.2, 0, Math.PI * 2);
    ctx.fill();
    texture.needsUpdate = true;
  };
  paint(0);
  return { sheet, texture, paint };
}

// 月亮和它周围的光晕画在同一张图上：中间是边缘清晰的圆盘（上面有几块淡淡的月海），外面是一圈很淡的柔光。
// 合成一张图以后，窗外的月亮只需要画一次。
export function moonTexture(size = 256) {
  const sheet = canvas(size);
  const ctx = sheet.getContext('2d');
  const half = size / 2;
  const halo = ctx.createRadialGradient(half, half, size * 0.1, half, half, half);
  halo.addColorStop(0, 'rgba(176,198,255,0.6)');
  halo.addColorStop(0.45, 'rgba(150,176,245,0.22)');
  halo.addColorStop(1, 'rgba(130,160,240,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);
  const radius = size * 0.2;
  const disc = ctx.createRadialGradient(half - radius * 0.35, half - radius * 0.35, radius * 0.1, half, half, radius);
  disc.addColorStop(0, '#fffef8');
  disc.addColorStop(0.7, '#f4f6fb');
  disc.addColorStop(1, '#cfd9ea');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(half, half, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(150,168,204,0.26)';
  for (const [dx, dy, rx, ry] of [[-0.3, -0.2, 0.3, 0.2], [0.24, -0.36, 0.2, 0.14], [0.34, 0.12, 0.22, 0.18], [-0.12, 0.36, 0.26, 0.13], [-0.44, 0.2, 0.16, 0.11], [0.02, -0.02, 0.18, 0.13]]) {
    ctx.beginPath();
    ctx.ellipse(half + dx * radius, half + dy * radius, rx * radius, ry * radius, dx * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(sheet);
}

// 树顶星的光芒：中间一团柔光，向几个方向伸出细长的光。
export function rayTexture(size = 256) {
  const sheet = canvas(size);
  const ctx = sheet.getContext('2d');
  const half = size / 2;
  const ray = (angle, length, width, peak) => {
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(angle);
    const gradient = ctx.createLinearGradient(0, 0, length, 0);
    gradient.addColorStop(0, `rgba(255,255,255,${peak})`);
    gradient.addColorStop(0.25, `rgba(255,255,255,${peak * 0.5})`);
    gradient.addColorStop(0.7, `rgba(255,255,255,${peak * 0.12})`);
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(0, -width);
    ctx.quadraticCurveTo(length * 0.5, -width * 0.2, length, 0);
    ctx.quadraticCurveTo(length * 0.5, width * 0.2, 0, width);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  ray(0, half * 0.97, 4, 0.5);
  ray(Math.PI, half * 0.97, 4, 0.5);
  ray(Math.PI / 2, half * 0.6, 2.6, 0.34);
  ray(-Math.PI / 2, half * 0.6, 2.6, 0.34);
  ray(Math.PI / 4, half * 0.42, 2, 0.14);
  ray(-Math.PI * 0.75, half * 0.42, 2, 0.14);
  const core = ctx.createRadialGradient(half, half, 0, half, half, half * 0.2);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(0.45, 'rgba(255,255,255,0.5)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);
  return toTexture(sheet);
}

// 一团边缘柔化的阴影：垫在家具脚下，让它们像是稳稳地压在地板上。
export function shadeTexture(size = 64) {
  const sheet = canvas(size);
  const ctx = sheet.getContext('2d');
  const half = size / 2;
  const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.62)');
  gradient.addColorStop(0.8, 'rgba(255,255,255,0.16)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return toTexture(sheet);
}

// 流星：一条由亮到暗的光带，亮的一头在右边。
export function streakTexture() {
  const sheet = canvas(192, 40);
  const ctx = sheet.getContext('2d');
  const tail = ctx.createLinearGradient(0, 0, 192, 0);
  tail.addColorStop(0, 'rgba(190,214,255,0)');
  tail.addColorStop(0.6, 'rgba(214,230,255,0.5)');
  tail.addColorStop(0.93, 'rgba(255,255,255,1)');
  tail.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = tail;
  ctx.fillRect(0, 0, 192, 40);
  // 尾巴细、靠亮头的地方粗；上下两边渐隐，光带看起来才是一条柔和的线
  ctx.globalCompositeOperation = 'destination-in';
  const along = ctx.createLinearGradient(0, 0, 192, 0);
  along.addColorStop(0, 'rgba(0,0,0,0.1)');
  along.addColorStop(0.9, 'rgba(0,0,0,1)');
  along.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = along;
  ctx.fillRect(0, 0, 192, 40);
  const across = ctx.createLinearGradient(0, 0, 0, 40);
  across.addColorStop(0, 'rgba(0,0,0,0)');
  across.addColorStop(0.5, 'rgba(0,0,0,1)');
  across.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = across;
  ctx.fillRect(0, 0, 192, 40);
  return toTexture(sheet);
}

// 窗玻璃上的霜：四边铺着一层由浓到淡的白霜，再从边上长出一枝枝冰花。
export function frostTexture(size = 512) {
  const sheet = canvas(size);
  const ctx = sheet.getContext('2d');
  const random = seeded(77);
  // 冰花先画在另一张画布上，回头模糊一次叠上去，边缘才柔和
  const layer = canvas(size);
  const pen = layer.getContext('2d');
  pen.lineCap = 'round';
  pen.lineJoin = 'round';

  // 一根冰花：主干分几段往前长，每段稍微歪一点；两侧再抽出小枝，小枝上还能再分叉。
  function frond(x, y, angle, length, width, depth) {
    const points = [[x, y]];
    let heading = angle;
    const steps = 5;
    for (let i = 1; i <= steps; i++) {
      heading += (random() - 0.5) * 0.45;
      const [lastX, lastY] = points[i - 1];
      points.push([lastX + Math.cos(heading) * (length / steps), lastY + Math.sin(heading) * (length / steps)]);
    }
    pen.beginPath();
    pen.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i <= steps; i++) pen.lineTo(points[i][0], points[i][1]);
    pen.strokeStyle = `rgba(238,246,255,${0.24 + depth * 0.13})`;
    pen.lineWidth = width;
    pen.stroke();
    if (depth === 0) return;
    for (let i = 2; i <= steps; i++) {
      for (const side of [-1, 1]) {
        if (random() < 0.88) frond(points[i][0], points[i][1], heading + side * (0.85 + random() * 0.5), length * 0.42 * (1 - i / (steps + 2)), width * 0.62, depth - 1);
      }
    }
  }

  const grow = size * 0.11;
  for (let i = 0; i < 10; i++) {
    const t = (i + 0.5) / 10 + (random() - 0.5) * 0.05;
    const along = t * size;
    const length = () => grow * (0.9 + random() * 1.2);
    frond(along, -4, Math.PI / 2 + (random() - 0.5) * 0.7, length(), 2.2, 2);
    frond(along, size + 4, -Math.PI / 2 + (random() - 0.5) * 0.7, length(), 2.2, 2);
    frond(-4, along, (random() - 0.5) * 0.7, length(), 2.2, 2);
    frond(size + 4, along, Math.PI + (random() - 0.5) * 0.7, length(), 2.2, 2);
  }
  // 四个角最冷，冰花也最密
  for (const [x, y, angle] of [[0, 0, 0.79], [size, 0, 2.36], [size, size, 3.93], [0, size, 5.5]]) {
    for (let k = 0; k < 3; k++) frond(x, y, angle + (random() - 0.5) * 0.9, grow * (1.5 + random() * 1.1), 2.6, 2);
  }
  // 细小的冰晶
  for (let i = 0; i < 260; i++) {
    const edge = Math.floor(random() * 4);
    const along = random() * size;
    const inset = random() * size * 0.2;
    const x = edge === 0 ? along : edge === 1 ? size - inset : edge === 2 ? along : inset;
    const y = edge === 0 ? inset : edge === 1 ? along : edge === 2 ? size - inset : along;
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(x + (random() - 0.5) * 12, y + (random() - 0.5) * 12);
    pen.strokeStyle = `rgba(240,247,255,${0.2 + random() * 0.4})`;
    pen.lineWidth = 0.8 + random() * 0.8;
    pen.stroke();
  }

  const band = size * 0.2;
  for (const [x0, y0, x1, y1] of [[0, 0, 0, band], [0, size, 0, size - band], [0, 0, band, 0], [size, 0, size - band, 0]]) {
    const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
    gradient.addColorStop(0, 'rgba(222,235,255,0.6)');
    gradient.addColorStop(1, 'rgba(222,235,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.filter = 'blur(3px)';
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
  ctx.globalAlpha = 0.85;
  ctx.drawImage(layer, 0, 0);
  ctx.globalAlpha = 1;
  return toTexture(sheet);
}

// 圆形的编织地毯：一圈一圈不同颜色的辫子。
export function rugTexture(size = 256) {
  const sheet = canvas(size);
  const ctx = sheet.getContext('2d');
  const half = size / 2;
  const rings = ['#e9dcc3', '#b3203a', '#e9dcc3', '#2f6b4a', '#e9dcc3', '#c98a3c', '#e9dcc3', '#b3203a', '#e9dcc3'];
  const band = half / rings.length;
  for (let i = 0; i < rings.length; i++) {
    ctx.beginPath();
    ctx.arc(half, half, half - i * band - band / 2, 0, Math.PI * 2);
    ctx.strokeStyle = rings[i];
    ctx.lineWidth = band + 1;
    ctx.stroke();
  }
  // 辫子的斜纹：一圈里两种方向交替
  ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < rings.length; i++) {
    const radius = half - i * band - band / 2;
    const steps = Math.max(16, Math.round(radius * 0.8));
    for (let k = 0; k < steps; k++) {
      const angle = ((k + (i % 2) * 0.5) / steps) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(half + Math.cos(angle) * radius, half + Math.sin(angle) * radius, band * 0.5, band * 0.25, angle + (i % 2 ? 2.35 : 0.8), 0, Math.PI * 2);
      ctx.fillStyle = k % 2 ? 'rgba(255,255,255,0.17)' : 'rgba(40,20,10,0.15)';
      ctx.fill();
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  return toTexture(sheet);
}

// 矮桌下的椭圆地毯：深绿的底，外圈一道奶白色的宽边和一条金线，中间是淡淡的菱格。
export function ovalRugTexture(size = 256) {
  const sheet = canvas(size);
  const ctx = sheet.getContext('2d');
  const half = size / 2;
  ctx.fillStyle = '#2c5f47';
  ctx.beginPath();
  ctx.arc(half, half, half, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(233,220,195,0.16)';
  ctx.lineWidth = 1.5;
  for (let k = -6; k <= 6; k++) {
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(half + k * 34 - sign * 200, half - 200);
      ctx.lineTo(half + k * 34 + sign * 200, half + 200);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = '#f2d08a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#e9dcc3';
  ctx.lineWidth = half * 0.13;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.925, 0, Math.PI * 2);
  ctx.stroke();
  return toTexture(sheet);
}

// 格子毯：红底，奶白色的宽条，深蓝和金色的细线。
export function plaidTexture(size = 128) {
  const sheet = canvas(size);
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#a8263a';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(241,231,214,0.78)';
  ctx.fillRect(42, 0, 22, size);
  ctx.fillRect(0, 42, size, 22);
  ctx.fillStyle = 'rgba(29,53,87,0.85)';
  for (const at of [10, 84]) {
    ctx.fillRect(at, 0, 5, size);
    ctx.fillRect(0, at, size, 5);
  }
  ctx.fillStyle = 'rgba(242,208,138,0.9)';
  for (const at of [30, 104]) {
    ctx.fillRect(at, 0, 2, size);
    ctx.fillRect(0, at, size, 2);
  }
  const texture = toTexture(sheet, true);
  texture.repeat.set(6, 6);
  return texture;
}

// 信纸和字条：奶白的纸，几行弯弯曲曲的“字”。这里不写能认出来的文字，只画出写字的样子。
export function paperTexture(width = 256, height = 200, holly = true) {
  const sheet = canvas(width, height);
  const ctx = sheet.getContext('2d');
  const random = seeded(53);
  ctx.fillStyle = '#f4ecda';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(52,58,96,0.72)';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  const lines = Math.floor(height / 30) - 2;
  for (let line = 0; line < lines; line++) {
    const y = 30 + line * 26;
    let x = 24 + (line === 0 ? 34 : 0);
    const end = width - 24 - (line === lines - 1 ? width * 0.4 : random() * 30);
    ctx.beginPath();
    ctx.moveTo(x, y);
    while (x < end) {
      const run = 9 + random() * 16;
      ctx.quadraticCurveTo(x + run * 0.3, y - 7 - random() * 5, x + run * 0.6, y + (random() - 0.5) * 4);
      x += run;
      if (random() < 0.2) x += 9;
    }
    ctx.stroke();
  }
  if (holly) {
    // 右下角一枝冬青：两片叶子、三颗红果
    const [x, y] = [width - 46, height - 38];
    ctx.fillStyle = '#1f5a35';
    for (const turn of [-0.5, 0.55]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.beginPath();
      ctx.ellipse(-13, 0, 15, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#c8203c';
    for (const [dx, dy] of [[0, -4], [7, 2], [-3, 6]]) {
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, 4.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return toTexture(sheet);
}

// 三只袜子的花纹：红底白点、绿底波浪、米色底红心。每一张都是能无缝重复的一小块。
export function stockingTexture(index) {
  const sheet = canvas(64);
  const ctx = sheet.getContext('2d');
  if (index === 0) {
    ctx.fillStyle = '#c2283b';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#f6efe2';
    for (const [x, y] of [[16, 16], [48, 48]]) {
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (index === 1) {
    ctx.fillStyle = '#1f6a4a';
    ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = '#f1e7d6';
    ctx.lineWidth = 3.5;
    ctx.lineJoin = 'round';
    for (const y of [14, 46]) {
      ctx.beginPath();
      ctx.moveTo(-2, y);
      for (let k = 0; k <= 4; k++) ctx.lineTo(k * 16, y + (k % 2 ? 0 : 8) - 4);
      ctx.stroke();
    }
    ctx.fillStyle = '#f2d08a';
    for (const [x, y] of [[16, 32], [48, 32]]) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#f1e7d6';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#c8203c';
    for (const [x, y] of [[16, 15], [48, 47]]) {
      ctx.beginPath();
      ctx.arc(x - 4, y, 4.4, 0, Math.PI * 2);
      ctx.arc(x + 4, y, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - 8, y + 2);
      ctx.lineTo(x, y + 11);
      ctx.lineTo(x + 8, y + 2);
      ctx.closePath();
      ctx.fill();
    }
  }
  const texture = toTexture(sheet, true);
  texture.repeat.set(5, 5);
  return texture;
}

export const SIGN_PIXELS = [1024, 288];

// 灯牌上的字。霓虹灯管的样子分三层：外面又宽又淡的光晕、染成霓虹色的字身、中间发白的一道。
// 字少就写大一些，字多就写小一些，两边总留着一点边。最多显示十六个字。
export function paintSign(sheet, text, neon) {
  const ctx = sheet.getContext('2d');
  const [width, height] = SIGN_PIXELS;
  ctx.clearRect(0, 0, width, height);
  const words = Array.from(String(text ?? '').trim()).slice(0, 16).join('') || '圣诞快乐';
  let size = Math.round(height * 0.62);
  ctx.font = `600 ${size}px ${FONT}`;
  const measured = ctx.measureText(words).width;
  if (measured > width * 0.86) size = Math.floor((size * width * 0.86) / measured);
  ctx.font = `600 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const x = width / 2;
  const y = height / 2 + size * 0.05;
  ctx.fillStyle = neon;
  ctx.shadowColor = neon;
  for (const [blur, alpha] of [[70, 0.42], [36, 0.5], [16, 0.7]]) {
    ctx.shadowBlur = blur;
    ctx.globalAlpha = alpha;
    ctx.fillText(words, x, y);
  }
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
  ctx.fillText(words, x, y);
  ctx.lineWidth = Math.max(2, size * 0.03);
  ctx.strokeStyle = 'rgba(255,240,242,0.95)';
  ctx.strokeText(words, x, y);
}

// 窗外的三种夜色，颜色和主场景的天空保持一致。
export const NIGHTS = {
  night: { zenith: '#020614', horizon: '#1c4a88', snow: '#7d98cf', hill: '#16305e', tree: '#0a1836', star: 1, moon: [1.05, 1.15, 1.4], beam: '#c9dcff', level: 1, aurora: 0, air: '#6f8fcf' },
  aurora: { zenith: '#01050b', horizon: '#0d3a52', snow: '#8db3b8', hill: '#0d2c3a', tree: '#05131b', star: 1.3, moon: [0.5, 0.6, 0.8], beam: '#b9d0ff', level: 0.75, aurora: 1, air: '#6fcfb8' },
  dusk: { zenith: '#0c1140', horizon: '#b86c80', snow: '#b9a3c6', hill: '#3a2c60', tree: '#1d1745', star: 0.55, moon: [1.0, 0.95, 1.1], beam: '#ffd6b4', level: 0.85, aurora: 0, air: '#d9a0b4' },
};

// 小屋外面的那一小片世界：渐变的夜空、星星、远山和一片雪地，雪地上站着松树的影子。
// 它贴在窗后不远的一块板上，板子比窗洞大一圈，不管从哪个角度看过去都看不到板子的边。
export function backdropTexture(name) {
  const night = NIGHTS[name] || NIGHTS.night;
  const width = 1024;
  const height = 630;
  const perUnit = 188;
  const horizon = Math.round((3.05 - 1.25) * perUnit);
  const sheet = canvas(width, height);
  const ctx = sheet.getContext('2d');
  const random = seeded(91);

  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, night.zenith);
  sky.addColorStop(1, night.horizon);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, horizon + 2);
  for (let i = 0; i < 190; i++) {
    const big = random() < 0.07;
    ctx.fillStyle = `rgba(228,238,255,${(0.3 + random() * 0.6) * Math.min(1, night.star)})`;
    ctx.beginPath();
    ctx.arc(random() * width, random() * horizon * 0.95, big ? 2 : 0.5 + random() * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  const snow = ctx.createLinearGradient(0, horizon, 0, height);
  snow.addColorStop(0, shade(night.snow, 0.12));
  snow.addColorStop(1, shade(night.snow, -0.4));
  ctx.fillStyle = snow;
  ctx.fillRect(0, horizon, width, height - horizon);

  // 远处一层山影
  ctx.fillStyle = night.hill;
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  for (let x = 0; x <= width; x += 16) ctx.lineTo(x, horizon - 34 - Math.sin(x * 0.0091 + 1.2) * 16 - Math.sin(x * 0.027 + 0.4) * 8);
  ctx.lineTo(width, horizon);
  ctx.closePath();
  ctx.fill();

  // 松树的影子：树干顶上叠着四层越来越窄的三角形
  const pine = (x, base, tall, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x - 2.5, base - tall * 0.16, 5, tall * 0.16);
    for (let layer = 0; layer < 4; layer++) {
      const top = tall * (0.08 + layer * 0.2);
      const bottom = tall * (0.42 + layer * 0.2);
      const half = tall * 0.3 * (1 - layer * 0.2);
      ctx.beginPath();
      ctx.moveTo(x, base - tall + top);
      ctx.lineTo(x - half, base - tall + bottom);
      ctx.lineTo(x + half, base - tall + bottom);
      ctx.closePath();
      ctx.fill();
    }
  };
  for (let i = 0; i < 26; i++) pine(random() * width, horizon + 6 + random() * 8, 54 + random() * 70, night.tree);
  // 离窗近一点的几棵，个头大，站在雪地上
  for (const [x, tall] of [[96, 250], [214, 190], [812, 214], [936, 268], [690, 150]]) pine(x, horizon + 70 + random() * 40, tall, night.tree);
  // 远处林子里有一户人家，窗子亮着灯
  const [houseX, houseY] = [566, horizon - 6];
  ctx.fillStyle = night.tree;
  ctx.fillRect(houseX - 19, houseY - 22, 38, 22);
  ctx.beginPath();
  ctx.moveTo(houseX - 25, houseY - 21);
  ctx.lineTo(houseX, houseY - 40);
  ctx.lineTo(houseX + 25, houseY - 21);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffcf7a';
  ctx.fillRect(houseX - 11, houseY - 16, 8, 8);
  ctx.fillRect(houseX + 4, houseY - 16, 8, 8);

  // 最上面一截融进夜色里。从很高的角度看下去时，墙顶挡不住板子的最上沿，这样做就看不到一条生硬的边。
  const fade = ctx.createLinearGradient(0, 0, 0, (3.05 - 2.55) * perUnit);
  fade.addColorStop(0, 'rgba(4,7,16,1)');
  fade.addColorStop(1, 'rgba(4,7,16,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, width, (3.05 - 2.55) * perUnit);
  return toTexture(sheet);
}

// 把一张照片按“铺满”的方式画进取景框：短的一边对齐，长的一边从中间裁掉一点。
export function paintPhoto(sheet, image) {
  const ctx = sheet.getContext('2d');
  const width = sheet.width;
  const height = sheet.height;
  const sourceWidth = image.videoWidth || image.naturalWidth || image.width;
  const sourceHeight = image.videoHeight || image.naturalHeight || image.height;
  if (!sourceWidth || !sourceHeight) return paintArtwork(sheet, 0);
  const zoom = Math.max(width / sourceWidth, height / sourceHeight);
  const w = sourceWidth * zoom;
  const h = sourceHeight * zoom;
  ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
  // 四边压暗一点，照片像是嵌在相框里
  const edge = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.max(width, height) * 0.72);
  edge.addColorStop(0, 'rgba(8,10,22,0)');
  edge.addColorStop(1, 'rgba(8,10,22,0.42)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, width, height);
}

// 相框里还没放照片时的三张默认小画：月光下的松树、雪人、一只彩球。
export function paintArtwork(sheet, index) {
  const ctx = sheet.getContext('2d');
  const width = sheet.width;
  const height = sheet.height;
  const random = seeded(140 + index);
  const w = (share) => width * share;
  const h = (share) => height * share;
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  if (index === 0) {
    sky.addColorStop(0, '#0a1838');
    sky.addColorStop(1, '#35588f');
  } else if (index === 1) {
    sky.addColorStop(0, '#1a2c55');
    sky.addColorStop(1, '#6d86b6');
  } else {
    sky.addColorStop(0, '#101d3d');
    sky.addColorStop(1, '#3b2a5c');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 46; i++) {
    ctx.fillStyle = `rgba(240,246,255,${0.35 + random() * 0.55})`;
    ctx.beginPath();
    ctx.arc(random() * width, random() * h(0.62), random() < 0.12 ? 2 : 1, 0, Math.PI * 2);
    ctx.fill();
  }
  const snow = () => {
    ctx.fillStyle = index === 2 ? '#d9d2ec' : '#e6edfb';
    ctx.beginPath();
    ctx.ellipse(w(0.5), h(0.93), w(0.72), h(0.24), 0, 0, Math.PI * 2);
    ctx.fill();
  };
  if (index === 0) {
    ctx.fillStyle = '#fff3cf';
    ctx.beginPath();
    ctx.arc(w(0.72), h(0.24), w(0.1), 0, Math.PI * 2);
    ctx.fill();
    snow();
    ctx.fillStyle = '#4a2f1f';
    ctx.fillRect(w(0.47), h(0.76), w(0.06), h(0.1));
    for (let layer = 0; layer < 3; layer++) {
      const top = h(0.2 + layer * 0.2);
      const bottom = h(0.5 + layer * 0.2);
      const half = w(0.26 - layer * 0.045);
      ctx.fillStyle = layer % 2 ? '#1d6f45' : '#17643e';
      ctx.beginPath();
      ctx.moveTo(w(0.5), top);
      ctx.lineTo(w(0.5) - half, bottom);
      ctx.lineTo(w(0.5) + half, bottom);
      ctx.closePath();
      ctx.fill();
      // 枝头积着雪
      ctx.fillStyle = 'rgba(238,242,251,0.85)';
      ctx.beginPath();
      ctx.ellipse(w(0.5), h(0.34 + layer * 0.2), w(0.1), h(0.022), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f4c542';
    const [sx, sy] = [w(0.5), h(0.16)];
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const radius = k % 2 ? w(0.022) : w(0.055);
      const angle = -Math.PI / 2 + (k * Math.PI) / 5;
      ctx.lineTo(sx + Math.cos(angle) * radius, sy + Math.sin(angle) * radius);
    }
    ctx.closePath();
    ctx.fill();
  } else if (index === 1) {
    snow();
    for (const [cy, r] of [[0.74, 0.2], [0.56, 0.145], [0.42, 0.105]]) {
      ctx.fillStyle = '#f4f7ff';
      ctx.beginPath();
      ctx.arc(w(0.44), h(cy), w(r), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#c8203c';
    ctx.fillRect(w(0.3), h(0.49), w(0.28), h(0.035));
    ctx.fillRect(w(0.52), h(0.5), w(0.045), h(0.11));
    ctx.fillStyle = '#f07a24';
    ctx.beginPath();
    ctx.moveTo(w(0.47), h(0.41));
    ctx.lineTo(w(0.66), h(0.435));
    ctx.lineTo(w(0.47), h(0.445));
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1b1c22';
    for (const [dx, dy] of [[-0.035, -0.018], [0.03, -0.018], [-0.01, 0.63], [-0.012, 0.7], [-0.014, 0.77]]) {
      ctx.beginPath();
      ctx.arc(w(0.44 + dx), h(0.42 + dy), w(0.012), 0, Math.PI * 2);
      ctx.fill();
    }
    // 一顶黑色的礼帽
    ctx.fillStyle = '#1b1c22';
    ctx.fillRect(w(0.3), h(0.315), w(0.28), h(0.02));
    ctx.fillRect(w(0.36), h(0.22), w(0.16), h(0.1));
    ctx.fillStyle = '#c8203c';
    ctx.fillRect(w(0.36), h(0.3), w(0.16), h(0.022));
    // 手里举着一根扫帚
    ctx.strokeStyle = '#4a2f1f';
    ctx.lineWidth = w(0.02);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w(0.6), h(0.62));
    ctx.lineTo(w(0.8), h(0.36));
    ctx.stroke();
  } else {
    snow();
    ctx.strokeStyle = '#f2d08a';
    ctx.lineWidth = w(0.012);
    ctx.beginPath();
    ctx.moveTo(w(0.5), h(0.16));
    ctx.lineTo(w(0.5), h(0.3));
    ctx.stroke();
    ctx.fillStyle = '#e6b34f';
    ctx.fillRect(w(0.455), h(0.28), w(0.09), h(0.06));
    const ball = ctx.createRadialGradient(w(0.42), h(0.5), w(0.02), w(0.5), h(0.56), w(0.26));
    ball.addColorStop(0, '#f2697c');
    ball.addColorStop(0.55, '#c8203c');
    ball.addColorStop(1, '#7d1024');
    ctx.fillStyle = ball;
    ctx.beginPath();
    ctx.arc(w(0.5), h(0.56), w(0.25), 0, Math.PI * 2);
    ctx.fill();
    // 彩球底下压着一小枝冬青
    ctx.fillStyle = '#1f5a35';
    for (const [x, y, turn] of [[0.64, 0.79, -0.5], [0.37, 0.81, 0.4]]) {
      ctx.beginPath();
      ctx.ellipse(w(x), h(y), w(0.11), h(0.03), turn, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f6efe2';
    for (const [dx, dy] of [[0, -0.035], [0.04, 0.035], [-0.045, 0.03]]) {
      ctx.beginPath();
      ctx.arc(w(0.5 + dx), h(0.8 + dy), w(0.022), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---------- 小画、倒数日历和卡片 ----------
// 下面这些是后来加的彩蛋要用的图：一幅幅的小画（日历的门后、门上的卡片上画的都是它们），
// 倒数日历门后那块板子，卡片正面的图案，还有槲寄生下飘的小红心。这里都不写字，只画“写了字的样子”。

const PAPER = ['#f8f0e0', '#f1e4cd'];
// 三套配色。同一幅小画换一套颜色再出现一次，就不显得重复。
const PALETTES = [
  { main: '#c8203c', deep: '#8f1527', light: '#f6efe2', green: '#2f6b4a', gold: '#f2c14e' },
  { main: '#2b4f8f', deep: '#1b3562', light: '#f6efe2', green: '#1f5a35', gold: '#f2d08a' },
  { main: '#2f6b4a', deep: '#1f4a33', light: '#f6efe2', green: '#c8203c', gold: '#f4c542' },
];

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function starPath(ctx, outer, inner) {
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const radius = k % 2 ? inner : outer;
    const angle = -Math.PI / 2 + (k * Math.PI) / 5;
    ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  ctx.closePath();
}

function heartPath(ctx, size) {
  ctx.beginPath();
  ctx.moveTo(0, size * 0.95);
  ctx.bezierCurveTo(-size * 1.5, -size * 0.1, -size * 0.62, -size * 1.05, 0, -size * 0.32);
  ctx.bezierCurveTo(size * 0.62, -size * 1.05, size * 1.5, -size * 0.1, 0, size * 0.95);
  ctx.closePath();
}

// 十八幅小画。每一幅都画在以 (0, 0) 为中心、大小约为 s 的范围里，颜色从 c 里取。
// 第四项是底纸的颜色，月亮那一幅要用它把圆“咬”掉一块，别的画用不到。
const PICTURES = [
  // 星星
  (ctx, s, c) => {
    starPath(ctx, s * 0.96, s * 0.42);
    ctx.fillStyle = c.gold;
    ctx.fill();
  },
  // 一棵小树，顶上积着雪
  (ctx, s, c) => {
    ctx.fillStyle = '#6b4326';
    ctx.fillRect(-s * 0.08, s * 0.55, s * 0.16, s * 0.4);
    ctx.fillStyle = c.green;
    for (let layer = 0; layer < 3; layer++) {
      const half = s * (0.8 - layer * 0.2);
      const top = -s * 0.98 + layer * s * 0.5;
      ctx.beginPath();
      ctx.moveTo(0, top);
      ctx.lineTo(-half, top + s * 0.72);
      ctx.lineTo(half, top + s * 0.72);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = c.light;
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.66, s * 0.2, s * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
  },
  // 一颗心
  (ctx, s, c) => {
    heartPath(ctx, s * 0.9);
    ctx.fillStyle = c.main;
    ctx.fill();
  },
  // 手套
  (ctx, s, c) => {
    ctx.fillStyle = c.main;
    ctx.beginPath();
    ctx.moveTo(-s * 0.5, s * 0.5);
    ctx.lineTo(-s * 0.5, -s * 0.25);
    ctx.arc(-s * 0.08, -s * 0.25, s * 0.42, Math.PI, 0);
    ctx.lineTo(s * 0.34, s * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-s * 0.62, s * 0.12, s * 0.3, s * 0.19, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c.light;
    ctx.fillRect(-s * 0.56, s * 0.42, s * 0.96, s * 0.3);
  },
  // 铃铛
  (ctx, s, c) => {
    ctx.fillStyle = c.gold;
    ctx.beginPath();
    ctx.moveTo(-s * 0.72, s * 0.5);
    ctx.quadraticCurveTo(-s * 0.5, s * 0.1, -s * 0.42, -s * 0.35);
    ctx.arc(0, -s * 0.35, s * 0.42, Math.PI, 0);
    ctx.quadraticCurveTo(s * 0.5, s * 0.1, s * 0.72, s * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-s * 0.84, s * 0.5, s * 1.68, s * 0.18);
    ctx.beginPath();
    ctx.arc(0, s * 0.86, s * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c.light;
    ctx.fillRect(-s * 0.1, -s * 0.98, s * 0.2, s * 0.22);
  },
  // 蜡烛，底下垫着一枝冬青
  (ctx, s, c) => {
    ctx.fillStyle = c.light;
    ctx.fillRect(-s * 0.34, -s * 0.25, s * 0.68, s * 1.2);
    ctx.fillStyle = c.main;
    ctx.fillRect(-s * 0.34, s * 0.12, s * 0.68, s * 0.2);
    ctx.fillRect(-s * 0.34, s * 0.6, s * 0.68, s * 0.16);
    ctx.fillStyle = '#f08a24';
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.62, s * 0.2, s * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe08a';
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.52, s * 0.09, s * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c.green;
    for (const turn of [-0.5, 0.5]) {
      ctx.beginPath();
      ctx.ellipse(turn * s * 0.32, s * 1.0, s * 0.34, s * 0.13, turn, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = c.main;
    ctx.beginPath();
    ctx.arc(0, s * 0.9, s * 0.14, 0, Math.PI * 2);
    ctx.fill();
  },
  // 拐杖糖：先画一道白，再用虚线画一道红
  (ctx, s, c) => {
    ctx.lineCap = 'round';
    const cane = () => {
      ctx.beginPath();
      ctx.moveTo(-s * 0.1, s * 0.95);
      ctx.lineTo(-s * 0.1, -s * 0.35);
      ctx.arc(s * 0.33, -s * 0.35, s * 0.43, Math.PI, 0);
      ctx.lineTo(s * 0.76, s * 0.05);
    };
    cane();
    ctx.strokeStyle = c.light;
    ctx.lineWidth = s * 0.36;
    ctx.stroke();
    cane();
    ctx.strokeStyle = c.main;
    ctx.setLineDash([s * 0.26, s * 0.26]);
    ctx.stroke();
    ctx.setLineDash([]);
  },
  // 雪人
  (ctx, s, c) => {
    ctx.fillStyle = '#f8fbff';
    for (const [y, r] of [[0.6, 0.42], [0.02, 0.33], [-0.5, 0.25]]) {
      ctx.beginPath();
      ctx.arc(0, s * y, s * r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#1b1c22';
    ctx.fillRect(-s * 0.3, -s * 0.98, s * 0.6, s * 0.1);
    ctx.fillRect(-s * 0.2, -s * 1.36, s * 0.4, s * 0.4);
    for (const y of [-0.14, 0.02, 0.16]) {
      ctx.beginPath();
      ctx.arc(0, s * y, s * 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const x of [-0.1, 0.1]) {
      ctx.beginPath();
      ctx.arc(s * x, -s * 0.58, s * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = c.main;
    ctx.fillRect(-s * 0.3, -s * 0.3, s * 0.6, s * 0.13);
    ctx.beginPath();
    ctx.moveTo(s * 0.42, -s * 0.3);
    ctx.lineTo(s * 0.7, 0);
    ctx.lineTo(s * 0.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f08a24';
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.54);
    ctx.lineTo(s * 0.52, -s * 0.46);
    ctx.lineTo(0, -s * 0.4);
    ctx.closePath();
    ctx.fill();
  },
  // 礼物盒
  (ctx, s, c) => {
    ctx.fillStyle = c.main;
    ctx.fillRect(-s * 0.7, -s * 0.3, s * 1.4, s * 1.15);
    ctx.fillStyle = c.deep;
    ctx.fillRect(-s * 0.8, -s * 0.56, s * 1.6, s * 0.32);
    ctx.fillStyle = c.light;
    ctx.fillRect(-s * 0.12, -s * 0.56, s * 0.24, s * 1.41);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * s * 0.3, -s * 0.72, s * 0.3, s * 0.17, side * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  // 袜子
  (ctx, s, c) => {
    ctx.fillStyle = c.main;
    ctx.beginPath();
    ctx.moveTo(-s * 0.42, -s * 0.9);
    ctx.lineTo(s * 0.3, -s * 0.9);
    ctx.lineTo(s * 0.3, s * 0.12);
    ctx.quadraticCurveTo(s * 0.36, s * 0.5, s * 0.86, s * 0.5);
    ctx.quadraticCurveTo(s * 1.02, s * 0.52, s * 1.02, s * 0.78);
    ctx.quadraticCurveTo(s * 1.02, s * 0.98, s * 0.78, s * 0.98);
    ctx.lineTo(-s * 0.12, s * 0.98);
    ctx.quadraticCurveTo(-s * 0.42, s * 0.98, -s * 0.42, s * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = c.light;
    ctx.fillRect(-s * 0.5, -s * 1.02, s * 0.88, s * 0.3);
    ctx.beginPath();
    ctx.arc(s * 0.86, s * 0.74, s * 0.22, 0, Math.PI * 2);
    ctx.fill();
  },
  // 月牙：一个金黄的圆，再用底纸的颜色盖掉一块
  (ctx, s, c, paper) => {
    ctx.fillStyle = c.gold;
    ctx.beginPath();
    ctx.arc(-s * 0.1, 0, s * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = paper;
    ctx.beginPath();
    ctx.arc(s * 0.4, -s * 0.2, s * 0.74, 0, Math.PI * 2);
    ctx.fill();
  },
  // 冬青
  (ctx, s, c) => {
    ctx.fillStyle = c.green;
    for (const turn of [-0.6, 0.6]) {
      ctx.beginPath();
      ctx.ellipse(turn * s * 0.42, -s * 0.2, s * 0.62, s * 0.3, turn, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = c.main;
    for (const [x, y] of [[0, 0.42], [-0.3, 0.16], [0.3, 0.16]]) {
      ctx.beginPath();
      ctx.arc(s * x, s * y, s * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  // 彩球
  (ctx, s, c) => {
    ctx.fillStyle = c.main;
    ctx.beginPath();
    ctx.arc(0, s * 0.14, s * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c.gold;
    ctx.fillRect(-s * 0.18, -s * 0.86, s * 0.36, s * 0.28);
    ctx.strokeStyle = c.gold;
    ctx.lineWidth = s * 0.08;
    ctx.beginPath();
    ctx.arc(0, -s * 0.98, s * 0.16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = c.light;
    ctx.beginPath();
    ctx.ellipse(-s * 0.32, -s * 0.1, s * 0.14, s * 0.26, 0.5, 0, Math.PI * 2);
    ctx.fill();
  },
  // 一杯冒着热气的可可
  (ctx, s, c) => {
    ctx.strokeStyle = c.main;
    ctx.lineWidth = s * 0.16;
    ctx.beginPath();
    ctx.arc(s * 0.5, s * 0.1, s * 0.4, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    ctx.fillStyle = c.main;
    roundRect(ctx, -s * 0.7, -s * 0.35, s * 1.2, s * 1.25, s * 0.16);
    ctx.fill();
    ctx.fillStyle = '#5a3420';
    ctx.beginPath();
    ctx.ellipse(-s * 0.1, -s * 0.35, s * 0.6, s * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = c.light;
    ctx.lineWidth = s * 0.09;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.3, -s * 0.66);
    ctx.quadraticCurveTo(-s * 0.5, -s * 0.92, -s * 0.28, -s * 1.1);
    ctx.stroke();
  },
  // 亮着窗的小木屋
  (ctx, s, c) => {
    ctx.fillStyle = '#36200f';
    ctx.fillRect(s * 0.22, -s * 0.9, s * 0.18, s * 0.5);
    ctx.fillStyle = '#8a5e3a';
    ctx.fillRect(-s * 0.62, -s * 0.1, s * 1.24, s * 1.05);
    ctx.fillStyle = c.light;
    ctx.beginPath();
    ctx.moveTo(-s * 0.84, -s * 0.06);
    ctx.lineTo(0, -s * 0.98);
    ctx.lineTo(s * 0.84, -s * 0.06);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = c.gold;
    ctx.fillRect(-s * 0.46, s * 0.24, s * 0.38, s * 0.38);
    ctx.fillRect(s * 0.08, s * 0.24, s * 0.38, s * 0.38);
  },
  // 一只红胸脯的小鸟
  (ctx, s, c) => {
    ctx.fillStyle = '#7a5a44';
    ctx.beginPath();
    ctx.ellipse(0, s * 0.12, s * 0.72, s * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(s * 0.5, -s * 0.5, s * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c.main;
    ctx.beginPath();
    ctx.ellipse(s * 0.22, s * 0.04, s * 0.4, s * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f08a24';
    ctx.beginPath();
    ctx.moveTo(s * 0.84, -s * 0.58);
    ctx.lineTo(s * 1.14, -s * 0.48);
    ctx.lineTo(s * 0.84, -s * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1b1c22';
    ctx.beginPath();
    ctx.arc(s * 0.6, -s * 0.6, s * 0.06, 0, Math.PI * 2);
    ctx.fill();
  },
  // 小鼓，上面架着两根鼓槌
  (ctx, s, c) => {
    ctx.fillStyle = c.main;
    ctx.fillRect(-s * 0.7, -s * 0.35, s * 1.4, s * 0.75);
    ctx.beginPath();
    ctx.ellipse(0, s * 0.4, s * 0.7, s * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c.deep;
    ctx.fillRect(-s * 0.7, s * 0.3, s * 1.4, s * 0.1);
    ctx.fillStyle = c.light;
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.35, s * 0.7, s * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = c.gold;
    ctx.lineWidth = s * 0.09;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.9, -s * 0.95);
    ctx.lineTo(s * 0.42, -s * 0.2);
    ctx.moveTo(s * 0.9, -s * 0.95);
    ctx.lineTo(-s * 0.42, -s * 0.2);
    ctx.stroke();
  },
  // 圣诞帽
  (ctx, s, c) => {
    ctx.fillStyle = c.main;
    ctx.beginPath();
    ctx.moveTo(-s * 0.7, s * 0.45);
    ctx.quadraticCurveTo(-s * 0.7, -s * 0.9, s * 0.3, -s * 0.7);
    ctx.quadraticCurveTo(s * 0.9, -s * 0.62, s * 0.86, -s * 0.12);
    ctx.quadraticCurveTo(s * 0.5, -s * 0.3, s * 0.3, s * 0.2);
    ctx.quadraticCurveTo(s * 0.1, s * 0.5, s * 0.7, s * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = c.light;
    roundRect(ctx, -s * 0.82, s * 0.4, s * 1.64, s * 0.34, s * 0.17);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(s * 0.84, -s * 0.14, s * 0.24, 0, Math.PI * 2);
    ctx.fill();
  },
];

// 倒数日历门后那块板子：四列六行共二十四格，每一格是一张底纸，上面画着一幅小画。
// 门关着的时候这些画都被挡着，开一扇门才露出一张。
export const CALENDAR_PIXELS = [528, 672];
export function calendarFaceTexture() {
  const [width, height] = CALENDAR_PIXELS;
  const sheet = canvas(width, height);
  const ctx = sheet.getContext('2d');
  const cell = width / 4;
  const row = height / 6;
  ctx.lineJoin = 'round';
  for (let i = 0; i < 24; i++) {
    const x = (i % 4) * cell;
    const y = Math.floor(i / 4) * row;
    ctx.fillStyle = PAPER[i % 2];
    ctx.fillRect(x, y, cell, row);
    ctx.strokeStyle = 'rgba(120,84,50,0.34)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 6, y + 6, cell - 12, row - 12);
    ctx.save();
    ctx.translate(x + cell / 2, y + row / 2);
    PICTURES[i % PICTURES.length](ctx, row * 0.37, PALETTES[Math.floor(i / PICTURES.length) % PALETTES.length], PAPER[i % 2]);
    ctx.restore();
  }
  return toTexture(sheet);
}

// 门上那串卡片的正面：一张图里排着六张卡片，每张画着一幅小画和两行“字”。
// 六张卡片合在一个网格里画（见 houseExtras.js），每张卡片在着色器里按自己的序号取图里对应的那一块。
// 最下面留了一条空白，卡片的背面取这里的颜色。图不生成小一级的副本，免得缩小以后相邻两张的颜色串到一起。
export const CARD_PIXELS = [384, 232];
export function cardAtlasTexture() {
  const [width, height] = CARD_PIXELS;
  const sheet = canvas(width, height);
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#f6efe2';
  ctx.fillRect(0, 0, width, height);
  const pictures = [1, 2, 10, 0, 12, 4];
  for (let i = 0; i < 6; i++) {
    const x = (i % 3) * 128 + 3;
    const y = Math.floor(i / 3) * 108 + 3;
    const w = 122;
    const h = 102;
    const palette = PALETTES[i % 3];
    ctx.fillStyle = '#fcf8ef';
    roundRect(ctx, x, y, w, h, 7);
    ctx.fill();
    ctx.strokeStyle = palette.main;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.save();
    ctx.translate(x + w / 2, y + h * 0.4);
    ctx.lineJoin = 'round';
    PICTURES[pictures[i]](ctx, 23, palette, '#fcf8ef');
    ctx.restore();
    ctx.strokeStyle = 'rgba(90,70,60,0.72)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    for (const [share, end] of [[0.78, 0.84], [0.89, 0.62]]) {
      ctx.beginPath();
      ctx.moveTo(x + w * 0.12, y + h * share);
      for (let k = 1; k <= 6; k++) ctx.lineTo(x + w * (0.12 + ((end - 0.12) * k) / 6), y + h * share + (k % 2 ? -1.2 : 1.2));
      ctx.stroke();
    }
  }
  const texture = toTexture(sheet);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

// 一颗边缘发虚的小红心，槲寄生晃动的时候从它底下飘出来。
export function heartTexture(size = 64) {
  const sheet = canvas(size);
  const ctx = sheet.getContext('2d');
  ctx.translate(size / 2, size / 2);
  ctx.shadowColor = 'rgba(255,255,255,0.9)';
  ctx.shadowBlur = size * 0.08;
  ctx.fillStyle = '#ffffff';
  heartPath(ctx, size * 0.28);
  ctx.fill();
  return toTexture(sheet);
}
