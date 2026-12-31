// Lightweight GPU particle pools, ambient embers and expanding ring/arc FX.
// No textures are loaded: the point sprites are shaded soft discs in GLSL.
import * as THREE from "three";

const VERT = `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uScale / max(0.5, -mv.z);
  }
`;

const FRAG = `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c) * 2.0;
    float a = smoothstep(1.0, 0.0, d);
    a *= a;
    if (a * vAlpha < 0.004) discard;
    gl_FragColor = vec4(vColor, a * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function makeMaterial(blending) {
  return new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 900 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending,
  });
}

const COLOR_CACHE = new Map();
function col(hex) {
  let c = COLOR_CACHE.get(hex);
  if (!c) {
    c = new THREE.Color(hex);
    COLOR_CACHE.set(hex, c);
  }
  return c;
}

function rand(a, b) { return a + Math.random() * (b - a); }

class PointPool {
  constructor(scene, max, blending) {
    this.max = max;
    this.cursor = 0;
    this.activeCount = 0;
    this.wasActive = false;
    this.parts = [];
    for (let i = 0; i < max; i++) {
      this.parts.push({
        active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        life: 0, maxLife: 1, s0: 0.1, s1: 0, a0: 1, g: 0, drag: 0, c0: new THREE.Color(), c1: new THREE.Color(), wob: 0, ph: 0,
      });
    }
    this.pos = new Float32Array(max * 3);
    this.colr = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(this.colr, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1000);
    this.material = makeMaterial(blending);
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    this.geo = g;
  }

  setScale(s) { this.material.uniforms.uScale.value = s; }

  spawn(x, y, z, vx, vy, vz, opts) {
    let p = null;
    for (let k = 0; k < this.max; k++) {
      const idx = (this.cursor + k) % this.max;
      if (!this.parts[idx].active) {
        p = this.parts[idx];
        this.cursor = (idx + 1) % this.max;
        break;
      }
    }
    if (!p) {
      p = this.parts[this.cursor];
      this.cursor = (this.cursor + 1) % this.max;
    }
    p.active = true;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = 0;
    p.maxLife = opts.life ?? 0.6;
    p.s0 = opts.size ?? 0.25;
    p.s1 = opts.sizeEnd ?? 0;
    p.a0 = opts.alpha ?? 1;
    p.g = opts.gravity ?? 0;
    p.drag = opts.drag ?? 0;
    p.c0.copy(col(opts.color ?? 0xffffff));
    p.c1.copy(col(opts.color2 ?? opts.color ?? 0xffffff));
    p.wob = opts.wobble ?? 0;
    p.ph = Math.random() * 6.283;
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      const p = this.parts[i];
      if (!p.active) {
        if (this.alpha[i] !== 0) { this.alpha[i] = 0; this.size[i] = 0; }
        continue;
      }
      any = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.alpha[i] = 0;
        this.size[i] = 0;
        continue;
      }
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp; p.vz *= damp;
      p.vy = p.vy * damp + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.wob) {
        p.ph += dt * 5.0;
        p.x += Math.sin(p.ph) * p.wob * dt;
      }
      const u = p.life / p.maxLife;
      const fade = Math.min(1, u / 0.12) * Math.min(1, (1 - u) / 0.55);
      const sz = p.s0 + (p.s1 - p.s0) * u;
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      this.colr[i * 3] = p.c0.r + (p.c1.r - p.c0.r) * u;
      this.colr[i * 3 + 1] = p.c0.g + (p.c1.g - p.c0.g) * u;
      this.colr[i * 3 + 2] = p.c0.b + (p.c1.b - p.c0.b) * u;
      this.size[i] = sz;
      this.alpha[i] = p.a0 * Math.max(0, fade);
    }
    if (any || this.wasActive) {
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.aColor.needsUpdate = true;
      this.geo.attributes.aSize.needsUpdate = true;
      this.geo.attributes.aAlpha.needsUpdate = true;
    }
    this.wasActive = any;
  }
}

class RingFx {
  constructor(scene) {
    this.items = [];
    const geo = new THREE.RingGeometry(0.86, 1.0, 56);
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffe08a, transparent: true, opacity: 0, side: THREE.DoubleSide,
        depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 6;
      scene.add(mesh);
      this.items.push({ mesh, mat, life: 0, dur: 0.3, radius: 1, alpha: 0.8, active: false, delay: 0 });
    }
    this.cursor = 0;
  }

  spawn(x, y, z, radius, dur, color, alpha = 0.85, startScale = 0.25, delay = 0) {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    it.active = true; it.life = 0; it.dur = Math.max(0.05, dur); it.radius = radius; it.alpha = alpha; it.delay = delay;
    it.mesh.position.set(x, y, z);
    it.mesh.scale.setScalar(radius * startScale);
    it.mat.color.set(color);
    it.mat.opacity = 0;
    it.mesh.visible = false;
  }

  update(dt) {
    for (const it of this.items) {
      if (!it.active) continue;
      if (it.delay > 0) { it.delay -= dt; continue; }
      it.life += dt;
      const u = Math.min(1, it.life / it.dur);
      it.mesh.visible = true;
      const ease = 1 - Math.pow(1 - u, 2.4);
      it.mesh.scale.setScalar(it.radius * (0.25 + 0.75 * ease));
      it.mat.opacity = it.alpha * (1 - u) * (0.35 + 0.65 * Math.min(1, u / 0.12));
      if (u >= 1) { it.active = false; it.mesh.visible = false; }
    }
  }
}

class ArcFx {
  constructor(scene) {
    this.items = [];
    // Crescent wedge spanning about 97 degrees, pointing along +X.
    const geo = new THREE.RingGeometry(0.68, 1.0, 30, 1, -0.85, 1.7);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xd9c4ff, transparent: true, opacity: 0, side: THREE.DoubleSide,
        depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 7;
      scene.add(mesh);
      this.items.push({ mesh, mat, life: 0, dur: 0.24, radius: 1, alpha: 0.9, active: false });
    }
    this.cursor = 0;
  }

  spawn(x, y, z, radius, dir, color, alpha = 0.9, dur = 0.24) {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    it.active = true; it.life = 0; it.dur = Math.max(0.05, dur); it.radius = radius; it.alpha = alpha;
    it.mesh.position.set(x, y, z);
    it.mesh.rotation.set(0, 0, dir < 0 ? Math.PI : 0);
    it.mesh.scale.setScalar(radius * 0.72);
    it.mat.color.set(color);
    it.mat.opacity = 0;
    it.mesh.visible = false;
  }

  update(dt) {
    for (const it of this.items) {
      if (!it.active) continue;
      it.life += dt;
      const u = Math.min(1, it.life / it.dur);
      it.mesh.visible = true;
      const ease = 1 - Math.pow(1 - u, 2.6);
      it.mesh.scale.setScalar(it.radius * (0.72 + 0.34 * ease));
      it.mat.opacity = it.alpha * (1 - u) * (0.4 + 0.6 * Math.min(1, u / 0.1));
      if (u >= 1) { it.active = false; it.mesh.visible = false; }
    }
  }
}

export class GloomFx {
  constructor(scene) {
    this.glow = new PointPool(scene, 1000, THREE.AdditiveBlending);
    this.soft = new PointPool(scene, 460, THREE.NormalBlending);
    this.rings = new RingFx(scene);
    this.arcs = new ArcFx(scene);
    this.motes = this.makeMotes(scene);
    this.time = 0;
  }

  makeMotes(scene) {
    const N = 64;
    const pos = new Float32Array(N * 3);
    const color = new Float32Array(N * 3);
    const size = new Float32Array(N);
    const alpha = new Float32Array(N);
    const data = [];
    // Drifting embers, pale wisps and violet dust.
    const palette = [col(0xff8a5c), col(0xffb06a), col(0xc6a8ff), col(0x9fe8ff), col(0xff6f8f)];
    for (let i = 0; i < N; i++) {
      const c = palette[i % palette.length];
      data.push({
        x: rand(-9, 9), y: rand(-1, 7.5), z: rand(-2.5, 2.8),
        vx: rand(-0.4, -0.14), vy: rand(0.02, 0.16), ph: rand(0, 6.28), amp: rand(0.15, 0.55), sp: rand(0.4, 1.0),
        sz: rand(0.05, 0.14), a: rand(0.22, 0.55), c,
      });
      pos[i * 3] = data[i].x; pos[i * 3 + 1] = data[i].y; pos[i * 3 + 2] = data[i].z;
      color[i * 3] = c.r; color[i * 3 + 1] = c.g; color[i * 3 + 2] = c.b;
      size[i] = data[i].sz; alpha[i] = data[i].a;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(color, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1000);
    const mat = makeMaterial(THREE.AdditiveBlending);
    mat.uniforms.uScale.value = 900;
    const points = new THREE.Points(g, mat);
    points.frustumCulled = false;
    points.renderOrder = 3;
    scene.add(points);
    return { data, pos, size, alpha, geo: g, mat, points };
  }

  setScale(s) {
    this.glow.setScale(s);
    this.soft.setScale(s);
    this.motes.mat.uniforms.uScale.value = s;
  }

  burst(pool, x, y, z, count, opts) {
    for (let i = 0; i < count; i++) {
      const ang = rand(0, Math.PI * 2);
      const sp = rand(opts.speedMin, opts.speedMax);
      const up = opts.up ?? 0;
      const vz = rand(-1, 1) * (opts.spreadZ ?? 2);
      pool.spawn(
        x + rand(-opts.spread, opts.spread), y + rand(-opts.spreadY, opts.spreadY), z + rand(-opts.spread, opts.spread),
        Math.cos(ang) * sp, Math.sin(ang) * sp + up, vz,
        {
          life: rand(opts.lifeMin, opts.lifeMax), size: rand(opts.sizeMin, opts.sizeMax), sizeEnd: opts.sizeEnd ?? 0.02,
          alpha: opts.alpha ?? 1, gravity: opts.gravity ?? 0, drag: opts.drag ?? 0,
          color: opts.colors[i % opts.colors.length], color2: opts.colors2 ? opts.colors2[i % opts.colors2.length] : opts.colors[i % opts.colors.length],
          wobble: opts.wobble ?? 0,
        }
      );
    }
  }

  jumpDust(x, y) {
    this.burst(this.soft, x, y + 0.06, 0.1, 6, {
      speedMin: 0.5, speedMax: 1.5, up: 0.3, gravity: 0.5, drag: 2.2, lifeMin: 0.25, lifeMax: 0.45,
      sizeMin: 0.26, sizeMax: 0.46, colors: [0x6b6488, 0x8a7fb5, 0x4a4568], spread: 0.25, spreadY: 0.05, spreadZ: 1, alpha: 0.55,
    });
  }

  landDust(x, y, impact) {
    const n = Math.min(12, 5 + Math.floor(Math.max(0, impact) * 0.35));
    this.burst(this.soft, x, y + 0.06, 0.1, n, {
      speedMin: 0.6, speedMax: 1.9 + Math.min(2, impact * 0.08), up: 0.35, gravity: 0.6, drag: 2.4,
      lifeMin: 0.28, lifeMax: 0.5, sizeMin: 0.28, sizeMax: 0.5, colors: [0x6b6488, 0x8a7fb5, 0x5a3a60], spread: 0.3, spreadY: 0.04, spreadZ: 1, alpha: 0.6,
    });
  }

  doubleJump(x, y) {
    this.burst(this.glow, x, y + 0.4, 0.2, 14, {
      speedMin: 1.6, speedMax: 4.4, up: 0.4, gravity: -2.2, drag: 1.8, lifeMin: 0.32, lifeMax: 0.6,
      sizeMin: 0.2, sizeMax: 0.38, colors: [0xffd98a, 0xfff0c8, 0xb79bff], spread: 0.15, spreadY: 0.12, spreadZ: 1.5,
    });
    this.rings.spawn(x, y + 0.45, 0.5, 1.1, 0.32, 0xffd98a, 0.5, 0.3);
  }

  springBurst(x, y) {
    this.burst(this.glow, x, y + 0.5, 0.2, 18, {
      speedMin: 1.6, speedMax: 5.2, up: 2.0, gravity: -3.0, drag: 1.6, lifeMin: 0.42, lifeMax: 0.85,
      sizeMin: 0.22, sizeMax: 0.42, colors: [0x8ef0ff, 0xffd98a, 0xff8fa8, 0xc6a8ff], spread: 0.25, spreadY: 0.15, spreadZ: 1.5,
    });
    this.rings.spawn(x, y + 0.45, 0.5, 1.5, 0.36, 0x8ef0ff, 0.65, 0.3);
  }

  stompHit(x, y, radius, kills) {
    const embers = [0xffc46a, 0xff8a5c, 0xff5f7a, 0xc6a8ff, 0xfff0d8];
    this.burst(this.glow, x, y + 0.25, 0.2, Math.min(28, 9 + Math.round(kills * 1.4)), {
      speedMin: 2.2, speedMax: 5.8, up: 1.2, gravity: -3.4, drag: 1.9, lifeMin: 0.32, lifeMax: 0.62,
      sizeMin: 0.18, sizeMax: 0.36, colors: embers, spread: 0.2, spreadY: 0.12, spreadZ: 1.8,
    });
    this.burst(this.soft, x, y + 0.1, 0.1, 6, {
      speedMin: 0.7, speedMax: 2.0, up: 0.5, gravity: 0.7, drag: 2.3, lifeMin: 0.28, lifeMax: 0.48,
      sizeMin: 0.3, sizeMax: 0.52, colors: [0x5c5478, 0x7a5f8f, 0x3c3152], spread: 0.35, spreadY: 0.05, spreadZ: 1.4, alpha: 0.6,
    });
    const r = radius > 0.1 ? radius : 1.25;
    this.rings.spawn(x, y + 0.15, 0.55, r, 0.3, 0xff7a8f, 0.75, 0.3);
    this.rings.spawn(x, y + 0.15, 0.56, r * 0.72, 0.24, 0xffc46a, 0.5, 0.35, 0.03);
  }

  crescent(ox, cy, dir, range, kills) {
    const reach = Math.max(1.4, range);
    this.arcs.spawn(ox, cy, 0.55, reach * 0.98, dir, 0xd9c4ff, 0.92, 0.24);
    this.arcs.spawn(ox, cy, 0.57, reach * 0.78, dir, 0x9fe8ff, 0.6, 0.18);
    const n = 18;
    for (let i = 0; i < n; i++) {
      const a = -0.8 + (1.6 * (i + 0.5)) / n;
      const r = reach * rand(0.62, 0.94);
      const px = ox + dir * Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      const sp = rand(1.2, 2.8);
      this.glow.spawn(px, py, rand(0.35, 0.7), dir * Math.cos(a) * sp, Math.sin(a) * sp + 0.35, rand(-0.4, 0.4), {
        life: rand(0.18, 0.36), size: rand(0.16, 0.3), sizeEnd: 0.02, alpha: 0.95,
        color: i % 3 === 0 ? 0x9fe8ff : i % 3 === 1 ? 0xe9dcff : 0xffffff,
        color2: 0x8f6cff, drag: 2.4,
      });
    }
    if (kills > 0) this.rings.spawn(ox + dir * reach * 0.45, cy, 0.5, Math.min(1.8, 0.7 + kills * 0.16), 0.24, 0xc6a8ff, 0.45, 0.45);
  }

  foxfire(tx, ty, killed, sx, sy) {
    const startY = sy + 0.72;
    const targetY = ty + 0.32;
    const dx = tx - sx, dy = targetY - startY;
    const dist = Math.max(0.4, Math.hypot(dx, dy));
    const trail = 9;
    for (let i = 0; i < trail; i++) {
      const u = i / trail;
      const px = sx + dx * u + rand(-0.08, 0.08);
      const py = startY + dy * u + rand(-0.08, 0.08);
      const sp = rand(0.4, 1.0) * (2.0 + dist * 0.4);
      this.glow.spawn(px, py, rand(0.3, 0.6), (dx / dist) * sp, (dy / dist) * sp, rand(-0.2, 0.2), {
        life: rand(0.16, 0.3), size: rand(0.16, 0.3), sizeEnd: 0.02, alpha: 0.9,
        color: i % 2 === 0 ? 0x9fe8ff : 0x8f9bff, color2: 0x4f5bd8, drag: 2.0,
      });
    }
    // Bright little pop where the wisp lands.
    this.burst(this.glow, tx, targetY, 0.5, killed > 0.5 ? 12 : 6, {
      speedMin: 1.0, speedMax: 3.4, up: 0.5, gravity: -1.6, drag: 2.2, lifeMin: 0.24, lifeMax: 0.5,
      sizeMin: 0.16, sizeMax: 0.32, colors: [0x9fe8ff, 0xd8f6ff, 0x8f9bff, 0xffffff], spread: 0.1, spreadY: 0.1, spreadZ: 1.0,
    });
    this.rings.spawn(tx, targetY, 0.52, killed > 0.5 ? 0.95 : 0.55, 0.26, 0x9fe8ff, killed > 0.5 ? 0.65 : 0.35, 0.3);
  }

  bell(x, cy, radius, stunned) {
    const r = Math.max(1.2, radius);
    this.rings.spawn(x, cy, 0.5, r, 0.48, 0xbfe9ff, 0.85, 0.16);
    this.rings.spawn(x, cy, 0.52, r * 0.82, 0.44, 0xffe3a1, 0.55, 0.18, 0.06);
    this.rings.spawn(x, cy, 0.54, r * 0.6, 0.38, 0x9b8cff, 0.45, 0.22, 0.12);
    const n = Math.min(26, 12 + stunned * 2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.1, 0.1);
      const sp = rand(1.2, 3.0);
      this.glow.spawn(x + Math.cos(a) * 0.25, cy + Math.sin(a) * 0.25, rand(0.35, 0.65), Math.cos(a) * sp, Math.sin(a) * sp, rand(-0.3, 0.3), {
        life: rand(0.32, 0.55), size: rand(0.14, 0.26), sizeEnd: 0.02, alpha: 0.85,
        color: i % 3 === 0 ? 0xffe3a1 : i % 3 === 1 ? 0xbfe9ff : 0xd9d0ff,
        color2: 0x7a6cff, drag: 2.2,
      });
    }
  }

  mote(x, y, value) {
    const n = value > 1 ? 10 : 5;
    this.burst(this.glow, x, y + 0.32, 0.3, n, {
      speedMin: 0.6, speedMax: 2.0, up: 1.2, gravity: -1.4, drag: 2.0, lifeMin: 0.28, lifeMax: 0.55,
      sizeMin: 0.12, sizeMax: 0.24, colors: [0xe9dcff, 0x9fe8ff, 0xffffff, 0xb79bff], spread: 0.1, spreadY: 0.1, spreadZ: 0.8, alpha: 0.95,
    });
    if (value > 1) this.rings.spawn(x, y + 0.32, 0.4, 0.7, 0.26, 0xe9dcff, 0.5, 0.3);
  }

  levelUp(x, y) {
    this.rings.spawn(x, y + 0.5, 0.55, 2.0, 0.55, 0xffe3a1, 0.85, 0.2);
    this.rings.spawn(x, y + 0.5, 0.57, 1.5, 0.5, 0xc6a8ff, 0.65, 0.25, 0.05);
    for (let i = 0; i < 22; i++) {
      this.glow.spawn(x + rand(-0.45, 0.45), y + rand(0.1, 0.6), rand(0.3, 0.8), rand(-0.5, 0.5), rand(1.6, 3.6), rand(-0.3, 0.3), {
        life: rand(0.55, 1.0), size: rand(0.16, 0.3), sizeEnd: 0.02, alpha: 0.9,
        color: i % 3 === 0 ? 0xffe3a1 : i % 3 === 1 ? 0xc6a8ff : 0x9fe8ff, color2: 0xff8a5c, drag: 1.2, gravity: -0.8, wobble: 0.4,
      });
    }
  }

  lanternHit(x, y) {
    this.burst(this.glow, x, y + 1.1, 0.3, 22, {
      speedMin: 1.8, speedMax: 5.6, up: 1.0, gravity: -4.5, drag: 1.4, lifeMin: 0.45, lifeMax: 0.9,
      sizeMin: 0.2, sizeMax: 0.42, colors: [0xff4d6d, 0xff8a5c, 0xffe3a1], spread: 0.25, spreadY: 0.25, spreadZ: 1.6,
    });
    this.rings.spawn(x, y + 1.1, 0.65, 2.2, 0.4, 0xff4d6d, 0.7, 0.2);
  }

  banishPuff(x, y) {
    this.burst(this.glow, x, y + 0.3, 0.1, 6, {
      speedMin: 1.0, speedMax: 3.0, up: 1.0, gravity: -1.0, drag: 1.6, lifeMin: 0.35, lifeMax: 0.65,
      sizeMin: 0.18, sizeMax: 0.32, colors: [0xffc46a, 0xff6f8f, 0xc6a8ff], spread: 0.15, spreadY: 0.15, spreadZ: 1.2, alpha: 0.85,
    });
  }

  splitPuff(x, y, z) {
    this.burst(this.glow, x, y + 0.3, z, 5, {
      speedMin: 0.8, speedMax: 2.4, up: 0.6, gravity: -1.5, drag: 1.8, lifeMin: 0.25, lifeMax: 0.45,
      sizeMin: 0.16, sizeMax: 0.3, colors: [0xff6f8f, 0x8f6cff, 0xffc46a], spread: 0.12, spreadY: 0.1, spreadZ: 0.8, alpha: 0.85,
    });
  }

  respawnPuff(x, y) {
    this.burst(this.soft, x, y + 0.3, 0.1, 16, {
      speedMin: 0.8, speedMax: 3.0, up: 0.6, gravity: 0.4, drag: 2.0, lifeMin: 0.4, lifeMax: 0.75,
      sizeMin: 0.32, sizeMax: 0.6, colors: [0x6b6488, 0x8a7fb5, 0x4a4568], spread: 0.35, spreadY: 0.3, spreadZ: 1.6, alpha: 0.7,
    });
  }

  winBurst(x, y) {
    // Staggered ember/petal fountains looping out from the eclipse lantern.
    for (let k = 0; k < 3; k++) {
      this.burst(this.glow, x, y + 5.2, 0.4, 46, {
        speedMin: 4.0, speedMax: 9.5, up: 5.5, gravity: -5.2, drag: 0.9, lifeMin: 1.8, lifeMax: 3.1,
        sizeMin: 0.22, sizeMax: 0.4, colors: [0xffc46a, 0xffe3a1, 0xff6f8f, 0x9fe8ff, 0xc6a8ff], spread: 2.8, spreadY: 0.2, spreadZ: 1.5, alpha: 0.95,
        wobble: 0.5,
      });
    }
    this.rings.spawn(x, y + 1.2, 0.8, 7.5, 0.8, 0xffe3a1, 0.75, 0.1);
  }

  loseBurst(x, y) {
    this.burst(this.glow, x, y + 1.0, 0.3, 34, {
      speedMin: 1.2, speedMax: 5.0, up: 2.2, gravity: -2.4, drag: 1.5, lifeMin: 0.7, lifeMax: 1.4,
      sizeMin: 0.22, sizeMax: 0.42, colors: [0x2c2448, 0x4c2f6e, 0x161228, 0x6d2748], spread: 0.5, spreadY: 0.4, spreadZ: 1.6, alpha: 0.8,
    });
  }

  clear() {
    for (const pool of [this.glow, this.soft]) {
      for (const p of pool.parts) p.active = false;
      pool.alpha.fill(0);
      pool.size.fill(0);
      pool.geo.attributes.aAlpha.needsUpdate = true;
      pool.geo.attributes.aSize.needsUpdate = true;
    }
    for (const it of this.rings.items) {
      it.active = false;
      it.mesh.visible = false;
      it.mat.opacity = 0;
    }
    for (const it of this.arcs.items) {
      it.active = false;
      it.mesh.visible = false;
      it.mat.opacity = 0;
    }
  }

  update(dt, elapsed) {
    this.time = elapsed;
    this.glow.update(dt);
    this.soft.update(dt);
    this.rings.update(dt);
    this.arcs.update(dt);
    const m = this.motes;
    for (let i = 0; i < m.data.length; i++) {
      const p = m.data[i];
      p.x += p.vx * dt;
      p.y += (p.vy + Math.sin(elapsed * p.sp + p.ph) * 0.06) * dt;
      if (p.x < -9.5) p.x += 19;
      if (p.y > 8.5) p.y -= 10;
      m.pos[i * 3] = p.x + Math.sin(elapsed * 0.7 + p.ph) * p.amp * 0.35;
      m.pos[i * 3 + 1] = p.y + Math.sin(elapsed * 0.9 + p.ph * 1.7) * p.amp * 0.35;
      m.alpha[i] = p.a * (0.7 + 0.3 * Math.sin(elapsed * 1.3 + p.ph));
    }
    m.geo.attributes.position.needsUpdate = true;
    m.geo.attributes.aAlpha.needsUpdate = true;
  }
}
