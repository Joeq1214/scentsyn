/** SVG 图表：五维雷达 + 留香曲线 */
import { clamp, formatTime } from './util.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};

const AXES = [
  { key: 'warmth', label: '冷暖', lo: '冷', hi: '暖' },
  { key: 'weight', label: '厚重', lo: '轻', hi: '沉' },
  { key: 'bright', label: '明暗', lo: '暗', hi: '亮' },
  { key: 'sweet', label: '甜度', lo: '干', hi: '甜' },
  { key: 'diffusion', label: '扩散', lo: '贴肤', hi: '扩散' },
];

export function renderRadar(container, metrics, opts = {}) {
  const size = 260;
  const cx = size / 2;
  const cy = size / 2 + 4;
  const R = 84;
  const svg = el('svg', { viewBox: `0 0 ${size} ${size}`, class: 'radar', role: 'img', 'aria-label': '五维香气雷达图' });

  // 网格
  for (let ring = 1; ring <= 4; ring++) {
    const r = (R * ring) / 4;
    const pts = AXES.map((_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / AXES.length;
      return `${cx + Math.cos(a) * r},${cy + Math.sin(a) * r}`;
    }).join(' ');
    svg.appendChild(el('polygon', { points: pts, class: 'radar-grid', 'fill-opacity': ring === 4 ? 0.35 : 0 }));
  }
  AXES.forEach((axis, i) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / AXES.length;
    svg.appendChild(el('line', {
      x1: cx, y1: cy,
      x2: cx + Math.cos(a) * R, y2: cy + Math.sin(a) * R,
      class: 'radar-axis',
    }));
    const lx = cx + Math.cos(a) * (R + 24);
    const ly = cy + Math.sin(a) * (R + 24);
    const text = el('text', {
      x: lx, y: ly + 4, 'text-anchor': 'middle', class: 'radar-label',
    });
    text.textContent = axis.label;
    svg.appendChild(text);
    const val = el('text', {
      x: lx, y: ly + 17, 'text-anchor': 'middle', class: 'radar-value',
    });
    val.textContent = axis.lo;
    val.style.opacity = 0.35;
    svg.appendChild(val);
  });

  const polygon = el('polygon', { class: 'radar-poly' });
  svg.appendChild(polygon);
  const dots = AXES.map(() => {
    const c = el('circle', { r: 2.6, class: 'radar-dot' });
    svg.appendChild(c);
    return c;
  });
  container.replaceChildren(svg);

  const target = AXES.map((a) => clamp(metrics[a.key] ?? 0));
  const current = (container._radar || target.map(() => 0.04)).slice();
  let raf;
  const draw = () => {
    const pts = current.map((v, i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / AXES.length;
      const r = R * clamp(v, 0.03, 1);
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    });
    polygon.setAttribute('points', pts.map((p) => p.join(',')).join(' '));
    pts.forEach(([x, y], i) => {
      dots[i].setAttribute('cx', x);
      dots[i].setAttribute('cy', y);
    });
    let moving = false;
    for (let i = 0; i < current.length; i++) {
      const d = target[i] - current[i];
      if (Math.abs(d) > 0.002) { current[i] += d * 0.16; moving = true; }
    }
    if (moving) raf = requestAnimationFrame(draw);
  };
  cancelAnimationFrame(container._radarRaf);
  draw();
  container._radar = current;
  container._radarRaf = raf;
}

export function renderCurve(container, profile) {
  const W = 760;
  const H = 250;
  const pad = { l: 42, r: 16, t: 28, b: 34 };
  const maxT = Math.max(1.5, profile.metrics.longevity * 1.12);
  const narrow = container.clientWidth > 0 && container.clientWidth < 480;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'curve', role: 'img', 'aria-label': '留香曲线' });

  const defs = el('defs');
  const grad = el('linearGradient', { id: 'curveFill', x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.appendChild(el('stop', { offset: '0%', 'stop-color': '#d8b27a', 'stop-opacity': 0.5 }));
  grad.appendChild(el('stop', { offset: '100%', 'stop-color': '#d8b27a', 'stop-opacity': 0.02 }));
  defs.appendChild(grad);
  const glow = el('filter', { id: 'curveGlow', x: '-20%', y: '-20%', width: '140%', height: '140%' });
  glow.appendChild(el('feGaussianBlur', { stdDeviation: '3', result: 'b' }));
  const merge = el('feMerge');
  merge.appendChild(el('feMergeNode', { in: 'b' }));
  merge.appendChild(el('feMergeNode', { in: 'SourceGraphic' }));
  glow.appendChild(merge);
  defs.appendChild(glow);
  svg.appendChild(defs);

  const x = (t) => pad.l + (t / maxT) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - v) * (H - pad.t - pad.b);

  // 阶段色带
  const segs = [
    { from: 0, to: Math.min(0.35, maxT * 0.12), label: '前调', color: '#e8c569' },
    { from: Math.min(0.35, maxT * 0.12), to: Math.min(Math.max(2.4, maxT * 0.44), maxT), label: '中调', color: '#d98fac' },
    { from: Math.min(Math.max(2.4, maxT * 0.44), maxT), to: maxT, label: '后调', color: '#9a7b5a' },
  ];
  for (const s of segs) {
    svg.appendChild(el('rect', {
      x: x(s.from), y: pad.t, width: Math.max(0, x(s.to) - x(s.from)), height: H - pad.t - pad.b,
      fill: s.color, opacity: 0.055,
    }));
    const text = el('text', { x: (x(s.from) + x(s.to)) / 2, y: narrow ? 14 : pad.t - 4, class: 'curve-phase' });
    text.textContent = s.label;
    svg.appendChild(text);
  }

  // 网格
  for (let i = 0; i <= 4; i++) {
    const v = i / 4;
    svg.appendChild(el('line', { x1: pad.l, y1: y(v), x2: W - pad.r, y2: y(v), class: 'curve-grid' }));
    const t = el('text', { x: pad.l - 8, y: y(v) + 3, 'text-anchor': 'end', class: 'curve-tick' });
    t.textContent = `${Math.round(v * 100)}`;
    svg.appendChild(t);
  }

  const ticks = niceTicks(maxT);
  for (const t of ticks) {
    svg.appendChild(el('line', { x1: x(t), y1: H - pad.b, x2: x(t), y2: H - pad.b + 4, class: 'curve-grid' }));
    const label = el('text', { x: x(t), y: H - pad.b + 17, 'text-anchor': 'middle', class: 'curve-tick' });
    label.textContent = formatTime(t);
    svg.appendChild(label);
  }

  const points = profile.curve.filter((p) => p.t <= maxT);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(2)},${y(p.v).toFixed(2)}`).join(' ');
  const area = `${line} L${x(points[points.length - 1].t)},${y(0)} L${x(0)},${y(0)} Z`;
  svg.appendChild(el('path', { d: area, fill: 'url(#curveFill)' }));
  const path = el('path', { d: line, class: 'curve-line', filter: 'url(#curveGlow)' });
  svg.appendChild(path);

  // 峰值与收尾
  const peak = points.reduce((a, b) => (b.v > a.v ? b : a), points[0]);
  const peakX = x(peak.t), peakY = y(peak.v);
  svg.appendChild(el('circle', { cx: peakX, cy: peakY, r: 3.2, class: 'curve-dot' }));
  const peakLabel = el('text', {
    x: narrow ? clamp(peakX, 90, W - 90) : clamp(peakX, 80, W - 90),
    y: peakY + (narrow ? 26 : 18),
    'text-anchor': 'middle', class: 'curve-anno',
  });
  peakLabel.textContent = narrow ? `峰值 ${formatTime(peak.t)}` : `峰值 ${formatTime(peak.t)} · ${Math.round(peak.v * 100)}%`;
  svg.appendChild(peakLabel);

  svg.appendChild(el('line', {
    x1: x(profile.metrics.longevity), y1: pad.t, x2: x(profile.metrics.longevity), y2: H - pad.b, class: 'curve-end',
  }));
  if (!narrow) {
    const endLabel = el('text', { x: x(profile.metrics.longevity) - 6, y: H - pad.b - 8, 'text-anchor': 'end', class: 'curve-anno' });
    endLabel.textContent = `预计留香 ${profile.metrics.longevity.toFixed(1)}h`;
    svg.appendChild(endLabel);
  }

  container.replaceChildren(svg);
  return svg;
}

function niceTicks(maxT) {
  const candidates = [0.25, 0.5, 1, 2, 3, 4, 6, 8, 10, 12, 16];
  const step = candidates.find((c) => maxT / c <= 6) || 16;
  const out = [];
  for (let t = step; t < maxT; t += step) out.push(t);
  out.push(maxT);
  return out;
}

/** 声景频谱条 */
export function renderSpectrum(container, levels, opts = {}) {
  const bars = levels.length;
  if (container.children.length !== bars) {
    container.replaceChildren(...Array.from({ length: bars }, () => {
      const b = document.createElement('i');
      b.className = 'spec-bar';
      return b;
    }));
  }
  const scale = opts.scale || 1;
  [...container.children].forEach((child, i) => {
    const v = clamp((levels[i] || 0) * scale);
    child.style.transform = `scaleY(${Math.max(0.04, v)})`;
  });
}
