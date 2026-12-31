// Nightfall presentation layer: Three.js scene, Clay-baked GLB arena kit,
// instanced Gloomlings and soul motes, blood-moon sky and camera. All gameplay
// comes from the Blood snapshot handed to updateAndRender().
import * as THREE from "three";
import { GLTFLoader } from "../vendor/GLTFLoader.js";

export const MAX_ENEMIES = 768;
export const ENEMY_OFF = 64;
export const ENEMY_STRIDE = 8;
export const MAX_PICKUPS = 48;
export const PICKUP_OFF = ENEMY_OFF + MAX_ENEMIES * ENEMY_STRIDE;
export const PICKUP_STRIDE = 5;
export const EVENT_OFF = PICKUP_OFF + MAX_PICKUPS * PICKUP_STRIDE;
export const EVENT_STRIDE = 6;
export const MAX_EVENTS = 96;
export const OUT_FLOATS = EVENT_OFF + MAX_EVENTS * EVENT_STRIDE;

export const ENEMY_KEYS = ["gloom-crawler", "gloom-leaper", "gloom-flutterer", "gloom-bloater"];
const TYPE_MAX = 720;

const TAU = Math.PI * 2;
const FOV = 36;

function url(path) {
  return new URL("../" + path, import.meta.url).href;
}

function damp(a, b, lambda, dt) {
  return a + (b - a) * (1 - Math.exp(-lambda * dt));
}

function loadGLTF(loader, path, onFraction) {
  return new Promise((resolve, reject) => {
    loader.load(
      url(path),
      (gltf) => resolve(gltf),
      (ev) => {
        if (ev && ev.lengthComputable && ev.total > 0) onFraction(ev.loaded / ev.total);
      },
      (err) => reject(new Error(`Could not load ${path}: ${err && err.message ? err.message : err}`))
    );
  });
}

function makeSky() {
  const uniforms = {
    uTop: { value: new THREE.Color(0x04030b) },
    uMid: { value: new THREE.Color(0x0f0a20) },
    uLow: { value: new THREE.Color(0x221236) },
    uHorizon: { value: new THREE.Color(0x3d1832) },
    uMoonColor: { value: new THREE.Color(0xffb199) },
    uMoonGlow: { value: new THREE.Color(0xff4060) },
    uMoonDir: { value: new THREE.Vector3(-0.05, 0.075, -0.996).normalize() },
    uTime: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uLow;
      uniform vec3 uHorizon;
      uniform vec3 uMoonColor;
      uniform vec3 uMoonGlow;
      uniform vec3 uMoonDir;
      uniform float uTime;
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float stars(vec2 sph, float density, float twinkle) {
        vec2 sc = sph * vec2(130.0, 190.0);
        vec2 cell = floor(sc);
        vec2 f = fract(sc) - 0.5;
        float h = hash21(cell);
        if (h < density) return 0.0;
        vec2 off = (vec2(fract(h * 13.7), fract(h * 71.3)) - 0.5) * 0.55;
        float d = length(f - off);
        float size = 0.035 + 0.045 * fract(h * 3.1);
        float tw = 0.65 + 0.35 * sin(uTime * (1.2 + twinkle) + h * 60.0);
        return smoothstep(size, 0.0, d) * tw;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uLow, smoothstep(-0.04, 0.025, h));
        col = mix(col, uMid, smoothstep(0.01, 0.12, h));
        col = mix(col, uTop, smoothstep(0.10, 0.32, h));

        // Two layers of moonlit stars, fading out near the horizon haze.
        vec2 sph = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0)));
        float starMask = smoothstep(0.0, 0.22, h);
        float st = stars(sph, 0.982, 0.9) + 0.6 * stars(sph * 1.73 + 3.7, 0.986, 1.4);
        col += vec3(0.78, 0.82, 1.0) * st * starMask * 0.85;

        // Stable aurora-like veil low on the horizon.
        float veil = sin(d.x * 5.0 + d.z * 3.0 + uTime * 0.15) * 0.5 + 0.5;
        col += vec3(0.26, 0.10, 0.28) * veil * smoothstep(0.02, 0.12, h) * (1.0 - smoothstep(0.12, 0.32, h)) * 0.18;

        // Blood moon and its crimson corona.
        vec3 md = normalize(uMoonDir);
        float mdot = dot(d, md);
        float mdisc = smoothstep(0.99842, 0.99862, mdot);
        float halo = pow(max(mdot, 0.0), 110.0) * 0.5 + pow(max(mdot, 0.0), 16.0) * 0.2;
        col += uMoonGlow * halo;
        float maria = 0.82 + 0.18 * sin(d.x * 58.0 + 1.2) * sin(d.y * 44.0 - 0.7);
        col = mix(col, uMoonColor * maria, mdisc);
        col += uMoonGlow * smoothstep(0.9979, 0.99858, mdot) * (1.0 - mdisc) * 0.55;

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(120, 48, 28), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  mesh.userData.uniforms = uniforms;
  return mesh;
}

function extractInstancedParts(root, max) {
  // Clone the template under an identity parent so matrixWorld is local to it.
  const clone = root.clone(true);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, 0, 0);
  clone.scale.set(1, 1, 1);
  clone.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(clone.matrixWorld).invert();
  const parts = [];
  clone.traverse((o) => {
    if (!o.isMesh) return;
    parts.push({
      geometry: o.geometry,
      material: o.material,
      local: inv.clone().multiply(o.matrixWorld),
      inst: null,
    });
  });
  for (const p of parts) {
    const inst = new THREE.InstancedMesh(p.geometry, p.material, max);
    inst.count = 0;
    inst.frustumCulled = false;
    inst.castShadow = true;
    inst.receiveShadow = false;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    p.inst = inst;
  }
  return parts;
}

function cloneModel(template) {
  return template.clone(true);
}

function setShadow(root, cast, receive) {
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = cast;
      o.receiveShadow = receive;
    }
  });
}

function nightTint(root, tint, emissive) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const next = mats.map((m) => {
      const c = m.clone();
      if (c.color) c.color.multiply(tint);
      if (c.emissive) {
        c.emissive.set(emissive);
        c.emissiveIntensity = 0.5;
      }
      return c;
    });
    o.material = Array.isArray(o.material) ? next : next[0];
  });
}

export async function createWorld(canvas, onProgress) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070511);
  scene.fog = new THREE.Fog(0x150e26, 30, 86);

  const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 240);
  scene.add(camera);

  // Lights: pale moon key, violet sky fill, crimson rim and a warm lantern pool.
  scene.add(new THREE.HemisphereLight(0x9f96e8, 0x1b1432, 1.35));
  const moonLight = new THREE.DirectionalLight(0xc7c2ff, 2.35);
  moonLight.position.set(-7.5, 12.5, 10.5);
  moonLight.target.position.set(0, 1.3, 0);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  moonLight.shadow.bias = -0.0005;
  moonLight.shadow.normalBias = 0.035;
  moonLight.shadow.camera.left = -10.5;
  moonLight.shadow.camera.right = 10.5;
  moonLight.shadow.camera.top = 9;
  moonLight.shadow.camera.bottom = -8;
  moonLight.shadow.camera.near = 1;
  moonLight.shadow.camera.far = 42;
  scene.add(moonLight, moonLight.target);
  const crimsonRim = new THREE.DirectionalLight(0xff4d6d, 0.95);
  crimsonRim.position.set(9, 5, -7);
  crimsonRim.target.position.set(0, 1.6, 0);
  scene.add(crimsonRim, crimsonRim.target);
  const fill = new THREE.DirectionalLight(0x7b6cff, 0.55);
  fill.position.set(8, 4, 9);
  fill.target.position.set(0, 1.5, 0);
  scene.add(fill, fill.target);
  const lanternLight = new THREE.PointLight(0xff9f5c, 26, 7.5, 2);
  lanternLight.position.set(0, 1.75, 0.7);
  scene.add(lanternLight);

  const sky = makeSky();
  scene.add(sky);

  // Load Clay-baked assets.
  const loader = new GLTFLoader();
  const files = [
    "assets/models/gloomfall-kit.glb",
    "assets/models/hoshi.glb",
    "assets/models/backdrop.glb",
  ];
  const progress = [0, 0, 0];
  const report = () => {
    if (onProgress) onProgress(progress.reduce((a, b) => a + b, 0) / files.length);
  };
  const gltfs = await Promise.all(files.map((f, i) => loadGLTF(loader, f, (p) => { progress[i] = Math.max(progress[i], p); report(); })));
  const [kitGltf, hoshiGltf, backdropGltf] = gltfs;

  const kit = kitGltf.scene;
  const kitTemplate = (name) => {
    const t = kit.getObjectByName(name);
    if (!t) throw new Error(`Baked kit is missing ${name}`);
    return t;
  };

  // Hoshi.
  const hoshiRoot = hoshiGltf.scene;
  hoshiRoot.position.set(-0.9, 0, 0);
  setShadow(hoshiRoot, true, false);
  scene.add(hoshiRoot);

  // Backdrop clouds and far islands, darkened for Nightfall.
  const backdrop = backdropGltf.scene;
  const cloudTemplates = [0, 1, 2].map((i) => {
    const t = backdrop.getObjectByName(`cloud${i}`);
    if (!t) throw new Error(`Baked backdrop is missing cloud${i}`);
    return t;
  });
  const farTemplates = [0, 1, 2].map((i) => {
    const t = backdrop.getObjectByName(`far${i}`);
    if (!t) throw new Error(`Baked backdrop is missing far${i}`);
    return t;
  });
  const clouds = [];
  const cloudSpecs = [
    [-11.8, 7.2, -16, 1.3, 0.7], [11.6, 6.8, -15, 1.25, 0.6],
    [-8.2, 6.0, -22, 1.15, 1.0, 2], [8.8, 10.4, -24, 1.4, 1.5, 2], [-15.0, 10.2, -25, 1.4, 0.8, 1],
    [15.0, 9.6, -23, 1.3, 1.2, 0], [-6.8, 11.4, -24, 1.1, 1.8, 0], [7.0, 6.6, -18, 1.0, 0.5, 1],
  ];
  const cloudTint = new THREE.Color(0.21, 0.19, 0.33);
  for (let i = 0; i < cloudSpecs.length; i++) {
    const s = cloudSpecs[i];
    const root = cloneModel(cloudTemplates[(s[5] || 0) % cloudTemplates.length]);
    nightTint(root, cloudTint, 0x120d24);
    root.position.set(s[0], s[1], s[2]);
    root.scale.multiplyScalar(s[3]);
    root.rotation.y = (i % 3) * 0.22 - 0.2;
    setShadow(root, false, false);
    scene.add(root);
    clouds.push({ root, baseX: s[0], baseY: s[1], speed: s[4], phase: i * 1.7 });
  }
  const farSpecs = [
    [-11.6, -2.2, -14.5, 1.25, 0], [11.4, -1.4, -15.5, 1.35, 1], [-8.0, 3.3, -19.5, 1.05, 2],
    [8.6, 3.7, -20.5, 1.15, 0], [0.4, -4.6, -21.0, 1.45, 1],
  ];
  const farIslands = [];
  const farTint = new THREE.Color(0.25, 0.27, 0.42);
  for (let i = 0; i < farSpecs.length; i++) {
    const s = farSpecs[i];
    const root = cloneModel(farTemplates[s[4] % farTemplates.length]);
    nightTint(root, farTint, 0x080a15);
    root.position.set(s[0], s[1], s[2]);
    root.scale.multiplyScalar(s[3]);
    setShadow(root, false, false);
    scene.add(root);
    farIslands.push({ root, baseY: s[1], phase: i * 1.4 });
  }

  // Instanced Gloomlings.
  const enemyTypes = ENEMY_KEYS.map((key) => {
    const parts = extractInstancedParts(kitTemplate(key), TYPE_MAX);
    for (const p of parts) scene.add(p.inst);
    return { key, parts };
  });

  // Instanced soul motes (core + additive halo).
  const moteCoreMat = new THREE.MeshBasicMaterial({ color: 0xf3deff, toneMapped: false });
  const moteHaloMat = new THREE.MeshBasicMaterial({
    color: 0x8f62ff, transparent: true, opacity: 0.3, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const moteCore = new THREE.InstancedMesh(new THREE.SphereGeometry(0.105, 12, 8), moteCoreMat, MAX_PICKUPS);
  const moteHalo = new THREE.InstancedMesh(new THREE.SphereGeometry(0.23, 14, 10), moteHaloMat, MAX_PICKUPS);
  for (const m of [moteCore, moteHalo]) {
    m.count = 0;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(m);
  }

  // Arena container (rebuilt only when a new seed changes the layout).
  const arenaGroup = new THREE.Group();
  scene.add(arenaGroup);
  let arenaKey = "";
  let arena = null;

  const tmpRoot = new THREE.Matrix4();
  const tmpPart = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpPos = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();

  function buildArena(s) {
    const rnd = (n) => Math.round(n * 100) / 100;
    const key = [s[25] | 0, s[26] | 0, s[27] | 0, rnd(s[28]), rnd(s[29]), rnd(s[30]), rnd(s[31])].join("|");
    if (key === arenaKey && arena) return;
    arenaKey = key;
    arenaGroup.clear();
    const cv = s[25] | 0;
    const lv = s[26] | 0;
    const rv = s[27] | 0;
    const leftX = s[28], leftY = s[29], rightX = s[30], rightY = s[31];
    const springLX = s[32], springRX = s[33], portalLX = s[34], portalRX = s[35];

    const center = cloneModel(kitTemplate(`kit-center-${cv % 4}`));
    center.position.set(0, 0, 0);
    setShadow(center, true, true);
    arenaGroup.add(center);

    const left = cloneModel(kitTemplate(`kit-side-${lv % 8}`));
    left.position.set(leftX, leftY, 0);
    setShadow(left, true, true);
    arenaGroup.add(left);

    const right = cloneModel(kitTemplate(`kit-side-${rv % 8}`));
    right.position.set(rightX, rightY, 0);
    setShadow(right, true, true);
    arenaGroup.add(right);

    // Eclipse Star Lantern shrine.
    const lanternRoot = cloneModel(kitTemplate("star-lantern"));
    lanternRoot.position.set(0, 0, -0.35);
    lanternRoot.scale.setScalar(0.92);
    setShadow(lanternRoot, true, true);
    arenaGroup.add(lanternRoot);
    const lanternStar = lanternRoot.getObjectByName("lanternStar");
    const lanternHalo = lanternRoot.getObjectByName("lanternHalo");

    // Crimson rift portals.
    const portals = [];
    for (const side of [-1, 1]) {
      const root = cloneModel(kitTemplate("rift-portal"));
      root.position.set(side < 0 ? portalLX : portalRX, side < 0 ? leftY : rightY, -0.72);
      root.scale.setScalar(0.88);
      setShadow(root, false, false);
      arenaGroup.add(root);
      portals.push({ root, side, phase: side < 0 ? 0.0 : 1.7 });
    }

    // Shadow springs.
    const springs = [];
    const springSpecs = [
      [springLX, leftY, 0.28, -1],
      [springRX, rightY, 0.28, 1],
    ];
    for (const sp of springSpecs) {
      const root = cloneModel(kitTemplate("gloom-spring"));
      root.position.set(sp[0], sp[1], sp[2]);
      root.scale.setScalar(0.95);
      setShadow(root, true, true);
      arenaGroup.add(root);
      const cap = root.getObjectByName("gloomSpringCap");
      springs.push({ root, cap, x: sp[0], y: sp[1], side: sp[3], bounce: 0 });
    }

    arena = { key, leftX, leftY, rightX, rightY, springLX, springRX, portalLX, portalRX, lanternRoot, lanternStar, lanternHalo, portals, springs, lanternFlash: 0, lanternPulse: 0, winTime: 0, loseTime: 0 };
  }

  function bounceSpringReset() {
    if (!arena) return;
    for (const sp of arena.springs) sp.bounce = 0;
    arena.lanternFlash = 0;
    arena.lanternPulse = 0;
  }

  function bounceSpringAt(x, y) {
    if (!arena) return;
    let best = null;
    let bd = 1.2;
    for (const sp of arena.springs) {
      const d = Math.abs(sp.x - x) + Math.abs(sp.y - y) * 0.5;
      if (d < bd) { bd = d; best = sp; }
    }
    if (best) best.bounce = 0.46;
  }

  // Camera state.
  const cam = {
    x: 0, y: 2.62, z: 13.8, baseZ: 13.8, shake: 0, mode: 0, modeT: 0,
  };

  function resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const halfW = 8.7;
    const tanHalf = Math.tan((FOV * Math.PI / 180) / 2);
    cam.baseZ = Math.min(25.5, Math.max(12.9, halfW / (camera.aspect * tanHalf)));
    cam.z = cam.baseZ;
  }
  resize();
  window.addEventListener("resize", resize);

  function addShake(amount) {
    cam.shake = Math.min(0.65, Math.max(cam.shake, amount));
  }

  function updateBackdrop(elapsed) {
    sky.userData.uniforms.uTime.value = elapsed;
    for (const c of clouds) {
      c.root.position.x = c.baseX + Math.sin(elapsed * 0.05 * c.speed + c.phase) * 0.9;
      c.root.position.y = c.baseY + Math.sin(elapsed * 0.16 + c.phase) * 0.22;
    }
    for (const f of farIslands) {
      f.root.position.y = f.baseY + Math.sin(elapsed * 0.2 + f.phase) * 0.12;
    }
  }

  function updateArena(dt, elapsed, s) {
    if (!arena) return;
    const wave = s[2] | 0;
    const hp = s[11] | 0;
    const hpMax = Math.max(1, s[12] | 0);
    const mode = s[0] | 0;
    // Lantern hover, pulse and hit flash.
    arena.lanternFlash = Math.max(0, arena.lanternFlash - dt * 2.8);
    arena.lanternPulse = Math.max(0, arena.lanternPulse - dt * 3.2);
    const aliveFrac = hp / hpMax;
    const bob = Math.sin(elapsed * 1.7) * 0.07;
    if (arena.lanternStar) {
      arena.lanternStar.position.y = 1.62 + bob;
      const spin = mode === 1 ? elapsed * 3.0 : Math.sin(elapsed * 0.85) * 0.6;
      arena.lanternStar.rotation.y = spin;
      const pulse = 1 + Math.max(0, arena.lanternPulse) * 0.35 + Math.sin(elapsed * 3.2) * 0.035;
      arena.lanternStar.scale.setScalar(pulse * (0.86 + 0.14 * aliveFrac));
    }
    if (arena.lanternHalo) {
      arena.lanternHalo.position.y = 1.62 + bob;
      arena.lanternHalo.rotation.z = elapsed * 0.45;
      arena.lanternHalo.scale.setScalar((1 + Math.sin(elapsed * 2.3) * 0.05 + arena.lanternPulse * 0.22) * (0.9 + 0.1 * aliveFrac));
    }
    if (lanternLight) {
      const flicker = 0.85 + 0.15 * Math.sin(elapsed * 7.3) * Math.sin(elapsed * 2.9);
      lanternLight.intensity = (mode === 2 ? 4 : 12 + 14 * aliveFrac) * flicker + arena.lanternPulse * 22;
    }
    // Portals swirl/pulse more as waves escalate.
    for (const p of arena.portals) {
      const intensity = 0.92 + wave * 0.03;
      p.root.scale.setScalar(0.88 * (1 + Math.sin(elapsed * 2.6 + p.phase) * 0.035) * intensity);
      p.root.rotation.z = Math.sin(elapsed * 1.3 + p.phase) * 0.05;
      p.root.rotation.y = Math.sin(elapsed * 0.7 + p.phase) * 0.12;
    }
    // Spring squash & stretch.
    for (const sp of arena.springs) {
      if (!sp.cap) continue;
      if (sp.bounce > 0) sp.bounce = Math.max(0, sp.bounce - dt);
      const phase = 1 - sp.bounce / 0.46;
      const comp = sp.bounce > 0 ? Math.sin(Math.min(1, phase) * Math.PI) : 0;
      const idle = Math.sin(elapsed * 2.1 + sp.side) * 0.012;
      sp.cap.position.y = 0.3 - comp * 0.115 + idle;
      sp.cap.scale.set(1 + comp * 0.16, 1 - comp * 0.4, 1 + comp * 0.16);
      sp.cap.rotation.z = Math.sin(elapsed * 1.5 + sp.side) * 0.025;
    }
  }

  function updateEnemies(s) {
    const counts = [0, 0, 0, 0];
    const alive = Math.min(MAX_ENEMIES, s[9] | 0);
    for (let k = 0; k < alive; k++) {
      const b = ENEMY_OFF + k * ENEMY_STRIDE;
      const typ = s[b] | 0;
      if (typ < 0 || typ > 3) continue;
      const x = s[b + 1], y = s[b + 2], z = s[b + 3];
      const phase = s[b + 4];
      const facing = s[b + 5];
      const mode = s[b + 6] | 0;
      const aux = s[b + 7];
      const stunned = aux < -0.01;
      const idx = counts[typ]++;
      if (idx >= TYPE_MAX) continue;

      let px = x, py = y, pz = z;
      let yaw = facing * 0.32;
      let tilt = 0;
      let sx = 1, sy = 1, sz = 1;

      if (typ === 2) {
        // Flutterer: bob, flap, tilt.
        py += 0.05 + Math.sin(phase * 2.2) * 0.11;
        const flap = Math.sin(phase * 9.0);
        sx = 0.88 + 0.16 * flap;
        sy = 1.0 - 0.05 * flap;
        tilt = Math.sin(phase * 2.6) * 0.12 + (mode === 2 ? -facing * 0.14 : 0);
        yaw = facing * 0.4;
        if (mode === 3) {
          px += Math.sin(phase * 7.0) * 0.025;
          sy *= 1 + Math.sin(phase * 5.0) * 0.035;
        }
      } else if (typ === 1) {
        // Leaper: springy silhouette; stretch while hopping.
        if (mode === 1) { sy = 1.12; sx = 0.94; sz = 0.94; tilt = facing * 0.2; }
        else { sy = 1 + Math.sin(phase * 2.0) * 0.05; }
        py += Math.abs(Math.sin(phase * 1.6)) * 0.015;
        if (mode === 3) { px += Math.sin(phase * 8.5) * 0.025; sy *= 1 + Math.sin(phase * 6.0) * 0.04; }
      } else if (typ === 3) {
        // Bloater: heavy waddle + pulse.
        const pulse = 1 + Math.sin(phase * 1.9) * 0.045;
        sx = pulse; sz = pulse; sy = 1 - Math.sin(phase * 1.9) * 0.035;
        tilt = Math.sin(phase * 1.9) * 0.045;
        yaw = facing * 0.24;
        if (mode === 3) { px += Math.sin(phase * 7.0) * 0.02; sy *= 1 + Math.sin(phase * 6.0) * 0.05; }
      } else {
        // Crawler.
        const waddle = Math.sin(phase * 2.4);
        sy = 1 + waddle * 0.055;
        sx = 1 - waddle * 0.03;
        tilt = waddle * 0.05;
        py += Math.abs(waddle) * 0.012;
        if (mode === 3) { px += Math.sin(phase * 9.0) * 0.026; sy *= 1 + Math.sin(phase * 7.0) * 0.045; }
      }

      if (stunned) {
        // Frozen mid-shiver while the Spirit Bell holds them.
        px += Math.sin(phase * 41.0) * 0.02;
        tilt += Math.sin(phase * 33.0) * 0.09;
        sy *= 0.9;
      }

      tmpEuler.set(0, yaw, tilt);
      tmpQuat.setFromEuler(tmpEuler);
      tmpPos.set(px, py + 0.02, pz);
      const base = typ === 3 ? 1.06 : 1.2;
      tmpScale.set(sx * base, sy * base, sz * base);
      tmpRoot.compose(tmpPos, tmpQuat, tmpScale);

      const parts = enemyTypes[typ].parts;
      for (let p = 0; p < parts.length; p++) {
        tmpPart.multiplyMatrices(tmpRoot, parts[p].local);
        parts[p].inst.setMatrixAt(idx, tmpPart);
      }
    }

    for (let t = 0; t < 4; t++) {
      const parts = enemyTypes[t].parts;
      const count = counts[t];
      for (const p of parts) {
        p.inst.count = count;
        p.inst.instanceMatrix.needsUpdate = true;
      }
    }
  }

  function updatePickups(s, elapsed) {
    const count = Math.min(MAX_PICKUPS, s[62] | 0);
    for (let k = 0; k < count; k++) {
      const b = PICKUP_OFF + k * PICKUP_STRIDE;
      const x = s[b], y = s[b + 1], z = s[b + 2];
      const value = s[b + 3] || 1;
      const phase = s[b + 4];
      const bob = Math.sin(elapsed * 2.7 + phase) * 0.07;
      const size = (value > 1 ? 1.3 : 1) * (0.9 + 0.14 * Math.sin(elapsed * 4.2 + phase));
      tmpEuler.set(0, elapsed * 1.8 + phase, 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpPos.set(x, y + 0.34 + bob, z + 0.15);
      tmpScale.set(size, size, size);
      tmpRoot.compose(tmpPos, tmpQuat, tmpScale);
      moteCore.setMatrixAt(k, tmpRoot);
      const pulse = size * (1.05 + 0.2 * Math.sin(elapsed * 3.1 + phase));
      tmpScale.set(pulse, pulse, pulse);
      tmpRoot.compose(tmpPos, tmpQuat, tmpScale);
      moteHalo.setMatrixAt(k, tmpRoot);
    }
    moteCore.count = count;
    moteHalo.count = count;
    moteCore.instanceMatrix.needsUpdate = true;
    moteHalo.instanceMatrix.needsUpdate = true;
  }

  function updateCamera(dt, mode) {
    const baseY = 2.62;
    let targetZ = cam.baseZ;
    let targetY = baseY;
    if (mode === 1) { targetZ = cam.baseZ * 0.88; targetY = 2.95; }
    else if (mode === 2) { targetZ = cam.baseZ * 1.04; targetY = 2.45; }
    cam.z = damp(cam.z, targetZ, 1.7, dt);
    cam.y = damp(cam.y, targetY, 1.7, dt);
    cam.shake = Math.max(0, cam.shake - dt * 2.6);
    const s = cam.shake * cam.shake;
    const sx = Math.sin(performance.now() * 0.071) * s * 0.38;
    const sy = Math.cos(performance.now() * 0.083) * s * 0.26;
    camera.position.set(cam.x + sx, cam.y + 1.42 + sy, cam.z);
    camera.lookAt(cam.x + sx * 0.35, cam.y + sy * 0.35, 0);
    sky.position.copy(camera.position);
  }

  function updateAndRender(dt, elapsed, s) {
    buildArena(s);
    updateBackdrop(elapsed);
    updateArena(dt, elapsed, s);
    updateEnemies(s);
    updatePickups(s, elapsed);
    updateCamera(dt, s[0] | 0);
    renderer.render(scene, camera);
  }

  function noteLanternHit() {
    if (!arena) return;
    arena.lanternFlash = 1;
    arena.lanternPulse = 1;
  }

  function pointScale() {
    return renderer.domElement.height / (2 * Math.tan((FOV * Math.PI / 180) / 2));
  }

  return {
    renderer, scene, camera, hoshiRoot, enemyTypes, arenaGroup,
    updateAndRender, buildArena, bounceSpringAt, bounceSpringReset, addShake, noteLanternHit, resize, pointScale,
    get arena() { return arena; },
    get camBaseZ() { return cam.baseZ; },
  };
}
