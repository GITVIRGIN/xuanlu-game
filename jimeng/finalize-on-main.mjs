// 在 origin/main 的工作区上落地 R20：贴美术 + 工具，升版本号，写变更说明。
// 用法: node jimeng/finalize-on-main.mjs <worktree 路径>
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = process.argv[2];
if (!target || !fs.existsSync(path.join(target, 'package.json'))) { console.log('目标工作区不对：', target); process.exit(1); }

// 1. 美术与工具
execFileSync(process.execPath, [path.join(ROOT, 'jimeng', 'apply-art.mjs'), target, '--with-tools'], { stdio: 'inherit' });

// 2. 版本号
const vp = path.join(target, 'src/core/version.js');
let v = fs.readFileSync(vp, 'utf8');
const before = v;
v = v.replace(/ui: "[^"]*"/, 'ui: "0.8.0-REFACTOR-R20-C1-P1"');
v = v.replace(/label: "[^"]*"/, 'label: "V3.13N-TM-T2A5F-REFACTOR-R20-C1-P1"');
if (v === before) { console.log('警告：version.js 没匹配到 ui/label 行，未改'); }
else fs.writeFileSync(vp, v);
console.log('version.js →', /label: "([^"]+)"/.exec(v)[1]);

// 3. 变更说明
const body = fs.readFileSync(path.join(ROOT, 'jimeng', 'changelog-r20.md'), 'utf8').trim();
const section = body + '\n';
for (const f of ['VERSION.md', 'RELEASE_NOTES.md']) {
  const p = path.join(target, f);
  if (!fs.existsSync(p)) { console.log('缺文件跳过：', f); continue; }
  const cur = fs.readFileSync(p, 'utf8');
  if (cur.includes('R20 C1 P1')) { console.log('已含 R20 段，跳过：', f); continue; }
  fs.writeFileSync(p, section + '\n' + cur);
  console.log('已在', f, '顶部插入 R20 变更说明');
}
const rp = path.join(target, 'README.md');
if (fs.existsSync(rp)) {
  let r = fs.readFileSync(rp, 'utf8');
  if (!r.includes('R20 C1 P1')) {
    const para = `\n当前为 **R20 C1 P1（2026-12-09）**，整包美术重制：可见位图 121 张走即梦图生图重绘，8 张图集拆 51 格逐格重画后按原矩形装配，出图切掉顶部角标带并按原图像素回裁、影调回贴。规则、数值、存档 schema 与结算未动。3 张打击特效与 6 个 SVG 卡框保留原样。过程账本与回滚工具在 \`jimeng/\`。\n`;
    const idx = r.indexOf('\n');
    r = r.slice(0, idx + 1) + para + r.slice(idx + 1);
    fs.writeFileSync(rp, r);
    console.log('README.md 顶部已加 R20 段');
  } else console.log('README 已含 R20 段，跳过');
}
console.log('落地完成：', target);
