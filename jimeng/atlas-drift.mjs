// 列出重排后亮度偏移仍超阈值的格子，便于决定要不要重跑。
// 用法: node jimeng/atlas-drift.mjs [阈值百分比]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { atlasCells } from './atlas-cells.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = process.env.FFMPEG_BIN || 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
const THR = Number(process.argv[2] || 18) / 100;

const meanLum = (p) => {
  const b = execFileSync(FFMPEG, ['-i', p, '-vf', 'scale=48:27', '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });
  let r = 0, g = 0, bl = 0; const n = b.length / 3;
  for (let i = 0; i < b.length; i += 3) { r += b[i]; g += b[i + 1]; bl += b[i + 2]; }
  return (0.2126 * r / n + 0.7152 * g / n + 0.0722 * bl / n) / 255;
};

const cells = atlasCells();
const byAtlas = new Map();
for (const c of cells) { if (!byAtlas.has(c.atlas)) byAtlas.set(c.atlas, []); byAtlas.get(c.atlas).push(c); }

const hits = [];
for (const [atlas, list] of byAtlas) {
  const cols = Math.max(...list.map(c => c.col)) + 1, rows = Math.max(...list.map(c => c.row)) + 1;
  const order = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const cell = list.find(x => x.row === r && x.col === c); if (cell) order.push(cell); }
  const d = path.join(ROOT, 'jimeng', 'atlas-check', path.basename(atlas, '.png'));
  order.forEach((cell, j) => {
    const a = meanLum(path.join(d, `o${j}.png`)), b = meanLum(path.join(d, `n${j}.png`));
    if (Math.abs(a - b) > THR) hits.push({ atlas: path.basename(atlas), id: cell.id, 原: Math.round(a * 100), 新: Math.round(b * 100), 差: Math.round(Math.abs(a - b) * 100) });
  });
}
hits.sort((x, y) => y.差 - x.差);
console.table(hits);
console.log(`阈值 ${Math.round(THR * 100)}%：${hits.length} 格超线`);
