// 回滚：把 jimeng/backup/ 里的原图放回 public/，逐张比哈希确认还原到位。
// 用法: node jimeng/rollback.mjs [--only assets/ui-r5/cards/card_strike.png] [--list]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BACKUP = path.join(ROOT, 'jimeng', 'backup');

function sha1(p) {
  const h = crypto.createHash('sha1');
  h.update(fs.readFileSync(p));
  return h.digest('hex');
}
function walk(dir, base) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, base));
    else out.push(path.relative(base, p).replace(/\\/g, '/'));
  }
  return out;
}

if (!fs.existsSync(BACKUP)) { console.log('没有备份目录，无需回滚'); process.exit(0); }
let list = walk(BACKUP, BACKUP);
const onlyIdx = process.argv.indexOf('--only');
if (onlyIdx >= 0) list = list.filter((f) => f === process.argv[onlyIdx + 1].replace(/^\.?\//, ''));

if (process.argv.includes('--list')) {
  console.log(`可回滚 ${list.length} 张：`);
  for (const f of list.slice(0, 40)) console.log('  ', f);
  process.exit(0);
}

let restored = 0, failed = 0;
for (const f of list) {
  const bak = path.join(BACKUP, f);
  const dst = path.join(ROOT, 'public', f);
  try {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(bak, dst);
    if (sha1(dst) !== sha1(bak)) throw new Error('哈希不一致');
    restored++;
  } catch (e) {
    failed++;
    console.log('还原失败', f, e.message);
  }
}
console.log(`回滚完成：还原 ${restored} 张，失败 ${failed} 张。即梦出的新图仍在 jimeng/work/ 里，没有删。`);
