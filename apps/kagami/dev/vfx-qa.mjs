// VFX lab QA harness: headless Chromium screenshots + particle benchmark.
// usage:
//   node apps/kagami/dev/vfx-qa.mjs shot <out.png> <scene> [t] [only] [bg]
//   node apps/kagami/dev/vfx-qa.mjs sheet <outDir>            (debug contact shots)
//   node apps/kagami/dev/vfx-qa.mjs demo                       (final qa-shots/vfx-*.png)
//   node apps/kagami/dev/vfx-qa.mjs bench [seconds] [quality] [sync]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('/Users/ruivo/Projects/lumen-harness/node_modules/playwright-core');
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(APP_ROOT, '..', '..');
const CHROME = '/Users/ruivo/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm' };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent(req.url.split('?')[0]);
      const fp = path.join(APP_ROOT, u);
      if (!fp.startsWith(APP_ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(fp).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, port: srv.address().port }));
  });
}

async function openLab(browser, port, params) {
  const page = await browser.newPage({ viewport: { width: 1300, height: 800 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type().toUpperCase() + ' ' + m.text()); });
  await page.goto(`http://127.0.0.1:${port}/dev/vfx-lab.html?${new URLSearchParams(params).toString()}`, { waitUntil: 'load' });
  await page.waitForFunction('window.__lab && window.__lab.vfx');
  return { page, errors };
}

async function shot(page, out, scene, t, only, bg) {
  await page.evaluate(([scene, t, only, bg]) => {
    window.__lab.pause();
    window.__lab.setBg(bg || 'dark');
    window.__lab.setScene(scene, only, bg || 'dark');
    window.__lab.seek(t);
  }, [scene, t, only, bg]);
  await page.waitForTimeout(30);
  const el = await page.$('#stage');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await el.screenshot({ path: out });
  const info = await page.evaluate(() => ({ stats: window.__vfx.stats(), label: document.getElementById('label').textContent, errors: [] }));
  return info;
}

async function main() {
  const [cmd = 'demo', ...args] = process.argv.slice(2);
  const { srv, port } = await serve();
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--disable-gpu-vsync', '--enable-unsafe-swiftshader'] });
  const { page, errors } = await openLab(browser, port, { scene: 'fx', still: '1', auto: '0' });
  let exitCode = 0;
  try {
    if (cmd === 'shot') {
      const [out, scene = 'fx', t = '0.4', only = '', bg = 'dark'] = args;
      const info = await shot(page, path.resolve(out), scene, +t, only === '' || only === 'null' ? null : (only === 'all' ? -1 : +only), bg);
      console.log(JSON.stringify({ out, ...info }));
    } else if (cmd === 'sheet' || cmd === 'demo') {
      const dir = cmd === 'sheet' ? path.resolve(args[0] || '/private/var/folders/q7/p_y9npxn7xb6zbsw9r8zk11m0000gn/T/opencode/vfx-shots') : path.join(REPO_ROOT, 'qa-shots');
      const list = [];
      if (cmd === 'demo') {
        list.push(['vfx-hero.png', 'hero', 0.56, null, 'dark']);
        list.push(['vfx-telegraphs.png', 'tgall', 1.3, null, 'dark']);
        list.push(['vfx-zones.png', 'zones', 2.4, null, 'dark']);
        list.push(['vfx-projectiles.png', 'projall', 0.9, null, 'dark']);
      } else {
        // FX kinds at their peak
        for (let k = 1; k <= 26; k++) {
          const peaks = { 1: 0.11, 2: 0.14, 3: 0.18, 4: 0.2, 5: 0.2, 6: 0.18, 7: 0.3, 8: 0.3, 9: 0.14, 10: 0.3, 11: 0.35, 12: 0.16, 13: 0.28, 14: 0.2, 15: 0.2, 16: 0.28, 17: 0.34, 18: 0.45, 19: 0.2, 20: 0.26, 21: 0.3, 22: 0.26, 23: 0.3, 24: 0.62, 25: 0.34, 26: 0.2 };
          list.push([`fx-${String(k).padStart(2, '0')}.png`, 'fx', peaks[k], k, 'dark']);
        }
        for (let i = 0; i < 25; i++) list.push([`tg-${String(i).padStart(2, '0')}.png`, 'telegraphs', 0.95, i, 'dark']);
        for (let i = 0; i < 25; i++) list.push([`tgl-${String(i).padStart(2, '0')}.png`, 'telegraphs', 1.25, i, 'dark']);
        list.push(['tgall.png', 'tgall', 1.3, null, 'dark']);
        for (let z = 0; z < 8; z++) list.push([`zone-${z}.png`, 'zones', 2.2, z, 'dark']);
        list.push(['zones.png', 'zones', 2.4, null, 'dark']);
        for (let k = 0; k < 14; k++) list.push([`proj-${String(k).padStart(2, '0')}.png`, 'projectiles', 0.55 + k * 1.7, k, 'dark']);
        list.push(['projall.png', 'projall', 0.9, null, 'dark']);
        for (let b = 0; b < 19; b++) list.push([`burst-${String(b).padStart(2, '0')}.png`, 'bursts', 0.12, b, 'dark']);
        for (let b = 0; b < 19; b++) list.push([`burstb-${String(b).padStart(2, '0')}.png`, 'bursts', 0.3, b, 'dark']);
        list.push(['amb0.png', 'ambient', 2.5, null, 'dark']);
        list.push(['amb1.png', 'ambient', 6.5, null, 'dark']);
        list.push(['amb2.png', 'ambient', 11.0, null, 'dark']);
        list.push(['light-tg.png', 'tgall', 1.3, null, 'light']);
        list.push(['light-fx.png', 'fx', 0.42 + 6 * 1.55, 7, 'light']);
        list.push(['light-burst.png', 'bursts', 0.12, 4, 'light']);
        list.push(['mid-hero.png', 'hero', 0.56, null, 'mid']);
        for (let t = 0; t < 4; t++) list.push([`hero-${t}.png`, 'hero', [0.2, 0.56, 0.9, 1.4][t], null, 'dark']);
      }
      const filt = args[1] && args[1] !== '--verbose' ? args[1] : null;
      // group by scene+bg to avoid reloading, but seek() is cheap: just loop
      for (const [name, scene, t, only, bg] of list) {
        if (filt && !name.startsWith(filt)) continue;
        const info = await shot(page, path.join(dir, name), scene, t, only, bg);
        if (args.includes('--verbose')) console.log(name, info.label, JSON.stringify(info.stats));
      }
      console.log(`wrote ${list.length} shots to ${dir}`);
    } else if (cmd === 'bench') {
      const secs = +(args[0] || 10), q = +(args[1] || 2), sync = args[2] === 'sync';
      await page.evaluate(([q]) => { window.__lab.vfx.setQuality(q); }, [q]);
      if (sync) {
        const res = await page.evaluate(([s, q]) => window.__benchSync(s, q), [secs, q]);
        console.log('sync', JSON.stringify(res));
      } else {
        const res = await page.evaluate(([s, q]) => window.__bench(s, q), [secs, q]);
        console.log('raf', JSON.stringify(res));
      }
    } else if (cmd === 'tour') {
      // capture frames across the tour for a quick visual sweep
      const dir = path.resolve(args[0] || '/private/var/folders/q7/p_y9npxn7xb6zbsw9r8zk11m0000gn/T/opencode/vfx-shots');
      for (const t of [2.5, 8.0, 14.0, 30.0, 55.0, 62.0, 80.0]) {
        const info = await shot(page, path.join(dir, `tour-${t}.png`), 'tour', t, null, 'dark');
        console.log(t, info.label);
      }
    }
  } catch (e) {
    console.error('QA ERROR', e);
    exitCode = 1;
  }
  if (errors.length) { console.log('CONSOLE ISSUES:\n' + errors.slice(0, 30).join('\n')); exitCode = 1; }
  await browser.close(); srv.close();
  process.exit(exitCode);
}
main();
