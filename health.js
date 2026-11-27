import { AI_KEY, AI_MODEL, cors, json } from '../lib/ai-proxy.mjs';

export default function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  json(res, 200, {
    ok: true,
    ai: Boolean(AI_KEY),
    model: AI_KEY ? AI_MODEL : null,
    claim: false,
    time: new Date().toISOString(),
  });
}
