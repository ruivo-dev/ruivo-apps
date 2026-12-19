// SB-003 owns this file. Contract: docs/skybound-design.md
//
// Seeded neon canyon city: 9 InstancedMesh tower families (3 core + 3 sunset
// district + 3 storm quarter, <=9 draw calls), canvas-texture street ground,
// a 16-ring elliptical core course (ring 1 is straight ahead of spawn, <3s at
// cruise speed) flowing into a 9-ring sunset segment and a 9-ring storm
// segment, pooled billboard/crate smashables, bobbing rescue drones, an
// instanced rain-streak field and pooled lightning hazards. collideSphere()
// resolves against tower AABBs via a 2-D XZ broadphase grid, the ground plane
// and bounds. onRing/onSmash/onRescue are fired from update() with taken=true
// already set, so main's own ring distance-check never double-fires.
// SB-016 District 2 (sunset rooftops): the outer west band (x < DISTRICT_X)
// gets warm-palette tower families, lower roofs, sparser/wider lots and a
// warm ground overlay. The course inserts a district chain on the west side
// between core rings 13 and 14 (course indices 12 -> district -> 13): the
// southbound core flow turns south-west into an 8-ring low loop around the
// district (south->west->north->east into the sunset) and exits east back
// onto the core. Core rings are generated with the exact pre-SB-016 seeded
// sequence (spawn + first 2 rings identical); district points come from
// their own seeded stream, so reset(seed) stays fully deterministic.
// Towers are cleared off the whole ordered course polyline, so the
// core->district flow stays flyable at every seed.
// SB-019 storm quarter: the outer east band (x > STORM_X) gets violet/slate
// tower families (taller spires), a darker ground overlay and a subtle
// instanced rain-streak field (fixed volume, zero-alloc update). The course
// inserts a 9-ring storm chain between core rings 5 and 6 (east point,
// northbound): a high 8-ring east ellipse plus an exit transit back onto the
// core, from its own seeded stream. Both district seams are altitude-clamped
// on district points only; the sunset clamp pass still starts at its v0.6.0
// anchor, so core ring positions are bit-identical to v0.6.0 for every seed.
// District ground overlays end in feathered gradient strips at x = +-74
// instead of hard seam lines (SB-016 follow-up).
// world.hazards (SB-019): read-only array of ACTIVE lightning hazard records,
// each { pos: THREE.Vector3 (strike point above a storm rooftop), radius:
// number (effect radius in world units), ttl: number (seconds remaining),
// id: number (unique per strike, monotonic) }. Records are pooled and pruned
// in update() once ttl <= 0; main may read it defensively as
// `world.hazards || []` and must not mutate the array or records. Strikes use
// their own seeded stream and only tick while the hero is in the east band;
// each record's pooled flash mesh + brief point light hide with it.
// SB-013 sky: canvas-gradient dome + procedural cloud band + sun-glow sprites
// (fog:false, shared horizon/fog colour) in a group that follows the hero
// x/z in update(); colliders/rings/course are untouched by the sky pass.
// world.pursuers (SB-023): read-only array of ACTIVE pursuit-drone records,
// each { pos: THREE.Vector3 (the live drone position, reused every frame:
// read it, never mutate it), radius: number (collision radius in world units),
// id: number (unique per drone, monotonic), state: "chase" | "orbit" ("orbit"
// = within standoff range, circling the hero) }. Records are pooled and
// swap-remove pruned inside update() when a drone's ttl runs out or it falls
// too far behind, so main must re-read the array each frame and never keep a
// record across frames. Pursuit drones spawn from seeded towers on a timer that
// tightens gently with elapsed time, steer at the hero with capped
// acceleration and a max speed below hero cruise (they only catch you if you
// slow down), wobble on deterministic sin noise, respect towers via
// collideSphere push-out and drag a danger ring along the ground under them.
// Spawning stays quiet until the hero leaves the spawn clearing.
import * as THREE from "./three.module.min.js";
import { mulberry32 } from "./meta.js";

const CORE_RING_COUNT = 16;
const DISTRICT_RING_COUNT = 9; // sunset: 8 ellipse rings + exit transit
const STORM_RING_COUNT = 9; // storm: 8 ellipse rings + exit transit
const RING_COUNT = CORE_RING_COUNT + DISTRICT_RING_COUNT + STORM_RING_COUNT;
const DRONE_COUNT = 7; // 5 core + 2 district
const SMASH_COUNT = 18; // 8 core billboards + 4 core crates + 4 district billboards + 2 district crates
const DISTRICT_X = -80; // tower centres west of this = sunset district band
const STORM_X = 80; // tower centres east of this = storm quarter band
const DISTRICT_INSERT_AFTER = 12; // core ring 13 (westmost, southbound) -> district loop -> core ring 14
const STORM_INSERT_AFTER = 4; // core ring 5 (eastmost, northbound) -> storm loop -> core ring 6
const RAIN_COUNT = 220; // instanced rain streaks over the storm quarter
const HAZARD_MAX = 4; // pooled lightning records (one active at a time in practice)
const HAZARD_TTL = 0.42; // seconds a strike record (and its flash) lives
const HAZARD_RADIUS = 6.5; // effect radius main may use for hit tests
const PURSUER_MAX = 6; // pooled pursuit drones: hard cap on world.pursuers.length
const PURSUER_RADIUS = 0.95; // collision radius exposed on each pursuer record
const PURSUER_SPEED = 25; // max speed, below hero CRUISE_MAX (33): catchable only when the hero slows
const PURSUER_SPEED_GAIN = 3; // + up to this much over 150s (still under hero cruise)
const PURSUER_ACCEL = 36; // capped steering acceleration (u/s^2)
const PURSUER_TTL = 26; // seconds a pursuit drone stays alive before giving up
const PURSUER_DROP = 150; // despawn once further than this from the hero
const PURSUER_ORBIT = 9; // close-range standoff: circle the hero instead of ramming
const PURSUER_FIRST = 3.4; // first spawn timer base (seconds after reset, + seeded jitter)
const CELL = 20;
const SPAWN = new THREE.Vector3(0, 14, 10);

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();

// ---------- canvas textures (procedural, no assets) ----------

function makeFacade(seed, base, litColors) {
  const W = 128, H = 256, COLS = 10, ROWS = 24;
  const rng = mulberry32(seed);
  const mapC = document.createElement("canvas"); mapC.width = W; mapC.height = H;
  const emiC = document.createElement("canvas"); emiC.width = W; emiC.height = H;
  const m = mapC.getContext("2d"), e = emiC.getContext("2d");
  m.fillStyle = base; m.fillRect(0, 0, W, H);
  e.fillStyle = "#000"; e.fillRect(0, 0, W, H);
  const cw = W / COLS, ch = H / ROWS;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const lit = rng();
    const px = x * cw + 2, py = y * ch + 3, pw = cw - 4, ph = ch - 6;
    if (lit < 0.42) {
      const c = litColors[(rng() * litColors.length) | 0];
      m.fillStyle = c; m.fillRect(px, py, pw, ph);
      e.fillStyle = c; e.fillRect(px, py, pw, ph);
    } else {
      m.fillStyle = "rgba(8,14,22,0.85)"; m.fillRect(px, py, pw, ph);
    }
  }
  // subtle vertical panel seams
  m.fillStyle = "rgba(255,255,255,0.06)";
  for (let x = 0; x <= COLS; x++) m.fillRect(x * cw - 1, 0, 2, H);
  const map = new THREE.CanvasTexture(mapC); map.colorSpace = THREE.SRGBColorSpace;
  const emissiveMap = new THREE.CanvasTexture(emiC); emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

function makeGroundTexture(variant = "core", rx = 30, ry = 30) {
  const S = 256;
  const warm = variant === "warm", storm = variant === "storm";
  const rng = mulberry32(warm ? 0x5eED2 : storm ? 0x570b : 0x5eed);
  const c = document.createElement("canvas"); c.width = S; c.height = S;
  const g = c.getContext("2d");
  // SB-016: warm variant = terracotta/asphalt streets under the sunset roofs.
  // SB-019: storm variant = rain-slick violet/slate streets in the east band.
  g.fillStyle = warm ? "#2e1d13" : storm ? "#161226" : "#131c28"; g.fillRect(0, 0, S, S);
  // city blocks (one tile = one block + streets around it)
  g.fillStyle = warm ? "#3d2717" : storm ? "#211a35" : "#182433"; g.fillRect(20, 20, S - 40, S - 40);
  g.fillStyle = "rgba(255,255,255,0.03)";
  for (let i = 0; i < 40; i++) g.fillRect(24 + rng() * (S - 48), 24 + rng() * (S - 48), 6, 6);
  // streets on tile edges
  g.fillStyle = warm ? "#211209" : storm ? "#0e0a1a" : "#0b1220"; g.fillRect(0, 0, S, 18); g.fillRect(0, S - 18, S, 18);
  g.fillRect(0, 0, 18, S); g.fillRect(S - 18, 0, 18, S);
  // lane dashes
  g.fillStyle = warm ? "rgba(255,176,32,0.85)" : storm ? "rgba(167,139,250,0.8)" : "rgba(251,191,36,0.75)";
  for (let x = 6; x < S; x += 26) { g.fillRect(x, 8, 12, 2); g.fillRect(x, S - 10, 12, 2); }
  for (let y = 6; y < S; y += 26) { g.fillRect(8, y, 2, 12); g.fillRect(S - 10, y, 2, 12); }
  // neon curbs
  g.fillStyle = warm ? "rgba(255,122,89,0.65)" : storm ? "rgba(129,140,248,0.6)" : "rgba(34,211,238,0.55)";
  g.fillRect(18, 18, S - 36, 2); g.fillRect(18, S - 20, S - 36, 2);
  g.fillRect(18, 18, 2, S - 36); g.fillRect(S - 20, 18, 2, S - 36);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 4;
  return tex;
}

// SB-019: feathered district ground edge. White ramp (alphaMap reads the
// green channel): fromOpaque=true fades opaque->clear left->right, false the
// reverse, so a tint strip can dissolve the district seam at x = +-74.
function makeEdgeFadeTexture(fromOpaque) {
  const W = 64, H = 8;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, fromOpaque ? "#ffffff" : "#000000");
  grad.addColorStop(0.35, fromOpaque ? "#b4b4b4" : "#4b4b4b");
  grad.addColorStop(1, fromOpaque ? "#000000" : "#ffffff");
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

// SB-019: jagged additive bolt for the pooled lightning flash meshes.
function makeBoltTexture() {
  const W = 64, H = 256;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const rng = mulberry32(0xb017);
  const pts = [];
  let x = W / 2;
  for (let y = 0; y <= H; y += H / 8) {
    pts.push([x, y]);
    x = Math.max(10, Math.min(W - 10, x + (rng() - 0.5) * 30));
  }
  const stroke = (width, style, path) => {
    g.strokeStyle = style; g.lineWidth = width; g.lineJoin = "round"; g.lineCap = "round";
    g.beginPath(); g.moveTo(path[0][0], path[0][1]);
    for (let i = 1; i < path.length; i++) g.lineTo(path[i][0], path[i][1]);
    g.stroke();
  };
  stroke(18, "rgba(96,130,255,0.26)", pts);
  stroke(8, "rgba(160,190,255,0.6)", pts);
  stroke(3.4, "rgba(236,243,255,0.95)", pts);
  // short fork off the middle of the main bolt
  const mid = pts[4];
  stroke(5, "rgba(150,180,255,0.35)", [[mid[0], mid[1]], [mid[0] + 16, mid[1] + 22], [mid[0] + 8, mid[1] + 44]]);
  stroke(1.8, "rgba(230,240,255,0.85)", [[mid[0], mid[1]], [mid[0] + 16, mid[1] + 22], [mid[0] + 8, mid[1] + 44]]);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBillboardTexture() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 144;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 256, 144);
  grad.addColorStop(0, "#ff2e88"); grad.addColorStop(0.55, "#ff7a18"); grad.addColorStop(1, "#ffb020");
  g.fillStyle = grad; g.fillRect(0, 0, 256, 144);
  g.fillStyle = "rgba(0,0,0,0.18)";
  for (let i = -2; i < 8; i++) { g.save(); g.translate(i * 44, 0); g.rotate(0.5); g.fillRect(0, -40, 14, 240); g.restore(); }
  g.fillStyle = "#fff"; g.font = "900 52px system-ui, sans-serif"; g.textAlign = "center";
  g.fillText("SMASH!", 128, 84);
  g.font = "700 17px system-ui, sans-serif"; g.fillStyle = "rgba(255,255,255,0.9)";
  g.fillText("· SKYBOUND ·", 128, 116);
  g.strokeStyle = "#fff"; g.lineWidth = 6; g.strokeRect(5, 5, 246, 134);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------- sky dome, sun glow, cloud band (SB-013, canvas textures only) ----------
// The dome equator colour and the scene fog colour are the same constant
// (SKY_HORIZON), so fogged towers/ground melt into the sky at the horizon
// with no seam. The sky group only translates with the hero (x/z, in
// update) and never rotates, so gradient horizon stays glued to the ground
// plane and the sun keeps a fixed bearing while the course loops under it.
// All sky materials set fog:false — at r=450 they would otherwise be fully
// fogged out — and the transparent layers write no depth.
const SKY_RADIUS = 450; // < camera far plane (600) even while following the hero
const SKY_HORIZON = 0xb9c6bd;
const _sunDir = new THREE.Vector3(-0.38, 0.31, -1).normalize(); // ahead-left-up from spawn (course faces -Z)

function makeSkyTexture() {
  // Canvas rows are uniform across x, so neither the longitude wrap nor the
  // pole pinch can show a seam: top/bottom rows are solid colours. Canvas
  // y=0 is the zenith pole, y=H/2 the horizon equator, y=H the nadir pole.
  const W = 128, H = 512;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.0, "#17457f");  // zenith: deep blue
  grad.addColorStop(0.26, "#2f6298");
  grad.addColorStop(0.38, "#5b8ab4");
  grad.addColorStop(0.46, "#9db4b8");
  grad.addColorStop(0.5, "#b9c6bd");  // horizon equator == SKY_HORIZON / fog colour
  grad.addColorStop(0.56, "#abb9b2");
  grad.addColorStop(0.72, "#9caeaa");
  grad.addColorStop(1.0, "#93a5a4");  // nadir pole (below the ground plane)
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeGlowTexture() {
  const S = 256;
  const c = document.createElement("canvas"); c.width = S; c.height = S;
  const g = c.getContext("2d");
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rg.addColorStop(0, "rgba(255,250,232,1)");
  rg.addColorStop(0.16, "rgba(255,226,164,0.9)");
  rg.addColorStop(0.42, "rgba(255,196,112,0.32)");
  rg.addColorStop(0.7, "rgba(255,178,96,0.10)");
  rg.addColorStop(1, "rgba(255,178,96,0)");
  g.fillStyle = rg; g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCloudTexture() {
  // Transparent canvas, soft flattened puffs in a high band only (roughly
  // 20-50 deg elevation). Puffs are drawn at x-W/x/x+W and the texture
  // repeats 3x around the dome, so the longitude wrap is seamless; a final
  // destination-in vertical mask melts the band out before the horizon and
  // leaves both poles fully transparent.
  const W = 1024, H = 512;
  const rng = mulberry32(0xc10d5);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const puff = (x, y, r, a) => {
    for (const ox of [-W, 0, W]) {
      g.save(); g.translate(x + ox, y); g.scale(1, 0.42);
      const rg = g.createRadialGradient(0, 0, 0, 0, 0, r);
      rg.addColorStop(0, `rgba(255,252,245,${a})`);
      rg.addColorStop(0.6, `rgba(255,252,245,${a * 0.45})`);
      rg.addColorStop(1, "rgba(255,252,245,0)");
      g.fillStyle = rg;
      g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  };
  for (let i = 0; i < 90; i++) {
    const cx = rng() * W;
    const cy = 118 + rng() * 78; // canvas y for ~21-48 deg elevation
    const n = 5 + ((rng() * 4) | 0);
    for (let j = 0; j < n; j++) {
      puff(cx + (rng() - 0.5) * 150, cy + (rng() - 0.5) * 26, 22 + rng() * 46, 0.05 + rng() * 0.07);
    }
  }
  for (let i = 0; i < 14; i++) puff(rng() * W, 130 + rng() * 60, 60 + rng() * 90, 0.035); // wisps
  g.globalCompositeOperation = "destination-in";
  const mask = g.createLinearGradient(0, 0, 0, H);
  mask.addColorStop(0, "rgba(0,0,0,0)");
  mask.addColorStop(0.21, "rgba(0,0,0,0)");
  mask.addColorStop(0.3, "rgba(0,0,0,1)");
  mask.addColorStop(0.42, "rgba(0,0,0,1)");
  mask.addColorStop(0.48, "rgba(0,0,0,0)");
  mask.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = mask; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "source-over";
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = 4;
  return tex;
}

// SB-023: soft ground decal under pursuit drones - hot ring, faint fill,
// tick marks - so the danger reads from the chase camera, not just up close.
function makeDangerTexture() {
  const S = 128;
  const c = document.createElement("canvas"); c.width = S; c.height = S;
  const g = c.getContext("2d");
  const cx = S / 2, cy = S / 2;
  const rg = g.createRadialGradient(cx, cy, 0, cx, cy, S / 2);
  rg.addColorStop(0, "rgba(255,90,40,0.05)");
  rg.addColorStop(0.52, "rgba(255,90,40,0.12)");
  rg.addColorStop(0.62, "rgba(255,150,80,0.9)");
  rg.addColorStop(0.7, "rgba(255,90,40,0.35)");
  rg.addColorStop(0.86, "rgba(255,60,20,0.12)");
  rg.addColorStop(1, "rgba(255,60,20,0)");
  g.fillStyle = rg; g.fillRect(0, 0, S, S);
  g.strokeStyle = "rgba(255,180,120,0.95)"; g.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * S * 0.4, cy + Math.sin(a) * S * 0.4);
    g.lineTo(cx + Math.cos(a) * S * 0.47, cy + Math.sin(a) * S * 0.47);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCrateTexture() {
  const c = document.createElement("canvas"); c.width = 128; c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#d97706"; g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#b45309"; g.fillRect(10, 10, 108, 108);
  g.strokeStyle = "#fde68a"; g.lineWidth = 10; g.strokeRect(8, 8, 112, 112);
  g.beginPath(); g.moveTo(12, 12); g.lineTo(116, 116); g.moveTo(116, 12); g.lineTo(12, 116);
  g.lineWidth = 8; g.stroke();
  g.fillStyle = "#fff7ed"; g.beginPath(); g.arc(64, 64, 13, 0, Math.PI * 2); g.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Clamp a district chain's altitudes to <=13u steps against fixed core
// endpoints, adjusting ONLY the chain points (core rings stay untouched).
function clampChainY(pts, prevY, nextY) {
  for (let pass = 0; pass < 3; pass++) {
    let y = prevY;
    for (const p of pts) { p.y = Math.max(y - 13, Math.min(y + 13, p.y)); y = p.y; }
    y = nextY;
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; p.y = Math.max(y - 13, Math.min(y + 13, p.y)); y = p.y; }
  }
}

// XZ distance from point to segment (for keeping towers off the course line)
function distToSegmentXZ(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz || 1e-6;
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx - px, cz = az + t * dz - pz;
  return Math.hypot(cx, cz);
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.bounds = { x: 220, z: 220, top: 90 };
    this.rings = []; this.drones = []; this.smashables = []; this.colliders = [];
    this.onRing = () => {}; this.onSmash = () => {}; this.onRescue = () => {};
    this.group = new THREE.Group(); scene.add(this.group);

    // ----- sky: gradient dome + high cloud band + sun glow (SB-013) -----
    // Render order paints dome -> clouds -> sun; every layer is frustumCulled
    // off because the group follows the hero, so bounds tests would be noise.
    // The constructor runs after main sets scene.background/fog, so retint
    // both to the dome's equator colour here (fog range is left untouched).
    this._skyGroup = new THREE.Group();
    this._skyGroup.position.set(SPAWN.x, 0, SPAWN.z);
    scene.add(this._skyGroup);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(SKY_RADIUS, 32, 20),
      new THREE.MeshBasicMaterial({ map: makeSkyTexture(), side: THREE.BackSide, depthWrite: false, fog: false })
    );
    dome.frustumCulled = false; dome.renderOrder = -10;
    this._skyGroup.add(dome);
    const clouds = new THREE.Mesh(
      new THREE.SphereGeometry(SKY_RADIUS - 12, 32, 20),
      new THREE.MeshBasicMaterial({
        map: makeCloudTexture(), transparent: true, opacity: 0.62,
        side: THREE.BackSide, depthWrite: false, fog: false,
      })
    );
    clouds.frustumCulled = false; clouds.renderOrder = -9;
    this._skyGroup.add(clouds);
    const glowTex = makeGlowTexture();
    _v1.copy(_sunDir).multiplyScalar(SKY_RADIUS - 25);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, transparent: true, opacity: 0.5, depthWrite: false, fog: false,
    }));
    halo.position.copy(_v1); halo.scale.set(190, 190, 1);
    halo.frustumCulled = false; halo.renderOrder = -8;
    const core = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, transparent: true, opacity: 0.95, depthWrite: false, fog: false,
    }));
    core.position.copy(_v1); core.scale.set(64, 64, 1);
    core.frustumCulled = false; core.renderOrder = -7;
    this._skyGroup.add(halo, core);
    this._sunSprite = core;
    if (scene.fog && scene.fog.color) scene.fog.color.setHex(SKY_HORIZON);
    else scene.fog = new THREE.Fog(SKY_HORIZON, 80, 320);
    scene.background = new THREE.Color(SKY_HORIZON);

    this._grid = new Map();
    this._towerMeshes = [];
    this._queryId = 0;
    this._seen = null; // Int32Array stamp per collider, sized on reset

    // ----- ground: streets-grid texture over the whole playfield -----
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(540, 540),
      new THREE.MeshStandardMaterial({ map: makeGroundTexture(), roughness: 0.95, metalness: 0.05 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -80);
    this.group.add(ground);
    // SB-016: warm street overlay over the district band (x < -74). Sits just
    // above the core ground with polygon offset so the boundary reads as a
    // district edge, not z-fighting. Tile size matches the core ground (~9u).
    const districtGround = new THREE.Mesh(
      new THREE.PlaneGeometry(132, 268),
      new THREE.MeshStandardMaterial({
        map: makeGroundTexture("warm", 15, 30), roughness: 0.95, metalness: 0.05,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      })
    );
    districtGround.rotation.x = -Math.PI / 2;
    districtGround.position.set(-140, 0.04, -84);
    this.group.add(districtGround);
    // SB-019: storm quarter overlay mirrors the sunset one on the east band.
    const stormGround = new THREE.Mesh(
      new THREE.PlaneGeometry(132, 268),
      new THREE.MeshStandardMaterial({
        map: makeGroundTexture("storm", 15, 30), roughness: 0.95, metalness: 0.05,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      })
    );
    stormGround.rotation.x = -Math.PI / 2;
    stormGround.position.set(140, 0.04, -84);
    this.group.add(stormGround);
    // SB-019 (SB-016 follow-up): feather the hard district seams at x = -74 and
    // x = +74 with 30u gradient strips: the district street texture runs at
    // the same tile scale, fading out over the core ground via alphaMap.
    const addEdgeStrip = (x, alphaTex, groundTex) => {
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(30, 268),
        new THREE.MeshStandardMaterial({
          map: groundTex, alphaMap: alphaTex, transparent: true, depthWrite: false,
          roughness: 0.95, metalness: 0.05,
          polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
        })
      );
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(x, 0.06, -84);
      this.group.add(strip);
    };
    addEdgeStrip(-59, makeEdgeFadeTexture(true), makeGroundTexture("warm", 3.4, 30));
    addEdgeStrip(59, makeEdgeFadeTexture(false), makeGroundTexture("storm", 3.4, 30));

    // ----- towers: 9 instanced families (3 core + 3 sunset + 3 storm), unit geos pivoted at base -----
    const variants = [
      { geo: new THREE.BoxGeometry(1, 1, 1), base: "#26344a", lit: ["#67e8f9", "#a5f3fc", "#fde68a", "#ffffff"] },
      { geo: new THREE.CylinderGeometry(0.39, 0.5, 1, 6), base: "#1e2e3d", lit: ["#7dd3fc", "#fbbf24", "#e2e8f0"] },
      { geo: new THREE.CylinderGeometry(0.31, 0.5, 1, 4), base: "#33283f", lit: ["#f0abfc", "#67e8f9", "#fde68a"] },
      // sunset district families: same silhouettes, terracotta/plaster facades, amber-rose windows
      { geo: new THREE.BoxGeometry(1, 1, 1), base: "#4a2c22", lit: ["#ffb020", "#ff8a5c", "#ffd9a0", "#fff3e0"] },
      { geo: new THREE.CylinderGeometry(0.39, 0.5, 1, 6), base: "#3d2a33", lit: ["#ff9e7a", "#ffc46b", "#ffe8d6"] },
      { geo: new THREE.CylinderGeometry(0.31, 0.5, 1, 4), base: "#54382a", lit: ["#ff7a59", "#ffb35c", "#fde68a"] },
      // storm quarter families: violet/slate facades with cold lilac-indigo windows
      { geo: new THREE.BoxGeometry(1, 1, 1), base: "#2a2540", lit: ["#c4b5fd", "#a5b4fc", "#e2e8f0", "#f0abfc"] },
      { geo: new THREE.CylinderGeometry(0.39, 0.5, 1, 6), base: "#1f2438", lit: ["#93c5fd", "#c4b5fd", "#e2e8f0"] },
      { geo: new THREE.CylinderGeometry(0.31, 0.5, 1, 4), base: "#322845", lit: ["#d8b4fe", "#818cf8", "#f5d0fe"] },
    ];
    this._towerTypes = variants.map((v, i) => {
      v.geo.translate(0, 0.5, 0); // scale y grows the tower up from the street
      const tex = makeFacade(0x1000 + i * 7919, v.base, v.lit);
      const mat = new THREE.MeshStandardMaterial({
        map: tex.map, emissiveMap: tex.emissiveMap, emissive: 0xffffff,
        emissiveIntensity: 1.15, roughness: 0.85, metalness: 0.15,
      });
      return { geo: v.geo, mat };
    });

    // ----- rings (pooled): slots 0..15 core (cyan/pink), 16..24 sunset (amber/rose), 25..33 storm (violet/indigo) -----
    const ringGeo = new THREE.TorusGeometry(2.4, 0.28, 10, 28);
    const ringMats = [
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 1.6, roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xbe185d, emissiveIntensity: 1.5, roughness: 0.35 }),
    ];
    const districtRingMats = [
      new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xd97706, emissiveIntensity: 1.7, roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ color: 0xff6b4a, emissive: 0xc2410c, emissiveIntensity: 1.6, roughness: 0.35 }),
    ];
    const stormRingMats = [
      new THREE.MeshStandardMaterial({ color: 0xa78bfa, emissive: 0x6d28d9, emissiveIntensity: 1.7, roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ color: 0x818cf8, emissive: 0x4338ca, emissiveIntensity: 1.6, roughness: 0.35 }),
    ];
    for (let i = 0; i < RING_COUNT; i++) {
      const storm = i >= CORE_RING_COUNT + DISTRICT_RING_COUNT;
      const district = !storm && i >= CORE_RING_COUNT;
      const mesh = new THREE.Mesh(ringGeo,
        storm ? stormRingMats[(i - CORE_RING_COUNT - DISTRICT_RING_COUNT) % 2]
          : district ? districtRingMats[(i - CORE_RING_COUNT) % 2] : ringMats[i % 2]);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.rings.push({ pos: mesh.position.clone(), mesh, taken: false, _ring: mesh.position, district, storm, courseIndex: -1 });
    }
    // ring.pos must stay the same Vector3 main reads; keep it synced to mesh.position on reset

    // ----- smashables (pooled billboards + crates) -----
    const bbTex = makeBillboardTexture();
    this._bbGeo = new THREE.BoxGeometry(4.2, 2.4, 0.35);
    this._bbMat = new THREE.MeshStandardMaterial({
      map: bbTex, emissiveMap: bbTex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.6,
    });
    this._crateGeo = new THREE.BoxGeometry(1.7, 1.7, 1.7);
    this._crateMat = new THREE.MeshStandardMaterial({
      map: makeCrateTexture(), emissive: 0x92400e, emissiveIntensity: 0.35, roughness: 0.8,
    });
    for (let i = 0; i < SMASH_COUNT; i++) {
      const isBillboard = i < 8 || (i >= 12 && i < 16); // SB-016: slots 12..15 = district billboards
      const mesh = new THREE.Mesh(isBillboard ? this._bbGeo : this._crateGeo,
        isBillboard ? this._bbMat : this._crateMat);
      this.group.add(mesh);
      this.smashables.push({
        pos: mesh.position.clone(), mesh, taken: false,
        type: isBillboard ? "billboard" : "crate",
        radius: isBillboard ? 2.6 : 2.0, // billboard is 4.2 wide: touch anywhere on the face counts
      });
    }

    // ----- rescue drones (pooled) -----
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.5 });
    const glowMat = new THREE.MeshStandardMaterial({ color: 0x7cfc9a, emissive: 0x22c55e, emissiveIntensity: 2.2 });
    for (let i = 0; i < DRONE_COUNT; i++) {
      const mesh = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), bodyMat);
      body.scale.set(1.25, 0.62, 1.25); mesh.add(body);
      const beaconMat = glowMat.clone(); // own material: pulse independently
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), beaconMat);
      beacon.position.y = 0.5; mesh.add(beacon);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.8 }));
      belly.position.y = -0.38; mesh.add(belly);
      const rotors = [];
      const armGeo = new THREE.BoxGeometry(1.5, 0.1, 0.16);
      const discGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.04, 12);
      const discMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, transparent: true, opacity: 0.55 });
      for (const sx of [-1, 1]) {
        const arm = new THREE.Mesh(armGeo, bodyMat); arm.position.set(sx * 0.75, 0.18, 0); mesh.add(arm);
        for (const sz of [-1, 1]) {
          const disc = new THREE.Mesh(discGeo, discMat);
          disc.position.set(sx * 1.35, 0.3, sz * 0.45); mesh.add(disc); rotors.push(disc);
        }
      }
      this.group.add(mesh);
      this.drones.push({
        pos: mesh.position.clone(), mesh, state: "idle", taken: false,
        _beaconMat: beaconMat, _rotors: rotors, _baseY: 0, _phase: 0,
      });
    }

    // ----- rain streak field (SB-019): instanced thin quads over the storm
    // quarter in a fixed volume; update() writes matrices from typed arrays
    // (zero-alloc, no per-frame garbage) -----
    const rainGeo = new THREE.PlaneGeometry(0.05, 1.5);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xaab8ef, transparent: true, opacity: 0.3, depthWrite: false,
      side: THREE.DoubleSide, fog: true,
    });
    this._rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, RAIN_COUNT);
    this._rainMesh.frustumCulled = false;
    this.group.add(this._rainMesh);
    const rngRain = mulberry32(0x5a17); // fixed stream: rain never shifts the seeded layout
    this._rain = {
      x: new Float32Array(RAIN_COUNT), y: new Float32Array(RAIN_COUNT),
      z: new Float32Array(RAIN_COUNT), spd: new Float32Array(RAIN_COUNT),
      yaw: new Float32Array(RAIN_COUNT), tilt: new Float32Array(RAIN_COUNT),
    };
    for (let i = 0; i < RAIN_COUNT; i++) {
      this._rain.x[i] = STORM_X - 6 + rngRain() * 116; // 74..190, the storm band
      this._rain.z[i] = -215 + rngRain() * 260; // matches the storm ground overlay
      this._rain.y[i] = rngRain() * 64;
      this._rain.spd[i] = 26 + rngRain() * 18;
      this._rain.yaw[i] = rngRain() * Math.PI * 2;
      this._rain.tilt[i] = 0.06 + rngRain() * 0.1;
    }

    // ----- lightning hazards (SB-019): pooled flash meshes + brief point
    // lights; this.hazards lists only active records (see header contract) -----
    this.hazards = [];
    this._hazardPool = [];
    this._hazardId = 0;
    this._stormColliders = []; // filled in reset() from the storm-band tower AABBs
    this._rngH = mulberry32(1);
    this._strikeTimer = 1e9; // no strikes until reset() seeds the cadence
    const boltTex = makeBoltTexture();
    for (let i = 0; i < HAZARD_MAX; i++) {
      const bolt = new THREE.Group();
      const mats = [];
      for (const ry of [0, Math.PI / 2]) {
        const mat = new THREE.MeshBasicMaterial({
          map: boltTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
          depthWrite: false, fog: false, side: THREE.DoubleSide,
        });
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
        plane.rotation.y = ry; plane.scale.set(11, 38, 1); plane.position.y = 19;
        bolt.add(plane); mats.push(mat);
      }
      bolt.visible = false;
      this.group.add(bolt);
      const light = new THREE.PointLight(0xbfd0ff, 0, 90, 2);
      light.visible = false;
      this.group.add(light);
      this._hazardPool.push({
        rec: { pos: new THREE.Vector3(), radius: 0, ttl: 0, id: -1, active: false, _slot: null },
        bolt, light, mats,
      });
    }

    // ----- pursuit drones (SB-023): pooled hunter meshes + ground danger
    // rings; this.pursuers lists only ACTIVE records (see header contract) -----
    this.pursuers = [];
    this._pursuerPool = [];
    this._pursuerId = 0;
    this._pursuerClock = 0; // seconds since reset: drives the gentle difficulty ramp
    this._pursuerTimer = 1e9; // armed by reset()
    this._rngP = mulberry32(1); // own stream: never shifts the city/ring layout draws
    const pBodyGeo = new THREE.SphereGeometry(0.55, 8, 6);
    pBodyGeo.scale(1.3, 0.62, 1.7); // faceted saucer
    const pBodyMat = new THREE.MeshStandardMaterial({
      color: 0x4a3d5e, roughness: 0.32, metalness: 0.55,
      emissive: 0x2a1c46, emissiveIntensity: 0.9,
    });
    const pRotorGeo = new THREE.TorusGeometry(1.06, 0.065, 6, 22);
    pRotorGeo.rotateX(Math.PI / 2); // lie flat so rotation.y spins it like a rotor
    const pRotorMat = new THREE.MeshStandardMaterial({
      color: 0xff8a4c, emissive: 0xff4d1a, emissiveIntensity: 2.2, roughness: 0.4,
    });
    const pEyeGeo = new THREE.SphereGeometry(0.22, 10, 8);
    const pEyeMat = new THREE.MeshStandardMaterial({
      color: 0x1a0505, emissive: 0xff2020, emissiveIntensity: 3.0, roughness: 0.3,
    });
    const pRingGeo = new THREE.PlaneGeometry(5.8, 5.8);
    const pRingMat = new THREE.MeshBasicMaterial({
      map: makeDangerTexture(), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, fog: true,
    });
    this._pEyeMat = pEyeMat; // pulsed once per frame in _updatePursuers
    this._pRingMat = pRingMat;
    for (let i = 0; i < PURSUER_MAX; i++) {
      const mesh = new THREE.Group();
      mesh.add(new THREE.Mesh(pBodyGeo, pBodyMat));
      const rotor = new THREE.Mesh(pRotorGeo, pRotorMat);
      rotor.position.y = 0.14; // ring the upper body so it reads as a rotor disc
      mesh.add(rotor);
      const eye = new THREE.Mesh(pEyeGeo, pEyeMat);
      eye.position.set(0, 0.06, 0.95); // +Z is the drone's front
      mesh.add(eye);
      mesh.visible = false;
      this.group.add(mesh);
      const ring = new THREE.Mesh(pRingGeo, pRingMat);
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 2;
      ring.visible = false;
      this.group.add(ring);
      const slot = {
        // rec.pos IS mesh.position: steering/collision mutate it in place and
        // the mesh follows for free (zero per-frame copies or allocations).
        rec: { pos: mesh.position, radius: PURSUER_RADIUS, id: -1, state: "idle", active: false, _slot: null },
        mesh, ring, rotor, vel: new THREE.Vector3(), phase: 0, ttl: 0,
      };
      slot.rec._slot = slot;
      this._pursuerPool.push(slot);
    }
  }

  reset(seed) {
    const rng = mulberry32((seed >>> 0) || 1);

    // ----- ring course: seeded elliptical core loop + SB-016 district chain -----
    // Core loop first, with the exact pre-SB-016 seeded sequence so spawn and
    // the first 2 rings are identical for a given seed (a=pi is the
    // south-middle point (0,14,-16): ~26u straight ahead of spawn facing -Z).
    const corePts = [];
    const yPhase = rng() * Math.PI * 2;
    for (let i = 0; i < CORE_RING_COUNT; i++) {
      const a = Math.PI - i * (Math.PI * 2 / CORE_RING_COUNT); // head east & north first
      const radial = 1 + (rng() - 0.5) * 0.14;
      let x = Math.sin(a) * 58 * radial;
      let z = -95 - Math.cos(a) * 78 * radial;
      let y = 23 + Math.sin(a * 2 + yPhase) * 10 + (rng() - 0.5) * 5;
      // SB-006 gentle difficulty: later course rings climb (+0..5u) so the back
      // half of the loop floats higher than the opening straight (ring 1 exempt
      // via the i===0 override below; consecutive-step clamp still applies).
      y += (i / (CORE_RING_COUNT - 1)) * 5 - 2;
      y = Math.max(9, Math.min(48, y));
      if (i === 0) { x = 0; y = SPAWN.y; z = -16; }
      corePts.push(new THREE.Vector3(x, y, z));
    }
    // guarantee gentle altitude steps between consecutive core rings
    for (let i = 1; i < CORE_RING_COUNT; i++) {
      const d = corePts[i].y - corePts[i - 1].y;
      if (Math.abs(d) > 13) corePts[i].y = corePts[i - 1].y + Math.sign(d) * 13;
    }
    // SB-019 storm chain: own seeded stream (core + sunset streams untouched).
    // Enters off core ring 5 (index 4, eastmost + northbound) into a high east
    // ellipse (west->north->east->south around it), then exits west from the
    // loop's south point through a transit onto core ring 6 with the flow.
    // Seam altitudes are clamped on the storm points only, so no core ring y
    // is ever rewritten (the v0.6.0 core sequence stays bit-identical).
    const rngS = mulberry32((((seed >>> 0) ^ 0x570b) >>> 0) || 1);
    const stormPts = [];
    {
      const scx = 125, scz = -135, srx = 38, srz = 52;
      const yPhS = rngS() * Math.PI * 2;
      for (let k = 0; k < 8; k++) {
        const th = (180 + k * 45) * Math.PI / 180; // west, north, east, south around the loop
        const x = scx + Math.cos(th) * srx;
        const z = scz + Math.sin(th) * srz;
        let y = 22 + Math.sin(th * 2 + yPhS) * 6 + (rngS() - 0.5) * 4;
        y = Math.max(11, Math.min(42, y));
        stormPts.push(new THREE.Vector3(x, y, z));
      }
      // exit transit: west of the loop's south point, then onto core ring 6
      const lastS = stormPts[stormPts.length - 1];
      const nextCore = corePts[STORM_INSERT_AFTER + 1];
      stormPts.push(new THREE.Vector3(
        80, (lastS.y + nextCore.y) / 2 + (rngS() - 0.5) * 4, -118));
      clampChainY(stormPts, corePts[STORM_INSERT_AFTER].y, nextCore.y);
    }
    // SB-016 district chain: own seeded stream (core sequence untouched).
    // Enters off core ring 13 (index 12, westmost + southbound) turning
    // south-west, loops a low west ellipse south->west->north->east into the
    // sunset, then exits east from the loop's east point back onto core
    // ring 14 (index 13) with the flow. Entry step and per-ring turns stay
    // in the core course's envelope (~45deg corners, <=~47u steps).
    const rngD = mulberry32((((seed >>> 0) ^ 0xd157) >>> 0) || 1);
    const districtPts = [];
    {
      const dcx = -120, dcz = -100, drx = 36, drz = 48;
      const yPhD = rngD() * Math.PI * 2;
      for (let k = 0; k < 8; k++) {
        const th = (45 + k * 45) * Math.PI / 180; // increasing: south, west, north, east around the loop
        const x = dcx + Math.cos(th) * drx;
        const z = dcz + Math.sin(th) * drz;
        let y = 21 + Math.sin(th * 2 + yPhD) * 5 + (rngD() - 0.5) * 4;
        y = Math.max(10, Math.min(38, y));
        districtPts.push(new THREE.Vector3(x, y, z));
      }
      // exit transit: due south of the loop's east point, then east onto the core
      const lastD = districtPts[districtPts.length - 1];
      const nextCore = corePts[DISTRICT_INSERT_AFTER + 1];
      districtPts.push(new THREE.Vector3(
        -82, (lastD.y + nextCore.y) / 2 + (rngD() - 0.5) * 4, -74));
    }
    // Ordered course (slots): core0..4, storm 25..33, core5..12, sunset 16..24,
    // core13..15.
    const courseSlots = [];
    for (let i = 0; i <= STORM_INSERT_AFTER; i++) courseSlots.push(i);
    for (let i = 0; i < STORM_RING_COUNT; i++) courseSlots.push(CORE_RING_COUNT + DISTRICT_RING_COUNT + i);
    for (let i = STORM_INSERT_AFTER + 1; i <= DISTRICT_INSERT_AFTER; i++) courseSlots.push(i);
    for (let i = 0; i < DISTRICT_RING_COUNT; i++) courseSlots.push(CORE_RING_COUNT + i);
    for (let i = DISTRICT_INSERT_AFTER + 1; i < CORE_RING_COUNT; i++) courseSlots.push(i);
    const coursePts = courseSlots.map((s) => {
      if (s < CORE_RING_COUNT) return corePts[s];
      if (s < CORE_RING_COUNT + DISTRICT_RING_COUNT) return districtPts[s - CORE_RING_COUNT];
      return stormPts[s - CORE_RING_COUNT - DISTRICT_RING_COUNT];
    });
    // SB-016 altitude clamp, anchored exactly where v0.6.0 started it (first
    // sunset ring) so sunset + core 14..16 y values match v0.6.0 bit-for-bit.
    // The storm chain was already seam-clamped above without touching core.
    const sunsetAt = courseSlots.indexOf(CORE_RING_COUNT);
    for (let k = sunsetAt; k < coursePts.length; k++) {
      const d = coursePts[k].y - coursePts[k - 1].y;
      if (Math.abs(d) > 13) coursePts[k].y = coursePts[k - 1].y + Math.sign(d) * 13;
    }
    for (let k = 0; k < courseSlots.length; k++) {
      const r = this.rings[courseSlots[k]];
      const p = coursePts[k];
      r.mesh.position.copy(p);
      r.mesh.lookAt(coursePts[(k + 1) % coursePts.length]);
      // seeded roll so the spin doesn't sync-frame; storm rings draw from their
      // own stream so the main rng keeps its exact v0.6.0 draw count (tower
      // layout in the core stays identical).
      r.mesh.rotateZ((r.storm ? rngS() : rng()) * Math.PI);
      r.mesh.scale.setScalar(1);
      r.mesh.visible = true;
      r.taken = false;
      r.district = courseSlots[k] >= CORE_RING_COUNT;
      r.storm = courseSlots[k] >= CORE_RING_COUNT + DISTRICT_RING_COUNT;
      r.courseIndex = k;
      r.pos.copy(p);
    }
    this._coursePts = coursePts;
    this._districtPts = districtPts;
    this._stormPts = stormPts;

    // ----- towers on a jittered lot grid, kept off the whole ordered ring line -----
    // SB-016: lots with centre x < DISTRICT_X are the sunset district: warm
    // families 3..5, lower roofs (9..30u, no tall walls), smaller footprints,
    // sparser lots and every 4th lot column left as a wide avenue.
    // SB-019: lots with centre x > STORM_X are the storm quarter: violet/slate
    // families 6..8, taller spires, mirrored avenue cadence. Each branch draws
    // the same rng count as the core branch, so lots after the band are stable.
    for (const m of this._towerMeshes) { this.group.remove(m); m.dispose(); }
    this._towerMeshes = [];
    this.colliders = [];
    const placed = [[], [], [], [], [], [], [], [], []]; // matrices per family: {x,z,w,h,d,rotY}
    let lotCol = -1;
    for (let gx = -178; gx <= 178; gx += 21) {
      lotCol++;
      for (let gz = -206; gz <= 34; gz += 21) {
        const x = gx + (rng() - 0.5) * 9;
        const z = gz + (rng() - 0.5) * 9;
        if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 20) continue; // spawn clearing
        const inDistrict = x < DISTRICT_X;
        const inStorm = x > STORM_X;
        if (inDistrict && lotCol % 4 === 3) continue; // wide north-south avenues in the district
        if (inStorm && lotCol % 4 === 1) continue; // same cadence, storm quarter
        const w = inStorm ? 7 + rng() * 5 : inDistrict ? 7 + rng() * 4 : 8 + rng() * 6;
        const d = inStorm ? 7 + rng() * 5 : inDistrict ? 7 + rng() * 4 : 8 + rng() * 6;
        const halfDiag = Math.hypot(w, d) / 2;
        // canyon corridor: no tower may intrude on the ring line (torus r=2.4 + margin)
        let clear = true;
        for (let i = 0; i < coursePts.length; i++) {
          const a = coursePts[i], b = coursePts[(i + 1) % coursePts.length];
          if (distToSegmentXZ(x, z, a.x, a.z, b.x, b.z) < halfDiag + 6.5) { clear = false; break; }
        }
        if (!clear) continue;
        if (rng() < (inDistrict ? 0.28 : inStorm ? 0.2 : 0.12)) continue; // breathing gaps / side streets
        let h;
        if (inDistrict) {
          h = 9 + Math.pow(rng(), 1.4) * 21; // low sunset rooftops
        } else if (inStorm) {
          h = 16 + Math.pow(rng(), 1.5) * 42; // storm quarter: taller violet spires
          if (rng() < 0.18) h = Math.max(h, 48 + rng() * 24);
        } else {
          h = 12 + Math.pow(rng(), 1.6) * 58;
          // a few guaranteed tall canyon walls flanking the course
          if (rng() < 0.18) h = Math.max(h, 42 + rng() * 30);
        }
        const kind = (rng() * 3) | 0;
        const type = inStorm ? 6 + kind : inDistrict ? 3 + kind : kind;
        const rotY = kind === 2 ? Math.PI / 4 : 0; // 4-sided family is diamond-oriented
        // collider half-extents match the scaled geometry (unit geo spans -0.5..0.5):
        // box/hex reach w/2; the pi/4-rotated 4-gon reaches only w*cos(45deg)*0.5... plus pad
        const hw = kind === 2 ? w * 0.37 : w / 2;
        const hd = kind === 2 ? d * 0.37 : d / 2;
        let overlaps = false;
        for (const c of this.colliders) {
          if (x - hw - 1.5 < c.max.x && x + hw + 1.5 > c.min.x &&
              z - hd - 1.5 < c.max.z && z + hd + 1.5 > c.min.z) { overlaps = true; break; }
        }
        if (overlaps) continue;
        placed[type].push({ x, z, w, h, d, rotY });
        this.colliders.push({
          min: new THREE.Vector3(x - hw, 0, z - hd),
          max: new THREE.Vector3(x + hw, h, z + hd),
        });
      }
    }
    placed.forEach((list, t) => {
      if (!list.length) return;
      const { geo, mat } = this._towerTypes[t];
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      im.frustumCulled = false;
      list.forEach((b, i) => {
        _e.set(0, b.rotY, 0); _q.setFromEuler(_e);
        _m4.compose(_v1.set(b.x, 0, b.z), _q, _s.set(b.w, b.h, b.d));
        im.setMatrixAt(i, _m4);
      });
      im.instanceMatrix.needsUpdate = true;
      this.group.add(im);
      this._towerMeshes.push(im);
    });

    // broadphase grid: collider index -> every XZ cell its AABB overlaps
    this._grid.clear();
    this._seen = new Int32Array(this.colliders.length);
    this.colliders.forEach((c, idx) => {
      const x0 = Math.floor(c.min.x / CELL), x1 = Math.floor(c.max.x / CELL);
      const z0 = Math.floor(c.min.z / CELL), z1 = Math.floor(c.max.z / CELL);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const k = (cx + 32) * 128 + (cz + 32);
        let arr = this._grid.get(k);
        if (!arr) { arr = []; this._grid.set(k, arr); }
        arr.push(idx);
      }
    });
    // storm-band tower AABBs: lightning picks its strike points from these
    this._stormColliders = [];
    for (const c of this.colliders) {
      if ((c.min.x + c.max.x) / 2 > STORM_X) this._stormColliders.push(c);
    }

    // ----- smashables: billboards on tower faces near the course, crates on roofs/street -----
    const placeBillboard = (item, c, rp) => {
      const cx = (c.min.x + c.max.x) / 2, cz = (c.min.z + c.max.z) / 2;
      const dx = rp.x - cx, dz = rp.z - cz;
      item.taken = false; item.mesh.visible = true;
      if (Math.abs(dx) > Math.abs(dz)) {
        const side = Math.sign(dx) || 1;
        item.mesh.position.set(cx + side * ((c.max.x - c.min.x) / 2 + 0.45), 0, cz);
        item.mesh.rotation.set(0, side * Math.PI / 2, 0);
      } else {
        const side = Math.sign(dz) || 1;
        item.mesh.position.set(cx, 0, cz + side * ((c.max.z - c.min.z) / 2 + 0.45));
        item.mesh.rotation.set(0, side > 0 ? 0 : Math.PI, 0);
      }
      item.mesh.position.y = Math.max(8, Math.min(c.max.y - 2.5, rp.y + (rng() - 0.5) * 6));
      item.pos.copy(item.mesh.position);
    };
    const hideSmashable = (item) => {
      item.taken = true; item.mesh.visible = false; item.mesh.position.set(0, -50, 0); item.pos.copy(item.mesh.position);
    };
    const towersNear = (pts, minH, districtBand) => this.colliders
      .map((c, idx) => {
        const cx = (c.min.x + c.max.x) / 2, cz = (c.min.z + c.max.z) / 2;
        let best = 1e9, bi = 0;
        for (let i = 0; i < pts.length; i++) {
          const dx = cx - pts[i].x, dz = cz - pts[i].z;
          const dd = dx * dx + dz * dz; if (dd < best) { best = dd; bi = i; }
        }
        return { c, idx, dist: Math.sqrt(best), ring: bi, cx };
      })
      .filter((t) => t.c.max.y > minH && (districtBand === null || (t.cx < DISTRICT_X) === districtBand))
      .sort((a, b) => a.dist - b.dist);
    const nearTowers = towersNear(corePts, 14, null);
    let placedCount = 0;
    for (const t of nearTowers) {
      if (placedCount >= 8) break;
      if (placedCount > 0 && rng() < 0.45) continue; // seed-scatter which near towers get one
      placeBillboard(this.smashables[placedCount++], t.c, corePts[t.ring]);
    }
    for (let i = placedCount; i < 8; i++) hideSmashable(this.smashables[i]);
    // crates: street-level beside the core line + on low roofs near core rings
    for (let i = 8; i < 12; i++) {
      const item = this.smashables[i];
      const rp = corePts[(rng() * CORE_RING_COUNT) | 0];
      item.taken = false; item.mesh.visible = true;
      item.mesh.rotation.set(0, rng() * Math.PI, 0);
      if (i % 2 === 0) { // rooftop crate
        const low = nearTowers.filter((t) => t.c.max.y < 30);
        const t = low.length ? low[(rng() * low.length) | 0] : nearTowers[0];
        if (!t) { hideSmashable(item); continue; }
        const c = t.c;
        item.mesh.position.set(
          (c.min.x + c.max.x) / 2 + (rng() - 0.5) * 4, c.max.y + 0.9,
          (c.min.z + c.max.z) / 2 + (rng() - 0.5) * 4);
      } else { // street crate, offset from the line so it is diveable, not mandatory
        item.mesh.position.set(rp.x + (rng() < 0.5 ? -1 : 1) * (9 + rng() * 5), 0.9, rp.z + (rng() - 0.5) * 10);
      }
      item.pos.copy(item.mesh.position);
    }
    // SB-016 district smashables: billboards on low sunset roofs + 2 crates by the district chain
    const nearDistrictTowers = towersNear(districtPts, 13, true);
    let districtPlaced = 0;
    for (const t of nearDistrictTowers) {
      if (districtPlaced >= 4) break;
      if (districtPlaced > 0 && rng() < 0.4) continue;
      placeBillboard(this.smashables[12 + districtPlaced++], t.c, districtPts[t.ring]);
    }
    for (let i = districtPlaced; i < 4; i++) hideSmashable(this.smashables[12 + i]);
    for (let i = 16; i < SMASH_COUNT; i++) {
      const item = this.smashables[i];
      const rp = districtPts[(rng() * districtPts.length) | 0];
      item.taken = false; item.mesh.visible = true;
      item.mesh.rotation.set(0, rng() * Math.PI, 0);
      if (i % 2 === 0) { // rooftop crate on a low district tower
        const t = nearDistrictTowers.length ? nearDistrictTowers[(rng() * nearDistrictTowers.length) | 0] : null;
        if (!t) { hideSmashable(item); continue; }
        const c = t.c;
        item.mesh.position.set(
          (c.min.x + c.max.x) / 2 + (rng() - 0.5) * 4, c.max.y + 0.9,
          (c.min.z + c.max.z) / 2 + (rng() - 0.5) * 4);
      } else { // street crate beside the district chain
        item.mesh.position.set(rp.x + (rng() < 0.5 ? -1 : 1) * (9 + rng() * 5), 0.9, rp.z + (rng() - 0.5) * 10);
      }
      item.pos.copy(item.mesh.position);
    }

    // ----- rescue drones: hover a little off selected rings (5 core + 2 district) -----
    const droneAnchors = [corePts[2], corePts[5], corePts[8], corePts[11], corePts[14],
      districtPts[2], districtPts[5]];
    this.drones.forEach((dr, i) => {
      const rp = droneAnchors[i % droneAnchors.length];
      // SB-006: later rescue drones hover a touch higher off their rings.
      // SB-016: district drones cap lower, over the low sunset roofs.
      const yCap = i < 5 ? 64 : 42;
      let x = rp.x, y = Math.min(yCap, rp.y + 5 + i * 1.5 + rng() * 5), z = rp.z;
      for (let tries = 0; tries < 12; tries++) {
        x = rp.x + (rng() - 0.5) * 2 + (rng() < 0.5 ? -1 : 1) * (8 + rng() * 7);
        z = rp.z + (rng() - 0.5) * 16;
        let inside = false;
        for (const c of this.colliders) {
          if (x > c.min.x - 2 && x < c.max.x + 2 && y > c.min.y && y < c.max.y + 2 && z > c.min.z - 2 && z < c.max.z + 2) { inside = true; break; }
        }
        if (!inside) break;
      }
      dr._baseY = y; dr._phase = rng() * Math.PI * 2;
      dr.mesh.position.set(x, y, z);
      dr.pos.copy(dr.mesh.position);
      dr.state = "idle"; dr.taken = false; dr.mesh.visible = true;
    });

    // ----- lightning cadence: own seeded stream; records pooled + cleared -----
    this._rngH = mulberry32((((seed >>> 0) ^ 0x1197d) >>> 0) || 1);
    this._strikeTimer = 1.2 + this._rngH() * 2.0;
    for (const s of this._hazardPool) {
      s.rec.active = false; s.rec.ttl = 0;
      s.bolt.visible = false; s.light.visible = false;
    }
    this.hazards.length = 0;

    // ----- pursuit drones (SB-023): own seeded stream; records pooled + cleared -----
    this._rngP = mulberry32((((seed >>> 0) ^ 0x9e23) >>> 0) || 1);
    this._pursuerClock = 0;
    this._pursuerTimer = PURSUER_FIRST + this._rngP() * 2.0;
    for (const s of this._pursuerPool) {
      s.rec.active = false; s.ttl = 0;
      s.mesh.visible = false; s.ring.visible = false;
    }
    this.pursuers.length = 0;
    this._seeded = true;
  }

  update(dt, t, heroPos) {
    dt = Math.min(dt || 0, 0.05);
    // Sky follows the hero in x/z only; y stays 0 so the dome horizon stays
    // glued to the ground plane at any altitude. No allocation: set() only.
    if (heroPos) this._skyGroup.position.set(heroPos.x, 0, heroPos.z);
    // rings: spin in-plane + gentle pulse; fire onRing within main's 2.6u
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (r.taken) continue;
      r.mesh.rotateZ(dt * 0.9);
      r.mesh.scale.setScalar(1 + 0.045 * Math.sin(t * 2.2 + i * 0.7));
      if (heroPos && r.pos.distanceToSquared(heroPos) < 2.6 * 2.6) {
        r.taken = true; r.mesh.visible = false;
        this.onRing(r);
      }
    }
    // drones: bob, spin rotors, pulse beacon; rescue within 2.5u
    for (const dr of this.drones) {
      if (dr.taken) continue;
      dr.mesh.position.y = dr._baseY + Math.sin(t * 1.4 + dr._phase) * 1.15;
      dr.mesh.position.x = dr.pos.x; // x/z stay anchored; only y bobs
      dr.mesh.position.z = dr.pos.z;
      dr.mesh.rotation.y = Math.sin(t * 0.5 + dr._phase) * 0.45;
      for (const rot of dr._rotors) rot.rotateY(dt * 28);
      dr._beaconMat.emissiveIntensity = 1.6 + Math.sin(t * 5 + dr._phase) * 1.3;
      dr.pos.copy(dr.mesh.position);
      if (heroPos && dr.pos.distanceToSquared(heroPos) < 2.5 * 2.5) {
        dr.taken = true; dr.state = "rescued"; dr.mesh.visible = false;
        this.onRescue(dr);
      }
    }
    // smashables: within item radius -> hide pooled mesh, fire onSmash
    if (heroPos) for (const s of this.smashables) {
      if (s.taken) continue;
      if (s.pos.distanceToSquared(heroPos) < s.radius * s.radius) {
        s.taken = true; s.mesh.visible = false;
        this.onSmash(s);
      }
    }
    this._updateHazards(dt, heroPos);
    this._updatePursuers(dt, t, heroPos);
    this._updateRain(dt);
  }

  // SB-019: seeded lightning over storm rooftops + pooled record prune. The
  // cadence only ticks while the hero is in the east band (cheap no-op
  // elsewhere); every strike record lives HAZARD_TTL seconds in this.hazards.
  _updateHazards(dt, heroPos) {
    if (heroPos && heroPos.x > STORM_X - 50 && this._stormColliders.length) {
      this._strikeTimer -= dt;
      if (this._strikeTimer <= 0) {
        this._strikeTimer = 2.2 + this._rngH() * 2.6;
        const c = this._stormColliders[(this._rngH() * this._stormColliders.length) | 0];
        this._spawnHazard((c.min.x + c.max.x) / 2, c.max.y + 1.5, (c.min.z + c.max.z) / 2);
      }
    }
    // ttl decay + swap-remove prune (pooled: no allocation in this loop)
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.ttl -= dt;
      const s = h._slot;
      if (h.ttl <= 0) {
        s.bolt.visible = false; s.light.visible = false; s.rec.active = false;
        this.hazards[i] = this.hazards[this.hazards.length - 1];
        this.hazards.pop();
        continue;
      }
      const f = h.ttl / HAZARD_TTL;
      // |sin| strobe: always bright right after a strike, never a long dark gap
      const flick = 0.65 + 0.35 * Math.abs(Math.sin(h.ttl * 45 + h.id * 1.3));
      for (let m = 0; m < s.mats.length; m++) s.mats[m].opacity = f * flick;
      s.light.intensity = 900 * f * flick;
    }
  }

  _spawnHazard(x, y, z) {
    let slot = null;
    for (const s of this._hazardPool) if (!s.rec.active) { slot = s; break; }
    if (!slot) return;
    const h = slot.rec;
    h.pos.set(x, y, z);
    h.radius = HAZARD_RADIUS;
    h.ttl = HAZARD_TTL;
    h.id = this._hazardId++;
    h.active = true;
    h._slot = slot;
    slot.bolt.position.set(x, y, z);
    slot.bolt.visible = true;
    slot.light.position.set(x, y + 2, z);
    slot.light.visible = true;
    this.hazards.push(h);
  }

  // SB-023: pursuit drones. Spawn cadence + steering happen entirely in the
  // preallocated pool: no Vector3, mesh or array garbage per frame (only a
  // push when a drone spawns, every few seconds). Each drone seeks the hero
  // with capped acceleration and a speed cap below hero cruise, wobbles on
  // deterministic sin noise, gets pushed out of towers by collideSphere and
  // is swap-remove pruned when its ttl expires or it falls too far behind.
  _updatePursuers(dt, t, heroPos) {
    if (!heroPos || !this._seeded) return;
    this._pursuerClock += dt;
    const clock = this._pursuerClock;
    const hx = heroPos.x, hy = heroPos.y, hz = heroPos.z;

    // Spawn timer: stays quiet while the hero sits in the spawn clearing
    // (menus), then tightens gently with elapsed time (difficulty ramp).
    const sdx = hx - SPAWN.x, sdz = hz - SPAWN.z;
    if (sdx * sdx + sdz * sdz > 400) {
      this._pursuerTimer -= dt;
      if (this._pursuerTimer <= 0) {
        this._spawnPursuer(heroPos);
        this._pursuerTimer = Math.max(3.4, 8.2 - clock * 0.035) + this._rngP() * 1.6;
      }
    }

    const maxSpeed = PURSUER_SPEED + Math.min(PURSUER_SPEED_GAIN, clock * 0.02);
    const maxStep = PURSUER_ACCEL * dt;
    for (let i = this.pursuers.length - 1; i >= 0; i--) {
      const rec = this.pursuers[i];
      const slot = rec._slot;
      const p = rec.pos, v = slot.vel;
      slot.ttl -= dt;
      const dx = hx - p.x, dy = hy - p.y, dz = hz - p.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (slot.ttl <= 0 || d2 > PURSUER_DROP * PURSUER_DROP) {
        // despawn: park the pooled meshes, then swap-remove the record
        slot.mesh.visible = false; slot.ring.visible = false;
        rec.active = false; rec.state = "idle";
        this.pursuers[i] = this.pursuers[this.pursuers.length - 1];
        this.pursuers.pop();
        continue;
      }
      const d = Math.sqrt(d2) || 1e-6;
      // seek the hero; inside standoff range orbit instead of ramming
      let tx, ty, tz;
      if (d > PURSUER_ORBIT) { tx = dx / d; ty = dy / d; tz = dz / d; }
      else {
        tx = (-dz * 0.9 - dx * 0.25) / d;
        ty = (dy * 0.5) / d;
        tz = (dx * 0.9 - dz * 0.25) / d;
      }
      // wobble noise: deterministic per-drone sines, no rng in the hot loop
      slot.phase += dt * 2.1;
      tx += Math.sin(clock * 2.7 + slot.phase * 3.1) * 0.42;
      ty += Math.cos(clock * 2.1 + slot.phase * 2.3) * 0.18;
      tz += Math.cos(clock * 1.9 + slot.phase * 2.3) * 0.3;
      const tl = Math.hypot(tx, ty, tz) || 1;
      const sp = d < PURSUER_ORBIT ? maxSpeed * 0.8 : maxSpeed;
      // steer = clamp(desired velocity - velocity, capped accel)
      let sx = (tx / tl) * sp - v.x, sy = (ty / tl) * sp - v.y, sz = (tz / tl) * sp - v.z;
      const sl = Math.hypot(sx, sy, sz);
      if (sl > maxStep) { const k = maxStep / sl; sx *= k; sy *= k; sz *= k; }
      v.x += sx; v.y += sy; v.z += sz;
      p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
      // tower/ground/bounds avoidance: same broadphase sphere push-out as hero
      if (this.collideSphere(p, PURSUER_RADIUS, _v3)) {
        const vn = v.x * _v3.x + v.y * _v3.y + v.z * _v3.z;
        if (vn < 0) { v.x -= _v3.x * vn * 1.25; v.y -= _v3.y * vn * 1.25; v.z -= _v3.z * vn * 1.25; }
      }
      rec.state = d < PURSUER_ORBIT ? "orbit" : "chase";
      // orient: +Z front along velocity, nose pitches with climb/dive
      const hs = Math.hypot(v.x, v.z);
      slot.mesh.rotation.y = Math.atan2(v.x, v.z);
      slot.mesh.rotation.x = Math.asin(Math.max(-1, Math.min(1, v.y / (Math.hypot(hs, v.y) || 1)))) * 0.6;
      slot.rotor.rotation.y += dt * 26;
      // danger ring: hugs the ground (or the roof) directly under the drone
      slot.ring.position.set(p.x, this._roofAt(p.x, p.z) + 0.07, p.z);
      slot.ring.scale.setScalar(1 + 0.09 * Math.sin(t * 3.1 + slot.phase));
    }
    this._pEyeMat.emissiveIntensity = 2.4 + Math.sin(t * 7) * 1.0;
    this._pRingMat.opacity = 0.42 + 0.16 * (0.5 + 0.5 * Math.sin(t * 2.6));
  }

  // Highest tower roof covering (x,z), else 0. Broadphase cell lookup only.
  _roofAt(x, z) {
    let y = 0;
    const arr = this._grid.get((Math.floor(x / CELL) + 32) * 128 + (Math.floor(z / CELL) + 32));
    if (arr) for (let a = 0; a < arr.length; a++) {
      const c = this.colliders[arr[a]];
      if (x >= c.min.x && x <= c.max.x && z >= c.min.z && z <= c.max.z && c.max.y > y) y = c.max.y;
    }
    return y;
  }

  // Pulls a free pool slot and drops it on a seeded tower roof 50..130u from
  // the hero (fallback: behind the hero), aimed in at half speed.
  _spawnPursuer(heroPos) {
    let slot = null;
    for (let i = 0; i < this._pursuerPool.length; i++) {
      if (!this._pursuerPool[i].rec.active) { slot = this._pursuerPool[i]; break; }
    }
    if (!slot || !this.colliders.length) return;
    let c = null;
    for (let tries = 0; tries < 18; tries++) {
      const cand = this.colliders[(this._rngP() * this.colliders.length) | 0];
      const cx = (cand.min.x + cand.max.x) / 2, cz = (cand.min.z + cand.max.z) / 2;
      const dx = cx - heroPos.x, dz = cz - heroPos.z;
      const dd = dx * dx + dz * dz;
      if (dd > 50 * 50 && dd < 130 * 130) { c = cand; break; }
    }
    const rec = slot.rec, p = rec.pos;
    if (c) p.set((c.min.x + c.max.x) / 2, Math.min(c.max.y + 6, this.bounds.top - 8), (c.min.z + c.max.z) / 2);
    else p.set(heroPos.x, Math.min(heroPos.y + 14, this.bounds.top - 8), heroPos.z + 60);
    slot.vel.set(heroPos.x - p.x, heroPos.y - p.y, heroPos.z - p.z);
    const dl = slot.vel.length() || 1;
    slot.vel.multiplyScalar((PURSUER_SPEED * 0.5) / dl);
    slot.phase = this._rngP() * Math.PI * 2;
    slot.ttl = PURSUER_TTL + this._rngP() * 6;
    rec.id = this._pursuerId++;
    rec.state = "chase";
    rec.active = true;
    slot.mesh.visible = true;
    slot.ring.visible = true;
    this.pursuers.push(rec);
  }

  // SB-019: rain streaks fall and wrap in a fixed storm-quarter volume. All
  // state lives in typed arrays; matrices are written via shared temps.
  _updateRain(dt) {
    const R = this._rain, mesh = this._rainMesh;
    _s.set(1, 1, 1);
    for (let i = 0; i < RAIN_COUNT; i++) {
      let y = R.y[i] - R.spd[i] * dt;
      if (y < 0) y += 64;
      R.y[i] = y;
      _e.set(0, R.yaw[i], R.tilt[i]);
      _q.setFromEuler(_e);
      _m4.compose(_v1.set(R.x[i], y, R.z[i]), _q, _s);
      mesh.setMatrixAt(i, _m4);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  collideSphere(pos, radius, outNormal) {
    let hit = false;
    const n = outNormal || _v2;
    // tower AABBs (broadphase: only cells overlapping the sphere's XZ bounds)
    if (this._seen && this.colliders.length) {
      const qid = ++this._queryId;
      const x0 = Math.floor((pos.x - radius) / CELL), x1 = Math.floor((pos.x + radius) / CELL);
      const z0 = Math.floor((pos.z - radius) / CELL), z1 = Math.floor((pos.z + radius) / CELL);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const arr = this._grid.get((cx + 32) * 128 + (cz + 32));
        if (!arr) continue;
        for (let a = 0; a < arr.length; a++) {
          const idx = arr[a];
          if (this._seen[idx] === qid) continue;
          this._seen[idx] = qid;
          const c = this.colliders[idx];
          // quick reject outside expanded AABB
          if (pos.x < c.min.x - radius || pos.x > c.max.x + radius ||
              pos.y < c.min.y - radius || pos.y > c.max.y + radius ||
              pos.z < c.min.z - radius || pos.z > c.max.z + radius) continue;
          const qx = Math.max(c.min.x, Math.min(pos.x, c.max.x));
          const qy = Math.max(c.min.y, Math.min(pos.y, c.max.y));
          const qz = Math.max(c.min.z, Math.min(pos.z, c.max.z));
          const dx = pos.x - qx, dy = pos.y - qy, dz = pos.z - qz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > radius * radius) continue;
          hit = true;
          if (d2 > 1e-9) {
            const d = Math.sqrt(d2), push = (radius - d) / d;
            pos.x += dx * push; pos.y += dy * push; pos.z += dz * push;
            n.set(dx / d, dy / d, dz / d);
          } else {
            // centre inside the box: exit through the nearest face
            const dists = [
              pos.x - c.min.x, c.max.x - pos.x,
              pos.y - c.min.y, c.max.y - pos.y,
              pos.z - c.min.z, c.max.z - pos.z,
            ];
            let m = 0; for (let k = 1; k < 6; k++) if (dists[k] < dists[m]) m = k;
            if (m === 0) { pos.x = c.min.x - radius; n.set(-1, 0, 0); }
            else if (m === 1) { pos.x = c.max.x + radius; n.set(1, 0, 0); }
            else if (m === 2) { pos.y = c.min.y - radius; n.set(0, -1, 0); }
            else if (m === 3) { pos.y = c.max.y + radius; n.set(0, 1, 0); }
            else if (m === 4) { pos.z = c.min.z - radius; n.set(0, 0, -1); }
            else { pos.z = c.max.z + radius; n.set(0, 0, 1); }
          }
        }
      }
    }
    // ground plane y>=0
    if (pos.y < radius) { pos.y = radius; n.set(0, 1, 0); hit = true; }
    // playfield bounds (walls + ceiling; floor handled above)
    const b = this.bounds;
    if (pos.x < -b.x + radius) { pos.x = -b.x + radius; n.set(1, 0, 0); hit = true; }
    else if (pos.x > b.x - radius) { pos.x = b.x - radius; n.set(-1, 0, 0); hit = true; }
    if (pos.z < -b.z + radius) { pos.z = -b.z + radius; n.set(0, 0, 1); hit = true; }
    else if (pos.z > b.z - radius) { pos.z = b.z - radius; n.set(0, 0, -1); hit = true; }
    if (pos.y > b.top - radius) { pos.y = b.top - radius; n.set(0, -1, 0); hit = true; }
    return hit;
  }
}
