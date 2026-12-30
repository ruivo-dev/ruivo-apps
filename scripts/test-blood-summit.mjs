#!/usr/bin/env node
/**
 * scripts/test-blood-summit.mjs - deterministic end-to-end suite for the
 * Blood Summit Rush full port (Blood v2 core + browser host).
 *
 *   bash scripts/build.sh
 *   NODE_PATH=/path/to/node_modules node scripts/test-blood-summit.mjs [repo]
 *
 * Serves dist/ with application/wasm, launches Chromium, and verifies:
 *   - game.wasm has zero imports and exports the Blood v2 core contract
 *   - boot/menu: 7 maps, 4 modes, settings, daily + weekly challenges
 *   - starting runs on Peak, Glassfall, Glacier and Gale with world_data
 *     entities (rings, obstacles, hazards, secrets, aligned landmark gate)
 *   - deterministic Blood core physics (dive, tuck, flare, pitch/roll, tricks)
 *   - ring/trick events, score, risky multiplier, boost, surge, secrets, lines
 *   - crash (terrain, pillar, spire, tower, avalanche), finish, sector splits
 *   - host pause/resume, crash summary/restart, zen no-crash/records,
 *     survival avalanche active, race field + rubber-band, telemetry
 *   - desktop 1280x720 and mobile 390x844 layouts + touch controls
 *   - visual parity (Three.js render stack): renderer.info calls/tris sanity,
 *     3D player + 5 rival flyer models (not chevron quads), all 7 maps' distinct
 *     terrain + signature landmark geometry, Glassfall towers, Glacier ice,
 *     live pause/summary/mobile frames, zero WebGL/console errors
 *   - zero page/console errors
 *
 * Uses window.__bloodSummit (existing host debug handle) plus its own fresh
 * WebAssembly rig for deterministic core tests; it never edits host files.
 * The test server appends a non-invasive wrapper to vendor/three.module.js to
 * observe renderer/scene/camera if the host does not expose them (tests only).
 * The 11 visual-parity checks are defensive: they fail with "render layer
 * pending" until the Three.js render layer + host integration merge.
 * Pass --shots to write audit screenshots (menu, 7 maps, race, pause, summary,
 * mobile) to qa-shots/. Exits 1 if any check fails.
 */
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright-core"));
} catch {
  console.error("playwright-core not found. Set NODE_PATH to a node_modules containing it.");
  process.exit(1);
}

const args = process.argv.slice(2);
const shots = args.includes("--shots");
const repo = path.resolve(args.find((a) => !a.startsWith("--")) || ".");
const dist = path.join(repo, "dist");
const appRoot = path.join(dist, "blood-summit-rush");
if (!fs.existsSync(path.join(appRoot, "index.html"))) {
  console.error(`No built app at ${appRoot} - run bash scripts/build.sh first.`);
  process.exit(1);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".wasm": "application/wasm",
};
// Observe the Three.js renderer/scene from the test side without requiring the
// host to expose internal objects: append a tiny non-invasive wrapper to the
// served three.module.js that records the renderer, scene and camera passed to
// WebGLRenderer.prototype.render. Zero behaviour change.
const THREE_HOOK = `
;globalThis.__qaThree = globalThis.__qaThree || {};
(function () {
  try {
    var Orig = WebGLRenderer;
    if (!Orig || Orig.__qaHooked) return;
    var Wrapped = class extends Orig {
      constructor() {
        super(...arguments);
        var self = this;
        var orig = this.render;
        this.render = function (scene, camera) {
          try {
            globalThis.__qaThree.renderer = self;
            if (scene && scene.isScene) {
              globalThis.__qaThree.scene = scene;
              globalThis.__qaThree.scenes = globalThis.__qaThree.scenes || [];
              if (globalThis.__qaThree.scenes.indexOf(scene) < 0) globalThis.__qaThree.scenes.push(scene);
            }
            if (camera) globalThis.__qaThree.camera = camera;
          } catch (e) {}
          return orig.apply(this, arguments);
        };
      }
    };
    Wrapped.__qaHooked = true;
    WebGLRenderer = Wrapped;
  } catch (e) {}
})();
`;
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]);
  let f = path.resolve(dist, "." + u);
  if (u.endsWith("/")) f = path.join(f, "index.html");
  if (!f.startsWith(dist + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
    res.writeHead(404);
    res.end();
    return;
  }
  const ct = MIME[path.extname(f)] || "application/octet-stream";
  if (/\/three\.module\.js$/i.test(f)) {
    try {
      const src = fs.readFileSync(f, "utf8") + THREE_HOOK;
      res.writeHead(200, { "content-type": ct, "cache-control": "no-store" });
      res.end(src);
      return;
    } catch {}
  }
  res.writeHead(200, { "content-type": ct, "cache-control": "no-store" });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}/blood-summit-rush/`;

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: !!ok, detail: String(detail ?? "") });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${String(detail).replace(/\s+/g, " ").slice(0, 280)})` : ""}`);
};
const group = async (name, fn) => {
  try {
    await fn();
  } catch (e) {
    check(`${name} (group ran without throwing)`, false, e?.message || e);
    const p = e?.page || null;
    if (shots && p) {
      try {
        const dir = path.join(repo, "qa-shots");
        fs.mkdirSync(dir, { recursive: true });
        await p.screenshot({ path: path.join(dir, `blood-summit-fail-${Date.now()}.png`) });
      } catch {}
    }
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const finite = (v) => typeof v === "number" && Number.isFinite(v);
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;

const MAP_IDS = ["peak", "needle", "hollow", "redhorn", "gale", "glassfall", "glacier"];
const MAP_INDEX = { peak: 0, needle: 1, hollow: 2, redhorn: 3, gale: 4, glassfall: 5, glacier: 6 };
const MAP_NAMES = {
  peak: "The Peak",
  needle: "Needle Ridge",
  hollow: "Hollow Giant",
  redhorn: "Redhorn",
  gale: "Gale Pass",
  glassfall: "Glassfall",
  glacier: "Glacier Bores",
};
const MODE_CORE = { descent: 1, survival: 2, race: 3, zen: 4 };
const EXPECTED_THEMES = [0, 0, 0, 0, 0, 1, 2];
const EXPECTED_FINISH_Z = [-8600, -7900, -7200, -6600, -6000, -6800, -7800];

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const home = process.env.HOME || os.homedir();
  const found = [];
  const walk = (dir, d) => {
    if (d > 4) return;
    let es;
    try {
      es = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of es) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, d + 1);
      else if (e.name === "chrome-headless-shell" || e.name === "chrome") found.push(p);
    }
  };
  for (const r of [path.join(home, "Library", "Caches", "ms-playwright"), path.join(home, ".cache", "ms-playwright")]) walk(r, 0);
  found.sort().reverse();
  return found.find((p) => p.includes("headless")) || found[0];
}

// ------------------------------------------------------------------ QA prelude
// Installed into each page with page.evaluate(qaPrelude). It is fully
// self-contained: DOM adapters for the menu/HUD plus a fresh WebAssembly rig
// for deterministic core tests that never disturbs the live host loop.
function qaPrelude() {
  const MAP_IDS = ["peak", "needle", "hollow", "redhorn", "gale", "glassfall", "glacier"];
  const MAP_NAMES = {
    peak: "The Peak",
    needle: "Needle Ridge",
    hollow: "Hollow Giant",
    redhorn: "Redhorn",
    gale: "Gale Pass",
    glassfall: "Glassfall",
    glacier: "Glacier Bores",
  };
  const MODE_IDS = ["descent", "survival", "race", "zen"];
  const ERROR_WORDS = /error|failed|unavailable|no webgl/i;

  const isShown = (el) => {
    if (!el || !(el instanceof Element)) return false;
    if (el.hidden) return false;
    if (el.classList?.contains("hidden")) return false;
    if (el.getAttribute?.("aria-hidden") === "true") return false;
    let s;
    try {
      s = getComputedStyle(el);
    } catch {
      return false;
    }
    if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const onScreen = (el) => {
    if (!isShown(el)) return false;
    const r = el.getBoundingClientRect();
    return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  };
  const inViewport = (el, pad = 1.5) => {
    if (!isShown(el)) return false;
    const r = el.getBoundingClientRect();
    return r.left >= -pad && r.top >= -pad && r.right <= innerWidth + pad && r.bottom <= innerHeight + pad;
  };
  const rectOf = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) };
  };
  const textOf = (el, max = 160) => ((el?.innerText || el?.textContent || "").replace(/\s+/g, " ").trim().slice(0, max));
  const frames = (n = 2) =>
    new Promise((res) => {
      let k = 0;
      const step = () => {
        if (++k >= Math.max(1, n)) res();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });

  const parseOut = (b) => ({
    mode: b[0], x: b[1], y: b[2], z: b[3], yaw: b[4], pitch: b[5], roll: b[6], speed: b[7], alt: b[8],
    surge: b[9], surgeT: b[10], score: b[11], dist: b[12], rings: b[13], chain: b[14], ringLine: b[15],
    time: b[16], boostT: b[17], trickType: b[18], trickAngle: b[19], recover: b[20], prox: b[21],
    eventValue: b[22], crashKind: b[23], trickActive: b[24], trickTime: b[25], trickDir: b[26],
    trickChain: b[27], trickFlash: b[28], ringNext: b[29], riskyCount: b[30], landmarkCount: b[31],
    avalancheGap: b[32], avalancheActive: b[33], avalancheRide: b[34], avalancheStarted: b[35],
    avalancheSpeed: b[36], racePos: b[37], raceTotal: b[38], raceTarget: b[39], racePassed: b[40],
    sectorNext: b[41], lastSectorTime: b[42], lastSectorSplit: b[43], lowLineTime: b[44], rideTime: b[45],
    lowTricks: b[46], bestTrick: b[47], secrets: b[48], ghostTarget: b[49], mapId: b[50], windMod: b[51],
    tailwind: b[52], riskyMult: b[53], ghostDelta: b[54], events: b[55], outran: b[56],
    sectorTimes: [b[57], b[58], b[59]], sectorSplits: [b[60], b[61], b[62]], finishTime: b[63],
  });
  const parseWorld = (b) => {
    const header = {
      id: b[0], difficulty: b[1], theme: b[2], hazard: b[3], landmark: b[4], seed: b[5],
      finishZ: b[6], bend: b[7], twist: b[8], width: b[9], ridge: b[10], spur: b[11], phase: b[12],
      wind: b[13], turnMod: b[14], dragMod: b[15], draft: b[16], ringSpacing: b[17],
      hazardCount: b[18], hazardStrength: b[19], landmarkRingIndex: b[20], lift: b[21],
      ringCap: b[22], obsCap: b[23],
    };
    const rings = [];
    const obstacles = [];
    const rivals = [];
    const hazards = [];
    const secrets = [];
    for (let i = 0; i < 32; i++) {
      const o = 64 + i * 6;
      rings.push({ x: b[o], y: b[o + 1], z: b[o + 2], r: b[o + 3], kind: b[o + 4], yaw: b[o + 5] });
    }
    for (let i = 0; i < 40; i++) {
      const o = 256 + i * 8;
      obstacles.push({ x: b[o], y: b[o + 1], z: b[o + 2], r: b[o + 3], top: b[o + 4], phase: b[o + 5], spin: b[o + 6], kind: b[o + 7] });
    }
    for (let i = 0; i < 5; i++) {
      const o = 576 + i * 8;
      rivals.push({ x: b[o], y: b[o + 1], z: b[o + 2], base: b[o + 3], cur: b[o + 4], rubber: b[o + 5], finishedAt: b[o + 6], phase: b[o + 7] });
    }
    for (let i = 0; i < 10; i++) {
      const o = 616 + i * 6;
      hazards.push({ x: b[o], y: b[o + 1], z: b[o + 2], r: b[o + 3], strength: b[o + 4], width: b[o + 5] });
    }
    for (let i = 0; i < 4; i++) {
      const o = 676 + i * 4;
      secrets.push({ x: b[o], y: b[o + 1], z: b[o + 2], found: b[o + 3] });
    }
    const landmark = { x: b[692], y: b[693], z: b[694], gx: b[695], gy: b[696], gz: b[697], r: b[698], kind: b[699] };
    return { header, rings, obstacles, rivals, hazards, secrets, landmark };
  };

  // Fresh independent wasm instance for deterministic core checks.
  let rigPromise = null;
  const makeRig = () => {
    if (rigPromise) return rigPromise;
    rigPromise = (async () => {
      const bytes = await (await fetch("game.wasm")).arrayBuffer();
      const { instance } = await WebAssembly.instantiate(bytes, {});
      const e = instance.exports;
      if (typeof e.__wasm_call_ctors === "function") e.__wasm_call_ctors();
      if (typeof e.blood_alloc !== "function") throw new Error("blood_alloc export missing");
      const statePtr = e.blood_alloc(192 * 4, 16) >>> 0;
      const outPtr = e.blood_alloc(768 * 4, 16) >>> 0;
      const worldPtr = e.blood_alloc(768 * 4, 16) >>> 0;
      if (!statePtr || !outPtr || !worldPtr) throw new Error("blood_alloc returned 0");
      const S = () => new Float32Array(e.memory.buffer, statePtr, 192);
      const O = () => new Float32Array(e.memory.buffer, outPtr, 768);
      const W = () => new Float32Array(e.memory.buffer, worldPtr, 768);
      const rig = {
        exports: e,
        memory: e.memory,
        statePtr,
        outPtr,
        worldPtr,
        reset(mapId = 0, mode = 1, opts = {}) {
          const seed = opts.seed ?? 0;
          const target = opts.target ?? 0;
          const wind = opts.wind ?? 1;
          const tail = opts.tail ?? 0;
          const risky = opts.risky ?? 1;
          e.reset(statePtr, 192, mapId >>> 0, mode >>> 0, seed >>> 0, target, wind, tail, risky);
        },
        rawOut() {
          return Array.from(O());
        },
        out() {
          return parseOut(O());
        },
        tick(input = 0, ax = 0, ay = 0, dt = 1 / 60) {
          const ev = typeof e.tick === "function" ? e.tick(statePtr, 192, input >>> 0, ax, ay, dt, outPtr, 768) >>> 0 : 0;
          const o = parseOut(O());
          o.events = ev;
          return o;
        },
        state() {
          return Array.from(S());
        },
        set(off, val) {
          if (off >= 0 && off < 192) S()[off] = val;
        },
        place(p = {}) {
          const s = S();
          if (p.x !== undefined) s[0] = p.x;
          if (p.y !== undefined) s[1] = p.y;
          if (p.z !== undefined) {
            s[2] = p.z;
            s[7] = p.prevZ !== undefined ? p.prevZ : p.z;
          }
          if (p.yaw !== undefined) s[3] = p.yaw;
          if (p.pitch !== undefined) s[4] = p.pitch;
          if (p.roll !== undefined) s[5] = p.roll;
          if (p.speed !== undefined) s[6] = p.speed;
        },
        worldData(mapId) {
          const n = e.world_data(mapId >>> 0, worldPtr, 768) >>> 0;
          const parsed = parseWorld(W());
          return { len: n, ...parsed };
        },
        worldHeight(mapId, x, z) {
          return e.world_height(mapId >>> 0, x, z);
        },
        centerX(mapId, z) {
          return e.center_x(mapId >>> 0, z);
        },
      };
      return rig;
    })();
    return rigPromise;
  };

  // Host glue: find the host's core handle without assuming a single property
  // name, then read the 768-float frame packet straight from wasm memory.
  const hostCore = () => {
    const bs = window.__bloodSummit;
    if (!bs) return null;
    const cands = [bs.core, bs.wasm, bs.coreHandle, bs.runtime, bs.engine, bs.blood, bs.coreAPI];
    for (const c of cands) {
      try {
        if (c && c.exports && typeof c.exports.tick === "function") return c;
      } catch {}
    }
    for (const k of Object.keys(bs)) {
      try {
        const v = bs[k];
        if (v && v.exports && typeof v.exports.tick === "function") return v;
      } catch {}
    }
    return null;
  };
  const hostMemPtr = () => {
    const c = hostCore();
    if (!c) return null;
    const mem = c.memory || c.exports?.memory;
    const ptr = c.outPtr ?? c.out_ptr ?? c.out ?? c.outBufPtr;
    if (!mem || ptr == null) return null;
    if (mem.buffer.byteLength < (ptr >>> 0) + 768 * 4) return null;
    return { c, mem, ptr: ptr >>> 0 };
  };
  const hostOut = () => {
    const view = hostMemPtr();
    if (view) {
      try {
        const o = parseOut(new Float32Array(view.mem.buffer, view.ptr, 768));
        if (Number.isFinite(o.mode) && Number.isFinite(o.x)) return o;
      } catch {}
    }
    const bs = window.__bloodSummit;
    const st = bs?.state;
    if (st && typeof st === "object" && !Array.isArray(st)) {
      const pick = (...ks) => {
        for (const k of ks) if (st[k] !== undefined && st[k] !== null) return st[k];
        return undefined;
      };
      let mode = pick("mode", "runMode");
      if (typeof mode === "string") {
        const m = {
          menu: 0, idle: 0, boot: 0, flying: 1, descent: 1, survival: 2, race: 3, zen: 4,
          crash: 5, over: 5, summary: 5, finished: 6, finish: 6, complete: 6,
        };
        mode = m[mode.toLowerCase()] ?? 0;
      }
      const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
      return {
        mode: num(mode), x: num(pick("x", "posX")), y: num(pick("y", "posY")), z: num(pick("z", "posZ")),
        yaw: num(pick("yaw")), pitch: num(pick("pitch")), roll: num(pick("roll")), speed: num(pick("speed")),
        alt: num(pick("alt", "altitude")), surge: num(pick("surge")), surgeT: num(pick("surgeT", "surge_t")),
        score: num(pick("score")), dist: num(pick("dist", "distance")), rings: num(pick("rings")),
        chain: num(pick("chain")), ringLine: num(pick("ringLine", "ring_line")),
        time: num(pick("time", "runTime", "run_time")), boostT: num(pick("boostT", "boost_t")),
        trickType: num(pick("trickType")), trickAngle: num(pick("trickAngle")), recover: num(pick("recover")),
        prox: num(pick("prox"), 1), eventValue: num(pick("eventValue")), crashKind: num(pick("crashKind")),
        trickActive: num(pick("trickActive")), trickTime: num(pick("trickTime")), trickDir: num(pick("trickDir")),
        trickChain: num(pick("trickChain")), trickFlash: num(pick("trickFlash")), ringNext: num(pick("ringNext")),
        riskyCount: num(pick("riskyCount")), landmarkCount: num(pick("landmarkCount")),
        avalancheGap: num(pick("avalancheGap")), avalancheActive: num(pick("avalancheActive")),
        avalancheRide: num(pick("avalancheRide")), avalancheStarted: num(pick("avalancheStarted")),
        avalancheSpeed: num(pick("avalancheSpeed")), racePos: num(pick("racePos")),
        raceTotal: num(pick("raceTotal"), 6), raceTarget: num(pick("raceTarget")),
        racePassed: num(pick("racePassed")), sectorNext: num(pick("sectorNext")),
        lastSectorTime: num(pick("lastSectorTime")), lastSectorSplit: num(pick("lastSectorSplit")),
        lowLineTime: num(pick("lowLineTime")), rideTime: num(pick("rideTime")), lowTricks: num(pick("lowTricks")),
        bestTrick: num(pick("bestTrick")), secrets: num(pick("secrets", "secretsFound")),
        ghostTarget: num(pick("ghostTarget")), mapId: num(pick("mapId", "map_id")),
        windMod: num(pick("windMod"), 1), tailwind: num(pick("tailwind")),
        riskyMult: num(pick("riskyMult"), 1), ghostDelta: num(pick("ghostDelta")),
        events: num(pick("events", "eventBits")), outran: num(pick("outran")),
        sectorTimes: Array.isArray(st.sectorTimes) ? st.sectorTimes : [0, 0, 0],
        sectorSplits: Array.isArray(st.sectorSplits) ? st.sectorSplits : [0, 0, 0],
        finishTime: num(pick("finishTime")),
      };
    }
    return null;
  };
  const hostRivals = () => {
    const view = hostMemPtr();
    if (!view) return null;
    const b = new Float32Array(view.mem.buffer, view.ptr, 768);
    const rows = [];
    for (let i = 0; i < 5; i++) {
      const o = 576 + i * 8;
      rows.push({ x: b[o], y: b[o + 1], z: b[o + 2], base: b[o + 3], cur: b[o + 4], rubber: b[o + 5], finishedAt: b[o + 6], phase: b[o + 7] });
    }
    return rows;
  };
  const hostWorldHeight = (mapId, x, z) => {
    const c = hostCore();
    if (!c?.exports || typeof c.exports.world_height !== "function") return null;
    try {
      const v = c.exports.world_height(mapId >>> 0, x, z);
      return Number.isFinite(+v) ? +v : null;
    } catch {
      return null;
    }
  };
  const hostCenterX = (mapId, z) => {
    const c = hostCore();
    if (!c?.exports || typeof c.exports.center_x !== "function") return null;
    try {
      const v = c.exports.center_x(mapId >>> 0, z);
      return Number.isFinite(+v) ? +v : null;
    } catch {
      return null;
    }
  };
  const hostWorldData = (mapId) => {
    const c = hostCore();
    if (!c?.exports || typeof c.exports.world_data !== "function") throw new Error("host core world_data missing");
    const e = c.exports;
    const alloc = typeof e.blood_alloc === "function" ? e.blood_alloc(768 * 4, 16) >>> 0 : 0;
    const ptr = alloc || (c.worldPtr ?? c.outPtr);
    if (!ptr) throw new Error("no scratch pointer for world_data");
    const n = e.world_data(mapId >>> 0, ptr, 768) >>> 0;
    const parsed = parseWorld(new Float32Array(e.memory.buffer, ptr, 768));
    if (alloc && typeof e.blood_free === "function") {
      try {
        e.blood_free(alloc);
      } catch {}
    }
    return { len: n, ...parsed };
  };
  const getWorldData = async (mapId) => {
    try {
      return hostWorldData(mapId);
    } catch {
      const rig = await makeRig();
      return rig.worldData(mapId);
    }
  };

  const normalizeMapId = (v) => {
    if (v == null) return null;
    const s = String(v).trim().toLowerCase();
    if (MAP_IDS.includes(s)) return s;
    if (/^[0-6]$/.test(s)) return MAP_IDS[+s];
    for (const id of MAP_IDS) if (MAP_NAMES[id].toLowerCase() === s) return id;
    if (s.includes("peak")) return "peak";
    if (s.includes("needle")) return "needle";
    if (s.includes("hollow")) return "hollow";
    if (s.includes("redhorn") || s.includes("red horn")) return "redhorn";
    if (s.includes("gale")) return "gale";
    if (s.includes("glassfall") || s.includes("glass fall")) return "glassfall";
    if (s.includes("glacier") || s.includes("bore")) return "glacier";
    return null;
  };
  const normalizeModeId = (v) => {
    const s = String(v ?? "").trim().toLowerCase();
    if (MODE_IDS.includes(s)) return s;
    if (s.includes("surv")) return "survival";
    if (s.includes("race") || s.includes("rival")) return "race";
    if (s.includes("zen") || s.includes("practice") || s.includes("relax")) return "zen";
    if (s.includes("desc") || s.includes("free") || s.includes("standard")) return "descent";
    if (s === "1") return "descent";
    if (s === "2") return "survival";
    if (s === "3") return "race";
    if (s === "4") return "zen";
    return null;
  };
  const mapCandidateElements = () => {
    const sels = [
      "#pick-map [data-map]", "#pick-map [data-map-id]", "#pick-map .card", "#pick-map button",
      ".map-card", ".map-btn", ".map-tile", "[data-map]", "[data-map-id]", "[data-mapid]", "button",
    ];
    const set = [];
    const seen = new Set();
    for (const sel of sels) {
      try {
        for (const el of document.querySelectorAll(sel)) {
          if (seen.has(el)) continue;
          seen.add(el);
          set.push(el);
        }
      } catch {}
    }
    return set;
  };
  const mapElement = (id) => {
    const els = mapCandidateElements();
    for (const el of els) {
      const ds = el.dataset || {};
      if (normalizeMapId(ds.map) === id || normalizeMapId(ds.mapId) === id || normalizeMapId(ds.mapid) === id) return el;
    }
    const nameRe = new RegExp("\\b" + MAP_NAMES[id].replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i");
    for (const el of els) {
      if (el.querySelector && el.querySelector("button") && el.tagName !== "BUTTON") continue;
      const t = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (t.length > 120 || !nameRe.test(t)) continue;
      const matches = MAP_IDS.filter((k) => new RegExp("\\b" + MAP_NAMES[k].replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i").test(t));
      if (matches.length === 1 && matches[0] === id) return el;
    }
    return null;
  };
  const mapLocked = (el) => !!el && (el.disabled === true || el.getAttribute?.("aria-disabled") === "true" || /(?:^|\s)(?:locked|is-locked)(?:\s|$)/.test(el.className || ""));
  const maps = () => {
    const rows = [];
    for (const id of MAP_IDS) {
      const el = mapElement(id);
      if (!el) continue;
      rows.push({ id, name: MAP_NAMES[id], text: textOf(el, 100), locked: mapLocked(el), onScreen: onScreen(el) });
    }
    return rows;
  };

  const modeCandidateElements = () => {
    const set = [];
    const seen = new Set();
    for (const sel of ["[data-mode]", ".mode-btn", "button", '[role="button"]']) {
      try {
        for (const el of document.querySelectorAll(sel)) {
          if (seen.has(el)) continue;
          seen.add(el);
          set.push(el);
        }
      } catch {}
    }
    return set;
  };
  const modeElement = (id) => {
    const els = modeCandidateElements();
    for (const el of els) {
      if (el.dataset && normalizeModeId(el.dataset.mode) === id) return el;
    }
    const label = { descent: /descent/i, survival: /survival/i, race: /race/i, zen: /zen/i }[id];
    for (const el of els) {
      const t = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (t.length <= 48 && label.test(t)) return el;
    }
    return null;
  };
  const modes = () => {
    const rows = [];
    for (const id of MODE_IDS) {
      const el = modeElement(id);
      if (!el) continue;
      rows.push({
        id,
        text: textOf(el, 60),
        active: el.classList?.contains("is-on") || el.classList?.contains("active") || el.classList?.contains("is-active") || el.getAttribute?.("aria-pressed") === "true",
        onScreen: onScreen(el),
      });
    }
    return rows;
  };
  const selectMode = (id) => {
    const el = modeElement(id);
    if (el) {
      try {
        el.click();
      } catch {}
    }
    try {
      if (window.__bloodSummit?.setMode) window.__bloodSummit.setMode(id);
    } catch {}
    return { ok: !!el, via: el ? "click" : "missing", text: textOf(el, 60) };
  };
  const selectMap = (id) => {
    const el = mapElement(id);
    const bs = window.__bloodSummit;
    let via = "none";
    let locked = false;
    if (el) {
      locked = mapLocked(el);
      try {
        el.click();
        via = "click";
      } catch {
        via = "click-error";
      }
    }
    if (via !== "click" || locked) {
      try {
        bs?.selectMap?.(id);
        bs?.setMap?.(id);
      } catch {}
      try {
        if (bs?.profile && typeof bs.profile === "object") bs.profile.selectedMap = id;
      } catch {}
      if (via === "none" && (bs?.selectMap || bs?.setMap || bs?.profile)) via = "debug";
    }
    return { ok: via !== "none", via, locked, text: textOf(el, 80) };
  };

  const menuElement = () => {
    for (const sel of ["#menu", "#start", ".overlay-menu", ".start-screen", ".menu-panel"]) {
      const el = document.querySelector(sel);
      if (isShown(el)) return el;
    }
    return null;
  };
  const menuVisible = () => !!menuElement();
  const findButton = (patterns, root = document) => {
    for (const p of patterns) {
      if (typeof p === "string") {
        const el = document.querySelector(p);
        if (isShown(el)) return el;
      }
    }
    const regs = patterns.filter((p) => p instanceof RegExp);
    for (const el of root.querySelectorAll("button, [role=button], a")) {
      if (!isShown(el)) continue;
      const t = textOf(el, 80);
      if (regs.some((r) => r.test(t))) return el;
    }
    return null;
  };
  const findStartButton = () =>
    findButton(["#btn-start", '[data-action="start"]', ".btn-launch"], document) ||
    [...document.querySelectorAll("#menu button, #start button, .overlay-menu button, button")].find(
      (b) => isShown(b) && /launch|start|fly|drop in/i.test(textOf(b, 60)) && !/again|resume|restart|menu|settings/i.test(textOf(b, 60)),
    ) || null;
  const findSettingsButton = () =>
    findButton(["#btn-settings", '[data-action="settings"]', '[aria-label*="setting" i]'], document) ||
    [...document.querySelectorAll("button")].find((b) => isShown(b) && /settings|tune|⚙/i.test(textOf(b, 60))) || null;
  const findPauseButton = () =>
    findButton(["#btn-pause", '[aria-label*="pause" i]'], document) ||
    [...document.querySelectorAll("button")].find((b) => isShown(b) && /^(ii|❚❚|pause|⏸)$/i.test(textOf(b, 30))) || null;
  const findResumeButton = () =>
    findButton(["#btn-resume", '[data-action="resume"]'], document) ||
    [...document.querySelectorAll("button")].find((b) => isShown(b) && /resume|continue/i.test(textOf(b, 40))) || null;
  const findAgainButton = () =>
    findButton(["#btn-again", '[data-action="again"]'], document) ||
    [...document.querySelectorAll("#over button, .over-panel button, button")].find((b) => isShown(b) && /again|retry|restart|fly/i.test(textOf(b, 60))) || null;
  const findMenuButton = () =>
    findButton(["#btn-menu", "#btn-quit", '[data-action="menu"]', '[data-action="quit"]'], document) ||
    [...document.querySelectorAll("#over button, #pause button, .overlay button")].find((b) => isShown(b) && /\bmenu\b|\bquit\b/i.test(textOf(b, 60))) || null;

  const settingsDialog = () => {
    for (const sel of ["#settings", "[data-settings]", ".settings-panel", ".settings-sheet", '.overlay[role="dialog"]']) {
      for (const el of document.querySelectorAll(sel)) {
        if (isShown(el) && (sel !== '.overlay[role="dialog"]' || /setting|tune/i.test((el.getAttribute("aria-label") || "") + " " + (el.querySelector("h2")?.textContent || "")))) return el;
      }
    }
    return null;
  };
  const settingsOpen = () => !!settingsDialog();
  const closeSettings = async () => {
    const dlg = settingsDialog();
    if (!dlg) return true;
    const btn =
      findButton(["#btn-settings-close", '[data-action="settings-close"]'], dlg) ||
      [...dlg.querySelectorAll("button")].find((b) => isShown(b) && /done|close|apply|save/i.test(textOf(b, 40)));
    if (btn) btn.click();
    await frames(2);
    if (settingsOpen()) {
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", key: "Escape", bubbles: true }));
      document.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", key: "Escape", bubbles: true }));
      await frames(2);
    }
    return !settingsOpen();
  };
  const challengeButtons = () => ({
    daily: findButton(["#btn-daily", '[data-challenge="daily"]'], document) || [...document.querySelectorAll("button")].find((b) => isShown(b) && /\bdaily\b/i.test(textOf(b, 60))) || null,
    weekly: findButton(["#btn-weekly", '[data-challenge="weekly"]'], document) || [...document.querySelectorAll("button")].find((b) => isShown(b) && /\bweekly\b/i.test(textOf(b, 60))) || null,
  });
  const buttonState = (el) => el ? ({ text: textOf(el, 80), cls: el.className || "", pressed: el.getAttribute("aria-pressed"), selected: el.getAttribute("aria-selected") }) : null;
  const briefText = () => {
    const el = document.querySelector("#challenge-brief, .challenge-brief, [data-challenge-brief]");
    return el && isShown(el) ? textOf(el, 240) : "";
  };

  const storageSnapshot = () => {
    const out = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        out[k] = localStorage.getItem(k);
      }
    } catch {}
    return out;
  };

  const ensureMenu = async () => {
    const bs = window.__bloodSummit;
    if (settingsOpen()) await closeSettings();
    if (menuVisible()) return true;
    if (bs && typeof bs.quitToMenu === "function") {
      try {
        bs.quitToMenu();
      } catch {}
    } else {
      const btn = findMenuButton();
      if (btn) btn.click();
    }
    await frames(4);
    if (!menuVisible()) {
      const btn = findMenuButton();
      if (btn) {
        btn.click();
        await frames(4);
      }
    }
    return menuVisible();
  };

  const unlockAll = () => {
    const bs = window.__bloodSummit;
    let memory = false;
    let storage = false;
    const patch = (obj) => {
      if (!obj || typeof obj !== "object") return;
      if (Array.isArray(obj.unlockedMaps) && !MAP_IDS.every((id) => obj.unlockedMaps.includes(id))) {
        obj.unlockedMaps = [...MAP_IDS];
        memory = true;
      }
      if (typeof obj.level === "number" && obj.level < 20) {
        obj.level = 20;
        memory = true;
      }
      if (typeof obj.xp === "number" && obj.xp < 100000) {
        obj.xp = 100000;
        memory = true;
      }
    };
    if (bs) {
      for (const k of ["profile", "save", "data", "progress", "stateData"]) {
        try {
          patch(bs[k]);
        } catch {}
      }
      try {
        bs.saveProfile?.();
        bs.save?.();
        bs.refreshMenu?.();
        bs.refreshUI?.();
        bs.buildMenu?.();
      } catch {}
    }
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!/blood|summit/i.test(k || "")) continue;
        const raw = localStorage.getItem(k);
        if (!raw || !raw.trim().startsWith("{")) continue;
        try {
          const d = JSON.parse(raw);
          const before = JSON.stringify(d);
          const walk = (o, depth) => {
            if (!o || typeof o !== "object" || depth > 4) return;
            if (Array.isArray(o.unlockedMaps) && !MAP_IDS.every((id) => o.unlockedMaps.includes(id))) o.unlockedMaps = [...MAP_IDS];
            if ("xp" in o && typeof o.xp === "number" && o.xp < 100000) o.xp = 100000;
            if ("level" in o && typeof o.level === "number" && o.level < 20) o.level = 20;
            if (o.profile) walk(o.profile, depth + 1);
          };
          walk(d, 0);
          if (JSON.stringify(d) !== before) {
            localStorage.setItem(k, JSON.stringify(d));
            storage = true;
          }
        } catch {}
      }
    } catch {}
    return { memory, storage };
  };

  // State memory write: assumes the v2 Blood state layout starts with
  // [x,y,z,yaw,pitch,roll,speed,prev_z] (as host debugSet does), detected
  // defensively against the live frame packet.
  const placeHost = (x, y, z, opts = {}) => {
    const c = hostCore();
    const mem = c && (c.memory || c.exports?.memory);
    const ptr = c && (c.statePtr ?? c.state_ptr ?? c.state);
    if (!mem || ptr == null || mem.buffer.byteLength < (ptr >>> 0) + 192 * 4) {
      const bs = window.__bloodSummit;
      if (bs && typeof bs.debugSet === "function") {
        try {
          bs.debugSet(x, y, z);
          return { ok: true, via: "debugSet" };
        } catch {}
      }
      return { ok: false, error: "no state pointer or debugSet" };
    }
    const s = new Float32Array(mem.buffer, ptr >>> 0, 192);
    let xo = 0;
    const o = hostOut();
    if (o) {
      let found = -1;
      if (Math.abs(s[0] - o.x) < 0.05 && Math.abs(s[1] - o.y) < 0.05 && Math.abs(s[2] - o.z) < 0.05) found = 0;
      if (found < 0) {
        for (let i = 0; i < 32; i++) {
          if (Math.abs(s[i] - o.x) < 0.02 && Math.abs(s[i + 1] - o.y) < 0.02 && Math.abs(s[i + 2] - o.z) < 0.02) {
            found = i;
            break;
          }
        }
      }
      if (found >= 0) xo = found;
    }
    s[xo] = x;
    s[xo + 1] = y;
    s[xo + 2] = z;
    if (opts.yaw !== undefined) s[xo + 3] = opts.yaw;
    if (opts.pitch !== undefined) s[xo + 4] = opts.pitch;
    if (opts.roll !== undefined) s[xo + 5] = opts.roll;
    if (opts.speed !== undefined) s[xo + 6] = opts.speed;
    s[xo + 7] = opts.prevZ !== undefined ? opts.prevZ : z;
    return { ok: true, via: "memory", offsets: [xo, xo + 1, xo + 2] };
  };
  const terrainAt = async (mapId, x, z) => {
    const h = hostWorldHeight(mapId, x, z);
    if (h != null) return h;
    const rig = await makeRig();
    return rig.worldHeight(mapId, x, z);
  };
  const centerAt = async (mapId, z) => {
    const c = hostCenterX(mapId, z);
    if (c != null) return c;
    const rig = await makeRig();
    return rig.centerX(mapId, z);
  };
  const dropHost = async () => {
    const o = hostOut();
    if (!o) return { ok: false, error: "no host output" };
    const mapId = Math.round(o.mapId);
    const ground = await terrainAt(mapId, o.x, o.z);
    const placed = placeHost(o.x, ground - 6, o.z, { speed: 60 });
    return { ok: placed.ok, placed, o, ground, mapId };
  };

  const summaryElement = () => {
    for (const sel of ["#over", ".over-panel", '[data-overlay="summary"]', ".summary-panel"]) {
      const el = document.querySelector(sel);
      if (isShown(el)) return el;
    }
    return null;
  };
  const summaryVisible = () => !!summaryElement() || !!window.__bloodSummit?.summaryOpen;
  const pauseVisible = () => {
    for (const sel of ["#pause", ".pause-panel"]) {
      const el = document.querySelector(sel);
      if (isShown(el)) return true;
    }
    return window.__bloodSummit?.paused === true;
  };
  const summaryReport = () => {
    const el = summaryElement() || document.querySelector("#over");
    const bs = window.__bloodSummit;
    const btnAgain = findAgainButton();
    const btnMenu = findMenuButton();
    const text = textOf(el, 500);
    return {
      visible: summaryVisible(),
      title: textOf(document.querySelector("#over-title"), 120),
      eyebrow: textOf(document.querySelector("#over-eyebrow"), 120),
      scoreText: textOf(document.querySelector("#over-score"), 60),
      text,
      againFound: !!btnAgain,
      menuFound: !!btnMenu,
      againText: textOf(btnAgain, 60),
      rect: rectOf(el),
      summaryOpenFlag: !!bs?.summaryOpen,
    };
  };
  const clickAgain = () => {
    const b = findAgainButton();
    if (!b) return false;
    b.click();
    return true;
  };
  const clickResume = () => {
    const b = findResumeButton();
    if (b) {
      b.click();
      return "resume-button";
    }
    const p = findPauseButton();
    if (p) {
      p.click();
      return "pause-button";
    }
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", key: "Escape", bubbles: true }));
    window.dispatchEvent(new KeyboardEvent("keyup", { code: "Escape", key: "Escape", bubbles: true }));
    return "escape";
  };

  const mapElsInfo = () => {
    const rows = [];
    for (const id of MAP_IDS) {
      const el = mapElement(id);
      if (el) rows.push({ id, rect: rectOf(el), onScreen: onScreen(el) });
    }
    return rows;
  };
  const menuReport = () => {
    const menu = menuElement();
    const start = findStartButton();
    const settings = findSettingsButton();
    const ch = challengeButtons();
    return {
      handle: !!window.__bloodSummit,
      menuVisible: !!menu,
      menuRect: rectOf(menu),
      startFound: !!start,
      startRect: rectOf(start),
      startOnScreen: onScreen(start),
      settingsFound: !!settings,
      settingsOnScreen: onScreen(settings),
      settingsRect: rectOf(settings),
      dailyFound: !!ch.daily,
      dailyText: textOf(ch.daily, 80),
      dailyOnScreen: onScreen(ch.daily),
      weeklyFound: !!ch.weekly,
      weeklyText: textOf(ch.weekly, 80),
      weeklyOnScreen: onScreen(ch.weekly),
      maps: maps(),
      modes: modes(),
      mapEls: mapElsInfo(),
      modeEls: MODE_IDS.map((id) => ({ id, rect: rectOf(modeElement(id)), onScreen: onScreen(modeElement(id)) })),
      overflowX: document.documentElement.scrollWidth - innerWidth,
      bodyOverflowX: document.body.scrollWidth - innerWidth,
      viewport: { w: innerWidth, h: innerHeight },
      canvas: rectOf(document.querySelector("canvas")),
      bootText: textOf(document.querySelector("#boot"), 120),
      bootVisible: isShown(document.querySelector("#boot")),
    };
  };

  const findHudEl = (sels) => {
    for (const s of sels) {
      const el = document.querySelector(s);
      if (el && isShown(el)) return el;
    }
    return null;
  };
  const findTextEl = (root, regex, maxLen = 70) => {
    if (!root) return null;
    let best = null;
    for (const el of root.querySelectorAll("*")) {
      if (!isShown(el)) continue;
      const t = textOf(el, maxLen + 5);
      if (!t || t.length > maxLen) continue;
      if (regex.test(t) && (!best || t.length < textOf(best, maxLen + 5).length)) best = el;
    }
    return best;
  };
  const hudReport = () => {
    const hud = document.querySelector("#hud");
    const text = hud ? ((hud.innerText || hud.textContent || "").replace(/\s+/g, " ").trim()) : "";
    const pick = (sels) => findHudEl(sels);
    const els = {
      score: pick(["#h-score", "#stat-score", '[data-hud="score"]', ".stat-score"]),
      dist: pick(["#h-dist", "#stat-dist", '[data-hud="dist"]', ".stat-dist"]),
      rings: pick(["#h-rings", "#stat-rings", '[data-hud="rings"]', ".stat-rings"]),
      time: pick(["#h-time", "#stat-time", '[data-hud="time"]', ".stat-time"]),
      speed: pick(["#h-speed", "#stat-speed", '[data-hud="speed"]', ".stat-speed"]),
      alt: pick(["#h-alt", "#stat-alt", '[data-hud="alt"]', ".stat-alt"]),
      pause: findPauseButton(),
    };
    const rects = {};
    for (const k of Object.keys(els)) rects[k] = rectOf(els[k]);
    const telSimEl = pick(["#tel-sim", "#sim-telemetry", '[data-tel="sim"]']) || findTextEl(hud, /SIM\s+[\d.]+\s*(?:µs|us|ms)/i);
    const telFpsEl = pick(["#tel-fps", "#fps", '[data-tel="fps"]']) || findTextEl(hud, /\b\d+(?:\.\d+)?\s*FPS\b/i);
    return {
      visible: isShown(hud),
      text: text.slice(0, 600),
      rect: rectOf(hud),
      rects,
      onScreen: Object.fromEntries(Object.entries(els).map(([k, el]) => [k, onScreen(el)])),
      telSim: { text: textOf(telSimEl, 60), rect: rectOf(telSimEl), onScreen: onScreen(telSimEl) },
      telFps: { text: textOf(telFpsEl, 60), rect: rectOf(telFpsEl), onScreen: onScreen(telFpsEl) },
      overflowX: document.documentElement.scrollWidth - innerWidth,
      bodyOverflowX: document.body.scrollWidth - innerWidth,
      viewport: { w: innerWidth, h: innerHeight },
      canvas: rectOf(document.querySelector("canvas")),
    };
  };
  const touchButtons = () => {
    const els = [];
    const seen = new Set();
    const add = (el) => {
      if (!el || seen.has(el)) return;
      seen.add(el);
      const t = textOf(el, 40);
      if (!/tuck|flare|roll|flip/i.test(t)) return;
      const r = rectOf(el);
      els.push({ label: t, rect: r, onScreen: onScreen(el), inViewport: inViewport(el) });
    };
    for (const sel of ["#touch-actions button", ".touch-actions button", ".touch-btn", "#hud .tbtn", "[class*='touch'] button"]) {
      try {
        for (const el of document.querySelectorAll(sel)) if (isShown(el)) add(el);
      } catch {}
    }
    return els;
  };
  const touchCenter = (match) => {
    const sels = ["#touch-actions button", ".touch-actions button", ".touch-btn", "#hud .tbtn", "[class*='touch'] button", "button"];
    for (const sel of sels) {
      for (const el of document.querySelectorAll(sel)) {
        if (!isShown(el)) continue;
        const t = textOf(el, 40);
        if (match.test(t)) {
          const r = el.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: t, rect: rectOf(el), inViewport: inViewport(el) };
        }
      }
    }
    return null;
  };

  // Canonical record snapshot: settings/tutorial noise is stripped so zen can
  // be checked for "no records" without false positives on UI prefs.
  const recordSnapshot = () => {
    const bs = window.__bloodSummit;
    const out = {};
    const skipKeys = /^(settings|tutorialSeen|muted|sound|volume|hints?|lastSeen|reducedMotion|sens|invertPitch|fov|dist|shake|quality|mode|selectedMode|selectedMap|selectedCharacter|selectedLivery|lastMap|lastMode)$/i;
    const strip = (v, depth = 0) => {
      if (depth > 8 || v == null || typeof v !== "object") return v;
      if (Array.isArray(v)) return v.map((x) => strip(x, depth + 1));
      const o = {};
      for (const k of Object.keys(v).sort()) {
        if (skipKeys.test(k)) continue;
        o[k] = strip(v[k], depth + 1);
      }
      return o;
    };
    for (const k of ["profile", "save", "data", "progress"]) {
      try {
        if (bs?.[k] && typeof bs[k] === "object") out[`bs.${k}`] = strip(bs[k]);
      } catch {}
    }
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || /mute|sound|volume|setting/i.test(k)) continue;
        if (!/best|profile|record|ghost|daily|weekly|run|stat|save|progress|blood|summit/i.test(k)) continue;
        const raw = localStorage.getItem(k) || "";
        try {
          out[`ls.${k}`] = strip(JSON.parse(raw));
        } catch {
          out[`ls.${k}`] = raw;
        }
      }
    } catch {}
    return out;
  };

  // ---- visual parity probe ------------------------------------------------
  // Discovers the Three.js renderer/scene without assuming exact host property
  // names, then summarizes rendered geometry (calls/tris, player + rival flyer
  // meshes, terrain, landmark, theme props) against Blood world_data.
  const glEvents = [];
  try {
    const cv = document.querySelector("canvas");
    if (cv) {
      cv.addEventListener("webglcontextlost", () => glEvents.push("contextlost"), true);
      cv.addEventListener("webglcontextcreationerror", (e) => glEvents.push("creationerror:" + (e?.statusMessage || "")), true);
    }
    window.__qaGlEvents = glEvents;
  } catch {}

  const safe = (o, k) => { try { return o == null ? undefined : o[k]; } catch { return undefined; } };
  const isRenderer = (v) => {
    try {
      if (!v || typeof v !== "object") return false;
      if (v.isWebGLRenderer === true) return true;
      const info = safe(v, "info");
      return !!(info && info.render && typeof v.render === "function" && v.domElement && typeof info.render.calls === "number");
    } catch { return false; }
  };
  const isScene = (v) => {
    try {
      if (!v || typeof v !== "object") return false;
      if (v.isScene === true) return true;
      return v.isObject3D === true && typeof v.traverse === "function" && Array.isArray(v.children);
    } catch { return false; }
  };
  const isObject3D = (v) => { try { return !!(v && v.isObject3D === true && typeof v.traverse === "function"); } catch { return false; } };

  const find3D = () => {
    const bs = safe(window, "__bloodSummit");
    const cands = [];
    const push = (v, label) => { if (v && (typeof v === "object" || typeof v === "function")) cands.push([v, label]); };
    if (bs) {
      for (const k of ["renderer", "scene", "camera", "three", "threeScene", "threeRenderer", "render", "view", "visuals", "stage", "engine", "gfx", "world", "worldView", "terrain", "actors", "models", "player", "playerModel", "playerMesh", "flyer", "rivals", "rivalModels", "racers", "pipeline", "composer"]) push(safe(bs, k), `__bloodSummit.${k}`);
      let keys = [];
      try { keys = Object.keys(bs); } catch {}
      for (const k of keys) {
        if (k === "core" || k === "save" || k === "run" || k === "state" || k === "ui") continue;
        const v = safe(bs, k);
        if (v && typeof v === "object") push(v, `__bloodSummit.${k}`);
      }
    }
    for (const k of ["__qaThree", "__summitRush", "__bloodSummitThree", "__three", "__renderer", "__scene", "renderer", "scene"]) push(safe(window, k), `window.${k}`);
    const seen = new Set();
    let renderer = null, scene = null, camera = null;
    let rendererSrc = "", sceneSrc = "", cameraSrc = "";
    const consider = (v, src, depth) => {
      if (!v || typeof v !== "object" || seen.has(v)) return;
      seen.add(v);
      if (!renderer && isRenderer(v)) { renderer = v; rendererSrc = src; }
      if (!scene && isScene(v)) { scene = v; sceneSrc = src; }
      if (!camera && safe(v, "isCamera") === true) { camera = v; cameraSrc = src; }
      if (depth >= 2) return;
      if (Array.isArray(v)) {
        for (const x of v.slice(0, 16)) consider(x, src + "[]", depth + 1);
        return;
      }
      const ks = ["renderer", "scene", "camera", "three", "gl", "ctx", "context", "view", "visuals", "stage", "world", "root", "player", "playerModel", "playerMesh", "flyer", "model", "group", "mesh", "racers", "rivals", "rivalModels", "models", "actors"];
      for (const k of ks) {
        let x;
        try { x = v[k]; } catch { continue; }
        if (x && typeof x === "object") consider(x, src + "." + k, depth + 1);
      }
    };
    for (const [v, label] of cands) consider(v, label, 0);
    if (scene && !camera) {
      try { scene.traverse((o) => { if (!camera && o && o.isCamera) { camera = o; cameraSrc = "scene"; } }); } catch {}
    }
    return { bs, renderer, rendererSrc, scene, sceneSrc, camera, cameraSrc };
  };

  const qaMeshBaseTris = (mesh) => {
    try {
      const g = safe(mesh, "geometry");
      if (!g) return 0;
      const idx = safe(g, "index");
      if (idx && typeof idx.count === "number") return Math.floor(idx.count / 3);
      const pos = typeof g.getAttribute === "function" ? g.getAttribute("position") : null;
      return pos && typeof pos.count === "number" ? Math.floor(pos.count / 3) : 0;
    } catch { return 0; }
  };
  const qaMeshTris = (mesh) => {
    let t = qaMeshBaseTris(mesh);
    if (mesh && mesh.isInstancedMesh) t *= Math.max(0, mesh.count | 0);
    return t;
  };
  const qaVisible = (o) => {
    let p = o, guard = 0;
    while (p && guard++ < 80) { if (p.visible === false) return false; p = p.parent; }
    return true;
  };
  const qaWorldPos = (o) => {
    try {
      if (typeof o.updateWorldMatrix === "function") o.updateWorldMatrix(true, false);
      const e = o.matrixWorld?.elements;
      if (e) return [e[12], e[13], e[14]];
    } catch {}
    const p = safe(o, "position");
    return [Number(safe(p, "x")) || 0, Number(safe(p, "y")) || 0, Number(safe(p, "z")) || 0];
  };
  const qaMatInfo = (mesh) => {
    const mats = [];
    try {
      const m = mesh?.material;
      if (Array.isArray(m)) mats.push(...m);
      else if (m) mats.push(m);
    } catch {}
    return mats.map((m) => {
      let color = null;
      try { if (m && m.color && typeof m.color.getHex === "function") color = m.color.getHex(); } catch {}
      return { type: String(safe(m, "type") || ""), color, name: String(safe(m, "name") || "") };
    });
  };
  const qaGeoType = (mesh) => {
    const g = safe(mesh, "geometry");
    return String(safe(g, "type") || (g && g.isBufferGeometry ? "BufferGeometry" : "unknown"));
  };
  const qaStats = (root) => {
    const st = { meshes: 0, tris: 0, baseTris: 0, instanced: 0, instances: 0, materials: 0, geoTypes: [], matTypes: [], colors: [], bbox: null, nodes: 0 };
    if (!isObject3D(root)) return st;
    const mats = new Set(), mtypes = new Set(), gtypes = new Set(), colors = [];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity, bbOk = false;
    try {
      root.traverse((o) => {
        if (!o) return;
        st.nodes++;
        if (!o.isMesh || !qaVisible(o)) return;
        st.meshes++;
        const base = qaMeshBaseTris(o);
        st.baseTris += base;
        st.tris += o.isInstancedMesh ? base * Math.max(0, o.count | 0) : base;
        if (o.isInstancedMesh) { st.instanced++; st.instances += Math.max(0, o.count | 0); }
        for (const m of qaMatInfo(o)) {
          mats.add(m.type + ":" + m.color + ":" + m.name);
          if (m.type) mtypes.add(m.type);
          if (typeof m.color === "number") colors.push(m.color);
        }
        gtypes.add(qaGeoType(o));
        try {
          const g = o.geometry;
          if (g && !o.isInstancedMesh) {
            if (!g.boundingBox && typeof g.computeBoundingBox === "function") g.computeBoundingBox();
            const bb = g.boundingBox;
            const e = o.matrixWorld?.elements;
            if (bb && e) {
              for (const cx of [bb.min.x, bb.max.x]) for (const cy of [bb.min.y, bb.max.y]) for (const cz of [bb.min.z, bb.max.z]) {
                const x = e[0] * cx + e[4] * cy + e[8] * cz + e[12];
                const y = e[1] * cx + e[5] * cy + e[9] * cz + e[13];
                const z = e[2] * cx + e[6] * cy + e[10] * cz + e[14];
                if (x < minX) minX = x; if (x > maxX) maxX = x;
                if (y < minY) minY = y; if (y > maxY) maxY = y;
                if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
                bbOk = true;
              }
            }
          }
        } catch {}
      });
    } catch {}
    st.materials = mats.size;
    st.geoTypes = [...gtypes].slice(0, 10);
    st.matTypes = [...mtypes].slice(0, 10);
    st.colors = [...new Set(colors)].slice(0, 16);
    if (bbOk) st.bbox = { w: +(maxX - minX).toFixed(2), h: +(maxY - minY).toFixed(2), d: +(maxZ - minZ).toFixed(2) };
    st.tris = Math.round(st.tris);
    st.baseTris = Math.round(st.baseTris);
    return st;
  };
  const qaCollectInfo = (bs) => {
    const cands = [];
    const add = (v) => { if (v != null) cands.push(v); };
    for (const k of ["renderInfo", "renderStats", "stats", "frameStats"]) {
      const v = safe(bs, k);
      add(v);
      if (typeof v === "function") { try { add(v.call(bs)); } catch {} }
    }
    for (const holder of ["three", "render", "view", "visuals", "stage", "renderer"]) {
      const h = safe(bs, holder);
      if (!h || typeof h !== "object") continue;
      for (const k of ["renderInfo", "stats", "info"]) {
        const v = safe(h, k);
        if (v && typeof v !== "function") add(v);
      }
    }
    let calls = null, tris = null;
    for (const c of cands) {
      if (!c || typeof c !== "object") continue;
      if (calls == null) {
        for (const k of ["calls", "drawCalls", "draw_calls", "drawcall", "renderCalls"]) {
          const v = Number(safe(c, k));
          if (Number.isFinite(v) && v > 0) { calls = v; break; }
        }
      }
      if (tris == null) {
        for (const k of ["triangles", "tris", "trisPerFrame", "frameTris", "triangleCount"]) {
          const v = Number(safe(c, k));
          if (Number.isFinite(v) && v > 0) { tris = v; break; }
        }
      }
      if (calls == null && tris == null) {
        const info = safe(c, "info");
        if (info) {
          const r = safe(info, "render") || {};
          const rc = Number(safe(r, "calls")), rt = Number(safe(r, "triangles"));
          if (Number.isFinite(rc) && rc > 0) calls = rc;
          if (Number.isFinite(rt) && rt > 0) tris = rt;
        }
      }
    }
    return { calls, tris };
  };

  const qaVisualProbe = (mapIdArg = null) => {
    const { bs, renderer, rendererSrc, scene, sceneSrc, camera, cameraSrc } = find3D();
    const out = {
      ok: !!renderer && !!scene,
      mapId: mapIdArg,
      renderer: { found: !!renderer, src: rendererSrc, calls: null, triangles: null, points: null, lines: null, frame: null, geometries: null, textures: null, programs: null, contextLost: null, glError: null, canvas: null, aggCalls: null, aggTris: null },
      scene: { found: !!scene, src: sceneSrc, camera: !!camera, cameraSrc, objects: 0, meshes: 0, groups: 0, instanced: 0, lights: 0, tris: 0, visibleMeshes: 0, materials: 0 },
      glEvents: glEvents.slice(),
      state: null,
      hostTheme: null,
      world: null,
      terrain: { found: false, baseTris: 0, tris: 0, verts: 0, name: "", geoType: "", signature: "", explicit: "" },
      landmark: { core: null, meta: [], nearOk: false, nearPoints: 0, nearTris: 0, named: [] },
      flyers: [],
      player: null,
      rivals: { expected: 5, matched: 0, visibleCandidates: 0, matchedDetail: [] },
      towers: { expected: 0, matched: 0, named: 0, namedInstances: 0, explicit: 0 },
      ice: { expected: 0, matched: 0, named: 0, namedInstances: 0, explicit: 0, cool: 0 },
      obstacles: { pillar: { expected: 0, matched: 0 }, rotor: { expected: 0, matched: 0 }, spire: { expected: 0, matched: 0 }, tower: { expected: 0, matched: 0 } },
      notes: [],
    };
    try { out.state = hostOut(); } catch {}
    const state = out.state;
    let wd = null;
    try {
      let mid = mapIdArg;
      if (mid == null) {
        if (state && Number.isFinite(state.mapId)) mid = Math.round(state.mapId);
        else if (safe(bs, "mapId") != null) mid = MAP_IDS.indexOf(String(safe(bs, "mapId")));
      }
      out.mapId = mid;
      if (mid != null && mid >= 0 && mid <= 6) wd = hostWorldData(mid);
    } catch (e) { out.notes.push("world_data: " + String(e?.message || e)); }
    if (wd) out.landmark.core = { x: wd.landmark.x, y: wd.landmark.y, z: wd.landmark.z, gx: wd.landmark.gx, gy: wd.landmark.gy, gz: wd.landmark.gz, r: wd.landmark.r, kind: wd.landmark.kind };

    if (renderer) {
      try {
        const info = renderer.info || {};
        const r = info.render || {};
        const m = info.memory || {};
        out.renderer.calls = typeof r.calls === "number" ? r.calls : null;
        out.renderer.triangles = typeof r.triangles === "number" ? r.triangles : null;
        out.renderer.points = typeof r.points === "number" ? r.points : null;
        out.renderer.lines = typeof r.lines === "number" ? r.lines : null;
        out.renderer.frame = typeof r.frame === "number" ? r.frame : null;
        out.renderer.geometries = typeof m.geometries === "number" ? m.geometries : null;
        out.renderer.textures = typeof m.textures === "number" ? m.textures : null;
        out.renderer.programs = info.programs ? info.programs.length : null;
        let gl = null;
        try { gl = typeof renderer.getContext === "function" ? renderer.getContext() : null; } catch {}
        if (!gl) { const cv = safe(renderer, "domElement"); try { gl = cv ? cv.getContext("webgl2") || cv.getContext("webgl") : null; } catch {} }
        if (gl) {
          try { out.renderer.contextLost = typeof gl.isContextLost === "function" ? gl.isContextLost() : null; } catch {}
          try {
            if (typeof gl.getError === "function") {
              const first = gl.getError();
              let next = first, guard = 0;
              while (next !== 0 && guard++ < 8) next = gl.getError();
              out.renderer.glError = first;
            }
          } catch {}
        }
        const cv = safe(renderer, "domElement");
        if (cv) out.renderer.canvas = { w: cv.width, h: cv.height, cssW: cv.clientWidth, cssH: cv.clientHeight };
        const agg = qaCollectInfo(bs);
        out.renderer.aggCalls = agg.calls;
        out.renderer.aggTris = agg.tris;
      } catch (e) { out.notes.push("renderer.info: " + String(e?.message || e)); }
    }

    const points = [];
    const flyerNodes = [];
    const landmarkNodes = [];
    const towerNodes = [];
    const iceNodes = [];
    let sceneTris = 0;
    const matSet = new Set();
    const collectMeshPoints = (o, name) => {
      if (!o || !o.isMesh || !qaVisible(o)) return;
      const base = qaMeshBaseTris(o);
      if (o.isInstancedMesh) {
        try {
          const arr = o.instanceMatrix?.array;
          const n = Math.min(Math.max(0, o.count | 0), 600);
          if (arr && arr.length >= n * 16) {
            for (let i = 0; i < n; i++) {
              const k = i * 16;
              const x = arr[k + 12], y = arr[k + 13], z = arr[k + 14];
              if (Number.isFinite(x) && Number.isFinite(z)) points.push({ x, z, kind: "instance", tris: base, name });
            }
          }
        } catch {}
      } else if (base >= 1) {
        const p = qaWorldPos(o);
        if (Number.isFinite(p[0]) && Number.isFinite(p[2])) points.push({ x: p[0], z: p[2], kind: "mesh", tris: base, name });
      }
    };
    if (scene) {
      try {
        scene.updateMatrixWorld?.(true);
        scene.traverse((o) => {
          if (!o) return;
          out.scene.objects++;
          const isMesh = !!o.isMesh;
          if (isMesh) {
            out.scene.meshes++;
            if (qaVisible(o)) {
              out.scene.visibleMeshes++;
              sceneTris += qaMeshTris(o);
              for (const m of qaMatInfo(o)) matSet.add(m.type + ":" + m.color + ":" + m.name);
            }
          }
          if (o.isGroup) out.scene.groups++;
          if (o.isInstancedMesh) out.scene.instanced++;
          if (o.isLight) out.scene.lights++;
          const name = String(safe(o, "name") || "");
          const ud = safe(o, "userData") || {};
          const tagStr = [name, safe(ud, "kind"), safe(ud, "type"), safe(ud, "role"), safe(ud, "tag"), safe(ud, "model"), safe(ud, "name"), safe(ud, "label"), safe(ud, "category")].filter((x) => x != null && typeof x !== "object").join(" ");
          const tag = tagStr.toLowerCase();
          if (!qaVisible(o) || o.isScene) return;
          if (isMesh) collectMeshPoints(o, name || tag.slice(0, 40));
          const hasWings = Array.isArray(safe(ud, "wings")) && ud.wings.length >= 2;
          const flyerByName = /(^|[^a-z])(flyer|player|rival|racer)([^a-z]|$)/i.test(name) || /flyer|rival|racer|player/.test(tag);
          if ((hasWings || flyerByName) && isObject3D(o)) {
            let parentFlyer = false;
            let pp = o.parent, g = 0;
            while (pp && g++ < 12) {
              const pname = String(safe(pp, "name") || "");
              const pud = safe(pp, "userData") || {};
              if (/(flyer|player|rival|racer)/i.test(pname) || Array.isArray(safe(pud, "wings"))) { parentFlyer = true; break; }
              pp = pp.parent;
            }
            if (!parentFlyer) flyerNodes.push(o);
          }
          if (/landmark|tarn|colossal|hanging|monolith|obelisk|cascade|crown|bore|needle gate/i.test(tag)) landmarkNodes.push(o);
          if (/tower|city|building|skyscraper|facade|window|skybridge|street|mast/i.test(tag)) towerNodes.push(o);
          if (/ice|spire|glacier|frost|serac|icicle|crystal|bore/i.test(tag)) iceNodes.push(o);
        });
      } catch (e) { out.notes.push("scene.walk: " + String(e?.message || e)); }
    }
    out.scene.tris = Math.round(sceneTris);
    out.scene.materials = matSet.size;

    // world wrapper metadata (three.js world reused from summit-rush)
    try {
      const w = safe(bs, "world");
      if (w && typeof w === "object" && !Array.isArray(w)) {
        const lm = safe(w, "landmarks");
        const ct = safe(w, "cityTowers");
        const sp = safe(w, "spires");
        const t = safe(w, "terrain");
        out.world = {
          theme: safe(w, "theme") ?? null,
          landmarks: Array.isArray(lm) ? lm.length : null,
          landmarkKinds: Array.isArray(lm) ? lm.slice(0, 3).map((x) => ({ kind: safe(x, "kind") ?? null, name: safe(x, "name") ?? null, x: Number(safe(x, "x")), z: Number(safe(x, "z")) })) : [],
          cityTowers: ct ? Math.max(0, ct.count | 0) : null,
          spires: Array.isArray(sp) ? sp.length : (sp && typeof sp.count === "number" ? sp.count : null),
          terrainObject: isObject3D(t),
        };
        if (Array.isArray(lm)) for (const m of lm) out.landmark.meta.push({ kind: safe(m, "kind") ?? null, name: safe(m, "name") ?? null, x: Number(safe(m, "x")), z: Number(safe(m, "z")) });
      }
    } catch {}
    try {
      const ht = safe(safe(bs, "info"), "theme");
      if (ht != null) out.hostTheme = ht;
    } catch {}

    // ---- terrain: explicit world.terrain or largest non-instanced mesh by base tris
    let bestTerrain = null, bestTerrainTris = 0;
    if (scene) {
      try {
        scene.traverse((o) => {
          if (!o || !o.isMesh || o.isInstancedMesh || !qaVisible(o)) return;
          const bt = qaMeshBaseTris(o);
          if (bt > bestTerrainTris) { bestTerrainTris = bt; bestTerrain = o; }
        });
      } catch {}
      const explicit = safe(safe(bs, "world"), "terrain");
      if (isObject3D(explicit) && isObject3D(explicit) && (safe(explicit, "isMesh") || safe(explicit, "children"))) {
        if (safe(explicit, "isMesh")) { bestTerrain = explicit; bestTerrainTris = qaMeshBaseTris(explicit); out.terrain.explicit = "__bloodSummit.world.terrain"; }
      }
    }
    if (bestTerrain) {
      const st = qaStats(bestTerrain);
      let verts = 0, sig = "";
      try {
        const g = bestTerrain.geometry;
        const pos = typeof g?.getAttribute === "function" ? g.getAttribute("position") : null;
        verts = pos && typeof pos.count === "number" ? pos.count : 0;
        if (!g.boundingBox && typeof g.computeBoundingBox === "function") g.computeBoundingBox();
        const bb = g.boundingBox;
        const p0 = pos && pos.count > 0 ? [pos.getX(0), pos.getY(0), pos.getZ(0)] : [0, 0, 0];
        const pMid = pos && pos.count > 3 ? [pos.getX(Math.floor(pos.count / 2)), pos.getY(Math.floor(pos.count / 2)), pos.getZ(Math.floor(pos.count / 2))] : [0, 0, 0];
        sig = [verts, (bb ? bb.max.x - bb.min.x : 0).toFixed(1), (bb ? bb.max.y - bb.min.y : 0).toFixed(1), (bb ? bb.max.z - bb.min.z : 0).toFixed(1), p0.map((v) => (+v).toFixed(1)).join(","), pMid.map((v) => (+v).toFixed(1)).join(",")].join("|");
      } catch {}
      out.terrain = { found: true, baseTris: qaMeshBaseTris(bestTerrain), tris: st.tris, verts, name: String(safe(bestTerrain, "name") || ""), geoType: qaGeoType(bestTerrain), signature: sig, explicit: out.terrain.explicit };
    }

    // ---- landmark geometry near the Blood landmark gate
    if (out.landmark.core) {
      const lx = out.landmark.core.x, lz = out.landmark.core.z;
      let nearPts = 0, nearTris = 0;
      for (const p of points) {
        if (Math.hypot(p.x - lx, p.z - lz) <= 260) { nearPts++; nearTris += p.tris; }
      }
      out.landmark.nearPoints = nearPts;
      out.landmark.nearTris = Math.round(nearTris);
      out.landmark.nearOk = nearPts >= 2 && nearTris >= 60;
    }
    {
      const seen = new Set();
      for (const o of landmarkNodes) {
        if (seen.has(o)) continue;
        seen.add(o);
        const st = qaStats(o);
        const p = qaWorldPos(o);
        const meta = out.landmark.meta.find((m) => Number.isFinite(m.x) && Math.hypot(m.x - p[0], m.z - p[2]) < 300) || null;
        out.landmark.named.push({ name: String(safe(o, "name") || ""), pos: p.map((v) => +v.toFixed(1)), dToCore: out.landmark.core ? +Math.hypot(p[0] - out.landmark.core.x, p[2] - out.landmark.core.z).toFixed(1) : null, meshes: st.meshes, tris: st.tris, instances: st.instances, metaKind: meta?.kind ?? null });
        if (out.landmark.named.length >= 8) break;
      }
    }

    // ---- flyer candidates
    const flyers = [];
    const pushFlyer = (o, explicit) => {
      if (!isObject3D(o)) return;
      if (flyers.some((f) => f.object === o)) return;
      const st = qaStats(o);
      const p = qaWorldPos(o);
      const ud = safe(o, "userData") || {};
      const playerPos = state ? [state.x, state.y, state.z] : null;
      const dist = playerPos ? Math.hypot(p[0] - playerPos[0], p[1] - playerPos[1], p[2] - playerPos[2]) : null;
      flyers.push({
        object: o,
        name: String(safe(o, "name") || ""),
        tag: [String(safe(ud, "role") || ""), String(safe(ud, "kind") || ""), String(safe(ud, "type") || ""), String(safe(ud, "characterId") || ""), explicit || ""].join(" ").trim(),
        explicit: explicit || "",
        pos: p.map((v) => +v.toFixed(1)),
        visible: qaVisible(o),
        hasWings: Array.isArray(safe(ud, "wings")) && ud.wings.length >= 2,
        dist: dist == null ? null : +dist.toFixed(1),
        meshes: st.meshes,
        tris: st.tris,
        baseTris: st.baseTris,
        materials: st.materials,
        geoTypes: st.geoTypes,
        matTypes: st.matTypes,
        colors: st.colors,
        bbox: st.bbox,
        nodes: st.nodes,
      });
    };
    for (const o of flyerNodes) pushFlyer(o, "");
    if (bs) {
      const addExplicit = (v, label) => {
        if (isObject3D(v)) pushFlyer(v, label);
        else if (Array.isArray(v)) {
          for (const x of v.slice(0, 16)) {
            const g = isObject3D(x) ? x : isObject3D(safe(x, "group")) ? safe(x, "group") : isObject3D(safe(x, "model")) ? safe(x, "model") : isObject3D(safe(x, "mesh")) ? safe(x, "mesh") : null;
            if (g) pushFlyer(g, label + "[]");
          }
        }
      };
      for (const k of ["playerModel", "playerMesh", "flyer", "playerObject", "rivalModels", "rivalsModels", "racers", "rivalObjects"]) addExplicit(safe(bs, k), "__bloodSummit." + k);
      addExplicit(safe(safe(bs, "models"), "player"), "__bloodSummit.models.player");
      addExplicit(safe(safe(bs, "models"), "rivals"), "__bloodSummit.models.rivals");
    }
    // drop descendants of another flyer candidate (keep outermost group)
    const isDesc = (child, parent) => {
      let p = child?.parent, g = 0;
      while (p && g++ < 24) { if (p === parent) return true; p = p.parent; }
      return false;
    };
    const topFlyers = flyers.filter((f) => !flyers.some((g) => g !== f && g.object && isDesc(f.object, g.object)));
    let player = topFlyers.find((f) => f.visible && /player/i.test(f.name + " " + f.tag + " " + f.explicit));
    if (!player) {
      const pool = topFlyers.filter((f) => f.visible && f.meshes >= 3);
      let best = null, bestD = Infinity;
      for (const f of pool.length ? pool : topFlyers) {
        if (!f.visible) continue;
        const d = f.dist == null ? Infinity : f.dist;
        if (d < bestD) { bestD = d; best = f; }
      }
      player = best || null;
    }
    out.player = player ? { ...player, object: undefined } : null;
    out.flyers = topFlyers.slice(0, 14).map((f) => ({ ...f, object: undefined }));

    // ---- rival flyer models: match visible flyer models to 5 Blood rival slots
    let rivalPositions = [];
    try {
      const rows = hostRivals();
      if (Array.isArray(rows)) rivalPositions = rows.map((r) => ({ x: r.x, z: r.z }));
    } catch {}
    if (!rivalPositions.length && wd && Array.isArray(wd.rivals)) rivalPositions = wd.rivals.map((r) => ({ x: r.x, z: r.z }));
    let candidates = topFlyers.filter((f) => f.visible && f !== player && f.meshes >= 3 && !(player && isDesc(f.object, player.object)));
    if (candidates.length < 5 && scene) {
      // generic top-level multi-mesh groups near rival slots (renderer renamed models)
      const extra = [];
      try {
        for (const o of scene.children || []) {
          if (!isObject3D(o) || o === scene || !qaVisible(o)) continue;
          const st = qaStats(o);
          if (st.meshes >= 5 && st.meshes <= 120 && st.tris >= 80) {
            const p = qaWorldPos(o);
            extra.push({ object: o, name: String(safe(o, "name") || ""), tag: "scene-child", explicit: "", pos: p.map((v) => +v.toFixed(1)), visible: true, hasWings: false, dist: null, meshes: st.meshes, tris: st.tris, materials: st.materials, geoTypes: st.geoTypes, matTypes: st.matTypes, colors: st.colors, bbox: st.bbox });
          }
        }
      } catch {}
      const known = new Set(candidates.map((f) => f.object));
      for (const f of extra) if (!known.has(f.object) && !(player && f.object === player.object)) candidates.push(f);
    }
    const matched = [];
    for (const rp of rivalPositions.slice(0, 5)) {
      let best = null, bestD = Infinity;
      for (const f of candidates) {
        if (matched.includes(f)) continue;
        const d = Math.hypot(f.pos[0] - rp.x, f.pos[2] - rp.z);
        if (d < bestD) { bestD = d; best = f; }
      }
      if (best && bestD <= 600) matched.push(best);
    }
    out.rivals = {
      expected: 5,
      matched: matched.length,
      visibleCandidates: candidates.length,
      matchedDetail: matched.map((f) => ({ name: f.name, pos: f.pos, meshes: f.meshes, tris: f.tris, materials: f.materials, bbox: f.bbox })),
    };

    // ---- obstacle placement evidence (Blood world_data coords vs scene geometry)
    if (wd) {
      const groups = { pillar: [], rotor: [], spire: [], tower: [] };
      const names = ["pillar", "rotor", "spire", "tower"];
      for (const ob of wd.obstacles) {
        const k = names[Math.round(ob.kind)];
        if (k && groups[k]) groups[k].push(ob);
      }
      const match = (list, tol) => list.filter((ob) => points.some((p) => Math.abs(p.x - ob.x) <= tol && Math.abs(p.z - ob.z) <= tol)).length;
      const tolOf = (k) => (k === "tower" ? 120 : k === "spire" ? 90 : 70);
      for (const k of names) out.obstacles[k] = { expected: groups[k].length, matched: match(groups[k], tolOf(k)) };
      out.towers.expected = groups.tower.length;
      out.towers.matched = out.obstacles.tower.matched;
      out.ice.expected = groups.spire.length;
      out.ice.matched = out.obstacles.spire.matched;
    }
    const summarizeNodes = (nodes) => {
      const seen = new Set();
      let count = 0, instances = 0, tris = 0;
      for (const o of nodes) {
        if (seen.has(o)) continue;
        seen.add(o);
        const st = qaStats(o);
        count++;
        instances += o.isInstancedMesh ? Math.max(0, o.count | 0) : Math.max(1, st.meshes);
        tris += st.tris;
      }
      return { count, instances, tris };
    };
    const tw = summarizeNodes(towerNodes);
    out.towers.named = tw.count;
    out.towers.namedInstances = tw.instances;
    out.towers.explicit = out.world?.cityTowers || 0;
    out.towers.tris = tw.tris;
    const ic = summarizeNodes(iceNodes);
    out.ice.named = ic.count;
    out.ice.namedInstances = ic.instances;
    out.ice.explicit = out.world?.spires || 0;
    out.ice.tris = ic.tris;
    // cool/blue material colors anywhere in the scene (ice = high blue)
    let cool = 0;
    try {
      if (scene) scene.traverse((o) => {
        if (!o || !o.isMesh || !qaVisible(o)) return;
        for (const m of qaMatInfo(o)) {
          if (typeof m.color !== "number") continue;
          const r = (m.color >> 16) & 255, g = (m.color >> 8) & 255, b = m.color & 255;
          if (b > r + 18 && b > 110 && b >= g - 10) cool++;
        }
      });
    } catch {}
    out.ice.cool = cool;
    return out;
  };

  window.__qa = {
    frames,
    isShown,
    onScreen,
    inViewport,
    rectOf,
    textOf,
    parseOut,
    parseWorld,
    makeRig,
    ensureRig: makeRig,
    hostCore,
    hostOut,
    hostRivals,
    hostWorldHeight,
    hostCenterX,
    hostWorldData,
    getWorldData,
    hostMode: () => {
      const o = hostOut();
      if (o) return o.mode;
      const bs = window.__bloodSummit;
      const m = bs?.mode;
      return typeof m === "number" ? m : 0;
    },
    menuVisible,
    menuElement,
    findStartButton,
    findSettingsButton,
    findPauseButton,
    findResumeButton,
    findAgainButton,
    findMenuButton,
    maps,
    modes,
    mapElement,
    modeElement,
    selectMap,
    selectMode,
    ensureMenu,
    unlockAll,
    placeHost,
    terrainAt,
    centerAt,
    dropHost,
    summaryVisible,
    pauseVisible,
    summaryReport,
    clickAgain,
    clickResume,
    settingsDialog,
    settingsOpen,
    closeSettings,
    challengeButtons,
    buttonState,
    briefText,
    storageSnapshot,
    menuReport,
    hudReport,
    touchButtons,
    touchCenter,
    recordSnapshot,
    visualProbe: qaVisualProbe,
    glEvents: () => glEvents.slice(),
    MAP_IDS,
    MAP_NAMES,
    MODE_IDS,
  };
}

// ------------------------------------------------------------------- helpers
async function hostOut(page) {
  return page.evaluate(() => window.__qa.hostOut());
}
async function waitOut(page, pred, timeout = 6000, label = "") {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < timeout) {
    try {
      last = await hostOut(page);
      if (last && pred(last)) return last;
    } catch {}
    await sleep(80);
  }
  return null;
}
async function waitEval(page, fn, arg, timeout = 6000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try {
      if (await page.evaluate(fn, arg)) return true;
    } catch {}
    await sleep(80);
  }
  return false;
}
async function dismissTutorial(page) {
  return page.evaluate(async () => {
    const qa = window.__qa;
    let dismissed = false;
    try {
      window.__bloodSummit?.hud?.hideTutorial?.();
      window.__bloodSummit?.dismissTutorial?.();
    } catch {}
    for (const sel of ["#btn-onboard-ok", "#onboard-ok", "#btn-tutorial-ok", "#tutorial-ok", '[data-action="dismiss-tutorial"]']) {
      const el = document.querySelector(sel);
      if (el && qa.isShown(el)) {
        el.click();
        dismissed = true;
      }
    }
    for (const b of document.querySelectorAll("button")) {
      if (!qa.isShown(b)) continue;
      const t = qa.textOf(b, 60);
      if (/got it|let'?s fly|start flying|start descent|dismiss/i.test(t) && b.closest('[role="dialog"], .onboard, .onboarding, .tutorial, #onboard')) {
        b.click();
        dismissed = true;
      }
    }
    await qa.frames(2);
    return dismissed;
  });
}
async function startRunViaUi(page, mapId, mode = "descent", timeout = 6000) {
  await page.evaluate(() => window.__qa.ensureMenu());
  const modeSel = await page.evaluate((m) => window.__qa.selectMode(m), mode);
  await sleep(50);
  let mapSel = await page.evaluate((id) => window.__qa.selectMap(id), mapId);
  await sleep(50);
  if (!mapSel.ok || mapSel.locked) {
    await page.evaluate(() => window.__qa.unlockAll());
    await sleep(60);
    mapSel = await page.evaluate((id) => window.__qa.selectMap(id), mapId);
    await sleep(50);
  }
  const start = await page.evaluate(async () => {
    const qa = window.__qa;
    const bs = window.__bloodSummit;
    const btn = qa.findStartButton();
    let via = "none";
    if (btn) {
      try {
        btn.click();
        via = "click";
      } catch {
        via = "click-error";
      }
    } else if (bs && typeof bs.startRun === "function") {
      try {
        bs.startRun();
        via = "debug";
      } catch {}
    }
    await qa.frames(2);
    return { via, text: btn ? qa.textOf(btn, 60) : "" };
  });
  await dismissTutorial(page);
  const wanted = MODE_CORE[mode];
  const out = await waitOut(page, (o) => o.mode === wanted && Math.round(o.mapId) === MAP_INDEX[mapId], timeout);
  return { modeSel, mapSel, start, out, wanted };
}
async function ensureUnlocked(page) {
  const res = await page.evaluate(() => window.__qa.unlockAll());
  let maps = await page.evaluate(() => window.__qa.maps());
  if (maps.some((m) => m.locked) && res.storage) {
    try {
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => !!window.__bloodSummit, null, { timeout: 30000 }).catch(() => {});
      await page.evaluate(qaPrelude);
      await page.evaluate(() => window.__qa.frames(3));
      maps = await page.evaluate(() => window.__qa.maps());
    } catch {}
  }
  // Last resort for hosts that gate maps in memory: patch any exposed profile
  // and retry once more after a refresh hook.
  if (maps.some((m) => m.locked)) {
    await page.evaluate(() => window.__qa.unlockAll());
    await sleep(80);
    maps = await page.evaluate(() => window.__qa.maps());
  }
  return { res, maps };
}

async function visualProbe(page, mapId = null) {
  return page.evaluate(async (mid) => {
    await window.__qa.frames(2);
    return window.__qa.visualProbe(mid);
  }, mapId);
}
async function saveShot(page, name) {
  const dir = path.join(repo, "qa-shots");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `blood-summit-${name}.jpg`);
  await page.screenshot({ path: file, type: "jpeg", quality: 82 });
  return file;
}
// Hide DOM chrome for one frame, screenshot the pure canvas, analyze luminance
// spread / colour buckets in-browser, then restore the UI.
async function canvasPixelStats(page) {
  await page.evaluate(async () => {
    const hidden = [];
    for (const el of document.body.children) {
      if (el.tagName === "CANVAS") continue;
      hidden.push([el, el.style.visibility]);
      el.style.visibility = "hidden";
    }
    window.__qaHiddenEls = hidden;
    await window.__qa.frames(2);
  });
  const buf = await page.screenshot({ type: "png" });
  const stats = await page.evaluate(async (b64) => {
    for (const [el, v] of window.__qaHiddenEls || []) el.style.visibility = v || "";
    window.__qaHiddenEls = [];
    try {
      const img = new Image();
      img.src = "data:image/png;base64," + b64;
      await img.decode();
      const W = 80, H = 45;
      const c = document.createElement("canvas");
      c.width = W; c.height = H;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, W, H);
      const d = ctx.getImageData(0, 0, W, H).data;
      let sum = 0, sum2 = 0, dark = 0, r = 0, g = 0, b = 0;
      const buckets = new Set();
      const n = W * H;
      for (let i = 0; i < d.length; i += 4) {
        const R = d[i], G = d[i + 1], B = d[i + 2];
        const lum = 0.2126 * R + 0.7152 * G + 0.0722 * B;
        sum += lum; sum2 += lum * lum;
        if (lum < 8) dark++;
        r += R; g += G; b += B;
        buckets.add(((R >> 4) << 8) | ((G >> 4) << 4) | (B >> 4));
      }
      const mean = sum / n;
      const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
      return { mean: +mean.toFixed(1), std: +std.toFixed(1), darkFrac: +(dark / n).toFixed(2), unique: buckets.size, rgb: [Math.round(r / n), Math.round(g / n), Math.round(b / n)] };
    } finally {
      await window.__qa.frames(2);
    }
  }, buf.toString("base64"));
  return stats;
}

// ------------------------------------------------------------------ static wasm
const wasmPath = path.join(appRoot, "game.wasm");
const wasmBytes = fs.readFileSync(wasmPath);
let wasmMod = null;
let imports = [];
let exportNames = [];
try {
  wasmMod = await WebAssembly.compile(wasmBytes);
  imports = WebAssembly.Module.imports(wasmMod);
  exportNames = WebAssembly.Module.exports(wasmMod).map((e) => e.name);
} catch (e) {
  check("game.wasm compiles as WebAssembly", false, e.message);
}
if (wasmMod) {
  check("game.wasm compiles and has zero imports", imports.length === 0, `${wasmBytes.length} bytes, imports: ${imports.map((i) => `${i.module}.${i.name}`).join(",") || "none"}`);
  const need = ["memory", "blood_alloc", "reset", "to_menu", "tick", "world_data", "world_height", "center_x"];
  const missing = need.filter((n) => !exportNames.includes(n));
  check("game.wasm exports the Blood v2 core contract", missing.length === 0, missing.length ? `missing ${missing.join(",")}` : `exports ${exportNames.filter((n) => !n.startsWith("__")).join(",")}`);
}
try {
  const r = await fetch(`${baseUrl}game.wasm`);
  const ct = r.headers.get("content-type") || "";
  const body = new Uint8Array(await r.arrayBuffer());
  check("game.wasm is served as application/wasm", r.ok && /application\/wasm/i.test(ct) && body.length === wasmBytes.length, `${r.status} ${ct} ${body.length}B`);
} catch (e) {
  check("game.wasm is served as application/wasm", false, e.message);
}

// ------------------------------------------------------------------ browser
const browser = await chromium.launch({
  executablePath: findChrome(),
  args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"],
});
let page;
let mobileCtx;
const errors = [];
const mobileErrors = [];
try {
  page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push("console: " + m.text());
  });
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  let handleReady = false;
  try {
    await page.waitForFunction(() => !!window.__bloodSummit, null, { timeout: 60000 });
    handleReady = true;
  } catch {}
  await page.evaluate(qaPrelude);
  await page.evaluate(() => window.__qa.frames(3));
  await dismissTutorial(page);

  // ---- 1. boot / menu structure + desktop layout
  await group("boot/menu structure", async () => {
    await waitEval(page, () => window.__qa.maps().length >= 7 || window.__qa.menuVisible(), null, 3000);
    const m = await page.evaluate(() => window.__qa.menuReport());
    check("boot: debug handle, menu visible and canvas present", handleReady && m.handle && m.menuVisible && m.canvas && m.canvas.w > 100, `handle ${handleReady}/${m.handle}, menu ${m.menuVisible}, canvas ${m.canvas?.w}x${m.canvas?.h}, boot "${m.bootText.slice(0, 60)}"`);
    const mapIds = m.maps.map((x) => x.id);
    check("boot/menu: all 7 maps listed", m.maps.length === 7 && MAP_IDS.every((id) => mapIds.includes(id)), `${m.maps.length}/7: ${mapIds.join(",")}`);
    const modeIds = m.modes.map((x) => x.id);
    check("boot/menu: all 4 modes listed", m.modes.length === 4 && ["descent", "survival", "race", "zen"].every((id) => modeIds.includes(id)), `${m.modes.length}/4: ${modeIds.join(",")}`);
    check("boot/menu: settings + daily + weekly + launch controls exist", m.settingsFound && m.dailyFound && m.weeklyFound && m.startFound, `settings ${m.settingsFound}, daily ${m.dailyFound} "${m.dailyText}", weekly ${m.weeklyFound} "${m.weeklyText}", start ${m.startFound} "${m.startRect ? "rect" : ""}"`);
    const modeOnScreen = m.modeEls.filter((x) => x.onScreen).length;
    const modesLaidOut = m.modeEls.every((x) => x.rect && x.rect.w > 0 && x.rect.h > 0 && x.rect.left >= -2 && x.rect.right <= 1282);
    const startOk = m.startOnScreen || (m.menuRect && m.startRect && m.startRect.top >= 0 && m.startRect.bottom <= 720 + 1);
    check(
      "desktop 1280x720: menu fits without horizontal overflow",
      m.viewport.w === 1280 && m.viewport.h === 720 && m.overflowX <= 2 && m.canvas && m.canvas.w >= 1278 && m.canvas.h >= 718 && startOk && modesLaidOut && modeOnScreen >= 1 && m.menuRect && m.menuRect.left >= -2 && m.menuRect.right <= 1282,
      `viewport ${m.viewport.w}x${m.viewport.h}, overflowX ${m.overflowX}, canvas ${m.canvas?.w}x${m.canvas?.h}, menu ${JSON.stringify(m.menuRect)}, start ${JSON.stringify(m.startRect)}, modes onscreen ${modeOnScreen}/4 laidOut ${modesLaidOut}`,
    );
  });

  // ---- 2. daily / weekly challenge controls
  await group("daily/weekly", async () => {
    const d = await page.evaluate(async () => {
      const qa = window.__qa;
      await qa.ensureMenu();
      const snap = () => {
        const ch = qa.challengeButtons();
        return {
          mode: qa.hostMode(),
          brief: qa.briefText(),
          daily: qa.buttonState(ch.daily),
          weekly: qa.buttonState(ch.weekly),
          body: (document.body.innerText || "").replace(/\s+/g, " ").slice(0, 2000),
        };
      };
      let ch = qa.challengeButtons();
      if (!ch.daily || !ch.weekly) return { found: false, daily: !!ch.daily, weekly: !!ch.weekly };
      const before = snap();
      ch.daily.click();
      await qa.frames(4);
      const afterDaily = snap();
      const dailyStarted = afterDaily.mode > 0 && afterDaily.mode <= 4;
      if (dailyStarted) await qa.ensureMenu();
      const afterQuit = snap();
      const ch2 = qa.challengeButtons();
      ch2.weekly?.click();
      await qa.frames(4);
      const afterWeekly = snap();
      const weeklyStarted = afterWeekly.mode > 0 && afterWeekly.mode <= 4;
      if (weeklyStarted) await qa.ensureMenu();
      const changed = (a, b) => a.brief !== b.brief || JSON.stringify(a.daily) !== JSON.stringify(b.daily) || JSON.stringify(a.weekly) !== JSON.stringify(b.weekly) || a.body !== b.body || a.mode !== b.mode;
      return {
        found: true,
        dailyText: before.daily?.text || "",
        weeklyText: before.weekly?.text || "",
        dailyChanged: dailyStarted || changed(before, afterDaily),
        weeklyChanged: weeklyStarted || changed(afterQuit, afterWeekly),
        dailyStarted,
        weeklyStarted,
        briefs: [before.brief.slice(0, 60), afterDaily.brief.slice(0, 60), afterWeekly.brief.slice(0, 60)],
      };
    });
    check(
      "daily and weekly challenges are present and selectable",
      d.found && /daily/i.test(d.dailyText) && /weekly/i.test(d.weeklyText) && d.dailyChanged && d.weeklyChanged,
      d.found ? `daily "${d.dailyText}" changed ${d.dailyChanged}${d.dailyStarted ? " (started)" : ""}, weekly "${d.weeklyText}" changed ${d.weeklyChanged}${d.weeklyStarted ? " (started)" : ""}, briefs ${d.briefs.join(" | ")}` : `daily ${d.daily}, weekly ${d.weekly}`,
    );
    await page.evaluate(() => window.__qa.ensureMenu());
  });

  // ---- 3. settings dialog, live change, persistence, close
  await group("settings", async () => {
    const s = await page.evaluate(async () => {
      const qa = window.__qa;
      await qa.ensureMenu();
      const btn = qa.findSettingsButton();
      if (!btn) return { found: false };
      const before = qa.storageSnapshot();
      if (!qa.settingsOpen()) btn.click();
      await qa.frames(3);
      const dlg = qa.settingsDialog();
      const open = qa.settingsOpen();
      const inputs = dlg ? [...dlg.querySelectorAll("input, select")].filter((el) => qa.isShown(el)) : [];
      const info = inputs.map((el) => ({ tag: el.tagName, type: el.type || "", id: el.id || "", name: el.name || "", set: el.dataset?.set || "" }));
      const range = inputs.find((el) => el.type === "range") || inputs.find((el) => el.type === "checkbox") || inputs[0];
      let changed = null;
      let persistedStorage = false;
      let persistedUI = false;
      let closeOk = false;
      if (range) {
        const ctrlKey = range.id || range.name || range.dataset?.set || "";
        const type = range.type || range.tagName;
        const origVal = range.type === "checkbox" ? range.checked : range.value;
        if (range.type === "checkbox") range.checked = !range.checked;
        else if (range.type === "range" || range.type === "number") {
          const min = range.min !== "" ? +range.min : 0;
          const max = range.max !== "" ? +range.max : Math.max(100, (+range.value || 0) * 2 + 10);
          let next = Math.abs((+range.value || 0) - min) > Math.abs((+range.value || 0) - max) ? min : max;
          if (String(next) === String(range.value)) next = min + (max - min) * 0.37;
          range.value = String(next);
        } else {
          range.value = String(range.value || "") + "x";
        }
        range.dispatchEvent(new Event("input", { bubbles: true }));
        range.dispatchEvent(new Event("change", { bubbles: true }));
        await qa.frames(2);
        const newVal = range.type === "checkbox" ? range.checked : range.value;
        const after = qa.storageSnapshot();
        persistedStorage = Object.keys(after).some((k) => after[k] !== before[k]);
        changed = { ctrlKey, type, origVal, newVal };
        closeOk = await qa.closeSettings();
        const btn2 = qa.findSettingsButton();
        if (btn2 && !qa.settingsOpen()) btn2.click();
        await qa.frames(2);
        const dlg2 = qa.settingsDialog();
        if (dlg2) {
          let el2 = null;
          if (ctrlKey) {
            try {
              el2 = dlg2.querySelector("#" + CSS.escape(ctrlKey));
            } catch {}
            el2 = el2 || dlg2.querySelector(`[data-set="${ctrlKey}"]`) || dlg2.querySelector(`[name="${ctrlKey}"]`);
          }
          if (!el2) el2 = [...dlg2.querySelectorAll("input, select")].find((el) => (el.type || el.tagName) === type);
          const val2 = el2 ? (el2.type === "checkbox" ? el2.checked : el2.value) : null;
          persistedUI = el2 ? String(val2) === String(newVal) : false;
        }
      }
      const closed = await qa.closeSettings();
      return { found: true, open, inputCount: inputs.length, info: info.slice(0, 12), changed, persistedStorage, persistedUI, closeOk: closeOk && closed, stillOpen: qa.settingsOpen() };
    });
    check(
      "settings: dialog opens with live controls, persists across close/reopen",
      s.found && s.open && s.inputCount >= 2 && s.changed && (s.persistedStorage || s.persistedUI) && s.closeOk && !s.stillOpen,
      s.found ? `open ${s.open}, inputs ${s.inputCount} [${s.info.map((i) => i.id || i.set || i.name || i.type).slice(0, 6).join(",")}], changed ${JSON.stringify(s.changed)}, storage ${s.persistedStorage}, ui ${s.persistedUI}, closed ${s.closeOk}` : "settings button missing",
    );
    await page.evaluate(() => window.__qa.ensureMenu());
  });

  // ---- 4. core contract + world_data (independent wasm rig)
  await group("core world_data", async () => {
    const coreExports = await page.evaluate(async () => {
      try {
        const rig = await window.__qa.makeRig();
        const names = ["reset", "to_menu", "tick", "world_data", "world_height", "center_x"];
        const missing = names.filter((n) => typeof rig.exports[n] !== "function");
        return { ok: missing.length === 0, missing, memory: rig.exports.memory instanceof WebAssembly.Memory };
      } catch (e) {
        return { ok: false, error: String((e && e.stack) || e) };
      }
    });
    check("Blood core instantiates standalone with reset/to_menu/tick/world_data/world_height/center_x", coreExports.ok && coreExports.memory, coreExports.error || (coreExports.missing?.length ? `missing ${coreExports.missing.join(",")}` : "all exports present"));
    const world = await page.evaluate(async () => {
      const rows = [];
      try {
        const rig = await window.__qa.makeRig();
        for (let id = 0; id < 7; id++) {
          try {
            const wd = rig.worldData(id);
            const b = wd;
            const fin = (v) => Number.isFinite(v);
            const ringValid = b.rings.filter((r) => fin(r.x) && fin(r.y) && fin(r.z) && fin(r.r) && r.r > 0 && fin(r.kind)).length;
            const ringKinds = [0, 1, 2, 3].map((k) => b.rings.filter((r) => Math.round(r.kind) === k).length);
            const lmi = Math.round(b.header.landmarkRingIndex);
            const lr = b.rings[lmi];
            const lm = b.landmark;
            const landmarkRing = lr
              ? { kind: lr.kind, r: lr.r, aligned: Math.abs(lr.x - lm.gx) < 0.01 && Math.abs(lr.y - lm.gy) < 0.01 && Math.abs(lr.z - lm.gz) < 0.01 }
              : null;
            const obsValid = b.obstacles.filter((o) => fin(o.x) && fin(o.y) && fin(o.z) && fin(o.r) && fin(o.top) && fin(o.spin) && fin(o.kind)).length;
            const obsKinds = [0, 1, 2, 3].map((k) => b.obstacles.filter((o) => Math.round(o.kind) === k).length);
            const hazardValid = b.hazards.filter((h) => fin(h.x) && fin(h.y) && fin(h.z) && fin(h.r) && fin(h.strength) && h.strength > 0).length;
            const secValid = b.secrets.filter((s) => fin(s.x) && fin(s.y) && fin(s.z) && s.found === 0).length;
            const rivalsValid = b.rivals.filter((v) => fin(v.x) && fin(v.z) && v.z < -40 && v.base > 0 && fin(v.cur) && v.cur > 0 && v.rubber === 1 && v.finishedAt === 0).length;
            const cx = rig.centerX(id, -2000);
            const whCenter = rig.worldHeight(id, cx, -2000);
            const whSide = rig.worldHeight(id, cx + 420, -2000);
            rows.push({
              id, len: wd.len, header: b.header, ringValid, ringKinds, firstRingZ: b.rings[0]?.z,
              landmarkRing, landmark: lm, obsValid, obsKinds, hazardValid, hazardFirstZ: b.hazards[0]?.z,
              secValid, rivalsValid, whDelta: whSide - whCenter, centerX: cx,
            });
          } catch (e) {
            rows.push({ id, error: String(e) });
          }
        }
        return { rows };
      } catch (e) {
        return { rows, error: String((e && e.stack) || e) };
      }
    });
    const rows = world.rows || [];
    const headerOk = rows.length === 7 && rows.every((r) => !r.error && r.len >= 700 && r.header.id === r.id && r.header.difficulty >= 1 && r.header.difficulty <= 5 && r.header.theme === EXPECTED_THEMES[r.id] && r.header.hazard === r.id && r.header.landmark === r.id && near(r.header.finishZ, EXPECTED_FINISH_Z[r.id], 1) && r.header.width > 0 && r.header.ringSpacing > 0 && r.header.ringCap === 32 && r.header.obsCap === 40 && r.header.draft === (r.id === 5 ? 1 : 0) && r.header.hazardCount >= 4 && r.header.hazardStrength > 0 && Number.isFinite(r.centerX) && r.whDelta > 40);
    check(
      "world_data: 7 map headers, themes, caps, finishes and terrain profiles",
      headerOk,
      rows.map((r) => r.error ? `${r.id}:ERR` : `${r.id}:len${r.len}/th${r.header.theme}/h${r.header.hazard}/fin${Math.round(r.header.finishZ)}/d${Math.round(r.whDelta)}`).join(" "),
    );
    const entitiesOk = rows.length === 7 && rows.every((r) => {
      if (r.error) return false;
      const lmi = Math.round(r.header.landmarkRingIndex);
      const lm = r.landmark;
      const base = r.ringValid === 32 && r.ringKinds.every((n) => n > 0) && r.ringKinds.reduce((a, b) => a + b, 0) === 32 && r.firstRingZ < 0 && lmi >= 0 && lmi < 32 && r.landmarkRing && r.landmarkRing.kind === 3 && r.landmarkRing.r > 0 && r.landmarkRing.aligned && [lm.x, lm.y, lm.z, lm.gx, lm.gy, lm.gz, lm.r].every(Number.isFinite) && lm.r > 0 && lm.kind === r.header.landmark && r.obsValid === 40 && r.hazardValid >= r.header.hazardCount && r.hazardFirstZ < 0 && r.secValid === 4 && r.rivalsValid === 5;
      if (!base) return false;
      const [normal, rotor, spire, tower] = r.obsKinds;
      if (r.id === 5) return tower > 0 && rotor > 0;
      if (r.id === 6) return spire > 0 && rotor > 0;
      return normal > 0 && rotor > 0;
    });
    const kindSummary = rows.map((r) => r.error ? `${r.id}:ERR` : `${r.id}:r${r.ringValid}/k${r.ringKinds.join("-")}/o${r.obsValid}/k${r.obsKinds.join("-")}/h${r.hazardValid}/${Math.round(r.header.hazardCount)}/s${r.secValid}/rv${r.rivalsValid}/lm${r.landmarkRing?.aligned ? "ok" : "BAD"}`).join(" ");
    check("world_data: rings, obstacles, hazards, secrets and aligned landmark gates on every map", entitiesOk, kindSummary);
  });

  // ---- 4b. bigger, denser moving fan obstacles + live drift collision
  const fanData = await page.evaluate(async () => {
    const rig = await window.__qa.makeRig();
    const rows = [];
    for (let id = 0; id < 7; id++) {
      const wd = rig.worldData(id);
      const rots = wd.obstacles.filter((o) => Number.isFinite(o.r) && Math.round(o.kind) === 1);
      const rs = rots.map((o) => o.r);
      const sp = rots.map((o) => Math.abs(o.spin));
      const kinds = [0, 1, 2, 3].map((k) => wd.obstacles.filter((o) => Math.round(o.kind) === k).length);
      rows.push({
        id, rotors: rots.length, minR: Math.min(...rs), maxR: Math.max(...rs),
        minSpin: Math.min(...sp), maxSpin: Math.max(...sp), kinds,
      });
    }
    // Live drifting fan center: place the player at the drifted hub on map 0, rotor index 1.
    const wd0 = rig.worldData(0);
    const o = wd0.obstacles[1];
    const dt = 0.05, t = 0.4, rt = t + dt;
    const dx = Math.sin(rt * 0.52 + o.phase * 1.9) * 22 * wd0.header.width;
    const dy = Math.cos(rt * 0.43 + o.phase * 1.3) * 13;
    rig.reset(0, 1);
    rig.set(10, t);
    rig.place({ x: o.x + dx, y: o.y + dy, z: o.z + 0.5, speed: 10, yaw: 0, pitch: 0, roll: 0 });
    const out = rig.tick(0, 0, 0, dt);
    return { rows, drift: { mode: out.mode, crashKind: out.crashKind, r: o.r, drift: Math.hypot(dx, dy) } };
  });
  const fansOk = fanData.rows.length === 7 && fanData.rows.every((r) => {
    const base = r.rotors >= 12 && r.minR >= 46 - 0.01 && r.maxR <= 66.01 && r.minSpin >= 1.35 && r.maxSpin <= 2.2;
    if (r.id === 5) return base && r.kinds[3] >= 20;
    if (r.id === 6) return base && r.kinds[2] >= 20;
    return base && r.kinds[0] >= 15;
  }) && fanData.drift.mode === 5 && fanData.drift.crashKind === 2;
  check(
    "world_data: more & bigger moving fans on every map (>=12 rotors, r 46-66 m, faster spin, drifting collision)",
    fansOk,
    `${fanData.rows.map((r) => `${r.id}:${r.rotors}rot/r${r.minR.toFixed(0)}-${r.maxR.toFixed(0)}/sp${r.minSpin.toFixed(2)}-${r.maxSpin.toFixed(2)}/k${r.kinds.join("-")}`).join(" ")}; drift crash mode ${fanData.drift.mode} kind ${fanData.drift.crashKind} drift ${fanData.drift.drift.toFixed(1)}m r${fanData.drift.r.toFixed(0)}`,
  );

  const layoutStats = await page.evaluate(async () => {
    const rig = await window.__qa.makeRig();
    const sigs = [];
    let blocked = 0;
    for (let id = 0; id < 7; id++) {
      const wd = rig.worldData(id);
      sigs.push(wd.obstacles.map((o) => [o.x, o.y, o.z, o.r, o.top, o.kind].map((v) => Math.round(v)).join(",")).join("|"));
      for (const ring of wd.rings) {
        for (const o of wd.obstacles) {
          if (Math.abs(o.z - ring.z) >= 55) continue;
          const dx = o.x - ring.x, dy = o.y - ring.y;
          const clearance = o.r + ring.r + (Math.round(o.kind) === 1 ? 29 : 12);
          if (dx * dx + dy * dy < clearance * clearance) blocked++;
        }
      }
    }
    return { distinct: new Set(sigs).size, blocked };
  });
  check(
    "world_data: distinct obstacle layout signature per map with clear ring lines",
    layoutStats.distinct === 7 && layoutStats.blocked === 0,
    `distinct layouts ${layoutStats.distinct}/7, ring-center obstacle overlaps ${layoutStats.blocked}`,
  );

  // ---- 5. core flight physics
  await group("core flight physics", async () => {
    const p = await page.evaluate(async () => {
      const rig = await window.__qa.makeRig();
      const run = (o = {}) => {
        rig.reset(o.map ?? 0, o.mode ?? 1, o.opts || {});
        if (o.before) o.before(rig);
        let ev = 0;
        let last = null;
        let maxActive = 0;
        let maxRecover = 0;
        let trickType = 0;
        let trickDir = 0;
        for (let i = 0; i < (o.steps ?? 25); i++) {
          last = rig.tick(o.input ?? 0, o.ax ?? 0, o.ay ?? 0, o.dt ?? 0.03);
          ev |= last.events >>> 0;
          maxActive = Math.max(maxActive, last.trickActive);
          maxRecover = Math.max(maxRecover, last.recover);
          if (last.trickActive > 0.5) {
            trickType = last.trickType;
            trickDir = last.trickDir;
          }
        }
        return { ...last, mask: ev, maxActive, maxRecover, trickType, trickDir };
      };
      const r0 = run({ steps: 1, dt: 0 });
      const glide = run({ steps: 25, ay: 0 });
      const dive = run({ steps: 25, ay: -1 });
      const pull = run({ steps: 25, ay: 1 });
      const tuck = run({ steps: 25, ay: 0, input: 1 });
      const flare = run({ steps: 25, ay: 0, input: 2 });
      const bankR = run({ steps: 30, ay: 0, ax: 1 });
      const bankL = run({ steps: 30, ay: 0, ax: -1 });
      // Trick: roll right pulse on first tick, then let it finish.
      const trickRoll = (() => {
        rig.reset(0, 1);
        let ev = 0;
        let first = rig.tick(8, 0, 0, 0.016);
        ev |= first.events >>> 0;
        const started = { active: first.trickActive, type: first.trickType, dir: first.trickDir };
        let maxRecover = 0;
        let finishOut = null;
        let maxFlash = 0;
        for (let i = 0; i < 16; i++) {
          const o = rig.tick(0, 0, 0, 0.05);
          ev |= o.events >>> 0;
          maxRecover = Math.max(maxRecover, o.recover);
          maxFlash = Math.max(maxFlash, o.trickFlash);
          if ((o.events >>> 0) & 32) finishOut = o;
        }
        const end = rig.out();
        return { started, mask: ev, out: end, finish: finishOut, maxRecover, maxFlash };
      })();
      // Low trick: flip near the deck so the low-altitude bonus engages.
      const lowTrick = (() => {
        rig.reset(0, 1);
        const z = -40;
        const x = rig.centerX(0, z);
        rig.place({ x, y: rig.worldHeight(0, x, z) + 24, z, speed: 65, yaw: 0, pitch: 0, roll: 0 });
        let ev = 0;
        let last = rig.tick(16, 0, 0, 0.016);
        ev |= last.events >>> 0;
        const started = { active: last.trickActive, type: last.trickType, dir: last.trickDir };
        for (let i = 0; i < 16; i++) {
          last = rig.tick(0, 0, 0, 0.05);
          ev |= last.events >>> 0;
        }
        return { started, mask: ev, out: rig.out() };
      })();
      return {
        r0: { speed: r0.speed, pitch: r0.pitch, x: r0.x, y: r0.y, z: r0.z, model: rig.state()[8] },
        glide: { speed: glide.speed, pitch: glide.pitch, y: glide.y, z: glide.z },
        dive: { speed: dive.speed, pitch: dive.pitch, y: dive.y, z: dive.z },
        pull: { speed: pull.speed, pitch: pull.pitch, y: pull.y, z: pull.z },
        tuck: { speed: tuck.speed, pitch: tuck.pitch, y: tuck.y, z: tuck.z },
        flare: { speed: flare.speed, pitch: flare.pitch, y: flare.y, z: flare.z },
        bankR: { roll: bankR.roll, yaw: bankR.yaw, x: bankR.x },
        bankL: { roll: bankL.roll, yaw: bankL.yaw, x: bankL.x },
        trickRoll: { started: trickRoll.started, mask: trickRoll.mask, out: { score: trickRoll.out.score, bestTrick: trickRoll.out.bestTrick, trickChain: trickRoll.out.trickChain, trickFlash: trickRoll.out.trickFlash, recover: trickRoll.out.recover, mode: trickRoll.out.mode, alt: trickRoll.out.alt }, maxRecover: trickRoll.maxRecover, maxFlash: trickRoll.maxFlash },
        lowTrick: { started: lowTrick.started, mask: lowTrick.mask, out: { score: lowTrick.out.score, bestTrick: lowTrick.out.bestTrick, lowTricks: lowTrick.out.lowTricks, mode: lowTrick.out.mode, alt: lowTrick.out.alt } },
      };
    });
    check(
      "physics: dive accelerates and pitches down; pull-up climbs and pitches up",
      p.dive.speed > p.r0.speed + 2 && p.dive.pitch < p.r0.pitch - 0.3 && p.dive.z < -5 &&
        p.pull.pitch > p.r0.pitch + 0.3 && p.pull.y > p.r0.y + 0.5,
      `initial v ${p.r0.speed.toFixed(1)} p ${p.r0.pitch.toFixed(2)}; dive v ${p.dive.speed.toFixed(1)} p ${p.dive.pitch.toFixed(2)} z ${p.dive.z.toFixed(1)}; pull v ${p.pull.speed.toFixed(1)} p ${p.pull.pitch.toFixed(2)} dy ${(p.pull.y - p.r0.y).toFixed(1)}`,
    );
    check(
      "physics: tuck accelerates vs glide; flare bleeds speed and climbs",
      p.tuck.speed > p.glide.speed + 1 && p.tuck.pitch < p.glide.pitch && p.tuck.z < -20 &&
        p.flare.speed < p.r0.speed - 0.5 && p.flare.speed < p.glide.speed - 1 && p.flare.pitch > p.r0.pitch + 0.03,
      `glide v ${p.glide.speed.toFixed(1)} p ${p.glide.pitch.toFixed(2)} z ${p.glide.z.toFixed(1)}; tuck v ${p.tuck.speed.toFixed(1)} p ${p.tuck.pitch.toFixed(2)} z ${p.tuck.z.toFixed(1)}; flare v ${p.flare.speed.toFixed(1)} p ${p.flare.pitch.toFixed(2)}`,
    );
    check(
      "physics: bank right/left rolls and yaws in opposite directions",
      p.bankR.roll > 0.35 && p.bankL.roll < -0.35 && p.bankR.yaw > 0.05 && p.bankL.yaw < -0.05 && p.bankR.x > p.bankL.x + 2,
      `R roll ${p.bankR.roll.toFixed(2)} yaw ${p.bankR.yaw.toFixed(2)} x ${p.bankR.x.toFixed(1)}; L roll ${p.bankL.roll.toFixed(2)} yaw ${p.bankL.yaw.toFixed(2)} x ${p.bankL.x.toFixed(1)}`,
    );
    check(
      "tricks: roll/flip inputs animate, pay score and impose recovery",
      p.trickRoll.started.active > 0.5 && p.trickRoll.started.type === 1 && p.trickRoll.started.dir > 0 &&
        (p.trickRoll.mask & 32) !== 0 && p.trickRoll.out.bestTrick > 0 && p.trickRoll.out.score > 50 && p.trickRoll.maxRecover > 0.1 &&
        p.lowTrick.started.active > 0.5 && p.lowTrick.started.type === 2 &&
        (p.lowTrick.mask & 32) !== 0 && (p.lowTrick.mask & 512) !== 0 && p.lowTrick.out.lowTricks > 0 && p.lowTrick.out.mode === 1,
      `roll active ${p.trickRoll.started.active} type ${p.trickRoll.started.type} ev ${p.trickRoll.mask} best ${p.trickRoll.out.bestTrick.toFixed(0)} score ${p.trickRoll.out.score.toFixed(0)} rec ${p.trickRoll.maxRecover.toFixed(2)}; low ev ${p.lowTrick.mask} type ${p.lowTrick.started.type} lowTricks ${p.lowTrick.out.lowTricks} alt ${p.lowTrick.out.alt.toFixed(1)}`,
    );
  });

  // ---- 6. core events: rings, risky/boost/landmark, lines, surge, secrets, prox
  await group("core ring/trick/score/surge events", async () => {
    const r = await page.evaluate(async () => {
      const rig = await window.__qa.makeRig();
      const wd = rig.worldData(0);
      const idx = (kind) => wd.rings.findIndex((x) => Math.round(x.kind) === kind);
      const normalIdx = idx(0);
      const riskyIdx = idx(1);
      const boostIdx = idx(2);
      const lmIdx = Math.round(wd.header.landmarkRingIndex);
      // Pass every ring in order up to ringIdx by teleporting in front of each
      // ring on its crossing tick (no internal ring_next state write needed).
      const pass = (ringIdx, opts = {}) => {
        rig.reset(0, 1, opts);
        let o = null;
        for (let i = 0; i <= ringIdx; i++) {
          const ring = wd.rings[i];
          rig.place({ x: ring.x, y: ring.y, z: ring.z + 1.5, speed: opts.speed ?? 65, yaw: 0, pitch: 0, roll: 0 });
          o = rig.tick(0, 0, 0, 0.05);
        }
        return { ...o, events: o.events >>> 0, ringIdx };
      };
      // Pass the risky gate without completing a 5-ring line (deliberately
      // miss the ring before it) so event_value is the risky gate's own score.
      const passRisky = (ringIdx, opts = {}) => {
        rig.reset(0, 1, opts);
        let o = null;
        let lastMask = 0;
        for (let i = 0; i <= ringIdx; i++) {
          const ring = wd.rings[i];
          const miss = i === ringIdx - 1;
          rig.place({ x: miss ? ring.x + ring.r + 30 : ring.x, y: ring.y, z: ring.z + 1.5, speed: opts.speed ?? 65, yaw: 0, pitch: 0, roll: 0 });
          o = rig.tick(0, 0, 0, 0.05);
          if (i === ringIdx) lastMask = o.events >>> 0;
        }
        return { ...o, targetEvents: lastMask, ringIdx };
      };
      const normal = pass(normalIdx);
      const risky1 = passRisky(riskyIdx, { risky: 1 });
      const risky2 = passRisky(riskyIdx, { risky: 2 });
      const boost = pass(boostIdx);
      const landmark = pass(lmIdx);
      // Five consecutive rings -> line clear.
      rig.reset(0, 1);
      let lineMask = 0;
      let lineLast = null;
      for (let i = 0; i < 5; i++) {
        const ring = wd.rings[i];
        rig.place({ x: ring.x, y: ring.y, z: ring.z + 1.5, speed: 65, yaw: 0, pitch: 0, roll: 0 });
        lineLast = rig.tick(0, 0, 0, 0.05);
        lineMask |= lineLast.events >>> 0;
      }
      // Sequential rings until surge auto-triggers.
      rig.reset(0, 1);
      let surgeMask = 0;
      let surgeLast = null;
      let surgeTick = -1;
      for (let i = 0; i < 26; i++) {
        const ring = wd.rings[i];
        rig.place({ x: ring.x, y: ring.y, z: ring.z + 1.5, speed: 65, yaw: 0, pitch: 0, roll: 0 });
        surgeLast = rig.tick(0, 0, 0, 0.05);
        surgeMask |= surgeLast.events >>> 0;
        if ((surgeLast.events >>> 0) & 128) {
          surgeTick = i;
          break;
        }
      }
      // Secret.
      rig.reset(0, 1);
      const sec = wd.secrets[0];
      rig.place({ x: sec.x, y: sec.y, z: sec.z, speed: 65, yaw: 0, pitch: 0, roll: 0 });
      const secret = rig.tick(0, 0, 0, 0.016);
      const secretFoundFlag = rig.rawOut()[676 + 3];
      // Low line proximity + skim.
      rig.reset(0, 1);
      const z = -300;
      const x = rig.centerX(0, z);
      rig.place({ x, y: rig.worldHeight(0, x, z) + 18, z, speed: 62, yaw: 0, pitch: 0, roll: 0 });
      let proxLast = null;
      for (let i = 0; i < 10; i++) proxLast = rig.tick(0, 0, 0, 0.03);
      return {
        normal: { events: normal.events, rings: normal.rings, score: normal.score, surge: normal.surge, chain: normal.chain, line: normal.ringLine, ringNext: normal.ringNext, eventValue: normal.eventValue, mode: normal.mode, ringIdx: normalIdx },
        risky1: { events: risky1.events, targetEvents: risky1.targetEvents, score: risky1.score, eventValue: risky1.eventValue, riskyCount: risky1.riskyCount, riskyMult: risky1.riskyMult },
        risky2: { events: risky2.events, targetEvents: risky2.targetEvents, score: risky2.score, eventValue: risky2.eventValue, riskyMult: risky2.riskyMult },
        boost: { events: boost.events, speed: boost.speed, boostT: boost.boostT, surge: boost.surge },
        landmark: { events: landmark.events, landmarkCount: landmark.landmarkCount, score: landmark.score, surge: landmark.surge },
        line: { mask: lineMask, rings: lineLast?.rings, chain: lineLast?.chain, ringLine: lineLast?.ringLine, score: lineLast?.score, mode: lineLast?.mode },
        surge: { mask: surgeMask, tick: surgeTick, surgeT: surgeLast?.surgeT, surge: surgeLast?.surge, speed: surgeLast?.speed, mode: surgeLast?.mode },
        secret: { events: secret.events >>> 0, secrets: secret.secrets, score: secret.score, mode: secret.mode, flag: secretFoundFlag },
        prox: { prox: proxLast.prox, lowLineTime: proxLast.lowLineTime, score: proxLast.score, dist: proxLast.dist, mode: proxLast.mode },
      };
    });
    check(
      "rings: normal ring scores, chains and charges surge; 5 rings clear a line",
      (r.normal.events & 1) !== 0 && (r.normal.events & 2) === 0 && r.normal.rings === 1 && r.normal.score > 200 && r.normal.surge > 0.04 && r.normal.chain >= 1 && r.normal.line >= 1 && r.normal.ringNext === 1 && r.normal.eventValue > 0 && r.normal.mode === 1 &&
        (r.line.mask & 16) !== 0 && r.line.rings === 5 && r.line.chain >= 5 && r.line.ringLine === 0 && r.line.score > 1000 && r.line.mode === 1,
      `ring ev ${r.normal.events} rings ${r.normal.rings} score ${r.normal.score.toFixed(0)} surge ${r.normal.surge.toFixed(2)} next ${r.normal.ringNext}; line ev ${r.line.mask} rings ${r.line.rings} chain ${r.line.chain} line ${r.line.ringLine} score ${r.line.score?.toFixed(0)}`,
    );
    check(
      "rings: red risky gates multiply score, boost gates kick speed and landmarks pay big",
      (r.risky1.targetEvents & (1 | 2)) === (1 | 2) && (r.risky1.targetEvents & 16) === 0 &&
        (r.risky2.targetEvents & (1 | 2)) === (1 | 2) && r.risky1.riskyCount >= 1 &&
        r.risky1.riskyMult === 1 && r.risky2.riskyMult === 2 &&
        r.risky2.eventValue > r.risky1.eventValue * 1.6 && r.risky2.score > r.risky1.score + 100 &&
        (r.boost.events & (1 | 4)) === (1 | 4) && r.boost.boostT > 0.05 && r.boost.speed > 66 && r.boost.surge > 0.05 &&
        (r.landmark.events & (1 | 8)) === (1 | 8) && r.landmark.landmarkCount >= 1 && r.landmark.score > 1000 && r.landmark.surge > 0.1,
      `risky ev1 ${r.risky1.targetEvents} ev2 ${r.risky2.targetEvents} value ${r.risky1.eventValue.toFixed(0)}->${r.risky2.eventValue.toFixed(0)} mult ${r.risky1.riskyMult}/${r.risky2.riskyMult} count ${r.risky1.riskyCount} score ${r.risky1.score.toFixed(0)}->${r.risky2.score.toFixed(0)}; boost ev ${r.boost.events} boostT ${r.boost.boostT.toFixed(2)} v ${r.boost.speed.toFixed(1)} surge ${r.boost.surge.toFixed(2)}; landmark ev ${r.landmark.events} count ${r.landmark.landmarkCount} score ${r.landmark.score.toFixed(0)}`,
    );
    check(
      "surge auto-fires at full charge with a surge timer and speed boost",
      (r.surge.mask & 128) !== 0 && r.surge.tick >= 0 && r.surge.surgeT > 1.2 && r.surge.speed > 60 && r.surge.mode === 1,
      `mask ${r.surge.mask} at ring ${r.surge.tick}, surgeT ${r.surge.surgeT?.toFixed(2)}, surge ${r.surge.surge?.toFixed(2)}, v ${r.surge.speed?.toFixed(1)}`,
    );
    check(
      "secrets collect (+250, output flag) and low-line proximity/skim scores",
      (r.secret.events & 32768) !== 0 && r.secret.secrets >= 1 && r.secret.score >= 250 && r.secret.mode === 1 && r.secret.flag === 1 &&
        r.prox.prox > 1.4 && r.prox.lowLineTime > 0 && r.prox.score > r.prox.dist + 0.5 && r.prox.mode === 1,
      `secret ev ${r.secret.events} count ${r.secret.secrets} flag ${r.secret.flag} score ${r.secret.score.toFixed(0)} mode ${r.secret.mode}; prox ${r.prox.prox.toFixed(2)} lowTime ${r.prox.lowLineTime} score ${r.prox.score.toFixed(1)} vs dist ${r.prox.dist.toFixed(1)}`,
    );
  });

  // ---- 7. core crash/finish/survival/race/sectors
  await group("core crash/finish/survival/race/sectors", async () => {
    const c = await page.evaluate(async () => {
      const rig = await window.__qa.makeRig();
      const out = {};
      // Terrain crash.
      rig.reset(0, 1);
      {
        const z = -500;
        const x = rig.centerX(0, z);
        rig.place({ x, y: rig.worldHeight(0, x, z) - 6, z, speed: 60, yaw: 0, pitch: 0, roll: 0 });
        const o = rig.tick(0, 0, 0, 0.016);
        const o2 = rig.tick(0, 0, 0, 0.016);
        out.terrainCrash = { ev: o.events >>> 0, mode: o.mode, crashKind: o.crashKind, speed: o.speed, mode2: o2.mode };
      }
      // Obstacle crashes: pillar (Peak kind 0), tower (Glassfall kind 3), spire (Glacier kind 2).
      const obsCrash = (mapId, kind) => {
        const wd = rig.worldData(mapId);
        const ob = wd.obstacles.find((o) => Math.round(o.kind) === kind);
        if (!ob) return { missing: true };
        rig.reset(mapId, 1);
        rig.place({ x: ob.x, y: ob.y + 10, z: ob.z, speed: 60, yaw: 0, pitch: 0, roll: 0 });
        const o = rig.tick(0, 0, 0, 0.016);
        return { ev: o.events >>> 0, mode: o.mode, crashKind: o.crashKind };
      };
      out.obs = { pillar: obsCrash(0, 0), tower: obsCrash(5, 3), spire: obsCrash(6, 2) };
      // Near miss: pass close beside a pillar without touching it.
      {
        const wd = rig.worldData(0);
        const ob = wd.obstacles[0];
        const z = ob.z + 0.5;
        const x = ob.x + ob.r * 1.7;
        rig.reset(0, 1);
        rig.place({ x, y: ob.y + 30, z, speed: 60, yaw: 0, pitch: 0, roll: 0 });
        const o = rig.tick(0, 0, 0, 0.05);
        out.near = { ev: o.events >>> 0, value: o.eventValue, score: o.score, surge: o.surge, mode: o.mode };
      }
      // Finish.
      rig.reset(0, 1);
      {
        const fz = rig.worldData(0).header.finishZ;
        const z = fz + 2;
        const x = rig.centerX(0, z);
        rig.place({ x, y: rig.worldHeight(0, x, z) + 140, z, speed: 70, yaw: 0, pitch: 0, roll: 0 });
        const o = rig.tick(0, 0, 0, 0.05);
        out.finish = { ev: o.events >>> 0, mode: o.mode, finishTime: o.finishTime, score: o.score, z: o.z };
      }
      // Survival avalanche starts active, closes in, and buries the player.
      rig.reset(0, 2);
      {
        const first = rig.tick(0, 0, 0, 0.016);
        const init = { mode: first.mode, active: first.avalancheActive, gap: first.avalancheGap, speed: first.avalancheSpeed, started: first.avalancheStarted };
        let last = first;
        for (let i = 0; i < 60; i++) last = rig.tick(0, 0, 0, 0.05);
        const later = { mode: last.mode, active: last.avalancheActive, gap: last.avalancheGap, speed: last.avalancheSpeed };
        const gapNow = last.avalancheGap;
        rig.place({ z: last.z + gapNow + 25, y: last.y, x: last.x, speed: 50 });
        const caught = rig.tick(0, 0, 0, 0.016);
        out.survival = {
          init,
          later,
          caught: { ev: caught.events >>> 0, mode: caught.mode, crashKind: caught.crashKind },
        };
      }
      // Survival outrun: reach the wall's end line ahead of it.
      {
        rig.reset(0, 2);
        const z = -6000;
        const x = rig.centerX(0, z);
        rig.place({ x, y: rig.worldHeight(0, x, z) + 300, z, speed: 60, yaw: 0, pitch: 0, roll: 0 });
        rig.set(54, -5585);
        const o = rig.tick(0, 0, 0, 0.05);
        out.outran = { ev: o.events >>> 0, outran: o.outran, active: o.avalancheActive, crashKind: o.crashKind, mode: o.mode, score: o.score };
      }
      // Descent avalanche activation at 68% of the course.
      {
        rig.reset(0, 1);
        const fz = rig.worldData(0).header.finishZ;
        const z = fz + (260 - fz) * 0.68 - 8;
        const x = rig.centerX(0, z);
        rig.place({ x, y: rig.worldHeight(0, x, z) + 140, z, speed: 65, yaw: 0, pitch: 0, roll: 0 });
        const o = rig.tick(0, 0, 0, 0.016);
        out.descentAvalanche = { ev: o.events >>> 0, active: o.avalancheActive, started: o.avalancheStarted, gap: o.avalancheGap, mode: o.mode };
      }
      // Race field + rubber-band ahead/behind + pass event.
      const rivalsFrom = (mapId) => {
        const raw = rig.rawOut();
        const rows = [];
        for (let i = 0; i < 5; i++) {
          const o = 576 + i * 8;
          rows.push({ x: raw[o], y: raw[o + 1], z: raw[o + 2], base: raw[o + 3], cur: raw[o + 4], rubber: raw[o + 5], finishedAt: raw[o + 6], phase: raw[o + 7] });
        }
        return rows;
      };
      rig.reset(4, 3, { seed: 7, target: 0 });
      {
        const first = rig.tick(0, 0, 0, 0.03);
        out.raceInitial = { mode: first.mode, total: first.raceTotal, pos: first.racePos, target: first.raceTarget, rivals: rivalsFrom(4) };
      }
      rig.reset(4, 3, { seed: 7, target: 0 });
      {
        const z = -900;
        const x = rig.centerX(4, z);
        rig.place({ x, y: rig.worldHeight(4, x, z) + 240, z, speed: 60, yaw: 0, pitch: 0, roll: 0 });
        const o = rig.tick(0, 0, 0, 0.03);
        out.raceAhead = { ev: o.events >>> 0, pos: o.racePos, target: o.raceTarget, rivals: rivalsFrom(4) };
      }
      rig.reset(4, 3, { seed: 7, target: 0 });
      {
        const z = 300;
        const x = rig.centerX(4, z);
        rig.place({ x, y: rig.worldHeight(4, x, z) + 240, z, speed: 60, yaw: 0, pitch: 0, roll: 0 });
        const o = rig.tick(0, 0, 0, 0.03);
        out.raceBehind = { ev: o.events >>> 0, pos: o.racePos, target: o.raceTarget, rivals: rivalsFrom(4) };
      }
      // Sector splits on three thresholds. A short 0.2 s target makes each
      // crossing a positive delta (slower than target) so EV_SECTOR fires.
      {
        rig.reset(0, 1, { target: 0.2 });
        rig.tick(0, 0, 0, 0.05);
        const fz = rig.worldData(0).header.finishZ;
        const sectors = [];
        for (let j = 0; j < 3; j++) {
          const frac = (j + 1) * 0.25;
          const threshold = 260 + (fz - 260) * frac;
          const z = threshold + 3;
          const x = rig.centerX(0, z);
          rig.place({ x, y: rig.worldHeight(0, x, z) + 140, z, speed: 70, yaw: 0, pitch: 0, roll: 0 });
          const o = rig.tick(0, 0, 0, 0.05);
          sectors.push({
            ev: o.events >>> 0, next: o.sectorNext, lastTime: o.lastSectorTime, lastSplit: o.lastSectorSplit,
            times: o.sectorTimes, splits: o.sectorSplits, mode: o.mode,
          });
        }
        out.sectors = sectors;
      }
      // Zen ignores terrain and obstacles.
      {
        rig.reset(0, 4);
        const z = -500;
        const x = rig.centerX(0, z);
        rig.place({ x, y: rig.worldHeight(0, x, z) - 6, z, speed: 55, yaw: 0, pitch: 0, roll: 0 });
        const o = rig.tick(0, 0, 0, 0.016);
        const o2 = rig.tick(0, 0, 0, 0.016);
        const wd = rig.worldData(0);
        const tower = rig.worldData(5).obstacles.find((ob) => Math.round(ob.kind) === 3);
        rig.reset(5, 4);
        rig.place({ x: tower.x, y: tower.y + 10, z: tower.z, speed: 60, yaw: 0, pitch: 0, roll: 0 });
        const o3 = rig.tick(0, 0, 0, 0.016);
        out.zen = {
          ground: { ev: o.events >>> 0, mode: o.mode, altAfter: o.alt, speedAfter: o.speed, ev2: o2.events >>> 0, mode2: o2.mode },
          tower: { ev: o3.events >>> 0, mode: o3.mode },
        };
      }
      return out;
    });
    check(
      "crash: terrain/pillar/tower/spire crashes set Blood mode 5 and crash kinds",
      (c.terrainCrash.ev & 64) !== 0 && c.terrainCrash.mode === 5 && c.terrainCrash.mode2 === 5 && c.terrainCrash.crashKind === 0 && c.terrainCrash.speed === 0 &&
        (c.obs.pillar.ev & 64) !== 0 && c.obs.pillar.mode === 5 && c.obs.pillar.crashKind === 1 &&
        (c.obs.tower.ev & 64) !== 0 && c.obs.tower.mode === 5 && c.obs.tower.crashKind === 4 &&
        (c.obs.spire.ev & 64) !== 0 && c.obs.spire.mode === 5 && c.obs.spire.crashKind === 3,
      `terrain ${JSON.stringify(c.terrainCrash)}; obs ${JSON.stringify(c.obs)}`,
    );
    check(
      "finish: crossing finish_z completes with Blood mode 6 and finish_time",
      (c.finish.ev & 256) !== 0 && c.finish.mode === 6 && c.finish.finishTime > 0 && c.finish.score > 0,
      `ev ${c.finish.ev} mode ${c.finish.mode} finishTime ${c.finish.finishTime?.toFixed(2)} score ${c.finish.score?.toFixed(0)}`,
    );
    check(
      "survival: avalanche starts active, escalates, closes in and buries the player (mode 5, crash kind 5)",
      c.survival.init.mode === 2 && c.survival.init.active === 1 && c.survival.init.gap > 20 && c.survival.init.gap < 900 && c.survival.init.speed > 0 &&
        c.survival.later.active === 1 && c.survival.later.gap < c.survival.init.gap && c.survival.later.speed > c.survival.init.speed &&
        (c.survival.caught.ev & 64) !== 0 && c.survival.caught.mode === 5 && c.survival.caught.crashKind === 5,
      `init ${JSON.stringify(c.survival.init)}; later ${JSON.stringify(c.survival.later)}; caught ${JSON.stringify(c.survival.caught)}`,
    );
    check(
      "near miss: skimming beside a pillar pays points and surge without a crash",
      (c.near.ev & 2048) !== 0 && (c.near.ev & 64) === 0 && c.near.mode === 1 && c.near.value > 0 && c.near.score > 0 && c.near.surge > 0.03,
      `ev ${c.near.ev} value ${c.near.value?.toFixed(1)} score ${c.near.score?.toFixed(1)} surge ${c.near.surge?.toFixed(3)} mode ${c.near.mode}`,
    );
    check(
      "survival: outrunning the avalanche sets outran, clears active and pays the bonus",
      (c.outran.ev & 8192) !== 0 && (c.outran.ev & 64) === 0 && c.outran.outran === 1 && c.outran.active === 0 && c.outran.mode === 2 && c.outran.score > 500,
      `ev ${c.outran.ev} outran ${c.outran.outran} active ${c.outran.active} mode ${c.outran.mode} score ${c.outran.score?.toFixed(0)}`,
    );
    check(
      "descent: late-course avalanche activates with the avalanche event",
      (c.descentAvalanche.ev & 4096) !== 0 && c.descentAvalanche.active === 1 && c.descentAvalanche.mode === 1,
      `ev ${c.descentAvalanche.ev} active ${c.descentAvalanche.active} started ${c.descentAvalanche.started} gap ${c.descentAvalanche.gap?.toFixed(0)}`,
    );
    const rivalsValid = (rows) => Array.isArray(rows) && rows.length === 5 && rows.every((x) => finite(x.x) && finite(x.y) && finite(x.z) && x.z < 0 && finite(x.base) && x.base > 0 && finite(x.cur) && x.cur > 0 && finite(x.rubber) && x.rubber > 0);
    check(
      "race: 6-strong field with 5 rivals, live standings/target and pass event",
      c.raceInitial.mode === 3 && c.raceInitial.total === 6 && c.raceInitial.pos >= 1 && c.raceInitial.pos <= 6 && c.raceInitial.target > 0 && rivalsValid(c.raceInitial.rivals) &&
        c.raceAhead.pos === 1 && (c.raceAhead.ev & 65536) !== 0 && rivalsValid(c.raceAhead.rivals) && c.raceAhead.target > 0,
      `initial pos ${c.raceInitial.pos}/${c.raceInitial.total} target ${c.raceInitial.target?.toFixed(1)} rivals ${c.raceInitial.rivals?.length}; ahead pos ${c.raceAhead.pos} ev ${c.raceAhead.ev} target ${c.raceAhead.target?.toFixed(1)}`,
    );
    const rbAhead = c.raceAhead.rivals?.[0];
    const rbBehind = c.raceBehind.rivals?.[0];
    check(
      "race: rivals rubber-band forward when the player leads and ease off when far behind",
      rbAhead && rbBehind && rbAhead.rubber > 1.005 && rbAhead.rubber <= 1.08 && rbAhead.cur > rbAhead.base &&
        rbBehind.rubber < 0.998 && rbBehind.rubber >= 0.94 && rbBehind.cur < rbBehind.base && c.raceBehind.pos === 6,
      `ahead rubber ${rbAhead?.rubber.toFixed(3)} cur ${rbAhead?.cur.toFixed(1)}/${rbAhead?.base.toFixed(1)} pos ${c.raceAhead.pos}; behind rubber ${rbBehind?.rubber.toFixed(3)} cur ${rbBehind?.cur.toFixed(1)}/${rbBehind?.base.toFixed(1)} pos ${c.raceBehind.pos}`,
    );
    const sec = c.sectors || [];
    const secOk = sec.length === 3 && sec.every((s, i) => s.next === i + 1 && s.mode === 1 && s.lastTime > 0 && finite(s.lastSplit) && s.lastSplit > 0.01 && near(s.times[i], s.lastTime, 1e-3) && near(s.splits[i], s.lastSplit, 1e-3) && (s.ev & 16384) !== 0);
    check(
      "sectors: 25/50/75% splits record times, deltas and the sector event",
      secOk,
      sec.map((s) => `#${s.next} t${s.lastTime?.toFixed(2)} d${s.lastSplit?.toFixed(2)} ev${s.ev}`).join(" "),
    );
    check(
      "zen: terrain bump and tower impact never crash (mode stays 4, no crash event)",
      (c.zen.ground.ev & 64) === 0 && c.zen.ground.mode === 4 && c.zen.ground.ev2 === 0 && c.zen.ground.mode2 === 4 && c.zen.ground.speedAfter < 55 &&
        (c.zen.tower.ev & 64) === 0 && c.zen.tower.mode === 4,
      `ground ${JSON.stringify(c.zen.ground)}; tower ${JSON.stringify(c.zen.tower)}`,
    );
  });

  // ---- 8. unlock maps + host runs on Peak, Glassfall, Glacier, Gale
  await group("host multi-map runs + world_data entities", async () => {
    const unlock = await ensureUnlocked(page);
    await page.evaluate(() => window.__qa.ensureMenu());
    const unlockedLocked = unlock.maps.filter((m) => m.locked).map((m) => m.id);
    for (const mapId of ["peak", "glassfall", "glacier", "gale"]) {
      const start = await startRunViaUi(page, mapId, "descent");
      const out = start.out;
      check(
        `host run starts on ${MAP_NAMES[mapId]} with Blood descent mode and map_id ${MAP_INDEX[mapId]}`,
        !!out && out.mode === 1 && Math.round(out.mapId) === MAP_INDEX[mapId] && out.z <= 0,
        out ? `mode ${out.mode} mapId ${Math.round(out.mapId)} z ${out.z.toFixed(1)} via ${start.mapSel.via}${start.mapSel.locked ? "/locked" : ""}, start ${start.start.via} "${start.start.text}"${unlockedLocked.length ? `; locked maps: ${unlockedLocked.join(",")}` : ""}` : `not started (mapSel ${JSON.stringify(start.mapSel)}, modeSel ${JSON.stringify(start.modeSel)}, start ${JSON.stringify(start.start)})`,
      );
      const wd = await page.evaluate(async (idx) => {
        const w = await window.__qa.getWorldData(idx);
        const fin = (v) => Number.isFinite(v);
        const ringValid = w.rings.filter((r) => fin(r.x) && fin(r.y) && fin(r.z) && r.r > 0 && fin(r.kind)).length;
        const obsValid = w.obstacles.filter((o) => fin(o.x) && fin(o.y) && fin(o.z) && o.r > 0 && fin(o.kind)).length;
        const hazardValid = w.hazards.filter((h) => fin(h.x) && fin(h.y) && fin(h.z) && h.strength > 0).length;
        const lmi = Math.round(w.header.landmarkRingIndex);
        const lr = w.rings[lmi];
        const lm = w.landmark;
        const kinds = { rings: [0, 1, 2, 3].map((k) => w.rings.filter((r) => Math.round(r.kind) === k).length), obs: [0, 1, 2, 3].map((k) => w.obstacles.filter((o) => Math.round(o.kind) === k)) };
        return {
          header: w.header, ringValid, obsValid, hazardValid, secValid: w.secrets.filter((s) => fin(s.x) && fin(s.y) && fin(s.z)).length,
          ringKinds: kinds.rings, obsCounts: kinds.obs.map((a) => a.length),
          landmarkAligned: !!lr && Math.round(lr.kind) === 3 && Math.abs(lr.x - lm.gx) < 0.01 && Math.abs(lr.y - lm.gy) < 0.01 && Math.abs(lr.z - lm.gz) < 0.01 && lm.r > 0 && Math.round(lm.kind) === w.header.landmark,
        };
      }, MAP_INDEX[mapId]);
      const idNum = MAP_INDEX[mapId];
      const obsOk = mapId === "glassfall" ? wd.obsCounts[3] > 0 : mapId === "glacier" ? wd.obsCounts[2] > 0 : wd.obsCounts[0] > 0;
      check(
        `${MAP_NAMES[mapId]} world_data: 32 rings, 40 obstacles, ${wd.header.hazardCount} hazards, landmark aligned`,
        wd.header.id === idNum && wd.header.theme === EXPECTED_THEMES[idNum] && wd.ringValid === 32 && wd.ringKinds.reduce((a, b) => a + b, 0) === 32 && wd.obsValid === 40 && obsOk && wd.hazardValid >= wd.header.hazardCount && wd.secValid === 4 && wd.landmarkAligned,
        `id ${wd.header.id} theme ${wd.header.theme} rings ${wd.ringValid} kinds ${wd.ringKinds.join("/")} obs ${wd.obsValid} kinds ${wd.obsCounts.join("/")} hazards ${wd.hazardValid}/${wd.header.hazardCount} secrets ${wd.secValid} landmark ${wd.landmarkAligned}`,
      );
      await page.evaluate(() => window.__qa.ensureMenu());
      await sleep(40);
    }
  });

  // ---- 9. host keyboard flight + ring/trick HUD + telemetry + desktop HUD layout
  await group("host flight keys + ring/trick HUD + telemetry", async () => {
    const start = await startRunViaUi(page, "peak", "descent");
    check("host flight run starts for keyboard/HUD checks", !!start.out && start.out.mode === 1 && Math.round(start.out.mapId) === 0, start.out ? `mode ${start.out.mode} map ${start.out.mapId}` : "not started");
    // Let telemetry settle (~1s) while safely at altitude.
    await sleep(950);
    const tel = await page.evaluate(() => ({ hud: window.__qa.hudReport(), info: (() => { try { return window.__bloodSummit.renderInfo?.() || null; } catch { return null; } })() }));
    const simMatch = /SIM\s+([\d.]+)\s*(µs|us|ms)/i.exec(tel.hud.telSim.text) || /([\d.]+)\s*(µs|us|ms)/i.exec(tel.hud.text);
    const fpsMatch = /(\d+(?:\.\d+)?)\s*FPS/i.exec(tel.hud.telFps.text) || /(\d+(?:\.\d+)?)\s*FPS/i.exec(tel.hud.text);
    const simUs = simMatch ? +simMatch[1] * (/ms/i.test(simMatch[2]) ? 1000 : 1) : NaN;
    const fps = fpsMatch ? +fpsMatch[1] : NaN;
    check(
      "telemetry: HUD shows live SIM µs and FPS",
      simMatch && Number.isFinite(simUs) && simUs > 0 && simUs < 200000 && fpsMatch && Number.isFinite(fps) && fps > 0 && fps <= 260 && tel.hud.telSim.onScreen && tel.hud.telFps.onScreen,
      `sim "${tel.hud.telSim.text}" (${simUs} µs), fps "${tel.hud.telFps.text}" (${fps}), sim ms ${tel.info?.simMs}, onScreen ${tel.hud.telSim.onScreen}/${tel.hud.telFps.onScreen}`,
    );
    const statLabels = /score/i.test(tel.hud.text) && /dist|distance/i.test(tel.hud.text) && /rings/i.test(tel.hud.text) && /speed|alt|time/i.test(tel.hud.text);
    const presentRects = ["score", "dist", "rings", "time", "speed", "alt"].filter((k) => tel.hud.rects[k]);
    const rectsOnScreen = Object.entries(tel.hud.onScreen).filter(([k, v]) => k !== "pause" && v).length;
    check(
      "desktop 1280x720: HUD visible, key stats on-screen and no horizontal overflow",
      tel.hud.visible && statLabels && tel.hud.overflowX <= 2 && tel.hud.viewport.w === 1280 && tel.hud.viewport.h === 720 && presentRects.length >= 4 && rectsOnScreen >= 4 && tel.hud.canvas && tel.hud.canvas.w >= 1278 && tel.hud.canvas.h >= 718,
      `visible ${tel.hud.visible}, labels ${statLabels}, overflowX ${tel.hud.overflowX}, rects ${presentRects.join(",")}, onScreen ${rectsOnScreen}, text "${tel.hud.text.slice(0, 120)}"`,
    );
    // Onboarding hint is visible on launch and dismisses on the first input.
    const hintBefore = await page.evaluate(() => {
      const el = document.querySelector("#hint");
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { present: true, hidden: el.classList.contains("hidden"), top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) };
    });
    // Real keyboard: dive accelerates, pull-up pitches up.
    await page.evaluate(() => document.activeElement?.blur?.());
    const k0 = await hostOut(page);
    await page.keyboard.down("ArrowDown");
    await sleep(550);
    await page.keyboard.up("ArrowDown");
    await sleep(80);
    const k1 = await hostOut(page);
    await page.keyboard.down("ArrowUp");
    await sleep(550);
    await page.keyboard.up("ArrowUp");
    await sleep(80);
    const k2 = await hostOut(page);
    check(
      "host input: ArrowDown dives/accelerates and ArrowUp pulls pitch up",
      k0 && k1 && k2 && k1.speed > k0.speed + 0.5 && k1.pitch < k0.pitch - 0.1 && k2.pitch > k1.pitch + 0.1,
      k0 && k1 && k2 ? `v ${k0.speed.toFixed(1)}->${k1.speed.toFixed(1)}->${k2.speed.toFixed(1)}, pitch ${k0.pitch.toFixed(2)}->${k1.pitch.toFixed(2)}->${k2.pitch.toFixed(2)}` : "missing out",
    );
    const hintAfter = await page.evaluate(() => {
      const el = document.querySelector("#hint");
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { hidden: el.classList.contains("hidden"), opacity: +cs.opacity, display: cs.display };
    });
    check(
      "HUD: hint pill sits high on screen and dismisses after the first flight input",
      !!hintBefore && hintBefore.present && !hintBefore.hidden && hintBefore.h > 0 && hintBefore.top < 720 * 0.22 && !!hintAfter && (hintAfter.hidden || hintAfter.opacity < 0.05),
      hintBefore ? `before top ${hintBefore.top} h ${hintBefore.h} hidden ${hintBefore.hidden}; after ${JSON.stringify(hintAfter)}` : "no hint element",
    );
    // Ring pass through the live host loop updates core + HUD.
    const ringPlace = await page.evaluate(async () => {
      const qa = window.__qa;
      const w = await qa.getWorldData(0);
      const ring = w.rings[0];
      const placed = qa.placeHost(ring.x, ring.y, ring.z + 0.9, { speed: 66, yaw: 0, pitch: 0, roll: 0 });
      return { placed, ring: { x: ring.x, y: ring.y, z: ring.z, r: ring.r, kind: ring.kind } };
    });
    const ringOut = await waitOut(page, (o) => o.rings >= 1, 3000);
    const ringHud = await page.evaluate(() => ({
      hud: window.__qa.hudReport(),
      ringValue: window.__qa.textOf(document.querySelector("#h-rings, #stat-rings, [data-hud='rings']"), 30),
      flash: window.__qa.textOf(document.querySelector("#flash, #ring-flash, .ring-flash"), 80),
    }));
    check(
      "host ring pass: core rings/score/surge update and HUD reflects the ring",
      !!ringOut && ringOut.rings >= 1 && ringOut.score > 100 && (ringOut.surge > 0.02 || ringOut.chain >= 1) && ringOut.mode === 1 && (ringHud.ringValue === "1" || /rings?\s*1\b/i.test(ringHud.hud.text)),
      ringOut ? `rings ${ringOut.rings} score ${ringOut.score.toFixed(0)} surge ${ringOut.surge.toFixed(2)} placed ${ringPlace.placed.via} hudRings "${ringHud.ringValue}" flash "${ringHud.flash}"` : `ring not passed (place ${JSON.stringify(ringPlace.placed)}, ring ${JSON.stringify(ringPlace.ring)})`,
    );
    // Trick via real keyboard Q.
    const tBefore = await page.evaluate(async () => {
      const qa = window.__qa;
      const o = qa.hostOut();
      if (!o) return null;
      const mapId = Math.round(o.mapId);
      const z = -650;
      const x = (await qa.centerAt(mapId, z));
      const y = (await qa.terrainAt(mapId, x, z)) + 260;
      qa.placeHost(x, y, z, { speed: 65, yaw: 0, pitch: 0, roll: 0, prevZ: z });
      await qa.frames(2);
      document.activeElement?.blur?.();
      return qa.hostOut();
    });
    await page.keyboard.press("KeyQ");
    const trickOut = await waitOut(page, (o) => (o.bestTrick > 0 || o.trickFlash > 0) && o.score > (tBefore?.score ?? 0) + 40, 2500);
    check(
      "host trick: Q roll triggers trick event, scores and pays recovery",
      !!tBefore && !!trickOut && (trickOut.bestTrick > 0 || trickOut.trickFlash > 0) && trickOut.score > tBefore.score + 40 && (trickOut.trickType === 1 || trickOut.trickFlash > 0),
      trickOut && tBefore ? `best ${trickOut.bestTrick.toFixed(0)}, type ${trickOut.trickType}, flash ${trickOut.trickFlash.toFixed(2)}, score ${tBefore.score.toFixed(0)}->${trickOut.score.toFixed(0)}, recover ${trickOut.recover.toFixed(2)}` : "trick did not register",
    );
    // Double-tap steering tricks (original Summit Rush feel) + fresh run.
    await page.evaluate(() => window.__bloodSummit.startRun({ mapId: 0, mode: 1 }));
    await waitOut(page, (o) => o.mode === 1 && o.time > 0.05, 2000);
    await page.keyboard.press("ArrowRight");
    await sleep(75);
    await page.keyboard.press("ArrowRight");
    const dtRoll = await page.waitForFunction(() => {
      const s = window.__bloodSummit?.state;
      return !!(s && s.trickActive && s.trickType === 1 && s.trickDir > 0);
    }, null, { timeout: 1800 }).then(() => true).catch(() => false);
    await sleep(700);
    await page.keyboard.press("ArrowUp");
    await sleep(75);
    await page.keyboard.press("ArrowUp");
    const dtFlip = await page.waitForFunction(() => {
      const s = window.__bloodSummit?.state;
      return !!(s && s.trickActive && s.trickType === 2 && s.trickDir > 0);
    }, null, { timeout: 1800 }).then(() => true).catch(() => false);
    check(
      "host input: double-tap steering triggers barrel roll (→) and backflip (↑)",
      dtRoll && dtFlip,
      `double-tap right roll ${dtRoll}, double-tap up backflip ${dtFlip}`,
    );
    await page.evaluate(() => window.__qa.ensureMenu());
    await sleep(40);
  });

  // ---- 10. pause / resume
  await group("pause/resume", async () => {
    const start = await startRunViaUi(page, "peak", "descent");
    const running = await waitOut(page, (o) => o.mode === 1 && o.time > 0.08, 2500);
    const pausedClick = await page.evaluate(async () => {
      const qa = window.__qa;
      const btn = qa.findPauseButton();
      if (!btn) return { found: false };
      btn.click();
      await qa.frames(3);
      return { found: true, visible: qa.pauseVisible(), pausedFlag: !!window.__bloodSummit?.paused };
    });
    const pausedShown = await waitEval(page, () => window.__qa.pauseVisible(), null, 1500);
    const a = await hostOut(page);
    await sleep(320);
    const b = await hostOut(page);
    const resumeAction = await page.evaluate(async () => {
      const qa = window.__qa;
      const via = qa.clickResume();
      await qa.frames(3);
      return { via, visible: qa.pauseVisible() };
    });
    const resumed = await waitEval(page, () => !window.__qa.pauseVisible(), null, 1500);
    await sleep(320);
    const c = await hostOut(page);
    check(
      "pause/resume: pause freezes the Blood tick, resume continues the run",
      !!start.out && !!running && pausedClick.found && pausedShown && a && b && Math.abs(b.time - a.time) < 0.06 && Math.abs(b.z - a.z) < 0.3 && resumed && c && c.time > b.time + 0.08 && c.mode === 1,
      `pause found ${pausedClick.found}, shown ${pausedShown}, via ${resumeAction.via}, t ${a?.time.toFixed(2)}->${b?.time.toFixed(2)}->${c?.time.toFixed(2)}, dz ${Math.abs((b?.z ?? 0) - (a?.z ?? 0)).toFixed(2)}, mode ${c?.mode}`,
    );
    await page.evaluate(() => window.__qa.ensureMenu());
    await sleep(40);
  });

  // ---- 11. crash -> summary -> restart
  await group("crash summary/restart", async () => {
    const start = await startRunViaUi(page, "peak", "descent");
    await waitOut(page, (o) => o.mode === 1 && o.time > 0.08, 2000);
    const drop = await page.evaluate(() => window.__qa.dropHost());
    const crashed = await waitOut(page, (o) => o.mode === 5 || o.crashKind > 0, 2500);
    const sumOpen = await waitEval(page, () => window.__qa.summaryVisible(), null, 5000);
    const summary = await page.evaluate(() => window.__qa.summaryReport());
    const scoreNum = +(summary.scoreText || "").replace(/[^\d.]/g, "");
    check(
      "crash: host enters Blood crash mode and shows the run summary",
      !!start.out && drop.ok && !!crashed && crashed.mode === 5 && (crashed.crashKind >= 0) && sumOpen && summary.visible && summary.againFound && /impact|crash|mountain|pillar|rotor|ridge|kissed|splat|dnf|wipe|deck|rock|wall|tower|ice|ground|failed|run over/i.test(summary.eyebrow + " " + summary.title + " " + summary.text) && (summary.scoreText.includes(String(Math.round(crashed.score))) || Number.isFinite(scoreNum)),
      `drop ${drop.ok}/${drop.placed?.via || drop.error}, crashed mode ${crashed?.mode} kind ${crashed?.crashKind}, summary ${sumOpen}, title "${summary.title}" eyebrow "${summary.eyebrow}" scoreText "${summary.scoreText}" again ${summary.againFound} "${summary.againText}"`,
    );
    const oldTime = crashed?.time ?? 999;
    const clicked = await page.evaluate(() => window.__qa.clickAgain());
    const restarted = await waitOut(page, (o) => o.mode === 1 && o.time < Math.max(0.5, oldTime), 3000);
    const sumClosed = await waitEval(page, () => !window.__qa.summaryVisible(), null, 1500);
    check(
      "summary: FLY AGAIN restarts a fresh Blood run (mode 1, timer/score reset)",
      clicked && !!restarted && sumClosed && restarted.time < oldTime && restarted.score < (crashed?.score ?? 0) + 50,
      `clicked ${clicked}, restarted ${!!restarted}, time ${restarted?.time.toFixed(2)} vs old ${oldTime.toFixed(2)}, score ${restarted?.score.toFixed(0)} vs ${crashed?.score?.toFixed(0)}, summary closed ${sumClosed}`,
    );
    await page.evaluate(() => window.__qa.ensureMenu());
    await sleep(40);
  });

  // ---- 12. zen: no crash, no records
  await group("zen no crash/records", async () => {
    await page.evaluate(() => window.__qa.ensureMenu());
    const before = await page.evaluate(() => window.__qa.recordSnapshot());
    const start = await startRunViaUi(page, "peak", "zen");
    const zenLive = await waitOut(page, (o) => o.mode === 4, 2000);
    const drop = await page.evaluate(() => window.__qa.dropHost());
    await sleep(350);
    const afterDrop = await hostOut(page);
    const summaryShown = await page.evaluate(() => window.__qa.summaryVisible());
    await page.evaluate(() => window.__qa.ensureMenu());
    await sleep(160);
    const after = await page.evaluate(() => window.__qa.recordSnapshot());
    const same = JSON.stringify(before) === JSON.stringify(after);
    const diffKeys = JSON.stringify(before) === JSON.stringify(after) ? [] : [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
    check(
      "zen: Blood mode 4, terrain impact never crashes or shows a summary, no records written",
      !!start.out && zenLive?.mode === 4 && zenLive.avalancheActive === 0 && drop.ok && afterDrop?.mode === 4 && !summaryShown && same,
      `mode ${zenLive?.mode}, avalanche ${zenLive?.avalancheActive}, drop ${drop.ok}/${drop.placed?.via || drop.error}, afterDrop mode ${afterDrop?.mode} alt ${afterDrop?.alt?.toFixed(1)}, summary ${summaryShown}, records same ${same}${diffKeys.length ? ` (changed: ${diffKeys.join(",").slice(0, 120)})` : ""}`,
    );
  });

  // ---- 13. survival: active avalanche in host
  await group("host survival avalanche", async () => {
    const start = await startRunViaUi(page, "peak", "survival");
    const out = await waitOut(page, (o) => o.mode === 2 && o.avalancheActive === 1, 2500);
    check(
      "survival: host run keeps Blood mode 2 with an active avalanche",
      !!start.out && !!out && out.mode === 2 && out.avalancheActive === 1 && out.avalancheGap > 0 && out.avalancheSpeed > 0,
      out ? `mode ${out.mode}, avalanche ${out.avalancheActive}, gap ${out.avalancheGap.toFixed(0)}m, speed ${out.avalancheSpeed.toFixed(1)}, time ${out.time.toFixed(2)}` : `not active (mode ${start.out?.mode}, avalanche ${start.out?.avalancheActive})`,
    );
    await page.evaluate(() => window.__qa.ensureMenu());
    await sleep(40);
  });

  // ---- 14. race: rivals, rubber-band, sector splits in host
  await group("host race field/rubber-band/sectors", async () => {
    const start = await startRunViaUi(page, "gale", "race");
    await sleep(120);
    const init = await page.evaluate(() => ({ out: window.__qa.hostOut(), rivals: window.__qa.hostRivals() }));
    const rivalsOk = Array.isArray(init.rivals) && init.rivals.length === 5 && init.rivals.every((r) => finite(r.x) && finite(r.z) && r.z < 0 && r.base > 0 && r.cur > 0 && r.rubber > 0);
    check(
      "race host: Blood race mode 3 on Gale fields 6 with 5 live rivals",
      !!start.out && init.out?.mode === 3 && Math.round(init.out.mapId) === 4 && init.out.raceTotal === 6 && init.out.racePos >= 1 && init.out.racePos <= 6 && init.out.raceTarget > 0 && rivalsOk,
      init.out ? `mode ${init.out.mode} map ${init.out.mapId} pos ${init.out.racePos}/${init.out.raceTotal} target ${init.out.raceTarget.toFixed(1)} rivals ${init.rivals?.length}` : "no race run",
    );
    const ahead = await page.evaluate(async () => {
      const qa = window.__qa;
      const z = -1000;
      const x = await qa.centerAt(4, z);
      const y = (await qa.terrainAt(4, x, z)) + 240;
      qa.placeHost(x, y, z, { speed: 60, yaw: 0, pitch: 0, roll: 0 });
      await qa.frames(4);
      await new Promise((r) => setTimeout(r, 160));
      return { out: qa.hostOut(), rivals: qa.hostRivals() };
    });
    const behind = await page.evaluate(async () => {
      const qa = window.__qa;
      const z = 300;
      const x = await qa.centerAt(4, z);
      const y = (await qa.terrainAt(4, x, z)) + 240;
      qa.placeHost(x, y, z, { speed: 60, yaw: 0, pitch: 0, roll: 0 });
      await qa.frames(4);
      await new Promise((r) => setTimeout(r, 160));
      return { out: qa.hostOut(), rivals: qa.hostRivals() };
    });
    const ra = ahead.rivals?.[0];
    const rb = behind.rivals?.[0];
    check(
      "race host: rivals speed up when player leads and ease off when player trails",
      ahead.out?.racePos === 1 && ra && ra.rubber > 1.004 && ra.cur > ra.base && behind.out?.racePos === 6 && rb && rb.rubber < 0.999 && rb.cur < rb.base,
      ra && rb && ahead.out && behind.out ? `ahead pos ${ahead.out.racePos} rubber ${ra.rubber.toFixed(3)} cur ${ra.cur.toFixed(1)}/${ra.base.toFixed(1)}; behind pos ${behind.out.racePos} rubber ${rb.rubber.toFixed(3)} cur ${rb.cur.toFixed(1)}/${rb.base.toFixed(1)}` : "rivals missing",
    );
    const sector = await page.evaluate(async () => {
      const qa = window.__qa;
      const w = await qa.getWorldData(4);
      const fz = w.header.finishZ;
      const z = 260 + (fz - 260) * 0.25 + 3;
      const x = await qa.centerAt(4, z);
      const y = (await qa.terrainAt(4, x, z)) + 140;
      qa.placeHost(x, y, z, { speed: 70, yaw: 0, pitch: 0, roll: 0 });
      await qa.frames(4);
      await new Promise((r) => setTimeout(r, 120));
      const o = qa.hostOut();
      return { out: o, flash: qa.textOf(document.querySelector("#flash, #ring-flash, .ring-flash"), 100) };
    });
    const so = sector.out;
    check(
      "sector splits: crossing 25% in a host run records time/split",
      so && so.sectorNext >= 1 && so.sectorTimes[0] > 0 && finite(so.sectorSplits[0]) && so.lastSectorTime > 0 && finite(so.lastSectorSplit),
      so ? `next ${so.sectorNext} time ${so.lastSectorTime.toFixed(2)} split ${so.lastSectorSplit.toFixed(2)} target ${so.raceTarget.toFixed(1)} flash "${sector.flash}"` : "no host output",
    );
    await page.evaluate(() => window.__qa.ensureMenu());
    await sleep(40);
  });

  // ---- 14b. visual parity: Three.js render stack fed by Blood world_data
  const LANDMARK_KINDS = ["iceLake", "colossalArch", "hangingGlacier", "monolith", "iceCascade", "glassCrown", "iceBore"];
  const LANDMARK_WORD = [/tarn|ice.?lake/i, /arch|needle/i, /hanging|giant/i, /monolith|obelisk/i, /cascade|weeping/i, /crown/i, /bore/i];
  const probeStable = async (pg, idx) => {
    let p = null;
    for (let k = 0; k < 5; k++) {
      if (k) await sleep(320);
      p = await visualProbe(pg, idx);
      if ((p.renderer?.found && p.terrain?.found) || !p.renderer?.found) break;
    }
    return p;
  };
  await group("visual parity (Blood simulation + Three.js render stack)", async () => {
    await page.evaluate(() => window.__qa.ensureMenu());
    await sleep(120);
    if (shots) await saveShot(page, "menu");
    await ensureUnlocked(page);
    await page.evaluate(() => window.__qa.ensureMenu());
    const mapResults = [];
    for (let i = 0; i < MAP_IDS.length; i++) {
      const id = MAP_IDS[i];
      const errBefore = errors.length;
      const start = await startRunViaUi(page, id, "descent");
      await waitOut(page, (o) => o.mode === 1 && Math.round(o.mapId) === i, 3500);
      await sleep(i === 0 ? 700 : 520);
      const probe = await probeStable(page, i);
      const stats = await canvasPixelStats(page);
      if (shots) await saveShot(page, id);
      const errDelta = errors.length - errBefore;
      mapResults.push({ id, idx: i, started: !!start.out, probe, stats, errDelta, glEvents: probe.glEvents || [] });
      await page.evaluate(() => window.__qa.ensureMenu());
      await sleep(60);
    }
    const peak = mapResults[0];
    const rInfo = peak.probe.renderer || {};
    const sInfo = peak.probe.scene || {};
    const aggCalls = rInfo.aggCalls;
    const aggTris = rInfo.aggTris;
    const callsNum = Number.isFinite(aggCalls) ? aggCalls : rInfo.calls;
    const trisNum = Number.isFinite(aggTris) ? aggTris : rInfo.triangles;
    const callsSane = Number.isFinite(callsNum) && callsNum >= 1 && callsNum <= 900;
    const trisSane = Number.isFinite(trisNum) && trisNum >= 2 && trisNum <= 9000000;
    const rFound = !!rInfo.found && !!sInfo.found;
    check(
      "visual: Three.js renderer + scene exposed with sane draw calls/triangles",
      rFound && callsSane && trisSane && rInfo.contextLost !== true && rInfo.glError === 0 && (rInfo.geometries ?? 0) >= 5 && sInfo.meshes >= 10 && (sInfo.tris ?? 0) >= 2000 && (aggCalls == null || (aggCalls >= 3 && aggCalls <= 900)),
      rFound
        ? `renderer ${rInfo.src} info calls ${rInfo.calls} tris ${rInfo.triangles} (agg calls ${aggCalls ?? "n/a"} tris ${aggTris ?? "n/a"}) geos ${rInfo.geometries} tex ${rInfo.textures} glErr ${rInfo.glError} lost ${rInfo.contextLost}; scene ${sInfo.src} objs ${sInfo.objects} meshes ${sInfo.meshes} instanced ${sInfo.instanced} tris ${sInfo.tris} mats ${sInfo.materials}`
        : `Three.js renderer/scene not exposed on window.__bloodSummit (renderer ${!!rInfo.found}, scene ${!!sInfo.found}) — render layer pending`,
    );
    const pl = peak.probe.player;
    const plOk = !!pl && pl.visible && pl.meshes >= 6 && pl.tris >= 100 && pl.materials >= 3 && Array.isArray(pl.geoTypes) && pl.geoTypes.length >= 2 && pl.bbox && pl.bbox.w >= 0.6 && pl.bbox.h >= 0.15 && pl.bbox.d >= 0.5;
    check(
      "visual: 3D player flyer model is a multi-mesh sculpted flyer (not a chevron quad)",
      plOk,
      pl
        ? `"${pl.name}" @ ${pl.pos.join(",")} meshes ${pl.meshes} tris ${pl.tris} mats ${pl.materials} geo [${pl.geoTypes.join(",")}] mat [${pl.matTypes.slice(0, 5).join(",")}] bbox ${pl.bbox ? `${pl.bbox.w}x${pl.bbox.h}x${pl.bbox.d}` : "n/a"} wings ${pl.hasWings} dist ${pl.dist}`
        : `no 3D flyer model in scene (flyer candidates ${peak.probe.flyers?.length || 0}); scene ${rFound ? "present" : "missing"}`,
    );
    const terrainDetail = mapResults.map((r) => `${r.id}:${r.probe.terrain?.found ? `${r.probe.terrain.baseTris}t/${r.probe.terrain.verts}v` : "MISSING"}`).join(" ");
    const terrainSigs = new Set(mapResults.map((r) => r.probe.terrain?.signature).filter(Boolean));
    const terrainAll = mapResults.length === 7 && mapResults.every((r) => r.started && r.probe.terrain?.found && r.probe.terrain.baseTris >= 1500 && r.probe.terrain.verts >= 500 && r.probe.terrain.signature);
    check(
      "visual: all 7 maps render distinct terrain geometry from Blood world_height",
      terrainAll && terrainSigs.size === 7,
      `${terrainDetail}; distinct terrain signatures ${terrainSigs.size}/7`,
    );
    const kindFor = (r) => {
      const kinds = [...(r.probe.landmark?.meta || []).map((m) => m.kind), ...(r.probe.landmark?.named || []).map((n) => n.metaKind)].filter((v) => v != null);
      const names = [...(r.probe.landmark?.meta || []).map((m) => m.name), ...(r.probe.landmark?.named || []).map((n) => n.name)].filter(Boolean).join(" ");
      const all = kinds.join(" ") + " " + names;
      return {
        matched: kinds.some((k) => String(k).toLowerCase() === LANDMARK_KINDS[r.idx].toLowerCase() || Number(k) === r.idx) || LANDMARK_WORD[r.idx].test(all) || (!kinds.length && !names),
        label: all.trim().slice(0, 36),
      };
    };
    const landmarkOk = mapResults.every((r) => r.probe.landmark?.nearOk && r.probe.landmark.nearPoints >= 2 && r.probe.landmark.nearTris >= 60 && (r.probe.landmark.meta?.length > 0 || r.probe.landmark.named?.length > 0 || r.probe.landmark.nearPoints >= 4) && kindFor(r).matched);
    check(
      "visual: all 7 maps render their signature landmark geometry near the Blood landmark gate",
      landmarkOk,
      mapResults.map((r) => {
        const lm = r.probe.landmark || {};
        return `${r.id}:${lm.nearOk ? `${lm.nearPoints}pt/${lm.nearTris}t` : "MISSING"}${lm.meta?.length ? `:${lm.meta[0].kind || lm.meta[0].name || "meta"}` : ""}`;
      }).join(" "),
    );
    const pixAll = mapResults.every((r) => r.stats && r.stats.std >= 8 && r.stats.unique >= 12 && r.stats.darkFrac <= 0.8);
    const webglAll = mapResults.every((r) => r.probe.renderer?.found && r.probe.renderer.calls >= 1 && r.probe.renderer.triangles >= 2 && r.probe.renderer.glError === 0 && r.probe.renderer.contextLost !== true && r.errDelta === 0 && !(r.glEvents || []).includes("contextlost") && !(r.glEvents || []).some((e) => /creationerror/.test(e)));
    check(
      "visual: all 7 maps draw non-blank frames with no WebGL errors, context loss or console errors",
      pixAll && webglAll,
      mapResults.map((r) => `${r.id}:std${r.stats?.std}/u${r.stats?.unique}/rgb${r.stats?.rgb?.join(".")}/calls${r.probe.renderer?.calls ?? "n/a"}/gl${r.probe.renderer?.glError ?? "n/a"}/err${r.errDelta}`).join(" "),
    );
    // Glassfall city towers
    const gf = mapResults[5].probe;
    const tw = gf.towers || {};
    const towerOk = (tw.expected || 0) >= 20 && ((tw.matched || 0) >= Math.max(12, Math.ceil((tw.expected || 0) * 0.6)) || (tw.explicit || 0) >= 20 || (tw.namedInstances || 0) >= 20 || (tw.named || 0) >= 8);
    check(
      "visual: Glassfall renders 3D city towers at Blood tower obstacle positions",
      towerOk && (gf.renderer?.found || false),
      `expected ${tw.expected ?? 0}, matched at Blood coords ${tw.matched ?? 0}, explicit world.cityTowers ${tw.explicit ?? 0}, named ${tw.named ?? 0}/${tw.namedInstances ?? 0} inst, tris ${tw.tris ?? 0}, theme host ${gf.hostTheme} world ${gf.world?.theme ?? "n/a"}`,
    );
    // Glacier ice
    const gl = mapResults[6].probe;
    const ic = gl.ice || {};
    const iceOk = (ic.expected || 0) >= 20 && ((ic.matched || 0) >= Math.max(14, Math.ceil((ic.expected || 0) * 0.55)) || (ic.explicit || 0) >= 20 || (ic.namedInstances || 0) >= 20 || (ic.named || 0) >= 8) && (gl.renderer?.found || false);
    check(
      "visual: Glacier renders ice spires/ice geometry at Blood ice obstacle positions",
      iceOk,
      `expected ${ic.expected ?? 0}, matched at Blood coords ${ic.matched ?? 0}, explicit world.spires ${ic.explicit ?? 0}, named ${ic.named ?? 0}/${ic.namedInstances ?? 0} inst, cool-blue meshes ${ic.cool ?? 0}, tris ${ic.tris ?? 0}, theme host ${gl.hostTheme} world ${gl.world?.theme ?? "n/a"}`,
    );
    // race rival flyer models
    const raceStart = await startRunViaUi(page, "gale", "race");
    await waitOut(page, (o) => o.mode === 3, 3000);
    await sleep(900);
    const rp = await probeStable(page, 4);
    const rPix = await canvasPixelStats(page);
    if (shots) await saveShot(page, "race");
    const rDet = rp.rivals?.matchedDetail || [];
    const rModelsOk = rDet.length === 5 && rDet.every((m) => m.meshes >= 6 && m.tris >= 100 && m.materials >= 3);
    let minGap = Infinity;
    for (let a = 0; a < rDet.length; a++) for (let b = a + 1; b < rDet.length; b++) {
      const d = Math.hypot(rDet[a].pos[0] - rDet[b].pos[0], rDet[a].pos[2] - rDet[b].pos[2]);
      if (d < minGap) minGap = d;
    }
    check(
      "visual: race shows 5 rival 3D flyer models (plus player) with distinct positions",
      !!raceStart.out && raceStart.out.mode === 3 && rp.rivals?.matched === 5 && rModelsOk && rDet.length === 5 && minGap > 1 && rp.renderer?.found && rPix.std >= 8 && rPix.unique >= 12,
      rp.rivals
        ? `matched ${rp.rivals.matched}/5 candidates ${rp.rivals.visibleCandidates}; ${rDet.map((m) => `"${m.name || "?"}" ${m.meshes}m/${m.tris}t/${m.materials}mat@${m.pos[0]},${m.pos[2]}`).join(" | ")}; min gap ${Number.isFinite(minGap) ? minGap.toFixed(1) : "n/a"}m; player ${rp.player ? `${rp.player.name}` : "missing"}; calls ${rp.renderer?.calls ?? "n/a"}`
        : `race probe missing (mode ${raceStart.out?.mode})`,
    );
    const tagReport = await page.evaluate(() => {
      const root = document.querySelector("#rival-tags");
      const els = root ? [...root.querySelectorAll(".rival-tag")] : [];
      return {
        count: els.length,
        names: els.map((el) => (el.textContent || "").trim()),
        rects: els.map((el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return { text: (el.textContent || "").trim(), visible: +cs.opacity > 0.05 && cs.display !== "none" && r.left > -9000, left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) };
        }),
        w: innerWidth, h: innerHeight,
      };
    });
    const visTags = tagReport.rects.filter((t) => t.visible);
    const tagClamped = visTags.every((t) => t.left >= 0 && t.top >= 0 && t.right <= tagReport.w + 1 && t.bottom <= tagReport.h + 1);
    const tagDuped = tagReport.names.some((n) => /(\b\w+\b)\s+\1/.test(n)) || new Set(tagReport.names).size !== tagReport.names.length;
    check(
      "HUD: one rival label per rival (no duplicate tags), clamped inside the viewport",
      tagReport.count === 5 && new Set(tagReport.names).size === 5 && tagReport.names.every((n) => n.length >= 3) && !tagDuped && tagClamped && visTags.length >= 1,
      `dom tags ${tagReport.count}: ${tagReport.names.join("|")}; visible ${visTags.length}: ${visTags.map((t) => `${t.text}@${t.left},${t.top}-${t.right},${t.bottom}`).join(" ")}; clamped ${tagClamped} duped ${tagDuped}`,
    );
    // pause: rendered frame stays alive behind pause overlay
    await page.evaluate(() => window.__qa.ensureMenu());
    await sleep(60);
    const pStart = await startRunViaUi(page, "peak", "descent");
    await waitOut(page, (o) => o.mode === 1 && o.time > 0.08, 2500);
    await page.evaluate(() => window.__qa.findPauseButton()?.click());
    await waitEval(page, () => window.__qa.pauseVisible(), null, 1500);
    await sleep(220);
    const pp = await visualProbe(page, 0);
    const pPix = await canvasPixelStats(page);
    if (shots) await saveShot(page, "pause");
    check(
      "visual: pause keeps a live non-blank Three.js frame behind the overlay",
      !!pStart.out && pp.renderer?.found && pp.renderer.calls >= 1 && pp.renderer.glError === 0 && pPix.std >= 8 && pPix.unique >= 12,
      `pause shown ${await page.evaluate(() => window.__qa.pauseVisible())}, renderer ${pp.renderer?.found} calls ${pp.renderer?.calls ?? "n/a"} glErr ${pp.renderer?.glError ?? "n/a"}, pixels std ${pPix.std} unique ${pPix.unique} rgb ${pPix.rgb?.join(".")}`,
    );
    await page.evaluate(() => window.__qa.clickResume());
    await sleep(120);
    await page.evaluate(() => window.__qa.ensureMenu());
    await sleep(60);
    // summary: crash backdrop stays rendered
    const sStart = await startRunViaUi(page, "peak", "descent");
    await waitOut(page, (o) => o.mode === 1 && o.time > 0.08, 2500);
    await page.evaluate(() => window.__qa.dropHost());
    const sumShown = await waitEval(page, () => window.__qa.summaryVisible(), null, 5000);
    await sleep(250);
    const sp = await visualProbe(page, 0);
    const sPix = await canvasPixelStats(page);
    const sReport = await page.evaluate(() => window.__qa.summaryReport());
    if (shots) await saveShot(page, "summary");
    check(
      "visual: crash summary keeps rendered backdrop + readable summary panel",
      !!sStart.out && sumShown && sReport.visible && sReport.againFound && sp.renderer?.found && sp.renderer.calls >= 1 && sp.renderer.glError === 0 && sPix.std >= 8 && sPix.unique >= 12,
      `summary ${sumShown} title "${sReport.title}" again ${sReport.againFound}, renderer ${sp.renderer?.found} calls ${sp.renderer?.calls ?? "n/a"} glErr ${sp.renderer?.glError ?? "n/a"}, pixels std ${sPix.std} unique ${sPix.unique}`,
    );
    await page.evaluate(() => window.__qa.ensureMenu());
    await sleep(60);
  });

  // ---- 14c. Blender-authored hero assets + living world v4 systems
  await group("Blender assets + living maps v4", async () => {
    const assetReport = () => page.evaluate(() => {
      const sc = globalThis.__qaThree?.scene;
      if (!sc) return null;
      const names = [];
      const byModel = {};
      let blenderMeshes = 0;
      sc.traverse((o) => {
        if (o.name) names.push(o.name);
        const u = o.userData;
        if (u && u.asset === "blender") {
          blenderMeshes++;
          const m = (byModel[u.modelName] ||= { meshes: 0, count: 0, tris: 0, visible: 0 });
          const n = o.isInstancedMesh ? o.count : 1;
          m.meshes++; m.count += n; m.tris += (u.tris || 0) * n;
          if (o.visible) m.visible++;
        }
      });
      return { names, byModel, blenderMeshes };
    });
    const sampleScene = () => page.evaluate(() => {
      const sc = globalThis.__qaThree?.scene;
      if (!sc) return null;
      const sample = (prefix) => {
        let mesh = null;
        sc.traverse((o) => { if (!mesh && o.isInstancedMesh && typeof o.name === "string" && o.name.startsWith(prefix)) mesh = o; });
        if (!mesh || !mesh.instanceMatrix?.array?.length) return null;
        return { name: mesh.name, count: mesh.count, v: Array.from(mesh.instanceMatrix.array.slice(0, 16)) };
      };
      return {
        blades: sample("rotor-blades"),
        discs: sample("rotor-danger-discs"),
        airships: sample("airships"),
        cabins: sample("gondola-cabins"),
        traffic: sample("city-traffic"),
        boats: sample("city-barges"),
      };
    });
    const moved = (a, b) => !!(a && b && a.v.some((v, i) => Math.abs(v - b.v[i]) > 1e-4));
    // Alpine: modelled fans, airship, gondola lift, spindrift, named living systems.
    const aStart = await startRunViaUi(page, "peak", "descent");
    await waitOut(page, (o) => o.mode === 1 && o.time > 0.1, 2500);
    await sleep(250);
    const aRep = await assetReport();
    const aS0 = await sampleScene();
    await sleep(260);
    const aS1 = await sampleScene();
    const aNames = aRep?.names || [];
    const alpineOk = !!aStart.out && !!aRep && (aRep.byModel.fan_blade?.count || 0) >= 60 && (aRep.byModel.fan_shroud?.count || 0) >= 20 &&
      (aRep.byModel.fan_hub?.count || 0) >= 20 && (aRep.byModel.airship?.count || 0) >= 2 && (aRep.byModel.gondola?.count || 0) >= 10 &&
      aNames.some((n) => n.startsWith("rotor-danger-discs")) && aNames.includes("world-spindrift") && aNames.includes("alpine-cairns") &&
      aNames.includes("gondola-cables") && moved(aS0.blades, aS1.blades) && moved(aS0.airships, aS1.airships) && moved(aS0.cabins, aS1.cabins);
    check(
      "Blender assets: modelled fans/airships/gondolas render and animate on alpine maps",
      alpineOk,
      aRep ? `blender meshes ${aRep.blenderMeshes}; blade x${aRep.byModel.fan_blade?.count} shroud x${aRep.byModel.fan_shroud?.count} hub x${aRep.byModel.fan_hub?.count} airship x${aRep.byModel.airship?.count} gondola x${aRep.byModel.gondola?.count}; moving blades ${moved(aS0.blades, aS1.blades)} airships ${moved(aS0.airships, aS1.airships)} cabins ${moved(aS0.cabins, aS1.cabins)}; discs ${aNames.some((n) => n.startsWith("rotor-danger-discs"))} lift ${aNames.includes("gondola-cables")}` : "0 asset report",
    );
    // Glassfall: modelled traffic + boats + holo/skybridge systems, moving.
    await page.evaluate(() => window.__qa.ensureMenu());
    await sleep(80);
    const gStart = await startRunViaUi(page, "glassfall", "descent");
    await waitOut(page, (o) => o.mode === 1 && o.time > 0.1, 2500);
    await sleep(250);
    const gRep = await assetReport();
    const gS0 = await sampleScene();
    await sleep(260);
    const gS1 = await sampleScene();
    const gNames = gRep?.names || [];
    const cityOk = !!gStart.out && !!gRep && (gRep.byModel.city_car?.count || 0) >= 60 && (gRep.byModel.river_boat?.count || 0) >= 8 &&
      gNames.includes("city-traffic") && gNames.includes("city-barges") && gNames.includes("city-holo-panels") && gNames.includes("city-skybridges") &&
      moved(gS0.traffic, gS1.traffic) && moved(gS0.boats, gS1.boats);
    check(
      "Blender assets: Glassfall traffic/boats + holo billboards/skybridges render and animate",
      cityOk,
      gRep ? `city cars x${gRep.byModel.city_car?.count} boats x${gRep.byModel.river_boat?.count}; traffic moving ${moved(gS0.traffic, gS1.traffic)} boats moving ${moved(gS0.boats, gS1.boats)}; holo ${gNames.includes("city-holo-panels")} bridges ${gNames.includes("city-skybridges")}` : "0 asset report",
    );
    // Glacier: modelled crystals + ice pillars + snow devils/arches/ribcage, moving.
    await page.evaluate(() => window.__qa.ensureMenu());
    await sleep(80);
    const glStart = await startRunViaUi(page, "glacier", "descent");
    await waitOut(page, (o) => o.mode === 1 && o.time > 0.1, 2500);
    await sleep(250);
    const glRep = await assetReport();
    const glS0 = await sampleScene();
    await sleep(260);
    const glS1 = await sampleScene();
    const glNames = glRep?.names || [];
    const glacierOk = !!glStart.out && !!glRep && (glRep.byModel.ice_crystal?.count || 0) >= 90 && (glRep.byModel.icicle_pillar?.count || 0) >= 20 &&
      glNames.includes("glacier-snow-devils") && glNames.includes("glacier-ribcage") && glNames.includes("glacier-ice-arches") &&
      moved(glS0.blades, glS1.blades);
    check(
      "Blender assets: Glacier ice crystals/ice-pillar obstacles + snow devils/ribcage render and animate",
      glacierOk,
      glRep ? `crystals x${glRep.byModel.ice_crystal?.count} ice pillars x${glRep.byModel.icicle_pillar?.count}; devils ${glNames.includes("glacier-snow-devils")} ribcage ${glNames.includes("glacier-ribcage")} arches ${glNames.includes("glacier-ice-arches")}; fans moving ${moved(glS0.blades, glS1.blades)}` : "0 asset report",
    );
    await page.evaluate(() => window.__qa.ensureMenu());
    await sleep(80);
  });

  // ---- 14d. unique Blender biome signature set pieces per map
  await group("Blender biome signature set pieces", async () => {
    const expect = {
      0: ["peak_lodge_gate", "avalanche_gate"],
      1: ["needle_spire", "avalanche_gate"],
      2: ["giant_ribcage"],
      3: ["red_obelisk", "quarry_derrick"],
      4: ["storm_belltower"],
      5: ["glass_crown_spire"],
      6: ["blue_bore_arch", "icebreaker_wreck"],
    };
    const signatureReport = () => page.evaluate(() => {
      const sc = globalThis.__qaThree?.scene;
      if (!sc) return null;
      const models = {};
      const names = [];
      sc.traverse((o) => {
        const u = o.userData;
        if (u && u.asset === "biome") {
          const m = u.modelName || "unknown";
          models[m] = (models[m] || 0) + 1;
          if (o.name && names.indexOf(o.name) < 0) names.push(o.name);
        }
      });
      return { models, names: names.slice(0, 24) };
    });
    const sigs = [];
    let allOk = true;
    const details = [];
    for (let id = 0; id < 7; id++) {
      const st = await startRunViaUi(page, MAP_IDS[id], "descent");
      await waitOut(page, (o) => o.mode === 1 && o.time > 0.04, 2500);
      await sleep(120);
      const rep = await signatureReport();
      const keys = Object.keys(rep?.models || {});
      const ok = !!st.out && !!rep && expect[id].every((m) => keys.includes(m)) && keys.length > 0;
      allOk = allOk && ok;
      sigs.push(keys.slice().sort().join("+"));
      details.push(`${MAP_IDS[id]}:${ok ? "ok" : "MISSING"}[${keys.join(",")}]`);
      await page.evaluate(() => window.__qa.ensureMenu());
      await sleep(50);
    }
    check(
      "Blender biome: every map renders its own unique signature set pieces/obstacles",
      allOk && new Set(sigs).size === 7,
      `${details.join(" ")}; distinct signatures ${new Set(sigs).size}/7`,
    );
  });

  // ---- 14e. CC0 normalized props + Blender pilot detail meshes
  await group("CC0 normalized assets + pilot detail kit", async () => {
    const detailStart = await startRunViaUi(page, "peak", "descent");
    await waitOut(page, (o) => o.mode === 1 && o.time > 0.05, 2500);
    await sleep(160);
    const rep = await page.evaluate(() => {
      const sc = globalThis.__qaThree?.scene;
      if (!sc) return null;
      const pilot = {}, cc0 = {}, wingsuit = {};
      let snowNormal = 0;
      let primitiveFlyerGeos = 0;
      let player = null;
      sc.traverse((o) => {
        if (!player && o.name && o.name.startsWith("flyer-") && Array.isArray(o.userData?.wings)) player = o;
        const u = o.userData || {};
        if (u.model && ["helmet_detail", "visor_detail", "pack_detail", "harness_detail", "boot_detail", "glove_detail"].includes(u.model)) {
          pilot[u.model] = (pilot[u.model] || 0) + 1;
        }
        if (u.model && (u.model.startsWith("body_") || u.model.startsWith("wing_"))) {
          wingsuit[u.model] = (wingsuit[u.model] || 0) + 1;
        }
        if (u.asset === "cc0") cc0[u.modelName] = (cc0[u.modelName] || 0) + 1;
        if (o.name === "terrain" && o.material?.userData?.shader?.uniforms?.uSnowNOn) {
          snowNormal = o.material.userData.shader.uniforms.uSnowNOn.value;
        }
      });
      if (player) {
        player.traverse((o) => {
          const t = o.geometry?.type || "";
          if (["CapsuleGeometry", "ConeGeometry", "CylinderGeometry", "SphereGeometry", "TubeGeometry", "BoxGeometry"].includes(t)) primitiveFlyerGeos++;
        });
      }
      return { pilot, cc0, wingsuit, snowNormal, primitiveFlyerGeos, playerName: player?.name || "" };
    });
    const pilotKeys = Object.keys(rep?.pilot || {});
    const cc0Keys = Object.keys(rep?.cc0 || {});
    const ok = !!detailStart.out && !!rep && pilotKeys.length === 6 && cc0Keys.length >= 5;
    check(
      "CC0 + Blender: modelled pilot detail kit and normalized Poly Haven/ambientCG props render",
      ok,
      rep ? `pilot ${pilotKeys.join(",")}; cc0 ${cc0Keys.join(",")} (${cc0Keys.length} models); snowNormalUniform ${rep.snowNormal}` : "0 scene report",
    );
    const neededBody = ["body_core", "body_neck", "body_upper_arm", "body_forearm", "body_thigh", "body_shin"];
    const wsKeys = Object.keys(rep?.wingsuit || {});
    const wsOk = !!rep && neededBody.every((k) => wsKeys.includes(k))
      && wsKeys.some((k) => k.startsWith("wing_")) && rep.primitiveFlyerGeos === 0;
    check(
      "Blender wingsuit kit: entire sculpted body + cambered wings replace all primitive flyer geometry",
      wsOk,
      rep ? `${rep.playerName}: ${wsKeys.length} wingsuit models (${wsKeys.join(",")}); primitive body/wing geos ${rep.primitiveFlyerGeos}` : "0 scene report",
    );
    await page.evaluate(() => window.__qa.ensureMenu());
    await sleep(60);
  });

  // ---- 15. mobile 390x844 layout + touch controls
  await group("mobile 390x844", async () => {
    mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const mobile = await mobileCtx.newPage();
    mobile.on("pageerror", (e) => mobileErrors.push("pageerror: " + e.message));
    mobile.on("console", (m) => {
      if (m.type() === "error") mobileErrors.push("console: " + m.text());
    });
    await mobile.goto(baseUrl, { waitUntil: "domcontentloaded" });
    let mobileHandle = false;
    try {
      await mobile.waitForFunction(() => !!window.__bloodSummit, null, { timeout: 60000 });
      mobileHandle = true;
    } catch {}
    await mobile.evaluate(qaPrelude);
    await mobile.evaluate(() => window.__qa.frames(3));
    await dismissTutorial(mobile);
    await waitEval(mobile, () => window.__qa.maps().length >= 7 || window.__qa.menuVisible(), null, 2500);
    const mm = await mobile.evaluate(() => window.__qa.menuReport());
    const modesOn = mm.modeEls.filter((x) => x.onScreen).length;
    const modesLaidOut = mm.modeEls.every((x) => x.rect && x.rect.w > 0 && x.rect.h > 0 && x.rect.left >= -2 && x.rect.right <= 392);
    check(
      "mobile 390x844 menu: fits viewport, 7 maps + 4 modes + start/settings/challenges reachable",
      mobileHandle && mm.menuVisible && mm.viewport.w === 390 && mm.viewport.h === 844 && mm.overflowX <= 2 && mm.maps.length === 7 && mm.modes.length === 4 && mm.startFound && mm.startOnScreen && mm.settingsFound && mm.dailyFound && mm.weeklyFound && modesLaidOut && modesOn >= 1 && mm.menuRect && mm.menuRect.left >= -2 && mm.menuRect.right <= 392,
      `handle ${mobileHandle}, viewport ${mm.viewport.w}x${mm.viewport.h}, overflowX ${mm.overflowX}, maps ${mm.maps.length}, modes ${mm.modes.length}/${modesOn} onscreen laidOut ${modesLaidOut}, start ${mm.startFound}/${mm.startOnScreen} ${JSON.stringify(mm.startRect)}, menu ${JSON.stringify(mm.menuRect)}`,
    );
    const mStart = await startRunViaUi(mobile, "peak", "descent");
    await sleep(150);
    const mh = await mobile.evaluate(() => ({ hud: window.__qa.hudReport(), touch: window.__qa.touchButtons(), pause: window.__qa.rectOf(window.__qa.findPauseButton()), pauseOn: window.__qa.onScreen(window.__qa.findPauseButton()), roll: window.__qa.touchCenter(/roll/i) }));
    const touchVisible = mh.touch.filter((x) => x.onScreen).length;
    const touchInViewport = mh.touch.filter((x) => x.inViewport).length;
    check(
      "mobile 390x844 run: HUD fits, pause and >=4 touch buttons visible in viewport",
      !!mStart.out && mStart.out.mode === 1 && mh.hud.visible && mh.hud.overflowX <= 2 && mh.hud.viewport.w === 390 && mh.hud.viewport.h === 844 && mh.pauseOn && touchVisible >= 4 && touchInViewport >= 4,
      mStart.out ? `mode ${mStart.out.mode}, hud ${mh.hud.visible}, overflowX ${mh.hud.overflowX}, pauseOn ${mh.pauseOn} ${JSON.stringify(mh.pause)}, touch ${mh.touch.length} (${touchVisible} onscreen, ${touchInViewport} in viewport): ${mh.touch.map((t) => t.label).join("|")}` : "run did not start",
    );
    // Tap the touch roll button: should fire a trick pulse into the Blood core.
    let tap = null;
    if (mh.roll) {
      try {
        await mobile.touchscreen.tap(mh.roll.x, mh.roll.y);
      } catch {}
      const tr = await waitOut(mobile, (o) => o.trickType === 1 || o.bestTrick > 0 || o.trickFlash > 0, 2200);
      tap = { roll: mh.roll.label, hit: !!tr, out: tr ? { type: tr.trickType, best: tr.bestTrick, flash: tr.trickFlash, recover: tr.recover } : null };
    }
    check(
      "mobile touch controls: tapping ROLL sends a trick to the Blood core",
      !!tap && tap.hit && (tap.out.type === 1 || tap.out.best > 0 || tap.out.flash > 0),
      tap ? `button "${tap.roll}" -> ${JSON.stringify(tap.out)}` : "no roll touch button found",
    );
    // Touch flip stack: FLIP ↑ must send a backflip (Blood type 2, dir +1).
    await sleep(700);
    const flipBtn = await mobile.evaluate(() => {
      const el = document.getElementById("t-flip-u");
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: el.textContent.trim() };
    });
    let flipTap = false;
    if (flipBtn) {
      try { await mobile.touchscreen.tap(flipBtn.x, flipBtn.y); } catch {}
      flipTap = await mobile.waitForFunction(() => {
        const s = window.__bloodSummit?.state;
        return !!(s && s.trickActive && s.trickType === 2 && s.trickDir > 0);
      }, null, { timeout: 2200 }).then(() => true).catch(() => false);
    }
    check(
      "mobile touch controls: tapping FLIP ↑ sends a backflip (type 2, dir +1)",
      !!flipBtn && flipTap,
      flipBtn ? `tapped "${flipBtn.label}" -> backflip ${flipTap}` : "FLIP ↑ button not found",
    );
    const mProbe = await visualProbe(mobile, 0);
    const mPix = await canvasPixelStats(mobile);
    if (shots) await saveShot(mobile, "mobile");
    const mp = mProbe.player;
    check(
      "mobile 390x844: Three.js frame renders non-blank with player flyer model and no WebGL errors",
      mProbe.renderer?.found && mProbe.scene?.found && mProbe.renderer.calls >= 1 && mProbe.renderer.glError === 0 && mProbe.renderer.contextLost !== true && mPix.std >= 8 && mPix.unique >= 12 && !!mp && mp.meshes >= 6 && mp.tris >= 100 && !(mProbe.glEvents || []).includes("contextlost"),
      mProbe.renderer?.found
        ? `renderer calls ${mProbe.renderer.calls} tris ${mProbe.renderer.triangles} glErr ${mProbe.renderer.glError}; pixels std ${mPix.std} unique ${mPix.unique} rgb ${mPix.rgb?.join(".")}; player ${mp ? `"${mp.name}" ${mp.meshes}m/${mp.tris}t` : "missing"}`
        : `Three.js renderer not exposed on mobile (pixels std ${mPix.std} unique ${mPix.unique}, player ${mp ? mp.meshes + "m" : "missing"})`,
    );
    const mRender = await mobile.evaluate(() => {
      const ri = window.__bloodSummit.renderInfo || {};
      const cv = document.querySelector("canvas");
      return { quality: ri.quality, canvasW: cv ? cv.width : 0, canvasH: cv ? cv.height : 0, cssW: innerWidth, cssH: innerHeight };
    });
    check(
      "mobile 390x844: DPR capped at 1.5 and adaptive resolution stays below its ceiling",
      mRender.canvasW > 0 && mRender.canvasW <= mRender.cssW * 1.5 + 2 && mRender.canvasH <= mRender.cssH * 1.5 + 2 && Number.isFinite(mRender.quality) && mRender.quality >= 0.6 && mRender.quality <= 1.4,
      `canvas ${mRender.canvasW}x${mRender.canvasH} for css ${mRender.cssW}x${mRender.cssH} (cap ${Math.round(mRender.cssW * 1.5)}x${Math.round(mRender.cssH * 1.5)}), adaptive quality ${mRender.quality}`,
    );
    await mobileCtx.close();
    mobileCtx = null;
  });

  // ---- 15b. responsive HUD layouts: 390 race reflow, 360x640, landscape 844x390
  await group("responsive HUD layouts (race reflow, 360x640, landscape)", async () => {
    const layoutErrors = [];
    const openCtx = async (w, h) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      const p = await ctx.newPage();
      p.on("pageerror", (e) => layoutErrors.push(`${w}x${h} pageerror: ${e.message}`));
      p.on("console", (m) => { if (m.type() === "error") layoutErrors.push(`${w}x${h} console: ${m.text()}`); });
      await p.goto(baseUrl, { waitUntil: "domcontentloaded" });
      await p.waitForFunction(() => !!window.__bloodSummit, null, { timeout: 60000 });
      await p.evaluate(qaPrelude);
      await p.evaluate(() => window.__qa.frames(3));
      await dismissTutorial(p);
      return { ctx, p };
    };
    const rects = (p, sels) => p.evaluate((list) => {
      const out = {};
      for (const key of list) {
        const el = document.querySelector(key === "touch" ? "#touch-actions" : key);
        if (!el) { out[key] = null; continue; }
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        out[key] = { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), shown: cs.display !== "none" && cs.visibility !== "hidden" && +cs.opacity > 0.05 };
      }
      return { rects: out, w: innerWidth, h: innerHeight, overflowX: document.documentElement.scrollWidth - innerWidth };
    }, sels);
    const overlap = (a, b) => !!(a && b && a.shown && b.shown && a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5);

    // --- 390x844 race: race strip reflows below the header, no overlaps
    {
      const { ctx, p } = await openCtx(390, 844);
      await startRunViaUi(p, "peak", "race");
      await sleep(260);
      const rep = await rects(p, ["#race-strip", ".hud-brand", ".hud-tools", "#hint", ".hud-left", ".hud-right", ".hud-bottom", "touch"]);
      const r = rep.rects;
      const noOverlap = r["#race-strip"] && r[".hud-brand"] && r[".hud-tools"] && r["#hint"] && r[".hud-left"] && r[".hud-right"]
        && !overlap(r["#race-strip"], r[".hud-brand"]) && !overlap(r["#race-strip"], r[".hud-tools"])
        && !overlap(r["#race-strip"], r["#hint"]) && !overlap(r["#hint"], r[".hud-brand"]) && !overlap(r["#hint"], r[".hud-tools"])
        && !overlap(r["#hint"], r[".hud-left"]) && !overlap(r["#hint"], r[".hud-right"])
        && !overlap(r[".hud-left"], r[".hud-right"]) && !overlap(r[".hud-bottom"], r["touch"]);
      const raceBelow = r["#race-strip"] && r[".hud-brand"] && r["#race-strip"].top >= r[".hud-brand"].bottom - 1 && r["#race-strip"].left >= 0 && r["#race-strip"].right <= 390;
      const hintHigh = r["#hint"] && r["#hint"].top < 844 * 0.2 && r["#hint"].bottom <= (r[".hud-left"]?.top ?? 844) + 1;
      check(
        "mobile 390x844 race: race strip drops below header, chips clear brand/tools/hint/stats",
        noOverlap && raceBelow && hintHigh && rep.overflowX <= 2,
        `race ${JSON.stringify(r["#race-strip"])}; brand ${JSON.stringify(r[".hud-brand"])}; tools ${JSON.stringify(r[".hud-tools"])}; hint ${JSON.stringify(r["#hint"])}; left ${JSON.stringify(r[".hud-left"])}; noOverlap ${noOverlap} raceBelow ${raceBelow} hintHigh ${hintHigh} overflowX ${rep.overflowX}`,
      );
      // First touch input dismisses the hint.
      const tuck = await p.evaluate(() => { const el = document.querySelector("#t-tuck"); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
      if (tuck) { try { await p.touchscreen.tap(tuck.x, tuck.y); } catch {} }
      await sleep(120);
      const hintGone = await p.evaluate(() => { const el = document.querySelector("#hint"); if (!el) return false; return el.classList.contains("hidden") || +getComputedStyle(el).opacity < 0.05; });
      check("mobile: hint pill hides after first touch input", !!tuck && hintGone, `tapped TUCK ${tuck ? "yes" : "missing"}, hint hidden ${hintGone}`);
      await ctx.close();
    }

    // --- 360x640: compact portrait HUD + touch deck fit
    {
      const { ctx, p } = await openCtx(360, 640);
      await startRunViaUi(p, "peak", "descent");
      await sleep(260);
      const rep = await rects(p, ["#race-strip", ".hud-brand", ".hud-tools", "#hint", ".hud-left", ".hud-right", ".hud-bottom", "touch"]);
      const tb = await p.evaluate(() => window.__qa.touchButtons());
      const r = rep.rects;
      const allIn = tb.length >= 4 && tb.every((b) => b.inViewport && b.rect.left >= 0 && b.rect.right <= 360 && b.rect.top >= 0 && b.rect.bottom <= 640);
      let selfOverlap = false;
      for (let i = 0; i < tb.length; i++) for (let j = i + 1; j < tb.length; j++) if (overlap({ ...tb[i].rect, shown: true }, { ...tb[j].rect, shown: true })) selfOverlap = true;
      const stacked = r["#hint"] && r[".hud-left"] && r["#hint"].bottom <= r[".hud-left"].top + 1 && r["#hint"].top < 640 * 0.22 && !overlap(r[".hud-bottom"], r["touch"]);
      check(
        "mobile 360x640: HUD + touch deck fit with no overflow, overlap or hint/stat collision",
        rep.overflowX <= 2 && allIn && !selfOverlap && stacked && r[".hud-brand"] && r[".hud-tools"] && !overlap(r[".hud-brand"], r[".hud-tools"]),
        `overflowX ${rep.overflowX}; touch ${tb.length} inViewport ${tb.filter((b) => b.inViewport).length} selfOverlap ${selfOverlap}; hint ${JSON.stringify(r["#hint"])} left ${JSON.stringify(r[".hud-left"])} touch ${JSON.stringify(r["touch"])} bottom ${JSON.stringify(r[".hud-bottom"])}`,
      );
      await ctx.close();
    }

    // --- 844x390 landscape phone: compact HUD keeps centre clear
    {
      const { ctx, p } = await openCtx(844, 390);
      await startRunViaUi(p, "peak", "descent");
      await sleep(300);
      const rep = await rects(p, ["#hint", ".hud-legend", ".hud-bottom", ".hud-left", ".hud-right", ".hud-brand", ".hud-tools", "touch"]);
      const tb = await p.evaluate(() => window.__qa.touchButtons());
      const r = rep.rects;
      const hintHidden = !r["#hint"] || !r["#hint"].shown;
      const legendHidden = !r[".hud-legend"] || !r[".hud-legend"].shown;
      const bottomCompact = r[".hud-bottom"] && r[".hud-bottom"].h <= 30 && r[".hud-bottom"].w <= 280 && r[".hud-bottom"].top >= 390 * 0.85;
      const noTouchClash = r[".hud-bottom"] && tb.every((b) => !overlap(r[".hud-bottom"], { ...b.rect, shown: true }));
      const touchOk = tb.length >= 4 && tb.every((b) => b.inViewport && b.rect.bottom <= 390 && b.rect.left >= 0 && b.rect.right <= 844);
      const edgesOk = r[".hud-left"] && r[".hud-right"] && r[".hud-left"].bottom < 390 * 0.55 && r[".hud-right"].bottom < 390 * 0.55 && !overlap(r[".hud-brand"], r[".hud-tools"]);
      check(
        "landscape 844x390: hint/legend hidden, bottom meters compact in lower band, centre clear, touch deck fits",
        hintHidden && legendHidden && bottomCompact && noTouchClash && touchOk && edgesOk && rep.overflowX <= 2,
        `hintHidden ${hintHidden} legendHidden ${legendHidden}; bottom ${JSON.stringify(r[".hud-bottom"])}; touch ${tb.length} inViewport ${tb.filter((b) => b.inViewport).length}; left ${JSON.stringify(r[".hud-left"])} right ${JSON.stringify(r[".hud-right"])}; overflowX ${rep.overflowX}`,
      );
      await ctx.close();
    }
    check("no console errors or page errors (responsive layouts)", layoutErrors.length === 0, layoutErrors.slice(0, 4).join(" | "));
  });

  // ---- 16. console health
  check("no console errors or page errors (desktop)", errors.length === 0, errors.slice(0, 4).join(" | "));
  check("no console errors or page errors (mobile)", mobileErrors.length === 0, mobileErrors.slice(0, 4).join(" | "));
} catch (e) {
  check("suite ran without throwing", false, e?.stack || e?.message || String(e));
  if (shots && page) {
    try {
      const dir = path.join(repo, "qa-shots");
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, `blood-summit-failure-${Date.now()}.png`) });
    } catch {}
  }
} finally {
  if (mobileCtx) await mobileCtx.close().catch(() => {});
  await browser.close().catch(() => {});
  server.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log("Failed checks:");
  for (const f of failed) console.log(` - ${f.name}${f.detail ? ` :: ${f.detail}` : ""}`);
}
process.exit(failed.length ? 1 : 0);
