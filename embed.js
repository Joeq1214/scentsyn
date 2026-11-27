/** 品牌插件（iframe）精简版：画面 + 四轴 + 白噪音/轻音乐 + 领样事件 */
import { SCENT_BY_ID, SCENES, FAMILIES, CONCENTRATIONS, PRODUCT_BY_SCENT, BRAND } from './data.js';
import { profileFromScent, shareCode } from './model.js';
import { VisualEngine } from './visual.js';
import { AudioEngine } from './audio.js';
import { renderSpectrum } from './charts.js';
import { clamp } from './util.js';

const params = new URLSearchParams(location.search);
const scentId = SCENT_BY_ID[params.get('scent')] ? params.get('scent') : 'cedar-fog';
const brandName = params.get('brand') || BRAND.name;
const accent = params.get('accent') || '#c8a06a';
const buyUrl = params.get('url') || '';
const claimEndpoint = params.get('claim') || '';

document.documentElement.style.setProperty('--accent', accent);
document.documentElement.style.setProperty('--gold', accent);

const profile = profileFromScent(scentId, params.get('c') || 'edp');
const scent = SCENT_BY_ID[scentId];
const scene = SCENES[scent.scene];
const product = PRODUCT_BY_SCENT[scentId];

const state = {
  axes: {
    warmth: profile.metrics.warmth,
    weight: profile.metrics.weight,
    bright: profile.metrics.bright,
    flow: clamp(0.22 + profile.metrics.diffusion * 0.62),
    density: clamp(0.24 + profile.metrics.weight * 0.58),
  },
  soundOn: false,
};

const $ = (s) => document.querySelector(s);
const canvas = $('#embedCanvas');
let visual = null;
let audio = null;

try {
  visual = new VisualEngine(canvas, { scene });
  visual.setParams(state.axes);
} catch { /* fallback gradient */ }

$('#embedName').textContent = scent.name;
$('#embedTitle').textContent = scent.name;
$('#embedTag').textContent = scent.tagline;
$('#embedScene').textContent = `${scene.name} · ${FAMILIES[scent.family].zh}`;
$('#embedBrand').textContent = brandName;
$('#embedCode').textContent = profile.claim;
$('#embedMetrics').innerHTML = Object.entries({
  冷暖: profile.metrics.warmth,
  厚重: profile.metrics.weight,
  明暗: profile.metrics.bright,
  扩散: profile.metrics.diffusion,
}).map(([k, v]) => `<span class="tag">${k} ${Math.round(v * 100)}</span>`).join('')
  + `<span class="tag">留香 ${profile.metrics.longevity.toFixed(1)}h</span>`;

const AXES = [
  ['warmth', '冷暖', '冷', '暖'],
  ['weight', '厚重', '轻', '沉'],
  ['bright', '明暗', '暗', '亮'],
  ['flow', '流动', '静', '动'],
];
$('#embedAxes').innerHTML = AXES.map(([key, label, lo, hi]) => `
  <div class="axis">
    <div class="axis-head"><span>${label}</span><em id="v-${key}">${Math.round(state.axes[key] * 100)}</em></div>
    <input type="range" id="a-${key}" min="0" max="1" step="0.01" value="${state.axes[key]}" aria-label="${label}">
    <div class="axis-scale"><span>${lo}</span><span>${hi}</span></div>
  </div>`).join('');

for (const [key] of AXES) {
  $(`#a-${key}`).addEventListener('input', (e) => {
    state.axes[key] = Number(e.target.value);
    $(`#v-${key}`).textContent = Math.round(state.axes[key] * 100);
    visual?.setParams(state.axes);
    audio?.setParams(state.axes);
  });
}

if (buyUrl) $('#embedBuy').href = buyUrl;
else if (product) $('#embedBuy').href = `https://s.taobao.com/search?q=${encodeURIComponent(`${product.brand} ${product.name}`)}`;

$('#embedBuy').addEventListener('click', () => post('product:click', { productId: product?.id, url: $('#embedBuy').href }));

async function toggleSound() {
  try {
    if (!audio) {
      audio = new AudioEngine();
      await audio.ensure();
      audio.setScene(scene, scent.music);
      audio.setParams(state.axes);
      audio.setVolumes({ noise: Number($('#embedNoise').value), music: Number($('#embedMusic').value) });
    }
    if (state.soundOn) {
      audio.stop(0.5);
      state.soundOn = false;
      $('#embedPlay').classList.remove('playing');
      $('#embedPlay').innerHTML = '<span>▶</span>';
      $('#embedSound').textContent = '开启声音';
    } else {
      await audio.start();
      state.soundOn = true;
      $('#embedPlay').classList.add('playing');
      $('#embedPlay').innerHTML = '<span>❚❚</span>';
      $('#embedSound').textContent = '声音已开启';
    }
  } catch { /* 忽略音频权限错误 */ }
}

$('#embedPlay').addEventListener('click', toggleSound);
$('#embedSound').addEventListener('click', toggleSound);
$('#embedNoise').addEventListener('input', (e) => audio?.setVolumes({ noise: Number(e.target.value) }));
$('#embedMusic').addEventListener('input', (e) => audio?.setVolumes({ music: Number(e.target.value) }));

$('#embedClaim').addEventListener('click', async () => {
  post('sample:claim', { code: profile.claim, productId: product?.id, scentId });
  if (claimEndpoint) {
    try {
      await fetch(claimEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: profile.claim, productId: product?.id }),
      });
    } catch { /* 品牌方可选 */ }
  }
  $('#embedClaim').textContent = '已生成领样码 · 请到品牌小程序核销';
  $('#embedClaim').disabled = true;
});

function post(type, payload) {
  if (window.parent !== window) {
    window.parent.postMessage({ source: 'scentsyn', type, payload }, '*');
  }
}

let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  if (now - last < 48) return;
  last = now;
  if (state.soundOn && audio?.built) renderSpectrum($('#embedSpectrum'), audio.getLevels(24));
}
requestAnimationFrame(loop);

post('scentsyn:ready', { brand: brandName, scentId, code: profile.claim });
setTimeout(() => post('scent:change', {
  scentId,
  metrics: profile.metrics,
  code: profile.claim,
  share: shareCode(profile),
}), 300);
