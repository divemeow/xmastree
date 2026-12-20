// 本地存储：文件直接打开时，个别浏览器可能禁用 localStorage，这里统一兜底。
// 存档带版本号：旧版本曾把“动效暂停”当成默认值存下来，换用新的键，避免旧存档让画面一打开就是静止的。
const KEY = 'xmastree.v2';
const memory = new Map();

// 读一份存档。key 默认是设置、挂饰和摆件的那一份；照片和自定义手势各有自己的一份。
export function load(key = KEY) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch (error) {
    return memory.get(key);
  }
  return memory.get(key);
}

// 写一份存档。返回 false 只有一种情况：本地存储的空间满了。调用方可以缩小内容再试。
export function save(data, key = KEY) {
  memory.set(key, data);
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (error) {
    // 浏览器根本不让使用本地存储时，只留在内存里，本次打开期间仍然有效，所以也算存下了。
    return !/quota/i.test((error && (error.name || error.code)) || '');
  }
  return true;
}
