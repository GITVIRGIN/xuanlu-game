// 重刷清单：以"运行时真的会显示"为准，而不是资源表里声明了什么。
// 消费方只有两处：cardArtView.js 的 cardArtwork(任意卡 id)，main.js 的 enemyBattleArt / mapStageBackgroundForFloor，
// 再加上各文件里的字面引用和 CSS url()。图集按格子裁切，换整图会错位，一律排除。
// 用法: node jimeng/build-manifest.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ANCHOR, PER_CATEGORY, NEGATIVE } from './style-anchor.mjs';
import { toneOf, toneClause } from './tone.mjs';

const SRC_PUBLIC = 'D:/workspace/gpt/xuanluxing-published-refactor/public';
// 影调一律按"没被替换过的原图"实测：先看本地备份，再看只读的源项目
function toneSource(file) {
  const bak = path.join(ROOT, 'jimeng', 'backup', file);
  if (fs.existsSync(bak)) return bak;
  const src = path.join(SRC_PUBLIC, file);
  return fs.existsSync(src) ? src : null;
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DECL_MAPS = new Set(['uiR5Assets.js', 'uiR3Assets.js']);

function block(name) {
  const src = fs.readFileSync(path.join(ROOT, 'src/ui/uiR5Assets.js'), 'utf8');
  const start = src.indexOf(`const ${name} = {`);
  let i = src.indexOf('{', start), depth = 0, j = i;
  for (; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (!depth) break; }
  }
  return JSON.parse(src.slice(i, j + 1).replace(/,\s*}/g, '}'));
}

const mod = await import(pathToFileURL(path.join(ROOT, 'src/ui/uiR5Assets.js')).href);
const { cards } = await import(pathToFileURL(path.join(ROOT, 'src/core/data.js')).href);
const cardArtMap = block('cardArtMap');
const enemyAssetMap = block('enemyAssetMap');
const effectAssetMap = block('effectAssetMap');

// ---------- 1. 收集运行时可达的图片路径 ----------
const live = new Map(); // rel -> 说明
function add(p, reason) {
  const key = String(p).replace(/^\.?\//, '').replace(/^public\//, '').replace(/^\.\.\/assets/, 'assets').replace(/^\/+/, '');
  if (!live.has(key)) live.set(key, reason);
}

(function scan(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { scan(p); continue; }
    if (!/\.(js|css|html|mjs)$/.test(e.name)) continue;
    if (DECL_MAPS.has(e.name)) continue;
    const t = fs.readFileSync(p, 'utf8');
    const rel = path.relative(ROOT, p).replace(/\\/g, '/');
    for (const m of t.matchAll(/['"]([^'"\n]{0,200}?\.(?:png|jpg|jpeg|webp))['"]/gi)) add(m[1], rel);
    for (const m of t.matchAll(/url\((['"]?)([^)'"]+\.(?:png|jpg|jpeg|webp))\1\)/gi)) add(m[2], rel);
  }
})(path.join(ROOT, 'src'));
for (const m of fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/['"]([^'"\n]{0,200}?\.(?:png|jpg|jpeg|webp))['"]/gi)) add(m[1], 'index.html');

for (const id of Object.keys(cards)) add(mod.r5CardArtUrl(id), 'cardArtwork 可达');
for (const e of mod.r5EnemyAssetEntries()) add(e.battlePath, 'enemyBattleArt 可达');
for (const [k, v] of Object.entries(mod.R5_MAP_STAGE_BACKGROUNDS)) add(v.url, 'mapStageBackgroundForFloor 可达');

// ---------- 2. 中文名查表 ----------
const cardName = new Map(Object.entries(cardArtMap).map(([id, f]) => [f.replace(/^\//, ''), cards[id]?.name || id]));
const enemyName = new Map();
for (const [id, m] of Object.entries(enemyAssetMap)) {
  if (m.battlePath) enemyName.set(m.battlePath.replace(/^\//, ''), m.nameZh || id);
  if (m.portraitPath) enemyName.set(m.portraitPath.replace(/^\//, ''), (m.nameZh || id) + ' 肖像');
}
const effectName = new Map();
for (const [id, m] of Object.entries(effectAssetMap)) {
  if (m.iconPath) effectName.set(m.iconPath.replace(/^\//, ''), `状态「${m.nameZh || id}」图标`);
  if (m.largeEffectPath) effectName.set(m.largeEffectPath.replace(/^\//, ''), `状态「${m.nameZh || id}」大特效`);
}
const RARITY_CN = { common: '普通', uncommon: '精良', rare: '稀有', legendary: '传说', curse: '诅咒' };
const STYLE_CN = { physical: '武斗', spell: '术法', shell: '护体', bleed: '流血', control: '控制', poison: '毒瘴' };
const GLOSS = {
  home: '山门归家', combat: '小西天大殿', reward: '供桌奖励', gatherAsh: '集灰坛', modeSelect: '山门甬道', shop: '洞窟商铺', gameOver: '六道轮回',
  relicSelect: '遗物选择面板', cardReward: '卡牌奖励面板', statusTooltip: '状态说明浮窗', enemyPanel: '敌人信息框', battleLog: '战斗记录面板',
  handArea: '手牌区底板', discardDrawBar: '弃牌抽牌条', topStatusBar: '顶部状态条', mythPanel: '神话修持面板',
  deck: '牌组图标', discard: '弃牌图标', gold: '灵钱图标', hp: '气血图标', relic: '法宝图标', scroll: '卷轴图标', settings: '设置图标', target: '指向图标', plus: '加号图标', lock: '锁扣图标',
};
const FILE_GLOSS = {
  panel_enemy_niche: '敌人信息格底板', panel_enemy_niche_selected: '敌人信息格选中态底板', panel_battle_log_scroll_r5_refined: '战斗记录面板精修底板',
  panel_enemy_standee_motif: '敌人立像装饰底纹', bg_reward_altar: '奖励供桌场景', effect_thunder_lightning_strike_r5_256: '雷系打击特效',
  effect_poison_toxic_cloud_r5_256: '毒瘴打击特效', effect_block_guardian_shield_r5_256: '格挡护盾特效',
};
const MAP_NAME = Object.fromEntries(Object.entries(mod.R5_MAP_STAGE_BACKGROUNDS).map(([k, v]) => [String(v.url).replace(/^\//, ''), v.displayName || k]));

// ---------- 3. 尺寸、透明、比例 ----------
function pngInfo(p) {
  const b = fs.readFileSync(p);
  if (!(b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)) return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), alpha: b[25] === 6 || b[25] === 4 || b.subarray(0, 4096).includes(Buffer.from('tRNS', 'latin1')) };
}
const RATIOS = ['1:1', '3:4', '4:3', '2:3', '3:2', '16:9', '9:16', '21:9'];
function nearestRatio(w, h) {
  const r = w / h;
  let best = RATIOS[0], bd = Infinity;
  for (const s of RATIOS) {
    const [a, b] = s.split(':').map(Number);
    const d = Math.abs(Math.log((a / b) / r));
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}

// ---------- 4. 出清单 ----------
const targets = [];
const skipped = { atlas: 0, vector: 0, missing: 0 };
for (const [file, reason] of [...live.entries()].sort()) {
  if (/atlas/i.test(file)) { skipped.atlas++; continue; }
  if (!/\.(png|jpg|jpeg|webp)$/i.test(file)) { skipped.vector++; continue; }
  const abs = path.join(ROOT, 'public', file);
  if (!fs.existsSync(abs)) { skipped.missing++; continue; }
  const info = pngInfo(abs);
  if (!info) { skipped.vector++; continue; }

  const cat = /\/cards\//.test(file) ? 'cards' : /\/enemies\//.test(file) ? 'enemies' : /\/effects\//.test(file) ? 'effects'
    : /\/panels\//.test(file) ? 'panels' : /\/map-backgrounds\//.test(file) ? 'map-backgrounds' : /\/backgrounds\//.test(file) ? 'backgrounds'
      : /\/icons\//.test(file) ? 'icons' : /\/buttons\//.test(file) ? 'buttons' : /\/tokens\//.test(file) ? 'tokens' : 'other';
  const stem = path.basename(file, path.extname(file));
  const display = cardName.get(file.replace(/^\//, '')) || enemyName.get(file.replace(/^\//, '')) || effectName.get(file.replace(/^\//, ''))
    || MAP_NAME[file] || FILE_GLOSS[stem] || GLOSS[stem] || stem;

  let subject = display;
  if (cat === 'cards') {
    const id = Object.entries(cardArtMap).find(([, f]) => f.replace(/^\//, '') === file)?.[0];
    const c = cards[id] || {};
    subject = `「${c.name || display}」${c.rarity ? '（' + (RARITY_CN[c.rarity] || c.rarity) + '）' : ''}${c.style ? '，' + (STYLE_CN[c.style] || c.style) + '路数' : ''}：${(c.text || '').replace(/\s+/g, ' ')}`;
  } else if (cat === 'enemies') {
    subject = `${display}，牌桌上的敌人，正面向对手压过来的气势`;
  } else if (cat === 'map-backgrounds') {
    subject = `${display}：横向纵深通道式全景，一条路通向远处`;
  } else if (cat === 'panels') {
    subject = `${display}，中央大面积留空给文字`;
  } else if (cat === 'effects') {
    subject = `${display}，主体居中，四周是纯色背景便于抠图`;
  }

  const note = cat === 'cards' ? '卡牌插画，画这一张牌打出去时发生的场面'
    : cat === 'enemies' ? '半身或全身立绘'
      : cat === 'map-backgrounds' ? '天空区域保持干净以便叠加界面元素'
        : cat === 'panels' ? '描金细线双线圆角边框，深色绢底'
          : cat === 'effects' ? '边缘干净不糊，颜色按属性区分' : '';

  const ratio = nearestRatio(info.w, info.h);
  const body = String(subject).replace(/[。.；;\s]+$/, '');
  const noteTxt = note ? '。' + String(note).replace(/[。.；;\s]+$/, '') : '';
  const ts = toneSource(file);
  const tone = ts ? toneClause(toneOf(ts)) : '';
  const toneLine = tone ? `\n本图影调（按原图实测，优先级高于上面的主调描述）：${tone}。` : '';
  const prompt = `${ANCHOR}\n${PER_CATEGORY[cat] || ''}\n画面内容：${body}${noteTxt}。${toneLine}\n输出：${info.w}x${info.h} 比例 ${ratio} 的完整画面，四边自然压暗，主体清晰。\n避免出现：${NEGATIVE}`;

  targets.push({
    cat, file, abs, display, reason,
    referenced: true,
    w: info.w, h: info.h, alpha: info.alpha, ratio,
    subject, prompt, bytes: fs.statSync(abs).size,
  });
}

const opaque = targets.filter((t) => !t.alpha);
const alphaSet = targets.filter((t) => t.alpha);
fs.writeFileSync(path.join(ROOT, 'jimeng', 'manifest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), scope: 'live', count: targets.length, targets }, null, 1), 'utf8');
fs.writeFileSync(path.join(ROOT, 'jimeng', 'manifest-all.json'), JSON.stringify({ generatedAt: new Date().toISOString(), scope: 'live', count: targets.length, targets }, null, 1), 'utf8');

const rows = {};
for (const t of targets) {
  rows[t.cat] = rows[t.cat] || { 张数: 0, 带透明: 0, 尺寸: new Map() };
  rows[t.cat].张数++;
  rows[t.cat].带透明 += t.alpha ? 1 : 0;
  const s = `${t.w}x${t.h}`;
  rows[t.cat].尺寸.set(s, (rows[t.cat].尺寸.get(s) || 0) + 1);
}
console.log(`运行时可见位图 ${targets.length} 张（不透明 ${opaque.length}、带透明 ${alphaSet.length}）；跳过 图集 ${skipped.atlas}、矢量 ${skipped.vector}、缺文件 ${skipped.missing}`);
console.table(Object.entries(rows).map(([k, v]) => ({ 类别: k, 张数: v.张数, 带透明: v.带透明, 尺寸: [...v.尺寸.entries()].map(([s, n]) => `${s}×${n}`).join(' ') })));
const cost = targets.reduce((a, t) => a + (t.w >= 1200 ? 6 : 4), 0);
console.log(`按报价口径估算：1.5K 4 积分、2K 6 积分，整包 ${targets.length} 张 ≈ ${cost} 积分`);
