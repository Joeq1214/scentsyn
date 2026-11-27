# 闻见 SCENTSYN · 香调通感台

把香气翻译成看得见、听得见的东西。

![闻见 SCENTSYN 首屏](preview-hero.png)

输入前 / 中 / 后调与浓度，拆解为**冷暖、厚重、明暗、甜度、扩散、留香曲线**；同一组参数实时驱动**白噪音声场 + 主题轻音乐 + WebGL 动态画面**。用户也可以上传图片或音乐，反推偏好的香调并跳转。产品上可作为品牌插件嵌入淘宝详情页 / 微信小程序。

> 感官体验与文化科普辅助，不构成预测或功效宣称。商品为真实经典香水，价格为参考，链接为淘宝搜索，非品牌官方活动；领样为演示流程。

---

## 快速开始

```bash
# 需要 Node 20+；无 npm 依赖
node server/server.mjs
# → http://127.0.0.1:8787
```

启动后终端会同时打印局域网地址，例如：

```
→ 本机：http://127.0.0.1:8787
→ 手机（同一 Wi-Fi）：http://192.168.1.101:8787
```

## 手机上打不开？先看这四条

1. **不要在手机上双击 `index.html`**。本项目使用 ES Modules，`file://` 会被浏览器的 CORS 策略拦截，必须通过 HTTP 访问。
2. **手机不能访问 `127.0.0.1`**。在手机上，`127.0.0.1` 指的是手机自己。要打开电脑的局域网地址，如 `http://192.168.1.101:8787`。
3. **手机和电脑必须在同一个 Wi-Fi**，且电脑防火墙允许 Node.js 入站。Windows 首次启动时如果弹出防火墙提示，选择「允许访问」；或手动放行 8787 端口。
4. **部署时上传整个文件夹**，不要只传 `index.html`；`assets/`、`embed.html`、`docs/` 都需要一起上传。

如果公司/酒店 Wi-Fi 开启了 AP 隔离，设备之间无法互访，可以改用手机热点让电脑连接，或把项目部署到公网（Vercel / OSS / 自己的服务器）。

纯静态托管需要通过 HTTP 访问，**不能直接双击 `index.html`**（ES Module 会被 `file://` 的 CORS 拦截）。
AI 为可选：不配置时全部功能离线运行；配置后增加在线解读、图片理解与选品理由。

```bash
cp .env.example .env
# 填入 OPENAI_API_KEY / OPENAI_BASE_URL / OPENAI_MODEL
node server/server.mjs
```

## 静态构建与公网部署

```bash
npm install          # 可选，用于把 ES Module 打成单文件
npm run build        # 输出 dist/
npm run preview:static
```

`dist/` 是纯静态包，路径已相对化，可直接部署到 Vercel、GitHub Pages、OSS、COS、Nginx。
Vercel 配置见根目录 `vercel.json`，GitHub Pages 工作流见 `.github/workflows/pages.yml`，完整步骤见 [docs/DEPLOY.md](docs/DEPLOY.md)。Netlify / Cloudflare Pages 配置也已包含（`netlify.toml`、`wrangler.toml`）。

```bash
npx vercel login
npx vercel --prod
```

## 目录

```
index.html                 主站（调香台 / 通感台 / 反推 / 图谱 / 品牌接入）
embed.html                 品牌 iframe 插件（精简版）
assets/css/app.css         视觉系统
assets/js/data.js          16 香型 · 70+ 原料 · 16 声景/画面 · 经典香水目录
assets/js/model.js         解构引擎：解析、参数、留香曲线、香型匹配、推荐、反推映射
assets/js/audio.js         声景引擎：分层噪声 + 物理事件 + 生成式轻音乐 + 真实录音导入
assets/js/visual.js        WebGL2 画面引擎（11 种形态）
assets/js/charts.js        SVG 雷达 / 留香曲线 / 频谱
assets/js/reverse.js       图片色彩分析 + 音乐 BPM/调式/频谱分析
assets/js/ai.js            在线 AI 适配（OpenAI 兼容）
assets/js/ui.js            应用层
server/server.mjs          零依赖静态服务 + API 代理 + 领样核销
scripts/build-static.mjs   生成 dist/（可选 Rollup 单文件打包）
scripts/static-server.mjs  dist/ 的本地预览
tools/extract_loops.py     从真实录音提取无缝循环（去直流/交叉淡化/重采样）
docs/                      接入、API、音频、部署说明
tests/                     模型自测与离线音频自检
vercel.json                Vercel 构建配置
.github/workflows/pages.yml GitHub Pages 自动部署
```

## 这一版解决了什么

1. **AI 拆解**：中文/英文香原料自由输入（支持「前调：…中调：…后调：…」），按挥发速率与定香力计算三阶段权重；浓度参与冷暖、厚度、扩散与留香倍率修正，输出可复现的曲线与可解释文案。
2. **四调细化**：四大调各 4 个子调，共 16 个香型；每个子调有独立香方、场景、调式与商品映射，不再是一个「木质」打天下。
3. **白噪音不是 AI 生成的电流声**：由粉红/棕色噪声谱形 + 实时物理事件（浪、水滴、火、叶、鸟、纸、织物等）构成，经 24Hz 高通去直流、10.5kHz 高架衰减、压缩与卷积混响；噪声床首尾等功率交叉淡化，循环无爆音。
4. **参数联动**：五轴改变滤波器、LFO、事件密度、音乐密度/速度/混响与画面 uniforms，100–300ms 内平滑响应，不是切换预制音频。
5. **主题轻音乐**：按香型调式生成钢琴/马林巴/钟琴/弦乐/乌德/低音持续等配器，随机但可复现地编排，避免「循环 BGM」感。
6. **真实录音**：通感台「导入真实录音」会截取 16s、去直流、1.2s 等功率交叉淡化、无缝循环，并让合成床让位；批量处理用 `tools/extract_loops.py`。
7. **反推与跳转**：图片做色彩/明度/对比/暖色占比分析；音乐做 BPM、频谱质心、大小调、能量、打击感分析；可选视觉模型补充语义。默认 1.6s 后自动跳转到通感台（可关闭）。
8. **B2B 闭环**：嵌入代码、`postMessage` 事件契约、AI 智选理由、领样码一次核销、商品跳转，以及服务端 API。

![通感台](preview-stage.png)

## 设计约束

- **可复现**：同一配方 + 浓度 → 同一参数码与同一曲线；在线 AI 只增加语言与选品理由，不改写客观参数。
- **无外部依赖**：无框架、无 CDN、无字体请求，断网可用；WebGL2 不可用时退化为 CSS 渐变。
- **隐私**：图片/音乐分析全部在浏览器内完成；仅在你主动开启在线 AI 时才会发出文本或图片。
- **移动端**：单列布局、44px 触控目标、安全区适配，可直接放进小程序 `web-view`。

## 已知限制

- 内置声景是实时合成（不是录音采样）。若品牌要求「真实录音」，用导入功能或 `tools/extract_loops.py` 接入自有授权素材；详见 `docs/AUDIO.md`。
- 商品为市面上的真实经典香水，价格是常见参考价，会随渠道/容量变化；淘宝链接是搜索链接，不是品牌官方活动，接入时替换 `data.js` 的 `PRODUCTS` 或通过品牌目录接口下发。
- 领样核销在演示环境为内存 / localStorage，生产需接品牌库存与风控；真实品牌的领样活动需品牌方授权。
- 在线 AI 的 JSON Schema 依赖服务商支持；不支持时会自动退化为 `json_object`。

## 自测

```bash
node tests/model.test.mjs          # 解析 / 曲线 / 可复现 / 反推映射
# 浏览器打开 tests/audio-check.html  # 离线渲染 4s，检查峰值、直流、削波
```

## 路线图

- [ ] 品牌商品目录远程下发 + 库存校验
- [ ] 小程序原生组件（替代 web-view）
- [ ] 声景导出为多轨（白噪音 / 轻音乐分离）
- [ ] 真实录音素材包（授权采样）与自动场景匹配
- [ ] 配方收藏、对比与分享页
