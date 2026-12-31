// Lightweight GPU particle pools, ambient motes and expanding ring FX.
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
    for (let i = 0; i < 14; i++) {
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

export class GloomFx {
  constructor(scene) {
    this.glow = new PointPool(scene, 900, THREE.AdditiveBlending);
    this.soft = new PointPool(scene, 420, THREE.NormalBlending);
    this.rings = new RingFx(scene);
    this.motes = this.makeMotes(scene);
    this.time = 0;
  }

  makeMotes(scene) {
    const N = 54;
    const pos = new Float32Array(N * 3);
    const color = new Float32Array(N * 3);
    const size = new Float32Array(N);
    const alpha = new Float32Array(N);
    const data = [];
    const palette = [col(0xffb7d6), col(0xffe6c2), col(0xd9c8ff), col(0xbff5e6)];
    for (let i = 0; i < N; i++) {
      const c = palette[i % palette.length];
      data.push({
        x: rand(-9, 9), y: rand(-1, 7.5), z: rand(-2.5, 2.8),
        vx: rand(-0.32, -0.12), vy: rand(-0.16, -0.04), ph: rand(0, 6.28), amp: rand(0.15, 0.5), sp: rand(0.4, 1.0),
        sz: rand(0.07, 0.17), a: rand(0.28, 0.6), c,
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
    const mat = makeMaterial(THREE.NormalBlending);
    mat.uniforms.uScale.value = 900;
    const points = new THREE.Points(g, mat);
    points.frustumCulled = false;
    points.renderOrder = 2;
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
      sizeMin: 0.28, sizeMax: 0.5, colors: [0xfff3f7, 0xffc9df], spread: 0.25, spreadY: 0.05, spreadZ: 1, alpha: 0.8,
    });
  }

  landDust(x, y, impact) {
    const n = Math.min(12, 5 + Math.floor(Math.max(0, impact) * 0.35));
    this.burst(this.soft, x, y + 0.06, 0.1, n, {
      speedMin: 0.6, speedMax: 1.9 + Math.min(2, impact * 0.08), up: 0.35, gravity: 0.6, drag: 2.4,
      lifeMin: 0.28, lifeMax: 0.5, sizeMin: 0.3, sizeMax: 0.55, colors: [0xfff3f7, 0xffd0e2], spread: 0.3, spreadY: 0.04, spreadZ: 1, alpha: 0.85,
    });
  }

  doubleJump(x, y) {
    this.burst(this.glow, x, y + 0.4, 0.2, 14, {
      speedMin: 1.6, speedMax: 4.4, up: 0.4, gravity: -2.2, drag: 1.8, lifeMin: 0.32, lifeMax: 0.6,
      sizeMin: 0.2, sizeMax: 0.38, colors: [0xffe27a, 0xfff7dc, 0xffb7d6], spread: 0.15, spreadY: 0.12, spreadZ: 1.5,
    });
    this.rings.spawn(x, y + 0.45, 0.5, 1.1, 0.32, 0xffe08a, 0.55, 0.3);
  }

  springBurst(x, y) {
    this.burst(this.glow, x, y + 0.5, 0.2, 18, {
      speedMin: 1.6, speedMax: 5.2, up: 2.0, gravity: -3.0, drag: 1.6, lifeMin: 0.42, lifeMax: 0.85,
      sizeMin: 0.22, sizeMax: 0.42, colors: [0xb4ffea, 0xffe487, 0xfff7dc], spread: 0.25, spreadY: 0.15, spreadZ: 1.5,
    });
    this.rings.spawn(x, y + 0.45, 0.5, 1.5, 0.36, 0x9dffe4, 0.7, 0.3);
  }

  stompHit(x, y, kills, combo) {
    const gold = [0xffe27a, 0xfff7dc, 0xff9cc8, 0xffc2e2];
    this.burst(this.glow, x, y + 0.25, 0.2, Math.min(26, 9 + Math.round(kills * 1.3)), {
      speedMin: 2.2, speedMax: 5.8, up: 1.2, gravity: -3.4, drag: 1.9, lifeMin: 0.32, lifeMax: 0.62,
      sizeMin: 0.18, sizeMax: 0.36, colors: gold, spread: 0.2, spreadY: 0.12, spreadZ: 1.8,
    });
    this.burst(this.soft, x, y + 0.1, 0.1, 6, {
      speedMin: 0.7, speedMax: 2.0, up: 0.5, gravity: 0.7, drag: 2.3, lifeMin: 0.28, lifeMax: 0.48,
      sizeMin: 0.3, sizeMax: 0.52, colors: [0xffe9f3, 0xd8c4ff], spread: 0.35, spreadY: 0.05, spreadZ: 1.4, alpha: 0.75,
    });
    const colr = combo >= 8 ? 0xffe08a : 0xffaed2;
    this.rings.spawn(x, y + 0.15, 0.55, 1.78, 0.3, colr, 0.78, 0.25);
    if (combo >= 8) this.rings.spawn(x, y + 0.15, 0.55, 2.25, 0.42, 0xc6b3ff, 0.45, 0.25, 0.04);
  }

  burstWave(x, y, radius) {
    this.rings.spawn(x, y, 0.7, radius, 0.62, 0xff8fbd, 0.85, 0.08);
    this.rings.spawn(x, y, 0.72, radius * 0.86, 0.56, 0xffe08a, 0.7, 0.1, 0.06);
    this.rings.spawn(x, y, 0.74, radius * 0.66, 0.5, 0xaefaea, 0.55, 0.1, 0.12);
    this.burst(this.glow, x, y, 0.5, 70, {
      speedMin: 3.5, speedMax: 9.5, up: 0.8, gravity: -1.2, drag: 1.5, lifeMin: 0.7, lifeMax: 1.35,
      sizeMin: 0.24, sizeMax: 0.48, colors: [0xff9cc8, 0xffe27a, 0xfff7dc, 0xb4ffea, 0xc6b3ff], spread: 0.5, spreadY: 0.3, spreadZ: 2.2, alpha: 0.95, wobble: 0.3,
    });
    this.burst(this.soft, x, y, 0.2, 26, {
      speedMin: 1.2, speedMax: 5.2, up: 2.4, gravity: -1.8, drag: 1.4, lifeMin: 1.2, lifeMax: 2.4,
      sizeMin: 0.24, sizeMax: 0.38, sizeEnd: 0.16, colors: [0xffb7d6, 0xffe6c2, 0xd9c8ff], spread: 1.2, spreadY: 0.8, spreadZ: 2.5, alpha: 0.8, wobble: 0.6,
    });
  }

  lanternHit(x, y) {
    this.burst(this.glow, x, y + 1.1, 0.3, 22, {
      speedMin: 1.8, speedMax: 5.6, up: 1.0, gravity: -4.5, drag: 1.4, lifeMin: 0.45, lifeMax: 0.9,
      sizeMin: 0.2, sizeMax: 0.42, colors: [0xff5f93, 0xffb3c9, 0xfff0d0], spread: 0.25, spreadY: 0.25, spreadZ: 1.6,
    });
    this.rings.spawn(x, y + 1.1, 0.65, 2.2, 0.4, 0xff6f9f, 0.7, 0.2);
  }

  banishPuff(x, y) {
    this.burst(this.glow, x, y + 0.3, 0.1, 6, {
      speedMin: 1.0, speedMax: 3.0, up: 1.0, gravity: -1.0, drag: 1.6, lifeMin: 0.35, lifeMax: 0.65,
      sizeMin: 0.18, sizeMax: 0.32, colors: [0xffe6a8, 0xff9cc8, 0xd9c8ff], spread: 0.15, spreadY: 0.15, spreadZ: 1.2, alpha: 0.85,
    });
  }

  splitPuff(x, y, z) {
    this.burst(this.glow, x, y + 0.3, z, 5, {
      speedMin: 0.8, speedMax: 2.4, up: 0.6, gravity: -1.5, drag: 1.8, lifeMin: 0.25, lifeMax: 0.45,
      sizeMin: 0.16, sizeMax: 0.3, colors: [0xff7fb8, 0x9d7bd8, 0xffe08a], spread: 0.12, spreadY: 0.1, spreadZ: 0.8, alpha: 0.85,
    });
  }

  respawnPuff(x, y) {
    this.burst(this.soft, x, y + 0.3, 0.1, 16, {
      speedMin: 0.8, speedMax: 3.0, up: 0.6, gravity: 0.4, drag: 2.0, lifeMin: 0.4, lifeMax: 0.75,
      sizeMin: 0.32, sizeMax: 0.6, colors: [0xfff3f7, 0xffc9df, 0xd9c8ff], spread: 0.35, spreadY: 0.3, spreadZ: 1.6, alpha: 0.85,
    });
  }

  winBurst(x, y) {
    // A few staggered confetti fountains looping out from the lantern.
    for (let k = 0; k < 3; k++) {
      this.burst(this.glow, x, y + 5.2, 0.4, 46, {
        speedMin: 4.0, speedMax: 9.5, up: 5.5, gravity: -5.2, drag: 0.9, lifeMin: 1.8, lifeMax: 3.1,
        sizeMin: 0.22, sizeMax: 0.4, colors: [0xff9cc8, 0xffe27a, 0xfff1dc, 0xaefaea, 0xc6b3ff], spread: 2.8, spreadY: 0.2, spreadZ: 1.5, alpha: 0.95,
        wobble: 0.5,
      });
    }
    this.rings.spawn(x, y + 1.2, 0.8, 7.5, 0.8, 0xffe08a, 0.8, 0.1);
  }

  loseBurst(x, y) {
    this.burst(this.glow, x, y + 1.0, 0.3, 34, {
      speedMin: 1.2, speedMax: 5.0, up: 2.2, gravity: -2.4, drag: 1.5, lifeMin: 0.7, lifeMax: 1.4,
      sizeMin: 0.22, sizeMax: 0.42, colors: [0x37406e, 0x6d4aa0, 0x1d2348], spread: 0.5, spreadY: 0.4, spreadZ: 1.6, alpha: 0.85,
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
  }

  update(dt, elapsed) {
    this.time = elapsed;
    this.glow.update(dt);
    this.soft.update(dt);
    this.rings.update(dt);
    const m = this.motes;
    for (let i = 0; i < m.data.length; i++) {
      const p = m.data[i];
      p.x += p.vx * dt;
      p.y += (p.vy + Math.sin(elapsed * p.sp + p.ph) * 0.06) * dt;
      if (p.x < -9.5) p.x += 19;
      if (p.y < -1.5) p.y += 9.5;
      m.pos[i * 3] = p.x + Math.sin(elapsed * 0.7 + p.ph) * p.amp * 0.35;
      m.pos[i * 3 + 1] = p.y + Math.sin(elapsed * 0.9 + p.ph * 1.7) * p.amp * 0.35;
      m.alpha[i] = p.a * (0.72 + 0.28 * Math.sin(elapsed * 1.3 + p.ph));
    }
    m.geo.attributes.position.needsUpdate = true;
    m.geo.attributes.aAlpha.needsUpdate = true;
  }
}
