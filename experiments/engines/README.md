# Open-world engine prototypes (LD-045)

Three interchangeable prototypes of the open-world v2 rendering workload, one
per finalist engine:

| engine | path |
|---|---|
| Three.js r187 | `experiments/engines/three/` |
| Babylon.js 9.40 | `experiments/engines/babylon/` |
| PlayCanvas 2.25 | `experiments/engines/playcanvas/` |

Godot 4 was screened out before the prototype stage (multi-megabyte wasm cold
start, Compatibility renderer only on web, no thread support on GitHub Pages
without COOP/COEP); see `docs/research/open-world-engines.md`.

## The workload (identical in all three)

The fixture in `common/worldgen.js` is engine-free and deterministic:

- **Terrain streaming**: 96u tiles, 24x24 quads (1,152 triangles/chunk), a
  5x5 ring (25 chunks) around the camera, rebuilt as the camera crosses tile
  boundaries. Height comes from seeded FBM + ridged noise + nine peaks, with
  the contract summit around 242u.
- **Instanced flora**: 20,000 instances in four batches of 5,000 crossed
  quads (4 triangles each) = 80,000 triangles, spread over a 900x900u field.
- **Camera**: free-flight pass at 55 u/s, 10s total (2s warmup, 8s measured),
  viewport 390x844 at dpr 1, 60° vertical FOV, linear fog 150→560u.
- **Budget**: ~90k drawn triangles and ~10-13 draw calls, inside the LD-033
  mid-tier ceilings (130k triangles, 170 calls).
- **No** lights, shadows, post-processing, textures or animation: this is a
  renderer-throughput and streaming test, not an art test.

## Build and run

Engine packages are downloaded into the gitignored `.cache/`, and minified
bundles land in the gitignored `vendor/`. The repository only keeps the
prototype sources and raw results.

```sh
cd experiments/engines
bash build.sh                       # npm install into .cache/, esbuild bundles
NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules \
  node run-bench.mjs --runs=3
```

`run-bench.mjs` starts a static server, launches Chromium
(`chrome-headless-shell`, SwiftShader) at 390x844 dpr1, runs every engine
round-robin so a noisy machine affects all engines equally, retries a failed
run once, and writes `results/bench-<timestamp>.json` plus the median table
below.

Bundle payload is measured by `build-bundles.mjs` and written to
`results/payload.json` (raw / gzip -9 / Brotli -11 per bundle).

## Measurement caveat

This machine is a Raspberry Pi-class ARM host with **software WebGL
(SwiftShader)** and is shared with other agents. Absolute fps is far below a
mid-range phone and depends on what else is running. Use the numbers to rank
and to compare draw calls, triangles, payload and streaming cost, not as a
phone fps prediction. The draw-call/triangle counts and payload sizes are
exact and machine-independent.

`fps` is measured from `requestAnimationFrame` deltas over the 8s window
(warmup excluded). Chunk builds are timed individually (`avgChunkBuildMs`);
`initialRingMs` is the synchronous 25-chunk build before the first frame.

Draw calls come from each engine's own counter: Three
`renderer.info.render.calls`, Babylon active meshes, PlayCanvas
`app.stats.drawCalls.total`. Triangles for Babylon/PlayCanvas are derived as
`(calls - 4 flora batches) * 1,152 + 80,000`, because only Three exposes a
drawn-triangle counter; the fixture's flora is always on screen, so the
derivation is exact.

## Notes per prototype

- **Three.js**: `BufferGeometry` per pooled chunk, `InstancedMesh` flora,
  `renderer.info` stats. This is the same API family the shipping game uses.
- **Babylon.js**: `VertexData` chunks, `thinInstanceSetBuffer` flora with
  `alwaysSelectAsActiveMesh` (thin instances do not compute aggregate bounds
  by default), `getActiveMeshes()` as the draw-call proxy. Material/shader
  warmup is visible in `setupMs`.
- **PlayCanvas**: `AppBase` without the editor, direct `Mesh`/`MeshInstance`
  layer submission, `setInstancing` with a 4x vec4 per-instance vertex buffer
  (`VertexFormat.getDefaultInstancingFormat`), `GraphNode` per chunk.
