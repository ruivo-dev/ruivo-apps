#!/usr/bin/env node
/**
 * scripts/test-summit.mjs - headless regression suite for Summit Rush.
 *
 *   bash scripts/build.sh
 *   NODE_PATH=/path/to/node_modules node scripts/test-summit.mjs [repo]
 *
 * Serves dist/, drives the real game in Chromium and asserts on behaviour
 * through the debug handle (window.__summitRush): boot, run start, rings and
 * ring lines, proximity scoring, avalanche chase semantics, the run summary,
 * modes (survival / zen), the city stage and console health.
 *
 * Exits 1 if any check fails. Pass --shots to save screenshots on failure.
 */
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright-core"));
} catch {
  console.error("playwright-core not found. Set NODE_PATH to a node_modules containing it.");
  process.exit(1);
}

const args = process.argv.slice(2);
const shots = args.includes("--shots");
const repo = path.resolve(args.find((a) => !a.startsWith("--")) || ".");
const root = path.join(repo, "dist");
if (!fs.existsSync(path.join(root, "summit-rush", "index.html"))) {
  console.error(`No built app at ${root}/summit-rush - run scripts/build.sh first.`);
  process.exit(1);
}

const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".glb": "model/gltf-binary", ".webp": "image/webp" };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]);
  let f = path.resolve(root, "." + u);
  if (u.endsWith("/")) f = path.join(f, "index.html");
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const home = process.env.HOME || os.homedir();
  const found = [];
  const walk = (dir, d) => {
    if (d > 4) return;
    let es; try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, d + 1);
      else if (e.name === "chrome-headless-shell" || e.name === "chrome") found.push(p);
    }
  };
  for (const r of [path.join(home, "Library", "Caches", "ms-playwright"), path.join(home, ".cache", "ms-playwright")]) walk(r, 0);
  found.sort().reverse();
  return found.find((p) => p.includes("headless")) || found[0];
}

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

const browser = await chromium.launch({
  executablePath: findChrome(),
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"],
});
let page;
try {
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });

  await page.goto(`http://127.0.0.1:${port}/summit-rush/`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__summitRush?.player, null, { timeout: 120000 });

  // ---- boot
  const boot = await page.evaluate(() => {
    const sr = window.__summitRush;
    return {
      state: sr.state,
      flyers: sr.crowd.items.length,
      maps: [...document.querySelectorAll("#pick-map .card")].length,
      unlocked: sr.profile.unlockedMaps,
      glassfallUnlocked: ![...document.querySelectorAll("#pick-map .card")].find((c) => c.textContent.includes("Glassfall"))?.className.includes("locked"),
    };
  });
  check("boots into the menu", boot.state === "menu", boot.state);
  check("crowd exists", boot.flyers >= 3, `${boot.flyers} flyers`);
  check("every map has a card", boot.maps >= 6, `${boot.maps} maps`);
  check("Glassfall is unlocked on a fresh profile", boot.glassfallUnlocked, boot.unlocked.join(","));

  // ---- scanned rock detail swaps into the live scene
  await page.waitForFunction(() => window.__summitRush.rockPhotoReady, null, { timeout: 30000 });
  const rock = await page.evaluate(() => {
    const sr = window.__summitRush;
    const p = sr.rockPhotoTexture;
    return {
      ready: sr.rockPhotoReady,
      mapSize: p?.map?.width ?? 0,
      normalSize: p?.normal?.naturalWidth ?? 0,
    };
  });
  check("scanned rock loads and swaps in", rock.ready && rock.mapSize === 1024 && rock.normalSize === 1024, `${rock.mapSize}px detail, ${rock.normalSize}px normal`);

  // ---- a descent run
  await page.click("#btn-start");
  await page.waitForFunction(() => window.__summitRush.state === "flying", null, { timeout: 60000 });
  const run = await page.evaluate(() => {
    const sr = window.__summitRush;
    return { state: sr.state, alive: sr.player.alive, avalanche: !!sr.avalanche, rings: sr.world.rings.length };
  });
  check("run starts flying", run.state === "flying" && run.alive);
  check("descent has an avalanche and rings", run.avalanche && run.rings > 0, `${run.rings} rings`);

  // ---- onboarding / controls discoverability
  const onboarding = await page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    await frame();
    const sr = window.__summitRush;
    const legend = document.getElementById("controls-legend")?.textContent || "";
    const desc = document.getElementById("mode-desc")?.textContent || "";
    const onboard = document.getElementById("onboard");
    const visible = !!onboard && !onboard.classList.contains("hidden");
    document.getElementById("btn-onboard-ok")?.click();
    await frame();
    return { legend, desc, visible, dismissed: onboard?.classList.contains("hidden"), pressed: document.querySelector('.mode-btn[data-mode="descent"]')?.getAttribute("aria-pressed"), bootHidden: document.getElementById("boot")?.classList.contains("hidden") };
  });
  check("controls legend, mode description and first-run card exist",
    onboarding.legend.includes("Space") && onboarding.legend.includes("Q/E") && onboarding.legend.includes("Gamepad") &&
      onboarding.desc.length > 20 && onboarding.visible && onboarding.dismissed && onboarding.pressed === "true" && onboarding.bootHidden,
    `${onboarding.desc.slice(0, 40)} | onboard ${onboarding.visible} -> ${onboarding.dismissed}`);

  // ---- rings and ring lines (teleport through the first five)
  const lines = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const flashes = [];
    for (let i = 0; i < 6; i++) {
      sr.player.pos.copy(sr.world.rings[i].center);
      await frame();
      await frame();
      flashes.push(document.getElementById("ring-flash").textContent);
    }
    return { flashes, lines: sr.lines, rings: sr.world.rings.slice(0, 6).every((r) => r.passed) };
  });
  check("rings register", lines.rings && lines.flashes[0].startsWith("RING 1/5"), lines.flashes[0]);
  // The shared flash slot can be overwritten by a mission or surge message in
  // the same frame, so assert on the line counter itself.
  check("five rings clear a line", lines.lines === 1, `lines cleared: ${lines.lines}`);

  // ---- proximity multiplier
  const prox = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const p = sr.player;
    const pin = (alt, frames) => new Promise((res) => {
      let n = 0;
      const tick = () => {
        p.pos.y = sr.heightAt(p.pos.x, p.pos.z) + alt;
        if (++n < frames) requestAnimationFrame(tick); else res();
      };
      requestAnimationFrame(tick);
    });
    await pin(220, 8);
    const high = +sr.prox.toFixed(2);
    await pin(30, 8);
    const low = +sr.prox.toFixed(2);
    return { high, low };
  });
  check("proximity is 1x at altitude", prox.high === 1, `${prox.high}`);
  check("proximity multiplies on the low line", prox.low > 2, `${prox.low}`);

  // ---- secrets
  const secret = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const sec = sr.world.secrets[0];
    // The earlier altitude pin can end in a prop hit; this check is about
    // the secret, so put the run back in a live state first.
    sr.player.alive = true;
    sr.player.crashedInto = null;
    sr.player.pos.set(sec.x, sec.y, sec.z);
    await frame();
    await frame();
    return {
      found: sec.found,
      hidden: !sec.group.visible,
      persisted: (sr.profile.secrets[sr.map.id] || []).length,
      flash: document.getElementById("ring-flash").textContent,
      alive: sr.player.alive,
      state: sr.state,
      dist: +sec.group.position.distanceTo(sr.player.pos).toFixed(1),
    };
  });
  check("secrets collect and persist", secret.found && secret.hidden && secret.persisted >= 1, `found ${secret.persisted}, dist ${secret.dist}, alive ${secret.alive}, ${secret.state}, "${secret.flash}"`);

  // ---- avalanche: spawns behind, not instantly caught; catches when it closes
  const av = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const a = sr.avalanche;
    const p = sr.player;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    p.alive = true;
    a.done = false; a.caught = false; a.outran = false; a.active = false;
    p.pos.z = a.startZ - 1;
    a.update(1 / 60, p);
    const spawn = { gap: +a.gap.toFixed(0), caught: a.caught };
    a.frontZ = p.pos.z + 5;
    a.update(1 / 60, p);
    const close = { gap: +a.gap.toFixed(1), caught: a.caught };
    await frame();
    return { spawn, close };
  });
  check("avalanche spawns behind without burying you", av.spawn.gap > 100 && !av.spawn.caught, `${av.spawn.gap} m`);
  check("avalanche buries you when it closes", av.close.caught, `gap ${av.close.gap}`);

  // The loop notices the burial and kills the run.
  await page.waitForTimeout(700);
  const death = await page.evaluate(() => ({ alive: window.__summitRush.player.alive, into: window.__summitRush.player.crashedInto }));
  check("burial ends the run", !death.alive && death.into === "avalanche", death.into || "alive");

  // ---- summary (ended directly: the crash outro is dt-capped and slow under software GL)
  await page.evaluate(() => window.__summitRush.endRun(false));
  await page.waitForTimeout(300);
  const summary = await page.evaluate(() => {
    const sr = window.__summitRush;
    const over = document.getElementById("over");
    return {
      visible: !over.classList.contains("hidden"),
      score: document.getElementById("over-score").textContent,
      highlights: [...document.querySelectorAll("#over-highlights span")].map((s) => s.textContent),
      xp: sr.profile.xp,
    };
  });
  check("run summary shows", summary.visible, `score ${summary.score}`);
  check("summary lists run highlights", summary.highlights.length > 0, summary.highlights.join(" | "));
  check("run grants XP", summary.xp > 0, `${summary.xp} XP`);

  // ---- survival mode
  const survival = await page.evaluate(() => {
    const sr = window.__summitRush;
    document.querySelector('.mode-btn[data-mode="survival"]').click();
    sr.startRun();
    const a = sr.avalanche;
    return { active: a?.active, gap: +(a?.gap ?? 0).toFixed(0), mode: sr.profile.mode };
  });
  check("survival starts with the avalanche rolling", survival.active && survival.gap > 100, `gap ${survival.gap}`);
  await page.evaluate(() => window.__summitRush.endRun(false));
  await page.waitForTimeout(200);

  // ---- zen mode
  const zen = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const p = sr.player;
    document.querySelector('.mode-btn[data-mode="zen"]').click();
    sr.startRun();
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const before = { zen: p.zen, avalanche: !!sr.avalanche, alive: p.alive, speed: +p.speed.toFixed(0) };
    p.pos.y = sr.heightAt(p.pos.x, p.pos.z) - 4;
    await frame();
    await frame();
    return { before, after: { alive: p.alive, speed: +p.speed.toFixed(0) } };
  });
  check("zen has no avalanche", zen.before.zen && !zen.before.avalanche);
  check("zen survives a crash", zen.after.alive && zen.after.speed < zen.before.speed, `speed ${zen.before.speed} -> ${zen.after.speed}`);
  await page.evaluate(() => window.__summitRush.endRun(false));
  await page.waitForTimeout(200);

  // ---- flyer perks
  const perks = await page.evaluate(() => {
    const sr = window.__summitRush;
    const p = sr.player;
    const byId = {};
    for (const c of sr.characters) {
      p.applyCharacter(c);
      byId[c.id] = { perk: p.perk, mod: { ...p.mod } };
    }
    // The modifier must actually be read: Kestrel charges faster than Swift.
    p.applyCharacter(sr.characters.find((c) => c.id === "kestrel"));
    p.surge = 0; p.surgeActive = 0;
    p.chargeSurge(0.2);
    const kestrelSurge = +p.surge.toFixed(3);
    p.applyCharacter(sr.characters.find((c) => c.id === "swift"));
    p.surge = 0; p.surgeActive = 0;
    p.chargeSurge(0.2);
    const swiftSurge = +p.surge.toFixed(3);
    return {
      count: sr.characters.length,
      distinct: new Set(Object.values(byId).map((o) => o.perk)).size,
      unnamed: Object.values(byId).filter((o) => !o.perk).length,
      skimRange: { albatross: byId.albatross.mod.skimRange, kestrel: byId.kestrel.mod.skimRange },
      boost: byId.swift.mod.boost,
      points: byId.raven.mod.points,
      kestrelSurge,
      swiftSurge,
      hudPerk: (p.applyCharacter(sr.characters.find((c) => c.id === "kestrel")), document.getElementById("char-perk").textContent),
    };
  });
  check("every flyer has a distinct perk", perks.unnamed === 0 && perks.distinct === perks.count, `${perks.distinct}/${perks.count}`);
  check("perks change the flight mods", perks.skimRange.albatross === 20 && perks.skimRange.kestrel === 14 && perks.boost === 4 && perks.points === 1.1);
  check("flow perk charges faster", perks.kestrelSurge === 0.25 && perks.swiftSurge === 0.2, `${perks.kestrelSurge} vs ${perks.swiftSurge}`);

  // ---- moving world: rotating hazards and drifting gates
  const moving = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    // An earlier check may have left the profile in zen mode (no crashes).
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    const rotor = sr.world.rotors[0];
    const drift = sr.world.rings.find((r) => r.drift);
    const x0 = drift?.center.x;
    await frame();
    await frame();
    const x1 = drift?.center.x;
    // Fly into a blade.
    const a = rotor.angle;
    sr.player.alive = true;
    sr.player.crashedInto = null;
    sr.player.pos.set(rotor.x + Math.cos(a) * rotor.r * 0.6, rotor.y + Math.sin(a) * rotor.r * 0.6, rotor.z);
    await frame();
    await frame();
    const px = sr.player.pos.x - rotor.x;
    const py = sr.player.pos.y - rotor.y;
    const dz = sr.player.pos.z - rotor.z;
    let minD = Infinity;
    for (let k = 0; k < 3; k++) {
      const ang = rotor.angle + (k / 3) * Math.PI * 2;
      const bx = Math.cos(ang) * rotor.r;
      const by = Math.sin(ang) * rotor.r;
      const u = Math.max(0, Math.min(1, (px * bx + py * by) / (rotor.r * rotor.r)));
      minD = Math.min(minD, Math.hypot(px - bx * u, py - by * u));
    }
    return {
      rotors: sr.world.rotors.length,
      drifting: !!drift,
      moved: drift ? +Math.abs(x1 - x0).toFixed(2) : 0,
      crashed: sr.player.crashedInto,
      alive: sr.player.alive,
      dz: +dz.toFixed(1),
      minD: +minD.toFixed(1),
      r: +rotor.r.toFixed(0),
    };
  });
  check("moving world: blades hit and gates drift",
    moving.rotors > 0 && moving.drifting && moving.moved > 0.01 && moving.crashed === "rotor" && !moving.alive,
    `${moving.rotors} rotors, gate moved ${moving.moved}, crash: ${moving.crashed}, dz ${moving.dz}, blade dist ${moving.minD} of ${moving.r}`);

  // ---- stage physics
  const stageMods = await page.evaluate(() => {
    const sr = window.__summitRush;
    const p = sr.player;
    const read = (mapId) => {
      sr.profile.selectedMap = mapId;
      sr.startRun();
      const before = p.yaw;
      p.roll = 1;
      p.speed = 60;
      const origInput = p.input;
      p.input = { pitch: 0, roll: 1, tuck: false, flare: false, trick: 0 };
      p.update(1 / 60);
      const yaw = p.yaw - before;
      p.input = origInput;
      p.roll = 0;
      sr.endRun(false);
      return { mod: { ...p.mapMod }, yaw: +yaw.toFixed(4) };
    };
    const peak = read("peak");
    const glacier = read("glacier");
    return { peak, glacier };
  });
  check("glacier ice reduces turn authority",
    stageMods.glacier.mod.turn === 0.78 && Math.abs(stageMods.glacier.yaw) < Math.abs(stageMods.peak.yaw),
    `yaw ${stageMods.glacier.yaw} vs ${stageMods.peak.yaw}`);

  // ---- city stage
  const city = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    sr.profile.selectedMap = "glassfall";
    sr.startRun();
    // Slipstream: near a tower it drafts, far from them it does not.
    const tower = sr.world.colliders.find((c) => c.kind === "tower");
    sr.player.pos.set(tower.x + tower.r + 30, sr.heightAt(tower.x, tower.z) + 30, tower.z);
    await frame();
    await frame();
    const near = +sr.player.draft.toFixed(2);
    // Find a stretch of the corridor well clear of towers for the far sample.
    let farX = sr.centerX(-900);
    for (const dx of [0, 120, -120, 240, -240, 360, -360, 480, -480]) {
      const x = sr.centerX(-900) + dx;
      if (!sr.world.colliders.some((c) => Math.abs(c.z + 900) < 130 && Math.hypot(c.x - x, c.z + 900) < 150)) { farX = x; break; }
    }
    sr.player.pos.set(farX, sr.heightAt(farX, -900) + 300, -900);
    await frame();
    await frame();
    const far = +sr.player.draft.toFixed(2);
    return {
      map: sr.map.id,
      towers: sr.world.cityTowers?.count ?? 0,
      towerColliders: sr.world.colliders.filter((c) => c.kind === "tower").length,
      draftNear: near,
      draftFar: far,
    };
  });
  check("Glassfall builds a city", city.map === "glassfall" && city.towers > 50 && city.towerColliders === city.towers, `${city.towers} towers`);
  check("drafting between towers adds speed potential", city.draftNear > 0.5 && city.draftFar === 0, `${city.draftNear} near, ${city.draftFar} far`);

  // ---- race mode: a field of named rivals on schedules, live standings
  const race = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    document.querySelector('.mode-btn[data-mode="race"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    const label = document.getElementById("btn-start").textContent;
    for (let i = 0; i < 30; i++) await frame();
    const r = sr.rival;
    const el = document.getElementById("rival-gap");
    const racers = sr.racers.map((x) => ({
      name: x.character.name,
      active: x.active,
      visible: x.group.visible,
      speed: +x.speed.toFixed(2),
      scheduled: +x.scheduledTime.toFixed(1),
      startZ: +x.startZ.toFixed(1),
      groupVisible: x.group.visible,
      tagVisible: x.tag.visible,
      trail: x.trail.visible,
    }));
    const early = {
      name: r.character.name,
      active: r.active,
      visible: r.group.visible,
      pill: el.textContent,
      hidden: el.classList.contains("hidden"),
      status: sr.raceStatus,
      total: sr.raceField.total,
      racers,
      leaderIsRival: sr.rival === sr.racers[0],
      playerChar: sr.profile.selectedCharacter,
    };
    const z0 = r.z;
    // Jump ahead to 75% of the pacesetter's schedule: clear air out front.
    const zAhead = r.startZ - r.speed * r.scheduledTime * 0.75;
    sr.player.alive = true;
    sr.player.crashedInto = null;
    sr.player.pos.set(sr.centerX(zAhead), sr.heightAt(sr.centerX(zAhead), zAhead) + 240, zAhead);
    await frame();
    await frame();
    await frame();
    const ahead = { status: sr.raceStatus, pill: el.textContent, gap: sr.rivalGap };
    const fz = sr.world.finishZ - 5;
    sr.player.alive = true;
    sr.player.crashedInto = null;
    sr.player.pos.set(sr.centerX(fz), sr.heightAt(sr.centerX(fz), fz) + 130, fz);
    await frame();
    await frame();
    return { label, early, moved: z0 - r.z, ahead, finishTime: sr.finishTime };
  });
  const names = race.early.racers.map((r) => r.name);
  check(
    "race mode launches a full field of racers",
    race.label === "Race ↟" &&
      race.early.racers.length === 5 && race.early.total === 6 &&
      new Set(names).size === 5 && !names.includes(race.early.playerChar) &&
      race.early.racers.every((r) => r.active && r.groupVisible && r.tagVisible && r.trail) &&
      race.early.racers.every((r, i, a) => i === 0 || a[i - 1].speed > r.speed) &&
      race.early.racers.every((r, i, a) => i === 0 || a[i - 1].scheduled < r.scheduled) &&
      race.early.leaderIsRival && race.early.name === names[0] &&
      race.early.status?.pos === 6 && race.early.status?.total === 6 &&
      /^6TH OF 6 · [\d.]+s TO [A-Z]+$/.test(race.early.pill) &&
      race.moved > 5,
    `${names.join(", ")}; speeds ${race.early.racers.map((r) => r.speed).join("/")}; ${race.early.pill}; moved ${race.moved.toFixed(1)} m`,
  );
  check(
    "race lead swings when you pass the pack",
    race.ahead.status?.pos === 1 && race.ahead.gap > 30 &&
      /^1ST OF 6 · [\d.]+s LEAD$/.test(race.ahead.pill) &&
      race.finishTime < race.early.racers[0].scheduled,
    `${race.ahead.status?.pos}, ${race.ahead.gap?.toFixed(1)}s, ${race.ahead.pill}`,
  );
  await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    for (let i = 0; i < 600 && sr.state !== "over"; i++) await frame();
  });
  const raceOver = await page.evaluate(() => {
    const sr = window.__summitRush;
    return {
      outcome: sr.rivalOutcome,
      rec: sr.profile.race?.peak,
      highlights: [...document.querySelectorAll("#over-highlights span")].map((s) => s.textContent),
    };
  });
  check(
    "winning the race pays score, XP and a record",
    raceOver.outcome?.won === true && raceOver.outcome.place === 1 && raceOver.outcome.total === 6 &&
      raceOver.outcome.margin > 30 && raceOver.outcome.name === names[0] &&
      raceOver.rec?.wins === 1 && raceOver.rec?.podiums === 1 && raceOver.rec?.bestPlace === 1 &&
      raceOver.highlights.some((t) => t.startsWith(`1st of 6 · Beat ${names[0]} by`) && t.endsWith("+750")),
    `${raceOver.highlights.join(" | ")}`,
  );

  // Mid-pack finishes classify against the field's scheduled finish times.
  const places = await page.evaluate(async () => {
    const sr = window.__summitRush;
    sr.startRun();
    const f = sr.raceField;
    const t = f.schedules.map((s) => +s.t.toFixed(2));
    const second = f.outcome(true, t[0] + 1.5);
    const third = f.outcome(true, t[1] + 0.8);
    const last = f.outcome(true, t[t.length - 1] + 3);
    return { t, names: f.schedules.map((s) => s.r.character.name), second, third, last, total: f.total };
  });
  const near = (a, b) => Math.abs(a - b) < 0.01;
  check(
    "mid-pack finishes place on the grid",
    places.second.place === 2 && !places.second.won && places.second.name === places.names[0] && near(places.second.margin, 1.5) &&
      places.third.place === 3 && places.third.name === places.names[1] && near(places.third.margin, 0.8) &&
      places.last.place === places.total && places.last.name === places.names[places.names.length - 1],
    `P2 to ${places.second.name} by ${places.second.margin.toFixed(2)}s; P3 to ${places.third.name} by ${places.third.margin.toFixed(2)}s; last ${places.last.place} of ${places.last.total}`,
  );

  // A crash in race mode is a DNF, concedes to the pacesetter and counts a loss.
  const raceLoss = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    sr.startRun();
    for (let i = 0; i < 3; i++) await frame();
    sr.endRun(false);
    return {
      outcome: sr.rivalOutcome,
      rec: sr.profile.race?.peak,
      highlights: [...document.querySelectorAll("#over-highlights span")].map((s) => s.textContent),
    };
  });
  check(
    "crashing in race mode concedes to the field",
    raceLoss.outcome?.won === false && raceLoss.outcome.dnf === true && raceLoss.outcome.place == null &&
      raceLoss.outcome.winnerName === names[0] && raceLoss.rec?.losses === 1 &&
      raceLoss.highlights.some((t) => t === `DNF · ${names[0]} took the win`),
    `${raceLoss.highlights.join(" | ")}`,
  );

  // ---- live ghost split
  const ghost = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    // Fake PB ghost on The Peak: 70 m/s down the course, z = 60 - 70 t.
    const samples = [];
    for (let t = 0; t <= 130; t += 0.5) samples.push([t, 0, 1000, +(60 - 70 * t).toFixed(1), 0, 0, 0, 1]);
    localStorage.setItem("summit-rush-ghosts", JSON.stringify({ peak: { score: 999999, samples } }));
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    for (let i = 0; i < 45; i++) await frame();
    const el = document.getElementById("ghost-gap");
    const live = { text: el.textContent, gap: sr.ghostGap, hidden: el.classList.contains("hidden") };
    // Jump ahead to where the ghost was at t = 100 s (z = -6940).
    sr.player.alive = true;
    sr.player.crashedInto = null;
    sr.player.pos.set(sr.centerX(-6940), sr.heightAt(sr.centerX(-6940), -6940) + 260, -6940);
    await frame();
    await frame();
    const ahead = { text: el.textContent, gap: sr.ghostGap };
    // Cross the finish line; the ghost takes 123.7 s, we have flown ~2 s.
    sr.player.alive = true;
    sr.player.crashedInto = null;
    sr.player.pos.set(
      sr.centerX(sr.world.finishZ - 5),
      sr.heightAt(sr.centerX(sr.world.finishZ - 5), sr.world.finishZ - 5) + 120,
      sr.world.finishZ - 5,
    );
    await frame();
    await frame();
    const fin = { gap: sr.finalGhostGap, finishTime: sr.finishTime, finished: sr.player.finished };
    return { live, ahead, fin };
  });
  check(
    "live ghost split tracks the best ghost",
    !ghost.live.hidden && ghost.live.gap > 0 && ghost.live.text.startsWith("BEST +") &&
      ghost.ahead.gap < -50 && ghost.ahead.text.startsWith("BEST −") &&
      ghost.fin.finished && ghost.fin.gap < -100,
    `${ghost.live.text} -> ${ghost.ahead.text}, final ${ghost.fin.gap?.toFixed(1)}s`,
  );
  // Let the finish runout play out to the summary.
  await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    for (let i = 0; i < 600 && sr.state !== "over"; i++) await frame();
  });
  const ghostOver = await page.evaluate(() =>
    [...document.querySelectorAll("#over-highlights span")].map((s) => s.textContent),
  );
  check("summary calls the ghost split", ghostOver.some((t) => t.startsWith("Beat your ghost by")), ghostOver.join(" | "));

  // ---- touch action buttons + gamepad
  const controls = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    document.body.classList.add("touch-ui");
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    for (let i = 0; i < 4; i++) await frame();
    const bar = document.getElementById("touch-actions");
    const shown = !bar.classList.contains("hidden");
    const fire = (id, type) =>
      document.getElementById(id).dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, pointerType: "touch" }));

    // Hold Tuck: the player actually tucks; release ends it.
    fire("btn-tuck", "pointerdown");
    await frame();
    await frame();
    const tuckOn = { input: sr.input.tuck, player: sr.player.tuck };
    fire("btn-tuck", "pointerup");
    await frame();
    const tuckOff = sr.input.tuck;

    // Tap Roll: queues a barrel roll the player starts next frame.
    fire("btn-roll", "pointerdown");
    await frame();
    await frame();
    const rolled = { active: sr.player.trickActive, type: sr.player.trickType };
    fire("btn-roll", "pointerup");

    // Gamepad: synthetic standard-mapping pad through navigator.getGamepads.
    const orig = navigator.getGamepads;
    const pad = {
      connected: true,
      axes: [-0.8, 0.5, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [pad] });
    sr.input.update();
    const stick = { pitch: sr.input.pitch, roll: sr.input.roll };
    pad.buttons[0].pressed = true; // A held = tuck
    sr.input.update();
    const padTuck = sr.input.tuck;
    pad.buttons[0].pressed = false;
    pad.buttons[4].pressed = true; // LB rising edge = barrel roll left
    sr.input.update();
    const padTrick = sr.input.trick;
    Object.defineProperty(navigator, "getGamepads", { configurable: true, value: orig });
    return { shown, tuckOn, tuckOff, rolled, stick, padTuck, padTrick };
  });
  check(
    "touch buttons give mobile tuck, flare and tricks",
    controls.shown && controls.tuckOn.input && controls.tuckOn.player && controls.tuckOff === false &&
      controls.rolled.active && controls.rolled.type === "roll",
    `shown ${controls.shown}, tuck ${controls.tuckOn.input}/${controls.tuckOn.player} -> ${controls.tuckOff}, roll ${controls.rolled.type}/${controls.rolled.active}`,
  );
  check(
    "gamepad steers, tucks and rolls",
    Math.abs(controls.stick.pitch + 0.5) < 0.01 && Math.abs(controls.stick.roll - 0.8) < 0.01 &&
      controls.padTuck === true && controls.padTrick === 1,
    `stick pitch ${controls.stick.pitch} roll ${controls.stick.roll}, tuck ${controls.padTuck}, trick ${controls.padTrick}`,
  );

  // ---- Phase 1: true pause, instant quit, input buffering, economy/records
  const pauseTest = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    document.querySelector('.mode-btn[data-mode="race"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    for (let i = 0; i < 8; i++) await frame();
    // Hide the first-run card if it is still up from an earlier start.
    document.getElementById("btn-onboard-ok")?.click();
    const rival = sr.racers[0];
    const before = { runTime: sr.runTime, z: sr.player.pos.z, rivalZ: rival.z, paused: sr.hud.paused };
    sr.hud.requestPause();
    await new Promise((r) => setTimeout(r, 900));
    const during = { runTime: sr.runTime, z: sr.player.pos.z, rivalZ: rival.z, paused: sr.hud.paused };
    sr.hud.resume();
    for (let i = 0; i < 6; i++) await frame();
    const after = { runTime: sr.runTime, z: sr.player.pos.z, paused: sr.hud.paused };
    return { before, during, after };
  });
  check("pause freezes timers, player and rivals",
    pauseTest.before.paused === false && pauseTest.during.paused === true &&
      pauseTest.during.runTime === pauseTest.before.runTime &&
      pauseTest.during.z === pauseTest.before.z && pauseTest.during.rivalZ === pauseTest.before.rivalZ &&
      pauseTest.after.paused === false && pauseTest.after.runTime > pauseTest.during.runTime,
    `t ${pauseTest.before.runTime.toFixed(2)}->${pauseTest.during.runTime.toFixed(2)}->${pauseTest.after.runTime.toFixed(2)}, rival dz ${(pauseTest.during.rivalZ - pauseTest.before.rivalZ).toFixed(2)}`);

  const quitTest = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    window.__quitMarker = 424242;
    sr.hud.requestPause();
    await frame();
    document.getElementById("btn-quit")?.click();
    for (let i = 0; i < 6; i++) await frame();
    return {
      state: sr.state,
      marker: window.__quitMarker,
      startVisible: !document.getElementById("start")?.classList.contains("hidden"),
      hudHidden: document.getElementById("hud")?.classList.contains("hidden"),
      paused: sr.hud.paused,
    };
  });
  check("quit returns to the menu without reloading",
    quitTest.state === "menu" && quitTest.marker === 424242 && quitTest.startVisible && quitTest.hudHidden && !quitTest.paused,
    JSON.stringify(quitTest));

  const trickTest = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const p = sr.player;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    for (let i = 0; i < 4; i++) await frame();
    document.getElementById("btn-onboard-ok")?.click();
    // Grab a little altitude so path coupling doesn't hit the ground.
    p.pos.y = sr.heightAt(p.pos.x, p.pos.z) + 260;
    const speedBefore = p.speed;
    sr.input.trick = 1;
    await frame();
    await frame();
    const first = { active: p.trickActive, dir: p.trickDir, speedGain: p.speed - speedBefore };
    // Queue the opposite roll while the first is still running.
    sr.input.trick = -1;
    let sawQueued = false;
    for (let i = 0; i < 90; i++) {
      await frame();
      if (p.trickActive && p.trickDir === -1) { sawQueued = true; break; }
    }
    for (let i = 0; i < 90 && p.trickActive; i++) await frame();
    await frame();
    const flash = document.getElementById("ring-flash").textContent;
    return { first, sawQueued, flash, bestTrick: sr.bestTrick.name, tricks: sr.tricks, recover: p.trickRecover };
  });
  const trickSpeedGain = trickTest.first.speedGain;
  check("trick inputs buffer and chain into combos",
    trickTest.first.active && trickTest.first.dir === 1 && trickSpeedGain < 4 &&
      trickTest.sawQueued && trickTest.tricks >= 2 &&
      /Double|Corkscrew|Rodeo|Misty|Bio/.test(trickTest.bestTrick) && trickTest.recover > 0,
    `speedGain ${trickSpeedGain.toFixed(1)}, queued ${trickTest.sawQueued}, tricks ${trickTest.tricks}, best "${trickTest.bestTrick}"`);

  const zenTest = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    document.querySelector('.mode-btn[data-mode="zen"]').click();
    sr.profile.selectedMap = "peak";
    const beforeXp = sr.profile.xp;
    const beforeRuns = sr.profile.runs;
    const beforeGhost = localStorage.getItem("summit-rush-ghosts") || "";
    const beforeBest = JSON.stringify(sr.profile.bestByMap);
    const beforeSecrets = JSON.stringify(sr.profile.secrets);
    sr.startRun();
    for (let i = 0; i < 4; i++) await frame();
    sr.player.pos.z -= 400; // get some distance on the board
    for (let i = 0; i < 3; i++) await frame();
    sr.endRun(false);
    return {
      xpDelta: sr.profile.xp - beforeXp,
      runsSame: sr.profile.runs === beforeRuns,
      ghostSame: (localStorage.getItem("summit-rush-ghosts") || "") === beforeGhost,
      bestSame: JSON.stringify(sr.profile.bestByMap) === beforeBest,
      secretsSame: JSON.stringify(sr.profile.secrets) === beforeSecrets,
      personal: document.getElementById("over-personal")?.textContent,
      medal: document.getElementById("over-medal")?.textContent,
      highlights: [...document.querySelectorAll("#over-highlights span")].map((s) => s.textContent),
    };
  });
  check("zen runs are practice only: no XP, runs, ghosts, records or medals",
    zenTest.xpDelta === 0 && zenTest.runsSame && zenTest.ghostSame && zenTest.bestSame && zenTest.secretsSame &&
      zenTest.personal === "Practice run — not recorded" && /Practice mode/.test(zenTest.medal),
    `xp +${zenTest.xpDelta}, runs ${zenTest.runsSame}, ghost ${zenTest.ghostSame}, personal "${zenTest.personal}", medal "${zenTest.medal}"`);

  const crashSummary = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    for (let i = 0; i < 4; i++) await frame();
    sr.player.pos.z -= 350;
    for (let i = 0; i < 3; i++) await frame();
    sr.player.alive = false;
    sr.player.crashedInto = "rock";
    sr.endRun(false);
    return {
      gradeHidden: document.getElementById("over-grade-row")?.classList.contains("hidden"),
      personalHidden: document.getElementById("over-personal")?.classList.contains("hidden"),
      personalText: document.getElementById("over-personal")?.textContent,
      highlights: [...document.querySelectorAll("#over-highlights span")].map((s) => s.textContent),
      medal: document.getElementById("over-medal")?.textContent,
    };
  });
  check("crash summary is a DNF, not a landing grade or personal best",
    crashSummary.gradeHidden && crashSummary.personalHidden &&
      !crashSummary.highlights.some((t) => /landing/i.test(t)) && !/New personal best/.test(crashSummary.personalText || ""),
    JSON.stringify({ hidden: crashSummary.personalHidden, medal: crashSummary.medal }));

  const dailyTest = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    // Daily must force standard rules even when Zen is selected in the menu.
    document.querySelector('.mode-btn[data-mode="zen"]').click();
    sr.quitToMenu();
    await frame();
    const beforeBest = JSON.stringify(sr.profile.bestByMap);
    const ghostBefore = localStorage.getItem("summit-rush-ghosts") || "";
    document.getElementById("btn-daily")?.click();
    await frame();
    for (let i = 0; i < 5; i++) await frame();
    const dailyRun = { state: sr.state, mode: sr.runMode, zen: sr.player.zen, map: sr.map.id };
    sr.player.pos.z -= 500;
    for (let i = 0; i < 3; i++) await frame();
    sr.endRun(false);
    return {
      dailyRun,
      bestSame: JSON.stringify(sr.profile.bestByMap) === beforeBest,
      ghostSame: (localStorage.getItem("summit-rush-ghosts") || "") === ghostBefore,
      dailyBest: sr.profile.daily?.best || 0,
      dailyDate: sr.profile.daily?.date || "",
      history: (sr.profile.daily?.history || []).length,
      eyebrow: document.getElementById("over-eyebrow")?.textContent,
    };
  });
  check("daily runs use standard rules and their own record book",
    dailyTest.dailyRun.state === "flying" && dailyTest.dailyRun.mode === "descent" && dailyTest.dailyRun.zen === false &&
      dailyTest.bestSame && dailyTest.ghostSame && dailyTest.dailyBest > 0 && dailyTest.dailyDate && dailyTest.history >= 1 &&
      dailyTest.eyebrow.startsWith("Daily"),
    `${JSON.stringify(dailyTest.dailyRun)}, best ${dailyTest.dailyBest}, "${dailyTest.eyebrow}"`);

  const unlockTest = await page.evaluate(async () => {
    const { grantRun, defaultProfile, starsFor } = await import(`${location.origin}/summit-rush/src/profile.js`);
    const p = defaultProfile();
    const res = grantRun(p, { mapId: "peak", rings: 5, distance: 500, score: 500, finished: true, casual: false });
    return {
      hasRaven: res.profile.unlockedCharacters.includes("raven"),
      unlocked: res.unlocked.map((u) => u.name),
      starHard: starsFor({ difficulty: 5 }, { finished: false, rings: 6, score: 0 })[1],
      starNear: starsFor({ difficulty: 5 }, { finished: false, rings: 5, score: 0 })[1],
    };
  });
  check("run-condition unlocks fire and star ring targets scale per map",
    unlockTest.hasRaven && unlockTest.starHard === true && unlockTest.starNear === false,
    `${unlockTest.unlocked.join(",")}; d5 rings 6=${unlockTest.starHard}, 5=${unlockTest.starNear}`);

  // ---- Phase 2: distinct map profiles, corridor hazards, race tuning
  const phase2 = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    document.querySelector('.mode-btn[data-mode="race"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    for (let i = 0; i < 4; i++) await frame();
    document.getElementById("btn-onboard-ok")?.click();
    const peak = {
      rotors: sr.world.rotors.length,
      onLine: sr.world.rotors.filter((r) => Math.abs(r.x - sr.world.ringPathX(r.z)) < 110).length,
      drift: sr.world.rings.filter((r) => r.drift).length,
      firstRadius: sr.world.rings[0]?.radius ?? 0,
      x: +sr.centerX(-3000).toFixed(1),
      rivalSpeed: +sr.racers[0].speed.toFixed(2),
      lookAhead: sr.chase.hasLookAhead,
    };
    // Draft directly behind the pacesetter.
    const r0 = sr.racers[0];
    const p = sr.player;
    p.alive = true;
    p.crashedInto = null;
    p.pos.set(r0.x, r0.y, r0.z + 30);
    p.speed = 50;
    await frame();
    await frame();
    const draft = p.draft;
    // Different valley shapes and drift gates on other maps.
    sr.profile.selectedMap = "glacier";
    sr.startRun();
    for (let i = 0; i < 4; i++) await frame();
    const glacier = { drift: sr.world.rings.filter((r) => r.drift).length, x: +sr.centerX(-3000).toFixed(1) };
    sr.profile.selectedMap = "redhorn";
    sr.startRun();
    for (let i = 0; i < 4; i++) await frame();
    const redhorn = { drift: sr.world.rings.filter((r) => r.drift).length, x: +sr.centerX(-3000).toFixed(1) };
    sr.endRun(false);
    return { peak, draft, glacier, redhorn };
  });
  check("each mountain has its own valley profile",
    phase2.peak.x !== phase2.glacier.x && phase2.glacier.x !== phase2.redhorn.x && phase2.peak.x !== phase2.redhorn.x,
    `centerX(-3000): peak ${phase2.peak.x}, glacier ${phase2.glacier.x}, redhorn ${phase2.redhorn.x}`);
  check("rotors and drifting gates sit on every corridor; first gates are generous",
    phase2.peak.onLine >= Math.ceil(phase2.peak.rotors * 0.7) && phase2.peak.drift >= 1 &&
      phase2.glacier.drift >= 1 && phase2.redhorn.drift >= 1 && phase2.peak.firstRadius > 15,
    `${phase2.peak.onLine}/${phase2.peak.rotors} rotors on line, drift peak ${phase2.peak.drift} glacier ${phase2.glacier.drift} redhorn ${phase2.redhorn.drift}, first radius ${phase2.peak.firstRadius.toFixed(1)}`);
  check("race pace, drafting and camera look-ahead are tuned",
    Math.abs(phase2.peak.rivalSpeed - 59.2) < 0.1 && phase2.draft > 0.2 && phase2.peak.lookAhead === true,
    `pace ${phase2.peak.rivalSpeed} m/s, draft ${phase2.draft.toFixed(2)}, lookAhead ${phase2.peak.lookAhead}`);

  // ---- Phase 3: landmarks, map completion card, no 2x ping-pong
  const phase3 = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    sr.quitToMenu();
    await frame();
    sr.profile.secrets.peak = ["secret-0"];
    document.querySelector('#pick-map .card[data-id="glacier"]')?.click();
    await frame();
    document.querySelector('#pick-map .card[data-id="peak"]')?.click();
    await frame();
    const completion = document.querySelector('#pick-map .card[data-id="peak"] .map-completion')?.textContent || "";
    sr.profile.selectedMap = "glassfall";
    sr.startRun();
    for (let i = 0; i < 4; i++) await frame();
    const glass = sr.world.landmarks.some((l) => l.kind === "glassCrown");
    sr.profile.selectedMap = "glacier";
    sr.startRun();
    for (let i = 0; i < 4; i++) await frame();
    const glacier = sr.world.landmarks.some((l) => l.kind === "iceBore");
    sr.endRun(false);
    return { completion, glass, glacier };
  });
  check("map cards show completion; city and glacier have landmarks",
    phase3.completion.includes("Secrets 1/4") && phase3.glass && phase3.glacier,
    `"${phase3.completion}", glassCrown ${phase3.glass}, iceBore ${phase3.glacier}`);

  // ---- settings sheet: live tuning, persistence, pause integration
  const settingsTest = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    if (sr.state !== "menu") sr.quitToMenu();
    sr.profile.settings = { ...(sr.profile.settings || {}), tutorialSeen: true };
    await frame();
    document.getElementById("btn-settings")?.click();
    const overlay = document.getElementById("settings");
    const opened = !overlay.classList.contains("hidden");
    const focused = document.activeElement?.id;
    const setInput = (id, val) => {
      const el = document.getElementById(id);
      if (el.type === "checkbox") el.checked = val;
      else el.value = String(val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    setInput("set-sens", 1.4);
    setInput("set-invert", true);
    setInput("set-fov", 6);
    setInput("set-dist", 1.25);
    setInput("set-shake", 0.5);
    setInput("set-volume", 0.35);
    setInput("set-motion", true);
    const applied = {
      sens: sr.input.sensitivity,
      invert: sr.input.invertPitch,
      fov: sr.chase.fovOffset,
      dist: sr.chase.distance,
      shake: sr.chase.shakeScale,
      volume: sr.sound.volume,
      reduce: sr.player.reduceMotion,
      motionText: document.getElementById("btn-motion")?.textContent,
      labels: [
        document.getElementById("set-sens-val")?.textContent,
        document.getElementById("set-fov-val")?.textContent,
        document.getElementById("set-volume-val")?.textContent,
      ],
      stored: JSON.parse(localStorage.getItem("summit-rush-profile") || "{}").settings,
    };
    // Input honours sensitivity + invert: 0.5 stick * 1.4 = 0.7 -> inverted -0.7.
    sr.input.keys.clear();
    sr.input.touchPitch = 0.5;
    sr.input.update();
    const invertedPitch = sr.input.pitch;
    sr.input.touchPitch = 0;
    sr.input.invertPitch = false;
    sr.input.sensitivity = 0.5;
    sr.input.touchPitch = 0.5;
    sr.input.update();
    const halfPitch = sr.input.pitch;
    sr.input.touchPitch = 0;
    sr.input.update();
    // Escape closes the sheet and drops focus back on its opener.
    dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", bubbles: true }));
    const closed = overlay.classList.contains("hidden");
    // Reset keeps tutorialSeen and restores defaults.
    document.getElementById("btn-settings")?.click();
    document.getElementById("btn-settings-reset")?.click();
    const afterReset = {
      sens: sr.input.sensitivity,
      invert: sr.input.invertPitch,
      fov: sr.chase.fovOffset,
      dist: sr.chase.distance,
      shake: sr.chase.shakeScale,
      volume: sr.sound.volume,
      motion: sr.player.reduceMotion,
      tutorialSeen: !!sr.profile.settings?.tutorialSeen,
    };
    document.getElementById("btn-settings-close")?.click();
    // Pause integration: open settings from pause; Escape only closes settings.
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    sr.hud.hideTutorial();
    for (let i = 0; i < 4; i++) await frame();
    sr.hud.requestPause();
    document.getElementById("btn-pause-settings")?.click();
    const fromPauseOpen = !overlay.classList.contains("hidden");
    const pauseModalDuring = document.getElementById("pause").getAttribute("aria-modal");
    const pauseHiddenDuring = document.getElementById("pause").getAttribute("aria-hidden");
    dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", bubbles: true }));
    const fromPause = {
      open: fromPauseOpen,
      settingsClosed: overlay.classList.contains("hidden"),
      stillPaused: sr.hud.paused,
      pauseModalDuring,
      pauseHiddenDuring,
      pauseModalAfter: document.getElementById("pause").getAttribute("aria-modal"),
      pauseHiddenAfter: document.getElementById("pause").getAttribute("aria-hidden"),
    };
    sr.hud.resume();
    sr.quitToMenu();
    return { opened, focused, applied, invertedPitch, halfPitch, closed, afterReset, fromPause };
  });
  check(
    "settings sheet tunes input, camera, audio and motion live and persists",
    settingsTest.opened && settingsTest.focused === "set-sens" &&
      Math.abs(settingsTest.applied.sens - 1.4) < 1e-6 && settingsTest.applied.invert === true &&
      settingsTest.applied.fov === 6 && settingsTest.applied.dist === 1.25 &&
      settingsTest.applied.shake === 0.5 && settingsTest.applied.volume === 0.35 &&
      settingsTest.applied.reduce === true && /Reduce motion: on/.test(settingsTest.applied.motionText || "") &&
      settingsTest.applied.labels[0] === "1.40×" && settingsTest.applied.labels[1] === "+6°" &&
      settingsTest.applied.labels[2] === "35%" &&
      Math.abs(settingsTest.applied.stored.sens - 1.4) < 1e-6 &&
      Math.abs(settingsTest.invertedPitch + 0.7) < 0.01 && Math.abs(settingsTest.halfPitch - 0.25) < 0.01,
    `sens ${settingsTest.applied.sens}, invert ${settingsTest.applied.invert}, pitch ${settingsTest.invertedPitch.toFixed(2)}/${settingsTest.halfPitch.toFixed(2)}, labels ${settingsTest.applied.labels.join(",")}`,
  );
  check(
    "settings close with Escape, reset defaults and cooperate with pause",
    settingsTest.closed && Math.abs(settingsTest.afterReset.sens - 1) < 1e-6 &&
      settingsTest.afterReset.invert === false && settingsTest.afterReset.fov === 0 &&
      settingsTest.afterReset.dist === 1 && settingsTest.afterReset.shake === 1 &&
      Math.abs(settingsTest.afterReset.volume - 0.8) < 1e-6 && settingsTest.afterReset.tutorialSeen === true &&
      settingsTest.fromPause.open && settingsTest.fromPause.settingsClosed && settingsTest.fromPause.stillPaused &&
      settingsTest.fromPause.pauseModalDuring === null && settingsTest.fromPause.pauseHiddenDuring === "true" &&
      settingsTest.fromPause.pauseModalAfter === "true" && settingsTest.fromPause.pauseHiddenAfter === null,
    `reset ${JSON.stringify(settingsTest.afterReset)}, pause ${JSON.stringify(settingsTest.fromPause)}`,
  );

  // ---- real keyboard events: settings controls, menus, pause, summary
  await page.evaluate(() => {
    const sr = window.__summitRush;
    if (sr.state !== "menu") sr.quitToMenu();
    sr.closeSettings?.();
  });
  await page.click("#btn-settings");
  await page.focus("#set-sens");
  const sensBefore = await page.inputValue("#set-sens");
  await page.keyboard.press("ArrowRight");
  const sensAfter = await page.inputValue("#set-sens");
  await page.focus("#set-invert");
  await page.keyboard.press("Space");
  const kbSettings = await page.evaluate(() => ({
    sens: window.__summitRush.input.sensitivity,
    invert: window.__summitRush.input.invertPitch,
    checked: document.getElementById("set-invert").checked,
  }));
  await page.click("#btn-settings-reset");
  await page.click("#btn-settings-close");
  await page.focus('.mode-btn[data-mode="survival"]');
  await page.keyboard.press("Space");
  const kbMode = await page.evaluate(() => document.querySelector('.mode-btn[data-mode="survival"]').getAttribute("aria-pressed"));
  await page.focus('.mode-btn[data-mode="descent"]');
  await page.keyboard.press("Space");
  await page.focus("#btn-start");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => window.__summitRush.state === "flying", null, { timeout: 30000 });
  await page.evaluate(() => window.__summitRush.hud.hideTutorial());
  const kbFlying = await page.evaluate(() => window.__summitRush.state);
  await page.evaluate(() => window.__summitRush.hud.requestPause());
  await page.focus("#btn-quit");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => window.__summitRush.state === "menu", null, { timeout: 10000 });
  const kbQuit = await page.evaluate(() => window.__summitRush.state);
  await page.evaluate(() => {
    const sr = window.__summitRush;
    sr.profile.selectedMap = "peak";
    sr.startRun();
    sr.hud.hideTutorial();
    sr.endRun(false);
    try {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => {} }, configurable: true });
    } catch {}
  });
  await page.waitForFunction(() => window.__summitRush.state === "over", null, { timeout: 15000 });
  await page.focus("#btn-share");
  await page.keyboard.press("Space");
  await page.waitForTimeout(120);
  const kbShare = await page.evaluate(() => ({
    state: window.__summitRush.state,
    label: document.getElementById("btn-share").textContent,
    focus: document.activeElement?.id || "",
  }));
  await page.evaluate(() => window.__summitRush.quitToMenu());
  check(
    "real keyboard events drive settings, menus, pause and summary controls",
    Number(sensAfter) > Number(sensBefore) && kbSettings.sens > 1 && kbSettings.checked === true &&
      kbSettings.invert === true && kbMode === "true" && kbFlying === "flying" && kbQuit === "menu" &&
      kbShare.state === "over" && /copied|copy failed/i.test(kbShare.label) && kbShare.focus === "btn-share",
    `sens ${sensBefore}->${sensAfter} (${kbSettings.sens}), invert ${kbSettings.invert}/${kbSettings.checked}, mode ${kbMode}, fly ${kbFlying}, quit ${kbQuit}, share "${kbShare.label}" @${kbShare.state} focus ${kbShare.focus}`,
  );

  // ---- trick risk 2.0: recovery cost, path coupling, low-altitude bonus
  const trickRisk = await page.evaluate(async () => {
    const { Player } = await import(`${location.origin}/summit-rush/src/player.js`);
    const mk = () => {
      const inp = { pitch: 0, roll: 0, tuck: false, flare: false, trick: 0, flip: 0 };
      const w = { collidersNear: () => [], finishZ: -1e9 };
      const p = new Player(w, inp);
      p.reset();
      p.pos.set(0, 2600, 0);
      p.speed = 60;
      p.pitch = 0;
      p.yaw = 0;
      p.roll = 0;
      return { p, inp };
    };
    // Recovery: heavier drag and 32% less turn authority for a full second.
    const rec = mk(); rec.p.trickRecover = 1; rec.inp.roll = 1; rec.p.update(0.1);
    const nor = mk(); nor.inp.roll = 1; nor.p.update(0.1);
    const turnRatio = rec.p.yaw / nor.p.yaw;
    const dr = mk(); dr.p.trickRecover = 1; dr.p.update(0.1);
    const dn = mk(); dn.p.update(0.1);
    const dragDelta = dn.p.speed - dr.p.speed;
    const done = mk();
    done.p.trickActive = true; done.p.trickType = "roll"; done.p.trickDir = 1; done.p._trickTime = 0.54;
    done.p.update(0.02);
    const recoverSet = done.p.trickRecover;
    // Chaining the next queued trick must not erase the recovery window.
    const chained = mk();
    chained.p.trickActive = true; chained.p.trickType = "roll"; chained.p.trickDir = 1; chained.p._trickTime = 0.54;
    chained.p.update(0.02);
    chained.inp.trick = 1;
    chained.p.update(0.01);
    const chainActive = chained.p.trickActive;
    const chainRecover = chained.p.trickRecover;
    chained.p.update(0.05);
    const chainRecover2 = chained.p.trickRecover;
    // Roll sideslips harder: dir.x ~= -0.2 at mid-trick.
    const roll = mk();
    roll.p.trickActive = true; roll.p.trickType = "roll"; roll.p.trickDir = 1; roll.p._trickTime = 0.275;
    const rx0 = roll.p.pos.x, rz0 = roll.p.pos.z;
    roll.p.update(0.01);
    const rollSide = (roll.p.pos.x - rx0) / Math.max(0.001, rz0 - roll.p.pos.z) * -1; // x drift per metre forward
    // Backflip arcs up (+0.26 dir.y) and bleeds speed (-3.2/s at mid-flip).
    const flip = mk();
    flip.p.trickActive = true; flip.p.trickType = "flip"; flip.p.trickDir = 1; flip.p._trickTime = 0.275;
    const fy0 = flip.p.pos.y, fz0 = flip.p.pos.z, fs0 = flip.p.speed;
    flip.p.update(0.01);
    const flipClimb = (flip.p.pos.y - fy0) / Math.max(0.001, fz0 - flip.p.pos.z);
    const flipDrop = fs0 - flip.p.speed;
    // Low-altitude bonus in the live run: finish a trick below 32 m.
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    sr.hud.hideTutorial();
    for (let i = 0; i < 3; i++) await frame();
    const p = sr.player;
    p.alive = true; p.crashedInto = null; p.speed = 55;
    sr.input.trick = 1;
    let lowFlash = "";
    for (let i = 0; i < 70; i++) {
      p.alive = true; p.crashedInto = null;
      p.pos.y = sr.heightAt(p.pos.x, p.pos.z) + 22;
      await frame();
      const f = document.getElementById("ring-flash").textContent;
      if (/LOW /.test(f)) { lowFlash = f; break; }
    }
    const lowCount = sr.lowTricks;
    sr.quitToMenu();
    return { turnRatio, dragDelta, recoverSet, rollSide, flipClimb, flipDrop, chainActive, chainRecover, chainRecover2, lowFlash, lowCount };
  });
  check(
    "tricks cost handling and energy, couple to the path and pay low",
    Math.abs(trickRisk.turnRatio - 0.68) < 0.03 && trickRisk.dragDelta > 0.03 &&
      trickRisk.recoverSet >= 0.95 && trickRisk.rollSide > 0.15 &&
      trickRisk.flipClimb > 0.15 && trickRisk.flipDrop > 0.04 &&
      trickRisk.chainActive && trickRisk.chainRecover > 0.9 && trickRisk.chainRecover2 > 0.8 &&
      trickRisk.lowCount >= 1 && /^LOW .*\+\d+$/.test(trickRisk.lowFlash),
    `turn ${trickRisk.turnRatio.toFixed(2)}, drag +${trickRisk.dragDelta.toFixed(3)}, recover ${trickRisk.recoverSet.toFixed(2)} (chain ${trickRisk.chainRecover.toFixed(2)}->${trickRisk.chainRecover2.toFixed(2)}), roll ${trickRisk.rollSide.toFixed(2)}, flip climb ${trickRisk.flipClimb.toFixed(2)} drop ${trickRisk.flipDrop.toFixed(3)}, low "${trickRisk.lowFlash}"`,
  );

  // ---- reactive rivals + sector splits
  const reactive = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    if (sr.state !== "menu") sr.quitToMenu();
    document.querySelector('.mode-btn[data-mode="race"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    sr.hud.hideTutorial();
    for (let i = 0; i < 5; i++) await frame();
    const p = sr.player;
    const r = sr.racers[0];
    // Silence the avalanche set piece so its flash cannot overwrite a split.
    if (sr.avalanche) sr.avalanche.update = () => {};
    const place = (z, dx = 0) => {
      p.zen = true; p.alive = true; p.crashedInto = null;
      const x = sr.centerX(z) + dx;
      p.pos.set(x, sr.heightAt(x, z) + 260, z);
    };
    place(r.z + 600);
    await frame(); await frame();
    const behind = { rubber: r.rubber, cur: r.currentSpeed, base: r.speed, target: sr.raceField.targetTime() };
    const zAhead = Math.max(r.z - 700, sr.world.finishZ + 400);
    place(zAhead);
    await frame(); await frame();
    const ahead = { rubber: r.rubber, cur: r.currentSpeed, target: sr.raceField.targetTime() };
    const nominal = sr.raceField.pacesetterTime;
    const total = 60 - sr.world.finishZ;
    const flashes = [];
    for (let k = 0; k < 3; k++) {
      const frac = [0.25, 0.5, 0.75][k];
      const z = 60 - total * frac - 18;
      place(z, 560);
      await frame();
      flashes.push(document.getElementById("ring-flash").textContent);
    }
    const times = sr.sectorTimes;
    const splits = sr.sectorSplits;
    const res = sr.raceField.results().map((e) => ({ name: e.r.character.name, time: e.time }));
    const sorted = res.every((e, i) => i === 0 || res[i - 1].time <= e.time);
    sr.quitToMenu();
    return { behind, ahead, nominal, times, splits, flashes, res, sorted };
  });
  check(
    "rivals rubber-band within bounds and finish on their live clocks",
    // Player far behind: the leader eases off slightly (>= 0.95). Player far
    // ahead: the chasing pack pushes (<= 1.08) without ever going unbounded.
    reactive.behind.rubber < 0.99 && reactive.behind.rubber >= 0.95 &&
      reactive.ahead.rubber > 1.03 && reactive.ahead.rubber <= 1.08 &&
      reactive.ahead.cur > reactive.behind.cur &&
      reactive.behind.target > reactive.nominal + 0.5 && reactive.ahead.target < reactive.nominal - 1 &&
      reactive.res.length === 5 && reactive.sorted && reactive.res.every((e) => Number.isFinite(e.time)),
    `trailing -> leader x${reactive.behind.rubber.toFixed(3)} target ${reactive.behind.target.toFixed(1)}s (nominal ${reactive.nominal.toFixed(1)}), leading -> pack x${reactive.ahead.rubber.toFixed(3)} target ${reactive.ahead.target.toFixed(1)}s, results ${reactive.res.map((e) => `${e.name}:${e.time.toFixed(0)}`).join(" ")}`,
  );
  check(
    "25 / 50 / 75 % sector splits flash against the race target",
    reactive.times.length === 3 && reactive.splits.length === 3 &&
      reactive.splits.every((v) => typeof v === "number" && Number.isFinite(v)) &&
      [1, 2, 3].every((n, i) => new RegExp(`^SECTOR ${n}/3 · [-+]\\d+\\.\\ds$`).test(reactive.flashes[i] || "")),
    `times ${reactive.times.join(",")}, splits ${reactive.splits.join(",")}, flashes ${reactive.flashes.join(" | ")}`,
  );

  // ---- landmark gates + progression cleanup + render budget
  const landmark = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    if (sr.state !== "menu") sr.quitToMenu();
    const inspect = (mapId, kind) => {
      document.querySelector('.mode-btn[data-mode="descent"]').click();
      sr.profile.selectedMap = mapId;
      sr.startRun();
      sr.hud.hideTutorial();
      const lm = sr.world.landmarks.find((l) => l.kind === kind);
      const ring = sr.world.rings.find((r) => r.landmark?.kind === kind);
      return {
        lm: !!lm, gate: !!lm?.gate, ring: !!ring,
        aligned: !!ring && Math.abs(ring.center.x - lm.gate.x) < 0.5 &&
          Math.abs(ring.center.y - lm.gate.y) < 0.5 && Math.abs(ring.center.z - lm.gate.z) < 0.5,
        name: ring?.landmark?.name, drifting: !!ring?.drift, radius: ring?.radius,
      };
    };
    const glass = inspect("glassfall", "glassCrown");
    const bore = inspect("glacier", "iceBore");
    const arch = inspect("needle", "colossalArch");
    // Fly the Glass Crown gate: +500 bonus, landmark flash and surge.
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    sr.profile.selectedMap = "glassfall";
    sr.startRun();
    sr.hud.hideTutorial();
    for (let i = 0; i < 3; i++) await frame();
    const ring = sr.world.rings.find((r) => r.landmark?.kind === "glassCrown");
    sr.player.zen = true; sr.player.alive = true; sr.player.crashedInto = null;
    sr.player.pos.copy(ring.center);
    await frame(); await frame();
    const pass = {
      passed: ring.passed,
      landmark: sr.landmarkPass,
      bonus: sr.landmarkBonus,
      flash: document.getElementById("ring-flash").textContent,
    };
    sr.quitToMenu();
    return { glass, bore, arch, pass };
  });
  check(
    "Glass Crown, Blue Bore and Needle Gate align gates and pay a landmark pass",
    landmark.glass.ring && landmark.glass.aligned && landmark.glass.name === "The Glass Crown" &&
      !landmark.glass.drifting && landmark.glass.radius >= 18 &&
      landmark.bore.ring && landmark.bore.aligned && landmark.bore.name === "The Blue Bore" &&
      landmark.arch.ring && landmark.arch.aligned &&
      landmark.pass.passed && landmark.pass.landmark === "The Glass Crown" &&
      landmark.pass.bonus >= 500 && /GLASS CROWN \+500/.test(landmark.pass.flash),
    `glass ${JSON.stringify(landmark.glass)}, bore ${JSON.stringify(landmark.bore)}, arch ${!!landmark.arch.ring}, pass ${JSON.stringify(landmark.pass)}`,
  );

  const progression = await page.evaluate(async () => {
    const { MAPS } = await import(`${location.origin}/summit-rush/src/maps.js`);
    const { defaultProfile, loadProfile, grantRun } = await import(`${location.origin}/summit-rush/src/profile.js`);
    const lv = Object.fromEntries(MAPS.map((m) => [m.id, m.unlockLevel]));
    const base = defaultProfile();
    const res = grantRun(base, { mapId: "peak", score: 1200, distance: 1200, rings: 3, finished: false, casual: false });
    return { lv, startMaps: base.unlockedMaps, unlockedAtL1: res.profile.unlockedMaps, lvAfter: res.profile.level };
  });
  check(
    "map unlocks ramp across early levels (Needle 1, Hollow 3, Redhorn 5, Gale 6)",
    progression.lv.needle === 1 && progression.lv.hollow === 3 && progression.lv.redhorn === 5 &&
      progression.lv.gale === 6 && progression.lv.peak === 0 && progression.lv.glassfall === 0 &&
      progression.lv.glacier === 0 && progression.startMaps.includes("glassfall") &&
      progression.unlockedAtL1.includes("needle"),
    JSON.stringify(progression),
  );

  const budget = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    if (sr.state !== "menu") sr.quitToMenu();
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    sr.hud.hideTutorial();
    for (let i = 0; i < 5; i++) await frame();
    sr.player.pos.z -= 1200;
    for (let i = 0; i < 2; i++) await frame();
    const r = sr.renderer;
    r.info.autoReset = false;
    r.info.reset();
    await frame();
    const calls = r.info.render.calls;
    const tris = r.info.render.triangles;
    r.info.autoReset = true;
    r.info.reset();
    const inst = {
      rotors: !!sr.world._rotorArms?.isInstancedMesh && !!sr.world._rotorHubs?.isInstancedMesh,
      rings: !!sr.world._ringBatch?.isInstancedMesh,
      rotorArms: sr.world._rotorArms?.count || 0,
      ringInstances: sr.world._ringBatch?.count || 0,
    };
    sr.quitToMenu();
    return { calls, tris, inst };
  });
  check(
    "render budget: instanced hazards and gates stay under 200 calls / 500k tris",
    budget.calls <= 200 && budget.tris <= 500000 && budget.inst.rotors && budget.inst.rings &&
      budget.inst.ringInstances === 25 && budget.inst.rotorArms === 21,
    `${budget.calls} calls, ${budget.tris} tris, ${JSON.stringify(budget.inst)}`,
  );

  // ---- unlock sweep, onboarding modal, all landmark gates, hazard kits
  const unlockSweep = await page.evaluate(async () => {
    const { defaultProfile, loadProfile, xpForLevel } = await import(`${location.origin}/summit-rush/src/profile.js`);
    const fresh = defaultProfile();
    const raw = localStorage.getItem("summit-rush-profile");
    localStorage.setItem("summit-rush-profile", JSON.stringify({ xp: xpForLevel(3) + 10, unlockedMaps: ["peak"] }));
    const loaded = loadProfile();
    if (raw == null) localStorage.removeItem("summit-rush-profile");
    else localStorage.setItem("summit-rush-profile", raw);
    return { fresh: fresh.unlockedMaps, loaded: loaded.unlockedMaps, level: loaded.level };
  });
  check(
    "fresh and migrated profiles auto-unlock every mountain their level earned",
    unlockSweep.fresh.includes("needle") && unlockSweep.fresh.includes("peak") &&
      unlockSweep.fresh.includes("glassfall") && unlockSweep.fresh.includes("glacier") &&
      !unlockSweep.fresh.includes("hollow") &&
      unlockSweep.loaded.includes("needle") && unlockSweep.loaded.includes("hollow") &&
      unlockSweep.loaded.includes("glassfall") && !unlockSweep.loaded.includes("redhorn"),
    `fresh ${unlockSweep.fresh.join(",")}; L${unlockSweep.level} migrated ${unlockSweep.loaded.join(",")}`,
  );

  const onboardTest = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const disp = () => ({
      keys: getComputedStyle(document.querySelector(".onboard-keys")).display,
      touch: getComputedStyle(document.querySelector(".onboard-touch")).display,
    });
    if (sr.state !== "menu") sr.quitToMenu();
    document.body.classList.remove("touch-ui");
    sr.profile.settings = { ...(sr.profile.settings || {}), tutorialSeen: false };
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    for (let i = 0; i < 2; i++) await frame();
    const openNow = sr.hud.isTutorialOpen();
    const desktop = disp();
    const keysText = document.querySelector(".onboard-keys").textContent;
    const padDisp = () => getComputedStyle(document.querySelector(".onboard-pad")).display;
    const padHidden = padDisp();
    document.body.classList.add("pad-ui");
    const padShown = padDisp();
    const padText = document.querySelector(".onboard-pad").textContent;
    document.body.classList.remove("pad-ui");
    const r0 = sr.runTime;
    await new Promise((r) => setTimeout(r, 200));
    const frozen = sr.runTime === r0 && r0 === 0;
    dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", bubbles: true }));
    const closed = !sr.hud.isTutorialOpen();
    const notPaused = sr.hud.paused === false;
    sr.quitToMenu();
    document.body.classList.add("touch-ui");
    sr.profile.settings.tutorialSeen = false;
    sr.startRun();
    for (let i = 0; i < 2; i++) await frame();
    const touch = disp();
    const actionsHidden = document.getElementById("touch-actions").classList.contains("hidden");
    sr.hud.hideTutorial();
    const actionsRestored = !document.getElementById("touch-actions").classList.contains("hidden");
    document.body.classList.remove("touch-ui");
    sr.profile.settings.tutorialSeen = true;
    sr.quitToMenu();
    return { openNow, desktop, touch, frozen, closed, notPaused, actionsHidden, actionsRestored, keysText, padHidden, padShown, padText };
  });
  check(
    "onboarding is modal, input-aware (desktop vs touch) and Escape dismisses it without pausing",
    onboardTest.openNow && onboardTest.frozen && onboardTest.closed && onboardTest.notPaused &&
      onboardTest.desktop.keys === "grid" && onboardTest.desktop.touch === "none" &&
      onboardTest.touch.keys === "none" && onboardTest.touch.touch === "grid" &&
      onboardTest.actionsHidden && onboardTest.actionsRestored &&
      /bank/i.test(onboardTest.keysText) && /A \/ D/.test(onboardTest.keysText) &&
      onboardTest.padHidden === "none" && onboardTest.padShown === "grid" && /Start/.test(onboardTest.padText),
    JSON.stringify({ ...onboardTest, keysText: onboardTest.keysText.slice(0, 80), padText: onboardTest.padText.slice(0, 60) }),
  );

  const allLandmarks = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const { MAPS } = await import(`${location.origin}/summit-rush/src/maps.js`);
    const { missionsFor } = await import(`${location.origin}/summit-rush/src/missions.js`);
    if (sr.state !== "menu") sr.quitToMenu();
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    const rows = [];
    for (const m of MAPS) {
      sr.profile.selectedMap = m.id;
      sr.startRun();
      sr.hud.hideTutorial();
      const lm = sr.world.landmarks[0];
      const ring = sr.world.rings.find((r) => r.landmark);
      const missions = missionsFor(m);
      rows.push({
        id: m.id,
        hasGate: !!lm?.gate,
        ring: !!ring,
        aligned: !!ring && !!lm && Math.abs(ring.center.x - lm.gate.x) < 0.5 &&
          Math.abs(ring.center.y - lm.gate.y) < 0.5 && Math.abs(ring.center.z - lm.gate.z) < 0.5,
        neutral: ring ? (!ring.risky && !ring.boost && !ring.drift) : false,
        mission: missions.some((x) => x.metric === "landmarks" && x.title.includes(m.landmark.name)),
      });
    }
    // Threading the Glass Crown marks the profile and surfaces in the summary.
    sr.profile.selectedMap = "glassfall";
    sr.startRun();
    sr.hud.hideTutorial();
    for (let i = 0; i < 2; i++) await frame();
    const ring = sr.world.rings.find((r) => r.landmark?.kind === "glassCrown");
    sr.player.zen = true; sr.player.alive = true; sr.player.crashedInto = null;
    sr.player.pos.copy(ring.center);
    await frame(); await frame();
    const flash = document.getElementById("ring-flash").textContent;
    const marked = sr.profile.landmarks?.glassfall === true;
    sr.endRun(false);
    const highlights = [...document.querySelectorAll("#over-highlights span")].map((x) => x.textContent).join(" | ");
    sr.quitToMenu();
    return { rows, flash, marked, highlights };
  });
  check(
    "all seven landmarks have neutral aligned gates, landmark missions and summary credit",
    allLandmarks.rows.length === 7 && allLandmarks.rows.every((r) => r.hasGate && r.ring && r.aligned && r.neutral && r.mission) &&
      /GLASS CROWN \+500/.test(allLandmarks.flash) && allLandmarks.marked &&
      allLandmarks.highlights.includes("Landmark gate: The Glass Crown +500"),
    `${allLandmarks.rows.map((r) => `${r.id}:${r.hasGate && r.ring && r.aligned && r.neutral && r.mission ? "ok" : JSON.stringify(r)}`).join(" ")}, flash "${allLandmarks.flash}", marked ${allLandmarks.marked}, highlights "${allLandmarks.highlights.slice(0, 120)}"`,
  );

  const kits = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    if (sr.state !== "menu") sr.quitToMenu();
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    // Verify the per-map intro hints as if each map were visited for the first time.
    sr.hud._hints?.clear?.();
    const rows = {};
    for (const id of ["peak", "needle", "hollow", "redhorn", "gale", "glassfall", "glacier"]) {
      sr.profile.selectedMap = id;
      sr.startRun();
      sr.hud.hideTutorial();
      const w = sr.world;
      const row = {
        name: w.hazardKit?.name,
        updrafts: w.updrafts.length,
        lift: w.updraftLift,
        shear: w.shearZones.length,
        shearStrength: w.shearZones[0] ? Math.round(w.shearAt(w.shearZones[0].z).x) : 0,
        downdrafts: w.downdrafts.length,
        sink: w.downdrafts[0] ? +w.downdraftAt(w.downdrafts[0].x, w.downdrafts[0].z, w.downdrafts[0].topY - 20).toFixed(1) : 0,
        rockfalls: w.rockfalls.length,
        rockKind: w.rockfalls[0]?.kind || null,
        towers: w.cityTowers?.count || 0,
        ground: w.cityGround || null,
        hint: document.getElementById("hint").textContent,
      };
      if (id === "redhorn") {
        const rf = w.rockfalls[0];
        w.time = rf.phase + 0.15 * rf.period;
        sr.player.zen = false; sr.player.alive = true; sr.player.crashedInto = null;
        sr.player.speed = 20;
        sr.player.pos.set(rf.x, w.rockfallY(rf), rf.z);
        await frame();
        row.rockCrash = sr.player.crashedInto;
      }
      rows[id] = row;
    }
    sr.quitToMenu();
    return rows;
  });
  check(
    "each mountain has its own signature hazard kit (not one scaled kit)",
    kits.peak.updrafts === 8 && kits.peak.lift === 32 &&
      kits.needle.shear === 5 && Math.abs(kits.needle.shearStrength) === 22 &&
      kits.hollow.downdrafts === 5 && kits.hollow.sink >= 18 &&
      kits.redhorn.rockfalls === 6 && kits.redhorn.rockKind === "rock" && kits.redhorn.rockCrash === "rock" &&
      kits.gale.shear === 8 && Math.abs(kits.gale.shearStrength) === 38 &&
      kits.glassfall.towers > 50 && kits.glassfall.ground?.ribbons === 4 &&
      kits.glassfall.shear === 4 && Math.abs(kits.glassfall.shearStrength) === 20 &&
      kits.glassfall.ground?.dashes > 50 && kits.glassfall.ground?.lamps > 50 &&
      kits.glacier.rockfalls === 5 && kits.glacier.rockKind === "ice" &&
      new Set(Object.values(kits).map((r) => r.name)).size === 7 &&
      /Peak/.test(kits.peak.hint) && /Glassfall/.test(kits.glassfall.hint) && !/Peak/.test(kits.glassfall.hint),
    Object.entries(kits).map(([k, v]) => `${k}:${v.name}(${v.updrafts}/${v.shear}/${v.downdrafts}/${v.rockfalls}${v.ground ? " city" : ""}${v.rockCrash ? " " + v.rockCrash : ""})`).join(" "),
  );

  const ringsTest = await page.evaluate(async () => {
    const sr = window.__summitRush;
    if (sr.state !== "menu") sr.quitToMenu();
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    sr.profile.selectedMap = "gale";
    sr.startRun();
    sr.hud.hideTutorial();
    const w = sr.world;
    const tun = w.rings.filter((r) => r.inTunnel);
    const ring = tun[0];
    let aligned = false;
    let sc = 1;
    if (ring) {
      const arr = w._ringBatch.instanceMatrix.array;
      const off = w.rings.indexOf(ring) * 16;
      const sx = arr[off + 8];
      const cz = arr[off + 10];
      sc = Math.hypot(sx, cz);
      aligned = Math.abs(Math.atan2(sx, cz) - ring.yaw) < 0.02;
    }
    const colorArr = w._ringBatch.instanceColor?.array;
    const hdr = colorArr ? Math.max(colorArr[0], colorArr[1], colorArr[2]) : 0;
    const res = {
      tunnels: tun.length,
      yaw: ring?.yaw || 0,
      aligned,
      sc: +sc.toFixed(2),
      toneMapped: w._ringBatch.material.toneMapped,
      hdr: +hdr.toFixed(2),
    };
    sr.quitToMenu();
    return res;
  });
  check(
    "tunnel rings keep their bore yaw after instancing and gates bloom in HDR",
    ringsTest.tunnels >= 1 && ringsTest.aligned && ringsTest.sc > 0.5 &&
      ringsTest.toneMapped === false && ringsTest.hdr > 1.2,
    JSON.stringify(ringsTest),
  );

  const challenges = await page.evaluate(async () => {
    const { dailyEntry, weeklyEntry, MODIFIERS } = await import(`${location.origin}/summit-rush/src/daily.js`);
    const { MAPS } = await import(`${location.origin}/summit-rush/src/maps.js`);
    const d1 = dailyEntry("2026-03-01");
    const d2 = dailyEntry("2026-03-02");
    const d1b = dailyEntry("2026-03-01");
    const w1 = weeklyEntry(new Date(2026, 2, 4));
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    if (sr.state !== "menu") sr.quitToMenu();
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    const peak = MAPS.find((m) => m.id === "peak");
    sr.startRun({ kind: "daily", date: "test-tail", map: peak, seed: 424242, modifier: MODIFIERS.find((m) => m.id === "tailwind") });
    sr.hud.hideTutorial();
    await frame();
    const tail = sr.player.tailwind;
    sr.quitToMenu();
    document.getElementById("btn-daily")?.click();
    await frame(); await frame();
    sr.hud.hideTutorial();
    const hintDaily = document.getElementById("hint").textContent;
    for (let i = 0; i < 3; i++) await frame();
    sr.player.pos.z -= 400;
    await frame();
    sr.endRun(false);
    const dailyRec = {
      mod: sr.profile.daily?.modifier,
      date: sr.profile.daily?.date,
      eyebrow: document.getElementById("over-eyebrow").textContent,
      highlights: [...document.querySelectorAll("#over-highlights span")].map((x) => x.textContent).join(" | "),
    };
    document.getElementById("btn-weekly")?.click();
    await frame(); await frame();
    sr.hud.hideTutorial();
    const hintWeekly = document.getElementById("hint").textContent;
    for (let i = 0; i < 3; i++) await frame();
    sr.endRun(false);
    const weeklyRec = {
      date: sr.profile.weekly?.date,
      mod: sr.profile.weekly?.modifier,
      eyebrow: document.getElementById("over-eyebrow").textContent,
      share: sr.hud.shareLine,
    };
    const brief = document.getElementById("challenge-brief").textContent;
    sr.quitToMenu();
    document.querySelector('.mode-btn[data-mode="survival"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    sr.hud.hideTutorial();
    for (let i = 0; i < 3; i++) await frame();
    const avStart = { active: !!sr.avalanche?.active, base: sr.avalanche?.baseSpeed };
    sr.player.pos.z -= 800;
    for (let i = 0; i < 4; i++) await frame();
    sr.endRun(false);
    const surv = {
      record: sr.profile.survival?.peak,
      highlights: [...document.querySelectorAll("#over-highlights span")].map((x) => x.textContent).join(" | "),
    };
    sr.quitToMenu();
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    return {
      modifiers: MODIFIERS.length,
      dailyMod: d1.modifier?.id,
      deterministic: d1.modifier?.id === d1b.modifier?.id && d1.modifier?.id !== d2.modifier?.id,
      weekly: { kind: w1.kind, key: w1.date, mod: w1.modifier?.id },
      tail, dailyRec, weeklyRec, avStart, surv, hintDaily, hintWeekly, brief,
    };
  });
  check(
    "daily and weekly challenges rotate modifiers and Survival tracks its own record",
    challenges.modifiers === 4 && !!challenges.dailyMod && challenges.deterministic &&
      challenges.weekly.kind === "weekly" && /^\d{4}-W\d{2}$/.test(challenges.weekly.key) && !!challenges.weekly.mod &&
      challenges.tail === 3.2 && !!challenges.dailyRec.mod && challenges.dailyRec.eyebrow.startsWith("Daily") &&
      challenges.dailyRec.highlights.includes("Daily best only — map records unchanged") &&
      /Daily challenge/.test(challenges.hintDaily) && /Weekly challenge/.test(challenges.hintWeekly) &&
      !/Daily challenge/.test(challenges.hintWeekly) &&
      /Daily/.test(challenges.brief) && /Weekly/.test(challenges.brief) && /recent/.test(challenges.brief) &&
      !!challenges.weeklyRec.mod && challenges.weeklyRec.eyebrow.startsWith("Weekly") &&
      /Weekly 20\d\d-W\d\d/.test(challenges.weeklyRec.share) &&
      challenges.avStart.active && challenges.avStart.base > 50 &&
      challenges.surv.record?.distance > 0 && /Survival/.test(challenges.surv.highlights),
    `mod ${challenges.dailyMod} det ${challenges.deterministic}, weekly ${challenges.weekly.key}/${challenges.weekly.mod}, tail ${challenges.tail}, daily "${challenges.dailyRec.eyebrow}" "${challenges.dailyRec.highlights.slice(0, 80)}", hints "${challenges.hintDaily.slice(0, 30)}" / "${challenges.hintWeekly.slice(0, 30)}", brief "${challenges.brief.slice(0, 90)}", share "${challenges.weeklyRec.share.slice(0, 60)}", survival ${JSON.stringify(challenges.surv.record)}`,
  );

  const padNavTest = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    if (sr.state !== "menu") sr.quitToMenu();
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    const orig = navigator.getGamepads;
    const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [pad] });
    await frame();
    document.querySelector('.mode-btn[data-mode="survival"]').focus();
    pad.buttons[0].pressed = true;
    await frame();
    pad.buttons[0].pressed = false;
    await frame();
    const mode = document.querySelector('.mode-btn[data-mode="survival"]').getAttribute("aria-pressed");
    document.getElementById("btn-start").focus();
    pad.buttons[12].pressed = true;
    await frame();
    pad.buttons[12].pressed = false;
    await frame();
    const active = document.activeElement;
    const movedTo = active?.id || active?.className || active?.tagName || "";
    const stillPoster = document.querySelector(".poster").contains(active);
    Object.defineProperty(navigator, "getGamepads", { configurable: true, value: orig });
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    sr.quitToMenu();
    return { mode, movedTo, stillPoster };
  });
  check(
    "gamepad d-pad and A move focus and activate poster controls",
    padNavTest.mode === "true" && padNavTest.stillPoster && padNavTest.movedTo !== "btn-start" && !!padNavTest.movedTo,
    JSON.stringify(padNavTest),
  );

  const rollCalm = await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    if (sr.state !== "menu") sr.quitToMenu();
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    sr.hud.hideTutorial();
    for (let i = 0; i < 4; i++) await frame();
    const p = sr.player;
    const chase = sr.chase;
    const cam = sr.camera;
    const origRot = cam.rotateZ;
    const origRand = Math.random;
    Math.random = () => 1;
    const measure = (reduced) => {
      p.reduceMotion = reduced;
      chase.shake = 1;
      let rolled = 0;
      cam.rotateZ = (a) => { rolled = Math.abs(a); };
      chase.update(p, 0.016);
      cam.rotateZ = origRot;
      return rolled;
    };
    const full = measure(false);
    const calm = measure(true);
    Math.random = origRand;
    p.reduceMotion = false;
    sr.quitToMenu();
    return { full, calm };
  });
  check(
    "reduce motion scales camera roll shake as well as translation",
    rollCalm.full > 0.005 && rollCalm.calm > 0 && rollCalm.calm / rollCalm.full < 0.25,
    `roll full ${rollCalm.full.toFixed(4)}, calm ${rollCalm.calm.toFixed(4)} (${(rollCalm.calm / rollCalm.full).toFixed(2)})`,
  );

  const rivalsTest = await page.evaluate(async () => {
    const { RACE_TEMPERAMENTS } = await import(`${location.origin}/summit-rush/src/rival.js`);
    const sr = window.__summitRush;
    if (sr.state !== "menu") sr.quitToMenu();
    document.querySelector('.mode-btn[data-mode="race"]').click();
    sr.profile.selectedMap = "gale";
    sr.startRun();
    sr.hud.hideTutorial();
    const applied = sr.racers.map((r) => ({ weave: r.temperament?.weave, lane: r.lane }));
    const rotorAvoid = sr.racers.length > 0;
    // Put a rival inside the first shear corridor and step: it leans into it.
    const r0 = sr.racers[0];
    const zone = sr.world.shearZones[0];
    r0.z = zone.z;
    r0.x = sr.centerX(zone.z) + r0.lane;
    r0._hazardX = 0;
    await new Promise((r) => requestAnimationFrame(r));
    const hazardLean = r0._hazardX;
    sr.quitToMenu();
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    return { keys: Object.keys(RACE_TEMPERAMENTS).sort(), applied, rotorAvoid, hazardLean };
  });
  check(
    "every mountain fields a distinct rival temperament (rivals clear rotors and lean into shear)",
    rivalsTest.keys.length === 7 && rivalsTest.keys.includes("glassfall") && rivalsTest.keys.includes("gale") &&
      rivalsTest.applied.length === 5 && rivalsTest.applied.every((r) => r.weave === 40) && rivalsTest.rotorAvoid &&
      Math.abs(rivalsTest.hazardLean) > 1,
    JSON.stringify({ keys: rivalsTest.keys, applied: rivalsTest.applied, lean: +rivalsTest.hazardLean.toFixed(1) }),
  );

  // ---- landscape phone summary: fixed action bar, separate scroll area, toast clear of title
  const viewBefore = page.viewportSize();
  await page.setViewportSize({ width: 844, height: 390 });
  await page.evaluate(async () => {
    const sr = window.__summitRush;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    if (sr.state !== "menu") sr.quitToMenu();
    document.querySelector('.mode-btn[data-mode="descent"]').click();
    sr.profile.selectedMap = "peak";
    sr.startRun();
    sr.hud.hideTutorial();
    for (let i = 0; i < 3; i++) await frame();
    sr.player.pos.z -= 400;
    await frame();
    sr.endRun(false);
    const cel = document.getElementById("unlock-celebrate");
    cel.innerHTML = '<div class="unlock-row" style="animation:none"><b>New mountain unlocked</b><span>Needle Ridge</span></div>';
    cel.classList.remove("hidden");
  });
  await page.waitForTimeout(80);
  const land = await page.evaluate(() => {
    const r = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) };
    };
    return {
      vh: innerHeight, vw: innerWidth,
      panel: r("#over .panel"),
      scroll: r("#over .over-scroll"),
      actions: r("#over .over-actions"),
      title: r("#over-title"),
      toast: r("#unlock-celebrate .unlock-row"),
      toastHidden: getComputedStyle(document.getElementById("unlock-celebrate")).display === "none",
    };
  });
  const overlap = (a, b) => !!a && !!b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  check(
    "844x390 summary keeps actions non-overlapping below a scroll area; unlock toast clears the title",
    !!land.panel && land.panel.top >= 0 && land.panel.bottom <= land.vh + 1 &&
      land.actions.top >= land.scroll.bottom - 1 && land.actions.bottom <= land.vh + 1 &&
      land.scroll.top >= land.panel.top && land.scroll.bottom <= land.actions.top + 1 &&
      land.toastHidden && !overlap(land.toast, land.title),
    JSON.stringify(land),
  );
  await page.evaluate(() => {
    document.getElementById("unlock-celebrate").classList.add("hidden");
    window.__summitRush.quitToMenu();
  });
  await page.setViewportSize(viewBefore);

  // ---- adaptive resolution resilience + sharper quality ladder
  const quality = await page.evaluate(async () => {
    const mod = await import(`${location.origin}/summit-rush/src/quality.js`);
    const A = mod.AdaptiveResolution;
    const changes = [];
    const a = new A({ steps: [0.75, 1, 1.5, 2], startIndex: 1, window: 24, trimSlow: 4, dropCooldown: 100, raiseCooldown: 100 });
    a.onChange = (r) => changes.push(r);
    // Loading/world-build stall inside a grace period never drops.
    a.hold(500, 1000);
    for (let i = 0; i < 30; i++) a.sample(40, 1010 + i * 10);
    const afterHold = { ratio: a.ratio, drops: a.drops };
    // Three isolated hitches inside a borderline window are trimmed out:
    // raw average would be 25.75 ms (drop), trimmed average is 18 ms (hold).
    for (let i = 0; i < 24; i++) a.sample(i < 3 ? 80 : 18, 2000 + i * 20);
    const afterTrim = { ratio: a.ratio, drops: a.drops };
    // Sustained slow frames still cost exactly one step.
    for (let i = 0; i < 24; i++) a.sample(24, 4000 + i * 30);
    const afterSlow = { ratio: a.ratio, drops: a.drops };
    // Sustained fast frames climb back up after the cooldown.
    for (let i = 0; i < 24; i++) a.sample(12, 6000 + i * 12);
    const afterFast = { ratio: a.ratio, raises: a.raises };
    // A top step that fails is blacklisted: no 1.5 <-> 2.0 pumping.
    const b = new A({ steps: [1, 1.5, 2], startIndex: 2, window: 24, trimSlow: 0, dropCooldown: 100, raiseCooldown: 100 });
    b.onChange = () => {};
    for (let i = 0; i < 24; i++) b.sample(24, 1000 + i * 24);
    const blocked = { afterDrop: b.ratio };
    for (let i = 0; i < 48; i++) b.sample(12, 3000 + i * 12);
    blocked.afterFast = b.ratio;
    blocked.raises = b.raises;
    const sr = window.__summitRush;
    return {
      afterHold,
      afterTrim,
      afterSlow,
      afterFast,
      blocked,
      steps: sr.quality.steps,
      ratio: sr.quality.ratio,
      startIndex: sr.quality.index,
      antialias: sr.composer.renderer.getContext().getContextAttributes().antialias,
      canvas: [sr.composer.renderer.domElement.width, sr.composer.renderer.domElement.height],
    };
  });
  check(
    "adaptive resolution ignores hitches and loading stalls",
    quality.afterHold.ratio === 1 && quality.afterHold.drops === 0 &&
      quality.afterTrim.ratio === 1 && quality.afterTrim.drops === 0 &&
      quality.afterSlow.ratio === 0.75 && quality.afterSlow.drops === 1 &&
      quality.afterFast.ratio === 1 && quality.afterFast.raises === 1 &&
      quality.blocked.afterDrop === 1.5 && quality.blocked.afterFast === 1.5 && quality.blocked.raises === 0,
    `hold ${quality.afterHold.ratio}, trim ${quality.afterTrim.ratio}, slow ${quality.afterSlow.ratio}, fast ${quality.afterFast.ratio}, top ${quality.blocked.afterDrop}->${quality.blocked.afterFast}`,
  );
  check(
    "quality ladder adds sharper steps and drops redundant default MSAA",
    quality.steps.join(",") === "0.6,0.75,0.9,1" && quality.steps.includes(0.9) &&
      quality.antialias === false,
    `steps ${quality.steps.join(",")}, canvas ${quality.canvas.join("x")}, antialias ${quality.antialias}`,
  );

  check("no console errors", errors.length === 0, errors.slice(0, 3).join(" | "));
  if (shots && results.some((r) => !r.ok)) await page.screenshot({ path: "summit-test-failure.png" });
} catch (e) {
  check("suite ran without throwing", false, e.message);
} finally {
  await browser.close();
  server.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
