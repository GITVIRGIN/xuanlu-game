// 图集重排校验：逐格裁原图集与新图集，比尺寸与亮度，并拼出上下对照总览。
// 用法: node jimeng/atlas-verify.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { atlasCells } from './atlas-cells.mjs';
import { toneOf } from './tone.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = process.env.FFMPEG_BIN || 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
const cells = atlasCells();

const OUT = path.join(ROOT, 'jimeng', 'atlas-check');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const dims = (p) => { const b = fs.readFileSync(p); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };
const cut = (src, r, dst) => execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', src,
  '-vf', `crop=${r.w}:${r.h}:${r.x}:${r.y}`, '-frames:v', '1', dst], { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });

const byAtlas = new Map();
for (const c of cells) {
  if (!byAtlas.has(c.atlas)) byAtlas.set(c.atlas, []);
  byAtlas.get(c.atlas).push(c);
}

let checked = 0, sizeBad = 0, toneBad = 0;
const notes = [];
const sheets = [];

for (const [atlas, list] of byAtlas) {
  const origPath = path.join(ROOT, 'jimeng', 'backup', atlas);
  const newPath = path.join(ROOT, 'public', atlas);
  if (!fs.existsSync(origPath) || !fs.existsSync(newPath)) { notes.push(`缺文件：${atlas}`); continue; }

  const d0 = dims(origPath), d1 = dims(newPath);
  if (d0.w !== d1.w || d0.h !== d1.h) { notes.push(`图集尺寸变了 ${atlas}: ${d0.w}x${d0.h} → ${d1.w}x${d1.h}`); sizeBad++; }

  const cols = Math.max(...list.map(c => c.col)) + 1;
  const rows = Math.max(...list.map(c => c.row)) + 1;
  const CW = 300, CH = Math.round(CW * list[0].h / list[0].w);
  const dir = path.join(OUT, path.basename(atlas, '.png'));
  fs.mkdirSync(dir, { recursive: true });

  const order = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const cell = list.find(x => x.row === r && x.col === c);
    if (cell) order.push(cell);
  }

  const inputs = [], filters = [], aLab = [], bLab = [];
  order.forEach((cell, j) => {
    const o = path.join(dir, `o${j}.png`);
    const n = path.join(dir, `n${j}.png`);
    cut(origPath, cell, o);
    cut(newPath, cell, n);
    const to = toneOf(o), tn = toneOf(n);
    if (Math.abs(to.mean - tn.mean) > 0.18) toneBad++;
    checked++;
    inputs.push('-i', o, '-i', n);
    filters.push(`[${j * 2}:v]scale=${CW}:${CH}[a${j}]`, `[${j * 2 + 1}:v]scale=${CW}:${CH}[b${j}]`);
    aLab.push(`[a${j}]`); bLab.push(`[b${j}]`);
  });

  const fc = filters.join(';') + ';'
    + `${aLab.join('')}hstack=inputs=${aLab.length}[ra];`
    + `${bLab.join('')}hstack=inputs=${bLab.length}[rb];`
    + `[ra][rb]vstack=inputs=2[out]`;
  const dst = path.join(OUT, path.basename(atlas, '.png') + '.jpg');
  try {
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', fc, '-map', '[out]', '-frames:v', '1', '-q:v', '3', dst], { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });
    sheets.push(path.relative(ROOT, dst));
  } catch (e) {
    notes.push(`拼 ${atlas} 对照图失败：` + String(e.stderr || e.message).replace(/\s+/g, ' ').slice(0, 160));
  }
}

console.log(`逐格检查 ${checked} 格：图集尺寸不符 ${sizeBad} 张，格亮度偏移 >18% 的 ${toneBad} 格`);
console.log(`上下对照总览 ${sheets.length} 张（上排原图格、下排重制格）：`);
for (const s of sheets) console.log('  ', s);
console.log('备注:', notes.length ? notes.join(' | ') : '无');
