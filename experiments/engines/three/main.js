import * as W from "../common/worldgen.js";
import { createBenchmark, glRenderer } from "../common/bench.js";

const pageT0 = performance.now();
const params = new URLSearchParams(location.search);
const ENGINE_URL = params.get("engine") || "../vendor/three.bundle.js";
const { THREE } = await import(ENGINE_URL);

const WIDTH = 390;
const HEIGHT = 844;
const canvas = document.getElementById("c");
const hud = document.getElementById("hud");

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(1);
renderer.setSize(WIDTH, HEIGHT, false);
renderer.setClearColor(W.SKY_COLOR, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(W.FOG_COLOR, W.FOG_NEAR, W.FOG_FAR);

const camera = new THREE.PerspectiveCamera(60, WIDTH / HEIGHT, 0.5, 2000);

const terrainMaterial = new THREE.MeshBasicMaterial({ color: W.TERRAIN_COLOR });
const indexAttr = new THREE.BufferAttribute(W.CHUNK_INDICES, 1);

function createChunkMesh() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(W.createChunkBuffer(), 3));
  geometry.setIndex(indexAttr);
  const mesh = new THREE.Mesh(geometry, terrainMaterial);
  mesh.frustumCulled = true;
  scene.add(mesh);
  return mesh;
}

function rebuildChunk(mesh, tx, tz) {
  const t = performance.now();
  W.writeChunkPositions(tx, tz, mesh.geometry.attributes.position.array);
  mesh.geometry.attributes.position.needsUpdate = true;
  mesh.geometry.computeBoundingSphere();
  mesh.position.set(tx * W.TILE_SIZE, 0, tz * W.TILE_SIZE);
  mesh.updateMatrix();
  return performance.now() - t;
}

const chunks = new Map();
const key = (tx, tz) => tx + ":" + tz;

function ensureTile(tx, tz) {
  const k = key(tx, tz);
  let mesh = chunks.get(k);
  let built = 0;
  if (!mesh) {
    mesh = createChunkMesh();
    chunks.set(k, mesh);
    built = rebuildChunk(mesh, tx, tz);
  }
  return built;
}

function updateRing(cx, cz) {
  const wanted = new Set();
  for (let dz = -W.STREAM_RADIUS; dz <= W.STREAM_RADIUS; dz++) {
    for (let dx = -W.STREAM_RADIUS; dx <= W.STREAM_RADIUS; dx++) {
      wanted.add(key(cx + dx, cz + dz));
    }
  }
  for (const [k, mesh] of chunks) {
    if (!wanted.has(k)) {
      scene.remove(mesh);
      mesh.geometry.dispose();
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
      const cost = ensureTile(tx, tz);
      if (cost > 0) {
        builds += 1;
        ms += cost;
      }
    }
  }
  return { builds, ms };
}

// Instanced flora: four batches, 5k crossed quads each (20k instances total).
const floraGeometry = new THREE.BufferGeometry();
floraGeometry.setAttribute("position", new THREE.BufferAttribute(W.FLORA_GEOMETRY.positions, 3));
floraGeometry.setIndex(new THREE.BufferAttribute(W.FLORA_GEOMETRY.indices, 1));
const matrices = W.buildFloraMatrices();
const m4 = new THREE.Matrix4();
for (let b = 0; b < W.FLORA_BATCHES; b++) {
  const material = new THREE.MeshBasicMaterial({
    color: W.FLORA_COLORS[b],
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(floraGeometry, material, W.FLORA_PER_BATCH);
  for (let i = 0; i < W.FLORA_PER_BATCH; i++) {
    m4.fromArray(matrices[b], i * 16);
    mesh.setMatrixAt(i, m4);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  scene.add(mesh);
}

function setCamera(t) {
  const c = W.cameraAt(t);
  camera.position.set(c.x, c.y, c.z);
  camera.lookAt(c.tx, c.ty, c.tz);
}

// Initial ring, counted as setup cost rather than frame time.
const start = W.cameraAt(0);
const startCx = Math.floor(start.x / W.TILE_SIZE);
const startCz = Math.floor(start.z / W.TILE_SIZE);
const initial = updateRing(startCx, startCz);
setCamera(0);

const bench = createBenchmark({ engine: "three", warmupMs: 2000, durationMs: 8000 });
Object.assign(bench.extra, {
  engineVersion: "0.187.0",
  gpu: glRenderer(renderer.getContext()),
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
let loopStart = performance.now();

renderer.render(scene, camera);

function loop(now) {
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
  renderer.render(scene, camera);
  const info = renderer.info.render;
  const finished = bench.frame(now, {
    calls: info.calls,
    tris: info.triangles,
    chunkBuilds: builds,
    avgChunkBuildMs: builds ? buildMs / builds : 0,
  });
  if (!finished) requestAnimationFrame(loop);
  else {
    const r = window.__bench.result;
    hud.textContent = "three r187  " + r.fps + " fps  " + r.calls + " calls";
  }
}
requestAnimationFrame(loop);
