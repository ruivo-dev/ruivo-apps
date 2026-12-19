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
import { META_KEY, mergeSaves, sameSaveBlob } from "./meta.js";
import { createNet, resolveApiBase } from "./net.js";

export const ONLINE_KEYS = Object.freeze({
  seed: "lumen-drift:daily-seed:v1",
  profile: "lumen-drift:profile-id:v1",
  token: "lumen-drift:save-token:v1",
  rev: "lumen-drift:save-rev:v1",
  account: "lumen-drift:account:v1",
  name: "lumen-drift:pilot-name:v1",
  lastRun: "lumen-drift:last-run:v1",
  best: "lumen-drift:best-run:v1",
});

export const GHOST_SAMPLE = 0.75;       // seconds between recorded frames
export const GHOST_MAX_FRAMES = 1200;   // stays well under the API's 1500/64KB cap
export const GHOST_MIN_FRAMES = 4;      // shorter runs are not worth posting
export const GHOST_MIN_DISTANCE = 20;   // ...and neither are parked ones
export const GHOST_BANK_GAIN = 0.35;    // yaw rate (rad/s) -> visual roll
export const GHOST_BANK_MAX = 0.55;     // matches FLIGHT.bankMax
export const GHOST_PITCH_MAX = 0.5;     // climb/dive nose tilt cap
export const SAVE_PUSH_SECONDS = 8;     // cloud-save push throttle
export const NAME_MAX = 24;             // matches the API's name limit
export const LAST_RUN_KEEP_MS = 7 * 24 * 3600 * 1000;

// LD-038 score bounds, derived from the game loop's own math:
//   - 16 drifting lights recycle >= 134 units away at a 35 u/s boost cap:
//     <= 16 * 35 / 134 ~= 4.18 collected lights per second;
//   - a bloomed chapter pays 12 lights every 3 beacon shrines, spaced 245
//     units: <= 12 * 35 / (3 * 245) ~= 0.57 payout lights per second;
//   - a storm gust only scatters carried lights, so it cannot raise the cap.
// The hard ceiling is ~4.75/s; round up to 6/s with a small short-run slack
// and cap a single run at 100k (about 4.6 hours at that ceiling).
export const SCORE_MATH = Object.freeze({
  orbCount: 16,
  orbMinDistance: 134,
  maxBoostSpeed: 35,
  chapterPayout: 12,
  chapterShrines: 3,
  beaconSpacing: 245,
});
export const SCORE_RATE_MAX = 6;
export const SCORE_SLACK = 40;
export const SCORE_MAX = 100000;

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

const UINT32_MAX = 0xffffffff;
const PROFILE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const SAVE_TOKEN = /^[A-Za-z0-9_-]{16,128}$/;
const ACCOUNT_USERNAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{2,31}$/;

function headerTime(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string" && value) {
    const asNumber = Number(value);
    if (Number.isFinite(asNumber)) return asNumber;
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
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

// Normalise one [t, x, y, z, yaw] frame; null when malformed.
function ghostFrame(raw) {
  if (!Array.isArray(raw) || raw.length < 4) return null;
  const t = Number(raw[0]);
  const x = Number(raw[1]);
  const y = Number(raw[2]);
  const z = Number(raw[3]);
  const yaw = raw.length > 4 ? Number(raw[4]) : 0;
  if (!Number.isFinite(t) || !Number.isFinite(x) || !Number.isFinite(y) ||
      !Number.isFinite(z) || !Number.isFinite(yaw)) return null;
  return [t, x, y, z, yaw];
}

// A ghost is compact JSON: [t, x, y, z, yaw] frames in seconds/world units.
// Accepts a liberal server shape but keeps only monotonic, finite frames.
export function sanitizeGhost(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.frames)) return null;
  const frames = [];
  let lastT = -Infinity;
  for (const frame of raw.frames) {
    const f = ghostFrame(frame);
    if (!f) continue;
    if (f[0] < 0 || f[0] < lastT) continue;
    lastT = f[0];
    frames.push(f);
    if (frames.length >= 1500) break;
  }
  if (frames.length < 2) return null;
  return {
    name: cleanName(raw.name) || "Wanderer",
    score: Math.max(0, Math.floor(Number(raw.score) || 0)),
    seed: Number.isInteger(raw.seed) ? raw.seed >>> 0 : null,
    frames,
    id: Number.isSafeInteger(raw.id) && raw.id > 0 ? raw.id : null,
  };
}

// Decide how a ghost should be drawn: a full pose replay when every frame is
// usable, otherwise the legacy arrow + glow marker fallback.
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
    const f = ghostFrame(raw);
    if (!f || f[0] < 0 || f[0] < lastT) {
      return { mode: "marker", reason: "frames-malformed", frames: [], duration: 0, count: 0 };
    }
    lastT = f[0];
    frames.push(f);
  }
  const duration = frames[frames.length - 1][0];
  if (!(duration > 0)) {
    return { mode: "marker", reason: "frames-malformed", frames: [], duration: 0, count: 0 };
  }
  return { mode: "ship", reason: null, frames, duration, count: frames.length };
}

function shortestAngle(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function clampNum(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

function round(value, digits) {
  const factor = Math.pow(10, digits);
  return Math.round(value * factor) / factor;
}

function hermite(a, b, ma, mb, h, u) {
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a +
    (u3 - 2 * u2 + u) * h * ma +
    (-2 * u3 + 3 * u2) * b +
    (u3 - u2) * h * mb;
}

function hermiteDeriv(a, b, ma, mb, h, u) {
  const u2 = u * u;
  return ((6 * u2 - 6 * u) * a +
    (3 * u2 - 4 * u + 1) * h * ma +
    (-6 * u2 + 6 * u) * b +
    (3 * u2 - 2 * u) * h * mb) / h;
}

// Interpolate a ghost pose at t seconds into its run with a non-uniform
// cubic Hermite spline so the replay glides instead of popping at each
// 0.75 s sample. Banking comes from the yaw rate and pitch from the climb
// rate recorded in the path. `done` is true once the recording is over.
export function ghostPose(ghost, t) {
  const rawFrames = ghost && ghost.frames;
  if (!Array.isArray(rawFrames) || rawFrames.length < 2) return null;
  const time = Math.max(0, Number(t) || 0);
  const first = ghostFrame(rawFrames[0]);
  const last = ghostFrame(rawFrames[rawFrames.length - 1]);
  if (!first || !last) return null;

  let lo;
  let hi;
  let done = false;
  if (time <= first[0]) {
    lo = 0;
    hi = 1;
  } else if (time >= last[0]) {
    lo = rawFrames.length - 2;
    hi = rawFrames.length - 1;
    done = true;
  } else {
    lo = 0;
    hi = rawFrames.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      const fm = ghostFrame(rawFrames[mid]);
      if (!fm) return null;
      if (fm[0] <= time) lo = mid;
      else hi = mid;
    }
  }

  const a = ghostFrame(rawFrames[lo]);
  const b = ghostFrame(rawFrames[hi]);
  if (!a || !b) return null;
  if (!(b[0] - a[0] > 0)) {
    // Duplicate timestamps: slide forward to the next strictly later frame.
    let idx = hi;
    while (idx < rawFrames.length - 1) {
      idx += 1;
      const next = ghostFrame(rawFrames[idx]);
      if (next && next[0] > a[0]) {
        hi = idx;
        break;
      }
    }
    const nb = ghostFrame(rawFrames[hi]);
    if (!nb || !(nb[0] - a[0] > 0)) {
      return { x: a[1], y: a[2], z: a[3], yaw: a[4], bank: 0, pitch: 0, speed: 0, done };
    }
  }
  return ghostPoseSegment(rawFrames, lo, hi, time, done);
}

function ghostPoseSegment(rawFrames, lo, hi, time, done) {
  const a = ghostFrame(rawFrames[lo]);
  const b = ghostFrame(rawFrames[hi]);
  if (!a || !b) return null;
  const h = b[0] - a[0];
  if (!(h > 0)) return null;
  const u = clampNum((time - a[0]) / h, 0, 1);
  const p = lo > 0 ? ghostFrame(rawFrames[lo - 1]) : null;
  const n = hi < rawFrames.length - 1 ? ghostFrame(rawFrames[hi + 1]) : null;
  const hasP = !!(p && a[0] - p[0] > 0);
  const hasN = !!(n && n[0] - b[0] > 0);

  function tangents(ia) {
    const ma = hasP ? (b[ia] - p[ia]) / (b[0] - p[0]) : (b[ia] - a[ia]) / h;
    const mb = hasN ? (n[ia] - a[ia]) / (n[0] - a[0]) : (b[ia] - a[ia]) / h;
    return [ma, mb];
  }
  const mx = tangents(1);
  const my = tangents(2);
  const mz = tangents(3);

  const x = hermite(a[1], b[1], mx[0], mx[1], h, u);
  const y = hermite(a[2], b[2], my[0], my[1], h, u);
  const z = hermite(a[3], b[3], mz[0], mz[1], h, u);
  const dx = hermiteDeriv(a[1], b[1], mx[0], mx[1], h, u);
  const dy = hermiteDeriv(a[2], b[2], my[0], my[1], h, u);
  const dz = hermiteDeriv(a[3], b[3], mz[0], mz[1], h, u);

  // Yaw: interpolate the shortest-arc delta and its sibling samples so a
  // recorded turn banks smoothly instead of snapping at each frame.
  const yawA = 0;
  const yawB = shortestAngle(a[4], b[4]);
  const prevRel = p ? -shortestAngle(p[4], a[4]) : yawA;
  const nextRel = n ? yawB + shortestAngle(b[4], n[4]) : yawB;
  const maYaw = hasP ? (yawB - prevRel) / (b[0] - p[0]) : yawB / h;
  const mbYaw = hasN ? (nextRel - yawA) / (n[0] - a[0]) : yawB / h;
  const yawRel = hermite(yawA, yawB, maYaw, mbYaw, h, u);
  const yawRate = hermiteDeriv(yawA, yawB, maYaw, mbYaw, h, u);
  const yaw = a[4] + yawRel;

  const speed = Math.hypot(dx, dy, dz);
  const pitch = clampNum(Math.atan2(dy, Math.hypot(dx, dz)), -GHOST_PITCH_MAX, GHOST_PITCH_MAX);
  const bank = clampNum(yawRate * GHOST_BANK_GAIN, -GHOST_BANK_MAX, GHOST_BANK_MAX);
  if (![x, y, z, yaw, bank, pitch, speed].every(Number.isFinite)) return null;
  return { x, y, z, yaw, bank, pitch, speed, done };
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
  } else if (!Number.isFinite(Number(lastRun.seconds))) {
    delete lastRun.seconds;
  }

  function recordLastRun(score, seconds) {
    const value = Math.max(0, Math.floor(Number(score) || 0));
    const secs = Number(seconds);
    const alreadyShared = !!(lastRun && lastRun.score === value && lastRun.submitted);
    lastRun = {
      score: value,
      seed: day.seed,
      date: day.date,
      at: now(),
      submitted: alreadyShared,
    };
    if (Number.isFinite(secs) && secs > 0) lastRun.seconds = Math.round(secs * 10) / 10;
    writeJson(storage, ONLINE_KEYS.lastRun, lastRun);
    return lastRun;
  }

  function markRunSubmitted(score) {
    const value = Math.max(0, Math.floor(Number(score) || 0));
    if (!lastRun || lastRun.score !== value) return;
    lastRun.submitted = true;
    writeJson(storage, ONLINE_KEYS.lastRun, lastRun);
  }

  // ---------- Local per-pilot best (LD-038) ----------
  // Only escalate a pilot's score when it beats their stored best for that
  // seed, so repeated sessions do not flood the board with duplicates.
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

  // ---------- Cloud save ----------
  let meta = null;
  let saveRev = 0;
  let savedRev = 0;
  let saveTimer = SAVE_PUSH_SECONDS;
  let lastPushed = "";
  let pushing = null;

  // LD-058: optional account session on this device. The bearer token lives
  // in localStorage just like the legacy save token; the password is never
  // stored. Signed-out play continues to use the local profile/token flow.
  function validAccount(value) {
    return !!value && typeof value === "object" && !Array.isArray(value) &&
      Number.isInteger(value.accountId) && value.accountId > 0 &&
      typeof value.username === "string" && ACCOUNT_USERNAME.test(value.username) &&
      typeof value.token === "string" && SAVE_TOKEN.test(value.token);
  }

  let account = readJson(storage, ONLINE_KEYS.account);
  if (!validAccount(account)) {
    account = null;
    if (safeGet(storage, ONLINE_KEYS.account) !== null) safeRemove(storage, ONLINE_KEYS.account);
  }
  let accountSaves = [];
  let accountExpired = false;

  function accountSummary() {
    return account
      ? { accountId: account.accountId, username: account.username, signedIn: true }
      : null;
  }

  function persistAccount() {
    if (account) writeJson(storage, ONLINE_KEYS.account, account);
    else safeRemove(storage, ONLINE_KEYS.account);
  }

  function setAccount(value) {
    if (!validAccount(value)) return null;
    account = { accountId: value.accountId, username: value.username, token: value.token };
    accountSaves = [];
    accountExpired = false;
    persistAccount();
    return accountSummary();
  }

  function clearAccount(expired = false) {
    account = null;
    accountSaves = [];
    accountExpired = !!expired;
    persistAccount();
  }

  function accountState() {
    return {
      signedIn: !!account,
      accountId: account ? account.accountId : null,
      username: account ? account.username : "",
      profileId,
      saves: accountSaves.map((item) => ({ ...item })),
      expired: accountExpired,
    };
  }

  function accountSessionExpired(res) {
    if (!res || res.status !== 401) return false;
    const message = res.data && typeof res.data.error === "string" ? res.data.error : "";
    return /account token|account sign-in/i.test(message);
  }

  function hasLocalSave() {
    return safeGet(storage, META_KEY) !== null;
  }

  function cleanAccountSaves(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    const seen = new Set();
    for (const item of raw) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      if (typeof item.profileId !== "string" || !PROFILE_ID.test(item.profileId)) continue;
      if (seen.has(item.profileId)) continue;
      seen.add(item.profileId);
      out.push({
        profileId: item.profileId,
        updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : "",
        revision: Number.isInteger(item.revision) && item.revision >= 0 ? item.revision : null,
      });
    }
    return out;
  }

  function switchProfile(nextProfileId) {
    if (typeof nextProfileId !== "string" || !PROFILE_ID.test(nextProfileId)) return false;
    if (profileId === nextProfileId) return false;
    profileId = nextProfileId;
    safeSet(storage, ONLINE_KEYS.profile, profileId);
    return true;
  }

  function discardLegacyCloudAuth() {
    clearSaveToken();
    saveRevision = null;
    safeRemove(storage, ONLINE_KEYS.rev);
    lastPushed = "";
    savedRev = saveRev;
  }

  // LD-039 per-profile auth token (issued by the server on first save and
  // re-issued from the local save's cloudRecovery secret if it is lost).
  let saveToken = safeGet(storage, ONLINE_KEYS.token) || "";
  if (typeof saveToken !== "string" || !SAVE_TOKEN.test(saveToken)) saveToken = "";
  let saveRevision = null;
  {
    const storedRev = safeGet(storage, ONLINE_KEYS.rev);
    if (typeof storedRev === "string" && /^\d{1,15}$/.test(storedRev)) {
      const parsed = Number(storedRev);
      if (Number.isSafeInteger(parsed)) saveRevision = parsed;
    }
  }

  function setSaveToken(value) {
    const token = typeof value === "string" && SAVE_TOKEN.test(value) ? value : "";
    if (!token) return "";
    saveToken = token;
    safeSet(storage, ONLINE_KEYS.token, token);
    return token;
  }

  function clearSaveToken() {
    saveToken = "";
    safeRemove(storage, ONLINE_KEYS.token);
  }

  // LD-039 CAS revision: sent as x-save-revision so a stale writer gets 409
  // instead of overwriting another device's progress.
  function noteRevision(value) {
    const revision = typeof value === "number" && Number.isSafeInteger(value) && value >= 0
      ? value
      : null;
    if (revision === null) return null;
    saveRevision = revision;
    safeSet(storage, ONLINE_KEYS.rev, String(revision));
    return revision;
  }

  function noteResponse(res) {
    if (!res || !res.ok) return;
    const headerRev = Number.isSafeInteger(res.saveRevision) ? res.saveRevision : null;
    const bodyRev = res.data && typeof res.data.revision === "number" ? res.data.revision : null;
    if (headerRev !== null) noteRevision(headerRev);
    else if (bodyRev !== null) noteRevision(bodyRev);
  }

  // LD-057: after a cloud delete the local save is still valid, but it has no
  // remote credentials. The next local change will create a fresh cloud copy
  // and receive a new token; do not push the current state immediately.
  function clearCloudCredentials() {
    clearSaveToken();
    saveRevision = null;
    lastPushed = "";
    savedRev = saveRev;
    safeRemove(storage, ONLINE_KEYS.rev);
  }

  // Snapshot of the local save blob for a user-downloaded backup. It includes
  // the recovery secret, so the user can restore the cloud profile later.
  function backupSave() {
    if (!meta) return null;
    try {
      return { ...meta.exportSave(), profileId };
    } catch (err) {
      return null;
    }
  }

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

  async function recoverSaveToken() {
    if (!meta) return { ok: false, reason: "no-meta" };
    let local = null;
    try {
      local = meta.exportSave();
    } catch (err) {
      local = null;
    }
    const recovery = local && typeof local.cloudRecovery === "string" ? local.cloudRecovery : "";
    if (!recovery) return { ok: false, reason: "no-recovery" };
    const res = await net.recoverSave(profileId, recovery);
    const token = res && res.ok && res.data && typeof res.data.token === "string" ? res.data.token : "";
    if (!token || !SAVE_TOKEN.test(token)) {
      return {
        ok: false,
        reason: res && res.status === 401 ? "recover-rejected" : (res && res.error) || "recover-failed",
        status: res ? res.status : 0,
      };
    }
    setSaveToken(token);
    if (res && res.ok && res.data && typeof res.data.revision === "number") {
      noteRevision(res.data.revision);
    }
    return { ok: true, token };
  }

  async function pullSave() {
    if (!meta) return { ok: false, imported: false, reason: "no-meta" };
    if (!net.enabled || !isOnline()) return { ok: false, imported: false, reason: "offline" };
    const hasLocal = safeGet(storage, META_KEY) !== null;
    const usingAccount = !!account;
    let res = await net.getSave(profileId, usingAccount
      ? { accountToken: account.token }
      : { token: saveToken });
    let recovered = false;
    if (res.status === 401 && usingAccount) {
      if (accountSessionExpired(res)) {
        clearAccount(true);
        return {
          ok: false, imported: false, reason: "account-expired",
          unauthorized: true, expired: true, status: 401,
        };
      }
      return { ok: false, imported: false, reason: "unauthorized", unauthorized: true, status: 401 };
    }
    if (res.status === 401 && hasLocal) {
      const rec = await recoverSaveToken();
      if (rec.ok) {
        recovered = true;
        res = await net.getSave(profileId, { token: saveToken });
      }
    }
    if (res.status === 401) {
      return { ok: false, imported: false, reason: "unauthorized", unauthorized: true, status: 401 };
    }
    if (res.ok && res.saveToken) setSaveToken(res.saveToken);
    noteResponse(res);
    if (!res.ok || !res.data || typeof res.data !== "object" || Array.isArray(res.data)) {
      return {
        ok: false,
        imported: false,
        reason: res.error || "http",
        status: res.status || 0,
        unauthorized: res.status === 401,
      };
    }
    const blob = res.data;
    let localRaw = null;
    try {
      localRaw = meta.exportSave() || {};
    } catch (err) {
      localRaw = {};
    }
    const remoteAt = Math.max(headerTime(res.updatedAt), Number(blob.updatedAt) || 0);
    if (!hasLocal) {
      try {
        meta.importSave(blob);
      } catch (err) {
        return { ok: false, imported: false, reason: "import-failed" };
      }
      let after = blob;
      try {
        after = meta.exportSave() || blob;
      } catch (err) {
        after = blob;
      }
      const changedRemote = !sameSaveBlob(after, blob);
      if (changedRemote) markSaveDirty();
      return { ok: true, imported: true, merged: false, recovered, changedRemote, updatedAt: remoteAt };
    }
    // LD-039: merge wallets/unlocks instead of discarding either side.
    const merged = mergeSaves(localRaw, blob);
    const changedLocal = !sameSaveBlob(localRaw, merged);
    if (changedLocal) {
      try {
        meta.importSave(merged);
      } catch (err) {
        return { ok: false, imported: false, reason: "import-failed" };
      }
    }
    const changedRemote = !sameSaveBlob(merged, blob);
    if (changedRemote) markSaveDirty();
    return {
      ok: true,
      imported: changedLocal,
      merged: changedLocal,
      recovered,
      changedRemote,
      updatedAt: remoteAt,
    };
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
    pushing = (async () => {
      let currentRev = rev;
      let payloadNow = payload;
      const send = (body) => net.putSave(profileId, body, {
        keepalive: !!opts.keepalive,
        ...(account
          ? { accountToken: account.token }
          : { token: saveToken }),
        revision: saveRevision,
      }).then((out) => {
        if (out && out.ok) noteResponse(out);
        return out;
      });
      const retryAuth = async (out, body) => {
        if (!out || out.status !== 401) return out;
        if (account) {
          if (accountSessionExpired(out)) {
            clearAccount(true);
            return { ...out, accountExpired: true };
          }
          return out;
        }
        const rec = await recoverSaveToken();
        return rec.ok ? send(body) : out;
      };
      let res = await send(blob);
      if (res.status === 401) res = await retryAuth(res, blob);
      // LD-039 conflict: another device wrote first. Pull, merge both sides
      // and retry once with the merged blob and the fresh revision.
      if (res.status === 409) {
        const pulled = await pullSave();
        if (pulled && pulled.ok) {
          let mergedBlob;
          try {
            mergedBlob = { ...meta.exportSave(), profileId };
          } catch (err) {
            mergedBlob = null;
          }
          if (mergedBlob) {
            currentRev = saveRev;
            blob = mergedBlob;
            payloadNow = JSON.stringify(mergedBlob);
            res = await send(blob);
            if (res.status === 401) res = await retryAuth(res, blob);
          } else {
            res = pulled;
          }
        }
      }
      if (res.ok) {
        if (res.saveToken) setSaveToken(res.saveToken);
        if (res.data && typeof res.data.token === "string") setSaveToken(res.data.token);
        noteResponse(res);
        savedRev = currentRev;
        lastPushed = payloadNow;
      }
      pushing = null;
      return res;
    })().catch(() => {
      pushing = null;
      return { ok: false, status: 0, error: "offline", data: null, updatedAt: null };
    });
    return pushing;
  }

  // LD-057: delete only the cloud copy, keeping local progression. Clears the
  // stored token/revision so a stale credential is never reused; the next
  // local change creates a new cloud save and a new token.
  async function deleteCloudSave() {
    if (!net.enabled || !isOnline()) {
      return { ok: false, deleted: false, reason: "offline" };
    }
    const usingAccount = !!account;
    const auth = () => (usingAccount ? { accountToken: account ? account.token : "" } : { token: saveToken });
    let res = await net.deleteSave(profileId, auth());
    if (res.status === 401 && usingAccount) {
      if (accountSessionExpired(res)) {
        clearAccount(true);
        return {
          ok: false, deleted: false, reason: "account-expired",
          unauthorized: true, expired: true, status: 401,
        };
      }
      return { ok: false, deleted: false, reason: "unauthorized", unauthorized: true, status: 401 };
    }
    if (res.status === 401) {
      const rec = await recoverSaveToken();
      if (rec.ok) res = await net.deleteSave(profileId, { token: saveToken });
    }
    if (res.ok) {
      const deleted = !(res.data && res.data.deleted === false);
      clearCloudCredentials();
      accountSaves = accountSaves.filter((item) => item.profileId !== profileId);
      return { ok: true, deleted, reason: deleted ? "deleted" : "missing" };
    }
    if (res.status === 404) {
      clearCloudCredentials();
      accountSaves = accountSaves.filter((item) => item.profileId !== profileId);
      return { ok: true, deleted: false, reason: "missing" };
    }
    if (res.status === 401) {
      return { ok: false, deleted: false, reason: "unauthorized", unauthorized: true, status: 401 };
    }
    return {
      ok: false,
      deleted: false,
      reason: res.error || "http",
      status: res.status || 0,
    };
  }

  // ---------- Optional accounts (LD-058) ----------
  // The account bearer token is stored in localStorage alongside the legacy
  // save token. Password bytes are sent once to register/login and never
  // stored. All account operations degrade to { ok: false, reason } so the
  // local game keeps running offline.

  function accountFailure(res, fallback) {
    const message = res && res.data && typeof res.data.error === "string" ? res.data.error : "";
    if (!res || !res.ok) {
      if (res && res.status === 401) return "invalid-credentials";
      if (res && res.status === 409) return "username-taken";
      if (res && res.status === 400) return "rejected";
    }
    return message || fallback;
  }

  async function refreshAccountSaves() {
    if (!account) return { ok: false, reason: "signed-out", saves: [] };
    if (!net.enabled || !isOnline()) {
      return { ok: false, reason: "offline", saves: accountSaves.map((item) => ({ ...item })) };
    }
    const res = await net.accountSaves(account.token);
    if (res.ok && res.data && Array.isArray(res.data.saves)) {
      accountSaves = cleanAccountSaves(res.data.saves);
      return { ok: true, saves: accountSaves.map((item) => ({ ...item })) };
    }
    if (res.status === 401) {
      clearAccount(true);
      return { ok: false, reason: "account-expired", expired: true, saves: [] };
    }
    return {
      ok: false,
      reason: res.error || "http",
      status: res.status || 0,
      saves: accountSaves.map((item) => ({ ...item })),
    };
  }

  function noteAccountSave(profileIdValue, revision, updatedAt) {
    const existing = accountSaves.find((item) => item.profileId === profileIdValue);
    const entry = {
      profileId: profileIdValue,
      updatedAt: typeof updatedAt === "string" ? updatedAt : (existing ? existing.updatedAt : ""),
      revision: Number.isInteger(revision) && revision >= 0 ? revision : (existing ? existing.revision : null),
    };
    accountSaves = [entry, ...accountSaves.filter((item) => item.profileId !== profileIdValue)];
  }

  async function linkCurrentSave() {
    if (!account) return { ok: false, linked: false, reason: "signed-out" };
    if (!net.enabled || !isOnline()) return { ok: false, linked: false, reason: "offline" };
    let recovery = "";
    if (meta) {
      try {
        const local = meta.exportSave();
        recovery = local && typeof local.cloudRecovery === "string" ? local.cloudRecovery : "";
      } catch (err) {
        recovery = "";
      }
    }
    if (!saveToken && !recovery && saveRevision === null) {
      return { ok: true, linked: false, reason: "none" };
    }
    const res = await net.accountLinkSave(profileId, {
      accountToken: account.token,
      token: saveToken,
      recovery,
    });
    if (res.ok && res.data && res.data.linked) {
      clearSaveToken();
      const revision = Number.isInteger(res.data.revision) && res.data.revision >= 0 ? res.data.revision : null;
      if (revision !== null) noteRevision(revision);
      else {
        saveRevision = null;
        safeRemove(storage, ONLINE_KEYS.rev);
      }
      savedRev = saveRev;
      lastPushed = "";
      noteAccountSave(profileId, revision, typeof res.data.updatedAt === "string" ? res.data.updatedAt : "");
      return {
        ok: true,
        linked: true,
        alreadyLinked: !!res.data.alreadyLinked,
        revision,
      };
    }
    if (res.status === 404) return { ok: true, linked: false, reason: "none" };
    if (res.status === 401) {
      if (accountSessionExpired(res)) {
        clearAccount(true);
        return { ok: false, linked: false, reason: "account-expired", expired: true, status: 401 };
      }
      return { ok: false, linked: false, reason: "unauthorized", status: 401 };
    }
    if (res.status === 409) return { ok: false, linked: false, reason: "other-account", status: 409 };
    return {
      ok: false,
      linked: false,
      reason: res.error || "http",
      status: res.status || 0,
      error: res.data && typeof res.data.error === "string" ? res.data.error : null,
    };
  }

  async function restoreAccountSave(targetProfileId) {
    if (!account) return { ok: false, restored: false, reason: "signed-out" };
    if (!net.enabled || !isOnline()) return { ok: false, restored: false, reason: "offline" };
    let saves = accountSaves;
    if (!saves.length) {
      const listed = await refreshAccountSaves();
      if (!listed.ok) {
        return {
          ok: false,
          restored: false,
          reason: listed.reason || "list-failed",
          expired: !!listed.expired,
        };
      }
      saves = accountSaves;
    }
    const wanted = typeof targetProfileId === "string" && targetProfileId ? targetProfileId : null;
    let chosen = null;
    if (wanted) {
      chosen = saves.find((item) => item.profileId === wanted) || null;
      if (!chosen) return { ok: false, restored: false, reason: "missing-save", profileId: wanted };
    } else {
      chosen = saves.find((item) => item.profileId === profileId) || saves[0] || null;
    }
    if (!chosen) {
      return { ok: true, restored: false, reason: "no-saves", saves: [] };
    }
    const previousProfileId = profileId;
    let switched = false;
    if (chosen.profileId !== profileId) {
      switched = switchProfile(chosen.profileId);
    }
    discardLegacyCloudAuth();
    const pulled = await pullSave();
    if (!pulled || !pulled.ok) {
      return {
        ok: false,
        restored: false,
        profileId,
        previousProfileId,
        switched,
        reason: pulled ? pulled.reason : "pull-failed",
        unauthorized: !!(pulled && pulled.unauthorized),
        expired: !!(pulled && pulled.expired),
        saves: accountSaves.map((item) => ({ ...item })),
      };
    }
    let pushed = false;
    let pushStatus = 0;
    if (savePending()) {
      const pushedRes = await flushSave();
      pushed = !!(pushedRes && pushedRes.ok);
      pushStatus = pushedRes && pushedRes.status ? pushedRes.status : 0;
    }
    if (saveRevision !== null) noteAccountSave(profileId, saveRevision, chosen.updatedAt);
    return {
      ok: true,
      restored: true,
      profileId,
      previousProfileId,
      switched,
      imported: !!pulled.imported,
      merged: !!pulled.merged,
      recovered: !!pulled.recovered,
      changedRemote: !!pulled.changedRemote,
      pushed,
      pushStatus,
      revision: saveRevision,
      saves: accountSaves.map((item) => ({ ...item })),
    };
  }

  async function registerAccount(username, password) {
    if (!net.enabled || !isOnline()) return { ok: false, reason: "offline", message: "Offline" };
    const res = await net.accountRegister(username, password);
    if (!res.ok) {
      return {
        ok: false,
        reason: accountFailure(res, "register-failed"),
        status: res.status || 0,
        message: res.data && typeof res.data.error === "string" ? res.data.error : "Could not create account",
      };
    }
    const data = res.data || {};
    const accountValue = {
      accountId: data.accountId,
      username: data.username,
      token: typeof data.token === "string" && data.token ? data.token : res.saveToken,
    };
    if (!setAccount(accountValue)) {
      return { ok: false, reason: "invalid-response", status: res.status, message: "Account response was incomplete" };
    }
    const link = await linkCurrentSave();
    if (link.expired) {
      return { ok: false, reason: "account-expired", signedIn: false, account: null };
    }
    let pushed = false;
    let pushStatus = 0;
    if (link.ok && link.linked) {
      await refreshAccountSaves();
    } else if (!link.ok && link.reason === "other-account") {
      // The local cloud profile already belongs to someone else; keep the
      // session and local progress without reusing that profile.
      const fresh = makeProfileId(cryptoObj, rand);
      switchProfile(fresh);
    } else if (hasLocalSave()) {
      // No cloud copy exists yet for this local profile; create one under the
      // new account immediately so another device can sign in and restore it.
      markSaveDirty();
      const pushRes = await flushSave();
      pushed = !!(pushRes && pushRes.ok);
      pushStatus = pushRes && pushRes.status ? pushRes.status : 0;
      if (pushed) await refreshAccountSaves();
    }
    return {
      ok: true,
      signedIn: true,
      account: accountSummary(),
      linked: !!(link.ok && link.linked),
      alreadyLinked: !!(link.ok && link.alreadyLinked),
      linkReason: link.reason || null,
      revision: saveRevision,
      pushed,
      pushStatus,
      saves: accountSaves.map((item) => ({ ...item })),
    };
  }

  async function loginAccount(username, password, opts = {}) {
    if (!net.enabled || !isOnline()) return { ok: false, reason: "offline", message: "Offline" };
    const res = await net.accountLogin(username, password);
    if (!res.ok) {
      const reason = res.status === 401 ? "invalid-credentials" : accountFailure(res, "login-failed");
      return {
        ok: false,
        reason,
        status: res.status || 0,
        message: res.status === 401 ? "Invalid username or password" : (res.data && res.data.error) || "Could not sign in",
      };
    }
    const data = res.data || {};
    const accountValue = {
      accountId: data.accountId,
      username: data.username,
      token: typeof data.token === "string" && data.token ? data.token : res.saveToken,
    };
    if (!setAccount(accountValue)) {
      return { ok: false, reason: "invalid-response", status: res.status, message: "Account response was incomplete" };
    }
    const listed = await refreshAccountSaves();
    if (!listed.ok) {
      if (listed.reason === "account-expired") {
        return { ok: false, reason: "account-expired", signedIn: false, account: null };
      }
      return {
        ok: false,
        reason: listed.reason || "list-failed",
        signedIn: true,
        account: accountSummary(),
        saves: [],
      };
    }
    if (accountSaves.length === 0) {
      // The account has no cloud saves yet. Link this device's local cloud
      // save if one exists, otherwise keep the local profile and create the
      // first account save when the local save is flushed.
      let link = null;
      if (saveToken || saveRevision !== null || hasLocalSave()) {
        link = await linkCurrentSave();
        if (link.expired) {
          return { ok: false, reason: "account-expired", signedIn: false, account: null };
        }
        if (link.ok && link.linked) await refreshAccountSaves();
      }
      if (accountSaves.length > 0) {
        const restore = await restoreAccountSave();
        return {
          ok: restore.ok,
          signedIn: true,
          account: accountSummary(),
          linked: true,
          restored: restore.restored,
          merge: restore,
          saves: accountSaves.map((item) => ({ ...item })),
          reason: restore.reason || null,
        };
      }
      let pushed = false;
      let pushStatus = 0;
      if (hasLocalSave()) {
        markSaveDirty();
        const pushRes = await flushSave();
        pushed = !!(pushRes && pushRes.ok);
        pushStatus = pushRes && pushRes.status ? pushRes.status : 0;
        if (pushed) await refreshAccountSaves();
      }
      return {
        ok: true,
        signedIn: true,
        account: accountSummary(),
        linked: false,
        linkReason: link ? link.reason : "none",
        restored: false,
        pushed,
        pushStatus,
        saves: accountSaves.map((item) => ({ ...item })),
      };
    }
    const restore = await restoreAccountSave(opts.profileId);
    const out = {
      ok: restore.ok,
      signedIn: true,
      account: accountSummary(),
      linked: false,
      restored: restore.restored,
      merge: restore,
      saves: accountSaves.map((item) => ({ ...item })),
      reason: restore.reason || null,
    };
    if (!restore.ok && restore.expired) {
      out.signedIn = false;
      out.account = null;
    }
    return out;
  }

  async function logoutAccount() {
    if (!account) return { ok: true, signedOut: true, alreadySignedOut: true, server: false, reason: null };
    const token = account.token;
    let server = false;
    let reason = null;
    if (net.enabled && isOnline()) {
      const res = await net.accountLogout(token);
      if (res.ok || res.status === 401) server = true;
      else reason = res.error || "http";
    } else {
      reason = "offline";
    }
    if (account && account.token === token) clearAccount(false);
    return { ok: true, signedOut: true, server, reason };
  }

  async function revokeAccountSessions() {
    if (!account) return { ok: false, reason: "signed-out", revoked: 0 };
    if (!net.enabled || !isOnline()) return { ok: false, reason: "offline", revoked: 0 };
    const res = await net.accountRevoke(account.token);
    if (res.ok && res.data && res.data.ok) {
      const revoked = Number.isInteger(res.data.revoked) && res.data.revoked >= 0 ? res.data.revoked : 0;
      clearAccount(false);
      return { ok: true, signedOut: true, revoked };
    }
    if (res.status === 401) {
      clearAccount(true);
      return { ok: true, signedOut: true, revoked: 0, expired: true };
    }
    return {
      ok: false,
      revoked: 0,
      reason: res.error || "http",
      status: res.status || 0,
    };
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
  // One best entry per pilot (deduped client-side too, while older API
  // deployments may still return duplicate rows), ranked by best score.
  async function fetchLeaderboard(opts = {}) {
    const limit = Math.max(1, Math.min(100, Math.floor(Number(opts.limit) || 5)));
    if (!net.enabled || !isOnline()) {
      return { ok: false, entries: [], reason: "offline", message: "Offline" };
    }
    const res = await net.leaderboard({ limit, seed: day.seed });
    if (!res.ok || !res.data || !Array.isArray(res.data.entries)) {
      const message = res.error === "timeout" ? "Board timed out" : "Board unavailable";
      return { ok: false, entries: [], reason: res.error || "bad-response", message };
    }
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
          seed: Number.isInteger(raw.seed) ? raw.seed >>> 0 : day.seed,
          id: Number.isSafeInteger(raw.id) && raw.id > 0 ? raw.id : null,
        });
      }
    }
    const sorted = Array.from(byPilot.values())
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    const entries = sorted.slice(0, limit);
    for (let i = 0; i < entries.length; i++) entries[i].rank = i + 1;
    return { ok: true, entries };
  }

  async function submitScore(opts = {}) {
    const name = cleanName(opts.name === undefined ? pilotName : opts.name);
    if (!name) {
      return { ok: false, status: 0, error: null, reason: "no-name", message: "Add a name to share", data: null, updatedAt: null };
    }
    const score = Math.floor(Number(opts.score));
    const seed = Number.isInteger(opts.seed) ? (opts.seed >>> 0) : day.seed;
    let seconds = opts.seconds;
    if (seconds === undefined && lastRun && lastRun.score === score && lastRun.seed === seed) {
      seconds = lastRun.seconds;
    }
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
      markRunSubmitted(score);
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
    const payload = { name, score, seed };
    if (Number.isFinite(seconds) && seconds > 0) payload.seconds = Math.round(seconds * 10) / 10;
    const res = await net.submitScore(payload, { keepalive: !!opts.keepalive });
    if (res.ok) {
      const entry = res.data && res.data.entry;
      const stored = entry && Number.isFinite(Number(entry.score))
        ? Math.max(score, Math.floor(Number(entry.score)))
        : score;
      noteBest(name, seed, stored);
      markRunSubmitted(score);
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

  // LD-060: report a public entry. No name or save data leaves the browser -
  // the server already has the row; only its kind and id are sent.
  async function reportEntry(opts = {}) {
    const kind = opts.kind === "ghost" ? "ghost" : opts.kind === "leaderboard" ? "leaderboard" : "";
    const id = Number(opts.id);
    if (!kind || !Number.isSafeInteger(id) || id < 1) {
      return { ok: false, reason: "invalid", report: null };
    }
    if (!net.enabled || !isOnline()) {
      return { ok: false, reason: "offline", report: null };
    }
    const reason = ["abuse", "spam", "offensive", "other"].includes(opts.reason) ? opts.reason : "other";
    const res = await net.report({ kind, id, reason });
    if (res.ok) {
      return { ok: true, reason: null, report: res.data && res.data.report ? res.data.report : null };
    }
    return { ok: false, reason: res.error || "http", status: res.status || 0, report: null };
  }

  // ---------- Ghost ships ----------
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
    ghost = null;
    ghostFallback = null;
    if (!net.enabled || !isOnline()) return null;
    const limit = Math.max(1, Math.min(10, Math.floor(Number(opts.limit) || 1)));
    const res = await net.listGhosts({ seed: day.seed, limit });
    const list = res.ok && res.data && Array.isArray(res.data.ghosts) ? res.data.ghosts : [];
    for (const raw of list) {
      const clean = sanitizeGhost(raw);
      if (clean) {
        ghost = clean;
        ghostFallback = null;
        break;
      }
      if (!ghostFallback && raw && typeof raw === "object") {
        // Keep the name/score summary so the legacy marker can still show
        // when the recorded pose frames are missing or malformed.
        ghostFallback = {
          name: cleanName(raw.name) || "Wanderer",
          score: Math.max(0, Math.floor(Number(raw.score) || 0)),
          seed: Number.isInteger(raw.seed) ? raw.seed >>> 0 : day.seed,
          frames: raw.frames === undefined ? null : raw.frames,
        };
      }
    }
    return ghost || ghostFallback;
  }

  // Debug/test hook: inject a ghost (sanitized when possible, otherwise kept
  // as a marker fallback) without touching the network. Pass null to clear.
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
          seed: Number.isInteger(raw.seed) ? raw.seed >>> 0 : day.seed,
          frames: raw.frames === undefined ? null : raw.frames,
        };
    return ghost || ghostFallback;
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
    recordLastRun(score, runSeconds);
    flushing = (async () => {
      const out = { ok: true, score: null, ghost: null, save: null };
      if (pilotName && score > 0 && lastRun && !lastRun.submitted) {
        out.score = await submitScore({
          score,
          seed: lastRun.seed,
          seconds: lastRun.seconds,
          keepalive: !!opts.keepalive,
        });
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
    get ghostFallback() { return ghostFallback; },
    get runSeconds() { return runSeconds; },
    dayLabel,
    seedHex,
    resolveDaySeed,

    setPilotName,
    recordLastRun,
    markRunSubmitted,
    localBest,
    noteBest,

    attachMeta,
    pullSave,
    markSaveDirty,
    flushSave,
    deleteCloudSave,
    backupSave,
    update,

    accountState,
    refreshAccountSaves,
    registerAccount,
    loginAccount,
    logoutAccount,
    revokeAccountSessions,
    restoreAccountSave,
    linkCurrentSave,

    fetchLeaderboard,
    submitScore,
    reportEntry,

    beginRun,
    resumeRun,
    recordGhost,
    postGhost,
    fetchGhost,
    setGhost,
    ghostAt,
    flushRun,
  };
}
