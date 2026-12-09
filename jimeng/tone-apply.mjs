// 批量影调回贴：按原图实测亮度与主色，对已替换的新图做 curves + 通道增益，就地写回。
// 透明图按 alpha 加权统计，避免空像素把亮度算低。原图备份在 jimeng/backup/，回贴可重复执行。
// 用法: node jimeng/tone-apply.mjs [--only file1,file2] [--threshold 18] [--dry]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = process.env.FFMPEG_BIN || 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
const SRC_PUBLIC = 'D:/workspace/gpt/xuanluxing-published-refactor/public';
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const thrIdx = args.indexOf('--threshold');
const THRESH = thrIdx >= 0 ? Number(args[thrIdx + 1]) : 18;
const onlyIdx = args.indexOf('--only');
const ONLY = onlyIdx >= 0 ? new Set(args[onlyIdx + 1].split(',').map((s) => s.replace(/^\.?\//, '').replace(/^public\//, ''))) : null;

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'jimeng', 'manifest-all.json'), 'utf8')).targets;

// RGBA 采样，按 alpha 加权
function stats(p) {
  const buf = execFileSync(FFMPEG, ['-i', p, '-vf', 'scale=64:36,format=rgba', '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 1 << 22, stdio: ['ignore', 'pipe', 'ignore'] });
  const acc = [0, 0, 0], lum = [];
  let wsum = 0;
  for (let i = 0; i < buf.length; i += 4) {
    const a = buf[i + 3] / 255;
    if (a <= 0.02) continue;
    acc[0] += buf[i] * a; acc[1] += buf[i + 1] * a; acc[2] += buf[i + 2] * a;
    lum.push({ v: (0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2]) / 255, a });
    wsum += a;
  }
  if (!wsum) return { mean: 0, ch: [0, 0, 0], alpha: true, empty: true };
  return { mean: lum.reduce((s, x) => s + x.v * x.a, 0) / wsum, ch: acc.map((v) => v / wsum), alpha: true };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function curveFilter(k) {
  const pts = [0, 0.25, 0.5, 0.75, 1].map((x) => `${x}/${x === 0 || x === 1 ? x : Math.pow(x, k).toFixed(3)}`);
  return `curves=r='${pts.join(' ')}':g='${pts.join(' ')}':b='${pts.join(' ')}'`;
}
function apply(vf, src, dst) {
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', src, '-vf', vf, '-frames:v', '1', dst], { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });
}

const report = [];
for (const t of manifest) {
  if (ONLY && !ONLY.has(t.file)) continue;
  const cur = path.join(ROOT, 'public', t.file);
  const bak = path.join(ROOT, 'jimeng', 'backup', t.file);
  const origPath = fs.existsSync(bak) ? bak : path.join(SRC_PUBLIC, t.file);
  if (!fs.existsSync(cur) || !fs.existsSync(origPath)) continue;
  const want = stats(origPath);
  const have = stats(cur);
  if (want.empty || have.empty) continue;
  const dL = Math.abs(want.mean - have.mean) * 100;
  const dC = Math.max(...want.ch.map((v, i) => Math.abs(v - have.ch[i])));
  if (dL < THRESH && dC < 45) { report.push({ file: t.file, name: t.display, skipped: '偏移在阈值内', 原: Math.round(want.mean * 100), 新: Math.round(have.mean * 100) }); continue; }

  const k = clamp(Math.log(want.mean) / Math.log(have.mean), 0.6, 3.2);
  const tmp1 = path.join(ROOT, 'jimeng', 'work', 'ta-1.png');
  apply(curveFilter(k), cur, tmp1);
  const s1 = stats(tmp1);
  const gains = want.ch.map((w, i) => clamp(w / Math.max(s1.ch[i], 1), 0.45, 1.7));
  const vf = `${curveFilter(k)},colorchannelmixer=rr=${gains[0].toFixed(3)}:gg=${gains[1].toFixed(3)}:bb=${gains[2].toFixed(3)}`;
  const tmp2 = path.join(ROOT, 'jimeng', 'work', 'ta-2.png');
  apply(vf, cur, tmp2);
  const after = stats(tmp2);
  if (!dry) fs.copyFileSync(tmp2, cur);
  report.push({
    file: t.file, name: t.display, alpha: !!t.alpha,
    原: Math.round(want.mean * 100), 新: Math.round(have.mean * 100), 回贴后: Math.round(after.mean * 100),
    k: +k.toFixed(2), 增益: gains.map((v) => +v.toFixed(2)).join('/'),
  });
}

const done = report.filter((r) => r.回贴后 !== undefined);
const left = done.filter((r) => Math.abs(r.回贴后 - r.原) > 6);
console.log(`${dry ? '（dry-run）' : '已就地回贴'} ${done.length} 张，跳过 ${report.length - done.length} 张`);
console.table(done.slice(0, 30));
console.log('回贴后仍偏差 >6% 的:', left.length ? left.map((r) => `${r.name} ${r.原}→${r.回贴后}`).join(' | ') : '无');
fs.writeFileSync(path.join(ROOT, 'jimeng', 'tone-report.json'), JSON.stringify({ at: new Date().toISOString(), applied: done, skipped: report.filter((r) => r.skipped) }, null, 1), 'utf8');
console.log('报告：jimeng/tone-report.json');
