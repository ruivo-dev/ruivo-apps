/**
 * stage.js - seeded chamber generation.
 *
 * A stage is a bag of pegs on the board plane. Patterns are generated as
 * candidate points, filtered by a minimum spacing (so the comet can always
 * pass between two pegs), then dressed with a handful of special pegs.
 * Deterministic for a given rng, so the Daily Drop is identical all day.
 */

import { BOARD, BALL_R } from "./constants.js";
import { rollAnomaly } from "./anomalies.js";
import { STAGES_PER_WORLD, isWorldBoss, stageDisplayName, stageStep, stageTheme, worldForStage } from "./worlds.js";

export const PEG_R = 0.30;

/** Boss phase from remaining hp: 1 fresh, 2 at two-thirds, 3 at one-third. */
export function bossPhaseFor(hp, maxHp) {
  if (hp <= 0 || maxHp <= 0) return 0;
  if (hp <= maxHp / 3) return 3;
  if (hp <= (maxHp * 2) / 3) return 2;
  return 1;
}

export const stageName = stageDisplayName;

/** Mulberry32 - small, fast, seedable. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFromString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const X_MIN = BOARD.minX + 0.8;
const X_MAX = BOARD.maxX - 0.8;
const Y_MIN = BOARD.minY + 0.9;
const Y_MAX = BOARD.maxY - 1.2;
const MIN_GAP = 1.22;

function grid(rng, stage) {
  const pts = [];
  const rowGap = Math.max(1.12, 1.38 - stage * 0.02);
  const colGap = 1.26;
  let row = 0;
  for (let y = Y_MAX; y >= Y_MIN; y -= rowGap, row += 1) {
    const offset = row % 2 ? colGap / 2 : 0;
    for (let x = X_MIN + offset; x <= X_MAX; x += colGap) {
      if (rng() < 0.10 + Math.min(0.16, stage * 0.018)) continue;
      pts.push([x + (rng() - 0.5) * 0.12, y + (rng() - 0.5) * 0.08]);
    }
  }
  return pts;
}

function rings(rng, stage) {
  const pts = [];
  const cx = 0;
  const cy = -0.4;
  const count = 3 + (stage % 3);
  for (let ring = 0; ring < count; ring += 1) {
    const radius = 1.25 + ring * 1.4;
    const n = Math.max(6, Math.round(radius * 4.9));
    const phase = rng() * Math.PI * 2;
    for (let i = 0; i < n; i += 1) {
      const a = phase + (i / n) * Math.PI * 2;
      const x = cx + Math.cos(a) * radius;
      const y = cy + Math.sin(a) * radius * 1.12;
      if (x > X_MIN && x < X_MAX && y > Y_MIN && y < Y_MAX) pts.push([x, y]);
    }
  }
  return pts;
}

function diamond(rng, stage) {
  const pts = [];
  const cy = 0.2;
  const layers = 4 + (stage % 3);
  for (let layer = 0; layer < layers; layer += 1) {
    const rx = 1.0 + layer * 1.2;
    const ry = 1.3 + layer * 1.5;
    const perimeter = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
    const n = Math.max(4, Math.round(perimeter / 1.28));
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2 + Math.PI / 4 + layer * 0.13;
      const x = Math.cos(a) * rx;
      const y = cy + Math.sin(a) * ry;
      if (x > X_MIN && x < X_MAX && y > Y_MIN && y < Y_MAX) pts.push([x, y]);
    }
  }
  return pts;
}

function columns(rng, stage) {
  const pts = [];
  const cols = 5 + (stage % 2);
  for (let c = 0; c < cols; c += 1) {
    const x = X_MIN + ((X_MAX - X_MIN) / (cols - 1)) * c;
    const amp = 0.4 + rng() * 0.6;
    const freq = 0.5 + rng() * 0.6;
    const phase = rng() * Math.PI * 2;
    for (let y = Y_MIN; y <= Y_MAX; y += 1.26) {
      pts.push([x + Math.sin(y * freq + phase) * amp * 0.45, y]);
    }
  }
  return pts;
}

function spiral(rng, stage) {
  const pts = [];
  const turns = 3.2 + (stage % 2) * 0.6;
  const n = 110 + stage * 6;
  const phase = rng() * Math.PI * 2;
  for (let i = 0; i < n; i += 1) {
    const t = i / n;
    const a = phase + t * turns * Math.PI * 2;
    const radius = 0.55 + t * 4.8;
    const x = Math.cos(a) * radius * 0.92;
    const y = Math.sin(a) * radius * 1.28 - 0.4;
    if (x > X_MIN && x < X_MAX && y > Y_MIN && y < Y_MAX) pts.push([x, y]);
  }
  return pts;
}

function sprinkle(rng, stage) {
  const pts = [];
  const n = 72 + stage * 6;
  for (let i = 0; i < n; i += 1) {
    pts.push([X_MIN + rng() * (X_MAX - X_MIN), Y_MIN + rng() * (Y_MAX - Y_MIN)]);
  }
  return pts;
}

const PATTERNS = [grid, rings, diamond, columns, spiral, sprinkle];

export function generateStage(index, rng, options = {}) {
  const stage = Math.max(1, index | 0);
  const rand = rng ?? mulberry32(stage * 7919);
  const boss = isWorldBoss(stage);
  const lap = Math.floor((stage - 1) / 30);
  const houseRules = Math.max(0, Math.min(3, options.houseRules ?? 0));
  const late = Math.max(0, Math.floor((stage - 13) / 2)) + Math.max(0, Math.floor((stage - 21) / 3)) + houseRules;
  const pattern = PATTERNS[(stage + Math.floor(rand() * PATTERNS.length)) % PATTERNS.length];
  const candidates = pattern(rand, stage);

  // Keep points inside the play area and spaced so the comet can pass.
  const kept = [];
  for (const [x, y] of candidates) {
    if (x < X_MIN || x > X_MAX || y < Y_MIN || y > Y_MAX) continue;
    let ok = true;
    for (const p of kept) {
      const dx = p.x - x;
      const dy = p.y - y;
      if (dx * dx + dy * dy < MIN_GAP * MIN_GAP) { ok = false; break; }
    }
    if (ok) kept.push({ x, y });
  }

  const pegs = kept.map((p, id) => ({
    id,
    x: p.x,
    y: p.y,
    r: PEG_R,
    type: "peg",
    hp: 1,
    maxHp: 1,
    alive: true,
    cool: 0,
    glow: 0,
    popT: 0,
    flash: 0,
  }));

  // One readable twist per stage; rolled from the stage rng so it is
  // deterministic for a seed (and therefore for the Daily Drop). QA can force
  // one (or null) to exercise a specific rule.
  const anomaly = "forceAnomaly" in options ? options.forceAnomaly : rollAnomaly(stage, rand, { boss });

  // Boss roster: six distinct fights, one per world cycle: The House, The
  // Dealer, The Pit Boss, The Shark, The Vault and The Collector.
  let bossKind = null;
  let bossReserve = [];
  if (boss) {
    const kinds = ["eye", "maw", "angler", "shark", "vault", "collector"];
    bossKind = kinds[(((Math.floor(stage / 5) - 1) % 6) + 6) % 6];
    const phase = rand();
    const eyeHp = 5 + Math.floor(stage / 5) + late + lap * 2;
    const eyeY = bossKind === "maw" ? -1.2 : bossKind === "angler" ? 1.0 : bossKind === "shark" ? 0 : -0.2;
    const sweepAxis = bossKind === "eye" ? "x" : bossKind === "shark" ? "y" : null;
    const eye = {
      id: pegs.length,
      x: 0,
      y: eyeY,
      baseX: 0,
      baseY: eyeY,
      r: bossKind === "maw" ? 0.84 : bossKind === "vault" ? 0.8 : 0.72,
      type: "warden",
      variant: bossKind,
      hp: eyeHp,
      maxHp: eyeHp,
      phase: 1,
      sweepAxis,
      sweepAmp: sweepAxis ? (bossKind === "eye" ? 1.8 : 1.5) : 0,
      sweepMax: sweepAxis ? (bossKind === "eye" ? 2.4 : 2.2) : 0,
      sweepMode: "sweep",
      magnet: 0,
      shielded: false,
      alive: true, cool: 0, glow: 0, popT: 0, flash: 0,
    };
    pegs.push(eye);
    const guards = [];
    const addGuard = (x, y, hp = 2, r = PEG_R * 1.15, orbitRx = 0, orbitRy = 0) => {
      const guard = {
        id: pegs.length, x, y, r, type: "guard", hp, maxHp: hp,
        alive: true, cool: 0, glow: 0, popT: 0, flash: 0,
      };
      if (orbitRx > 0) {
        guard.orbit = true;
        guard.orbitRx = orbitRx;
        guard.orbitRy = orbitRy;
        guard.orbitAngle = Math.atan2((y - eye.y) / orbitRy, (x - eye.x) / orbitRx);
      }
      pegs.push(guard);
      guards.push(guard);
    };
    if (bossKind === "eye") {
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2 + phase;
        addGuard(eye.x + Math.cos(a) * 1.9, eye.y + Math.sin(a) * 2.2, 2, PEG_R * 1.15, 1.9, 2.2);
      }
    } else if (bossKind === "maw") {
      // Two heavy card plates above, a ring of small guards below.
      addGuard(eye.x - 1.9, eye.y + 3.1, 3, PEG_R * 1.3);
      addGuard(eye.x + 1.9, eye.y + 3.1, 3, PEG_R * 1.3);
      for (let i = 0; i < 4; i += 1) {
        const a = Math.PI * (0.18 + i * 0.22) + phase * 0.2;
        addGuard(eye.x + Math.cos(a) * 2.8, eye.y + Math.sin(a) * 2.5, 2, PEG_R * 1.15, 2.8, 2.5);
      }
    } else if (bossKind === "angler") {
      // A fan of guards below the wheel.
      for (let i = 0; i < 5; i += 1) {
        const a = Math.PI * (0.16 + i * 0.17) + phase * 0.3;
        addGuard(eye.x + Math.cos(a) * 2.4, eye.y - Math.abs(Math.sin(a)) * 2.3, 2, PEG_R * 1.15, 2.4, 2.3);
      }
      const lure = {
        id: pegs.length, x: 0, y: 4.2, r: PEG_R * 1.1, type: "crystal",
        hp: 1, maxHp: 1, alive: true, cool: 0, glow: 0, popT: 0, flash: 0,
      };
      pegs.push(lure);
      guards.push(lure);
    } else if (bossKind === "shark") {
      // The Shark circles vertically with a ring of five fins.
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2 + phase;
        addGuard(eye.x + Math.cos(a) * 2.6, eye.y + Math.sin(a) * 1.9, 2, PEG_R * 1.15, 2.6, 1.9);
      }
    } else if (bossKind === "vault") {
      // The Vault hides behind six orbiting lock plates.
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2 + phase;
        addGuard(eye.x + Math.cos(a) * 2.2, eye.y + Math.sin(a) * 2.1, 2, PEG_R * 1.15, 2.2, 2.1);
      }
    } else {
      // The Collector keeps four enforcers close.
      for (let i = 0; i < 4; i += 1) {
        const a = (i / 4) * Math.PI * 2 + phase;
        addGuard(eye.x + Math.cos(a) * 2.6, eye.y + Math.sin(a) * 2.2, 2, PEG_R * 1.15, 2.6, 2.2);
      }
    }
    if (["maw", "shark", "vault", "collector"].includes(bossKind)) {
      bossReserve = [{ x: -4.0, y: 2.6 }, { x: 4.0, y: 2.6 }, { x: -4.1, y: -4.4 }, { x: 4.1, y: -4.4 }];
    }
    const bossPegs = [eye, ...guards];
    // Clear the arena for the boss's whole movement path: the warden can
    // slide across the table (The House), so sample every sweep center and
    // every orbiting guard around it. Nothing may overlap while they move.
    const centers = [];
    if (eye.sweepMax > 0) {
      for (let i = 0; i <= 16; i += 1) {
        const d = -eye.sweepMax + (2 * eye.sweepMax * i) / 16;
        centers.push(eye.sweepAxis === "x" ? [eye.baseX + d, eye.baseY] : [eye.baseX, eye.baseY + d]);
      }
    } else {
      centers.push([eye.baseX, eye.baseY]);
    }
    const shapes = [];
    for (const [cx, cy] of centers) {
      shapes.push({ x: cx, y: cy, r: eye.r });
      for (const guard of guards) {
        if (!guard.orbit) continue;
        for (let i = 0; i < 24; i += 1) {
          const a = (i / 24) * Math.PI * 2;
          shapes.push({ x: cx + Math.cos(a) * guard.orbitRx, y: cy + Math.sin(a) * guard.orbitRy, r: guard.r });
        }
      }
    }
    for (const guard of guards) if (!guard.orbit) shapes.push({ x: guard.x, y: guard.y, r: guard.r });
    for (const spot of bossReserve) shapes.push({ x: spot.x, y: spot.y, r: PEG_R * 1.15 });
    for (let i = pegs.length - 1; i >= 0; i -= 1) {
      const p = pegs[i];
      if (bossPegs.includes(p)) continue;
      const hitsBoss = shapes.some((b) => Math.hypot(b.x - p.x, b.y - p.y) < b.r + PEG_R * 1.35 + 0.1);
      if (hitsBoss) pegs.splice(i, 1);
    }
    pegs.forEach((p, index) => { p.id = index; });
  }

  // Balatro-style boss rules: each boss debuffs the stage in one readable
  // way, announced on the banner. They never remove the ward objective.
  const bossRule =
    bossKind === "eye" ? "Hardened wards · The House slides"
      : bossKind === "maw" ? "Gate sealed · Re-deals guards when hurt"
        : bossKind === "angler" ? "Payout -25% · Skims a pearl when hurt"
          : bossKind === "shark" ? "Circles the table · Payout -10%"
            : bossKind === "vault" ? "Shielded while guards live"
              : bossKind === "collector" ? "Skims an updraft · Payout -15%"
                : "";
  const bossWardHp = bossKind === "eye" ? 1 : 0;
  const bossPayout = bossKind === "angler" ? 0.75 : bossKind === "shark" ? 0.9 : bossKind === "collector" ? 0.85 : 1;
  const bossSealsGate = bossKind === "maw";

  // Anomalies that reshape the board run before dressing, so the ward
  // objective is still dealt from the final peg field.
  if (anomaly?.thin) {
    const normal = pegs.filter((p) => p.type === "peg");
    const room = Math.max(0, pegs.length - 30);
    const remove = Math.min(room, Math.floor(normal.length * anomaly.thin));
    for (let i = 0; i < remove; i += 1) {
      const [gone] = normal.splice(Math.floor(rand() * normal.length), 1);
      pegs.splice(pegs.indexOf(gone), 1);
    }
  }
  if (anomaly?.extraPegs) {
    let added = 0;
    for (let tries = 0; tries < anomaly.extraPegs * 10 && added < anomaly.extraPegs; tries += 1) {
      const x = X_MIN + rand() * (X_MAX - X_MIN);
      const y = Y_MIN + rand() * (Y_MAX - Y_MIN);
      const clear = pegs.every((p) => Math.hypot(p.x - x, p.y - y) >= Math.max(MIN_GAP, p.r + PEG_R + 2 * BALL_R + 0.04));
      if (!clear) continue;
      pegs.push({ id: pegs.length, x, y, r: PEG_R, type: "peg", hp: 1, maxHp: 1, alive: true, cool: 0, glow: 0, popT: 0, flash: 0 });
      added += 1;
    }
  }
  pegs.forEach((p, index) => { p.id = index; });

  // Low pegs get fewer decorate roles so a ward is never glued to the drain.
  const playable = pegs.filter((p) => p.y < Y_MAX - 0.4 && p.y > Y_MIN + 0.4);

  const take = (count, filter, minDist = 1.7) => {
    const chosen = [];
    const pool = playable.filter((p) => p.type === "peg" && (!filter || filter(p)));
    for (let guard = 0; guard < 400 && chosen.length < count && pool.length; guard += 1) {
      const p = pool.splice(Math.floor(rand() * pool.length), 1)[0];
      if (chosen.every((c) => Math.hypot(c.x - p.x, c.y - p.y) > minDist)) chosen.push(p);
    }
    return chosen;
  };

  const dress = (peg, type, hp) => {
    peg.type = type;
    peg.hp = hp;
    peg.maxHp = hp;
  };

  const wardCount = boss
    ? 2 + Math.min(2, Math.floor(stage / 15))
    : Math.min(5 + Math.min(2, Math.floor((stage - 1) / 30)), 2 + Math.floor(stage / 4));
  const wardHp = boss
    ? Math.min(3 + Math.floor((stage - 1) / 10) + lap, 1 + Math.floor(stage / 10) + bossWardHp)
    : 1 + Math.floor(stage / 7) + late + lap + (anomaly?.wardHpBonus ?? 0);
  const wards = take(wardCount, null, boss ? 2.6 : 1.8);
  for (const p of wards) {
    p.r = PEG_R * 1.35;
    dress(p, "ward", wardHp);
  }

  const crystalBase = stage >= 2 ? 3 + Math.min(5, stage) : 2;
  const crystals = take(crystalBase + (anomaly?.crystalBonus ?? 0), null, 1.4);
  for (const p of crystals) dress(p, "crystal", 1);

  // Lucky pegs: rare gold clovers that pay a burst and feed the jackpot.
  if (stage >= 3) {
    for (const p of take(1 + Math.min(2, Math.floor(stage / 8)), null, 1.6)) dress(p, "lucky", 1);
  }

  if (stage >= 2) {
    for (const p of take(1 + Math.min(2, Math.floor(stage / 3)), null, 2.2)) dress(p, "prism", 1);
  }
  if (stage >= 3) {
    for (const p of take(1 + Math.min(3, Math.floor(stage / 4)), null, 2.0)) dress(p, "bomb", 1);
  }
  if (stage >= 4 && rand() < 0.35) {
    for (const p of take(1, null, 2.4)) dress(p, "heart", 1);
  }
  if (boss) {
    for (const p of take(1, null, 3.0)) dress(p, "heart", 1);
  }

  return {
    index: stage,
    name: stageDisplayName(stage),
    world: worldForStage(stage).id,
    step: stageStep(stage),
    steps: STAGES_PER_WORLD,
    worldBoss: boss,
    boss,
    bossKind,
    bossName: { eye: "The House", maw: "The Dealer", angler: "The Pit Boss", shark: "The Shark", vault: "The Vault", collector: "The Collector" }[bossKind] ?? "",
    bossRule,
    bossReserve,
    bossT: 0,
    payout: bossPayout,
    sealGate: bossSealsGate,
    pegs,
    wards: pegs.filter((p) => p.type === "ward" || p.type === "warden"),
    theme: stageTheme(stage),
    anomaly,
  };
}

/** How many live ward targets remain (guards do not count). */
export function wardsLeft(stage) {
  return stage.pegs.filter((p) => p.alive && (p.type === "ward" || p.type === "warden")).length;
}
