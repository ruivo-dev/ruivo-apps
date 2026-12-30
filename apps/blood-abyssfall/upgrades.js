/**
 * upgrades.js - the draft pool and the run modifier bag.
 *
 * Every upgrade mutates `run.mods`, never the run directly, so applying a
 * card is instant and stackable. The draft deals from this list.
 */

export function baseMods(perks = {}) {
  return {
    extraComets: 0,
    nudgeMax: 2 + (perks.tilt ?? 0),
    scoreMult: 1 + 0.06 * (perks.lens ?? 0),
    multiball: 0.08 * (perks.twin ?? 0),
    bounce: 1,
    radius: 1,
    comboKeep: 0,
    magnet: 0,
    pull: 1.2,
    chain: 0,
    wardDamage: 0,
    crit: 0,
    slowDrain: false,
    prismTime: 0,
    jackpotGain: 1 + 0.08 * (perks.boost ?? 0),
    gateBonus: perks.gate ?? 0,
    feverAt: Math.max(2, 3 - 0.5 * (perks.spark ?? 0)),
    echo: 0,
    luck: 0,
    cometHeal: 0,
    bombDrop: 0,
    secondWind: false,
    slotBoost: 0,
    pairBoost: 0,
    blast: 0,
    wardChain: 0,
    tripleShot: false,
  };
}

/**
 * rarity: common | rare | epic
 * max: stack limit
 * apply(mods) mutates the modifier bag
 */
export const UPGRADES = [
  {
    id: "comet",
    name: "Double Down",
    icon: "☄",
    rarity: "common",
    max: 4,
    tag: "Pearls",
    desc: "+1 pearl at the start of every stage.",
    apply: (m) => { m.extraComets += 1; },
  },
  {
    id: "nudge",
    name: "Quick Hands",
    icon: "⟿",
    rarity: "common",
    max: 3,
    tag: "Updraft",
    desc: "+1 updraft charge each stage.",
    apply: (m) => { m.nudgeMax += 1; },
  },
  {
    id: "bounce",
    name: "Rubber Check",
    icon: "◌",
    rarity: "common",
    max: 3,
    tag: "Bounce",
    desc: "Pegs kick the pearl 10% harder on every hit.",
    apply: (m) => { m.bounce += 0.1; },
  },
  {
    id: "radius",
    name: "Loaded Dice",
    icon: "●",
    rarity: "common",
    max: 3,
    tag: "Size",
    desc: "The pearl is 12% larger, so it strikes more pegs.",
    apply: (m) => { m.radius += 0.12; },
  },
  {
    id: "score",
    name: "Sharp Suit",
    icon: "◇",
    rarity: "common",
    max: 5,
    tag: "Score",
    desc: "+15% score from every peg.",
    apply: (m) => { m.scoreMult += 0.15; },
  },
  {
    id: "keep",
    name: "Rain Check",
    icon: "✧",
    rarity: "rare",
    max: 2,
    tag: "Combo",
    desc: "Keep 25% more of your combo when a pearl drains.",
    apply: (m) => { m.comboKeep += 0.25; },
  },
  {
    id: "magnet",
    name: "House Magnet",
    icon: "◎",
    rarity: "rare",
    max: 2,
    tag: "Magnet",
    desc: "Nearby pegs pull the pearl in; stronger at higher stacks.",
    apply: (m) => { m.magnet += 1; },
  },
  {
    id: "chain",
    name: "Chain Reaction",
    icon: "⌁",
    rarity: "rare",
    max: 2,
    tag: "Chain",
    desc: "Every 6th peg hit zaps the nearest peg.",
    apply: (m) => { m.chain += 1; },
  },
  {
    id: "multiball",
    name: "Split Bet",
    icon: "⚭",
    rarity: "rare",
    max: 3,
    tag: "Split",
    desc: "+20% chance a drop splits into two pearls. The lane preview shows the exact drop.",
    apply: (m) => { m.multiball += 0.2; },
  },
  {
    id: "triple",
    name: "Triple Shot",
    icon: "⁂",
    rarity: "epic",
    max: 1,
    tag: "Super",
    desc: "Every drop launches 3 pearls in a fan.",
    apply: (m) => { m.tripleShot = true; },
  },
  {
    id: "ward",
    name: "Wardbreaker",
    icon: "✦",
    rarity: "rare",
    max: 2,
    tag: "Wards",
    desc: "Wards break 1 hit sooner per stack.",
    apply: (m) => { m.wardDamage += 1; },
  },
  {
    id: "crit",
    name: "The Tell",
    icon: "✸",
    rarity: "rare",
    max: 3,
    tag: "Crit",
    desc: "+12% chance a hit crits for triple score.",
    apply: (m) => { m.crit += 0.12; },
  },
  {
    id: "slow",
    name: "Slow Roll",
    icon: "◷",
    rarity: "rare",
    max: 1,
    tag: "Slow-mo",
    desc: "The pearl slows near the drain, giving you time to react.",
    apply: (m) => { m.slowDrain = true; },
  },
  {
    id: "prism",
    name: "Long Odds",
    icon: "◫",
    rarity: "rare",
    max: 2,
    tag: "Prism",
    desc: "Prism pegs hold the ×2 multiplier 2 seconds longer.",
    apply: (m) => { m.prismTime += 2; },
  },
  {
    id: "jackpot",
    name: "Fat Stack",
    icon: "★",
    rarity: "rare",
    max: 2,
    tag: "Jackpot",
    desc: "Jackpot ★ charges twice as fast.",
    apply: (m) => { m.jackpotGain += 1; },
  },
  {
    id: "echo",
    name: "Echo Chamber",
    icon: "≋",
    rarity: "epic",
    max: 2,
    tag: "Echo",
    desc: "12% chance a peg hit scores 60% extra.",
    apply: (m) => { m.echo += 0.12; },
  },
  {
    id: "luck",
    name: "Lucky Streak",
    icon: "☾",
    rarity: "epic",
    max: 2,
    tag: "Draft",
    desc: "Rare and epic power-ups appear more often in future drafts.",
    apply: (m) => { m.luck += 1; },
  },
  {
    id: "bombard",
    name: "Bombardier",
    icon: "✹",
    rarity: "epic",
    max: 1,
    tag: "Wards",
    desc: "Ward and boss hits have a 25% chance to blast nearby pegs.",
    apply: (m) => { m.bombDrop += 0.25; },
  },
  {
    id: "secondwind",
    name: "Second Wind",
    icon: "↺",
    rarity: "epic",
    max: 1,
    tag: "Safety",
    desc: "Once per run, a drained pearl that broke no ward is refunded.",
    apply: (m) => { m.secondWind = true; },
  },
  {
    id: "slots",
    name: "High Roller",
    icon: "⋮",
    rarity: "epic",
    max: 1,
    tag: "Slot",
    desc: "Slot triples pay 5× instead of 3×.",
    apply: (m) => { m.slotBoost = 5; },
  },
  {
    id: "blast",
    name: "Updraft Blast",
    icon: "✦",
    rarity: "epic",
    max: 2,
    tag: "Updraft",
    desc: "Each updraft hits nearby pegs for 1 damage per stack.",
    apply: (m) => { m.blast += 1; },
  },
  {
    id: "wardchain",
    name: "Ward Chain",
    icon: "✧",
    rarity: "epic",
    max: 2,
    tag: "Wards",
    desc: "Ward breaks zap the nearest peg for 1 hit per stack.",
    apply: (m) => { m.wardChain += 1; },
  },
  {
    id: "pairup",
    name: "Pair Up",
    icon: "❖",
    rarity: "rare",
    max: 2,
    tag: "Slot",
    desc: "Slot pairs pay one extra time per stack.",
    apply: (m) => { m.pairBoost += 1; },
  },
  {
    id: "heal",
    name: "House Heart",
    icon: "♥",
    rarity: "epic",
    max: 2,
    tag: "Boss",
    desc: "+1 pearl now, and every boss clear pays +1 extra pearl.",
    apply: (m) => { m.cometHeal += 1; },
  },
];

export const byId = (id) => UPGRADES.find((u) => u.id === id);

const WEIGHT = { common: 62, rare: 30, epic: 12 };

/** Weighted draft of up to three cards that are not maxed out.
 * `exclude` keeps a reroll disjoint from the previous hand when possible. */
export function draft(run, rng = Math.random, luckBonus = 0, exclude = []) {
  const owned = run.owned;
  const open = UPGRADES.filter((u) => (owned.get(u.id) ?? 0) < u.max);
  const fresh = open.filter((u) => !exclude.includes(u.id));
  const pool = fresh.length >= Math.min(3, open.length) ? [...fresh] : [...open];
  const luck = run.mods.luck + luckBonus;
  const picks = [];
  while (picks.length < 3 && pool.length) {
    let total = 0;
    const weights = pool.map((u) => {
      const w = WEIGHT[u.rarity] * (1 + (u.rarity === "epic" ? luck * 0.8 : u.rarity === "rare" ? luck * 0.4 : 0));
      total += w;
      return w;
    });
    let roll = rng() * total;
    let index = 0;
    while (index < pool.length - 1 && roll > weights[index]) {
      roll -= weights[index];
      index += 1;
    }
    picks.push(pool[index]);
    pool.splice(index, 1);
  }
  return picks;
}

/** Apply a card to the run and remember the stack count. */
export function applyUpgrade(run, upgrade) {
  upgrade.apply(run.mods);
  run.owned.set(upgrade.id, (run.owned.get(upgrade.id) ?? 0) + 1);
}
