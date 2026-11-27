#!/usr/bin/env node
/**
 * 闻见 SCENTSYN — 零依赖静态服务 + API
 *   node server/server.mjs
 * 环境变量见 .env.example（也可用系统环境变量）
 */
import http from 'node:http';
import os from 'node:os';
import { readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze } from '../assets/js/model.js';
import { PRODUCTS, SCENT_BY_ID, BRAND } from '../assets/js/data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// 轻量 .env 读取（无依赖）
const env = { ...process.env };
try {
  const text = await readFile(path.join(ROOT, '.env'), 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* .env 可选 */ }

const PORT = Number(env.PORT || 8787);
const HOST = env.HOST || '0.0.0.0';
const AI_BASE = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
const AI_MODEL = env.OPENAI_MODEL || 'gpt-4o-mini';
const AI_KEY = env.OPENAI_API_KEY || '';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const claims = new Map();

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readBody(req, limit = 2 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('payload too large');
    chunks.push(chunk);
  }
  if (!chunks.length) return null;
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new Error('invalid json'); }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (req.method === 'OPTIONS') return json(res, 204, {});

    if (url.pathname === '/api/health') {
      return json(res, 200, {
        ok: true,
        ai: Boolean(AI_KEY),
        model: AI_KEY ? AI_MODEL : null,
        claim: true,
        brand: BRAND.name,
        time: new Date().toISOString(),
      });
    }

    if (url.pathname === '/api/ai/models' && (req.method === 'GET' || req.method === 'POST')) {
      if (!AI_KEY) {
        return json(res, 503, {
          error: '服务端未配置 OPENAI_API_KEY。请在 .env 中设置，或在前端切换为本地模型。',
          localFallback: true,
        });
      }
      const upstream = await fetch(`${AI_BASE}/models`, {
        headers: { Authorization: `Bearer ${AI_KEY}` },
        signal: AbortSignal.timeout(20000),
      });
      const text = await upstream.text();
      res.writeHead(upstream.status, {
        'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      });
      res.end(text);
      return;
    }

    if (url.pathname === '/api/analyze' && req.method === 'POST') {
      const body = await readBody(req);
      const profile = analyze({
        text: body?.text || '',
        top: body?.top || [],
        heart: body?.heart || [],
        base: body?.base || [],
        concentration: body?.concentration || 'edp',
      });
      return json(res, 200, {
        name: profile.name,
        family: profile.family,
        metrics: profile.metrics,
        notes: profile.notes,
        confidence: profile.confidence,
        curve: profile.curve,
        narration: profile.narration,
        code: profile.code,
        claim: profile.claim,
        match: { scentId: profile.match.scent.id, name: profile.match.scent.name, score: profile.match.score },
      });
    }

    if (url.pathname === '/api/recommend' && req.method === 'POST') {
      const body = await readBody(req);
      const profile = analyze({
        top: body?.top || [], heart: body?.heart || [], base: body?.base || [],
        concentration: body?.concentration || 'edp',
      });
      const m = profile.metrics;
      const ranked = PRODUCTS.map((product) => {
        const scent = SCENT_BY_ID[product.scentId];
        const t = scent.traits;
        const dist = Math.hypot(
          (m.warmth - t.warmth) * 1.6, (m.weight - t.weight) * 1.3,
          (m.bright - t.bright) * 0.9, (m.sweet - t.sweet) * 0.7,
          (m.diffusion - t.diffusion) * 0.7,
        );
        const conc = product.conc === profile.concentration.id ? 1 : 0.78;
        return { product, scent, score: Math.exp(-dist * 1.3) * conc };
      }).sort((a, b) => b.score - a.score).slice(0, Number(body?.limit || 3));
      return json(res, 200, {
        items: ranked.map((r) => ({
          id: r.product.id, name: r.product.name, brand: r.product.brand,
          price: r.product.price, score: Number(r.score.toFixed(3)),
          scentId: r.scent.id, reason: `与你的 ${Math.round(m.warmth * 100)} 暖度 / ${Math.round(m.weight * 100)} 厚度最接近`,
        })),
      });
    }

    if (url.pathname === '/api/claim' && req.method === 'POST') {
      const body = await readBody(req);
      const code = String(body?.code || '');
      if (!/^SX-[A-Z0-9]{3}-[A-Z0-9]{4}$/.test(code)) return json(res, 400, { ok: false, error: 'invalid code' });
      if (claims.has(code)) return json(res, 200, { ok: false, reason: 'used', at: claims.get(code).at });
      const record = { at: new Date().toISOString(), productId: body?.productId || null };
      claims.set(code, record);
      return json(res, 200, { ok: true, ...record });
    }

    if (url.pathname === '/api/ai/chat/completions' && req.method === 'POST') {
      if (!AI_KEY) {
        return json(res, 503, {
          error: '服务端未配置 OPENAI_API_KEY。请在 .env 中设置，或在前端切换为本地模型。',
		  localFallback: true,
        });
      }
      const body = await readBody(req, 6 * 1024 * 1024);
      if (!body?.messages) return json(res, 400, { error: 'messages required' });
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 45000);
      try {
        const upstream = await fetch(`${AI_BASE}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${AI_KEY}`,
          },
          body: JSON.stringify({ ...body, model: body.model || AI_MODEL }),
          signal: controller.signal,
        });
        const text = await upstream.text();
        res.writeHead(upstream.status, {
          'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store',
        });
        res.end(text);
      } finally {
        clearTimeout(timer);
      }
      return;
    }

    // 静态文件
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/index.html';
    const filePath = path.resolve(ROOT, `.${pathname}`);
    if (!filePath.startsWith(ROOT + path.sep) && filePath !== ROOT) {
      return json(res, 403, { error: 'forbidden' });
    }
    let info;
    try { info = await stat(filePath); } catch { return json(res, 404, { error: 'not found', path: pathname }); }
    if (info.isDirectory()) {
      return res.writeHead(302, { Location: pathname.replace(/\/?$/, '/') + 'index.html' }).end();
    }
    const ext = path.extname(filePath).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
    };
    res.writeHead(200, headers);
    createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error('[server]', err);
    if (!res.headersSent) json(res, 500, { error: err.message });
    else res.end();
  }
});

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const item of list || []) {
      if (item.family === 'IPv4' && !item.internal) out.push(item.address);
    }
  }
  return [...new Set(out)];
}

server.listen(PORT, HOST, () => {
  const lan = lanAddresses();
  console.log('\n  闻见 SCENTSYN 已启动');
  console.log(`  → 本机：http://127.0.0.1:${PORT}`);
  if (HOST === '0.0.0.0') {
    for (const ip of lan) console.log(`  → 手机（同一 Wi-Fi）：http://${ip}:${PORT}`);
    if (!lan.length) console.log('  ! 未检测到局域网 IP');
  } else {
    console.log(`  ! 当前只监听 ${HOST}，手机无法访问；把 HOST 改为 0.0.0.0 后重启`);
  }
  console.log(`  AI: ${AI_KEY ? `${AI_MODEL} (代理已启用)` : '未配置，前端使用本地模型'}\n`);
});
