// SB-003 owns this file. Contract: docs/skybound-design.md
//
// Seeded neon canyon city: 6 InstancedMesh tower families (3 core + 3 sunset
// district, <=6 draw calls), canvas-texture street ground, a 16-ring
// elliptical core course (ring 1 is straight ahead of spawn, <3s at cruise
// speed) flowing into a 9-ring District 2 segment, pooled billboard/crate
// smashables and bobbing rescue drones. collideSphere() resolves against
// tower AABBs via a 2-D XZ broadphase grid, the ground plane and bounds.
// onRing/onSmash/onRescue are fired from update() with taken=true already
// set, so main's own ring distance-check never double-fires.
// SB-016 District 2 (sunset rooftops): the outer west band (x < DISTRICT_X)
// gets warm-palette tower families, lower roofs, sparser/wider lots and a
// warm ground overlay. The course inserts a district chain on the west side
// between core rings 13 and 14 (course indices 12 -> district -> 13): the
// southbound core flow turns south-west into an 8-ring low loop around the
// district (south->west->north->east into the sunset) and exits east back
// onto the core. Core rings are generated with the exact pre-SB-016 seeded
// sequence (spawn + first 2 rings identical); district points come from
// their own seeded stream, so reset(seed) stays fully deterministic.
// Towers are cleared off the whole ordered course polyline, so the
// core->district flow stays flyable at every seed.
// SB-013 sky: canvas-gradient dome + procedural cloud band + sun-glow sprites
// (fog:false, shared horizon/fog colour) in a group that follows the hero
// x/z in update(); colliders/rings/course are untouched by the sky pass.
import * as THREE from "./three.module.min.js";
import { mulberry32 } from "./meta.js";

const CORE_RING_COUNT = 16;
const DISTRICT_RING_COUNT = 9; // 8 ellipse rings + exit transit
const RING_COUNT = CORE_RING_COUNT + DISTRICT_RING_COUNT;
const DRONE_COUNT = 7; // 5 core + 2 district
const SMASH_COUNT = 18; // 8 core billboards + 4 core crates + 4 district billboards + 2 district crates
const DISTRICT_X = -80; // tower centres west of this = sunset district band
const DISTRICT_INSERT_AFTER = 12; // core ring 13 (westmost, southbound) -> district loop -> core ring 14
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

function makeGroundTexture(warm = false, rx = 30, ry = 30) {
  const S = 256;
  const rng = mulberry32(warm ? 0x5eED2 : 0x5eed);
  const c = document.createElement("canvas"); c.width = S; c.height = S;
  const g = c.getContext("2d");
  // SB-016: warm variant = terracotta/asphalt streets under the sunset roofs.
  g.fillStyle = warm ? "#2e1d13" : "#131c28"; g.fillRect(0, 0, S, S);
  // city blocks (one tile = one block + streets around it)
  g.fillStyle = warm ? "#3d2717" : "#182433"; g.fillRect(20, 20, S - 40, S - 40);
  g.fillStyle = "rgba(255,255,255,0.03)";
  for (let i = 0; i < 40; i++) g.fillRect(24 + rng() * (S - 48), 24 + rng() * (S - 48), 6, 6);
  // streets on tile edges
  g.fillStyle = warm ? "#211209" : "#0b1220"; g.fillRect(0, 0, S, 18); g.fillRect(0, S - 18, S, 18);
  g.fillRect(0, 0, 18, S); g.fillRect(S - 18, 0, 18, S);
  // lane dashes
  g.fillStyle = warm ? "rgba(255,176,32,0.85)" : "rgba(251,191,36,0.75)";
  for (let x = 6; x < S; x += 26) { g.fillRect(x, 8, 12, 2); g.fillRect(x, S - 10, 12, 2); }
  for (let y = 6; y < S; y += 26) { g.fillRect(8, y, 2, 12); g.fillRect(S - 10, y, 2, 12); }
  // neon curbs
  g.fillStyle = warm ? "rgba(255,122,89,0.65)" : "rgba(34,211,238,0.55)";
  g.fillRect(18, 18, S - 36, 2); g.fillRect(18, S - 20, S - 36, 2);
  g.fillRect(18, 18, 2, S - 36); g.fillRect(S - 20, 18, 2, S - 36);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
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
    // SB-016: warm street overlay over the district band (x < -74). Sits just
    // above the core ground with polygon offset so the boundary reads as a
    // district edge, not z-fighting. Tile size matches the core ground (~9u).
    const districtGround = new THREE.Mesh(
      new THREE.PlaneGeometry(132, 268),
      new THREE.MeshStandardMaterial({
        map: makeGroundTexture(true, 15, 30), roughness: 0.95, metalness: 0.05,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      })
    );
    districtGround.rotation.x = -Math.PI / 2;
    districtGround.position.set(-140, 0.04, -84);
    this.group.add(districtGround);

    // ----- towers: 6 instanced families (3 core + 3 SB-016 sunset), unit geos pivoted at base -----
    const variants = [
      { geo: new THREE.BoxGeometry(1, 1, 1), base: "#26344a", lit: ["#67e8f9", "#a5f3fc", "#fde68a", "#ffffff"] },
      { geo: new THREE.CylinderGeometry(0.39, 0.5, 1, 6), base: "#1e2e3d", lit: ["#7dd3fc", "#fbbf24", "#e2e8f0"] },
      { geo: new THREE.CylinderGeometry(0.31, 0.5, 1, 4), base: "#33283f", lit: ["#f0abfc", "#67e8f9", "#fde68a"] },
      // sunset district families: same silhouettes, terracotta/plaster facades, amber-rose windows
      { geo: new THREE.BoxGeometry(1, 1, 1), base: "#4a2c22", lit: ["#ffb020", "#ff8a5c", "#ffd9a0", "#fff3e0"] },
      { geo: new THREE.CylinderGeometry(0.39, 0.5, 1, 6), base: "#3d2a33", lit: ["#ff9e7a", "#ffc46b", "#ffe8d6"] },
      { geo: new THREE.CylinderGeometry(0.31, 0.5, 1, 4), base: "#54382a", lit: ["#ff7a59", "#ffb35c", "#fde68a"] },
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

    // ----- rings (pooled): slots 0..15 core (cyan/pink), 16..24 district (amber/rose) -----
    const ringGeo = new THREE.TorusGeometry(2.4, 0.28, 10, 28);
    const ringMats = [
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 1.6, roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xbe185d, emissiveIntensity: 1.5, roughness: 0.35 }),
    ];
    const districtRingMats = [
      new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xd97706, emissiveIntensity: 1.7, roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ color: 0xff6b4a, emissive: 0xc2410c, emissiveIntensity: 1.6, roughness: 0.35 }),
    ];
    for (let i = 0; i < RING_COUNT; i++) {
      const district = i >= CORE_RING_COUNT;
      const mesh = new THREE.Mesh(ringGeo, district ? districtRingMats[(i - CORE_RING_COUNT) % 2] : ringMats[i % 2]);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.rings.push({ pos: mesh.position.clone(), mesh, taken: false, _ring: mesh.position, district, courseIndex: -1 });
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
      const isBillboard = i < 8 || (i >= 12 && i < 16); // SB-016: slots 12..15 = district billboards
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

    // ----- ring course: seeded elliptical core loop + SB-016 district chain -----
    // Core loop first, with the exact pre-SB-016 seeded sequence so spawn and
    // the first 2 rings are identical for a given seed (a=pi is the
    // south-middle point (0,14,-16): ~26u straight ahead of spawn facing -Z).
    const corePts = [];
    const yPhase = rng() * Math.PI * 2;
    for (let i = 0; i < CORE_RING_COUNT; i++) {
      const a = Math.PI - i * (Math.PI * 2 / CORE_RING_COUNT); // head east & north first
      const radial = 1 + (rng() - 0.5) * 0.14;
      let x = Math.sin(a) * 58 * radial;
      let z = -95 - Math.cos(a) * 78 * radial;
      let y = 23 + Math.sin(a * 2 + yPhase) * 10 + (rng() - 0.5) * 5;
      // SB-006 gentle difficulty: later course rings climb (+0..5u) so the back
      // half of the loop floats higher than the opening straight (ring 1 exempt
      // via the i===0 override below; consecutive-step clamp still applies).
      y += (i / (CORE_RING_COUNT - 1)) * 5 - 2;
      y = Math.max(9, Math.min(48, y));
      if (i === 0) { x = 0; y = SPAWN.y; z = -16; }
      corePts.push(new THREE.Vector3(x, y, z));
    }
    // guarantee gentle altitude steps between consecutive core rings
    for (let i = 1; i < CORE_RING_COUNT; i++) {
      const d = corePts[i].y - corePts[i - 1].y;
      if (Math.abs(d) > 13) corePts[i].y = corePts[i - 1].y + Math.sign(d) * 13;
    }
    // SB-016 district chain: own seeded stream (core sequence untouched).
    // Enters off core ring 13 (index 12, westmost + southbound) turning
    // south-west, loops a low west ellipse south->west->north->east into the
    // sunset, then exits east from the loop's east point back onto core
    // ring 14 (index 13) with the flow. Entry step and per-ring turns stay
    // in the core course's envelope (~45deg corners, <=~47u steps).
    const rngD = mulberry32((((seed >>> 0) ^ 0xd157) >>> 0) || 1);
    const districtPts = [];
    {
      const dcx = -120, dcz = -100, drx = 36, drz = 48;
      const yPhD = rngD() * Math.PI * 2;
      for (let k = 0; k < 8; k++) {
        const th = (45 + k * 45) * Math.PI / 180; // increasing: south, west, north, east around the loop
        const x = dcx + Math.cos(th) * drx;
        const z = dcz + Math.sin(th) * drz;
        let y = 21 + Math.sin(th * 2 + yPhD) * 5 + (rngD() - 0.5) * 4;
        y = Math.max(10, Math.min(38, y));
        districtPts.push(new THREE.Vector3(x, y, z));
      }
      // exit transit: due south of the loop's east point, then east onto the core
      const lastD = districtPts[districtPts.length - 1];
      const nextCore = corePts[DISTRICT_INSERT_AFTER + 1];
      districtPts.push(new THREE.Vector3(
        -82, (lastD.y + nextCore.y) / 2 + (rngD() - 0.5) * 4, -74));
    }
    // Ordered course (slots): core0..12, district slots 16..24, core13..15.
    const courseSlots = [];
    for (let i = 0; i <= DISTRICT_INSERT_AFTER; i++) courseSlots.push(i);
    for (let i = 0; i < DISTRICT_RING_COUNT; i++) courseSlots.push(CORE_RING_COUNT + i);
    for (let i = DISTRICT_INSERT_AFTER + 1; i < CORE_RING_COUNT; i++) courseSlots.push(i);
    const coursePts = courseSlots.map((s) => (s < CORE_RING_COUNT ? corePts[s] : districtPts[s - CORE_RING_COUNT]));
    // gentle altitude steps across the insertion seams onward (core 0..12 untouched)
    for (let k = DISTRICT_INSERT_AFTER + 1; k < coursePts.length; k++) {
      const d = coursePts[k].y - coursePts[k - 1].y;
      if (Math.abs(d) > 13) coursePts[k].y = coursePts[k - 1].y + Math.sign(d) * 13;
    }
    for (let k = 0; k < courseSlots.length; k++) {
      const r = this.rings[courseSlots[k]];
      const p = coursePts[k];
      r.mesh.position.copy(p);
      r.mesh.lookAt(coursePts[(k + 1) % coursePts.length]);
      r.mesh.rotateZ(rng() * Math.PI); // seeded roll so the spin doesn't sync-frame
      r.mesh.scale.setScalar(1);
      r.mesh.visible = true;
      r.taken = false;
      r.district = courseSlots[k] >= CORE_RING_COUNT;
      r.courseIndex = k;
      r.pos.copy(p);
    }
    this._coursePts = coursePts;
    this._districtPts = districtPts;

    // ----- towers on a jittered lot grid, kept off the whole ordered ring line -----
    // SB-016: lots with centre x < DISTRICT_X are the sunset district: warm
    // families 3..5, lower roofs (9..30u, no tall walls), smaller footprints,
    // sparser lots and every 4th lot column left as a wide avenue.
    for (const m of this._towerMeshes) { this.group.remove(m); m.dispose(); }
    this._towerMeshes = [];
    this.colliders = [];
    const placed = [[], [], [], [], [], []]; // matrices per family: {x,z,w,h,d,rotY}
    let lotCol = -1;
    for (let gx = -178; gx <= 178; gx += 21) {
      lotCol++;
      for (let gz = -206; gz <= 34; gz += 21) {
        const x = gx + (rng() - 0.5) * 9;
        const z = gz + (rng() - 0.5) * 9;
        if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 20) continue; // spawn clearing
        const inDistrict = x < DISTRICT_X;
        if (inDistrict && lotCol % 4 === 3) continue; // wide north-south avenues in the district
        const w = inDistrict ? 7 + rng() * 4 : 8 + rng() * 6;
        const d = inDistrict ? 7 + rng() * 4 : 8 + rng() * 6;
        const halfDiag = Math.hypot(w, d) / 2;
        // canyon corridor: no tower may intrude on the ring line (torus r=2.4 + margin)
        let clear = true;
        for (let i = 0; i < coursePts.length; i++) {
          const a = coursePts[i], b = coursePts[(i + 1) % coursePts.length];
          if (distToSegmentXZ(x, z, a.x, a.z, b.x, b.z) < halfDiag + 6.5) { clear = false; break; }
        }
        if (!clear) continue;
        if (rng() < (inDistrict ? 0.28 : 0.12)) continue; // breathing gaps / side streets
        let h;
        if (inDistrict) {
          h = 9 + Math.pow(rng(), 1.4) * 21; // low sunset rooftops
        } else {
          h = 12 + Math.pow(rng(), 1.6) * 58;
          // a few guaranteed tall canyon walls flanking the course
          if (rng() < 0.18) h = Math.max(h, 42 + rng() * 30);
        }
        const kind = (rng() * 3) | 0;
        const type = inDistrict ? 3 + kind : kind;
        const rotY = kind === 2 ? Math.PI / 4 : 0; // 4-sided family is diamond-oriented
        // collider half-extents match the scaled geometry (unit geo spans -0.5..0.5):
        // box/hex reach w/2; the pi/4-rotated 4-gon reaches only w*cos(45deg)*0.5... plus pad
        const hw = kind === 2 ? w * 0.37 : w / 2;
        const hd = kind === 2 ? d * 0.37 : d / 2;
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
    const placeBillboard = (item, c, rp) => {
      const cx = (c.min.x + c.max.x) / 2, cz = (c.min.z + c.max.z) / 2;
      const dx = rp.x - cx, dz = rp.z - cz;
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
    };
    const hideSmashable = (item) => {
      item.taken = true; item.mesh.visible = false; item.mesh.position.set(0, -50, 0); item.pos.copy(item.mesh.position);
    };
    const towersNear = (pts, minH, districtBand) => this.colliders
      .map((c, idx) => {
        const cx = (c.min.x + c.max.x) / 2, cz = (c.min.z + c.max.z) / 2;
        let best = 1e9, bi = 0;
        for (let i = 0; i < pts.length; i++) {
          const dx = cx - pts[i].x, dz = cz - pts[i].z;
          const dd = dx * dx + dz * dz; if (dd < best) { best = dd; bi = i; }
        }
        return { c, idx, dist: Math.sqrt(best), ring: bi, cx };
      })
      .filter((t) => t.c.max.y > minH && (districtBand === null || (t.cx < DISTRICT_X) === districtBand))
      .sort((a, b) => a.dist - b.dist);
    const nearTowers = towersNear(corePts, 14, null);
    let placedCount = 0;
    for (const t of nearTowers) {
      if (placedCount >= 8) break;
      if (placedCount > 0 && rng() < 0.45) continue; // seed-scatter which near towers get one
      placeBillboard(this.smashables[placedCount++], t.c, corePts[t.ring]);
    }
    for (let i = placedCount; i < 8; i++) hideSmashable(this.smashables[i]);
    // crates: street-level beside the core line + on low roofs near core rings
    for (let i = 8; i < 12; i++) {
      const item = this.smashables[i];
      const rp = corePts[(rng() * CORE_RING_COUNT) | 0];
      item.taken = false; item.mesh.visible = true;
      item.mesh.rotation.set(0, rng() * Math.PI, 0);
      if (i % 2 === 0) { // rooftop crate
        const low = nearTowers.filter((t) => t.c.max.y < 30);
        const t = low.length ? low[(rng() * low.length) | 0] : nearTowers[0];
        if (!t) { hideSmashable(item); continue; }
        const c = t.c;
        item.mesh.position.set(
          (c.min.x + c.max.x) / 2 + (rng() - 0.5) * 4, c.max.y + 0.9,
          (c.min.z + c.max.z) / 2 + (rng() - 0.5) * 4);
      } else { // street crate, offset from the line so it is diveable, not mandatory
        item.mesh.position.set(rp.x + (rng() < 0.5 ? -1 : 1) * (9 + rng() * 5), 0.9, rp.z + (rng() - 0.5) * 10);
      }
      item.pos.copy(item.mesh.position);
    }
    // SB-016 district smashables: billboards on low sunset roofs + 2 crates by the district chain
    const nearDistrictTowers = towersNear(districtPts, 13, true);
    let districtPlaced = 0;
    for (const t of nearDistrictTowers) {
      if (districtPlaced >= 4) break;
      if (districtPlaced > 0 && rng() < 0.4) continue;
      placeBillboard(this.smashables[12 + districtPlaced++], t.c, districtPts[t.ring]);
    }
    for (let i = districtPlaced; i < 4; i++) hideSmashable(this.smashables[12 + i]);
    for (let i = 16; i < SMASH_COUNT; i++) {
      const item = this.smashables[i];
      const rp = districtPts[(rng() * districtPts.length) | 0];
      item.taken = false; item.mesh.visible = true;
      item.mesh.rotation.set(0, rng() * Math.PI, 0);
      if (i % 2 === 0) { // rooftop crate on a low district tower
        const t = nearDistrictTowers.length ? nearDistrictTowers[(rng() * nearDistrictTowers.length) | 0] : null;
        if (!t) { hideSmashable(item); continue; }
        const c = t.c;
        item.mesh.position.set(
          (c.min.x + c.max.x) / 2 + (rng() - 0.5) * 4, c.max.y + 0.9,
          (c.min.z + c.max.z) / 2 + (rng() - 0.5) * 4);
      } else { // street crate beside the district chain
        item.mesh.position.set(rp.x + (rng() < 0.5 ? -1 : 1) * (9 + rng() * 5), 0.9, rp.z + (rng() - 0.5) * 10);
      }
      item.pos.copy(item.mesh.position);
    }

    // ----- rescue drones: hover a little off selected rings (5 core + 2 district) -----
    const droneAnchors = [corePts[2], corePts[5], corePts[8], corePts[11], corePts[14],
      districtPts[2], districtPts[5]];
    this.drones.forEach((dr, i) => {
      const rp = droneAnchors[i % droneAnchors.length];
      // SB-006: later rescue drones hover a touch higher off their rings.
      // SB-016: district drones cap lower, over the low sunset roofs.
      const yCap = i < 5 ? 64 : 42;
      let x = rp.x, y = Math.min(yCap, rp.y + 5 + i * 1.5 + rng() * 5), z = rp.z;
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
