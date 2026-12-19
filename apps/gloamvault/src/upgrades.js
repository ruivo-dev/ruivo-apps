// Upgrade pool. Each entry mutates the player's stats (or grants a flag).
// Relics carry synergy tags; cursed relics trade a strong boon for a real
// downside and are only offered once a run is deep enough.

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
    tags: ["swift"],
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
    tags: ["swift"],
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
    tags: ["bulwark"],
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
    tags: ["arcane"],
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
    tags: ["swift"],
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
    tags: ["crit"],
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
    tags: ["burn"],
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
    tags: ["arcane"],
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
    tags: ["bulwark"],
    desc: "+0.5 HP per second",
    apply: (p) => {
      p.stats.regen += 0.5;
    },
  },
  {
    id: "keen-eye",
    name: "Keen Eye",
    icon: "◉",
    rarity: "common",
    max: 4,
    tags: ["hunter", "crit"],
    desc: "+4% crit chance, +10% crit damage",
    apply: (p) => {
      p.stats.critChance += 0.04;
      p.stats.critMult += 0.1;
    },
  },
  {
    id: "gloam-lantern",
    name: "Gloam Lantern",
    icon: "⌾",
    rarity: "common",
    max: 4,
    tags: ["arcane"],
    desc: "+40 pickup radius, +0.3 HP per second",
    apply: (p) => {
      p.stats.pickupRadius += 40;
      p.stats.regen += 0.3;
    },
  },

  // ---- Rare ---------------------------------------------------------
  {
    id: "twin-shot",
    name: "Twin Shot",
    icon: "⋔",
    rarity: "rare",
    max: 3,
    tags: ["projectile"],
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
    tags: ["projectile"],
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
    tags: ["blood"],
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
    tags: ["bulwark"],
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
    tags: ["blood"],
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
    tags: ["crit"],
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
    tags: ["burn"],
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
    tags: ["arcane"],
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
    tags: ["bulwark"],
    desc: "Contact enemies take 14 damage",
    apply: (p) => {
      p.stats.thorns += 14;
    },
  },
  {
    id: "hunters-mark",
    name: "Hunter's Mark",
    icon: "➹",
    rarity: "rare",
    max: 3,
    tags: ["hunter", "crit"],
    desc: "+8% crit chance, +20% damage to enemies below 30% HP",
    apply: (p) => {
      p.stats.critChance += 0.08;
      p.stats.executioner += 0.2;
    },
  },
  {
    id: "sanguine-fang",
    name: "Sanguine Fang",
    icon: "❥",
    rarity: "rare",
    max: 3,
    tags: ["blood", "swift"],
    desc: "+3% lifesteal, +8% attack speed",
    apply: (p) => {
      p.stats.lifesteal += 0.03;
      p.stats.attackRate *= 1.08;
    },
  },
  {
    id: "cinder-lash",
    name: "Cinder Lash",
    icon: "♨",
    rarity: "rare",
    max: 3,
    tags: ["burn"],
    desc: "+25% burn, +12 splash radius",
    apply: (p) => {
      p.stats.burn *= 1.25;
      p.stats.splash += 12;
    },
  },
  {
    id: "bastion-heart",
    name: "Bastion Heart",
    icon: "▣",
    rarity: "rare",
    max: 3,
    tags: ["bulwark"],
    desc: "+10% max HP, contact foes take 10 damage",
    apply: (p) => {
      const gain = Math.round(p.stats.maxHp * 0.1);
      p.stats.maxHp += gain;
      p.stats.hp = Math.min(p.stats.maxHp, p.stats.hp + gain);
      p.stats.thorns += 10;
    },
  },
  {
    id: "storm-sigil",
    name: "Storm Sigil",
    icon: "⌁",
    rarity: "rare",
    max: 2,
    tags: ["storm", "arcane"],
    desc: "-12% ability cooldown, +15% ability power",
    apply: (p) => {
      p.stats.abilityCd *= 0.88;
      p.stats.abilityPower *= 1.15;
    },
  },
  {
    id: "splinter-core",
    name: "Splinter Core",
    icon: "✳",
    rarity: "rare",
    max: 3,
    tags: ["projectile", "swift"],
    desc: "+1 pierce, +6% attack speed",
    apply: (p) => {
      p.stats.pierce += 1;
      p.stats.attackRate *= 1.06;
    },
  },

  // ---- Epic ---------------------------------------------------------
  {
    id: "phoenix-feather",
    name: "Phoenix Feather",
    icon: "♜",
    rarity: "epic",
    max: 1,
    tags: ["blood"],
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
    tags: ["projectile"],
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
    tags: ["crit"],
    desc: "Every 6th attack is a guaranteed critical",
    apply: (p) => {
      p.stats.overcharge = true;
    },
  },
  {
    id: "thunderhead",
    name: "Thunderhead",
    icon: "☈",
    rarity: "epic",
    max: 1,
    tags: ["storm"],
    desc: "+35% ability power, -10% ability cooldown",
    apply: (p) => {
      p.stats.abilityPower *= 1.35;
      p.stats.abilityCd *= 0.9;
    },
  },
  {
    id: "ricochet-rune",
    name: "Ricochet Rune",
    icon: "⤴",
    rarity: "epic",
    max: 1,
    tags: ["projectile"],
    desc: "+1 projectile, +1 pierce",
    apply: (p) => {
      p.stats.projectiles += 1;
      p.stats.pierce += 1;
    },
  },

  // ---- Cursed -------------------------------------------------------
  // Strong boons with a real cost. They reuse the normal rarity keys so the
  // offer overlay renders them unchanged; the curse lives in the name/desc.
  // Each has an `undo` so a fountain can cleanse it.
  {
    id: "blood-pact",
    name: "Blood Pact",
    icon: "♰",
    rarity: "rare",
    max: 1,
    cursed: true,
    tags: ["blood"],
    desc: "+40% damage · -20% max HP",
    apply: (p) => {
      const lost = Math.round(p.stats.maxHp * 0.2);
      p.stats.maxHp = Math.max(20, p.stats.maxHp - lost);
      p.stats.hp = Math.min(p.stats.hp, p.stats.maxHp);
      p.stats.damage *= 1.4;
      (p.curseState ??= {})["blood-pact"] = { lost };
    },
    undo: (p) => {
      p.stats.damage /= 1.4;
      p.stats.maxHp += p.curseState?.["blood-pact"]?.lost ?? 0;
      delete p.curseState?.["blood-pact"];
      p.stats.hp = Math.min(p.stats.hp, p.stats.maxHp);
    },
  },
  {
    id: "frenzy-lens",
    name: "Frenzy Lens",
    icon: "⧉",
    rarity: "rare",
    max: 1,
    cursed: true,
    tags: ["projectile"],
    desc: "+2 projectiles · -15% attack speed",
    apply: (p) => {
      p.stats.projectiles += 2;
      p.stats.attackRate *= 0.85;
    },
    undo: (p) => {
      p.stats.projectiles = Math.max(1, p.stats.projectiles - 2);
      p.stats.attackRate /= 0.85;
    },
  },
  {
    id: "leech-heart",
    name: "Leeching Heart",
    icon: "❥",
    rarity: "epic",
    max: 1,
    cursed: true,
    tags: ["blood"],
    desc: "+5% lifesteal · hearts no longer drop",
    apply: (p) => {
      p.stats.lifesteal += 0.05;
      p.stats.noHearts = true;
    },
    undo: (p) => {
      p.stats.lifesteal -= 0.05;
      p.stats.noHearts = false;
    },
  },
  {
    id: "gilded-greed",
    name: "Gilded Greed",
    icon: "¤",
    rarity: "rare",
    max: 1,
    cursed: true,
    tags: ["swift"],
    desc: "+50% gloam · -10% move speed",
    apply: (p) => {
      p.stats.gloamMult = (p.stats.gloamMult ?? 1) * 1.5;
      p.stats.speed *= 0.9;
    },
    undo: (p) => {
      p.stats.gloamMult = (p.stats.gloamMult ?? 1.5) / 1.5;
      p.stats.speed /= 0.9;
    },
  },
  {
    id: "ashen-crown",
    name: "Ashen Crown",
    icon: "♛",
    rarity: "epic",
    max: 1,
    cursed: true,
    tags: ["burn"],
    desc: "+80% burn, +20 splash · -15% move speed",
    apply: (p) => {
      p.stats.burn *= 1.8;
      p.stats.splash += 20;
      p.stats.speed *= 0.85;
    },
    undo: (p) => {
      p.stats.burn /= 1.8;
      p.stats.splash = Math.max(0, p.stats.splash - 20);
      p.stats.speed /= 0.85;
    },
  },
];

// Set bonuses: collect enough distinct relics sharing a tag and the vault
// rewards the build. Tiers are applied in order, once per run.
export const TAG_BONUSES = {
  burn: {
    label: "Burn",
    tiers: [
      {
        count: 2,
        desc: "+20% burn and +10 splash",
        apply: (p) => {
          p.stats.burn *= 1.2;
          p.stats.splash += 10;
        },
      },
    ],
  },
  projectile: {
    label: "Projectile",
    tiers: [
      {
        count: 2,
        desc: "+1 projectile",
        apply: (p) => {
          p.stats.projectiles += 1;
        },
      },
      {
        count: 4,
        desc: "+1 pierce and +8% attack speed",
        apply: (p) => {
          p.stats.pierce += 1;
          p.stats.attackRate *= 1.08;
        },
      },
    ],
  },
  crit: {
    label: "Crit",
    tiers: [
      {
        count: 2,
        desc: "+6% crit chance",
        apply: (p) => {
          p.stats.critChance += 0.06;
        },
      },
      {
        count: 4,
        desc: "+35% crit damage",
        apply: (p) => {
          p.stats.critMult += 0.35;
        },
      },
    ],
  },
  bulwark: {
    label: "Bulwark",
    tiers: [
      {
        count: 2,
        desc: "+12 max HP",
        apply: (p) => {
          p.stats.maxHp += 12;
          p.stats.hp += 12;
        },
      },
      {
        count: 4,
        desc: "+6% damage reduction",
        apply: (p) => {
          p.stats.damageReduction = Math.min(
            0.6,
            p.stats.damageReduction + 0.06,
          );
        },
      },
    ],
  },
  swift: {
    label: "Swift",
    tiers: [
      {
        count: 2,
        desc: "+8% move speed",
        apply: (p) => {
          p.stats.speed *= 1.08;
        },
      },
    ],
  },
  arcane: {
    label: "Arcane",
    tiers: [
      {
        count: 2,
        desc: "-10% ability cooldown",
        apply: (p) => {
          p.stats.abilityCd *= 0.9;
        },
      },
    ],
  },
  blood: {
    label: "Blood",
    tiers: [
      {
        count: 2,
        desc: "+2% lifesteal",
        apply: (p) => {
          p.stats.lifesteal += 0.02;
        },
      },
      {
        count: 4,
        desc: "+10% damage",
        apply: (p) => {
          p.stats.damage *= 1.1;
        },
      },
    ],
  },
  hunter: {
    label: "Hunter",
    tiers: [
      {
        count: 2,
        desc: "+25% damage to low-HP enemies and +5% crit chance",
        apply: (p) => {
          p.stats.executioner += 0.25;
          p.stats.critChance += 0.05;
        },
      },
    ],
  },
  storm: {
    label: "Storm",
    tiers: [
      {
        count: 2,
        desc: "+20% ability power and -10% ability cooldown",
        apply: (p) => {
          p.stats.abilityPower *= 1.2;
          p.stats.abilityCd *= 0.9;
        },
      },
    ],
  },
};

const byId = new Map(UPGRADES.map((u) => [u.id, u]));
export const upgradeById = (id) => byId.get(id);

export function pickUpgrades(
  player,
  count = 3,
  { minRarity = null, floor = 1, relicCount = 0, curseCount = 0 } = {},
) {
  // Curses only surface once the run has some weight behind it, and never
  // more than two can be carried.
  const allowCurse = (floor >= 2 || relicCount >= 3) && curseCount < 2;
  const pool = UPGRADES.filter((u) => {
    if ((player.upgradeCounts[u.id] ?? 0) >= u.max) return false;
    if (u.cursed && !allowCurse) return false;
    if (minRarity === "rare" && u.rarity === "common") return false;
    if (minRarity === "epic" && u.rarity !== "epic") return false;
    return true;
  });
  const picks = [];
  let bag = [...pool];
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
    // At most one cursed relic per offer.
    if (chosen.cursed) bag = bag.filter((u) => !u.cursed);
  }
  return picks;
}
