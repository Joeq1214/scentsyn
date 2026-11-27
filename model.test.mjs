import assert from 'node:assert/strict';
import { analyze, parseNoteText, profileFromScent, recommend, shareCode, decodeShareCode, imageToProfile, audioToProfile, claimCode } from '../assets/js/model.js';
import { SCENTS, PRODUCTS, SCENES, CONCENTRATIONS } from '../assets/js/data.js';

let passed = 0;
const ok = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (err) { console.error(`  ✗ ${name}\n    ${err.message}`); process.exitCode = 1; }
};

console.log('\n解析');

ok('中文标签解析出前中后调', () => {
  const p = parseNoteText('前调：佛手柑、海盐；中调：橙花、鼠尾草；后调：白麝香、雪松');
  assert.equal(p.structured, true);
  assert.ok(p.top.includes('bergamot'));
  assert.ok(p.top.includes('sea-salt'));
  assert.ok(p.heart.includes('neroli'));
  assert.ok(p.base.includes('cedar'));
});

ok('自由文本按挥发度自动分相', () => {
  const p = parseNoteText('佛手柑、海盐、玫瑰、香草、白麝香');
  assert.ok(p.top.length >= 2);
  assert.ok(p.base.length >= 1);
});

ok('英文与别名', () => {
  const p = parseNoteText('bergamot, damask rose, vanilla, cedarwood');
  assert.ok(p.top.includes('bergamot'));
  assert.ok(p.heart.includes('rose'));
  assert.ok(p.base.includes('vanilla'));
});

ok('英文多词香原料', () => {
  const p = parseNoteText('Top: sea salt, white musk. Heart: lily of the valley. Base: tonka bean.');
  assert.ok(p.top.includes('sea-salt'));
  assert.ok(p.top.includes('white-musk'));
  assert.ok(p.heart.includes('lily-valley'));
  assert.ok(p.base.includes('tonka'));
});

ok('未知词被记录而不崩溃', () => {
  const p = parseNoteText('前调 佛手柑、月光石；后调 雪松');
  assert.ok(p.unknown.includes('月光石'));
});

console.log('\n解构');

const base = analyze({
  top: ['bergamot', 'sea-salt'], heart: ['neroli', 'sage-note'], base: ['white-musk', 'cedar'], concentration: 'edp',
});

ok('参数在 0–1 之间', () => {
  for (const k of ['warmth', 'weight', 'bright', 'sweet', 'diffusion', 'intensity']) {
    assert.ok(base.metrics[k] >= 0 && base.metrics[k] <= 1, `${k}=${base.metrics[k]}`);
  }
});

ok('同一输入可复现', () => {
  const again = analyze({ top: ['bergamot', 'sea-salt'], heart: ['neroli', 'sage-note'], base: ['white-musk', 'cedar'], concentration: 'edp' });
  assert.deepEqual(base.metrics, again.metrics);
  assert.equal(base.claim, again.claim);
  assert.equal(shareCode(base), shareCode(again));
});

ok('留香曲线有峰值且尾部收敛', () => {
  assert.ok(base.curve.length > 100);
  const peak = Math.max(...base.curve.map((p) => p.v));
  assert.ok(peak > 0.95 && peak <= 1.0001);
  assert.ok(base.curve.at(-1).v < 0.2);
});

ok('浓度越高留香越长、扩散越低', () => {
  const mk = (c) => analyze({ top: ['bergamot'], heart: ['rose'], base: ['musk', 'vanilla'], concentration: c });
  const edc = mk('edc'), edp = mk('edp'), parfum = mk('parfum');
  assert.ok(edc.metrics.longevity < edp.metrics.longevity, `${edc.metrics.longevity} < ${edp.metrics.longevity}`);
  assert.ok(edp.metrics.longevity < parfum.metrics.longevity);
  assert.ok(edc.metrics.diffusion > parfum.metrics.diffusion);
});

ok('16 个香型都能加载出场景与音乐', () => {
  for (const s of SCENTS) {
    const p = profileFromScent(s.id);
    assert.ok(SCENES[p.scene], `${s.id} scene ${p.scene}`);
    assert.ok(p.music?.scale, `${s.id} music`);
    assert.ok(p.notes.top.length > 0, `${s.id} notes`);
    assert.ok(p.metrics.longevity > 0);
  }
});

ok('参数码格式与可解码分享码', () => {
  assert.match(claimCode(base), /^SX-[A-Z0-9]{3}-[A-Z0-9]{4}$/);
  const code = shareCode(base);
  const decoded = decodeShareCode(code);
  assert.ok(decoded);
  assert.deepEqual(decoded.top, base.notes.top);
  assert.equal(decoded.concentration, 'edp');
});

ok('推荐返回 3 个有效商品', () => {
  const picks = recommend(base, PRODUCTS, 3);
  assert.equal(picks.length, 3);
  for (const p of picks) {
    assert.ok(PRODUCTS.some((x) => x.id === p.product.id));
    assert.ok(p.score >= 0 && p.score <= 1);
    assert.ok(p.reason.length > 0);
  }
});

console.log('\n反推');

ok('暖色暗图 → 偏暖香型', () => {
  const r = imageToProfile({ hue: 25, sat: 0.8, val: 0.25, warmthRatio: 0.9, contrast: 0.6 });
  assert.ok(['oriental', 'woody'].includes(r.best.scent.family), r.best.scent.name);
});

ok('冷色亮图 → 清新/花香', () => {
  const r = imageToProfile({ hue: 200, sat: 0.2, val: 0.85, warmthRatio: 0.1, contrast: 0.2 });
  assert.ok(['fresh', 'floral'].includes(r.best.scent.family), r.best.scent.name);
});

ok('低 BPM 小调 → 偏厚重', () => {
  const r = audioToProfile({ bpm: 58, centroid: 0.25, rms: 0.3, minor: true, energy: 0.6, percussive: 0.3 });
  assert.ok(r.metrics.weight > 0.5);
  assert.ok(r.best.scent);
});

console.log(`\n${passed} 项通过${process.exitCode ? '（有失败）' : ''}\n`);
