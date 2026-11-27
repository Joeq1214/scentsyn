param(
  [Parameter(Mandatory = $true)][string]$Token,
  [int]$OriginPort = 8787,
  [switch]$InstallService
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$cf = Join-Path $root 'tools\cloudflared.exe'

if (-not (Test-Path $cf)) {
  Write-Host 'cloudflared.exe 不存在，正在下载…' -ForegroundColor Yellow
  New-Item -ItemType Directory -Force -Path (Split-Path $cf) | Out-Null
  $urls = @(
    'https://ghfast.top/https://github.com/cloudflare/cloudflared/releases/download/2026.11.2/cloudflared-windows-amd64.exe',
    'https://github.com/cloudflare/cloudflared/releases/download/2026.11.2/cloudflared-windows-amd64.exe'
  )
  $ok = $false
  foreach ($u in $urls) {
    Write-Host "尝试：$u"
    & curl.exe -L --fail --connect-timeout 20 -o $cf $u
    if ($LASTEXITCODE -eq 0 -and (Test-Path $cf)) { $ok = $true; break }
  }
  if (-not $ok) { throw 'cloudflared 下载失败。请手动下载到 tools\cloudflared.exe。' }
}

# 检查本地源站
try {
  $probe = Invoke-WebRequest "http://127.0.0.1:$OriginPort/" -UseBasicParsing -TimeoutSec 4
  Write-Host "源站 OK：http://127.0.0.1:$OriginPort" -ForegroundColor Green
} catch {
  Write-Warning "源站 http://127.0.0.1:$OriginPort 没有响应。请先在另一个窗口运行：node server/server.mjs（或 node scripts/static-server.mjs 8788）"
}

if ($InstallService) {
  Write-Host '安装 Windows 服务需要管理员权限…' -ForegroundColor Yellow
  & $cf service install $Token
  if ($LASTEXITCODE -eq 0) {
    Write-Host '已安装。之后开机自动启动；域名固定。' -ForegroundColor Green
  }
  exit $LASTEXITCODE
}

Write-Host ''
Write-Host 'Named Tunnel 启动中… 关闭此窗口即停止。' -ForegroundColor Cyan
Write-Host "请在 Cloudflare Zero Trust → Networks → Tunnels 中给这个 Tunnel 配置 Public Hostname，例如：" -ForegroundColor Cyan
Write-Host "  scent.example.com → HTTP → localhost:$OriginPort" -ForegroundColor Cyan
Write-Host ''
& $cf tunnel run --token $Token
