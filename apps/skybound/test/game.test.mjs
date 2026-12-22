// SKYBOUND 2.0 — STREET BRAWLER: deterministic simulation tests (SB-057).
// Run with: node --test apps/skybound/test/game.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Z_MIN, Z_MAX, ARENAS, WORLD_W, createGame } from "../game.js";

const DT = 1 / 60;
const NONE = Object.freeze({ mx: 0, mz: 0, strike: false, dash: false });
const inp = (o = {}) => ({ mx: 0, mz: 0, strike: false, dash: false, ...o });
const EPS = 1e-6;

const ALLOWED_EVENTS = new Set([
  "swing", "hit", "hurt", "dash", "spawn", "throw", "bottleHit", "bottleBreak", "ko",
  "waveClear", "arenaClear", "go", "arenaStart", "bossIntro", "bossWindup", "bossSlam",
  "bossChargeStart", "bossWallHit", "bossPhase", "bossDown", "win", "lose",
]);

function step(game, n = 1, input = NONE) {
  for (let i = 0; i < n; i++) {
    game.update(DT, typeof input === "function" ? input(game, i) : input);
  }
}

function resetInput(game) {
  game._prevStrike = false;
  game._prevDash = false;
  game._strikePressed = false;
  game._dashPressed = false;
}

// Freezes enemies in spawn so movement / dodge tests are not disturbed.
function freezeEnemies(g) {
  for (const e of g.enemies) {
    if (e.state !== "dead") {
      e.state = "spawn";
      e.stateT = 0;
    }
  }
}

// Plays one existing enemy (arena 0's first grunt) into another kind at a fixed spot.
function soloEnemy(game, kind, x, z, hpOverride) {
  step(game, 30); // spawn-in finishes
  const e = game.enemies[0];
  game.enemies.splice(1);
  const hp = hpOverride ?? { grunt: 100, thrower: 70, bruiser: 160 }[kind];
  e.kind = kind;
  e.hp = hp;
  e.maxHp = hp;
  e.x = x;
  e.z = z;
  e.alt = 0;
  e.altV = 0;
  e.vx = 0;
  e.knockVx = 0;
  e.phase = 1;
  e.bossMove = null;
  e.state = "chase";
  e.stateT = 0;
  e.attackCooldown = 0;
  e.staggerT = 0;
  e.staggerLock = 0;
  e.facing = x >= game.hero.x ? -1 : 1;
  game.drainEvents();
  resetInput(game);
  return e;
}

// ---------------------------------------------------------------------------
// Deterministic test bot (input-only: reads state, returns {mx,mz,strike,dash})
// ---------------------------------------------------------------------------
function makeBot() {
  let dashHeld = false;
  return function bot(game) {
    const input = { mx: 0, mz: 0, strike: false, dash: false };
    const h = game.hero;
    const ph = game.phase;
    if (game.over) return input;
    if (ph === "go") {
      input.mx = 1;
      return input;
    }
    if (ph !== "fight" && ph !== "boss") return input;

    let danger = null;
    for (const e of game.enemies) {
      if (
        e.state === "dead" || e.state === "spawn" || e.state === "launched" ||
        e.state === "down" || e.state === "getup" || e.state === "stagger" ||
        e.state === "phase"
      ) continue;
      const adx = Math.abs(e.x - h.x);
      const adz = Math.abs(e.z - h.z);
      if (e.kind === "boss" && e.state === "charge") {
        const toward = (h.x - e.x) * (e.dir || e.facing) > -30;
        if (adx < 200 && adz < 36 && toward) danger = { e };
      } else if (e.state === "windup") {
        const remaining = e.windupDur - e.stateT;
        const reach = e.kind === "bruiser" ? 135 : e.kind === "grunt" ? 105 : e.kind === "boss" ? 160 : 0;
        if (reach && adx < reach && adz < 42 && remaining < 0.12) danger = { e };
      }
    }
    let bottleDanger = false;
    for (const p of game.projectiles) {
      if (p.kind === "bottle") {
        const toward = (h.x - p.x) * p.vx > 0;
        if (toward && Math.abs(p.x - h.x) < 90 && Math.abs(p.z - h.z) < 15) bottleDanger = true;
      } else if (p.kind === "shock") {
        const toward = (h.x - p.x) * p.vx > 0;
        if (toward && Math.abs(p.x - h.x) < 70 && Math.abs(p.z - h.z) < 18) danger = { e: null };
      }
    }
    if (!dashHeld && (danger || bottleDanger) && h.dashCd <= 0) {
      let dz;
      if (danger && danger.e) dz = h.z >= danger.e.z ? 1 : -1;
      else dz = h.z >= 50 ? -1 : 1;
      if (dz > 0 && h.z > 88) dz = -1;
      if (dz < 0 && h.z < 12) dz = 1;
      input.mz = dz;
      input.dash = true;
      dashHeld = true;
      return input;
    }
    if (dashHeld) {
      dashHeld = false;
      return input;
    }

    let target = null;
    let bd = Infinity;
    for (const e of game.enemies) {
      if (e.state === "dead" || e.state === "spawn" || e.state === "phase") continue;
      if (e.state === "launched" || e.state === "down" || e.state === "getup") continue;
      const d = Math.abs(e.x - h.x) + Math.abs(e.z - h.z) * 1.5;
      if (d < bd) {
        bd = d;
        target = e;
      }
    }
    if (!target) {
      let fd = Infinity;
      for (const e of game.enemies) {
        if (e.state === "dead" || e.state === "spawn") continue;
        const d = Math.abs(e.x - h.x) + Math.abs(e.z - h.z) * 1.5;
        if (d < fd) {
          fd = d;
          target = e;
        }
      }
    }
    if (!target) return input;

    const stand = target.kind === "boss" ? 76 : target.kind === "bruiser" ? 62 : 56;
    const dx = target.x - h.x;
    const dz = target.z - h.z;
    const dirx = dx >= 0 ? 1 : -1;
    if (Math.abs(dx) > stand + 6) input.mx = dirx;
    else if (Math.abs(dx) < stand - 18) input.mx = -dirx;
    if (Math.abs(dz) > 2.5) input.mz = Math.max(-1, Math.min(1, dz / 5));
    if (Math.abs(dx) <= stand + 14 && Math.abs(dz) <= 15 && h.invuln <= 0.18) {
      if (Math.abs(dx) > stand - 6) {
        input.mx = 0;
        input.mz = 0;
      }
      input.strike = true;
    }
    return input;
  };
}

function runBotUntil(game, bot, events, cond, maxSec = 240) {
  const max = Math.ceil(maxSec / DT);
  events.push(...game.drainEvents());
  for (let i = 0; i < max; i++) {
    if (cond(game)) return true;
    const input = bot(game);
    game.update(DT, input);
    events.push(...game.drainEvents());
  }
  return cond(game);
}

function runBotFor(game, bot, events, seconds) {
  const frames = Math.ceil(seconds / DT);
  events.push(...game.drainEvents());
  for (let i = 0; i < frames && !game.over; i++) {
    const input = bot(game);
    game.update(DT, input);
    events.push(...game.drainEvents());
  }
}

function reachArena(seed, arenaIdx) {
  const game = createGame(seed);
  const bot = makeBot();
  const events = [];
  const ok = runBotUntil(
    game,
    bot,
    events,
    (g) => g.arenaIndex === arenaIdx && (g.phase === "fight" || g.phase === "boss") && g.enemies.length > 0,
    220,
  );
  assert.equal(ok, true, `bot should reach arena ${arenaIdx}`);
  return { game, bot, events };
}

// Rewrites the boss into a controlled test configuration.
function bossSetup(game, opts = {}) {
  const b = game.boss;
  assert.ok(b, "boss must exist");
  const arena = game.arena;
  const h = game.hero;
  game.projectiles.length = 0;
  game.hitstop = 0;
  game.combo = 0;
  game.comboT = 0;
  game.strikeBuffered = false;
  resetInput(game);
  h.action = "idle";
  h.actionT = 0;
  h.comboStage = 0;
  h.chainWindow = 0;
  h.atkHit = true;
  h.invuln = 0;
  h.flash = 0;
  h.knockVx = 0;
  h.dashCd = 0;
  h.hp = 100;
  h.hurtT = 0;
  h.dashVx = 0;
  h.dashVz = 0;
  const phase = opts.phase ?? 1;
  b.phase = phase;
  b.maxHp = 480;
  b.hp = opts.hp ?? (phase === 2 ? 200 : 480);
  b.x = opts.x ?? arena.xMin + 400;
  b.z = opts.z ?? 50;
  b.facing = opts.facing ?? 1;
  b.state = opts.state ?? "chase";
  b.stateT = 0;
  b.attackCooldown = opts.cd ?? 0;
  b.bossMove = opts.bossMove ?? null;
  b.staggerT = 0;
  b.staggerLock = 0;
  b.phaseT = 0;
  b.dir = 0;
  b.chargeDir = 0;
  b.chargeHit = false;
  b.alt = 0;
  b.altV = 0;
  b.vx = 0;
  b.knockVx = 0;
  b.flash = 0;
  if (opts.windupDur !== undefined) b.windupDur = opts.windupDur;
  if (opts.attackDur !== undefined) b.attackDur = opts.attackDur;
  if (opts.recoverDur !== undefined) b.recoverDur = opts.recoverDur;
  game.enemies.length = 0;
  game.enemies.push(b);
  game.boss = b;
  return b;
}

// ===========================================================================
// 1. Boot + spawn
// ===========================================================================
test("boot + spawn: contract exports, initial state, spawn-in", () => {
  assert.equal(Z_MIN, 0);
  assert.equal(Z_MAX, 100);
  assert.equal(WORLD_W, 6760);
  assert.equal(ARENAS.length, 4);
  assert.deepEqual(ARENAS.map((a) => a.camX), [0, 1800, 3600, 5400]);
  assert.deepEqual(ARENAS.map((a) => [a.index, a.xMin, a.xMax]), [
    [0, 130, 1150], [1, 1930, 2950], [2, 3730, 4750], [3, 5530, 6550],
  ]);
  assert.deepEqual(ARENAS.map((a) => a.name), ["5TH & HERO", "MARKET STREET", "THE DOCKS", "CITY HALL"]);

  const game = createGame(7);
  assert.equal(game.phase, "fight");
  assert.equal(game.arenaIndex, 0);
  assert.equal(game.arena, ARENAS[0]);
  assert.equal(game.waveIndex, 0);
  assert.equal(game.waveCount, 1);
  assert.equal(game.camX, 0);
  assert.equal(game.score, 0);
  assert.equal(game.combo, 0);
  assert.equal(game.comboT, 0);
  assert.equal(game.bestCombo, 0);
  assert.equal(game.time, 0);
  assert.equal(game.hitstop, 0);
  assert.equal(game.over, false);
  assert.equal(game.result, null);
  assert.equal(game.boss, null);
  assert.deepEqual(game.projectiles, []);
  assert.equal(typeof game.update, "function");
  assert.equal(typeof game.drainEvents, "function");

  const h = game.hero;
  assert.equal(h.hp, 100);
  assert.equal(h.maxHp, 100);
  assert.equal(h.action, "idle");
  assert.equal(h.actionT, 0);
  assert.equal(h.alt, 0);
  assert.equal(h.invuln, 0);
  assert.equal(h.flash, 0);
  assert.equal(h.facing, 1);
  assert.equal(h.comboStage, 0);
  assert.ok(h.x >= ARENAS[0].xMin && h.x <= ARENAS[0].xMax);
  assert.ok(h.z >= Z_MIN && h.z <= Z_MAX);

  // 3 grunts spawning in ("short spawn-in").
  assert.equal(game.enemies.length, 3);
  for (const e of game.enemies) {
    assert.equal(e.kind, "grunt");
    assert.equal(e.state, "spawn");
    assert.equal(e.hp, 100);
    assert.equal(e.maxHp, 100);
    assert.equal(e.phase, 1);
    assert.equal(e.bossMove, null);
    assert.equal(e.alt, 0);
    assert.ok(e.x >= ARENAS[0].xMin && e.x <= ARENAS[0].xMax);
    assert.ok(e.z >= Z_MIN && e.z <= Z_MAX);
    assert.ok(Number.isFinite(e.id));
  }
  assert.equal(new Set(game.enemies.map((e) => e.id)).size, 3);

  const boot = game.drainEvents();
  assert.equal(boot.filter((e) => e.type === "spawn").length, 3);
  assert.ok(boot.some((e) => e.type === "arenaStart" && e.arena === 0 && e.name === "5TH & HERO"));
  assert.deepEqual(game.drainEvents(), []); // drained

  // Spawn-in finishes into chase (~0.45s).
  step(game, 30);
  assert.ok(game.enemies.every((e) => e.state === "chase"));
});

// ===========================================================================
// 2. Movement + lane / arena clamps
// ===========================================================================
test("movement: 8-way speed, lane clamp 0..100, arena clamp, run cycle", () => {
  const game = createGame(5);
  const hold = (o) => () => {
    freezeEnemies(game);
    return inp(o);
  };
  const h = game.hero;
  h.x = 400;
  h.z = 50;
  game.drainEvents();

  // x speed = 250 px/s (single frame-step measurement)
  step(game, 30, hold({ mx: 1 }));
  assert.ok(Math.abs(h.x - 400 - 125) < 0.01, `x speed expected 125px in 0.5s, got ${h.x - 400}`);
  assert.equal(h.facing, 1);
  assert.equal(h.action, "run");
  assert.ok(h.runPhase >= 0 && h.runPhase < 1);

  // diagonal normalized: hypot(vx, vz) <= max(x speed, z speed) profile; no faster than 1 unit
  h.z = 20;
  const x0 = h.x;
  const z0 = h.z;
  step(game, 20, hold({ mx: -1, mz: 1 }));
  const movedX = Math.abs(h.x - x0);
  const movedZ = Math.abs(h.z - z0);
  assert.ok(movedX <= 250 + 1e-6 && movedZ <= 190 + 1e-6);
  assert.ok(Math.abs(movedX / 250 - movedZ / 190) < 0.02, "diagonal input normalizes");
  assert.ok(movedX > 50 && movedZ > 40 && movedZ < 60, `diagonal moved ${movedX}, ${movedZ}`);
  assert.equal(h.facing, -1);

  // z lane clamp
  step(game, 400, hold({ mz: 1 }));
  assert.equal(h.z, 100);
  step(game, 400, hold({ mz: -1 }));
  assert.equal(h.z, 0);

  // x arena clamp (right then left), even with diagonal input
  step(game, 400, hold({ mx: 1 }));
  assert.equal(h.x, ARENAS[0].xMax);
  assert.equal(h.facing, 1);
  step(game, 500, hold({ mx: -1, mz: 0.5 }));
  assert.equal(h.x, ARENAS[0].xMin);
  assert.equal(h.facing, -1);

  // runPhase advances with distance and cycles in [0,1)
  const rp0 = h.runPhase;
  step(game, 20, hold({ mx: 1 }));
  assert.notEqual(h.runPhase, rp0);

  // stops into idle
  step(game, 5, hold({}));
  assert.equal(h.action, "idle");
  assert.equal(h.alt, 0);
});

// ===========================================================================
// 3. 3-hit combo: jab -> cross -> uppercut, launch, landing, events
// ===========================================================================
test("combo: jab -> cross -> uppercut chains, deals 12/16/30, launches and lands", () => {
  const game = createGame(11);
  const e = soloEnemy(game, "grunt", 486, 50);
  const h = game.hero;
  h.x = 446; // 40px gap so the full 3-hit chain stays in reach through knockback
  h.z = 50;
  h.facing = 1;
  h.hp = 100;
  e.state = "chase";
  e.attackCooldown = 0;
  e.facing = -1;

  const events = [];
  const actions = [];
  const states = [];
  let lastAction = "";
  let maxAlt = 0;
  let launchedAlt = 0;
  let frames = 0;
  for (let i = 0; i < 160; i++) {
    events.push(...game.drainEvents());
    const strike = frames < 53; // hold through the 3-hit chain (0.88s)
    game.update(DT, inp({ strike }));
    frames++;
    events.push(...game.drainEvents());
    if (h.action !== lastAction) {
      actions.push(h.action);
      lastAction = h.action;
    }
    if (states[states.length - 1] !== e.state) states.push(e.state);
    maxAlt = Math.max(maxAlt, e.alt);
    if (e.state === "launched") launchedAlt = Math.max(launchedAlt, e.alt);
  }

  // action order
  const ij = actions.indexOf("jab");
  const ic = actions.indexOf("cross");
  const iu = actions.indexOf("upper");
  assert.ok(ij >= 0 && ic > ij && iu > ic, `actions should be jab->cross->upper, got ${actions.join(",")}`);

  // swings
  const swings = events.filter((ev) => ev.type === "swing");
  assert.deepEqual(swings.slice(0, 3).map((s) => s.stage), [0, 1, 2]);
  for (const s of swings.slice(0, 3)) {
    assert.equal(s.facing, 1);
    assert.ok(Number.isFinite(s.x) && Number.isFinite(s.z));
  }

  // hits
  const hits = events.filter((ev) => ev.type === "hit");
  assert.equal(hits.length, 3, "only the 3 chained hits should connect");
  assert.deepEqual(hits.map((x) => x.stage), [0, 1, 2]);
  assert.deepEqual(hits.map((x) => x.dmg), [12, 16, 30]);
  assert.deepEqual(hits.map((x) => x.heavy), [false, false, true]);
  assert.deepEqual(hits.map((x) => x.combo), [1, 2, 3]);
  assert.ok(hits.every((x) => x.kind === "grunt" && x.ko === false && x.targetId === e.id && x.facing === 1));

  assert.equal(e.hp, 100 - 58);
  assert.equal(game.combo, 3);
  assert.ok(game.comboT > 0 && game.comboT <= 2.2);
  assert.equal(game.bestCombo, 3);
  assert.equal(game.score, 10 + 12 + 25);

  // uppercut launch + landing
  assert.ok(states.includes("launched"), `states: ${states.join(",")}`);
  assert.ok(states.includes("down"), `states: ${states.join(",")}`);
  assert.ok(states.includes("getup"), `states: ${states.join(",")}`);
  assert.equal(states[states.length - 1], "chase");
  assert.ok(maxAlt > 30 && maxAlt < 140, `launch height ${maxAlt}`);
  assert.ok(launchedAlt > 0);
  assert.equal(e.alt, 0);
  assert.equal(e.hp, 42);
});

// ===========================================================================
// 4. Scoring multiplier, combo timeout, combo reset on hurt
// ===========================================================================
test("scoring: combo multiplier 1+min(3,floor(combo/6)) across 9 hits, timeout resets combo", () => {
  const game = createGame(12);
  // A bruiser dummy (hp 999) pinned in place so it never attacks or moves.
  const e = soloEnemy(game, "bruiser", 500, 50, 999);
  const h = game.hero;
  h.x = 446;
  h.z = 50;
  h.facing = 1;
  const pin = (g) => {
    e.x = 500;
    e.z = 50;
    e.state = "windup";
    e.stateT = 0;
    e.windupDur = 99;
    e.attackCooldown = 0;
  };
  let hitCount = 0;
  const hits = [];
  for (let i = 0; i < 420; i++) {
    pin(game);
    game.update(DT, inp({ strike: hitCount < 9 }));
    for (const ev of game.drainEvents()) {
      if (ev.type === "hit") {
        hitCount++;
        hits.push(ev);
      }
    }
    if (hitCount >= 9 && h.action === "idle") break;
    assert.equal(h.hp, 100, "dummy never damages the hero");
  }
  assert.equal(hitCount, 9);
  assert.deepEqual(hits.map((x) => x.combo), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  // n=1..5 -> x1, n=6..9 -> x2: (10+12+25+10+12) + 2*(25+10+12+25) = 69 + 144 = 213
  assert.equal(game.score, 213);
  assert.equal(game.combo, 9);
  assert.equal(game.bestCombo, 9);
  assert.equal(e.hp, 999 - 58 * 3);

  // Combo window is 2.2s; after timeout combo drops to 0, bestCombo stays.
  for (let i = 0; i < Math.ceil(2.5 / DT); i++) {
    pin(game);
    game.update(DT, NONE);
  }
  assert.equal(game.combo, 0);
  assert.equal(game.comboT, 0);
  assert.equal(game.bestCombo, 9);
  assert.equal(game.score, 213);
  // Timeout does not reset bestCombo or score.
});

test("combo resets when Nova is hurt; hurt grants 0.6s invulnerability and 0.28s stun", () => {
  const game = createGame(17);
  step(game, 30);
  const e = game.enemies[0];
  game.enemies.length = 1;
  const h = game.hero;
  e.x = h.x + 58;
  e.z = h.z;
  e.state = "chase";
  e.stateT = 0;
  e.attackCooldown = 0;
  e.facing = -1;
  resetInput(game);
  game.drainEvents();

  // Single tap => single jab (no chain).
  const ev1 = [];
  game.update(DT, inp({ strike: true }));
  ev1.push(...game.drainEvents());
  for (let i = 0; i < 30; i++) {
    game.update(DT, inp({}));
    ev1.push(...game.drainEvents());
    if (h.action === "idle" && ev1.some((ev) => ev.type === "hit")) break;
  }
  assert.equal(ev1.filter((ev) => ev.type === "hit").length, 1);
  assert.equal(game.combo, 1);
  assert.equal(game.score, 10);
  assert.equal(e.hp, 88);
  assert.equal(h.hp, 100);

  // Now stand still and let the grunt land its 8-dmg jab.
  let hurtEv = null;
  let actionAtHurt = null;
  let invulnAtHurt = 0;
  let flashAtHurt = 0;
  for (let i = 0; i < 60 * 6 && !hurtEv; i++) {
    game.update(DT, NONE);
    for (const ev of game.drainEvents()) {
      if (ev.type === "hurt") {
        hurtEv = ev;
        actionAtHurt = h.action;
        invulnAtHurt = h.invuln;
        flashAtHurt = h.flash;
      }
    }
  }
  assert.ok(hurtEv, "grunt should land a hit");
  assert.equal(hurtEv.dmg, 8);
  assert.equal(hurtEv.hp, 92);
  assert.equal(hurtEv.fromDir, -1);
  assert.equal(h.hp, 92);
  assert.equal(actionAtHurt, "hurt");
  assert.ok(invulnAtHurt > 0.55 && invulnAtHurt <= 0.6);
  assert.ok(flashAtHurt > 0 && flashAtHurt <= 0.1);
  assert.equal(game.combo, 0, "combo resets when hurt");
  assert.equal(game.comboT, 0);
  assert.equal(game.bestCombo, 1, "bestCombo is kept");

  // hurt stun ends at 0.28s, invulnerability at 0.6s
  let stunFrames = 0;
  while (h.action === "hurt" && stunFrames < 60) {
    game.update(DT, NONE);
    stunFrames++;
  }
  const stun = stunFrames * DT;
  assert.ok(stun >= 0.28 - 2 * DT && stun <= 0.28 + 0.05 + 2 * DT, `stun lasted ${stun}`);
  assert.ok(h.invuln > 0.2, "still invulnerable after stun ends");
  let inv = 0;
  while (h.invuln > 0 && inv < 120) {
    game.update(DT, NONE);
    inv++;
  }
  assert.equal(h.invuln, 0);
  assert.ok(stun + inv * DT >= 0.6 - 2 * DT);
});

// ===========================================================================
// 5. Dash: burst, i-frames, cooldown, attack cancel
// ===========================================================================
test("dash: 0.18s burst at 760px/s, 0.26s i-frames, 0.45s cooldown, cancels attacks", () => {
  const game = createGame(19);
  const hold = (o) => () => {
    freezeEnemies(game);
    return inp(o);
  };
  const h = game.hero;
  h.x = 350;
  h.z = 50;
  h.facing = 1;
  resetInput(game);
  game.drainEvents();

  // Trigger dash to the right.
  game.update(DT, inp({ mx: 1, dash: true }));
  const evDash = game.drainEvents();
  assert.equal(evDash.filter((ev) => ev.type === "dash").length, 1);
  assert.equal(evDash[0].dir, 1);
  assert.equal(h.action, "dash");
  assert.ok(h.invuln >= 0.25, "dash sets ~0.26s invulnerability");
  const xStart = h.x - 760 * DT; // position before the first dash step
  // run remaining dash time
  for (let i = 0; i < 10; i++) game.update(DT, inp({}));
  // 0.18s burst; at 60Hz the last step can overshoot by at most one frame.
  const dashDist = h.x - xStart;
  assert.ok(dashDist >= 760 * 0.18 - 1 && dashDist <= 760 * 0.18 + 760 * DT + 1, `dash distance ${dashDist}`);
  // After 0.18s total the dash ends; invuln lingers to 0.26s.
  while (h.action === "dash") game.update(DT, inp({}));
  assert.equal(h.action, "idle");
  assert.ok(h.invuln > 0, "residual i-frames after dash ends");

  // Cooldown: an immediate second press does nothing; after 0.45s it dashes again.
  resetInput(game);
  game.update(DT, inp({ dash: true }));
  game.update(DT, inp({}));
  const evEarly = game.drainEvents();
  assert.equal(evEarly.filter((ev) => ev.type === "dash").length, 0, "dash blocked during cooldown");
  assert.equal(h.action, "idle");
  // Wait out cooldown from the first dash start: total 0.5s after first dash
  step(game, 14, hold({}));
  resetInput(game);
  h.z = 10;
  const zStart = h.z;
  game.update(DT, inp({ mx: 0, mz: 1, dash: true }));
  const evSecond = game.drainEvents();
  assert.equal(evSecond.filter((ev) => ev.type === "dash").length, 1, "dash available after cooldown");
  // 5 dash frames at 760*(190/250) px/s in z (before the lane edge)
  for (let i = 0; i < 4; i++) game.update(DT, inp({}));
  const zDist = h.z - zStart;
  const expectedZ = (760 * (190 / 250)) * (5 * DT);
  assert.ok(Math.abs(zDist - expectedZ) < 1, `z dash distance ${zDist} vs ${expectedZ}`);
  while (h.action === "dash") game.update(DT, inp({}));
  assert.equal(h.z, 100, "z dash clamps at the lane edge");

  // Dash with no direction input goes along facing.
  step(game, 40, hold({}));
  resetInput(game);
  h.x = 400;
  h.facing = -1;
  game.update(DT, inp({ dash: true }));
  assert.equal(game.drainEvents().find((ev) => ev.type === "dash").dir, -1);
  assert.equal(h.action, "dash");

  // Dash cancels an attack mid-swing and grants i-frames.
  const g2 = createGame(20);
  const hold2 = (o) => () => {
    freezeEnemies(g2);
    return inp(o);
  };
  const h2 = g2.hero;
  h2.x = 500;
  h2.z = 50;
  g2.hero.facing = 1;
  resetInput(g2);
  g2.drainEvents();
  g2.update(DT, inp({ strike: true })); // starts jab
  assert.equal(h2.action, "jab");
  g2.update(DT, inp({}));
  g2.drainEvents();
  g2.update(DT, inp({ mx: 1, dash: true })); // cancel before the hit frame
  const cancels = g2.drainEvents();
  assert.equal(cancels.filter((ev) => ev.type === "dash").length, 1);
  assert.equal(cancels.filter((ev) => ev.type === "swing").length, 0);
  assert.equal(h2.action, "dash");
  assert.ok(h2.invuln > 0.2);
  for (let i = 0; i < 30; i++) g2.update(DT, hold2({}));
  assert.equal(g2.drainEvents().filter((ev) => ev.type === "hit").length, 0, "cancelled jab never hits");
});

// ===========================================================================
// 6. Thrower: wind-up, bottle hit, dash i-frames, distance keeping
// ===========================================================================
test("thrower: >=0.35s wind-up, bottle hit (10 dmg), dash i-frames pass through, keeps 240-380px", () => {
  const game = createGame(21);
  const e = soloEnemy(game, "thrower", 760, 50);
  const h = game.hero;
  h.x = 400;
  h.z = 50;
  h.facing = 1;
  h.hp = 100;
  e.state = "chase";
  e.stateT = 0;
  e.attackCooldown = 0;
  e.facing = -1;
  resetInput(game);
  game.drainEvents();

  const events = [];
  let windupAt = -1;
  let windupDurSeen = 0;
  let throwAt = -1;
  let bottle = null;
  let hitAt = -1;
  let hurt = null;
  for (let i = 0; i < 60 * 8 && hitAt < 0; i++) {
    game.update(DT, NONE);
    const evs = game.drainEvents();
    events.push(...evs);
    if (windupAt < 0 && e.state === "windup") {
      windupAt = game.time;
      windupDurSeen = e.windupDur;
    }
    for (const ev of evs) {
      if (ev.type === "throw") throwAt = game.time;
      if (ev.type === "bottleHit") hitAt = game.time;
      if (ev.type === "hurt") hurt = ev;
    }
    if (throwAt >= 0 && !bottle) {
      const b = game.projectiles.find((p) => p.kind === "bottle");
      if (b) bottle = { ...b };
    }
  }
  assert.ok(windupAt > 0, "thrower entered windup");
  assert.ok(windupDurSeen >= 0.35, `thrower windup >= 0.35s (${windupDurSeen})`);
  assert.ok(throwAt - windupAt >= 0.35 - EPS, `measured windup ${throwAt - windupAt}`);
  assert.ok(bottle, "bottle projectile was spawned");
  assert.equal(bottle.kind, "bottle");
  assert.equal(bottle.dir, -1);
  assert.equal(bottle.vx, -430);
  assert.equal(bottle.z, 50);
  assert.ok(Number.isFinite(bottle.alt));
  assert.ok(bottle.ttl > 0);

  assert.ok(hitAt > throwAt, "bottle travels then hits");
  assert.ok(hurt, "hero hurt event");
  assert.equal(hurt.dmg, 10);
  assert.equal(hurt.fromDir, -1);
  assert.equal(hurt.hp, 90);
  assert.equal(h.hp, 90);
  assert.equal(h.action, "hurt");
  assert.ok(h.invuln > 0.5);
  assert.equal(events.filter((ev) => ev.type === "bottleHit").length, 1);
  assert.ok(events.some((ev) => ev.type === "bottleBreak"), "bottle shatters");
  assert.equal(game.projectiles.filter((p) => p.kind === "bottle").length, 0);
  assert.equal(game.combo, 0);

  // Wait for the next bottle, then dash THROUGH it right before contact.
  events.length = 0;
  resetInput(game);
  let dashed = false;
  let dashEv = null;
  let crossedWhileBottleAlive = false;
  let breakAfterDash = 0;
  let hurtAfterDash = 0;
  let bottleHitAfterDash = 0;
  let dashFrame = -1;
  for (let i = 0; i < 60 * 10; i++) {
    const b = game.projectiles.find((p) => p.kind === "bottle" && p.vx < 0);
    let input = NONE;
    if (!dashed && b && h.invuln <= 0 && b.x > h.x && b.x - h.x <= 50) {
      input = inp({ mx: 1, dash: true });
      dashed = true;
      dashFrame = i;
    }
    game.update(DT, input);
    const evs = game.drainEvents();
    events.push(...evs);
    for (const ev of evs) {
      if (ev.type === "dash") dashEv = ev;
      if (ev.type === "hurt") hurtAfterDash++;
      if (ev.type === "bottleHit") bottleHitAfterDash++;
    }
    const b2 = game.projectiles.find((p) => p.kind === "bottle" && p.vx < 0);
    if (dashed && b2 && h.x > b2.x) crossedWhileBottleAlive = true;
    if (dashed && evs.some((ev) => ev.type === "bottleBreak")) breakAfterDash++;
    if (breakAfterDash > 0) {
      if (i > dashFrame + 12) break;
    }
  }
  assert.equal(dashed, true, "bot test dashed into the second bottle");
  assert.ok(dashEv && dashEv.dir === 1);
  assert.equal(crossedWhileBottleAlive, true, "hero crossed the bottle during i-frames");
  assert.ok(breakAfterDash >= 1, "bottle eventually breaks on the street/wall");
  assert.equal(hurtAfterDash, 0, "no hurt event while dashing through the bottle");
  assert.equal(bottleHitAfterDash, 0, "no bottleHit while invulnerable");
  assert.equal(h.hp, 90, "dash i-frames prevented damage");

  // Thrower keeps its preferred distance band (240..380px).
  const g2 = createGame(22);
  const t2 = soloEnemy(g2, "thrower", 0, 0);
  const h2 = g2.hero;
  h2.x = 400;
  h2.z = 50;
  t2.z = 50;
  t2.state = "chase";
  t2.stateT = 0;
  t2.attackCooldown = 999; // never throws; only kiting
  step(g2, 220);
  const adxNear = Math.abs(t2.x - h2.x);
  assert.ok(adxNear >= 225 && adxNear <= 395, `thrower should back off to ~240-380px, got ${adxNear}`);
  assert.ok(Math.abs(t2.z - h2.z) <= 12, "thrower aligns on hero's lane");
  t2.x = h2.x + 560;
  t2.z = h2.z;
  step(g2, 200);
  const adxFar = Math.abs(t2.x - h2.x);
  assert.ok(adxFar <= 390 && adxFar >= 340, `thrower should close to ~380px, got ${adxFar}`);
});

// ===========================================================================
// 7. Enemy wind-up >= 0.35s + at most two attacker tokens (arena 2, 4 enemies)
// ===========================================================================
test("fairness: every enemy wind-up >= 0.35s and at most two attackers at once (arena 2)", () => {
  const { game } = reachArena(51, 2);
  const arena = game.arena;
  const h = game.hero;
  game.drainEvents();
  resetInput(game);
  h.action = "idle";
  h.actionT = 0;
  h.comboStage = 0;
  h.chainWindow = 0;
  h.invuln = 0;
  h.knockVx = 0;
  h.dashCd = 0;
  h.flash = 0;
  h.hp = 100;
  h.x = arena.xMin + 460;
  h.z = 50;
  game.strikeBuffered = false;
  game.hitstop = 0;
  game.combo = 0;
  game.comboT = 0;

  assert.deepEqual(game.enemies.map((e) => e.kind).sort(), ["bruiser", "grunt", "grunt", "thrower"]);

  const active = new Map();
  const started = [];
  const windups = [];
  const hurts = [];
  let maxAttackers = 0;
  let reachedTwo = false;
  let firstWindupT = -1;
  const T = 14;
  for (let i = 0; i < Math.ceil(T / DT); i++) {
    const before = new Map();
    for (const e of game.enemies) before.set(e.id, e.state);
    game.update(DT, NONE);
    const evs = game.drainEvents();
    for (const ev of evs) if (ev.type === "hurt") hurts.push({ ...ev, t: game.time });
    let attackers = 0;
    for (const e of game.enemies) {
      const prev = before.get(e.id);
      if (["windup", "attack", "recover", "charge"].includes(e.state)) attackers++;
      if (e.state === "windup" && prev !== "windup") {
        const rec = { id: e.id, kind: e.kind, t: game.time, dur: e.windupDur };
        active.set(e.id, rec);
        started.push(rec);
        if (firstWindupT < 0) firstWindupT = game.time;
        assert.ok(e.windupDur >= 0.35, `${e.kind} windupDur ${e.windupDur} must be >= 0.35`);
      } else if (prev === "windup" && e.state === "attack") {
        const rec = active.get(e.id);
        if (rec) {
          windups.push({ ...rec, measured: game.time - rec.t });
          active.delete(e.id);
        }
      } else if (prev === "windup" && e.state !== "windup") {
        active.delete(e.id);
      }
    }
    if (attackers > maxAttackers) maxAttackers = attackers;
    if (attackers === 2) reachedTwo = true;
    assert.ok(attackers <= 2, `at most 2 attackers, saw ${attackers}`);
    // Keep Nova alive so the 14s sample keeps running.
    if (game.hero.hp < 100) game.hero.hp = 100;
    if (game.phase !== "fight") break;
  }

  assert.ok(started.length >= 4, `should see several enemy windups (saw ${started.length})`);
  assert.ok(windups.length >= 3, `windup->attack transitions observed (${windups.length})`);
  for (const w of windups) {
    assert.ok(w.measured >= 0.35 - EPS, `${w.kind} measured windup ${w.measured} < 0.35`);
    assert.ok(w.measured >= w.dur - EPS, `${w.kind} resolved before its windupDur`);
  }
  assert.equal(maxAttackers, 2, "with 4 enemies the token cap of 2 should be reached");
  assert.equal(reachedTwo, true);
  assert.ok(hurts.length >= 1, "standing still should get Nova hit at least once");
  for (const hurtEv of hurts) {
    assert.ok([8, 10, 14].includes(hurtEv.dmg), `unexpected enemy damage ${hurtEv.dmg}`);
    assert.ok(hurtEv.fromDir === 1 || hurtEv.fromDir === -1);
    assert.ok(hurtEv.t - firstWindupT >= 0.35 - EPS, "no damage before a wind-up completes");
  }
  // Kinds actually attacking include melee and the thrower.
  const kindsSeen = new Set(windups.map((w) => w.kind));
  assert.ok(kindsSeen.has("grunt") || kindsSeen.has("bruiser"));
});

// ===========================================================================
// 8. Bruiser super armor
// ===========================================================================
test("bruiser: super armor ignores jab/cross flinches, uppercut flinches, damage always counts", () => {
  const game = createGame(23);
  const e = soloEnemy(game, "bruiser", 500, 50, 160);
  const h = game.hero;
  h.x = 446;
  h.z = 50;
  h.facing = 1;
  h.hp = 100;
  // Pin the bruiser mid-windup (long wind-up so it never resolves during the combo).
  const pin = () => {
    e.x = 500;
    e.z = 50;
    e.state = "windup";
    e.stateT = 0;
    e.windupDur = 3;
    e.attackCooldown = 0;
  };
  resetInput(game);
  game.drainEvents();
  const hits = [];
  for (let i = 0; i < 90 && hits.length < 3; i++) {
    pin();
    game.update(DT, inp({ strike: true }));
    for (const ev of game.drainEvents()) {
      if (ev.type === "hit") {
        hits.push({ stage: ev.stage, dmg: ev.dmg, state: e.state, hp: e.hp, heroHp: h.hp });
      }
    }
    if (hits.length === 1) {
      assert.equal(e.state, "windup", "jab does not interrupt bruiser");
      assert.equal(e.hp, 148);
    }
    if (hits.length === 2) {
      assert.equal(e.state, "windup", "cross does not interrupt bruiser");
      assert.equal(e.hp, 132);
    }
  }
  assert.equal(hits.length, 3);
  assert.deepEqual(hits.map((x) => x.stage), [0, 1, 2]);
  assert.deepEqual(hits.map((x) => x.dmg), [12, 16, 30]);
  assert.equal(h.hp, 100, "bruiser never landed its swing");
  // Uppercut flinches: state becomes hurt, damage counted.
  assert.equal(e.state, "hurt");
  assert.equal(e.hp, 102);
  assert.equal(hits[2].state, "hurt");
  assert.equal(hits[2].hp, 102);
  // Release strike; bruiser recovers to chase after the flinch.
  step(game, 60, NONE);
  assert.equal(e.hp, 102, "no extra hits after releasing strike");
});

// ===========================================================================
// 9. Wave clear -> clear -> GO -> travel -> arena 1 waves
// ===========================================================================
test("flow: wave clear bonuses, GO travel with camera follow, arena 1 two-wave structure", () => {
  // Unit check of clear bonuses on a fresh game.
  const g0 = createGame(32);
  for (const e of g0.enemies) {
    e.state = "dead";
    e.stateT = 0;
  }
  g0.update(DT, NONE);
  const clearEv = g0.drainEvents().filter((ev) => ["waveClear", "arenaClear"].includes(ev.type));
  assert.deepEqual(clearEv, [
    { type: "waveClear", arena: 0, wave: 0, bonus: 500 },
    { type: "arenaClear", arena: 0, bonus: 300 },
  ]);
  assert.equal(g0.score, 800);
  assert.equal(g0.phase, "clear");
  // "GO" opens after the short clear beat.
  step(g0, 80, NONE);
  assert.equal(g0.phase, "go");
  const goEv0 = g0.drainEvents().find((ev) => ev.type === "go");
  assert.deepEqual(goEv0, { type: "go", arena: 1 });

  // Full flow with the input bot on arena 0.
  const game = createGame(31);
  const bot = makeBot();
  const events = [];
  const firstGo = runBotUntil(game, bot, events, (g) => g.phase === "go", 90);
  assert.equal(firstGo, true, "bot should clear arena 0");
  assert.equal(game.arenaIndex, 0);
  assert.equal(game.phase, "go");
  assert.equal(game.arena, ARENAS[0]);
  assert.deepEqual(
    events.filter((ev) => ev.type === "waveClear" || ev.type === "arenaClear" || ev.type === "go"),
    [
      { type: "waveClear", arena: 0, wave: 0, bonus: 500 },
      { type: "arenaClear", arena: 0, bonus: 300 },
      { type: "go", arena: 1 },
    ],
  );
  assert.equal(events.filter((ev) => ev.type === "ko").length, 3);
  assert.ok(events.every((ev) => ALLOWED_EVENTS.has(ev.type)));

  // Walk right through the GO gap; camera follows clamp(hero.x - 640, 0, 1800).
  const goEvents = [];
  let steps = 0;
  let maxHeroX = 0;
  const cams = [];
  while (game.arenaIndex === 0 && steps < 60 * 10) {
    game.update(DT, inp({ mx: 1 }));
    goEvents.push(...game.drainEvents());
    if (game.phase === "go") {
      const expectedCam = Math.min(Math.max(game.hero.x - 640, ARENAS[0].camX), ARENAS[1].camX);
      assert.ok(Math.abs(game.camX - expectedCam) < EPS, "camera follows during go");
      assert.ok(game.hero.x >= ARENAS[0].xMin - EPS);
      assert.ok(game.hero.x <= ARENAS[1].xMin + 130 + EPS, "go clamp is nextArena.xMin + 130");
      cams.push(game.camX);
    }
    maxHeroX = Math.max(maxHeroX, game.hero.x);
    steps++;
  }
  assert.equal(game.arenaIndex, 1, "crossing nextArena.xMin + 80 enters arena 1");
  assert.ok(maxHeroX > ARENAS[0].xMax, "hero walks past the old arena's xMax");
  assert.ok(cams.some((c) => c > 100 && c < 1800), "camera pans between arenas");
  assert.equal(game.phase, "fight");
  assert.equal(game.arena, ARENAS[1]);
  assert.equal(game.camX, 1800);
  assert.equal(game.waveIndex, 0);
  assert.equal(game.waveCount, 2);
  // Hero crossed at >= 2010 and is clamped inside arena 1.
  assert.ok(game.hero.x >= ARENAS[1].xMin + 80 - 25 && game.hero.x <= ARENAS[1].xMax);
  const startEv = goEvents.find((ev) => ev.type === "arenaStart");
  assert.deepEqual(startEv, { type: "arenaStart", arena: 1, name: "MARKET STREET" });
  assert.equal(goEvents.filter((ev) => ev.type === "spawn").length, 3);
  assert.deepEqual(game.enemies.map((e) => e.kind).sort(), ["grunt", "grunt", "thrower"]);
  assert.ok(game.enemies.every((e) => e.state === "spawn"));

  // Clear wave 1 -> clear beat -> wave 2 spawns (bruiser + 2 grunts).
  const wave1Events = [];
  const cleared1 = runBotUntil(game, bot, wave1Events, (g) => g.phase === "clear", 60);
  assert.equal(cleared1, true);
  assert.deepEqual(
    wave1Events.filter((ev) => ev.type === "waveClear" || ev.type === "arenaClear"),
    [{ type: "waveClear", arena: 1, wave: 0, bonus: 500 }],
  );
  assert.equal(game.waveIndex, 0);
  const wave2Events = [];
  const wave2Up = runBotUntil(
    game,
    bot,
    wave2Events,
    (g) => g.waveIndex === 1 && g.phase === "fight" && g.enemies.length === 3,
    10,
  );
  assert.equal(wave2Up, true, "second wave should spawn after clear beat");
  assert.equal(game.waveCount, 2);
  assert.deepEqual(game.enemies.map((e) => e.kind).sort(), ["bruiser", "grunt", "grunt"]);
  assert.equal(wave2Events.filter((ev) => ev.type === "spawn").length, 3);

  // Clear wave 2 -> arenaClear + go arena 2.
  const wave2ClearEvents = [];
  const go2 = runBotUntil(game, bot, wave2ClearEvents, (g) => g.phase === "go", 90);
  assert.equal(go2, true);
  assert.deepEqual(
    wave2ClearEvents.filter((ev) => ["waveClear", "arenaClear", "go"].includes(ev.type)),
    [
      { type: "waveClear", arena: 1, wave: 1, bonus: 500 },
      { type: "arenaClear", arena: 1, bonus: 300 },
      { type: "go", arena: 2 },
    ],
  );
  assert.equal(game.arenaIndex, 1);
  assert.equal(game.phase, "go");
});

// ===========================================================================
// 10. Boss arena: intro, phase 2 transition at <=50% HP, phase invulnerability
// ===========================================================================
test("boss: arena intro, phase 2 at <=50% HP, phase transition is invulnerable, then damage resumes", () => {
  const { game, events: runEvents } = reachArena(42, 3);
  assert.equal(game.phase, "boss");
  assert.equal(game.arena, ARENAS[3]);
  assert.equal(game.camX, 5400);
  assert.equal(game.waveIndex, 0);
  assert.equal(game.waveCount, 1);
  const startEv = runEvents.find((ev) => ev.type === "arenaStart" && ev.arena === 3);
  assert.deepEqual(startEv, { type: "arenaStart", arena: 3, name: "CITY HALL" });
  assert.ok(runEvents.some((ev) => ev.type === "go" && ev.arena === 3));
  const intro = runEvents.find((ev) => ev.type === "bossIntro");
  assert.ok(intro && Number.isFinite(intro.x) && Number.isFinite(intro.z));
  assert.ok(runEvents.some((ev) => ev.type === "spawn" && ev.kind === "boss"));

  const b0 = game.boss;
  assert.ok(b0 && game.enemies.includes(b0));
  assert.equal(b0.kind, "boss");
  assert.equal(b0.hp, 480);
  assert.equal(b0.maxHp, 480);
  assert.equal(b0.phase, 1);
  assert.equal(b0.bossMove, null);
  assert.equal(b0.state, "spawn");
  game.drainEvents();
  // Spawn-in (0.9s) -> chase.
  step(game, 60, NONE);
  assert.equal(game.boss.state, "chase");

  // Stage the boss at 246 HP (above the 240 threshold) so one jab tips it over.
  const arena = game.arena;
  const b = bossSetup(game, { phase: 1, x: arena.xMin + 520, z: 50, cd: 50, hp: 246 });
  const h = game.hero;
  h.x = b.x + 80;
  h.z = 50;
  h.facing = -1;
  h.hp = 100;
  const events = [];
  let firstHitIdx = -1;
  let phaseEventIdx = -1;
  let phaseAt = -1;
  let hpAtPhase = -1;
  let stateAtPhase = "";
  // Hold strike through the combo that crosses the threshold.
  for (let i = 0; i < 60; i++) {
    game.update(DT, inp({ strike: i < 12 }));
    const evs = game.drainEvents();
    for (const ev of evs) {
      events.push(ev);
      if (ev.type === "hit" && ev.kind === "boss" && firstHitIdx < 0) firstHitIdx = events.length - 1;
      if (ev.type === "bossPhase") {
        phaseEventIdx = events.length - 1;
        phaseAt = game.time;
        hpAtPhase = b.hp;
        stateAtPhase = b.state;
      }
    }
    if (b.state === "phase") break;
  }
  assert.ok(firstHitIdx >= 0, "jab connected");
  assert.ok(phaseEventIdx > firstHitIdx, "bossPhase follows the hit that crossed 50%");
  assert.equal(events[firstHitIdx].dmg, 12);
  assert.equal(events[firstHitIdx].stage, 0);
  assert.equal(b.hp, 234);
  assert.equal(hpAtPhase, 234);
  assert.equal(b.phase, 2);
  assert.equal(stateAtPhase, "phase");
  assert.equal(events[phaseEventIdx].phase, 2);
  assert.ok(Number.isFinite(events[phaseEventIdx].x));

  // While in "phase" state the boss is invulnerable: hold strike for 0.7s more.
  const hitsDuringPhase = [];
  for (let i = 0; i < 40; i++) {
    game.update(DT, inp({ strike: true }));
    for (const ev of game.drainEvents()) {
      if (ev.type === "hit" && ev.kind === "boss") hitsDuringPhase.push(ev);
    }
  }
  assert.equal(hitsDuringPhase.length, 0, "no hits connect during phase transition");
  assert.equal(b.hp, 234, "boss hp unchanged during phase transition");
  assert.equal(b.state, "phase");

  // Phase roar lasts 0.9s, then chase resumes.
  for (let i = 0; i < 120 && b.state === "phase"; i++) {
    game.update(DT, inp({ strike: false }));
  }
  assert.notEqual(b.state, "phase");
  const phaseDur = game.time - phaseAt - 0.9; // 0.9s approx; exact asserted loosely below
  assert.ok(Math.abs(phaseDur) < 0.12, `phase transition length off: ${phaseDur}`);
  assert.equal(b.phase, 2);
  // Cooldown after phase transition, so it is in chase right now.
  assert.equal(b.state, "chase");

  // Damage resumes after the phase; no second bossPhase event ever.
  resetInput(game);
  b.attackCooldown = 50;
  b.staggerLock = 0;
  b.x = arena.xMin + 520;
  b.z = 50;
  b.state = "chase";
  b.stateT = 0;
  b.facing = 1;
  h.x = b.x + 80;
  h.z = 50;
  h.facing = -1;
  h.action = "idle";
  h.actionT = 0;
  const hpBefore = b.hp;
  const extraPhase = [];
  for (let i = 0; i < 40 && !extraPhase.some((ev) => ev.type === "hit"); i++) {
    game.update(DT, inp({ strike: true }));
    for (const ev of game.drainEvents()) {
      if (ev.type === "bossPhase") extraPhase.push(ev);
      if (ev.type === "hit" && ev.kind === "boss") extraPhase.push(ev);
    }
  }
  assert.ok(extraPhase.some((ev) => ev.type === "hit"), "boss can be hit again after phase");
  assert.equal(extraPhase.filter((ev) => ev.type === "bossPhase").length, 0);
  assert.ok(b.hp < hpBefore);
  assert.equal(b.phase, 2);
});

// ===========================================================================
// 11. Boss slam + phase 2 shockwaves
// ===========================================================================
test("boss slam: 20 dmg in front after >=0.35s windup; phase 2 adds two lane shockwaves (12 dmg)", () => {
  const { game } = reachArena(41, 3);
  const arena = game.arena;
  const h = game.hero;

  // Phase 1 slam.
  let b = bossSetup(game, { phase: 1, x: arena.xMin + 420, z: 50, cd: 0 });
  h.x = b.x + 90;
  h.z = 50;
  h.facing = -1;
  h.hp = 100;
  const events = [];
  let windup = null;
  let windupAt = 0;
  let slam = null;
  let slamAt = 0;
  let hurt = null;
  let shocksAtSlam = 0;
  for (let i = 0; i < 180; i++) {
    game.update(DT, NONE);
    const evs = game.drainEvents();
    events.push(...evs);
    for (const ev of evs) {
      if (ev.type === "bossWindup" && !windup) {
        windup = ev;
        windupAt = game.time;
      }
      if (ev.type === "bossSlam" && !slam) {
        slam = ev;
        slamAt = game.time;
        shocksAtSlam = game.projectiles.filter((p) => p.kind === "shock").length;
      }
      if (ev.type === "hurt") hurt = ev;
    }
    if (slam && game.time > slamAt + 0.2) break;
  }
  assert.ok(windup && windup.kind === "slam", "bossWindup slam emitted");
  assert.equal(windup.x, arena.xMin + 420);
  assert.equal(windup.z, 50);
  assert.equal(windup.facing, 1);
  assert.ok(slam, "bossSlam emitted");
  assert.equal(slam.facing, 1);
  assert.equal(slam.z, 50);
  assert.ok(Math.abs(slam.x - (arena.xMin + 420 + 74)) < 12, "impact point in front of boss");
  assert.ok(slamAt - windupAt >= 0.35 - EPS, `slam windup ${slamAt - windupAt}`);
  assert.ok(slamAt - windupAt <= 0.62, `phase-1 slam windup ~0.55 (${slamAt - windupAt})`);
  assert.equal(shocksAtSlam, 0, "phase 1 slam has no shockwaves");
  assert.ok(hurt);
  assert.equal(hurt.dmg, 20);
  assert.equal(hurt.fromDir, 1);
  assert.equal(hurt.hp, 80);
  assert.equal(h.hp, 80);

  // Phase 2 slam -> two shockwaves along the lane (one each way).
  b = bossSetup(game, { phase: 2, x: arena.xMin + 420, z: 50, cd: 0 });
  h.x = b.x + 90;
  h.z = 50;
  h.facing = -1;
  h.hp = 100;
  windup = null;
  slam = null;
  hurt = null;
  let shocks = null;
  windupAt = 0;
  slamAt = 0;
  for (let i = 0; i < 180; i++) {
    game.update(DT, NONE);
    for (const ev of game.drainEvents()) {
      if (ev.type === "bossWindup" && !windup) {
        windup = ev;
        windupAt = game.time;
      }
      if (ev.type === "bossSlam" && !slam) {
        slam = ev;
        slamAt = game.time;
        shocks = game.projectiles.filter((p) => p.kind === "shock").map((p) => ({ ...p }));
        b.attackCooldown = 60; // keep the boss from starting another move during cleanup
      }
      if (ev.type === "hurt") hurt = ev;
    }
    if (slam && game.time > slamAt + 0.2) break;
  }
  assert.ok(windup && windup.kind === "slam");
  assert.ok(slam);
  assert.ok(slamAt - windupAt >= 0.35 - EPS && slamAt - windupAt <= 0.52, `phase-2 slam windup ${slamAt - windupAt}`);
  assert.equal(shocks.length, 2, "phase 2 slam spawns two shockwaves");
  assert.deepEqual(shocks.map((p) => p.dir).sort(), [-1, 1]);
  assert.deepEqual(shocks.map((p) => p.vx).sort((a, c) => a - c), [-400, 400]);
  assert.ok(shocks.every((p) => p.kind === "shock" && p.z === 50 && p.alt === 0 && p.ttl > 0));
  assert.ok(hurt && hurt.dmg === 20 && hurt.hp === 80);

  // Shockwaves expire/leave the arena; boss returns to chase afterward.
  let steps = 0;
  while (game.projectiles.length > 0 && steps < 60 * 5) {
    b.attackCooldown = 60;
    game.update(DT, NONE);
    game.drainEvents();
    steps++;
  }
  assert.equal(game.projectiles.length, 0, "shockwaves are cleaned up");
  assert.equal(b.state, "chase", "boss recovers back to chase");

  // Shockwave damage: boss pre-staged in a phase-2 slam windup with hero out of slam reach.
  b = bossSetup(game, {
    phase: 2,
    x: arena.xMin + 500,
    z: 50,
    cd: 60,
    state: "windup",
    bossMove: "slam",
    windupDur: 0.4,
    attackDur: 0.3,
    recoverDur: 0.45,
  });
  h.x = b.x + 250;
  h.z = 50;
  h.facing = -1;
  h.hp = 100;
  h.invuln = 0;
  h.action = "idle";
  h.actionT = 0;
  resetInput(game);
  game.drainEvents();
  const hurtEvs = [];
  let shockSeen = 0;
  for (let i = 0; i < 150; i++) {
    b.attackCooldown = 60;
    game.update(DT, NONE);
    for (const ev of game.drainEvents()) {
      if (ev.type === "hurt") hurtEvs.push(ev);
      if (ev.type === "bossSlam") shockSeen = game.projectiles.filter((p) => p.kind === "shock").length;
    }
    if (i > 10 && hurtEvs.length > 0 && game.projectiles.length === 0) break;
  }
  assert.equal(shockSeen, 2);
  assert.equal(hurtEvs.length, 1, "only the shockwave hits (slam out of range at 250px)");
  assert.equal(hurtEvs[0].dmg, 12);
  assert.equal(hurtEvs[0].fromDir, 1);
  assert.equal(h.hp, 88);
  assert.equal(game.projectiles.length, 0, "remaining shockwave leaves the arena");
});

// ===========================================================================
// 12. Boss charge, wall stagger 0.9s, charge damage 24
// ===========================================================================
test("boss charge: 24 dmg in lane, 620px/s dash, wall hit stuns 0.9s (punish window)", () => {
  const { game } = reachArena(43, 3);
  const arena = game.arena;
  const h = game.hero;
  const wallRight = arena.xMax - 40;
  const b = bossSetup(game, { phase: 1, x: arena.xMin + 300, z: 50, cd: 0 });
  h.x = b.x + 300;
  h.z = 50;
  h.facing = -1;
  h.hp = 100;
  h.invuln = 0;

  const events = [];
  let windup = null;
  let windupAt = 0;
  let chargeStart = null;
  let chargeAt = 0;
  let wall = null;
  let wallAt = 0;
  const hurts = [];
  const speeds = [];
  let prevX = b.x;
  let prevState = b.state;
  let staggerEndAt = -1;
  let maxX = b.x;
  for (let i = 0; i < 60 * 6; i++) {
    const wasCharge = b.state === "charge";
    game.update(DT, NONE);
    const evs = game.drainEvents();
    events.push(...evs);
    for (const ev of evs) {
      if (ev.type === "bossWindup" && !windup) {
        windup = ev;
        windupAt = game.time;
      }
      if (ev.type === "bossChargeStart" && !chargeStart) {
        chargeStart = ev;
        chargeAt = game.time;
      }
      if (ev.type === "bossWallHit" && !wall) {
        wall = ev;
        wallAt = game.time;
        prevState = b.state;
      }
      if (ev.type === "hurt") hurts.push(ev);
    }
    if (wasCharge && b.state === "charge" && b.x !== prevX) {
      speeds.push((b.x - prevX) / DT);
    }
    if (b.state === "charge") maxX = Math.max(maxX, b.x);
    prevX = b.x;
    if (wall && b.state !== "stagger" && staggerEndAt < 0) {
      staggerEndAt = game.time;
      break;
    }
  }
  assert.ok(windup && windup.kind === "charge", "bossWindup charge emitted");
  assert.equal(windup.facing, 1);
  assert.ok(chargeStart, "bossChargeStart emitted");
  assert.equal(chargeStart.dir, 1);
  assert.ok(chargeAt - windupAt >= 0.35 - EPS, `charge windup ${chargeAt - windupAt}`);
  assert.ok(chargeAt - windupAt <= 0.56, `phase-1 charge windup ~0.5 (${chargeAt - windupAt})`);
  assert.ok(speeds.length > 10, "charge frames sampled");
  for (const sp of speeds) {
    assert.ok(sp <= 620 + 0.01 && sp > 0, `charge speed ${sp} should not exceed 620 px/s`);
  }
  assert.ok(speeds.filter((sp) => Math.abs(sp - 620) < 0.01).length >= 10, "charge moves at 620 px/s");
  assert.equal(hurts.length, 1, "charge hits Nova at most once");
  assert.equal(hurts[0].dmg, 24);
  assert.equal(hurts[0].fromDir, 1);
  assert.equal(hurts[0].hp, 76);
  assert.equal(h.hp, 76);
  assert.ok(wall, "bossWallHit emitted");
  assert.equal(wall.x, wallRight);
  assert.equal(wall.z, 50);
  assert.equal(wall.dir, 1);
  assert.ok(maxX <= wallRight + EPS, "boss never passes the arena edge");
  assert.ok(wallAt > chargeAt);
  assert.ok(wallAt - chargeAt >= 0.9, "charge runs across the arena");
  assert.equal(b.x, wallRight);
  assert.ok(staggerEndAt > 0, "boss left stagger");
  const staggerDur = staggerEndAt - wallAt;
  assert.ok(staggerDur >= 0.9 - EPS && staggerDur <= 0.98, `wall stagger ~0.9s (${staggerDur})`);
  assert.equal(b.state, "chase");
});

test("boss charge: hitting the wall while Nova is out of the lane still staggers 0.9s", () => {
  const { game } = reachArena(46, 3);
  const arena = game.arena;
  const h = game.hero;
  const wallRight = arena.xMax - 40;
  const b = bossSetup(game, { phase: 1, x: arena.xMin + 200, z: 40, cd: 0 });
  h.x = b.x + 420; // > 145 => charge; <= 640
  h.z = 95; // 55 lane units away => charge misses
  h.facing = -1;
  h.hp = 100;
  h.invuln = 0;
  let wallEv = null;
  let wallFrame = -1;
  let staggerFrames = 0;
  let sawStagger = false;
  for (let i = 0; i < 60 * 6; i++) {
    game.update(DT, NONE);
    for (const ev of game.drainEvents()) {
      if (ev.type === "bossWallHit" && !wallEv) {
        wallEv = ev;
        wallFrame = i;
        assert.equal(b.state, "stagger");
        assert.equal(b.staggerT, 0.9);
      }
      if (ev.type === "hurt") assert.fail("charge should miss an out-of-lane hero");
    }
    if (wallFrame >= 0) {
      if (b.state === "stagger") {
        sawStagger = true;
        staggerFrames++;
      } else break;
    }
  }
  assert.ok(wallEv, "wall hit occurred");
  assert.equal(wallEv.x, wallRight);
  assert.equal(wallEv.dir, 1);
  assert.equal(sawStagger, true);
  const staggerDur = staggerFrames * DT;
  assert.ok(staggerDur >= 0.9 - EPS && staggerDur <= 0.97, `stagger frames => ${staggerDur}s`);
  assert.equal(b.state, "chase");
  assert.equal(h.hp, 100, "no damage when out of the lane");
});

// ===========================================================================
// 13. Boss uppercut stagger + stagger lock (no infinite stun-lock)
// ===========================================================================
test("boss: uppercut staggers briefly (0.55s); fresh stagger has a short lockout", () => {
  const { game } = reachArena(44, 3);
  const arena = game.arena;
  const h = game.hero;
  const b = bossSetup(game, { phase: 1, x: arena.xMin + 520, z: 50, cd: 50, hp: 480 });
  h.x = b.x + 80;
  h.z = 50;
  h.facing = -1;
  h.hp = 100;
  resetInput(game);
  game.drainEvents();

  const hits = [];
  let staggerStartAt = -1;
  let staggerEndAt = -1;
  const events = [];
  for (let i = 0; i < 60 * 3; i++) {
    const wasStagger = b.state === "stagger";
    const strike = hits.length < 3 && staggerStartAt < 0;
    game.update(DT, inp({ strike }));
    for (const ev of game.drainEvents()) {
      events.push(ev);
      if (ev.type === "hit" && ev.kind === "boss") {
        hits.push({ stage: ev.stage, state: b.state, hp: b.hp, t: game.time });
        if (ev.stage === 2) staggerStartAt = game.time;
      }
    }
    if (staggerStartAt >= 0 && wasStagger && b.state !== "stagger" && staggerEndAt < 0) {
      staggerEndAt = game.time;
      break;
    }
  }
  assert.ok(hits.length >= 3);
  assert.equal(hits[0].stage, 0);
  assert.notEqual(hits[0].state, "stagger", "jab does not stagger the boss");
  assert.equal(hits[0].hp, 468);
  assert.equal(hits[1].stage, 1);
  assert.notEqual(hits[1].state, "stagger", "cross does not stagger the boss");
  assert.equal(hits[1].hp, 452);
  assert.equal(hits[2].stage, 2);
  assert.equal(hits[2].state, "stagger", "uppercut staggers the boss");
  assert.equal(hits[2].hp, 422);
  assert.equal(b.bossMove, null);
  assert.ok(staggerEndAt > 0, "stagger ended");
  const staggerDur = staggerEndAt - staggerStartAt;
  assert.ok(staggerDur >= 0.55 - EPS && staggerDur <= 0.64, `uppercut stagger ~0.55s (${staggerDur})`);
  assert.ok(b.staggerLock > 0.8, "fresh stagger lockout armed");

  // A second uppercut inside the lockout window deals damage but does not re-stagger.
  const hpBefore = b.hp;
  const hits2 = [];
  resetInput(game);
  for (let i = 0; i < 60 * 2; i++) {
    const strike = hits2.length < 3;
    game.update(DT, inp({ strike }));
    for (const ev of game.drainEvents()) {
      if (ev.type === "hit" && ev.kind === "boss") hits2.push({ stage: ev.stage, state: b.state, hp: b.hp });
    }
    if (hits2.length >= 3) break;
    // Boss keeps its distance; keep Nova in range for this second combo.
    if (Math.abs(b.x - h.x) > 100) {
      h.x = b.x + 80;
      h.z = b.z;
      h.facing = -1;
    }
  }
  assert.equal(hits2.length, 3);
  assert.equal(hits2[0].hp, hpBefore - 12);
  assert.equal(hits2[2].stage, 2);
  assert.equal(hits2[2].hp, hpBefore - 58);
  assert.notEqual(hits2[2].state, "stagger", "stagger lockout blocks chained uppercut stagger");
});

// ===========================================================================
// 14. Boss KO -> bossDown -> win, result, time bonus, score
// ===========================================================================
test("boss KO: bonus +5000, boss stays through bossDown beat, then win + time bonus + result", () => {
  const { game } = reachArena(45, 3);
  const arena = game.arena;
  const h = game.hero;
  const b = bossSetup(game, { phase: 1, x: arena.xMin + 520, z: 50, cd: 50, hp: 10 });
  h.x = b.x + 80;
  h.z = 50;
  h.facing = -1;
  h.hp = 100;
  game.kills = 13;
  game.bestCombo = 0; // isolate this fight's combo record
  const scoreBefore = game.score;
  resetInput(game);
  game.drainEvents();
  assert.equal(b.hp, 10);

  const koEvents = [];
  let downAt = -1;
  let downScore = -1;
  for (let i = 0; i < 60 && downAt < 0; i++) {
    game.update(DT, inp({ strike: i === 0 }));
    for (const ev of game.drainEvents()) {
      koEvents.push(ev);
      if (ev.type === "bossDown") {
        downAt = game.time;
        downScore = game.score;
      }
    }
  }
  assert.ok(downAt > 0, "bossDown fired");
  const hitEv = koEvents.find((ev) => ev.type === "hit" && ev.kind === "boss");
  assert.ok(hitEv && hitEv.ko === true && hitEv.dmg === 12 && hitEv.stage === 0 && hitEv.combo === 1);
  assert.deepEqual(koEvents.find((ev) => ev.type === "ko"), { type: "ko", x: b.x, z: b.z, kind: "boss" });
  assert.ok(koEvents.some((ev) => ev.type === "bossDown"));
  // jab 10 + KO 100*1 + boss 5000
  assert.equal(downScore, scoreBefore + 10 + 100 + 5000);
  assert.equal(game.phase, "bossDown");
  assert.equal(game.over, false);
  assert.equal(game.result, null);
  assert.equal(b.state, "dead");
  assert.equal(b.hp, 0);
  assert.ok(game.enemies.includes(b), "boss remains through the bossDown beat");
  assert.equal(game.boss, b);
  assert.equal(game.kills, 14);

  // bossDown beat (~1.4s sim; hitstop pauses the timer but not game.time).
  let frames = 0;
  while (game.phase === "bossDown" && frames < 150) {
    game.update(DT, NONE);
    for (const ev of game.drainEvents()) koEvents.push(ev);
    frames++;
    if (game.phase === "bossDown" && game.time < downAt + 1.2) {
      assert.equal(game.score, downScore, "score frozen during bossDown beat");
    }
  }
  assert.equal(game.phase, "win");
  const elapsed = game.time - downAt;
  assert.ok(elapsed >= 1.4 - EPS && elapsed <= 1.65, `bossDown beat ~1.4s (${elapsed}, frames=${frames})`);
  assert.equal(game.over, true);
  assert.deepEqual(game.enemies, []);
  assert.equal(game.boss, null);
  assert.equal(h.action, "win");
  const res = game.result;
  assert.ok(res, "result set");
  assert.equal(res.won, true);
  assert.equal(res.score, game.score);
  assert.equal(res.time, game.time);
  assert.equal(res.bestCombo, game.bestCombo);
  assert.equal(res.bestCombo, 1);
  assert.equal(res.kills, 14);
  assert.equal(res.kills, game.kills);
  const expectedBonus = Math.max(0, Math.round((240 - res.time) * 10));
  assert.ok(expectedBonus > 0, "finished well under 240s par");
  assert.equal(res.score, downScore + expectedBonus, "win score = previous + time bonus");
  const winEv = koEvents.find((ev) => ev.type === "win");
  assert.deepEqual(winEv, { type: "win", score: res.score, time: res.time });

  // Frozen after win.
  const t = game.time;
  const s = game.score;
  game.update(DT, inp({ mx: -1, strike: true, dash: true }));
  assert.equal(game.time, t);
  assert.equal(game.score, s);
  assert.equal(game.phase, "win");
  assert.equal(game.result, res);
});

// ===========================================================================
// 15. Lose: hero KO -> lose state, result, events, freeze
// ===========================================================================
test("lose: Nova dies to grunts -> lose state, result {won:false}, combo reset on hurt, frozen", () => {
  const game = createGame(13);
  const h = game.hero;
  game.combo = 9;
  game.comboT = 2.0;
  game.bestCombo = 9;
  game.drainEvents();
  resetInput(game);

  const events = [];
  const hurts = [];
  let loseEv = null;
  let firstHurtMeta = null;
  let maxTime = 0;
  for (let i = 0; i < 60 * 45 && !loseEv; i++) {
    game.update(DT, NONE);
    const evs = game.drainEvents();
    events.push(...evs);
    for (const ev of evs) {
      if (ev.type === "hurt") {
        hurts.push({ dmg: ev.dmg, hp: ev.hp, fromDir: ev.fromDir, t: game.time });
        if (hurts.length === 1) {
          firstHurtMeta = {
            action: h.action,
            invuln: h.invuln,
            flash: h.flash,
            combo: game.combo,
            comboT: game.comboT,
            bestCombo: game.bestCombo,
            score: game.score,
            hp: h.hp,
          };
        }
      }
      if (ev.type === "lose") loseEv = ev;
    }
    maxTime = game.time;
  }
  assert.ok(loseEv, "lose event fired");
  assert.ok(Number.isFinite(loseEv.x) && Number.isFinite(loseEv.z));
  assert.equal(events.filter((ev) => ev.type === "lose").length, 1);
  assert.ok(hurts.length >= 2, `3 grunts should land multiple hits (${hurts.length})`);
  assert.ok(hurts.every((x) => x.dmg === 8 && x.fromDir === -1));
  assert.deepEqual(hurts.slice(0, -1).map((x) => x.hp).concat(0), hurts.map((x) => x.hp));
  assert.equal(hurts[hurts.length - 1].hp, 0);
  assert.equal(hurts[0].hp, 92);
  assert.equal(firstHurtMeta.action, "hurt");
  assert.ok(firstHurtMeta.invuln > 0.5 && firstHurtMeta.invuln <= 0.6);
  assert.ok(firstHurtMeta.flash > 0);
  assert.equal(firstHurtMeta.combo, 0, "combo reset on first hurt");
  assert.equal(firstHurtMeta.comboT, 0);
  assert.equal(firstHurtMeta.bestCombo, 9);
  assert.equal(firstHurtMeta.score, 0);
  // 0.6s invulnerability between hits.
  for (let i = 1; i < hurts.length; i++) {
    assert.ok(hurts[i].t - hurts[i - 1].t >= 0.6 - 2 * DT, `hurt i-frames gap ${hurts[i].t - hurts[i - 1].t}`);
  }

  assert.equal(game.phase, "lose");
  assert.equal(game.over, true);
  assert.equal(h.hp, 0);
  assert.equal(h.action, "down");
  assert.equal(game.combo, 0);
  const res = game.result;
  assert.ok(res);
  assert.deepEqual(
    { won: res.won, score: res.score, bestCombo: res.bestCombo, kills: res.kills },
    { won: false, score: 0, bestCombo: 9, kills: 0 },
  );
  assert.ok(Math.abs(res.time - game.time) < EPS && res.time > 0);
  assert.ok(Math.abs(res.time - maxTime) < EPS);

  // Frozen after game over.
  const t = game.time;
  const x = h.x;
  game.update(DT, inp({ mx: 1, strike: true, dash: true }));
  assert.equal(game.time, t);
  assert.equal(h.x, x);
  assert.equal(game.phase, "lose");
  assert.equal(game.result, res);
});

// ===========================================================================
// 16. Full playthrough with input-only bot: win, score cap < 100000, event contract
// ===========================================================================
test("full run: input-only bot clears all 4 arenas and wins; score < 100000; all events well-formed", () => {
  const game = createGame(1);
  const bot = makeBot();
  const events = [];
  const ok = runBotUntil(game, bot, events, (g) => g.over, 300);
  assert.equal(ok, true, "bot should finish the game");
  assert.equal(game.phase, "win");
  assert.equal(game.over, true);
  const res = game.result;
  assert.ok(res && res.won === true);
  assert.equal(res.kills, 14, "3 + 3 + 3 + 4 + boss = 14 kills");
  assert.equal(game.kills, 14);
  assert.ok(res.time < 240, `bot wins under par (time ${res.time})`);
  assert.ok(res.score > 0);
  assert.ok(res.score < 100000, `score ${res.score} must stay under the API cap of 100000`);
  assert.ok(res.score === game.score && res.bestCombo === game.bestCombo && res.kills === game.kills);
  assert.ok(res.bestCombo >= 6, "combo multiplier tiers were reached");
  assert.equal(game.hero.action, "win");
  assert.equal(game.boss, null);
  assert.equal(game.enemies.length, 0);
  assert.equal(game.projectiles.length, 0);

  const by = (t) => events.filter((ev) => ev.type === t);
  assert.deepEqual(by("arenaStart").map((ev) => [ev.arena, ev.name]), [
    [0, "5TH & HERO"], [1, "MARKET STREET"], [2, "THE DOCKS"], [3, "CITY HALL"],
  ]);
  assert.deepEqual(by("go").map((ev) => ev.arena), [1, 2, 3]);
  assert.deepEqual(by("waveClear").map((ev) => [ev.arena, ev.wave, ev.bonus]), [
    [0, 0, 500], [1, 0, 500], [1, 1, 500], [2, 0, 500],
  ]);
  assert.deepEqual(by("arenaClear").map((ev) => [ev.arena, ev.bonus]), [[0, 300], [1, 300], [2, 300]]);
  assert.equal(by("spawn").length, 14);
  assert.equal(by("ko").length, 14);
  assert.equal(by("win").length, 1);
  assert.equal(by("bossIntro").length, 1);
  assert.equal(by("bossPhase").length, 1);
  assert.equal(by("bossPhase")[0].phase, 2);
  assert.equal(by("bossDown").length, 1);
  assert.ok(by("bossWindup").length >= 1 && by("bossWindup").every((ev) => ev.kind === "slam" || ev.kind === "charge"));
  assert.ok(by("bossSlam").length >= 1);
  assert.ok(by("bossChargeStart").length >= 1);
  assert.ok(by("bossWallHit").length >= 1);
  assert.equal(by("lose").length, 0);
  assert.ok(by("hit").length >= 100);
  assert.ok(by("swing").length >= by("hit").length);
  assert.ok(by("throw").length >= 1 && by("bottleBreak").length >= 1);

  // Every event has only known types and finite fields.
  for (const ev of events) {
    assert.ok(ALLOWED_EVENTS.has(ev.type), `unknown event type ${ev.type}`);
    for (const [k, v] of Object.entries(ev)) {
      if (typeof v === "number") assert.ok(Number.isFinite(v), `non-finite ${k} on ${ev.type}`);
    }
    if (ev.type === "waveClear" || ev.type === "arenaClear") assert.ok(ev.bonus > 0 && Number.isFinite(ev.arena));
    if (ev.type === "hit") {
      assert.ok([0, 1, 2].includes(ev.stage));
      assert.ok(typeof ev.heavy === "boolean" && typeof ev.ko === "boolean");
      assert.ok(typeof ev.kind === "string" && Number.isFinite(ev.targetId) && ev.combo >= 1);
    }
    if (ev.type === "swing") assert.ok([0, 1, 2].includes(ev.stage) && (ev.facing === 1 || ev.facing === -1));
    if (ev.type === "hurt") assert.ok(ev.dmg > 0 && ev.hp >= 0 && (ev.fromDir === 1 || ev.fromDir === -1));
    if (ev.type === "bossWindup") assert.ok((ev.facing === 1 || ev.facing === -1) && (ev.kind === "slam" || ev.kind === "charge"));
    if (ev.type === "bossSlam") assert.ok(ev.facing === 1 || ev.facing === -1);
    if (ev.type === "dash") assert.ok(ev.dir === 1 || ev.dir === -1);
    if (ev.type === "throw") assert.ok(ev.dir === 1 || ev.dir === -1);
  }
  const win = by("win")[0];
  assert.equal(win.score, res.score);
  assert.equal(win.time, res.time);
});

// ===========================================================================
// 17. Determinism: same seed + same inputs => identical state hash
// ===========================================================================
test("determinism: same seed + inputs => identical state hash; different seed differs", () => {
  const snapshot = (seed, seconds) => {
    const game = createGame(seed);
    const bot = makeBot();
    const frames = Math.ceil(seconds / DT);
    for (let i = 0; i < frames && !game.over; i++) game.update(DT, bot(game));
    return JSON.stringify(game);
  };
  const a = snapshot(7, 55);
  const b = snapshot(7, 55);
  assert.equal(a, b, "two runs with seed 7 must be byte-identical");
  const hashA = createHash("sha256").update(a).digest("hex");
  const hashB = createHash("sha256").update(b).digest("hex");
  assert.equal(hashA, hashB);
  assert.equal(hashA.length, 64);

  const c = snapshot(8, 55);
  const hashC = createHash("sha256").update(c).digest("hex");
  assert.notEqual(hashC, hashA, "different seed produces a different state hash");

  // Full-run determinism including end result.
  const full = (seed) => {
    const game = createGame(seed);
    const bot = makeBot();
    const evs = [];
    const done = runBotUntil(game, bot, evs, (g) => g.over, 300);
    assert.equal(done, true);
    const h = createHash("sha256");
    h.update(JSON.stringify(game));
    h.update(JSON.stringify(evs));
    return { hash: h.digest("hex"), result: game.result };
  };
  const f1 = full(2);
  const f2 = full(2);
  assert.equal(f1.hash, f2.hash);
  assert.deepEqual(f1.result, f2.result);
  assert.ok(f1.result.won && f1.result.score < 100000);
});

// ===========================================================================
// 18. dt tolerance + malformed inputs
// ===========================================================================
test("update: dt in (0, 0.05] substeps safely, malformed inputs are ignored, state stays finite", () => {
  // 0.05s steps: 300 updates = 15s exactly, no blowups.
  const gA = createGame(71);
  const botA = makeBot();
  for (let i = 0; i < 300; i++) gA.update(0.05, botA(gA));
  assert.ok(Math.abs(gA.time - 15) < 1e-9, `time should equal 15 (${gA.time})`);
  const heroMaxX = (g) => {
    if (g.phase === "go" && g.arenaIndex < 3) return ARENAS[g.arenaIndex + 1].xMin + 130;
    return g.arena.xMax;
  };
  const checkFinite = (g, label) => {
    assert.ok(Number.isFinite(g.time) && g.time >= 0, `${label} time`);
    assert.ok(Number.isFinite(g.hero.x) && g.hero.x >= g.arena.xMin - 1e-6 && g.hero.x <= heroMaxX(g) + 1e-6, `${label} hero.x ${g.hero.x} phase=${g.phase} arena=${g.arenaIndex}`);
    assert.ok(g.hero.z >= 0 - 1e-6 && g.hero.z <= 100 + 1e-6, `${label} hero.z`);
    assert.ok(g.hero.hp >= 0 && g.hero.hp <= 100, `${label} hero.hp`);
    for (const e of g.enemies) {
      assert.ok(Number.isFinite(e.x) && Number.isFinite(e.z) && Number.isFinite(e.hp), `${label} enemy finite`);
      assert.ok(e.z >= -1e-6 && e.z <= 100 + 1e-6, `${label} enemy.z`);
      assert.ok(e.x >= g.arena.xMin - 1e-6 && e.x <= g.arena.xMax + 1e-6, `${label} enemy.x`);
      assert.ok(e.alt >= -1e-6, `${label} enemy.alt`);
    }
  };
  checkFinite(gA, "0.05 step");

  // 1/60s steps for 15s: same invariants.
  const gB = createGame(71);
  const botB = makeBot();
  for (let i = 0; i < 900; i++) gB.update(1 / 60, botB(gB));
  checkFinite(gB, "1/60 step");
  assert.ok(gA.hero.hp >= 0 && gB.hero.hp >= 0);
  assert.ok(gA.kills > 0 || gA.phase === "go" || gA.phase === "clear");

  // Malformed inputs / dt do not throw or poison state.
  const gC = createGame(72);
  const t0 = gC.time;
  gC.update(0, inp({ mx: 1 }));
  gC.update(-1, inp({ mx: 1 }));
  gC.update(NaN, inp({ mx: 1 }));
  gC.update(Infinity, inp({ mx: 1 }));
  gC.update("0.016", inp({ mx: 1 }));
  assert.equal(gC.time, t0, "invalid dt ignored");
  gC.update(0.5, null); // clamped to 0.05, missing input tolerated
  assert.ok(gC.time > t0 + 0.049 && gC.time <= t0 + 0.05 + 1e-9, `dt clamped to 0.05 (${gC.time - t0})`);
  gC.update(0.02, { mx: NaN, mz: Infinity, strike: "yes", dash: 1 });
  gC.update(0.02, {});
  checkFinite(gC, "malformed inputs");
  // Strike/dash edge detection survives missing/falsy values.
  step(gC, 60, inp({ strike: true }));
  gC.update(0.02, { strike: false });
  gC.update(0.02, {});
  checkFinite(gC, "after held strike");
});

// ===========================================================================
// 19. Auto-facing rules
// ===========================================================================
test("auto-facing: new strikes face nearest enemy within 130px when not moving; input wins while moving", () => {
  const game = createGame(61);
  const e = soloEnemy(game, "grunt", 0, 0);
  const h = game.hero;
  h.x = 600;
  h.z = 50;
  e.z = 50;
  e.hp = 100;
  const pinAt = (x) => {
    e.x = x;
    e.z = 50;
    e.state = "chase";
    e.stateT = 0;
    e.attackCooldown = 99;
    e.facing = 1;
  };
  const tapStrike = (pinX, move = {}) => {
    resetInput(game);
    game.drainEvents();
    const out = [];
    pinAt(pinX);
    game.update(DT, inp({ strike: true, ...move }));
    out.push(...game.drainEvents());
    for (let i = 0; i < 45; i++) {
      pinAt(pinX);
      game.update(DT, NONE);
      out.push(...game.drainEvents());
    }
    return out.filter((ev) => ev.type === "swing");
  };

  // 1) enemy 80px to the left, standing still -> auto-face left.
  h.facing = 1;
  let swings = tapStrike(520);
  assert.equal(swings.length, 1);
  assert.equal(swings[0].facing, -1);
  assert.equal(h.facing, -1);

  // 2) enemy 100px to the right -> auto-face right.
  h.facing = -1;
  swings = tapStrike(700);
  assert.equal(swings[0].facing, 1);
  assert.equal(h.facing, 1);

  // 3) enemy 200px to the left (outside 130px) -> keep facing right.
  h.facing = 1;
  swings = tapStrike(400);
  assert.equal(swings[0].facing, 1);
  assert.equal(h.facing, 1);

  // 4) moving right while enemy is 80px to the left -> input direction wins (no auto-face).
  h.facing = -1;
  swings = tapStrike(520, { mx: 1 });
  assert.equal(swings[0].facing, 1);
  assert.equal(h.facing, 1);

  // 5) moving left while enemy is 100px to the right -> input wins (faces left).
  h.facing = 1;
  h.x = 600;
  swings = tapStrike(700, { mx: -1 });
  assert.equal(swings[0].facing, -1);
  assert.equal(h.facing, -1);
});

// ===========================================================================
// 20. Static guards: pure module, no DOM / canvas / three / Math.random / imports
// ===========================================================================
test("purity: game.js uses no Math.random, DOM/canvas, Three.js, timers or imports", () => {
  const src = readFileSync(new URL("../game.js", import.meta.url), "utf8");
  assert.ok(src.length > 1000);
  assert.equal(/Math\.random/.test(src), false, "no Math.random");
  assert.equal(/\b(document|window|canvas|HTMLCanvasElement|requestAnimationFrame|localStorage|fetch)\b/.test(src), false, "no DOM/browser APIs");
  assert.equal(/from\s+["']three|three\.module|THREE\./.test(src), false, "no Three.js");
  assert.equal(/Date\.now|performance\.now|new Date\b/.test(src), false, "no wall-clock time");
  assert.equal(/^\s*import\s/m.test(src), false, "game.js has no imports");
  assert.equal(/\brequire\s*\(/.test(src), false, "no CommonJS require");
  assert.ok(/export function createGame\s*\(/.test(src));
  assert.ok(/export const Z_MIN\s*=\s*0/.test(src) && /export const Z_MAX\s*=\s*100/.test(src));
  assert.ok(/export const WORLD_W\s*=\s*6760/.test(src));
  assert.ok(/export const ARENAS\s*=/.test(src));
});
