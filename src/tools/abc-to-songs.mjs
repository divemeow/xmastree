// 从 Music 文件夹里的 ABC 曲谱生成 src/songs.js（每首歌的旋律与和弦）。
// 用法：node tools/abc-to-songs.mjs
// 这个脚本只在开发时运行，不随成品发布。生成的文件顶部有说明，请不要手工修改它。
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const scores = path.resolve(process.env.XMAS_SCORES || path.join(here, '..', 'Music'));
const outFile = path.resolve(here, '..', 'src', 'songs.js');

// 每首歌取自哪个文件、第几首（X: 编号）、哪个声部，以及可选的取舍。
const SOURCES = {
  joy: { file: 'joy.abc', tune: 1 },
  noel: { file: 'noel.abc', tune: 1, keep: [[0, 8], [16, 24]] }, // 主歌与副歌各一遍，第二段主歌和第一段旋律相同，不重复
  deck: { file: 'deck.abc', tune: 1, pad: true }, // 谱子里每四小节有一小节少写了半拍休止，这里补上
  wish: { file: 'wish.abc', tune: 6, voice: 1 },
  silent: { file: 'silent.abc', tune: 1 },
  faithful: { file: 'faithful.abc', tune: 1, repeats: false },
  ilnest: { file: 'ilnest.abc', tune: 1 },
  angels: { file: 'angels.abc', tune: 1, voice: 1 },
  bleak: { file: 'bleak.abc', tune: 1 },
  child: { file: 'child.abc', tune: 2 }, // 取 Em 的版本
};

const SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
const MAJOR = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, F: -1, Bb: -2, Eb: -3, Ab: -4 };
const RELATIVE_MAJOR = { Em: 'G', Am: 'C', Dm: 'F', Bm: 'D', Gm: 'Bb', 'F#m': 'A', Cm: 'Eb', 'C#m': 'E' };

function keySignature(text) {
  const match = /^([A-G])([#b]?)(m|maj)?/.exec(text.trim());
  if (!match) return 0;
  let name = match[1] + match[2];
  if (match[3] === 'm') name = RELATIVE_MAJOR[name] || 'C';
  return MAJOR[name] ?? 0;
}

// 调号里升高或降低的音：没有写临时升降号时，这些音要跟着变。
function keyAlteration(letter, sharps) {
  if (sharps > 0 && SHARP_ORDER.slice(0, sharps).includes(letter)) return 1;
  if (sharps < 0 && FLAT_ORDER.slice(0, -sharps).includes(letter)) return -1;
  return 0;
}

function duration(text) {
  if (!text) return 1;
  const slashes = (text.match(/\//g) || []).length;
  if (!slashes) return Number(text);
  const [numerator, denominator] = text.split('/');
  return (numerator ? Number(numerator) : 1) / (denominator ? Number(denominator) : 2 ** slashes);
}

const NOTE = /([_^=]?)([A-Ga-g])([,']*)([\d/]*)(-?)/y;
const REST = /z([\d/]*)/y;

// 读一段音符文本（单个音，或者方括号里的双音），返回其中最高的那个音。
function readNote(text, state) {
  NOTE.lastIndex = 0;
  const notes = [];
  let match;
  while ((match = NOTE.exec(text))) {
    const [, accidental, letter, octave, length, tie] = match;
    const upper = letter === letter.toLowerCase();
    let midi = SEMITONE[letter.toUpperCase()] + (upper ? 72 : 60);
    midi += (octave.match(/'/g) || []).length * 12 - (octave.match(/,/g) || []).length * 12;
    const name = letter.toUpperCase();
    const alter = accidental === '^' ? 1 : accidental === '_' ? -1 : accidental === '=' ? 0 : state.barAccidentals[name] ?? keyAlteration(name, state.sharps);
    if (accidental) state.barAccidentals[name] = alter;
    notes.push({ midi: midi + alter, length: duration(length), tie: tie === '-' });
  }
  notes.sort((a, b) => b.midi - a.midi);
  return notes[0];
}

const isChord = (text) => /^[A-G][#b]?[a-zA-Z0-9/#()]*$/.test(text) && !/\./.test(text);

// 把一首曲子的正文读成一串事件：音符、休止、和弦标记和各种反复记号。
function parseTune(body, { unit, sharps, voice, barUnits, pad }) {
  const events = [];
  const state = { sharps, barAccidentals: {} };
  let currentVoice = 1;
  let tieNext = false;
  let broken = 0;
  let filled = 0;
  const note = (top) => {
    if (!top) return;
    top.length *= unit;
    filled += top.length;
    if (broken) {
      top.length *= broken;
      broken = 0;
    }
    const last = events[events.length - 1];
    if (tieNext && last && last.kind === 'note') last.length += top.length;
    else events.push({ kind: 'note', midi: top.midi, length: top.length });
    tieNext = top.tie;
  };
  const rest = (length) => {
    events.push({ kind: 'rest', length: duration(length) * unit });
    filled += duration(length) * unit;
  };
  const marker = (kind) => {
    // pad 为真时，不满一小节的地方（开头的弱起除外）补一段休止，让每小节的长度都一样。
    if (pad && events.some((event) => event.kind === 'note') && filled % barUnits > 1e-6) rest(String((barUnits - (filled % barUnits)) / unit));
    filled = 0;
    events.push({ kind });
    state.barAccidentals = {};
  };

  for (const raw of body) {
    const line = raw.replace(/%.*$/, '');
    const field = /^([A-Za-z]):\s*(.*)$/.exec(line);
    if (field) {
      if (field[1] === 'V') currentVoice = Number(field[2].split(/\s/)[0]) || currentVoice;
      continue;
    }
    if (!line.trim()) continue;
    let text = line;
    const inline = /^\[V:(\d+)\]/.exec(text);
    if (inline) {
      currentVoice = Number(inline[1]);
      text = text.slice(inline[0].length);
    }
    if (currentVoice !== voice) continue;

    let i = 0;
    while (i < text.length) {
      const c = text[i];
      if (c === ' ' || c === '\t' || c === '\\' || c === '&' || c === '(' || c === ')' || c === '~' || c === '.' || c === '*') {
        i++;
      } else if (c === '"') {
        const end = text.indexOf('"', i + 1);
        const label = text.slice(i + 1, end).replace(/^\(|\)$/g, '');
        if (isChord(label)) events.push({ kind: 'chord', name: label });
        i = end + 1;
      } else if (c === '{') {
        i = text.indexOf('}', i) + 1;
      } else if (c === '!' || c === '+') {
        i = text.indexOf(c, i + 1) + 1;
      } else if (c === '>') {
        if (events.length) events[events.length - 1].length *= 1.5;
        broken = 0.5;
        i++;
      } else if (c === '<') {
        if (events.length) events[events.length - 1].length *= 0.5;
        broken = 1.5;
        i++;
      } else if (c === '-') {
        tieNext = true;
        i++;
      } else if (c === 'H' && !/[A-Ga-g]/.test(text[i + 1] || '')) {
        i++;
      } else if (c === '[') {
        if (text[i + 1] === '|') {
          marker('bar');
          i += 2;
        } else if (text[i + 1] === '1' || text[i + 1] === '2') {
          marker(text[i + 1] === '1' ? 'end1' : 'end2');
          i += 2;
        } else {
          const end = text.indexOf(']', i);
          note(readNote(text.slice(i + 1, end), state));
          i = end + 1;
        }
      } else if (c === '|') {
        const next = text[i + 1];
        if (next === ':') {
          marker('repeat-start');
          i += 2;
        } else if (next === ']') {
          marker('section-end');
          i += 2;
        } else if (next === '|' && text[i + 2] === ':') {
          marker('repeat-start');
          i += 3;
        } else if (next === '1' || next === '2') {
          marker(next === '1' ? 'end1' : 'end2');
          i += 2;
        } else {
          marker('bar');
          i += next === '|' ? 2 : 1;
        }
      } else if (c === ':') {
        const next = text[i + 1];
        if (next === '|' || next === ':') {
          marker('repeat-end');
          i += next === ':' ? 4 : 2;
        } else i++;
      } else if (c === 'z') {
        REST.lastIndex = i;
        const match = REST.exec(text);
        rest(match[1]);
        i += match[0].length;
      } else if (/[xy]/.test(c)) {
        i++;
      } else if (/[A-Ga-g^_=]/.test(c)) {
        REST.lastIndex = i;
        const match = /^([_^=]*[A-Ga-g][,']*[\d/]*-?)/.exec(text.slice(i));
        if (match) {
          note(readNote(match[1], state));
          i += match[1].length;
        } else i++;
      } else i++;
    }
  }
  return events;
}

// 展开反复记号：|: … :| 播放两遍，第一遍走 [1 的结尾，第二遍跳到 [2。
// 没有写开始记号时，从这一段的开头（或者上一个 |] 之后）反复。
function expand(events, repeats) {
  if (!repeats) return events.filter((event) => !['repeat-start', 'repeat-end', 'end1', 'end2', 'section-end', 'bar'].includes(event.kind));
  const out = [];
  const stack = [];
  let i = 0;
  let pass = 0;
  let sectionStart = 0;
  let guard = 0;
  while (i < events.length && guard++ < 50000) {
    const event = events[i];
    if (event.kind === 'repeat-start') {
      stack.push(i);
      pass = 0;
      i++;
    } else if (event.kind === 'end1') {
      if (pass === 0) i++;
      else while (i < events.length && events[i].kind !== 'end2') i++;
    } else if (event.kind === 'end2' || event.kind === 'bar') {
      i++;
    } else if (event.kind === 'repeat-end') {
      if (pass === 0) {
        pass = 1;
        i = stack.length ? stack[stack.length - 1] + 1 : sectionStart;
      } else {
        pass = 0;
        stack.pop();
        i++;
      }
    } else if (event.kind === 'section-end') {
      stack.length = 0;
      pass = 0;
      i++;
      sectionStart = i;
    } else {
      out.push(event);
      i++;
    }
  }
  return out;
}

// 把事件流整理成旋律和和弦表。keep 是要保留的几段小节（按小节序号），不写就是全部。
function flatten(events, unitsPerBar, keep) {
  let cursor = 0;
  const notes = [];
  const chords = [];
  for (const event of events) {
    if (event.kind === 'chord') chords.push([cursor, event.name]);
    else {
      notes.push([event.kind === 'note' ? event.midi : 0, event.length, cursor]);
      cursor += event.length;
    }
  }
  // 开头的弱起不算在第一小节里。
  const pickup = (unitsPerBar - (cursor % unitsPerBar)) % unitsPerBar;
  const inKeep = (start) => !keep || keep.some(([from, to]) => start >= pickup + from * unitsPerBar && start < pickup + to * unitsPerBar);
  const picked = notes.filter(([, , start]) => inKeep(start));
  return {
    length: picked.reduce((sum, [, length]) => sum + Math.round(length * 4), 0) / 4,
    notes: picked.map(([midi, length]) => [midi, Math.round(length * 4) / 4]),
    chords: chords.filter(([start]) => inKeep(start)).map(([start, name]) => [Math.round((start - (keep ? pickup + keep[0][0] * unitsPerBar : 0)) * 4) / 4, name]),
    pickup,
  };
}

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const nameOf = (midi) => (midi ? `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}` : 'rest');

// 《铃儿响叮当》的副歌不在曲谱文件夹里，直接写在这里：旋律按八分音符计数，和弦每两拍换一次。
const JINGLE = {
  beats: 4,
  unit: 4,
  key: 'C',
  notes: [
    [64, 2], [64, 1], [64, 1], [64, 4], [64, 2], [67, 2], [60, 2], [62, 2], [64, 8],
    [65, 2], [65, 1], [65, 1], [65, 4], [65, 2], [64, 2], [64, 2], [64, 2], [64, 2], [62, 2], [62, 2], [64, 2], [62, 4], [67, 4],
    [64, 2], [64, 1], [64, 1], [64, 4], [64, 2], [67, 2], [60, 2], [62, 2], [64, 8],
    [67, 2], [67, 2], [65, 2], [62, 2], [60, 8], [0, 8],
  ],
  chords: ['C', 'C', 'C', 'F', 'C', 'G', 'G', 'C', 'C', 'C', 'G', 'C', 'C'].map((name, bar) => [bar * 8, name]),
  pickup: 0,
};
JINGLE.length = JINGLE.notes.reduce((sum, [, length]) => sum + length, 0);

async function main() {
  const files = new Map();
  const songs = {};
  for (const [id, source] of Object.entries(SOURCES)) {
    if (!files.has(source.file)) {
      const text = await readFile(path.join(scores, source.file), 'utf8');
      const tunes = [];
      let current = null;
      for (const line of text.split(/\r?\n/)) {
        if (/^X:\s*\d+/.test(line)) {
          current = { number: Number(line.slice(2)), lines: [] };
          tunes.push(current);
        } else if (current) current.lines.push(line);
      }
      files.set(source.file, tunes);
    }
    const tune = files.get(source.file).find((item) => item.number === source.tune);
    if (!tune) throw new Error(`${source.file} 里没有找到第 ${source.tune} 首`);
    const header = (letter) => tune.lines.map((line) => new RegExp(`^${letter}:\\s*(.*)$`).exec(line)).find(Boolean)?.[1];
    const meter = (header('M') || '4/4').replace(/[^\d/]/g, '').split('/');
    const unitLength = duration(header('L') || '1/8');
    const beats = Number(meter[0]) || 4;
    const beatUnit = Number(meter[1]) || 4;
    const unitsPerBar = (beats * 8) / beatUnit; // 每小节有几个八分音符
    // ABC 里一个单位等于几个八分音符：L:1/8 时是 1，L:1/4 时是 2。
    const unit = unitLength * 8;
    const events = expand(parseTune(tune.lines, { unit, sharps: keySignature(header('K') || 'C'), voice: source.voice || 1, barUnits: unitsPerBar / unit, pad: Boolean(source.pad) }), source.repeats !== false);
    const flat = flatten(events, unitsPerBar, source.keep);
    songs[id] = { beats, unit: beatUnit, key: (header('K') || 'C').trim(), notes: flat.notes, chords: flat.chords, pickup: flat.pickup, length: flat.length };

    const bars = (flat.length - flat.pickup) / unitsPerBar;
    console.log(`${id.padEnd(10)} ${source.file.padEnd(13)} ${String(beats).padStart(1)}/${beatUnit}  ${header('K')?.padEnd(5)}  共 ${flat.length} 个八分音符（${bars} 小节）  和弦 ${flat.chords.length} 个`);
    console.log(`           ${flat.notes.slice(0, 26).map(([midi, length]) => `${nameOf(midi)}${length}`).join(' ')}`);
    if (!Number.isInteger(bars)) console.log('           注意：总长度不是整小节');
  }
  songs.jingle = JINGLE;
  const body = JSON.stringify(songs);
  await writeFile(outFile, `// 这个文件由 tools/abc-to-songs.mjs 根据 Music 文件夹里的 ABC 曲谱自动生成，请不要手工修改。\n// 每首歌：beats 与 unit 是拍号，key 是调号，length 是一共多少个八分音符，notes 是旋律（[ midi 音高, 多少个八分音符 ]，音高为 0 表示休止），\n// chords 是和弦（[ 从开头数第几个八分音符, 和弦名 ]）。这些旋律都是一百多年前的老曲子，已经进入公有领域。\nexport const SONGS = ${body};\n`, 'utf8');
  console.log(`\n已生成 ${outFile}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
