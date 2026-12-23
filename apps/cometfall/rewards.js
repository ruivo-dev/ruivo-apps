/**
 * rewards.js - the pure reward tables behind the addiction loop.
 *
 * The combo ladder names each multiplier step, and the stage bounty is the
 * little slot roll after every clear. Both are plain data so the tests can
 * pin their behaviour without a browser.
 */

/** Named combo ladder, brightest first. `big` tiers get the full banner. */
export const COMBO_TIERS = [
  { at: 15, name: "ABYSSAL", big: true },
  { at: 10, name: "ULTRA", big: true },
  { at: 7, name: "INSANE", big: true },
  { at: 5, name: "CRAZY", big: true },
  { at: 4, name: "GREAT", big: false },
  { at: 3, name: "NICE", big: false },
  { at: 2, name: "WARM", big: false },
];

/** The highest tier a multiplier has reached, or null below the ladder. */
export function comboTier(mult) {
  return COMBO_TIERS.find((tier) => mult >= tier.at) ?? null;
}

/**
 * Stage bounty table: rolled once per clear and applied before the draft.
 * `apply` receives the live run state plus the stage number.
 */
export const BOUNTIES = [
  {
    id: "pearls",
    label: () => "☄ +2 pearls",
    weight: 30,
    apply: (s) => { s.comets += 2; },
  },
  {
    id: "score",
    label: (stage) => `✦ +${(1000 + stage * 250).toLocaleString("en-US")} score`,
    weight: 25,
    apply: (s, stage) => { s.score += 1000 + stage * 250; },
  },
  {
    id: "heat",
    label: () => "♨ heat +45",
    weight: 14,
    apply: (s) => { s.heat = Math.min(100, s.heat + 45); },
  },
  {
    id: "luck",
    label: () => "✧ draft luck +1",
    weight: 12,
    apply: (s) => { s.bountyLuck += 1; },
  },
  {
    id: "pot",
    label: () => "◎ pot +250",
    weight: 10,
    apply: (s) => { s.pot += 250; },
  },
  {
    id: "nudge",
    label: () => "⟿ +1 nudge cap",
    weight: 9,
    apply: (s) => { s.mods.nudgeMax += 1; s.nudges += 1; },
  },
];

/** Weighted roll of one bounty. Deterministic for a seeded rng. */
export function rollBounty(rng) {
  const total = BOUNTIES.reduce((sum, bounty) => sum + bounty.weight, 0);
  let roll = rng() * total;
  for (const bounty of BOUNTIES) {
    roll -= bounty.weight;
    if (roll <= 0) return bounty;
  }
  return BOUNTIES[BOUNTIES.length - 1];
}
