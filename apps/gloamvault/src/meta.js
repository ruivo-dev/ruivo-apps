// Permanent, gloam-funded upgrades bought between runs.
//
// Every entry is data: presentation, a rank cap, a cost curve and an
// apply(player, rank) that mutates a freshly constructed Player. Owned ranks
// live in save.meta as { [upgradeId]: rank } and are read through the helpers
// below, so the shop, the save and the player never drift apart.

import { loadSave, writeSave } from "./save.js";

// Cost of the next rank: base for rank 0, then step for every rank owned.
const rankCost = (base, step = base) => (rank) => base + step * rank;

export const META_UPGRADES = [
  // ---- Account-wide -------------------------------------------------
  {
    id: "vault-heart",
    name: "Vault Heart",
    icon: "❤",
    desc: "+10 starting max HP per rank",
    maxRank: 5,
    cost: rankCost(15, 10),
    apply: (p, rank) => {
      p.stats.maxHp += 10 * rank;
    },
  },
  {
    id: "keen-edge",
    name: "Keen Edge",
    icon: "⚔",
    desc: "+6% starting damage per rank",
    maxRank: 5,
    cost: rankCost(20, 15),
    apply: (p, rank) => {
      p.stats.damage *= 1 + 0.06 * rank;
    },
  },
  {
    id: "fleet-step",
    name: "Fleet Step",
    icon: "⇢",
    desc: "-5% dash cooldown per rank",
    maxRank: 4,
    cost: rankCost(20, 15),
    apply: (p, rank) => {
      p.stats.dashCd *= Math.max(0.6, 1 - 0.05 * rank);
    },
  },
  {
    id: "lucky-mark",
    name: "Lucky Mark",
    icon: "✧",
    desc: "+2% critical chance per rank",
    maxRank: 4,
    cost: rankCost(20, 15),
    apply: (p, rank) => {
      p.stats.critChance += 0.02 * rank;
    },
  },
  {
    id: "magnet-rune",
    name: "Magnet Rune",
    icon: "◎",
    desc: "+15 pickup radius per rank",
    maxRank: 3,
    cost: rankCost(10, 10),
    apply: (p, rank) => {
      p.stats.pickupRadius += 15 * rank;
    },
  },
  {
    id: "iron-ward",
    name: "Iron Ward",
    icon: "▣",
    desc: "+2% damage reduction per rank",
    maxRank: 3,
    cost: rankCost(25, 20),
    apply: (p, rank) => {
      p.stats.damageReduction = Math.min(
        0.6,
        p.stats.damageReduction + 0.02 * rank,
      );
    },
  },

  // ---- Class perks (only apply when playing that class) --------------
  {
    id: "aegis-oath",
    name: "Aegis Oath",
    icon: "⛨",
    desc: "Warden: +2.5% damage reduction per rank",
    classId: "warden",
    maxRank: 3,
    cost: rankCost(20, 15),
    apply: (p, rank) => {
      p.stats.damageReduction = Math.min(
        0.6,
        p.stats.damageReduction + 0.025 * rank,
      );
    },
  },
  {
    id: "windrunner",
    name: "Windrunner",
    icon: "➶",
    desc: "Strider: +4% move speed per rank",
    classId: "strider",
    maxRank: 3,
    cost: rankCost(20, 15),
    apply: (p, rank) => {
      p.stats.speed *= 1 + 0.04 * rank;
    },
  },
  {
    id: "cinder-pact",
    name: "Cinder Pact",
    icon: "✦",
    desc: "Emberwright: +2 burn damage per rank",
    classId: "emberwright",
    maxRank: 3,
    cost: rankCost(20, 15),
    apply: (p, rank) => {
      p.stats.burn += 2 * rank;
    },
  },
];

const byId = new Map(META_UPGRADES.map((u) => [u.id, u]));

export const metaById = (id) => byId.get(id);

// Rank owned, clamped to the upgrade's max (a corrupt save can hold anything).
export function getMetaRank(id) {
  const upg = byId.get(id);
  if (!upg) return 0;
  const raw = loadSave().meta?.[id] ?? 0;
  const rank = Number.isFinite(raw) ? Math.floor(raw) : 0;
  return Math.max(0, Math.min(upg.maxRank, rank));
}

// Cost of the next rank, or null when the upgrade is maxed.
export function nextRankCost(upg) {
  const rank = getMetaRank(upg.id);
  if (rank >= upg.maxRank) return null;
  return upg.cost(rank);
}

// Buys one rank: deducts gloam, records the rank and persists immediately.
export function buyMeta(id) {
  const upg = byId.get(id);
  if (!upg) return { ok: false, reason: "unknown" };
  const save = loadSave();
  const rank = getMetaRank(id);
  if (rank >= upg.maxRank) return { ok: false, reason: "maxed" };
  const cost = upg.cost(rank);
  if ((save.gloam ?? 0) < cost) return { ok: false, reason: "gloam" };

  writeSave({
    gloam: save.gloam - cost,
    spent: (save.spent ?? 0) + cost,
    meta: { ...save.meta, [id]: rank + 1 },
  });
  return { ok: true, rank: rank + 1, cost };
}

// Bakes every owned bonus into a Player that was just constructed.
export function applyMeta(player) {
  for (const upg of META_UPGRADES) {
    if (upg.classId && player.cls.id !== upg.classId) continue;
    const rank = getMetaRank(upg.id);
    if (rank > 0) upg.apply(player, rank);
  }
  // Max-HP bonuses are starting health: begin the run at full.
  player.stats.hp = player.stats.maxHp;
}
