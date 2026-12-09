// 试探透明层能不能重刷：让即梦在纯品红底上画面板，再用 ffmpeg chromakey 抠透明。
// 用法: node jimeng/try-transparent.mjs <public 下的相对路径>
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = process.env.DREAMINA_BIN || 'C:\\Users\\Administrator\\bin\\dreamina-canvas.exe';
const FFMPEG = 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
const rel = process.argv[2] || 'assets/ui-r5/panels/panel_battle_log_scroll.png';
const src = path.join(ROOT, 'public', rel);
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'jimeng', 'manifest-all.json'), 'utf8')).targets;
const t = manifest.find((x) => x.file === rel);
if (!t) { console.log('清单里没有', rel); process.exit(1); }

const run = (argv, timeout = 420000) => new Promise((res) => execFile(CLI, argv, { maxBuffer: 16 << 20, timeout, windowsHide: true }, (e, so, se) => {
  let j = null; try { j = JSON.parse(String(so).trim()); } catch { }
  res({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, json: j, stdout: String(so), stderr: String(se) });
}));

const projectId = JSON.parse(fs.readFileSync(path.join(ROOT, 'jimeng', 'canvas.json'), 'utf8')).projectId;
const up = await run(['resource', 'upload', '--file', src, '--project-id', projectId, '--name', 'transparent-probe', '--format', 'json']);
const refId = up.json?.data?.resource?.resourceId || up.json?.data?.resourceId;
console.log('参考图:', refId || up.stdout.slice(0, 160));

const magenta = t.prompt.replace(/输出：[^\n]+/, `输出：${t.w}x${t.h} 的完整画面。整个画面背景必须是纯一色 #FF00FF 品红，平涂无渐变无阴影无投影，主体之外全是这个颜色，边缘干净利落便于后期抠图。`);
const created = await run(['node', 'create', 'image', '--project-id', projectId, '--mode', 'i2i', '--model', 'seedream_5.5',
  '--ref', 'res:' + refId, '--ratio', t.ratio, '--resolution', '1.5K', '--count', '1', '--prompt', magenta, '--title', 'transparent-probe', '--run', '--non-interactive', '--format', 'json']);
const submitId = created.json?.data?.submission?.submitId;
if (!submitId) { console.log('提交失败:', created.json?.error?.message || created.stdout.slice(0, 300)); process.exit(1); }
console.log('提交:', submitId, '报价:', JSON.stringify(created.json?.data?.quote));
const waited = await run(['operation', 'wait', submitId, '--project-id', projectId, '--format', 'json']);
const outId = waited.json?.data?.resourceId || waited.json?.data?.resources?.[0]?.resourceId;
if (!outId) { console.log('等待失败:', waited.stdout.slice(0, 300)); process.exit(1); }
const raw = path.join(ROOT, 'jimeng', 'work', 'probe-raw.png');
await run(['resource', 'download', outId, '--project-id', projectId, '--output', raw, '--format', 'json']);
const b = fs.readFileSync(raw);
console.log('原样下载:', b.readUInt32BE(16) + 'x' + b.readUInt32BE(20), 'colorType', b[25], b[25] === 6 ? '(带透明)' : '(不透明)');

// 抠品红
const keyed = path.join(ROOT, 'jimeng', 'work', 'probe-keyed.png');
execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', raw, '-vf', `chromakey=0xFF00FF:0.12:0.03,scale=${t.w}:${t.h}:force_original_aspect_ratio=increase,crop=${t.w}:${t.h}`, '-frames:v', '1', keyed]);
const k = fs.readFileSync(keyed);
console.log('抠图后:', k.readUInt32BE(16) + 'x' + k.readUInt32BE(20), 'colorType', k[25], k[25] === 6 ? '(带透明)' : '(不透明)');
// 叠到深色底上看边缘有没有品红残留
const over = path.join(ROOT, 'jimeng', 'work', 'probe-on-dark.png');
execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=0x1a1714:s=${t.w}x${t.h}`, '-i', keyed, '-filter_complex', '[0][1]overlay=0:0', '-frames:v', '1', '-q:v', '3', over]);
console.log('叠深色底预览:', path.relative(ROOT, over));
console.log('产物:', path.relative(ROOT, raw), '和', path.relative(ROOT, keyed));
