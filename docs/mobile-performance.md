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
| pixel-ratio cap | 1.0 | 1.5 | 2.0 (8.5 MP budget) |
| rendered pixels @390x844, dpr 3 | 329k | 741k | 1.32M |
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
| mid | coarse pointer (phone/tablet) or a small screen without the low-tier signals | pixel cap 1.5, terrain 120^2, ecosystem ring 0.85x + caps 0.75x, fauna ring 0.85x + caps 0.75x, fog 0.92x, emission 0.80x, minimap 15 Hz |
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
loop spends three runtime steps instead of dropping below the floor:

| step | multiplier | effect |
|---|---|---|
| 0 | 1.0 | full tier quality |
| 1 | 0.8 | ring, caps, fog and emission at 80% of the tier |
| 2 | 0.62 | ring, caps, fog and emission at 62% of the tier |

- Degrade when an 800 ms window averages **> 20 ms**.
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
- **390x844 viewport**: set the device emulation size in devtools (or run
  `?quality=mid&stats=1` on a real phone) and read the overlay.

### Measurement status

- Static counts: measured (below).
- 390x844 browser pass: **pending orchestrator measurement**. This machine
  has no Chromium/Playwright, so dynamic fps/draw numbers could not be
  captured here. Run `?stats=1` (optionally `?quality=mid`) at 390x844 and
  record the overlay values.

## Before / after (static, spawn view)

Before = high tier, i.e. the pre-LD-033 baseline. After = the mid/low caps.
Measured with `node scripts/measure-budget.mjs`.

| tier | ecosystem | fauna | terrain | module total + terrain |
|---|---|---|---|---|
| high (before) | 24 calls / 75,992 tris | 4 / 2,683 | 45,000 tris | 84,283 + 45,000 = **129,283 tris** |
| mid (after) | 24 calls / 63,398 tris | 4 / 2,133 | 28,800 tris | 71,139 + 28,800 = **99,939 tris (-23%)** |
| low (after) | 24 calls / 52,183 tris | 4 / 1,834 | 16,200 tris | 59,625 + 16,200 = **75,825 tris (-41%)** |

Fixed modules at spawn (same on every tier): structures 13 calls / 3,999
tris, gameplay 2 / 13, wind 2 / 936, ships 4 / 660. Streamed point particles
at spawn: 447 (high) / 360 (mid) / 297 (low) for ecosystem halos, spores and
fauna sparks.

Draw calls stay flat across tiers (instanced batches are one call each; the
caps change instance counts, not batches). The remaining draw-call cost is
dominated by the player ship's many small meshes, which is a follow-up.

## Overrides

- `?quality=low|mid|high` - pin a tier.
- `?stats=1` - show the performance overlay.
- `?debug=1` - existing dev hook (`window.__lumenDebug`).

## Follow-ups

- Browser pass at 390x844 to fill in live fps / draw calls / triangles
  (pending; no Chromium on the build machine).
- Merge the ship's static detail meshes by material to cut draw calls.
- Deeper sky LOD on low tier (the planet/moon branches are still per-pixel).
- Tier any future real dynamic lights; there is nothing to trim today.
