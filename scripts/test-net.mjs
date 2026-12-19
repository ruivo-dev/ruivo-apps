// Node checks for the LD-008 online layer: API base resolution, the timeout
// and offline fallbacks, daily seed caching, cloud saves, the leaderboard and
// ghost recording/replay. Every request goes to a mocked fetch - the real
// network is never touched.
//   node scripts/test-net.mjs
import assert from "node:assert/strict";
import {
  API_BASE_DEFAULT,
  API_BASE_KEY,
  createNet,
  normalizeBaseUrl,
  resolveApiBase,
} from "../apps/lumen-drift/net.js";
import {
  GHOST_BANK_MAX,
  GHOST_MAX_FRAMES,
  GHOST_MIN_FRAMES,
  NAME_MAX,
  ONLINE_KEYS,
  SAVE_PUSH_SECONDS,
  SCORE_MAX,
  SCORE_RATE_MAX,
  checkScoreBounds,
  cleanName,
  createOnline,
  formatDayLabel,
  ghostPose,
  ghostReplay,
  maxScoreFor,
  sanitizeGhost,
  utcDay,
} from "../apps/lumen-drift/online.js";
import { createMetaState } from "../apps/lumen-drift/meta.js";
import { DEFAULT_SEED } from "../apps/lumen-drift/world.js";

// ---------- Fixtures ----------

function fakeStorage(init = {}) {
  const map = new Map(Object.entries(init));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    dump: () => Object.fromEntries(map),
  };
}

function jsonResponse(data, { status = 200, headers = {} } = {}) {
  const lower = {};
  for (const [key, value] of Object.entries(headers)) lower[key.toLowerCase()] = String(value);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => lower[String(name).toLowerCase()] ?? null },
    json: async () => data,
  };
}

function mockFetch(handler) {
  const calls = [];
  const impl = (url, opts = {}) => {
    const call = {
      url: String(url),
      method: (opts.method || "GET").toUpperCase(),
      opts,
      body: opts.body ? JSON.parse(opts.body) : undefined,
    };
    calls.push(call);
    return handler(call, calls.length - 1);
  };
  impl.calls = calls;
  return impl;
}

const DAY = Date.parse("2026-12-18T09:00:00Z");
const NEXT_DAY = Date.parse("2026-12-19T09:00:00Z");

// ---------- Base URL resolution ----------

assert.equal(normalizeBaseUrl("https://api.ruivo.dev/"), "https://api.ruivo.dev");
assert.equal(normalizeBaseUrl("http://localhost:8000/"), "http://localhost:8000");
assert.equal(normalizeBaseUrl("off"), "");
assert.equal(normalizeBaseUrl(""), "");
assert.equal(normalizeBaseUrl("ftp://nope"), null);
assert.equal(normalizeBaseUrl(null), null);

const baseStore = fakeStorage();
assert.equal(resolveApiBase({ search: "", storage: baseStore }), API_BASE_DEFAULT);
assert.equal(resolveApiBase({ search: "?api=http://localhost:8000", storage: baseStore }), "http://localhost:8000");
assert.equal(baseStore.getItem(API_BASE_KEY), "http://localhost:8000", "a dev override is remembered");
assert.equal(resolveApiBase({ search: "", storage: baseStore }), "http://localhost:8000");
assert.equal(resolveApiBase({ search: "?api=off", storage: baseStore }), "", "?api=off disables the API");
assert.equal(resolveApiBase({ search: "?api=nonsense", storage: baseStore }), "http://localhost:8000", "an invalid override is ignored");

// ---------- net.js: request shape and failure results ----------

const okFetch = mockFetch(() => jsonResponse({ date: "2026-12-18", seed: 7 }));
const net = createNet({ baseUrl: "https://api.test", fetch: okFetch, timeoutMs: 50 });
const seedRes = await net.seedToday();
assert.equal(seedRes.ok, true);
assert.equal(seedRes.error, null);
assert.deepEqual(seedRes.data, { date: "2026-12-18", seed: 7 });
assert.equal(okFetch.calls[0].url, "https://api.test/api/seed/today");
assert.equal(okFetch.calls[0].method, "GET");

await net.leaderboard({ limit: 3, seed: 42 });
assert.equal(okFetch.calls.at(-1).url, "https://api.test/api/leaderboard?limit=3&seed=42");

const errRes = await createNet({
  baseUrl: "https://api.test",
  fetch: mockFetch(() => jsonResponse({ error: "nope" }, { status: 500 })),
}).seedToday();
assert.equal(errRes.ok, false);
assert.equal(errRes.status, 500);
assert.equal(errRes.error, "http");
assert.deepEqual(errRes.data, { error: "nope" });

const offRes = await createNet({
  baseUrl: "https://api.test",
  fetch: () => { throw new Error("no network"); },
}).seedToday();
assert.equal(offRes.ok, false);
assert.equal(offRes.error, "offline");

const slowFetch = (url, opts) => new Promise((resolve, reject) => {
  opts.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
});
const timeoutRes = await createNet({ baseUrl: "https://api.test", fetch: slowFetch, timeoutMs: 20 }).seedToday();
assert.equal(timeoutRes.ok, false);
assert.equal(timeoutRes.error, "timeout");

let disabledCalls = 0;
const disabledNet = createNet({ baseUrl: "off", fetch: () => { disabledCalls += 1; return jsonResponse({}); } });
assert.equal(disabledNet.enabled, false);
assert.equal((await disabledNet.seedToday()).ok, false);
assert.equal(disabledCalls, 0, "a disabled API never calls fetch");

// ---------- LD-039: save auth headers, token/recovery routes ----------
const TOKEN_A = "A".repeat(32);
const TOKEN_B = "B".repeat(32);
const authFetch = mockFetch(() => jsonResponse({ profileId: "p1", updatedAt: "123", revision: 3 }, {
  headers: {
    "x-save-token": TOKEN_B,
    "x-save-updated-at": "2026-12-19T00:00:00Z",
    "x-save-revision": "3",
  },
}));
const authNet = createNet({ baseUrl: "https://api.test", fetch: authFetch, timeoutMs: 50 });
const saveGet = await authNet.getSave("p 1", { token: TOKEN_A });
assert.equal(saveGet.ok, true);
assert.equal(saveGet.saveToken, TOKEN_B);
assert.equal(saveGet.updatedAt, "2026-12-19T00:00:00Z");
assert.equal(saveGet.saveRevision, 3);
assert.equal(authFetch.calls.at(-1).url, "https://api.test/api/save/p%201");
assert.equal(authFetch.calls.at(-1).opts.headers["x-save-token"], TOKEN_A);
assert.equal(authFetch.calls.at(-1).opts.headers["x-save-client"], "2");

await authNet.putSave("p1", { lumen: 3 }, { token: TOKEN_A, revision: 2 });
assert.equal(authFetch.calls.at(-1).method, "PUT");
assert.equal(authFetch.calls.at(-1).opts.headers["x-save-token"], TOKEN_A);
assert.equal(authFetch.calls.at(-1).opts.headers["x-save-client"], "2");
assert.equal(authFetch.calls.at(-1).opts.headers["x-save-revision"], "2");
assert.deepEqual(authFetch.calls.at(-1).body, { lumen: 3 });
await authNet.putSave("p1", { lumen: 4 }, { token: TOKEN_A });
assert.equal("x-save-revision" in authFetch.calls.at(-1).opts.headers, false, "no revision header without a known revision");

const recoverCall = await authNet.recoverSave("p1", "R".repeat(24));
assert.equal(authFetch.calls.at(-1).url, "https://api.test/api/save/p1/recover");
assert.equal(recoverCall.status, 200);
assert.equal(authFetch.calls.at(-1).method, "POST");
assert.deepEqual(authFetch.calls.at(-1).body, { recovery: "R".repeat(24) });
assert.equal(authFetch.calls.at(-1).opts.headers["x-save-client"], "2");
// LD-057: authenticated save delete helper.
await authNet.deleteSave("p 1", { token: TOKEN_A });
assert.equal(authFetch.calls.at(-1).url, "https://api.test/api/save/p%201");
assert.equal(authFetch.calls.at(-1).method, "DELETE");
assert.equal(authFetch.calls.at(-1).opts.headers["x-save-token"], TOKEN_A);
assert.equal(authFetch.calls.at(-1).opts.headers["x-save-client"], "2");
assert.equal("x-save-revision" in authFetch.calls.at(-1).opts.headers, false);
// Without a token no x-save-token header is sent.
await authNet.getSave("p1");
assert.equal("x-save-token" in authFetch.calls.at(-1).opts.headers, false);

// ---------- Daily seed: network, per-date cache, fallback ----------

const dayStore = fakeStorage();
const seedFetch = mockFetch(() => jsonResponse({ date: "2026-12-18", seed: 123456 }));
const firstBoot = createOnline({ storage: dayStore, fetch: seedFetch, now: () => DAY, isOnline: () => true, crypto: null });
const firstDay = await firstBoot.resolveDaySeed();
assert.equal(firstDay.seed, 123456);
assert.equal(firstDay.source, "network");
assert.equal(firstBoot.dayLabel(), "Dec 18");
assert.equal(firstBoot.seedHex(), "0001E240");
assert.equal(JSON.parse(dayStore.getItem(ONLINE_KEYS.seed)).seed, 123456);

const noNetwork = () => { throw new Error("the network must not be used"); };
const secondBoot = createOnline({ storage: dayStore, fetch: noNetwork, now: () => DAY, isOnline: () => false, crypto: null });
const cachedDay = await secondBoot.resolveDaySeed();
assert.equal(cachedDay.seed, 123456, "same day: the cache wins without network");
assert.equal(cachedDay.source, "cache");

const nextBoot = createOnline({ storage: dayStore, fetch: noNetwork, now: () => NEXT_DAY, isOnline: () => false, crypto: null });
const fallbackDay = await nextBoot.resolveDaySeed();
assert.equal(fallbackDay.source, "fallback", "a new day offline falls back");
assert.equal(fallbackDay.seed, DEFAULT_SEED);

const failBoot = createOnline({
  storage: fakeStorage(),
  fetch: mockFetch(() => jsonResponse({ error: "down" }, { status: 503 })),
  now: () => DAY,
  isOnline: () => true,
  crypto: null,
});
assert.equal((await failBoot.resolveDaySeed()).source, "fallback", "an API error falls back");
assert.equal((await failBoot.resolveDaySeed()).seed, DEFAULT_SEED);

const disabledBoot = createOnline({ storage: fakeStorage(), fetch: noNetwork, search: "?api=off", now: () => DAY, crypto: null });
assert.equal((await disabledBoot.resolveDaySeed()).source, "fallback");
assert.equal(disabledBoot.net.enabled, false);

// ---------- Cloud saves: pull policy and throttled push ----------

const saveStore = fakeStorage();
const saveMeta = createMetaState({ storage: saveStore, now: () => 1000 });
const remoteBlob = {
  v: 1, lumen: 77, earned: 90,
  owned: ["skin:ember-moth"], equipped: { skin: "ember-moth" }, updatedAt: 2000,
};
const saveFetch = mockFetch((call) => {
  if (call.method === "GET") return jsonResponse(remoteBlob, { headers: { "x-save-updated-at": "2000" } });
  return jsonResponse({ profileId: "p", updatedAt: 3000 });
});
const saveOnline = createOnline({ storage: saveStore, fetch: saveFetch, isOnline: () => true, now: () => DAY, crypto: null });
saveOnline.attachMeta({
  exportSave: () => saveMeta.exportSave(),
  importSave: (blob) => saveMeta.importSave(blob),
  snapshot: () => saveMeta.snapshot(),
});
const pulled = await saveOnline.pullSave();
assert.equal(pulled.imported, true, "a missing local save is restored from the cloud");
assert.equal(saveMeta.snapshot().lumen, 77);
assert.equal(saveMeta.equippedItem("skin").id, "ember-moth");

// Local save is newer: the cloud copy is ignored.
saveMeta.awardEvent({ kind: "payout" });
const localLumen = saveMeta.snapshot().lumen;
const olderOnline = createOnline({
  storage: saveStore,
  fetch: mockFetch(() => jsonResponse({ lumen: 1, updatedAt: 1 }, { headers: { "x-save-updated-at": "1" } })),
  isOnline: () => true,
  now: () => DAY,
  crypto: null,
});
olderOnline.attachMeta({
  exportSave: () => saveMeta.exportSave(),
  importSave: (blob) => saveMeta.importSave(blob),
  snapshot: () => saveMeta.snapshot(),
});
assert.equal((await olderOnline.pullSave()).imported, false, "an older cloud save never overwrites a newer local one");
assert.equal(saveMeta.snapshot().lumen, localLumen);

// A 404 (no cloud save yet) keeps the local profile and reports failure.
const missingOnline = createOnline({
  storage: saveStore,
  fetch: mockFetch(() => jsonResponse({ error: "no save" }, { status: 404 })),
  isOnline: () => true,
  now: () => DAY,
  crypto: null,
});
missingOnline.attachMeta({
  exportSave: () => saveMeta.exportSave(),
  importSave: (blob) => saveMeta.importSave(blob),
  snapshot: () => saveMeta.snapshot(),
});
assert.equal((await missingOnline.pullSave()).imported, false);
assert.equal(saveMeta.snapshot().lumen, localLumen);

// Push: the profile id is persisted, the blob goes to /api/save/:id.
const pushStore = fakeStorage();
const pushMeta = createMetaState({ storage: pushStore, now: () => 100 });
pushMeta.awardEvent({ kind: "payout" });
const putFetch = mockFetch(() => jsonResponse({ profileId: "p", updatedAt: 1 }));
const pushOnline = createOnline({ storage: pushStore, fetch: putFetch, isOnline: () => true, now: () => DAY, crypto: null });
pushOnline.attachMeta({
  exportSave: () => pushMeta.exportSave(),
  importSave: (blob) => pushMeta.importSave(blob),
  snapshot: () => pushMeta.snapshot(),
});
assert.match(pushOnline.profileId, /^[A-Za-z0-9_-]{1,64}$/);
assert.equal(pushStore.getItem(ONLINE_KEYS.profile), pushOnline.profileId, "the profile id survives a reload");
const reloadOnline = createOnline({ storage: pushStore, fetch: () => { throw new Error("offline"); }, isOnline: () => false, crypto: null });
assert.equal(reloadOnline.profileId, pushOnline.profileId);

pushOnline.markSaveDirty();
const pushRes = await pushOnline.flushSave();
assert.equal(pushRes.ok, true);
const putCall = putFetch.calls.at(-1);
assert.equal(putCall.method, "PUT");
assert.equal(putCall.url, "https://api.ruivo.dev/api/save/" + pushOnline.profileId);
assert.equal(putCall.body.profileId, pushOnline.profileId);
assert.equal(putCall.body.lumen, pushMeta.snapshot().lumen);

// An unchanged blob is not pushed twice.
pushOnline.markSaveDirty();
assert.equal((await pushOnline.flushSave()).unchanged, true);
assert.equal(putFetch.calls.length, 1);

// The frame tick throttles pushes instead of firing per change.
const beforeTick = putFetch.calls.length;
pushMeta.awardEvent({ kind: "payout" });
pushOnline.markSaveDirty();
pushOnline.update(1);
assert.equal(putFetch.calls.length, beforeTick, "not yet: the throttle is still running");
pushOnline.update(SAVE_PUSH_SECONDS);
await new Promise((resolve) => setTimeout(resolve, 0));
assert.equal(putFetch.calls.length, beforeTick + 1, "the tick pushed after the throttle");

// ---------- LD-039: issued token, lost-token recovery, conflict merge ----------

// First PUT makes the server issue the token; later requests send it.
{
  const tokenStore = fakeStorage();
  const tokenMeta = createMetaState({ storage: tokenStore, now: () => 100 });
  tokenMeta.awardEvent({ kind: "payout" });
  const issued = "S".repeat(32);
  let tokenFetch;
  tokenFetch = mockFetch((call) => {
    if (call.method === "PUT") {
      const sent = call.opts.headers["x-save-token"];
      if (!sent) return jsonResponse({ profileId: "p_token", updatedAt: 3000, token: issued }, { headers: { "x-save-token": issued } });
      assert.equal(sent, issued, "later pushes carry the issued token");
      return jsonResponse({ profileId: "p_token", updatedAt: 4000 });
    }
    return jsonResponse({ error: "unexpected" }, { status: 500 });
  });
  const tokenOnline = createOnline({ storage: tokenStore, fetch: tokenFetch, isOnline: () => true, now: () => DAY, crypto: null });
  tokenOnline.attachMeta({
    exportSave: () => tokenMeta.exportSave(),
    importSave: (blob) => tokenMeta.importSave(blob),
    snapshot: () => tokenMeta.snapshot(),
  });
  tokenOnline.markSaveDirty();
  const firstPut = await tokenOnline.flushSave();
  assert.equal(firstPut.ok, true);
  assert.equal(tokenStore.getItem(ONLINE_KEYS.token), issued, "the issued token is persisted");
  assert.equal(tokenFetch.calls[0].opts.headers["x-save-client"], "2");
  assert.equal(tokenFetch.calls[0].opts.headers["x-save-token"], undefined);
  assert.match(tokenFetch.calls[0].body.cloudRecovery, /^[A-Za-z0-9_-]{16,128}$/);

  tokenMeta.awardEvent({ kind: "payout" });
  tokenOnline.markSaveDirty();
  const secondPut = await tokenOnline.flushSave();
  assert.equal(secondPut.ok, true);
  assert.equal(tokenFetch.calls.at(-1).opts.headers["x-save-token"], issued);
}

// Lost token + divergent local/remote edits: recover from local save, merge,
// then push the merged blob; a later rotation recovers on PUT too.
{
  const recovery = "R".repeat(24);
  const localBlob = {
    v: 1,
    profileId: "p_merge",
    cloudRecovery: recovery,
    lumen: 25,
    earned: 40,
    spent: 15,
    owned: { "skin:kite-classic": true, "trail:season-ribbon": true, "skin:ember-moth": true },
    equipped: { skin: "ember-moth", trail: "season-ribbon" },
    regions: { moss: true },
    odometer: 700,
    distancePaid: 500,
    counters: { deliveries: 2, lights: 10, chapters: 1, landmarks: 0, structures: 0 },
    updatedAt: 1000,
  };
  const remoteBlob = {
    v: 1,
    profileId: "p_merge",
    cloudRecovery: recovery,
    lumen: 50,
    earned: 70,
    spent: 20,
    owned: { "skin:kite-classic": true, "trail:season-ribbon": true, "trail:apricot-ember": true },
    equipped: { skin: "kite-classic", trail: "apricot-ember" },
    regions: { crystal: true },
    odometer: 900,
    distancePaid: 900,
    counters: { deliveries: 5, lights: 30, chapters: 0, landmarks: 1, structures: 2 },
    updatedAt: 2000,
  };
  const mergeStore = fakeStorage();
  const mergeMeta = createMetaState({ storage: mergeStore, now: () => 1500 });
  mergeMeta.importSave(localBlob);
  assert.equal(mergeStore.getItem(ONLINE_KEYS.token), null, "the token is lost/absent locally");
  let activeToken = "T1" + "T".repeat(30);
  let recoverCalls = 0;
  let putCalls = 0;
  const mergeFetch = mockFetch((call) => {
    if (call.url.endsWith("/recover")) {
      recoverCalls += 1;
      if (call.body.recovery !== recovery) return jsonResponse({ error: "invalid recovery secret" }, { status: 401 });
      return jsonResponse({ profileId: "p_merge", token: activeToken });
    }
    if (call.opts.headers["x-save-token"] !== activeToken) {
      return jsonResponse({ error: "save token required" }, { status: 401 });
    }
    if (call.method === "GET") {
      return jsonResponse(remoteBlob, { headers: { "x-save-updated-at": "2000" } });
    }
    putCalls += 1;
    return jsonResponse({ profileId: "p_merge", updatedAt: "3000" });
  });
  const mergeOnline = createOnline({ storage: mergeStore, fetch: mergeFetch, isOnline: () => true, now: () => DAY, crypto: null });
  mergeOnline.attachMeta({
    exportSave: () => mergeMeta.exportSave(),
    importSave: (blob) => mergeMeta.importSave(blob),
    snapshot: () => mergeMeta.snapshot(),
  });
  const pulledMerge = await mergeOnline.pullSave();
  assert.equal(pulledMerge.ok, true);
  assert.equal(pulledMerge.recovered, true, "the lost token was recovered from the local save");
  assert.equal(pulledMerge.imported, true);
  assert.equal(pulledMerge.merged, true);
  assert.equal(recoverCalls, 1);
  assert.equal(mergeStore.getItem(ONLINE_KEYS.token), activeToken);
  assert.equal(mergeFetch.calls[0].opts.headers["x-save-token"], undefined, "first GET had no token");
  assert.equal(mergeFetch.calls[1].url, "https://api.ruivo.dev/api/save/" + mergeOnline.profileId + "/recover");
  assert.equal(mergeMeta.snapshot().lumen, 50, "merged wallet keeps the max");
  assert.equal(mergeMeta.isOwned("skin:ember-moth"), true, "local unlock kept");
  assert.equal(mergeMeta.isOwned("trail:apricot-ember"), true, "remote unlock kept");
  assert.equal(mergeMeta.isOwned("postcard:moss"), true);
  assert.equal(mergeMeta.isOwned("postcard:crystal"), true);
  assert.equal(mergeMeta.equippedItem("trail").id, "apricot-ember");

  // The merge changed the server copy too, so flush pushes the combined save.
  const pushedMerge = await mergeOnline.flushSave();
  assert.equal(pushedMerge.ok, true);
  assert.equal(putCalls, 1);
  const mergePut = mergeFetch.calls.at(-1);
  assert.equal(mergePut.method, "PUT");
  assert.equal(mergePut.opts.headers["x-save-token"], activeToken);
  assert.equal(mergePut.body.lumen, 50);
  assert.equal(mergePut.body.owned["skin:ember-moth"], true);
  assert.equal(mergePut.body.owned["trail:apricot-ember"], true);
  assert.equal(mergePut.body.cloudRecovery, recovery);

  // Token rotated server-side: the next push recovers and retries once.
  activeToken = "T2" + "T".repeat(30);
  mergeMeta.awardEvent({ kind: "payout" });
  mergeOnline.markSaveDirty();
  const afterRotate = await mergeOnline.flushSave();
  assert.equal(afterRotate.ok, true, "a rotated token is recovered on PUT");
  assert.equal(recoverCalls, 2);
  assert.equal(putCalls, 2, "only the retried PUT succeeded");
  assert.equal(mergeFetch.calls.at(-1).opts.headers["x-save-token"], activeToken);
  assert.equal(mergeStore.getItem(ONLINE_KEYS.token), activeToken);
}

// 409 CAS conflict: pull + merge remote, retry PUT with the fresh revision.
{
  const rec = "C".repeat(24);
  const casStore = fakeStorage({
    "lumen-drift:profile-id:v1": "p_cas",
    "lumen-drift:save-token:v1": TOKEN_A,
    "lumen-drift:save-rev:v1": "1",
  });
  const casMeta = createMetaState({ storage: casStore, now: () => 1500 });
  casMeta.importSave({
    v: 1,
    profileId: "p_cas",
    cloudRecovery: rec,
    lumen: 10,
    earned: 10,
    owned: { "skin:kite-classic": true, "trail:season-ribbon": true, "skin:ember-moth": true },
    equipped: { skin: "ember-moth" },
    odometer: 100,
    updatedAt: 1500,
  });
  const remoteBlob = {
    v: 1,
    profileId: "p_cas",
    cloudRecovery: rec,
    lumen: 20,
    earned: 20,
    owned: { "skin:kite-classic": true, "trail:season-ribbon": true, "trail:apricot-ember": true },
    equipped: { skin: "kite-classic", trail: "apricot-ember" },
    odometer: 300,
    updatedAt: 2000,
  };
  const casFetch = mockFetch((call) => {
    if (call.method === "GET") {
      return jsonResponse(remoteBlob, {
        headers: { "x-save-revision": "2", "x-save-updated-at": "2000" },
      });
    }
    if (call.opts.headers["x-save-revision"] === "1") {
      return jsonResponse({ error: "save conflict" }, {
        status: 409,
        headers: { "x-save-revision": "2" },
      });
    }
    assert.equal(call.opts.headers["x-save-revision"], "2", "retry uses the fresh revision");
    assert.equal(call.opts.headers["x-save-token"], TOKEN_A);
    assert.equal(call.body.lumen, 20);
    assert.equal(call.body.owned["skin:ember-moth"], true);
    assert.equal(call.body.owned["trail:apricot-ember"], true);
    return jsonResponse({ profileId: "p_cas", updatedAt: "3000", revision: 3 }, {
      headers: { "x-save-revision": "3", "x-save-updated-at": "3000" },
    });
  });
  const casOnline = createOnline({ storage: casStore, fetch: casFetch, isOnline: () => true, now: () => DAY, crypto: null });
  casOnline.attachMeta({
    exportSave: () => casMeta.exportSave(),
    importSave: (blob) => casMeta.importSave(blob),
    snapshot: () => casMeta.snapshot(),
  });
  casOnline.markSaveDirty();
  const casResult = await casOnline.flushSave();
  assert.equal(casResult.ok, true);
  assert.equal(casFetch.calls.length, 3, "PUT 409, GET pull, PUT retry");
  assert.equal(casFetch.calls[0].opts.headers["x-save-revision"], "1");
  assert.equal(casFetch.calls[2].method, "PUT");
  assert.equal(casMeta.snapshot().lumen, 20);
  assert.equal(casMeta.isOwned("skin:ember-moth"), true);
  assert.equal(casMeta.isOwned("trail:apricot-ember"), true);
  assert.equal(casStore.getItem("lumen-drift:save-rev:v1"), "3");
}

// ---------- LD-057: export backup, delete cloud copy, fresh token on next save ----------
{
  const tokenA = "T" + "A".repeat(31);
  const tokenB = "T" + "B".repeat(31);
  const rec = "E".repeat(24);
  const delStore = fakeStorage({
    "lumen-drift:profile-id:v1": "p_del",
    "lumen-drift:save-token:v1": tokenA,
    "lumen-drift:save-rev:v1": "4",
  });
  const delMeta = createMetaState({ storage: delStore, now: () => 1000 });
  delMeta.importSave({ v: 1, profileId: "p_del", cloudRecovery: rec, lumen: 7, owned: { "skin:kite-classic": true }, updatedAt: 1000 });
  const delFetch = mockFetch((call) => {
    if (call.method === "DELETE") {
      assert.equal(call.opts.headers["x-save-token"], tokenA);
      return jsonResponse({ profileId: "p_del", deleted: true });
    }
    if (call.method === "PUT") {
      assert.equal(call.opts.headers["x-save-token"], undefined, "next save creates without a stale token");
      return jsonResponse({ profileId: "p_del", updatedAt: "3000", revision: 1, token: tokenB }, {
        headers: { "x-save-token": tokenB, "x-save-revision": "1" },
      });
    }
    return jsonResponse({ error: "unexpected" }, { status: 500 });
  });
  const delOnline = createOnline({ storage: delStore, fetch: delFetch, isOnline: () => true, now: () => DAY, crypto: null });
  const delAdapter = {
    exportSave: () => delMeta.exportSave(),
    importSave: (blob) => delMeta.importSave(blob),
    snapshot: () => delMeta.snapshot(),
  };
  assert.equal(delOnline.backupSave(), null, "no backup before meta is attached");
  delOnline.attachMeta(delAdapter);
  const backup = delOnline.backupSave();
  assert.equal(backup.profileId, "p_del");
  assert.equal(backup.lumen, 7);
  assert.equal(backup.cloudRecovery, rec);
  assert.deepEqual(JSON.parse(JSON.stringify(backup)), backup, "backup is plain JSON");

  const deleted = await delOnline.deleteCloudSave();
  assert.deepEqual(deleted, { ok: true, deleted: true, reason: "deleted" });
  assert.equal(delStore.getItem("lumen-drift:save-token:v1"), null, "token cleared");
  assert.equal(delStore.getItem("lumen-drift:save-rev:v1"), null, "revision cleared");
  assert.equal(delMeta.snapshot().lumen, 7, "local progress kept");
  assert.equal(delMeta.isOwned("skin:kite-classic"), true);

  // No automatic re-push; the next local change recreates the cloud save.
  const afterDelete = await delOnline.flushSave();
  assert.equal(afterDelete.skipped, true);
  assert.equal(delFetch.calls.length, 1);
  delMeta.awardEvent({ kind: "payout" });
  delOnline.markSaveDirty();
  const recreated = await delOnline.flushSave();
  assert.equal(recreated.ok, true);
  assert.equal(delFetch.calls.length, 2);
  assert.equal(delFetch.calls[1].method, "PUT");
  assert.equal(delStore.getItem("lumen-drift:save-token:v1"), tokenB);
  assert.equal(delStore.getItem("lumen-drift:save-rev:v1"), "1");
}

// Delete recovers a lost token from the local save and retries once.
{
  const rec = "F".repeat(24);
  const oldToken = "O".repeat(32);
  const newToken = "N".repeat(32);
  const recStore = fakeStorage({
    "lumen-drift:profile-id:v1": "p_delrec",
    "lumen-drift:save-token:v1": oldToken,
    "lumen-drift:save-rev:v1": "2",
  });
  const recMeta = createMetaState({ storage: recStore, now: () => 1000 });
  recMeta.importSave({ v: 1, profileId: "p_delrec", cloudRecovery: rec, lumen: 3, updatedAt: 1000 });
  const recFetch = mockFetch((call) => {
    if (call.method === "POST" && call.url.endsWith("/recover")) {
      assert.deepEqual(call.body, { recovery: rec });
      return jsonResponse({ profileId: "p_delrec", token: newToken });
    }
    if (call.method === "DELETE") {
      const sent = call.opts.headers["x-save-token"];
      if (sent === newToken) return jsonResponse({ profileId: "p_delrec", deleted: true });
      return jsonResponse({ error: "invalid save token" }, { status: 401 });
    }
    return jsonResponse({ error: "unexpected" }, { status: 500 });
  });
  const recOnline = createOnline({ storage: recStore, fetch: recFetch, isOnline: () => true, now: () => DAY, crypto: null });
  recOnline.attachMeta({
    exportSave: () => recMeta.exportSave(),
    importSave: (blob) => recMeta.importSave(blob),
    snapshot: () => recMeta.snapshot(),
  });
  const recDeleted = await recOnline.deleteCloudSave();
  assert.equal(recDeleted.ok, true);
  assert.equal(recFetch.calls.length, 3, "DELETE 401, recover, DELETE retry");
  assert.equal(recFetch.calls[0].opts.headers["x-save-token"], oldToken);
  assert.equal(recFetch.calls[2].opts.headers["x-save-token"], newToken);
  assert.equal(recStore.getItem("lumen-drift:save-token:v1"), null);
  assert.equal(recStore.getItem("lumen-drift:save-rev:v1"), null);
}

// Delete offline or unauthorized leaves credentials alone; 404 clears them.
{
  const offStore = fakeStorage({
    "lumen-drift:profile-id:v1": "p_off",
    "lumen-drift:save-token:v1": "S".repeat(32),
  });
  const offOnline = createOnline({ storage: offStore, fetch: () => { throw new Error("must not call"); }, isOnline: () => false, now: () => DAY, crypto: null });
  const offRes = await offOnline.deleteCloudSave();
  assert.equal(offRes.ok, false);
  assert.equal(offRes.reason, "offline");
  assert.equal(offStore.getItem("lumen-drift:save-token:v1"), "S".repeat(32));

  const missStore = fakeStorage({
    "lumen-drift:profile-id:v1": "p_missing",
    "lumen-drift:save-token:v1": "S".repeat(32),
    "lumen-drift:save-rev:v1": "9",
  });
  const missMeta = createMetaState({ storage: missStore, now: () => 1000 });
  const missOnline = createOnline({
    storage: missStore,
    fetch: mockFetch(() => jsonResponse({ error: "no save for this profile" }, { status: 404 })),
    isOnline: () => true,
    now: () => DAY,
    crypto: null,
  });
  missOnline.attachMeta({
    exportSave: () => missMeta.exportSave(),
    importSave: (blob) => missMeta.importSave(blob),
    snapshot: () => missMeta.snapshot(),
  });
  const missRes = await missOnline.deleteCloudSave();
  assert.deepEqual(missRes, { ok: true, deleted: false, reason: "missing" });
  assert.equal(missStore.getItem("lumen-drift:save-token:v1"), null);
  assert.equal(missStore.getItem("lumen-drift:save-rev:v1"), null);
}

// 401 with no local save cannot recover: one GET only, unauthorized result.
{
  const noLocalStore = fakeStorage();
  const noLocalMeta = createMetaState({ storage: noLocalStore, now: () => 100 });
  const noLocalFetch = mockFetch(() => jsonResponse({ error: "save token required" }, { status: 401 }));
  const noLocalOnline = createOnline({ storage: noLocalStore, fetch: noLocalFetch, isOnline: () => true, now: () => DAY, crypto: null });
  noLocalOnline.attachMeta({
    exportSave: () => noLocalMeta.exportSave(),
    importSave: (blob) => noLocalMeta.importSave(blob),
    snapshot: () => noLocalMeta.snapshot(),
  });
  const unauth = await noLocalOnline.pullSave();
  assert.equal(unauth.ok, false);
  assert.equal(unauth.unauthorized, true);
  assert.equal(unauth.imported, false);
  assert.equal(noLocalFetch.calls.length, 1, "no recovery attempted without a local save");
}

// ---------- LD-058: optional accounts and cross-device saves ----------

// net.js account routes: bearer header, bodies and link payload.
{
  const accountToken = "A".repeat(32);
  const saveToken = "S".repeat(32);
  const accountFetch = mockFetch((call) => jsonResponse({ ok: true }));
  const accountNet = createNet({ baseUrl: "https://api.test", fetch: accountFetch, timeoutMs: 50 });
  await accountNet.accountRegister("Ada", "password1");
  assert.equal(accountFetch.calls[0].url, "https://api.test/api/account/register");
  assert.deepEqual(accountFetch.calls[0].body, { username: "Ada", password: "password1" });
  await accountNet.accountLogin("Ada", "password1");
  assert.equal(accountFetch.calls.at(-1).url, "https://api.test/api/account/login");
  await accountNet.accountSaves(accountToken);
  assert.equal(accountFetch.calls.at(-1).opts.headers["x-account-token"], accountToken);
  await accountNet.accountLogout(accountToken);
  assert.equal(accountFetch.calls.at(-1).method, "POST");
  await accountNet.accountRevoke(accountToken);
  assert.equal(accountFetch.calls.at(-1).url, "https://api.test/api/account/revoke");
  await accountNet.accountLinkSave("p_link", { accountToken, token: saveToken, recovery: "R".repeat(24) });
  const linkCall = accountFetch.calls.at(-1);
  assert.equal(linkCall.url, "https://api.test/api/account/saves/link");
  assert.equal(linkCall.opts.headers["x-account-token"], accountToken);
  assert.equal(linkCall.opts.headers["x-save-token"], saveToken);
  assert.equal(linkCall.body.profileId, "p_link");
  assert.equal(linkCall.body.recovery, "R".repeat(24));
}

// Register on a device with an existing cloud save: link it, discard the
// legacy token and keep the account session in localStorage.
{
  const accountToken = "A".repeat(32);
  const legacyToken = "L".repeat(32);
  const recovery = "R".repeat(24);
  const regStore = fakeStorage({
    "lumen-drift:profile-id:v1": "p_reg",
    "lumen-drift:save-token:v1": legacyToken,
    "lumen-drift:save-rev:v1": "2",
  });
  const regMeta = createMetaState({ storage: regStore, now: () => 1000 });
  regMeta.importSave({ v: 1, profileId: "p_reg", cloudRecovery: recovery, lumen: 4, updatedAt: 1000 });
  const regFetch = mockFetch((call) => {
    if (call.method === "POST" && call.url.endsWith("/api/account/register")) {
      return jsonResponse({ accountId: 7, username: "Ada", token: accountToken }, {
        status: 201, headers: { "x-account-token": accountToken },
      });
    }
    if (call.method === "POST" && call.url.endsWith("/api/account/saves/link")) {
      assert.equal(call.opts.headers["x-account-token"], accountToken);
      assert.equal(call.opts.headers["x-save-token"], legacyToken);
      assert.equal(call.body.profileId, "p_reg");
      assert.equal(call.body.recovery, recovery);
      return jsonResponse({
        profileId: "p_reg", accountId: 7, linked: true, tokenDiscarded: true, revision: 3,
      }, { headers: { "x-save-revision": "3" } });
    }
    if (call.method === "GET" && call.url.endsWith("/api/account/saves")) {
      return jsonResponse({ saves: [{ profileId: "p_reg", updatedAt: "2026-12-19T00:00:00Z", revision: 3 }] });
    }
    return jsonResponse({ error: "unexpected" }, { status: 500 });
  });
  const regOnline = createOnline({ storage: regStore, fetch: regFetch, isOnline: () => true, now: () => DAY, crypto: null });
  regOnline.attachMeta({
    exportSave: () => regMeta.exportSave(),
    importSave: (blob) => regMeta.importSave(blob),
    snapshot: () => regMeta.snapshot(),
  });
  const reg = await regOnline.registerAccount("Ada", "password1");
  assert.equal(reg.ok, true);
  assert.equal(reg.signedIn, true);
  assert.equal(reg.linked, true);
  assert.equal(reg.revision, 3);
  assert.equal(regOnline.accountState().signedIn, true);
  assert.equal(regOnline.accountState().username, "Ada");
  assert.equal(regOnline.accountState().saves[0].profileId, "p_reg");
  assert.equal(regStore.getItem("lumen-drift:save-token:v1"), null, "the legacy token is discarded after linking");
  assert.equal(regStore.getItem("lumen-drift:save-rev:v1"), "3", "the linked revision is stored");
  const storedAccount = JSON.parse(regStore.getItem("lumen-drift:account:v1"));
  assert.equal(storedAccount.token, accountToken);
  assert.equal(storedAccount.accountId, 7);
}

// Register with no cloud copy yet creates one under the account.
{
  const accountToken = "B".repeat(32);
  const freshStore = fakeStorage({ "lumen-drift:profile-id:v1": "p_fresh" });
  const freshMeta = createMetaState({ storage: freshStore, now: () => 1000 });
  freshMeta.awardEvent({ kind: "payout" });
  const freshFetch = mockFetch((call) => {
    if (call.url.endsWith("/api/account/register")) {
      return jsonResponse({ accountId: 8, username: "Bo1", token: accountToken }, { status: 201 });
    }
    if (call.url.endsWith("/api/account/saves/link")) {
      return jsonResponse({ error: "no save for this profile" }, { status: 404 });
    }
    if (call.method === "PUT") {
      assert.equal(call.opts.headers["x-account-token"], accountToken);
      assert.equal(call.opts.headers["x-save-token"], undefined);
      assert.equal(call.body.profileId, "p_fresh");
      return jsonResponse({ profileId: "p_fresh", updatedAt: "3000", revision: 1, accountId: 8 }, {
        headers: { "x-save-revision": "1" },
      });
    }
    if (call.url.endsWith("/api/account/saves")) {
      return jsonResponse({ saves: [{ profileId: "p_fresh", updatedAt: "3000", revision: 1 }] });
    }
    return jsonResponse({ error: "unexpected" }, { status: 500 });
  });
  const freshOnline = createOnline({ storage: freshStore, fetch: freshFetch, isOnline: () => true, now: () => DAY, crypto: null });
  freshOnline.attachMeta({
    exportSave: () => freshMeta.exportSave(),
    importSave: (blob) => freshMeta.importSave(blob),
    snapshot: () => freshMeta.snapshot(),
  });
  const fresh = await freshOnline.registerAccount("Bo", "password2");
  assert.equal(fresh.ok, true);
  assert.equal(fresh.linked, false);
  assert.equal(fresh.pushed, true);
  assert.equal(freshOnline.accountState().saves[0].profileId, "p_fresh");
  assert.equal(freshStore.getItem("lumen-drift:save-token:v1"), null, "account saves do not use legacy tokens");
  assert.equal(freshStore.getItem("lumen-drift:save-rev:v1"), "1");
}

// Login on another device: switch to the account save, merge local progress,
// then push the merged blob once with the account token.
{
  const accountToken = "C".repeat(32);
  const recovery = "D".repeat(24);
  const localStore = fakeStorage({
    "lumen-drift:profile-id:v1": "p_device",
    "lumen-drift:save-token:v1": "T".repeat(32),
    "lumen-drift:save-rev:v1": "2",
  });
  const localMeta = createMetaState({ storage: localStore, now: () => 1000 });
  localMeta.importSave({
    v: 1, profileId: "p_device", cloudRecovery: recovery, lumen: 5,
    owned: { "skin:kite-classic": true }, updatedAt: 1000,
  });
  const remote = {
    v: 1, profileId: "p_account", cloudRecovery: recovery, lumen: 10, earned: 10,
    owned: { "skin:ember-moth": true }, equipped: { skin: "ember-moth" }, updatedAt: 2000,
  };
  const loginFetch = mockFetch((call) => {
    if (call.url.endsWith("/api/account/login")) {
      return jsonResponse({ accountId: 9, username: "Ada", token: accountToken });
    }
    if (call.url.endsWith("/api/account/saves")) {
      return jsonResponse({ saves: [{ profileId: "p_account", updatedAt: "2026-12-19T00:00:00Z", revision: 4 }] });
    }
    if (call.method === "GET" && call.url.endsWith("/api/save/p_account")) {
      assert.equal(call.opts.headers["x-account-token"], accountToken);
      assert.equal(call.opts.headers["x-save-token"], undefined);
      return jsonResponse(remote, { headers: { "x-save-revision": "4", "x-save-updated-at": "2000" } });
    }
    if (call.method === "PUT" && call.url.endsWith("/api/save/p_account")) {
      assert.equal(call.opts.headers["x-account-token"], accountToken);
      assert.equal(call.opts.headers["x-save-token"], undefined);
      assert.equal(call.opts.headers["x-save-revision"], "4");
      assert.ok(call.body.lumen >= 10, "the merged wallet keeps the larger balance");
      assert.equal(call.body.owned["skin:kite-classic"], true, "local unlocks survive the merge");
      assert.equal(call.body.owned["skin:ember-moth"], true, "remote unlocks survive the merge");
      return jsonResponse({ profileId: "p_account", updatedAt: "4000", revision: 5 }, {
        headers: { "x-save-revision": "5" },
      });
    }
    return jsonResponse({ error: "unexpected" }, { status: 500 });
  });
  const loginOnline = createOnline({ storage: localStore, fetch: loginFetch, isOnline: () => true, now: () => DAY, crypto: null });
  loginOnline.attachMeta({
    exportSave: () => localMeta.exportSave(),
    importSave: (blob) => localMeta.importSave(blob),
    snapshot: () => localMeta.snapshot(),
  });
  const login = await loginOnline.loginAccount("Ada", "password1");
  assert.equal(login.ok, true);
  assert.equal(login.signedIn, true);
  assert.equal(login.restored, true);
  assert.equal(login.merge.switched, true);
  assert.equal(login.merge.pushed, true);
  assert.equal(loginOnline.profileId, "p_account");
  assert.equal(localStore.getItem("lumen-drift:profile-id:v1"), "p_account");
  assert.equal(localStore.getItem("lumen-drift:save-token:v1"), null, "the old device token is discarded");
  assert.equal(localStore.getItem("lumen-drift:save-rev:v1"), "5");
  assert.equal(localMeta.snapshot().lumen, 10);
  assert.equal(localMeta.isOwned("skin:kite-classic"), true);
  assert.equal(localMeta.isOwned("skin:ember-moth"), true);
  assert.equal(loginOnline.accountState().saves[0].profileId, "p_account");
}

// An explicit save choice restores that save, not the newest one.
{
  const accountToken = "E".repeat(32);
  const pickStore = fakeStorage({ "lumen-drift:profile-id:v1": "p_current" });
  const pickMeta = createMetaState({ storage: pickStore, now: () => 1000 });
  pickMeta.importSave({ v: 1, profileId: "p_current", cloudRecovery: "G".repeat(24), lumen: 1, updatedAt: 1000 });
  const pickFetch = mockFetch((call) => {
    if (call.url.endsWith("/api/account/login")) {
      return jsonResponse({ accountId: 10, username: "Cyd", token: accountToken });
    }
    if (call.url.endsWith("/api/account/saves")) {
      return jsonResponse({ saves: [
        { profileId: "p_newest", updatedAt: "2026-12-19T02:00:00Z", revision: 2 },
        { profileId: "p_older", updatedAt: "2026-12-18T02:00:00Z", revision: 1 },
      ] });
    }
    if (call.method === "GET" && call.url.endsWith("/api/save/p_older")) {
      return jsonResponse({ v: 1, profileId: "p_older", cloudRecovery: "G".repeat(24), lumen: 8, updatedAt: 3000 }, {
        headers: { "x-save-revision": "1" },
      });
    }
    if (call.method === "PUT") {
      return jsonResponse({ profileId: "p_older", updatedAt: "4000", revision: 2 }, {
        headers: { "x-save-revision": "2" },
      });
    }
    return jsonResponse({ error: "unexpected" }, { status: 500 });
  });
  const pickOnline = createOnline({ storage: pickStore, fetch: pickFetch, isOnline: () => true, now: () => DAY, crypto: null });
  pickOnline.attachMeta({
    exportSave: () => pickMeta.exportSave(),
    importSave: (blob) => pickMeta.importSave(blob),
    snapshot: () => pickMeta.snapshot(),
  });
  const pick = await pickOnline.loginAccount("Cy", "password3", { profileId: "p_older" });
  assert.equal(pick.ok, true);
  assert.equal(pickOnline.profileId, "p_older");
  assert.equal(pickMeta.snapshot().lumen, 8);
  assert.ok(pickFetch.calls.some((call) => call.method === "GET" && call.url.endsWith("/api/save/p_older")));
  assert.ok(!pickFetch.calls.some((call) => call.url.endsWith("/api/save/p_newest")), "the explicit choice wins");
}

// Login with no account saves links this device's cloud save; logout and
// revoke clear the local session; offline sign-out still works locally.
{
  const accountToken = "F".repeat(32);
  const linkStore = fakeStorage({
    "lumen-drift:profile-id:v1": "p_link",
    "lumen-drift:save-token:v1": "H".repeat(32),
  });
  const linkMeta = createMetaState({ storage: linkStore, now: () => 1000 });
  linkMeta.importSave({ v: 1, profileId: "p_link", cloudRecovery: "I".repeat(24), lumen: 6, updatedAt: 1000 });
  let linkDone = false;
  const linkFetch = mockFetch((call) => {
    if (call.url.endsWith("/api/account/login")) {
      return jsonResponse({ accountId: 11, username: "Dee", token: accountToken });
    }
    if (call.url.endsWith("/api/account/saves/link")) {
      linkDone = true;
      return jsonResponse({ profileId: "p_link", linked: true, tokenDiscarded: true, revision: 2 }, {
        headers: { "x-save-revision": "2" },
      });
    }
    if (call.url.endsWith("/api/account/saves")) {
      return jsonResponse({ saves: linkDone
        ? [{ profileId: "p_link", updatedAt: "2026-12-19T00:00:00Z", revision: 2 }]
        : [] });
    }
    if (call.method === "GET" && call.url.endsWith("/api/save/p_link")) {
      return jsonResponse({ v: 1, profileId: "p_link", cloudRecovery: "I".repeat(24), lumen: 6, updatedAt: 1000 }, {
        headers: { "x-save-revision": "2" },
      });
    }
    return jsonResponse({ error: "unexpected" }, { status: 500 });
  });
  const linkOnline = createOnline({ storage: linkStore, fetch: linkFetch, isOnline: () => true, now: () => DAY, crypto: null });
  linkOnline.attachMeta({
    exportSave: () => linkMeta.exportSave(),
    importSave: (blob) => linkMeta.importSave(blob),
    snapshot: () => linkMeta.snapshot(),
  });
  const linkedLogin = await linkOnline.loginAccount("Dee", "password4");
  assert.equal(linkedLogin.ok, true);
  assert.equal(linkedLogin.linked, true);
  assert.equal(linkedLogin.restored, true);
  assert.equal(linkStore.getItem("lumen-drift:save-token:v1"), null);

  let logoutCall = null;
  const outFetch = mockFetch((call) => {
    logoutCall = call;
    return jsonResponse({ ok: true, accountId: 11 });
  });
  const outOnline = createOnline({ storage: linkStore, fetch: outFetch, isOnline: () => true, now: () => DAY, crypto: null });
  const signedOut = await outOnline.logoutAccount();
  assert.equal(signedOut.ok, true);
  assert.equal(signedOut.server, true);
  assert.equal(logoutCall.opts.headers["x-account-token"], accountToken);
  assert.equal(linkStore.getItem("lumen-drift:account:v1"), null, "sign-out clears the local session");
  assert.equal(linkStore.getItem("lumen-drift:profile-id:v1"), "p_link", "local progress keeps its profile");

  const revStore = fakeStorage({
    "lumen-drift:profile-id:v1": "p_rev",
    "lumen-drift:account:v1": JSON.stringify({ accountId: 12, username: "Eve", token: "J".repeat(32) }),
  });
  const revFetch = mockFetch((call) => {
    assert.equal(call.url.endsWith("/api/account/revoke"), true);
    assert.equal(call.opts.headers["x-account-token"], "J".repeat(32));
    return jsonResponse({ ok: true, accountId: 12, revoked: 2 });
  });
  const revOnline = createOnline({ storage: revStore, fetch: revFetch, isOnline: () => true, now: () => DAY, crypto: null });
  const revoked = await revOnline.revokeAccountSessions();
  assert.deepEqual(revoked, { ok: true, signedOut: true, revoked: 2 });
  assert.equal(revStore.getItem("lumen-drift:account:v1"), null);

  const offStore = fakeStorage({
    "lumen-drift:profile-id:v1": "p_offacc",
    "lumen-drift:account:v1": JSON.stringify({ accountId: 13, username: "Fox", token: "K".repeat(32) }),
  });
  const offOnline = createOnline({ storage: offStore, fetch: () => { throw new Error("must not call"); }, isOnline: () => false, now: () => DAY, crypto: null });
  const offOut = await offOnline.logoutAccount();
  assert.equal(offOut.ok, true);
  assert.equal(offOut.server, false);
  assert.equal(offOut.reason, "offline");
  assert.equal(offStore.getItem("lumen-drift:account:v1"), null, "offline sign-out still clears the local token");
}

// A revoked session on a save call signs the device out locally and falls
// back to local play; offline account actions stay quiet.
{
  const expiredStore = fakeStorage({
    "lumen-drift:profile-id:v1": "p_exp",
    "lumen-drift:account:v1": JSON.stringify({ accountId: 14, username: "Gus", token: "L".repeat(32) }),
  });
  const expiredMeta = createMetaState({ storage: expiredStore, now: () => 1000 });
  expiredMeta.importSave({ v: 1, profileId: "p_exp", cloudRecovery: "M".repeat(24), lumen: 2, updatedAt: 1000 });
  const expiredFetch = mockFetch(() => jsonResponse({ error: "invalid account token" }, { status: 401 }));
  const expiredOnline = createOnline({ storage: expiredStore, fetch: expiredFetch, isOnline: () => true, now: () => DAY, crypto: null });
  expiredOnline.attachMeta({
    exportSave: () => expiredMeta.exportSave(),
    importSave: (blob) => expiredMeta.importSave(blob),
    snapshot: () => expiredMeta.snapshot(),
  });
  const expiredPull = await expiredOnline.pullSave();
  assert.equal(expiredPull.ok, false);
  assert.equal(expiredPull.reason, "account-expired");
  assert.equal(expiredPull.expired, true);
  assert.equal(expiredStore.getItem("lumen-drift:account:v1"), null);
  assert.equal(expiredOnline.accountState().expired, true);
  assert.equal(expiredMeta.snapshot().lumen, 2, "local play keeps its save");

  const offlineAccount = createOnline({
    storage: fakeStorage({ "lumen-drift:profile-id:v1": "p_quiet" }),
    fetch: () => { throw new Error("must not call"); },
    isOnline: () => false,
    now: () => DAY,
    crypto: null,
  });
  assert.equal((await offlineAccount.registerAccount("Ada", "password1")).reason, "offline");
  assert.equal((await offlineAccount.loginAccount("Ada", "password1")).reason, "offline");
  assert.equal((await offlineAccount.refreshAccountSaves()).reason, "signed-out");
  assert.equal((await offlineAccount.restoreAccountSave()).reason, "signed-out");
  assert.equal((await offlineAccount.revokeAccountSessions()).reason, "signed-out");
}

// Account save delete uses the account header, drops the local list entry and
// keeps local progress.
{
  const accountToken = "N".repeat(32);
  const delStore = fakeStorage({
    "lumen-drift:profile-id:v1": "p_acctdel",
    "lumen-drift:account:v1": JSON.stringify({ accountId: 15, username: "Hal", token: accountToken }),
    "lumen-drift:save-rev:v1": "3",
  });
  const delMeta = createMetaState({ storage: delStore, now: () => 1000 });
  delMeta.importSave({ v: 1, profileId: "p_acctdel", cloudRecovery: "O".repeat(24), lumen: 9, updatedAt: 1000 });
  const delFetch = mockFetch((call) => {
    if (call.method === "DELETE") {
      assert.equal(call.opts.headers["x-account-token"], accountToken);
      return jsonResponse({ profileId: "p_acctdel", deleted: true });
    }
    return jsonResponse({ error: "unexpected" }, { status: 500 });
  });
  const delOnline = createOnline({ storage: delStore, fetch: delFetch, isOnline: () => true, now: () => DAY, crypto: null });
  delOnline.attachMeta({
    exportSave: () => delMeta.exportSave(),
    importSave: (blob) => delMeta.importSave(blob),
    snapshot: () => delMeta.snapshot(),
  });
  const deleted = await delOnline.deleteCloudSave();
  assert.deepEqual(deleted, { ok: true, deleted: true, reason: "deleted" });
  assert.equal(delStore.getItem("lumen-drift:save-rev:v1"), null);
  assert.equal(delStore.getItem("lumen-drift:account:v1"), JSON.stringify({ accountId: 15, username: "Hal", token: accountToken }));
  assert.equal(delMeta.snapshot().lumen, 9);
}

// ---------- LD-060: reporting public entries ----------
{
  const reportFetch = mockFetch((call) => {
    if (call.url.includes("/api/leaderboard")) {
      return jsonResponse({ entries: [
        { id: 41, name: "Ada", score: 70, seed: 5 },
        { id: 42, name: "Ada", score: 90, seed: 5 },
      ] });
    }
    if (call.url.endsWith("/api/reports")) {
      assert.equal(call.method, "POST");
      assert.deepEqual(call.body, { kind: "leaderboard", id: 42, reason: "abuse" });
      return jsonResponse({ ok: true, report: { kind: "leaderboard", targetId: 42, count: 1 } }, { status: 202 });
    }
    return jsonResponse({ error: "unexpected" }, { status: 500 });
  });
  const reportOnline = createOnline({ storage: fakeStorage(), fetch: reportFetch, isOnline: () => true, now: () => DAY, crypto: null });
  const board = await reportOnline.fetchLeaderboard({ limit: 5 });
  assert.equal(board.ok, true);
  assert.equal(board.entries.length, 1, "duplicate pilots stay deduped");
  assert.equal(board.entries[0].id, 42, "the surviving best row keeps its id");
  const sent = await reportOnline.reportEntry({ kind: "leaderboard", id: 42, reason: "abuse" });
  assert.equal(sent.ok, true);
  assert.equal(sent.report.targetId, 42);
  assert.equal((await reportOnline.reportEntry({ kind: "nope", id: 42 })).reason, "invalid");
  assert.equal((await reportOnline.reportEntry({ kind: "ghost", id: 0 })).reason, "invalid");

  const offlineReport = createOnline({
    storage: fakeStorage(),
    fetch: () => { throw new Error("must not call"); },
    isOnline: () => false,
    now: () => DAY,
    crypto: null,
  });
  assert.equal((await offlineReport.reportEntry({ kind: "ghost", id: 7 })).reason, "offline");

  const rejected = createOnline({
    storage: fakeStorage(),
    fetch: mockFetch(() => jsonResponse({ error: "no such entry" }, { status: 404 })),
    isOnline: () => true,
    now: () => DAY,
    crypto: null,
  });
  const rejectedRes = await rejected.reportEntry({ kind: "leaderboard", id: 999 });
  assert.equal(rejectedRes.ok, false);
  assert.equal(rejectedRes.status, 404);

  const ghost = sanitizeGhost({ id: 77, name: "Bo", score: 5, seed: 1, frames: [[0, 0, 0, 0], [1, 1, 1, 1]] });
  assert.equal(ghost.id, 77, "ghosts keep their id for reporting");
  assert.equal(sanitizeGhost({ name: "Bo", frames: [[0, 0, 0, 0], [1, 1, 1, 1]] }).id, null);
}

// ---------- Leaderboard ----------

const boardStore = fakeStorage();
const boardFetch = mockFetch((call) => {
  if (call.url.includes("/api/seed/today")) return jsonResponse({ date: "2026-12-18", seed: 42 });
  if (call.url.includes("/api/leaderboard") && call.method === "POST") return jsonResponse({ entry: call.body }, { status: 201 });
  if (call.url.includes("/api/leaderboard")) {
    return jsonResponse({ entries: [{ name: "Ada", score: 120, seed: 42 }, { name: "Bo", score: 30, seed: 42 }] });
  }
  return jsonResponse({});
});
const boardOnline = createOnline({ storage: boardStore, fetch: boardFetch, isOnline: () => true, now: () => DAY, crypto: null });
await boardOnline.resolveDaySeed();
assert.equal((await boardOnline.submitScore({ score: 10 })).reason, "no-name", "no name: nothing is posted");
assert.equal(boardFetch.calls.filter((c) => c.method === "POST").length, 0);

boardOnline.setPilotName("  Ada  ");
assert.equal(boardOnline.pilotName, "Ada");
assert.equal(boardStore.getItem(ONLINE_KEYS.name), "Ada");
assert.equal(boardOnline.setPilotName(""), "");
assert.equal(boardStore.getItem(ONLINE_KEYS.name), null);
boardOnline.setPilotName("Ada");

const submitted = await boardOnline.submitScore({ score: 12 });
assert.equal(submitted.ok, true);
const scorePost = boardFetch.calls.find((c) => c.method === "POST" && c.url.includes("/api/leaderboard"));
assert.deepEqual(scorePost.body, { name: "Ada", score: 12, seed: 42 });

const board = await boardOnline.fetchLeaderboard({ limit: 5 });
assert.equal(board.ok, true);
assert.deepEqual(board.entries.map((e) => e.name), ["Ada", "Bo"]);
assert.deepEqual(board.entries.map((e) => e.rank), [1, 2]);
assert.deepEqual(board.entries.map((e) => e.best), [120, 30]);
assert.equal(boardFetch.calls.at(-1).url, "https://api.ruivo.dev/api/leaderboard?limit=5&seed=42");

// LD-038: bounds derived from the loop math and best-only submissions.
assert.equal(SCORE_MAX, 100000);
assert.equal(maxScoreFor(10), SCORE_RATE_MAX * 10 + 40);
assert.equal(checkScoreBounds(12).ok, true);
assert.equal(checkScoreBounds(-1).reason, "score-invalid");
assert.equal(checkScoreBounds(1.5).reason, "score-invalid");
assert.equal(checkScoreBounds(SCORE_MAX + 1).reason, "score-out-of-range");
assert.equal(checkScoreBounds(50, 1).reason, "score-out-of-range", "rate ceiling for a 1 s run");
assert.equal(checkScoreBounds(46, 1).ok, true, "rate ceiling plus short-run slack");

const postsBefore = boardFetch.calls.filter((c) => c.method === "POST").length;
const huge = await boardOnline.submitScore({ name: "Ada", score: SCORE_MAX + 1 });
assert.equal(huge.ok, false);
assert.equal(huge.reason, "score-out-of-range");
assert.equal(huge.message, "Score out of range");
const tooFast = await boardOnline.submitScore({ name: "Ada", score: 500, seconds: 2 });
assert.equal(tooFast.ok, false);
assert.equal(tooFast.reason, "score-out-of-range");
assert.equal(boardFetch.calls.filter((c) => c.method === "POST").length, postsBefore, "out-of-range scores never touch fetch");

const worse = await boardOnline.submitScore({ name: "Ada", score: 8 });
assert.equal(worse.ok, true);
assert.equal(worse.skipped, true);
assert.equal(worse.reason, "not-best");
assert.equal(boardOnline.localBest("Ada", boardOnline.seed), 12, "the lower score does not replace the best");
assert.equal(boardFetch.calls.filter((c) => c.method === "POST").length, postsBefore, "only improvements are posted");

const better = await boardOnline.submitScore({ name: "Ada", score: 20 });
assert.equal(better.ok, true);
assert.equal(boardFetch.calls.filter((c) => c.method === "POST").length, postsBefore + 1);
assert.equal(boardOnline.localBest("Ada", boardOnline.seed), 20);
assert.equal(JSON.parse(boardStore.getItem(ONLINE_KEYS.best))[boardOnline.seed + ":ada"].score, 20);

// A newer server best in the response becomes the local best.
const rankFetch = mockFetch((call) => {
  if (call.url.includes("/api/seed/today")) return jsonResponse({ date: "2026-12-18", seed: 42 });
  if (call.url.includes("/api/leaderboard")) {
    return jsonResponse({
      entries: [
        { name: "Ada", score: 120, seed: 42 },
        { name: "Bo", score: 30, seed: 42 },
        { name: "Ada", score: 80, seed: 42 },
        { name: "Cy", score: SCORE_MAX + 1, seed: 42 },
        { name: "bo", score: 45, seed: 42 },
      ],
    });
  }
  return jsonResponse({});
});
const rankOnline = createOnline({ storage: fakeStorage(), fetch: rankFetch, isOnline: () => true, now: () => DAY, crypto: null });
await rankOnline.resolveDaySeed();
const ranked = await rankOnline.fetchLeaderboard({ limit: 5 });
assert.equal(ranked.ok, true);
assert.deepEqual(ranked.entries.map((e) => [e.rank, e.name, e.best]), [[1, "Ada", 120], [2, "bo", 45]], "one best row per pilot (case-insensitive), ranked, impossible scores dropped");

// Server rejections surface a clear error and do not poison the local best.
const rejectFetch = mockFetch((call) => {
  if (call.url.includes("/api/seed/today")) return jsonResponse({ date: "2026-12-18", seed: 42 });
  return jsonResponse({ error: "score must be between 0 and 100000" }, { status: 400 });
});
const rejectOnline = createOnline({ storage: fakeStorage(), fetch: rejectFetch, isOnline: () => true, now: () => DAY, crypto: null });
await rejectOnline.resolveDaySeed();
const rejected = await rejectOnline.submitScore({ name: "Ada", score: 20 });
assert.equal(rejected.ok, false);
assert.equal(rejected.reason, "rejected");
assert.equal(rejected.message, "score must be between 0 and 100000");
assert.equal(rejectOnline.localBest("Ada", rejectOnline.seed), 0, "a rejected score is not stored as a best");

const offlineBoard = createOnline({ storage: fakeStorage(), fetch: noNetwork, isOnline: () => false, crypto: null });
assert.equal((await offlineBoard.fetchLeaderboard()).ok, false);
assert.deepEqual((await offlineBoard.fetchLeaderboard()).entries, []);
assert.equal((await offlineBoard.submitScore({ name: "Ada", score: 1 })).reason, "offline");

// ---------- Ghost ships ----------

const ghostStore = fakeStorage();
const ghostFrames = [[0, 0, 5, 0, 0], [1, 0, 5, -10, 0], [2, 0, 5, -20, 0.5]];
const ghostFetch = mockFetch((call) => {
  if (call.url.includes("/api/seed/today")) return jsonResponse({ date: "2026-12-18", seed: 42 });
  if (call.url.includes("/api/ghosts") && call.method === "GET") {
    return jsonResponse({ ghosts: [{ name: "Scout", score: 5, seed: 42, frames: ghostFrames }] });
  }
  if (call.url.includes("/api/ghosts") && call.method === "POST") return jsonResponse({ ghost: { id: 1 } }, { status: 201 });
  return jsonResponse({});
});
const ghostOnline = createOnline({ storage: ghostStore, fetch: ghostFetch, isOnline: () => true, now: () => DAY, crypto: null });
await ghostOnline.resolveDaySeed();
ghostOnline.setPilotName("Ada");
ghostOnline.beginRun();
for (let i = 0; i < 100; i++) ghostOnline.recordGhost(0.1, i * 0.4, 5, -i * 0.4, i * 0.02);
const posted = await ghostOnline.postGhost({ score: 7 });
assert.equal(posted.ok, true);
const ghostPost = ghostFetch.calls.find((c) => c.method === "POST" && c.url.includes("/api/ghosts"));
assert.equal(ghostPost.body.name, "Ada");
assert.equal(ghostPost.body.seed, 42);
assert.equal(ghostPost.body.score, 7);
assert.ok(ghostPost.body.frames.length >= GHOST_MIN_FRAMES);
assert.ok(ghostPost.body.frames.length <= GHOST_MAX_FRAMES);
assert.ok(ghostPost.body.frames.every((f) => f.length === 5 && f.every(Number.isFinite)));
assert.equal((await ghostOnline.postGhost({ score: 7 })).reason, "unchanged", "nothing new: no duplicate post");

const fetchedGhost = await ghostOnline.fetchGhost();
assert.ok(fetchedGhost);
assert.equal(fetchedGhost.name, "Scout");
const half = ghostOnline.ghostAt(0.5);
assert.ok(Math.abs(half.z - -5) < 1e-9, "ghost poses interpolate between frames");
assert.equal(half.done, false);
const end = ghostOnline.ghostAt(99);
assert.equal(end.done, true);
assert.equal(end.z, -20);

const shortOnline = createOnline({
  storage: fakeStorage(),
  fetch: mockFetch(() => jsonResponse({ date: "2026-12-18", seed: 1 })),
  isOnline: () => true,
  now: () => DAY,
  crypto: null,
});
await shortOnline.resolveDaySeed();
shortOnline.beginRun();
shortOnline.recordGhost(0.1, 0, 5, 0, 0);
assert.equal((await shortOnline.postGhost({ score: 1 })).reason, "short", "a parked one-frame run is not posted");

// Ghost validation is liberal on shape but strict on usable numbers.
assert.equal(sanitizeGhost(null), null);
assert.equal(sanitizeGhost({ frames: [[0, 0, 0, 0, 0]] }), null);
const cleanGhost = sanitizeGhost({
  name: "  Bo  ",
  frames: [[0, 0, 0, 0, 0], [1, 1, 2, 3, 0.5], ["bad"], [0.5, 1, 1, 1, 1]],
});
assert.equal(cleanGhost.name, "Bo");
assert.equal(cleanGhost.frames.length, 2, "non-array and out-of-order frames are dropped");
assert.equal(cleanGhost.frames[1][3], 3);
assert.equal(ghostPose(null, 1), null);

// LD-037: smooth pose replay, banking/pitch, looping metadata and fallback.
const pathGhost = {
  name: "Scout",
  frames: [
    [0, 0, 5, 0, 0],
    [0.75, 5, 5.4, -6, 0.4],
    [1.5, 12, 8, -10, 1.0],
    [2.25, 18, 12, -13, 1.0],
  ],
};
const plan = ghostReplay(pathGhost);
assert.equal(plan.mode, "ship");
assert.equal(plan.duration, 2.25);
assert.equal(plan.count, 4);
assert.equal(ghostReplay({ name: "NoFrames" }).mode, "marker");
assert.equal(ghostReplay({ frames: [[0, 0, 0, 0, 0]] }).mode, "marker");
assert.equal(ghostReplay({ frames: [[0, 0, 5, 0, 0], ["bad"]] }).mode, "marker");
assert.equal(ghostReplay({ frames: [[0, 0, 5, 0, 0], [0, 1, 5, 0, 0]] }).mode, "marker");
assert.equal(ghostReplay(null).mode, "none");

const startPose = ghostPose(pathGhost, 0);
assert.equal(startPose.x, 0);
assert.equal(startPose.done, false);
const midPose = ghostPose(pathGhost, 0.375);
assert.ok(midPose.x > 0 && midPose.x < 5, "position interpolates between frames");
assert.ok(midPose.bank > 0 && midPose.bank <= GHOST_BANK_MAX, "a left turn banks the ghost");
assert.ok(midPose.speed > 0);
const climbPose = ghostPose(pathGhost, 1.1);
assert.ok(climbPose.pitch > 0, "climbing tilts the ghost nose up");
const nearEnd = ghostPose(pathGhost, 2.249);
const endPose = ghostPose(pathGhost, 2.25);
const afterEnd = ghostPose(pathGhost, 99);
assert.equal(nearEnd.done, false);
assert.equal(endPose.done, true);
assert.equal(afterEnd.done, true);
assert.equal(afterEnd.x, 18);
assert.ok(Math.hypot(afterEnd.x - nearEnd.x, afterEnd.y - nearEnd.y, afterEnd.z - nearEnd.z) < 0.25, "no pop at the loop boundary");
const beforeSeam = ghostPose(pathGhost, 0.7499);
const afterSeam = ghostPose(pathGhost, 0.7501);
assert.ok(Math.hypot(afterSeam.x - beforeSeam.x, afterSeam.y - beforeSeam.y, afterSeam.z - beforeSeam.z) < 0.05, "smooth across frame seams");
assert.ok(Math.abs(afterSeam.yaw - beforeSeam.yaw) < 0.05, "yaw is continuous across frames");
assert.equal(ghostPose({ frames: [[0, 0, 0, 0, 0], [1, NaN, 0, 0, 0]] }, 0.5), null, "malformed frames return no pose");

// Sanitized/fetched ghost with malformed frames degrades to the marker fallback.
const badGhostFetch = mockFetch((call) => {
  if (call.url.includes("/api/seed/today")) return jsonResponse({ date: "2026-12-18", seed: 42 });
  if (call.url.includes("/api/ghosts")) {
    return jsonResponse({ ghosts: [{ name: "Moth", score: 3, seed: 42, frames: [[0, 0, 5, 0, 0]] }] });
  }
  return jsonResponse({});
});
const badGhostOnline = createOnline({ storage: fakeStorage(), fetch: badGhostFetch, isOnline: () => true, now: () => DAY, crypto: null });
await badGhostOnline.resolveDaySeed();
const badGhostRes = await badGhostOnline.fetchGhost();
assert.equal(badGhostRes, badGhostOnline.ghostFallback);
assert.equal(badGhostRes.name, "Moth");
assert.equal(badGhostOnline.ghost, null);
assert.equal(badGhostOnline.ghostFallback.name, "Moth");
assert.equal(ghostReplay(badGhostOnline.ghostFallback).mode, "marker");
badGhostOnline.setGhost(pathGhost);
assert.equal(badGhostOnline.ghost.name, "Scout");
assert.equal(ghostReplay(badGhostOnline.ghost).mode, "ship");
assert.equal(badGhostOnline.ghostAt(0.375).x > 0, true);
badGhostOnline.setGhost({ name: "Bad", frames: [[0, 0, 0, 0, 0]] });
assert.equal(badGhostOnline.ghost, null);
assert.equal(ghostReplay(badGhostOnline.ghostFallback).mode, "marker");
badGhostOnline.setGhost(null);
assert.equal(badGhostOnline.ghost, null);
assert.equal(badGhostOnline.ghostFallback, null);

// LD-059: expired/empty ghost pool and 404/400 responses are silent fallbacks;
// a rejected ghost post is not marked posted, so a later retry still works.
let moderationMode = "empty";
const moderationFetch = mockFetch((call) => {
  if (call.url.includes("/api/seed/today")) return jsonResponse({ date: "2026-12-18", seed: 42 });
  if (call.url.includes("/api/ghosts") && call.method === "GET") {
    if (moderationMode === "404") return jsonResponse({ error: "not found" }, { status: 404 });
    return jsonResponse({ ghosts: [] });
  }
  if (call.url.includes("/api/ghosts") && call.method === "POST") {
    if (moderationMode === "rejected") {
      return jsonResponse({ error: "name contains blocked language" }, { status: 400 });
    }
    return jsonResponse({ ghost: { id: 9 } }, { status: 201 });
  }
  return jsonResponse({});
});
const moderationOnline = createOnline({
  storage: fakeStorage(),
  fetch: moderationFetch,
  isOnline: () => true,
  now: () => DAY,
  crypto: null,
});
await moderationOnline.resolveDaySeed();
moderationOnline.setPilotName("Ada");
assert.equal(await moderationOnline.fetchGhost(), null, "empty pool leaves no ghost");
assert.equal(moderationOnline.ghostFallback, null);
moderationMode = "404";
assert.equal(await moderationOnline.fetchGhost(), null, "404 leaves no ghost");
moderationOnline.beginRun();
for (let i = 0; i < 100; i++) {
  moderationOnline.recordGhost(0.1, i * 0.4, 5, -i * 0.4, 0);
}
moderationMode = "rejected";
const rejectedGhost = await moderationOnline.postGhost({ score: 7 });
assert.equal(rejectedGhost.ok, false);
assert.equal(rejectedGhost.status, 400);
assert.match(rejectedGhost.data.error, /blocked/);
moderationMode = "accept";
const retriedGhost = await moderationOnline.postGhost({ score: 7 });
assert.equal(retriedGhost.ok, true, "rejected post was not marked as sent");
assert.equal(
  moderationFetch.calls.filter((c) => c.method === "POST" && c.url.includes("/api/ghosts")).length,
  2,
);

// ---------- Session end: score, ghost and save in one best-effort flush ----------

const runStore = fakeStorage();
const runFetch = mockFetch((call) => {
  if (call.url.includes("/api/seed/today")) return jsonResponse({ date: "2026-12-18", seed: 42 });
  if (call.url.includes("/api/leaderboard")) return jsonResponse({ entry: call.body }, { status: 201 });
  if (call.url.includes("/api/ghosts")) return jsonResponse({ ghost: { id: 2 } }, { status: 201 });
  if (call.url.includes("/api/save/")) return jsonResponse({ ok: true });
  return jsonResponse({});
});
const runMeta = createMetaState({ storage: runStore, now: () => 10 });
const runOnline = createOnline({ storage: runStore, fetch: runFetch, isOnline: () => true, now: () => DAY, crypto: null });
runOnline.attachMeta({
  exportSave: () => runMeta.exportSave(),
  importSave: (blob) => runMeta.importSave(blob),
  snapshot: () => runMeta.snapshot(),
});
await runOnline.resolveDaySeed();
runOnline.setPilotName("Ada");
runOnline.beginRun();
for (let i = 0; i < 60; i++) runOnline.recordGhost(0.1, i, 5, -i, 0);
runOnline.markSaveDirty();
const flush = await runOnline.flushRun({ score: 9 });
assert.equal(flush.ok, true);
assert.equal(flush.score.ok, true);
assert.equal(flush.ghost.ok, true);
assert.equal(flush.save.ok, true);
assert.equal(runOnline.lastRun.score, 9);
assert.equal(runOnline.lastRun.submitted, true);
assert.ok(runOnline.lastRun.seconds >= 6, "the run duration is kept for later bound checks");
const flushScorePost = runFetch.calls.find((c) => c.method === "POST" && c.url.includes("/api/leaderboard"));
assert.equal(flushScorePost.body.seconds, runOnline.lastRun.seconds, "the run duration is sent for server-side rate bounds");
const again = await runOnline.flushRun({ score: 9 });
assert.equal(again.skipped, true, "a second flush is a no-op");

// ---------- Copy helpers ----------

assert.equal(formatDayLabel("2026-12-18"), "Dec 18");
assert.equal(formatDayLabel("bad"), "today");
assert.equal(utcDay(Date.parse("2026-12-18T23:30:00Z")), "2026-12-18");
assert.equal(cleanName("  Ada  "), "Ada");
assert.equal(cleanName("a\u0000b"), "ab");
assert.equal(cleanName("x".repeat(40)).length, NAME_MAX);
assert.equal(cleanName(null), "");

console.log("online checks passed (net, daily seed, saves, leaderboard, ghosts)");
