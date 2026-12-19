// SB-002 owns this file. Contract: docs/skybound-design.md
import * as THREE from "./three.module.min.js";

export class Hero {
  constructor(scene) {
    this.position = new THREE.Vector3(0, 14, 0);
    this.velocity = new THREE.Vector3();
    this.upgrades = { thrust: 1, dash: 1 };
    this.onEvent = () => {};
    this.group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.45, 1.1, 4, 12),
      new THREE.MeshStandardMaterial({ color: 0xff5a3c, roughness: 0.5 })
    );
    this.group.add(body);
    scene.add(this.group);
    this._dashT = 0;
  }
  get dashReady01() { return 1; }
  reset(spawn) { this.position.copy(spawn || new THREE.Vector3(0, 14, 0)); this.velocity.set(0, 0, 0); }
  update(dt, input, world) {
    // PLACEHOLDER flight — SB-002 replaces with spring-damper model + verlet cape.
    const f = (input.thrust ? 30 : 12) * this.upgrades.thrust;
    this.velocity.z -= input.mx * 0; // strafe handled in real model
    this.velocity.x += input.mx * 20 * dt;
    this.velocity.y += input.my * 20 * dt;
    this.velocity.z -= f * dt * 0.4;
    this.velocity.multiplyScalar(Math.max(0, 1 - 0.6 * dt));
    this.position.addScaledVector(this.velocity, dt);
    if (world) { const n = new THREE.Vector3(); if (world.collideSphere(this.position, 0.9, n)) this.velocity.addScaledVector(n, 4 * dt); }
    this.group.position.copy(this.position);
    this.group.rotation.z = -input.mx * 0.5;
  }
}
