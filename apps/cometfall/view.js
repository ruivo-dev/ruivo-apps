/**
 * view.js - everything you see.
 *
 * The board is a vertical plane with real depth: pegs are glassy cylinders,
 * the comet is a hot sphere with an ember trail, and a hand-rolled post chain
 * (bright pass -> separable blur -> ACES composite) gives it the glow. All
 * simulation stays 2D in sim.js; this module only reads its state.
 */

import * as THREE from "./three.module.min.js";
import { BOARD } from "./constants.js";
import { PEG_COLORS } from "./constants.js";

const MAX_PEGS = 360;
const MAX_PARTICLES = 900;

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BRIGHT_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform float uThreshold;
  uniform float uKnee;
  void main() {
    vec3 c = texture2D(tScene, vUv).rgb;
    float l = max(c.r, max(c.g, c.b));
    float soft = clamp(l - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 0.0001);
    float w = max(soft, l - uThreshold) / max(l, 0.0001);
    gl_FragColor = vec4(c * w, 1.0);
  }
`;

const BLUR_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tInput;
  uniform vec2 uDirection;
  void main() {
    vec3 sum = texture2D(tInput, vUv).rgb * 0.227027;
    sum += texture2D(tInput, vUv + uDirection * 1.384615).rgb * 0.316216;
    sum += texture2D(tInput, vUv - uDirection * 1.384615).rgb * 0.316216;
    sum += texture2D(tInput, vUv + uDirection * 3.230769).rgb * 0.070270;
    sum += texture2D(tInput, vUv - uDirection * 3.230769).rgb * 0.070270;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

const COMPOSITE_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform float uBloom;
  uniform float uFlash;
  uniform float uExposure;
  uniform float uTime;
  uniform float uPixel;
  uniform vec2 uPixelRes;

  vec3 aces(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  // Compact ordered Bayer, used on the low-res pixel grid.
  float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
  float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }

  void main() {
    vec3 scene = texture2D(tScene, vUv).rgb;
    vec3 bloom = texture2D(tBloom, vUv).rgb;
    vec3 col = scene + bloom * uBloom;
    col += uFlash * vec3(1.0, 0.94, 0.82);

    // In pixel mode every per-fragment effect is evaluated on the low-res
    // grid, so one block stays one flat colour instead of a gradient.
    vec2 pix = uPixel > 0.5 ? (floor(vUv * uPixelRes) + 0.5) / uPixelRes : vUv;

    // Cool the shadows, warm the highlights.
    float l = max(col.r, max(col.g, col.b));
    col = mix(col * vec3(0.82, 0.88, 1.12), col * vec3(1.08, 1.0, 0.94), smoothstep(0.1, 1.2, l));

    float vig = smoothstep(1.3, 0.32, length((pix - 0.5) * vec2(1.22, 1.0)));
    col *= mix(0.58, 1.0, vig);

    // A whisper of film grain so gradients do not band.
    float grain = (hash(pix * 420.0 + fract(uTime) * 61.0) - 0.5) * 0.018;
    col += grain;

    col = aces(col * uExposure);
    col = pow(col, vec3(1.0 / 2.2));

    if (uPixel > 0.5) {
      float levels = 26.0;
      float d = bayer4(floor(vUv * uPixelRes)) - 0.5;
      col = clamp(floor(col * levels + d + 0.5) / levels, 0.0, 1.0);
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

function glowTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.24, "rgba(255,235,200,0.6)");
  g.addColorStop(0.55, "rgba(255,170,90,0.16)");
  g.addColorStop(1, "rgba(255,140,60,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function nebulaTexture() {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#03040c";
  ctx.fillRect(0, 0, size, size);
  const blobs = [
    [0.32, 0.36, 0.5, "rgba(84, 60, 190, 0.5)"],
    [0.68, 0.3, 0.38, "rgba(30, 120, 180, 0.4)"],
    [0.58, 0.72, 0.46, "rgba(160, 50, 150, 0.32)"],
    [0.24, 0.74, 0.3, "rgba(220, 110, 60, 0.2)"],
    [0.5, 0.5, 0.7, "rgba(20, 40, 120, 0.4)"],
  ];
  for (const [x, y, r, color] of blobs) {
    const g = ctx.createRadialGradient(x * size, y * size, 0, x * size, y * size, r * size);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = Math.random() * 16;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n * 1.4;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createView(canvas, { bloom = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x05060f, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 120);
  const lookAt = new THREE.Vector3(0, 0, 0);
  const camBase = new THREE.Vector3(0, -0.3, 21.5);

  const halfFloat = renderer.capabilities.isWebGL2 &&
    (renderer.extensions.has("EXT_color_buffer_half_float") || renderer.extensions.has("EXT_color_buffer_float"));
  const targetType = halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const threshold = halfFloat ? 1.0 : 0.8;

  // ---------- backdrop ----------
  const nebula = new THREE.Mesh(
    new THREE.PlaneGeometry(54, 34),
    new THREE.MeshBasicMaterial({
      map: nebulaTexture(),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  nebula.position.set(0, 0, -8);
  scene.add(nebula);

  const starGeo = new THREE.BufferGeometry();
  {
    const count = 900;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const color = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      pos[i * 3] = (Math.random() - 0.5) * 52;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 34;
      pos[i * 3 + 2] = -26 + Math.random() * 22;
      color.setHSL(0.55 + Math.random() * 0.16, 0.5, 0.55 + Math.random() * 0.35);
      col[i * 3] = color.r;
      col[i * 3 + 1] = color.g;
      col[i * 3 + 2] = color.b;
    }
    starGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  }
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ size: 0.09, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  scene.add(stars);

  // ---------- board ----------
  const boardGroup = new THREE.Group();
  scene.add(boardGroup);

  const backMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uTint: { value: new THREE.Color(0x0b1030) } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uTint;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float vig = smoothstep(1.35, 0.1, length(p * vec2(0.82, 0.62)));
        vec3 col = mix(vec3(0.008, 0.010, 0.030), uTint * 0.34, vig);
        vec2 g = abs(fract(vUv * vec2(16.0, 24.0)) - 0.5);
        float line = smoothstep(0.47, 0.5, max(g.x, g.y));
        col += vec3(0.05, 0.07, 0.16) * line * 0.5;
        float sweep = smoothstep(0.0, 0.06, abs(fract(vUv.y * 0.5 - uTime * 0.02) - 0.5) - 0.44);
        col += uTint * sweep * 0.16;

        // Astrolabe engraving: concentric rings, tick marks and a slow
        // rotating inner ring, so the vault reads as an instrument.
        vec2 q = vUv - 0.5;
        q.x *= 1.16;
        float r = length(q);
        float a = atan(q.y, q.x);
        float ring = smoothstep(0.0035, 0.0, abs(r - 0.30))
                   + smoothstep(0.0035, 0.0, abs(r - 0.365)) * 0.7
                   + smoothstep(0.0035, 0.0, abs(r - 0.425)) * 0.45;
        float ticks = step(0.86, fract(a * 24.0)) * smoothstep(0.005, 0.0, abs(r - 0.332)) * 0.6;
        float inner = smoothstep(0.003, 0.0, abs(r - 0.22)) * (0.35 + 0.65 * step(0.5, fract(a * 3.0 + uTime * 0.02)));
        col += mix(uTint, vec3(0.62, 0.55, 0.82), 0.55) * (ring + ticks + inner) * 0.5;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(BOARD.maxX - BOARD.minX + 0.5, BOARD.maxY - BOARD.minY + 0.5), backMat);
  back.position.z = -0.4;
  boardGroup.add(back);

  const frameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.72, 0.52, 0.24) });
  const frameDim = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.14, 0.1, 0.05) });
  const W = BOARD.maxX - BOARD.minX + 0.7;
  const H = BOARD.maxY - BOARD.minY + 0.7;
  const bars = [
    [W, 0.14, 0, BOARD.maxY + 0.18, 0.25],
    [W, 0.14, 0, BOARD.minY - 0.18, 0.25],
    [0.14, H, BOARD.minX - 0.18, 0, 0.25],
    [0.14, H, BOARD.maxX + 0.18, 0, 0.25],
  ];
  for (const [w, h, x, y, z] of bars) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.3), frameMat);
    bar.position.set(x, y, z);
    boardGroup.add(bar);
    const inner = new THREE.Mesh(new THREE.BoxGeometry(w * 1.01, h * 1.01, 0.3), frameDim);
    inner.position.set(x, y, z - 0.2);
    boardGroup.add(inner);
  }

  // Launcher: a small armillary instrument - a brass needle, two orbit
  // rings and a bead that circles them - rather than a spaceship.
  const launcher = new THREE.Group();
  launcher.position.set(0, BOARD.spawnY + 0.45, 0.7);
  boardGroup.add(launcher);
  const brassMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.5, 0.95, 0.4) });
  const emberMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(3.0, 1.5, 0.5) });
  const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 8), brassMat);
  needle.position.y = -0.18;
  launcher.add(needle);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), emberMat);
  tip.position.y = -0.46;
  launcher.add(tip);
  const armRing = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.014, 6, 40), brassMat);
  armRing.rotation.x = 0.9;
  launcher.add(armRing);
  const armRing2 = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.01, 6, 36), brassMat);
  armRing2.rotation.set(Math.PI / 2.4, 0.5, 0);
  launcher.add(armRing2);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), emberMat);
  launcher.add(bead);

  // Aim guide: a short dotted arc under real gravity, so the entry angle is
  // honest instead of a generic straight line.
  const AIM_DOTS = 16;
  const aimGeo = new THREE.BufferGeometry();
  const aimPositions = new Float32Array(AIM_DOTS * 3);
  const aimColors = new Float32Array(AIM_DOTS * 3);
  for (let i = 0; i < AIM_DOTS; i += 1) {
    const k = 1 - i / AIM_DOTS;
    aimColors[i * 3] = 1.8 * k;
    aimColors[i * 3 + 1] = 1.0 * k;
    aimColors[i * 3 + 2] = 0.4 * k;
  }
  aimGeo.setAttribute("position", new THREE.BufferAttribute(aimPositions, 3));
  aimGeo.setAttribute("color", new THREE.BufferAttribute(aimColors, 3));
  const aimArc = new THREE.Points(
    aimGeo,
    new THREE.PointsMaterial({
      vertexColors: true,
      size: 0.09,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  boardGroup.add(aimArc);

  // ---------- pegs ----------
  const pegGeo = new THREE.CylinderGeometry(1, 1, 1, 18, 1, false);
  pegGeo.rotateX(Math.PI / 2);
  const rimGeo = new THREE.TorusGeometry(1, 0.16, 8, 30);
  const coreGeo = new THREE.CylinderGeometry(1, 1, 1, 14, 1, false);
  coreGeo.rotateX(Math.PI / 2);
  const haloGeo = new THREE.TorusGeometry(1, 0.05, 6, 30);
  const facetGeo = new THREE.RingGeometry(0.58, 0.92, 4, 1, Math.PI / 4);
  const glintGeo = new THREE.CircleGeometry(0.13, 10);

  function layer(geo, material) {
    const mesh = new THREE.InstancedMesh(geo, material, MAX_PEGS);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    boardGroup.add(mesh);
    return mesh;
  }

  const pegBody = layer(pegGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const pegFacet = layer(facetGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  const pegRim = layer(rimGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const pegCore = layer(coreGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const pegHalo = layer(haloGeo, new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const pegGlint = layer(glintGeo, new THREE.MeshBasicMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  pegHalo.renderOrder = 2;
  pegGlint.renderOrder = 3;
  const pegMeshes = [pegBody, pegFacet, pegRim, pegCore, pegHalo, pegGlint];

  const tmpMatrix = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpColor = new THREE.Color();
  const white = new THREE.Color(1, 1, 1);

  let pegList = [];
  let themeIndex = 0;
  let pegClock = 0;

  const baseColor = (peg) => {
    const hex = PEG_COLORS[peg.type] ?? PEG_COLORS.peg;
    const color = new THREE.Color(hex);
    // A breath of variation per peg keeps a field of identical discs alive.
    const h = ((peg.id ?? 0) * 2654435761) >>> 0;
    const j = ((h % 1000) / 1000 - 0.5);
    color.offsetHSL(j * 0.025, 0, j * 0.1);
    return color;
  };

  function writePeg(peg, index) {
    const pop = peg.popT ?? 0;
    const appear = Math.max(0, Math.min(1, peg.appear ?? 1));
    const ease = appear * appear * (3 - 2 * appear);
    const shrink = (peg.alive ? 1 : 0) * (1 - pop) * ease;
    const glow = peg.glow ?? 0;
    const boost = 1 + glow * 3.4;
    const kick = 1 + glow * 0.22;
    const base = peg.baseColor;
    const depth = Math.max(0.001, 0.62 * (1 - pop));
    const pulse = (peg.type === "warden" ? 1 + Math.sin(pegClock * 3.2) * 0.06 : 1) * kick;

    // Dark glass body.
    tmpPos.set(peg.x, peg.y, 0.32);
    tmpScale.set(peg.r * 0.94 * shrink, peg.r * 0.94 * shrink, depth);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    pegBody.setMatrixAt(index, tmpMatrix);
    pegBody.setColorAt(index, tmpColor.copy(base).multiplyScalar(0.22 * boost));

    // Cut-gem facet: a diamond outline inside the ring.
    const facet = peg.r * 0.88 * shrink;
    tmpPos.set(peg.x, peg.y, 0.68);
    tmpScale.set(facet, facet, 1);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    pegFacet.setMatrixAt(index, tmpMatrix);
    pegFacet.setColorAt(index, tmpColor.copy(base).multiplyScalar(0.9 * boost));

    // Neon rim.
    const rim = peg.r * 1.02 * shrink * pulse;
    tmpPos.set(peg.x, peg.y, 0.74);
    tmpScale.set(rim, rim, 1);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    pegRim.setMatrixAt(index, tmpMatrix);
    pegRim.setColorAt(index, tmpColor.copy(base).multiplyScalar(1.8 * boost));

    // Hot core.
    const core = peg.r * 0.4 * shrink;
    tmpPos.set(peg.x, peg.y, 0.82);
    tmpScale.set(core, core, 0.1);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    pegCore.setMatrixAt(index, tmpMatrix);
    pegCore.setColorAt(index, tmpColor.copy(base).lerp(white, 0.4).multiplyScalar(2.3 * boost));

    // Halo on the pegs that matter; it dims as a ward loses hp.
    const haloed = peg.type === "ward" || peg.type === "warden" || peg.type === "guard";
    const halo = haloed ? peg.r * (peg.type === "warden" ? 2.2 : 1.62) * shrink * pulse : 0;
    const hpFrac = peg.maxHp > 1 ? Math.max(0, peg.hp) / peg.maxHp : 1;
    tmpPos.set(peg.x, peg.y, 0.78);
    tmpScale.set(halo, halo, 1);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    pegHalo.setMatrixAt(index, tmpMatrix);
    pegHalo.setColorAt(index, tmpColor.copy(base).multiplyScalar(haloed ? (0.6 + 1.6 * hpFrac) * boost : 0));

    // Directional glint, top-left: the one cue that makes a flat disc read
    // as a lit sphere.
    const glint = peg.r * 0.34 * shrink;
    tmpPos.set(peg.x - peg.r * 0.32, peg.y + peg.r * 0.32, 0.9);
    tmpScale.set(glint, glint, 1);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    pegGlint.setMatrixAt(index, tmpMatrix);
    pegGlint.setColorAt(index, tmpColor.copy(white).multiplyScalar(2.2 * boost));
  }

  function setStage(pegs, theme) {
    pegList = pegs;
    themeIndex = theme ?? 0;
    const tints = [0x0b1030, 0x0a2433, 0x2a0f2e, 0x241531, 0x30121c, 0x0c1c2a];
    backMat.uniforms.uTint.value.set(tints[themeIndex % tints.length]);
    for (const mesh of pegMeshes) mesh.count = pegs.length;
    for (let i = 0; i < pegs.length; i += 1) {
      const peg = pegs[i];
      peg.baseColor = baseColor(peg);
      peg.glow = 0;
      peg.popT = 0;
      peg.appear = -((BOARD.maxY - peg.y) / (BOARD.maxY - BOARD.minY)) * 0.22;
      writePeg(peg, i);
    }
    for (const mesh of pegMeshes) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }

  function syncPegs(dt) {
    let dirty = false;
    for (let i = 0; i < pegList.length; i += 1) {
      const peg = pegList[i];
      const wasGlow = peg.glow ?? 0;
      const wasPop = peg.popT ?? 0;
      const wasAppear = peg.appear ?? 1;
      if (peg.glow > 0) peg.glow = Math.max(0, peg.glow - dt * 5.5);
      if (!peg.alive && peg.popT < 1) peg.popT = Math.min(1, peg.popT + dt * 4.2);
      if (wasAppear < 1) peg.appear = Math.min(1, wasAppear + dt * 6);
      if (wasGlow > 0 || peg.glow !== wasGlow || wasPop !== peg.popT || wasAppear !== peg.appear || (!peg.alive && peg.popT < 1) || peg.orbit) {
        writePeg(peg, i);
        dirty = true;
      }
    }
    if (dirty) {
      for (const mesh of pegMeshes) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  // ---------- comet ----------
  const ballGeo = new THREE.SphereGeometry(1, 24, 16);
  const ballMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(3.2, 2.1, 1.1) });
  const glowTex = glowTexture();
  const ballPool = [];
  for (let i = 0; i < 4; i += 1) {
    const mesh = new THREE.Mesh(ballGeo, ballMat);
    mesh.visible = false;
    boardGroup.add(mesh);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color().setRGB(2.2, 1.25, 0.5),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }));
    glow.visible = false;
    boardGroup.add(glow);
    ballPool.push({ mesh, glow });
  }

  // Skins only retint the comet: head, glow and trail share one hue.
  const skinColor = new THREE.Color(0xffb45e);
  function setSkin(hex) {
    skinColor.set(hex);
    ballMat.color.copy(skinColor).lerp(white, 0.3).multiplyScalar(2.4);
    for (const slot of ballPool) slot.glow.material.color.copy(skinColor).multiplyScalar(1.9);
  }

  function setBalls(balls) {
    for (let i = 0; i < ballPool.length; i += 1) {
      const slot = ballPool[i];
      const ball = balls?.[i];
      if (!ball || !ball.alive) {
        slot.mesh.visible = false;
        slot.glow.visible = false;
        continue;
      }
      slot.mesh.visible = true;
      const speed = Math.hypot(ball.vx, ball.vy);
      slot.mesh.position.set(ball.x, ball.y, 1.15);
      slot.mesh.rotation.z = Math.atan2(ball.vy, ball.vx);
      slot.mesh.scale.set(ball.r * (1 + Math.min(0.9, speed * 0.03)), ball.r, ball.r);
      slot.glow.visible = true;
      slot.glow.position.set(ball.x, ball.y, 1.2);
      const stretch = 1 + Math.min(1.6, speed * 0.09);
      slot.glow.scale.set(ball.r * 5.5 * stretch, ball.r * 4.2, 1);
      slot.glow.material.rotation = -Math.atan2(ball.vy, ball.vx);
    }
  }

  // ---------- particles ----------
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(MAX_PARTICLES * 3);
  const pColor = new Float32Array(MAX_PARTICLES * 3);
  const pSize = new Float32Array(MAX_PARTICLES);
  const pAlpha = new Float32Array(MAX_PARTICLES);
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute("aColor", new THREE.BufferAttribute(pColor, 3).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute("aSize", new THREE.BufferAttribute(pSize, 1).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute("aAlpha", new THREE.BufferAttribute(pAlpha, 1).setUsage(THREE.DynamicDrawUsage));
  const pMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute vec3 aColor;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (260.0 / max(0.001, -mv.z));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.0, length(c));
        gl_FragColor = vec4(vColor * a, a * vAlpha);
      }
    `,
  });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  boardGroup.add(points);

  const parts = Array.from({ length: MAX_PARTICLES }, () => ({
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0.1, gravity: 0, drag: 0.96,
    r: 0, g: 0, b: 0,
  }));
  let cursor = 0;

  function spawnParticle(o) {
    const p = parts[cursor];
    cursor = (cursor + 1) % MAX_PARTICLES;
    p.x = o.x; p.y = o.y; p.z = o.z ?? 1.0;
    p.vx = o.vx; p.vy = o.vy; p.vz = o.vz ?? 0;
    p.life = 0; p.max = o.life ?? 0.6;
    p.size = o.size ?? 0.12;
    p.gravity = o.gravity ?? 0;
    p.drag = o.drag ?? 0.94;
    p.r = o.r; p.g = o.g; p.b = o.b;
  }

  function burst(x, y, color, { count = 14, speed = 5, life = 0.7, size = 0.14, gravity = -4, spread = Math.PI * 2 } = {}) {
    const c = color instanceof THREE.Color ? color : new THREE.Color(color);
    const total = reduceMotion ? Math.ceil(count * 0.4) : count;
    for (let i = 0; i < total; i += 1) {
      const a = Math.random() * spread;
      const v = speed * (0.35 + Math.random() * 0.9);
      spawnParticle({
        x, y, z: 1.0 + Math.random() * 0.3,
        vx: Math.cos(a) * v + (Math.random() - 0.5) * 1.4,
        vy: Math.sin(a) * v + (Math.random() - 0.5) * 1.4,
        life: life * (0.5 + Math.random() * 0.8),
        size: size * (0.5 + Math.random()),
        gravity,
        r: c.r * (1.5 + Math.random()), g: c.g * (1.5 + Math.random()), b: c.b * (1.5 + Math.random()),
      });
    }
  }

  function trail(ball, dt) {
    if (!ball?.alive) return;
    const speed = Math.hypot(ball.vx, ball.vy);
    const motes = reduceMotion ? 2 : 5;
    for (let i = 0; i < motes; i += 1) {
      spawnParticle({
        x: ball.x + (Math.random() - 0.5) * ball.r * 1.6,
        y: ball.y + (Math.random() - 0.5) * ball.r * 1.6,
        z: 1.05,
        vx: -ball.vx * 0.1 + (Math.random() - 0.5) * 1.0,
        vy: -ball.vy * 0.1 + (Math.random() - 0.5) * 1.0,
        life: 0.5 + Math.random() * 0.45,
        size: 0.16 + Math.min(0.18, speed * 0.01) + Math.random() * 0.06,
        gravity: 0,
        drag: 0.92,
        r: skinColor.r * 3.0, g: skinColor.g * 2.2, b: skinColor.b * 1.6,
      });
    }
    // An occasional bright ember so the tail has a hot core, not just haze.
    if (!reduceMotion && Math.random() < 0.45) {
      spawnParticle({
        x: ball.x, y: ball.y, z: 1.1,
        vx: -ball.vx * 0.16 + (Math.random() - 0.5) * 0.5,
        vy: -ball.vy * 0.16 + (Math.random() - 0.5) * 0.5,
        life: 0.85 + Math.random() * 0.4,
        size: 0.09 + Math.random() * 0.07,
        gravity: 0,
        drag: 0.9,
        r: skinColor.r * 4.0, g: skinColor.g * 2.8, b: skinColor.b * 2.0,
      });
    }
  }

  function updateParticles(dt) {
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const p = parts[i];
      if (p.life >= p.max) {
        pAlpha[i] = 0;
        continue;
      }
      p.life += dt;
      const k = Math.min(1, p.life / p.max);
      p.vy += p.gravity * dt;
      const drag = Math.pow(p.drag, dt * 60);
      p.vx *= drag; p.vy *= drag; p.vz *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      pPos[i * 3] = p.x;
      pPos[i * 3 + 1] = p.y;
      pPos[i * 3 + 2] = p.z;
      pColor[i * 3] = p.r;
      pColor[i * 3 + 1] = p.g;
      pColor[i * 3 + 2] = p.b;
      pSize[i] = p.size;
      pAlpha[i] = (1 - k) * (1 - k);
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.aColor.needsUpdate = true;
    pGeo.attributes.aSize.needsUpdate = true;
    pGeo.attributes.aAlpha.needsUpdate = true;
  }

  // ---------- impact rings ----------
  const MAX_RINGS = 24;
  const ringMesh = new THREE.InstancedMesh(
    new THREE.RingGeometry(0.82, 1, 28),
    new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    MAX_RINGS,
  );
  ringMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  ringMesh.frustumCulled = false;
  ringMesh.renderOrder = 4;
  boardGroup.add(ringMesh);
  const ringSlots = Array.from({ length: MAX_RINGS }, () => ({ x: 0, y: 0, life: 1, max: 1, size: 0.4, color: new THREE.Color() }));
  let ringCursor = 0;
  tmpMatrix.makeScale(0, 0, 0);
  for (let i = 0; i < MAX_RINGS; i += 1) {
    ringMesh.setMatrixAt(i, tmpMatrix);
    ringMesh.setColorAt(i, new THREE.Color(0, 0, 0));
  }
  ringMesh.instanceMatrix.needsUpdate = true;
  ringMesh.instanceColor.needsUpdate = true;

  function ring(x, y, color, { size = 0.5, life = 0.35 } = {}) {
    const slot = ringSlots[ringCursor];
    ringCursor = (ringCursor + 1) % MAX_RINGS;
    slot.x = x; slot.y = y; slot.life = 0; slot.max = life; slot.size = size;
    slot.color.set(color);
  }

  function updateRings(dt) {
    for (let i = 0; i < MAX_RINGS; i += 1) {
      const slot = ringSlots[i];
      if (slot.life >= slot.max) continue;
      slot.life = Math.min(slot.max, slot.life + dt);
      const k = slot.life / slot.max;
      const s = slot.size * (0.35 + k * 1.5);
      tmpPos.set(slot.x, slot.y, 0.98);
      tmpScale.set(s, s, 1);
      tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
      ringMesh.setMatrixAt(i, tmpMatrix);
      ringMesh.setColorAt(i, tmpColor.copy(slot.color).multiplyScalar((1 - k) * 2.4));
    }
    ringMesh.instanceMatrix.needsUpdate = true;
    ringMesh.instanceColor.needsUpdate = true;
  }

  // ---------- drain ----------
  // The mouth of the vault: a brass lip with teeth and a soft well of light
  // that flares as a comet falls toward it.
  const drainGroup = new THREE.Group();
  drainGroup.position.set(0, BOARD.minY - 0.32, 0.5);
  boardGroup.add(drainGroup);
  const drainLip = new THREE.Mesh(
    new THREE.BoxGeometry(BOARD.maxX - BOARD.minX + 0.5, 0.05, 0.16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.9, 0.6, 0.25) }),
  );
  drainLip.position.y = -0.1;
  drainGroup.add(drainLip);
  const toothMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.75, 0.5, 0.2) });
  for (let i = 0; i < 9; i += 1) {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.2, 4), toothMat);
    tooth.position.set(-4.4 + i * 1.1, 0.02, 0);
    drainGroup.add(tooth);
  }
  const drainGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex,
    color: new THREE.Color().setRGB(0.25, 0.5, 0.95),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.4,
  }));
  drainGlow.position.set(0, 0.12, 0.2);
  drainGlow.scale.set(10, 1.6, 1);
  drainGroup.add(drainGlow);

  // The vault gate: a sliding aperture on the drain. A comet that falls
  // through it is recovered; it dims once the stage's catches are spent.
  const gateGroup = new THREE.Group();
  gateGroup.position.set(0, BOARD.minY + 0.18, 0.9);
  gateGroup.visible = false;
  boardGroup.add(gateGroup);
  const gateMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setRGB(0.5, 1.6, 1.9),
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const gateRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.022, 8, 40), gateMat);
  gateGroup.add(gateRing);
  const gateInner = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.01, 6, 28), gateMat);
  gateGroup.add(gateInner);
  const gateGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex,
    color: new THREE.Color().setRGB(0.3, 0.9, 1.2),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.5,
  }));
  gateGlow.scale.set(1.6, 1.2, 1);
  gateGroup.add(gateGlow);

  function setGate(x, active) {
    gateGroup.visible = true;
    gateGroup.position.x = x;
    gateMat.opacity = active ? 0.95 : 0.2;
    gateGlow.material.opacity = active ? 0.5 : 0.1;
  }

  // ---------- post ----------
  const triGeo = new THREE.BufferGeometry();
  triGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));

  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  function pass(fragment, uniforms) {
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: fragment,
      uniforms,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(triGeo, material);
    mesh.frustumCulled = false;
    const s = new THREE.Scene();
    s.add(mesh);
    return { scene: s, uniforms };
  }

  const size = new THREE.Vector2();
  renderer.getDrawingBufferSize(size);
  const sceneRT = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: targetType,
    depthBuffer: true,
    samples: renderer.capabilities.isWebGL2 ? 4 : 0,
  });
  // The scene target is upscaled as whole pixels, never filtered.
  sceneRT.texture.minFilter = THREE.NearestFilter;
  sceneRT.texture.magFilter = THREE.NearestFilter;
  sceneRT.texture.generateMipmaps = false;
  const brightRT = new THREE.WebGLRenderTarget(size.x / 2, size.y / 2, { type: targetType, depthBuffer: false });
  const blurA = new THREE.WebGLRenderTarget(size.x / 2, size.y / 2, { type: targetType, depthBuffer: false });
  const blurB = new THREE.WebGLRenderTarget(size.x / 2, size.y / 2, { type: targetType, depthBuffer: false });

  const brightPass = pass(BRIGHT_FRAG, {
    tScene: { value: sceneRT.texture },
    uThreshold: { value: threshold },
    uKnee: { value: 0.55 },
  });
  const blurPass = pass(BLUR_FRAG, {
    tInput: { value: brightRT.texture },
    uDirection: { value: new THREE.Vector2(1 / (size.x / 2), 0) },
  });
  const composite = pass(COMPOSITE_FRAG, {
    tScene: { value: sceneRT.texture },
    tBloom: { value: blurB.texture },
    uBloom: { value: bloom ? 1.35 : 0 },
    uFlash: { value: 0 },
    uExposure: { value: 1.12 },
    uTime: { value: 0 },
    uPixel: { value: 1 },
    uPixelRes: { value: new THREE.Vector2(1, 1) },
  });

  let bloomEnabled = bloom;
  function setBloom(on) {
    bloomEnabled = on;
    composite.uniforms.uBloom.value = on ? 1.35 : 0;
  }

  // Pixel mode: the world renders into a low-res target and is upscaled as
  // hard blocks; the DOM HUD above it stays crisp, which is what keeps the
  // look deliberate rather than blurry.
  let pixelated = true;
  const pixelSize = () => Math.max(2, Math.round(window.innerWidth / 680));
  function setPixel(on) {
    pixelated = Boolean(on);
    composite.uniforms.uPixel.value = pixelated ? 1 : 0;
    resize();
  }

  function runPass(p, target) {
    renderer.setRenderTarget(target);
    renderer.render(p.scene, ortho);
  }

  // ---------- camera / aim ----------
  let aim = 0;
  let aiming = true;
  const edgeL = new THREE.Vector3();
  const edgeR = new THREE.Vector3();
  let projected = false;

  function projectEdges() {
    edgeL.set(BOARD.minX + 0.45, BOARD.spawnY, 0.9).project(camera);
    edgeR.set(BOARD.maxX - 0.45, BOARD.spawnY, 0.9).project(camera);
    projected = true;
  }

  function aimFromScreen(px) {
    if (!projected) projectEdges();
    const w = window.innerWidth;
    const lx = (edgeL.x * 0.5 + 0.5) * w;
    const rx = (edgeR.x * 0.5 + 0.5) * w;
    const t = Math.min(1, Math.max(0, (px - lx) / Math.max(1, rx - lx)));
    return THREE.MathUtils.lerp(BOARD.minX + 0.45, BOARD.maxX - 0.45, t);
  }

  function setAim(x) {
    aim = x;
    launcher.position.x = x;
    for (let i = 0; i < AIM_DOTS; i += 1) {
      const t = (i + 1) * 0.045;
      aimPositions[i * 3] = x;
      aimPositions[i * 3 + 1] = BOARD.spawnY - 0.35 - 1.6 * t - 8.75 * t * t;
      aimPositions[i * 3 + 2] = 0.6;
    }
    aimGeo.attributes.position.needsUpdate = true;
  }

  function setAiming(on) {
    aiming = on;
    launcher.visible = on;
    aimArc.visible = on;
  }

  const projVec = new THREE.Vector3();
  function project(x, y, z = 0.9) {
    projVec.set(x, y, z).project(camera);
    return {
      x: (projVec.x * 0.5 + 0.5) * window.innerWidth,
      y: (-projVec.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  // ---------- shake / flash ----------
  let shakeAmt = 0;
  let flashAmt = 0;
  let flashDecay = 4;
  let reduceMotion = typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

  function setReducedMotion(on) {
    reduceMotion = Boolean(on) || (typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches));
  }
  function shake(amount) { shakeAmt = Math.max(shakeAmt, reduceMotion ? amount * 0.15 : amount); }
  function flash(amount, decay = 4) { flashAmt = Math.max(flashAmt, reduceMotion ? amount * 0.5 : amount); flashDecay = decay; }

  // ---------- resize ----------
  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    camera.aspect = w / h;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const fitHeight = 8.2 / tan;
    const fitWidth = 5.5 / (tan * camera.aspect);
    camBase.z = Math.max(18.5, fitHeight, fitWidth);
    camera.position.copy(camBase);
    camera.updateProjectionMatrix();
    projectEdges();

    renderer.getDrawingBufferSize(size);
    const pixel = pixelated ? pixelSize() : 1;
    const rw = Math.max(1, Math.floor(window.innerWidth / pixel));
    const rh = Math.max(1, Math.floor(window.innerHeight / pixel));
    sceneRT.setSize(rw, rh);
    brightRT.setSize(Math.max(1, Math.floor(rw / 2)), Math.max(1, Math.floor(rh / 2)));
    blurA.setSize(Math.max(1, Math.floor(rw / 2)), Math.max(1, Math.floor(rh / 2)));
    blurB.setSize(Math.max(1, Math.floor(rw / 2)), Math.max(1, Math.floor(rh / 2)));
    composite.uniforms.uPixelRes.value.set(rw, rh);
    blurPass.uniforms.uDirection.value.set(1 / Math.max(1, rw / 2), 0);
  }
  window.addEventListener("resize", resize);
  resize();

  // ---------- frame ----------
  let time = 0;
  let dustClock = 0;
  function render(dt, balls) {
    time += dt;
    backMat.uniforms.uTime.value = time;
    composite.uniforms.uTime.value = time;

    // Slow motes so the empty board still breathes.
    dustClock += dt;
    if (!reduceMotion && dustClock > 0.09) {
      dustClock = 0;
      spawnParticle({
        x: (Math.random() - 0.5) * 9.4,
        y: (Math.random() - 0.5) * 14,
        z: Math.random() * 0.5,
        vx: (Math.random() - 0.5) * 0.08,
        vy: 0.1 + Math.random() * 0.18,
        life: 2.5 + Math.random() * 2.5,
        size: 0.03 + Math.random() * 0.035,
        drag: 0.995,
        r: 0.12, g: 0.16, b: 0.4,
      });
    }

    stars.rotation.z += dt * 0.004;
    nebula.position.x = Math.sin(time * 0.05) * 0.4;
    pegClock = time;

    syncPegs(dt);
    setBalls(balls ?? []);
    for (const ball of balls ?? []) trail(ball, dt);
    updateParticles(dt);
    updateRings(dt);

    // Armillary launcher: a bead orbits the rings while the instrument turns.
    const orbit = time * 1.3;
    bead.position.set(Math.cos(orbit) * 0.3, Math.sin(orbit) * 0.3, 0.02);
    armRing.rotation.z = time * 0.4;

    // The drain well flares as a comet falls toward it.
    const nearDrain = (balls ?? []).reduce((m, b) => (b.alive ? Math.max(m, 1 - Math.max(0, (b.y - BOARD.minY) / 3.2)) : m), 0);
    drainGlow.material.opacity = 0.3 + nearDrain * 0.7;
    drainGlow.scale.set(10 + nearDrain * 2.5, 1.6 + nearDrain * 1.3, 1);

    // Gate: two counter-rotating rings and a slow pulse.
    gateRing.rotation.z = time * 0.9;
    gateInner.rotation.z = -time * 1.5;
    gateRing.scale.setScalar(1 + Math.sin(time * 4) * 0.06);

    // Camera: subtle parallax follow plus shake.
    const lead = balls?.find((b) => b.alive);
    const targetX = lead ? lead.x * 0.05 : aim * 0.02;
    const targetY = lead ? lead.y * 0.03 : 0;
    shakeAmt *= Math.exp(-dt * 8);
    flashAmt *= Math.exp(-dt * flashDecay);
    camera.position.x += (camBase.x + targetX - camera.position.x) * Math.min(1, dt * 6) + (Math.random() - 0.5) * shakeAmt;
    camera.position.y += (camBase.y + targetY - camera.position.y) * Math.min(1, dt * 6) + (Math.random() - 0.5) * shakeAmt;
    camera.position.z = camBase.z;
    camera.lookAt(lookAt.x, lookAt.y + (lead ? lead.y * 0.015 : 0), lookAt.z);
    composite.uniforms.uFlash.value = flashAmt;

    renderer.setRenderTarget(sceneRT);
    renderer.clear();
    renderer.render(scene, camera);

    if (bloomEnabled) {
      runPass(brightPass, brightRT);
      blurPass.uniforms.tInput.value = brightRT.texture;
      blurPass.uniforms.uDirection.value.set(1 / (size.x / 2), 0);
      runPass(blurPass, blurA);
      blurPass.uniforms.tInput.value = blurA.texture;
      blurPass.uniforms.uDirection.value.set(0, 1 / (size.y / 2));
      runPass(blurPass, blurB);
      blurPass.uniforms.tInput.value = blurB.texture;
      blurPass.uniforms.uDirection.value.set(1 / (size.x / 2), 0);
      runPass(blurPass, blurA);
      blurPass.uniforms.tInput.value = blurA.texture;
      blurPass.uniforms.uDirection.value.set(0, 1 / (size.y / 2));
      runPass(blurPass, blurB);
    }
    composite.uniforms.tBloom.value = bloomEnabled ? blurB.texture : brightRT.texture;
    runPass(composite, null);
  }

  function dispose() {
    window.removeEventListener("resize", resize);
    renderer.dispose();
  }

  return {
    renderer, scene, camera, boardGroup,
    setStage, syncPegs, setBalls, trail, burst, ring, shake, flash, setSkin,
    setAim, setAiming, setGate, aimFromScreen, project, resize, render, dispose, setBloom, setPixel, setReducedMotion,
    glowTex,
  };
}
