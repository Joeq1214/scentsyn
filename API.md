# API 规格

Base URL：`http://127.0.0.1:8787`（部署后替换为你的域名）。
所有响应为 JSON；CORS 为 `*`，生产环境请收紧。

## GET /api/health

```json
{
  "ok": true,
  "ai": true,
  "model": "gpt-4o-mini",
  "claim": true,
  "brand": "闻见 SCENTSYN",
  "time": "2026-01-01T00:00:00.000Z"
}
```

`ai` 表示服务端是否配置了 `OPENAI_API_KEY`。

## GET /api/ai/models

代理拉取上游模型列表，供前端「拉取模型」按钮使用。

```bash
curl http://127.0.0.1:8787/api/ai/models
```

成功时原样返回上游：

```json
{
  "object": "list",
  "data": [
    { "id": "gpt-4o-mini" },
    { "id": "gpt-4o" }
  ]
}
```

未配置 Key 时返回 `503 { "error": "...", "localFallback": true }`。

## POST /api/analyze

请求：

```json
{
  "text": "前调 佛手柑、海盐；中调 橙花；后调 白麝香、雪松",
  "top": ["bergamot", "sea-salt"],
  "heart": ["neroli"],
  "base": ["white-musk", "cedar"],
  "concentration": "edp"
}
```

`text` 与数组可只传一种。返回：

```json
{
  "name": "海盐柑橘",
  "family": "fresh",
  "metrics": {
    "warmth": 0.39, "weight": 0.31, "bright": 0.84,
    "sweet": 0.36, "diffusion": 0.79,
    "longevity": 5.8, "intensity": 0.77
  },
  "notes": { "top": [], "heart": [], "base": [] },
  "confidence": 0.83,
  "curve": [{ "t": 0, "v": 0.94 }, { "t": 0.05, "v": 0.98 }],
  "narration": [{ "key": "temperature", "label": "冷暖", "text": "…" }],
  "code": "eyJzIjoi…",
  "claim": "SX-ABC-DEFG",
  "match": { "scentId": "citrus-salt", "name": "海盐柑橘", "score": 0.91 }
}
```

`curve` 为归一化留香强度（0–1），横轴单位小时，末端为预测留香。

## POST /api/recommend

```json
{
  "top": ["bergamot"], "heart": ["rose"], "base": ["musk"],
  "concentration": "edp", "limit": 3
}
```

返回按相似度排序的商品：

```json
{
  "items": [
    { "id": "p-salt-citrus", "name": "Colonia 古龙水", "brand": "Acqua di Parma",
      "price": 1150, "score": 0.87, "scentId": "citrus-salt",
      "reason": "与你的 39 暖度 / 31 厚度最接近" }
  ]
}
```

## POST /api/claim

```json
{ "code": "SX-ABC-DEFG", "productId": "p-cedar-fog" }
```

- `200 { ok: true, at, productId }`：核销成功（内存记录，重启清空）
- `200 { ok: false, reason: "used" }`：已核销
- `400 { ok:false, error:"invalid code" }`：格式错误

生产替换为品牌库存系统；建议加签名、限流与门店维度。

## POST /api/ai/chat/completions

OpenAI 兼容代理。请求体原样转发到 `OPENAI_BASE_URL/chat/completions`，服务端注入 `Authorization` 与默认 `model`。未配置 Key 时返回：

```json
{ "error": "服务端未配置 OPENAI_API_KEY…", "localFallback": true }
```

前端会自动回退到本地模型，不中断体验。

### 环境变量

```bash
PORT=8787
HOST=127.0.0.1
OPENAI_API_KEY=sk-...
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4o-mini
```

也支持把兼容网关（Azure OpenAI、DeepSeek、Moonshot、通义等）填进 `OPENAI_BASE_URL`，只要兼容 `/chat/completions`。

## 前端直连 vs 服务端代理

| 方式 | 适用 | 风险 |
| --- | --- | --- |
| 本地模型 | 默认 | 无 |
| 服务端代理 | 生产推荐 | Key 不落地浏览器，可审计 |
| 浏览器直连 | 仅演示 | Key 暴露在 localStorage / 网络面板 |

## 部署

- 任意 Node 20 环境：`node server/server.mjs`（可配合 pm2 / systemd / Docker）。
- Vercel：根目录 `api/` 下已带 `health`、`ai/models`、`ai/chat/completions` Serverless Functions；在 Vercel 项目里配置 `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL`，再选「服务端代理」即可。
- 纯静态 OSS / GitHub Pages：没有 `/api/*`，请使用「浏览器直连」，或把 Node 服务单独部署。
- 建议给 `/api/ai` 加限流（如 10 req/min/IP）与用量日志。

## 接入失败排查

前端「在线 AI」现在有四个按钮：**保存 / 拉取模型 / 测试连接 / 测试解读**。
推荐顺序：填 Base URL + Key →「拉取模型」→ 选模型 →「测试连接」→「测试解读」。

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `404` | Base URL 少了 `/v1`，或静态站点没有 `/api` 后端 | 拉取模型会自动尝试 `base/v1` 与 `base`；静态站请切「浏览器直连」 |
| `401 / 403` | Key 错误、过期，或站点要求额外鉴权头 | 检查 Key；部分中转站要求 `Authorization: Bearer`，Azure 用 `api-key`（本项目未内置） |
| `Failed to fetch` | 浏览器 CORS 拦截、网络不通、HTTPS 页面调 HTTP API | 换「服务端代理」；或让 API 站允许 CORS；HTTP API 改用 https |
| `200 但没有模型列表` | 该站不实现 `/models` | 手动填模型名，直接「测试连接」 |
| `HTTP 451` + `PROXY_GENERATION_DISABLED` / `AI Studio` | 中转站的 Gemini AI Studio 上游通道被 Google 禁用 | 换非 Gemini 模型/分组，或换站；不是你的 Key/CORS 问题 |
| 超时 | 接口站慢/被墙 | 换线路或代理 |
| `未开启在线 AI` | 模式仍是「本地模型」 | 点「拉取模型」或「测试连接」会自动切到直连 |
| 测试解读 400 | 模型不支持 `response_format` | 代码会自动去掉 schema 重试；仍失败可换模型 |

> 「拉取模型」和「测试连接」会先读取输入框并自动保存，不会再出现「改了 Key 但测试还是旧配置」的问题。

