# Asset pipeline: hand-authored glTF or procedural v2?

Status: LD-032 evaluation, refreshed for the split Three.js build by LD-043 · 2026-12-18 · branch `ws29-polish`
Companion to [art-direction.md](art-direction.md).

Question: should Lumen Drift keep generating its art in code, or author hero
assets in Blender and ship glTF?

## TL;DR

**Keep procedural v2 as the default pipeline.** It is the only path that keeps
the game's defining properties: zero binary assets, deterministic streaming,
palette-reactive vertex colour, no loader, and a payload measured in kilobytes.
glTF is worth adopting later for a small number of bespoke hero set pieces
*if* an artist-led Blender workflow appears - with a triangle, byte and draw-call
budget. No dependency is added now.

## 1. What the current pipeline is

Measured in this worktree (`apps/lumen-drift/`):

- 100% procedural geometry: every plant, rock, structure, ship and creature is
  built from Three.js primitives and custom `BufferGeometry` in code.
- No asset files: no glTF, no textures, no audio files. Textures are
  `CanvasTexture`/`DataTexture` made at runtime; audio is Web Audio synthesis.
- Vertex colours + 22 hand-written GLSL shaders carry the look; one shared
  gouache lighting model shades flora, fauna and structures.
- Instancing everywhere: a species is one merged geometry drawn as
  `InstancedMesh`, so a hundred plants cost one draw call.
- Deterministic: placement is seeded from `world.rngFor()`, so the same valley
  is rebuilt identically on every device and every visit.
- Palette-reactive: region weights and season palettes tint the same geometry
  at runtime; nothing is baked.

That is why the shipped app folder is ~1.53 MB (1,525,206 bytes; the split
Three.js r187 build is 814,254 bytes raw / 195,741 gzip -9 / 159,322 Brotli 11,
and the 19 game modules are 644,793 bytes raw / 186,729 gzip -9 / 161,794
Brotli 11; built `dist/` is 1,646,972 bytes) and opens instantly on a phone.

## 2. The two options

### A. Hand-authored glTF from Blender

What it buys:

- Sculpted, art-directed hero assets with real topology, UVs and normal
  detail - the fastest way to a very specific silhouette.
- A normal DCC workflow for an artist: model, paint, export, iterate.
- glTF is an open standard; Three.js has an official loader.

What it costs:

- Binary assets in git and in the deploy (the whole app folder is ~1.53 MB
  today; a single glTF hero sample is already 27 KB).
- A loader: the vendored Three.js r187 build is split into
  `three.module.min.js` + `three.core.min.js` (both the core runtime), and
  `GLTFLoader` is an addon in `examples/jsm` that is **not** in this repo.
  Adopting it means vendoring the addon (and its helper dependencies) or
  writing a minimal loader.
- Material mapping: our gouache look is a custom `ShaderMaterial` fed by vertex
  colours. A Blender export arrives as PBR materials; every asset needs a
  re-skin pass anyway.
- Loss of palette reactivity unless vertex colours are authored in a canonical
  space and tinted like the procedural ones.
- A build step and a source-of-truth question: `.blend` files are binary and do
  not diff; the repo is code-first and agent-friendly.
- Blender is **not installed in this environment**, so no round trip was
  tested here.

### B. Procedural v2 (new `heroes.js` family)

What it buys:

- Parametric: one builder yields hero, mid and ambient variants, and every
  instance can rotate/scale/tint without new data.
- Deterministic and streamable, exactly like the rest of the world.
- Palette and region reactive by construction (vertex colour × live tint).
- No loader, no binary, no build step; a 19.6 KB module (19,574 bytes) replaces asset files.
- Fast iteration in code review: the diff is text.

What it costs:

- Organic, sculpted detail is slow to express as code; a really specific
  creature face is painful.
- Code owns the geometry forever; every tweak is a code change.
- A procedural hero can drift into "more primitives" noise without the
  silhouette discipline in [art-direction.md](art-direction.md).

## 3. Prototypes

### Procedural v2: `apps/lumen-drift/heroes.js`

A parasol-lantern family built from one shape language at three scales, merged
into the flora registry in `ecosystem.js` (placement, instancing, region tint
and halo anchors are inherited, not reimplemented).

| Asset | Tier | Triangles | Capacity | Worst-case tris | Glow anchors |
|---|---|---|---|---|---|
| `parasolTree` | hero | 1,148 | 8 | 9,184 | 4 |
| `parasolSapling` | mid | 257 | 10 | 2,570 | 1 |
| `lumenTuft` | ambient | 32 | 30 | 960 | 0 |
| **total** | | | | **12,714** | |

Source: 19,574 bytes of JS, 3 draw calls, no new dependency. Counted with
`renderer.info` and the live geometry in a headless browser.

### glTF: scripted export + validator

Blender is unavailable here, so the glTF side is prototyped without a DCC:
`scripts/gltf-export.mjs` writes a single-file glTF 2.0 of a parasol hero
(embedded base64 buffer, vertex colours, one material) and
`scripts/gltf-check.mjs` validates it dependency-free (buffer ranges, accessor
bounds, index range, material references).

```
node scripts/gltf-export.mjs      # -> docs/assets/parasol-hero.gltf
node scripts/gltf-check.mjs docs/assets/parasol-hero.gltf
```

Result: **27,343 bytes · 417 vertices · 654 triangles · 1 primitive · 1 material
· bounds x -3.24..3.54, y -0.20..7.66, z -3.52..3.32.** The validator passes on
the sample and exits 1 with `accessor 99: missing` when an attribute is
corrupted, so it is a real test, not a rubber stamp.

For comparison: one glTF hero (654 tris, no palette logic, no streaming logic)
is 27 KB and still needs a loader; the procedural family (three assets, 1,437
tris of unique geometry, palette-reactive, instanced) is 19.6 KB of JS.

## 4. Recommendation

**Procedural v2 is the pipeline; glTF is a deliberate exception.**

Adopt glTF only when all of these are true:

1. An artist-led Blender workflow actually exists (not the case today).
2. The asset is a one-off hero (a shrine, a creature, a set piece), not a
   streamed species.
3. It can be re-skinned to the gouache vertex-colour material, or it accepts a
   flat tint.
4. It fits a budget: ≤ 5,000 tris, ≤ 50 KB, one draw call, one material.
5. A loader is justified - vendor `GLTFLoader` only with that first real asset.

Otherwise: build it in code, register it, and follow the style guide.

## 5. Perf budget

Same camera, same world position (hero close-up plate, 1280×800, headless
Chromium/SwiftShader):

| | Draw calls | Triangles |
|---|---|---|
| before | 54 | 129,294 |
| after (hero family in view) | 57 | 136,029 |
| delta | **+3** | **+6,735** |

Worst case for the family is +3 draw calls and +12,714 triangles when every
instance slot is full; the observed frame had 5 trees, 3 saplings and 7 tufts.
The whole-game in-flight frame is ~150-170 draw calls and ~145-156k triangles,
so the family is under 5% of the scene at worst. Nothing was added to the
per-frame CPU cost beyond the existing instanced update loop.

## 6. Follow-ups

- LD-033 (mobile budget): confirm the hero family fits the phone frame budget.
- If an artist joins: run a real Blender round trip and re-open this item.
- Consider a small shared "asset budget" script that prints draw calls and
  triangles per module (this evaluation used `renderer.info` in the harness).

## 7. Verification

- `bash scripts/build.sh` copies the two split Three.js files and every app
  module into `dist/`; app JS imports `./three.module.min.js`, which in turn
  imports/exports from `./three.core.min.js`.
- `node scripts/test-world.mjs`, `node scripts/test-onboarding.mjs`,
  `node scripts/test-meta.mjs`, `node scripts/test-net.mjs` cover the
  non-rendering modules in Node.
- `NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules node
  scripts/smoke.mjs .` runs the headless Chromium/SwiftShader smoke against
  the built site with `?api=off` and Pi-safe timeouts.
- `node scripts/first-minute.mjs .` runs the deterministic first-60s
  onboarding pass (`?debug=1&api=off`, `scripts/build.sh` first).
- `node scripts/gltf-check.mjs docs/assets/parasol-hero.gltf` validates the
  glTF sample (27,343 bytes).
