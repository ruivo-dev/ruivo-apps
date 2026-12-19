/**
 * net.js - SKYBOUND online client (SB-014, phase 1: no main.js wiring yet).
 *
 * A failure-tolerant client for https://api.ruivo.dev, mirroring the proven
 * Lumen Drift patterns (apps/lumen-drift/net.js + online.js, LD-008/037/038/
 * 059; see docs/backend-integration.md). Self-contained on purpose: each app
 * deploys as its own static folder, so this file cannot import LD's modules.
 *
 * Nothing here throws into the game loop. Network calls resolve to
 * `{ ok, status, error, data, ... }` with error null | "offline" | "timeout"
 * | "http"; the game-side helpers resolve to `{ ok, reason, message, ... }`
 * with empty-but-valid fallback data (top-5 = [], no ghost), so the UI can
 * render the offline state without special-casing.
 *
 * Wiring sketch (follow-up item, main.js): create once at boot, then
 *   const online = createSkyboundOnline({ storage: globalThis.localStorage });
 *   on run start:  online.beginRun();
 *   per frame:     online.recordGhostSample(dt, hero);   // hero.position,
 *                    // hero.velocity, hero.group.quaternion (duck-typed)
 *   on game over:  online.flushRun({ score, seconds: elapsed });
 *   menus:         online.fetchLeaderboard(), online.fetchGhost()
 *   ghost replay:  const pose = online.ghostAt(t);       // -> {x,y,z,qx..}
 *                  apply pose to a ghost marker mesh; null = nothing to show.
 *
 * Assumed API contract (same backend as Lumen Drift, no new server):
 *   GET  /api/seed/today                     -> { date, seed }   (LD only, see below)
 *   GET  /api/leaderboard?limit=N&seed=S     -> { entries: [{ id, name, score, seed, createdAt }] }
 *   POST /api/leaderboard  { name, score, seed, seconds?, game? }
 *                                            -> 201 { entry } | 400 { error }
 *   GET  /api/ghosts?seed=S&limit=N          -> { ghosts: [{ id, name, seed, score, frames, createdAt }] }
 *   POST /api/ghosts       { name, seed, score, frames, game? } -> 201 { ghost } | 400 { error }
 * Ghost frames are compact arrays sampled at 10 Hz:
 *   [t, x, y, z, vx, vy, vz, qx, qy, qz, qw]  (seconds / world units)
 * Legacy LD frames [t, x, y, z, yaw] are also accepted on read (sanitizeGhost
 * converts yaw -> quat and derives vel by finite difference).
 *
 * Curl-verified against the live API on 2026-12-19 (SB-014):
 *   - GET /api/seed/today -> 200 {"date":"2026-12-19","seed":1105142327}.
 *   - GET leaderboard/ghosts -> 200 with the shapes above; `?seed=` filters
 *     exactly, an unknown seed returns empty lists. CORS preflight allows
 *     https://apps.ruivo.dev POST with content-type.
 *   - POST leaderboard score bounds are server-side: 999999 ->
 *     400 "score must be between 0 and 100000"; a plausible Skybound score
 *     with `seconds` -> 400 "score 5000 is not plausible in 90s" (see delta 2).
 *   - POST ghosts: frames must contain 1-1500 entries (400 otherwise);
 *     11-element frames were accepted verbatim (201) and read back unchanged
 *     on a throwaway seed. A `game:"skybound"` body field is tolerated but
 *     ignored (not stored, not filterable) today.
 *
 * Backend delta still needed (separate pi4-homelab/api service, NOT done here):
 *   1. GAME PARTITION. Leaderboard/ghosts are keyed by `seed` only, so LD and
 *      SB would share one board if both used the server seed. Until the
 *      backend honors `game` (column + unique index (game, seed, lower(name))
 *      + per-game ghost pool), SB uses meta.dailySeed() (local YYYYMMDD) as
 *      its seed space and never /api/seed/today's seed. This client already
 *      sends `game: "skybound"` on every POST and query so the backend only
 *      has to start honoring it.
 *   2. GAME-AWARE SCORE BOUNDS. The server's optional `seconds` rate check is
 *      LD's (6/s + 40), which rejects real Skybound scores. This client omits
 *      `seconds` by default (opt in with `sendSeconds: true` only after the
 *      backend treats game=skybound separately). Client-side bounds below
 *      (<= 100000, matching the server cap) are a sanity gate, not anti-cheat.
 *   3. GHOST BODY CAP. 1500 frames max is verified; the byte cap behind LD's
 *      "1500/64KB" note is not. A full 90 s SB ghost is 900 frames x ~70 bytes
 *      JSON, borderline at 64KB worst-case. Backend should confirm/raise the
 *      cap for 11-element frames (or accept a vel-less variant); the client
 *      caps recording at 900 frames meanwhile.
 * Out of scope here (LD patterns exist if wanted later): cloud saves,
 * accounts (LD-039/057/058), server-issued run nonces.
 *
 * Pure module (no DOM, no Three.js): storage/fetch/clock are injected, so a
 * Node test with a fake fetch exercises every path. meta.js is the only
 * import (dailySeed) and is itself DOM-free.
 */

import { dailySeed } from "./meta.js";

export const API_BASE_DEFAULT = "https://api.ruivo.dev";
export const API_BASE_KEY = "skybound:api-base:v1";
export const API_TIMEOUT_MS = 3000;
export const GAME_ID = "skybound";
export const NAME_MAX = 24; // matches the API's name limit (LD-038)

export const ONLINE_KEYS = Object.freeze({
  name: "skybound:pilot-name:v1",
  best: "skybound:best-run:v1",
});

// Score bounds. Server cap is 100000 for every game (verified). A 90 s
// Skybound run's theoretical ceiling: pooled hits rings 16x100 + smash
// 12x150 + drones 5x300 = 4900 base, all at max combo x11 -> 53900; plus
// near-miss 50 base on a 1.4 s hero cooldown -> <=64 hits x50 x11 = 35200.
// Total ~= 89100 < 100000. The client rate bound stays generous on purpose
// (front-loaded item grabs at high chain are hard to bound tightly): it only
// rejects absurd claims for short runs, and SCORE_MAX matches the server.
export const SCORE_MAX = 100000;
export const SCORE_RATE_MAX = 1000;
export const SCORE_SLACK = 10000;

export function maxScoreFor(seconds) {
  const secs = Number(seconds);
  if (!Number.isFinite(secs) || secs < 0) return SCORE_MAX;
  return Math.min(SCORE_MAX, Math.ceil(SCORE_RATE_MAX * secs + SCORE_SLACK));
}

export function checkScoreBounds(score, seconds) {
  const n = Number(score);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
    return { ok: false, reason: "score-invalid", message: "Score must be a whole number", max: SCORE_MAX };
  }
  const max = maxScoreFor(seconds);
  if (n > SCORE_MAX || n > max) {
    return { ok: false, reason: "score-out-of-range", message: "Score out of range", max };
  }
  return { ok: true, reason: null, message: null, max };
}

// Ghost recording: 10 Hz over a fixed 90 s run = 900 frames, well under the
// server's verified 1500-frame cap.
export const GHOST_HZ = 10;
export const GHOST_SAMPLE_S = 0.1;
export const GHOST_MAX_FRAMES = 900;
export const GHOST_MIN_FRAMES = 10;    // 1 s of flight is not a ghost worth posting
export const GHOST_MIN_DISTANCE = 20;  // ...and neither is a parked one
export const GHOST_FRAME_LEN = 11;     // [t,x,y,z,vx,vy,vz,qx,qy,qz,qw]

const OFF_VALUES = /^(off|offline|none|0|false|no)$/i;
const UINT32_MAX = 0xffffffff;

// ---------- API base resolution (mirrors LD net.js) ----------

// "off" -> "" (networking disabled), a valid http(s) URL -> normalized base,
// anything else -> null (ignored). An empty/blank value also means off.
export function normalizeBaseUrl(value) {
  if (value === undefined || value === null) return null;
  const raw = String(value).trim();
  if (!raw) return "";
  if (OFF_VALUES.test(raw)) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin + url.pathname.replace(/\/+$/, "");
  } catch (err) {
    return null;
  }
}

function storageGet(storage, key) {
  try {
    return storage ? storage.getItem(key) : null;
  } catch (err) {
    return null;
  }
}

function storageSet(storage, key, value) {
  try {
    if (storage) storage.setItem(key, value);
  } catch (err) {
    // Private mode / blocked storage: the override is session-only.
  }
}

export function resolveApiBase(options = {}) {
  const search = typeof options.search === "string" ? options.search : "";
  const storage = options.storage || null;

  // 1. Explicit query override (including "off").
  try {
    const param = new URLSearchParams(search).get("api");
    if (param !== null) {
      const normalized = normalizeBaseUrl(param);
      if (normalized !== null) {
        if (normalized) storageSet(storage, API_BASE_KEY, normalized);
        return normalized;
      }
    }
  } catch (err) {
    // Odd search string: fall through.
  }

  // 2. Remembered dev override.
  const saved = normalizeBaseUrl(storageGet(storage, API_BASE_KEY));
  if (saved !== null) return saved;

  // 3. Production default.
  return API_BASE_DEFAULT;
}

// ---------- HTTP layer (mirrors LD net.js, leaderboard/ghosts slice) ----------

export function createNet(options = {}) {
  let baseUrl = API_BASE_DEFAULT;
  if (options.baseUrl !== undefined) {
    const normalized = normalizeBaseUrl(options.baseUrl);
    baseUrl = normalized === null ? API_BASE_DEFAULT : normalized;
  }
  const fetchImpl = typeof options.fetch === "function"
    ? options.fetch
    : (typeof fetch === "function" ? fetch.bind(globalThis) : null);
  const configuredTimeout = Number(options.timeoutMs);
  const defaultTimeout = configuredTimeout > 0 ? configuredTimeout : API_TIMEOUT_MS;

  function urlFor(path, query) {
    let url = baseUrl + path;
    if (!query) return url;
    const params = new URLSearchParams();
    for (const key of Object.keys(query)) {
      const value = query[key];
      if (value === undefined || value === null || value === "") continue;
      params.set(key, String(value));
    }
    const qs = params.toString();
    return qs ? url + (url.includes("?") ? "&" : "?") + qs : url;
  }

  function emptyResult(ok, status, error) {
    return { ok, status, error, data: null, updatedAt: null };
  }

  async function request(method, path, opts = {}) {
    if (!baseUrl || !fetchImpl) return emptyResult(false, 0, "offline");
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timeout = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : defaultTimeout;
    let timer = null;
    if (controller && timeout > 0 && typeof setTimeout === "function") {
      timer = setTimeout(() => controller.abort(), timeout);
    }
    const headers = { accept: "application/json", ...(opts.headers || {}) };
    let body;
    if (opts.body !== undefined) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(opts.body);
    }
    try {
      const res = await fetchImpl(urlFor(path, opts.query), {
        method,
        headers,
        body,
        signal: controller ? controller.signal : undefined,
        keepalive: !!opts.keepalive,
        mode: "cors",
        credentials: "omit",
        cache: "no-store",
      });
      let data = null;
      try {
        data = await res.json();
      } catch (err) {
        data = null; // empty or non-JSON body
      }
      const updatedAt = res.headers && typeof res.headers.get === "function"
        ? res.headers.get("x-save-updated-at")
        : null;
      if (!res.ok) {
        return { ok: false, status: res.status, error: "http", data, updatedAt };
      }
      return { ok: true, status: res.status, error: null, data, updatedAt };
    } catch (err) {
      const name = err && err.name;
      const message = String((err && err.message) || "");
      const aborted = name === "AbortError" || /abort/i.test(message);
      return emptyResult(false, 0, aborted ? "timeout" : "offline");
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  return {
    baseUrl,
    enabled: !!baseUrl,
    timeoutMs: defaultTimeout,
    request,
    get: (path, opts) => request("GET", path, opts),
    post: (path, body, opts) => request("POST", path, { ...opts, body }),

    // LD's shared daily seed. Exposed for completeness; SB must NOT use it as
    // its leaderboard/ghost seed yet (no game partition server-side, delta 1).
    seedToday: (opts) => request("GET", "/api/seed/today", opts),
    leaderboard: (opts = {}) => request("GET", "/api/leaderboard", {
      ...opts,
      query: { limit: opts.limit, seed: opts.seed, game: opts.game },
    }),
    submitScore: (entry, opts) => request("POST", "/api/leaderboard", { ...opts, body: entry }),
    listGhosts: (opts = {}) => request("GET", "/api/ghosts", {
      ...opts,
      query: { seed: opts.seed, limit: opts.limit, game: opts.game },
    }),
    postGhost: (ghost, opts) => request("POST", "/api/ghosts", { ...opts, body: ghost }),
  };
}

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

export function cleanName(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, NAME_MAX)
    .trim();
}

function clampNum(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

function round(value, digits) {
  const factor = Math.pow(10, digits);
  return Math.round(value * factor) / factor;
}

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

// ---------- Ghost frames (pure helpers, exported for tests/wiring) ----------

// Parse one raw frame into an 11-element array, or null when malformed.
// Accepts SB frames [t,x,y,z,vx,vy,vz,qx,qy,qz,qw] and legacy LD frames
// [t,x,y,z,yaw] (yaw -> quat around +Y, vel left 0 for sanitizeGhost to
// backfill from neighbours). Quats are normalised; a zero quat -> identity.
function parseFrame(raw) {
  if (!Array.isArray(raw) || raw.length < 4) return null;
  const t = Number(raw[0]);
  const x = Number(raw[1]);
  const y = Number(raw[2]);
  const z = Number(raw[3]);
  if (!Number.isFinite(t) || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  if (raw.length >= GHOST_FRAME_LEN) {
    const f = raw.slice(0, GHOST_FRAME_LEN).map(Number);
    if (!f.every(Number.isFinite)) return null;
    const qlen = Math.hypot(f[7], f[8], f[9], f[10]);
    if (qlen > 0) {
      f[7] /= qlen; f[8] /= qlen; f[9] /= qlen; f[10] /= qlen;
    } else {
      f[7] = 0; f[8] = 0; f[9] = 0; f[10] = 1;
    }
    return { f, legacy: false };
  }
  const yaw = raw.length > 4 ? Number(raw[4]) : 0;
  if (!Number.isFinite(yaw)) return null;
  const half = yaw / 2;
  return { f: [t, x, y, z, 0, 0, 0, 0, Math.sin(half), 0, Math.cos(half)], legacy: true };
}

// A ghost is compact JSON frames; keep only monotonic, finite frames and
// normalise every frame to 11 elements. Returns null when < 2 usable frames.
export function sanitizeGhost(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.frames)) return null;
  const parsed = [];
  let lastT = -Infinity;
  for (const frame of raw.frames) {
    const p = parseFrame(frame);
    if (!p) continue;
    if (p.f[0] < 0 || p.f[0] < lastT) continue;
    lastT = p.f[0];
    parsed.push(p);
    if (parsed.length >= 1500) break; // server cap (verified)
  }
  if (parsed.length < 2) return null;
  // Backfill velocity on legacy yaw-only frames from neighbour positions.
  for (let i = 0; i < parsed.length; i++) {
    if (!parsed[i].legacy) continue;
    const a = parsed[Math.max(0, i - 1)].f;
    const b = parsed[Math.min(parsed.length - 1, i + 1)].f;
    const dt = b[0] - a[0];
    if (dt > 0) {
      parsed[i].f[4] = (b[1] - a[1]) / dt;
      parsed[i].f[5] = (b[2] - a[2]) / dt;
      parsed[i].f[6] = (b[3] - a[3]) / dt;
    }
  }
  return {
    name: cleanName(raw.name) || "Wanderer",
    score: Math.max(0, Math.floor(Number(raw.score) || 0)),
    seed: Number.isInteger(raw.seed) ? raw.seed >>> 0 : null,
    frames: parsed.map((p) => p.f),
  };
}

// Decide how a ghost should be drawn: full pose replay when every frame is
// usable, otherwise a marker fallback (name/score only), mirroring LD-037.
export function ghostReplay(ghost) {
  if (!ghost || typeof ghost !== "object") {
    return { mode: "none", reason: "no-ghost", frames: [], duration: 0, count: 0 };
  }
  const rawFrames = ghost.frames;
  if (!Array.isArray(rawFrames) || rawFrames.length < 2) {
    return { mode: "marker", reason: "frames-missing", frames: [], duration: 0, count: 0 };
  }
  const frames = [];
  let lastT = -Infinity;
  for (const raw of rawFrames) {
    const p = parseFrame(raw);
    if (!p || p.f[0] < 0 || p.f[0] < lastT) {
      return { mode: "marker", reason: "frames-malformed", frames: [], duration: 0, count: 0 };
    }
    lastT = p.f[0];
    frames.push(p.f);
  }
  const duration = frames[frames.length - 1][0];
  if (!(duration > 0)) {
    return { mode: "marker", reason: "frames-malformed", frames: [], duration: 0, count: 0 };
  }
  return { mode: "ship", reason: null, frames, duration, count: frames.length };
}

function hermite(a, b, ma, mb, h, u) {
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a +
    (u3 - 2 * u2 + u) * h * ma +
    (-2 * u3 + 3 * u2) * b +
    (u3 - u2) * h * mb;
}

// Pose at t seconds: cubic Hermite position using each frame's recorded
// velocity as the tangent (smooth at 10 Hz samples), nlerp orientation
// (sign-flipped for the short arc, normalised on return). `done` is true
// once t passes the last frame. Returns null when there is nothing to replay.
export function ghostPoseAt(ghost, t) {
  const replay = ghostReplay(ghost);
  if (replay.mode !== "ship") return null;
  const frames = replay.frames;
  const time = Math.max(0, Number(t) || 0);
  const first = frames[0];
  const last = frames[frames.length - 1];

  function poseFrom(f, done) {
    return {
      x: f[1], y: f[2], z: f[3],
      vx: f[4], vy: f[5], vz: f[6],
      qx: f[7], qy: f[8], qz: f[9], qw: f[10],
      speed: Math.hypot(f[4], f[5], f[6]),
      done,
    };
  }
  if (time <= first[0]) return poseFrom(first, false);
  if (time >= last[0]) return poseFrom(last, true);

  let lo = 0;
  let hi = frames.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (frames[mid][0] <= time) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const h = b[0] - a[0];
  if (!(h > 0)) return poseFrom(a, false);
  const u = clampNum((time - a[0]) / h, 0, 1);

  // Orientation: nlerp with shortest-arc sign flip.
  let bq = [b[7], b[8], b[9], b[10]];
  const dot = a[7] * bq[0] + a[8] * bq[1] + a[9] * bq[2] + a[10] * bq[3];
  if (dot < 0) bq = bq.map((v) => -v);
  let q = [
    a[7] + (bq[0] - a[7]) * u,
    a[8] + (bq[1] - a[8]) * u,
    a[9] + (bq[2] - a[9]) * u,
    a[10] + (bq[3] - a[10]) * u,
  ];
  const qlen = Math.hypot(q[0], q[1], q[2], q[3]);
  q = qlen > 0 ? q.map((v) => v / qlen) : [0, 0, 0, 1];

  const pose = {
    x: hermite(a[1], b[1], a[4], b[4], h, u),
    y: hermite(a[2], b[2], a[5], b[5], h, u),
    z: hermite(a[3], b[3], a[6], b[6], h, u),
    vx: a[4] + (b[4] - a[4]) * u,
    vy: a[5] + (b[5] - a[5]) * u,
    vz: a[6] + (b[6] - a[6]) * u,
    qx: q[0], qy: q[1], qz: q[2], qw: q[3],
    speed: 0,
    done: false,
  };
  pose.speed = Math.hypot(pose.vx, pose.vy, pose.vz);
  return [pose.x, pose.y, pose.z, pose.vx, pose.vy, pose.vz, pose.qx, pose.qy, pose.qz, pose.qw]
    .every(Number.isFinite) ? pose : null;
}

// ---------- The game-side integration object ----------

export function createSkyboundOnline(options = {}) {
  const storage = options.storage || null;
  const now = typeof options.now === "function" ? options.now : () => Date.now();
  const search = typeof options.search === "string" ? options.search : "";
  const isOnline = typeof options.isOnline === "function"
    ? options.isOnline
    : () => typeof navigator === "undefined" || navigator.onLine !== false;
  const fixedSeed = Number.isInteger(options.seed) ? options.seed >>> 0 : null;
  const net = options.net || createNet({
    baseUrl: resolveApiBase({ search, storage }),
    fetch: options.fetch,
    timeoutMs: options.timeoutMs,
  });

  // SB's seed space is meta.dailySeed() (local YYYYMMDD) until the backend
  // gains the game partition (delta 1). Recomputed per call so a session
  // spanning midnight rolls over; an explicit opts.seed always wins.
  function getSeed(seedOpt) {
    if (Number.isInteger(seedOpt)) return seedOpt >>> 0;
    if (fixedSeed !== null) return fixedSeed;
    return dailySeed(new Date(now())) >>> 0;
  }

  // ---------- Pilot identity + local best ----------
  let pilotName = cleanName(safeGet(storage, ONLINE_KEYS.name) || "");

  function setPilotName(value) {
    pilotName = cleanName(value);
    if (pilotName) safeSet(storage, ONLINE_KEYS.name, pilotName);
    else safeRemove(storage, ONLINE_KEYS.name);
    return pilotName;
  }

  // One best score per pilot per seed, client-side (LD-038 pattern): submit
  // skips anything that does not beat the stored best, so the board is not
  // flooded with duplicates from repeated sessions.
  let bestBook = readJson(storage, ONLINE_KEYS.best);
  if (!bestBook || typeof bestBook !== "object" || Array.isArray(bestBook)) bestBook = {};

  function bestKey(name, seed) {
    return (seed >>> 0) + ":" + cleanName(name).toLowerCase();
  }

  function localBest(name, seed) {
    const rec = bestBook[bestKey(name, seed)];
    if (!rec || typeof rec !== "object") return 0;
    const value = Math.floor(Number(rec.score));
    return Number.isFinite(value) && value > 0 && value <= SCORE_MAX ? value : 0;
  }

  function noteBest(name, seed, score) {
    const value = Math.max(0, Math.floor(Number(score) || 0));
    const prev = localBest(name, seed);
    if (value <= prev) return prev;
    bestBook[bestKey(name, seed)] = { name: cleanName(name), seed: seed >>> 0, score: value, at: now() };
    writeJson(storage, ONLINE_KEYS.best, bestBook);
    return value;
  }

  // ---------- Leaderboard ----------
  async function fetchLeaderboard(opts = {}) {
    const limit = Math.max(1, Math.min(100, Math.floor(Number(opts.limit) || 5)));
    const seed = getSeed(opts.seed);
    if (!net.enabled || !isOnline()) {
      return { ok: false, entries: [], seed, reason: "offline", message: "Offline" };
    }
    const res = await net.leaderboard({ limit, seed, game: GAME_ID });
    if (!res.ok || !res.data || !Array.isArray(res.data.entries)) {
      const message = res.error === "timeout" ? "Board timed out" : "Board unavailable";
      return { ok: false, entries: [], seed, reason: res.error || "bad-response", message };
    }
    // Defensive dedupe (LD-038): older/other deployments may return
    // duplicate rows; the server upserts per (seed, lower(name)) today.
    const byPilot = new Map();
    for (const raw of res.data.entries) {
      if (!raw || typeof raw !== "object") continue;
      const name = cleanName(raw.name) || "Pilot";
      const score = Number(raw.score);
      if (!Number.isFinite(score) || !Number.isInteger(score) || score < 0 || score > SCORE_MAX) continue;
      const key = name.toLowerCase();
      const prev = byPilot.get(key);
      if (!prev || score > prev.score) {
        byPilot.set(key, {
          rank: 0,
          name,
          score,
          best: score,
          seed: Number.isInteger(raw.seed) ? raw.seed >>> 0 : seed,
        });
      }
    }
    const sorted = Array.from(byPilot.values())
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    const entries = sorted.slice(0, limit);
    for (let i = 0; i < entries.length; i++) entries[i].rank = i + 1;
    return { ok: true, entries, seed, reason: null, message: null };
  }

  async function submitRun(opts = {}) {
    const name = cleanName(opts.name === undefined ? pilotName : opts.name);
    const seed = getSeed(opts.seed);
    if (!name) {
      return { ok: false, status: 0, error: null, reason: "no-name", message: "Add a name to share", data: null, updatedAt: null };
    }
    const score = Math.floor(Number(opts.score));
    const seconds = opts.seconds;
    const bounds = checkScoreBounds(score, seconds);
    if (!bounds.ok) {
      return {
        ok: false,
        status: 0,
        error: "bounds",
        reason: bounds.reason,
        message: bounds.message,
        max: bounds.max,
        data: null,
        updatedAt: null,
      };
    }
    if (!net.enabled || !isOnline()) {
      return { ok: false, status: 0, error: "offline", reason: "offline", message: "Offline", data: null, updatedAt: null };
    }
    const best = localBest(name, seed);
    if (score <= best) {
      return {
        ok: true,
        skipped: true,
        status: 0,
        error: null,
        reason: "not-best",
        message: "Best already recorded",
        data: { entry: { name, score: best, seed } },
        updatedAt: null,
      };
    }
    const payload = { name, score, seed, game: GAME_ID };
    // Delta 2: the server's seconds rate check is LD's curve and rejects real
    // Skybound scores today, so seconds stays out of the payload unless the
    // caller explicitly opts in after the backend ships game-aware bounds.
    if (opts.sendSeconds === true && Number.isFinite(seconds) && seconds > 0) {
      payload.seconds = Math.round(Number(seconds) * 10) / 10;
    }
    const res = await net.submitScore(payload, { keepalive: !!opts.keepalive });
    if (res.ok) {
      const entry = res.data && res.data.entry;
      const stored = entry && Number.isFinite(Number(entry.score))
        ? Math.max(score, Math.floor(Number(entry.score)))
        : score;
      noteBest(name, seed, stored);
      return { ...res, reason: null, message: null };
    }
    const serverError = res.data && typeof res.data.error === "string" ? res.data.error : null;
    const reason = res.status === 400
      ? "rejected"
      : res.status === 429
        ? "rate-limited"
        : res.error === "timeout"
          ? "timeout"
          : res.error === "offline"
            ? "offline"
            : "http";
    const message = serverError ||
      (reason === "timeout" ? "Request timed out" : reason === "offline" ? "Offline" : "Score not recorded");
    return { ...res, ok: false, reason, message };
  }

  // ---------- Ghost recording / replay ----------
  let ghost = null;
  let ghostFallback = null;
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

  // Sample duck-typed hero: { position:{x,y,z}, velocity:{x,y,z},
  // quaternion:{x,y,z,w} } (THREE.Vector3/Quaternion qualify), with aliases
  // pos/vel/quat and hero.group.quaternion as fallbacks. Returns true when a
  // frame was recorded. Call every frame during a run; records at 10 Hz.
  function recordGhostSample(dt, sample) {
    if (!runActive || frames.length >= GHOST_MAX_FRAMES || !sample || typeof sample !== "object") return false;
    const pos = sample.position || sample.pos || sample;
    const vel = sample.velocity || sample.vel || null;
    const quat = sample.quaternion || sample.quat || (sample.group && sample.group.quaternion) || null;
    const px = Number(pos.x);
    const py = Number(pos.y);
    const pz = Number(pos.z);
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) return false;
    const vx = vel ? num(vel.x) : 0;
    const vy = vel ? num(vel.y) : 0;
    const vz = vel ? num(vel.z) : 0;
    let qx = quat ? num(quat.x) : 0;
    let qy = quat ? num(quat.y) : 0;
    let qz = quat ? num(quat.z) : 0;
    let qw = quat ? num(quat.w, 1) : 1;
    const qlen = Math.hypot(qx, qy, qz, qw);
    if (qlen > 0) {
      qx /= qlen; qy /= qlen; qz /= qlen; qw /= qlen;
    } else {
      qx = 0; qy = 0; qz = 0; qw = 1;
    }

    const step = Math.max(0, Number(dt) || 0);
    runSeconds += step;
    if (lastPoint) runDistance += Math.hypot(px - lastPoint.x, py - lastPoint.y, pz - lastPoint.z);
    lastPoint = { x: px, y: py, z: pz };
    runSample += step;
    if (frames.length === 0 || runSample >= GHOST_SAMPLE_S) {
      if (frames.length > 0) runSample -= GHOST_SAMPLE_S;
      frames.push([
        round(runSeconds, 2),
        round(px, 1), round(py, 1), round(pz, 1),
        round(vx, 1), round(vy, 1), round(vz, 1),
        round(qx, 3), round(qy, 3), round(qz, 3), round(qw, 3),
      ]);
      return true;
    }
    return false;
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
      seed: getSeed(opts.seed),
      score: Math.max(0, Math.floor(Number(opts.score) || 0)),
      game: GAME_ID,
      frames: frames.slice(),
    };
    const sent = frames.length;
    const res = await net.postGhost(payload, { keepalive: !!opts.keepalive });
    if (res.ok) postedFrames = sent;
    return res;
  }

  async function fetchGhost(opts = {}) {
    ghost = null;
    ghostFallback = null;
    if (!net.enabled || !isOnline()) return null;
    const limit = Math.max(1, Math.min(10, Math.floor(Number(opts.limit) || 1)));
    const res = await net.listGhosts({ seed: getSeed(opts.seed), limit, game: GAME_ID });
    const list = res.ok && res.data && Array.isArray(res.data.ghosts) ? res.data.ghosts : [];
    for (const raw of list) {
      const clean = sanitizeGhost(raw);
      if (clean) {
        ghost = clean;
        ghostFallback = null;
        break;
      }
      if (!ghostFallback && raw && typeof raw === "object") {
        // Keep the name/score summary so a marker can still show when the
        // recorded frames are missing or malformed.
        ghostFallback = {
          name: cleanName(raw.name) || "Wanderer",
          score: Math.max(0, Math.floor(Number(raw.score) || 0)),
          seed: Number.isInteger(raw.seed) ? raw.seed >>> 0 : getSeed(opts.seed),
          frames: raw.frames === undefined ? null : raw.frames,
        };
      }
    }
    return ghost || ghostFallback;
  }

  // Debug/test hook: inject a ghost (sanitized when possible, otherwise kept
  // as a marker fallback) without touching the network. Null clears.
  function setGhost(raw) {
    if (!raw || typeof raw !== "object") {
      ghost = null;
      ghostFallback = null;
      return null;
    }
    ghost = Array.isArray(raw.frames) ? sanitizeGhost(raw) : null;
    ghostFallback = ghost
      ? null
      : {
          name: cleanName(raw.name) || "Wanderer",
          score: Math.max(0, Math.floor(Number(raw.score) || 0)),
          seed: Number.isInteger(raw.seed) ? raw.seed >>> 0 : getSeed(),
          frames: raw.frames === undefined ? null : raw.frames,
        };
    return ghost || ghostFallback;
  }

  function ghostAt(t) {
    return ghostPoseAt(ghost, t);
  }

  // ---------- Session end ----------
  let flushing = null;

  // Submit the run score (when named) and post the recorded ghost. Never
  // throws; safe to fire-and-forget at game over. Concurrent calls share
  // the in-flight promise.
  function flushRun(opts = {}) {
    if (flushing) return flushing;
    flushing = (async () => {
      const score = Math.max(0, Math.floor(Number(opts.score) || 0));
      const out = { ok: true, score: null, ghost: null };
      try {
        if (pilotName && score > 0) {
          out.score = await submitRun({ ...opts, score, seconds: opts.seconds });
        }
        out.ghost = await postGhost({ score, keepalive: !!opts.keepalive });
      } catch (err) {
        out.ok = false;
        out.error = "offline";
      }
      flushing = null;
      return out;
    })();
    return flushing;
  }

  return {
    net,
    get seed() { return getSeed(); },
    get pilotName() { return pilotName; },
    get ghost() { return ghost; },
    get ghostFallback() { return ghostFallback; },
    get runSeconds() { return runSeconds; },
    get frames() { return frames.slice(); },
    getSeed,
    setPilotName,
    localBest,
    noteBest,
    fetchLeaderboard,
    submitRun,
    submitScore: submitRun,
    beginRun,
    recordGhostSample,
    postGhost,
    fetchGhost,
    setGhost,
    ghostAt,
    flushRun,
  };
}
