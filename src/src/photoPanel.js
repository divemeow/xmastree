// 照片面板：选照片、看已经选了哪些、把它们挂到树上或取下来。也管把图片拖到画面上和粘贴图片。
//
// 挂到树上的动作本身不在这里做：这里只说明“把这几张挂上去”“把这张取下来”，由主程序去执行（见 main.js）。
import { isImage, MAX_PHOTOS } from './photos.js';
import { ORNAMENTS } from './palette.js';

const LABELS = Object.fromEntries(ORNAMENTS);
const REASONS = {
  image: '这个文件读不出图片，换一张试试',
  full: `照片最多放 ${MAX_PHOTOS} 张，先取下几张吧`,
  storage: '浏览器存不下这么多照片，先取下几张吧',
};

// 从拖进来的东西里找出图片文件。拖进来的是一个文件夹时，把里面（包括子文件夹）的图片都找出来。
async function filesOf(dataTransfer) {
  const items = Array.from(dataTransfer.items || []);
  const entries = items.filter((item) => item.webkitGetAsEntry && item.webkitGetAsEntry()).map((item) => item.webkitGetAsEntry());
  if (!entries.length) return Array.from(dataTransfer.files || []).filter(isImage);
  const out = [];
  const read = (entry) =>
    new Promise((resolve) => {
      if (entry.isFile) {
        entry.file((file) => {
          if (isImage(file)) out.push(file);
          resolve();
        }, resolve);
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        const batch = () =>
          reader.readEntries(async (list) => {
            if (!list.length) return resolve();
            await Promise.all(list.map(read));
            batch();
          }, resolve);
        batch();
      } else resolve();
    });
  await Promise.all(entries.map(read));
  return out;
}

export function createPhotoPanel({ photos, state, ui, hooks }) {
  const input = document.getElementById('file-photo');
  const drop = document.getElementById('photo-drop');
  const list = document.getElementById('photo-thumbs');
  const hangAll = document.getElementById('btn-photo-hang-all');
  const clear = document.getElementById('btn-photo-clear');
  const veil = document.getElementById('drop-veil');
  // 当前选中的照片。没有选过时，是最近加进来的那一张。
  let current = '';

  function hungIds() {
    return hooks.hungIds();
  }

  function render() {
    const hung = hungIds();
    const all = photos.list();
    list.innerHTML = all
      .map(
        ({ id, width, height }) =>
          `<div class="thumb${id === current ? ' is-current' : ''}" data-photo="${id}" style="background-image:url(${photos.dataOf(id)})"${hung.has(id) ? ' data-hung="true"' : ''}>` +
          `<button type="button" class="thumb__pick" aria-pressed="${id === current}" aria-label="选中这张照片：${width}×${height}"></button>` +
          `<button type="button" class="thumb__remove" data-remove="${id}" aria-label="取下并删除这张照片"><svg class="icon" aria-hidden="true"><use href="#i-trash"/></svg></button>` +
          '</div>',
      )
      .join('');
    const loose = all.filter(({ id }) => !hung.has(id)).length;
    hangAll.hidden = loose === 0;
    hangAll.textContent = loose === 1 ? '有一张没挂在树上，挂上去' : `有 ${loose} 张没挂在树上，都挂上去`;
    clear.hidden = hung.size === 0;
    clear.textContent = hung.size === 1 ? '把树上的照片取下来' : `把树上的 ${hung.size} 张照片取下来`;
    document.getElementById('photo-drop-text').textContent = all.length ? '还想加照片？点这里，或者把图片拖到画面上' : '点这里选照片，或者把图片拖到画面上';
  }

  // 加进几张照片，并把它们挂到树上。加不进去的那几张说明原因。
  async function addFiles(files) {
    const images = Array.from(files).filter(isImage);
    const added = [];
    let reason = '';
    for (const file of images.slice(0, MAX_PHOTOS)) {
      try {
        added.push(await photos.add(file));
      } catch (error) {
        reason = REASONS[error.message] || REASONS.image;
        if (error.message !== 'image') break;
      }
    }
    if (!added.length) {
      // 拖进来的一个都不是图片时也说一声：不然提示了“松手，把照片挂到树上”，之后却什么都没有发生。
      if (reason) ui.announce(reason);
      else if (!images.length) ui.announce('拖进来的不是图片，要用图片才行');
      return;
    }
    current = added[added.length - 1];
    const placed = added.filter((id) => hooks.hang(id)).length;
    render();
    state.set('ornament', 'photo');
    if (reason) ui.announce(reason);
    else if (placed) ui.announce(placed === 1 ? '照片挂上去了' : `${placed} 张照片都挂上去了`);
    else ui.announce('照片加进来了。树已经挂满，先取下几件别的再挂');
  }

  list.addEventListener('click', (event) => {
    const remove = event.target.closest('[data-remove]');
    if (remove) {
      const id = remove.getAttribute('data-remove');
      hooks.takeDown(id);
      photos.remove(id);
      if (current === id) current = photos.list().at(-1)?.id || '';
      render();
      ui.announce('这张照片取下来了');
      return;
    }
    const button = event.target.closest('.thumb__pick');
    if (!button) return;
    current = button.parentElement.getAttribute('data-photo');
    render();
    state.set('ornament', 'photo');
    // 从面板里挑好了就去点画面。面板留着，想换一张时不用再打开。
    document.getElementById('scene').focus({ preventScroll: true });
    ui.announce(`选好了这张照片，点一下树身，把${LABELS.photo}挂上去`);
  });
  hangAll.addEventListener('click', () => {
    const hung = hungIds();
    const placed = photos.list().filter(({ id }) => !hung.has(id) && hooks.hang(id)).length;
    render();
    ui.announce(placed ? `${placed} 张照片挂上去了` : '树已经挂满，先取下几件别的再挂');
  });
  clear.addEventListener('click', () => {
    const count = hooks.takeDownAll();
    render();
    ui.announce(count ? `取下了 ${count} 张照片，照片面板里还留着` : '树上没有照片');
  });
  input.addEventListener('change', () => {
    addFiles(input.files);
    input.value = '';
  });

  // 拖着文件经过画面时给出提示。松手时 preventDefault，浏览器才不会自己打开这个文件。
  let dragging = 0;
  window.addEventListener('dragenter', (event) => {
    if (!event.dataTransfer || !Array.from(event.dataTransfer.types || []).includes('Files')) return;
    dragging++;
    veil.hidden = false;
  });
  window.addEventListener('dragleave', () => {
    dragging = Math.max(0, dragging - 1);
    if (!dragging) veil.hidden = true;
  });
  window.addEventListener('dragover', (event) => {
    if (Array.from(event.dataTransfer?.types || []).includes('Files')) event.preventDefault();
  });
  window.addEventListener('drop', async (event) => {
    if (!event.dataTransfer || !Array.from(event.dataTransfer.types || []).includes('Files')) return;
    event.preventDefault();
    dragging = 0;
    veil.hidden = true;
    await addFiles(await filesOf(event.dataTransfer));
  });

  // 粘贴剪贴板里的图片。正在输入框里打字时不处理。
  window.addEventListener('paste', (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    const files = Array.from(event.clipboardData?.files || []).filter(isImage);
    if (files.length) addFiles(files);
  });

  return {
    render,
    addFiles,
    // 当前选中的照片的编号，没有照片时是空字符串。
    get current() {
      return current;
    },
    set current(id) {
      current = id;
      render();
    },
  };
}
