/**
 * 闻见 SCENTSYN — 应用层
 */
import {
  SCENTS, SCENT_BY_ID, SCENES, FAMILIES, NOTES, NOTE_LIST, NOTE_GROUPS,
  CONCENTRATIONS, PRODUCTS, PRODUCT_BY_SCENT, BRAND,
} from './data.js';
import {
  analyze, profileFromScent, parseNoteText, recommend, imageToProfile, audioToProfile,
  shareCode, decodeShareCode, curvePeakTime, noteFamilyColor, matchMetrics,
} from './model.js';
import { clamp, formatPrice, formatTime, escapeHtml, $, $$ } from './util.js';
import { VisualEngine } from './visual.js';
import { AudioEngine, renderOffline } from './audio.js';
import { renderRadar, renderCurve, renderSpectrum } from './charts.js';
import { analyzeImageFile, analyzeAudioFile, colorName } from './reverse.js';
import {
  aiConfig, saveAIConfig, aiEnabled, aiRead, aiVision, aiRecommend, checkAI,
  applyAIReading, dataUrlFromFile, normalizeBaseUrl, listModels, testChat,
} from './ai.js';

/* ------------------------------------------------------------------ */
/* 状态                                                                */
/* ------------------------------------------------------------------ */

const state = {
  profile: null,
  form: { top: [], heart: [], base: [], text: '' },
  concentration: 'edp',
  axes: { warmth: 0.4, weight: 0.5, bright: 0.5, flow: 0.5, density: 0.5 },
  sceneId: 'forest-fog',
  soundOn: false,
  audioReady: false,
  palettePhase: 'heart',
  paletteGroup: 'citrus',
  paletteOpen: false,
  autoJump: true,
  aiPicks: null,
  lastImage: null,
  lastAudio: null,
  jumpTimer: null,
  claimProductId: null,
  claimRedeemed: false,
  chipsDirty: false,
  aiPending: false,
  aiError: null,
};

let audio = null;
let aiServerAvailable = null;
let heroEngine = null;
let stageEngine = null;
let localAnalyzeTimer = null;
let parseTimer = null;
let exampleIndex = 0;

const dom = {};
const cacheDom = () => {
  const ids = [
    'heroCanvas', 'stageCanvas', 'heroScent', 'heroScene', 'heroSpectrum', 'heroTemp', 'heroWeight', 'heroLong', 'heroPanelNote',
    'reading', 'noteInput', 'parseStatus', 'quickNotes', 'topChips', 'heartChips', 'baseChips', 'notePalette',
    'paletteGroups', 'paletteNotes', 'palettePhase', 'paletteClose', 'concControl', 'concHint',
    'analyzeBtn', 'exampleBtn', 'clearBtn', 'aiLine', 'readingFamily', 'readingName', 'readingTagline',
    'confValue', 'readingTags', 'radar', 'metricList', 'pyramid', 'curve', 'curveMeta', 'narration',
    'toSynesthesia', 'claimFromReading', 'copyCode', 'stageName', 'stageScene', 'playBtn', 'noiseVol',
    'musicVol', 'stageSpectrum', 'importAudioBtn', 'exportBtn', 'sceneStrip', 'axesControl', 'paramCode',
    'copyParam', 'copyLink', 'soundState', 'sceneAllBtn', 'sceneGrid', 'sceneModal', 'sceneClose',
    'fullBtn', 'imageDrop', 'imageInput', 'imagePreview', 'imageThumb', 'imagePalette', 'imageAnalysis',
    'audioDrop', 'audioInput', 'audioWaveWrap', 'audioWave', 'audioWaveMeta', 'audioAnalysis',
    'autoJump', 'familyTabs', 'atlasGrid', 'productList', 'aiPickStatus', 'claimCodeInline',
    'claimCopyInline', 'claimBtn', 'aiMode', 'aiBase', 'aiModel', 'aiKey', 'saveAI', 'testAI',
    'aiTestResult', 'aiHealth', 'aiBadge', 'aiBadgeText', 'copyEmbed', 'embedCode', 'claimModal',
    'claimClose', 'claimProduct', 'claimCodeBig', 'claimMeta', 'redeemBtn', 'claimCopyBig', 'claimTitle',
    'soundBtn', 'soundHint', 'toastStack', 'heroListen', 'topbar',
    'fetchModels', 'aiModelSelect', 'aiModelList', 'aiEndpoint', 'aiModeHint', 'testReading',
    'aiReading', 'aiReadingState', 'aiReadingBody',
  ];
  for (const id of ids) dom[id] = document.getElementById(id);
};

/* ------------------------------------------------------------------ */
/* 启动                                                                */
/* ------------------------------------------------------------------ */

async function boot() {
  cacheDom();
  window.__SCENTSYN_BOOTED = true;
  const bootFallback = document.getElementById('bootFallback');
  if (bootFallback) bootFallback.hidden = true;
  bindChrome();
  bindComposer();
  buildAxes();
  bindSynesthesia();
  bindReverse();
  bindBrand();
  buildFamilyTabs();
  setupVisuals();
  setupReveal();
  initAI();

  restoreFromURL();
  if (!state.profile) {
    loadScent('cedar-fog', { silent: true });
  }
  renderAtlas('woody');
  updateEmbedCode();
  idleSpectrum();
  requestAnimationFrame(spectrumLoop);
  document.documentElement.dataset.boot = 'ok';

  // 对外的最小 API：便于品牌页、嵌入方与自动化测试调用
  window.SCENTSYN = {
    version: '1.0.0',
    get state() { return state; },
    get profile() { return state.profile; },
    get audio() { return audio; },
    loadScent,
    setScene,
    analyze: (input) => applyProfile(analyze(input)),
    toast,
    emit,
  };

  const section = new URLSearchParams(location.search).get('section');
  if (section) {
    setTimeout(() => {
      const el = document.getElementById(section);
      if (!el) return;
      document.documentElement.style.scrollBehavior = 'auto';
      window.scrollTo({ top: el.offsetTop - 80, behavior: 'auto' });
      $$('.reveal').forEach((n) => n.classList.add('in'));
    }, 320);
  }
}

function setupVisuals() {
  try {
    heroEngine = new VisualEngine(dom.heroCanvas);
    stageEngine = new VisualEngine(dom.stageCanvas);
  } catch (err) {
    console.warn('visual init failed', err);
  }
  const fallback = (canvas, scene) => {
    canvas.style.display = 'none';
    const parent = canvas.parentElement;
    parent.classList.add('visual-fallback');
    parent.style.setProperty('--bg', scene?.palette?.[0] || '#0a0a0a');
    parent.style.setProperty('--mid', scene?.palette?.[1] || '#222');
    parent.style.setProperty('--acc', scene?.palette?.[2] || '#c8a06a');
  };
  if (!heroEngine?.ok) fallback(dom.heroCanvas, SCENES[state.sceneId]);
  if (!stageEngine?.ok) fallback(dom.stageCanvas, SCENES[state.sceneId]);
}

/* ------------------------------------------------------------------ */
/* 香型加载                                                            */
/* ------------------------------------------------------------------ */

function axesFromProfile(profile) {
  const m = profile.metrics;
  return {
    warmth: clamp(m.warmth),
    weight: clamp(m.weight),
    bright: clamp(m.bright),
    flow: clamp(0.22 + m.diffusion * 0.62),
    density: clamp(0.24 + m.weight * 0.58),
  };
}

function loadScent(id, opts = {}) {
  const scent = SCENT_BY_ID[id];
  if (!scent) return;
  const profile = profileFromScent(id, state.concentration);
  state.form = { top: [...profile.notes.top], heart: [...profile.notes.heart], base: [...profile.notes.base], text: '' };
  state.aiPicks = null;
  state.chipsDirty = false;
  state.aiError = null;
  state.aiPending = false;
  dom.noteInput.value = '';
  applyProfile(profile, { syncForm: true, rerenderComposer: true });
  if (opts.scroll) {
    document.getElementById('synesthesia')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  if (!opts.silent) toast(`已载入 <strong>${scent.name}</strong> · ${SCENES[scent.scene].name}`);
}

function applyProfile(profile, { syncForm = true, rerenderComposer = true, resetScene = true } = {}) {
  state.profile = profile;
  state.concentration = profile.concentration.id;
  if (resetScene || !SCENES[state.sceneId]) state.sceneId = profile.scene;
  state.axes = axesFromProfile(profile);
  if (syncForm) {
    state.form.top = [...profile.notes.top];
    state.form.heart = [...profile.notes.heart];
    state.form.base = [...profile.notes.base];
    state.chipsDirty = false;
  }
  if (rerenderComposer) renderComposer();
  syncAxesUI();
  applyEngines();
  renderReading();
  renderProducts();
  updateSceneStrip();
  updateCode();
  updateHero();
  renderClaimInline();
  emit('scent:change', {
    scentId: profile.match?.scent?.id || profile.id,
    name: profile.name,
    metrics: profile.metrics,
    notes: profile.notes,
    code: profile.claim,
    share: shareCode(profile),
  });
}

function applyEngines() {
  const scene = SCENES[state.sceneId] || SCENES['forest-fog'];
  heroEngine?.setScene(scene);
  stageEngine?.setScene(scene);
  heroEngine?.setParams(state.axes);
  stageEngine?.setParams(state.axes);
  if (audio) {
    audio.setScene(scene, state.profile?.music);
    audio.setParams(state.axes);
  }
}

/* ------------------------------------------------------------------ */
/* 调香台                                                              */
/* ------------------------------------------------------------------ */

const QUICK_NOTES = ['bergamot', 'sea-salt', 'rose', 'iris', 'jasmine', 'vanilla', 'amber', 'cedar', 'patchouli', 'white-musk', 'osmanthus', 'smoke'];

function noteChip(id, phase) {
  const note = NOTES[id];
  if (!note) return '';
  const color = noteFamilyColor(note.family);
  return `<span class="note-chip"><i style="background:${color}"></i>${note.zh}<button data-remove="${phase}:${id}" aria-label="移除${note.zh}">×</button></span>`;
}

function renderComposer() {
  dom.topChips.innerHTML = state.form.top.length ? state.form.top.map((id) => noteChip(id, 'top')).join('') : '<span class="tiny">尚未添加</span>';
  dom.heartChips.innerHTML = state.form.heart.length ? state.form.heart.map((id) => noteChip(id, 'heart')).join('') : '<span class="tiny">尚未添加</span>';
  dom.baseChips.innerHTML = state.form.base.length ? state.form.base.map((id) => noteChip(id, 'base')).join('') : '<span class="tiny">尚未添加</span>';
  dom.quickNotes.innerHTML = QUICK_NOTES.map((id) => `<button data-quick="${id}">+ ${NOTES[id].zh}</button>`).join('');
  renderConcentration();
  renderPalette();
  updateParseStatus();
}

function renderConcentration() {
  dom.concControl.innerHTML = CONCENTRATIONS.map((c) => `
    <button data-conc="${c.id}" class="${c.id === state.concentration ? 'on' : ''}" role="radio" aria-checked="${c.id === state.concentration}">
      <span>${c.zh}</span><small>${c.pct}</small>
    </button>`).join('');
  const c = CONCENTRATIONS.find((x) => x.id === state.concentration);
  dom.concHint.textContent = `${c.zh} ${c.pct} · ${c.note}`;
}

function renderPalette() {
  dom.notePalette.hidden = !state.paletteOpen;
  if (!state.paletteOpen) return;
  dom.palettePhase.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.phase === state.palettePhase));
  dom.paletteGroups.innerHTML = NOTE_GROUPS.map((g) => `<button data-group="${g.id}" class="${g.id === state.paletteGroup ? 'on' : ''}">${g.zh}</button>`).join('');
  const notes = NOTE_LIST.filter((n) => n.family === state.paletteGroup).sort((a, b) => a.zh.localeCompare(b.zh, 'zh'));
  dom.paletteNotes.innerHTML = notes.map((n) => `<button data-palette-note="${n.id}">${n.zh}<em>${n.en}</em></button>`).join('')
    || '<span class="tiny">该组暂无原料</span>';
}

function openPalette(phase) {
  state.palettePhase = phase || state.palettePhase;
  state.paletteOpen = true;
  renderPalette();
  dom.notePalette.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function addNote(id, phase) {
  const note = NOTES[id];
  if (!note) return;
  const p = phase || autoPhaseFor(note);
  if (!state.form[p].includes(id)) state.form[p].push(id);
  state.form.text = dom.noteInput.value;
  state.chipsDirty = true;
  renderComposer();
  queueLocalAnalyze();
}

function autoPhaseFor(note) {
  if (note.volatility >= 0.62) return 'top';
  if (note.volatility >= 0.32) return 'heart';
  return 'base';
}

function removeNote(phase, id) {
  state.form[phase] = state.form[phase].filter((x) => x !== id);
  state.form.text = dom.noteInput.value;
  state.chipsDirty = true;
  renderComposer();
  if (state.form.top.length + state.form.heart.length + state.form.base.length) queueLocalAnalyze();
}

function bindComposer() {
  dom.quickNotes.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-quick]');
    if (btn) addNote(btn.dataset.quick);
  });
  document.querySelector('.phase-list').addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]');
    if (add) { openPalette(add.dataset.add); return; }
    const rm = e.target.closest('[data-remove]');
    if (rm) {
      const [phase, id] = rm.dataset.remove.split(':');
      removeNote(phase, id);
    }
  });
  dom.notePalette.addEventListener('click', (e) => {
    const phaseBtn = e.target.closest('[data-phase]');
    if (phaseBtn) { state.palettePhase = phaseBtn.dataset.phase; renderPalette(); return; }
    const groupBtn = e.target.closest('[data-group]');
    if (groupBtn) { state.paletteGroup = groupBtn.dataset.group; renderPalette(); return; }
    const noteBtn = e.target.closest('[data-palette-note]');
    if (noteBtn) { addNote(noteBtn.dataset.paletteNote, state.palettePhase); return; }
    if (e.target.closest('#paletteClose')) { state.paletteOpen = false; renderPalette(); }
  });
  dom.paletteClose.addEventListener('click', () => { state.paletteOpen = false; renderPalette(); });

  dom.noteInput.addEventListener('input', () => {
    // 首次直接写配方时，清空预置的示例香原料，避免污染
    if (dom.noteInput.value.trim() && !state.chipsDirty
      && (state.form.top.length || state.form.heart.length || state.form.base.length)) {
      state.form.top = [];
      state.form.heart = [];
      state.form.base = [];
      renderComposer();
    }
    clearTimeout(parseTimer);
    parseTimer = setTimeout(updateParseStatus, 180);
  });

  dom.concControl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-conc]');
    if (!btn) return;
    state.concentration = btn.dataset.conc;
    renderConcentration();
    if (state.profile) {
      const p = analyze({ ...state.form, concentration: state.concentration });
      state.aiError = null;
      applyProfile(p, { syncForm: false, rerenderComposer: false, resetScene: false });
    }
  });

  dom.analyzeBtn.addEventListener('click', () => runAnalysis({ withAI: true }));
  dom.exampleBtn.addEventListener('click', () => {
    const examples = [
      '前调 佛手柑、海盐；中调 橙花、鼠尾草；后调 白麝香、雪松',
      '前调 玫瑰、荔枝；中调 天竺葵、紫罗兰；后调 广藿香、琥珀',
      '前调 乳香、黑胡椒；中调 香草、安息香；后调 檀香、麝香',
      '前调 桦木焦油、烟熏；中调 愈创木、雪松；后调 琥珀、皮革',
    ];
    dom.noteInput.value = examples[exampleIndex % examples.length];
    exampleIndex++;
    state.form = { top: [], heart: [], base: [], text: dom.noteInput.value };
    runAnalysis({ withAI: false });
  });
  dom.clearBtn.addEventListener('click', () => {
    state.form = { top: [], heart: [], base: [], text: '' };
    dom.noteInput.value = '';
    renderComposer();
    updateParseStatus();
    toast('已清空配方。添加香原料后点击“AI 拆解”。');
  });

  dom.toSynesthesia.addEventListener('click', () => {
    document.getElementById('synesthesia')?.scrollIntoView({ behavior: 'smooth' });
    if (!state.soundOn) dom.soundHint.hidden = false;
  });
  dom.claimFromReading.addEventListener('click', () => openClaim());
  dom.copyCode.addEventListener('click', () => copyText(state.profile.claim, '参数码已复制'));
}

function updateParseStatus() {
  const text = dom.noteInput.value.trim();
  if (!text) {
    dom.parseStatus.textContent = '支持中文 / 英文香原料';
    return;
  }
  const parsed = parseNoteText(text);
  const count = parsed.top.length + parsed.heart.length + parsed.base.length;
  dom.parseStatus.textContent = count
    ? `已识别 ${count} 味${parsed.unknown.length ? ` · ${parsed.unknown.length} 个词未识别` : ''}`
    : '未识别到香原料，试试「佛手柑」「雪松」';
}

function queueLocalAnalyze() {
  clearTimeout(localAnalyzeTimer);
  localAnalyzeTimer = setTimeout(() => {
    if (!state.profile) return;
    const p = analyze({ top: state.form.top, heart: state.form.heart, base: state.form.base, concentration: state.concentration });
    state.aiError = null;
    applyProfile(p, { syncForm: false, rerenderComposer: false, resetScene: false });
  }, 320);
}

async function runAnalysis({ withAI = false } = {}) {
  const text = dom.noteInput.value.trim();
  const parsed = text ? parseNoteText(text) : { top: [], heart: [], base: [], unknown: [] };
  const top = [...new Set([...state.form.top, ...parsed.top])];
  const heart = [...new Set([...state.form.heart, ...parsed.heart])];
  const base = [...new Set([...state.form.base, ...parsed.base])];
  if (!top.length && !heart.length && !base.length) {
    toast('至少添加或输入一味香原料。');
    return;
  }
  if (parsed.unknown.length) toast(`有 ${parsed.unknown.length} 个词未识别：${parsed.unknown.slice(0, 3).join('、')}`);

  setAnalyzing(true);
  await new Promise((r) => setTimeout(r, 220));
  let profile = analyze({ top, heart, base, concentration: state.concentration, text });
  state.aiPicks = null;
  state.aiError = null;
  state.aiPending = Boolean(withAI && aiEnabled());

  if (state.aiPending) {
    // 先把本地结果和「生成中」状态渲染出来，避免长时间空白
    applyProfile(profile, { syncForm: true, rerenderComposer: true });
    dom.analyzeBtn.innerHTML = '<span class="spark">✦</span> AI 解读中…';
    try {
      const reading = await aiRead(profile);
      applyAIReading(profile, reading);
      try {
        const picks = await aiRecommend(profile, PRODUCTS);
        if (picks?.length) state.aiPicks = picks;
      } catch { /* 商品智选可失败 */ }
      toast('在线 AI 解读已生成');
    } catch (err) {
      state.aiError = formatAIError(err);
      toast(`在线 AI 未生成：${err.message.slice(0, 90)}`, 5200);
    } finally {
      state.aiPending = false;
    }
  }

  applyProfile(profile, { syncForm: true, rerenderComposer: true });
  setAnalyzing(false);
  if (window.innerWidth < 900) {
    dom.reading.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function setAnalyzing(on) {
  dom.analyzeBtn.disabled = on;
  dom.analyzeBtn.innerHTML = on ? '<span class="spark">✦</span> 拆解中…' : '<span class="spark">✦</span> AI 拆解';
}

/* ------------------------------------------------------------------ */
/* 结果阅读                                                            */
/* ------------------------------------------------------------------ */

const METRIC_ROWS = [
  { key: 'warmth', label: '冷暖', lo: '冷', hi: '暖' },
  { key: 'weight', label: '厚重', lo: '轻', hi: '沉' },
  { key: 'bright', label: '明暗', lo: '暗', hi: '亮' },
  { key: 'sweet', label: '甜度', lo: '干', hi: '甜' },
  { key: 'diffusion', label: '扩散', lo: '贴肤', hi: '扩散' },
];

function metricWord(key, v) {
  if (key === 'warmth') return v > 0.6 ? '偏暖' : v < 0.4 ? '偏冷' : '中性';
  if (key === 'weight') return v > 0.66 ? '厚重' : v < 0.38 ? '轻盈' : '中等';
  if (key === 'bright') return v > 0.66 ? '明亮' : v < 0.4 ? '幽暗' : '柔和';
  if (key === 'sweet') return v > 0.66 ? '偏甜' : v < 0.35 ? '干爽' : '微甜';
  return v > 0.72 ? '高扩散' : v < 0.46 ? '贴肤' : '适中';
}

function renderReading() {
  const p = state.profile;
  const scent = p.official || p.match?.scent;
  dom.readingFamily.textContent = `${FAMILIES[p.family].zh}调 · ${FAMILIES[p.family].en}`;
  dom.readingName.textContent = p.name;
  dom.readingTagline.textContent = p.official
    ? (p.official.tagline || '')
    : '由你的香原料组合生成 · 参数可复现';
  dom.confValue.textContent = Math.round((p.match?.score ?? p.confidence) * 100);
  dom.readingTags.innerHTML = (p.tags || []).map((t) => `<span class="tag">${t}</span>`).join('');
  renderRadar(dom.radar, p.metrics);
  dom.metricList.innerHTML = METRIC_ROWS.map((m) => {
    const v = clamp(p.metrics[m.key]);
    return `<div class="metric ${m.key === 'warmth' ? 'warm' : ''}">
      <span class="metric-label">${m.label}</span>
      <div class="metric-bar"><i style="width:${Math.round(v * 100)}%"></i></div>
      <span class="metric-value">${Math.round(v * 100)}</span>
    </div>`;
  }).join('');

  dom.pyramid.innerHTML = [
    ['top', '前调', p.notes.top],
    ['heart', '中调', p.notes.heart],
    ['base', '后调', p.notes.base],
  ].map(([key, label, ids]) => `<div class="pyr-row ${key}">
      <span class="pyr-tag">${label}</span>
      <div class="pyr-notes">${ids.length ? ids.map((id) => `<span>${NOTES[id]?.zh || id}</span>`).join('') : '<span style="opacity:.4">—</span>'}</div>
    </div>`).join('');

  const peak = curvePeakTime(p);
  dom.curveMeta.textContent = `峰值 ${formatTime(peak)} · 预计 ${p.metrics.longevity.toFixed(1)}h`;
  renderCurve(dom.curve, p);

  dom.narration.innerHTML = (p.narration || []).map((n) => `<li><label>${escapeHtml(n.label)}</label><span>${escapeHtml(n.text)}</span></li>`).join('');
  renderAIReading(p);
}

function renderAIReading(profile) {
  if (!dom.aiReading) return;
  dom.aiReading.hidden = false;
  if (state.aiPending) {
    dom.aiReadingState.textContent = '在线 AI · 生成中…';
    dom.aiReadingBody.innerHTML = '<p class="ai-reading-loading">正在让在线模型解读这支香，通常需要 3–15 秒…</p>';
    return;
  }
  if (state.aiError) {
    dom.aiReadingState.textContent = 'AI · 生成失败';
    dom.aiReadingBody.innerHTML = `<p class="ai-reading-error">${escapeHtml(state.aiError)}</p>
      <p class="ai-placeholder">检查「品牌接入 → 在线 AI」后重试；本地参数与曲线不受影响。</p>`;
    return;
  }
  const ai = profile?.ai;
  if (ai) {
    dom.aiReadingState.textContent = `AI · ${aiConfig.model || '在线模型'}`;
    const insights = (ai.insights || []).map((item) => `<li><label>${escapeHtml(item.label || '解读')}</label><span>${escapeHtml(item.text || '')}</span></li>`).join('');
    const tags = (ai.tags || []).map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('');
    dom.aiReadingBody.innerHTML = `
      <div class="ai-reading-title">${escapeHtml(ai.title || profile.name)}</div>
      <p class="ai-reading-summary">${escapeHtml(ai.summary || '')}</p>
      ${insights ? `<ul class="ai-reading-insights">${insights}</ul>` : ''}
      ${ai.curveNote ? `<p class="ai-reading-curve">${escapeHtml(ai.curveNote)}</p>` : ''}
      ${tags ? `<div class="ai-reading-tags">${tags}</div>` : ''}
    `;
    return;
  }
  dom.aiReadingState.textContent = aiEnabled() ? '在线 AI · 未生成' : '本地模型 · 未生成';
  dom.aiReadingBody.innerHTML = `<p class="ai-placeholder">${aiEnabled()
    ? '在线 AI 已开启。点上方「AI 拆解」生成标题、整体解读、分项洞察与留香曲线说明。'
    : '当前为本地模型。到「品牌接入 → 在线 AI」配置接口后，这里会显示 AI 的文字解析。'}</p>`;
}

/* ------------------------------------------------------------------ */
/* 通感台                                                              */
/* ------------------------------------------------------------------ */

const AXES = [
  { key: 'warmth', label: '冷暖', lo: '冷', hi: '暖' },
  { key: 'weight', label: '厚重', lo: '轻', hi: '沉' },
  { key: 'bright', label: '明暗', lo: '暗', hi: '亮' },
  { key: 'flow', label: '流动', lo: '静', hi: '动' },
  { key: 'density', label: '密度', lo: '疏', hi: '密' },
];

function buildAxes() {
  dom.axesControl.innerHTML = AXES.map((a) => `
    <div class="axis">
      <div class="axis-head"><span>${a.label}</span><em id="axisVal-${a.key}">50</em></div>
      <input type="range" id="axis-${a.key}" min="0" max="1" step="0.01" value="0.5" aria-label="${a.label}">
      <div class="axis-scale"><span>${a.lo}</span><span>${a.hi}</span></div>
    </div>`).join('');
  for (const a of AXES) {
    const input = document.getElementById(`axis-${a.key}`);
    input.addEventListener('input', () => {
      state.axes[a.key] = Number(input.value);
      document.getElementById(`axisVal-${a.key}`).textContent = Math.round(state.axes[a.key] * 100);
      heroEngine?.setParams(state.axes);
      stageEngine?.setParams(state.axes);
      audio?.setParams(state.axes);
    });
  }
}

function syncAxesUI() {
  for (const a of AXES) {
    const input = document.getElementById(`axis-${a.key}`);
    const val = document.getElementById(`axisVal-${a.key}`);
    if (!input) continue;
    input.value = state.axes[a.key];
    val.textContent = Math.round(state.axes[a.key] * 100);
  }
}

function bindSynesthesia() {
  dom.playBtn.addEventListener('click', () => toggleSound());
  dom.soundBtn.addEventListener('click', () => toggleSound());
  dom.heroListen.addEventListener('click', async () => {
    if (!state.soundOn) await toggleSound(true);
    document.getElementById('synesthesia')?.scrollIntoView({ behavior: 'smooth' });
  });
  dom.soundHint.addEventListener('click', () => toggleSound(true));

  dom.noiseVol.addEventListener('input', () => audio?.setVolumes({ noise: Number(dom.noiseVol.value) }));
  dom.musicVol.addEventListener('input', () => audio?.setVolumes({ music: Number(dom.musicVol.value) }));

  dom.importAudioBtn.addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'audio/*';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        if (!audio) await ensureAudio();
        const bed = await audio.loadCustomBed(file);
        toast(`已导入真实录音 <strong>${bed.name}</strong> · ${bed.duration.toFixed(1)}s 无缝循环`);
        dom.soundState.textContent = `真实录音 · ${bed.name}`;
      } catch (err) {
        toast(`导入失败：${err.message}`);
      }
    });
    input.click();
  });

  dom.exportBtn.addEventListener('click', exportSoundscape);

  dom.sceneAllBtn.addEventListener('click', openSceneModal);
  dom.sceneClose.addEventListener('click', () => { dom.sceneModal.hidden = true; });
  dom.sceneModal.addEventListener('click', (e) => { if (e.target === dom.sceneModal) dom.sceneModal.hidden = true; });
  dom.fullBtn.addEventListener('click', async () => {
    const stage = document.getElementById('stage');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stage.requestFullscreen();
    } catch {
      toast('当前浏览器不支持全屏');
    }
  });

  dom.copyParam.addEventListener('click', () => copyText(state.profile.claim, '参数码已复制'));
  dom.copyLink.addEventListener('click', copyShareLink);
  dom.autoJump.addEventListener('change', () => { state.autoJump = dom.autoJump.checked; });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      dom.claimModal.hidden = true;
      dom.sceneModal.hidden = true;
    }
    if (e.key === ' ' && e.target === document.body) {
      e.preventDefault();
      toggleSound();
    }
  });
}

async function ensureAudio() {
  if (!audio) {
    audio = new AudioEngine();
    await audio.ensure();
    audio.setScene(SCENES[state.sceneId], state.profile.music);
    audio.setParams(state.axes);
    audio.setVolumes({ noise: Number(dom.noiseVol.value), music: Number(dom.musicVol.value) });
  }
  await audio.start();
  state.soundOn = true;
  state.audioReady = true;
  dom.playBtn.classList.add('playing');
  dom.playBtn.innerHTML = '<span>❚❚</span>';
  dom.soundState.textContent = '声音已开启 · 四轴实时联动';
  dom.soundHint.hidden = true;
  dom.heroSpectrum.classList.remove('idle');
  dom.stageSpectrum.classList.remove('idle');
  dom.heroPanelNote.textContent = 'SCENTSCAPE · 声景播放中';
  dom.heroPanelNote.style.color = 'rgba(200,160,106,.62)';
  dom.soundBtn.classList.add('active');
}

async function toggleSound(forceOn = false) {
  forceOn = forceOn === true;
  if (state.soundOn && !forceOn) {
    audio?.stop(0.6);
    state.soundOn = false;
    dom.playBtn.classList.remove('playing');
    dom.playBtn.innerHTML = '<span>▶</span>';
    dom.soundState.textContent = '已暂停 · 画面继续';
    dom.soundHint.hidden = false;
    dom.heroPanelNote.textContent = 'SOUND OFF · 声景待启动';
    dom.heroPanelNote.style.color = 'rgba(242,234,223,.3)';
    idleSpectrum();
    return;
  }
  try {
    await ensureAudio();
  } catch (err) {
    toast(`无法开启声音：${err.message}`);
  }
}

function updateHero() {
  const p = state.profile;
  const scene = SCENES[state.sceneId];
  dom.heroScent.textContent = p.name;
  const notes = [...new Set([...p.notes.top.slice(0, 1), ...p.notes.heart.slice(0, 1), ...p.notes.base.slice(0, 1)])]
    .map((id) => NOTES[id]?.zh).filter(Boolean).join(' / ');
  dom.heroScene.textContent = `${scene?.name || ''} · ${FAMILIES[p.family].zh}调${notes ? ' · ' + notes : ''}`;
  dom.heroTemp.textContent = `冷暖 ${Math.round(p.metrics.warmth * 100)}`;
  dom.heroWeight.textContent = `厚度 ${Math.round(p.metrics.weight * 100)}`;
  dom.heroLong.textContent = `留香 ${p.metrics.longevity.toFixed(1)}h`;
  dom.stageName.textContent = p.name;
  dom.stageScene.textContent = `${scene?.name || ''} · ${FAMILIES[p.family].zh}`;
}

function setScene(id) {
  const scene = SCENES[id];
  if (!scene) return;
  state.sceneId = id;
  heroEngine?.setScene(scene);
  stageEngine?.setScene(scene);
  audio?.setScene(scene, state.profile?.music);
  dom.stageScene.textContent = `${scene.name} · ${FAMILIES[state.profile.family].zh}`;
  dom.heroScene.textContent = dom.heroScene.textContent.replace(/^[^·]+/, scene.name);
  updateSceneStrip();
}

function updateSceneStrip() {
  const family = state.profile.family;
  const familyScenes = SCENTS.filter((s) => s.family === family).map((s) => s.scene);
  const extras = ['aurora-amber', 'ember-fire', 'rain-glass', 'bokeh-petal'];
  const ids = [...new Set([...familyScenes, ...extras])];
  dom.sceneStrip.innerHTML = ids.map((id) => {
    const s = SCENES[id];
    return `<button class="scene-chip ${id === state.sceneId ? 'on' : ''}" data-scene="${id}">
      <i style="--c:${s.palette[2]}"></i>${s.name}</button>`;
  }).join('');
  dom.sceneStrip.querySelectorAll('[data-scene]').forEach((btn) => {
    btn.addEventListener('click', () => setScene(btn.dataset.scene));
  });
}

function openSceneModal() {
  dom.sceneGrid.innerHTML = Object.values(SCENES).map((s) => `
    <button class="scene-tile ${s.id === state.sceneId ? 'on' : ''}" data-scene="${s.id}">
      <span class="tile-visual" style="background:radial-gradient(120% 140% at 30% 0%, ${s.palette[2]}, ${s.palette[1]} 52%, ${s.palette[0]})"></span>
      <span class="tile-label">${s.name} · ${sceneModeName(s.mode)}</span>
    </button>`).join('');
  dom.sceneGrid.querySelectorAll('[data-scene]').forEach((btn) => {
    btn.addEventListener('click', () => { setScene(btn.dataset.scene); dom.sceneModal.hidden = true; });
  });
  dom.sceneModal.hidden = false;
}

function sceneModeName(mode) {
  return {
    ink: '水墨', fluid: '流体', bokeh: '光斑', caustic: '水光', forest: '森林',
    rain: '雨幕', smoke: '烟', ember: '火星', aurora: '极光', silk: '丝绸', salt: '海平线',
  }[mode] || mode;
}

function updateCode() {
  const p = state.profile;
  dom.paramCode.textContent = p.claim;
  dom.claimCodeInline.textContent = p.claim;
}

async function copyShareLink() {
  const p = state.profile;
  const url = new URL(location.href);
  url.search = '';
  url.searchParams.set('s', p.match?.scent?.id || 'cedar-fog');
  url.searchParams.set('c', p.concentration.id);
  url.searchParams.set('code', shareCode(p));
  await copyText(url.toString(), '分享链接已复制');
}

/* ------------------------------------------------------------------ */
/* 音频导出                                                            */
/* ------------------------------------------------------------------ */

async function exportSoundscape() {
  if (!audio) {
    toast('先开启声音，再导出当前声景');
    return;
  }
  dom.exportBtn.disabled = true;
  dom.exportBtn.textContent = '渲染中…';
  try {
    const { buffer } = await renderOffline({
      scene: SCENES[state.sceneId],
      music: state.profile.music,
      params: state.axes,
      seconds: 12,
    });
    const blob = audioBufferToWav(buffer);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `scentsyn-${state.profile.match?.scent?.id || 'scent'}-12s.wav`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('已导出 12 秒声景（48kHz / 16bit）');
  } catch (err) {
    toast(`导出失败：${err.message}`);
  } finally {
    dom.exportBtn.disabled = false;
    dom.exportBtn.textContent = '导出 12s';
  }
}

function audioBufferToWav(buffer) {
  const numCh = buffer.numberOfChannels;
  const rate = buffer.sampleRate;
  const len = buffer.length;
  const bytes = 44 + len * numCh * 2;
  const ab = new ArrayBuffer(bytes);
  const view = new DataView(ab);
  const writeStr = (offset, str) => { for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, bytes - 8, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, len * numCh * 2, true);
  const channels = [];
  for (let ch = 0; ch < numCh; ch++) channels.push(buffer.getChannelData(ch));
  let offset = 44;
  for (let i = 0; i < len; i++) {
    for (let ch = 0; ch < numCh; ch++) {
      const s = clamp(channels[ch][i], -1, 1);
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}

/* ------------------------------------------------------------------ */
/* 商品 / 领样                                                         */
/* ------------------------------------------------------------------ */

function taobaoUrl(product) {
  return `https://s.taobao.com/search?q=${encodeURIComponent(`${product.brand} ${product.name}`)}&utm_source=scentsyn&utm_medium=plugin`;
}

function currentPicks() {
  const p = state.profile;
  const local = recommend(p, PRODUCTS, 3);
  if (state.aiPicks?.length) {
    const aiRows = state.aiPicks
      .map((it) => PRODUCTS.find((x) => x.id === it.id))
      .filter(Boolean)
      .map((product) => {
        const row = local.find((l) => l.product.id === product.id) || { product, score: 0.8, reason: '' };
        const ai = state.aiPicks.find((x) => x.id === product.id);
        return { ...row, reason: ai?.reason || row.reason, ai: true };
      });
    if (aiRows.length) {
      const rest = local.filter((l) => !aiRows.some((r) => r.product.id === l.product.id));
      return [...aiRows, ...rest].slice(0, 3);
    }
  }
  return local;
}

function renderProducts() {
  const picks = currentPicks();
  dom.productList.innerHTML = picks.map(({ product, reason, score, ai }) => `
    <article class="product-card">
      <div>
        <span class="p-brand">${product.brand}</span>
        <div class="p-name">${product.name}</div>
      </div>
      <div class="p-price">${formatPrice(product.price)}</div>
      <p class="p-reason">${ai ? '<span class="tag" style="margin-right:6px">AI 智选</span>' : ''}${escapeHtml(reason)}</p>
      <div class="p-actions">
        <button data-claim="${product.id}">领 0.5ml</button>
        <button data-load="${product.scentId}">试听</button>
        <a href="${taobaoUrl(product)}" target="_blank" rel="noopener" data-track="${product.id}">淘宝 ↗</a>
      </div>
      <div class="p-score">MATCH ${Math.round(score * 100)}% · ${(CONCENTRATIONS.find((c) => c.id === product.conc) || {}).zh || ''} ${product.ml}ml</div>
    </article>`).join('');
  dom.aiPickStatus.textContent = state.aiPicks?.length ? '在线 AI 选品' : '本地相似度排序';
  dom.productList.querySelectorAll('[data-claim]').forEach((b) => b.addEventListener('click', () => openClaim(b.dataset.claim)));
  dom.productList.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', () => {
    loadScent(b.dataset.load);
    document.getElementById('synesthesia')?.scrollIntoView({ behavior: 'smooth' });
  }));
  dom.productList.querySelectorAll('[data-track]').forEach((a) => a.addEventListener('click', () => {
    emit('product:click', { productId: a.dataset.track, url: a.href });
  }));
}

function renderClaimInline() {
  // 参数码已在 updateCode 中渲染
}

function openClaim(productId = null) {
  const picks = currentPicks();
  const product = productId
    ? PRODUCTS.find((p) => p.id === productId)
    : PRODUCT_BY_SCENT[state.profile.match?.scent?.id] || picks[0]?.product;
  if (!product) return;
  state.claimProductId = product.id;
  state.claimRedeemed = false;
  dom.claimTitle.textContent = '领取试香小样';
  dom.claimProduct.textContent = `${product.brand} · ${product.name} · ${product.ml}ml`;
  dom.claimCodeBig.textContent = state.profile.claim;
  dom.claimMeta.textContent = `0.5ml · 一次核销 · ${state.profile.concentration.zh}`;
  dom.redeemBtn.disabled = false;
  dom.redeemBtn.textContent = '模拟核销';
  dom.claimModal.hidden = false;
  emit('sample:open', { productId: product.id, code: state.profile.claim });
}

async function redeemClaim() {
  const code = state.profile.claim;
  dom.redeemBtn.disabled = true;
  dom.redeemBtn.textContent = '核销中…';
  let ok = false;
  let serverAnswered = false;
  try {
    const res = await fetch('/api/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, productId: state.claimProductId }),
    });
    if (res.ok) {
      serverAnswered = true;
      const j = await res.json();
      if (j.ok === false) {
        dom.claimMeta.textContent = j.reason === 'used' ? '该码已核销过（一次有效）' : '核销失败';
        dom.redeemBtn.textContent = '已核销';
        return;
      }
      ok = true;
    }
  } catch { /* 静态部署：离线演示 */ }
  if (!ok) {
    if (serverAnswered) {
      dom.claimMeta.textContent = '核销失败，请稍后再试';
      dom.redeemBtn.disabled = false;
      dom.redeemBtn.textContent = '重试';
      return;
    }
    const key = `scentsyn.claim.${code}`;
    if (localStorage.getItem(key)) {
      dom.claimMeta.textContent = '该演示码已核销过（一次有效）';
      dom.redeemBtn.textContent = '已核销';
      return;
    }
    localStorage.setItem(key, '1');
    ok = true;
  }
  if (ok) {
    dom.claimMeta.textContent = '核销成功 · 凭此码到店领取 0.5ml';
    dom.redeemBtn.textContent = '已核销 ✓';
    dom.redeemBtn.disabled = true;
    toast('领取成功，演示码已核销');
    emit('sample:claim', { code, productId: state.claimProductId });
  }
}

/* ------------------------------------------------------------------ */
/* 图片 / 音乐反推                                                     */
/* ------------------------------------------------------------------ */

function bindReverse() {
  let imageBusy = false;
  const handleImage = async (file) => {
    const isImage = file && (file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name));
    if (!isImage) { toast('请选择图片文件（JPG / PNG / WebP）'); return; }
    if (imageBusy) { toast('上一张还在分析，请稍等…'); return; }
    imageBusy = true;
    state.imageBusy = true;
    dom.imageDrop.classList.add('processing');
    dom.imageDrop.setAttribute('aria-busy', 'true');
    try {
      const features = await analyzeImageFile(file);
      const result = imageToProfile(features);
      let vision = null;
      if (aiEnabled() && aiConfig.vision) {
        try {
          const dataUrl = await dataUrlFromFile(file);
          vision = await aiVision(dataUrl, features);
        } catch { /* 可选能力 */ }
      }
      renderImageResult(file, features, result, vision);
      if (state.autoJump && result.best) scheduleJump(result.best.scent.id);
    } catch (err) {
      toast(`图片分析失败：${err.message}`);
    } finally {
      imageBusy = false;
      state.imageBusy = false;
      dom.imageDrop.classList.remove('processing');
      dom.imageDrop.removeAttribute('aria-busy');
      dom.imageInput.value = '';
    }
  };
  setupDrop(dom.imageDrop, dom.imageInput, handleImage);

  const handleAudio = async (file) => {
    const isAudio = file && (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name));
    if (!isAudio) { toast('请选择音频文件（MP3 / WAV / M4A）'); return; }
    try {
      dom.audioWaveMeta.textContent = '分析中…';
      const features = await analyzeAudioFile(file);
      const result = audioToProfile(features);
      renderAudioResult(file, features, result);
      if (state.autoJump && result.best) scheduleJump(result.best.scent.id);
    } catch (err) {
      toast(`音乐分析失败：${err.message}`);
    } finally {
      dom.audioInput.value = '';
    }
  };
  setupDrop(dom.audioDrop, dom.audioInput, handleAudio);
}

function setupDrop(drop, input, handler) {
  drop.addEventListener('click', (e) => {
    // 避免 input.click() 产生的 click 冒泡回 drop，再次打开文件选择器
    if (e.target === input) return;
    input.click();
  });
  drop.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
  });
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (file) handler(file);
  });
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => {
    e.preventDefault(); drop.classList.add('drag');
  }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => {
    e.preventDefault(); drop.classList.remove('drag');
  }));
  drop.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) handler(file);
  });
}

function renderImageResult(file, features, result, vision) {
  state.lastImage = { features, result, vision };
  if (state.imageThumbUrl) URL.revokeObjectURL(state.imageThumbUrl);
  const url = URL.createObjectURL(file);
  state.imageThumbUrl = url;
  dom.imageThumb.src = url;
  dom.imagePreview.hidden = false;
  dom.imagePalette.innerHTML = features.palette.map((hex) => `
    <span class="swatch"><i style="background:${hex}"></i>${colorName(hex)}</span>`).join('');
  dom.imageAnalysis.hidden = false;

  let matches = result.matches;
  let narration = result.narration;
  if (vision?.family && FAMILIES[vision.family]) {
    const all = matchMetrics(result.metrics, 16);
    const fam = all.filter((m) => m.scent.family === vision.family);
    matches = [...fam, ...matches.filter((m) => m.scent.family !== vision.family)].slice(0, 4);
    narration = `${vision.description || ''} ${narration}`.trim();
  }

  dom.imageAnalysis.innerHTML = `
    <div class="analysis-chips">
      <span>色相 ${Math.round(features.hue)}°</span>
      <span>明亮 ${Math.round(features.val * 100)}</span>
      <span>饱和 ${Math.round(features.sat * 100)}</span>
      <span>对比 ${Math.round(features.contrast * 100)}</span>
      <span>暖色 ${Math.round(features.warmthRatio * 100)}%</span>
    </div>
    <p>${escapeHtml(narration)}</p>
    <div class="match-list">
      ${matches.map((m) => `<div class="match-item">
        <div class="match-bar"><i style="width:${Math.round(m.score * 100)}%"></i></div>
        <strong>${m.scent.name}</strong>
        <em>${Math.round(m.score * 100)}%</em>
        <button data-jump="${m.scent.id}" data-label="${m.scent.name}">跳转 →</button>
      </div>`).join('')}
    </div>
    <button class="btn primary small" data-jump="${matches[0].scent.id}" data-label="${matches[0].scent.name}">带我去「${matches[0].scent.name}」</button>
    ${vision ? `<p class="tiny" style="margin-top:10px">视觉模型：${escapeHtml((vision.keywords || []).join(' · '))}</p>` : ''}
  `;
  dom.imageAnalysis.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      loadScent(btn.dataset.jump);
      document.getElementById('synesthesia')?.scrollIntoView({ behavior: 'smooth' });
      toast(`已载入 <strong>${btn.dataset.label}</strong>，声音与画面准备就绪`);
    });
  });
}

function renderAudioResult(file, features, result) {
  state.lastAudio = { features, result };
  dom.audioWaveWrap.hidden = false;
  drawWaveform(dom.audioWave, features.peaks);
  dom.audioWaveMeta.innerHTML = `<span>${Math.round(features.duration)}s</span><span>${features.bpm} BPM</span><span>${features.key} ${features.minor ? 'minor' : 'major'}</span>`;
  dom.audioAnalysis.hidden = false;
  dom.audioAnalysis.innerHTML = `
    <div class="analysis-chips">
      <span>${features.bpm} BPM</span>
      <span>${features.key} ${features.minor ? '小调' : '大调'}</span>
      <span>亮度 ${Math.round(features.centroid * 100)}</span>
      <span>能量 ${Math.round(features.energy * 100)}</span>
      <span>打击感 ${Math.round(features.percussive * 100)}</span>
    </div>
    <p>${result.narration}</p>
    <div class="match-list">
      ${result.matches.map((m) => `<div class="match-item">
        <div class="match-bar"><i style="width:${Math.round(m.score * 100)}%"></i></div>
        <strong>${m.scent.name}</strong>
        <em>${Math.round(m.score * 100)}%</em>
        <button data-jump="${m.scent.id}" data-label="${m.scent.name}">跳转 →</button>
      </div>`).join('')}
    </div>
    <button class="btn primary small" data-jump="${result.matches[0].scent.id}" data-label="${result.matches[0].scent.name}">带我去「${result.matches[0].scent.name}」</button>
  `;
  dom.audioAnalysis.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      loadScent(btn.dataset.jump);
      document.getElementById('synesthesia')?.scrollIntoView({ behavior: 'smooth' });
      toast(`已载入 <strong>${btn.dataset.label}</strong>，声音与画面准备就绪`);
    });
  });
}

function drawWaveform(canvas, peaks) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(2, rect.width * dpr);
  canvas.height = Math.max(2, rect.height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const w = rect.width;
  const h = rect.height;
  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(230,201,155,.95)');
  grad.addColorStop(1, 'rgba(200,160,106,.25)');
  ctx.fillStyle = grad;
  const n = peaks.length;
  const bw = w / n;
  for (let i = 0; i < n; i++) {
    const v = Math.max(0.04, peaks[i]);
    const bh = v * h * 0.9;
    ctx.fillRect(i * bw + bw * 0.15, (h - bh) / 2, Math.max(1, bw * 0.7), bh);
  }
}

function scheduleJump(scentId) {
  clearTimeout(state.jumpTimer);
  const scent = SCENT_BY_ID[scentId];
  toast(`已识别为 <strong>${scent.name}</strong> · 2.8 秒后跳转通感台`, 2400);
  state.jumpTimer = setTimeout(() => {
    loadScent(scentId);
    document.getElementById('synesthesia')?.scrollIntoView({ behavior: 'smooth' });
  }, 2800);
}

/* ------------------------------------------------------------------ */
/* 香调图谱                                                            */
/* ------------------------------------------------------------------ */

function buildFamilyTabs() {
  dom.familyTabs.innerHTML = Object.values(FAMILIES).map((f, i) => `
    <button data-family="${f.id}" class="${i === 3 ? 'on' : ''}" role="tab"><i style="--c:${f.color}"></i>${f.zh}调 · ${f.en}</button>`).join('');
  dom.familyTabs.querySelectorAll('[data-family]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dom.familyTabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === btn));
      renderAtlas(btn.dataset.family);
    });
  });
}

function renderAtlas(family) {
  const list = SCENTS.filter((s) => s.family === family);
  dom.atlasGrid.innerHTML = list.map((s) => {
    const scene = SCENES[s.scene];
    return `<article class="scent-card" data-scent="${s.id}" tabindex="0">
      <div class="scent-visual" style="background:
        radial-gradient(120% 150% at 25% 0%, ${scene.palette[2]} 0%, ${scene.palette[1]} 42%, ${scene.palette[0]} 100%)">
        <span class="scene-name">${scene.name} · ${sceneModeName(scene.mode)}</span>
      </div>
      <div class="scent-body">
        <div><h4>${s.name}</h4><span class="en">${s.en}</span></div>
        <p class="scent-notes">${s.tagline}</p>
        <p class="scent-notes-sm">前 ${s.notes.top.slice(0, 2).map((id) => NOTES[id]?.zh).filter(Boolean).join('·')} ／ 中 ${s.notes.heart.slice(0, 2).map((id) => NOTES[id]?.zh).filter(Boolean).join('·')} ／ 后 ${s.notes.base.slice(0, 2).map((id) => NOTES[id]?.zh).filter(Boolean).join('·')}</p>
        <div class="scent-bars">
          <i><b style="width:${s.traits.warmth * 100}%"></b></i>
          <i><b style="width:${s.traits.weight * 100}%"></b></i>
          <i><b style="width:${s.traits.bright * 100}%"></b></i>
        </div>
        <div class="scent-card-foot">
          <span>留香 ${s.traits.longevity.toFixed(1)}h</span>
          <button data-load-scent="${s.id}">试听 →</button>
        </div>
      </div>
    </article>`;
  }).join('');
  const open = (id) => {
    loadScent(id);
    document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' });
  };
  dom.atlasGrid.querySelectorAll('[data-load-scent]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    open(b.dataset.loadScent);
  }));
  dom.atlasGrid.querySelectorAll('[data-scent]').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-load-scent]')) return;
      open(card.dataset.scent);
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') open(card.dataset.scent);
    });
  });
}

/* ------------------------------------------------------------------ */
/* 品牌 / 嵌入                                                         */
/* ------------------------------------------------------------------ */

function updateEmbedCode() {
  const embedUrl = new URL('embed.html?brand=demo&accent=%23c8a06a', location.href).href;
  const code = `<!-- 闻见香调通感台 · 品牌插件 -->
<iframe
  src="${embedUrl}"
  title="闻见 · 香调通感台"
  style="width:100%;height:760px;border:0;border-radius:16px"
  loading="lazy"
  allow="autoplay"
></iframe>
<script>
  window.addEventListener('message', (e) => {
    if (e.data?.source !== 'scentsyn') return;
    if (e.data.type === 'scent:change') console.log('配方参数', e.data.payload);
    if (e.data.type === 'sample:claim') console.log('领样码', e.data.payload.code);
  });
</script>`;
  dom.embedCode.querySelector('code').textContent = code;
}

function bindBrand() {
  dom.copyEmbed.addEventListener('click', () => copyText(dom.embedCode.querySelector('code').textContent, '嵌入代码已复制'));
  dom.claimCopyInline.addEventListener('click', () => copyText(state.profile.claim, '参数码已复制'));
  dom.claimBtn.addEventListener('click', () => openClaim());
  dom.claimClose.addEventListener('click', () => { dom.claimModal.hidden = true; });
  dom.claimModal.addEventListener('click', (e) => { if (e.target === dom.claimModal) dom.claimModal.hidden = true; });
  dom.claimCopyBig.addEventListener('click', () => copyText(state.profile.claim, '参数码已复制'));
  dom.redeemBtn.addEventListener('click', redeemClaim);

  dom.aiMode.value = aiConfig.mode;
  dom.aiBase.value = aiConfig.baseUrl;
  dom.aiModel.value = aiConfig.model;
  dom.aiKey.value = aiConfig.apiKey;
  updateAIEndpoint();
  updateAIModeHint();

  dom.aiMode.addEventListener('change', () => {
    if (dom.aiMode.value === 'direct') {
      if (!dom.aiBase.value || dom.aiBase.value.startsWith('/')) dom.aiBase.value = 'https://api.openai.com/v1';
    } else if (dom.aiMode.value === 'proxy') {
      dom.aiBase.value = '/api/ai';
    }
    updateAIEndpoint();
    updateAIModeHint();
  });
  dom.aiBase.addEventListener('input', updateAIEndpoint);
  dom.aiModel.addEventListener('input', updateAIEndpoint);
  dom.aiModelSelect.addEventListener('change', () => {
    dom.aiModel.value = dom.aiModelSelect.value;
    updateAIEndpoint();
  });

  dom.saveAI.addEventListener('click', () => {
    const settings = readAISettings();
    if (settings.mode !== 'local' && !settings.baseUrl) {
      aiStatus('× 请先填写 Base URL', 'error');
      return;
    }
    persistAISettings(settings, { silent: true });
    toast('AI 设置已保存到本机');
    aiStatus(`✓ 已保存\n模式：${settings.mode} · 模型：${settings.model || '未填'}`, 'ok');
  });

  dom.fetchModels.addEventListener('click', async () => {
    const settings = prepareAISettingsForRequest({ requireModel: false });
    if (!settings) return;
    dom.fetchModels.disabled = true;
    dom.fetchModels.textContent = '拉取中…';
    aiStatus(`正在请求模型列表…\nGET ${settings.baseUrl}/models`, 'info');
    try {
      const result = await listModels(settings);
      dom.aiBase.value = result.base;
      settings.baseUrl = result.base;
      if (!result.models.includes(settings.model)) settings.model = result.models[0];
      dom.aiModel.value = settings.model;
      dom.aiModelSelect.innerHTML = result.models
        .map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
      dom.aiModelSelect.value = settings.model;
      dom.aiModelSelect.hidden = false;
      dom.aiModelList.innerHTML = result.models
        .map((m) => `<option value="${escapeHtml(m)}"></option>`).join('');
      persistAISettings(settings, { silent: true });
      aiStatus(`✓ 拉取到 ${result.models.length} 个模型，已填入「${settings.model}」\nGET ${result.endpoint}`, 'ok');
      toast(`拉取到 ${result.models.length} 个模型`);
    } catch (err) {
      aiStatus(formatAIError(err), 'error');
    } finally {
      dom.fetchModels.disabled = false;
      dom.fetchModels.textContent = '拉取模型';
    }
  });

  dom.testAI.addEventListener('click', async () => {
    const settings = prepareAISettingsForRequest();
    if (!settings) return;
    dom.testAI.disabled = true;
    dom.testAI.textContent = '测试中…';
    aiStatus(`正在测试连接…\nPOST ${settings.baseUrl}/chat/completions`, 'info');
    try {
      const result = await testChat(settings);
      dom.aiBase.value = result.base;
      settings.baseUrl = result.base;
      persistAISettings(settings, { silent: true });
      aiStatus(`✓ 连接成功 · ${result.latency}ms · 模型 ${settings.model}\nPOST ${result.endpoint}\n返回：${result.content || '（空）'}`, 'ok');
      toast('API 连接成功');
    } catch (err) {
      aiStatus(formatAIError(err), 'error');
    } finally {
      dom.testAI.disabled = false;
      dom.testAI.textContent = '测试连接';
    }
  });

  dom.testReading.addEventListener('click', async () => {
    const settings = prepareAISettingsForRequest();
    if (!settings) return;
    persistAISettings(settings, { silent: true });
    dom.testReading.disabled = true;
    dom.testReading.textContent = '解读中…';
    aiStatus('正在请求 AI 解读…', 'info');
    try {
      const reading = await aiRead(state.profile);
      applyAIReading(state.profile, reading);
      state.aiError = null;
      state.aiPending = false;
      renderReading();
      aiStatus(`✓ ${reading.title}\n${reading.summary}`, 'ok');
      toast('AI 解读成功');
    } catch (err) {
      state.aiError = formatAIError(err);
      state.aiPending = false;
      renderReading();
      aiStatus(state.aiError, 'error');
    } finally {
      dom.testReading.disabled = false;
      dom.testReading.textContent = '测试解读';
    }
  });

  dom.aiBadge.addEventListener('click', () => {
    document.querySelector('.ai-settings')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
}

function readAISettings() {
  return {
    mode: dom.aiMode.value,
    baseUrl: normalizeBaseUrl(dom.aiBase.value),
    apiKey: dom.aiKey.value.trim(),
    model: dom.aiModel.value.trim(),
  };
}

function prepareAISettingsForRequest({ requireModel = true } = {}) {
  if (dom.aiMode.value === 'local') {
    dom.aiMode.value = 'direct';
    if (!dom.aiBase.value || dom.aiBase.value.startsWith('/')) dom.aiBase.value = 'https://api.openai.com/v1';
    updateAIModeHint();
  }
  const settings = readAISettings();
  if (!settings.baseUrl) {
    aiStatus('× 请先填写 Base URL（例如 https://api.example.com/v1）', 'error');
    return null;
  }
  if (requireModel && !settings.model) {
    aiStatus('× 请先填写模型名，或点击「拉取模型」', 'error');
    return null;
  }
  if (!prepareBaseForPage(settings.baseUrl)) return null;
  updateAIEndpoint();
  return settings;
}

function prepareBaseForPage(base) {
  if (location.protocol === 'https:' && /^http:\/\//i.test(base)) {
    aiStatus('× 当前是 HTTPS 页面，不能直连 HTTP API。\n请改用 https 的 API，或本地 http://localhost 访问。', 'error');
    return false;
  }
  return true;
}

function persistAISettings(settings, { silent = false } = {}) {
  saveAIConfig(settings);
  updateAIBadge();
  updateAIEndpoint();
  updateAIModeHint();
  if (!silent) toast('AI 设置已保存');
}

function aiStatus(text, kind = 'info') {
  dom.aiTestResult.textContent = text;
  dom.aiTestResult.style.whiteSpace = 'pre-line';
  dom.aiTestResult.style.color = kind === 'error'
    ? 'var(--danger)'
    : kind === 'ok' ? 'var(--sage)' : 'var(--ink-faint)';
}

function formatAIError(err) {
  let text = `× ${err.message}`;
  if (err.details?.length) text += `\n${err.details.join('\n')}`;
  const raw = `${err.message}\n${(err.details || []).join('\n')}`;
  if (/PROXY_GENERATION_DISABLED|streamGenerateContent|AI Studio/i.test(raw)) {
    text += '\n\n诊断：请求已经到达 API 站，但该站的 Gemini「AI Studio」上游通道被 Google 禁用（PROXY_GENERATION_DISABLED）。这不是 Key、Base URL 或 CORS 的问题。请换一个非 Gemini 模型/分组，或换中转站，或让站方更新 AI Studio 通道。';
  } else if (/Failed to fetch|无法连接/i.test(raw)) {
    text += '\n\n提示：浏览器直连要求该 API 站允许 CORS；被 CORS 拦截时请改用「服务端代理」，或把项目跑在本地 Node 服务上。HTTPS 页面也不能调用 HTTP API。';
  } else if (/HTTP 401|HTTP 403/.test(raw)) {
    text += '\n\n提示：Key 不正确、过期，或该站要求额外的鉴权头。';
  }
  return text;
}

function updateAIEndpoint() {
  if (!dom.aiEndpoint) return;
  const mode = dom.aiMode.value;
  const base = normalizeBaseUrl(dom.aiBase.value);
  if (mode === 'local') {
    dom.aiEndpoint.textContent = '本地模型：不发起网络请求';
    return;
  }
  if (!base) {
    dom.aiEndpoint.textContent = mode === 'proxy' ? '默认 /api/ai（同域服务端代理）' : '请填写 API Base URL';
    return;
  }
  const suffix = mode === 'proxy' ? '（同域后端）' : '';
  dom.aiEndpoint.textContent = `GET ${base}/models · POST ${base}/chat/completions${suffix}`;
}

function updateAIModeHint() {
  if (!dom.aiModeHint) return;
  const mode = dom.aiMode.value;
  if (mode === 'proxy' && aiServerAvailable === false) {
    dom.aiModeHint.textContent = '当前是静态站点，没有 /api 后端；请改用「浏览器直连」，或本地运行 node server/server.mjs。';
    dom.aiModeHint.style.color = 'var(--danger)';
  } else if (mode === 'proxy' && aiServerAvailable === true) {
    dom.aiModeHint.textContent = '使用同域 /api/ai 转发，API Key 留在服务端（.env）。';
    dom.aiModeHint.style.color = 'var(--ink-faint)';
  } else if (mode === 'direct') {
    dom.aiModeHint.textContent = '浏览器会直接携带 Key；仅建议测试，接口必须允许 CORS。';
    dom.aiModeHint.style.color = 'var(--ink-faint)';
  } else {
    dom.aiModeHint.textContent = '本地模型不联网；切换后才能测试 API。';
    dom.aiModeHint.style.color = 'var(--ink-faint)';
  }
}

async function initAI() {
  updateAIBadge();
  const health = await checkAI();
  aiServerAvailable = health.server;
  if (health.server) {
    dom.aiHealth.textContent = health.ai ? `服务端 AI 就绪 · ${health.model || ''}` : '服务端在线 · 未配置模型';
    if (health.ai && aiConfig.mode === 'local') {
      dom.aiHealth.textContent += ' · 可切换到服务端代理';
    }
  } else {
    dom.aiHealth.textContent = '静态部署 · 无 /api 后端';
  }
  updateAIModeHint();
  updateAIEndpoint();
  updateAIBadge();
}

function updateAIBadge() {
  const enabled = aiEnabled();
  dom.aiBadgeText.textContent = enabled ? '在线 AI' : '本地模型';
  dom.aiBadge.classList.toggle('is-ai', enabled);
  dom.aiLine.classList.toggle('online', enabled);
  dom.aiLine.querySelector('span:last-child').textContent = enabled
    ? `在线模型 ${aiConfig.model} · 数值仍由本地模型保证可复现`
    : '本地模型 · 参数可复现 · 不上传配方';
}

/* ------------------------------------------------------------------ */
/* 杂项                                                                */
/* ------------------------------------------------------------------ */

function bindChrome() {
  window.addEventListener('scroll', () => {
    dom.topbar.classList.toggle('scrolled', window.scrollY > 24);
  }, { passive: true });

  const stageEl = document.getElementById('stage');
  const stageObserver = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) { stageEngine?.resume(); } else { stageEngine?.pause(); }
    }
  }, { threshold: 0.05 });
  stageObserver.observe(stageEl);
  const heroObserver = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) heroEngine?.resume(); else heroEngine?.pause();
    }
  }, { threshold: 0.02 });
  heroObserver.observe(document.getElementById('top'));

  window.addEventListener('message', (e) => {
    if (e.data?.type === 'scentsyn:setScent' && SCENT_BY_ID[e.data.scentId]) loadScent(e.data.scentId);
  });
}

function setupReveal() {
  const items = [...document.querySelectorAll('.section-head, .panel, .stage, .family-tabs, .scent-card')];
  items.forEach((el) => el.classList.add('reveal'));
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
  items.forEach((el) => io.observe(el));
  // 兜底：即使观察器未触发（截图、极旧浏览器、页面内跳转），也保证内容可见
  setTimeout(() => items.forEach((el) => el.classList.add('in')), 1600);
}

function idleSpectrum() {
  const n = 28;
  const levels = Array.from({ length: n }, (_, i) => 0.05 + 0.1 * Math.abs(Math.sin(i * 0.55 + 0.8)));
  for (const el of [dom.heroSpectrum, dom.stageSpectrum]) {
    if (!el) continue;
    el.classList.add('idle');
    renderSpectrum(el, levels);
  }
}

function spectrumLoop() {
  if (state.soundOn && audio?.built) {
    const levels = audio.getLevels(28);
    renderSpectrum(dom.stageSpectrum, levels);
    renderSpectrum(dom.heroSpectrum, levels);
  }
  requestAnimationFrame(spectrumLoop);
}

async function copyText(text, message = '已复制') {
  try {
    await navigator.clipboard.writeText(text);
    toast(message);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast(message); } catch { toast('复制失败，请手动选择'); }
    ta.remove();
  }
}

function toast(html, ms = 3200) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = html;
  dom.toastStack.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 400);
  }, ms);
}

function emit(type, payload) {
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ source: 'scentsyn', type, payload }, '*');
  }
  window.dispatchEvent(new CustomEvent('scentsyn:event', { detail: { type, payload } }));
}

function restoreFromURL() {
  const params = new URLSearchParams(location.search);
  const conc = params.get('c');
  if (conc && CONCENTRATIONS.some((c) => c.id === conc)) state.concentration = conc;
  const code = params.get('code');
  if (code) {
    const decoded = decodeShareCode(code);
    if (decoded) {
      const profile = analyze({
        top: decoded.top, heart: decoded.heart, base: decoded.base,
        concentration: decoded.concentration || state.concentration,
      });
      state.form = { ...state.form, ...profile.notes, text: '' };
      applyProfile(profile, { syncForm: true, rerenderComposer: true });
      return;
    }
  }
  const s = params.get('s');
  if (s && SCENT_BY_ID[s]) loadScent(s, { silent: true });
}

// 首屏
window.addEventListener('DOMContentLoaded', () => {
  boot().catch((err) => {
    console.error(err);
    document.documentElement.dataset.boot = `error:${err.message}`;
    document.documentElement.dataset.error = String(err.stack || err);
    const fb = document.getElementById('bootFallback');
    if (fb) {
      fb.hidden = false;
      const card = fb.querySelector('.boot-card');
      if (card) {
        card.innerHTML = `<div class="eyebrow">SCENTSYN · ERROR</div>
          <h2>初始化失败</h2>
          <p>页面脚本已加载，但初始化时出错：<code>${String(err.message).slice(0, 120)}</code></p>
          <p>请刷新重试；如果仍然失败，请打开浏览器控制台把报错发给开发者。</p>`;
      }
    }
  });
});
window.addEventListener('error', (e) => {
  document.documentElement.dataset.error = String(e.message);
});
