/**
 * sw.js - offline shell for Abyssfall.
 *
 * Network-first: a dev server or a fresh deploy always wins, and the cache is
 * only a fallback when the network is gone (a Steam Deck in offline mode, a
 * phone in a tunnel). Bump CACHE when the file list changes.
 */

const CACHE = "blood-abyssfall-v1";
const ASSETS = [
  "./",
  "index.html",
  "styles.css",
  "main.js",
  "game.js",
  "game.wasm",
  "view.js",
  "hud.js",
  "titlescene.js",
  "slotart.js",
  "constants.js",
  "anomalies.js",
  "upgrades.js",
  "rewards.js",
  "worlds.js",
  "icons.js",
  "unlocks.js",
  "meta.js",
  "ui.js",
  "audio.js",
  "version.js",
  "favicon.svg",
  "icon-192.png",
  "icon-512.png",
  "manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(self.location.origin)) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request).then((hit) => hit ?? caches.match("index.html"))),
  );
});
