// 图集逐格重刷：裁格当参考 → i2i → 切角标 → 影调回贴 → 按原像素矩形贴回图集。
// 用法: node jimeng/atlas-run.mjs [--dry] [--atlas <路径片段>]
import fs from 'node:fs';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { atlasCells } from './atlas-cells.mjs';
import { ANCHOR, NEGATIVE } from './style-anchor.mjs';
import { toneOf, toneClause } from './tone.mjs';
import { fitImage } from './fit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = process.env.DREAMINA_BIN || 'C:\\Users\\Administrator\\bin\\dreamina-canvas.exe';
const FFMPEG = 'D:\\JimengAI\\ffmpeg\\bin\\ffmpeg.exe';
const WORK = path.join(ROOT, 'jimeng', 'work', 'atlas');
const LEDGER = path.join(ROOT, 'jimeng', 'atlas-ledger.jsonl');
const CONCURRENCY = Number(process.env.JIMENG_CONCURRENCY || 4);
fs.mkdirSync(WORK, { recursive: true });

const { cards, enemies } = await import(pathToFileURL(path.join(ROOT, 'src/core/data.js')).href);
const dry = process.argv.includes('--dry');
const atlasIdx = process.argv.indexOf('--atlas');
const atlasFilter = atlasIdx >= 0 ? process.argv[atlasIdx + 1] : null;

const cli = (argv, timeout = 420000) => new Promise((res) => execFile(CLI, argv, { maxBuffer: 16 << 20, timeout, windowsHide: true }, (e, so, se) => {
  let j = null; try { j = JSON.parse(String(so).trim()); } catch { }
  res({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, json: j, stdout: String(so), stderr: String(se) });
}));
const ff = (args) => execFileSync(FFMPEG, ['-y', '-loglevel', 'error', ...args], { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });

function readLedger() {
  if (!fs.existsSync(LEDGER)) return new Map();
  const m = new Map();
  for (const l of fs.readFileSync(LEDGER, 'utf8').trim().split(/\r?\n/).filter(Boolean)) {
    try { const j = JSON.parse(l); if (j.key) m.set(j.key, j); } catch { }
  }
  return m;
}
const logLedger = (r) => fs.appendFileSync(LEDGER, JSON.stringify(r) + '\n', 'utf8');

// 影调回贴：curves 压亮度 + 通道增益对齐主色，与 tone-apply 同口径
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function curveFilter(k) {
  const pts = [0, 0.25, 0.5, 0.75, 1].map((x) => `${x}/${x === 0 || x === 1 ? x : Math.pow(x, k).toFixed(3)}`);
  return `curves=r='${pts.join(' ')}':g='${pts.join(' ')}':b='${pts.join(' ')}'`;
}
function toneMatch(src, dst, want) {
  const have = toneOf(src);
  const k = clamp(Math.log(want.mean) / Math.log(have.mean), 0.6, 3.2);
  const tmp = dst + '.t1.png';
  ff(['-i', src, '-vf', curveFilter(k), '-frames:v', '1', tmp]);
  const s1 = toneOf(tmp);
  const s1ch = [s1.r, s1.g, s1.b];
  const gains = want.ch.map((w, i) => clamp(w / Math.max(s1ch[i], 1), 0.45, 1.7));
  ff(['-i', src, '-vf', `${curveFilter(k)},colorchannelmixer=rr=${gains[0].toFixed(3)}:gg=${gains[1].toFixed(3)}:bb=${gains[2].toFixed(3)}`, '-frames:v', '1', dst]);
  fs.unlinkSync(tmp);
  return { k: +k.toFixed(2), gains: gains.map((v) => +v.toFixed(2)) };
}

const RARITY_CN = { common: '普通', uncommon: '精良', rare: '稀有', legendary: '传说', curse: '诅咒' };
const STYLE_CN = { physical: '武斗', spell: '术法', shell: '护体', bleed: '流血', control: '控制', poison: '毒瘴' };
function subjectOf(cell) {
  if (cell.kind === 'card') {
    const c = cards[cell.id] || {};
    return `「${c.name || cell.id}」${c.rarity ? '（' + (RARITY_CN[c.rarity] || c.rarity) + '）' : ''}${c.style ? '，' + (STYLE_CN[c.style] || c.style) + '路数' : ''}：${(c.text || '').replace(/\s+/g, ' ')}`;
  }
  const e = enemies[cell.id] || {};
  return `${e.name || cell.id}，真武模式的敌人立绘`;
}

let cells = atlasCells();
if (atlasFilter) cells = cells.filter((c) => c.atlas.includes(atlasFilter));
const done = readLedger();
const todo = cells.filter((c) => done.get(c.atlas + '#' + c.id)?.status !== 'done');
console.log(`图集格子 ${cells.length} 个，已完成 ${cells.length - todo.length}，待跑 ${todo.length}`);
if (dry) { for (const c of todo.slice(0, 12)) console.log(`  ${c.atlas} #${c.id} @${c.x},${c.y} ${c.w}x${c.h} ${c.ratio}`); process.exit(0); }

const projectId = JSON.parse(fs.readFileSync(path.join(ROOT, 'jimeng', 'canvas.json'), 'utf8')).projectId;
const queue = [...todo];
let ok = 0, fail = 0;

async function worker() {
  while (queue.length) {
    const c = queue.shift();
    const key = c.atlas + '#' + c.id;
    const rec = { key, atlas: c.atlas, id: c.id, cell: [c.x, c.y, c.w, c.h], status: 'running', at: new Date().toISOString() };
    try {
      const atlasPath = path.join(ROOT, 'public', c.atlas);
      const cellPng = path.join(WORK, `cell-${c.atlas.replace(/\W+/g, '_')}-${c.id}.png`);
      ff(['-i', atlasPath, '-vf', `crop=${c.w}:${c.h}:${c.x}:${c.y}`, '-frames:v', '1', cellPng]);
      const cellTone = toneOf(cellPng);
      const want = { ...cellTone, ch: [cellTone.r, cellTone.g, cellTone.b] };

      const up = await cli(['resource', 'upload', '--file', cellPng, '--project-id', projectId, '--name', 'cell-' + c.id, '--format', 'json']);
      const refId = up.json?.data?.resource?.resourceId || up.json?.data?.resourceId;
      if (!refId) throw new Error('上传失败：' + up.stdout.slice(0, 160));

      const prompt = `${ANCHOR}\n用途：卡牌/立绘单幅插画，画面只画一个场面，不要分格、不要边框、不要拼图感。\n画面内容：${subjectOf(c)}。\n本图影调（按原格实测，优先级高于上面的主调描述）：${toneClause(want)}。\n输出：${c.w}x${c.h} 比例 ${c.ratio} 的完整画面，四边自然压暗。\n避免出现：${NEGATIVE}`;
      const created = await cli(['node', 'create', 'image', '--project-id', projectId, '--mode', 'i2i', '--model', 'seedream_5.5',
        '--ref', 'res:' + refId, '--ratio', c.ratio, '--resolution', '1.5K', '--count', '1',
        '--prompt', prompt, '--title', ('cell-' + c.id).slice(0, 40), '--run', '--non-interactive', '--format', 'json']);
      const submitId = created.json?.data?.submission?.submitId;
      if (!submitId) throw new Error('提交失败：' + (created.json?.error?.message || created.stdout.slice(0, 200)));
      rec.submitId = submitId;
      rec.quote = created.json?.data?.quote ?? null;
      logLedger(rec);

      const waited = await cli(['operation', 'wait', submitId, '--project-id', projectId, '--format', 'json']);
      const outId = waited.json?.data?.resourceId || waited.json?.data?.resources?.[0]?.resourceId;
      if (!outId) throw new Error('等待失败：' + waited.stdout.slice(0, 200));
      const raw = path.join(WORK, `raw-${c.id}.png`);
      await cli(['resource', 'download', outId, '--project-id', projectId, '--output', raw, '--format', 'json']);
      if (!fs.existsSync(raw)) throw new Error('下载失败');

      const fitted = path.join(WORK, `fit-${c.id}.png`);
      fitImage(raw, fitted, { w: c.w, h: c.h }, { alpha: false });
      const matched = path.join(WORK, `match-${c.id}.png`);
      rec.tone = toneMatch(fitted, matched, want);

      // 贴回工作副本图集
      const workAtlas = path.join(WORK, path.basename(c.atlas));
      if (!fs.existsSync(workAtlas)) fs.copyFileSync(atlasPath, workAtlas);
      ff(['-i', workAtlas, '-i', matched, '-filter_complex', `[0][1]overlay=${c.x}:${c.y}`, '-frames:v', '1', workAtlas + '.tmp.png']);
      fs.renameSync(workAtlas + '.tmp.png', workAtlas);

      rec.status = 'done';
      logLedger(rec);
      ok++;
      console.log(`  [ok ${ok}] ${c.atlas.split('/').pop()} #${c.id} @${c.x},${c.y}`);
    } catch (e) {
      rec.status = 'failed';
      rec.error = String(e.message).slice(0, 300);
      logLedger(rec);
      fail++;
      console.log(`  [失败] ${c.id}: ${rec.error.slice(0, 160)}`);
    }
  }
}

await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, () => worker()));
console.log(`\n完成 ${ok}，失败 ${fail}`);

// 全部格子齐了的图集才替换进 public
const ledger = readLedger();
for (const atlas of [...new Set(cells.map((c) => c.atlas))]) {
  const all = cells.filter((c) => c.atlas === atlas);
  const ready = all.every((c) => ledger.get(atlas + '#' + c.id)?.status === 'done');
  if (!ready) { console.log('图集未齐，暂不替换：', atlas); continue; }
  const bak = path.join(ROOT, 'jimeng', 'backup', atlas);
  const src = path.join(ROOT, 'public', atlas);
  if (!fs.existsSync(bak)) { fs.mkdirSync(path.dirname(bak), { recursive: true }); fs.copyFileSync(src, bak); }
  fs.copyFileSync(path.join(WORK, path.basename(atlas)), src);
  const d = (() => { const b = fs.readFileSync(src); return b.readUInt32BE(16) + 'x' + b.readUInt32BE(20); })();
  console.log('已替换图集：', atlas, d);
}
