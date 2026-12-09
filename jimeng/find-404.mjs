// 找出运行时 404 的资源。用法: node jimeng/find-404.mjs [端口]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('D:/workspace/deepseekgame/old/node_modules/playwright-core');
const PORT = process.argv[2] || '5187';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe',
  args: ['--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const bad = new Set();
page.on('response', (r) => { if (r.status() >= 400) bad.add(r.status() + ' ' + r.url()); });
page.on('requestfailed', (r) => bad.add('failed ' + r.url()));

await page.goto(`http://127.0.0.1:${PORT}/?harness=1`, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__dsgHarness && window.__dsgHarness.ready().ok, null, { timeout: 30000 });
await page.evaluate(() => window.__dsgHarness.startNormalRun());
await page.waitForTimeout(1200);
await page.evaluate(() => window.__dsgHarness.enterFirstCombat());
await page.waitForTimeout(2500);
console.log(bad.size ? [...bad].join('\n') : '没有 404');
await browser.close();
