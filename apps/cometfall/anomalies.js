/**
 * anomalies.js - per-stage rule twists.
 *
 * From stage 2 on, a stage can carry one readable anomaly: a single rule
 * change announced on the stage banner and kept as a HUD chip. The roll uses
 * the stage rng, so the Daily Drop is identical all day.
 *
 * Anomalies are plain data. stage.js reads the board fields while generating
 * (crystals, ward hp, density), game.js reads the run fields when the stage
 * starts (comets, nudges, twin drops). They never remove the ward objective
 * and never bypass the peg spacing filter.
 */

export const ANOMALIES = [
  {
    id: "crystal-bloom",
    name: "Crystal bloom",
    chip: "✧ crystals ×2",
    hint: "Crystals double. Feed the jackpot.",
    weight: 3,
    minStage: 2,
    boss: true,
    crystalBonus: 4,
  },
  {
    id: "comet-rain",
    name: "Current surge",
    chip: "☄ +2 pearls",
    hint: "Two extra pearls. Spend them well.",
    weight: 3,
    minStage: 2,
    boss: true,
    cometBonus: 2,
  },
  {
    id: "ward-surge",
    name: "Ward surge",
    chip: "✦ wards +1 hp · +1 pearl",
    hint: "Tougher wards, one pearl back.",
    weight: 2,
    minStage: 3,
    boss: false,
    wardHpBonus: 1,
    cometBonus: 1,
  },
  {
    id: "hollow-vault",
    name: "Hollow reef",
    chip: "◌ sparse reef · +1 updraft",
    hint: "Fewer pegs, one extra updraft.",
    weight: 2,
    minStage: 3,
    boss: false,
    thin: 0.32,
    nudgeBonus: 1,
  },
  {
    id: "dense-vault",
    name: "Dense reef",
    chip: "▦ dense reef",
    hint: "A crowded board: more hits per drop.",
    weight: 2,
    minStage: 4,
    boss: false,
    extraPegs: 24,
  },
  {
    id: "twin-moons",
    name: "Twin tides",
    chip: "⚭ every drop splits",
    hint: "Every drop is two pearls.",
    weight: 2,
    minStage: 4,
    boss: true,
    twin: true,
  },
];

/**
 * Weighted anomaly roll. None on stage 1; boss stages only draw from the
 * anomalies marked safe for them and roll less often.
 */
export function rollAnomaly(stage, rand, { boss = false } = {}) {
  if (stage < 2) return null;
  if (rand() >= (boss ? 0.3 : 0.45)) return null;
  const pool = ANOMALIES.filter((a) => stage >= a.minStage && (a.boss || !boss));
  if (!pool.length) return null;
  let total = 0;
  for (const a of pool) total += a.weight;
  let roll = rand() * total;
  for (const a of pool) {
    roll -= a.weight;
    if (roll < 0) return a;
  }
  return pool[pool.length - 1];
}
