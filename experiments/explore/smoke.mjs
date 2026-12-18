// Headless boot + interaction smoke for the LD-049 exploration preview.
//   NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules node experiments/explore/smoke.mjs [--shots]
// Requires playwright-core and a Chromium headless shell (SwiftShader is fine).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const require = (await import("node:module")).createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright-core"));
} catch (err) {
  console.error("playwright-core not resolvable; set NODE_PATH to a node_modules containing it");
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const shotsDir = path.join(root, "docs/art/openworld");
const takeShots = process.argv.includes("--shots");
if (takeShots) fs.mkdirSync(shotsDir, { recursive: true });

const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png" };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  let file = path.join(root, decodeURIComponent(url.pathname));
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); res.end("not found"); return; }
  res.writeHead(200, { "content-type": mime[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}/experiments/explore/`;

function findChrome() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const cache = path.join(process.env.HOME || "", ".cache/ms-playwright");
  if (!fs.existsSync(cache)) return undefined;
  for (const dir of fs.readdirSync(cache)) {
    if (!dir.startsWith("chromium_headless_shell")) continue;
    for (const arch of ["chrome-headless-shell-linux-arm64", "chrome-headless-shell-linux64"]) {
      const candidate = path.join(cache, dir, arch, "chrome-headless-shell");
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

const browser = await chromium.launch({
  executablePath: findChrome(),
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"],
});

const allLogs = [];
async function openPage(viewport = { width: 1280, height: 800 }, query = "?quality=low&autostart=1") {
  const page = await browser.newPage({ viewport });
  page.on("pageerror", (e) => allLogs.push(`PAGEERROR: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") allLogs.push(`${m.type().toUpperCase()}: ${m.text()}`); });
  page.on("requestfailed", (r) => allLogs.push(`REQFAIL: ${r.url()} ${r.failure()?.errorText || ""}`));
  await page.goto(base + query, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !!window.__explore, null, { timeout: 30000 });
  // Wait for the terrain stream to settle and the first frame to run.
  await page.waitForFunction(() => {
    const s = window.__explore.getState();
    return s.started && s.ship && s.tiles > 0 && s.queued === 0 && s.stats.position;
  }, null, { timeout: 60000 });
  await page.waitForTimeout(450);
  return page;
}

async function shot(page, name) {
  if (!takeShots) return;
  await page.screenshot({ path: path.join(shotsDir, name) });
}

try {
  // ---------- 1. Fresh run: onboarding, no forced motion ----------
  const page = await openPage();
  let st = await page.evaluate(() => window.__explore.getState());
  assert.equal(st.started, true, "autostart begins the flight");
  assert.equal(st.onboarding.active, true, "first run shows the gentle onboarding goal");
  assert.equal(st.onboarding.stage, "collect");
  assert.equal(st.stats.route, null, "no route is charted by default");
  assert.equal(st.stats.bloom.enabled, false, "Bloom Run is off by default");
  assert.equal(st.profile, "low");
  assert.ok(st.stats.completion.total >= 25, `atlas has ${st.stats.completion.total} entries`);
  assert.ok(st.stats.completion.found >= 1, "starting region discovered on arrival");
  const startPos = st.ship;
  await shot(page, "explore-onboarding.png");
  // Zero input for 1.2 s: the ship must not move forward (no forced motion).
  await page.waitForTimeout(1200);
  st = await page.evaluate(() => window.__explore.getState());
  assert.ok(Math.abs(st.ship.x - startPos.x) < 0.05, "no forced x motion");
  assert.ok(Math.abs(st.ship.y - startPos.y) < 0.05, "no forced y motion");
  assert.ok(Math.abs(st.ship.z - startPos.z) < 0.05, "no forced z motion");
  assert.ok(st.ship.speed < 0.05, "ship rests when no keys are held");
  assert.ok(st.onboarding.active && st.onboarding.stage === "collect", "onboarding waits for the player's own action");

  // ---------- 2. First discovery: renames, pays, onboarding win ----------
  const first = await page.evaluate(() => window.__explore.positions.firstShrine);
  const before = await page.evaluate(() => window.__explore.getState().stats);
  await page.evaluate(({ id }) => window.__explore.visitEntry(id), { id: "shrine-lantern" });
  st = await page.evaluate(() => window.__explore.getState());
  assert.ok(st.stats.currencies.light > before.currencies.light, "discovery pays light");
  assert.ok(st.stats.currencies.xp > before.currencies.xp, "discovery pays xp");
  const lantern = st.entries.find((e) => e.id === "shrine-lantern");
  assert.equal(lantern.discovered, true);
  assert.equal(lantern.displayName, lantern.name);
  assert.notEqual(lantern.name, lantern.placeholder, "atlas entry renamed on discovery");
  assert.equal(st.onboarding.stage, "win", "first discovery lands the onboarding win");
  assert.ok(first && first.name === lantern.name);
  const toastText = await page.locator("#toast-title").textContent();
  assert.ok(toastText.includes(lantern.name), `toast names discovery: ${toastText}`);
  await page.waitForTimeout(300);

  // ---------- 3. Vista moment (no camera/forward forcing) ----------
  const vistaPosBefore = await page.evaluate(() => {
    window.__explore.holdMoment(true);
    const before = window.__explore.getState().ship;
    const ok = window.__explore.setView("vista");
    return { ok, before };
  });
  await page.waitForTimeout(500);
  st = await page.evaluate(() => window.__explore.getState());
  assert.equal(vistaPosBefore.ok, true, "vista view set");
  assert.equal(st.momentVisible, true, "vista moment overlay shown");
  const vistaEntry = st.entries.find((e) => e.type === "vista" && e.discovered);
  assert.ok(vistaEntry, "vista discovered and named");
  assert.equal(st.stats.route, null, "vista moment never charts a route");
  await shot(page, "explore-vista.png");
  await page.evaluate(() => window.__explore.holdMoment(false));

  // ---------- 4. Vertical secrets: summit shrine + sky-harbour dock ----------
  await page.evaluate(() => { window.__explore.hideMoment(); window.__explore.holdMoment(true); window.__explore.setView("summit"); });
  await page.waitForTimeout(500);
  st = await page.evaluate(() => window.__explore.getState());
  const summitEntry = st.entries.find((e) => e.id === "shrine-summit");
  assert.equal(summitEntry.discovered, true, "summit shrine discovered by climbing");
  assert.equal(st.momentVisible, true, "summit moment shown");
  await shot(page, "explore-summit.png");
  await page.evaluate(() => window.__explore.holdMoment(false));
  await page.evaluate(() => { window.__explore.hideMoment(); window.__explore.setView("dock"); });
  await page.waitForTimeout(500);
  st = await page.evaluate(() => window.__explore.getState());
  const dockEntry = st.entries.find((e) => e.id === "sky-harbour-dock");
  assert.equal(dockEntry.discovered, true, "sky-harbour dock discovered at altitude");
  await page.evaluate(() => window.__explore.hideMoment());
  await page.waitForTimeout(250);
  await shot(page, "explore-dock.png");

  // ---------- 5. Optional route + waypoint + atlas ----------
  await page.evaluate(() => window.__explore.visitEntry("shrine-riverside"));
  await page.waitForTimeout(150);
  // visitEntry teleports the ship to the shrine; move away again so charting a
  // route TO it does not complete instantly on the next update tick.
  await page.evaluate(() => {
    const p = window.__explore.getState().stats.position;
    window.__explore.teleport(p.x + 300, p.y + 40, p.z + 300);
  });
  await page.waitForTimeout(150);
  const chart = await page.evaluate(() => window.__explore.setRoute("shrine-lantern", "shrine-riverside"));
  assert.equal(chart.ok, true, "player-chosen route charts between discovered shrines");
  await page.evaluate(() => {
    const s = window.__explore.getState();
    window.__explore.teleport(s.stats.position.x, s.stats.position.y + 22, s.stats.position.z);
    window.__explore.addAnnotation("Sunset rock");
    window.__explore.openAtlas(true);
  });
  await page.waitForTimeout(600);
  st = await page.evaluate(() => window.__explore.getState());
  assert.ok(st.stats.route && st.stats.route.to === "shrine-riverside", "route is active");
  assert.equal(st.stats.annotations, 1, "waypoint stored");
  assert.equal(st.atlasOpen, true);
  assert.equal(st.routeHudVisible, true);
  await page.evaluate(() => window.__explore.drawMaps());
  await page.waitForTimeout(350);
  await shot(page, "explore-atlas.png");
  // Route completion: arrive at the destination and check payout + cleared route.
  const beforeDelivery = await page.evaluate(() => window.__explore.getState().stats.currencies);
  await page.evaluate(() => {
    window.__explore.openAtlas(false);
    window.__explore.visitEntry("shrine-riverside");
  });
  await page.waitForTimeout(200);
  st = await page.evaluate(() => window.__explore.getState());
  assert.equal(st.stats.route, null, "route completes on arrival");
  assert.ok(st.stats.currencies.light > beforeDelivery.light, "delivery pays out");

  // ---------- 6. Photo postcard ----------
  await page.evaluate(() => {
    window.__explore.hideMoment();
    window.__explore.setView("spawn");
    window.__explore.teleport(
      window.__explore.positions.spawn.x,
      window.__explore.positions.spawn.y + 8,
      window.__explore.positions.spawn.z
    );
  });
  await page.waitForTimeout(350);
  const pc = await page.evaluate(() => window.__explore.capturePostcard("Golden hour over the valley"));
  await page.waitForTimeout(400);
  st = await page.evaluate(() => window.__explore.getState());
  assert.ok(pc && pc.id, "postcard captured");
  assert.equal(st.stats.postcards, 1, "postcard stored");
  const imgSrc = await page.locator("#postcard-img").getAttribute("src");
  assert.ok(imgSrc && imgSrc.startsWith("data:image/jpeg"), "postcard holds a real snapshot");
  assert.ok(imgSrc.length > 2000, "postcard image has pixels");
  await shot(page, "explore-postcard.png");
  await page.evaluate(() => window.__explore.closeOverlays());
  await page.waitForTimeout(200);

  // ---------- 7. Optional Bloom Run mode (toggle only; never forced) ----------
  await page.evaluate(() => { window.__explore.setBloomRun(true); window.__explore.openAtlas(true); });
  await page.waitForTimeout(400);
  const bloomHudHidden = await page.locator("#bloom-hud").getAttribute("hidden");
  assert.equal(bloomHudHidden, null, "Bloom Run HUD appears only when enabled");
  st = await page.evaluate(() => window.__explore.getState());
  assert.equal(st.stats.bloom.enabled, true);
  await page.evaluate(() => window.__explore.drawMaps());
  await shot(page, "explore-bloom.png");
  await page.evaluate(() => { window.__explore.openAtlas(false); window.__explore.setBloomRun(false); });
  const bloomOff = await page.evaluate(() => window.__explore.getState().stats.bloom.enabled);
  assert.equal(bloomOff, false, "Bloom Run can be switched back off");

  // ---------- 8. Mobile layout sanity ----------
  const mobile = await openPage({ width: 390, height: 844 });
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  assert.equal(overflow, false, "no horizontal overflow at 390x844");
  const mobileState = await mobile.evaluate(() => window.__explore.getState());
  assert.equal(mobileState.started, true);
  await mobile.close();

  // ---------- 9. Zero console/page errors ----------
  const errors = allLogs.filter((l) => !l.startsWith("WARNING:"));
  const warnings = allLogs.filter((l) => l.startsWith("WARNING:"));
  assert.equal(errors.length, 0, "zero console/page errors:\n" + errors.join("\n"));
  if (warnings.length) console.log("warnings:\n" + warnings.slice(0, 8).join("\n"));
  console.log("explore preview smoke passed");
  console.log(`  entries ${st.stats.completion.found}/${st.stats.completion.total} discovered in smoke run, postcards ${st.stats.postcards}`);
  console.log(`  atlas ${st.stats.completion.percent}% · tiles ${st.tiles}`);
  if (takeShots) console.log(`  screenshots -> ${path.relative(root, shotsDir)}/explore-*.png`);
  await page.close();
} finally {
  await browser.close();
  server.close();
}
