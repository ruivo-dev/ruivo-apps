// SB-003 owns this file. Contract: docs/skybound-design.md
//
// Seeded neon canyon city: 3 instanced tower silhouette families (box / hex /
// 4-gon; per-instance district tint since SB-029), canvas-texture street ground,
// a 16-ring elliptical core course (ring 1 is straight ahead of spawn, <3s at
// cruise speed) flowing into a 9-ring sunset segment and a 9-ring storm
// segment, pooled billboard/crate smashables, bobbing rescue drones, an
// instanced rain-streak field and pooled lightning hazards. collideSphere()
// resolves against tower AABBs via a 2-D XZ broadphase grid, the ground plane
// and bounds. onRing/onSmash/onRescue are fired from update() with taken=true
// already set, so main's own ring distance-check never double-fires.
// SB-016 District 2 (sunset rooftops): the outer west band (x < DISTRICT_X)
// gets warm-palette tower families, lower roofs, sparser/wider lots and a
// warm ground tint (SB-029: vertex colours on the single ground plane).
// The course inserts a district chain on the west side
// between core rings 13 and 14 (course indices 12 -> district -> 13): the
// southbound core flow turns south-west into an 8-ring low loop around the
// district (south->west->north->east into the sunset) and exits east back
// onto the core. Core rings are generated with the exact pre-SB-016 seeded
// sequence (spawn + first 2 rings identical); district points come from
// their own seeded stream, so reset(seed) stays fully deterministic.
// Towers are cleared off the whole ordered course polyline, so the
// core->district flow stays flyable at every seed.
// SB-019 storm quarter: the outer east band (x > STORM_X) gets violet/slate
// tower families (taller spires), a darker ground tint and a subtle
// instanced rain-streak field (fixed volume, zero-alloc update). The course
// inserts a 9-ring storm chain between core rings 5 and 6 (east point,
// northbound): a high 8-ring east ellipse plus an exit transit back onto the
// core, from its own seeded stream. Both district seams are altitude-clamped
// on district points only; the sunset clamp pass still starts at its v0.6.0
// anchor, so core ring positions are bit-identical to v0.6.0 for every seed.
// world.hazards (SB-019): read-only array of ACTIVE lightning hazard records,
// each { pos: THREE.Vector3 (strike point above a storm rooftop), radius:
// number (effect radius in world units), ttl: number (seconds remaining),
// armed: boolean (SB-045: false during the charge lead, true once the strike
// can hurt), id: number (unique per strike, monotonic) }. Records are pooled
// and pruned in update() once ttl <= 0; main may read it defensively as
// `world.hazards || []` and must not mutate the array or records. Strikes use
// their own seeded stream and only tick while the hero is in the east band;
// each record's pooled flash mesh + brief point light hide with it. The bolt
// ramps in for HAZARD_CHARGE seconds before `armed` flips, so damage always
// follows a visible telegraph.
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
// SB-029 environmental art v3 (redesign R1): the city is now depth-layered -
// near/mid towers stay instanced (3 silhouette families sharing one patched
// material each, district identity via per-instance tint/glow attributes) and
// a cheap unlit, fog-faded far silhouette band rings the playfield for
// parallax from altitude. Four seeded hero landmarks flow with the ring
// course: the spawn arch (concentric with ring 1), a megatower, a skybridge
// and a hovering titan sign - each merged into ONE vertex-coloured unlit mesh
// (one draw call, baked key light). Street detail v2: one baked avenue atlas
// (crosswalks, lane arrows, neon shopfront strips, manholes) on a single
// vertex-tinted ground plane (district hue comes from ground vertex colours,
// replacing the 3 ground planes + 2 feather strips), rooftop service kits and
// billboard frames on a fraction of towers, and lamp posts whose heads and
// ground light-pools share one atlas draw. world.atmosphere exposes per-
// district targets:
//   { fogColor: Color, fogDensity: 0..1, sunColor: Color,
//     district: "core"|"sunset"|"storm", fogNear, fogFar }
// updated IN PLACE every frame as the hero crosses bands (smooth 36u blend).
// SB-028 owns fog application and reads world.atmosphere defensively; this
// file never writes scene.fog in update - it only tints its own sky layers
// (clouds, sun sprite) and the far silhouette band from the same values.
// Tower, ground, landmark and prop meshes carry castShadow/receiveShadow
// flags for SB-028's sun shadow map.
// SB-034 Storm Warden boss: a giant hovering warden patrols a seeded arena in
// the storm quarter (centre BOSS_CX/BOSS_CZ = the storm ring-chain centre,
// BOSS_ARENA_R around it). Exposed contract:
//   world.boss = {
//     active: boolean      // encounter switch. The world flips it on the
//                          // arena enter/leave edges (hysteresis-free, one
//                          // edge each) and main may set it directly; while
//                          // active the Warden attacks, otherwise it only
//                          // patrols + animates.
//     pos: THREE.Vector3   // live Warden centre, reused every frame: read it,
//                          // never mutate it.
//     radius: number       // collision radius (8u) for main's hit tests.
//     hp01: number         // 0..1 health, READ-WRITE: main owns damage.
//     phase: number        // 1..3, advances (never regresses) when hp01
//                          // crosses 0.66 then 0.33; reset() rearms it.
//     telegraphs: []       // ACTIVE slam telegraphs only, each
//                          // { pos: Vector3 (ground/roof point, reused),
//                          //   radius: number (slam radius), ttl: number
//                          //   (seconds of charge left), kind: "ring"|"beam" }.
//                          // Pooled + swap-remove pruned in update(); never
//                          // keep a record across frames.
//   }
//   world.onBossEvent = (kind, data) => {}  // assigned by main. kinds:
//     "telegraph" (data = the telegraph record, fired as it spawns)
//     "slam"      (data = the record, fired once when its ttl hits 0; the
//                  record is parked right after, so read it synchronously)
//     "phase"     (data = world.boss, phase/hp01 already updated)
// Phases: 1 = enraged pursuit (slow), 2 = strike storm, 3 = desperate. The
// Warden hovers above every roof it can reach (never clips towers), orbits
// the megatower landmark, faces the hero, and its telegraphs land on the
// ground/roof under the hero. Everything is seeded from its own rng stream
// (the ring course and city layout draw sequence is untouched) and the
// per-frame update allocates nothing.
// SB-040 readability & course flow pass:
// - Corridor shaping: after the seeded course is assembled, shapeCourse()
//   projects every edge into [16, 30]u and every turn under 55deg (was a
//   measured 47..53u step / 63..72deg turn) with anchor springs keeping the
//   district loops in their x bands and the opening on the spawn axis. The
//   result is deterministic per seed (same seed -> bit-identical course and
//   colliders) and verified on 30 seeds.
// - Spawn funnel: rings 0..3 are authored as a Hermite funnel from the spawn
//   gate (start tangent = incoming flow, end tangent = storm entry), teaching
//   climb + steer before any pressure.
// - Path legibility: the next 3 untaken rings get an emissive + scale
//   hierarchy (each ring owns its material now; one hue per district) and an
//   instanced dashed guide ribbon flows through their gaps (1 draw call).
// - Corridor clearance: towers keep 9.5u (was 6.5) from the course line and
//   the megatower now sits at the storm arena centre instead of crowding the
//   storm loop.
// - Teaching beats: pursuit drones do not spawn until the player's first
//   smash; a storm gateway (1 merged mesh, 1 draw call) marks the boss arena
//   entry on the course.
// - Noise cut: one facade glow hue per district in a narrow brightness band,
//   dimmer far band and landmarks, dimmer tower emissive.
// Static city draw calls: 14 (was 12: ground, 3 tower families, far band, 4
// landmarks, kit/frame/lamp, guide ribbon, gateway).
// SB-045 encounter pacing (world half):
//   world.pacing = { stormFront, pair, bossGate } - set by main through
//   setPacing({ stormFront?, pair?, bossGate? }) at the run's pacing beats.
//   stormFront tightens the lightning cadence and widens the strike approach
//   band; pair makes each pursuit spawn drop two hunters on a shorter timer;
//   bossGate reveals the storm gateway + its beacon column and is required to
//   arm the Warden while the hero is inside the arena. Lightning arms only
//   after its charge lead (hazard.armed), so damage follows a visible
//   telegraph. world.boss.arena exposes { x, z, r } for main/harness
//   navigation. Nothing here is time-based: the world never guesses the run
//   clock, main owns the timeline.
// SB-050 comic-ink action world (R3 - user-chosen bold comic direction):
// - Art: flat bright paper palette (cream/rose/mint/indigo skyline), ink
//   window frames and rim shading, halftone dots on facades and the street
//   atlas, chunky climbable rooftop props (water tower/vent/antenna), comic
//   billboard bursts (POW!/SKY!/BAM!/ZAP!) with halftone fills, flat banded
//   sky with a halftone sun and paper-cut clouds.
// - Citizens (new API): world.citizens = pooled array of ACTIVE records,
//   each { pos: THREE.Vector3 (reused every frame: read it, never mutate it),
//   radius: number (rescue proximity), id: number (unique, monotonic),
//   state: "waiting" | "safe" }. world.onCitizen = (citizen) => {} is
//   assigned by main and fires ONCE when the hero flies within radius: the
//   record flips to "safe", waves for CITIZEN_SAFE_T seconds, is pruned, and
//   the pool respawns another on a rooftop near the course on a timer.
//   Bounded (<= CITIZEN_MAX active), zero-alloc update, deterministic per
//   seed (its own rng stream: the city/course draw sequence is untouched).
// - Quest marker (new API): world.setQuestTarget({ pos, kind } | null)
//   shows ONE floating comic bubble with a down arrow above the target and
//   hides it on null. kind: "citizen" | "drone" | "boss" | "ring" swaps the
//   icon/colour (unknown kinds fall back to "ring"); pos may be a Vector3 or
//   any {x,y,z} and is COPIED into a reused vector. Main owns quest logic.
// - Boss towers: world.bossTowers = 3 records { x, z, h, style } - tall,
//   distinct towers with beacon caps ringing the Warden arena. Visual only:
//   they add no colliders, so the course corridor and boss flight math are
//   untouched. Static city draw calls: 17 (SB-040's 14 + boss towers +
//   citizens + quest marker), still under the 18 budget.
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
const HAZARD_TTL = 1.05; // seconds a strike record (and its flash) lives
const HAZARD_CHARGE = 0.55; // SB-045: visible charge lead before a strike is armed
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

// ----- SB-034 Storm Warden boss tuning -----
// Arena sits on the storm ring-chain centre: the 9-ring storm loop circles it
// and the megatower landmark rises inside it, so the Warden orbits the tower
// ring instead of ever trying to hover above it.
const BOSS_CX = 125, BOSS_CZ = -135; // arena centre (storm band)
const BOSS_ARENA_R = 60; // arena radius: engagement edge + telegraph clamp
const BOSS_RADIUS = 8; // exposed collision radius (body + inner rings)
const BOSS_PATROL = 46; // orbit radius of the patrol ring around the centre
const BOSS_TELE_MAX = 6; // pooled slam telegraphs (ring decal + beam column)
// Phase table, index 1..3 (see the header contract):
//   1 enraged pursuit (slow) / 2 strike storm / 3 desperate
const BOSS_SPEED = [0, 5, 9, 13]; // patrol/pursuit steering speed (u/s)
const BOSS_CHASE = [0, 0.22, 0.45, 0.7]; // how hard the orbit target leans at the hero
const BOSS_INTERVAL = [0, 4.6, 3.1, 1.9]; // seconds between slam volleys
const BOSS_CHARGE = [0, 1.5, 1.15, 0.85]; // telegraph charge time before the slam
const BOSS_SLAM_R = [0, 7, 8.5, 10]; // slam radius exposed on the telegraph
const BOSS_VOLLEY = [0, 1, 2, 3]; // telegraphs per volley (phase 1..3)

// ----- SB-029 environment v3 tuning -----
const TOWER_CAP = 256; // preallocated instances per tower silhouette family
const FAR_COUNT = 96; // far silhouette band instances (1 draw call, 2 rows)
const FAR_RADIUS = 285; // band base radius from the course centre
const FAR_SPREAD = 85; // + up to this much radius
const KIT_MAX = 200; // pooled rooftop service kits (AC/antenna)
const FRAME_MAX = 90; // pooled rooftop billboard frames
const LAMP_MAX = 150; // pooled street lamps (post + head + light pool)
const COURSE_CX = 0, COURSE_CZ = -95; // ring-course centre (landmark/depth math)
const ATM_BLEND = 36; // world-unit half-width of the district atmosphere blend
const DISTRICT_EDGE = 74; // ground texture seam x of the old district overlays

// ----- SB-040 readability & course flow tuning -----
// Corridor shaping: every ring-to-ring edge and every heading change is
// bounded so the flight line is always steerable at cruise. The solver also
// keeps a floor between rings so the loop never collapses into a knot.
const MAX_STEP = 30; // max 3D ring-to-ring distance (u)
const MAX_TURN = 55 * Math.PI / 180; // max heading change at a ring
const MIN_STEP = 16; // solver floor: rings never bunch up
const SHAPE_ITERS = 900; // relaxation iterations (reset-time only)
const CORRIDOR_CLEAR = 9.5; // tower margin from the course line (was 6.5)
const FUNNEL_RINGS = 4; // spawn funnel: rings 0..3 are authored, ring 4 is the exit
// Next-3 ring hierarchy: emissive multiplier + scale for "ahead" distance 0..3+.
const RING_ROLE_EMI = [1.5, 1.1, 0.85, 0.62]; // next / +1 / +2 / everything else
const RING_ROLE_SCALE = [1.18, 1.08, 1.0, 0.9];
const GUIDE_SEGMENTS = 3; // guide ribbon spans the next 3 ring gaps
const GUIDE_PER_SEG = 8; // dashes per gap (3 x 8 = 24 instances, 1 draw call)
const GUIDE_COUNT = GUIDE_SEGMENTS * GUIDE_PER_SEG;

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _c1 = new THREE.Color();
const _cMid = new THREE.Color(0xaab4d0); // cool paper haze for the mid-layer towers

// ----- SB-050 comic-ink tuning -----
// Flat "construction paper" skyline: each district draws from this palette and
// the facade atlas supplies the ink linework on top.
const PAPER_CREAM = 0xffeeb4, PAPER_ROSE = 0xffbfd0, PAPER_MINT = 0xb4efd7, PAPER_INDIGO = 0xbfc7ff;
const DISTRICT_PAPER = [
  [PAPER_CREAM, PAPER_ROSE],   // core
  [PAPER_ROSE, PAPER_CREAM],   // sunset
  [PAPER_INDIGO, PAPER_MINT],  // storm
];
// One lit-window hue per district keeps the comic page calm while the paper
// walls carry the district identity.
const DISTRICT_GLOW = [0xffd166, 0xff8a5c, 0x9bf6ff];

// ---------- canvas textures (procedural, no assets) ----------

// SB-029: facade ATLAS - 2x2 variants per silhouette in one 256x512 canvas.
// The tower shader offsets UVs per instance (aSeed), so 3 materials cover 12
// distinct window patterns: no repeated facade across the city, same 3 draw
// calls. Windows are baked near-white; district colour comes from aGlow.
// SB-050 comic facade: flat paper wall, chunky ink window frames, flat lit
// panes, a halftone shadow rising from the street and awning-striped shops.
// Windows are baked near-white in the emissive map; district colour comes
// from aGlow (the tower shader patches the material).
function drawFacade(m, e, seed, base, litColors, ox, oy) {
  const W = 128, H = 256, COLS = 4, ROWS = 9;
  const rng = mulberry32(seed);
  m.save(); m.translate(ox, oy);
  e.save(); e.translate(ox, oy);
  m.fillStyle = base; m.fillRect(0, 0, W, H);
  e.fillStyle = "#000"; e.fillRect(0, 0, W, H);
  const cw = W / COLS, ch = H / ROWS;
  // halftone shadow: dots grow toward the street
  m.fillStyle = "rgba(27,27,42,0.42)";
  for (let y = H * 0.52; y < H; y += 5) {
    const k = (y - H * 0.52) / (H * 0.48);
    for (let x = ((y / 5) & 1) * 3; x < W; x += 6) {
      m.beginPath(); m.arc(x, y, 0.6 + k * 1.5, 0, Math.PI * 2); m.fill();
    }
  }
  for (let y = 0; y < ROWS; y++) {
    m.fillStyle = "rgba(27,27,42,0.20)"; m.fillRect(0, y * ch, W, 1.5); // floor line
    for (let x = 0; x < COLS; x++) {
      const px = x * cw + 6, py = y * ch + 5, pw = cw - 12, ph = ch - 10;
      if (pw < 4 || ph < 4) continue;
      const lit = rng();
      m.fillStyle = "#1b1b2a";
      m.fillRect(px - 2, py - 2, pw + 4, ph + 4); // ink frame
      if (lit < 0.36) {
        const c = litColors[(rng() * litColors.length) | 0];
        m.fillStyle = c; m.fillRect(px, py, pw, ph);
        e.fillStyle = c; e.fillRect(px, py, pw, ph);
        m.fillStyle = "rgba(27,27,42,0.22)"; // blind slats
        for (let sy = py + 2; sy < py + ph; sy += 4) m.fillRect(px, sy, pw, 1);
      } else {
        m.fillStyle = "#4a5875"; m.fillRect(px, py, pw, ph);
        m.fillStyle = "rgba(255,255,255,0.24)"; m.fillRect(px, py, pw, 2); // sky glint
      }
    }
  }
  // ink parapet + corner posts
  m.fillStyle = "#1b1b2a";
  m.fillRect(0, 0, W, 5);
  m.fillRect(0, 0, 3, H); m.fillRect(W - 3, 0, 3, H);
  // ground floor: big comic shopfronts with striped awnings
  const gy = H - ch * 1.6;
  m.fillStyle = "#1b1b2a"; m.fillRect(0, gy - 2, W, 2);
  for (let x = 0; x < COLS; x++) {
    const px = x * cw + 3, pw = cw - 6;
    const c = litColors[(rng() * litColors.length) | 0];
    m.fillStyle = c; m.fillRect(px, gy + 3, pw, ch * 1.6 - 6);
    e.fillStyle = c; e.fillRect(px, gy + 3, pw, ch * 1.6 - 6);
    m.fillStyle = "#1b1b2a";
    for (let s = 0; s < 5; s++) m.fillRect(px + s * (pw / 5), gy - 6, pw / 10, 6); // awning stripes
    m.fillRect(px + pw / 2 - 0.75, gy + 3, 1.5, ch * 1.6 - 6); // mullion
  }
  m.restore(); e.restore();
}

function makeFacade(seed, base, litColors) {
  const W = 256, H = 512, TW = 128, TH = 256;
  const mapC = document.createElement("canvas"); mapC.width = W; mapC.height = H;
  const emiC = document.createElement("canvas"); emiC.width = W; emiC.height = H;
  const m = mapC.getContext("2d"), e = emiC.getContext("2d");
  m.fillStyle = base; m.fillRect(0, 0, W, H);
  for (let k = 0; k < 4; k++) {
    drawFacade(m, e, seed + k * 7919, base, litColors, (k % 2) * TW, (k >> 1) * TH);
  }
  const map = new THREE.CanvasTexture(mapC); map.colorSpace = THREE.SRGBColorSpace;
  const emissiveMap = new THREE.CanvasTexture(emiC); emissiveMap.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  return { map, emissiveMap };
}

function makeGroundTexture() {
  // SB-050 comic street atlas: warm paper asphalt, pastel block roofs with fat
  // ink outlines, black zebra crosswalks, flat shopfront strips and a coarse
  // halftone that thickens away from the intersection. One neutral tile (30u
  // of world at repeat 18); district hue still comes from ground vertex
  // colours, so the same page serves core, sunset and storm.
  const S = 512, BLOCK = 190;
  const c = document.createElement("canvas"); c.width = S; c.height = S;
  const g = c.getContext("2d");
  const rng = mulberry32(0x9ee7);
  // paper streets + ink grit
  g.fillStyle = "#efe5cd"; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rng() < 0.5 ? "rgba(27,27,42,0.05)" : "rgba(255,255,255,0.25)";
    g.fillRect(rng() * S, rng() * S, 1 + rng() * 3, 1 + rng() * 2);
  }
  const blockPal = ["#ffd9e0", "#d6f5e4", "#d9dcff", "#fff3d6"];
  const shops = ["#ff4d6d", "#ffb703", "#00b4d8", "#7ae582", "#ff7ad9"];
  let corner = 0;
  const drawBlock = (cx, cy, sx, sy) => {
    const pal = blockPal[corner++ % blockPal.length];
    g.save(); g.translate(cx, cy); g.scale(sx, sy);
    g.fillStyle = "#f7efdd"; g.fillRect(0, 0, BLOCK, BLOCK); // sidewalk paper
    g.fillStyle = pal; g.fillRect(14, 14, BLOCK - 28, BLOCK - 28); // building slab
    g.strokeStyle = "#1b1b2a"; g.lineWidth = 5; g.strokeRect(14, 14, BLOCK - 28, BLOCK - 28);
    // rooftop clutter: tiny comic boxes with ink outlines
    for (let i = 0; i < 8; i++) {
      const x = 30 + rng() * (BLOCK - 70), y = 30 + rng() * (BLOCK - 70);
      const w = 10 + rng() * 22, h = 8 + rng() * 16;
      g.fillStyle = rng() < 0.5 ? "rgba(255,255,255,0.6)" : "rgba(27,27,42,0.14)";
      g.fillRect(x, y, w, h);
      g.strokeStyle = "#1b1b2a"; g.lineWidth = 2; g.strokeRect(x, y, w, h);
    }
    // halftone shadow along the street-facing edges
    g.fillStyle = "rgba(27,27,42,0.55)";
    for (let x = 18; x < BLOCK - 14; x += 7) {
      const k = 1 - x / BLOCK;
      if (k < 0.12) continue;
      for (let r = 0; r < 4; r++) { g.beginPath(); g.arc(x, BLOCK - 8 - r * 5, 1.1 + k * 1.5, 0, 7); g.fill(); }
    }
    // shopfront strip facing the streets (bottom + right)
    for (let x = 10; x < BLOCK - 14; x += 20 + ((rng() * 16) | 0)) {
      const w = 12 + rng() * 12;
      g.fillStyle = shops[(rng() * shops.length) | 0];
      g.fillRect(x, BLOCK - 16, w, 10);
      g.strokeStyle = "#1b1b2a"; g.lineWidth = 2; g.strokeRect(x, BLOCK - 16, w, 10);
    }
    for (let y = 10; y < BLOCK - 14; y += 20 + ((rng() * 16) | 0)) {
      const h = 12 + rng() * 12;
      g.fillStyle = shops[(rng() * shops.length) | 0];
      g.fillRect(BLOCK - 16, y, 10, h);
      g.strokeStyle = "#1b1b2a"; g.lineWidth = 2; g.strokeRect(BLOCK - 16, y, 10, h);
    }
    g.restore();
  };
  drawBlock(0, 0, 1, 1);
  drawBlock(S, 0, -1, 1);
  drawBlock(0, S, 1, -1);
  drawBlock(S, S, -1, -1);
  // fat ink crosswalks at the four sides of the central intersection
  g.fillStyle = "#1b1b2a";
  for (let y = 196; y < 316; y += 18) { g.fillRect(146, y, 40, 9); g.fillRect(326, y, 40, 9); }
  for (let x = 196; x < 316; x += 18) { g.fillRect(x, 146, 9, 40); g.fillRect(x, 326, 9, 40); }
  // centre-line dashes
  for (let x = 0; x < S; x += 30) { if (x < 186 || x > 326) g.fillRect(x, 253, 16, 5); }
  for (let y = 0; y < S; y += 30) { if (y < 186 || y > 326) g.fillRect(253, y, 5, 16); }
  // lane arrows into the intersection
  const arrow = (x, y, ang) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = "#1b1b2a";
    g.fillRect(-14, -3, 22, 6);
    g.beginPath(); g.moveTo(8, -8); g.lineTo(20, 0); g.lineTo(8, 8); g.closePath(); g.fill();
    g.restore();
  };
  arrow(108, 288, 0); arrow(404, 224, Math.PI); arrow(224, 108, Math.PI / 2); arrow(288, 404, -Math.PI / 2);
  // manholes + drain grates
  for (const [mx, my] of [[110, 226], [402, 292], [270, 108], [236, 406]]) {
    g.fillStyle = "#1b1b2a"; g.beginPath(); g.arc(mx, my, 7, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(255,255,255,0.35)"; g.lineWidth = 1.5; g.stroke();
  }
  g.fillStyle = "rgba(27,27,42,0.8)";
  for (const [mx, my, w, h] of [[192, 90, 8, 22], [312, 410, 8, 22], [90, 318, 22, 8], [412, 196, 22, 8]]) g.fillRect(mx, my, w, h);
  // coarse halftone in the streets, thickest away from the intersection
  g.fillStyle = "rgba(27,27,42,0.34)";
  for (let y = 4; y < S; y += 9) for (let x = 4; x < S; x += 9) {
    const inStreet = x < 146 || x > 366 || y < 146 || y > 366;
    if (!inStreet) continue;
    const d = Math.hypot(x - 256, y - 256) / 362;
    if (d < 0.38) continue;
    const r = Math.min(2.6, (d - 0.38) * 4.6);
    if (r > 0.35) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  tex.anisotropy = 8;
  return tex;
}

// SB-050: jagged comic bolt for the pooled lightning flash meshes - fat warm
// halo, saturated yellow body, hot white core (additive, so no ink outline).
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
  stroke(20, "rgba(255,190,60,0.22)", pts);
  stroke(9, "rgba(255,214,90,0.75)", pts);
  stroke(4.2, "rgba(255,250,220,0.98)", pts);
  const mid = pts[4];
  const fork = [[mid[0], mid[1]], [mid[0] + 16, mid[1] + 22], [mid[0] + 8, mid[1] + 44]];
  stroke(6, "rgba(255,200,70,0.5)", fork);
  stroke(2.0, "rgba(255,252,230,0.92)", fork);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// SB-050: comic billboard art. Four flat burst panels share one drawing
// routine: paper field, coarse halftone, fat ink burst outline, white inner
// flash and a chunky action word with an offset ink shadow.
function burstPath(g, cx, cy, spikes, r0, r1, rot) {
  g.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const a = rot + (i / (spikes * 2)) * Math.PI * 2;
    const r = i % 2 ? r0 : r1;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath();
}

function makeBillboardArt(word, bg, burstCol, textCol, seed) {
  const W = 256, H = 144;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const rng = mulberry32(seed);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // halftone field
  g.fillStyle = "rgba(27,27,42,0.30)";
  for (let y = 5; y < H; y += 7) for (let x = (y % 14 ? 3 : 6); x < W; x += 8) {
    if (rng() < 0.12) continue;
    g.beginPath(); g.arc(x, y, 1.0 + rng() * 0.8, 0, 7); g.fill();
  }
  const rot = -0.3 + rng() * 0.6;
  // ink burst, colour burst, white flash
  burstPath(g, 128, 72, 12, 34, 78, rot);
  g.fillStyle = "#1b1b2a"; g.fill();
  burstPath(g, 128, 72, 12, 28, 68, rot);
  g.fillStyle = burstCol; g.fill();
  burstPath(g, 128, 72, 10, 16, 42, rot + 0.12);
  g.fillStyle = "rgba(255,255,255,0.55)"; g.fill();
  // word with an offset ink shadow
  g.font = "900 42px system-ui, sans-serif"; g.textAlign = "center";
  g.fillStyle = "#1b1b2a"; g.fillText(word, 132, 88);
  g.fillStyle = textCol; g.fillText(word, 128, 84);
  // panel border + corner tag
  g.strokeStyle = "#1b1b2a"; g.lineWidth = 8; g.strokeRect(4, 4, W - 8, H - 8);
  g.fillStyle = "#fff8e8"; g.font = "800 11px system-ui, sans-serif";
  g.fillText("SKYBOUND CITY", 128, 132);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBillboardTextures() {
  return [
    makeBillboardArt("POW!", "#ffd9e0", "#ffce3d", "#ff3d6e", 0xb11),
    makeBillboardArt("SKY!", "#d6f5e4", "#4cc9f0", "#ffffff", 0xb22),
    makeBillboardArt("BAM!", "#d9dcff", "#ff7ad9", "#ffffff", 0xb33),
    makeBillboardArt("ZAP!", "#fff3d6", "#7ae582", "#1b6e3a", 0xb44),
  ];
}

// SB-050: one comic speech bubble per quest kind. Drawn once at boot (4 small
// canvases), swapped on the single marker sprite - no per-call allocation.
const QUEST_SPEC = {
  citizen: { fill: "#ffe3ef", accent: "#ff4d8d", label: "HELP" },
  drone: { fill: "#dcffe9", accent: "#16c47f", label: "DRONE" },
  boss: { fill: "#e8dcff", accent: "#7c3aed", label: "BOSS" },
  ring: { fill: "#dcf7ff", accent: "#0ea5c6", label: "GO" },
};

function makeQuestTexture(kind) {
  const S = 256;
  const c = document.createElement("canvas"); c.width = S; c.height = S;
  const g = c.getContext("2d");
  const spec = QUEST_SPEC[kind];
  // bubble: fat paper ellipse with a heavy ink outline + down arrow tail
  g.save(); g.translate(128, 104);
  g.beginPath(); g.ellipse(0, 0, 92, 70, 0, 0, Math.PI * 2);
  g.fillStyle = "#1b1b2a"; g.fill();
  g.beginPath(); g.ellipse(0, 0, 84, 62, 0, 0, Math.PI * 2);
  g.fillStyle = spec.fill; g.fill();
  g.beginPath(); g.moveTo(-20, 50); g.lineTo(0, 94); g.lineTo(22, 48); g.closePath();
  g.fillStyle = "#1b1b2a"; g.fill();
  g.beginPath(); g.moveTo(-13, 52); g.lineTo(0, 82); g.lineTo(15, 50); g.closePath();
  g.fillStyle = spec.fill; g.fill();
  g.restore();
  // halftone corner inside the bubble
  g.fillStyle = "rgba(27,27,42,0.20)";
  for (let y = 48; y < 100; y += 8) for (let x = 44; x < 92 + (100 - y); x += 8) {
    g.beginPath(); g.arc(x, y, 1.6, 0, 7); g.fill();
  }
  // icon per kind
  g.fillStyle = spec.accent; g.strokeStyle = "#1b1b2a"; g.lineWidth = 6;
  if (kind === "citizen") {
    g.beginPath(); g.moveTo(0, 22); g.bezierCurveTo(-28, -2, -17, -30, 0, -15);
    g.bezierCurveTo(17, -30, 28, -2, 0, 22); g.fill(); g.stroke();
  } else if (kind === "drone") {
    g.beginPath(); g.ellipse(0, 2, 18, 11, 0, 0, 7); g.fill(); g.stroke();
    g.lineWidth = 8; g.beginPath(); g.moveTo(-26, -12); g.lineTo(26, -12); g.stroke();
    g.beginPath(); g.arc(-22, -12, 8, 0, 7); g.arc(22, -12, 8, 0, 7); g.fill();
  } else if (kind === "boss") {
    g.beginPath(); g.moveTo(-24, 2); g.quadraticCurveTo(0, -22, 24, 2); g.quadraticCurveTo(0, 26, -24, 2);
    g.fill(); g.stroke();
    g.fillStyle = "#1b1b2a"; g.beginPath(); g.arc(0, 2, 7, 0, 7); g.fill();
  } else {
    g.lineWidth = 10; g.beginPath(); g.arc(0, 2, 20, 0, 7); g.stroke();
    g.lineWidth = 5; g.beginPath(); g.arc(0, 2, 10, 0, 7); g.stroke();
  }
  // label
  g.fillStyle = "#1b1b2a"; g.font = "900 22px system-ui, sans-serif"; g.textAlign = "center";
  g.fillText(spec.label, 128, 150);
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
const SKY_HORIZON = 0xf2e3c8; // warm paper horizon (also the fog colour)
const _sunDir = new THREE.Vector3(-0.38, 0.31, -1).normalize(); // ahead-left-up from spawn (course faces -Z)

function makeSkyTexture() {
  // SB-050 comic sky: hard-edged flat bands from an indigo zenith through sky
  // blue and pale mint into the cream horizon (the equator row is exactly
  // SKY_HORIZON, so fogged geometry melts into it). Canvas rows are uniform
  // across x, so neither the longitude wrap nor the pole pinch can show a
  // seam: top/bottom rows are solid colours.
  const W = 128, H = 512;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, H);
  const bands = [
    [0.00, "#3f7fd0"], [0.20, "#3f7fd0"],
    [0.20, "#63a6e2"], [0.34, "#63a6e2"],
    [0.34, "#8fd0e8"], [0.42, "#8fd0e8"],
    [0.42, "#c2ece8"], [0.455, "#c2ece8"],
    [0.455, "#efe2c6"], [0.50, "#f2e3c8"],   // horizon equator == SKY_HORIZON
    [0.50, "#f0e0c2"], [0.62, "#eddec0"],
    [0.62, "#e9d9ba"], [1.00, "#e2d2b2"],    // nadir pole (below the ground plane)
  ];
  for (const [t, col] of bands) grad.addColorStop(t, col);
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeGlowTexture() {
  // SB-050 comic sun: a solid warm core inside a chunky halftone corona -
  // flat dots shrinking outward, no soft blur. Shared by the big halo sprite
  // and the small core sprite, so it reads at both sizes.
  const S = 256;
  const c = document.createElement("canvas"); c.width = S; c.height = S;
  const g = c.getContext("2d");
  const cx = S / 2, cy = S / 2;
  const dots = (r0, r1, step, maxR, color) => {
    g.fillStyle = color;
    for (let y = -S / 2; y < S / 2; y += step) for (let x = -S / 2; x < S / 2; x += step) {
      const d = Math.hypot(x + step / 2, y + step / 2);
      if (d < r0 || d > r1) continue;
      const k = 1 - (d - r0) / (r1 - r0);
      const r = maxR * Math.sqrt(k);
      if (r < 0.4) continue;
      g.beginPath(); g.arc(cx + x + step / 2, cy + y + step / 2, r, 0, Math.PI * 2); g.fill();
    }
  };
  dots(38, 104, 7, 4.6, "rgba(255,232,150,0.95)");
  dots(88, 126, 7, 4.0, "rgba(255,205,120,0.7)");
  g.fillStyle = "#fff6cf"; g.beginPath(); g.arc(cx, cy, 50, 0, Math.PI * 2); g.fill();
  g.fillStyle = "rgba(255,226,120,0.9)"; g.beginPath(); g.arc(cx, cy, 40, 0, Math.PI * 2); g.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCloudTexture() {
  // SB-050 paper-cut clouds: hard-edged flat puffs (no blur) with a flat cool
  // underside, so they read as cut paper against the banded sky. Puffs are
  // drawn at x-W/x/x+W and the texture repeats 3x around the dome, so the
  // longitude wrap is seamless; a final destination-in vertical mask melts
  // the band out before the horizon and leaves both poles transparent.
  const W = 1024, H = 512;
  const rng = mulberry32(0xc10d5);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const puff = (x, y, r, a, col) => {
    for (const ox of [-W, 0, W]) {
      g.save(); g.translate(x + ox, y); g.scale(1, 0.42);
      g.fillStyle = col || `rgba(255,252,246,${a})`;
      g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  };
  for (let i = 0; i < 30; i++) {
    const cx = rng() * W;
    const cy = 118 + rng() * 74; // canvas y for ~21-47 deg elevation
    const n = 5 + ((rng() * 4) | 0);
    for (let j = 0; j < n; j++) puff(cx + (rng() - 0.5) * 150, cy + (rng() - 0.5) * 18, 24 + rng() * 42, 0.55 + rng() * 0.3);
    for (let j = 0; j < 3; j++) puff(cx + (rng() - 0.5) * 110, cy + 12, 20 + rng() * 26, 0, "rgba(130,150,200,0.18)");
  }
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
  g.fillStyle = "#f2a03d"; g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#ffc46b"; g.fillRect(9, 9, 110, 110);
  g.strokeStyle = "#1b1b2a"; g.lineWidth = 9; g.strokeRect(5, 5, 118, 118);
  g.beginPath(); g.moveTo(14, 14); g.lineTo(114, 114); g.moveTo(114, 14); g.lineTo(14, 114);
  g.lineWidth = 8; g.stroke();
  g.fillStyle = "#fff8e8"; g.beginPath(); g.arc(64, 64, 17, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#1b1b2a"; g.lineWidth = 4; g.stroke();
  g.fillStyle = "#1b1b2a"; g.font = "900 24px system-ui, sans-serif"; g.textAlign = "center";
  g.fillText("!", 64, 73);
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

function smooth01(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// SB-040: corridor shaping. Constraint relaxation over the ordered course:
// project every edge into [MIN_STEP, MAX_STEP] and every vertex turn under
// MAX_TURN, then pull each point back toward its seeded anchor so the district
// loops stay in their bands and the opening stays where spawn expects it.
// Mutates the Vector3s in place - all downstream placement (landmarks, towers,
// pickups, boss arena entry) reads the shaped set. Reset-time only, no alloc in
// the frame loop (the typed scratch arrays are created per reset like _seen).
function shapeCourse(pts, anchorK, mobility) {
  const n = pts.length;
  // Aim just inside the acceptance bounds so floating point can never report
  // 30.0000001u / 55.0000001deg on a passing seed.
  const STEP_LIM = MAX_STEP - 0.2, TURN_LIM = MAX_TURN - 0.5 * Math.PI / 180;
  const ax = new Float32Array(n), ay = new Float32Array(n), az = new Float32Array(n);
  for (let i = 0; i < n; i++) { ax[i] = pts[i].x; ay[i] = pts[i].y; az[i] = pts[i].z; }
  const mob = new Float32Array(n).fill(1);
  if (mobility) for (const [i, m] of mobility) mob[i] = m;
  const anK = new Float32Array(n).fill(0.012);
  if (anchorK) for (const [i, k] of anchorK) anK[i] = k;
  // One relaxation sweep: project edges into [MIN_STEP, MAX_STEP], project
  // turns under MAX_TURN, then (optional) pull back toward the seeded anchors.
  const sweep = (anchorScale) => {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = pts[i], b = pts[j];
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const len = Math.hypot(dx, dy, dz) || 1e-6;
      const target = len > STEP_LIM ? STEP_LIM : len < MIN_STEP ? MIN_STEP : 0;
      if (!target) continue;
      const wsum = mob[i] + mob[j] || 1;
      const ka = (len - target) * (mob[i] / wsum), kb = (len - target) * (mob[j] / wsum);
      const ux = dx / len, uy = dy / len, uz = dz / len;
      a.x += ux * ka; a.y += uy * ka; a.z += uz * ka;
      b.x -= ux * kb; b.y -= uy * kb; b.z -= uz * kb;
    }
    for (let i = 0; i < n; i++) {
      const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
      const vx = c.x - b.x, vy = c.y - b.y, vz = c.z - b.z;
      const ul = Math.hypot(ux, uy, uz) || 1e-6, vl = Math.hypot(vx, vy, vz) || 1e-6;
      const dot = Math.max(-1, Math.min(1, (ux * vx + uy * vy + uz * vz) / (ul * vl)));
      const ang = Math.acos(dot);
      if (ang <= TURN_LIM) continue;
      const k = 0.75 * (1 - TURN_LIM / ang) * mob[i];
      b.x += ((a.x + c.x) / 2 - b.x) * k;
      b.y += ((a.y + c.y) / 2 - b.y) * k;
      b.z += ((a.z + c.z) / 2 - b.z) * k;
    }
    if (anchorScale <= 0) return;
    for (let i = 0; i < n; i++) {
      const k = anK[i] * anchorScale, p = pts[i];
      p.x += (ax[i] - p.x) * k;
      p.y += (ay[i] - p.y) * k;
      p.z += (az[i] - p.z) * k;
    }
  };
  // Phase A: anchored relaxation (the seed keeps its shape).
  for (let iter = 0; iter < SHAPE_ITERS; iter++) sweep(1);
  // Altitude clamp, then Phase B: pure constraint projection so the hard
  // bounds (step/turn) win over the anchor springs at the end.
  for (let i = 0; i < n; i++) pts[i].y = Math.max(9, Math.min(56, pts[i].y));
  for (let iter = 0; iter < 220; iter++) sweep(0);
}

// Per-instance tower tint: the standard material's diffuse is multiplied by
// aTint and its facade emissive map by aGlow (attributes written on reset).
// Keeps 3 materials for the whole city while districts keep their own window
// colour - the reason 9 tower families could collapse to 3 draw calls.
function patchTowerMaterial(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aTint;\nattribute vec3 aGlow;\nattribute vec2 aSeed;\nvarying vec3 vTint;\nvarying vec3 vGlow;\nvarying float vUp;")
      .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nvUp = objectNormal.y; // instances only yaw: object +Y == world up")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTint = aTint;\nvGlow = aGlow;")
      // pick one of the 4 facade atlas variants per instance
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvMapUv = vMapUv * 0.5 + aSeed;\nvEmissiveMapUv = vEmissiveMapUv * 0.5 + aSeed;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTint;\nvarying vec3 vGlow;\nvarying float vUp;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= vTint;\nif ( vUp > 0.9 ) diffuseColor.rgb = vec3( 0.05, 0.05, 0.08 ); // ink roof cap")
      // SB-050 ink rim: silhouette edges burn to ink so every tower reads as a
      // drawn panel against the paper sky (one fresnel term, no extra pass).
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nfloat sbRim = 1.0 - abs( dot( normalize( normal ), normalize( vViewPosition ) ) );\ndiffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.05, 0.05, 0.085 ), smoothstep( 0.62, 0.92, sbRim ) * 0.95 );")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vGlow * step( vUp, 0.9 );");
  };
  mat.customProgramCacheKey = () => "sbTowerTint";
}

// District hue on the single ground plane: warm west band, violet east band,
// blended over 36u and darkened toward the playfield rim. Multiplied with the
// neutral street atlas, so one texture serves every district.
function tintGround(geo) {
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getY(i); // plane local y == world -z
    const warm = smooth01(DISTRICT_EDGE - 18, DISTRICT_EDGE + 18, -x);
    const storm = smooth01(DISTRICT_EDGE - 18, DISTRICT_EDGE + 18, x);
    const edge = 1 - 0.3 * smooth01(130, 270, Math.hypot(x, z));
    let r = 1, g = 1, b = 1;
    r += (1.0 - r) * warm; g += (0.85 - g) * warm; b += (0.72 - b) * warm;
    r += (0.80 - r) * storm; g += (0.78 - g) * storm; b += (1.0 - b) * storm;
    col[i * 3] = r * edge; col[i * 3 + 1] = g * edge; col[i * 3 + 2] = b * edge;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
}

// SB-029: box towers are a two-tier silhouette (shaft + set-back crown) in
// ONE unit geometry, so every box tower reads as a built tower instead of a
// single extrusion without costing another draw call.
function makeBoxTowerGeo() {
  const a = new THREE.BoxGeometry(1, 0.84, 1); a.translate(0, 0.42, 0);
  const b = new THREE.BoxGeometry(0.68, 0.16, 0.68); b.translate(0, 0.92, 0);
  return mergeGeos([shadeGeo(a, 0xffffff, { emissive: true }), shadeGeo(b, 0xffffff, { emissive: true })]);
}

// ---------- SB-029 merged vertex-coloured hero geometry ----------
// Landmarks and street props are built ONCE at boot from primitives, with a
// stylised key light baked into their vertex colours, then merged into a
// single geometry so each landmark costs exactly one draw call. Unlit on
// purpose: at skyline distance baked shading reads better than real lights
// and costs nothing per frame.
const _lm = new THREE.Matrix4();
const _lq = new THREE.Quaternion();
const _le = new THREE.Euler();
const _lp = new THREE.Vector3();
const _ls = new THREE.Vector3();
const _shadeSun = new THREE.Vector3(-0.38, 0.31, -1).normalize();
const _shadeC = new THREE.Color();

function shadeGeo(g, colorHex, opt = {}) {
  const p = g.attributes.position, n = g.attributes.normal;
  const c = new Float32Array(p.count * 3);
  _shadeC.setHex(colorHex);
  const em = !!opt.emissive;
  const amb = opt.ambient ?? 0.42, keyK = opt.key ?? 0.58, skyK = opt.sky ?? 0.16;
  const gain = opt.gain ?? 1; // SB-050: >1 lets beacon caps bloom through the post bright pass
  for (let i = 0; i < p.count; i++) {
    let k = 1;
    if (!em) {
      const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
      const key = Math.max(0, nx * _shadeSun.x + ny * _shadeSun.y + nz * _shadeSun.z);
      k = amb + key * keyK + Math.max(0, ny) * skyK;
    }
    c[i * 3] = _shadeC.r * k * gain; c[i * 3 + 1] = _shadeC.g * k * gain; c[i * 3 + 2] = _shadeC.b * k * gain;
  }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}

// Transform one primitive into the landmark's local space and paint it.
function part(geo, colorHex, o = {}) {
  _le.set(o.rx || 0, o.ry || 0, o.rz || 0);
  _lq.setFromEuler(_le);
  _lm.compose(_lp.set(o.x || 0, o.y || 0, o.z || 0), _lq, _ls.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1));
  geo.applyMatrix4(_lm);
  return shadeGeo(geo, colorHex, o);
}
const box = (w, h, d, color, o) => part(new THREE.BoxGeometry(w, h, d), color, o);
const cyl = (rt, rb, h, seg, color, o) => part(new THREE.CylinderGeometry(rt, rb, h, seg), color, o);
const torus = (r, tube, rs, ts, color, o) => part(new THREE.TorusGeometry(r, tube, rs, ts), color, o);
const sph = (r, seg, color, o) => part(new THREE.SphereGeometry(r, seg, Math.max(4, seg >> 1)), color, o);

function remapUV(g, u0, v0, u1, v1) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return g;
}

// Merge painted primitives into one geometry (position/normal/color, plus uv
// when every part has it). Indexed inputs are expanded first.
function mergeGeos(parts) {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const hasUV = flat.every((g) => !!g.attributes.uv);
  let total = 0;
  for (const g of flat) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  const uv = hasUV ? new Float32Array(total * 2) : null;
  let o = 0;
  for (const g of flat) {
    const p = g.attributes.position;
    pos.set(p.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    col.set(g.attributes.color.array, o * 3);
    if (uv) uv.set(g.attributes.uv.array, o * 2);
    o += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.BufferAttribute(col, 3));
  if (uv) out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return out;
}

// --- landmark builders: local space, origin at ground centre (or the sign
// centre for the titan), +Z facing the ring course; colliders are local AABBs
// transformed into the world broadphase on reset ---
function buildMegaTower() {
  // SB-050 comic repaint: cream/rose paper slabs, fat ink separation bands,
  // red corner strips and yellow window bands - a hero landmark in primaries.
  const parts = [];
  const tiers = [[28, 28, 42, 0], [23, 23, 44, 42], [18, 18, 40, 86], [12, 12, 28, 126]];
  for (let ti = 0; ti < tiers.length; ti++) {
    const [w, h, y0] = [tiers[ti][0], tiers[ti][2], tiers[ti][3]];
    const d = tiers[ti][1];
    parts.push(box(w, h, d, ti % 2 ? 0xffd9e0 : 0xfff3d6, { y: y0 + h / 2 }));
    parts.push(box(w + 1.0, 1.4, d + 1.0, 0x1b1b2a, { y: y0 + h - 1 }));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      parts.push(box(0.7, h, 0.7, 0xff4d6d, { x: sx * w / 2, y: y0 + h / 2, z: sz * d / 2, emissive: true }));
    }
    for (let b = 0; b < 3; b++) {
      parts.push(box(w + 0.4, 0.6, d + 0.4, 0xffce3d, { y: y0 + 9 + b * 12, emissive: true }));
    }
    // window bands: ink frames with a few lit panes
    for (const sy of [-1, 1]) {
      parts.push(box(w + 0.2, 3.2, 0.3, 0x1b1b2a, { y: y0 + h * 0.55, z: sy * (d / 2 + 0.1) }));
      parts.push(box(w * 0.6, 1.5, 0.34, 0x9bf6ff, { y: y0 + h * 0.55, z: sy * (d / 2 + 0.2), emissive: true }));
    }
  }
  parts.push(cyl(2.6, 4.8, 12, 6, 0x1b1b2a, { y: 160 }));
  parts.push(cyl(0.4, 0.9, 34, 5, 0xffce3d, { y: 183 }));
  parts.push(sph(1.7, 8, 0xff4d6d, { y: 201, emissive: true }));
  parts.push(torus(18, 0.4, 4, 44, 0xff4d6d, { y: 112, rx: Math.PI / 2, emissive: true }));
  parts.push(torus(13, 0.3, 4, 36, 0xffce3d, { y: 142, rx: Math.PI / 2, emissive: true }));
  parts.push(torus(8, 0.22, 4, 30, 0x4cc9f0, { y: 160, rx: Math.PI / 2, emissive: true }));
  // side annexes keep the base from reading as a single extruded block
  parts.push(box(10, 18, 9, 0xffd9e0, { x: -20, y: 9, z: 5 }));
  parts.push(box(9, 12, 10, 0xd9dcff, { x: 19, y: 6, z: -6 }));
  parts.push(box(7, 8, 7, 0xd6f5e4, { x: 17, y: 4, z: 13 }));
  parts.push(box(11, 1.2, 10, 0x1b1b2a, { x: -20, y: 18.6, z: 5 }));
  const colliders = [
    { min: [-14, 0, -14], max: [14, 42, 14] },
    { min: [-11.5, 42, -11.5], max: [11.5, 86, 11.5] },
    { min: [-9, 86, -9], max: [9, 126, 9] },
    { min: [-6, 126, -6], max: [6, 160, 6] },
  ];
  return { geo: mergeGeos(parts), colliders };
}

function buildSkybridge() {
  // SB-050 comic repaint: indigo paper towers, ink structural bands, a cream
  // deck with red/cyan signal strips and a pink holo panel.
  const parts = [];
  const TX = 30, TH = 110, DECK = 78;
  for (const sx of [-1, 1]) {
    parts.push(box(12, TH, 12, 0xd9dcff, { x: sx * TX, y: TH / 2 }));
    parts.push(box(13, 1.2, 13, 0x1b1b2a, { x: sx * TX, y: TH - 1 }));
    parts.push(box(8, 12, 8, 0x1b1b2a, { x: sx * TX, y: TH + 6 }));
    parts.push(cyl(0.3, 0.3, 16, 4, 0x1b1b2a, { x: sx * TX, y: TH + 20 }));
    parts.push(sph(0.6, 6, 0xff4d6d, { x: sx * TX, y: TH + 29, emissive: true }));
    for (const sz of [-1, 1]) {
      parts.push(box(0.5, TH - 8, 0.5, 0x4cc9f0, { x: sx * (TX + 6.1), y: TH / 2, z: sz * 6.1, emissive: true }));
    }
    for (let b = 0; b < 8; b++) {
      parts.push(box(12.4, 0.6, 12.4, b % 2 ? 0xffce3d : 0x1b1b2a, { x: sx * TX, y: 12 + b * 12, emissive: b % 2 === 1 }));
    }
    // paper windows
    for (let wy = 0; wy < 7; wy++) parts.push(box(12.2, 2.2, 0.4, 0xfff3d6, { x: sx * TX, y: 10 + wy * 13, z: 6.1 }));
  }
  // deck spans the course between the two towers, high above the ring line
  parts.push(box(60, 3, 10, 0xfff3d6, { y: DECK }));
  parts.push(box(60, 0.7, 10.6, 0x1b1b2a, { y: DECK + 1.8 }));
  parts.push(box(60, 0.5, 8, 0xff4d6d, { y: DECK - 1.8, emissive: true }));
  for (let i = 0; i < 9; i++) {
    parts.push(box(4.2, 0.5, 0.5, 0x1b1b2a, { x: -24 + i * 6, y: DECK - 5 + (i % 2) * 4, z: 4.9, rz: i % 2 ? 0.7 : -0.7 }));
  }
  // hanging holo panel under the deck
  parts.push(box(24, 8, 0.6, 0xff4d6d, { y: DECK - 10, emissive: true }));
  parts.push(box(19, 0.7, 0.7, 0x4cc9f0, { y: DECK - 10, z: 0.15, emissive: true }));
  for (const sx of [-1, 1]) parts.push(box(0.25, 9, 0.25, 0x1b1b2a, { x: sx * 10.5, y: DECK - 5.5 }));
  const colliders = [
    { min: [-TX - 6, 0, -6], max: [-TX + 6, TH, 6] },
    { min: [TX - 6, 0, -6], max: [TX + 6, TH, 6] },
    { min: [-TX, DECK - 1.5, -5], max: [TX, DECK + 1.5, 5] },
  ];
  return { geo: mergeGeos(parts), colliders };
}

function buildArch() {
  // SB-050 comic repaint: a red ink ring with a yellow halo and tick lights,
  // cream gate pillars and a bold target pad at the foot.
  const parts = [];
  const R = 14;
  parts.push(torus(R, 1.7, 8, 56, 0xff4d6d));
  parts.push(torus(R - 2.0, 0.32, 5, 48, 0x1b1b2a));
  parts.push(torus(R + 2.0, 0.24, 4, 48, 0xffce3d, { emissive: true }));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    parts.push(box(0.7, 2.2, 2.1, i % 2 ? 0xffce3d : 0x4cc9f0, { x: Math.cos(a) * R, y: Math.sin(a) * R, rz: a, emissive: true }));
  }
  for (const sx of [-1, 1]) {
    parts.push(box(4.6, 3.4, 4.6, 0xfff3d6, { x: sx * R * 0.63, y: -R + 1.7 }));
    parts.push(box(5.2, 0.5, 5.2, 0x1b1b2a, { x: sx * R * 0.63, y: -R + 3.3 }));
  }
  // landing pad glow at the gate's foot (part of the merged mesh, no extra call)
  const pad = new THREE.RingGeometry(R * 0.72, R * 0.9, 48);
  pad.rotateX(-Math.PI / 2);
  parts.push(part(pad, 0xff4d6d, { y: -R + 0.12, emissive: true }));
  const pad2 = new THREE.RingGeometry(R * 0.3, R * 0.34, 40);
  pad2.rotateX(-Math.PI / 2);
  parts.push(part(pad2, 0xffce3d, { y: -R + 0.12, emissive: true }));
  return { geo: mergeGeos(parts), colliders: [] };
}

function buildTitanSign() {
  // SB-050 comic repaint: an ink-framed paper comic panel with red/yellow
  // stripes and a hot-pink halo - a giant in-world comic cover.
  const parts = [];
  parts.push(box(24, 12, 1.6, 0x1b1b2a));
  parts.push(box(22, 10, 1.8, 0xfff3d6));
  for (let i = 0; i < 9; i++) {
    parts.push(box(19, 0.55, 1.9, i % 2 ? 0xff4d6d : 0xffce3d, { y: -4 + i, emissive: true }));
  }
  parts.push(box(24.8, 0.7, 2.0, 0x4cc9f0, { y: 6.2, emissive: true }));
  parts.push(box(24.8, 0.7, 2.0, 0x4cc9f0, { y: -6.2, emissive: true }));
  parts.push(torus(16, 0.8, 6, 52, 0xff4d6d));
  parts.push(torus(16, 0.35, 5, 52, 0xffce3d, { emissive: true }));
  parts.push(torus(13.4, 0.22, 4, 44, 0x4cc9f0, { ry: 0.45, emissive: true }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    parts.push(box(1.6, 0.5, 0.5, i % 2 ? 0x1b1b2a : 0xffce3d, { x: Math.cos(a) * 19, y: Math.sin(a) * 19, rz: a, emissive: i % 2 === 1 }));
  }
  for (let i = 0; i < 4; i++) {
    parts.push(box(0.5, 9 - i * 2, 0.5, 0xff4d6d, { x: -4 + i * 2.6, y: -10 - (9 - i * 2) / 2, emissive: true }));
  }
  return { geo: mergeGeos(parts), colliders: [{ min: [-12, -6.2, -1.2], max: [12, 6.2, 1.2] }] };
}

// SB-040: boss gateway - a towering storm portal on the arena boundary, on the
// course entry line. Two pylons, a lintel, a halo ring the course flies
// through and ground chevrons: one merged unlit mesh, one draw call, no
// colliders (set dressing like the spawn arch). Local +Z = travel direction,
// origin at ground centre; the halo is centred at y=30 so the whole storm
// chain altitude band (9..56) passes through its hole.
function buildBossGateway() {
  const parts = [];
  for (const sx of [-1, 1]) {
    parts.push(box(10, 54, 10, 0x2c2748, { x: sx * 24, y: 27 }));
    parts.push(box(11, 1.2, 11, 0x4a3f78, { x: sx * 24, y: 54.6 }));
    for (let b = 0; b < 5; b++) {
      parts.push(box(10.6, 0.5, 10.6, b % 2 ? 0x67e8f9 : 0x8b5cf6, { x: sx * 24, y: 8 + b * 10, emissive: true }));
    }
    parts.push(box(0.35, 42, 0.35, 0xc4b5fd, { x: sx * 18.6, y: 23, emissive: true }));
    parts.push(box(6, 2.4, 11, 0x3a3360, { x: sx * 24, y: 2 }));
  }
  parts.push(box(60, 2.4, 7, 0x2c2748, { y: 53 }));
  parts.push(box(54, 0.6, 7.4, 0x67e8f9, { y: 51.4, emissive: true }));
  parts.push(box(34, 1.0, 7.6, 0xff5fb4, { y: 54.6, emissive: true }));
  parts.push(torus(19, 0.55, 6, 64, 0x6d28d9, { y: 30 }));
  parts.push(torus(19, 0.22, 4, 64, 0xc4b5fd, { y: 30, emissive: true }));
  parts.push(torus(15.5, 0.18, 4, 56, 0x67e8f9, { y: 30, emissive: true }));
  // radial spokes + hanging bolts around the halo
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.39;
    parts.push(box(0.3, 3.2, 0.3, i % 2 ? 0x67e8f9 : 0x8b5cf6, { x: Math.cos(a) * 21.5, y: 30 + Math.sin(a) * 21.5, rz: a, emissive: true }));
  }
  // ground chevrons marching into the arena (local +Z)
  for (let i = 0; i < 3; i++) {
    for (const sx of [-1, 1]) {
      parts.push(box(7.5, 0.22, 1.0, 0x8b5cf6, { x: sx * 2.6, y: 0.16, z: -10 - i * 8, ry: sx * 0.5, emissive: true }));
    }
  }
  return { geo: mergeGeos(parts), colliders: [] };
}

// SB-045: boss-gate beacon - a tall additive storm column that marks the
// gateway from anywhere in the city once main opens the boss beat at ~80 s.
// Merged like every landmark (one draw call), no colliders: it is light, not
// architecture. Local origin at the ground under the gateway halo.
function buildBossBeacon() {
  const parts = [];
  parts.push(cyl(2.4, 5.2, 132, 8, 0x6d28d9, { y: 66, emissive: true, ambient: 1 }));
  parts.push(cyl(0.8, 1.5, 132, 6, 0xe0f2ff, { y: 66, emissive: true, ambient: 1 }));
  parts.push(torus(7.0, 0.28, 4, 36, 0xc4b5fd, { y: 3.4, rx: Math.PI / 2, emissive: true }));
  parts.push(torus(4.6, 0.18, 4, 28, 0x67e8f9, { y: 3.4, rx: Math.PI / 2, emissive: true }));
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.4;
    parts.push(box(0.5, 10 + i * 3, 0.5, i % 2 ? 0x67e8f9 : 0x8b5cf6, {
      x: Math.cos(a) * 8.5, z: Math.sin(a) * 8.5, y: 18 + i * 4, emissive: true, ambient: 1,
    }));
  }
  return mergeGeos(parts);
}

// SB-050: three distinct comic towers ringing the Warden arena - a needle
// obelisk, a twin-spire block and a drum lighthouse - merged into ONE mesh
// (one draw call) with bright beacon caps baked into vertex colours at gain
// > 1 so they bloom through the post bright pass. Visual only: no colliders.
function buildBossTowers() {
  const parts = [];
  const mk = (px, pz) => {
    const P = (geo, color, o = {}) => parts.push(part(geo, color, { ...o, x: (o.x || 0) + px, z: (o.z || 0) + pz }));
    return {
      box: (w, h, d, color, o) => P(new THREE.BoxGeometry(w, h, d), color, o),
      cyl: (rt, rb, h, seg, color, o) => P(new THREE.CylinderGeometry(rt, rb, h, seg), color, o),
      cone: (r, h, seg, color, o) => P(new THREE.ConeGeometry(r, h, seg), color, o),
      sph: (r, seg, color, o) => P(new THREE.SphereGeometry(r, seg, Math.max(4, seg >> 1)), color, o),
    };
  };
  // style 0 - "needle": stepped obelisk with a beacon lantern, at local (0, +R)
  {
    const A = mk(0, BOSS_TOWER_R);
    A.box(16, 10, 16, 0xffd9e0, { y: 5 });
    A.box(17, 1.2, 17, 0x1b1b2a, { y: 10.6 });
    A.box(11, 34, 11, 0xfff3d6, { y: 28 });
    A.box(12, 1.2, 12, 0x1b1b2a, { y: 45.6 });
    A.box(7.5, 26, 7.5, 0xd6f5e4, { y: 59 });
    A.box(8.5, 1.0, 8.5, 0x1b1b2a, { y: 72.5 });
    A.cyl(1.4, 3.4, 20, 6, 0xd9dcff, { y: 83 });
    A.cone(2.6, 7, 6, 0x1b1b2a, { y: 96.5 });
    A.cyl(2.2, 2.2, 5, 8, 0xffce3d, { y: 102.5, emissive: true, gain: 1.7 });
    A.cyl(3.0, 3.0, 0.5, 8, 0xff4d6d, { y: 100.4, emissive: true, gain: 1.9 });
    A.box(0.3, 8, 0.3, 0x1b1b2a, { y: 109 });
    A.box(3.2, 2, 0.2, 0xff4d6d, { x: 1.6, y: 111, emissive: true, gain: 1.4 });
  }
  // style 1 - "twin": two shafts joined by a sky bridge, at local (+0.866R, -0.5R)
  {
    const B = mk(60.62, -35);
    for (const sx of [-8, 8]) {
      B.box(9, 70, 9, 0xd9dcff, { x: sx, y: 35 });
      B.box(10, 1.2, 10, 0x1b1b2a, { x: sx, y: 70.6 });
      B.box(6, 16, 6, 0xffd9e0, { x: sx, y: 79 });
      B.cone(3.4, 5, 4, 0x1b1b2a, { x: sx, y: 89.5 });
      B.cyl(2.2, 2.2, 0.6, 8, 0xff4d6d, { x: sx, y: 91.6, emissive: true, gain: 1.8 });
      B.sph(1.5, 8, 0xffce3d, { x: sx, y: 94, emissive: true, gain: 1.6 });
    }
    B.box(25, 6, 7, 0xd6f5e4, { y: 46 });
    B.box(25, 0.8, 7.4, 0x1b1b2a, { y: 49.4 });
    B.box(7, 8, 7, 0xffce3d, { y: 52 });
    B.sph(2.2, 8, 0xff4d6d, { y: 58, emissive: true, gain: 1.5 });
  }
  // style 2 - "drum lighthouse", at local (-0.866R, -0.5R)
  {
    const C = mk(-60.62, -35);
    C.cyl(13, 15, 12, 10, 0xfff3d6, { y: 6 });
    C.cyl(13.5, 13.5, 1.4, 10, 0x1b1b2a, { y: 12.7 });
    C.cyl(9, 11.5, 30, 10, 0xffd9e0, { y: 28 });
    C.cyl(10, 10, 1.2, 10, 0x1b1b2a, { y: 43.6 });
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + 0.4;
      C.box(2.2, 44, 6, 0xd6f5e4, { x: Math.cos(a) * 10, z: Math.sin(a) * 10, y: 30, ry: -a });
    }
    C.cyl(7, 9, 26, 10, 0xd9dcff, { y: 57 });
    C.cyl(8, 8, 1.2, 10, 0x1b1b2a, { y: 70.6 });
    C.cyl(5, 5.5, 22, 8, 0xfff3d6, { y: 82 });
    C.cyl(5.8, 5.8, 1.2, 8, 0x1b1b2a, { y: 93.6 });
    C.cyl(6.5, 4.0, 6, 8, 0x1b1b2a, { y: 97 });
    C.cyl(3.6, 3.6, 6, 8, 0xffce3d, { y: 103, emissive: true, gain: 1.7 }); // lantern room
    C.cyl(4.4, 4.4, 0.6, 8, 0xff4d6d, { y: 106.4, emissive: true, gain: 1.9 });
    C.cone(3.0, 7, 8, 0x1b1b2a, { y: 109.6 });
    C.cyl(0.4, 0.9, 12, 5, 0x1b1b2a, { y: 119 });
    C.sph(1.2, 6, 0xff4d6d, { y: 126, emissive: true, gain: 1.8 });
  }
  return mergeGeos(parts);
}

// SB-050: a little comic citizen - paper head, red jacket, arms up in a V,
// ink legs and hair - standing on a yellow rescue disc. One merged geometry,
// instanced (one draw call) and vertex-coloured.
function buildCitizen() {
  const parts = [];
  const disc = new THREE.CircleGeometry(0.56, 14);
  disc.rotateX(-Math.PI / 2);
  parts.push(part(disc, 0xffce3d, { y: 0.02, emissive: true }));
  parts.push(box(0.16, 0.42, 0.16, 0x1b1b2a, { x: -0.14, y: 0.32 }));
  parts.push(box(0.16, 0.42, 0.16, 0x1b1b2a, { x: 0.14, y: 0.32 }));
  parts.push(box(0.46, 0.60, 0.30, 0xff4d6d, { y: 0.78 }));
  parts.push(box(0.10, 0.50, 0.10, 0xff4d6d, { x: -0.30, y: 1.02, rz: 0.7 }));
  parts.push(box(0.10, 0.50, 0.10, 0xff4d6d, { x: 0.30, y: 1.02, rz: -0.7 }));
  parts.push(sph(0.08, 6, 0xffe0bd, { x: -0.48, y: 1.22 }));
  parts.push(sph(0.08, 6, 0xffe0bd, { x: 0.48, y: 1.22 }));
  parts.push(sph(0.24, 8, 0xffe0bd, { y: 1.32 }));
  parts.push(sph(0.25, 8, 0x1b1b2a, { y: 1.40, sy: 0.6 }));
  return mergeGeos(parts);
}

function buildRoofKit() {
  // SB-050 chunky comic rooftop kit: a climbable-looking water tower (ink
  // legs, paper tank, ink cone hat, ladder), a vent stack and an antenna mast
  // - merged into one instance geometry, so the whole rooftop layer is still
  // one draw call.
  const parts = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    parts.push(box(0.16, 1.9, 0.16, 0x1b1b2a, { x: sx * 0.75, y: 0.95, z: sz * 0.75 }));
    parts.push(box(0.24, 0.16, 0.24, 0x1b1b2a, { x: sx * 0.75, y: 1.95, z: sz * 0.75 }));
  }
  parts.push(box(1.7, 0.14, 1.7, 0x1b1b2a, { y: 2.0 }));
  parts.push(cyl(1.05, 1.05, 1.7, 10, 0xffd9e0, { y: 2.95 }));
  parts.push(cyl(1.1, 1.1, 0.16, 10, 0x1b1b2a, { y: 3.85 }));
  parts.push(cyl(0.12, 1.15, 0.78, 10, 0x1b1b2a, { y: 4.32 }));
  parts.push(sph(0.14, 6, 0xffce3d, { y: 4.82, emissive: true }));
  for (let i = 0; i < 5; i++) parts.push(box(0.5, 0.07, 0.07, 0x1b1b2a, { x: 1.12, y: 2.3 + i * 0.34, z: 0.2 }));
  // vent stack
  parts.push(box(1.5, 0.9, 1.1, 0xd6f5e4, { x: -1.7, z: 0.7, y: 0.45 }));
  parts.push(box(1.7, 0.14, 1.3, 0x1b1b2a, { x: -1.7, z: 0.7, y: 0.95 }));
  parts.push(cyl(0.3, 0.3, 0.5, 8, 0x1b1b2a, { x: -1.7, z: 0.7, y: 1.2 }));
  // antenna mast
  parts.push(cyl(0.05, 0.12, 3.4, 5, 0x1b1b2a, { x: 1.4, z: -0.9, y: 1.7 }));
  parts.push(box(0.9, 0.07, 0.07, 0x1b1b2a, { x: 1.4, z: -0.9, y: 2.9 }));
  parts.push(sph(0.16, 6, 0xff4d6d, { x: 1.4, z: -0.9, y: 3.5, emissive: true }));
  return mergeGeos(parts);
}

function buildBillboardFrame() {
  // SB-050: a rooftop comic billboard - ink posts, fat ink frame, bright flat
  // panel with a lightning slash and a "!" - same shared kit material.
  const parts = [];
  parts.push(box(0.45, 8, 0.45, 0x1b1b2a, { x: -3.4, y: 4 }));
  parts.push(box(0.45, 8, 0.45, 0x1b1b2a, { x: 3.4, y: 4 }));
  parts.push(box(8.8, 0.5, 0.6, 0x1b1b2a, { y: 11 }));
  parts.push(box(8.4, 4.8, 0.3, 0x1b1b2a, { y: 8.4 }));
  parts.push(box(7.4, 3.8, 0.36, 0xffce3d, { y: 8.4, emissive: true }));
  parts.push(box(1.1, 3.0, 0.42, 0xff3d6e, { y: 8.4, z: 0.05, rz: 0.5, emissive: true }));
  parts.push(box(0.7, 1.4, 0.44, 0xffffff, { y: 9.2, z: 0.06, emissive: true }));
  parts.push(box(0.7, 1.4, 0.44, 0xffffff, { y: 7.6, z: 0.06, emissive: true }));
  return mergeGeos(parts);
}

function makeLampAtlas() {
  // SB-050: region A = halftone light pool, region B = flat bulb, region C =
  // flat white (post). Same region layout as the SB-029 atlas, comic fills.
  const S = 128;
  const c = document.createElement("canvas"); c.width = S; c.height = S;
  const g = c.getContext("2d");
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, S, S); // region C
  // region A (bottom-left): warm halftone pool
  g.clearRect(0, 0, 64, 64);
  g.fillStyle = "rgba(255,214,160,0.95)";
  for (let y = 2; y < 64; y += 6) for (let x = 2; x < 64; x += 6) {
    const d = Math.hypot(x - 32, y - 32) / 45;
    if (d > 1) continue;
    g.beginPath(); g.arc(x, y, (1 - d) * 3.1, 0, Math.PI * 2); g.fill();
  }
  // region B (bottom-right): flat lamp bulb
  g.clearRect(64, 0, 64, 64);
  g.fillStyle = "rgba(255,226,130,0.9)";
  g.beginPath(); g.arc(96, 32, 26, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#fff6cf";
  g.beginPath(); g.arc(96, 32, 15, 0, Math.PI * 2); g.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildLampGeometry() {
  const parts = [];
  const UV = { pool: [0, 0.5, 0.5, 1], head: [0.5, 0.5, 1, 1], flat: [0.5, 0, 1, 0.5] };
  const add = (geo, color, o, region) => {
    remapUV(geo, ...region);
    parts.push(part(geo, color, o));
  };
  add(new THREE.BoxGeometry(0.16, 5.6, 0.16), 0x1b1b2a, { y: 2.8 }, UV.flat);
  add(new THREE.BoxGeometry(0.14, 0.14, 1.5), 0x1b1b2a, { y: 5.5, z: 0.7 }, UV.flat);
  add(new THREE.BoxGeometry(0.62, 0.26, 1.0), 0xffe28a, { y: 5.42, z: 1.35 }, UV.head);
  const pool = new THREE.PlaneGeometry(9, 9);
  pool.rotateX(-Math.PI / 2);
  add(pool, 0xffd9a0, { y: 0.06, z: 1.2 }, UV.pool);
  return mergeGeos(parts);
}

function buildFarCluster() {
  // 3 towers + spire in one instance: a distant district block silhouette.
  const parts = [];
  const specs = [[-7, 0, 0, 14, 54, 14], [6, 0, -3, 11, 38, 11], [2, 0, 7, 9, 70, 9], [-2, 54, 0, 5, 26, 5]];
  for (const [x, y0, z, w, h, d] of specs) {
    parts.push(box(w, h, d, 0xffffff, { x, y: y0 + h / 2, z, ambient: 0.62, key: 0.4, sky: 0.08 }));
  }
  parts.push(cyl(0.4, 1.0, 18, 4, 0xffffff, { x: 2, y: 79, z: 7, ambient: 0.62, key: 0.4, sky: 0.08 }));
  return mergeGeos(parts);
}

// ---------- SB-034 Storm Warden ----------
// The Warden is built like the hero landmarks: primitives painted with a baked
// key light and merged, so the whole body is 3 draw calls (armor, additive
// glow, additive fins) plus the 3 shield rings, the eye halo sprite and one
// point light. Its eye faces local +Z; _updateBoss yaws the group at the hero.
function makeBossGlowTexture() {
  // cool radial halo for the eye sprite (the sun sprite texture is warm)
  const S = 256;
  const c = document.createElement("canvas"); c.width = S; c.height = S;
  const g = c.getContext("2d");
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rg.addColorStop(0, "rgba(236,254,255,1)");
  rg.addColorStop(0.18, "rgba(165,243,252,0.9)");
  rg.addColorStop(0.45, "rgba(103,232,249,0.28)");
  rg.addColorStop(0.75, "rgba(139,92,246,0.12)");
  rg.addColorStop(1, "rgba(139,92,246,0)");
  g.fillStyle = rg; g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTelegraphTexture() {
  // Ground slam decal: hard outer warning ring, inner progress ring, 24 radial
  // ticks and a faint violet fill. Drawn white-hot so the material colour and
  // opacity can drive the charge without re-baking the texture.
  const S = 256, cx = S / 2, cy = S / 2;
  const c = document.createElement("canvas"); c.width = S; c.height = S;
  const g = c.getContext("2d");
  g.clearRect(0, 0, S, S);
  const rg = g.createRadialGradient(cx, cy, 0, cx, cy, S * 0.46);
  rg.addColorStop(0, "rgba(160,140,255,0.02)");
  rg.addColorStop(0.7, "rgba(160,140,255,0.10)");
  rg.addColorStop(0.9, "rgba(190,170,255,0.20)");
  rg.addColorStop(1, "rgba(190,170,255,0)");
  g.fillStyle = rg; g.beginPath(); g.arc(cx, cy, S * 0.46, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(255,255,255,0.95)"; g.lineWidth = 9;
  g.beginPath(); g.arc(cx, cy, S * 0.455, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 2.5;
  g.beginPath(); g.arc(cx, cy, S * 0.385, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = "rgba(255,255,255,0.8)"; g.lineWidth = 4;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r0 = S * 0.40, r1 = i % 6 === 0 ? S * 0.445 : S * 0.425;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    g.stroke();
  }
  // centre diamond: the impact point reads even at a distance
  g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = 3;
  g.beginPath(); g.moveTo(cx, cy - 22); g.lineTo(cx + 22, cy); g.lineTo(cx, cy + 22); g.lineTo(cx - 22, cy); g.closePath(); g.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildWardenArmor() {
  const parts = [];
  // stacked hexagonal torso: crown drum, core, hip drum, keel
  parts.push(cyl(4.6, 3.2, 2.2, 6, 0x6a6e9e, { y: 3.7 }));
  parts.push(cyl(3.2, 4.5, 5.0, 6, 0x4a4f7c, { y: 0.1 }));
  parts.push(cyl(4.5, 3.0, 2.2, 6, 0x3e4268, { y: -3.5 }));
  parts.push(cyl(2.4, 1.0, 2.6, 6, 0x30344f, { y: -5.7 }));
  // six armor pylons + crown spikes: the storm-crown silhouette
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    parts.push(box(2.4, 5.6, 1.3, i % 2 ? 0x7a80b4 : 0x5a6090, { x: ca * 5.0, z: sa * 5.0, y: 0.4, ry: Math.PI / 2 - a }));
    parts.push(box(1.1, 1.6, 0.5, 0x8f96c9, { x: ca * 5.6, z: sa * 5.6, y: -2.3, ry: Math.PI / 2 - a }));
    parts.push(cyl(0, 0.75, 4.6, 4, 0x6f74a3, { x: ca * 5.4, z: sa * 5.4, y: 6.5, rx: sa * 0.5, rz: -ca * 0.5 }));
  }
  // east/west pauldrons widen the silhouette past the shield rings
  for (const s of [-1, 1]) {
    parts.push(box(3.8, 1.6, 3.0, 0x5a6090, { x: s * 6.6, y: 2.4 }));
    parts.push(box(2.6, 0.8, 2.2, 0x8f96c9, { x: s * 7.4, y: 3.3 }));
  }
  // hanging talons under the keel
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    parts.push(cyl(0, 0.5, 3.4, 4, 0x3c4160, { x: Math.cos(a) * 2.2, z: Math.sin(a) * 2.2, y: -7.0 }));
  }
  return mergeGeos(parts);
}

function buildWardenGlow() {
  const parts = [];
  // burning eye on the +Z face + its socket rings
  parts.push(sph(0.95, 12, 0xdff6ff, { y: 0.6, z: 4.7, emissive: true }));
  parts.push(torus(1.35, 0.14, 6, 24, 0x67e8f9, { y: 0.6, z: 4.6, emissive: true }));
  parts.push(torus(1.95, 0.08, 4, 28, 0x8b5cf6, { y: 0.6, z: 4.5, emissive: true }));
  // seam strips between the pylons
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    parts.push(box(0.22, 4.6, 0.22, 0x67e8f9, { x: Math.cos(a) * 3.4, z: Math.sin(a) * 3.4, y: 0.4, emissive: true }));
  }
  // crown halo + belt rune ring + chest sigil
  parts.push(torus(3.6, 0.09, 4, 28, 0xa78bfa, { y: 5.5, rx: Math.PI / 2, emissive: true }));
  parts.push(torus(4.8, 0.08, 4, 32, 0x67e8f9, { y: -2.5, rx: Math.PI / 2, emissive: true }));
  parts.push(box(0.16, 3.2, 0.16, 0xe0f2ff, { y: -1.3, z: 4.35, emissive: true }));
  return mergeGeos(parts);
}

function buildWardenFins() {
  // crackling energy fins radiating from the back of the core (two blades each)
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const ca = Math.cos(a), sa = Math.sin(a);
    parts.push(box(0.35, 0.9, 6.2, 0x7dd3fc, { x: ca * 6.4, z: sa * 6.4, y: 1.4, ry: Math.PI / 2 - a, rz: 0.18, emissive: true }));
    parts.push(box(0.18, 0.5, 3.4, 0xe0f2ff, { x: ca * 7.6, z: sa * 7.6, y: 2.1, ry: Math.PI / 2 - a, rz: 0.32, emissive: true }));
  }
  return mergeGeos(parts);
}

const CITIZEN_MAX = 4; // hard cap on world.citizens.length (pooled)
const CITIZEN_RADIUS = 4.2; // rescue proximity exposed on each record (u)
const CITIZEN_SAFE_T = 2.6; // seconds a rescued citizen waves before pruning
const CITIZEN_INTERVAL = 3.4; // base spawn interval (seconds)
const CITIZEN_CANDIDATES = 64; // rooftop spawn points prepared per reset
const BOSS_TOWER_R = 70; // boss towers ring the arena centre at this radius

export class World {
  constructor(scene) {
    this.scene = scene;
    this.bounds = { x: 220, z: 220, top: 90 };
    this.rings = []; this.drones = []; this.smashables = []; this.colliders = [];
    this.onRing = () => {}; this.onSmash = () => {}; this.onRescue = () => {};
    this.onBossEvent = () => {}; // SB-034: (kind, data) => {} - see header contract
    // SB-045: pacing switches owned by main's run timeline (no allocation).
    this.pacing = { stormFront: false, pair: false, bossGate: false };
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
    this._cloudMat = clouds.material; // SB-029: tinted by district atmosphere
    const glowTex = makeGlowTexture();
    _v1.copy(_sunDir).multiplyScalar(SKY_RADIUS - 25);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, transparent: true, opacity: 0.32, depthWrite: false, fog: false,
    }));
    halo.position.copy(_v1); halo.scale.set(230, 230, 1);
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

    // ----- ground: one avenue-atlas plane (SB-029) -----
    // The old 3 ground planes + 2 feather strips are now ONE mesh: the street
    // atlas is neutral and district hue comes from per-vertex colours, so the
    // warm sunset band and the violet storm quarter blend smoothly instead of
    // meeting at a hard seam. 1 draw call for the whole playfield floor.
    const groundGeo = new THREE.PlaneGeometry(540, 540, 48, 48);
    tintGround(groundGeo);
    const ground = new THREE.Mesh(
      groundGeo,
      new THREE.MeshStandardMaterial({ map: makeGroundTexture(), roughness: 0.95, metalness: 0.05, vertexColors: true })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -80);
    ground.receiveShadow = true;
    this.group.add(ground);
    this._groundMesh = ground; // kept for the draw-call audit harness

    // ----- towers: 3 instanced silhouette families (box / hex / 4-gon) -----
    // SB-029: district identity moved from "9 families" to per-instance data.
    // Each silhouette has ONE patched standard material: diffuse *= aTint and
    // the facade emissive map *= aGlow, both InstancedBufferAttributes written
    // on reset. 3 draw calls cover the whole city (near + mid layers), and the
    // preallocated meshes below never churn GPU buffers between runs.
    const variants = [
      { geo: makeBoxTowerGeo(), pivot: false, base: "#fdf8ec", lit: ["#ffffff", "#fff6e8", "#ffe9c9"] },
      { geo: new THREE.CylinderGeometry(0.39, 0.5, 1, 6), pivot: true, base: "#fff7ea", lit: ["#ffffff", "#fff3e0", "#ffe4b8"] },
      { geo: new THREE.CylinderGeometry(0.31, 0.5, 1, 4), pivot: true, base: "#f7f2e4", lit: ["#ffffff", "#f7f0ff", "#fff0d9"] },
    ];
    this._towerTypes = variants.map((v, i) => {
      if (v.pivot) v.geo.translate(0, 0.5, 0); // scale y grows the tower up from the street
      const tex = makeFacade(0x1000 + i * 7919, v.base, v.lit);
      const mat = new THREE.MeshStandardMaterial({
        map: tex.map, emissiveMap: tex.emissiveMap, emissive: 0xffffff,
        emissiveIntensity: 1.25, roughness: 0.95, metalness: 0.02,
      });
      patchTowerMaterial(mat);
      return { geo: v.geo, mat };
    });
    this._towerMeshes = [];
    this._towerTint = [];
    this._towerGlow = [];
    this._towerSeed = [];
    for (let t = 0; t < 3; t++) {
      const { geo, mat } = this._towerTypes[t];
      const tint = new THREE.InstancedBufferAttribute(new Float32Array(TOWER_CAP * 3), 3);
      const glow = new THREE.InstancedBufferAttribute(new Float32Array(TOWER_CAP * 3), 3);
      const fseed = new THREE.InstancedBufferAttribute(new Float32Array(TOWER_CAP * 2), 2);
      tint.setUsage(THREE.DynamicDrawUsage); glow.setUsage(THREE.DynamicDrawUsage); fseed.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute("aTint", tint);
      geo.setAttribute("aGlow", glow);
      geo.setAttribute("aSeed", fseed);
      const im = new THREE.InstancedMesh(geo, mat, TOWER_CAP);
      im.count = 0;
      im.frustumCulled = false;
      im.castShadow = true; im.receiveShadow = true;
      this.group.add(im);
      this._towerMeshes.push(im);
      this._towerTint.push(tint);
      this._towerGlow.push(glow);
      this._towerSeed.push(fseed);
    }

    // ----- rings (pooled): one colour per district (SB-040: no more per-slot
    // scatter - the next-3 hierarchy now carries the reading), each ring owns
    // its material so its emissive can ramp independently. Slots 0..15 core,
    // 16..24 sunset, 25..33 storm. -----
    const ringGeo = new THREE.TorusGeometry(2.4, 0.34, 10, 28); // SB-050: fatter comic hoop
    const RING_BASE = [
      { color: 0x22d3ee, emissive: 0x0891b2, emi: 1.7 }, // core: cyan
      { color: 0xffb020, emissive: 0xd97706, emi: 1.8 }, // sunset: amber
      { color: 0xa78bfa, emissive: 0x6d28d9, emi: 1.8 }, // storm: violet
    ];
    for (let i = 0; i < RING_COUNT; i++) {
      const storm = i >= CORE_RING_COUNT + DISTRICT_RING_COUNT;
      const district = !storm && i >= CORE_RING_COUNT;
      const base = RING_BASE[storm ? 2 : district ? 1 : 0];
      const mat = new THREE.MeshStandardMaterial({
        color: base.color, emissive: base.emissive, emissiveIntensity: base.emi, roughness: 0.35,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.rings.push({
        pos: mesh.position.clone(), mesh, taken: false, _ring: mesh.position,
        district, storm, courseIndex: -1, _emiBase: base.emi, _role: -1,
      });
    }
    // ring.pos must stay the same Vector3 main reads; keep it synced to mesh.position on reset
    this._courseOrder = null; // Int32Array: course sequence -> ring slot (reset)
    this._nextIdx = 0; // first untaken ring in course order (role pointer)
    this._guideIdx = new Int32Array(4); // next 4 untaken ring slots (ribbon)
    this._guideZ = new THREE.Vector3(0, 0, 1);

    // ----- SB-040 guide ribbon: dashed energy motes bridging the next 3 ring
    // gaps. One InstancedMesh, matrices rewritten in update from the live
    // course pointer (zero allocation, no orientation garbage). -----
    const guideGeo = new THREE.OctahedronGeometry(0.42, 0);
    guideGeo.scale(2.6, 2.6, 6.6); // elongated along local Z (the travel axis)
    this._guideMat = new THREE.MeshBasicMaterial({
      color: 0x8ff4ff, transparent: true, opacity: 1.0,
      depthWrite: false, fog: false,
    });
    this._guideMesh = new THREE.InstancedMesh(guideGeo, this._guideMat, GUIDE_COUNT);
    this._guideMesh.frustumCulled = false;
    this._guideMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this._guideMesh);

    // ----- smashables (pooled billboards + crates) -----
    const bbTexes = makeBillboardTextures(); // SB-050: 4 comic burst panels
    this._bbGeo = new THREE.BoxGeometry(4.2, 2.4, 0.35);
    this._bbMats = bbTexes.map((tex) => new THREE.MeshBasicMaterial({ map: tex, fog: true }));
    this._crateGeo = new THREE.BoxGeometry(1.7, 1.7, 1.7);
    this._crateMat = new THREE.MeshStandardMaterial({
      map: makeCrateTexture(), emissive: 0x92400e, emissiveIntensity: 0.35, roughness: 0.8,
    });
    for (let i = 0; i < SMASH_COUNT; i++) {
      const isBillboard = i < 8 || (i >= 12 && i < 16); // SB-016: slots 12..15 = district billboards
      const mesh = new THREE.Mesh(isBillboard ? this._bbGeo : this._crateGeo,
        isBillboard ? this._bbMats[i % 4] : this._crateMat);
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
    this._firstSmash = false; // SB-040 teaching gate: pursuers stay away until the first smash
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

    // ----- SB-029: far silhouette band (1 draw call, unlit + fog-faded) -----
    // A merged 3-tower cluster geometry instanced around the playfield at
    // 290..370u from the course centre: cheap skyline depth behind the city
    // that reads as parallax when the hero climbs. Matrices are seeded per run.
    this._farMat = new THREE.MeshBasicMaterial({ color: 0x4a5a74, fog: true });
    this._farMesh = new THREE.InstancedMesh(buildFarCluster(), this._farMat, FAR_COUNT);
    this._farMesh.count = 0;
    this._farMesh.frustumCulled = false;
    this.group.add(this._farMesh);

    // ----- SB-029: 4 seeded hero landmarks, ONE shared unlit vertex-colour
    // material. Each landmark is a single merged mesh (1 draw call); builders
    // are pure geometry, positioned along the ring course in reset(). -----
    this._lmMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, color: 0xe6eaf0 });
    this._landmarks = [
      { name: "arch", ...buildArch() },
      { name: "megatower", ...buildMegaTower() },
      { name: "skybridge", ...buildSkybridge() },
      { name: "titan", ...buildTitanSign() },
    ];
    for (const lm of this._landmarks) {
      lm.localColliders = lm.colliders;
      lm.mesh = new THREE.Mesh(lm.geo, this._lmMat);
      lm.mesh.castShadow = true; lm.mesh.receiveShadow = true;
      this.group.add(lm.mesh);
    }
    // SB-040 boss gateway: one more merged unlit mesh (draw call 14 of the
    // static city set), placed on the arena entry edge in reset().
    const gate = buildBossGateway();
    this._gatewayMesh = new THREE.Mesh(gate.geo, this._lmMat);
    this._gatewayMesh.castShadow = true;
    this._gatewayMesh.visible = false; // SB-045: main opens it at the boss beat
    this.group.add(this._gatewayMesh);
    // SB-045: the beacon column above the gateway (1 draw call while open).
    this._beaconMat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.34,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    this._beaconMesh = new THREE.Mesh(buildBossBeacon(), this._beaconMat);
    this._beaconMesh.visible = false;
    this._beaconMesh.frustumCulled = false;
    this.group.add(this._beaconMesh);
    this._gatewayPlaced = false;

    // ----- SB-029: rooftop service kits + billboard frames + street lamps ---
    // Kits/frames share one vertex-coloured standard material; lamps fold their
    // warm ground light-pool into the same instanced geometry via the lamp
    // atlas, so all street dressing costs 3 draw calls total.
    this._kitMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.25 });
    this._kitMesh = new THREE.InstancedMesh(buildRoofKit(), this._kitMat, KIT_MAX);
    this._frameMesh = new THREE.InstancedMesh(buildBillboardFrame(), this._kitMat, FRAME_MAX);
    for (const m of [this._kitMesh, this._frameMesh]) {
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = true; m.receiveShadow = true;
      this.group.add(m);
    }
    this._lampMat = new THREE.MeshBasicMaterial({
      map: makeLampAtlas(), transparent: true, depthWrite: false, vertexColors: true, fog: true,
    });
    this._lampMesh = new THREE.InstancedMesh(buildLampGeometry(), this._lampMat, LAMP_MAX);
    this._lampMesh.count = 0;
    this._lampMesh.frustumCulled = false;
    this.group.add(this._lampMesh);

    // ----- SB-034: Storm Warden boss + pooled slam telegraphs -----
    // The whole Warden body is merged: armor (lit standard material with baked
    // vertex colours), additive glow parts and additive energy fins. The 3
    // shield rings are separate meshes because they counter-rotate, and the
    // eye halo is one sprite. One point light makes the storm god cast violet
    // light on the rooftops below it.
    this._bossGroup = new THREE.Group();
    this.group.add(this._bossGroup);
    this._bossArmorMat = new THREE.MeshStandardMaterial({
      vertexColors: true, metalness: 0.45, roughness: 0.42,
      emissive: 0x241a4d, emissiveIntensity: 1.0,
    });
    this._bossArmor = new THREE.Mesh(buildWardenArmor(), this._bossArmorMat);
    this._bossGroup.add(this._bossArmor);
    this._bossGlowMat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this._bossGlow = new THREE.Mesh(buildWardenGlow(), this._bossGlowMat);
    this._bossGroup.add(this._bossGlow);
    this._bossFinMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9, transparent: true, opacity: 0.7,
      depthWrite: false, side: THREE.DoubleSide,
    });
    this._bossFins = new THREE.Mesh(buildWardenFins(), this._bossFinMat);
    this._bossGroup.add(this._bossFins);
    // shield rings: one flat halo, one steep gyro, one vertical - all precess
    this._bossRingMat = new THREE.MeshStandardMaterial({
      color: 0x9f7aea, emissive: 0x7c3aed, emissiveIntensity: 2.4, metalness: 0.55, roughness: 0.26,
    });
    this._bossRingMat2 = new THREE.MeshStandardMaterial({
      color: 0x67e8f9, emissive: 0x0891b2, emissiveIntensity: 2.2, metalness: 0.5, roughness: 0.3,
    });
    this._bossRingA = new THREE.Mesh(new THREE.TorusGeometry(7.6, 0.22, 6, 48), this._bossRingMat);
    this._bossRingA.rotation.x = Math.PI / 2 - 0.16;
    this._bossRingB = new THREE.Mesh(new THREE.TorusGeometry(9.3, 0.16, 6, 56), this._bossRingMat);
    this._bossRingB.rotation.set(Math.PI / 2.6, 0, 0.35);
    this._bossRingC = new THREE.Mesh(new THREE.TorusGeometry(10.8, 0.12, 5, 64), this._bossRingMat2);
    this._bossRingC.rotation.y = 0.5;
    this._bossGroup.add(this._bossRingA, this._bossRingB, this._bossRingC);
    this._bossEyeGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeBossGlowTexture(), transparent: true, opacity: 0.6,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this._bossEyeGlow.position.set(0, 0.6, 5.0);
    this._bossEyeGlow.scale.set(4, 4, 1);
    this._bossGroup.add(this._bossEyeGlow);
    this._bossLight = new THREE.PointLight(0x8b5cf6, 500, 90, 2);
    this._bossLight.position.set(0, 2, 4);
    this._bossGroup.add(this._bossLight);
    // phase colour targets (lerped in place every frame: no allocation)
    this._bossRingBase = new THREE.Color(0x7c3aed);
    this._bossRingHot = new THREE.Color(0xff2d6f);
    // beam orientation temps (reused when a telegraph spawns)
    this._bossUp = new THREE.Vector3(0, 1, 0);
    this._bossBeamDir = new THREE.Vector3();
    this._bossBeamQuat = new THREE.Quaternion();
    this._bossTelePool = [];
    {
      const ringGeo = new THREE.PlaneGeometry(2, 2);
      const ringTex = makeTelegraphTexture();
      const beamGeo = new THREE.CylinderGeometry(1.6, 2.0, 1, 10, 1, true);
      beamGeo.translate(0, 0.5, 0); // pivot at the ground: scale.y = column height
      const coreGeo = new THREE.CylinderGeometry(0.55, 0.7, 1, 8, 1, true);
      coreGeo.translate(0, 0.5, 0);
      for (let i = 0; i < BOSS_TELE_MAX; i++) {
        const ringMat = new THREE.MeshBasicMaterial({
          map: ringTex, color: 0xc4b5fd, transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.renderOrder = 3;
        ring.visible = false;
        this.group.add(ring);
        const beamMat = new THREE.MeshBasicMaterial({
          color: 0x8b5cf6, transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
        });
        const beam = new THREE.Mesh(beamGeo, beamMat);
        const coreMat = new THREE.MeshBasicMaterial({
          color: 0xe0f2ff, transparent: true, opacity: 0,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
        });
        const core = new THREE.Mesh(coreGeo, coreMat);
        const beamGroup = new THREE.Group();
        beamGroup.add(beam, core);
        beamGroup.visible = false;
        this.group.add(beamGroup);
        const rec = {
          pos: new THREE.Vector3(), radius: 0, ttl: 0, kind: "ring",
          active: false, _maxTtl: 0, _slot: null,
        };
        const slot = { rec, ring, ringMat, beamGroup, beam, core, beamMat, coreMat };
        rec._slot = slot;
        this._bossTelePool.push(slot);
      }
    }
    this.boss = {
      active: false,
      pos: this._bossGroup.position, // reused: the group position IS the record
      radius: BOSS_RADIUS,
      hp01: 1,
      phase: 1,
      telegraphs: [],
      arena: { x: BOSS_CX, z: BOSS_CZ, r: BOSS_ARENA_R }, // SB-045: navigation read
    };
    // pre-reset defaults (reset() rearms everything for a seed)
    this._bossRng = mulberry32(1);
    this._bossOrbit = 0; this._bossOrbitSpeed = 0.12; this._bossPhase0 = 0;
    this._bossMinR = 0; this._bossPatrol = BOSS_PATROL; this._bossMaxR = BOSS_PATROL;
    this._bossHoverY = 40; this._bossInside = false; this._bossTimer = 0;

    // ----- SB-050: boss towers ringing the Warden arena (visual only) -----
    // One merged mesh with baked beacon caps (gain > 1 blooms in post). Their
    // yaw is solved at reset for clearance from the gateway and city towers;
    // no colliders are added, so the course corridor and boss math are
    // untouched. world.bossTowers exposes the 3 placements for main/harness.
    this._bossTowersMesh = new THREE.Mesh(buildBossTowers(), this._lmMat);
    this._bossTowersMesh.position.set(BOSS_CX, 0, BOSS_CZ); // geometry rings local origin
    this._bossTowersMesh.castShadow = true;
    this._bossTowersMesh.receiveShadow = true;
    this.group.add(this._bossTowersMesh);
    this.bossTowers = [
      { x: 0, z: 0, h: 0, style: 0 },
      { x: 0, z: 0, h: 0, style: 1 },
      { x: 0, z: 0, h: 0, style: 2 },
    ];

    // ----- SB-050: citizens (pooled, bounded) -----
    // 4 fixed slots; this.citizens lists only ACTIVE records. The instance
    // mesh is always 4 instances (inactive slots collapse to zero scale), so
    // the draw-call count never changes. Records are pushed/popped, never
    // allocated after the capacity prewarm below.
    this.citizens = [];
    this.onCitizen = () => {};
    this._citizenId = 0;
    this._citizenTimer = 0;
    this._citizenNext = 0;
    this._citizenCand = []; // rooftop spawn points, rebuilt at reset
    this._citizenPool = [];
    this._rngC = mulberry32(1);
    const citGeo = buildCitizen();
    this._citizenMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
    this._citizenMesh = new THREE.InstancedMesh(citGeo, this._citizenMat, CITIZEN_MAX);
    this._citizenMesh.count = CITIZEN_MAX;
    this._citizenMesh.frustumCulled = false;
    // zero-scale every slot before the first reset: identity matrices would
    // park 4 citizens at the world origin during the menu
    for (let i = 0; i < CITIZEN_MAX; i++) { _m4.makeScale(0, 0, 0); this._citizenMesh.setMatrixAt(i, _m4); }
    this._citizenMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this._citizenMesh);
    for (let i = 0; i < CITIZEN_MAX; i++) {
      const rec = { pos: new THREE.Vector3(), radius: CITIZEN_RADIUS, id: -1, state: "idle" };
      const slot = { rec, index: i, active: false, age: 0, safeT: 0, phase: 0 };
      rec._slot = slot;
      this._citizenPool.push(slot);
      this.citizens.push(rec); // prewarm the exposed array's capacity...
    }
    this.citizens.length = 0; // ...then start empty: spawns never allocate

    // ----- SB-050: one comic quest marker (bubble + arrow) -----
    // setQuestTarget copies the target into a reused vector and swaps one of
    // the 4 prebaked sprite materials; main owns the quest logic.
    this._quest = { pos: new THREE.Vector3(), kind: "ring", active: false };
    this._questMats = {};
    for (const k of ["citizen", "drone", "boss", "ring"]) {
      this._questMats[k] = new THREE.SpriteMaterial({
        map: makeQuestTexture(k), transparent: true, depthWrite: false, fog: false,
      });
    }
    this._questSprite = new THREE.Sprite(this._questMats.ring);
    this._questSprite.scale.set(8, 8, 1);
    this._questSprite.renderOrder = 6;
    this._questSprite.visible = false;
    this.group.add(this._questSprite);


    // ----- SB-029: district atmosphere (exposed targets, updated in place) --
    // SB-028 owns fog application and reads this defensively; world never
    // writes scene.fog in update. Colors are THREE.Color instances mutated in
    // place (zero allocation per frame), fogDensity is a normalised 0..1 hint.
    this.atmosphere = {
      fogColor: new THREE.Color(SKY_HORIZON),
      fogDensity: 0.40,
      sunColor: new THREE.Color(0xfff4e0),
      district: "core",
      fogNear: 105, fogFar: 380,
    };
    this._atmCore = new THREE.Color(SKY_HORIZON);
    this._atmSunset = new THREE.Color(0xf6d0c8);
    this._atmStorm = new THREE.Color(0xd8d4f0);
    this._atmSunCore = new THREE.Color(0xfff4e0);
    this._atmSunSunset = new THREE.Color(0xffd9a8);
    this._atmSunStorm = new THREE.Color(0xcfd6ff);
    this._atmWarmC = new THREE.Color(0xffd2a8);
    this._atmStormC = new THREE.Color(0xb9a8ff);
    this._atmTmp = new THREE.Color();
    this._updateAtmosphere(SPAWN);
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

    // ----- SB-040: spawn teaching funnel -----
    // The first 4 rings are authored as a rising, bending funnel from the
    // spawn gate toward core ring 4 (the storm entry). A cubic Hermite spline
    // starts along the incoming flow and ends aimed at the storm chain, so the
    // funnel also pre-bends the course: turn at ring 1 and at the storm seam
    // drop by construction. The shaping pass below keeps steps/turns legal
    // while pinning these points near their targets.
    {
      const p0 = coursePts[0], p4 = coursePts[4];
      const pPrev = coursePts[coursePts.length - 1], p5 = coursePts[5];
      const chord = p0.distanceTo(p4);
      const m = chord / 3;
      const l0 = Math.hypot(p0.x - pPrev.x, p0.y - pPrev.y, p0.z - pPrev.z) || 1;
      const l1 = Math.hypot(p5.x - p4.x, p5.y - p4.y, p5.z - p4.z) || 1;
      const k0x = ((p0.x - pPrev.x) / l0) * m, k0y = ((p0.y - pPrev.y) / l0) * m, k0z = ((p0.z - pPrev.z) / l0) * m;
      const k1x = ((p5.x - p4.x) / l1) * m, k1y = ((p5.y - p4.y) / l1) * m, k1z = ((p5.z - p4.z) / l1) * m;
      for (let k = 1; k <= 3; k++) {
        const s = k / 4, s2 = s * s, s3 = s2 * s;
        const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
        const p = coursePts[k];
        p.x = h00 * p0.x + h10 * k0x + h01 * p4.x + h11 * k1x;
        p.y = h00 * p0.y + h10 * k0y + h01 * p4.y + h11 * k1y;
        p.z = h00 * p0.z + h10 * k0z + h01 * p4.z + h11 * k1z;
      }
    }

    // ----- SB-040: corridor shaping -----
    // Guarantees max step <= 30u and max turn <= 55deg on every seed (was a
    // 47..53u step / 63..72deg turn) while the anchor spring keeps the seeded
    // districts in their bands and the opening on the spawn axis. One solver
    // pass; all downstream placement reads the shaped points.
    {
      const anchorK = [], mobility = [];
      for (let i = 0; i < FUNNEL_RINGS; i++) { anchorK.push([i, i === 0 ? 0.5 : 0.16]); mobility.push([i, i === 0 ? 0.55 : 0.5]); }
      shapeCourse(coursePts, anchorK, mobility);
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
      r._role = -1; // SB-040: force the next-3 hierarchy to rewrite
      r.pos.copy(p);
    }
    this._courseOrder = Int32Array.from(courseSlots); // SB-040: ribbon/role order
    this._nextIdx = 0;
    this._coursePts = coursePts;
    this._districtPts = districtPts;
    this._stormPts = stormPts;

    // ----- hero landmarks (SB-029): 4 seeded structures flowing with the
    // ring course. Placed BEFORE the tower lots so towers avoid their
    // footprints through the same overlap check; colliders carry `.landmark`
    // so the lightning picker keeps striking plain towers.
    this.colliders = [];
    const rngL = mulberry32((((seed >>> 0) ^ 0x1a4d) >>> 0) || 1); // own stream: tower layout untouched
    const clearanceToCourse = (x, z) => {
      let best = 1e9;
      for (let i = 0; i < coursePts.length; i++) {
        const a = coursePts[i], b = coursePts[(i + 1) % coursePts.length];
        const dd = distToSegmentXZ(x, z, a.x, a.z, b.x, b.z);
        if (dd < best) best = dd;
      }
      return best;
    };
    const landmarkAABBs = (lm, x, z, rotY, s, y0, cb) => {
      const cos = Math.cos(rotY), sin = Math.sin(rotY);
      for (const lc of lm.localColliders) {
        const lcx = ((lc.min[0] + lc.max[0]) / 2) * s, lcz = ((lc.min[2] + lc.max[2]) / 2) * s;
        const hw = ((lc.max[0] - lc.min[0]) / 2) * s, hd = ((lc.max[2] - lc.min[2]) / 2) * s;
        cb(x + lcx * cos + lcz * sin, z - lcx * sin + lcz * cos,
          Math.abs(cos) * hw + Math.abs(sin) * hd, Math.abs(sin) * hw + Math.abs(cos) * hd,
          lc.min[1] * s + y0, lc.max[1] * s + y0);
      }
    };
    // mode: "gate"  = local +Z faces the spawn approach (the opening arch),
    //       "cross" = local +Z along the course,
    //       "perp"  = local X across the course (bridges),
    //       "face"  = local +Z looks back at the course (towers/signs).
    const placeLandmark = (lm, anchorIdx, offMin, offMax, baseY, scale, mode, side = 0) => {
      const p = coursePts[anchorIdx];
      const nx = coursePts[(anchorIdx + 1) % coursePts.length];
      const pv = coursePts[(anchorIdx - 1 + coursePts.length) % coursePts.length];
      let dx = nx.x - pv.x, dz = nx.z - pv.z;
      const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      // side != 0: step perpendicular to the local course direction (shape
      // independent); side 0: radial outward from the course centre.
      let ox = -dz * side, oz = dx * side;
      if (!side) {
        ox = p.x - COURSE_CX; oz = p.z - COURSE_CZ;
        const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
      }
      const off0 = offMin + rngL() * (offMax - offMin);
      const bx = this.bounds.x - 22, bz = this.bounds.z - 22;
      let x = THREE.MathUtils.clamp(p.x + ox * off0, -bx, bx);
      let z = THREE.MathUtils.clamp(p.z + oz * off0, -bz, bz);
      let rotY = 0;
      for (let tries = 0; tries < 12; tries++) {
        rotY = mode === "gate" ? Math.atan2(SPAWN.x - p.x, SPAWN.z - p.z)
          : mode === "cross" ? Math.atan2(dx, dz)
            : mode === "perp" ? Math.atan2(-dx, -dz)
              : Math.atan2(p.x - x, p.z - z);
        let ok = true;
        // Only colliders that share the ring's altitude band matter for the
        // fly-through corridor: a bridge deck 16u above the course is legal.
        landmarkAABBs(lm, x, z, rotY, scale, baseY, (cx, cz, ew, ed, y0, y1) => {
          if (y1 < p.y - 8 || y0 > p.y + 8) return;
          if (clearanceToCourse(cx, cz) < Math.max(ew, ed) + 7) ok = false;
        });
        if (ok) break;
        // Push the whole landmark away from the nearest course point: the
        // seeded side offset can aim inward, so retries must not just extend it.
        let best = 1e9, nx2 = 0, nz2 = 0;
        for (let i = 0; i < coursePts.length; i++) {
          const a = coursePts[i], b = coursePts[(i + 1) % coursePts.length];
          const ex = b.x - a.x, ez = b.z - a.z;
          const l2 = ex * ex + ez * ez || 1e-6;
          let t = ((x - a.x) * ex + (z - a.z) * ez) / l2;
          t = Math.max(0, Math.min(1, t));
          const qx = a.x + t * ex, qz = a.z + t * ez;
          const dd = (qx - x) * (qx - x) + (qz - z) * (qz - z);
          if (dd < best) { best = dd; nx2 = qx; nz2 = qz; }
        }
        const ax = x - nx2, az = z - nz2, al = Math.hypot(ax, az) || 1;
        x = THREE.MathUtils.clamp(x + (ax / al) * 14, -bx, bx);
        z = THREE.MathUtils.clamp(z + (az / al) * 14, -bz, bz);
      }
      lm.mesh.position.set(x, baseY, z);
      lm.mesh.rotation.set(0, rotY, 0);
      lm.mesh.scale.setScalar(scale);
      lm.x = x; lm.z = z; lm.rotY = rotY; lm.anchorIdx = anchorIdx; lm.baseY = baseY; lm.scale = scale;
      landmarkAABBs(lm, x, z, rotY, scale, baseY, (cx, cz, ew, ed, y0, y1) => {
        this.colliders.push({
          min: new THREE.Vector3(cx - ew, y0, cz - ed),
          max: new THREE.Vector3(cx + ew, y1, cz + ed),
          landmark: true,
        });
      });
    };
    // arch: concentric with ring 1, facing the spawn approach (seeded height)
    placeLandmark(this._landmarks[0], 0, 0, 0, coursePts[0].y, Math.min(1.7, Math.max(0.85, coursePts[0].y / 14)), "gate");
    // megatower: the arena axis. Placed exactly at the storm arena centre so
    // the storm ring loop circles it (SB-040: the old course-relative offset
    // crowded the loop and clipped the corridor) and the Warden orbits it.
    {
      const lm = this._landmarks[1];
      const x = BOSS_CX, z = BOSS_CZ, sc = 0.9 + rngL() * 0.2;
      lm.mesh.position.set(x, 0, z);
      lm.mesh.rotation.set(0, 0, 0);
      lm.mesh.scale.setScalar(sc);
      lm.x = x; lm.z = z; lm.rotY = 0; lm.anchorIdx = 8; lm.baseY = 0; lm.scale = sc;
      landmarkAABBs(lm, x, z, 0, sc, 0, (cx, cz, ew, ed, y0, y1) => {
        this.colliders.push({
          min: new THREE.Vector3(cx - ew, y0, cz - ed),
          max: new THREE.Vector3(cx + ew, y1, cz + ed),
          landmark: true,
        });
      });
    }
    // skybridge: deck spans the course, towers clear on both sides
    placeLandmark(this._landmarks[2], 17, 0, 8, 0, 1, "perp");
    // titan sign: hovers beside the sunset loop, facing the flight line
    placeLandmark(this._landmarks[3], 26, 32, 44, Math.min(72, Math.max(30, coursePts[26].y + 20 + rngL() * 8)), 1.05 + rngL() * 0.15, "face", -1);

    // ----- SB-040: boss gateway on the arena entry edge -----
    // First outside->inside crossing of the arena circle along the course is
    // the storm entrance; the portal is centred there, rotated to face travel.
    {
      let gi = -1, gt = 0;
      for (let i = 0; i < coursePts.length; i++) {
        const a = coursePts[i], b = coursePts[(i + 1) % coursePts.length];
        const da = Math.hypot(a.x - BOSS_CX, a.z - BOSS_CZ);
        const db = Math.hypot(b.x - BOSS_CX, b.z - BOSS_CZ);
        if (da >= BOSS_ARENA_R && db < BOSS_ARENA_R) { gi = i; gt = (da - BOSS_ARENA_R) / (da - db || 1); break; }
      }
      this._gatewayPlaced = gi >= 0;
      if (gi >= 0) {
        const a = coursePts[gi], b = coursePts[(gi + 1) % coursePts.length];
        this._gatewayMesh.position.set(
          a.x + (b.x - a.x) * gt, 0, a.z + (b.z - a.z) * gt);
        this._gatewayMesh.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
        this._beaconMesh.position.copy(this._gatewayMesh.position);
      }
      this._syncGate(); // SB-045: visibility follows pacing.bossGate
    }

    // ----- towers on a jittered lot grid, kept off the whole ordered ring line -----
    // SB-016/019 district flavour stays (lot cadence, heights, skip rates); the
    // rng draw order is untouched so the v0.8.0 tower skeleton is preserved.
    const placed = [[], [], []]; // per silhouette: {x,z,w,h,d,rotY,district,depth}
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
        // canyon corridor: no tower may intrude on the ring line. SB-040
        // widens the margin (6.5 -> 9.5) so ring-centre clearance stays >~6u
        // even for the widest silhouettes.
        let clear = true;
        for (let i = 0; i < coursePts.length; i++) {
          const a = coursePts[i], b = coursePts[(i + 1) % coursePts.length];
          if (distToSegmentXZ(x, z, a.x, a.z, b.x, b.z) < halfDiag + CORRIDOR_CLEAR) { clear = false; break; }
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
        const rotY = kind === 2 ? Math.PI / 4 : 0; // 4-sided family is diamond-oriented
        // SB-029 depth layering: outer lots read as the mid layer (lower,
        // dimmer, fog-tinted below) so the near canyon keeps hero scale.
        const depth = smooth01(110, 230, Math.hypot(x - COURSE_CX, z - COURSE_CZ));
        h *= 1 - depth * 0.22;
        // collider half-extents match the scaled geometry (unit geo spans -0.5..0.5):
        // box/hex reach w/2; the pi/4-rotated 4-gon reaches only w*cos(45deg)*0.5... plus pad
        const hw = kind === 2 ? w * 0.37 : w / 2;
        const hd = kind === 2 ? d * 0.37 : d / 2;
        let overlaps = false;
        for (const c of this.colliders) {
          const pad = c.landmark ? 8 : 1.5; // hero landmarks get a plaza's breathing room
          if (x - hw - pad < c.max.x && x + hw + pad > c.min.x &&
              z - hd - pad < c.max.z && z + hd + pad > c.min.z) { overlaps = true; break; }
        }
        if (overlaps) continue;
        placed[kind].push({ x, z, w, h, d, rotY, district: inStorm ? 2 : inDistrict ? 1 : 0, depth });
        this.colliders.push({
          min: new THREE.Vector3(x - hw, 0, z - hd),
          max: new THREE.Vector3(x + hw, h, z + hd),
        });
      }
    }
    // Write the preallocated instanced meshes: matrices + per-instance tint and
    // window glow (district palette, dimmed with depth so the mid layer recedes).
    for (let t = 0; t < 3; t++) {
      const im = this._towerMeshes[t], list = placed[t];
      const n = Math.min(list.length, TOWER_CAP);
      im.count = n;
      const tint = this._towerTint[t].array, glow = this._towerGlow[t].array, fseed = this._towerSeed[t].array;
      for (let i = 0; i < n; i++) {
        const b = list[i];
        _e.set(0, b.rotY, 0); _q.setFromEuler(_e);
        _m4.compose(_v1.set(b.x, 0, b.z), _q, _s.set(b.w, b.h, b.d));
        im.setMatrixAt(i, _m4);
        _c1.setHex(DISTRICT_PAPER[b.district][i & 1]).lerp(_cMid, b.depth * 0.72);
        tint[i * 3] = _c1.r; tint[i * 3 + 1] = _c1.g; tint[i * 3 + 2] = _c1.b;
        // SB-050: one lit-window hue per district, brightness banded so the
        // near canyon keeps the strongest contrast against the paper walls.
        _c1.setHex(DISTRICT_GLOW[b.district]);
        const gk = (1.0 + 0.2 * ((i * 0.618033) % 1)) * (1 - b.depth * 0.45);
        glow[i * 3] = _c1.r * gk; glow[i * 3 + 1] = _c1.g * gk; glow[i * 3 + 2] = _c1.b * gk;
        fseed[i * 2] = (i % 2) * 0.5; fseed[i * 2 + 1] = ((i >> 1) % 2) * 0.5;
      }
      im.instanceMatrix.needsUpdate = true;
      this._towerTint[t].needsUpdate = true;
      this._towerGlow[t].needsUpdate = true;
      this._towerSeed[t].needsUpdate = true;
    }

    // ----- rooftop service kits + billboard frames (SB-029) -----
    // A fraction of towers get an AC/antenna cluster or a billboard frame; own
    // seeded stream, so tower layout and the core rng sequence are untouched.
    const rngK = mulberry32((((seed >>> 0) ^ 0x9a17) >>> 0) || 1);
    let kitN = 0, frameN = 0;
    for (const list of placed) for (const b of list) {
      const roll = rngK();
      if (roll < 0.38 && kitN < KIT_MAX) {
        _e.set(0, rngK() * Math.PI * 2, 0); _q.setFromEuler(_e);
        const sc = 1.15 + rngK() * 0.85;
        _m4.compose(_v1.set(b.x + (rngK() - 0.5) * b.w * 0.35, b.h, b.z + (rngK() - 0.5) * b.d * 0.35), _q, _s.set(sc, sc, sc));
        this._kitMesh.setMatrixAt(kitN++, _m4);
      } else if (roll < 0.42 && frameN < FRAME_MAX) {
        _e.set(0, rngK() * Math.PI * 2, 0); _q.setFromEuler(_e);
        const sc = 0.8 + rngK() * 0.5;
        _m4.compose(_v1.set(b.x, b.h, b.z), _q, _s.set(sc, sc, sc));
        this._frameMesh.setMatrixAt(frameN++, _m4);
      }
    }
    this._kitMesh.count = kitN; this._kitMesh.instanceMatrix.needsUpdate = true;
    this._frameMesh.count = frameN; this._frameMesh.instanceMatrix.needsUpdate = true;

    // ----- far silhouette band (SB-029): two seeded rows of distant
    // districts - a lower nearer row that fills the horizon gaps and a
    // taller farther row that reads as skyline behind it (1 draw call) ---
    const rngF = mulberry32((((seed >>> 0) ^ 0xfa4) >>> 0) || 1);
    for (let i = 0; i < FAR_COUNT; i++) {
      const inner = (i & 1) === 0;
      const a = (i / FAR_COUNT) * Math.PI * 2 + (rngF() - 0.5) * 0.08;
      const rad = inner ? FAR_RADIUS - 35 + rngF() * 40 : FAR_RADIUS + 40 + rngF() * FAR_SPREAD;
      _e.set(0, a + Math.PI / 2 + (inner ? 0 : Math.PI * 0.5), 0); _q.setFromEuler(_e);
      _m4.compose(
        _v1.set(COURSE_CX + Math.cos(a) * rad, -4, COURSE_CZ + Math.sin(a) * rad),
        _q, _s.set(1.2 + rngF() * 1.1, (inner ? 0.42 : 1.15) + rngF() * (inner ? 0.5 : 1.35), 1.2 + rngF() * 1.1));
      this._farMesh.setMatrixAt(i, _m4);
    }
    this._farMesh.count = FAR_COUNT;
    this._farMesh.instanceMatrix.needsUpdate = true;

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
    // (landmarks excluded: bolts belong on plain rooftops)
    this._stormColliders = [];
    for (const c of this.colliders) {
      if (!c.landmark && (c.min.x + c.max.x) / 2 > STORM_X) this._stormColliders.push(c);
    }

    // ----- street lamps + light-pool decals (SB-029) -----
    // Placed on street corners between lots (the broadphase tells us whether a
    // tower already occupies the spot). One instanced mesh carries post, head
    // and warm ground pool, so all street lighting is a single draw call.
    const rngLamp = mulberry32((((seed >>> 0) ^ 0x1a3d) >>> 0) || 1);
    let lampN = 0;
    for (let gx = -168; gx <= 168 && lampN < LAMP_MAX; gx += 21) {
      for (let gz = -196; gz <= 24 && lampN < LAMP_MAX; gz += 21) {
        if (rngLamp() < 0.55) continue;
        const x = gx + 10.5 + (rngLamp() - 0.5) * 4;
        const z = gz + 10.5 + (rngLamp() - 0.5) * 4;
        if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 8) continue;
        if (this._roofAt(x, z) > 0.5) continue; // street level only
        _e.set(0, rngLamp() * Math.PI * 2, 0); _q.setFromEuler(_e);
        const sc = 0.85 + rngLamp() * 0.5;
        _m4.compose(_v1.set(x, 0, z), _q, _s.set(sc, sc, sc));
        this._lampMesh.setMatrixAt(lampN++, _m4);
      }
    }
    this._lampMesh.count = lampN;
    this._lampMesh.instanceMatrix.needsUpdate = true;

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
    this._firstSmash = false; // SB-040: no pursuit until the player smashes something
    for (const s of this._pursuerPool) {
      s.rec.active = false; s.ttl = 0;
      s.mesh.visible = false; s.ring.visible = false;
    }
    this.pursuers.length = 0;
    this._updateAtmosphere(SPAWN); // district targets back to the core at spawn
    this._seeded = true;
    // SB-034: last on purpose - the Warden's own rng stream and roof scans
    // read the finished layout and never shift a single draw of the city or
    // ring-course streams above.
    this._resetBoss(seed);
    // SB-050: own rng streams again - citizens, boss-tower yaw and the quest
    // marker are all downstream of the finished layout.
    this._resetCitizens(seed);
    this._placeBossTowers();
    this.setQuestTarget(null);
  }

  // SB-045: main's run timeline drives the encounter switches. Only the keys
  // present in `p` change; returns the live pacing record (never allocates).
  setPacing(p) {
    if (p && typeof p === "object") {
      const pc = this.pacing;
      if (p.stormFront !== undefined) pc.stormFront = !!p.stormFront;
      if (p.pair !== undefined) pc.pair = !!p.pair;
      if (p.bossGate !== undefined) {
        const was = pc.bossGate;
        pc.bossGate = !!p.bossGate;
        this._syncGate();
        // The gate is what arms the Warden: drop the entry latch so a hero
        // already inside the arena gets a clean enter edge on the next update.
        if (!was && pc.bossGate) this._bossInside = false;
      }
    }
    return this.pacing;
  }

  // Gateway + beacon visibility from the boss-gate switch. The gateway is the
  // landmark the course flies through; the beacon is the cross-city read.
  _syncGate() {
    const on = !!this._gatewayPlaced && !!this.pacing.bossGate;
    this._gatewayMesh.visible = on;
    this._beaconMesh.visible = on;
  }

  // ----- SB-050: quest marker ------------------------------------------------
  // ONE marker: a comic speech bubble with a down arrow. The target position
  // is copied (main may pass a live ring/drone position or a plain object);
  // kind swaps between the 4 prebaked sprite materials. No allocation.
  setQuestTarget(target) {
    const q = this._quest, spr = this._questSprite;
    const p = target && target.pos;
    if (!p || typeof p !== "object") {
      q.active = false; spr.visible = false;
      return null;
    }
    const x = +p.x, y = +p.y, z = +p.z;
    q.pos.set(Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0, Number.isFinite(z) ? z : 0);
    const k = target.kind;
    q.kind = this._questMats[k] ? k : "ring";
    spr.material = this._questMats[q.kind];
    q.active = true; spr.visible = true;
    return q;
  }

  _updateQuest(t) {
    if (!this._quest.active) return;
    const q = this._quest, spr = this._questSprite;
    spr.position.set(q.pos.x, q.pos.y + 7.5 + Math.sin(t * 3.2) * 0.6, q.pos.z);
    const sc = 8 * (1 + 0.06 * Math.sin(t * 5.2));
    spr.scale.set(sc, sc, 1);
  }

  // ----- SB-050: citizens ----------------------------------------------------
  // Rooftop spawn points are gathered from the finished city layout on the
  // item's own rng stream, so the city/ring draw sequences are untouched and
  // the same seed always produces the same citizen cycle.
  _resetCitizens(seed) {
    const rng = mulberry32((((seed >>> 0) ^ 0x0c17) >>> 0) || 1);
    this._rngC = rng;
    this.citizens.length = 0;
    for (const s of this._citizenPool) {
      s.active = false; s.age = 0; s.safeT = 0; s.phase = 0;
      s.rec.state = "idle"; s.rec.id = -1;
    }
    const cand = this._citizenCand;
    cand.length = 0;
    const pts = this._coursePts || [];
    for (let ci = 0; ci < this.colliders.length && cand.length < CITIZEN_CANDIDATES; ci++) {
      const c = this.colliders[ci];
      if (c.landmark) continue;
      const cx = (c.min.x + c.max.x) / 2, cz = (c.min.z + c.max.z) / 2, h = c.max.y;
      if (h < 8 || h > 72) continue;
      let near = 1e9;
      for (let i = 0; i < pts.length; i += 2) {
        const dd = Math.hypot(cx - pts[i].x, cz - pts[i].z);
        if (dd < near) near = dd;
      }
      if (near > 55) continue; // only rooftops near the flight line
      cand.push({ x: cx, y: h, z: cz });
    }
    this._citizenTimer = 0.5 + rng() * 1.2;
    this._citizenNext = (rng() * Math.max(1, cand.length)) | 0;
  }

  _spawnCitizen() {
    let slot = null;
    for (let i = 0; i < this._citizenPool.length; i++) {
      if (!this._citizenPool[i].active) { slot = this._citizenPool[i]; break; }
    }
    const cand = this._citizenCand;
    if (!slot || !cand.length) return;
    const ci = this._citizenNext % cand.length;
    const c = cand[ci];
    this._citizenNext = (ci + 1 + ((this._rngC() * 3) | 0)) % cand.length;
    const rec = slot.rec;
    rec.pos.set(c.x, c.y + 0.1, c.z);
    rec.id = this._citizenId++;
    rec.state = "waiting";
    slot.active = true; slot.age = 0; slot.safeT = 0; slot.phase = this._rngC() * Math.PI * 2;
    this.citizens.push(rec);
  }

  _updateCitizens(dt, t, heroPos) {
    if (!this._seeded) return;
    // spawn cadence: keep rooftops populated while under the cap
    if (this._citizenCand.length && this.citizens.length < CITIZEN_MAX) {
      this._citizenTimer -= dt;
      if (this._citizenTimer <= 0) {
        this._citizenTimer = CITIZEN_INTERVAL + this._rngC() * 2.6;
        this._spawnCitizen();
      }
    }
    // rescue test + safe timer + swap-remove prune
    for (let i = this.citizens.length - 1; i >= 0; i--) {
      const rec = this.citizens[i], s = rec._slot;
      s.age += dt;
      if (rec.state === "waiting") {
        if (heroPos && rec.pos.distanceToSquared(heroPos) < rec.radius * rec.radius) {
          rec.state = "safe"; // flip BEFORE the callback: it can never refire
          s.safeT = CITIZEN_SAFE_T;
          this.onCitizen(rec);
        }
      } else {
        s.safeT -= dt;
        if (s.safeT <= 0) {
          s.active = false; rec.state = "idle";
          this.citizens[i] = this.citizens[this.citizens.length - 1];
          this.citizens.pop();
          this._citizenTimer = Math.min(this._citizenTimer, 0.4);
        }
      }
    }
    // instance matrices: slot index == instance index; inactive = zero scale
    for (let i = 0; i < CITIZEN_MAX; i++) {
      const s = this._citizenPool[i];
      if (!s.active) {
        _m4.makeScale(0, 0, 0);
        this._citizenMesh.setMatrixAt(i, _m4);
        continue;
      }
      const rec = s.rec;
      const pop = Math.min(1, s.age * 4);
      let y = rec.pos.y, sc = pop, yaw = s.phase;
      if (rec.state === "safe") {
        const f = 1 - s.safeT / CITIZEN_SAFE_T;
        y += Math.abs(Math.sin(f * Math.PI * 3)) * 1.1; // happy hop
        sc = pop * (1 + 0.25 * Math.sin(f * Math.PI)) * Math.min(1, s.safeT * 2.5);
        yaw += f * 6;
      } else {
        y += Math.sin(t * 2.6 + s.phase) * 0.18; // waiting bob
        sc *= 1 + 0.04 * Math.sin(t * 5 + s.phase);
        if (heroPos) yaw = Math.atan2(heroPos.x - rec.pos.x, heroPos.z - rec.pos.z);
      }
      _e.set(0, yaw, 0); _q.setFromEuler(_e);
      _m4.compose(_v1.set(rec.pos.x, y, rec.pos.z), _q, _s.set(sc, sc, sc));
      this._citizenMesh.setMatrixAt(i, _m4);
    }
    this._citizenMesh.instanceMatrix.needsUpdate = true;
  }

  // ----- SB-050: boss towers ------------------------------------------------
  // The 3 towers are one merged mesh at the arena centre; only its yaw is
  // solved here. Candidate yaws are scored by their worst clearance to the
  // gateway and to tall city towers, so the ring never grows out of a roof.
  _placeBossTowers() {
    const gate = this._gatewayMesh.position;
    let bestRot = 0, bestScore = -1;
    for (let k = 0; k < 12; k++) {
      const rot = (k * Math.PI) / 6;
      let score = 1e9;
      for (let i = 0; i < 3; i++) {
        const a = rot + (i * Math.PI * 2) / 3;
        const x = BOSS_CX + Math.sin(a) * BOSS_TOWER_R;
        const z = BOSS_CZ + Math.cos(a) * BOSS_TOWER_R;
        score = Math.min(score, Math.hypot(x - gate.x, z - gate.z));
        for (const c of this.colliders) {
          if (c.landmark) continue;
          const dx = Math.max(c.min.x - x, 0, x - c.max.x);
          const dz = Math.max(c.min.z - z, 0, z - c.max.z);
          score = Math.min(score, Math.hypot(dx, dz) + (c.max.y > 35 ? 0 : 26));
        }
      }
      if (score > bestScore) { bestScore = score; bestRot = rot; }
    }
    this._bossTowersMesh.rotation.y = bestRot;
    const heights = [112, 96, 129];
    for (let i = 0; i < 3; i++) {
      const a = bestRot + (i * Math.PI * 2) / 3;
      const tw = this.bossTowers[i];
      tw.x = BOSS_CX + Math.sin(a) * BOSS_TOWER_R;
      tw.z = BOSS_CZ + Math.cos(a) * BOSS_TOWER_R;
      tw.h = heights[i];
      tw.style = i;
    }
  }

  update(dt, t, heroPos) {
    dt = Math.min(dt || 0, 0.05);
    // Sky follows the hero in x/z only; y stays 0 so the dome horizon stays
    // glued to the ground plane at any altitude. No allocation: set() only.
    if (heroPos) this._skyGroup.position.set(heroPos.x, 0, heroPos.z);
    if (heroPos) this._updateAtmosphere(heroPos);
    // the titan sign hovers: one mesh transform per frame, no allocation
    const titan = this._landmarks[3];
    titan.mesh.position.y = (titan.baseY || 0) + Math.sin(t * 0.7) * 0.7;
    // SB-045: beacon breathes while the boss gate is open (no allocation).
    if (this._beaconMesh.visible) {
      this._beaconMat.opacity = 0.28 + 0.10 * (0.5 + 0.5 * Math.sin(t * 2.4));
      this._beaconMesh.rotation.y = t * 0.25;
    }
    // rings: SB-040 next-3 legibility hierarchy (brightest = the ring you are
    // flying at, then a 3-step falloff) + spin/pulse; fire onRing within 2.6u
    const order = this._courseOrder;
    if (order) {
      const n = order.length;
      let ptr = this._nextIdx;
      while (ptr < n && this.rings[order[ptr]].taken) ptr++;
      this._nextIdx = ptr;
      for (let k = 0; k < n; k++) {
        const r = this.rings[order[k]];
        if (r.taken) continue;
        let ahead = k - ptr; if (ahead < 0) ahead += n;
        const ri = ahead < 3 ? ahead : 3;
        if (r._role !== ri) {
          r._role = ri;
          r.mesh.material.emissiveIntensity = r._emiBase * RING_ROLE_EMI[ri];
        }
        r.mesh.rotateZ(dt * 0.9);
        r.mesh.scale.setScalar(RING_ROLE_SCALE[ri] * (1 + 0.045 * Math.sin(t * 2.2 + k * 0.7)));
      }
    }
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (r.taken) continue;
      if (heroPos && r.pos.distanceToSquared(heroPos) < 2.6 * 2.6) {
        r.taken = true; r.mesh.visible = false;
        this.onRing(r);
      }
    }
    this._updateGuide(t); // SB-040: dashed ribbon over the next 3 gaps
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
        this._firstSmash = true; // SB-040: the first smash is what arms pursuit
        this.onSmash(s);
      }
    }
    this._updateHazards(dt, heroPos);
    this._updatePursuers(dt, t, heroPos);
    this._updateBoss(dt, t, heroPos); // SB-034: Warden patrol, phases, telegraphs
    this._updateCitizens(dt, t, heroPos); // SB-050: rescue bubbles on rooftops
    this._updateQuest(t); // SB-050: one comic quest marker
    this._updateRain(dt);
  }

  // SB-029: per-district atmosphere. Writes the exposed world.atmosphere
  // record IN PLACE (zero allocation) from the hero's x band, then tints this
  // file's own sky layers + far silhouettes. SB-028 owns fog application and
  // reads world.atmosphere defensively; the dome itself stays fog-coloured so
  // the horizon seam stays invisible until the fog is applied there.
  _updateAtmosphere(p) {
    const atm = this.atmosphere;
    const x = p ? p.x : 0;
    const warm = smooth01(DISTRICT_EDGE - ATM_BLEND / 2, DISTRICT_EDGE + ATM_BLEND / 2, -x);
    const storm = smooth01(DISTRICT_EDGE - ATM_BLEND / 2, DISTRICT_EDGE + ATM_BLEND / 2, x);
    atm.fogColor.copy(this._atmCore).lerp(this._atmSunset, warm).lerp(this._atmStorm, storm);
    atm.sunColor.copy(this._atmSunCore).lerp(this._atmSunSunset, warm).lerp(this._atmSunStorm, storm);
    atm.fogDensity = 0.45 + warm * 0.12 + storm * 0.23;
    atm.district = storm > 0.5 ? "storm" : warm > 0.5 ? "sunset" : "core";
    this._cloudMat.color.copy(this._atmTmp.setHex(0xffffff)).lerp(this._atmWarmC, warm * 0.5).lerp(this._atmStormC, storm * 0.5);
    // SB-050: flat paper silhouette - pale indigo skyline melting into the
    // band's fog colour so the far city reads as one more comic layer.
    this._farMat.color.copy(this._atmTmp.setHex(0x6f7cc0)).lerp(atm.fogColor, 0.30).lerp(this._atmWarmC, warm * 0.28).lerp(this._atmStormC, storm * 0.38);
    this._sunSprite.material.color.copy(atm.sunColor);
  }

  // SB-019: seeded lightning over storm rooftops + pooled record prune. The
  // cadence only ticks while the hero is in the east band (cheap no-op
  // elsewhere); every strike record lives HAZARD_TTL seconds in this.hazards.
  _updateHazards(dt, heroPos) {
    // SB-045: the storm front opens the strike cadence early and widens the
    // approach band; the default cadence is unchanged when the front is off.
    const front = !!this.pacing.stormFront;
    if (heroPos && heroPos.x > STORM_X - (front ? 90 : 50) && this._stormColliders.length) {
      this._strikeTimer -= dt;
      if (this._strikeTimer <= 0) {
        this._strikeTimer = (front ? 1.1 : 2.2) + this._rngH() * (front ? 1.5 : 2.6);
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
      // SB-045: charge, then armed strike. The bolt ramps in over the charge
      // lead (telegraph) and fades out after it, so main's damage window is
      // always preceded by something the player could see.
      const age = HAZARD_TTL - h.ttl;
      const charging = age < HAZARD_CHARGE;
      h.armed = !charging;
      const f = charging
        ? age / HAZARD_CHARGE
        : 1 - (age - HAZARD_CHARGE) / (HAZARD_TTL - HAZARD_CHARGE);
      // |sin| strobe: always bright right after a strike, never a long dark gap
      const flick = 0.65 + 0.35 * Math.abs(Math.sin(h.ttl * 45 + h.id * 1.3));
      const gain = (charging ? 0.5 : 1) * f * flick;
      for (let m = 0; m < s.mats.length; m++) s.mats[m].opacity = gain;
      s.light.intensity = 900 * gain;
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
    h.armed = false; // SB-045: arms after HAZARD_CHARGE, see _updateHazards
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

    // Spawn timer: stays quiet until the player's first smash (SB-040 teaching
    // gate) and while the hero sits in the spawn clearing (menus), then
    // tightens gently with elapsed time (difficulty ramp).
    const sdx = hx - SPAWN.x, sdz = hz - SPAWN.z;
    const pair = !!this.pacing.pair; // SB-045: 60 s beat hunts in twos
    if (this._firstSmash && sdx * sdx + sdz * sdz > 400) {
      this._pursuerTimer -= dt;
      if (this._pursuerTimer <= 0) {
        this._spawnPursuer(heroPos);
        if (pair) this._spawnPursuer(heroPos); // second slot if the pool has one
        this._pursuerTimer = Math.max(pair ? 2.8 : 3.4, (pair ? 6.0 : 8.2) - clock * 0.035) + this._rngP() * (pair ? 1.2 : 1.6);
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

  // SB-034: (re)arm the Storm Warden for a seed. Runs at the very end of
  // reset() on its own rng stream, so the city/ring draw sequences are
  // untouched and every seed lays out the same fight twice.
  _resetBoss(seed) {
    const rng = mulberry32((((seed >>> 0) ^ 0xb055) >>> 0) || 1);
    this._bossRng = rng;
    this._bossOrbit = rng() * Math.PI * 2;
    this._bossOrbitSpeed = 0.10 + rng() * 0.06;
    this._bossPhase0 = rng() * Math.PI * 2;
    // landmark reach from the arena centre (the megatower rises 160u+ inside
    // this arena): the orbit and pursuit target are clamped outside it, so
    // the body can never clip a landmark no matter where the hero flies.
    let lmReach = 0;
    for (const c of this.colliders) {
      if (!c.landmark) continue;
      // only landmarks near the arena shape the orbit (the rest are 100s of u
      // away and would otherwise inflate the radius to the whole playfield)
      const nx = Math.max(c.min.x, Math.min(BOSS_CX, c.max.x));
      const nz = Math.max(c.min.z, Math.min(BOSS_CZ, c.max.z));
      if (Math.hypot(nx - BOSS_CX, nz - BOSS_CZ) > BOSS_ARENA_R + 30) continue;
      const fx = Math.max(Math.abs(c.min.x - BOSS_CX), Math.abs(c.max.x - BOSS_CX));
      const fz = Math.max(Math.abs(c.min.z - BOSS_CZ), Math.abs(c.max.z - BOSS_CZ));
      const rr = Math.hypot(fx, fz);
      if (rr > lmReach) lmReach = rr;
    }
    this._bossMinR = Math.min(BOSS_ARENA_R + 14, lmReach + 17);
    this._bossLmReach = lmReach;
    this._bossPatrol = Math.max(BOSS_PATROL + (rng() - 0.5) * 4, this._bossMinR);
    this._bossMaxR = Math.min(BOSS_ARENA_R + 14, this._bossPatrol + 3);
    // hover above every roof the reachable path + body can cover (landmarks
    // are excluded: the annulus above keeps them out from under the body).
    // Only towers whose radial span overlaps the flight corridor matter --
    // a spire inside the orbit or beyond the arena edge never sees the body.
    let maxY = 0;
    const inner = Math.max(0, this._bossMinR - 12);
    const outer = this._bossMaxR + 12;
    for (const c of this.colliders) {
      if (c.landmark) continue;
      const qx = Math.max(c.min.x, Math.min(BOSS_CX, c.max.x));
      const qz = Math.max(c.min.z, Math.min(BOSS_CZ, c.max.z));
      const near = Math.hypot(qx - BOSS_CX, qz - BOSS_CZ); // closest radial distance
      const fx = Math.max(Math.abs(c.min.x - BOSS_CX), Math.abs(c.max.x - BOSS_CX));
      const fz = Math.max(Math.abs(c.min.z - BOSS_CZ), Math.abs(c.max.z - BOSS_CZ));
      const far = Math.hypot(fx, fz); // farthest corner (conservative)
      if (far >= inner && near <= outer && c.max.y > maxY) maxY = c.max.y;
    }
    this._bossHoverY = Math.min(78, Math.max(34, maxY + 14)); // +14: ring C hangs 12 below the centre
    this.boss.pos.set(
      BOSS_CX + Math.cos(this._bossOrbit) * this._bossPatrol,
      this._bossHoverY,
      BOSS_CZ + Math.sin(this._bossOrbit) * this._bossPatrol);
    this._bossGroup.rotation.set(0, 0, 0);
    this.boss.active = false;
    this.boss.hp01 = 1;
    this.boss.phase = 1;
    this._bossInside = false;
    this._bossTimer = BOSS_INTERVAL[1] * 0.5;
    this._bossLight.visible = false;
    for (const slot of this._bossTelePool) {
      slot.rec.active = false; slot.rec.ttl = 0;
      slot.ring.visible = false; slot.beamGroup.visible = false;
      slot.ringMat.opacity = 0; slot.beamMat.opacity = 0; slot.coreMat.opacity = 0;
    }
    this.boss.telegraphs.length = 0;
  }

  // SB-034: Storm Warden per-frame brain + body animation. Zero allocation:
  // the group position IS boss.pos, all math is scalar or on shared temps,
  // and telegraph records live in a preallocated pool (push/pop only when one
  // spawns or slams, exactly like hazards/pursuers).
  _updateBoss(dt, t, heroPos) {
    const b = this.boss, grp = this._bossGroup;
    // ---- phase machine: hp01 is owned by main; phases only advance ----
    let hp = b.hp01;
    if (!Number.isFinite(hp)) hp = 1;
    hp = hp < 0 ? 0 : hp > 1 ? 1 : hp;
    while (b.phase < 3 && hp <= (b.phase === 1 ? 0.66 : 0.33)) {
      b.phase++;
      this.onBossEvent("phase", b);
    }
    const ph = b.phase;
    // ---- engagement edges: arm on arena entry (after the boss gate opens),
    // disarm on exit ----
    if (heroPos) {
      const ax = heroPos.x - BOSS_CX, az = heroPos.z - BOSS_CZ;
      const inside = ax * ax + az * az < BOSS_ARENA_R * BOSS_ARENA_R;
      const gate = !!this.pacing.bossGate; // SB-045: the gate arms the fight
      if (inside && !this._bossInside && gate) { b.active = true; this._bossTimer = 1.1; }
      else if (!inside && this._bossInside) b.active = false;
      if (!gate) b.active = false;
      this._bossInside = inside;
    }
    // ---- patrol: seeded orbit around the arena centre leaning at the hero
    // (the megatower sits inside the orbit: the annulus clamp keeps it out) --
    this._bossOrbit += dt * this._bossOrbitSpeed * (1 + (ph - 1) * 0.55);
    let tx = BOSS_CX + Math.cos(this._bossOrbit) * this._bossPatrol;
    let tz = BOSS_CZ + Math.sin(this._bossOrbit) * this._bossPatrol;
    if (heroPos) {
      const chase = BOSS_CHASE[ph];
      const hx = THREE.MathUtils.clamp(heroPos.x, BOSS_CX - this._bossMaxR, BOSS_CX + this._bossMaxR);
      const hz = THREE.MathUtils.clamp(heroPos.z, BOSS_CZ - this._bossMaxR, BOSS_CZ + this._bossMaxR);
      tx += (hx - tx) * chase;
      tz += (hz - tz) * chase;
    }
    const rx = tx - BOSS_CX, rz = tz - BOSS_CZ;
    const rd = Math.hypot(rx, rz) || 1e-4;
    const rc = Math.max(this._bossMinR, Math.min(this._bossMaxR, rd));
    tx = BOSS_CX + (rx / rd) * rc;
    tz = BOSS_CZ + (rz / rd) * rc;
    const dx = tx - grp.position.x, dz = tz - grp.position.z;
    const dl = Math.hypot(dx, dz);
    const step = Math.min(dl, BOSS_SPEED[ph] * dt);
    if (dl > 1e-4) { grp.position.x += (dx / dl) * step; grp.position.z += (dz / dl) * step; }
    // radial clamp: chord-steering toward a fast-moving target can drift the
    // body inward, so pin it to the safe annulus every frame (cheap hypot)
    const bx = grp.position.x - BOSS_CX, bz = grp.position.z - BOSS_CZ;
    const br = Math.hypot(bx, bz) || 1e-4;
    const bcl = Math.max(this._bossMinR, Math.min(this._bossMaxR, br));
    if (bcl !== br) {
      grp.position.x = BOSS_CX + (bx / br) * bcl;
      grp.position.z = BOSS_CZ + (bz / br) * bcl;
    }
    grp.position.y = this._bossHoverY + Math.sin(t * 0.8 + this._bossPhase0) * 1.3;
    if (heroPos) grp.rotation.y = Math.atan2(heroPos.x - grp.position.x, heroPos.z - grp.position.z);
    else grp.rotation.y += dt * 0.2;
    grp.rotation.z = Math.sin(t * 0.7 + this._bossPhase0) * 0.04;
    // ---- body animation (always on: the Warden is alive before the fight) --
    this._bossRingA.rotation.y += dt * (0.6 + ph * 0.25);
    this._bossRingB.rotation.y -= dt * (0.4 + ph * 0.2);
    this._bossRingC.rotation.y += dt * (0.9 + ph * 0.3);
    const fp = 1 + Math.sin(t * 3.1) * 0.07 + (ph - 1) * 0.05;
    this._bossFins.scale.set(fp, 1 + Math.sin(t * 2.3) * 0.1, fp);
    this._bossFinMat.opacity = 0.4 + 0.18 * Math.sin(t * 2.7) + 0.08 * (ph - 1);
    this._bossGlowMat.opacity = 0.8 + 0.2 * Math.sin(t * 4.0);
    this._bossEyeGlow.material.opacity = 0.35 + 0.15 * Math.sin(t * 2.4);
    const es = 3.8 + Math.sin(t * 2.4) * 0.7 + (ph - 1) * 0.8;
    this._bossEyeGlow.scale.set(es, es, 1);
    // the point light is a real per-fragment cost in every lit material, so it
    // only burns while the encounter is engaged (menus/free flight stay free)
    this._bossLight.visible = b.active;
    if (b.active) this._bossLight.intensity = 420 + 180 * Math.sin(t * 2.4) + (ph - 1) * 160;
    this._bossRingMat.emissive.copy(this._bossRingBase).lerp(this._bossRingHot, (ph - 1) * 0.5);
    this._bossRingMat.emissiveIntensity = 2.2 + Math.sin(t * 3.3) * 0.4;
    // ---- attack cadence: only while engaged ----
    if (b.active) {
      this._bossTimer -= dt;
      if (this._bossTimer <= 0) {
        this._bossTimer = BOSS_INTERVAL[ph] * (0.85 + this._bossRng() * 0.3);
        const n = BOSS_VOLLEY[ph];
        for (let i = 0; i < n; i++) this._spawnBossTelegraph(i, ph, heroPos);
      }
    }
    // ---- telegraphs: charge visuals, then one slam event + swap-remove ----
    const tele = b.telegraphs;
    for (let i = tele.length - 1; i >= 0; i--) {
      const rec = tele[i], slot = rec._slot;
      rec.ttl -= dt;
      if (rec.ttl <= 0) {
        this.onBossEvent("slam", rec);
        slot.ring.visible = false;
        slot.beamGroup.visible = false;
        slot.ringMat.opacity = 0;
        slot.beamMat.opacity = 0;
        slot.coreMat.opacity = 0;
        rec.active = false;
        tele[i] = tele[tele.length - 1];
        tele.pop();
        continue;
      }
      const f = 1 - rec.ttl / rec._maxTtl; // 0 -> 1 over the charge
      const pulse = 0.75 + 0.25 * Math.sin(t * 18 + rec._maxTtl * 7);
      // the decal texture's warning ring sits at ~0.455 of the plane half
      // extent, so scale by radius/0.455 to make the ring match the radius
      slot.ring.scale.setScalar(rec.radius * (1.3 + 0.9 * f));
      slot.ringMat.opacity = (0.25 + 0.6 * f) * pulse;
      // SB-045: every telegraph now shows its charged column. At chase distance
      // the ground ring can sit below the camera frame while the column stays
      // readable from altitude; "beam" kinds simply burn brighter.
      if (rec.kind === "beam") {
        slot.beamMat.opacity = (0.1 + 0.4 * f * f) * pulse;
        slot.coreMat.opacity = (0.2 + 0.7 * f * f) * pulse;
      } else {
        slot.beamMat.opacity = (0.05 + 0.18 * f * f) * pulse;
        slot.coreMat.opacity = (0.08 + 0.3 * f * f) * pulse;
      }
    }
  }

  // SB-034: pull a pooled telegraph slot, aim a slam at the hero (scattered by
  // the boss's own seeded stream, clamped inside the arena), and light its
  // ground ring / charged beam. Fires onBossEvent("telegraph", record).
  _spawnBossTelegraph(i, ph, heroPos) {
    let slot = null;
    for (let s = 0; s < this._bossTelePool.length; s++) {
      if (!this._bossTelePool[s].rec.active) { slot = this._bossTelePool[s]; break; }
    }
    if (!slot) return;
    const rng = this._bossRng, rec = slot.rec;
    let x = heroPos ? heroPos.x : BOSS_CX, z = heroPos ? heroPos.z : BOSS_CZ;
    const spread = 8 + i * 6;
    x += (rng() - 0.5) * spread * 2;
    z += (rng() - 0.5) * spread * 2;
    const dx = x - BOSS_CX, dz = z - BOSS_CZ;
    const dd = Math.hypot(dx, dz), maxR = BOSS_ARENA_R - BOSS_SLAM_R[ph];
    if (dd > maxR) { x = BOSS_CX + (dx / dd) * maxR; z = BOSS_CZ + (dz / dd) * maxR; }
    const gy = this._roofAt(x, z) + 0.14; // land on the roof, not inside the tower
    rec.pos.set(x, gy, z);
    rec.radius = BOSS_SLAM_R[ph];
    rec.kind = ph >= 2 && i % 2 === 0 ? "beam" : "ring";
    rec._maxTtl = BOSS_CHARGE[ph] + i * 0.16; // volley slams stagger, readable
    rec.ttl = rec._maxTtl;
    rec.active = true;
    slot.ring.position.set(x, gy, z);
    slot.ring.scale.setScalar(rec.radius * 1.3);
    slot.ring.visible = true;
    slot.ringMat.opacity = 0.35;
    // SB-045: charged column from the Warden's eye down to the marked point for
    // every kind (the ring alone can leave the frame at chase distance). The
    // cylinder pivots at its base, so orient it along the boss -> ground vector
    // and scale it to the distance: one quaternion, zero allocation.
    const bx = this._bossGroup.position.x, by = this._bossGroup.position.y, bz = this._bossGroup.position.z;
    slot.beamGroup.position.set(x, gy, z);
    this._bossBeamDir.set(bx - x, by - gy, bz - z);
    const bl = this._bossBeamDir.length() || 1;
    this._bossBeamDir.multiplyScalar(1 / bl);
    this._bossBeamQuat.setFromUnitVectors(this._bossUp, this._bossBeamDir);
    slot.beamGroup.quaternion.copy(this._bossBeamQuat);
    slot.beam.scale.y = bl;
    slot.core.scale.y = bl;
    slot.beamGroup.visible = true;
    this.boss.telegraphs.push(rec);
    this.onBossEvent("telegraph", rec);
  }

  // SB-040: guide ribbon. Walks the next 4 untaken rings in course order and
  // lays elongated motes along each gap, flowing forward with time. Matrices go
  // into a fixed 24-instance pool: zero allocation per frame, one draw call.
  _updateGuide(t) {
    const order = this._courseOrder;
    if (!order) return;
    const rings = this.rings, n = order.length, gi = this._guideIdx;
    let c = 0, k = this._nextIdx;
    while (c < 4 && k < this._nextIdx + n) {
      const r = rings[order[k % n]];
      if (!r.taken) gi[c++] = order[k % n];
      k++;
    }
    let idx = 0;
    const segs = Math.min(GUIDE_SEGMENTS, Math.max(0, c - 1));
    for (let s = 0; s < segs; s++) {
      const a = rings[gi[s]].pos, b = rings[gi[s + 1]].pos;
      let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl; dy /= dl; dz /= dl;
      _q.setFromUnitVectors(this._guideZ, _v1.set(dx, dy, dz));
      const sc = s === 0 ? 1 : s === 1 ? 0.78 : 0.62;
      for (let d = 0; d < GUIDE_PER_SEG; d++) {
        const f = ((d / GUIDE_PER_SEG) + t * 0.35 + s * 0.2) % 1;
        _v2.copy(a).lerp(b, f);
        _s.setScalar(sc * (0.55 + 0.45 * Math.sin(Math.PI * f)));
        _m4.compose(_v2, _q, _s);
        this._guideMesh.setMatrixAt(idx++, _m4);
      }
    }
    // park unused motes far below the playfield at zero scale
    _v2.set(0, -100, 0);
    _s.set(0, 0, 0);
    for (; idx < GUIDE_COUNT; idx++) { _m4.compose(_v2, _q, _s); this._guideMesh.setMatrixAt(idx, _m4); }
    this._guideMesh.instanceMatrix.needsUpdate = true;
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
