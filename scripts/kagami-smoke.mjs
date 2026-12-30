// Quick KAGAMI 9.0 smoke: serve apps/kagami, boot ?step, print state + errors,
// save title screenshot. Usage: node scripts/kagami-smoke.mjs [--shot name]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  const c = [process.env.PLAYWRIGHT_CORE, 'playwright-core', path.join(process.env.HOME || '', 'Projects/lumen-harness/node_modules/playwright-core')].filter(Boolean);
  for (const x of c) { try { return require(x); } catch { /* next */ } }
  throw new Error('playwright-core not found');
}
const { chromium } = loadPlaywright();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'apps', 'kagami');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.wasm': 'application/wasm', '.json': 'application/json', '.m4a': 'audio/mp4', '.wav': 'audio/wav' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = path.join(APP, url === '/' ? 'index.html' : url);
  if (!file.startsWith(APP)) { res.writeHead(403); res.end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
const PORT = 8931;
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
function findChrome() {
  const home = process.env.HOME || '';
  const cands = [process.env.CHROME_PATH, path.join(home, 'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell')].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return c;
  return undefined;
}
const browser = await chromium.launch({ executablePath: findChrome(), headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => logs.push('pageerror: ' + ((e && e.message) || e)));
const query = process.argv.includes('--noart') ? '?step&noart' : '?step';
await page.goto(`http://127.0.0.1:${PORT}/index.html${query}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__KAGAMI_READY || window.__KAGAMI_FAILED, null, { timeout: 20000 }).catch(() => {});
const state = await page.evaluate(() => ({
  ready: Boolean(window.__KAGAMI_READY), failed: Boolean(window.__KAGAMI_FAILED),
  scene: window.__game ? window.__game.scene : null, art: window.__ART_APPLIED, core: window.__CORE_VERSION, bytes: window.__CORE_BYTES,
  boot: document.getElementById('boot-detail') && document.getElementById('boot-detail').textContent,
  summary: window.__snap ? window.__snap() : null,
}));
console.log(JSON.stringify(state, null, 2));
if (logs.length) console.log('LOGS:\n' + logs.slice(0, 20).join('\n'));
fs.mkdirSync(path.join(ROOT, 'qa-shots'), { recursive: true });
const shot = path.join(ROOT, 'qa-shots', 'smoke-title.png');
await page.locator('#view').screenshot({ path: shot });
console.log('shot:', shot);
await browser.close(); server.close();
