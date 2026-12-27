// Chase camera: speed-driven FOV, distance and lag, impact shake,
// crash pull-back, near-miss / ring feedback and high-speed handheld drift.
import * as THREE from "../vendor/three.module.js";
import { heightAt } from "./world.js";

const SPEED_FOV = 30; // extra degrees of FOV at top speed
const CRASH_PULLBACK = 16;
const CRASH_TIME = 2.6; // seconds for the post-impact pull-back to settle
const NEAR_MISS_FOV = 5.5;
const RING_ZOOM = 3.5;

export class ChaseCamera {
  constructor(camera) {
    this.camera = camera;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.shake = 0;
    this.fovPunch = 0;
    this.lookAhead = new THREE.Vector3();
    this.hasLookAhead = false;
    this.zoomPulse = 0;
    this.crash = 0;
    this.time = 0;
    this._baseFov = 62;
    this.fovOffset = 0; // user FOV offset in degrees
    this.distance = 1; // camera distance multiplier
    this.shakeScale = 1; // impact/stall shake intensity multiplier
    this._nearMisses = 0;
    this._ringsPassed = 0;
    this._alive = true;
    this._trick = false;
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler(0, 0, 0, "YXZ");
    this._offset = new THREE.Vector3();
    this._desired = new THREE.Vector3();
    this._lastPlayerPos = new THREE.Vector3();
    this._playerDelta = new THREE.Vector3();
    this._lookTarget = new THREE.Vector3();
    this._upTarget = new THREE.Vector3();
  }

  // The speed FOV widens the world for the rush, but a plain pull-back made
  // the flyer shrink to ~43% of its cruise size. Dollying the camera in by the
  // same ratio as the FOV widening keeps the hero's apparent size constant
  // while the scenery still stretches around it.
  #offsetFor(speedT, crash, comp = 1) {
    const aspect = this.#aspectDolly();
    const dist = this.distance ?? 1;
    return this._offset.set(
      0.8 * comp * aspect * dist,
      ((3.2 + speedT * 0.6) * comp + speedT * 0.9 + crash * 4.5) * aspect * dist,
      (12 * comp + crash * CRASH_PULLBACK) * aspect * dist,
    );
  }

  // A portrait viewport has a much narrower horizontal FOV, so the same chase
  // distance makes the flyer fill the screen. Pull back partially as the
  // aspect gets narrower; landscape stays exactly as it was.
  #aspectDolly() {
    const aspect = this.camera.aspect || 1;
    return THREE.MathUtils.clamp(Math.sqrt(1.6 / aspect), 1, 1.8);
  }

  // tan(base/2) / tan(speedFov/2): the distance ratio that preserves the
  // on-screen size of the subject when the FOV widens.
  #dollyComp(baseFov, speedT) {
    const half = (f) => Math.tan(THREE.MathUtils.degToRad(f) * 0.5);
    return half(baseFov) / Math.max(half(baseFov + speedT * SPEED_FOV), 0.0001);
  }

  // Rings passed so far, read off the world (main marks them via checkRing).
  #ringsPassed(player) {
    const rings = player.world && player.world.rings;
    if (!rings) return 0;
    let n = 0;
    for (const r of rings) if (r.passed) n++;
    return n;
  }

  snap(player, baseFov = this._baseFov) {
    this._baseFov = baseFov;
    this._e.set(player.pitch * 0.35, player.yaw, player.roll * 0.35, "YXZ");
    this._q.setFromEuler(this._e);
    this.#offsetFor(0, 0);
    this.pos.copy(this._offset).applyQuaternion(this._q).add(player.pos);
    this.look.copy(player.forward).multiplyScalar(26).add(player.pos);
    this.look.y += 1.2;
    this.up.set(0, 1, 0);
    this.shake = 0;
    this.fovPunch = 0;
    this.zoomPulse = 0;
    this.crash = 0;
    this._nearMisses = player.nearMisses || 0;
    this._ringsPassed = this.#ringsPassed(player);
    this._alive = player.alive;
    this._trick = !!player.trickActive;
    this._lastPlayerPos.copy(player.pos);
    this.camera.position.copy(this.pos);
    this.camera.up.copy(this.up);
    this.camera.lookAt(this.look);
    this.camera.fov = this._baseFov + (this.fovOffset ?? 0);
    this.camera.updateProjectionMatrix();
  }

  update(player, dt, baseFov = 62) {
    this._baseFov = baseFov;
    this.time += dt;

    const speedT = THREE.MathUtils.clamp((player.speed - 25) / 85, 0, 1);
    const shotFov = baseFov + (this.fovOffset ?? 0);

    // ---- feedback hooks (all read from the existing player surface) ------
    if (player.nearMisses > this._nearMisses) {
      this.fovPunch += NEAR_MISS_FOV;
      this.shake = Math.max(this.shake, 0.22);
    }
    this._nearMisses = player.nearMisses;

    const rings = this.#ringsPassed(player);
    if (rings > this._ringsPassed) this.zoomPulse = 1;
    this._ringsPassed = rings;

    if (this._alive && !player.alive) {
      this.crash = 1;
      this.shake = Math.max(this.shake, 1.4);
      this.fovPunch += 8;
    }
    this._alive = player.alive;

    if (player.trickActive && !this._trick) {
      this.shake = Math.max(this.shake, 0.14);
      this.fovPunch += 3;
    }
    this._trick = !!player.trickActive;

    // ---- decays -----------------------------------------------------------
    this.crash = Math.max(0, this.crash - dt / CRASH_TIME);
    this.fovPunch = Math.max(0, this.fovPunch - dt * 16);
    this.zoomPulse = Math.max(0, this.zoomPulse - dt * 3.4);

    // ---- follow position --------------------------------------------------
    this._e.set(player.pitch * 0.35, player.yaw, player.roll * 0.35, "YXZ");
    this._q.setFromEuler(this._e);
    this.#offsetFor(speedT, this.crash * this.crash, this.#dollyComp(shotFov, speedT));
    const desired = this._desired.copy(this._offset).applyQuaternion(this._q).add(player.pos);

    const followRate = player.alive ? 7.5 - speedT * 2.5 : 2.6;
    // Carry the player's own translation instead of lerping the absolute
    // position: smoothing the absolute position left the camera trailing
    // ~23 m behind at top speed (44 m after a crash), which shrank the hero
    // to a speck. Only the offset and rotation are eased now.
    this._playerDelta.subVectors(player.pos, this._lastPlayerPos);
    this._lastPlayerPos.copy(player.pos);
    this.pos.add(this._playerDelta);
    this.pos.lerp(desired, 1 - Math.exp(-followRate * dt));

    // ---- clearance: never clip terrain or props ---------------------------
    const ground = heightAt(this.pos.x, this.pos.z);
    if (this.pos.y < ground + 2.5) this.pos.y = ground + 2.5;
    const colliders = player.world?.collidersNear?.(this.pos.x, this.pos.z) ?? [];
    for (const c of colliders) {
      // Only push out sideways when the camera is actually below the prop.
      if (this.pos.y > heightAt(c.x, c.z) + (c.top ?? 20) + 1.5) continue;
      const dx = this.pos.x - c.x;
      const dz = this.pos.z - c.z;
      const d = Math.hypot(dx, dz) || 0.001;
      const minD = c.r + 2.5;
      if (d < minD) {
        this.pos.x += (dx / d) * (minD - d);
        this.pos.z += (dz / d) * (minD - d);
      }
    }

    // ---- look target ------------------------------------------------------
    if (player.alive) {
      this._lookTarget.copy(player.forward).multiplyScalar(26 + speedT * 14).add(player.pos);
      this._lookTarget.y += 1.2;
      // Slight look-ahead toward the next gate so it reads earlier during turns.
      if (this.hasLookAhead) this._lookTarget.lerp(this.lookAhead, 0.16);
    } else {
      this._lookTarget.copy(player.pos); // frame the impact
    }
    this.look.lerp(this._lookTarget, 1 - Math.exp(-9 * dt));

    // ---- up vector: partial roll ------------------------------------------
    this._upTarget.set(0, 1, 0).lerp(player.up, player.reduceMotion ? 0.1 : 0.35).normalize();
    this.up.lerp(this._upTarget, 1 - Math.exp(-6 * dt)).normalize();

    // ---- final transform + shake ------------------------------------------
    this.camera.position.copy(this.pos);
    this.camera.up.copy(this.up);

    // Handheld drift: only bites at high speed.
    const drift = speedT * speedT * 0.18;
    if (drift > 0.001 && !player.reduceMotion) {
      this.camera.position.x += (Math.sin(this.time * 1.7) * 0.6 + Math.sin(this.time * 3.1 + 2) * 0.4) * drift;
      this.camera.position.y += (Math.sin(this.time * 2.3 + 1.1) * 0.6 + Math.sin(this.time * 4.7) * 0.4) * drift * 0.6;
    }

    // Stall rattle plus decaying impact shake.
    const rattle = player.alive && player.stall > 0.05 ? player.stall * 0.1 : 0;
    const motion = player.reduceMotion ? 0.15 : 1;
    if (this.shake > 0.001 || rattle > 0) {
      const s = Math.max(this.shake, rattle) * motion * (this.shakeScale ?? 1);
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.position.z += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * (2.5 + this.shake * 4));
    }

    this.camera.lookAt(this.look);

    // A touch of roll shake keeps impacts from feeling like a slide.
    if (this.shake > 0.05) {
      const rollCalm = player.reduceMotion ? 0.15 : 1;
      this.camera.rotateZ((Math.random() - 0.5) * this.shake * 0.06 * (this.shakeScale ?? 1) * rollCalm);
    }

    // ---- FOV ---------------------------------------------------------------
    const calm = player.reduceMotion ? 0.25 : 1;
    const fovTarget = shotFov + speedT * SPEED_FOV * calm + this.fovPunch * calm - this.zoomPulse * RING_ZOOM * calm;
    const fovRate = this.crash > 0 ? 2.5 : 6;
    this.camera.fov += (fovTarget - this.camera.fov) * (1 - Math.exp(-fovRate * dt));
    this.camera.updateProjectionMatrix();
  }
}
