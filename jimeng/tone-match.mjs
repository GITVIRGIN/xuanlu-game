// 影调回贴：把新图的亮度与色偏按原图实测值拉回去（gamma + 通道增益，两轮迭代）。
// 不重新生成，零积分。用法: node jimeng/tone-match.mjs <public 相对路径> [--in-place] [--dry]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = process.env.FFMPEG_BIN || 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
const rel = process.argv[2].replace(/^\.?\//, '').replace(/^public\//, '');
const inPlace = process.argv.includes('--in-place');
const dry = process.argv.includes('--dry');

function stats(p) {
  const buf = execFileSync(FFMPEG, ['-i', p, '-vf', 'scale=64:36', '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 1 << 22, stdio: ['ignore', 'pipe', 'ignore'] });
  const n = buf.length / 3;
  const acc = [0, 0, 0], lum = [];
  for (let i = 0; i < buf.length; i += 3) {
    acc[0] += buf[i]; acc[1] += buf[i + 1]; acc[2] += buf[i + 2];
    lum.push((0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2]) / 255);
  }
  return { mean: lum.reduce((a, x) => a + x, 0) / lum.length, ch: acc.map((v) => v / n) };
}

const cur = path.join(ROOT, 'public', rel);
const bak = path.join(ROOT, 'jimeng', 'backup', rel);
const srcOriginal = fs.existsSync(bak) ? bak : 'D:/workspace/gpt/xuanluxing-published-refactor/public/' + rel;
if (!fs.existsSync(cur) || !fs.existsSync(srcOriginal)) { console.log('缺文件：', cur, srcOriginal); process.exit(1); }

const want = stats(srcOriginal);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// 第一段：curves 按 x^k 压亮度（这台 ffmpeg 没有 gamma 滤镜）
function curveFilter(k) {
  const pts = [0, 0.25, 0.5, 0.75, 1].map((x) => `${x}/${x === 0 || x === 1 ? x : Math.pow(x, k).toFixed(3)}`);
  return `curves=r='${pts.join(' ')}':g='${pts.join(' ')}':b='${pts.join(' ')}'`;
}
function apply(vf, src, dst) {
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', src, '-vf', vf, '-frames:v', '1', dst], { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });
}

const have0 = stats(cur);
const k = clamp(Math.log(want.mean) / Math.log(have0.mean), 0.6, 3.2);
const stage1 = path.join(ROOT, 'jimeng', 'work', 'tm-stage1-' + path.basename(rel));
apply(curveFilter(k), cur, stage1);
const s1 = stats(stage1);

// 第二段：通道增益对齐 R/G/B 均值，把色偏往原图拉
const gains = want.ch.map((w, i) => clamp(w / Math.max(s1.ch[i], 1), 0.5, 1.6));
const stage2 = path.join(ROOT, 'jimeng', 'work', 'tm-stage2-' + path.basename(rel));
apply(`${curveFilter(k)},colorchannelmixer=rr=${gains[0].toFixed(3)}:gg=${gains[1].toFixed(3)}:bb=${gains[2].toFixed(3)}`, cur, stage2);
const after = stats(stage2);

console.log(`目标 亮度 ${(want.mean * 100).toFixed(0)}% 通道 ${want.ch.map((v) => Math.round(v)).join('/')}`);
console.log(`当前 亮度 ${(have0.mean * 100).toFixed(0)}% 通道 ${have0.ch.map((v) => Math.round(v)).join('/')}`);
console.log(`曲线 k=${k.toFixed(2)} 通道增益 ${gains.map((v) => v.toFixed(2)).join('/')}`);
console.log(`回贴后 亮度 ${(after.mean * 100).toFixed(0)}% 通道 ${after.ch.map((v) => Math.round(v)).join('/')}`);
if (dry) process.exit(0);

if (inPlace) {
  fs.copyFileSync(stage2, cur);
  console.log('已就地替换：', rel);
} else {
  console.log('预览留在：', path.relative(ROOT, stage2));
}
