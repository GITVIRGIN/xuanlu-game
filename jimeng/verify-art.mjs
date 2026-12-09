// 完整性核查：每张替换后的图尺寸对不对、透明标记对不对、原图备份在不在。
// 用法: node jimeng/verify-art.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'jimeng', 'manifest-all.json'), 'utf8')).targets;
const byFile = new Map(manifest.map((t) => [t.file, t]));
const ledger = fs.readFileSync(path.join(ROOT, 'jimeng', 'ledger.jsonl'), 'utf8').trim().split(/\r?\n/).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const latest = new Map();
for (const r of ledger) if (r.file) latest.set(r.file, r);

function pngInfo(p) {
  const b = fs.readFileSync(p);
  if (!(b[0] === 0x89 && b[1] === 0x50)) return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), ct: b[25], bytes: b.length };
}

const problems = [];
let checked = 0;
for (const [file, rec] of latest) {
  if (rec.status !== 'done') continue;
  const t = byFile.get(file);
  if (!t) { problems.push(`${file}：清单里没有这条`); continue; }
  const cur = path.join(ROOT, 'public', file);
  const bak = path.join(ROOT, 'jimeng', 'backup', file);
  checked++;
  if (!fs.existsSync(cur)) { problems.push(`${file}：文件不见了`); continue; }
  if (!fs.existsSync(bak)) problems.push(`${file}：原图备份缺失，回滚会丢`);
  const info = pngInfo(cur);
  if (!info) { problems.push(`${file}：不是 PNG`); continue; }
  if (info.w !== t.w || info.h !== t.h) problems.push(`${file}：尺寸 ${info.w}x${info.h}，应为 ${t.w}x${t.h}`);
  if (info.bytes < 8192) problems.push(`${file}：只有 ${(info.bytes / 1024).toFixed(0)}KB，疑似空图`);
  const hasAlpha = info.ct === 6 || info.ct === 4;
  if (t.alpha && !hasAlpha) problems.push(`${file}：该带透明却没带（colorType ${info.ct}）`);
  if (!t.alpha && hasAlpha) problems.push(`${file}：不该带透明却带了`);
}

const pending = manifest.filter((t) => latest.get(t.file)?.status !== 'done');
console.log(`已替换并核查 ${checked} 张，问题 ${problems.length} 项`);
for (const p of problems.slice(0, 30)) console.log('  !', p);
console.log(`清单剩余未替换 ${pending.length} 张（不透明 ${pending.filter((t) => !t.alpha).length}、透明 ${pending.filter((t) => t.alpha).length}）`);
