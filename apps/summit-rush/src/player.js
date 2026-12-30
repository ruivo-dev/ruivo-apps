// Wingsuit flight model: energy-based glide. Diving trades altitude for
// speed, flaring trades speed back for altitude. Banking turns the suit.
// Expert moves: tuck (Space), hard flare (Shift), double-tap barrel rolls.
import * as THREE from "../vendor/three.module.js";
import { PERKS } from "./characters.js";
import { COURSE, centerX, heightAt } from "./world.js";

const GRAVITY = 9.81;
const DRAG = 0.0005;
const MAX_SPEED = 118;
const MIN_SPEED = 10;
const STALL_SPEED = 26;

const MAX_BANK = 0.85; // radians
const MAX_PITCH_UP = 0.85;
const MAX_PITCH_DOWN = -1.15;
const MAX_PITCH_RATE_UP = 1.6; // rad/s cap while easing to the target attitude
const MAX_PITCH_RATE_DOWN = 2.0;
const NEUTRAL_PITCH = -0.12; // natural glide attitude: slightly nose down

// Modifier tuning (tuck = streamline, flare = airbrake + lift).
const TUCK_DRAG = 0.6;
const TUCK_GRAVITY = 1.3;
const TUCK_PITCH = -0.16;
const FLARE_DRAG = 1.55;
const FLARE_GRAVITY = 0.45;
const FLARE_PITCH = 0.22;

const TRICK_TIME = 0.55; // seconds per barrel roll
const TRICK_QUEUE_MS = 900; // buffered trick press survives until the active trick ends
const TRICK_WINDOW = 0.35; // max seconds between taps
const TRICK_RECOVER = 1.0; // seconds of heavier drag and softer handling after a trick
const RECOVER_DRAG = 1.3; // energy cost multiplier while recovering
const RECOVER_TURN = 0.68; // turn authority multiplier while recovering

export class Input {
  constructor() {
    this.keys = new Set();
    this.pitch = 0; // -1 dive .. +1 pull up
    this.roll = 0; // -1 right .. +1 left
    this.touchPitch = 0;
    this.touchRoll = 0;
    this.touchActive = false;
    this.tuck = false; // Space held: streamlined dive
    this.flare = false; // Shift held: hard flare
    this.trick = 0; // queued barrel roll (+1 left, -1 right), consumed by Player
    this.flip = 0; // queued flip (+1 back, -1 front), consumed by Player
    this.sensitivity = 1; // steering multiplier from settings
    this.invertPitch = false; // invert the pitch axis (flight-stick style)
    this._tapAt = { left: -Infinity, right: -Infinity, up: -Infinity, down: -Infinity };
    // On-screen / gamepad states. Button holds live here so touch players
    // get tuck, flare and tricks, not just steering.
    this.btnTuck = false;
    this.btnFlare = false;
    this.btnTuckPad = false;
    this.btnFlarePad = false;
    this.padPitch = 0;
    this.padRoll = 0;
    this.padPause = false;
    this.padNav = null; // menu navigation edges: { x, y, confirm, back }
    this._padPrev = [];
    this._padStartPrev = false;
    this._navX = 0;
    this._navY = 0;
    this._navXAt = 0;
    this._navYAt = 0;
    this._btnTapAt = { roll: -Infinity, flip: -Infinity };

    addEventListener("keydown", (e) => {
      // Native controls own their keys: sliders/checkboxes/buttons inside
      // menus, settings and overlays must receive arrows and Space untouched.
      const el = e.target;
      const tag = el?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || el?.isContentEditable) return;
      if (el?.closest?.("button, a, [role=button], .overlay:not(.hidden), #onboard:not(.hidden)")) return;
      if (!e.repeat) this.#keyDown(e.code);
      this.keys.add(e.code);
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    addEventListener("blur", () => this.keys.clear());
  }

  #keyDown(code) {
    const now = (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
    if (code === "ArrowLeft" || code === "KeyA") this.#tap("left", 1, now);
    else if (code === "ArrowRight" || code === "KeyD") this.#tap("right", -1, now);
    else if (code === "ArrowUp" || code === "KeyW") this.#tapFlip("up", now);
    else if (code === "ArrowDown" || code === "KeyS") this.#tapFlip("down", now);
    // Single-key tricks: Q/E barrel rolls, Z/C front/back flips.
    else if (code === "KeyQ") this.trick = 1;
    else if (code === "KeyE") this.trick = -1;
    else if (code === "KeyZ") this.flip = -1;
    else if (code === "KeyC") this.flip = 1;
  }

  // Double-tap up/down queues a back/front flip.
  #tapFlip(side, now) {
    if (now - this._tapAt[side] < TRICK_WINDOW) {
      this.flip = side === "up" ? 1 : -1;
      this._tapAt[side] = -Infinity;
    } else {
      this._tapAt[side] = now;
    }
  }

  #tap(side, dir, now) {
    if (now - this._tapAt[side] < TRICK_WINDOW) {
      this.trick = dir;
      this._tapAt[side] = -Infinity; // no triple-tap retrigger
    } else {
      this._tapAt[side] = now;
    }
  }

  attachTouch(el) {
    let last = null;
    let id = null;
    const radius = 90;
    el.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") return;
      id = e.pointerId;
      last = { x: e.clientX, y: e.clientY };
      this.touchActive = true;
      el.setPointerCapture?.(e.pointerId);
    });
    el.addEventListener("pointermove", (e) => {
      if (e.pointerId !== id || !last) return;
      const dx = THREE.MathUtils.clamp((e.clientX - last.x) / radius, -1, 1);
      const dy = THREE.MathUtils.clamp((e.clientY - last.y) / radius, -1, 1);
      this.touchRoll = THREE.MathUtils.clamp(this.touchRoll - dx, -1, 1);
      this.touchPitch = THREE.MathUtils.clamp(this.touchPitch - dy, -1, 1);
      last = { x: e.clientX, y: e.clientY };
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      last = null;
      this.touchActive = false;
      this.touchPitch = 0;
      this.touchRoll = 0;
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }

  // Touch action buttons (Tuck / Flare hold, Roll / Flip tap). Bound to the
  // DOM in index.html + hud; keep pointer capture so a slide off still ends
  // the hold.
  attachButtons({ tuck = "#btn-tuck", flare = "#btn-flare", roll = "#btn-roll", flip = "#btn-flip" } = {}) {
    const bind = (sel, down, up = null) => {
      const el = document.querySelector(sel);
      if (!el) return;
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        el.classList.add("is-down");
        try {
          el.setPointerCapture?.(e.pointerId);
        } catch {}
        down();
      });
      const end = () => {
        el.classList.remove("is-down");
        up?.();
      };
      el.addEventListener("pointerup", end);
      el.addEventListener("pointercancel", end);
      el.addEventListener("lostpointercapture", end);
      el.addEventListener("contextmenu", (e) => e.preventDefault());
    };
    bind(tuck, () => { this.btnTuck = true; }, () => { this.btnTuck = false; });
    bind(flare, () => { this.btnFlare = true; }, () => { this.btnFlare = false; });
    // Tap = left roll / backflip; double-tap = right roll / frontflip.
    bind(roll, () => {
      const now = performance.now();
      if (now - this._btnTapAt.roll < TRICK_WINDOW * 1000) {
        this.trick = -1;
        this._btnTapAt.roll = -Infinity;
      } else {
        this.trick = 1;
        this._btnTapAt.roll = now;
      }
    });
    bind(flip, () => {
      const now = performance.now();
      if (now - this._btnTapAt.flip < TRICK_WINDOW * 1000) {
        this.flip = -1;
        this._btnTapAt.flip = -Infinity;
      } else {
        this.flip = 1;
        this._btnTapAt.flip = now;
      }
    });
  }

  // Standard-mapping gamepad: left stick / d-pad steer + pitch, hold A to
  // tuck, hold B to flare, LB/RB barrel roll left/right, Y/X back/front flip.
  #pollGamepad() {
    this.padPitch = 0;
    this.padRoll = 0;
    this.btnTuckPad = false;
    this.btnFlarePad = false;
    this.padNav = null;
    let pad = null;
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const p of pads) if (p && p.connected) { pad = p; break; }
    } catch {}
    if (!pad) return;
    const dead = 0.18;
    const ax = pad.axes?.[0] || 0;
    const ay = pad.axes?.[1] || 0;
    let px = Math.abs(ax) > dead ? -ax : 0;
    let py = Math.abs(ay) > dead ? -ay : 0;
    const held = (i) => {
      const b = pad.buttons?.[i];
      return !!b && (b.pressed || (b.value ?? 0) > 0.5);
    };
    if (held(12)) py = 1;
    if (held(13)) py = -1;
    if (held(14)) px = 1;
    if (held(15)) px = -1;
    this.padPitch = THREE.MathUtils.clamp(py, -1, 1);
    this.padRoll = THREE.MathUtils.clamp(px, -1, 1);
    this.btnTuckPad = held(0);
    this.btnFlarePad = held(1);
    const prev = this._padPrev;
    const edge = (i) => held(i) && !prev[i];
    if (edge(4)) this.trick = 1; // LB: barrel roll left
    if (edge(5)) this.trick = -1; // RB: barrel roll right
    if (edge(3)) this.flip = 1; // Y: backflip
    if (edge(2)) this.flip = -1; // X: frontflip
    // Menu navigation edges: stick/D-pad directions repeat slowly, A confirms
    // and B backs out. Flight still reads the same buttons on their own.
    const now = performance.now();
    const navX = held(15) || ax > 0.55 ? 1 : held(14) || ax < -0.55 ? -1 : 0;
    const navY = held(13) || ay > 0.55 ? 1 : held(12) || ay < -0.55 ? -1 : 0;
    let nx = 0;
    let ny = 0;
    if (navX !== this._navX || (navX && now - this._navXAt > 260)) {
      if (navX) { nx = navX; this._navXAt = now; }
      this._navX = navX;
    }
    if (navY !== this._navY || (navY && now - this._navYAt > 260)) {
      if (navY) { ny = navY; this._navYAt = now; }
      this._navY = navY;
    }
    const confirm = held(0) && !prev[0];
    const back = held(1) && !prev[1];
    if (nx || ny || confirm || back) this.padNav = { x: nx, y: ny, confirm, back };
    const startHeld = held(9);
    if (startHeld && !this._padStartPrev) this.padPause = true;
    this._padStartPrev = startHeld;
    this._padPrev = (pad.buttons || []).map((b) => !!b && (b.pressed || (b.value ?? 0) > 0.5));
  }

  update() {
    this.#pollGamepad();
    const k = this.keys;
    const up = (k.has("ArrowUp") || k.has("KeyW") ? 1 : 0) - (k.has("ArrowDown") || k.has("KeyS") ? 1 : 0);
    const left = (k.has("ArrowLeft") || k.has("KeyA") ? 1 : 0) - (k.has("ArrowRight") || k.has("KeyD") ? 1 : 0);
    const sens = this.sensitivity ?? 1;
    let pitch = THREE.MathUtils.clamp(up + this.touchPitch + this.padPitch, -1, 1) * sens;
    if (this.invertPitch) pitch = -pitch;
    this.pitch = THREE.MathUtils.clamp(pitch, -1, 1);
    this.roll = THREE.MathUtils.clamp((left + this.touchRoll + this.padRoll) * sens, -1, 1);
    this.tuck = k.has("Space") || this.btnTuck || this.btnTuckPad;
    this.flare = k.has("ShiftLeft") || k.has("ShiftRight") || this.btnFlare || this.btnFlarePad;
  }
}

export class Player {
  constructor(world, input) {
    this.world = world;
    this.input = input;
    this.pos = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.forward = new THREE.Vector3(0, 0, -1);
    this.up = new THREE.Vector3(0, 1, 0);
    this.speed = 40;
    this.pitch = 0;
    this.roll = 0;
    this.yaw = 0;
    this.alive = true;
    this.crashedInto = null;
    this.nearMisses = 0;
    // Extended state, safe for other systems (camera, HUD, audio) to read.
    this.stall = 0; // 0 = clean air .. 1 = fully stalled
    this.tuck = false;
    this.flare = false;
    this.trickActive = false;
    this.trickDir = 0;
    this.trickType = "roll";
    this.trickAngle = 0;
    this.skim = 0;
    this.skimDistance = 0;
    this._boostT = 0;
    this.zen = false;
    this._bumpT = 0;
    this.surge = 0;
    this.surgeActive = 0;
    this.surgeFired = false;
    this._trickTime = 0;
    this._queuedTrick = null;
    this._queuedLife = 0;
    this.trickRecover = 0;
    this._buffetTime = 0;
    this._buffetPitch = 0;
    this._buffetRoll = 0;
    this._euler = new THREE.Euler(0, 0, 0, "YXZ");
    this._dir = new THREE.Vector3();
    // Character multipliers (see characters.js).
    this.stats = { speed: 1, glide: 1, turn: 1 };
    this.perk = null;
    this.mapMod = {}; // per-stage physics (see maps.js)
    this.draft = 0; // slipstream between towers (main.js sets it)
    this.tailwind = 0; // steady tailwind push (daily modifier)
    this.mod = { flow: 1, boost: 0, skimRange: 14, trick: 1, surge: 2.2, drag: 1, wind: 1, points: 1 };
    this.reset();
  }

  applyCharacter(character) {
    if (!character?.stats) return;
    this.stats = { speed: 1, glide: 1, turn: 1, ...character.stats };
    this.perk = character.perk || null;
    this.mod = { flow: 1, boost: 0, skimRange: 14, trick: 1, surge: 2.2, drag: 1, wind: 1, points: 1 };
    if (this.perk) Object.assign(this.mod, PERKS[this.perk]?.mod || {});
  }

  reset() {
    const z = COURSE.startZ - 20;
    const x = centerX(z);
    this.pos.set(x, heightAt(x, z) + 210, z);
    this.yaw = 0;
    this.pitch = -0.12;
    this.roll = 0;
    this.speed = 44;
    this.alive = true;
    this.finished = false;
    this.crashedInto = null;
    this.nearMisses = 0;
    this.stall = 0;
    this.tuck = false;
    this.flare = false;
    this.trickActive = false;
    this.trickDir = 0;
    this.trickType = "roll";
    this.trickAngle = 0;
    this.skim = 0;
    this.skimDistance = 0;
    this._boostT = 0;
    this.surge = 0;
    this.surgeActive = 0;
    this.surgeFired = false;
    this._trickTime = 0;
    this._queuedTrick = null;
    this._queuedLife = 0;
    this.trickRecover = 0;
    this._buffetTime = 0;
    this._buffetPitch = 0;
    this._buffetRoll = 0;
    this._windT = 0;
    this.tailwind = 0;
    if (this.input) { this.input.trick = 0; this.input.flip = 0; }
    this.#applyOrientation();
  }

  #applyOrientation() {
    // Flight path from the clean attitude.
    this._euler.set(this.pitch, this.yaw, this.roll, "YXZ");
    this.forward.set(0, 0, -1).applyEuler(this._euler);
    // Visual attitude adds stall buffeting and the barrel-roll spin.
    const flipAngle = this.trickType === "flip" ? this.trickAngle : 0;
    const rollAngle = this.trickType === "flip" ? 0 : this.trickAngle;
    this._euler.set(this.pitch + this._buffetPitch + flipAngle, this.yaw, this.roll + this._buffetRoll + rollAngle, "YXZ");
    this.quat.setFromEuler(this._euler);
    this.up.set(0, 1, 0).applyQuaternion(this.quat);
  }

  get altitude() {
    return this.pos.y - heightAt(this.pos.x, this.pos.z);
  }

  // Boost gates: a short upward swoop with extra speed.
  applyBoost() {
    this._boostT = 0.9;
    this.speed = Math.min(this.speed + 10 + this.mod.boost, MAX_SPEED * 1.25);
  }

  // Ridge lip: a sharper, more vertical pop than a boost gate.
  applyKicker() {
    this._boostT = Math.max(this._boostT, 1.2);
    this.speed = Math.min(this.speed + 12 + this.mod.boost, MAX_SPEED * 1.3);
  }

  // Public crash entry for hazards that live outside the collider list.
  crashInto(what) {
    this.#crash(what);
  }

  // Charge the surge meter from a clean moment (skim, ring, near miss, trick).
  // At full it discharges automatically for a short speed burst.
  chargeSurge(amount) {
    if (this.surgeActive > 0 || amount <= 0) return;
    this.surge = Math.min(1, this.surge + amount * this.mod.flow);
    if (this.surge >= 1) {
      this.surgeActive = this.mod.surge;
      this.surgeFired = true;
    }
  }

  update(dt) {
    this._bumpT = Math.max(0, this._bumpT - dt);
    // A barrel roll runs to completion even after a crash (visual only).
    if (!this.alive) {
      this.#updateTrick(dt);
      this.#applyOrientation();
      return;
    }
    const inp = this.input;

    this.trickRecover = Math.max(0, this.trickRecover - dt);
    if (this._queuedTrick) {
      this._queuedLife -= dt * 1000;
      if (this._queuedLife <= 0) this._queuedTrick = null;
    }
    if (inp.trick) {
      const dir = inp.trick;
      inp.trick = 0;
      this.#queueOrStartTrick(dir, "roll");
    }
    if (inp.flip) {
      const dir = inp.flip;
      inp.flip = 0;
      this.#queueOrStartTrick(dir, "flip");
    }
    if (!this.trickActive && this._queuedTrick) {
      const q = this._queuedTrick;
      this._queuedTrick = null;
      this.#startTrick(q.dir, q.type);
    }
    this.#updateTrick(dt);

    this.tuck = !!inp.tuck;
    this.flare = !!inp.flare;

    // Attitude: input drives bank/pitch targets, with natural stability.
    const targetBank = inp.roll * MAX_BANK;
    const neutral = NEUTRAL_PITCH + (this.tuck ? TUCK_PITCH : 0) + (this.flare ? FLARE_PITCH : 0);
    const targetPitch = inp.pitch >= 0
      ? neutral + inp.pitch * (MAX_PITCH_UP - neutral)
      : neutral + inp.pitch * (neutral - MAX_PITCH_DOWN);
    const bankEase = 1 - Math.exp(-7 * dt);
    const pitchEase = 1 - Math.exp(-4.2 * dt);
    this.roll += (targetBank - this.roll) * bankEase;
    // Ease toward the target attitude but cap the angular rate: a key tap
    // must not snap the nose (and the chase camera) several rad/s at once.
    const pitchStep = (targetPitch - this.pitch) * pitchEase;
    const maxStep = (targetPitch < this.pitch ? MAX_PITCH_RATE_DOWN : MAX_PITCH_RATE_UP) * dt;
    this.pitch += THREE.MathUtils.clamp(pitchStep, -maxStep, maxStep);
    if (this._boostT > 0) {
      this._boostT -= dt;
      this.pitch = Math.min(MAX_PITCH_UP, this.pitch + 1.7 * dt);
      this.speed = Math.min(this.speed + 32 * dt, MAX_SPEED * 1.3);
    }
    this.pitch = THREE.MathUtils.clamp(this.pitch, MAX_PITCH_DOWN, MAX_PITCH_UP);

    // Stall factor: 0 above STALL_SPEED, 1 at MIN_SPEED.
    const stallNow = THREE.MathUtils.clamp((STALL_SPEED - this.speed) / (STALL_SPEED - MIN_SPEED), 0, 1);

    // Bank turns the suit (more speed, tighter turn; less authority in a stall).
    const speedFactor = THREE.MathUtils.clamp(this.speed / 55, 0.55, 1.35);
    const recoverTurn = this.trickRecover > 0 ? RECOVER_TURN : 1;
    this.yaw += this.roll * 0.95 * speedFactor * (1 - stallNow * 0.7) * (this.stats.turn ?? 1) * (this.mapMod.turn ?? 1) * recoverTurn * dt;

    // Path vector for this frame's attitude.
    this._euler.set(this.pitch, this.yaw, this.roll, "YXZ");
    this.forward.set(0, 0, -1).applyEuler(this._euler);

    // Speed: gravity along the flight path minus quadratic drag.
    const gravityAlong = GRAVITY * -this.forward.y * (this.stats.speed ?? 1);
    let drag = (DRAG / (this.stats.glide ?? 1)) * this.mod.drag * (this.mapMod.drag ?? 1);
    let grav = 1;
    if (this.tuck) { drag *= TUCK_DRAG; grav *= TUCK_GRAVITY; }
    if (this.flare) { drag *= FLARE_DRAG; grav *= FLARE_GRAVITY; }
    if (this.trickActive) drag *= 0.9; // slight streamlining only
    if (this.trickRecover > 0) drag *= RECOVER_DRAG; // coming out of a trick bleeds energy
    this.speed += (gravityAlong * grav - drag * this.speed * this.speed) * dt;
    if (this.tailwind) this.speed = Math.min(this.speed + this.tailwind * dt, MAX_SPEED * 1.15);
    const cap = (this.tuck ? MAX_SPEED * 1.08 : MAX_SPEED) + (this.skim || 0) * 16 + (this.surgeActive > 0 ? 26 : 0);
    this.speed = THREE.MathUtils.clamp(this.speed, MIN_SPEED, cap);
    this.stall = THREE.MathUtils.clamp((STALL_SPEED - this.speed) / (STALL_SPEED - MIN_SPEED), 0, 1);

    // Nose buffeting while stalled (visual only: it does not steer the path).
    this._buffetTime += dt;
    const buffet = this.stall * 0.055;
    this._buffetPitch = Math.sin(this._buffetTime * 41) * buffet * (0.6 + Math.random() * 0.8);
    this._buffetRoll = Math.sin(this._buffetTime * 33 + 1.4) * buffet * (0.6 + Math.random() * 0.8);
    this.#applyOrientation();

    // Direction, with stall sag when too slow to hold the nose up.
    const dir = this._dir.copy(this.forward);
    if (this.stall > 0) {
      dir.y -= this.stall * 1.1;
      dir.normalize();
    }
    // Tricks are flown, not posed: rolls sideslip the path, flips arc it.
    // Backflips climb slightly and bleed speed; frontflips dip and gain it.
    if (this.trickActive) {
      const u = Math.min(1, this._trickTime / (TRICK_TIME * this.mod.trick));
      const k = Math.sin(u * Math.PI);
      if (this.trickType === "flip") {
        dir.y += this.trickDir * 0.26 * k;
        this.speed = Math.max(MIN_SPEED, this.speed - this.trickDir * 3.2 * k * dt);
      } else {
        dir.x -= this.trickDir * 0.2 * k;
      }
      dir.normalize();
    }

    this.pos.addScaledVector(dir, this.speed * dt);

    // Crosswind: the mountain pushes the suit sideways (map wind multiplier).
    const wind = (this.wind ?? 0) * this.mod.wind;
    if (wind > 0) {
      this._windT = (this._windT ?? 0) + dt;
      const gust = Math.sin(this._windT * 1.7) * 0.6 + Math.sin(this._windT * 0.53 + 2) * 0.4;
      this.pos.x += wind * gust * 3.2 * dt * (0.5 + this.speed / 110);
      // Tailwind adds speed, headwind takes it.
      this.speed = Math.max(MIN_SPEED, this.speed + wind * gust * 1.8 * dt);
    }

    // Terrain / prop collisions.
    const ground = heightAt(this.pos.x, this.pos.z);
    if (this.pos.y < ground + 2.5) {
      this.#crash("the mountain");
      return;
    }
    for (const c of this.world.collidersNear(this.pos.x, this.pos.z)) {
      const d = Math.hypot(c.x - this.pos.x, c.z - this.pos.z);
      if (d < c.r && this.pos.y < heightAt(c.x, c.z) + (c.top ?? 20)) {
        this.#crash(c.kind);
        return;
      }
      // Near miss reward: skim a collider without touching it.
      if (d < c.r * 2.2 && !c.skimmed) {
        c.skimmed = true;
        this.nearMisses++;
        setTimeout(() => { c.skimmed = false; }, 1500);
      }
    }

    // Ground effect: skimming the slope at speed is faster (and braver).
    const alt = this.pos.y - ground;
    const skimRange = this.mod.skimRange;
    this.skim = alt < skimRange && this.speed > 34
      ? THREE.MathUtils.clamp(1 - alt / skimRange, 0, 1)
      : 0;
    if (this.skim > 0) {
      this.speed = Math.min(this.speed + 16 * this.skim * dt, MAX_SPEED * 1.2);
      this.skimDistance += this.speed * dt * this.skim;
      // Surge: hold the skim long enough and it discharges a burst.
      this.chargeSurge(dt * 0.9 * this.skim);
    } else if (this.surgeActive <= 0) {
      this.surge = Math.max(0, this.surge - dt * 0.3);
    }
    // Slipstream between towers: free speed while drafting.
    if (this.draft > 0) this.speed = Math.min(this.speed + this.draft * 12 * dt, MAX_SPEED * 1.15);
    if (this.surgeActive > 0) {
      this.surgeActive -= dt;
      this.speed = Math.min(this.speed + 24 * dt, MAX_SPEED * 1.35);
      if (this.surgeActive <= 0) this.surge = 0;
    }

    if (this.pos.z < (this.world.finishZ ?? COURSE.finishZ)) this.finished = true;
  }

  #queueOrStartTrick(dir, type = "roll") {
    if (this.trickActive) {
      // Buffer one input across the active trick instead of dropping it.
      this._queuedTrick = { dir, type };
      this._queuedLife = TRICK_QUEUE_MS;
    } else {
      this.#startTrick(dir, type);
    }
  }

  #startTrick(dir, type = "roll") {
    this.trickActive = true;
    this.trickType = type;
    this.trickDir = dir;
    this.trickAngle = 0;
    this._trickTime = 0;
    // Never clear an active recovery: queuing the next trick carries the
    // handling/energy cost forward instead of bypassing it.
  }

  #updateTrick(dt) {
    if (!this.trickActive) {
      this.trickAngle = 0;
      return;
    }
    this._trickTime += dt;
    const t = Math.min(this._trickTime / (TRICK_TIME * this.mod.trick), 1);
    const ease = 1 - Math.pow(1 - t, 3);
    this.trickAngle = this.trickDir * Math.PI * 2 * ease;
    if (t >= 1) {
      this.trickActive = false;
      this.trickAngle = 0;
      this.trickDir = 0;
      this.trickRecover = TRICK_RECOVER; // handling/energy recovery after every trick
    }
  }

  #crash(what) {
    // Zen mode: shrug it off - bleed speed and hop clear instead of ending
    // the run. The short cooldown stops an embedded prop from draining you
    // every frame.
    if (this.zen) {
      if (this._bumpT <= 0) {
        this._bumpT = 0.8;
        this.speed = Math.max(MIN_SPEED, this.speed * 0.6);
        this.pos.y += 6;
      }
      return;
    }
    this.alive = false;
    this.crashedInto = what;
    this.speed = 0;
  }
}
