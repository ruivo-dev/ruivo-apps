/**
 * online.js - the game-side half of the Lumen Drift backend (LD-008).
 *
 * Wraps the net.js client with the few pieces the game actually needs, all of
 * them optional and all of them degrading to the local game:
 *
 *   - Daily seed: resolve today's world seed from /api/seed/today, cached in
 *     localStorage per UTC day, with world.js DEFAULT_SEED as the offline
 *     fallback. The cache is synchronous, so a reload of the same day boots
 *     instantly with no network.
 *   - Cloud saves: a random profile id plus GET/PUT of the meta save blob.
 *     Pulled once on boot (only when the local save is missing or older);
 *     pushed on a throttle and on page hide. The local blob always wins
 *     offline.
 *   - Leaderboard: fetch the top N for the day's seed and submit a score with
 *     a remembered pilot name.
 *   - Ghost ships: sample the player's path at a low rate (capped), post it at
 *     session end, fetch one ghost for the day and interpolate it for replay.
 *
 * Pure module (no DOM, no Three.js): storage, fetch, clock and random are
 * injected, so scripts/test-net.mjs exercises every path with a mocked fetch.
 */

import { DEFAULT_SEED } from "./world.js";
import { META_KEY } from "./meta.js";
import { createNet, resolveApiBase } from "./net.js";

export const ONLINE_KEYS = Object.freeze({
  seed: "lumen-drift:daily-seed:v1",
  profile: "lumen-drift:profile-id:v1",
  name: "lumen-drift:pilot-name:v1",
  lastRun: "lumen-drift:last-run:v1",
});

export const GHOST_SAMPLE = 0.75;       // seconds between recorded frames
export const GHOST_MAX_FRAMES = 1200;   // stays well under the API's 1500/64KB cap
export const GHOST_MIN_FRAMES = 4;      // shorter runs are not worth posting
export const GHOST_MIN_DISTANCE = 20;   // ...and neither are parked ones
export const SAVE_PUSH_SECONDS = 8;     // cloud-save push throttle
export const NAME_MAX = 24;             // matches the API's name limit
export const LAST_RUN_KEEP_MS = 7 * 24 * 3600 * 1000;

const UINT32_MAX = 0xffffffff;
const PROFILE_ID = /^[A-Za-z0-9_-]{1,64}$/;

// ---------- Small guarded storage helpers ----------

function safeGet(storage, key) {
  try {
    return storage ? storage.getItem(key) : null;
  } catch (err) {
    return null;
  }
}

function safeSet(storage, key, value) {
  try {
    if (storage) storage.setItem(key, value);
  } catch (err) {
    // Private mode / blocked storage: session-only.
  }
}

function safeRemove(storage, key) {
  try {
    if (storage) storage.removeItem(key);
  } catch (err) {
    // Blocked storage: nothing to clear.
  }
}

function readJson(storage, key) {
  const raw = safeGet(storage, key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }
}

function writeJson(storage, key, value) {
  try {
    safeSet(storage, key, JSON.stringify(value));
  } catch (err) {
    // Unserialisable value: drop it rather than crash the loop.
  }
}

// ---------- Pure helpers (exported for tests) ----------

export function utcDay(ms) {
  const date = new Date(typeof ms === "number" ? ms : Date.now());
  if (Number.isNaN(date.getTime())) return new Date().toISOString().slice(0, 10);
  return date.toISOString().slice(0, 10);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "2026-12-18" -> "Dec 18" for the intro line.
export function formatDayLabel(day) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ""));
  if (!match) return "today";
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return "today";
  return month + " " + Number(match[3]);
}

export function cleanName(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, NAME_MAX)
    .trim();
}

export function makeProfileId(cryptoObj, rand) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const random = typeof rand === "function" ? rand : Math.random;
  const bytes = new Uint8Array(20);
  let filled = false;
  try {
    if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
      cryptoObj.getRandomValues(bytes);
      filled = true;
    }
  } catch (err) {
    filled = false;
  }
  let id = "";
  for (let i = 0; i < bytes.length; i++) {
    const n = filled ? bytes[i] : Math.floor(random() * 256);
    id += alphabet[n % alphabet.length];
  }
  return id;
}

function shortestAngle(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function round(value, digits) {
  const factor = Math.pow(10, digits);
  return Math.round(value * factor) / factor;
}

// A ghost is compact JSON: [t, x, y, z, yaw] frames in seconds/world units.
// Accepts a liberal server shape but keeps only monotonic, finite frames.
export function sanitizeGhost(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.frames)) return null;
  const frames = [];
  let lastT = -Infinity;
  for (const frame of raw.frames) {
    if (!Array.isArray(frame) || frame.length < 4) continue;
    const nums = frame.slice(0, 5).map(Number);
    if (!nums.every((n) => Number.isFinite(n))) continue;
    const [t, x, y, z, yaw] = nums;
    if (t < 0 || t < lastT) continue;
    lastT = t;
    frames.push([t, x, y, z, Number.isFinite(yaw) ? yaw : 0]);
    if (frames.length >= 1500) break;
  }
  if (frames.length < 2) return null;
  return {
    name: cleanName(raw.name) || "Wanderer",
    score: Math.max(0, Math.floor(Number(raw.score) || 0)),
    seed: Number.isInteger(raw.seed) ? raw.seed >>> 0 : null,
    frames,
  };
}

// Interpolate a ghost pose at t seconds into its run. `done` is true once the
// recording is over, so the caller can fade the marker out.
export function ghostPose(ghost, t) {
  const frames = ghost && ghost.frames;
  if (!Array.isArray(frames) || frames.length < 2) return null;
  const time = Math.max(0, Number(t) || 0);
  const first = frames[0];
  const last = frames[frames.length - 1];
  if (time <= first[0]) return { x: first[1], y: first[2], z: first[3], yaw: first[4], done: false };
  if (time >= last[0]) return { x: last[1], y: last[2], z: last[3], yaw: last[4], done: true };
  let lo = 0;
  let hi = frames.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (frames[mid][0] <= time) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const span = b[0] - a[0] || 1;
  const k = (time - a[0]) / span;
  return {
    x: a[1] + (b[1] - a[1]) * k,
    y: a[2] + (b[2] - a[2]) * k,
    z: a[3] + (b[3] - a[3]) * k,
    yaw: a[4] + shortestAngle(a[4], b[4]) * k,
    done: false,
  };
}

// ---------- The integration object ----------

export function createOnline(options = {}) {
  const storage = options.storage || null;
  const now = typeof options.now === "function" ? options.now : () => Date.now();
  const search = typeof options.search === "string" ? options.search : "";
  const cryptoObj = options.crypto !== undefined
    ? options.crypto
    : (typeof crypto !== "undefined" ? crypto : null);
  const rand = typeof options.random === "function" ? options.random : Math.random;
  const isOnline = typeof options.isOnline === "function"
    ? options.isOnline
    : () => typeof navigator === "undefined" || navigator.onLine !== false;
  const fallbackSeed = (options.fallbackSeed === undefined ? DEFAULT_SEED : options.fallbackSeed) >>> 0;
  const net = options.net || createNet({
    baseUrl: resolveApiBase({ search, storage }),
    fetch: options.fetch,
    timeoutMs: options.timeoutMs,
  });

  // ---------- Day seed ----------
  let day = { date: utcDay(now()), seed: fallbackSeed, source: "fallback" };

  function cachedDay(localDay) {
    const cached = readJson(storage, ONLINE_KEYS.seed);
    if (!cached || typeof cached !== "object") return null;
    if (cached.day !== localDay) return null;
    if (cached.base && net.baseUrl && cached.base !== net.baseUrl) return null;
    if (!Number.isInteger(cached.seed) || cached.seed < 0 || cached.seed > UINT32_MAX) return null;
    return cached;
  }

  async function resolveDaySeed(opts = {}) {
    const localDay = utcDay(now());
    const cached = cachedDay(localDay);
    if (cached) {
      day = { date: typeof cached.date === "string" ? cached.date : localDay, seed: cached.seed >>> 0, source: "cache" };
      return day;
    }
    if (!net.enabled || !isOnline()) {
      day = { date: localDay, seed: fallbackSeed, source: "fallback" };
      return day;
    }
    const res = await net.seedToday({ timeoutMs: opts.timeoutMs });
    const data = res.ok ? res.data : null;
    if (data && Number.isInteger(data.seed) && data.seed >= 0 && data.seed <= UINT32_MAX) {
      const date = typeof data.date === "string" ? data.date : localDay;
      day = { date, seed: data.seed >>> 0, source: "network" };
      writeJson(storage, ONLINE_KEYS.seed, { day: localDay, date, seed: day.seed, base: net.baseUrl });
      return day;
    }
    day = { date: localDay, seed: fallbackSeed, source: "fallback" };
    return day;
  }

  function dayLabel() {
    return formatDayLabel(day.date);
  }

  function seedHex() {
    return (day.seed >>> 0).toString(16).toUpperCase().padStart(8, "0");
  }

  // ---------- Pilot identity ----------
  let profileId = safeGet(storage, ONLINE_KEYS.profile);
  if (typeof profileId !== "string" || !PROFILE_ID.test(profileId)) {
    profileId = makeProfileId(cryptoObj, rand);
    safeSet(storage, ONLINE_KEYS.profile, profileId);
  }

  let pilotName = cleanName(safeGet(storage, ONLINE_KEYS.name) || "");

  function setPilotName(value) {
    pilotName = cleanName(value);
    if (pilotName) safeSet(storage, ONLINE_KEYS.name, pilotName);
    else safeRemove(storage, ONLINE_KEYS.name);
    return pilotName;
  }

  // ---------- Last run (for the between-runs board) ----------
  let lastRun = readJson(storage, ONLINE_KEYS.lastRun);
  if (!lastRun || typeof lastRun !== "object" || !Number.isFinite(Number(lastRun.score)) ||
      !Number.isFinite(Number(lastRun.at)) || now() - Number(lastRun.at) > LAST_RUN_KEEP_MS) {
    lastRun = null;
  }

  function recordLastRun(score) {
    const value = Math.max(0, Math.floor(Number(score) || 0));
    const alreadyShared = !!(lastRun && lastRun.score === value && lastRun.submitted);
    lastRun = { score: value, seed: day.seed, date: day.date, at: now(), submitted: alreadyShared };
    writeJson(storage, ONLINE_KEYS.lastRun, lastRun);
    return lastRun;
  }

  function markRunSubmitted(score) {
    const value = Math.max(0, Math.floor(Number(score) || 0));
    if (!lastRun || lastRun.score !== value) return;
    lastRun.submitted = true;
    writeJson(storage, ONLINE_KEYS.lastRun, lastRun);
  }

  // ---------- Cloud save ----------
  let meta = null;
  let saveRev = 0;
  let savedRev = 0;
  let saveTimer = SAVE_PUSH_SECONDS;
  let lastPushed = "";
  let pushing = null;

  function attachMeta(api) {
    if (!api || typeof api.exportSave !== "function" || typeof api.importSave !== "function" ||
        typeof api.snapshot !== "function") return false;
    meta = api;
    return true;
  }

  function markSaveDirty() {
    saveRev += 1;
  }

  function savePending() {
    return saveRev !== savedRev;
  }

  async function pullSave() {
    if (!meta) return { ok: false, imported: false, reason: "no-meta" };
    if (!net.enabled || !isOnline()) return { ok: false, imported: false, reason: "offline" };
    const res = await net.getSave(profileId);
    if (!res.ok || !res.data || typeof res.data !== "object" || Array.isArray(res.data)) {
      return { ok: false, imported: false, reason: res.error || "http" };
    }
    const blob = res.data;
    let localSnap = {};
    try {
      localSnap = meta.snapshot() || {};
    } catch (err) {
      localSnap = {};
    }
    const remoteAt = Math.max(Number(res.updatedAt) || 0, Number(blob.updatedAt) || 0);
    const localAt = Number(localSnap.updatedAt) || 0;
    const hasLocal = safeGet(storage, META_KEY) !== null;
    if (!hasLocal || remoteAt > localAt) {
      try {
        meta.importSave(blob);
      } catch (err) {
        return { ok: false, imported: false, reason: "import-failed" };
      }
      return { ok: true, imported: true, updatedAt: remoteAt };
    }
    return { ok: true, imported: false, updatedAt: remoteAt };
  }

  function flushSave(opts = {}) {
    if (!meta || !net.enabled || !isOnline() || !savePending()) {
      return Promise.resolve({ ok: false, skipped: true });
    }
    if (pushing) return pushing;
    const rev = saveRev;
    let blob;
    try {
      blob = { ...meta.exportSave(), profileId };
    } catch (err) {
      return Promise.resolve({ ok: false, skipped: true });
    }
    const payload = JSON.stringify(blob);
    if (payload === lastPushed) {
      savedRev = rev;
      return Promise.resolve({ ok: true, unchanged: true });
    }
    pushing = net.putSave(profileId, blob, { keepalive: !!opts.keepalive }).then((res) => {
      if (res.ok) {
        savedRev = rev;
        lastPushed = payload;
      }
      pushing = null;
      return res;
    }, () => {
      pushing = null;
      return { ok: false, status: 0, error: "offline", data: null };
    });
    return pushing;
  }

  // Frame tick: push the save on a throttle, never on every change.
  function update(dt) {
    if (!savePending()) {
      saveTimer = SAVE_PUSH_SECONDS;
      return;
    }
    saveTimer -= Number(dt) || 0;
    if (saveTimer <= 0) {
      saveTimer = SAVE_PUSH_SECONDS;
      flushSave();
    }
  }

  // ---------- Leaderboard ----------
  async function fetchLeaderboard(opts = {}) {
    const limit = Math.max(1, Math.min(100, Math.floor(Number(opts.limit) || 5)));
    if (!net.enabled || !isOnline()) return { ok: false, entries: [], reason: "offline" };
    const res = await net.leaderboard({ limit, seed: day.seed });
    if (!res.ok || !res.data || !Array.isArray(res.data.entries)) {
      return { ok: false, entries: [], reason: res.error || "bad-response" };
    }
    const entries = [];
    for (const raw of res.data.entries) {
      if (!raw || typeof raw !== "object") continue;
      entries.push({
        name: cleanName(raw.name) || "Pilot",
        score: Math.max(0, Math.floor(Number(raw.score) || 0)),
        seed: Number.isInteger(raw.seed) ? raw.seed >>> 0 : day.seed,
      });
      if (entries.length >= limit) break;
    }
    return { ok: true, entries };
  }

  async function submitScore(opts = {}) {
    const name = cleanName(opts.name === undefined ? pilotName : opts.name);
    const score = Math.max(0, Math.floor(Number(opts.score) || 0));
    if (!name) return { ok: false, reason: "no-name" };
    if (!net.enabled || !isOnline()) return { ok: false, reason: "offline" };
    const seed = Number.isInteger(opts.seed) ? (opts.seed >>> 0) : day.seed;
    const res = await net.submitScore({ name, score, seed }, { keepalive: !!opts.keepalive });
    if (res.ok) markRunSubmitted(score);
    return res;
  }

  // ---------- Ghost ships ----------
  let ghost = null;
  let frames = [];
  let runSeconds = 0;
  let runSample = 0;
  let runDistance = 0;
  let lastPoint = null;
  let runActive = false;
  let postedFrames = 0;

  function beginRun() {
    frames = [];
    runSeconds = 0;
    runSample = 0;
    runDistance = 0;
    lastPoint = null;
    runActive = true;
    postedFrames = 0;
  }

  // Called when a hidden tab becomes visible again: recording continues, and
  // the next flush may post the longer path.
  function resumeRun() {
    runActive = true;
  }

  function recordGhost(dt, x, y, z, yaw) {
    if (!runActive || frames.length >= GHOST_MAX_FRAMES) return;
    const step = Math.max(0, Number(dt) || 0);
    runSeconds += step;
    const px = Number(x) || 0;
    const py = Number(y) || 0;
    const pz = Number(z) || 0;
    const pyaw = Number(yaw) || 0;
    if (lastPoint) runDistance += Math.hypot(px - lastPoint.x, pz - lastPoint.z);
    lastPoint = { x: px, z: pz };
    runSample += step;
    if (frames.length === 0 || runSample >= GHOST_SAMPLE) {
      runSample = 0;
      frames.push([round(runSeconds, 1), round(px, 1), round(py, 1), round(pz, 1), round(pyaw, 2)]);
    }
  }

  async function postGhost(opts = {}) {
    if (frames.length < GHOST_MIN_FRAMES || runDistance < GHOST_MIN_DISTANCE) {
      return { ok: false, reason: "short" };
    }
    if (frames.length <= postedFrames) return { ok: false, reason: "unchanged" };
    if (!net.enabled || !isOnline()) return { ok: false, reason: "offline" };
    const name = cleanName(opts.name === undefined ? pilotName : opts.name) || "Wanderer";
    const payload = {
      name,
      seed: day.seed,
      score: Math.max(0, Math.floor(Number(opts.score) || 0)),
      frames: frames.slice(),
    };
    const sent = frames.length;
    const res = await net.postGhost(payload, { keepalive: !!opts.keepalive });
    if (res.ok) postedFrames = sent;
    return res;
  }

  async function fetchGhost(opts = {}) {
    if (!net.enabled || !isOnline()) return null;
    const limit = Math.max(1, Math.min(10, Math.floor(Number(opts.limit) || 1)));
    const res = await net.listGhosts({ seed: day.seed, limit });
    const list = res.ok && res.data && Array.isArray(res.data.ghosts) ? res.data.ghosts : [];
    ghost = null;
    for (const raw of list) {
      const clean = sanitizeGhost(raw);
      if (clean) {
        ghost = clean;
        break;
      }
    }
    return ghost;
  }

  function ghostAt(t) {
    return ghostPose(ghost, t);
  }

  // ---------- Session end ----------
  let flushing = null;

  function flushRun(opts = {}) {
    const score = Math.max(0, Math.floor(Number(opts.score) || 0));
    if (flushing) return flushing;
    if (!runActive && !savePending()) {
      return Promise.resolve({ ok: true, skipped: true });
    }
    if (!runActive) return flushSave(opts).then((save) => ({ ok: true, skipped: true, save }));
    runActive = false;
    recordLastRun(score);
    flushing = (async () => {
      const out = { ok: true, score: null, ghost: null, save: null };
      if (pilotName && score > 0 && lastRun && !lastRun.submitted) {
        out.score = await submitScore({ score, seed: lastRun.seed, keepalive: !!opts.keepalive });
      }
      out.ghost = await postGhost({ score, keepalive: !!opts.keepalive });
      out.save = await flushSave({ keepalive: !!opts.keepalive });
      flushing = null;
      return out;
    })();
    return flushing;
  }

  return {
    net,
    get seed() { return day.seed; },
    get date() { return day.date; },
    get source() { return day.source; },
    get profileId() { return profileId; },
    get pilotName() { return pilotName; },
    get lastRun() { return lastRun; },
    get ghost() { return ghost; },
    get runSeconds() { return runSeconds; },
    dayLabel,
    seedHex,
    resolveDaySeed,

    setPilotName,
    recordLastRun,
    markRunSubmitted,

    attachMeta,
    pullSave,
    markSaveDirty,
    flushSave,
    update,

    fetchLeaderboard,
    submitScore,

    beginRun,
    resumeRun,
    recordGhost,
    postGhost,
    fetchGhost,
    ghostAt,
    flushRun,
  };
}
