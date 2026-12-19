// SB-001 owns this file: renderer, spring chase camera, HUD/menus, run loop, input.
// Contract: docs/skybound-design.md — hero/world/fx/meta APIs used exactly as frozen there.
import * as THREE from "./three.module.min.js";
import { Hero } from "./hero.js";
import { World } from "./world.js";
import { FX, Sound } from "./fx.js";
import { loadMeta, saveMeta, addScore, dailySeed, UPGRADES, multipliers, nextCost, buyUpgrade, normalizeMeta, modeBest, setModeBest, SETTINGS, SETTING_KEYS, getSetting, setSetting, paletteFor } from "./meta.js";
import { SKYBOUND_VERSION } from "./version.js";
import { createSkyboundOnline } from "./net.js"; // SB-015: SB-014 online client (daily board + ghosts)
import { createPost, defaultGrade } from "./post.js"; // SB-032: core-only post composer (SB-031)

/* ---------------- SB-021 control tuning (one-line tweaks) ----------------
   The whole control scheme is this block + readInput() below. Every source
   (WASD, arrows, gamepad stick, touch stick) produces the same canonical
   {mx,my,mz} target, so tuning here changes all of them together.
   - ACCEL: 1/s ramp of the forward axis (mz) back up toward cruise.
   - DRAG:  1/s ramp of mz into the brake (higher = S/↓ bites faster).
   - MAX_SPEED: cruise target of mz (1 = canonical full-forward).
   - TURN: seconds for the steer axes (mx/my) to travel neutral -> full
     deflection and back. 0.13s sits in the 120-150ms feel window.
   - BRAKE_ASSIST: extra 1/s velocity damping while braking. hero.js's own
     air brake (BRAKE_DRAG 2.7) alone takes ~1s to stop from cruise; this
     input-layer assist is what makes S/↓ stop in well under 0.6s. */
const ACCEL = 9;
const DRAG = 18;
const MAX_SPEED = 1;
const MAX_THROTTLE = 1.35;   // SB-028: W/↑ throttle-up ceiling (cruise is 1)
const THROTTLE_BOOST = 0.35;
const TURN = 0.13;
const BRAKE_ASSIST = 6;

const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
// SB-028 renderer quality: ACESFilmic tone mapping + sRGB output for the neon
// canyon (highlights roll off instead of clipping to flat pastel), and PCFSoft
// sun shadows. The pixel-ratio tiers below are unchanged (mobile fill budget).
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
// r187 removed PCFSoftShadowMap (it self-downgrades to PCF with a warning);
// soft edges now come from the light's shadow.radius below, sampled by PCF.
renderer.shadowMap.type = THREE.PCFShadowMap;
// SB-009: pixel-ratio tiers. Coarse-pointer / narrow screens cap at 1.5 (a
// 390x844 phone at DPR 2 renders 780x1688 = 1.32Mpx through MSAA — fill-bound;
// measured ~2x fps going DPR2->DPR1 on SwiftShader, so 1.5 recovers ~44% of
// fragment work vs 2). Fine pointers (desktop) keep the sharper cap of 2.
function pixelRatioCap() {
  const coarse = matchMedia("(pointer:coarse)").matches;
  return coarse || innerWidth <= 820 ? 1.5 : 2;
}
// SB-012 dynamic resolution, mobile tier only (desktop cap 2 is untouched):
// every accumulated 2s window of playing frames, if the average frame time
// exceeds 22ms step the pixel-ratio tier down (1.5 -> 1.25 -> 1.0); if it
// falls below 16.5ms (~60fps — hysteresis vs the 22ms trip so tiers don't
// oscillate) step back up. The 2s window plus a >=2s since-last-step guard
// bounds steps to at most one per window — no resize thrash. Measured from
// the raw (unclamped) rAF delta while playing; menus/paused don't accumulate
// (the fill-bound moment that matters is mid-run). dynForcedMs is a QA hook
// (window.__skybound.setDynForcedMs) that forces the measured frame ms so the
// tier logic is demonstrable in a harness without a slow device.
const DYN_TIERS = [1.5, 1.25, 1.0];
const DYN_WINDOW_S = 2;
const DYN_SLOW_MS = 22;
const DYN_FAST_MS = 16.5;
let dynTier = 0;
let dynWinT = 0, dynWinDt = 0, dynWinN = 0, dynTime = 0, dynLastStepAt = -Infinity;
let dynForcedMs = null;
function applyPixelRatio() {
  const cap = pixelRatioCap();
  const tierCap = cap <= 1.5 ? DYN_TIERS[dynTier] : cap;
  renderer.setPixelRatio(Math.min(devicePixelRatio, cap, tierCap));
}
function dynResObserve(frameMs) {
  const step = Math.min(Math.max(0, frameMs) / 1000, 0.1);
  dynTime += step; dynWinT += step; dynWinDt += step; dynWinN++;
  if (dynWinT < DYN_WINDOW_S) return;
  const avgMs = (dynWinDt / Math.max(1, dynWinN)) * 1000;
  let moved = false;
  if (pixelRatioCap() <= 1.5 && dynTime - dynLastStepAt >= DYN_WINDOW_S) {
    if (avgMs > DYN_SLOW_MS && dynTier < DYN_TIERS.length - 1) { dynTier++; moved = true; }
    else if (avgMs < DYN_FAST_MS && dynTier > 0) { dynTier--; moved = true; }
  }
  if (moved) {
    dynLastStepAt = dynTime;
    applyPixelRatio();
    renderer.setSize(innerWidth, innerHeight, false);
  }
  dynWinT = 0; dynWinDt = 0; dynWinN = 0;
  syncPostQuality(); // SB-033: once per 2s window, never in the per-frame hot path
}
applyPixelRatio();
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5d9);
scene.fog = new THREE.Fog(0x87b5d9, 80, 320);
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 600);
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x334155, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(40, 80, 30);
// SB-028: the sun casts PCF shadows from a tight ortho camera that follows the
// hero (updateShadowCam below). SB-029 owns castShadow/receiveShadow on world
// meshes; the hero already casts (hero.js). Tuned bias keeps the thin tower
// faces and the cape free of acne/peter-panning.
sun.castShadow = true;
{
  const coarse = (() => { try { return matchMedia("(pointer:coarse)").matches; } catch { return false; } })();
  const size = coarse ? 1024 : 2048;
  sun.shadow.mapSize.set(size, size);
  const sc = sun.shadow.camera;
  sc.near = 1; sc.far = 260;
  sc.left = -58; sc.right = 58; sc.top = 58; sc.bottom = -58;
  sc.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = coarse ? 3 : 5; // PCF disk radius in texels = soft edge (r187's PCFSoft replacement)
}
scene.add(sun);
scene.add(sun.target);
const SUN_OFFSET = new THREE.Vector3(42, 88, 34); // light position relative to the hero
function updateShadowCam() {
  // Round to half units so a slow hero doesn't shimmer the whole shadow map.
  const x = Math.round(hero.position.x * 2) / 2, y = Math.round(hero.position.y * 2) / 2, z = Math.round(hero.position.z * 2) / 2;
  sun.position.set(x + SUN_OFFSET.x, y + SUN_OFFSET.y, z + SUN_OFFSET.z);
  sun.target.position.set(x, y, z);
  sun.target.updateMatrixWorld();
}

const hero = new Hero(scene);
const world = new World(scene);
const fx = new FX(scene, camera);

/* ---------------- SB-032: post composer + quality tier ----------------
   The same coarse/narrow decision that caps the pixel ratio also picks the
   post tier and the FX emission caps: mobile gets the low tier (no bloom or
   aberration, DPR cap 1) so the composer never eats the fill budget, desktop
   keeps the full chain. A composer that cannot start (no usable WebGL2
   context) falls back to a direct render for good, with one warning. */
function lowQualityTier() {
  try { return matchMedia("(pointer:coarse)").matches || innerWidth <= 820; } catch { return innerWidth <= 820; }
}
const qualityTier = lowQualityTier() ? "low" : "high";
let post = null, postFailed = false, postRenders = 0;
try {
  post = createPost(renderer, scene, camera, { quality: qualityTier });
  post.resize(innerWidth, innerHeight);
} catch (err) {
  post = null; postFailed = true;
  console.warn("[skybound] post-processing unavailable; rendering direct.", err);
}
try { fx.setQuality(qualityTier); } catch {}

/* ---------------- SB-033: runtime post tier (follows dynamic resolution) ----------------
   SB-032 made the post tier a boot decision. Now the composer follows the
   existing dynamic-resolution tier: once it has stepped down to DPR <= 1.25
   the post chain drops to "low" (no bloom/aberration, DPR cap 1); when it
   recovers to 1.5 it may return to "high". Switches are limited to one per
   POST_QUALITY_HYSTERESIS seconds of play (dynTime only advances while
   playing) so a frame time sitting on a threshold cannot thrash the render
   targets, and setQuality(sameTier) inside post.js is a no-op anyway.
   Desktop (pixel-ratio cap 2) never moves dynTier and keeps its boot tier. */
const POST_QUALITY_HYSTERESIS = 3; // seconds between switches
let postQualityTier = qualityTier;
let postQualityChangedAt = 0; // dynTime of the last switch; 0 = first switch waits one window
function desiredPostQuality() {
  if (!post) return null;
  if (pixelRatioCap() > 1.5) return postQualityTier; // desktop: dyn tiers are frozen
  return DYN_TIERS[dynTier] <= 1.25 ? "low" : "high";
}
function syncPostQuality(force = false) {
  if (!post) return false;
  const want = desiredPostQuality();
  if (!want || want === postQualityTier) return false;
  if (!force && dynTime - postQualityChangedAt < POST_QUALITY_HYSTERESIS) return false;
  try { post.setQuality(want); } catch { return false; }
  try { fx.setQuality(want); } catch {} // same tier decision for FX emission caps
  postQualityTier = want;
  postQualityChangedAt = dynTime;
  return true;
}

const sound = new Sound();
const meta = normalizeMeta(loadMeta());
sound.setMuted(meta.muted);

// SB-027 wiring: every wave-5 FX call goes through tryFx so the call is
// guarded (typeof check, try/catch) and QA can prove which hooks fired.
const wireCounts = { lightningFlash: 0, rainSplash: 0, ringShatter: 0, dashAfterimages: 0, comboBurst: 0 };
function tryFx(name, ...args) {
  const fn = fx?.[name];
  if (typeof fn !== "function") return false;
  try { fn.apply(fx, args); } catch { return false; }
  wireCounts[name] = (wireCounts[name] || 0) + 1;
  return true;
}

// SB-015 online client (created once at boot). net.js is failure-tolerant by
// design (every call resolves with an empty-but-valid fallback, nothing
// throws); the try/catch here additionally keeps even a construction failure
// from touching the game — online stays null and every call site no-ops.
let online = null;
try {
  let storage = null;
  try { storage = globalThis.localStorage; } catch { /* blocked storage: session-only online */ }
  online = createSkyboundOnline({
    storage,
    search: typeof location !== "undefined" ? location.search : "",
  });
} catch { online = null; }

// SB-015 ghost replay marker: a translucent hero-colored capsule (long axis
// rotated onto Z, the down-course facing) plus a halo torus, posed each frame
// from net.js ghostAt(elapsed). Hidden whenever there is nothing to replay.
const ghostGroup = new THREE.Group();
{
  const ghostMat = new THREE.MeshBasicMaterial({
    color: 0x67e8f9, transparent: true, opacity: 0.32, depthWrite: false,
  });
  const capsuleGeo = new THREE.CapsuleGeometry(0.42, 1.15, 4, 12);
  capsuleGeo.rotateX(Math.PI / 2); // capsule long axis Y -> Z
  const capsule = new THREE.Mesh(capsuleGeo, ghostMat);
  capsule.renderOrder = 5;
  ghostGroup.add(capsule);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.05, 8, 32), ghostMat);
  halo.renderOrder = 5;
  ghostGroup.add(halo);
  ghostGroup.visible = false;
  scene.add(ghostGroup);
}
let lastGhostPose = null, ghostLabel = "";

const $ = (id) => document.getElementById(id);
const els = {
  score: $("score"), combo: $("combo"), comboWrap: $("combo-wrap"), comboFill: $("combo-fill"),
  timer: $("timer"), dash: $("dash-fill"), dashWrap: $("dash-wrap"), shards: $("shards"), best: $("best"),
  overlay: $("overlay"), overlayTitle: $("overlay-title"), overlayText: $("overlay-text"),
  playBtn: $("play-btn"), toMenuBtn: $("to-menu-btn"), muteBtn: $("mute-btn"), pauseBtn: $("pause-btn"),
  photoBtn: $("photo-btn"), pausePhotoBtn: $("pause-photo-btn"),
  photoBar: $("photo-bar"), photoCaptureBtn: $("photo-capture-btn"), photoResumeBtn: $("photo-resume-btn"), photoFlash: $("photo-flash"),
  pauseOverlay: $("pause-overlay"), resumeBtn: $("resume-btn"),
  pauseRestartBtn: $("pause-restart-btn"), pauseMenuBtn: $("pause-menu-btn"),
  runStats: $("run-stats"), shop: $("shop"), shopRow: $("shop-row"), shopShards: $("shop-shards"), versionNote: $("version-note"),
  mission: $("mission"), missionText: $("mission-text"), missionFill: $("mission-fill"), frenzy: $("frenzy"),
  featherHint: $("feather-hint"),
  onlinePanel: $("online-panel"), board: $("leaderboard"), boardStatus: $("board-status"),
  boardSeed: $("board-seed"), yourRank: $("your-rank"), pilotName: $("pilot-name"),
  saveNameBtn: $("save-name-btn"), nameStatus: $("name-status"),
  ghostChip: $("ghost-chip"), ghostName: $("ghost-name"),
  pops: $("pops"), stick: $("stick"), stickKnob: $("stick-knob"),
  dashBtn: $("dash-btn"), brakeBtn: $("brake-btn"),
  // SB-020 modes: HUD chip, menu selector, per-mode best labels, strike flash.
  modeChip: $("mode-chip"), modeSelect: $("mode-select"),
  modeClassicBtn: $("mode-classic"), modeStormBtn: $("mode-storm"),
  modeClassicBest: $("mode-classic-best"), modeStormBest: $("mode-storm-best"),
  // SB-027: pursuer warning vignette + settings panel (menu/pause gear).
  pursuerWarning: $("pursuer-warning"),
  settingsOverlay: $("settings-overlay"), settingsFields: $("settings-fields"),
  settingsBtn: $("settings-btn"), pauseSettingsBtn: $("pause-settings-btn"), settingsCloseBtn: $("settings-close-btn"),
  // SB-037: Storm Warden boss HUD, telegraph warning, phase banner, victory.
  bossHud: $("boss-hud"), bossBar: $("boss-bar"), bossFill: $("boss-fill"),
  bossPhase: $("boss-phase"), bossPips: $("boss-pips"),
  bossWarning: $("boss-warning"), bossWarningFill: $("boss-warning-fill"), bossWarningCount: $("boss-warning-count"),
  bossBanner: $("boss-banner"), bossVictory: $("boss-victory"),
  strikeBtn: $("strike-btn"),
};

/* ---------------- Upgrades (meta: multipliers / nextCost / buyUpgrade) ---------------- */
const magnetLevel = () => Number(meta.levels.magnet) || 0;
// Base pull radius (world units) that meta's magnet multiplier scales; level 0 = neutral ×1.
const MAGNET_BASE_RADIUS = 4;
let magnetRadius = MAGNET_BASE_RADIUS;
function applyUpgrades() {
  const m = multipliers(meta); // { thrust, dashCd, magnetRadius(multiplier) }
  // SB-002 hero divides dash cooldown by upgrades.dash, so invert meta's dashCd
  // cooldown-multiplier (<1 = faster recharge) into that divisor.
  const dashDivisor = m.dashCd > 0 ? 1 / m.dashCd : 1;
  hero.upgrades = { ...(hero.upgrades || {}), thrust: m.thrust, dash: dashDivisor, dashCd: m.dashCd };
  magnetRadius = MAGNET_BASE_RADIUS * m.magnetRadius;
}
function upgradeMax(u) {
  if (Array.isArray(u.costs) && u.costs.length) return u.costs.length;
  return 5;
}
function renderShop() {
  els.shopShards.textContent = meta.shards;
  els.shopRow.replaceChildren();
  for (const u of UPGRADES || []) {
    const level = Number(meta.levels[u.id]) || 0;
    const max = upgradeMax(u);
    const cost = nextCost(u, meta); // null = maxed
    const card = document.createElement("div");
    card.className = "shop-card";
    const name = document.createElement("h3"); name.textContent = u.name || u.id;
    const desc = document.createElement("div"); desc.className = "desc"; desc.textContent = u.desc || "";
    const pips = document.createElement("div"); pips.className = "pips";
    pips.textContent = "●".repeat(Math.min(level, max)) + "○".repeat(Math.max(0, max - level));
    const lvl = document.createElement("div"); lvl.className = "lvl"; lvl.textContent = `Level ${level}/${max}`;
    const buy = document.createElement("button"); buy.className = "buy-btn";
    if (cost === null) { buy.textContent = "MAXED"; buy.disabled = true; }
    else {
      buy.textContent = `◆ ${cost}`;
      buy.disabled = meta.shards < cost;
      buy.setAttribute("aria-label", `Buy ${u.name || u.id} for ${cost} shards`);
      buy.addEventListener("click", () => purchaseUpgrade(u.id));
    }
    card.append(name, desc, pips, lvl, buy);
    els.shopRow.append(card);
  }
}
function purchaseUpgrade(id) {
  if (!buyUpgrade(meta, id)) return; // meta.buyUpgrade deducts + levels, does not persist
  saveMeta(meta); // caller persists (persists after purchase)
  applyUpgrades();
  renderShop();
  sfx("ui");
}
applyUpgrades();
renderShop();
if (els.versionNote) els.versionNote.textContent = `v${SKYBOUND_VERSION}`;

/* ---------------- State ---------------- */
let state = "menu"; // menu | playing | paused | over
let score = 0, combo = 1, comboT = 0, timeLeft = 90;
const stats = { rings: 0, smashes: 0, rescues: 0, nearMiss: 0 };

/* ---------------- SB-020 game modes ----------------
   Classic: the original 90s rules. Storm Rush: 60s, the storm quarter is the
   playground and lightning hazards (world.hazards, SB-019) go live. Mode is a
   menu-time choice only; bests are tracked per mode in meta (bests.classic /
   bests.storm, migrated from the legacy numeric `best`). */
const MODES = {
  classic: {
    id: "classic", label: "CLASSIC", chip: "CLASSIC", seconds: 90,
    blurb: "Thread the rings. Smash the billboards.<br>90 seconds. How high can your combo go?",
  },
  storm: {
    id: "storm", label: "STORM RUSH", chip: "⚡ STORM", seconds: 60,
    blurb: "Storm quarter. Lightning is live.<br>60 seconds. Dodge bolts, chase the flash.",
  },
};
let mode = "classic";
// Storm Rush run state (SB-020): counters for the HUD/report + per-hazard
// reaction keys so one strike pays at most once per kind per run.
let stormHits = 0, stormNears = 0, stormFlashes = 0, lastHazard = null, lastFlashAt = -1, lastFlashIntensity = 0;
const hazardHitKeys = new Set();
const hazardNearKeys = new Set();
let hazardQaId = 1;
let shake = 0, fovKick = 0, bank = 0, mxSmooth = 0;
let elapsed = 0, lastNearMiss = -1;
// SB-006 tuning state: frenzy baseline score + mission bonus shards banked at run end.
let frenzyStartScore = null, bonusShards = 0, missionsDone = 0, mission = null, missionIndex = -1;
// SB-021 canonical steer state: the smoothed {mx,my,mz} every source (WASD,
// arrows, gamepad stick, touch stick) funnels through in readInput(). Declared
// here so clearTransientInput can reset it across pause/run boundaries.
const steer = { mx: 0, my: 0, mz: 0 };

function setState(s) {
  state = s;
  document.body.dataset.state = s;
}
function sfx(name, arg) { try { sound[name]?.(arg); } catch {} }

/* ---------------- SB-020 mode selector ---------------- */
function modeDef() { return MODES[mode] || MODES.classic; }
function bestForMode(m = mode) { try { return modeBest(meta, m); } catch { return 0; } }
function renderModeSelect() {
  const def = modeDef();
  for (const [id, btn] of [["classic", els.modeClassicBtn], ["storm", els.modeStormBtn]]) {
    if (!btn) continue;
    const on = mode === id;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-checked", on ? "true" : "false");
  }
  if (els.modeClassicBest) els.modeClassicBest.textContent = `BEST ${bestForMode("classic")}`;
  if (els.modeStormBest) els.modeStormBest.textContent = `BEST ${bestForMode("storm")}`;
  if (els.modeChip) {
    els.modeChip.textContent = def.chip;
    els.modeChip.classList.toggle("storm", mode === "storm");
  }
  try { document.body.dataset.mode = mode; } catch {}
  if (els.overlayText && state === "menu") els.overlayText.innerHTML = def.blurb;
}
function setMode(next) {
  if (!MODES[next]) return false;
  if (state === "playing" || state === "paused") return false; // menu-time choice only
  if (mode === next) { renderModeSelect(); return true; }
  mode = next;
  timeLeft = modeDef().seconds; // preview the mode's clock in the menu
  renderModeSelect();
  updateHUD();
  return true;
}
els.modeClassicBtn?.addEventListener("click", () => { sfx("ui"); setMode("classic"); els.modeClassicBtn.blur?.(); });
els.modeStormBtn?.addEventListener("click", () => { sfx("ui"); setMode("storm"); els.modeStormBtn.blur?.(); });

/* SB-012 first-run feather hint. Keyboard W = lift + thrust (binary), so the
   natural "hold W to fly forward" climbs straight over ring 1 (SB-009 sim:
   min distance 4.3u, touch-perfect line hits in 1.15s). The hint teaches the
   feather technique ("tap W") during the very first run only; shown once per
   browser profile; hidden on first ring, after 6s, or on pause/run end.
   Coarse pointers never see it (stick steering has no W).
   SB-017: the seen-flag now lives in the meta schema (meta.hints.featherSeen,
   normalizeMeta-safe). meta.loadMeta() migrates the old SB-012 ad-hoc
   localStorage key ("skybound-feather-hint-seen-v1") into it on load. */
let featherHintOn = false, featherShownOnce = false;
function featherHintSeen() {
  return meta.hints?.featherSeen === true;
}
function showFeatherHint() {
  if (featherHintOn || featherShownOnce || featherHintSeen()) return;
  try { if (matchMedia("(pointer:coarse)").matches) return; } catch {}
  featherHintOn = true; featherShownOnce = true;
  els.featherHint?.classList.add("on");
}
function hideFeatherHint() {
  if (!featherHintOn) return;
  featherHintOn = false;
  els.featherHint?.classList.remove("on");
  if (!meta.hints || typeof meta.hints !== "object") meta.hints = { featherSeen: false };
  meta.hints.featherSeen = true;
  saveMeta(meta);
}

/* ---------------- SB-015 online: daily board + ghost replay ----------------
   net.js contract (docs/skybound-online.md): beginRun() on run start,
   recordGhostSample(dt, hero) per frame (records at 10 Hz internally),
   flushRun({score, seconds}) at game over (submits when a pilot name is set
   — seconds is bound-checked client-side but NOT sent, per SB-014 delta 2 —
   and posts the ghost), fetchLeaderboard() for the panel shown below,
   fetchGhost() at run start so the marker races alongside this run.
   Every call is wrapped: offline/backend/storage failures must produce zero
   console errors and never affect the run. */
let lastRunScore = 0, lastRunSeconds = 0, lastFlush = null;
let boardEntries = [], boardLoading = false;

function onlineSeed() {
  try { return online ? online.getSeed() : dailySeed(); } catch { return dailySeed(); }
}
function syncPilotNameInput() {
  if (els.pilotName) els.pilotName.value = online?.pilotName || "";
}
function hideGhostMarker() {
  ghostGroup.visible = false;
  lastGhostPose = null;
  if (els.ghostChip) els.ghostChip.hidden = true;
}
function updateGhostMarker(tSec) {
  if (!online || state !== "playing") { hideGhostMarker(); return; }
  let pose = null;
  try { pose = online.ghostAt(tSec); } catch { pose = null; }
  lastGhostPose = pose;
  if (!pose || pose.done) { hideGhostMarker(); lastGhostPose = pose; return; }
  ghostGroup.position.set(pose.x, pose.y, pose.z);
  ghostGroup.quaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);
  ghostGroup.visible = true;
  const name = ghostLabel || online.ghost?.name || "";
  if (els.ghostChip) {
    els.ghostChip.hidden = !name;
    if (name && els.ghostName) els.ghostName.textContent = name;
  }
}
async function refreshGhost() {
  if (!online) return null;
  try {
    const ghost = await online.fetchGhost();
    ghostLabel = ghost?.name || "";
    return ghost;
  } catch { ghostLabel = ""; return null; }
}
function renderLeaderboard(res, runScore) {
  const entries = Array.isArray(res?.entries) ? res.entries : [];
  boardEntries = entries;
  if (els.boardSeed) els.boardSeed.textContent = `seed ${res?.seed ?? onlineSeed()}`;
  if (els.board) {
    els.board.replaceChildren();
    const me = (online?.pilotName || "").toLowerCase();
    for (const e of entries.slice(0, 5)) {
      const li = document.createElement("li");
      if (me && e.name.toLowerCase() === me) li.className = "you";
      const rank = document.createElement("span"); rank.className = "b-rank"; rank.textContent = `#${e.rank}`;
      const nm = document.createElement("span"); nm.className = "b-name"; nm.textContent = e.name;
      const sc = document.createElement("span"); sc.className = "b-score"; sc.textContent = e.score.toLocaleString();
      li.append(rank, nm, sc);
      els.board.append(li);
    }
  }
  if (els.boardStatus) {
    if (!res?.ok) els.boardStatus.textContent = "Board unavailable right now — your run still counts locally. ✦";
    else if (entries.length === 0) els.boardStatus.textContent = "No scores yet today — be the first! ✦";
    else els.boardStatus.textContent = "";
  }
  if (els.yourRank) {
    const me = (online?.pilotName || "").toLowerCase();
    if (!me) {
      els.yourRank.hidden = false;
      els.yourRank.textContent = "Add a pilot name to claim your rank.";
    } else if (res?.ok) {
      const mine = entries.find((e) => e.name.toLowerCase() === me);
      if (mine) {
        els.yourRank.hidden = false;
        els.yourRank.textContent = `Your rank: #${mine.rank} · ${mine.score.toLocaleString()} pts`;
      } else if (entries.length >= 100) {
        els.yourRank.hidden = false;
        els.yourRank.textContent = "Your rank: outside today's top 100";
      } else {
        // Named but not on the board (e.g. score not yet posted / not a best):
        // rank this run against the fetched board.
        const above = entries.filter((e) => e.score > runScore).length;
        els.yourRank.hidden = false;
        els.yourRank.textContent = `Your rank: #${above + 1} · ${runScore.toLocaleString()} pts`;
      }
    } else {
      els.yourRank.hidden = true;
    }
  }
}
async function refreshLeaderboard(runScore = lastRunScore) {
  if (!online) {
    renderLeaderboard({ ok: false, entries: [], seed: onlineSeed() }, runScore);
    return null;
  }
  if (els.boardStatus) els.boardStatus.textContent = "Loading today's board…";
  boardLoading = true;
  let res = null;
  try { res = await online.fetchLeaderboard({ limit: 100 }); } catch { res = null; }
  boardLoading = false;
  // Fetch wide (top-100) so "your rank" is exact even outside the top-5 rows
  // the panel displays; net.js clamps the limit server-side anyway.
  renderLeaderboard(res, runScore);
  return res;
}
// Game-over settle: flushRun posts score (when named) + ghost first, then the
// board refresh so a just-posted score shows in its ranked place.
async function settleOnlineRun(runScore, runSeconds) {
  if (!online) return;
  try { lastFlush = await online.flushRun({ score: runScore, seconds: runSeconds }); }
  catch { lastFlush = null; }
  await refreshLeaderboard(runScore);
}
async function savePilotNameAndSubmit() {
  if (!online) {
    if (els.nameStatus) els.nameStatus.textContent = "Online unavailable — scores stay on this device.";
    return;
  }
  const cleaned = online.setPilotName(els.pilotName?.value || "");
  if (els.pilotName) els.pilotName.value = cleaned;
  if (!cleaned) {
    if (els.nameStatus) els.nameStatus.textContent = "Add a name to share your score.";
    return;
  }
  if (els.nameStatus) els.nameStatus.textContent = `Flying as ${cleaned}.`;
  if (state !== "over") return;
  // Claim this run's score under the new name (net.js dedupes by local best,
  // so re-saving after flushRun already posted is a no-op).
  try {
    const res = await online.submitRun({ score: lastRunScore, seconds: lastRunSeconds });
    if (res?.ok && els.nameStatus) {
      els.nameStatus.textContent = res.skipped ? `Saved as ${cleaned} — best already recorded.` : `Score posted as ${cleaned}! ✦`;
    } else if (res && !res.ok && res.reason !== "offline" && els.nameStatus) {
      els.nameStatus.textContent = res.message || "Score not recorded.";
    }
  } catch { /* offline: name is still remembered for next run */ }
  await refreshLeaderboard(lastRunScore);
}
els.saveNameBtn?.addEventListener("click", () => { savePilotNameAndSubmit(); els.saveNameBtn.blur?.(); });
els.pilotName?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); savePilotNameAndSubmit(); els.pilotName.blur?.(); }
});
syncPilotNameInput();

function resetRun() {
  world.reset(dailySeed());
  // Pooled world items persist across runs; clear our per-run score flags.
  for (const list of [world.rings, world.smashables, world.drones]) for (const it of list || []) delete it._scored;
  hero.reset(new THREE.Vector3(0, 14, 10));
  resetBossFight(); // SB-037: HUD/intensity/strike state for the fresh Warden
  score = 0; combo = 1; comboT = 0; timeLeft = modeDef().seconds;
  stats.rings = stats.smashes = stats.rescues = stats.nearMiss = 0;
  shake = 0; fovKick = 0; bank = 0; mxSmooth = 0;
  elapsed = 0; lastNearMiss = -1;
  frenzyStartScore = null; bonusShards = 0; missionsDone = 0;
  // SB-020 Storm Rush run state.
  stormHits = 0; stormNears = 0; stormFlashes = 0; lastHazard = null;
  hazardHitKeys.clear(); hazardNearKeys.clear();
  // SB-027 wave-5 wiring state: pursuer reactions, strike flashes, splashes.
  pursuerWarns = 0; pursuerHits = 0; pursuerDodges = 0;
  pursuerHitCd = 0; pursuerWarnCd = 0; rainSplashAcc = 0;
  pursuerWarnedAt.clear(); pursuerDodgeIds.clear(); seenHazardIds.clear();
  lastFlashAt = -1; lastFlashIntensity = 0;
  clearTimeout(pursuerWarnTimer);
  els.pursuerWarning?.classList.remove("on");
  startMission(0);
  snapCamera();
}
function clearTransientInput() {
  keys.clear();
  steer.mx = 0; steer.my = 0; steer.mz = 0; // SB-021: no stuck ramp across pause/run boundaries
  dashQueued = false;
  strikeQueued = false; // SB-037: no queued strike across pause/run boundaries
  releaseAimLock(); aim.x = 0; aim.y = 0; // SB-028: no stuck aim across pause/run boundaries
  touch.active = false; touch.id = null; touch.mx = 0; touch.my = 0; touch.brake = false; touch.climbT = 0;
  els.stick.classList.remove("on");
  els.dashBtn.classList.remove("pressed");
  els.brakeBtn.classList.remove("pressed");
  els.strikeBtn?.classList.remove("pressed");
}
function startRun() {
  if (photoMode) exitPhotoMode(); // SB-017: never carry photo state into a fresh run
  sfx("resume"); sound.resume();
  clearTransientInput();
  resetRun();
  // SB-015: fresh ghost recording for this run; fetch today's ghost to race.
  try { online?.beginRun(); } catch {}
  hideGhostMarker();
  void refreshGhost();
  if (els.onlinePanel) els.onlinePanel.hidden = true;
  setState("playing");
  els.overlay.classList.add("hidden");
  els.pauseOverlay.classList.add("hidden");
  els.playBtn.blur?.();
  popup("GO!", null, "great");
  showFeatherHint(); // SB-012: first-run only (localStorage flag), fine pointers only
}
function endRun() {
  if (photoMode) exitPhotoMode(); // SB-017
  if (state !== "playing") return;
  lastRunScore = score; lastRunSeconds = elapsed; // SB-015: snapshot for online settle
  hideFeatherHint(); // SB-012: first run is over either way — don't flash it next run
  clearTransientInput();
  disarmBoss(); // SB-037: HUD/intensity off as the results panel comes up
  const gained = shardsEarned(); // score/25, frenzy-window score ×2, + mission bonus shards (SB-006)
  meta.shards += gained;
  setModeBest(meta, mode, score); // SB-020: per-mode best (also keeps legacy meta.best in sync)
  try { addScore(meta, score, new Date().toISOString().slice(0, 10)); } catch { addScore(meta, score); }
  saveMeta(meta);
  try { hero.playVictory?.(); } catch {} // SB-024 x SB-027: arms-up pose behind the panel
  clearTimeout(pursuerWarnTimer);
  els.pursuerWarning?.classList.remove("on");
  setState("over");
  renderModeSelect(); // per-mode best labels / chip reflect the new record
  els.overlayTitle.textContent = "TIME UP!";
  els.overlayText.innerHTML = `${modeDef().label} · Score <b>${score}</b> · Best <b>${bestForMode()}</b><br>+${gained} shards banked. One more run?`;
  els.runStats.hidden = false;
  els.runStats.innerHTML =
    `Rings <b>${stats.rings}</b> · Smashes <b>${stats.smashes}</b> · Rescues <b>${stats.rescues}</b> · Near misses <b>${stats.nearMiss}</b><br>` +
    `Missions <b>${missionsDone}</b> · Mission shards <b>◆${bonusShards}</b>` +
    (frenzyStartScore !== null ? ` · Frenzy <b>×2</b> final 10s` : "") +
    (mode === "storm" ? `<br>Lightning hits <b>${stormHits}</b> · Bolts dodged <b>${stormNears}</b>` : "");
  els.shop.hidden = false;
  els.playBtn.textContent = "Fly again";
  els.toMenuBtn.hidden = false;
  // SB-015: show the daily leaderboard panel, then flush score+ghost and fill it.
  hideGhostMarker();
  if (els.onlinePanel) els.onlinePanel.hidden = false;
  syncPilotNameInput();
  if (els.board) els.board.replaceChildren();
  if (els.boardStatus) els.boardStatus.textContent = "Loading today's board…";
  if (els.yourRank) els.yourRank.hidden = true;
  void settleOnlineRun(lastRunScore, lastRunSeconds);
  els.overlay.classList.remove("hidden");
  renderShop();
  sfx("gameOver");
}
function pauseGame() {
  if (photoMode) exitPhotoMode(); // SB-017: blur/Start while framing closes photo first
  if (state !== "playing") return;
  hideFeatherHint();
  clearTransientInput();
  setState("paused");
  els.pauseOverlay.classList.remove("hidden");
  els.resumeBtn.blur?.();
}
function resumeGame() {
  if (photoMode) exitPhotoMode(); // SB-017
  if (state !== "paused") return;
  sound.resume();
  setState("playing");
  els.pauseOverlay.classList.add("hidden");
  clock.update(); // re-baseline: discard paused wall-time so the run doesn't jump
}
function togglePause() {
  if (state === "playing") pauseGame();
  else if (state === "paused") resumeGame();
}
function goMenu() {
  if (photoMode) exitPhotoMode(); // SB-017
  clearTransientInput();
  resetRun();
  setState("menu");
  els.pauseOverlay.classList.add("hidden");
  els.overlayTitle.textContent = "Fly, hero.";
  els.overlayText.innerHTML = modeDef().blurb;
  els.runStats.hidden = true;
  if (els.onlinePanel) els.onlinePanel.hidden = true; // SB-015: board lives on the game-over panel only
  hideGhostMarker();
  els.shop.hidden = false;
  els.playBtn.textContent = "Take off";
  els.toMenuBtn.hidden = true;
  els.overlay.classList.remove("hidden");
  renderModeSelect();
  renderShop();
}

els.playBtn.addEventListener("click", () => { sfx("ui"); startRun(); });
els.toMenuBtn.addEventListener("click", () => { sfx("ui"); goMenu(); });
els.resumeBtn.addEventListener("click", () => { sfx("ui"); resumeGame(); });
els.pauseRestartBtn.addEventListener("click", () => { sfx("ui"); startRun(); });
els.pauseMenuBtn.addEventListener("click", () => { sfx("ui"); goMenu(); });
els.pauseBtn.addEventListener("click", () => { sfx("ui"); togglePause(); els.pauseBtn.blur?.(); });
// SB-017 photo mode entry points (HUD button while playing; panel button while paused —
// the HUD sits under the pause overlay then, so it needs its own reachable button).
els.photoBtn?.addEventListener("click", () => { togglePhotoMode(); els.photoBtn.blur?.(); });
els.pausePhotoBtn?.addEventListener("click", () => { enterPhotoMode(); els.pausePhotoBtn.blur?.(); });
els.photoResumeBtn?.addEventListener("click", () => { sfx("ui"); exitPhotoMode(); els.photoResumeBtn.blur?.(); });
els.photoCaptureBtn?.addEventListener("click", () => { capturePhoto(); els.photoCaptureBtn.blur?.(); });
function setMuted(muted, persist = true) {
  meta.muted = !!muted;
  try { sound.setMuted(meta.muted); } catch {}
  if (persist) saveMeta(meta);
  if (els.muteBtn) els.muteBtn.textContent = meta.muted ? "🔇" : "🔊";
  if (settingsInputs.muted) settingsInputs.muted.checked = meta.muted;
}
function toggleMute() {
  sound.resume(); // SB-009: unmuting is a gesture — make sure the ctx is running
  setMuted(!meta.muted);
}
els.muteBtn.addEventListener("click", () => { toggleMute(); els.muteBtn.blur?.(); });
// SB-009: unlock audio on ANY first gesture (shop buys, menu taps on iOS where
// only some handlers called resume). Sound.resume() no-ops once running.
for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, () => sound.resume(), { capture: true });

/* ---------------- Scoring / combo / popups ---------------- */
const _proj = new THREE.Vector3();
function popup(text, pos, cls = "good") {
  if (!els.pops) return;
  while (els.pops.children.length >= 14) els.pops.firstChild.remove();
  const el = document.createElement("div");
  el.className = `pop ${cls}`;
  el.textContent = text;
  let x = innerWidth / 2, y = innerHeight * 0.35;
  if (pos) {
    _proj.copy(pos).project(camera);
    if (_proj.z < 1) { x = (_proj.x * 0.5 + 0.5) * innerWidth; y = (-_proj.y * 0.5 + 0.5) * innerHeight; }
  }
  el.style.left = `${x}px`; el.style.top = `${y}px`;
  els.pops.append(el);
  setTimeout(() => el.remove(), 1000);
}
/* SB-006 scoring ramp: design-doc base values (skybound-design.md) × a combo
   curve. Chain level `combo` (1..9) rises per ring/smash/rescue hit; effective
   multiplier = combo + 0.25·(combo−1) (×1→1, ×3→3.5, ×5→6, ×9→11) so chained
   hits ramp harder than the flat level suggests. Near-miss refreshes the 3.5s
   window WITHOUT raising the chain (else hugging towers farms ×9 forever).
   Wall hit still resets the chain (kind, per design doc). */
const SCORE = { rings: 100, smashes: 150, rescues: 300, nearMiss: 50 };
const COMBO_WINDOW = 3.5;
const comboMult = (c) => c + 0.25 * (c - 1);
function showCombo(pop = true) {
  els.combo.textContent = combo > 1 ? `×${combo} COMBO` : "";
  if (!pop) return;
  els.combo.classList.remove("pop-anim");
  void els.combo.offsetWidth; // restart CSS pop animation
  els.combo.classList.add("pop-anim");
}
function bumpCombo() {
  combo = Math.min(9, combo + 1);
  comboT = COMBO_WINDOW;
  showCombo();
  // SB-025 x SB-027: milestone burst at 3/5/7/9, anchored on the hero.
  if (combo === 3 || combo === 5 || combo === 7 || combo === 9) tryFx("comboBurst", hero.position, combo);
}
function refreshCombo() {
  comboT = COMBO_WINDOW;
  if (combo > 1) showCombo(false);
}
function addShake(a) { shake = Math.min(1, shake + a); }
function shardsEarned() {
  // Frenzy (SB-006): score gained in the final 10s counts double toward shards.
  const effective = frenzyStartScore === null ? score : frenzyStartScore + (score - frenzyStartScore) * 2;
  return Math.floor(effective / 25) + bonusShards;
}
function addHit(base, pos, colorHex, label, kind, n = 24, speed = 8, skipBurst = false, opts = {}) {
  const pts = Math.round(base * comboMult(combo));
  score += pts;
  if (kind) stats[kind] = (stats[kind] || 0) + 1;
  if (pos) {
    if (!skipBurst) { try { fx.burst(pos, colorHex, n, speed); } catch {} }
    popup(`${label} +${pts}`, pos, pts >= 300 ? "great" : "good");
  }
  if (opts.advanceChain === false) refreshCombo(); else bumpCombo();
  if (kind) recordMissionEvent(kind);
  return pts;
}

/* ---------------- Rotating 20s missions (SB-006) ----------------
   One active mission at a time; complete it early → next one starts at once,
   let the 20s window lapse → next one starts (missed). Rewards are bonus
   shards banked at run end (shardsEarned). Cycle escalates targets. */
const MISSION_WINDOW = 20;
const MISSION_CYCLE = [
  { kind: "rings", label: "Thread 3 rings", target: 3, reward: 15 },
  { kind: "smashes", label: "Smash 2 targets", target: 2, reward: 20 },
  { kind: "nearMiss", label: "Near-miss 2 towers", target: 2, reward: 10 },
  { kind: "rings", label: "Thread 4 rings", target: 4, reward: 20 },
  { kind: "rescues", label: "Rescue 1 drone", target: 1, reward: 25 },
  { kind: "smashes", label: "Smash 3 targets", target: 3, reward: 25 },
  { kind: "rings", label: "Thread 5 rings", target: 5, reward: 25 },
  { kind: "nearMiss", label: "Near-miss 3 towers", target: 3, reward: 15 },
];
function startMission(index) {
  missionIndex = index;
  const def = MISSION_CYCLE[index % MISSION_CYCLE.length];
  mission = { def, progress: 0, endsAt: elapsed + MISSION_WINDOW, done: false };
  updateMissionHUD(true);
}
function completeMission() {
  const { def } = mission;
  mission.done = true;
  missionsDone++;
  bonusShards += def.reward;
  popup(`MISSION ✓ +${def.reward}◆`, null, "great");
  sfx("pickup", 9);
  try { fx.burst(hero.position, 0xffd84d, 26, 9); } catch {}
  startMission(missionIndex + 1);
}
function recordMissionEvent(kind) {
  if (!mission || mission.done || mission.def.kind !== kind) return;
  mission.progress++;
  if (mission.progress >= mission.def.target) completeMission();
  else updateMissionHUD(true);
}
function tickMission() {
  if (!mission || mission.done) return;
  if (elapsed >= mission.endsAt) {
    popup("MISSION MISSED", null, "bad");
    startMission(missionIndex + 1);
  }
}
function updateMissionHUD(force = false) {
  if (!mission || !els.missionText) return;
  const left = Math.max(0, Math.ceil(mission.endsAt - elapsed));
  const text = `${mission.def.label} · ${Math.min(mission.progress, mission.def.target)}/${mission.def.target} · ${left}s`;
  if (force || hudCache.missionText !== text) { hudCache.missionText = text; els.missionText.textContent = text; }
  if (els.missionFill) els.missionFill.style.width = `${Math.min(100, (mission.progress / mission.def.target) * 100)}%`;
}
function itemPos(item) { return item?.pos || item?.mesh?.position || item?.position || null; }
function syncItem(item) {
  const p = itemPos(item);
  if (p && item.mesh && item.mesh.position !== p) item.mesh.position.copy(p);
  return p;
}

// SB-003 world pre-sets taken=true / state="rescued" before firing these, and
// world.update also runs in menu/over — so guard on our own _scored flag + state.
world.onRing = (ring) => {
  if (!ring || ring._scored || state !== "playing") return;
  ring._scored = true; ring.taken = true;
  const pos = itemPos(ring);
  const ringHex = (() => { try { return ring.mesh?.material?.color?.getHex?.() ?? 0x22d3ee; } catch { return 0x22d3ee; } })();
  if (ring.mesh) ring.mesh.visible = false;
  addHit(SCORE.rings, pos, ringHex, "RING", "rings", 26, 9);
  tryFx("ringShatter", pos, ringHex); // SB-025 x SB-027: torus fragments on pickup
  sfx("pickup", combo);
};
world.onSmash = (item) => {
  if (!item || item._scored || state !== "playing") return;
  item.taken = true; item._scored = true;
  const pos = itemPos(item);
  const useSmashFx = typeof fx.smashFX === "function"; // SB-004: burst+debris+shockwave+kick in one call
  addHit(SCORE.smashes, pos, 0xffb020, "SMASH", "smashes", 40, 12, useSmashFx);
  if (useSmashFx) { try { fx.smashFX(pos, 0xffb020); } catch {} }
  else { try { fx.shockwave?.(pos, 0xffb020); } catch {} try { fx.kick?.(0.35); } catch {} }
  addShake(0.35);
  sfx("smash");
};
world.onRescue = (d) => {
  if (!d || d._scored || state !== "playing") return;
  d.taken = true; d._scored = true;
  try { d.state = "rescued"; } catch {}
  const pos = itemPos(d);
  addHit(SCORE.rescues, pos, 0x7cfc9a, "RESCUED", "rescues", 30, 8);
  try { fx.shockwave?.(pos, 0x7cfc9a); } catch {}
  sfx("rescue");
};

hero.onEvent = (kind, data) => {
  if (state !== "playing") return; // game-over victory coasting must not score
  if (kind === "dash") {
    fovKick = 8;
    dashKick = 1; // SB-032: brief post-grade punch (suppressed under reduced motion)
    addShake(0.12);
    // SB-025 x SB-027: exact hero-space afterimages (dashKick's built-in copies
    // are camera-relative; with hero data available we prefer the real thing).
    if (typeof fx.dashAfterimages === "function") {
      tryFx("dashAfterimages", hero.position, hero.velocity);
      try { fx.kick?.(0.15); } catch {}
    } else if (typeof fx.dashKick === "function") { try { fx.dashKick(); } catch {} }
    else { try { fx.kick?.(0.15); } catch {} }
    sfx("dash");
  } else if (kind === "wallHit") {
    if (combo > 1) popup("WALL HIT · COMBO LOST", hero.position, "bad");
    combo = 1; comboT = 0;
    addShake(0.55);
    try { fx.kick?.(0.5); } catch {}
    sfx("smash");
  } else if (kind === "nearMiss") {
    if (elapsed - lastNearMiss < 0.3) return; // throttle sfx/popup spam, scoring follows hero's edge events
    lastNearMiss = elapsed;
    const pos = data?.pos || itemPos(data) || hero.position;
    // SB-006: near-miss pays and refreshes the combo window but does not raise
    // the chain (anti-farm); hero's own 1.4s probe cooldown + the 0.3s throttle
    // above bound its rate.
    addHit(SCORE.nearMiss, pos, 0xffffff, "NEAR MISS", "nearMiss", 10, 6, false, { advanceChain: false });
    if (typeof sound.nearMiss === "function") sfx("nearMiss"); else sfx("pickup", combo);
  }
};

/* ---------------- Input: keyboard + pointer-lock aim + touch stick + gamepad ---------------- */
const keys = new Set();
let dashQueued = false;
const touch = { active: false, id: null, ox: 0, oy: 0, mx: 0, my: 0, brake: false, climbT: 0 };
const STICK_R = 52;

/* SB-028 pointer-lock mouse aim. Clicking the canvas while flying captures the
   pointer; mouse deltas feed a self-centring virtual stick (aim.x/aim.y) that
   adds to the keyboard stick. Esc releases (the browser owns that), and the HUD
   chip mirrors the state. Sensitivity setting scales the deltas. */
const aim = { x: 0, y: 0 };
const MOUSE_SENS = 0.0045;   // stick units per pixel at sensitivity 1
const AIM_DECAY = 2.4;       // 1/s return to centre when the mouse stops
let pointerLocked = false;
const aimChip = document.createElement("div");
aimChip.className = "chip aim-chip";
aimChip.id = "aim-chip";
aimChip.hidden = true;
// Top-left corner: the centred HUD row wraps under the mission chip on narrow
// screens, so the aim state gets its own fixed spot (no CSS edit needed).
aimChip.style.position = "fixed";
aimChip.style.left = "max(12px, env(safe-area-inset-left))";
aimChip.style.top = "max(12px, env(safe-area-inset-top))";
aimChip.style.pointerEvents = "none";
aimChip.style.zIndex = "6";
aimChip.style.opacity = "0.92";
document.body.append(aimChip);
let aimChipText = "";
const finePointer = (() => { try { return matchMedia("(pointer:fine)").matches; } catch { return true; } })();
function syncAimChip() {
  const show = finePointer && state === "playing" && !photoMode && !touch.active;
  aimChip.hidden = !show;
  const text = pointerLocked ? "🎯 MOUSE AIM · ESC" : "🖱 CLICK TO AIM";
  if (aimChipText !== text) { aimChipText = text; aimChip.textContent = text; }
}
function requestAimLock() {
  if (pointerLocked || photoMode) return;
  try { const p = canvas.requestPointerLock?.(); p?.catch?.(() => {}); } catch {}
}
document.addEventListener("pointerlockchange", () => {
  pointerLocked = document.pointerLockElement === canvas;
  aim.x = 0; aim.y = 0;
  document.body.classList.toggle("mouse-aim", pointerLocked);
  syncAimChip();
});
document.addEventListener("pointerlockerror", () => { pointerLocked = false; syncAimChip(); });
addEventListener("mousemove", (e) => {
  if (!pointerLocked) return;
  const s = MOUSE_SENS * applied.sensitivity;
  aim.x = THREE.MathUtils.clamp(aim.x + e.movementX * s, -1, 1);
  aim.y = THREE.MathUtils.clamp(aim.y - e.movementY * s, -1, 1);
});
function releaseAimLock() {
  try { if (document.pointerLockElement) document.exitPointerLock(); } catch {}
}
// Keep the on-screen control hint truthful for the v3 scheme (the line itself
// is static HTML owned by SB-001; the copy ships with the input code here).
{
  const hint = document.querySelector(".hint");
  if (hint) hint.textContent = "Auto-cruise · W/↑ throttle up · S/↓ brake · A/D or ←/→ turn · mouse aim: click · SPACE dash · J strike · P pause · F photo";
  const note = document.querySelector("#overlay .controls-note");
  if (note) note.innerHTML = "Auto-cruise flies forward · W/↑ throttle up · S/↓ brake · A/D or ←/→ turn · mouse aim: click canvas, Esc releases · SPACE/SHIFT dash · J / click / pad X strike<br>P pause · F photo mode · Touch: left thumb steers, double-tap climbs · right buttons strike/dash/brake · gamepad stick matches";
}

addEventListener("keydown", (e) => {
  // SB-027: the settings panel owns the keyboard while it is open (Esc closes).
  if (settingsOpen) { if (!e.repeat && e.code === "Escape") closeSettings(); return; }
  // SB-015: typing a pilot name must not steer the hero or trigger Enter-to-start.
  if (e.target?.closest?.("input, textarea, select")) return;
  const code = e.code;
  // SB-017 photo mode keys: F/Esc/P/Enter resume; arrows orbit, +/- zoom.
  if (photoMode) {
    if (!e.repeat && (code === "KeyF" || code === "Escape" || code === "KeyP" || code === "Enter")) { exitPhotoMode(); return; }
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(code)) e.preventDefault();
    photoKeyOrbit(code);
    return;
  }
  if (!e.repeat && code === "KeyF") { enterPhotoMode(); return; }
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code) && state === "playing") e.preventDefault();
  if (code === "Space" || code === "ShiftLeft" || code === "ShiftRight") {
    if (!e.repeat && state === "playing") dashQueued = true;
  }
  // SB-037: J is the strike key (the boss fight's attack input).
  if (code === "KeyJ") {
    if (!e.repeat && state === "playing") strikeQueued = true;
  }
  if (!e.repeat && (code === "KeyP" || code === "Escape")) {
    if (code === "Escape" && pointerLocked) return; // SB-028: Esc releases aim first, doesn't pause
    togglePause(); return;
  }
  if (!e.repeat && code === "KeyM") toggleMute();
  if (!e.repeat && code === "Enter" && (state === "menu" || state === "over")) { startRun(); return; }
  keys.add(code);
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => { clearTransientInput(); if (state === "playing") pauseGame(); });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { clearTransientInput(); if (state === "playing") pauseGame(); }
});

// Floating joystick: any touch press on the left ~55% of the canvas while
// playing steers. SB-028: mouse presses engage pointer-lock aim instead, and a
// double-tap on the stick half fires a climb pulse.
let lastTapAt = 0, lastTapX = 0, lastTapY = 0;
canvas.addEventListener("pointerdown", (e) => {
  sound.resume();
  if (photoMode) { photoPointerDown(e); return; } // SB-017: drag orbits (mouse + touch)
  if (state !== "playing" || touch.active) return;
  if (e.pointerType === "mouse") {
    // SB-037: once aim is locked, left-click is the alternate strike input;
    // before that the click's job is capturing the pointer.
    if (e.button === 0 && pointerLocked && state === "playing") strikeQueued = true;
    else requestAimLock();
    return;
  }
  if (e.clientX > innerWidth * 0.55) return; // right thumb owns dash/brake buttons
  const now = performance.now();
  if (now - lastTapAt < 320 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 90) touch.climbT = 0.75;
  lastTapAt = now; lastTapX = e.clientX; lastTapY = e.clientY;
  touch.active = true; touch.id = e.pointerId;
  touch.ox = e.clientX; touch.oy = e.clientY;
  touch.mx = 0; touch.my = 0;
  if (e.pointerType === "touch" || e.pointerType === "pen") document.body.classList.add("touch");
  els.stick.classList.add("on");
  els.stick.style.transform = `translate(${touch.ox - 57}px, ${touch.oy - 57}px)`;
  els.stickKnob.style.transform = "translate(-50%,-50%)";
  try { canvas.setPointerCapture(e.pointerId); } catch {}
});
canvas.addEventListener("pointermove", (e) => {
  if (photoMode) { photoPointerMove(e); return; } // SB-017
  if (!touch.active || e.pointerId !== touch.id) return;
  let dx = e.clientX - touch.ox, dy = e.clientY - touch.oy;
  const len = Math.hypot(dx, dy);
  if (len > STICK_R) { dx = dx / len * STICK_R; dy = dy / len * STICK_R; }
  touch.mx = dx / STICK_R;
  touch.my = -dy / STICK_R;
  els.stickKnob.style.transform = `translate(-50%,-50%) translate(${dx}px,${dy}px)`;
});
function endStick(e) {
  if (photoMode) { photoPointerUp(e); return; } // SB-017
  if (e.pointerId !== touch.id) return;
  touch.active = false; touch.id = null; touch.mx = 0; touch.my = 0;
  els.stick.classList.remove("on");
}
canvas.addEventListener("pointerup", endStick);
canvas.addEventListener("pointercancel", endStick);

function bindHoldButton(el, onDown, onUp) {
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault(); e.stopPropagation();
    document.body.classList.add("touch");
    sound.resume();
    el.classList.add("pressed");
    onDown();
  });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) {
    el.addEventListener(ev, (e) => { e.stopPropagation(); el.classList.remove("pressed"); onUp?.(); });
  }
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}
bindHoldButton(els.dashBtn, () => { if (state === "playing" && !photoMode) dashQueued = true; }); // SB-017: frozen in photo
bindHoldButton(els.brakeBtn, () => { touch.brake = true; }, () => { touch.brake = false; });
// SB-037: touch STRIKE button (queued like J; the hero owns the commitment).
if (els.strikeBtn) bindHoldButton(els.strikeBtn, () => { if (state === "playing" && !photoMode) strikeQueued = true; });

// Gamepad: the left stick is the same control as WASD/arrows (up = climb +
// cruise, down = dive + brake), A/X dashes, B/LT brakes, RT overrides the
// brake, Start pauses. No separate thrust button is needed: cruise is baseline.
const padPrev = [];
function pollGamepadEdges() {
  let pad = null;
  try { for (const p of navigator.getGamepads?.() || []) if (p && p.connected) { pad = p; break; } } catch {}
  if (!pad) return null;
  const pressed = (i) => !!(pad.buttons[i]?.pressed || pad.buttons[i]?.value > 0.3);
  const edge = (i) => { const on = pressed(i); const was = !!padPrev[i]; padPrev[i] = on; return on && !was; };
  if (edge(9) || edge(8)) togglePause();
  if ((edge(0) || edge(3)) && state === "playing") dashQueued = true;
  if (edge(2) && state === "playing") strikeQueued = true; // SB-037: X strikes
  return pad;
}
const PAD_DEADZONE = 0.12;
function padAxis(pad, i) {
  const v = pad?.axes?.[i] || 0;
  const a = Math.abs(v);
  if (a <= PAD_DEADZONE) return 0;
  // Rescale past the deadzone so the stick stays continuous: no jitter at
  // rest, no jump when it leaves the deadzone.
  return Math.sign(v) * Math.min(1, (a - PAD_DEADZONE) / (1 - PAD_DEADZONE));
}
// SB-009: reused input object (hero.update reads it synchronously) instead of
// one fresh object literal per frame. SB-021: mz is the canonical forward axis
// (+1 cruise, -1 brake); hero.js consumes the thrust/brake booleans derived
// from it, so every source produces the identical canonical input.
const _input = { mx: 0, my: 0, mz: 0, throttle: 0, thrust: false, dash: false, brake: false };
// SB-021: one linear ramp for every source. A neutral->full steer swing takes
// TURN seconds (120-150ms feel window), so a tap is a nudge and a hold reaches
// full authority; the forward axis uses ACCEL forward and DRAG into the brake.
function rampTo(cur, target, step) {
  return cur + Math.max(-step, Math.min(step, target - cur));
}
function readInput(dt = 0) {
  const pad = pollGamepadEdges();
  const d = Math.max(0, dt);

  // SB-028: mouse aim is a self-centring stick: flick to turn, release to level.
  if (pointerLocked) { const dec = Math.exp(-AIM_DECAY * d); aim.x *= dec; aim.y *= dec; }

  // ---- raw target: screen/camera-relative steer (right = +mx turn, up = +my climb) ----
  // WASD and arrows are EXACT aliases: each direction checks both key sets in
  // the same expression, so W≡↑, S≡↓, A≡←, D≡→ by construction.
  const held = (...codes) => codes.some((c) => keys.has(c));
  let tx = (held("KeyD", "ArrowRight") ? 1 : 0) - (held("KeyA", "ArrowLeft") ? 1 : 0);
  let ty = (held("KeyW", "ArrowUp") ? 1 : 0) - (held("KeyS", "ArrowDown") ? 1 : 0);
  if (touch.active) { tx = touch.mx; ty = touch.my; } // absolute stick replaces the digital sum
  if (touch.climbT > 0) { touch.climbT = Math.max(0, touch.climbT - d); ty = Math.max(ty, 1); } // SB-028 double-tap climbs
  tx = THREE.MathUtils.clamp(tx + aim.x + padAxis(pad, 0), -1, 1);
  ty = THREE.MathUtils.clamp(ty + aim.y - padAxis(pad, 1), -1, 1);

  // ---- brake axis [0,1]: S/↓ (or any stick pulled down), BRK, pad B/LT ----
  let brakeAxis = Math.max(0, -ty);
  if (held("KeyS", "ArrowDown")) brakeAxis = Math.max(brakeAxis, 1);
  if (touch.brake) brakeAxis = Math.max(brakeAxis, 1);
  const padBrake = Math.max(pad?.buttons[1]?.value || 0, pad?.buttons[6]?.value || 0);
  if (pad?.buttons[1]?.pressed) brakeAxis = Math.max(brakeAxis, 1);
  brakeAxis = Math.max(brakeAxis, padBrake);
  const padThrottle = (pad?.buttons[7]?.value || 0) > 0.25;
  if (padThrottle) brakeAxis = 0; // RT powers out of a brake

  // ---- canonical ramp + cap ----
  const turnStep = d / TURN;
  // Brake-first: while braking, the downward steer fades out so S/↓ stops you
  // instead of power-diving into the street (hover assist then settles y).
  // SB-026 x SB-027: sensitivity scales every steer source; invert Y flips the
  // steer axis only (the brake axis stays physical: down still brakes).
  const sens = applied.sensitivity;
  const steerYRaw = applied.invertY ? -ty : ty;
  const steerY = THREE.MathUtils.clamp(steerYRaw * sens, -1, 1) * (1 - brakeAxis);
  steer.mx = rampTo(steer.mx, THREE.MathUtils.clamp(tx * sens, -1, 1), turnStep);
  steer.my = rampTo(steer.my, steerY, turnStep);
  const mag = Math.hypot(steer.mx, steer.my);
  if (mag > MAX_SPEED) { steer.mx *= MAX_SPEED / mag; steer.my *= MAX_SPEED / mag; }
  // Forward axis: 0 brake = MAX_SPEED cruise, 0.5 = neutral, 1 = full brake (-1).
  // SB-028: W/↑ (or RT) is throttle-up past cruise; S/↓ brakes as before.
  let mzTarget = MAX_SPEED - (MAX_SPEED + 1) * brakeAxis;
  if (held("KeyW", "ArrowUp") || padThrottle) mzTarget = Math.min(MAX_THROTTLE, mzTarget + THROTTLE_BOOST);
  steer.mz = rampTo(steer.mz, mzTarget, d * (mzTarget > steer.mz ? ACCEL : DRAG));

  _input.mx = steer.mx;
  _input.my = steer.my;
  _input.mz = steer.mz;
  _input.throttle = steer.mz; // SB-028: true throttle axis for the flight spring
  _input.thrust = steer.mz > 0.02; // auto-forward cruise baseline: true unless braking
  _input.brake = steer.mz < -0.02;
  _input.dash = dashQueued;
  return _input;
}

/* ---------------- Camera v3: spring chase + bank + FOV + collision ----------------
   SB-028. The chase spring runs on the hero's horizontal heading with full-vector
   velocity feed-forward (no steady-state lag), looks ahead along hero.forward,
   banks with the measured turn rate, widens FOV with speed (bounded), and is
   collision-free: every frame the hero->camera segment is sampled against
   world.collideSphere and the camera pulls in before the first tower. */
const camPos = new THREE.Vector3(0, 18, 22);
const camVel = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _look = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _camProbe = new THREE.Vector3();
const _camAnchor = new THREE.Vector3();
const _camNormal = new THREE.Vector3();
const CAM_K = 20, CAM_DAMP = 8;      // spring stiffness / damping
const CAM_RADIUS = 0.9;              // clearance sphere used for the pull-in
const CAM_MIN_DIST = 2.6;            // closest the camera may be dragged in
const CAM_STEPS = 9;                // samples along the hero->camera segment
const CAM_BASE_FOV = 2;              // flight framing offset on top of the FOV setting
const CAM_SPEED_FOV = 14;            // max speed kick
const FOV_MIN = 48, FOV_MAX = 98;    // hard bounds: the kick can never run away
let prevCamYaw = 0, camTurnRate = 0;
let camPullIns = 0, camSafetyPushes = 0; // QA counters (window.__skybound.getCameraAudit)
let qaCamAudit = false, qaCamTowerHits = 0, qaCamFrames = 0, qaCamMaxPush = 0;

function snapCamera() {
  _camFwd.set(hero.forward.x, 0, hero.forward.z);
  if (_camFwd.lengthSq() < 1e-6) _camFwd.set(0, 0, -1);
  _camFwd.normalize();
  camPos.copy(hero.position).addScaledVector(_camFwd, -11);
  camPos.y = hero.position.y + 4.5;
  camVel.set(0, 0, 0);
  camera.position.copy(camPos);
  prevCamYaw = Math.atan2(-hero.forward.x, -hero.forward.z);
  camTurnRate = 0;
}
// Pull the camera in along the hero->camera segment before it enters a tower.
function cameraCollision(anchor, target) {
  _camDir.copy(target).sub(anchor);
  const dist = _camDir.length();
  if (dist < 1e-4) return;
  _camDir.divideScalar(dist);
  let blockedAt = dist;
  for (let i = 1; i <= CAM_STEPS; i++) {
    const f = (i / CAM_STEPS) * dist;
    _camProbe.copy(anchor).addScaledVector(_camDir, f);
    if (world.collideSphere(_camProbe, CAM_RADIUS, _camNormal) && Math.abs(_camNormal.y) < 0.7) {
      blockedAt = f; break;
    }
  }
  if (blockedAt < dist) {
    camPullIns++;
    target.copy(anchor).addScaledVector(_camDir, Math.max(CAM_MIN_DIST, blockedAt - 1.0));
  }
}
function updateCamera(dt) {
  const speed = hero.velocity.length();
  const speedN = Math.min(1, speed / 50);
  const dist = 10.5 + speedN * 4;
  const height = 4.2 + speedN * 1.4;
  // Chase the horizontal heading: a steep climb must not drag the camera into
  // the street, so the offset uses forward flattened on Y.
  _camFwd.set(hero.forward.x, 0, hero.forward.z);
  if (_camFwd.lengthSq() < 1e-6) _camFwd.set(0, 0, -1);
  _camFwd.normalize();
  // Anchor behind the heading + above the hero; velocity feed-forward cancels
  // the spring's steady-state lag on every axis (SB-009 did z only).
  _desired.copy(hero.position).addScaledVector(_camFwd, -dist);
  _desired.y = Math.max(2.4, hero.position.y + height);
  _desired.addScaledVector(hero.velocity, (CAM_DAMP / CAM_K) * 0.55);
  camVel.x += ((_desired.x - camPos.x) * CAM_K - camVel.x * CAM_DAMP) * dt;
  camVel.y += ((_desired.y - camPos.y) * CAM_K - camVel.y * CAM_DAMP) * dt;
  camVel.z += ((_desired.z - camPos.z) * CAM_K - camVel.z * CAM_DAMP) * dt;
  camPos.addScaledVector(camVel, dt);
  if (camPos.y < 1.6) camPos.y = 1.6;
  // Tower-safe pull-in (raycast-less: sphere samples along the segment).
  _camAnchor.copy(hero.position); _camAnchor.y += 1.4;
  cameraCollision(_camAnchor, camPos);
  // Last-resort push if the anchor itself was blocked (hugging a wall): keep
  // the camera out of geometry no matter what.
  _camProbe.copy(camPos);
  if (world.collideSphere(_camProbe, 0.5, _camNormal)) {
    if (Math.abs(_camNormal.y) < 0.7) {
      if (_camProbe.distanceToSquared(camPos) > 1e-6) camSafetyPushes++;
      camPos.copy(_camProbe);
    } else if (_camProbe.y > camPos.y) camPos.y = _camProbe.y;
  }
  // QA audit: prove every frame the camera is not inside a tower.
  if (qaCamAudit) {
    qaCamFrames++;
    _camProbe.copy(camPos);
    if (world.collideSphere(_camProbe, 0.3, _camNormal) && Math.abs(_camNormal.y) < 0.7) {
      qaCamTowerHits++;
      qaCamMaxPush = Math.max(qaCamMaxPush, _camProbe.distanceTo(camPos));
    }
  }

  camera.position.copy(camPos);
  if (shake > 0.01) {
    camera.position.x += (Math.random() - 0.5) * shake * 0.9;
    camera.position.y += (Math.random() - 0.5) * shake * 0.9;
  }
  // Look ahead along the nose (plus a dash of velocity): read where you're going.
  _look.copy(hero.position).addScaledVector(hero.forward, 7).addScaledVector(hero.velocity, 0.12);
  _look.y += 1.1;
  camera.lookAt(_look);
  // Bank into the turn: measured yaw rate (heading change), smoothed, so the
  // horizon tilts with the actual turn instead of raw key state.
  const yawNow = Math.atan2(-hero.forward.x, -hero.forward.z);
  let dy = yawNow - prevCamYaw;
  if (dy > Math.PI) dy -= Math.PI * 2; else if (dy < -Math.PI) dy += Math.PI * 2;
  prevCamYaw = yawNow;
  if (dt > 0) camTurnRate += (dy / dt - camTurnRate) * (1 - Math.exp(-6 * dt));
  mxSmooth += (readMx - mxSmooth) * (1 - Math.exp(-8 * dt));
  const bankTarget = THREE.MathUtils.clamp(camTurnRate * 0.16 - mxSmooth * 0.05, -0.3, 0.3);
  bank += (bankTarget - bank) * (1 - Math.exp(-6 * dt));
  camera.rotateZ(bank);
  // Subtle handheld drift at speed (deterministic sines, reduced-motion aware).
  const drift = applied.reducedMotion ? 0 : speedN * 0.012;
  if (drift > 0.001) {
    const tt = performance.now() * 0.001;
    camera.rotateX(Math.sin(tt * 7.3) * Math.sin(tt * 3.1) * drift);
    camera.rotateY(Math.sin(tt * 5.7 + 1.3) * Math.sin(tt * 2.9) * drift * 0.8);
  }

  fovKick = THREE.MathUtils.clamp(fovKick, -6, 10) * Math.exp(-3 * dt);
  const targetFov = THREE.MathUtils.clamp(baseFov + CAM_BASE_FOV + speedN * CAM_SPEED_FOV + fovKick, FOV_MIN, FOV_MAX);
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-8 * dt));
    camera.updateProjectionMatrix();
  }
  shake *= Math.exp(-5 * dt);
}
let readMx = 0;

/* ---------------- SB-017 photo mode ----------------
   F key / 📷 HUD button (playing) / 📷 panel button (paused) freezes the sim
   and detaches the camera for a free orbit around the hero. Drag (mouse and
   touch pointers) orbits, wheel / pinch / +/- zoom, arrows orbit too.
   Capture downloads a PNG. Resume restores the chase camera EXACTLY: the
   pre-photo spring position/velocity, camera transform/FOV, bank/shake all
   snap back from the snapshot taken on entry, then normal chase resumes.
   PNG strategy: render-on-demand, NOT preserveDrawingBuffer. The renderer
   above keeps preserveDrawingBuffer:false, so there is zero steady-state
   cost (no retained back-buffer copy, important on mobile GPUs); capture
   does one fresh synchronous render and calls toBlob/toDataURL in the same
   task, before compositing clears the buffer — reliable, cost = 1 frame. */
let photoMode = false;
let photoReturnState = null; // "playing" | "paused" — where resume returns to
const photoTarget = new THREE.Vector3();
const _photoTmp = new THREE.Vector3();
let photoTheta = 0, photoPhi = 1.1, photoRadius = 14;
const PHOTOPhi_MIN = 0.18, PHOTO_PHI_MAX = 1.48, PHOTO_R_MIN = 3, PHOTO_R_MAX = 60;
const _savedCamPos = new THREE.Vector3(), _savedCamVel = new THREE.Vector3(), _savedCamQuat = new THREE.Quaternion();
let _savedFov = 62, _savedMxSmooth = 0, _savedBank = 0, _savedShake = 0, _savedFovKick = 0, _savedReadMx = 0;
const photoPointers = new Map();
let photoPinchDist0 = 0, photoPinchRadius0 = 0;

function enterPhotoMode() {
  if (photoMode) return;
  if (state !== "playing" && state !== "paused") return; // play or pause only
  photoReturnState = state;
  clearTransientInput(); // no stuck keys/dash/stick while frozen
  // Snapshot the chase camera exactly for restore on resume.
  _savedCamPos.copy(camPos); _savedCamVel.copy(camVel); _savedCamQuat.copy(camera.quaternion);
  _savedFov = camera.fov; _savedMxSmooth = mxSmooth; _savedBank = bank;
  _savedShake = shake; _savedFovKick = fovKick; _savedReadMx = readMx;
  // Orbit starts from wherever the chase camera currently sits.
  photoTarget.copy(hero.position); photoTarget.y += 0.8;
  _photoTmp.copy(camera.position).sub(photoTarget);
  const len = _photoTmp.length() || 12;
  photoRadius = THREE.MathUtils.clamp(len, 4, 45);
  photoPhi = THREE.MathUtils.clamp(Math.acos(THREE.MathUtils.clamp(_photoTmp.y / len, -1, 1)), PHOTOPhi_MIN, PHOTO_PHI_MAX);
  photoTheta = Math.atan2(_photoTmp.x, _photoTmp.z);
  photoPointers.clear(); photoPinchDist0 = 0;
  photoMode = true;
  document.body.classList.add("photo-mode");
  canvas.classList.add("photo-orbit");
  els.pauseOverlay?.classList.add("hidden"); // remembered via photoReturnState
  updatePhotoCamera();
  sfx("ui");
}
function exitPhotoMode() {
  if (!photoMode) return;
  photoMode = false;
  document.body.classList.remove("photo-mode");
  canvas.classList.remove("photo-orbit");
  photoPointers.clear(); photoPinchDist0 = 0;
  // Restore the chase camera exactly as it was on entry.
  camPos.copy(_savedCamPos); camVel.copy(_savedCamVel);
  mxSmooth = _savedMxSmooth; bank = _savedBank; readMx = _savedReadMx;
  shake = _savedShake; fovKick = _savedFovKick;
  camera.position.copy(_savedCamPos);
  camera.quaternion.copy(_savedCamQuat);
  if (camera.fov !== _savedFov) { camera.fov = _savedFov; camera.updateProjectionMatrix(); }
  if (photoReturnState === "paused") els.pauseOverlay?.classList.remove("hidden");
  photoReturnState = null;
  clock.update(); // re-baseline: frozen wall-time must not jump the run (like resumeGame)
  sfx("ui");
}
function togglePhotoMode() {
  if (photoMode) exitPhotoMode(); else enterPhotoMode();
}
function updatePhotoCamera() {
  const sp = Math.sin(photoPhi);
  _desired.set(
    photoTarget.x + photoRadius * sp * Math.sin(photoTheta),
    Math.max(0.9, photoTarget.y + photoRadius * Math.cos(photoPhi)),
    photoTarget.z + photoRadius * sp * Math.cos(photoTheta),
  );
  camera.position.copy(_desired);
  camera.lookAt(photoTarget);
  if (Math.abs(camera.fov - 55) > 0.01) { camera.fov = 55; camera.updateProjectionMatrix(); }
}
function photoKeyOrbit(code) {
  const step = 0.14;
  if (code === "ArrowLeft" || code === "KeyA") photoTheta += step;
  else if (code === "ArrowRight" || code === "KeyD") photoTheta -= step;
  else if (code === "ArrowUp" || code === "KeyW") photoPhi = Math.max(PHOTOPhi_MIN, photoPhi - step);
  else if (code === "ArrowDown" || code === "KeyS") photoPhi = Math.min(PHOTO_PHI_MAX, photoPhi + step);
  else if (code === "Equal" || code === "NumpadAdd") photoRadius = Math.max(PHOTO_R_MIN, photoRadius * 0.88);
  else if (code === "Minus" || code === "NumpadSubtract") photoRadius = Math.min(PHOTO_R_MAX, photoRadius * 1.14);
}
// SB-020 follow-up (from SB-017): gamepad in photo mode. Right stick orbits,
// triggers zoom, Start/B resumes. Polled only while photo mode is open, so it
// never disturbs the normal pad edge state used for pause/dash.
function pollPhotoGamepad(dt) {
  let pad = null;
  try { for (const p of navigator.getGamepads?.() || []) if (p && p.connected) { pad = p; break; } } catch {}
  if (!pad) return;
  const rx = padAxis(pad, 2), ry = padAxis(pad, 3);
  if (rx) photoTheta -= rx * 2.6 * dt;
  if (ry) photoPhi = THREE.MathUtils.clamp(photoPhi + ry * 1.8 * dt, PHOTOPhi_MIN, PHOTO_PHI_MAX);
  const rt = pad?.buttons?.[7]?.value || 0, lt = pad?.buttons?.[6]?.value || 0;
  if (rt > 0.05) photoRadius = THREE.MathUtils.clamp(photoRadius * Math.exp(-rt * 1.9 * dt), PHOTO_R_MIN, PHOTO_R_MAX);
  if (lt > 0.05) photoRadius = THREE.MathUtils.clamp(photoRadius * Math.exp(lt * 1.9 * dt), PHOTO_R_MIN, PHOTO_R_MAX);
  const pressed = (i) => !!(pad.buttons[i]?.pressed || pad.buttons[i]?.value > 0.3);
  const edge = (i) => { const on = pressed(i); const was = !!padPrev[i]; padPrev[i] = on; return on && !was; };
  if (edge(9) || edge(1)) exitPhotoMode(); // Start / B resume
}
function photoPointerDown(e) {
  photoPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (photoPointers.size === 2) {
    const pts = [...photoPointers.values()];
    photoPinchDist0 = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    photoPinchRadius0 = photoRadius;
  }
  try { canvas.setPointerCapture(e.pointerId); } catch {}
}
function photoPointerMove(e) {
  const prev = photoPointers.get(e.pointerId);
  if (!prev) return;
  const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
  prev.x = e.clientX; prev.y = e.clientY;
  if (photoPointers.size === 1) {
    photoTheta -= dx * 0.005;
    photoPhi = THREE.MathUtils.clamp(photoPhi - dy * 0.005, PHOTOPhi_MIN, PHOTO_PHI_MAX);
  } else if (photoPointers.size === 2 && photoPinchDist0 > 0) {
    const pts = [...photoPointers.values()];
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (dist > 0) photoRadius = THREE.MathUtils.clamp(photoPinchRadius0 * (photoPinchDist0 / dist), PHOTO_R_MIN, PHOTO_R_MAX);
  }
}
function photoPointerUp(e) {
  photoPointers.delete(e.pointerId);
  if (photoPointers.size < 2) photoPinchDist0 = 0;
}
canvas.addEventListener("wheel", (e) => {
  if (!photoMode) return;
  e.preventDefault();
  photoRadius = THREE.MathUtils.clamp(photoRadius * Math.exp(e.deltaY * 0.0012), PHOTO_R_MIN, PHOTO_R_MAX);
}, { passive: false });
function capturePhotoBlob() {
  // SB-033: render through the composer (bloom/grade included in the PNG);
  // renderFrame falls back to the direct renderer when post is unavailable.
  renderFrame(0);
  return new Promise((resolve) => { try { canvas.toBlob((b) => resolve(b), "image/png"); } catch { resolve(null); } });
}
function capturePhotoDataUrl() {
  renderFrame(0); // SB-033: same composer path as the downloaded PNG
  try { return canvas.toDataURL("image/png"); } catch { return null; }
}
async function capturePhoto() {
  if (!photoMode) return false;
  if (els.photoFlash) {
    els.photoFlash.classList.add("go");
    setTimeout(() => els.photoFlash?.classList.remove("go"), 70);
  }
  sfx("ui");
  const blob = await capturePhotoBlob();
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `skybound-photo-${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 5000);
  return true;
}

/* ---------------- SB-020 Storm Rush: lightning hazards ----------------
   world.hazards is SB-019's contract (docs/backlog/items/SB-019.md):
   [{ pos: THREE.Vector3, radius, ttl, id }], populated/pruned by world.update.
   This branch also runs standalone (world has no hazards), so every read is
   `world.hazards || []` and every field is validated here. Reactions are
   keyed by id+rounded position per kind so a recreated or id-recycled record
   can never double-pay within a run. Classic ignores hazards entirely. */
const STORM_HIT_PENALTY = 50;   // small score penalty on a strike hit
const STORM_NEAR_BONUS = 100;   // reward for skimming a bolt (< radius*2)
const STORM_HIT_RADIUS = 5;     // fallback when a hazard omits radius
const seenHazardIds = new Set(); // SB-027: one lightning flash per strike record
const _hazPoint = new THREE.Vector3();
const _hazP = { x: 0, y: 0, z: 0 }; // reused: no per-frame allocation in the hazard loop

// Reads a hazard pos (Vector3, array or {x,y,z}) into `out`; false if unusable.
function hazardXYZ(h, out) {
  const p = h?.pos || h?.position;
  if (!p) return false;
  if (Array.isArray(p)) {
    const x = +p[0];
    if (!Number.isFinite(x)) return false;
    out.x = x; out.y = Number.isFinite(+p[1]) ? +p[1] : 0; out.z = Number.isFinite(+p[2]) ? +p[2] : 0;
    return true;
  }
  if (typeof p.x === "number") {
    out.x = p.x; out.y = Number.isFinite(p.y) ? p.y : 0; out.z = Number.isFinite(p.z) ? p.z : 0;
    return true;
  }
  return false;
}
function hazardKey(h, p) {
  return `${Number.isFinite(h?.id) ? h.id : "?"}@${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.z)}`;
}
function stormFlash(intensity = 1) {
  stormFlashes++;
  lastFlashAt = elapsed; lastFlashIntensity = intensity;
  // SB-027: the old #storm-flash CSS overlay path is retired in favour of
  // SB-025's fx.lightningFlash (itself reduced-motion aware, pooled, capped).
  tryFx("lightningFlash", intensity);
}
function onHazardHit(p) {
  stormHits++;
  lastHazard = { kind: "hit", x: p.x, y: p.y, z: p.z, at: elapsed, comboBefore: combo };
  score = Math.max(0, score - STORM_HIT_PENALTY);
  combo = 1; comboT = 0; showCombo(false);
  // Knockback impulse away from the strike point (upward bias so it reads).
  _normal.set(hero.position.x - p.x, hero.position.y - p.y + 0.75, hero.position.z - p.z);
  if (_normal.lengthSq() < 1e-4) _normal.set(0, 1, 0);
  _normal.normalize();
  hero.velocity.addScaledVector(_normal, 17);
  hero.velocity.y += 4;
  addShake(0.6);
  _hazPoint.set(p.x, p.y, p.z);
  // SB-020 x SB-018: wire the flash into fx defensively (absent/renamed = no-op).
  try { fx.shockwave?.(_hazPoint, 0xcfe8ff); } catch {}
  try { fx.kick?.(0.7); } catch {}
  try { fx.burst?.(_hazPoint, 0xe0eaff, 26, 13); } catch {}
  stormFlash(1.4);
  popup(`STRUCK −${STORM_HIT_PENALTY}`, _hazPoint, "bad");
  if (typeof sound?.thunder === "function") sfx("thunder"); else sfx("smash");
}
function onHazardNear(p) {
  stormNears++;
  lastHazard = { kind: "near", x: p.x, y: p.y, z: p.z, at: elapsed };
  score += STORM_NEAR_BONUS;
  refreshCombo(); // keeps a live chain alive, does not raise it
  addShake(0.12);
  _hazPoint.set(p.x, p.y, p.z);
  try { fx.shockwave?.(_hazPoint, 0xfff2a8); } catch {}
  try { fx.kick?.(0.15); } catch {}
  popup(`NEAR BOLT +${STORM_NEAR_BONUS}`, _hazPoint, "great");
  if (typeof sound?.nearMiss === "function") sfx("nearMiss"); else sfx("pickup", combo);
}
function updateHazards() {
  if (mode !== "storm" || state !== "playing") return;
  const hazards = world?.hazards || [];
  for (const h of hazards) {
    if (!h) continue;
    if (Number.isFinite(h.ttl) && h.ttl <= 0) continue;
    if (!hazardXYZ(h, _hazP)) continue;
    const p = _hazP;
    // SB-027: a fresh strike is a lightning event for the FX layer (the old
    // #storm-flash CSS overlay is retired); closer strikes flash brighter.
    const strikeKey = hazardKey(h, p);
    if (!seenHazardIds.has(strikeKey)) {
      seenHazardIds.add(strikeKey);
      const strikeDist = Math.hypot(hero.position.x - p.x, hero.position.y - p.y, hero.position.z - p.z);
      stormFlash(THREE.MathUtils.clamp(1.3 - strikeDist / 90, 0.35, 1.3));
    }
    const radius = Number.isFinite(h.radius) && h.radius > 0 ? h.radius : STORM_HIT_RADIUS;
    const dist = Math.hypot(hero.position.x - p.x, hero.position.y - p.y, hero.position.z - p.z);
    if (dist <= radius) {
      if (hazardHitKeys.has(strikeKey)) continue;
      hazardHitKeys.add(strikeKey);
      onHazardHit(p);
    } else if (dist < radius * 2) {
      if (hazardNearKeys.has(strikeKey)) continue;
      hazardNearKeys.add(strikeKey);
      onHazardNear(p);
    }
  }
}

/* ---------------- SB-023 x SB-027: pursuit-drone reactions ----------------
   world.pursuers is SB-023's read-only pooled array (see world.js header):
   re-read it every frame, never keep a record. Three reactions:
   - warning: within PURSUER_WARN_DIST, a throttled HUD vignette pulse + soft
     alarm (once per drone per 3s, global 1.1s gap);
   - hit: within radius + 0.6 -> knockback away from the drone, combo reset,
     -50 and a camera kick (1.2s global i-frames so one contact pays once);
   - dodge: skim within 2.5u at speed -> bonus, once per drone id per run. */
const PURSUER_WARN_DIST = 13;
const PURSUER_HIT_PAD = 0.6;
const PURSUER_DODGE_DIST = 2.5;
const PURSUER_DODGE_SPEED = 20;
const PURSUER_HIT_PENALTY = 50;
let pursuerWarns = 0, pursuerHits = 0, pursuerDodges = 0;
let pursuerHitCd = 0, pursuerWarnCd = 0, pursuerWarnTimer = 0;
const pursuerWarnedAt = new Map(); // drone id -> elapsed of last warning
const pursuerDodgeIds = new Set(); // drone ids already dodged this run
const _pur = new THREE.Vector3();

function onPursuerWarning() {
  pursuerWarns++;
  if (els.pursuerWarning) {
    els.pursuerWarning.classList.remove("on");
    void els.pursuerWarning.offsetWidth; // restart the pulse
    els.pursuerWarning.classList.add("on");
    clearTimeout(pursuerWarnTimer);
    pursuerWarnTimer = setTimeout(() => els.pursuerWarning?.classList.remove("on"), 520);
  }
  if (typeof sound?.nearMiss === "function") sfx("nearMiss"); else sfx("ui");
}

function onPursuerHit(rec) {
  pursuerHits++;
  score = Math.max(0, score - PURSUER_HIT_PENALTY);
  combo = 1; comboT = 0; showCombo(false);
  // Knockback away from the drone, with an upward bias so it reads.
  _pur.copy(hero.position).sub(rec.pos);
  if (_pur.lengthSq() < 1e-4) _pur.set(0, 1, 0);
  _pur.normalize();
  hero.velocity.addScaledVector(_pur, 17);
  hero.velocity.y += 4;
  addShake(0.6);
  try { fx.kick?.(0.6); } catch {}
  try { fx.burst?.(rec.pos, 0xff8f8f, 22, 10); } catch {}
  popup(`DRONE HIT −${PURSUER_HIT_PENALTY}`, rec.pos, "bad");
  sfx("smash");
}

function onPursuerDodge(rec) {
  pursuerDodges++;
  addHit(100, rec.pos, 0xa5f3fc, "DODGE", null, 14, 8, false, { advanceChain: false });
  sfx("nearMiss");
}

function updatePursuers(dt) {
  if (state !== "playing") return;
  if (pursuerHitCd > 0) pursuerHitCd = Math.max(0, pursuerHitCd - dt);
  if (pursuerWarnCd > 0) pursuerWarnCd = Math.max(0, pursuerWarnCd - dt);
  const list = world?.pursuers || [];
  const speed = hero.velocity.length();
  for (const rec of list) {
    if (!rec || !rec.pos) continue;
    const radius = Number.isFinite(rec.radius) && rec.radius > 0 ? rec.radius : 0.95;
    const dist = rec.pos.distanceTo(hero.position);
    const id = rec.id;
    if (dist <= radius + PURSUER_HIT_PAD) {
      if (pursuerHitCd <= 0) { onPursuerHit(rec); pursuerHitCd = 1.2; }
      continue;
    }
    if (dist < PURSUER_WARN_DIST && pursuerWarnCd <= 0) {
      const last = pursuerWarnedAt.get(id);
      if (last === undefined || elapsed - last >= 3) {
        pursuerWarnedAt.set(id, elapsed);
        pursuerWarnCd = 1.1;
        onPursuerWarning();
      }
    }
    if (dist < PURSUER_DODGE_DIST && speed > PURSUER_DODGE_SPEED && !pursuerDodgeIds.has(id)) {
      pursuerDodgeIds.add(id);
      onPursuerDodge(rec);
    }
  }
}

// SB-025 x SB-027: rain splashes around the hero while flying the storm
// quarter (x > 74 = the east band's feathered edge), throttled to ~8/s.
const RAIN_SPLASH_GAP = 0.12;
const _rainP = new THREE.Vector3();
let rainSplashAcc = 0;
function updateRainSplashes(dt) {
  if (state !== "playing" || hero.position.x < 74) { rainSplashAcc = 0; return; }
  rainSplashAcc += dt;
  if (rainSplashAcc < RAIN_SPLASH_GAP) return;
  rainSplashAcc = 0;
  _rainP.set(hero.position.x + (Math.random() - 0.5) * 14, 0.2, hero.position.z + (Math.random() - 0.5) * 14);
  tryFx("rainSplash", _rainP, 4);
}

// SB-027: idle input used to keep hero.update() alive after the run ends, so
// SB-024's additive victory pose can blend in behind the game-over panel.
const _idleInput = { mx: 0, my: 0, mz: 0, throttle: 0, thrust: false, dash: false, brake: false };

/* ---------------- SB-037: Storm Warden boss fight wiring ----------------
   world.boss (SB-034) is the encounter record; main owns damage (hp01 is
   read-write), the BOSS HUD, strike input and reactions. fx/Sound boss kit =
   SB-035, hero strikes = SB-036, post grade callback = SB-033's setGrade.
   Storm Rush only: in Classic the encounter switch is forced inactive.
   Engagement = world.boss.active (the arena enter/leave edge the world owns)
   OR hero->warden distance < 90 (the item's engagement read; boss.pos orbits
   inside the arena, so the distance alone would flicker at the arena rim -
   active keeps the HUD latched while inside). */
const BOSS_STRIKE_PAD = 2.5;      // reach beyond boss.radius for a strike to land
const BOSS_HIT_PUNCH = 0.035;     // hp01 damage per punch/kick
const BOSS_HIT_DIVE = 0.06;       // hp01 damage per dive
const BOSS_HIT_IFRAMES = 0.25;    // s of hero i-frames after landing a strike
const BOSS_SLAM_IFRAMES = 1.0;    // s of hero i-frames after taking a slam
const BOSS_SLAM_PENALTY = 150;    // score lost to a slam
const BOSS_DODGE_BONUS = 150;     // score for being outside a slam
const BOSS_VICTORY_BONUS = 2000;
const BOSS_BANNER_MS = 1700;
const BOSS_VICTORY_MS = 3400;
const STRIKE_CYCLE = ["punch", "kick", "dive"];

let strikeQueued = false, strikeCycle = 0, strikeKind = null, strikeHitDone = true;
let bossEngaged = false, bossDefeated = false;
let bossHits = 0, bossSlamsInside = 0, bossSlamsOutside = 0, bossPhaseEvents = 0;
let heroInvulnT = 0, phaseGradeKick = 0, lastBossIntensity = 0;
let bossFill01 = -1, bossPipsShown = 0, bossWarningOn = false;
let bossBannerTimer = 0, bossVictoryTimer = 0;
const bossWiring = {
  strikes: 0, hits: 0, charge: 0, slamFx: 0, phaseShift: 0, defeat: 0,
  thunder: 0, hitTick: 0, intensityOn: 0, intensityOff: 0, lightning: 0,
};
const _bossContact = new THREE.Vector3();
const _bossDelta = new THREE.Vector3();

function bossApi() { return world && world.boss ? world.boss : null; }
function bossDistance() {
  const b = bossApi();
  return b ? hero.position.distanceTo(b.pos) : Infinity;
}
// Guarded Sound call (the boss kit lives on SB-035's Sound class).
function trySound(name, ...args) {
  const fn = sound?.[name];
  if (typeof fn !== "function") return false;
  try { fn.apply(sound, args); return true; } catch { return false; }
}
// 0/1 boss music intensity, edge-only so the drone ramps once per engagement.
function setBossIntensity(v) {
  const level = v > 0 ? 1 : 0;
  if (level === lastBossIntensity) return;
  lastBossIntensity = level;
  if (trySound("setBossIntensity", level)) bossWiring[level ? "intensityOn" : "intensityOff"]++;
}
function bossEngage(eng) {
  if (bossEngaged === eng) return;
  bossEngaged = eng;
  els.bossHud?.toggleAttribute("hidden", !eng);
  if (!eng) {
    els.bossWarning?.classList.remove("on");
    bossWarningOn = false;
    setBossIntensity(0);
    bossFill01 = -1; bossPipsShown = 0;
    return;
  }
  bossFill01 = -1; bossPipsShown = 0;
  setBossIntensity(1);
  if (trySound("thunderSting")) bossWiring.thunder++;
  const b = bossApi();
  if (b) { try { fx.bossCharge?.(b.pos, 0.7); bossWiring.charge++; } catch {} }
}

// Start one strike, cycling punch -> kick -> dive. Only advances on a start
// (hero stays committed through its contact window, so mash is bounded).
function doStrike(kind) {
  if (typeof hero?.playStrike !== "function") return false;
  const k = STRIKE_CYCLE.includes(kind) ? kind : STRIKE_CYCLE[strikeCycle % STRIKE_CYCLE.length];
  if (!hero.playStrike(k)) return false;
  strikeCycle = (STRIKE_CYCLE.indexOf(k) + 1) % STRIKE_CYCLE.length;
  strikeKind = k;
  strikeHitDone = false;
  bossWiring.strikes++;
  return true;
}

// Contact point on the Warden's shell facing the hero (reused vector).
function bossContactPoint(out) {
  const b = bossApi();
  if (!b) return out.copy(hero.position);
  _bossDelta.copy(hero.position).sub(b.pos);
  const d = _bossDelta.length() || 1;
  return out.copy(b.pos).addScaledVector(_bossDelta, Math.min(1, (b.radius || 8) / d));
}

// One hit per strike's contact window, only inside reach, only while engaged.
function checkBossStrike() {
  if (!bossEngaged || bossDefeated || strikeHitDone || !hero.strikeContact) return;
  const b = bossApi();
  if (!b) return;
  if (bossDistance() > (b.radius || 8) + BOSS_STRIKE_PAD) return;
  strikeHitDone = true;
  const dmg = strikeKind === "dive" ? BOSS_HIT_DIVE : BOSS_HIT_PUNCH;
  b.hp01 = Math.max(0, (Number.isFinite(b.hp01) ? b.hp01 : 1) - dmg);
  bossHits++;
  bossWiring.hits++;
  heroInvulnT = Math.max(heroInvulnT, BOSS_HIT_IFRAMES);
  if (trySound("bossHitTick", Math.min(16, bossHits))) bossWiring.hitTick++;
  bossContactPoint(_bossContact);
  try { fx.bossCharge?.(b.pos, 0.95); bossWiring.charge++; } catch {}
  try { fx.burst?.(_bossContact, 0xbfe6ff, 20, 12); } catch {}
  try { fx.kick?.(0.2); } catch {}
  try { hero.hitstop?.(60); } catch {}
  popup(`−${Math.round(dmg * 100)}%`, _bossContact, "great");
  if (b.hp01 <= 0) winBoss();
}

// Slam resolution: inside the ring = penalty + knockback + flash, outside =
// dodge bonus. Called from world's "slam" event (record is parked right after,
// so everything is read synchronously here).
function onBossSlam(rec) {
  if (!bossEngaged || bossDefeated || !rec || !rec.pos || state !== "playing") return;
  const radius = Number.isFinite(rec.radius) && rec.radius > 0 ? rec.radius : 8;
  const dist = Math.hypot(hero.position.x - rec.pos.x, hero.position.z - rec.pos.z);
  try { fx.bossSlam?.(rec.pos, radius); bossWiring.slamFx++; } catch {}
  if (dist <= radius) {
    if (heroInvulnT > 0) return; // brief i-frames: one slam pays once
    bossSlamsInside++;
    score = Math.max(0, score - BOSS_SLAM_PENALTY);
    combo = 1; comboT = 0; showCombo(false);
    _bossDelta.set(hero.position.x - rec.pos.x, 0.7, hero.position.z - rec.pos.z);
    if (_bossDelta.lengthSq() < 1e-4) _bossDelta.set(0, 1, 0);
    _bossDelta.normalize();
    hero.velocity.addScaledVector(_bossDelta, 15);
    hero.velocity.y += 3;
    heroInvulnT = BOSS_SLAM_IFRAMES;
    addShake(0.8);
    try { fx.kick?.(0.7); } catch {}
    if (tryFx("lightningFlash", 1.2)) bossWiring.lightning++;
    try { hero.hitstop?.(80); } catch {}
    popup(`SLAM −${BOSS_SLAM_PENALTY}`, rec.pos, "bad");
    if (trySound("thunderSting")) bossWiring.thunder++;
    else sfx("smash");
  } else {
    bossSlamsOutside++;
    addHit(BOSS_DODGE_BONUS, rec.pos, 0xa5f3fc, "DODGE", null, 14, 8, false, { advanceChain: false });
    sfx("nearMiss");
  }
}

function showBossBanner(text) {
  if (!els.bossBanner) return;
  els.bossBanner.textContent = text;
  els.bossBanner.hidden = false;
  els.bossBanner.classList.remove("on");
  void els.bossBanner.offsetWidth; // restart the pop
  els.bossBanner.classList.add("on");
  clearTimeout(bossBannerTimer);
  bossBannerTimer = setTimeout(() => {
    els.bossBanner?.classList.remove("on");
    if (els.bossBanner) els.bossBanner.hidden = true;
  }, BOSS_BANNER_MS);
}

// Phase event from world (phase/hp01 already advanced): VFX + grade flash +
// thunder + banner. The grade callback feeds updateGrade's decaying kick.
function onBossPhase(data) {
  const b = data || bossApi();
  if (!b || bossDefeated || mode !== "storm" || state !== "playing") return;
  bossPhaseEvents++;
  const phase = Math.max(1, Math.min(3, b.phase | 0));
  const onGrade = (k) => {
    const kk = THREE.MathUtils.clamp(Number(k) || 0, 0, 1.5) * (applied.reducedMotion ? 0.3 : 1);
    phaseGradeKick = Math.max(phaseGradeKick, kk);
  };
  try { fx.bossPhaseShift?.(b.pos, phase, onGrade); bossWiring.phaseShift++; } catch {}
  if (trySound("thunderSting")) bossWiring.thunder++;
  try { fx.bossCharge?.(b.pos, 1); bossWiring.charge++; } catch {}
  addShake(0.3);
  showBossBanner(`PHASE ${phase}`);
}

function showBossVictory() {
  if (!els.bossVictory) return;
  els.bossVictory.hidden = false;
  els.bossVictory.classList.remove("on");
  void els.bossVictory.offsetWidth;
  els.bossVictory.classList.add("on");
  clearTimeout(bossVictoryTimer);
  bossVictoryTimer = setTimeout(() => {
    els.bossVictory?.classList.remove("on");
    if (els.bossVictory) els.bossVictory.hidden = true;
    // The pose is a celebration, not a permanent stance: let the run resume.
    try { if (hero._victoryOn) hero._victoryOn = false; } catch {}
  }, BOSS_VICTORY_MS);
}

function winBoss() {
  if (bossDefeated) return;
  bossDefeated = true;
  const b = bossApi();
  if (b) {
    b.hp01 = 0;
    b.phase = 3; // no catch-up phase events after the kill
    b.active = false;
    try { fx.bossDefeat?.(b.pos); bossWiring.defeat++; } catch {}
  }
  bossEngage(false);
  setBossIntensity(0);
  score += BOSS_VICTORY_BONUS;
  try { hero.playVictory?.(); } catch {}
  sfx("pickup", 9);
  if (trySound("thunderSting")) bossWiring.thunder++;
  showBossVictory();
}

// Telegraph danger readout: world draws the ground rings/beams; the HUD gets
// an edge warning whose ramp tracks the nearest slam's remaining charge.
function updateBossTelegraphHud() {
  if (!els.bossWarning) return;
  const b = bossApi();
  const list = bossEngaged && b ? b.telegraphs : null;
  const n = list ? list.length : 0;
  const on = n > 0;
  if (on !== bossWarningOn) { bossWarningOn = on; els.bossWarning.classList.toggle("on", on); }
  if (!on) { els.bossWarning.style.setProperty("--danger", "0"); return; }
  let minTtl = Infinity;
  for (const rec of list) { const ttl = Math.max(0, rec?.ttl || 0); if (ttl < minTtl) minTtl = ttl; }
  const danger = THREE.MathUtils.clamp(1 - minTtl / 1.4, 0, 1);
  els.bossWarning.style.setProperty("--danger", danger.toFixed(2));
  if (els.bossWarningFill) els.bossWarningFill.style.transform = `scaleX(${danger.toFixed(2)})`;
  if (els.bossWarningCount) {
    const txt = n > 1 ? `${n} SLAMS` : "SLAM";
    if (els.bossWarningCount.textContent !== txt) els.bossWarningCount.textContent = txt;
  }
}

// Per-frame boss brain for main's side: Classic/post-victory disarm, engage
// edges, strike contact, victory from external hp writes, telegraph HUD.
function updateBoss(dt) {
  const b = bossApi();
  if (!b) return;
  if (mode !== "storm" || bossDefeated) b.active = false; // gating main controls
  if (heroInvulnT > 0) heroInvulnT = Math.max(0, heroInvulnT - dt);
  const engaged = mode === "storm" && !bossDefeated && (!!b.active || bossDistance() < 90);
  bossEngage(engaged);
  if (!bossDefeated && Number.isFinite(b.hp01) && b.hp01 <= 0) { winBoss(); return; }
  checkBossStrike();
  updateBossTelegraphHud();
}

// HUD sync (called from updateHUD): 0.5% HP steps, phase pips.
function updateBossHud() {
  if (!els.bossHud || !bossEngaged) return;
  const b = bossApi();
  if (!b) return;
  const hp = THREE.MathUtils.clamp(Number.isFinite(b.hp01) ? b.hp01 : 1, 0, 1);
  const fill = Math.round(hp * 200) / 200;
  if (fill !== bossFill01) {
    bossFill01 = fill;
    if (els.bossFill) els.bossFill.style.transform = `scaleX(${fill})`;
    els.bossBar?.setAttribute("aria-valuenow", String(Math.round(fill * 100)));
  }
  const phase = Math.max(1, Math.min(3, b.phase | 0));
  if (phase !== bossPipsShown) {
    bossPipsShown = phase;
    if (els.bossPhase) els.bossPhase.textContent = `PHASE ${phase}`;
    const pips = els.bossPips?.children;
    if (pips) for (let i = 0; i < pips.length; i++) pips[i].classList.toggle("on", i < phase);
  }
}

function disarmBoss() {
  bossEngage(false);
  els.bossWarning?.classList.remove("on");
  bossWarningOn = false;
}

// Fresh-run reset: world.reset() has already rearmed the Warden record.
function resetBossFight() {
  disarmBoss();
  bossDefeated = false;
  bossHits = 0; bossSlamsInside = 0; bossSlamsOutside = 0; bossPhaseEvents = 0;
  heroInvulnT = 0; phaseGradeKick = 0;
  strikeQueued = false; strikeCycle = 0; strikeKind = null; strikeHitDone = true;
  bossFill01 = -1; bossPipsShown = 0;
  clearTimeout(bossBannerTimer); clearTimeout(bossVictoryTimer);
  els.bossBanner?.classList.remove("on"); if (els.bossBanner) els.bossBanner.hidden = true;
  els.bossVictory?.classList.remove("on"); if (els.bossVictory) els.bossVictory.hidden = true;
  els.bossHud?.setAttribute("hidden", "");
  if (els.bossWarning) els.bossWarning.style.setProperty("--danger", "0");
  for (const k of Object.keys(bossWiring)) bossWiring[k] = 0;
  lastBossIntensity = 0;
  trySound("setBossIntensity", 0);
}

// World event bridge (assigned once at boot below).
function onBossEvent(kind, data) {
  if (kind === "slam") onBossSlam(data);
  else if (kind === "phase") onBossPhase(data);
  // "telegraph": the world owns the ground ring/beam; the HUD polls the list.
}

/* ---------------- SB-026 x SB-027: settings ----------------
   SETTINGS (meta.js) is the single source of truth: the panel below is built
   from its descriptors, every change goes through setSetting() + saveMeta(),
   and applySettings() pushes the value into the live game immediately:
   - sensitivity / invertY -> readInput() steer targets
   - fov -> base FOV of the chase camera
   - colorblind -> world ring materials + HUD accent CSS vars (once per change)
   - highContrast / reducedMotion -> body classes (CSS) and fx.reducedMotion
   - mute -> Sound.setMuted + meta.muted (predates SETTINGS, kept separate) */
const applied = { sensitivity: 1, invertY: false, reducedMotion: false, colorblind: "off", fov: 62, highContrast: false };
let baseFov = 62;
let lastPaletteMode = null;
const settingsInputs = {};
let settingsOpen = false;
const osPrefersReducedMotion = (() => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } })();
const HUD_ACCENT_VARS = ["--sb-accent", "--sb-accent-2", "--sb-accent-3", "--sb-accent-gold"];
const HUD_ACCENT_DEFAULTS = ["#a5d8ff", "#22d3ee", "#a5f3fc", "#ffd84d"];

function applyColorblind(cbMode) {
  if (cbMode === lastPaletteMode) return; // once per change
  lastPaletteMode = cbMode;
  let pal = null;
  try { pal = paletteFor(cbMode); } catch { pal = null; }
  if (!pal || !pal.length) return;
  // Ring materials are shared per zone/parity in world.js; the zone counters
  // keep the mapping stable no matter how the pooled ring array is ordered.
  try {
    let core = 0, district = 0, storm = 0;
    for (const r of world.rings || []) {
      const mat = r?.mesh?.material;
      if (!mat || !mat.color) continue;
      let slot;
      if (r.storm) slot = 4 + (storm++ % 2);
      else if (r.district) slot = 2 + (district++ % 2);
      else slot = core++ % 2;
      const hex = pal[slot % pal.length];
      mat.color.set(hex);
      if (mat.emissive) mat.emissive.set(hex).multiplyScalar(0.55);
    }
  } catch {}
  // HUD accents: "off" restores the shipped CSS defaults.
  try {
    const root = document.documentElement.style;
    const vals = cbMode === "off" ? HUD_ACCENT_DEFAULTS : [pal[0], pal[1], pal[2], pal[2]];
    HUD_ACCENT_VARS.forEach((v, i) => root.setProperty(v, vals[i] || HUD_ACCENT_DEFAULTS[i]));
    document.body.dataset.colorblind = cbMode;
  } catch {}
}

function applySettings(keys = null) {
  const changed = (k) => !keys || keys.includes(k);
  if (changed("sensitivity")) applied.sensitivity = getSetting(meta, "sensitivity");
  if (changed("invertY")) applied.invertY = getSetting(meta, "invertY");
  if (changed("reducedMotion")) {
    const on = getSetting(meta, "reducedMotion") || osPrefersReducedMotion;
    applied.reducedMotion = on;
    try { document.body.classList.toggle("reduce-motion", on); } catch {}
    // fx.js exposes reducedMotion as a plain property (no setter): assign it so
    // the pooled FX honour the in-game setting too. fx.js itself stays untouched.
    try { fx.reducedMotion = on; } catch {}
    // SB-032: the composer freezes/softens grain and suppresses the dash grade
    // kick under reduced motion (same source of truth as fx + the CSS class).
    try { post?.setReducedMotion(on); } catch {}
  }
  if (changed("fov")) {
    applied.fov = getSetting(meta, "fov");
    baseFov = applied.fov;
    // While paused/photo the chase loop is frozen, so nudge the live camera now.
    if (state !== "playing" && !photoMode) { camera.fov = baseFov; camera.updateProjectionMatrix(); }
  }
  if (changed("highContrast")) {
    applied.highContrast = getSetting(meta, "highContrast");
    try { document.body.classList.toggle("high-contrast", applied.highContrast); } catch {}
  }
  if (changed("colorblind")) {
    applied.colorblind = getSetting(meta, "colorblind");
    applyColorblind(applied.colorblind);
  }
  if (changed("muted")) setMuted(meta.muted, false);
}

function fmtSetting(key, v) {
  const spec = SETTINGS[key];
  if (!spec) return String(v);
  if (spec.type === "number") return Number.isInteger(spec.step) ? String(Math.round(v)) : Number(v).toFixed(2);
  return String(v);
}

function updateSetting(key, value) {
  const v = setSetting(meta, key, value); // normalizes/clamps against SETTINGS
  saveMeta(meta);
  applySettings([key]);
  return v;
}

function buildSettingsUI() {
  const box = els.settingsFields;
  if (!box) return;
  box.replaceChildren();
  for (const key of SETTING_KEYS) {
    const spec = SETTINGS[key];
    if (!spec) continue;
    const row = document.createElement("div");
    row.className = `settings-row settings-${spec.type}`;
    const label = document.createElement("label");
    label.textContent = spec.label;
    label.htmlFor = `set-${key}`;
    if (spec.type === "number") {
      const input = document.createElement("input");
      input.type = "range"; input.id = `set-${key}`;
      input.min = spec.min; input.max = spec.max; input.step = spec.step;
      const out = document.createElement("output");
      input.addEventListener("input", () => {
        out.textContent = fmtSetting(key, Number(input.value));
        updateSetting(key, Number(input.value));
      });
      settingsInputs[key] = input;
      row.append(label, out, input);
    } else if (spec.type === "boolean") {
      const input = document.createElement("input");
      input.type = "checkbox"; input.id = `set-${key}`;
      input.addEventListener("change", () => updateSetting(key, input.checked));
      settingsInputs[key] = input;
      label.prepend(input);
      row.append(label);
    } else {
      const sel = document.createElement("select");
      sel.id = `set-${key}`;
      for (const v of spec.values || []) {
        const o = document.createElement("option");
        o.value = v; o.textContent = v;
        sel.append(o);
      }
      sel.addEventListener("change", () => updateSetting(key, sel.value));
      settingsInputs[key] = sel;
      row.append(label, sel);
    }
    box.append(row);
  }
  // Mute lives outside SETTINGS (it predates SB-026: meta.muted).
  const mrow = document.createElement("div");
  mrow.className = "settings-row settings-boolean";
  const ml = document.createElement("label");
  ml.htmlFor = "set-muted";
  const mi = document.createElement("input");
  mi.type = "checkbox"; mi.id = "set-muted";
  mi.addEventListener("change", () => { sound.resume(); setMuted(mi.checked); });
  settingsInputs.muted = mi;
  ml.append(mi, document.createTextNode("Mute sound"));
  mrow.append(ml);
  box.append(mrow);
}

function syncSettingsUI() {
  for (const key of SETTING_KEYS) {
    const input = settingsInputs[key];
    if (!input) continue;
    const v = getSetting(meta, key);
    if (input.type === "checkbox") input.checked = !!v;
    else input.value = String(v);
    const out = input.closest(".settings-row")?.querySelector("output");
    if (out) out.textContent = fmtSetting(key, v);
  }
  if (settingsInputs.muted) settingsInputs.muted.checked = !!meta.muted;
}

function openSettings() {
  if (photoMode) return;
  syncSettingsUI();
  settingsOpen = true;
  els.settingsOverlay?.classList.remove("hidden");
  sfx("ui");
}
function closeSettings() {
  if (!settingsOpen) return;
  settingsOpen = false;
  els.settingsOverlay?.classList.add("hidden");
  sfx("ui");
}
els.settingsBtn?.addEventListener("click", () => { openSettings(); els.settingsBtn.blur?.(); });
els.pauseSettingsBtn?.addEventListener("click", () => { openSettings(); els.pauseSettingsBtn.blur?.(); });
els.settingsCloseBtn?.addEventListener("click", () => { closeSettings(); els.settingsCloseBtn.blur?.(); });

/* ---------------- SB-032: atmosphere, storm and grade wiring ----------------
   world.atmosphere (SB-029) is a record mutated in place by world.update every
   frame: fogColor/sunColor (THREE.Color), fogNear/fogFar, a fogDensity hint and
   the district name. We ease the live scene toward it so a district crossing
   reads as weather rolling in, not a snap. Every value here is preallocated:
   the per-frame path allocates nothing (Color.lerp mutates in place). */
let fogNearLive = 80, fogFarLive = 320;
let stormLevel = 0, lastStormSet = -1;
let dashKick = 0, warmGrade = 0;
const _liftBase = new THREE.Color(0.55, 0.72, 1.0).multiplyScalar(typeof defaultGrade.lift === "number" ? defaultGrade.lift : 0.006);
const _liftWarm = new THREE.Color(0.95, 0.62, 0.28).multiplyScalar((typeof defaultGrade.lift === "number" ? defaultGrade.lift : 0.006) + 0.003);
const _liftNow = new THREE.Color();
const _postGrade = { exposure: defaultGrade.exposure, aberration: defaultGrade.aberration, saturation: defaultGrade.saturation, lift: _liftNow };
let lastGradeE = -1, lastGradeA = -1, lastGradeS = -1;

function updateAtmosphere(dt) {
  const atm = world?.atmosphere;
  if (!atm) return;
  const k = 1 - Math.exp(-2.4 * Math.max(0, dt));
  if (atm.fogColor && scene.fog?.color) scene.fog.color.lerp(atm.fogColor, k);
  if (atm.sunColor) sun.color.lerp(atm.sunColor, k);
  if (scene.fog) {
    const dens = Number.isFinite(atm.fogDensity) ? atm.fogDensity : 0.45;
    const nearT = Number.isFinite(atm.fogNear) ? atm.fogNear : 80;
    // Density is a 0..1 hint: thicker air pulls the far plane in a little.
    const farT = (Number.isFinite(atm.fogFar) ? atm.fogFar : 320) * (1 - (dens - 0.45) * 0.5);
    fogNearLive += (nearT - fogNearLive) * k;
    fogFarLive += (Math.max(fogNearLive + 20, farT) - fogFarLive) * k;
    scene.fog.near = fogNearLive;
    scene.fog.far = fogFarLive;
  }
}

function updateStorm(dt) {
  // 1 in Storm Rush or inside the east storm band (x > the district seam at
  // 74, same edge the rain splashes use), 0 elsewhere; eased so the ambience
  // swells as you cross in instead of popping.
  const inBand = hero.position.x > 74;
  const target = mode === "storm" || inBand ? 1 : 0;
  stormLevel += (target - stormLevel) * (1 - Math.exp(-1.6 * Math.max(0, dt)));
  if (Math.abs(stormLevel - lastStormSet) > 0.001) {
    lastStormSet = stormLevel;
    try { fx.setStorm?.(stormLevel); } catch {}
  }
}

function updateGrade(dt) {
  // SB-037: boss phase grade flash decays even when the composer is absent.
  phaseGradeKick = Math.max(0, phaseGradeKick - dt * 1.7);
  if (!post) return;
  dashKick = Math.max(0, dashKick - dt * 2.6); // ~0.4s punch, decays back
  const frenzyOn = frenzyStartScore !== null && state === "playing";
  warmGrade += ((frenzyOn ? 1 : 0) - warmGrade) * (1 - Math.exp(-2.0 * Math.max(0, dt)));
  const kick = applied.reducedMotion ? 0 : dashKick * dashKick; // reduced motion: no kick
  _postGrade.exposure = defaultGrade.exposure + kick * 0.35 + phaseGradeKick * 0.18;
  _postGrade.aberration = defaultGrade.aberration + kick * 0.0045 + phaseGradeKick * 0.012;
  _postGrade.saturation = defaultGrade.saturation + warmGrade * 0.05;
  _liftNow.copy(_liftBase).lerp(_liftWarm, warmGrade);
  if (Math.abs(_postGrade.exposure - lastGradeE) < 0.0015 &&
      Math.abs(_postGrade.aberration - lastGradeA) < 0.00015 &&
      Math.abs(_postGrade.saturation - lastGradeS) < 0.0015) return;
  lastGradeE = _postGrade.exposure; lastGradeA = _postGrade.aberration; lastGradeS = _postGrade.saturation;
  try { post.setGrade(_postGrade); } catch {}
}

/* ---------------- HUD ---------------- */
const hudCache = {};
function setText(el, key, val) { if (hudCache[key] !== val) { hudCache[key] = val; el.textContent = val; } }
function updateHUD() {
  setText(els.score, "score", score);
  setText(els.timer, "timer", `${Math.ceil(timeLeft)}s`);
  // SB-009: cache the danger toggle + bar transforms (rounded to 1%) so steady
  // states (e.g. dash ready) don't rewrite styles 60x/s.
  const danger = state === "playing" && timeLeft <= 10;
  if (hudCache.danger !== danger) { hudCache.danger = danger; els.timer.classList.toggle("danger", danger); }
  const frenzyOn = state === "playing" && timeLeft <= 10;
  if (hudCache.frenzyOn !== frenzyOn) {
    hudCache.frenzyOn = frenzyOn;
    els.frenzy?.classList.toggle("on", frenzyOn);
    els.timer.classList.toggle("frenzy-chip", frenzyOn);
  }
  if (state === "playing") updateMissionHUD();
  // Live preview only mid-run; at game over meta.shards already includes the bank.
  setText(els.shards, "shards", meta.shards + (state === "playing" || state === "paused" ? shardsEarned() : 0));
  setText(els.best, "best", Math.max(bestForMode(), score));
  const ready = (hero.dashReady01 ?? 1) >= 1;
  if (hudCache.dashReady !== ready) { hudCache.dashReady = ready; els.dashWrap.classList.toggle("ready", ready); }
  const dash01 = Math.round(THREE.MathUtils.clamp(hero.dashReady01 ?? 1, 0, 1) * 100) / 100;
  if (hudCache.dash01 !== dash01) { hudCache.dash01 = dash01; els.dash.style.transform = `scaleX(${dash01})`; }
  const comboActive = combo > 1 && comboT > 0;
  if (hudCache.comboActive !== comboActive) { hudCache.comboActive = comboActive; els.comboWrap.classList.toggle("active", comboActive); }
  if (comboActive) {
    const combo01 = Math.round(THREE.MathUtils.clamp(comboT / 3.5, 0, 1) * 100) / 100;
    if (hudCache.combo01 !== combo01) { hudCache.combo01 = combo01; els.comboFill.style.transform = `scaleX(${combo01})`; }
  }
  else if (combo <= 1) els.combo.textContent = "";
  syncAimChip(); // SB-028: pointer-lock state chip (only while flying, fine pointer)
  updateBossHud(); // SB-037: HP bar + phase pips while the Warden is engaged
}

/* ---------------- Run loop ---------------- */
// SB-009: THREE.Timer replaces the deprecated THREE.Clock (0.187 warns on
// every load). Timer.update() also zeroes dt while document.hidden.
const clock = new THREE.Timer();
let qaFrozen = false; // QA-only frame freeze (window.__skybound.setFrozen)
function resize() {
  const w = innerWidth, h = innerHeight;
  applyPixelRatio(); // SB-012: respects the current dynamic tier on mobile caps
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  try { post?.resize(w, h); } catch {} // SB-032: composer targets follow the canvas
}
addEventListener("resize", resize);
addEventListener("orientationchange", resize);
// SB-009: mobile URL-bar show/hide fires visualViewport resize before window
// resize on some browsers; keep the canvas matched either way.
try { visualViewport?.addEventListener("resize", resize); } catch {}
resize();

const PICKUP_R = 2.8;
function checkPickups(dt) {
  for (const r of world.rings || []) {
    if (r.taken) continue;
    const p = syncItem(r);
    if (!p) continue;
    const d = p.distanceTo(hero.position);
    if (d < PICKUP_R) { world.onRing(r); continue; }
    if (magnetRadius > 0 && d < magnetRadius && d > 0.01) {
      _normal.copy(hero.position).sub(p).normalize();
      p.addScaledVector(_normal, (10 + magnetLevel() * 4) * dt);
      syncItem(r);
    }
  }
  for (const d of world.drones || []) {
    const st = typeof d.state === "string" ? d.state.toLowerCase() : "";
    if (d.taken || /rescu|saved|done|complete/.test(st)) continue;
    const p = syncItem(d);
    if (!p) continue;
    const dist = p.distanceTo(hero.position);
    if (dist < PICKUP_R) { world.onRescue(d); continue; }
    if (magnetRadius > 0 && dist < magnetRadius && dist > 0.01) {
      _normal.copy(hero.position).sub(p).normalize();
      p.addScaledVector(_normal, (8 + magnetLevel() * 3) * dt);
      syncItem(d);
    }
  }
}

// SB-032: single render path for the loop - the composer when present, the
// plain renderer otherwise. A composer failure mid-run disables it once and
// falls back for good (never throws into the frame loop).
function renderFrame(dt = 0) {
  if (post) {
    try { post.render(dt); postRenders++; return; }
    catch (err) {
      postFailed = true;
      try { post.dispose(); } catch {}
      post = null;
      console.warn("[skybound] post render failed; rendering direct.", err);
    }
  }
  renderer.render(scene, camera);
}

function frame() {
  requestAnimationFrame(frame);
  clock.update();
  const rawDt = clock.getDelta();
  // QA-only freeze (window.__skybound.setFrozen): stop simulation but keep
  // rendering, so a harness can pose the camera and screenshot a held frame.
  if (qaFrozen) { renderFrame(0); return; }
  const dt = Math.min(rawDt, 0.05);
  const t = clock.getElapsed();
  // SB-009: gamepad edges are polled exactly once per frame — in readInput while
  // playing, here in the non-playing branches (Start-button pause/resume).
  // Previously frame() + readInput() both polled getGamepads() every frame.
  if (photoMode) {
    // SB-017: sim frozen (no hero/world/fx/elapsed updates); orbit cam only.
    pollPhotoGamepad(dt); // SB-020: right stick orbit, triggers zoom, Start/B resume
    updatePhotoCamera();
  } else if (state === "playing") {
    dynResObserve(dynForcedMs ?? rawDt * 1000); // SB-012: sustained-dt tier steps (mobile cap only)
    elapsed += dt;
    timeLeft -= dt;
    if (timeLeft <= 0) { timeLeft = 0; endRun(); }
    if (frenzyStartScore === null && timeLeft <= 10) frenzyStartScore = score; // SB-006 frenzy latch
    tickMission();
    if (featherHintOn && (stats.rings >= 1 || elapsed > 6)) hideFeatherHint(); // SB-012: learned by ring 1 (or 6s)
    if (comboT > 0) { comboT -= dt; if (comboT <= 0) { combo = 1; els.combo.textContent = ""; } }
    if (strikeQueued) { strikeQueued = false; doStrike(); } // SB-037: start before the hero steps
    const input = readInput(dt);
    readMx = input.mx;
    hero.update(dt, input, world);
    // SB-021: input-layer brake authority. hero.js's air brake alone takes ~1s
    // from cruise; this extra damping is what makes S/↓ stop in <0.6s while
    // keeping the frozen hero contract untouched.
    if (input.brake) hero.velocity.multiplyScalar(Math.exp(-BRAKE_ASSIST * dt));
    dashQueued = false;
    world.update(dt, t, hero.position);
    updateBoss(dt); // SB-037: engagement edges, strike contact, slam/phase reactions
    updateHazards(); // SB-020: reads world.hazards || [] (Storm Rush only)
    updatePursuers(dt); // SB-023 x SB-027: warn / hit / dodge reactions
    updateRainSplashes(dt); // SB-025 x SB-027: storm-quarter splashes
    const speedN = Math.min(1, hero.velocity.length() / 50); // SB-004 speed lines / wind audio (guarded: absent on stub fx)
    try { fx.setSpeed01?.(speedN); } catch {}
    try { sound.setWind?.(speedN); } catch {}
    fx.update(dt);
    checkPickups(dt);
    hero.position.x = THREE.MathUtils.clamp(hero.position.x, -world.bounds.x, world.bounds.x);
    hero.position.z = THREE.MathUtils.clamp(hero.position.z, -world.bounds.z - 40, world.bounds.z);
    hero.position.y = THREE.MathUtils.clamp(hero.position.y, 1, world.bounds.top);
    // SB-015: record this run's ghost at ~10 Hz (net.js throttles internally)
    // and race today's fetched ghost alongside via ghostAt(elapsed).
    try { online?.recordGhostSample(dt, hero); } catch {}
    updateGhostMarker(elapsed);
    updateCamera(dt);
  } else if (state === "paused") {
    pollGamepadEdges(); // Start button resumes
    // Frozen frame: render only (no world/hero/fx updates, camera held).
  } else {
    pollGamepadEdges(); // Start-button edges in menus (togglePause no-ops there)
    world.update(dt, t, hero.position);
    // SB-024 x SB-027: keep the hero simulating after the run so the victory
    // pose blends in; hero.onEvent ignores non-playing states, so it cannot score.
    if (state === "over") hero.update(dt, _idleInput, world);
    fx.update(dt);
    if (state === "menu") { readMx = 0; updateCamera(dt); }
    else updateCamera(dt); // over: let the spring settle behind the panel
  }
  updateAtmosphere(dt); // SB-032: world.atmosphere -> scene fog + sun tint (zero alloc)
  updateStorm(dt);      // SB-032: fx storm ambience follows the east band / Storm Rush
  updateGrade(dt);      // SB-032: dash punch + frenzy warmth (reduced-motion aware)
  updateHUD();
  updateShadowCam(); // SB-028: sun shadow frustum rides with the hero
  renderFrame(dt);
}

// Debug/QA handle (SB-006): lets headless playtests teleport the hero and read
// run state. Additive only — no contract surface changes.
try {
  window.__skybound = {
    hero, world, meta, fx, startRun, endRun,
    enterPhotoMode, exitPhotoMode, capturePhoto, capturePhotoBlob, capturePhotoDataUrl, // SB-017 QA
    getPhoto: () => ({ active: photoMode, returnState: photoReturnState, theta: photoTheta, phi: photoPhi, radius: photoRadius, target: photoTarget.toArray() }), // SB-017 QA
    // SB-020 QA: mode switch + fake storm hazards (world.hazards is SB-019's,
    // absent on this branch, so addHazard creates it when it can).
    setMode: (m) => setMode(m),
    getMode: () => mode,
    getStorm: () => ({
      mode, timeLeft, hits: stormHits, nears: stormNears, flashes: stormFlashes, last: lastHazard,
      active: (() => { try { return (world.hazards || []).length; } catch { return 0; } })(),
      flashOn: lastFlashAt >= 0 && elapsed - lastFlashAt < 0.3,
      lastFlashAt, lastFlashIntensity,
      heroVel: hero.velocity.toArray(),
    }),
    addHazard: (h = {}) => {
      const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
      const x = num(h.x), y = num(h.y), z = num(h.z);
      // SB-027: on the integrated build world owns the pooled hazard slots, so
      // spawn through its own path (a hand-made record would break the pool
      // prune). Older standalone branches keep the plain-record fallback.
      if (typeof world._spawnHazard === "function") {
        try { world._spawnHazard(x, y, z); } catch { return null; }
        const arr = Array.isArray(world.hazards) ? world.hazards : [];
        return arr[arr.length - 1] || null;
      }
      let arr = null;
      try { arr = world.hazards; } catch {}
      if (!Array.isArray(arr)) { try { world.hazards = arr = []; } catch { arr = null; } }
      if (!arr) return null;
      const rec = {
        // Real Vector3, matching SB-019's hazard contract (its world code may
        // call vector methods on pos; plain objects would only suit my reader).
        pos: new THREE.Vector3(x, y, z),
        radius: num(h.radius, 5), ttl: num(h.ttl, 30),
        id: Number.isFinite(h.id) ? h.id : hazardQaId++,
      };
      arr.push(rec);
      return rec;
    },
    clearHazards: () => { try { if (Array.isArray(world.hazards)) world.hazards.length = 0; } catch {} },
    stormFlash: (intensity) => stormFlash(Number.isFinite(intensity) ? intensity : 1.2), // screenshot/QA hook
    onlineClient: online, ghostGroup, // SB-015 QA: online client + ghost marker reads
    getOnline: () => ({
      pilotName: online?.pilotName || "", seed: onlineSeed(),
      frames: online?.frames.length || 0, runSeconds: online?.runSeconds || 0,
      ghostName: online?.ghost?.name || ghostLabel, ghostPose: lastGhostPose,
      ghostVisible: ghostGroup.visible, boardEntries, boardLoading, lastFlush,
    }),
    refreshLeaderboard: () => refreshLeaderboard(), // SB-015 QA
    renderer, camera, sound, // SB-009 QA: renderer.info draw calls / pixel ratio reads
    // SB-032 QA: post composer state (direct property per the wiring brief),
    // atmosphere easing targets/live values and the grade reactions.
    get post() { return post; },
    getPost: () => ({
      active: !!post, failed: postFailed, renders: postRenders,
      tier: postQualityTier, bootTier: qualityTier,
      quality: post?.quality || null, enabled: post ? !!post.enabled : false,
      pixelSize: post ? [post.pixelWidth, post.pixelHeight] : null,
      // SB-033: composer stats (tier/width/height/bloom/passes/drawCalls/bytes)
      // + the dynamic switch bookkeeping the hysteresis harness reads.
      stats: (() => { try { return post?.getStats() || null; } catch { return null; } })(),
      qualitySync: {
        hysteresis: POST_QUALITY_HYSTERESIS, changedAt: postQualityChangedAt,
        dynTime, dynTier, desired: desiredPostQuality(),
      },
      grade: post ? { ...post.grade } : null,
      reduced: !!(post && post._reduced), reducedMotion: applied.reducedMotion,
      dashKick, warm: warmGrade, storm: stormLevel,
      fog: scene.fog ? { color: scene.fog.color.getHexString(), near: scene.fog.near, far: scene.fog.far } : null,
      sun: sun.color.getHexString(),
      district: world?.atmosphere?.district || null,
      target: world?.atmosphere ? {
        fog: world.atmosphere.fogColor.getHexString(),
        sun: world.atmosphere.sunColor.getHexString(),
        density: world.atmosphere.fogDensity,
        near: world.atmosphere.fogNear, far: world.atmosphere.fogFar,
      } : null,
    }),
    // SB-033 QA: force a post tier (also restarts the hysteresis window so the
    // dynamic sync doesn't immediately undo it) and read the composer stats.
    setPostQuality: (name) => {
      if (!post || !["high", "medium", "low"].includes(name)) return post?.quality || null;
      try { post.setQuality(name); } catch { return post?.quality || null; }
      postQualityTier = post.quality;
      postQualityChangedAt = dynTime;
      try { fx.setQuality(postQualityTier); } catch {}
      return postQualityTier;
    },
    getPostStats: () => { try { return post?.getStats() || null; } catch { return null; } },
    // SB-021 QA: the canonical input every source funnels into, plus the
    // tuning values so a harness can read the final scheme.
    getInput: () => ({ ..._input }),
    getControls: () => ({ ACCEL, DRAG, MAX_SPEED, MAX_THROTTLE, THROTTLE_BOOST, TURN, BRAKE_ASSIST, deadzone: PAD_DEADZONE }),
    // SB-028 QA: flight state, camera collision audit, pointer-lock aim, renderer quality.
    getFlight: () => ({
      forward: hero.forward.toArray(), position: hero.position.toArray(), velocity: hero.velocity.toArray(),
      speed: hero.velocity.length(), yaw: hero._yaw, pitch: hero._pitch, roll: hero._roll,
      yawRate: hero._yawRate, visPitch: hero._visPitch,
      pitchLimits: { up: 0.62, down: -0.98 },
    }),
    getCameraAudit: () => ({
      pos: camera.position.toArray(), fov: camera.fov, baseFov, bank,
      chaseDist: camPos.distanceTo(hero.position),
      pullIns: camPullIns, safetyPushes: camSafetyPushes,
      audit: { on: qaCamAudit, frames: qaCamFrames, towerHits: qaCamTowerHits, maxPush: qaCamMaxPush },
    }),
    snapCamera, // SB-028 QA: re-seat the chase camera (used by the pull-in proof)
    startCamAudit: () => {
      qaCamAudit = true; qaCamTowerHits = 0; qaCamFrames = 0; qaCamMaxPush = 0;
      camPullIns = 0; camSafetyPushes = 0;
    },
    stopCamAudit: () => {
      qaCamAudit = false;
      return { frames: qaCamFrames, towerHits: qaCamTowerHits, maxPush: qaCamMaxPush, pullIns: camPullIns, safetyPushes: camSafetyPushes };
    },
    getAim: () => ({
      locked: pointerLocked, x: aim.x, y: aim.y,
      sens: (() => { try { return applied.sensitivity; } catch { return 1; } })(),
      chip: aimChipText, chipHidden: aimChip.hidden,
      bodyClass: document.body.classList.contains("mouse-aim"),
    }),
    getRendererInfo: () => ({
      toneMapping: renderer.toneMapping, exposure: renderer.toneMappingExposure,
      colorSpace: renderer.outputColorSpace, shadows: renderer.shadowMap.enabled,
      shadowType: renderer.shadowMap.type, sunCast: sun.castShadow,
      shadowSize: sun.shadow.mapSize.toArray(),
      calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      pixelRatio: renderer.getPixelRatio(),
    }),
    setTimeLeft: (s) => { timeLeft = s; },
    setDynForcedMs: (ms) => { dynForcedMs = ms; }, // SB-012 QA: force measured frame ms (null = real dt)
    setFrozen: (v) => { qaFrozen = !!v; }, // SB-027 QA: freeze sim, keep rendering for posed screenshots
    getFrozen: () => qaFrozen,
    // SB-027 QA: pursuit reactions, settings application, wave-5 FX wiring.
    getPursuer: () => ({
      active: (() => { try { return (world.pursuers || []).length; } catch { return 0; } })(),
      warns: pursuerWarns, hits: pursuerHits, dodges: pursuerDodges,
      hitCd: pursuerHitCd, warnCd: pursuerWarnCd,
      warnedIds: [...pursuerWarnedAt.keys()], dodgedIds: [...pursuerDodgeIds],
      warningOn: !!els.pursuerWarning?.classList.contains("on"),
    }),
    getSettings: () => ({
      settings: { ...(meta.settings || {}) },
      applied: { ...applied },
      muted: !!meta.muted,
      baseFov, cameraFov: camera.fov,
      highContrast: document.body.classList.contains("high-contrast"),
      reduceMotion: document.body.classList.contains("reduce-motion"),
      fxReducedMotion: !!fx.reducedMotion,
      colorblind: lastPaletteMode,
      ringColors: (() => { try { return (world.rings || []).map((r) => r?.mesh?.material?.color?.getHexString?.() || null); } catch { return []; } })(),
      panelOpen: settingsOpen,
    }),
    getWiring: () => ({ ...wireCounts }),
    getState: () => ({
      state, score, combo, comboT, timeLeft, elapsed, stats: { ...stats },
      mode, modeSeconds: modeDef().seconds, best: bestForMode(), bests: { ...meta.bests },
      bonusShards, missionsDone, shardsEarned: shardsEarned(),
      frenzy: frenzyStartScore !== null, frenzyStartScore,
      featherHint: featherHintOn, featherSeen: featherHintSeen(), // SB-012 QA reads (SB-017: meta-backed)
      photo: { active: photoMode, returnState: photoReturnState, theta: photoTheta, phi: photoPhi, radius: photoRadius }, // SB-017 QA
      victory: (() => { try { return { on: !!hero._victoryOn, blend: hero._victory || 0 }; } catch { return { on: false, blend: 0 }; } })(), // SB-024 x SB-027 QA
      steer: { x: steer.mx, y: steer.my, z: steer.mz },
      dynRes: { tier: dynTier, tiers: [...DYN_TIERS], pixelRatio: renderer.getPixelRatio(), cap: pixelRatioCap() },
      mission: mission ? { label: mission.def.label, kind: mission.def.kind, progress: mission.progress, target: mission.def.target, reward: mission.def.reward, done: mission.done, endsIn: Math.max(0, mission.endsAt - elapsed) } : null,
    }),
    // SB-037 QA: the Storm Warden fight surface. Read everything the acceptance
    // harness checks (HUD, hp, phase pips, slam outcomes, VFX/audio wiring) and
    // drive the fight without a 60s flight: warp, strike, set hp, fake a slam.
    getBoss: () => {
      const b = bossApi();
      return {
        present: !!b,
        active: !!(b && b.active), engaged: bossEngaged, defeated: bossDefeated,
        hp01: b ? b.hp01 : null, phase: b ? b.phase : null,
        pos: b ? b.pos.toArray() : null, dist: b ? bossDistance() : null,
        radius: b ? b.radius : null,
        telegraphs: b && b.telegraphs ? b.telegraphs.length : 0,
        hudShown: !!els.bossHud && !els.bossHud.hidden,
        hudFill: bossFill01, hudPhase: els.bossPhase ? els.bossPhase.textContent : "",
        phasePips: bossPipsShown,
        warningOn: bossWarningOn,
        warningDanger: els.bossWarning ? els.bossWarning.style.getPropertyValue("--danger") : null,
        bannerOn: !!els.bossBanner?.classList.contains("on"),
        bannerText: els.bossBanner ? els.bossBanner.textContent : "",
        victoryShown: !!els.bossVictory && !els.bossVictory.hidden,
        strikes: bossWiring.strikes, hits: bossHits, lastStrike: strikeKind,
        slamsInside: bossSlamsInside, slamsOutside: bossSlamsOutside,
        phaseEvents: bossPhaseEvents,
        invuln: heroInvulnT, phaseGradeKick,
        intensity: lastBossIntensity,
        postAberration: post && post.grade ? post.grade.aberration : null,
        score,
        wiring: { ...bossWiring },
      };
    },
    // Teleport in front of the Warden and re-seat the camera.
    warpToBoss: (dist = 8) => {
      const b = bossApi();
      if (!b) return null;
      const d = Number.isFinite(dist) ? dist : 8;
      hero.position.copy(b.pos).addScaledVector(hero.forward, -d);
      hero.position.y = Math.min(world.bounds.top - 2, b.pos.y - 2);
      hero.velocity.set(0, 0, 0);
      snapCamera();
      return { hero: hero.position.toArray(), boss: b.pos.toArray() };
    },
    strikeBoss: (kind) => doStrike(kind), // queue through the real strike path
    setBossHp: (v) => {
      const b = bossApi();
      if (!b) return null;
      b.hp01 = THREE.MathUtils.clamp(Number(v) || 0, 0, 1);
      if (b.hp01 <= 0) b.phase = 3; // skip the phase machine's catch-up events
      return b.hp01;
    },
    // Dispatch a slam through the same onBossEvent bridge the world uses, so
    // the inside/outside reactions are tested exactly as wired.
    slamBoss: (atHero = true) => {
      const rec = { pos: new THREE.Vector3(), radius: 8, ttl: 0, kind: "ring" };
      rec.pos.copy(hero.position);
      if (!atHero) rec.pos.x += 30;
      rec.pos.y = 0.14;
      if (typeof world.onBossEvent === "function") world.onBossEvent("slam", rec);
      return { x: rec.pos.x, y: rec.pos.y, z: rec.pos.z, radius: rec.radius };
    },
  };
} catch {}

// SB-037: bridge the Warden's world events (telegraph/slam/phase) into main
// before the loop starts; resetBossFight() below seeds the HUD/intensity state.
if (world && typeof world === "object") world.onBossEvent = onBossEvent;
buildSettingsUI(); // SB-027: settings panel rows from the meta SETTINGS schema
applySettings();    // and push the saved values into the live game
resetRun();
setState("menu");
renderModeSelect();
frame();
