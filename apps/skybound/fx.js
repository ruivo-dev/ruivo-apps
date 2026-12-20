// SB-004 owns this file. Contract: docs/skybound-design.md
// Pooled particles / shockwaves / debris / speed-lines + WebAudio synth Sound.
// No assets, no external calls, no per-burst allocations (all pools preallocated).
//
// SB-031 (VFX v2 redesign) upgraded the visual layer, all additive:
// - speed lines v2: per-line speed factors, radial convergence, tapered
//   vertex-colour streaks that stretch with speed;
// - impact sparks v2: directional cone burst (impactSparks(pos, dir, ...),
//   also used by smashFX when a direction is given);
// - dash chromatic streak: RGB-fringed streak copies on dash (dashChromatic);
// - storm ambience motes: a persistent, twinkling drift field around the
//   camera (setStorm(0..1) tunes it);
// - setQuality("high" | "low"): halves every emission cap on the low tier
//   for mobile. Default "high", so existing callers are unchanged.
//
// SB-018 (audio depth) added to Sound below: an adaptive 4-bar synth score
// (pad bed + speed-driven bass/kick + combo-driven arp/hats), a soft-clip
// master limiter, and a single lookahead scheduler. Sound's original API is
// unchanged; all additions are optional methods.
//
// Stub API preserved: FX.burst, FX.shockwave, FX.kick, FX.speedFov, FX.update
// (main reads fx.shakeAmt), Sound.resume/setMuted/pickup/smash/dash/rescue/ui/gameOver.
// Additive (backward compatible): FX.setSpeed01(v) [+ FX.setWind alias],
// FX.debrisBurst(pos,color,n,speed) [aliases debris/spawnDebris], FX.smashFX(pos,color)
// (burst+debris+shockwave+kick in one call), FX.dashKick(), Sound.setWind(0..1)
// [+ Sound.setSpeed01 alias], Sound.nearMiss() (tick for near-miss).
// SB-001 wiring suggestion: per frame fx.setSpeed01(speedN); sound.setWind(speedN);
// on smash fx.smashFX(pos, hex) instead of burst+kick; on near-miss sound.nearMiss().
//
// SB-025 (storm FX pack) adds pooled additive effects: lightningFlash,
// rainSplash, ringShatter, dashAfterimages (auto-fired by dashKick) and
// comboBurst. Every pool is preallocated with a hard cap, the hot paths only
// write into existing typed arrays, and prefers-reduced-motion (read once at
// init) halves counts and turns the flash into a faint tint. The API above and
// the Sound class are unchanged.
//
// SB-035 (boss kit) adds an additive boss layer on top, all optional:
// - FX.bossCharge(pos, t01): a charge glow (one pooled billboard per source,
//   sticky by position) with jagged electric tendrils that intensify with t01
//   (0..1) and drain when the caller stops refreshing them;
// - FX.bossSlam(pos, radius): ground shockwave rings (own ground-plane pool),
//   a dust cone, debris and a camera kick;
// - FX.bossPhaseShift(pos, phase, onGrade?): radial burst + chromatic rings;
//   onGrade(k) (or {onGrade}) receives a 0..1 chromatic-flash strength so the
//   caller can push it into the post grade -- no callback, no flash;
// - FX.bossDefeat(pos): a 3-burst explosion over 1.2s plus falling embers,
//   sequenced by update(dt) from a small pooled queue;
// - Sound.thunderSting(): low rolling rumble with a sharp crack on top;
// - Sound.bossHitTick(combo): short metallic tick that climbs with the chain;
// - Sound.setBossIntensity(0..1): ducks the music pad and raises a low drone.
// Every new pool is preallocated and hard-capped, the hot paths allocate
// nothing, and reduced motion halves counts, stills the flicker and softens
// the kicks.
//
// SB-041 (feedback juice v3) layers on top, all additive and optional:
// - input micro-feedback: FX.thrustPuff / brakeFlare / turnStreak (each fires
//   the same frame it is called), plus FX.inputFeedback(input, pos?, dir?) for
//   exact control edges. One pooled InstancedMesh holds every input streak, so
//   the whole layer is a single draw call. Without explicit wiring, update()
//   infers thrust/brake from the speed01 derivative and turns from camera yaw,
//   so the feedback is already alive in the shipped loop;
// - pickup escalation: FX.pickupBurst(pos, step, ringHex?) ramps ring shards,
//   sparks and shockwave size/colour with the combo step (FX.pickupTier maps a
//   step to tier 0..4) and comboBurst now rides the same ramp;
// - Sound voice cap: every one-shot SFX claims one of 4 voices
//   (Sound._droppedVoices counts the ones shed, rescue/boss outrank ticks);
// - Sound speed bands: the score's layers enter on 4 speed bands with
//   hysteresis (Sound.speedBand / getMusicState() for QA);
// - Sound.setMix({music,sfx,ui}) trims the buses live and the master limiter
//   now guarantees a 0.95 ceiling (limitSample exported for tests).
//
// SB-046 (audio mix v2) ties the score to the fun loop, all additive:
// - Sound.setFlowTier(0..3) drives the music layers from FLOW / OVERDRIVE /
//   LINK instead of raw speed. The speed band stays the fallback for callers
//   that never send a flow signal;
// - boss duck composes with the tiers: setBossIntensity(0..1) still pulls the
//   pad and arp down while the drone rises, at every tier;
// - per-bus balance lives in MIX_DEFAULT (music sits under SFX, UI under
//   both), the master limiter keeps the 0.95 ceiling and music voices never
//   consume the 4 one-shot SFX slots.
import * as THREE from "./three.module.min.js";

const MAX_PARTICLES = 2000;
const MAX_SPARKS = 700;           // SB-031: fine, fast impact sparks (own small points)
const MAX_DEBRIS = 260;
const MAX_SHOCKWAVES = 18;
const SPEED_LINE_COUNT = 80;
const TAU = Math.PI * 2;

// ---- SB-031 v2 constants (all preallocated pools) ----
const MAX_MOTES = 160;            // ambient storm dust around the camera
const MOTE_MIN_DIST = 3.5;        // never spawn a mote in the camera's face
const MOTE_BOX = { x: 22, y: 13, z: 22 };  // half-extents around the camera
const QUALITY_SCALE = { high: 1, low: 0.5 };


// ---- SB-025 additive FX pools (preallocated; these are hard caps) ----
const MAX_RING_SHARDS = 96;       // torus-arc fragments, instanced (one draw call)
const RING_SHATTER_N = 14;        // fragments per ringShatter call
const MAX_AFTERIMAGES = 12;       // dash trail quads
const AFTERIMAGES_PER_DASH = 3;   // "3 fading copies" per dash
const FLASH_DECAY_PER_S = 5;      // full flash -> 0 in ~200ms
const MAX_SPLASH = 18;            // droplets per rainSplash call
const COMBO_RAMP = [0x22d3ee, 0x7cfc9a, 0xffd84d, 0xff9f43, 0xff5d8f, 0xc77dff];

// ---- SB-035 boss kit pools (preallocated; hard caps) ----
const MAX_BOSS_CHARGES = 3;       // simultaneous charge glows (boss + adds)
const CHARGE_STRANDS = 10;        // electric tendrils per charge
const CHARGE_SEGS = 4;            // jagged segments per tendril
const MAX_GROUND_RINGS = 4;       // slam shockwave rings on the ground plane
const MAX_DEFEATS = 3;            // concurrent defeat sequences
const DEFEAT_STAGES = 3;          // bursts per defeat...
const DEFEAT_STAGE_T = [0, 0.5, 1.0];   // ...at these seconds (done by 1.2s)
const DEFEAT_LIFE = 1.2;
const BOSS_PHASE_COLORS = [0x7cfcff, 0xc77dff, 0xff5d8f];   // phase 1..3
const DEFEAT_COLORS = [0xffd27a, 0xff9f43, 0xffe6f2];

// ---- SB-041 juice constants (preallocated pools; hard caps) ----
const MAX_INPUT_STREAKS = 24;     // thrust / brake / turn streaks, one instanced draw
const SFX_MAX_VOICES = 4;         // simultaneous one-shot SFX events (layered cues count once)
const SFX_PRIO = { ui: 1, nearMiss: 1, dash: 2, pickup: 3, smash: 3, rescue: 4, boss: 3, sting: 4, combo: 3 };
const SPEED_BAND_EDGES = [0.22, 0.46, 0.70];   // 4 bands: cruise / fast / surge / redline
const SPEED_BAND_HYSTERESIS = 0.04;            // keeps a band from flapping at the edge
// SB-046: flow tiers are the authored music states (0 calm .. 3 overdrive).
// The band edges above stay the fallback for callers with no flow signal.
const FLOW_TIER_MAX = 3;
// SB-046 bus balance, tuned against the final one-shot set (SB-041 + SB-044):
// music sits under gameplay SFX, UI blips sit under both. These are the
// user-facing trims (setMix can still move them); the limiter is the ceiling.
const MIX_DEFAULT = { music: 0.9, sfx: 1, ui: 0.8 };
const LIMIT_CEILING = 0.95;       // master limiter can never output past this
const LIMIT_DRIVE = 1.8;          // tanh drive of the soft clip

// ---- SB-018 adaptive score constants (4-bar Am-F-C-G loop @120bpm) ----
// The scheduler works on a 16th-note grid (64 steps = 4 bars = 8s) and only
// ever does scalar math; every note pattern is a module-level constant so the
// tick allocates nothing beyond the WebAudio nodes it schedules.
const MUSIC_STEP = 60 / 120 / 4;       // 16th note = 0.125s
const MUSIC_STEPS = 64;                // 4 bars x 16 steps
const MUSIC_LOOKAHEAD = 0.22;          // schedule ~200ms ahead
const MUSIC_TICK_MS = 50;              // single lookahead scheduler interval
const MUSIC_ROOT = [110.0, 87.31, 130.81, 98.0];              // A2 F2 C3 G2
const MUSIC_CHORD = [
  [220.0, 261.63, 329.63],             // Am
  [174.61, 220.0, 261.63],             // F
  [261.63, 329.63, 392.0],             // C
  [196.0, 246.94, 293.66],             // G
];
// per-16th bass multiplier: root on 0/3/8, octave on 6/14, fifth on 11
const MUSIC_BASS_AT = [1, 0, 0, 1, 0, 0, 2, 0, 1, 0, 0, 1.5, 0, 0, 2, 0];

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const posXYZ = (p, out) => {
  if (Array.isArray(p)) out.set(p[0] || 0, p[1] || 0, p[2] || 0);
  else if (p) out.set(p.x || 0, p.y || 0, p.z || 0);
  return out;
};
const hexRGB = (hex, out) => {
  const h = (hex | 0) >>> 0;
  out[0] = ((h >> 16) & 255) / 255; out[1] = ((h >> 8) & 255) / 255; out[2] = (h & 255) / 255;
  return out;
};

// Soft round sprite for points (procedural, generated once).
function makeDotTexture() {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.18, "rgba(255,255,255,0.9)");
  grad.addColorStop(0.5, "rgba(255,255,255,0.25)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// SB-025: soft radial streak sprite for dash afterimages (generated once).
function makeStreakTexture() {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.5)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// SB-035: soft radial glow for the boss charge orb (generated once).
function makeGlowTexture() {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.25, "rgba(255,255,255,0.55)");
  grad.addColorStop(0.6, "rgba(255,255,255,0.12)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// SB-018: tanh soft-clip curve for the master limiter (bounded output, no
// harsh digital clipping when score + SFX stack up). SB-041 normalises the
// curve to a hard 0.95 ceiling, so the master can never peak past it; the
// exported limitSample is the same math the curve bakes (harness-friendly).
export function limitSample(x) {
  const v = Number.isFinite(x) ? (x < -1 ? -1 : x > 1 ? 1 : x) : 0;
  return LIMIT_CEILING * Math.tanh(LIMIT_DRIVE * v) / Math.tanh(LIMIT_DRIVE);
}
function makeSoftClipCurve() {
  const n = 1024, curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = limitSample(x);
  }
  return curve;
}

export class FX {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.shakeAmt = 0;              // read by main (stub contract)
    this.speed01 = 0;               // smoothed speed 0..1 (additive introspection)
    this._speedTarget = 0;
    this._speedExplicit = false;    // true once setSpeed01/speedFov(v) called; then no inference
    this._tmpColor = new THREE.Color();
    this._fovKick = 0;
    this._t = 0;
    this._tmpV = new THREE.Vector3(); this._tmpV2 = new THREE.Vector3(); this._tmpV3 = new THREE.Vector3();
    this._tmpQ = new THREE.Quaternion();
    this._tmpE = new THREE.Euler();
    this._tmpM = new THREE.Matrix4();
    this._tmpS = new THREE.Vector3();
    this._col = [0, 0, 0];
    // SB-031 v2 state (all preallocated; setQuality only rescales emission caps)
    this._quality = "high";
    this._qualityScale = QUALITY_SCALE.high;
    this._unitY = new THREE.Vector3(0, 1, 0);
    this._unitX = new THREE.Vector3(1, 0, 0);
    this._cx = new THREE.Vector3();
    this._cy = new THREE.Vector3();
    this._lastCamPos = new THREE.Vector3();
    this._camSmooth = new THREE.Vector3();
    this._camInit = false;

    this._initParticles(scene);
    this._initSparks(scene);
    this._initDebris(scene);
    this._initShockwaves(scene);
    this._initSpeedLines(scene);
    this._initRingShards(scene);
    this._initAfterimages(scene);
    this._initMotes(scene);
    this._initBossKit(scene);
    this._initInputStreaks(scene);
    // SB-041: input feedback state (explicit calls win; auto inference is the
    // no-wiring fallback, both share the same rate limits).
    this._inThrust = false; this._inBrake = false; this._inTurn = 0;
    this._inPuffAt = -9; this._inFlareAt = -9; this._inTurnAt = -9;
    this._inLastExplicit = -9; this._inSpeedPrev = 0;
    this._inYaw = 0; this._inYawInit = false;
    this._inputPuffs = 0; this._inputFlares = 0; this._inputTurns = 0;
    this._juicePos = new THREE.Vector3();   // private temps: never clobbered by called methods
    this._juiceDir = new THREE.Vector3();

    // SB-025: motion preference is read once at init (browser only; Node
    // harnesses and non-DOM environments keep the full-motion default).
    this.reducedMotion = false;
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      try { this.reducedMotion = !!window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { /* ignore */ }
    }
    this._flashLevel = 0;
    this._flashOpacity = 0;        // introspection/tests; the DOM overlay mirrors it
    this._flashEl = null;
    this._flashShown = -1;
  }

  // ---------- quality scaling (SB-031 v2) ----------
  // Every emission count goes through here: the low tier halves it, and the
  // floor of 1 keeps effects visible (never silently dropped).
  _n(n, min = 1) { return Math.max(min, Math.round(n * this._qualityScale)); }

  setQuality(level) {
    const q = level === "low" ? "low" : "high";
    this._quality = q;
    this._qualityScale = QUALITY_SCALE[q];
    if (this._motes) this._motes.geometry.setDrawRange(0, q === "low" ? MAX_MOTES >> 1 : MAX_MOTES);
    if (this._speedLines) this._speedLines.geometry.setDrawRange(0, (q === "low" ? SPEED_LINE_COUNT >> 1 : SPEED_LINE_COUNT) * 2);
    if (this._isMesh) this._isMesh.count = q === "low" ? MAX_INPUT_STREAKS >> 1 : MAX_INPUT_STREAKS;
    return this;
  }

  // ---------- particles ----------
  _initParticles(scene) {
    this._pPos = new Float32Array(MAX_PARTICLES * 3);
    this._pCol = new Float32Array(MAX_PARTICLES * 3);
    this._pBase = new Float32Array(MAX_PARTICLES * 3);
    this._pVel = new Float32Array(MAX_PARTICLES * 3);
    this._pLife = new Float32Array(MAX_PARTICLES);
    this._pMaxLife = new Float32Array(MAX_PARTICLES);
    this._pGrav = new Float32Array(MAX_PARTICLES);
    this._pCursor = 0;
    this._dotTex = makeDotTexture();   // shared with the ambient motes
    for (let i = 0; i < MAX_PARTICLES; i++) this._pPos[i * 3 + 1] = -9999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this._pPos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(this._pCol, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({
      size: 0.34, map: this._dotTex, vertexColors: true, transparent: true,
      opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    this._points = new THREE.Points(geo, mat);
    this._points.frustumCulled = false;
    this._points.renderOrder = 20;
    scene.add(this._points);
  }

  burst(pos, colorHex, n = 24, speed = 8, lifeOpt) {
    const life = (lifeOpt && typeof lifeOpt === "object") ? (lifeOpt.life ?? 0.9) : (lifeOpt ?? 0.9);
    const gravity = (lifeOpt && typeof lifeOpt === "object") ? (lifeOpt.gravity ?? 7) : 7;
    const up = (lifeOpt && typeof lifeOpt === "object") ? (lifeOpt.up ?? 0) : 0;
    posXYZ(pos, this._tmpV);
    hexRGB(colorHex, this._col);
    const px = this._tmpV.x, py = this._tmpV.y, pz = this._tmpV.z;
    const cr = this._col[0], cg = this._col[1], cb = this._col[2];
    const count = Math.max(1, Math.min(MAX_PARTICLES, this._n(n | 0)));
    for (let k = 0; k < count; k++) {
      const i = this._pCursor; this._pCursor = (this._pCursor + 1) % MAX_PARTICLES;
      const i3 = i * 3;
      const z = Math.random() * 2 - 1, th = Math.random() * TAU, r = Math.sqrt(Math.max(0, 1 - z * z));
      const sp = speed * (0.25 + Math.random() * 0.75);
      this._pPos[i3] = px; this._pPos[i3 + 1] = py; this._pPos[i3 + 2] = pz;
      this._pVel[i3] = r * Math.cos(th) * sp;
      this._pVel[i3 + 1] = z * sp + up;
      this._pVel[i3 + 2] = r * Math.sin(th) * sp;
      const bright = (0.65 + Math.random() * 0.6);
      this._pBase[i3] = cr * bright; this._pBase[i3 + 1] = cg * bright; this._pBase[i3 + 2] = cb * bright;
      this._pCol[i3] = this._pBase[i3]; this._pCol[i3 + 1] = this._pBase[i3 + 1]; this._pCol[i3 + 2] = this._pBase[i3 + 2];
      const ml = life * (0.5 + Math.random() * 0.7);
      this._pLife[i] = ml; this._pMaxLife[i] = ml; this._pGrav[i] = gravity;
    }
    this._points.geometry.attributes.color.needsUpdate = true;
    this._points.geometry.attributes.position.needsUpdate = true;
  }

  _updateParticles(dt) {
    const pos = this._pPos, col = this._pCol, base = this._pBase, vel = this._pVel;
    // SB-009: hoist the drag exponential out of the per-particle loop (was one
    // Math.exp per live particle per frame) and skip the GPU buffer upload
    // entirely while no particles are alive (menu/idle frames were uploading
    // 2000*3 floats x2 attributes every frame for nothing).
    const drag = Math.exp(-1.1 * dt);
    let anyAlive = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this._pLife[i] <= 0) continue;
      anyAlive = true;
      this._pLife[i] -= dt;
      const i3 = i * 3;
      if (this._pLife[i] <= 0) { pos[i3 + 1] = -9999; col[i3] = col[i3 + 1] = col[i3 + 2] = 0; continue; }
      vel[i3] *= drag; vel[i3 + 2] *= drag;
      vel[i3 + 1] = vel[i3 + 1] * drag - this._pGrav[i] * dt;
      pos[i3] += vel[i3] * dt; pos[i3 + 1] += vel[i3 + 1] * dt; pos[i3 + 2] += vel[i3 + 2] * dt;
      if (pos[i3 + 1] < 0.06) { pos[i3 + 1] = 0.06; vel[i3 + 1] *= -0.32; }
      const f = this._pLife[i] / this._pMaxLife[i];
      const b = f * f * 0.9 + f * 0.1;
      col[i3] = base[i3] * b; col[i3 + 1] = base[i3 + 1] * b; col[i3 + 2] = base[i3 + 2] * b;
    }
    if (!anyAlive) return;
    this._points.geometry.attributes.position.needsUpdate = true;
    this._points.geometry.attributes.color.needsUpdate = true;
  }

  // ---------- SB-031: fine spark pool ----------
  // Sparks are a separate Points pool with a much smaller world size than the
  // chunky burst particles: at close range a 0.34-size burst point covers ~20px
  // and reads as a blob, while these stay hair-fine streaks of light.
  _initSparks(scene) {
    this._sPos = new Float32Array(MAX_SPARKS * 3);
    this._sCol = new Float32Array(MAX_SPARKS * 3);
    this._sBase = new Float32Array(MAX_SPARKS * 3);
    this._sVel = new Float32Array(MAX_SPARKS * 3);
    this._sLife = new Float32Array(MAX_SPARKS);
    this._sMaxLife = new Float32Array(MAX_SPARKS);
    this._sGrav = new Float32Array(MAX_SPARKS);
    this._sCursor = 0;
    for (let i = 0; i < MAX_SPARKS; i++) this._sPos[i * 3 + 1] = -9999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this._sPos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(this._sCol, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({
      size: 0.16, map: this._dotTex, vertexColors: true, transparent: true,
      opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    this._sparks = new THREE.Points(geo, mat);
    this._sparks.frustumCulled = false;
    this._sparks.renderOrder = 21;
    scene.add(this._sparks);
  }

  _emitSpark(px, py, pz, vx, vy, vz, r, g, b, life, gravity) {
    const i = this._sCursor; this._sCursor = (this._sCursor + 1) % MAX_SPARKS;
    const i3 = i * 3;
    this._sPos[i3] = px; this._sPos[i3 + 1] = py; this._sPos[i3 + 2] = pz;
    this._sVel[i3] = vx; this._sVel[i3 + 1] = vy; this._sVel[i3 + 2] = vz;
    this._sBase[i3] = r; this._sBase[i3 + 1] = g; this._sBase[i3 + 2] = b;
    this._sCol[i3] = r; this._sCol[i3 + 1] = g; this._sCol[i3 + 2] = b;
    this._sLife[i] = life; this._sMaxLife[i] = life; this._sGrav[i] = gravity;
  }

  _updateSparks(dt) {
    const pos = this._sPos, col = this._sCol, base = this._sBase, vel = this._sVel;
    const drag = Math.exp(-0.7 * dt);
    let any = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (this._sLife[i] <= 0) continue;
      any = true;
      this._sLife[i] -= dt;
      const i3 = i * 3;
      if (this._sLife[i] <= 0) { pos[i3 + 1] = -9999; col[i3] = col[i3 + 1] = col[i3 + 2] = 0; continue; }
      vel[i3] *= drag; vel[i3 + 2] *= drag;
      vel[i3 + 1] = vel[i3 + 1] * drag - this._sGrav[i] * dt;
      pos[i3] += vel[i3] * dt; pos[i3 + 1] += vel[i3 + 1] * dt; pos[i3 + 2] += vel[i3 + 2] * dt;
      if (pos[i3 + 1] < 0.05) { pos[i3 + 1] = 0.05; vel[i3 + 1] *= -0.3; }
      const f = this._sLife[i] / this._sMaxLife[i];
      const bb = f * f * 0.9 + f * 0.1;
      col[i3] = base[i3] * bb; col[i3 + 1] = base[i3 + 1] * bb; col[i3 + 2] = base[i3 + 2] * bb;
    }
    if (!any) return;
    this._sparks.geometry.attributes.position.needsUpdate = true;
    this._sparks.geometry.attributes.color.needsUpdate = true;
  }

  // ---------- debris (instanced boxes: gravity, spin, one bounce, shrink-fade) ----------
  _initDebris(scene) {
    this._dPos = new Float32Array(MAX_DEBRIS * 3);
    this._dVel = new Float32Array(MAX_DEBRIS * 3);
    this._dRot = new Float32Array(MAX_DEBRIS * 3);       // euler radians
    this._dSpin = new Float32Array(MAX_DEBRIS * 3);      // rad/s per axis
    this._dLife = new Float32Array(MAX_DEBRIS);
    this._dMaxLife = new Float32Array(MAX_DEBRIS);
    this._dScale = new Float32Array(MAX_DEBRIS);
    this._dBounced = new Uint8Array(MAX_DEBRIS);
    this._dCursor = 0;
    const geo = new THREE.BoxGeometry(0.34, 0.34, 0.34);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.15 });
    this._debrisMesh = new THREE.InstancedMesh(geo, mat, MAX_DEBRIS);
    this._debrisMesh.frustumCulled = false;
    this._debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const c = new THREE.Color(0);
    this._tmpM.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this._debrisMesh.setMatrixAt(i, this._tmpM);
      this._debrisMesh.setColorAt(i, c);
    }
    this._debrisMesh.instanceMatrix.needsUpdate = true;
    if (this._debrisMesh.instanceColor) this._debrisMesh.instanceColor.needsUpdate = true;
    scene.add(this._debrisMesh);
  }

  debrisBurst(pos, colorHex, n = 12, speed = 7) {
    posXYZ(pos, this._tmpV);
    hexRGB(colorHex, this._col);
    const px = this._tmpV.x, py = this._tmpV.y, pz = this._tmpV.z;
    const count = Math.max(1, Math.min(MAX_DEBRIS, this._n(n | 0)));
    const c = this._tmpColor;
    for (let k = 0; k < count; k++) {
      const i = this._dCursor; this._dCursor = (this._dCursor + 1) % MAX_DEBRIS;
      const i3 = i * 3;
      const z = Math.random() * 2 - 1, th = Math.random() * TAU, r = Math.sqrt(Math.max(0, 1 - z * z));
      const sp = speed * (0.35 + Math.random() * 0.85);
      this._dPos[i3] = px; this._dPos[i3 + 1] = py; this._dPos[i3 + 2] = pz;
      this._dVel[i3] = r * Math.cos(th) * sp;
      this._dVel[i3 + 1] = Math.abs(z * sp) + speed * 0.35;
      this._dVel[i3 + 2] = r * Math.sin(th) * sp;
      this._dRot[i3] = Math.random() * TAU; this._dRot[i3 + 1] = Math.random() * TAU; this._dRot[i3 + 2] = Math.random() * TAU;
      this._dSpin[i3] = (Math.random() - 0.5) * 14; this._dSpin[i3 + 1] = (Math.random() - 0.5) * 14; this._dSpin[i3 + 2] = (Math.random() - 0.5) * 14;
      const bright = 0.55 + Math.random() * 0.7;
      c.setRGB(Math.min(1, this._col[0] * bright + 0.06), Math.min(1, this._col[1] * bright + 0.06), Math.min(1, this._col[2] * bright + 0.08));
      this._debrisMesh.setColorAt(i, c);
      const ml = 0.9 + Math.random() * 0.9;
      this._dLife[i] = ml; this._dMaxLife[i] = ml;
      this._dScale[i] = 0.6 + Math.random() * 1.1;
      this._dBounced[i] = 0;
    }
    if (this._debrisMesh.instanceColor) this._debrisMesh.instanceColor.needsUpdate = true;
  }
  debris(pos, colorHex, n, speed) { return this.debrisBurst(pos, colorHex, n, speed); }
  spawnDebris(pos, colorHex, n, speed) { return this.debrisBurst(pos, colorHex, n, speed); }

  _updateDebris(dt) {
    let any = false;
    for (let i = 0; i < MAX_DEBRIS; i++) {
      if (this._dLife[i] <= 0) continue;
      any = true;
      this._dLife[i] -= dt;
      const i3 = i * 3;
      if (this._dLife[i] <= 0) {
        this._tmpM.makeScale(0, 0, 0); this._debrisMesh.setMatrixAt(i, this._tmpM); continue;
      }
      this._dVel[i3 + 1] -= 20 * dt;
      this._dPos[i3] += this._dVel[i3] * dt;
      this._dPos[i3 + 1] += this._dVel[i3 + 1] * dt;
      this._dPos[i3 + 2] += this._dVel[i3 + 2] * dt;
      const floorY = 0.17 * this._dScale[i];
      if (this._dPos[i3 + 1] < floorY) {
        this._dPos[i3 + 1] = floorY;
        if (!this._dBounced[i]) {
          this._dBounced[i] = 1;
          this._dVel[i3 + 1] *= -0.42; this._dVel[i3] *= 0.65; this._dVel[i3 + 2] *= 0.65;
          this._dSpin[i3] *= 0.45; this._dSpin[i3 + 1] *= 0.45; this._dSpin[i3 + 2] *= 0.45;
        } else { this._dVel[i3 + 1] = 0; this._dVel[i3] *= 0.8; this._dVel[i3 + 2] *= 0.8; }
      }
      this._dRot[i3] += this._dSpin[i3] * dt; this._dRot[i3 + 1] += this._dSpin[i3 + 1] * dt; this._dRot[i3 + 2] += this._dSpin[i3 + 2] * dt;
      const frac = this._dLife[i] / this._dMaxLife[i];
      const s = this._dScale[i] * (frac < 0.3 ? frac / 0.3 : 1);
      this._tmpE.set(this._dRot[i3], this._dRot[i3 + 1], this._dRot[i3 + 2]);
      this._tmpQ.setFromEuler(this._tmpE);
      this._tmpV.set(this._dPos[i3], this._dPos[i3 + 1], this._dPos[i3 + 2]);
      this._tmpS.set(s, s, s);
      this._tmpM.compose(this._tmpV, this._tmpQ, this._tmpS);
      this._debrisMesh.setMatrixAt(i, this._tmpM);
    }
    if (any) this._debrisMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------- shockwaves (expanding camera-facing rings, pooled) ----------
  _initShockwaves(scene) {
    this._waves = [];
    const geo = new THREE.RingGeometry(0.965, 1, 64);
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 21;
      scene.add(mesh);
      this._waves.push({ mesh, mat, life: 0, maxLife: 0.55, maxR: 7.5 });
    }
    this._waveCursor = 0;
  }

  // maxR is optional (SB-035): boss bursts pass a tighter radius so a phase
  // pop stays around the boss instead of filling the screen. Old calls are
  // unchanged and get the original 7.5.
  shockwave(pos, colorHex, maxR) {
    const w = this._waves[this._waveCursor]; this._waveCursor = (this._waveCursor + 1) % MAX_SHOCKWAVES;
    posXYZ(pos, this._tmpV);
    w.mesh.position.copy(this._tmpV);
    w.mat.color.setHex(colorHex | 0);
    w.maxR = Number.isFinite(maxR) ? Math.max(1, Math.min(40, maxR)) : 7.5;
    w.life = w.maxLife; w.mesh.visible = true; w.mesh.scale.setScalar(0.3);
    if (this.camera) w.mesh.lookAt(this.camera.position);
  }

  _updateShockwaves(dt) {
    for (const w of this._waves) {
      if (w.life <= 0) continue;
      w.life -= dt;
      if (w.life <= 0) { w.mesh.visible = false; w.mat.opacity = 0; continue; }
      const t = 1 - w.life / w.maxLife;                 // 0..1
      const eased = 1 - Math.pow(1 - t, 3);             // easeOutCubic
      w.mesh.scale.setScalar(0.3 + eased * w.maxR);
      w.mat.opacity = (1 - t) * (1 - t) * 0.85;
      if (this.camera) w.mesh.lookAt(this.camera.position);
    }
  }

  // ---------- speed lines v2 (SB-031): radial streaks that stretch with speed ----------
  // Per line: its own speed factor, radial convergence toward the screen
  // center, and a tapered vertex-colour tail (bright head -> transparent) so
  // fast lines read as motion streaks instead of uniform sticks.
  _initSpeedLines(scene) {
    this._slPos = new Float32Array(SPEED_LINE_COUNT * 6);
    this._slCol = new Float32Array(SPEED_LINE_COUNT * 6);
    this._slAng = new Float32Array(SPEED_LINE_COUNT);
    this._slRad = new Float32Array(SPEED_LINE_COUNT);
    this._slZ = new Float32Array(SPEED_LINE_COUNT);
    this._slSpd = new Float32Array(SPEED_LINE_COUNT);
    for (let i = 0; i < SPEED_LINE_COUNT; i++) this._slRespawn(i, true);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this._slPos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(this._slCol, 3).setUsage(THREE.DynamicDrawUsage));
    this._slMat = new THREE.LineBasicMaterial({
      color: 0xffffff, vertexColors: true, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this._speedLines = new THREE.LineSegments(geo, this._slMat);
    this._speedLines.frustumCulled = false;
    this._speedLines.renderOrder = 22;
    this._speedLines.visible = false;
    scene.add(this._speedLines);
  }

  _slRespawn(i, scatter) {
    this._slAng[i] = Math.random() * TAU;
    // Spawn far out, with a radius proportional to depth: lines start at the
    // screen's edge lanes instead of crossing the center, then sweep outward.
    this._slZ[i] = scatter ? (-3 - Math.random() * 34) : (-26 - Math.random() * 12);
    this._slRad[i] = -this._slZ[i] * (0.30 + Math.random() * 0.42);
    this._slSpd[i] = 0.7 + Math.random() * 0.6;
  }

  _updateSpeedLines(dt) {
    if (!this.camera) return;
    const s = this.speed01;
    const fade = s <= 0.24 ? 0 : Math.min(1, (s - 0.24) / 0.5);
    this._slMat.opacity = fade * (0.26 + 0.18 * s);
    this._speedLines.visible = fade > 0.02;
    if (!this._speedLines.visible) return;
    const cam = this.camera;
    const active = this._quality === "low" ? SPEED_LINE_COUNT >> 1 : SPEED_LINE_COUNT;
    const speedZ = 16 + 54 * s;
    const stretch = 0.5 + 7 * Math.pow(s, 1.3);
    const cr = 0.70 + 0.24 * s, cg = 0.85 + 0.10 * s, cb = 1.0;
    const outward = dt * (0.6 + 2.4 * s);
    for (let i = 0; i < active; i++) {
      this._slZ[i] += dt * speedZ * this._slSpd[i];
      this._slRad[i] += outward * this._slSpd[i];
      if (this._slZ[i] > -1.2) this._slRespawn(i, false);
      const x = Math.cos(this._slAng[i]) * this._slRad[i];
      const y = Math.sin(this._slAng[i]) * this._slRad[i] * 0.82;
      const z = this._slZ[i], i6 = i * 6;
      // taper length near the camera plane so streaks never blow up to screen-wide lines
      const nearF = 0.2 + 0.8 * Math.min(1, Math.max(0, (-z - 1.2) / 6));
      const len = stretch * this._slSpd[i] * nearF;
      this._tmpV.set(x, y, z).applyQuaternion(cam.quaternion).add(cam.position);
      this._tmpV2.set(x, y, z - len).applyQuaternion(cam.quaternion).add(cam.position);
      this._slPos[i6] = this._tmpV.x; this._slPos[i6 + 1] = this._tmpV.y; this._slPos[i6 + 2] = this._tmpV.z;
      this._slPos[i6 + 3] = this._tmpV2.x; this._slPos[i6 + 4] = this._tmpV2.y; this._slPos[i6 + 5] = this._tmpV2.z;
      // head bright, tail black: additive blending turns that into a taper
      this._slCol[i6] = cr; this._slCol[i6 + 1] = cg; this._slCol[i6 + 2] = cb;
      this._slCol[i6 + 3] = 0; this._slCol[i6 + 4] = 0; this._slCol[i6 + 5] = 0;
    }
    this._speedLines.geometry.attributes.position.needsUpdate = true;
    this._speedLines.geometry.attributes.color.needsUpdate = true;
  }

  // ---------- SB-025: storm FX pack (additive, pooled, reduced-motion aware) ----------
  // Shared particle-pool write used by the new effects (burst() is untouched).
  _emitParticle(px, py, pz, vx, vy, vz, r, g, b, life, gravity) {
    const i = this._pCursor; this._pCursor = (this._pCursor + 1) % MAX_PARTICLES;
    const i3 = i * 3;
    this._pPos[i3] = px; this._pPos[i3 + 1] = py; this._pPos[i3 + 2] = pz;
    this._pVel[i3] = vx; this._pVel[i3 + 1] = vy; this._pVel[i3 + 2] = vz;
    this._pBase[i3] = r; this._pBase[i3 + 1] = g; this._pBase[i3 + 2] = b;
    this._pCol[i3] = r; this._pCol[i3 + 1] = g; this._pCol[i3 + 2] = b;
    this._pLife[i] = life; this._pMaxLife[i] = life; this._pGrav[i] = gravity;
  }

  // Full-screen white/blue flash decaying over ~200ms. Reduced motion keeps a
  // faint tint instead of a strobe (preference read once in the constructor).
  // The overlay div is created lazily, only in a DOM environment.
  lightningFlash(intensity = 1) {
    const v = Number.isFinite(intensity) ? Math.max(0, Math.min(2, intensity)) : 1;
    this._flashLevel = Math.min(1.5, this._flashLevel + 0.55 + v * 0.55);
    if (!this._flashEl && typeof document !== "undefined") {
      const el = document.createElement("div");
      el.id = "sb-fx-flash";
      el.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:60;opacity:0;" +
        "background:linear-gradient(165deg,#f2f8ff 0%,#cfe2ff 42%,#8fb6ff 100%);mix-blend-mode:screen;";
      (document.body || document.documentElement).appendChild(el);
      this._flashEl = el;
    }
  }

  _updateFlash(dt) {
    if (this._flashLevel <= 0) {
      if (this._flashOpacity !== 0) {
        this._flashOpacity = 0;
        if (this._flashEl) { this._flashEl.style.opacity = "0"; this._flashShown = 0; }
      }
      return;
    }
    this._flashLevel = Math.max(0, this._flashLevel - dt * FLASH_DECAY_PER_S);
    const op = this._flashLevel * (this.reducedMotion ? 0.12 : 0.62);
    this._flashOpacity = op;
    if (this._flashEl) {
      const q = Math.round(op * 100) / 100;
      if (q !== this._flashShown) { this._flashShown = q; this._flashEl.style.opacity = String(q); }
    }
  }

  // Ring of droplets kicked up where rain hits (near the hero). Pooled.
  rainSplash(pos, n = 8) {
    posXYZ(pos, this._tmpV);
    const px = this._tmpV.x, py = this._tmpV.y, pz = this._tmpV.z;
    let count = Math.max(1, Math.min(MAX_SPLASH, this._n(n | 0)));
    if (this.reducedMotion) count = Math.max(1, count >> 1);
    for (let k = 0; k < count; k++) {
      const a = Math.random() * TAU;
      const sp = 0.5 + Math.random() * 1.7;
      const life = 0.16 + Math.random() * 0.22;
      this._emitParticle(
        px + Math.cos(a) * 0.3, py + 0.02, pz + Math.sin(a) * 0.3,
        Math.cos(a) * sp, 1.5 + Math.random() * 2.2, Math.sin(a) * sp,
        0.6 + Math.random() * 0.2, 0.78 + Math.random() * 0.18, 1,
        life, 15,
      );
    }
    this._points.geometry.attributes.position.needsUpdate = true;
    this._points.geometry.attributes.color.needsUpdate = true;
  }

  // Ring fragments (torus arcs) burst outward from a taken ring. One pooled
  // instanced mesh; per-instance state lives in flat typed arrays.
  _initRingShards(scene) {
    this._rsPos = new Float32Array(MAX_RING_SHARDS * 3);
    this._rsVel = new Float32Array(MAX_RING_SHARDS * 3);
    this._rsRot = new Float32Array(MAX_RING_SHARDS * 3);
    this._rsSpin = new Float32Array(MAX_RING_SHARDS * 3);
    this._rsCol = new Float32Array(MAX_RING_SHARDS * 3);
    this._rsLife = new Float32Array(MAX_RING_SHARDS);
    this._rsMaxLife = new Float32Array(MAX_RING_SHARDS);
    this._rsScale = new Float32Array(MAX_RING_SHARDS);
    this._rsCursor = 0;
    const geo = new THREE.TorusGeometry(0.6, 0.04, 4, 10, Math.PI * 0.5);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this._rsMesh = new THREE.InstancedMesh(geo, mat, MAX_RING_SHARDS);
    this._rsMesh.frustumCulled = false;
    this._rsMesh.renderOrder = 23;
    this._rsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const c = new THREE.Color(0);
    this._tmpM.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_RING_SHARDS; i++) {
      this._rsMesh.setMatrixAt(i, this._tmpM);
      this._rsMesh.setColorAt(i, c);
    }
    this._rsMesh.instanceMatrix.needsUpdate = true;
    if (this._rsMesh.instanceColor) this._rsMesh.instanceColor.needsUpdate = true;
    scene.add(this._rsMesh);
  }

  ringShatter(pos, colorHex = 0x22d3ee) {
    posXYZ(pos, this._tmpV);
    hexRGB(colorHex, this._col);
    const px = this._tmpV.x, py = this._tmpV.y, pz = this._tmpV.z;
    const cr = this._col[0], cg = this._col[1], cb = this._col[2];
    let n = this._n(RING_SHATTER_N, 2);
    if (this.reducedMotion) n = Math.max(2, n >> 1);
    const c = this._tmpColor;
    for (let k = 0; k < n; k++) {
      const i = this._rsCursor; this._rsCursor = (this._rsCursor + 1) % MAX_RING_SHARDS;
      const i3 = i * 3;
      const a = (k / n) * TAU + Math.random() * 0.35;
      const dx = Math.cos(a), dy = Math.sin(a) * 0.55 + (Math.random() - 0.5) * 0.4, dz = Math.sin(a) * 0.85;
      const inv = 1 / Math.max(0.001, Math.hypot(dx, dy, dz));
      const nx = dx * inv, ny = dy * inv, nz = dz * inv;
      this._rsPos[i3] = px + nx * 1.0; this._rsPos[i3 + 1] = py + ny * 1.0; this._rsPos[i3 + 2] = pz + nz * 1.0;
      const sp = 3 + Math.random() * 4.6;
      this._rsVel[i3] = nx * sp; this._rsVel[i3 + 1] = ny * sp + 1.6; this._rsVel[i3 + 2] = nz * sp;
      this._rsRot[i3] = Math.random() * TAU; this._rsRot[i3 + 1] = Math.random() * TAU; this._rsRot[i3 + 2] = Math.random() * TAU;
      this._rsSpin[i3] = (Math.random() - 0.5) * 16; this._rsSpin[i3 + 1] = (Math.random() - 0.5) * 16; this._rsSpin[i3 + 2] = (Math.random() - 0.5) * 16;
      const ml = 0.5 + Math.random() * 0.4;
      this._rsLife[i] = ml; this._rsMaxLife[i] = ml;
      this._rsScale[i] = 0.35 + Math.random() * 0.5;
      // Mostly saturated, with a hot white minority: additive overlap then
      // reads as coloured shards with a bright core, not a white knot.
      const hot = Math.random() < 0.16;
      const b = hot ? 1 : 0.35 + Math.random() * 0.35;
      this._rsCol[i3] = Math.min(1, cr * b + (hot ? 0.25 : 0.02));
      this._rsCol[i3 + 1] = Math.min(1, cg * b + (hot ? 0.25 : 0.02));
      this._rsCol[i3 + 2] = Math.min(1, cb * b + (hot ? 0.25 : 0.02));
      c.setRGB(this._rsCol[i3], this._rsCol[i3 + 1], this._rsCol[i3 + 2]);
      this._rsMesh.setColorAt(i, c);
    }
    if (this._rsMesh.instanceColor) this._rsMesh.instanceColor.needsUpdate = true;
  }

  _updateRingShards(dt) {
    let any = false;
    const c = this._tmpColor;
    for (let i = 0; i < MAX_RING_SHARDS; i++) {
      if (this._rsLife[i] <= 0) continue;
      any = true;
      this._rsLife[i] -= dt;
      const i3 = i * 3;
      if (this._rsLife[i] <= 0) {
        this._tmpM.makeScale(0, 0, 0);
        this._rsMesh.setMatrixAt(i, this._tmpM);
        continue;
      }
      this._rsVel[i3 + 1] -= 9 * dt;
      this._rsPos[i3] += this._rsVel[i3] * dt;
      this._rsPos[i3 + 1] += this._rsVel[i3 + 1] * dt;
      this._rsPos[i3 + 2] += this._rsVel[i3 + 2] * dt;
      this._rsRot[i3] += this._rsSpin[i3] * dt;
      this._rsRot[i3 + 1] += this._rsSpin[i3 + 1] * dt;
      this._rsRot[i3 + 2] += this._rsSpin[i3 + 2] * dt;
      const frac = this._rsLife[i] / this._rsMaxLife[i];
      const s = this._rsScale[i] * (0.35 + 0.65 * frac);
      this._tmpE.set(this._rsRot[i3], this._rsRot[i3 + 1], this._rsRot[i3 + 2]);
      this._tmpQ.setFromEuler(this._tmpE);
      this._tmpV.set(this._rsPos[i3], this._rsPos[i3 + 1], this._rsPos[i3 + 2]);
      this._tmpS.set(s, s, s * 0.6);
      this._tmpM.compose(this._tmpV, this._tmpQ, this._tmpS);
      this._rsMesh.setMatrixAt(i, this._tmpM);
      c.setRGB(this._rsCol[i3] * frac, this._rsCol[i3 + 1] * frac, this._rsCol[i3 + 2] * frac);
      this._rsMesh.setColorAt(i, c);
    }
    if (any) {
      this._rsMesh.instanceMatrix.needsUpdate = true;
      if (this._rsMesh.instanceColor) this._rsMesh.instanceColor.needsUpdate = true;
    }
  }

  // Fading streak quads left behind a dash (pool of 12, camera-billboarded).
  _initAfterimages(scene) {
    this._ai = [];
    const geo = new THREE.PlaneGeometry(1, 1);
    const streak = makeStreakTexture();   // one shared sprite for every copy
    for (let i = 0; i < MAX_AFTERIMAGES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x9be8ff, map: streak, transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 23;
      scene.add(mesh);
      this._ai.push({ mesh, mat, life: 0, maxLife: 0.4, sx: 0.5, sy: 1.2 });
    }
    this._aiCursor = 0;
  }

  _dirVec(dir, out) {
    if (dir) posXYZ(dir, out);
    else if (this.camera) this.camera.getWorldDirection(out);
    else out.set(0, 0, -1);
    if (out.lengthSq() < 1e-6) out.set(0, 0, -1);
    return out.normalize();
  }

  // One pooled streak quad. back = distance behind pos along dir, side =
  // lateral offset (perpendicular in the ground plane), life in seconds.
  _spawnStreak(px, py, pz, dx, dy, dz, back, side, colorHex, sx, sy, life) {
    const a = this._ai[this._aiCursor];
    this._aiCursor = (this._aiCursor + 1) % MAX_AFTERIMAGES;
    a.mesh.position.set(
      px - dx * back - dz * side + (Math.random() - 0.5) * 0.18,
      py - dy * back + (Math.random() - 0.5) * 0.18,
      pz - dz * back + dx * side + (Math.random() - 0.5) * 0.18,
    );
    if (this.camera) a.mesh.quaternion.copy(this.camera.quaternion);
    else a.mesh.lookAt(this._tmpV3.set(px + dx, py + dy, pz + dz));
    a.mat.color.setHex(colorHex | 0);
    a.sx = sx; a.sy = sy;
    a.mesh.scale.set(sx, sy, 1);
    a.maxLife = life; a.life = life;
    a.mesh.visible = true;
    return a;
  }

  dashAfterimages(pos, dir, colorHex = 0x9be8ff) {
    posXYZ(pos, this._tmpV);
    this._dirVec(dir, this._tmpV2);
    const n = this.reducedMotion ? 2 : this._n(AFTERIMAGES_PER_DASH);
    for (let k = 0; k < n; k++) {
      this._spawnStreak(
        this._tmpV.x, this._tmpV.y, this._tmpV.z,
        this._tmpV2.x, this._tmpV2.y, this._tmpV2.z,
        0.8 + k * 0.8, (k - (n - 1) * 0.5) * 0.28, colorHex,
        0.38 + k * 0.08, 1.15 + k * 0.25, 0.4,
      );
    }
  }

  // SB-031: RGB-fringed dash smear. Three thin additive copies split along the
  // streak axis plus a white core, short-lived so it reads as a speed pop, not
  // a persistent ghost. Skipped on the low tier / reduced motion.
  dashChromatic(pos, dir, colorHex = 0xffffff) {
    if (this._quality === "low" || this.reducedMotion) return;
    posXYZ(pos, this._tmpV);
    this._dirVec(dir, this._tmpV2);
    const cols = [0xff2f6a, 0x4dffa8, 0x2f7bff];
    for (let k = 0; k < 3; k++) {
      this._spawnStreak(
        this._tmpV.x, this._tmpV.y, this._tmpV.z,
        this._tmpV2.x, this._tmpV2.y, this._tmpV2.z,
        (k - 1) * 0.55, (k - 1) * 0.10, cols[k],
        0.20, 1.45 + k * 0.18, 0.17,
      );
    }
    this._spawnStreak(
      this._tmpV.x, this._tmpV.y, this._tmpV.z,
      this._tmpV2.x, this._tmpV2.y, this._tmpV2.z,
      0, 0, colorHex, 0.14, 1.7, 0.11,
    );
  }

  _updateAfterimages(dt) {
    for (const a of this._ai) {
      if (a.life <= 0) continue;
      a.life -= dt;
      if (a.life <= 0) { a.life = 0; a.mesh.visible = false; a.mat.opacity = 0; continue; }
      const f = a.life / a.maxLife;
      a.mat.opacity = f * f * 0.55;
      const g = 1 + (1 - f) * 0.8;
      a.mesh.scale.set(a.sx * g, a.sy * g, 1);
    }
  }

  // ---------- SB-031: storm ambience motes ----------
  // A persistent, twinkling drift field around the camera (one Points draw
  // call). setStorm(0..1) tunes the density/brightness; it defaults to a
  // subtle half so the world feels alive without wiring from main.
  _initMotes(scene) {
    this._mPos = new Float32Array(MAX_MOTES * 3);
    this._mBase = new Float32Array(MAX_MOTES * 3);
    this._mCol = new Float32Array(MAX_MOTES * 3);
    this._mPhase = new Float32Array(MAX_MOTES);
    this._mSpd = new Float32Array(MAX_MOTES);
    this._moteLevel = 0.5;
    for (let i = 0; i < MAX_MOTES; i++) {
      const i3 = i * 3;
      this._mPos[i3] = (Math.random() * 2 - 1) * MOTE_BOX.x;
      this._mPos[i3 + 1] = Math.random() * MOTE_BOX.y;
      this._mPos[i3 + 2] = (Math.random() * 2 - 1) * MOTE_BOX.z;
      this._mPhase[i] = Math.random() * TAU;
      this._mSpd[i] = 0.5 + Math.random();
      if (Math.random() < 0.24) { this._mBase[i3] = 1.0; this._mBase[i3 + 1] = 0.78; this._mBase[i3 + 2] = 0.45; }
      else { this._mBase[i3] = 0.55; this._mBase[i3 + 1] = 0.72; this._mBase[i3 + 2] = 1.0; }
      this._mCol[i3] = 0; this._mCol[i3 + 1] = 0; this._mCol[i3 + 2] = 0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this._mPos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(this._mCol, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({
      size: 0.05, map: this._dotTex, vertexColors: true, transparent: true,
      opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    this._motes = new THREE.Points(geo, mat);
    this._motes.frustumCulled = false;
    this._motes.renderOrder = 19;
    scene.add(this._motes);
  }

  setStorm(level) { this._moteLevel = clamp01(Number.isFinite(level) ? level : 0); return this; }

  _updateMotes(dt) {
    if (!this._motes) return;
    if (this._moteLevel <= 0.001) { this._motes.visible = false; return; }
    this._motes.visible = true;
    const cam = this.camera;
    const cx = cam ? cam.position.x : 0, cy = cam ? cam.position.y : 0, cz = cam ? cam.position.z : 0;
    const t = this._t;
    const active = this._quality === "low" ? MAX_MOTES >> 1 : MAX_MOTES;
    const drift = this.reducedMotion ? 0.25 : 1;
    const pos = this._mPos, col = this._mCol, base = this._mBase;
    for (let i = 0; i < active; i++) {
      const i3 = i * 3, ph = this._mPhase[i], sp = this._mSpd[i];
      pos[i3] += Math.sin(t * 0.7 + ph) * 0.35 * dt * sp * drift;
      pos[i3 + 1] += (0.10 + Math.cos(t * 0.5 + ph * 1.7) * 0.20) * dt * sp * drift;
      pos[i3 + 2] += Math.cos(t * 0.6 + ph) * 0.35 * dt * sp * drift;
      // wrap into the box around the camera, then push out of the lens
      if (pos[i3] - cx > MOTE_BOX.x) pos[i3] -= MOTE_BOX.x * 2;
      else if (pos[i3] - cx < -MOTE_BOX.x) pos[i3] += MOTE_BOX.x * 2;
      if (pos[i3 + 2] - cz > MOTE_BOX.z) pos[i3 + 2] -= MOTE_BOX.z * 2;
      else if (pos[i3 + 2] - cz < -MOTE_BOX.z) pos[i3 + 2] += MOTE_BOX.z * 2;
      if (pos[i3 + 1] - cy > MOTE_BOX.y) pos[i3 + 1] -= MOTE_BOX.y * 2;
      else if (pos[i3 + 1] - cy < -MOTE_BOX.y) pos[i3 + 1] += MOTE_BOX.y * 2;
      const ddx = pos[i3] - cx, ddy = pos[i3 + 1] - cy, ddz = pos[i3 + 2] - cz;
      const dist = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
      if (dist < MOTE_MIN_DIST) {
        const k = MOTE_MIN_DIST / Math.max(dist, 0.001);
        pos[i3] = cx + ddx * k; pos[i3 + 1] = cy + ddy * k; pos[i3 + 2] = cz + ddz * k;
      }
      const tw = this.reducedMotion ? 0.75 : (0.6 + 0.4 * Math.sin(t * (1.1 + sp) + ph * 4.0));
      const lv = this._moteLevel * tw;
      col[i3] = base[i3] * lv; col[i3 + 1] = base[i3 + 1] * lv; col[i3 + 2] = base[i3 + 2] * lv;
    }
    this._motes.geometry.attributes.position.needsUpdate = true;
    this._motes.geometry.attributes.color.needsUpdate = true;
  }

  // ---------- SB-041: pickup escalation + input micro-feedback ----------
  // Combo step -> visual tier (0..4). Tier boundaries sit on the milestone
  // steps main celebrates (3/5/7/9), so the visual ramp and the combo pop
  // agree on when the chain "levels up".
  pickupTier(step) {
    const s = Math.max(1, Math.min(24, step | 0 || 1));
    return s >= 9 ? 4 : s >= 7 ? 3 : s >= 5 ? 2 : s >= 3 ? 1 : 0;
  }

  // Full pickup signature: ring shards (the ring's own colour), a second
  // shatter ring from tier 2, sparks from tier 1, a shockwave from tier 2 and
  // a kick that grows with the tier. Every count is capped, so a 24-chain is
  // still one bounded effect. Returns the tier for callers/tests.
  pickupBurst(pos, step = 1, ringHex) {
    const s = Math.max(1, Math.min(24, step | 0 || 1));
    const tier = this.pickupTier(s);
    const hex = COMBO_RAMP[Math.min(COMBO_RAMP.length - 1, tier)];
    posXYZ(pos, this._juicePos);
    this.ringShatter(this._juicePos, Number.isFinite(ringHex) ? ringHex : hex);
    if (tier >= 2) {
      this._juicePos.y += 0.45;
      this.ringShatter(this._juicePos, hex);
      this._juicePos.y -= 0.45;
    }
    let n = this._n(10 + tier * 5, 4);
    if (this.reducedMotion) n = Math.max(4, n >> 1);
    this.burst(this._juicePos, hex, n, 6 + tier * 1.6);
    if (tier >= 1) this.impactSparks(this._juicePos, this._unitY, hex, 6 + tier * 3, 8 + tier * 2);
    if (tier >= 2) this.shockwave(this._juicePos, hex, 3 + tier);
    this.kick(0.04 + tier * 0.02);
    return tier;
  }

  // Combo milestone pop: the escalation burst plus its own ring and a kick
  // that stays bounded. Same call signature main already uses.
  comboBurst(pos, step = 1) {
    const s = Math.max(1, Math.min(24, step | 0 || 1));
    const hex = COMBO_RAMP[(s - 1) % COMBO_RAMP.length];
    this.pickupBurst(pos, s, hex);
    this.shockwave(pos, hex, 4 + Math.min(4, s * 0.4));
    this.kick(Math.min(0.3, 0.08 + s * 0.015));
  }

  // One pooled InstancedMesh for every input streak (thrust trail, brake
  // flare, turn streaks): 24 quads, one draw call, faded through per-instance
  // colour so there is no per-streak material.
  _initInputStreaks(scene) {
    this._isPos = new Float32Array(MAX_INPUT_STREAKS * 3);
    this._isVel = new Float32Array(MAX_INPUT_STREAKS * 3);
    this._isBase = new Float32Array(MAX_INPUT_STREAKS * 3);
    this._isLife = new Float32Array(MAX_INPUT_STREAKS);
    this._isMaxLife = new Float32Array(MAX_INPUT_STREAKS);
    this._isScale = new Float32Array(MAX_INPUT_STREAKS * 2);
    this._isCursor = 0;
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      map: makeStreakTexture(), color: 0xffffff, transparent: true, opacity: 0.9,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this._isMesh = new THREE.InstancedMesh(geo, mat, MAX_INPUT_STREAKS);
    this._isMesh.frustumCulled = false;
    this._isMesh.renderOrder = 22;
    this._isMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const c = new THREE.Color(0);
    this._tmpM.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_INPUT_STREAKS; i++) {
      this._isMesh.setMatrixAt(i, this._tmpM);
      this._isMesh.setColorAt(i, c);
    }
    this._isMesh.instanceMatrix.needsUpdate = true;
    if (this._isMesh.instanceColor) this._isMesh.instanceColor.needsUpdate = true;
    this._isMesh.visible = false;   // no streaks yet: no draw call
    scene.add(this._isMesh);
  }

  _emitInputStreak(x, y, z, vx, vy, vz, r, g, b, sx, sy, life) {
    const i = this._isCursor; this._isCursor = (this._isCursor + 1) % MAX_INPUT_STREAKS;
    this._isMesh.visible = true;
    const i3 = i * 3;
    this._isPos[i3] = x; this._isPos[i3 + 1] = y; this._isPos[i3 + 2] = z;
    this._isVel[i3] = vx; this._isVel[i3 + 1] = vy; this._isVel[i3 + 2] = vz;
    this._isBase[i3] = r; this._isBase[i3 + 1] = g; this._isBase[i3 + 2] = b;
    this._isLife[i] = life; this._isMaxLife[i] = life;
    this._isScale[i * 2] = sx; this._isScale[i * 2 + 1] = sy;
  }

  _updateInputStreaks(dt) {
    let any = false;
    const q = this.camera ? this.camera.quaternion : this._tmpQ.identity();
    const c = this._tmpColor;
    for (let i = 0; i < MAX_INPUT_STREAKS; i++) {
      if (this._isLife[i] <= 0) continue;
      any = true;
      this._isLife[i] -= dt;
      const i3 = i * 3;
      if (this._isLife[i] <= 0) {
        this._tmpM.makeScale(0, 0, 0);
        this._isMesh.setMatrixAt(i, this._tmpM);
        c.setRGB(0, 0, 0); this._isMesh.setColorAt(i, c);
        continue;
      }
      this._isPos[i3] += this._isVel[i3] * dt;
      this._isPos[i3 + 1] += this._isVel[i3 + 1] * dt;
      this._isPos[i3 + 2] += this._isVel[i3 + 2] * dt;
      const f = this._isLife[i] / this._isMaxLife[i];
      const ff = f * f;
      const grow = 1 + (1 - f) * 0.9;
      this._tmpV.set(this._isPos[i3], this._isPos[i3 + 1], this._isPos[i3 + 2]);
      this._tmpS.set(this._isScale[i * 2] * grow, this._isScale[i * 2 + 1] * grow, 1);
      this._tmpM.compose(this._tmpV, q, this._tmpS);
      this._isMesh.setMatrixAt(i, this._tmpM);
      c.setRGB(this._isBase[i3] * ff, this._isBase[i3 + 1] * ff, this._isBase[i3 + 2] * ff);
      this._isMesh.setColorAt(i, c);
    }
    if (any) {
      this._isMesh.instanceMatrix.needsUpdate = true;
      if (this._isMesh.instanceColor) this._isMesh.instanceColor.needsUpdate = true;
    }
    // One draw call is only paid while a streak is alive.
    this._isMesh.visible = any;
  }

  // Where input effects live when the caller has no hero position to hand:
  // just ahead of the camera, i.e. roughly where the hero is on screen.
  _focus(out) {
    if (this.camera) {
      this.camera.getWorldDirection(this._tmpV3);
      return out.copy(this.camera.position).addScaledVector(this._tmpV3, 7.5);
    }
    return out.set(0, 2, 0);
  }

  // Thrust start: a cool puff kicked backwards along the heading plus one
  // short trail streak. One frame, small counts, no allocation.
  thrustPuff(pos, dir, strength = 1) {
    const st = clamp01(Number.isFinite(strength) ? strength : 1);
    if (pos) posXYZ(pos, this._juicePos); else this._focus(this._juicePos);
    this._dirVec(dir || null, this._juiceDir);
    const p = this._juicePos, d = this._juiceDir;
    let n = this._n(8, 2);
    if (this.reducedMotion) n = Math.max(2, n >> 1);
    for (let k = 0; k < n; k++) {
      const sp = (1.5 + Math.random() * 2.5) * (0.5 + st);
      this._emitParticle(
        p.x - d.x * (0.4 + Math.random() * 0.7) + (Math.random() - 0.5) * 0.5,
        p.y - d.y * 0.5 + (Math.random() - 0.5) * 0.4,
        p.z - d.z * (0.4 + Math.random() * 0.7) + (Math.random() - 0.5) * 0.5,
        -d.x * sp + (Math.random() - 0.5) * 1.2,
        -d.y * sp + 0.6 + Math.random(),
        -d.z * sp + (Math.random() - 0.5) * 1.2,
        0.55 + Math.random() * 0.2, 0.82 + Math.random() * 0.15, 1,
        0.18 + Math.random() * 0.2, 2.5,
      );
    }
    if (!this.reducedMotion) {
      this._emitInputStreak(p.x - d.x * 0.3, p.y, p.z - d.z * 0.3, -d.x * 6, 0, -d.z * 6,
        0.5, 0.8, 1, 0.2 + st * 0.12, 1.1 + st * 0.3, 0.16 + st * 0.05);
    }
    this._points.geometry.attributes.position.needsUpdate = true;
    this._points.geometry.attributes.color.needsUpdate = true;
    this._inputPuffs++;
  }

  // Brake held: a warm flare in front of the hero with sparks that keep
  // travelling forward (the world keeps moving while you slow down).
  brakeFlare(pos, dir, strength = 1) {
    const st = clamp01(Number.isFinite(strength) ? strength : 1);
    if (pos) posXYZ(pos, this._juicePos); else this._focus(this._juicePos);
    this._dirVec(dir || null, this._juiceDir);
    const p = this._juicePos, d = this._juiceDir;
    let n = this._n(10, 2);
    if (this.reducedMotion) n = Math.max(2, n >> 1);
    for (let k = 0; k < n; k++) {
      const sp = (2 + Math.random() * 3.5) * (0.6 + st);
      this._emitParticle(
        p.x + d.x * 0.4 + (Math.random() - 0.5) * 0.6,
        p.y + 0.1 + (Math.random() - 0.5) * 0.5,
        p.z + d.z * 0.4 + (Math.random() - 0.5) * 0.6,
        d.x * sp + (Math.random() - 0.5) * 2,
        d.y * sp + 0.4 + Math.random() * 1.2,
        d.z * sp + (Math.random() - 0.5) * 2,
        1, 0.55 + Math.random() * 0.3, 0.2 + Math.random() * 0.2,
        0.18 + Math.random() * 0.22, 1.5,
      );
    }
    if (!this.reducedMotion) {
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1;
        this._emitInputStreak(
          p.x - d.z * side * 0.35, p.y + 0.05, p.z + d.x * side * 0.35,
          d.x * (2.5 + st * 2), 0.15, d.z * (2.5 + st * 2),
          1, 0.45 + k * 0.1, 0.18, 0.5 + st * 0.25, 0.85, 0.14 + st * 0.06,
        );
      }
    }
    this._points.geometry.attributes.position.needsUpdate = true;
    this._points.geometry.attributes.color.needsUpdate = true;
    this._inputFlares++;
  }

  // Turn: lateral streaks shed to the outside of the turn (side = -1 left,
  // +1 right) plus a couple of drifting particles.
  turnStreak(pos, dir, side = 1, strength = 1) {
    const sd = side < 0 ? -1 : 1;
    const st = clamp01(Number.isFinite(strength) ? strength : 1);
    if (pos) posXYZ(pos, this._juicePos); else this._focus(this._juicePos);
    this._dirVec(dir || null, this._juiceDir);
    const p = this._juicePos, d = this._juiceDir;
    // lateral axis in the ground plane (dir x up), pointing to the turn side
    this._cx.crossVectors(d, this._unitY);
    if (this._cx.lengthSq() < 1e-4) this._cx.copy(this._unitX);
    this._cx.normalize().multiplyScalar(-sd);   // shed opposite the turn
    let n = this._n(5, 2);
    if (this.reducedMotion) n = Math.max(2, n >> 1);
    for (let k = 0; k < n; k++) {
      const sp = 1.5 + Math.random() * 2.5;
      this._emitParticle(
        p.x + this._cx.x * (0.3 + Math.random() * 0.5),
        p.y + (Math.random() - 0.3) * 0.5,
        p.z + this._cx.z * (0.3 + Math.random() * 0.5),
        this._cx.x * sp + d.x * 1.5, 0.4 + Math.random(), this._cx.z * sp + d.z * 1.5,
        0.65, 0.9, 1, 0.14 + Math.random() * 0.16, 2,
      );
    }
    if (!this.reducedMotion) {
      for (let k = 0; k < 2; k++) {
        this._emitInputStreak(
          p.x + this._cx.x * (0.3 + k * 0.28), p.y + (k - 0.5) * 0.16,
          p.z + this._cx.z * (0.3 + k * 0.28),
          this._cx.x * (3 + st * 3), 0.2, this._cx.z * (3 + st * 3),
          0.55, 0.85, 1, 0.14, 1.2 + k * 0.3, 0.13 + st * 0.05,
        );
      }
    }
    this._points.geometry.attributes.position.needsUpdate = true;
    this._points.geometry.attributes.color.needsUpdate = true;
    this._inputTurns++;
  }

  // Near miss: a cold white-blue lateral snap past the hero plus a few
  // grazing sparks. Deliberately unlike smash (warm debris) and pickup
  // (ring shards): thin, fast, and gone in a quarter second.
  nearMissStreak(pos, side = 1, strength = 1) {
    const sd = side < 0 ? -1 : 1;
    const st = clamp01(Number.isFinite(strength) ? strength : 1);
    if (pos) posXYZ(pos, this._juicePos); else this._focus(this._juicePos);
    this._dirVec(null, this._juiceDir);
    const p = this._juicePos, d = this._juiceDir;
    this._cx.crossVectors(d, this._unitY);
    if (this._cx.lengthSq() < 1e-4) this._cx.copy(this._unitX);
    this._cx.normalize().multiplyScalar(-sd);
    let n = this._n(7, 2);
    if (this.reducedMotion) n = Math.max(2, n >> 1);
    for (let k = 0; k < n; k++) {
      const sp = 6 + Math.random() * 8 * (0.5 + st);
      this._emitSpark(
        p.x + this._cx.x * (0.2 + Math.random() * 0.5),
        p.y + (Math.random() - 0.4) * 0.5,
        p.z + this._cx.z * (0.2 + Math.random() * 0.5),
        this._cx.x * sp + d.x * 3, 0.5 + Math.random() * 1.5, this._cx.z * sp + d.z * 3,
        0.75 + Math.random() * 0.25, 0.9, 1, 0.10 + Math.random() * 0.18, 3,
      );
    }
    if (!this.reducedMotion) {
      for (let k = 0; k < 3; k++) {
        this._emitInputStreak(
          p.x + this._cx.x * k * 0.22, p.y + (k - 1) * 0.12, p.z + this._cx.z * k * 0.22,
          this._cx.x * (9 + k * 3), 0.2, this._cx.z * (9 + k * 3),
          0.8, 0.95, 1, 0.10, 1.5 + k * 0.4, 0.10 + st * 0.04,
        );
      }
    }
    this._sparks.geometry.attributes.position.needsUpdate = true;
    this._sparks.geometry.attributes.color.needsUpdate = true;
  }

  // Drone rescue: a green lift ring, upward motes and a soft shockwave -- reads
  // as "saved something" instead of another explosion.
  rescueBurst(pos) {
    posXYZ(pos, this._juicePos);
    this.shockwave(this._juicePos, 0x7cfc9a, 4.5);
    let n = this._n(16, 4);
    if (this.reducedMotion) n = Math.max(4, n >> 1);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * TAU, r = 0.4 + Math.random() * 0.8;
      this._emitParticle(
        this._juicePos.x + Math.cos(a) * r, this._juicePos.y + Math.random() * 0.4,
        this._juicePos.z + Math.sin(a) * r,
        Math.cos(a) * 0.8, 2.5 + Math.random() * 2.5, Math.sin(a) * 0.8,
        0.45 + Math.random() * 0.2, 1, 0.6, 0.5 + Math.random() * 0.4, -0.6,
      );
    }
    this._points.geometry.attributes.position.needsUpdate = true;
    this._points.geometry.attributes.color.needsUpdate = true;
  }

  // Exact control edges from main: { thrust, brake, mx } as the hero sees
  // them. pos/dir are optional (defaults to the camera focus). Suppresses the
  // speed/yaw inference for 0.15s so a frame can never double-fire.
  inputFeedback(input, pos, dir, dt = 0) {
    if (!input) return;
    this._inLastExplicit = this._t;
    const thrust = !!input.thrust, brake = !!input.brake;
    const mx = Number.isFinite(input.mx) ? input.mx : 0;
    if (thrust && (!this._inThrust || this._t - this._inPuffAt > 0.14)) {
      this._inPuffAt = this._t;
      this.thrustPuff(pos, dir, this._inThrust ? 0.6 : 1);
    }
    this._inThrust = thrust;
    if (brake && (!this._inBrake || this._t - this._inFlareAt > 0.18)) {
      this._inFlareAt = this._t;
      this.brakeFlare(pos, dir, this._inBrake ? 0.6 : 1);
    }
    this._inBrake = brake;
    if (Math.abs(mx) > 0.18 && Math.abs(mx - this._inTurn) > 0.25 && this._t - this._inTurnAt > 0.09) {
      this._inTurnAt = this._t;
      this.turnStreak(pos, dir, mx > 0 ? 1 : -1, Math.min(1, Math.abs(mx)));
    }
    this._inTurn = mx;
  }

  // No-wiring fallback: the loop already feeds speed01 and a camera every
  // frame, so derive the same micro-feedback from them. Rising speed reads as
  // thrust, a hard drop as braking, camera yaw rate as the turn.
  _updateInputAuto(dt) {
    if (!this.camera || dt <= 0) return;
    const dv = (this.speed01 - this._inSpeedPrev) / dt;
    this._inSpeedPrev = this.speed01;
    if (this._t - this._inLastExplicit < 0.15) return;
    if (dv > 0.25 && this._t - this._inPuffAt > 0.16) {
      this._inPuffAt = this._t;
      this.thrustPuff(null, null, Math.min(1, dv * 0.5));
    } else if (dv < -0.35 && this.speed01 > 0.15 && this._t - this._inFlareAt > 0.2) {
      this._inFlareAt = this._t;
      this.brakeFlare(null, null, Math.min(1, -dv * 0.4));
    }
    this.camera.getWorldDirection(this._tmpV3);
    const yaw = Math.atan2(this._tmpV3.x, this._tmpV3.z);
    if (this._inYawInit) {
      let dy = yaw - this._inYaw;
      if (dy > Math.PI) dy -= TAU; else if (dy < -Math.PI) dy += TAU;
      const rate = dy / dt;
      if (Math.abs(rate) > 0.5 && this._t - this._inTurnAt > 0.1) {
        this._inTurnAt = this._t;
        this.turnStreak(null, null, rate > 0 ? 1 : -1, Math.min(1, Math.abs(rate) * 0.25));
      }
    }
    this._inYaw = yaw; this._inYawInit = true;
  }

  // ---------- SB-035: boss kit (additive, pooled, bounded) ----------
  // Every effect below writes into preallocated pools only: charge glows
  // (3), ground rings (4) and defeat sequences (3) are fixed-size object
  // pools; dust, sparks, debris and embers reuse the shared ring-buffer pools
  // from above, so an arbitrarily long boss fight can never grow memory.
  _initBossKit(scene) {
    // Charge glows: one billboard + one LineSegments of jagged tendrils each.
    this._charges = [];
    const glowTex = makeGlowTexture();
    const quad = new THREE.PlaneGeometry(1, 1);
    const strandVerts = CHARGE_STRANDS * CHARGE_SEGS * 2;
    for (let i = 0; i < MAX_BOSS_CHARGES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: glowTex, color: 0xffffff, transparent: true, opacity: 0,
        depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(quad, mat);
      mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 24;
      scene.add(mesh);
      const linePos = new Float32Array(strandVerts * 3);
      const lineCol = new Float32Array(strandVerts * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(linePos, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute("color", new THREE.BufferAttribute(lineCol, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setDrawRange(0, 0);
      const lmat = new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const lines = new THREE.LineSegments(geo, lmat);
      lines.visible = false; lines.frustumCulled = false; lines.renderOrder = 24;
      scene.add(lines);
      this._charges.push({
        mesh, mat, lines, lmat, linePos, lineCol,
        x: 0, y: 0, z: 0, t01: 0, fresh: false, seed: i * 7.13,
      });
    }
    // Slam rings: flat expanding rings on the ground plane.
    this._gRings = [];
    const ringGeo = new THREE.RingGeometry(0.92, 1, 56, 1);
    for (let i = 0; i < MAX_GROUND_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 21;
      scene.add(mesh);
      this._gRings.push({ mesh, mat, life: 0, maxLife: 0.5, maxR: 8 });
    }
    this._gRingCursor = 0;
    // Defeat sequences: a tiny timed queue driven by update(dt).
    this._defeats = [];
    for (let i = 0; i < MAX_DEFEATS; i++) this._defeats.push({ x: 0, y: 0, z: 0, t: 0, stage: 0, active: false });
  }

  // Charge glow + electric tendrils. The slot is sticky by position, so a
  // caller refreshing the same boss every frame keeps the same pooled entry;
  // callers that stop calling let it drain (never a permanent light).
  bossCharge(pos, t01) {
    posXYZ(pos, this._tmpV);
    const px = this._tmpV.x, py = this._tmpV.y, pz = this._tmpV.z;
    const target = clamp01(Number.isFinite(t01) ? t01 : 0);
    let slot = null, free = null, oldest = null;
    for (let i = 0; i < this._charges.length; i++) {
      const c = this._charges[i];
      if (c.t01 > 0.001) {
        const dx = c.x - px, dy = c.y - py, dz = c.z - pz;
        if (dx * dx + dy * dy + dz * dz < 9) { slot = c; break; }   // same source (3u)
        if (!oldest || c.t01 < oldest.t01) oldest = c;
      } else if (!free) free = c;
    }
    if (!slot) slot = free || oldest || this._charges[0];
    slot.x = px; slot.y = py; slot.z = pz;
    slot.t01 = target;
    slot.fresh = true;
    return this;
  }

  _renderCharge(c) {
    const t = c.t01;
    const vis = t > 0.01;
    c.mesh.visible = vis; c.lines.visible = vis;
    if (!vis) {
      c.mat.opacity = 0; c.lmat.opacity = 0;
      c.lines.geometry.setDrawRange(0, 0);
      return;
    }
    const time = this._t;
    const flick = this.reducedMotion ? 1 : (0.9 + 0.1 * Math.sin(time * 29 + c.seed));
    c.mesh.position.set(c.x, c.y, c.z);
    if (this.camera) c.mesh.quaternion.copy(this.camera.quaternion);
    const s = (1.4 + t * 4.2) * flick;
    c.mesh.scale.set(s, s, 1);
    c.mat.opacity = (0.22 + 0.7 * t) * flick;
    c.mat.color.setRGB(0.45 + 0.55 * t, 0.72 + 0.28 * t, 1);
    // Tendrils: jagged strands growing out of the core. Low tier / reduced
    // motion cut the strand count; reduced motion also slows the wobble.
    const strands = Math.min(CHARGE_STRANDS,
      this.reducedMotion ? 5 : (this._quality === "low" ? 6 : CHARGE_STRANDS));
    const motion = this.reducedMotion ? 0.25 : 1;
    const pos = c.linePos, col = c.lineCol;
    const reach = 0.6 + t * 2.2;
    let v = 0;
    for (let si = 0; si < strands; si++) {
      const a0 = (si / strands) * TAU + c.seed;
      let lx = c.x, ly = c.y, lz = c.z;
      for (let j = 0; j < CHARGE_SEGS; j++) {
        const f1 = (j + 1) / CHARGE_SEGS;
        const wob = Math.sin(time * (3 + si * 0.7) * motion + si * 2.1 + j * 1.4) * motion;
        const a = a0 + wob * 0.7;
        const r1 = reach * f1;
        const nx = Math.cos(a) * r1;
        const ny = Math.sin(a * 1.7 + j + c.seed) * r1 * 0.5 + Math.sin(time * 2 + si) * 0.1 * motion;
        const nz = Math.sin(a) * r1;
        const x1 = c.x + nx, y1 = c.y + ny, z1 = c.z + nz;
        pos[v] = lx; pos[v + 1] = ly; pos[v + 2] = lz;
        pos[v + 3] = x1; pos[v + 4] = y1; pos[v + 5] = z1;
        const b0 = (0.9 - f1 * 0.35) * (0.45 + 0.55 * t) * 1.25;
        const b1 = (0.9 - (f1 + 0.2) * 0.35) * (0.45 + 0.55 * t) * 1.25;
        col[v] = b0 * 0.55; col[v + 1] = b0 * 0.85; col[v + 2] = b0;
        col[v + 3] = b1 * 0.75; col[v + 4] = b1; col[v + 5] = b1;
        v += 6;
        lx = x1; ly = y1; lz = z1;
      }
    }
    c.lines.geometry.setDrawRange(0, strands * CHARGE_SEGS * 2);
    c.lines.geometry.attributes.position.needsUpdate = true;
    c.lines.geometry.attributes.color.needsUpdate = true;
    c.lmat.opacity = 0.55 + 0.4 * t;
    // A few stray sparks escape once the charge is hot (bounded: 2 per call).
    if (!this.reducedMotion && t > 0.45 && Math.random() < t * 0.35) {
      for (let k = 0; k < 2; k++) {
        const z = Math.random() * 2 - 1, th = Math.random() * TAU, r = Math.sqrt(Math.max(0, 1 - z * z));
        const sp = (2 + t * 5) * (0.4 + Math.random());
        this._emitSpark(c.x, c.y, c.z,
          r * Math.cos(th) * sp, z * sp, r * Math.sin(th) * sp,
          0.65, 0.85, 1, 0.15 + Math.random() * 0.25, 2);
      }
      this._sparks.geometry.attributes.position.needsUpdate = true;
      this._sparks.geometry.attributes.color.needsUpdate = true;
    }
  }

  _updateBossCharges(dt) {
    for (const c of this._charges) {
      if (!c.fresh && c.t01 > 0) c.t01 = Math.max(0, c.t01 - dt * 2.2);
      c.fresh = false;
      this._renderCharge(c);
    }
  }

  _spawnGroundRing(x, y, z, maxR, life, colorHex) {
    const w = this._gRings[this._gRingCursor];
    this._gRingCursor = (this._gRingCursor + 1) % MAX_GROUND_RINGS;
    w.mesh.position.set(x, y, z);
    w.mesh.scale.setScalar(0.5);
    w.mat.color.setHex(colorHex | 0);
    w.mat.opacity = 0.9;
    w.maxR = Math.max(1, maxR); w.maxLife = life; w.life = life;
    w.mesh.visible = true;
  }

  _updateGroundRings(dt) {
    for (const w of this._gRings) {
      if (w.life <= 0) continue;
      w.life -= dt;
      if (w.life <= 0) { w.mesh.visible = false; w.mat.opacity = 0; continue; }
      const t = 1 - w.life / w.maxLife;
      const eased = 1 - Math.pow(1 - t, 3);
      w.mesh.scale.setScalar(0.5 + eased * w.maxR);
      const f = 1 - t;
      w.mat.opacity = f * f * 0.85;
    }
  }

  // Boss slam: two ground rings (fast inner front, slower wide front), a dust
  // cone, debris and a camera kick. radius is clamped so a bad value can never
  // blow a ring up to infinity.
  bossSlam(pos, radius) {
    posXYZ(pos, this._tmpV);
    const px = this._tmpV.x, py = this._tmpV.y, pz = this._tmpV.z;
    const R = Math.max(2, Math.min(80, Number.isFinite(radius) ? radius : 12));
    const gy = Math.max(0.06, py);
    this._spawnGroundRing(px, gy, pz, R, 0.6, 0xffe6a8);
    this._spawnGroundRing(px, gy, pz, R * 0.55, 0.38, 0xffb347);
    let n = this._n(64);
    if (this.reducedMotion) n = Math.max(4, n >> 1);
    const dust = Math.min(1, R / 20) * 0.6 + 0.4;
    for (let k = 0; k < n; k++) {
      const a = Math.random() * TAU;
      const sp = (5 + Math.random() * 13) * dust;
      const ca = Math.cos(a), sa = Math.sin(a);
      const tone = 0.45 + Math.random() * 0.3;
      this._emitParticle(
        px + ca * 0.6, gy + 0.05, pz + sa * 0.6,
        ca * sp, 2.5 + Math.random() * 7, sa * sp,
        tone * 1.15, tone, tone * 0.8,
        0.45 + Math.random() * 0.5, 9,
      );
    }
    let sn = this._n(26);
    if (this.reducedMotion) sn = Math.max(4, sn >> 1);
    for (let k = 0; k < sn; k++) {
      const a = (k / sn) * TAU + Math.random() * 0.3;
      const sp = 7 + Math.random() * 10;
      this._emitSpark(px, gy + 0.15, pz,
        Math.cos(a) * sp, 1.5 + Math.random() * 4, Math.sin(a) * sp,
        1, 0.85, 0.55, 0.25 + Math.random() * 0.35, 12);
    }
    this.debrisBurst(this._tmpV2.set(px, gy, pz), 0xffb020, this.reducedMotion ? 5 : 12, 8);
    this.kick(this.reducedMotion ? 0.3 : 0.8);
    this._points.geometry.attributes.position.needsUpdate = true;
    this._points.geometry.attributes.color.needsUpdate = true;
    this._sparks.geometry.attributes.position.needsUpdate = true;
    this._sparks.geometry.attributes.color.needsUpdate = true;
    return this;
  }

  // Boss phase change: radial burst, chromatic ring triplet and an optional
  // post-grade flash. The caller owns the post pipeline, so the flash is a
  // callback: onGrade(k) with k in 0..1 (or pass { onGrade }). Without it this
  // effect is purely in-world.
  bossPhaseShift(pos, phase, onGrade) {
    const ph = Math.max(1, Math.min(3, (phase | 0) || 1));
    const hex = BOSS_PHASE_COLORS[ph - 1];
    posXYZ(pos, this._tmpV);
    const px = this._tmpV.x, py = this._tmpV.y, pz = this._tmpV.z;
    let n = this._n(30 + ph * 8);
    if (this.reducedMotion) n = Math.max(6, n >> 1);
    this.burst(this._tmpV, hex, n, 10 + ph * 3);
    this.debrisBurst(this._tmpV, hex, this.reducedMotion ? 4 : 8 + ph * 2, 7 + ph * 2);
    // Chromatic triplet: three slightly offset additive rings in R/G/B so the
    // phase pop reads even when the post grade is not available.
    this._tmpV2.copy(this._tmpV);
    this.shockwave(this._tmpV2, hex, 4.5 + ph);
    if (!this.reducedMotion) {
      this._tmpV2.x += 0.16;
      this.shockwave(this._tmpV2, 0xff2f6a, 4.5 + ph);
      this._tmpV2.x -= 0.32;
      this.shockwave(this._tmpV2, 0x2f7bff, 4.5 + ph);
    }
    let sn = this._n(16 + ph * 6);
    if (this.reducedMotion) sn = Math.max(4, sn >> 1);
    for (let k = 0; k < sn; k++) {
      const a = (k / sn) * TAU + Math.random() * 0.25;
      const sp = 6 + Math.random() * 9;
      this._emitSpark(px, py, pz,
        Math.cos(a) * sp, (Math.random() - 0.3) * 6, Math.sin(a) * sp,
        0.75 + Math.random() * 0.25, 0.7, 1, 0.2 + Math.random() * 0.4, 6);
    }
    this._sparks.geometry.attributes.position.needsUpdate = true;
    this._sparks.geometry.attributes.color.needsUpdate = true;
    this.kick(this.reducedMotion ? 0.2 : 0.45 + ph * 0.15);
    const k = (this.reducedMotion ? 0.35 : 0.6) + ph * 0.12;
    if (typeof onGrade === "function") { try { onGrade(k); } catch { /* caller's */ } }
    else if (onGrade && typeof onGrade.onGrade === "function") { try { onGrade.onGrade(k); } catch { /* caller's */ } }
    return this;
  }

  // Boss defeat: a pooled sequence of 3 bursts over 1.2s plus falling embers,
  // driven by update(dt) (no timers, no closures, no allocations).
  bossDefeat(pos) {
    posXYZ(pos, this._tmpV);
    let slot = null, oldest = null;
    for (const d of this._defeats) {
      if (!d.active) { slot = d; break; }
      if (!oldest || d.t > oldest.t) oldest = d;
    }
    slot = slot || oldest || this._defeats[0];
    slot.x = this._tmpV.x; slot.y = this._tmpV.y; slot.z = this._tmpV.z;
    slot.t = 0; slot.stage = 0; slot.active = true;
    return this;
  }

  _defeatStage(d, s) {
    const hex = DEFEAT_COLORS[s];
    const ox = (s - 1) * 0.7;
    this._tmpV.set(d.x + ox, d.y + s * 0.3, d.z);
    let n = this._n(34 + s * 16);
    if (this.reducedMotion) n = Math.max(6, n >> 1);
    this.burst(this._tmpV, hex, n, 9 + s * 4);
    this.debrisBurst(this._tmpV, hex, this.reducedMotion ? 4 : 6 + s * 3, 7 + s * 2);
    this.shockwave(this._tmpV, hex, 4 + s * 1.5);
    let sn = this._n(20 + s * 8);
    if (this.reducedMotion) sn = Math.max(4, sn >> 1);
    for (let k = 0; k < sn; k++) {
      const a = Math.random() * TAU;
      const sp = 5 + Math.random() * 10;
      this._emitSpark(this._tmpV.x, this._tmpV.y, this._tmpV.z,
        Math.cos(a) * sp, 2 + Math.random() * 7, Math.sin(a) * sp,
        1, 0.7 + Math.random() * 0.25, 0.4, 0.3 + Math.random() * 0.5, 8);
    }
    // Falling embers: slow, long-lived, warm -- they arc up and settle down.
    let en = this._n(16 + s * 4);
    if (this.reducedMotion) en = Math.max(4, en >> 1);
    for (let e = 0; e < en; e++) {
      const a = Math.random() * TAU, sp = 1 + Math.random() * 3.2;
      const warm = Math.random();
      this._emitParticle(
        d.x + (Math.random() - 0.5) * 1.4, d.y + Math.random() * 0.9, d.z + (Math.random() - 0.5) * 1.4,
        Math.cos(a) * sp, 1.5 + Math.random() * 3.5, Math.sin(a) * sp,
        1, 0.5 + warm * 0.4, 0.12 + warm * 0.18,
        1.1 + Math.random() * 1.3, 3.2,
      );
    }
    this._points.geometry.attributes.position.needsUpdate = true;
    this._points.geometry.attributes.color.needsUpdate = true;
    this._sparks.geometry.attributes.position.needsUpdate = true;
    this._sparks.geometry.attributes.color.needsUpdate = true;
    this.kick(this.reducedMotion ? 0.2 : 0.3 + s * 0.3);
  }

  _updateDefeats(dt) {
    for (const d of this._defeats) {
      if (!d.active) continue;
      d.t += dt;
      while (d.stage < DEFEAT_STAGES && d.t >= DEFEAT_STAGE_T[d.stage]) {
        this._defeatStage(d, d.stage);
        d.stage++;
      }
      if (d.t >= DEFEAT_LIFE) d.active = false;
    }
  }

  // ---------- speed / fov / shake (stub-compatible) ----------
  setSpeed01(v) {
    this._speedTarget = clamp01(Number.isFinite(v) ? v : 0);
    this._speedExplicit = true;
  }
  setWind(v) { this.setSpeed01(v); }   // alias so either wiring works

  dashKick() {
    this._fovKick = 8;    // additive: design target +8deg FOV on dash
    // SB-025: streak afterimages trail the hero. No hero mesh is handed to FX,
    // so place them camera-relative (SB-027 may call dashAfterimages(pos, dir)
    // with exact hero data instead). SB-031 adds the chromatic smear on top.
    if (this.camera) {
      this.camera.getWorldDirection(this._tmpV2);
      this._tmpV.copy(this.camera.position).addScaledVector(this._tmpV2, 6);
      this.dashAfterimages(this._tmpV, this._tmpV2);
      this.dashChromatic(this._tmpV, this._tmpV2);
    } else {
      this.dashAfterimages(this._tmpV.set(0, 1.5, 0), null);
    }
  }

  kick(amount) {
    const a = Number.isFinite(amount) ? amount : 0;
    this.shakeAmt = Math.min(1, Math.max(0, this.shakeAmt + a));
  }

  // Stub returned 62 + s*16; kept, plus any decaying dash kick on top.
  speedFov(s) {
    const v = (s === undefined) ? this.speed01 : s;
    if (s !== undefined && Number.isFinite(s)) { this._speedTarget = clamp01(s); this._speedExplicit = true; }
    return 62 + clamp01(Number.isFinite(v) ? v : 0) * 16 + this._fovKick;
  }

  // SB-031: directional cone of hot sparks for impacts (smash, wall hit,
  // landing). dir is the impact normal / travel direction; without it the cone
  // points up. Per-spark colour ramps white-hot -> tinted -> ember, and the
  // existing particle pool does the fading (zero allocations here).
  impactSparks(pos, dir, colorHex = 0xffd27a, n = 18, speed = 14) {
    posXYZ(pos, this._tmpV);
    this._dirVec(dir, this._tmpV2);
    // orthonormal basis around the cone axis
    const up = Math.abs(this._tmpV2.y) < 0.92 ? this._unitY : this._unitX;
    this._cx.crossVectors(this._tmpV2, up).normalize();
    this._cy.crossVectors(this._tmpV2, this._cx).normalize();
    const px = this._tmpV.x, py = this._tmpV.y, pz = this._tmpV.z;
    hexRGB(colorHex, this._col);
    const cr = this._col[0], cg = this._col[1], cb = this._col[2];
    let count = this._n(n, 2);
    if (this.reducedMotion) count = Math.max(2, count >> 1);
    const cosMax = 0.80;   // ~37 deg half-angle cone
    for (let k = 0; k < count; k++) {
      const cosT = 1 - Math.random() * (1 - cosMax);
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = Math.random() * TAU;
      const cph = Math.cos(phi), sph = Math.sin(phi);
      const dx = this._cx.x * cph * sinT + this._cy.x * sph * sinT + this._tmpV2.x * cosT;
      const dy = this._cx.y * cph * sinT + this._cy.y * sph * sinT + this._tmpV2.y * cosT;
      const dz = this._cx.z * cph * sinT + this._cy.z * sph * sinT + this._tmpV2.z * cosT;
      const sp = speed * (0.35 + Math.random() * 0.9);
      const hot = Math.random();
      const r = Math.min(1, cr * (0.75 + hot) + 0.25 * hot);
      const g = Math.min(1, cg * (0.65 + hot * 0.8) + 0.18 * hot);
      const b = Math.min(1, cb * (0.5 + hot * 0.5) + 0.10 * hot);
      this._emitSpark(px, py, pz, dx * sp, dy * sp, dz * sp, r, g, b,
        0.18 + Math.random() * 0.5, 4 + Math.random() * 8);
    }
    this._sparks.geometry.attributes.position.needsUpdate = true;
    this._sparks.geometry.attributes.color.needsUpdate = true;
  }

  // One-call smash feel for SB-001: debris + sparks + ring + shake.
  // Optional dir adds the directional spark cone (old 2-arg calls unchanged).
  smashFX(pos, colorHex = 0xffb020, dir) {
    this.debrisBurst(pos, colorHex, 12, 8);
    this.burst(pos, colorHex, 36, 11);
    this.shockwave(pos, colorHex);
    if (dir) this.impactSparks(pos, dir, 0xffe3a0, 20, 13);
    this.kick(0.35);
  }

  update(dt) {
    dt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.05);
    this._t += dt;
    // speed: explicit setter wins; otherwise infer from camera motion (fallback)
    if (this.camera) {
      if (!this._camInit) {
        this._lastCamPos.copy(this.camera.position);
        this._camSmooth.copy(this.camera.position);
        this._camInit = true;
      }
      // smooth first so camera-shake jitter from main doesn't read as speed
      this._camSmooth.lerp(this.camera.position, 1 - Math.exp(-3 * dt));
      if (!this._speedExplicit && dt > 0) {
        const dx = this._camSmooth.x - this._lastCamPos.x;
        const dy = this._camSmooth.y - this._lastCamPos.y;
        const dz = this._camSmooth.z - this._lastCamPos.z;
        this._speedTarget = clamp01(Math.sqrt(dx * dx + dy * dy + dz * dz) / dt / 45);
      }
      this._lastCamPos.copy(this._camSmooth);
    }
    this.speed01 += (this._speedTarget - this.speed01) * Math.min(1, dt * 6);
    if (Math.abs(this._speedTarget - this.speed01) < 0.001) this.speed01 = this._speedTarget;
    this._updateInputAuto(dt);

    this.shakeAmt *= Math.exp(-5 * dt);
    if (this.shakeAmt < 0.001) this.shakeAmt = 0;
    this._fovKick *= Math.exp(-7 * dt);
    if (this._fovKick < 0.01) this._fovKick = 0;

    this._updateParticles(dt);
    this._updateSparks(dt);
    this._updateDebris(dt);
    this._updateShockwaves(dt);
    this._updateSpeedLines(dt);
    this._updateRingShards(dt);
    this._updateAfterimages(dt);
    this._updateInputStreaks(dt);
    this._updateMotes(dt);
    this._updateBossCharges(dt);
    this._updateGroundRings(dt);
    this._updateDefeats(dt);
    this._updateFlash(dt);
  }
}

// ============================== Sound ==============================
// Full WebAudio synth, no assets. Lazy-init on first use (resume() or any SFX).
// Muted via master gain (0). Wind loop: looping noise -> bandpass -> gain.
const PENTA = [0, 2, 4, 7, 9];
const clampNum = (v, lo, hi, dflt) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);

export class Sound {
  constructor() {
    this.ctx = null; this.muted = false;
    this._wind01 = 0;
    this._lastPlay = Object.create(null);
    // SB-018 score state: plain scalars only (no per-tick allocations).
    this._musicTimer = 0;              // single lookahead scheduler id
    this._nextNoteT = 0;               // next 16th to schedule (ctx seconds)
    this._musicStep = 0;               // 0..63, wraps every 4 bars
    this._speedSm = 0;                 // smoothed speed proxy for layer targets
    this._combo = 1;                   // from pickup(step)
    this._comboAt = 0;
    this._lvlPad = 0; this._lvlBass = 0; this._lvlArp = 0; this._lvlPerc = 0;
    this._musicTickFn = () => this._musicTick();
    this._bossLevel = 0;              // SB-035: 0..1, from setBossIntensity
    // SB-041: mix trims, speed band and the 4-voice one-shot budget.
    this._mix = { music: MIX_DEFAULT.music, sfx: MIX_DEFAULT.sfx, ui: MIX_DEFAULT.ui };
    this._mixMusic = null;
    this._band = 0;
    // SB-046: flow tier signal from the fun loop (0..3). Until a caller sends
    // one, the speed band above drives the layers (old behaviour).
    this._flowTier = 0;
    this._flowSignal = false;
    // SB-046: prefers-reduced-motion is read once when the context is built;
    // it only ever drops the sharpest stinger layers, never the cue itself.
    this.reducedMotion = false;
    this._voiceEnd = new Float64Array(SFX_MAX_VOICES * 2);
    this._voicePrio = new Uint8Array(SFX_MAX_VOICES * 2);
    this._voiceCursor = 0;
    this._droppedVoices = 0;
    this._activeVoices = 0;
  }

  _ensure() {
    if (this.ctx) return this.ctx;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    try {
      const ctx = new AC();
      this.ctx = ctx;
      // SB-046: read the motion preference once (no per-frame matchMedia) so
      // stingers can shed their sharpest layers for reduced-motion players.
      try {
        if (typeof globalThis.matchMedia === "function") {
          this.reducedMotion = !!globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
        }
      } catch { /* ignore */ }
      this._master = ctx.createGain();
      this._master.gain.value = this.muted ? 0 : 0.9;
      // SB-018: limiter chain = compressor (fast attack, high ratio) into a
      // tanh soft clip, so stacked score layers + SFX can never hard-clip.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 10;
      comp.attack.value = 0.003; comp.release.value = 0.18;
      const clip = ctx.createWaveShaper();
      clip.curve = makeSoftClipCurve();
      clip.oversample = "none";
      this._master.connect(comp); comp.connect(clip); clip.connect(ctx.destination);
      // Music buses hang off the same master, so mute silences the score too.
      // SB-041: a mix trim sits on each bus (setMix writes only these nodes,
      // so live ducking on _musicBus never fights the user's mix).
      this._musicBus = ctx.createGain(); this._musicBus.gain.value = 1;
      this._mixMusic = ctx.createGain(); this._mixMusic.gain.value = this._mix.music;
      this._musicBus.connect(this._mixMusic); this._mixMusic.connect(this._master);
      this._sfxBus = ctx.createGain(); this._sfxBus.gain.value = this._mix.sfx; this._sfxBus.connect(this._master);
      this._uiBus = ctx.createGain(); this._uiBus.gain.value = this._mix.ui; this._uiBus.connect(this._master);
      this._padBus = ctx.createGain(); this._padBus.gain.value = 0; this._padBus.connect(this._musicBus);
      this._bassBus = ctx.createGain(); this._bassBus.gain.value = 0; this._bassBus.connect(this._musicBus);
      this._arpBus = ctx.createGain(); this._arpBus.gain.value = 0; this._arpBus.connect(this._musicBus);
      this._percBus = ctx.createGain(); this._percBus.gain.value = 0; this._percBus.connect(this._musicBus);
      // SB-035: boss drone. Always running at gain 0; setBossIntensity(0..1)
      // fades it in under the score while the pad ducks out of its way.
      this._bossDroneGain = ctx.createGain(); this._bossDroneGain.gain.value = 0;
      this._bossDroneFilter = ctx.createBiquadFilter();
      this._bossDroneFilter.type = "lowpass"; this._bossDroneFilter.frequency.value = 90; this._bossDroneFilter.Q.value = 3;
      this._bossDroneGain.connect(this._bossDroneFilter); this._bossDroneFilter.connect(this._master);
      this._bossDroneOscs = [];
      const droneSpecs = [["sawtooth", 41.2, 0.5], ["sine", 61.74, 0.6], ["triangle", 82.4, 0.25]];
      for (const [type, freq, amp] of droneSpecs) {
        const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
        const og = ctx.createGain(); og.gain.value = amp;
        o.connect(og); og.connect(this._bossDroneGain);
        o.start();
        this._bossDroneOscs.push(o);
      }
      this._applyBoss(true);
      // shared 2s white-noise buffer (dash/smash/wind/hats)
      const len = Math.floor(ctx.sampleRate * 2);
      this._noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this._noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this._startWind();
      this._startMusic();
      return ctx;
    } catch { this.ctx = null; return null; }
  }

  _startWind() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuf; src.loop = true;
    this._windFilter = ctx.createBiquadFilter();
    this._windFilter.type = "bandpass"; this._windFilter.frequency.value = 420; this._windFilter.Q.value = 0.55;
    this._windGain = ctx.createGain(); this._windGain.gain.value = 0;
    src.connect(this._windFilter); this._windFilter.connect(this._windGain); this._windGain.connect(this._sfxBus || this._master);
    src.start();
    this._windSrc = src;
    this._applyWind(true);
  }

  _applyWind(now = false) {
    if (!this.ctx || !this._windGain) return;
    const v = clamp01(this._wind01);
    // SB-009: main calls setWind every frame; scheduling 3 setTargetAtTime
    // automation events 60x/s is wasteful zipper-noise churn. Skip near-identical
    // values (audibly unchanged) — real speed changes still land next call.
    if (!now && this._windApplied !== undefined && Math.abs(v - this._windApplied) < 0.02) return;
    this._windApplied = v;
    const t = this.ctx.currentTime;
    const g = Math.pow(v, 1.5) * 0.32;
    const f = 300 + v * 800;
    if (now) { this._windGain.gain.value = g; this._windFilter.frequency.value = f; }
    else {
      this._windGain.gain.setTargetAtTime(g, t, 0.12);
      this._windFilter.frequency.setTargetAtTime(f, t, 0.15);
    }
    if (this._windSrc) this._windSrc.playbackRate.setTargetAtTime(0.85 + v * 0.45, t, 0.2);
  }

  // ---------- SB-018 adaptive score ----------
  // One lookahead scheduler owns the music: a single interval schedules the
  // next ~200ms of 16th-note grid, then stops. Mute/stop/dispose clear it.
  _startMusic() {
    if (this._musicTimer || this.muted || !this.ctx) return;
    if (this.ctx.state !== "running") return; // wait for a gesture-driven resume
    if (this._nextNoteT < this.ctx.currentTime) this._nextNoteT = this.ctx.currentTime + 0.05;
    this._musicTimer = setInterval(this._musicTickFn, MUSIC_TICK_MS);
  }

  _stopMusic() {
    if (!this._musicTimer) return;
    clearInterval(this._musicTimer);
    this._musicTimer = 0;
  }

  stopMusic() { this._stopMusic(); }   // additive: optional hard stop

  _musicTick() {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    if (ctx.state !== "running") { this._nextNoteT = ctx.currentTime; return; }
    const now = ctx.currentTime;
    // Tab was throttled/paused: skip whole grid steps to catch up instead of
    // bunching a burst of late notes (keeps the 4-bar phase intact).
    if (this._nextNoteT < now) {
      const skip = Math.ceil((now - this._nextNoteT) / MUSIC_STEP);
      this._nextNoteT += skip * MUSIC_STEP;
      this._musicStep = (this._musicStep + skip) % MUSIC_STEPS;
    }
    while (this._nextNoteT < now + MUSIC_LOOKAHEAD) {
      this._scheduleStep(this._musicStep, this._nextNoteT);
      this._nextNoteT += MUSIC_STEP;
      this._musicStep = (this._musicStep + 1) % MUSIC_STEPS;
    }
    this._updateLayers(now);
  }

  // 0..3 speed band with hysteresis: cruise / fast / surge / redline. Shared
  // by the layer levels and the step scheduler so hats, bass, kick and arp all
  // enter on the same band the HUD could show.
  get speedBand() { return this._band; }

  _updateBand() {
    const s = this._speedSm;
    const e = SPEED_BAND_EDGES, hy = SPEED_BAND_HYSTERESIS;
    let b = this._band;
    while (b < 3 && s > e[b] + hy) b++;
    while (b > 0 && s < e[b - 1] - hy) b--;
    this._band = b;
  }

  // SB-046: the fun loop's flow tier (0 calm .. 3 overdrive) supersedes the
  // speed band once a caller sends it. Safe before the audio context exists:
  // the value is stored and the next scheduler tick follows it.
  setFlowTier(tier) {
    this._flowSignal = true;
    const t = Number.isFinite(tier) ? Math.max(0, Math.min(FLOW_TIER_MAX, Math.round(tier))) : 0;
    this._flowTier = t;
    return this;
  }

  // The tier the layers actually follow: flow when signalled, speed otherwise.
  get flowTier() { return this._musicTier(); }
  _musicTier() { return this._flowSignal ? this._flowTier : this._band; }

  // QA/introspection snapshot (plain object; never called from the tick).
  getMusicState() {
    let active = 0;
    if (this.ctx) for (let i = 0; i < this._voiceEnd.length; i++) if (this._voiceEnd[i] > this.ctx.currentTime) active++;
    return {
      speed: this._speedSm, band: this._band, tier: this._musicTier(),
      flowTier: this._flowTier, flowSignal: this._flowSignal,
      combo: this._combo, boss: this._bossLevel,
      pad: this._lvlPad, bass: this._lvlBass, arp: this._lvlArp, perc: this._lvlPerc,
      activeVoices: active, droppedVoices: this._droppedVoices,
      mix: { music: this._mix.music, sfx: this._mix.sfx, ui: this._mix.ui },
    };
  }

  _updateLayers(now) {
    // Combo decays back to the calm bed 3.5s after the last pickup (same
    // window gameplay uses), so the chase layer follows the actual chain.
    if (this._combo > 1 && now - this._comboAt > 3.5) this._combo = 1;
    this._speedSm += (this._wind01 - this._speedSm) * 0.2;
    this._updateBand();
    // SB-046: layers follow the flow tier when the fun loop signals one
    // (0 calm .. 3 overdrive); the speed band is the fallback otherwise.
    const b = this._musicTier();
    const c = Math.min(1, (this._combo - 1) / 6);
    // Tier thresholds: pad always; bass + hats from tier 1; kick and a fuller
    // arp from tier 2; tier 3 opens the pad and arp wide. A boss ducks the pad
    // and arp at every tier while its drone takes over (SB-035 x SB-046).
    const boss = this._bossLevel;
    const padT = (0.5 + 0.05 * b) * (1 - 0.72 * boss);
    const bassT = b >= 1 ? 0.55 + 0.1 * (b - 1) : 0;
    const percT = b >= 2 ? 0.4 + 0.15 * (b - 2) : 0;
    const arpT = c * (0.3 + 0.22 * b) * (1 - 0.35 * boss);
    // Only retarget when audibly changed: no AudioParam spam from the tick.
    if (Math.abs(padT - this._lvlPad) > 0.02) { this._lvlPad = padT; this._padBus.gain.setTargetAtTime(padT, now, 0.2); }
    if (Math.abs(bassT - this._lvlBass) > 0.02) { this._lvlBass = bassT; this._bassBus.gain.setTargetAtTime(bassT, now, 0.15); }
    if (Math.abs(arpT - this._lvlArp) > 0.02) { this._lvlArp = arpT; this._arpBus.gain.setTargetAtTime(arpT, now, 0.15); }
    if (Math.abs(percT - this._lvlPerc) > 0.02) { this._lvlPerc = percT; this._percBus.gain.setTargetAtTime(percT, now, 0.15); }
  }

  _scheduleStep(step, t) {
    const bar = step >> 4;
    const inBar = step & 15;
    if (inBar === 0) this._pad(bar, t);
    if (this._lvlBass > 0.02) {
      const m = MUSIC_BASS_AT[inBar];
      if (m) this._bass(MUSIC_ROOT[bar] * m, t, inBar === 0 ? 0.22 : 0.13);
    }
    if (this._lvlArp > 0.02 && (inBar & 1) === 0) {
      const a = inBar >> 1;
      this._arp(MUSIC_CHORD[bar][a % 3] * (a >= 4 ? 2 : 1), t);
    }
    if (this._lvlPerc > 0.02) {
      const b = this._musicTier();
      if (b >= 2 && (inBar === 0 || inBar === 8)) this._kick(t);
      if (b >= 1 && (inBar & 3) === 2) this._hat(t);
      if (b >= 3 && (inBar & 7) === 6) this._hat(t);   // tier 3: double-time hats
    }
  }

  // Shared one-oscillator envelope voice (attack + exponential tail = click-free).
  _voice(type, freq, t0, dur, peak, bus, attack, freqEnd) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur * 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(bus);
    osc.start(t0); osc.stop(t0 + dur + 0.03);
  }

  _pad(bar, t0) {
    const tones = MUSIC_CHORD[bar];
    const dur = MUSIC_STEP * 16;      // one bar
    for (let i = 0; i < 3; i++) {
      this._voice("triangle", tones[i], t0, dur, 0.035, this._padBus, 0.35);
      this._voice("sawtooth", tones[i] * 1.004, t0, dur, 0.011, this._padBus, 0.45);
    }
  }

  _bass(freq, t0, dur) {
    this._voice("triangle", freq, t0, dur, 0.075, this._bassBus, 0.008);
    this._voice("sine", freq * 0.5, t0, dur, 0.05, this._bassBus, 0.008);
  }

  _arp(freq, t0) {
    this._voice("square", freq, t0, 0.11, 0.02, this._arpBus, 0.004);
    this._voice("sine", freq * 2, t0, 0.08, 0.012, this._arpBus, 0.004);
  }

  _kick(t0) {
    this._voice("sine", 140, t0, 0.16, 0.16, this._percBus, 0.004, 42);
  }

  _hat(t0) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = "highpass"; flt.frequency.value = 6200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.03, t0 + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
    src.connect(flt); flt.connect(g); g.connect(this._percBus);
    src.start(t0, (t0 * 7.3) % 1.5); src.stop(t0 + 0.07);
  }

  _duckMusic() {
    if (!this._musicBus) return;
    const t = this.ctx.currentTime;
    try { this._musicBus.gain.cancelScheduledValues(t); } catch { /* ignore */ }
    this._musicBus.gain.setTargetAtTime(0.2, t, 0.04);
    this._musicBus.gain.setTargetAtTime(1, t + 1.15, 0.5);
  }

  resume() {
    const ctx = this._ensure();
    if (ctx) {
      this._startMusic();
      if (ctx.state === "suspended") {
        try {
          const p = ctx.resume();
          if (p && typeof p.then === "function") p.then(() => this._startMusic());
          return p;
        } catch { /* ignore */ }
      }
    }
    return undefined;
  }

  setMuted(b) {
    this.muted = !!b;
    if (this.ctx && this._master) {
      try { this._master.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.03); } catch { /* ignore */ }
    }
    // SB-018: nothing is scheduled while muted; unmute restarts the one scheduler.
    if (this.muted) this._stopMusic(); else this._startMusic();
  }

  // Additive: tear the audio graph down (tests / hot reload). A later call to
  // resume()/any SFX lazily builds a fresh context.
  dispose() {
    this._stopMusic();
    try { if (this._windSrc) this._windSrc.stop(); } catch { /* ignore */ }
    this._windSrc = null;
    try { if (this.ctx && this.ctx.close) this.ctx.close(); } catch { /* ignore */ }
    this.ctx = null;
    this._mixMusic = null;
    this._voiceEnd.fill(0); this._voicePrio.fill(0);
    this._activeVoices = 0;
  }

  setWind(v) { this._wind01 = clamp01(Number.isFinite(v) ? v : 0); this._applyWind(); }
  setSpeed01(v) { this.setWind(v); }   // alias so either wiring works

  _throttle(key, ms) {
    const now = Date.now();
    if (now - (this._lastPlay[key] || 0) < ms) return true;
    this._lastPlay[key] = now; return false;
  }

  _tone({ type = "sine", freq, freqEnd, delay = 0, dur = 0.2, peak = 0.25, attack = 0.005, bus }) {
    const ctx = this.ctx; if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator(); osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(bus || this._sfxBus || this._master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  _noise({ delay = 0, dur = 0.3, peak = 0.4, type = "bandpass", freq = 800, freqEnd, q = 1, rate = 1 }) {
    const ctx = this.ctx; if (!ctx || !this._noiseBuf) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuf; src.loop = true; src.playbackRate.value = rate;
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.Q.value = q;
    flt.frequency.setValueAtTime(freq, t0);
    if (freqEnd) flt.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.03, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt); flt.connect(g); g.connect(this._sfxBus || this._master);
    src.start(t0, Math.random() * 1.2); src.stop(t0 + dur + 0.05);
  }

  // ---------- SB-041: 4-voice one-shot budget ----------
  // Each layered SFX event claims ONE voice (its layers play together), with a
  // priority: a full budget sheds the lowest-priority event for something more
  // important (rescue over a near-miss tick), never the other way round.
  _claimVoice(prio, dur) {
    if (!this.ctx || this.muted) return false;
    const now = this.ctx.currentTime;
    const ends = this._voiceEnd, prios = this._voicePrio;
    let active = 0, lowest = -1, lowestPrio = 255;
    for (let i = 0; i < ends.length; i++) {
      if (ends[i] <= now) continue;
      active++;
      if (prios[i] < lowestPrio) { lowestPrio = prios[i]; lowest = i; }
    }
    if (active >= SFX_MAX_VOICES) {
      if (prio <= lowestPrio) { this._droppedVoices++; return false; }
      ends[lowest] = 0;   // steal the weakest
      active--;
    }
    const slot = this._voiceCursor; this._voiceCursor = (this._voiceCursor + 1) % ends.length;
    ends[slot] = now + Math.max(0.02, dur);
    prios[slot] = prio;
    this._activeVoices = active + 1;
    return true;
  }

  // Per-bus trims, live: setMix({music: 0.6, sfx: 0.9}) or any subset. Values
  // clamp to 0..1; ui defaults to the sfx trim when not given. Safe before the
  // context exists (stored, applied on _ensure).
  setMix(mix) {
    if (!mix || typeof mix !== "object") return this;
    if (Number.isFinite(mix.music)) this._mix.music = clampNum(mix.music, 0, 1, 1);
    if (Number.isFinite(mix.sfx)) this._mix.sfx = clampNum(mix.sfx, 0, 1, 1);
    if (Number.isFinite(mix.ui)) this._mix.ui = clampNum(mix.ui, 0, 1, 1);
    else if (Number.isFinite(mix.sfx)) this._mix.ui = this._mix.sfx;
    this._applyMix();
    return this;
  }

  getMix() { return { music: this._mix.music, sfx: this._mix.sfx, ui: this._mix.ui }; }

  _applyMix(now = false) {
    if (!this.ctx || !this._mixMusic) return;
    const t = this.ctx.currentTime;
    const set = (node, v) => {
      if (!node) return;
      if (now) node.gain.value = v;
      else { try { node.gain.setTargetAtTime(v, t, 0.05); } catch { node.gain.value = v; } }
    };
    set(this._mixMusic, this._mix.music);
    set(this._sfxBus, this._mix.sfx);
    set(this._uiBus, this._mix.ui);
  }

  // Pitch climbs a pentatonic ladder with combo step (1..~11+). SB-041: the
  // step also opens a tier of extra layers (fifth, sparkle, octave, gliss), so
  // the ladder is not just higher but richer; the whole event is one voice.
  pickup(step = 1) {
    if (!this._ensure()) return;
    const combo = clampNum(step, 1, 99, 1);
    // SB-018: the same combo drives the chase layer; decays in _updateLayers.
    this._combo = combo; this._comboAt = this.ctx.currentTime;
    if (!this._claimVoice(SFX_PRIO.pickup, 0.4)) return;
    const idx = Math.min(10, Math.max(0, Math.round(combo) - 1));
    const semi = PENTA[idx % 5] + 12 * Math.floor(idx / 5);
    const f = 523.25 * Math.pow(2, semi / 12);          // C5 + ladder
    const tier = combo >= 9 ? 4 : combo >= 7 ? 3 : combo >= 5 ? 2 : combo >= 3 ? 1 : 0;
    this._tone({ type: "sine", freq: f * 0.97, freqEnd: f, dur: 0.22, peak: 0.30 });
    this._tone({ type: "triangle", freq: f * 2, delay: 0.015, dur: 0.14, peak: 0.10 });
    this._tone({ type: "sine", freq: f * 3.01, delay: 0.03, dur: 0.09, peak: 0.05 });
    if (tier >= 1) this._tone({ type: "triangle", freq: f * 1.5, delay: 0.04, dur: 0.16, peak: 0.06 });
    if (tier >= 2) this._noise({ delay: 0.02, dur: 0.05, peak: 0.05, type: "highpass", freq: 3200 + tier * 400, rate: 1.6 });
    if (tier >= 3) this._tone({ type: "sine", freq: f * 4, delay: 0.06, dur: 0.12, peak: 0.04 });
    if (tier >= 4) this._tone({ type: "sine", freq: f * 2, freqEnd: f * 3, delay: 0.07, dur: 0.1, peak: 0.05 });
  }

  dash() {
    if (!this._ensure() || !this._claimVoice(SFX_PRIO.dash, 0.45)) return;
    // rising-then-falling bandpass sweep = whoosh body
    const ctx = this.ctx, t0 = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this._noiseBuf; src.loop = true; src.playbackRate.value = 0.9;
    const flt = ctx.createBiquadFilter(); flt.type = "bandpass"; flt.Q.value = 1.4;
    flt.frequency.setValueAtTime(280, t0);
    flt.frequency.exponentialRampToValueAtTime(2400, t0 + 0.16);
    flt.frequency.exponentialRampToValueAtTime(420, t0 + 0.38);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.5, t0 + 0.07);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.4);
    src.connect(flt); flt.connect(g); g.connect(this._sfxBus || this._master);
    src.start(t0, Math.random()); src.stop(t0 + 0.45);
    this._tone({ type: "sine", freq: 260, freqEnd: 85, dur: 0.3, peak: 0.10 });
  }

  smash() {
    if (!this._ensure() || !this._claimVoice(SFX_PRIO.smash, 0.5)) return;
    this._tone({ type: "sine", freq: 155, freqEnd: 42, dur: 0.28, peak: 0.85, attack: 0.003 });
    this._noise({ dur: 0.22, peak: 0.5, type: "lowpass", freq: 950, freqEnd: 220, rate: 0.8 });
    // crackle: a few short high ticks (one in reduced motion)
    const cracks = this.reducedMotion ? 1 : 3;
    for (let i = 0; i < cracks; i++)
      this._noise({ delay: i * 0.035 + Math.random() * 0.02, dur: 0.05, peak: 0.22 - i * 0.05, type: "highpass", freq: 1600, rate: 1.4 });
  }

  rescue() {
    if (!this._ensure() || !this._claimVoice(SFX_PRIO.rescue, 0.9)) return;
    const notes = [659.25, 783.99, 1046.5, 1318.51]; // E5 G5 C6 E6
    notes.forEach((f, i) => {
      this._tone({ type: "sine", freq: f, delay: i * 0.07, dur: 0.5, peak: 0.20 });
      this._tone({ type: "triangle", freq: f * 2, delay: i * 0.07, dur: 0.22, peak: 0.05 });
    });
    // SB-041: a soft bell tail so the rescue reads as the richest cue.
    this._tone({ type: "sine", freq: 2093, delay: 0.30, dur: 0.5, peak: 0.06 });
  }

  nearMiss() {
    if (!this._ensure() || this._throttle("nearMiss", 120)) return;
    if (!this._claimVoice(SFX_PRIO.nearMiss, 0.1)) return;
    this._tone({ type: "square", freq: 1760, freqEnd: 1320, dur: 0.06, peak: 0.08, attack: 0.002 });
    this._noise({ dur: 0.07, peak: 0.12, type: "highpass", freq: 2400, rate: 1.6 });
  }

  // ---------- SB-035 boss audio ----------
  _applyBoss(now = false) {
    if (!this.ctx || !this._bossDroneGain) return;
    const v = clamp01(this._bossLevel);
    const t = this.ctx.currentTime;
    if (now) {
      this._bossDroneGain.gain.value = 0.12 * v;
      this._bossDroneFilter.frequency.value = 90 + 170 * v;
    } else {
      this._bossDroneGain.gain.setTargetAtTime(0.12 * v, t, 0.3);
      this._bossDroneFilter.frequency.setTargetAtTime(90 + 170 * v, t, 0.4);
    }
  }

  // 0 = calm (no drone, pad at full level), 1 = boss fight (pad ducked, drone
  // up). Safe to call every frame: near-identical values are skipped.
  setBossIntensity(v) {
    const level = clamp01(Number.isFinite(v) ? v : 0);
    if (Math.abs(level - this._bossLevel) > 0.01) {
      this._bossLevel = level;
      this._applyBoss();
    } else {
      this._bossLevel = level;
    }
    return this;
  }

  // Low rolling rumble with a sharp crack on top (boss intro, phase change).
  thunderSting() {
    if (!this._ensure() || this._throttle("thunderSting", 350)) return;
    if (!this._claimVoice(SFX_PRIO.sting, 1.2)) return;
    this._noise({ dur: 1.15, peak: 0.55, type: "lowpass", freq: 300, freqEnd: 55, q: 0.7, rate: 0.5 });
    this._noise({ dur: 0.35, peak: 0.3, type: "lowpass", freq: 900, freqEnd: 120, q: 1.2, rate: 0.75, delay: 0.05 });
    this._tone({ type: "sine", freq: 68, freqEnd: 24, dur: 1.0, peak: 0.55, attack: 0.01 });
    if (this.reducedMotion) return; // SB-046: keep the rumble, drop the crack
    this._tone({ type: "square", freq: 2400, freqEnd: 180, dur: 0.06, peak: 0.16, attack: 0.001 });
    this._noise({ dur: 0.08, peak: 0.42, type: "highpass", freq: 2600, q: 0.8, rate: 1.6 });
  }

  // Short metallic tick; climbs with the hit chain (combo 1..16 = +1 semitone
  // per hit, capped) so a long chain rings higher without ever getting shrill.
  bossHitTick(combo = 1) {
    if (!this._ensure() || this._throttle("bossHitTick", 45)) return;
    if (!this._claimVoice(SFX_PRIO.boss, 0.1)) return;
    const c = clampNum(combo, 1, 16, 1);
    const f = 620 * Math.pow(2, (c - 1) / 12);
    this._tone({ type: "square", freq: f * 1.51, dur: 0.05, peak: 0.07, attack: 0.001 });
    this._tone({ type: "triangle", freq: f * 2.73, freqEnd: f * 2.0, dur: 0.07, peak: 0.05, attack: 0.001 });
    if (!this.reducedMotion) this._noise({ dur: 0.035, peak: 0.10, type: "highpass", freq: 3200 + c * 90, rate: 1.8 });
  }

  // ---------- SB-041: input micro-feedback (one-shot, voice-capped) ----------
  // These are the audio half of FX.thrustPuff / brakeFlare / turnStreak. They
  // are optional wiring for main; every one is throttled and sheds under load.
  sfxThrustPuff() {
    if (!this._ensure() || this._throttle("thrustPuff", 90)) return;
    if (!this._claimVoice(SFX_PRIO.nearMiss, 0.15)) return;
    this._noise({ dur: 0.14, peak: 0.10, type: "bandpass", freq: 480, freqEnd: 1250, q: 0.8, rate: 1.2 });
  }

  sfxBrakeFlare() {
    if (!this._ensure() || this._throttle("brakeFlare", 120)) return;
    if (!this._claimVoice(SFX_PRIO.nearMiss, 0.24)) return;
    this._noise({ dur: 0.22, peak: 0.14, type: "bandpass", freq: 2600, freqEnd: 420, q: 1.1, rate: 0.9 });
    this._tone({ type: "sine", freq: 190, freqEnd: 80, dur: 0.2, peak: 0.08 });
  }

  sfxTurnStreak(side = 1) {
    if (!this._ensure() || this._throttle("turnStreak", 70)) return;
    if (!this._claimVoice(SFX_PRIO.nearMiss, 0.12)) return;
    const sd = side < 0 ? -1 : 1;
    this._noise({ dur: 0.11, peak: 0.07, type: "bandpass", freq: sd > 0 ? 1500 : 1100, freqEnd: sd > 0 ? 900 : 1700, q: 1.4, rate: 1.4 });
  }

  // Milestone pop: a bright two-note stab over a sparkle (rides combo steps
  // 3/5/7/9, matching the visual burst).
  comboPop(step = 1) {
    if (!this._ensure() || this._throttle("comboPop", 90)) return;
    if (!this._claimVoice(SFX_PRIO.combo, 0.3)) return;
    const s = clampNum(step, 1, 24, 1);
    const f = 880 * Math.pow(2, Math.min(8, s) / 12);
    this._tone({ type: "triangle", freq: f, dur: 0.12, peak: 0.10 });
    this._tone({ type: "sine", freq: f * 1.5, delay: 0.05, dur: 0.16, peak: 0.08 });
    this._noise({ delay: 0.01, dur: 0.06, peak: 0.06, type: "highpass", freq: 4200, rate: 1.8 });
  }

  ui() {
    if (!this._ensure() || !this._claimVoice(SFX_PRIO.ui, 0.1)) return;
    const bus = this._uiBus || this._sfxBus;
    this._tone({ type: "triangle", freq: 950, freqEnd: 680, dur: 0.08, peak: 0.16, attack: 0.003, bus });
    this._noise({ dur: 0.03, peak: 0.06, type: "highpass", freq: 3000, rate: 2 });
  }

  gameOver() {
    if (!this._ensure()) return;
    // SB-018: settle the score back to the calm menu bed and duck it under
    // the sting, so the next menu visit starts quiet. (State settles even when
    // muted; the sting itself is voice-capped.)
    this._wind01 = 0; this._speedSm = 0; this._combo = 1; this._comboAt = 0;
    this._applyWind(true);
    this._duckMusic();
    if (!this._claimVoice(SFX_PRIO.rescue, 1.1)) return;
    const notes = [523.25, 440, 349.23, 261.63]; // C5 A4 F4 C4
    notes.forEach((f, i) => {
      const last = i === notes.length - 1;
      this._tone({ type: "triangle", freq: f, delay: i * 0.16, dur: last ? 0.7 : 0.3, peak: 0.22 });
      this._tone({ type: "sine", freq: f / 2, delay: i * 0.16, dur: last ? 0.7 : 0.3, peak: 0.08 });
    });
  }
}
