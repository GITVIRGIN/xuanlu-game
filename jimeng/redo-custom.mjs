// 单张重做：自定义提示词，走完整链路（上传参考→i2i→等待→下载→切角标→缩放→替换）。
// 用法: node jimeng/redo-custom.mjs <public 相对路径> ["额外画面描述"] [--keep-warm]
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ANCHOR, NEGATIVE } from './style-anchor.mjs';
import { toneOf, toneClause } from './tone.mjs';
import { fitImage } from './fit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = process.env.DREAMINA_BIN || 'C:\\Users\\Administrator\\bin\\dreamina-canvas.exe';
const rel = process.argv[2].replace(/^\.?\//, '').replace(/^public\//, '');
const extraIdx = process.argv.indexOf(process.argv[3] === rel ? 4 : 3);
const extra = process.argv[extraIdx] && !process.argv[extraIdx].startsWith('--') ? process.argv[extraIdx] : '';
const keepWarm = process.argv.includes('--keep-warm');

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'jimeng', 'manifest-all.json'), 'utf8')).targets;
const t = manifest.find((x) => x.file === rel);
if (!t) { console.log('清单里没有', rel); process.exit(1); }

const cli = (argv, timeout = 420000) => new Promise((res) => execFile(CLI, argv, { maxBuffer: 16 << 20, timeout, windowsHide: true }, (e, so, se) => {
  let j = null; try { j = JSON.parse(String(so).trim()); } catch { }
  res({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, json: j, stdout: String(so), stderr: String(se) });
}));

const bak = path.join(ROOT, 'jimeng', 'backup', rel);
const src = fs.existsSync(bak) ? bak : path.join(ROOT, 'public', rel);
const tone = toneOf(src);
const dark = tone.mean < 0.3 && !keepWarm;
const base = dark
  ? ANCHOR.replace('暖金棕主调，朱红点缀', '以青黑、暗绿、褐灰为主调，暖色只允许出现在局部光源上')
  : ANCHOR;
const usage = t.cat === 'map-backgrounds'
  ? '用途：地图节点全景背景，纵深通道式构图，天空与远景被雾吞掉，看不清尽头。'
  : '';
const prompt = `${toneClause(tone)}。${base}\n${usage}\n画面内容：${t.subject}${extra ? '。' + extra : ''}。\n输出：${t.w}x${t.h} 比例 ${t.ratio} 的完整画面。\n避免出现：明亮金色、通体发光的天空、大面积暖黄照明、${NEGATIVE}`;

console.log('影调实测:', JSON.stringify(tone), dark ? '→ 暗调，已摘掉暖金主调' : '→ 保留暖金主调');
fs.writeFileSync(path.join(ROOT, 'jimeng', 'work', 'last-custom-prompt.txt'), prompt, 'utf8');

const projectId = JSON.parse(fs.readFileSync(path.join(ROOT, 'jimeng', 'canvas.json'), 'utf8')).projectId;
const up = await cli(['resource', 'upload', '--file', src, '--project-id', projectId, '--name', path.basename(rel, '.png') + '-ref', '--format', 'json']);
const refId = up.json?.data?.resource?.resourceId || up.json?.data?.resourceId;
if (!refId) { console.log('上传失败:', up.stdout.slice(0, 200)); process.exit(1); }

const created = await cli(['node', 'create', 'image', '--project-id', projectId, '--mode', 'i2i', '--model', 'seedream_5.5',
  '--ref', 'res:' + refId, '--ratio', t.ratio, '--resolution', t.w >= 1200 ? '2K' : '1.5K', '--count', '1',
  '--prompt', prompt, '--title', path.basename(rel, '.png').slice(0, 40), '--run', '--non-interactive', '--format', 'json']);
const submitId = created.json?.data?.submission?.submitId;
if (!submitId) { console.log('提交失败:', created.json?.error?.message || created.stdout.slice(0, 240)); process.exit(1); }
console.log('提交:', submitId, '报价:', JSON.stringify(created.json?.data?.quote));

const waited = await cli(['operation', 'wait', submitId, '--project-id', projectId, '--format', 'json']);
const outId = waited.json?.data?.resourceId || waited.json?.data?.resources?.[0]?.resourceId;
if (!outId) { console.log('等待失败:', waited.stdout.slice(0, 240)); process.exit(1); }

const raw = path.join(ROOT, 'jimeng', 'work', path.basename(rel));
await cli(['resource', 'download', outId, '--project-id', projectId, '--output', raw, '--format', 'json']);
const rawTone = toneOf(raw);
console.log('原片实测影调:', JSON.stringify(rawTone));

const dst = path.join(ROOT, 'public', rel);
fitImage(raw, dst, { w: t.w, h: t.h }, { alpha: !!t.alpha });
const after = toneOf(dst);
console.log(`替换后 ${t.w}x${t.h} 实测影调: 亮度 ${(after.mean * 100).toFixed(0)}% 主色 ${after.hueName} | 目标 ${(tone.mean * 100).toFixed(0)}% ${tone.hueName}`);
console.log('资源:', outId, '| 原片留档:', path.relative(ROOT, raw));
