// Playwright screenshot helper for the rig lab.
// usage: node apps/kagami/dev/rig-shot.mjs <name> "<query>" [width] [height]
//   e.g. node apps/kagami/dev/rig-shot.mjs hina "shot=hina" 1280 720
import { chromium } from '/Users/ruivo/Projects/lumen-harness/node_modules/playwright-core/index.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const [name, query = '', w = '1280', h = '720'] = process.argv.slice(2);
const url = `http://127.0.0.1:8791/apps/kagami/dev/rig-lab.html?${query}`;
const browser = await chromium.launch({
  executablePath: '/Users/ruivo/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell',
});
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', m => { if (m.text().startsWith('BENCH')) console.log(m.text()); if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(250);
const full = process.env.FULL === '1';
await page.screenshot({ path: path.join(repo, 'qa-shots', name), fullPage: full });
if (errors.length) console.log('CONSOLE:\n' + errors.join('\n')); else console.log('no console errors');
await browser.close();
