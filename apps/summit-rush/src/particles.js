// Summit Rush VFX: speed streaks, wingtip trail ribbons, event bursts and
// ring shockwaves. Everything is pooled; update() allocates nothing.
import * as THREE from "../vendor/three.module.js";

const COUNT = 170;
const SPREAD = 26;
const AHEAD = 55;

const TRAIL_POINTS = 56;
const TRAIL_SPAN = 1.45;

const BURST_MAX = 320;
const SHOCK_MAX = 4;

// Round soft dot for the burst particles (canvas-painted, no asset files).
function dotTexture() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.4, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class SpeedLines {
  constructor(scene) {
    this.scene = scene;

    // ---------------------------------------------------- speed streaks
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
    this._v = new THREE.Vector3();
    this._tail = new THREE.Vector3();
    this._seg = new THREE.Vector3();
    this.#respawnAll();

    // -------------------------------------------------- wingtip ribbons
    this.trailEnabled = true;
    this.trails = [];
    for (const side of [-1, 1]) {
      const positions = new Float32Array(TRAIL_POINTS * 3);
      const colors = new Float32Array(TRAIL_POINTS * 3);
      for (let i = 0; i < TRAIL_POINTS; i++) {
        const t = i / (TRAIL_POINTS - 1);
        const a = t * t * t * 0.9; // tail fades out, head is bright
        colors[i * 3] = a;
        colors[i * 3 + 1] = a * 0.94;
        colors[i * 3 + 2] = a * 0.82;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      const m = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const line = new THREE.Line(g, m);
      line.frustumCulled = false;
      line.visible = false;
      scene.add(line);
      this.trails.push({
        side,
        line,
        geo: g,
        positions,
        mat: m,
        init: false,
        last: new THREE.Vector3(),
      });
    }

    this.#initBursts();
    this.#initShockwaves();
  }

  // ------------------------------------------------------- speed lines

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

  #updateSpeedLines(player, dt) {
    this.lines.visible = true;
    const T = player.quat;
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
      this._v.copy(s.local).applyQuaternion(T).add(player.pos);
      this._tail
        .copy(s.local)
        .add(this._seg.set(0, 0, -s.len * (0.5 + player.speed * 0.02)))
        .applyQuaternion(T)
        .add(player.pos);
      const o = i * 6;
      this.positions[o] = this._v.x;
      this.positions[o + 1] = this._v.y;
      this.positions[o + 2] = this._v.z;
      this.positions[o + 3] = this._tail.x;
      this.positions[o + 4] = this._tail.y;
      this.positions[o + 5] = this._tail.z;
    }
    this.geo.attributes.position.needsUpdate = true;
    const speedT = THREE.MathUtils.clamp((player.speed - 30) / 70, 0, 1);
    this.mat.opacity = speedT * (player.reduceMotion ? 0.25 : 0.5);
  }

  // ---------------------------------------------------- wingtip ribbons

  #updateTrails(player) {
    const on = this.trailEnabled && player.alive !== false;
    for (const trail of this.trails) {
      trail.line.visible = on;
      if (!on) {
        trail.init = false;
        continue;
      }
      this._v
        .set(trail.side * TRAIL_SPAN, -0.12, 0.55)
        .applyQuaternion(player.quat)
        .add(player.pos);

      const pos = trail.positions;
      // Teleport (run reset): snap the whole ribbon to the new spot.
      if (!trail.init || this._v.distanceToSquared(trail.last) > 45 * 45) {
        for (let i = 0; i < TRAIL_POINTS; i++) {
          pos[i * 3] = this._v.x;
          pos[i * 3 + 1] = this._v.y;
          pos[i * 3 + 2] = this._v.z;
        }
        trail.init = true;
      } else {
        // Ring buffer: drop the oldest point, append the new tip.
        pos.copyWithin(0, 3);
        const o = (TRAIL_POINTS - 1) * 3;
        pos[o] = this._v.x;
        pos[o + 1] = this._v.y;
        pos[o + 2] = this._v.z;
      }
      trail.last.copy(this._v);
      trail.geo.attributes.position.needsUpdate = true;
      const speedT = THREE.MathUtils.clamp((player.speed - 18) / 70, 0, 1);
      trail.mat.opacity = 0.2 + speedT * 0.7;
    }
  }

  // ---------------------------------------------------- burst particles

  #initBursts() {
    this.burstPositions = new Float32Array(BURST_MAX * 3);
    this.burstColors = new Float32Array(BURST_MAX * 3);
    this.burstBase = new Float32Array(BURST_MAX * 3);
    this.burstVel = new Float32Array(BURST_MAX * 3);
    this.burstLife = new Float32Array(BURST_MAX);
    this.burstMax = new Float32Array(BURST_MAX);
    this.burstGravity = new Float32Array(BURST_MAX);
    this.burstDrag = new Float32Array(BURST_MAX);
    this.burstCursor = 0;

    const g = new THREE.BufferGeometry();
    this.burstPosAttr = new THREE.BufferAttribute(this.burstPositions, 3).setUsage(THREE.DynamicDrawUsage);
    this.burstColAttr = new THREE.BufferAttribute(this.burstColors, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", this.burstPosAttr);
    g.setAttribute("color", this.burstColAttr);
    const m = new THREE.PointsMaterial({
      size: 2.2,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      map: dotTexture(),
      fog: false,
    });
    this.burstPoints = new THREE.Points(g, m);
    this.burstPoints.frustumCulled = false;
    this.scene.add(this.burstPoints);

    this._right = new THREE.Vector3();
  }

  #spawn(x, y, z, vx, vy, vz, r, g, b, life, gravity, drag) {
    const i = this.burstCursor;
    this.burstCursor = (this.burstCursor + 1) % BURST_MAX;
    const o = i * 3;
    this.burstPositions[o] = x;
    this.burstPositions[o + 1] = y;
    this.burstPositions[o + 2] = z;
    this.burstVel[o] = vx;
    this.burstVel[o + 1] = vy;
    this.burstVel[o + 2] = vz;
    this.burstBase[o] = r;
    this.burstBase[o + 1] = g;
    this.burstBase[o + 2] = b;
    this.burstColors[o] = r;
    this.burstColors[o + 1] = g;
    this.burstColors[o + 2] = b;
    this.burstLife[i] = life;
    this.burstMax[i] = life;
    this.burstGravity[i] = gravity;
    this.burstDrag[i] = drag;
  }

  #crashBurst(origin) {
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = 0.2 + Math.random() * 0.9;
      const speed = 3 + Math.random() * 18;
      const snow = Math.random() < 0.65;
      const r = snow ? 0.78 : 1.0;
      const g = snow ? 0.9 : 0.55;
      const b = snow ? 1.0 : 0.18;
      this.#spawn(
        origin.x + (Math.random() - 0.5) * 2,
        origin.y + (Math.random() - 0.5) * 2,
        origin.z + (Math.random() - 0.5) * 2,
        Math.cos(a) * speed,
        up * speed * 0.7,
        Math.sin(a) * speed,
        r, g, b,
        0.5 + Math.random() * 1.1,
        snow ? 3.5 : 12,
        snow ? 1.1 : 0.6,
      );
    }
  }

  #nearMissBurst(player) {
    const origin = player.pos;
    this._right.set(1, 0, 0);
    if (player.quat) this._right.applyQuaternion(player.quat);
    for (let i = 0; i < 34; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const speed = 10 + Math.random() * 26;
      this.#spawn(
        origin.x, origin.y, origin.z,
        this._right.x * side * speed + (Math.random() - 0.5) * 4,
        (Math.random() - 0.35) * 6,
        this._right.z * side * speed + (Math.random() - 0.5) * 4,
        0.7, 0.92, 1.0,
        0.18 + Math.random() * 0.3,
        2,
        2.4,
      );
    }
  }

  #ringBurst(origin) {
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 6 + Math.random() * 16;
      const gold = Math.random() < 0.7;
      this.#spawn(
        origin.x, origin.y, origin.z,
        Math.cos(a) * speed,
        (Math.random() - 0.3) * 8,
        Math.sin(a) * speed,
        gold ? 1.0 : 0.9,
        gold ? 0.78 : 0.95,
        gold ? 0.3 : 0.85,
        0.35 + Math.random() * 0.5,
        2,
        1.6,
      );
    }
  }

  #updateBursts(dt) {
    let any = false;
    for (let i = 0; i < BURST_MAX; i++) {
      if (this.burstLife[i] <= 0) continue;
      any = true;
      this.burstLife[i] -= dt;
      const o = i * 3;
      if (this.burstLife[i] <= 0) {
        this.burstColors[o] = this.burstColors[o + 1] = this.burstColors[o + 2] = 0;
        continue;
      }
      const drag = Math.exp(-this.burstDrag[i] * dt);
      this.burstVel[o] *= drag;
      this.burstVel[o + 1] = this.burstVel[o + 1] * drag - this.burstGravity[i] * dt;
      this.burstVel[o + 2] *= drag;
      this.burstPositions[o] += this.burstVel[o] * dt;
      this.burstPositions[o + 1] += this.burstVel[o + 1] * dt;
      this.burstPositions[o + 2] += this.burstVel[o + 2] * dt;
      const fade = this.burstLife[i] / this.burstMax[i];
      this.burstColors[o] = this.burstBase[o] * fade;
      this.burstColors[o + 1] = this.burstBase[o + 1] * fade;
      this.burstColors[o + 2] = this.burstBase[o + 2] * fade;
    }
    if (any) {
      this.burstPosAttr.needsUpdate = true;
      this.burstColAttr.needsUpdate = true;
    }
  }

  // -------------------------------------------------------- shockwaves

  #initShockwaves() {
    const geo = new THREE.TorusGeometry(1, 0.05, 8, 64);
    this.shocks = [];
    for (let i = 0; i < SHOCK_MAX; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd27a,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.shocks.push({ mesh, mat, life: 0, max: 1, from: 8, to: 46 });
    }
    this.shockCursor = 0;
    this._zAxis = new THREE.Vector3(0, 0, 1);
  }

  #spawnShockwave(pos, normal, color) {
    const s = this.shocks[this.shockCursor];
    this.shockCursor = (this.shockCursor + 1) % SHOCK_MAX;
    s.mesh.position.copy(pos);
    if (normal) s.mesh.quaternion.setFromUnitVectors(this._zAxis, normal);
    else s.mesh.quaternion.identity();
    s.mesh.visible = true;
    s.mat.color.setHex(color);
    s.life = s.max = 0.75;
    s.from = 8;
    s.to = 46;
  }

  #updateShockwaves(dt) {
    for (const s of this.shocks) {
      if (!s.mesh.visible) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.mesh.visible = false;
        s.mat.opacity = 0;
        continue;
      }
      const t = 1 - s.life / s.max;
      const radius = s.from + (s.to - s.from) * (1 - Math.pow(1 - t, 2));
      s.mesh.scale.setScalar(radius);
      s.mat.opacity = (1 - t) * (1 - t) * 0.9;
    }
  }

  // ------------------------------------------------------------- public

  /**
   * Event-driven VFX hook for main.js.
   *
   * @param {object} player - the player (uses pos / quat / forward / speed).
   * @param {"crash"|"ring"|"nearMiss"} [kind]
   * @param {THREE.Vector3|{center: THREE.Vector3, normal: THREE.Vector3}} [at]
   *   optional impact point for "ring": pass the ring returned by
   *   world.checkRing() (has center + normal) or a plain Vector3.
   */
  burst(player, kind = "crash", at = null) {
    const playerPos = player && player.pos ? player.pos : null;
    const atPos = at ? (at.center ? at.center : (typeof at.x === "number" ? at : null)) : null;
    const origin = atPos || playerPos;
    if (!origin) return;

    if (kind === "ring") {
      const normal = at && at.normal
        ? at.normal
        : (player && player.forward ? player.forward : null);
      this.#spawnShockwave(origin, normal, 0xffd27a);
      this.#ringBurst(origin);
    } else if (kind === "nearMiss") {
      this.#nearMissBurst(player || { pos: origin });
    } else {
      this.#crashBurst(origin);
    }
  }

  /**
   * Per-frame driver. Keep calling this during the "over" state (player may
   * be null) so event bursts finish animating after a crash.
   */
  update(player, dt) {
    if (player) {
      this.#updateSpeedLines(player, dt);
      this.#updateTrails(player);
    } else {
      this.lines.visible = false;
      for (const trail of this.trails) trail.line.visible = false;
    }
    this.#updateBursts(dt);
    this.#updateShockwaves(dt);
  }

  /** Turn the wingtip ribbons on/off (e.g. hide them in the menu). */
  setTrailEnabled(on) {
    this.trailEnabled = !!on;
    if (!on) for (const trail of this.trails) trail.line.visible = false;
  }
}

// Soft round flake sprite, drawn once on a canvas.
function flakeTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.5, "rgba(255,255,255,0.5)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------- snowfall
// Drifting flakes in a box around the camera. Density comes from the map's
// climate, wind from the map, so Gale Pass blizzards and Redhorn has none.
export class Snowfall {
  constructor(scene, count = 650) {
    this.count = count;
    this.box = { x: 130, y: 90, z: 130 };
    this.positions = new Float32Array(count * 3);
    this.vel = [];
    for (let i = 0; i < count; i++) {
      const o = i * 3;
      this.positions[o] = (Math.random() - 0.5) * this.box.x;
      this.positions[o + 1] = (Math.random() - 0.5) * this.box.y;
      this.positions[o + 2] = (Math.random() - 0.5) * this.box.z;
      this.vel.push({ fall: 1.2 + Math.random() * 2.2, drift: Math.random() * Math.PI * 2, spin: 0.5 + Math.random() });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    const mat = new THREE.PointsMaterial({
      map: flakeTexture(),
      color: 0xffffff,
      size: 0.5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      sizeAttenuation: true,
      fog: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.geo = geo;
    this.mat = mat;
    this.time = 0;
  }

  update(camera, dt, intensity = 0.4, wind = 1) {
    this.time += dt;
    const target = Math.min(0.85, Math.max(0, intensity) * 0.85);
    this.mat.opacity += (target - this.mat.opacity) * Math.min(1, dt * 2);
    if (target <= 0.01) return;
    const p = this.positions;
    const { x: bx, y: by, z: bz } = this.box;
    for (let i = 0; i < this.count; i++) {
      const o = i * 3;
      const v = this.vel[i];
      p[o + 1] -= v.fall * dt;
      p[o] += (Math.sin(this.time * v.spin + v.drift) * 0.6 + wind * 1.4) * dt;
      p[o + 2] += Math.cos(this.time * v.spin * 0.7 + v.drift) * 0.5 * dt;
      if (p[o + 1] < -by / 2) p[o + 1] += by;
      if (p[o] > bx / 2) p[o] -= bx; else if (p[o] < -bx / 2) p[o] += bx;
      if (p[o + 2] > bz / 2) p[o + 2] -= bz; else if (p[o + 2] < -bz / 2) p[o + 2] += bz;
    }
    this.points.position.copy(camera.position);
    this.geo.attributes.position.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- powder
// Snow kicked up behind the suit when skimming the slope at speed.
export class PowderSpray {
  constructor(scene, count = 240) {
    this.count = count;
    this.positions = new Float32Array(count * 3);
    this.colors = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.vel = Array.from({ length: count }, () => new THREE.Vector3());
    this.cursor = 0;
    this.acc = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 1.5,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.geo = geo;
  }

  #spawn(player) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    const o = i * 3;
    this.positions[o] = player.pos.x + (Math.random() - 0.5) * 6;
    this.positions[o + 1] = player.pos.y - 2 - Math.random() * 3;
    this.positions[o + 2] = player.pos.z + 4 + Math.random() * 5;
    this.vel[i].set(
      (Math.random() - 0.5) * 6 + player.forward.x * 6,
      2.5 + Math.random() * 4,
      (Math.random() - 0.5) * 6 + player.forward.z * 6,
    );
    this.maxLife[i] = 0.5 + Math.random() * 0.6;
    this.life[i] = this.maxLife[i];
  }

  update(player, dt) {
    const alt = player.altitude;
    const fast = player.speed > 32;
    if (player.alive && alt < 26 && fast) {
      this.acc += dt * (40 + player.speed * 1.5) * (1 - alt / 26);
      while (this.acc >= 1) {
        this.acc -= 1;
        this.#spawn(player);
      }
    }
    for (let i = 0; i < this.count; i++) {
      const o = i * 3;
      if (this.life[i] <= 0) {
        this.colors[o] = this.colors[o + 1] = this.colors[o + 2] = 0;
        continue;
      }
      this.life[i] -= dt;
      const v = this.vel[i];
      v.multiplyScalar(1 - 1.6 * dt);
      v.y -= 5 * dt;
      this.positions[o] += v.x * dt;
      this.positions[o + 1] += v.y * dt;
      this.positions[o + 2] += v.z * dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]);
      this.colors[o] = 0.95 * k;
      this.colors[o + 1] = 0.97 * k;
      this.colors[o + 2] = k;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}
