# 品牌插件接入

## 1. iframe（最快）

把下面一段贴进淘宝详情页自定义模块、品牌官网或小程序 `web-view`：

```html
<iframe
  src="https://your-domain.com/embed.html?brand=MOSS%20%26%20SALT&accent=%23c8a06a&scent=cedar-fog&url=https%3A%2F%2Fshop.example.com%2Fitem%2F123"
  title="闻见 · 香调通感台"
  style="width:100%;height:760px;border:0;border-radius:16px"
  loading="lazy"
  allow="autoplay"
></iframe>
<script>
  window.addEventListener('message', (e) => {
    if (e.data?.source !== 'scentsyn') return;
    switch (e.data.type) {
      case 'scentsyn:ready':  console.log('插件就绪', e.data.payload); break;
      case 'scent:change':    console.log('参数变化', e.data.payload); break;
      case 'sample:claim':    fetch('/api/claim', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(e.data.payload) }); break;
      case 'product:click':   console.log('商品点击', e.data.payload); break;
    }
  });
</script>
```

### 查询参数

| 参数 | 说明 | 示例 |
| --- | --- | --- |
| `scent` | 初始香型 id | `cedar-fog` |
| `c` | 浓度 id | `edp` / `parfum` |
| `brand` | 品牌名，显示在左上角 | `MOSS%20%26%20SALT` |
| `accent` | 品牌色（URL 编码） | `%23c8a06a` |
| `url` | 「查看同款」跳转地址 | 商品详情页 |
| `claim` | 领样核销接口（可选） | `https://brand.example.com/api/claim` |

### 事件

所有事件都带 `source: 'scentsyn'`，payload 如下：

| type | 时机 | payload |
| --- | --- | --- |
| `scentsyn:ready` | 组件初始化完成 | `{ brand, scentId, code }` |
| `scent:change` | 初始香型确定 / 参数变化 | `{ scentId, metrics, code, share }` |
| `sample:claim` | 用户点击领样 | `{ code, productId, scentId }` |
| `product:click` | 点击商品 CTA | `{ productId, url }` |

> 生产环境请校验 `event.origin`，不要无条件信任 `message`。

## 2. 小程序

微信小程序用 `web-view` 承载：

```xml
<web-view src="https://your-domain.com/embed.html?scent=rose-velvet&brand=ORRIS" bindmessage="onMessage" />
```

`bindmessage` 只在特定时机触发（返回、分享等），因此**领样核销建议由 web-view 内的 H5 直接请求品牌接口**（`claim` 参数），或由 H5 跳转 `wx.miniProgram.navigateTo`（需引入微信 JSSDK）。

淘宝详情页对 iframe 有白名单限制，实际投放通常需要：
- 淘宝开放平台「详情页装修」组件，或
- 品牌自营落地页 + 淘宝客链接跳转。

## 3. 品牌目录

默认读取 `assets/js/data.js` 的 `PRODUCTS`。接入时两种方式：

1. **构建期替换**：直接改 `PRODUCTS`（字段：`id, scentId, brand, name, conc, ml, price, tag, note`）。
2. **运行期下发**：在 `index.html` 引入前注入：

```html
<script>window.SCENTSYN_CATALOG_URL = '/api/catalog';</script>
```

（当前版本 UI 读取静态目录；如需远程目录，可让 `/api/catalog` 返回同结构 JSON 并替换 `PRODUCTS` 的 import，或提 PR。）

## 4. 领样码

- 码由配方 + 浓度确定性生成，格式 `SX-ABC-DEFG`，同一配方恒定。
- 演示环境：`POST /api/claim` 内存记录，一次有效；纯静态时用 localStorage。
- 生产环境：把 `claim` 接口指向品牌库存系统，校验码 + 库存 + 风控，成功后回写核销状态。

## 5. 主题与品牌化

- 主色：`--gold`（以及 `--accent`）由 `accent` 参数覆盖。
- 字体：默认宋体标题 + 系统无衬线，不加载外部字体，适合国内网络环境。
- 文案：品牌名、商品、价格、免责声明建议按品牌法务口径替换。

## 6. 性能

- 首屏无图片、无字体、无第三方脚本；主 JS 约 60KB（未压缩）。
- 两个 WebGL 画布在移动端自动降 DPR 至 1.75，并在离开视口时暂停。
- 音频仅在用户手势后创建 `AudioContext`，符合自动播放策略。
