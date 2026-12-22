// SKYBOUND 2.0 — STREET BRAWLER sim tests (SB-057 verification).
// Pure node:test, no browser/DOM. Run:
//   node --test apps/skybound/test/game.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createGame, ARENAS, WORLD_W, Z_MIN, Z_MAX } from "../game.js";

const STEP = 1 / 60;

function advance(g, n, input = {}, ev = null) {
  for (let i = 0; i < n; i++) {
    g.update(STEP, input);
    if (ev) ev.push(...g.drainEvents());
  }
}
function advanceSec(g, sec, input = {}, ev = null) {
  advance(g, Math.round(sec * 60), input, ev);
}
function eventsSince(g, ev, from = 0) {
  return ev.slice(from);
}

// Freeze a live enemy in a harmless 1.2e9s wind-up so tests can control timing.
function freeze(e) {
  if (e.state === "dead" || e.remove) return;
  e.state = "windup";
  e.stateT = 0;
  e.windupDur = 1.2e9;
  e.attackDur = 0.1;
  e.recoverDur = 0.1;
  e.attackCooldown = 1e9;
  e.facing = -1;
  if (e.kind === "boss") {
    e.bossMove = "slam";
    e.staggerLock = 0;
  }
}
function pinHero(g, e, gap = 48) {
  const h = g.hero;
  h.x = Math.max(g.arena.xMin + 2, e.x - gap);
  h.z = e.z;
  h.facing = 1;
}

// Strike a frozen enemy until it is dead. Returns events collected.
function killFrozen(g, e, ev) {
  const start = ev.length;
  g.projectiles.length = 0;
  for (let i = 0; i < 1200; i++) {
    if (e.state === "dead" || e.remove) break;
    if (e.state === "chase" || (e.state === "windup" && e.stateT > 0.05)) freeze(e);
    for (const o of g.enemies) if (o !== e && o.state !== "dead" && o.state !== "launched" && o.state !== "hurt") freeze(o);
    g.hero.hp = Math.max(g.hero.hp, 80);
    pinHero(g, e);
    g.update(STEP, { strike: true });
    ev.push(...g.drainEvents());
  }
  assert.ok(e.state === "dead" || e.remove, `enemy ${e.id} (${e.kind}) should die`);
  return ev.slice(start);
}

// Clear the current arena (all waves) and walk into the next one.
function clearAndWalk(g, ev, opts = {}) {
  let guard = 0;
  while (g.arenaIndex === (opts.from ?? g.arenaIndex) && g.phase !== "win" && g.phase !== "lose") {
    assert.ok(guard++ < 60 * 240, "clearAndWalk did not finish in 240 sim-seconds");
    if (g.phase === "fight" || g.phase === "boss") {
      const live = g.enemies.filter((e) => e.state !== "dead");
      if (live.length === 0) { advance(g, 1, {}, ev); continue; }
      if (g.hero.hp < 40) g.hero.hp = 100; // harness: keep long scripted runs alive
      for (const e of live) {
        if (e.state === "dead") continue;
        killFrozen(g, e, ev);
      }
      advance(g, 1, {}, ev);
    } else {
      // clear / go / bossDown
      if (g.phase === "go") advance(g, 1, { mx: 1 }, ev);
      else advance(g, 1, {}, ev);
    }
  }
}

test("boot: arena 0 wave 0 spawns three grunts + arenaStart/spawn events", () => {
  const g = createGame(7);
  assert.equal(g.phase, "fight");
  assert.equal(g.arenaIndex, 0);
  assert.equal(g.waveIndex, 0);
  assert.equal(g.enemies.length, 3);
  assert.deepEqual(g.enemies.map((e) => e.kind), ["grunt", "grunt", "grunt"]);
  assert.equal(g.hero.hp, 100);
  assert.equal(g.hero.maxHp, 100);
  assert.equal(g.score, 0);
  assert.equal(g.result, null);
  const ev = g.drainEvents();
  assert.ok(ev.some((e) => e.type === "arenaStart" && e.arena === 0));
  assert.equal(ev.filter((e) => e.type === "spawn").length, 3);
  // freeze key exported constants
  assert.equal(Z_MIN, 0);
  assert.equal(Z_MAX, 100);
  assert.equal(ARENAS.length, 4);
  assert.equal(WORLD_W, 6760);
  assert.equal(ARENAS[3].camX, 5400);
});

test("movement: 8-way moves hero; lane and arena clamps hold", () => {
  const g = createGame(11);
  for (const e of g.enemies) freeze(e);
  g.enemies.length = 1;
  g.enemies[0].x = g.arena.xMin + 24;
  g.enemies[0].z = 4;
  const x0 = g.hero.x, z0 = g.hero.z;
  const ev = [];
  advanceSec(g, 0.5, { mx: 1, mz: 1 }, ev);
  assert.ok(g.hero.x > x0 + 60, "moves right");
  assert.ok(g.hero.z > z0 + 30, "moves down-lane");
  assert.equal(g.hero.action, "run");
  assert.ok(g.hero.runPhase >= 0 && g.hero.runPhase < 1, "run cycle advances");
  // hold up+right long: z clamps to Z_MIN, x clamps to arena xMax
  advanceSec(g, 5, { mx: 1, mz: -1 });
  assert.equal(g.hero.z, Z_MIN);
  assert.equal(g.hero.x, g.arena.xMax);
  advanceSec(g, 6, { mx: -1, mz: 1 });
  assert.equal(g.hero.z, Z_MAX);
  assert.equal(g.hero.x, g.arena.xMin);
  // blocks fighting during attack? (not tested) — action returns to idle
  advance(g, 1, {});
  assert.equal(g.hero.action, "idle");
});

test("combo: hold strike chains jab → cross → uppercut, scores, and times out", () => {
  const g = createGame(21);
  const e = g.enemies[0];
  g.enemies.length = 1;
  e.hp = 600; e.maxHp = 600;
  freeze(e);
  pinHero(g, e, 46);
  const ev = [];
  // hold strike enough for the 3-stage chain
  for (let i = 0; i < 70; i++) {
    pinHero(g, e, 46);
    g.update(STEP, { strike: true });
    ev.push(...g.drainEvents());
  }
  const swings = ev.filter((x) => x.type === "swing").map((x) => x.stage);
  assert.deepEqual(swings.slice(0, 3), [0, 1, 2], "jab, cross, uppercut");
  const hits = ev.filter((x) => x.type === "hit");
  assert.ok(hits.length >= 3, "3 hits landed");
  assert.equal(hits[0].stage, 0);
  assert.equal(hits[1].stage, 1);
  assert.equal(hits[2].stage, 2);
  assert.equal(hits[2].heavy, true);
  assert.equal(g.bestCombo >= 3, true);
  assert.ok(g.score >= 10 + 12 + 25, "score increased by at least the base values");
  // combo timeout: no hits for 2.3 s resets combo
  assert.ok(g.combo >= 3);
  advanceSec(g, 2.3, {});
  assert.equal(g.combo, 0);
  assert.equal(g.comboT, 0);
  // a fresh strike after the timeout starts back at stage 0
  ev.length = 0;
  pinHero(g, e, 46);
  g.update(STEP, { strike: true });
  g.update(STEP, { strike: false });
  advanceSec(g, 0.4, { strike: false }, ev);
  assert.equal(ev.find((x) => x.type === "swing").stage, 0);
});

test("uppercut launches a grunt: launch → down → getup → chase", () => {
  const g = createGame(22);
  const e = g.enemies[0];
  g.enemies.length = 1;
  e.hp = 500; e.maxHp = 500;
  freeze(e);
  pinHero(g, e, 46);
  const ev = [];
  let launched = false, maxAlt = 0, sawDown = false, sawGetup = false, sawChaseAfter = false;
  for (let i = 0; i < 60 * 8 && !sawChaseAfter; i++) {
    pinHero(g, e, 46);
    // release strike once the uppercut lands so the enemy can land
    const hold = !launched;
    g.update(STEP, { strike: hold });
    ev.push(...g.drainEvents());
    if (e.state === "launched") { launched = true; if (i < 600) e.x = Math.min(e.x, g.arena.xMax - 20); }
    maxAlt = Math.max(maxAlt, e.alt || 0);
    if (launched && e.state === "down") sawDown = true;
    if (sawDown && e.state === "getup") sawGetup = true;
    if (sawGetup && e.state === "chase") sawChaseAfter = true;
  }
  assert.ok(launched, "grunt entered launched");
  assert.ok(maxAlt > 10, `grunt went airborne (maxAlt ${maxAlt.toFixed(1)})`);
  assert.ok(sawDown, "grunt landed in down");
  assert.ok(sawGetup, "grunt got up");
  assert.ok(sawChaseAfter, "grunt re-entered chase");
  const upperHit = ev.find((x) => x.type === "hit" && x.stage === 2);
  assert.ok(upperHit && upperHit.heavy === true);
});

test("enemy wind-up ≥ 0.35s before damage, and max 2 attackers at once", () => {
  const g = createGame(31);
  // Stand still in the middle of the lane, close enough to be reached.
  g.hero.hp = 100;
  const ev = [];
  let maxAttackers = 0, lastHp = 100, windupStart = new Map();
  let sawDamage = false;
  let firstDamageDelay = null;
  for (let i = 0; i < 60 * 14; i++) {
    g.update(STEP, {});
    ev.push(...g.drainEvents());
    let attackers = 0;
    for (const e of g.enemies) {
      if (["windup", "attack", "recover", "charge"].includes(e.state)) attackers++;
      if (!windupStart.has(e.id) && e.state === "windup") windupStart.set(e.id, g.time);
      if (windupStart.has(e.id) && e.state !== "windup") {
        // windup ended: must have lasted >= 0.35s (unless hit out of it)
        const dur = g.time - windupStart.get(e.id);
        if (dur < 1.0) assert.ok(dur >= 0.35 - 1e-6, `windup lasted ${dur.toFixed(3)}s for ${e.kind}`);
        windupStart.delete(e.id);
      }
    }
    maxAttackers = Math.max(maxAttackers, attackers);
    for (const x of ev) {
      if (x.type === "hurt" && firstDamageDelay === null) {
        firstDamageDelay = g.time;
        assert.ok(g.time >= 0.35, "no damage before a 0.35s wind-up");
        sawDamage = true;
      }
    }
    if (g.hero.hp < lastHp) { lastHp = g.hero.hp; sawDamage = true; }
    // keep hero alive for the observation window
    if (g.hero.hp < 30) { g.hero.hp = 100; if (g.hero.action === "hurt" || g.hero.action === "down") { /* let hit resolve */ } }
    if (sawDamage && i > 60 * 9) break;
  }
  assert.ok(sawDamage, "grunts landed at least one hit");
  assert.ok(maxAttackers <= 2, `attackers at once = ${maxAttackers} (max 2)`);
});

test("thrower: wind-up throws a bottle that hits; dash i-frames avoid it", () => {
  // Reach arena 1 (thrower in wave 0) by clearing arena 0.
  const g = createGame(41);
  const ev = [];
  clearAndWalk(g, ev, { from: 0 });
  assert.equal(g.arenaIndex, 1);
  assert.ok(g.enemies.some((e) => e.kind === "thrower"));
  const thrower = g.enemies.find((e) => e.kind === "thrower");
  for (const e of [...g.enemies]) if (e !== thrower) g.enemies.splice(g.enemies.indexOf(e), 1);
  // Move hero 300px away on the thrower's lane, facing it.
  g.hero.x = thrower.x - 300;
  g.hero.z = thrower.z;
  if (g.hero.x < g.arena.xMin) { g.hero.x = g.arena.xMin + 20; thrower.x = g.hero.x + 300; thrower.z = g.hero.z; }
  thrower.state = "chase"; thrower.stateT = 0; thrower.attackCooldown = 0;
  // wait for the wind-up to start
  let sawWindup = false, throwAt = null, hitAt = null, hpBefore = g.hero.hp;
  let shots = 0;
  for (let i = 0; i < 60 * 5 && !hitAt; i++) {
    g.update(STEP, {});
    ev.push(...g.drainEvents());
    for (const x of ev) {
      if (x.type === "throw" && !throwAt) { throwAt = g.time; shots++; }
      if (x.type === "bottleHit" && !hitAt) hitAt = g.time;
    }
    if (!sawWindup && thrower.state === "windup") sawWindup = true;
  }
  assert.ok(sawWindup, "thrower wound up");
  assert.ok(throwAt !== null, "throw event fired");
  assert.ok(hitAt !== null, "bottle hit hero");
  assert.ok(g.hero.hp < hpBefore, "hero took bottle damage");
  assert.ok(hitAt - throwAt >= 0.35, "bottle flew after wind-up");
  assert.ok(ev.some((x) => x.type === "bottleBreak"));

  // Fresh run: same setup, dash as the bottle arrives → no hit.
  const g2 = createGame(42);
  const ev2 = [];
  clearAndWalk(g2, ev2, { from: 0 });
  const th2 = g2.enemies.find((e) => e.kind === "thrower");
  for (const e of [...g2.enemies]) if (e !== th2) g2.enemies.splice(g2.enemies.indexOf(e), 1);
  g2.hero.x = th2.x - 300; g2.hero.z = th2.z;
  if (g2.hero.x < g2.arena.xMin) { g2.hero.x = g2.arena.xMin + 20; th2.x = g2.hero.x + 300; th2.z = g2.hero.z; }
  th2.state = "chase"; th2.stateT = 0; th2.attackCooldown = 0;
  let dashed = false, hit2 = false;
  const hp2 = g2.hero.hp;
  for (let i = 0; i < 60 * 5 && !(dashed && i > 0 && g2.projectiles.every((p) => p.kind !== "bottle")); i++) {
    const bottle = g2.projectiles.find((p) => p.kind === "bottle");
    const near = bottle && Math.abs(bottle.x - g2.hero.x) < 46;
    if (near && !dashed) {
      // dash THROUGH the bottle (toward it) with i-frames
      g2.update(STEP, { dash: true, mx: 1, mz: 0 });
      g2.update(STEP, { dash: false, mx: 1, mz: 0 });
      dashed = true;
    } else {
      g2.update(STEP, {});
    }
    ev2.push(...g2.drainEvents());
    if (ev2.some((x) => x.type === "bottleHit")) hit2 = true;
  }
  assert.ok(dashed, "dashed as the bottle arrived");
  assert.equal(hit2, false, "no bottleHit during dash i-frames");
  assert.equal(g2.hero.hp, hp2, "dash avoided damage");
  assert.ok(ev2.some((x) => x.type === "bottleBreak"));
});

test("bruiser super armor: light hits do not flinch, uppercut does", () => {
  // Reach arena 1 wave 1 (clears wave 0 first): has a bruiser.
  const g = createGame(51);
  const ev = [];
  clearAndWalk(g, ev, { from: 0 });
  assert.equal(g.arenaIndex, 1);
  const live = g.enemies.filter((e) => e.state !== "dead");
  for (const e of live) if (e.kind !== "bruiser") freeze(e);
  for (const e of live) if (e.kind !== "bruiser") killFrozen(g, e, ev);
  let bruiser = null;
  for (let i = 0; i < 60 * 10 && !bruiser; i++) {
    g.update(STEP, {});
    ev.push(...g.drainEvents());
    if (g.phase === "fight" && g.waveIndex === 1) bruiser = g.enemies.find((e) => e.kind === "bruiser" && e.state !== "dead");
  }
  assert.ok(bruiser, "bruiser spawned in wave 2");
  assert.equal(g.enemies.filter((e) => e.state !== "dead").length, 3);
  for (const e of g.enemies) if (e !== bruiser) freeze(e);
  for (let i = 0; i < 60 * 3; i++) { advance(g, 1, {}, ev); if (bruiser.state !== "spawn") break; }
  bruiser.state = "windup"; bruiser.stateT = 0; bruiser.windupDur = 1.2e9; bruiser.attackCooldown = 1e9; bruiser.facing = -1;
  pinHero(g, bruiser, 56);
  const hp0 = bruiser.hp;
  // Single jab only (press → release): must not flinch the bruiser.
  const start = ev.length;
  g.update(STEP, { strike: true });
  for (let i = 0; i < 20; i++) { pinHero(g, bruiser, 56); g.update(STEP, { strike: false }); }
  ev.push(...g.drainEvents());
  const jab = eventsSince(g, ev, start).find((x) => x.type === "hit" && x.kind === "bruiser");
  assert.ok(jab && jab.stage === 0, "jab landed on bruiser");
  assert.equal(jab.dmg >= 8, true);
  assert.equal(bruiser.hp, hp0 - jab.dmg, "damage always counts");
  assert.equal(bruiser.state, "windup", "super armor: jab did not flinch");
  // Full held chain: uppercut eventually flinches it.
  const hp1 = bruiser.hp;
  const start2 = ev.length;
  let sawHurt = false, sawUpper = false;
  for (let i = 0; i < 90; i++) {
    pinHero(g, bruiser, 56);
    g.update(STEP, { strike: true });
    ev.push(...g.drainEvents());
    for (const x of eventsSince(g, ev, start2)) {
      if (x.type === "hit" && x.stage === 2) sawUpper = true;
    }
    if (bruiser.state === "hurt") { sawHurt = true; break; }
  }
  assert.ok(sawUpper, "uppercut landed on bruiser");
  assert.ok(sawHurt, "uppercut flinched the bruiser");
  assert.ok(bruiser.hp < hp1, "more damage counted");
});

test("wave clear → clear beat → GO → walk to next arena (arenaStart + arenaClear)", () => {
  const g = createGame(61);
  const ev = [];
  // kill arena 0 wave
  for (const e of [...g.enemies]) killFrozen(g, e, ev);
  let sawClear = false, sawGo = false;
  for (let i = 0; i < 60 * 5; i++) {
    g.update(STEP, { mx: 1 });
    ev.push(...g.drainEvents());
    if (g.phase === "clear") sawClear = true;
    if (g.phase === "go") { sawGo = true; break; }
  }
  assert.ok(sawClear, "enters clear beat");
  assert.ok(sawGo, "enters go phase");
  assert.ok(ev.some((x) => x.type === "waveClear" && x.bonus === 500));
  assert.ok(ev.some((x) => x.type === "arenaClear" && x.bonus === 300));
  assert.ok(ev.some((x) => x.type === "go" && x.arena === 1));
  // walk right through the travel gap until arena 1 starts
  for (let i = 0; i < 60 * 12 && g.arenaIndex === 0; i++) {
    g.update(STEP, { mx: 1 });
    ev.push(...g.drainEvents());
  }
  assert.equal(g.arenaIndex, 1);
  assert.equal(g.phase, "fight");
  assert.equal(g.arena.name, "MARKET STREET");
  assert.ok(ev.some((x) => x.type === "arenaStart" && x.arena === 1));
  assert.equal(g.enemies.filter((e) => e.state !== "dead").length, 3);
});

test("boss: intro, slam, charge + wall stagger, uppercut stagger, phase 2 shockwaves", () => {
  const g = createGame(71);
  const ev = [];
  // clear arenas 0..2 and walk into City Hall
  for (let a = 0; a < 3; a++) clearAndWalk(g, ev, { from: a });
  assert.equal(g.arenaIndex, 3);
  assert.equal(g.phase, "boss");
  const boss = g.boss;
  assert.ok(boss && boss.kind === "boss");
  assert.equal(boss.maxHp, 480);
  assert.ok(ev.some((x) => x.type === "bossIntro"));
  // let the boss finish spawning
  for (let i = 0; i < 60 * 3; i++) { g.update(STEP, {}); ev.push(...g.drainEvents()); if (boss.state === "chase") break; }
  assert.equal(boss.state, "chase");

  // ---- slam: hero stands in front, measure telegraph → bossSlam → hurt
  g.hero.hp = 100; g.hero.action = "idle"; g.hero.invuln = 0;
  g.hero.x = boss.x - 90; g.hero.z = boss.z;
  boss.attackCooldown = 0; boss.state = "chase"; boss.stateT = 0;
  let windupAt = null, slamAt = null, hurtAt = null, hurtDmg = null;
  for (let i = 0; i < 60 * 3 && !slamAt; i++) {
    g.update(STEP, {});
    ev.push(...g.drainEvents());
    for (const x of ev) {
      if (x.type === "bossWindup" && x.kind === "slam" && windupAt === null) windupAt = g.time;
      if (x.type === "bossSlam" && slamAt === null) { slamAt = g.time; break; }
    }
  }
  assert.ok(windupAt !== null, "bossWindup slam emitted");
  assert.ok(slamAt !== null, "bossSlam emitted");
  assert.ok(slamAt - windupAt >= 0.35, `slam telegraph ${(slamAt - windupAt).toFixed(3)}s >= 0.35s`);
  for (let i = 0; i < 12; i++) { g.update(STEP, {}); ev.push(...g.drainEvents()); }
  const hurtEv = ev.find((x) => x.type === "hurt" && x.dmg === 20);
  assert.ok(hurtEv, "slam hurt hero for 20");
  assert.equal(g.hero.hp, 80);

  // ---- charge + wall stagger (hero far on the far side; boss charges to wall)
  // let boss recover, hero moves out of the charge lane (different z)
  for (let i = 0; i < 60 * 3; i++) { g.update(STEP, {}); ev.push(...g.drainEvents()); if (boss.state === "chase") break; }
  g.hero.hp = 100; g.hero.action = "idle"; g.hero.invuln = 0; g.hero.z = 95;
  g.hero.x = g.arena.xMin + 120;
  boss.x = g.arena.xMax - 420; boss.z = 20; boss.attackCooldown = 0; boss.state = "chase"; boss.stateT = 0; boss.facing = -1;
  let sawCharge = false, sawWall = false, sawStagger = false;
  const chargeStart = () => ev.find((x) => x.type === "bossChargeStart");
  for (let i = 0; i < 60 * 6 && !sawStagger; i++) {
    g.update(STEP, {});
    ev.push(...g.drainEvents());
    if (boss.state === "charge") sawCharge = true;
    if (ev.some((x) => x.type === "bossWallHit")) sawWall = true;
    if (sawWall && boss.state === "stagger") sawStagger = true;
    // keep hero clear of the charge lane
    g.hero.x = g.arena.xMin + 120; g.hero.z = 95; g.hero.action = "idle";
  }
  assert.ok(sawCharge, "boss entered charge");
  assert.ok(sawWall, "boss hit arena wall");
  assert.ok(sawStagger, "boss staggered after wall hit");
  const wallEv = ev.find((x) => x.type === "bossWallHit");
  assert.ok(wallEv && Math.abs(wallEv.x - (g.arena.xMin + 40)) < 1 || Math.abs(wallEv.x - (g.arena.xMax - 40)) < 1, "wall hit at arena edge");

  // ---- uppercut staggers the boss (fresh lock)
  for (let i = 0; i < 60 * 3; i++) { g.update(STEP, {}); ev.push(...g.drainEvents()); if (boss.state === "chase" || boss.state === "stagger") break; }
  boss.stateT = 0; boss.staggerLock = 0; boss.attackCooldown = 1e9;
  freeze(boss);
  const hpB = boss.hp;
  pinHero(g, boss, 56);
  const startEv = ev.length;
  let sawUpper = false, stunnedByUpper = false;
  for (let i = 0; i < 70; i++) {
    pinHero(g, boss, 56);
    g.update(STEP, { strike: true });
    ev.push(...g.drainEvents());
    if (ev.slice(startEv).some((x) => x.type === "hit" && x.stage === 2)) {
      sawUpper = true;
      if (boss.state === "stagger") stunnedByUpper = true;
      break;
    }
    if (boss.state === "chase") freeze(boss);
  }
  assert.ok(sawUpper, "uppercut landed on boss");
  assert.ok(stunnedByUpper, "uppercut staggered boss");
  assert.ok(boss.hp < hpB);

  // ---- phase 2 at ≤ 50% hp
  // reset the boss to a controlled wind-up and strike down below 260
  for (let i = 0; i < 60; i++) { g.update(STEP, {}); ev.push(...g.drainEvents()); }
  boss.hp = 270; boss.state = "windup"; boss.stateT = 0; boss.windupDur = 1.2e9; boss.windupKind = "melee"; boss.bossMove = "slam"; boss.attackCooldown = 1e9; boss.staggerLock = 0;
  const pre = ev.length;
  for (let i = 0; i < 90; i++) {
    pinHero(g, boss, 56);
    if (boss.state === "chase" || (boss.state === "windup" && boss.stateT > 0.1)) freeze(boss);
    g.update(STEP, { strike: true });
    ev.push(...g.drainEvents());
    if (ev.slice(pre).some((x) => x.type === "bossPhase")) break;
  }
  const phaseEv = ev.slice(pre).filter((x) => x.type === "bossPhase");
  assert.equal(phaseEv.length >= 1, true, "bossPhase event fired");
  assert.equal(phaseEv[0].phase, 2);
  assert.equal(boss.phase, 2);
  assert.equal(boss.state, "phase");
  // let the phase roar finish, then force a slam: phase 2 spawns two shock projectiles
  for (let i = 0; i < 60 * 2; i++) { g.update(STEP, {}); ev.push(...g.drainEvents()); if (boss.state === "chase") break; }
  assert.equal(boss.state, "chase");
  boss.attackCooldown = 0; boss.stateT = 0; boss.z = 55;
  g.hero.x = boss.x - 90; g.hero.z = boss.z; g.hero.hp = 100; g.hero.action = "idle"; g.hero.invuln = 0;
  let sawShock = false;
  for (let i = 0; i < 60 * 2 && !sawShock; i++) {
    g.update(STEP, {});
    ev.push(...g.drainEvents());
    if (g.projectiles.filter((p) => p.kind === "shock").length >= 2) sawShock = true;
    if (boss.state === "chase" && boss.attackCooldown <= 0) { boss.z = g.hero.z; }
  }
  assert.ok(sawShock, "phase 2 slam spawns shock projectiles");
  // no duplicate phase events on further damage
  boss.state = "windup"; boss.stateT = 0; boss.windupDur = 1.2e9; boss.bossMove = "slam"; boss.attackCooldown = 1e9;
  const pre2 = ev.length;
  for (let i = 0; i < 30 && boss.hp > 180; i++) {
    pinHero(g, boss, 56);
    if (boss.state === "chase") freeze(boss);
    g.update(STEP, { strike: true });
    ev.push(...g.drainEvents());
  }
  assert.equal(ev.slice(pre2).some((x) => x.type === "bossPhase"), false, "bossPhase fires once");
});

test("full run: 4 arenas clear → boss down → win result, score under API cap", () => {
  const g = createGame(81);
  const ev = [];
  for (let a = 0; a < 3; a++) clearAndWalk(g, ev, { from: a });
  assert.equal(g.arenaIndex, 3);
  // clear the boss arena (killFrozen handles the boss's 1.2e9 wind-up)
  clearAndWalk(g, ev, { from: 3 });
  // finish bossDown beat
  for (let i = 0; i < 60 * 4 && g.phase !== "win"; i++) { g.update(STEP, {}); ev.push(...g.drainEvents()); }
  assert.equal(g.phase, "win");
  assert.ok(ev.some((x) => x.type === "bossDown"));
  assert.ok(ev.some((x) => x.type === "win"));
  const arenaStarts = ev.filter((x) => x.type === "arenaStart").map((x) => x.arena);
  assert.deepEqual(arenaStarts, [0, 1, 2, 3]);
  assert.ok(g.result, "result set");
  assert.equal(g.result.won, true);
  assert.equal(g.result.score, g.score);
  assert.equal(g.result.score, ev.find((x) => x.type === "win").score);
  assert.ok(g.result.score > 6000, "boss bonus + waves included");
  assert.ok(g.result.score < 100000, `score ${g.result.score} under server cap`);
  assert.ok(g.result.time > 0);
  assert.equal(g.over, true);
  // after win, further updates are inert
  const frozen = JSON.stringify({ s: g.score, t: g.time, p: g.phase, r: g.result });
  advanceSec(g, 1, { mx: 1, strike: true });
  assert.equal(JSON.stringify({ s: g.score, t: g.time, p: g.phase, r: g.result }), frozen);
});

test("lose: taking lethal damage ends the run with result + lose event", () => {
  const g = createGame(91);
  const ev = [];
  g.hero.hp = 8;
  // Stand right next to one grunt (single attacker so the token is free).
  const e = g.enemies[0];
  g.enemies.length = 1;
  e.x = g.hero.x + 50; e.z = g.hero.z;
  e.state = "chase"; e.stateT = 0; e.attackCooldown = 0;
  for (let i = 0; i < 60 * 5 && !g.over; i++) {
    g.update(STEP, {});
    ev.push(...g.drainEvents());
  }
  assert.equal(g.hero.hp, 0);
  assert.equal(g.phase, "lose");
  assert.equal(g.over, true);
  assert.equal(g.result.won, false);
  assert.equal(g.result.score, g.score);
  assert.ok(ev.some((x) => x.type === "lose"));
  const t = g.time;
  advanceSec(g, 0.5, {});
  assert.equal(g.time, t, "time frozen after lose");
});

test("determinism: same seed + same inputs → identical state", () => {
  function run(seed) {
    const g = createGame(seed);
    let evCount = 0;
    for (let i = 0; i < 60 * 12; i++) {
      const t = i / 60;
      const input = {
        mx: Math.sin(t * 1.7) > 0.2 ? 1 : Math.sin(t * 1.7) < -0.2 ? -1 : 0,
        mz: Math.cos(t * 1.1) > 0.3 ? 1 : Math.cos(t * 1.1) < -0.3 ? -1 : 0,
        strike: (i % 50) < 24,
        dash: i === 120 || i === 333 || i === 444,
      };
      g.update(STEP, input);
      evCount += g.drainEvents().length;
    }
    const snap = {
      phase: g.phase, score: g.score, time: +g.time.toFixed(6), combo: g.combo, comboT: +g.comboT.toFixed(6),
      bestCombo: g.bestCombo, kills: g.kills, wave: g.waveIndex, arena: g.arenaIndex,
      hero: { x: +g.hero.x.toFixed(4), z: +g.hero.z.toFixed(4), hp: g.hero.hp, action: g.hero.action, facing: g.hero.facing, runPhase: +g.hero.runPhase.toFixed(6) },
      enemies: g.enemies.map((e) => ({ id: e.id, kind: e.kind, x: +e.x.toFixed(4), z: +e.z.toFixed(4), state: e.state, hp: e.hp, alt: +(e.alt || 0).toFixed(3) })),
    };
    return { snap: JSON.stringify(snap), evCount };
  }
  const a = run(4242);
  const b = run(4242);
  assert.equal(a.snap, b.snap, "identical state hash");
  assert.equal(a.evCount, b.evCount, "identical event count");
  const c = run(9999);
  assert.notEqual(a.snap, c.snap, "different seed diverges");
});

test("no Math.random / DOM / network in the sim", async () => {
  const fs = await import("node:fs");
  const url = new URL("../game.js", import.meta.url);
  const src = fs.readFileSync(url, "utf8");
  assert.equal(/Math\.random\s*\(/.test(src), false, "no Math.random");
  assert.equal(/\b(document|window|localStorage|fetch)\b/.test(src), false, "no DOM/network references");
  assert.equal(/^import\s/m.test(src), false, "no imports");
});
