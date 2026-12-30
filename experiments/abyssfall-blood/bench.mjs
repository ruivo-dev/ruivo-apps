import { BOARD } from "../../apps/cometfall/constants.js";
import { generateStage, mulberry32 } from "../../apps/cometfall/stage.js";
import { createBall, stepBall } from "../../apps/cometfall/sim.js";
import { baseMods } from "../../apps/cometfall/upgrades.js";

function round1(x){ return Math.round(x*10)/10; }
function round2(x){ return Math.round(x*100)/100; }
const roundInt = (x) => Math.round(x);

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
      if (peg.type === "ward" || peg.type === "warden") { stats.wards += 1; peg.hp -= 1; }
      else if (peg.type === "crystal") { stats.crystals += 1; peg.hp -= 1; }
      else { stats.pegs += 1; peg.hp -= 1; }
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
  stats.time = round1(stats.time);
  return stats;
}

const MODS = baseMods();

export function simulateStage(stageIndex, trials, drops) {
  let hits=0, wards=0, crystals=0, time=0, score=0, clears=0, dropsUsed=0;
  for (let t = 0; t < trials; t += 1) {
    const rand = mulberry32(t * 2654435761 + stageIndex);
    const pegs = generateStage(stageIndex, mulberry32(stageIndex * 7919 + t)).pegs.map((p) => ({ ...p }));
    const mods = MODS;
    let cleared = false;
    let d = 0;
    for (; d < drops && !cleared; d += 1) {
      const liveWards = pegs.filter((p) => p.alive && (p.type === "ward" || p.type === "warden"));
      const target = liveWards.length ? liveWards[Math.floor(rand() * liveWards.length)] : pegs[Math.floor(rand() * pegs.length)];
      const aim = Math.max(BOARD.minX + 0.5, Math.min(BOARD.maxX - 0.5, target?.x ?? 0));
      const s = oneDrop(pegs, aim, rand, mods);
      hits += s.hits; wards += s.wards; crystals += s.crystals; time += s.time; score += s.score;
      if (!pegs.some((p) => p.alive && (p.type === "ward" || p.type === "warden"))) { cleared = true; dropsUsed += d + 1; }
    }
    if (cleared) clears += 1;
  }
  const n = trials * drops;
  return {
    stage: stageIndex,
    clearRate: roundInt(clears / trials * 100),
    avgDropsToClear: clears ? round2(dropsUsed / clears) : 0,
    hitsPerDrop: round2(hits / n),
    wardHitsPerDrop: round2(wards / n),
    crystalPerDrop: round2(crystals / n),
    avgDropTime: round1(time / n),
    scorePerDrop: roundInt(score / n),
  };
}
export function benchWorkload(trials, drops) {
  let checksum = 0n;
  const M = (1n << 64n) - 1n;
  const f64buf = new DataView(new ArrayBuffer(8));
  for (let stage = 1; stage <= 10; stage += 1) {
    const r = simulateStage(stage, trials, drops);
    f64buf.setFloat64(0, r.hitsPerDrop, false);
    const bits = f64buf.getBigUint64(0, false);
    checksum = (checksum + BigInt(r.clearRate) * 1000003n + BigInt(r.scorePerDrop) * 1009n + bits) & M;
  }
  return checksum;
}

if (typeof process !== "undefined" && process.argv[2] === "rows") {
  const trials = Number(process.argv[3] || 30);
  const drops = Number(process.argv[4] || 6);
  console.log("stage clear% avgDrops hits/drop ward/drop crystal/drop time/drop score/drop");
  for (let stage = 1; stage <= 10; stage += 1) {
    const r = simulateStage(stage, trials, drops);
    console.log(r.stage, r.clearRate, r.avgDropsToClear.toFixed(2), r.hitsPerDrop.toFixed(2), r.wardHitsPerDrop.toFixed(2), r.crystalPerDrop.toFixed(2), r.avgDropTime.toFixed(1), r.scorePerDrop);
  }
} else if (typeof process !== "undefined" && process.argv[2] === "run") {
  const trials = Number(process.argv[3] || 30);
  const drops = Number(process.argv[4] || 6);
  const t0 = process.hrtime.bigint();
  const c = benchWorkload(trials, drops);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  console.log(`bench trials=${trials} drops=${drops} ms=${ms.toFixed(1)} checksum=${c}`);
}
