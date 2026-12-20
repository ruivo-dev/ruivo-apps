#!/usr/bin/env node
// Balance simulation for Cometfall: runs many synthetic drops through the
// real physics + stage generator, without a browser.
//   node scripts/cometfall-balance.mjs [--drops 6] [--trials 300]

import { BOARD } from "../apps/cometfall/constants.js";
import { generateStage, mulberry32 } from "../apps/cometfall/stage.js";
import { createBall, stepBall } from "../apps/cometfall/sim.js";
import { baseMods } from "../apps/cometfall/upgrades.js";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : Number(args[i + 1]) || fallback;
};
const DROPS = opt("drops", 6);
const TRIALS = opt("trials", 300);

function clonePegs(pegs) {
  return pegs.map((p) => ({ ...p }));
}

function oneDrop(pegs, aimX, rand, mods) {
  const ball = createBall(aimX, BOARD.spawnY, { vx: (rand() - 0.5) * 0.35, vy: -1.6 });
  const stats = { hits: 0, wards: 0, crystals: 0, pegs: 0, pops: 0, time: 0, score: 0, combo: 0, maxCombo: 0 };
  const dt = 1 / 120;
  for (let i = 0; i < 120 * 45 && ball.alive; i += 1) {
    for (const peg of pegs) if (peg.cool > 0) peg.cool = Math.max(0, peg.cool - dt);
    stepBall(ball, pegs, dt, mods, (type, data) => {
      if (type !== "peg") return;
      const peg = data.peg;
      if (!peg.alive) return;
      stats.hits += 1;
      stats.combo += 1;
      stats.maxCombo = Math.max(stats.maxCombo, stats.combo);
      const mult = 1 + Math.floor(stats.combo / 4) * 0.5;
      if (peg.type === "ward" || peg.type === "warden") {
        stats.wards += 1;
        peg.hp -= 1;
      } else if (peg.type === "crystal") {
        stats.crystals += 1;
        peg.hp -= 1;
      } else {
        stats.pegs += 1;
        peg.hp -= 1;
      }
      stats.score += ({ peg: 20, ward: 90, warden: 160, guard: 30, crystal: 110, bomb: 80, prism: 65, heart: 55 }[peg.type] ?? 20) * mult;
      if (peg.hp <= 0) {
        stats.pops += 1;
        peg.alive = false;
        if (peg.type === "guard") {
          const eye = pegs.find((p) => p.type === "warden" && p.alive);
          if (eye) { eye.hp -= 2; if (eye.hp <= 0) eye.alive = false; }
        }
      }
    });
    stats.time += dt;
  }
  stats.time = +stats.time.toFixed(1);
  stats.maxCombo = 1 + Math.floor(stats.maxCombo / 4) * 0.5;
  return stats;
}

function simulateStage(stageIndex, trials, drops) {
  const agg = { hits: 0, wards: 0, crystals: 0, time: 0, score: 0, clears: 0, wardLeft: 0, dropsUsed: 0 };
  for (let t = 0; t < trials; t += 1) {
    const rand = mulberry32(t * 2654435761 + stageIndex);
    const pegs = clonePegs(generateStage(stageIndex, mulberry32(stageIndex * 7919 + t)).pegs);
    const mods = baseMods();
    let cleared = false;
    let d = 0;
    for (; d < drops && !cleared; d += 1) {
      const wards = pegs.filter((p) => p.alive && (p.type === "ward" || p.type === "warden"));
      const target = wards.length ? wards[Math.floor(rand() * wards.length)] : pegs[Math.floor(rand() * pegs.length)];
      const aim = Math.max(BOARD.minX + 0.5, Math.min(BOARD.maxX - 0.5, target?.x ?? 0));
      const s = oneDrop(pegs, aim, rand, mods);
      agg.hits += s.hits;
      agg.wards += s.wards;
      agg.crystals += s.crystals;
      agg.time += s.time;
      agg.score += s.score;
      if (!pegs.some((p) => p.alive && (p.type === "ward" || p.type === "warden"))) { cleared = true; agg.dropsUsed += d + 1; }
    }
    if (cleared) agg.clears += 1;
    else agg.wardLeft += pegs.filter((p) => p.alive && (p.type === "ward" || p.type === "warden")).length;
  }
  const n = trials * drops;
  return {
    stage: stageIndex,
    clearRate: +(agg.clears / trials * 100).toFixed(0),
    avgDropsToClear: agg.clears ? +(agg.dropsUsed / agg.clears).toFixed(2) : null,
    hitsPerDrop: +(agg.hits / n).toFixed(2),
    wardHitsPerDrop: +(agg.wards / n).toFixed(2),
    crystalPerDrop: +(agg.crystals / n).toFixed(2),
    avgDropTime: +(agg.time / n).toFixed(1),
    scorePerDrop: Math.round(agg.score / n),
  };
}

console.log(`drops=${DROPS} trials=${TRIALS} (aim at a random live ward)`);
const rows = [];
for (let stage = 1; stage <= 10; stage += 1) rows.push(simulateStage(stage, TRIALS, DROPS));
console.table(rows);
