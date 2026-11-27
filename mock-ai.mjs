#!/usr/bin/env node
/** 本地 mock OpenAI 兼容接口，用于验证在线 AI 解读/选品链路 */
import http from 'node:http';

const reading = {
  title: '雾中冷杉',
  summary: '这是一支把温度压低的木质香：佛手柑先划开空气，雪松与冷杉立起笔直的骨架，龙涎把雾留在皮肤上。',
  insights: [
    { label: '冷暖', text: '暖度 30/100，属于偏冷的木质结构，适合清晨或空调房。' },
    { label: '厚度', text: '厚度 72/100，基底扎实但不闷，建议一次 2 喷。' },
    { label: '留香', text: '峰值约在 1 小时 10 分，曲线在 9 小时后收尾。' },
  ],
  tags: ['冷雾', '木质', '通勤'],
  curveNote: '前 20 分钟佛手柑最亮，1 小时后雪松成为主体，6 小时后只剩龙涎与白麝香。',
};

const picks = {
  items: [
    { id: 'p-cedar-fog', reason: '与你 30 的暖度 / 72 的厚度几乎重合，浓度同为淡香精。' },
    { id: 'p-iris-powder', reason: '同样偏冷，粉感能补足你配方里的鸢尾。' },
  ],
};

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    });
    res.end();
    return;
  }
  if (req.method === 'GET' && /\/models$/.test(req.url)) {
    const out = JSON.stringify({
      object: 'list',
      data: [{ id: 'mock-gpt-4o' }, { id: 'mock-reasoner' }, { id: 'mock-mini' }, { id: 'mock-prose' }],
    });
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Content-Length': Buffer.byteLength(out),
    });
    res.end(out);
    return;
  }
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const body = (() => { try { return JSON.parse(raw); } catch { return {}; } })();
  const text = JSON.stringify(body.messages || '');
  const isPing = text.includes('只回复 OK');
  const isPick = !isPing && (text.includes('选品') || text.includes('商品'));
  const isProse = body.model === 'mock-prose' && !isPing;
  const prose = [
    '雾中冷杉',
    '',
    '这是一支把温度压低的木质香：佛手柑先划开空气，雪松与冷杉立起笔直的骨架，龙涎把雾留在皮肤上。',
    '冷暖：暖度 30/100，属于偏冷的木质结构，适合清晨或空调房。',
    '厚度：厚度 72/100，基底扎实但不闷，建议一次 2 喷。',
    '留香：峰值约在 1 小时 10 分，曲线在 9 小时后收尾。',
  ].join('\n');
  const content = isPing ? 'OK' : isProse ? prose : JSON.stringify(isPick ? picks : reading);
  const payload = {
    id: 'mock',
    object: 'chat.completion',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
  };
  const out = JSON.stringify(payload);
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Content-Length': Buffer.byteLength(out),
  });
  res.end(out);
});

server.listen(9911, '127.0.0.1', () => console.log('mock ai on 9911'));
