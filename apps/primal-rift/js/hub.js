// The Threshold: the hub between runs, its permanent Sigils, and the room
// schedule a descent follows. No storage lives here: makeHub() reads the meta
// object from save.js and buySigil() mutates only that object, so the caller
// decides when to persist.

// ------------------------------------------------------------------ sigils
// `cost` is the price of rank 1; rank N costs `cost * N` (see sigilCost).
export const SIGILS = [
  { id: 'vital_ember', name: 'Vital Ember', desc: '+12 max health per rank.', cost: 40, maxRank: 5 },
  { id: 'fleet_sigil', name: 'Fleet Sigil', desc: '+4% move speed per rank.', cost: 35, maxRank: 5 },
  { id: 'war_sigil', name: 'War Sigil', desc: '+6% damage per rank.', cost: 50, maxRank: 5 },
  { id: 'keen_sigil', name: 'Keen Sigil', desc: '+3% crit chance per rank.', cost: 60, maxRank: 3 },
  { id: 'ward_sigil', name: 'Ward Sigil', desc: 'Take 3% less damage per rank.', cost: 60, maxRank: 3 },
  { id: 'rift_sigil', name: 'Rift Sigil', desc: '+1 dash charge per rank.', cost: 80, maxRank: 2 },
  { id: 'blood_sigil', name: 'Blood Sigil', desc: 'Heal 2% of damage dealt per rank.', cost: 55, maxRank: 4 },
  { id: 'quick_sigil', name: 'Quick Sigil', desc: 'Casts 6% faster per rank.', cost: 45, maxRank: 4 },
];

const SIGIL_BY_ID = new Map(SIGILS.map((s) => [s.id, s]));
const SIGIL_ENTRY = /^sigil:([a-z_]+):(\d+)$/;

/** Price of the next rank, given how many ranks are already owned. */
export function sigilCost(sigil, rank) {
  return sigil.cost * (rank + 1);
}

export function sigilById(id) {
  return SIGIL_BY_ID.get(id) || null;
}

// makeHub(meta) -> { meta, ranks, others }
// `ranks` maps sigil id -> owned rank. Ranks are stored inside meta.unlocked as
// "sigil:<id>:<rank>" so save.js keeps its {embers,bestDepth,runs,unlocked}
// shape; any other unlocked entries are preserved untouched in `others`.
export function makeHub(meta) {
  const m = meta || { embers: 0, bestDepth: 1, runs: 0, unlocked: [] };
  if (!Array.isArray(m.unlocked)) m.unlocked = [];
  const ranks = {};
  const others = [];
  for (const entry of m.unlocked) {
    const match = typeof entry === 'string' ? SIGIL_ENTRY.exec(entry) : null;
    if (match) ranks[match[1]] = Math.max(ranks[match[1]] || 0, Number(match[2]));
    else others.push(entry);
  }
  return { meta: m, ranks, others };
}

function writeRanks(hub) {
  const entries = [];
  for (const sigil of SIGILS) {
    const rank = hub.ranks[sigil.id] || 0;
    if (rank > 0) entries.push(`sigil:${sigil.id}:${rank}`);
  }
  hub.meta.unlocked = [...hub.others, ...entries];
}

/** Buy one rank. Returns { ok, reason, cost?, rank? }. */
export function buySigil(hub, id) {
  const sigil = SIGIL_BY_ID.get(id);
  if (!sigil) return { ok: false, reason: 'unknown-sigil' };
  const rank = hub.ranks[id] || 0;
  if (rank >= sigil.maxRank) return { ok: false, reason: 'max-rank' };
  const cost = sigilCost(sigil, rank);
  if ((hub.meta.embers || 0) < cost) return { ok: false, reason: 'insufficient-embers' };
  hub.meta.embers -= cost;
  hub.ranks[id] = rank + 1;
  writeRanks(hub);
  return { ok: true, reason: 'bought', cost, rank: rank + 1 };
}

/** Apply every owned Sigil rank to a fresh player. Call after new Player(). */
export function applyPermanent(player, hub) {
  const rank = (id) => hub.ranks[id] || 0;

  const hp = 12 * rank('vital_ember');
  if (hp) {
    player.maxHp += hp;
    player.hp = Math.min(player.maxHp, player.hp + hp);
  }
  player.stats.speedMul *= 1 + 0.04 * rank('fleet_sigil');
  player.stats.dmgMul *= 1 + 0.06 * rank('war_sigil');
  player.stats.crit += 0.03 * rank('keen_sigil');

  const ward = rank('ward_sigil');
  if (ward) player.stats.armor = 1 - (1 - (player.stats.armor || 0)) * Math.pow(0.97, ward);

  const rift = rank('rift_sigil');
  if (rift) {
    player.stats.maxDash += rift;
    player.dash.max += rift;
    player.dash.charges += rift;
  }
  player.stats.lifesteal += 0.02 * rank('blood_sigil');
  player.stats.castCdMul *= Math.pow(0.94, rank('quick_sigil'));
  return player;
}

// ------------------------------------------------------------------ rooms
// The descent schedule. Boss gates every 6th depth, elites every 3rd, with
// rest and shop chambers sprinkled between; everything else is a fight.
export const ROOM_TYPES = {
  fight: { id: 'fight', name: 'Chamber', desc: 'Waves of foes. Clear them for a boon.' },
  elite: { id: 'elite', name: 'Elite Chamber', desc: 'A stronger wave. Richer Embers, a rarer boon.' },
  rest: { id: 'rest', name: 'Sanctum', desc: 'Heal and steady yourself. No fight.' },
  shop: { id: 'shop', name: 'Merchant Rift', desc: 'Spend Embers on boons or Sigil scraps.' },
  boss: { id: 'boss', name: 'Warden Gate', desc: 'The Rift Warden guards the way down.' },
};

export const ROOM_TYPE_ORDER = ['fight', 'elite', 'rest', 'shop', 'boss'];

/**
 * Pick the room type for a depth. Deterministic except for the late-depth
 * sprinkle, which uses the passed rng when one is available.
 */
export function rollRoomType(depth, rng) {
  const d = Math.max(1, Math.floor(depth) || 1);
  if (d === 1) return 'fight';
  if (d % 6 === 0) return 'boss';
  if (d % 3 === 0) return 'elite';
  if (d % 5 === 0) return 'shop';
  if (d % 4 === 0) return 'rest';

  // Past the opening stretch, occasionally break the pattern.
  if (d >= 7 && rng && typeof rng.chance === 'function' && rng.chance(0.12)) {
    return rng.chance(0.5) ? 'rest' : 'shop';
  }
  return 'fight';
}
