// 原路径实机验证：启动 D:/workspace/gpt/xuanluxing-published-refactor 的本地服务，
// 驱动 harness 拍主菜单 / 路线 / 牌桌 / 真武，并记录资源 4xx。
// 用法: node jimeng/check-original.mjs [端口]
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('D:/workspace/deepseekgame/old/node_modules/playwright-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIG = 'D:\\workspace\\gpt\\xuanluxing-published-refactor';
const PORT = process.argv[2] || '5188';
const OUT = path.join(ROOT, 'jimeng', 'shots', 'original-path');
fs.mkdirSync(OUT, { recursive: true });

const child = spawn(process.execPath, [path.join(ORIG, 'scripts', 'serve.mjs'), PORT], { cwd: ORIG, windowsHide: true, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe',
  args: ['--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const bad = new Set();
page.on('response', (r) => { if (r.status() >= 400 && /assets/.test(r.url())) bad.add(r.status() + ' ' + new URL(r.url()).pathname); });
page.on('pageerror', (e) => bad.add('pageerror ' + e.message.slice(0, 120)));

await page.goto(`http://127.0.0.1:${PORT}/?harness=1`, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForFunction(() => window.__dsgHarness && window.__dsgHarness.ready().ok, null, { timeout: 30000 });
const v = await page.evaluate(() => ({ label: window.__dsgHarness.getFullState().meta?.version ?? null, phase: window.__dsgHarness.getPhase() }));
console.log('初始:', JSON.stringify(v));
await page.screenshot({ path: path.join(OUT, '01-主菜单.png') });

await page.evaluate(() => window.__dsgHarness.startNormalRun());
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(OUT, '02-路线.png') });

const c = await page.evaluate(() => window.__dsgHarness.enterFirstCombat());
await page.waitForTimeout(2500);
console.log('进战斗:', JSON.stringify(c));
await page.screenshot({ path: path.join(OUT, '03-牌桌.png') });

const tm = await page.evaluate(() => window.__dsgHarness.startTrueMartialRun('physical'));
await page.waitForTimeout(1500);
const tm2 = await page.evaluate(() => window.__dsgHarness.enterFirstCombat());
await page.waitForTimeout(2500);
console.log('真武:', JSON.stringify(tm), JSON.stringify(tm2));
await page.screenshot({ path: path.join(OUT, '04-真武牌桌.png') });

const label = await page.evaluate(() => {
  const el = [...document.querySelectorAll('*')].find((n) => n.children.length === 0 && /REFACTOR-R\d+/.test(n.textContent || ''));
  return el ? el.textContent.trim() : null;
});
console.log('界面版本串:', label || '(未在可见文本中找到)');
console.log('资源 4xx 与页面错误:', bad.size ? [...bad].slice(0, 8).join('\n  ') : '无');
await browser.close();
child.kill();
