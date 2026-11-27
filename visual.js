/**
 * 动态画面引擎（WebGL2）
 * 11 种形态：水墨 / 流体 / 光斑 / 水光 / 森林 / 雨幕 / 烟 / 火星 / 极光 / 丝绸 / 海平线
 * 画面由冷暖、厚重、明暗、流动、密度实时驱动，并与声景同源。
 */
const VS = `#version 300 es
out vec2 vUv;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform vec2 uRes;
uniform float uTime;
uniform int uMode;
uniform vec3 uBg, uMid, uAcc, uHi;
uniform float uWarm, uWeight, uBright, uFlow, uDensity, uScale, uSoft, uSeed;

float hash21(vec2 p){
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = rot * p * 2.02;
    a *= 0.5;
  }
  return v;
}
mat2 rot2(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

void main(){
  vec2 uv = vUv;
  vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0) * uScale;
  float t = uTime * (0.5 + uFlow * 1.3);
  float seed = uSeed;

  vec3 col = mix(uBg, uMid, smoothstep(1.1, 0.05, length(uv - 0.5)));
  col += (uWarm - 0.5) * vec3(0.07, 0.025, -0.035);
  col *= 0.9 + uBright * 0.18;

  if (uMode == 0) {
    // 水墨 / 粉墨
    vec2 q = p * 1.15 + vec2(0.0, -t * 0.03);
    float w = fbm(q * 1.4 + vec2(seed, t * 0.05));
    float n1 = fbm(q + w * 0.7 + vec2(t * 0.02, 0.0));
    float n2 = fbm(q * 2.2 - n1 * 0.9 + vec2(0.0, t * 0.04));
    float ink = smoothstep(0.32, 0.78, n1 * 0.8 + n2 * 0.45);
    float rim = smoothstep(0.48, 0.54, abs(n1 - 0.5)) * (1.0 - smoothstep(0.54, 0.6, abs(n1 - 0.5)));
    col = mix(col, uMid * 1.35, ink * 0.7);
    col = mix(col, uHi, pow(ink, 3.0) * (0.12 + uBright * 0.14));
    col += uAcc * rim * 0.08;
    // 宣纸纤维
    float grain = noise(uv * uRes * 0.55 + seed) * 0.5 + noise(uv * uRes * 0.13) * 0.5;
    col += (grain - 0.5) * 0.035 * (1.0 - uSoft * 0.5);
  } else if (uMode == 1) {
    // 流体
    vec2 q = p;
    q.x += sin(q.y * 2.2 + t * 0.5) * 0.22;
    q.y += cos(q.x * 1.7 - t * 0.35) * 0.12;
    float f = fbm(q * 1.3 + vec2(t * 0.07, -t * 0.05));
    float bands = sin((q.y * 3.4 + f * 2.6 - t * 0.16) * 3.14159);
    float sheen = pow(max(0.0, bands), 7.0);
    col = mix(col, uAcc * 0.85, 0.22 + f * 0.25);
    col += uHi * sheen * (0.22 + uBright * 0.3);
    col = mix(col, uBg, smoothstep(0.1, 0.9, length(p)) * 0.25);
  } else if (uMode == 2) {
    // 光斑 / 花雾
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float sc = 3.2 + fi * 2.4 + uDensity * 3.0;
      vec2 g = p * sc + vec2(seed * 3.1 + fi * 5.0, -t * (0.06 + fi * 0.025));
      vec2 cell = floor(g);
      vec2 f = fract(g) - 0.5;
      float h = hash21(cell + fi * 7.7);
      vec2 off = vec2(hash21(cell + 1.3), hash21(cell + 4.2)) - 0.5;
      float r = 0.1 + 0.24 * h;
      float d = length(f - off * 0.75);
      float m = smoothstep(r, r * 0.15, d);
      float tw = 0.65 + 0.35 * sin(t * 0.6 + h * 20.0);
      vec3 tint = mix(uAcc, uHi, h * 0.8);
      col += tint * m * (0.1 + uBright * 0.08) * tw / (1.0 + fi * 0.6);
    }
    col = mix(col, uMid, smoothstep(0.0, 1.0, length(p)) * 0.15);
  } else if (uMode == 3) {
    // 水光
    vec2 q = p * 1.9;
    float n = fbm(q * 1.1 + vec2(t * 0.04, seed));
    vec2 w = q + vec2(n, fbm(q * 0.7 - t * 0.03)) * 0.55;
    float line = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float s = sin(w.x * (2.4 + fi * 0.8) + t * (0.3 + fi * 0.1)) + sin(w.y * (3.0 - fi * 0.4) - t * 0.26);
      line += pow(1.0 - abs(s) * 0.5, 8.0);
    }
    col = mix(col, uMid * 1.2, 0.25 + n * 0.2);
    col += uHi * line * (0.08 + uBright * 0.16);
    col = mix(col, uBg, smoothstep(0.5, 1.4, length(p)) * 0.35);
  } else if (uMode == 4) {
    // 森林
    vec2 q = p;
    float fog = fbm(vec2(q.x * 1.4, q.y * 1.8 - t * 0.02));
    float trunks = 0.0;
    for (int i = 0; i < 8; i++) {
      float fi = float(i);
      float x = -1.15 + fi * 0.32 + 0.09 * sin(fi * 3.7 + seed);
      float w = 0.014 + 0.026 * hash21(vec2(fi, 2.0));
      float d = abs(q.x - x - 0.035 * sin(q.y * 1.6 + fi * 2.0));
      float m = smoothstep(w, w * 0.25, d);
      m *= smoothstep(-0.55, 0.1, q.y + 0.3 * hash21(vec2(fi, 3.0)));
      trunks = max(trunks, m);
    }
    col = mix(col, uBg * 0.55, trunks * 0.72);
    col = mix(col, uMid * 1.55, fog * 0.34);
    float ground = exp(-abs(q.y + 0.55) * 2.4);
    col += uMid * ground * 0.28;
    float shaft = pow(max(0.0, sin(q.x * 2.6 + fog * 3.2 + seed)), 6.0) * smoothstep(-0.4, 0.9, q.y);
    col += uAcc * shaft * (0.12 + uBright * 0.18) * (1.0 - uWeight * 0.4);
    col += uAcc * trunks * 0.045;
    col = mix(col, uBg, smoothstep(0.55, 1.5, length(p)) * 0.3);
  } else if (uMode == 5) {
    // 雨幕 / 雨窗
    float fogg = fbm(p * 1.2 + vec2(0.0, t * 0.04));
    col = mix(col, uMid * 0.9, fogg * 0.22);
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      vec2 g = p * vec2(16.0 + fi * 9.0, 2.6 + fi * 1.4) + vec2(seed * 2.0 + fi * 3.0, -t * (1.6 + fi * 0.7));
      vec2 cell = floor(g);
      vec2 f = fract(g);
      float h = hash21(cell + fi * 11.0);
      float x = 0.15 + 0.7 * h;
      float line = smoothstep(0.035, 0.0, abs(f.x - x)) * smoothstep(0.0, 0.25, f.y) * smoothstep(1.0, 0.55, f.y);
      col += uHi * line * (0.18 + uBright * 0.12) / (1.0 + fi);
    }
    // 玻璃上的水珠
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      vec2 g = p * (7.0 + fi * 5.0) + vec2(seed, -t * 0.2);
      vec2 cell = floor(g);
      vec2 f = fract(g) - 0.5;
      float h = hash21(cell + fi * 4.0);
      float d = length(f - (vec2(hash21(cell + 2.0), hash21(cell + 5.0)) - 0.5) * 0.7);
      float r = 0.06 + 0.08 * h;
      float drop = smoothstep(r, r * 0.3, d);
      col += uHi * drop * 0.12;
    }
  } else if (uMode == 6) {
    // 烟 / 香篆
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      vec2 q = p * vec2(1.1 + fi * 0.4, 0.55);
      q.x += 0.38 * sin(q.y * 3.4 + t * 0.6 + fi * 2.0);
      float n = fbm(q * vec2(1.2, 1.0) + vec2(seed, -t * 0.25 + fi));
      float wisps = smoothstep(0.35, 0.8, n) * smoothstep(0.0, 0.4, uv.y) * smoothstep(1.0, 0.35, uv.y);
      col += mix(uAcc, uHi, 0.45) * wisps * 0.18 / (1.0 + fi);
      col = mix(col, uMid, wisps * 0.12);
    }
    float ember = exp(-pow((uv.x - 0.5) * 4.0, 2.0)) * exp(-uv.y * 5.5);
    col += uAcc * ember * 0.25 * (1.0 + uWarm);
  } else if (uMode == 7) {
    // 火星 / 篝火
    float fireGlow = exp(-pow((uv.x - 0.5) * 3.2, 2.0)) * exp(-uv.y * 4.0);
    col += uAcc * fireGlow * 0.38;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      vec2 g = p * (4.5 + fi * 2.5) + vec2(seed * 4.0, -t * (0.35 + fi * 0.18));
      vec2 cell = floor(g);
      vec2 f = fract(g) - 0.5;
      float h = hash21(cell + fi * 6.0);
      vec2 off = vec2(hash21(cell + 1.1), hash21(cell + 2.2)) - 0.5;
      float d = length(f - off * 0.8);
      float glow = exp(-d * (14.0 + fi * 6.0));
      float life = 0.6 + 0.4 * sin(t * 1.3 + h * 12.0);
      col += mix(uAcc, uHi, h) * glow * 0.22 * life / (1.0 + fi);
    }
    col += (hash21(uv * uRes) - 0.5) * 0.02;
  } else if (uMode == 8) {
    // 极光
    vec2 sg = floor(uv * vec2(uRes.x / uRes.y, 1.0) * 230.0 + seed);
    float sh = hash21(sg);
    float star = smoothstep(0.9972, 1.0, sh) * (0.35 + 0.65 * hash21(sg + 3.1));
    col += uHi * star * 0.45;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float y0 = 0.05 + 0.22 * sin(p.x * (1.1 + fi * 0.35) + t * 0.14 + fi * 1.7);
      float width = 0.08 + 0.055 * fi;
      float band = exp(-abs(p.y - y0) / width);
      float stripe = 0.35 + 0.65 * pow(max(0.0, sin(p.x * (16.0 + fi * 5.0) + fbm(p * 1.4 + t * 0.1) * 5.0)), 3.0);
      float curtain = pow(max(0.0, sin(p.x * (42.0 + fi * 12.0) + fbm(p * 2.0 + t * 0.12) * 7.0)), 8.0);
      vec3 tint = mix(vec3(0.16, 0.58, 0.52), uAcc, 0.62);
      col += mix(tint, uHi, fi * 0.25) * band * (stripe * 0.28 + curtain * 0.18) / (1.0 + fi * 0.5);
    }
    col = mix(col, uMid * 0.8, smoothstep(0.7, 0.0, p.y + 0.4) * 0.12);
  } else if (uMode == 9) {
    // 丝绸
    float f = fbm(vec2(p.x * 1.8 + p.y * 1.4, p.y * 2.6 - t * 0.08));
    float folds = sin((p.y * 4.2 + f * 3.4 - t * 0.14) * 3.14159);
    float sheen = pow(max(0.0, folds), 8.0) * 0.55 + pow(max(0.0, -folds), 10.0) * 0.18;
    col = mix(col, uAcc, 0.16 + f * 0.22);
    col += uHi * sheen * (0.18 + uBright * 0.22);
    float edge = smoothstep(0.75, 1.35, length(p));
    col = mix(col, uBg * 0.7, edge * 0.35);
  } else {
    // 海平线
    float horizon = 0.02 + 0.015 * sin(t * 0.3);
    float y = uv.y - 0.5;
    if (y < horizon) {
      // 海面：横向波纹 + 近岸碎光，避免竖条纹
      float depth = horizon - y;
      float ripple = fbm(vec2(uv.x * 3.2, depth * 9.0 - t * 0.12));
      float wave = sin(uv.x * 42.0 + depth * 26.0 + ripple * 7.0 + t * 0.85) * 0.5 + 0.5;
      float crest = pow(wave, 14.0) * smoothstep(0.0, 0.2, depth);
      float far = exp(-depth * 2.6);
      col = mix(col, uMid * 0.5, smoothstep(0.0, 0.32, depth) * 0.62);
      col += uHi * crest * (0.10 + uBright * 0.16) * far;
      col += uAcc * exp(-depth * 14.0) * 0.09;
    } else {
      float sun = exp(-length((uv - vec2(0.5, 0.52)) * vec2(1.0, 1.6)) * 5.5);
      col += uAcc * sun * 0.28;
      float haze = exp(-(y - horizon) * 9.0);
      col = mix(col, uHi * 0.6, haze * (0.1 + uBright * 0.12));
    }
  }

  // 统一：柔光、暗角、极轻颗粒
  col = pow(max(col, 0.0), vec3(0.93));
  float vig = smoothstep(0.95, 0.25, length(uv - 0.5));
  col *= 0.72 + vig * 0.38;
  col = mix(col, uHi, 0.015 * uBright);
  col += (hash21(uv * uRes + uTime) - 0.5) * 0.012;
  fragColor = vec4(max(col, 0.0), 1.0);
}`;

export class VisualEngine {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.ok = false;
    this.reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.params = { warmth: 0.4, weight: 0.5, bright: 0.5, flow: 0.5, density: 0.5 };
    this.target = { ...this.params };
    this.scene = opts.scene || null;
    this.time = 0;
    this.last = performance.now();
    this.palette = {
      bg: [0.02, 0.03, 0.04],
      mid: [0.15, 0.2, 0.2],
      acc: [0.5, 0.7, 0.65],
      hi: [0.9, 1, 0.98],
    };
    this.paletteTarget = { ...this.palette };
    if (!this.gl) return;
    this.#init();
  }

  #init() {
    const gl = this.gl;
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.error('shader', gl.getShaderInfoLog(sh));
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, VS);
    const fs = compile(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('link', gl.getProgramInfoLog(prog));
      return;
    }
    this.prog = prog;
    gl.useProgram(prog);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.u = {};
    for (const name of ['uRes', 'uTime', 'uMode', 'uBg', 'uMid', 'uAcc', 'uHi', 'uWarm', 'uWeight', 'uBright', 'uFlow', 'uDensity', 'uScale', 'uSoft', 'uSeed']) {
      this.u[name] = gl.getUniformLocation(prog, name);
    }
    this.ok = true;
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.canvas);
    if (this.scene) this.setScene(this.scene);
  }

  resize() {
    if (!this.gl) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(2, Math.round(rect.width * dpr));
    const h = Math.max(2, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.gl.viewport(0, 0, w, h);
    }
  }

  #hexToVec(hex) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  setScene(scene) {
    if (!scene) return;
    this.scene = scene;
    this.paletteTarget = {
      bg: this.#hexToVec(scene.palette[0]),
      mid: this.#hexToVec(scene.palette[1]),
      acc: this.#hexToVec(scene.palette[2]),
      hi: this.#hexToVec(scene.palette[3] || '#ffffff'),
    };
    if (!this.paletteReady) {
      // 首帧直接落到目标色，避免从默认色淡入造成的偏色
      this.palette = {
        bg: [...this.paletteTarget.bg],
        mid: [...this.paletteTarget.mid],
        acc: [...this.paletteTarget.acc],
        hi: [...this.paletteTarget.hi],
      };
      this.paletteReady = true;
    }
    this.baseFlow = scene.flow ?? 0.5;
    this.baseDensity = scene.density ?? 0.5;
    this.scale = scene.scale ?? 1;
    this.soft = scene.softness ?? 0.6;
    this.seed = (scene.id || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0) % 97;
  }

  setParams(p = {}) {
    Object.assign(this.target, p);
  }

  pause() { this.paused = true; }
  resume() { this.paused = false; this.last = performance.now(); }

  loop(now) {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016);
    this.last = now;
    if (!this.ok || this.paused || document.hidden) return;

    const k = 1 - Math.exp(-dt * 2.4);
    for (const key of Object.keys(this.target)) {
      this.params[key] += (this.target[key] - this.params[key]) * k;
    }
    for (const key of ['bg', 'mid', 'acc', 'hi']) {
      const a = this.palette[key], b = this.paletteTarget[key];
      for (let i = 0; i < 3; i++) a[i] += (b[i] - a[i]) * k;
    }
    this.time += dt * (this.reduced ? 0.35 : 1) * (0.75 + this.params.flow * 0.7);

    const gl = this.gl;
    const { warmth, weight, bright, flow, density } = this.params;
    gl.useProgram(this.prog);
    gl.uniform2f(this.u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.u.uTime, this.time);
    gl.uniform1i(this.u.uMode, this.modeIndex(this.scene?.mode || 'ink'));
    gl.uniform3fv(this.u.uBg, this.palette.bg);
    gl.uniform3fv(this.u.uMid, this.palette.mid);
    gl.uniform3fv(this.u.uAcc, this.palette.acc);
    gl.uniform3fv(this.u.uHi, this.palette.hi);
    gl.uniform1f(this.u.uWarm, warmth);
    gl.uniform1f(this.u.uWeight, weight);
    gl.uniform1f(this.u.uBright, bright);
    gl.uniform1f(this.u.uFlow, flow);
    gl.uniform1f(this.u.uDensity, density);
    gl.uniform1f(this.u.uScale, this.scale || 1);
    gl.uniform1f(this.u.uSoft, this.soft ?? 0.6);
    gl.uniform1f(this.u.uSeed, this.seed || 0);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  modeIndex(mode) {
    return {
      ink: 0, fluid: 1, bokeh: 2, caustic: 3, forest: 4, rain: 5,
      smoke: 6, ember: 7, aurora: 8, silk: 9, salt: 10,
    }[mode] ?? 0;
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
  }
}

/** 无 WebGL2 时的 CSS 兜底 */
export function mountFallback(el, scene) {
  el.classList.add('visual-fallback');
  el.style.setProperty('--bg', scene?.palette?.[0] || '#0a0a0a');
  el.style.setProperty('--mid', scene?.palette?.[1] || '#333');
  el.style.setProperty('--acc', scene?.palette?.[2] || '#c8a06a');
}
