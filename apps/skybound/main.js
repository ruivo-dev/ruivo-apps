// SB-001 built this file: renderer, spring chase camera, HUD/menus, run loop, input.
// SB-053 owns the R3 comic-action layer here: rooftop land/run/jump, citizen
// rescue, the 3-step quest chain, POW bursts and the comic post preset.
// Contract: docs/skybound-design.md - hero/world/fx/meta APIs used exactly as frozen there.
import * as THREE from "./three.module.min.js";
import { Hero } from "./hero.js";
import { World } from "./world.js";
import { FX, Sound } from "./fx.js";
import { loadMeta, saveMeta, addScore, dailySeed, UPGRADES, multipliers, nextCost, buyUpgrade, normalizeMeta, modeBest, setModeBest, SETTINGS, SETTING_KEYS, getSetting, setSetting, paletteFor, GEAR, CONTRACTS, nextUnlock, mulberry32 } from "./meta.js";
import { SKYBOUND_VERSION } from "./version.js";
import { createSkyboundOnline } from "./net.js"; // SB-015: SB-014 online client (daily board + ghosts)
import { createPost, defaultGrade } from "./post.js"; // SB-032: core-only post composer (SB-031)

/* ---------------- SB-042 control tuning ----------------
   The authoritative control spec is CONTROL_V4 below (input) plus §2.7 of
   docs/skybound-redesign-r2.md (flight values live in hero.js/SB-043).
   BRAKE_ASSIST is the one input-layer brake damping kept from SB-021: it is
   what lets a brake hold stop in well under 0.6 s while hero.js keeps its own
   air brake. No key drives it; it follows the §2.2 brake field. */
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

/* ---------------- SB-044 fun loop v2 state (declared before applyUpgrades) ----------------
   FLOW 0-100 -> OVERDRIVE at 100; LINK is the ring chain 1..5. Exact §3.2/§3.3
   values; the behaviour lives with the rest of the loop later in the file. */
const FLOW_MAX = 100;
const FLOW = Object.freeze({
  RING: 8,            // × link
  NEAR_MISS: 6,       // once per 0.8 s
  PURSUER_DODGE: 12,
  STORM_NEAR: 15,
  SMASH: 5,
  SPEED: 1.5,         // per second above 0.8·max
  WALL_HIT: -25,
  HIT: -40,           // pursuer / lightning
  RING_MISS: -4,
  NEAR_MISS_GAP: 0.8,
  OVERDRIVE_SECONDS: 4,
  DRAIN_PER_SEC: 25,
  SPEED_BONUS: 0.15,
});
const LINK = Object.freeze({ MAX: 5, WINDOW: 2.5, SPEED_KICK: 2 });
const LOOP_HARD_MAX = 68; // mirrors hero.js HARD_MAX (hero.js is SB-043's file)
let flow = 0, overdriveT = 0, overdriveAbsorbed = false, overdriveStarts = 0;
let link = 1, linkT = 0, nearMissFlowAt = -1, baseThrust = 1;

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
  score: $("score"), timer: $("timer"),
  overlay: $("overlay"), overlayTitle: $("overlay-title"), overlayText: $("overlay-text"),
  playBtn: $("play-btn"), toMenuBtn: $("to-menu-btn"), muteBtn: $("mute-btn"), pauseBtn: $("pause-btn"),
  photoBtn: $("photo-btn"), pausePhotoBtn: $("pause-photo-btn"),
  photoBar: $("photo-bar"), photoCaptureBtn: $("photo-capture-btn"), photoResumeBtn: $("photo-resume-btn"), photoFlash: $("photo-flash"),
  pauseOverlay: $("pause-overlay"), resumeBtn: $("resume-btn"),
  pauseRestartBtn: $("pause-restart-btn"), pauseMenuBtn: $("pause-menu-btn"),
  runStats: $("run-stats"), shop: $("shop"), shopRow: $("shop-row"), shopShards: $("shop-shards"), versionNote: $("version-note"),
  featherHint: $("feather-hint"),
  onlinePanel: $("online-panel"), board: $("leaderboard"), boardStatus: $("board-status"),
  boardSeed: $("board-seed"), yourRank: $("your-rank"), pilotName: $("pilot-name"),
  saveNameBtn: $("save-name-btn"), nameStatus: $("name-status"),
  ghostChip: $("ghost-chip"), ghostName: $("ghost-name"),
  pops: $("pops"), stick: $("stick"), stickKnob: $("stick-knob"),
  dashBtn: $("dash-btn"), brakeBtn: $("brake-btn"), boostBtn: $("boost-btn"),
  // SB-042/044 HUD: reticle (flow arc + link numeral + dash pip), one
  // contextual prompt, ground warning, contract line, touch pause.
  reticle: $("reticle"), flowArc: $("flow-arc"), dashPip: $("dash-pip"), linkNum: $("link-num"),
  ctxPrompt: $("ctx-prompt"), groundGlow: $("ground-glow"),
  contractLine: $("contract-line"), contractText: $("contract-text"), contractFill: $("contract-fill"),
  contractSelect: $("contract-select"),
  pauseFab: $("pause-fab"),
  // SB-044 results v2 (one primary action, gear pick, splits, unlock bar).
  results: $("results-v2"), resRun: $("res-run"), resScore: $("res-score"), resDelta: $("res-delta"),
  resSplits: $("res-splits"), gearRow: $("gear-row"), gearReroll: $("gear-reroll"), gearCharge: $("gear-charge"),
  unlockName: $("unlock-name"), unlockPct: $("unlock-pct"), unlockFill: $("unlock-fill"),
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
  baseThrust = m.thrust;
  hero.upgrades = { ...(hero.upgrades || {}), thrust: overdriveActive() ? m.thrust * (1 + FLOW.SPEED_BONUS) : m.thrust, dash: dashDivisor, dashCd: m.dashCd };
  // §2.5: the magnet is an upgrade toy, not the baseline - level 0 has no pull
  // unless the Lodestone gear is equipped (SB-044).
  magnetRadius = magnetLevel() > 0 ? MAGNET_BASE_RADIUS * m.magnetRadius : (gearActive("lodestone") ? MAGNET_BASE_RADIUS : 0);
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
let score = 0, timeLeft = 90;
const stats = { rings: 0, smashes: 0, rescues: 0, nearMiss: 0, dodges: 0 };

/* ---------------- SB-044 fun loop v2: FLOW -> OVERDRIVE, ring LINK ----------------
   Exact §3.2 / §3.3 values (state lives above, before applyUpgrades). FLOW is
   the one meter: every skim feeds it, every hit drains it, 100 spends 4 s of
   OVERDRIVE (score ×2, speed +15%, one hit absorbed). LINK is the ring chain
   1..5: a miss drops one, a wall hit two. */
function overdriveActive() { return overdriveT > 0; }
function linkMult() { return 1 + 0.375 * (link - 1); } // ×1 .. ×2.5
// SB-046: the fun loop's music tier (0..3). OVERDRIVE opens the score fully; a
// live LINK chain lifts it (link 3-4 = +1, 5 = +2); FLOW fills the rest.
const FLOW_TIER_EDGES = [25, 50, 75];
function flowTier() {
  if (overdriveActive()) return 3;
  let t = 0;
  if (flow >= FLOW_TIER_EDGES[2]) t = 3;
  else if (flow >= FLOW_TIER_EDGES[1]) t = 2;
  else if (flow >= FLOW_TIER_EDGES[0]) t = 1;
  const lift = linkT > 0 ? Math.min(2, Math.floor((link - 1) / 2)) : 0;
  return Math.min(3, t + lift);
}
function gearActive(id) { return !!id && meta.gearEquipped === id; }
function renderLink() {
  const txt = link > 1 ? `LINK ${link}` : "";
  if (els.linkNum && hudCache.link !== txt) { hudCache.link = txt; els.linkNum.textContent = txt; }
}
function addFlow(amount) {
  if (!(amount > 0)) { flow = Math.max(0, flow + (Number(amount) || 0)); return flow; }
  if (overdriveActive()) return flow; // the meter is draining; new gains wait
  flow = Math.min(FLOW_MAX, flow + amount);
  if (flow >= FLOW_MAX) startOverdrive();
  return flow;
}
function startOverdrive() {
  flow = FLOW_MAX;
  overdriveStarts++;
  overdriveT = FLOW.OVERDRIVE_SECONDS + (gearActive("longFuse") ? 2 : 0);
  overdriveAbsorbed = false;
  hero.upgrades.thrust = baseThrust * (1 + FLOW.SPEED_BONUS);
  document.body.classList.add("overdrive");
  popup("OVERDRIVE", null, "great");
  sfx("pickup", 9);
  try { fx.burst(hero.position, 0xffffff, 30, 12); } catch {}
  recordContractEvent("overdrive");
}
function endOverdrive() {
  overdriveT = 0;
  hero.upgrades.thrust = baseThrust;
  document.body.classList.remove("overdrive");
}
function updateOverdrive(dt) {
  if (overdriveT <= 0) return;
  overdriveT = Math.max(0, overdriveT - dt);
  flow = Math.max(0, flow - FLOW.DRAIN_PER_SEC * dt);
  if (overdriveT <= 0) endOverdrive();
}
// OVERDRIVE absorbs exactly one hit: no flow/link/score penalty, then it ends.
function absorbHit() {
  if (!overdriveActive() || overdriveAbsorbed) return false;
  overdriveAbsorbed = true;
  addShake(0.15);
  popup("ABSORBED", hero.position, "great");
  try { fx.burst(hero.position, 0xffffff, 16, 7); } catch {}
  return true;
}
function noteLinkRing() {
  if (linkT > 0) link = Math.min(LINK.MAX, link + 1);
  linkT = LINK.WINDOW;
  renderLink();
  hero.velocity.addScaledVector(hero.forward, LINK.SPEED_KICK * link); // §3.3 speed kick
}
function breakLink(drop) {
  link = Math.max(1, link - drop);
  linkT = 0;
  renderLink();
}
function resetLink() { link = 1; linkT = 0; renderLink(); }
function updateLink(dt) {
  if (linkT <= 0) return;
  linkT = Math.max(0, linkT - dt);
  if (linkT <= 0 && link > 1) { link = Math.max(1, link - 1); renderLink(); }
}

/* ---------------- SB-044 run contract (replaces rotating missions) ----------------
   One objective per run, chosen by the player in the menu. One line in the
   HUD, progress as a thin arc. Completion pays shards + a gear charge. */
let contract = null;
function startContract(id) {
  const def = CONTRACTS.find((c) => c.id === id) || CONTRACTS[0];
  contract = { def, progress: 0, done: false };
  renderContractHUD();
}
function renderContractHUD() {
  if (!contract) return;
  const d = contract.def;
  const n = Math.min(contract.progress, d.target);
  if (els.contractText) els.contractText.textContent = contract.done ? `${d.short} ✓` : `${d.short} ${n}/${d.target}`;
  if (els.contractFill) els.contractFill.style.width = `${Math.min(100, (n / d.target) * 100)}%`;
  els.contractLine?.classList.toggle("done", contract.done);
}
function recordContractEvent(kind) {
  if (!contract || contract.done) return;
  const d = contract.def;
  const hit = (d.id === "rings10" && kind === "ring") || (d.id === "near5" && kind === "nearMiss")
    || (d.id === "flow2" && kind === "overdrive") || (d.id === "rescue2" && kind === "rescue");
  if (!hit) return;
  contract.progress++;
  if (contract.progress >= d.target) completeContract();
  renderContractHUD();
}
function contractHit() { // a hit breaks the "clean" contracts
  if (!contract || contract.done) return;
  if (contract.def.id === "rings10" || contract.def.id === "near5") { contract.progress = 0; renderContractHUD(); }
}
function completeContract() {
  contract.done = true;
  meta.shards += contract.def.reward;
  meta.gearCharge += 1;
  saveMeta(meta);
  popup(`CONTRACT ✓ +${contract.def.reward}◆`, null, "great");
  sfx("pickup", 9);
  try { fx.burst(hero.position, 0xffd84d, 24, 9); } catch {}
}

/* ---------------- SB-044 gear pick (results screen) ---------------- */
let gearOffer = [];
function rollGearOffer() {
  const rng = mulberry32((0x9e3779b9 ^ ((meta.runs + 1) * 2654435761)) >>> 0);
  const pool = GEAR.map((g) => g.id).filter((id) => id !== meta.gearEquipped);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  gearOffer = pool.slice(0, 3);
  renderGearOffer();
}
function renderGearOffer() {
  if (!els.gearRow) return;
  els.gearRow.replaceChildren();
  for (const id of gearOffer) {
    const g = GEAR.find((x) => x.id === id);
    if (!g) continue;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gear-card" + (meta.gearEquipped === id ? " on" : "");
    btn.dataset.gear = id;
    const name = document.createElement("b"); name.textContent = g.name;
    const desc = document.createElement("span"); desc.textContent = g.desc;
    btn.append(name, desc);
    btn.addEventListener("click", () => pickGear(id));
    els.gearRow.append(btn);
  }
  if (els.gearCharge) els.gearCharge.textContent = meta.gearCharge;
  if (els.gearReroll) els.gearReroll.hidden = meta.gearCharge <= 0;
}
function pickGear(id) {
  if (!GEAR.some((g) => g.id === id)) return;
  meta.gearEquipped = id;
  if (!meta.gear.includes(id)) meta.gear.push(id);
  saveMeta(meta);
  sfx("ui");
  renderGearOffer();
}
function rerollGear() {
  if (meta.gearCharge <= 0) return;
  meta.gearCharge--;
  saveMeta(meta);
  sfx("ui");
  rollGearOffer();
}
els.gearReroll?.addEventListener("click", () => { rerollGear(); els.gearReroll.blur?.(); });

/* ---------------- SB-044 ghost splits + results v2 ---------------- */
const runSplits = {};
function noteSplit() {
  const n = stats.rings;
  if (n === 8 || n === 18 || n === 28) runSplits[n] = elapsed;
}
function fmtSplit(sec) {
  const s = Math.max(0, sec);
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}
function renderSplits(base) {
  if (!els.resSplits) return;
  els.resSplits.replaceChildren();
  for (const n of [8, 18, 28]) {
    const row = document.createElement("div");
    row.className = "res-split";
    const label = document.createElement("span"); label.className = "rs-ring"; label.textContent = `RING ${n}`;
    const val = document.createElement("span"); val.className = "rs-val";
    const mine = runSplits[n];
    const ref = base?.rings?.[n];
    if (Number.isFinite(mine) && Number.isFinite(ref)) {
      const d = mine - ref;
      if (Math.abs(d) < 0.05) { val.textContent = "even"; val.classList.add("even"); }
      else if (d < 0) { val.textContent = `ahead +${fmtSplit(-d)}`; val.classList.add("ahead"); }
      else { val.textContent = `behind −${fmtSplit(d)}`; val.classList.add("behind"); }
    } else { val.textContent = "--"; val.classList.add("none"); }
    row.append(label, val);
    els.resSplits.append(row);
  }
}
function renderResults(prevBest, prevSplits) {
  const delta = score - prevBest;
  if (els.resRun) els.resRun.textContent = `RUN ${meta.runs}`;
  if (els.resScore) els.resScore.textContent = score.toLocaleString();
  if (els.resDelta) {
    if (prevBest <= 0) els.resDelta.textContent = "first run on the board";
    else if (delta >= 0) els.resDelta.textContent = `+${delta.toLocaleString()} from best`;
    else {
      const avg = stats.rings > 0 ? Math.max(1, Math.round(score / stats.rings)) : 100;
      const short = Math.max(1, Math.ceil(-delta / avg));
      els.resDelta.textContent = `−${(-delta).toLocaleString()} from best · ${short} ring${short === 1 ? "" : "s"} from a new best`;
    }
  }
  renderSplits(prevSplits); // compare against the ghost you were chasing, not yourself
  rollGearOffer();
  const nu = nextUnlock(meta);
  if (els.unlockName) els.unlockName.textContent = nu.name;
  if (els.unlockPct) els.unlockPct.textContent = `${nu.pct}%`;
  if (els.unlockFill) els.unlockFill.style.width = `${nu.pct}%`;
}
function applyGear() {
  link = gearActive("headStart") ? 3 : 1;
  linkT = gearActive("headStart") ? LINK.WINDOW : 0;
  renderLink();
}

function setState(s) {
  state = s;
  document.body.dataset.state = s;
}
function sfx(name, arg) { try { sound[name]?.(arg); } catch {} }

/* ---------------- SB-020 game modes ----------------
   Classic: the original 90s rules. Storm Rush: 60s, the storm quarter is the
   playground and lightning hazards (world.hazards, SB-019) go live. Mode is a
   menu-time choice only; bests are tracked per mode in meta (bests.classic /
   bests.storm, migrated from the legacy numeric `best`). */
const MODES = {
  classic: {
    id: "classic", label: "CLASSIC", chip: "CLASSIC", seconds: 90,
    blurb: "Thread the rings. Skim the towers.<br>90 seconds. Keep the link alive.",
  },
  storm: {
    id: "storm", label: "STORM RUSH", chip: "⚡ STORM", seconds: 60,
    blurb: "Storm quarter. Lightning is live.<br>60 seconds. Dodge bolts, chase the flash.",
  },
};
let mode = "classic";
// Storm Rush run state (SB-020): counters for the HUD/report + per-hazard
// reaction keys so one strike pays at most once per kind per run.
let stormHits = 0, stormNears = 0, stormFlashes = 0, stormBlocked = 0, stormBlockedUnarmed = 0, stormBlockedOffscreen = 0, lastHazard = null, lastFlashAt = -1, lastFlashIntensity = 0;
const hazardHitKeys = new Set();
const hazardNearKeys = new Set();
const hazardBlockedKeys = new Set(); // SB-045: strikes already counted as unfair-blocked
let hazardQaId = 1;
let shake = 0, fovKick = 0, bank = 0, mxSmooth = 0;
let elapsed = 0, lastNearMiss = -1;
// SB-045 QA only: the run clock can be accelerated (headless SwiftShader runs
// at ~2 fps, far too slow to wait out a 90 s timeline). Simulation dt is
// untouched - only the pacing/timer clock advances faster.
let qaClockRate = 1;
// SB-021 canonical steer state: the smoothed {mx,my,mz} every source (WASD,
// arrows, gamepad stick, touch stick) funnels through in readInput(). Declared
// here so clearTransientInput can reset it across pause/run boundaries.
const steer = { mx: 0, my: 0, mz: 0 };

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

/* ---------------- SB-045 encounter pacing (main half) ----------------
   One pressure source at a time (§3.9). main owns the run clock, so it is the
   only place the timeline lives; world.setPacing() just flips the encounter
   switches it already exposes (storm cadence, pursuer pair, boss gate).
   Classic runs the full 90 s curve from the doc: first pursuer after the first
   smash (world-side gate), storm front at 40 s, hunter pair at 60 s, boss gate
   visible at 80 s. Storm Rush is the boss mode: its gate is open from takeoff,
   the storm front is already up, and the pair lands at half time. Every beat
   is timestamped in pacingLog for the harness (window.__skybound.getPacing). */
const PACING_BEATS = {
  classic: [
    { id: "stormFront", at: 40 },
    { id: "pair", at: 60 },
    { id: "bossGate", at: 80 },
  ],
  storm: [
    { id: "stormFront", at: 0 }, // the mode is the storm
    { id: "bossGate", at: 0 },   // boss gauntlet: the arena is live from takeoff
    { id: "pair", at: 30 },      // half-time pressure spike
  ],
};
const pacing = { stormFront: false, pair: false, bossGate: false };
const pacingLog = [];
let pacingCursor = 0, pacingFirstSmashLogged = false, pacingFirstPursuerLogged = false;

function logPacingEvent(beat) {
  pacingLog.push({ t: Math.round(elapsed * 100) / 100, beat, mode });
  if (pacingLog.length > 32) pacingLog.shift();
}

function resetPacing() {
  pacing.stormFront = false; pacing.pair = false; pacing.bossGate = false;
  pacingCursor = 0;
  pacingLog.length = 0;
  pacingFirstSmashLogged = false; pacingFirstPursuerLogged = false;
  try { world.setPacing(pacing); } catch {}
  logPacingEvent("runStart");
}

// Called every playing frame right after elapsed advances: fire every beat the
// clock has passed, in order (a long frame can never skip one).
function applyPacing() {
  const beats = PACING_BEATS[mode] || PACING_BEATS.classic;
  while (pacingCursor < beats.length && elapsed >= beats[pacingCursor].at) {
    const beat = beats[pacingCursor++];
    if (pacing[beat.id]) continue;
    pacing[beat.id] = true;
    try { world.setPacing({ [beat.id]: true }); } catch {}
    logPacingEvent(beat.id);
  }
}

// Teaching-gate + first-hunter evidence, read from the world after it steps.
function notePacingProgress() {
  if (!pacingFirstSmashLogged && world?._firstSmash) {
    pacingFirstSmashLogged = true;
    logPacingEvent("firstSmash");
  }
  if (!pacingFirstPursuerLogged && (world?.pursuers || []).length > 0) {
    pacingFirstPursuerLogged = true;
    logPacingEvent("firstPursuer");
  }
}

/* SB-044: the run contract picker (one objective per run, player-chosen). */
function renderContractSelect() {
  if (!els.contractSelect) return;
  els.contractSelect.value = meta.contract;
}
els.contractSelect?.addEventListener("change", () => {
  meta.contract = CONTRACTS.some((c) => c.id === els.contractSelect.value) ? els.contractSelect.value : CONTRACTS[0].id;
  saveMeta(meta);
  sfx("ui");
  startContract(meta.contract); // preview in the HUD line
  els.contractSelect.blur?.();
});
els.pauseFab?.addEventListener("click", () => { sfx("ui"); togglePause(); els.pauseFab.blur?.(); });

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
  score = 0; timeLeft = modeDef().seconds;
  stats.rings = stats.smashes = stats.rescues = stats.nearMiss = stats.dodges = 0;
  shake = 0; fovKick = 0; bank = 0; mxSmooth = 0;
  camYawOffset = 0; camPitchOffset = 0; camPathDelta = 0; camPush = 0; fovImpact = 0; // SB-042 camera v4
  elapsed = 0; lastNearMiss = -1;
  qaClockRate = 1;
  resetPacing(); // SB-045: fresh encounter timeline (also hides the boss gate)
  resetGround(); // SB-053: fresh rooftop verbs (flight state from hero.reset)
  resetQuest();  // SB-053: fresh 3-step chain + marker
  // SB-044 fun loop v2: fresh flow/link/overdrive, gear and contract.
  flow = 0; overdriveT = 0; overdriveAbsorbed = false; overdriveStarts = 0; nearMissFlowAt = -1;
  document.body.classList.remove("overdrive");
  for (const k of Object.keys(runSplits)) delete runSplits[k];
  applyUpgrades(); // gear can change the magnet between runs
  applyGear();
  trySound("setFlowTier", flowTier()); // SB-046: fresh score state (link gear may lift it)
  startContract(meta.contract);
  // SB-020 Storm Rush run state.
  stormHits = 0; stormNears = 0; stormFlashes = 0; stormBlocked = 0; stormBlockedUnarmed = 0; stormBlockedOffscreen = 0; lastHazard = null;
  hazardHitKeys.clear(); hazardNearKeys.clear(); hazardBlockedKeys.clear();
  // SB-027 wave-5 wiring state: pursuer reactions, strike flashes, splashes.
  pursuerWarns = 0; pursuerHits = 0; pursuerDodges = 0; pursuerBlocked = 0; pursuerBlockedGrace = 0; pursuerBlockedOffscreen = 0;
  pursuerHitCd = 0; pursuerWarnCd = 0; rainSplashAcc = 0;
  pursuerLastHit = null;
  pursuerWarnedAt.clear(); pursuerDodgeIds.clear(); pursuerSeenAt.clear(); pursuerBlockedIds.clear(); seenHazardIds.clear();
  lastFlashAt = -1; lastFlashIntensity = 0;
  clearTimeout(pursuerWarnTimer);
  els.pursuerWarning?.classList.remove("on");
  resetRingJudge(); // SB-042: pity/capture state for the fresh course
  snapCamera();
}
function clearTransientInput() {
  keys.clear();
  steer.mx = 0; steer.my = 0; steer.mz = 0; // SB-021: no stuck ramp across pause/run boundaries
  ixSm = 0; iySm = 0; // SB-042: the single intent ramp restarts neutral
  dashQueued = false;
  jumpQueued = false; // SB-053: no queued jump across pause/run boundaries
  strikeQueued = false; // SB-037: no queued strike across pause/run boundaries
  camYawOffset = 0; camPitchOffset = 0; camDragId = null; camStickHeld = false; // SB-042: no stuck camera look
  touch.active = false; touch.id = null; touch.mx = 0; touch.my = 0; touch.brake = false; touch.boost = false;
  els.stick?.classList.remove("on");
  els.dashBtn?.classList.remove("pressed");
  els.brakeBtn?.classList.remove("pressed");
  els.boostBtn?.classList.remove("pressed");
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
  renderQuest(); // SB-053: the chain chip follows the run state
  refreshQuestMarker(); // SB-053: marker only shows during a run
  popup("GO!", null, "great");
  // One contextual prompt, device-appropriate and short enough for 390 px.
  const coarse = (() => { try { return matchMedia("(pointer:coarse)").matches; } catch { return false; } })();
  showPrompt(coarse ? "STICK STEERS · AUTO-CRUISE" : "A/D TURN · W/S CLIMB/DIVE");
  showFeatherHint(); // SB-012: first-run only (localStorage flag), fine pointers only
}
function endRun() {
  if (photoMode) exitPhotoMode(); // SB-017
  if (state !== "playing") return;
  lastRunScore = score; lastRunSeconds = elapsed; // SB-015: snapshot for online settle
  logPacingEvent("runEnd"); // SB-045: timer/lose path evidence
  hideFeatherHint(); // SB-012: first run is over either way — don't flash it next run
  clearTransientInput();
  endOverdrive(); // no OVERDRIVE state across the results boundary
  trySound("setFlowTier", 0); // SB-046: results settle the score to the calm bed
  disarmBoss(); // SB-037: HUD/intensity off as the results panel comes up
  leaveGround(); // SB-053: results are a flight coast, never a rooftop run
  setQuestMarker(null); // SB-053: no marker behind the panel
  const questBonus = questShardBonus;
  const gained = shardsEarned(); // score/25 (contract rewards are banked when earned)
  meta.shards += gained + questBonus;
  meta.runs = (Number(meta.runs) || 0) + 1;
  const prevBest = bestForMode(); // before this run is written
  const prevSplits = meta.splits; // ghost to compare against on the results screen
  setModeBest(meta, mode, score); // SB-020: per-mode best (also keeps legacy meta.best in sync)
  try { addScore(meta, score, new Date().toISOString().slice(0, 10)); } catch { addScore(meta, score); }
  // SB-044 ghost splits: a new best run becomes the reference ghost.
  if (score > prevBest && Object.keys(runSplits).length) meta.splits = { score, rings: { ...runSplits } };
  saveMeta(meta);
  try { hero.playVictory?.(); } catch {} // SB-024 x SB-027: arms-up pose behind the panel
  clearTimeout(pursuerWarnTimer);
  els.pursuerWarning?.classList.remove("on");
  setState("over");
  renderModeSelect(); // per-mode best labels / chip reflect the new record
  renderQuest(); // SB-053: hide the run chain chip
  els.overlayTitle.textContent = "TIME UP";
  els.overlayText.innerHTML = "";
  els.runStats.hidden = true;           // no stat wall (§3.7)
  els.shop.hidden = true;               // NO shop on results (§3.7)
  if (els.results) els.results.hidden = false;
  els.playBtn.textContent = "AGAIN";   // ONE primary action
  els.toMenuBtn.hidden = false;
  // SB-015: flush score+ghost in the background; the board itself now lives in
  // the menu (§3.7 moved it off results), so the panel stays hidden here.
  hideGhostMarker();
  if (els.onlinePanel) els.onlinePanel.hidden = true;
  syncPilotNameInput();
  if (els.board) els.board.replaceChildren();
  if (els.boardStatus) els.boardStatus.textContent = "Loading today's board…";
  if (els.yourRank) els.yourRank.hidden = true;
  void settleOnlineRun(lastRunScore, lastRunSeconds);
  renderResults(prevBest, prevSplits); // headline, splits, gear pick, next-unlock bar
  if (questBonus > 0 && els.resDelta) els.resDelta.textContent += ` · quest +${questBonus}◆`;
  els.overlay.classList.remove("hidden");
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
  renderQuest(); // SB-053: chain chip hidden in the menu
  els.pauseOverlay.classList.add("hidden");
  els.overlayTitle.textContent = "Fly, hero.";
  els.overlayText.innerHTML = modeDef().blurb;
  els.runStats.hidden = true;
  if (els.results) els.results.hidden = true;
  if (els.onlinePanel) els.onlinePanel.hidden = false; // SB-044: the board lives in the menu now
  hideGhostMarker();
  els.shop.hidden = false;
  els.playBtn.textContent = "Take off";
  els.toMenuBtn.hidden = true;
  els.overlay.classList.remove("hidden");
  renderModeSelect();
  renderContractSelect();
  renderShop();
  void refreshLeaderboard(lastRunScore);
}

els.playBtn.addEventListener("click", () => { sfx("ui"); startRun(); });
els.toMenuBtn.addEventListener("click", () => { sfx("ui"); goMenu(); });
els.resumeBtn.addEventListener("click", () => { sfx("ui"); resumeGame(); });
els.pauseRestartBtn.addEventListener("click", () => { sfx("ui"); startRun(); });
els.pauseMenuBtn.addEventListener("click", () => { sfx("ui"); goMenu(); });
els.pauseBtn?.addEventListener("click", () => { sfx("ui"); togglePause(); els.pauseBtn.blur?.(); });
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
els.muteBtn?.addEventListener("click", () => { toggleMute(); els.muteBtn.blur?.(); });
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
/* SB-044 scoring: base values from the design doc, multiplied by the ring
   LINK (rings only, ×1..×2.5) and by OVERDRIVE (everything, ×2). No combo
   chain any more - §3.3 replaced it with link, and flow/overdrive replaced
   frenzy. */
const SCORE = { rings: 100, smashes: 150, rescues: 300, nearMiss: 50 };
function scoreMult() { return overdriveActive() ? 2 : 1; }
function addShake(a) { shake = Math.min(CAM_SHAKE_MAX, shake + a); }
function shardsEarned() { return Math.floor(score / 25); }
function addHit(base, pos, colorHex, label, kind, n = 24, speed = 8, skipBurst = false) {
  const mult = (kind === "rings" ? linkMult() : 1) * scoreMult();
  const pts = Math.round(base * mult);
  score += pts;
  if (kind) stats[kind] = (stats[kind] || 0) + 1;
  if (pos) {
    if (!skipBurst) { try { fx.burst(pos, colorHex, n, speed); } catch {} }
    popup(`${label} +${pts}`, pos, pts >= 300 ? "great" : "good");
  }
  return pts;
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
  ringImpact(); // SB-042 camera v4: 1-frame FOV -2 + 2 u push-in
  noteLinkRing(); // §3.3: link 1..5, +2 u/s per link
  addFlow(FLOW.RING * link); // §3.2: +8 × link
  addHit(SCORE.rings, pos, ringHex, "RING", "rings", 26, 9);
  if (gearActive("slipstream")) { try { hero._dashCd = 0; hero._dashT = 0; } catch {} } // gear: dash refund
  noteSplit(); // results v2 ghost splits at ring 8/18/28
  recordContractEvent("ring");
  tryFx("ringShatter", pos, ringHex); // SB-025 x SB-027: torus fragments on pickup
  sfx("pickup", link);
  comicRingWord(); // SB-053: ZING! comic burst
};
world.onSmash = (item) => {
  if (!item || item._scored || state !== "playing") return;
  item.taken = true; item._scored = true;
  const pos = itemPos(item);
  const useSmashFx = typeof fx.smashFX === "function"; // SB-004: burst+debris+shockwave+kick in one call
  addHit(SCORE.smashes, pos, 0xffb020, "SMASH", "smashes", 40, 12, useSmashFx);
  addFlow(FLOW.SMASH); // §3.2: billboard smash +5
  if (useSmashFx) { try { fx.smashFX(pos, 0xffb020); } catch {} }
  else { try { fx.shockwave?.(pos, 0xffb020); } catch {} try { fx.kick?.(0.35); } catch {} }
  addShake(0.2);
  sfx("smash");
  comicSmashWord(pos); // SB-053: POW! + quest step
};
world.onRescue = (d) => {
  if (!d || d._scored || state !== "playing") return;
  d.taken = true; d._scored = true;
  try { d.state = "rescued"; } catch {}
  const pos = itemPos(d);
  addHit(SCORE.rescues, pos, 0x7cfc9a, "RESCUED", "rescues", 30, 8);
  recordContractEvent("rescue");
  try { fx.shockwave?.(pos, 0x7cfc9a); } catch {}
  sfx("rescue");
  comicRescueWord(pos); // SB-053: BAM! + quest step
};

hero.onEvent = (kind, data) => {
  if (state !== "playing") return; // game-over victory coasting must not score
  if (kind === "dash") {
    fovKick = CAM_FOV_DASH;
    dashKick = 1; // SB-032: brief post-grade punch (suppressed under reduced motion)
    addShake(0.05);
    // SB-025 x SB-027: exact hero-space afterimages (dashKick's built-in copies
    // are camera-relative; with hero data available we prefer the real thing).
    if (typeof fx.dashAfterimages === "function") {
      tryFx("dashAfterimages", hero.position, hero.velocity);
      try { fx.kick?.(0.15); } catch {}
    } else if (typeof fx.dashKick === "function") { try { fx.dashKick(); } catch {} }
    else { try { fx.kick?.(0.15); } catch {} }
    sfx("dash");
  } else if (kind === "wallHit") {
    if (absorbHit()) { addShake(0.2); sfx("smash"); return; } // OVERDRIVE eats one hit
    if (link > 1) popup("WALL HIT · LINK LOST", hero.position, "bad");
    breakLink(2); // §3.3: wall hit drops link by 2
    addFlow(FLOW.WALL_HIT); // §3.2: -25
    contractHit();
    addShake(0.5);
    try { fx.kick?.(0.5); } catch {}
    sfx("smash");
  } else if (kind === "nearMiss") {
    if (elapsed - lastNearMiss < 0.3) return; // throttle sfx/popup spam, scoring follows hero's edge events
    lastNearMiss = elapsed;
    const pos = data?.pos || itemPos(data) || hero.position;
    // §3.2: near-miss feeds FLOW (+6, once per 0.8 s; Afterglow gear doubles).
    if (elapsed - nearMissFlowAt >= FLOW.NEAR_MISS_GAP) {
      nearMissFlowAt = elapsed;
      addFlow(FLOW.NEAR_MISS * (gearActive("afterglow") ? 2 : 1));
      recordContractEvent("nearMiss");
    }
    addHit(SCORE.nearMiss, pos, 0xffffff, "NEAR MISS", "nearMiss", 10, 6);
    if (typeof sound.nearMiss === "function") sfx("nearMiss"); else sfx("pickup", link);
  }
};

/* ============================================================================
   SB-053: COMIC ACTION VERBS - rooftop land / run / jump, citizen rescue,
   3-step quest chain, comic post preset and POW bursts.
   This file is SB-053's only owned file, so every cross-file call is guarded:
   the game must run standalone on v0.11 modules and light up when the R3
   comic modules land (contracts from SB-049/050/051/052):
     world.citizens[]                  pooled { pos, radius, id, state }
     world.onCitizen(citizen)          fired once by the world on rescue
     world.setQuestTarget({pos,kind}|null)   one floating comic marker
     hero.grounded, hero.land(), hero.jump()  ground verbs (read-only bool)
     post.setComic(presetOrNull), post.setFilter(id), post.filter
     .pow element: class "show" + data-word  (comic HUD burst contract)
   ========================================================================== */

/* ---------------- Ground probe: collideSphere down + collider tops ----------------
   hero.position is the body centre (hero.js collision radius 0.85). A floor is
   "under" the hero when either an AABB top sits below it inside reach, or a
   small sphere dropped below the body is pushed back up by a horizontal-ish
   surface. The same probe is used for landing, running and walking off edges. */
const GROUND = Object.freeze({
  PROBE_R: 0.28, PROBE_DROP: 1.15, REACH: 1.45, FOOT_PAD: 0.45, SNAP_UP: 0.2,
  STAND: 0.92, LAND_GAP: 1.3, LEAVE_GAP: 1.25,
  LAND_MAX_VY: 1.0, LAND_MAX_SPEED: 42, LAND_SOFT_SPEED: 22,
  COYOTE: 0.35, JUMP_VY: 12.5, JUMP_FORWARD: 3.5, MAX_RUN: 26, DUST_GAP: 0.14,
});
let groundMode = false, groundY = 0, coyoteT = 0, jumpQueued = false;
let landCount = 0, jumpCount = 0, runDustT = 0;
const _gProbe = new THREE.Vector3();
const _gNormal = new THREE.Vector3();
const _groundInput = { ix: 0, iy: 0, boost: false, brake: false, dash: false };

function floorUnder(pos) {
  let floor = null;
  const reach = GROUND.REACH;
  try {
    for (const c of world.colliders || []) {
      if (!c || !c.min || !c.max) continue;
      if (pos.x < c.min.x - GROUND.FOOT_PAD || pos.x > c.max.x + GROUND.FOOT_PAD) continue;
      if (pos.z < c.min.z - GROUND.FOOT_PAD || pos.z > c.max.z + GROUND.FOOT_PAD) continue;
      const top = c.max.y;
      if (!Number.isFinite(top)) continue;
      if (top > pos.y + GROUND.SNAP_UP) continue;   // it is a wall beside us, not a floor
      if (top < pos.y - reach) continue;            // too far below
      if (floor === null || top > floor) floor = top;
    }
  } catch {}
  if (typeof world.collideSphere === "function") {
    _gProbe.copy(pos); _gProbe.y -= GROUND.PROBE_DROP;
    _gNormal.set(0, 1, 0);
    try {
      if (world.collideSphere(_gProbe, GROUND.PROBE_R, _gNormal) && _gNormal.y > 0.6) {
        const fy = _gProbe.y - GROUND.PROBE_R; // pushed to top + radius: recover the top
        if (fy <= pos.y + GROUND.SNAP_UP && (floor === null || fy > floor)) floor = fy;
      }
    } catch {}
  }
  if (pos.y <= reach && (floor === null || floor < 0)) floor = 0; // street plane
  return floor;
}

function resetGround() {
  groundMode = false; groundY = 0; coyoteT = 0; jumpQueued = false; runDustT = 0;
  landCount = 0; jumpCount = 0;
}

function beginGround(floor) {
  groundMode = true; groundY = floor; coyoteT = 0; landCount++;
  hero.position.y = floor + GROUND.STAND;
  hero.velocity.y = 0;
  if (typeof hero.land === "function") { try { hero.land(); } catch {} }
  try { hero.grounded = true; } catch {} // read-only on SB-051: land() owns it there
  _gProbe.set(hero.position.x, floor + 0.1, hero.position.z);
  try { fx.burst(_gProbe, 0xffffff, 14, 5); } catch {}
  if (!trySound("land")) sfx("ui");
}

function leaveGround() {
  if (!groundMode) return;
  groundMode = false; coyoteT = GROUND.COYOTE;
  try { hero.grounded = false; } catch {}
}

function doGroundJump() {
  let ok = true;
  const heroJump = typeof hero.jump === "function";
  if (heroJump) { try { ok = hero.jump() !== false; } catch { ok = true; } }
  if (!ok) return false;
  jumpCount++;
  // SB-051 owns the vertical spring when its verb exists; the v0.11 hero has
  // no ground model, so main supplies the hop. Forward carry helps both.
  if (!heroJump) hero.velocity.y = Math.max(hero.velocity.y, GROUND.JUMP_VY);
  hero.velocity.addScaledVector(hero.forward, GROUND.JUMP_FORWARD);
  groundMode = false; coyoteT = GROUND.COYOTE;
  try { hero.grounded = false; } catch {}
  _gProbe.set(hero.position.x, Math.max(0.1, hero.position.y - GROUND.STAND + 0.1), hero.position.z);
  try { fx.burst(_gProbe, 0xa5f3fc, 18, 7); } catch {}
  if (!trySound("jump")) sfx("dash");
  return true;
}

function tryLand(input) {
  if (groundMode || coyoteT > 0 || state !== "playing") return false;
  if (input?.boost) return false;
  const v = hero.velocity;
  if (v.y > GROUND.LAND_MAX_VY && !input?.brake) return false;
  if (Math.hypot(v.x, v.z) > GROUND.LAND_MAX_SPEED && !input?.brake) return false;
  // Deliberate touchdown only: brake, a real descent, or slow flight. A fast
  // level skim over a roof must stay flight (fun-loop first).
  if (!(input?.brake || v.y < -1.5 || Math.hypot(v.x, v.z) < GROUND.LAND_SOFT_SPEED)) return false;
  const floor = floorUnder(hero.position);
  if (floor === null) return false;
  if (hero.position.y - floor > GROUND.LAND_GAP) return false;
  beginGround(floor);
  return true;
}

// Called before hero.update: resolves the landing/jump edges and hands hero.js
// the SAME frozen intent vector (iy is zeroed on foot: up = jump, not climb).
function groundStep(dt, input) {
  const wantJump = jumpQueued || !!input?.dash;
  jumpQueued = false;
  if (coyoteT > 0) coyoteT = Math.max(0, coyoteT - dt);
  if (groundMode) {
    const floor = floorUnder(hero.position);
    if (floor === null || hero.position.y - floor > GROUND.LEAVE_GAP) leaveGround();
  } else {
    tryLand(input);
  }
  if (groundMode) {
    if (wantJump && doGroundJump()) {
      // Takeoff frame: no dash (Space was the jump), but keep the held
      // direction so W keeps climbing after the hop.
      _groundInput.ix = input?.ix || 0; _groundInput.iy = input?.iy || 0;
      _groundInput.boost = !!input?.boost; _groundInput.brake = !!input?.brake; _groundInput.dash = false;
      return { input: _groundInput, grounded: false };
    }
    _groundInput.ix = input?.ix || 0; _groundInput.iy = 0;
    _groundInput.boost = false; _groundInput.brake = !!input?.brake; _groundInput.dash = false;
    return { input: _groundInput, grounded: true };
  }
  return { input, grounded: false };
}

// Called after hero.update: keep the run glued to the roof, cap the run speed
// and kick up dust. Walking off the edge hands control back to flight.
// When SB-051 is present (hero.land is its verb) the hero owns its grounded
// vertical spring, so main only catches a sink-through; the v0.11 hero has no
// ground model and gets the hard pin.
function groundPin(dt) {
  if (!groundMode) return;
  const floor = floorUnder(hero.position);
  if (floor === null || hero.position.y - floor > GROUND.LEAVE_GAP) { leaveGround(); return; }
  groundY = floor;
  if (typeof hero.land === "function") {
    if (hero.position.y < floor + 0.5) hero.position.y = floor + GROUND.STAND; // safety only
  } else {
    hero.position.y = floor + GROUND.STAND;
    if (hero.velocity.y < 0) hero.velocity.y = 0;
  }
  const hs = Math.hypot(hero.velocity.x, hero.velocity.z);
  if (hs > GROUND.MAX_RUN) {
    const k = GROUND.MAX_RUN / hs;
    hero.velocity.x *= k; hero.velocity.z *= k;
  }
  runDustT += dt;
  if (hs > 7 && runDustT >= GROUND.DUST_GAP) {
    runDustT = 0;
    _gProbe.set(hero.position.x, floor + 0.08, hero.position.z);
    try { fx.burst(_gProbe, 0xffffff, 3, 2); } catch {}
  }
}

/* ---------------- POW bursts (comic HUD contract) ----------------
   SB-052 owns the .pow element and its styles; main owns the class contract:
   add "show" + data-word for ~0.7 s. If the element is missing (standalone
   v0.11) main creates one and applies a local fallback look ONLY when no
   ".pow" stylesheet rule exists, so the comic CSS always wins when it lands. */
const POW_MS = 680;
const POW_WORDS = Object.freeze({ ring: "ZING!", smash: "POW!", rescue: "BAM!", citizen: "SAFE!", quest: "KAPOW!" });
const fallbackStyled = new WeakSet();
let powEl = null, powTimer = 0, powShows = 0;

function reducedMotionNow() {
  try { if (matchMedia("(prefers-reduced-motion: reduce)").matches) return true; } catch {}
  return document.body.classList.contains("reduce-motion");
}

function styleRuleExists(cls) {
  const needle = `.${cls}`;
  try {
    for (const sheet of document.styleSheets) {
      let rules = null;
      try { rules = sheet.cssRules; } catch { continue; }
      if (!rules) continue;
      for (const rule of rules) {
        if (rule.selectorText && rule.selectorText.includes(needle)) return true;
        const inner = rule.cssRules;
        if (inner) for (const r of inner) if (r.selectorText && r.selectorText.includes(needle)) return true;
      }
    }
  } catch {}
  return false;
}

function styleFallback(el, cls, css) {
  if (!el || styleRuleExists(cls)) return false;
  el.style.cssText = css;
  fallbackStyled.add(el);
  return true;
}

function ensurePow() {
  if (powEl && powEl.isConnected) return powEl;
  powEl = document.querySelector(".pow");
  if (!powEl) {
    powEl = document.createElement("div");
    powEl.className = "pow";
    powEl.setAttribute("aria-hidden", "true");
    document.body.append(powEl);
  }
  styleFallback(powEl, "pow", [
    "position:fixed", "left:50%", "top:34%", "z-index:45", "pointer-events:none",
    "font:900 italic clamp(42px,8vw,88px)/0.9 'Arial Black',system-ui,sans-serif",
    "letter-spacing:.02em", "color:#ffe14d", "-webkit-text-stroke:3px #141414",
    "text-shadow:4px 4px 0 #141414,8px 8px 0 rgba(20,20,20,.25)",
    "transform:translate(-50%,-50%) rotate(-7deg) scale(.55)", "opacity:0",
    "transition:opacity .07s linear,transform .18s cubic-bezier(.2,1.6,.4,1)",
  ].join(";"));
  return powEl;
}

function powWord(word) {
  const el = ensurePow();
  if (!el) return false;
  const w = String(word || POW_WORDS.smash).toUpperCase();
  el.dataset.word = w;
  el.textContent = w;
  el.classList.remove("show");
  void el.offsetWidth; // restart the pop
  el.classList.add("show");
  if (fallbackStyled.has(el)) {
    const reduced = reducedMotionNow();
    el.style.opacity = "1";
    el.style.transform = reduced ? "translate(-50%,-50%) rotate(-7deg)" : "translate(-50%,-50%) rotate(-7deg) scale(1)";
  }
  clearTimeout(powTimer);
  powTimer = setTimeout(() => {
    el.classList.remove("show");
    if (fallbackStyled.has(el)) {
      el.style.opacity = "0";
      el.style.transform = "translate(-50%,-50%) rotate(-7deg) scale(.55)";
    }
  }, POW_MS);
  powShows++;
  return true;
}

/* ---------------- Citizen-safe HUD bubble ---------------- */
let citizenBubble = null, citizenBubbleTimer = 0, citizenBubbleShows = 0;
function showCitizenBubble(text = "CITIZEN SAFE!") {
  if (!citizenBubble || !citizenBubble.isConnected) {
    citizenBubble = document.querySelector(".citizen-bubble");
    if (!citizenBubble) {
      citizenBubble = document.createElement("div");
      citizenBubble.className = "citizen-bubble";
      citizenBubble.setAttribute("aria-live", "polite");
      document.body.append(citizenBubble);
    }
    styleFallback(citizenBubble, "citizen-bubble", [
      "position:fixed", "left:50%", "top:22%", "z-index:44", "pointer-events:none",
      "transform:translateX(-50%) rotate(-3deg) scale(.9)", "opacity:0",
      "background:#ffe14d", "color:#141414", "border:4px solid #141414", "border-radius:14px",
      "padding:10px 18px", "font:900 22px/1 'Arial Black',system-ui,sans-serif",
      "letter-spacing:.06em", "box-shadow:5px 5px 0 #141414",
      "transition:opacity .12s linear,transform .18s cubic-bezier(.2,1.6,.4,1)",
    ].join(";"));
  }
  citizenBubble.textContent = text;
  citizenBubble.classList.remove("show");
  void citizenBubble.offsetWidth;
  citizenBubble.classList.add("show");
  if (fallbackStyled.has(citizenBubble)) {
    citizenBubble.style.opacity = "1";
    citizenBubble.style.transform = "translateX(-50%) rotate(-3deg) scale(1)";
  }
  clearTimeout(citizenBubbleTimer);
  citizenBubbleTimer = setTimeout(() => {
    citizenBubble?.classList.remove("show");
    if (citizenBubble && fallbackStyled.has(citizenBubble)) {
      citizenBubble.style.opacity = "0";
      citizenBubble.style.transform = "translateX(-50%) rotate(-3deg) scale(.9)";
    }
  }, 1500);
  citizenBubbleShows++;
}

/* ---------------- 3-step run quest chain ----------------
   rescue 1 citizen -> smash 2 billboards -> reach the boss gate.
   SB-050 renders the in-world marker through setQuestTarget; when the world
   has no marker API main draws its own small comic arrow so the chain is
   readable standalone. Completing all three opens the boss gate early and
   banks a shard bonus at results. */
const QUEST_STEPS = Object.freeze([
  { kind: "citizen", label: "RESCUE A CITIZEN", target: 1 },
  { kind: "smash", label: "SMASH 2 BILLBOARDS", target: 2 },
  { kind: "boss", label: "REACH THE BOSS GATE", target: 1 },
]);
const QUEST_SHARD_BONUS = 25;
let quest = null, questShardBonus = 0, questDoneAt = 0, questMarkerTimer = 0, lastQuestMarker = null;
let questChip = null, questChipText = "", questAdvances = 0, questCompletions = 0;

function worldList(name) {
  try { const v = world?.[name]; return Array.isArray(v) ? v : []; } catch { return []; }
}
function activeTargetPos(rec) {
  if (!rec) return null;
  const st = typeof rec.state === "string" ? rec.state.toLowerCase() : "";
  if (rec.taken || /safe|done|rescue|complete/.test(st)) return null;
  return itemPos(rec);
}
function nearestTarget(list) {
  let best = null, bestD = Infinity;
  for (const rec of list) {
    const p = activeTargetPos(rec);
    if (!p) continue;
    const d = p.distanceToSquared(hero.position);
    if (d < bestD) { bestD = d; best = rec; }
  }
  return best;
}
function bossGatePos() {
  try {
    const g = world?._gatewayMesh?.position;
    if (g && Number.isFinite(g.x)) return g;
    const b = world?.boss?.pos;
    if (b && Number.isFinite(b.x)) return b;
  } catch {}
  return null;
}
function questStepLabel(step = QUEST_STEPS[quest?.step]) {
  if (!step) return "";
  if (step.kind === "citizen" && !worldList("citizens").length) return "RESCUE A DRONE";
  return step.label;
}
function questMarkerSpec() {
  if (!quest || quest.done) return null;
  const step = QUEST_STEPS[quest.step];
  if (!step) return null;
  if (step.kind === "citizen") {
    const c = nearestTarget(worldList("citizens"));
    if (c) return { pos: itemPos(c), kind: "citizen" };
    const d = nearestTarget(worldList("drones"));
    if (d) return { pos: itemPos(d), kind: "drone" };
    return null;
  }
  if (step.kind === "smash") {
    const s = nearestTarget(worldList("smashables"));
    return s ? { pos: itemPos(s), kind: "ring" } : null;
  }
  const gp = bossGatePos();
  return gp ? { pos: gp, kind: "boss" } : null;
}

// Main-owned fallback marker (only drawn when world.setQuestTarget is absent).
let questMarker3d = null, questMarkerTime = 0;
const _questMarkerBase = new THREE.Vector3();
function ensureQuestMarker3d() {
  if (questMarker3d) return questMarker3d;
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 1, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.18, 8, 28), mat);
  ring.rotation.x = Math.PI / 2;
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.2, 4), mat);
  arrow.position.y = -1.7; arrow.rotation.x = Math.PI; // point down at the target
  group.add(ring, arrow);
  group.visible = false;
  scene.add(group);
  return (questMarker3d = group);
}
function setQuestMarker(target) {
  let apiOk = false;
  if (typeof world.setQuestTarget === "function") {
    try {
      world.setQuestTarget(target ? { pos: target.pos, kind: target.kind } : null);
      apiOk = true;
    } catch { apiOk = false; }
  }
  const marker = ensureQuestMarker3d();
  const showFallback = !apiOk && !!target?.pos && state === "playing";
  if (showFallback) {
    _questMarkerBase.copy(target.pos);
    marker.position.copy(_questMarkerBase); marker.position.y += 3;
    marker.visible = true;
    try {
      const hex = target.kind === "boss" ? 0xff6b6b : target.kind === "citizen" ? 0x7cfc9a : 0xffe14d;
      marker.children[0].material.color.set(hex);
    } catch {}
  } else if (!apiOk) {
    marker.visible = false;
  }
  lastQuestMarker = target?.pos
    ? { kind: target.kind, pos: [target.pos.x, target.pos.y, target.pos.z] }
    : null;
  return apiOk || !!target?.pos;
}
function refreshQuestMarker(force = false) {
  const spec = questMarkerSpec();
  // Re-sending an unchanged target every 0.8 s would restart SB-050's marker
  // pop; only push when the target is new or has moved.
  if (!force && spec?.pos && lastQuestMarker && spec.kind === lastQuestMarker.kind) {
    const lp = lastQuestMarker.pos;
    if (Math.abs(spec.pos.x - lp[0]) < 0.75 && Math.abs(spec.pos.y - lp[1]) < 0.75 && Math.abs(spec.pos.z - lp[2]) < 0.75) return true;
  }
  return setQuestMarker(spec);
}

function ensureQuestChip() {
  if (questChip && questChip.isConnected) return questChip;
  questChip = document.querySelector(".quest-chip");
  if (!questChip) {
    questChip = document.createElement("div");
    questChip.className = "quest-chip";
    questChip.setAttribute("aria-live", "polite");
    document.body.append(questChip);
  }
  styleFallback(questChip, "quest-chip", [
    "position:fixed", "left:14px", "top:86px", "z-index:30", "pointer-events:none",
    "transform:rotate(-2deg)", "background:#fff", "color:#141414",
    "border:3px solid #141414", "border-radius:10px", "padding:6px 10px",
    "font:900 13px/1.15 'Arial Black',system-ui,sans-serif", "letter-spacing:.04em",
    "box-shadow:4px 4px 0 #141414", "opacity:0", "transition:opacity .15s linear",
  ].join(";"));
  return questChip;
}
function renderQuest() {
  const chip = ensureQuestChip();
  if (!chip) return;
  const step = quest && !quest.done ? QUEST_STEPS[quest.step] : null;
  const showDone = !!quest?.done && state === "playing" && performance.now() - questDoneAt < 2600;
  const on = state === "playing" && !!quest && !quest.done;
  chip.classList.toggle("on", on);
  chip.classList.toggle("done", !!quest?.done);
  const txt = showDone ? "QUEST COMPLETE!"
    : step ? `QUEST ${quest.step + 1}/3 · ${questStepLabel(step)}${step.target > 1 ? ` ${Math.min(quest.progress, step.target)}/${step.target}` : ""}`
      : "";
  if (txt !== questChipText) { questChipText = txt; chip.textContent = txt; }
  if (fallbackStyled.has(chip)) chip.style.opacity = (on || showDone) ? "1" : "0";
}

function resetQuest() {
  quest = { step: 0, progress: 0, done: false };
  questShardBonus = 0; questDoneAt = 0; questMarkerTimer = 0; lastQuestMarker = null;
  refreshQuestMarker();
  renderQuest();
}
function questEvent(kind, pos) {
  if (!quest || quest.done || state !== "playing") return false;
  const step = QUEST_STEPS[quest.step];
  if (!step) return false;
  const match = (step.kind === "citizen" && (kind === "citizen" || (kind === "drone" && !worldList("citizens").length)))
    || (step.kind === "smash" && kind === "smash")
    || (step.kind === "boss" && kind === "boss");
  if (!match) return false;
  quest.progress++;
  if (quest.progress >= step.target) {
    quest.step++;
    quest.progress = 0;
    questAdvances++;
    if (quest.step >= QUEST_STEPS.length) completeQuest();
    else {
      popup(`NEXT: ${questStepLabel()}`, pos || null, "great");
      refreshQuestMarker();
    }
  }
  renderQuest();
  return true;
}
function completeQuest() {
  if (!quest || quest.done) return;
  quest.done = true; questDoneAt = performance.now();
  questShardBonus = QUEST_SHARD_BONUS;
  questCompletions++;
  score += 500;
  popup(`QUEST COMPLETE! +500 · +${QUEST_SHARD_BONUS}◆`, null, "great");
  powWord(POW_WORDS.quest);
  sfx("pickup", 9);
  try { fx.burst(hero.position, 0xffe14d, 40, 14); fx.shockwave?.(hero.position, 0xffe14d); } catch {}
  // The full chain opens the boss gate early (the run's "spawn the boss" beat).
  pacing.bossGate = true;
  logPacingEvent("questGate");
  try { world.setPacing?.({ bossGate: true }); } catch {}
  refreshQuestMarker();
  renderQuest();
  setTimeout(() => renderQuest(), 2700);
}
function updateQuest(dt) {
  if (questMarker3d && questMarker3d.visible) {
    questMarkerTime += dt;
    questMarker3d.rotation.y += dt * 2.0;
    questMarker3d.position.y = _questMarkerBase.y + 3 + Math.sin(questMarkerTime * 3) * 0.25;
  }
  if (!quest || quest.done || state !== "playing") return;
  questMarkerTimer += dt;
  if (questMarkerTimer >= 0.8) { questMarkerTimer = 0; refreshQuestMarker(); }
  const step = QUEST_STEPS[quest.step];
  if (step?.kind === "boss") {
    const gp = bossGatePos();
    const reached = gp ? hero.position.distanceTo(gp) < 26 : false;
    let bossHere = false;
    try { bossHere = !!world?.boss?.active; } catch {}
    if (reached || bossHere || bossDefeated) questEvent("boss", gp || hero.position);
  }
}

/* ---------------- Citizen rescue (world.onCitizen) ---------------- */
let citizenRescues = 0;
function onCitizen(citizen) {
  if (state !== "playing" || !citizen) return;
  if (citizen._sbSafe) return; // award once even if a world re-fires
  citizen._sbSafe = true;
  try { citizen.state = "safe"; } catch {}
  citizenRescues++;
  const pos = itemPos(citizen) || hero.position;
  const pts = Math.round(100 * Math.max(1, link) * scoreMult());
  score += pts;
  stats.rescues = (stats.rescues || 0) + 1;
  try { fx.burst(pos, 0xffe14d, 30, 11); fx.shockwave?.(pos, 0xffe14d); } catch {}
  try { sound.rescue?.(); } catch {}
  popup(`CITIZEN SAFE +${pts}`, pos, "great");
  powWord(POW_WORDS.citizen);
  showCitizenBubble("CITIZEN SAFE!");
  recordContractEvent("rescue");
  questEvent("citizen", pos);
  updateHUD();
}
try { world.onCitizen = onCitizen; } catch {}

/* ---------------- Comic post preset (setComic) ----------------
   "ink" is the default look at boot. Photo mode keeps it unless the selected
   filter is a raw/clean one, so photo filters still layer over the ink grade. */
let comicOn = false;
function applyComic(preset) {
  if (typeof post?.setComic !== "function") return false;
  try {
    post.setComic(preset || null);
    comicOn = !!preset;
    return true;
  } catch { return false; }
}
function syncComicForPhoto() {
  if (!post) return;
  if (!photoMode) { if (!comicOn) applyComic("ink"); return; }
  const filter = post.filter || null;
  const raw = filter === "raw" || filter === "clean";
  applyComic(raw ? null : "ink");
}

/* ---------------- Comic action events on the existing bridges ----------------
   Ring / smash / rescue already flow through world.on* above; these wrappers
   add the POW word and the quest progress without touching their scoring. */
function comicRingWord() { powWord(POW_WORDS.ring); }
function comicSmashWord(pos) { powWord(POW_WORDS.smash); questEvent("smash", pos); }
function comicRescueWord(pos) { powWord(POW_WORDS.rescue); questEvent("drone", pos); }

/* ============================================================================
   SB-042 CONTROL SPEC v4 - FROZEN INPUT CONTRACT (§2.2, do not change here)
   ============================================================================
   main.js produces exactly ONE object per frame; hero.update() consumes it:

     ix    -1..1  screen-space steer intent (already deadzoned/curved/ramped)
     iy    -1..1  screen-space steer intent (up = climb)
     boost bool   hold: +45% target speed, wider turn radius
     brake bool   hold: -65% target speed, +35% turn rate
     dash  bool   ONE-SHOT edge: impulse along the nose (consumed per frame)

   No field is overloaded. Mouse / right stick / right-half touch drag move the
   CAMERA only - they never write ix/iy. hero.js must read nothing else.
   SB-043 implemented the hero response to exactly these five fields and
   SB-044 deleted the legacy bridge (mx/my/throttle/thrust), so main now emits
   the frozen contract and nothing more.
   ========================================================================== */
const CONTROL_V4 = Object.freeze({
  INPUT_RAMP: 0.09,        // s, neutral -> full intent (one smoothing stage only)
  STICK_DEADZONE_PAD: 0.12,
  STICK_DEADZONE_TOUCH: 0.10,
  STICK_SATURATION: 0.95,   // raw magnitude that maps to full intent
  STICK_CURVE_EXP: 1.35,
  TOUCH_STICK_R: 56,       // px
  MOUSE_CAM_SENS: 0.0025,   // rad/px
  CAM_RECENTER_RATE: 1.5,   // 1/s
  YAW_ARC_MAX: THREE.MathUtils.degToRad(50),
  PITCH_ARC_MAX: THREE.MathUtils.degToRad(35),
});
const keys = new Set();
let dashQueued = false;
const touch = { active: false, id: null, ox: 0, oy: 0, mx: 0, my: 0, brake: false, boost: false };
const TOUCH_STICK_R = CONTROL_V4.TOUCH_STICK_R;

// One key, one job (§2.3). Aliases share an action; nothing owns two actions.
const KEYMAP = Object.freeze({
  KeyW: "pitchUp", ArrowUp: "pitchUp",
  KeyS: "pitchDown", ArrowDown: "pitchDown",
  KeyA: "yawLeft", ArrowLeft: "yawLeft",
  KeyD: "yawRight", ArrowRight: "yawRight",
  ShiftLeft: "boost", ShiftRight: "boost",
  ControlLeft: "brake", ControlRight: "brake",
  Space: "dash",
});
const PADMAP = Object.freeze({
  steerX: "left stick X", steerY: "left stick Y",
  boost: "RT", brake: "LT", dash: "A / X", strike: "B", pause: "Start",
  cameraX: "right stick X", cameraY: "right stick Y",
});

/* SB-042 camera look: mouse drag / right stick / right-half drag. This block
   writes ONLY the camera orbit offsets (consumed by updateCamera v4); it can
   never touch ix/iy. Pointer lock and the CLICK TO AIM chip are gone. */
let camDragId = null, camDragX = 0, camDragY = 0, camStickHeld = false;
canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "mouse" || state !== "playing" || photoMode) return;
  camDragId = e.pointerId; camDragX = e.clientX; camDragY = e.clientY;
  try { canvas.setPointerCapture(e.pointerId); } catch {}
});
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerId !== camDragId) return;
  const dx = e.clientX - camDragX, dy = e.clientY - camDragY;
  camDragX = e.clientX; camDragY = e.clientY;
  camYawOffset -= dx * CONTROL_V4.MOUSE_CAM_SENS;
  camPitchOffset = THREE.MathUtils.clamp(camPitchOffset - dy * CONTROL_V4.MOUSE_CAM_SENS, -0.6, 0.6);
});
function endCamDrag(e) { if (e.pointerId === camDragId) camDragId = null; }
canvas.addEventListener("pointerup", endCamDrag);
canvas.addEventListener("pointercancel", endCamDrag);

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
  // SB-053 ground verbs: on a rooftop Space/up is JUMP (consumed by groundStep
  // before hero.update); in flight Space stays the only dash key.
  if (!e.repeat && state === "playing" && (code === "Space" || code === "KeyW" || code === "ArrowUp")) jumpQueued = true;
  // §2.3: SPACE is the only dash key (Shift is boost, Ctrl is brake now).
  if (code === "Space") {
    if (!e.repeat && state === "playing") dashQueued = true;
  }
  // SB-037: J is the strike key (the boss fight's attack input).
  if (code === "KeyJ") {
    if (!e.repeat && state === "playing") strikeQueued = true;
  }
  if (!e.repeat && (code === "KeyP" || code === "Escape")) {
    togglePause(); return;
  }
  if (!e.repeat && code === "KeyM") toggleMute();
  if (!e.repeat && (code === "Enter" || code === "Space") && (state === "menu" || state === "over")) { e.preventDefault(); startRun(); return; }
  keys.add(code);
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => { clearTransientInput(); if (state === "playing") pauseGame(); });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { clearTransientInput(); if (state === "playing") pauseGame(); }
});

// Floating joystick: any touch press on the left 60% of the canvas while
// playing steers (§2.3). The stick is a screen-space intent source; the touch
// deadzone/saturation math is applied in readInput. No double-tap gesture.
canvas.addEventListener("pointerdown", (e) => {
  sound.resume();
  if (photoMode) { photoPointerDown(e); return; } // SB-017: drag orbits (mouse + touch)
  if (state !== "playing" || touch.active) return;
  if (e.pointerType === "mouse") return; // mouse is camera look only (§2.3)
  if (e.clientX > innerWidth * 0.6) return; // right thumb owns dash/brake/boost buttons
  touch.active = true; touch.id = e.pointerId;
  touch.ox = e.clientX; touch.oy = e.clientY;
  touch.mx = 0; touch.my = 0;
  if (e.pointerType === "touch" || e.pointerType === "pen") document.body.classList.add("touch");
  els.stick?.classList.add("on");
  if (els.stick) els.stick.style.transform = `translate(${touch.ox - TOUCH_STICK_R}px, ${touch.oy - TOUCH_STICK_R}px)`;
  if (els.stickKnob) els.stickKnob.style.transform = "translate(-50%,-50%)";
  try { canvas.setPointerCapture(e.pointerId); } catch {}
});
canvas.addEventListener("pointermove", (e) => {
  if (photoMode) { photoPointerMove(e); return; } // SB-017
  if (!touch.active || e.pointerId !== touch.id) return;
  let dx = e.clientX - touch.ox, dy = e.clientY - touch.oy;
  const len = Math.hypot(dx, dy);
  if (len > TOUCH_STICK_R) { dx = dx / len * TOUCH_STICK_R; dy = dy / len * TOUCH_STICK_R; }
  // Raw stick [-1,1]; deadzone/saturation/curve happen once, in readInput.
  touch.mx = dx / TOUCH_STICK_R;
  touch.my = -dy / TOUCH_STICK_R;
  if (els.stickKnob) els.stickKnob.style.transform = `translate(-50%,-50%) translate(${dx}px,${dy}px)`;
});
function endStick(e) {
  if (photoMode) { photoPointerUp(e); return; } // SB-017
  if (e.pointerId !== touch.id) return;
  touch.active = false; touch.id = null; touch.mx = 0; touch.my = 0;
  els.stick?.classList.remove("on");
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
if (els.boostBtn) bindHoldButton(els.boostBtn, () => { touch.boost = true; }, () => { touch.boost = false; });
// SB-037: touch STRIKE button (queued like J; the hero owns the commitment).
if (els.strikeBtn) bindHoldButton(els.strikeBtn, () => { if (state === "playing" && !photoMode) strikeQueued = true; });

// Gamepad §2.3: left stick steers, RT boosts, LT brakes, A/X dashes, B strikes,
// Start pauses, right stick moves the camera (never the steering intent).
const padPrev = [];
function pollGamepadEdges() {
  let pad = null;
  try { for (const p of navigator.getGamepads?.() || []) if (p && p.connected) { pad = p; break; } } catch {}
  if (!pad) return null;
  const pressed = (i) => !!(pad.buttons[i]?.pressed || pad.buttons[i]?.value > 0.3);
  const edge = (i) => { const on = pressed(i); const was = !!padPrev[i]; padPrev[i] = on; return on && !was; };
  if (edge(9) || edge(8)) togglePause();
  if ((edge(0) || edge(3)) && state === "playing") dashQueued = true;
  if (edge(2) && state === "playing") strikeQueued = true; // SB-037: B strikes
  return pad;
}
const PAD_DEADZONE = 0.12;
function padRaw(pad, i) {
  const v = pad?.axes?.[i];
  return Number.isFinite(v) ? THREE.MathUtils.clamp(v, -1, 1) : 0;
}
function padAxis(pad, i) {
  const v = pad?.axes?.[i] || 0;
  const a = Math.abs(v);
  if (a <= PAD_DEADZONE) return 0;
  // Rescale past the deadzone so the stick stays continuous: no jitter at
  // rest, no jump when it leaves the deadzone. (Photo-mode orbit uses this;
  // the flight stick goes through shapeStick for the §2.7 curve instead.)
  return Math.sign(v) * Math.min(1, (a - PAD_DEADZONE) / (1 - PAD_DEADZONE));
}
// Touch-stick math (§2.7): deadzone -> rescale to saturation -> expo curve.
// Direction is preserved; magnitude is the curved radius. Reused object.
const _stick = { x: 0, y: 0, mag: 0 };
function shapeStick(x, y, deadzone) {
  const mag = Math.hypot(x, y);
  if (!(mag > deadzone)) { _stick.x = 0; _stick.y = 0; _stick.mag = 0; return _stick; }
  const span = Math.max(1e-6, CONTROL_V4.STICK_SATURATION - deadzone);
  const n = Math.min(1, (mag - deadzone) / span);
  const curved = Math.pow(n, CONTROL_V4.STICK_CURVE_EXP);
  _stick.x = (x / mag) * curved;
  _stick.y = (y / mag) * curved;
  _stick.mag = curved;
  return _stick;
}
// SB-009: reused input object (hero.update reads it synchronously) instead of
// one fresh object literal per frame. Exactly the §2.2 contract fields - the
// pre-SB-043 bridge (mx/my/throttle/thrust) is gone now that hero v3 consumes
// only these five.
const _input = { ix: 0, iy: 0, boost: false, brake: false, dash: false };
let ixSm = 0, iySm = 0, lastSteerSource = "keys";
// §2.1: one linear smoothing stage for every source (INPUT_RAMP seconds
// neutral -> full). No second ramp, no per-source filter.
function rampTo(cur, target, step) {
  return cur + Math.max(-step, Math.min(step, target - cur));
}
function readInput(dt = 0) {
  const pad = pollGamepadEdges();
  const d = Math.max(0, dt);
  const held = (...codes) => codes.some((c) => keys.has(c));

  // ---- ONE source of ix/iy: touch stick > gamepad left stick > keys ----
  let rawX = 0, rawY = 0;
  if (touch.active) {
    const s = shapeStick(touch.mx, touch.my, CONTROL_V4.STICK_DEADZONE_TOUCH);
    rawX = s.x; rawY = s.y; lastSteerSource = "touch";
  } else {
    const px = padRaw(pad, 0), py = -padRaw(pad, 1); // pad up = +iy
    if (Math.hypot(px, py) > 0) {
      const s = shapeStick(px, py, CONTROL_V4.STICK_DEADZONE_PAD);
      rawX = s.x; rawY = s.y; lastSteerSource = "gamepad";
    } else {
      rawX = (held("KeyD", "ArrowRight") ? 1 : 0) - (held("KeyA", "ArrowLeft") ? 1 : 0);
      rawY = (held("KeyW", "ArrowUp") ? 1 : 0) - (held("KeyS", "ArrowDown") ? 1 : 0);
      lastSteerSource = "keys";
    }
  }
  // SB-026 x SB-027 settings: sensitivity scales the intent, invertY flips only
  // the vertical steer axis.
  rawX = THREE.MathUtils.clamp(rawX * applied.sensitivity, -1, 1);
  rawY = THREE.MathUtils.clamp((applied.invertY ? -rawY : rawY) * applied.sensitivity, -1, 1);

  // ---- assist funnel (§2.4) bends the desired direction, never fights ----
  const fun = applyFunnelToIntent(rawX, rawY);
  let ixT = fun.ix, iyT = fun.iy;

  // ---- ground assist (§2.4): gentle pitch-up below y=5, no hard floor ----
  const lowAlt = state === "playing" && hero.position.y < GROUND_ASSIST_Y;
  if (lowAlt) {
    const low01 = 1 - THREE.MathUtils.clamp(hero.position.y / GROUND_ASSIST_Y, 0, 1);
    iyT = THREE.MathUtils.clamp(iyT + (GROUND_PITCH_UP * d * low01) / CONTROL_V4.PITCH_ARC_MAX, -1, 1);
  }

  // ---- ONE 90 ms ramp into the frozen contract ----
  const step = d / CONTROL_V4.INPUT_RAMP;
  ixSm = rampTo(ixSm, ixT, step);
  iySm = rampTo(iySm, iyT, step);

  // §2.3: right stick / mouse drag move the CAMERA only - never ix/iy.
  const rx = padRaw(pad, 2), ry = padRaw(pad, 3);
  camStickHeld = Math.abs(rx) > 0 || Math.abs(ry) > 0;
  if (camStickHeld) {
    camYawOffset -= rx * 2.2 * d;
    camPitchOffset = THREE.MathUtils.clamp(camPitchOffset - ry * 1.6 * d, -0.6, 0.6);
  }

  // ---- buttons: each key does exactly one job (§2.3) ----
  const padBoost = (pad?.buttons[7]?.value || 0) > 0.25;
  const padBrake = (pad?.buttons[6]?.value || 0) > 0.25 || !!pad?.buttons[6]?.pressed;
  const boost = held("ShiftLeft", "ShiftRight") || padBoost || touch.boost;
  const touchHardTurn = touch.active && Math.hypot(touch.mx, touch.my) > 0.85;
  const brake = held("ControlLeft", "ControlRight") || padBrake || touch.brake || (touchHardTurn && !boost);

  _input.ix = ixSm; _input.iy = iySm;
  _input.boost = boost; _input.brake = brake; _input.dash = dashQueued;
  // QA/compat mirror of the canonical steer (getState().steer).
  steer.mx = ixSm; steer.my = iySm; steer.mz = 1;
  return _input;
}

/* ---------------- SB-042: assist, funnel, pity ramp, swept ring capture ----------------
   Assist is a nudge, never a magnet (§2.4):
   - funnel: bend the desired direction toward the next un-taken ring inside
     14 u / 28° when the player is not steering >60° away;
   - capture radius follows the effective level: OFF 3.0 / LIGHT 3.4 / STRONG 3.8;
   - pity: 3 consecutive judged misses raise the effective level one step for
      the next 3 rings, then it decays. Never surfaced in the HUD.
   SB-044: the base level now lives in meta SETTINGS (settings.assist, default
   LIGHT) and is read on boot; the old standalone localStorage key is migrated
   by loadMeta(). */
const ASSIST_LEVELS = ["OFF", "LIGHT", "STRONG"];
const ASSIST_RANK = { OFF: 0, LIGHT: 1, STRONG: 2 };
const ASSIST_CAPTURE_R = { OFF: 3.0, LIGHT: 3.4, STRONG: 3.8 };
const ASSIST_FUNNEL = { OFF: 0, LIGHT: 0.25, STRONG: 0.45 };
const FUNNEL_RANGE = 14;
const FUNNEL_CONE = THREE.MathUtils.degToRad(28);
const FUNNEL_AWAY = THREE.MathUtils.degToRad(60);
const PITY_MISSES = 3;
const PITY_RINGS = 3;
const MISS_JUDGE_R = 10;      // plane crossings further out are not judged
const RING_PLANE_TOL = 1.5;
const RING_FALLBACK_R = 3.4;  // defensive until SB-040 exposes ring.radius
const GROUND_ASSIST_Y = 5;
const GROUND_PITCH_UP = 1.5;  // rad/s of pitch-up below y=5

let assistBase = "LIGHT";
let assistPityRings = 0;   // rings left on the pity boost
let assistMissStreak = 0;  // consecutive judged misses
function readAssistSetting() {
  try { return getSetting(meta, "assist") || "LIGHT"; } catch { return "LIGHT"; }
}
function assistEffective() {
  const rank = ASSIST_RANK[assistBase] ?? 1;
  return ASSIST_LEVELS[Math.min(2, rank + (assistPityRings > 0 ? 1 : 0))];
}
function captureRadius() { return ASSIST_CAPTURE_R[assistEffective()] ?? 3.4; }
function setAssist(level, persist = true) {
  if (!ASSIST_LEVELS.includes(level)) return false;
  assistBase = level;
  assistPityRings = 0; assistMissStreak = 0;
  if (persist) {
    setSetting(meta, "assist", level);
    saveMeta(meta);
  }
  return true;
}
function noteRingMiss() {
  addFlow(FLOW.RING_MISS); // §3.2: ring missed -4
  if (assistPityRings > 0) { assistPityRings--; return; } // a miss spends pity too
  assistMissStreak++;
  if (assistMissStreak >= PITY_MISSES) { assistPityRings = PITY_RINGS; assistMissStreak = 0; }
}
function noteRingHit() {
  assistMissStreak = 0;
  if (assistPityRings > 0) assistPityRings--;
}

// --- hero-relative intent basis (the mouse camera can never move ix/iy) ---
const _heroFlat = new THREE.Vector3();
const _heroUp = new THREE.Vector3();
const _intentDir = new THREE.Vector3();
const _ringDir = new THREE.Vector3();
const _bentDir = new THREE.Vector3();
const _intentResult = { ix: 0, iy: 0 };
function heroBasis() {
  _heroFlat.set(hero.forward.x, 0, hero.forward.z);
  if (_heroFlat.lengthSq() < 1e-6) _heroFlat.set(0, 0, -1);
  _heroFlat.normalize();
  _heroUp.crossVectors(hero._right, hero.forward).normalize();
}
function intentToDir(ix, iy, out) {
  out.copy(hero.forward);
  out.applyAxisAngle(_heroUp, -ix * CONTROL_V4.YAW_ARC_MAX);
  out.applyAxisAngle(hero._right, iy * CONTROL_V4.PITCH_ARC_MAX);
  return out.normalize();
}
function dirToIntent(dir, out) {
  const x = dir.dot(hero._right);
  const pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
  out.ix = THREE.MathUtils.clamp(Math.atan2(x, dir.dot(_heroFlat)) / CONTROL_V4.YAW_ARC_MAX, -1, 1);
  out.iy = THREE.MathUtils.clamp(pitch / CONTROL_V4.PITCH_ARC_MAX, -1, 1);
  return out;
}
function nearestRing() {
  let best = null, bestD = Infinity;
  for (const r of world.rings || []) {
    if (!r || r.taken) continue;
    const p = itemPos(r);
    if (!p) continue;
    const d = p.distanceTo(hero.position);
    if (d < bestD) { bestD = d; best = r; }
  }
  return best ? { ring: best, pos: itemPos(best), dist: bestD } : null;
}
function applyFunnelToIntent(ix, iy) {
  _intentResult.ix = ix; _intentResult.iy = iy;
  const strength = ASSIST_FUNNEL[assistEffective()] || 0;
  if (strength <= 0 || state !== "playing") return _intentResult;
  const near = nearestRing();
  if (!near || !near.pos || near.dist > FUNNEL_RANGE) return _intentResult;
  heroBasis();
  _ringDir.copy(near.pos).sub(hero.position).normalize();
  const headingAngle = hero.forward.angleTo(_ringDir);
  if (headingAngle > FUNNEL_CONE) return _intentResult;
  intentToDir(ix, iy, _intentDir);
  if (_intentDir.angleTo(_ringDir) > FUNNEL_AWAY) return _intentResult; // player said no
  const alignment = Math.max(0, Math.cos(headingAngle));
  const w = strength * (1 - near.dist / FUNNEL_RANGE) * alignment;
  if (w <= 1e-4) return _intentResult;
  _bentDir.copy(_intentDir).lerp(_ringDir, Math.min(1, w)).normalize();
  return dirToIntent(_bentDir, _intentResult);
}

// --- swept ring capture (§2.5): plane crossing, not a point sphere ---
const _prevHeroPos = new THREE.Vector3();
const _heroPosNow = new THREE.Vector3();
const _ringNormal = new THREE.Vector3();
const _ringSeg = new THREE.Vector3();
const _ringCross = new THREE.Vector3();
function ringRadiusOf(r) {
  return Number.isFinite(r?.radius) && r.radius > 0 ? r.radius : RING_FALLBACK_R;
}
// Returns { hit, r, crossed }. r = distance from ring centre at the crossing.
function sweptRingCross(r, p0, p1, captureR) {
  const C = itemPos(r);
  if (!C) return { hit: false, r: Infinity, crossed: false };
  if (r.mesh) r.mesh.getWorldDirection(_ringNormal);
  else _ringNormal.set(0, 0, 1);
  const d0 = _ringSeg.copy(p0).sub(C).dot(_ringNormal);
  const d1 = _ringSeg.copy(p1).sub(C).dot(_ringNormal);
  let t = -1;
  if ((d0 <= 0 && d1 >= 0) || (d0 >= 0 && d1 <= 0)) {
    if (d0 !== d1) t = d0 / (d0 - d1);
    else t = 1;
  } else if (Math.abs(d1) < RING_PLANE_TOL && Math.abs(d1) < Math.abs(d0) - 1e-6) {
    t = 1; // within the plane tolerance and still moving toward the plane
  }
  if (t < 0) return { hit: false, r: Infinity, crossed: false };
  _ringCross.copy(p0).lerp(p1, THREE.MathUtils.clamp(t, 0, 1));
  const rAt = _ringCross.distanceTo(C);
  return { hit: rAt <= captureR, r: rAt, crossed: true };
}
function captureRing(r) {
  r.taken = true;
  r._pityCounted = true;
  if (r.mesh) r.mesh.visible = false;
  noteRingHit();
  world.onRing(r); // scores/effects through the existing bridge (guards _scored)
  // Rings skipped in course order feed the NEXT ring's pity, not this one.
  const idx = Number.isFinite(r.courseIndex) ? r.courseIndex : -1;
  if (idx >= 0) for (const o of world.rings || []) {
    if (!o || o === r || o.taken || o._pityCounted) continue;
    if (Number.isFinite(o.courseIndex) && o.courseIndex < idx) { o._pityCounted = true; noteRingMiss(); }
  }
}
function resetRingJudge() {
  assistPityRings = 0; assistMissStreak = 0;
  for (const r of world.rings || []) { if (r) r._pityCounted = false; }
  _prevHeroPos.copy(hero.position);
}
function updateRingCapture() {
  if (state !== "playing") { _prevHeroPos.copy(hero.position); return; }
  _heroPosNow.copy(hero.position);
  const capR = captureRadius();
  for (const r of world.rings || []) {
    if (!r || r.taken) continue;
    const res = sweptRingCross(r, _prevHeroPos, _heroPosNow, capR);
    if (!res.crossed) continue;
    if (res.hit) captureRing(r);
    else if (!r._pityCounted && res.r <= MISS_JUDGE_R) { r._pityCounted = true; noteRingMiss(); }
  }
  _prevHeroPos.copy(_heroPosNow);
}

/* ---------------- Camera v4 (§2.6): horizon-locked, path-framed chase ----------------
   The camera is a tool with a job: keep the hero and the next ring framed, stay
   behind the line, and never move the horizon under the player's hands.
   - bank is always 0 (the hero banks, not the frame) - CAM_BANK 0;
   - position chases blend(hero forward, toward next ring, 0.35), clamped ±35°;
   - look-at = hero + forward*6 + next-ring direction*3;
   - distance 9.5 + 2.5·speedN, height 3.2 + 0.8·speedN, spring K26/D11;
   - FOV 58 (+ user offset) + 8·speedN + dash kick, hard bounds 50-78;
   - shake budget 0.35 max; handheld drift only at idle, never while steering;
   - threading a ring is impact, not shake: 1-frame FOV -2 and a 2 u push-in;
   - tower pull-in from v3 is kept as-is (it was good engineering). */
const camPos = new THREE.Vector3(0, 18, 22);
const camVel = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _look = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _camPathFwd = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _camProbe = new THREE.Vector3();
const _camAnchor = new THREE.Vector3();
const _camNormal = new THREE.Vector3();
const _camOffset = new THREE.Vector3();
const _camRingDir = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _qaDir = new THREE.Vector3(); // SB-042 QA teleport helper
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const CAM_DIST = 9.5, CAM_DIST_SPEED = 2.5;
const CAM_HEIGHT = 3.2, CAM_HEIGHT_SPEED = 0.8;
const CAM_SPRING_K = 26, CAM_DAMP = 11;
const CAM_RADIUS = 0.9;              // clearance sphere used for the pull-in
const CAM_MIN_DIST = 2.6;            // closest the camera may be dragged in
const CAM_STEPS = 9;                 // samples along the hero->camera segment
const CAM_LOOKAHEAD = 6.0;
const CAM_RING_LOOK = 3.0;
const CAM_PATH_BLEND = 0.35;
const CAM_PATH_CLAMP = THREE.MathUtils.degToRad(35);
const CAM_PATH_RESPONSE = 7;
const CAM_FOV_BASE = 58, CAM_FOV_SPEED = 8, CAM_FOV_DASH = 4;
const CAM_FOV_MIN = 50, CAM_FOV_MAX = 78;
const CAM_SHAKE_MAX = 0.35;
const CAM_SPEED_REF = 60;
let camYawOffset = 0, camPitchOffset = 0; // optional look, auto-recenters (§2.3)
let camPathDelta = 0;                    // smoothed path-framing bend (rad)
let camPush = 0, fovImpact = 0;          // ring impact: 2 u push-in, 1-frame FOV -2
let camPullIns = 0, camSafetyPushes = 0; // QA counters (window.__skybound.getCameraAudit)
let qaCamAudit = false, qaCamTowerHits = 0, qaCamFrames = 0, qaCamMaxPush = 0;

function snapCamera() {
  _camFwd.set(hero.forward.x, 0, hero.forward.z);
  if (_camFwd.lengthSq() < 1e-6) _camFwd.set(0, 0, -1);
  _camFwd.normalize();
  camPos.copy(hero.position).addScaledVector(_camFwd, -CAM_DIST);
  camPos.y = hero.position.y + CAM_HEIGHT;
  camVel.set(0, 0, 0);
  camera.position.copy(camPos);
  camPathDelta = 0;
  camPush = 0; fovImpact = 0;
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
  const speedN = Math.min(1, speed / CAM_SPEED_REF);
  // Chase the horizontal heading: a steep climb must not drag the camera into
  // the street, so the offset uses forward flattened on Y.
  _camFwd.set(hero.forward.x, 0, hero.forward.z);
  if (_camFwd.lengthSq() < 1e-6) _camFwd.set(0, 0, -1);
  _camFwd.normalize();

  // --- path framing: bend toward the next ring, clamped, eased ---
  const next = nearestRing();
  let targetDelta = 0;
  if (next && next.pos) {
    _camRingDir.copy(next.pos).sub(hero.position);
    _camRingDir.y = 0;
    if (_camRingDir.lengthSq() > 1e-6) {
      _camRingDir.normalize();
      const crossY = _camFwd.z * _camRingDir.x - _camFwd.x * _camRingDir.z;
      const delta = Math.atan2(crossY, _camFwd.dot(_camRingDir));
      targetDelta = THREE.MathUtils.clamp(delta, -CAM_PATH_CLAMP, CAM_PATH_CLAMP) * CAM_PATH_BLEND;
    }
  }
  camPathDelta += (targetDelta - camPathDelta) * (1 - Math.exp(-CAM_PATH_RESPONSE * dt));
  const pc = Math.cos(camPathDelta), ps = Math.sin(camPathDelta);
  _camPathFwd.set(_camFwd.x * pc + _camFwd.z * ps, 0, -_camFwd.x * ps + _camFwd.z * pc).normalize();

  // --- optional camera look (mouse drag / right stick); auto-recenters ---
  if (camDragId === null && !camStickHeld) {
    const recenter = 1 - Math.exp(-CONTROL_V4.CAM_RECENTER_RATE * dt);
    camYawOffset += (0 - camYawOffset) * recenter;
    camPitchOffset += (0 - camPitchOffset) * recenter;
  }

  // --- desired chase position: closer + calmer ---
  camPush *= Math.exp(-12 * dt);
  if (applied.reducedMotion) camPush = 0;
  const dist = CAM_DIST + CAM_DIST_SPEED * speedN - camPush;
  const height = CAM_HEIGHT + CAM_HEIGHT_SPEED * speedN;
  _camOffset.copy(_camPathFwd).multiplyScalar(-dist);
  _camOffset.y = height;
  if (camYawOffset) _camOffset.applyAxisAngle(WORLD_UP, camYawOffset);
  if (camPitchOffset) {
    _camRight.crossVectors(_camPathFwd, WORLD_UP);
    _camOffset.applyAxisAngle(_camRight, camPitchOffset);
  }
  _desired.copy(hero.position).add(_camOffset);
  _desired.y = Math.max(2.4, _desired.y);
  // Full-vector velocity feed-forward cancels the spring's steady-state lag
  // at speed: lag = v·D/K, so feed exactly D/K of the velocity.
  _desired.addScaledVector(hero.velocity, CAM_DAMP / CAM_SPRING_K);
  camVel.x += ((_desired.x - camPos.x) * CAM_SPRING_K - camVel.x * CAM_DAMP) * dt;
  camVel.y += ((_desired.y - camPos.y) * CAM_SPRING_K - camVel.y * CAM_DAMP) * dt;
  camVel.z += ((_desired.z - camPos.z) * CAM_SPRING_K - camVel.z * CAM_DAMP) * dt;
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
  // --- shake: a budgeted, temporary modifier (never a permanent ride) ---
  const shakeNow = applied.reducedMotion ? 0 : shake;
  if (shakeNow > 0.01) {
    camera.position.x += (Math.random() - 0.5) * shakeNow * 0.6;
    camera.position.y += (Math.random() - 0.5) * shakeNow * 0.6;
  }
  // --- look-at: hero + forward*6 + next-ring direction*3 ---
  _look.copy(hero.position).addScaledVector(hero.forward, CAM_LOOKAHEAD);
  if (next && next.pos) {
    _camRingDir.copy(next.pos).sub(hero.position).normalize();
    _look.addScaledVector(_camRingDir, CAM_RING_LOOK);
  }
  _look.y += 1.1;
  camera.lookAt(_look);

  // --- horizon locked: bank is always 0 (§2.6). The hero banks, not the frame. ---
  bank = 0;
  mxSmooth = 0;

  // --- handheld drift only at idle, never while steering ---
  const steering = Math.abs(_input.ix) + Math.abs(_input.iy) > 0.02;
  const drift = (applied.reducedMotion || steering || speedN > 0.05) ? 0 : 0.008;
  if (drift > 0.001) {
    const tt = performance.now() * 0.001;
    camera.rotateX(Math.sin(tt * 7.3) * Math.sin(tt * 3.1) * drift);
    camera.rotateY(Math.sin(tt * 5.7 + 1.3) * Math.sin(tt * 2.9) * drift * 0.8);
  }

  // --- FOV: 58 base (+ user setting offset) + 8·speedN + dash, bounds 50-78 ---
  fovKick = THREE.MathUtils.clamp(fovKick, -6, 10) * Math.exp(-3 * dt);
  const impact = applied.reducedMotion ? 0 : fovImpact; fovImpact = 0; // exactly one frame
  const fovBase = THREE.MathUtils.clamp(CAM_FOV_BASE + (applied.fov - 62), 50, 70);
  const fovExtra = applied.reducedMotion ? 0 : speedN * CAM_FOV_SPEED + fovKick + impact;
  const targetFov = THREE.MathUtils.clamp(fovBase + fovExtra, CAM_FOV_MIN, CAM_FOV_MAX);
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-8 * dt));
    camera.updateProjectionMatrix();
  }
  shake *= Math.exp(-8 * dt);
}
// Ring threaded = impact, not shake (§2.6): one-frame FOV -2 and a 2 u push-in.
function ringImpact() { fovImpact = -2; camPush = 2; }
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
  syncComicForPhoto(); // SB-053: raw/clean filter clears ink; otherwise keep it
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
  syncComicForPhoto(); // SB-053: leaving photo restores the ink preset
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
// SB-045 fairness rule: a threat may only pay damage while it is inside the
// view (with a small margin for edge-of-screen reads). Threats that reach the
// hero from behind the camera are still simulated, they just cannot hurt.
const _threatProj = new THREE.Vector3();
function threatOnScreen(pos, margin = 0.2) {
  if (!pos) return false;
  _threatProj.copy(pos).project(camera);
  return _threatProj.z > -1 && _threatProj.z < 1 &&
    Math.abs(_threatProj.x) <= 1 + margin && Math.abs(_threatProj.y) <= 1 + margin;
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
  lastHazard = { kind: "hit", x: p.x, y: p.y, z: p.z, at: elapsed, linkBefore: link };
  _hazPoint.set(p.x, p.y, p.z);
  if (absorbHit()) {
    stormFlash(1.4);
    if (typeof sound?.thunder === "function") sfx("thunder"); else sfx("smash");
    return;
  }
  score = Math.max(0, score - STORM_HIT_PENALTY);
  resetLink(); // §3.10: pursuer / lightning hit resets link
  addFlow(FLOW.HIT); // §3.2: -40
  contractHit();
  // Knockback impulse away from the strike point (upward bias so it reads).
  _normal.set(hero.position.x - p.x, hero.position.y - p.y + 0.75, hero.position.z - p.z);
  if (_normal.lengthSq() < 1e-4) _normal.set(0, 1, 0);
  _normal.normalize();
  hero.velocity.addScaledVector(_normal, 17);
  hero.velocity.y += 4;
  addShake(0.6);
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
  const bonus = STORM_NEAR_BONUS * (gearActive("stormChaser") ? 2 : 1);
  score += bonus * scoreMult();
  addFlow(FLOW.STORM_NEAR * (gearActive("stormChaser") ? 2 : 1)); // §3.2: storm bolt near +15
  addShake(0.12);
  _hazPoint.set(p.x, p.y, p.z);
  try { fx.shockwave?.(_hazPoint, 0xfff2a8); } catch {}
  try { fx.kick?.(0.15); } catch {}
  popup(`NEAR BOLT +${bonus}`, _hazPoint, "great");
  if (typeof sound?.nearMiss === "function") sfx("nearMiss"); else sfx("pickup", link);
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
      // SB-045: no damage during the charge lead and none from offscreen.
      if (h.armed === false || !threatOnScreen(p)) {
        if (!hazardBlockedKeys.has(strikeKey)) {
          hazardBlockedKeys.add(strikeKey); stormBlocked++;
          if (h.armed === false) stormBlockedUnarmed++; else stormBlockedOffscreen++;
        }
        continue;
      }
      hazardHitKeys.add(strikeKey);
      onHazardHit(p);
    } else if (dist < radius * 2) {
      if (hazardNearKeys.has(strikeKey) || h.armed === false || !threatOnScreen(p)) continue;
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
   - hit: within radius + 0.6 -> knockback away from the drone, link reset,
     -50, FLOW -40 and a camera kick (1.2s global i-frames so one contact pays once);
   - dodge: skim within 2.5u at speed -> bonus + FLOW +12, once per drone id per run. */
const PURSUER_WARN_DIST = 13;
const PURSUER_HIT_PAD = 0.6;
const PURSUER_DODGE_DIST = 2.5;
const PURSUER_DODGE_SPEED = 20;
const PURSUER_HIT_PENALTY = 50;
const PURSUER_TELEGRAPH_GRACE = 0.35; // SB-045: s of visible approach before contact may hurt
let pursuerWarns = 0, pursuerHits = 0, pursuerDodges = 0, pursuerBlocked = 0, pursuerBlockedGrace = 0, pursuerBlockedOffscreen = 0;
let pursuerHitCd = 0, pursuerWarnCd = 0, pursuerWarnTimer = 0;
let pursuerLastHit = null; // SB-045 QA: { at, age, dist, onscreen } of the last paid hit
const pursuerWarnedAt = new Map(); // drone id -> elapsed of last warning
const pursuerDodgeIds = new Set(); // drone ids already dodged this run
const pursuerSeenAt = new Map(); // SB-045: drone id -> elapsed it first entered warn range
const pursuerBlockedIds = new Set(); // SB-045 QA: drones whose contact was unfair-blocked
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
  if (absorbHit()) { sfx("smash"); return; } // OVERDRIVE eats one hit
  score = Math.max(0, score - PURSUER_HIT_PENALTY);
  resetLink(); // §3.10: pursuer hit resets link
  addFlow(FLOW.HIT); // §3.2: -40
  contractHit();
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
  addFlow(FLOW.PURSUER_DODGE); // §3.2: pursuer dodge +12
  addHit(100, rec.pos, 0xa5f3fc, "DODGE", null, 14, 8);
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
    // SB-045: the danger ring under the drone + the warning vignette are the
    // telegraph. Stamp first sight so contact can never pay on frame one.
    if (dist < PURSUER_WARN_DIST) {
      if (!pursuerSeenAt.has(id)) pursuerSeenAt.set(id, elapsed);
      if (pursuerWarnCd <= 0) {
        const last = pursuerWarnedAt.get(id);
        if (last === undefined || elapsed - last >= 3) {
          pursuerWarnedAt.set(id, elapsed);
          pursuerWarnCd = 1.1;
          onPursuerWarning();
        }
      }
    }
    if (dist <= radius + PURSUER_HIT_PAD) {
      const seenAt = pursuerSeenAt.get(id);
      const age = seenAt === undefined ? 0 : elapsed - seenAt;
      if (age < PURSUER_TELEGRAPH_GRACE || !threatOnScreen(rec.pos)) {
        if (!pursuerBlockedIds.has(id)) {
          pursuerBlockedIds.add(id); pursuerBlocked++;
          if (age < PURSUER_TELEGRAPH_GRACE) pursuerBlockedGrace++; else pursuerBlockedOffscreen++;
        }
        continue;
      }
      if (pursuerHitCd <= 0) {
        onPursuerHit(rec);
        pursuerHitCd = 1.2;
        pursuerLastHit = { at: elapsed, age: Math.round(age * 100) / 100, dist: Math.round(dist * 100) / 100, onscreen: true };
      }
      continue;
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
const _idleInput = { ix: 0, iy: 0, boost: false, brake: false, dash: false };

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
let bossHits = 0, bossSlamsInside = 0, bossSlamsOutside = 0, bossPhaseEvents = 0, bossSlamBlocked = 0;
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
  logPacingEvent("bossEngage"); // SB-045 timeline evidence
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
  // SB-045: the slam resolves only where its telegraph could be read.
  if (!threatOnScreen(rec.pos)) { bossSlamBlocked++; return; }
  try { fx.bossSlam?.(rec.pos, radius); bossWiring.slamFx++; } catch {}
  if (dist <= radius) {
    if (heroInvulnT > 0) return; // brief i-frames: one slam pays once
    bossSlamsInside++;
    score = Math.max(0, score - BOSS_SLAM_PENALTY);
    resetLink(); // a slam is a hit: link resets, flow drains
    addFlow(-25);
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
    addHit(BOSS_DODGE_BONUS, rec.pos, 0xa5f3fc, "DODGE", null, 14, 8);
    addFlow(10);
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
  logPacingEvent("bossWin"); // SB-045 win path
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
  // SB-045: the boss gate must be open before proximity alone can engage the
  // HUD/fight; the arena edge (b.active) is the world's own arming edge.
  const gateOpen = !!(world?.pacing && world.pacing.bossGate);
  const engaged = mode === "storm" && !bossDefeated && (!!b.active || (gateOpen && bossDistance() < 90));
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
  bossHits = 0; bossSlamsInside = 0; bossSlamsOutside = 0; bossPhaseEvents = 0; bossSlamBlocked = 0;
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
const applied = { sensitivity: 1, invertY: false, reducedMotion: false, colorblind: "off", fov: 62, highContrast: false, assist: "LIGHT" };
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
  if (changed("assist")) { // SB-044: assist is a meta SETTINGS enum now
    applied.assist = getSetting(meta, "assist");
    assistBase = ASSIST_LEVELS.includes(applied.assist) ? applied.assist : "LIGHT";
    assistPityRings = 0; assistMissStreak = 0;
  }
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
  // SB-045: once the storm-front beat fires the front is here, even in the core.
  const target = mode === "storm" || pacing.stormFront || inBand ? 1 : 0;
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
  const hot = (overdriveActive() || flow > 70) && state === "playing"; // SB-044: flow heat
  warmGrade += ((hot ? 1 : 0) - warmGrade) * (1 - Math.exp(-2.0 * Math.max(0, dt)));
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

/* ---------------- HUD (SB-042: §4.6 four-element budget) ---------------- */
const hudCache = {};
function setText(el, key, val) { if (!el) return; if (hudCache[key] !== val) { hudCache[key] = val; el.textContent = val; } }
// 4/4: one contextual prompt, max 2 s, then it is gone.
let promptHideAt = 0;
function showPrompt(text, ms = 2000) {
  if (!els.ctxPrompt) return;
  els.ctxPrompt.textContent = text;
  els.ctxPrompt.classList.add("on");
  promptHideAt = performance.now() + ms;
}
function updatePrompt() {
  if (promptHideAt && performance.now() > promptHideAt) {
    promptHideAt = 0;
    els.ctxPrompt?.classList.remove("on");
  }
}
// 3/4: reticle - flow arc + link numeral + dash pip.
function updateReticle() {
  const ready01 = Math.round(THREE.MathUtils.clamp(hero.dashReady01 ?? 1, 0, 1) * 100) / 100;
  if (hudCache.dashPip !== ready01) {
    hudCache.dashPip = ready01;
    if (els.dashPip) els.dashPip.style.strokeDasharray = `${ready01 * 100} 100`;
  }
  const f = Math.round(flow * 10) / 10;
  if (hudCache.flow !== f) {
    hudCache.flow = f;
    if (els.flowArc) els.flowArc.style.strokeDasharray = `${f} 100`;
  }
  renderLink();
}
function updateHUD() {
  setText(els.score, "score", score);
  setText(els.timer, "timer", `${Math.ceil(timeLeft)}s`);
  // SB-009: cache the danger toggle so steady states don't rewrite styles 60x/s.
  const danger = state === "playing" && timeLeft <= 10;
  if (hudCache.danger !== danger) { hudCache.danger = danger; els.timer?.classList.toggle("danger", danger); }
  updateReticle();
  updatePrompt();
  // Ground assist warning (§2.4): visible street glow below y=5.
  const lowAlt = state === "playing" && hero.position.y < GROUND_ASSIST_Y;
  if (hudCache.lowAlt !== lowAlt) { hudCache.lowAlt = lowAlt; els.groundGlow?.classList.toggle("on", lowAlt); }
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
  // Rings are captured by the swept plane test (updateRingCapture, §2.5);
  // the magnet upgrade only pulls an un-taken ring toward the hero.
  for (const r of world.rings || []) {
    if (r.taken) continue;
    const p = syncItem(r);
    if (!p) continue;
    const d = p.distanceTo(hero.position);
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
    elapsed += dt * qaClockRate;
    timeLeft -= dt * qaClockRate;
    applyPacing(); // SB-045: fire the encounter beats the clock just passed
    if (timeLeft <= 0) { timeLeft = 0; endRun(); }
    if (featherHintOn && (stats.rings >= 1 || elapsed > 6)) hideFeatherHint(); // SB-012: learned by ring 1 (or 6s)
    updateLink(dt);      // SB-044: link window decay
    updateOverdrive(dt); // SB-044: overdrive drain + thrust restore
    if (strikeQueued) { strikeQueued = false; doStrike(); } // SB-037: start before the hero steps
    const input = readInput(dt);
    const ground = groundStep(dt, input); // SB-053: rooftop land / run / jump edge
    hero.update(dt, ground.input, world);
    if (ground.grounded) groundPin(dt);    // SB-053: stay glued to the roof after hero physics
    updateRingCapture(); // SB-042: swept plane capture from the previous position (§2.5)
    // SB-021: input-layer brake authority. hero.js's air brake alone takes ~1s
    // from cruise; this extra damping is what makes braking stop in <0.6s while
    // keeping the frozen hero contract untouched.
    if (input.brake) hero.velocity.multiplyScalar(Math.exp(-BRAKE_ASSIST * dt));
    dashQueued = false;
    world.update(dt, t, hero.position);
    notePacingProgress(); // SB-045: first-smash / first-pursuer evidence
    updateBoss(dt); // SB-037: engagement edges, strike contact, slam/phase reactions
    updateQuest(dt); // SB-053: 3-step chain marker + boss-gate step
    updateHazards(); // SB-020: reads world.hazards || [] (Storm Rush only)
    updatePursuers(dt); // SB-023 x SB-027: warn / hit / dodge reactions
    updateRainSplashes(dt); // SB-025 x SB-027: storm-quarter splashes
    const speed = hero.velocity.length();
    const speedN = Math.min(1, speed / 50); // SB-004 speed lines / wind audio (guarded: absent on stub fx)
    // §3.2: sustained speed above 80% of max feeds FLOW at +1.5/s.
    if (!overdriveActive() && speed > LOOP_HARD_MAX * 0.8) addFlow(FLOW.SPEED * dt);
    try { fx.setSpeed01?.(speedN); } catch {}
    try { sound.setWind?.(speedN); } catch {}
    trySound("setFlowTier", flowTier()); // SB-046: flow/overdrive/link drive the score
    fx.update(dt);
    checkPickups(dt);
    hero.position.x = THREE.MathUtils.clamp(hero.position.x, -world.bounds.x, world.bounds.x);
    hero.position.z = THREE.MathUtils.clamp(hero.position.z, -world.bounds.z - 40, world.bounds.z);
    if (!groundMode) hero.position.y = THREE.MathUtils.clamp(hero.position.y, 1, world.bounds.top); // SB-053: a rooftop run owns its own y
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
  updateGrade(dt);      // SB-032: dash punch + flow warmth (reduced-motion aware)
  updateHUD();
  updateShadowCam(); // SB-028: sun shadow frustum rides with the hero
  renderFrame(dt);
}

// Debug/QA handle (SB-006): lets headless playtests teleport the hero and read
// run state. Additive only — no contract surface changes.
try {
  window.__skybound = {
    hero, world, meta, fx, sound, startRun, endRun,
    enterPhotoMode, exitPhotoMode, capturePhoto, capturePhotoBlob, capturePhotoDataUrl, // SB-017 QA
    getPhoto: () => ({ active: photoMode, returnState: photoReturnState, theta: photoTheta, phi: photoPhi, radius: photoRadius, target: photoTarget.toArray() }), // SB-017 QA
    // SB-020 QA: mode switch + fake storm hazards (world.hazards is SB-019's,
    // absent on this branch, so addHazard creates it when it can).
    setMode: (m) => setMode(m),
    getMode: () => mode,
    getStorm: () => ({
      mode, timeLeft, hits: stormHits, nears: stormNears, flashes: stormFlashes, last: lastHazard,
      blocked: stormBlocked, // SB-045: strikes that could not hurt (unarmed/offscreen)
      blockedUnarmed: stormBlockedUnarmed, blockedOffscreen: stormBlockedOffscreen,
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
    getControls: () => ({
      spec: "v4", ...CONTROL_V4,
      keymap: { ...KEYMAP }, padmap: { ...PADMAP },
      assist: {
        base: assistBase, effective: assistEffective(),
        pityRings: assistPityRings, missStreak: assistMissStreak,
        captureR: captureRadius(), funnel: ASSIST_FUNNEL[assistEffective()] || 0,
        captureRByTier: { ...ASSIST_CAPTURE_R }, funnelByTier: { ...ASSIST_FUNNEL },
        pityMisses: PITY_MISSES, pityRings: PITY_RINGS, funnelRange: FUNNEL_RANGE,
        funnelConeDeg: THREE.MathUtils.radToDeg(FUNNEL_CONE),
      },
      capture: { planeTol: RING_PLANE_TOL, fallbackR: RING_FALLBACK_R, missJudgeR: MISS_JUDGE_R },
      brakeAssist: BRAKE_ASSIST, deadzone: PAD_DEADZONE,
    }),
    // SB-042 control harness hooks (§5.3 checks 1-10): deterministic reads and
    // writes through the same code paths the game uses.
    setAssist: (level) => setAssist(level),
    getAssist: () => ({
      base: assistBase, effective: assistEffective(),
      pityRings: assistPityRings, missStreak: assistMissStreak,
      captureR: captureRadius(), funnel: ASSIST_FUNNEL[assistEffective()] || 0,
    }),
    qa: {
      teleport: (pos, dir, speed = 0) => {
        if (Array.isArray(pos)) hero.position.set(pos[0], pos[1], pos[2]);
        else if (pos) hero.position.set(pos.x, pos.y, pos.z);
        _qaDir.set(0, 0, 0);
        if (Array.isArray(dir)) _qaDir.fromArray(dir);
        else if (dir) _qaDir.copy(dir);
        else _qaDir.copy(hero.forward);
        if (_qaDir.lengthSq() > 1e-8) {
          _qaDir.normalize();
          hero.forward.copy(_qaDir);
          hero._yaw = Math.atan2(-_qaDir.x, -_qaDir.z);
          hero._pitch = Math.asin(THREE.MathUtils.clamp(_qaDir.y, -1, 1));
          hero._yawRate = 0;
        }
        hero.velocity.copy(hero.forward).multiplyScalar(Number(speed) || 0);
        _prevHeroPos.copy(hero.position);
        snapCamera();
        return { pos: hero.position.toArray(), dir: hero.forward.toArray(), vel: hero.velocity.toArray() };
      },
      ringPose: (i) => {
        const r = world.rings?.[i];
        if (!r) return null;
        const p = itemPos(r);
        if (!p) return null;
        const n = r.mesh ? r.mesh.getWorldDirection(new THREE.Vector3()) : new THREE.Vector3(0, 0, 1);
        const right = new THREE.Vector3().crossVectors(n, WORLD_UP);
        if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
        right.normalize();
        return { pos: p.toArray(), normal: n.toArray(), right: right.toArray(), taken: !!r.taken, courseIndex: r.courseIndex, radius: ringRadiusOf(r) };
      },
      resetRing: (i) => {
        const r = world.rings?.[i];
        if (!r) return false;
        r.taken = false; r._scored = false; r._pityCounted = false;
        if (r.mesh) r.mesh.visible = true;
        return true;
      },
      sweptProbe: (i, p0, p1, capR) => {
        const r = world.rings?.[i];
        if (!r) return null;
        const a = new THREE.Vector3().fromArray(p0), b = new THREE.Vector3().fromArray(p1);
        const res = sweptRingCross(r, a, b, Number.isFinite(capR) ? capR : captureRadius());
        return { hit: res.hit, r: res.r, crossed: res.crossed };
      },
      stickMath: (x, y, deadzone) => {
        const s = shapeStick(Number(x) || 0, Number(y) || 0,
          Number.isFinite(deadzone) ? deadzone : CONTROL_V4.STICK_DEADZONE_TOUCH);
        return { x: s.x, y: s.y, mag: s.mag };
      },
      cameraRoll: () => {
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        return { bank, rightY: right.y, fov: camera.fov };
      },
      hudElements: () => {
        const list = [...document.querySelectorAll(".hud-flight-line > *, #reticle, #ctx-prompt.on")];
        return list.filter((el) => (el.checkVisibility
          ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
          : el.getClientRects().length > 0)).map((el) => el.id || el.className);
      },
      steerSource: () => lastSteerSource,
      // SB-045 pacing harness hooks: drive one beat without waiting on the
      // clock, force a pursuit spawn, and read the view test the fairness gate
      // uses (so a harness can prove an offscreen threat cannot pay damage).
      setPacing: (p) => {
        const live = world.setPacing(p);
        if (p && typeof p === "object") {
          for (const k of ["stormFront", "pair", "bossGate"]) if (p[k] !== undefined) pacing[k] = !!p[k];
        }
        return { ...live };
      },
      spawnPursuer: () => {
        try { world._firstSmash = true; world._pursuerTimer = 0; } catch { return false; }
        return true;
      },
      onscreen: (pos) => {
        if (!pos) return false;
        const v = Array.isArray(pos) ? new THREE.Vector3().fromArray(pos) : new THREE.Vector3(pos.x, pos.y, pos.z);
        return threatOnScreen(v);
      },
      setClockRate: (n) => {
        qaClockRate = Math.max(0.1, Math.min(60, Number(n) || 1));
        return qaClockRate;
      },
    },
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
      // SB-042: no pointer lock and no steering aim - this is camera look only.
      locked: false, x: camYawOffset, y: camPitchOffset,
      yaw: camYawOffset, pitch: camPitchOffset, dragging: camDragId !== null,
      sens: (() => { try { return applied.sensitivity; } catch { return 1; } })(),
      chip: "", chipHidden: true,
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
    // SB-046 QA: drive the fun-loop music tiers without flying a whole run.
    // flowTier() itself stays the one mapping (read via getState().flowTier).
    setFlowQa: (v) => { flow = Math.max(0, Math.min(FLOW_MAX, Number(v) || 0)); return flow; },
    setLinkQa: (n) => {
      link = Math.max(1, Math.min(LINK.MAX, Math.round(Number(n) || 1)));
      linkT = link > 1 ? LINK.WINDOW : 0;
      renderLink();
      return link;
    },
    setOverdriveQa: (on) => { if (on) startOverdrive(); else endOverdrive(); return overdriveActive(); },
    setDynForcedMs: (ms) => { dynForcedMs = ms; }, // SB-012 QA: force measured frame ms (null = real dt)
    setFrozen: (v) => { qaFrozen = !!v; }, // SB-027 QA: freeze sim, keep rendering for posed screenshots
    getFrozen: () => qaFrozen,
    // SB-027 QA: pursuit reactions, settings application, wave-5 FX wiring.
    getPursuer: () => ({
      active: (() => { try { return (world.pursuers || []).length; } catch { return 0; } })(),
      warns: pursuerWarns, hits: pursuerHits, dodges: pursuerDodges,
      blocked: pursuerBlocked, blockedGrace: pursuerBlockedGrace, blockedOffscreen: pursuerBlockedOffscreen, lastHit: pursuerLastHit, // SB-045 fairness reads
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
    getMusic: () => { try { return sound.getMusicState(); } catch { return null; } }, // SB-046: tier/band/boss/mix snapshot
    getState: () => ({
      state, score, timeLeft, elapsed, stats: { ...stats },
      mode, modeSeconds: modeDef().seconds, best: bestForMode(), bests: { ...meta.bests },
      shardsEarned: shardsEarned(),
      // SB-044 fun loop v2 surface (harness reads these directly).
      flow: Math.round(flow * 100) / 100, link, linkT,
      linkMult: linkMult(), flowTier: flowTier(),
      overdrive: overdriveActive(), overdriveT, overdriveStarts, overdriveAbsorbed,
      nearMissFlowAt,
      contract: contract ? { id: contract.def.id, label: contract.def.label, progress: contract.progress, target: contract.def.target, done: contract.done, reward: contract.def.reward } : null,
      gear: { equipped: meta.gearEquipped, owned: [...meta.gear], charge: meta.gearCharge, offer: [...gearOffer] },
      runs: meta.runs, splits: meta.splits ? { score: meta.splits.score, rings: { ...meta.splits.rings } } : null,
      runSplits: { ...runSplits },
      results: { shown: !!els.results && !els.results.hidden, again: els.playBtn ? els.playBtn.textContent : "", shopHidden: !!els.shop?.hidden, boardHidden: !!els.onlinePanel?.hidden },
      featherHint: featherHintOn, featherSeen: featherHintSeen(), // SB-012 QA reads (SB-017: meta-backed)
      photo: { active: photoMode, returnState: photoReturnState, theta: photoTheta, phi: photoPhi, radius: photoRadius }, // SB-017 QA
      victory: (() => { try { return { on: !!hero._victoryOn, blend: hero._victory || 0 }; } catch { return { on: false, blend: 0 }; } })(), // SB-024 x SB-027 QA
      steer: { x: steer.mx, y: steer.my, z: steer.mz },
      dynRes: { tier: dynTier, tiers: [...DYN_TIERS], pixelRatio: renderer.getPixelRatio(), cap: pixelRatioCap() },
    }),
    // SB-045 QA: the encounter timeline (beats fired, timestamp log, teaching
    // gate evidence, boss gate visibility and the arena the boss fights in).
    getPacing: () => ({
      elapsed, mode, seconds: modeDef().seconds, clockRate: qaClockRate,
      schedule: (PACING_BEATS[mode] || PACING_BEATS.classic).map((b) => ({ ...b })),
      beats: { ...pacing }, cursor: pacingCursor,
      log: pacingLog.map((e) => ({ ...e })),
      firstSmash: !!world?._firstSmash,
      pursuers: (world?.pursuers || []).length,
      gateVisible: !!(world?._gatewayMesh && world._gatewayMesh.visible),
      beaconVisible: !!(world?._beaconMesh && world._beaconMesh.visible),
      arena: world?.boss?.arena ? { ...world.boss.arena } : null,
      boss: {
        active: !!world?.boss?.active, engaged: bossEngaged, defeated: bossDefeated,
        hp01: world?.boss?.hp01, phase: world?.boss?.phase,
      },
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
        slamBlocked: bossSlamBlocked, gateOpen: !!(world?.pacing && world.pacing.bossGate),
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
    // SB-053 QA: ground verbs, citizen rescue, quest chain, POW + comic post.
    getAction: () => ({
      grounded: groundMode, heroGrounded: (() => { try { return hero.grounded === true; } catch { return false; } })(),
      floorY: groundY, gap: hero.position.y - groundY,
      lands: landCount, jumps: jumpCount, coyoteT,
      runSpeed: Math.hypot(hero.velocity.x, hero.velocity.z),
      quest: quest ? {
        step: quest.step, progress: quest.progress, done: quest.done,
        label: questStepLabel(), bonus: questShardBonus,
      } : null,
      questAdvances, questCompletions, marker: lastQuestMarker,
      citizens: worldList("citizens").length,
      pow: { word: powEl?.dataset.word || null, shown: !!powEl?.classList.contains("show"), shows: powShows },
      citizenBubble: { shown: !!citizenBubble?.classList.contains("show"), text: citizenBubble?.textContent || "", shows: citizenBubbleShows },
      comic: { supported: typeof post?.setComic === "function", on: comicOn, filter: post?.filter || null, photo: photoMode },
      pacing: { ...pacing },
    }),
    pressJump: () => { jumpQueued = true; return true; },
    firePow: (word) => powWord(word || POW_WORDS.smash),
    rescueCitizenQa: (i = 0) => {
      const c = worldList("citizens")[Number(i) || 0];
      if (!c || typeof world.onCitizen !== "function") return false;
      world.onCitizen(c);
      return true;
    },
    setPhotoFilterQa: (id) => {
      try { post?.setFilter?.(id ?? null); } catch {}
      syncComicForPhoto();
      return { filter: post?.filter || null, comic: (() => { try { return post?.comic ?? null; } catch { return null; } })(), on: comicOn };
    },
    setComicQa: (preset) => {
      const ok = applyComic(preset);
      return { ok, on: comicOn, comic: (() => { try { return post?.comic ?? null; } catch { return null; } })() };
    },
    questQa: (kind) => questEvent(kind || "citizen", hero.position),
    refreshMarkerQa: () => refreshQuestMarker(),
    holdComicQa: (ms = 12000) => {
      // Screenshot staging: keep the POW/bubble beat on screen past the slow
      // headless capture. Pure timer re-arm; no game logic changes.
      const hold = Math.max(1000, Math.min(60000, Number(ms) || 12000));
      clearTimeout(powTimer); clearTimeout(citizenBubbleTimer);
      powTimer = setTimeout(() => {
        powEl?.classList.remove("show");
        if (powEl && fallbackStyled.has(powEl)) { powEl.style.opacity = "0"; powEl.style.transform = "translate(-50%,-50%) rotate(-7deg) scale(.55)"; }
      }, hold);
      citizenBubbleTimer = setTimeout(() => {
        citizenBubble?.classList.remove("show");
        if (citizenBubble && fallbackStyled.has(citizenBubble)) { citizenBubble.style.opacity = "0"; citizenBubble.style.transform = "translateX(-50%) rotate(-3deg) scale(.9)"; }
      }, hold);
      return hold;
    },
  };
} catch {}

// SB-037: bridge the Warden's world events (telegraph/slam/phase) into main
// before the loop starts; resetBossFight() below seeds the HUD/intensity state.
if (world && typeof world === "object") world.onBossEvent = onBossEvent;
buildSettingsUI(); // SB-027: settings panel rows from the meta SETTINGS schema
applySettings();    // and push the saved values into the live game (incl. SB-044 assist)
assistBase = readAssistSetting(); // boot read: the assist level now lives in meta SETTINGS
resetRun();
setState("menu");
renderModeSelect();
renderContractSelect();
if (els.onlinePanel) els.onlinePanel.hidden = false; // SB-044: the daily board lives in the menu
void refreshLeaderboard();
applyComic("ink"); // SB-053: comic-ink post preset by default (no-op until SB-049 lands)
ensurePow();       // SB-053: the .pow contract element exists from boot (adopts SB-052's)
frame();
