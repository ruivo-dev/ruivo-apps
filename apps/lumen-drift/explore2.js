/**
 * explore2.js — LD-049 free-exploration layer (open-world v2).
 *
 * Pure ES module: no Three.js, no DOM, no Math.random(). Deterministic from
 * seed. Sits beside the shipping corridor game (LD-052 integrates) and accepts
 * the same world/placement vocabulary as terrain2.js and placement2.js.
 *
 * What it owns
 * ------------
 *   - discovery atlas: regions, landmarks, vistas, shrines and hidden places
 *     (including vertical secrets). Undiscovered entries carry a placeholder
 *     name + clue; discovering one renames the atlas entry and pays out
 *     light / lore / xp exactly once.
 *   - vista and summit moments: discovery events carry a `moment` label when
 *     the player reaches a viewpoint or a vertical secret.
 *   - optional delivery routes between shrines the player picks: no route is
 *     active by default; suggestions are never auto-charted. Rally/deliver
 *     payouts land when the player reaches the chosen destination.
 *   - player annotations / waypoints and photo postcards (stored, listed).
 *   - explored-vs-unknown map cells, revealed as the player flies.
 *   - optional Bloom Run mode (off by default): chapter shrines + storm
 *     cadence, layered on top without forcing any line or forward motion.
 *
 * Public API
 * ----------
 *   const explore = createExploration({ world, placements, seed, storage });
 *   explore.update(dt, x, y, z, started);
 *   const events = explore.drainEvents(); // discovery, moment, route-*, ...
 *   explore.setRoute(fromId, toId) / explore.clearRoute()
 *   explore.addAnnotation({ x, z, name }) / rename / remove
 *   explore.addPostcard({ image, caption, x, y, z }) / remove
 *   explore.setBloomRun(true|false)
 *   explore.completion(), explore.entries(), explore.isExplored(x, z),
 *   explore.stats(), explore.save(), explore.reset()
 *
 * World contract (terrain2.js): heightAt(x,z), regionAt(x,z)->{index,id,name},
 * heroPeaks[{id,x,z,height,radius,summit}], lakes[{x,z,rx,rz}], summit,
 * WATER_LEVEL, WORLD_RADIUS, FLIGHT_CEILING.
 *
 * Placements contract (placement2.js output mapped): shrines[{id,name,kind,
 * x,y?,z,radius?,vertical?,secret?,routeHub?}], hamlets[{id,name,x,z,radius?}],
 * flyingHouses[], routes[{id,from,to,name,note}].
 */

import { hash01, mulberry32, clamp } from "./world.js";

export const EXPLORE_STORAGE_KEY = "lumen-drift:explore2:v1";
export const EXPLORE_CELL = 64;
export const EXPLORE_REACH = 2;

export const DISCOVERY_PAYOUTS = Object.freeze({
  region: Object.freeze({ light: 6, lore: 2, xp: 10 }),
  landmark: Object.freeze({ light: 10, lore: 1, xp: 15 }),
  vista: Object.freeze({ light: 8, lore: 2, xp: 20 }),
  shrine: Object.freeze({ light: 12, lore: 1, xp: 15 }),
  hidden: Object.freeze({ light: 15, lore: 3, xp: 25 }),
  vertical: Object.freeze({ light: 24, lore: 4, xp: 45 }),
});

export const ROUTE_BASE_PAYOUT = Object.freeze({ light: 20, lore: 2, xp: 25 });
export const BLOOM_STORM = Object.freeze({ period: 22, warn: 6, gust: 1.2 });
export const BLOOM_CHAPTER_PAYOUT = Object.freeze({ light: 12, lore: 1, xp: 15 });

export const ATLAS_TYPES = ["region", "landmark", "vista", "shrine", "hidden"];

const TAU = Math.PI * 2;
const MAX_ANNOTATIONS = 24;
const MAX_POSTCARDS = 8;
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

const PEAK_PREFIX = ["Aurel", "Vesper", "Morrow", "Cinder", "Sable", "Lumen", "Thorn", "Kestrel", "Umber", "Pell", "Zephyr", "Halcyon"];
const PEAK_SUFFIX = ["Spire", "Massif", "Mesa", "Horn", "Needle", "Dome", "Tor", "Crown"];
const LAKE_PREFIX = ["Mirror", "Glass", "Dusk", "Silver", "Still", "Pale", "Hushed"];
const LAKE_SUFFIX = ["Tarn", "Mere", "Pool", "Basin", "Reach"];
const VISTA_NAMES = [
  "Dawn Saddle", "Crow's Rest", "Cloudstep Ledge", "Ember Overlook", "Glasswater View",
  "Windward Shelf", "Amber Terrace", "Starfall Rim", "Hushfall Balcony", "Mistline Seat",
  "Sunward Notch", "Echo Balcony",
];
const HIDDEN_NAMES = [
  "Glowmoss Hollow", "Echo Grotto", "Starfall Nook", "Mistroot Warren",
  "Lanternroot Cave", "Whisper Pocket", "Fernlight Alcove",
];
const HIDDEN_LORE = [
  "A pocket of light tucked where the hills fold.",
  "The walls hum softly when the ship drifts close.",
  "A quiet treasure that only rewards a closer look.",
  "Cold air, warm glow; someone once sheltered here.",
];
const VISTA_LORE = [
  "The valley opens beneath you and every ridge reads at once.",
  "From here the rivers are threads and the far peaks are ink.",
  "A long view worth stopping the ship for. Nothing asks you to leave.",
  "The horizon leans back; a good place to pick your own next goal.",
];
const SUMMIT_LORE = "Above the cloud line the whole valley is a map you can still choose to read.";

function clonePayout(p) {
  return { light: p.light | 0, lore: p.lore | 0, xp: p.xp | 0 };
}

function compass8(x, z) {
  const angle = Math.atan2(x, -z);
  const idx = Math.round(((angle + TAU) % TAU) / (TAU / 8)) % 8;
  return COMPASS[idx];
}

function pickFrom(list, salt, seed, n) {
  return list[Math.floor(hash01(n, salt, 0, seed) * list.length) % list.length];
}

function makeUnique(used, name) {
  if (!used.has(name)) { used.add(name); return name; }
  for (let i = 2; i < 100; i++) {
    const candidate = name + " " + i;
    if (!used.has(candidate)) { used.add(candidate); return candidate; }
  }
  used.add(name);
  return name;
}

function sanitizeStorage(options) {
  if (options && options.storage !== undefined) return options.storage;
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) return globalThis.localStorage;
  } catch (err) {
    // Private mode / blocked storage: stay session-only.
  }
  return null;
}

function storageGet(storage, key) {
  try { return storage ? storage.getItem(key) : null; } catch (err) { return null; }
}
function storageSet(storage, key, value) {
  try {
    if (!storage) return false;
    if (value == null) storage.removeItem(key);
    else storage.setItem(key, value);
    return true;
  } catch (err) {
    return false;
  }
}

function regionAnchors(world, seed) {
  const step = 120;
  const buckets = [];
  for (let i = 0; i < 4; i++) buckets.push({ count: 0, sx: 0, sz: 0, points: [] });
  const water = typeof world.WATER_LEVEL === "number" ? world.WATER_LEVEL : 2;
  for (let x = -1080; x <= 1080; x += step) {
    for (let z = -1080; z <= 1080; z += step) {
      if (Math.hypot(x, z) > 1080) continue;
      const info = world.regionAt(x, z);
      if (!info || info.index < 0 || info.index > 3) continue;
      const b = buckets[info.index];
      b.count++; b.sx += x; b.sz += z;
      if (world.heightAt(x, z) > water + 1.5) b.points.push({ x, z });
    }
  }
  const anchors = [];
  for (let i = 0; i < 4; i++) {
    const b = buckets[i];
    if (!b.count) { anchors.push({ index: i, x: 0, z: 0, count: 0 }); continue; }
    const cx = b.sx / b.count, cz = b.sz / b.count;
    let best = null, bestD = Infinity;
    const pool = b.points.length ? b.points : null;
    if (pool) {
      for (const p of pool) {
        const d = Math.hypot(p.x - cx, p.z - cz);
        if (d < bestD) { bestD = d; best = p; }
      }
    }
    const x = best ? best.x : cx;
    const z = best ? best.z : cz;
    anchors.push({ index: i, x, z, count: b.count });
  }
  return anchors;
}

/**
 * Build the deterministic atlas descriptors from world + placements.
 * Exported so tests and LD-052 can inspect the atlas without state.
 */
export function buildAtlas(world, placements = {}, seed = 20261218) {
  const used = new Set();
  const entries = [];
  const byId = new Map();
  const water = typeof world.WATER_LEVEL === "number" ? world.WATER_LEVEL : 2;

  function add(entry) {
    if (!entry.id || byId.has(entry.id)) return;
    entry.discovered = false;
    entries.push(entry);
    byId.set(entry.id, entry);
  }

  // ---------- Regions ----------
  const anchors = regionAnchors(world, seed);
  const regionEntryByIndex = new Map();
  for (const a of anchors) {
    const sample = world.regionAt(a.x, a.z);
    const id = "region:" + (sample && sample.id ? sample.id : "r" + a.index);
    const name = sample && sample.name ? sample.name : "Region " + (a.index + 1);
    const entry = {
      id,
      type: "region",
      regionIndex: a.index,
      regionId: sample ? sample.id : null,
      name,
      placeholder: "Uncharted Lands · " + compass8(a.x, a.z),
      displayName: "Uncharted Lands · " + compass8(a.x, a.z),
      clue: "A broad country you have not flown into yet.",
      lore: "You set foot in " + name + "; its ridges and rivers join the atlas.",
      x: a.x,
      z: a.z,
      y: world.heightAt(a.x, a.z),
      radius: 0,
      verticalTolerance: Infinity,
      vertical: false,
      secret: false,
      routeHub: false,
      tags: ["region"],
      payout: clonePayout(DISCOVERY_PAYOUTS.region),
      moment: null,
    };
    add(entry);
    regionEntryByIndex.set(a.index, entry);
  }

  // ---------- Landmark: hero peaks ----------
  const peaks = Array.isArray(world.heroPeaks) ? world.heroPeaks : [];
  for (let i = 0; i < peaks.length; i++) {
    const p = peaks[i];
    const prefix = pickFrom(PEAK_PREFIX, 301, seed, i);
    const suffix = p.summit ? "Crown" : pickFrom(PEAK_SUFFIX, 302, seed, i);
    const name = makeUnique(used, prefix + " " + suffix);
    const radius = clamp((Number(p.radius) || 140) * 0.46, 58, 88);
    const region = world.regionAt(p.x, p.z);
    add({
      id: "peak:" + (p.id === undefined ? i : p.id),
      type: "landmark",
      kind: p.summit ? "summit-peak" : "peak",
      name,
      placeholder: "Unnamed Peak · " + compass8(p.x, p.z),
      displayName: "Unnamed Peak · " + compass8(p.x, p.z),
      clue: "A tall silhouette on the horizon.",
      lore: name + " rises over the " + (region && region.name ? region.name : "valley") + ".",
      x: p.x,
      z: p.z,
      y: world.heightAt(p.x, p.z),
      radius,
      verticalTolerance: radius + 28,
      vertical: false,
      secret: false,
      routeHub: false,
      tags: p.summit ? ["landmark", "summit-peak"] : ["landmark"],
      payout: clonePayout(DISCOVERY_PAYOUTS.landmark),
      moment: null,
      regionId: region ? region.id : null,
    });
  }

  // ---------- Landmark: lakes ----------
  const lakes = Array.isArray(world.lakes) ? world.lakes : [];
  for (let i = 0; i < lakes.length; i++) {
    const L = lakes[i];
    const name = makeUnique(used, pickFrom(LAKE_PREFIX, 311, seed, i) + " " + pickFrom(LAKE_SUFFIX, 312, seed, i));
    const radius = Math.max(L.rx || 60, L.rz || 50) * 0.55 + 18;
    add({
      id: "lake:" + (L.id === undefined ? i : L.id),
      type: "landmark",
      kind: "lake",
      name,
      placeholder: "Unmarked Lake · " + compass8(L.x, L.z),
      displayName: "Unmarked Lake · " + compass8(L.x, L.z),
      clue: "A glint of water between ridges.",
      lore: name + " holds the sky still between the ridges.",
      x: L.x,
      z: L.z,
      y: water,
      radius,
      verticalTolerance: 42,
      vertical: false,
      secret: false,
      routeHub: false,
      tags: ["landmark", "water"],
      payout: clonePayout(DISCOVERY_PAYOUTS.landmark),
      moment: null,
    });
  }

  // ---------- Landmark: settlements (hamlets) ----------
  const hamlets = Array.isArray(placements.hamlets) ? placements.hamlets : [];
  for (let i = 0; i < hamlets.length; i++) {
    const h = hamlets[i];
    const name = h.name || "Hamlet " + (i + 1);
    add({
      id: h.id || "hamlet:" + i,
      type: "landmark",
      kind: "hamlet",
      name,
      placeholder: "Smoke on the hillside · " + compass8(h.x, h.z),
      displayName: "Smoke on the hillside · " + compass8(h.x, h.z),
      clue: "A few roofs terraced into a quiet bench.",
      lore: name + " keeps its lanterns lit for anyone who drifts by.",
      x: h.x,
      z: h.z,
      y: typeof h.y === "number" ? h.y : world.heightAt(h.x, h.z),
      radius: Number.isFinite(h.radius) ? h.radius : 46,
      verticalTolerance: 44,
      vertical: false,
      secret: false,
      routeHub: false,
      tags: ["landmark", "settlement"],
      payout: clonePayout(DISCOVERY_PAYOUTS.landmark),
      moment: null,
    });
  }

  // ---------- Vistas: peak shoulders ----------
  const vistaPeaks = peaks
    .slice()
    .sort((a, b) => (b.summit ? 1 : 0) - (a.summit ? 1 : 0) || (b.height || 0) - (a.height || 0))
    .slice(0, 4);
  for (let i = 0; i < vistaPeaks.length; i++) {
    const p = vistaPeaks[i];
    const baseAng = hash01(i, 1, 61, seed) * TAU;
    let vx = p.x, vz = p.z, vy = world.heightAt(vx, vz);
    for (let tries = 0; tries < 10; tries++) {
      const a = baseAng + tries * 0.72;
      const rr = (Number(p.radius) || 140) * (0.58 + hash01(i, 2, 62, seed) * 0.12);
      vx = p.x + Math.cos(a) * rr;
      vz = p.z + Math.sin(a) * rr;
      vy = world.heightAt(vx, vz);
      if (vy > water + 1.5) break;
    }
    const name = makeUnique(used, pickFrom(VISTA_NAMES, 321, seed, i));
    add({
      id: "vista:peak:" + (p.id === undefined ? i : p.id),
      type: "vista",
      kind: "shoulder",
      name,
      placeholder: "Unknown Overlook · " + compass8(vx, vz),
      displayName: "Unknown Overlook · " + compass8(vx, vz),
      clue: "A high ledge with a long view.",
      lore: pickFrom(VISTA_LORE, 331, seed, i),
      x: vx,
      z: vz,
      y: vy + 6,
      radius: 34,
      verticalTolerance: 44,
      vertical: false,
      secret: false,
      routeHub: false,
      tags: ["vista"],
      payout: clonePayout(DISCOVERY_PAYOUTS.vista),
      moment: "vista",
    });
  }

  // ---------- Vistas: lake overlooks ----------
  for (let i = 0; i < Math.min(2, lakes.length); i++) {
    const L = lakes[i];
    const a = hash01(i, 5, 65, seed) * TAU;
    let dist = Math.max(L.rx || 60, L.rz || 50) + 30;
    let vx = L.x + Math.cos(a) * dist;
    let vz = L.z + Math.sin(a) * dist;
    let vy = world.heightAt(vx, vz);
    for (let tries = 0; tries < 6 && vy <= water + 1.2; tries++) {
      dist += 22;
      vx = L.x + Math.cos(a) * dist;
      vz = L.z + Math.sin(a) * dist;
      vy = world.heightAt(vx, vz);
    }
    const name = makeUnique(used, pickFrom(VISTA_NAMES, 322, seed, i + 5));
    add({
      id: "vista:lake:" + (L.id === undefined ? i : L.id),
      type: "vista",
      kind: "lake-overlook",
      name,
      placeholder: "Unknown Overlook · " + compass8(vx, vz),
      displayName: "Unknown Overlook · " + compass8(vx, vz),
      clue: "Still water below a wide shelf.",
      lore: pickFrom(VISTA_LORE, 332, seed, i + 5),
      x: vx,
      z: vz,
      y: vy + 6,
      radius: 34,
      verticalTolerance: 44,
      vertical: false,
      secret: false,
      routeHub: false,
      tags: ["vista"],
      payout: clonePayout(DISCOVERY_PAYOUTS.vista),
      moment: "vista",
    });
  }

  // ---------- Shrines (route hubs) + vertical secrets from placements ----------
  const shrineList = Array.isArray(placements.shrines) ? placements.shrines.slice() : [];
  if (placements.skyDock && !shrineList.some((s) => s.id === placements.skyDock.id)) {
    shrineList.push(placements.skyDock);
  }
  for (let i = 0; i < shrineList.length; i++) {
    const s = shrineList[i];
    const isDock = s.kind === "sky-dock";
    const vertical = !!(s.vertical || s.secret || s.kind === "summit-shrine" || isDock);
    const y = typeof s.y === "number" ? s.y : world.heightAt(s.x, s.z);
    const radius = Number.isFinite(s.radius) ? s.radius : (vertical ? 42 : 40);
    const name = makeUnique(used, s.name || (isDock ? "Sky-Harbour Dock" : "Beacon Shrine " + (i + 1)));
    const payout = vertical ? DISCOVERY_PAYOUTS.vertical : DISCOVERY_PAYOUTS.shrine;
    const placeholder = isDock
      ? "Mooring lights in the sky · " + compass8(s.x, s.z)
      : vertical
        ? "A glint atop the massif · " + compass8(s.x, s.z)
        : "Beacon glow · " + compass8(s.x, s.z);
    add({
      id: s.id || "shrine:" + i,
      type: isDock ? "hidden" : "shrine",
      kind: s.kind || (vertical ? "summit-shrine" : "beacon"),
      name,
      placeholder,
      displayName: placeholder,
      clue: isDock
        ? "Something hangs high beside the summit; climbing might reach it."
        : vertical
          ? "A light above the cloud line, past the ridge."
          : "A warm spark low in the landscape.",
      lore: vertical
        ? SUMMIT_LORE
        : name + " waits on its vista shoulder for anyone who chooses to stop.",
      x: s.x,
      z: s.z,
      y,
      radius,
      verticalTolerance: vertical ? radius + 16 : radius + 22,
      vertical,
      secret: vertical,
      routeHub: s.routeHub !== false,
      tags: [
        isDock ? "dock" : "shrine",
        ...(vertical ? ["vertical", "secret"] : []),
        ...(s.routeHub !== false ? ["routeHub"] : []),
      ],
      payout: clonePayout(payout),
      moment: vertical ? "summit" : null,
      groundY: typeof s.groundY === "number" ? s.groundY : undefined,
    });
  }

  // ---------- Hidden ground places (worth a detour; small radius) ----------
  const groundHiddens = 3;
  let madeHidden = 0;
  for (let i = 0; i < 12 && madeHidden < groundHiddens; i++) {
    const a = hash01(i, 6, 71, seed) * TAU;
    const d = 300 + hash01(i, 7, 72, seed) * 520;
    let x = Math.cos(a) * d;
    let z = Math.sin(a) * d;
    if (Math.hypot(x, z) > 960) continue;
    let y = world.heightAt(x, z);
    if (y <= water + 1.2) continue;
    let clear = true;
    for (const e of entries) {
      if (e.type === "region") continue;
      if (Math.hypot(e.x - x, e.z - z) < 110) { clear = false; break; }
    }
    if (!clear) continue;
    const name = makeUnique(used, pickFrom(HIDDEN_NAMES, 341, seed, i));
    add({
      id: "hidden:ground:" + madeHidden,
      type: "hidden",
      kind: "hollow",
      name,
      placeholder: "Faint Glimmer · " + compass8(x, z),
      displayName: "Faint Glimmer · " + compass8(x, z),
      clue: "Something glows where the ground folds.",
      lore: pickFrom(HIDDEN_LORE, 342, seed, i),
      x, z, y,
      radius: 28,
      verticalTolerance: 26,
      vertical: false,
      secret: true,
      routeHub: false,
      tags: ["hidden", "secret"],
      payout: clonePayout(DISCOVERY_PAYOUTS.hidden),
      moment: null,
    });
    madeHidden++;
  }

  return { entries, byId, regionEntryByIndex };
}

export function createExploration(options = {}) {
  const world = options.world;
  if (!world || typeof world.heightAt !== "function" || typeof world.regionAt !== "function") {
    throw new Error("createExploration requires a world with heightAt(x,z) and regionAt(x,z)");
  }
  const placements = options.placements || {};
  const seed = (options.seed === undefined ? (world.seed === undefined ? 20261218 : world.seed) : options.seed) >>> 0;
  const storage = sanitizeStorage(options);
  const storageKey = options.storageKey || EXPLORE_STORAGE_KEY;

  const atlas = buildAtlas(world, placements, seed);
  const entries = atlas.entries;
  const byId = atlas.byId;
  const regionEntryByIndex = atlas.regionEntryByIndex;

  const discovered = new Set();
  const explored = new Set();
  const events = [];

  const currencies = { light: 0, lore: 0, xp: 0 };
  const annotations = [];
  let nextAnnotationId = 1;
  const postcards = [];
  let nextPostcardId = 1;
  const routeHistory = [];
  let activeRoute = null;
  let lastRegion = null;
  let time = 0;
  let lastX = 0, lastY = 0, lastZ = 0;

  const bloomHubs = entries.filter((e) => e.routeHub).map((e) => e.id);
  const bloomChapters = [];
  for (let i = 0; i < bloomHubs.length; i += 3) bloomChapters.push(bloomHubs.slice(i, i + 3));
  const bloom = {
    enabled: false,
    stormClock: 0,
    lastGustCycle: -1,
    phase: "calm",
    toGust: BLOOM_STORM.period - BLOOM_STORM.gust,
    chapter: 0,
    lit: new Set(),
    blooms: 0,
  };

  function addPayout(p) {
    currencies.light += p.light | 0;
    currencies.lore += p.lore | 0;
    currencies.xp += p.xp | 0;
  }

  function cellKey(cx, cz) { return cx + "," + cz; }
  function cellOf(x, z) {
    return { cx: Math.round(x / EXPLORE_CELL), cz: Math.round(z / EXPLORE_CELL) };
  }
  function markExplored(x, z) {
    const { cx, cz } = cellOf(x, z);
    for (let dz = -EXPLORE_REACH; dz <= EXPLORE_REACH; dz++) {
      for (let dx = -EXPLORE_REACH; dx <= EXPLORE_REACH; dx++) {
        if (dx * dx + dz * dz > EXPLORE_REACH * EXPLORE_REACH + 1) continue;
        explored.add(cellKey(cx + dx, cz + dz));
      }
    }
  }
  function isExplored(x, z) {
    const { cx, cz } = cellOf(x, z);
    return explored.has(cellKey(cx, cz));
  }
  function exploredCells() {
    const out = [];
    for (const key of explored) {
      const parts = key.split(",");
      out.push({ cx: Number(parts[0]), cz: Number(parts[1]) });
    }
    return out;
  }

  function completion() {
    const byType = {};
    for (const t of ATLAS_TYPES) byType[t] = { found: 0, total: 0 };
    for (const e of entries) {
      const bucket = byType[e.type] || (byType[e.type] = { found: 0, total: 0 });
      bucket.total++;
      if (discovered.has(e.id)) bucket.found++;
    }
    const total = entries.length;
    const found = discovered.size;
    return {
      found,
      total,
      percent: total ? Math.round((found / total) * 100) : 0,
      byType,
    };
  }

  function viewEntry(e) {
    const isFound = discovered.has(e.id);
    return {
      id: e.id,
      type: e.type,
      kind: e.kind || null,
      name: e.name,
      placeholder: e.placeholder,
      displayName: isFound ? e.name : e.placeholder,
      clue: e.clue,
      lore: e.lore,
      x: e.x,
      y: e.y,
      z: e.z,
      radius: e.radius,
      vertical: !!e.vertical,
      secret: !!e.secret,
      routeHub: !!e.routeHub,
      tags: e.tags ? e.tags.slice() : [],
      payout: clonePayout(e.payout),
      moment: e.moment || null,
      regionIndex: e.regionIndex === undefined ? null : e.regionIndex,
      regionId: e.regionId || null,
      discovered: isFound,
    };
  }

  function save() {
    if (!storage) return false;
    const payload = {
      v: 1,
      seed,
      discovered: Array.from(discovered),
      explored: Array.from(explored),
      currencies: clonePayout(currencies),
      annotations: annotations.map((a) => ({ ...a })),
      postcards: postcards.map((p) => ({ ...p })),
    };
    const ok = storageSet(storage, storageKey, JSON.stringify(payload));
    if (ok) return true;
    // Storage may be full (large postcard images): retry without the pixels.
    try {
      payload.postcards = payload.postcards.map((p) => ({ ...p, image: null }));
      return storageSet(storage, storageKey, JSON.stringify(payload));
    } catch (err) {
      return false;
    }
  }

  function load() {
    const raw = storageGet(storage, storageKey);
    if (!raw) return false;
    try {
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") return false;
      if (data.seed !== undefined && (data.seed >>> 0) !== seed) return false;
      if (Array.isArray(data.discovered)) {
        for (const id of data.discovered) if (typeof id === "string" && byId.has(id)) discovered.add(id);
      }
      if (Array.isArray(data.explored)) {
        for (const key of data.explored) {
          if (typeof key === "string" && /^-?\d+,-?\d+$/.test(key)) explored.add(key);
        }
      }
      if (data.currencies && typeof data.currencies === "object") {
        currencies.light = Math.max(0, Number(data.currencies.light) || 0);
        currencies.lore = Math.max(0, Number(data.currencies.lore) || 0);
        currencies.xp = Math.max(0, Number(data.currencies.xp) || 0);
      }
      if (Array.isArray(data.annotations)) {
        for (const a of data.annotations) {
          if (!a || !Number.isFinite(Number(a.x)) || !Number.isFinite(Number(a.z))) continue;
          if (annotations.length >= MAX_ANNOTATIONS) break;
          const id = typeof a.id === "string" ? a.id : "waypoint:" + nextAnnotationId++;
          const m = /^waypoint:(\d+)$/.exec(id);
          if (m) nextAnnotationId = Math.max(nextAnnotationId, Number(m[1]) + 1);
          annotations.push({
            id,
            x: Number(a.x),
            z: Number(a.z),
            y: Number.isFinite(Number(a.y)) ? Number(a.y) : world.heightAt(Number(a.x), Number(a.z)),
            name: typeof a.name === "string" && a.name.trim() ? a.name.trim().slice(0, 48) : "Waypoint",
            note: typeof a.note === "string" ? a.note.slice(0, 120) : "",
            createdAt: Number(a.createdAt) || 0,
          });
        }
      }
      if (Array.isArray(data.postcards)) {
        for (const p of data.postcards) {
          if (!p || typeof p !== "object") continue;
          if (postcards.length >= MAX_POSTCARDS) break;
          const id = typeof p.id === "string" ? p.id : "postcard:" + nextPostcardId++;
          const m = /^postcard:(\d+)$/.exec(id);
          if (m) nextPostcardId = Math.max(nextPostcardId, Number(m[1]) + 1);
          postcards.push({
            id,
            image: typeof p.image === "string" ? p.image : null,
            title: typeof p.title === "string" ? p.title.slice(0, 80) : "Postcard",
            caption: typeof p.caption === "string" ? p.caption.slice(0, 160) : "",
            place: typeof p.place === "string" ? p.place.slice(0, 80) : "Lumen Drift",
            x: Number(p.x) || 0,
            y: Number(p.y) || 0,
            z: Number(p.z) || 0,
            createdAt: Number(p.createdAt) || 0,
            completion: Number.isFinite(Number(p.completion)) ? Number(p.completion) : 0,
          });
        }
      }
      return discovered.size > 0 || explored.size > 0 || currencies.light > 0 || currencies.lore > 0 || currencies.xp > 0;
    } catch (err) {
      return false;
    }
  }

  function discoverEntry(entry, source) {
    if (!entry || discovered.has(entry.id)) return false;
    discovered.add(entry.id);
    const payout = clonePayout(entry.payout);
    addPayout(payout);
    const comp = completion();
    events.push({
      kind: "discovery",
      id: entry.id,
      entryType: entry.type,
      source: source || entry.type,
      name: entry.name,
      placeholder: entry.placeholder,
      payout,
      x: entry.x,
      y: entry.y,
      z: entry.z,
      vertical: !!entry.vertical,
      secret: !!entry.secret,
      moment: entry.moment || null,
      completion: comp.percent,
    });
    if (entry.moment) {
      events.push({
        kind: "moment",
        moment: entry.moment,
        id: entry.id,
        name: entry.name,
        lore: entry.lore,
        payout,
        x: entry.x,
        y: entry.y,
        z: entry.z,
      });
    }
    save();
    return true;
  }

  // ---------- Route payout ----------
  function routePayout(from, to) {
    const dist = Math.hypot(to.x - from.x, to.z - from.z);
    const steps = Math.round(dist / 60);
    return {
      light: ROUTE_BASE_PAYOUT.light + steps * 5,
      lore: ROUTE_BASE_PAYOUT.lore,
      xp: ROUTE_BASE_PAYOUT.xp + steps * 6,
    };
  }

  function routeInfo(x = lastX, y = lastY, z = lastZ) {
    if (!activeRoute) return null;
    const from = byId.get(activeRoute.from);
    const to = byId.get(activeRoute.to);
    if (!from || !to) return null;
    return {
      from: from.id,
      to: to.id,
      fromName: from.name,
      toName: to.name,
      suggestedId: activeRoute.suggestedId || null,
      distance: Math.hypot(to.x - x, to.z - z),
      dy: (to.y || 0) - y,
      target: { x: to.x, y: to.y, z: to.z, radius: to.radius, vertical: !!to.vertical },
      payout: routePayout(from, to),
    };
  }

  function suggestedRoutes() {
    const list = Array.isArray(placements.routes) ? placements.routes : [];
    return list
      .filter((r) => r && byId.has(r.from) && byId.has(r.to))
      .map((r) => {
        const from = byId.get(r.from), to = byId.get(r.to);
        return {
          id: r.id || (r.from + ">" + r.to),
          from: r.from,
          to: r.to,
          fromName: from.name,
          toName: to.name,
          name: r.name || (from.name + " → " + to.name),
          note: r.note || "",
          available: discovered.has(r.from) && discovered.has(r.to),
          active: !!activeRoute && activeRoute.from === r.from && activeRoute.to === r.to,
          payout: routePayout(from, to),
        };
      });
  }

  function setRoute(fromId, toId, suggestedId) {
    const from = byId.get(fromId);
    const to = byId.get(toId);
    if (!from || !to || !from.routeHub || !to.routeHub) return { ok: false, reason: "not-hub" };
    if (fromId === toId) return { ok: false, reason: "same-hub" };
    if (!discovered.has(fromId) || !discovered.has(toId)) return { ok: false, reason: "undiscovered" };
    const match = (Array.isArray(placements.routes) ? placements.routes : [])
      .find((r) => r && r.from === fromId && r.to === toId);
    activeRoute = {
      from: fromId,
      to: toId,
      suggestedId: suggestedId || (match ? (match.id || (match.from + ">" + match.to)) : null),
      chartedAt: time,
    };
    events.push({ kind: "route-charted", from: fromId, to: toId, toName: to.name });
    return { ok: true, route: routeInfo(lastX, lastY, lastZ) };
  }

  function chartSuggestedRoute(routeId) {
    const list = Array.isArray(placements.routes) ? placements.routes : [];
    const r = list.find((item) => item && (item.id || (item.from + ">" + item.to)) === routeId);
    if (!r) return { ok: false, reason: "unknown-route" };
    return setRoute(r.from, r.to, routeId);
  }

  function clearRoute() {
    if (!activeRoute) return false;
    const old = activeRoute;
    activeRoute = null;
    events.push({ kind: "route-cleared", from: old.from, to: old.to });
    return true;
  }

  function deliverRoute(to) {
    const route = activeRoute;
    if (!route) return false;
    const from = byId.get(route.from);
    activeRoute = null;
    const payout = routePayout(from, to);
    addPayout(payout);
    routeHistory.push({ from: route.from, to: to.id, at: time });
    events.push({
      kind: "route-delivered",
      from: route.from,
      to: to.id,
      name: to.name,
      payout,
      x: to.x,
      y: to.y,
      z: to.z,
    });
    if (bloom.enabled) bloomOnDelivered(to);
    save();
    return true;
  }

  // ---------- Optional Bloom Run mode ----------
  function stormPhase() {
    const period = BLOOM_STORM.period;
    const cycle = Math.floor(bloom.stormClock / period);
    const t = bloom.stormClock - cycle * period;
    const gustAt = period - BLOOM_STORM.gust;
    if (t >= gustAt) return { phase: "gust", toGust: 0, cycle };
    return {
      phase: t >= gustAt - BLOOM_STORM.warn ? "warn" : "calm",
      toGust: gustAt - t,
      cycle,
    };
  }

  function bloomOnDelivered(to) {
    if (!to || !to.routeHub) return;
    bloom.lit.add(to.id);
    const chapterIds = bloomChapters[bloom.chapter];
    if (!chapterIds) return;
    const done = chapterIds.every((id) => bloom.lit.has(id));
    if (!done) return;
    bloom.blooms += 1;
    const payout = clonePayout(BLOOM_CHAPTER_PAYOUT);
    addPayout(payout);
    events.push({
      kind: "bloom-payout",
      chapter: bloom.chapter,
      name: "Chapter bloomed",
      payout,
      x: to.x,
      y: to.y,
      z: to.z,
    });
    bloom.chapter += 1;
  }

  function setBloomRun(enabled) {
    const next = !!enabled;
    if (bloom.enabled === next) return bloomState();
    bloom.enabled = next;
    bloom.stormClock = 0;
    bloom.lastGustCycle = -1;
    bloom.phase = "calm";
    bloom.toGust = BLOOM_STORM.period - BLOOM_STORM.gust;
    events.push({ kind: "bloom-mode", enabled: next });
    return bloomState();
  }

  function bloomState() {
    const chapterIds = bloomChapters[bloom.chapter] || [];
    return {
      enabled: bloom.enabled,
      phase: bloom.phase,
      toGust: bloom.toGust,
      stormClock: bloom.stormClock,
      chapter: Math.min(bloom.chapter + 1, bloomChapters.length),
      chapterCount: bloomChapters.length,
      target: chapterIds.length,
      lit: chapterIds.filter((id) => bloom.lit.has(id)).length,
      litTotal: bloom.lit.size,
      blooms: bloom.blooms,
      complete: bloom.chapter >= bloomChapters.length,
      payout: clonePayout(BLOOM_CHAPTER_PAYOUT),
      hubs: bloomHubs.slice(),
    };
  }

  // ---------- Annotations / waypoints ----------
  function addAnnotation(input = {}) {
    const x = Number(input.x);
    const z = Number(input.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    if (annotations.length >= MAX_ANNOTATIONS) return null;
    const name = typeof input.name === "string" && input.name.trim()
      ? input.name.trim().slice(0, 48)
      : "Waypoint " + nextAnnotationId;
    const annotation = {
      id: "waypoint:" + nextAnnotationId++,
      x,
      z,
      y: Number.isFinite(Number(input.y)) ? Number(input.y) : world.heightAt(x, z),
      name,
      note: typeof input.note === "string" ? input.note.slice(0, 120) : "",
      createdAt: time,
    };
    annotations.push(annotation);
    events.push({ kind: "annotation-added", annotation: { ...annotation } });
    save();
    return annotation;
  }

  function renameAnnotation(id, name) {
    const a = annotations.find((item) => item.id === id);
    if (!a || typeof name !== "string" || !name.trim()) return false;
    a.name = name.trim().slice(0, 48);
    events.push({ kind: "annotation-renamed", id, name: a.name });
    save();
    return true;
  }

  function removeAnnotation(id) {
    const i = annotations.findIndex((item) => item.id === id);
    if (i < 0) return false;
    annotations.splice(i, 1);
    events.push({ kind: "annotation-removed", id });
    save();
    return true;
  }

  function listAnnotations() {
    return annotations.map((a) => ({ ...a }));
  }

  // ---------- Photo postcards ----------
  function placeLabelAt(x, y, z) {
    let best = null, bestD = Infinity;
    for (const e of entries) {
      if (e.type === "region" || !discovered.has(e.id)) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < bestD) { bestD = d; best = e; }
    }
    if (best && bestD <= 160) return best.name;
    const reg = world.regionAt(x, z);
    if (reg) {
      for (const e of entries) {
        if (e.regionIndex === reg.index && discovered.has(e.id)) return e.name;
      }
    }
    return "Uncharted Lands";
  }

  function addPostcard(input = {}) {
    if (postcards.length >= MAX_POSTCARDS) {
      const dropped = postcards.shift();
      events.push({ kind: "postcard-dropped", id: dropped.id });
    }
    const x = Number.isFinite(Number(input.x)) ? Number(input.x) : lastX;
    const y = Number.isFinite(Number(input.y)) ? Number(input.y) : lastY;
    const z = Number.isFinite(Number(input.z)) ? Number(input.z) : lastZ;
    const place = input.place || placeLabelAt(x, y, z);
    const postcard = {
      id: "postcard:" + nextPostcardId++,
      image: typeof input.image === "string" ? input.image : null,
      title: typeof input.title === "string" && input.title.trim() ? input.title.trim().slice(0, 80) : "Postcard · " + place,
      caption: typeof input.caption === "string" ? input.caption.slice(0, 160) : "",
      place,
      x, y, z,
      createdAt: time,
      completion: completion().percent,
    };
    postcards.push(postcard);
    events.push({ kind: "postcard-added", postcard: { ...postcard } });
    save();
    return postcard;
  }

  function removePostcard(id) {
    const i = postcards.findIndex((p) => p.id === id);
    if (i < 0) return false;
    postcards.splice(i, 1);
    events.push({ kind: "postcard-removed", id });
    save();
    return true;
  }

  function listPostcards() {
    return postcards.map((p) => ({ ...p }));
  }

  // ---------- Per-frame update ----------
  function update(dt, x, y, z, started = true) {
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    if (started) time += step;
    if (!started) return;

    const px = Number.isFinite(x) ? x : 0;
    const py = Number.isFinite(y) ? y : 0;
    const pz = Number.isFinite(z) ? z : 0;
    lastX = px; lastY = py; lastZ = pz;

    markExplored(px, pz);

    const region = world.regionAt(px, pz);
    if (region) {
      lastRegion = { index: region.index, id: region.id, name: region.name };
      const regionEntry = regionEntryByIndex.get(region.index);
      if (regionEntry && !discovered.has(regionEntry.id)) discoverEntry(regionEntry, "region");
    }

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (e.regionIndex !== undefined && e.regionIndex !== null) continue;
      if (discovered.has(e.id)) continue;
      const dx = e.x - px, dz = e.z - pz;
      if (dx * dx + dz * dz > e.radius * e.radius) continue;
      if (Math.abs((e.y || 0) - py) > e.verticalTolerance) continue;
      discoverEntry(e, e.type);
    }

    if (activeRoute) {
      const to = byId.get(activeRoute.to);
      if (to) {
        const dx = to.x - px, dz = to.z - pz;
        const reach = (to.radius || 36) + 12;
        if (dx * dx + dz * dz <= reach * reach &&
            Math.abs((to.y || 0) - py) <= to.verticalTolerance + 10) {
          deliverRoute(to);
        }
      }
    }

    if (bloom.enabled) {
      bloom.stormClock += step;
      const s = stormPhase();
      bloom.phase = s.phase;
      bloom.toGust = s.toGust;
      if (s.phase === "gust" && s.cycle !== bloom.lastGustCycle) {
        bloom.lastGustCycle = s.cycle;
        events.push({ kind: "gust-optional", cycle: s.cycle, x: px, y: py, z: pz });
      }
    }
  }

  function drainEvents() {
    return events.splice(0, events.length);
  }

  function entriesList() {
    return entries.map(viewEntry);
  }

  function has(id) {
    return discovered.has(id);
  }

  function reset() {
    discovered.clear();
    explored.clear();
    currencies.light = 0;
    currencies.lore = 0;
    currencies.xp = 0;
    annotations.length = 0;
    postcards.length = 0;
    routeHistory.length = 0;
    nextAnnotationId = 1;
    nextPostcardId = 1;
    activeRoute = null;
    bloom.enabled = false;
    bloom.stormClock = 0;
    bloom.lastGustCycle = -1;
    bloom.phase = "calm";
    bloom.toGust = BLOOM_STORM.period - BLOOM_STORM.gust;
    bloom.chapter = 0;
    bloom.lit.clear();
    bloom.blooms = 0;
    events.length = 0;
    storageSet(storage, storageKey, null);
  }

  function stats() {
    const route = routeInfo(lastX, lastY, lastZ);
    return {
      seed,
      completion: completion(),
      currencies: clonePayout(currencies),
      region: lastRegion ? {
        index: lastRegion.index,
        id: lastRegion.id,
        name: lastRegion.name,
        known: !!(regionEntryByIndex.get(lastRegion.index) && discovered.has(regionEntryByIndex.get(lastRegion.index).id)),
      } : null,
      exploredCells: explored.size,
      position: { x: lastX, y: lastY, z: lastZ },
      route: route ? {
        from: route.from,
        to: route.to,
        fromName: route.fromName,
        toName: route.toName,
        distance: route.distance,
        dy: route.dy,
        payout: route.payout,
      } : null,
      annotations: annotations.length,
      postcards: postcards.length,
      bloom: bloomState(),
      time,
    };
  }

  const restored = load();

  return {
    restored,
    seed,
    update,
    drainEvents,
    entries: entriesList,
    entry: (id) => (byId.has(id) ? viewEntry(byId.get(id)) : null),
    completion,
    has,
    isExplored,
    exploredCells,
    addAnnotation,
    renameAnnotation,
    removeAnnotation,
    annotations: listAnnotations,
    addPostcard,
    removePostcard,
    postcards: listPostcards,
    setRoute,
    clearRoute,
    chartSuggestedRoute,
    suggestedRoutes,
    routeInfo,
    setBloomRun,
    bloomState,
    save,
    reset,
    stats,
  };
}

export default createExploration;
