// 真正会出现在屏幕上的图：把字面引用、CSS url()、以及运行时可达的解析表并起来。
// 用法: node jimeng/live-set.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'jimeng', 'manifest-all.json'), 'utf8')).targets;
const byFile = new Map(manifest.map((t) => [t.file, t]));

const live = new Set();
const why = new Map();
function add(p, reason) {
  const key = String(p).replace(/^\.?\//, '').replace(/^public\//, '');
  if (!live.has(key)) why.set(key, reason);
  live.add(key);
}

// 1. 除资源声明表之外的字面引用与 CSS url()
const DECL = new Set(['uiR5Assets.js', 'uiR3Assets.js']);
(function scan(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { scan(p); continue; }
    if (!/\.(js|css|html|mjs)$/.test(e.name)) continue;
    const t = fs.readFileSync(p, 'utf8');
    const rel = path.relative(ROOT, p).replace(/\\/g, '/');
    if (!DECL.has(e.name)) {
      for (const m of t.matchAll(/['"]([^'"\n]{0,200}?\.(?:png|jpg|jpeg|webp))['"]/gi)) add(m[1], '字面引用 ' + rel);
      for (const m of t.matchAll(/url\((['"]?)([^)'"]+\.(?:png|jpg|jpeg|webp|svg))\1\)/gi)) add(m[2], 'CSS url() ' + rel);
    }
  }
})(path.join(ROOT, 'src'));
const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
for (const m of idx.matchAll(/['"]([^'"\n]{0,200}?\.(?:png|jpg|jpeg|webp|svg))['"]/gi)) add(m[1], 'index.html');

// 2. 运行时可达的解析表：cardArtwork(任意卡 id)、enemyBattleArt(任意敌人)、地图楼层背景
const mod = await import(pathToFileURL(path.join(ROOT, 'src/ui/uiR5Assets.js')).href);
const { cards } = await import(pathToFileURL(path.join(ROOT, 'src/core/data.js')).href);
for (const id of Object.keys(cards)) {
  const u = mod.r5CardArtUrl(id);
  if (u) add(u, 'cardArtwork(' + id + ') 可达');
}
for (const e of mod.r5EnemyAssetEntries()) add(e.battlePath, 'enemyBattleArt(' + e.enemyId + ') 可达');
for (const [k, v] of Object.entries(mod.R5_MAP_STAGE_BACKGROUNDS)) add(v.url, 'mapStageBackgroundForFloor 可达 ' + k);
add(mod.R5_TOKENS.cost, 'refined.css 费用令牌');

// 3. 对照清单
const inManifest = [...live].filter((f) => byFile.has(f));
const notInManifest = [...live].filter((f) => !byFile.has(f));
const catCount = {};
for (const f of inManifest) { const c = byFile.get(f).cat; catCount[c] = (catCount[c] || 0) + 1; }

console.log('运行时真正会显示的位图（在重刷清单里能对上的）:', inManifest.length);
console.table(Object.entries(catCount).map(([k, v]) => ({ 类别: k, 张数: v })));
console.log('\n清单外还要动的（图集/矢量/未收录）:', notInManifest.length);
for (const f of notInManifest) console.log('  ', f, '←', why.get(f));

const alpha = inManifest.filter((f) => byFile.get(f).alpha);
console.log(`\n其中带透明: ${alpha.length}`);
fs.writeFileSync(path.join(ROOT, 'jimeng', 'live-set.json'), JSON.stringify({ at: new Date().toISOString(), live: inManifest, alpha, extra: notInManifest }, null, 1), 'utf8');
console.log('写入 jimeng/live-set.json');
