// 量角标框：在即梦原片左上区域内找"浅灰低饱和"的胶囊像素，返回包围盒。
// 用法: node jimeng/measure-mark.mjs <图片...>
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
const files = process.argv.slice(2);
if (!files.length) { console.log('用法: node jimeng/measure-mark.mjs <图片...>'); process.exit(0); }

function toRgb(buf, w, h) {
  // 用 ffmpeg 解码成 raw rgb24，避免依赖第三方库
  const out = execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', buf, '-vf', `crop=${Math.round(w * 0.34)}:${Math.round(h * 0.22)}:0:0`, '-f', 'rawvideo', 'pipe:1'], { maxBuffer: 1 << 28, encoding: 'buffer' });
  return { data: out, w: Math.round(w * 0.34), h: Math.round(h * 0.22) };
}

function dims(p) {
  const b = fs.readFileSync(p);
  if (b[0] === 0x89 && b[1] === 0x50) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  return null;
}

function measure(p) {
  const d = dims(p);
  if (!d) return null;
  const [W, H] = d;
  const { data, w, h } = toRgb(p, W, H);
  let minX = w, minY = h, maxX = -1, maxY = -1, hits = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      const sat = max === 0 ? 0 : (max - min) / max;
      const light = (r + g + b) / 3;
      // 角标是半透明白胶囊加白字：亮、低饱和
      if (light > 150 && sat < 0.22) {
        hits++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (hits < 400) return { W, H, found: false, hits };
  // 包围盒按整幅坐标给，四周留 6 像素余量
  const box = { x: Math.max(0, minX - 6), y: Math.max(0, minY - 6), w: maxX - minX + 12, h: maxY - minY + 12 };
  return { W, H, found: true, hits, box, frac: { x: +(box.x / W).toFixed(3), y: +(box.y / H).toFixed(3), w: +(box.w / W).toFixed(3), h: +(box.h / H).toFixed(3) } };
}

for (const f of files) {
  const p = path.isAbsolute(f) ? f : path.join(ROOT, f);
  if (!fs.existsSync(p)) { console.log(f, '不存在'); continue; }
  console.log(path.basename(p), JSON.stringify(measure(p)));
}
