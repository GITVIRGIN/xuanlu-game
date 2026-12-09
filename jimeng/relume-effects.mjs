// 特效重做 alpha：即梦给特效画的是整幅场景而不是品红底，抠图失效。
// 这里按亮度重新生成透明通道（亮芯保留、暗边透掉），并把覆盖率校到原图水平。
// 用法: node jimeng/relume-effects.mjs [--dry] [file ...]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const given = args.filter((a) => !a.startsWith('--'));
const files = (given.length ? given : [
  'assets/ui-r5/effects/effect_thunder_lightning_strike_r5_256.png',
  'assets/ui-r5/effects/effect_poison_toxic_cloud_r5_256.png',
  'assets/ui-r5/effects/effect_block_guardian_shield_r5_256.png',
]).map((f) => f.replace(/^\.?\//, '').replace(/^public\//, ''));

function look(p) {
  const buf = execFileSync(FFMPEG, ['-i', p, '-vf', 'scale=96:96,format=rgba', '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 1 << 22, stdio: ['ignore', 'pipe', 'ignore'] });
  let aSum = 0, acc = [0, 0, 0], lum = 0;
  const n = buf.length / 4;
  for (let i = 0; i < buf.length; i += 4) {
    const a = buf[i + 3] / 255;
    aSum += a;
    if (a > 0.05) { acc[0] += buf[i] * a; acc[1] += buf[i + 1] * a; acc[2] += buf[i + 2] * a; lum += a * (0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2]) / 255; }
  }
  return { coverage: aSum / n, visibleMean: aSum ? lum / aSum : 0, ch: acc.map((v) => Math.round(v / Math.max(aSum, 1))) };
}

// 找一条曲线，使新图覆盖率逼近原图；阈值从 0.18 起逐步抬高
function buildAlpha(src, dst, targetCov) {
  let best = null;
  const tries = [];
  for (const cut of [0.02, 0.05, 0.08, 0.12, 0.18, 0.24, 0.3, 0.36, 0.42, 0.48]) {
    const pts = [0, 0.25, 0.5, 0.75, 1].map((x) => {
      const y = Math.min(1, Math.max(0, (x - cut) / (1 - cut)));
      return `${x}/${(y * y * (3 - 2 * y)).toFixed(3)}`;
    });
    const fc = `[0:v]format=rgba[p];[p]split=2[rgb][g];[g]format=gray,curves=all='${pts.join(' ')}'[a];[rgb][a]alphamerge,format=rgba[out]`;
    const tmp = `${dst}.${cut.toFixed(2)}.try.png`; // 每档独立文件，否则 best 会指向被覆盖后的最后一档
    tries.push(tmp);
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', src, '-filter_complex', fc, '-map', '[out]', '-frames:v', '1', tmp], { stdio: ['ignore', 'pipe', 'pipe'] });
    const cov = look(tmp).coverage;
    if (!best || Math.abs(cov - targetCov) < Math.abs(best.cov - targetCov)) best = { cut, cov, file: tmp };
    if (cov <= targetCov * 1.08 && cov >= targetCov * 0.92) break;
  }
  fs.copyFileSync(best.file, dst);
  for (const t of tries) { try { fs.unlinkSync(t); } catch { /* 已清理 */ } }
  return best;
}

const rows = [];
for (const f of files) {
  const cur = path.join(ROOT, 'public', f);
  const bak = path.join(ROOT, 'jimeng', 'backup', f);
  if (!fs.existsSync(cur) || !fs.existsSync(bak)) { console.log('缺文件', f); continue; }
  const before = look(cur), want = look(bak);
  const out = path.join(ROOT, 'jimeng', 'work', 'relume-' + path.basename(f));
  const best = buildAlpha(cur, out, want.coverage);
  const after = look(out);
  rows.push({
    文件: path.basename(f).replace('effect_', '').replace('_r5_256.png', ''),
    原覆盖率: +want.coverage.toFixed(2), 处理前: +before.coverage.toFixed(2), 处理后: +after.coverage.toFixed(2),
    亮度阈值: best.cut, 原可见亮度: Math.round(want.visibleMean * 100), 新可见亮度: Math.round(after.visibleMean * 100),
  });
  if (!dry) fs.copyFileSync(out, cur);
}
console.table(rows);
console.log(dry ? '（dry-run，未写回 public）' : '已写回 public/');
