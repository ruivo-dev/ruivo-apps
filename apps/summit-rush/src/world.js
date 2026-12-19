// Procedural alpine valley: heightfield terrain, instanced flora and rock,
// natural arches, mountain-hole tunnels, waterfalls, thermals, rope bridges,
// ring gates, birds, balloons, flags and drifting cloud shreds. Pure math +
// three.js, no external assets.
import * as THREE from "../vendor/three.module.js";

export const COURSE = {
  startZ: 60,
  finishZ: -8600,
  terrainFromZ: 420,
  terrainToZ: -9300,
  halfWidth: 1900,
};

// ---------------------------------------------------------------- noise

function hash2(ix, iz) {
  let h = ix * 374761393 + iz * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  h = h ^ (h >> 16);
  return ((h >>> 0) % 100000) / 100000;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

// Value noise in [0, 1].
function vnoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

function fbm(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += vnoise(x, z) * amp;
    norm += amp;
    x = x * 2.03 + 17.1;
    z = z * 2.03 + 9.7;
    amp *= 0.5;
  }
  return sum / norm; // [0, 1]
}

// ------------------------------------------------------- height field

export function centerX(z) {
  return Math.sin(z * 0.00062) * 260 + Math.sin(z * 0.00021 + 1.7) * 180;
}

function baseHeight(z) {
  const t = THREE.MathUtils.clamp(-z / 9000, 0, 1);
  // Summit plateau high, runout valley low.
  return 1520 - 1700 * (t * (2 - t));
}

export function heightAt(x, z) {
  const cx = centerX(z);
  const d = Math.abs(x - cx);
  const base = baseHeight(z);
  const wall = Math.pow(Math.min(d / 900, 1.8), 1.6) * 560;
  const shoulder = Math.max(0, d - 620) * 0.5;
  const corridor = THREE.MathUtils.clamp(d / 420, 0, 1);
  const ridge = (fbm(x * 0.0011 + 11.3, z * 0.0011 + 4.7) - 0.5) * 520 * corridor;
  const detail = (fbm(x * 0.006 + 3.1, z * 0.006 + 9.2, 3) - 0.5) * 46;
  const carve = Math.exp(-(d * d) / (2 * 380 * 380)) * 190;
  return base + wall + shoulder + ridge + detail - carve;
}

export function slopeAt(x, z) {
  const e = 6;
  const hx = heightAt(x + e, z) - heightAt(x - e, z);
  const hz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(hx, hz) / (2 * e);
}

// ------------------------------------------------------------- rng

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------- shared scratch objects
// Everything the per-frame animation touches is preallocated here.

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _e1 = new THREE.Euler();
const _m1 = new THREE.Matrix4();
const _one = new THREE.Vector3(1, 1, 1);
const _ringRel = new THREE.Vector3();

let cloudTexCache = null;

// Soft blotchy sprite for cloud shreds (procedural, deterministic).
function cloudTexture() {
  if (cloudTexCache) return cloudTexCache;
  if (typeof document === "undefined") return null;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  for (let i = 0; i < 9; i++) {
    const x = size * 0.5 + Math.sin(i * 2.1) * size * 0.2;
    const y = size * 0.5 + Math.cos(i * 1.7) * size * 0.12;
    const r = size * (0.16 + (i % 3) * 0.055);
    const grd = ctx.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, "rgba(255,255,255,0.55)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  cloudTexCache = new THREE.CanvasTexture(canvas);
  cloudTexCache.colorSpace = THREE.SRGBColorSpace;
  return cloudTexCache;
}

// ------------------------------------------------------------ world

export class World {
  constructor(scene, seed = 7) {
    this.scene = scene;
    this.seed = seed;
    this.rand = mulberry32(seed);
    this.colliders = []; // { x, z, r, kind }
    this.colliderBuckets = new Map(); // z bucket -> colliders
    this.rings = [];
    this.finishZ = COURSE.finishZ;

    // Every world object lives under one group so a map switch can dispose it.
    this.root = new THREE.Group();
    this.root.name = "world";
    scene.add(this.root);

    // Landmarks, hazards and life (all deterministic for a fixed seed).
    this.spires = [];
    this.tunnels = [];
    this.waterfalls = [];
    this.updrafts = [];
    this.bridges = [];
    this.birdFlocks = [];
    this.balloons = [];
    this.flags = [];
    this.windsocks = [];
    this.clouds = [];
    this.plumes = [];

    // Animation state.
    this.time = 0;
    this.dt = 0;
    this._lastTick = performance.now();
    this.playerPos = new THREE.Vector3(0, 0, 1e9);
    this._prevZ = Infinity;
    this._plumeIndex = 0;
    this._plumeCooldown = 0;

    this.#buildTerrain();
    this.#buildTrees();
    this.#buildRocks();
    this.#buildArches();
    this.#buildSpires();
    this.#buildTunnels();
    this.#buildWaterfalls();
    this.#buildUpdrafts();
    this.#buildBridges();
    this.#buildRings();
    this.#buildBirds();
    this.#buildBalloons();
    this.#buildFlags();
    this.#buildWindsocks();
    this.#buildClouds();
    this.#buildPlumes();

    // Prime the animated instances once so nothing flashes at the origin on
    // the first rendered frame. The terrain is always on screen
    // (frustumCulled = false), so its onBeforeRender hook is our animation
    // tick, no main.js wiring needed.
    this.#animate();
    this.terrain.onBeforeRender = () => this.#animate();
  }

  static bucketKey(z) {
    return Math.floor(z / 120);
  }

  // Tear the world down (used when switching mountains).
  dispose() {
    this.scene.remove(this.root);
    this.root.traverse((o) => {
      o.geometry?.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) m.dispose();
    });
    this.root.clear();
    this.colliders = [];
    this.colliderBuckets.clear();
    this.rings = [];
  }

  #addCollider(c) {
    this.colliders.push(c);
    const k = World.bucketKey(c.z);
    if (!this.colliderBuckets.has(k)) this.colliderBuckets.set(k, []);
    this.colliderBuckets.get(k).push(c);
  }

  // Colliders near a z position (checks neighbouring buckets).
  collidersNear(x, z) {
    const k = World.bucketKey(z);
    const out = [];
    for (let i = k - 1; i <= k + 1; i++) {
      const list = this.colliderBuckets.get(i);
      if (!list) continue;
      for (const c of list) {
        if (Math.abs(c.z - z) < 130 && Math.hypot(c.x - x, c.z - z) < c.r) out.push(c);
      }
    }
    return out;
  }

  groundAt(x, z) {
    return heightAt(x, z);
  }

  // ------------------------------------------------------- terrain

  #buildTerrain() {
    const width = COURSE.halfWidth * 2;
    const length = COURSE.terrainFromZ - COURSE.terrainToZ;
    const segX = 200;
    const segZ = 620;
    const geo = new THREE.PlaneGeometry(width, length, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    // Center of the plane sits at z = midway between the bounds.
    const midZ = (COURSE.terrainFromZ + COURSE.terrainToZ) / 2;
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const snow = new THREE.Color(0xf4f8ff);
    const rock = new THREE.Color(0x6d6357);
    const darkRock = new THREE.Color(0x4b443c);
    const grass = new THREE.Color(0x5c7040);
    const forest = new THREE.Color(0x3c5030);
    const scree = new THREE.Color(0x8a8172);
    const col = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i) + midZ;
      const h = heightAt(x, z);
      pos.setY(i, h);
      const slope = slopeAt(x, z);
      const cx = centerX(z);
      const d = Math.abs(x - cx);

      // altitude + slope driven palette
      const snowline = 1120 + (fbm(x * 0.01, z * 0.01, 2) - 0.5) * 160;
      if (h > snowline) {
        col.copy(snow);
        if (slope > 1.15) col.lerp(rock, 0.55);
      } else {
        const treeLine = 980;
        if (h > treeLine) {
          col.copy(scree).lerp(rock, THREE.MathUtils.clamp(slope, 0, 1));
        } else if (slope > 1.05) {
          col.copy(rock).lerp(darkRock, Math.min(1, slope - 1));
        } else if (d > 260) {
          col.copy(forest).lerp(grass, fbm(x * 0.02, z * 0.02, 2));
        } else {
          col.copy(scree).lerp(rock, 0.4 + slope * 0.3);
        }
      }
      col.multiplyScalar(0.92 + fbm(x * 0.08, z * 0.08, 2) * 0.16);
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.frustumCulled = false;
    this.root.add(this.terrain);
  }

  // --------------------------------------------------------- trees

  #buildTrees() {
    const count = 2600;
    const trunkGeo = new THREE.CylinderGeometry(0.5, 0.9, 6, 5);
    trunkGeo.translate(0, 3, 0);
    const canopyGeo = new THREE.ConeGeometry(4, 15, 6);
    canopyGeo.translate(0, 13, 0);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 1 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x2f4a2a, roughness: 1 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, count);
    trunks.frustumCulled = canopies.frustumCulled = false;

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const p = new THREE.Vector3();
    const color = new THREE.Color();

    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 30) {
      guard++;
      const z = COURSE.terrainFromZ - this.rand() * (COURSE.terrainFromZ - COURSE.terrainToZ);
      const x = centerX(z) + (this.rand() * 2 - 1) * 1050;
      const h = heightAt(x, z);
      const slope = slopeAt(x, z);
      const treeLine = 1010 + (fbm(x * 0.004, z * 0.004, 2) - 0.5) * 180;
      if (h > treeLine || h < -80 || slope > 0.85) continue;

      const s = 0.7 + this.rand() * 1.5;
      p.set(x, h - 1, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.rand() * Math.PI * 2);
      scale.set(s, s * (0.8 + this.rand() * 0.5), s);
      m.compose(p, q, scale);
      trunks.setMatrixAt(placed, m);
      canopies.setMatrixAt(placed, m);
      color.setHSL(0.3 + this.rand() * 0.06, 0.32 + this.rand() * 0.2, 0.16 + this.rand() * 0.1);
      canopies.setColorAt(placed, color);

      this.#addCollider({ x, z, r: 3.4 * s, top: 21 * s, kind: "tree" });
      placed++;
    }
    trunks.count = canopies.count = placed;
    this.root.add(trunks, canopies);
  }

  // --------------------------------------------------------- rocks

  #buildRocks() {
    const count = 900;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x7a7468, roughness: 1, flatShading: true });
    const rocks = new THREE.InstancedMesh(geo, mat, count);
    rocks.frustumCulled = false;

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const scale = new THREE.Vector3();
    const p = new THREE.Vector3();
    const color = new THREE.Color();

    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 20) {
      guard++;
      const z = COURSE.terrainFromZ - this.rand() * (COURSE.terrainFromZ - COURSE.terrainToZ);
      const x = centerX(z) + (this.rand() * 2 - 1) * 1200;
      const h = heightAt(x, z);
      const slope = slopeAt(x, z);
      if (slope < 0.5 || h > 1150) continue;

      const s = 3 + this.rand() * 16;
      p.set(x, h - s * 0.35, z);
      e.set(this.rand() * Math.PI, this.rand() * Math.PI, this.rand() * Math.PI);
      q.setFromEuler(e);
      scale.set(s, s * (0.5 + this.rand() * 0.6), s);
      m.compose(p, q, scale);
      rocks.setMatrixAt(placed, m);
      color.setHSL(0.09, 0.06 + this.rand() * 0.05, 0.3 + this.rand() * 0.18);
      rocks.setColorAt(placed, color);
      if (s > 5) this.#addCollider({ x, z, r: s * 0.8, top: s * 1.2, kind: "rock" });
      placed++;
    }
    rocks.count = placed;
    this.root.add(rocks);
  }

  // -------------------------------------------------------- arches

  #buildArches() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x6a6156, roughness: 1, flatShading: true });
    const zs = [-1250, -2600, -3900, -5200, -6800, -7900];
    for (const z of zs) {
      const cx = centerX(z);
      const floor = heightAt(cx, z);
      const radius = 190 + this.rand() * 70;
      const geo = new THREE.TorusGeometry(radius, 26, 7, 24, Math.PI);
      const arch = new THREE.Mesh(geo, mat);
      arch.position.set(cx, floor + 6, z);
      // Arc spans the valley: torus arc lies in XY, which is what we want.
      arch.rotation.z = 0;
      arch.rotation.y = (this.rand() - 0.5) * 0.3;
      this.root.add(arch);

      // Legs as rough rock pillars.
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(26, 40, 220, 7), mat);
        leg.position.set(cx + side * radius, floor + 110, z);
        this.root.add(leg);
        this.#addCollider({ x: cx + side * radius, z, r: 42, top: 230, kind: "arch" });
      }
    }
  }

  // ------------------------------------------------- spires & needles

  #buildSpires() {
    const count = 34;
    const geo = new THREE.CylinderGeometry(1.4, 5.5, 60, 5);
    geo.translate(0, 30, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x6b6157, roughness: 1, flatShading: true });
    const spires = new THREE.InstancedMesh(geo, mat, count);
    spires.frustumCulled = false;

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const scale = new THREE.Vector3();
    const p = new THREE.Vector3();
    const color = new THREE.Color();

    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 50) {
      guard++;
      const z = -520 - this.rand() * 7700;
      const cx = centerX(z);
      const side = this.rand() < 0.5 ? -1 : 1;
      const x = cx + side * (150 + this.rand() * 560);
      const h = heightAt(x, z);
      if (h > 1200) continue;

      const s = 0.6 + this.rand() * 2.1;
      p.set(x, h - 2, z);
      e.set((this.rand() - 0.5) * 0.16, this.rand() * Math.PI * 2, (this.rand() - 0.5) * 0.16);
      q.setFromEuler(e);
      scale.set(s * (0.6 + this.rand() * 0.7), s, s * (0.6 + this.rand() * 0.7));
      m.compose(p, q, scale);
      spires.setMatrixAt(placed, m);
      color.setHSL(0.09, 0.08 + this.rand() * 0.06, 0.26 + this.rand() * 0.16);
      spires.setColorAt(placed, color);

      const r = 5.5 * scale.x * 0.85;
      const top = 60 * s;
      this.spires.push({ x, z, y: h, r, top });
      this.#addCollider({ x, z, r, top, kind: "spire" });
      placed++;
    }
    spires.count = placed;
    this.root.add(spires);
  }

  // ------------------------------------------ mountain-hole tunnels

  #buildTunnels() {
    const zs = [-2050, -5980];
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x6a6156, roughness: 1, flatShading: true });
    const innerMat = new THREE.MeshStandardMaterial({ color: 0x554d45, roughness: 1, side: THREE.BackSide });
    const chunkGeo = new THREE.IcosahedronGeometry(1, 0);
    const chunkMat = new THREE.MeshStandardMaterial({ color: 0x6d6357, roughness: 1, flatShading: true });

    for (const z0 of zs) {
      const cx = centerX(z0);
      const floor = heightAt(cx, z0);
      const R = 52;
      const L = 150;
      const y0 = floor + 70;

      // Bore interior, visible from inside only.
      const tubeGeo = new THREE.CylinderGeometry(R, R, L, 20, 1, true);
      tubeGeo.rotateX(Math.PI / 2);
      const tube = new THREE.Mesh(tubeGeo, innerMat);
      tube.position.set(cx, y0, z0);
      this.root.add(tube);

      // Rocky lips at both mouths.
      const rimGeo = new THREE.TorusGeometry(R + 4, 9, 8, 26);
      for (const dz of [-L / 2, L / 2]) {
        const rim = new THREE.Mesh(rimGeo, rimMat);
        rim.position.set(cx, y0, z0 + dz);
        this.root.add(rim);
      }

      // Chunky rock mass wrapping the bore.
      const chunks = new THREE.InstancedMesh(chunkGeo, chunkMat, 44);
      chunks.frustumCulled = false;
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const scale = new THREE.Vector3();
      const p = new THREE.Vector3();
      const color = new THREE.Color();
      let ci = 0;
      for (let slice = 0; slice < 4; slice++) {
        const zz = z0 - L / 2 + (slice / 3) * L;
        for (let a = 0; a < 11 && ci < 44; a++) {
          const ang = (a / 11) * Math.PI * 2 + slice * 0.35;
          const rr = R + 30 + this.rand() * 20;
          p.set(cx + Math.cos(ang) * rr, y0 + Math.sin(ang) * rr, zz + (this.rand() - 0.5) * 20);
          e.set(this.rand() * Math.PI, this.rand() * Math.PI, this.rand() * Math.PI);
          q.setFromEuler(e);
          const s = 12 + this.rand() * 18;
          scale.set(s, s * (0.7 + this.rand() * 0.6), s);
          m.compose(p, q, scale);
          chunks.setMatrixAt(ci, m);
          color.setHSL(0.09, 0.07, 0.3 + this.rand() * 0.12);
          chunks.setColorAt(ci, color);
          ci++;
        }
      }
      chunks.count = ci;
      this.root.add(chunks);

      // Solid flanks either side of the bore (vertical collider columns).
      // `top` is relative to the ground under each collider, and only covers
      // the rock mass around the bore so flying over the hole stays safe.
      for (const dz of [-62, 0, 62]) {
        for (const side of [-1, 1]) {
          const fx = cx + side * (R + 38);
          const fz = z0 + dz;
          const top = Math.max(60, y0 + R + 50 - heightAt(fx, fz));
          this.#addCollider({ x: fx, z: fz, r: 42, top, kind: "tunnel" });
        }
      }

      this.tunnels.push({ x: cx, y: y0, z: z0, radius: R, length: L, floor });
    }
  }

  // ----------------------------------------------------- waterfalls

  #buildWaterfalls() {
    const positions = [];
    const uvs = [];
    const indices = [];
    const mistPos = [];
    const mistSeed = [];
    const mistSize = [];
    let vi = 0;

    for (let w = 0; w < 5; w++) {
      const z = -780 - w * 1480 - this.rand() * 420;
      const cx = centerX(z);
      const side = w % 2 === 0 ? -1 : 1;
      const topX = cx + side * (860 + this.rand() * 160);
      const botX = cx + side * (400 + this.rand() * 140);
      const topZ = z + (this.rand() - 0.5) * 220;
      const botZ = z + (this.rand() - 0.5) * 220;
      const widthScale = 0.8 + this.rand() * 0.4;
      const steps = 12;

      // Ribbon draped on the valley wall from the high shoulder down to the
      // valley floor, widened toward the base.
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = topX + (botX - topX) * t;
        const zz = topZ + (botZ - topZ) * t;
        const y = heightAt(x, zz) + 2.5;
        const width = (16 + 26 * t) * widthScale;
        positions.push(x, y, zz - width / 2, x, y, zz + width / 2);
        uvs.push(0, 1 - t, 1, 1 - t);
        if (i < steps) {
          const a = vi + i * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      vi += (steps + 1) * 2;

      const baseY = heightAt(botX, botZ);
      this.waterfalls.push({ x: botX, y: baseY, z: botZ });
      for (let i = 0; i < 26; i++) {
        const ang = this.rand() * Math.PI * 2;
        const r = this.rand() * 42;
        mistPos.push(botX + Math.cos(ang) * r, baseY + 1 + this.rand() * 12, botZ + Math.sin(ang) * r);
        mistSeed.push(this.rand());
        mistSize.push(3 + this.rand() * 7);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    this.waterfallMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0xcfe6f5) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        void main() {
          float x = vUv.x;
          float y = vUv.y;
          float edge = smoothstep(0.0, 0.18, x) * smoothstep(1.0, 0.82, x);
          float n = noise(vec2(x * 9.0, y * 3.0 + uTime * 1.7));
          n += 0.5 * noise(vec2(x * 23.0 + 3.0, y * 7.0 + uTime * 2.6));
          float streak = smoothstep(0.35, 1.1, n);
          float alpha = edge * (0.18 + streak * 0.55) * smoothstep(0.0, 0.12, y);
          vec3 col = mix(uColor * 0.75, vec3(1.0), streak * 0.8);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, this.waterfallMat);
    mesh.frustumCulled = false;
    this.root.add(mesh);

    // Rising mist puffs at the base of each fall.
    const mg = new THREE.BufferGeometry();
    mg.setAttribute("position", new THREE.Float32BufferAttribute(mistPos, 3));
    mg.setAttribute("aSeed", new THREE.Float32BufferAttribute(mistSeed, 1));
    mg.setAttribute("aSize", new THREE.Float32BufferAttribute(mistSize, 1));
    this.mistMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        attribute float aSize;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          float life = fract(aSeed + uTime * 0.16);
          p.y += life * 26.0;
          p.x += sin(aSeed * 20.0 + uTime * 0.5) * 6.0 * life;
          p.z += cos(aSeed * 17.0 + uTime * 0.4) * 6.0 * life;
          vAlpha = sin(life * 3.14159) * 0.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = aSize * (1.0 + life * 2.0) * (160.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.1, length(d)) * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(0.85, 0.92, 1.0, a);
        }
      `,
    });
    const mist = new THREE.Points(mg, this.mistMat);
    mist.frustumCulled = false;
    this.root.add(mist);
  }

  // ------------------------------------------------------ updrafts

  #buildUpdrafts() {
    const spots = [
      { z: -1000, side: -1 },
      { z: -2400, side: 1 },
      { z: -3900, side: -1 },
      { z: -5150, side: 1 },
      { z: -6550, side: -1 },
      { z: -7750, side: 1 },
    ];

    const positions = [];
    const seeds = [];
    const heights = [];
    const radii = [];

    for (const spot of spots) {
      const x = centerX(spot.z) + spot.side * (220 + this.rand() * 200);
      const baseY = heightAt(x, spot.z);
      const height = 420;
      const radius = 70;
      this.updrafts.push({ x, z: spot.z, baseY, topY: baseY + height, r: radius, strength: 26 });
      for (let i = 0; i < 44; i++) {
        positions.push(x, baseY, spot.z);
        seeds.push(this.rand());
        heights.push(height);
        radii.push(radius);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("aSeed", new THREE.Float32BufferAttribute(seeds, 1));
    geo.setAttribute("aHeight", new THREE.Float32BufferAttribute(heights, 1));
    geo.setAttribute("aRadius", new THREE.Float32BufferAttribute(radii, 1));

    this.updraftMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        attribute float aHeight;
        attribute float aRadius;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          float h = fract(aSeed * 5.0 + uTime * 0.2);
          float ang = aSeed * 6.2831 + h * 7.0;
          float rr = aRadius * (0.2 + h * 0.8);
          vec3 p = position;
          p.x += cos(ang) * rr;
          p.z += sin(ang) * rr;
          p.y += h * aHeight;
          vAlpha = sin(h * 3.14159);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (4.0 + aSeed * 6.0) * (170.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.1, length(d)) * vAlpha * 0.3;
          if (a < 0.01) discard;
          gl_FragColor = vec4(0.78, 0.87, 0.96, a);
        }
      `,
    });
    const wisps = new THREE.Points(geo, this.updraftMat);
    wisps.frustumCulled = false;
    this.root.add(wisps);
  }

  // Updraft factor (0..1) at a point - exposed for future flight-model use.
  updraftAt(x, z, y) {
    let lift = 0;
    for (const u of this.updrafts) {
      const dx = x - u.x;
      const dz = z - u.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > u.r * u.r || y < u.baseY || y > u.topY) continue;
      lift = Math.max(lift, 1 - Math.sqrt(d2) / u.r);
    }
    return lift;
  }

  // -------------------------------------------------- rope bridges

  #buildBridges() {
    const defs = [
      { z: -2780, span: 640, sag: 95 },
      { z: -6350, span: 540, sag: 75 },
    ];
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x3a3128, roughness: 0.9 });
    const plankMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 });
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 1 });

    for (const def of defs) {
      const cx = centerX(def.z);
      const x0 = cx - def.span;
      const x1 = cx + def.span;
      const y0 = heightAt(x0, def.z) + 26;
      const y1 = heightAt(x1, def.z) + 26;

      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const x = x0 + (x1 - x0) * t;
        const y = y0 + (y1 - y0) * t - Math.sin(Math.PI * t) * def.sag;
        pts.push(new THREE.Vector3(x, y, def.z + Math.sin(t * Math.PI * 2) * 6));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.9, 5, false), cableMat);
      this.root.add(cable);

      // Hand ropes either side.
      for (const side of [-1, 1]) {
        const ropePts = pts.map((p) => new THREE.Vector3(p.x, p.y + 3.2, p.z + side * 2.6));
        const ropeCurve = new THREE.CatmullRomCurve3(ropePts);
        const rope = new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 36, 0.25, 4, false), cableMat);
        this.root.add(rope);
      }

      // Planked deck.
      const plankGeo = new THREE.BoxGeometry(1.8, 0.35, 5.2);
      const planks = new THREE.InstancedMesh(plankGeo, plankMat, 30);
      planks.frustumCulled = false;
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const s = new THREE.Vector3(1, 1, 1);
      const p = new THREE.Vector3();
      const tan = new THREE.Vector3();
      for (let i = 0; i < 30; i++) {
        const t = (i + 0.5) / 30;
        curve.getPointAt(t, p);
        curve.getTangentAt(t, tan);
        e.set(0, Math.atan2(-tan.z, tan.x), 0);
        q.setFromEuler(e);
        m.compose(p, q, s);
        planks.setMatrixAt(i, m);
      }
      this.root.add(planks);

      // Anchor towers are the only collidable part.
      for (const x of [x0, x1]) {
        const ground = heightAt(x, def.z);
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.2, 34, 6), towerMat);
        tower.position.set(x, ground + 17, def.z);
        this.root.add(tower);
        this.#addCollider({ x, z: def.z, r: 9, top: 36, kind: "bridge" });
      }
      this.bridges.push({ z: def.z, curve });
    }
  }

  // --------------------------------------------------------- rings

  #ringPathX(z) {
    return centerX(z) + Math.sin(z * 0.0021 + 0.4) * 240 + Math.sin(z * 0.0047 + 2.1) * 110;
  }

  // True when a ring at (x, y, z) clears the terrain and every collider.
  #ringClear(x, y, z, radius) {
    if (Math.abs(x - centerX(z)) > COURSE.halfWidth - radius) return false;
    if (y - radius < heightAt(x, z) + 6) return false;
    for (const c of this.colliders) {
      if (Math.abs(c.z - z) > 140) continue;
      const h = heightAt(c.x, c.z) + (c.top ?? 20);
      if (y - radius > h) continue;
      if (Math.hypot(c.x - x, c.z - z) < c.r + radius + 6) return false;
    }
    return true;
  }

  #buildRings() {
    const geo = new THREE.TorusGeometry(13, 0.9, 10, 48);
    const normalMat = new THREE.MeshStandardMaterial({
      color: 0xffb84d,
      emissive: 0xff8a1f,
      emissiveIntensity: 1.4,
      roughness: 0.4,
    });
    const riskyMat = new THREE.MeshStandardMaterial({
      color: 0xff6b4d,
      emissive: 0xff2a1f,
      emissiveIntensity: 1.5,
      roughness: 0.4,
    });

    let i = 0;
    for (let z = -380; z > COURSE.finishZ + 240; z -= 320) {
      const cx = centerX(z);
      const floor = heightAt(cx, z);
      const risky = i % 5 === 3;
      const radius = risky ? 12 : 13;
      let x = this.#ringPathX(z);
      let y = floor + 100 + Math.sin(z * 0.0035 + 1.2) * 60;
      if (risky) y = floor + 36 + this.rand() * 20;

      for (let attempt = 0; attempt < 10 && !this.#ringClear(x, y, z, radius); attempt++) {
        x = cx + (x - cx) * 0.7 + (this.rand() - 0.5) * 120;
        if (attempt > 4) y += 40;
      }
      if (!this.#ringClear(x, y, z, radius)) continue;

      const ring = new THREE.Mesh(geo, risky ? riskyMat : normalMat);
      ring.position.set(x, y, z);
      const aheadX = this.#ringPathX(z - 40);
      const yaw = Math.atan2(aheadX - x, -40);
      ring.rotation.y = yaw;

      const normal = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      this.root.add(ring);
      this.rings.push({
        mesh: ring,
        center: ring.position.clone(),
        normal,
        radius,
        passed: false,
        risky,
        points: risky ? 500 : 250,
        index: i,
      });
      i++;
    }

    // Line a ring up with each tunnel bore so the hole is a fly-through.
    for (const t of this.tunnels) {
      let best = null;
      let bestD = 220;
      for (const ring of this.rings) {
        const d = Math.abs(ring.center.z - t.z);
        if (d < bestD) {
          bestD = d;
          best = ring;
        }
      }
      if (!best) continue;
      best.center.set(t.x, t.y, t.z);
      best.mesh.position.copy(best.center);
      const yaw = Math.atan2(centerX(t.z - 40) - t.x, -40);
      best.mesh.rotation.y = yaw;
      best.normal.set(Math.sin(yaw), 0, Math.cos(yaw));
      best.inTunnel = true;
    }
  }

  // Returns a just-passed ring, if any. Also drives the player-coupled bits of
  // the world that main.js has no hook for: thermal lift, snow plumes and the
  // bird-scatter reference point.
  checkRing(pos) {
    this.playerPos.copy(pos);

    // A restart (player.reset) teleports back to the top of the course:
    // re-arm the rings and clear leftover snow so a new run starts clean.
    if (pos.z > COURSE.startZ - 100 && this._prevZ < COURSE.startZ - 300) {
      for (const ring of this.rings) ring.passed = false;
      for (const p of this.plumes) p.life = 0;
    }
    this._prevZ = pos.z;

    // Thermal lift (reward for routing through an updraft column).
    const lift = this.updraftAt(pos.x, pos.z, pos.y);
    if (lift > 0 && this.dt > 0) pos.y += 26 * lift * this.dt;

    // Snow kicked up when skimming the terrain.
    const ground = heightAt(pos.x, pos.z);
    const alt = pos.y - ground;
    if (alt < 15 && alt > 2.5 && this.time >= this._plumeCooldown) {
      this._plumeCooldown = this.time + 0.07;
      this.#spawnPlume(pos, ground);
    }

    for (const ring of this.rings) {
      if (ring.passed) continue;
      const dz = pos.z - ring.center.z;
      if (Math.abs(dz) > 10) continue;
      _ringRel.subVectors(pos, ring.center);
      const along = _ringRel.dot(ring.normal);
      if (Math.abs(along) > 8) continue;
      _ringRel.addScaledVector(ring.normal, -along);
      if (_ringRel.length() < ring.radius) {
        ring.passed = true;
        return ring;
      }
    }
    return null;
  }

  // --------------------------------------------------------- birds

  #buildBirds() {
    const flockCount = 9;
    const perFlock = 12;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0.9, -1.7, 0.45, -0.4, 0, 0, -0.7,
      0, 0, 0.9, 0, 0, -0.7, 1.7, 0.45, -0.4,
    ], 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ color: 0x2b2b30, side: THREE.DoubleSide });
    this.birdMesh = new THREE.InstancedMesh(geo, mat, flockCount * perFlock);
    this.birdMesh.frustumCulled = false;
    this.birdMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let f = 0; f < flockCount; f++) {
      const z = -520 - f * 920 - this.rand() * 240;
      const cx = centerX(z);
      const x = cx + (this.rand() * 2 - 1) * 420;
      const y = heightAt(x, z) + 130 + this.rand() * 220;
      const flock = {
        x,
        y,
        z,
        phase: this.rand() * Math.PI * 2,
        radius: 26 + this.rand() * 46,
        speed: 0.06 + this.rand() * 0.06,
        birds: [],
      };
      for (let b = 0; b < perFlock; b++) {
        flock.birds.push({
          ox: (this.rand() - 0.5) * 34,
          oy: (this.rand() - 0.5) * 12,
          oz: (this.rand() - 0.5) * 34,
          phase: this.rand() * Math.PI * 2,
          flap: 7 + this.rand() * 5,
          yaw: this.rand() * Math.PI * 2,
          scale: 0.7 + this.rand() * 0.9,
        });
      }
      this.birdFlocks.push(flock);
    }
    this.root.add(this.birdMesh);
  }

  // -------------------------------------------------------- balloons

  #buildBalloons() {
    const defs = [
      { z: -1450, side: -1, hue: 0.02 },
      { z: -2900, side: 1, hue: 0.55 },
      { z: -4300, side: -1, hue: 0.85 },
      { z: -5900, side: 1, hue: 0.12 },
      { z: -7200, side: -1, hue: 0.32 },
    ];
    const basketMat = new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 1 });
    const ropeMat = new THREE.LineBasicMaterial({ color: 0x33261a });

    for (const def of defs) {
      const x = centerX(def.z) + def.side * (380 + this.rand() * 260);
      const ground = heightAt(x, def.z);
      const y = ground + 260 + this.rand() * 180;

      const g = new THREE.Group();
      g.position.set(x, y, def.z);
      const envMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setHSL(def.hue, 0.65, 0.55),
        roughness: 0.85,
      });
      const env = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), envMat);
      env.scale.set(10, 12, 10);
      g.add(env);

      const skirt = new THREE.Mesh(new THREE.ConeGeometry(4.2, 5, 12, 1, true), envMat);
      skirt.position.y = -12;
      skirt.rotation.x = Math.PI;
      g.add(skirt);

      const basket = new THREE.Mesh(new THREE.BoxGeometry(3, 2.4, 3), basketMat);
      basket.position.y = -19;
      g.add(basket);

      const ropePts = [];
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          ropePts.push(new THREE.Vector3(sx * 1.3, -17.8, sz * 1.3));
          ropePts.push(new THREE.Vector3(0, -9, 0));
        }
      }
      const ropeGeo = new THREE.BufferGeometry().setFromPoints(ropePts);
      g.add(new THREE.LineSegments(ropeGeo, ropeMat));

      this.root.add(g);
      this.balloons.push({
        group: g,
        baseY: y,
        phase: this.rand() * Math.PI * 2,
        baseRotY: this.rand() * Math.PI * 2,
        kind: "balloon",
      });
    }

    // A couple of paragliders sharing the same gentle drift.
    for (const z of [-3800, -6800]) {
      const x = centerX(z) + (this.rand() * 2 - 1) * 320;
      const ground = heightAt(x, z);
      const y = ground + 210 + this.rand() * 140;
      const g = new THREE.Group();
      g.position.set(x, y, z);
      const wingMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setHSL(this.rand(), 0.7, 0.58),
        roughness: 0.8,
        side: THREE.DoubleSide,
      });
      const wing = new THREE.Mesh(new THREE.TorusGeometry(11, 0.55, 6, 22, Math.PI), wingMat);
      wing.rotation.x = 0.22;
      g.add(wing);
      const pilot = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 1.2), basketMat);
      pilot.position.y = -7;
      g.add(pilot);
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-11, 0, 0), new THREE.Vector3(0, -6, 0),
        new THREE.Vector3(11, 0, 0), new THREE.Vector3(0, -6, 0),
      ]);
      g.add(new THREE.LineSegments(lineGeo, ropeMat));
      this.root.add(g);
      this.balloons.push({
        group: g,
        baseY: y,
        phase: this.rand() * Math.PI * 2,
        baseRotY: (this.rand() - 0.5) * 0.6,
        kind: "paraglider",
      });
    }
  }

  // ---------------------------------------------------------- flags

  #buildFlags() {
    const spots = [
      { z: -1100, side: -1 },
      { z: -2350, side: 1 },
      { z: -3700, side: -1 },
      { z: -4900, side: 1 },
      { z: -6150, side: -1 },
      { z: -7450, side: 1 },
    ];
    const perLine = 9;
    const flagGeo = new THREE.PlaneGeometry(3.4, 2.3);
    flagGeo.translate(0, -1.15, 0); // hang from the top edge
    const flagMat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1 });
    const flags = new THREE.InstancedMesh(flagGeo, flagMat, spots.length * perLine);
    flags.frustumCulled = false;

    const poleGeo = new THREE.CylinderGeometry(0.35, 0.5, 28, 5);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x4a3a28, roughness: 1 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, spots.length * 2);
    poles.frustumCulled = false;

    const m = new THREE.Matrix4();
    const s = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    const color = new THREE.Color();
    const palette = [0xd94f3d, 0xe8b23a, 0x3f7fb8, 0x3f9d63, 0xe8e2d1];

    let fi = 0;
    let pi = 0;
    for (const spot of spots) {
      const x = centerX(spot.z) + spot.side * (430 + this.rand() * 240);
      const ground = heightAt(x, spot.z);
      const half = 20;
      for (const dz of [-half, half]) {
        p.set(x, ground + 14, spot.z + dz);
        _q1.identity();
        m.compose(p, _q1, s);
        poles.setMatrixAt(pi++, m);
      }
      for (let i = 0; i < perLine; i++) {
        const t = (i + 0.5) / perLine;
        const zz = spot.z - half + t * half * 2;
        const y = ground + 26 - Math.sin(Math.PI * t) * 4;
        this.flags.push({
          x,
          y,
          z: zz,
          phase: this.rand() * Math.PI * 2,
          speed: 1.4 + this.rand() * 1.2,
          baseYaw: (this.rand() - 0.5) * 0.4,
        });
        color.setHex(palette[i % palette.length]);
        flags.setColorAt(fi++, color);
      }
    }
    if (flags.instanceColor) flags.instanceColor.needsUpdate = true;
    this.flagMesh = flags;
    this.root.add(flags, poles);
  }

  // ------------------------------------------------------- windsocks

  #buildWindsocks() {
    const spots = [
      { z: -1650, side: 1 },
      { z: -3050, side: -1 },
      { z: -4550, side: 1 },
      { z: -5600, side: -1 },
      { z: -7050, side: 1 },
    ];
    const poleGeo = new THREE.CylinderGeometry(0.4, 0.6, 18, 5);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x5a4a34, roughness: 1 });
    const sockMat = new THREE.MeshStandardMaterial({
      color: 0xe8622d,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xf0ede2,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });

    for (const spot of spots) {
      const x = centerX(spot.z) + spot.side * (420 + this.rand() * 220);
      const ground = heightAt(x, spot.z);
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(x, ground + 9, spot.z);
      this.root.add(pole);

      const g = new THREE.Group();
      g.position.set(x, ground + 18, spot.z);
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.2, 8, 8, 1, true), sockMat);
      sock.rotation.z = -Math.PI / 2;
      sock.position.x = 4;
      g.add(sock);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.7, 2.6, 8, 1, true), stripeMat);
      stripe.rotation.z = -Math.PI / 2;
      stripe.position.x = 5.6;
      g.add(stripe);
      this.root.add(g);
      this.windsocks.push({
        group: g,
        phase: this.rand() * Math.PI * 2,
        baseYaw: this.rand() * Math.PI * 2,
      });
    }
  }

  // ------------------------------------------------ cloud shreds

  #buildClouds() {
    const count = 26;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: cloudTexture(),
      color: 0xe9f0f7,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.cloudMesh = new THREE.InstancedMesh(geo, mat, count);
    this.cloudMesh.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      const z = -300 - this.rand() * 8200;
      const x = centerX(z) + (this.rand() * 2 - 1) * 700;
      const y = heightAt(x, z) + 30 + this.rand() * 90;
      this.clouds.push({
        x,
        y,
        z,
        sx: 80 + this.rand() * 160,
        sz: 40 + this.rand() * 80,
        phase: this.rand() * Math.PI * 2,
        speed: 0.05 + this.rand() * 0.05,
        rot: this.rand() * Math.PI,
      });
    }
    this.root.add(this.cloudMesh);
  }

  // ------------------------------------------------- snow plumes

  #buildPlumes() {
    const count = 90;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.plumeMesh = new THREE.InstancedMesh(geo, mat, count);
    this.plumeMesh.frustumCulled = false;
    this.plumeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < count; i++) {
      this.plumes.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 1 });
      _m1.makeScale(0, 0, 0);
      this.plumeMesh.setMatrixAt(i, _m1);
    }
    this.root.add(this.plumeMesh);
  }

  #spawnPlume(pos, ground) {
    for (let n = 0; n < 4; n++) {
      const p = this.plumes[this._plumeIndex];
      this._plumeIndex = (this._plumeIndex + 1) % this.plumes.length;
      p.x = pos.x + (this.rand() - 0.5) * 16;
      p.z = pos.z + (this.rand() - 0.5) * 16 + 6;
      p.y = ground + 1.2;
      p.vx = (this.rand() - 0.5) * 7;
      p.vz = (this.rand() - 0.5) * 7;
      p.vy = 5 + this.rand() * 9;
      p.maxLife = 0.55 + this.rand() * 0.6;
      p.life = p.maxLife;
      p.size = 2.5 + this.rand() * 4.5;
    }
  }

  // ------------------------------------------------------ animation
  // Runs from the terrain's onBeforeRender hook once per rendered frame.

  #tick() {
    const now = performance.now();
    const dt = Math.min((now - this._lastTick) / 1000, 0.05);
    this._lastTick = now;
    this.time += dt;
    this.dt = dt;
    return dt;
  }

  #animate() {
    const dt = this.#tick();
    const t = this.time;
    if (this.waterfallMat) this.waterfallMat.uniforms.uTime.value = t;
    if (this.mistMat) this.mistMat.uniforms.uTime.value = t;
    if (this.updraftMat) this.updraftMat.uniforms.uTime.value = t;
    this.#animateBirds();
    this.#animateFlags();
    this.#animateClouds();
    this.#animateBalloons();
    this.#animateWindsocks();
    this.#animatePlumes(dt);
  }

  #animateBirds() {
    const t = this.time;
    const px = this.playerPos.x;
    const py = this.playerPos.y;
    const pz = this.playerPos.z;
    let i = 0;
    for (const flock of this.birdFlocks) {
      const fx = flock.x + Math.cos(t * flock.speed + flock.phase) * flock.radius;
      const fz = flock.z + Math.sin(t * flock.speed + flock.phase) * flock.radius * 0.7;
      for (const b of flock.birds) {
        let x = fx + b.ox + Math.sin(t * 0.5 + b.phase) * 5;
        let y = flock.y + b.oy + Math.sin(t * 0.8 + b.phase) * 2;
        let z = fz + b.oz + Math.cos(t * 0.4 + b.phase) * 5;
        const dx = x - px;
        const dy = y - py;
        const dz = z - pz;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < 140 && d > 0.01) {
          const k = (1 - d / 140) * 55;
          x += (dx / d) * k;
          y += (dy / d) * k;
          z += (dz / d) * k;
        }
        _v1.set(x, y, z);
        _e1.set(0, b.yaw, Math.sin(t * b.flap + b.phase) * 0.6);
        _q1.setFromEuler(_e1);
        _v2.set(b.scale, b.scale, b.scale);
        _m1.compose(_v1, _q1, _v2);
        this.birdMesh.setMatrixAt(i++, _m1);
      }
    }
    this.birdMesh.instanceMatrix.needsUpdate = true;
  }

  #animateFlags() {
    const t = this.time;
    let i = 0;
    for (const f of this.flags) {
      _e1.set(
        Math.sin(t * f.speed + f.phase) * 0.25,
        f.baseYaw + Math.sin(t * f.speed * 0.7 + f.phase) * 0.3,
        0,
      );
      _q1.setFromEuler(_e1);
      _v1.set(f.x, f.y, f.z);
      _m1.compose(_v1, _q1, _one);
      this.flagMesh.setMatrixAt(i++, _m1);
    }
    this.flagMesh.instanceMatrix.needsUpdate = true;
  }

  #animateClouds() {
    const t = this.time;
    let i = 0;
    for (const c of this.clouds) {
      _v1.set(
        c.x + Math.sin(t * c.speed + c.phase) * 70,
        c.y,
        c.z + Math.cos(t * c.speed * 0.7 + c.phase) * 30,
      );
      _e1.set(0, c.rot + Math.sin(t * 0.02 + c.phase) * 0.05, 0);
      _q1.setFromEuler(_e1);
      _v2.set(c.sx, 1, c.sz);
      _m1.compose(_v1, _q1, _v2);
      this.cloudMesh.setMatrixAt(i++, _m1);
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;
  }

  #animateBalloons() {
    const t = this.time;
    for (const b of this.balloons) {
      b.group.position.y = b.baseY + Math.sin(t * 0.25 + b.phase) * 5;
      b.group.rotation.y = b.baseRotY + Math.sin(t * 0.08 + b.phase) * 0.18;
      b.group.rotation.z = Math.sin(t * 0.15 + b.phase) * 0.03;
    }
  }

  #animateWindsocks() {
    const t = this.time;
    for (const w of this.windsocks) {
      w.group.rotation.y = w.baseYaw + Math.sin(t * 0.4 + w.phase) * 0.5;
      w.group.rotation.x = Math.sin(t * 0.9 + w.phase) * 0.1;
    }
  }

  #animatePlumes(dt) {
    let i = 0;
    for (const p of this.plumes) {
      if (p.life > 0) {
        p.life -= dt;
        const k = Math.max(0, p.life / p.maxLife);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vy -= 10 * dt;
        p.vx *= 0.96;
        p.vz *= 0.96;
        _v1.set(p.x, p.y, p.z);
        const s = p.size * (0.4 + (1 - k) * 1.2) * k;
        _v2.set(s, s * 0.7, s);
        _q1.identity();
        _m1.compose(_v1, _q1, _v2);
      } else {
        _m1.makeScale(0, 0, 0);
      }
      this.plumeMesh.setMatrixAt(i++, _m1);
    }
    this.plumeMesh.instanceMatrix.needsUpdate = true;
  }
}
