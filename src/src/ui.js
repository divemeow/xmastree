import { DOCK_THEMES, DRESSING, GARLANDS, GROUND_ITEMS, LIGHT_DENSITY, MODES, ORNAMENTS, PLAYLIST, PROPS, QUALITIES, SCENES, THEMES, THEME_ORDER, TOPPERS, WINDS } from './palette.js';
import { christmasCountdown } from './lib/countdown.js';
import { aboutMarkup } from './about.js';
import { INTRO } from './intro.js';
import { VERSION } from './version.js';

const LABELS = Object.fromEntries([...ORNAMENTS, ...GROUND_ITEMS]);
const TREE_ITEMS = ORNAMENTS.map(([type]) => type);
const NAME_OF = (list) => Object.fromEntries(list);
// 摆件的名字和挂饰不同名，图标有的可以沿用。
const ICONS = { snowflake: 'o-snowflake', present: 'o-gift', snowpal: 'o-snowman', sapling: 'o-tree', lantern: 'o-lantern' };
const iconOf = (id) => ICONS[id] || `o-${id}`;
const swatch = (colors) => `<span class="swatch" aria-hidden="true">${colors.slice(0, 3).map((color) => `<i style="--dot:${color}"></i>`).join('')}</span>`;
const isTreeItem = (id) => TREE_ITEMS.includes(id);

// 选择类按钮：同一个属性会出现在多个按钮上（比如操作栏、弹出的选单和面板里都有灯色），取值与状态相同的那个显示为选中。
const PICKERS = [
  { attr: 'data-item', key: 'ornament' },
  { attr: 'data-theme', key: 'theme' },
  { attr: 'data-light-mode', key: 'mode' },
  { attr: 'data-density', key: 'density' },
  { attr: 'data-garland', key: 'garland' },
  { attr: 'data-topper', key: 'topper' },
  { attr: 'data-dressing', key: 'dressing' },
  { attr: 'data-scene', key: 'scene' },
  { attr: 'data-wind', key: 'wind' },
  { attr: 'data-quality', key: 'quality' },
  { attr: 'data-motion', key: 'motionPaused', parse: (value) => value === 'true' },
  { attr: 'data-full', key: 'fullscreen', parse: (value) => value === 'true' },
  { attr: 'data-auto-rotate', key: 'autoRotate', parse: (value) => value === 'true' },
  { attr: 'data-sfx', key: 'sfx', parse: (value) => value === 'true' },
  { attr: 'data-ambience', key: 'ambience', parse: (value) => value === 'true' },
];
// 滑块：键名对应状态的键，值是显示在数值后面的单位。
const RANGES = { snow: '%', glow: '%', volume: '%', gifts: ' 件' };
const TABS = ['lights', 'dress', 'scene', 'sound', 'view'];
const PROP_NAMES = PROPS.map(([name]) => name);
// 窗口比较窄或比较矮时，操作栏只留当前选中的两项。矮的门槛要和 style.css 里的一致。
const MINI_QUERY = '(max-width: 719px), (max-height: 679px)';

// 设置变化时播报的结果。
const NEWS = {
  theme: (value) => `灯色换成了${THEMES[value].label}`,
  mode: (value) => `灯效换成了${NAME_OF(MODES)[value]}`,
  density: (value) => `灯泡换成${NAME_OF(LIGHT_DENSITY)[value]}`,
  garland: (value) => `彩带换成${NAME_OF(GARLANDS)[value]}`,
  topper: (value) => `树顶换成了${NAME_OF(TOPPERS)[value]}`,
  scene: (value) => `夜色换成了${NAME_OF(SCENES)[value]}`,
  wind: (value) => `风换成了${NAME_OF(WINDS)[value]}`,
  quality: (value) => `画质换成了${NAME_OF(QUALITIES)[value]}`,
  motionPaused: (value) => (value ? '画面暂停了' : '画面继续动起来了'),
  sfx: (value) => (value ? '挂饰音效打开了' : '挂饰音效关掉了'),
  ambience: (value) => (value ? '风声打开了' : '风声关掉了'),
  autoRotate: (value) => (value ? '开始自动旋转' : '不转了'),
  hideUi: (value) => (value ? '界面藏起来了，按 H 键或点右上角的按钮可以找回来' : '界面回来了'),
};
for (const [name, label] of PROPS) NEWS[name] = (value) => `${label}${value ? '摆出来了' : '收起来了'}`;
const AUTO_NAME = '随机播放';
const songName = (id) => (id === 'auto' ? AUTO_NAME : PLAYLIST.find((song) => song.id === id)?.name || '');

// 铺满窗口的设置面板（窄窗口里）和关于页面都是模态的：打开期间，背后的界面不再响应点击，也 Tab 不到。
// 不支持 inert 的浏览器会忽略它，那时关于页面靠卡片里的焦点循环兜底。cover 是最上面的那一层，null 表示没有。
function muteBackground(cover) {
  for (const node of document.body.children) {
    // 通知是给读屏播报用的，关于页面开着的时候也要留着它。
    if (node === cover || node.id === 'modal-about' || node.id === 'toast' || node instanceof HTMLScriptElement) continue;
    node.inert = Boolean(cover);
  }
}

// 关于页面不依赖三维画面，所以单独建出来：画不出三维画面时，提示卡片上也有它的入口（许可全文在里面）。
// 它是模态的：打开时焦点进入卡片，按 Esc 或点暗处关闭，关闭后焦点回到打开它的按钮。
let aboutPage = null;
export function getAbout() {
  if (aboutPage) return aboutPage;
  const element = document.getElementById('modal-about');
  const card = element.querySelector('.modal__card');
  const openers = [];
  let returnTo = null;
  let closer = null;
  document.getElementById('about-body').innerHTML = aboutMarkup();
  for (const node of document.querySelectorAll('[data-version]')) node.textContent = VERSION;

  function set(show, opener) {
    if (element.hidden === !show) return;
    element.hidden = !show;
    for (const button of openers) button.setAttribute('aria-expanded', String(show));
    if (show) {
      returnTo = opener || document.activeElement;
      muteBackground(element);
      card.querySelector('button').focus();
      return;
    }
    // 先把背后的界面放出来，再归还焦点。关于页面可能开在设置面板上面，所以关闭后请界面那边重新算一遍。
    muteBackground(null);
    closer?.();
    (returnTo?.isConnected ? returnTo : openers[0])?.focus({ preventScroll: true });
  }

  element.querySelector('.modal__backdrop').addEventListener('click', () => set(false));
  element.querySelector('#btn-close-about').addEventListener('click', () => set(false));
  // 鼠标点在卡片里的空白处（比如标题上）时，浏览器会把焦点扔到页面上。这时把焦点交给卡片本身，它就还留在卡片里。
  // 正文区域本身就是可聚焦的，点它不影响选中文字。
  card.tabIndex = -1;
  element.addEventListener('mousedown', (event) => {
    if (event.target.closest('.modal__body, button, a, input, select, textarea')) return;
    event.preventDefault();
    card.focus();
  });
  // Tab 在卡片内部循环：到头就绕回另一头；焦点落在卡片本身上时，往后按到第一个，往回按到最后一个。
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const focusable = card.querySelectorAll('button, [tabindex="0"]');
    const index = Array.prototype.indexOf.call(focusable, document.activeElement);
    if (index < 0) {
      event.preventDefault();
      (event.shiftKey ? focusable[focusable.length - 1] : focusable[0]).focus();
    } else if (event.shiftKey && index === 0) {
      event.preventDefault();
      focusable[focusable.length - 1].focus();
    } else if (!event.shiftKey && index === focusable.length - 1) {
      event.preventDefault();
      focusable[0].focus();
    }
  });
  document.addEventListener('keydown', (event) => {
    // Esc 由这里处理，并做上记号，界面那边看到记号就不会再去关它下面的设置面板。
    if (event.key !== 'Escape' || event.isComposing || element.hidden) return;
    event.preventDefault();
    set(false);
  });

  aboutPage = {
    element,
    card,
    open: set,
    addOpener(button) {
      if (!openers.includes(button)) openers.push(button);
      button.setAttribute('aria-expanded', 'false');
      button.addEventListener('click', () => set(true, button));
    },
    // 关闭之后要做的事，由界面部分接上（重新判断背后的界面要不要继续锁住）。
    set onClose(handler) {
      closer = handler;
    },
  };
  return aboutPage;
}

export function createUI({ state, actions }) {
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));
  const root = document.documentElement;
  const canvas = $('#scene');
  const toast = $('#toast');
  const hint = $('#hint');
  const rail = $('#rail');
  const actionsGroup = $('#rail-actions');
  const miniQuery = window.matchMedia ? window.matchMedia(MINI_QUERY) : { matches: false };
  const isMini = () => miniQuery.matches;
  const wishInput = $('#input-wish');
  const wishHint = $('#wish-hint');
  const resetButton = $('#btn-reset');
  const showInterface = $('#btn-show-ui');
  const playing = $('#btn-skip');
  const panels = {
    items: { element: $('#sheet-items'), opener: $('#btn-mini-item') },
    themes: { element: $('#sheet-themes'), opener: $('#btn-mini-theme') },
    more: { element: $('#panel-more'), opener: $('#btn-more') },
    wish: { element: $('#panel-wish'), opener: null },
    photo: { element: $('#panel-photo'), opener: null },
    gesture: { element: $('#panel-gesture'), opener: $('#btn-gesture') },
  };
  // 面板打开或收起时要通知的人。
  const panelWatchers = new Map();
  const about = getAbout();
  const tabButtons = Object.fromEntries(TABS.map((name) => [name, $(`#tab-${name}`)]));
  const panes = Object.fromEntries(TABS.map((name) => [name, $(`#pane-${name}`)]));
  const nameOf = (element) => Object.keys(panels).find((name) => panels[name].element === element);
  const buttonsFor = (picker) => $$(`[${picker.attr}]`);
  let activeTab = 'lights';
  let toastTimer = 0;
  let hintEntrance = null;
  let hintAgain = false;
  let quietReturn = null;
  let resetTimer = 0;
  let resetDeadline = 0;
  let wishText = '';
  let lastNudge = 0;

  // ---------- 生成操作栏和选单里的按钮 ----------
  const railButton = (id) =>
    `<button type="button" class="pick" data-item="${id}" aria-pressed="false" aria-label="${isTreeItem(id) ? '挂饰' : '摆件'}：${LABELS[id]}" title="${LABELS[id]}"><svg class="icon" aria-hidden="true"><use href="#${iconOf(id)}"/></svg></button>`;
  const tile = (id) =>
    `<button type="button" class="tile" data-item="${id}" aria-pressed="false"><svg class="icon" aria-hidden="true"><use href="#${iconOf(id)}"/></svg><span>${LABELS[id]}</span></button>`;
  const themeButton = (name, label, extra = '') =>
    `<button type="button" class="tile${extra}" data-theme="${name}" aria-pressed="false">${swatch(THEMES[name].colors)}${label ? `<span>${label}</span>` : ''}</button>`;
  $('#rail-hang').innerHTML = TREE_ITEMS.map(railButton).join('');
  $('#rail-place').innerHTML = GROUND_ITEMS.map(([id]) => railButton(id)).join('');
  // 这一组的可见小标题“灯色”写在页面结构里，按钮接在它后面。
  $('#rail-theme').insertAdjacentHTML('beforeend', DOCK_THEMES.map((name) => `<button type="button" class="pick pick--theme" data-theme="${name}" aria-pressed="false" aria-label="灯色：${THEMES[name].label}" title="灯色：${THEMES[name].label}">${swatch(THEMES[name].colors)}</button>`).join(''));
  $('#sheet-hang').innerHTML = TREE_ITEMS.map(tile).join('');
  $('#sheet-place').innerHTML = GROUND_ITEMS.map(([id]) => tile(id)).join('');
  $('#sheet-theme-list').innerHTML = THEME_ORDER.map((name) => themeButton(name, THEMES[name].label)).join('');
  $('#choice-themes').innerHTML = THEME_ORDER.map((name) => `<button type="button" class="choice" data-theme="${name}" aria-pressed="false">${swatch(THEMES[name].colors)}${THEMES[name].label}</button>`).join('');
  $('#segment-props').innerHTML = PROPS.map(([name, label]) => `<button type="button" class="segment__item" data-prop="${name}" aria-pressed="true">${label}</button>`).join('');
  $('#select-song').innerHTML = `<option value="auto">${AUTO_NAME}</option>${PLAYLIST.map((song) => `<option value="${song.id}">${song.name}</option>`).join('')}`;

  function announce(text) {
    toast.textContent = text;
    toast.classList.remove('is-hidden');
    document.body.classList.add('has-toast');
    clearTimeout(toastTimer);
    // 显示通知的时候提示是藏着的。提示如果正处在自己的入场动画里，先撤掉这次动画，等通知收起再重新出现。
    if (hintEntrance && hintEntrance.playState === 'running') {
      hintEntrance.cancel();
      hintEntrance = null;
      hintAgain = true;
    }
    toastTimer = setTimeout(() => {
      toast.classList.add('is-hidden');
      document.body.classList.remove('has-toast');
      if (!hintAgain) return;
      hintAgain = false;
      // 用户已经把提示收起来了，就不再放出来。
      if (!hint.classList.contains('is-hidden')) hintEntrance = rise(hint, 0, '0 0');
    }, 2800);
  }
  // 同一句提醒隔几秒才会再出现一次，免得连着点的时候一直弹。
  function nudge(text) {
    if (performance.now() - lastNudge < 4000) return;
    lastNudge = performance.now();
    announce(text);
  }

  function syncPicker(picker) {
    const value = state.get(picker.key);
    for (const button of buttonsFor(picker)) {
      const same = (picker.parse ? picker.parse(button.getAttribute(picker.attr)) : button.getAttribute(picker.attr)) === value;
      button.setAttribute('aria-pressed', String(same));
    }
  }

  // 窄窗口里，操作栏上显示的是当前选中的那一件和它的名字。
  function syncMini() {
    const item = state.get('ornament');
    $('#mini-item-icon').setAttribute('href', `#${iconOf(item)}`);
    $('#btn-mini-item').setAttribute('aria-label', `选择要添加的东西，现在是${LABELS[item]}`);
    $('#btn-mini-item').title = LABELS[item];
    $('#btn-mini-theme').title = `灯色，现在是${THEMES[state.get('theme')].label}`;
    $('#mini-theme-swatch').innerHTML = THEMES[state.get('theme')].colors.slice(0, 3).map((color) => `<i style="--dot:${color}"></i>`).join('');
  }

  // 树下的摆件各是一个开关按钮，按状态显示按下与否。
  function syncProp(name) {
    for (const button of $$(`[data-prop="${name}"]`)) button.setAttribute('aria-pressed', String(state.get(name)));
  }

  function syncSlider(key) {
    const text = `${state.get(key)}${RANGES[key]}`;
    $(`#range-${key}`).value = String(state.get(key));
    // 读屏软件念滑块的值时带上单位，比如“6 件”，而不是只念一个“6”。
    $(`#range-${key}`).setAttribute('aria-valuetext', text);
    $(`#value-${key}`).textContent = text;
  }

  // 设置面板分五个标签页，同一时间只显示一个。
  function showTab(name, focus = false) {
    activeTab = TABS.includes(name) ? name : 'lights';
    for (const tab of TABS) {
      const selected = tab === activeTab;
      tabButtons[tab].setAttribute('aria-selected', String(selected));
      tabButtons[tab].tabIndex = selected ? 0 : -1;
      panes[tab].hidden = !selected;
    }
    if (focus) tabButtons[activeTab].focus();
  }

  // 操作栏左边缘离窗口右边有多远，写在根元素上，面板、标题和提示都靠它让开操作栏。
  function measureRail() {
    if (document.body.classList.contains('is-quiet') || document.documentElement.classList.contains('no-webgl')) return;
    root.style.setProperty('--rail-edge', `${Math.round(window.innerWidth - rail.getBoundingClientRect().left)}px`);
  }

  // 面板从打开它的那个按钮旁边展开：竖向以按钮为中心，超出窗口时往里收。
  function placeSheet(element, opener) {
    if (!opener) return;
    // 窄窗口里，设置面板是整页的，心愿卡片靠上放，位置由样式决定。
    if (isMini() && element.id !== 'sheet-items' && element.id !== 'sheet-themes') {
      element.style.top = '';
      return;
    }
    const box = opener.getBoundingClientRect();
    const margin = 12;
    let top = box.top + box.height / 2 - element.offsetHeight / 2;
    top = Math.min(Math.max(margin, top), window.innerHeight - element.offsetHeight - margin);
    element.style.top = `${Math.round(Math.max(margin, top))}px`;
  }

  // 窄窗口里的设置面板铺满整个窗口，是模态的；宽窗口里它是浮在画面旁边的普通面板。
  function syncBackground() {
    const modal = isMini() && !panels.more.element.hidden;
    if (modal) panels.more.element.setAttribute('aria-modal', 'true');
    else panels.more.element.removeAttribute('aria-modal');
    // 关于页面开在上面时由它锁着背后的界面，这里不去动。
    if (about.element.hidden) muteBackground(modal ? panels.more.element : null);
  }

  function setPanel(name, show, opener) {
    const panel = panels[name];
    const wasFocused = panel.element.contains(document.activeElement);
    if (show) {
      // 同一时间只展开一个面板。
      for (const other of Object.keys(panels)) if (other !== name) setPanel(other, false);
      panel.opener = opener || panel.opener;
    }
    if (panel.element.hidden === !show) return;
    panel.element.hidden = !show;
    for (const watcher of panelWatchers.get(name) || []) watcher();
    panel.opener?.setAttribute('aria-expanded', String(show));
    // 先解除（或加上）对背后界面的锁定，下面归还焦点时才落得到按钮上。
    if (name === 'more') syncBackground();
    if (show) {
      // 先以透明状态加入文档，量好位置，下一帧再去掉位移，让过渡动画生效。
      panel.element.classList.add('is-enter');
      placeSheet(panel.element, panel.opener);
      requestAnimationFrame(() => panel.element.classList.remove('is-enter'));
      // 焦点跟着面板走：用键盘的人不必先按好几次 Tab 才进得去。
      panel.element.querySelector('button, input, select')?.focus({ preventScroll: true });
      if (name === 'more') tabButtons[activeTab].focus({ preventScroll: true });
    } else if (wasFocused) {
      (opener || panel.opener)?.focus({ preventScroll: true });
    }
  }
  const closePanels = () => {
    for (const name of Object.keys(panels)) setPanel(name, false);
  };

  function commitWish() {
    const text = wishInput.value.trim();
    if (!text) {
      wishInput.setAttribute('aria-invalid', 'true');
      wishHint.textContent = '先写一句心愿，再挂上去。';
      wishInput.focus();
      return;
    }
    wishInput.removeAttribute('aria-invalid');
    wishHint.textContent = '写好后点树身，心愿卡就会挂在那里。';
    wishText = text;
    setPanel('wish', false);
    // 写好之后把焦点交给画面，用键盘的人直接按回车就能把心愿挂上去。
    canvas.focus({ preventScroll: true });
    announce(`心愿“${text}”写好了，点一下树身挂上去`);
  }

  function disarmReset() {
    clearTimeout(resetTimer);
    resetDeadline = 0;
    resetButton.removeAttribute('data-armed');
    resetButton.textContent = '恢复默认';
  }

  // ---------- 关于页面 ----------
  about.addOpener($('#btn-about'));
  about.onClose = syncBackground;

  // ---------- 设置面板的标签页 ----------
  $('.tabs').addEventListener('click', (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) showTab(tab.id.slice(4));
  });
  // 左右方向键在标签之间移动并直接切换，两端循环。
  $('.tabs').addEventListener('keydown', (event) => {
    const index = TABS.indexOf(activeTab);
    const target = { ArrowRight: (index + 1) % TABS.length, ArrowLeft: (index - 1 + TABS.length) % TABS.length, Home: 0, End: TABS.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    showTab(TABS[target], true);
  });

  // ---------- 控件事件 ----------
  for (const picker of PICKERS) {
    for (const button of buttonsFor(picker)) {
      button.addEventListener('click', () => {
        const raw = button.getAttribute(picker.attr);
        const changed = state.set(picker.key, picker.parse ? picker.parse(raw) : raw);
        // “心愿卡”已经选中时再点它，直接开关心愿卡片，这样才能写第二个心愿。
        // 选单收起时焦点会还给它的按钮，而那个按钮已经被卡片挡住，所以把焦点请回输入框。
        if (!changed && picker.key === 'ornament' && raw === 'wish') {
          setPanel('wish', panels.wish.element.hidden, button);
          if (!panels.wish.element.hidden) wishInput.focus({ preventScroll: true });
        } else if (!changed && picker.key === 'ornament' && raw === 'photo') setPanel('photo', panels.photo.element.hidden, button);
        // 在弹出的选单里挑好了就收起选单，接着去点画面（选的是心愿卡或照片时留着它们的卡片）。
        if (changed && button.closest('.sheet--menu') && !(picker.key === 'ornament' && (raw === 'wish' || raw === 'photo'))) closePanels();
      });
    }
  }
  // 树下的摆件：点一下，开着的收起，收着的摆出来。
  for (const button of $$('[data-prop]')) {
    button.addEventListener('click', () => {
      const name = button.getAttribute('data-prop');
      state.set(name, !state.get(name));
    });
  }
  for (const input of $$('.sheet [data-range]')) {
    input.addEventListener('input', (event) => state.set(event.target.getAttribute('data-range'), Number(event.target.value)));
  }
  $('#select-song').addEventListener('change', (event) => state.set('song', event.target.value));
  $('#btn-music').addEventListener('click', () => actions.toggleMusic());
  playing.addEventListener('click', () => actions.nextSong());
  $('#btn-save').addEventListener('click', () => actions.save());
  $('#btn-undo').addEventListener('click', () => actions.undo());
  $('#btn-hide-ui').addEventListener('click', () => state.set('hideUi', true));
  showInterface.addEventListener('click', () => state.set('hideUi', false));

  // 恢复默认会取下所有自己挂上和摆上的东西，所以要点两次：第一次只是提醒。
  resetButton.addEventListener('click', () => {
    if (performance.now() < resetDeadline) {
      disarmReset();
      actions.reset();
      return;
    }
    resetDeadline = performance.now() + 4000;
    resetButton.setAttribute('data-armed', 'true');
    resetButton.textContent = '再点一次，确认恢复';
    announce('再点一次，树上和雪地上的东西都会恢复成默认的样子');
    resetTimer = setTimeout(disarmReset, 4000);
  });

  $('#btn-more').addEventListener('click', () => setPanel('more', panels.more.element.hidden));
  $('#btn-close-more').addEventListener('click', () => setPanel('more', false));
  $('#btn-close-photo').addEventListener('click', () => setPanel('photo', false));
  $('#btn-close-gesture').addEventListener('click', () => setPanel('gesture', false));
  $('#btn-gesture').addEventListener('click', () => setPanel('gesture', panels.gesture.element.hidden));
  $('#btn-present').addEventListener('click', () => actions.present());
  $('#btn-mini-item').addEventListener('click', () => setPanel('items', panels.items.element.hidden));
  $('#btn-mini-theme').addEventListener('click', () => setPanel('themes', panels.themes.element.hidden));
  $('#btn-wish').addEventListener('click', commitWish);
  wishInput.addEventListener('keydown', (event) => {
    // 用输入法打字时，回车是用来确认候选词的，不能当作提交。
    if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) commitWish();
  });
  wishInput.addEventListener('input', () => wishInput.removeAttribute('aria-invalid'));

  document.addEventListener('keydown', (event) => {
    // 用输入法打字时，Esc 是用来取消候选词的，不拿来关面板。
    // 关于页面自己处理 Esc，并留下记号；看到记号就只关关于页面，不动它下面的面板。
    if (event.key === 'Escape') {
      hideBlessing();
      if (!lightbox.hidden) {
        closePhoto();
        return;
      }
      // 展示中按 Esc 退出展示。全屏的展示由浏览器自己用 Esc 退出全屏、再带动退出展示；
      // 窗口模式的展示以前没有自己的退出通道，这里补上（说明里一直写着"按 Esc 或 H 键退出"）。
      if (document.body.classList.contains('is-quiet')) {
        state.set('hideUi', false);
        return;
      }
      if (!event.defaultPrevented && !event.isComposing) closePanels();
      return;
    }
    // 按 H 键隐藏或显示界面；正在输入文字时，或者关于页面打开时不响应（否则关于页面会留在一片被隐藏的界面上面）。
    if (!event.repeat && (event.key === 'h' || event.key === 'H') && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLSelectElement) && about.element.hidden) state.set('hideUi', !state.get('hideUi'));
  });
  // 点到面板外面就收起面板。关于页面打开时，点到的暗处由关于页面自己处理。
  document.addEventListener('pointerdown', (event) => {
    if (!about.element.hidden) return;
    for (const { element, opener } of Object.values(panels)) {
      if (element.hidden || element.contains(event.target) || opener?.contains(event.target)) continue;
      setPanel(nameOf(element), false);
    }
  });
  // 面板可以向下拖动收起。
  let touchStart = 0;
  for (const { element } of Object.values(panels)) {
    element.addEventListener('touchstart', (event) => {
      touchStart = event.touches[0].clientY;
    }, { passive: true });
    element.addEventListener('touchmove', (event) => {
      if (touchStart && event.touches[0].clientY - touchStart > 64 && element.scrollTop <= 0) setPanel(nameOf(element), false);
    }, { passive: true });
  }

  // ---------- 状态变化 → 同步界面并播报 ----------
  state.subscribe((key, value) => {
    const picker = PICKERS.find((item) => item.key === key);
    if (picker) syncPicker(picker);
    if (PROP_NAMES.includes(key)) syncProp(key);
    if (key in RANGES) syncSlider(key);
    if (key === 'ornament') {
      syncMini();
      if (value === 'photo') {
        setPanel('more', false);
        setPanel('wish', false);
        setPanel('photo', true, isMini() ? $('#btn-mini-item') : $('.rail__full [data-item="photo"]'));
        announce('新加进来的照片会自动挂到树上。也可以选一张，再点树身，把它再挂一处');
      } else if (value === 'wish') {
        setPanel('more', false);
        setPanel('wish', true, isMini() ? $('#btn-mini-item') : $('.rail__full [data-item="wish"]'));
        wishInput.focus();
        announce('写一句心愿，再挂到树上');
      } else {
        setPanel('wish', false);
        setPanel('photo', false);
        announce(value === 'lantern' ? '选好了许愿灯，点一下画面放一盏' : `选好了${LABELS[value]}，点一下${isTreeItem(value) ? '树身挂上去' : '雪地摆上去'}`);
      }
    } else if (key === 'theme') {
      syncMini();
      if (!isMini()) announce(NEWS.theme(value));
    } else if (key === 'music') {
      $('#btn-music').setAttribute('aria-pressed', String(value));
    } else if (key === 'song') {
      $('#select-song').value = value;
      announce(value === 'auto' ? `接下来${AUTO_NAME}，不会连着放同一首` : `换成单曲循环：${songName(value)}`);
    } else if (key === 'autoRotate') {
      $('#btn-rotate').setAttribute('aria-pressed', String(value));
      // 动效暂停着、或系统要求减少动态效果时，树不会转。两处控件照常记下“开”，但播报里要说清楚现在不转。
      const still = value && state.get('motionPaused') ? '自动旋转打开了，动效继续播放后才会转' : value && root.dataset.motionLevel === 'reduced' ? '自动旋转打开了；系统关着动画效果，所以暂时不转' : NEWS.autoRotate(value);
      announce(still);
    } else if (key === 'hideUi') {
      const focused = document.activeElement;
      document.body.classList.toggle('is-quiet', value);
      showInterface.hidden = !value;
      if (value) {
        closePanels();
        // 展示是"只留画面"：照片大图和祝福语也一并收起，不然它们会浮在收起了的界面上面。
        closePhoto();
        hideBlessing();
      }
      // 焦点正落在被收起的界面上时，把它交给“显示界面”按钮，免得掉到页面空白处；界面回来时再还给它。
      // 从面板里隐藏的，面板已经收起，回到打开面板的那个按钮上。
      if (value) {
        const area = focused instanceof Element ? focused.closest('.rail, .sheet, .masthead') : null;
        quietReturn = area ? (area.classList.contains('sheet') ? $('#btn-more') : focused) : null;
        if (quietReturn) showInterface.focus({ preventScroll: true });
      } else if (focused === showInterface) {
        (quietReturn?.isConnected ? quietReturn : $('#btn-more')).focus({ preventScroll: true });
      }
      announce(NEWS.hideUi(value));
      requestAnimationFrame(measureRail);
    } else if (key === 'dressing') {
      announce(`装饰换成了“${NAME_OF(DRESSING)[value]}”，树上和地上的都换了一套`);
    } else if (NEWS[key]) {
      announce(NEWS[key](value));
    }
    state.persist();
  });

  // ---------- 初始状态同步到界面 ----------
  for (const picker of PICKERS) syncPicker(picker);
  for (const name of PROP_NAMES) syncProp(name);
  for (const key of Object.keys(RANGES)) syncSlider(key);
  $('#select-song').value = state.get('song');
  $('#btn-music').setAttribute('aria-pressed', String(state.get('music')));
  syncMini();
  $('#countdown').textContent = christmasCountdown();
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) hint.textContent = '拖动转一转 · 双指缩放 · 点树身挂装饰';
  if (miniQuery.addEventListener) miniQuery.addEventListener('change', syncMode);

  // 操作那一组在宽窗口里属于右列，在窄窗口里接到下面去。
  function syncMode() {
    measureRail();
    const detached = isMini();
    actionsGroup.classList.toggle('is-detached', detached);
    (detached ? $('.rail__mini') : $('#rail-theme').parentElement).appendChild(actionsGroup);
    for (const { element, opener } of Object.values(panels)) if (!element.hidden) placeSheet(element, opener);
    // 窗口跨过宽窄分界时，设置面板在“普通面板”和“铺满窗口的模态面板”之间切换。
    syncBackground();
  }
  syncMode();
  new ResizeObserver(measureRail).observe(rail);
  window.addEventListener('resize', syncMode);
  // 面板里的内容变高或变矮时（切换标签页、展开“怎么玩”）重新安排它的位置，底部的按钮才不会被挤出窗口。
  for (const { element } of Object.values(panels)) new ResizeObserver(() => placeSheet(element, panels[nameOf(element)].opener)).observe(element);

  // ---------- 场景切换、彩蛋进度、祝福语、照片大图 ----------
  // 两个场景各自的标题和操作提示。
  const TITLES = { tree: ['圣诞快乐', 'Merry Christmas'], house: ['圣诞小屋', 'Christmas Cabin'] };
  const treeHint = hint.textContent;
  const houseHint = '屋子里有很多能点的东西 · 拖动可以转一转视角';
  for (const button of $$('[data-place]')) {
    button.addEventListener('click', () => actions.go(button.getAttribute('data-place')));
  }
  $('#btn-hunt-hint').addEventListener('click', () => actions.hint?.());
  // “重新找”要点两次才生效，跟设置面板里的“恢复默认”一个做法，免得手滑把进度清掉。
  const huntResetButton = $('#btn-hunt-reset');
  let huntResetTimer = 0;
  let huntResetDeadline = 0;
  function disarmHuntReset() {
    clearTimeout(huntResetTimer);
    huntResetDeadline = 0;
    huntResetButton.removeAttribute('data-armed');
    huntResetButton.textContent = '重新找';
  }
  huntResetButton.addEventListener('click', () => {
    if (performance.now() < huntResetDeadline) {
      disarmHuntReset();
      actions.resetHunt?.();
      return;
    }
    huntResetDeadline = performance.now() + 4000;
    huntResetButton.setAttribute('data-armed', 'true');
    huntResetButton.textContent = '再点一次，确认重来';
    announce('再点一次，已经找到的彩蛋会全部清零');
    huntResetTimer = setTimeout(disarmHuntReset, 4000);
  });

  const blessing = $('#blessing');
  let blessingTimer = 0;
  // 一句话浮现几秒后淡出。text 为空时只把正在显示的收起来。
  function bless(text) {
    clearTimeout(blessingTimer);
    blessing.classList.remove('is-leaving');
    if (!text) {
      blessing.hidden = true;
      return;
    }
    $('#blessing-text').textContent = text;
    blessing.hidden = false;
    blessingTimer = setTimeout(() => {
      blessing.classList.add('is-leaving');
      blessingTimer = setTimeout(() => {
        blessing.hidden = true;
        blessing.classList.remove('is-leaving');
      }, 360);
    }, 5200);
  }
  function hideBlessing() {
    if (blessing.hidden) return;
    clearTimeout(blessingTimer);
    blessing.hidden = true;
    blessing.classList.remove('is-leaving');
  }

  // 看照片的大图。它是模态的：打开时背后的界面锁住，按 Esc、点暗处或点关闭都可以收起。
  const lightbox = $('#lightbox');
  let lightboxReturn = null;
  let lightboxPhoto = '';
  let photoRemover = null;
  function openPhoto(id, source, alt) {
    lightboxReturn = document.activeElement;
    lightboxPhoto = id;
    $('#lightbox-img').src = source;
    $('#lightbox-img').alt = alt || '放大的照片';
    lightbox.hidden = false;
    muteBackground(lightbox);
    $('#btn-close-lightbox').focus({ preventScroll: true });
  }
  function closePhoto() {
    if (lightbox.hidden) return;
    lightbox.hidden = true;
    // 背后的界面要不要继续锁着，请界面那边重新判断一遍。
    if (about.element.hidden) muteBackground(isMini() && !panels.more.element.hidden ? panels.more.element : null);
    (lightboxReturn?.isConnected ? lightboxReturn : canvas).focus({ preventScroll: true });
  }
  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox) closePhoto();
  });
  $('#btn-close-lightbox').addEventListener('click', closePhoto);
  $('#btn-photo-remove').addEventListener('click', () => {
    photoRemover?.(lightboxPhoto);
    closePhoto();
  });

  // ---------- 入场：标题和操作栏依次出现，提示在入场结束后出现 ----------
  // 用网页动画接口来做，为的是用户一有操作，就能把还没放完的部分迅速收尾，而不是硬跳到结尾。
  let entrance = [];
  // 一个元素从透明、略微偏移的位置浮现出来；blur 大于 0 时，一开始还带一点模糊，亮起来的同时渐渐变清楚。
  function rise(element, delay, shift, blur = 0) {
    const frames = blur > 0
      ? [{ opacity: 0, translate: shift, filter: `blur(${blur}px)` }, { opacity: 1, translate: '0 0', filter: 'blur(0px)' }]
      : [{ opacity: 0, translate: shift }, { opacity: 1, translate: '0 0' }];
    const animation = element.animate(frames, { duration: 640, delay: delay * 1000, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'both' });
    // 放完后撤掉动画，元素回到样式表里的样子；这样“收起提示”之类的规则不会被动画压住。
    animation.finished.then(() => animation.cancel()).catch(() => {});
    return animation;
  }
  // 操作提示在入场结束后出现。通知显示的时候提示是藏着的，所以此时有通知在显示的话，等通知收起再出现。
  function showHint() {
    if (document.body.classList.contains('has-toast')) hintAgain = true;
    else hintEntrance = rise(hint, 0.3, '0 0');
  }
  function playIntro() {
    if (typeof rail.animate !== 'function') {
      root.removeAttribute('data-intro');
      return;
    }
    entrance = [
      rise($('#countdown'), INTRO.title, '0 6px'),
      rise($('.masthead__title'), INTRO.title + 0.14, '0 12px', 10),
      rise($('.masthead__latin'), INTRO.title + 0.28, '0 8px', 6),
      // 操作栏平时靠位移居中，这里的入场位移用的是另一条属性，不会把它顶掉。
      rise(rail, INTRO.rail, '14px 0'),
    ];
    // 标题和操作栏的动画已经就位，可以从“藏起来”的状态里放出来；操作提示还要等到入场结束。
    root.setAttribute('data-intro', 'play');
  }

  return {
    announce,
    nudge,
    playIntro,
    // 用户已经开始操作：还没放完的入场动画在很短的时间里收尾。
    hurryIntro() {
      for (const animation of entrance) {
        const left = animation.effect.getComputedTiming().endTime - animation.currentTime;
        if (left > 0) animation.playbackRate = Math.max(1, left / 320);
      }
      if (hintEntrance && hintEntrance.playState === 'running') hintEntrance.playbackRate = 3;
    },
    endIntro() {
      for (const animation of entrance) animation.cancel();
      entrance = [];
      // 先给提示安排好入场动画，再撤掉“入场中”的标记，它才不会先闪一下。
      showHint();
      root.removeAttribute('data-intro');
    },
    // 收起所有面板。
    closePanels,
    // 打开或收起一个面板。不传 opener 时沿用上一次打开它的按钮。
    showPanel(name, show, opener) {
      setPanel(name, show, opener);
    },
    // 某个面板打开或收起时调用 handler。
    onPanel(name, handler) {
      if (!panelWatchers.has(name)) panelWatchers.set(name, new Set());
      panelWatchers.get(name).add(handler);
    },
    // 切换场景以后更新界面：标题、提示和左下角按钮。
    setPlace(place) {
      document.body.dataset.place = place;
      const [title, latin] = TITLES[place] || TITLES.tree;
      $('.masthead__title').textContent = title;
      $('.masthead__latin').textContent = latin;
      hint.textContent = place === 'house' ? houseHint : treeHint;
      for (const button of $$('[data-place]')) button.setAttribute('aria-pressed', String(button.getAttribute('data-place') === place));
      $('#hunt').hidden = place !== 'house';
      // 设置面板如果正停在屋里用不到的那几页上，换到“声音”。
      if (place === 'house' && ['lights', 'dress', 'scene'].includes(activeTab)) showTab('sound');
    },
    // 小屋里找到了多少彩蛋。一件都还没找到时，“重新找”没有用武之地，先藏起来。
    setHunt(found, total) {
      $('#hunt-count').textContent = `彩蛋 ${found} / ${total}`;
      $('#btn-hunt-reset').hidden = found === 0;
    },
    bless,
    hideBlessing,
    openPhoto,
    // 点大图里的“从树上取下”时要做的事。
    set onPhotoRemoved(handler) {
      photoRemover = handler;
    },
    needWish() {
      setPanel('wish', true, isMini() ? $('#btn-mini-item') : $('.rail__full [data-item="wish"]'));
      wishInput.focus();
      announce('先写一句心愿，再挂上去');
    },
    dismissHint() {
      // 提示还在入场动画里时也要能收起它。
      hintAgain = false;
      hintEntrance?.cancel();
      hint.classList.add('is-hidden');
    },
    // 音乐开始或停止时更新曲名；没在放的时候收起来。
    setPlaying(id) {
      playing.hidden = !id;
      if (!id) return;
      $('#playing-name').textContent = songName(id);
      playing.setAttribute('aria-label', `换一首，正在播放：${songName(id)}`);
    },
    get wishText() {
      return wishText;
    },
  };
}
