/**
 * upgrades.js - the draft pool and the run modifier bag.
 *
 * Every upgrade mutates `run.mods`, never the run directly, so applying a
 * card is instant and stackable. The draft deals from this list.
 */

export function baseMods(perks = {}) {
  return {
    extraComets: 0,
    nudgeMax: 3 + (perks.tilt ?? 0),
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
    jackpotGain: 1,
    echo: 0,
    luck: 0,
    cometHeal: 0,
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
    name: "Twin Comet",
    icon: "☄",
    rarity: "common",
    max: 4,
    desc: "+1 comet at the start of every stage.",
    apply: (m) => { m.extraComets += 1; },
  },
  {
    id: "nudge",
    name: "Sure Grip",
    icon: "⟿",
    rarity: "common",
    max: 3,
    desc: "+1 nudge charge per stage.",
    apply: (m) => { m.nudgeMax += 1; },
  },
  {
    id: "bounce",
    name: "Elastic Wake",
    icon: "◌",
    rarity: "common",
    max: 3,
    desc: "Pegs bounce the comet 10% harder.",
    apply: (m) => { m.bounce += 0.1; },
  },
  {
    id: "radius",
    name: "Heavy Core",
    icon: "●",
    rarity: "common",
    max: 3,
    desc: "A 12% larger comet: more pegs per drop.",
    apply: (m) => { m.radius += 0.12; },
  },
  {
    id: "score",
    name: "Fine Lens",
    icon: "◇",
    rarity: "common",
    max: 5,
    desc: "+15% score from every peg.",
    apply: (m) => { m.scoreMult += 0.15; },
  },
  {
    id: "keep",
    name: "Afterglow",
    icon: "✧",
    rarity: "rare",
    max: 2,
    desc: "Keep 25% more of your combo when a comet drains.",
    apply: (m) => { m.comboKeep += 0.25; },
  },
  {
    id: "magnet",
    name: "Gravity Well",
    icon: "◎",
    rarity: "rare",
    max: 2,
    desc: "Nearby pegs gently pull the comet in.",
    apply: (m) => { m.magnet += 1; },
  },
  {
    id: "chain",
    name: "Chain Spark",
    icon: "⌁",
    rarity: "rare",
    max: 2,
    desc: "Every 6th peg hit zaps the nearest peg.",
    apply: (m) => { m.chain += 1; },
  },
  {
    id: "multiball",
    name: "Forked Tail",
    icon: "⚭",
    rarity: "rare",
    max: 3,
    desc: "+20% chance a drop splits into two comets.",
    apply: (m) => { m.multiball += 0.2; },
  },
  {
    id: "ward",
    name: "Wardbreaker",
    icon: "✦",
    rarity: "rare",
    max: 2,
    desc: "Wards take one extra hit of damage.",
    apply: (m) => { m.wardDamage += 1; },
  },
  {
    id: "crit",
    name: "Flare Point",
    icon: "✸",
    rarity: "rare",
    max: 3,
    desc: "+12% chance a hit crits for triple score.",
    apply: (m) => { m.crit += 0.12; },
  },
  {
    id: "slow",
    name: "Edge of Time",
    icon: "◷",
    rarity: "rare",
    max: 1,
    desc: "The world slows as the comet nears the drain.",
    apply: (m) => { m.slowDrain = true; },
  },
  {
    id: "prism",
    name: "Long Prism",
    icon: "◫",
    rarity: "rare",
    max: 2,
    desc: "Prism pegs hold the multiplier 2s longer.",
    apply: (m) => { m.prismTime += 2; },
  },
  {
    id: "jackpot",
    name: "Starved Lens",
    icon: "★",
    rarity: "rare",
    max: 2,
    desc: "Crystals charge the jackpot twice as fast.",
    apply: (m) => { m.jackpotGain += 1; },
  },
  {
    id: "echo",
    name: "Echo Chamber",
    icon: "≋",
    rarity: "epic",
    max: 2,
    desc: "12% chance a peg hit resonates for 60% extra score.",
    apply: (m) => { m.echo += 0.12; },
  },
  {
    id: "luck",
    name: "Fortune Orbit",
    icon: "☾",
    rarity: "epic",
    max: 2,
    desc: "Rarer forces appear in future drafts.",
    apply: (m) => { m.luck += 1; },
  },
  {
    id: "heal",
    name: "Ember Heart",
    icon: "♥",
    rarity: "epic",
    max: 2,
    desc: "+1 comet now, and +1 more on every stage clear.",
    apply: (m) => { m.cometHeal += 1; },
  },
];

export const byId = (id) => UPGRADES.find((u) => u.id === id);

const WEIGHT = { common: 62, rare: 30, epic: 12 };

/** Weighted draft of up to three cards that are not maxed out. */
export function draft(run, rng = Math.random, luckBonus = 0) {
  const owned = run.owned;
  const pool = UPGRADES.filter((u) => (owned.get(u.id) ?? 0) < u.max);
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
