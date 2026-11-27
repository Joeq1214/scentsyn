/**
 * 反向推断：图片 / 音乐 → 香调倾向
 * 图片：主色、明度、饱和度、冷暖占比、对比度、边缘密度 → 感官参数
 * 音乐：BPM、频谱质心、调式、能量、打击感 → 感官参数
 * 在线视觉模型由 ai.js 提供增强，本地分析始终可用（离线/隐私模式）。
 */
import { clamp, rgbToHsl, rgbToHex } from './util.js';

/* ------------------------------------------------------------------ */
/* 图片                                                                */
/* ------------------------------------------------------------------ */

export async function analyzeImageFile(file) {
  const size = 84;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  // 优先用 createImageBitmap：解码在后台线程，且先缩到 320px，手机大图更快
  if (typeof createImageBitmap === 'function') {
    let bitmap = null;
    try {
      bitmap = await createImageBitmap(file, { resizeWidth: 320, resizeHeight: 320, resizeQuality: 'medium' });
    } catch { /* 旧 Safari 不支持 resize，走 Image 兜底 */ }
    if (bitmap) {
      ctx.drawImage(bitmap, 0, 0, size, size);
      bitmap.close?.();
      const { data } = ctx.getImageData(0, 0, size, size);
      return analyzeImagePixels(data, size, size);
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('图片解码失败：请换 JPG / PNG（HEIC 可能不被浏览器支持）'));
      el.src = url;
    });
    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    return analyzeImagePixels(data, size, size);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function analyzeImagePixels(data, width, height) {
  const buckets = new Map();
  let rSum = 0, gSum = 0, bSum = 0;
  let lumSum = 0, lumSq = 0;
  let satSum = 0, valSum = 0;
  let warmWeight = 0, coolWeight = 0, weightSum = 0;
  let hueX = 0, hueY = 0;
  const lum = new Float32Array(width * height);

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    rSum += r; gSum += g; bSum += b;
    const [h, s, l] = rgbToHsl(r, g, b);
    satSum += s; valSum += Math.max(r, g, b) / 255;
    const L = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    lum[p] = L;
    lumSum += L; lumSq += L * L;
    const hueRad = (h * Math.PI) / 180;
    hueX += Math.cos(hueRad) * (0.2 + s);
    hueY += Math.sin(hueRad) * (0.2 + s);
    const w = 0.15 + s;
    if ((h >= 330 || h <= 60) && s > 0.12) warmWeight += w;
    else if (h >= 150 && h <= 270) coolWeight += w;
    weightSum += w;

    const key = `${r >> 4}-${g >> 4}-${b >> 4}`;
    const entry = buckets.get(key);
    if (entry) { entry.n++; entry.r += r; entry.g += g; entry.b += b; }
    else buckets.set(key, { n: 1, r, g, b });
  }

  const palette = [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, 6)
    .map((e) => rgbToHex(e.r / e.n, e.g / e.n, e.b / e.n));

  const avgLum = lumSum / (width * height);
  const contrast = Math.sqrt(Math.max(0, lumSq / (width * height) - avgLum * avgLum));
  let edge = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const gx = Math.abs(lum[i + 1] - lum[i - 1]);
      const gy = Math.abs(lum[i + width] - lum[i - width]);
      edge += gx + gy;
    }
  }
  edge /= (width - 2) * (height - 2);

  let hue = (Math.atan2(hueY, hueX) * 180) / Math.PI;
  if (hue < 0) hue += 360;
  const sat = satSum / (width * height);
  const val = avgLum;

  return {
    palette,
    hue,
    sat,
    val,
    contrast: clamp(contrast * 2.2),
    edge: clamp(edge * 6),
    warmthRatio: clamp(warmWeight / Math.max(1, warmWeight + coolWeight), 0.05, 0.95),
    avgRgb: [rSum / (width * height), gSum / (width * height), bSum / (width * height)].map((v) => Math.round(v)),
  };
}

export function colorName(hex) {
  const [h, s, l] = rgbToHsl(...hexToRgbLocal(hex));
  if (l < 0.12) return '近黑';
  if (s < 0.08) return l > 0.8 ? '月白' : l > 0.5 ? '灰' : '炭';
  if (h < 15 || h >= 345) return l > 0.6 ? '浅绯' : '绛红';
  if (h < 40) return l > 0.65 ? '杏' : '赭';
  if (h < 65) return l > 0.6 ? '蜜金' : '琥珀';
  if (h < 95) return '橄榄';
  if (h < 150) return l > 0.55 ? '苔绿' : '松绿';
  if (h < 185) return '青';
  if (h < 215) return l > 0.7 ? '雾蓝' : '海蓝';
  if (h < 260) return '靛';
  if (h < 300) return '紫';
  if (h < 330) return '品红';
  return '玫瑰';
}

function hexToRgbLocal(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/* ------------------------------------------------------------------ */
/* 音乐                                                                */
/* ------------------------------------------------------------------ */

let sharedCtx = null;
export function getAnalysisContext() {
  if (!sharedCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    sharedCtx = new Ctx();
  }
  return sharedCtx;
}

export async function analyzeAudioFile(file) {
  const ctx = getAnalysisContext();
  if (ctx.state === 'suspended') ctx.resume().catch(() => { /* 解码不依赖 running */ });
  const arrayBuffer = await file.arrayBuffer();
  const audio = await new Promise((resolve, reject) => {
    const p = ctx.decodeAudioData(arrayBuffer.slice(0), resolve, reject);
    if (p?.then) p.then(resolve, reject);
  });
  return analyzeAudioBuffer(audio);
}

export function analyzeAudioBuffer(audio) {
  const srcRate = audio.sampleRate;
  const maxSeconds = 45;
  const maxSamples = Math.min(audio.length, Math.floor(srcRate * maxSeconds));
  const channels = Math.min(2, audio.numberOfChannels);
  const mono = new Float32Array(maxSamples);
  for (let ch = 0; ch < channels; ch++) {
    const data = audio.getChannelData(ch);
    for (let i = 0; i < maxSamples; i++) mono[i] += data[i] / channels;
  }

  // 简单降采样到 ~22050，降低 FFT 计算量
  const targetRate = 22050;
  const factor = Math.max(1, Math.floor(srcRate / targetRate));
  const ds = new Float32Array(Math.floor(maxSamples / factor));
  for (let i = 0; i < ds.length; i++) {
    let sum = 0;
    for (let j = 0; j < factor; j++) sum += mono[i * factor + j] || 0;
    ds[i] = sum / factor;
  }

  const N = 2048;
  const hop = 1024;
  const frames = Math.max(1, Math.floor((ds.length - N) / hop));
  const window = new Float32Array(N);
  for (let i = 0; i < N; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));

  const chroma = new Float32Array(12);
  let centroidSum = 0, magSum = 0, rmsSum = 0;
  const flux = new Float32Array(frames);
  const highFlux = new Float32Array(frames);
  let prevMag = null;

  for (let f = 0; f < frames; f++) {
    const re = new Float32Array(N);
    const im = new Float32Array(N);
    let rms = 0;
    for (let i = 0; i < N; i++) {
      const s = ds[f * hop + i] || 0;
      re[i] = s * window[i];
      rms += s * s;
    }
    rmsSum += Math.sqrt(rms / N);
    fft(re, im);
    const mags = new Float32Array(N / 2);
    let frameMag = 0;
    let centroid = 0;
    let hf = 0;
    for (let k = 1; k < N / 2; k++) {
      const mag = Math.hypot(re[k], im[k]);
      mags[k] = mag;
      frameMag += mag;
      const freq = (k * (srcRate / factor)) / N;
      centroid += freq * mag;
      if (freq > 3500) hf += mag;
      if (mag > 1e-5) {
        const midi = 69 + 12 * Math.log2(freq / 440);
        if (midi > 24 && midi < 108) {
          const pc = ((Math.round(midi) % 12) + 12) % 12;
          chroma[pc] += mag;
        }
      }
    }
    centroidSum += frameMag > 0 ? centroid / frameMag : 0;
    magSum += frameMag;
    if (prevMag) {
      let diff = 0, hdiff = 0;
      for (let k = 1; k < N / 2; k++) {
        const d = mags[k] - prevMag[k];
        if (d > 0) {
          diff += d;
          if (k > (3500 / (srcRate / factor)) * N) hdiff += d;
        }
      }
      flux[f] = diff;
      highFlux[f] = hdiff;
    }
    prevMag = mags;
  }

  const centroidHz = centroidSum / frames;
  const nyquist = (srcRate / factor) / 2;
  const centroid = clamp(centroidHz / nyquist * 1.6);
  const rms = clamp((rmsSum / frames) * 3.2);
  const energy = clamp(rms * 1.3 + 0.1);

  // BPM：起音包络自相关
  const frameRate = (srcRate / factor) / hop;
  let meanFlux = 0;
  for (const v of flux) meanFlux += v;
  meanFlux /= frames;
  const onset = new Float32Array(frames);
  for (let i = 0; i < frames; i++) onset[i] = Math.max(0, flux[i] - meanFlux);
  let bestLag = 0, bestScore = 0;
  const minLag = Math.floor(frameRate * 60 / 190);
  const maxLag = Math.floor(frameRate * 60 / 55);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let score = 0;
    for (let i = 0; i + lag < frames; i++) score += onset[i] * onset[i + lag];
    score /= frames;
    if (score > bestScore) { bestScore = score; bestLag = lag; }
  }
  let bpm = bestLag ? (60 * frameRate) / bestLag : 0;
  while (bpm > 190) bpm /= 2;
  while (bpm && bpm < 55) bpm *= 2;
  if (!bpm || bpm < 40) bpm = 88;

  // 调式：Krumhansl 轮廓相关
  const majorProfile = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const minorProfile = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const normalized = normalizeChroma(chroma);
  let bestMode = 'major', bestCorr = -2, bestRoot = 0;
  for (let root = 0; root < 12; root++) {
    for (const [mode, prof] of [['major', majorProfile], ['minor', minorProfile]]) {
      const corr = correlate(normalized, prof, root);
      if (corr > bestCorr) { bestCorr = corr; bestMode = mode; bestRoot = root; }
    }
  }
  const keyNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  let hfSum = 0;
  for (const v of highFlux) hfSum += v;
  const percussive = clamp(hfSum / Math.max(1, magSum) * 3 + (centroid > 0.55 ? 0.15 : 0));

  const peaks = [];
  const peakCount = 160;
  const step = Math.max(1, Math.floor(ds.length / peakCount));
  for (let i = 0; i < peakCount; i++) {
    let peak = 0;
    for (let j = 0; j < step; j++) peak = Math.max(peak, Math.abs(ds[i * step + j] || 0));
    peaks.push(peak);
  }

  return {
    bpm: Math.round(bpm),
    centroid,
    centroidHz: Math.round(centroidHz),
    rms,
    energy,
    minor: bestMode === 'minor',
    mode: bestMode,
    key: keyNames[bestRoot],
    percussive,
    duration: audio.duration,
    peaks,
    chroma: [...chroma],
  };
}

function normalizeChroma(chroma) {
  const max = Math.max(...chroma, 1e-6);
  return chroma.map((v) => v / max);
}

function correlate(chroma, profile, root) {
  let sum = 0;
  let a2 = 0, b2 = 0;
  for (let i = 0; i < 12; i++) {
    const a = chroma[(i + root) % 12];
    const b = profile[i];
    sum += a * b; a2 += a * a; b2 += b * b;
  }
  return sum / Math.sqrt(a2 * b2 || 1);
}

/** 迭代基 2 FFT（原地） */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang), wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1, curIm = 0;
      for (let j = 0; j < len / 2; j++) {
        const uRe = re[i + j], uIm = im[i + j];
        const vRe = re[i + j + len / 2] * curRe - im[i + j + len / 2] * curIm;
        const vIm = re[i + j + len / 2] * curIm + im[i + j + len / 2] * curRe;
        re[i + j] = uRe + vRe; im[i + j] = uIm + vIm;
        re[i + j + len / 2] = uRe - vRe; im[i + j + len / 2] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}
