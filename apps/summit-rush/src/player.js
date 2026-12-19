// Wingsuit flight model: energy-based glide. Diving trades altitude for
// speed, flaring trades speed back for altitude. Banking turns the suit.
import * as THREE from "../vendor/three.module.js";
import { COURSE, centerX, heightAt } from "./world.js";

const GRAVITY = 9.81;
const DRAG = 0.00075;
const MAX_SPEED = 112;
const MIN_SPEED = 12;
const STALL_SPEED = 26;

const MAX_BANK = 0.85; // radians
const MAX_PITCH_UP = 0.85;
const MAX_PITCH_DOWN = -1.15;

export class Input {
  constructor() {
    this.keys = new Set();
    this.pitch = 0; // -1 dive .. +1 pull up
    this.roll = 0; // -1 right .. +1 left
    this.touchPitch = 0;
    this.touchRoll = 0;
    this.touchActive = false;

    addEventListener("keydown", (e) => {
      this.keys.add(e.code);
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    addEventListener("blur", () => this.keys.clear());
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

  update() {
    const k = this.keys;
    const up = (k.has("ArrowUp") || k.has("KeyW") ? 1 : 0) - (k.has("ArrowDown") || k.has("KeyS") ? 1 : 0);
    const left = (k.has("ArrowLeft") || k.has("KeyA") ? 1 : 0) - (k.has("ArrowRight") || k.has("KeyD") ? 1 : 0);
    this.pitch = THREE.MathUtils.clamp(up + this.touchPitch, -1, 1);
    this.roll = THREE.MathUtils.clamp(left + this.touchRoll, -1, 1);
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
    this._euler = new THREE.Euler(0, 0, 0, "YXZ");
    this.reset();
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
    this.#applyOrientation();
  }

  #applyOrientation() {
    this._euler.set(this.pitch, this.yaw, this.roll, "YXZ");
    this.quat.setFromEuler(this._euler);
    this.forward.set(0, 0, -1).applyQuaternion(this.quat);
    this.up.set(0, 1, 0).applyQuaternion(this.quat);
  }

  get altitude() {
    return this.pos.y - heightAt(this.pos.x, this.pos.z);
  }

  update(dt) {
    if (!this.alive) return;
    const inp = this.input;

    // Attitude: input drives bank/pitch targets, with natural stability.
    const targetBank = inp.roll * MAX_BANK;
    const targetPitch = inp.pitch >= 0
      ? inp.pitch * MAX_PITCH_UP
      : inp.pitch * -MAX_PITCH_DOWN;
    const bankEase = 1 - Math.exp(-7 * dt);
    const pitchEase = 1 - Math.exp(-5 * dt);
    this.roll += (targetBank - this.roll) * bankEase;
    this.pitch += (targetPitch + 0.09 - this.pitch) * pitchEase;
    this.pitch = THREE.MathUtils.clamp(this.pitch, MAX_PITCH_DOWN, MAX_PITCH_UP);

    // Bank turns the suit (more speed, tighter turn).
    const speedFactor = THREE.MathUtils.clamp(this.speed / 55, 0.55, 1.35);
    this.yaw += this.roll * 0.9 * speedFactor * dt;
    this.#applyOrientation();

    // Speed: gravity along the flight path minus quadratic drag.
    this.speed += (GRAVITY * -this.forward.y - DRAG * this.speed * this.speed) * dt;
    this.speed = THREE.MathUtils.clamp(this.speed, MIN_SPEED, MAX_SPEED);

    // Direction, with stall sag when too slow to hold the nose up.
    const dir = this.forward.clone();
    if (this.speed < STALL_SPEED) {
      const sag = (STALL_SPEED - this.speed) / STALL_SPEED;
      dir.y -= sag * 1.6;
      dir.normalize();
    }

    this.pos.addScaledVector(dir, this.speed * dt);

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

    if (this.pos.z < COURSE.finishZ) this.finished = true;
  }

  #crash(what) {
    this.alive = false;
    this.crashedInto = what;
    this.speed = 0;
  }
}
