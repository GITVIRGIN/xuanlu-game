// 生成对比预览页：左边原图，右边即梦重制图，手机竖屏也能看。
// 用法: node jimeng/build-preview.mjs [--limit N]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = process.env.FFMPEG_BIN || 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
const OUT = path.join(ROOT, 'jimeng', 'preview');
const IMG = path.join(OUT, 'img');
const limitIdx = process.argv.indexOf('--limit');
const LIMIT = limitIdx >= 0 ? Number(process.argv[limitIdx + 1]) : Infinity;
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(IMG, { recursive: true });

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'jimeng', 'manifest-all.json'), 'utf8')).targets;
const byFile = new Map(manifest.map((t) => [t.file, t]));
const ledger = fs.readFileSync(path.join(ROOT, 'jimeng', 'ledger.jsonl'), 'utf8').trim().split(/\r?\n/).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const latest = new Map();
for (const r of ledger) if (r.file) latest.set(r.file, r);
const done = [...latest.values()].filter((r) => r.status === 'done' && byFile.has(r.file) && fs.existsSync(path.join(ROOT, 'public', r.file)));

const CN = { cards: '卡牌卡面', enemies: '敌人立绘', backgrounds: '场景背景', 'map-backgrounds': '地图全景', panels: '界面面板', effects: '特效', icons: '图标', buttons: '按钮', tokens: '令牌' };
const ORDER = ['map-backgrounds', 'backgrounds', 'enemies', 'cards', 'panels', 'effects'];
done.sort((a, b) => (ORDER.indexOf(byFile.get(a.file).cat) - ORDER.indexOf(byFile.get(b.file).cat)) || String(a.display || a.file).localeCompare(String(b.display || b.file)));

const jpg = (src, dst, w, q) => execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', src, '-vf', `scale=${w}:-1`, '-frames:v', '1', '-q:v', String(q), dst], { timeout: 120000 });

const rows = [];
for (const r of done.slice(0, LIMIT)) {
  const t = byFile.get(r.file);
  const beforePath = path.join(ROOT, 'jimeng', 'backup', r.file);
  if (!fs.existsSync(beforePath)) continue;
  const i = rows.length;
  jpg(beforePath, path.join(IMG, `b${i}.jpg`), 640, 6);
  jpg(path.join(ROOT, 'public', r.file), path.join(IMG, `a${i}.jpg`), 640, 6);
  rows.push({ cat: CN[t.cat] || t.cat, name: t.display || r.file, file: r.file, dims: `${t.w}×${t.h}`, ratio: t.ratio, res: r.resolution, credits: r.quote?.maxCredits ?? null, alpha: !!t.alpha, before: `img/b${i}.jpg`, after: `img/a${i}.jpg` });
}

const shots = [];
for (const [key, label] of [['01-主菜单', '主菜单'], ['03-地图路线', '地图路线'], ['04-牌桌对战', '牌桌对战'], ['05-战斗记录与状态', '状态面板'], ['07-手机竖屏牌桌', '手机竖屏']]) {
  const b = path.join(ROOT, 'jimeng', 'shots', 'before', key + '.png');
  const a = path.join(ROOT, 'jimeng', 'shots', 'after', key + '.png');
  if (!fs.existsSync(b) || !fs.existsSync(a)) continue;
  const i = shots.length;
  jpg(b, path.join(IMG, `s${i}b.jpg`), 1100, 4);
  jpg(a, path.join(IMG, `s${i}a.jpg`), 1100, 4);
  shots.push({ label, before: `img/s${i}b.jpg`, after: `img/s${i}a.jpg` });
}

const credits = rows.reduce((a, r) => a + (r.credits || 0), 0);
const failed = [...latest.values()].filter((r) => r.status === 'failed');
const alphaN = rows.filter((r) => r.alpha).length;

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>玄箓行 · 即梦重制对比</title>
<style>
:root{--paper:#f6f3ec;--ink:#1a1712;--muted:#6c6455;--rule:#dcd4c4;--verm:#9d2b1f}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.75 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;padding-bottom:90px}
.wrap{max-width:1120px;margin:0 auto;padding:40px 20px}
h1{font-size:36px;line-height:1.2;margin:0 0 8px;font-weight:600}
.lead{color:var(--muted);margin:0 0 26px;max-width:62ch}
.facts{display:flex;flex-wrap:wrap;gap:6px 26px;border-top:1px solid var(--rule);border-bottom:1px solid var(--rule);padding:14px 0;margin:0 0 30px;font-size:13.5px;color:var(--muted)}
.facts b{color:var(--ink);font-weight:600}
h2{font-size:13px;letter-spacing:.16em;color:var(--muted);font-weight:600;margin:38px 0 2px;border-bottom:1px solid var(--rule);padding-bottom:8px}
.item{padding:20px 0;border-bottom:1px dotted var(--rule)}
.item h3{margin:0 0 2px;font-size:19px;font-weight:600}
.item h3 span{font-size:12.5px;color:var(--muted);font-weight:400;margin-left:10px}
.meta{font-size:12.5px;color:var(--muted);margin:0 0 12px;word-break:break-all}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.pair figure{margin:0}
.pair img{width:100%;display:block;border:1px solid var(--rule);background:#241f18}
.pair figcaption{font-size:12px;color:var(--muted);padding-top:6px;letter-spacing:.06em}
.note{font-size:13px;color:var(--muted);border-left:2px solid var(--rule);padding-left:14px;margin:18px 0}
@media (max-width:660px){.pair{grid-template-columns:1fr}h1{font-size:27px}.wrap{padding:26px 14px}}
</style></head><body><div class="wrap">
<h1>玄箓行 · 即梦重制</h1>
<p class="lead">原项目的美术走明代山西小西天壁画路子。这一版把运行时真正会显示的每一张图交给即梦重画：先从现有图里提炼一套风格锚定词，所有图共用，再拿原图做构图参考走图生图，出图后裁回原始像素尺寸替换。图里不写字，文字仍由代码排版。</p>
<div class="facts">
<span>已替换 <b>${rows.length}</b> 张</span><span>其中透明层 <b>${alphaN}</b> 张</span><span>消耗积分 <b>${credits}</b></span><span>提交失败 <b>${failed.length}</b> 次</span><span>图集与矢量 <b>未动</b></span>
</div>
<p class="note">透明层（面板、特效）即梦 CLI 没有透明背景参数，改用纯品红底生成再用 ffmpeg chromakey 抠图。壁画色板里没有品红，撞色的风险低，但边缘会留一两像素的粉边。原图备份在副本 jimeng/backup/，一条命令可以整包回滚。</p>

<h2>游戏内实际效果</h2>
${shots.map((s) => `<div class="item">
<h3>${s.label}</h3>
<div class="pair">
<figure><img src="${s.before}" alt="${s.label} 原版" loading="lazy"><figcaption>原版美术</figcaption></figure>
<figure><img src="${s.after}" alt="${s.label} 重制版" loading="lazy"><figcaption>即梦重制后</figcaption></figure>
</div>
</div>`).join('\n')}

<h2>逐张对比</h2>
${rows.map((r) => `<div class="item">
<h3>${r.name}<span>${r.cat}</span></h3>
<p class="meta">${r.dims} · 比例 ${r.ratio} · ${r.res}${r.alpha ? ' · 抠透明' : ''} · ${r.credits ?? '?'} 积分<br>${r.file}</p>
<div class="pair">
<figure><img src="${r.before}" alt="${r.name} 原图" loading="lazy"><figcaption>原图</figcaption></figure>
<figure><img src="${r.after}" alt="${r.name} 即梦重制" loading="lazy"><figcaption>即梦重制</figcaption></figure>
</div>
</div>`).join('\n')}

<p class="meta" style="margin-top:30px">即梦产物左上角的「AI 生成」角标按约定保留未裁。图集类文件（真武敌人图集、卡牌图集、打击图集）按格子坐标裁切，整张替换会错位，保持原图。</p>
</div></body></html>`;

fs.writeFileSync(path.join(OUT, 'index.html'), html, 'utf8');
const totalBytes = (function size(d) { let s = 0; for (const e of fs.readdirSync(d, { withFileTypes: true })) s += e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size; return s; })(OUT);
console.log(`预览页 jimeng/preview/index.html：逐张对比 ${rows.length} 组，界面截图 ${shots.length} 组，整包 ${(totalBytes / 1048576).toFixed(1)} MB`);
