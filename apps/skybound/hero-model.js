// SB-038 owns this file. Async CC0 rigged hero (KayKit Adventurers Mage +
// Rig_Medium clips, see assets/hero/LICENSE.md) loaded behind the procedural
// placeholder in hero.js. The procedural hero stays as the fallback whenever
// the GLB fails to load. Animation state mapping, 0.15s crossfades, one mixer,
// zero per-frame allocations.
import * as THREE from "./three.module.min.js";
import { GLTFLoader } from "./vendor/GLTFLoader.js";

export const HERO_ASSET_URL = "./assets/hero/hero.glb";
const FADE = 0.15;
const MODEL_SCALE = 1.05;   // rig is ~2.2 u tall -> ~2.3 u hero
const MODEL_Y = -1.15;      // rig origin is at the feet; capsule centre is 0
const SWAP_DUR = 0.18;      // brief scale settle when the GLB replaces the placeholder
const CAPE_HALF_WIDTH = 0.41; // rig units; top row pin span before the chest bone scale
const ONE_SHOT_MAX = { dash: 0.75, hit: 0.45, strike_punch: 0.35, strike_kick: 0.4, victory: Infinity };

// Hero-facing state names -> clip names baked into hero.glb.
const LOOP_CLIP = { idle: "idle", cruise: "cruise", climb: "climb", brake: "brake" };

export class HeroModel {
  constructor(url = HERO_ASSET_URL) {
    this.group = new THREE.Group();
    this.group.position.y = MODEL_Y;
    this.group.scale.setScalar(MODEL_SCALE);
    this._pivot = new THREE.Group();
    this._pivot.rotation.y = Math.PI; // asset faces +Z, Skybound forward is -Z
    this.group.add(this._pivot);

    this.ready = false;
    this.failed = false;
    this.active = false;
    this.onReady = null;
    this.onFail = null;

    this._mixer = null;
    this._actions = new Map();
    this._current = null;
    this._state = null;
    this._locoState = "idle";
    this._override = null;
    this._overrideLeft = 0;
    this._victory = false;
    this._anchorBone = null;
    this._swapT = 0;
    this._speedN = 0;

    try {
      new GLTFLoader().load(url, (gltf) => this._onLoad(gltf), undefined, (err) => this._onError(err));
    } catch (err) {
      this._onError(err);
    }
  }

  _onLoad(gltf) {
    const model = gltf.scene;
    const seenMaterials = new Set();
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.frustumCulled = false; // skinned bounds move with the pose
      // Gentle self-illumination so the dark robe still reads against the neon
      // canyon at chase distance (same map, low intensity, no extra texture).
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m || seenMaterials.has(m) || !m.map) continue;
        seenMaterials.add(m);
        m.emissiveMap = m.map;
        m.emissive.setHex(0xffffff);
        m.emissiveIntensity = 0.14;
        m.needsUpdate = true;
      }
    });
    this._model = model;
    this._pivot.add(model);

    this._mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) {
      if (!clip.name) continue;
      const action = this._mixer.clipAction(clip);
      const looping = clip.name in LOOP_CLIP || clip.name === "idle" || clip.name === "cruise" || clip.name === "climb" || clip.name === "brake";
      action.setLoop(looping ? THREE.LoopRepeat : THREE.LoopOnce, looping ? Infinity : 1);
      action.clampWhenFinished = !looping;
      action.enabled = true;
      action.setEffectiveWeight(0);
      this._actions.set(clip.name, action);
    }
    this._anchorBone = model.getObjectByName("chest") || model.getObjectByName("spine") || model.getObjectByName("hips");

    this.ready = true;
    this.active = true;
    this._swapT = 0;
    this._play("idle", 0, true);
    if (this.onReady) this.onReady();
  }

  _onError(err) {
    this.failed = true;
    this.active = false;
    console.warn("[hero] hero.glb failed to load; keeping procedural hero.", err);
    if (this.onFail) this.onFail(err);
  }

  // Crossfade to a clip. restart=true replays one-shots from frame 0.
  _play(name, fade = FADE, restart = false) {
    const action = this._actions.get(name);
    if (!action) return;
    if (action === this._current && !restart) return;
    const prev = this._current;
    if (restart || !action.isRunning()) action.reset();
    action.setEffectiveWeight(1).play();
    if (prev && prev !== action) {
      if (fade > 0) {
        action.fadeIn(fade);
        prev.fadeOut(fade);
      } else {
        prev.stop();
        action.setEffectiveWeight(1);
      }
    } else if (fade > 0 && !prev) {
      action.fadeIn(fade);
    }
    this._current = action;
    this._state = name;
  }

  // Locomotion is the resting state: idle/cruise/climb/brake, with the cruise
  // loop time-scaled by speed. Ignored while a one-shot or victory owns the pose.
  setLocomotion(state, speedN = 0) {
    this._locoState = state in LOOP_CLIP ? state : "idle";
    this._speedN = speedN;
    if (!this.active || this._override || this._victory) return;
    const action = this._actions.get(this._locoState);
    if (action) {
      const ts = this._locoState === "cruise" ? 0.7 + speedN * 1.2
        : this._locoState === "climb" ? 1.15
          : this._locoState === "brake" ? 0.9 : 1;
      action.setEffectiveTimeScale(ts);
    }
    this._play(this._locoState, FADE);
  }

  playOneShot(name) {
    if (!this.active || this._victory) return;
    const action = this._actions.get(name);
    if (!action) return;
    this._override = name;
    this._overrideLeft = ONE_SHOT_MAX[name] ?? Math.min(action.getClip().duration, 0.8);
    this._play(name, FADE, true);
  }

  setVictory(on) {
    if (!this.active) return;
    this._victory = !!on;
    if (this._victory) {
      this._override = "victory";
      this._overrideLeft = Infinity;
      this._play("victory", FADE, true);
    } else {
      this._override = null;
      this._overrideLeft = 0;
      this._play(this._locoState, FADE);
    }
  }

  reset() {
    this._victory = false;
    this._override = null;
    this._overrideLeft = 0;
    this._locoState = "idle";
    this._speedN = 0;
    this._swapT = 1;
    this.group.scale.setScalar(MODEL_SCALE);
    if (!this.active) return;
    for (const action of this._actions.values()) action.stop();
    this._current = null;
    this._state = null;
    this._play("idle", 0, true);
  }

  // Fill cape pin positions in WORLD space from the chest/spine bone. The
  // caller reuses the same Vector3 array every frame (zero allocations).
  fillCapeAnchors(anchors, cols) {
    const bone = this._anchorBone;
    if (!bone) return false;
    bone.updateWorldMatrix(true, false);
    const m = bone.matrixWorld;
    for (let c = 0; c < cols; c++) {
      const u = cols > 1 ? c / (cols - 1) : 0.5;
      anchors[c].set((u - 0.5) * CAPE_HALF_WIDTH * 2, 0.12, -0.18).applyMatrix4(m);
    }
    return true;
  }

  update(dt) {
    if (!this.active) return;
    if (this._swapT < 1) {
      this._swapT = Math.min(1, this._swapT + dt / SWAP_DUR);
      const u = this._swapT;
      this.group.scale.setScalar(MODEL_SCALE * (0.9 + 0.1 * u * u * (3 - 2 * u)));
    }
    if (this._override && this._overrideLeft !== Infinity) {
      this._overrideLeft -= dt;
      if (this._overrideLeft <= 0) {
        this._override = null;
        this._play(this._locoState, FADE);
      }
    }
    this._mixer.update(dt);
  }
}
