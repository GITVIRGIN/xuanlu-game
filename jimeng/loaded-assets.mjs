// 实测：驱动游戏走遍各界面，记录浏览器真的加载了哪些图片 URL。
// 用法: node jimeng/loaded-assets.mjs [端口]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('D:/workspace/deepseekgame/old/node_modules/playwright-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = process.argv[2] || '5187';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe',
  args: ['--no-sandbox'],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const loaded = new Set();
page.on('response', async (r) => {
  const u = r.url();
  if (/\/assets\/.+\.(png|jpg|jpeg|webp|svg)$/i.test(u) && r.status() === 200) loaded.add(new URL(u).pathname);
});

const go = async (label, fn) => {
  try { await fn(); } catch (e) { console.log('  步骤失败', label, String(e.message).slice(0, 90)); }
  await page.waitForTimeout(1200);
  console.log(`  ${label}: 累计 ${loaded.size}`);
};

await page.goto(`http://127.0.0.1:${PORT}/?harness=1`, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForFunction(() => window.__dsgHarness && window.__dsgHarness.ready().ok, null, { timeout: 30000 });
await page.waitForTimeout(1500);

await go('主菜单 home', async () => {});
await go('点开始/模式选择', async () => {
  for (const sel of ['button:has-text("开始行旅")', 'button:has-text("行旅")', 'button:has-text("开始")', '[data-action="start"]']) {
    const el = await page.$(sel);
    if (el) { await el.click().catch(() => {}); break; }
  }
});
await go('开局 route', async () => page.evaluate(() => window.__dsgHarness.startNormalRun()));
await go('进战斗', async () => page.evaluate(() => window.__dsgHarness.enterFirstCombat()));
await go('挂满状态（触发状态图标与浮窗）', async () => {
  await page.evaluate(() => window.__dsgHarness.setPlayerStatuses([
    { id: 'bleed', stacks: 6 }, { id: 'burn', stacks: 9 }, { id: 'poison', stacks: 5 }, { id: 'bind', stacks: 3 },
    { id: 'thorn', stacks: 4 }, { id: 'weak', stacks: 3 }, { id: 'shield', stacks: 4 }, { id: 'stasis', stacks: 2 },
    { id: 'brittle', stacks: 2 }, { id: 'chaos', stacks: 2 }, { id: 'ward', stacks: 3 },
  ]));
  await page.evaluate(() => window.__dsgHarness.openStatusPopover());
});
await go('打出一张牌（触发打击特效）', async () => {
  await page.evaluate(() => window.__dsgHarness.closeStatusPopover());
  const card = await page.$('.card, [data-card], [draggable]');
  if (card) {
    await card.click({ force: true }).catch(() => {});
    const target = await page.$('[data-enemy], .enemy');
    if (target) await target.click({ force: true }).catch(() => {});
  }
});
await go('结束回合', async () => {
  const b = await page.$('button:has-text("结束回合")');
  if (b) await b.click().catch(() => {});
});
await go('敌人信息/详情', async () => {
  for (const sel of ['[data-enemy]', '.enemy-card', '[data-owner="enemy"]']) {
    const el = await page.$(sel);
    if (el) { await el.click({ force: true }).catch(() => {}); break; }
  }
});
await go('牌组/图鉴界面', async () => {
  for (const sel of ['button:has-text("牌组")', 'button:has-text("行旅")', '[data-view="deck"]']) {
    const el = await page.$(sel);
    if (el) { await el.click().catch(() => {}); break; }
  }
});

const list = [...loaded].sort();
fs.writeFileSync(path.join(ROOT, 'jimeng', 'loaded-assets.json'), JSON.stringify({ at: new Date().toISOString(), port: Number(PORT), count: list.length, urls: list }, null, 1), 'utf8');

// 与清单对照
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'jimeng', 'manifest-all.json'), 'utf8')).targets;
const loadedRel = new Set(list.map((u) => u.replace(/^\//, '')));
const reallyUsed = manifest.filter((t) => loadedRel.has(t.file));
const declaredOnly = manifest.filter((t) => !loadedRel.has(t.file) && t.referenced);
const by = (arr) => arr.reduce((a, t) => (a[t.cat] = (a[t.cat] || 0) + 1, a), {});
console.log(`\n浏览器实际加载到的清单内图片: ${reallyUsed.length} / ${manifest.length}`);
console.log('实际加载，按类别:', JSON.stringify(by(reallyUsed)));
console.log(`只在资源表里声明、这一轮没加载: ${declaredOnly.length}`);
console.log('其中按类别:', JSON.stringify(by(declaredOnly)));
await browser.close();
