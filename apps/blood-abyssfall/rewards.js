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
function gainPearls(s, n) {
  if (typeof s.gainPearls === "function") return s.gainPearls(n);
  s.comets = (s.comets ?? 0) + n;
  return 0;
}

export const BOUNTIES = [
  {
    id: "cherry",
    art: "cherry",
    name: "Cherry",
    label: () => "Cherry · +1 pearl",
    weight: 30,
    apply: (s) => { gainPearls(s, 1); },
  },
  {
    id: "bell",
    art: "bell",
    name: "Bell",
    label: (stage) => `Bell · +${(1500 + stage * 450).toLocaleString("en-US")} score`,
    weight: 25,
    apply: (s, stage) => { s.score += 1500 + stage * 450; },
  },
  {
    id: "lemon",
    art: "lemon",
    name: "Lemon",
    label: () => "Lemon · +1 updraft",
    weight: 14,
    apply: (s) => { s.nudges += 1; },
  },
  {
    id: "clover",
    art: "clover",
    name: "Clover",
    label: () => "Clover · jackpot +10%",
    weight: 12,
    apply: (s) => { s.jackpot = Math.min(100, (s.jackpot ?? 0) + 10); },
  },
  {
    id: "diamond",
    art: "diamond",
    name: "Diamond",
    label: () => "Diamond · jackpot +15%",
    weight: 10,
    apply: (s) => { s.jackpot = Math.min(100, (s.jackpot ?? 0) + 15); },
  },
  {
    id: "bar",
    art: "bar",
    name: "BAR",
    label: () => "BAR · +1 updraft per stage",
    weight: 9,
    apply: (s) => { s.mods.nudgeMax += 1; s.nudges += 1; },
  },
];

/** The rare jackpot symbol: any pair of it feeds the jackpot meter. */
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
export const slotDud = (stage) => 900 + stage * 180;

/** Jackpot base before the combo multiplier: scales with depth. */
export const jackpotBase = (stage) => 1600 + stage * 380;

/** The line under the reels: what the spin paid. */
export function slotPayText(slot, stage = 1, triple = 3, pair = 1) {
  if (!slot.match) return `No line · +${slotDud(stage)}`;
  const times = slot.count === 3 ? triple : pair;
  const line = slot.count === 3 ? "TRIPLE" : "PAIR";
  const mult = slot.count === 3 ? ` ×${triple}` : (pair !== 1 ? ` ×${pair}` : "");
  if (slot.match.id === "jackpot") {
    const gain = SLOT_JACKPOT_CHARGE * times;
    return `${line} LUCKY 7 · jackpot +${gain}%${mult}`;
  }
  return `${line} ${slot.match.label(stage)}${mult}`;
}
