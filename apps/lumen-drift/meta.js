/**
 * meta.js - profile-level progression and unlocks (LD-035).
 *
 * A meta-progression layer on top of the Bloom Run loop:
 *
 *   - "Lumen" is earned by playing: delivered lights, bloomed chapters,
 *     landmark/structure discoveries, field notes, distance milestones and
 *     first visits to a region.
 *   - Lumen buys ship skins, engine-trail colours and field postcards in the
 *     hangar (top-bar lumen balance, or the I key), plus three gently capped
 *     flight upgrades (Tuned Engine, Rudder Weave, Lift Vanes).
 *   - Skins, trails and postcards are cosmetic. The three upgrades are small
 *     capped flight multipliers (max 3 levels); nothing gates the base loop
 *     and every unlock is earnable by flying.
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
// Catalog. Skins, trails and postcards are cosmetic; the three upgrades are
// capped flight tuning (max 3 levels). No cosmetic carries gameplay numbers.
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
    desc: "Tuned propellers and lighter gearing: +5% top speed and +7% thrust per level.",
    effect: { speed: 0.05, thrust: 0.07 },
  },
  {
    id: "rudder", kind: "upgrade", name: "Rudder Weave", cost: 8, max: 3,
    costs: [8, 15, 24],
    desc: "Woven control vanes: +9% yaw and pitch response per level.",
    effect: { turn: 0.09 },
  },
  {
    id: "lift", kind: "upgrade", name: "Lift Vanes", cost: 12, max: 3,
    costs: [12, 20, 30],
    desc: "Wider lift surfaces: +8% climb and dive thrust per level.",
    effect: { lift: 0.08 },
  },
];

const POSTCARD_LORE = {
  moss: "Sage parasols leaning over slow, green water.",
  crystal: "Mauve spires and a coral-lit arch between them.",
  autumn: "Ochre groves under a low honey sun.",
  wetland: "Teal shallows, lantern reeds and long mist.",
};

const POSTCARD_DEFS = REGION_IDS.map((id, i) => ({
  id, kind: "postcard", name: REGION_NAMES[id], cost: 0,
  desc: POSTCARD_LORE[id] || ("Postcard from " + REGION_NAMES[id] + "."),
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

const SVG_NS = "http://www.w3.org/2000/svg";

// SVG helpers that work both in the browser and in the tiny DOM stub used by
// scripts/test-meta.mjs (which has createElement but no createElementNS).
function svgEl(doc, tag, attrs) {
  const node = doc.createElementNS ? doc.createElementNS(SVG_NS, tag) : doc.createElement(tag);
  if (attrs) {
    for (const key of Object.keys(attrs)) node.setAttribute(key, String(attrs[key]));
  }
  return node;
}

function svgGroup(doc, attrs, children) {
  const g = svgEl(doc, "svg", attrs);
  for (const child of children) if (child) g.appendChild(child);
  return g;
}

function svgLumenGlyph(doc) {
  return svgGroup(doc, { viewBox: "0 0 24 24", "aria-hidden": "true", focusable: "false" }, [
    svgEl(doc, "path", { d: "M12 2.3c1.6 3.2 3.1 5.4 9.7 9.7-6.6 4.3-8.1 6.5-9.7 9.7-1.6-3.2-3.1-5.4-9.7-9.7 6.6-4.3 8.1-6.5 9.7-9.7Z", fill: "none", stroke: "currentColor", "stroke-width": "1.7", "stroke-linejoin": "round" }),
    svgEl(doc, "path", { d: "M12 6.8 17.2 12 12 17.2 6.8 12 12 6.8Z", fill: "currentColor", opacity: ".9" }),
    svgEl(doc, "circle", { cx: "12", cy: "12", r: "1.5", fill: "#1a2e29" }),
  ]);
}

// Painted gouache Kite scout preview, coloured from each skin's palette.
function kiteArt(doc, c) {
  const ink = hexCss(c.ink);
  const hull = hexCss(c.hull);
  const hullDark = hexCss(c.hullDark);
  const wing = hexCss(c.wing);
  const glass = hexCss(c.glass);
  const parts = [
    svgEl(doc, "rect", { x: "0", y: "0", width: "160", height: "90", fill: "#12251f" }),
    svgEl(doc, "circle", { cx: "80", cy: "48", r: "46", fill: wing, opacity: ".16" }),
    svgEl(doc, "path", { d: "M0 70 Q 28 56 54 66 T 104 60 T 160 68 V90 H0Z", fill: hullDark, opacity: ".42" }),
    svgEl(doc, "path", { d: "M0 78 Q 40 70 82 76 T 160 74 V90 H0Z", fill: ink, opacity: ".55" }),
    svgEl(doc, "path", { d: "M18 80 C 44 76 58 82 80 80 S 124 74 148 79", fill: "none", stroke: glass, "stroke-width": "1.6", opacity: ".5" }),
    svgEl(doc, "ellipse", { cx: "80", cy: "76", rx: "34", ry: "5", fill: "#050c0a", opacity: ".4" }),
    // wings
    svgEl(doc, "path", { d: "M76 40 C 60 28 36 25 11 41 C 30 49 54 53 74 50 Z", fill: wing, stroke: ink, "stroke-width": "2", "stroke-linejoin": "round" }),
    svgEl(doc, "path", { d: "M84 40 C 100 28 124 25 149 41 C 130 49 106 53 86 50 Z", fill: wing, stroke: ink, "stroke-width": "2", "stroke-linejoin": "round" }),
    svgEl(doc, "path", { d: "M12 41 C 30 49 54 53 74 50 L 73 46 C 54 49 32 46 18 39 Z", fill: hullDark, opacity: ".85" }),
    svgEl(doc, "path", { d: "M148 41 C 130 49 106 53 86 50 L 87 46 C 106 49 128 46 142 39 Z", fill: hullDark, opacity: ".85" }),
    svgEl(doc, "path", { d: "M20 40 C 36 31 56 31 72 42", fill: "none", stroke: "#fff6e2", "stroke-width": "1.5", opacity: ".35" }),
    svgEl(doc, "path", { d: "M140 40 C 124 31 104 31 88 42", fill: "none", stroke: "#fff6e2", "stroke-width": "1.5", opacity: ".35" }),
    svgEl(doc, "path", { d: "M28 42 C 40 37 52 37 64 43 M132 42 C 120 37 108 37 96 43", fill: "none", stroke: ink, "stroke-width": "1.3", opacity: ".55" }),
    // tail fin
    svgEl(doc, "path", { d: "M80 64 L 73 84 L 80 79 L 87 84 Z", fill: hullDark, stroke: ink, "stroke-width": "1.6", "stroke-linejoin": "round" }),
    // hull
    svgEl(doc, "path", { d: "M80 25 C 91 36 93 53 80 69 C 67 53 69 36 80 25 Z", fill: hull, stroke: ink, "stroke-width": "2.1", "stroke-linejoin": "round" }),
    svgEl(doc, "path", { d: "M80 39 C 86 47 86 59 80 69 C 74 59 74 47 80 39 Z", fill: hullDark, opacity: ".8" }),
    svgEl(doc, "path", { d: "M73 43 C 72 36 75 31 80 27", fill: "none", stroke: "#fffaf0", "stroke-width": "1.6", opacity: ".5", "stroke-linecap": "round" }),
    // wing lantern pods
    svgEl(doc, "circle", { cx: "62", cy: "47", r: "3", fill: glass, stroke: ink, "stroke-width": "1.2" }),
    svgEl(doc, "circle", { cx: "98", cy: "47", r: "3", fill: glass, stroke: ink, "stroke-width": "1.2" }),
    // cockpit glass
    svgEl(doc, "ellipse", { cx: "80", cy: "44", rx: "5.6", ry: "7.8", fill: glass, stroke: ink, "stroke-width": "1.5" }),
    svgEl(doc, "ellipse", { cx: "78.4", cy: "41.2", rx: "1.6", ry: "2.4", fill: "#fffaf0", opacity: ".6" }),
    // engine glow
    svgEl(doc, "circle", { cx: "80", cy: "66.5", r: "6", fill: glass, opacity: ".25" }),
    svgEl(doc, "circle", { cx: "80", cy: "66.5", r: "3", fill: glass, opacity: ".95" }),
    // ink scallops at wing tips
    svgEl(doc, "path", { d: "M8 43 q 4 -4 9 -5 M152 43 q -4 -4 -9 -5", fill: "none", stroke: ink, "stroke-width": "1.4", opacity: ".6", "stroke-linecap": "round" }),
  ];
  return svgGroup(doc, { viewBox: "0 0 160 90", preserveAspectRatio: "xMidYMid slice", "aria-hidden": "true", focusable: "false" }, parts);
}

// Animated ribbon swatch for a trail item.
function trailArt(doc, item) {
  const c1 = item.hex == null ? "#a6ecd4" : hexCss(item.hex);
  const c2 = item.hex == null ? "#f0b7a2" : "#ffe9c2";
  const d1 = "M-8 66 C 26 44 44 70 78 52 S 128 28 168 44";
  const d2 = "M-8 74 C 30 56 50 78 84 60 S 132 40 168 54";
  const parts = [
    svgEl(doc, "rect", { x: "0", y: "0", width: "160", height: "90", fill: "#10231e" }),
    svgEl(doc, "path", { d: "M0 62 Q 34 50 64 62 T 126 56 T 160 62 V90 H0Z", fill: "#2a4a3f", opacity: ".7" }),
    svgEl(doc, "path", { d: "M0 76 Q 50 66 96 74 T 160 72 V90 H0Z", fill: "#0a1815", opacity: ".8" }),
    svgEl(doc, "circle", { cx: "34", cy: "24", r: "2", fill: "#ffe0a8", opacity: ".7" }),
    svgEl(doc, "circle", { cx: "122", cy: "18", r: "1.4", fill: "#ffe0a8", opacity: ".55" }),
    svgEl(doc, "path", { d: d2, class: "trail-ribbon r2", fill: "none", stroke: c2, "stroke-width": "10", "stroke-linecap": "round", "stroke-dasharray": "22 14", opacity: ".32" }),
    svgEl(doc, "path", { d: d1, class: "trail-ribbon", fill: "none", stroke: c1, "stroke-width": "16", "stroke-linecap": "round", opacity: ".2" }),
    svgEl(doc, "path", { d: d1, class: "trail-ribbon", fill: "none", stroke: c1, "stroke-width": "8", "stroke-linecap": "round", "stroke-dasharray": "26 12", opacity: ".78" }),
    svgEl(doc, "path", { d: d1, class: "trail-ribbon", fill: "none", stroke: "#fff8e8", "stroke-width": "2", "stroke-linecap": "round", "stroke-dasharray": "18 22", opacity: ".9" }),
    // little ship silhouette leading the ribbon
    svgEl(doc, "path", { d: "M132 36 l 14 -6 -4 8 7 3 -14 1 -3 -6Z", fill: "#f5ecd6", stroke: "#2b2119", "stroke-width": "1.2", "stroke-linejoin": "round" }),
    svgEl(doc, "circle", { cx: "130", cy: "40", r: "5", fill: c1, opacity: ".28" }),
  ];
  return svgGroup(doc, { viewBox: "0 0 160 90", preserveAspectRatio: "xMidYMid slice", "aria-hidden": "true", focusable: "false" }, parts);
}

function glowDots(doc, color, pts) {
  return pts.map(([x, y, r]) =>
    svgEl(doc, "circle", { cx: x, cy: y, r: r * 2.4, fill: color, opacity: ".16" })
  ).concat(pts.map(([x, y, r]) =>
    svgEl(doc, "circle", { cx: x, cy: y, r: r, fill: color, opacity: ".95" })
  ));
}

// Painted region plates, one distinct composition per region.
const REGION_ART = {
  moss(doc) {
    return [
      svgEl(doc, "rect", { x: "0", y: "0", width: "160", height: "90", fill: "#2b493b" }),
      svgEl(doc, "circle", { cx: "122", cy: "24", r: "26", fill: "#f3e2aa", opacity: ".2" }),
      svgEl(doc, "circle", { cx: "122", cy: "24", r: "11", fill: "#f3e2aa", opacity: ".75" }),
      svgEl(doc, "path", { d: "M0 58 Q 30 38 62 54 T 160 48 V90 H0Z", fill: "#476a4c" }),
      svgEl(doc, "path", { d: "M0 68 Q 40 56 84 66 T 160 62 V90 H0Z", fill: "#6f8f5f" }),
      svgEl(doc, "path", { d: "M14 90 C 40 78 58 80 76 70 S 108 62 128 64", fill: "none", stroke: "#a6ecd4", "stroke-width": "5", opacity: ".55", "stroke-linecap": "round" }),
      svgEl(doc, "path", { d: "M14 90 C 40 78 58 80 76 70 S 108 62 128 64", fill: "none", stroke: "#ecf7e4", "stroke-width": "1.5", opacity: ".6", "stroke-linecap": "round" }),
      // parasol tree: curved trunk, scalloped dome, hanging lantern
      svgEl(doc, "path", { d: "M116 88 C 112 76 117 64 112 52 L 118 52 C 124 64 119 76 124 88 Z", fill: "#3b2a22" }),
      svgEl(doc, "path", { d: "M84 50 C 88 32 104 24 120 26 C 134 20 152 30 154 48 C 146 52 140 46 132 52 C 122 56 112 50 102 54 C 94 56 88 54 84 50 Z", fill: "#86a06b", stroke: "#3b2a22", "stroke-width": "1.8", "stroke-linejoin": "round" }),
      svgEl(doc, "path", { d: "M92 48 C 104 42 132 40 148 46", fill: "none", stroke: "#4c5a3c", "stroke-width": "1.4", opacity: ".7" }),
      svgEl(doc, "path", { d: "M126 51 C 124 60 125 66 128 70", fill: "none", stroke: "#3b2a22", "stroke-width": "1.3" }),
      svgEl(doc, "circle", { cx: "128", cy: "72", r: "5.5", fill: "#a6ecd4", opacity: ".22" }),
      svgEl(doc, "circle", { cx: "128", cy: "72", r: "2.4", fill: "#d7f8ea" }),
      // foreground blades
      svgEl(doc, "path", { d: "M18 90 C 22 78 20 72 26 64 C 28 74 26 82 28 90 Z", fill: "#3e5a44" }),
      svgEl(doc, "path", { d: "M40 90 C 42 80 48 76 52 68 C 52 78 48 84 46 90 Z", fill: "#57785a" }),
      ...glowDots(doc, "#d7f8ea", [[56, 66, 1.5], [94, 60, 1.2], [30, 74, 1.1]]),
    ];
  },
  crystal(doc) {
    return [
      svgEl(doc, "rect", { x: "0", y: "0", width: "160", height: "90", fill: "#3a3049" }),
      svgEl(doc, "circle", { cx: "34", cy: "24", r: "22", fill: "#f0b7a2", opacity: ".2" }),
      svgEl(doc, "circle", { cx: "34", cy: "24", r: "9", fill: "#f6cdc2", opacity: ".8" }),
      svgEl(doc, "path", { d: "M0 66 L 24 46 L 44 60 L 66 38 L 88 62 L 112 44 L 138 60 L 160 50 V90 H0Z", fill: "#5a4a62" }),
      // crystal spires
      svgEl(doc, "path", { d: "M52 68 L 66 28 L 78 68 Z", fill: "#9a86a8", stroke: "#2f2438", "stroke-width": "1.6", "stroke-linejoin": "round" }),
      svgEl(doc, "path", { d: "M66 28 L 70 68 L 78 68 Z", fill: "#5a4a62", opacity: ".7" }),
      svgEl(doc, "path", { d: "M84 68 L 96 34 L 108 68 Z", fill: "#b79ad0", stroke: "#2f2438", "stroke-width": "1.6", "stroke-linejoin": "round" }),
      svgEl(doc, "path", { d: "M96 34 L 100 68 L 108 68 Z", fill: "#6b5880", opacity: ".75" }),
      // ancient gate arch between the spires
      svgEl(doc, "path", { d: "M64 68 C 66 46 74 40 84 40 C 94 40 100 48 102 68", fill: "none", stroke: "#e8d3c8", "stroke-width": "4", opacity: ".85", "stroke-linecap": "round" }),
      svgEl(doc, "path", { d: "M64 68 C 66 46 74 40 84 40 C 94 40 100 48 102 68", fill: "none", stroke: "#43303f", "stroke-width": "1.2", "stroke-dasharray": "2 4", opacity: ".8" }),
      svgEl(doc, "path", { d: "M0 72 Q 44 64 82 72 T 160 68 V90 H0Z", fill: "#43303f" }),
      svgEl(doc, "path", { d: "M104 90 C 112 80 126 76 144 78", fill: "none", stroke: "#e69298", "stroke-width": "3", opacity: ".6", "stroke-linecap": "round" }),
      svgEl(doc, "path", { d: "M10 90 C 12 78 16 74 20 66 C 22 76 20 84 22 90 Z", fill: "#7a668c" }),
      ...glowDots(doc, "#ffd9d0", [[84, 48, 1.6], [120, 70, 1.3], [44, 62, 1.1]]),
    ];
  },
  autumn(doc) {
    return [
      svgEl(doc, "rect", { x: "0", y: "0", width: "160", height: "90", fill: "#4a3226" }),
      svgEl(doc, "circle", { cx: "124", cy: "30", r: "24", fill: "#ffd98a", opacity: ".18" }),
      svgEl(doc, "circle", { cx: "124", cy: "30", r: "12", fill: "#ffe3a6", opacity: ".85" }),
      svgEl(doc, "path", { d: "M0 56 Q 36 40 70 54 T 160 46 V90 H0Z", fill: "#7a4e32" }),
      svgEl(doc, "path", { d: "M0 68 Q 44 58 88 68 T 160 64 V90 H0Z", fill: "#b0805c" }),
      svgEl(doc, "path", { d: "M60 90 C 66 78 84 76 104 70 S 126 62 140 62", fill: "none", stroke: "#7fb7a4", "stroke-width": "4.5", opacity: ".55", "stroke-linecap": "round" }),
      // inky curving trunks with amber parasol canopies
      svgEl(doc, "path", { d: "M42 88 C 38 72 46 58 40 42 L 46 42 C 52 58 44 72 50 88 Z", fill: "#33211a" }),
      svgEl(doc, "path", { d: "M20 44 C 26 28 44 22 58 30 C 70 26 80 38 74 48 C 66 52 58 46 50 50 C 40 54 28 50 20 44 Z", fill: "#e0a05a", stroke: "#33211a", "stroke-width": "1.8", "stroke-linejoin": "round" }),
      svgEl(doc, "path", { d: "M28 42 C 40 34 58 34 68 42", fill: "none", stroke: "#8a5a32", "stroke-width": "1.3", opacity: ".7" }),
      svgEl(doc, "path", { d: "M96 88 C 92 74 98 62 94 50 L 99 50 C 104 62 98 74 104 88 Z", fill: "#33211a" }),
      svgEl(doc, "path", { d: "M78 52 C 84 38 100 34 110 40 C 122 36 132 46 126 54 C 118 58 110 52 102 56 C 94 58 84 56 78 52 Z", fill: "#f0b070", stroke: "#33211a", "stroke-width": "1.8", "stroke-linejoin": "round" }),
      svgEl(doc, "path", { d: "M12 90 C 14 80 20 76 24 68 C 24 78 22 84 22 90 Z", fill: "#5a3a28" }),
      ...glowDots(doc, "#ffe3a6", [[66, 64, 1.5], [116, 74, 1.2], [30, 70, 1.1]]),
    ];
  },
  wetland(doc) {
    return [
      svgEl(doc, "rect", { x: "0", y: "0", width: "160", height: "90", fill: "#1f3f42" }),
      svgEl(doc, "circle", { cx: "118", cy: "22", r: "20", fill: "#9fe8e0", opacity: ".14" }),
      svgEl(doc, "circle", { cx: "118", cy: "22", r: "8", fill: "#d8f0e6", opacity: ".7" }),
      svgEl(doc, "path", { d: "M0 50 Q 40 40 80 48 T 160 44 V90 H0Z", fill: "#2f6260" }),
      svgEl(doc, "rect", { x: "0", y: "58", width: "160", height: "32", fill: "#3f7a78" }),
      svgEl(doc, "rect", { x: "0", y: "70", width: "160", height: "20", fill: "#295553" }),
      svgEl(doc, "path", { d: "M0 58 H160 M0 67 H160 M0 78 H160", stroke: "#cdeee6", "stroke-width": "1", opacity: ".28" }),
      // mist bank
      svgEl(doc, "ellipse", { cx: "52", cy: "56", rx: "42", ry: "5", fill: "#d8f0e6", opacity: ".2" }),
      svgEl(doc, "ellipse", { cx: "118", cy: "60", rx: "34", ry: "4", fill: "#d8f0e6", opacity: ".16" }),
      // tall blades / reeds
      svgEl(doc, "path", { d: "M28 88 C 26 70 34 56 30 40 C 38 54 34 72 38 88 Z", fill: "#6f9b86", stroke: "#1c3230", "stroke-width": "1.4", "stroke-linejoin": "round" }),
      svgEl(doc, "path", { d: "M42 88 C 44 74 52 66 58 54 C 56 68 50 78 50 88 Z", fill: "#89b39a", stroke: "#1c3230", "stroke-width": "1.3", "stroke-linejoin": "round" }),
      svgEl(doc, "path", { d: "M92 88 C 92 74 86 66 88 54 C 94 64 98 76 100 88 Z", fill: "#5f8a74", stroke: "#1c3230", "stroke-width": "1.3", "stroke-linejoin": "round" }),
      // hanging jelly lanterns
      svgEl(doc, "path", { d: "M30 40 C 30 48 30 52 34 56", fill: "none", stroke: "#9fe8e0", "stroke-width": "1.2", opacity: ".7" }),
      svgEl(doc, "circle", { cx: "68", cy: "68", r: "7", fill: "#9fe8e0", opacity: ".2" }),
      svgEl(doc, "path", { d: "M68 62 C 73 66 74 72 68 76 C 62 72 63 66 68 62 Z", fill: "#d8fbf4" }),
      svgEl(doc, "path", { d: "M114 74 H 138 M108 82 H 132", stroke: "#9fe8e0", "stroke-width": "2", opacity: ".45", "stroke-linecap": "round" }),
      ...glowDots(doc, "#c8fff5", [[34, 58, 1.5], [104, 64, 1.3], [142, 50, 1.1]]),
    ];
  },
};

function postcardArt(doc, item) {
  const draw = REGION_ART[item.region] || REGION_ART.moss;
  const frame = svgEl(doc, "rect", { x: "6", y: "6", width: "148", height: "78", rx: "4", fill: "none", stroke: "#f5ecd6", "stroke-width": "1", opacity: ".45", class: "postcard-stamp" });
  const parts = draw(doc).concat([frame]);
  return svgGroup(doc, { viewBox: "0 0 160 90", preserveAspectRatio: "xMidYMid slice", "aria-hidden": "true", focusable: "false" }, parts);
}

// Little mechanical drawings for the three flight upgrades.
function upgradeArt(doc, id) {
  const brass = "#e7cc93";
  const ink = "#2b2119";
  const glow = "#a6ecd4";
  const parts = [
    svgEl(doc, "rect", { x: "0", y: "0", width: "160", height: "90", fill: "#12251f" }),
    svgEl(doc, "circle", { cx: "80", cy: "45", r: "38", fill: "#1c3a33" }),
    svgEl(doc, "circle", { cx: "80", cy: "45", r: "38", fill: "none", stroke: brass, "stroke-width": "1", opacity: ".3" }),
  ];
  if (id === "engine") {
    parts.push(
      svgEl(doc, "circle", { cx: "80", cy: "45", r: "24", fill: "#173029", stroke: brass, "stroke-width": "3" }),
      svgEl(doc, "path", { d: "M80 45 C 88 33 98 30 104 36 C 98 44 90 48 80 45 Z", fill: glow, stroke: ink, "stroke-width": "1.6", "stroke-linejoin": "round" }),
      svgEl(doc, "path", { d: "M80 45 C 68 37 65 27 71 21 C 79 27 83 35 80 45 Z", fill: glow, stroke: ink, "stroke-width": "1.6", "stroke-linejoin": "round", transform: "rotate(120 80 45)" }),
      svgEl(doc, "path", { d: "M80 45 C 68 37 65 27 71 21 C 79 27 83 35 80 45 Z", fill: glow, stroke: ink, "stroke-width": "1.6", "stroke-linejoin": "round", transform: "rotate(240 80 45)" }),
      svgEl(doc, "circle", { cx: "80", cy: "45", r: "6", fill: brass, stroke: ink, "stroke-width": "1.6" }),
      svgEl(doc, "path", { d: "M116 30 C 126 40 126 52 116 62 M124 24 C 138 38 138 54 124 68", fill: "none", stroke: brass, "stroke-width": "2", "stroke-linecap": "round", opacity: ".7" }),
      svgEl(doc, "path", { d: "M44 30 C 34 40 34 52 44 62", fill: "none", stroke: brass, "stroke-width": "2", "stroke-linecap": "round", opacity: ".4" }),
    );
  } else if (id === "rudder") {
    parts.push(
      svgEl(doc, "path", { d: "M80 14 V 76", stroke: brass, "stroke-width": "4", "stroke-linecap": "round" }),
      svgEl(doc, "path", { d: "M76 22 C 58 30 48 44 46 56 C 58 54 70 48 76 40 Z", fill: glow, opacity: ".82", stroke: ink, "stroke-width": "1.7", "stroke-linejoin": "round" }),
      svgEl(doc, "path", { d: "M84 22 C 102 30 112 44 114 56 C 102 54 90 48 84 40 Z", fill: glow, opacity: ".82", stroke: ink, "stroke-width": "1.7", "stroke-linejoin": "round" }),
      svgEl(doc, "path", { d: "M52 42 C 62 44 68 42 74 36 M55 50 C 63 50 70 47 75 42 M108 42 C 98 44 92 42 86 36 M105 50 C 97 50 90 47 85 42", fill: "none", stroke: ink, "stroke-width": "1.3", opacity: ".65" }),
      svgEl(doc, "path", { d: "M34 44 C 24 46 22 52 26 58 M126 44 C 136 46 138 52 134 58", fill: "none", stroke: brass, "stroke-width": "1.8", "stroke-linecap": "round", opacity: ".7" }),
      svgEl(doc, "circle", { cx: "80", cy: "72", r: "4" , fill: brass, stroke: ink, "stroke-width": "1.4" }),
    );
  } else {
    parts.push(
      svgEl(doc, "path", { d: "M24 54 C 44 36 116 36 136 54 C 114 50 98 54 80 60 C 62 54 46 50 24 54 Z", fill: glow, opacity: ".82", stroke: ink, "stroke-width": "1.8", "stroke-linejoin": "round" }),
      svgEl(doc, "path", { d: "M80 60 V 72 M70 68 H90", stroke: brass, "stroke-width": "3.2", "stroke-linecap": "round" }),
      svgEl(doc, "path", { d: "M44 42 C 58 32 102 32 116 42", fill: "none", stroke: "#fff6e2", "stroke-width": "1.4", opacity: ".4" }),
      svgEl(doc, "path", { d: "M64 24 C 74 18 86 18 96 24 M70 30 C 77 26 84 26 90 30", fill: "none", stroke: brass, "stroke-width": "1.8", "stroke-linecap": "round", opacity: ".75" }),
      svgEl(doc, "path", { d: "M34 70 C 44 66 54 66 64 70 M96 70 C 106 66 116 66 126 70", fill: "none", stroke: brass, "stroke-width": "1.6", "stroke-linecap": "round", opacity: ".45" }),
    );
  }
  return svgGroup(doc, { viewBox: "0 0 160 90", preserveAspectRatio: "xMidYMid slice", "aria-hidden": "true", focusable: "false" }, parts);
}

function upgradeDelta(item, level) {
  const next = Math.min(item.max, level + 1);
  if (item.id === "engine") {
    const a = 23 * (1 + 0.05 * level);
    const b = 23 * (1 + 0.05 * next);
    return "Top speed " + a.toFixed(1) + " \u2192 " + b.toFixed(1) + " u/s \u00b7 Thrust +7%";
  }
  if (item.id === "rudder") {
    return "Turn response \u00d7" + (1 + 0.09 * level).toFixed(2) + " \u2192 \u00d7" + (1 + 0.09 * next).toFixed(2) + " (yaw & pitch)";
  }
  if (item.id === "lift") {
    return "Climb & dive \u00d7" + (1 + 0.08 * level).toFixed(2) + " \u2192 \u00d7" + (1 + 0.08 * next).toFixed(2);
  }
  return item.desc;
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
  toggleBtn.setAttribute("aria-label", "Hangar \u00b7 0 lumen (I)");
  const toggleGlyph = makeEl(doc, "span", "hangar-glyph");
  toggleGlyph.setAttribute("aria-hidden", "true");
  if (doc.createElementNS) toggleGlyph.appendChild(svgLumenGlyph(doc));
  else toggleGlyph.textContent = LUMEN.glyph;
  const toggleCount = makeEl(doc, "span", "hangar-count", "0");
  const toggleLabel = makeEl(doc, "span", "hangar-label", "Lumen");
  appendAll(toggleBtn, toggleGlyph, toggleCount, toggleLabel);
  const topActions = doc.querySelector ? doc.querySelector(".top-actions") : null;
  if (topActions) {
    const menuBtn = topActions.querySelector ? topActions.querySelector("#menu-btn") : null;
    if (menuBtn) topActions.insertBefore(toggleBtn, menuBtn);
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
  const headMarque = makeEl(doc, "span", "hangar-head-mark");
  headMarque.setAttribute("aria-hidden", "true");
  if (doc.createElementNS) headMarque.appendChild(svgLumenGlyph(doc));
  const headCopy = makeEl(doc, "div", "hangar-head-copy");
  const headKicker = makeEl(doc, "span", "field-kicker hangar-kicker", "Field locker");
  const title = makeEl(doc, "h2", "hangar-title", "Hangar");
  title.id = "hangar-title";
  appendAll(headCopy, headKicker, title);
  const balance = makeEl(doc, "span", "hangar-balance");
  balance.setAttribute("aria-label", "Lumen balance");
  const balanceGlyph = makeEl(doc, "span", "hangar-glyph");
  balanceGlyph.setAttribute("aria-hidden", "true");
  if (doc.createElementNS) balanceGlyph.appendChild(svgLumenGlyph(doc));
  else balanceGlyph.textContent = LUMEN.glyph;
  const balanceCount = makeEl(doc, "span", "hangar-balance-count", "0");
  const balanceLabel = makeEl(doc, "span", "hangar-balance-label", "Lumen");
  appendAll(balance, balanceGlyph, balanceCount, balanceLabel);
  const closeBtn = makeEl(doc, "button", "icon-btn hangar-close");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close hangar");
  if (doc.createElementNS) {
    const closeSvg = svgEl(doc, "svg", { viewBox: "0 0 24 24", width: "18", height: "18", "aria-hidden": "true" });
    closeSvg.appendChild(svgEl(doc, "path", { d: "M6.5 6.5l11 11M17.5 6.5l-11 11", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round" }));
    closeBtn.appendChild(closeSvg);
  } else {
    closeBtn.textContent = "\u2715";
  }
  appendAll(head, headMarque, headCopy, balance, closeBtn);

  const blurb = makeEl(
    doc, "p", "hangar-blurb",
    "Skins, trails and postcards are cosmetic. Flight upgrades tune the scout. " +
    "Everything is earnable by flying."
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

  // Save data + account live behind one quiet collapsible drawer at the foot
  // of the locker. Open by default so the controls are one tap away (and the
  // smoke suite can reach them) but tucked under a clear summary row.
  const details = makeEl(doc, "details", "hangar-account-details");
  details.id = "hangar-account-details";
  // Collapsed by default so the first hangar tab fits 900px without inner scroll.
  details.open = false;
  const summary = makeEl(doc, "summary", "hangar-account-summary", "Account & save");
  const accountDrawer = makeEl(doc, "div", "hangar-account-drawer");
  appendAll(accountDrawer, cloudEl, accountEl, foot);
  appendAll(details, summary, accountDrawer);

  appendAll(card, head, blurb, statsEl, tabsEl, grid, details);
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
  let runStartedAt = -Infinity;
  const toastedAffordable = new Set();
  const tabButtons = {};

  function showToast(name, note) {
    toastName.textContent = name;
    toastNote.textContent = note ? " \u00b7 " + note : "";
    toast.classList.remove("is-show");
    toast.classList.add("is-show");
    toastTimer = TOAST_SECONDS;
  }

  // Quiet zone: no Hangar upsell toasts while onboarding or during the first
  // 45 s of a run. Returning runs without beginRun() (unit tests) are not gated.
  function upsellQuiet() {
    if (doc.body && doc.body.classList) {
      if (doc.body.classList.contains("is-onboarding") || doc.body.classList.contains("onboarding-intro")) return true;
    }
    return Date.now() - runStartedAt < 45000;
  }

  function checkAffordable() {
    if (open || upsellQuiet()) return;
    for (const item of ITEMS) {
      if (item.kind === "postcard" || item.cost <= 0) continue;
      const key = itemKey(item);
      if (toastedAffordable.has(key) || state.isOwned(key) || !state.canAfford(key)) continue;
      toastedAffordable.add(key);
      showToast("Hangar", item.name + " can be unlocked");
      return;
    }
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
    if (item.kind === "postcard") el.classList.toggle("is-unvisited", !owned);

    // Painted preview plate (inline SVG, palette-driven) — never a gradient bar.
    const art = makeEl(doc, "span", "hangar-art");
    art.classList.add("hangar-art-" + item.kind);
    art.setAttribute("aria-hidden", "true");
    if (item.kind === "skin") art.appendChild(kiteArt(doc, item.colors));
    else if (item.kind === "trail") art.appendChild(trailArt(doc, item));
    else if (item.kind === "postcard") art.appendChild(postcardArt(doc, item));
    else art.appendChild(upgradeArt(doc, item.id));

    const body = makeEl(doc, "span", "hangar-item-body");
    const name = makeEl(doc, "span", "hangar-name", item.name);
    const note = makeEl(doc, "span", "hangar-note");
    if (item.kind === "postcard") {
      note.textContent = owned ? "Visited" : "Fly this region";
    } else if (isUpgrade) {
      note.textContent = "Level " + level + "/" + item.max + (level >= item.max ? " \u00b7 max" : "");
    } else if (equipped) {
      note.textContent = "Equipped";
    } else if (owned) {
      note.textContent = "Owned";
    } else {
      note.textContent = "Locked \u00b7 " + item.cost + " lumen";
    }
    const desc = makeEl(doc, "span", "hangar-desc", item.desc);
    appendAll(body, name, note, desc);

    if (isUpgrade) {
      const delta = makeEl(doc, "span", "hangar-delta");
      if (level >= item.max) {
        delta.textContent = "Fully tuned \u00b7 all " + item.max + " levels fitted.";
      } else {
        delta.textContent = upgradeDelta(item, level);
      }
      const pips = makeEl(doc, "span", "hangar-pips");
      pips.setAttribute("aria-hidden", "true");
      for (let i = 0; i < item.max; i++) {
        const pip = makeEl(doc, "span", "hangar-pip");
        if (i < level) pip.classList.add("is-on");
        pips.appendChild(pip);
      }
      appendAll(body, delta, pips);
    }

    const action = makeEl(doc, "span", "hangar-action");
    if (item.kind === "postcard") {
      action.textContent = owned ? "Collected" : "Unexplored";
      action.classList.add("is-muted");
    } else if (isUpgrade) {
      if (level >= item.max) {
        action.textContent = "Max level";
        action.classList.add("is-muted");
      } else {
        action.textContent = "Upgrade \u00b7 " + nextCost;
        action.classList.add("is-cost");
      }
    } else if (equipped) {
      action.textContent = "Equipped";
    } else if (owned) {
      action.textContent = "Equip";
    } else {
      action.textContent = (affordable ? "Unlock \u00b7 " : "Unlock \u00b7 ") + item.cost;
      if (!affordable) action.classList.add("is-muted");
      else action.classList.add("is-cost");
    }
    body.appendChild(action);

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

    appendAll(el, art, body);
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
      // First-run quiet zone: the first region postcard is still collected,
      // but its reward toast waits until onboarding has released the screen.
      const onboarding = doc.body && doc.body.classList &&
        (doc.body.classList.contains("is-onboarding") || doc.body.classList.contains("onboarding-intro"));
      if (!onboarding) {
        showToast("Postcard", (REGION_NAMES[id] || id) + " \u00b7 +" + AWARDS.region + " lumen");
      }
    }
    return fresh;
  }

  function beginRun() {
    runStartedAt = Date.now();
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
