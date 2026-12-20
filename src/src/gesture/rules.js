// 手势规则：根据手上 21 个点的位置，判断手指伸没伸直、拇指和食指有没有捏在一起，以及这是哪一种手势。
// 这一部分只做计算，不碰页面，所以可以单独拿来核对（见 tools/gesture-rules.mjs）。
//
// 一共认三种手势：握拳（fist）、张开手掌（open）、OK（ok），其余都算“没有认出”（none）。
//
// 21 个点的编号：0 手腕；拇指 1–4（4 是指尖）；食指 5–8（8 是指尖）；中指 9–12；无名指 13–16；小指 17–20。
// 5、9、13、17 是四根手指的指根。点的坐标是相对于画面宽高的比例，原点在左上角。

export const GESTURES = ['open', 'fist', 'ok', 'none'];

// 下面的门槛来自三批真实数据：MediaPipe 官方公布的手部关键点（握拳、食指、点赞、比耶，各含转动手腕后的版本），
// 用识别库从手部照片里、按真人在摄像头前的大小取出的关键点，以及真实摄像头前录下来的关键点。
// 伸直的手指“指尖到手腕”的距离是“指关节到手腕”的 1.3 倍左右，弯下来以后不到 0.8 倍。
const STRAIGHT = 1.12; // 不小于它算伸直
const BENT = 0.95; // 小于它算弯着
const TOUCHING = 0.35; // 拇指和食指的指尖相距不超过一个掌宽的这个比例，算捏在一起
const MIN_PALM = 0.02; // 掌宽不到画面宽度的 2%：手离得太远，或者认错了东西，这时的关键点已经不可靠
const EDGE = 0.035; // 手腕离画面的边不到这么远，就算贴着边了

const distance = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

// 读出一只手的状态。points 是 21 个点，每个点至少有 x、y；aspect 是画面的宽高比。
// 画面的宽和高不一样，先把横坐标乘上宽高比，距离才没有被拉长或压扁。
export function readHand(points, aspect = 4 / 3) {
  if (!points || points.length < 21) return null;
  const x = new Float32Array(21);
  const y = new Float32Array(21);
  for (let i = 0; i < 21; i++) {
    x[i] = points[i][0] * aspect;
    y[i] = points[i][1];
  }
  const d = (a, b) => distance(x[a], y[a], x[b], y[b]);
  // 掌宽：食指指根到小指指根的距离。手离镜头远近会变，所以其余的距离都除以它。
  const palm = d(5, 17) || 1e-6;

  // 每根手指的伸展程度：指尖到手腕的距离 ÷ 指关节（从指尖数第二节的关节）到手腕的距离。
  const fingers = [[8, 6], [12, 10], [16, 14], [20, 18]].map(([tip, joint]) => d(tip, 0) / (d(joint, 0) || 1e-6));
  const straight = fingers.map((value) => value >= STRAIGHT);
  const bent = fingers.map((value) => value < BENT);
  // 四根手指都伸直了。关键点一帧一帧地有些抖动，伸直的手指偶尔有一帧会略低于门槛，
  // 所以允许其中一根略低一点，但不能低到 1.0 以下。
  const openHand = straight.filter(Boolean).length >= 3 && fingers.every((value) => value >= 1.0);
  let edge = null;
  for (const id of [0, 1]) {
    if (y[id] > 1 - EDGE) edge = 'bottom';
    else if (y[id] < EDGE) edge = 'top';
    else if (points[id][0] < EDGE) edge = 'left';
    else if (points[id][0] > 1 - EDGE) edge = 'right';
  }

  return {
    // 掌宽占画面宽度的比例，用来提示手离镜头太远或太近。
    palm: palm / aspect,
    fingers,
    straight,
    bent,
    allStraight: openHand,
    allBent: bent.every(Boolean),
    // 没有一根手指伸直，平均又弯了一半以上。手离镜头比较远时，关键点没那么准，握拳的四根手指常常落在
    // 1.0 附近（既不算伸直也不算弯着），只看 allBent 会把它漏掉，所以另有这一条。
    curled: fingers.every((value) => value < STRAIGHT) && fingers.reduce((sum, value) => sum + value, 0) <= 1.06 * 4,
    // 拇指和食指的指尖相距几个掌宽。
    gap: d(4, 8) / palm,
    // 这 21 个点的比例像不像一只真手。画面里的脸偶尔会被误认成手，这时拇指显得特别长、拇指根离手腕也特别远。
    plausible: !(d(0, 2) >= 1.45 * palm && d(1, 2) + d(2, 3) + d(3, 4) >= 1.75 * palm),
    usable: palm / aspect >= MIN_PALM,
    // 手腕和拇指根是不是贴着画面的边（'bottom'、'top'、'left'、'right'），不贴着时是 null。
    // 摄像头拍到的范围比想象的窄：坐在电脑前抬起手，手腕常常在画面下面，只看得到半只手。这时关键点挤在边上，认不准手势。
    edge,
  };
}

// 判断是哪一种手势，返回 GESTURES 里的一个名字。这里只看这一帧，抖动由判定那一层消除（见 controller.js）。
export function classify(hand) {
  if (!hand) return 'none';
  const [, middle, ring, pinky] = hand.fingers;
  // OK：拇指和食指圈成一个圈，另外三根手指伸直。
  const othersOut = [hand.straight[1], hand.straight[2], hand.straight[3]].filter(Boolean).length;
  if (hand.gap <= TOUCHING && othersOut >= 2 && Math.min(middle, ring, pinky) > 0.85) return 'ok';
  if (hand.allStraight) return 'open';
  // 握拳时拇指常常收在手指前面，拇指和食指的指尖也离得很近，所以要先判断 OK，再判断握拳。
  if (hand.allBent || hand.curled) return 'fist';
  return 'none';
}
