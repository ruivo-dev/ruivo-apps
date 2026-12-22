// SKYBOUND 2.0 — STREET BRAWLER: pure deterministic simulation (SB-057).
// Pure logic only: no DOM or browser APIs, no rendering libraries, no imports,
// and no unseeded randomness (only the seeded PRNG below).
// See docs/skybound-brawler.md ("game.js contract") for the frozen interface.

export const Z_MIN = 0;
export const Z_MAX = 100;
export const WORLD_W = 6760;

export const ARENAS = [
  { index: 0, camX: 0, xMin: 130, xMax: 1150, name: "5TH & HERO" },
  { index: 1, camX: 1800, xMin: 1930, xMax: 2950, name: "MARKET STREET" },
  { index: 2, camX: 3600, xMin: 3730, xMax: 4750, name: "THE DOCKS" },
  { index: 3, camX: 5400, xMin: 5530, xMax: 6550, name: "CITY HALL" },
];

// Wave composition per arena. Arena 3 is the boss arena (THE WARDEN).
const WAVES = [
  [["grunt", "grunt", "grunt"]],
  [["grunt", "grunt", "thrower"], ["bruiser", "grunt", "grunt"]],
  [["grunt", "thrower", "bruiser", "grunt"]],
  [["boss"]],
];

const HERO = {
  maxHp: 100,
  speedX: 250,
  speedZ: 190,
  dashSpeed: 760,
  dashTime: 0.18,
  dashInvuln: 0.26,
  dashCd: 0.45,
  hurtInvuln: 0.6,
  hurtStun: 0.28,
  hurtKnock: 170,
  comboWindow: 2.2,
  chainGrace: 0.22,
  // 3-hit chain: jab -> cross -> uppercut.
  attacks: [
    { action: "jab", dur: 0.22, hitAt: 0.07, reach: 78, zTol: 30, dmg: 12, stop: 0.035 },
    { action: "cross", dur: 0.28, hitAt: 0.09, reach: 88, zTol: 30, dmg: 16, stop: 0.045 },
    { action: "upper", dur: 0.38, hitAt: 0.12, reach: 84, zTol: 32, dmg: 30, stop: 0.085 },
  ],
};

// Scoring (frozen): base per stage, KO bonus, clear bonuses, boss bonus, time bonus.
const SCORE_BASE = [10, 12, 25];
const SCORE_KO = 100;
const SCORE_WAVE = 500;
const SCORE_ARENA = 300;
const SCORE_BOSS = 5000;
const TIME_PAR = 240;

// Enemy tuning. Every wind-up is >= 0.35s (grunt 0.38, thrower 0.42, bruiser 0.62,
// boss slam 0.55/0.45, boss charge 0.50/0.40). At most two attackers (windup /
// attack / recover / charge) may hold a token at once.
const STATS = {
  grunt: {
    hp: 100, speedX: 150, speedZ: 100, reach: 78, zTol: 26, dmg: 8,
    windup: 0.38, attack: 0.16, recover: 0.26, cdMin: 0.9, cdMax: 1.4,
    standoff: 60, spawn: 0.45,
  },
  thrower: {
    hp: 70, speedX: 128, speedZ: 80, reach: 0, zTol: 0, dmg: 10,
    windup: 0.42, attack: 0.18, recover: 0.3, cdMin: 1.5, cdMax: 2.3,
    standoff: 0, spawn: 0.45,
    minRange: 240, maxRange: 380, bottleSpeed: 430, bottleTtl: 3.0,
  },
  bruiser: {
    hp: 160, speedX: 98, speedZ: 72, reach: 98, zTol: 32, dmg: 14,
    windup: 0.62, attack: 0.24, recover: 0.5, cdMin: 1.4, cdMax: 2.1,
    standoff: 80, spawn: 0.45,
  },
  boss: {
    hp: 480, speedX: 160, speedZ: 70, dmgSlam: 20, dmgCharge: 24, dmgShock: 12,
    slamWindup: 0.55, slamWindup2: 0.45, chargeWindup: 0.5, chargeWindup2: 0.4,
    slamAttack: 0.38, slamAttack2: 0.3, slamRecover: 0.7, slamRecover2: 0.45,
    chargeSpeed: 620, wallStagger: 0.9, upperStagger: 0.55,
    spawn: 0.9, wallInset: 40, slamReachFront: 128, slamZ: 36,
  },
};

const GRAVITY = 1350;
const SPAWN_BEAT = 0.55;
const BOSS_DOWN_BEAT = 1.4;
const CLEAR_WAVE_BEAT = 0.95;
const CLEAR_GO_BEAT = 1.15;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const sign = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);

// Seeded PRNG (mulberry32). Gameplay never touches unseeded randomness.
function makeRng(seed) {
  let s = (Number(seed) >>> 0) || 1;
  return function rng() {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function comboMult(combo) {
  return 1 + Math.min(3, Math.floor(combo / 6));
}

function isTargetable(e) {
  return (
    e.state !== "spawn" &&
    e.state !== "launched" &&
    e.state !== "down" &&
    e.state !== "getup" &&
    e.state !== "dead" &&
    e.state !== "phase"
  );
}

function countAttackers(game) {
  let n = 0;
  for (const e of game.enemies) {
    const s = e.state;
    if (s === "windup" || s === "attack" || s === "recover" || s === "charge") n++;
  }
  return n;
}

function moveToward(e, tx, tz, sx, sz, dt) {
  const dx = tx - e.x;
  const dz = tz - e.z;
  if (Math.abs(dx) > 1.5) e.x += sign(dx) * Math.min(sx * dt, Math.abs(dx));
  if (Math.abs(dz) > 0.6) e.z += sign(dz) * Math.min(sz * dt, Math.abs(dz));
}

// ---------------------------------------------------------------------------
// Spawning
// ---------------------------------------------------------------------------

function makeEnemy(game, kind, x, z) {
  const id = ++game.nextId;
  const cfg = STATS[kind];
  const maxHp = cfg.hp;
  return {
    id,
    kind,
    x,
    z,
    facing: x >= game.hero.x ? -1 : 1,
    state: "spawn",
    stateT: 0,
    alt: 0,
    hp: maxHp,
    maxHp,
    flash: 0,
    phase: 1,
    bossMove: null,
    attackCooldown: 0,
    windupDur: 0,
    attackDur: 0,
    recoverDur: 0,
    windupKind: "",
    hurtT: 0,
    hurtDur: 0,
    knockVx: 0,
    vx: 0,
    altV: 0,
    staggerT: 0,
    staggerLock: 0,
    phaseT: 0,
    spawnDur: cfg.spawn,
    dir: 0,
    chargeDir: 0,
    chargeHit: false,
    downDur: 0.7,
    remove: false,
  };
}

function spawnWave(game) {
  const kinds = WAVES[game.arenaIndex][game.waveIndex];
  const arena = game.arena;
  const n = kinds.length;
  for (let i = 0; i < n; i++) {
    const kind = kinds[i];
    let x, z;
    if (kind === "boss") {
      x = arena.xMin + 700;
      z = 55;
    } else {
      x = arena.xMin + 520 + game._rng() * 420;
      z = clamp(18 + ((i + 0.2 + game._rng() * 0.6) / n) * 72, 10, 92);
    }
    const e = makeEnemy(game, kind, x, z);
    game.enemies.push(e);
    game.events.push({ type: "spawn", kind, x: e.x, z: e.z });
    if (kind === "boss") {
      game.boss = e;
      game.events.push({ type: "bossIntro", x: e.x, z: e.z });
    }
  }
}

function enterArena(game, idx) {
  game.arenaIndex = idx;
  game.arena = ARENAS[idx];
  game.waveIndex = 0;
  game.waveCount = WAVES[idx].length;
  game.enemies.length = 0;
  game.projectiles.length = 0;
  game.boss = null;
  const h = game.hero;
  h.x = clamp(h.x, game.arena.xMin, game.arena.xMax);
  game.camX = game.arena.camX;
  game.phase = idx === 3 ? "boss" : "fight";
  game.events.push({ type: "arenaStart", arena: idx, name: game.arena.name });
  spawnWave(game);
}

// ---------------------------------------------------------------------------
// Hero damage / enemy damage
// ---------------------------------------------------------------------------

function hitHero(game, dmg, fromDir) {
  const h = game.hero;
  if (game.over) return false;
  if (game.phase !== "fight" && game.phase !== "boss") return false;
  if (h.invuln > 0 || h.action === "hurt" || h.action === "down" || h.action === "win") return false;
  const dir = fromDir >= 0 ? 1 : -1;
  h.hp = Math.max(0, h.hp - dmg);
  h.flash = 0.1;
  h.invuln = HERO.hurtInvuln;
  h.comboStage = 0;
  h.chainWindow = 0;
  h.dashVx = 0;
  h.dashVz = 0;
  game.strikeBuffered = false;
  game.combo = 0;
  game.comboT = 0;
  game.events.push({ type: "hurt", x: h.x, z: h.z, dmg, fromDir: dir, hp: h.hp });
  game.hitstop = Math.max(game.hitstop, 0.045);
  if (h.hp <= 0) {
    h.action = "down";
    h.actionT = 0;
    h.knockVx = 0;
    h.atkHit = true;
    game.phase = "lose";
    game.over = true;
    game.result = {
      won: false,
      score: game.score,
      time: game.time,
      bestCombo: game.bestCombo,
      kills: game.kills,
    };
    game.events.push({ type: "lose", x: h.x, z: h.z });
    game.projectiles.length = 0;
  } else {
    h.action = "hurt";
    h.actionT = 0;
    h.hurtT = HERO.hurtStun;
    h.knockVx = dir * HERO.hurtKnock;
    h.atkHit = true;
  }
  return true;
}

function enterHurt(e, dur, knock) {
  e.state = "hurt";
  e.stateT = 0;
  e.hurtT = dur;
  e.hurtDur = dur;
  e.knockVx = knock;
  e.vx = 0;
  e.alt = 0;
  e.altV = 0;
  e.bossMove = null;
}

function launchEnemy(e, dir) {
  e.state = "launched";
  e.stateT = 0;
  e.alt = Math.max(1, e.alt);
  e.altV = 440;
  e.vx = dir * 175;
  e.knockVx = 0;
  e.bossMove = null;
}

function startBossPhase2(game, boss) {
  boss.phase = 2;
  boss.state = "phase";
  boss.stateT = 0;
  boss.phaseT = 0.9;
  boss.bossMove = null;
  boss.knockVx = 0;
  boss.vx = 0;
  boss.alt = 0;
  boss.altV = 0;
  boss.attackCooldown = 0.5;
  game.events.push({ type: "bossPhase", phase: 2, x: boss.x, z: boss.z });
}

function resolveHeroHit(game, stage) {
  const h = game.hero;
  const atk = HERO.attacks[stage];
  let target = null;
  let best = Infinity;
  for (const e of game.enemies) {
    if (!isTargetable(e)) continue;
    const dx = (e.x - h.x) * h.facing;
    const reach = atk.reach + (e.kind === "boss" ? 26 : e.kind === "bruiser" ? 8 : 0);
    const zTol = atk.zTol + (e.kind === "boss" ? 6 : 0);
    if (dx < -18 || dx > reach) continue;
    const dz = Math.abs(e.z - h.z);
    if (dz > zTol) continue;
    const d = Math.abs(dx) + dz * 0.5;
    if (d < best) {
      best = d;
      target = e;
    }
  }
  if (!target) return;

  const heavy = stage === 2;
  game.combo += 1;
  game.comboT = HERO.comboWindow;
  if (game.combo > game.bestCombo) game.bestCombo = game.combo;
  const mult = comboMult(game.combo);
  game.score += SCORE_BASE[stage] * mult;

  const e = target;
  const dmg = atk.dmg;
  e.hp = Math.max(0, e.hp - dmg);
  e.flash = 0.1;
  const ko = e.hp <= 0;

  game.events.push({
    type: "hit",
    stage,
    x: e.x,
    z: e.z,
    facing: h.facing,
    heavy,
    dmg,
    ko,
    kind: e.kind,
    combo: game.combo,
    targetId: e.id,
  });

  if (ko) {
    game.score += SCORE_KO * mult;
    game.kills += 1;
    e.state = "dead";
    e.stateT = 0;
    e.alt = 0;
    e.altV = 0;
    e.vx = 0;
    e.knockVx = 0;
    e.bossMove = null;
    game.events.push({ type: "ko", x: e.x, z: e.z, kind: e.kind });
    game.hitstop = Math.max(game.hitstop, atk.stop + 0.03);
    if (e.kind === "boss") {
      game.score += SCORE_BOSS;
      game.phase = "bossDown";
      game.bossDownT = BOSS_DOWN_BEAT;
      game.projectiles.length = 0;
      game.events.push({ type: "bossDown", x: e.x, z: e.z });
      for (const o of game.enemies) {
        if (o !== e) {
          o.state = "dead";
          o.stateT = 0;
        }
      }
    }
    return;
  }

  game.hitstop = Math.max(game.hitstop, atk.stop);

  if (e.kind === "boss") {
    if (e.phase === 1 && e.hp <= e.maxHp * 0.5) {
      startBossPhase2(game, e);
    } else if (heavy && (e.state === "stagger" || e.staggerLock <= 0)) {
      // Uppercut briefly staggers; a fresh stagger cannot be chained instantly.
      const remaining = e.state === "stagger" ? Math.max(0, e.staggerT - e.stateT) : 0;
      e.state = "stagger";
      e.stateT = 0;
      e.staggerT = Math.max(STATS.boss.upperStagger, remaining);
      e.bossMove = null;
      e.attackCooldown = Math.max(e.attackCooldown, 0.4);
    }
  } else if (e.kind === "bruiser") {
    // Super armor: only the uppercut flinches (damage always counts).
    if (heavy) {
      enterHurt(e, 0.42, h.facing * 60);
      e.attackCooldown = Math.max(e.attackCooldown, 0.5);
    }
  } else if (heavy) {
    launchEnemy(e, h.facing);
  } else {
    enterHurt(e, 0.26, h.facing * 120);
    e.attackCooldown = Math.max(e.attackCooldown, 0.45);
  }
}

// ---------------------------------------------------------------------------
// Enemy AI
// ---------------------------------------------------------------------------

function chaseMelee(game, e, cfg, dt) {
  const h = game.hero;
  const dx = h.x - e.x;
  const dz = h.z - e.z;
  const adx = Math.abs(dx);
  const adz = Math.abs(dz);
  if (adx > 2) e.facing = dx > 0 ? 1 : -1;
  const tokenFree = countAttackers(game) < 2;
  if (
    game.phase === "fight" &&
    tokenFree &&
    e.attackCooldown <= 0 &&
    adx <= cfg.reach &&
    adz <= cfg.zTol + 4
  ) {
    e.state = "windup";
    e.stateT = 0;
    e.windupKind = "melee";
    e.windupDur = cfg.windup;
    e.attackDur = cfg.attack;
    e.recoverDur = cfg.recover;
    e.facing = dx >= 0 ? 1 : -1;
    return;
  }
  const side = e.x >= h.x ? 1 : -1;
  let tx, tz;
  if (tokenFree && e.attackCooldown <= 0) {
    // Spread attackers into three readable slots around the hero instead of
    // stacking on the same x (orchestrator R4 playtest polish, SB-061).
    const slot = e.id % 3;
    tx = h.x + side * (cfg.standoff - 16 + slot * 15);
    tz = h.z + (slot - 1) * (cfg.zTol * 0.55);
  } else {
    // No token / cooling down: circle at a respectful distance.
    tx = h.x + side * (150 + (e.id % 3) * 22);
    tz = h.z + (e.id % 2 === 0 ? 26 : -26);
  }
  tx = clamp(tx, game.arena.xMin + 24, game.arena.xMax - 24);
  tz = clamp(tz, 8, 92);
  moveToward(e, tx, tz, cfg.speedX, cfg.speedZ, dt);
  for (const o of game.enemies) {
    if (o === e || o.state === "dead") continue;
    if (Math.abs(e.x - o.x) < 28 && Math.abs(e.z - o.z) < 10) {
      e.z = clamp(e.z + (o.id < e.id ? 1 : -1) * cfg.speedZ * 0.8 * dt, 8, 92);
    }
  }
}

function chaseThrower(game, e, cfg, dt) {
  const h = game.hero;
  const dx = h.x - e.x;
  const dz = h.z - e.z;
  const adx = Math.abs(dx);
  const adz = Math.abs(dz);
  e.facing = dx >= 0 ? 1 : -1;
  const tokenFree = countAttackers(game) < 2;
  if (
    game.phase === "fight" &&
    tokenFree &&
    e.attackCooldown <= 0 &&
    adx >= 36 &&
    adx <= 430 &&
    adz <= 14
  ) {
    e.state = "windup";
    e.stateT = 0;
    e.windupKind = "throw";
    e.windupDur = cfg.windup;
    e.attackDur = cfg.attack;
    e.recoverDur = cfg.recover;
    return;
  }
  // Align on the lane.
  if (adz > 1.5) e.z += sign(dz) * Math.min(cfg.speedZ * dt, adz);
  // Keep 240..380px away along the street.
  if (adx < cfg.minRange) {
    e.x += (dx >= 0 ? -1 : 1) * cfg.speedX * dt;
  } else if (adx > cfg.maxRange) {
    e.x += (dx >= 0 ? 1 : -1) * cfg.speedX * dt;
  } else if (e.attackCooldown > 0) {
    e.z += Math.sin((game.time + e.id) * 1.7) * 16 * dt;
  }
  e.x = clamp(e.x, game.arena.xMin + 24, game.arena.xMax - 24);
  e.z = clamp(e.z, 6, 94);
}

function startBossWindup(game, e, kind) {
  const p2 = e.phase === 2;
  const B = STATS.boss;
  e.state = "windup";
  e.stateT = 0;
  e.bossMove = kind;
  if (kind === "slam") {
    e.windupDur = p2 ? B.slamWindup2 : B.slamWindup;
    e.attackDur = p2 ? B.slamAttack2 : B.slamAttack;
    e.recoverDur = p2 ? B.slamRecover2 : B.slamRecover;
  } else {
    e.windupDur = p2 ? B.chargeWindup2 : B.chargeWindup;
    e.attackDur = 0.3;
    e.recoverDur = 0.4;
    e.chargeDir = e.facing;
  }
  game.events.push({ type: "bossWindup", kind, x: e.x, z: e.z, facing: e.facing });
}

function chaseBoss(game, e, dt) {
  const h = game.hero;
  const dx = h.x - e.x;
  const adx = Math.abs(dx);
  if (adx > 2) e.facing = dx > 0 ? 1 : -1;
  const p2 = e.phase === 2;
  const B = STATS.boss;
  if (game.phase === "boss" && countAttackers(game) < 2 && e.attackCooldown <= 0) {
    if (adx <= 145) {
      e.facing = dx >= 0 ? 1 : -1;
      startBossWindup(game, e, "slam");
      return;
    }
    if (adx <= 640) {
      e.facing = dx >= 0 ? 1 : -1;
      startBossWindup(game, e, "charge");
      return;
    }
  }
  const dir = dx !== 0 ? sign(dx) : e.facing;
  moveToward(e, h.x - dir * 95, h.z, p2 ? 190 : B.speedX, p2 ? 85 : B.speedZ, dt);
  e.x = clamp(e.x, game.arena.xMin + B.wallInset, game.arena.xMax - B.wallInset);
  e.z = clamp(e.z, 12, 88);
}

function resolveEnemyAttack(game, e) {
  const h = game.hero;
  if (e.kind === "grunt" || e.kind === "bruiser") {
    const cfg = STATS[e.kind];
    e.state = "attack";
    e.stateT = 0;
    const dx = (h.x - e.x) * e.facing;
    if (game.phase === "fight" && dx >= -14 && dx <= cfg.reach + 12 && Math.abs(h.z - e.z) <= cfg.zTol) {
      hitHero(game, cfg.dmg, e.facing);
    }
    return;
  }
  if (e.kind === "thrower") {
    const cfg = STATS.thrower;
    e.state = "attack";
    e.stateT = 0;
    const bx = e.x + e.facing * 24;
    game.projectiles.push({
      x: bx,
      z: e.z,
      alt: 62,
      vx: e.facing * cfg.bottleSpeed,
      dir: e.facing,
      kind: "bottle",
      ttl: cfg.bottleTtl,
    });
    game.events.push({ type: "throw", x: bx, z: e.z, dir: e.facing });
    return;
  }
  if (e.kind === "boss") {
    const B = STATS.boss;
    const p2 = e.phase === 2;
    if (e.bossMove === "slam") {
      e.state = "attack";
      e.stateT = 0;
      const impactX = e.x + e.facing * 74;
      game.events.push({ type: "bossSlam", x: impactX, z: e.z, facing: e.facing });
      const dx = (h.x - e.x) * e.facing;
      if (game.phase === "boss" && dx >= -18 && dx <= B.slamReachFront && Math.abs(h.z - e.z) <= B.slamZ) {
        hitHero(game, B.dmgSlam, e.facing);
      }
      if (p2) {
        for (const dir of [1, -1]) {
          game.projectiles.push({
            x: e.x + dir * 68,
            z: e.z,
            alt: 0,
            vx: dir * 400,
            dir,
            kind: "shock",
            ttl: 2.6,
          });
        }
      }
    } else if (e.bossMove === "charge") {
      e.state = "charge";
      e.stateT = 0;
      e.dir = e.chargeDir || e.facing;
      e.facing = e.dir;
      e.chargeHit = false;
      game.events.push({ type: "bossChargeStart", x: e.x, z: e.z, dir: e.dir });
    }
    return;
  }
}

function updateEnemy(game, e, dt) {
  e.stateT += dt;
  if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
  if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);
  if (e.staggerLock > 0) e.staggerLock = Math.max(0, e.staggerLock - dt);
  const cfg = e.kind === "boss" ? null : STATS[e.kind];
  const arena = game.arena;

  switch (e.state) {
    case "spawn":
      if (e.stateT >= e.spawnDur) {
        e.state = "chase";
        e.stateT = 0;
        if (e.kind === "boss") {
          e.attackCooldown = 0.9;
        } else {
          e.attackCooldown = (cfg.cdMin + game._rng() * (cfg.cdMax - cfg.cdMin)) * 0.6;
        }
      }
      break;
    case "chase":
      if (e.kind === "grunt" || e.kind === "bruiser") chaseMelee(game, e, cfg, dt);
      else if (e.kind === "thrower") chaseThrower(game, e, cfg, dt);
      else if (e.kind === "boss") chaseBoss(game, e, dt);
      break;
    case "windup":
      if (e.stateT >= e.windupDur) resolveEnemyAttack(game, e);
      break;
    case "attack":
      if (e.stateT >= e.attackDur) {
        e.state = "recover";
        e.stateT = 0;
      }
      break;
    case "recover":
      if (e.stateT >= e.recoverDur) {
        e.state = "chase";
        e.stateT = 0;
        e.bossMove = null;
        if (e.kind === "boss") {
          e.attackCooldown = e.phase === 2 ? 0.8 + game._rng() * 0.4 : 1.4 + game._rng() * 0.6;
        } else {
          e.attackCooldown = cfg.cdMin + game._rng() * (cfg.cdMax - cfg.cdMin);
        }
      }
      break;
    case "hurt":
      e.x = clamp(e.x + e.knockVx * dt, arena.xMin + 20, arena.xMax - 20);
      e.knockVx *= Math.max(0, 1 - dt * 6);
      if (e.stateT >= e.hurtDur) {
        e.state = "chase";
        e.stateT = 0;
        e.knockVx = 0;
        e.attackCooldown = Math.max(e.attackCooldown, 0.35);
      }
      break;
    case "launched":
      e.altV -= GRAVITY * dt;
      e.alt += e.altV * dt;
      e.x = clamp(e.x + e.vx * dt, arena.xMin + 20, arena.xMax - 20);
      if (e.alt <= 0 && e.altV < 0) {
        e.alt = 0;
        e.altV = 0;
        e.vx = 0;
        e.state = "down";
        e.stateT = 0;
        e.downDur = 0.7;
      }
      break;
    case "down":
      if (e.stateT >= (e.downDur || 0.7)) {
        e.state = "getup";
        e.stateT = 0;
      }
      break;
    case "getup":
      if (e.stateT >= 0.35) {
        e.state = "chase";
        e.stateT = 0;
        e.attackCooldown = Math.max(e.attackCooldown, 0.45);
      }
      break;
    case "dead":
      if (e.kind !== "boss" && e.stateT >= SPAWN_BEAT) e.remove = true;
      break;
    case "stagger":
      if (e.stateT >= e.staggerT) {
        e.state = "chase";
        e.stateT = 0;
        e.staggerLock = e.kind === "boss" ? (e.phase === 2 ? 1.0 : 1.15) : 0;
        e.attackCooldown = Math.max(e.attackCooldown, e.phase === 2 ? 0.45 : 0.6);
      }
      break;
    case "phase":
      if (e.stateT >= e.phaseT) {
        e.state = "chase";
        e.stateT = 0;
        e.attackCooldown = 0.55;
      }
      break;
    case "charge": {
      const B = STATS.boss;
      const minX = arena.xMin + B.wallInset;
      const maxX = arena.xMax - B.wallInset;
      const dir = e.dir || e.facing;
      e.x += dir * B.chargeSpeed * dt;
      if (!e.chargeHit && game.phase === "boss") {
        const h = game.hero;
        if (
          Math.abs(e.x - h.x) <= 46 &&
          Math.abs(e.z - h.z) <= 30 &&
          h.action !== "down" &&
          h.action !== "win" &&
          h.invuln <= 0
        ) {
          if (hitHero(game, B.dmgCharge, dir)) e.chargeHit = true;
        }
      }
      if (e.x <= minX || e.x >= maxX) {
        const hitMin = e.x <= minX;
        const wallX = hitMin ? minX : maxX;
        e.x = wallX;
        e.state = "stagger";
        e.stateT = 0;
        e.staggerT = B.wallStagger;
        e.bossMove = null;
        e.attackCooldown = Math.max(e.attackCooldown, 0.4);
        game.events.push({ type: "bossWallHit", x: wallX, z: e.z, dir });
      }
      break;
    }
  }

  e.z = clamp(e.z, Z_MIN, Z_MAX);
  if (e.kind !== "boss") e.x = clamp(e.x, arena.xMin + 20, arena.xMax - 20);
  else if (e.state !== "charge") e.x = clamp(e.x, arena.xMin + STATS.boss.wallInset, arena.xMax - STATS.boss.wallInset);
}

function updateEnemies(game, dt) {
  const list = game.enemies;
  for (const e of list) updateEnemy(game, e, dt);
  let removed = false;
  for (const e of list) {
    if (e.remove) {
      removed = true;
      break;
    }
  }
  if (removed) {
    let w = 0;
    for (let i = 0; i < list.length; i++) {
      if (!list[i].remove) list[w++] = list[i];
    }
    list.length = w;
  }
}

// ---------------------------------------------------------------------------
// Projectiles
// ---------------------------------------------------------------------------

function updateProjectiles(game, dt) {
  const arr = game.projectiles;
  const h = game.hero;
  const arena = game.arena;
  const combat = game.phase === "fight" || game.phase === "boss";
  const canHit = combat && h.action !== "down" && h.action !== "win" && h.invuln <= 0;
  for (let i = arr.length - 1; i >= 0; i--) {
    const p = arr[i];
    p.x += p.vx * dt;
    p.ttl -= dt;
    let dead = false;
    const outside = p.x < arena.xMin - 80 || p.x > arena.xMax + 80;
    if (p.kind === "bottle") {
      if (canHit && Math.abs(p.x - h.x) <= 18 && Math.abs(p.z - h.z) <= 12) {
        game.events.push({ type: "bottleHit", x: p.x, z: p.z });
        hitHero(game, STATS.thrower.dmg, p.dir);
        game.events.push({ type: "bottleBreak", x: p.x, z: p.z });
        dead = true;
      } else if (p.ttl <= 0 || outside) {
        game.events.push({ type: "bottleBreak", x: p.x, z: p.z });
        dead = true;
      }
    } else if (p.kind === "shock") {
      if (canHit && Math.abs(p.x - h.x) <= 22 && Math.abs(p.z - h.z) <= 16) {
        hitHero(game, STATS.boss.dmgShock, p.dir);
        dead = true;
      } else if (p.ttl <= 0 || outside) {
        dead = true;
      }
    } else if (p.ttl <= 0) {
      dead = true;
    }
    if (dead) arr.splice(i, 1);
  }
}

// ---------------------------------------------------------------------------
// Hero
// ---------------------------------------------------------------------------

function startAttack(game, stage, moving) {
  const h = game.hero;
  const atk = HERO.attacks[stage];
  if (!moving) {
    // Auto-facing: face the nearest targetable enemy within 130px.
    let best = 130 * 130 + 1;
    let target = null;
    for (const e of game.enemies) {
      if (!isTargetable(e)) continue;
      const dx = e.x - h.x;
      const dz = (e.z - h.z) * 1.5;
      const d2 = dx * dx + dz * dz;
      if (d2 <= 130 * 130 && d2 < best) {
        best = d2;
        target = e;
      }
    }
    if (target && Math.abs(target.x - h.x) > 0.5) {
      h.facing = target.x > h.x ? 1 : -1;
    }
  }
  h.action = atk.action;
  h.actionT = 0;
  h.comboStage = stage;
  h.atkHit = false;
  h.chainWindow = 0;
  game.events.push({ type: "swing", stage, x: h.x, z: h.z, facing: h.facing });
}

function updateHero(game, dt, input, allowCombat) {
  const h = game.hero;
  const ixRaw = clamp(num(input.mx), -1, 1);
  const izRaw = clamp(num(input.mz), -1, 1);
  let len = Math.hypot(ixRaw, izRaw);
  let ix = ixRaw;
  let iz = izRaw;
  if (len > 1) {
    ix /= len;
    iz /= len;
    len = 1;
  }
  const moving = len > 0.08;
  const strikePressed = game._strikePressed;
  const strikeHeld = !!input.strike;
  const dashPressed = game._dashPressed;
  const act = h.action;
  const isAttack = act === "jab" || act === "cross" || act === "upper";
  const combatPhase = game.phase === "fight" || game.phase === "boss";

  h.actionT += dt;
  if (h.invuln > 0) h.invuln = Math.max(0, h.invuln - dt);
  if (h.flash > 0) h.flash = Math.max(0, h.flash - dt);
  if (h.dashCd > 0) h.dashCd = Math.max(0, h.dashCd - dt);
  if (h.chainWindow > 0) {
    h.chainWindow -= dt;
    if (h.chainWindow <= 0) {
      h.chainWindow = 0;
      if (!isAttack) h.comboStage = 0;
    }
  }
  if (strikePressed && isAttack) game.strikeBuffered = true;

  // Dash: cancels attack recovery, grants i-frames, has its own cooldown.
  if (
    dashPressed &&
    h.dashCd <= 0 &&
    act !== "dash" &&
    act !== "hurt" &&
    act !== "down" &&
    act !== "win"
  ) {
    let nx, nz, dir;
    if (moving) {
      nx = ix / len;
      nz = iz / len;
      dir = nx > 0 ? 1 : nx < 0 ? -1 : h.facing;
    } else {
      nx = h.facing;
      nz = 0;
      dir = h.facing;
    }
    h.action = "dash";
    h.actionT = 0;
    h.dashVx = nx * HERO.dashSpeed;
    h.dashVz = nz * HERO.dashSpeed * (HERO.speedZ / HERO.speedX);
    h.dashDir = dir;
    if (nx !== 0) h.facing = nx > 0 ? 1 : -1;
    h.dashCd = HERO.dashCd;
    h.invuln = Math.max(h.invuln, HERO.dashInvuln);
    h.comboStage = 0;
    h.chainWindow = 0;
    h.knockVx = 0;
    h.atkHit = true;
    game.strikeBuffered = false;
    game.events.push({ type: "dash", x: h.x, z: h.z, dir });
  }

  const cur = h.action;
  if (cur === "dash") {
    h.x += h.dashVx * dt;
    h.z += h.dashVz * dt;
    if (h.actionT >= HERO.dashTime) {
      h.action = "idle";
      h.actionT = 0;
      h.dashVx = 0;
      h.dashVz = 0;
    }
    return;
  }
  if (cur === "hurt") {
    h.x += h.knockVx * dt;
    h.knockVx *= Math.max(0, 1 - dt * 7);
    h.hurtT -= dt;
    if (h.hurtT <= 0) {
      h.action = "idle";
      h.actionT = 0;
      h.knockVx = 0;
    }
    return;
  }
  if (cur === "down" || cur === "win") return;

  if (cur === "jab" || cur === "cross" || cur === "upper") {
    const stage = cur === "jab" ? 0 : cur === "cross" ? 1 : 2;
    const atk = HERO.attacks[stage];
    if (!h.atkHit && h.actionT >= atk.hitAt) {
      h.atkHit = true;
      resolveHeroHit(game, stage);
    }
    if (h.action === cur && h.actionT >= atk.dur) {
      const canChain =
        allowCombat &&
        (game.phase === "fight" || game.phase === "boss") &&
        (strikeHeld || game.strikeBuffered);
      game.strikeBuffered = false;
      if (canChain) {
        const next = (stage + 1) % 3;
        if (moving) {
          if (ix > 0.01) h.facing = 1;
          else if (ix < -0.01) h.facing = -1;
        }
        h.comboStage = next;
        startAttack(game, next, moving);
      } else {
        const next = stage === 2 ? 0 : stage + 1;
        h.comboStage = next;
        h.chainWindow = next === 0 ? 0 : HERO.chainGrace;
        h.action = moving ? "run" : "idle";
        h.actionT = 0;
      }
    }
    return;
  }

  // idle / run
  if (moving) {
    if (ix > 0.01) h.facing = 1;
    else if (ix < -0.01) h.facing = -1;
  }
  if (allowCombat && combatPhase && strikePressed) {
    startAttack(game, h.comboStage, moving);
    return;
  }
  if (moving) {
    const dx = ix * HERO.speedX * dt;
    const dz = iz * HERO.speedZ * dt;
    h.x += dx;
    h.z += dz;
    if (ix > 0.01) h.facing = 1;
    else if (ix < -0.01) h.facing = -1;
    const dist = Math.hypot(dx, dz * 1.5);
    h.runPhase = (h.runPhase + dist / 96) % 1;
    if (h.action !== "run") {
      h.action = "run";
      h.actionT = 0;
    }
  } else if (h.action !== "idle") {
    h.action = "idle";
    h.actionT = 0;
  }
}

// ---------------------------------------------------------------------------
// Phase flow
// ---------------------------------------------------------------------------

function handleWaveCleared(game) {
  const arena = game.arenaIndex;
  const wave = game.waveIndex;
  game.score += SCORE_WAVE;
  game.events.push({ type: "waveClear", arena, wave, bonus: SCORE_WAVE });
  if (wave + 1 >= game.waveCount) {
    game.score += SCORE_ARENA;
    game.events.push({ type: "arenaClear", arena, bonus: SCORE_ARENA });
    game.phase = "clear";
    game.clearT = CLEAR_GO_BEAT;
    game.clearNext = "go";
  } else {
    game.phase = "clear";
    game.clearT = CLEAR_WAVE_BEAT;
    game.clearNext = "wave";
  }
  // Drop any leftover projectiles on wave clear.
  game.projectiles.length = 0;
}

function finishWin(game) {
  const bonus = Math.max(0, Math.round((TIME_PAR - game.time) * 10));
  game.score += bonus;
  game.enemies.length = 0;
  game.boss = null;
  game.projectiles.length = 0;
  const h = game.hero;
  h.action = "win";
  h.actionT = 0;
  h.knockVx = 0;
  h.invuln = 0;
  h.atkHit = true;
  game.phase = "win";
  game.over = true;
  game.result = {
    won: true,
    score: game.score,
    time: game.time,
    bestCombo: game.bestCombo,
    kills: game.kills,
  };
  game.events.push({ type: "win", score: game.score, time: game.time });
}

function clampHero(game) {
  const h = game.hero;
  h.z = clamp(h.z, Z_MIN, Z_MAX);
  h.alt = 0;
  if (game.phase === "go" && game.arenaIndex < ARENAS.length - 1) {
    const next = ARENAS[game.arenaIndex + 1];
    h.x = clamp(h.x, game.arena.xMin, next.xMin + 130);
  } else {
    h.x = clamp(h.x, game.arena.xMin, game.arena.xMax);
  }
}

function step(game, dt, input) {
  const h = game.hero;
  if (game.comboT > 0) {
    game.comboT -= dt;
    if (game.comboT <= 0) {
      game.comboT = 0;
      game.combo = 0;
    }
  }
  if (game.phase === "win" || game.phase === "lose") return;

  if (game.phase === "clear") {
    updateHero(game, dt, input, false);
    updateEnemies(game, dt);
    updateProjectiles(game, dt);
    game.clearT -= dt;
    if (game.clearT <= 0) {
      if (game.clearNext === "wave") {
        game.waveIndex += 1;
        game.phase = game.arenaIndex === 3 ? "boss" : "fight";
        spawnWave(game);
      } else {
        game.phase = "go";
        game.goT = 0;
        game.events.push({ type: "go", arena: Math.min(ARENAS.length - 1, game.arenaIndex + 1) });
      }
    }
  } else if (game.phase === "go") {
    game.goT += dt;
    updateHero(game, dt, input, false);
    const next = ARENAS[game.arenaIndex + 1];
    if (next) {
      game.camX = clamp(h.x - 640, game.arena.camX, next.camX);
      if (h.x >= next.xMin + 80) {
        enterArena(game, game.arenaIndex + 1);
      }
    }
  } else if (game.phase === "fight" || game.phase === "boss") {
    updateHero(game, dt, input, true);
    updateEnemies(game, dt);
    updateProjectiles(game, dt);
    if (game.phase === "fight") {
      let anyAlive = false;
      for (const e of game.enemies) {
        if (e.state !== "dead") {
          anyAlive = true;
          break;
        }
      }
      if (!anyAlive) handleWaveCleared(game);
    }
  } else if (game.phase === "bossDown") {
    updateHero(game, dt, input, false);
    updateEnemies(game, dt);
    game.bossDownT -= dt;
    if (game.bossDownT <= 0) finishWin(game);
  }

  if (game.phase !== "go") game.camX = game.arena.camX;
  clampHero(game);
}

// ---------------------------------------------------------------------------
// createGame
// ---------------------------------------------------------------------------

export function createGame(seed = 1) {
  const s = Number(seed) || 1;
  const rng = makeRng(s);
  const arena = ARENAS[0];
  const hero = {
    x: arena.xMin + 220,
    z: 60,
    facing: 1,
    action: "idle",
    actionT: 0,
    alt: 0,
    runPhase: 0,
    comboStage: 0,
    hp: HERO.maxHp,
    maxHp: HERO.maxHp,
    invuln: 0,
    flash: 0,
    // extra state read by tests / optional art
    dashCd: 0,
    dashVx: 0,
    dashVz: 0,
    dashDir: 1,
    chainWindow: 0,
    knockVx: 0,
    hurtT: 0,
    atkHit: true,
  };

  const game = {
    seed: s,
    phase: "fight",
    arenaIndex: 0,
    arena,
    waveIndex: 0,
    waveCount: WAVES[0].length,
    hero,
    enemies: [],
    boss: null,
    projectiles: [],
    score: 0,
    combo: 0,
    comboT: 0,
    bestCombo: 0,
    time: 0,
    hitstop: 0,
    over: false,
    result: null,
    events: [],
    camX: arena.camX,
    kills: 0,
    nextId: 0,
    clearT: 0,
    clearNext: "",
    goT: 0,
    bossDownT: 0,
    strikeBuffered: false,
    _rng: rng,
    _prevStrike: false,
    _prevDash: false,
    _strikePressed: false,
    _dashPressed: false,

    drainEvents() {
      const out = game.events;
      game.events = [];
      return out;
    },

    update(dt, input) {
      const plain = input || {};
      if (game.over) return;
      if (!(dt > 0)) return;
      if (!Number.isFinite(dt)) return;
      if (dt > 0.05) dt = 0.05;
      game.time += dt;
      if (game.hitstop > 0) {
        const used = Math.min(game.hitstop, dt);
        game.hitstop -= used;
        dt -= used;
        if (dt <= 1e-9) return;
      }
      const strike = !!plain.strike;
      const dash = !!plain.dash;
      game._strikePressed = strike && !game._prevStrike;
      game._dashPressed = dash && !game._prevDash;
      game._prevStrike = strike;
      game._prevDash = dash;
      const mx = num(plain.mx);
      const mz = num(plain.mz);
      const steps = Math.max(1, Math.ceil(dt * 60 - 1e-6));
      const h = dt / steps;
      const inp = { mx, mz, strike, dash };
      for (let i = 0; i < steps; i++) {
        step(game, h, inp);
        game._strikePressed = false;
        game._dashPressed = false;
        if (game.over) break;
      }
      game._strikePressed = false;
      game._dashPressed = false;
    },
  };

  // Boot: arena 0 starts with wave 0 spawning in.
  game.events.push({ type: "arenaStart", arena: 0, name: arena.name });
  spawnWave(game);
  return game;
}
