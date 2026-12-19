/**
 * models.js — procedural structures v2 geometry (LD-048 prototype).
 *
 * Pure builders that write vertex-coloured low-poly parts into a MeshBuilder.
 * Shapes follow docs/art-direction.md: parasol canopies, lantern accents,
 * tapered masses, warm gouache palette. Local axes match placement2.js:
 * +Z is the door/nose direction, X is the long axis for hamlet houses.
 */

export const PALETTE = {
  stoneDark: 0x6d5c4d,
  stone: 0xa4907a,
  stoneLight: 0xc9b89a,
  stoneWarm: 0xb59a72,
  plaster: 0xe0cfa8,
  plasterWarm: 0xd8b788,
  wood: 0x9a6a44,
  woodDark: 0x5f4330,
  woodLight: 0xbd8d5c,
  roof: 0x8a4f3b,
  roofDark: 0x5d3a30,
  moss: 0x7f905a,
  grass: 0x86a06b,
  brass: 0xbf9a5a,
  banner: 0xb7593f,
  earth: 0xa9855e,
  earthLight: 0xc2a77c,
  earthDark: 0x7d6045,
  envelope: 0xdcc49a,
  shipHull: 0xdce4ea,
  shipWing: 0x51708f,
  shipDeep: 0x2b3a48,
  glass: 0x7fb8c9,
};

// Additive glow colours are linear floats (can exceed 1 for bloom-ish punch).
export const GLOW = {
  warm: [1.45, 1.02, 0.54],
  soft: [1.05, 0.78, 0.42],
  dim: [0.55, 0.42, 0.26],
  beam: [0.34, 0.46, 0.40],
  engine: [1.7, 0.82, 0.36],
  wingtip: [0.9, 1.35, 1.2],
};

export const SHIP_SCALE = 0.86;       // shipping Kite-class scout scale
export const SHIP_RAW_LENGTH = 2.83;  // * 0.86 = 2.43u (placement2 SHIP_LENGTH)
export const MOORING_SPIRE_HEIGHT = 24;
export const MOORING_ANCHORS = [
  { x: 1.25, y: 23.25, z: 0 },
  { x: -0.625, y: 23.25, z: 1.083 },
  { x: -0.625, y: 23.25, z: -1.083 },
];
export const FLYING_ATTACH_POINTS = [
  { x: -4.0, y: -9.4, z: 10 },
  { x: 4.0, y: -9.4, z: 10 },
  { x: 0, y: -9.4, z: -10 },
];

export class MeshBuilder {
  constructor(THREE) {
    this.THREE = THREE;
    this.parts = [];
    this.hexCache = new Map();
    this.base = new THREE.Matrix4();
    this._p = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3();
    this._m = new THREE.Matrix4();
    this._full = new THREE.Matrix4();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  setBase(m) { this.base.copy(m); return this; }
  resetBase() { this.base.identity(); return this; }
  withBase(m, fn) {
    const prev = this.base.clone();
    this.base.copy(m);
    try { fn(); } finally { this.base.copy(prev); }
  }

  _color(c) {
    if (c && c.isColor) return c;
    if (Array.isArray(c)) return new this.THREE.Color().setRGB(c[0], c[1], c[2]);
    if (typeof c === "number") {
      let col = this.hexCache.get(c);
      if (!col) { col = new this.THREE.Color(c); this.hexCache.set(c, col); }
      return col;
    }
    return new this.THREE.Color(c);
  }

  _pushWithLocal(geo, color, localM) {
    const THREE = this.THREE;
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    this._full.multiplyMatrices(this.base, localM);
    g.applyMatrix4(this._full);
    if (!g.attributes.normal) g.computeVertexNormals();
    this.parts.push({ geo: g, color: this._color(color) });
  }

  _push(geo, color, o) {
    const opt = o || {};
    this._p.set(opt.x || 0, opt.y || 0, opt.z || 0);
    this._e.set(opt.rx || 0, opt.ry || 0, opt.rz || 0);
    this._q.setFromEuler(this._e);
    this._s.set(
      opt.sx === undefined ? 1 : opt.sx,
      opt.sy === undefined ? 1 : opt.sy,
      opt.sz === undefined ? 1 : opt.sz,
    );
    this._m.compose(this._p, this._q, this._s);
    this._pushWithLocal(geo, color, this._m);
  }

  box(w, h, d, color, o) { this._push(new this.THREE.BoxGeometry(w, h, d), color, o); }
  cyl(rTop, rBot, h, seg, color, o) {
    const opt = o || {};
    this._push(new this.THREE.CylinderGeometry(rTop, rBot, h, seg || 8, 1, !!opt.open), color, opt);
  }
  cone(r, h, seg, color, o) { this._push(new this.THREE.ConeGeometry(r, h, seg || 8), color, o); }
  sphere(r, color, o) {
    const opt = o || {};
    this._push(new this.THREE.SphereGeometry(r, opt.ws || 12, opt.hs || 8), color, opt);
  }
  torus(r, tube, radial, tubular, color, o) {
    this._push(new this.THREE.TorusGeometry(r, tube, radial || 6, tubular || 18), color, o);
  }
  beam(ax, ay, az, bx, by, bz, r, color, o) {
    const opt = o || {};
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return;
    const g = new this.THREE.CylinderGeometry(r, r * (opt.taper === undefined ? 1 : opt.taper), len, opt.seg || 6);
    const q = new this.THREE.Quaternion().setFromUnitVectors(
      this._up, new this.THREE.Vector3(dx / len, dy / len, dz / len),
    );
    const p = new this.THREE.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    const m = new this.THREE.Matrix4().compose(p, q, this._s.set(1, 1, 1));
    this._pushWithLocal(g, color, m);
  }

  merge() {
    const THREE = this.THREE;
    const items = [];
    let total = 0;
    for (const part of this.parts) {
      const g = part.geo;
      const count = g.attributes.position.count;
      items.push({ g, count, color: part.color });
      total += count;
    }
    const pos = new Float32Array(total * 3);
    const nor = new Float32Array(total * 3);
    const col = new Float32Array(total * 3);
    let off = 0;
    for (const it of items) {
      pos.set(it.g.attributes.position.array, off * 3);
      nor.set(it.g.attributes.normal.array, off * 3);
      const c = it.color;
      for (let v = 0; v < it.count; v++) {
        const k = (off + v) * 3;
        col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
      }
      off += it.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    out.setAttribute("color", new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }
}

/** Hamlet house: 6.5u long (X), 5u deep (Z), ~6u high, door on +Z. */
export function buildHouse(b, g, opts = {}) {
  const skirt = opts.skirtDepth || 2.0;
  // Foundation skirt buried into the pad/slope + plinth.
  b.box(5.8, skirt + 0.2, 4.3, PALETTE.stoneDark, { y: (0.2 - skirt) / 2 });
  b.box(6.0, 0.5, 4.5, PALETTE.stone, { y: 0.25 });
  for (let i = 0; i < 4; i++) {
    const sx = i % 2 ? 1 : -1;
    const sz = i < 2 ? 1 : -1;
    b.box(0.75 + (i % 2) * 0.2, 0.42, 0.62, i % 2 ? PALETTE.stoneWarm : PALETTE.stoneDark, {
      x: sx * 2.55, y: 0.2, z: sz * 1.85, ry: sx * 0.25 + sz * 0.3,
    });
  }
  // Timber-framed plaster walls.
  b.box(4.7, 3.3, 3.3, PALETTE.plaster, { y: 2.15 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.box(0.24, 3.35, 0.24, PALETTE.woodDark, { x: sx * 2.3, y: 2.15, z: sz * 1.64 });
    }
    b.box(0.2, 3.3, 0.2, PALETTE.wood, { x: sx * 2.36, y: 2.15, z: 0 });
    b.box(0.18, 0.2, 3.4, PALETTE.wood, { x: sx * 2.36, y: 3.72, z: 0 });
  }
  b.box(4.9, 0.2, 0.2, PALETTE.woodDark, { y: 3.72, z: 1.66 });
  b.box(4.9, 0.2, 0.2, PALETTE.woodDark, { y: 3.72, z: -1.66 });
  b.box(4.7, 0.14, 0.16, PALETTE.woodDark, { y: 2.0, z: 1.66 });
  b.box(4.7, 0.14, 0.16, PALETTE.woodDark, { y: 2.0, z: -1.66 });
  // Door on +Z.
  b.box(1.4, 2.25, 0.2, PALETTE.woodDark, { y: 1.55, z: 1.66 });
  b.box(1.08, 1.98, 0.14, PALETTE.woodLight, { y: 1.43, z: 1.74 });
  b.box(0.12, 1.85, 0.08, PALETTE.woodDark, { x: 0.2, y: 1.43, z: 1.82 });
  b.box(1.85, 0.22, 0.42, PALETTE.wood, { y: 2.74, z: 1.7 });
  b.box(1.55, 0.18, 0.95, PALETTE.stoneLight, { y: 0.18, z: 2.32 });
  // Warm windows (glow mesh).
  for (const sx of [-1, 1]) {
    g.box(0.6, 0.68, 0.08, GLOW.soft, { x: sx * 1.55, y: 2.5, z: 1.67 });
    g.box(0.08, 0.68, 0.6, GLOW.soft, { x: sx * 2.36, y: 2.5, z: -0.35 });
    b.box(0.7, 0.1, 0.1, PALETTE.woodDark, { x: sx * 1.55, y: 2.16, z: 1.72 });
  }
  g.box(0.58, 0.62, 0.08, GLOW.dim, { y: 2.5, z: -1.67 });
  // Gable roof with ridge along X (long axis follows contour).
  const ang = 0.47;
  b.box(6.4, 0.28, 2.95, PALETTE.roof, { y: 4.52, z: 1.32, rx: ang });
  b.box(6.4, 0.28, 2.95, PALETTE.roof, { y: 4.52, z: -1.32, rx: -ang });
  b.cyl(0.16, 0.16, 6.6, 6, PALETTE.roofDark, { y: 5.2, rz: Math.PI / 2 });
  b.box(0.24, 0.8, 3.2, PALETTE.plasterWarm, { x: 2.33, y: 4.25 });
  b.box(0.24, 0.8, 3.2, PALETTE.plasterWarm, { x: -2.33, y: 4.25 });
  // Chimney + door lantern on a bracket.
  b.box(0.45, 1.2, 0.45, PALETTE.stone, { x: -2.0, y: 5.25, z: -0.9 });
  b.box(0.55, 0.18, 0.55, PALETTE.stoneDark, { x: -2.0, y: 5.9, z: -0.9 });
  b.box(0.12, 0.12, 0.95, PALETTE.woodDark, { x: 2.55, y: 3.55, z: 1.72 });
  b.box(0.08, 0.5, 0.08, PALETTE.woodDark, { x: 2.55, y: 3.28, z: 2.14 });
  b.cone(0.22, 0.28, 5, PALETTE.roofDark, { x: 2.55, y: 2.98, z: 2.14 });
  g.sphere(0.19, GLOW.warm, { x: 2.55, y: 2.78, z: 2.14 });
  // Rustic base moss / stones.
  b.box(0.85, 0.32, 0.55, PALETTE.moss, { x: -1.8, y: 0.22, z: 2.35, ry: 0.4 });
}

/** Vista shrine / beacon: 4.6u wide base, <=4.4u tall solid (plus glow). */
export function buildShrine(b, g, opts = {}) {
  const skirt = opts.skirtDepth || 1.4;
  b.cyl(2.0, 2.3, skirt + 0.2, 10, PALETTE.stoneDark, { y: (0.2 - skirt) / 2 });
  b.cyl(1.92, 2.08, 0.48, 10, PALETTE.stone, { y: 0.24 });
  b.cyl(1.62, 1.8, 0.32, 10, PALETTE.stoneLight, { y: 0.64 });
  b.cyl(1.32, 1.5, 0.28, 10, PALETTE.stone, { y: 0.94 });
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + 0.3;
    b.box(0.8 + (i % 2) * 0.25, 0.42, 0.58, i % 2 ? PALETTE.stoneWarm : PALETTE.stoneDark, {
      x: Math.cos(a) * 1.95, y: 0.16, z: Math.sin(a) * 1.95, ry: -a,
    });
  }
  // Tapered tower + painted bands.
  b.cyl(0.62, 0.86, 1.56, 8, PALETTE.stoneWarm, { y: 1.86 });
  b.cyl(0.88, 0.88, 0.16, 8, PALETTE.stoneLight, { y: 1.6 });
  b.cyl(0.74, 0.74, 0.15, 8, PALETTE.stoneLight, { y: 2.3 });
  b.box(0.56, 1.05, 0.18, PALETTE.woodDark, { y: 1.65, z: 0.84 });
  b.box(0.46, 0.9, 0.12, PALETTE.woodLight, { y: 1.6, z: 0.9 });
  // Gallery, lantern room, four glowing panels, corner posts.
  b.cyl(1.05, 0.86, 0.2, 8, PALETTE.woodDark, { y: 2.78 });
  b.cyl(0.6, 0.62, 0.72, 8, PALETTE.plaster, { y: 3.22 });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    b.box(0.1, 0.78, 0.1, PALETTE.woodDark, { x: Math.cos(a) * 0.64, y: 3.22, z: Math.sin(a) * 0.64 });
    const yaw = Math.atan2(Math.cos(a), Math.sin(a));
    g.box(0.46, 0.54, 0.06, GLOW.warm, { x: Math.cos(a) * 0.64, y: 3.22, z: Math.sin(a) * 0.64, ry: yaw });
  }
  // Scalloped parasol roof.
  b.cone(1.55, 0.95, 10, PALETTE.roof, { y: 4.03 });
  b.cyl(1.52, 1.46, 0.14, 10, PALETTE.roofDark, { y: 3.58 });
  b.sphere(0.17, PALETTE.brass, { y: 4.47 });
  g.sphere(0.2, GLOW.warm, { y: 4.4 });
  // Beacon sky beam (additive, visual only).
  g.cone(0.42, 11, 8, GLOW.dim, { y: 10.3 });
  for (const i of [-1, 1]) {
    b.box(0.32, 1.15, 0.05, PALETTE.banner, {
      x: i * 0.95, y: 2.5, z: 0.24, ry: i * 0.3 + Math.PI / 2,
    });
  }
  b.box(0.8, 0.42, 0.55, PALETTE.moss, { x: -1.55, y: 0.2, z: 1.55, ry: 0.4 });
}

/** Ground mooring spire: 24u solid shaft + glow beacon + outrigger lanterns. */
export function buildMooringSpire(b, g, opts = {}) {
  const skirt = opts.skirtDepth || 2.5;
  // Footing and stepped base.
  b.cyl(3.2, 4.1, 3.0, 12, PALETTE.stoneDark, { y: -1.5 });
  b.cyl(4.0, 4.25, 0.55, 12, PALETTE.stone, { y: 0.275 });
  b.cyl(3.35, 3.65, 0.42, 12, PALETTE.stoneLight, { y: 0.76 });
  b.cyl(2.75, 3.05, 0.42, 12, PALETTE.stoneWarm, { y: 1.18 });
  for (let i = 0; i < 6; i++) {
    const a = i * 1.047 + 0.25;
    b.box(1.05, 0.55, 0.72, i % 2 ? PALETTE.stoneWarm : PALETTE.stone, {
      x: Math.cos(a) * 3.75, y: 0.25, z: Math.sin(a) * 3.75, ry: -a,
    });
  }
  // Tapered shaft in painted strata.
  b.cyl(1.88, 2.38, 6.2, 10, PALETTE.stoneWarm, { y: 4.4 });
  b.cyl(2.44, 2.44, 0.35, 12, PALETTE.stoneLight, { y: 7.5 });
  b.cyl(1.46, 1.94, 6.4, 10, PALETTE.stone, { y: 10.9 });
  b.cyl(1.98, 1.98, 0.32, 12, PALETTE.stoneLight, { y: 14.1 });
  b.cyl(1.1, 1.5, 6.3, 10, PALETTE.stoneWarm, { y: 17.4 });
  // Gallery with railing.
  b.cyl(2.55, 2.05, 0.36, 10, PALETTE.woodDark, { y: 19.8 });
  b.torus(2.25, 0.07, 5, 14, PALETTE.woodDark, { y: 20.65, rx: Math.PI / 2 });
  for (let i = 0; i < 6; i++) {
    const a = i * 1.047 + 0.2;
    b.box(0.14, 0.85, 0.14, PALETTE.woodDark, { x: Math.cos(a) * 2.25, y: 20.25, z: Math.sin(a) * 2.25 });
  }
  // Crown and beacon.
  b.cyl(0.8, 1.12, 3.45, 10, PALETTE.stone, { y: 21.9 });
  b.cyl(1.16, 1.16, 0.34, 12, PALETTE.stoneLight, { y: 23.55 });
  b.cyl(0.95, 1.0, 0.22, 10, PALETTE.woodDark, { y: 23.8 });
  b.cone(0.82, 0.75, 8, PALETTE.roof, { y: 24.15 });
  g.sphere(0.55, GLOW.warm, { y: 24.55 });
  g.cone(0.65, 13, 8, GLOW.beam, { y: 31.4 });
  // Outrigger arms + hanging lanterns (three mooring eyes).
  for (let i = 0; i < 3; i++) {
    const a = i * (Math.PI * 2 / 3) + 0.25;
    const yaw = Math.atan2(Math.cos(a), Math.sin(a));
    b.box(0.24, 0.24, 2.7, PALETTE.woodDark, { x: Math.cos(a) * 1.95, y: 22.2, z: Math.sin(a) * 1.95, ry: yaw });
    b.box(0.5, 0.35, 0.5, PALETTE.stone, { x: Math.cos(a) * 3.1, y: 22.2, z: Math.sin(a) * 3.1, ry: yaw });
    b.box(0.07, 0.55, 0.07, PALETTE.woodDark, { x: Math.cos(a) * 2.85, y: 21.7, z: Math.sin(a) * 2.85 });
    b.cone(0.26, 0.3, 5, PALETTE.roofDark, { x: Math.cos(a) * 2.85, y: 21.38, z: Math.sin(a) * 2.85 });
    g.sphere(0.25, GLOW.warm, { x: Math.cos(a) * 2.85, y: 21.12, z: Math.sin(a) * 2.85 });
  }
  // Glowing shaft windows.
  for (let k = 0; k < 6; k++) {
    const a = k * 2.05 + 0.4;
    const y = 5.4 + k * 2.8;
    const r = y < 7.5 ? 2.1 : (y < 14.1 ? 1.7 : 1.3);
    b.box(0.42, 0.62, 0.16, k % 2 ? GLOW.soft : GLOW.warm, {
      x: Math.cos(a) * r, y, z: Math.sin(a) * r, ry: Math.atan2(Math.cos(a), Math.sin(a)),
    });
    b.box(0.6, 0.2, 0.22, PALETTE.woodDark, {
      x: Math.cos(a) * r, y: y - 0.42, z: Math.sin(a) * r, ry: Math.atan2(Math.cos(a), Math.sin(a)),
    });
  }
  // Hanging banners from gallery (one silhouette accent).
  for (const a of [0.4, 2.5]) {
    b.box(0.42, 1.7, 0.07, PALETTE.banner, {
      x: Math.cos(a) * 2.35, y: 19.2, z: Math.sin(a) * 2.35, ry: Math.atan2(Math.cos(a), Math.sin(a)),
    });
  }
}

/** Flying sky-house: 48u long (Z), 13u wide, ~19u tall incl. keel; nose +Z. */
export function buildFlyingHouse(b, g) {
  // Envelope: dominant painted parasol-dirigible mass (40u long, 13u diameter).
  b.sphere(1, PALETTE.envelope, { x: 0, y: 3, z: 0, sx: 6.5, sy: 6.5, sz: 20, ws: 24, hs: 16 });
  for (const z of [-13, -7, 0, 7, 13]) {
    const r = 6.5 * Math.sqrt(Math.max(0.05, 1 - (z / 20) * (z / 20)));
    const band = z === 0;
    b.torus(r * 1.003, band ? 0.34 : 0.15, 6, 26, band ? PALETTE.roof : PALETTE.woodDark, { y: 3, z });
  }
  // Bow / stern painted cones (overall length 48u: z -24..+24).
  b.cone(2.6, 6.4, 10, PALETTE.roof, { y: 3, z: 20.8, rx: Math.PI / 2 });
  b.cone(2.5, 6.4, 10, PALETTE.roofDark, { y: 3, z: -20.8, rx: -Math.PI / 2 });
  b.torus(2.72, 0.2, 6, 18, PALETTE.brass, { y: 3, z: 17.7 });
  // Tail fins.
  for (const sx of [-1, 1]) {
    b.box(3.2, 0.22, 4.2, PALETTE.banner, { x: sx * 4.7, y: 3, z: -13, rz: sx * 0.12 });
  }
  b.box(0.22, 2.6, 4.4, PALETTE.banner, { x: 0, y: 8.2, z: -13 });
  // Under-envelope support struts down to the cabin deck.
  for (const z of [-11, 0, 11]) {
    for (const sx of [-1, 1]) {
      b.beam(sx * 3.2, -0.7, z, sx * 4.6, -6.8, z, 0.16, PALETTE.woodDark, { seg: 5 });
    }
  }
  // Keel cabin: 30u long, 11u wide, 9u tall (with hull + keel).
  b.box(10.4, 0.42, 28, PALETTE.wood, { y: -0.55 });
  b.box(9.2, 5.0, 26, PALETTE.plasterWarm, { y: -3.1 });
  b.box(7.4, 2.0, 21, PALETTE.woodDark, { y: -6.9 });
  b.box(2.2, 1.4, 17, PALETTE.stoneDark, { y: -8.9 });
  // Timber framing.
  for (const z of [-12, -6, 0, 6, 12]) {
    for (const sx of [-1, 1]) {
      b.box(0.3, 5.3, 0.3, PALETTE.woodDark, { x: sx * 4.7, y: -3.1, z });
    }
  }
  for (const sx of [-1, 1]) {
    b.box(0.2, 0.26, 26.2, PALETTE.woodDark, { x: sx * 4.78, y: -0.95 });
    b.box(0.2, 0.26, 26.2, PALETTE.woodDark, { x: sx * 4.78, y: -5.35 });
  }
  b.box(9.8, 0.32, 27, PALETTE.wood, { y: -0.28 });
  // Window rows both sides + big bow/stern lantern windows.
  for (const z of [-10, -5, 0, 5, 10]) {
    for (const sx of [-1, 1]) {
      g.box(0.14, 1.45, 1.9, GLOW.warm, { x: sx * 4.7, y: -2.9, z });
      b.box(0.26, 0.16, 2.15, PALETTE.woodDark, { x: sx * 4.72, y: -3.72, z });
    }
  }
  for (const sz of [-1, 1]) {
    g.box(2.6, 2.7, 0.14, GLOW.soft, { y: -3.0, z: sz * 13.04 });
    for (const sx of [-1, 1]) g.box(0.95, 1.5, 0.1, GLOW.soft, { x: sx * 2.55, y: -3.0, z: sz * 13.05 });
    b.box(0.28, 2.95, 0.28, PALETTE.woodDark, { x: -1.45, y: -3.0, z: sz * 13.08 });
    b.box(0.28, 2.95, 0.28, PALETTE.woodDark, { x: 1.45, y: -3.0, z: sz * 13.08 });
    b.box(4.2, 0.26, 0.3, PALETTE.wood, { y: -1.48, z: sz * 13.08 });
    b.box(4.2, 0.26, 0.3, PALETTE.wood, { y: -4.52, z: sz * 13.08 });
  }
  // Side decks / balconies fore and aft.
  for (const sz of [-1, 1]) {
    b.box(8.4, 0.32, 2.4, PALETTE.woodLight, { y: -1.0, z: sz * 14.3 });
    for (const sx of [-1, 1]) {
      b.box(0.16, 0.9, 0.16, PALETTE.woodDark, { x: sx * 3.95, y: -0.5, z: sz * 15.2 });
    }
    b.box(8.0, 0.12, 0.12, PALETTE.woodDark, { y: -0.05, z: sz * 15.2 });
  }
  // Hanging lantern row under the envelope (warm points of light).
  for (const z of [-9, -3, 3, 9]) {
    for (const sx of [-1, 1]) {
      b.box(1.2, 0.14, 0.14, PALETTE.woodDark, { x: sx * 5.25, y: -0.82, z });
      b.box(0.07, 0.5, 0.07, PALETTE.woodDark, { x: sx * 5.72, y: -1.1, z });
      b.cone(0.24, 0.28, 5, PALETTE.roofDark, { x: sx * 5.72, y: -1.38, z });
      g.sphere(0.27, GLOW.warm, { x: sx * 5.72, y: -1.62, z });
    }
  }
  // Big bow lantern + stern lantern + top beacon.
  b.cyl(0.72, 0.9, 0.55, 8, PALETTE.brass, { y: 1.0, z: 22.1, rx: Math.PI / 2 });
  g.sphere(0.86, GLOW.warm, { y: 1.0, z: 23.25 });
  b.cone(0.82, 0.7, 8, PALETTE.roofDark, { y: 2.05, z: 23.25 });
  b.box(0.18, 0.7, 0.18, PALETTE.woodDark, { y: 1.75, z: 22.9 });
  b.cyl(0.5, 0.62, 0.4, 8, PALETTE.brass, { y: 4.4, z: -22.3, rx: Math.PI / 2 });
  g.sphere(0.58, GLOW.warm, { y: 4.4, z: -23.2 });
  // Rooftop parasol beacon on the envelope crown.
  b.cyl(0.26, 0.34, 0.6, 8, PALETTE.woodDark, { y: 9.15, z: 1.5 });
  b.cone(0.62, 0.5, 8, PALETTE.roof, { y: 9.62, z: 1.5 });
  g.sphere(0.38, GLOW.warm, { y: 9.78, z: 1.5 });
  // Banners on the cabin / fin accents.
  for (const z of [-6, 6]) {
    for (const sx of [-1, 1]) {
      b.box(0.08, 1.6, 1.15, PALETTE.banner, { x: sx * 4.84, y: -2.6, z: z + 2.4 });
    }
  }
}

/** Kite-class scout, raw length ~2.83u (scaled 0.86 in the scene -> 2.43u). */
export function buildShip(b, g) {
  // Fuselage: nose cone, barrel and a tapered tail section.
  b.cone(0.34, 1.2, 7, PALETTE.shipHull, { y: 0, z: 0.9, rx: Math.PI / 2 });
  b.cyl(0.42, 0.5, 1.2, 8, PALETTE.shipHull, { z: -0.15, rx: Math.PI / 2 });
  b.cyl(0.34, 0.24, 0.5, 8, PALETTE.shipHull, { z: -0.98, rx: Math.PI / 2 });
  // Canopy and its frame ring.
  b.sphere(0.26, PALETTE.glass, { y: 0.36, z: -0.35, sx: 1, sy: 0.75, sz: 1.5 });
  // Main wing, swept root panels and capped tips.
  b.box(3.0, 0.08, 0.9, PALETTE.shipWing, { y: 0, z: -0.1 });
  for (const sx of [-1, 1]) {
    b.box(0.9, 0.07, 0.55, PALETTE.shipWing, { x: sx * 1.05, y: 0.01, z: 0.18, ry: sx * 0.35 });
    b.box(0.35, 0.1, 0.5, PALETTE.shipDeep, { x: sx * 1.55, y: 0, z: -0.25, ry: sx * 0.2 });
    b.box(0.06, 0.28, 0.4, PALETTE.shipWing, { x: sx * 1.62, y: 0.12, z: -0.25 });
    b.cyl(0.05, 0.05, 0.85, 5, PALETTE.shipDeep, { x: sx * 0.95, y: -0.02, z: -0.12, rz: Math.PI / 2 });
  }
  // Tail fin, tailplane and ventral fin.
  b.box(0.1, 0.9, 0.8, PALETTE.shipWing, { y: 0.5, z: -0.98 });
  b.box(1.2, 0.06, 0.5, PALETTE.shipWing, { y: 0.05, z: -0.98 });
  b.box(0.08, 0.5, 0.35, PALETTE.shipDeep, { y: 0.45, z: -1.2 });
  b.box(0.5, 0.06, 0.35, PALETTE.shipDeep, { y: -0.18, z: -0.9 });
  // Engine nacelle, intake lip and glow.
  b.cyl(0.28, 0.34, 0.4, 8, PALETTE.shipDeep, { z: -1.0, rx: Math.PI / 2 });
  b.cyl(0.2, 0.28, 0.25, 8, PALETTE.shipHull, { z: -1.25, rx: Math.PI / 2 });
  g.sphere(0.2, GLOW.engine, { z: -1.2 });
  g.cyl(0.12, 0.12, 0.04, 6, GLOW.engine, { z: -1.24, rx: Math.PI / 2 });
  g.sphere(0.065, GLOW.wingtip, { x: 1.45, y: 0, z: -0.1 });
  g.sphere(0.065, GLOW.wingtip, { x: -1.45, y: 0, z: -0.1 });
  // Mast antenna.
  b.cyl(0.02, 0.02, 0.6, 4, PALETTE.shipDeep, { y: 0.55, z: 0.1 });
}

/** Parasol tree for scale context on the valley slopes. */
export function buildParasolTree(b, opts = {}) {
  const tone = opts.tone || 0;
  const leaf = tone > 0.5 ? PALETTE.moss : 0x758f5f;
  const leafDark = 0x5f784c;
  b.beam(0, -0.4, 0, 0.18, 1.7, 0.08, 0.27, PALETTE.woodDark, { seg: 6, taper: 0.72 });
  b.beam(0.18, 1.7, 0.08, 0.58, 3.3, 0.2, 0.18, PALETTE.woodDark, { seg: 6, taper: 0.7 });
  b.beam(0, 0.25, 0, -0.75, 0.05, 0.35, 0.1, PALETTE.woodDark, { seg: 5 });
  b.beam(0, 0.12, 0, 0.65, 0.0, -0.4, 0.1, PALETTE.woodDark, { seg: 5 });
  b.sphere(1, leaf, { x: 0.58, y: 3.95, z: 0.2, sx: 2.35, sy: 1.05, sz: 2.35, ws: 12, hs: 8 });
  b.cone(1.85, 0.72, 10, leafDark, { x: 0.58, y: 3.32, z: 0.2 });
  b.torus(2.28, 0.15, 5, 16, PALETTE.woodDark, { x: 0.58, y: 3.9, z: 0.2, rx: Math.PI / 2 });
}

/** Weathered boulder. */
export function buildBoulder(b, opts = {}) {
  const s = opts.size || 1;
  const col = opts.tone > 0.5 ? PALETTE.stone : PALETTE.stoneDark;
  b.sphere(1, col, {
    x: 0, y: s * 0.15, z: 0, sx: s * 1.35, sy: s * 0.75, sz: s,
    ws: 8, hs: 6, ry: opts.ry || 0,
  });
  b.box(s * 0.95, s * 0.72, s * 0.7, PALETTE.stoneWarm, {
    x: s * 0.65, y: s * 0.12, z: s * 0.3, ry: 0.6 + (opts.ry || 0),
  });
}
