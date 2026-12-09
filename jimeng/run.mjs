// 即梦重刷流水线：上传原图作构图参考 → i2i 生成 → 等待 → 下载 → 裁到原尺寸 → 备份并替换。
// 用法:
//   node jimeng/run.mjs --pilot            试点 12 张（各类都覆盖，含 2 张透明层试探）
//   node jimeng/run.mjs --cat cards        按类别跑
//   node jimeng/run.mjs --files a.png,b.png 指定文件
//   node jimeng/run.mjs --dry-run          只打印计划，不调用即梦
// 已完成的会跳过（看 ledger.jsonl），失败的不重复提交，保留 submitId 供查询。
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fitImage } from './fit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = process.env.DREAMINA_BIN || 'C:\\Users\\Administrator\\bin\\dreamina-canvas.exe';
const FFMPEG = process.env.FFMPEG_BIN || 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
const CANVAS_FILE = path.join(ROOT, 'jimeng', 'canvas.json');
const LEDGER = path.join(ROOT, 'jimeng', 'ledger.jsonl');
const WORK = path.join(ROOT, 'jimeng', 'work');
const BACKUP = path.join(ROOT, 'jimeng', 'backup');
const CONCURRENCY = Number(process.env.JIMENG_CONCURRENCY || 3);
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const has = (k) => args.includes('--' + k);

fs.mkdirSync(WORK, { recursive: true });
fs.mkdirSync(BACKUP, { recursive: true });

function cli(argv, { timeout = 420000 } = {}) {
  return new Promise((resolve) => {
    execFile(CLI, argv, { maxBuffer: 16 * 1024 * 1024, timeout, windowsHide: true }, (err, stdout, stderr) => {
      let json = null;
      try { json = JSON.parse(String(stdout || '').trim()); } catch { /* 保留原文 */ }
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, json, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function sh(cmd, argv, { timeout = 120000 } = {}) {
  return new Promise((resolve) => execFile(cmd, argv, { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (e, so, se) => resolve({ code: e ? 1 : 0, stdout: so, stderr: se })));
}

function readLedger() {
  if (!fs.existsSync(LEDGER)) return new Map();
  const m = new Map();
  for (const line of fs.readFileSync(LEDGER, 'utf8').trim().split(/\r?\n/)) {
    try { const j = JSON.parse(line); if (j.file) m.set(j.file, j); } catch { /* 跳过坏行 */ }
  }
  return m;
}
function logLedger(rec) {
  fs.appendFileSync(LEDGER, JSON.stringify(rec) + '\n', 'utf8');
}

async function ensureCanvas() {
  if (fs.existsSync(CANVAS_FILE)) {
    const j = JSON.parse(fs.readFileSync(CANVAS_FILE, 'utf8'));
    if (j.projectId) return j.projectId;
  }
  const r = await cli(['canvas', 'create', '玄箓行·即梦重制', '--format', 'json']);
  const id = r.json?.data?.project?.projectId;
  if (!id) throw new Error('建画布失败：' + (r.json?.error?.message || r.stdout.slice(0, 200) || r.stderr.slice(0, 200)));
  fs.writeFileSync(CANVAS_FILE, JSON.stringify({ projectId: id, webUrl: r.json?.data?.project?.webUrl, createdAt: new Date().toISOString() }, null, 2), 'utf8');
  return id;
}

// 分辨率按目标尺寸选：大图 2K，小图 1.5K 就够，省积分
function pickResolution(w) {
  return w >= 1200 ? '2K' : '1.5K';
}

// 透明叠加层走变通路线：让模型在纯品红底上画，回来 chromakey 抠掉。壁画色板里没有品红，安全。
function magentaPrompt(t) {
  return t.prompt.replace(
    /输出：[^\n]+/,
    `输出：${t.w}x${t.h} 的完整画面。整个背景必须是纯一色 #FF00FF 品红，平涂、无渐变、无阴影、无投影、无地面；主体之外全部是这个颜色，主体边缘干净利落，方便后期抠图。`,
  );
}

async function fitToTarget(raw, t) {
  const finalTmp = raw + '.fit.png';
  return { file: fitImage(raw, finalTmp, { w: t.w, h: t.h }, { alpha: !!t.alpha }), path: finalTmp };
}

const PILOT = [
  'assets/ui-r5/cards/card_strike.png',
  'assets/ui-r5/cards/card_flame-talisman.png',
  'assets/ui-r5/cards/card_ghost-needle.png',
  'assets/ui-r5/cards/card_asura-blood.png',
  'assets/ui-r5/enemies/enemy_foxYao_battle.png',
  'assets/ui-r5/enemies/enemy_ironCorpse_battle.png',
  'assets/ui-r5/map-backgrounds/map_stage_bg_01_shanmenwai_initial_runtime_candidate_1920x1080.png',
  'assets/ui-r5/map-backgrounds/map_stage_bg_05_gumiao_yizhi_runtime_candidate_1920x1080.png',
  'assets/ui-r5/backgrounds/bg_combat_xiaoxitian_hall.png',
  'assets/ui-r5/backgrounds/bg_shop_cave.png',
  'assets/ui-r5/panels/panel_battle_log_scroll.png',
  'assets/ui-r5/effects/effect_battleIntent_large.png',
];

async function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'jimeng', 'manifest-all.json'), 'utf8')).targets;
  const live = manifest.filter((t) => t.referenced); // 只刷代码真会加载的，死资产不烧积分
  let list;
  if (has('files')) {
    const want = new Set(flag('files', '').split(','));
    list = manifest.filter((t) => want.has(t.file));
  } else if (has('cat')) {
    list = live.filter((t) => t.cat === flag('cat', ''));
  } else if (has('pilot')) {
    const byFile = new Map(manifest.map((t) => [t.file, t]));
    list = PILOT.map((f) => byFile.get(f)).filter(Boolean);
    const missing = PILOT.filter((f) => !byFile.has(f));
    if (missing.length) console.log('试点清单里没进 manifest 的（图集或找不到）:', missing.join(', '));
  } else if (has('alpha')) {
    list = live.filter((t) => t.alpha);
  } else if (has('everything')) {
    list = live;
  } else {
    list = live.filter((t) => !t.alpha);
  }

  const done = readLedger();
  const redoIdx = args.indexOf('--redo');
  const redoSet = redoIdx >= 0 ? new Set(args[redoIdx + 1].split(',').map((s) => s.replace(/^\.?\//, ''))) : null;
  let todo = list.filter((t) => done.get(t.file)?.status !== 'done');
  if (redoSet) {
    const extra = manifest.filter((t) => redoSet.has(t.file) && !todo.includes(t));
    todo = [...new Set([...todo, ...extra])];
  }
  console.log(`本次目标 ${list.length} 张，已完成 ${list.length - todo.length} 张，待跑 ${todo.length} 张${redoSet ? `（指定重做 ${redoSet.size} 张）` : ''}`);
  if (!todo.length) return;

  if (has('dry-run')) {
    for (const t of todo.slice(0, 20)) console.log(`${t.file}  ${t.w}x${t.h} ${t.ratio} ${pickResolution(t.w)} alpha=${t.alpha}`);
    console.log('（dry-run，没有调用即梦）');
    return;
  }

  const projectId = await ensureCanvas();
  console.log('画布:', projectId);

  let ok = 0, fail = 0, running = 0;
  const queue = [...todo];

  async function worker() {
    while (queue.length) {
      const t = queue.shift();
      running++;
      const startedAt = Date.now();
      const rec = { file: t.file, cat: t.cat, w: t.w, h: t.h, ratio: t.ratio, resolution: pickResolution(t.w), status: 'running', startedAt: new Date().toISOString() };
      try {
        // 1. 上传原图作构图参考
        const up = await cli(['resource', 'upload', '--file', t.abs, '--project-id', projectId, '--name', path.basename(t.file, '.png') + '-ref', '--format', 'json'], { timeout: 180000 });
        const refId = up.json?.data?.resource?.resourceId || up.json?.data?.resourceId || up.json?.data?.resources?.[0]?.resourceId;
        if (!refId) throw new Error('上传参考图失败：' + (up.json?.error?.message || up.stdout.slice(0, 160) || up.stderr.slice(0, 160)));
        rec.refResourceId = refId;

        // 2. 提交 i2i 生成（透明层改走品红底 + 后期抠图）
        const promptText = t.alpha ? magentaPrompt(t) : t.prompt;
        const createArgs = ['node', 'create', 'image', '--project-id', projectId, '--mode', 'i2i', '--model', 'seedream_5.5',
          '--ref', 'res:' + refId, '--ratio', t.ratio, '--resolution', rec.resolution, '--count', '1',
          '--prompt', promptText, '--title', path.basename(t.file, '.png').slice(0, 40), '--run', '--non-interactive', '--format', 'json'];
        const created = await cli(createArgs, { timeout: 240000 });
        rec.quote = created.json?.data?.quote ?? created.json?.data?.submission?.quote ?? null;
        const submitId = created.json?.data?.submission?.submitId || created.json?.data?.submitId;
        if (!submitId) throw new Error(`提交失败（退出码 ${created.code}）：` + (created.json?.error?.message || created.stdout.slice(0, 200) || created.stderr.slice(0, 200)));
        rec.submitId = submitId;
        rec.nodeId = created.json?.data?.node?.nodeId || null;
        logLedger(rec);

        // 3. 等待
        const waited = await cli(['operation', 'wait', submitId, '--project-id', projectId, '--format', 'json']);
        const d = waited.json?.data ?? {};
        const outResId = d.resourceId || (Array.isArray(d.resources) ? d.resources[0]?.resourceId : d.resources?.resourceId);
        if (!outResId) throw new Error('等待没拿到素材：' + (waited.json?.error?.message || waited.stdout.slice(0, 200)));
        rec.outResourceId = outResId;

        // 4. 下载
        const raw = path.join(WORK, path.basename(t.file));
        const dl = await cli(['resource', 'download', outResId, '--project-id', projectId, '--output', raw, '--format', 'json'], { timeout: 180000 });
        if (!fs.existsSync(raw)) throw new Error('下载失败：' + (dl.json?.error?.message || dl.stdout.slice(0, 160)));

        // 5. 切掉含角标的顶带，按目标比例回裁，再精确缩回原尺寸；透明层同时抠掉品红底
        const fitted = await fitToTarget(raw, t);
        const finalTmp = fitted.path;

        // 6. 备份原图，再替换
        const bak = path.join(BACKUP, t.file);
        fs.mkdirSync(path.dirname(bak), { recursive: true });
        if (!fs.existsSync(bak)) fs.copyFileSync(t.abs, bak);
        fs.copyFileSync(finalTmp, t.abs);
        fs.copyFileSync(finalTmp, raw.replace(/\.png$/, '.final.png'));

        const info = pngInfo(t.abs);
        rec.status = 'done';
        rec.finishedAt = new Date().toISOString();
        rec.ms = Date.now() - startedAt;
        rec.replacedSize = `${info.w}x${info.h}`;
        rec.replacedAlpha = info.alpha;
        rec.crop = fitted.file;
        rec.bytes = fs.statSync(t.abs).size;
        logLedger({ ...rec });
        ok++;
        console.log(`  [ok ${ok}] ${t.file} → ${info.w}x${info.h}${info.alpha ? ' (透明)' : ''} ${(Date.now() - startedAt) / 1000 | 0}s`);
      } catch (e) {
        rec.status = 'failed';
        rec.error = e.message.slice(0, 400);
        rec.finishedAt = new Date().toISOString();
        logLedger(rec);
        fail++;
        console.log(`  [失败] ${t.file}: ${e.message.slice(0, 200)}`);
      } finally {
        running--;
      }
    }
  }

  const workers = Array.from({ length: Math.min(CONCURRENCY, todo.length) }, () => worker());
  await Promise.all(workers);
  console.log(`\n完成 ${ok}，失败 ${fail}。账本：jimeng/ledger.jsonl，原图备份：jimeng/backup/`);
}

function pngInfo(p) {
  const b = fs.readFileSync(p);
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), ct = b[25];
  return { w, h, alpha: ct === 6 || ct === 4 };
}

main().catch((e) => { console.error('流水线中止：', e.message); process.exit(1); });
