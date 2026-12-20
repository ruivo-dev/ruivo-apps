// Ambient flyer crowd: other wingsuit pilots sharing the valley.
//
// Reads like a multiplayer lobby with bots: each flyer has a role and chases
// an offset around the player (wingman, rival, show-off), while passers keep a
// relative speed and overtake or fall behind. Models come from the real roster
// and are animated by the same wing code as the player. Pure decoration - they
// never collide - but a close pass charges the flow meter.
import * as THREE from "../vendor/three.module.js";
import { createFlyerModel, updateFlyerModel } from "./models.js";
import { CHARACTERS, liveryColors } from "./characters.js";
import { heightAt } from "./world.js";
import { BlobShadow } from "./blob.js";

const rand = (a, b) => a + Math.random() * (b - a);
const TRICK_TIME = 0.9;
const PASS_RADIUS = 16;
const PASS_COOLDOWN = 6;

// dx/dy/dz: target offset from the player. oscZ/oscF: how far and how fast the
// flyer jockeys back and forth. rel: relative speed for passers (m/s).
const ROLES = [
  { id: "wing", chase: true, dx: 34, dy: 3, dz: -22, oscZ: 10, oscF: 0.35, trick: [7, 12], rel: 0 },
  { id: "rival", chase: true, dx: -14, dy: 7, dz: -35, oscZ: 45, oscF: 0.22, trick: [10, 18], rel: 0, duel: true },
  { id: "showoff", chase: true, dx: 44, dy: -7, dz: -60, oscZ: 16, oscF: 0.45, trick: [3, 6], rel: 0 },
  { id: "diver", chase: false, dx: 12, dy: 50, dz: -110, trick: [8, 14], rel: 36 },
  { id: "cruiser", chase: false, dx: -26, dy: -8, dz: -70, trick: [6, 12], rel: -9 },
];

export class FlyerCrowd {
  constructor(scene, count = 4, { lowPower = false, onEvent = null } = {}) {
    this.items = [];
    this.lowPower = lowPower;
    this.onEvent = onEvent;
    this._e = new THREE.Euler(0, 0, 0, "YXZ");
    this._dir = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const ch = CHARACTERS[(i * 3 + 1) % CHARACTERS.length];
      const group = createFlyerModel(ch, liveryColors(ch));
      group.visible = false;
      scene.add(group);
      const blob = new BlobShadow(scene);
      blob.mesh.visible = false;
      this.items.push({
        group,
        blob,
        ch,
        role: ROLES[i % ROLES.length],
        roleIndex: i % ROLES.length,
        side: i % 2 ? -1 : 1,
        x: 0,
        y: 0,
        z: 0,
        dz: -60,
        speed: 44,
        phase: Math.random() * Math.PI * 2,
        roll: 0,
        pitch: 0,
        dir: new THREE.Vector3(0, 0, -1),
        prev: new THREE.Vector3(),
        trickT: 0,
        trickSpin: 0,
        trickType: "roll",
        nextTrick: rand(3, 9),
        passCooldown: 0,
        life: 0,
        fake: { pos: group.position, speed: 44, roll: 0, pitch: 0, stall: 0, tuck: false, flare: false },
      });
    }
  }

  reset(player) {
    for (const n of this.items) this.#spawn(n, player, true);
  }

  #spawn(n, player, initial = false) {
    // Rotate roles so the same personality is not always in the same slot.
    if (!initial) {
      n.roleIndex = (n.roleIndex + 1) % ROLES.length;
      n.role = ROLES[n.roleIndex];
      n.side = Math.random() < 0.5 ? -1 : 1;
    }
    n.dz = n.role.chase ? n.role.dz : rand(-160, -60);
    n.x = player.pos.x + n.role.dx * n.side;
    n.z = player.pos.z + n.dz;
    const floor = heightAt(n.x, n.z);
    n.y = Math.min(Math.max(player.pos.y + n.role.dy, floor + 20), floor + 300);
    n.speed = Math.max(22, player.speed + (n.role.rel || 0));
    n.phase = Math.random() * Math.PI * 2;
    n.trickT = 0;
    n.trickSpin = 0;
    n.nextTrick = rand(n.role.trick[0], n.role.trick[1]);
    n.passCooldown = 0;
    n.life = 0;
    n.rallyT = 0;
    n.behind = false;
    n.prev.set(n.x, n.y, n.z);
    n.group.position.set(n.x, n.y, n.z);
    n.group.visible = false;
  }

  // Pull a companion in tight for a few seconds (director rally event).
  rally() {
    const n = this.items.find((i) => i.role.chase) || this.items[0];
    if (!n) return;
    n.rallyT = 5;
    n.nextTrick = 0.3;
  }

  update(dt, player, t = 0) {
    for (const n of this.items) {
      n.life += dt;
      n.prev.set(n.x, n.y, n.z);

      // The anchor drifts: companions jockey around a target offset, passers
      // slide forward or backward at their relative speed.
      const osc = n.role.chase ? Math.sin(t * n.role.oscF + n.phase) * n.role.oscZ : 0;
      if (!n.role.chase) n.dz += (n.role.rel || 0) * dt;
      // A rally pulls one flyer in tight for a few seconds.
      if (n.rallyT > 0) n.rallyT -= dt;
      const rally = n.rallyT > 0;
      const tx = player.pos.x + (rally ? 12 * n.side : n.role.dx * n.side) + Math.sin(t * 0.4 + n.phase) * (n.role.chase ? 6 : 2);
      const ty = player.pos.y + (rally ? 1 : n.role.dy) + Math.sin(t * 0.5 + n.phase) * 4;
      const tz = player.pos.z + (rally ? -16 : n.dz + osc);

      const k = 1 - Math.exp(-(n.role.chase ? 2.4 : 1.4) * dt);
      n.x += (tx - n.x) * k;
      n.y += (ty - n.y) * k;
      n.z += (tz - n.z) * k;

      // Never sink into the mountain.
      const floor = heightAt(n.x, n.z);
      if (n.y < floor + 16) n.y = floor + 16;

      // Duel bookkeeping: announce when the rival and the player trade lead.
      if (n.role.duel) {
        const behind = n.z - player.pos.z > 0;
        if (behind !== n.behind && n.life > 1) {
          n.behind = behind;
          this.onEvent?.(behind ? "you-passed" : "rival-passed", n);
        } else {
          n.behind = behind;
        }
      }

      // Recycle passers once they are far ahead or behind (companions stay).
      if (!n.role.chase && (n.dz > 160 || n.dz < -650)) {
        this.#spawn(n, player);
        continue;
      }

      // Heading from actual motion, so both modes animate consistently.
      this._dir.set(n.x - n.prev.x, n.y - n.prev.y, n.z - n.prev.z);
      if (this._dir.lengthSq() > 1e-8) n.dir.lerp(this._dir.normalize(), 1 - Math.exp(-8 * dt)).normalize();
      const yaw = Math.atan2(-n.dir.x, -n.dir.z);
      const pitch = Math.asin(THREE.MathUtils.clamp(n.dir.y, -1, 1));
      const rollTarget = THREE.MathUtils.clamp(-n.dir.x * 1.6, -0.7, 0.7);
      n.roll += (rollTarget - n.roll) * (1 - Math.exp(-4 * dt));
      n.pitch += (pitch - n.pitch) * (1 - Math.exp(-4 * dt));

      // Occasional show-off trick: a barrel roll or a flip.
      n.nextTrick -= dt;
      if (n.trickT <= 0 && n.nextTrick <= 0) {
        n.trickT = TRICK_TIME;
        n.trickType = Math.random() < 0.5 ? "flip" : "roll";
        n.nextTrick = rand(n.role.trick[0], n.role.trick[1]);
      }
      let flip = 0;
      let spin = 0;
      if (n.trickT > 0) {
        n.trickT = Math.max(0, n.trickT - dt);
        const u = 1 - n.trickT / TRICK_TIME;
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
      fake.tuck = n.role.id === "diver";
      updateFlyerModel(n.group, dt, fake, t + n.phase);

      n.group.visible = Math.abs(n.z - player.pos.z) < 800;
      n.blob.mesh.visible = n.group.visible;
      if (n.group.visible) n.blob.update(n.x, n.z, n.y - heightAt(n.x, n.z), 8);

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
