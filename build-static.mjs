#!/usr/bin/env node
/**
 * 生成纯静态站点到 dist/
 * - 只包含浏览器需要的文件，不含 server / tests / 开发脚本
 * - 所有路径保持相对路径，可直接部署在域名根目录或子路径（GitHub Pages）
 */
import { cp, mkdir, rm, writeFile, stat, readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

const FILES = ['index.html', 'embed.html'];
const DIRS = ['assets', 'docs'];

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

for (const file of FILES) {
  await cp(path.join(root, file), path.join(dist, file));
}
for (const dir of DIRS) {
  await cp(path.join(root, dir), path.join(dist, dir), { recursive: true });
}

// 可选：如果本地装了 rollup，就把 ES Module 合成单文件，减少手机端请求数
try {
  const { rollup } = await import('rollup');
  const bundle = async (input, output) => {
    const b = await rollup({ input: path.join(root, input) });
    await b.write({ file: path.join(root, output), format: 'esm' });
    await b.close();
  };
  await bundle('assets/js/ui.js', 'dist/assets/js/app.js');
  await bundle('assets/js/embed.js', 'dist/assets/js/embed.bundle.js');
  const jsDir = path.join(dist, 'assets/js');
  for (const entry of await readdir(jsDir)) {
    if (!['app.js', 'embed.bundle.js'].includes(entry)) await rm(path.join(jsDir, entry), { force: true });
  }
  const hashOf = async (p) => createHash('sha256').update(await readFile(p)).digest('hex').slice(0, 8);
  const cssV = await hashOf(path.join(dist, 'assets/css/app.css'));
  const appV = await hashOf(path.join(dist, 'assets/js/app.js'));
  const embedV = await hashOf(path.join(dist, 'assets/js/embed.bundle.js'));
  for (const [file, from, to] of [
    ['dist/index.html', 'assets/js/ui.js', `assets/js/app.js?v=${appV}`],
    ['dist/embed.html', 'assets/js/embed.js', `assets/js/embed.bundle.js?v=${embedV}`],
  ]) {
    const p = path.join(root, file);
    let html = await readFile(p, 'utf8');
    html = html.split(from).join(to);
    html = html.split('assets/css/app.css').join(`assets/css/app.css?v=${cssV}`);
    await writeFile(p, html);
  }
  console.log(`  JS 已打包为 app.js / embed.bundle.js（版本 ${appV}）`);
} catch (err) {
  console.warn(`  ! 未打包 JS（${err.message.split('\n')[0]}）；Vercel/GitHub CDN 下多文件也没问题`);
}

// GitHub Pages 默认用 Jekyll，.nojekyll 避免以下划线开头的文件被忽略
await writeFile(path.join(dist, '.nojekyll'), '');
await writeFile(path.join(dist, 'robots.txt'), 'User-agent: *\nAllow: /\n');

// 静态托管没有 /api，给出一次性的说明文件，避免误以为 AI 接口坏了
await writeFile(
  path.join(dist, 'DEPLOY-README.txt'),
  [
    '闻见 SCENTSYN — 静态构建',
    '',
    '这是一个纯前端静态站点，不包含 server/server.mjs。',
    '在线 AI、领样核销、商品目录接口需要单独部署后端，或改为浏览器直连（仅测试）。',
    '不配置后端时，页面会自动使用本地模型，所有核心功能可用。',
    '',
    `构建时间：${new Date().toISOString()}`,
    '',
  ].join('\n'),
);

const total = await (async () => {
  let bytes = 0;
  const walk = async (p) => {
    for (const entry of await readdir(p, { withFileTypes: true })) {
      const fp = path.join(p, entry.name);
      if (entry.isDirectory()) await walk(fp);
      else bytes += (await stat(fp)).size;
    }
  };
  await walk(dist);
  return bytes;
})();

console.log(`\n  dist/ 已生成：${(total / 1024 / 1024).toFixed(2)} MB\n`);
console.log('  本地预览：node scripts/static-server.mjs');
console.log('  部署 Vercel：npx vercel dist --prod');
console.log('  GitHub Pages：把 dist/ 推到 gh-pages 分支\n');
