// Rich environment V4 helpers: giant engineered fans + living map systems.
//
// Pure geometry/material builders imported only by render/world.js. Nothing
// here owns simulation state: every animated system is driven from World and
// all gameplay entities remain sourced from the Blood packet.
import * as THREE from "../vendor/three.module.js";

const TAU = Math.PI * 2;

// ------------------------------------------------------------------ merged
// Minimal vertex-coloured merge helper for the small prop kits below.
function mergeParts(parts) {
  const pos = [];
  const col = [];
  let hasNormal = true;
  const normals = [];
  for (const part of parts) {
    const src = part.geo;
    const g = src.index ? src.toNonIndexed() : src;
    if (part.matrix) g.applyMatrix4(part.matrix);
    const p = g.attributes.position.array;
    const n = g.attributes.normal ? g.attributes.normal.array : null;
    if (!n) hasNormal = false;
    const c = new THREE.Color(part.color);
    for (let i = 0; i < p.length; i += 3) {
      pos.push(p[i], p[i + 1], p[i + 2]);
      col.push(c.r, c.g, c.b);
      if (n) normals.push(n[i], n[i + 1], n[i + 2]);
      else normals.push(0, 1, 0);
    }
    if (g !== src) g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  if (hasNormal) geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  else geo.computeVertexNormals();
  return geo;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);
function xf(px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _p.set(px, py, pz);
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

// ================================================================ GIANT FANS
// Sculpted swept/airfoil blade: local x 0..1 (hub -> tip), chord in y,
// thickness in z, baked vertex colours for metal/stone body + painted warning
// bands near the tip. 11 span stations x 6-point closed airfoil ring.

// Detailed turbine hub / spinner nacelle. Unit radius ~1 (scaled r*0.2),
// axis along +z, with blade-root sockets, trim ring and glowing spinner boss.

// Engineered turbine shroud: thin outer ring + 4 radial pylon struts + rim
// mounts, lying in the XY plane (same plane as the blades).

// Additive danger disc: outer rim glow + 3 swept trailing arc sectors aligned
// to the blade roots + faint inner swirl. Unit radius 1, XY plane; the
// per-instance matrix rotates with the blade angle and scales by fan radius.
export function makeFanDiscMaterial(theme) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: {
      uColor: { value: new THREE.Color(theme.accent) },
      uColor2: { value: new THREE.Color(theme.accent2) },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vPos;
      varying float vDist;
      void main() {
        vPos = position.xy;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uColor2;
      uniform float uTime;
      varying vec2 vPos;
      varying float vDist;
      float armDelta(float a, float base) {
        return mod(a - base + 3.14159265, 6.2831853) - 3.14159265;
      }
      void main() {
        float r = length(vPos);
        if (r > 1.0) discard;
        float ang = atan(vPos.y, vPos.x);
        float A = 6.2831853 / 3.0;
        float sweep = 0.0;
        for (int i = 0; i < 3; i++) {
          float d = armDelta(ang, float(i) * A);
          float t = clamp(1.0 + d / 1.02, 0.0, 1.0);
          float lead = 1.0 - smoothstep(-0.03, 0.2, d);
          sweep = max(sweep, t * t * (0.28 + 0.72 * lead));
        }
        float radial = smoothstep(0.2, 0.34, r) * (1.0 - smoothstep(0.95, 1.0, r));
        float rim = exp(-pow((r - 0.972) / 0.024, 2.0));
        float inner = exp(-pow((r - 0.3) / 0.02, 2.0)) * 0.45;
        // Counter-rotating inner pulse driven by time (opposite the blades).
        float spinIn = armDelta(ang, -uTime * 1.1) * 3.0;
        float innerArcs = pow(max(0.0, cos(spinIn)), 6.0) * smoothstep(0.12, 0.18, r) * (1.0 - smoothstep(0.36, 0.42, r));
        float fade = smoothstep(42.0, 105.0, vDist) * (1.0 - smoothstep(1350.0, 2300.0, vDist));
        float pulse = 0.84 + 0.16 * sin(uTime * 2.6 + vPos.x * 2.0);
        float aSweep = sweep * radial;
        float alpha = (aSweep * 0.34 + rim * 0.7 + inner * 0.35 + innerArcs * 0.42 + radial * 0.045) * fade * pulse;
        vec3 col = mix(uColor, uColor2, clamp(aSweep * 0.55 + innerArcs * 0.6 + rim * 0.25, 0.0, 1.0));
        gl_FragColor = vec4(col * (1.1 + rim * 0.7), alpha);
      }
    `,
  });
}

// ================================================================== AIRSHIPS


// 4 beacon lights per airship: nose, top, tail, gondola.

// ================================================================ ALPINE KIT
// Gondola cabin: body (tinted per instance), roof, hanger arm, window band.


// Lift pylon: unit-height steel tower with a cross-arm spanning x, braces,
// two pulley blocks and a warning beacon cap. Scaled per placement.
export function makePylonGeometry(theme) {
  const steel = new THREE.Color(0x4d5866);
  const dark = new THREE.Color(0x2c333d);
  const accent = new THREE.Color(theme.accent);
  const parts = [
    { geo: new THREE.BoxGeometry(0.055, 1.0, 0.055), color: steel.getHex(), matrix: xf(0, 0.5, 0) },
    { geo: new THREE.BoxGeometry(1.08, 0.045, 0.06), color: steel.getHex(), matrix: xf(0, 0.95, 0) },
    { geo: new THREE.BoxGeometry(0.36, 0.03, 0.04), color: steel.getHex(), matrix: xf(0.17, 0.86, 0, 0, 0, 0.62) },
    { geo: new THREE.BoxGeometry(0.36, 0.03, 0.04), color: steel.getHex(), matrix: xf(-0.17, 0.86, 0, 0, 0, -0.62) },
    { geo: new THREE.CylinderGeometry(0.03, 0.03, 0.06, 6, 1), color: dark.getHex(), matrix: xf(0.38, 0.975, 0, 0, 0, Math.PI / 2) },
    { geo: new THREE.CylinderGeometry(0.03, 0.03, 0.06, 6, 1), color: dark.getHex(), matrix: xf(-0.38, 0.975, 0, 0, 0, Math.PI / 2) },
    { geo: new THREE.BoxGeometry(0.04, 0.07, 0.04), color: accent.getHex(), matrix: xf(0, 1.035, 0) },
  ];
  const geo = mergeParts(parts);
  geo.computeVertexNormals();
  return geo;
}

// Snow fence panel (3 posts + 3 rails) and a stone cairn.
export function makeAvalancheFenceGeometry() {
  const wood = 0x6b4d31;
  const snow = 0xe9f1fa;
  const parts = [];
  for (const x of [-2.2, 0, 2.2]) {
    parts.push({ geo: new THREE.BoxGeometry(0.28, 3.4, 0.28), color: wood, matrix: xf(x, 1.7, 0) });
  }
  for (const y of [0.9, 1.8, 2.7]) {
    parts.push({ geo: new THREE.BoxGeometry(4.8, 0.34, 0.2), color: y > 2.5 ? snow : wood, matrix: xf(0, y, 0.14) });
  }
  return mergeParts(parts);
}

export function makeCairnGeometry(palette) {
  const rock = new THREE.Color(palette.rock ?? 0x6d6357).multiplyScalar(1.6);
  const dark = new THREE.Color(palette.darkRock ?? 0x4b443c).multiplyScalar(1.6);
  const snow = new THREE.Color(palette.snow ?? 0xf4f8ff);
  const parts = [];
  const stones = [
    [0, 0.55, 0, 1.05, 0.62, 1.0, 0.2],
    [0.14, 1.42, -0.1, 0.8, 0.55, 0.78, 1.3],
    [-0.12, 2.15, 0.08, 0.62, 0.46, 0.6, 2.4],
    [0.05, 2.78, 0.02, 0.42, 0.3, 0.4, 0.8],
  ];
  stones.forEach((s, i) => {
    const c = i === 3 ? snow : i % 2 ? dark : rock;
    parts.push({
      geo: new THREE.IcosahedronGeometry(1, 0),
      color: c.getHex(),
      matrix: xf(s[0], s[1], s[2], 0.3 * i, s[6], 0.22 * i, s[3], s[4], s[5]),
    });
  });
  const geo = mergeParts(parts);
  geo.computeVertexNormals();
  return geo;
}

// Low-poly car/van (forward +z, ground at y=0), vertex-coloured white body
// so per-instance colours tint the paint while glass/roof stay dark.




// Soft V-wake foam decal behind a barge.
export function makeWakeTexture() {
  if (typeof document === "undefined") return null;
  const cv = document.createElement("canvas");
  cv.width = 64;
  cv.height = 128;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, 64, 128);
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "rgba(255,255,255,0.75)");
  g.addColorStop(0.55, "rgba(230,246,255,0.34)");
  g.addColorStop(1, "rgba(220,240,255,0.0)");
  ctx.fillStyle = g;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(32 + s * 3, 2);
    ctx.lineTo(32 + s * 30, 124);
    ctx.lineTo(32 + s * 20, 126);
    ctx.lineTo(32 + s * 1, 16);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = "rgba(240,250,255,0.55)";
  ctx.beginPath();
  ctx.moveTo(28, 2);
  ctx.lineTo(36, 2);
  ctx.lineTo(40, 70);
  ctx.lineTo(24, 70);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Animated holographic billboard shader: nested glyph blocks, scanlines,
// pulsing palette derived procedurally from the instance position so all
// panels share ONE instanced draw call.
export function makeHoloMaterial(theme) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uA: { value: new THREE.Color(theme.holoA) },
      uB: { value: new THREE.Color(theme.holoB) },
      uC: { value: new THREE.Color(theme.holoC) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vDist;
      varying float vPhase;
      void main() {
        vUv = uv;
        vec3 wp = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vPhase = fract(sin(dot(wp.xz, vec2(12.9898, 78.233))) * 43758.5453);
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uA;
      uniform vec3 uB;
      uniform vec3 uC;
      varying vec2 vUv;
      varying float vDist;
      varying float vPhase;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec2 uv = vUv;
        float t = uTime * (0.55 + vPhase * 0.5) + vPhase * 9.0;
        vec2 cell = floor(vec2(uv.x * 5.0, uv.y * 9.0));
        float h = hash(cell + floor(t * 0.35 + cell.y * 0.17));
        float on = step(0.42, h);
        // Sub-cell blocks pulse on a second slower clock.
        float h2 = hash(cell * 1.37 + floor(t * 0.8) + 3.1);
        float bright = mix(0.28, 1.0, on * (0.55 + 0.45 * h2));
        // Horizontal scanline + a single bright refresh bar travelling up.
        float scan = 0.78 + 0.22 * sin(uv.y * 120.0 - uTime * 9.0);
        float bar = exp(-pow((fract(uv.y - uTime * 0.16 + vPhase) - 0.5) / 0.035, 2.0));
        float border = 1.0 - smoothstep(0.0, 0.06, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
        // Big ring emblem drifting across some panels.
        vec2 c = uv - 0.5;
        float ring = exp(-pow((length(c * vec2(1.0, 0.62)) - 0.24) / 0.035, 2.0)) * step(0.55, fract(vPhase * 3.0));
        vec3 colA = mix(uA, uB, hash(cell + 1.7 + floor(t * 0.22)));
        vec3 col = mix(colA, uC, ring * 0.85 + border * 0.45);
        float flick = 0.9 + 0.1 * sin(uTime * 31.0 + vPhase * 40.0 + cell.y);
        float fade = smoothstep(80.0, 260.0, vDist) * (1.0 - smoothstep(1500.0, 2400.0, vDist));
        float alpha = (0.08 + bright * 0.62 + bar * 0.3 + border * 0.4) * flick * fade;
        gl_FragColor = vec4(col * (0.85 + bright * 0.5 + bar * 0.7), alpha);
      }
    `,
  });
}

export function makeHoloBeamMaterial(colorHex) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vDist;
      varying float vPhase;
      void main() {
        vUv = uv;
        vec3 wp = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vPhase = fract(sin(dot(wp.xz, vec2(39.34, 11.17))) * 533.7);
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec2 vUv;
      varying float vDist;
      varying float vPhase;
      void main() {
        float along = pow(1.0 - vUv.y, 2.2);
        float bands = 0.7 + 0.3 * sin(vUv.y * 30.0 - uTime * 3.5 + vPhase * 12.0);
        float edge = 0.65 + 0.35 * sin(vUv.x * 6.2831 + vPhase * 6.0);
        float fade = smoothstep(60.0, 200.0, vDist) * (1.0 - smoothstep(1600.0, 2600.0, vDist));
        float pulse = 0.78 + 0.22 * sin(uTime * 2.2 + vPhase * 9.0);
        gl_FragColor = vec4(uColor * 1.25, along * bands * edge * fade * pulse * 0.5);
      }
    `,
  });
}

// ================================================================ GLACIER KIT
export function makeSnowDevilGeometry() {
  // Unit-height tapered funnel: wide at y=0, narrow top, open ends.
  const geo = new THREE.CylinderGeometry(0.16, 1.0, 1.0, 14, 7, true);
  geo.translate(0, 0.5, 0);
  return geo;
}

export function makeSnowDevilMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vDist;
      varying float vPhase;
      void main() {
        vUv = uv;
        vec3 foot = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vPhase = fract(sin(dot(foot.xz, vec2(12.9898, 78.233))) * 43758.5453);
        vec3 p = position;
        // Helical twist as the funnel rises so the column reads as a vortex.
        float ang = p.y * 3.8 + uTime * (1.3 + vPhase * 0.5) + vPhase * 6.2831;
        float r = length(p.xz);
        float th = atan(p.z, p.x) + ang;
        float sway = sin(uTime * 0.7 + p.y * 3.0 + vPhase * 9.0) * 0.12 * p.y;
        p.x = cos(th) * r + sway;
        p.z = sin(th) * r;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        vDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vDist;
      varying float vPhase;
      void main() {
        float u = vUv.x * 6.2831;
        float v = vUv.y;
        float n1 = sin(u * 5.0 + v * 11.0 - uTime * 1.8 + vPhase * 6.0) * 0.5 + 0.5;
        float n2 = sin(u * 9.0 - v * 7.0 + uTime * 1.3 + vPhase * 2.0) * 0.5 + 0.5;
        float band = smoothstep(0.14, 0.68, n1 * n2 * 1.7);
        float vert = smoothstep(0.0, 0.06, v) * (1.0 - smoothstep(0.82, 1.0, v));
        float fade = smoothstep(24.0, 65.0, vDist) * (1.0 - smoothstep(2000.0, 3000.0, vDist));
        float alpha = clamp((0.2 + band * 0.6) * vert * fade, 0.0, 0.86);
        vec3 col = mix(vec3(0.28, 0.42, 0.64), vec3(0.88, 0.95, 1.0), band);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function makeShardGeometry(palette) {
  const ice = new THREE.Color(palette.ice ?? 0xcfe9f4).multiplyScalar(1.22);
  const white = new THREE.Color(palette.snow ?? 0xf4f8ff);
  const geo = new THREE.OctahedronGeometry(1, 0);
  const p = geo.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    c.copy(ice).lerp(white, y > 0.3 ? 0.45 : 0.1);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.scale(0.42, 1.5, 0.42);
  geo.computeVertexNormals();
  return geo;
}

function crystalPrism(rad, h, sides, baseCol, midCol, tipCol, tipFrac = 0.36) {
  const shaftH = h * (1 - tipFrac);
  const shaft = new THREE.CylinderGeometry(rad * 0.78, rad, shaftH, sides, 1, true);
  shaft.translate(0, shaftH / 2, 0);
  const tip = new THREE.ConeGeometry(rad * 0.78, h * tipFrac, sides, 1, true);
  tip.translate(0, shaftH + (h * tipFrac) / 2, 0);
  const pos = [];
  const colors = [];
  const push = (g) => {
    const gg = g.index ? g.toNonIndexed() : g;
    const p = gg.attributes.position.array;
    const c = new THREE.Color();
    for (let i = 0; i < p.length; i += 3) {
      pos.push(p[i], p[i + 1], p[i + 2]);
      const t = THREE.MathUtils.clamp(p[i + 1] / h, 0, 1);
      if (t < 0.55) c.copy(baseCol).lerp(midCol, t / 0.55);
      else c.copy(midCol).lerp(tipCol, (t - 0.55) / 0.45);
      colors.push(c.r, c.g, c.b);
    }
    if (gg !== g) gg.dispose();
    g.dispose();
  };
  push(shaft);
  push(tip);
  return { pos, colors };
}

// Big serac cluster: 4 tall leaning ice prisms (~70 tris), theme vertex colors.
export function makeSeracGeometry(palette) {
  const ice = new THREE.Color(palette.ice ?? 0xcfe9f4).multiplyScalar(1.25);
  const white = new THREE.Color(palette.snow ?? 0xf4f8ff);
  const blue = new THREE.Color(0x4f9fc9);
  const base = blue.clone().lerp(ice, 0.45);
  const mid = ice.clone();
  const tip = white.clone();
  const prisms = [
    { rad: 0.78, h: 9.6, sides: 6, x: 0, y: 0, z: 0, rz: 0.04, ry: 0 },
    { rad: 0.46, h: 6.2, sides: 5, x: 0.95, y: 0, z: 0.3, rz: -0.32, ry: 0.4 },
    { rad: 0.4, h: 5.0, sides: 5, x: -0.85, y: 0, z: -0.35, rz: 0.36, ry: 1.2 },
    { rad: 0.26, h: 3.4, sides: 5, x: 0.2, y: 0, z: 0.9, rz: 0.2, rx: 0.35 },
  ];
  const pos = [];
  const colors = [];
  for (const pr of prisms) {
    const g = crystalPrism(pr.rad, pr.h, pr.sides, base, mid, tip, 0.32);
    _e.set(pr.rx || 0, pr.ry || 0, pr.rz || 0);
    _q.setFromEuler(_e);
    _m.compose(_p.set(pr.x, pr.y, pr.z), _q, _one);
    for (let i = 0; i < g.pos.length; i += 3) {
      _s.set(g.pos[i], g.pos[i + 1], g.pos[i + 2]).applyMatrix4(_m);
      pos.push(_s.x, _s.y, _s.z);
      colors.push(g.colors[i], g.colors[i + 1], g.colors[i + 2]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

// Low-poly ice arch rib: radius 1, rests on y=0 at x=±1, coloured blue→white
// on upward faces. ~170 tris so a few instances are cheap.
export function makeIceArchGeometry(palette) {
  const segT = 22;
  const segR = 5;
  const ice = new THREE.Color(palette.ice ?? 0xcfe9f4).multiplyScalar(1.22);
  const white = new THREE.Color(palette.snow ?? 0xf4f8ff);
  const deep = new THREE.Color(0x3d7fa8);
  const tube = 0.115;
  const pos = [];
  const colors = [];
  const idx = [];
  const c = new THREE.Color();
  for (let i = 0; i <= segT; i++) {
    const t = i / segT;
    const theta = Math.PI * t;
    const ct = Math.cos(theta), st = Math.sin(theta);
    const rib = 1 + 0.18 * Math.sin(theta * 7 + 1.3) + 0.08 * Math.sin(theta * 15);
    const tr = tube * rib * (0.86 + 0.26 * st);
    for (let j = 0; j <= segR; j++) {
      const phi = (j / segR) * TAU;
      const cp = Math.cos(phi), sp = Math.sin(phi);
      const nx = ct * cp, ny = st * cp;
      pos.push((1 + tr * cp) * ct, (1 + tr * cp) * st, tr * sp * 1.25);
      c.copy(deep).lerp(ice, 0.5 + 0.5 * st);
      if (ny > 0.25) c.lerp(white, Math.min(1, (ny - 0.25) * 1.4) * 0.75);
      if (sp > 0.1) c.lerp(white, 0.35);
      colors.push(c.r, c.g, c.b);
    }
  }
  const row = segR + 1;
  for (let i = 0; i < segT; i++) {
    for (let j = 0; j < segR; j++) {
      const a = i * row + j, b = a + 1, d = a + row, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// Frozen leviathan ribcage: curved pale ribs arching over a half-buried
// spine, with a small frozen-ship hull fragment at the head end. One merged
// vertex-coloured geometry (~1.2k tris).
export function makeRibcageGeometry(palette) {
  const bone = new THREE.Color(0xd9d2c2);
  const frost = new THREE.Color(palette.ice ?? 0xcfe9f4);
  const dark = new THREE.Color(0x3a4654);
  const parts = [];
  const ribs = 8;
  for (let i = 0; i < ribs; i++) {
    const z = -34 + i * 9.4;
    const s = 0.72 + Math.sin((i / (ribs - 1)) * Math.PI) * 0.55;
    // Rib arc: tilted half-torus approximated with a curved tube of boxes? Use
    // tapered torus arc (thin) for a clean bone silhouette.
    const arc = new THREE.TorusGeometry(11.5 * s, 0.95 * s, 4, 12, Math.PI * 1.06);
    parts.push({
      geo: arc,
      color: bone.clone().lerp(frost, 0.22 + 0.1 * (i % 2)).getHex(),
      matrix: xf(0, 1.5, z, 0.1 * Math.sin(i * 1.1), 0, 0.14 * Math.sin(i * 0.9)),
    });
    // Short broken rib stub on the opposite side for a weathered read.
    if (i % 2 === 0) {
      const stub = new THREE.TorusGeometry(9.5 * s, 0.8 * s, 4, 8, Math.PI * 0.5);
      parts.push({
        geo: stub,
        color: bone.clone().lerp(frost, 0.35).getHex(),
        matrix: xf(0, 0.8, z + 1.2, 0, 0, 0.26),
      });
    }
  }
  // Spine ridge, half buried.
  const spine = new THREE.CylinderGeometry(1.9, 2.6, 78, 7, 1);
  parts.push({ geo: spine, color: bone.clone().lerp(dark, 0.35).getHex(), matrix: xf(0, 0.4, 0, Math.PI / 2, 0, 0) });
  // Skull/collar block and a wrecked hull fragment.
  parts.push({ geo: new THREE.IcosahedronGeometry(7.5, 0), color: bone.clone().lerp(frost, 0.3).getHex(), matrix: xf(-1.5, 4.2, 43, 0.4, 0.3, 0.2, 1.25, 0.72, 1.5) });
  parts.push({ geo: new THREE.BoxGeometry(12, 2.2, 18), color: dark.getHex(), matrix: xf(9, 1.4, 46, 0.12, 0.36, 0.3) });
  parts.push({ geo: new THREE.BoxGeometry(1.1, 12, 1.1), color: dark.getHex(), matrix: xf(9, 8, 40, 0.12, 0.36, 0.24) });
  const geo = mergeParts(parts);
  geo.computeVertexNormals();
  return geo;
}

// ============================================================== SPINDRIFT
// Ridge-hugging blowing snow wisps as a single shader Points cloud.
export function makeSpindriftMaterial(colorHex = 0xffffff) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(colorHex) } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aSize;
      uniform float uTime;
      varying float vAlpha;
      void main() {
        float ph = aSeed * 6.2831;
        vec3 p = position;
        float drift = mod(aSeed * 137.0 + uTime * (9.0 + aSeed * 7.0), 120.0) - 60.0;
        p.x += drift;
        p.y += sin(uTime * 1.3 + ph) * 3.5;
        p.z += sin(uTime * 0.8 + ph * 2.0) * 7.0;
        vAlpha = (0.35 + 0.65 * sin(uTime * 1.7 + ph)) * (1.0 - abs(drift) / 60.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(aSize * (320.0 / max(1.0, -mv.z)), 1.0, 96.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.08, length(d)) * max(0.0, vAlpha) * 0.22;
        if (a < 0.008) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
}
