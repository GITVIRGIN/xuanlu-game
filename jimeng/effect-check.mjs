// 特效体检：分别统计"可见像素亮度/主色"和"alpha 覆盖率"，看差异来自色调还是覆盖。
// 用法: node jimeng/effect-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const FFMPEG = 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
const files = process.argv.slice(2).length ? process.argv.slice(2) : [
  'assets/ui-r5/effects/effect_thunder_lightning_strike_r5_256.png',
  'assets/ui-r5/effects/effect_poison_toxic_cloud_r5_256.png',
  'assets/ui-r5/effects/effect_block_guardian_shield_r5_256.png',
];

function look(p) {
  const buf = execFileSync(FFMPEG, ['-i', p, '-vf', 'scale=96:96,format=rgba', '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 1 << 22, stdio: ['ignore', 'pipe', 'ignore'] });
  let aSum = 0, vis = 0, acc = [0, 0, 0], lum = 0;
  for (let i = 0; i < buf.length; i += 4) {
    const a = buf[i + 3] / 255;
    aSum += a;
    if (a > 0.05) { vis++; acc[0] += buf[i] * a; acc[1] += buf[i + 1] * a; acc[2] += buf[i + 2] * a; lum += a * (0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2]) / 255; }
  }
  const n = buf.length / 4;
  return {
    coverage: +(aSum / n).toFixed(3),
    visiblePixels: vis,
    visibleMean: vis ? +(lum / aSum).toFixed(3) : 0,
    ch: vis ? acc.map((v) => Math.round(v / aSum)) : [0, 0, 0],
  };
}

const rows = [];
for (const f of files) {
  const cur = path.join(ROOT, 'public', f);
  const bak = path.join(ROOT, 'jimeng', 'backup', f);
  if (!fs.existsSync(cur) || !fs.existsSync(bak)) { console.log('缺文件', f); continue; }
  const o = look(bak), c = look(cur);
  rows.push({
    文件: path.basename(f).replace('effect_', '').replace('_r5_256.png', ''),
    原覆盖率: o.coverage, 新覆盖率: c.coverage,
    原可见亮度: Math.round(o.visibleMean * 100), 新可见亮度: Math.round(c.visibleMean * 100),
    原主色: o.ch.join('/'), 新主色: c.ch.join('/'),
  });
}
console.table(rows);
