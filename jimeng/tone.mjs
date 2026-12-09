// 逐张取原图影调，生成一句色调约束，防止锚定词把场景本身的气氛压平。
// 用法: node jimeng/tone.mjs <图片...>   单张打印，供清单调用
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const FFMPEG = process.env.FFMPEG_BIN || 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';

export function toneOf(p) {
  const buf = execFileSync(FFMPEG, ['-i', p, '-vf', 'scale=32:18', '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 1 << 22, stdio: ['ignore', 'pipe', 'ignore'] });
  let r = 0, g = 0, b = 0, n = buf.length / 3;
  const lum = [];
  for (let i = 0; i < buf.length; i += 3) {
    r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
    lum.push((0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2]) / 255);
  }
  r /= n; g /= n; b /= n;
  lum.sort((a, x) => a - x);
  const mean = lum.reduce((a, x) => a + x, 0) / lum.length;
  const dark = lum.filter((x) => x < 0.25).length / lum.length;
  const bright = lum.filter((x) => x > 0.7).length / lum.length;

  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;
  let hueName = '中性';
  if (sat > 0.08) {
    if (b >= r && b >= g) hueName = g > r ? '青蓝' : '蓝紫';
    else if (g >= r && g >= b) hueName = r > b ? '黄绿' : '青绿';
    else hueName = g > b ? '橙红' : '紫红';
  }
  return { r: Math.round(r), g: Math.round(g), b: Math.round(b), mean: +mean.toFixed(3), dark: +dark.toFixed(2), bright: +bright.toFixed(2), hueName, sat: +sat.toFixed(2) };
}

export function toneClause(t) {
  const bits = [];
  if (t.mean < 0.28) bits.push(`整体压暗，平均亮度约 ${Math.round(t.mean * 100)}%，暗部占画面 ${Math.round(t.dark * 100)}%`);
  else if (t.mean > 0.55) bits.push(`通照明亮，平均亮度约 ${Math.round(t.mean * 100)}%`);
  else bits.push(`中等明度，平均亮度约 ${Math.round(t.mean * 100)}%`);
  if (t.hueName !== '中性') bits.push(`主色偏${t.hueName}`);
  if (t.sat < 0.18) bits.push('饱和度压低');
  if (t.dark > 0.45) bits.push('大面积沉黑，光源只照亮局部');
  return bits.join('，');
}

if (process.argv[1] && process.argv[1].endsWith('tone.mjs')) {
  for (const f of process.argv.slice(2)) {
    const t = toneOf(f);
    console.log(f.split(/[\\/]/).pop(), JSON.stringify(t), '→', toneClause(t));
  }
}
