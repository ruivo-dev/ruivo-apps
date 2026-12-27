// Race mode field: a pack of named rivals on scheduled lines down the
// valley. The crowd flyers are scenery; these are real opponents with
// target times, models, contrails and name tags, so Race mode is a pack
// race from launch to finish line, not a solo time trial against one ghost.
import * as THREE from "../vendor/three.module.js";
import { createFlyerModel, updateFlyerModel, disposeFlyerModel } from "./models.js";
import { CHARACTERS } from "./characters.js";
import { MAPS } from "./maps.js";
import { COURSE, centerX, heightAt } from "./world.js";
import { BlobShadow } from "./blob.js";

// One vivid livery per grid slot so the pack reads as distinct racers.
const RIVAL_LIVERIES = [
  { suit: 0xe23b5a, accent: 0x2a0d14, helmet: 0xffe6ea, membrane: 0xff7d92, tag: "#ff7d92", ink: "#ffe1e6" },
  { suit: 0xf5b93a, accent: 0x2a1d05, helmet: 0xfff3d6, membrane: 0xffd27a, tag: "#ffd27a", ink: "#fff2cf" },
  { suit: 0x9b6bff, accent: 0x170d2a, helmet: 0xf0e6ff, membrane: 0xc2a0ff, tag: "#c2a0ff", ink: "#f1e8ff" },
  { suit: 0x2ec4b6, accent: 0x08201d, helmet: 0xe3fff9, membrane: 0x7fe6dc, tag: "#7fe6dc", ink: "#e6fffb" },
  { suit: 0x3d7bff, accent: 0x0b1530, helmet: 0xe1ecff, membrane: 0x86adff, tag: "#86adff", ink: "#e6efff" },
  { suit: 0xff8a3d, accent: 0x2a1608, helmet: 0xfff0e0, membrane: 0xffb37a, tag: "#ffb37a", ink: "#fff0e2" },
];

// Relative pace of the grid slots: slot 0 is the pacesetter at the base
// rival speed, each row behind is a little slower, so the pack spreads out.
const RACE_PACE = [1.0, 0.965, 0.935, 0.905, 0.875, 0.85];
const LANES = [-52, -26, 0, 26, 52, 13];

// Each mountain fields a different pack temperament: line weave, wobble and
// lane spread change the shape of the fight, not just the speed number.
export const RACE_TEMPERAMENTS = {
  peak: { weave: 22, wobble: 9, lane: 1 },
  needle: { weave: 30, wobble: 14, lane: 0.82 },
  hollow: { weave: 16, wobble: 7, lane: 1.12 },
  redhorn: { weave: 34, wobble: 16, lane: 0.96 },
  gale: { weave: 40, wobble: 20, lane: 1.18 },
  glassfall: { weave: 26, wobble: 8, lane: 0.88 },
  glacier: { weave: 18, wobble: 6, lane: 1.06 },
};

/** Default number of rivals in a race (the player makes it +1 racers). */
export const RACE_FIELD = 5;

/**
 * Deterministic racer for a mountain and grid slot: consecutive roster
 * flyers other than the player's, shifted by the mountain so each course
 * fields a different pack.
 */
export function rivalFor(map, playerCharacterId, slot = 0) {
  const pool = CHARACTERS.filter((c) => c.id !== playerCharacterId);
  const idx = Math.max(0, MAPS.findIndex((m) => m.id === map.id));
  return pool[(idx * 3 + slot) % pool.length];
}

/**
 * Pacesetter's target average speed down the course (m/s). Scales with
 * mountain difficulty: The Peak ~63.5 m/s (~136 s), Gale Pass ~77.5 m/s.
 */
export function rivalSpeed(map) {
  return 56 + (map.difficulty || 1) * 3.2;
}

function nameTagTexture(name, livery) {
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
  ctx.fillStyle = "rgba(16, 6, 10, 0.72)";
  ctx.strokeStyle = livery.tag;
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, 12, w, 48, 24);
  else ctx.rect(x, 12, w, 48);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = livery.ink;
  ctx.fillText(label, 128, 37);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const TRAIL_POINTS = 44;
const TRAIL_STEP = 9; // metres between contrail samples

/** One racer on a scheduled line down the valley. */
export class Rival {
  constructor(scene, character, { slot = 0 } = {}) {
    this.scene = scene;
    this.character = character;
    this.slot = slot;
    this.livery = RIVAL_LIVERIES[slot % RIVAL_LIVERIES.length];
    this.group = createFlyerModel(character, this.livery);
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
        color: this.livery.suit,
        transparent: true,
        opacity: 0.65,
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
        map: nameTagTexture(character.name, this.livery),
        transparent: true,
        depthWrite: false,
        depthTest: false,
        opacity: 0.9,
      }),
    );
    this.tag.scale.set(18, 5.1, 1);
    this.tag.visible = false;
    this.tag.renderOrder = 5;
    scene.add(this.tag);

    this.active = false;
    this.world = null;
    this.temperament = RACE_TEMPERAMENTS.peak;
    this._avoid = 0;
    this._hazardX = 0;
    this._hazardY = 0;
    this.speed = 60; // nominal/base pace (sets the target time & grid order)
    this.currentSpeed = 60; // live pace after bounded rubber-banding
    this.rubber = 1;
    this.finishedAt = null;
    this.startZ = 0;
    this.finishZ = 0;
    this.scheduledTime = 0;
    this.t = 0;
    this.z = 0;
    this.x = 0;
    this.y = 0;
    this.startAlt = 0;
    this.phase = 0;
    this.lane = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.prev = new THREE.Vector3();
    this.dir = new THREE.Vector3(0, 0, -1);
    this._move = new THREE.Vector3();
    this._e = new THREE.Euler(0, 0, 0, "YXZ");
    this._fake = { pos: this.group.position, speed: 60, roll: 0, pitch: 0, stall: 0, tuck: true, flare: false };
  }

  /** Put this racer on the grid for the mountain at a given target speed. */
  start(map, speed, mapIndex = 0, world = null) {
    this.active = true;
    this.world = world;
    this._avoid = 0;
    this._hazardX = 0;
    this._hazardY = 0;
    this.speed = speed;
    this.currentSpeed = speed;
    this.rubber = 1;
    this.finishedAt = null;
    this.temperament = RACE_TEMPERAMENTS[map?.id] || RACE_TEMPERAMENTS.peak;
    // Staggered grid rows just ahead of the player's launch pad, and a lane
    // each so the pack starts side by side rather than on one pixel.
    this.startZ = COURSE.startZ - 20 - 35 - this.slot * 14;
    this.finishZ = map.finishZ;
    this.scheduledTime = Math.max(1, (this.startZ - this.finishZ) / this.speed);
    this.t = 0;
    this.phase = (mapIndex * 1.3 + this.slot * 1.9) % 6.283;
    this.lane = LANES[this.slot % LANES.length] * (this.temperament.lane ?? 1);
    this.startAlt = heightAt(centerX(COURSE.startZ - 20), COURSE.startZ - 20) + 210 + (this.slot % 2) * 9;
    this.x = centerX(this.startZ) + this.lane;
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
    this.tag.position.set(this.x, this.y + 7.5, this.z);
  }

  /** Take this racer off the course. */
  stop() {
    this.active = false;
    this.group.visible = false;
    this.blob.mesh.visible = false;
    this.trail.visible = false;
    this.tag.visible = false;
  }

  /** Nominal schedule position (z) at elapsed seconds t (pre-rubber-band). */
  zAt(t) {
    return Math.max(this.finishZ, this.startZ - this.speed * t);
  }

  /**
   * Bounded rubber-band: rivals ahead ease off (max -5%) once they have a
   * clear lead, rivals behind push (max +8%) so the pack stays in the fight.
   * Bounded and only while the player is alive and racing, so it can never
   * produce a runaway or erase a genuinely faster run.
   */
  paceFactor(player) {
    if (!player || !player.alive || player.finished || this.finishedAt != null) return 1;
    const gap = this.z - player.pos.z; // > 0: rival is behind (higher z)
    // Symmetric, bounded +/-6% so the pack stays close without favouring
    // either side of the chase.
    if (gap > 0) return 1 + Math.min(1, Math.max(0, gap - 40) / 900) * 0.06;
    return 1 - Math.min(1, Math.max(0, -gap - 120) / 1200) * 0.06;
  }

  /** Actual race clock when this racer crossed the finish (null while flying). */
  resultTime() {
    if (this.finishedAt != null) return this.finishedAt;
    const remaining = Math.max(0, this.z - this.finishZ);
    const speed = Math.max(1, this.currentSpeed || this.speed);
    return this.t + remaining / speed;
  }

  /** Fixed speed a racer travels at when projecting a finish time. */
  projectedTime() {
    if (this.finishedAt != null) return this.finishedAt;
    const remaining = Math.max(0, this.z - this.finishZ);
    return this.t + remaining / Math.max(1, this.currentSpeed || this.speed);
  }

  /** Seconds from launch until this racer's schedule reaches position z. */
  timeAtZ(z) {
    return (this.startZ - z) / this.speed;
  }

  /**
   * Lead time in seconds at the player's current z: positive means the
   * player is ahead of this racer's pace, negative means behind.
   */
  gapFor(playerZ, elapsed) {
    if (!this.active) return null;
    const pz = Math.max(playerZ, this.finishZ);
    const speed = Math.max(1, this.currentSpeed || this.speed);
    // Real positions now decide the gap: positive means the player is ahead.
    return (this.z - pz) / speed;
  }

  update(dt, player, t = 0) {
    if (!this.active) return;
    this.t += dt;
    this.prev.set(this.x, this.y, this.z);
    if (this.finishedAt == null) {
      // Advance from the live position, reacting mildly to the player's z.
      this.rubber = this.paceFactor(player);
      this.currentSpeed = this.speed * this.rubber;
      const rem = this.z - this.finishZ;
      const step = this.currentSpeed * dt;
      if (rem <= 0) {
        this.z = this.finishZ;
        this.finishedAt = this.t;
      } else if (step >= rem) {
        const over = step - rem;
        this.z = this.finishZ;
        this.finishedAt = Math.max(0, this.t - over / Math.max(1, this.currentSpeed));
      } else {
        this.z -= step;
      }
    } else {
      this.rubber = 1;
      this.currentSpeed = 0;
      this.z = this.finishZ;
    }

    // Plausible racing line: a lane each, weaving gently through the valley
    // corridor ~84 m over the deck, diving from launch height in the first
    // 900 m. Different phases keep the pack from flying in one line.
    const style = this.temperament;
    const weave = Math.sin(this.z * 0.005 + this.phase) * style.weave +
      Math.sin(this.z * 0.013 + this.slot * 2.1) * style.wobble;
    // Rivals read the same signature hazards the player faces: they lean
    // against shear corridors, rise over cold sinks and swerve rockfall lanes.
    let hx = 0;
    let hy = 0;
    const hw = this.world;
    if (hw?.shearZones?.length) {
      for (const zone of hw.shearZones) {
        const reach = zone.half + 90;
        const d = Math.abs(this.z - zone.z);
        if (d < reach) hx -= zone.dir * 42 * (1 - d / reach);
      }
    }
    if (hw?.downdrafts?.length) {
      for (const d of hw.downdrafts) {
        if (Math.abs(this.z - d.z) < 130 && Math.abs(this.x - d.x) < d.r + 40) {
          hy += 46 * (1 - Math.min(1, Math.abs(this.z - d.z) / 130));
        }
      }
    }
    if (hw?.rockfalls?.length) {
      for (const rf of hw.rockfalls) {
        const d = Math.abs(this.z - rf.z);
        if (d < 95 && Math.abs(this.x - rf.x) < rf.r * 2 + 26) {
          hx += (this.x >= rf.x ? 1 : -1) * (rf.r * 2 + 30) * (1 - d / 95);
        }
      }
    }
    const hk = 1 - Math.exp(-4 * dt);
    this._hazardX += (hx - this._hazardX) * hk;
    this._hazardY += (hy - this._hazardY) * hk;
    this.x = centerX(this.z) + this.lane + weave + this._hazardX;
    const floor = heightAt(this.x, this.z);
    const yTarget = floor + 72 + this.slot * 9 + Math.sin(this.z * 0.009 + this.phase) * 16 + this._hazardY;
    const dive = THREE.MathUtils.smoothstep(this.z, this.startZ - 900, this.startZ);
    this.y = this.startAlt + (yTarget - this.startAlt) * (1 - dive);
    if (this.y < floor + 24) this.y = floor + 24;

    // Keep the racing line clear of rocks, towers and trees: rise smoothly
    // over any collider within the wing span instead of clipping through it.
    const baseY = this.y;
    let need = 0;
    if (this.world?.collidersAround) {
      for (const c of this.world.collidersAround(this.x, this.z, 80)) {
        if (c.kind === "bridge") continue;
        if (Math.hypot(this.x - c.x, this.z - c.z) >= c.r + 18) continue;
        // Rotors are moving hazards without a static top: clear their sweep.
        const top = c.kind === "rotor"
          ? (c.y ?? heightAt(c.x, c.z)) + (c.r ?? 40) + 18
          : heightAt(c.x, c.z) + (c.top ?? 20) + 16;
        if (baseY < top) need = Math.max(need, top - baseY);
      }
    }
    this._avoid += (need - this._avoid) * (1 - Math.exp(-7 * dt));
    if (this._avoid > 0.05) this.y = baseY + this._avoid;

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
    this.tag.visible = near && this.z > this.finishZ - 30 && Math.abs(this.z - player.pos.z) < 700;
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

/**
 * The race pack: builds the grid, advances every racer each frame, and
 * answers "where am I in the pack" and "how did the race finish".
 */
export class RaceField {
  constructor(scene) {
    this.scene = scene;
    this.racers = [];
    this.active = false;
    this.total = 1;
    this._ids = "";
    this.schedules = [];
  }

  /** Put a fresh pack on the grid; rebuilds only if the roster changed. */
  start(map, playerCharacterId, count = RACE_FIELD, world = null) {
    const mapIndex = Math.max(0, MAPS.findIndex((m) => m.id === map.id));
    const poolSize = Math.max(1, CHARACTERS.length - 1);
    const n = Math.max(1, Math.min(count, poolSize));
    const chars = [];
    for (let i = 0; i < n; i++) chars.push(rivalFor(map, playerCharacterId, i));
    const ids = chars.map((c) => c.id).join(",");
    if (ids !== this._ids) {
      for (const r of this.racers) r.dispose();
      this.racers = chars.map((c, i) => new Rival(this.scene, c, { slot: i }));
      this._ids = ids;
    }
    const base = rivalSpeed(map);
    this.racers.forEach((r, i) => r.start(map, base * (RACE_PACE[i % RACE_PACE.length] || 0.85), mapIndex, world));
    this.active = true;
    this.total = this.racers.length + 1; // + the player
    this.schedules = this.racers
      .map((r) => ({ r, t: r.scheduledTime }))
      .sort((a, b) => a.t - b.t);
  }

  stop() {
    this.active = false;
    for (const r of this.racers) r.stop();
  }

  get leader() {
    return this.schedules[0]?.r ?? this.racers[0] ?? null;
  }

  /** Nominal pacesetter target time shown on the launch cue. */
  get pacesetterTime() {
    return this.schedules[0]?.t ?? 0;
  }

  /** Live projected finish time of the quickest rival (updates with rubber-band). */
  targetTime() {
    if (!this.racers.length) return 0;
    let best = Infinity;
    for (const r of this.racers) best = Math.min(best, r.projectedTime());
    return best === Infinity ? (this.schedules[0]?.t ?? 0) : best;
  }

  /** Rivals ordered by their live/projected finish time. */
  results() {
    return this.racers
      .map((r) => ({ r, time: r.projectedTime() }))
      .sort((a, b) => a.time - b.time);
  }

  update(dt, player, t = 0) {
    if (!this.active) return;
    for (const r of this.racers) r.update(dt, player, t + r.slot * 0.37);
  }

  /**
   * Live standings at the player's z: position in the pack and the gap in
   * seconds to the racer directly ahead (chase) or directly behind (lead).
   */
  status(playerZ, elapsed) {
    if (!this.active) return null;
    let pos = 1;
    let nearestAhead = null;
    let nearestBehind = null;
    for (const r of this.racers) {
      const gap = r.gapFor(playerZ, elapsed);
      if (gap == null) continue;
      if (gap < 0) {
        pos++;
        if (!nearestAhead || gap > nearestAhead.gap) nearestAhead = { name: r.character.name, gap };
      } else if (!nearestBehind || gap < nearestBehind.gap) {
        nearestBehind = { name: r.character.name, gap };
      }
    }
    if (pos === 1) {
      return { pos, total: this.total, kind: "lead", name: nearestBehind?.name ?? "", gap: nearestBehind?.gap ?? 0 };
    }
    return { pos, total: this.total, kind: "chase", name: nearestAhead?.name ?? "", gap: -(nearestAhead?.gap ?? 0) };
  }

  /**
   * Final classification once the run ends. `finishTime` (seconds) places
   * the player among the rivals' scheduled finish times; a crash or
   * unfinished run is a DNF and concedes to the pacesetter.
   */
  outcome(finished, finishTime) {
    if (!this.active || !this.racers.length) return null;
    const res = this.results();
    const winner = res[0].r;
    const total = this.total;
    if (!finished || finishTime == null) {
      return {
        won: false,
        place: null,
        total,
        margin: null,
        name: winner.character.name,
        winnerName: winner.character.name,
        dnf: true,
      };
    }
    let ahead = 0;
    for (const s of res) if (s.time < finishTime) ahead++;
    const place = ahead + 1;
    if (place === 1) {
      // First place: compare against the quickest rival (second overall).
      return {
        won: true,
        place: 1,
        total,
        margin: Math.max(0, res[0].time - finishTime),
        name: res[0].r.character.name,
        winnerName: winner.character.name,
      };
    }
    const justAhead = res[ahead - 1];
    return {
      won: false,
      place,
      total,
      margin: Math.max(0, finishTime - justAhead.time),
      name: justAhead.r.character.name,
      winnerName: winner.character.name,
    };
  }

  dispose() {
    for (const r of this.racers) r.dispose();
    this.racers = [];
    this.schedules = [];
    this._ids = "";
    this.active = false;
  }
}
