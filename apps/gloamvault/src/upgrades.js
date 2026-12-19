// Upgrade pool. Each entry mutates the player's stats (or grants a flag).

export const RARITY = {
  common: { label: "Common", css: "#8fa0b8", weight: 10 },
  rare: { label: "Rare", css: "#5eead4", weight: 5 },
  epic: { label: "Epic", css: "#ffb454", weight: 2 },
};

export const UPGRADES = [
  // ---- Common -------------------------------------------------------
  {
    id: "honed-edge",
    name: "Honed Edge",
    icon: "⚔",
    rarity: "common",
    max: 6,
    desc: "+12% damage",
    apply: (p) => {
      p.stats.damage *= 1.12;
    },
  },
  {
    id: "swift-boots",
    name: "Swift Boots",
    icon: "➤",
    rarity: "common",
    max: 5,
    desc: "+8% move speed",
    apply: (p) => {
      p.stats.speed *= 1.08;
    },
  },
  {
    id: "quick-hands",
    name: "Quick Hands",
    icon: "⚡",
    rarity: "common",
    max: 5,
    desc: "+10% attack speed",
    apply: (p) => {
      p.stats.attackRate *= 1.1;
    },
  },
  {
    id: "vitality",
    name: "Vitality",
    icon: "❤",
    rarity: "common",
    max: 6,
    desc: "+18 max HP and heal for it",
    apply: (p) => {
      p.stats.maxHp += 18;
      p.stats.hp = Math.min(p.stats.maxHp, p.stats.hp + 18);
    },
  },
  {
    id: "focus-charm",
    name: "Focus Charm",
    icon: "◈",
    rarity: "common",
    max: 4,
    desc: "-10% ability cooldown",
    apply: (p) => {
      p.stats.abilityCd *= 0.9;
    },
  },
  {
    id: "light-step",
    name: "Light Step",
    icon: "⌁",
    rarity: "common",
    max: 4,
    desc: "-10% dash cooldown",
    apply: (p) => {
      p.stats.dashCd *= 0.9;
    },
  },
  {
    id: "lucky-mark",
    name: "Lucky Mark",
    icon: "✧",
    rarity: "common",
    max: 5,
    desc: "+5% critical chance",
    apply: (p) => {
      p.stats.critChance += 0.05;
    },
  },
  {
    id: "ember-heart",
    name: "Ember Heart",
    icon: "☄",
    rarity: "common",
    max: 4,
    desc: "+15% ability power",
    apply: (p) => {
      p.stats.abilityPower *= 1.15;
    },
  },
  {
    id: "magnet-rune",
    name: "Magnet Rune",
    icon: "◎",
    rarity: "common",
    max: 4,
    desc: "+35 pickup radius",
    apply: (p) => {
      p.stats.pickupRadius += 35;
    },
  },
  {
    id: "regen-sigil",
    name: "Regen Sigil",
    icon: "✚",
    rarity: "common",
    max: 4,
    desc: "+0.5 HP per second",
    apply: (p) => {
      p.stats.regen += 0.5;
    },
  },

  // ---- Rare ---------------------------------------------------------
  {
    id: "twin-shot",
    name: "Twin Shot",
    icon: "⋔",
    rarity: "rare",
    max: 3,
    desc: "+1 projectile (melee: +12% damage and reach)",
    apply: (p) => {
      if (p.cls.attackStyle === "melee") {
        p.stats.damage *= 1.12;
        p.stats.range *= 1.08;
      } else {
        p.stats.projectiles += 1;
      }
    },
  },
  {
    id: "piercing-veil",
    name: "Piercing Veil",
    icon: "➳",
    rarity: "rare",
    max: 3,
    desc: "+1 projectile pierce",
    apply: (p) => {
      p.stats.pierce += 1;
    },
  },
  {
    id: "blood-drinker",
    name: "Blood Drinker",
    icon: "♥",
    rarity: "rare",
    max: 3,
    desc: "+2.5% lifesteal",
    apply: (p) => {
      p.stats.lifesteal += 0.025;
    },
  },
  {
    id: "bulwark-plate",
    name: "Bulwark Plate",
    icon: "▣",
    rarity: "rare",
    max: 3,
    desc: "+8% damage reduction",
    apply: (p) => {
      p.stats.damageReduction = Math.min(
        0.6,
        p.stats.damageReduction + 0.08,
      );
    },
  },
  {
    id: "glass-cannon",
    name: "Glass Cannon",
    icon: "◭",
    rarity: "rare",
    max: 2,
    desc: "+30% damage, -12 max HP",
    apply: (p) => {
      p.stats.damage *= 1.3;
      p.stats.maxHp = Math.max(20, p.stats.maxHp - 12);
      p.stats.hp = Math.min(p.stats.hp, p.stats.maxHp);
    },
  },
  {
    id: "executioner",
    name: "Executioner",
    icon: "☠",
    rarity: "rare",
    max: 2,
    desc: "+35% damage to enemies below 30% HP",
    apply: (p) => {
      p.stats.executioner += 0.35;
    },
  },
  {
    id: "pyre",
    name: "Pyre",
    icon: "♨",
    rarity: "rare",
    max: 3,
    desc: "+20 splash radius, +50% burn",
    apply: (p) => {
      p.stats.splash += 20;
      p.stats.burn *= 1.5;
    },
  },
  {
    id: "chrono-reset",
    name: "Chrono Reset",
    icon: "↻",
    rarity: "rare",
    max: 2,
    desc: "15% chance on kill to reset your ability",
    apply: (p) => {
      p.stats.resetChance += 0.15;
    },
  },
  {
    id: "thorns",
    name: "Iron Thorns",
    icon: "✸",
    rarity: "rare",
    max: 3,
    desc: "Contact enemies take 14 damage",
    apply: (p) => {
      p.stats.thorns += 14;
    },
  },

  // ---- Epic ---------------------------------------------------------
  {
    id: "phoenix-feather",
    name: "Phoenix Feather",
    icon: "♜",
    rarity: "epic",
    max: 1,
    desc: "Revive once per run with half HP",
    apply: (p) => {
      p.stats.revives += 1;
    },
  },
  {
    id: "echo-strike",
    name: "Echo Strike",
    icon: "≋",
    rarity: "epic",
    max: 1,
    desc: "Attacks have a 25% chance to strike twice",
    apply: (p) => {
      p.stats.echoChance += 0.25;
    },
  },
  {
    id: "overcharge",
    name: "Overcharge",
    icon: "⌁",
    rarity: "epic",
    max: 1,
    desc: "Every 6th attack is a guaranteed critical",
    apply: (p) => {
      p.stats.overcharge = true;
    },
  },
];

const byId = new Map(UPGRADES.map((u) => [u.id, u]));
export const upgradeById = (id) => byId.get(id);

export function pickUpgrades(player, count = 3, { minRarity = null } = {}) {
  const pool = UPGRADES.filter((u) => {
    if ((player.upgradeCounts[u.id] ?? 0) >= u.max) return false;
    if (minRarity === "rare" && u.rarity === "common") return false;
    if (minRarity === "epic" && u.rarity !== "epic") return false;
    return true;
  });
  const picks = [];
  const bag = [...pool];
  while (picks.length < count && bag.length) {
    const total = bag.reduce((sum, u) => sum + RARITY[u.rarity].weight, 0);
    let roll = Math.random() * total;
    let chosen = bag[bag.length - 1];
    for (const u of bag) {
      roll -= RARITY[u.rarity].weight;
      if (roll <= 0) {
        chosen = u;
        break;
      }
    }
    picks.push(chosen);
    bag.splice(bag.indexOf(chosen), 1);
  }
  return picks;
}
