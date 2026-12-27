// Landmark crag / peak overlays (v0.42.0 model overhaul).
//
// world.js raises three deterministic heightfield peaks (spire / massif / mesa)
// every LANDMARK_SPACING units. Those cones are smooth and banded, so this
// module drops authored, faceted rock geometry over each active landmark apex:
//   - Spire:  jagged twin pinnacle / needle with ledge shelves
//   - Massif: broken asymmetric crag stack with overhang and rock spurs
//   - Mesa:   stepped flat-topped butte with strata terraces
// The rock language follows the leading valley region at each landmark (mossy
// karst, crystal mauve basalt columns, autumn ochre fins, wetland slumped
// banks). Geometry is merged into ONE mesh (one draw call) for the nearest few
// landmarks around the ship and rebuilt deterministically as the ship streams
// along z. Discovery / gameplay / minimap logic stays in world.js + gameplay.js.

const TAU = Math.PI * 2;

const REGION_ROCK = [
  { // moss — rounded mossy karst
    dark: [0.30, 0.30, 0.26], mid: [0.49, 0.47, 0.39], light: [0.69, 0.64, 0.51],
    accent: [0.42, 0.47, 0.30], moss: [0.38, 0.50, 0.27], mossDark: [0.21, 0.31, 0.22],
    ink: [0.16, 0.13, 0.12], band: 0.42, soft: 0.9, mossAmt: 1.0, style: "karst",
  },
  { // crystal — sharp mauve basalt columns / geode shards
    dark: [0.20, 0.17, 0.25], mid: [0.36, 0.30, 0.42], light: [0.56, 0.48, 0.63],
    accent: [0.45, 0.35, 0.55], moss: [0.33, 0.44, 0.38], mossDark: [0.19, 0.27, 0.26],
    ink: [0.13, 0.10, 0.16], band: 0.55, soft: 0.45, mossAmt: 0.45, style: "basalt",
  },
  { // autumn — ochre sandstone fins
    dark: [0.34, 0.21, 0.15], mid: [0.63, 0.39, 0.23], light: [0.84, 0.60, 0.36],
    accent: [0.72, 0.33, 0.19], moss: [0.52, 0.51, 0.25], mossDark: [0.32, 0.33, 0.17],
    ink: [0.18, 0.11, 0.08], band: 0.62, soft: 0.35, mossAmt: 0.55, style: "fins",
  },
  { // wetland — dark slumped banks
    dark: [0.12, 0.15, 0.15], mid: [0.23, 0.28, 0.27], light: [0.38, 0.43, 0.38],
    accent: [0.22, 0.30, 0.29], moss: [0.29, 0.41, 0.28], mossDark: [0.15, 0.23, 0.20],
    ink: [0.07, 0.09, 0.09], band: 0.36, soft: 1.25, mossAmt: 0.9, style: "slump",
  },
];

function mix3(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function smooth(a, b, x) { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }

export function createLandmarks(THREE, deps) {
  "use strict";
  const world = deps.world;
  const cfg = deps || {};
  const group = new THREE.Group();
  group.name = "landmarks";

  const fogNear = { value: 48 };
  const fogFar = { value: 300 };
  const sun = cfg.sun ? cfg.sun : new THREE.Vector3(-0.38, 0.82, 0.42).normalize();
  const ambient = { value: new THREE.Vector3(1, 1, 1) };

  const VERT = `
    attribute vec3 color;
    attribute float aInk;
    uniform vec3 uSunWorld;
    varying vec3 vColor;
    varying float vInk;
    varying vec3 vNormalV;
    varying vec3 vViewDir;
    varying float vFogDepth;
    varying float vWorldY;
    void main() {
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vec4 mv = viewMatrix * worldPos;
      vFogDepth = -mv.z;
      vNormalV = normalize(normalMatrix * normal);
      vViewDir = normalize(-mv.xyz);
      vColor = color;
      vInk = aInk;
      vWorldY = worldPos.y;
      gl_Position = projectionMatrix * mv;
    }
  `;
  const FRAG = `
    uniform vec3 uSun;
    uniform vec3 uInk;
    uniform vec3 uHaze;
    uniform float uFogNear;
    uniform float uFogFar;
    uniform vec3 uAmbient;
    uniform vec3 uRim;
    varying vec3 vColor;
    varying float vInk;
    varying vec3 vNormalV;
    varying vec3 vViewDir;
    varying float vFogDepth;
    varying float vWorldY;
    void main() {
      float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
      if (vInk > 0.5) {
        gl_FragColor = vec4(mix(uInk, uHaze, fog), 1.0);
        return;
      }
      float ndl = dot(normalize(vNormalV), normalize(uSun));
      float b = ndl * 0.5 + 0.5;
      // Painterly 4-band lithograph lighting (matches structures).
      float t1 = smoothstep(0.34, 0.42, b);
      float t2 = smoothstep(0.54, 0.62, b);
      float t3 = smoothstep(0.76, 0.84, b);
      vec3 base = vColor;
      // Strata lines in world space: irregular horizontal bedding bands.
      float wob = sin(vWorldY * 0.11 + base.r * 17.0) * 0.55 + sin(vWorldY * 0.37 + base.g * 11.0) * 0.2;
      float bed = sin((vWorldY + wob) * 1.35);
      base *= 0.90 + 0.13 * smoothstep(-0.25, 0.35, bed);
      vec3 col = mix(base * vec3(0.50, 0.56, 0.60), base * 0.94, t1);
      col = mix(col, base * 1.12 + vec3(0.03, 0.024, 0.01), t2);
      col = mix(col, base * 1.24 + vec3(0.08, 0.06, 0.03), t3);
      float face = clamp(dot(normalize(vNormalV), normalize(vViewDir)), 0.0, 1.0);
      float rim = pow(1.0 - face, 2.2);
      col = mix(col, uRim, rim * 0.28 * smoothstep(-0.15, 0.7, ndl + 0.25));
      col *= uAmbient;
      col = mix(col, uHaze, fog);
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSun: { value: sun.clone() },
      uInk: { value: new THREE.Color(0x241b18) },
      uHaze: { value: new THREE.Color(0xe9c9a0) },
      uRim: { value: new THREE.Color(0xffe8bc) },
      uFogNear: fogNear,
      uFogFar: fogFar,
      uAmbient: ambient,
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });

  // ---------- Geometry accumulator (flat-shaded, vertex-coloured, 1 call) ----------
  function makeBuilder() {
    const pos = [];
    const nor = [];
    const col = [];
    const ink = [];
    let triCount = 0;

    // Flat-shaded triangle with automatic outward orientation relative to an
    // interior reference point `ctr`, optional inverted-hull ink shell.
    function pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, ca, cb, cc, ctr, inkTh) {
      let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (ctr) {
        const mx = (ax + bx + cx) / 3 - ctr[0];
        const my = (ay + by + cy) / 3 - ctr[1];
        const mz = (az + bz + cz) / 3 - ctr[2];
        if (nx * mx + ny * my + nz * mz < 0) {
          let t = bx; bx = cx; cx = t;
          t = by; by = cy; cy = t;
          t = bz; bz = cz; cz = t;
          const tc = cb; cb = cc; cc = tc;
          nx = -nx; ny = -ny; nz = -nz;
        }
      }
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= len; ny /= len; nz /= len;
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      col.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
      ink.push(0, 0, 0);
      triCount++;
      if (inkTh > 0) {
        // Inverted hull: reversed winding pushed out along the outward normal.
        pos.push(ax + nx * inkTh, ay + ny * inkTh, az + nz * inkTh,
                 cx + nx * inkTh, cy + ny * inkTh, cz + nz * inkTh,
                 bx + nx * inkTh, by + ny * inkTh, bz + nz * inkTh);
        nor.push(-nx, -ny, -nz, -nx, -ny, -nz, -nx, -ny, -nz);
        col.push(0, 0, 0, 0, 0, 0, 0, 0, 0);
        ink.push(1, 1, 1);
      }
    }

    function geo() {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute("aInk", new THREE.Float32BufferAttribute(ink, 1));
      g.computeBoundingSphere();
      return g;
    }
    return { pos, nor, col, ink, pushTri, geo, get tris() { return triCount; } };
  }

  // ---------- Deterministic hash for per-landmark detail ----------
  function h01(i, salt) {
    const v = Math.sin(i * 12.9898 + salt * 78.233 + world.seed * 0.731) * 43758.5453;
    return v - Math.floor(v);
  }

  // Rock colour from height fraction, angle, palette and moss preference.
  function rockColor(pal, yFrac, ang, seed, mossTop, accentK) {
    const band = 0.5 + 0.5 * Math.sin(yFrac * 19.0 + Math.sin(ang * 2.0 + seed) * 1.5 + seed * 3.1);
    let c = mix3(pal.dark, pal.mid, 0.25 + yFrac * 0.55);
    c = mix3(c, pal.light, smooth(0.3, 0.95, band) * 0.72 * pal.band + yFrac * 0.1);
    c = c.map((v) => v * (0.86 + 0.2 * band));
    if (accentK > 0) c = mix3(c, pal.accent, accentK * (0.25 + 0.5 * band));
    if (mossTop > 0) {
      // Moss takes over the tops and streaks down cracks.
      const m = clamp01(mossTop) * pal.mossAmt;
      const mc = mix3(pal.mossDark, pal.moss, 0.35 + 0.5 * band);
      c = mix3(c, mc, m);
    }
    // Subtle per-face value jitter for gouache facet variety.
    const j = 0.92 + 0.16 * h01(Math.floor(ang * 4.0) + seed * 7.0, yFrac * 9.0);
    return [c[0] * j, c[1] * j, c[2] * j];
  }

  // Generic lofted rock: rings from base to top. Options:
  //   x0,z0 offset base; cx,cz drift at top; r0,r1 radii; y0,y1 heights;
  //   segs, rings; skew; bulge; sharp (pointed cap); flatTop; capH;
  //   cleft {ang, depth, width}; jitter; squashX/squashZ; rot;
  //   mossFrom (t where moss starts), mossCap, accentFrom, accentK, inkTh
  function addLoft(B, pal, o, seed) {
    const segs = o.segs || 8;
    const rings = o.rings || 6;
    const y0 = o.y0, y1 = o.y1;
    const r0 = o.r0, r1 = o.r1;
    const rot = o.rot || 0;
    const squashX = o.squashX === undefined ? 1 : o.squashX;
    const squashZ = o.squashZ === undefined ? 1 : o.squashZ;
    const jitter = o.jitter === undefined ? 0.16 : o.jitter;
    const bulge = o.bulge || 0;
    const skewX = o.skewX || 0, skewZ = o.skewZ || 0;
    const mossFrom = o.mossFrom === undefined ? 0.82 : o.mossFrom;
    const accentFrom = o.accentFrom === undefined ? 2 : o.accentFrom;
    const accentK = o.accentK || 0;
    const inkTh = o.inkTh === undefined ? 0.14 : o.inkTh;
    const ringPts = [];
    for (let i = 0; i < rings; i++) {
      const t = i / (rings - 1);
      // Taper: gentle then fast for sharp needles, stepped-ish for soft rock.
      const shape = Math.pow(t, o.taperPow === undefined ? 0.9 : o.taperPow);
      let r = r0 + (r1 - r0) * shape;
      r *= 1 + bulge * Math.sin(Math.PI * clamp01(t * 1.02));
      if (o.soft > 1.01) r *= 1 + (o.soft - 1) * 0.2 * Math.sin(t * Math.PI);
      const y = y0 + (y1 - y0) * t;
      const cx = (o.x0 || 0) + skewX * t + (o.wobble || 0) * Math.sin(t * 5.0 + seed);
      const cz = (o.z0 || 0) + skewZ * t + (o.wobble || 0) * 0.7 * Math.cos(t * 4.2 + seed * 1.7);
      const pts = [];
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * TAU + rot;
        const ca = Math.cos(a), sa = Math.sin(a);
        let rr = r * (1 + jitter * Math.sin(a * 3.0 + seed * 1.9 + t * 2.2) + jitter * 0.6 * Math.sin(a * 5.0 - seed + t * 3.1));
        if (o.cleft) {
          let da = Math.abs(((a - o.cleft.ang + Math.PI * 3) % TAU) - Math.PI);
          rr *= 1 - o.cleft.depth * Math.exp(-(da * da) / (o.cleft.width * o.cleft.width));
        }
        pts.push([cx + ca * rr * squashX, y, cz + sa * rr * squashZ]);
      }
      ringPts.push(pts);
    }
    const topY = y1;
    const topCenter = [ (o.x0 || 0) + skewX + (o.wobble || 0) * Math.sin(5.0 + seed), topY, (o.z0 || 0) + skewZ + (o.wobble || 0) * 0.7 * Math.cos(4.2 + seed * 1.7) ];
    const apex = o.flatTop ? null : [topCenter[0] + (o.tipX || 0), topY + (o.capH || r1 * 1.4), topCenter[2] + (o.tipZ || 0)];
    const ctr = [(o.x0 || 0) + skewX * 0.5, (y0 + y1) * 0.5, (o.z0 || 0) + skewZ * 0.5];

    function colAt(y, a, t, isTop) {
      const yFrac = clamp01((y - y0) / Math.max(0.001, (apex ? apex[1] : y1) - y0));
      const base = rockColor(pal, yFrac, a + seed, seed, isTop ? 1.0 : (t > mossFrom ? (t - mossFrom) / Math.max(0.05, 1 - mossFrom) * 0.85 : 0) + (o.mossTop ? o.mossTop * smooth(mossFrom, 1, t) : 0), t >= accentFrom ? accentK : 0);
      return base;
    }

    // Side quads
    for (let i = 0; i < rings - 1; i++) {
      const t0 = i / (rings - 1), t1 = (i + 1) / (rings - 1);
      for (let j = 0; j < segs; j++) {
        const j2 = (j + 1) % segs;
        const a0 = (j / segs) * TAU, a1 = ((j + 1) / segs) * TAU;
        const p00 = ringPts[i][j], p01 = ringPts[i][j2], p10 = ringPts[i + 1][j], p11 = ringPts[i + 1][j2];
        const c00 = colAt(p00[1], (a0 + a1) * 0.5, t0, false);
        const c10 = colAt(p10[1], (a0 + a1) * 0.5, t1, false);
        B.pushTri(p00[0], p00[1], p00[2], p01[0], p01[1], p01[2], p10[0], p10[1], p10[2], c00, c00, c10, ctr, inkTh);
        B.pushTri(p01[0], p01[1], p01[2], p11[0], p11[1], p11[2], p10[0], p10[1], p10[2], c00, c10, c10, ctr, inkTh);
      }
    }
    // Cap
    const tr = rings - 1;
    for (let j = 0; j < segs; j++) {
      const j2 = (j + 1) % segs;
      const p0 = ringPts[tr][j], p1 = ringPts[tr][j2];
      if (apex) {
        const a0 = (j / segs) * TAU, a1 = ((j + 1) / segs) * TAU;
        const ct = colAt(topY, (a0 + a1) * 0.5, 1, true);
        const ca = colAt(apex[1], (a0 + a1) * 0.5, 1, true);
        B.pushTri(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], apex[0], apex[1], apex[2], ct, ct, ca, ctr, inkTh);
      } else {
        const ct = colAt(topY, (j + 0.5) / segs * TAU, 1, true);
        B.pushTri(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], topCenter[0], topY + (o.capH || 0), topCenter[2], ct, ct, ct, ctr, inkTh);
      }
    }
    return { topCenter, apex };
  }

  // Hexagonal basalt column / geode shard.
  function addColumn(B, pal, x, z, y0, y1, r, tiltX, tiltZ, seed, inkTh) {
    const segs = 6;
    const rings = 3;
    const pts = [];
    for (let i = 0; i < rings; i++) {
      const t = i / (rings - 1);
      const rr = r * (1 - 0.18 * t) * (1 + 0.1 * Math.sin(i * 2.1 + seed));
      const ptsR = [];
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * TAU + seed;
        ptsR.push([x + Math.cos(a) * rr + tiltX * t, y0 + (y1 - y0) * t, z + Math.sin(a) * rr + tiltZ * t]);
      }
      pts.push(ptsR);
    }
    const top = [x + tiltX, y1 + r * 0.3, z + tiltZ];
    const cTop = rockColor(pal, 1, seed, seed, 0.15, 1.0);
    const ctrC = [x + tiltX * 0.5, (y0 + y1) * 0.5, z + tiltZ * 0.5];
    for (let i = 0; i < rings - 1; i++) {
      const t0 = i / (rings - 1), t1 = (i + 1) / (rings - 1);
      for (let j = 0; j < segs; j++) {
        const j2 = (j + 1) % segs;
        const p00 = pts[i][j], p01 = pts[i][j2], p10 = pts[i + 1][j], p11 = pts[i + 1][j2];
        const c0 = rockColor(pal, 0.2 + t0 * 0.7, j + seed, seed, 0.1 * t0, 1.0);
        const c1 = rockColor(pal, 0.2 + t1 * 0.7, j + seed, seed, 0.1 * t1, 1.0);
        B.pushTri(p00[0], p00[1], p00[2], p01[0], p01[1], p01[2], p10[0], p10[1], p10[2], c0, c0, c1, ctrC, inkTh);
        B.pushTri(p01[0], p01[1], p01[2], p11[0], p11[1], p11[2], p10[0], p10[1], p10[2], c0, c1, c1, ctrC, inkTh);
      }
    }
    for (let j = 0; j < segs; j++) {
      const j2 = (j + 1) % segs;
      const p0 = pts[rings - 1][j], p1 = pts[rings - 1][j2];
      B.pushTri(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], top[0], top[1], top[2], cTop, cTop, cTop, ctrC, inkTh);
      // Angled roof facet for a broken basalt top.
      if (j % 2 === 0) B.pushTri(p0[0], p0[1], p0[2], top[0], top[1], top[2], pts[rings - 2][j][0], pts[rings - 2][j][1] + 0.2, pts[rings - 2][j][2], cTop, cTop, cTop, ctrC, inkTh);
    }
  }

  // Small moss / shrub clump sitting on a ledge top.
  function addShrub(B, pal, x, y, z, size, seed, inkTh) {
    const n = 5;
    const top = [x, y + size * 0.95, z];
    const ring = [];
    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU + seed;
      const rr = size * (0.75 + 0.35 * Math.sin(j * 3.3 + seed * 2.0));
      ring.push([x + Math.cos(a) * rr, y, z + Math.sin(a) * rr]);
    }
    const cTop = mix3(pal.mossDark, pal.moss, 0.72);
    const cBase = mix3(pal.mossDark, pal.mid, 0.25);
    const ctrS = [x, y + size * 0.25, z];
    for (let j = 0; j < n; j++) {
      const p0 = ring[j], p1 = ring[(j + 1) % n];
      B.pushTri(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], top[0], top[1], top[2], cBase, cBase, cTop, ctrS, inkTh * 0.7);
    }
  }

  // Flat mossy ledge shelf jutting out from a crag.
  function addLedge(B, pal, x, y, z, r, th, seed, moss) {
    addLoft(B, pal, {
      x0: x, z0: z, cx: x, cz: z, y0: y - th, y1: y, r0: r * 0.7, r1: r, segs: 7, rings: 2,
      jitter: 0.24, soft: 1.0, mossFrom: 0.4, mossTop: moss, accentFrom: 2, inkTh: 0.11,
    }, seed);
  }

  // ---------- Archetype builders (local offsets from landmark apex) ----------
  function buildSpire(B, lp, pal, apexY) {
    const H = lp.height, R = lp.radius * 0.9;
    const baseY = apexY - H * 0.95;
    const s = lp.index * 0.37;
    const style = pal.style;
    const side = lp.side > 0 ? 1 : -1;
    // Wide base mound skirt hiding the heightfield cone's foot.
    addLoft(B, pal, {
      y0: baseY, y1: apexY - H * 0.44, r0: R * (style === "slump" ? 1.12 : 0.96), r1: R * 0.58,
      segs: 9, rings: 4, jitter: 0.22, bulge: 0.1, soft: pal.soft, mossFrom: 0.5,
      mossTop: 0.6, inkTh: 0.16,
    }, s + 1);
    // Main jagged needle: slim, leaning, with a sharp overhanging tip.
    addLoft(B, pal, {
      x0: -0.14 * R * side, z0: 0.02 * R, skewX: 0.3 * R * side, skewZ: 0.08 * R,
      y0: apexY - H * 0.62, y1: apexY + H * 0.16, r0: R * 0.4, r1: R * 0.085,
      segs: 7, rings: 7, jitter: 0.3, bulge: 0.07, taperPow: 0.72,
      capH: H * 0.11, tipX: -0.14 * R * side, tipZ: 0.06 * R, mossFrom: 0.84, mossTop: 0.4,
      accentFrom: style === "basalt" ? 0.2 : 2, accentK: style === "basalt" ? 0.55 : 0, inkTh: 0.15,
    }, s + 2);
    // Twin pinnacle: clearly separated, shorter, leaning away from the main.
    const twinX = 0.5 * R * side;
    addLoft(B, pal, {
      x0: twinX, z0: 0.12 * R, skewX: 0.24 * R * side, skewZ: 0.12 * R,
      y0: apexY - H * 0.38, y1: apexY + H * 0.075, r0: R * 0.3, r1: R * 0.065,
      segs: 6, rings: 6, jitter: 0.3, bulge: 0.05, taperPow: 0.74,
      capH: H * 0.085, tipX: 0.1 * R * side, mossFrom: 0.82, mossTop: 0.45,
      accentFrom: style === "basalt" ? 0.25 : 2, accentK: style === "basalt" ? 0.5 : 0, inkTh: 0.13,
    }, s + 3);
    // Small third spike / broken shard on the opposite shoulder.
    addLoft(B, pal, {
      x0: -0.44 * R * side, z0: -0.2 * R, skewX: -0.12 * R * side, skewZ: -0.05 * R,
      y0: apexY - H * 0.24, y1: apexY + H * 0.01, r0: R * 0.2, r1: R * 0.05,
      segs: 5, rings: 4, jitter: 0.3, taperPow: 0.8, capH: H * 0.05, tipX: -0.05 * R * side,
      mossFrom: 0.86, accentFrom: 2, inkTh: 0.11,
    }, s + 9);
    // Ledge shelves at staggered heights on the flanks (clearly protruding).
    addLedge(B, pal, -0.42 * R * side, apexY - H * 0.13, -0.3 * R, R * 0.42, 1.15, s + 4, 0.85);
    addLedge(B, pal, 0.42 * R * side, apexY + H * 0.025, 0.3 * R, R * 0.34, 0.95, s + 5, 0.9);
    addLedge(B, pal, -0.16 * R * side, apexY - H * 0.28, 0.58 * R, R * 0.38, 1.25, s + 6, 0.7);
    // Shrubs on shelves.
    addShrub(B, pal, -0.52 * R * side, apexY - H * 0.13 + 0.05, -0.28 * R, R * 0.14, s + 7, 0.1);
    addShrub(B, pal, 0.5 * R * side, apexY + H * 0.025 + 0.05, 0.32 * R, R * 0.11, s + 8, 0.1);
    // Region rock language accents.
    if (style === "basalt" || style === "fins") {
      const n = style === "basalt" ? 6 : 3;
      for (let k = 0; k < n; k++) {
        const a = s + k * 1.37 + 0.4;
        const rr = R * (0.42 + 0.22 * h01(lp.index, k + 11));
        const px = Math.cos(a) * rr, pz = Math.sin(a) * rr;
        const top = apexY - H * (0.12 + 0.26 * h01(lp.index, k + 21));
        if (style === "basalt") {
          addColumn(B, pal, px, pz, apexY - H * 0.45, top, R * (0.09 + 0.05 * h01(lp.index, k + 31)), Math.cos(a) * 0.6, Math.sin(a) * 0.6, s + k, 0.11);
        } else {
          addLoft(B, pal, {
            x0: px, z0: pz, skewX: 0, skewZ: 0, y0: apexY - H * 0.4, y1: top,
            r0: R * 0.18, r1: R * 0.05, segs: 5, rings: 3, jitter: 0.1, squashX: 1.7, squashZ: 0.34,
            rot: a, mossFrom: 0.9, accentFrom: 0, accentK: 0.35, inkTh: 0.09,
          }, s + 13 + k);
        }
      }
    }
    if (style === "slump") {
      // Low slumped shoulders on both sides.
      addLoft(B, pal, {
        x0: -0.5 * R, z0: -0.4 * R, y0: apexY - H * 0.55, y1: apexY - H * 0.16, r0: R * 0.42, r1: R * 0.3,
        segs: 8, rings: 3, jitter: 0.2, soft: 1.4, mossFrom: 0.5, mossTop: 0.8, inkTh: 0.12,
      }, s + 24);
    }
    return { topY: apexY + H * 0.24, topX: 0, topZ: 0 };
  }

  function buildMassif(B, lp, pal, apexY) {
    const H = lp.height, R = lp.radius * 0.86;
    const baseY = apexY - H * 0.95;
    const s = lp.index * 0.53;
    const style = pal.style;
    const side = lp.side > 0 ? 1 : -1;
    // Broad talus mound blending into the terrain cone.
    addLoft(B, pal, {
      y0: baseY, y1: apexY - H * 0.4, r0: R * 1.02, r1: R * 0.7,
      segs: 11, rings: 4, jitter: 0.24, bulge: 0.12, soft: pal.soft, mossFrom: 0.5, mossTop: 0.6, inkTh: 0.18,
    }, s + 1);
    // Main asymmetric crag stack: stepped shoulders, modest overhang, broken top.
    const topMain = addLoft(B, pal, {
      x0: -0.06 * R, z0: 0.04 * R, skewX: 0.22 * R * side, skewZ: 0.08 * R,
      y0: apexY - H * 0.58, y1: apexY + H * 0.13, r0: R * 0.66, r1: R * 0.3,
      segs: 10, rings: 7, jitter: 0.28, bulge: 0.14,
      flatTop: true, capH: H * 0.055, mossFrom: 0.78, mossTop: 0.5,
      accentFrom: style === "basalt" ? 0.2 : 2, accentK: style === "basalt" ? 0.5 : 0, inkTh: 0.17,
    }, s + 2);
    // Overhanging cap slab shifted sideways for a broken silhouette.
    addLoft(B, pal, {
      x0: 0.2 * R * side, z0: -0.1 * R,
      y0: apexY + H * 0.035, y1: apexY + H * 0.155, r0: R * 0.36, r1: R * 0.25,
      segs: 8, rings: 3, jitter: 0.26, bulge: 0.16, flatTop: true,
      mossFrom: 0.4, mossTop: 0.9, inkTh: 0.15,
    }, s + 3);
    // Secondary broken shoulder block on the other flank.
    addLoft(B, pal, {
      x0: -0.46 * R * side, z0: 0.2 * R, skewX: -0.1 * R,
      y0: apexY - H * 0.42, y1: apexY + H * 0.02, r0: R * 0.4, r1: R * 0.18,
      segs: 8, rings: 4, jitter: 0.28, bulge: 0.1, flatTop: true, capH: H * 0.03,
      mossFrom: 0.65, mossTop: 0.8, inkTh: 0.14,
    }, s + 4);
    // Root rock spurs fanning down the slope (clearly protruding buttresses).
    for (let k = 0; k < 5; k++) {
      const a = s + k * 1.26 + 0.35;
      const ca = Math.cos(a), sa = Math.sin(a);
      addLoft(B, pal, {
        x0: ca * R * 0.48, z0: sa * R * 0.48, skewX: ca * R * 0.62, skewZ: sa * R * 0.62,
        y0: apexY - H * 0.88, y1: apexY - H * 0.36, r0: R * 0.34, r1: R * 0.2,
        segs: 6, rings: 3, jitter: 0.24, taperPow: 1.5,
        mossFrom: 0.5, mossTop: 0.6, inkTh: 0.12,
      }, s + 10 + k);
      addShrub(B, pal, ca * R * 1.02, apexY - H * 0.46, sa * R * 1.02, R * 0.085 + 0.5, s + 20 + k, 0.1);
    }
    addLedge(B, pal, 0.42 * R * side, apexY - H * 0.16, 0.3 * R, R * 0.3, 1.2, s + 5, 0.85);
    addLedge(B, pal, -0.36 * R * side, apexY - H * 0.06, -0.34 * R, R * 0.24, 1.0, s + 8, 0.8);
    addShrub(B, pal, 0.36 * R * side, apexY + H * 0.155, -0.06 * R, R * 0.11, s + 6, 0.12);
    addShrub(B, pal, -0.3 * R, apexY + H * 0.05, 0.26 * R, R * 0.09, s + 7, 0.1);
    // Region accents: basalt columns or sandstone fins along the flanks.
    if (style === "basalt") {
      for (let k = 0; k < 5; k++) {
        const a = s * 1.3 + k * 1.21;
        const rr = R * (0.66 + 0.16 * h01(lp.index, 40 + k));
        addColumn(B, pal, Math.cos(a) * rr, Math.sin(a) * rr, apexY - H * 0.5, apexY - H * (0.02 + 0.2 * h01(lp.index, 50 + k)), R * 0.1, Math.cos(a) * 0.8, Math.sin(a) * 0.8, s + k, 0.12);
      }
    } else if (style === "fins") {
      for (let k = 0; k < 3; k++) {
        const a = s + k * 1.9 + 0.8;
        const rr = R * 0.62;
        addLoft(B, pal, {
          x0: Math.cos(a) * rr, z0: Math.sin(a) * rr, skewX: Math.cos(a) * R * 0.2, skewZ: Math.sin(a) * R * 0.2,
          y0: apexY - H * 0.5, y1: apexY - H * 0.04, r0: R * 0.22, r1: R * 0.07,
          segs: 5, rings: 4, jitter: 0.12, squashX: 1.9, squashZ: 0.3, rot: a + Math.PI / 2,
          mossFrom: 0.9, accentFrom: 0, accentK: 0.4, inkTh: 0.11,
        }, s + 30 + k);
      }
    }
    return { topY: topMain.topCenter[1] + H * 0.14, topX: topMain.topCenter[0], topZ: topMain.topCenter[2] };
  }

  function buildMesa(B, lp, pal, apexY) {
    const H = lp.height, R = lp.radius * 0.8;
    const baseY = apexY - H * 0.95;
    const s = lp.index * 0.71;
    const style = pal.style;
    const cleftAng = s + 0.7;
    // Tier 1: steep stepped base terrace with a vertical cleft.
    addLoft(B, pal, {
      y0: baseY, y1: apexY - H * 0.26, r0: R * 1.0, r1: R * 0.84,
      segs: 14, rings: 4, jitter: 0.2, bulge: 0.07, soft: pal.soft,
      flatTop: true, mossFrom: 0.74, mossTop: 0.7,
      cleft: { ang: cleftAng, depth: 0.42, width: 0.34 }, inkTh: 0.18,
    }, s + 1);
    // Tier 2: middle terrace, narrower ledge.
    addLoft(B, pal, {
      x0: -0.05 * R, z0: 0.04 * R, y0: apexY - H * 0.26, y1: apexY + H * 0.05,
      r0: R * 0.66, r1: R * 0.56, segs: 13, rings: 4, jitter: 0.22, bulge: 0.08,
      flatTop: true, mossFrom: 0.45, mossTop: 0.9,
      cleft: { ang: cleftAng + 0.08, depth: 0.34, width: 0.36 }, inkTh: 0.15,
    }, s + 2);
    // Tier 3: tall cap butte, flat top with broken rim blocks.
    addLoft(B, pal, {
      x0: 0.04 * R, z0: -0.04 * R, y0: apexY + H * 0.05, y1: apexY + H * 0.27,
      r0: R * 0.42, r1: R * 0.34, segs: 12, rings: 3, jitter: 0.18, bulge: 0.05,
      flatTop: true, mossFrom: 0.78, mossTop: 0.8,
      cleft: { ang: cleftAng, depth: 0.22, width: 0.4 }, inkTh: 0.15,
    }, s + 3);
    // Rim shards / fallen blocks around terraces.
    for (let k = 0; k < 4; k++) {
      const a = s + k * 1.6 + 0.3;
      const rr = R * (0.7 + 0.1 * h01(lp.index, 60 + k));
      const ty = apexY + H * (0.0 + 0.02 * h01(lp.index, 70 + k));
      B; // (mesa blocks are added as small lofts below)
      addLoft(B, pal, {
        x0: Math.cos(a) * rr, z0: Math.sin(a) * rr, y0: ty, y1: ty + 2.4 + h01(lp.index, k) * 2.6,
        r0: 1.6 + h01(lp.index, 80 + k) * 1.2, r1: 1.1, segs: 5, rings: 2, jitter: 0.2,
        flatTop: true, mossFrom: 0.7, mossTop: 0.8, inkTh: 0.11,
      }, s + 10 + k);
    }
    // Ledge shelves and shrubs.
    addLedge(B, pal, 0.62 * R * (lp.side > 0 ? 1 : -1), apexY - H * 0.04, -0.4 * R, R * 0.24, 1.0, s + 4, 0.9);
    addShrub(B, pal, 0.14 * R, apexY + H * 0.27, 0.1 * R, R * 0.085, s + 5, 0.12);
    addShrub(B, pal, -0.2 * R, apexY + H * 0.05, 0.16 * R, R * 0.08, s + 6, 0.1);
    // Region accents.
    if (style === "basalt") {
      for (let k = 0; k < 6; k++) {
        const a = s + k * 1.05 + 0.2;
        const rr = R * (0.86 + 0.08 * h01(lp.index, 90 + k));
        const top = apexY - H * (0.04 + 0.24 * h01(lp.index, 100 + k));
        addColumn(B, pal, Math.cos(a) * rr, Math.sin(a) * rr, apexY - H * 0.72, top, R * 0.085, Math.cos(a) * 0.7, Math.sin(a) * 0.7, s + k, 0.12);
      }
    } else if (style === "fins") {
      for (let k = 0; k < 3; k++) {
        const a = s + k * 2.05 + 0.5;
        addLoft(B, pal, {
          x0: Math.cos(a) * R * 0.78, z0: Math.sin(a) * R * 0.78, y0: apexY - H * 0.6, y1: apexY - H * 0.14,
          r0: R * 0.2, r1: R * 0.06, segs: 5, rings: 3, jitter: 0.1, squashX: 1.8, squashZ: 0.28,
          rot: a, flatTop: true, mossFrom: 0.9, accentFrom: 0, accentK: 0.35, inkTh: 0.1,
        }, s + 30 + k);
      }
    }
    return { topY: apexY + H * 0.27, topX: 0.04 * R, topZ: -0.04 * R };
  }

  function buildForLandmark(lp, builder) {
    const apexY = world.terrainHeight(lp.x, lp.z);
    const regIdx = typeof world.regionIndexAt === "function" ? world.regionIndexAt(lp.z) : 0;
    const pal = REGION_ROCK[((regIdx % 4) + 4) % 4];
    const B = makeBuilder();
    let top;
    // Local coordinates relative to the landmark base; translate into world.
    const baseShift = 0;
    if (lp.kind === 0) top = buildSpire(B, lp, pal, apexY);
    else if (lp.kind === 1) top = buildMassif(B, lp, pal, apexY);
    else top = buildMesa(B, lp, pal, apexY);
    // Shift all accumulated vertices to the landmark's world x/z.
    const p = B.pos;
    for (let i = 0; i < p.length; i += 3) {
      p[i] += lp.x;
      p[i + 2] += lp.z;
    }
    const g = B.geo();
    // Store the apex anchor for debug/tests.
    g.userData.landmark = {
      id: lp.id, kind: lp.kind, kindName: lp.kindName, x: lp.x, z: lp.z,
      apexY, topY: apexY + (lp.kind === 0 ? lp.height * 0.27 : lp.kind === 1 ? lp.height * 0.155 : lp.height * 0.27),
      region: regIdx, tris: B.tris,
    };
    return g;
  }

  let mesh = null;
  let lastZ = 1e9;
  let active = [];
  let tris = 0;

  function rebuild(shipZ) {
    lastZ = shipZ;
    // Re-score: the v0.42 crag overlays read as floating origami slabs above
    // the heightfield peaks, so they are disabled until a ground-integrated
    // rock pass lands. Keep the module/API for that follow-up.
    active = [];
    tris = 0;
    if (mesh) mesh.visible = false;
    return;
    const lms = world.landmarks(shipZ, cfg.radius || 420);
    lms.sort((a, b) => Math.abs(a.z - shipZ) - Math.abs(b.z - shipZ));
    const kept = lms.slice(0, Math.max(3, cfg.maxActive || 5));
    // Merge all active landmark builders into a single non-indexed buffer.
    const posAll = [];
    const norAll = [];
    const colAll = [];
    const inkAll = [];
    active = [];
    for (let i = 0; i < kept.length; i++) {
      const lp = kept[i];
      // The mesa heightfield already reads cleanly; its extra crag shards
      // appeared as floating slabs above the canyon rim from spawn, so only
      // spire and massif get authored crag overlays.
      if (lp.kind === 2) continue;
      const g = buildForLandmark(lp, null);
      const pa = g.attributes.position.array;
      const apexY = world.terrainHeight(lp.x, lp.z);
      // Keep the rock shelf as a cap rather than a tall stacked tower.
      for (let k = 1; k < pa.length; k += 3) {
        if (pa[k] > apexY) pa[k] = apexY + (pa[k] - apexY) * 0.58;
      }
      for (let k = 0; k < pa.length; k++) posAll.push(pa[k]);
      const na = g.attributes.normal.array;
      for (let k = 0; k < na.length; k++) norAll.push(na[k]);
      const ca = g.attributes.color.array;
      for (let k = 0; k < ca.length; k++) colAll.push(ca[k]);
      const ia = g.attributes.aInk.array;
      for (let k = 0; k < ia.length; k++) inkAll.push(ia[k]);
      active.push(g.userData.landmark);
      g.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute("position", new THREE.Float32BufferAttribute(posAll, 3));
    merged.setAttribute("normal", new THREE.Float32BufferAttribute(norAll, 3));
    merged.setAttribute("color", new THREE.Float32BufferAttribute(colAll, 3));
    merged.setAttribute("aInk", new THREE.Float32BufferAttribute(inkAll, 1));
    merged.computeBoundingSphere();
    if (mesh) {
      mesh.geometry.dispose();
      mesh.geometry = merged;
    } else {
      mesh = new THREE.Mesh(merged, mat);
      mesh.name = "landmark-crags";
      mesh.frustumCulled = false;
      group.add(mesh);
    }
    tris = posAll.length / 9;
  }

  function update(dt, time, shipX, shipY, shipZ) {
    const z = typeof shipZ === "number" ? shipZ : 0;
    if (Math.abs(z - lastZ) > (cfg.step || 40)) rebuild(z);
    mat.uniforms.uFogNear.value = fogNear.value;
  }

  function reset() {
    lastZ = 1e9;
  }

  function stats() {
    return {
      active: active.length,
      tris,
      drawCalls: mesh ? 1 : 0,
      landmarks: active.map((a) => ({ id: a.id, kind: a.kind, kindName: a.kindName, x: a.x, z: a.z, apexY: a.apexY, topY: a.topY, region: a.region, tris: a.tris })),
    };
  }

  // Build at the starting ship position so the first frame already has crags.
  rebuild(0);

  return { group, update, reset, stats, rebuild, activeLandmarks: () => active };
}

export default createLandmarks;
