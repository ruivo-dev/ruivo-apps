// Race rival pack for the Blood render layer.
//
// Reads the 5 rival slots (576 + i*8) from the Blood snapshot and drives a
// real wingsuit model per rival: livery colours from viewState.rivals[i],
// distinct wing silhouettes, animated flight pose, wingtip contrail, contact
// blob shadow and a race name tag. No rival simulation lives here.
import * as THREE from "../vendor/three.module.js";
import { createFlyerModel, updateFlyerModel, disposeFlyerModel } from "./models.js";
import { BlobShadow } from "./blob.js";
import { resolveRivalEntry, paletteKey } from "./colors.js";

const TRAIL_POINTS = 44;
const TRAIL_STEP = 9;

function nameTagTexture(name, colors) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 72;
  const ctx = c.getContext("2d");
  const label = name.toUpperCase();
  ctx.font = "800 30px ui-monospace, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const w = Math.min(244, ctx.measureText(label).width + 36);
  const x = (256 - w) / 2;
  const tag = "#" + colors.membrane.getHexString();
  const ink = "#" + colors.helmet.getHexString();
  ctx.fillStyle = "rgba(10, 8, 16, 0.74)";
  ctx.strokeStyle = tag;
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, 12, w, 48, 24);
  else ctx.rect(x, 12, w, 48);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.fillText(label, 128, 37);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class RivalPack {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.active = false;
    this._e = new THREE.Euler(0, 0, 0, "YXZ");
    this._suitColor = new THREE.Color();
    for (let i = 0; i < 5; i++) {
      this.items.push({
        index: i,
        key: "",
        entry: null,
        model: null,
        fake: {
          pos: new THREE.Vector3(),
          speed: 58,
          roll: 0,
          pitch: 0,
          stall: 0,
          tuck: true,
          flare: false,
          trickActive: false,
        },
        blob: null,
        trail: null,
        trailPos: null,
        trailN: 0,
        trailLast: new THREE.Vector3(Infinity, Infinity, Infinity),
        trailGeo: null,
        trailMat: null,
        tag: null,
        tagTex: null,
        prev: new THREE.Vector3(NaN, NaN, NaN),
        yaw: 0,
        pitch: 0,
        bank: 0,
        acc: 0,
        hasPrev: false,
        phase: i * 1.7,
        visible: false,
      });
    }
  }

  _disposeItem(it) {
    if (it.model) {
      this.scene.remove(it.model);
      disposeFlyerModel(it.model);
      it.model = null;
    }
    if (it.blob) {
      this.scene.remove(it.blob.mesh);
      it.blob.mesh.geometry.dispose();
      it.blob.mesh.material.dispose();
      it.blob = null;
    }
    if (it.trail) {
      this.scene.remove(it.trail);
      it.trailGeo?.dispose();
      it.trailMat?.dispose();
      it.trail = null;
      it.trailGeo = null;
      it.trailMat = null;
    }
    if (it.tag) {
      this.scene.remove(it.tag);
      it.tag.material.dispose();
      it.tagTex?.dispose();
      it.tag = null;
      it.tagTex = null;
    }
  }

  _ensure(it, entry) {
    const key = entry.name + "|" + entry.shapeId + "|" + paletteKey(entry.colors);
    if (it.key === key && it.model) return;
    this._disposeItem(it);
    it.key = key;
    it.entry = entry;
    const character = {
      id: entry.shapeId,
      name: entry.name,
      colors: {
        suit: entry.colors.suit,
        accent: entry.colors.accent,
        helmet: entry.colors.helmet,
        membrane: entry.colors.membrane,
      },
    };
    it.model = createFlyerModel(character);
    it.model.visible = false;
    this.scene.add(it.model);

    it.blob = new BlobShadow(this.scene);
    it.blob.mesh.visible = false;

    // Wingtip contrail ribbon.
    it.trailPos = new Float32Array(TRAIL_POINTS * 3);
    it.trailGeo = new THREE.BufferGeometry();
    it.trailGeo.setAttribute("position", new THREE.BufferAttribute(it.trailPos, 3).setUsage(THREE.DynamicDrawUsage));
    it.trailGeo.setDrawRange(0, 0);
    it.trailMat = new THREE.LineBasicMaterial({
      color: entry.colors.membrane,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    it.trail = new THREE.Line(it.trailGeo, it.trailMat);
    it.trail.frustumCulled = false;
    it.trail.visible = false;
    this.scene.add(it.trail);
    it.trailN = 0;
    it.trailLast.set(Infinity, Infinity, Infinity);

    it.tagTex = nameTagTexture(entry.name, entry.colors);
    it.tag = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: it.tagTex,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        opacity: 0.92,
        fog: false,
      }),
    );
    it.tag.scale.set(20, 5.6, 1);
    it.tag.visible = false;
    it.tag.renderOrder = 6;
    this.scene.add(it.tag);
    it.hasPrev = false;
  }

  /** Apply viewState.rivals[] (names + livery colours). */
  setRivals(list) {
    for (let i = 0; i < 5; i++) {
      const entry = resolveRivalEntry(list?.[i], i);
      this._ensure(this.items[i], entry);
    }
  }

  reset() {
    for (const it of this.items) {
      it.hasPrev = false;
      it.trailN = 0;
      it.trailLast.set(Infinity, Infinity, Infinity);
      it.trailGeo?.setDrawRange(0, 0);
    }
  }

  hide() {
    this.active = false;
    for (const it of this.items) {
      it.visible = false;
      if (it.model) it.model.visible = false;
      if (it.blob) it.blob.mesh.visible = false;
      if (it.trail) it.trail.visible = false;
      if (it.tag) it.tag.visible = false;
    }
  }

  /**
   * @param {Float32Array|number[]} snap Blood snapshot/world packet
   * @param {number} dt seconds
   * @param {number} nowSeconds
   * @param {THREE.Vector3} playerPos
   * @param {number} finishZ
   * @param {boolean} show race mode active
   */
  update(snap, dt, nowSeconds, playerPos, finishZ, show) {
    if (!show) {
      if (this.active) this.hide();
      return;
    }
    this.active = true;
    const step = THREE.MathUtils.clamp(dt || 0, 0, 0.1);
    for (const it of this.items) {
      const i = it.index;
      const o = 576 + i * 8;
      const x = snap[o], y = snap[o + 1], z = snap[o + 2];
      const cur = snap[o + 4], finished = snap[o + 6], phase = snap[o + 7];
      const travelOk = Math.abs(z - playerPos.z) < 1400 && z > finishZ - 80 && z < 120 && Number.isFinite(x) && Number.isFinite(y);
      if (!it.model) continue;
      it.visible = travelOk;
      it.model.visible = travelOk;
      if (it.trail) it.trail.visible = travelOk;
      if (it.blob) it.blob.mesh.visible = travelOk;
      if (it.tag) it.tag.visible = travelOk && Math.abs(z - playerPos.z) < 760;
      if (!travelOk) {
        it.hasPrev = false;
        continue;
      }

      const speed = Math.max(20, cur || 58);
      if (!it.hasPrev) {
        it.prev.set(x, y, z);
        it.hasPrev = true;
        it.yaw = 0;
        it.pitch = 0;
        it.bank = 0;
      } else {
        const mdx = x - it.prev.x, mdy = y - it.prev.y, mdz = z - it.prev.z;
        const mlen = Math.hypot(mdx, mdy, mdz);
        if (mlen > 1e-4) {
          const yawTarget = Math.atan2(mdx, -mdz);
          const pitchTarget = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(mdy / mlen, -1, 1)), -0.9, 0.9);
          let dyaw = yawTarget - it.yaw;
          while (dyaw > Math.PI) dyaw -= Math.PI * 2;
          while (dyaw < -Math.PI) dyaw += Math.PI * 2;
          const k = 1 - Math.exp(-5 * step);
          it.yaw += dyaw * k;
          it.pitch += (pitchTarget - it.pitch) * k;
          // Turn right (positive dyaw) banks right = negative visual roll.
          const bankTarget = THREE.MathUtils.clamp(-dyaw * 5.2, -0.62, 0.62);
          it.bank += (bankTarget - it.bank) * (1 - Math.exp(-4 * step));
        }
        it.prev.set(x, y, z);
      }

      const model = it.model;
      model.position.set(x, y, z);
      // Model local -Z is the flight direction: Y rotation = -heading.
      this._e.set(it.pitch, -it.yaw, it.bank, "YXZ");
      model.quaternion.setFromEuler(this._e);

      const fake = it.fake;
      fake.pos.set(x, y, z);
      fake.speed = speed;
      fake.roll = it.bank;
      fake.pitch = it.pitch;
      fake.tuck = true;
      fake.flare = false;
      fake.stall = THREE.MathUtils.clamp((26 - speed) / 16, 0, 1);
      updateFlyerModel(model, step, fake, nowSeconds + (phase || it.phase));

      // Contrail sampled every 9 m.
      if (it.trailLast.distanceToSquared(model.position) > TRAIL_STEP * TRAIL_STEP) {
        it.trailLast.copy(model.position);
        const arr = it.trailPos;
        const n = Math.min(it.trailN, TRAIL_POINTS - 1);
        if (n > 0) arr.copyWithin(3, 0, n * 3);
        arr[0] = x;
        arr[1] = y + 0.6;
        arr[2] = z;
        it.trailN = Math.min(it.trailN + 1, TRAIL_POINTS);
        it.trailGeo.setDrawRange(0, it.trailN);
        it.trailGeo.attributes.position.needsUpdate = true;
      }
      // Ground shadow.
      if (it.blob) {
        const ground = worldHeightProvider(x, z);
        const alt = Math.max(0, y - ground);
        it.blob.update(x, z, alt, 10);
      }
      if (it.tag) it.tag.position.set(x, y + 8.5, z);
    }
  }

  dispose() {
    for (const it of this.items) this._disposeItem(it);
    this.items = [];
  }
}

// BlobShadow calls heightAt() from world.js (already bound to the Blood
// terrain provider); imported lazily to avoid a cycle at module init.
import { heightAt as worldHeightProvider } from "./world.js";
