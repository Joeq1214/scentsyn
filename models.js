import { AI_BASE, AI_KEY, cors, json, missingKey } from '../../lib/ai-proxy.mjs';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!AI_KEY) return missingKey(res);
  try {
    const upstream = await fetch(`${AI_BASE}/models`, {
      headers: { Authorization: `Bearer ${AI_KEY}` },
    });
    const text = await upstream.text();
    res.status(upstream.status).setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json; charset=utf-8');
    res.send(text);
  } catch (err) {
    json(res, 502, { error: `上游模型列表请求失败：${err.message}` });
  }
}
