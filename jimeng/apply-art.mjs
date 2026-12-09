// 把 130 张重制美术贴到指定树（合流工作区）里，逐文件校验哈希。
// 用法: node jimeng/apply-art.mjs <目标工作区根> [--with-tools]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const REMAKE = 'D:/workspace/qwenproject/xuanluxing-jimeng-remake';
const target = process.argv[2];
if (!target) { console.log('要给目标工作区路径'); process.exit(1); }
const withTools = process.argv.includes('--with-tools');
const sha1 = (p) => crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex');

const list = JSON.parse(fs.readFileSync(path.join(REMAKE, 'jimeng', 'apply-list.json'), 'utf8'));
let done = 0, skipped = 0, bad = 0;
for (const f of list) {
  const from = path.join(REMAKE, 'public', f);
  const to = path.join(target, 'public', f);
  if (!fs.existsSync(from)) { skipped++; continue; }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  if (sha1(from) !== sha1(to)) { bad++; console.log('写入不一致:', f); }
  else done++;
}
console.log(`美术贴入 ${done} 张，跳过 ${skipped}，校验失败 ${bad}`);

if (withTools) {
  const src = path.join(REMAKE, 'jimeng');
  const dst = path.join(target, 'jimeng');
  fs.mkdirSync(dst, { recursive: true });
  let t = 0;
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (!e.isFile()) continue;
    if (/^(shots|preview)/.test(e.name) || e.name.endsWith('.png') || e.name.endsWith('.jpg')) continue;
    fs.copyFileSync(path.join(src, e.name), path.join(dst, e.name));
    t++;
  }
  console.log(`工具与账本贴入 ${t} 个文件（不含备份、原片与预览产物）`);
}
