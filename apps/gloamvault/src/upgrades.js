// Upgrade pool. Each entry mutates the player's stats (or grants a flag).
// Relics carry synergy tags; cursed relics trade a strong boon for a real
// downside and are only offered once a run is deep enough.

// `weight` is the floor-1 weight, `growth` is added per floor after that and
// `minFloor` gates a rarity out of the early pool entirely. Rares start
// appearing immediately; epics wait until floor 2 so the first floor teaches
// the basics instead of handing out a run-defining relic in room two.
export const RARITY = {
  common: { label: "Common", css: "#8fa0b8", weight: 10, growth: -0.7, minFloor: 1 },
  rare: { label: "Rare", css: "#5eead4", weight: 5, growth: 0.45, minFloor: 1 },
  epic: { label: "Epic", css: "#ffb454", weight: 2, growth: 0.3, minFloor: 2 },
};

// Offer curation. The vault leans toward the build you already have, but
// never so hard that the offer becomes predictable:
//   - every matching tag adds `affinity` to the weight multiplier,
//   - a tag that has been dry for `tagPityAfter` offers gets a bonus,
//   - every stack you already own dims that relic's weight,
//   - a dry streak of only-common offers slowly boosts rare/epic odds.
// See docs/gloamvault/balance.md (GV-021) for the tuning rationale.
export const OFFER = {
  affinity: 0.4,
  affinityCap: 3,
  maxMult: 2.4,
  duplicateDim: 0.55,
  pityAfter: 2,
  pityStep: 0.25,
  pityCap: 1.75,
  tagPityAfter: 2,
  tagPityBonus: 0.6,
  cursedPityAfter: 3,
};

// Hard caps on the stats that compound into nonsense when stacked. Damage,
// max HP and the ability multipliers stay uncapped on purpose - that is the
// roguelite power fantasy - but rate/volume stats stop where the next stack
// would stop changing the screen (projectile soup, permanent crits, immortal
// lifesteal). Applied in the relics' own apply(), documented in balance.md.
export const STAT_CAPS = {
  projectiles: 6,
  pierce: 5,
  attackRate: 6,
  critChance: 0.6,
  lifesteal: 0.15,
  resetChance: 0.45,
  echoChance: 0.5,
  splash: 140,
  burn: 40,
};

const capped = (stats, key, value = stats[key]) => {
  const cap = STAT_CAPS[key];
  stats[key] = cap === undefined ? value : Math.min(cap, value);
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
      capped(p.stats, "attackRate", p.stats.attackRate * 1.1);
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
      capped(p.stats, "critChance", p.stats.critChance + 0.05);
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
      capped(p.stats, "critChance", p.stats.critChance + 0.04);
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
        capped(p.stats, "projectiles", p.stats.projectiles + 1);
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
      capped(p.stats, "pierce", p.stats.pierce + 1);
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
      capped(p.stats, "lifesteal", p.stats.lifesteal + 0.025);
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
      capped(p.stats, "splash", p.stats.splash + 20);
      capped(p.stats, "burn", p.stats.burn * 1.5);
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
      capped(p.stats, "resetChance", p.stats.resetChance + 0.15);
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
      capped(p.stats, "critChance", p.stats.critChance + 0.08);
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
      capped(p.stats, "lifesteal", p.stats.lifesteal + 0.03);
      capped(p.stats, "attackRate", p.stats.attackRate * 1.08);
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
      capped(p.stats, "burn", p.stats.burn * 1.25);
      capped(p.stats, "splash", p.stats.splash + 12);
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
      capped(p.stats, "pierce", p.stats.pierce + 1);
      capped(p.stats, "attackRate", p.stats.attackRate * 1.06);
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
      capped(p.stats, "echoChance", p.stats.echoChance + 0.25);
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
      capped(p.stats, "projectiles", p.stats.projectiles + 1);
      capped(p.stats, "pierce", p.stats.pierce + 1);
    },
  },

  // ---- Enablers ------------------------------------------------------
  // These are not bigger numbers: each one changes what you do with the
  // controls you already have, or what a build is allowed to become. They
  // are all max 1 so their lines cannot be stacked into a new baseline.
  {
    id: "blink-strike",
    name: "Blink Strike",
    icon: "⌁",
    rarity: "rare",
    max: 1,
    tags: ["swift"],
    desc: "Your dash detonates a shockwave (90% attack damage)",
    apply: (p) => {
      const base = p.dash;
      p.dash = function (now, mx, my) {
        base.call(this, now, mx, my);
        if (this.dead || this.scene?.over || this.scene?.uiPaused) return;
        this.scene.aoeAt(this.x, this.y, 86, this.stats.damage * 0.9, {
          color: 0x5eead4,
          knockback: 260,
        });
      };
    },
  },
  {
    id: "last-light",
    name: "Last Light",
    icon: "☾",
    rarity: "epic",
    max: 1,
    tags: ["blood", "bulwark"],
    desc: "Lose 35% max HP · +8% lifesteal, +18 thorns, +50% execute",
    apply: (p) => {
      const lost = Math.round(p.stats.maxHp * 0.35);
      p.stats.maxHp = Math.max(20, p.stats.maxHp - lost);
      p.stats.hp = Math.min(p.stats.hp, p.stats.maxHp);
      capped(p.stats, "lifesteal", p.stats.lifesteal + 0.08);
      p.stats.thorns += 18;
      p.stats.executioner += 0.5;
    },
  },
  {
    id: "hollow-point",
    name: "Hollow Point",
    icon: "➹",
    rarity: "rare",
    max: 1,
    tags: ["hunter", "projectile"],
    desc: "+1 pierce · +45% execute · crits hit 25% harder",
    apply: (p) => {
      capped(p.stats, "pierce", p.stats.pierce + 1);
      p.stats.executioner += 0.45;
      p.stats.critMult += 0.25;
    },
  },
  {
    id: "overclock",
    name: "Overclock",
    icon: "◈",
    rarity: "epic",
    max: 1,
    tags: ["storm", "crit"],
    desc: "Every 6th attack is a guaranteed crit · -15% ability cooldown",
    apply: (p) => {
      p.stats.overcharge = true;
      p.stats.abilityCd *= 0.85;
    },
  },
  {
    id: "thorn-crown",
    name: "Thorn Crown",
    icon: "✸",
    rarity: "rare",
    max: 1,
    tags: ["bulwark", "blood"],
    desc: "+20 thorns · each hit you take heals 4% max HP",
    apply: (p) => {
      p.stats.thorns += 20;
      const base = p.takeDamage;
      p.takeDamage = function (amount, source) {
        const hit = base.call(this, amount, source);
        if (hit && source && !this.dead) {
          this.heal(this.stats.maxHp * 0.04, true);
        }
        return hit;
      };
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
      const before = p.stats.projectiles;
      capped(p.stats, "projectiles", before + 2);
      p.stats.attackRate *= 0.85;
      (p.curseState ??= {})["frenzy-lens"] = {
        projectiles: p.stats.projectiles - before,
      };
    },
    undo: (p) => {
      p.stats.projectiles -= p.curseState?.["frenzy-lens"]?.projectiles ?? 0;
      p.stats.attackRate /= 0.85;
      delete p.curseState?.["frenzy-lens"];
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
      const before = p.stats.lifesteal;
      capped(p.stats, "lifesteal", before + 0.05);
      p.stats.noHearts = true;
      (p.curseState ??= {})["leech-heart"] = {
        lifesteal: p.stats.lifesteal - before,
      };
    },
    undo: (p) => {
      p.stats.lifesteal -= p.curseState?.["leech-heart"]?.lifesteal ?? 0;
      p.stats.noHearts = false;
      delete p.curseState?.["leech-heart"];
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
      const burn = p.stats.burn;
      const splash = p.stats.splash;
      capped(p.stats, "burn", burn * 1.8);
      capped(p.stats, "splash", splash + 20);
      p.stats.speed *= 0.85;
      (p.curseState ??= {})["ashen-crown"] = {
        burn: p.stats.burn - burn,
        splash: p.stats.splash - splash,
      };
    },
    undo: (p) => {
      const state = p.curseState?.["ashen-crown"];
      p.stats.burn -= state?.burn ?? 0;
      p.stats.splash = Math.max(0, p.stats.splash - (state?.splash ?? 0));
      p.stats.speed /= 0.85;
      delete p.curseState?.["ashen-crown"];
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
          capped(p.stats, "burn", p.stats.burn * 1.2);
          capped(p.stats, "splash", p.stats.splash + 10);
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
          capped(p.stats, "projectiles", p.stats.projectiles + 1);
        },
      },
      {
        count: 4,
        desc: "+1 pierce and +8% attack speed",
        apply: (p) => {
          capped(p.stats, "pierce", p.stats.pierce + 1);
          capped(p.stats, "attackRate", p.stats.attackRate * 1.08);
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
          capped(p.stats, "critChance", p.stats.critChance + 0.06);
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
          capped(p.stats, "critChance", p.stats.critChance + 0.05);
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

// How much a rarity weighs on a given floor (0 = gated out).
export function rarityWeight(rarity, floor = 1) {
  const def = RARITY[rarity];
  if (!def || floor < (def.minFloor ?? 1)) return 0;
  return Math.max(0.5, def.weight + (def.growth ?? 0) * (floor - 1));
}

const tagCountsOf = (player) => {
  const counts = {};
  for (const [id, n] of Object.entries(player.upgradeCounts ?? {})) {
    for (const tag of byId.get(id)?.tags ?? []) {
      counts[tag] = (counts[tag] ?? 0) + n;
    }
  }
  return counts;
};

// Pity/bookkeeping lives on the player so it resets with the run and needs
// no save schema change.
const memoryOf = (player) =>
  (player._offerMemory ??= { dry: 0, cursedDry: 0, tagDry: {} });

export function pickUpgrades(
  player,
  count = 3,
  { minRarity = null, floor = 1, relicCount = 0, curseCount = 0 } = {},
) {
  // Curses only surface once the run has some weight behind it, and never
  // more than two can be carried.
  const allowCurse = (floor >= 2 || relicCount >= 3) && curseCount < 2;
  const mem = memoryOf(player);
  const tagCounts = tagCountsOf(player);

  const buildPool = (min) =>
    UPGRADES.filter((u) => {
      if ((player.upgradeCounts[u.id] ?? 0) >= u.max) return false;
      if (u.cursed && !allowCurse) return false;
      if (rarityWeight(u.rarity, floor) <= 0) return false;
      if (min === "rare" && u.rarity === "common") return false;
      if (min === "epic" && u.rarity !== "epic") return false;
      return true;
    });
  // A treasure chest asking for a rarity the floor cannot roll still pays
  // out: fall back to the full pool instead of offering nothing.
  let pool = buildPool(minRarity);
  if (!pool.length && minRarity) pool = buildPool(null);

  const weightOf = (u) => {
    let w = rarityWeight(u.rarity, floor);
    if (w <= 0) return 0;
    const owned = player.upgradeCounts[u.id] ?? 0;
    w /= 1 + OFFER.duplicateDim * owned;
    let affinity = 0;
    for (const tag of u.tags ?? []) {
      affinity += Math.min(OFFER.affinityCap, tagCounts[tag] ?? 0);
      if ((mem.tagDry[tag] ?? 0) >= OFFER.tagPityAfter) affinity += OFFER.tagPityBonus;
    }
    w *= Math.min(OFFER.maxMult, 1 + OFFER.affinity * affinity);
    if (u.rarity !== "common" && mem.dry >= OFFER.pityAfter) {
      w *= Math.min(
        OFFER.pityCap,
        1 + OFFER.pityStep * (mem.dry - OFFER.pityAfter + 1),
      );
    }
    return w;
  };

  const picks = [];
  let bag = [...pool];
  while (picks.length < count && bag.length) {
    const weights = bag.map(weightOf);
    const total = weights.reduce((a, b) => a + b, 0);
    let chosen = bag[bag.length - 1];
    if (total > 0) {
      let roll = Math.random() * total;
      for (let i = 0; i < bag.length; i++) {
        roll -= weights[i];
        if (roll <= 0) {
          chosen = bag[i];
          break;
        }
      }
    } else {
      chosen = bag[Math.floor(Math.random() * bag.length)];
    }
    picks.push(chosen);
    bag.splice(bag.indexOf(chosen), 1);
    // At most one cursed relic per offer.
    if (chosen.cursed) bag = bag.filter((u) => !u.cursed);
  }

  // Cursed-chest cadence: after a few clean offers, one offer carries a
  // power-with-a-price option. It is one of three, never forced on the
  // player, so it stays a decision instead of a tax.
  if (allowCurse && count >= 3 && picks.length) {
    if (picks.some((u) => u.cursed)) {
      mem.cursedDry = 0;
    } else if ((mem.cursedDry ?? 0) >= OFFER.cursedPityAfter) {
      const cursed = UPGRADES.filter(
        (u) =>
          u.cursed &&
          (player.upgradeCounts[u.id] ?? 0) < u.max &&
          !picks.includes(u),
      );
      if (cursed.length) {
        picks[picks.length - 1] = cursed[Math.floor(Math.random() * cursed.length)];
        mem.cursedDry = 0;
      } else {
        mem.cursedDry = (mem.cursedDry ?? 0) + 1;
      }
    } else {
      mem.cursedDry = (mem.cursedDry ?? 0) + 1;
    }
  }

  // Bookkeeping only for real three-card offers; shop rolls must not move
  // the pity counters.
  if (count >= 3) {
    mem.dry = picks.some((u) => u.rarity !== "common") ? 0 : (mem.dry ?? 0) + 1;
    const offeredTags = new Set(picks.flatMap((u) => u.tags ?? []));
    for (const [tag, n] of Object.entries(tagCounts)) {
      if (n < 2) continue;
      mem.tagDry[tag] = offeredTags.has(tag)
        ? 0
        : (mem.tagDry[tag] ?? 0) + 1;
    }
  }
  return picks;
}
