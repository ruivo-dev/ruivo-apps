// Ambient flyer crowd: other wingsuit pilots sharing the valley.
//
// Each flyer runs a small behavior (cruise / race / trick) steered along a
// deterministic path curve, animated by the same wing code as the player.
// Pure decoration - they never collide - but a close pass charges the flow
// meter, so threading past one feels like flying in formation.
import * as THREE from "../vendor/three.module.js";
import { createFlyerModel, updateFlyerModel } from "./models.js";
import { CHARACTERS, liveryColors } from "./characters.js";
import { centerX, heightAt } from "./world.js";

const KINDS = [
  // speed m/s, clearance above the slope, lateral lane, seconds between tricks
  { id: "cruiser", speed: [36, 52], clearance: [70, 150], lane: [0.3, 1.0], trick: [9, 18], weave: 1.0 },
  { id: "racer", speed: [72, 98], clearance: [90, 170], lane: [0.08, 0.45], trick: [14, 26], weave: 0.55 },
  { id: "trickster", speed: [40, 56], clearance: [85, 170], lane: [0.15, 0.7], trick: [4, 8], weave: 1.3 },
];

const rand = (a, b) => a + Math.random() * (b - a);
const TRICK_TIME = 0.9;
const PASS_RADIUS = 16;
const PASS_COOLDOWN = 6;

export class FlyerCrowd {
  constructor(scene, count = 4) {
    this.items = [];
    this._e = new THREE.Euler(0, 0, 0, "YXZ");
    this._dir = new THREE.Vector3();
    this._here = new THREE.Vector3();
    this._ahead = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const ch = CHARACTERS[(i * 3 + 1) % CHARACTERS.length];
      const kind = KINDS[i % KINDS.length];
      const group = createFlyerModel(ch, liveryColors(ch));
      group.visible = false;
      scene.add(group);
      this.items.push({
        group,
        kind,
        z: 0,
        x: 0,
        y: 0,
        speed: 44,
        lane: 0.5,
        phase: Math.random() * Math.PI * 2,
        clearance: 100,
        roll: 0,
        pitch: 0,
        trickT: 0,
        trickSpin: 0,
        trickType: "roll",
        nextTrick: rand(3, 9),
        passCooldown: 0,
        fake: { pos: group.position, speed: 44, roll: 0, pitch: 0, stall: 0, tuck: false, flare: false },
      });
    }
  }

  reset(player) {
    for (const n of this.items) this.#spawn(n, player, true);
  }

  #spawn(n, player, initial = false) {
    // Recycle ahead of the player so there is always company down the valley.
    const z = player.pos.z - (initial ? rand(120, 480) : rand(180, 480));
    n.z = z;
    n.x = centerX(z) + rand(-180, 180);
    n.y = heightAt(n.x, z) + rand(60, 150);
    n.speed = rand(n.kind.speed[0], n.kind.speed[1]);
    n.lane = rand(n.kind.lane[0], n.kind.lane[1]);
    n.clearance = rand(n.kind.clearance[0], n.kind.clearance[1]);
    n.phase = Math.random() * Math.PI * 2;
    n.trickT = 0;
    n.trickSpin = 0;
    n.nextTrick = rand(n.kind.trick[0], n.kind.trick[1]);
    n.passCooldown = 0;
    n.group.position.set(n.x, n.y, n.z);
    n.group.visible = false;
  }

  // Where this flyer wants to be at a given z: a weaving lane above the slope.
  #path(n, z, out) {
    const x = centerX(z) + Math.sin(z * 0.0032 + n.phase) * 240 * n.lane * n.kind.weave;
    const y = heightAt(x, z) + n.clearance + Math.sin(z * 0.004 + n.phase * 2) * 25;
    return out.set(x, y, z);
  }

  update(dt, player, t = 0) {
    for (const n of this.items) {
      // Recycle when left behind or far ahead.
      if (n.z > player.pos.z + 450 || n.z < player.pos.z - 1300) this.#spawn(n, player);

      n.z -= n.speed * dt;

      const target = this.#path(n, n.z, this._here);
      const k = 1 - Math.exp(-1.6 * dt);
      n.x += (target.x - n.x) * k;
      n.y += (target.y - n.y) * k;

      // Heading from the path just ahead, so respawns never snap the model.
      this.#path(n, n.z - 14, this._ahead);
      this._dir.set(this._ahead.x - target.x, this._ahead.y - target.y, this._ahead.z - target.z).normalize();
      const yaw = Math.atan2(-this._dir.x, -this._dir.z);
      const pitch = Math.asin(THREE.MathUtils.clamp(this._dir.y, -1, 1));
      // Bank into the weave.
      const rollTarget = THREE.MathUtils.clamp(-this._dir.x * 1.6, -0.7, 0.7);
      n.roll += (rollTarget - n.roll) * (1 - Math.exp(-4 * dt));
      n.pitch += (pitch - n.pitch) * (1 - Math.exp(-4 * dt));

      // Occasional show-off trick: a barrel roll or a flip.
      n.nextTrick -= dt;
      if (n.trickT <= 0 && n.nextTrick <= 0) {
        n.trickT = TRICK_TIME;
        n.trickType = Math.random() < 0.5 ? "flip" : "roll";
        n.nextTrick = rand(n.kind.trick[0], n.kind.trick[1]);
      }
      let flip = 0;
      let spin = 0;
      if (n.trickT > 0) {
        n.trickT = Math.max(0, n.trickT - dt);
        const u = 1 - n.trickT / TRICK_TIME; // 0..1
        const eased = u * u * (3 - 2 * u);
        n.trickSpin = eased * Math.PI * 2;
        if (n.trickType === "flip") flip = n.trickSpin;
        else spin = n.trickSpin;
      }

      n.group.position.set(n.x, n.y, n.z);
      this._e.set(n.pitch + flip, yaw, n.roll + spin, "YXZ");
      n.group.quaternion.setFromEuler(this._e);

      const fake = n.fake;
      fake.speed = n.speed;
      fake.roll = n.roll;
      fake.pitch = n.pitch;
      fake.tuck = n.kind.id === "racer";
      updateFlyerModel(n.group, dt, fake, t + n.phase);

      n.group.visible = Math.abs(n.z - player.pos.z) < 700;

      // Formation bonus: a close pass tops up the flow meter.
      n.passCooldown = Math.max(0, n.passCooldown - dt);
      if (n.passCooldown <= 0 && n.group.visible && player.alive) {
        if (n.group.position.distanceTo(player.pos) < PASS_RADIUS) {
          n.passCooldown = PASS_COOLDOWN;
          player.chargeSurge(0.08);
        }
      }
    }
  }
}
