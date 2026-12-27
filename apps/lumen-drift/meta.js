/**
 * meta.js - profile-level progression and unlocks (LD-035).
 *
 * A small, cosmetic meta layer on top of the Bloom Run loop:
 *
 *   - "Lumen" (\u273a) is earned by playing: delivered lights, bloomed
 *     chapters, landmark/structure discoveries, distance milestones and
 *     first visits to a region.
 *   - Lumen buys ship skins and engine-trail colours in a hangar panel
 *     (top-bar \u273a button, or the I key). Region postcards are collected by
 *     simply flying into each region.
 *   - Everything is cosmetic. Flight, carry, storm and shrine rules never
 *     read this module, so a fresh profile can play the whole game and every
 *     unlock only changes how the scout looks.
 *
 * Persistence is one versioned JSON blob in localStorage
 * (`lumen-drift:meta:v1`). Reads/writes are best effort (private mode stays
 * session-only). The schema is forward compatible with the LD-008 backend:
 * unknown keys are preserved on save, all fields are additive, and
 * exportSave()/importSave() are the cloud-save seam.
 *
 * The state core is pure and exported for scripts/test-meta.mjs; only
 * createMetaProgression() touches the DOM.
 */
import { REGION_IDS, REGION_NAMES, REGION_HEX } from "./world.js";

export const META_KEY = "lumen-drift:meta:v1";
export const META_VERSION = 1;

// LD-039: the recovery secret travels in the save blob (`cloudRecovery`), so
// a client that still has its local save can recover a lost auth token.
const SECRET_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
const SECRET_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

function validSecret(value) {
  return typeof value === "string" && SECRET_PATTERN.test(value);
}

export function makeCloudRecovery() {
  let bytes = null;
  try {
    if (typeof crypto !== "undefined" && crypto && typeof crypto.getRandomValues === "function") {
      bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
    }
  } catch (err) {
    bytes = null;
  }
  let out = "";
  for (let i = 0; i < 32; i++) {
    const n = bytes ? bytes[i] : Math.floor(Math.random() * 256);
    out += SECRET_ALPHABET[n % SECRET_ALPHABET.length];
  }
  return out;
}

function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  const keys = Object.keys(value).sort();
  return "{" + keys.map((key) => JSON.stringify(key) + ":" + stableStringify(value[key])).join(",") + "}";
}

export function sameSaveBlob(a, b) {
  return stableStringify(a) === stableStringify(b);
}

export const LUMEN = Object.freeze({ id: "lumen", name: "Lumen", glyph: "\u273a" });

// Award table. Delivery lumen is per delivered light (combo multiplier
// included, because `lights` already carries it); everything else is flat.
export const AWARDS = Object.freeze({
  chapter: 5,
  landmark: 1,
  structure: 2,
  region: 3,
  distanceStep: 500,
  distance: 1,
  fragment: 2,
});

// ---------------------------------------------------------------------------
// Catalog. Every item is cosmetic: skins repaint the scout, trails tint the
// engine ribbon, postcards are collection entries. No item carries gameplay
// numbers, by design.
// ---------------------------------------------------------------------------

const SKIN_DEFS = [
  {
    id: "kite-classic", kind: "skin", name: "Kite Classic", cost: 0,
    desc: "The original gouache scout.",
    colors: { ink: 0x4a332b, hull: 0xefdcbb, hullDark: 0x7d9c88, wing: 0xecc08d, glass: 0xb8ecdf },
  },
  {
    id: "ember-moth", kind: "skin", name: "Ember Moth", cost: 12,
    desc: "Warm clay hull with apricot wings.",
    colors: { ink: 0x3a241f, hull: 0xf3d9b8, hullDark: 0xc0705a, wing: 0xe8a06a, glass: 0xffd9a8 },
  },
  {
    id: "tide-glass", kind: "skin", name: "Tide Glass", cost: 20,
    desc: "Sea-glass hull, deep teal trim.",
    colors: { ink: 0x233c3e, hull: 0xdceee6, hullDark: 0x4f8f8b, wing: 0x8fd0c8, glass: 0xa8f0e8 },
  },
  {
    id: "sun-heron", kind: "skin", name: "Sun Heron", cost: 32,
    desc: "Cream hull with a golden wing.",
    colors: { ink: 0x4a332b, hull: 0xfff0d0, hullDark: 0xc9a05a, wing: 0xf0c070, glass: 0xffc8b0 },
  },
  {
    id: "night-orchid", kind: "skin", name: "Night Orchid", cost: 48,
    desc: "Violet hull for dusk runs.",
    colors: { ink: 0x1f1a2e, hull: 0x8a7ab8, hullDark: 0x4f3f74, wing: 0xb59ae0, glass: 0xe8c8f0 },
  },
  {
    id: "prism-drift", kind: "skin", name: "Prism Drift", cost: 70,
    desc: "Pale shell that catches every season.",
    colors: { ink: 0x2a2a3a, hull: 0xf0f4ff, hullDark: 0x9fb8d8, wing: 0xa8f0d8, glass: 0xd8b8ff },
  },
];

const TRAIL_DEFS = [
  {
    id: "season-ribbon", kind: "trail", name: "Season Ribbon", cost: 0,
    desc: "Follows the valley's season palette.", hex: null,
  },
  {
    id: "apricot-ember", kind: "trail", name: "Apricot Ember", cost: 8,
    desc: "A warm apricot wake.", hex: 0xf0a878,
  },
  {
    id: "seafoam", kind: "trail", name: "Seafoam", cost: 14,
    desc: "Cool mint foam.", hex: 0x8fe8cf,
  },
  {
    id: "violet-hush", kind: "trail", name: "Violet Hush", cost: 22,
    desc: "A quiet lilac ribbon.", hex: 0xc8a8f0,
  },
  {
    id: "golden-hour", kind: "trail", name: "Golden Hour", cost: 34,
    desc: "Late sun on the river.", hex: 0xffd98a,
  },
  {
    id: "aurora", kind: "trail", name: "Aurora", cost: 50,
    desc: "Cold northern shimmer.", hex: 0xa8e8ff,
  },
];

// Gameplay upgrades (LD-068). Unlike cosmetics these carry numbers, so each
// level is a small, capped multiplier applied to the flight model.
const UPGRADE_DEFS = [
  {
    id: "engine", kind: "upgrade", name: "Tuned Engine", cost: 10, max: 3,
    costs: [10, 18, 28],
    desc: "More thrust and a higher top speed.",
    effect: { speed: 0.05, thrust: 0.07 },
  },
  {
    id: "rudder", kind: "upgrade", name: "Rudder Weave", cost: 8, max: 3,
    costs: [8, 15, 24],
    desc: "Quicker yaw and pitch response.",
    effect: { turn: 0.09 },
  },
  {
    id: "lift", kind: "upgrade", name: "Lift Vanes", cost: 12, max: 3,
    costs: [12, 20, 30],
    desc: "Stronger climb and dive thrust.",
    effect: { lift: 0.08 },
  },
];

const POSTCARD_DEFS = REGION_IDS.map((id, i) => ({
  id, kind: "postcard", name: REGION_NAMES[id], cost: 0,
  desc: "Postcard from " + REGION_NAMES[id] + ".",
  region: id, hex: REGION_HEX[i],
}));

export const SKINS = Object.freeze(SKIN_DEFS.map((item) => Object.freeze({ ...item, colors: Object.freeze(item.colors) })));
export const TRAILS = Object.freeze(TRAIL_DEFS.map((item) => Object.freeze(item)));
export const POSTCARDS = Object.freeze(POSTCARD_DEFS.map((item) => Object.freeze(item)));
export const UPGRADES = Object.freeze(UPGRADE_DEFS.map((item) => Object.freeze({ ...item, costs: Object.freeze(item.costs), effect: Object.freeze(item.effect) })));
export const ITEMS = Object.freeze([...SKINS, ...TRAILS, ...POSTCARDS, ...UPGRADES]);

export function itemKey(item) {
  return item.kind + ":" + item.id;
}

export const ITEM_BY_KEY = new Map(ITEMS.map((item) => [itemKey(item), item]));

export function itemByKey(key) {
  return ITEM_BY_KEY.get(key) || null;
}

// The base look is always owned and equipped on a fresh profile, so the
// hangar can never take the game away from a new player.
export const DEFAULT_EQUIPPED = Object.freeze({ skin: "kite-classic", trail: "season-ribbon" });

// ---------------------------------------------------------------------------
// Persistence helpers.
// ---------------------------------------------------------------------------

function toInt(value, min) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? Math.max(min, n) : min;
}

function toNumber(value, min) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, n) : min;
}

function freshData() {
  return {
    v: META_VERSION,
    profileId: null, // reserved for the LD-008 cloud profile
    cloudRecovery: makeCloudRecovery(), // LD-039 recovery secret (in the save blob)
    lumen: 0,
    earned: 0,
    spent: 0,
    owned: { "skin:kite-classic": true, "trail:season-ribbon": true },
    equipped: { ...DEFAULT_EQUIPPED },
    regions: {},
    odometer: 0,
    distancePaid: 0,
    counters: { deliveries: 0, lights: 0, chapters: 0, landmarks: 0, structures: 0 },
    upgrades: {},
    fragments: {},
    updatedAt: 0,
  };
}

// Liberal reader: accepts anything the backend or an older/newer build might
// have written, keeps what it understands and preserves unknown top-level
// keys so a save round-trips through this client without losing data.
function sanitize(raw) {
  const data = freshData();
  const extras = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { data, extras };
  for (const key of Object.keys(raw)) {
    if (!(key in data)) extras[key] = raw[key];
  }
  data.profileId = typeof raw.profileId === "string" ? raw.profileId : null;
  data.cloudRecovery = validSecret(raw.cloudRecovery) ? raw.cloudRecovery : "";
  data.lumen = toInt(raw.lumen, 0);
  data.earned = Math.max(toInt(raw.earned, 0), data.lumen);
  data.spent = toInt(raw.spent, 0);

  const owned = raw.owned;
  if (Array.isArray(owned)) {
    for (const key of owned) {
      if (typeof key === "string" && itemByKey(key)) data.owned[key] = true;
    }
  } else if (owned && typeof owned === "object") {
    for (const key of Object.keys(owned)) {
      if (owned[key] && itemByKey(key)) data.owned[key] = true;
    }
  }
  // Guaranteed base loadout, whatever the save says.
  data.owned["skin:kite-classic"] = true;
  data.owned["trail:season-ribbon"] = true;

  const equipped = raw.equipped && typeof raw.equipped === "object" ? raw.equipped : {};
  for (const kind of Object.keys(DEFAULT_EQUIPPED)) {
    const id = equipped[kind];
    const item = typeof id === "string" ? itemByKey(kind + ":" + id) : null;
    data.equipped[kind] = item && data.owned[itemKey(item)] ? item.id : DEFAULT_EQUIPPED[kind];
  }

  if (raw.regions && typeof raw.regions === "object") {
    for (const id of Object.keys(raw.regions)) {
      if (raw.regions[id]) data.regions[id] = true;
    }
  }

  const upgrades = raw.upgrades && typeof raw.upgrades === "object" && !Array.isArray(raw.upgrades)
    ? raw.upgrades
    : {};
  for (const item of UPGRADES) {
    data.upgrades[item.id] = Math.min(item.max, toInt(upgrades[item.id], 0));
  }

  if (raw.fragments && typeof raw.fragments === "object" && !Array.isArray(raw.fragments)) {
    for (const id of Object.keys(raw.fragments)) {
      if (raw.fragments[id] && /^[A-Za-z0-9:_-]{1,80}$/.test(id)) data.fragments[id] = true;
    }
  }

  data.odometer = toNumber(raw.odometer, 0);
  data.distancePaid = Math.min(data.odometer, toNumber(raw.distancePaid, 0));
  if (raw.counters && typeof raw.counters === "object") {
    for (const key of Object.keys(data.counters)) {
      data.counters[key] = toInt(raw.counters[key], 0);
    }
  }
  data.updatedAt = toInt(raw.updatedAt, 0);
  return { data, extras };
}

// LD-039 conflict merge: boot-time pull no longer discards one side.
//   - owned items and visited regions are unioned (no earned item is lost);
//   - wallet fields take the max of both sides (no inflation/double-count);
//   - odometer, distancePaid and counters take the componentwise max;
//   - equipped comes from the newer side (all its items are in the union);
//   - unknown top-level fields favour the newer side, filling gaps from the
//     older; cloudRecovery prefers the server copy so server recovery works.
export function mergeSaves(localRaw, remoteRaw) {
  const local = sanitize(localRaw);
  const remote = sanitize(remoteRaw);
  const l = local.data;
  const r = remote.data;
  const newer = (r.updatedAt || 0) > (l.updatedAt || 0) ? remote : local;
  const older = newer === remote ? local : remote;

  const owned = { ...l.owned };
  for (const key of Object.keys(r.owned)) if (r.owned[key]) owned[key] = true;
  owned["skin:kite-classic"] = true;
  owned["trail:season-ribbon"] = true;

  const regions = { ...l.regions };
  for (const id of Object.keys(r.regions)) if (r.regions[id]) regions[id] = true;

  const counters = {};
  for (const key of Object.keys(l.counters)) {
    counters[key] = Math.max(l.counters[key], r.counters[key] || 0);
  }

  const upgrades = { ...l.upgrades };
  for (const id of Object.keys(r.upgrades)) {
    upgrades[id] = Math.max(upgrades[id] || 0, r.upgrades[id] || 0);
  }

  const fragments = { ...l.fragments };
  for (const id of Object.keys(r.fragments)) if (r.fragments[id]) fragments[id] = true;

  const odometer = Math.max(l.odometer, r.odometer);
  const distancePaid = Math.min(odometer, Math.max(l.distancePaid, r.distancePaid));
  const lumen = Math.max(l.lumen, r.lumen);
  const earned = Math.max(l.earned, r.earned, lumen);
  const spent = Math.max(l.spent, r.spent);

  let cloudRecovery = "";
  if (validSecret(r.cloudRecovery)) cloudRecovery = r.cloudRecovery;
  else if (validSecret(l.cloudRecovery)) cloudRecovery = l.cloudRecovery;

  const profileId = l.profileId || r.profileId || null;
  const extras = { ...older.extras, ...newer.extras };
  return {
    v: META_VERSION,
    profileId,
    cloudRecovery,
    lumen,
    earned,
    spent,
    owned,
    equipped: { ...newer.data.equipped },
    regions,
    odometer,
    distancePaid,
    counters,
    upgrades,
    fragments,
    updatedAt: Math.max(l.updatedAt, r.updatedAt),
    ...extras,
  };
}

// ---------------------------------------------------------------------------
// Pure state core - exercised by scripts/test-meta.mjs.
// ---------------------------------------------------------------------------

export function createMetaState(options = {}) {
  const storage = options.storage || null;
  const now = typeof options.now === "function" ? options.now : () => Date.now();
  let data = freshData();
  let extras = {};

  function load() {
    let raw = null;
    try {
      raw = storage ? storage.getItem(META_KEY) : null;
    } catch (err) {
      raw = null; // private mode / blocked storage
    }
    if (!raw) return false;
    try {
      const clean = sanitize(JSON.parse(raw));
      if (!clean.data.cloudRecovery) {
        clean.data.cloudRecovery = makeCloudRecovery();
        try {
          // Persist the recovery secret without touching updatedAt so an
          // upgraded legacy save can recover a lost token on the next boot.
          if (storage) storage.setItem(META_KEY, JSON.stringify({ ...clean.data, ...clean.extras }));
        } catch (err) {
          // Private mode: session-only.
        }
      }
      data = clean.data;
      extras = clean.extras;
      return true;
    } catch (err) {
      return false; // corrupt blob: keep a fresh profile
    }
  }

  function exportSave() {
    return { ...data, ...extras };
  }

  function save() {
    data.updatedAt = Math.max(toInt(now(), 0), data.updatedAt);
    try {
      if (storage) storage.setItem(META_KEY, JSON.stringify({ ...data, ...extras }));
    } catch (err) {
      // Private mode / blocked storage: the profile stays session-only.
    }
  }

  function snapshot() {
    return {
      v: data.v,
      profileId: data.profileId,
      lumen: data.lumen,
      earned: data.earned,
      spent: data.spent,
      owned: Object.keys(data.owned).filter((key) => data.owned[key]),
      equipped: { ...data.equipped },
      regions: Object.keys(data.regions).filter((id) => data.regions[id]),
      odometer: data.odometer,
      distancePaid: data.distancePaid,
      counters: { ...data.counters },
      upgrades: { ...data.upgrades },
      fragments: Object.keys(data.fragments).filter((id) => data.fragments[id]),
      updatedAt: data.updatedAt,
    };
  }

  // Field notes (LD-068 hero content): one line per place, paid once and
  // carried in the save so a second device keeps the collection.
  function hasFragment(id) {
    return typeof id === "string" && !!data.fragments[id];
  }

  function collectFragment(id) {
    if (typeof id !== "string" || !/^[A-Za-z0-9:_-]{1,80}$/.test(id) || data.fragments[id]) return null;
    data.fragments[id] = true;
    data.lumen += AWARDS.fragment;
    data.earned += AWARDS.fragment;
    save();
    return { id, lumen: AWARDS.fragment, count: Object.keys(data.fragments).length };
  }

  function upgradeLevel(id) {
    const item = UPGRADES.find((u) => u.id === id);
    if (!item) return 0;
    return Math.min(item.max, toInt(data.upgrades[id], 0));
  }

  // Aggregated multipliers for the flight model (1 = stock).
  function upgradeStats() {
    const out = { speed: 1, thrust: 1, turn: 1, lift: 1 };
    for (const item of UPGRADES) {
      const level = upgradeLevel(item.id);
      if (!level) continue;
      for (const key of Object.keys(item.effect)) out[key] += item.effect[key] * level;
    }
    return out;
  }

  function isOwned(key) {
    const item = itemByKey(key);
    if (!item) return false;
    if (item.kind === "postcard") return !!data.regions[item.region];
    if (item.kind === "upgrade") return upgradeLevel(item.id) >= item.max;
    return !!data.owned[itemKey(item)];
  }

  function isEquipped(key) {
    const item = itemByKey(key);
    return !!item && data.equipped[item.kind] === item.id;
  }

  function equippedItem(kind) {
    const id = data.equipped[kind];
    const item = id ? itemByKey(kind + ":" + id) : null;
    if (item && isOwned(itemKey(item))) return item;
    const fallback = DEFAULT_EQUIPPED[kind];
    return fallback ? itemByKey(kind + ":" + fallback) : null;
  }

  function canAfford(key) {
    const item = itemByKey(key);
    if (!item || item.kind === "postcard" || isOwned(key)) return false;
    if (item.kind === "upgrade") return data.lumen >= item.costs[upgradeLevel(item.id)];
    return data.lumen >= item.cost;
  }

  // Maps a gameplay event (gameplay.js drainEvents()) to a lumen award.
  function awardEvent(event) {
    if (!event || typeof event !== "object") return null;
    let amount = 0;
    let source = null;
    if (event.kind === "delivery") {
      amount = toInt(event.lights, 0);
      source = "delivery";
      data.counters.deliveries += 1;
      data.counters.lights += amount;
    } else if (event.kind === "payout") {
      amount = AWARDS.chapter;
      source = "chapter";
      data.counters.chapters += 1;
    } else if (event.kind === "landmark") {
      amount = AWARDS.landmark;
      source = "landmark";
      data.counters.landmarks += 1;
    } else if (event.kind === "structure") {
      amount = AWARDS.structure;
      source = "structure";
      data.counters.structures += 1;
    } else {
      return null;
    }
    if (amount > 0) {
      data.lumen += amount;
      data.earned += amount;
    }
    save();
    return { amount, source };
  }

  // Distance is paid in whole `distanceStep` chunks from a persisted
  // odometer, so a reload never re-pays the same stretch.
  function addDistance(distance) {
    const d = Number(distance);
    if (!Number.isFinite(d) || d <= 0) return 0;
    data.odometer += d;
    let paid = 0;
    while (data.odometer - data.distancePaid >= AWARDS.distanceStep) {
      data.distancePaid += AWARDS.distanceStep;
      data.lumen += AWARDS.distance;
      data.earned += AWARDS.distance;
      paid += AWARDS.distance;
    }
    if (paid > 0) save();
    return paid;
  }

  // First visit to a region collects its postcard and pays a small bonus.
  function visitRegion(id) {
    if (typeof id !== "string" || !id || data.regions[id]) return false;
    data.regions[id] = true;
    data.lumen += AWARDS.region;
    data.earned += AWARDS.region;
    save();
    return true;
  }

  // Buys an item when affordable; a successful buy also equips it (the
  // player just chose it, so show it immediately). Returns the item or null.
  function unlock(key) {
    const item = itemByKey(key);
    if (!item || item.kind === "postcard" || isOwned(key)) return null;
    if (item.kind === "upgrade") {
      const level = upgradeLevel(item.id);
      const cost = item.costs[level];
      if (data.lumen < cost) return null;
      data.lumen -= cost;
      data.spent += cost;
      data.upgrades[item.id] = level + 1;
      save();
      return { ...item, level: level + 1, paid: cost };
    }
    if (data.lumen < item.cost) return null;
    data.lumen -= item.cost;
    data.spent += item.cost;
    data.owned[itemKey(item)] = true;
    data.equipped[item.kind] = item.id;
    save();
    return item;
  }

  function equip(key) {
    const item = itemByKey(key);
    if (!item || (item.kind !== "skin" && item.kind !== "trail")) return null;
    if (!isOwned(key)) return null;
    data.equipped[item.kind] = item.id;
    save();
    return item;
  }

  // Cloud-save seam for LD-008: replace the local profile with a server blob.
  // Field-level merge lives in mergeSaves() (LD-039) and is called by online.
  function importSave(raw) {
    const clean = sanitize(raw);
    if (!clean.data.cloudRecovery) {
      clean.data.cloudRecovery = validSecret(data.cloudRecovery) ? data.cloudRecovery : makeCloudRecovery();
    }
    data = clean.data;
    extras = clean.extras;
    save();
    return snapshot();
  }

  // Merge a remote blob into the local profile in place (LD-039). Returns
  // whether anything changed locally plus a snapshot.
  function mergeSave(raw) {
    const localRaw = { ...data, ...extras };
    const merged = mergeSaves(localRaw, raw);
    const changed = !sameSaveBlob(localRaw, merged);
    if (changed) {
      const clean = sanitize(merged);
      if (!clean.data.cloudRecovery) {
        clean.data.cloudRecovery = validSecret(data.cloudRecovery) ? data.cloudRecovery : makeCloudRecovery();
      }
      data = clean.data;
      extras = clean.extras;
      save();
    }
    return { changed, snapshot: snapshot() };
  }

  function reset() {
    data = freshData();
    extras = {};
    try {
      if (storage && storage.removeItem) storage.removeItem(META_KEY);
    } catch (err) {
      // Blocked storage: nothing to clear.
    }
    return snapshot();
  }

  load();

  return {
    key: META_KEY,
    snapshot,
    exportSave,
    importSave,
    mergeSave,
    save,
    reset,
    awardEvent,
    addDistance,
    visitRegion,
    unlock,
    equip,
    canAfford,
    isOwned,
    isEquipped,
    equippedItem,
    upgradeLevel,
    upgradeStats,
    hasFragment,
    collectFragment,
  };
}

// ---------------------------------------------------------------------------
// DOM layer: hangar button, locker panel and in-play toasts.
// ---------------------------------------------------------------------------

const TABS = Object.freeze([
  { id: "skin", label: "Ship skins" },
  { id: "trail", label: "Trails" },
  { id: "postcard", label: "Postcards" },
  { id: "upgrade", label: "Upgrades" },
]);

const TOAST_SECONDS = 4;

function hexCss(value) {
  const n = Math.max(0, Math.floor(Number(value) || 0));
  return "#" + n.toString(16).padStart(6, "0");
}

function makeEl(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function appendAll(parent, ...nodes) {
  for (const node of nodes) parent.appendChild(node);
  return parent;
}

function clearChildren(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function isTypingTarget(el) {
  if (!el) return false;
  const tag = (el.tagName || "").toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || !!el.isContentEditable;
}

export function createMetaProgression(deps = {}) {
  const doc = deps.document || (typeof document !== "undefined" ? document : null);
  const win = doc && doc.defaultView ? doc.defaultView : (typeof window !== "undefined" ? window : null);
  let storage = deps.storage;
  if (storage === undefined) {
    try {
      storage = win ? win.localStorage : null;
    } catch (err) {
      storage = null;
    }
  }
  const onLoadout = typeof deps.onLoadout === "function" ? deps.onLoadout : () => {};
  const onOpen = typeof deps.onOpen === "function" ? deps.onOpen : () => {};

  const state = createMetaState({ storage, now: deps.now });

  // Headless / no-DOM fallback: the state core still works so app.js can call
  // the same API in every environment.
  if (!doc || !doc.body) {
    return {
      state,
      isOpen: false,
      open: () => false,
      close: () => false,
      toggle: () => false,
      update: () => {},
      beginRun: () => {},
      showToast: () => {},
      awardEvent: (event) => state.awardEvent(event),
      addDistance: (d) => state.addDistance(d),
      visitRegion: (id) => state.visitRegion(id),
      collectFragment: (id) => state.collectFragment(id),
      equipped: (kind) => state.equippedItem(kind),
      render: () => {},
      stats: () => ({ ...state.snapshot(), open: false }),
    };
  }

  // ---------- Top-bar button (shows the live lumen balance) ----------
  const toggleBtn = makeEl(doc, "button", "icon-btn hangar-toggle");
  toggleBtn.id = "hangar-btn";
  toggleBtn.type = "button";
  toggleBtn.setAttribute("aria-controls", "hangar");
  toggleBtn.setAttribute("aria-expanded", "false");
  toggleBtn.setAttribute("aria-label", "Hangar (I)");
  const toggleGlyph = makeEl(doc, "span", "hangar-glyph", LUMEN.glyph);
  toggleGlyph.setAttribute("aria-hidden", "true");
  const toggleCount = makeEl(doc, "span", "hangar-count", "0");
  appendAll(toggleBtn, toggleGlyph, toggleCount);
  const topActions = doc.querySelector ? doc.querySelector(".top-actions") : null;
  if (topActions) {
    const backLink = topActions.querySelector ? topActions.querySelector(".back") : null;
    if (backLink) topActions.insertBefore(toggleBtn, backLink);
    else topActions.appendChild(toggleBtn);
  } else {
    doc.body.appendChild(toggleBtn);
  }

  // ---------- Hangar overlay ----------
  const panel = makeEl(doc, "section", "hangar");
  panel.id = "hangar";
  panel.setAttribute("aria-hidden", "true");

  const card = makeEl(doc, "div", "hangar-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "hangar-title");

  const head = makeEl(doc, "div", "hangar-head");
  const title = makeEl(doc, "h2", "hangar-title", "Hangar");
  title.id = "hangar-title";
  const balance = makeEl(doc, "span", "hangar-balance");
  const balanceGlyph = makeEl(doc, "span", "hangar-glyph", LUMEN.glyph);
  balanceGlyph.setAttribute("aria-hidden", "true");
  const balanceCount = makeEl(doc, "span", "hangar-balance-count", "0");
  const balanceLabel = makeEl(doc, "span", "hangar-balance-label", "lumen");
  appendAll(balance, balanceGlyph, balanceCount, balanceLabel);
  const closeBtn = makeEl(doc, "button", "icon-btn hangar-close", "\u2715");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close hangar");
  appendAll(head, title, balance, closeBtn);

  const blurb = makeEl(
    doc, "p", "hangar-blurb",
    "Lumen comes from delivering lights, blooming chapters and discovering the valley. " +
    "Every unlock is cosmetic: the scout flies the same without it."
  );

  const statsEl = makeEl(doc, "p", "hangar-stats");

  const tabsEl = makeEl(doc, "div", "hangar-tabs");
  tabsEl.setAttribute("role", "group");
  tabsEl.setAttribute("aria-label", "Hangar sections");

  const grid = makeEl(doc, "div", "hangar-grid");

  // LD-057: save backup/delete controls are wired by app.js once online is
  // attached; the hangar only provides the slots and styling.
  const cloudEl = makeEl(doc, "div", "hangar-cloud");
  cloudEl.id = "hangar-cloud";
  const cloudLabel = makeEl(doc, "span", "hangar-cloud-label", "Save data");
  const cloudActions = makeEl(doc, "div", "hangar-cloud-actions");
  cloudActions.id = "hangar-cloud-actions";
  const cloudStatus = makeEl(doc, "p", "hangar-cloud-status", "Local save \u00b7 cloud sync available when online.");
  cloudStatus.id = "hangar-cloud-status";
  cloudStatus.setAttribute("role", "status");
  appendAll(cloudEl, cloudLabel, cloudActions, cloudStatus);

  // LD-058: optional account sign-in and cross-device restore. app.js fills
  // the body; signed-out players keep exactly the local/cloud-token flow.
  const accountEl = makeEl(doc, "div", "hangar-cloud hangar-account");
  accountEl.id = "hangar-account";
  const accountLabel = makeEl(doc, "span", "hangar-cloud-label", "Account");
  const accountBody = makeEl(doc, "div", "hangar-account-body");
  accountBody.id = "hangar-account-body";
  const accountStatus = makeEl(doc, "p", "hangar-cloud-status", "Optional \u00b7 play stays local without an account.");
  accountStatus.id = "hangar-account-status";
  accountStatus.setAttribute("role", "status");
  appendAll(accountEl, accountLabel, accountBody, accountStatus);

  const foot = makeEl(doc, "p", "hangar-foot", "Saved on this device and synced to your cloud profile when online.");

  appendAll(card, head, blurb, statsEl, tabsEl, grid, cloudEl, accountEl, foot);
  panel.appendChild(card);
  doc.body.appendChild(panel);

  // ---------- In-play toast ----------
  const toast = makeEl(doc, "div", "meta-toast");
  toast.id = "meta-toast";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  const toastName = makeEl(doc, "span", "meta-toast-name");
  const toastNote = makeEl(doc, "span", "meta-toast-note");
  appendAll(toast, toastName, toastNote);
  doc.body.appendChild(toast);

  let open = false;
  let activeTab = "skin";
  let toastTimer = 0;
  const toastedAffordable = new Set();
  const tabButtons = {};

  function showToast(name, note) {
    toastName.textContent = name;
    toastNote.textContent = note ? " \u00b7 " + note : "";
    toast.classList.remove("is-show");
    toast.classList.add("is-show");
    toastTimer = TOAST_SECONDS;
  }

  function checkAffordable() {
    if (open) return;
    for (const item of ITEMS) {
      if (item.kind === "postcard" || item.cost <= 0) continue;
      const key = itemKey(item);
      if (toastedAffordable.has(key) || state.isOwned(key) || !state.canAfford(key)) continue;
      toastedAffordable.add(key);
      showToast("Hangar", item.name + " can be unlocked");
      return;
    }
  }

  function swatchStyle(item) {
    if (item.kind === "upgrade") return "linear-gradient(100deg, #9fe6cf, #ffe8bb 60%, #f0b7a2)";
    if (item.kind === "skin") {
      const c = item.colors;
      return "linear-gradient(100deg, " + hexCss(c.hull) + " 0%, " + hexCss(c.wing) + " 58%, " + hexCss(c.hullDark) + " 100%)";
    }
    if (item.kind === "trail") {
      if (item.hex == null) return "linear-gradient(100deg, #a6ecd4, #ffe8bb 55%, #f0b7a2)";
      return "linear-gradient(100deg, " + hexCss(item.hex) + ", rgba(255, 248, 232, 0.75))";
    }
    return "linear-gradient(100deg, " + hexCss(item.hex) + ", rgba(24, 40, 38, 0.85))";
  }

  function buildItemCard(item, index) {
    const key = itemKey(item);
    const isUpgrade = item.kind === "upgrade";
    const level = isUpgrade ? state.upgradeLevel(item.id) : 0;
    const owned = isUpgrade ? level >= item.max : state.isOwned(key);
    const equipped = !isUpgrade && state.isEquipped(key);
    const affordable = state.canAfford(key);
    const nextCost = isUpgrade && level < item.max ? item.costs[level] : null;

    const el = makeEl(doc, "button", "hangar-item");
    el.type = "button";
    el.setAttribute("data-item", key);
    el.classList.toggle("is-owned", owned);
    el.classList.toggle("is-equipped", equipped);
    el.classList.toggle("is-locked", !owned && item.kind !== "postcard");
    el.classList.toggle("is-unaffordable", !owned && item.kind !== "postcard" && !affordable);

    const swatch = makeEl(doc, "span", "hangar-swatch");
    swatch.setAttribute("aria-hidden", "true");
    swatch.style.background = swatchStyle(item);

    const name = makeEl(doc, "span", "hangar-name", item.name);
    const note = makeEl(doc, "span", "hangar-note");
    if (item.kind === "postcard") {
      note.textContent = owned ? "Visited" : "Fly this region";
    } else if (isUpgrade) {
      note.textContent = level >= item.max
        ? "Max level \u00b7 Lv " + level
        : "Lv " + level + "/" + item.max + " \u00b7 " + LUMEN.glyph + " " + nextCost;
    } else if (equipped) {
      note.textContent = "Equipped";
    } else if (owned) {
      note.textContent = "Equip";
    } else {
      note.textContent = LUMEN.glyph + " " + item.cost + (affordable ? " \u00b7 unlock" : " \u00b7 locked");
    }
    const desc = makeEl(doc, "span", "hangar-desc", item.desc);

    el.setAttribute(
      "aria-label",
      item.name + (item.kind === "postcard"
        ? " postcard, " + (owned ? "visited" : "not visited yet")
        : isUpgrade
          ? ", level " + level + " of " + item.max + (nextCost === null
            ? ", max level"
            : ", upgrade for " + nextCost + " lumen" + (affordable ? "" : ", not enough lumen"))
          : equipped
            ? ", equipped"
            : owned
              ? ", equip"
              : ", unlock for " + item.cost + " lumen" + (affordable ? "" : ", not enough lumen"))
    );

    el.addEventListener("click", () => {
      if (item.kind === "postcard") return;
      if (isUpgrade) {
        if (level >= item.max) return;
        const got = state.unlock(key);
        if (!got) {
          showToast("Hangar", "Not enough lumen yet \u00b7 " + nextCost + " needed");
          return;
        }
        onLoadout(got);
        showToast("Upgraded", got.name + " \u00b7 Lv " + got.level);
        render();
        return;
      }
      if (!owned) {
        const got = state.unlock(key);
        if (!got) {
          showToast("Hangar", "Not enough lumen yet \u00b7 " + item.cost + " needed");
          return;
        }
        onLoadout(got);
        showToast("Unlocked", got.name);
      } else if (!equipped) {
        const got = state.equip(key);
        if (!got) return;
        onLoadout(got);
        showToast("Equipped", got.name);
      }
      render();
    });

    appendAll(el, swatch, name, note, desc);
    el.setAttribute("data-index", String(index));
    return el;
  }

  function render() {
    const snap = state.snapshot();
    toggleCount.textContent = String(snap.lumen);
    toggleBtn.setAttribute("aria-label", "Hangar \u00b7 " + snap.lumen + " lumen (I)");
    balanceCount.textContent = String(snap.lumen);
    statsEl.textContent =
      snap.earned + " lumen earned \u00b7 " +
      snap.counters.chapters + " chapter" + (snap.counters.chapters === 1 ? "" : "s") + " bloomed \u00b7 " +
      snap.regions.length + " region" + (snap.regions.length === 1 ? "" : "s") + " visited \u00b7 " +
      Math.round(snap.odometer) + " units flown \u00b7 " +
      snap.fragments.length + " field note" + (snap.fragments.length === 1 ? "" : "s");

    for (const tab of TABS) {
      const btn = tabButtons[tab.id];
      if (btn) btn.setAttribute("aria-pressed", String(tab.id === activeTab));
    }

    // The grid only matters while the panel is visible; setOpen() renders it.
    if (!open) return;
    clearChildren(grid);
    const items = ITEMS.filter((item) => item.kind === activeTab);
    items.forEach((item, i) => grid.appendChild(buildItemCard(item, i)));
    grid.setAttribute("data-tab", activeTab);
  }

  for (const tab of TABS) {
    const btn = makeEl(doc, "button", "hangar-tab", tab.label);
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(tab.id === activeTab));
    btn.addEventListener("click", () => {
      activeTab = tab.id;
      render();
    });
    tabButtons[tab.id] = btn;
    tabsEl.appendChild(btn);
  }

  function setOpen(next) {
    const value = !!next;
    if (value === open) return;
    open = value;
    panel.classList.toggle("is-open", open);
    panel.setAttribute("aria-hidden", String(!open));
    toggleBtn.setAttribute("aria-expanded", String(open));
    toggleBtn.classList.toggle("is-on", open);
    doc.body.classList.toggle("hangar-open", open);
    if (open) {
      onOpen();
      render();
      if (typeof closeBtn.focus === "function") closeBtn.focus();
    } else if (typeof toggleBtn.focus === "function") {
      toggleBtn.focus();
    }
  }

  toggleBtn.addEventListener("click", () => setOpen(!open));
  closeBtn.addEventListener("click", () => setOpen(false));
  panel.addEventListener("click", (e) => {
    if (e.target === panel) setOpen(false);
  });

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key ? e.key.toLowerCase() : "";
    if (key === "escape" && open) {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (key === "i" && !e.repeat) {
      if (isTypingTarget(e.target)) return;
      e.preventDefault();
      setOpen(!open);
    }
  }
  if (win && win.addEventListener) win.addEventListener("keydown", onKeyDown);

  // Panel-owned per-frame tick: toast lifetime only.
  function update(dt) {
    if (toastTimer <= 0) return;
    toastTimer -= Number(dt) || 0;
    if (toastTimer <= 0) {
      toastTimer = 0;
      toast.classList.remove("is-show");
    }
  }

  function awardEvent(event) {
    const award = state.awardEvent(event);
    if (award) {
      render();
      checkAffordable();
    }
    return award;
  }

  function addDistance(distance) {
    const paid = state.addDistance(distance);
    if (paid > 0) {
      render();
      checkAffordable();
    }
    return paid;
  }

  function visitRegion(id) {
    const fresh = state.visitRegion(id);
    if (fresh) {
      render();
      showToast("Postcard", (REGION_NAMES[id] || id) + " \u00b7 +" + AWARDS.region + " lumen");
    }
    return fresh;
  }

  function beginRun() {
    render();
  }

  function stats() {
    return { ...state.snapshot(), open, tab: activeTab, toast: toastTimer > 0 };
  }

  render();

  return {
    state,
    get isOpen() {
      return open;
    },
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!open),
    setOpen,
    update,
    beginRun,
    showToast,
    awardEvent,
    addDistance,
    visitRegion,
    collectFragment: (id) => {
      const note = state.collectFragment(id);
      if (note) {
        render();
        checkAffordable();
      }
      return note;
    },
    equipped: (kind) => state.equippedItem(kind),
    render,
    stats,
  };
}

export default createMetaProgression;
