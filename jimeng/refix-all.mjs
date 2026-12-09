// 用已下载的原片重做成品：切角标顶带 + 抠透明 + 缩回原尺寸，覆盖 public/ 下的文件。
// 不提交任何生成任务，零积分。用法: node jimeng/refix-all.mjs [--cat cards] [--dry]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fitImage, BAND } from './fit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORK = path.join(ROOT, 'jimeng', 'work');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'jimeng', 'manifest-all.json'), 'utf8')).targets;
const byFile = new Map(manifest.map((t) => [t.file, t]));
const catIdx = process.argv.indexOf('--cat');
const onlyCat = catIdx >= 0 ? process.argv[catIdx + 1] : null;
const dry = process.argv.includes('--dry');

const ledger = fs.readFileSync(path.join(ROOT, 'jimeng', 'ledger.jsonl'), 'utf8').trim().split(/\r?\n/).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const latest = new Map();
for (const r of ledger) if (r.status === 'done') latest.set(r.file, r);

let redone = 0, noRaw = 0, skipped = 0;
const problems = [];
for (const [file, rec] of [...latest.entries()].sort()) {
  const t = byFile.get(file);
  if (!t) { skipped++; continue; }
  if (onlyCat && t.cat !== onlyCat) { skipped++; continue; }
  const raw = path.join(WORK, path.basename(file));
  if (!fs.existsSync(raw)) { noRaw++; problems.push('原片缺失：' + file); continue; }
  const dims = (() => { const b = fs.readFileSync(raw); return [b.readUInt32BE(16), b.readUInt32BE(20)]; })();
  const badgeTop = Math.round(dims[1] * BAND);
  if (dry) { console.log(`会重做 ${file}（原片 ${dims[0]}x${dims[1]}，切顶 ${badgeTop}px）`); redone++; continue; }
  const dst = path.join(ROOT, 'public', file);
  try {
    const info = fitImage(raw, dst, { w: t.w, h: t.h }, { alpha: !!t.alpha });
    const after = (() => { const b = fs.readFileSync(dst); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), ct: b[25] }; })();
    if (after.w !== t.w || after.h !== t.h) problems.push(`${file}：尺寸 ${after.w}x${after.h} 应为 ${t.w}x${t.h}`);
    if (t.alpha && after.ct !== 6) problems.push(`${file}：透明丢了（colorType ${after.ct}）`);
    if (!t.alpha && after.ct === 6) problems.push(`${file}：不该透明却带 alpha`);
    redone++;
  } catch (e) {
    problems.push(`${file}：${String(e.message).slice(0, 120)}`);
  }
}

console.log(`重做 ${redone} 张（切顶 ${Math.round(BAND * 100)}% 去角标），跳过不在清单 ${skipped}，缺原片 ${noRaw}`);
console.log('问题:', problems.length ? problems.slice(0, 20).join('\n  ') : '无');
