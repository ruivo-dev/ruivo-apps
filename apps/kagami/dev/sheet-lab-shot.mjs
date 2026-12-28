// Screenshot dev/sheet-lab.html -> qa-shots/sourced-cast-showcase.png
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = (() => { for (const c of [process.env.PLAYWRIGHT_CORE, 'playwright-core', path.join(process.env.HOME || '', 'Projects/lumen-harness/node_modules/playwright-core')].filter(Boolean)) { try { return require(c); } catch { /* next */ } } throw new Error('playwright-core not found'); })();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const APP = path.join(ROOT, 'apps', 'kagami');
const OUT = path.join(ROOT, 'qa-shots', 'sourced-cast-showcase.png');
const PORT = 8938;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = path.join(APP, url === '/' ? 'index.html' : url);
  if (!file.startsWith(APP) || !fs.existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const CHROME = process.env.CHROME_PATH || path.join(process.env.HOME || '', 'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell');
const browser = await chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 2560, height: 1340 } });
await page.goto(`http://127.0.0.1:${PORT}/dev/sheet-lab.html`, { waitUntil: 'load' });
await page.waitForFunction(() => document.title === 'ready', null, { timeout: 15000 });
await page.waitForTimeout(200);
const el = await page.locator('#wrap');
await el.screenshot({ path: OUT });
await browser.close();
server.close();
console.log('wrote', OUT);
