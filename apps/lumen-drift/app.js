import * as THREE from "./three.module.min.js?v=3e690ac7d1";

(() => {
  "use strict";

  // We write raw palette colors straight to custom shaders, so keep the
  // pipeline in simple sRGB-ish values instead of linear color management.
  THREE.ColorManagement.enabled = false;

  // ---------- DOM ----------
  const canvas = document.getElementById("scene");
  const intro = document.getElementById("intro");
  const startBtn = document.getElementById("start-btn");
  const scoreChip = document.getElementById("score-chip");
  const scoreEl = document.getElementById("score");
  const soundBtn = document.getElementById("sound-btn");
  const tip = document.getElementById("tip");

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
  const rand = (a, b) => a + Math.random() * (b - a);

  // ---------- Palettes ----------
  const PALETTES = [
    { accent: 0x5eead4, secondary: 0x8b5cf6, deep: 0x050a14, horizon: 0x18285e, orb: 0x9cfff0 },
    { accent: 0xf472b6, secondary: 0xfb923c, deep: 0x120711, horizon: 0x4a1d5c, orb: 0xffc4e3 },
    { accent: 0x93c5fd, secondary: 0x34d399, deep: 0x041019, horizon: 0x0e4a5c, orb: 0xb5e1ff },
    { accent: 0xfde68a, secondary: 0xf472b6, deep: 0x140b05, horizon: 0x5b2a1e, orb: 0xfff0b8 },
  ];
  const PALETTE_STEP = 5;

  const curAccent = new THREE.Color(PALETTES[0].accent);
  const curSecondary = new THREE.Color(PALETTES[0].secondary);
  const curDeep = new THREE.Color(PALETTES[0].deep);
  const curHorizon = new THREE.Color(PALETTES[0].horizon);
  const curOrb = new THREE.Color(PALETTES[0].orb);

  const targetAccent = new THREE.Color(PALETTES[0].accent);
  const targetSecondary = new THREE.Color(PALETTES[0].secondary);
  const targetDeep = new THREE.Color(PALETTES[0].deep);
  const targetHorizon = new THREE.Color(PALETTES[0].horizon);
  const targetOrb = new THREE.Color(PALETTES[0].orb);

  function setTargetPalette(index) {
    const p = PALETTES[index % PALETTES.length];
    targetAccent.setHex(p.accent);
    targetSecondary.setHex(p.secondary);
    targetDeep.setHex(p.deep);
    targetHorizon.setHex(p.horizon);
    targetOrb.setHex(p.orb);
  }

  function snapPalette(index) {
    const p = PALETTES[index % PALETTES.length];
    curAccent.setHex(p.accent);
    curSecondary.setHex(p.secondary);
    curDeep.setHex(p.deep);
    curHorizon.setHex(p.horizon);
    curOrb.setHex(p.orb);
  }

  // ---------- Renderer ----------
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: "high-performance",
    });
  } catch (err) {
    const title = document.getElementById("intro-title");
    if (title) title.textContent = "WebGL needed";
    const fine = document.querySelector(".fine");
    if (fine) fine.textContent = "This experiment needs a browser with WebGL enabled.";
    return;
  }

  renderer.setClearColor(0x050a14, 1);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, 0.1, 700);

  let pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
  const uPixelRatio = { value: pixelRatio };

  // ---------- Sky ----------
  const skyVert = `
    varying vec3 vDir;
    void main() {
      vDir = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const skyFrag = `
    uniform float uTime;
    uniform float uPulse;
    uniform vec3 uAccent;
    uniform vec3 uSecondary;
    uniform vec3 uDeep;
    uniform vec3 uHorizon;
    varying vec3 vDir;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 345.45));
      p += dot(p, p + 34.345);
      return fract(p.x * p.y);
    }

    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    void main() {
      vec3 d = normalize(vDir);
      float y = d.y;

      vec3 col = mix(uHorizon, uDeep, smoothstep(-0.02, 0.62, y));
      col = mix(col * 0.4, col, smoothstep(-0.4, 0.0, y));

      // Aurora curtains
      vec2 p = d.xz / max(0.22, abs(y) + 0.38);
      float n = vnoise(vec2(p.x * 0.65 + uTime * 0.035, p.y * 0.35 - uTime * 0.02));
      n += 0.5 * vnoise(vec2(p.x * 1.3 - uTime * 0.05, p.y * 0.7 + 4.2));
      float band1 = sin(p.y * 2.6 + n * 2.2 + p.x * 0.55 + uTime * 0.12);
      float r1 = smoothstep(0.6, 0.98, band1) * smoothstep(0.02, 0.28, y) * (1.0 - smoothstep(0.55, 0.86, y));
      float band2 = sin(p.y * 1.9 - n * 1.8 - uTime * 0.1 + 1.7);
      float r2 = smoothstep(0.66, 0.98, band2) * smoothstep(0.0, 0.22, y) * (1.0 - smoothstep(0.45, 0.78, y));
      col += uAccent * r1 * 0.34 + uSecondary * r2 * 0.28;

      // Stars
      vec2 sp = d.xz / (abs(y) + 0.35) * 24.0;
      vec2 cell = floor(sp);
      float rnd = hash21(cell);
      float star = step(0.93, rnd) * smoothstep(0.34, 0.0, length(fract(sp) - 0.5));
      star *= 0.55 + 0.45 * sin(uTime * 1.4 + rnd * 30.0);
      col += vec3(0.72, 0.86, 1.0) * star * smoothstep(0.05, 0.3, y) * 0.9;

      // Distant eclipse-like light source ahead
      vec3 orbDir = normalize(vec3(0.2, 0.16, -1.0));
      float od = max(dot(d, orbDir), 0.0);
      float halo = pow(max(od, 0.0001), 70.0) * 0.45 + pow(max(od, 0.0001), 500.0) * 0.9;
      col += mix(uAccent, vec3(1.0, 0.94, 0.86), 0.55) * halo * 0.5;
      float disk = smoothstep(0.99962, 0.99984, od);
      float rim = smoothstep(0.99938, 0.99962, od) * (1.0 - disk);
      col = mix(col, vec3(0.012, 0.018, 0.035), disk);
      col += mix(uAccent, uSecondary, 0.35) * rim * 0.85;

      col *= 1.0 + uPulse * 0.18;
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const skyUniforms = {
    uTime: { value: 0 },
    uPulse: { value: 0 },
    uAccent: { value: curAccent },
    uSecondary: { value: curSecondary },
    uDeep: { value: curDeep },
    uHorizon: { value: curHorizon },
  };

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      side: THREE.BackSide,
      depthWrite: false,
    })
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  // ---------- Canyon terrain ----------
  const terrainVert = `
    uniform float uScroll;
    uniform float uTime;
    varying vec3 vNormal;
    varying vec3 vPos;
    varying float vH;
    varying float vDepth;

    float canyonCenter(float z) {
      return sin(z * 0.015) * 5.0 + sin(z * 0.033 + 1.0) * 2.2;
    }

    float terrainHeight(vec2 q) {
      float x = q.x;
      float z = q.y;
      float dx = abs(x - canyonCenter(z));
      float t = max(0.0, (dx - 7.0) / 8.0);
      float ridge = t * sqrt(t) * (11.0 + 2.4 * sin(z * 0.07 + x * 0.11) + 1.3 * sin(z * 0.031 - 0.7));
      float floorMask = 1.0 - smoothstep(6.3, 9.5, dx);
      float dune = sin(z * 0.23 + x * 0.42) * 0.16 + sin(z * 0.11 - x * 0.65) * 0.11;
      float breathe = sin(z * 0.42 + x * 0.28 + uTime * 1.1) * 0.05;
      return ridge + (dune + breathe) * floorMask;
    }

    void main() {
      vec3 p = position;
      vec2 q = vec2(p.x, p.z - uScroll);
      float h = terrainHeight(q);
      float e = 0.35;
      float hx = terrainHeight(q + vec2(e, 0.0));
      float hz = terrainHeight(q + vec2(0.0, e));
      vNormal = normalize(vec3(-(hx - h) / e, 1.0, -(hz - h) / e));
      p.y = h;
      vH = h;
      vPos = vec3(q.x, h, q.y);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }
  `;

  const terrainFrag = `
    uniform float uPulse;
    uniform vec3 uAccent;
    uniform vec3 uSecondary;
    uniform vec3 uDeep;
    uniform vec3 uHorizon;
    varying vec3 vNormal;
    varying vec3 vPos;
    varying float vH;
    varying float vDepth;

    void main() {
      vec3 n = normalize(vNormal);
      float slope = 1.0 - clamp(n.y, 0.0, 1.0);
      float light = max(dot(n, normalize(vec3(0.25, 0.9, 0.35))), 0.0);
      vec3 col = uDeep * (0.75 + light * 0.95);
      col += uSecondary * pow(light, 3.0) * 0.07;

      float wall = smoothstep(0.18, 0.8, slope);
      float hFac = smoothstep(0.5, 10.0, vH);
      col += mix(uSecondary, uAccent, hFac) * wall * (0.24 + 0.26 * hFac);

      // Glowing grid in world space
      vec2 g = vPos.xz;
      float lx = abs(fract(g.x * 0.22 + 0.5) - 0.5);
      float lz = abs(fract(g.y * 0.22 + 0.5) - 0.5);
      float grid = max(1.0 - smoothstep(0.0, 0.055, lx), 1.0 - smoothstep(0.0, 0.055, lz));

      // Contour lines on the canyon walls
      float ch = fract(vH * 0.5 + 0.02);
      float contour = 1.0 - smoothstep(0.0, 0.06, min(ch, 1.0 - ch));
      contour *= smoothstep(0.25, 1.5, vH);

      float far = smoothstep(70.0, 190.0, vDepth);
      col += uAccent * grid * (0.16 + wall * 0.55) * (1.0 - far * 0.65);
      col += mix(uAccent, uSecondary, 0.55) * contour * (0.08 + wall * 0.6) * (1.0 - far * 0.5);
      col += uAccent * wall * uPulse * 0.4;

      float fog = smoothstep(60.0, 200.0, vDepth);
      col = mix(col, uHorizon, fog);
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const terrainUniforms = {
    uScroll: { value: 0 },
    uTime: { value: 0 },
    uPulse: { value: 0 },
    uAccent: { value: curAccent },
    uSecondary: { value: curSecondary },
    uDeep: { value: curDeep },
    uHorizon: { value: curHorizon },
  };

  const terrainGeo = new THREE.PlaneGeometry(100, 440, 64, 110);
  terrainGeo.rotateX(-Math.PI / 2);
  terrainGeo.translate(0, 0, -190);

  const terrain = new THREE.Mesh(
    terrainGeo,
    new THREE.ShaderMaterial({
      uniforms: terrainUniforms,
      vertexShader: terrainVert,
      fragmentShader: terrainFrag,
      side: THREE.DoubleSide,
    })
  );
  terrain.frustumCulled = false;
  scene.add(terrain);

  const canyonCenter = (z) => Math.sin(z * 0.015) * 5.0 + Math.sin(z * 0.033 + 1.0) * 2.2;

  // ---------- Ship ----------
  function makeGlowTexture() {
    const size = 128;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.22, "rgba(255,255,255,0.55)");
    g.addColorStop(0.55, "rgba(255,255,255,0.13)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(c);
  }

  const ship = new THREE.Group();
  scene.add(ship);

  const shipBodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: curAccent,
    emissiveIntensity: 0.85,
    metalness: 0.35,
    roughness: 0.28,
    flatShading: true,
  });
  const shipBody = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), shipBodyMat);
  shipBody.scale.set(0.82, 0.44, 2.15);
  ship.add(shipBody);

  const canopyMat = new THREE.MeshBasicMaterial({ color: 0xeafffb });
  const canopy = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), canopyMat);
  canopy.scale.set(0.9, 0.62, 1.55);
  canopy.position.set(0, 0.16, -0.55);
  ship.add(canopy);

  const wingMat = new THREE.MeshBasicMaterial({
    color: curSecondary,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  function makeWing(sign) {
    const geo = new THREE.BufferGeometry();
    const verts = new Float32Array([
      sign * 0.16, 0.0, -0.3,
      sign * 1.7, 0.02, 0.62,
      sign * 0.28, 0.0, 0.95,
      sign * 1.7, 0.02, 0.62,
      sign * 1.42, 0.62, 0.8,
      sign * 0.85, 0.02, 0.9,
    ]);
    geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, wingMat);
  }
  ship.add(makeWing(1), makeWing(-1));

  const glowMat = new THREE.SpriteMaterial({
    map: makeGlowTexture(),
    color: curAccent,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const shipGlow = new THREE.Sprite(glowMat);
  shipGlow.scale.set(4.2, 4.2, 1);
  shipGlow.position.set(0, 0, 0.35);
  ship.add(shipGlow);

  scene.add(new THREE.AmbientLight(0xffffff, 1.25));
  const shipLight = new THREE.PointLight(curAccent, 10, 18, 2);
  shipLight.position.set(0, 0.4, -0.6);
  ship.add(shipLight);

  // ---------- Glowing quest orbs ----------
  const ORB_COUNT = 16;
  const orbGeo = new THREE.BufferGeometry();
  const orbPositions = new Float32Array(ORB_COUNT * 3);
  const orbSizes = new Float32Array(ORB_COUNT);
  const orbBaseSizes = new Float32Array(ORB_COUNT);
  for (let i = 0; i < ORB_COUNT; i++) {
    orbPositions[i * 3 + 1] = -999;
    orbBaseSizes[i] = rand(0.85, 1.3);
    orbSizes[i] = orbBaseSizes[i];
  }
  const orbAttrPos = new THREE.BufferAttribute(orbPositions, 3);
  orbAttrPos.setUsage(THREE.DynamicDrawUsage);
  orbGeo.setAttribute("position", orbAttrPos);
  orbGeo.setAttribute("aSize", new THREE.BufferAttribute(orbSizes, 1));

  const orbUniforms = {
    uColor: { value: curOrb },
    uPixelRatio,
    uPulse: { value: 0 },
  };

  const orbMat = new THREE.ShaderMaterial({
    uniforms: orbUniforms,
    vertexShader: `
      attribute float aSize;
      uniform float uPixelRatio;
      uniform float uPulse;
      varying float vFade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mv.z);
        gl_PointSize = aSize * uPixelRatio * (1.0 + uPulse * 0.28) * (150.0 / dist);
        gl_PointSize = min(gl_PointSize, 96.0 * uPixelRatio);
        vFade = 1.0 - smoothstep(215.0, 335.0, dist);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vFade;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv) * 2.0;
        float halo = pow(max(0.0, 1.0 - d), 2.6);
        float core = smoothstep(0.34, 0.0, d);
        float ring = smoothstep(0.64, 0.52, d) * smoothstep(0.3, 0.42, d);
        float a = (halo * 0.85 + core + ring * 0.35) * vFade;
        vec3 col = uColor * (halo * 0.8 + core * 1.4 + ring * 0.7);
        gl_FragColor = vec4(col, min(a, 1.0));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const orbPoints = new THREE.Points(orbGeo, orbMat);
  orbPoints.frustumCulled = false;
  scene.add(orbPoints);

  const orbs = Array.from({ length: ORB_COUNT }, () => ({
    worldZ: 0,
    x: 0,
    y: 4,
    phase: 0,
  }));
  let minOrbWorldZ = 0;

  function placeOrb(orb, worldZ) {
    orb.worldZ = worldZ;
    orb.x = canyonCenter(worldZ) + rand(-5, 5);
    orb.y = rand(2.1, 8.0);
    orb.phase = Math.random() * Math.PI * 2;
  }

  function initOrbs() {
    let z = -34;
    for (let i = 0; i < ORB_COUNT; i++) {
      z -= rand(14, 26);
      placeOrb(orbs[i], z);
    }
    minOrbWorldZ = orbs[ORB_COUNT - 1].worldZ;
  }

  function recycleOrb(orb) {
    const z = minOrbWorldZ - rand(14, 26);
    minOrbWorldZ = z;
    placeOrb(orb, z);
  }

  // ---------- Particles (trail + collect bursts) ----------
  const MAX_PARTICLES = 460;
  const particles = new Array(MAX_PARTICLES);
  for (let i = 0; i < MAX_PARTICLES; i++) {
    particles[i] = {
      life: 0, maxLife: 1, x: 0, y: -999, z: 0,
      vx: 0, vy: 0, vz: 0, size: 0,
      r: 0, g: 0, b: 0, drag: 1.4, gravity: 0,
    };
  }
  let particleCursor = 0;

  const pPositions = new Float32Array(MAX_PARTICLES * 3);
  const pColors = new Float32Array(MAX_PARTICLES * 3);
  const pSizes = new Float32Array(MAX_PARTICLES);
  const pLifes = new Float32Array(MAX_PARTICLES);
  for (let i = 0; i < MAX_PARTICLES; i++) pPositions[i * 3 + 1] = -999;

  const particleGeo = new THREE.BufferGeometry();
  const pPosAttr = new THREE.BufferAttribute(pPositions, 3);
  const pColAttr = new THREE.BufferAttribute(pColors, 3);
  const pSizeAttr = new THREE.BufferAttribute(pSizes, 1);
  const pLifeAttr = new THREE.BufferAttribute(pLifes, 1);
  pPosAttr.setUsage(THREE.DynamicDrawUsage);
  pColAttr.setUsage(THREE.DynamicDrawUsage);
  pSizeAttr.setUsage(THREE.DynamicDrawUsage);
  pLifeAttr.setUsage(THREE.DynamicDrawUsage);
  particleGeo.setAttribute("position", pPosAttr);
  particleGeo.setAttribute("aColor", pColAttr);
  particleGeo.setAttribute("aSize", pSizeAttr);
  particleGeo.setAttribute("aLife", pLifeAttr);

  const particleMat = new THREE.ShaderMaterial({
    uniforms: { uPixelRatio },
    vertexShader: `
      attribute float aSize;
      attribute float aLife;
      attribute vec3 aColor;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vLife;
      void main() {
        vColor = aColor;
        vLife = aLife;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mv.z);
        gl_PointSize = aSize * uPixelRatio * (260.0 / dist) * (0.45 + 0.55 * aLife);
        gl_PointSize = min(gl_PointSize, 96.0 * uPixelRatio);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vLife;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float halo = pow(max(0.0, 1.0 - d), 2.4);
        float core = smoothstep(0.4, 0.0, d);
        float a = (halo * 0.8 + core) * vLife;
        gl_FragColor = vec4(vColor * (halo * 0.75 + core * 1.35), min(a, 1.0));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const particlePoints = new THREE.Points(particleGeo, particleMat);
  particlePoints.frustumCulled = false;
  scene.add(particlePoints);

  function emitParticle(x, y, z, vx, vy, vz, life, size, r, g, b, drag, gravity) {
    const p = particles[particleCursor];
    particleCursor = (particleCursor + 1) % MAX_PARTICLES;
    p.life = p.maxLife = life;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.size = size;
    p.r = r; p.g = g; p.b = b;
    p.drag = drag; p.gravity = gravity;
  }

  function clearParticles() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      particles[i].life = 0;
      pPositions[i * 3 + 1] = -999;
      pLifes[i] = 0;
      pSizes[i] = 0;
    }
    pPosAttr.needsUpdate = true;
    pSizeAttr.needsUpdate = true;
    pLifeAttr.needsUpdate = true;
  }

  // ---------- Audio ----------
  let audio = null;
  let muted = false;
  const AMBIENT_SCALE = [293.66, 349.23, 392.0, 440.0, 523.25, 587.33, 698.46, 783.99];
  const CHIME_SCALE = [587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98];

  function initAudio() {
    if (audio) return audio;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    try {
      const ctx = new AudioCtor();
      const master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);

      const delay = ctx.createDelay(1.5);
      delay.delayTime.value = 0.44;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.36;
      const wet = ctx.createGain();
      wet.gain.value = 0.28;
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(master);

      const padFilter = ctx.createBiquadFilter();
      padFilter.type = "lowpass";
      padFilter.frequency.value = 480;
      padFilter.Q.value = 0.6;
      const padGain = ctx.createGain();
      padGain.gain.value = 0.085;
      padFilter.connect(padGain);
      padGain.connect(master);
      padGain.connect(delay);

      [73.42, 110.0, 146.83, 174.61].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        osc.type = "triangle";
        osc.frequency.value = freq;
        osc.detune.value = (i - 1.5) * 3.5;
        const g = ctx.createGain();
        g.gain.value = 0.24;
        osc.connect(g);
        g.connect(padFilter);
        osc.start();

        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.05 + i * 0.013;
        const lfoGain = ctx.createGain();
        lfoGain.gain.value = 0.06;
        lfo.connect(lfoGain);
        lfoGain.connect(g.gain);
        lfo.start();
      });

      const flfo = ctx.createOscillator();
      flfo.frequency.value = 0.045;
      const flfoGain = ctx.createGain();
      flfoGain.gain.value = 150;
      flfo.connect(flfoGain);
      flfoGain.connect(padFilter.frequency);
      flfo.start();

      const len = Math.floor(ctx.sampleRate * 4);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const nf = ctx.createBiquadFilter();
      nf.type = "bandpass";
      nf.frequency.value = 520;
      nf.Q.value = 0.5;
      const ng = ctx.createGain();
      ng.gain.value = 0.018;
      noise.connect(nf);
      nf.connect(ng);
      ng.connect(master);
      noise.start();

      audio = { ctx, master, delay, nextNote: ctx.currentTime + 0.4 };
      return audio;
    } catch (err) {
      audio = null;
      return null;
    }
  }

  function playTone(freq, when, dur, vol, type, send) {
    if (!audio) return;
    try {
      const ctx = audio.ctx;
      const osc = ctx.createOscillator();
      osc.type = type || "sine";
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(vol, when + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      osc.connect(g);
      g.connect(audio.master);
      if (send) g.connect(audio.delay);
      osc.start(when);
      osc.stop(when + dur + 0.06);
    } catch (err) {
      // Audio is best-effort.
    }
  }

  function scheduleAudio() {
    if (!audio || audio.ctx.state !== "running") return;
    const now = audio.ctx.currentTime;
    if (audio.nextNote < now) audio.nextNote = now + 0.15;
    while (audio.nextNote < now + 0.3) {
      if (!muted && started) {
        const f = AMBIENT_SCALE[Math.floor(Math.random() * AMBIENT_SCALE.length)];
        playTone(f, audio.nextNote, 1.8, 0.035, "sine", true);
        if (Math.random() < 0.35) {
          playTone(f * 2, audio.nextNote + 0.18, 1.1, 0.012, "sine", true);
        }
      }
      audio.nextNote += rand(0.9, 2.2);
    }
  }

  function playChime() {
    if (!audio) return;
    const now = audio.ctx.currentTime;
    const f = CHIME_SCALE[(score - 1) % CHIME_SCALE.length];
    playTone(f, now, 0.5, 0.11, "sine", true);
    playTone(f * 1.5, now + 0.07, 0.4, 0.05, "sine", true);
    playTone(f * 0.5, now, 0.24, 0.045, "triangle", false);
  }

  soundBtn.addEventListener("click", () => {
    muted = !muted;
    soundBtn.setAttribute("aria-pressed", String(muted));
    soundBtn.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound");
    if (audio) {
      audio.master.gain.setTargetAtTime(muted ? 0 : 0.5, audio.ctx.currentTime, 0.06);
    }
  });

  // ---------- State ----------
  let started = false;
  let score = 0;
  let scroll = 0;
  let speed = 12;
  let time = 0;
  let pulse = 0;
  let trailAccum = 0;
  let tipTimer = null;

  let shipX = canyonCenter(0);
  let shipY = 4.6;
  let vx = 0;
  let vy = 0;
  let bank = 0;
  let pitch = 0;
  let shipYaw = 0;
  let camX = shipX * 0.85;
  let camY = shipY * 0.55 + 3.3;
  let lookX = shipX * 0.9;
  let lookY = shipY * 0.7 + 1.25;
  let ix = 0;
  let iy = 0;

  const keys = new Set();
  const pointer = { active: false, id: null, startX: 0, startY: 0, dx: 0, dy: 0 };

  const KEYMAP = new Set(["arrowleft", "arrowright", "arrowup", "arrowdown", "a", "d", "w", "s"]);

  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (KEYMAP.has(k)) {
      if (started) e.preventDefault();
      keys.add(k);
      return;
    }
    if (!started && (k === "enter" || k === " ")) {
      e.preventDefault();
      startDrift();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.key.toLowerCase());
  });

  window.addEventListener("blur", () => keys.clear());

  canvas.addEventListener("pointerdown", (e) => {
    if (!started) return;
    if (pointer.active) return;
    pointer.active = true;
    pointer.id = e.pointerId;
    pointer.startX = e.clientX;
    pointer.startY = e.clientY;
    pointer.dx = 0;
    pointer.dy = 0;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    e.preventDefault();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!pointer.active || e.pointerId !== pointer.id) return;
    pointer.dx = clamp((e.clientX - pointer.startX) / 46, -1, 1);
    pointer.dy = clamp(-(e.clientY - pointer.startY) / 46, -1, 1);
    e.preventDefault();
  });

  function endPointer(e) {
    if (!pointer.active || e.pointerId !== pointer.id) return;
    pointer.active = false;
    pointer.id = null;
    pointer.dx = 0;
    pointer.dy = 0;
  }

  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);
  canvas.addEventListener("lostpointercapture", endPointer);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  // ---------- World helpers ----------
  function emitTrail() {
    const bob = Math.sin(time * 2.6) * 0.045;
    const r = curAccent.r * 0.7 + 0.3;
    const g = curAccent.g * 0.8 + 0.2;
    const b = curAccent.b * 0.8 + 0.2;
    emitParticle(
      shipX + rand(-0.18, 0.18),
      shipY + bob + rand(-0.1, 0.08),
      0.85 + rand(0, 0.2),
      -vx * 0.08 + rand(-0.4, 0.4),
      rand(-0.35, 0.25),
      speed * 0.5 + rand(0, 2.5),
      rand(0.45, 0.95),
      rand(0.1, 0.2),
      r, g, b, 1.4, 0
    );
  }

  function spawnBurst(x, y, z) {
    for (let i = 0; i < 28; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const sp = rand(2.0, 7.0);
      const bvx = Math.sin(phi) * Math.cos(theta) * sp;
      const bvy = Math.cos(phi) * sp * 0.9;
      const bvz = Math.sin(phi) * Math.sin(theta) * sp * 0.55 - 1.2;
      const mix = Math.random();
      let r, g, b;
      if (mix < 0.45) {
        r = curAccent.r; g = curAccent.g; b = curAccent.b;
      } else if (mix < 0.8) {
        r = curOrb.r; g = curOrb.g; b = curOrb.b;
      } else {
        r = 1; g = 1; b = 1;
      }
      emitParticle(x, y, z, bvx, bvy, bvz, rand(0.45, 0.95), rand(0.16, 0.34), r, g, b, 2.2, 0.4);
    }
  }

  function collectOrb(orb, localZ) {
    score += 1;
    scoreEl.textContent = String(score);
    scoreChip.classList.remove("pop");
    void scoreChip.offsetWidth;
    scoreChip.classList.add("pop");
    pulse = 1;
    spawnBurst(orb.x, orb.y, localZ);
    playChime();
    const paletteIndex = Math.floor(score / PALETTE_STEP) % PALETTES.length;
    setTargetPalette(paletteIndex);
    recycleOrb(orb);
  }

  function updateOrbs() {
    for (let i = 0; i < ORB_COUNT; i++) {
      const o = orbs[i];
      const lz = o.worldZ + scroll;
      if (lz > 9) {
        recycleOrb(o);
      } else if (started && lz > -2.4 && lz < 2.4) {
        const oy = o.y + Math.sin(time * 2 + o.phase) * 0.22;
        const dx = o.x - shipX;
        const dy = oy - shipY;
        if (dx * dx + dy * dy < 2.3 * 2.3) {
          collectOrb(o, lz);
        }
      }
    }
    for (let i = 0; i < ORB_COUNT; i++) {
      const o = orbs[i];
      orbPositions[i * 3] = o.x;
      orbPositions[i * 3 + 1] = o.y + Math.sin(time * 2 + o.phase) * 0.22;
      orbPositions[i * 3 + 2] = o.worldZ + scroll;
    }
    orbAttrPos.needsUpdate = true;
  }

  function updateParticles(dt) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.life = 0;
        pPositions[i * 3 + 1] = -999;
        pLifes[i] = 0;
        pSizes[i] = 0;
        continue;
      }
      const dragF = Math.exp(-p.drag * dt);
      p.vx *= dragF;
      p.vy *= dragF;
      p.vz *= dragF;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const f = p.life / p.maxLife;
      pPositions[i * 3] = p.x;
      pPositions[i * 3 + 1] = p.y;
      pPositions[i * 3 + 2] = p.z;
      pColors[i * 3] = p.r;
      pColors[i * 3 + 1] = p.g;
      pColors[i * 3 + 2] = p.b;
      pSizes[i] = p.size;
      pLifes[i] = f;
    }
    pPosAttr.needsUpdate = true;
    pColAttr.needsUpdate = true;
    pSizeAttr.needsUpdate = true;
    pLifeAttr.needsUpdate = true;
  }

  // ---------- Sizing & loop ----------
  let qualityScale = 1;
  let frameAccum = 0;
  let frameCount = 0;
  const clock = new THREE.Clock();

  function applySize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const base = Math.min(window.devicePixelRatio || 1, 1.75);
    pixelRatio = Math.max(1, base * qualityScale);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    uPixelRatio.value = pixelRatio;
    camera.aspect = w / h;
    camera.fov = camera.aspect < 0.8 ? 86 : 72;
    camera.updateProjectionMatrix();
  }

  function startDrift() {
    if (started) return;
    started = true;
    document.body.classList.add("playing");
    intro.classList.add("is-hidden");

    score = 0;
    scoreEl.textContent = "0";
    scroll = 0;
    shipX = canyonCenter(0);
    shipY = 4.6;
    vx = 0;
    vy = 0;
    bank = 0;
    pitch = 0;
    shipYaw = 0;
    camX = shipX * 0.85;
    camY = shipY * 0.55 + 3.3;
    lookX = shipX * 0.9;
    lookY = shipY * 0.7 + 1.25;
    setTargetPalette(0);
    snapPalette(0);
    pulse = 0.8;
    trailAccum = 0;
    keys.clear();
    pointer.active = false;
    pointer.id = null;
    pointer.dx = 0;
    pointer.dy = 0;

    initOrbs();
    clearParticles();

    audio = initAudio();
    if (audio) {
      if (audio.ctx.state === "suspended") audio.ctx.resume().catch(() => {});
      audio.nextNote = audio.ctx.currentTime + 0.5;
      audio.master.gain.setTargetAtTime(muted ? 0 : 0.5, audio.ctx.currentTime, 0.08);
    }

    tip.classList.remove("is-hidden");
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => tip.classList.add("is-hidden"), 7000);
  }

  function animate() {
    requestAnimationFrame(animate);
    const rawDt = clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    if (rawDt > 0 && rawDt < 0.25) {
      frameAccum += rawDt;
      frameCount += 1;
      if (frameCount >= 120) {
        const avg = frameAccum / frameCount;
        if (avg > 0.032 && qualityScale > 0.58) {
          qualityScale = Math.max(0.55, qualityScale - 0.22);
          applySize();
        }
        frameAccum = 0;
        frameCount = 0;
      }
    }
    time += dt;

    if (started) {
      ix = 0;
      iy = 0;
      if (keys.has("arrowleft") || keys.has("a")) ix -= 1;
      if (keys.has("arrowright") || keys.has("d")) ix += 1;
      if (keys.has("arrowup") || keys.has("w")) iy += 1;
      if (keys.has("arrowdown") || keys.has("s")) iy -= 1;
      if (pointer.active) {
        ix += pointer.dx;
        iy += pointer.dy;
      }
      ix = clamp(ix, -1, 1);
      iy = clamp(iy, -1, 1);
    } else {
      ix = 0;
      iy = 0;
    }

    if (started) {
      speed = 26 + Math.min(scroll * 0.012, 10);
      vx = damp(vx, ix * 15.5, 7, dt);
      vy = damp(vy, iy * 8.5, 7, dt);
      shipX += vx * dt;
      shipY += vy * dt;

      const center = canyonCenter(-scroll);
      const dx = shipX - center;
      const maxDx = 6.0;
      if (Math.abs(dx) > maxDx) {
        shipX = center + Math.sign(dx) * maxDx;
        vx *= 0.2;
      }
      if (shipY < 1.7) {
        shipY = 1.7;
        vy = Math.max(0, vy);
      }
      if (shipY > 11.4) {
        shipY = 11.4;
        vy = Math.min(0, vy);
      }
      scroll += speed * dt;
    } else {
      speed = 12;
      scroll += speed * dt;
      const center = canyonCenter(-scroll);
      const prevX = shipX;
      shipX = damp(shipX, center + Math.sin(time * 0.35) * 1.9, 2.4, dt);
      shipY = damp(shipY, 4.6 + Math.sin(time * 0.42) * 1.15, 2.0, dt);
      vx = dt > 0.0001 ? (shipX - prevX) / dt : 0;
      vy = 0;
    }

    const blend = 1 - Math.exp(-2.2 * dt);
    curAccent.lerp(targetAccent, blend);
    curSecondary.lerp(targetSecondary, blend);
    curDeep.lerp(targetDeep, blend);
    curHorizon.lerp(targetHorizon, blend);
    curOrb.lerp(targetOrb, blend);

    pulse = Math.max(0, pulse - dt * 1.7);
    skyUniforms.uTime.value = time;
    skyUniforms.uPulse.value = pulse;
    terrainUniforms.uScroll.value = scroll;
    terrainUniforms.uTime.value = time;
    terrainUniforms.uPulse.value = pulse;
    orbUniforms.uPulse.value = pulse;

    updateOrbs();

    const bob = Math.sin(time * 2.6) * 0.045;
    const bankTarget = -clamp(vx / 15.5, -1, 1) * 0.5;
    const pitchTarget = clamp(vy / 8.5, -1, 1) * 0.22;
    bank = damp(bank, bankTarget, 6, dt);
    pitch = damp(pitch, pitchTarget, 6, dt);
    shipYaw = damp(shipYaw, -clamp(vx / 15.5, -1, 1) * 0.16, 5, dt);
    ship.position.set(shipX, shipY + bob, 0.45);
    ship.rotation.set(pitch, shipYaw, bank);
    shipBodyMat.emissive.copy(curAccent);
    wingMat.color.copy(curSecondary);
    glowMat.color.copy(curAccent);
    shipLight.color.copy(curAccent);

    camX = damp(camX, shipX * 0.85, 4.2, dt);
    camY = damp(camY, shipY * 0.55 + 3.3, 4.2, dt);
    lookX = damp(lookX, shipX * 0.9 + ix * 1.5, 5, dt);
    lookY = damp(lookY, shipY * 0.7 + 1.25 + iy * 0.35, 5, dt);
    camera.position.set(camX, camY, 9.4);
    camera.lookAt(lookX, lookY, -18);
    camera.rotateZ(-ix * 0.035 + Math.sin(time * 0.35) * 0.006);
    sky.position.copy(camera.position);

    trailAccum += dt * (started ? 75 : 38);
    while (trailAccum >= 1) {
      trailAccum -= 1;
      emitTrail();
    }
    updateParticles(dt);
    scheduleAudio();

    renderer.render(scene, camera);
  }

  function onResize() {
    applySize();
  }

  initOrbs();
  applySize();
  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", () => setTimeout(applySize, 150));
  document.addEventListener("visibilitychange", () => {
    if (!audio) return;
    if (document.hidden) {
      audio.ctx.suspend().catch(() => {});
    } else if (started) {
      audio.ctx.resume().catch(() => {});
    }
  });
  startBtn.addEventListener("click", startDrift);
  animate();
})();
