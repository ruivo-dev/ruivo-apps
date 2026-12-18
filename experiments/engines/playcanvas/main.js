import * as W from "../common/worldgen.js";
import { createBenchmark, glRenderer } from "../common/bench.js";

const pageT0 = performance.now();
const params = new URLSearchParams(location.search);
const ENGINE_URL = params.get("engine") || "../vendor/playcanvas.bundle.js";
const { PC } = await import(ENGINE_URL);

const WIDTH = 390;
const HEIGHT = 844;
const canvas = document.getElementById("c");
const hud = document.getElementById("hud");

const device = await PC.createGraphicsDevice(canvas, {
  deviceTypes: [PC.DEVICETYPE_WEBGL2],
  antialias: false,
  preserveDrawingBuffer: false,
  powerPreference: "high-performance",
});

const options = new PC.AppOptions();
options.graphicsDevice = device;
options.componentSystems = [PC.CameraComponentSystem];

const app = new PC.AppBase(canvas);
app.init(options);
app.setCanvasFillMode(PC.FILLMODE_NONE);
app.setCanvasResolution(PC.RESOLUTION_FIXED, WIDTH, HEIGHT);

const sky = new PC.Color().fromString("#9fb6cc");
const cameraEntity = new PC.Entity("camera");
cameraEntity.addComponent("camera", {
  clearColor: sky,
  fov: 60,
  nearClip: 0.5,
  farClip: 2000,
});
app.root.addChild(cameraEntity);

app.scene.fog.type = PC.FOG_LINEAR;
app.scene.fog.color = new PC.Color().fromString("#b9c9d8");
app.scene.fog.start = W.FOG_NEAR;
app.scene.fog.end = W.FOG_FAR;

const worldLayer = app.scene.layers.getLayerByName("World");

const terrainMaterial = new PC.StandardMaterial();
terrainMaterial.useLighting = false;
terrainMaterial.useFog = true;
terrainMaterial.emissive = new PC.Color().fromString("#6f8260");
terrainMaterial.diffuse = new PC.Color(0, 0, 0);
terrainMaterial.cull = PC.CULLFACE_BACK;
terrainMaterial.update();

const chunks = new Map();
const key = (tx, tz) => tx + ":" + tz;

function createChunk() {
  const mesh = new PC.Mesh(device);
  const buf = W.createChunkBuffer();
  mesh.setPositions(buf);
  mesh.setIndices(W.CHUNK_INDICES);
  mesh.update(PC.PRIMITIVE_TRIANGLES);
  const node = new PC.GraphNode("chunk");
  app.root.addChild(node);
  const instance = new PC.MeshInstance(mesh, terrainMaterial, node);
  instance.cull = true;
  worldLayer.addMeshInstances([instance]);
  return { mesh, node, instance, buf };
}

function rebuildChunk(entry, tx, tz) {
  const t = performance.now();
  W.writeChunkPositions(tx, tz, entry.buf);
  entry.mesh.setPositions(entry.buf);
  entry.mesh.update(PC.PRIMITIVE_TRIANGLES);
  entry.node.setPosition(tx * W.TILE_SIZE, 0, tz * W.TILE_SIZE);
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
      entry.instance.destroy();
      entry.mesh.destroy();
      entry.node.destroy();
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
      const entry = createChunk();
      chunks.set(key(tx, tz), entry);
      ms += rebuildChunk(entry, tx, tz);
      builds += 1;
    }
  }
  return { builds, ms };
}

// Hardware instancing: one vertex buffer of 4x vec4 per instance per batch.
const matrices = W.buildFloraMatrices();
const instancingFormat = PC.VertexFormat.getDefaultInstancingFormat(device);
for (let b = 0; b < W.FLORA_BATCHES; b++) {
  const mesh = new PC.Mesh(device);
  mesh.setPositions(W.FLORA_GEOMETRY.positions);
  mesh.setIndices(W.FLORA_GEOMETRY.indices);
  mesh.update(PC.PRIMITIVE_TRIANGLES);

  const material = new PC.StandardMaterial();
  material.useLighting = false;
  material.useFog = true;
  material.emissive = new PC.Color().fromString(
    "#" + W.FLORA_COLORS[b].toString(16).padStart(6, "0"),
  );
  material.diffuse = new PC.Color(0, 0, 0);
  material.cull = PC.CULLFACE_NONE;
  material.update();

  const node = new PC.GraphNode("flora" + b);
  app.root.addChild(node);
  const instance = new PC.MeshInstance(mesh, material, node);
  const vertexBuffer = new PC.VertexBuffer(device, instancingFormat, W.FLORA_PER_BATCH, {
    data: matrices[b],
  });
  instance.setInstancing(vertexBuffer);
  instance.instancingCount = W.FLORA_PER_BATCH;
  instance.cull = false;
  worldLayer.addMeshInstances([instance]);
}

function setCamera(t) {
  const c = W.cameraAt(t);
  cameraEntity.setPosition(c.x, c.y, c.z);
  cameraEntity.lookAt(new PC.Vec3(c.tx, c.ty, c.tz));
}

const start = W.cameraAt(0);
const startCx = Math.floor(start.x / W.TILE_SIZE);
const startCz = Math.floor(start.z / W.TILE_SIZE);
const initial = updateRing(startCx, startCz);
setCamera(0);

const bench = createBenchmark({ engine: "playcanvas", warmupMs: 2000, durationMs: 8000 });
Object.assign(bench.extra, {
  engineVersion: "2.25.0",
  gpu: glRenderer(device.gl),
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
let simT = 0;

app.on("update", (dt) => {
  simT += dt;
  setCamera(simT);
  const p = cameraEntity.getPosition();
  const cx = Math.floor(p.x / W.TILE_SIZE);
  const cz = Math.floor(p.z / W.TILE_SIZE);
  if (cx !== lastCx || cz !== lastCz) {
    const r = updateRing(cx, cz);
    builds += r.builds;
    buildMs += r.ms;
    lastCx = cx;
    lastCz = cz;
  }
});

app.on("frameend", () => {
  const calls = app.stats.drawCalls.total;
  // All four flora batches are instanced and always drawn; the rest are
  // frustum-culled terrain chunks.
  const terrainCalls = Math.max(0, calls - W.FLORA_BATCHES);
  const finished = bench.frame(performance.now(), {
    calls,
    tris: terrainCalls * W.CHUNK_TRIS + W.FLORA_COUNT * W.FLORA_TRIS,
    chunkBuilds: builds,
    avgChunkBuildMs: builds ? buildMs / builds : 0,
  });
  if (finished) {
    app.stop();
    const r = window.__bench.result;
    hud.textContent = "playcanvas 2.25  " + r.fps + " fps  " + r.calls + " calls";
  }
});

app.start();
