// 影调回贴样张：对指定文件生成"当前 vs 回贴后"上下对比图，不改 public。
// 用法: node jimeng/tone-sample.mjs file1 file2 ...
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = process.env.FFMPEG_BIN || 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
const SRC_PUBLIC = 'D:/workspace/gpt/xuanluxing-published-refactor/public';
const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));

function stats(p) {
  const buf = execFileSync(FFMPEG, ['-i', p, '-vf', 'scale=48:27', '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 1 << 22, stdio: ['ignore', 'pipe', 'ignore'] });
  const n = buf.length / 3, acc = [0, 0, 0], lum = [];
  for (let i = 0; i < buf.length; i += 3) {
    acc[0] += buf[i]; acc[1] += buf[i + 1]; acc[2] += buf[i + 2];
    lum.push((0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2]) / 255);
  }
  return { mean: lum.reduce((a, x) => a + x, 0) / lum.length, ch: acc.map((v) => v / n) };
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function curve(k) {
  const pts = [0, 0.25, 0.5, 0.75, 1].map((x) => `${x}/${x === 0 || x === 1 ? x : Math.pow(x, k).toFixed(3)}`);
  return `curves=r='${pts.join(' ')}':g='${pts.join(' ')}':b='${pts.join(' ')}'`;
}
function apply(vf, src, dst) {
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', src, '-vf', vf, '-frames:v', '1', dst], { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });
}

const rows = [];
for (const rel of files) {
  const key = rel.replace(/^\.?\//, '').replace(/^public\//, '');
  const cur = path.join(ROOT, 'public', key);
  const bak = path.join(ROOT, 'jimeng', 'backup', key);
  const orig = fs.existsSync(bak) ? bak : path.join(SRC_PUBLIC, key);
  if (!fs.existsSync(cur) || !fs.existsSync(orig)) { console.log('跳过', key); continue; }
  const a = stats(orig), b = stats(cur);
  const k = clamp(Math.log(a.mean) / Math.log(b.mean), 0.6, 3.2);
  const s1 = stats((() => { const t = path.join(ROOT, 'jimeng', 'work', 'tmp-s1.png'); apply(curve(k), cur, t); return t; })());
  const gains = a.ch.map((w, i) => clamp(w / Math.max(s1.ch[i], 1), 0.5, 1.6));
  const vf = `${curve(k)},colorchannelmixer=rr=${gains[0].toFixed(3)}:gg=${gains[1].toFixed(3)}:bb=${gains[2].toFixed(3)}`;
  const out = path.join(ROOT, 'jimeng', 'work', 'sample-matched-' + path.basename(key));
  apply(vf, cur, out);
  const pair = path.join(ROOT, 'jimeng', 'work', 'sample-' + path.basename(key, '.png') + '.jpg');
  const W = 520, H = Math.round(W * (b.ch[1] > 0 ? 0.56 : 0.56));
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', cur, '-i', out, '-i', orig, '-filter_complex',
    `[0:v]scale=${W}:-1,drawbox=x=0:y=0:w=iw:h=ih:c=0x000000:t=2[a];[1:v]scale=${W}:-1[b];[2:v]scale=${W}:-1[c];[a][b]hstack=inputs=2[t];[c]scale=${W * 2}:-1[bb];[t][bb]vstack=inputs=2`,
    '-frames:v', '1', '-q:v', '3', pair]);
  rows.push({ 文件: path.basename(key), 原亮度: Math.round(a.mean * 100), 当前: Math.round(b.mean * 100), 回贴后: Math.round(stats(out).mean * 100), k: k.toFixed(2) });
}
console.table(rows);
console.log('样张在 jimeng/work/sample-*.jpg：上排左=当前重制、上排右=回贴后、下排=原图');
