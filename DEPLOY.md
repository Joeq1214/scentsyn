# 部署到公网

## 1. 构建静态包

```bash
npm install          # 只为安装 rollup（可选）
npm run build        # 生成 dist/
npm run preview:static
# → http://127.0.0.1:8788
```

`dist/` 只包含浏览器需要的文件：

```
dist/
  index.html
  embed.html
  assets/css/app.css
  assets/js/app.js          # 由 rollup 打成单文件
  assets/js/embed.bundle.js
  assets/favicon.svg
  docs/*.md
  .nojekyll
  robots.txt
```

所有资源都是相对路径，放在域名根目录或 `https://user.github.io/repo/` 子路径都能工作。
移动端已设置 `viewport-fit=cover`、`width=device-width`，并有 390px 以下的单列布局。

## 2. Vercel（推荐，永久 HTTPS）

项目根目录的 `vercel.json` 已配置：

```json
{
  "buildCommand": "node scripts/build-static.mjs",
  "outputDirectory": "dist",
  "framework": null
}
```

首次使用需要登录（这一步必须有你的账号）：

```bash
npx vercel login
npx vercel --prod
```

或者只部署已经构建好的 `dist/`：

```bash
npm run build
npx vercel dist --prod
```

Vercel 会输出形如 `https://scentsyn-xxxx.vercel.app` 的永久 HTTPS 地址。
也可以在 Vercel 控制台导入 GitHub 仓库，之后每次 push 自动部署。

> 本环境没有 Vercel 账号/Token，所以 `npx vercel --prod` 会报
> `No existing credentials found. Please run vercel login or pass --token`。
> 给我一个 Vercel Token（`vercel tokens create`）即可完成永久部署。

## 3. Netlify（永久 HTTPS）

`netlify.toml` 已配置构建命令和 `dist` 发布目录。

```bash
npx netlify-cli login
npx netlify-cli deploy --prod --dir=dist
```

也可以只在 CI/命令行里用 Token：

```bash
$env:NETLIFY_AUTH_TOKEN="你的 Token"
npx netlify-cli deploy --prod --dir=dist
```

首次部署会创建站点，输出形如 `https://<name>.netlify.app` 的永久地址。

## 4. Cloudflare Pages（永久 HTTPS）

### 4.1 GitHub 自动部署（推荐）

1. 把本项目 push 到 GitHub 仓库（不要提交 `node_modules`、`dist`、`.env`）；
2. Cloudflare Dashboard → **Workers & Pages** → **Create application** → **Pages** → **Connect to Git**；
3. 选择仓库，项目名填 `scentsyn`，生产分支 `main`；
4. Build settings：
   - Framework preset：**None**
   - Build command：`npm install --include=dev && node scripts/build-static.mjs`
   - Build output directory：`dist`
   - Root directory：`/`（仓库根目录）
5. Environment variables：`NODE_VERSION=20`（也可以依赖 `.nvmrc`）；
6. Save and Deploy，得到 `https://scentsyn.pages.dev`（名字被占用时是 `scentsyn-xxx.pages.dev`）。

之后每次 push 到 `main` 都会自动构建发布。静态站没有 `/api`，AI 请用浏览器直连，或后续加 Pages Functions。

### 4.2 直接上传（不用 Git）

`wrangler.toml` 已配置 `pages_build_output_dir = "dist"`。

```bash
npx wrangler login
npx wrangler pages project create scentsyn --production-branch main
npx wrangler pages deploy dist --project-name scentsyn
```

CI 里用 `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` 代替登录。输出形如
`https://scentsyn.pages.dev` 的永久地址。

## 5. GitHub Pages（永久 HTTPS）

仓库已包含 `.github/workflows/pages.yml`：

1. 创建 GitHub 仓库并 push 本项目；
2. 仓库 Settings → Pages → Build and deployment → Source 选择 **GitHub Actions**；
3. 推送 `main` 分支后，Actions 会自动：
   - `npm install`
   - `node scripts/build-static.mjs`
   - 上传 `dist/` 并发布。

地址为 `https://<user>.github.io/<repo>/`。相对路径已适配子路径。

> 本环境没有 git、GitHub 账号或 Token，无法代替你 push。

## 6. 其他静态托管

`dist/` 可直接上传到阿里云 OSS、腾讯云 COS、Nginx、Cloudflare Pages、Netlify、对象存储 + CDN。
只要满足：

- 默认首页指向 `index.html`；
- `.js` 返回 `text/javascript`；
- 不要开启“仅允许根路径”的重写规则（资源是相对路径）。

## 7. 静态版的限制

- 纯静态包（OSS / GitHub Pages / Netlify / Cloudflare Pages）没有 `/api/*`：在线 AI 代理、领样核销、服务端商品目录不可用。
- 核心功能（调香、参数、声景、画面、图片/音乐反推、本地推荐）全部在浏览器内运行，不依赖后端。
- Vercel 版本会同时部署 `api/` 下的 Serverless Functions（`/api/health`、`/api/ai/models`、`/api/ai/chat/completions`）。在 Vercel 项目环境变量里配置 `OPENAI_API_KEY` 后，即可使用「服务端代理」；否则请用「浏览器直连」（仅测试）。
- 想保留领样核销：把 `server/server.mjs` 部署到 Node 主机（或改写成 Vercel Functions）。

> 本项目不使用 Quick Tunnel / ngrok 等临时内网穿透；生产地址必须来自 Vercel、Netlify、Cloudflare Pages，或「本地主机 + 固定域名」的正式 Named Tunnel。
>
> Named Tunnel 不是 Quick Tunnel：域名固定、重连不变，但需要你的域名 + Cloudflare 账号，且电脑必须常开。步骤见 [NAMED-TUNNEL.md](NAMED-TUNNEL.md)。
- 静态版默认不配置 API Key；如需在线 AI，可在「品牌接入 → 在线 AI」选择浏览器直连（仅测试，不建议生产）。
