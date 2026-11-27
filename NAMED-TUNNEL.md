# Cloudflare Named Tunnel（固定域名，本地主机）

> 这是「正式命名隧道」，不是 `trycloudflare.com` 的临时 Quick Tunnel。
> 域名固定、断线重连不变；但**电脑必须开机，cloudflared 和站点进程必须常驻**。

## 和 Quick Tunnel 的区别

| | Quick Tunnel | Named Tunnel |
| --- | --- | --- |
| 命令 | `cloudflared tunnel --url ...` | `cloudflared tunnel run --token ...` |
| 域名 | 随机 `*.trycloudflare.com` | 你自己的域名/子域名 |
| 重启后 | URL 可能变化 | URL 不变 |
| 账号 | 不需要 | 需要 Cloudflare 账号 + 已接入的域名 |
| 电脑关机 | 失效 | 失效（除非源站上云） |

## 前置条件

1. 一个已把 NS 接入 Cloudflare 的域名（例如 `example.com`）；
2. Cloudflare 账号；
3. 这台电脑保持开机，Node 站点进程 + cloudflared 常驻；
4. 建议使用 Node 服务 `server/server.mjs`（8787）作为源站，这样 AI 代理/领样接口也能用；纯静态则用 `scripts/static-server.mjs 8788`。

## 方式 A：Dashboard 创建（最简单）

1. Cloudflare Dashboard → **Zero Trust → Networks → Tunnels**；
2. **Create a tunnel** → 选 **Cloudflared** → 名称 `scentsyn`；
3. 复制页面给出的 **Tunnel Token**（一长串 `eyJ...`）；
4. 在该 Tunnel 的 **Public Hostname** 添加：
   - Subdomain: `scent`
   - Domain: `example.com`
   - Service: `http://localhost:8787`（或 `http://localhost:8788`）
5. 本机运行：

```powershell
tools\cloudflared.exe tunnel run --token <TUNNEL_TOKEN>
```

或使用项目脚本（会自动下载 cloudflared 并检查源站）：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\run-named-tunnel.ps1 -Token "<TUNNEL_TOKEN>" -OriginPort 8787
```

6. 访问 `https://scent.example.com`。

## 方式 B：CLI + 登录

```powershell
cloudflared tunnel login
cloudflared tunnel create scentsyn
cloudflared tunnel route dns scentsyn scent.example.com
cloudflared tunnel run scentsyn
```

`tunnel create` 会在 `%USERPROFILE%\.cloudflared\` 生成凭证；用 `config.yml` 指定 ingress：

```yaml
tunnel: scentsyn
credentials-file: C:\Users\<you>\.cloudflared\<tunnel-id>.json
ingress:
  - hostname: scent.example.com
    service: http://localhost:8787
  - service: http_status:404
```

## 让站点和隧道常驻

### 1. 站点进程

用任务计划程序（Task Scheduler）在登录时启动：

```powershell
schtasks /Create /TN "SCENTSYN Origin" /SC ONLOGON /RL LIMITED /TR "cmd /c cd /d C:\path\to\scentsyn && node server/server.mjs"
```

纯静态则把命令换成 `node scripts/static-server.mjs 8788`。

### 2. cloudflared 服务（需管理员）

```powershell
cloudflared service install <TUNNEL_TOKEN>
```

或同样用任务计划程序启动 `cloudflared tunnel run --token ...`。断网重连后 cloudflared 会自动重连，域名不变。

## 注意

- 电脑关机/休眠/断网时，地址会无法访问；这是本地主机的物理限制。
- 不要把 API Key 放前端；用 `server/server.mjs` 的代理。
- 建议给 hostname 加 Cloudflare Access 或 WAF 限流，避免公开的 AI 代理被刷。
- 隧道 token 等同于服务器凭证，不要提交到 Git。

## 需要我代做时，给我

- 域名（例如 `example.com`）和想要的子域名（例如 `scent`）；
- Tunnel Token（Dashboard 创建后复制），或 Cloudflare API Token（Account: Cloudflare Tunnel Edit、Zone: DNS Edit）+ Account ID / Zone ID；
- 源站用 8787（含 API）还是 8788（纯静态）。

我可以用这些创建一个固定域名的 Named Tunnel，并把开机自启脚本一起配好。
