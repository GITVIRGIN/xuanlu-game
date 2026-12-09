// 全包影调审计：逐张比对新图与原图的亮度与主色偏移，按严重度排序。
// 用法: node jimeng/tone-audit.mjs [--top N]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = process.env.FFMPEG_BIN || 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
const topIdx = process.argv.indexOf('--top');
const TOP = topIdx >= 0 ? Number(process.argv[topIdx + 1]) : 25;
const SRC_PUBLIC = 'D:/workspace/gpt/xuanluxing-published-refactor/public';

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'jimeng', 'manifest-all.json'), 'utf8')).targets;

function stats(p) {
  const buf = execFileSync(FFMPEG, ['-i', p, '-vf', 'scale=48:27', '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 1 << 22, stdio: ['ignore', 'pipe', 'ignore'] });
  const n = buf.length / 3;
  const acc = [0, 0, 0], lum = [];
  for (let i = 0; i < buf.length; i += 3) {
    acc[0] += buf[i]; acc[1] += buf[i + 1]; acc[2] += buf[i + 2];
    lum.push((0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2]) / 255);
  }
  return { mean: lum.reduce((a, x) => a + x, 0) / lum.length, ch: acc.map((v) => v / n) };
}

const rows = [];
for (const t of manifest) {
  const cur = path.join(ROOT, 'public', t.file);
  const bak = path.join(ROOT, 'jimeng', 'backup', t.file);
  const orig = fs.existsSync(bak) ? bak : path.join(SRC_PUBLIC, t.file);
  if (!fs.existsSync(cur) || !fs.existsSync(orig)) continue;
  const a = stats(orig), b = stats(cur);
  const dL = Math.abs(a.mean - b.mean);
  const dC = Math.max(...a.ch.map((v, i) => Math.abs(v - b.ch[i])));
  rows.push({
    file: t.file, cat: t.cat, name: t.display,
    原亮度: +(a.mean * 100).toFixed(0), 新亮度: +(b.mean * 100).toFixed(0),
    亮度偏移: +(dL * 100).toFixed(0), 通道最大偏移: +(dC).toFixed(0),
    严重度: +(dL * 100 * 1 + dC / 8).toFixed(1),
  });
}
rows.sort((x, y) => y.严重度 - x.严重度);
const bad = rows.filter((r) => r.亮度偏移 >= 18 || r.通道最大偏移 >= 45);
console.log(`审计 ${rows.length} 张：亮度或色偏明显 ${bad.length} 张（阈值：亮度差 ≥18% 或通道差 ≥45）`);
console.table(rows.slice(0, TOP));
fs.writeFileSync(path.join(ROOT, 'jimeng', 'tone-audit.json'), JSON.stringify(rows, null, 1), 'utf8');
console.log('完整结果：jimeng/tone-audit.json');
