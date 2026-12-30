// Personal-best ghost: translucent replay of a stored run.
//
// The Blood host owns ghost recording/persistence and feeds the current ghost
// sample through viewState.ghostVisible / viewState.ghostPose. This module
// adapts Summit Rush's ghost into a render-only GhostVisual (plus the small
// recorder/storage helpers kept for parity and reuse by the host).
import * as THREE from "../vendor/three.module.js";
import { createFlyerModel, updateFlyerModel, disposeFlyerModel } from "./models.js";

const KEY = "blood-summit-rush-ghosts";
const SAMPLE_DT = 0.1;
const MAX_SAMPLES = 2400;

export class GhostRecorder {
  constructor() {
    this.reset();
  }

  reset() {
    this.t = 0;
    this.next = 0;
    this.samples = [];
  }

  update(player, dt) {
    this.t += dt;
    if (this.t < this.next || this.samples.length >= MAX_SAMPLES) return;
    this.next += SAMPLE_DT;
    const p = player.pos;
    const q = player.quat;
    this.samples.push([
      +this.t.toFixed(2),
      +p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1),
      +q.x.toFixed(3), +q.y.toFixed(3), +q.z.toFixed(3), +q.w.toFixed(3),
    ]);
  }
}

function readAll() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

export function loadGhost(mapId) {
  return readAll()[mapId] || null;
}

export function saveGhost(mapId, score, samples) {
  if (!samples?.length) return false;
  const all = readAll();
  const cur = all[mapId];
  if (cur && cur.score >= score) return false;
  all[mapId] = { score, samples };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

const _pos = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, "YXZ");
const _quat = new THREE.Quaternion();

function readNum(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

// Accepts the flexible ghost pose shapes the host may pass:
//   { x, y, z, yaw, pitch, roll }
//   { pos: [x,y,z] | {x,y,z}, yaw, pitch, roll }
//   { pos: [...], quat: [x,y,z,w] | {x,y,z,w} }
//   [x, y, z, yaw, pitch, roll]  or  [x, y, z, qx, qy, qz, qw]
//   { x, y, z, yaw, pitch, roll, targetTime }
function decodePose(pose, outPos, outQuat) {
  if (!pose) return false;
  if (Array.isArray(pose)) {
    if (pose.length >= 7) {
      outPos.set(readNum(pose[0]), readNum(pose[1]), readNum(pose[2]));
      outQuat.set(readNum(pose[3]), readNum(pose[4]), readNum(pose[5]), readNum(pose[6], 1)).normalize();
      return true;
    }
    if (pose.length >= 6) {
      outPos.set(readNum(pose[0]), readNum(pose[1]), readNum(pose[2]));
      _euler.set(readNum(pose[4]), readNum(pose[3]), readNum(pose[5]), "YXZ");
      outQuat.setFromEuler(_euler);
      return true;
    }
    if (pose.length >= 3) {
      outPos.set(readNum(pose[0]), readNum(pose[1]), readNum(pose[2]));
      outQuat.identity();
      return true;
    }
    return false;
  }
  if (typeof pose !== "object") return false;
  const p = pose.pos ?? pose.position ?? pose;
  if (Array.isArray(p)) outPos.set(readNum(p[0]), readNum(p[1]), readNum(p[2]));
  else outPos.set(readNum(p.x), readNum(p.y), readNum(p.z));
  const q = pose.quat ?? pose.quaternion;
  if (Array.isArray(q) && q.length >= 4) {
    outQuat.set(q[0], q[1], q[2], q[3]).normalize();
  } else if (q && typeof q === "object" && Number.isFinite(q.x)) {
    outQuat.set(q.x, q.y, q.z, q.w).normalize();
  } else {
    const yaw = readNum(pose.yaw);
    const pitch = readNum(pose.pitch);
    const roll = readNum(pose.roll);
    _euler.set(pitch, yaw, roll, "YXZ");
    outQuat.setFromEuler(_euler);
  }
  return true;
}

export class GhostVisual {
  constructor(scene, { character = null, color = 0x9fd8ff, opacity = 0.3 } = {}) {
    this.scene = scene;
    this.color = color;
    this.opacity = opacity;
    this.character = character || { id: "ghost", colors: { suit: 0x9fd8ff, accent: 0x14344d, helmet: 0xd6f2ff, membrane: 0x9fd8ff } };
    this.material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      side: THREE.DoubleSide,
    });
    this.model = null;
    this._build();
    this._fake = {
      pos: new THREE.Vector3(),
      speed: 58,
      roll: 0,
      pitch: 0,
      stall: 0,
      tuck: false,
      flare: false,
      trickActive: false,
    };
    this.visible = false;
    this.initialized = false;
  }

  _build() {
    if (this.model) {
      this.scene.remove(this.model);
      disposeFlyerModel(this.model);
      this.model = null;
    }
    const model = createFlyerModel(this.character);
    // Replace each part's material with the ghost shader; dispose originals.
    model.traverse((o) => {
      if (!o.isMesh) return;
      if (o.material && o.material !== this.material) {
        mergeDispose(o.material);
      }
      o.material = this.material;
      o.castShadow = false;
      o.frustumCulled = false;
    });
    model.visible = false;
    this.scene.add(model);
    this.model = model;
    this.initialized = false;
  }

  setCharacter(character) {
    const id = character?.id || "ghost";
    if (this.character?.id === id) return;
    this.character = character || this.character;
    this._build();
  }

  setColor(color, opacity = this.opacity) {
    this.material.color.set(color);
    this.material.opacity = opacity;
  }

  /**
   * @param {boolean} visible
   * @param {any} pose  flexible pose (see decodePose)
   * @param {number} dt
   * @param {number} now seconds
   */
  update(visible, pose, dt, now) {
    const show = !!visible && decodePose(pose, _pos, _quat);
    if (!this.model || !show) {
      if (this.model && this.model.visible) this.model.visible = false;
      this.visible = false;
      this.initialized = false;
      return;
    }
    this.visible = true;
    this.model.visible = true;
    this.model.position.copy(_pos);
    this.model.quaternion.copy(_quat);

    const fake = this._fake;
    fake.pos.copy(_pos);
    fake.speed = 58;
    // Read bank/pitch from the quaternion for wing/head life.
    _euler.setFromQuaternion(_quat, "YXZ");
    fake.roll = _euler.z;
    fake.pitch = _euler.x;
    fake.tuck = true;
    fake.flare = false;
    fake.stall = 0;
    if (!this.initialized) {
      // Reset the model's movement tracker so the ghost fades into flight.
      this.model.userData.hasLast = false;
      this.model.userData.active = 1;
      this.initialized = true;
    }
    updateFlyerModel(this.model, dt, fake, now);
    this.material.opacity = this.opacity * (0.88 + Math.sin(now * 2.4) * 0.12);
  }

  dispose() {
    if (this.model) {
      this.scene.remove(this.model);
      disposeFlyerModel(this.model);
      this.model = null;
    }
    this.material.dispose();
  }
}

function mergeDispose(mat) {
  const mats = Array.isArray(mat) ? mat : [mat];
  for (const m of mats) m?.dispose?.();
}
