import * as W from "../common/worldgen.js";
import { createBenchmark, glRenderer } from "../common/bench.js";

const pageT0 = performance.now();
const params = new URLSearchParams(location.search);
const ENGINE_URL = params.get("engine") || "../vendor/babylon.bundle.js";
const { BABYLON } = await import(ENGINE_URL);

const WIDTH = 390;
const HEIGHT = 844;
const canvas = document.getElementById("c");
const hud = document.getElementById("hud");

const engine = new BABYLON.Engine(canvas, false, {
  antialias: false,
  stencil: false,
  preserveDrawingBuffer: false,
  powerPreference: "high-performance",
});
engine.setHardwareScalingLevel(1);

const scene = new BABYLON.Scene(engine);
scene.useRightHandedSystem = true;
scene.autoClear = true;
const sky = BABYLON.Color3.FromHexString("#9fb6cc");
scene.clearColor = new BABYLON.Color4(sky.r, sky.g, sky.b, 1);
scene.fogMode = BABYLON.Scene.FOGMODE_LINEAR;
scene.fogColor = BABYLON.Color3.FromHexString("#b9c9d8");
scene.fogStart = W.FOG_NEAR;
scene.fogEnd = W.FOG_FAR;

const camera = new BABYLON.FreeCamera("camera", new BABYLON.Vector3(0, 90, -450), scene);
camera.minZ = 0.5;
camera.maxZ = 2000;
camera.fov = Math.PI / 3;

const terrainMaterial = new BABYLON.StandardMaterial("terrain", scene);
terrainMaterial.disableLighting = true;
terrainMaterial.emissiveColor = BABYLON.Color3.FromHexString("#6f8260");
terrainMaterial.diffuseColor = BABYLON.Color3.Black();
terrainMaterial.specularColor = BABYLON.Color3.Black();
terrainMaterial.backFaceCulling = true;
terrainMaterial.fogEnabled = true;

function createChunkMesh() {
  const mesh = new BABYLON.Mesh("chunk", scene);
  const buf = W.createChunkBuffer();
  mesh.setVerticesData(BABYLON.VertexBuffer.PositionKind, buf, true);
  mesh.setIndices(W.CHUNK_INDICES);
  mesh.material = terrainMaterial;
  mesh.isPickable = false;
  return { mesh, buf };
}

const chunks = new Map();
const key = (tx, tz) => tx + ":" + tz;

function rebuildChunk(entry, tx, tz) {
  const t = performance.now();
  W.writeChunkPositions(tx, tz, entry.buf);
  entry.mesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind, entry.buf, false, false);
  entry.mesh.position.set(tx * W.TILE_SIZE, 0, tz * W.TILE_SIZE);
  entry.mesh.refreshBoundingInfo();
  return performance.now() - t;
}

function updateRing(cx, cz) {
  const wanted = new Set();
  for (let dz = -W.STREAM_RADIUS; dz <= W.STREAM_RADIUS; dz++) {
    for (let dx = -W.STREAM_RADIUS; dx <= W.STREAM_RADIUS; dx++) {
      wanted.add(key(cx + dx, cz + dz));
    }
  }
  for (const [k, entry] of chunks) {
    if (!wanted.has(k)) {
      entry.mesh.dispose();
      chunks.delete(k);
    }
  }
  let builds = 0;
  let ms = 0;
  for (let dz = -W.STREAM_RADIUS; dz <= W.STREAM_RADIUS; dz++) {
    for (let dx = -W.STREAM_RADIUS; dx <= W.STREAM_RADIUS; dx++) {
      const tx = cx + dx;
      const tz = cz + dz;
      if (chunks.has(key(tx, tz))) continue;
      const entry = createChunkMesh();
      chunks.set(key(tx, tz), entry);
      ms += rebuildChunk(entry, tx, tz);
      builds += 1;
    }
  }
  return { builds, ms };
}

// Instanced flora: thin instances keep each 5k batch to one draw call.
const matrices = W.buildFloraMatrices();
for (let b = 0; b < W.FLORA_BATCHES; b++) {
  const mesh = new BABYLON.Mesh("flora" + b, scene);
  const vd = new BABYLON.VertexData();
  vd.positions = Array.from(W.FLORA_GEOMETRY.positions);
  vd.indices = Array.from(W.FLORA_GEOMETRY.indices);
  vd.applyToMesh(mesh, false);
  const material = new BABYLON.StandardMaterial("floraMat" + b, scene);
  material.disableLighting = true;
  material.emissiveColor = BABYLON.Color3.FromHexString(
    "#" + W.FLORA_COLORS[b].toString(16).padStart(6, "0"),
  );
  material.diffuseColor = BABYLON.Color3.Black();
  material.specularColor = BABYLON.Color3.Black();
  material.backFaceCulling = false;
  material.fogEnabled = true;
  mesh.material = material;
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.doNotSyncBoundingInfo = true;
  mesh.thinInstanceSetBuffer("matrix", matrices[b], 16, false);
  mesh.thinInstanceCount = W.FLORA_PER_BATCH;
}

function setCamera(t) {
  const c = W.cameraAt(t);
  camera.position.set(c.x, c.y, c.z);
  camera.setTarget(new BABYLON.Vector3(c.tx, c.ty, c.tz));
}

const start = W.cameraAt(0);
const startCx = Math.floor(start.x / W.TILE_SIZE);
const startCz = Math.floor(start.z / W.TILE_SIZE);
const initial = updateRing(startCx, startCz);
setCamera(0);

const bench = createBenchmark({ engine: "babylon", warmupMs: 2000, durationMs: 8000 });
Object.assign(bench.extra, {
  engineVersion: "9.40.0",
  gpu: glRenderer(engine._gl),
  initialRingMs: +initial.ms.toFixed(2),
  initialRingChunks: (W.STREAM_RADIUS * 2 + 1) ** 2,
  setupMs: +(performance.now() - pageT0).toFixed(1),
  streamSpeed: 55,
  viewport: WIDTH + "x" + HEIGHT + " dpr1",
});

let lastCx = startCx;
let lastCz = startCz;
let builds = 0;
let buildMs = 0;
const loopStart = performance.now();

function render() {
  const now = performance.now();
  const t = (now - loopStart) / 1000;
  setCamera(t);
  const cx = Math.floor(camera.position.x / W.TILE_SIZE);
  const cz = Math.floor(camera.position.z / W.TILE_SIZE);
  if (cx !== lastCx || cz !== lastCz) {
    const r = updateRing(cx, cz);
    builds += r.builds;
    buildMs += r.ms;
    lastCx = cx;
    lastCz = cz;
  }
  scene.render();
  const active = scene.getActiveMeshes().length;
  const terrainActive = Math.max(0, active - W.FLORA_BATCHES);
  const finished = bench.frame(now, {
    calls: active,
    tris: terrainActive * W.CHUNK_TRIS + W.FLORA_COUNT * W.FLORA_TRIS,
    chunkBuilds: builds,
    avgChunkBuildMs: builds ? buildMs / builds : 0,
  });
  if (finished) {
    engine.stopRenderLoop(render);
    const r = window.__bench.result;
    hud.textContent = "babylon 9.40  " + r.fps + " fps  " + r.calls + " calls";
  }
}
engine.runRenderLoop(render);
