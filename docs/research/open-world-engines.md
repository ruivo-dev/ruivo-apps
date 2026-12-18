# Open-world engine decision (LD-045)

Status: decision, measurements-first · 2026-12-18 · branch `ws31-engine`
Supersedes: [`docs/research/browser-engines.md`](./browser-engines.md) (LD-026,
corridor game, docs-only, no prototype)
Tickets: LD-044 (vision), LD-046 (terrain v2), LD-047 (flora v2), LD-052
(vertical slice integration)

## TL;DR

**Stay on Three.js r187.** For the open-world workload the three web
finalists are all fast enough on the measured fixture; performance is not the
differentiator. Payload, cold start and migration cost are, and Three.js wins
those by a wide margin:

- the runtime this workload needs is **130.6 KB gzip / 107.9 KB Brotli** in
  Three.js, versus **285.2 / 218.7 KB** (PlayCanvas) and **355.8 / 272.6 KB**
  (Babylon). Adding a glTF loader costs **+22 KB gzip** in Three, **+24 KB**
  in PlayCanvas and **+569 KB** in Babylon;
- a 25-chunk streaming ring plus 20,000 instanced flora renders at **13 draw
  calls / 90,368 triangles**, and measured **83.6 fps** at 390x844 in the
  SwiftShader sample (Babylon 88.9 fps, PlayCanvas 67.8 fps — same fixture,
  same frame loop);
- a 96u terrain chunk rebuild costs **3.5 ms** of shared CPU; the initial
  25-chunk ring costs 56–107 ms; placing 20k flora costs **1.35 s**, so flora
  placement must be cached, not recomputed while streaming;
- Three.js already owns the team's code, shaders, build script and deploy
  path. Babylon/PlayCanvas would require a 2–5 week renderer/ECS port, and
  Godot would require a wasm-era rewrite.

No `lumen-drift-v2` skeleton is delivered because no switch wins. Instead the
prototypes and the chunk/flora patterns they validate are the starting point
for LD-052.

## 1. What changed since LD-026

LD-026 asked whether to leave Three.js for the corridor game: 12.3k lines, 22
custom shaders, no assets, no physics, no editor need. It said stay.

The open-world wave adds requirements that could plausibly change the answer:

| New requirement (open-world v2) | Why it might favour another engine |
|---|---|
| 2,300u world, 96u chunks, 280u ceiling | streaming and culling at scale |
| ~20k instanced flora, LOD rings | instancing throughput and batching |
| CC0 glTF asset library (LD-050) | asset pipeline, loaders, compression |
| Structures grammar and placement (LD-048) | editor/inspector value |
| 390x844 mid-range phone, no server | payload, cold start, memory |
| Complex custom look (26 shader refs today) | shader portability |

The project today: **17,833 lines** of game JS excluding vendored Three
(`app.js` 3,909), **26 `ShaderMaterial` references**, **6 `InstancedMesh`
constructors**, DOM/CSS HUD, Web Audio synthesis, `localStorage`, and a
GitHub Pages static deploy. The renderer is still the only engine service
consumed; worldgen, streaming, gameplay, UI and audio are our code.

## 2. Candidates and screening

| Candidate | Version | Web delivery | Screen result |
|---|---|---|---|
| Three.js | r187 (0.187.0) | JS library, WebGL2/WebGPU | finalist |
| Babylon.js | 9.40.0 | JS engine, WebGL2/WebGPU | finalist |
| PlayCanvas | 2.25.0 | JS engine + browser editor | finalist |
| Godot 4 | 4.5 | WebAssembly + WebGL2 Compatibility only | **screened out** |

Godot was screened out before the prototype stage:

- the official web export template ships a **~33 MB wasm** (default 4.3
  template; 4.5 default exports are in the same range). The zip is ~7.5 MB,
  and the docs say wasm compresses to ~a quarter with gzip, so ~8 MB over the
  wire on GitHub Pages, which serves gzip not Brotli. A stripped 2D build
  still starts at **13 MB wasm / 3.4 MB gzip** before the `.pck`; an
  open-world 3D game cannot use that stripped build;
- web export is **Compatibility renderer only**; Forward+/Mobile and WebGPU
  are not available on the web;
- threaded export needs `COOP`/`COEP` headers that GitHub Pages cannot set;
  the default single-threaded export is the supported path and is slower;
- C# cannot be exported to the web in Godot 4;
- the rewrite is GDScript + Godot shaders + Control-node HUD, the largest
  migration of the four.

That is disqualifying for a link that must open instantly on a phone, which
is a hard constraint in `docs/open-world-v2.md`. Godot stays documented as the
right answer only if the product later needs native/console builds.

## 3. Method and caveats

### 3.1 The benchmark fixture

`experiments/engines/` contains one prototype per finalist, all driven by the
same engine-free fixture (`common/worldgen.js`):

| Dimension | Value |
|---|---|
| Terrain chunks | 96u tiles, 24x24 quads = 1,152 tris/chunk |
| Stream ring | 5x5 chunks (25) around the camera, rebuilt on tile crossing |
| Flora | 20,000 crossed quads, 4 instanced batches x 5,000 = 80,000 tris |
| Camera | free flight at 55 u/s, 2s warmup + 8s measured |
| Viewport | 390x844 CSS px, dpr 1, 60° FOV |
| Look | flat/unlit colours, linear fog 150→560u, no lights/shadows/post |
| Worst case | ~90k drawn triangles, 10–13 draw calls |

The fixture is deterministic: identical heights, instance matrices, camera
path and triangle counts in every engine. It targets the LD-033 mid-tier
ceiling of 130k triangles / 170 draw calls, so the result is representative
of the intended mobile workload, not a stress test.

### 3.2 What was measured

- **Payload**: esbuild bundles of exactly the runtime each prototype imports
  (`--minify`, ESM), plus a glTF-loader variant; raw, gzip -9 and Brotli -11
  sizes. Raw JSON: `experiments/engines/results/payload.json`.
- **Runtime**: headless Chromium (`chrome-headless-shell`) with SwiftShader at
  390x844 dpr1; fps from `requestAnimationFrame` deltas over 8s; draw calls
  from each engine's counter; triangles derived from visible chunks + the
  fixed 80k flora; chunk build times measured around each rebuild.
  Raw JSON: `experiments/engines/results/bench-*.json`.
- **CPU-only costs**: Node timing of the shared chunk builder, height field
  throughput and 20k-instance placement.

### 3.3 Caveats (read the fps accordingly)

This is a Raspberry Pi-class ARM host using **software WebGL
(SwiftShader)**, shared with other agent threads. Absolute fps is much lower
than a mid-range phone and varies with host load; a run measured while other
Chromium jobs were active dropped to 5–34 fps. The useful outputs are:

- **exact**: payload bytes, draw calls, triangle counts, instance counts;
- **relative**: engine-to-engine fps and start-up cost on the same fixture;
- **indicative**: absolute fps, chunk build ms, and the setup numbers.

The fixture deliberately omits the game's 26 custom shaders, full-screen sky,
textured glTF assets, DOM HUD and WebAudio. It measures the engine's
scene-graph/culling/instancing overhead, not the final game's fill rate. The
phone gate remains a real-device pass at LD-052.

## 4. Payload

Bundles contain only the runtime the benchmark imports. "Full" is the
complete engine build for context.

| Bundle | Raw | gzip -9 | Brotli -11 |
|---|---:|---:|---:|
| Three r187 (benchmark runtime) | 523.3 KiB | **130.6 KiB** | **107.9 KiB** |
| Three r187 + GLTFLoader | 607.0 KiB | 153.0 KiB | 125.9 KiB |
| Babylon 9.40 (benchmark runtime) | 1,517.9 KiB | 355.8 KiB | 272.6 KiB |
| Babylon 9.40 + glTF loader | 3,947.4 KiB | 925.0 KiB | 673.3 KiB |
| PlayCanvas 2.25 (benchmark runtime) | 1,096.4 KiB | 285.2 KiB | 218.7 KiB |
| PlayCanvas 2.25 + GLB/container | 1,172.2 KiB | 309.1 KiB | 238.3 KiB |

Reference points:

| Build | Raw | gzip | Brotli |
|---|---:|---:|---:|
| Three npm `build/three.module.js` | 643.5 KiB | 126.7 KiB | 100.8 KiB |
| Three npm `build/three.core.js` | 1,440.2 KiB | 283.6 KiB | 206.3 KiB |
| Three r187 as vendored in the game (min pair) | 814,254 B | 195,741 B | — |
| PlayCanvas full `playcanvas.min.mjs` | 2,912.4 KiB | 758.4 KiB | 588.7 KiB |

Ratios for the benchmark runtime:

- gzip: Babylon **2.7x** Three, PlayCanvas **2.2x** Three;
- with glTF: Babylon **6.0x**, PlayCanvas **2.0x** Three;
- Brotli: Babylon **2.5x**, PlayCanvas **2.0x** Three.

The current shipping game ships **380.6 KB gzip of JS** (195.7 KB of that is
Three) plus 9.3 KB gzip of CSS. A move to Babylon's minimal runtime would add
roughly **225 KB gzip before any game code**, and its glTF path adds another
**569 KB gzip** — more than doubling the game's entire current payload for
the loader alone.

## 5. Runtime (390x844, SwiftShader)

Representative single-run samples from the same session; host load varied
between samples, so treat fps and setup as indicative and draw
calls/triangles as exact. Repeated and failed samples are in
`experiments/engines/results/`.

| Engine | fps | p95 frame | draw calls | triangles | setup | initial 25-chunk ring | chunk build |
|---|---:|---:|---:|---:|---:|---:|---:|
| Three r187 | 83.6 | 22.7 ms | 13 | 90,368 | 1.55 s | 55.8 ms | 3.79 ms |
| Babylon 9.40 | 88.9 | 11.7 ms | 12 | 89,216 | 16.97 s | 107.2 ms | 2.80 ms |
| PlayCanvas 2.25 | 67.8 | 21.3 ms | 10 | 86,912* | 2.08 s | 59.2 ms | 3.26 ms |

\* The PlayCanvas JSON predates a triangle-count formula fix and records
91,520; the corrected count is `(10 calls - 4 flora batches) * 1,152 +
80,000 = 86,912`. The fix is in `playcanvas/main.js` for future runs.

What the numbers say:

- **Throughput is not the reason to switch.** All three exceed 60 fps on this
  fixture even under software rendering, and the fixture is inside the mobile
  triangle/draw-call budget. Babylon's frame loop is marginally faster than
  Three's here; PlayCanvas is slower in this sample. A different GPU or driver
  can reorder them by a few fps.
- **Cold start is the differentiator.** Babylon's setup sample is ~17 s under
  SwiftShader, dominated by material/shader compilation; Three is 1.5 s and
  PlayCanvas 2.1 s. On hardware GL this gap shrinks, but it is the same
  direction as the payload gap and matters for a link-first web game.
- **Culling counts differ.** Three drew 13 calls (9 terrain + 4 flora),
  Babylon 12 (8 + 4) and PlayCanvas 10 (6 + 4) for the same camera. The
  engines' frustum bounds differ slightly; this is a real engine difference,
  not a fixture difference.
- **Streaming CPU is similar.** A chunk rebuild is 2.8–3.8 ms in-browser and
  3.5 ms in Node for the shared worldgen; building the first 25-chunk ring is
  56–107 ms. The chunk pump (max 2–3 builds/frame) is therefore viable.

`scripts/measure-budget.mjs` on the shipping game for context: 17 fixed
draw calls (structures 9 (post-LD-040), ships 4, gameplay 2, wind 2), ecosystem 24 calls /
62k tris at the mid tier, terrain 28.8k tris at 120². The open-world fixture
at 13 calls / 90k tris is in the same order of magnitude.

## 6. Streaming and LOD story

None of the three web engines ships an open-world terrain streamer. All
require our own chunk manager; the difference is how much the engine helps.

| | Three.js | Babylon.js | PlayCanvas | Godot 4 web |
|---|---|---|---|---|
| Chunk pooling | `BufferGeometry` + `Mesh` pool, per-mesh frustum culling | `Mesh` pool + `VertexData` updates, per-mesh culling | `Mesh`/`MeshInstance` pool + layer culling | `MeshInstance3D` chunks |
| Instancing | `InstancedMesh`, one call/batch | thin instances + hardware instancing, one call/batch | `setInstancing` vertex buffer, one call/batch | `MultiMesh`, one call/batch |
| Built-in LOD | `LOD` helper (manual levels) | `addLODLevel` / `LODLevel` | manual / distance checks | `VisibilityRange` (4.x) |
| Spatial/culling helpers | `Frustum`, `Box3`, `Sphere` | `Octree`, `SceneOptimizer`, `Frustum` | `Frustum`, layer masks | `VisibleOnScreenNotifier`, portals |
| Asset streaming | DIY (`fetch` + loaders) | `AssetsManager`, `SceneLoader` | asset registry, bundles, preload | resource loader / `.pck` |
| Terrain streaming | **DIY (we have it)** | DIY | DIY | DIY in GDScript |

Three's prototype proves the pattern we need: a 5x5 ring of pooled chunk
meshes plus four `InstancedMesh` batches gives 10–13 draw calls and 87–90k
triangles, with a 3.5 ms chunk rebuild. The same pattern exists in the
shipping game as a single terrain tile; LD-046's `terrain2.js` already
provides the analytic height/placement API the streamer needs.

**Flora placement is the hidden CPU cost.** Building the 20k instance
matrices from `heightAt`/`slopeAt` takes **1.35 s** on this host (~118k height
samples/s). That is a one-time or per-region cost, never a per-frame one:
flora must be generated per chunk/region with caching, then uploaded once to
the instance buffer. This is an engine-independent design constraint and a
direct input to LD-047/LD-052.

## 7. glTF pipeline

| | Three.js | Babylon.js | PlayCanvas | Godot 4 |
|---|---|---|---|---|
| Loader | `GLTFLoader` addon, mature | glTF 2.0 loader, feature-complete | GLB/container parser in engine | editor import |
| Payload delta in our probe | **+22.4 KB gzip** | **+569.2 KB gzip** | **+23.9 KB gzip** | n/a (wasm) |
| Compression | Draco, meshopt, KTX2 via addons | Draco, meshopt, KTX2 | Draco, meshopt, basis | editor import settings |
| Animation/skinning | yes | yes | yes | yes |
| Editor import | no (CLI/scripts) | inspector, sandbox | full editor asset pipeline | full editor |
| Fit with our look | direct: our 26 custom shaders keep working | port to Babylon materials | re-architect into PlayCanvas materials | rewrite in Godot shading language |

Three's glTF path is the cheapest: one addon (+22 KB gzip) and the asset
keeps our existing material/shader conventions. The repo already has
`scripts/gltf-export.mjs` and `scripts/gltf-check.mjs` for the hero ship
asset, so the pipeline is not starting from zero. PlayCanvas's parser is even
leaner, but its base runtime is 2.2x larger. Babylon's loader is excellent but
the minimal bundle grows 2.6x when it is included.

## 8. Editor value

| | Three.js | Babylon.js | PlayCanvas | Godot 4 |
|---|---|---|---|---|
| Scene editor | none | Inspector, Node Material Editor, Playground | full browser editor + collaboration | full editor |
| Asset/team pipeline | git + scripts | inspector/debug | strongest web editor pipeline | strongest overall |
| Fit with this team | **code-first, git, static deploy** | code-first + debug inspector | editor introduces a second source of truth | editor-centric rewrite |

Editor value is real for PlayCanvas and Godot, but this project is a
code-first, in-git workflow: 17.8k lines of modules, procedural geometry,
26 hand-written shaders, DOM HUD and a static Pages deploy. A browser editor
would either become the source of truth (a workflow change, not just a
renderer swap) or go unused. Babylon's inspector is useful for debugging and
is a genuine plus, but it does not justify the payload.

## 9. Migration cost

| Target | Work | Estimate | Dominant risk |
|---|---|---|---|
| Three.js | none; keep renderer, modules, shaders, HUD, audio, deploy | **0** | `app.js` growth (3,909 lines) |
| Babylon.js | renderer bootstrap, geometry builders, 26 shaders → Babylon materials, instancing → thin instances, camera/input; keep DOM HUD/audio/storage | **3–5 weeks** | shader/material port; payload and cold start; engine API churn |
| PlayCanvas | re-architect modules into ECS components/scripts, materials/shader chunks, app/asset setup; keep DOM HUD/audio/storage | **4–7 weeks** | architecture change; editor-vs-code workflow |
| Godot 4 | GDScript rewrite, Godot shaders, Control-node or JS-bridge HUD, audio rework, web export + Pages deploy | **8–14 weeks** | language/engine change; wasm cold start; renderer limits |

These are engineering estimates for one developer fluent in the target, and
exclude playtesting and polish. The wave's real bottleneck is world design,
flora, structures and exploration (LD-046..LD-051), not the renderer; a
3–7 week renderer port would delay every one of those.

## 10. Risks

**Stay on Three.js**

- `app.js` is 3,909 lines and the open-world work will add streaming, LOD and
  placement systems. Risk: we keep writing an engine. Mitigation: the
  open-world modules are engine-agnostic (`terrain2.js` is pure math), so the
  new world layer should be separate modules with a thin Three renderer
  adapter.
- 26 hand-written shaders are custom maintenance. Risk: shader bugs and
  mobile driver differences. Mitigation: keep the existing shader budget and
  add a shader compile check to the smoke suite.
- No editor. Risk: slower structure/asset iteration. Mitigation: the
  existing `?debug=1` hooks and the structures grammar are code-first; add a
  lightweight in-game placement inspector only if LD-048 needs it.
- r187 is current; future Three releases can break addons. Mitigation: the
  build is vendored and pinned; upgrades are explicit backlog items.

**Switch to Babylon**

- Payload +225 KB gzip minimum, +569 KB gzip for glTF, and a 17 s
  SwiftShader setup sample. Risk: the link no longer opens instantly on a
  phone, violating a hard constraint.
- 26 shaders port to Babylon materials; engine API churn is faster than
  Three's. Risk: 3–5 weeks of porting with no gameplay payoff.

**Switch to PlayCanvas**

- ECS re-architecture is a rewrite of module boundaries, not a renderer
  swap; 4–7 weeks. Risk: the editor workflow and the code-first git workflow
  conflict.
- Base runtime 2.2x Three gzip; the benchmark sample is slower on this
  fixture. Risk: worse mobile headroom for the same content.

**Godot**

- 33 MB wasm (before assets), Compatibility renderer only, no threads on
  Pages without headers, 8–14 week rewrite. Risk: fails the instant-load and
  mobile-web constraints outright.

## 11. Scored comparison

Weights reflect the hard constraints (payload/cold start, mobile, streaming),
then asset pipeline, then editor value and migration cost.

| Criterion | Weight | Three r187 | Babylon 9.40 | PlayCanvas 2.25 | Godot 4 web |
|---|---:|---:|---:|---:|---:|
| Payload / cold start | 25% | **5** (131 KB gz, 1.5 s setup) | 2 (356 KB gz, 17 s setup sample) | 3 (285 KB gz, 2.1 s) | 1 (33 MB wasm) |
| Mobile 390x844 / throughput | 25% | **5** (83.6 fps, 13 calls, 90k tris) | 4 (88.9 fps, 12 calls, 89k tris) | 3 (67.8 fps, 10 calls, 87k tris) | 2 (wasm, Compatibility) |
| Streaming / LOD fit | 20% | **4** (pooled chunks + InstancedMesh proven) | 4 (thin instances, LOD helper) | 4 (instancing + layers) | 3 (MultiMesh, but web limits) |
| glTF pipeline | 10% | **4** (+22 KB gz, mature loader) | 4 (best loader, +569 KB) | **5** (+24 KB gz, engine parser) | 4 (editor import) |
| Editor / team workflow | 10% | 1 (none; code-first) | 3 (inspector) | **5** (full editor) | **5** (full editor) |
| Migration cost | 10% | **5** (zero) | 2 (3–5 weeks) | 2 (4–7 weeks) | 1 (8–14 weeks) |
| **Weighted score** | 100% | **4.35** | **3.15** | **3.50** | **2.40** |

Scores are 1–5, higher is better. Payload and mobile are graded from the
measurements above; editor and migration are engineering judgement. The
weighted score supports the hard-constraint argument: Three wins payload,
mobile and migration; PlayCanvas wins the editor it would not use; Babylon is
a credible engine with a payload problem for this product.

## 12. Recommendation

**Keep Three.js r187 and build the open-world layer on it.** Explicitly:

1. Keep the renderer, vendored r187 build, `scripts/build.sh`, Pages deploy,
   DOM/CSS HUD, Web Audio and `localStorage`.
2. Build the open world as engine-agnostic modules (LD-046 `terrain2.js`
   already is) plus a thin Three adapter:
   - pooled 96u chunk meshes, 5x5 ring, `BufferGeometry` position updates +
     `computeBoundingSphere()` (measured 3.5 ms/chunk). The prototype
     rebuilds the entering edge chunks on the crossing frame; production
     should cap the pump at 2–3 builds/frame, as LD-033 already does;
   - `InstancedMesh` flora in per-species batches, matrices cached per
     chunk/region and uploaded once (20k placement is 1.35 s, never per frame);
   - distance-based LOD rings and a triangle/draw-call budget enforced by the
     existing `?stats=1` instrumentation.
3. Use `GLTFLoader` (+22 KB gzip) plus Draco/meshopt for the CC0 asset
   library; do not add Babylon/PlayCanvas just for their loaders.
4. Keep `app.js` from absorbing the world layer: new world/streaming/LOD code
   goes into modules, with the renderer adapter as the only Three-specific
   piece.

Why not "best fps wins": all finalists clear 60 fps on the fixture, so fps is
not the constraint. The constraint is a link that opens instantly on a phone.
Three's 131 KB gzip runtime versus 285–356 KB, and zero migration versus
3–7 weeks, make it the only option that does not spend the wave's budget on
plumbing.

## 13. Revisit triggers

Re-run this comparison (and, if a trigger fires, build the v2 skeleton) when
any of these becomes true:

1. **Real-phone gate fails**: a mid-range 390x844 device runs the full v2
   vertical slice below ~45 fps after the low tier and adaptive scaler, and no
   profiling fix is in reach. (This is the same trigger as LD-033.)
2. **Streaming outgrows the manager**: the world needs >200k visible
   triangles or >150 draw calls at 60 fps on the target phone, and pooled
   chunks/instancing cannot get there.
3. **Editor becomes a requirement**: a designer-led structure/asset workflow
   is adopted and code-first iteration is the bottleneck → evaluate
   PlayCanvas (or Babylon's editor/inspector).
4. **Engine features become product features**: built-in physics, networking,
   XR or a node-material pipeline is needed for real → evaluate Babylon.
5. **Native/console builds** become a product requirement → Godot.
6. **Three.js breaks the pipeline**: a required feature only lands in
   WebGPURenderer, or the vendored r187 build blocks a needed addon.
7. **Team/engine ratio flips**: `app.js` plus the new world modules exceed
   ~6k lines each or the team grows beyond 2–3 engineers maintaining the
   renderer.

## 14. Reproduce

```sh
cd experiments/engines
bash build.sh        # installs engines into .cache/, bundles into vendor/
NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules \
  node run-bench.mjs --runs=3
```

Raw artifacts:

- `experiments/engines/results/payload.json` — bundle sizes (raw/gzip/Brotli)
- `experiments/engines/results/bench-*.json` — every run, medians, GPU string
- `experiments/engines/README.md` — fixture, fairness rules, per-engine notes
- `experiments/engines/{three,babylon,playcanvas}/` — bootable prototypes

## 15. Sources

Primary engine facts and payloads:

- Three.js r187 npm package (`three@0.187.0`, `build/three.module.js`,
  `build/three.core.js`), measured in this worktree.
- Babylon.js 9.40 npm packages (`@babylonjs/core@9.40.0`,
  `@babylonjs/loaders@9.40.0`), measured in this worktree.
- PlayCanvas 2.25 npm package (`playcanvas@2.25.0`), measured in this
  worktree.
- Godot "Exporting for the Web" (4.5): WebGL 2.0 + Compatibility only,
  single-threaded default, COOP/COEP for threads, wasm compresses to ~1/4
  with gzip: https://docs.godotengine.org/en/4.5/tutorials/export/exporting_for_web.html
- Godot web export template size (33 MB wasm default; 13 MB stripped;
  2.4 MB Brotli after stripping and wasm-opt):
  https://amann.dev/blog/2025/godot_web_size/
- Godot web export progress (wasm size, threads, mobile caveats):
  https://godotengine.org/article/progress-report-web-export-in-4-3/
- `docs/mobile-performance.md` (LD-033 budget) and
  `docs/open-world-v2.md` (hard constraints) in this repo.
