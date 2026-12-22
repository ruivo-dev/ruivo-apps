// KAGAMI progression system (WS-4, KG-018).
// Continuous progression only: there is no run, no reset and no roguelite
// meta-currency. Death is a checkpoint, and this module is the single place
// that decides what survives it (everything) and what resets (the fight).
import { CHARM_BY_ID, SHARD_TYPES, MAX_CHARM_SLOTS } from '../content/charms.js';
import { TALISMAN_BY_ID } from '../content/talismans.js';
import {
  SINK_BY_ID, BOSS_DROPS, MINI_BOSS_DROPS, SECRET_REWARDS, KEY_ITEMS,
} from '../content/loot.js';
import { CURVE_BY_REGION, REGION_CURVE } from '../content/curve.js';

export const SAVE_KEY = 'kagami-save-v1';
export const SAVE_VERSION = 2;

// The death contract, exported so UI and tests can assert it verbatim.
export const DEATH_POLICY = {
  keeps: ['petals', 'skills', 'skillRanks', 'keystones', 'altar', 'loadout', 'charms', 'shards', 'talismans', 'keys', 'memories', 'upgrades', 'flags', 'checkpoint', 'mapKnowledge'],
  resets: ['active boss fight', 'room enemies'],
  loses: [],
  respawnsAt: 'the arena you fell in',
};

export function createProgress(overrides = {}) {
  return {
    version: SAVE_VERSION,
    petals: 0,
    charms: [],
    equipped: [null, null, null],
    shards: {},
    sockets: {},
    talismans: [],
    talismanLoadout: [null, null, null],
    keys: [],
    memories: [],
    upgrades: {},
    flags: {},
    checkpoint: { room: 'shrine_hub', id: 'hub' },
    deaths: 0,
    bossesDefeated: [],
    miniBossesDefeated: [],
    secretsFound: [],
    // --- KAGAMI 3.0 ---------------------------------------------------------
    // buildMemories is the owned skill list (the memories pipeline).
    buildMemories: [],
    skillRanks: {},              // skill id -> 2 | 3 (a duplicate pick levels it)
    keystones: [],               // boss rewards
    altar: {},                   // altar sink id -> level
    activeLoadout: [null, null, null], // skills on I / O / P
    flow: { fightIndex: 0 },      // where the gauntlet resumes
    clearedArenas: [],           // arena room ids cleared at least once
    duels: [],                   // duel ids beaten
    ending: null,                // 'paper_moon' once THE END has played
    ngPlus: 0,
    ...overrides,
  };
}

// --- Items -----------------------------------------------------------------

function resolveItem(state, item, log) {
  if (item == null) return;
  if (Array.isArray(item)) return item.forEach((i) => resolveItem(state, i, log));
  if (typeof item === 'object') {
    if (item.petals) { state.petals += item.petals; log.push(`petals +${item.petals}`); }
    for (const field of ['charm', 'shard', 'talisman', 'key', 'memory']) {
      if (item[field]) resolveItem(state, `${field}:${item[field]}`, log);
    }
    return;
  }
  const [kind, ...rest] = String(item).split(':');
  const id = rest.join(':');
  switch (kind) {
    case 'petals': {
      const n = Number(id) || 0;
      state.petals += n;
      log.push(`petals +${n}`);
      break;
    }
    case 'charm':
      if (!CHARM_BY_ID[id]) throw new Error(`unknown charm ${id}`);
      if (!state.charms.includes(id)) { state.charms.push(id); log.push(`charm ${id}`); }
      break;
    case 'shard':
      if (!SHARD_TYPES[id]) throw new Error(`unknown shard ${id}`);
      state.shards[id] = (state.shards[id] ?? 0) + 1;
      log.push(`shard ${id}`);
      break;
    case 'talisman':
      if (!TALISMAN_BY_ID[id]) throw new Error(`unknown talisman ${id}`);
      if (!state.talismans.includes(id)) { state.talismans.push(id); log.push(`talisman ${id}`); }
      break;
    case 'key':
      if (!KEY_ITEMS[id]) throw new Error(`unknown key ${id}`);
      if (!state.keys.includes(id)) { state.keys.push(id); log.push(`key ${id}`); }
      break;
    case 'memory':
      if (!state.memories.includes(id)) { state.memories.push(id); log.push(`memory ${id}`); }
      break;
    default:
      // A bare charm or shard id is accepted for convenience.
      if (CHARM_BY_ID[kind]) resolveItem(state, `charm:${kind}`, log);
      else if (SHARD_TYPES[kind]) resolveItem(state, `shard:${kind}`, log);
      else throw new Error(`unknown item ${item}`);
  }
}

export function grant(state, item) {
  const log = [];
  resolveItem(state, item, log);
  return log;
}

// --- Charms ----------------------------------------------------------------

export function charmSlots(state, regionId = 'shrine') {
  const curve = CURVE_BY_REGION[regionId] ?? REGION_CURVE[0];
  return Math.min(MAX_CHARM_SLOTS, curve.charmSlots + (state.upgrades['charm-slot'] ?? 0));
}

export function effectiveCharmTier(state, charmId) {
  const charm = CHARM_BY_ID[charmId];
  if (!charm) return 0;
  const socketed = state.sockets[charmId] ?? [];
  const matching = socketed.filter((s) => s && charm.socketKinds.includes(SHARD_TYPES[s]?.element)).length;
  return Math.min(3, 1 + matching);
}

export function charmEffects(state) {
  const merged = {};
  for (const charmId of state.equipped) {
    if (!charmId || !CHARM_BY_ID[charmId]) continue;
    const tier = effectiveCharmTier(state, charmId);
    const entry = CHARM_BY_ID[charmId].tiers[tier - 1];
    if (!entry) continue;
    for (const [k, v] of Object.entries(entry.effect)) {
      if (typeof v === 'number') merged[k] = (merged[k] ?? 0) + v;
      else if (typeof v === 'boolean') merged[k] = (merged[k] ?? false) || v;
      else merged[k] = v; // structured effects: later/higher-tier value replaces
    }
  }
  return merged;
}

export function equipCharm(state, slot, charmId) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= MAX_CHARM_SLOTS) return { ok: false, reason: 'slot' };
  if (charmId && !state.charms.includes(charmId)) return { ok: false, reason: 'not-owned' };
  if (charmId) {
    const other = state.equipped.indexOf(charmId);
    if (other !== -1) state.equipped[other] = state.equipped[slot];
  }
  state.equipped[slot] = charmId ?? null;
  return { ok: true, equipped: [...state.equipped] };
}

export function socketShard(state, charmId, shardId, index = null) {
  const charm = CHARM_BY_ID[charmId];
  if (!charm || !state.charms.includes(charmId)) return { ok: false, reason: 'charm' };
  if (!(state.shards[shardId] > 0)) return { ok: false, reason: 'no-shard' };
  if (!charm.socketKinds.includes(SHARD_TYPES[shardId]?.element)) return { ok: false, reason: 'socket-kind' };
  const sockets = state.sockets[charmId] ?? Array(charm.sockets).fill(null);
  const slot = index == null ? sockets.findIndex((s) => !s) : index;
  if (slot < 0 || slot >= charm.sockets) return { ok: false, reason: 'no-socket' };
  const old = sockets[slot];
  sockets[slot] = shardId;
  state.sockets[charmId] = sockets;
  state.shards[shardId] -= 1;
  if (state.shards[shardId] <= 0) delete state.shards[shardId];
  if (old) state.shards[old] = (state.shards[old] ?? 0) + 1;
  return { ok: true, replaced: old ?? null, tier: effectiveCharmTier(state, charmId) };
}

export function unsocketShard(state, charmId, index) {
  const sockets = state.sockets[charmId];
  if (!sockets || !sockets[index]) return { ok: false, reason: 'empty' };
  const shard = sockets[index];
  sockets[index] = null;
  state.shards[shard] = (state.shards[shard] ?? 0) + 1;
  return { ok: true, shard };
}

// --- Talismans -------------------------------------------------------------

export function unlockTalisman(state, talismanId) {
  if (!TALISMAN_BY_ID[talismanId]) return { ok: false, reason: 'unknown' };
  if (state.talismans.includes(talismanId)) return { ok: false, reason: 'owned' };
  state.talismans.push(talismanId);
  return { ok: true, talisman: talismanId };
}

export function equipTalisman(state, slot, talismanId) {
  if (slot < 0 || slot > 2) return { ok: false, reason: 'slot' };
  if (talismanId && !state.talismans.includes(talismanId)) return { ok: false, reason: 'locked' };
  state.talismanLoadout[slot] = talismanId ?? null;
  return { ok: true, loadout: [...state.talismanLoadout] };
}

// --- Shrine economy --------------------------------------------------------

export function sinkCost(state, sinkId) {
  const sink = SINK_BY_ID[sinkId];
  if (!sink) return null;
  const level = state.upgrades[sinkId] ?? 0;
  if (level >= sink.maxLevel) return null;
  const discount = charmEffects(state).shopDiscount ?? 0;
  return Math.max(1, Math.round(sink.costs[level] * (1 - discount)));
}

export function spendPetals(state, sinkId) {
  const sink = SINK_BY_ID[sinkId];
  if (!sink) return { ok: false, reason: 'unknown-sink' };
  const level = state.upgrades[sinkId] ?? 0;
  if (level >= sink.maxLevel) return { ok: false, reason: 'maxed' };
  const cost = sinkCost(state, sinkId);
  if (state.petals < cost) return { ok: false, reason: 'petals', cost, have: state.petals };
  state.petals -= cost;
  state.upgrades[sinkId] = level + 1;
  return { ok: true, sinkId, level: level + 1, cost, petals: state.petals };
}

// --- 3.0 Altar --------------------------------------------------------------
//
// Petals buy a small, capped set of permanent upgrades. Every effect is one the
// integration can apply today: HP and Luster are real stats, skill power rides
// the memory effect channel and dash recharge trims the dash cooldown.

export const ALTAR_UPGRADES = [
  {
    id: 'max-hp', name: 'Moon Petal', max: 4, costs: [20, 35, 55, 80],
    desc: '+10 max HP', effect: { field: 'hp', per: 10 },
  },
  {
    id: 'luster-cap', name: 'Deep Mirror', max: 3, costs: [25, 40, 60],
    desc: '+10 max Luster', effect: { field: 'luster', per: 10 },
  },
  {
    id: 'dash-recharge', name: 'Swift Step', max: 3, costs: [30, 45, 65],
    desc: 'Dash recharges 1 frame faster', effect: { field: 'dash', per: 1 },
  },
  {
    id: 'skill-power', name: 'Bright Seal', max: 3, costs: [30, 50, 75],
    desc: '+10% skill and blade power', effect: { field: 'power', per: 0.1 },
  },
];

export const ALTAR_BY_ID = Object.fromEntries(ALTAR_UPGRADES.map((u) => [u.id, u]));

export function altarLevel(state, id) {
  return Math.max(0, Math.floor((state.altar && state.altar[id]) || 0));
}

export function altarCost(state, id) {
  const def = ALTAR_BY_ID[id];
  if (!def) return null;
  const level = altarLevel(state, id);
  if (level >= def.max) return null;
  return def.costs[level];
}

export function buyAltar(state, id) {
  const def = ALTAR_BY_ID[id];
  if (!def) return { ok: false, reason: 'unknown' };
  const level = altarLevel(state, id);
  if (level >= def.max) return { ok: false, reason: 'maxed' };
  const cost = def.costs[level];
  if (state.petals < cost) return { ok: false, reason: 'petals', cost, have: state.petals };
  state.petals -= cost;
  state.altar = { ...(state.altar || {}), [id]: level + 1 };
  return { ok: true, id, level: level + 1, cost, petals: state.petals };
}

// --- Skills (the memories pipeline in 3.0 clothes) --------------------------

export function skillRank(state, id) {
  return Math.max(1, Math.min(3, Math.floor((state.skillRanks && state.skillRanks[id]) || 1)));
}

export function setSkillRank(state, id, rank) {
  state.skillRanks = { ...(state.skillRanks || {}), [id]: Math.max(1, Math.min(3, rank)) };
  return state.skillRanks[id];
}

export function hasKeystone(state, id) {
  return (state.keystones || []).includes(id);
}

export function grantKeystone(state, id) {
  if (!state.keystones) state.keystones = [];
  if (state.keystones.includes(id)) return false;
  state.keystones.push(id);
  return true;
}

// --- Checkpoints and death -------------------------------------------------

export function checkpoint(state, room, checkpointId) {
  state.checkpoint = { room, id: checkpointId };
  return { ...state.checkpoint };
}

// Death never removes anything. It returns the kept snapshot for the UI to
// show, and only the fight state is listed as reset.
export function onDeath(state) {
  state.deaths += 1;
  const kept = {
    petals: state.petals,
    charms: [...state.charms],
    shards: { ...state.shards },
    talismans: [...state.talismans],
    keys: [...state.keys],
    flags: { ...state.flags },
  };
  return {
    state,
    respawn: { ...state.checkpoint },
    kept,
    reset: [...DEATH_POLICY.resets],
    lost: [],
    line: 'The shrine keeps everything. Walk back.',
  };
}

export function setFlag(state, flag, value = true) {
  state.flags[flag] = value;
}

export function hasFlag(state, flag) {
  return Boolean(state.flags[flag]);
}

export function defeatBoss(state, bossId) {
  const log = [];
  if (!state.bossesDefeated.includes(bossId)) state.bossesDefeated.push(bossId);
  state.flags[`${bossId}_defeated`] = true;
  const drops = BOSS_DROPS[bossId];
  if (drops) resolveItem(state, drops, log);
  return { ok: true, drops, log };
}

export function defeatMiniBoss(state, miniBossId) {
  const log = [];
  if (!state.miniBossesDefeated.includes(miniBossId)) state.miniBossesDefeated.push(miniBossId);
  state.flags[`${miniBossId}_defeated`] = true;
  const drops = MINI_BOSS_DROPS[miniBossId];
  if (drops) resolveItem(state, drops, log);
  return { ok: true, drops, log };
}

export function findSecret(state, secretId) {
  const log = [];
  if (!state.secretsFound.includes(secretId)) state.secretsFound.push(secretId);
  const reward = SECRET_REWARDS[secretId];
  if (reward) resolveItem(state, reward, log);
  return { ok: true, reward, log };
}

// --- Derived stats ---------------------------------------------------------

export function deriveStats(state, regionId = 'shrine') {
  const curve = CURVE_BY_REGION[regionId] ?? REGION_CURVE[0];
  const fx = charmEffects(state);
  const up = state.upgrades;
  return {
    region: curve.region,
    maxHp: curve.playerHp + (up['max-hp'] ?? 0) * 10 + (fx.maxHp ?? 0),
    maxLuster: curve.lusterMax + (up['luster-cap'] ?? 0) * 10,
    charmSlots: charmSlots(state, regionId),
    talismanSlots: Math.min(3, curve.talismanSlots + (up['talisman-slot'] ?? 0)),
    talismanCasts: curve.talismanCasts,
    parryWindow: 10 + (fx.parryWindow ?? 0),
    flipCost: Math.max(8, 20 + (fx.flipCost ?? 0)),
    lusterGain: 1 + (fx.lusterGain ?? 0),
    dashIframe: 8 + (fx.dashIframe ?? 0),
    petalGain: 1 + (fx.petalGain ?? 0),
    effects: fx,
  };
}

// --- Save / load -----------------------------------------------------------

export function serialize(state) {
  return JSON.stringify(state);
}

export function deserialize(text) {
  const base = createProgress();
  if (!text) return base;
  let saved;
  try {
    saved = JSON.parse(text);
  } catch {
    return base;
  }
  if (!saved || typeof saved !== 'object') return base;
  // Old records (v1) simply lack the 3.0 fields; they keep every charm,
  // talisman, memory and flag they had and gain the new defaults.
  return {
    ...base,
    ...saved,
    equipped: [...(saved.equipped ?? base.equipped)].slice(0, MAX_CHARM_SLOTS),
    talismanLoadout: [...(saved.talismanLoadout ?? base.talismanLoadout)],
    checkpoint: { ...base.checkpoint, ...(saved.checkpoint ?? {}) },
    buildMemories: [...(saved.buildMemories ?? saved.memories ?? base.buildMemories)],
    skillRanks: { ...(saved.skillRanks ?? {}) },
    keystones: [...(saved.keystones ?? [])],
    altar: { ...(saved.altar ?? {}) },
    activeLoadout: [...(saved.activeLoadout ?? base.activeLoadout)].slice(0, 3),
    flow: { ...base.flow, ...(saved.flow ?? {}) },
    clearedArenas: [...(saved.clearedArenas ?? [])],
    duels: [...(saved.duels ?? [])],
    bossesDefeated: [...(saved.bossesDefeated ?? [])],
    miniBossesDefeated: [...(saved.miniBossesDefeated ?? [])],
    flags: { ...(saved.flags ?? {}) },
    version: SAVE_VERSION,
  };
}

// storage is any { getItem, setItem } pair; pass localStorage from the UI.
// Keeping the adapter outside keeps this module standalone and testable.
export function save(state, storage) {
  if (!storage) return false;
  storage.setItem(SAVE_KEY, serialize(state));
  return true;
}

export function load(storage) {
  if (!storage) return createProgress();
  try {
    return deserialize(storage.getItem(SAVE_KEY));
  } catch {
    return createProgress();
  }
}

export function summary(state) {
  return {
    petals: state.petals,
    charms: state.charms.length,
    equipped: state.equipped.filter(Boolean).length,
    shards: Object.values(state.shards).reduce((a, b) => a + b, 0),
    talismans: state.talismans.length,
    bosses: state.bossesDefeated.length,
    secrets: state.secretsFound.length,
    deaths: state.deaths,
    checkpoint: `${state.checkpoint.room}/${state.checkpoint.id}`,
  };
}
