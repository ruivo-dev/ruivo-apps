// SB-003 owns this file. Contract: docs/skybound-design.md
import * as THREE from "./three.module.min.js";

export class World {
  constructor(scene) {
    this.scene = scene;
    this.bounds = { x: 220, z: 220, top: 90 };
    this.rings = []; this.drones = []; this.colliders = [];
    this.onRing = () => {}; this.onSmash = () => {}; this.onRescue = () => {};
    this.group = new THREE.Group(); scene.add(this.group);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500),
      new THREE.MeshStandardMaterial({ color: 0x1b2a3a, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; this.group.add(ground);
    this._seeded = false;
  }
  reset(seed) {
    // PLACEHOLDER course — SB-003 replaces with instanced canyon city + rings + smashables.
    for (const r of this.rings) this.group.remove(r.mesh);
    this.rings = [];
    const mat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0e7490, roughness: 0.4 });
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.25, 10, 28), mat);
      mesh.position.set((i % 3 - 1) * 14, 12 + i * 1.5, -20 - i * 22);
      this.group.add(mesh);
      this.rings.push({ pos: mesh.position.clone(), mesh, taken: false });
    }
    this._seeded = true;
  }
  update(dt, t) { for (const r of this.rings) if (!r.taken) r.mesh.rotation.z += dt * 0.8; }
  collideSphere(pos, radius, outNormal) {
    if (pos.y < radius) { pos.y = radius; outNormal.set(0, 1, 0); return true; }
    return false;
  }
}
