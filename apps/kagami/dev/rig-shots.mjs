// Batch screenshot helper: node apps/kagami/dev/rig-shots.mjs "name.png=query" "name2.png=query&..." [vw] [vh]
import { chromium } from '/Users/ruivo/Projects/lumen-harness/node_modules/playwright-core/index.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const args = process.argv.slice(2);
let vw = 1320, vh = 820;
const pairs = [];
let vwSet = false;
for (const a of args) {
  const i = a.indexOf('=');
  if (i < 0) { const n = Number(a); if (!isNaN(n)) { if (!vwSet) { vw = n; vwSet = true; } else vh = n; continue; } }
  pairs.push([a.slice(0, i), a.slice(i + 1)]);
}
const browser = await chromium.launch({
  executablePath: '/Users/ruivo/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell',
});
for (const [name, query] of pairs) {
  // optional viewport override: name@1200x800
  let vw2 = vw, vh2 = vh, nm = name;
  const m = name.match(/^(.*)@(\d+)x(\d+)$/); if (m) { nm = m[1]; vw2 = +m[2]; vh2 = +m[3]; }
  const page = await browser.newPage({ viewport: { width: vw2, height: vh2 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', msg => { if (msg.type() === 'error' || msg.type() === 'warning') errors.push(msg.type() + ': ' + msg.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message + '\n' + (e.stack || '')));
  await page.goto(`http://127.0.0.1:8791/apps/kagami/dev/rig-lab.html?${query}`, { waitUntil: 'load' });
  await page.waitForTimeout(220);
  await page.screenshot({ path: path.join(repo, 'qa-shots', nm), fullPage: process.env.FULL === '1' });
  console.log(nm, errors.length ? 'CONSOLE: ' + errors.join(' | ') : 'ok');
  await page.close();
}
await browser.close();
