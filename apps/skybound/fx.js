// SB-004 owns this file. Contract: docs/skybound-design.md
// Pooled particles / shockwaves / debris / speed-lines + WebAudio synth Sound.
// No assets, no external calls, no per-burst allocations (all pools preallocated).
//
// Stub API preserved: FX.burst, FX.shockwave, FX.kick, FX.speedFov, FX.update
// (main reads fx.shakeAmt), Sound.resume/setMuted/pickup/smash/dash/rescue/ui/gameOver.
// Additive (backward compatible): FX.setSpeed01(v) [+ FX.setWind alias],
// FX.debrisBurst(pos,color,n,speed) [aliases debris/spawnDebris], FX.smashFX(pos,color)
// (burst+debris+shockwave+kick in one call), FX.dashKick(), Sound.setWind(0..1)
// [+ Sound.setSpeed01 alias], Sound.nearMiss() (tick for near-miss).
// SB-001 wiring suggestion: per frame fx.setSpeed01(speedN); sound.setWind(speedN);
// on smash fx.smashFX(pos, hex) instead of burst+kick; on near-miss sound.nearMiss().
import * as THREE from "./three.module.min.js";

const MAX_PARTICLES = 2000;
const MAX_DEBRIS = 260;
const MAX_SHOCKWAVES = 18;
const SPEED_LINE_COUNT = 80;
const TAU = Math.PI * 2;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const posXYZ = (p, out) => {
  if (Array.isArray(p)) out.set(p[0] || 0, p[1] || 0, p[2] || 0);
  else if (p) out.set(p.x || 0, p.y || 0, p.z || 0);
  return out;
};
const hexRGB = (hex, out) => {
  const h = (hex | 0) >>> 0;
  out[0] = ((h >> 16) & 255) / 255; out[1] = ((h >> 8) & 255) / 255; out[2] = (h & 255) / 255;
  return out;
};

// Soft round sprite for points (procedural, generated once).
function makeDotTexture() {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.85)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class FX {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.shakeAmt = 0;              // read by main (stub contract)
    this.speed01 = 0;               // smoothed speed 0..1 (additive introspection)
    this._speedTarget = 0;
    this._speedExplicit = false;    // true once setSpeed01/speedFov(v) called; then no inference
    this._tmpColor = new THREE.Color();
    this._fovKick = 0;
    this._t = 0;
    this._tmpV = new THREE.Vector3(); this._tmpV2 = new THREE.Vector3(); this._tmpV3 = new THREE.Vector3();
    this._tmpQ = new THREE.Quaternion();
    this._tmpE = new THREE.Euler();
    this._tmpM = new THREE.Matrix4();
    this._tmpS = new THREE.Vector3();
    this._col = [0, 0, 0];
    this._lastCamPos = new THREE.Vector3();
    this._camSmooth = new THREE.Vector3();
    this._camInit = false;

    this._initParticles(scene);
    this._initDebris(scene);
    this._initShockwaves(scene);
    this._initSpeedLines(scene);
  }

  // ---------- particles ----------
  _initParticles(scene) {
    this._pPos = new Float32Array(MAX_PARTICLES * 3);
    this._pCol = new Float32Array(MAX_PARTICLES * 3);
    this._pBase = new Float32Array(MAX_PARTICLES * 3);
    this._pVel = new Float32Array(MAX_PARTICLES * 3);
    this._pLife = new Float32Array(MAX_PARTICLES);
    this._pMaxLife = new Float32Array(MAX_PARTICLES);
    this._pGrav = new Float32Array(MAX_PARTICLES);
    this._pCursor = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) this._pPos[i * 3 + 1] = -9999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this._pPos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(this._pCol, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({
      size: 0.55, map: makeDotTexture(), vertexColors: true, transparent: true,
      opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    this._points = new THREE.Points(geo, mat);
    this._points.frustumCulled = false;
    this._points.renderOrder = 20;
    scene.add(this._points);
  }

  burst(pos, colorHex, n = 24, speed = 8, lifeOpt) {
    const life = (lifeOpt && typeof lifeOpt === "object") ? (lifeOpt.life ?? 0.9) : (lifeOpt ?? 0.9);
    const gravity = (lifeOpt && typeof lifeOpt === "object") ? (lifeOpt.gravity ?? 7) : 7;
    const up = (lifeOpt && typeof lifeOpt === "object") ? (lifeOpt.up ?? 0) : 0;
    posXYZ(pos, this._tmpV);
    hexRGB(colorHex, this._col);
    const px = this._tmpV.x, py = this._tmpV.y, pz = this._tmpV.z;
    const cr = this._col[0], cg = this._col[1], cb = this._col[2];
    const count = Math.max(1, Math.min(MAX_PARTICLES, n | 0));
    for (let k = 0; k < count; k++) {
      const i = this._pCursor; this._pCursor = (this._pCursor + 1) % MAX_PARTICLES;
      const i3 = i * 3;
      const z = Math.random() * 2 - 1, th = Math.random() * TAU, r = Math.sqrt(Math.max(0, 1 - z * z));
      const sp = speed * (0.25 + Math.random() * 0.75);
      this._pPos[i3] = px; this._pPos[i3 + 1] = py; this._pPos[i3 + 2] = pz;
      this._pVel[i3] = r * Math.cos(th) * sp;
      this._pVel[i3 + 1] = z * sp + up;
      this._pVel[i3 + 2] = r * Math.sin(th) * sp;
      const bright = (0.65 + Math.random() * 0.6);
      this._pBase[i3] = cr * bright; this._pBase[i3 + 1] = cg * bright; this._pBase[i3 + 2] = cb * bright;
      this._pCol[i3] = this._pBase[i3]; this._pCol[i3 + 1] = this._pBase[i3 + 1]; this._pCol[i3 + 2] = this._pBase[i3 + 2];
      const ml = life * (0.5 + Math.random() * 0.7);
      this._pLife[i] = ml; this._pMaxLife[i] = ml; this._pGrav[i] = gravity;
    }
    this._points.geometry.attributes.color.needsUpdate = true;
    this._points.geometry.attributes.position.needsUpdate = true;
  }

  _updateParticles(dt) {
    const pos = this._pPos, col = this._pCol, base = this._pBase, vel = this._pVel;
    // SB-009: hoist the drag exponential out of the per-particle loop (was one
    // Math.exp per live particle per frame) and skip the GPU buffer upload
    // entirely while no particles are alive (menu/idle frames were uploading
    // 2000*3 floats x2 attributes every frame for nothing).
    const drag = Math.exp(-1.1 * dt);
    let anyAlive = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this._pLife[i] <= 0) continue;
      anyAlive = true;
      this._pLife[i] -= dt;
      const i3 = i * 3;
      if (this._pLife[i] <= 0) { pos[i3 + 1] = -9999; col[i3] = col[i3 + 1] = col[i3 + 2] = 0; continue; }
      vel[i3] *= drag; vel[i3 + 2] *= drag;
      vel[i3 + 1] = vel[i3 + 1] * drag - this._pGrav[i] * dt;
      pos[i3] += vel[i3] * dt; pos[i3 + 1] += vel[i3 + 1] * dt; pos[i3 + 2] += vel[i3 + 2] * dt;
      if (pos[i3 + 1] < 0.06) { pos[i3 + 1] = 0.06; vel[i3 + 1] *= -0.32; }
      const f = this._pLife[i] / this._pMaxLife[i];
      const b = f * f * 0.9 + f * 0.1;
      col[i3] = base[i3] * b; col[i3 + 1] = base[i3 + 1] * b; col[i3 + 2] = base[i3 + 2] * b;
    }
    if (!anyAlive) return;
    this._points.geometry.attributes.position.needsUpdate = true;
    this._points.geometry.attributes.color.needsUpdate = true;
  }

  // ---------- debris (instanced boxes: gravity, spin, one bounce, shrink-fade) ----------
  _initDebris(scene) {
    this._dPos = new Float32Array(MAX_DEBRIS * 3);
    this._dVel = new Float32Array(MAX_DEBRIS * 3);
    this._dRot = new Float32Array(MAX_DEBRIS * 3);       // euler radians
    this._dSpin = new Float32Array(MAX_DEBRIS * 3);      // rad/s per axis
    this._dLife = new Float32Array(MAX_DEBRIS);
    this._dMaxLife = new Float32Array(MAX_DEBRIS);
    this._dScale = new Float32Array(MAX_DEBRIS);
    this._dBounced = new Uint8Array(MAX_DEBRIS);
    this._dCursor = 0;
    const geo = new THREE.BoxGeometry(0.34, 0.34, 0.34);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.15 });
    this._debrisMesh = new THREE.InstancedMesh(geo, mat, MAX_DEBRIS);
    this._debrisMesh.frustumCulled = false;
    this._debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const c = new THREE.Color(0);
    this._tmpM.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this._debrisMesh.setMatrixAt(i, this._tmpM);
      this._debrisMesh.setColorAt(i, c);
    }
    this._debrisMesh.instanceMatrix.needsUpdate = true;
    if (this._debrisMesh.instanceColor) this._debrisMesh.instanceColor.needsUpdate = true;
    scene.add(this._debrisMesh);
  }

  debrisBurst(pos, colorHex, n = 12, speed = 7) {
    posXYZ(pos, this._tmpV);
    hexRGB(colorHex, this._col);
    const px = this._tmpV.x, py = this._tmpV.y, pz = this._tmpV.z;
    const count = Math.max(1, Math.min(MAX_DEBRIS, n | 0));
    const c = this._tmpColor;
    for (let k = 0; k < count; k++) {
      const i = this._dCursor; this._dCursor = (this._dCursor + 1) % MAX_DEBRIS;
      const i3 = i * 3;
      const z = Math.random() * 2 - 1, th = Math.random() * TAU, r = Math.sqrt(Math.max(0, 1 - z * z));
      const sp = speed * (0.35 + Math.random() * 0.85);
      this._dPos[i3] = px; this._dPos[i3 + 1] = py; this._dPos[i3 + 2] = pz;
      this._dVel[i3] = r * Math.cos(th) * sp;
      this._dVel[i3 + 1] = Math.abs(z * sp) + speed * 0.35;
      this._dVel[i3 + 2] = r * Math.sin(th) * sp;
      this._dRot[i3] = Math.random() * TAU; this._dRot[i3 + 1] = Math.random() * TAU; this._dRot[i3 + 2] = Math.random() * TAU;
      this._dSpin[i3] = (Math.random() - 0.5) * 14; this._dSpin[i3 + 1] = (Math.random() - 0.5) * 14; this._dSpin[i3 + 2] = (Math.random() - 0.5) * 14;
      const bright = 0.55 + Math.random() * 0.7;
      c.setRGB(Math.min(1, this._col[0] * bright + 0.06), Math.min(1, this._col[1] * bright + 0.06), Math.min(1, this._col[2] * bright + 0.08));
      this._debrisMesh.setColorAt(i, c);
      const ml = 0.9 + Math.random() * 0.9;
      this._dLife[i] = ml; this._dMaxLife[i] = ml;
      this._dScale[i] = 0.6 + Math.random() * 1.1;
      this._dBounced[i] = 0;
    }
    if (this._debrisMesh.instanceColor) this._debrisMesh.instanceColor.needsUpdate = true;
  }
  debris(pos, colorHex, n, speed) { return this.debrisBurst(pos, colorHex, n, speed); }
  spawnDebris(pos, colorHex, n, speed) { return this.debrisBurst(pos, colorHex, n, speed); }

  _updateDebris(dt) {
    let any = false;
    for (let i = 0; i < MAX_DEBRIS; i++) {
      if (this._dLife[i] <= 0) continue;
      any = true;
      this._dLife[i] -= dt;
      const i3 = i * 3;
      if (this._dLife[i] <= 0) {
        this._tmpM.makeScale(0, 0, 0); this._debrisMesh.setMatrixAt(i, this._tmpM); continue;
      }
      this._dVel[i3 + 1] -= 20 * dt;
      this._dPos[i3] += this._dVel[i3] * dt;
      this._dPos[i3 + 1] += this._dVel[i3 + 1] * dt;
      this._dPos[i3 + 2] += this._dVel[i3 + 2] * dt;
      const floorY = 0.17 * this._dScale[i];
      if (this._dPos[i3 + 1] < floorY) {
        this._dPos[i3 + 1] = floorY;
        if (!this._dBounced[i]) {
          this._dBounced[i] = 1;
          this._dVel[i3 + 1] *= -0.42; this._dVel[i3] *= 0.65; this._dVel[i3 + 2] *= 0.65;
          this._dSpin[i3] *= 0.45; this._dSpin[i3 + 1] *= 0.45; this._dSpin[i3 + 2] *= 0.45;
        } else { this._dVel[i3 + 1] = 0; this._dVel[i3] *= 0.8; this._dVel[i3 + 2] *= 0.8; }
      }
      this._dRot[i3] += this._dSpin[i3] * dt; this._dRot[i3 + 1] += this._dSpin[i3 + 1] * dt; this._dRot[i3 + 2] += this._dSpin[i3 + 2] * dt;
      const frac = this._dLife[i] / this._dMaxLife[i];
      const s = this._dScale[i] * (frac < 0.3 ? frac / 0.3 : 1);
      this._tmpE.set(this._dRot[i3], this._dRot[i3 + 1], this._dRot[i3 + 2]);
      this._tmpQ.setFromEuler(this._tmpE);
      this._tmpV.set(this._dPos[i3], this._dPos[i3 + 1], this._dPos[i3 + 2]);
      this._tmpS.set(s, s, s);
      this._tmpM.compose(this._tmpV, this._tmpQ, this._tmpS);
      this._debrisMesh.setMatrixAt(i, this._tmpM);
    }
    if (any) this._debrisMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------- shockwaves (expanding camera-facing rings, pooled) ----------
  _initShockwaves(scene) {
    this._waves = [];
    const geo = new THREE.RingGeometry(0.9, 1, 48);
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 21;
      scene.add(mesh);
      this._waves.push({ mesh, mat, life: 0, maxLife: 0.55, maxR: 9 });
    }
    this._waveCursor = 0;
  }

  shockwave(pos, colorHex) {
    const w = this._waves[this._waveCursor]; this._waveCursor = (this._waveCursor + 1) % MAX_SHOCKWAVES;
    posXYZ(pos, this._tmpV);
    w.mesh.position.copy(this._tmpV);
    w.mat.color.setHex(colorHex | 0);
    w.life = w.maxLife; w.mesh.visible = true; w.mesh.scale.setScalar(0.3);
    if (this.camera) w.mesh.lookAt(this.camera.position);
  }

  _updateShockwaves(dt) {
    for (const w of this._waves) {
      if (w.life <= 0) continue;
      w.life -= dt;
      if (w.life <= 0) { w.mesh.visible = false; w.mat.opacity = 0; continue; }
      const t = 1 - w.life / w.maxLife;                 // 0..1
      const eased = 1 - Math.pow(1 - t, 3);             // easeOutCubic
      w.mesh.scale.setScalar(0.3 + eased * w.maxR);
      w.mat.opacity = (1 - t) * 0.9;
      if (this.camera) w.mesh.lookAt(this.camera.position);
    }
  }

  // ---------- speed lines (radial streaks recycled around the camera) ----------
  _initSpeedLines(scene) {
    this._slPos = new Float32Array(SPEED_LINE_COUNT * 6);
    this._slAng = new Float32Array(SPEED_LINE_COUNT);
    this._slRad = new Float32Array(SPEED_LINE_COUNT);
    this._slZ = new Float32Array(SPEED_LINE_COUNT);
    for (let i = 0; i < SPEED_LINE_COUNT; i++) this._slRespawn(i, true);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this._slPos, 3).setUsage(THREE.DynamicDrawUsage));
    this._slMat = new THREE.LineBasicMaterial({
      color: 0xeaf6ff, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this._speedLines = new THREE.LineSegments(geo, this._slMat);
    this._speedLines.frustumCulled = false;
    this._speedLines.renderOrder = 22;
    this._speedLines.visible = false;
    scene.add(this._speedLines);
  }

  _slRespawn(i, scatter) {
    this._slAng[i] = Math.random() * TAU;
    this._slRad[i] = 2.6 + Math.random() * 8.5;
    this._slZ[i] = scatter ? (-2 - Math.random() * 32) : (-30 - Math.random() * 8);
  }

  _updateSpeedLines(dt) {
    if (!this.camera) return;
    const s = this.speed01;
    const fade = s <= 0.32 ? 0 : Math.min(1, (s - 0.32) / 0.5);
    this._slMat.opacity = fade * 0.5;
    this._speedLines.visible = fade > 0.02;
    if (!this._speedLines.visible) return;
    const cam = this.camera;
    const speedZ = 14 + 42 * s;
    const len = 0.8 + 5.5 * s;
    for (let i = 0; i < SPEED_LINE_COUNT; i++) {
      this._slZ[i] += dt * speedZ;
      if (this._slZ[i] > -1.2) this._slRespawn(i, false);
      const x = Math.cos(this._slAng[i]) * this._slRad[i];
      const y = Math.sin(this._slAng[i]) * this._slRad[i] * 0.8;
      const z = this._slZ[i], i6 = i * 6;
      // taper length near the camera plane so streaks don't blow up to screen-wide lines
      const nearF = 0.2 + 0.8 * Math.min(1, Math.max(0, (-z - 1.2) / 6));
      this._tmpV.set(x, y, z).applyQuaternion(cam.quaternion).add(cam.position);
      this._tmpV2.set(x, y, z - len * nearF).applyQuaternion(cam.quaternion).add(cam.position);
      this._slPos[i6] = this._tmpV.x; this._slPos[i6 + 1] = this._tmpV.y; this._slPos[i6 + 2] = this._tmpV.z;
      this._slPos[i6 + 3] = this._tmpV2.x; this._slPos[i6 + 4] = this._tmpV2.y; this._slPos[i6 + 5] = this._tmpV2.z;
    }
    this._speedLines.geometry.attributes.position.needsUpdate = true;
  }

  // ---------- speed / fov / shake (stub-compatible) ----------
  setSpeed01(v) {
    this._speedTarget = clamp01(Number.isFinite(v) ? v : 0);
    this._speedExplicit = true;
  }
  setWind(v) { this.setSpeed01(v); }   // alias so either wiring works

  dashKick() { this._fovKick = 8; }    // additive: design target +8deg FOV on dash

  kick(amount) {
    const a = Number.isFinite(amount) ? amount : 0;
    this.shakeAmt = Math.min(1, Math.max(0, this.shakeAmt + a));
  }

  // Stub returned 62 + s*16; kept, plus any decaying dash kick on top.
  speedFov(s) {
    const v = (s === undefined) ? this.speed01 : s;
    if (s !== undefined && Number.isFinite(s)) { this._speedTarget = clamp01(s); this._speedExplicit = true; }
    return 62 + clamp01(Number.isFinite(v) ? v : 0) * 16 + this._fovKick;
  }

  // One-call smash feel for SB-001: debris + sparks + ring + shake.
  smashFX(pos, colorHex = 0xffb020) {
    this.debrisBurst(pos, colorHex, 12, 8);
    this.burst(pos, colorHex, 36, 11);
    this.shockwave(pos, colorHex);
    this.kick(0.35);
  }

  update(dt) {
    dt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.05);
    this._t += dt;
    // speed: explicit setter wins; otherwise infer from camera motion (fallback)
    if (this.camera) {
      if (!this._camInit) {
        this._lastCamPos.copy(this.camera.position);
        this._camSmooth.copy(this.camera.position);
        this._camInit = true;
      }
      // smooth first so camera-shake jitter from main doesn't read as speed
      this._camSmooth.lerp(this.camera.position, 1 - Math.exp(-3 * dt));
      if (!this._speedExplicit && dt > 0) {
        const dx = this._camSmooth.x - this._lastCamPos.x;
        const dy = this._camSmooth.y - this._lastCamPos.y;
        const dz = this._camSmooth.z - this._lastCamPos.z;
        this._speedTarget = clamp01(Math.sqrt(dx * dx + dy * dy + dz * dz) / dt / 45);
      }
      this._lastCamPos.copy(this._camSmooth);
    }
    this.speed01 += (this._speedTarget - this.speed01) * Math.min(1, dt * 6);
    if (Math.abs(this._speedTarget - this.speed01) < 0.001) this.speed01 = this._speedTarget;

    this.shakeAmt *= Math.exp(-5 * dt);
    if (this.shakeAmt < 0.001) this.shakeAmt = 0;
    this._fovKick *= Math.exp(-7 * dt);
    if (this._fovKick < 0.01) this._fovKick = 0;

    this._updateParticles(dt);
    this._updateDebris(dt);
    this._updateShockwaves(dt);
    this._updateSpeedLines(dt);
  }
}

// ============================== Sound ==============================
// Full WebAudio synth, no assets. Lazy-init on first use (resume() or any SFX).
// Muted via master gain (0). Wind loop: looping noise -> bandpass -> gain.
const PENTA = [0, 2, 4, 7, 9];
const clampNum = (v, lo, hi, dflt) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);

export class Sound {
  constructor() {
    this.ctx = null; this.muted = false;
    this._wind01 = 0;
    this._lastPlay = Object.create(null);
  }

  _ensure() {
    if (this.ctx) return this.ctx;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    try {
      const ctx = new AC();
      this.ctx = ctx;
      this._master = ctx.createGain();
      this._master.gain.value = this.muted ? 0 : 0.9;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18; comp.knee.value = 18; comp.ratio.value = 6;
      comp.attack.value = 0.003; comp.release.value = 0.18;
      this._master.connect(comp); comp.connect(ctx.destination);
      // shared 2s white-noise buffer (dash/smash/wind/crackle)
      const len = Math.floor(ctx.sampleRate * 2);
      this._noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this._noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this._startWind();
      return ctx;
    } catch { this.ctx = null; return null; }
  }

  _startWind() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuf; src.loop = true;
    this._windFilter = ctx.createBiquadFilter();
    this._windFilter.type = "bandpass"; this._windFilter.frequency.value = 420; this._windFilter.Q.value = 0.55;
    this._windGain = ctx.createGain(); this._windGain.gain.value = 0;
    src.connect(this._windFilter); this._windFilter.connect(this._windGain); this._windGain.connect(this._master);
    src.start();
    this._windSrc = src;
    this._applyWind(true);
  }

  _applyWind(now = false) {
    if (!this.ctx || !this._windGain) return;
    const v = clamp01(this._wind01);
    // SB-009: main calls setWind every frame; scheduling 3 setTargetAtTime
    // automation events 60x/s is wasteful zipper-noise churn. Skip near-identical
    // values (audibly unchanged) — real speed changes still land next call.
    if (!now && this._windApplied !== undefined && Math.abs(v - this._windApplied) < 0.02) return;
    this._windApplied = v;
    const t = this.ctx.currentTime;
    const g = Math.pow(v, 1.5) * 0.32;
    const f = 300 + v * 800;
    if (now) { this._windGain.gain.value = g; this._windFilter.frequency.value = f; }
    else {
      this._windGain.gain.setTargetAtTime(g, t, 0.12);
      this._windFilter.frequency.setTargetAtTime(f, t, 0.15);
    }
    if (this._windSrc) this._windSrc.playbackRate.setTargetAtTime(0.85 + v * 0.45, t, 0.2);
  }

  resume() {
    const ctx = this._ensure();
    if (ctx && ctx.state === "suspended") {
      try { return ctx.resume(); } catch { /* ignore */ }
    }
    return undefined;
  }

  setMuted(b) {
    this.muted = !!b;
    if (this.ctx && this._master) {
      try { this._master.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.03); } catch { /* ignore */ }
    }
  }

  setWind(v) { this._wind01 = clamp01(Number.isFinite(v) ? v : 0); this._applyWind(); }
  setSpeed01(v) { this.setWind(v); }   // alias so either wiring works

  _throttle(key, ms) {
    const now = Date.now();
    if (now - (this._lastPlay[key] || 0) < ms) return true;
    this._lastPlay[key] = now; return false;
  }

  _tone({ type = "sine", freq, freqEnd, delay = 0, dur = 0.2, peak = 0.25, attack = 0.005 }) {
    const ctx = this.ctx; if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator(); osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this._master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  _noise({ delay = 0, dur = 0.3, peak = 0.4, type = "bandpass", freq = 800, freqEnd, q = 1, rate = 1 }) {
    const ctx = this.ctx; if (!ctx || !this._noiseBuf) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuf; src.loop = true; src.playbackRate.value = rate;
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.Q.value = q;
    flt.frequency.setValueAtTime(freq, t0);
    if (freqEnd) flt.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.03, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt); flt.connect(g); g.connect(this._master);
    src.start(t0, Math.random() * 1.2); src.stop(t0 + dur + 0.05);
  }

  // Pitch climbs a pentatonic ladder with combo step (1..~11+).
  pickup(step = 1) {
    if (!this._ensure()) return;
    const idx = Math.min(10, Math.max(0, Math.round(clampNum(step, 1, 99, 1)) - 1));
    const semi = PENTA[idx % 5] + 12 * Math.floor(idx / 5);
    const f = 523.25 * Math.pow(2, semi / 12);          // C5 + ladder
    this._tone({ type: "sine", freq: f * 0.97, freqEnd: f, dur: 0.22, peak: 0.30 });
    this._tone({ type: "triangle", freq: f * 2, delay: 0.015, dur: 0.14, peak: 0.10 });
    this._tone({ type: "sine", freq: f * 3.01, delay: 0.03, dur: 0.09, peak: 0.05 });
  }

  dash() {
    if (!this._ensure()) return;
    // rising-then-falling bandpass sweep = whoosh body
    const ctx = this.ctx, t0 = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this._noiseBuf; src.loop = true; src.playbackRate.value = 0.9;
    const flt = ctx.createBiquadFilter(); flt.type = "bandpass"; flt.Q.value = 1.4;
    flt.frequency.setValueAtTime(280, t0);
    flt.frequency.exponentialRampToValueAtTime(2400, t0 + 0.16);
    flt.frequency.exponentialRampToValueAtTime(420, t0 + 0.38);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.5, t0 + 0.07);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.4);
    src.connect(flt); flt.connect(g); g.connect(this._master);
    src.start(t0, Math.random()); src.stop(t0 + 0.45);
    this._tone({ type: "sine", freq: 260, freqEnd: 85, dur: 0.3, peak: 0.10 });
  }

  smash() {
    if (!this._ensure()) return;
    this._tone({ type: "sine", freq: 155, freqEnd: 42, dur: 0.28, peak: 0.85, attack: 0.003 });
    this._noise({ dur: 0.22, peak: 0.5, type: "lowpass", freq: 950, freqEnd: 220, rate: 0.8 });
    // crackle: a few short high ticks
    for (let i = 0; i < 3; i++)
      this._noise({ delay: i * 0.035 + Math.random() * 0.02, dur: 0.05, peak: 0.22 - i * 0.05, type: "highpass", freq: 1600, rate: 1.4 });
  }

  rescue() {
    if (!this._ensure()) return;
    const notes = [659.25, 783.99, 1046.5, 1318.51]; // E5 G5 C6 E6
    notes.forEach((f, i) => {
      this._tone({ type: "sine", freq: f, delay: i * 0.07, dur: 0.5, peak: 0.20 });
      this._tone({ type: "triangle", freq: f * 2, delay: i * 0.07, dur: 0.22, peak: 0.05 });
    });
  }

  nearMiss() {
    if (!this._ensure() || this._throttle("nearMiss", 120)) return;
    this._tone({ type: "square", freq: 1760, freqEnd: 1320, dur: 0.06, peak: 0.08, attack: 0.002 });
    this._noise({ dur: 0.07, peak: 0.12, type: "highpass", freq: 2400, rate: 1.6 });
  }

  ui() {
    if (!this._ensure()) return;
    this._tone({ type: "triangle", freq: 950, freqEnd: 680, dur: 0.08, peak: 0.16, attack: 0.003 });
    this._noise({ dur: 0.03, peak: 0.06, type: "highpass", freq: 3000, rate: 2 });
  }

  gameOver() {
    if (!this._ensure()) return;
    const notes = [523.25, 440, 349.23, 261.63]; // C5 A4 F4 C4
    notes.forEach((f, i) => {
      const last = i === notes.length - 1;
      this._tone({ type: "triangle", freq: f, delay: i * 0.16, dur: last ? 0.7 : 0.3, peak: 0.22 });
      this._tone({ type: "sine", freq: f / 2, delay: i * 0.16, dur: last ? 0.7 : 0.3, peak: 0.08 });
    });
  }
}
