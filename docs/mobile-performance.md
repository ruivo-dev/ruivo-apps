# Mobile performance budget & device pass (LD-033)

Lumen Drift targets 60 fps on a mid-range phone at a 390x844 (iPhone-class)
viewport. This document defines the frame budget, the per-tier caps, how each
number is measured, and what the quality tiers change. The implementation lives
in `apps/lumen-drift/performance.js` (tiers, detection, stats overlay),
`app.js` (adaptive scaling), and the streaming modules `ecosystem.js` /
`fauna.js` (`setQuality`).

## Frame budget

60 fps = **16.6 ms per frame**. On a mid-range phone (4 GB RAM, 4 cores,
Mali/Adreno-class GPU, dpr 3) the budget is split:

| slice | budget | notes |
|---|---|---|
| GPU | 9.5 ms | fill rate dominates: full-screen sky + terrain shaders, additive points |
| JS update | 5.5 ms | instance matrices, streaming, minimap 2D, particles |
| headroom | 1.6 ms | GC, compositing, browser work |

The adaptive scaler works on real wall-clock windows (800 ms) and reacts at
20 ms average frame time, i.e. it accepts a brief 50 fps dip before spending
quality. It never targets more than 60 fps.

## Per-tier caps

| knob | low | mid | high (desktop baseline) |
|---|---|---|---|
| pixel-ratio cap | 1.0 | 1.25 | 2.0 (8.5 MP budget) |
| rendered pixels @390x844, dpr 3 | 329k | 514k | 1.32M |
| draw calls | <= 130 | <= 170 | <= 230 |
| triangles | <= 90k | <= 130k | <= 180k |
| point particles (streamed) | <= 500 | <= 800 | <= 1200 |
| texture memory | <= 4 MB | <= 4 MB | <= 8 MB |
| terrain grid | 90^2 | 120^2 | 150^2 (45k tris) |
| trail / burst emission | 55% | 80% | 100% |
| minimap redraw | 12 Hz | 15 Hz | 20 Hz |
| sky creature pool | 4 | 6 | 6 |

The draw-call and particle caps are whole-scene budgets including the app-side
point clouds (trail, orbs, fireflies), the ship and the HUD-adjacent meshes.
Texture memory is trivial today: the only GPU texture is the shared 128x128
glow sprite (64 KB); the minimap and compass draw into 2D canvases. The
texture budget exists so future asset work has a ceiling.

## Device tiers

| tier | detection (`detectQualityTier`) | what changes |
|---|---|---|
| low | coarse pointer **and** (`deviceMemory` <= 2 or `hardwareConcurrency` <= 2) | pixel cap 1.0, terrain 90^2, ecosystem ring 0.70x + caps 0.55x, fauna ring 0.72x + caps 0.55x, fog 0.78x, emission 0.55x, minimap 12 Hz |
| mid | coarse pointer (phone/tablet) or a small screen without the low-tier signals | pixel cap 1.25, terrain 120^2, ecosystem ring 0.85x + caps 0.75x, fauna ring 0.85x + caps 0.75x, fog 0.92x, emission 0.80x, minimap 15 Hz |
| high | fine pointer and a wide screen (desktop) | unchanged from the pre-LD-033 baseline |

`?quality=low|mid|high` pins a tier for testing; the adaptive scaler still
runs inside it. `document.body.dataset.quality` exposes the chosen tier.

### What each module does with the tier

- **Ecosystem** (`ecosystem.js`): stream radius 210 -> 178.5/147, far-LOD
  radius 165 -> 140/115, every instance/point cap (fans, mushrooms, roots,
  vines, jellies, tufts, ferns, rocks, glow and spore points, flora batches)
  scales by 0.75/0.55, and the fog near/far uniforms shrink with `fogScale`.
  Buffers are always allocated at the desktop capacity, so a tier can raise
  the caps again without reallocating.
- **Fauna** (`fauna.js`): active cell radius 104 -> 88/75, grazer/fish/bird/
  spark caps scale the same way, fog follows.
- **Structures** (`structures.js`): same geometry and instance caps on every
  tier; each type's opaque body and ink contour shell share one instanced draw
  call (LD-040), plus one additive glow batch per type and one shared beacon
  point cloud (9 calls total, down from 13).
- **App** (`app.js`): terrain grid, pixel-ratio cap, effect/emission scale,
  minimap redraw rate, sky-creature pool (7-8 draw calls each), and the
  runtime degrade steps below. The low tier also drops one full-screen sky
  noise octave.
- **Dynamic lights**: there are none. Every material is a custom shader lit by
  a single view-space sun direction, so "fewer dynamic lights" has no lever
  today; the additive glow point clouds and sprites are the equivalent cost
  and are covered by the caps. If real lights are added later they must be
  tiered.

## Auto-degrade

After the resolution scaler reaches its tier floor (`minQualityScale`), the
loop spends four runtime steps instead of dropping below the floor:

| step | multiplier | effect |
|---|---|---|
| 0 | 1.0 | full tier quality |
| 1 | 0.8 | ring, caps, fog and emission at 80% of the tier |
| 2 | 0.62 | ring, caps, fog and emission at 62% of the tier |
| 3 | 0.46 | ring, caps, fog and emission at 46% of the tier |

- Degrade when an 800 ms window averages **> 20 ms**.
- A single severe overrun of **0.5-2.0 s** (sustained sub-2 fps) also spends one
  degrade step immediately, because such frames would otherwise reset the
  800 ms sample forever. A gap of **>= 2 s** (a hidden tab or hard hitch) still
  restarts the sample without degrading; `visibilitychange` also resets the
  scaler sample so a background tab never counts as a slow frame.
- Recover when six consecutive windows average **< 17.2 ms**; recovery raises
  the runtime step before raising resolution.
- Resolution is always spent first (`basePixelRatio * qualityScale`), so the
  cheapest win (fill rate) happens before streaming changes.
- Each step change restreams cells over a few frames; the cell pump is capped
  at 4 cells/frame and the fog hides the outer ring, so steps do not hitch.

## How each number is measured

- **Static counts (draw calls / triangles / instances / points)**: headless
  Node probe, no WebGL needed:
  `node scripts/measure-budget.mjs`. It builds the streaming modules for each
  tier and traverses the scene graphs. These are CPU-side scene counts; the
  drawn counts can only be lower after frustum culling.
- **Live fps / frame ms / draw calls / triangles / particles / pixel ratio**:
  the opt-in overlay at `?stats=1`. It reads `renderer.info.render` right
  after the draw and samples the DOM at 4 Hz; it is not created at all when
  the flag is absent (zero cost in normal play).
- **390x844 viewport**: run `scripts/measure-mobile.mjs` with Playwright
  (`NODE_PATH=/path/to/node_modules node scripts/measure-mobile.mjs .`). It
  drives Chromium with a 390x844 phone profile (dpr 3, mobile + touch,
  4x CPU throttle), loads `?stats=1&quality=low|mid|high` with `?api=off`,
  waits for the overlay to report real frames after a warm-up, and samples
  fps / frame ms / draw calls / triangles / particles / pixel ratio for each
  tier. On the Pi build machine WebGL runs on SwiftShader (software
  rasterizer), so absolute fps is far below a real phone; compare relative
  differences between tiers. Flags: `--seconds 10 --warmup 3000
  --throttle 4 --timeout 600000`.

### Measurement status

- Static counts: measured (below).
- 390x844 browser pass: measured with `scripts/measure-mobile.mjs` on the
  Playwright Chromium build (390x844 viewport, dpr 3, mobile + touch, 4x CPU
  throttle, `?api=off&stats=1`, warm-up 2.5 s, 6 s sampling per tier):

  | tier | meta tier | fps | frame ms | draw calls | triangles | particles | pixel ratio | canvas |
  |---|---|---|---|---|---|---|---|---|
  | low | low | 3 | 333.3 | 79 | 57,000 | 246 | 0.5 | 195x422 |
  | mid | mid | 1 | 1058.3 | 80 | 112,000 | 503 | 0.78 | 302x654 |
  | high | high | 2 | 516.6 | 82 | 98,000 | 329 | 1.2 | 468x1012 |

  Absolute fps is SwiftShader software rendering on the Pi build machine (no
  GPU), so it is far below a real phone and noise between tiers is expected;
  the comparison is relative. It confirmed the mid tier was carrying the
  heaviest load (112k triangles at 0.78 pixel ratio vs 98k at 1.2 on high), so
  the mid pixel-ratio cap was lowered 1.5 -> 1.25 (741k -> 514k rendered
  pixels, and the scaler landed at 0.78 instead of a much heavier buffer), a
  fourth auto-degrade step (0.46) was added, and a sustained 0.5-2.0 s
  overrun now spends a step immediately instead of resetting the 800 ms
  sample. Desktop high tier is unchanged.

## Before / after (static, spawn view)

Before = high tier, i.e. the pre-LD-033 baseline. After = the mid/low caps.
Measured with `node scripts/measure-budget.mjs`.

| tier | ecosystem | fauna | terrain | all-in total (incl. 5,572 fixed tris) |
|---|---|---|---|---|
| high (baseline) | 24 calls / 74,466 tris | 4 / 2,683 | 45,000 tris | **127,721 tris** |
| mid | 24 calls / 62,140 tris | 4 / 2,133 | 28,800 tris | **98,645 tris (-23%)** |
| low | 24 calls / 51,170 tris | 4 / 1,834 | 16,200 tris | **74,776 tris (-41%)** |

Fixed modules at spawn (same on every tier, post-LD-040): structures 9 calls /
3,963 tris (was 13 calls before the opaque+ink merge), gameplay 2 / 13, wind
2 / 936, ships 4 / 660 — 21 calls / 5,572 tris total. Streamed point particles
at spawn: 447 (high) / 360 (mid) / 297 (low) for ecosystem halos, spores and
fauna sparks.

Draw calls stay flat across tiers (instanced batches are one call each; the
caps change instance counts, not batches). Total draw calls at spawn are
dominated by the player ship, the sky-creature pool and the streamed batches;
LD-040 merged the ship's static parts and each structure's ink shell (see
below).

## LD-040: merged static meshes and spawn draw calls

Before LD-040 the player scout was 72 static detail meshes plus 9 animated
additive glow sprites, i.e. 81 draw calls. `mergePlayerShipGeometry()` in
`app.js` bakes each static mesh's transform into `scoutNode` space and groups
the geometry by material:

- one gouache front-side mesh and one gouache double-side mesh; the gradient
  factor and palette roles are stored per vertex and the live hull / hullDark /
  wing / glass / deep uniform colours are read in the shader, so skin loadouts
  and palette lerps keep recolouring the ship;
- one ink contour shell mesh (smoothed normals and per-mesh thickness baked);
- one mesh per remaining `MeshBasicMaterial` (seam ink, glint, intake, engine
  core, engine ring, wing edge glow) — six calls;
- the 9 glow sprites stay separate because their opacity animates per frame.

The scout therefore costs 9 static meshes + 9 sprites = 18 draw calls, down
from 81.

Structures were already built as one merged, instanced mesh per type and
material. LD-040 also merges each type's ink contour shell into its opaque
instanced mesh: shell vertices are pre-expanded along their normals, wound in
reverse and tagged with an `aInk` vertex flag that switches the shared shader
between inked fog colour and gouache shading. Each type is now one body draw
call + one additive glow call; with the shared beacon point cloud, structures
drop from 13 to 9 calls while keeping the same 3,963 triangles and instance
caps (`scripts/measure-budget.mjs` reports 9 calls / 3,963 tris).

Spawn measurement with a deterministic first-frame Chromium probe (rAF
stopped after the boot frame; 320x240, `?quality=low&stats=1&api=off`, values
from `renderer.info.render`):

| build | draw calls | triangles | points |
|---|---|---|---|
| before (pre-LD-040) | 162 | 88,373 | 803 |
| after (ship + structures merged) | 94 | 88,373 | 803 |
| delta | **-68 (-42.0%)** | 0 | 0 |

That beats the -20% target; the delta holds across tiers (mid/high add the
two extra sky creatures on both builds).

Visual check: deterministic before/after screenshots (before = merge call
disabled, after = current build) differ in 74 of 76,800 pixels (0.096%, 39 of
them by a single 8-bit channel step), only from JS-vs-GPU float rounding on
contour edges; silhouettes and colours are unchanged.

## Overrides

- `?quality=low|mid|high` - pin a tier.
- `?stats=1` - show the performance overlay.
- `?debug=1` - existing dev hook (`window.__lumenDebug`).

## Follow-ups

- Browser pass at 390x844 is recorded above; re-run `scripts/measure-mobile.mjs`
  on a real phone/GPU to replace the SwiftShader caveat with hardware fps.
- Deeper sky LOD on low tier (the planet/moon branches are still per-pixel).
- Tier any future real dynamic lights; there is nothing to trim today.
