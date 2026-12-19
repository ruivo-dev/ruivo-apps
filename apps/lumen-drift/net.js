/**
 * net.js - the Lumen Drift API client (LD-008).
 *
 * A tiny, failure-tolerant wrapper around fetch for https://api.ruivo.dev.
 * Nothing in here ever throws into the game loop: every call resolves to a
 * plain result object
 *
 *   { ok, status, error, data, updatedAt }
 *
 * where `error` is null or one of "offline", "timeout" or "http". The game can
 * therefore always keep playing: an unreachable API is just an offline world.
 *
 * Base URL resolution (dev-friendly, in this order):
 *   1. `?api=<url>` on the page URL ("?api=off" disables networking); a real
 *      URL is remembered in localStorage so reloads keep using it.
 *   2. localStorage `lumen-drift:api-base:v1`.
 *   3. https://api.ruivo.dev
 *
 * No DOM or Three.js dependency: `search`, `storage` and `fetch` are injected,
 * so the module runs unchanged in the browser and in Node tests.
 */

export const API_BASE_DEFAULT = "https://api.ruivo.dev";
export const API_BASE_KEY = "lumen-drift:api-base:v1";
export const API_TIMEOUT_MS = 3000;

const OFF_VALUES = /^(off|offline|none|0|false|no)$/i;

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

function headerOf(res, name) {
  if (!res || !res.headers) return null;
  const headers = res.headers;
  if (typeof headers.get === "function") {
    try {
      return headers.get(name);
    } catch (err) {
      return null;
    }
  }
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) return headers[key];
  }
  return null;
}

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
    return {
      ok,
      status,
      error,
      data: null,
      updatedAt: null,
      saveToken: null,
      saveRevision: null,
    };
  }

  function parseRevision(value) {
    if (typeof value !== "string" || !/^\d{1,15}$/.test(value.trim())) return null;
    const revision = Number(value.trim());
    return Number.isSafeInteger(revision) ? revision : null;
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
      const updatedAt = headerOf(res, "x-save-updated-at");
      const saveToken = headerOf(res, "x-save-token");
      const saveRevision = parseRevision(headerOf(res, "x-save-revision"));
      if (!res.ok) {
        return { ok: false, status: res.status, error: "http", data, updatedAt, saveToken, saveRevision };
      }
      return { ok: true, status: res.status, error: null, data, updatedAt, saveToken, saveRevision };
    } catch (err) {
      const name = err && err.name;
      const message = String((err && err.message) || "");
      const aborted = name === "AbortError" || /abort/i.test(message);
      return emptyResult(false, 0, aborted ? "timeout" : "offline");
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function saveHeaders(token, extra, revision, accountToken) {
    const headers = { "x-save-client": "2" };
    if (token) headers["x-save-token"] = token;
    if (accountToken) headers["x-account-token"] = accountToken;
    if (Number.isSafeInteger(revision) && revision >= 0) {
      headers["x-save-revision"] = String(revision);
    }
    return { ...headers, ...(extra || {}) };
  }

  function accountHeaders(token, extra) {
    const headers = {};
    if (token) headers["x-account-token"] = token;
    return { ...headers, ...(extra || {}) };
  }

  return {
    baseUrl,
    enabled: !!baseUrl,
    timeoutMs: defaultTimeout,
    request,
    get: (path, opts) => request("GET", path, opts),
    post: (path, body, opts) => request("POST", path, { ...opts, body }),
    put: (path, body, opts) => request("PUT", path, { ...opts, body }),

    // Endpoint helpers, one per route the game uses.
    seedToday: (opts) => request("GET", "/api/seed/today", opts),
    leaderboard: (opts = {}) => request("GET", "/api/leaderboard", {
      ...opts,
      query: { limit: opts.limit, seed: opts.seed },
    }),
    submitScore: (entry, opts) => request("POST", "/api/leaderboard", { ...opts, body: entry }),
    // LD-060: flag a public leaderboard entry or ghost by id.
    report: (payload, opts) => request("POST", "/api/reports", { ...opts, body: payload }),
    getSave: (profileId, opts = {}) => request("GET", "/api/save/" + encodeURIComponent(profileId), {
      ...opts,
      headers: saveHeaders(opts.token, opts.headers, undefined, opts.accountToken),
    }),
    putSave: (profileId, blob, opts = {}) => request("PUT", "/api/save/" + encodeURIComponent(profileId), {
      ...opts,
      headers: saveHeaders(opts.token, opts.headers, opts.revision, opts.accountToken),
      body: blob,
    }),
    recoverSave: (profileId, recovery, opts = {}) => request(
      "POST",
      "/api/save/" + encodeURIComponent(profileId) + "/recover",
      { ...opts, headers: saveHeaders(opts.token, opts.headers), body: { recovery } },
    ),
    // LD-057: remove the cloud copy (local progress is untouched).
    deleteSave: (profileId, opts = {}) => request("DELETE", "/api/save/" + encodeURIComponent(profileId), {
      ...opts,
      headers: saveHeaders(opts.token, opts.headers, undefined, opts.accountToken),
    }),

    // LD-058: optional accounts and cross-device cloud saves.
    accountRegister: (username, password, opts = {}) => request("POST", "/api/account/register", {
      ...opts,
      body: { username, password },
    }),
    accountLogin: (username, password, opts = {}) => request("POST", "/api/account/login", {
      ...opts,
      body: { username, password },
    }),
    accountMe: (token, opts = {}) => request("GET", "/api/account/me", {
      ...opts,
      headers: accountHeaders(token, opts.headers),
    }),
    accountSaves: (token, opts = {}) => request("GET", "/api/account/saves", {
      ...opts,
      headers: accountHeaders(token, opts.headers),
    }),
    accountLogout: (token, opts = {}) => request("POST", "/api/account/logout", {
      ...opts,
      headers: accountHeaders(token, opts.headers),
    }),
    accountRevoke: (token, opts = {}) => request("POST", "/api/account/revoke", {
      ...opts,
      headers: accountHeaders(token, opts.headers),
    }),
    accountLinkSave: (profileId, opts = {}) => {
      const body = { profileId };
      if (typeof opts.recovery === "string" && opts.recovery) body.recovery = opts.recovery;
      return request("POST", "/api/account/saves/link", {
        ...opts,
        headers: saveHeaders(opts.token, opts.headers, undefined, opts.accountToken),
        body,
      });
    },
    listGhosts: (opts = {}) => request("GET", "/api/ghosts", {
      ...opts,
      query: { seed: opts.seed, limit: opts.limit },
    }),
    postGhost: (ghost, opts) => request("POST", "/api/ghosts", { ...opts, body: ghost }),
  };
}
