// KAGAMI progression curve (WS-4).
// The difficulty and reward curve by region, plus pure helpers that combat,
// ui and the content lab can share. No imports from other workstreams.

// One row per stage. Values are the target when the player enters the region
// with the expected kit; bossHp assumes the boss's own phase multipliers.
export const REGION_CURVE = [
  {
    region: 'shrine', name: 'Vermilion Shrine', order: 1,
    playerHp: 100, lusterMax: 100, charmSlots: 1, talismanSlots: 1, talismanCasts: 3,
    enemyHpMul: 1, enemyDmgMul: 1, enemyPostureMul: 1, petalIncomeMul: 1,
    bossHp: 720, bossPosture: 120, bossPhases: 3,
    expectedCharms: 0, expectedTalismans: 1, minutes: 25, checkpointEvery: 3,
    note: 'Teaching region: one new verb per room, one mini-boss, one boss.',
  },
  {
    region: 'bamboo', name: 'Bamboo Sea of Clouds', order: 2,
    playerHp: 120, lusterMax: 110, charmSlots: 2, talismanSlots: 2, talismanCasts: 3,
    enemyHpMul: 1.25, enemyDmgMul: 1.15, enemyPostureMul: 1.2, petalIncomeMul: 1.2,
    bossHp: 680, bossPosture: 160, bossPhases: 3,
    expectedCharms: 3, expectedTalismans: 2, minutes: 30, checkpointEvery: 3,
    note: 'Wind and verticality: the flip changes where the floor is.',
  },
  {
    region: 'inkwell', name: 'Inkwell Depths', order: 3,
    playerHp: 140, lusterMax: 120, charmSlots: 3, talismanSlots: 2, talismanCasts: 3,
    enemyHpMul: 1.5, enemyDmgMul: 1.3, enemyPostureMul: 1.4, petalIncomeMul: 1.35,
    bossHp: 860, bossPosture: 200, bossPhases: 3,
    expectedCharms: 6, expectedTalismans: 3, minutes: 35, checkpointEvery: 3,
    note: 'Ink water and paper wards: hazards punish greed, wards reward the right talisman.',
  },
  {
    region: 'sanctum', name: 'Moonmirror Sanctum', order: 4,
    playerHp: 160, lusterMax: 130, charmSlots: 3, talismanSlots: 3, talismanCasts: 3,
    enemyHpMul: 1.75, enemyDmgMul: 1.45, enemyPostureMul: 1.6, petalIncomeMul: 1.5,
    bossHp: 1080, bossPosture: 260, bossPhases: 3,
    expectedCharms: 9, expectedTalismans: 3, minutes: 30, checkpointEvery: 2,
    note: 'Everything reflected. The final arena unfolds with the boss.',
  },
];

export const CURVE_BY_REGION = Object.fromEntries(REGION_CURVE.map((r) => [r.region, r]));

// Scale an enemy definition by region. Pure: returns a new object.
export function enemyStats(def, regionId) {
  const c = CURVE_BY_REGION[regionId] ?? REGION_CURVE[0];
  return {
    id: def.id,
    name: def.name,
    hp: Math.round(def.hp * c.enemyHpMul),
    posture: Math.round(def.posture * c.enemyPostureMul),
    dmgMul: c.enemyDmgMul,
    speed: def.speed,
    role: def.role,
    fear: def.fear,
    moves: def.moves.map((m) => ({ ...m, dmg: Math.round(m.dmg * c.enemyDmgMul) })),
  };
}

// Total petals a region's mandatory route pays out (rough planning number).
export function regionPetalBudget(regionId) {
  const c = CURVE_BY_REGION[regionId];
  if (!c) return 0;
  const kills = 24 + c.order * 6;
  return Math.round(kills * 8 * c.petalIncomeMul + c.order * 40);
}

export const REGION_BOSS = {
  shrine: 'bell_widow', bamboo: 'ink_crane', inkwell: 'mirror_thief', sanctum: 'paper_moon',
};

// Boss hp after phase multipliers: phases 2/3 add a share rather than reset.
export function bossTotalHp(bossId) {
  const row = REGION_CURVE.find((r) => REGION_BOSS[r.region] === bossId);
  if (!row) return 0;
  return Math.round(row.bossHp * (1 + (row.bossPhases - 1) * 0.25));
}

// Compare a saved player against the expected kit at a region entrance.
// Used by content-lab and by progress.js validation, not to gate the player.
export function curveCheck(stats, regionId) {
  const c = CURVE_BY_REGION[regionId];
  if (!c) return { ok: false, missing: ['region'] };
  const missing = [];
  if (stats.hp < c.playerHp * 0.8) missing.push(`hp ${stats.hp} < ${c.playerHp}`);
  if (stats.lusterMax < c.lusterMax * 0.8) missing.push(`luster ${stats.lusterMax} < ${c.lusterMax}`);
  if ((stats.charmSlots ?? 1) < c.charmSlots) missing.push(`charmSlots ${stats.charmSlots} < ${c.charmSlots}`);
  if ((stats.talismanSlots ?? 1) < c.talismanSlots) missing.push(`talismanSlots ${stats.talismanSlots} < ${c.talismanSlots}`);
  return { ok: missing.length === 0, missing, curve: c };
}

// A compact table the lab prints and the ui can show in the pause menu.
export function curveTable() {
  return REGION_CURVE.map((c) => ({
    region: c.region,
    order: c.order,
    hp: c.playerHp,
    luster: c.lusterMax,
    enemyHp: `×${c.enemyHpMul}`,
    enemyDmg: `×${c.enemyDmgMul}`,
    boss: `${c.bossHp} hp / ${c.bossPhases} phases`,
    charms: `${c.expectedCharms} expected`,
    minutes: c.minutes,
  }));
}
