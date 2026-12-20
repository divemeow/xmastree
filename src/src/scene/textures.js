import * as THREE from 'three';

// 所有贴图都在这里用画布画出来，文件不引用任何外部图片。

function makeCanvas(width, height = width) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function toTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// 柔和的圆形光点：中心亮，向外衰减。
export function glowTexture(size = 128, core = 0.18, softness = 3.2) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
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
  return toTexture(canvas);
}

// 树顶星的光芒：中间一团柔光，向六个方向伸出细长的光，边缘是渐隐的，不是硬邦邦的直线。
export function rayTexture(size = 256) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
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
  ray(0, half * 0.97, 5, 0.5);
  ray(Math.PI, half * 0.97, 5, 0.5);
  ray(Math.PI / 2, half * 0.6, 3.4, 0.34);
  ray(-Math.PI / 2, half * 0.6, 3.4, 0.34);
  ray(Math.PI / 4, half * 0.46, 2.2, 0.16);
  ray(-Math.PI * 0.75, half * 0.46, 2.2, 0.16);
  ray(-Math.PI / 4, half * 0.36, 2, 0.12);
  ray(Math.PI * 0.75, half * 0.36, 2, 0.12);
  const core = ctx.createRadialGradient(half, half, 0, half, half, half * 0.2);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(0.45, 'rgba(255,255,255,0.5)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

// 月亮本体：边缘清晰的圆盘，上面有几块淡淡的月海。外面的大光晕另用一张柔光贴图。
export function moonTexture(size = 256) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const radius = size * 0.43;
  const disc = ctx.createRadialGradient(half - radius * 0.35, half - radius * 0.35, radius * 0.1, half, half, radius);
  disc.addColorStop(0, '#fffef8');
  disc.addColorStop(0.7, '#f4f6fb');
  disc.addColorStop(1, '#cfd9ea');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(half, half, radius, 0, Math.PI * 2);
  ctx.fill();

  // 月海：位置固定的几块浅灰色斑。
  const maria = [
    [-0.3, -0.2, 0.3, 0.2], [0.24, -0.36, 0.2, 0.14], [0.34, 0.12, 0.22, 0.18],
    [-0.12, 0.36, 0.26, 0.13], [-0.44, 0.2, 0.16, 0.11], [0.02, -0.02, 0.18, 0.13],
  ];
  ctx.fillStyle = 'rgba(150,168,204,0.26)';
  for (const [dx, dy, rx, ry] of maria) {
    ctx.beginPath();
    ctx.ellipse(half + dx * radius, half + dy * radius, rx * radius, ry * radius, dx * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // 几个小环形山。
  ctx.fillStyle = 'rgba(140,158,196,0.22)';
  for (const [dx, dy, r] of [[0.5, -0.3, 0.06], [-0.62, -0.42, 0.05], [0.18, 0.56, 0.045], [-0.5, 0.5, 0.035]]) {
    ctx.beginPath();
    ctx.arc(half + dx * radius, half + dy * radius, r * radius, 0, Math.PI * 2);
    ctx.fill();
  }
  // 只保留圆盘内的部分，边缘留一两个像素的柔过渡。
  ctx.globalCompositeOperation = 'destination-in';
  const edge = ctx.createRadialGradient(half, half, radius - 2, half, half, radius + 0.5);
  edge.addColorStop(0, 'rgba(0,0,0,1)');
  edge.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

// 一缕薄云：由许多个柔光圆叠成一条横向的云带，两头渐隐。
export function cloudTexture(width = 256, height = 64) {
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const blobs = [
    [0.16, 0.6, 0.3], [0.3, 0.46, 0.4], [0.44, 0.52, 0.5], [0.58, 0.42, 0.44],
    [0.7, 0.55, 0.38], [0.84, 0.62, 0.26], [0.5, 0.66, 0.3], [0.24, 0.7, 0.22],
  ];
  for (const [x, y, r] of blobs) {
    const gradient = ctx.createRadialGradient(x * width, y * height, 0, x * width, y * height, r * height);
    gradient.addColorStop(0, 'rgba(255,255,255,0.5)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.globalCompositeOperation = 'destination-in';
  const fade = ctx.createLinearGradient(0, 0, width, 0);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(0.2, 'rgba(0,0,0,1)');
  fade.addColorStop(0.8, 'rgba(0,0,0,1)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, width, height);
  return toTexture(canvas);
}

// 一个边缘柔化的椭圆，用来在雪地上印脚印。
export function printTexture(size = 64) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size * 0.48);
  gradient.addColorStop(0, 'rgba(255,255,255,0.95)');
  gradient.addColorStop(0.7, 'rgba(255,255,255,0.7)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

// 一团边缘柔化的阴影：中间最深，向外渐渐变淡。垫在礼物和摆件的脚下，让它们像是陷在雪里。
export function shadeTexture(size = 64) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.62)');
  gradient.addColorStop(0.8, 'rgba(255,255,255,0.16)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

// 雪花：中间一个清晰的小圆，边缘略柔。
export function flakeTexture(size = 64) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.42, 'rgba(255,255,255,0.95)');
  gradient.addColorStop(0.7, 'rgba(255,255,255,0.35)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

// 烟囱里冒出的一团烟：边缘很淡的圆。
export function puffTexture(size = 128) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  for (const [dx, dy, r] of [[0, 0, 0.5], [-0.14, 0.08, 0.3], [0.16, 0.05, 0.32], [0.02, -0.16, 0.28], [-0.02, 0.2, 0.26]]) {
    const gradient = ctx.createRadialGradient(half + dx * size, half + dy * size, 0, half + dx * size, half + dy * size, r * size);
    gradient.addColorStop(0, 'rgba(255,255,255,0.34)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  return toTexture(canvas);
}
