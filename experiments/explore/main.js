/**
 * Exploration Atlas preview (LD-049) — STANDALONE PROTOTYPE.
 *
 * Does not touch the shipping game's app.js / gameplay.js. Free flight over the
 * terrain2-contract mini terrain, with the exploration layer from
 * apps/lumen-drift/explore2.js wired to a HUD, minimap, full atlas, waypoints,
 * photo postcards, vista/summit moments and optional Bloom Run mode.
 *
 *   ?quality=low|mid|high   ?autostart=1   ?view=spawn|lantern|summit|dock|vista
 * Debug/screenshot hook: window.__explore
 */
import * as THREE from "../../apps/lumen-drift/three.module.min.js";
import { REGION_HEX, REGION_SHORT_NAMES } from "../../apps/lumen-drift/world.js";
import { createTerrain2, WATER_LEVEL, FLIGHT_CEILING, TILE_SIZE, altitudeBandAt } from "./terrain-mini.js";
import { createPlacements } from "./placements-mini.js";
import { createExploration, EXPLORE_CELL } from "../../apps/lumen-drift/explore2.js";

const params = new URLSearchParams(location.search);
const PROFILES = {
  low: { radius: 235, segs: [10, 5, 3], pixelRatio: 1 },
  mid: { radius: 330, segs: [14, 7, 4], pixelRatio: 1.5 },
  high: { radius: 440, segs: [18, 9, 5], pixelRatio: 2 },
};
const profileName = PROFILES[params.get("quality")] ? params.get("quality") : "mid";
const P = PROFILES[profileName];

const terrain = createTerrain2();
const placements = createPlacements(terrain);
const explore = createExploration({ world: terrain, placements, storage: safeStorage() });

function safeStorage() {
  try { return window.localStorage; } catch (err) { return null; }
}

// ---------------------------------------------------------------- DOM refs
const $ = (id) => document.getElementById(id);
const canvasView = $("view");
const introEl = $("intro");
const startBtn = $("start-btn");
const introHint = $("intro-hint");
const regionNameEl = $("region-name");
const curLightEl = $("cur-light");
const curLoreEl = $("cur-lore");
const curXpEl = $("cur-xp");
const completionPctEl = $("completion-pct");
const completionCountEl = $("completion-count");
const completionFillEl = $("completion-fill");
const bloomHudEl = $("bloom-hud");
const bloomLineEl = $("bloom-line");
const minimapCanvas = $("minimap-canvas");
const exploredCountEl = $("explored-count");
const goalCardEl = $("goal-card");
const goalArrowEl = $("goal-arrow");
const goalTitleEl = $("goal-title");
const goalSubEl = $("goal-sub");
const goalDistEl = $("goal-dist");
const routeHudEl = $("route-hud");
const routeTextEl = $("route-text");
const routeCancelBtn = $("route-cancel");
const toastEl = $("toast");
const toastTitleEl = $("toast-title");
const toastNoteEl = $("toast-note");
const momentEl = $("moment");
const momentKickerEl = $("moment-kicker");
const momentNameEl = $("moment-name");
const momentLoreEl = $("moment-lore");
const momentPayoutEl = $("moment-payout");
const atlasEl = $("atlas");
const atlasCanvas = $("atlas-canvas");
const atlasCompletionEl = $("atlas-completion");
const atlasCloseBtn = $("atlas-close");
const suggestedListEl = $("suggested-list");
const hubsListEl = $("hubs-list");
const routePickerNoteEl = $("route-picker-note");
const waypointNameEl = $("waypoint-name");
const waypointAddBtn = $("waypoint-add");
const waypointsListEl = $("waypoints-list");
const postcardsListEl = $("postcards-list");
const entriesListEl = $("entries-list");
const bloomToggleBtn = $("bloom-toggle");
const resetBtn = $("reset-btn");
const captureEl = $("capture");
const captureTitleEl = $("capture-title");
const captureImgEl = $("capture-img");
const captureCaptionEl = $("capture-caption");
const captureSaveBtn = $("capture-save");
const captureDiscardBtn = $("capture-discard");
const postcardViewEl = $("postcard-view");
const postcardTitleEl = $("postcard-title");
const postcardImgEl = $("postcard-img");
const postcardCaptionEl = $("postcard-caption");
const postcardMetaEl = $("postcard-meta");
const postcardCloseBtn = $("postcard-close");
const btnAtlas = $("btn-atlas");
const btnWaypoint = $("btn-waypoint");
const btnPostcard = $("btn-postcard");

// ---------------------------------------------------------------- Renderer / scene
const renderer = new THREE.WebGLRenderer({
  canvas: canvasView,
  antialias: profileName !== "low",
  preserveDrawingBuffer: false,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, P.pixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe4f2, 140, 760);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 3800);

scene.add(new THREE.HemisphereLight(0xd8ecff, 0x4a6b4f, 1.15));
const sun = new THREE.DirectionalLight(0xfff2d8, 2.0);
sun.position.set(-0.45, 0.8, 0.35).multiplyScalar(600);
scene.add(sun);

const sky = new THREE.Mesh(
  new THREE.SphereGeometry(2600, 24, 12),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x3d7fc4) },
      mid: { value: new THREE.Color(0x9fc8e8) },
      bot: { value: new THREE.Color(0xe8f0e4) },
    },
    vertexShader: "varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: "varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 bot;" +
      "void main(){ float h=normalize(vP).y; vec3 c = h>0.12 ? mix(mid,top,smoothstep(0.12,0.65,h)) : mix(bot,mid,smoothstep(-0.08,0.12,h));" +
      " gl_FragColor=vec4(c,1.0); }",
  }),
);
scene.add(sky);

// ---------------------------------------------------------------- Ship
const ship = new THREE.Group();
{
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xdfe8f2, roughness: 0.35, metalness: 0.55 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x223344, emissive: 0xffb15c, emissiveIntensity: 2.2 });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0x51708f, roughness: 0.5, metalness: 0.4 });
  const noseGeo = new THREE.ConeGeometry(0.55, 3.2, 8); noseGeo.rotateX(Math.PI / 2);
  const nose = new THREE.Mesh(noseGeo, hullMat); nose.position.z = 1.0; ship.add(nose);
  const bodyGeo = new THREE.CylinderGeometry(0.52, 0.62, 2.0, 8); bodyGeo.rotateX(Math.PI / 2);
  ship.add(new THREE.Mesh(bodyGeo, hullMat));
  const wing = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.1, 0.9), wingMat); wing.position.z = -0.3; ship.add(wing);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 0.7), wingMat); tail.position.set(0, 0.48, -1.1); ship.add(tail);
  const engine = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.5, 8), glowMat);
  engine.rotation.x = Math.PI / 2; engine.position.z = -1.2; ship.add(engine);
  const tip = new THREE.Mesh(new THREE.BoxGeometry(3.72, 0.12, 0.16), glowMat); tip.position.z = 0.16; ship.add(tip);
}
scene.add(ship);

// ---------------------------------------------------------------- Terrain streaming
const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
const tiles = new Map();
const buildQueue = [];
const C = (hex) => new THREE.Color(hex);
const TERRAIN_COL = {
  sand: C(0xc9b78a), bed: C(0x8a7a5c), grass: C(0x5d8a4a), dry: C(0x9aa05e),
  rock: C(0x7d7468), scree: C(0x9a938a), snow: C(0xf4f7fa), forest: C(0x3d6b3a),
};
const tmpCol = new THREE.Color();
function terrainVertexColor(x, z, h, slope, out) {
  const region = terrain.regionAt(x, z);
  if (h < WATER_LEVEL + 0.4) tmpCol.copy(TERRAIN_COL.bed);
  else if (h < WATER_LEVEL + 1.6) tmpCol.copy(TERRAIN_COL.sand);
  else {
    const kr = Math.min(1, Math.max(0, (h - 40) / 55));
    tmpCol.copy(TERRAIN_COL.grass).lerp(TERRAIN_COL.dry, Math.min(1, Math.max(0, (30 - h) / 30)) * 0.4);
    tmpCol.lerp(TERRAIN_COL.forest, 0.35 * Math.max(0, 1 - Math.abs(h - 22) / 22));
    tmpCol.lerp(TERRAIN_COL.rock, kr);
    if (slope > 0.45) tmpCol.lerp(TERRAIN_COL.rock, Math.min(1, (slope - 0.45) * 1.1));
    if (slope > 1.0) tmpCol.lerp(TERRAIN_COL.scree, Math.min(0.7, (slope - 1.0) * 0.8));
    if (h > 148 && slope < 0.9) tmpCol.lerp(TERRAIN_COL.snow, Math.min(1, (h - 148) / 32));
  }
  const t = region.tint;
  out[0] = tmpCol.r * t[0]; out[1] = tmpCol.g * t[1]; out[2] = tmpCol.b * t[2];
}

function buildTile(cx, cz, segs) {
  const x0 = cx * TILE_SIZE, z0 = cz * TILE_SIZE;
  const step = TILE_SIZE / segs;
  const n = segs + 1;
  const positions = new Float32Array(n * n * 3);
  const colors = new Float32Array(n * n * 3);
  const rgb = [0, 0, 0];
  let p = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      const h = terrain.heightAt(x, z);
      positions[p * 3] = x; positions[p * 3 + 1] = h; positions[p * 3 + 2] = z;
      terrainVertexColor(x, z, h, terrain.slopeAt(x, z), rgb);
      colors[p * 3] = rgb[0]; colors[p * 3 + 1] = rgb[1]; colors[p * 3 + 2] = rgb[2];
      p++;
    }
  }
  const idx = new Uint32Array(segs * segs * 6);
  let q = 0;
  for (let j = 0; j < segs; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * n + i, b = a + 1, c2 = a + n, d = c2 + 1;
      idx[q++] = a; idx[q++] = c2; idx[q++] = b;
      idx[q++] = b; idx[q++] = c2; idx[q++] = d;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, terrainMat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

function lodSegs(dist) {
  return dist <= 150 ? P.segs[0] : dist <= 290 ? P.segs[1] : P.segs[2];
}

function drainQueue(budget) {
  let built = 0;
  while (buildQueue.length && built < budget) {
    const nd = buildQueue.shift();
    if (tiles.has(nd.key)) continue;
    tiles.set(nd.key, buildTile(nd.cx, nd.cz, lodSegs(nd.dist)));
    built++;
  }
  return built;
}

function streamUpdate(force) {
  const px = ship.position.x, pz = ship.position.z;
  const want = new Set();
  const range = Math.ceil(P.radius / TILE_SIZE);
  const ccx = Math.floor(px / TILE_SIZE), ccz = Math.floor(pz / TILE_SIZE);
  const needed = [];
  for (let cz = ccz - range; cz <= ccz + range; cz++) {
    for (let cx = ccx - range; cx <= ccx + range; cx++) {
      const tcx = cx * TILE_SIZE + TILE_SIZE / 2, tcz = cz * TILE_SIZE + TILE_SIZE / 2;
      const dist = Math.hypot(tcx - px, tcz - pz);
      if (dist > P.radius) continue;
      const key = cx + "," + cz;
      want.add(key);
      if (!tiles.has(key)) needed.push({ cx, cz, dist, key });
    }
  }
  for (const [key, mesh] of tiles) {
    if (!want.has(key)) { scene.remove(mesh); mesh.geometry.dispose(); tiles.delete(key); }
  }
  needed.sort((a, b) => a.dist - b.dist);
  buildQueue.length = 0;
  for (const nd of needed) buildQueue.push(nd);
  if (force) drainQueue(Infinity);
}

const water = new THREE.Mesh(
  new THREE.PlaneGeometry(P.radius * 3.4, P.radius * 3.4),
  new THREE.MeshPhongMaterial({ color: 0x2e7fa8, transparent: true, opacity: 0.72, shininess: 90 }),
);
water.rotation.x = -Math.PI / 2;
water.position.y = WATER_LEVEL;
scene.add(water);

// ---------------------------------------------------------------- World structures
const glowMats = new Map(); // entry id -> { mats: [], beamMats: [], found, dim }
const glowOrb = new THREE.Color(0xffe8bb);
const glowAccent = new THREE.Color(0xa6ecd4);

function cylinderBetween(a, b, radius, material) {
  const delta = new THREE.Vector3().subVectors(b, a);
  const len = delta.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, 6);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(a).addScaledVector(delta, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  return mesh;
}

function buildShrineVisual(s, entry) {
  const group = new THREE.Group();
  const isDock = s.kind === "sky-dock";
  const isSummit = s.kind === "summit-shrine";
  const glowMatsFor = [];
  const beamMatsFor = [];
  const groundY = isDock ? s.groundY : (typeof s.y === "number" ? s.y : terrain.heightAt(s.x, s.z));

  if (isDock) {
    group.position.set(s.x, s.y, s.z);
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x6f8090, roughness: 0.55, metalness: 0.35 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x253743, emissive: 0x2f6a6a, emissiveIntensity: 0.8 });
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 8, 1.3, 8), deckMat);
    group.add(deck);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.2, 6, 32), trimMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.8; group.add(ring);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.34, 3.2, 6), deckMat);
      post.position.set(Math.cos(a) * 7.2, 2.0, Math.sin(a) * 7.2);
      group.add(post);
      const lampMat = new THREE.MeshStandardMaterial({ color: 0x2a2a22, emissive: 0xffe8bb, emissiveIntensity: 2.2 });
      glowMatsFor.push(lampMat);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), lampMat);
      lamp.position.set(Math.cos(a) * 7.2, 3.9, Math.sin(a) * 7.2);
      group.add(lamp);
    }
    const dockLanternMat = new THREE.MeshStandardMaterial({ color: 0x2a2a22, emissive: 0xa6ecd4, emissiveIntensity: 2.4 });
    glowMatsFor.push(dockLanternMat);
    const dockLantern = new THREE.Mesh(new THREE.OctahedronGeometry(1.3, 0), dockLanternMat);
    dockLantern.position.y = 3.4; group.add(dockLantern);

    // Huge flying house moored above the dock — reads as mega scale next to the ship.
    const house = new THREE.Group();
    house.position.y = 27;
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x41586a, roughness: 0.6, metalness: 0.25 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x2b3c49, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(26, 12, 36), bodyMat);
    house.add(body);
    const belly = new THREE.Mesh(new THREE.BoxGeometry(16, 5.5, 25), roofMat);
    belly.position.y = -7.6; house.add(belly);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(20, 10, 4), roofMat);
    roof.rotation.y = Math.PI / 4; roof.position.y = 11; house.add(roof);
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(9, 0.8, 13), roofMat);
    wingL.position.set(-16.5, -1.5, 1); house.add(wingL);
    const wingR = wingL.clone(); wingR.position.x = 16.5; house.add(wingR);
    const windowMat = new THREE.MeshStandardMaterial({ color: 0x1e2630, emissive: 0xffd58a, emissiveIntensity: 2.0 });
    glowMatsFor.push(windowMat);
    for (let i = -1; i <= 1; i++) {
      for (const side of [-1, 1]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, 4.2), windowMat);
        win.position.set(side * 13.1, 1.2, i * 9.5);
        house.add(win);
      }
    }
    const keel = new THREE.Mesh(new THREE.BoxGeometry(3.2, 8, 22), roofMat);
    keel.position.y = -12; house.add(keel);
    group.add(house);

    // Mooring cables from dock to the flying house.
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x95a7b1, roughness: 0.5, metalness: 0.6 });
    for (const [ox, oz] of [[-6, -5], [6, -5], [-6, 5], [6, 5]]) {
      const a = new THREE.Vector3(ox, 2.0, oz);
      // House is at local y=27; cables reach its keel (~y=15).
      const b = new THREE.Vector3(ox * 0.35, 15.5, oz * 0.35);
      group.add(cylinderBetween(a, b, 0.12, cableMat));
    }

    // Faint vertical hint from the ground up to the dock.
    const beamH = Math.max(1, s.y - groundY);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xa6ecd4, transparent: true, opacity: 0.09, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
    beamMatsFor.push(beamMat);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.6, beamH, 10, 1, true), beamMat);
    beam.position.y = (groundY - s.y) + beamH / 2;
    group.add(beam);
  } else {
    group.position.set(s.x, groundY, s.z);
    const scale = isSummit ? 1.3 : 1.0;
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x899a94, roughness: 0.8 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.9, 0.9, 8), stoneMat);
    base.position.y = 0.45; base.scale.setScalar(scale); group.add(base);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 4.1, 6), stoneMat);
    post.position.y = 2.4 * scale; post.scale.setScalar(scale); group.add(post);
    const lanternMat = new THREE.MeshStandardMaterial({ color: 0x2a2a22, emissive: 0xffe8bb, emissiveIntensity: 2.4 });
    glowMatsFor.push(lanternMat);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.66, 10, 8), lanternMat);
    lantern.position.y = 4.9 * scale; lantern.scale.setScalar(scale); group.add(lantern);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x2a3a38, emissive: 0xa6ecd4, emissiveIntensity: 1.8 });
    glowMatsFor.push(ringMat);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.08, 6, 22), ringMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = 4.9 * scale; ring.scale.setScalar(scale); group.add(ring);
    if (isSummit) {
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xf0b7a2, transparent: true, opacity: 0.12, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      });
      beamMatsFor.push(beamMat);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1.4, 34, 10, 1, true), beamMat);
      beam.position.y = 30; group.add(beam);
    }
  }
  scene.add(group);
  glowMats.set(entry.id, { mats: glowMatsFor, beams: beamMatsFor });
  return group;
}

// Build shrines, hamlet, dock.
for (const s of placements.shrines) {
  const entry = explore.entry(s.id);
  if (entry) buildShrineVisual(s, entry);
}
for (const hamlet of placements.hamlets) {
  for (const plot of hamlet.plots) {
    const g = new THREE.Group();
    const gy = typeof plot.y === "number" ? plot.y : terrain.heightAt(plot.x, plot.z);
    g.position.set(plot.x, gy, plot.z);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xa8967a, roughness: 0.85 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x6a4a3a, roughness: 0.85 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(4.6, 3.3, 3.9), wallMat);
    wall.position.y = 1.65; g.add(wall);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.6, 2.5, 4), roofMat);
    roof.rotation.y = Math.PI / 4; roof.position.y = 4.5; g.add(roof);
    const winMat = new THREE.MeshStandardMaterial({ color: 0x231f18, emissive: 0xffcf8a, emissiveIntensity: 1.7 });
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.8, 0.1), winMat);
    win.position.set(0, 1.9, 1.98); g.add(win);
    scene.add(g);
  }
}

// Glow markers for every non-region atlas entry.
const markerEntries = explore.entries().filter((e) => e.type !== "region");
const markerPositions = new Float32Array(markerEntries.length * 3);
const markerColors = new Float32Array(markerEntries.length * 3);
for (let i = 0; i < markerEntries.length; i++) {
  const e = markerEntries[i];
  markerPositions[i * 3] = e.x;
  markerPositions[i * 3 + 1] = e.y + (e.type === "hidden" ? 3.5 : 6.5);
  markerPositions[i * 3 + 2] = e.z;
}
function makeGlowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.24, "rgba(255,245,220,.85)");
  grad.addColorStop(0.55, "rgba(255,240,200,.25)");
  grad.addColorStop(1, "rgba(255,240,200,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const markerGeo = new THREE.BufferGeometry();
markerGeo.setAttribute("position", new THREE.BufferAttribute(markerPositions, 3));
markerGeo.setAttribute("color", new THREE.BufferAttribute(markerColors, 3));
const markerMat = new THREE.PointsMaterial({
  size: 6.5, map: makeGlowTexture(), vertexColors: true, transparent: true,
  depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, opacity: 0.95,
});
const markerPoints = new THREE.Points(markerGeo, markerMat);
markerPoints.frustumCulled = false;
scene.add(markerPoints);

const TYPE_COLORS = {
  landmark: { found: [1.0, 0.92, 0.72], dim: [0.55, 0.52, 0.44] },
  vista: { found: [1.0, 0.72, 0.64], dim: [0.6, 0.44, 0.4] },
  shrine: { found: [1.0, 0.9, 0.62], dim: [0.62, 0.55, 0.38] },
  hidden: { found: [0.66, 0.95, 0.86], dim: [0.36, 0.55, 0.5] },
};
function refreshMarkers() {
  for (let i = 0; i < markerEntries.length; i++) {
    const e = markerEntries[i];
    const found = explore.has(e.id);
    const pal = TYPE_COLORS[e.type] || TYPE_COLORS.landmark;
    const c = found ? pal.found : pal.dim;
    markerColors[i * 3] = c[0];
    markerColors[i * 3 + 1] = c[1];
    markerColors[i * 3 + 2] = c[2];
  }
  markerGeo.attributes.color.needsUpdate = true;
  for (const [id, rec] of glowMats) {
    const found = explore.has(id);
    for (const m of rec.mats) {
      if (m.emissive && (m.emissive.r > 0.6 || m.emissive.g > 0.6)) {
        m.emissiveIntensity = found ? 3.4 : 1.8;
      }
    }
    for (const m of rec.beams) m.opacity = found ? 0.2 : 0.08;
  }
}
refreshMarkers();

// ---------------------------------------------------------------- Flight (free; never auto-forward)
const state = {
  pos: new THREE.Vector3(),
  vel: new THREE.Vector3(),
  yaw: 0, pitch: 0, bank: 0,
  chaseDist: 10, altitudeSmooth: 0, lift: 0,
};
const keys = new Set();
let dragging = false, lastPX = 0, lastPY = 0;

function aimAt(x, y, z) {
  const dx = x - state.pos.x, dy = y - state.pos.y, dz = z - state.pos.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  state.yaw = Math.atan2(dx, dz);
  state.pitch = Math.asin(Math.max(-1, Math.min(1, dy / len)));
}
function aimAtVec(v) { aimAt(v.x, v.y, v.z); }

function spawnAtStart() {
  const sp = placements.spawn;
  state.pos.set(sp.x, sp.y, sp.z);
  state.vel.set(0, 0, 0);
  const first = placements.shrines.find((s) => s.spawnShrine) || placements.shrines[0];
  aimAt(first.x, (first.y || terrain.heightAt(first.x, first.z)) + 7, first.z);
  ship.position.copy(state.pos);
  streamUpdate(true);
  stepFlight(0.016);
}

canvasView.addEventListener("pointerdown", (e) => {
  if (!started) return;
  dragging = true; lastPX = e.clientX; lastPY = e.clientY;
  try { canvasView.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
});
canvasView.addEventListener("pointermove", (e) => {
  if (!dragging || !started) return;
  state.yaw -= (e.clientX - lastPX) * 0.0032;
  state.pitch = Math.max(-1.25, Math.min(1.25, state.pitch - (e.clientY - lastPY) * 0.0032));
  lastPX = e.clientX; lastPY = e.clientY;
});
const endDrag = () => { dragging = false; };
canvasView.addEventListener("pointerup", endDrag);
canvasView.addEventListener("pointercancel", endDrag);

const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _desired = new THREE.Vector3();
const _m4 = new THREE.Matrix4(), _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();
const _camTarget = new THREE.Vector3(), _camPos = new THREE.Vector3();

function stepFlight(dt) {
  const canControl = started;
  const cp = Math.cos(state.pitch);
  _fwd.set(Math.sin(state.yaw) * cp, Math.sin(state.pitch), Math.cos(state.yaw) * cp);
  _right.crossVectors(_fwd, _up).normalize();
  const boost = canControl && (keys.has("ShiftLeft") || keys.has("ShiftRight"));
  const fwdIn = canControl ? (keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0) : 0;
  const strafeIn = canControl ? (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0) : 0;
  const vertIn = canControl
    ? ((keys.has("Space") ? 1 : 0) - ((keys.has("KeyC") || keys.has("ControlLeft") || keys.has("ControlRight")) ? 1 : 0))
    : 0;
  if (canControl) {
    if (keys.has("ArrowLeft")) state.yaw += dt * 1.7;
    if (keys.has("ArrowRight")) state.yaw -= dt * 1.7;
    if (keys.has("ArrowUp")) state.pitch = Math.min(1.25, state.pitch + dt * 1.1);
    if (keys.has("ArrowDown")) state.pitch = Math.max(-1.25, state.pitch - dt * 1.1);
  }
  _fwd.set(Math.sin(state.yaw) * cp, Math.sin(state.pitch), Math.cos(state.yaw) * cp);
  _right.crossVectors(_fwd, _up).normalize();

  const speed = boost ? 58 : 27;
  const vSpeed = boost ? 30 : 19;
  _desired.set(0, 0, 0)
    .addScaledVector(_fwd, fwdIn * speed)
    .addScaledVector(_right, strafeIn * speed * 0.72);
  _desired.y += vertIn * vSpeed;
  const rate = canControl && keys.has("KeyX") ? 6.0 : 2.3;
  state.vel.lerp(_desired, 1 - Math.exp(-rate * dt));

  // Thermal lift (LD-051) — one way to climb to the sky dock.
  state.lift = terrain.thermalLiftAt(state.pos.x, state.pos.z, state.pos.y);
  if (state.lift > 0) {
    state.vel.y += state.lift * dt;
    state.vel.y = Math.min(state.vel.y, 24);
  }
  state.pos.addScaledVector(state.vel, dt);
  if (state.pos.y > FLIGHT_CEILING) { state.pos.y = FLIGHT_CEILING; state.vel.y = Math.min(state.vel.y, 0); }
  const floorY = terrain.heightAt(state.pos.x, state.pos.z) + 2.3;
  if (state.pos.y < floorY) { state.pos.y = floorY; state.vel.y = Math.max(state.vel.y, 0); }

  ship.position.copy(state.pos);
  _m4.lookAt(state.pos, _camTarget.copy(state.pos).add(_fwd), _up);
  _q.setFromRotationMatrix(_m4);
  ship.quaternion.copy(_q);
  const bank = THREE.MathUtils.lerp(state.bank, -strafeIn * 0.5, 1 - Math.exp(-5 * dt));
  state.bank = bank;
  ship.rotateZ(bank);

  const altT = THREE.MathUtils.clamp((state.pos.y - 20) / 190, 0, 1);
  state.altitudeSmooth += (altT - state.altitudeSmooth) * (1 - Math.exp(-1.6 * dt));
  const a = state.altitudeSmooth;
  scene.fog.near = THREE.MathUtils.lerp(130, 380, a);
  scene.fog.far = THREE.MathUtils.lerp(P.radius * 1.2, 2100, a);
  camera.far = THREE.MathUtils.lerp(1700, 3800, a);
  camera.updateProjectionMatrix();
  const speedFactor = THREE.MathUtils.clamp(state.vel.length() / 58, 0, 1);
  const wantChase = THREE.MathUtils.lerp(9.5, 16, a) + speedFactor * 4;
  state.chaseDist += (wantChase - state.chaseDist) * (1 - Math.exp(-2.2 * dt));

  _camPos.copy(state.pos).addScaledVector(_fwd, -state.chaseDist);
  _camPos.y += state.chaseDist * 0.34;
  const camFloor = terrain.heightAt(_camPos.x, _camPos.z) + 1.6;
  if (_camPos.y < camFloor) _camPos.y = camFloor;
  camera.position.copy(_camPos);
  camera.lookAt(_camTarget.copy(state.pos).addScaledVector(_fwd, 9));
  sky.position.copy(camera.position);
  water.position.x = Math.round(state.pos.x / 48) * 48;
  water.position.z = Math.round(state.pos.z / 48) * 48;
}

// ---------------------------------------------------------------- Onboarding (never forces motion)
const ONBOARDING_KEY = "lumen-drift:explore2-onboarding:v1";
let started = false;
let onboarding = { active: false, stage: "idle", winTimer: 0 };
let firstShrineId = (placements.shrines.find((s) => s.spawnShrine) || placements.shrines[0] || {}).id || null;

function onboardingStored() {
  try { return window.localStorage.getItem(ONBOARDING_KEY) === "1"; } catch (err) { return false; }
}
function storeOnboarding() {
  try { window.localStorage.setItem(ONBOARDING_KEY, "1"); } catch (err) { /* ignore */ }
}
function clearOnboardingStore() {
  try { window.localStorage.removeItem(ONBOARDING_KEY); } catch (err) { /* ignore */ }
}

function start() {
  if (started) return;
  started = true;
  introEl.classList.remove("is-show");
  introEl.setAttribute("aria-hidden", "true");
  const skip = onboardingStored() || (explore.restored && explore.completion().found > 0);
  if (!skip) {
    onboarding = { active: true, stage: "collect", winTimer: 0 };
  } else {
    onboarding = { active: false, stage: "done", winTimer: 0 };
  }
  updateHudNow();
  updateGoalCard(0);
}
startBtn.addEventListener("click", start);

function updateGoalCard(dt) {
  if (!started || !onboarding.active || onboarding.stage === "done") {
    goalCardEl.classList.remove("is-show", "is-win");
    return;
  }
  goalCardEl.classList.add("is-show");
  if (onboarding.stage === "win") {
    onboarding.winTimer = Math.max(0, onboarding.winTimer - dt);
    goalCardEl.classList.add("is-win");
    goalTitleEl.textContent = "First place remembered ✦";
    goalSubEl.textContent = "the atlas keeps its name — keep going only if you want to";
    goalDistEl.textContent = "";
    goalArrowEl.classList.add("is-off");
    if (onboarding.winTimer === 0) {
      onboarding.active = false;
      onboarding.stage = "done";
      goalCardEl.classList.remove("is-show", "is-win");
    }
    return;
  }
  const target = firstShrineId ? explore.entry(firstShrineId) : null;
  if (!target) { goalCardEl.classList.remove("is-show"); return; }
  goalCardEl.classList.remove("is-win");
  goalTitleEl.textContent = "Follow the glow to the first shrine";
  goalSubEl.textContent = "or just fly — the atlas fills in wherever you go";
  const dx = target.x - state.pos.x, dz = target.z - state.pos.z;
  const dist = Math.hypot(dx, dz);
  goalDistEl.textContent = Math.round(dist) + "u";
  const right = dx * Math.cos(state.yaw) - dz * Math.sin(state.yaw);
  const fwd = dx * Math.sin(state.yaw) + dz * Math.cos(state.yaw);
  const deg = (Math.atan2(right, fwd) * 180) / Math.PI;
  goalArrowEl.style.transform = "rotate(" + Math.round(deg) + "deg)";
  goalArrowEl.classList.toggle("is-off", dist < 12);
}

function onFirstDiscovery(ev) {
  if (!onboarding.active || onboarding.stage !== "collect") return;
  if (ev.entryType === "region") return;
  onboarding.stage = "win";
  onboarding.winTimer = 4.5;
  storeOnboarding();
  updateGoalCard(0);
}

// ---------------------------------------------------------------- HUD + toast + moment
let toastUntil = 0;
function showToast(title, note, ms = 4600) {
  toastTitleEl.textContent = title;
  toastNoteEl.textContent = note ? "· " + note : "";
  toastEl.classList.add("is-show");
  toastUntil = performance.now() + ms;
}
function updateToast(now) {
  if (toastUntil && now > toastUntil) {
    toastEl.classList.remove("is-show");
    toastUntil = 0;
  }
}

let momentUntil = 0;
let momentHold = false;
function showMoment(ev) {
  momentKickerEl.textContent = ev.moment === "summit" ? "Summit moment" : "Vista moment";
  momentNameEl.textContent = ev.name;
  momentLoreEl.textContent = ev.lore;
  const p = ev.payout;
  momentPayoutEl.textContent = `Discovery pays +${p.light} ✦ · +${p.lore} ❖ · +${p.xp} ▲`;
  momentEl.classList.add("is-show");
  momentEl.setAttribute("aria-hidden", "false");
  momentUntil = performance.now() + 6500;
}
function hideMoment() {
  momentEl.classList.remove("is-show");
  momentEl.setAttribute("aria-hidden", "true");
  momentUntil = 0;
}
function updateMoment(now) {
  if (momentHold) return;
  if (momentUntil && now > momentUntil) hideMoment();
}

function updateHudNow() {
  const st = explore.stats();
  const comp = st.completion;
  const reg = st.region;
  regionNameEl.textContent = reg ? (reg.known ? reg.name : "Uncharted lands") : "Uncharted lands";
  curLightEl.textContent = st.currencies.light;
  curLoreEl.textContent = st.currencies.lore;
  curXpEl.textContent = st.currencies.xp;
  completionPctEl.textContent = comp.percent + "%";
  completionCountEl.textContent = comp.found + "/" + comp.total + " places";
  completionFillEl.style.width = comp.percent + "%";
  exploredCountEl.textContent = st.exploredCells;

  const route = st.route;
  if (route) {
    routeHudEl.hidden = false;
    routeTextEl.textContent = `Deliver to ${route.toName} · ${Math.round(route.distance)}u · +${route.payout.light}✦ +${route.payout.lore}❖ +${route.payout.xp}▲`;
  } else {
    routeHudEl.hidden = true;
  }

  const bloom = st.bloom;
  bloomHudEl.hidden = !bloom.enabled;
  if (bloom.enabled) {
    const phase = bloom.complete
      ? "all chapters bloomed"
      : bloom.phase === "gust"
        ? "Gust!"
        : bloom.phase === "warn"
          ? `Gust in ${Math.max(1, Math.ceil(bloom.toGust))}s`
          : `Calm · gust in ${Math.ceil(bloom.toGust)}s`;
    bloomLineEl.textContent = bloom.complete
      ? `×${bloom.blooms} chapters · ${phase}`
      : `Chapter ${bloom.chapter}/${bloom.chapterCount} · ${bloom.lit}/${bloom.target} shrines · ${phase}`;
  }
}

function flushEvents() {
  const evts = explore.drainEvents();
  if (evts.length) handleEvents(evts);
}

function handleEvents(evts) {
  let changed = false;
  for (const ev of evts) {
    if (ev.kind === "discovery") {
      const p = ev.payout;
      showToast(ev.name + " discovered", `+${p.light}✦ +${p.lore}❖ +${p.xp}▲ · atlas ${ev.completion}%`);
      onFirstDiscovery(ev);
      refreshMarkers();
      changed = true;
    } else if (ev.kind === "moment") {
      showMoment(ev);
    } else if (ev.kind === "route-charted") {
      showToast("Optional route charted", "deliver to " + ev.toName);
      changed = true;
    } else if (ev.kind === "route-delivered") {
      showToast("Delivered to " + ev.name, `+${ev.payout.light}✦ +${ev.payout.lore}❖ +${ev.payout.xp}▲`);
      changed = true;
    } else if (ev.kind === "route-cleared") {
      showToast("Route cleared", "no goal but the sky");
      changed = true;
    } else if (ev.kind === "annotation-added") {
      showToast("Waypoint placed", ev.annotation.name);
      changed = true;
    } else if (ev.kind === "annotation-renamed" || ev.kind === "annotation-removed") {
      changed = true;
    } else if (ev.kind === "postcard-added") {
      showToast("Postcard kept", ev.postcard.title);
      changed = true;
    } else if (ev.kind === "postcard-removed" || ev.kind === "postcard-dropped") {
      changed = true;
    } else if (ev.kind === "bloom-mode") {
      showToast(ev.enabled ? "Bloom Run enabled" : "Bloom Run off",
        ev.enabled ? "optional chapters and storm" : "back to pure exploration");
      changed = true;
    } else if (ev.kind === "bloom-payout") {
      showToast("Chapter bloomed", `+${ev.payout.light}✦ · optional Bloom Run`);
      changed = true;
    } else if (ev.kind === "gust-optional") {
      showToast("Storm gust · optional mode", "shelter at a shrine to keep your carry");
    }
  }
  if (changed || evts.length) {
    updateHudNow();
    if (atlasOpen) renderAtlas();
  }
}

// ---------------------------------------------------------------- Map drawing
const REGION_RGB = REGION_HEX.map((hex) => {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
});
const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

let exploredCache = null;
let exploredCacheCount = -1;
function getExploredCells() {
  const count = explore.stats().exploredCells;
  if (!exploredCache || count !== exploredCacheCount) {
    exploredCache = explore.exploredCells();
    exploredCacheCount = count;
  }
  return exploredCache;
}

function fitCanvas(canvas) {
  const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
  const cw = Math.round(canvas.clientWidth || canvas.width || 200);
  const ch = Math.round(canvas.clientHeight || canvas.height || 200);
  const bw = Math.round(cw * dpr), bh = Math.round(ch * dpr);
  if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
  return { ctx: canvas.getContext("2d"), w: cw, h: ch, dpr };
}

function drawMap(canvas, opts) {
  const { ctx, w, h, dpr } = fitCanvas(canvas);
  if (!ctx || w <= 0 || h <= 0) return;
  const fullWorld = !!opts.fullWorld;
  const labels = !!opts.labels;
  const range = opts.range;
  const centerX = opts.centerX, centerZ = opts.centerZ;
  const cx = w / 2, cy = h / 2;
  const R = Math.max(12, Math.min(w, h) / 2 - 2);
  const scale = R / range;
  const now = opts.now || performance.now();
  const shipX = state.pos.x, shipY = state.pos.y, shipZ = state.pos.z;
  const shipMap = { x: cx + (shipX - centerX) * scale, y: cy + (shipZ - centerZ) * scale };

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.closePath();
  const bg = ctx.createRadialGradient(cx, cy, R * 0.05, cx, cy, R);
  bg.addColorStop(0, "rgba(24,48,46,.98)");
  bg.addColorStop(0.68, "rgba(11,27,29,.98)");
  bg.addColorStop(1, "rgba(5,14,18,.99)");
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.clip();

  // --- explored cells (painted by region) vs unknown (left dark) ---
  const cellR = EXPLORE_CELL * scale * 1.08;
  const cells = getExploredCells();
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    const wx = cell.cx * EXPLORE_CELL, wz = cell.cz * EXPLORE_CELL;
    const px = cx + (wx - centerX) * scale;
    const py = cy + (wz - centerZ) * scale;
    if (px < -cellR || py < -cellR || px > w + cellR || py > h + cellR) continue;
    const reg = terrain.regionAt(wx, wz);
    const rgb = REGION_RGB[reg.index & 3] || REGION_RGB[0];
    ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},.32)`;
    ctx.beginPath();
    ctx.arc(px, py, cellR, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- river, only across explored ground ---
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  const zStep = Math.max(10, range / 46);
  const riverW = Math.max(1.6, Math.min(7, 5.2 * scale));
  ctx.strokeStyle = "rgba(166,236,212,.34)";
  ctx.lineWidth = riverW;
  ctx.beginPath();
  let pen = false;
  for (let z = centerZ - range; z <= centerZ + range; z += zStep) {
    const x = terrain.riverCenterX(z);
    if (!explore.isExplored(x, z)) { pen = false; continue; }
    const px = cx + (x - centerX) * scale;
    const py = cy + (z - centerZ) * scale;
    if (pen) ctx.lineTo(px, py); else { ctx.moveTo(px, py); pen = true; }
  }
  ctx.stroke();

  // --- range rings + scale (full atlas) ---
  if (fullWorld) {
    ctx.strokeStyle = "rgba(255,238,208,.09)";
    ctx.lineWidth = 1;
    for (const r of [500, 1000]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(255,238,208,.3)";
    ctx.font = "600 9px " + FONT;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("500u", cx, cy - 500 * scale + 9);
    ctx.fillText("1000u", cx, cy - 1000 * scale + 9);
  } else {
    ctx.strokeStyle = "rgba(255,238,208,.09)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 100 * scale, 0, Math.PI * 2);
    ctx.stroke();
  }

  const entries = explore.entries();

  // --- region names (discovered only) ---
  for (const e of entries) {
    if (e.type !== "region" || !e.discovered) continue;
    const px = cx + (e.x - centerX) * scale;
    const py = cy + (e.z - centerZ) * scale;
    if (px < 12 || py < 12 || px > w - 12 || py > h - 12) continue;
    ctx.font = "750 " + (fullWorld ? 11 : 9) + "px " + FONT;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const rgb = REGION_RGB[e.regionIndex & 3] || REGION_RGB[0];
    ctx.fillStyle = `rgba(${Math.min(255, rgb[0] + 35)},${Math.min(255, rgb[1] + 35)},${Math.min(255, rgb[2] + 35)},.88)`;
    ctx.strokeStyle = "rgba(5,14,18,.7)";
    ctx.lineWidth = 2.4;
    const label = REGION_SHORT_NAMES[terrain.regionAt(e.x, e.z).id] || e.name;
    ctx.strokeText(label, px, py);
    ctx.fillText(label, px, py);
  }

  function mapPos(e, clampRim) {
    let dx = (e.x - centerX) * scale, dz = (e.z - centerZ) * scale;
    const d = Math.hypot(dx, dz);
    const maxD = R - 10;
    let off = false;
    if (d > maxD) {
      if (!clampRim) return null;
      const f = maxD / d;
      dx *= f; dz *= f; off = true;
    }
    return { x: cx + dx, y: cy + dz, off };
  }

  // --- optional route line ---
  const route = explore.routeInfo(shipX, shipY, shipZ);
  if (route) {
    const from = explore.entry(route.from), to = explore.entry(route.to);
    if (from && to) {
      const a = mapPos(from, true), b = mapPos(to, true);
      if (a && b) {
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.lineDashOffset = -now * 0.012;
        ctx.strokeStyle = "rgba(240,183,162,.82)";
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // --- waypoint annotations ---
  const annotations = explore.annotations();
  for (const a of annotations) {
    const p = mapPos(a, true);
    if (!p) continue;
    ctx.fillStyle = "rgba(166,236,212,.95)";
    ctx.strokeStyle = "rgba(5,14,18,.7)";
    ctx.lineWidth = 1.2;
    const s = 4;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - s); ctx.lineTo(p.x + s, p.y); ctx.lineTo(p.x, p.y + s); ctx.lineTo(p.x - s, p.y);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (labels && !p.off) {
      ctx.font = "650 9.5px " + FONT;
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(216,244,236,.92)";
      ctx.strokeStyle = "rgba(5,14,18,.8)";
      ctx.lineWidth = 2.4;
      ctx.strokeText(a.name, p.x + 7, p.y);
      ctx.fillText(a.name, p.x + 7, p.y);
    }
  }

  // --- atlas entries ---
  for (const e of entries) {
    if (e.type === "region") continue;
    const p = mapPos(e, fullWorld ? false : true);
    if (!p) continue;
    if (!fullWorld && p.off && !e.discovered) continue;
    const exploredHere = explore.isExplored(e.x, e.z);
    if (!e.discovered) {
      if (!exploredHere) continue;
      // Unknown place: a hollow question mark once its ground is on the map.
      if (!fullWorld && p.off) continue;
      ctx.font = "750 10px " + FONT;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(232,226,208,.5)";
      ctx.fillText("?", p.x, p.y);
      continue;
    }
    const color = e.type === "vista" ? "rgba(240,183,162,.98)"
      : e.type === "hidden" ? "rgba(166,236,212,.98)"
        : e.type === "shrine" ? "rgba(255,232,187,.98)" : "rgba(255,246,224,.95)";
    ctx.fillStyle = color;
    ctx.strokeStyle = "rgba(5,14,18,.75)";
    ctx.lineWidth = 1.1;
    const size = e.vertical ? 5.6 : 4.4;
    ctx.beginPath();
    if (e.type === "landmark") {
      ctx.moveTo(p.x, p.y - size); ctx.lineTo(p.x + size, p.y + size * 0.75); ctx.lineTo(p.x - size, p.y + size * 0.75);
      ctx.closePath();
    } else if (e.type === "vista") {
      ctx.moveTo(p.x, p.y - size); ctx.lineTo(p.x + size, p.y); ctx.lineTo(p.x, p.y + size); ctx.lineTo(p.x - size, p.y);
      ctx.closePath();
    } else if (e.type === "shrine") {
      ctx.moveTo(p.x, p.y - size); ctx.lineTo(p.x + size, p.y); ctx.lineTo(p.x, p.y + size); ctx.lineTo(p.x - size, p.y);
      ctx.closePath();
    } else {
      const inner = size * 0.42;
      ctx.moveTo(p.x, p.y - size); ctx.lineTo(p.x + inner, p.y - inner); ctx.lineTo(p.x + size, p.y);
      ctx.lineTo(p.x + inner, p.y + inner); ctx.lineTo(p.x, p.y + size); ctx.lineTo(p.x - inner, p.y + inner);
      ctx.lineTo(p.x - size, p.y); ctx.lineTo(p.x - inner, p.y - inner);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
    if (e.vertical) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, size + 3.5, 0, Math.PI * 2);
      ctx.strokeStyle = e.type === "hidden" ? "rgba(166,236,212,.55)" : "rgba(240,183,162,.55)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (labels && !p.off) {
      ctx.font = "650 9.5px " + FONT;
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(251,244,228,.92)";
      ctx.strokeStyle = "rgba(5,14,18,.82)";
      ctx.lineWidth = 2.4;
      ctx.strokeText(e.name, p.x + 8, p.y);
      ctx.fillText(e.name, p.x + 8, p.y);
    }
  }

  // --- active route destination pulse ---
  if (route) {
    const to = explore.entry(route.to);
    const p = to ? mapPos(to, true) : null;
    if (p) {
      const pulse = 7.5 + Math.sin(now * 0.004) * 2.2;
      ctx.strokeStyle = "rgba(240,183,162,.85)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, pulse, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // --- player arrow ---
  const fx = Math.sin(state.yaw), fz = Math.cos(state.yaw);
  ctx.save();
  ctx.translate(shipMap.x, shipMap.y);
  ctx.rotate(Math.atan2(fx, -fz));
  ctx.beginPath();
  ctx.arc(0, 0, fullWorld ? 7.2 : 8.6, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(8,22,26,.72)";
  ctx.fill();
  const aSize = fullWorld ? 6.2 : 7.4;
  ctx.beginPath();
  ctx.moveTo(0, -aSize * 1.15);
  ctx.lineTo(aSize * 0.72, aSize * 0.62);
  ctx.lineTo(0, aSize * 0.26);
  ctx.lineTo(-aSize * 0.72, aSize * 0.62);
  ctx.closePath();
  ctx.fillStyle = "rgba(251,244,228,.98)";
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(12,26,24,.85)";
  ctx.stroke();
  ctx.restore();

  ctx.restore(); // clip

  // rim + north
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255,238,208,.26)";
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.font = "750 " + (fullWorld ? 11 : 10) + "px " + FONT;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(166,236,212,.95)";
  ctx.fillText("N", cx, cy - R + Math.max(9, R * 0.12));
}

function drawMinimap(now) {
  drawMap(minimapCanvas, {
    fullWorld: false, labels: false, range: 330,
    centerX: state.pos.x, centerZ: state.pos.z, now,
  });
}

function drawAtlas(now) {
  drawMap(atlasCanvas, {
    fullWorld: true, labels: true, range: terrain.WORLD_RADIUS || 1150,
    centerX: 0, centerZ: 0, now,
  });
}

// ---------------------------------------------------------------- Atlas panel
let atlasOpen = false;
let pickFrom = null;

function setAtlasOpen(open) {
  atlasOpen = !!open;
  atlasEl.classList.toggle("is-show", atlasOpen);
  atlasEl.setAttribute("aria-hidden", atlasOpen ? "false" : "true");
  btnAtlas.classList.toggle("is-active", atlasOpen);
  if (atlasOpen) {
    renderAtlas();
    requestAnimationFrame(() => {
      drawAtlas(performance.now());
    });
  }
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function entryLabel(id) {
  const e = explore.entry(id);
  return e ? e.displayName : id;
}

function renderAtlas() {
  const st = explore.stats();
  const comp = st.completion;
  atlasCompletionEl.textContent = `${comp.percent}% · ${comp.found}/${comp.total} places`;

  // Suggested routes
  suggestedListEl.textContent = "";
  const suggestions = explore.suggestedRoutes();
  if (!suggestions.length) suggestedListEl.appendChild(el("p", "postcard-empty", "No suggested routes in this world."));
  for (const r of suggestions) {
    const row = el("div", "list-row" + (r.active ? " is-found" : ""));
    const main = el("div", "row-main");
    main.appendChild(el("div", "row-title", r.name));
    const sub = el("div", "row-sub", `${r.note} · +${r.payout.light}✦ +${r.payout.xp}▲${r.available ? "" : " · discover both shrines first"}`);
    main.appendChild(sub);
    const actions = el("div", "row-actions");
    const btn = el("button", r.active ? "is-active" : "", r.active ? "Active" : "Chart route");
    btn.type = "button";
    btn.disabled = !r.available || r.active;
    btn.addEventListener("click", () => {
      const res = explore.chartSuggestedRoute(r.id);
      if (!res.ok) showToast("Route unavailable", res.reason);
      flushEvents();
      if (atlasOpen) { renderAtlas(); drawAtlas(performance.now()); }
    });
    actions.appendChild(btn);
    row.appendChild(main); row.appendChild(actions);
    suggestedListEl.appendChild(row);
  }

  // Hubs picker
  routePickerNoteEl.textContent = pickFrom
    ? `Route picker: origin ${entryLabel(pickFrom)} — choose a destination.`
    : "Pick an origin, then choose a destination. Nothing is charted automatically.";
  hubsListEl.textContent = "";
  for (const hub of explore.entries().filter((e) => e.routeHub)) {
    const row = el("div", "list-row" + (hub.discovered ? " is-found" : " is-unknown"));
    const main = el("div", "row-main");
    main.appendChild(el("div", "row-title", hub.discovered ? hub.name : hub.placeholder));
    main.appendChild(el("div", "row-sub", hub.discovered
      ? `${hub.type === "hidden" ? "sky dock" : "shrine"} · route hub${hub.vertical ? " · vertical secret" : ""}`
      : hub.clue));
    row.appendChild(main);
    const actions = el("div", "row-actions");
    if (!hub.discovered) {
      const b = el("button", "", "Discover first");
      b.type = "button"; b.disabled = true; actions.appendChild(b);
    } else if (st.route && st.route.to === hub.id) {
      const b = el("button", "is-active", "Destination");
      b.type = "button"; b.disabled = true; actions.appendChild(b);
    } else {
      const pickBtn = el("button", pickFrom === hub.id ? "is-active" : "", pickFrom === hub.id ? "Origin ✓" : "Pick origin");
      pickBtn.type = "button";
      pickBtn.addEventListener("click", () => {
        pickFrom = pickFrom === hub.id ? null : hub.id;
        renderAtlas();
      });
      actions.appendChild(pickBtn);
      if (pickFrom && pickFrom !== hub.id) {
        const chartBtn = el("button", "", "Chart here");
        chartBtn.type = "button";
        chartBtn.addEventListener("click", () => {
          const res = explore.setRoute(pickFrom, hub.id);
          if (!res.ok) showToast("Route unavailable", res.reason);
          pickFrom = null;
          flushEvents();
          if (atlasOpen) { renderAtlas(); drawAtlas(performance.now()); }
        });
        actions.appendChild(chartBtn);
      }
    }
    row.appendChild(actions);
    hubsListEl.appendChild(row);
  }

  // Waypoints
  waypointsListEl.textContent = "";
  const anns = explore.annotations();
  if (!anns.length) waypointsListEl.appendChild(el("p", "postcard-empty", "No waypoints yet. Drop one at the ship or press F."));
  for (const a of anns) {
    const row = el("div", "list-row");
    const main = el("div", "row-main");
    main.appendChild(el("div", "row-title", a.name));
    main.appendChild(el("div", "row-sub", `${Math.round(Math.hypot(a.x - state.pos.x, a.z - state.pos.z))}u from ship · ${Math.round(a.x)}, ${Math.round(a.z)}`));
    const actions = el("div", "row-actions");
    const rm = el("button", "", "Remove");
    rm.type = "button";
    rm.addEventListener("click", () => {
      explore.removeAnnotation(a.id);
      flushEvents();
      renderAtlas();
    });
    actions.appendChild(rm);
    row.appendChild(main); row.appendChild(actions);
    waypointsListEl.appendChild(row);
  }

  // Postcards
  postcardsListEl.textContent = "";
  const cards = explore.postcards();
  if (!cards.length) postcardsListEl.appendChild(el("p", "postcard-empty", "No postcards yet. Press P to capture the view."));
  for (const pc of cards) {
    const thumb = el("button", "postcard-thumb");
    thumb.type = "button";
    if (pc.image) {
      const img = document.createElement("img");
      img.src = pc.image; img.alt = pc.caption || pc.title;
      thumb.appendChild(img);
    }
    thumb.appendChild(el("span", "thumb-cap", pc.caption || pc.title));
    thumb.addEventListener("click", () => openPostcardView(pc.id));
    postcardsListEl.appendChild(thumb);
  }

  // Discovery entries grouped by type
  entriesListEl.textContent = "";
  const all = explore.entries();
  const groups = [["region", "Regions"], ["landmark", "Landmarks"], ["vista", "Vistas"], ["shrine", "Shrines"], ["hidden", "Hidden places"]];
  for (const [type, label] of groups) {
    const list = all.filter((e) => e.type === type);
    if (!list.length) continue;
    const found = list.filter((e) => e.discovered).length;
    entriesListEl.appendChild(el("div", "entry-group", `${label} ${found}/${list.length}`));
    for (const e of list) {
      const row = el("div", "list-row " + (e.discovered ? "is-found" : "is-unknown"));
      const main = el("div", "row-main");
      main.appendChild(el("div", "row-title", e.discovered ? e.name : "? " + e.placeholder));
      const sub = e.discovered
        ? `was “${e.placeholder}” · +${e.payout.light}✦ +${e.payout.lore}❖ +${e.payout.xp}▲${e.vertical ? " · vertical" : ""}`
        : e.clue;
      main.appendChild(el("div", "row-sub", sub));
      row.appendChild(main);
      entriesListEl.appendChild(row);
    }
  }

  // Bloom toggle
  const bloom = st.bloom;
  bloomToggleBtn.textContent = bloom.enabled ? "Disable Bloom Run (optional)" : "Enable Bloom Run (optional)";
  bloomToggleBtn.classList.toggle("is-active", bloom.enabled);
}

// ---------------------------------------------------------------- Actions: waypoint, postcards, reset
function currentPlaceLabel() {
  const entries = explore.entries().filter((e) => e.discovered && e.type !== "region");
  let best = null, bestD = Infinity;
  for (const e of entries) {
    const d = Math.hypot(e.x - state.pos.x, e.z - state.pos.z);
    if (d < bestD) { bestD = d; best = e; }
  }
  if (best && bestD < 170) return best.name;
  const region = terrain.regionAt(state.pos.x, state.pos.z);
  const regionEntry = explore.entries().find((e) => e.type === "region" && e.regionIndex === region.index);
  if (regionEntry && regionEntry.discovered) return regionEntry.name;
  return "Uncharted Lands";
}

function addWaypoint(name) {
  const a = explore.addAnnotation({
    x: state.pos.x, y: state.pos.y, z: state.pos.z,
    name: name && name.trim() ? name.trim() : "",
  });
  if (!a) showToast("Waypoint limit reached", "remove one first");
  flushEvents();
  if (atlasOpen) renderAtlas();
  return a;
}

function addWaypointAtShip() {
  return addWaypoint(waypointNameEl ? waypointNameEl.value : "");
}

function captureImage() {
  renderer.render(scene, camera);
  const src = renderer.domElement;
  const c = document.createElement("canvas");
  const w = 640;
  c.width = w;
  c.height = Math.max(1, Math.round(w * (src.height / Math.max(1, src.width))));
  const g = c.getContext("2d");
  g.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.62);
}

let pendingCapture = null;
function openCapture() {
  if (!started) return;
  const image = captureImage();
  const place = currentPlaceLabel();
  pendingCapture = {
    image,
    place,
    title: "Postcard · " + place,
    x: state.pos.x, y: state.pos.y, z: state.pos.z,
  };
  captureTitleEl.textContent = pendingCapture.title;
  captureImgEl.src = image;
  captureCaptionEl.value = "";
  captureEl.classList.add("is-show");
  captureEl.setAttribute("aria-hidden", "false");
  setTimeout(() => { try { captureCaptionEl.focus(); } catch (err) { /* ignore */ } }, 30);
}
function closeCapture() {
  pendingCapture = null;
  captureEl.classList.remove("is-show");
  captureEl.setAttribute("aria-hidden", "true");
}
function saveCapture() {
  if (!pendingCapture) return;
  const caption = captureCaptionEl.value.trim();
  const pc = explore.addPostcard({
    image: pendingCapture.image,
    title: pendingCapture.title,
    caption,
    place: pendingCapture.place,
    x: pendingCapture.x, y: pendingCapture.y, z: pendingCapture.z,
  });
  const id = pc && pc.id;
  closeCapture();
  flushEvents();
  if (atlasOpen) renderAtlas();
  if (id) openPostcardView(id);
}

function openPostcardView(id) {
  const pc = explore.postcards().find((p) => p.id === id);
  if (!pc) return;
  postcardTitleEl.textContent = pc.title;
  if (pc.image) { postcardImgEl.src = pc.image; postcardImgEl.hidden = false; }
  else postcardImgEl.hidden = true;
  postcardCaptionEl.textContent = pc.caption || "(no caption)";
  postcardMetaEl.textContent = `${pc.place} · ${Math.round(pc.x)}, ${Math.round(pc.z)} · atlas ${pc.completion}% · seed ${explore.seed}`;
  postcardViewEl.dataset.postcardId = pc.id;
  postcardViewEl.classList.add("is-show");
  postcardViewEl.setAttribute("aria-hidden", "false");
}
function closePostcardView() {
  postcardViewEl.classList.remove("is-show");
  postcardViewEl.setAttribute("aria-hidden", "true");
}

function resetJourney() {
  explore.reset();
  pickFrom = null;
  clearOnboardingStore();
  onboarding = { active: false, stage: "done", winTimer: 0 };
  goalCardEl.classList.remove("is-show", "is-win");
  hideMoment();
  refreshMarkers();
  updateHudNow();
  if (atlasOpen) { renderAtlas(); drawAtlas(performance.now()); }
  drawMinimap(performance.now());
  showToast("Journey reset", "atlas cleared");
}

function closeOverlays() {
  if (captureEl.classList.contains("is-show")) { closeCapture(); return; }
  if (postcardViewEl.classList.contains("is-show")) { closePostcardView(); return; }
  if (atlasOpen) setAtlasOpen(false);
}

// ---------------------------------------------------------------- DOM listeners
btnAtlas.addEventListener("click", () => setAtlasOpen(!atlasOpen));
atlasCloseBtn.addEventListener("click", () => setAtlasOpen(false));
btnWaypoint.addEventListener("click", () => addWaypointAtShip());
btnPostcard.addEventListener("click", openCapture);
routeCancelBtn.addEventListener("click", () => {
  explore.clearRoute();
  flushEvents();
  if (atlasOpen) renderAtlas();
});
waypointAddBtn.addEventListener("click", () => {
  addWaypointAtShip();
  waypointNameEl.value = "";
});
waypointNameEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    addWaypointAtShip();
    waypointNameEl.value = "";
  }
});
captureSaveBtn.addEventListener("click", saveCapture);
captureDiscardBtn.addEventListener("click", closeCapture);
postcardCloseBtn.addEventListener("click", closePostcardView);
const postcardRemoveBtn = document.getElementById("postcard-remove");
if (postcardRemoveBtn) {
  postcardRemoveBtn.addEventListener("click", () => {
    const id = postcardViewEl.dataset.postcardId;
    if (id) explore.removePostcard(id);
    closePostcardView();
    flushEvents();
    if (atlasOpen) renderAtlas();
  });
}
bloomToggleBtn.addEventListener("click", () => {
  const on = !explore.bloomState().enabled;
  explore.setBloomRun(on);
  flushEvents();
  updateHudNow();
  if (atlasOpen) renderAtlas();
});
resetBtn.addEventListener("click", resetJourney);

atlasEl.addEventListener("pointerdown", (e) => { if (e.target === atlasEl) setAtlasOpen(false); });
captureEl.addEventListener("pointerdown", (e) => { if (e.target === captureEl) closeCapture(); });
postcardViewEl.addEventListener("pointerdown", (e) => { if (e.target === postcardViewEl) closePostcardView(); });

window.addEventListener("keydown", (e) => {
  const t = e.target;
  const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
  if (!started) {
    if (!typing && (e.code === "Enter" || e.code === "Space")) { e.preventDefault(); start(); }
    return;
  }
  if (typing) {
    if (e.code === "Escape") { e.preventDefault(); closeOverlays(); }
    return;
  }
  if (e.code === "Escape") { e.preventDefault(); closeOverlays(); return; }
  if (e.code === "KeyM") { e.preventDefault(); setAtlasOpen(!atlasOpen); return; }
  if (e.code === "KeyF") { e.preventDefault(); addWaypointAtShip(); return; }
  if (e.code === "KeyP") { e.preventDefault(); openCapture(); return; }
  if (e.code === "Space" || e.code === "ControlLeft") e.preventDefault();
  keys.add(e.code);
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => { keys.clear(); dragging = false; });

window.addEventListener("resize", () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  if (atlasOpen) drawAtlas(performance.now());
  drawMinimap(performance.now());
});

// ---------------------------------------------------------------- Debug/screenshot hooks
function ensureStarted() {
  if (!started) start();
}

function teleport(x, y, z, opts = {}) {
  ensureStarted();
  state.pos.set(x, y, z);
  state.vel.set(0, 0, 0);
  ship.position.copy(state.pos);
  if (opts.yaw !== undefined) { state.yaw = opts.yaw; state.pitch = opts.pitch || 0; }
  if (opts.aim) aimAt(opts.aim.x, opts.aim.y, opts.aim.z);
  streamUpdate(true);
  stepFlight(0.001);
  if (opts.settle !== false) {
    explore.update(0.02, state.pos.x, state.pos.y, state.pos.z, true);
    handleEvents(explore.drainEvents());
    refreshMarkers();
    updateHudNow();
    drawMinimap(performance.now());
    if (atlasOpen) { drawAtlas(performance.now()); renderAtlas(); }
  }
  return { x: state.pos.x, y: state.pos.y, z: state.pos.z };
}

function visitEntry(id, opts = {}) {
  const e = explore.entry(id);
  if (!e) return null;
  const dx = opts.dx || 0, dy = opts.dy || 0, dz = opts.dz || 0;
  const pos = teleport(e.x + dx, e.y + dy, e.z + dz, {
    settle: opts.settle !== false,
    aim: opts.aim || { x: e.x, y: e.y + (e.type === "shrine" || e.type === "hidden" ? 4 : 0), z: e.z },
  });
  return pos;
}

function setView(name) {
  ensureStarted();
  if (name === "spawn" || name === "intro") {
    const sp = placements.spawn;
    const first = placements.shrines.find((s) => s.spawnShrine) || placements.shrines[0];
    teleport(sp.x, sp.y, sp.z, { settle: false, aim: { x: first.x, y: first.y + 7, z: first.z } });
    updateGoalCard(0);
    updateHudNow();
    drawMinimap(performance.now());
    return true;
  }
  if (name === "lantern") {
    const e = explore.entry(firstShrineId);
    if (!e) return false;
    const sp = placements.spawn;
    const dx = sp.x - e.x, dz = sp.z - e.z;
    const d = Math.hypot(dx, dz) || 1;
    const dist = 58;
    teleport(e.x + (dx / d) * dist, e.y + 12, e.z + (dz / d) * dist, {
      settle: false, aim: { x: e.x, y: e.y + 7, z: e.z },
    });
    updateHudNow();
    drawMinimap(performance.now());
    return true;
  }
  if (name === "summit") {
    const e = explore.entry("shrine-summit");
    if (!e) return false;
    teleport(e.x + 24, e.y + 12, e.z + 24, { settle: true, aim: { x: e.x, y: e.y + 4, z: e.z } });
    return true;
  }
  if (name === "dock") {
    const e = explore.entry("sky-harbour-dock");
    if (!e) return false;
    teleport(e.x + 16, e.y + 8, e.z + 16, { settle: true, aim: { x: e.x, y: e.y + 24, z: e.z } });
    return true;
  }
  if (name === "vista") {
    const e = explore.entries().find((x) => x.type === "vista");
    if (!e) return false;
    const s = terrain.summit;
    const pos = teleport(e.x, e.y + 4, e.z, {
      settle: true,
      aim: { x: s.x, y: terrain.heightAt(s.x, s.z) * 0.55, z: s.z },
    });
    return !!pos;
  }
  if (name === "lake") {
    const e = explore.entries().find((x) => x.kind === "lake");
    if (!e) return false;
    const pos = teleport(e.x + 30, terrain.heightAt(e.x + 30, e.z + 30) + 18, e.z + 30, {
      settle: true, aim: { x: e.x, y: e.y + 2, z: e.z },
    });
    return !!pos;
  }
  if (name === "hamlet") {
    const e = explore.entries().find((x) => x.kind === "hamlet");
    if (!e) return false;
    const pos = teleport(e.x + 30, e.y + 16, e.z + 30, {
      settle: true, aim: { x: e.x, y: e.y + 4, z: e.z },
    });
    return !!pos;
  }
  return false;
}

window.__explore = {
  terrain, placements,
  start: () => { start(); return getState(); },
  teleport,
  visitEntry,
  setView,
  aimAt,
  getState() {
    const st = explore.stats();
    return {
      started,
      onboarding: { ...onboarding },
      stats: st,
      ship: { x: state.pos.x, y: state.pos.y, z: state.pos.z, yaw: state.yaw, pitch: state.pitch, speed: state.vel.length() },
      atlasOpen,
      momentVisible: momentEl.classList.contains("is-show"),
      routeHudVisible: !routeHudEl.hidden,
      tiles: tiles.size,
      queued: buildQueue.length,
      profile: profileName,
      entries: explore.entries().map((e) => ({ id: e.id, type: e.type, name: e.name, placeholder: e.placeholder, displayName: e.displayName, discovered: e.discovered })),
    };
  },
  openAtlas(open = true) { setAtlasOpen(open); if (open) drawAtlas(performance.now()); return atlasOpen; },
  setRoute(from, to) { const r = explore.setRoute(from, to); flushEvents(); if (atlasOpen) renderAtlas(); return r; },
  chartSuggestedRoute(id) { const r = explore.chartSuggestedRoute(id); flushEvents(); if (atlasOpen) renderAtlas(); return r; },
  clearRoute() { const r = explore.clearRoute(); flushEvents(); if (atlasOpen) renderAtlas(); return r; },
  addAnnotation(name) { return addWaypoint(name || "Waypoint"); },
  setBloomRun(on) { const r = explore.setBloomRun(on); flushEvents(); if (atlasOpen) renderAtlas(); return r; },
  openCapture() { openCapture(); return true; },
  capturePostcard(caption) {
    if (!started) start();
    const image = captureImage();
    const place = currentPlaceLabel();
    const pc = explore.addPostcard({
      image, caption: caption || "", title: "Postcard · " + place, place,
      x: state.pos.x, y: state.pos.y, z: state.pos.z,
    });
    flushEvents();
    if (pc) openPostcardView(pc.id);
    if (atlasOpen) renderAtlas();
    return pc ? { id: pc.id, title: pc.title, place: pc.place, completion: pc.completion } : null;
  },
  openPostcardView(id) { openPostcardView(id); return true; },
  closeOverlays() { closeOverlays(); },
  holdMoment(on = true) {
    momentHold = !!on;
    if (!on && momentEl.classList.contains("is-show")) momentUntil = performance.now() + 6500;
    return momentHold;
  },
  hideMoment,
  resetJourney,
  drawMaps() { drawMinimap(performance.now()); if (atlasOpen) drawAtlas(performance.now()); },
  explore,
  positions: {
    get spawn() { return placements.spawn; },
    get summitShrine() { const e = explore.entry("shrine-summit"); return e ? { x: e.x, y: e.y, z: e.z } : null; },
    get skyDock() { const e = explore.entry("sky-harbour-dock"); return e ? { x: e.x, y: e.y, z: e.z } : null; },
    get firstShrine() { const e = explore.entry(firstShrineId); return e ? { x: e.x, y: e.y, z: e.z, name: e.name } : null; },
  },
};

// ---------------------------------------------------------------- Boot + loop
spawnAtStart();
renderAtlasInitial();
function renderAtlasInitial() {
  atlasCompletionEl.textContent = "0%";
}
if (params.get("autostart") === "1") start();
if (params.get("view")) {
  start();
  setView(params.get("view"));
}

const clock = new THREE.Clock();
let lastMinimap = 0, lastHud = 0, lastAtlasDraw = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  stepFlight(dt);
  // streaming refresh roughly every 0.22 s
  frame.streamClock = (frame.streamClock || 0) - dt;
  if (frame.streamClock <= 0) {
    frame.streamClock = 0.22;
    streamUpdate(false);
  }
  drainQueue(4);

  explore.update(dt, state.pos.x, state.pos.y, state.pos.z, started);
  handleEvents(explore.drainEvents());
  updateGoalCard(dt);

  const now = performance.now();
  updateToast(now);
  updateMoment(now);
  if (now - lastHud > 140) {
    lastHud = now;
    updateHudNow();
  }
  if (now - lastMinimap > 55) {
    lastMinimap = now;
    drawMinimap(now);
  }
  if (atlasOpen && now - lastAtlasDraw > 120) {
    lastAtlasDraw = now;
    drawAtlas(now);
  }

  renderer.render(scene, camera);
}
updateHudNow();
updateGoalCard(0);
drawMinimap(performance.now());
frame();
