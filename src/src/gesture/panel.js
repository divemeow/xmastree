// 手势面板：开关摄像头，用文字和一个进度环显示现在认出的手势。
//
// 摄像头的画面只送去识别，页面上任何地方都不显示它，开启手势以后画面上也不会多出任何图标。
// 识别的反馈只有两种：面板里的状态文字和进度环，以及手势触发以后页面自己的反应。
import { createTracker, gestureSupported, wasmBlocked, workerBlocked, CAMERA_REASONS } from './tracker.js';
import { createGestureController, GESTURE_LABELS } from './controller.js';

// hooks 里有三个回调，把手势接到页面上（见 main.js）：
//   stable(gesture)  手势稳定下来了。'open' 是张开手掌，'fist' 是握拳，'none' 是没有稳定的手势。
//   command(name)    触发了一个动作：'present'（握拳保持了一秒）或 'ok'。
//   edge(side)      看到手了，但它贴着摄像头画面的边（'bottom'、'top'、'left'、'right'），而且手势面板是收起来的。
// 手贴着画面边缘时的提示。这时只看得到一部分手，认不准手势，所以先请用户挪一挪。
const EDGE_HINTS = {
  bottom: '看到手了：把手再抬高一点，让手腕也进入画面',
  top: '看到手了：把手放低一点，让手腕也进入画面',
  left: '看到手了：手往画面中间挪一挪，让整只手都在画面里',
  right: '看到手了：手往画面中间挪一挪，让整只手都在画面里',
};

export function createGesturePanel({ state, ui, hooks }) {
  const video = document.getElementById('camera');
  const box = document.getElementById('camera-box');
  const statusText = document.getElementById('gesture-status');
  const ring = document.getElementById('gesture-ring');
  const reason = document.getElementById('gesture-reason');
  const panel = document.getElementById('panel-gesture');
  const rows = Array.from(document.querySelectorAll('.gestures li[data-gesture]'));
  const switches = Array.from(document.querySelectorAll('[data-camera]'));
  let busy = false;
  // 最新一帧识别出的关键点（没有识别到手时是 null）。只用于排查问题和核对。
  let latest = null;
  let latestScore = 0;
  let stable = 'none';
  // 最近几百帧的识别结果，只用于排查问题。摄像头关掉时清空。
  const recent = [];
  let processed = 0; // 一共识别了多少帧
  // 第一帧识别出来了没有（warmed），以及等它的那道时限（warm）。
  let warmed = false;
  let warm = 0;

  const tracker = createTracker(video);
  const controller = createGestureController({
    status: show,
    command: (name) => hooks.command?.(name),
  });

  function syncSwitch(on) {
    for (const button of switches) button.setAttribute('aria-pressed', String((button.getAttribute('data-camera') === 'on') === on));
    // 摄像头开着时，左下角的“手势”按钮下面亮一条金线。
    document.getElementById('btn-gesture').classList.toggle('is-live', on);
  }

  function show(info) {
    let text;
    if (!info.hand) text = EDGE_HINTS[info.edge] || '把手举到摄像头前';
    else if (info.gesture === 'none') text = '看到手了，握拳或者张开手掌试试';
    else text = info.fired ? GESTURE_LABELS[info.gesture] : `识别到：${GESTURE_LABELS[info.gesture]}`;
    if (info.hand && info.far) text += '（离摄像头近一点）';
    else if (info.hand && info.near) text += '（离摄像头远一点）';
    if (statusText.textContent !== text) statusText.textContent = text;
    // 手势面板收起来的时候，看不到面板里的这句提醒。这时另外通知页面，让它用一条通知说出来。
    if (info.edge && panel.hidden) hooks.edge?.(info.edge);
    // 进度环：握拳保持多久进入展示，OK 保持多久显示祝福。
    ring.style.setProperty('--progress', Math.max(0, Math.min(1, info.progress || 0)).toFixed(3));
    for (const row of rows) row.classList.toggle('is-now', Boolean(info.hand) && row.getAttribute('data-gesture') === info.gesture);
    // 稳定的手势变了才通知页面：张开手掌让树散开，握拳让它合拢。
    if (info.stable !== stable) {
      stable = info.stable;
      hooks.stable?.(stable);
    }
  }

  // 摄像头停下来以后的样子。code 是停下来原因的名字，没有就是用户自己关掉的。
  function stopped(code) {
    box.hidden = true;
    clearTimeout(warm);
    warmed = false;
    recent.length = 0;
    processed = 0;
    // 判定器里的状态也一并清空：重开以后，上一次保持到一半的手势要重新保持够久才会触发。
    controller.reset();
    syncSwitch(false);
    if (stable !== 'none') {
      stable = 'none';
      hooks.stable?.('none');
    }
    reason.textContent = code ? CAMERA_REASONS[code] || CAMERA_REASONS.worker : '';
    if (code) ui.announce(reason.textContent);
  }

  async function turnOn() {
    if (tracker.running || busy) return;
    busy = true;
    syncSwitch(true);
    reason.textContent = '';
    statusText.textContent = '正在加载手势识别';
    ring.style.setProperty('--progress', 0);
    box.hidden = false;
    warmed = false;
    try {
      await tracker.start(
        (points, score, spent) => {
          // 第一帧识别出来了，这才算准备好。
          if (!warmed) {
            warmed = true;
            clearTimeout(warm);
            statusText.textContent = '把手举到摄像头前';
          }
          latest = points;
          latestScore = score;
          // 把这一帧记下来，排查问题时用。只记关键点和把握程度，不涉及摄像头的画面。
          recent.push({ n: ++processed, points, score, aspect: tracker.aspect, spent, device: tracker.device });
          if (recent.length > 600) recent.splice(0, 300);
          controller.feed(points, performance.now(), tracker.aspect, score);
        },
        // 识别中途出错：停下来说明原因。
        (error) => stopped(error.code),
      );
      // 启动途中被关掉了：界面已经由“关”那一步收拾好，这里不再设“等第一帧”的提示。
      if (tracker.running) {
        // 引擎准备好以后，第一帧识别还要几秒钟（用显卡时要先编译着色器）。在这之前一直显示“正在加载手势识别”，
        // 免得用户以为已经在识别、却看不到自己的手。摄像头迟迟不送来画面时，等一会儿就不再等了。
        clearTimeout(warm);
        warm = setTimeout(() => {
          if (warmed) return;
          warmed = true;
          statusText.textContent = '把手举到摄像头前';
        }, 8000);
      }
    } catch (error) {
      stopped(error.code || 'worker');
    }
    busy = false;
  }

  function turnOff() {
    tracker.stop();
    stopped();
  }

  for (const button of switches) {
    button.addEventListener('click', () => {
      if (button.getAttribute('data-camera') === 'on') turnOn();
      else turnOff();
    });
  }
  // 这个窗口不支持手势识别，或者不允许运行它：直接说明原因，不让用户白等。
  // 后台线程能不能启动要试一下才知道，所以分两步：先看能不能编译识别引擎，再试后台线程。
  function refuse(code) {
    reason.textContent = CAMERA_REASONS[code];
    statusText.textContent = '这里用不了手势';
    box.hidden = false;
    for (const button of switches) {
      button.disabled = true;
      button.title = CAMERA_REASONS[code];
    }
  }
  if (!gestureSupported()) refuse('unsupported');
  else if (wasmBlocked()) refuse('blocked');
  else workerBlocked().then((blocked) => {
    if (blocked && !tracker.running) refuse('blocked');
  });

  return {
    get running() {
      return tracker.running;
    },
    // 最新一帧识别出的关键点，没有识别到手时是 null。只用于排查问题和核对。
    get last() {
      return latest;
    },
    // 最近几百帧的识别结果，每一帧有 21 个关键点、把握程度和画面的宽高比。只用于排查问题。
    get recent() {
      return recent;
    },
    // 识别引擎对“这是一只手”的把握程度，0 到 1。
    get score() {
      return latestScore;
    },
    stop: turnOff,
    // 只给检查脚本用：不经过摄像头，直接把一组关键点送去识别。
    feed: (points, now) => controller.feed(points, now),
  };
}
