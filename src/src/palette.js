// 做 OK 手势时浮现的一句祝福。它是固定的，小屋墙上的灯牌显示的也是这一句。
export const BLESSING = '圣诞快乐，愿你被温柔以待！';

// 灯色主题。每个主题是一组颜色，灯泡沿灯线依次取色。
export const THEMES = {
  gold: { label: '暖金', colors: ['#ffd98a', '#ffb648', '#fff3cf', '#ffc766'] },
  candy: { label: '糖果', colors: ['#ff5f72', '#ffd166', '#5fd8c8', '#ffa3cd', '#fff6e4'] },
  aurora: { label: '极光', colors: ['#6cf2c2', '#52d4ff', '#b992ff', '#a9ff9f'] },
  ice: { label: '冰蓝', colors: ['#eaf8ff', '#8fd0ff', '#cdbcff', '#bfeaff'] },
  crimson: { label: '绯红', colors: ['#ff4b5c', '#ff4b5c', '#fff3e0', '#ff4b5c', '#ffb547'] },
  candle: { label: '烛光', colors: ['#fff1c8', '#ffdc96', '#fff8e2', '#ffd07f'] },
};

export const THEME_ORDER = ['gold', 'candy', 'aurora', 'ice', 'crimson', 'candle'];

// 控制条上直接列出前四种灯色，其余的在设置面板里。
export const DOCK_THEMES = ['gold', 'candy', 'aurora', 'ice'];

export const MODES = [
  ['steady', '常亮'],
  ['breathe', '呼吸'],
  ['twinkle', '闪烁'],
  ['chase', '流水'],
  ['alternate', '交替'],
];

export const ORNAMENTS = [
  ['bauble', '彩球'],
  ['snowman', '小雪人'],
  ['gingerbread', '姜饼人'],
  ['gift', '礼物盒'],
  ['stocking', '圣诞袜'],
  ['bow', '蝴蝶结'],
  ['pinecone', '松果'],
  ['candy', '拐杖糖'],
  ['snowflake', '雪花'],
  ['bell', '铃铛'],
  ['wish', '心愿卡'],
  ['photo', '照片'],
];

// 可以摆到雪地上的东西。前三样会一直留在雪地上；许愿灯放飞以后会自己飘远、消失，不占位置。
export const GROUND_ITEMS = [
  ['present', '礼物盒'],
  ['snowpal', '小雪人'],
  ['sapling', '小圣诞树'],
  ['lantern', '许愿灯'],
];
export const GROUND_PLACEABLE = GROUND_ITEMS.map(([kind]) => kind).filter((kind) => kind !== 'lantern');

// 挂饰数量上限：再多会拖慢画面，也会把树压得看不出形状。
export const MAX_ORNAMENTS = 160;
// 雪地上摆件的件数上限。
export const MAX_GROUND_ITEMS = 40;

export const SCENES = [
  ['night', '雪夜'],
  ['aurora', '极光'],
  ['dusk', '暮色'],
];

export const TOPPERS = [
  ['star', '星星'],
  ['snowflake', '雪花'],
  ['bow', '蝴蝶结'],
];

export const GARLANDS = [
  ['none', '不挂'],
  ['gold', '金色'],
  ['silver', '银色'],
  ['red', '红色'],
];

export const LIGHT_DENSITY = [
  ['sparse', '稀疏'],
  ['normal', '适中'],
  ['dense', '密集'],
];

// 装饰的密度档次：换一档，树上的装饰和雪地上配好的摆件都会整套换掉。
// 第三个数是树上的件数，第四个数是这一档在雪地上配好的件数；密集档算下来还给用户留着 22 件可摆的余量。
export const DRESSING = [
  ['sparse', '稀疏', 24, 6],
  ['medium', '中等', 48, 12],
  ['dense', '密集', 84, 18],
];

export const WINDS = [
  ['calm', '无风'],
  ['breeze', '微风'],
  ['gusty', '大风'],
];

export const QUALITIES = [
  ['auto', '自动'],
  ['high', '清晰'],
  ['low', '流畅'],
];

// 树下的摆件：各是一个开关。
export const PROPS = [
  ['snowman', '雪人'],
  ['reindeer', '驯鹿雪橇'],
  ['cabin', '小木屋'],
  ['lamps', '路灯'],
];

// 曲目（按连播的顺序）。unit 是一个八分音符有多少秒；style 是配器方式，见 audio.js；shift 是整体升高几个半音；
// gain 是整首的音量倍数，用来让不同配器的曲子听起来一样响（长笛比钢片琴和钟琴响得多）。
// angels 的谱子里没有标和弦，这里照着旋律补了一组。
export const PLAYLIST = [
  { id: 'jingle', name: '铃儿响叮当', unit: 0.24, style: 'sleigh' },
  { id: 'silent', name: '平安夜', unit: 0.4, style: 'musicbox' },
  { id: 'deck', name: '装饰大厅', unit: 0.25, style: 'sleigh' },
  { id: 'noel', name: '第一支圣诞歌', unit: 0.33, style: 'musicbox' },
  { id: 'faithful', name: '齐来崇拜', unit: 0.3, style: 'hymn', shift: 12, gain: 0.52 },
  { id: 'wish', name: '我们祝你圣诞快乐', unit: 0.25, style: 'musicbox' },
  { id: 'child', name: '绿袖子', unit: 0.33, style: 'musicbox' },
  { id: 'joy', name: '普世欢腾', unit: 0.3, style: 'hymn', gain: 0.52 },
  { id: 'ilnest', name: '圣婴诞生', unit: 0.29, style: 'musicbox' },
  { id: 'angels', name: '天使歌唱', unit: 0.285, style: 'musicbox', chords: [
    [0, 'D'], [8, 'A7'], [16, 'D'], [24, 'D'], [32, 'D'], [40, 'A7'], [48, 'D'], [56, 'D'],
    [64, 'D'], [72, 'G'], [80, 'D'], [88, 'A7'], [96, 'D'], [104, 'A7'], [112, 'D'], [120, 'D'],
    [128, 'D'], [136, 'G'], [144, 'D'], [152, 'A7'], [160, 'D'], [168, 'A7'], [176, 'D'], [184, 'D'],
  ] },
  { id: 'bleak', name: '寒冬月中旬', unit: 0.38, style: 'musicbox', shift: 12 },
];
// “auto”是随机播放，其余是单曲循环。
export const SONG_ORDER = ['auto', ...PLAYLIST.map((song) => song.id)];
