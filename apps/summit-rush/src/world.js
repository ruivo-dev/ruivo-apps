// Procedural alpine valley: heightfield terrain, instanced flora and rock,
// natural arches and ring gates. Pure math + three.js, no external assets.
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

// ------------------------------------------------------------ world

export class World {
  constructor(scene, seed = 7) {
    this.scene = scene;
    this.seed = seed;
    this.rand = mulberry32(seed);
    this.colliders = []; // { x, z, r, kind }
    this.colliderBuckets = new Map(); // z bucket -> colliders
    this.rings = [];

    this.#buildTerrain();
    this.#buildTrees();
    this.#buildRocks();
    this.#buildArches();
    this.#buildRings();
  }

  static bucketKey(z) {
    return Math.floor(z / 120);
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
    this.scene.add(this.terrain);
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
    this.scene.add(trunks, canopies);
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
    this.scene.add(rocks);
  }

  // -------------------------------------------------------- arches

  #buildArches() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x6a6156, roughness: 1, flatShading: true });
    const zs = [-1250, -3150, -5200, -7000];
    for (const z of zs) {
      const cx = centerX(z);
      const floor = heightAt(cx, z);
      const radius = 210 + this.rand() * 60;
      const geo = new THREE.TorusGeometry(radius, 26, 7, 24, Math.PI);
      const arch = new THREE.Mesh(geo, mat);
      arch.position.set(cx, floor + 6, z);
      // Arc spans the valley: torus arc lies in XY, which is what we want.
      arch.rotation.z = 0;
      arch.rotation.y = (this.rand() - 0.5) * 0.3;
      this.scene.add(arch);

      // Legs as rough rock pillars.
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(26, 40, 220, 7), mat);
        leg.position.set(cx + side * radius, floor + 110, z);
        this.scene.add(leg);
        this.#addCollider({ x: cx + side * radius, z, r: 42, top: 230, kind: "arch" });
      }
    }
  }

  // --------------------------------------------------------- rings

  #buildRings() {
    const geo = new THREE.TorusGeometry(13, 0.9, 10, 48);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffb84d,
      emissive: 0xff8a1f,
      emissiveIntensity: 1.4,
      roughness: 0.4,
    });

    for (let z = -380; z > COURSE.finishZ + 200; z -= 330) {
      const cx = centerX(z);
      const floor = heightAt(cx, z);
      const y = floor + 85 + Math.sin(z * 0.004) * 45 + this.rand() * 25;
      const ring = new THREE.Mesh(geo, mat);
      ring.position.set(cx, y, z);

      const aheadX = centerX(z - 30);
      const yaw = Math.atan2(aheadX - cx, -30);
      ring.rotation.y = yaw;

      const normal = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      this.scene.add(ring);
      this.rings.push({ mesh: ring, center: ring.position.clone(), normal, radius: 13, passed: false });
    }
  }

  // Returns a just-passed ring, if any.
  checkRing(pos) {
    for (const ring of this.rings) {
      if (ring.passed) continue;
      const dz = pos.z - ring.center.z;
      if (Math.abs(dz) > 10) continue;
      const rel = new THREE.Vector3().subVectors(pos, ring.center);
      const along = rel.dot(ring.normal);
      if (Math.abs(along) > 8) continue;
      rel.addScaledVector(ring.normal, -along);
      if (rel.length() < ring.radius) {
        ring.passed = true;
        return ring;
      }
    }
    return null;
  }
}
