// 图集新格总览：把每个图集的新格按原行列位置拼回整图预览。
// 用法: node jimeng/atlas-sheet.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = process.env.FFMPEG_BIN || 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'jimeng', 'atlas-manifest.json'), 'utf8')).cells;
const ledger = fs.readFileSync(path.join(ROOT, 'jimeng', 'atlas-ledger.jsonl'), 'utf8').trim()
  .split(/\r?\n/).filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const done = new Map(ledger.filter(x => x.status === 'done').map(x => [x.key, x]));

const OUT = path.join(ROOT, 'jimeng', 'atlas-sheets');
fs.mkdirSync(OUT, { recursive: true });

const CW = 341, CH = 384;
const byAtlas = new Map();
for (const c of manifest) {
  if (!byAtlas.has(c.atlas)) byAtlas.set(c.atlas, []);
  byAtlas.get(c.atlas).push(c);
}

let made = 0, gaps = 0;
for (const [atlas, cells] of byAtlas) {
  const cols = Math.max(...cells.map(c => c.col)) + 1;
  const rows = Math.max(...cells.map(c => c.row)) + 1;
  const inputs = [];
  const filters = [];
  const cellLabels = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = cells.find(x => x.row === r && x.col === c);
      const i = inputs.length / 2;
      const rec = cell && done.get(cell.key);
      if (rec && fs.existsSync(rec.out)) {
        inputs.push('-i', rec.out);
      } else {
        gaps += cell ? 1 : 0;
        inputs.push('-f', 'lavfi', '-i', `color=c=0x2a2620:s=${CW}x${CH}`);
      }
      filters.push(`[${i}:v]scale=${CW}:${CH}[c${i}]`);
      cellLabels.push(`[c${i}]`);
    }
  }
  const rowFilters = [];
  const rowLabels = [];
  for (let r = 0; r < rows; r++) {
    const seg = cellLabels.slice(r * cols, r * cols + cols).join('');
    rowFilters.push(`${seg}hstack=inputs=${cols}[row${r}]`);
    rowLabels.push(`[row${r}]`);
  }
  const fc = filters.join(';') + ';' + rowFilters.join(';') + ';' + rowLabels.join('') + `vstack=inputs=${rows}[out]`;
  const dst = path.join(OUT, path.basename(atlas, '.png') + '-new.jpg');
  try {
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', fc, '-map', '[out]', '-frames:v', '1', '-q:v', '3', dst], { stdio: ['ignore', 'pipe', 'pipe'] });
    made++;
  } catch (e) {
    console.log('拼图失败', atlas, String(e.stderr || e.message).replace(/\s+/g, ' ').slice(0, 180));
  }
}
console.log(`拼出 ${made} 张整图预览 → jimeng/atlas-sheets/，缺成品格 ${gaps} 个`);
