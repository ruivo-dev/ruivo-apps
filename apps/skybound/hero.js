// SB-002 owns this file. Contract: docs/skybound-design.md
// Spring-damper flight model + procedural hero + verlet cape (8x6, pinned at shoulders).
// SB-036: combat moves on the same rig - playStrike("punch"|"kick"|"dive") with
// windup/contact/recover easing, a one-shot strikeContact window, hitstop(ms)
// that holds the pose while the cape keeps flowing, and a 3-hit chain.
// Forward is -Z world (camera behind hero at +Z). Input {mx,my,thrust,dash(edge),brake}
// with mx=my=0..±1 strafe/lift. upgrades = multipliers set by main from meta
// (thrust scales thrust accel + cruise cap; dash divides cooldown and boosts impulse).
import * as THREE from "./three.module.min.js";
import { HeroModel } from "./hero-model.js";

const RADIUS = 0.85;
const GRAVITY_LITE = 3.2;          // gentle sink; pitch-up easily overcomes it, dives still gain speed
const CRUISE_MAX = 33;             // x upgrades.thrust, target speed at full throttle
const HARD_MAX = 68;
// --- SB-028 flight v3: velocity-target steering -----------------------------
// The hero flies where she points: turn input drives a smoothed yaw RATE (roll
// banks proportionally to it), pitch input tilts the flight vector (climb/dive,
// limited), and the velocity springs onto that nose direction instead of being
// shoved by raw accel. Inputs feel immediate, the path stays smooth.
const TURN_RATE = 1.9;             // rad/s of yaw at full turn deflection
const TURN_RESPONSE = 6.5;         // 1/s smoothing of the yaw rate (bank follows it)
const PITCH_UP_MAX = 0.62;         // rad, climb limit
const PITCH_DOWN_MAX = 0.98;       // rad, dive limit
const PITCH_RESPONSE = 7;          // 1/s pitch smoothing
const PITCH_AUTOLEVEL = 1.1;       // 1/s return to level when the stick is centred
const SPEED_SPRING = 4.2;          // 1/s pull toward the target speed
const SPEED_DECAY = 0.85;          // 1/s bleed of excess speed (dash punch survives)
const LATERAL_GRIP = 7.5;          // 1/s kill of sideways slip (carve, never drift)
const DIVE_GAIN = 15;              // extra target speed pointing downhill
const CLIMB_COST = 9;              // target-speed penalty pointing uphill
const BANK_GAIN = 0.34;            // hero roll per rad/s of yaw rate (roll ∝ yaw rate)
const DASH_COOLDOWN = 2.2;         // / upgrades.dash
const DASH_IMPULSE = 25;           // * (0.7 + 0.3*upgrades.dash)
const WALL_HIT_SPEED = 11;         // normal impact above this = wallHit event + velocity kill
const NEAR_MISS_DIST = 2.2;
const NEAR_MISS_SPEED = 17;
const NEAR_MISS_COOLDOWN = 1.4;
const WALL_HIT_COOLDOWN = 0.4;
// SB-024 stunts: readable animation layered on the SB-022 rig.
const BARREL_DUR = 0.35;           // dash barrel roll: one eased revolution, seconds
const VICTORY_RATE = 8;            // additive victory pose blend rate (1/s)

// --- SB-036 combat moves -----------------------------------------------------
// A strike is a short keyed pose over the flight pose: anticipation -> contact
// (held for the contact window) -> recovery. Strike poses take precedence over
// the barrel roll; the roll's clock pauses and resumes after the strike.
const STRIKE_CHAIN = ["punch", "punch", "kick"]; // 3-hit chain inside the window
const STRIKE_CHAIN_WINDOW = 0.5;   // s from a strike's start to chain the next
const STRIKE_CONTACT = 0.06;       // s strikeContact reads true (main hits once)
const HITSTOP_MAX = 0.5;           // s cap for one hitstop request
// Pose channels in one fixed order, so the per-frame pose blend is a flat loop
// over a preallocated Float32Array (zero allocations).
const P_ALX = 0, P_ALZ = 1, P_EL = 2;   // left shoulder x/z, elbow x
const P_ARX = 3, P_ARZ = 4, P_ER = 5;   // right shoulder x/z, elbow x
const P_HL = 6, P_KL = 7;               // left hip x, knee x
const P_HR = 8, P_KR = 9;               // right hip x, knee x
const P_TWIST = 10, P_BODYX = 11;       // body yaw / pitch offsets
const P_HEADY = 12, P_HEADX = 13;       // head yaw / pitch
const STRIKE_FIELDS = 14;
const ZERO_POSE = new Array(STRIKE_FIELDS).fill(0);
// dur = whole move; contactStart..contactEnd = the ~60ms damage window;
// anticip = cocked pose, contact = extended pose. All seconds / radians.
const STRIKE_DEFS = {
  punch: {
    dur: 0.18, anticipEnd: 0.05, contactStart: 0.065, contactEnd: 0.065 + STRIKE_CONTACT,
    anticip: [0.9, -0.3, -1.0, -0.8, 0.5, 1.6, 0.25, -0.5, -0.2, -0.6, -0.35, -0.08, 0.28, 0.04],
    contact: [-0.35, -0.5, -1.7, 1.65, -0.15, -0.08, 0.5, -0.3, -0.4, -0.85, 0.45, 0.1, -0.3, -0.06],
  },
  kick: {
    dur: 0.22, anticipEnd: 0.07, contactStart: 0.085, contactEnd: 0.085 + STRIKE_CONTACT,
    anticip: [0.55, -0.5, -1.1, 0.35, 0.5, -1.2, -0.15, -0.3, 1.2, -1.9, -0.18, -0.12, 0.12, 0.08],
    contact: [-0.65, -0.8, -0.5, -0.5, 0.85, -0.55, -0.55, -1.15, 2.2, -0.06, 0.15, 0.28, -0.08, -0.1],
  },
  dive: {
    dur: 0.3, anticipEnd: 0.09, contactStart: 0.11, contactEnd: 0.11 + STRIKE_CONTACT,
    anticip: [-0.75, -0.4, -1.5, -0.75, 0.4, -1.5, 0.95, -1.7, 0.95, -1.7, 0, -0.2, 0, 0.18],
    contact: [2.35, 0.15, 0.05, 2.35, -0.15, 0.05, -0.55, -0.15, -0.55, -0.15, 0, 0.14, 0, -0.22],
  },
};
const smooth01 = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const easeOutCubic = (u) => 1 - (1 - clamp(u, 0, 1)) ** 3;

const CAPE_COLS = 8, CAPE_ROWS = 6;
// SB-010: wider pin spacing (past the shoulder pivots at ±0.47) + longer cape so
// it clears the torso silhouette from the chase cam instead of bunching at the pins.
const CAPE_W = 0.86, CAPE_L = 1.65;
const CAPE_DX = CAPE_W / (CAPE_COLS - 1), CAPE_DY = CAPE_L / (CAPE_ROWS - 1);
const CAPE_ITER = 3;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dampRate = (rate, dt) => 1 - Math.exp(-rate * dt);

export class Hero {
  constructor(scene) {
    this.position = new THREE.Vector3(0, 14, 10);
    this.velocity = new THREE.Vector3();
    this.upgrades = { thrust: 1, dash: 1 };
    this.onEvent = () => {};

    // --- flight state ---
    this.forward = new THREE.Vector3(0, 0, -1); // unit nose direction, for the camera (SB-028)
    this._dashT = 0;               // time left on cooldown
    this._dashCd = DASH_COOLDOWN;  // duration of current cooldown (for dashReady01)
    this._time = 0;
    this._wallHitReadyAt = 0;
    this._nearMissReadyAt = 0;
    this._yaw = 0; this._pitch = 0; this._roll = 0;
    this._yawRate = 0;             // smoothed rad/s, bank ∝ this (SB-028)
    this._visPitch = -0.12;        // cosmetic prone lean, separate from the flight pitch
    this._smx = 0; this._smy = 0;
    this._capeSnapped = 0;         // decays; extra cape turbulence right after a dash
    this._barrelT = 0;             // time left on the dash barrel roll
    this._barrelDir = 1;           // roll direction: +1 right dash, -1 left
    this._turnRate = 0;            // smoothed yaw rate (rad/s): hard-turn bank + arm tuck
    this._victoryOn = false;       // game-over pose requested via playVictory()
    this._victory = 0;             // 0..1 eased blend of the additive victory pose

    // --- SB-036 combat state (all predeclared: strikes never add own fields) ---
    this._strikeKind = null;       // active "punch" | "kick" | "dive" or null
    this._strikeT = 0;             // seconds into the active strike (frozen in hitstop)
    this._strikeW = 0;             // 0..1 blend of the strike pose over the flight pose
    this._chainStep = 0;           // 0..2 index into STRIKE_CHAIN
    this._lastStrikeAt = -Infinity; // this._time when the last strike started
    this._hitstopT = 0;            // seconds of hitstop left
    this._poseTime = 0;            // pose clock: stops during hitstop (cape keeps its own)
    this._speedN = 0;              // last normalised speed, for posing during hitstop
    this._spose = new Float32Array(STRIKE_FIELDS); // evaluated strike pose
    this.strikeContact = false;    // true during the contact window (~60ms)

    // --- reusable temps (zero allocations in update) ---
    this._normal = new THREE.Vector3();
    this._probePos = new THREE.Vector3();
    this._probeNormal = new THREE.Vector3();
    this._right = new THREE.Vector3(1, 0, 0);
    this._dashDir = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();
    this._eventData = { speed: 0 };

    // --- SB-038: real hero asset (async) + cape pin cache ---
    this._hitAnimT = 0;              // hit-reaction window for the GLB state map
    this._capeAnchors = [];
    for (let c = 0; c < CAPE_COLS; c++) this._capeAnchors.push(new THREE.Vector3());

    this.group = new THREE.Group();
    this.group.rotation.order = "YXZ"; // yaw, then pitch (prone lean), then roll (bank)
    this._buildBody();
    // SB-038: the rigged GLB loads behind the procedural body and swaps in when
    // ready; on failure the procedural hero simply stays (no pop, no reset).
    this._heroModel = new HeroModel();
    this._heroModel.onReady = () => { this._body.visible = false; };
    this._heroModel.onFail = () => { this._body.visible = true; };
    this.group.add(this._heroModel.group);
    // SB-028 renderer contract: hero parts cast sun shadows (SB-029 owns the
    // receive side on world meshes). Cape stays off: it's a dynamic cloth.
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(this.group);

    this._buildCape(scene);
    this.reset();
  }

  get dashReady01() {
    return this._dashCd > 0 ? clamp(1 - this._dashT / this._dashCd, 0, 1) : 1;
  }

  // SB-024: additive victory pose for the game-over screen (arms up, gentle
  // bob). Holds until the next reset(); safe to call every frame.
  playVictory() {
    this._victoryOn = true;
    this._heroModel?.setVictory(true);
  }

  // SB-036: start a strike ("punch" | "kick" | "dive"). Returns true when one
  // started. A strike is committed through its contact window; re-triggering
  // during the recovery (or within STRIKE_CHAIN_WINDOW after starting one)
  // chains punch -> punch -> kick. Explicit kick/dive reset the chain.
  playStrike(kind) {
    const req = kind === "kick" || kind === "dive" ? kind : "punch";
    if (this._hitstopT > 0) return false; // committed while the impact holds
    if (this._strikeKind) {
      const def = STRIKE_DEFS[this._strikeKind];
      if (this._strikeT < def.contactEnd) return false; // still winding up / hitting
    }
    const withinWindow = this._time - this._lastStrikeAt <= STRIKE_CHAIN_WINDOW;
    if (req === "punch") {
      this._chainStep = withinWindow && this._chainStep < 2 ? this._chainStep + 1 : 0;
    } else {
      this._chainStep = 0;
    }
    const play = req === "punch" && this._chainStep === 2 ? STRIKE_CHAIN[2] : req;
    this._strikeKind = play;
    this._strikeT = 0;
    this._lastStrikeAt = this._time;
    this.strikeContact = false;
    this._heroModel?.playOneShot(play === "kick" ? "strike_kick" : "strike_punch");
    return true;
  }

  get striking() {
    return this._strikeKind !== null;
  }

  // SB-036: freeze the hero's pose and simulation for ms milliseconds (max-
  // combined, like every hitstop), while the cape keeps flowing in update().
  hitstop(ms) {
    const s = Math.min(HITSTOP_MAX, Math.max(0, Number(ms) || 0) / 1000);
    this._hitstopT = Math.max(this._hitstopT, s);
  }

  // Advance the strike clock; sets the contact flag exactly once per move.
  _updateStrike(sdt) {
    if (!this._strikeKind) { this.strikeContact = false; return; }
    this._strikeT += sdt;
    const def = STRIKE_DEFS[this._strikeKind];
    if (this._strikeT >= def.dur) {
      this._strikeKind = null;
      this._strikeT = def.dur;
      this._strikeW = 0;
      this.strikeContact = false;
      return;
    }
    this.strikeContact = this._strikeT >= def.contactStart && this._strikeT < def.contactEnd;
  }

  // Evaluate the active strike into this._spose + this._strikeW. Reads the
  // frozen strike clock, so a hitstop holds the exact same pose (no allocs).
  _evalStrikePose() {
    const def = STRIKE_DEFS[this._strikeKind];
    const t = this._strikeT;
    let a, b, u;
    if (t < def.anticipEnd) {            // windup: settle into the cocked pose
      a = ZERO_POSE; b = def.anticip; u = smooth01(t / def.anticipEnd);
    } else if (t < def.contactStart) {   // snap: cocked -> extended, fast out
      a = def.anticip; b = def.contact;
      u = easeOutCubic((t - def.anticipEnd) / (def.contactStart - def.anticipEnd));
    } else if (t < def.contactEnd) {     // contact: hold the impact pose
      a = def.contact; b = def.contact; u = 0;
    } else {                            // recover: ease back to the flight pose
      a = def.contact; b = ZERO_POSE;
      u = smooth01((t - def.contactEnd) / (def.dur - def.contactEnd));
    }
    const P = this._spose;
    for (let i = 0; i < STRIKE_FIELDS; i++) P[i] = a[i] + (b[i] - a[i]) * u;
    this._strikeW = t < def.anticipEnd
      ? smooth01(t / def.anticipEnd)
      : t < def.contactEnd ? 1
        : 1 - smooth01((t - def.contactEnd) / (def.dur - def.contactEnd));
  }

  // ---------- procedural hero v2 (SB-022) ----------
  // Local space: +Y feet->head, facing -Z, back +Z. Stylised caped-superhero
  // proportions (head ~1/5 of height), helmet + visor + hair tuft, gloves,
  // boots, belt emblem, chest badge, thruster backpack. Limbs are grouped
  // pivots (shoulder->elbow, hip->knee) so the velocity poses read as
  // animation instead of a stickman. Flat-shaded neon palette.
  _buildBody() {
    const suit = new THREE.MeshStandardMaterial({ color: 0xff5a3c, roughness: 0.5, flatShading: true });
    const suitDark = new THREE.MeshStandardMaterial({ color: 0x1e2b4a, roughness: 0.62, flatShading: true });
    const skin = new THREE.MeshStandardMaterial({ color: 0xf2b98a, roughness: 0.72 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x6b3f1d, roughness: 0.9, flatShading: true });
    const accent = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 1.1, roughness: 0.35 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.42, metalness: 0.3, flatShading: true });
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this._visorMat = accent;

    this._body = new THREE.Group(); // bob applied here so this.position stays exact
    this.group.add(this._body);

    // --- torso: broad chest over a narrow waist, hero trunks + belt ---
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), suit);
    chest.scale.set(1.2, 1.0, 0.82); chest.position.y = 0.42; this._body.add(chest);
    const abs = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.34, 12), suitDark);
    abs.position.y = 0.03; this._body.add(abs);
    const hips = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 9), suit);
    hips.scale.set(1.08, 0.72, 0.88); hips.position.y = -0.2; this._body.add(hips);

    // chest badge: gold ring + cyan core
    const badgeRing = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.024, 6, 12), gold);
    badgeRing.position.set(0, 0.48, -0.24); this._body.add(badgeRing);
    const badgeCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), accent);
    badgeCore.scale.set(1, 1.25, 0.45); badgeCore.position.set(0, 0.48, -0.255); this._body.add(badgeCore);

    // belt + buckle emblem
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.11, 14), gold);
    belt.position.y = -0.08; this._body.add(belt);
    const buckleGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055), accent);
    buckleGem.scale.set(1.1, 1.2, 0.5); buckleGem.position.set(0, -0.08, -0.25); this._body.add(buckleGem);

    // shoulder pads live on the arm rig (see _buildArm) so they follow the arm.

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.035, 6, 12), suitDark);
    collar.rotation.x = Math.PI / 2; collar.position.y = 0.68; this._body.add(collar);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.14, 10), suitDark);
    neck.position.y = 0.72; this._body.add(neck);

    // --- head: face + helmet cap/back shell + cyan eye visor + hair tuft ---
    this._head = new THREE.Group(); this._head.position.y = 0.88; this._body.add(this._head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 11), skin);
    skull.position.set(0, 0.13, -0.01); this._head.add(skull);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 8), skin);
    jaw.scale.set(0.95, 0.8, 0.9); jaw.position.set(0, 0.02, -0.02); this._head.add(jaw);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), skin);
    nose.position.set(0, 0.1, -0.215); this._head.add(nose);
    // cap stops above the visor so the face reads; a back shell covers the nape
    const helmetTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.245, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), suitDark);
    helmetTop.position.set(0, 0.14, 0.02); this._head.add(helmetTop);
    const helmetBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.245, 16, 10, 0, Math.PI, 0, Math.PI * 0.72), suitDark);
    helmetBack.position.set(0, 0.14, 0.02); this._head.add(helmetBack);
    // ear guards close the side gap between cap and back shell
    const earGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.05, 10);
    const earL = new THREE.Mesh(earGeo, suitDark);
    earL.rotation.z = Math.PI / 2; earL.position.set(-0.2, 0.14, 0.0); this._head.add(earL);
    const earR = new THREE.Mesh(earGeo, suitDark);
    earR.rotation.z = Math.PI / 2; earR.position.set(0.2, 0.14, 0.0); this._head.add(earR);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), accent);
    visor.scale.set(1.0, 0.3, 0.45); visor.position.set(0, 0.18, -0.17); this._head.add(visor);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.04, 0.07), suit);
    brow.position.set(0, 0.235, -0.16); brow.rotation.x = -0.3; this._head.add(brow);
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.26, 6), suit);
    crest.rotation.x = 1.35; crest.position.set(0, 0.38, 0.05); this._head.add(crest);
    // hair tuft: spikes poking out under the helmet rim at the back, swept down
    const tuftA = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 5), hairMat);
    tuftA.rotation.set(2.35, 0, 0.3); tuftA.position.set(-0.06, 0.13, 0.16); this._head.add(tuftA);
    const tuftB = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.15, 5), hairMat);
    tuftB.rotation.set(2.45, 0, -0.35); tuftB.position.set(0.06, 0.11, 0.17); this._head.add(tuftB);

    // --- arms: shoulder pivot -> upper arm -> elbow pivot -> forearm + glove ---
    const upperGeo = new THREE.CapsuleGeometry(0.085, 0.2, 4, 8);
    const foreGeo = new THREE.CapsuleGeometry(0.075, 0.18, 4, 8);
    const gloveGeo = new THREE.SphereGeometry(0.095, 10, 8);
    const cuffGeo = new THREE.CylinderGeometry(0.1, 0.085, 0.07, 10);
    this._armL = this._buildArm(-1, upperGeo, foreGeo, gloveGeo, cuffGeo, suit, suitDark, gold);
    this._armR = this._buildArm(1, upperGeo, foreGeo, gloveGeo, cuffGeo, suit, suitDark, gold);

    // --- legs: hip pivot -> thigh -> knee pivot -> shin + boot ---
    const thighGeo = new THREE.CapsuleGeometry(0.115, 0.24, 4, 8);
    const shinGeo = new THREE.CapsuleGeometry(0.09, 0.18, 4, 8);
    const footGeo = new THREE.BoxGeometry(0.17, 0.14, 0.28);
    const toeGeo = new THREE.SphereGeometry(0.085, 10, 8);
    const bootCuffGeo = new THREE.CylinderGeometry(0.105, 0.115, 0.1, 10);
    this._legL = this._buildLeg(-1, thighGeo, shinGeo, footGeo, toeGeo, bootCuffGeo, suit, suitDark, gold);
    this._legR = this._buildLeg(1, thighGeo, shinGeo, footGeo, toeGeo, bootCuffGeo, suit, suitDark, gold);

    // --- thruster backpack: the flight source, with animated exhaust cones ---
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.44, 0.16), suitDark);
    pack.position.set(0, 0.42, 0.3); this._body.add(pack);
    const finGeo = new THREE.BoxGeometry(0.06, 0.3, 0.2);
    const finL = new THREE.Mesh(finGeo, suit); finL.position.set(-0.24, 0.44, 0.32); finL.rotation.z = 0.18; this._body.add(finL);
    const finR = new THREE.Mesh(finGeo, suit); finR.position.set(0.24, 0.44, 0.32); finR.rotation.z = -0.18; this._body.add(finR);
    const nozzleGeo = new THREE.CylinderGeometry(0.075, 0.06, 0.12, 10);
    const nozzleL = new THREE.Mesh(nozzleGeo, gold); nozzleL.position.set(-0.13, 0.2, 0.36); this._body.add(nozzleL);
    const nozzleR = new THREE.Mesh(nozzleGeo, gold); nozzleR.position.set(0.13, 0.2, 0.36); this._body.add(nozzleR);
    const flameGeo = new THREE.ConeGeometry(0.055, 0.34, 8);
    flameGeo.rotateX(Math.PI);      // tip points -Y (away from the nozzle)
    flameGeo.translate(0, -0.17, 0); // origin at the nozzle mouth so scale.y stretches the trail
    this._flameL = new THREE.Mesh(flameGeo, flameMat); this._flameL.position.set(-0.13, 0.16, 0.36); this._body.add(this._flameL);
    this._flameR = new THREE.Mesh(flameGeo, flameMat); this._flameR.position.set(0.13, 0.16, 0.36); this._body.add(this._flameR);
  }

  _buildArm(side, upperGeo, foreGeo, gloveGeo, cuffGeo, suit, dark, gold) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.4, 0.6, 0);
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), dark);
    pad.scale.set(1.1, 0.75, 1); pad.position.y = 0.02; shoulder.add(pad);
    const upper = new THREE.Mesh(upperGeo, suit);
    upper.position.y = -0.17; shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -0.32; shoulder.add(elbow);
    const fore = new THREE.Mesh(foreGeo, suit);
    fore.position.y = -0.15; elbow.add(fore);
    const cuff = new THREE.Mesh(cuffGeo, gold);
    cuff.position.y = -0.26; elbow.add(cuff);
    const gauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.16, 10), dark);
    gauntlet.position.y = -0.33; elbow.add(gauntlet);
    const glove = new THREE.Mesh(gloveGeo, dark);
    glove.scale.set(1.05, 1.2, 1); glove.position.y = -0.44; elbow.add(glove);
    this._body.add(shoulder);
    return { shoulder, elbow };
  }

  _buildLeg(side, thighGeo, shinGeo, footGeo, toeGeo, cuffGeo, suit, dark, gold) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.17, -0.26, 0);
    const thigh = new THREE.Mesh(thighGeo, suit);
    thigh.position.y = -0.17; hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.y = -0.36; hip.add(knee);
    const shin = new THREE.Mesh(shinGeo, suit);
    shin.position.y = -0.16; knee.add(shin);
    // tall hero boot: gold cuff at the top, dark shaft, chunky foot + gold toe
    const cuff = new THREE.Mesh(cuffGeo, gold);
    cuff.position.y = -0.08; knee.add(cuff);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.13, 0.24, 10), dark);
    shaft.position.y = -0.2; knee.add(shaft);
    const foot = new THREE.Mesh(footGeo, dark);
    foot.position.set(0, -0.4, -0.05); knee.add(foot);
    const toe = new THREE.Mesh(toeGeo, gold);
    toe.scale.set(1, 0.75, 1); toe.position.set(0, -0.42, -0.18); knee.add(toe);
    this._body.add(hip);
    return { hip, knee };
  }

  // ---------- verlet cape (world space, pinned top row at the shoulders) ----------
  _buildCape(scene) {
    const n = CAPE_COLS * CAPE_ROWS;
    this._capePos = []; this._capePrev = [];
    for (let i = 0; i < n; i++) { this._capePos.push(new THREE.Vector3()); this._capePrev.push(new THREE.Vector3()); }
    this._capeCons = [];
    const idx = (c, r) => r * CAPE_COLS + c;
    // SB-010: trapezoid rest shape — rows widen toward the tip (x1.35) so the
    // cape reads as a flared superhero silhouette from behind instead of a
    // constant-width ribbon. Rest lengths come from the flared rest grid;
    // pins stay at CAPE_W spacing on the top row.
    const restX = (c, r) => {
      const w = CAPE_W * (1 + 0.35 * (r / (CAPE_ROWS - 1)));
      return -w / 2 + c * (w / (CAPE_COLS - 1));
    };
    const restLen = (c1, r1, c2, r2) =>
      Math.hypot(restX(c2, r2) - restX(c1, r1), (r2 - r1) * CAPE_DY);
    for (let r = 0; r < CAPE_ROWS; r++) for (let c = 0; c < CAPE_COLS; c++) {
      if (c < CAPE_COLS - 1) this._capeCons.push([idx(c, r), idx(c + 1, r), restLen(c, r, c + 1, r)]);
      if (r < CAPE_ROWS - 1) this._capeCons.push([idx(c, r), idx(c, r + 1), restLen(c, r, c, r + 1)]);
      if (c < CAPE_COLS - 1 && r < CAPE_ROWS - 1) {
        this._capeCons.push([idx(c, r), idx(c + 1, r + 1), restLen(c, r, c + 1, r + 1)]);
        this._capeCons.push([idx(c + 1, r), idx(c, r + 1), restLen(c + 1, r, c, r + 1)]);
      }
    }

    const geo = new THREE.BufferGeometry();
    this._capePosAttr = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    geo.setAttribute("position", this._capePosAttr);
    const tris = [];
    for (let r = 0; r < CAPE_ROWS - 1; r++) for (let c = 0; c < CAPE_COLS - 1; c++) {
      const a = idx(c, r), b = idx(c + 1, r), d = idx(c, r + 1), e = idx(c + 1, r + 1);
      tris.push(a, d, b, b, d, e);
    }
    geo.setIndex(tris);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xff4d3d, emissive: 0x6b0f16, emissiveIntensity: 0.5,
      roughness: 0.85, side: THREE.DoubleSide,
    });
    this._capeMesh = new THREE.Mesh(geo, mat);
    this._capeMesh.frustumCulled = false;
    scene.add(this._capeMesh);
  }

  // SB-038: refresh the 8 pin positions once per frame. With the GLB active
  // they ride the chest/spine bone so the cape follows the animation; otherwise
  // they use the old shoulder line on the group transform. Zero allocations.
  _fillCapeAnchors() {
    if (this._heroModel && this._heroModel.active
        && this._heroModel.fillCapeAnchors(this._capeAnchors, CAPE_COLS)) return;
    for (let c = 0; c < CAPE_COLS; c++) {
      this._capeAnchors[c].set(-CAPE_W / 2 + c * CAPE_DX, 0.68, 0.42)
        .applyQuaternion(this.group.quaternion)
        .add(this.group.position);
    }
  }

  _capeAnchor(col, out) {
    return out.copy(this._capeAnchors[col]);
  }

  _resetCape() {
    this._fillCapeAnchors();
    for (let r = 0; r < CAPE_ROWS; r++) for (let c = 0; c < CAPE_COLS; c++) {
      const i = r * CAPE_COLS + c;
      if (r === 0) {
        this._tmp.copy(this._capeAnchors[c]);
      } else {
        const w = CAPE_W * (1 + 0.35 * (r / (CAPE_ROWS - 1))); // flared rest grid (see _buildCape)
        this._tmp.set(-w / 2 + c * (w / (CAPE_COLS - 1)), 0.68 - r * CAPE_DY, 0.44 + r * 0.04);
        this._tmp.applyQuaternion(this.group.quaternion).add(this.group.position);
      }
      this._capePos[i].copy(this._tmp);
      this._capePrev[i].copy(this._tmp);
    }
    this._syncCapeMesh();
  }

  _syncCapeMesh() {
    const arr = this._capePosAttr.array;
    for (let i = 0; i < this._capePos.length; i++) {
      const p = this._capePos[i];
      arr[i * 3] = p.x; arr[i * 3 + 1] = p.y; arr[i * 3 + 2] = p.z;
    }
    this._capePosAttr.needsUpdate = true;
    this._capeMesh.geometry.computeVertexNormals();
  }

  // Give free cape points an immediate velocity kick along dir (scaled toward the tip).
  _capeKick(dir, amt) {
    for (let i = CAPE_COLS; i < this._capePos.length; i++) {
      const rowFrac = Math.floor(i / CAPE_COLS) / (CAPE_ROWS - 1);
      this._capePrev[i].addScaledVector(dir, -amt * (0.35 + 0.65 * rowFrac));
      // prev = pos - vel*h  =>  shifting prev by -dir*amt adds +dir velocity
    }
  }

  _updateCape(dt) {
    this._fillCapeAnchors();
    const steps = clamp(Math.ceil(dt / (1 / 120)), 1, 4);
    const h = dt / steps, h2 = h * h;
    // extra damping right after a dash/wall kick eats the whip energy so the
    // cape stretches flat-back and settles instead of flipping over the pins
    const damp = Math.exp(-(4.0 + this._capeSnapped * 9) * h);
    const t = this._time;
    const v = this.velocity;
    // wind blows opposite hero velocity; cape streams behind and sags under its
    // own weight, so at cruise it trails back-and-down (readable from chase cam).
    // SB-010: sag/wind ratio tuned so at cruise the cape streams ~30deg below
    // horizontal — just shallower than the prone body axis (~25deg at full
    // pitch) plus the pin offset off the back, so it hangs clear behind the
    // torso/legs instead of crossing them like a mat, while still angled
    // down enough to keep its length on screen from the chase cam. Faster
    // (dash) flattens it toward horizontal: the snap.
    const windX = -v.x * 1.7, windY = -v.y * 0.3, windZ = -v.z * 1.7;
    const speed = v.length();
    const turbBase = 2.5 + speed * 0.38 + this._capeSnapped * 6;

    for (let s = 0; s < steps; s++) {
      // pin top row to shoulders
      for (let c = 0; c < CAPE_COLS; c++) {
        this._capeAnchor(c, this._tmp);
        this._capePos[c].copy(this._tmp);
        this._capePrev[c].copy(this._tmp);
      }
      for (let i = CAPE_COLS; i < this._capePos.length; i++) {
        const p = this._capePos[i], pv = this._capePrev[i];
        const row = Math.floor(i / CAPE_COLS), col = i % CAPE_COLS;
        const rowFrac = row / (CAPE_ROWS - 1);
        const turb = turbBase * rowFrac;
        const ax = windX + Math.sin(t * 7.3 + col * 1.7 + row * 1.3 + s) * turb * 0.85;
        // vertical turbulence kept low: at the old 0.7x it lifted/curled the tip
        // back up over the shoulders after a dash instead of snapping flat-back
        const ay = -19 + windY * 0.5 + Math.sin(t * 9.1 + row * 2.2 + col * 0.6) * turb * 0.55;
        // ripple travels pin->tip (phase walks down the rows) + flutter across cols
        const az = windZ + Math.sin(t * 6.5 - row * 1.6 + col * 0.7) * turb * 0.85;
        // SB-010: damp velocity RELATIVE to the hero, not absolute. Absolute
        // damping reads as a ~3.2x headwind on co-moving points (at cruise
        // ~118 accel vs 19 gravity) and blew the cape flat toward the chase
        // camera — the bunching. Relative damping leaves that job to the
        // explicit wind term above, so sag/wind ratio actually sets the angle.
        const vx = (p.x - pv.x - v.x * h) * damp + v.x * h;
        const vy = (p.y - pv.y - v.y * h) * damp + v.y * h;
        const vz = (p.z - pv.z - v.z * h) * damp + v.z * h;
        pv.copy(p);
        p.x += vx + ax * h2; p.y += vy + ay * h2; p.z += vz + az * h2;
        if (p.y < 0.12) p.y = 0.12; // never drape through the ground plane
      }
      for (let it = 0; it < CAPE_ITER; it++) {
        for (let k = 0; k < this._capeCons.length; k++) {
          const con = this._capeCons[k];
          const a = this._capePos[con[0]], b = this._capePos[con[1]];
          this._tmp.set(b.x - a.x, b.y - a.y, b.z - a.z);
          const d = this._tmp.length() || 1e-6;
          const diff = (d - con[2]) / d;
          const aPinned = con[0] < CAPE_COLS, bPinned = con[1] < CAPE_COLS;
          if (aPinned && bPinned) continue;
          if (aPinned) { b.addScaledVector(this._tmp, -diff); }
          else if (bPinned) { a.addScaledVector(this._tmp, diff); }
          else { a.addScaledVector(this._tmp, diff * 0.5); b.addScaledVector(this._tmp, -diff * 0.5); }
        }
        for (let c = 0; c < CAPE_COLS; c++) { // re-pin after each iteration
          this._capeAnchor(c, this._tmp);
          this._capePos[c].copy(this._tmp);
        }
        for (let i = CAPE_COLS; i < this._capePos.length; i++) {
          if (this._capePos[i].y < 0.12) this._capePos[i].y = 0.12;
        }
      }
    }
    this._syncCapeMesh();
  }

  reset(spawn) {
    if (spawn) this.position.copy(spawn); else this.position.set(0, 14, 10);
    this.velocity.set(0, 0, 0);
    this._dashT = 0; this._dashCd = DASH_COOLDOWN;
    this._time = 0; this._capeSnapped = 0;
    this._wallHitReadyAt = 0; this._nearMissReadyAt = 0;
    this._yaw = 0; this._pitch = 0; this._roll = 0;
    this._yawRate = 0; this._visPitch = -0.12;
    this.forward.set(0, 0, -1);
    this._smx = 0; this._smy = 0;
    this._barrelT = 0; this._barrelDir = 1;
    this._turnRate = 0;
    this._victoryOn = false; this._victory = 0;
    this._hitAnimT = 0;
    this._heroModel.reset();
    // SB-036: drop any strike/chain/hitstop so a new run starts neutral.
    this._strikeKind = null; this._strikeT = 0; this._strikeW = 0;
    this.strikeContact = false;
    this._chainStep = 0; this._lastStrikeAt = -Infinity;
    this._hitstopT = 0; this._poseTime = 0; this._speedN = 0;
    this._spose.fill(0);
    this.group.position.copy(this.position);
    this.group.rotation.set(this._visPitch, this._yaw, this._roll);
    this.group.updateMatrixWorld(true);
    this._resetCape();
    this._pose(0, 0);
  }

  update(dt, input, world) {
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.05); // clamp physics dt; cape substeps further (stable at spikes)
    this._time += dt; // always runs: cape turbulence and chain windows use it
    // SB-036 hitstop: hold the pose and the simulation, but keep the cape
    // flowing (verlet keeps integrating from the frozen velocity + wind).
    if (this._hitstopT > 0) {
      this._hitstopT = Math.max(0, this._hitstopT - dt);
      this._updateStrike(0);
      this.group.position.copy(this.position);
      this._pose(0, this._speedN);
      if (dt > 0) this._updateCape(dt);
      return;
    }
    this._poseTime += dt; // pose clock: frozen by hitstop, drives limb animation
    this._updateStrike(dt);
    const mx = clamp(input?.mx || 0, -1, 1);
    const my = clamp(input?.my || 0, -1, 1);
    const thrust = !!input?.thrust, brake = !!input?.brake;
    const upT = Math.max(0.05, this.upgrades.thrust || 1);
    const upD = Math.max(0.05, this.upgrades.dash || 1);
    const v = this.velocity;

    if (this._dashT > 0) this._dashT = Math.max(0, this._dashT - dt);
    this._capeSnapped = Math.max(0, this._capeSnapped - dt * 1.6);
    this._victory += ((this._victoryOn ? 1 : 0) - this._victory) * dampRate(VICTORY_RATE, dt);

    // --- SB-028 steering: smoothed yaw RATE (bank ∝ it) + limited flight pitch ---
    this._smx += (mx - this._smx) * dampRate(8, dt);
    this._smy += (my - this._smy) * dampRate(8, dt);
    this._yawRate += (-mx * TURN_RATE - this._yawRate) * dampRate(TURN_RESPONSE, dt);
    this._yaw += this._yawRate * dt;
    const pitchGoal = my >= 0 ? my * PITCH_UP_MAX : my * PITCH_DOWN_MAX;
    const pitchRate = Math.abs(my) < 0.05 ? PITCH_AUTOLEVEL : PITCH_RESPONSE;
    this._pitch += ((Math.abs(my) < 0.05 ? 0 : pitchGoal) - this._pitch) * dampRate(pitchRate, dt);
    this._pitch = clamp(this._pitch, -PITCH_DOWN_MAX, PITCH_UP_MAX);
    const cp = Math.cos(this._pitch);
    this.forward.set(-Math.sin(this._yaw) * cp, Math.sin(this._pitch), -Math.cos(this._yaw) * cp);
    this._right.set(Math.cos(this._yaw), 0, -Math.sin(this._yaw));
    this._turnRate = this._yawRate; // SB-024 pose reads this as the hard-turn signal

    // --- dash (edge-triggered by main): impulse along the nose, steered a touch ---
    if (input?.dash && this._dashT <= 0) {
      this._dashDir.copy(this.forward).addScaledVector(this._right, mx * 0.35);
      this._dashDir.y += my * 0.2;
      this._dashDir.normalize();
      v.addScaledVector(this._dashDir, DASH_IMPULSE * (0.7 + 0.3 * upD));
      const sp = v.length();
      if (sp > HARD_MAX) v.multiplyScalar(HARD_MAX / sp);
      this._dashCd = DASH_COOLDOWN / upD;
      this._dashT = this._dashCd;
      this._capeSnapped = 1;
      this._barrelT = BARREL_DUR;
      this._barrelDir = mx > 0 ? -1 : 1; // roll toward the turn side (right dash = clockwise from behind)
      this._capeKick(this._tmp.set(-this._dashDir.x, -this._dashDir.y, -this._dashDir.z), 0.03);
      this._heroModel?.playOneShot("dash");
      this._eventData.speed = sp;
      this.onEvent("dash", this._eventData);
    }

    // --- velocity-target spring: fly where you point, carve don't drift ---
    // Target speed = throttle (W boosts past cruise, S brakes) × upgrades, plus
    // energy exchange: pointing downhill adds speed, uphill costs it.
    const throttle = Number.isFinite(input?.throttle) ? clamp(input.throttle, -1, 1.35) : (thrust ? 1 : 0.5);
    let speedTarget = CRUISE_MAX * upT * clamp(0.55 + 0.45 * Math.max(0, throttle), 0, 1.45);
    speedTarget += Math.max(0, -this.forward.y) * DIVE_GAIN;
    speedTarget -= Math.max(0, this.forward.y) * CLIMB_COST;
    if (brake) speedTarget = Math.min(speedTarget, 7);
    speedTarget = clamp(speedTarget, 4, HARD_MAX);
    const along = v.dot(this.forward);
    // sideways slip dies fast (a turn carves the path onto the new nose)
    this._tmp2.copy(this.forward).multiplyScalar(along);
    this._tmp.copy(v).sub(this._tmp2);
    v.addScaledVector(this._tmp, -dampRate(LATERAL_GRIP, dt));
    // speed springs to target; overspeed (dash, dive) bleeds slower so punch survives,
    // but braking is authoritative
    const k = brake ? 6 : along > speedTarget ? SPEED_DECAY : SPEED_SPRING;
    v.addScaledVector(this.forward, (speedTarget - along) * dampRate(k, dt));
    // weight + wing lift (at cruise, lift ≈ gravity: level flight holds altitude),
    // and a hover assist that settles the bounce when the stick is centred
    let speed = v.length();
    v.y -= GRAVITY_LITE * dt;
    v.y += Math.min(GRAVITY_LITE, speed * 0.1) * dt;
    if (Math.abs(my) < 0.05 && Math.abs(this._pitch) < 0.08) v.y -= v.y * 1.4 * dt;
    speed = v.length();
    if (speed > HARD_MAX) v.multiplyScalar(HARD_MAX / speed);

    // --- move in substeps so a fast dash cannot tunnel through towers ---
    const dist = v.length() * dt;
    const steps = clamp(Math.ceil(dist / (RADIUS * 0.5)), 1, 10);
    const subDt = dt / steps;
    let hitWall = false;
    for (let s = 0; s < steps; s++) {
      this.position.addScaledVector(v, subDt);
      if (!world) continue;
      if (world.collideSphere(this.position, RADIUS, this._normal)) {
        hitWall = true;
        const vn = v.dot(this._normal);
        if (vn < 0) {
          const impact = -vn;
          v.addScaledVector(this._normal, -vn); // slide along the surface
          if (impact > WALL_HIT_SPEED) {
            v.multiplyScalar(0.5);                       // velocity kill on hard impact
            v.addScaledVector(this._normal, impact * 0.16); // small bounce off
            if (this._time >= this._wallHitReadyAt) {
              this._wallHitReadyAt = this._time + WALL_HIT_COOLDOWN;
              this._capeKick(this._normal, 0.05); // cape flings along the push-out
              this._hitAnimT = 0.45;
              this._heroModel?.playOneShot("hit");
              this._eventData.speed = impact;
              this.onEvent("wallHit", this._eventData);
            }
          }
        }
      }
    }

    // --- near-miss: probe with an inflated sphere; a hit the real sphere missed
    //     means we passed within NEAR_MISS_DIST of a surface (ground excluded) ---
    speed = v.length();
    if (world && !hitWall && speed > NEAR_MISS_SPEED && this._time >= this._nearMissReadyAt) {
      this._probePos.copy(this.position);
      if (world.collideSphere(this._probePos, RADIUS + NEAR_MISS_DIST, this._probeNormal)
          && Math.abs(this._probeNormal.y) < 0.75
          && v.dot(this._probeNormal) > -speed * 0.55) { // passing by, not on a crash course into it
        this._nearMissReadyAt = this._time + NEAR_MISS_COOLDOWN;
        this._eventData.speed = speed;
        this.onEvent("nearMiss", this._eventData);
      }
    }

    // --- orientation for the mesh: prone lean with speed (cosmetic, separate
    //     from the flight pitch), roll banked ∝ yaw rate ---
    const speedN = clamp(speed / CRUISE_MAX, 0, 1);
    const smoothN = speedN * speedN * (3 - 2 * speedN);
    const visTarget = clamp(-0.12 - 1.02 * smoothN + this._pitch * 0.85 + v.y * 0.01, -1.45, 0.55);
    this._visPitch += (visTarget - this._visPitch) * dampRate(6, dt);
    const targetRoll = clamp(this._yawRate * BANK_GAIN - this._smx * 0.12, -0.95, 0.95);
    this._roll += (targetRoll - this._roll) * dampRate(7, dt);

    // SB-024: dash barrel roll, one eased revolution around the flight axis.
    // SB-036: a strike owns the limbs while it plays; the roll's clock pauses
    // (not cancels) and resumes after, so the two never fight.
    let barrel = 0;
    if (this._barrelT > 0 && !this._strikeKind) {
      this._barrelT = Math.max(0, this._barrelT - dt);
      const bp = 1 - this._barrelT / BARREL_DUR;
      barrel = this._barrelDir * bp * bp * (3 - 2 * bp) * Math.PI * 2;
    }

    this.group.position.copy(this.position);
    this.group.rotation.set(this._visPitch, this._yaw, this._roll + barrel);
    this._pose(dt, speedN);
    this._updateHeroModel(dt, speedN, brake);
    this._speedN = speedN;
    if (dt > 0) this._updateCape(dt);
  }

  // SB-038: drive the GLB mixer from the same flight state the procedural rig
  // reads. One-shots (dash/strike/hit/victory) are triggered at their events;
  // this only picks the resting locomotion clip and advances the mixer.
  _updateHeroModel(dt, speedN, brake) {
    const hm = this._heroModel;
    if (!hm || !hm.active) return;
    const state = brake ? "brake"
      : (this._smy > 0.25 || this.velocity.y > 2.5) ? "climb"
        : speedN > 0.18 ? "cruise" : "idle";
    hm.setLocomotion(state, speedN);
    hm.update(dt);
  }

  // SB-022: drives the grouped limbs (shoulder->elbow, hip->knee) so poses read
  // as animation: arms sweep into a streamline at speed and flutter at idle,
  // legs kick with bent knees when idle, thruster flames stretch with thrust.
  // SB-024 layers stunts on top: climb = forward tuck (knees up, arms back),
  // dive = streamlined arms-forward, hard turn = deep bank + inside-arm tuck,
  // dash = ball up through the barrel roll, victory = additive arms-up bob.
  // Numbers only — zero allocations.
  _pose(dt, speedN) {
    if (this._heroModel && this._heroModel.active) return; // SB-038: GLB owns the pose
    const t = this._poseTime; // SB-036: pose clock freezes during hitstop
    const idle = 1 - speedN;

    // --- SB-024 stunt signals ---
    const liftSig = clamp(this._smy * 0.6 + this.velocity.y / 16, -1, 1);
    const climb = Math.max(0, liftSig);
    const dive = Math.max(0, -liftSig);
    const turnR = clamp(this._smx * 0.85 + this._turnRate * 1.4, -1, 1); // +1 = hard right
    const tuckR = Math.max(0, turnR), tuckL = Math.max(0, -turnR);
    const vic = this._victory;
    // SB-036: the barrel pose yields to an active strike (the roll resumes after).
    const rollP = !this._strikeKind && this._barrelT > 0 ? 1 - this._barrelT / BARREL_DUR : 0;
    const rollT = Math.sin(rollP * Math.PI); // 0 -> 1 -> 0 across the dash roll

    // --- SB-036 strike blend: evaluate once, then override the stunt pose ---
    let sw = 0;
    if (this._strikeKind) { this._evalStrikePose(); sw = this._strikeW; }
    const S = this._spose;

    this._body.position.y = (Math.sin(t * 2.1) * 0.05 * idle
      + Math.sin(t * 2.6) * 0.07 * vic) * (1 - sw);

    // --- arms: streamline / tuck / dive / bank / roll / victory ---
    const flap = Math.sin(t * 5.2) * 0.2 * idle;
    const armX = -1.15 * speedN - 0.55 * climb + 2.55 * dive;
    let elbow = -(0.38 * idle + 0.12) - 1.05 * climb + 0.55 * dive;
    let armLX = armX + flap, armRX = armX - flap;
    let armLZ = -(0.26 * idle + 0.05) - this._smx * 0.3;
    let armRZ = (0.26 * idle + 0.05) + this._smx * 0.3;
    // hard turn: pull the inside arm across the chest, leave the outside wide
    armRZ -= tuckR * (armRZ + 0.5);
    armLZ += tuckL * (0.5 - armLZ);
    elbow -= (tuckR + tuckL) * 0.85;
    armLX -= tuckL * 0.25; armRX -= tuckR * 0.25;
    elbow -= rollT * 0.55; // dash: ball up mid-roll
    // victory: arms up in a V with a gentle sway
    armLX += vic * (2.65 + Math.sin(t * 2.6) * 0.06);
    armRX += vic * (2.65 - Math.sin(t * 2.6) * 0.06);
    armLZ -= vic * 0.5; armRZ += vic * 0.5;
    elbow += vic * 0.3;
    let elbowLX = elbow - flap * 0.6 - tuckL * 0.35;
    let elbowRX = elbow + flap * 0.6 - tuckR * 0.35;
    if (sw > 0) { // SB-036: the strike pose wins over every stunt layer
      armLX += (S[P_ALX] - armLX) * sw;
      armLZ += (S[P_ALZ] - armLZ) * sw;
      elbowLX += (S[P_EL] - elbowLX) * sw;
      armRX += (S[P_ARX] - armRX) * sw;
      armRZ += (S[P_ARZ] - armRZ) * sw;
      elbowRX += (S[P_ER] - elbowRX) * sw;
    }
    this._armL.shoulder.rotation.set(armLX, 0, armLZ);
    this._armR.shoulder.rotation.set(armRX, 0, armRZ);
    this._armL.elbow.rotation.x = elbowLX;
    this._armR.elbow.rotation.x = elbowRX;

    // --- legs: idle kick / climb knees-up / dive streamline / roll tuck ---
    const kick = Math.sin(t * 6.8) * 0.6 * idle;
    const hipX = -0.3 * speedN + 1.15 * climb + 0.12 * dive + rollT * 0.4;
    const kneeX = -0.06 - 1.45 * climb + 0.35 * dive - rollT * 0.5;
    let hipLX = hipX + kick, hipRX = hipX - kick;
    let kneeLX = kneeX - 0.5 * idle * (0.5 + 0.5 * Math.sin(t * 6.8 + 1.4));
    let kneeRX = kneeX - 0.5 * idle * (0.5 + 0.5 * Math.sin(t * 6.8 + 3.2));
    if (sw > 0) {
      hipLX += (S[P_HL] - hipLX) * sw;
      kneeLX += (S[P_KL] - kneeLX) * sw;
      hipRX += (S[P_HR] - hipRX) * sw;
      kneeRX += (S[P_KR] - kneeRX) * sw;
    }
    this._legL.hip.rotation.set(hipLX, 0, 0.07 * idle + 0.02 + climb * 0.06);
    this._legR.hip.rotation.set(hipRX, 0, -0.07 * idle - 0.02 - climb * 0.06);
    this._legL.knee.rotation.x = kneeLX;
    this._legR.knee.rotation.x = kneeRX;

    // head counter-pitches so Nova keeps looking where she's going when prone;
    // looks up into a climb and toward the crowd in victory
    let headX = -this._visPitch * 0.55 + climb * 0.22 - dive * 0.12 + vic * 0.22;
    let headY = -this._smx * 0.35 + Math.sin(t * 2.6) * 0.05 * vic;
    if (sw > 0) {
      headX += (S[P_HEADX] - headX) * sw;
      headY += (S[P_HEADY] - headY) * sw;
    }
    this._head.rotation.set(headX, headY, 0);
    // SB-036: torso twist/lean sells the cross and the kick (zero when idle)
    this._body.rotation.set(S[P_BODYX] * sw, S[P_TWIST] * sw, 0);

    // jetpack exhaust: idle flicker, long trail at speed/dash, little victory flare
    const flick = 0.9 + Math.sin(t * 23) * 0.08 + Math.sin(t * 37 + 1.7) * 0.05;
    const flame = (0.8 + speedN * 1.35 + rollT * 0.6 + vic * 0.3) * flick;
    this._flameL.scale.set(1, flame, 1);
    this._flameR.scale.set(1, flame * 0.94, 1);
    if (this._visorMat) this._visorMat.emissiveIntensity = 1.05 + Math.sin(t * 3.1) * 0.12;
  }
}
