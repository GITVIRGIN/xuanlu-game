// 统一的成品装配：切掉含角标的顶带 → 按目标比例回裁 → 缩放到原始像素尺寸；透明层再抠品红。
// 角标尺寸随分辨率漂，量不准，所以整条顶带切掉更可靠：14% 高度足够覆盖各比例下的角标下沿。
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const FFMPEG = process.env.FFMPEG_BIN || 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
export const BAND = Number(process.env.BADGE_BAND || 0.14);

export function pngDims(p) {
  const b = fs.readFileSync(p);
  if (!(b[0] === 0x89 && b[1] === 0x50)) return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), ct: b[25] };
}

export function fitImage(src, dst, target, { alpha = false } = {}) {
  const d = pngDims(src);
  if (!d) throw new Error('不是 PNG：' + src);
  const { w: W, h: H } = d;
  const y0 = Math.round(H * BAND);
  let w = W, h = H - y0, x0 = 0;
  const A = target.w / target.h;
  if (w / h > A) { const nw = Math.round(h * A); x0 = Math.round((w - nw) / 2); w = nw; }
  else { h = Math.round(w / A); }
  const key = alpha ? 'chromakey=0xFF00FF:0.12:0.05,format=rgba,' : '';
  const vf = `crop=${w}:${h}:${x0}:${y0},${key}scale=${target.w}:${target.h}`;
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', src, '-vf', vf, '-frames:v', '1', dst], { timeout: 180000, maxBuffer: 1 << 24 });
  if (!fs.existsSync(dst)) throw new Error('ffmpeg 没产出：' + dst);
  const out = pngDims(dst);
  return { crop: { w, h, x0, y0 }, from: `${W}x${H}`, to: `${out.w}x${out.h}`, colorType: out.ct };
}
