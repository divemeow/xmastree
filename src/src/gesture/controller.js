// 手势的判定：把识别出的关键点变成“现在是什么手势”，并决定什么时候触发动作。
//
// 单看一帧很容易认错，比如从握拳换到张开手掌的路上，会有一两帧四根手指半伸不伸。所以这里做了几件事：
//   - 一个新手势要连续出现两帧才算数；
//   - 手势要稳定保持一小会儿（约四分之一秒）才算“稳定”，页面据此决定树是散开还是合拢；
//   - 握拳保持一秒触发“进入展示”，OK 保持约半秒触发“显示祝福”；触发过一次以后，要先把姿势换掉才能再触发。
import { readHand, classify } from './rules.js';

export const GESTURE_LABELS = {
  none: '没有认出手势',
  open: '张开手掌',
  fist: '握拳',
  ok: 'OK',
};

const SETTLE_FRAMES = 2; // 一个新手势要连续出现几帧才被接受。按帧数而不是按毫秒：识别退到处理器时每帧一百多毫秒，按时间算一帧就够，去不了抖。
const LOST_GRACE = 350; // 手一下子没认出来时，这么多毫秒以内不算“手离开了”
const STABLE = 250; // 手势保持多久算稳定
const HOLD = { ok: 450, fist: 1000 }; // 触发动作各需要保持多久
const FAR = 0.034; // 掌宽不到画面宽度的这个比例，手离镜头有点远
const NEAR = 0.5; // 掌宽超过画面宽度的这个比例，手离镜头太近
// 不是每一帧认出的“手”都算数。要连续认出足够多的帧，才把它当成手：最近这十几帧里，
// 至少要有 TRUST_FRAMES 帧同时满足下面三条（见下面 feed 里的 trusted）：
//   - 关键点的比例像一只真手。画面里的脸偶尔会被识别引擎误认成手，这时的关键点拇指显得特别长；
//   - 把握程度不低于 TRUST_SCORE。实测真手的把握程度在 0.8 到 1 之间，常有一点波动，所以不卡得太死；
//   - 手完整地在画面里，没有贴着画面的边。
const WINDOW = 12;
const TRUST_FRAMES = 9;
const TRUST_SCORE = 0.8;
const EDGE_HOLD = 1500; // 手贴着画面边缘的提醒保持多久。识别一帧一帧地有些波动，不保持一会儿的话，提示会来回跳。

// handlers 里有三个回调，都可以不传：
//   status(info)     每识别一帧调用一次。info.hand 表示有没有看到一只完整的手；info.gesture 是当前的姿势；
//                    info.stable 是已经稳定保持的手势（还没稳定时是 'none'）；info.progress 是 0 到 1，表示
//                    离触发还有多久；info.far 和 info.near 提示手离镜头太远或太近；
//                    info.edge 是 'bottom'、'top'、'left'、'right' 之一，表示看到了手但它贴着画面的这一条边。
//   command(name)    触发了一个动作：'present'（握拳保持了一秒）或 'ok'（OK 保持了一会儿）。
export function createGestureController(handlers = {}) {
  let smoothGap = 0;
  let current = 'none';
  let candidate = 'none';
  let candidateFrames = 0;
  let since = 0;
  let fired = false;
  let lostAt = 0;
  // 最近十几帧里，每一帧算不算“看到了一只完整、像真手的手”。
  const seen = new Uint8Array(WINDOW);
  let cursor = 0;
  let seenCount = 0;
  let wasTrusted = false;
  let edgeShown = false;
  let edgeUntil = 0;
  let edgeSide = null;

  // 手离开画面或者还信不过时，把姿势回到“没有手势”。最近这些帧认没认出手，由上面的计数另外管。
  function drop() {
    current = 'none';
    candidate = 'none';
    candidateFrames = 0;
    fired = false;
  }

  function noHand(now, edge) {
    drop();
    handlers.status?.({ hand: false, gesture: 'none', stable: 'none', progress: 0, edge: edge || null });
  }

  return {
    // 每识别出一帧就调用一次。points 是 21 个点，没有识别到手时是 null。aspect 是摄像头画面的宽高比，
    // score 是识别引擎对“这是一只手”的把握程度（0 到 1），不传时按 1 算。
    feed(points, now = performance.now(), aspect = 4 / 3, score = 1) {
      const hand = readHand(points, aspect);
      // 看到了一只够大的手，把握程度也够。
      const solid = Boolean(hand) && hand.usable && score >= TRUST_SCORE;
      // 手贴着画面的边，只看得到一部分（手离镜头很近时不算，那是另一回事）。这时关键点挤在边上，认不准手势。
      const edge = solid && hand.palm <= NEAR && hand.edge;
      // 这一帧算不算数。
      const trusted = solid && hand.plausible && !edge;
      // 更新“最近十几帧里算数的有几帧”。
      seenCount -= seen[cursor];
      seen[cursor] = trusted ? 1 : 0;
      seenCount += seen[cursor];
      cursor = (cursor + 1) % WINDOW;
      // 算数的帧还不够多：先不把它当成手，免得被偶尔的误认带动。等连续认出的帧够了，下面的判断才会进行。
      // 从“当成手”变成“不当成手”的那一刻，要通知页面一次，页面上“看到手了”的提示才会收起。
      if (seenCount < TRUST_FRAMES) {
        // 手贴着画面的边：不认手势，只提醒挪一挪。提醒保持一小会儿，手挪开或者离开画面以后才收起。
        if (edge) {
          edgeShown = true;
          edgeUntil = now + EDGE_HOLD;
          edgeSide = hand.edge;
        } else if (edgeShown && now >= edgeUntil) {
          edgeShown = false;
          noHand(now);
        }
        if (edgeShown) {
          drop();
          wasTrusted = false;
          handlers.status?.({ hand: false, gesture: 'none', stable: 'none', progress: 0, edge: edgeSide });
          return;
        }
        if (wasTrusted || current !== 'none') noHand(now);
        wasTrusted = false;
        return;
      }
      edgeShown = false;
      wasTrusted = true;
      if (!hand) {
        if (now - lostAt > LOST_GRACE) noHand(now);
        return;
      }
      lostAt = now;

      // 拇指和食指的指尖距离一帧一帧地有些抖动，先平滑再判断，不会因为一帧的抖动就在“捏着”和“分开”之间来回跳。
      smoothGap += (hand.gap - smoothGap) * 0.6;
      hand.gap = smoothGap;
      const gesture = classify(hand);

      // 新手势要连续出现两帧才被接受。
      if (gesture !== candidate) {
        candidate = gesture;
        candidateFrames = 1;
      } else if (candidateFrames < SETTLE_FRAMES) {
        candidateFrames++;
      }
      if (gesture !== current && candidateFrames >= SETTLE_FRAMES) {
        current = gesture;
        since = now;
        fired = false;
      }
      const held = now - since;
      const need = HOLD[current];
      if (!fired && need && held >= need) {
        fired = true;
        handlers.command?.(current === 'ok' ? 'ok' : 'present');
      }

      handlers.status?.({
        hand: true,
        gesture: current,
        stable: held >= STABLE ? current : 'none',
        progress: need ? Math.min(1, held / need) : 0,
        fired,
        edge: null,
        // 手离镜头太远或太近时认不准，提示一下。
        far: hand.palm < FAR,
        near: hand.palm > NEAR,
      });
    },
    get gesture() {
      return current;
    },
    // 清空全部状态。摄像头关掉时调用：重开以后，上一次保持到一半的手势和“看到手”的帧数都不再起作用。
    reset() {
      drop();
      smoothGap = 0;
      since = 0;
      lostAt = 0;
      seen.fill(0);
      seenCount = 0;
      cursor = 0;
      wasTrusted = false;
      edgeShown = false;
      edgeUntil = 0;
      edgeSide = null;
    },
  };
}
