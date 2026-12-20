import { load, save } from './lib/storage.js';
import {
  GROUND_ITEMS, GROUND_PLACEABLE, MAX_GROUND_ITEMS, MAX_ORNAMENTS, ORNAMENTS, PLAYLIST, SONG_ORDER,
  THEME_ORDER, MODES, SCENES, TOPPERS, GARLANDS, LIGHT_DENSITY, DRESSING, WINDS, QUALITIES,
} from './palette.js';

const TREE_TYPES = ORNAMENTS.map(([type]) => type);
// 当前选中的东西：可以是挂到树上的挂饰，也可以是摆到雪地上的摆件。
const ITEM_TYPES = [...TREE_TYPES, ...GROUND_ITEMS.map(([kind]) => kind)];

export const DEFAULTS = {
  theme: 'gold',
  mode: 'twinkle',
  ornament: 'bauble',
  snow: 55,
  glow: 55,
  gifts: 6,
  volume: 70,
  song: 'auto',
  ambience: true,
  autoRotate: false,
  motionPaused: false,
  // 表示音乐现在是否正在播放。音乐默认是打开的：页面一准备好就会试着播放（见 main.js），
  // 所以这里的初值只是“还没开始播放”，不是默认关着。
  music: false,
  fullscreen: false,
  hideUi: false,
  sfx: true,
  scene: 'night',
  topper: 'star',
  garland: 'gold',
  density: 'normal',
  dressing: 'dense',
  wind: 'breeze',
  quality: 'auto',
  snowman: true,
  reindeer: true,
  cabin: true,
  lamps: true,
};

// 每一种设置只接受合法的值。存档可能来自旧版本，也可能被改过，不能直接信任。
const CHOICES = {
  theme: THEME_ORDER,
  mode: MODES.map(([mode]) => mode),
  ornament: ITEM_TYPES,
  song: SONG_ORDER,
  scene: SCENES.map(([scene]) => scene),
  topper: TOPPERS.map(([topper]) => topper),
  garland: GARLANDS.map(([garland]) => garland),
  density: LIGHT_DENSITY.map(([density]) => density),
  dressing: DRESSING.map(([dressing]) => dressing),
  wind: WINDS.map(([wind]) => wind),
  quality: QUALITIES.map(([quality]) => quality),
};
const RANGES = { snow: [0, 100], glow: [0, 100], gifts: [0, 14], volume: [0, 100] };
const FLAGS = ['autoRotate', 'motionPaused', 'sfx', 'ambience', 'snowman', 'reindeer', 'cabin', 'lamps'];

function sanitizeSettings(raw) {
  const settings = { ...DEFAULTS };
  if (!raw || typeof raw !== 'object') return settings;
  for (const [key, allowed] of Object.entries(CHOICES)) {
    if (allowed.includes(raw[key])) settings[key] = raw[key];
  }
  for (const [key, [low, high]] of Object.entries(RANGES)) {
    if (typeof raw[key] === 'number' && Number.isFinite(raw[key])) settings[key] = Math.min(high, Math.max(low, Math.round(raw[key])));
  }
  for (const key of FLAGS) {
    if (typeof raw[key] === 'boolean') settings[key] = raw[key];
  }
  return settings;
}

// 每件挂饰记录挂点的类型、高度和方位角，再挂回树上时与视角无关。
function sanitizeDecorations(raw) {
  if (!Array.isArray(raw)) return null;
  const list = [];
  for (const item of raw.slice(0, MAX_ORNAMENTS)) {
    if (!item || !TREE_TYPES.includes(item.type)) continue;
    if (!Number.isFinite(item.y) || !Number.isFinite(item.a)) continue;
    list.push({
      type: item.type,
      y: Math.min(4.2, Math.max(0.55, item.y)),
      a: ((item.a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2),
      text: item.type === 'wish' && typeof item.text === 'string' ? item.text.trim().slice(0, 12) : '',
    });
  }
  return list;
}

// 摆在雪地上的东西：种类、位置、朝向和花色。旧版本的存档里没有这一项，当作没有摆过。
function sanitizeGround(raw) {
  if (!Array.isArray(raw)) return [];
  const list = [];
  for (const item of raw.slice(0, MAX_GROUND_ITEMS)) {
    if (!item || !GROUND_PLACEABLE.includes(item.kind)) continue;
    if (!Number.isFinite(item.x) || !Number.isFinite(item.z)) continue;
    const distance = Math.hypot(item.x, item.z);
    if (distance < 1 || distance > 18) continue;
    list.push({
      kind: item.kind,
      x: item.x,
      z: item.z,
      r: Number.isFinite(item.r) ? item.r : 0,
      v: Number.isInteger(item.v) ? Math.abs(item.v) : list.length,
    });
  }
  return list;
}

// 上一次听到的那一首。存档里可能什么都有，只认曲单里确实有的曲目。
function sanitizePlayed(raw) {
  return PLAYLIST.some((song) => song.id === raw) ? raw : '';
}

// 页面的设置、挂饰清单和雪地上的摆件。设置变化时通知订阅者，由界面和场景各自做出反应。
export function createState() {
  const saved = load();
  const settings = sanitizeSettings(saved && saved.settings);
  // 旧版本的装饰档位（素雅/适中/繁茂/挂满）在新版里已经不存在。这样的存档升上来时，
  // 树上那批按旧档挂的装饰不再对得上号，就当没有那份清单，按新的默认档重新挂一套。
  const staleDressing = Boolean(saved && saved.settings && saved.settings.dressing && !CHOICES.dressing.includes(saved.settings.dressing));
  const data = {
    decorations: staleDressing || !saved ? null : sanitizeDecorations(saved.decorations),
    ground: sanitizeGround(saved && saved.ground),
    // 下次打开时第一首避开它，免得连着两次打开都是同一首歌。
    played: sanitizePlayed(saved && saved.played),
  };
  const listeners = new Set();

  return {
    get(key) {
      return settings[key];
    },
    set(key, value) {
      if (settings[key] === value) return false;
      settings[key] = value;
      for (const listener of listeners) listener(key, value);
      return true;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get decorations() {
      return data.decorations;
    },
    set decorations(list) {
      data.decorations = list;
    },
    get ground() {
      return data.ground;
    },
    set ground(list) {
      data.ground = list;
    },
    get played() {
      return data.played;
    },
    set played(id) {
      data.played = id;
    },
    persist() {
      save({ version: 4, settings, decorations: data.decorations, ground: data.ground, played: data.played });
    },
  };
}
