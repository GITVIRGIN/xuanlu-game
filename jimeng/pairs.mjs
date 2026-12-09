// 对比图：把备份原图与新图左右拼一张，再排成总览图。
// 用法: node jimeng/pairs.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = process.env.FFMPEG_BIN || 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
const OUT = path.join(ROOT, 'jimeng', 'compare');
fs.mkdirSync(OUT, { recursive: true });

const ledger = fs.readFileSync(path.join(ROOT, 'jimeng', 'ledger.jsonl'), 'utf8').trim().split(/\r?\n/).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const done = ledger.filter((r) => r.status === 'done' && fs.existsSync(path.join(ROOT, 'public', r.file)) && fs.existsSync(path.join(ROOT, 'jimeng', 'backup', r.file)));

const H = 300;
const pairs = [];
for (const r of done) {
  const before = path.join(ROOT, 'jimeng', 'backup', r.file);
  const after = path.join(ROOT, 'public', r.file);
  const name = r.file.split('/').pop().replace(/\.png$/, '');
  const out = path.join(OUT, name + '.jpg');
  const w = Math.round(H * (r.w / r.h));
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', before, '-i', after,
    '-filter_complex', `[0:v]scale=${w}:${H}:force_original_aspect_ratio=decrease,pad=${w}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x1a1714[a];[1:v]scale=${w}:${H}:force_original_aspect_ratio=decrease,pad=${w}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x1a1714[b];[a][b]hstack=inputs=2,drawbox=x=0:y=0:w=iw:h=ih:color=0x3a322a:t=2`,
    '-frames:v', '1', '-q:v', '3', out], { timeout: 120000 });
  pairs.push(out);
}

// 总览：把成对的对比图缩到统一宽度，两列排布。拼图失败不影响单张对比，页面里本来就用单张。
let tileNote = '总览图已生成';
try {
const tile = path.join(OUT, '_sheet.jpg');
const COLS = 2, TW = 860, TH = Math.round(TW * 300 / 2 * (done[0] ? done[0].h / done[0].w : 0.56)) || 240;
const scaled = pairs.map((p, i) => `[${i}:v]scale=${TW}:-1[v${i}]`);
const rows = Math.ceil(pairs.length / COLS);
const labels = [];
const filters = [];
let padIdx = 0;
for (let r = 0; r < rows; r++) {
  const parts = [];
  for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c;
    if (i < pairs.length) parts.push(`[v${i}]`);
    else { filters.push(`color=c=0x1a1714:s=${TW}x${TH}[pad${padIdx}]`); parts.push(`[pad${padIdx}]`); padIdx++; }
  }
  filters.push(`${parts.join('')}hstack=inputs=${COLS}[row${r}]`);
  labels.push(`[row${r}]`);
}
const fc = scaled.join(';') + ';' + filters.join(';') + ';' + (rows > 1 ? `${labels.join('')}vstack=inputs=${rows}[out]` : `[row0]null[out]`);
execFileSync(FFMPEG, ['-y', '-loglevel', 'error', ...pairs.flatMap((p) => ['-i', p]), '-filter_complex', fc, '-map', '[out]', '-frames:v', '1', '-q:v', '3', tile], { timeout: 180000 });
} catch (e) {
  tileNote = '总览拼图没成（' + String(e.message || e).split('\n')[0].slice(0, 80) + '），单张对比不受影响';
}

console.log(`拼了 ${pairs.length} 组左右对比，单张在 jimeng/compare/；${tileNote}`);
