/**
 * sim.js - the comet's flight.
 *
 * A fixed-step 2D simulation on the board plane: gravity, circle collisions
 * against pegs, wall bounces, the drain. It owns no game rules; it reports
 * what happened through `emit` and the game decides what it means.
 */

import { BOARD, BALL_R, GRAVITY } from "./constants.js";

const WALL_BOUNCE = 0.56;
const TOP_BOUNCE = 0.35;
const MAX_SPEED = 30;

/** Upward kick an updraft gives a pearl. Positive vy points up the board. */
export const UPDRAFT = 7.5;

/**
 * Kick a ball upward and steer it toward `aimX`. Positive vy is upward here
 * (gravity is negative), so the kick is a floor on vy, never a ceiling: a
 * pearl already rocketing up keeps its speed.
 */
export function updraft(ball, aimX) {
  const dx = aimX - ball.x;
  ball.vy = Math.max(ball.vy, UPDRAFT);
  ball.vx += Math.max(-3.4, Math.min(3.4, dx * 2.4)) + Math.sign(dx) * 0.5;
}

/**
 * Pre-rolled drop plan. Rolled while aiming so the lane preview always
 * matches the pearls that will actually launch.
 *   tripleShot -> 3 pearls in a fan (takes precedence)
 *   Twin Drops anomaly or Split Bet -> 2 pearls
 *   otherwise -> 1 pearl with a small random drift
 */
export function rollDropPlan(rng, mods = {}, anomaly = null) {
  if (mods.tripleShot) {
    return {
      count: 3,
      lanes: [
        { dx: -0.32, vx: -1.0, vy: -1.5 },
        { dx: 0, vx: 0, vy: -1.5 },
        { dx: 0.32, vx: 1.0, vy: -1.5 },
      ],
    };
  }
  if (anomaly?.twin || rng() < (mods.multiball ?? 0)) {
    return {
      count: 2,
      lanes: [
        { dx: -0.26, vx: -0.9, vy: -1.5 },
        { dx: 0.26, vx: 0.9, vy: -1.5 },
      ],
    };
  }
  return {
    count: 1,
    lanes: [{ dx: 0, vx: (rng() - 0.5) * 0.35, vy: -1.6 }],
  };
}

/** Absolute spawn positions and velocities for a pre-rolled drop plan. */
export function laneSpawns(aimX, plan) {
  return plan.lanes.map((lane) => ({ x: aimX + lane.dx, vx: lane.vx, vy: lane.vy }));
}

export function createBall(x, y, options = {}) {
  return {
    x,
    y,
    vx: options.vx ?? 0,
    vy: options.vy ?? -1.6,
    r: options.r ?? BALL_R,
    alive: true,
    age: 0,
    stuck: 0,
    nearDrain: false,
  };
}

function clampSpeed(ball) {
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > MAX_SPEED) {
    const scale = MAX_SPEED / speed;
    ball.vx *= scale;
    ball.vy *= scale;
  }
}

export function stepBall(ball, pegs, dt, mods, emit) {
  if (!ball.alive) return;
  ball.age += dt;

  // Magnetism: a gentle pull toward nearby pegs, stronger toward the wards
  // that anchor a stage - the vault wants you to hit them.
  for (const peg of pegs) {
    if (!peg.alive) continue;
    const dx = peg.x - ball.x;
    const dy = peg.y - ball.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < 0.0001) continue;
    const wardish = peg.type === "ward" || peg.type === "warden";
    const range = wardish ? 2.8 : 1.9;
    if (d2 >= range * range) continue;
    const d = Math.sqrt(d2);
    const basePull = wardish ? 10 : (mods.pull ?? 0) + (mods.magnet ?? 0) * 3;
    const strength = basePull * (1 - d / range);
    if (strength <= 0) continue;
    ball.vx += (dx / d) * strength * dt;
    ball.vy += (dy / d) * strength * dt;
  }

  ball.vy += GRAVITY * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  // Pegs.
  for (const peg of pegs) {
    if (!peg.alive) continue;
    const dx = ball.x - peg.x;
    const dy = ball.y - peg.y;
    const rr = ball.r + peg.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) continue;

    const d = Math.sqrt(d2) || 0.0001;
    const nx = dx / d;
    const ny = dy / d;
    ball.x += nx * (rr - d);
    ball.y += ny * (rr - d);

    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      const e = Math.min(0.96, 0.88 * (mods.bounce ?? 1));
      ball.vx -= (1 + e) * vn * nx;
      ball.vy -= (1 + e) * vn * ny;
      const kick = 1.15 * Math.min(1.2, mods.bounce ?? 1);
      ball.vx += nx * kick;
      ball.vy += ny * kick;
      // A hair of tangential friction keeps contacts from feeling weightless.
      ball.vx *= 0.996;
      ball.vy *= 0.996;
    }

    if (peg.cool <= 0) {
      peg.cool = 0.085;
      emit("peg", { peg, x: ball.x, y: ball.y, speed: Math.hypot(ball.vx, ball.vy) });
    }
  }

  // Walls.
  const left = BOARD.minX + ball.r;
  const right = BOARD.maxX - ball.r;
  if (ball.x < left) {
    ball.x = left;
    if (ball.vx < 0) ball.vx *= -WALL_BOUNCE;
  } else if (ball.x > right) {
    ball.x = right;
    if (ball.vx > 0) ball.vx *= -WALL_BOUNCE;
  }

  const top = BOARD.maxY - ball.r;
  if (ball.y > top) {
    ball.y = top;
    if (ball.vy > 0) ball.vy *= -TOP_BOUNCE;
    ball.vy -= 0.5;
  }

  // Anti-stuck: a comet wedged between pegs gets a nudge from the vault.
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed < 0.55 && ball.y < BOARD.maxY - 1) {
    ball.stuck += dt;
    if (ball.stuck > 0.65) {
      ball.stuck = 0;
      // Deterministic kick from the simulation state so seeded replays match.
      const seed = Math.sin(ball.age * 12.9898 + ball.x * 78.233 + ball.y * 37.719) * 43758.5453;
      const jitter = seed - Math.floor(seed);
      ball.vx += (jitter - 0.5) * 7;
      ball.vy += 2.4;
    }
  } else {
    ball.stuck = 0;
  }

  ball.nearDrain = ball.y < BOARD.minY + 1.6;

  // Long-shot safety: the vault starts pulling a comet that overstays.
  if (ball.age > 12) ball.vy -= 9 * dt;
  if (ball.age > 22) {
    ball.alive = false;
    emit("drain", { ball, timeout: true });
    return;
  }

  clampSpeed(ball);

  if (ball.y < BOARD.drainY - ball.r) {
    ball.alive = false;
    emit("drain", { ball });
  }
}
