#!/usr/bin/env node
// Gloamvault headless-browser smoke test.
//
// Boots the built app in headless Chrome over the DevTools protocol and plays
// a complete run for every class: start a run, move, enter combat, take
// damage, clear the room, claim an upgrade, pause/resume, kill the boss,
// descend, die, and return to the menu. Any page error or console error fails
// the test.
//
// Usage, from the repo root:
//   bash scripts/build.sh
//   node apps/gloamvault/test/smoke.mjs
//
// Requirements: Node 22+ (global WebSocket), Google Chrome, python3.
// Env: CHROME_PATH, CHROME_FLAGS, HEADFUL=1.

import { existsSync, mkdirSync, writeFileSync, appendFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CHROME_PATH,
  connectCdp,
  launchChrome,
  sleep,
  startServer,
} from "./cdp.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const DIST = path.join(ROOT, "dist");
const TMP = path.join(ROOT, ".tmp");
const RUN_DIR = path.join(
  TMP,
  `smoke-${new Date().toISOString().replace(/[:.]/g, "-")}`,
);
const LOG_FILE = path.join(RUN_DIR, "smoke.log");

let logFileReady = false;
function log(line = "") {
  console.log(line);
  if (!logFileReady) return;
  appendFileSync(LOG_FILE, `${line}\n`);
}
function logStep(ok, name, detail = "") {
  log(`  ${ok ? "✓" : "✗"} ${name}${detail ? ` - ${detail}` : ""}`);
}

// ---------------------------------------------------------------------------
// Page-side expressions
// ---------------------------------------------------------------------------

// Snapshot of the live Game scene, safe to evaluate at any moment.
const STATE = `(() => {
  const g = window.__gloam;
  const s = g && g.game && g.game.scene ? g.game.scene.getScene("Game") : null;
  if (!s || !s.scene.isActive()) return { active: false };
  return {
    active: true,
    classId: s.classId,
    floor: s.dungeonFloor,
    room: s.currentRoom ? s.currentRoom.key : null,
    roomType: s.currentRoom ? s.currentRoom.type : null,
    cleared: !!s.roomCleared,
    enemies: s.enemies.filter((e) => !e.dead).length,
    hp: Math.round(s.player.stats.hp),
    maxHp: Math.round(s.player.stats.maxHp),
    paused: !!s.uiPaused,
    pauseReason: s.pauseReason,
    over: !!s.over,
    dying: !!s.dying,
    boss: s.boss ? { hp: Math.round(s.boss.hp), maxHp: s.boss.maxHp } : null,
    kills: s.run.kills,
    attacks: s.player.attackCount,
    upgrades: Object.values(s.player.upgradeCounts).reduce((a, b) => a + b, 0),
    fps: Math.round(g.game.loop.actualFps),
  };
})()`;

// Pick a door leading to a fight (combat first, then elite). Null if none.
const PICK_FIGHT_DOOR = `(() => {
  const s = window.__gloam.game.scene.getScene("Game");
  const deltas = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
  const doors = Object.keys(s.currentRoom.doors);
  for (const want of ["combat", "elite"]) {
    for (const dir of doors) {
      const [dx, dy] = deltas[dir];
      const room = s.dungeon.rooms.get((s.currentRoom.x + dx) + "," + (s.currentRoom.y + dy));
      if (room && room.type === want) return { dir, type: room.type };
    }
  }
  return null;
})()`;

// Fallback: jump straight into a fresh combat room (same loadRoom path a
// door uses).
const LOAD_COMBAT_ROOM = `(() => {
  const s = window.__gloam.game.scene.getScene("Game");
  const room = [...s.dungeon.rooms.values()].find((r) => r.type === "combat" && !r.visited);
  if (!room) return null;
  s.loadRoom(room, null, true);
  return room.key;
})()`;

const HEAL = (fraction) =>
  `(() => { const s = window.__gloam.game.scene.getScene("Game"); s.player.heal(s.player.stats.maxHp * ${fraction}); })()`;

// ---------------------------------------------------------------------------
// Driver helpers
// ---------------------------------------------------------------------------

const visibleExpr = (selector) => `(() => {
  const el = document.querySelector(${JSON.stringify(selector)});
  return !!el && !el.classList.contains("is-hidden");
})()`;

const getState = (cdp) => cdp.evaluate(STATE);
const isVisible = (cdp, selector) => cdp.evaluate(visibleExpr(selector));
const waitVisible = (cdp, selector, timeout = 5000) =>
  cdp.waitUntil(visibleExpr(selector), { timeout, label: `visible ${selector}` });
const waitHidden = (cdp, selector, timeout = 5000) =>
  cdp.waitUntil(`!(${visibleExpr(selector)})`, { timeout, label: `hidden ${selector}` });

async function waitState(cdp, check, { timeout = 15000, interval = 100, label = "state" } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    last = await getState(cdp);
    if (last.active && check(last)) return last;
    await sleep(interval);
  }
  throw new Error(`timed out waiting for ${label} (last state: ${JSON.stringify(last)})`);
}

// Runs one named step, records pass/fail on the class report and rethrows.
async function step(cls, name, fn) {
  const started = Date.now();
  try {
    const value = await fn();
    cls.steps.push({ name, ok: true, ms: Date.now() - started });
    logStep(true, name, `${Date.now() - started}ms`);
    return value;
  } catch (err) {
    cls.steps.push({
      name,
      ok: false,
      ms: Date.now() - started,
      error: String(err?.message ?? err),
    });
    logStep(false, name, String(err?.message ?? err));
    throw err;
  }
}

const fail = (message) => {
  throw new Error(message);
};

const waitExit = (proc, ms = 3000) =>
  new Promise((resolve) => {
    if (proc.exitCode !== null) return resolve();
    const timer = setTimeout(resolve, ms);
    proc.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });

async function removeWithRetries(dir) {
  for (let i = 0; i < 20; i++) {
    try {
      rmSync(dir, { recursive: true, force: true });
      return;
    } catch {
      await sleep(100); // Chrome may still be flushing its profile
    }
  }
}

// ---------------------------------------------------------------------------
// One class, one complete run
// ---------------------------------------------------------------------------

async function runClass(cdp, classId, screensDir, report) {
  log(`\n[${classId}]`);
  const cls = {
    classId,
    steps: [],
    fps: [],
    heals: 0,
    forcedDamage: false,
    bossBolts: 0,
  };
  report.classes.push(cls);

  try {
    await step(cls, "menu → class select", async () => {
      await waitVisible(cdp, "#screen-menu");
      await cdp.click("#btn-play");
      await waitVisible(cdp, "#screen-class");
    });

    await step(cls, `start a run as ${classId}`, async () => {
      await cdp.click(`.class-card[data-class="${classId}"]`);
      await waitVisible(cdp, "#hud");
      const s = await waitState(
        cdp,
        (x) => x.classId === classId && x.roomType === "start",
        { label: "run start" },
      );
      cls.startHp = s.maxHp;
    });

    await step(cls, "move with the keyboard", async () => {
      const pos = `(() => { const s = window.__gloam.game.scene.getScene("Game"); return { x: s.player.x, y: s.player.y }; })()`;
      await sleep(400); // let the first frames settle after scene start
      const before = await cdp.evaluate(pos);
      await cdp.keyDown("ArrowRight");
      let after = before;
      try {
        const deadline = Date.now() + 4000;
        while (Date.now() < deadline) {
          after = await cdp.evaluate(pos);
          if (after.x - before.x > 20) break;
          await sleep(100);
        }
      } finally {
        await cdp.keyUp("ArrowRight");
      }
      if (after.x - before.x <= 20) {
        fail(`player did not move (x ${before.x.toFixed(1)} → ${after.x.toFixed(1)})`);
      }
    });

    await step(cls, "enter a combat room", async () => {
      const prev = await getState(cdp);
      const picked = await cdp.evaluate(PICK_FIGHT_DOOR);
      if (picked) {
        await cdp.evaluate(
          `window.__gloam.game.scene.getScene("Game").goThroughDoor(${JSON.stringify(picked.dir)})`,
        );
        log(`    through the ${picked.dir} door into a ${picked.type} room`);
      } else {
        const key = await cdp.evaluate(LOAD_COMBAT_ROOM);
        if (!key) fail("no combat room in the dungeon");
        log(`    no fight next door, loaded combat room ${key}`);
      }
      await waitState(cdp, (s) => s.room !== prev.room, {
        timeout: 10000,
        label: "room change",
      });
    });

    await step(cls, "enter combat", async () => {
      await waitState(cdp, (s) => s.enemies > 0, {
        timeout: 15000,
        label: "enemies spawn",
      });
      await cdp.screenshot(path.join(screensDir, `${classId}-combat.png`));
    });

    await step(cls, "take damage", async () => {
      const started = Date.now();
      const deadline = started + 12000;
      let s;
      let nudged = false;
      while (Date.now() < deadline) {
        s = await getState(cdp);
        if (s.hp < s.maxHp) {
          cls.damageTaken = s.maxHp - s.hp;
          cls.damageSource = nudged ? "contact after reposition" : "natural";
          return;
        }
        if (s.cleared || s.over) break;
        // Auto-attack can clear a room before anything touches us. Walk the
        // player onto the nearest foe so the real contact path
        // (overlap → touchPlayer → takeDamage) is exercised.
        if (!nudged && Date.now() - started > 900) {
          nudged = await cdp.evaluate(
            `(() => { const s = window.__gloam.game.scene.getScene("Game"); const e = s.enemies.find((x) => !x.dead); if (!e) return false; s.player.sprite.body.reset(e.x, e.y); return true; })()`,
          );
        }
        await sleep(120);
      }
      // Keep the flow deterministic: if the fight ended before anything hit
      // us, take one scripted hit so the damage path is still exercised.
      await cdp.evaluate(
        `(() => { const s = window.__gloam.game.scene.getScene("Game"); s.player.invulnUntil = 0; s.player.takeDamage(5); })()`,
      );
      cls.forcedDamage = true;
      cls.damageSource = "scripted";
      cls.damageTaken = 5;
    });

    await step(cls, "clear the room", async () => {
      const deadline = Date.now() + 60000;
      const started = Date.now();
      let lastRescue = started;
      let s;
      while (Date.now() < deadline) {
        s = await getState(cdp);
        cls.fps.push(s.fps);
        if (s.hp / s.maxHp < 0.4) {
          // Harness stabiliser: keep the run alive so later steps (boss,
          // descend, death) can run. Real difficulty is recorded in
          // docs/gloamvault/balance.md.
          await cdp.evaluate(HEAL(0.5));
          cls.heals++;
        }
        if (s.over || s.dying) fail(`player died in the first combat room (floor ${s.floor})`);
        if (s.cleared) {
          if (!s.attacks) fail("auto-attack never fired");
          return;
        }
        // Anti-flake rescue: a bot that stands still can never catch a kiting
        // enemy or path around an obstacle. After 12s, bring the remaining
        // enemy into melee so the real attack/death code is still exercised.
        if (Date.now() - lastRescue > 12000) {
          lastRescue = Date.now();
          const moved = await cdp.evaluate(`(() => {
            const sc = window.__gloam.game.scene.getScene("Game");
            const e = sc.enemies.find((x) => !x.dead);
            if (!e) return null;
            e.sprite.body.reset(sc.player.x + 48, sc.player.y);
            return e.def.id;
          })()`);
          log(`    rescue: pulled ${moved ?? "nothing"} into melee range`);
        }
        await sleep(150);
      }
      fail(`room not cleared in 60s (last state: ${JSON.stringify(s)})`);
    });

    await step(cls, "claim an upgrade", async () => {
      await waitVisible(cdp, "#screen-upgrades", 8000);
      const offers = await cdp.evaluate(
        `document.querySelectorAll("#upgrade-cards [data-upgrade]").length`,
      );
      if (!offers) fail("no upgrade cards rendered");
      cls.upgradeOffers = offers;
      await cdp.click("#upgrade-cards [data-upgrade]");
      await waitHidden(cdp, "#screen-upgrades");
      await waitState(cdp, (s) => !s.paused, { label: "run resumed after upgrade" });
      const s = await getState(cdp);
      if (!s.upgrades) fail("the picked upgrade was not applied to the player");
    });

    await step(cls, "pause and resume (ESC + button)", async () => {
      await cdp.press("Escape");
      await waitVisible(cdp, "#screen-pause", 4000);
      const s = await getState(cdp);
      if (!s.paused || s.pauseReason !== "pause") {
        fail(`expected a pause, got ${JSON.stringify({ paused: s.paused, reason: s.pauseReason })}`);
      }
      await cdp.click("#btn-resume");
      await waitHidden(cdp, "#screen-pause");
      await waitState(cdp, (x) => !x.paused, { label: "resumed" });
    });

    await step(cls, "pause and resume (P key)", async () => {
      await cdp.press("KeyP");
      await waitVisible(cdp, "#screen-pause", 4000);
      await cdp.press("KeyP");
      await waitHidden(cdp, "#screen-pause");
      await waitState(cdp, (x) => !x.paused, { label: "resumed" });
    });

    await step(cls, "kill the boss", async () => {
      await cdp.evaluate(
        `(() => { const s = window.__gloam.game.scene.getScene("Game"); s.loadRoom(s.dungeon.boss, null, true); })()`,
      );
      await waitState(cdp, (s) => s.boss !== null, {
        timeout: 12000,
        label: "boss spawn",
      });
      // Let the Sentinel act for a few seconds so its attacks are exercised,
      // while keeping the player alive.
      const until = Date.now() + 3500;
      while (Date.now() < until) {
        const s = await getState(cdp);
        cls.fps.push(s.fps);
        if (s.hp / s.maxHp < 0.5) {
          await cdp.evaluate(HEAL(0.6));
          cls.heals++;
        }
        await sleep(200);
      }
      cls.bossBolts = await cdp.evaluate(
        `(() => { const s = window.__gloam.game.scene.getScene("Game"); return s.enemyBolts.countActive(true); })()`,
      );
      await cdp.screenshot(path.join(screensDir, `${classId}-boss.png`));
      await cdp.evaluate(
        `(() => { const s = window.__gloam.game.scene.getScene("Game"); s.player.invulnUntil = 0; s.player.heal(s.player.stats.maxHp); s.damageEnemy(s.boss, s.boss.maxHp + 50); })()`,
      );
      await waitVisible(cdp, "#screen-descend", 8000);
    });

    await step(cls, "descend to floor 2", async () => {
      await cdp.click("#btn-descend");
      await waitState(cdp, (s) => s.floor === 2 && s.roomType === "start", {
        timeout: 10000,
        label: "floor 2 start room",
      });
    });

    await step(cls, "die and return to the menu", async () => {
      await cdp.evaluate(
        `(() => { const s = window.__gloam.game.scene.getScene("Game"); s.player.invulnUntil = 0; s.player.takeDamage(1e6); })()`,
      );
      await waitVisible(cdp, "#screen-over", 8000);
      await cdp.screenshot(path.join(screensDir, `${classId}-over.png`));
      const raw = await cdp.evaluate(`localStorage.getItem("gloamvault.save.v1")`);
      const save = JSON.parse(raw);
      if ((save.runs ?? 0) < 1) fail("run was not banked in the save");
      if ((save.bestFloor ?? 0) < 2) fail(`best floor not recorded (${save.bestFloor})`);
      await cdp.click("#btn-to-menu");
      await waitVisible(cdp, "#screen-menu");
      if (await isVisible(cdp, "#hud")) fail("HUD still visible on the menu");
    });
  } catch {
    // The step helper already recorded the failure; reset the app so the
    // next class starts from a clean menu instead of a half-played run.
    cls.failed = true;
    await cdp.navigate(report.url).catch(() => {});
    await waitVisible(cdp, "#screen-menu", 15000).catch(() => {});
  }

  const fps = cls.fps.filter((n) => n > 0);
  cls.fpsSummary = fps.length
    ? {
        min: Math.min(...fps),
        avg: Math.round(fps.reduce((a, b) => a + b, 0) / fps.length),
        samples: fps.length,
      }
    : null;
  log(
    `  fps: ${cls.fpsSummary ? `${cls.fpsSummary.avg} avg / ${cls.fpsSummary.min} min` : "n/a"}` +
      ` · heals: ${cls.heals} · damage seen: ${cls.damageTaken ?? 0} (${cls.damageSource ?? "none"})` +
      ` · boss shots: ${cls.bossBolts}`,
  );
  return cls;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  mkdirSync(RUN_DIR, { recursive: true });
  logFileReady = true;
  appendFileSync(LOG_FILE, "");

  const report = {
    startedAt: new Date().toISOString(),
    headless: process.env.HEADFUL !== "1",
    classes: [],
    pageErrors: [],
    consoleWarnings: [],
    ok: false,
  };

  if (!existsSync(path.join(DIST, "gloamvault", "index.html"))) {
    log(`✗ ${DIST}/gloamvault/index.html is missing - run: bash scripts/build.sh`);
    process.exitCode = 1;
    return;
  }
  if (!existsSync(CHROME_PATH)) {
    log(`✗ Chrome not found at ${CHROME_PATH} - set CHROME_PATH`);
    process.exitCode = 1;
    return;
  }

  log(`Gloamvault smoke test · artifacts in ${path.relative(ROOT, RUN_DIR)}/`);

  let server = null;
  let chrome = null;
  let cdp = null;
  try {
    if (process.env.BASE_URL) {
      report.url = `${process.env.BASE_URL.replace(/\/+$/, "")}/gloamvault/`;
      log(`using existing server: ${report.url}`);
    } else {
      server = await startServer(DIST, { log });
      report.url = `${server.base}/gloamvault/`;
    }

    const headless = process.env.HEADFUL !== "1";
    chrome = await launchChrome({
      profileDir: path.join(RUN_DIR, "chrome-profile"),
      headless,
      log,
    });
    cdp = await connectCdp(chrome.wsUrl);
    await cdp.enable();

    await cdp.navigate(report.url);
    await cdp.waitUntil(
      `typeof window.__gloam === "object" && !!window.__gloam.game`,
      { timeout: 20000, label: "app boot" },
    );
    await waitVisible(cdp, "#screen-menu", 10000);
    const screensDir = path.join(RUN_DIR, "screens");
    mkdirSync(screensDir, { recursive: true });
    await cdp.screenshot(path.join(screensDir, "menu.png"));

    for (const classId of ["warden", "strider", "emberwright"]) {
      const cls = await runClass(cdp, classId, screensDir, report);
      if (cls.failed) report.failed = true;
    }

    report.pageErrors = cdp.errors;
    report.consoleWarnings = cdp.consoleLog.filter((line) => !line.startsWith("[console.error]"));
  } catch (err) {
    log(`\n✗ smoke test aborted: ${err?.stack ?? err}`);
    report.aborted = String(err?.message ?? err);
    process.exitCode = 1;
  } finally {
    if (cdp) {
      report.pageErrors = cdp.errors;
      writeFileSync(
        path.join(RUN_DIR, "console.log"),
        (cdp.consoleLog.join("\n") || "(no console output)") + "\n",
      );
      cdp.close();
    }
    if (chrome) {
      chrome.proc.kill("SIGKILL");
      await waitExit(chrome.proc);
    }
    if (server) server.proc.kill("SIGKILL");
    // The Chrome profile is scratch; the logs and screenshots stay.
    await removeWithRetries(path.join(RUN_DIR, "chrome-profile"));
  }

  const classFailures = report.classes.flatMap((c) =>
    c.steps.filter((s) => !s.ok).map((s) => `${c.classId}: ${s.name} - ${s.error}`),
  );
  const failures = [...classFailures, ...report.pageErrors];
  report.ok = failures.length === 0 && !report.aborted;
  report.finishedAt = new Date().toISOString();
  writeFileSync(path.join(RUN_DIR, "report.json"), JSON.stringify(report, null, 2));

  log("");
  if (report.pageErrors.length) {
    log("Page / console errors:");
    for (const err of report.pageErrors) log(`  - ${err}`);
  }
  log(
    report.ok
      ? `✓ PASS - ${report.classes.length} classes, ${report.classes.reduce((n, c) => n + c.steps.length, 0)} steps`
      : `✗ FAIL - ${failures.length} failure(s)`,
  );
  log(`artifacts: ${path.relative(ROOT, RUN_DIR)}/ (report.json, console.log, screens/)`);
  process.exitCode = report.ok ? 0 : 1;
}

await main();
