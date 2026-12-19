// Personal-best ghost: records a run's path and replays it as a translucent
// suit next time you fly the same mountain.
import * as THREE from "../vendor/three.module.js";
import { createFlyerModel } from "./models.js";

const KEY = "summit-rush-ghosts";
const SAMPLE_DT = 0.1;
const MAX_SAMPLES = 2400; // ~4 minutes at 10 Hz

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

export class GhostPlayer {
  constructor(scene, character, ghost) {
    this.scene = scene;
    this.samples = ghost?.samples || [];
    this.t = 0;
    this.i = 0;
    this.model = null;
    this._p = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._qb = new THREE.Quaternion();
    if (this.samples.length > 1) {
      this.model = createFlyerModel(character);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x9fd8ff,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.model.traverse((o) => {
        if (o.isMesh) o.material = mat;
      });
      scene.add(this.model);
    }
  }

  update(dt) {
    if (!this.model) return;
    this.t += dt;
    const s = this.samples;
    while (this.i < s.length - 2 && s[this.i + 1][0] <= this.t) this.i++;
    if (this.i >= s.length - 1) {
      this.model.visible = false;
      return;
    }
    const a = s[this.i];
    const b = s[this.i + 1];
    const span = Math.max(0.001, b[0] - a[0]);
    const k = THREE.MathUtils.clamp((this.t - a[0]) / span, 0, 1);
    this._p.set(
      a[1] + (b[1] - a[1]) * k,
      a[2] + (b[2] - a[2]) * k,
      a[3] + (b[3] - a[3]) * k,
    );
    this._q.set(a[4], a[5], a[6], a[7]);
    this._qb.set(b[4], b[5], b[6], b[7]);
    this._q.slerp(this._qb, k);
    this.model.position.copy(this._p);
    this.model.quaternion.copy(this._q);
  }

  dispose() {
    if (!this.model) return;
    this.scene.remove(this.model);
    this.model.traverse((o) => o.geometry?.dispose());
    this.model = null;
  }
}
