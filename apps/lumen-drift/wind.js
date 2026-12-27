/**
 * wind.js — river wind currents and updrafts for Lumen Drift (WS-7 / LD-004).
 *
 * Visible flowing ribbons stream along the river spine, and flying inside the
 * current boosts the ship's speed and gently lifts it. Everything is derived
 * from world.js: the river centre line comes from `canyonCenter`, terrain
 * clearance from `terrainHeight`, and ribbon lanes/phases from deterministic
 * `hash01` streams (no Math.random, no per-frame allocation in the hot loop).
 *
 * Rendering: one draw call. All ribbons live in a single BufferGeometry of
 * camera-facing quads whose dash pattern is computed in the fragment shader
 * from world z, so the flow stays continuous across window rebuilds.
 *
 * Usage
 * -----
 *   import { createWind } from "./wind.js";
 *
 *   const wind = createWind(THREE, { world, colors: { accent, orb } });
 *   scene.add(wind.group);
 *   // every frame, before moving the ship:
 *   const current = wind.sample(shipX, shipY, shipZ, dirX, dirZ); // { strength, boost, lift, alignment }
 *   wind.update(dt, time, shipX, shipY, shipZ, started);
 *
 * Returns { group, update, sample, reset, stats }.
 */
import { createWorld } from "./world.js";

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// LD-069 re-score: wind is now a subtle river-surface silk stream — 3 narrow
// strands hugging the water, no airborne dotted ellipses around the camera.
const RIBBONS = 3;         // thin strands of the current
const SEGMENTS = 56;       // quads per strand along the window
const MOTES = 84;          // flowing particles riding the same spine
const WINDOW_AHEAD = 58;    // window extends this far ahead of the ship (+z is behind)
const WINDOW_BEHIND = -168; // and this far behind it
const REBUILD_STEP = 8;     // rebuild the ribbon window after this much travel
const CURRENT_RADIUS = 7.4; // lateral half-width of the flyable current
const CURRENT_BOOST = 0.32; // max speed multiplier bonus at the centre
// Baseline river lift is ZERO: the current is a tailwind, not an elevator.
// Upward lift only exists inside discrete, deterministic updraft columns
// spaced along the valley (sail into one with throttle to ride it).
const UPDRAFT_SPACING = 190; // units between updraft columns
const UPDRAFT_RADIUS = 4.4;  // column radius
const UPDRAFT_LIFT = 4.2;    // peak upward units/second inside a column
const UPDRAFT_SALT = 621;

const RIBBON_SALT = 611;
const MOTE_SALT = 612;

// Pure, deterministic updraft field (exported for Node checks). Returns the
// upward acceleration (units/s) at a world point: 0 outside the columns.
export function updraftAt(world, x, y, z) {
  const k = Math.round(z / UPDRAFT_SPACING);
  let best = 0;
  for (let j = k - 1; j <= k + 1; j++) {
    const h1 = world.hash01(j, 1, UPDRAFT_SALT);
    const h2 = world.hash01(j, 2, UPDRAFT_SALT);
    const cz = j * UPDRAFT_SPACING - 38 + (h1 - 0.5) * 54;
    const cx = world.canyonCenter(cz) + (h2 * 2 - 1) * 2.0;
    const gy = world.terrainHeight(cx, cz);
    if (y < gy + 1.0 || y > gy + 16.5) continue;
    const d = Math.hypot(x - cx, z - cz);
    if (d >= UPDRAFT_RADIUS) continue;
    const r = 1 - d / UPDRAFT_RADIUS;
    const band = world.smoothstep(gy + 1.0, gy + 3.2, y) * (1 - world.smoothstep(gy + 12.5, gy + 16.5, y));
    const v = r * r * band * UPDRAFT_LIFT;
    if (v > best) best = v;
  }
  return best;
}

export function createWind(THREE, deps = {}) {
  const world = deps.world || createWorld();
  const colors = deps.colors || {};
  const accent = colors.accent || new THREE.Color(0xa6ecd4);
  const orb = colors.orb || new THREE.Color(0xfff0c0);

  const group = new THREE.Group();
  group.name = "wind-currents";

  // ---------- Deterministic ribbon parameters ----------
  const ribbon = [];
  for (let r = 0; r < RIBBONS; r++) {
    const h1 = world.hash01(r, 1, RIBBON_SALT);
    const h2 = world.hash01(r, 2, RIBBON_SALT);
    const h3 = world.hash01(r, 3, RIBBON_SALT);
    const h4 = world.hash01(r, 4, RIBBON_SALT);
    const h5 = world.hash01(r, 5, RIBBON_SALT);
    const h6 = world.hash01(r, 6, RIBBON_SALT);
    ribbon.push({
      lane: (h1 * 2 - 1) * 3.1,
      height: 0.5 + h2 * 1.15,
      width: 0.14 + h3 * 0.12,
      phase: h4 * TAU,
      flow: 0.1 + h5 * 0.09,
      wobble: 0.35 + h6 * 0.65,
      tint: world.hash01(r, 9, RIBBON_SALT),
    });
  }

  // ---------- Geometry: one quad strip per ribbon, billboarded in the shader ----------
  const quadCount = RIBBONS * SEGMENTS;
  const vertexCount = quadCount * 4;
  const indexCount = quadCount * 6;

  const positions = new Float32Array(vertexCount * 3);
  const tangents = new Float32Array(vertexCount * 3);
  const sides = new Float32Array(vertexCount);
  const along = new Float32Array(vertexCount);
  const ribbonIds = new Float32Array(vertexCount);
  const indices = new Uint16Array(indexCount);

  for (let q = 0; q < quadCount; q++) {
    const v = q * 4;
    const i = q * 6;
    indices[i] = v;
    indices[i + 1] = v + 1;
    indices[i + 2] = v + 2;
    indices[i + 3] = v + 1;
    indices[i + 4] = v + 3;
    indices[i + 5] = v + 2;
    const r = Math.floor(q / SEGMENTS);
    const s = q % SEGMENTS;
    const u0 = s / SEGMENTS;
    const u1 = (s + 1) / SEGMENTS;
    const base = v;
    sides[base] = -1; along[base] = u0; ribbonIds[base] = r;
    sides[base + 1] = 1; along[base + 1] = u0; ribbonIds[base + 1] = r;
    sides[base + 2] = -1; along[base + 2] = u1; ribbonIds[base + 2] = r;
    sides[base + 3] = 1; along[base + 3] = u1; ribbonIds[base + 3] = r;
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const tanAttr = new THREE.BufferAttribute(tangents, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  tanAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("position", posAttr);
  geo.setAttribute("aTangent", tanAttr);
  geo.setAttribute("aSide", new THREE.BufferAttribute(sides, 1));
  geo.setAttribute("aU", new THREE.BufferAttribute(along, 1));
  geo.setAttribute("aRibbon", new THREE.BufferAttribute(ribbonIds, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWidth: { value: 0.34 },
      uAccent: { value: accent },
      uOrb: { value: orb },
      uShip: { value: new THREE.Vector3(0, 0, 0) },
    },
    vertexShader: `
      attribute vec3 aTangent;
      attribute float aSide;
      attribute float aU;
      attribute float aRibbon;
      uniform float uWidth;
      uniform vec3 uShip;
      varying float vU;
      varying float vRibbon;
      varying float vSide;
      varying float vZ;
      varying float vFade;
      varying float vNear;
      void main() {
        vec3 toCam = cameraPosition - position;
        vec3 side = cross(aTangent, toCam);
        float sl = length(side);
        if (sl < 0.0001) {
          side = cross(aTangent, vec3(0.0, 1.0, 0.0));
          sl = length(side);
          if (sl < 0.0001) side = vec3(1.0, 0.0, 0.0);
          else side /= sl;
        } else {
          side /= sl;
        }
        float width = uWidth * (0.55 + 0.45 * fract(aRibbon * 0.618));
        vec3 pos = position + side * aSide * width;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        float dist = -mv.z;
        vU = aU;
        vRibbon = aRibbon;
        vSide = aSide;
        vZ = position.z;
        // Fade out well before the camera so strands stay on the river ahead
        // instead of wrapping around the ship as orbital arcs.
        vFade = (1.0 - smoothstep(78.0, 150.0, dist)) * smoothstep(18.0, 38.0, dist);
        vNear = 1.0 - smoothstep(0.0, 15.0, length(position - uShip));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uAccent;
      uniform vec3 uOrb;
      uniform float uTime;
      varying float vU;
      varying float vRibbon;
      varying float vSide;
      varying float vZ;
      varying float vFade;
      varying float vNear;
      void main() {
        float edge = 1.0 - vSide * vSide;
        edge *= edge;
        // Dash pattern is a function of world z, so it never pops when the
        // window rebuilds as the ship moves.
        float flow = fract(vZ * 0.115 - uTime * (0.35 + 0.22 * fract(vRibbon * 7.13)) + vRibbon * 0.37);
        float dash = smoothstep(0.0, 0.16, flow) * (1.0 - smoothstep(0.46, 0.92, flow));
        float head = smoothstep(0.2, 0.0, flow);
        float windowFade = smoothstep(0.0, 0.07, vU) * (1.0 - smoothstep(0.9, 1.0, vU));
        vec3 col = mix(uAccent, uOrb, fract(vRibbon * 0.618));
        float a = edge * dash * vFade * windowFade * (0.13 + 0.13 * head + 0.06 * vNear);
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.name = "wind-ribbons";
  group.add(mesh);

  // ---------- Flowing motes (one Points draw) ----------
  // Each mote streams along the same river spine and wraps through the window;
  // x is derived from z in the shader (mirrors world.canyonCenter exactly).
  const moteGeo = new THREE.BufferGeometry();
  const moteOffset = new Float32Array(MOTES);
  const moteLane = new Float32Array(MOTES);
  const moteHeight = new Float32Array(MOTES);
  const moteSpeed = new Float32Array(MOTES);
  const motePhase = new Float32Array(MOTES);
  const moteTint = new Float32Array(MOTES);
  for (let m = 0; m < MOTES; m++) {
    moteOffset[m] = world.hash01(m, 1, MOTE_SALT);
    moteLane[m] = (world.hash01(m, 2, MOTE_SALT) * 2 - 1) * 3.4;
    moteHeight[m] = 0.1 + world.hash01(m, 3, MOTE_SALT) * 2.4;
    moteSpeed[m] = 0.012 + world.hash01(m, 4, MOTE_SALT) * 0.02;
    motePhase[m] = world.hash01(m, 5, MOTE_SALT) * TAU;
    moteTint[m] = world.hash01(m, 6, MOTE_SALT);
  }
  moteGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3));
  moteGeo.setAttribute("aOffset", new THREE.BufferAttribute(moteOffset, 1));
  moteGeo.setAttribute("aLane", new THREE.BufferAttribute(moteLane, 1));
  moteGeo.setAttribute("aHeight", new THREE.BufferAttribute(moteHeight, 1));
  moteGeo.setAttribute("aSpeed", new THREE.BufferAttribute(moteSpeed, 1));
  moteGeo.setAttribute("aPhase", new THREE.BufferAttribute(motePhase, 1));
  moteGeo.setAttribute("aTint", new THREE.BufferAttribute(moteTint, 1));

  const moteMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uZ0: { value: WINDOW_BEHIND },
      uSpan: { value: WINDOW_AHEAD - WINDOW_BEHIND },
      uPixelRatio: { value: 1 },
      uAccent: { value: accent },
      uOrb: { value: orb },
    },
    vertexShader: `
      attribute float aOffset;
      attribute float aLane;
      attribute float aHeight;
      attribute float aSpeed;
      attribute float aPhase;
      attribute float aTint;
      uniform float uTime;
      uniform float uZ0;
      uniform float uSpan;
      uniform float uPixelRatio;
      varying float vTint;
      varying float vFade;
      void main() {
        float u = fract(aOffset - uTime * aSpeed);
        float z = uZ0 + u * uSpan;
        // Mirrors world.canyonCenter(z) — keep numerically identical.
        float cx = sin(z * 0.015) * 5.0 + sin(z * 0.033 + 1.0) * 2.2;
        float x = cx + aLane + sin(z * 0.05 + aPhase) * 0.9;
        float y = 1.2 + aHeight + sin(z * 0.06 + aPhase) * 0.35;
        vec4 mv = modelViewMatrix * vec4(x, y, z, 1.0);
        float dist = max(1.0, -mv.z);
        float edge = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.94, 1.0, u));
        vFade = edge * (1.0 - smoothstep(90.0, 150.0, dist));
        vTint = aTint;
        gl_PointSize = clamp((2.4 + 2.6 * aTint) * uPixelRatio * (120.0 / dist), 1.0 * uPixelRatio, 8.0 * uPixelRatio);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uAccent;
      uniform vec3 uOrb;
      varying float vTint;
      varying float vFade;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv) * 2.0;
        float glow = pow(max(0.0, 1.0 - d), 2.2);
        vec3 col = mix(uAccent, uOrb, vTint);
        gl_FragColor = vec4(col, glow * vFade * 0.35);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const motePoints = new THREE.Points(moteGeo, moteMat);
  motePoints.frustumCulled = false;
  motePoints.renderOrder = 2;
  motePoints.name = "wind-motes";
  group.add(motePoints);

  // ---------- Window rebuild ----------
  // Ground clearance is sampled once per window at the river centre, then
  // shared by every ribbon strand.
  const centerX = new Float32Array(SEGMENTS + 1);
  const groundY = new Float32Array(SEGMENTS + 1);
  const zAt = new Float32Array(SEGMENTS + 1);
  const ribbonX = new Float32Array(SEGMENTS + 1);
  const ribbonY = new Float32Array(SEGMENTS + 1);

  let lastZ = 1e9;

  function fillRibbon(r, z0) {
    const p = ribbon[r];
    const span = WINDOW_AHEAD - WINDOW_BEHIND;
    for (let s = 0; s <= SEGMENTS; s++) {
      const z = z0 + (s / SEGMENTS) * span;
      ribbonX[s] = centerX[s] + p.lane + Math.sin(z * 0.045 + p.phase) * p.wobble;
      const h = groundY[s] + p.height + Math.sin(z * 0.07 + p.phase * 1.7) * 0.22;
      ribbonY[s] = Math.max(groundY[s] + 0.3, h);
    }
    for (let s = 0; s < SEGMENTS; s++) {
      const v = (r * SEGMENTS + s) * 4;
      // Tangent from the neighbouring samples (clamped at the ends).
      const s0 = s > 0 ? s - 1 : s;
      const s1 = s < SEGMENTS - 1 ? s + 2 : s + 1;
      const tx = ribbonX[s1] - ribbonX[s0];
      const ty = ribbonY[s1] - ribbonY[s0];
      const tz = zAt[s1] - zAt[s0];
      const tl = Math.hypot(tx, ty, tz) || 1;
      const nx = tx / tl, ny = ty / tl, nz = tz / tl;
      for (let k = 0; k < 4; k++) {
        const idx = v + k;
        const ss = (k === 2 || k === 3) ? s + 1 : s;
        positions[idx * 3] = ribbonX[ss];
        positions[idx * 3 + 1] = ribbonY[ss];
        positions[idx * 3 + 2] = zAt[ss];
        tangents[idx * 3] = nx;
        tangents[idx * 3 + 1] = ny;
        tangents[idx * 3 + 2] = nz;
      }
    }
  }

  function rebuild(shipZ) {
    const z0 = shipZ + WINDOW_BEHIND;
    const span = WINDOW_AHEAD - WINDOW_BEHIND;
    for (let s = 0; s <= SEGMENTS; s++) {
      const z = z0 + (s / SEGMENTS) * span;
      const cx = world.canyonCenter(z);
      zAt[s] = z;
      centerX[s] = cx;
      groundY[s] = world.terrainHeight(cx, z);
    }
    for (let r = 0; r < RIBBONS; r++) fillRibbon(r, z0);
    posAttr.needsUpdate = true;
    tanAttr.needsUpdate = true;
    moteMat.uniforms.uZ0.value = z0;
    moteMat.uniforms.uSpan.value = span;
    lastZ = shipZ;
  }

  // ---------- Current sampling (cheap, allocation-light) ----------
  const sampleOut = { strength: 0, boost: 0, lift: 0, alignment: 1 };

  // Unit vector pointing downstream along the current at z. The river runs
  // toward -Z (the same way the ship faces at spawn), so the tangent is
  // (-canyonCenter'(z), -1) normalised.
  const downstream = { x: 0, z: -1 };
  function downstreamAt(z) {
    const d = 0.5;
    const slope = (world.canyonCenter(z + d) - world.canyonCenter(z - d)) / (2 * d);
    const inv = 1 / Math.hypot(slope, 1);
    downstream.x = -slope * inv;
    downstream.z = -inv;
    return downstream;
  }

  function sample(x, y, z, dirX, dirZ) {
    const d = world.riverDistance(x, z);
    if (d >= CURRENT_RADIUS) {
      sampleOut.strength = 0;
      sampleOut.boost = 0;
      sampleOut.lift = updraftAt(world, x, y, z);
      sampleOut.alignment = 1;
      return sampleOut;
    }
    const lateral = 1 - d / CURRENT_RADIUS;
    const inBand = world.smoothstep(1.2, 3.4, y) * (1 - world.smoothstep(14.5, 18.0, y));
    const strength = lateral * lateral * inBand;
    // Direction-aware boost (LD-022): strongest flying downstream along the
    // current, weaker across it, weakest fighting upstream. The baseline
    // current contributes NO vertical lift; only discrete updraft columns do.
    const ds = downstreamAt(z);
    let dirX2 = dirX, dirZ2 = dirZ;
    const dl = Math.hypot(dirX2 || 0, dirZ2 || 0);
    let alignment = 1;
    if (dl > 0.0001) {
      dirX2 /= dl;
      dirZ2 /= dl;
      alignment = clamp(dirX2 * ds.x + dirZ2 * ds.z, -1, 1);
    }
    const dirFactor = 0.25 + 0.75 * world.smoothstep(-1, 1, alignment);
    sampleOut.strength = strength;
    sampleOut.boost = strength * CURRENT_BOOST * dirFactor;
    sampleOut.lift = updraftAt(world, x, y, z);
    sampleOut.alignment = alignment;
    return sampleOut;
  }

  // ---------- Current indicator HUD (LD-022) ----------
  // Module-owned pill, like the other HUD chips: visible only while inside a
  // current, labelled with the relative direction and a strength meter. DOM
  // writes are throttled and change-driven, so the per-frame cost is a
  // comparison, not a layout.
  let windHudEl = null;
  let windLabelEl = null;
  if (typeof document !== "undefined" && document.body) {
    windHudEl = document.createElement("div");
    windHudEl.id = "wind-hud";
    windHudEl.className = "wind-hud";
    windHudEl.setAttribute("aria-hidden", "true");
    const icon = document.createElement("span");
    icon.className = "wind-icon";
    icon.textContent = "\u27a4";
    windLabelEl = document.createElement("span");
    windLabelEl.className = "wind-label";
    windLabelEl.textContent = "current";
    const meter = document.createElement("span");
    meter.className = "wind-meter";
    meter.appendChild(document.createElement("i"));
    windHudEl.appendChild(icon);
    windHudEl.appendChild(windLabelEl);
    windHudEl.appendChild(meter);
    document.body.appendChild(windHudEl);
  }

  let hudTimer = 0;
  let hudState = 0;      // 0 hidden, 1 downstream, 2 cross, 3 upstream
  let hudStrength = -1;

  function updateHud(dt, strength, alignment, started) {
    hudTimer -= dt;
    if (hudTimer > 0) return;
    hudTimer = 0.15;
    const show = started && strength > 0.04;
    const state = !show ? 0 : alignment > 0.55 ? 1 : alignment < -0.35 ? 3 : 2;
    if (state !== hudState) {
      hudState = state;
      if (windHudEl) {
        windHudEl.classList.toggle("is-show", state !== 0);
        windHudEl.classList.toggle("is-downstream", state === 1);
        windHudEl.classList.toggle("is-upstream", state === 3);
      }
      if (windLabelEl && state !== 0) {
        windLabelEl.textContent = state === 1 ? "downstream" : state === 3 ? "upstream" : "cross-current";
      }
    }
    const level = show ? Math.round(strength * 8) / 8 : 0;
    if (level !== hudStrength) {
      hudStrength = level;
      if (windHudEl) windHudEl.style.setProperty("--wind-strength", String(level));
    }
  }

  // ---------- Public update ----------
  function update(dt, time, shipX, shipY, shipZ, started) {
    const sx = typeof shipX === "number" ? shipX : world.canyonCenter(0);
    const sz = typeof shipZ === "number" ? shipZ : 0;
    const t = typeof time === "number" ? time : 0;
    if (Math.abs(sz - lastZ) > REBUILD_STEP) rebuild(sz);
    mat.uniforms.uTime.value = t;
    mat.uniforms.uShip.value.set(sx, typeof shipY === "number" ? shipY : 4, sz);
    moteMat.uniforms.uTime.value = t;
    // Keep the surface streams out of the title vista and photo composition.
    group.visible = started === true;
    updateHud(typeof dt === "number" ? dt : 0, sampleOut.strength, sampleOut.alignment, started === true);
  }

  function setPixelRatio(v) {
    const n = Number(v);
    if (isFinite(n) && n > 0) moteMat.uniforms.uPixelRatio.value = Math.min(n, 2.5);
  }

  function reset() {
    lastZ = 1e9;
  }

  function stats() {
    return {
      ribbons: RIBBONS,
      segments: SEGMENTS,
      motes: MOTES,
      drawCalls: 2,
      vertices: vertexCount,
      lastBoost: sampleOut.boost,
      lastLift: sampleOut.lift,
      lastAlignment: sampleOut.alignment,
    };
  }

  // Prime the window around the spawn before the first render.
  rebuild(0);

  return { group, update, sample, setPixelRatio, reset, stats };
}

export default createWind;
