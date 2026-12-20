// 读取宿主的两个外观设置：明暗（--zwork-preview-mode）和动效强度（--zwork-preview-motion），
// 并兼顾系统的“减少动态效果”。宿主随时可能改写这两个变量，所以定期复查。
// 结果写在根元素的 data-appearance 和 data-motion-level 两个属性上，供样式使用。
const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

function read() {
  const style = getComputedStyle(document.body);
  const modeValue = style.getPropertyValue('--zwork-preview-mode');
  const motionValue = style.getPropertyValue('--zwork-preview-motion').trim().toLowerCase();
  const mode = /light/i.test(modeValue) ? 'light' : 'dark';
  const reduced = Boolean(motionQuery && motionQuery.matches) || /reduc|^off$|^none$|^static|^minimal/.test(motionValue);
  return { mode, reduced };
}

export function watchAppearance(onChange, onTick) {
  const root = document.documentElement;
  const apply = (next) => {
    root.dataset.appearance = next.mode;
    root.dataset.motionLevel = next.reduced ? 'reduced' : 'full';
    // 手机浏览器地址栏的颜色跟着外观走。
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next.mode === 'light' ? '#eef2f9' : '#060b1c');
  };
  let last = read();
  apply(last);
  onChange(last);

  const check = () => {
    const next = read();
    if (next.mode === last.mode && next.reduced === last.reduced) return;
    last = next;
    apply(next);
    onChange(next);
  };
  if (motionQuery && motionQuery.addEventListener) motionQuery.addEventListener('change', check);

  // onTick 会被渲染循环和一个每秒一次的定时器调用；画面暂停时渲染循环不跑，靠定时器照样能发现变化。这里按时间节流，大约每秒复查一次。
  let checked = 0;
  onTick(() => {
    const now = performance.now();
    if (now - checked < 900) return;
    checked = now;
    check();
  });
}
