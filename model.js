/**
 * 香调解构与通感映射引擎（本地可解释模型）
 * 输入：前/中/后调香原料 + 浓度 → 冷暖、厚重、明暗、甜度、扩散、留香曲线、香型匹配
 * 同一套参数可复现（无随机），便于品牌端做参数码与商品映射。
 */
import {
  NOTES, NOTE_LIST, SCENTS, SCENT_BY_ID, PRODUCTS, PRODUCT_BY_SCENT,
  CONCENTRATIONS, SCENES, FAMILIES, SCALES,
} from './data.js';
import { clamp, lerp, smoothstep, hashString, b64urlEncode, b64urlDecode, mulberry32 } from './util.js';

/* ------------------------------------------------------------------ */
/* 香原料解析                                                          */
/* ------------------------------------------------------------------ */

const ALIAS_INDEX = (() => {
  const map = new Map();
  for (const note of NOTE_LIST) {
    map.set(note.id, note.id);
    for (const a of note.aliases) map.set(a.toLowerCase(), note.id);
  }
  // 常见中文写法
  map.set('香柠檬', 'bergamot');
  map.set('甜橙', 'orange');
  map.set('橘', 'mandarin');
  map.set('广藿', 'patchouli');
  map.set('岩兰草', 'vetiver');
  map.set('零陵香', 'tonka');
  map.set('顿加豆', 'tonka');
  map.set('苏合香', 'benzoin');
  map.set('龙涎香', 'ambergris');
  map.set('橡木苔', 'moss');
  map.set('香根', 'vetiver');
  return map;
})();

const FAMILY_HINTS = [
  { re: /柑橘|citrus/i, family: 'fresh', seeds: ['bergamot', 'lemon', 'orange'] },
  { re: /绿意|绿叶|植物|green/i, family: 'fresh', seeds: ['galbanum', 'fig-leaf', 'violet-leaf'] },
  { re: /水生|海洋|海风|aquatic/i, family: 'fresh', seeds: ['sea-salt', 'seaweed', 'ambergris'] },
  { re: /茶|tea/i, family: 'fresh', seeds: ['white-tea', 'oolong', 'green-tea'] },
  { re: /白花|white floral/i, family: 'floral', seeds: ['gardenia', 'jasmine', 'tuberose'] },
  { re: /花香|floral/i, family: 'floral', seeds: ['rose', 'jasmine', 'iris'] },
  { re: /玫瑰|rose/i, family: 'floral', seeds: ['rose', 'geranium', 'patchouli'] },
  { re: /粉感|鸢尾|iris|powdery/i, family: 'floral', seeds: ['orris', 'iris', 'mimosa'] },
  { re: /东方|琥珀|oriental|amber/i, family: 'oriental', seeds: ['amber', 'labdanum', 'vanilla'] },
  { re: /焚香|树脂|乳香|incense|resin/i, family: 'oriental', seeds: ['frankincense', 'incense', 'myrrh'] },
  { re: /皮革|leather/i, family: 'oriental', seeds: ['leather', 'saffron', 'musk'] },
  { re: /木质|木香|wood/i, family: 'woody', seeds: ['cedar', 'sandalwood', 'vetiver'] },
  { re: /苔|moss/i, family: 'woody', seeds: ['moss', 'soil', 'patchouli'] },
  { re: /烟熏|篝火|smoky/i, family: 'woody', seeds: ['smoke', 'birch-tar', 'guaiac'] },
  { re: /美食|甜食|gourmand|香草/i, family: 'oriental', seeds: ['vanilla', 'tonka', 'honey'] },
];

const TOKEN_SPLIT = /[，,、;；/|·+＋\s]+/;
const MULTIWORD_ALIASES = [...ALIAS_INDEX.entries()]
  .filter(([alias]) => alias.includes(' '))
  .sort((a, b) => b[0].length - a[0].length);
const LABELS = [
  { key: 'top', re: /(前调|头调|top\s*notes?|top)/i },
  { key: 'heart', re: /(中调|心调|heart\s*notes?|middle\s*notes?|heart|middle)/i },
  { key: 'base', re: /(后调|尾调|基调|底调|base\s*notes?|dry\s*down|base)/i },
];

function matchToken(raw) {
  const token = raw.trim().toLowerCase().replace(/[()（）\[\]【】]/g, '');
  if (!token) return null;
  if (ALIAS_INDEX.has(token)) return ALIAS_INDEX.get(token);
  // 包含匹配：取最长别名，避免「玫瑰」命中「玫瑰木」
  let best = null;
  for (const [alias, id] of ALIAS_INDEX) {
    if (alias.length >= 2 && (token.includes(alias) || alias.includes(token))) {
      if (!best || alias.length > best.alias.length) best = { alias, id };
    }
  }
  return best ? best.id : null;
}

/** 解析自由文本：支持「前调：佛手柑、海盐 / 中调：橙花 / 后调：白麝香」 */
export function parseNoteText(text = '') {
  const out = { top: [], heart: [], base: [], unknown: [], hints: [], structured: false };
  const clean = String(text).replace(/[：:]/g, ' ').trim();
  if (!clean) return out;

  const positions = [];
  for (const label of LABELS) {
    const re = new RegExp(label.re.source, 'gi');
    let m;
    while ((m = re.exec(clean))) positions.push({ key: label.key, start: m.index, end: m.index + m[0].length });
  }
  positions.sort((a, b) => a.start - b.start);

  if (positions.length) {
    out.structured = true;
    // 标签前的文本按自动分配处理
    const preamble = clean.slice(0, positions[0].start);
    if (preamble.trim()) assignTokens(preamble, null, out);
    for (let i = 0; i < positions.length; i++) {
      const body = clean.slice(positions[i].end, positions[i + 1]?.start ?? clean.length);
      assignTokens(body, positions[i].key, out);
    }
  } else {
    assignTokens(clean, null, out);
  }
  out.top = [...new Set(out.top)];
  out.heart = [...new Set(out.heart)];
  out.base = [...new Set(out.base)];
  out.unknown = [...new Set(out.unknown)];
  out.hints = [...new Set(out.hints)];
  return out;
}

function assignTokens(chunk, phase, out) {
  let prepared = chunk.toLowerCase();
  for (const [alias, id] of MULTIWORD_ALIASES) {
    if (prepared.includes(alias)) prepared = prepared.split(alias).join(` ${id} `);
  }
  for (const token of prepared.split(TOKEN_SPLIT)) {
    if (!token) continue;
    const id = matchToken(token);
    if (id) {
      const note = NOTES[id];
      const p = phase || autoPhase(note);
      out[p].push(id);
      continue;
    }
    let hinted = false;
    for (const hint of FAMILY_HINTS) {
      if (hint.re.test(token)) {
        out.hints.push(hint.family);
        for (const seed of hint.seeds) out[phase || autoPhase(NOTES[seed])].push(seed);
        hinted = true;
        break;
      }
    }
    if (!hinted) {
      if (/[\p{L}\p{N}]/u.test(token) && token.length >= 1 && token.length <= 12) out.unknown.push(token);
    }
  }
}

function autoPhase(note) {
  if (note.volatility >= 0.62) return 'top';
  if (note.volatility >= 0.32) return 'heart';
  return 'base';
}

/* ------------------------------------------------------------------ */
/* 解构                                                                */
/* ------------------------------------------------------------------ */

function phaseAverage(ids, key) {
  if (!ids.length) return null;
  let sum = 0, wsum = 0;
  for (const id of ids) {
    const n = NOTES[id];
    if (!n) continue;
    const w = 0.4 + n.power;
    sum += n[key] * w;
    wsum += w;
  }
  return wsum ? sum / wsum : null;
}

function combine(parts) {
  let sum = 0, wsum = 0;
  for (const [value, weight] of parts) {
    if (value == null || weight <= 0) continue;
    sum += value * weight;
    wsum += weight;
  }
  return wsum ? sum / wsum : 0;
}

const PHASE_WEIGHTS = { top: 0.28, heart: 0.4, base: 0.32 };

export function analyze(input = {}) {
  const concentration = CONCENTRATIONS.find((c) => c.id === input.concentration) || CONCENTRATIONS[2];
  let top = [...(input.top || [])];
  let heart = [...(input.heart || [])];
  let base = [...(input.base || [])];
  let unknown = [];
  let hints = [];

  if ((!top.length && !heart.length && !base.length) && input.text) {
    const parsed = parseNoteText(input.text);
    top = parsed.top; heart = parsed.heart; base = parsed.base;
    unknown = parsed.unknown; hints = parsed.hints;
  }

  const fallback = !top.length && !heart.length && !base.length;
  if (fallback) {
    const s = SCENT_BY_ID['cedar-fog'];
    top = [...s.notes.top]; heart = [...s.notes.heart]; base = [...s.notes.base];
  }

  const uniq = (a) => [...new Set(a)].filter((id) => NOTES[id]);
  top = uniq(top); heart = uniq(heart); base = uniq(base);

  const wTop = top.length ? PHASE_WEIGHTS.top : 0;
  const wHeart = heart.length ? PHASE_WEIGHTS.heart : 0;
  const wBase = base.length ? PHASE_WEIGHTS.base : 0;
  const wsum = wTop + wHeart + wBase || 1;
  const pw = { top: wTop / wsum, heart: wHeart / wsum, base: wBase / wsum };

  const warmth = combine([[phaseAverage(top, 'warmth'), pw.top], [phaseAverage(heart, 'warmth'), pw.heart], [phaseAverage(base, 'warmth'), pw.base]]);
  const weight = combine([[phaseAverage(top, 'weight'), pw.top], [phaseAverage(heart, 'weight'), pw.heart], [phaseAverage(base, 'weight'), pw.base]]);
  const bright = combine([[phaseAverage(top, 'bright'), pw.top], [phaseAverage(heart, 'bright'), pw.heart], [phaseAverage(base, 'bright'), pw.base]]);
  const sweet = combine([[phaseAverage(top, 'sweet'), pw.top], [phaseAverage(heart, 'sweet'), pw.heart], [phaseAverage(base, 'sweet'), pw.base]]);
  const fixative = phaseAverage(base, 'fixative') ?? 0.35;
  const topPower = phaseAverage(top, 'power') ?? 0.45;
  const volHeart = phaseAverage(heart, 'volatility') ?? 0.5;

  // 浓度对感官与留香的影响
  const concShift = concentration.factor - 1;
  const warmthAdj = clamp(warmth + concShift * 0.06);
  const weightAdj = clamp(weight + concShift * 0.09);
  const brightAdj = clamp(bright - concShift * 0.04);
  const sweetAdj = clamp(sweet + concShift * 0.02);

  const diffusion = clamp(
    0.28 + topPower * 0.5 + (concentration.diffusion - 1) * 0.45 - weightAdj * 0.22 + (fallback ? 0 : 0.02),
    0.08, 0.96,
  );

  const longevity = clamp(
    (2.2 + fixative * 4.3 + weightAdj * 1.3) * concentration.factor,
    1.2, 16,
  );
  const intensity = clamp(0.35 + topPower * 0.35 + (concentration.factor - 0.55) * 0.22 + weightAdj * 0.18, 0.2, 1);

  const profile = {
    id: 'custom',
    name: '',
    family: 'fresh',
    concentration,
    notes: { top, heart, base },
    noteObjects: { top: top.map((id) => NOTES[id]), heart: heart.map((id) => NOTES[id]), base: base.map((id) => NOTES[id]) },
    metrics: {
      warmth: warmthAdj,
      weight: weightAdj,
      bright: brightAdj,
      sweet: sweetAdj,
      diffusion,
      longevity,
      intensity,
    },
    params: { warmth: warmthAdj, weight: weightAdj, bright: brightAdj, flow: clamp(0.25 + diffusion * 0.5), density: clamp(0.3 + weightAdj * 0.5) },
    unknown,
    hints,
    fallback,
    structured: Boolean(input.text && /前调|中调|后调|top|heart|base/i.test(input.text)),
  };

  const familyScores = scoreFamilies(profile);
  profile.familyScores = familyScores;
  const best = familyScores[0];
  profile.match = best;
  profile.confidence = clamp(0.42 + best.score * 0.34 + (unknown.length ? -0.03 * Math.min(3, unknown.length) : 0.04), 0.3, 0.98);
  profile.name = autoName(top, heart, base);
  profile.family = best.scent.family;
  profile.scene = best.scent.scene;
  profile.music = best.scent.music;

  // 如果配方与官方香型完全一致，使用编辑校准值，避免「点一下 AI 拆解，数字就变」
  const exact = findExactScent(profile.notes);
  if (exact) {
    const f = concentration.factor / 1.15;
    const t = exact.traits;
    Object.assign(profile.metrics, {
      warmth: t.warmth,
      weight: t.weight,
      bright: t.bright,
      sweet: t.sweet,
      diffusion: t.diffusion,
      longevity: clamp(t.longevity * f, 1.2, 16),
      intensity: clamp(0.35 + t.diffusion * 0.35 + t.weight * 0.3, 0.2, 1),
    });
    profile.params = {
      warmth: t.warmth,
      weight: t.weight,
      bright: t.bright,
      flow: clamp(0.22 + t.diffusion * 0.62),
      density: clamp(0.24 + t.weight * 0.58),
    };
    profile.match = { scent: exact, score: 1, overlap: 1 };
    profile.name = exact.name;
    profile.family = exact.family;
    profile.scene = exact.scene;
    profile.music = exact.music;
    profile.official = exact;
    profile.confidence = 0.96;
  }

  profile.curve = buildCurve(profile, 160);
  profile.narration = narrate(profile);
  profile.tags = deriveTags(profile);
  profile.code = shareCode(profile);
  profile.claim = claimCode(profile);
  return profile;
}

function sameNoteSet(a, b) {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}

function findExactScent(notes) {
  const all = [...notes.top, ...notes.heart, ...notes.base];
  return SCENTS.find((s) => sameNoteSet(all, [...s.notes.top, ...s.notes.heart, ...s.notes.base])) || null;
}

function autoName(top, heart, base) {
  const pick = (ids) => ids.map((id) => NOTES[id]?.zh).filter(Boolean);
  const t = pick(top), h = pick(heart), b = pick(base);
  if (t.length && h.length) return `${t[0]}与${h[0]}`;
  if (t.length && b.length) return `${t[0]}·${b[0]}`;
  if (h.length) return `${h[0]}习作`;
  return '未命名配方';
}

function scoreFamilies(profile) {
  const m = profile.metrics;
  const myFamilies = new Set([...profile.notes.top, ...profile.notes.heart, ...profile.notes.base].map((id) => NOTES[id]?.family).filter(Boolean));
  const all = [...profile.notes.top, ...profile.notes.heart, ...profile.notes.base];

  return SCENTS.map((scent) => {
    const t = scent.traits;
    const dist = Math.hypot(
      (m.warmth - t.warmth) * 1.5,
      (m.weight - t.weight) * 1.3,
      (m.bright - t.bright) * 0.9,
      (m.sweet - t.sweet) * 0.7,
      (m.diffusion - t.diffusion) * 0.8,
    );
    const traitScore = Math.exp(-dist * 1.45);

    const scentNotes = new Set([...scent.notes.top, ...scent.notes.heart, ...scent.notes.base].filter((id) => NOTES[id]));
    const overlap = all.filter((id) => scentNotes.has(id)).length;
    const overlapScore = 1 - Math.exp(-overlap * 0.75);

    const scentFamilies = new Set([...scentNotes].map((id) => NOTES[id].family));
    let famIntersect = 0;
    for (const f of myFamilies) if (scentFamilies.has(f)) famIntersect++;
    const famScore = myFamilies.size ? famIntersect / Math.max(2, myFamilies.size) : 0;

    const score = clamp(traitScore * 0.55 + overlapScore * 0.3 + famScore * 0.15);
    return { scent, score, overlap, dist };
  }).sort((a, b) => b.score - a.score);
}

/* ------------------------------------------------------------------ */
/* 留香曲线                                                            */
/* ------------------------------------------------------------------ */

function buildCurve(profile, samples) {
  const { top, heart, base } = profile.notes;
  const L = profile.metrics.longevity;
  const volTop = phaseAverage(top, 'volatility') ?? 0.8;
  const volHeart = phaseAverage(heart, 'volatility') ?? 0.5;
  const fixBase = phaseAverage(base, 'fixative') ?? 0.6;
  const tauTop = 0.14 + 0.16 * (1 - volTop);
  const tauHeart = 1.0 + 1.8 * (1 - volHeart) + fixBase * 1.4;
  const tauBase = 1.8 + L * 0.5;
  const riseHeart = 0.22 + 0.18 * (1 - volHeart);
  const riseBase = 0.8 + 0.5 * fixBase;

  const raw = [];
  let peak = 0;
  for (let i = 0; i < samples; i++) {
    const t = (i / (samples - 1)) * L * 1.18;
    let v = 0;
    if (top.length) v += 1.0 * (1 - Math.exp(-t / 0.045)) * Math.exp(-t / tauTop);
    if (heart.length) v += 0.82 * (1 - Math.exp(-t / riseHeart)) * Math.exp(-t / tauHeart);
    if (base.length) v += 0.72 * (1 - Math.exp(-t / riseBase)) * Math.exp(-t / tauBase);
    v *= 1 - smoothstep(L * 0.86, L * 1.12, t);
    v = Math.max(0, v);
    raw.push({ t, v });
    peak = Math.max(peak, v);
  }
  return raw.map(({ t, v }) => ({ t, v: v / (peak || 1) }));
}

export function curveValueAt(profile, hours) {
  const pts = profile.curve;
  if (!pts?.length) return 0;
  const t = clamp(hours, 0, pts[pts.length - 1].t);
  const idx = (t / pts[pts.length - 1].t) * (pts.length - 1);
  const i0 = Math.floor(idx);
  const i1 = Math.min(pts.length - 1, i0 + 1);
  return lerp(pts[i0].v, pts[i1].v, idx - i0);
}

export function curvePeakTime(profile) {
  return profile.curve.reduce((best, p) => (p.v > best.v ? p : best), profile.curve[0])?.t ?? 0;
}

/** 阶段切片：前调 / 中调 / 后调，用于竖向色带 */
export function phaseSegments(profile) {
  const L = profile.metrics.longevity;
  const topEnd = Math.min(0.35, L * 0.12);
  const heartEnd = Math.min(Math.max(2.4, L * 0.5), L * 0.82);
  return [
    { key: 'top', from: 0, to: topEnd, label: '前调', color: '#e8c569' },
    { key: 'heart', from: topEnd, to: heartEnd, label: '中调', color: '#d98fac' },
    { key: 'base', from: heartEnd, to: L, label: '后调', color: '#9a7b5a' },
  ];
}

/* ------------------------------------------------------------------ */
/* 文案 / 标签                                                         */
/* ------------------------------------------------------------------ */

function warmthWord(v) { return v > 0.6 ? '偏暖' : v < 0.4 ? '偏冷' : '冷暖居中'; }
function weightWord(v) { return v > 0.66 ? '厚重' : v < 0.38 ? '轻盈' : '中等厚度'; }
function diffWord(v) { return v > 0.72 ? '高扩散' : v < 0.46 ? '贴肤' : '适度扩散'; }

function narrate(p) {
  const m = p.metrics;
  const topZh = p.notes.top.slice(0, 2).map((id) => NOTES[id].zh).join('、') || '明亮前调';
  const heartZh = p.notes.heart.slice(0, 2).map((id) => NOTES[id].zh).join('、') || '中段';
  const baseZh = p.notes.base.slice(0, 2).map((id) => NOTES[id].zh).join('、') || '基底';
  const peak = curvePeakTime(p);

  const lines = [
    {
      key: 'temperature',
      label: '冷暖',
      text: `${topZh}把开场温度定在 ${(m.warmth * 100).toFixed(0)}/100（${warmthWord(m.warmth)}）${m.warmth > 0.6 ? '，树脂与香草在中后段继续加温' : m.warmth < 0.4 ? '，水汽与绿意让气味保持凉爽' : ''}。`,
    },
    {
      key: 'body',
      label: '厚重',
      text: `基底以${baseZh}收束，厚度 ${(m.weight * 100).toFixed(0)}/100（${weightWord(m.weight)}），${m.weight > 0.66 ? '适合低温、夜晚与少量喷涂' : m.weight < 0.38 ? '适合夏天、通勤与高频补喷' : '四季均可，室内更稳'}。`,
    },
    {
      key: 'curve',
      label: '留香',
      text: `${p.concentration.zh}（${p.concentration.pct}）下，投射在 ${Math.round(peak * 60)} 分钟达到峰值，曲线在 ${(m.longevity).toFixed(1)} 小时附近收尾；中调${heartZh}负责 ${(peak).toFixed(1)}–${Math.min(m.longevity, peak + m.longevity * 0.45).toFixed(1)} 小时的主体。`,
    },
    {
      key: 'sillage',
      label: '扩散',
      text: `${diffWord(m.diffusion)}：${m.diffusion > 0.72 ? '一米内可被察觉，适合社交距离' : m.diffusion < 0.46 ? '需要靠近才能闻到，适合办公室与亲密距离' : '半米左右自然可闻'}。`,
    },
    {
      key: 'match',
      label: '归类',
      text: `最接近「${p.match.scent.name}」（${FAMILIES[p.match.scent.family].zh}调，相似度 ${(p.match.score * 100).toFixed(0)}%），已自动匹配声景「${SCENES[p.match.scent.scene]?.name || ''}」。`,
    },
  ];
  return lines;
}

function deriveTags(p) {
  const m = p.metrics;
  const tags = new Set();
  if (!p.official && p.match?.scent && p.match.score > 0.55) tags.add(`近似·${p.match.scent.name}`);
  if (m.warmth > 0.62) tags.add('暖调'); else if (m.warmth < 0.38) tags.add('冷感');
  if (m.weight > 0.66) tags.add('浓郁'); else if (m.weight < 0.38) tags.add('清透');
  if (m.bright > 0.68) tags.add('明亮');
  if (m.sweet > 0.66) tags.add('甜感');
  if (m.diffusion < 0.46) tags.add('贴肤');
  if (m.diffusion > 0.72) tags.add('高扩散');
  if (m.longevity > 9) tags.add('长留香');
  for (const id of p.notes.base) {
    if (['amber', 'vanilla', 'leather', 'musk'].includes(id)) tags.add('夜色');
    if (['cedar', 'sandalwood', 'vetiver', 'moss'].includes(id)) tags.add('木质');
  }
  return [...tags].slice(0, 6);
}

/* ------------------------------------------------------------------ */
/* 参数码 / 分享                                                        */
/* ------------------------------------------------------------------ */

export function shareCode(profile) {
  const payload = {
    s: profile.match?.scent.id || 'custom',
    c: profile.concentration.id,
    t: profile.notes.top.slice(0, 4),
    h: profile.notes.heart.slice(0, 4),
    b: profile.notes.base.slice(0, 4),
  };
  return b64urlEncode(JSON.stringify(payload));
}

export function decodeShareCode(code) {
  try {
    const raw = JSON.parse(b64urlDecode(code));
    if (!raw || !Array.isArray(raw.t)) return null;
    return {
      scentId: raw.s,
      concentration: raw.c,
      top: raw.t, heart: raw.h || [], base: raw.b || [],
    };
  } catch { return null; }
}

export function claimCode(profile) {
  const seed = hashString(JSON.stringify([profile.notes, profile.concentration.id]));
  const rand = mulberry32(seed);
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let body = '';
  for (let i = 0; i < 6; i++) body += alphabet[Math.floor(rand() * alphabet.length)];
  const check = alphabet[(seed + body.charCodeAt(0)) % alphabet.length];
  return `SX-${body.slice(0, 3)}-${body.slice(3)}${check}`;
}

/* ------------------------------------------------------------------ */
/* AI 智选：商品推荐                                                    */
/* ------------------------------------------------------------------ */

export function recommend(profile, catalog = PRODUCTS, limit = 3) {
  const m = profile.metrics;
  const rows = catalog.map((product) => {
    const scent = SCENT_BY_ID[product.scentId];
    if (!scent) return null;
    const t = scent.traits;
    const dist = Math.hypot(
      (m.warmth - t.warmth) * 1.6,
      (m.weight - t.weight) * 1.3,
      (m.bright - t.bright) * 0.9,
      (m.sweet - t.sweet) * 0.7,
      (m.diffusion - t.diffusion) * 0.7,
    );
    const concMatch = product.conc === profile.concentration.id ? 1 : 0.75;
    const sameScent = product.scentId === profile.match?.scent?.id;
    const score = clamp(sameScent ? 0.98 : Math.exp(-dist * 1.3) * concMatch);
    const overlap = [...scent.notes.top, ...scent.notes.heart, ...scent.notes.base]
      .filter((id) => [...profile.notes.top, ...profile.notes.heart, ...profile.notes.base].includes(id));
    const reason = sameScent
      ? `与你被判定的「${scent.name}」同香型，浓度${CONCENTRATIONS.find((c) => c.id === product.conc)?.zh || ''}可直接对照。`
      : overlap.length
        ? `与你配方共享 ${[...new Set(overlap)].slice(0, 3).map((id) => NOTES[id].zh).join('、')}，浓度同为${CONCENTRATIONS.find((c) => c.id === product.conc)?.zh || ''}。`
        : `在${FAMILIES[scent.family].zh}调中与你的 ${(m.warmth * 100).toFixed(0)} 暖度 / ${(m.weight * 100).toFixed(0)} 厚度最接近。`;
    return { product, scent, score, reason };
  }).filter(Boolean).sort((a, b) => b.score - a.score);
  return rows.slice(0, limit);
}

/* ------------------------------------------------------------------ */
/* 反推：图片 / 音乐                                                   */
/* ------------------------------------------------------------------ */

export function matchMetrics(metrics, limit = 4) {
  return SCENTS.map((scent) => {
    const t = scent.traits;
    const dist = Math.hypot(
      (metrics.warmth - t.warmth) * 1.5,
      (metrics.weight - t.weight) * 1.2,
      (metrics.bright - t.bright) * 0.9,
      ((metrics.sweet ?? 0.4) - t.sweet) * 0.6,
    );
    return { scent, score: clamp(Math.exp(-dist * 1.5)), dist };
  }).sort((a, b) => b.score - a.score).slice(0, limit);
}

export function imageToProfile(features) {
  const { hue = 0, sat = 0.4, val = 0.6, warmthRatio = 0.5, contrast = 0.3 } = features;
  const warm = clamp(warmthRatio * 0.8 + sat * 0.25 + (val < 0.45 ? 0.12 : 0), 0.05, 0.95);
  const weight = clamp(0.25 + (1 - val) * 0.45 + contrast * 0.3, 0.1, 0.95);
  const bright = clamp(0.3 + val * 0.55 + sat * 0.18, 0.1, 0.98);
  const sweet = clamp(0.2 + sat * 0.5 + (hue > 300 || hue < 40 ? 0.15 : 0), 0.1, 0.95);
  const metrics = { warmth: warm, weight, bright, sweet, diffusion: clamp(0.4 + bright * 0.3) };
  const matches = matchMetrics(metrics, 4);
  return {
    metrics,
    matches,
    best: matches[0],
    narration: `画面主色相 ${Math.round(hue)}°、明度 ${(val * 100).toFixed(0)}%、饱和 ${(sat * 100).toFixed(0)}%，整体${warm > 0.58 ? '偏暖、材质感强' : '偏冷、空气感强'}。据此更接近${FAMILIES[matches[0].scent.family].zh}调「${matches[0].scent.name}」。`,
  };
}

export function audioToProfile(features) {
  const { bpm = 90, centroid = 0.5, rms = 0.2, minor = false, energy = 0.4, percussive = 0.4 } = features;
  const bright = clamp(centroid * 1.1);
  const weight = clamp(0.25 + (1 - centroid) * 0.5 + energy * 0.25);
  const warm = clamp(0.35 + (1 - centroid) * 0.3 + (minor ? 0.12 : -0.05) + energy * 0.15);
  const sweet = clamp(0.3 + (minor ? 0 : 0.16) + (1 - percussive) * 0.12);
  const metrics = {
    warmth: warm, weight, bright, sweet,
    diffusion: clamp(0.35 + percussive * 0.3 + bright * 0.2),
  };
  const matches = matchMetrics(metrics, 4);
  return {
    metrics,
    matches,
    best: matches[0],
    narration: `音乐 ${Math.round(bpm)} BPM、${minor ? '小调' : '大调'}、亮度 ${(centroid * 100).toFixed(0)}/100、能量 ${(energy * 100).toFixed(0)}/100，${bpm > 105 ? '节奏推动感强' : bpm < 70 ? '速度舒缓' : '速度居中'}。更贴近${FAMILIES[matches[0].scent.family].zh}调「${matches[0].scent.name}」。`,
  };
}

/* ------------------------------------------------------------------ */
/* 香型 → 现场参数                                                      */
/* ------------------------------------------------------------------ */

export function profileFromScent(scentId, concentrationId = 'edp') {
  const scent = SCENT_BY_ID[scentId] || SCENTS[0];
  const profile = analyze({
    top: scent.notes.top,
    heart: scent.notes.heart,
    base: scent.notes.base,
    concentration: concentrationId,
  });
  profile.id = scent.id;
  profile.name = scent.name;
  profile.family = scent.family;
  profile.match = { scent, score: 1, overlap: 1 };
  profile.confidence = 0.96;
  profile.scene = scent.scene;
  profile.music = scent.music;
  profile.official = scent;
  return profile;
}

export function sceneFor(profile, sceneId) {
  const id = sceneId || profile.scene;
  return SCENES[id] || SCENES['cedar-fog'];
}

export function scaleNotes(root, scaleName, octave = 0) {
  const scale = SCALES[scaleName] || SCALES.major;
  return scale.map((s) => root + s + octave * 12);
}

export function noteFamilyColor(family) {
  return {
    citrus: '#e8c569', green: '#8fbe7a', aquatic: '#7fc4cf', tea: '#b7a880',
    floral: '#d98fac', resin: '#c98b3a', wood: '#9a7b5a', spice: '#c46a4a',
    gourmand: '#d9a05b', musk: '#b9b3a8', leather: '#8a5a44',
  }[family] || '#b9b3a8';
}

export { PHASE_WEIGHTS };
