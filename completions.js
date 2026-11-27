import { AI_BASE, AI_KEY, AI_MODEL, cors, json, missingKey } from '../../../lib/ai-proxy.mjs';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  if (!AI_KEY) return missingKey(res);
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (!body?.messages) return json(res, 400, { error: 'messages required' });
    const upstream = await fetch(`${AI_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${AI_KEY}`,
      },
      body: JSON.stringify({ ...body, model: body.model || AI_MODEL }),
    });
    const text = await upstream.text();
    res.status(upstream.status).setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json; charset=utf-8');
    res.send(text);
  } catch (err) {
    json(res, 502, { error: `上游请求失败：${err.message}` });
  }
}
