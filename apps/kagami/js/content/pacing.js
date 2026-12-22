// Encounter pacing for the four regions (WS-9, KG-039).
//
// Data only: how many bodies a room fields, how many waves, how often an elite
// shows up and what a clear is worth. The wave director in combat/waves.js
// reads this; content rooms can override any field with their own `waves`.
//
// The curve is deliberately flat-ish early and denser late: stage 1 teaches
// one foe at a time, stage 4 fields a crowd and expects a build.

export const REGION_PACING = {
  shrine: {
    region: 'shrine', order: 1,
    budget: [6, 8],       // bodies per room: 4-8 concurrent in a 3.0 arena
    density: 2,           // authored spawns are fielded twice in the early game
    waves: 2,
    eliteEvery: 2,        // one elite every N combat rooms
    affixes: ['warded', 'frenzied'],
    eliteHp: 1.5,
    targetSeconds: [30, 60],
    rewardPetals: [10, 16],
    waveGap: 0.9,
  },
  bamboo: {
    region: 'bamboo', order: 2,
    budget: [8, 10],
    density: 2,
    waves: 2,
    eliteEvery: 2,
    affixes: ['frenzied', 'mirrorbound'],
    eliteHp: 1.55,
    targetSeconds: [30, 60],
    rewardPetals: [14, 20],
    waveGap: 0.85,
  },
  inkwell: {
    region: 'inkwell', order: 3,
    budget: [8, 10],
    density: 1,
    waves: 2,
    eliteEvery: 2,
    affixes: ['mirrorbound', 'explosive'],
    eliteHp: 1.6,
    targetSeconds: [35, 70],
    rewardPetals: [16, 24],
    waveGap: 0.8,
  },
  sanctum: {
    region: 'sanctum', order: 4,
    budget: [10, 12],
    density: 1,
    waves: 2,
    eliteEvery: 1,
    affixes: ['warded', 'mirrorbound', 'explosive'],
    eliteHp: 1.7,
    targetSeconds: [40, 80],
    rewardPetals: [20, 30],
    waveGap: 0.75,
  },
};

export const REGION_POOL = {
  // The 3.0 archetypes, two introduced per region and combined later.
  shrine: ['chochin', 'kasa', 'bellMonk', 'oniBrute'],
  bamboo: ['koiSpirit', 'paperApparition', 'nue', 'chochin'],
  inkwell: ['sumiNezumi', 'paperApparition', 'kasa', 'nue'],
  sanctum: ['nue', 'paperApparition', 'koiSpirit', 'oniBrute'],
};

export const AFFIX_TEXT = {
  warded: 'WARDED · its shield must be broken',
  frenzied: 'FRENZIED · faster, shorter wind-ups',
  mirrorbound: 'MIRRORBOUND · alternate forms to cut it',
  explosive: 'EXPLOSIVE · it bursts when it dies',
};

export function pacingFor(regionId) {
  return REGION_PACING[regionId] || REGION_PACING.shrine;
}

// Deterministic budget roll: the low end early, the high end as the story
// deepens, so a room's weight tracks its region instead of a flat constant.
export function bodyBudget(pacing, rng, roomIndex = 0) {
  const [lo, hi] = pacing.budget;
  const roll = rng ? rng.next() : 0.5;
  const depth = Math.min(1, roomIndex / 10);
  return Math.round(lo + (hi - lo) * (0.35 + roll * 0.45 + depth * 0.2));
}

export function rewardFor(pacing, elite = false, rng = null) {
  const [lo, hi] = pacing.rewardPetals;
  const roll = rng ? rng.next() : 0.5;
  const base = Math.round(lo + (hi - lo) * roll);
  return { petals: elite ? Math.round(base * 2.2) : base };
}
