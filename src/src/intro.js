// 入场：打开的瞬间，圣诞树还是一团散开的星尘，围在树心四周缓缓地转。
// 头两秒里碎片旋转着聚拢成一棵树（就是手势“张开手掌”散开后合拢的过程，见 scatter.js），
// 同时画面由暗转亮、镜头从远处慢慢推近；彩灯从树底往树顶依次亮起，最后星亮起来、带一下闪光。
// 这里只管时间线。主循环每帧调用 update，拿到这一帧的亮度、镜头距离和碎片散开的程度去应用；
// 标题、操作栏和提示按同一份时间表（INTRO）在界面部分依次出现。
//
// 动效被暂停、或系统开启了“减少动态效果”时不播入场，直接呈现亮好灯的画面（见 main.js）。

// 时间表，单位是秒，从第一帧画面出来算起。
// 碎片在 0.15 到 2.05 秒之间聚拢成树；彩灯在 0.4 到 3.0 秒之间自下而上亮完；星在 2.4 到 3.3 秒之间亮起来。
// 操作提示不在这里：它在入场结束后才出现，免得被入场结束时弹出的通知盖住。
export const INTRO = {
  gather: [0.15, 2.05], // 散开的碎片聚拢成树
  brighten: [0, 1.6], // 画面由暗转亮
  approach: [0, 2.8], // 镜头推近
  title: 1.4, // 标题开始出现
  rail: 1.78, // 操作栏开始出现
  end: 3.4, // 星已经亮起，入场结束
};

// 画面最暗时是平时亮度的多少，以及镜头一开始比平时远多少。
const DARKEST = 0.18;
// 镜头一开始比平时远多少。开场时树是散开的，这一片碎片比树本身大，所以要远一些；
// 但也不能太远：留给“一有操作就收尾”的镜头行程越短，收尾越平顺。
const FARTHER = 1.22;
// 一有操作就收尾时，剩下的进度在这段时间内走完。
const HURRY = 0.5;

const easeOut = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const smooth = (t) => t * t * (3 - 2 * t);
const mix = (from, to, k) => from + (to - from) * k;
const clamp = (value) => Math.min(1, Math.max(0, value));
// 某一环节的进度：开始前是 0，结束后是 1，中间先快后慢。
const progress = (time, [from, to]) => easeOut(clamp((time - from) / (to - from)));

export function createIntro({ onStart, onEnd } = {}) {
  let started = 0;
  let time = 0;
  let hurryAt = 0;
  let done = false;
  let primed = false;

  function advance(now) {
    time = (now - started) / 1000;
    // 一有操作就尽快收尾：剩下的进度在半秒内平滑地走完，不硬跳到结尾。
    if (hurryAt) time += (INTRO.end - time) * smooth(Math.min(1, (now - hurryAt) / (HURRY * 1000)));
  }

  return {
    get playing() {
      return started > 0 && !done;
    },
    // 入场进行到第几秒。
    get time() {
      return time;
    },
    // 每一帧调用，返回这一帧的亮度和镜头距离（都是相对平时的倍数），以及碎片散开的程度（1 是散开，0 是聚好）。
    // 入场结束后返回 null，画面回到平时的样子。
    update(now) {
      if (done) return null;
      // 第一帧要把所有着色器编译好，可能卡上一两秒。所以入场从第二帧开始计时：
      // 画面第一次显示出来时，正好是最暗、最远、碎片散开的样子，头一段不会被卡顿吃掉。
      if (!started) {
        if (!primed) {
          primed = true;
          return { exposure: DARKEST, distance: FARTHER, scatter: 1 };
        }
        started = now;
        onStart?.();
      }
      advance(now);
      if (time >= INTRO.end) {
        done = true;
        onEnd?.();
        return null;
      }
      const gather = easeInOut(clamp((time - INTRO.gather[0]) / (INTRO.gather[1] - INTRO.gather[0])));
      return {
        exposure: mix(DARKEST, 1, progress(time, INTRO.brighten)),
        distance: mix(FARTHER, 1, progress(time, INTRO.approach)),
        scatter: 1 - gather,
      };
    },
    // 用户开始操作了：尽快收尾。
    hurry(now = performance.now()) {
      if (!done && !hurryAt) hurryAt = now;
    },
    // 直接到结尾。
    finish() {
      if (done) return;
      done = true;
      onEnd?.();
    },
  };
}
