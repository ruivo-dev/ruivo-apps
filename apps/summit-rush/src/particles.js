// Speed streaks: short line segments flowing past the camera.
import * as THREE from "../vendor/three.module.js";

const COUNT = 170;
const SPREAD = 26;
const AHEAD = 55;

export class SpeedLines {
  constructor(scene) {
    this.positions = new Float32Array(COUNT * 2 * 3);
    this.seeds = [];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.lines = new THREE.LineSegments(geo, mat);
    this.lines.frustumCulled = false;
    scene.add(this.lines);
    this.mat = mat;
    this.geo = geo;
    this.#respawnAll();
  }

  #randomPoint(out) {
    out.set(
      (Math.random() - 0.5) * SPREAD * 2,
      (Math.random() - 0.5) * SPREAD,
      -AHEAD * Math.random(),
    );
    return out;
  }

  #respawnAll() {
    this.seeds = [];
    const p = new THREE.Vector3();
    for (let i = 0; i < COUNT; i++) {
      this.#randomPoint(p);
      this.seeds.push({ local: p.clone(), len: 1 + Math.random() * 3 });
    }
  }

  update(player, dt) {
    const T = player.quat;
    const inv = T.clone().invert();
    const v = new THREE.Vector3();
    const tail = new THREE.Vector3();
    const travel = player.speed * dt;

    for (let i = 0; i < COUNT; i++) {
      const s = this.seeds[i];
      // Move against travel in suit-local space.
      s.local.z += travel;
      if (s.local.z > 10) {
        this.#randomPoint(s.local);
        s.local.z -= AHEAD;
        s.len = 1 + Math.random() * 3;
      }
      v.copy(s.local).applyQuaternion(T).add(player.pos);
      tail.copy(s.local).add(new THREE.Vector3(0, 0, -s.len * (0.5 + player.speed * 0.02))).applyQuaternion(T).add(player.pos);
      const o = i * 6;
      this.positions[o] = v.x;
      this.positions[o + 1] = v.y;
      this.positions[o + 2] = v.z;
      this.positions[o + 3] = tail.x;
      this.positions[o + 4] = tail.y;
      this.positions[o + 5] = tail.z;
    }
    this.geo.attributes.position.needsUpdate = true;
    const speedT = THREE.MathUtils.clamp((player.speed - 30) / 70, 0, 1);
    this.mat.opacity = speedT * 0.5;
    void inv;
  }
}
