// Gloomfall presentation layer: Three.js scene, Clay-baked GLB arena kit,
// instanced Gloomlings, sky/backdrop and camera. All gameplay comes from the
// Blood snapshot handed to updateAndRender().
import * as THREE from "three";
import { GLTFLoader } from "../vendor/GLTFLoader.js";

export const MAX_ENEMIES = 768;
export const ENEMY_OFF = 64;
export const ENEMY_STRIDE = 8;
export const EVENT_OFF = ENEMY_OFF + MAX_ENEMIES * ENEMY_STRIDE;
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
    uTop: { value: new THREE.Color(0x475fdb) },
    uMid: { value: new THREE.Color(0x8b6fe6) },
    uLow: { value: new THREE.Color(0xff6fa9) },
    uHorizon: { value: new THREE.Color(0xff9ba8) },
    uSunColor: { value: new THREE.Color(0xffedb8) },
    uSunDir: { value: new THREE.Vector3(-0.27, 0.1, -0.96).normalize() },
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
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uLow, smoothstep(-0.035, 0.03, h));
        col = mix(col, uMid, smoothstep(0.015, 0.115, h));
        col = mix(col, uTop, smoothstep(0.10, 0.29, h));
        float s = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(s, 1100.0) * 2.3 + pow(s, 80.0) * 0.5 + pow(s, 9.0) * 0.14);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(120, 40, 24), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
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

export async function createWorld(canvas, onProgress) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xff9fb0);
  scene.fog = new THREE.Fog(0xefa9cf, 34, 96);

  const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 240);
  scene.add(camera);

  // Lights: warm key, cool-pink fill, lilac rim.
  scene.add(new THREE.HemisphereLight(0xffe9f3, 0x7a6cb8, 1.3));
  const sun = new THREE.DirectionalLight(0xffedcf, 2.9);
  sun.position.set(-9.5, 12.5, 11);
  sun.target.position.set(0, 1.3, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.035;
  sun.shadow.camera.left = -10.5;
  sun.shadow.camera.right = 10.5;
  sun.shadow.camera.top = 9;
  sun.shadow.camera.bottom = -8;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 42;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0xffb9d8, 0.72);
  fill.position.set(9, 5, 10);
  fill.target.position.set(0, 1.5, 0);
  scene.add(fill, fill.target);
  const rim = new THREE.DirectionalLight(0xb8a8ff, 0.9);
  rim.position.set(-3, 8, -10);
  rim.target.position.set(0, 2, 0);
  scene.add(rim, rim.target);

  const sky = makeSky();
  scene.add(sky);

  // Load Clay-baked assets.
  const loader = new GLTFLoader();
  const files = [
    "assets/models/gloomfall-kit.glb",
    "assets/models/hoshi.glb",
    "assets/models/spring.glb",
    "assets/models/backdrop.glb",
  ];
  const progress = [0, 0, 0, 0];
  const report = () => {
    if (onProgress) onProgress(progress.reduce((a, b) => a + b, 0) / files.length);
  };
  const gltfs = await Promise.all(files.map((f, i) => loadGLTF(loader, f, (p) => { progress[i] = Math.max(progress[i], p); report(); }).catch((e) => { throw e; })));
  const [kitGltf, hoshiGltf, springGltf, backdropGltf] = gltfs;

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

  // Backdrop clouds and islands (fixed arena camera: gentle drift + bob only).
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
    [-11.5, 7.2, -16, 1.35, 0.7], [0.8, 8.6, -19, 1.5, 1.3, 1], [10.8, 6.8, -15, 1.3, 0.6],
    [-6.0, 5.4, -22, 1.2, 1.0, 2], [6.8, 10.2, -24, 1.55, 1.5, 2], [-14.5, 10.0, -25, 1.5, 0.8, 1],
    [14.0, 9.4, -23, 1.4, 1.2, 0], [-2.0, 11.5, -18, 1.15, 1.8, 0], [4.8, 5.0, -15, 0.9, 0.5, 1],
  ];
  for (let i = 0; i < cloudSpecs.length; i++) {
    const s = cloudSpecs[i];
    const root = cloneModel(cloudTemplates[(s[5] || 0) % cloudTemplates.length]);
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
  for (let i = 0; i < farSpecs.length; i++) {
    const s = farSpecs[i];
    const root = cloneModel(farTemplates[s[4] % farTemplates.length]);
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
    const key = [s[23] | 0, s[24] | 0, s[25] | 0, rnd(s[26]), rnd(s[27]), rnd(s[28]), rnd(s[29])].join("|");
    if (key === arenaKey && arena) return;
    arenaKey = key;
    arenaGroup.clear();
    const cv = s[23] | 0;
    const lv = s[24] | 0;
    const rv = s[25] | 0;
    const leftX = s[26], leftY = s[27], rightX = s[28], rightY = s[29];
    const springLX = s[30], springRX = s[31], portalLX = s[32], portalRX = s[33];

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

    // Star Lantern shrine.
    const lanternRoot = cloneModel(kitTemplate("star-lantern"));
    lanternRoot.position.set(0, 0, -0.35);
    lanternRoot.scale.setScalar(0.92);
    setShadow(lanternRoot, true, true);
    arenaGroup.add(lanternRoot);
    const lanternStar = lanternRoot.getObjectByName("lanternStar");
    const lanternHalo = lanternRoot.getObjectByName("lanternHalo");

    // Rift portals.
    const portals = [];
    for (const side of [-1, 1]) {
      const root = cloneModel(kitTemplate("rift-portal"));
      root.position.set(side < 0 ? portalLX : portalRX, side < 0 ? leftY : rightY, -0.72);
      root.scale.setScalar(0.88);
      setShadow(root, false, false);
      arenaGroup.add(root);
      portals.push({ root, side, phase: side < 0 ? 0.0 : 1.7 });
    }

    // Spring blooms.
    const springs = [];
    const springSpecs = [
      [springLX, leftY, 0.28, -1],
      [springRX, rightY, 0.28, 1],
    ];
    for (const sp of springSpecs) {
      const root = cloneModel(springGltf.scene);
      root.position.set(sp[0], sp[1], sp[2]);
      root.scale.setScalar(0.95);
      setShadow(root, true, true);
      arenaGroup.add(root);
      const cap = root.getObjectByName("springBloomCap");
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
      const drain = s[b + 7];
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
