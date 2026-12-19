// SB-002 owns this file. Contract: docs/skybound-design.md
// Spring-damper flight model + procedural hero + verlet cape (8x6, pinned at shoulders).
// Forward is -Z world (camera behind hero at +Z). Input {mx,my,thrust,dash(edge),brake}
// with mx=my=0..±1 strafe/lift. upgrades = multipliers set by main from meta
// (thrust scales thrust accel + cruise cap; dash divides cooldown and boosts impulse).
import * as THREE from "./three.module.min.js";

const RADIUS = 0.85;
const GRAVITY_LITE = 3.2;          // gentle sink; lift input easily overcomes it, dives still gain speed
const STRAFE_ACCEL = 38;
const LIFT_ACCEL = 36;
const THRUST_ACCEL = 44;           // x upgrades.thrust
const DRIFT_ACCEL = 5;             // faint forward drift without thrust so idle flight flows
const DRAG = 0.55;
const BRAKE_DRAG = 2.7;
const CRUISE_MAX = 33;             // x upgrades.thrust, soft cap (extra drag above it)
const HARD_MAX = 68;
const DASH_COOLDOWN = 2.2;         // / upgrades.dash
const DASH_IMPULSE = 25;           // * (0.7 + 0.3*upgrades.dash)
const WALL_HIT_SPEED = 11;         // normal impact above this = wallHit event + velocity kill
const NEAR_MISS_DIST = 2.2;
const NEAR_MISS_SPEED = 17;
const NEAR_MISS_COOLDOWN = 1.4;
const WALL_HIT_COOLDOWN = 0.4;

const CAPE_COLS = 8, CAPE_ROWS = 6;
// SB-010: wider pin spacing (past the shoulder pivots at ±0.47) + longer cape so
// it clears the torso silhouette from the chase cam instead of bunching at the pins.
const CAPE_W = 1.14, CAPE_L = 2.25;
const CAPE_DX = CAPE_W / (CAPE_COLS - 1), CAPE_DY = CAPE_L / (CAPE_ROWS - 1);
const CAPE_ITER = 3;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dampRate = (rate, dt) => 1 - Math.exp(-rate * dt);

function dampAngle(cur, target, k, dt) {
  let d = (target - cur) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return cur + d * dampRate(k, dt);
}

export class Hero {
  constructor(scene) {
    this.position = new THREE.Vector3(0, 14, 10);
    this.velocity = new THREE.Vector3();
    this.upgrades = { thrust: 1, dash: 1 };
    this.onEvent = () => {};

    // --- flight state ---
    this._dashT = 0;               // time left on cooldown
    this._dashCd = DASH_COOLDOWN;  // duration of current cooldown (for dashReady01)
    this._time = 0;
    this._wallHitReadyAt = 0;
    this._nearMissReadyAt = 0;
    this._yaw = 0; this._pitch = -0.12; this._roll = 0;
    this._smx = 0; this._smy = 0;
    this._capeSnapped = 0;         // decays; extra cape turbulence right after a dash

    // --- reusable temps (zero allocations in update) ---
    this._normal = new THREE.Vector3();
    this._probePos = new THREE.Vector3();
    this._probeNormal = new THREE.Vector3();
    this._accel = new THREE.Vector3();
    this._dashDir = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();
    this._eventData = { speed: 0 };

    this.group = new THREE.Group();
    this.group.rotation.order = "YXZ"; // yaw, then pitch (prone lean), then roll (bank)
    this._buildBody();
    scene.add(this.group);

    this._buildCape(scene);
    this.reset();
  }

  get dashReady01() {
    return this._dashCd > 0 ? clamp(1 - this._dashT / this._dashCd, 0, 1) : 1;
  }

  // ---------- procedural hero (local: +Y feet->head, facing -Z, back +Z) ----------
  _buildBody() {
    const suit = new THREE.MeshStandardMaterial({ color: 0xff5a3c, roughness: 0.55 });
    const suitDark = new THREE.MeshStandardMaterial({ color: 0x164e63, roughness: 0.65 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xf2b98a, roughness: 0.7 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x4a2c14, roughness: 0.85 });
    const accent = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0e7490, emissiveIntensity: 0.9, roughness: 0.4 });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.5 });

    this._body = new THREE.Group(); // bob applied here so this.position stays exact
    this.group.add(this._body);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.52, 4, 14), suit);
    torso.position.y = 0.28; this._body.add(torso);

    const hips = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), suitDark);
    hips.scale.set(1, 0.72, 0.85); hips.position.y = -0.28; this._body.add(hips);

    const emblem = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), accent);
    emblem.scale.set(1, 1, 0.38); emblem.position.set(0, 0.48, -0.32); this._body.add(emblem);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.37, 0.13, 14), bootMat);
    belt.position.y = -0.08; this._body.add(belt);

    // head
    this._head = new THREE.Group(); this._head.position.y = 0.92; this._body.add(this._head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.27, 18, 14), skin);
    skull.position.y = 0.16; this._head.add(skull);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.285, 18, 12), hairMat);
    hair.scale.set(1, 0.78, 1); hair.position.set(0, 0.27, 0.045); this._head.add(hair);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.045, 8, 20), accent);
    band.rotation.x = Math.PI / 2 - 0.18; band.position.y = 0.22; this._head.add(band);
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 8), hairMat);
    tuft.rotation.x = 0.7; tuft.position.set(0, 0.44, 0.1); this._head.add(tuft);

    // arms: shoulder pivots, capsule hangs -Y from pivot
    const armGeo = new THREE.CapsuleGeometry(0.11, 0.34, 4, 10);
    const handGeo = new THREE.SphereGeometry(0.115, 10, 8);
    this._armL = this._limb(-0.47, 0.66, armGeo, suit, handGeo, skin, -0.58);
    this._armR = this._limb(0.47, 0.66, armGeo, suit, handGeo, skin, -0.58);

    // legs: hip pivots
    const legGeo = new THREE.CapsuleGeometry(0.135, 0.42, 4, 10);
    const bootGeo = new THREE.BoxGeometry(0.17, 0.11, 0.3);
    this._legL = this._limb(-0.2, -0.32, legGeo, suitDark, bootGeo, bootMat, -0.66, -0.05);
    this._legR = this._limb(0.2, -0.32, legGeo, suitDark, bootGeo, bootMat, -0.66, -0.05);
  }

  _limb(x, y, geo, mat, endGeo, endMat, endY, endZ = 0) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = endY * 0.52;
    pivot.add(mesh);
    const end = new THREE.Mesh(endGeo, endMat);
    end.position.set(0, endY, endZ);
    pivot.add(end);
    this._body.add(pivot);
    return pivot;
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
      color: 0x8b5cf6, emissive: 0x3b1173, emissiveIntensity: 0.38,
      roughness: 0.85, side: THREE.DoubleSide,
    });
    this._capeMesh = new THREE.Mesh(geo, mat);
    this._capeMesh.frustumCulled = false;
    scene.add(this._capeMesh);
  }

  _capeAnchor(col, out) {
    out.set(-CAPE_W / 2 + col * CAPE_DX, 0.8, 0.48);
    out.applyQuaternion(this.group.quaternion);
    out.add(this.group.position);
    return out;
  }

  _resetCape() {
    for (let r = 0; r < CAPE_ROWS; r++) for (let c = 0; c < CAPE_COLS; c++) {
      const i = r * CAPE_COLS + c;
      const w = CAPE_W * (1 + 0.35 * (r / (CAPE_ROWS - 1))); // flared rest grid (see _buildCape)
      this._tmp.set(-w / 2 + c * (w / (CAPE_COLS - 1)), 0.8 - r * CAPE_DY, 0.5 + r * 0.04);
      this._tmp.applyQuaternion(this.group.quaternion).add(this.group.position);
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
    this._yaw = 0; this._pitch = -0.12; this._roll = 0;
    this._smx = 0; this._smy = 0;
    this.group.position.copy(this.position);
    this.group.rotation.set(this._pitch, this._yaw, this._roll);
    this.group.updateMatrixWorld(true);
    this._resetCape();
    this._pose(0, 0);
  }

  update(dt, input, world) {
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.05); // clamp physics dt; cape substeps further (stable at spikes)
    this._time += dt;
    const mx = clamp(input?.mx || 0, -1, 1);
    const my = clamp(input?.my || 0, -1, 1);
    const thrust = !!input?.thrust, brake = !!input?.brake;
    const upT = Math.max(0.05, this.upgrades.thrust || 1);
    const upD = Math.max(0.05, this.upgrades.dash || 1);
    const v = this.velocity;

    if (this._dashT > 0) this._dashT = Math.max(0, this._dashT - dt);
    this._capeSnapped = Math.max(0, this._capeSnapped - dt * 1.6);

    // --- dash (edge-triggered by main): impulse toward input-tilted forward ---
    if (input?.dash && this._dashT <= 0) {
      this._dashDir.set(mx * 0.5, my * 0.4, -1).normalize();
      v.addScaledVector(this._dashDir, DASH_IMPULSE * (0.7 + 0.3 * upD));
      const sp = v.length();
      if (sp > HARD_MAX) v.multiplyScalar(HARD_MAX / sp);
      this._dashCd = DASH_COOLDOWN / upD;
      this._dashT = this._dashCd;
      this._capeSnapped = 1;
      this._capeKick(this._tmp.set(-this._dashDir.x, -this._dashDir.y, -this._dashDir.z), 0.03);
      this._eventData.speed = sp;
      this.onEvent("dash", this._eventData);
    }

    // --- spring-damper-ish accel model: input accel + gravity-lite + drag ---
    this._accel.set(mx * STRAFE_ACCEL, my * LIFT_ACCEL - GRAVITY_LITE, thrust ? -THRUST_ACCEL * upT : -DRIFT_ACCEL);
    if (Math.abs(my) < 0.05) this._accel.y += -v.y * 1.6; // hover assist: settle instead of sinking
    if (brake) { this._accel.x *= 0.25; this._accel.z = this._accel.z > 0 ? 0 : this._accel.z * 0.15; }
    const drag = brake ? BRAKE_DRAG : DRAG;
    v.addScaledVector(this._accel, dt);
    v.multiplyScalar(Math.exp(-drag * dt));
    // soft cruise cap: excess speed decays exponentially toward it (dives/dash
    // can exceed briefly and bleed back instead of hitting a hard wall)
    let speed = v.length();
    const maxS = CRUISE_MAX * upT;
    if (speed > maxS) v.multiplyScalar((maxS + (speed - maxS) * Math.exp(-6 * dt)) / speed);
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

    // --- orientation: yaw to velocity heading, pitch prone with speed/dive, roll into strafe ---
    this._smx += (mx - this._smx) * dampRate(8, dt);
    this._smy += (my - this._smy) * dampRate(8, dt);
    const hSpeed = Math.hypot(v.x, v.z);
    if (hSpeed > 2) {
      const targetYaw = Math.atan2(-v.x, -v.z);
      this._yaw = dampAngle(this._yaw, targetYaw, clamp(hSpeed * 0.14, 1.5, 5), dt);
    }
    const speedN = clamp(speed / CRUISE_MAX, 0, 1);
    const smoothN = speedN * speedN * (3 - 2 * speedN);
    const targetPitch = clamp(-0.12 - 1.02 * smoothN + v.y * 0.014, -1.45, 0.3);
    this._pitch += (targetPitch - this._pitch) * dampRate(5, dt);
    const targetRoll = clamp(-this._smx * 0.55 - v.x * 0.006, -0.85, 0.85);
    this._roll += (targetRoll - this._roll) * dampRate(6, dt);

    this.group.position.copy(this.position);
    this.group.rotation.set(this._pitch, this._yaw, this._roll);
    this._pose(dt, speedN);
    if (dt > 0) this._updateCape(dt);
  }

  // Arms trail into a streamline at speed and flutter at idle; legs kick when idle.
  _pose(dt, speedN) {
    const t = this._time;
    const idle = 1 - speedN;
    this._body.position.y = Math.sin(t * 2.1) * 0.045 * idle;

    const armTrail = -1.05 * speedN;
    const flap = Math.sin(t * 5.2) * 0.22 * idle;
    this._armL.rotation.set(armTrail + flap + this._smx * 0.3, 0, 0.28 * idle + 0.06);
    this._armR.rotation.set(armTrail - flap - this._smx * 0.3, 0, -0.28 * idle - 0.06);

    const kick = Math.sin(t * 6.8) * 0.6 * idle;
    this._legL.rotation.set(-0.22 * speedN + kick, 0, 0.1 * idle + 0.03);
    this._legR.rotation.set(-0.22 * speedN - kick, 0, -0.1 * idle - 0.03);

    // head counter-pitches so Nova keeps looking where she's going when prone
    this._head.rotation.set(-this._pitch * 0.55, -this._smx * 0.35, 0);
  }
}
