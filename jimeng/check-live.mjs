// 校验已发布的对比页：手机视口滚完全部懒加载图，统计加载失败与 4xx。
// 用法: node jimeng/check-live.mjs [url]
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('D:/workspace/deepseekgame/old/node_modules/playwright-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const URL = process.argv[2] || 'https://xuanluxing-remake-pilot-kyoect4aryi.qoder.zone/';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1223/chrome-win64/chrome.exe',
  args: ['--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const bad = new Set();
page.on('response', (r) => { if (r.status() >= 400) bad.add(r.status() + ' ' + r.url()); });
await page.goto(URL, { waitUntil: 'networkidle', timeout: 90000 });
// 懒加载在手机上是对的，校验时强制全部加载，等每张图真的到位再统计
await page.evaluate(() => { document.querySelectorAll('img[loading="lazy"]').forEach((i) => (i.loading = 'eager')); });
await page.waitForFunction(() => [...document.querySelectorAll('img')].every((i) => i.complete), null, { timeout: 180000 });
await page.waitForTimeout(1500);
const imgs = await page.evaluate(() => [...document.querySelectorAll('img')].map((i) => ({ ok: i.naturalWidth > 0, src: i.getAttribute('src') })));
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(900);
await page.screenshot({ path: path.join(ROOT, 'jimeng', 'work', 'live-mobile-top.png') });
await page.evaluate(() => window.scrollTo(0, 1400));
await page.waitForTimeout(900);
await page.screenshot({ path: path.join(ROOT, 'jimeng', 'work', 'live-mobile-mid.png') });
console.log(`图片 ${imgs.length} 张，未加载 ${imgs.filter((i) => !i.ok).length}`);
console.log('4xx:', bad.size ? [...bad].slice(0, 4).join(' | ') : '无');
await browser.close();
