// The Primal Rift economy: one currency (Embers), what a run earns and what
// the Threshold charges. Pure data and pure functions only: no storage, no
// world, no rng. main.js wires the payouts, save.js stores the total.
//
// Source of truth: docs/primal-rift/DESIGN-PROGRESSION.md §3.4 and §6, with the
// engineering contract for the save shape in §8.4.

// ------------------------------------------------------------------ payouts
// Per-event bounties (DESIGN §3.4 and §6.7).
export const KILL_EMBERS = { normal: 1, elite: 3, boss: 15 };
export const CLEAR_EMBERS = { fight: 5, elite: 8, boss: 10, rest: 0, shop: 0 };
export const FIRST_CLEAR_BOSS = 25;
export const FIRST_VICTORY = 100;
export const DAILY_EMBERS = { completion: 20, newBest: 10 };

// The median combat chamber in the payout model: 16 normal kills + a fight
// clear = 21. A boss is a boss kill + a boss clear = 25.
export const MEDIAN_COMBAT_KILLS = 16;
export const COMBAT_CHAMBER = MEDIAN_COMBAT_KILLS * KILL_EMBERS.normal + CLEAR_EMBERS.fight; // 21
export const BOSS_CHAMBER = KILL_EMBERS.boss + CLEAR_EMBERS.boss; // 25

// DESIGN §6.1: "Elites add +8 each" on top of the combat-chamber model.
// NOTE: the concrete clear table pays 8 for an elite clear (vs 5 for a fight)
// plus a 3-vs-1 elite kill bounty. Those itemised lines are for the HUD/death
// screen; the aggregate model below is authoritative for a run's bank.
export const ELITE_PREMIUM = 8;

// Model payout per room, already including the elite premium.
export const ROOM_EMBERS = {
  fight: COMBAT_CHAMBER,                 // 21
  elite: COMBAT_CHAMBER + ELITE_PREMIUM, // 29
  boss: BOSS_CHAMBER,                   // 25
  rest: 0,
  shop: 0,
};

export const MAX_HEAT = 31;

/** Pact reward multiplier: 1 + 0.05 × Heat, capped at ×2.55 (31 Heat). */
export function pactMultiplier(heat = 0) {
  const h = Math.max(0, Math.min(MAX_HEAT, Math.floor(Number(heat) || 0)));
  return Number((1 + 0.05 * h).toFixed(2));
}

/** Apply the Pact multiplier to a base total, rounding once at the end. */
export function applyPact(base, heat = 0) {
  return Math.round(Math.max(0, Number(base) || 0) * pactMultiplier(heat));
}

/** Base Embers for one kill. Boss kills are also paid a boss clear. */
export function killEmbers(kind = 'normal') {
  return KILL_EMBERS[kind] ?? KILL_EMBERS.normal;
}

/** Base Embers for clearing a room (rest/shop pay nothing). */
export function clearEmbers(roomType = 'fight') {
  return CLEAR_EMBERS[roomType] ?? 0;
}

/**
 * Embers for one room, Pact included.
 * Boss rooms take the one-time flags; the victory bonus belongs to the final
 * boss (depth 20) and is paid once.
 */
export function roomEmbers(roomType = 'fight', { heat = 0, firstClear = false, victory = false } = {}) {
  const base = ROOM_EMBERS[roomType] ?? 0;
  const bonus = roomType === 'boss'
    ? (firstClear ? FIRST_CLEAR_BOSS : 0) + (victory ? FIRST_VICTORY : 0)
    : 0;
  // One-time bonuses sit outside the Pact multiplier (DESIGN §6.1).
  return applyPact(base, heat) + bonus;
}

/**
 * Banked Embers for a run, following `21 × combat + 25 × bosses` plus the
 * multipliers and one-time bonuses.
 *
 * combatChambers counts non-elite combat rooms; eliteChambers counts elite
 * rooms (each already carries the +8 premium). firstClearBosses is how many of
 * the bosses killed were first clears. The Pact multiplier applies to the run
 * bounties only, not to the one-time bonuses.
 */
export function runEmbers({
  combatChambers = 0,
  eliteChambers = 0,
  bosses = 0,
  firstClearBosses = 0,
  victory = false,
  heat = 0,
} = {}) {
  const base =
    COMBAT_CHAMBER * Math.max(0, combatChambers) +
    ROOM_EMBERS.elite * Math.max(0, eliteChambers) +
    BOSS_CHAMBER * Math.max(0, bosses);
  const bonus =
    FIRST_CLEAR_BOSS * Math.max(0, firstClearBosses) +
    (victory ? FIRST_VICTORY : 0);
  return applyPact(base, heat) + bonus;
}

// ------------------------------------------------------------------ shop
// Run purse prices (DESIGN §2.2). `heal` is a 25% heal, `reroll` one shop reroll.
export const SHOP_PRICES = {
  common: 30,
  rare: 55,
  element: 60,
  epic: 85,
  heal: 25,
  reroll: 15,
};

/** Shop price after the Famine pact (`shopPriceMul`, §8.3). */
export function shopPrice(kind, shopPriceMul = 1) {
  const base = SHOP_PRICES[kind] ?? 0;
  return Math.round(base * Math.max(0, shopPriceMul || 1));
}

// ------------------------------------------------------------------ sigils
// Base cost of rank 1 and the rank cap. This is the single source of truth:
// hub.js builds its SIGILS from it. The four greater Sigils are listed here so
// the sink total is complete; hub.js ships them when their effects land.
export const SIGIL_COSTS = {
  // existing eight (hub.js)
  vital_ember: { cost: 40, maxRank: 5 },
  fleet_sigil: { cost: 35, maxRank: 5 },
  war_sigil: { cost: 50, maxRank: 5 },
  keen_sigil: { cost: 60, maxRank: 3 },
  ward_sigil: { cost: 60, maxRank: 3 },
  rift_sigil: { cost: 80, maxRank: 2 },
  blood_sigil: { cost: 55, maxRank: 4 },
  quick_sigil: { cost: 45, maxRank: 4 },
  // greater four (DESIGN §3.2, pending hub effects)
  rift_memory: { cost: 90, maxRank: 3 },
  boon_sense: { cost: 150, maxRank: 2 },
  aspect_spark: { cost: 120, maxRank: 2 },
  death_ward: { cost: 200, maxRank: 1 },
};

export const GREATER_SIGIL_IDS = ['rift_memory', 'boon_sense', 'aspect_spark', 'death_ward'];

/**
 * Price of the next rank when `owned` ranks are already owned.
 * Rank 1 costs `cost`, rank N costs `cost × N` (matches hub.sigilCost).
 */
export function sigilRankCost(baseCost, owned = 0) {
  return Math.max(0, baseCost) * (Math.max(0, Math.floor(owned)) + 1);
}

/** Total cost to own every rank: cost × (1+2+…+maxRank). */
export function sigilTotalCost(baseCost, maxRank) {
  const n = Math.max(0, Math.floor(maxRank));
  return Math.max(0, baseCost) * (n * (n + 1)) / 2;
}

// ------------------------------------------------------------------ meta sinks
export const HERO_COSTS = { stone: 300, storm: 450, 'null': 600 };
export const ASPECT_COST = 250;
export const ASPECT_COUNT = 6;
export const RIFT_TABLET_COST = 120;
export const RIFT_TABLET_COUNT = 6;
export const STARTING_BOON_SLOT_COST = 150;
export const STARTING_BOON_SLOTS = 2;

export const SIGIL_SINK_TOTAL = Object.values(SIGIL_COSTS)
  .reduce((sum, s) => sum + sigilTotalCost(s.cost, s.maxRank), 0); // 5,385

export const META_SINK = {
  sigils: SIGIL_SINK_TOTAL,
  heroes: Object.values(HERO_COSTS).reduce((a, b) => a + b, 0),
  aspects: ASPECT_COST * ASPECT_COUNT,
  tablets: RIFT_TABLET_COST * RIFT_TABLET_COUNT,
  boonSlots: STARTING_BOON_SLOT_COST * STARTING_BOON_SLOTS,
};

export const META_SINK_TOTAL = Object.values(META_SINK).reduce((a, b) => a + b, 0); // 9,255

// ------------------------------------------------------------------ audit
/**
 * Self-check the tables against DESIGN-PROGRESSION §6 and §9.2.
 * Returns { ok, checks, milestones, sigilSink, sink } so a test can print it.
 */
export function auditEconomy() {
  const depths = [4, 8, 12, 16, 20];
  const expected = [67, 134, 201, 268, 335];
  const milestones = depths.map((depth) =>
    runEmbers({ combatChambers: depth / 2, bosses: depth / 4 }));
  const checks = {
    combatChamber21: COMBAT_CHAMBER === 21,
    bossChamber25: BOSS_CHAMBER === 25,
    milestones: milestones.every((v, i) => v === expected[i]),
    firstVictory560: runEmbers({
      combatChambers: 10, bosses: 5, firstClearBosses: 5, victory: true,
    }) === 560,
    pactCap255: pactMultiplier(MAX_HEAT) === 2.55,
    sigilSink5385: SIGIL_SINK_TOTAL === 5385,
    sinkTotal9255: META_SINK_TOTAL === 9255,
  };
  return {
    ok: Object.values(checks).every(Boolean),
    checks,
    milestones,
    sigilSink: SIGIL_SINK_TOTAL,
    sink: META_SINK_TOTAL,
  };
}
