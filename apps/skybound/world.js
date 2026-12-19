// SB-003 owns this file. Contract: docs/skybound-design.md
//
// Seeded neon canyon city: 3 InstancedMesh tower families (<=3 draw calls),
// canvas-texture street ground, a 16-ring elliptical course (ring 1 is
// straight ahead of spawn, <3s at cruise speed), pooled billboard/crate
// smashables and bobbing rescue drones. collideSphere() resolves against
// tower AABBs via a 2-D XZ broadphase grid, the ground plane and bounds.
// onRing/onSmash/onRescue are fired from update() with taken=true already
// set, so main's own ring distance-check never double-fires.
// SB-013 sky: canvas-gradient dome + procedural cloud band + sun-glow sprites
// (fog:false, shared horizon/fog colour) in a group that follows the hero
// x/z in update(); colliders/rings/course are untouched by the sky pass.
import * as THREE from "./three.module.min.js";
import { mulberry32 } from "./meta.js";

const RING_COUNT = 16;
const DRONE_COUNT = 5;
const SMASH_COUNT = 12;
const CELL = 20;
const SPAWN = new THREE.Vector3(0, 14, 10);

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();

// ---------- canvas textures (procedural, no assets) ----------

function makeFacade(seed, base, litColors) {
  const W = 128, H = 256, COLS = 10, ROWS = 24;
  const rng = mulberry32(seed);
  const mapC = document.createElement("canvas"); mapC.width = W; mapC.height = H;
  const emiC = document.createElement("canvas"); emiC.width = W; emiC.height = H;
  const m = mapC.getContext("2d"), e = emiC.getContext("2d");
  m.fillStyle = base; m.fillRect(0, 0, W, H);
  e.fillStyle = "#000"; e.fillRect(0, 0, W, H);
  const cw = W / COLS, ch = H / ROWS;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const lit = rng();
    const px = x * cw + 2, py = y * ch + 3, pw = cw - 4, ph = ch - 6;
    if (lit < 0.42) {
      const c = litColors[(rng() * litColors.length) | 0];
      m.fillStyle = c; m.fillRect(px, py, pw, ph);
      e.fillStyle = c; e.fillRect(px, py, pw, ph);
    } else {
      m.fillStyle = "rgba(8,14,22,0.85)"; m.fillRect(px, py, pw, ph);
    }
  }
  // subtle vertical panel seams
  m.fillStyle = "rgba(255,255,255,0.06)";
  for (let x = 0; x <= COLS; x++) m.fillRect(x * cw - 1, 0, 2, H);
  const map = new THREE.CanvasTexture(mapC); map.colorSpace = THREE.SRGBColorSpace;
  const emissiveMap = new THREE.CanvasTexture(emiC); emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

function makeGroundTexture() {
  const S = 256;
  const rng = mulberry32(0x5eed);
  const c = document.createElement("canvas"); c.width = S; c.height = S;
  const g = c.getContext("2d");
  g.fillStyle = "#131c28"; g.fillRect(0, 0, S, S);
  // city blocks (one tile = one block + streets around it)
  g.fillStyle = "#182433"; g.fillRect(20, 20, S - 40, S - 40);
  g.fillStyle = "rgba(255,255,255,0.03)";
  for (let i = 0; i < 40; i++) g.fillRect(24 + rng() * (S - 48), 24 + rng() * (S - 48), 6, 6);
  // streets on tile edges
  g.fillStyle = "#0b1220"; g.fillRect(0, 0, S, 18); g.fillRect(0, S - 18, S, 18);
  g.fillRect(0, 0, 18, S); g.fillRect(S - 18, 0, 18, S);
  // lane dashes
  g.fillStyle = "rgba(251,191,36,0.75)";
  for (let x = 6; x < S; x += 26) { g.fillRect(x, 8, 12, 2); g.fillRect(x, S - 10, 12, 2); }
  for (let y = 6; y < S; y += 26) { g.fillRect(8, y, 2, 12); g.fillRect(S - 10, y, 2, 12); }
  // neon curbs
  g.fillStyle = "rgba(34,211,238,0.55)";
  g.fillRect(18, 18, S - 36, 2); g.fillRect(18, S - 20, S - 36, 2);
  g.fillRect(18, 18, 2, S - 36); g.fillRect(S - 20, 18, 2, S - 36);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(30, 30);
  tex.anisotropy = 4;
  return tex;
}

function makeBillboardTexture() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 144;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 256, 144);
  grad.addColorStop(0, "#ff2e88"); grad.addColorStop(0.55, "#ff7a18"); grad.addColorStop(1, "#ffb020");
  g.fillStyle = grad; g.fillRect(0, 0, 256, 144);
  g.fillStyle = "rgba(0,0,0,0.18)";
  for (let i = -2; i < 8; i++) { g.save(); g.translate(i * 44, 0); g.rotate(0.5); g.fillRect(0, -40, 14, 240); g.restore(); }
  g.fillStyle = "#fff"; g.font = "900 52px system-ui, sans-serif"; g.textAlign = "center";
  g.fillText("SMASH!", 128, 84);
  g.font = "700 17px system-ui, sans-serif"; g.fillStyle = "rgba(255,255,255,0.9)";
  g.fillText("· SKYBOUND ·", 128, 116);
  g.strokeStyle = "#fff"; g.lineWidth = 6; g.strokeRect(5, 5, 246, 134);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------- sky dome, sun glow, cloud band (SB-013, canvas textures only) ----------
// The dome equator colour and the scene fog colour are the same constant
// (SKY_HORIZON), so fogged towers/ground melt into the sky at the horizon
// with no seam. The sky group only translates with the hero (x/z, in
// update) and never rotates, so gradient horizon stays glued to the ground
// plane and the sun keeps a fixed bearing while the course loops under it.
// All sky materials set fog:false — at r=450 they would otherwise be fully
// fogged out — and the transparent layers write no depth.
const SKY_RADIUS = 450; // < camera far plane (600) even while following the hero
const SKY_HORIZON = 0xb9c6bd;
const _sunDir = new THREE.Vector3(-0.38, 0.31, -1).normalize(); // ahead-left-up from spawn (course faces -Z)

function makeSkyTexture() {
  // Canvas rows are uniform across x, so neither the longitude wrap nor the
  // pole pinch can show a seam: top/bottom rows are solid colours. Canvas
  // y=0 is the zenith pole, y=H/2 the horizon equator, y=H the nadir pole.
  const W = 128, H = 512;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.0, "#17457f");  // zenith: deep blue
  grad.addColorStop(0.26, "#2f6298");
  grad.addColorStop(0.38, "#5b8ab4");
  grad.addColorStop(0.46, "#9db4b8");
  grad.addColorStop(0.5, "#b9c6bd");  // horizon equator == SKY_HORIZON / fog colour
  grad.addColorStop(0.56, "#abb9b2");
  grad.addColorStop(0.72, "#9caeaa");
  grad.addColorStop(1.0, "#93a5a4");  // nadir pole (below the ground plane)
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeGlowTexture() {
  const S = 256;
  const c = document.createElement("canvas"); c.width = S; c.height = S;
  const g = c.getContext("2d");
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rg.addColorStop(0, "rgba(255,250,232,1)");
  rg.addColorStop(0.16, "rgba(255,226,164,0.9)");
  rg.addColorStop(0.42, "rgba(255,196,112,0.32)");
  rg.addColorStop(0.7, "rgba(255,178,96,0.10)");
  rg.addColorStop(1, "rgba(255,178,96,0)");
  g.fillStyle = rg; g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCloudTexture() {
  // Transparent canvas, soft flattened puffs in a high band only (roughly
  // 20-50 deg elevation). Puffs are drawn at x-W/x/x+W and the texture
  // repeats 3x around the dome, so the longitude wrap is seamless; a final
  // destination-in vertical mask melts the band out before the horizon and
  // leaves both poles fully transparent.
  const W = 1024, H = 512;
  const rng = mulberry32(0xc10d5);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const puff = (x, y, r, a) => {
    for (const ox of [-W, 0, W]) {
      g.save(); g.translate(x + ox, y); g.scale(1, 0.42);
      const rg = g.createRadialGradient(0, 0, 0, 0, 0, r);
      rg.addColorStop(0, `rgba(255,252,245,${a})`);
      rg.addColorStop(0.6, `rgba(255,252,245,${a * 0.45})`);
      rg.addColorStop(1, "rgba(255,252,245,0)");
      g.fillStyle = rg;
      g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  };
  for (let i = 0; i < 90; i++) {
    const cx = rng() * W;
    const cy = 118 + rng() * 78; // canvas y for ~21-48 deg elevation
    const n = 5 + ((rng() * 4) | 0);
    for (let j = 0; j < n; j++) {
      puff(cx + (rng() - 0.5) * 150, cy + (rng() - 0.5) * 26, 22 + rng() * 46, 0.05 + rng() * 0.07);
    }
  }
  for (let i = 0; i < 14; i++) puff(rng() * W, 130 + rng() * 60, 60 + rng() * 90, 0.035); // wisps
  g.globalCompositeOperation = "destination-in";
  const mask = g.createLinearGradient(0, 0, 0, H);
  mask.addColorStop(0, "rgba(0,0,0,0)");
  mask.addColorStop(0.21, "rgba(0,0,0,0)");
  mask.addColorStop(0.3, "rgba(0,0,0,1)");
  mask.addColorStop(0.42, "rgba(0,0,0,1)");
  mask.addColorStop(0.48, "rgba(0,0,0,0)");
  mask.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = mask; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "source-over";
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = 4;
  return tex;
}

function makeCrateTexture() {
  const c = document.createElement("canvas"); c.width = 128; c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#d97706"; g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#b45309"; g.fillRect(10, 10, 108, 108);
  g.strokeStyle = "#fde68a"; g.lineWidth = 10; g.strokeRect(8, 8, 112, 112);
  g.beginPath(); g.moveTo(12, 12); g.lineTo(116, 116); g.moveTo(116, 12); g.lineTo(12, 116);
  g.lineWidth = 8; g.stroke();
  g.fillStyle = "#fff7ed"; g.beginPath(); g.arc(64, 64, 13, 0, Math.PI * 2); g.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// XZ distance from point to segment (for keeping towers off the course line)
function distToSegmentXZ(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz || 1e-6;
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx - px, cz = az + t * dz - pz;
  return Math.hypot(cx, cz);
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.bounds = { x: 220, z: 220, top: 90 };
    this.rings = []; this.drones = []; this.smashables = []; this.colliders = [];
    this.onRing = () => {}; this.onSmash = () => {}; this.onRescue = () => {};
    this.group = new THREE.Group(); scene.add(this.group);

    // ----- sky: gradient dome + high cloud band + sun glow (SB-013) -----
    // Render order paints dome -> clouds -> sun; every layer is frustumCulled
    // off because the group follows the hero, so bounds tests would be noise.
    // The constructor runs after main sets scene.background/fog, so retint
    // both to the dome's equator colour here (fog range is left untouched).
    this._skyGroup = new THREE.Group();
    this._skyGroup.position.set(SPAWN.x, 0, SPAWN.z);
    scene.add(this._skyGroup);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(SKY_RADIUS, 32, 20),
      new THREE.MeshBasicMaterial({ map: makeSkyTexture(), side: THREE.BackSide, depthWrite: false, fog: false })
    );
    dome.frustumCulled = false; dome.renderOrder = -10;
    this._skyGroup.add(dome);
    const clouds = new THREE.Mesh(
      new THREE.SphereGeometry(SKY_RADIUS - 12, 32, 20),
      new THREE.MeshBasicMaterial({
        map: makeCloudTexture(), transparent: true, opacity: 0.62,
        side: THREE.BackSide, depthWrite: false, fog: false,
      })
    );
    clouds.frustumCulled = false; clouds.renderOrder = -9;
    this._skyGroup.add(clouds);
    const glowTex = makeGlowTexture();
    _v1.copy(_sunDir).multiplyScalar(SKY_RADIUS - 25);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, transparent: true, opacity: 0.5, depthWrite: false, fog: false,
    }));
    halo.position.copy(_v1); halo.scale.set(190, 190, 1);
    halo.frustumCulled = false; halo.renderOrder = -8;
    const core = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, transparent: true, opacity: 0.95, depthWrite: false, fog: false,
    }));
    core.position.copy(_v1); core.scale.set(64, 64, 1);
    core.frustumCulled = false; core.renderOrder = -7;
    this._skyGroup.add(halo, core);
    this._sunSprite = core;
    if (scene.fog && scene.fog.color) scene.fog.color.setHex(SKY_HORIZON);
    else scene.fog = new THREE.Fog(SKY_HORIZON, 80, 320);
    scene.background = new THREE.Color(SKY_HORIZON);

    this._grid = new Map();
    this._towerMeshes = [];
    this._queryId = 0;
    this._seen = null; // Int32Array stamp per collider, sized on reset

    // ----- ground: streets-grid texture over the whole playfield -----
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(540, 540),
      new THREE.MeshStandardMaterial({ map: makeGroundTexture(), roughness: 0.95, metalness: 0.05 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -80);
    this.group.add(ground);

    // ----- towers: 3 instanced families, shared unit geometries pivoted at base -----
    const variants = [
      { geo: new THREE.BoxGeometry(1, 1, 1), base: "#26344a", lit: ["#67e8f9", "#a5f3fc", "#fde68a", "#ffffff"] },
      { geo: new THREE.CylinderGeometry(0.39, 0.5, 1, 6), base: "#1e2e3d", lit: ["#7dd3fc", "#fbbf24", "#e2e8f0"] },
      { geo: new THREE.CylinderGeometry(0.31, 0.5, 1, 4), base: "#33283f", lit: ["#f0abfc", "#67e8f9", "#fde68a"] },
    ];
    this._towerTypes = variants.map((v, i) => {
      v.geo.translate(0, 0.5, 0); // scale y grows the tower up from the street
      const tex = makeFacade(0x1000 + i * 7919, v.base, v.lit);
      const mat = new THREE.MeshStandardMaterial({
        map: tex.map, emissiveMap: tex.emissiveMap, emissive: 0xffffff,
        emissiveIntensity: 1.15, roughness: 0.85, metalness: 0.15,
      });
      return { geo: v.geo, mat };
    });

    // ----- rings (pooled) -----
    const ringGeo = new THREE.TorusGeometry(2.4, 0.28, 10, 28);
    const ringMats = [
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 1.6, roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xbe185d, emissiveIntensity: 1.5, roughness: 0.35 }),
    ];
    for (let i = 0; i < RING_COUNT; i++) {
      const mesh = new THREE.Mesh(ringGeo, ringMats[i % 2]);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.rings.push({ pos: mesh.position.clone(), mesh, taken: false, _ring: mesh.position });
    }
    // ring.pos must stay the same Vector3 main reads; keep it synced to mesh.position on reset

    // ----- smashables (pooled billboards + crates) -----
    const bbTex = makeBillboardTexture();
    this._bbGeo = new THREE.BoxGeometry(4.2, 2.4, 0.35);
    this._bbMat = new THREE.MeshStandardMaterial({
      map: bbTex, emissiveMap: bbTex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.6,
    });
    this._crateGeo = new THREE.BoxGeometry(1.7, 1.7, 1.7);
    this._crateMat = new THREE.MeshStandardMaterial({
      map: makeCrateTexture(), emissive: 0x92400e, emissiveIntensity: 0.35, roughness: 0.8,
    });
    for (let i = 0; i < SMASH_COUNT; i++) {
      const isBillboard = i < 8;
      const mesh = new THREE.Mesh(isBillboard ? this._bbGeo : this._crateGeo,
        isBillboard ? this._bbMat : this._crateMat);
      this.group.add(mesh);
      this.smashables.push({
        pos: mesh.position.clone(), mesh, taken: false,
        type: isBillboard ? "billboard" : "crate",
        radius: isBillboard ? 2.6 : 2.0, // billboard is 4.2 wide: touch anywhere on the face counts
      });
    }

    // ----- rescue drones (pooled) -----
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.5 });
    const glowMat = new THREE.MeshStandardMaterial({ color: 0x7cfc9a, emissive: 0x22c55e, emissiveIntensity: 2.2 });
    for (let i = 0; i < DRONE_COUNT; i++) {
      const mesh = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), bodyMat);
      body.scale.set(1.25, 0.62, 1.25); mesh.add(body);
      const beaconMat = glowMat.clone(); // own material: pulse independently
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), beaconMat);
      beacon.position.y = 0.5; mesh.add(beacon);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.8 }));
      belly.position.y = -0.38; mesh.add(belly);
      const rotors = [];
      const armGeo = new THREE.BoxGeometry(1.5, 0.1, 0.16);
      const discGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.04, 12);
      const discMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, transparent: true, opacity: 0.55 });
      for (const sx of [-1, 1]) {
        const arm = new THREE.Mesh(armGeo, bodyMat); arm.position.set(sx * 0.75, 0.18, 0); mesh.add(arm);
        for (const sz of [-1, 1]) {
          const disc = new THREE.Mesh(discGeo, discMat);
          disc.position.set(sx * 1.35, 0.3, sz * 0.45); mesh.add(disc); rotors.push(disc);
        }
      }
      this.group.add(mesh);
      this.drones.push({
        pos: mesh.position.clone(), mesh, state: "idle", taken: false,
        _beaconMat: beaconMat, _rotors: rotors, _baseY: 0, _phase: 0,
      });
    }
  }

  reset(seed) {
    const rng = mulberry32((seed >>> 0) || 1);

    // ----- ring course: seeded elliptical loop around the canyon -----
    // a=pi is the south-middle point (0,14,-16-ish): ~26u straight ahead of
    // spawn (0,14,10) facing -Z -> under 3s at cruise/dash speed.
    const ringPts = [];
    const yPhase = rng() * Math.PI * 2;
    for (let i = 0; i < RING_COUNT; i++) {
      const a = Math.PI - i * (Math.PI * 2 / RING_COUNT); // head east & north first
      const radial = 1 + (rng() - 0.5) * 0.14;
      let x = Math.sin(a) * 58 * radial;
      let z = -95 - Math.cos(a) * 78 * radial;
      let y = 23 + Math.sin(a * 2 + yPhase) * 10 + (rng() - 0.5) * 5;
      // SB-006 gentle difficulty: later course rings climb (+0..5u) so the back
      // half of the loop floats higher than the opening straight (ring 1 exempt
      // via the i===0 override below; consecutive-step clamp still applies).
      y += (i / (RING_COUNT - 1)) * 5 - 2;
      y = Math.max(9, Math.min(48, y));
      if (i === 0) { x = 0; y = SPAWN.y; z = -16; }
      ringPts.push(new THREE.Vector3(x, y, z));
    }
    // guarantee gentle altitude steps between consecutive rings
    for (let i = 1; i < RING_COUNT; i++) {
      const d = ringPts[i].y - ringPts[i - 1].y;
      if (Math.abs(d) > 13) ringPts[i].y = ringPts[i - 1].y + Math.sign(d) * 13;
    }
    for (let i = 0; i < RING_COUNT; i++) {
      const r = this.rings[i];
      const p = ringPts[i];
      r.mesh.position.copy(p);
      const next = ringPts[(i + 1) % RING_COUNT];
      _v1.copy(next); if (i === RING_COUNT - 1) _v1.copy(ringPts[0]);
      r.mesh.lookAt(_v1);
      r.mesh.rotateZ(rng() * Math.PI); // seeded roll so the spin doesn't sync-frame
      r.mesh.scale.setScalar(1);
      r.mesh.visible = true;
      r.taken = false;
      r.pos.copy(p);
    }

    // ----- towers on a jittered lot grid, kept off the ring line -----
    for (const m of this._towerMeshes) { this.group.remove(m); m.dispose(); }
    this._towerMeshes = [];
    this.colliders = [];
    const placed = [[], [], []]; // matrices per family: {x,z,w,h,d,rotY}
    for (let gx = -178; gx <= 178; gx += 21) {
      for (let gz = -206; gz <= 34; gz += 21) {
        const x = gx + (rng() - 0.5) * 9;
        const z = gz + (rng() - 0.5) * 9;
        if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 20) continue; // spawn clearing
        const w = 8 + rng() * 6, d = 8 + rng() * 6;
        const halfDiag = Math.hypot(w, d) / 2;
        // canyon corridor: no tower may intrude on the ring line (torus r=2.4 + margin)
        let clear = true;
        for (let i = 0; i < RING_COUNT; i++) {
          const a = ringPts[i], b = ringPts[(i + 1) % RING_COUNT];
          if (distToSegmentXZ(x, z, a.x, a.z, b.x, b.z) < halfDiag + 6.5) { clear = false; break; }
        }
        if (!clear) continue;
        if (rng() < 0.12) continue; // breathing gaps / side streets
        let h = 12 + Math.pow(rng(), 1.6) * 58;
        // a few guaranteed tall canyon walls flanking the course
        if (rng() < 0.18) h = Math.max(h, 42 + rng() * 30);
        const type = (rng() * 3) | 0;
        const rotY = type === 2 ? Math.PI / 4 : 0; // 4-sided family is diamond-oriented
        // collider half-extents match the scaled geometry (unit geo spans -0.5..0.5):
        // box/hex reach w/2; the pi/4-rotated 4-gon reaches only w*cos(45deg)*0.5... plus pad
        const hw = type === 2 ? w * 0.37 : w / 2;
        const hd = type === 2 ? d * 0.37 : d / 2;
        let overlaps = false;
        for (const c of this.colliders) {
          if (x - hw - 1.5 < c.max.x && x + hw + 1.5 > c.min.x &&
              z - hd - 1.5 < c.max.z && z + hd + 1.5 > c.min.z) { overlaps = true; break; }
        }
        if (overlaps) continue;
        placed[type].push({ x, z, w, h, d, rotY });
        this.colliders.push({
          min: new THREE.Vector3(x - hw, 0, z - hd),
          max: new THREE.Vector3(x + hw, h, z + hd),
        });
      }
    }
    placed.forEach((list, t) => {
      if (!list.length) return;
      const { geo, mat } = this._towerTypes[t];
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      im.frustumCulled = false;
      list.forEach((b, i) => {
        _e.set(0, b.rotY, 0); _q.setFromEuler(_e);
        _m4.compose(_v1.set(b.x, 0, b.z), _q, _s.set(b.w, b.h, b.d));
        im.setMatrixAt(i, _m4);
      });
      im.instanceMatrix.needsUpdate = true;
      this.group.add(im);
      this._towerMeshes.push(im);
    });

    // broadphase grid: collider index -> every XZ cell its AABB overlaps
    this._grid.clear();
    this._seen = new Int32Array(this.colliders.length);
    this.colliders.forEach((c, idx) => {
      const x0 = Math.floor(c.min.x / CELL), x1 = Math.floor(c.max.x / CELL);
      const z0 = Math.floor(c.min.z / CELL), z1 = Math.floor(c.max.z / CELL);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const k = (cx + 32) * 128 + (cz + 32);
        let arr = this._grid.get(k);
        if (!arr) { arr = []; this._grid.set(k, arr); }
        arr.push(idx);
      }
    });

    // ----- smashables: billboards on tower faces near the course, crates on roofs/street -----
    const nearTowers = this.colliders
      .map((c, idx) => {
        let best = 1e9, bi = 0;
        for (let i = 0; i < RING_COUNT; i++) {
          const dx = (c.min.x + c.max.x) / 2 - ringPts[i].x, dz = (c.min.z + c.max.z) / 2 - ringPts[i].z;
          const dd = dx * dx + dz * dz; if (dd < best) { best = dd; bi = i; }
        }
        return { c, idx, dist: Math.sqrt(best), ring: bi };
      })
      .filter((t) => t.c.max.y > 14)
      .sort((a, b) => a.dist - b.dist);
    let placedCount = 0;
    for (const t of nearTowers) {
      if (placedCount >= 8) break;
      if (placedCount > 0 && rng() < 0.45) continue; // seed-scatter which near towers get one
      const c = t.c, rp = ringPts[t.ring];
      const cx = (c.min.x + c.max.x) / 2, cz = (c.min.z + c.max.z) / 2;
      const dx = rp.x - cx, dz = rp.z - cz;
      const item = this.smashables[placedCount++];
      item.taken = false; item.mesh.visible = true;
      if (Math.abs(dx) > Math.abs(dz)) {
        const side = Math.sign(dx) || 1;
        item.mesh.position.set(cx + side * ((c.max.x - c.min.x) / 2 + 0.45), 0, cz);
        item.mesh.rotation.set(0, side * Math.PI / 2, 0);
      } else {
        const side = Math.sign(dz) || 1;
        item.mesh.position.set(cx, 0, cz + side * ((c.max.z - c.min.z) / 2 + 0.45));
        item.mesh.rotation.set(0, side > 0 ? 0 : Math.PI, 0);
      }
      item.mesh.position.y = Math.max(8, Math.min(c.max.y - 2.5, rp.y + (rng() - 0.5) * 6));
      item.pos.copy(item.mesh.position);
    }
    for (let i = placedCount; i < 8; i++) { // unused pool slots stay hidden off-course
      const item = this.smashables[i];
      item.taken = true; item.mesh.visible = false; item.mesh.position.set(0, -50, 0); item.pos.copy(item.mesh.position);
    }
    // crates: street-level beside the line + on low roofs near rings
    for (let i = 8; i < SMASH_COUNT; i++) {
      const item = this.smashables[i];
      const rp = ringPts[(rng() * RING_COUNT) | 0];
      item.taken = false; item.mesh.visible = true;
      item.mesh.rotation.set(0, rng() * Math.PI, 0);
      if (i % 2 === 0) { // rooftop crate
        const low = nearTowers.filter((t) => t.c.max.y < 30);
        const t = low.length ? low[(rng() * low.length) | 0] : nearTowers[0];
        const c = t.c;
        item.mesh.position.set(
          (c.min.x + c.max.x) / 2 + (rng() - 0.5) * 4, c.max.y + 0.9,
          (c.min.z + c.max.z) / 2 + (rng() - 0.5) * 4);
      } else { // street crate, offset from the line so it is diveable, not mandatory
        item.mesh.position.set(rp.x + (rng() < 0.5 ? -1 : 1) * (9 + rng() * 5), 0.9, rp.z + (rng() - 0.5) * 10);
      }
      item.pos.copy(item.mesh.position);
    }

    // ----- rescue drones: hover a little off selected rings -----
    const droneRings = [2, 5, 8, 11, 14];
    this.drones.forEach((dr, i) => {
      const rp = ringPts[droneRings[i] % RING_COUNT];
      // SB-006: later rescue drones hover a touch higher off their rings.
      let x = rp.x, y = Math.min(64, rp.y + 5 + i * 1.5 + rng() * 5), z = rp.z;
      for (let tries = 0; tries < 12; tries++) {
        x = rp.x + (rng() - 0.5) * 2 + (rng() < 0.5 ? -1 : 1) * (8 + rng() * 7);
        z = rp.z + (rng() - 0.5) * 16;
        let inside = false;
        for (const c of this.colliders) {
          if (x > c.min.x - 2 && x < c.max.x + 2 && y > c.min.y && y < c.max.y + 2 && z > c.min.z - 2 && z < c.max.z + 2) { inside = true; break; }
        }
        if (!inside) break;
      }
      dr._baseY = y; dr._phase = rng() * Math.PI * 2;
      dr.mesh.position.set(x, y, z);
      dr.pos.copy(dr.mesh.position);
      dr.state = "idle"; dr.taken = false; dr.mesh.visible = true;
    });
    this._seeded = true;
  }

  update(dt, t, heroPos) {
    dt = Math.min(dt || 0, 0.05);
    // Sky follows the hero in x/z only; y stays 0 so the dome horizon stays
    // glued to the ground plane at any altitude. No allocation: set() only.
    if (heroPos) this._skyGroup.position.set(heroPos.x, 0, heroPos.z);
    // rings: spin in-plane + gentle pulse; fire onRing within main's 2.6u
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (r.taken) continue;
      r.mesh.rotateZ(dt * 0.9);
      r.mesh.scale.setScalar(1 + 0.045 * Math.sin(t * 2.2 + i * 0.7));
      if (heroPos && r.pos.distanceToSquared(heroPos) < 2.6 * 2.6) {
        r.taken = true; r.mesh.visible = false;
        this.onRing(r);
      }
    }
    // drones: bob, spin rotors, pulse beacon; rescue within 2.5u
    for (const dr of this.drones) {
      if (dr.taken) continue;
      dr.mesh.position.y = dr._baseY + Math.sin(t * 1.4 + dr._phase) * 1.15;
      dr.mesh.position.x = dr.pos.x; // x/z stay anchored; only y bobs
      dr.mesh.position.z = dr.pos.z;
      dr.mesh.rotation.y = Math.sin(t * 0.5 + dr._phase) * 0.45;
      for (const rot of dr._rotors) rot.rotateY(dt * 28);
      dr._beaconMat.emissiveIntensity = 1.6 + Math.sin(t * 5 + dr._phase) * 1.3;
      dr.pos.copy(dr.mesh.position);
      if (heroPos && dr.pos.distanceToSquared(heroPos) < 2.5 * 2.5) {
        dr.taken = true; dr.state = "rescued"; dr.mesh.visible = false;
        this.onRescue(dr);
      }
    }
    // smashables: within item radius -> hide pooled mesh, fire onSmash
    if (heroPos) for (const s of this.smashables) {
      if (s.taken) continue;
      if (s.pos.distanceToSquared(heroPos) < s.radius * s.radius) {
        s.taken = true; s.mesh.visible = false;
        this.onSmash(s);
      }
    }
  }

  collideSphere(pos, radius, outNormal) {
    let hit = false;
    const n = outNormal || _v2;
    // tower AABBs (broadphase: only cells overlapping the sphere's XZ bounds)
    if (this._seen && this.colliders.length) {
      const qid = ++this._queryId;
      const x0 = Math.floor((pos.x - radius) / CELL), x1 = Math.floor((pos.x + radius) / CELL);
      const z0 = Math.floor((pos.z - radius) / CELL), z1 = Math.floor((pos.z + radius) / CELL);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const arr = this._grid.get((cx + 32) * 128 + (cz + 32));
        if (!arr) continue;
        for (let a = 0; a < arr.length; a++) {
          const idx = arr[a];
          if (this._seen[idx] === qid) continue;
          this._seen[idx] = qid;
          const c = this.colliders[idx];
          // quick reject outside expanded AABB
          if (pos.x < c.min.x - radius || pos.x > c.max.x + radius ||
              pos.y < c.min.y - radius || pos.y > c.max.y + radius ||
              pos.z < c.min.z - radius || pos.z > c.max.z + radius) continue;
          const qx = Math.max(c.min.x, Math.min(pos.x, c.max.x));
          const qy = Math.max(c.min.y, Math.min(pos.y, c.max.y));
          const qz = Math.max(c.min.z, Math.min(pos.z, c.max.z));
          const dx = pos.x - qx, dy = pos.y - qy, dz = pos.z - qz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > radius * radius) continue;
          hit = true;
          if (d2 > 1e-9) {
            const d = Math.sqrt(d2), push = (radius - d) / d;
            pos.x += dx * push; pos.y += dy * push; pos.z += dz * push;
            n.set(dx / d, dy / d, dz / d);
          } else {
            // centre inside the box: exit through the nearest face
            const dists = [
              pos.x - c.min.x, c.max.x - pos.x,
              pos.y - c.min.y, c.max.y - pos.y,
              pos.z - c.min.z, c.max.z - pos.z,
            ];
            let m = 0; for (let k = 1; k < 6; k++) if (dists[k] < dists[m]) m = k;
            if (m === 0) { pos.x = c.min.x - radius; n.set(-1, 0, 0); }
            else if (m === 1) { pos.x = c.max.x + radius; n.set(1, 0, 0); }
            else if (m === 2) { pos.y = c.min.y - radius; n.set(0, -1, 0); }
            else if (m === 3) { pos.y = c.max.y + radius; n.set(0, 1, 0); }
            else if (m === 4) { pos.z = c.min.z - radius; n.set(0, 0, -1); }
            else { pos.z = c.max.z + radius; n.set(0, 0, 1); }
          }
        }
      }
    }
    // ground plane y>=0
    if (pos.y < radius) { pos.y = radius; n.set(0, 1, 0); hit = true; }
    // playfield bounds (walls + ceiling; floor handled above)
    const b = this.bounds;
    if (pos.x < -b.x + radius) { pos.x = -b.x + radius; n.set(1, 0, 0); hit = true; }
    else if (pos.x > b.x - radius) { pos.x = b.x - radius; n.set(-1, 0, 0); hit = true; }
    if (pos.z < -b.z + radius) { pos.z = -b.z + radius; n.set(0, 0, 1); hit = true; }
    else if (pos.z > b.z - radius) { pos.z = b.z - radius; n.set(0, 0, -1); hit = true; }
    if (pos.y > b.top - radius) { pos.y = b.top - radius; n.set(0, -1, 0); hit = true; }
    return hit;
  }
}
