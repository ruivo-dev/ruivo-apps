// Named rival for Race mode: a pilot on a scheduled line down the valley.
// The crowd flyers are scenery; this one is a real opponent with a target
// time, a visible model, a contrail and a name tag, so Race mode is a duel
// from launch to finish line.
import * as THREE from "../vendor/three.module.js";
import { createFlyerModel, updateFlyerModel, disposeFlyerModel } from "./models.js";
import { CHARACTERS } from "./characters.js";
import { MAPS } from "./maps.js";
import { COURSE, centerX, heightAt } from "./world.js";
import { BlobShadow } from "./blob.js";

// Crimson suit so the rival reads instantly against the player's livery.
const RIVAL_LIVERY = { suit: 0xe23b5a, accent: 0x2a0d14, helmet: 0xffe6ea, membrane: 0xff7d92 };

/** Deterministic rival for a mountain: a flyer other than the player's. */
export function rivalFor(map, playerCharacterId) {
  const pool = CHARACTERS.filter((c) => c.id !== playerCharacterId);
  const idx = Math.max(0, MAPS.findIndex((m) => m.id === map.id));
  return pool[idx % pool.length];
}

/**
 * Target average speed down the course (m/s). Scales with mountain
 * difficulty: The Peak ~63.5 m/s (~136 s), Gale Pass ~77.5 m/s (~78 s).
 */
export function rivalSpeed(map) {
  return 60 + (map.difficulty || 1) * 3.5;
}

function nameTagTexture(name) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 72;
  const ctx = c.getContext("2d");
  const label = name.toUpperCase();
  ctx.font = "800 30px ui-monospace, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const w = Math.min(244, ctx.measureText(label).width + 34);
  const x = (256 - w) / 2;
  ctx.fillStyle = "rgba(20, 6, 10, 0.72)";
  ctx.strokeStyle = "rgba(255, 110, 130, 0.85)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, 12, w, 48, 24);
  else ctx.rect(x, 12, w, 48);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffe1e6";
  ctx.fillText(label, 128, 37);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const TRAIL_POINTS = 44;
const TRAIL_STEP = 9; // metres between contrail samples

export class Rival {
  constructor(scene, character) {
    this.scene = scene;
    this.character = character;
    this.group = createFlyerModel(character, RIVAL_LIVERY);
    this.group.visible = false;
    scene.add(this.group);

    this.blob = new BlobShadow(scene);
    this.blob.mesh.visible = false;

    // Wingtip contrail: a short additive ribbon of past positions.
    this._trailPos = new Float32Array(TRAIL_POINTS * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute("position", new THREE.BufferAttribute(this._trailPos, 3));
    trailGeo.setDrawRange(0, 0);
    this.trail = new THREE.Line(
      trailGeo,
      new THREE.LineBasicMaterial({
        color: 0xff5d78,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.trail.frustumCulled = false;
    this.trail.visible = false;
    scene.add(this.trail);
    this._trailN = 0;
    this._trailLast = new THREE.Vector3(Infinity, Infinity, Infinity);

    this.tag = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: nameTagTexture(character.name),
        transparent: true,
        depthWrite: false,
        depthTest: false,
        opacity: 0.92,
      }),
    );
    this.tag.scale.set(18, 5.1, 1);
    this.tag.visible = false;
    this.tag.renderOrder = 5;
    scene.add(this.tag);

    this.active = false;
    this.speed = 60;
    this.startZ = 0;
    this.finishZ = 0;
    this.scheduledTime = 0;
    this.t = 0;
    this.z = 0;
    this.x = 0;
    this.y = 0;
    this.startAlt = 0;
    this.phase = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.prev = new THREE.Vector3();
    this.dir = new THREE.Vector3(0, 0, -1);
    this._move = new THREE.Vector3();
    this._e = new THREE.Euler(0, 0, 0, "YXZ");
    this._fake = { pos: this.group.position, speed: 60, roll: 0, pitch: 0, stall: 0, tuck: true, flare: false };
  }

  /** Put the rival on the grid for this mountain. */
  start(map) {
    this.active = true;
    this.speed = rivalSpeed(map);
    this.startZ = COURSE.startZ - 20 - 35; // just ahead on the launch pad
    this.finishZ = map.finishZ;
    this.scheduledTime = Math.max(1, (this.startZ - this.finishZ) / this.speed);
    this.t = 0;
    this.phase = (Math.max(0, MAPS.findIndex((m) => m.id === map.id)) * 1.3) % 6.283;
    this.startAlt = heightAt(centerX(COURSE.startZ - 20), COURSE.startZ - 20) + 210;
    this.x = centerX(this.startZ) - 22;
    this.y = this.startAlt;
    this.z = this.startZ;
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.dir.set(0, 0, -1);
    this.prev.set(this.x, this.y, this.z);
    this._trailN = 0;
    this._trailLast.set(Infinity, Infinity, Infinity);
    this.trail.geometry.setDrawRange(0, 0);
    this.trail.visible = true;
    this.group.visible = true;
    this.group.position.set(this.x, this.y, this.z);
    this.tag.visible = true;
    this.tag.position.set(this.x, this.y + 7, this.z);
  }

  /** Take the rival off the course (end of run / leaving race mode). */
  stop() {
    this.active = false;
    this.group.visible = false;
    this.blob.mesh.visible = false;
    this.trail.visible = false;
    this.tag.visible = false;
  }

  /** Rival's scheduled course position (z) at elapsed seconds t. */
  zAt(t) {
    return Math.max(this.finishZ, this.startZ - this.speed * t);
  }

  /** Seconds from launch until the rival's schedule reaches position z. */
  timeAtZ(z) {
    return (this.startZ - z) / this.speed;
  }

  /**
   * Lead time in seconds at the player's current z: positive means the
   * player is ahead of the rival's pace, negative means behind.
   */
  gapFor(playerZ, elapsed) {
    if (!this.active) return null;
    const z = Math.max(playerZ, this.finishZ);
    return (this.startZ - z) / this.speed - elapsed;
  }

  update(dt, player, t = 0) {
    if (!this.active) return;
    this.t += dt;
    this.prev.set(this.x, this.y, this.z);
    this.z = this.zAt(this.t);

    // Plausible racing line: weave down the valley corridor, ~84 m over the
    // deck, diving down from the launch height over the first 900 m.
    const weave = Math.sin(this.z * 0.005 + this.phase) * 55 + Math.sin(this.z * 0.013 + 1.7) * 18;
    this.x = centerX(this.z) + weave;
    const floor = heightAt(this.x, this.z);
    const yTarget = floor + 84 + Math.sin(this.z * 0.009 + this.phase) * 22;
    const dive = THREE.MathUtils.smoothstep(this.z, this.startZ - 900, this.startZ);
    this.y = this.startAlt + (yTarget - this.startAlt) * (1 - dive);
    if (this.y < floor + 24) this.y = floor + 24;

    // Heading from the actual motion, like the crowd flyers.
    this._move.set(this.x - this.prev.x, this.y - this.prev.y, this.z - this.prev.z);
    if (this._move.lengthSq() > 1e-8) this.dir.lerp(this._move.normalize(), 1 - Math.exp(-6 * dt)).normalize();
    const yaw = Math.atan2(-this.dir.x, -this.dir.z);
    const pitch = Math.asin(THREE.MathUtils.clamp(this.dir.y, -1, 1));
    const rollTarget = THREE.MathUtils.clamp(-this.dir.x * 1.8, -0.65, 0.65);
    this.yaw += (yaw - this.yaw) * (1 - Math.exp(-4 * dt));
    this.pitch += (pitch - this.pitch) * (1 - Math.exp(-4 * dt));
    this.roll += (rollTarget - this.roll) * (1 - Math.exp(-4 * dt));

    this.group.position.set(this.x, this.y, this.z);
    this._e.set(this.pitch, this.yaw, this.roll, "YXZ");
    this.group.quaternion.setFromEuler(this._e);
    const fake = this._fake;
    fake.speed = this.speed;
    fake.roll = this.roll;
    fake.pitch = this.pitch;
    fake.tuck = true;
    updateFlyerModel(this.group, dt, fake, t + this.phase);

    // Contrail: append a point every 9 m travelled.
    if (this._trailLast.distanceToSquared(this.group.position) > TRAIL_STEP * TRAIL_STEP) {
      this._trailLast.copy(this.group.position);
      const arr = this._trailPos;
      const n = Math.min(this._trailN, TRAIL_POINTS - 1);
      arr.copyWithin(3, 0, n * 3);
      arr[0] = this.x;
      arr[1] = this.y;
      arr[2] = this.z;
      this._trailN = Math.min(this._trailN + 1, TRAIL_POINTS);
      this.trail.geometry.setDrawRange(0, this._trailN);
      this.trail.geometry.attributes.position.needsUpdate = true;
    }

    // Only draw what is in the same stretch of valley as the player.
    const near = Math.abs(this.z - player.pos.z) < 900 && this.z > this.finishZ - 160;
    this.group.visible = near && this.z > this.finishZ - 60;
    this.trail.visible = near;
    this.tag.visible = near && this.z > this.finishZ - 30;
    this.blob.mesh.visible = this.group.visible;
    if (this.tag.visible) this.tag.position.set(this.x, this.y + 7.5, this.z);
    if (this.group.visible) this.blob.update(this.x, this.z, this.y - floor, 10);
  }

  dispose() {
    this.stop();
    this.scene.remove(this.group);
    disposeFlyerModel(this.group);
    this.scene.remove(this.blob.mesh);
    this.blob.mesh.geometry.dispose();
    this.blob.mesh.material.dispose();
    this.scene.remove(this.trail);
    this.trail.geometry.dispose();
    this.trail.material.dispose();
    this.scene.remove(this.tag);
    this.tag.material.map?.dispose();
    this.tag.material.dispose();
  }
}
