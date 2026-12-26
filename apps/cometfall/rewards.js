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
 * Stage bounty table: rolled on the stage slot and applied before the draft.
 * `apply` receives the live run state plus the stage number.
 */
export const BOUNTIES = [
  {
    id: "pearls",
    art: "cherry",
    name: "Cherry",
    label: () => "Cherry · +2 pearls",
    weight: 30,
    apply: (s) => { s.comets += 2; },
  },
  {
    id: "score",
    art: "bell",
    name: "Bell",
    label: (stage) => `Bell · +${(1000 + stage * 250).toLocaleString("en-US")} score`,
    weight: 25,
    apply: (s, stage) => { s.score += 1000 + stage * 250; },
  },
  {
    id: "heat",
    art: "lemon",
    name: "Lemon",
    label: () => "Lemon · heat +45",
    weight: 14,
    apply: (s) => { s.heat = Math.min(100, s.heat + 45); },
  },
  {
    id: "luck",
    art: "clover",
    name: "Clover",
    label: () => "Clover · draft luck +1",
    weight: 12,
    apply: (s) => { s.bountyLuck += 1; },
  },
  {
    id: "pot",
    art: "diamond",
    name: "Diamond",
    label: () => "Diamond · pot +250",
    weight: 10,
    apply: (s) => { s.pot += 250; },
  },
  {
    id: "nudge",
    art: "bar",
    name: "BAR",
    label: () => "BAR · +1 nudge cap",
    weight: 9,
    apply: (s) => { s.mods.nudgeMax += 1; s.nudges += 1; },
  },
];

/** The rare jackpot symbol: any pair of it feeds the meter and the pot. */
export const SLOT_JACKPOT = { id: "jackpot", art: "seven", name: "Lucky 7", weight: 4 };

/** Jackpot meter charge from a Lucky 7 line (pair = once, triple = ×3). */
export const SLOT_JACKPOT_CHARGE = 12;

export const SLOT_SYMBOLS = [...BOUNTIES, SLOT_JACKPOT];

function pickSymbol(rng) {
  const total = SLOT_SYMBOLS.reduce((sum, s) => sum + s.weight, 0);
  let roll = rng() * total;
  for (const symbol of SLOT_SYMBOLS) {
    roll -= symbol.weight;
    if (roll <= 0) return symbol;
  }
  return SLOT_SYMBOLS[SLOT_SYMBOLS.length - 1];
}

/**
 * Spin the three stage reels. A pair pays that symbol once, a triple pays it
 * three times; three different symbols pay a small consolation.
 */
export function rollSlot(rng) {
  const reels = [pickSymbol(rng), pickSymbol(rng), pickSymbol(rng)];
  const counts = new Map();
  for (const reel of reels) counts.set(reel.id, (counts.get(reel.id) ?? 0) + 1);
  let match = null;
  let count = 0;
  for (const [id, n] of counts) {
    if (n > count) {
      count = n;
      match = SLOT_SYMBOLS.find((s) => s.id === id) ?? null;
    }
  }
  if (count < 2) return { reels, match: null, count: 0 };
  return { reels, match, count };
}

/** Consolation score when no two reels line up. */
export const slotDud = (stage) => 150 + stage * 50;

/** The line under the reels: what the spin paid. */
export function slotPayText(slot, stage = 1) {
  if (!slot.match) return `No line · +${slotDud(stage)}`;
  const line = slot.count === 3 ? "TRIPLE" : "PAIR";
  if (slot.match.id === "jackpot") {
    const gain = SLOT_JACKPOT_CHARGE * (slot.count === 3 ? 3 : 1);
    return `${line} LUCKY 7 · jackpot +${gain}%${slot.count === 3 ? " ×3" : ""}`;
  }
  return `${line} ${slot.match.label(stage)}${slot.count === 3 ? " ×3" : ""}`;
}
