// 音乐：用 WebAudio 现场合成，不依赖任何音频文件。
// 一共十一首老圣诞歌，旋律和和弦来自 Music 文件夹里的 ABC 曲谱（见 songs.js）。每首按三种方式之一来弹：
//   sleigh    钟琴奏旋律，三角波铺和弦，雪橇铃打节奏，热闹
//   musicbox  钢片琴奏旋律，竖琴式的分解和弦陪衬，干净得像一只八音盒
//   hymn      柔和的长笛奏旋律，和弦垫得厚一些，庄重温暖
// 另有一层很轻的风声当环境音。
import { PLAYLIST } from './palette.js';
import { SONGS } from './songs.js';

const SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const CHORD_INTERVALS = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], dim: [0, 3, 6], sus4: [0, 5, 7], sus2: [0, 2, 7], 6: [0, 4, 7, 9] };
// 每种拍子下，一小节里低音和分解和弦各自落在第几个八分音符上；分解和弦的数字是“和弦的第几个音”，越往后越高。
const PATTERNS = {
  6: { bass: [[0, 3]], arp: [[1, 2], [2, 3], [3, 4], [4, 3], [5, 2]], slow: [[2, 3], [4, 2]], bells: [3] },
  4: { bass: [[0, 2]], arp: [[1, 2], [2, 3], [3, 2]], slow: [[2, 2]], bells: [1, 3] },
  8: { bass: [[0, 3], [4, 3]], arp: [[1, 2], [2, 3], [3, 4], [4, 3], [5, 2], [6, 3], [7, 4]], slow: [[2, 3], [4, 2], [6, 4]], bells: [1, 3, 5, 7] },
};
const LOOKAHEAD = 0.45;
// 页面在后台标签页里时，浏览器会把定时器放慢到大约一秒一次，所以要多提前一些把音符排进去，音乐才不会断断续续。
const LOOKAHEAD_HIDDEN = 1.6;
const NOTE = { lead: 0, harp: 1, pad: 2, bass: 3, bells: 4 };
const LEAD_OF = { sleigh: 'bell', musicbox: 'celesta', hymn: 'flute' };

const frequency = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// 把和弦名（比如 G7、F#m）读成根音和组成音。
function parseChord(name) {
  const match = /^([A-G])([#b]?)(.*)$/.exec(name);
  if (!match || !CHORD_INTERVALS[match[3]]) return null;
  return { root: SEMITONE[match[1]] + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0), intervals: CHORD_INTERVALS[match[3]] };
}

// 一组和弦音：从 low 附近的根音开始往上，依次是根音、三音、五音（、七音），再高八度重复，凑成六级供分解和弦取用。
function ladder(chord, low) {
  const base = low + ((((chord.root - low) % 12) + 12) % 12);
  return [...chord.intervals, ...chord.intervals].map((interval) => base + interval).slice(0, 6);
}

const scoreCache = new Map();

// 把一首歌的旋律和和弦排成一张按时间排好的事件表：第几秒、哪件乐器、哪个音、多长、多响。
function scoreOf(song) {
  if (scoreCache.has(song.id)) return scoreCache.get(song.id);
  const data = SONGS[song.id];
  const unit = song.unit;
  const events = [];
  const level = song.gain || 1;
  const push = (t, kind, midi, duration = 0, gain = 1) => events.push([t, kind, midi, duration, gain * level]);
  const total = data.length * unit;

  let cursor = 0;
  for (const [midi, length] of data.notes) {
    if (midi) push(cursor * unit, NOTE.lead, midi + (song.shift || 0), length * unit * 0.96);
    cursor += length;
  }

  const chords = song.chords || data.chords;
  const chordAt = (at) => {
    let found = chords[0];
    for (const chord of chords) if (chord[0] <= at + 1e-6) found = chord;
    return found ? parseChord(found[1]) : null;
  };
  const barUnits = (data.beats * 8) / data.unit;
  const pattern = PATTERNS[barUnits];
  const bars = Math.ceil(data.length / barUnits);
  const arp = song.style === 'hymn' ? pattern.slow : pattern.arp;
  for (let bar = 0; bar < bars; bar++) {
    const start = bar * barUnits;
    // 和弦可能在半中间换，所以先找出这一小节里每次换和弦的时间。
    const changes = [...new Set([start, ...chords.map(([at]) => at).filter((at) => at > start && at < start + barUnits)])];
    for (let i = 0; i < changes.length; i++) {
      const chord = chordAt(changes[i]);
      if (!chord) continue;
      const span = Math.min(start + barUnits, changes[i + 1] ?? start + barUnits) - changes[i];
      push(changes[i] * unit, NOTE.pad, ladder(chord, 57), span * unit, song.style === 'musicbox' ? 0.22 : 1);
    }
    for (const [pos, length] of pattern.bass) {
      if (start + pos >= data.length) continue;
      const chord = chordAt(start + pos);
      if (chord) push((start + pos) * unit, NOTE.bass, 36 + chord.root, length * unit, song.style === 'musicbox' ? 0.6 : 1);
    }
    for (const [pos, step] of arp) {
      if (start + pos >= data.length) continue;
      const chord = chordAt(start + pos);
      if (chord) push((start + pos) * unit, NOTE.harp, ladder(chord, 55)[step] || 55, 0, song.style === 'hymn' ? 0.7 : 1);
    }
    for (let pos = 0; pos < barUnits; pos++) {
      if (start + pos >= data.length) continue;
      const accent = pattern.bells.includes(pos);
      if (song.style === 'sleigh' || (song.style === 'hymn' && accent)) push((start + pos) * unit, NOTE.bells, 0, 0, song.style === 'sleigh' ? (pos % 2 ? 1 : 0.5) : 0.26);
    }
  }
  events.sort((a, b) => a[0] - b[0]);
  const score = { events, duration: total };
  scoreCache.set(song.id, score);
  return score;
}

// 一段逐渐衰减的噪声，当混响的脉冲响应。
function impulse(ctx, seconds) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.8) * Math.min(1, i / 300);
  }
  return buffer;
}

// 在一个音频环境（真实的或离线渲染的）里搭出一套乐器。
function createSynth(ctx, destination) {
  const out = ctx.createGain();
  out.gain.value = 1;
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.knee.value = 18;
  compressor.ratio.value = 2.5;
  compressor.attack.value = 0.01;
  compressor.release.value = 0.28;
  out.connect(compressor).connect(destination);

  const reverb = ctx.createConvolver();
  reverb.buffer = impulse(ctx, 2.4);
  const wet = ctx.createGain();
  wet.gain.value = 0.5;
  reverb.connect(wet).connect(out);

  // 音乐的几条通路整体换新（见下面返回的 rewire）。乐器在演奏的那一刻才去找自己那条通路，
  // 换新以后新排的音符走新的，旧通路上还响着的音符从此听不见。
  const makeBuses = () => {
    const made = {};
    const bus = (name, level, cutoff, send) => {
      const input = ctx.createGain();
      input.gain.value = level;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      input.connect(filter).connect(out);
      const toReverb = ctx.createGain();
      toReverb.gain.value = send;
      filter.connect(toReverb).connect(reverb);
      made[name] = input;
    };
    bus('lead', 0.16, 6200, 0.4);
    bus('harp', 0.085, 3600, 0.5);
    bus('pad', 0.036, 900, 0.35);
    bus('bass', 0.17, 520, 0.05);
    bus('bells', 0.05, 9500, 0.3);
    return made;
  };
  let buses = makeBuses();

  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  // 按音高把声音略微分到左右两边，高音偏右、低音偏左，听起来更开阔。
  const panned = (pan, target) => {
    if (!ctx.createStereoPanner) return target;
    const node = ctx.createStereoPanner();
    node.pan.value = Math.max(-0.6, Math.min(0.6, pan));
    node.connect(target);
    return node;
  };
  const tone = (type, midi, time, end, level, target) => {
    const oscillator = ctx.createOscillator();
    oscillator.type = type;
    oscillator.frequency.value = frequency(midi);
    if (level !== 1) {
      const gain = ctx.createGain();
      gain.gain.value = level;
      oscillator.connect(gain).connect(target);
    } else oscillator.connect(target);
    oscillator.start(time);
    oscillator.stop(end);
  };

  const voices = {
    // 钟琴与钢片琴：基音加上两层很快变弱的泛音，一敲下去就慢慢散掉。soft 为真时泛音更少，声音更圆润。
    bell(time, midi, duration, gain, soft = false, target = buses.lead) {
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0, time);
      envelope.gain.linearRampToValueAtTime(gain, time + 0.005);
      const tail = Math.min(2.4, duration * 1.3 + 0.5);
      envelope.gain.exponentialRampToValueAtTime(0.0005, time + tail);
      envelope.connect(panned((midi - 74) / 34, target));
      for (const [ratio, level] of soft ? [[1, 1], [2.004, 0.16], [4.02, 0.03]] : [[1, 1], [2.004, 0.3], [3.01, 0.07]]) {
        const oscillator = ctx.createOscillator();
        oscillator.frequency.value = frequency(midi) * ratio;
        const partial = ctx.createGain();
        partial.gain.value = level;
        oscillator.connect(partial).connect(envelope);
        oscillator.start(time);
        oscillator.stop(time + tail + 0.05);
      }
    },
    // 长笛一样的柔和声音：正弦波加一点三角波，带一点颤音。
    flute(time, midi, duration, gain) {
      const voice = ctx.createGain();
      voice.gain.setValueAtTime(0, time);
      voice.gain.linearRampToValueAtTime(gain, time + 0.07);
      voice.gain.setValueAtTime(gain, time + duration);
      voice.gain.linearRampToValueAtTime(0, time + duration + 0.16);
      const smooth = ctx.createBiquadFilter();
      smooth.type = 'lowpass';
      smooth.frequency.value = 2200;
      smooth.connect(voice);
      voice.connect(panned((midi - 74) / 40, buses.lead));
      const vibrato = ctx.createGain();
      vibrato.gain.setValueAtTime(0, time);
      vibrato.gain.linearRampToValueAtTime(5, time + 0.5);
      for (const [type, level] of [['sine', 1], ['triangle', 0.16]]) {
        const oscillator = ctx.createOscillator();
        oscillator.type = type;
        oscillator.frequency.value = frequency(midi);
        const mix = ctx.createGain();
        mix.gain.value = level;
        oscillator.connect(mix).connect(smooth);
        vibrato.connect(oscillator.detune);
        oscillator.start(time);
        oscillator.stop(time + duration + 0.2);
      }
    },
    // 竖琴的拨弦：三角波经过低通，一响就慢慢衰减。相邻的音略微分向左右。
    [NOTE.harp](time, midi, duration, gain) {
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0, time);
      envelope.gain.linearRampToValueAtTime(gain, time + 0.003);
      envelope.gain.exponentialRampToValueAtTime(0.0006, time + 0.9);
      const smooth = ctx.createBiquadFilter();
      smooth.type = 'lowpass';
      smooth.frequency.value = 2800;
      smooth.connect(envelope);
      envelope.connect(panned(midi % 2 ? 0.35 : -0.35, buses.harp));
      tone('triangle', midi, time, time + 0.95, 1, smooth);
      tone('sine', midi + 12, time, time + 0.5, 0.12, smooth);
    },
    // 和弦垫底：每个音用两个略微错开音高的三角波，慢慢响起来。
    [NOTE.pad](time, notes, duration, gain) {
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0, time);
      envelope.gain.linearRampToValueAtTime(1, time + Math.min(0.5, duration * 0.4));
      envelope.gain.setValueAtTime(1, time + Math.max(0.5, duration * 0.4));
      envelope.gain.linearRampToValueAtTime(0, time + duration + 0.25);
      envelope.connect(buses.pad);
      for (const midi of notes.slice(0, 3)) {
        for (const detune of [-5, 5]) {
          const oscillator = ctx.createOscillator();
          oscillator.type = 'triangle';
          oscillator.frequency.value = frequency(midi);
          oscillator.detune.value = detune;
          oscillator.connect(envelope);
          oscillator.start(time);
          oscillator.stop(time + duration + 0.4);
        }
      }
    },
    // 低音：正弦波加一点三角波。
    [NOTE.bass](time, midi, duration) {
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0, time);
      envelope.gain.linearRampToValueAtTime(1, time + 0.02);
      envelope.gain.exponentialRampToValueAtTime(0.01, time + duration);
      envelope.connect(buses.bass);
      tone('sine', midi, time, time + duration + 0.05, 1, envelope);
      tone('triangle', midi, time, time + duration + 0.05, 0.25, envelope);
    },
    // 雪橇铃：一小段经过带通滤波的噪声。
    [NOTE.bells](time, _midi, _duration, accent) {
      const source = ctx.createBufferSource();
      source.buffer = noise;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 6800;
      band.Q.value = 3;
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(accent, time);
      envelope.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
      source.connect(band).connect(envelope).connect(buses.bells);
      source.start(time, Math.random() * 0.5, 0.12);
    },
  };

  return {
    out,
    // 把音乐的几条通路整套换成新的。旧通路上已经排好时间的音符会照着自己的时间响完，但不再连着
    // 输出，听不见了。恢复播放时用它：不然暂停前排下的那批音符会和重新排的同一批一起响、叠在一起。
    rewire() {
      for (const input of Object.values(buses)) input.disconnect();
      buses = makeBuses();
    },
    // 演奏一个音。lead 决定旋律用哪种音色：bell 是明亮的钟琴，celesta 是圆润的钢片琴，flute 是柔和的长笛。
    play(kind, time, midi, duration, gain, lead = 'bell') {
      if (kind !== NOTE.lead) voices[kind](time, midi, duration, gain);
      else if (lead === 'flute') voices.flute(time, midi, duration, gain);
      else voices.bell(time, midi, duration, gain, lead === 'celesta');
    },
    // 一声单独的钟响，直接送到 target（挂饰音效用它，不受音乐音量渐变的影响）。
    chime(midi, time, duration, gain, target) {
      voices.bell(time, midi, duration, gain, false, target);
    },
  };
}

// 随机播放的顺序：每一轮把全部曲子洗一遍，一轮里每首都放一次，不会连着放同一首；
// 上一轮的最后一首和下一轮的第一首也不相同。调用时传入要避开的某一首在列表里的位置。
function createShuffle() {
  let queue = [];
  return (previous = -1) => {
    if (!queue.length) {
      queue = PLAYLIST.map((_, at) => at);
      for (let i = queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [queue[i], queue[j]] = [queue[j], queue[i]];
      }
    }
    // 新一轮的第一首正好是刚放过的那一首：和这一轮里的另一首对调。
    if (queue[0] === previous && queue.length > 1) {
      const other = 1 + Math.floor(Math.random() * (queue.length - 1));
      [queue[0], queue[other]] = [queue[other], queue[0]];
    }
    return queue.shift();
  };
}

// avoid 是上一次打开时听到的曲目；这一次的第一首避开它。
export function createAudio({ avoid } = {}) {
  let ctx = null;
  let synth = null;
  let effectsBus = null;
  // 小屋里的音效要用的白噪声，第一次用到时生成。
  let hiss = null;
  let windBus = null;
  let wind = null;
  let timer = 0;
  let enabled = false;
  let volume = 0.7;
  let effects = true;
  let ambience = true;
  let choice = 'auto';
  const shuffle = createShuffle();
  let index = shuffle(PLAYLIST.findIndex((item) => item.id === avoid));
  let pointer = 0;
  let offset = 0;
  let startAt = 0;
  let listener = null;
  const handoffs = new Set();

  function setup() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error('unsupported');
    ctx = new AudioContextClass();
    synth = createSynth(ctx, ctx.destination);
    synth.out.gain.value = volume;
    // 挂饰音效走自己的一条通路，直接到扬声器，所以不用打开音乐也能听见。
    effectsBus = ctx.createGain();
    effectsBus.gain.value = volume * 0.6;
    effectsBus.connect(ctx.destination);
    // 风声从自己的一条通路出去，音量滑杆才管得到它。
    windBus = ctx.createGain();
    windBus.gain.value = volume;
    windBus.connect(ctx.destination);
  }

  const song = () => PLAYLIST[index];
  const announce = () => listener && listener(enabled ? song().id : null);

  function schedule() {
    const score = scoreOf(song());
    const ahead = ctx.currentTime + (document.hidden ? LOOKAHEAD_HIDDEN : LOOKAHEAD);
    while (pointer < score.events.length && startAt + score.events[pointer][0] < ahead) {
      const [at, kind, midi, duration, gain] = score.events[pointer++];
      synth.play(kind, startAt + at, midi, duration, gain, LEAD_OF[song().style]);
    }
    // 一首放完，留一小会儿让余音散掉，再接着放下一首。
    if (ctx.currentTime > startAt + score.duration + 1.6) begin(next());
  }
  // 下一首是哪一首：随机播放时挑一首这一轮还没放过的，单曲循环时还是这一首。
  function next() {
    return choice === 'auto' ? shuffle(index) : index;
  }
  function begin(at) {
    index = at;
    offset = 0;
    pointer = 0;
    startAt = ctx.currentTime + 0.12;
    // 暂停中被换到这首时不播报：这时本来就没有在放，恢复播放时再报曲名。
    if (enabled) announce();
  }

  // ---------- 环境音：风 ----------
  function windOn() {
    if (wind || !ctx || !ambience || !enabled) return;
    const layer = (frequency, rate, phase) => {
      const source = ctx.createBufferSource();
      source.buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
      const data = source.buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      source.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = frequency;
      band.Q.value = 0.55;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(0.05, ctx.currentTime, 1.2);
      // 风是一阵一阵的：用两个很慢的正弦波调节音量。
      const swell = ctx.createOscillator();
      swell.frequency.value = rate;
      const depth = ctx.createGain();
      depth.gain.value = 0.028;
      swell.connect(depth).connect(gain.gain);
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      source.connect(band).connect(gain);
      if (pan) {
        pan.pan.value = phase > Math.PI / 2 ? -0.5 : 0.5;
        gain.connect(pan).connect(windBus);
      } else gain.connect(windBus);
      source.start(0, Math.random() * 2);
      swell.start(0, phase);
      return { source, swell, gain };
    };
    wind = [layer(520, 0.05, 0), layer(760, 0.073, 2.1)];
  }
  function windOff() {
    if (!wind) return;
    const fading = wind;
    for (const { gain } of fading) gain.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
    setTimeout(() => {
      for (const { source, swell } of fading) {
        source.stop();
        swell.stop();
      }
    }, 3000);
    wind = null;
  }

  function syncWind() {
    if (enabled && ambience) windOn();
    else windOff();
  }

  // 把音量在 out 和 0 之间平滑地过渡。
  function fade(to, seconds) {
    synth.out.gain.cancelScheduledValues(ctx.currentTime);
    synth.out.gain.setTargetAtTime(to, ctx.currentTime, seconds / 3);
  }

  async function start() {
    if (!ctx) setup();
    if (ctx.state === 'suspended') await ctx.resume();
    // 等待恢复的这段时间里可能已经开始播放了（比如用户这时点了音乐按钮），不重复开始。
    if (enabled) return true;
    enabled = true;
    // 恢复播放前把音乐的通路换新：暂停前已经排好时间的那些音符不再连着输出，
    // 不然恢复时同一批音符会重排一遍，和还响着的旧音叠在一起。
    synth.rewire();
    // 从上次停下的地方接着放。
    const score = scoreOf(song());
    pointer = score.events.findIndex((event) => event[0] >= offset - 1e-6);
    if (pointer < 0) pointer = score.events.length;
    startAt = ctx.currentTime + 0.1 - offset;
    fade(volume, 0.5);
    schedule();
    clearInterval(timer);
    timer = setInterval(schedule, 110);
    syncWind();
    announce();
    return true;
  }
  function stop() {
    enabled = false;
    clearInterval(timer);
    offset = Math.max(0, ctx.currentTime - startAt);
    fade(0, 0.25);
    syncWind();
    announce();
  }

  // 换一首：声音先淡下去，新的一曲从淡入开始。如果之前是停着的，就直接开始播放。
  function switchTo(at) {
    for (const pending of handoffs) clearTimeout(pending);
    handoffs.clear();
    if (!enabled) {
      // 停着的时候直接换过去。旧歌的进度也要丢掉：新歌接着旧歌的进度放，会从半中间开始。
      index = at;
      offset = 0;
      return start();
    }
    fade(0, 0.2);
    const pending = setTimeout(() => {
      handoffs.delete(pending);
      // 这中间被暂停了也要把曲目换到位（begin 会把该换的都换好）：不然界面上显示的是新歌，
      // 恢复以后接着放的却是旧歌，旧歌放完还会一直循环它。
      begin(at);
      if (enabled) fade(volume, 0.6);
    }, 380);
    handoffs.add(pending);
    return Promise.resolve(true);
  }

  // 手机上声音可能被来电等系统中断。回到页面时，如果音乐仍是打开的就恢复播放。
  document.addEventListener('visibilitychange', () => {
    if (enabled && ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
  });

  return {
    get playing() {
      return enabled;
    },
    get current() {
      return enabled ? song().id : null;
    },
    // 播放或暂停，返回播放是否已经打开。
    async toggle() {
      if (enabled) {
        stop();
        return false;
      }
      await start();
      return true;
    },
    // 页面刚打开、用户还没有操作时试着开始播放，结果有三种：
    //   playing  已经在播放
    //   blocked  浏览器要等用户在页面上操作过一次才允许出声。看得出还没操作过时就不去试，
    //            试了也放不出来，只会在控制台留下一条警告
    //   failed   这台设备放不出声音
    async tryStart() {
      const activation = window.navigator.userActivation;
      if (!activation || !activation.hasBeenActive) return 'blocked';
      try {
        return (await start()) ? 'playing' : 'failed';
      } catch (error) {
        return 'failed';
      }
    },
    // 被浏览器拦下之后，在用户操作页面的那一刻调用，开始播放。
    play() {
      return start().catch(() => false);
    },
    // 换到另一首，之后接着随机往下放。
    next() {
      choice = 'auto';
      return switchTo(shuffle(index));
    },
    // 选择曲目：'auto' 是随机播放，否则反复播放某一首。正在播放时立刻换过去，没在播放时记住它，下次从这里开始。
    setSong(id) {
      choice = id;
      if (id === 'auto') {
        if (!enabled) return Promise.resolve(false);
        return switchTo(shuffle(index));
      }
      const at = PLAYLIST.findIndex((item) => item.id === id);
      if (at < 0) return Promise.resolve(false);
      if (!enabled) {
        index = at;
        offset = 0;
        return Promise.resolve(false);
      }
      return switchTo(at);
    },
    setVolume(value) {
      volume = value;
      if (!ctx) return;
      if (enabled) synth.out.gain.setTargetAtTime(volume, ctx.currentTime, 0.05);
      effectsBus.gain.setTargetAtTime(volume * 0.6, ctx.currentTime, 0.05);
      windBus.gain.setTargetAtTime(volume, ctx.currentTime, 0.05);
    },
    // 是否播放挂饰的音效。
    setEffects(on) {
      effects = on;
    },
    // 是否播放风声。它跟着音乐一起开和关。
    setAmbience(on) {
      ambience = on;
      syncWind();
    },
    onSong(handler) {
      listener = handler;
    },
    // 小屋里的一处互动被触发时的声音。name 是声音的名字：pop 弹出来、whoosh 火苗和风、purr 猫、bell 钟声、
    // paper 纸、sleigh 雪橇铃、chime 默认的清脆一声。和挂饰音效一样，受“挂饰音效”开关和音量的控制。
    effect(name) {
      if (!effects) return;
      const play = () => {
        const now = ctx.currentTime + 0.01;
        const bell = (midi, at, duration, level) => synth.chime(midi, at, duration, level, effectsBus);
        // 一段噪声：从 from 到 to 的频率上 filtered，持续 duration 秒，音量渐弱。
        const rush = (at, duration, from, to, level, type = 'bandpass') => {
          if (!hiss) {
            hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
            const data = hiss.getChannelData(0);
            for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
          }
          const source = ctx.createBufferSource();
          source.buffer = hiss;
          const band = ctx.createBiquadFilter();
          band.type = type;
          band.frequency.setValueAtTime(from, at);
          band.frequency.exponentialRampToValueAtTime(to, at + duration);
          band.Q.value = 0.9;
          const envelope = ctx.createGain();
          envelope.gain.setValueAtTime(0, at);
          envelope.gain.linearRampToValueAtTime(level, at + duration * 0.2);
          envelope.gain.exponentialRampToValueAtTime(0.001, at + duration);
          source.connect(band).connect(envelope).connect(effectsBus);
          source.start(at, Math.random() * 0.5, duration + 0.05);
        };
        // 一个从 from 滑到 to 的音。
        const sweep = (at, duration, from, to, level, type = 'sine') => {
          const oscillator = ctx.createOscillator();
          oscillator.type = type;
          oscillator.frequency.setValueAtTime(from, at);
          oscillator.frequency.exponentialRampToValueAtTime(to, at + duration);
          const envelope = ctx.createGain();
          envelope.gain.setValueAtTime(0, at);
          envelope.gain.linearRampToValueAtTime(level, at + 0.01);
          envelope.gain.exponentialRampToValueAtTime(0.001, at + duration);
          oscillator.connect(envelope).connect(effectsBus);
          oscillator.start(at);
          oscillator.stop(at + duration + 0.05);
        };
        if (name === 'pop') {
          sweep(now, 0.14, 320, 980, 0.5, 'triangle');
          rush(now, 0.08, 2400, 3200, 0.25, 'highpass');
        } else if (name === 'whoosh' || name === 'fire') {
          rush(now, 0.7, name === 'fire' ? 300 : 900, name === 'fire' ? 1400 : 2600, 0.4);
          if (name === 'fire') rush(now + 0.12, 0.3, 1800, 900, 0.2);
        } else if (name === 'purr') {
          const voice = ctx.createOscillator();
          voice.type = 'sawtooth';
          voice.frequency.value = 52;
          const smooth = ctx.createBiquadFilter();
          smooth.type = 'lowpass';
          smooth.frequency.value = 240;
          const tremolo = ctx.createGain();
          tremolo.gain.value = 0.5;
          const flutter = ctx.createOscillator();
          flutter.frequency.value = 23;
          const depth = ctx.createGain();
          depth.gain.value = 0.5;
          const envelope = ctx.createGain();
          envelope.gain.setValueAtTime(0, now);
          envelope.gain.linearRampToValueAtTime(0.9, now + 0.15);
          envelope.gain.setValueAtTime(0.9, now + 0.7);
          envelope.gain.linearRampToValueAtTime(0, now + 1.1);
          flutter.connect(depth).connect(tremolo.gain);
          voice.connect(smooth).connect(tremolo).connect(envelope).connect(effectsBus);
          voice.start(now);
          flutter.start(now);
          voice.stop(now + 1.2);
          flutter.stop(now + 1.2);
        } else if (name === 'bell') {
          bell(83, now, 1.8, 0.5);
          bell(79, now + 0.4, 1.8, 0.5);
          bell(76, now + 0.8, 2.4, 0.5);
        } else if (name === 'paper') {
          rush(now, 0.16, 3200, 5200, 0.3, 'highpass');
          rush(now + 0.12, 0.2, 2600, 4400, 0.26, 'highpass');
        } else if (name === 'sleigh') {
          for (let i = 0; i < 6; i++) bell(96 - (i % 2) * 3, now + i * 0.07, 0.5, 0.2);
        } else bell(84, now, 0.9, 0.6);
      };
      if (!ctx) {
        try {
          setup();
        } catch (error) {
          return;
        }
      }
      if (ctx.state === 'suspended') ctx.resume().then(play).catch(() => {});
      else play();
    },
    // 挂上或碰响挂饰时的一声轻响。音效打开就播放，不需要先开音乐：浏览器要求先有一次操作才能发声，而这一声正由点击触发。
    chime(kind) {
      if (!effects) return;
      const play = () => {
        const time = ctx.currentTime + 0.01;
        const bell = (midi, at, duration, level) => synth.chime(midi, at, duration, level, effectsBus);
        if (kind === 'bell') bell(79, time, 1.2, 0.7);
        else if (kind === 'wish') {
          bell(76, time, 1.2, 0.6);
          bell(83, time + 0.14, 1.6, 0.6);
        } else if (kind === 'lantern') {
          bell(72, time, 1.6, 0.5);
          bell(79, time + 0.2, 1.8, 0.4);
        } else bell(84, time, 0.9, 0.6);
      };
      if (!ctx) {
        try {
          setup();
        } catch (error) {
          return;
        }
      }
      if (ctx.state === 'suspended') ctx.resume().then(play).catch(() => {});
      else play();
    },
  };
}

// 只在检查时使用：把某一首歌的前几秒离线渲染出来，返回峰值和平均音量，用来确认每一首都有声音、也不会爆音。
export async function renderSong(id, seconds = 8) {
  const song = PLAYLIST.find((item) => item.id === id);
  if (!song) return null;
  const sampleRate = 44100;
  const offline = new OfflineAudioContext(2, Math.floor(sampleRate * seconds), sampleRate);
  const synth = createSynth(offline, offline.destination);
  const score = scoreOf(song);
  for (const [at, kind, midi, duration, gain] of score.events) {
    if (at > seconds - 0.3) break;
    synth.play(kind, 0.1 + at, midi, duration, gain, LEAD_OF[song.style]);
  }
  const buffer = await offline.startRendering();
  let peak = 0;
  let energy = 0;
  const loud = new Array(Math.ceil(seconds)).fill(0);
  const counts = new Array(loud.length).fill(0);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < data.length; i++) {
      peak = Math.max(peak, Math.abs(data[i]));
      energy += data[i] * data[i];
      const second = Math.floor(i / sampleRate);
      loud[second] += data[i] * data[i];
      counts[second]++;
    }
  }
  return {
    peak: Math.round(peak * 1000) / 1000,
    rms: Math.round(Math.sqrt(energy / (buffer.length * 2)) * 1000) / 1000,
    perSecond: loud.map((sum, i) => Math.round(Math.sqrt(sum / counts[i]) * 1000) / 1000),
    notes: score.events.length,
    seconds: Math.round(score.duration),
  };
}
