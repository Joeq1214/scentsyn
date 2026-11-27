/** Vercel Serverless：OpenAI 兼容代理共享配置 */
export const AI_BASE = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
export const AI_KEY = process.env.OPENAI_API_KEY || '';
export const AI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

export function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
}

export function json(res, status, body) {
  cors(res);
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.send(typeof body === 'string' ? body : JSON.stringify(body));
}

export function missingKey(res) {
  json(res, 503, {
    error: '服务端未配置 OPENAI_API_KEY。请在 Vercel 项目环境变量中设置。',
    localFallback: true,
  });
}
