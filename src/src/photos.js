// 照片：把选进来的图片缩小后存在浏览器里，并记下每一张挂在树上的位置。
//
// 照片单独存一份，不写进旧版本用的那份存档。旧版本打开时会按它认识的东西重写那份存档，
// 分开存的话，即使用旧版本打开过，照片也不会丢。原图不会被保存：这里只留下缩小后的那一张，也不会离开这台设备。
import { load, save } from './lib/storage.js';

const KEY = 'xmastree.photos.v1';
export const MAX_PHOTOS = 24;
// 挂在树上的照片挂件最多记多少处。和挂饰的总数上限一致（main.js 的 MAX_ORNAMENTS），只用来挡住坏了的存档。
const HANGING_LIMIT = 160;

// 保存下来的照片长边最多有多长、存成什么质量。浏览器存不下时，依次换用后面一种。
const SIZES = [
  [512, 0.82],
  [384, 0.7],
];
const ID_PATTERN = /^[a-z0-9]{4,10}$/;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export function isImage(file) {
  if (!file) return false;
  return file.type.startsWith('image/') || /\.(jpe?g|png|gif|webp|bmp|avif)$/i.test(file.name || '');
}

// 把一个图片文件读成可以画到画布上的东西。
export function readImage(file) {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file).catch(() => readWithElement(file));
  }
  return readWithElement(file);
}
function readWithElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image'));
    };
    image.src = url;
  });
}

// 把图片画到一块画布上：长边不超过 side，透明的地方垫上白色。
export function paint(image, side) {
  const width = image.width || image.videoWidth;
  const height = image.height || image.videoHeight;
  const scale = Math.min(1, side / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// 存档可能来自旧版本，也可能被改过，逐项检查，只认格式正确的照片。
// 宽高限制在 1 到 1024 之间：本作品自己存的长边最多 512，坏掉的存档里万一是个天文数字，
// 也建不出一块大得画不了的画布。
const photoSide = (value) => Math.min(1024, Math.max(1, Math.round(Number(value)) || 1));
function sanitize(raw) {
  const clean = { photos: {}, hanging: [] };
  if (!raw || typeof raw !== 'object') return clean;
  let count = 0;
  for (const [id, item] of Object.entries(raw.photos || {})) {
    if (count >= MAX_PHOTOS || !ID_PATTERN.test(id)) continue;
    if (!item || typeof item.d !== 'string' || !item.d.startsWith('data:image/jpeg;base64,')) continue;
    clean.photos[id] = { d: item.d, w: photoSide(item.w), h: photoSide(item.h) };
    count++;
  }
  if (Array.isArray(raw.hanging)) {
    for (const item of raw.hanging) {
      // 同一张照片可以挂在树上的好几处，这里不按编号去重：去重的话，重新打开页面时其余几处会丢。
      if (!item || !clean.photos[item.id]) continue;
      if (!Number.isFinite(item.y) || !Number.isFinite(item.a)) continue;
      if (clean.hanging.length >= HANGING_LIMIT) break;
      clean.hanging.push({ id: item.id, y: clamp(item.y, 0.8, 3.95), a: item.a });
    }
  }
  return clean;
}

export function createPhotos() {
  let record = sanitize(load(KEY));
  // 每张照片缩小后的画布。挂饰和小屋里的相框都直接拿它当贴图用。
  const canvases = new Map();

  function persist() {
    return save(record, KEY);
  }

  return {
    get count() {
      return Object.keys(record.photos).length;
    },
    // 把上次保存的照片读出来，画到画布上。页面打开时调用一次。
    async ready() {
      await Promise.all(
        Object.entries(record.photos).map(([id, item]) => new Promise((resolve) => {
          const image = new Image();
          image.onload = () => {
            // 画不出来（比如画布分配失败）也只跳过这一张：以前这里一抛错，这个 Promise 永远不结束，
            // 整个页面都起不来。
            try {
              const canvas = document.createElement('canvas');
              canvas.width = item.w;
              canvas.height = item.h;
              canvas.getContext('2d').drawImage(image, 0, 0, item.w, item.h);
              canvases.set(id, canvas);
            } catch (error) {
              // 没有画布的照片和读不出来的照片一样处理：不挂到树上，其余照片照常。
            }
            resolve();
          };
          image.onerror = resolve;
          image.src = item.d;
        })),
      );
    },
    list() {
      return Object.entries(record.photos).map(([id, item]) => ({ id, width: item.w, height: item.h, canvas: canvases.get(id) }));
    },
    canvasOf(id) {
      return canvases.get(id) || null;
    },
    // 照片的图片数据，可以直接写进 img 的 src 或者样式的 background-image。
    dataOf(id) {
      return record.photos[id]?.d || '';
    },
    // 加进一张照片，返回它的编号。遇到问题时抛出错误，错误的 message 是原因：
    //   image   这个文件读不出图片
    //   full    照片已经有 MAX_PHOTOS 张
    //   storage 浏览器存不下
    async add(file) {
      if (Object.keys(record.photos).length >= MAX_PHOTOS) throw new Error('full');
      let source;
      try {
        source = await readImage(file);
      } catch (error) {
        throw new Error('image');
      }
      for (const [side, quality] of SIZES) {
        const canvas = paint(source, side);
        const id = Math.random().toString(36).slice(2, 8);
        const previous = record.photos;
        record.photos = { ...previous, [id]: { d: canvas.toDataURL('image/jpeg', quality), w: canvas.width, h: canvas.height } };
        if (persist()) {
          canvases.set(id, canvas);
          if (source.close) source.close();
          return id;
        }
        // 没存上：退回原来的样子，换小一点、画质低一点的再试。
        record.photos = previous;
      }
      if (source.close) source.close();
      throw new Error('storage');
    },
    remove(id) {
      if (!record.photos[id]) return false;
      const photos = { ...record.photos };
      delete photos[id];
      record.photos = photos;
      record.hanging = record.hanging.filter((item) => item.id !== id);
      canvases.delete(id);
      persist();
      return true;
    },
    hanging() {
      return record.hanging;
    },
    // 记下每张照片挂在树上的位置：[{ id, y, a }]。
    setHanging(list) {
      record.hanging = list;
      persist();
    },
  };
}
