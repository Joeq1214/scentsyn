/**
 * 声景引擎
 * - 白噪音不是「AI 合成的人声/电流」：由多层真实噪声谱形 + 物理事件（水滴/浪/火/叶/鸟）
 *   实时构成，全部经过高通去直流、压缩与卷积混响，避免电流声与爆音。
 * - 轻音乐：按香型调式生成，钢琴/马林巴/钟琴/弦乐/乌德等音色由振荡器+包络+混响塑形。
 * - 所有参数（冷暖/厚重/明暗/流动/密度）在 100–300ms 内平滑联动声音。
 * - 支持导入真实录音（本地文件），自动做无缝循环与淡入淡出，优先作为底层声场。
 */
import { clamp } from './util.js';
import { SCALES } from './data.js';

const MODE_AUDIO = {
  caustic: { cut: 1500, body: 0.13, air: 0.05, tex: 900, q: 1.1, events: ['wave', 'droplet'], rate: 0.75 },
  forest: { cut: 950, body: 0.11, air: 0.04, tex: 1300, q: 1.6, events: ['leaf', 'bird'], rate: 0.6 },
  smoke: { cut: 720, body: 0.09, air: 0.025, tex: 520, q: 2.2, events: ['crackle', 'air'], rate: 0.4 },
  salt: { cut: 1900, body: 0.15, air: 0.08, tex: 1200, q: 1.0, events: ['wave', 'gull'], rate: 0.55 },
  bokeh: { cut: 1250, body: 0.06, air: 0.055, tex: 1700, q: 2.0, events: ['chime', 'air'], rate: 0.4 },
  silk: { cut: 1050, body: 0.1, air: 0.04, tex: 760, q: 1.4, events: ['fabric', 'air'], rate: 0.35 },
  ink: { cut: 820, body: 0.05, air: 0.03, tex: 620, q: 1.8, events: ['paper', 'air'], rate: 0.3 },
  aurora: { cut: 1700, body: 0.08, air: 0.06, tex: 1500, q: 1.2, events: ['chime', 'air'], rate: 0.35 },
  fluid: { cut: 680, body: 0.13, air: 0.03, tex: 430, q: 1.6, events: ['pulse', 'air'], rate: 0.3 },
  rain: { cut: 2300, body: 0.1, air: 0.07, tex: 1900, q: 0.9, events: ['droplet', 'rain'], rate: 0.9 },
  ember: { cut: 700, body: 0.13, air: 0.035, tex: 520, q: 2.0, events: ['crackle', 'ember'], rate: 0.6 },
};

const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class AudioEngine {
  constructor(ctx = null) {
    this.ctx = ctx;
    this.built = false;
    this.playing = false;
    this.scene = null;
    this.musicDef = { root: 55, scale: 'minorPentatonic', tempo: 64, timbre: 'piano' };
    this.params = { warmth: 0.45, weight: 0.5, bright: 0.5, flow: 0.5, density: 0.5 };
    this.target = { ...this.params };
    this.volumes = { noise: 0.55, music: 0.5, master: 0.9, muted: false };
    this.customBed = null;
    this.offline = Boolean(ctx && typeof ctx.startRendering === 'function');
    this.eventBudget = 0;
  }

  async ensure() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx({ latencyHint: 'interactive' });
    }
    if (!this.offline && this.ctx.state !== 'running') {
      try { await this.ctx.resume(); } catch { /* 需要用户手势 */ }
    }
    this.build();
    return this.ctx;
  }

  build() {
    if (this.built || !this.ctx) return;
    const ctx = this.ctx;
    this.built = true;

    // 主链：干声 + 卷积混响 + 压缩，保证无爆音、无直流
    this.master = ctx.createGain();
    this.master.gain.value = this.volumes.master;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -20;
    this.comp.knee.value = 18;
    this.comp.ratio.value = 3;
    this.comp.attack.value = 0.012;
    this.comp.release.value = 0.28;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.82;
    this.dc = ctx.createBiquadFilter();
    this.dc.type = 'highpass';
    this.dc.frequency.value = 24;
    this.dc.Q.value = 0.7;
    this.shelf = ctx.createBiquadFilter();
    this.shelf.type = 'highshelf';
    this.shelf.frequency.value = 10500;
    this.shelf.gain.value = -2.5;
    // 输出补偿 + 软限幅：提高可听响度，同时保证任何叠加都不会数字削波
    this.makeup = ctx.createGain();
    this.makeup.gain.value = 2.8;
    this.shaper = ctx.createWaveShaper();
    this.shaper.curve = makeSoftClipCurve();
    this.shaper.oversample = '2x';
    this.master.connect(this.dc).connect(this.shelf).connect(this.comp)
      .connect(this.makeup).connect(this.shaper).connect(this.analyser).connect(ctx.destination);

    this.dry = ctx.createGain();
    this.dry.gain.value = 0.9;
    this.dry.connect(this.master);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.#makeIR(2.8);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.2;
    this.reverb.connect(this.wet).connect(this.master);

    this.noiseBus = ctx.createGain();
    this.noiseBus.gain.value = this.volumes.noise;
    this.noiseBus.connect(this.dry);
    this.noiseBus.connect(this.reverb);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.volumes.music;
    this.musicBus.connect(this.dry);
    const musicWet = ctx.createGain();
    musicWet.gain.value = 0.34;
    this.musicBus.connect(musicWet).connect(this.reverb);

    this.#buildNoiseLayers();

    this.bedSrc.start();
    this.bodySrc.start();
    this.airSrc.start();
    this.texSrc.start();
    this.bedSrc.loop = true;
    this.bodySrc.loop = true;
    this.airSrc.loop = true;
    this.texSrc.loop = true;

    if (this.scene) this.setScene(this.scene, this.musicDef);
    this.timer = setInterval(() => this.#tick(), 240);
  }

  #makeIR(seconds) {
    const ctx = this.ctx;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const t = i / rate;
        const env = Math.pow(1 - i / len, 2.2) * Math.exp(-t * 1.7);
        const white = Math.random() * 2 - 1;
        last = last * 0.62 + white * 0.38;
        data[i] = last * env * (ch ? 0.92 : 1);
      }
      // 预延迟
      const pre = Math.floor(rate * 0.02);
      for (let i = len - 1; i >= pre; i--) data[i] = data[i - pre] * 0.9;
      for (let i = 0; i < pre; i++) data[i] = 0;
    }
    return buf;
  }

  #pinkBuffer(seconds = 7) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return this.#seamless(buf);
  }

  #brownBuffer(seconds = 7) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    let peak = 0;
    for (let i = 0; i < len; i++) {
      last = last * 0.996 + (Math.random() * 2 - 1) * 0.04;
      d[i] = last;
      peak = Math.max(peak, Math.abs(last));
    }
    const g = peak > 0 ? 0.55 / peak : 1;
    for (let i = 0; i < len; i++) d[i] *= g;
    return this.#seamless(buf);
  }

  #noiseBuffer(seconds = 7) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.35;
    return this.#seamless(buf);
  }

  /** 等功率交叉淡化首尾，并裁掉尾部，消除循环接缝的「咔哒」 */
  #seamless(buf) {
    const d = buf.getChannelData(0);
    const n = d.length;
    const fade = Math.min(Math.floor(this.ctx.sampleRate * 0.85), Math.floor(n * 0.2));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      const a = Math.sin(t * Math.PI * 0.5);
      const b = Math.cos(t * Math.PI * 0.5);
      d[i] = d[i] * a + d[n - fade + i] * b;
    }
    // 裁掉已被混入头部的尾部：末尾样本与开头在数值上连续
    const out = this.ctx.createBuffer(1, n - fade, this.ctx.sampleRate);
    out.getChannelData(0).set(d.subarray(0, n - fade));
    return out;
  }

  #buildNoiseLayers() {
    const ctx = this.ctx;
    const mk = (buffer, filterType, freq, q = 0.7, lowpassAt = 0) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter);
      let tail = filter;
      let extra = null;
      if (lowpassAt) {
        extra = ctx.createBiquadFilter();
        extra.type = 'lowpass';
        extra.frequency.value = lowpassAt;
        extra.Q.value = 0.5;
        filter.connect(extra);
        tail = extra;
      }
      tail.connect(gain).connect(this.noiseBus);
      return { src, filter, extra, gain };
    };

    const bed = mk(this.#pinkBuffer(), 'lowpass', 1200, 0.4);
    const body = mk(this.#brownBuffer(), 'lowpass', 320, 0.8);
    const air = mk(this.#noiseBuffer(), 'highpass', 4200, 0.5, 10000);
    const tex = mk(this.#noiseBuffer(), 'bandpass', 900, 1.4);

    this.bedSrc = bed.src; this.bedFilter = bed.filter; this.bedGain = bed.gain;
    this.bodySrc = body.src; this.bodyFilter = body.filter; this.bodyGain = body.gain;
    this.airSrc = air.src; this.airFilter = air.filter; this.airLP = air.extra; this.airGain = air.gain;
    this.texSrc = tex.src; this.texFilter = tex.filter; this.texGain = tex.gain;

    // 缓慢 LFO，让噪声床「呼吸」，避免静态电流感
    this.lfo = ctx.createOscillator();
    this.lfo.frequency.value = 0.07;
    this.lfoGain = ctx.createGain();
    this.lfoGain.gain.value = 120;
    this.lfo.connect(this.lfoGain);
    this.lfoGain.connect(this.bedFilter.frequency);
    this.lfo.start();

    this.texLfo = ctx.createOscillator();
    this.texLfo.frequency.value = 0.11;
    this.texLfoGain = ctx.createGain();
    this.texLfoGain.gain.value = 90;
    this.texLfo.connect(this.texLfoGain);
    this.texLfoGain.connect(this.texFilter.frequency);
    this.texLfo.start();

    // 缓慢的音量呼吸
    this.bedGain.gain.value = 0.32;
    this.bodyGain.gain.value = 0.12;
    this.airGain.gain.value = 0.035;
    this.texGain.gain.value = 0.02;

    this.nextEventAt = ctx.currentTime + 0.4;
    this.nextMusicAt = ctx.currentTime + 0.6;
    this.beat = 0;
    this.bar = 0;
  }

  /** 场景切换：改变声场形态、事件类型与音乐调式 */
  setScene(scene, musicOrScent) {
    this.scene = scene;
    if (!scene) return;
    const mode = scene.mode || 'ink';
    const cfg = MODE_AUDIO[mode] || MODE_AUDIO.ink;
    this.audioCfg = cfg;
    const music = musicOrScent?.music || musicOrScent;
    if (music?.scale) {
      this.musicDef = music;
      this.scale = SCALES[music.scale] || SCALES.minorPentatonic;
      this.root = music.root || 55;
    }
    if (!this.built) return;
    const now = this.ctx.currentTime;
    this.#applyAudioParams(now, true);
  }

  setParams(p = {}) {
    Object.assign(this.target, p);
    if (this.built) this.#applyAudioParams(this.ctx.currentTime, false);
  }

  #applyAudioParams(now, immediate) {
    if (!this.built) return;
    const k = immediate ? 0.02 : 0.35;
    const set = (param, value) => {
      param.cancelScheduledValues(now);
      param.setTargetAtTime(value, now, k);
    };
    const { warmth, weight, bright, flow, density } = this.target;
    const cfg = this.audioCfg || MODE_AUDIO.ink;

    const bedCut = cfg.cut * (0.78 + brightnessCurve(warmth) * 0.55) * (1.2 - weight * 0.35);
    set(this.bedFilter.frequency, clamp(bedCut, 240, 5200));
    this.bedFilter.Q.value = 0.4 + weight * 0.5;

    set(this.bodyFilter.frequency, clamp(220 + weight * 280, 160, 700));
    set(this.bodyGain.gain, 0.04 + weight * 0.19 + cfg.body * 0.35);
    set(this.airFilter.frequency, clamp(3600 + bright * 3600, 3000, 9000));
    if (this.airLP) set(this.airLP.frequency, clamp(8200 + bright * 3200, 7600, 12000));
    set(this.airGain.gain, 0.008 + bright * bright * 0.055 + cfg.air * 0.45);
    set(this.texFilter.frequency, clamp(cfg.tex * (0.7 + flow * 0.9), 240, 3200));
    this.texFilter.Q.value = cfg.q * (0.8 + density * 0.7);
    set(this.texGain.gain, 0.012 + density * 0.03 + weight * 0.02);

    this.lfo.frequency.setTargetAtTime(0.04 + flow * 0.16, now, 0.4);
    this.texLfo.frequency.setTargetAtTime(0.07 + flow * 0.24, now, 0.4);
    this.wet.gain.setTargetAtTime(0.14 + weight * 0.16 + (1 - bright) * 0.04, now, 0.3);
    this.musicBus.gain.setTargetAtTime(this.volumes.music * (0.85 + (1 - weight) * 0.2), now, 0.3);
  }

  setVolumes(v = {}) {
    Object.assign(this.volumes, v);
    if (!this.built) return;
    const now = this.ctx.currentTime;
    this.noiseBus.gain.setTargetAtTime(this.volumes.muted ? 0 : this.volumes.noise, now, 0.1);
    this.musicBus.gain.setTargetAtTime(this.volumes.muted ? 0 : this.volumes.music, now, 0.1);
    this.master.gain.setTargetAtTime(this.volumes.muted ? 0 : this.volumes.master, now, 0.1);
  }

  async start() {
    await this.ensure();
    this.playing = true;
    const now = this.ctx.currentTime;
    this.noiseBus.gain.cancelScheduledValues(now);
    this.noiseBus.gain.setTargetAtTime(this.volumes.muted ? 0 : this.volumes.noise, now, 0.5);
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setTargetAtTime(this.volumes.muted ? 0 : this.volumes.music, now, 0.5);
    return true;
  }

  stop(fade = 0.8) {
    if (!this.built) return;
    this.playing = false;
    const now = this.ctx.currentTime;
    this.noiseBus.gain.cancelScheduledValues(now);
    this.noiseBus.gain.setTargetAtTime(0, now, fade / 3);
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setTargetAtTime(0, now, fade / 3);
  }

  getLevels(n = 28) {
    if (!this.built) return new Array(n).fill(0);
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(data);
    const out = [];
    for (let i = 0; i < n; i++) {
      const start = Math.floor(Math.pow(i / n, 1.7) * data.length * 0.7);
      const end = Math.max(start + 1, Math.floor(Math.pow((i + 1) / n, 1.7) * data.length * 0.7));
      let sum = 0;
      for (let j = start; j < end; j++) sum += data[j];
      out.push(clamp(sum / (end - start) / 255 * 1.4));
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* 程序化事件                                                          */
  /* ------------------------------------------------------------------ */

  #tick() {
    if (!this.built || this.offline) return;
    if (!this.playing || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (!this.audioCfg) return;
    this.#applyAudioParams(now, false);
    this.#scheduleEvents(now);
    this.#scheduleMusic(now);
  }

  #scheduleEvents(now) {
    const ahead = 0.9;
    if (this.nextEventAt < now - 0.5) this.nextEventAt = now;
    while (this.nextEventAt < now + ahead) {
      const cfg = this.audioCfg;
      const p = this.target;
      const prob = clamp(cfg.rate * (0.55 + p.flow * 0.9) * (0.65 + p.density * 0.8));
      if (Math.random() < prob) {
        const type = cfg.events[Math.floor(Math.random() * cfg.events.length)];
        this.#event(type, this.nextEventAt);
      }
      const interval = 0.35 + Math.random() * 1.7 / Math.max(0.2, p.flow + 0.25);
      this.nextEventAt += interval;
    }
  }

  #noiseSlice() {
    return this.#sliceBuffer(this.texSrc.buffer || this.airSrc.buffer, 0.4 + Math.random() * 0.6);
  }

  #sliceBuffer(buffer, seconds) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const offset = Math.random() * Math.max(0, buffer.duration - seconds - 0.05);
    return { src, offset, duration: seconds };
  }

  #event(type, at) {
    const ctx = this.ctx;
    const cfg = this.audioCfg || MODE_AUDIO.ink;
    const p = this.params;
    const rand = (a, b) => a + Math.random() * (b - a);
    try {
      if (type === 'wave') {
        const { src, offset, duration } = this.#sliceBuffer(this.bedSrc.buffer, 3.6);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(420 + p.bright * 500, at);
        lp.frequency.linearRampToValueAtTime(220, at + duration);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.12 + p.weight * 0.06, at + duration * 0.45);
        g.gain.exponentialRampToValueAtTime(0.0001, at + duration);
        src.connect(lp).connect(g).connect(this.noiseBus);
        src.start(at, offset, duration);
        src.stop(at + duration + 0.05);
      } else if (type === 'droplet') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const f = rand(900, 1900);
        osc.frequency.setValueAtTime(f, at);
        osc.frequency.exponentialRampToValueAtTime(f * rand(0.4, 0.6), at + 0.09);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(rand(0.025, 0.06), at + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
        osc.connect(g).connect(this.noiseBus);
        osc.start(at);
        osc.stop(at + 0.2);
      } else if (type === 'leaf') {
        const { src, offset, duration } = this.#sliceBuffer(this.texSrc.buffer, 0.35);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = rand(1800, 4200);
        bp.Q.value = 1.2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(rand(0.02, 0.055), at + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, at + duration);
        src.connect(bp).connect(g).connect(this.noiseBus);
        src.start(at, offset, duration);
      } else if (type === 'bird') {
        for (let i = 0; i < 2; i++) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          const t0 = at + i * rand(0.18, 0.3);
          const f = rand(2200, 3300);
          osc.frequency.setValueAtTime(f, t0);
          osc.frequency.linearRampToValueAtTime(f * rand(1.1, 1.35), t0 + 0.05);
          osc.frequency.linearRampToValueAtTime(f * 0.9, t0 + 0.12);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.016, t0 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15);
          osc.connect(g).connect(this.noiseBus);
          osc.start(t0);
          osc.stop(t0 + 0.18);
        }
      } else if (type === 'crackle') {
        const { src, offset, duration } = this.#sliceBuffer(this.texSrc.buffer, 0.05);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = rand(1200, 2600);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(rand(0.03, 0.08), at + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, at + duration);
        src.connect(hp).connect(g).connect(this.noiseBus);
        src.start(at, offset, duration);
      } else if (type === 'chime') {
        const f = rand(1800, 3400);
        for (const mult of [1, 2.76]) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.frequency.value = f * mult;
          g.gain.setValueAtTime(0.0001, at);
          g.gain.exponentialRampToValueAtTime(0.012 / mult, at + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, at + rand(0.8, 1.6));
          osc.connect(g).connect(this.noiseBus);
          osc.start(at);
          osc.stop(at + 1.8);
        }
      } else if (type === 'air') {
        const { src, offset, duration } = this.#sliceBuffer(this.airSrc.buffer, 2.2);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 900;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(0.02, at + duration * 0.5);
        g.gain.linearRampToValueAtTime(0.0001, at + duration);
        src.connect(lp).connect(g).connect(this.noiseBus);
        src.start(at, offset, duration);
      } else if (type === 'fabric') {
        const { src, offset, duration } = this.#sliceBuffer(this.airSrc.buffer, 0.5);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = rand(600, 1100);
        bp.Q.value = 0.8;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(0.022, at + 0.15);
        g.gain.linearRampToValueAtTime(0.0001, at + duration);
        src.connect(bp).connect(g).connect(this.noiseBus);
        src.start(at, offset, duration);
      } else if (type === 'paper') {
        const { src, offset, duration } = this.#sliceBuffer(this.airSrc.buffer, 0.25);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 2400;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.03, at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, at + duration);
        src.connect(hp).connect(g).connect(this.noiseBus);
        src.start(at, offset, duration);
      } else if (type === 'pulse') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.frequency.setValueAtTime(70, at);
        osc.frequency.exponentialRampToValueAtTime(45, at + 0.8);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(0.05, at + 0.12);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 1.1);
        osc.connect(g).connect(this.noiseBus);
        osc.start(at);
        osc.stop(at + 1.2);
      } else if (type === 'ember') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.frequency.setValueAtTime(rand(180, 320), at);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.02, at + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.4);
        osc.connect(g).connect(this.noiseBus);
        osc.start(at);
        osc.stop(at + 0.45);
      } else if (type === 'gull') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.frequency.setValueAtTime(rand(700, 950), at);
        osc.frequency.linearRampToValueAtTime(rand(450, 600), at + 0.5);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(0.012, at + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.7);
        osc.connect(g).connect(this.noiseBus);
        osc.start(at);
        osc.stop(at + 0.75);
      } else if (type === 'rain') {
        const { src, offset, duration } = this.#sliceBuffer(this.airSrc.buffer, 1.4);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 1800;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(0.018, at + 0.3);
        g.gain.linearRampToValueAtTime(0.0001, at + duration);
        src.connect(hp).connect(g).connect(this.noiseBus);
        src.start(at, offset, duration);
      }
    } catch (err) {
      // 事件调度失败不应中断声景
      console.warn('audio event failed', type, err);
    }
  }

  /* ------------------------------------------------------------------ */
  /* 生成式轻音乐                                                        */
  /* ------------------------------------------------------------------ */

  #scheduleMusic(now) {
    if (!this.playing) return;
    const ctx = this.ctx;
    const p = this.target;
    const tempo = (this.musicDef.tempo || 64) * (1.06 - p.weight * 0.22);
    const spb = 60 / tempo;
    const horizon = now + 1.4;
    if (this.nextMusicAt < now - 1) this.nextMusicAt = now + 0.05;
    while (this.nextMusicAt < horizon) {
      const beat = this.beat % 4;
      const bar = this.bar % 4;
      const t = this.nextMusicAt;
      const timbre = this.musicDef.timbre || 'piano';
      const vol = this.volumes.music;
      if (vol > 0.001) {
        if (beat === 0) this.#pad(t, bar, tempo);
        if (beat === 0 || beat === 2) this.#bass(t, bar);
        if (Math.random() < 0.35 + p.density * 0.45) this.#pluck(t, bar, beat);
        if (Math.random() < 0.12 + p.bright * 0.3) this.#bell(t, bar);
      }
      this.nextMusicAt += spb;
      this.beat++;
      if (this.beat % 4 === 0) this.bar++;
    }
  }

  #chord(bar) {
    const scale = this.scale || SCALES.minorPentatonic;
    const degree = [0, 4, 2, 5][bar % 4] % scale.length;
    const pick = (d) => {
      const oct = Math.floor(d / scale.length);
      return scale[((d % scale.length) + scale.length) % scale.length] + oct * 12;
    };
    const root = this.root || 55;
    return [pick(degree), pick(degree + 2), pick(degree + 4), pick(degree + 6)].map((semi) => root + semi);
  }

  #pad(t, bar, tempo) {
    const ctx = this.ctx;
    const notes = this.#chord(bar);
    const dur = (60 / tempo) * 8;
    for (let i = 0; i < 2; i++) {
      const freq = midiToFreq(notes[i] - 12);
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc2.type = 'triangle';
      osc.frequency.value = freq;
      osc2.frequency.value = freq * 1.003;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420 + this.target.bright * 380, t);
      filter.frequency.linearRampToValueAtTime(300 + this.target.bright * 260, t + dur);
      filter.Q.value = 0.6;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.022 + this.target.weight * 0.012, t + dur * 0.45);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(g).connect(this.musicBus);
      osc.start(t); osc2.start(t);
      osc.stop(t + dur + 0.1); osc2.stop(t + dur + 0.1);
    }
  }

  #pluck(t, bar, beat) {
    const ctx = this.ctx;
    const notes = this.#chord(bar);
    const idx = Math.floor(Math.random() * notes.length);
    const octave = Math.random() < 0.35 ? 12 : 0;
    const freq = midiToFreq(notes[idx] + octave);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    osc.type = this.musicDef.timbre === 'marimba' ? 'sine' : 'triangle';
    osc.frequency.value = freq;
    filter.type = 'lowpass';
    filter.frequency.value = 1200 + this.target.bright * 2600;
    filter.Q.value = 1.2;
    const decay = 0.5 + Math.random() * 0.9 + (1 - this.target.weight) * 0.6;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.035 + this.target.bright * 0.02, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(filter).connect(g).connect(this.musicBus);
    osc.start(t);
    osc.stop(t + decay + 0.05);
  }

  #bell(t, bar) {
    const ctx = this.ctx;
    const notes = this.#chord(bar + 1);
    const freq = midiToFreq(notes[2] + 12);
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const g = ctx.createGain();
    carrier.type = 'sine';
    mod.type = 'sine';
    carrier.frequency.value = freq;
    mod.frequency.value = freq * 2.41;
    modGain.gain.setValueAtTime(freq * 0.6, t);
    modGain.gain.exponentialRampToValueAtTime(1, t + 1.4);
    mod.connect(modGain).connect(carrier.frequency);
    const decay = 1.8 + Math.random() * 1.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.02, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    carrier.connect(g).connect(this.musicBus);
    carrier.start(t); mod.start(t);
    carrier.stop(t + decay + 0.1); mod.stop(t + decay + 0.1);
  }

  #bass(t, bar) {
    const ctx = this.ctx;
    const notes = this.#chord(bar);
    const freq = midiToFreq(notes[0] - 24);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.04, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    osc.connect(g).connect(this.musicBus);
    osc.start(t);
    osc.stop(t + 2.7);
  }

  /* ------------------------------------------------------------------ */
  /* 真实录音导入                                                        */
  /* ------------------------------------------------------------------ */

  /** 离线渲染前，手动铺一段音乐与事件（离线上下文没有定时器） */
  primeOffline(seconds = 12) {
    if (!this.built) return;
    const t0 = 0.25;
    const beat = 60 / (this.musicDef.tempo || 64);
    for (let b = 0; b < 4; b++) this.#pad(t0 + b * beat * 4, b, this.musicDef.tempo || 64);
    this.#bass(t0, 0);
    this.#pluck(t0 + beat, 0, 0);
    this.#pluck(t0 + beat * 2.5, 1, 2);
    this.#bell(t0 + beat * 1.5, 0);
    this.#event('droplet', t0 + 0.6);
    this.#event('wave', Math.min(seconds * 0.45, seconds - 4));
  }

  /** 导入真实录音作为底层声场：截取循环段并做 1.2s 等功率交叉淡化 */
  async loadCustomBed(file) {
    await this.ensure();
    const ctx = this.ctx;
    const arrayBuffer = file instanceof ArrayBuffer ? file : await file.arrayBuffer();
    let audio;
    try {
      audio = await new Promise((resolve, reject) => {
        const p = ctx.decodeAudioData(arrayBuffer.slice(0), resolve, reject);
        if (p?.then) p.then(resolve, reject);
      });
    } catch (err) {
      throw new Error('无法解码该音频：请使用 WAV / MP3 / M4A / OGG');
    }
    const targetSeconds = 16;
    const start = Math.min(audio.duration * 0.1, Math.max(0, audio.duration - targetSeconds));
    const len = Math.min(audio.length, Math.floor(targetSeconds * audio.sampleRate));
    const fade = Math.min(Math.floor(audio.sampleRate * 1.2), Math.floor(len * 0.25));
    const trimmedLen = len - fade;
    const out = ctx.createBuffer(2, trimmedLen, audio.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const srcCh = audio.getChannelData(Math.min(ch, audio.numberOfChannels - 1));
      const dst = out.getChannelData(ch);
      const s0 = Math.floor(start * audio.sampleRate);
      // 先拷到临时数组，便于用尾部交叉淡化头部
      const tmp = new Float32Array(len);
      let mean = 0;
      for (let i = 0; i < len; i++) { tmp[i] = srcCh[s0 + i] || 0; mean += tmp[i]; }
      mean /= len;
      for (let i = 0; i < len; i++) tmp[i] -= mean;
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        const a = Math.sin(t * Math.PI * 0.5);
        const b = Math.cos(t * Math.PI * 0.5);
        tmp[i] = tmp[i] * a + tmp[len - fade + i] * b;
      }
      // 裁掉已被混入头部的尾部，循环点数值连续
      dst.set(tmp.subarray(0, trimmedLen));
    }
    if (this.customSrc) {
      try { this.customSrc.stop(); } catch { /* ignore */ }
      this.customSrc.disconnect();
    }
    const src = ctx.createBufferSource();
    src.buffer = out;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 18000;
    src.connect(lp).connect(gain).connect(this.noiseBus);
    src.start();
    gain.gain.setTargetAtTime(0.55, ctx.currentTime, 1.2);
    // 合成床让位
    this.bedGain.gain.setTargetAtTime(0.12, ctx.currentTime, 1.0);
    this.customSrc = src;
    this.customBed = { name: file.name || '真实录音', duration: out.duration };
    return this.customBed;
  }

  clearCustomBed() {
    if (this.customSrc) {
      try { this.customSrc.stop(); } catch { /* ignore */ }
      this.customSrc.disconnect();
      this.customSrc = null;
    }
    this.customBed = null;
    if (this.built) this.bedGain.gain.setTargetAtTime(0.32, this.ctx.currentTime, 0.8);
  }

  destroy() {
    clearInterval(this.timer);
    if (!this.built) return;
    try { this.bedSrc.stop(); this.bodySrc.stop(); this.airSrc.stop(); this.texSrc.stop(); } catch { /* ignore */ }
    this.lfo.stop();
    this.texLfo.stop();
    this.ctx.close?.();
  }
}

function brightnessCurve(warmth) {
  // 暖 → 低频更厚；冷 → 高频更通透
  return 1.15 - warmth * 0.55;
}

/** tanh 软限幅曲线，保证输出峰值不超过 1 */
function makeSoftClipCurve() {
  const n = 2048;
  const curve = new Float32Array(n);
  const k = 1.7;
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(k * x) / norm;
  }
  return curve;
}

/** 导出：把当前参数渲染为 12s 离线音频，用于自检与「导出声景」 */
export async function renderOffline({ scene, music, params, seconds = 12, sampleRate = 48000 }) {
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new OfflineCtx(2, Math.floor(seconds * sampleRate), sampleRate);
  const engine = new AudioEngine(ctx);
  engine.build();
  engine.setScene(scene, music);
  engine.setParams(params);
  engine.playing = true;
  engine.noiseBus.gain.value = 0.55;
  engine.musicBus.gain.value = 0.45;
  engine.primeOffline(seconds);
  const buffer = await ctx.startRendering();
  return { buffer, engine };
}
