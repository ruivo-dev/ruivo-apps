/**
 * World v2 preview (LD-046 terrain + LD-051 flight) — STANDALONE PROTOTYPE.
 * Does not touch the shipping game (apps/lumen-drift/app.js). Streams analytic
 * heightfield tiles from terrain2.js around the ship with distance LOD.
 *   ?quality=low|mid|high  ?view=valley|summit|thermal
 * Debug/screenshot hook: window.__world2.{getStats,setView,settle,step,setPaused,renderOnce}
 */
import * as THREE from "../../apps/lumen-drift/three.module.min.js";
import { createControls } from "../../apps/lumen-drift/controls.js";
import { mulberry32, REGION_HEX } from "../../apps/lumen-drift/world.js";
import {
  createTerrain2, WATER_LEVEL, FLIGHT_CEILING, TILE_SIZE, altitudeBandAt,
} from "../../apps/lumen-drift/terrain2.js";

const params = new URLSearchParams(location.search);
const PROFILES = {
  // radius: base stream radius (u); segs per 96u tile by LOD ring (<=192 / <=384 / else)
  low:  { radius: 440, segs: [12, 6, 3], pixelRatio: 1 },
  mid:  { radius: 560, segs: [16, 8, 4], pixelRatio: 1.5 },
  high: { radius: 650, segs: [20, 10, 5], pixelRatio: 2 },
};
const profileName = PROFILES[params.get("quality")] ? params.get("quality") : "mid";
const P = PROFILES[profileName];
const terrain = createTerrain2();

const SCALE = {
  ceiling: FLIGHT_CEILING,
  fogNearValley: 130, fogNearSky: 380,
  fogFarSky: 1120,
  cameraFarValley: 3000, cameraFarSky: 5200,
  chaseValley: 8.5, chaseSky: 16, chaseSpeed: 4,
  streamGrow: 0.35,
};

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, P.pixelRatio));
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe4f2, SCALE.fogNearValley, P.radius * 1.18);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.5, SCALE.cameraFarValley);

const controls = createControls({ canvas: renderer.domElement });
document.body.classList.add("playing");

scene.add(new THREE.HemisphereLight(0xd8ecff, 0x4a6b4f, 1.15));
const sun = new THREE.DirectionalLight(0xfff2d8, 2.0);
sun.position.set(-0.45, 0.8, 0.35).multiplyScalar(600);
scene.add(sun);

// Gradient sky dome (sky stays visible above peaks; fog is separate).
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

// ---------- Ship (simple primitives; shipping ship art is LD-052's job) ----------
const ship = new THREE.Group();
{
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xdfe8f2, roughness: 0.35, metalness: 0.55 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x223344, emissive: 0xff9a3c, emissiveIntensity: 2.2 });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0x51708f, roughness: 0.5, metalness: 0.4 });
  const nose = new THREE.ConeGeometry(0.55, 3.4, 8); nose.rotateX(-Math.PI / 2);
  const hull = new THREE.Mesh(nose, hullMat); hull.position.z = -0.6; ship.add(hull);
  const bodyGeo = new THREE.CylinderGeometry(0.5, 0.62, 2.0, 8); bodyGeo.rotateX(Math.PI / 2);
  scene.add(ship);
  ship.add(new THREE.Mesh(bodyGeo, hullMat));
  const wing = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.1, 0.95), wingMat); wing.position.z = 0.8; ship.add(wing);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 0.8), wingMat); tail.position.set(0, 0.5, 1.05); ship.add(tail);
  const engine = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.5, 8), glowMat);
  engine.rotation.x = Math.PI / 2; engine.position.z = 1.2; ship.add(engine);
  const tip = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.12, 0.18), glowMat); tip.position.z = 0.34; ship.add(tip);
}

// ---------- Thermals: translucent column + spiralling particles ----------
const thermalFx = [];
const fxRng = mulberry32((terrain.seed ^ 0x5eed_7e11) >>> 0);
for (const th of terrain.thermals) {
  const hgt = th.topY - th.baseY;
  const col = new THREE.Mesh(
    new THREE.CylinderGeometry(th.radius, th.radius * 0.82, hgt, 20, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffb45c, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }),
  );
  col.position.set(th.x, th.baseY + hgt / 2, th.z);
  scene.add(col);
  const N = 240;
  const pos = new Float32Array(N * 3);
  const seeds = [];
  for (let i = 0; i < N; i++) seeds.push({ f: fxRng(), a: fxRng() * Math.PI * 2, r: 0.25 + fxRng() * 0.7, sp: 0.75 + fxRng() * 0.5 });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffe0a3, size: 1.6, transparent: true, opacity: 0.82, depthWrite: false }));
  pts.frustumCulled = false;
  scene.add(pts);
  thermalFx.push({ th, geo, pos, seeds });
}
function updateThermalParticles(tSec) {
  for (const fx of thermalFx) {
    const { th, pos, seeds } = fx;
    const hgt = th.topY - th.baseY;
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const f = (s.f + tSec * 0.055 * s.sp) % 1;
      const a = s.a + f * 9.0 + tSec * 0.35;
      const r = th.radius * s.r * (0.55 + 0.45 * f);
      pos[i * 3] = th.x + Math.cos(a) * r;
      pos[i * 3 + 1] = th.baseY + 3 + f * (hgt - 6);
      pos[i * 3 + 2] = th.z + Math.sin(a) * r;
    }
    fx.geo.attributes.position.needsUpdate = true;
  }
}
updateThermalParticles(0);

// ---------- Chunked terrain streaming ----------
const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
const tiles = new Map(); // "cx,cz" -> mesh
const buildQueue = [];

const C = (hex) => new THREE.Color(hex);
const COL = {
  sand: C(0xc9b78a), bed: C(0x8a7a5c), grass: C(0x5d8a4a), dry: C(0x9aa05e),
  rock: C(0x80776c), scree: C(0x9a938a), snow: C(0xf4f7fa), forest: C(0x3d6b3a),
};
const REGION_COLORS = REGION_HEX.map((hex) => new THREE.Color(hex));
const REGION_GROUND = [0x497a3f, 0x8b86b8, 0xb07a44, 0x4c8f86].map((hex) => new THREE.Color(hex));
const tmpCol = new THREE.Color();
function vertexColor(x, z, h, slope, out) {
  const region = terrain.regionAt(x, z);
  let snowMask = 0;
  if (h < WATER_LEVEL + 0.4) tmpCol.copy(COL.bed);
  else if (h < WATER_LEVEL + 1.6) tmpCol.copy(COL.sand);
  else {
    const w = region.weights;
    let gr = 0, gg = 0, gb = 0, pr = 0, pg = 0, pb = 0;
    for (let i = 0; i < 4; i++) {
      const gc = REGION_GROUND[i], pc = REGION_COLORS[i], wi = w[i];
      gr += gc.r * wi; gg += gc.g * wi; gb += gc.b * wi;
      pr += pc.r * wi; pg += pc.g * wi; pb += pc.b * wi;
    }
    const kr = Math.min(1, Math.max(0, (h - 76) / 74));
    tmpCol.setRGB(gr, gg, gb);
    tmpCol.lerp(COL.forest, 0.18 * Math.max(0, 1 - Math.abs(h - 22) / 22));
    tmpCol.lerp(COL.dry, Math.min(0.35, Math.max(0, (12 - h) / 24) * 0.35));
    tmpCol.lerp(COL.rock, kr);
    if (slope > 0.45) tmpCol.lerp(COL.rock, Math.min(1, (slope - 0.45) * 1.1));
    if (slope > 1.0) tmpCol.lerp(COL.scree, Math.min(0.7, (slope - 1.0) * 0.8));
    if (h > 148 && slope < 0.9) {
      snowMask = Math.min(1, (h - 148) / 32);
      tmpCol.lerp(COL.snow, snowMask);
    }
    const regionMix = 0.62 * (1 - snowMask * 0.85) * (1 - Math.min(0.5, Math.max(0, slope - 0.8) * 0.35));
    tmpCol.r += (pr - tmpCol.r) * regionMix;
    tmpCol.g += (pg - tmpCol.g) * regionMix;
    tmpCol.b += (pb - tmpCol.b) * regionMix;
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
  const heights = new Float32Array(n * n);
  const rgb = [0, 0, 0];
  let p = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      const h = terrain.heightAt(x, z);
      heights[p] = h;
      positions[p * 3] = x; positions[p * 3 + 1] = h; positions[p * 3 + 2] = z;
      p++;
    }
  }
  p = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      const il = i > 0 ? i - 1 : i, ir = i < n - 1 ? i + 1 : i;
      const ju = j > 0 ? j - 1 : j, jd = j < n - 1 ? j + 1 : j;
      const gx = (heights[j * n + ir] - heights[j * n + il]) / Math.max(step, (ir - il) * step);
      const gz = (heights[jd * n + i] - heights[ju * n + i]) / Math.max(step, (jd - ju) * step);
      vertexColor(x, z, heights[p], Math.hypot(gx, gz), rgb);
      colors[p * 3] = rgb[0]; colors[p * 3 + 1] = rgb[1]; colors[p * 3 + 2] = rgb[2];
      p++;
    }
  }
  const idx = new Uint32Array(segs * segs * 6);
  let q = 0;
  for (let j = 0; j < segs; j++) for (let i = 0; i < segs; i++) {
    const a = j * n + i, b = a + 1, c2 = a + n, d = c2 + 1;
    idx[q++] = a; idx[q++] = c2; idx[q++] = b;
    idx[q++] = b; idx[q++] = c2; idx[q++] = d;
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
  return dist <= 192 ? P.segs[0] : dist <= 384 ? P.segs[1] : P.segs[2];
}

let streamTimer = 0;
function streamRadius() {
  return P.radius * (1 + SCALE.streamGrow * state.altitudeSmooth);
}
function streamUpdate(force) {
  const px = ship.position.x, pz = ship.position.z;
  const radius = streamRadius();
  const want = new Set();
  const range = Math.ceil(radius / TILE_SIZE);
  const ccx = Math.floor(px / TILE_SIZE), ccz = Math.floor(pz / TILE_SIZE);
  const needed = [];
  for (let cz = ccz - range; cz <= ccz + range; cz++) {
    for (let cx = ccx - range; cx <= ccx + range; cx++) {
      const tcx = cx * TILE_SIZE + TILE_SIZE / 2, tcz = cz * TILE_SIZE + TILE_SIZE / 2;
      const dist = Math.hypot(tcx - px, tcz - pz);
      if (dist > radius) continue;
      const key = cx + "," + cz;
      want.add(key);
      if (!tiles.has(key)) needed.push({ cx, cz, dist, key });
    }
  }
  for (const [key, mesh] of tiles) {
    if (!want.has(key)) {
      scene.remove(mesh); mesh.geometry.dispose(); tiles.delete(key);
    }
  }
  needed.sort((a, b) => a.dist - b.dist);
  buildQueue.length = 0;
  for (const nd of needed) buildQueue.push(nd);
  if (force) drainQueue(Infinity);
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
const settled = () => buildQueue.length === 0;

// Water plane following the ship (snapped to reduce swimming).
const water = new THREE.Mesh(
  new THREE.PlaneGeometry(P.radius * 3.1, P.radius * 3.1),
  new THREE.MeshPhongMaterial({ color: 0x2b6f8f, transparent: true, opacity: 0.6, shininess: 90 }),
);
water.rotation.x = -Math.PI / 2;
water.position.y = WATER_LEVEL;
scene.add(water);

// ---------- Flight (LD-051): free flight, raised ceiling, thermals ----------
const state = {
  pos: new THREE.Vector3(), vel: new THREE.Vector3(),
  yaw: 0, pitch: 0, bank: 0,
  altitudeSmooth: 0, chaseDist: SCALE.chaseValley, lift: 0,
};
let paused = params.get("paused") === "1";

addEventListener("keydown", (e) => {
  if (e.code === "Digit1") setView("valley");
  if (e.code === "Digit2") setView("summit");
  if (e.code === "Digit3") setView("thermal");
});

const altTarget = () => THREE.MathUtils.clamp((state.pos.y - 20) / (SCALE.ceiling - 20), 0, 1);

function applyAltitudeScale(dt, snap) {
  const t = altTarget();
  if (snap) state.altitudeSmooth = t;
  else state.altitudeSmooth += (t - state.altitudeSmooth) * (1 - Math.exp(-1.6 * dt));
  const a = state.altitudeSmooth;
  scene.fog.near = THREE.MathUtils.lerp(SCALE.fogNearValley, SCALE.fogNearSky, a);
  scene.fog.far = THREE.MathUtils.lerp(P.radius * 1.18, SCALE.fogFarSky, a);
  camera.far = THREE.MathUtils.lerp(SCALE.cameraFarValley, SCALE.cameraFarSky, a);
  camera.updateProjectionMatrix();
  const speedFactor = THREE.MathUtils.clamp(state.vel.length() / 58, 0, 1);
  const wantChase = THREE.MathUtils.lerp(SCALE.chaseValley, SCALE.chaseSky, a) + speedFactor * SCALE.chaseSpeed;
  if (snap) state.chaseDist = wantChase;
  else state.chaseDist += (wantChase - state.chaseDist) * (1 - Math.exp(-2.2 * dt));
  // water extent follows the stream radius
  const waterHalf = water.geometry.parameters.width * 0.5;
  const neededHalf = streamRadius() * 1.15;
  if (waterHalf < neededHalf) {
    const size = neededHalf * 2;
    water.geometry.dispose();
    water.geometry = new THREE.PlaneGeometry(size, size);
  }
  return a;
}

const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _desired = new THREE.Vector3();
const _m4 = new THREE.Matrix4(), _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();
const _camPos = new THREE.Vector3(), _look = new THREE.Vector3();

function placeRig(snap, dt) {
  const cp = Math.cos(state.pitch);
  _fwd.set(Math.sin(state.yaw) * cp, Math.sin(state.pitch), Math.cos(state.yaw) * cp);
  ship.position.copy(state.pos);
  _look.copy(state.pos).add(_fwd);
  _m4.lookAt(state.pos, _look, _up);
  _q.setFromRotationMatrix(_m4);
  ship.quaternion.copy(_q);
  ship.rotateZ(state.bank);

  applyAltitudeScale(dt, snap);
  _camPos.copy(state.pos).addScaledVector(_fwd, -state.chaseDist);
  _camPos.y += state.chaseDist * 0.34;
  const camFloor = terrain.heightAt(_camPos.x, _camPos.z) + 1.6;
  if (_camPos.y < camFloor) _camPos.y = camFloor;
  camera.position.copy(_camPos);
  _look.copy(state.pos).addScaledVector(_fwd, 9);
  camera.lookAt(_look);
  sky.position.copy(camera.position);
  water.position.x = Math.round(state.pos.x / 48) * 48;
  water.position.z = Math.round(state.pos.z / 48) * 48;
}

function aimAt(target) {
  const d = new THREE.Vector3().subVectors(target, state.pos).normalize();
  state.yaw = Math.atan2(d.x, d.z);
  state.pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
}

function stepFlight(dt) {
  const input = controls.sample(dt);
  const fwdIn = input.move.y;
  const strafeIn = input.move.x;
  const vertIn = input.vertical;
  const boost = input.boost;
  const brake = input.brake;
  const hover = input.hover;

  state.yaw -= input.look.x;
  state.pitch = THREE.MathUtils.clamp(state.pitch + input.look.y, -1.25, 1.25);

  const cp = Math.cos(state.pitch);
  _fwd.set(Math.sin(state.yaw) * cp, Math.sin(state.pitch), Math.cos(state.yaw) * cp);
  _right.crossVectors(_fwd, _up).normalize();

  const speed = boost ? 58 : 27;
  const vSpeed = boost ? 30 : 19;
  _desired.set(0, 0, 0)
    .addScaledVector(_fwd, fwdIn * speed)
    .addScaledVector(_right, strafeIn * speed * 0.72);
  _desired.y += vertIn * vSpeed;
  const rate = brake ? 6.0 : 2.3;
  state.vel.lerp(_desired, 1 - Math.exp(-rate * dt));
  if (hover) {
    const hf = Math.exp(-5.5 * dt);
    state.vel.x *= hf; state.vel.z *= hf;
    state.vel.y *= Math.exp(-10 * dt);
  }

  // Thermal lift (LD-051): real upward accel inside a column.
  state.lift = terrain.thermalLiftAt(state.pos.x, state.pos.z, state.pos.y);
  if (state.lift > 0) {
    state.vel.y += state.lift * dt;
    state.vel.y = Math.min(state.vel.y, 24);
  }
  state.pos.addScaledVector(state.vel, dt);
  if (state.pos.y > SCALE.ceiling) { state.pos.y = SCALE.ceiling; state.vel.y = Math.min(state.vel.y, 0); }
  const floorY = terrain.heightAt(state.pos.x, state.pos.z) + 2.3;
  if (state.pos.y < floorY) { state.pos.y = floorY; state.vel.y = Math.max(state.vel.y, 0); }

  const bankTarget = -strafeIn * 0.5 + THREE.MathUtils.clamp(input.look.x * 6, -0.4, 0.4);
  state.bank += (bankTarget - state.bank) * (1 - Math.exp(-5 * dt));
  placeRig(false, dt);
}

function setView(name) {
  const s = terrain.summit;
  const th = terrain.thermals[1];
  if (name === "summit") {
    const summitY = terrain.heightAt(s.x, s.z);
    state.pos.set(s.x - 60, Math.min(SCALE.ceiling - 6, summitY + 26), s.z - 430);
    aimAt(new THREE.Vector3(s.x, summitY * 0.92, s.z));
  } else if (name === "thermal") {
    state.pos.set(th.x + 120, th.baseY + 42, th.z + 70);
    aimAt(new THREE.Vector3(th.x, th.baseY + 48, th.z));
  } else {
    const z = -20, x = terrain.riverCenterX(z) - 2;
    state.pos.set(x, terrain.heightAt(x, z) + 14, z);
    aimAt(new THREE.Vector3(terrain.riverCenterX(220) + 80, 80, 260));
  }
  state.vel.set(0, 0, 0);
  state.lift = 0;
  state.bank = 0;
  ship.position.copy(state.pos);
  placeRig(true, 0);
  streamUpdate(true);
}

// ---------- HUD ----------
const hudBody = document.getElementById("hud-body");
const statsEl = document.getElementById("stats");
let hudTimer = 0;
function updateHud(dt, force) {
  hudTimer -= dt;
  if (!force && hudTimer > 0) return;
  hudTimer = 0.18;
  const pos = state.pos;
  const h = terrain.heightAt(pos.x, pos.z);
  const band = altitudeBandAt(pos.y);
  const region = terrain.regionAt(pos.x, pos.z);
  const thHere = terrain.thermals.find((t) => Math.hypot(t.x - pos.x, t.z - pos.z) < t.radius && pos.y < t.topY);
  hudBody.innerHTML =
    `alt <b>${pos.y.toFixed(0)}u</b> · AGL ${(pos.y - h).toFixed(0)}u · ${band.label} (${band.ld044})<br>` +
    `${region.name} · speed ${state.vel.length().toFixed(0)} u/s<br>` +
    `<span id="thermal">${state.lift > 0.5 ? "▲ THERMAL LIFT +" + state.lift.toFixed(0) : (thHere ? "in thermal" : "")}</span>`;
  const info = renderer.info.render;
  statsEl.innerHTML =
    `profile ${profileName} · tiles ${tiles.size}<br>` +
    `calls ${info.calls} · tris ${(info.triangles / 1000).toFixed(1)}k<br>` +
    `fog ${scene.fog.near.toFixed(0)}–${scene.fog.far.toFixed(0)} · far ${camera.far.toFixed(0)} · chase ${state.chaseDist.toFixed(1)}u`;
}

function renderOnce() {
  updateThermalParticles(clock.elapsedTime);
  placeRig(false, 0);
  renderer.render(scene, camera);
  updateHud(0, true);
}

// ---------- Main loop ----------
setView(["valley", "summit", "thermal"].includes(params.get("view")) ? params.get("view") : "valley");
const clock = new THREE.Clock();
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (paused) return;
  const tSec = clock.elapsedTime;
  stepFlight(dt);
  streamTimer -= dt;
  if (streamTimer <= 0) { streamTimer = 0.22; streamUpdate(false); }
  drainQueue(6);
  updateThermalParticles(tSec);
  renderer.render(scene, camera);
  updateHud(dt);
}
requestAnimationFrame(frame);

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

window.__world2 = {
  terrain, profile: profileName, controls, scale: SCALE,
  getStats() {
    const info = renderer.info.render;
    const band = altitudeBandAt(state.pos.y);
    return {
      calls: info.calls, triangles: info.triangles, tiles: tiles.size,
      queued: buildQueue.length, settled: settled(),
      altitude: state.pos.y, agl: state.pos.y - terrain.heightAt(state.pos.x, state.pos.z),
      band: band.id, bandLabel: band.label, bandLd044: band.ld044,
      region: terrain.regionAt(state.pos.x, state.pos.z).id,
      regionName: terrain.regionAt(state.pos.x, state.pos.z).name,
      fogNear: scene.fog.near, fogFar: scene.fog.far,
      cameraFar: camera.far, chaseDist: state.chaseDist,
      lift: state.lift, ceiling: SCALE.ceiling,
      speed: state.vel.length(),
      pos: { x: state.pos.x, y: state.pos.y, z: state.pos.z },
      yaw: state.yaw, pitch: state.pitch,
      controlSource: controls.state.source,
    };
  },
  setView, streamUpdate, renderOnce,
  settle() { drainQueue(Infinity); },
  setPaused(v) { paused = !!v; },
  step(dt = 0.05, count = 1) { for (let i = 0; i < count; i++) stepFlight(dt); },
  teleport(x, y, z) { state.pos.set(x, y, z); state.vel.set(0, 0, 0); ship.position.copy(state.pos); placeRig(true, 0); streamUpdate(true); },
};
