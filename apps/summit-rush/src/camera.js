// Chase camera with speed-driven FOV and partial roll following.
import * as THREE from "../vendor/three.module.js";
import { heightAt } from "./world.js";

export class ChaseCamera {
  constructor(camera) {
    this.camera = camera;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.shake = 0;
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler(0, 0, 0, "YXZ");
    this._v = new THREE.Vector3();
  }

  snap(player) {
    this._e.set(player.pitch * 0.5, player.yaw, player.roll * 0.35, "YXZ");
    this._q.setFromEuler(this._e);
    this.pos.copy(player.pos).add(this._v.set(0.8, 3.2, 12).applyQuaternion(this._q));
    this.look.copy(player.pos);
  }

  update(player, dt, baseFov = 62) {
    const e = this._e.set(player.pitch * 0.5, player.yaw, player.roll * 0.35, "YXZ");
    this._q.setFromEuler(e);
    const desired = this._v.set(0.8, 3.2, 12).applyQuaternion(this._q).add(player.pos);
    const k = 1 - Math.exp(-9 * dt);
    this.pos.lerp(desired, k);

    // Never clip into the mountain.
    const ground = heightAt(this.pos.x, this.pos.z);
    if (this.pos.y < ground + 2) this.pos.y = ground + 2;

    // Look ahead of the suit.
    const target = player.forward.clone().multiplyScalar(26).add(player.pos).add(new THREE.Vector3(0, 1.2, 0));
    this.look.lerp(target, 1 - Math.exp(-14 * dt));

    // Partial roll: blend world-up toward suit-up.
    const upTarget = new THREE.Vector3(0, 1, 0).lerp(player.up, 0.35).normalize();
    this.up.lerp(upTarget, 1 - Math.exp(-6 * dt)).normalize();

    this.camera.position.copy(this.pos);
    if (this.shake > 0) {
      const s = this.shake;
      this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s));
      this.shake = Math.max(0, this.shake - dt * 30);
    }
    this.camera.up.copy(this.up);
    this.camera.lookAt(this.look);

    const speedT = THREE.MathUtils.clamp((player.speed - 25) / 80, 0, 1);
    this.camera.fov += (baseFov + speedT * 26 - this.camera.fov) * (1 - Math.exp(-5 * dt));
    this.camera.updateProjectionMatrix();
  }
}
