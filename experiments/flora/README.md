# Flora v2 prototype (LD-047) + CC0 asset pipeline (LD-050)

Status: prototype beside the shipping game, branch `ws33-flora`, 2026-12-18.
Nothing in `apps/lumen-drift/` was modified — this lives under `experiments/flora/`,
`assets/`, and `scripts/` for LD-052 integration.

## Run

The experiment imports Three.js r187 and library assets by relative URL, so
serve the repo root (not `experiments/flora/` alone):

```bash
python3 -m http.server 8000
# open http://localhost:8000/experiments/flora/
```

Headless validation (zero-console-error boot + assertions + metrics):

```bash
bash scripts/build.sh
node scripts/test-world.mjs
node scripts/validate-assets.mjs
NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules node scripts/test-flora.mjs [--silhouettes docs/art/openworld]
```

Camera: drag to orbit / look, wheel to zoom, `WASD` pan/move, `Q/E` down/up,
`F` toggles orbit ↔ free flight, `Shift` boosts. Presets: Wide valley, Hero
close-up, Groundcover, LOD rings.

## LD-053 update — hero silhouettes + grounding (2026-12-19)

- **Mid cards fixed + upgraded:** the mid-ring crossed card was previously
  scaled only by `inst.scale`, so a 7–9 u hero rendered as a ~1 u card and
  vanished into the fog at 150 m. It now scales by `def.height * inst.scale`
  and uses 3 crossed planes (6 tris/instance); parasol and pine cards paint
  layered asymmetric foliage clusters instead of stacked cones.
- **Pine near boughs:** five lobed, vertex-coloured boughs are merged into
  the Kenney pine geometry at load time (204 → 524 tris), breaking the
  near silhouette without a new material or draw call.
- **Grounding:** every prop samples its footprint (8 rim + 4 inner points)
  and seats at the lowest terrain sample minus `sink`. `stats().grounding`
  independently audits 1,821 props (12 rim + 6 inner + centre): max float
  **-0.010 u**, max embed beyond sink **+0.006 u**. In the v2 slice the same
  rule runs against pad-blended `groundAt` with pads excluded by a 4.0 u
  margin (1,435 instances, min pad gap 3.59 u, 0 raw-terrain mismatches).
- **Budget:** flora draw calls stay **14** (7 near meshes + 6 mid meshes + 1
  far points); wide valley scene 86,164 tris (near 58,812, mid 4,458).
- **Evidence:** `flora-v3-{parasolTree,mossPine,fernCrown}-{50m,150m}.png`;
  `node scripts/test-flora.mjs --silhouettes <dir>` regenerates them.
  `test-flora.mjs` asserts grounding, ≤14 flora calls and ≤120k scene tris;
  `test-v2.mjs` asserts grounding + pad clearance on the slice.

## What is in the prototype

| File | Role |
|---|---|
| `experiments/flora/index.html` | standalone page, HUD with live instance/ring/draw-call stats |
| `experiments/flora/main.js` | renderer, sky/fog, orbit + free-flight camera, presets, `window.__floraDebug` deterministic hooks |
| `experiments/flora/prototype.js` | species builders, canvas-painted textures, shaders (gouache + wind sway + points), rule-based placement, LOD rings, stats |
| `experiments/flora/terrain-adapter.js` | small analytic terrain adapter declaring the terrain2 query contract (`heightAt`, `slopeAt`, `waterDistanceAt`, `isBuildable`, `regionAt`, `regionWeightsAt`) |
| `experiments/flora/gltf-loader.js` | minimal dependency-free glTF/GLB-JSON loader for the cleaned `assets/library/` LODs + diffuse textures |
| `scripts/test-flora.mjs` | headless Playwright validation (boot, species/ring/density/wind/library assertions) |
| `scripts/validate-assets.mjs` | manifest/LOD/license/budget validator for LD-050 |
| `assets/library/` + `assets/originals/` | CC0 library (manifest, per-asset LICENSE notes, LOD0/1/2 glTF, <=1k textures) |

## Hero species (3)

| Species | Tier | Height | Silhouette | Near geometry | Near tris/inst | Wind sway |
|---|---|---:|---|---|---:|---:|
| `parasolTree` — Parasol Lantern Tree | hero | 8.8 u | S-curve trunk + knee roots, 3 stacked scalloped parasol canopies with sealed warm undersides, 4 hanging lantern bells, crown bulb, 2 blade fronds | procedural vertex-coloured, 1 draw call | 880 | 0.013 (h²) |
| `mossPine` — Moss Pine | hero | 7.0 u | straight bark trunk + three stacked conifer tiers (real trunk/canopy break) | **library `kenney-pine-round-a` LOD0**, gouache re-skin (`leafsDark #7b955a`, `woodBarkDark #6b4a34`) | 204 | 0.011 (h²) |
| `fernCrown` — Fern Crown Tree | hero | 8.1 u | curved trunk + 2 buttress branches, layered **crossed alpha cards** (6 canvas-painted leaf-cluster cards) + canvas leaf texture, 2 bells, crown bulb | 2 draw calls: procedural vertex trunk/cards + textured card mesh | 290 | 0.013 / 0.020 (h²) |

Per-instance variation: scale range (table above + below), random Y rotation,
small X/Z lean, deterministic phase, per-instance colour = shade (0.82–1.16) +
hue/sat jitter + 55% region tint × instanceColor in the shared shader.

## Groundcover (2 systems) + library prop

| Species | Tier | Height | Near geometry | Near tris/inst | Scale | Ring radii near/mid/far |
|---|---|---:|---|---:|---|---|
| `fernPatch` — Fern Patch | ground | 1.1 u | **library `polyhaven-fern-02` LOD0** + 1024² diffuse texture | 6,232 | 0.72–1.32 | 24 / 86 / 185 m |
| `grassTuft` — Grass Tuft | ground | 0.78 u | crossed canvas-painted alpha blades card | 4 | 0.65–1.25 | 26 / 88 / 190 m |
| `mossRock` — Moss Rock | prop | 1.8 u | **library `polyhaven-rock-moss-01` LOD0** + 1024² diffuse texture | 11,000 | 0.80–1.60 | 34 / 95 / 200 m |

Hero ring radii: near **62 m** / mid **150 m** / far **250 m**.

## Placement rules (terrain query contract)

Placement only calls the adapter queries:
`heightAt` (ground Y), `slopeAt` (slope limit + mask), `waterDistanceAt`
(moisture mask + water margins), `isBuildable` (hard slope/water/height gate),
`regionAt` / `regionWeightsAt` (region affinity + tint + density table).

1. **Region affinity** — each species weights the four region bands
   (moss / crystal / autumn / wetland); acceptance probability is normalised
   affinity (5–100%), so species mix changes across the valley.
2. **Moisture mask** — `grassTuft` requires `waterDistanceAt ≤ 18`, `fernPatch`
   `≤ 20`; acceptance falls off as [0.10 + 0.90 × (1 − (d − minWater) /
   (12 or 10))], so riparian edges are dense and uplands are bare. Both also
   need `slopeAt ≤ 0.55` (grass) / `0.5` (fern).
3. **Hero rules** — `isBuildable({maxSlope: 0.5, waterMargin: 4.0,
   minAboveWater: 1.0})`, `waterDistanceAt ≥ 4.0`, outside the 12 m spawn
   clearing, outside clearings, hero spacing ≥ 9 m (two 4.5 m clear radii).
4. **Rock rules** — `isBuildable({maxSlope: 0.6, waterMargin: 2.5})`,
   `waterDistanceAt ≥ 2.5`, 2.0 m clear radius.
5. **Spatial hash** — 8 m grid enforces per-species clear radii: grass 0.45 m,
   fern 0.9 m, rock 2.0 m, heroes 4.5 m (so groundcover clears ~5 m around
   every hero trunk: negative space beneath canopies).
6. **Clearings / sightlines** — low-frequency value noise (frequency 0.019,
   threshold 0.64 ≈ 36% of the survey) marks clearings: heroes never place
   there; groundcover keeps only 10% acceptance; rocks skip. Combined with the
   12 m spawn clearing this produces readable sightlines rather than noise.
7. **Scale / rotation / colour** — seeded RNG per species (`terrain.rng`),
   deterministic for seed 20261218.

## Density table (measured on the prototype survey)

Survey: 256 × 256 m = **6.5536 ha** around the origin, seed `20261218`.
Values are **instances per hectare** (actual placed instances ÷ 6.5536 ha);
mask zones are `riparian` (waterDistance ≤ 6 m), `moist` (6–20 m), `upland`
(> 20 m). All numbers are emitted by `window.__floraDebug.stats()` and checked
by `scripts/test-flora.mjs`.

| Species | Target /ha | Actual /ha | Total | moss | crystal | autumn | wetland | riparian | moist | upland |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `parasolTree` (hero) | 1.0 | 1.07 | 7 | 0.46 | 0.15 | 0.31 | 0.15 | 0 | 0.46 | 0.61 |
| `mossPine` (hero) | 0.9 | 0.92 | 6 | 0.31 | 0.31 | 0.31 | 0.00 | 0 | 0.00 | 0.92 |
| `fernCrown` (hero) | 0.8 | 0.76 | 5 | 0.15 | 0.15 | 0.00 | 0.46 | 0 | 0.00 | 0.76 |
| `fernPatch` (ground) | 30 | 30.06 | 197 | 14.04 | 7.17 | 0.61 | 8.24 | 2.14 | 27.92 | 0 |
| `grassTuft` (ground) | 240 | 240.02 | 1573 | 106.05 | 65.31 | 3.51 | 65.16 | 23.96 | 216.06 | 0 |
| `mossRock` (prop) | 5 | 5.04 | 33 | 1.37 | 1.22 | 0.92 | 1.53 | 0 | 0.15 | 4.88 |
| **total** | **276.7** | **277.9** | **1821** | | | | | | | |

Notes for tuning:
- Hero total is **2.75/ha** (~1 hero per 3,600 m²), matching the art-direction
  budget of sparse landmarks (1 per 60–120 m of valley).
- Groundcover outside its moisture/slope mask is zero by construction: the
  `upland` column for fern/grass is 0 and every fern sits within 20 m of
  water on slope ≤ 0.5. Increasing the moisture falloff shifts the balance
  toward the river corridor; changing `perHa` linearly scales instances.
- Region mix is driven by `regionWeights` on each species: moss/wetland favour
  ferns and grass; crystal favours rocks; autumn/moss favour the conifers.
- Small hero counts (5–7) make per-region hero columns noisy; integrate over
  the real 2300 u world for production densities.

## LOD rings

| Ring | Hero species | Groundcover | Prop | Render path |
|---|---|---|---|---|
| **Near** | < 62 m | < 24–26 m | < 34 m | instanced hero/library meshes (`LOD0` glTF + procedural geometry), vertex-colour/textured gouache shader |
| **Mid** | 62–150 m | 24–26 → 86–88 m | 34–95 m | instanced crossed alpha cards built from canvas-painted species textures (4 tris/card); per-instance colour |
| **Far** | 150–250 m | 86–88 → 185–190 m | 95–200 m | one `Points` cloud for all far instances; per-point colour + size, soft circular sprite, 0 triangles |

Ring membership is re-evaluated whenever the camera moves > 5 cm
(`prototype.rebuildRings`). Hemispherical card geometry reads correctly from
orbit and free-flight angles; far points use the canopy midpoint height so
silhouettes stay above the terrain line.

## Measured numbers (headless Chromium / SwiftShader, 1280×800)

`renderer.info.render` after one deterministic frame with the camera paused at
`t` seconds. "Flora draw calls" = active near meshes + active mid card meshes +
far points draw call (terrain, water and sky background add 3 scene calls).

| View (`renderAt` t) | Instances in rings (near / mid / far) | Flora draw calls | Scene calls | Scene triangles | Points rendered |
|---|---|---:|---:|---:|---:|
| Wide valley (`flora-after-v2.png`, t=1.4) | 125 / 742 / 791 | 14 | 17 | 79,896 | 791 |
| Hero close-up — parasol (t=1.8) | 10 / 466 / 1,127 | 12 | 15 | 27,730 | 1,127 |
| Hero close-up — moss pine (t=1.8) | 6 / 1,123 / 539 | 12 | 15 | 36,472 | 539 |
| Hero close-up — fern crown (t=1.8) | 3 / 135 / 1,260 | 10 | 13 | 21,026 | 1,260 |
| Groundcover (`flora-v2-groundcover.png`, t=2.2) | 201 / 1,375 / 208 | 14 | 17 | 156,306 | 208 |
| Library assets (`flora-v2-library-assets.png`, t=2.6) | 190 / 917 / 554 | 14 | 17 | 136,908 | 554 |
| LOD rings overview (t=3.0) | 1 / 176 / 1,115 | 8 | 11 | 20,020 | 1,115 |

- Survey total instances: **1,821** (of which 163 lie beyond the 185–200 m far ring from the wide camera; the rest render in one of the three rings).
- Wide-view ring triangle split: near **58,492** tris (hero/library meshes + cards), mid **2,968** tris (742 crossed cards × 4 tris), far **0** tris (791 points, 1 draw call). Near ring breakdown by species: parasolTree 3, mossPine 1, fernCrown 2 (2 parts each), fernPatch 7, grassTuft 111, mossRock 1.
- Groundcover view is the heaviest single frame because 19 near Poly Haven ferns (6,232 tris each) + 1 moss rock (11,000 tris) are inside the 24–34 m near radii; still only 17 scene calls and 156k tris.
- Scene calls include terrain, water and sky background (+3 over flora draw calls); the flora itself never exceeds 14 draw calls in any view.
- Most hero close-up views show 1,000+ far points (1 draw call) — the point cloud keeps the horizon populated for ~free.

## Wind verification

Paused-camera frame diff between `t=0` and `t=1.65` on the parasol close-up:
**1,464,200 differing bytes** across 1,491,550/1,491,902-byte PNGs — the only
changing uniform is `uTime`, so the sway is active. `scripts/test-flora.mjs`
asserts this and the non-zero sway amplitudes for all five flora species
(rocks intentionally have `sway = 0`).

## Library assets used (LD-050)

Both cleaned library assets and the desktop LOD0s are loaded straight from
`assets/library/` with the prototype's minimal `gltf-loader.js`; no external
loader or build step.

| Asset ID | License | LOD in prototype | Tris | Where visible |
|---|---|---|---:|---|
| `kenney-pine-round-a` | CC0 1.0 (Kenney) | LOD0 | 204 | `mossPine` hero near ring (re-skinned colour factors) |
| `polyhaven-fern-02` | CC0 1.0 (Poly Haven) | LOD0 | 6,232 | `fernPatch` groundcover near ring, moisture mask |
| `polyhaven-rock-moss-01` | CC0 1.0 (Poly Haven) | LOD0 | 11,000 | `mossRock` prop near ring |

Library also contains `kenney-rock-large-a` (80/78/46 tris, no texture),
validated by `scripts/validate-assets.mjs` but not placed in the prototype.
Total added size: originals zipped **12,342,669 B (11.77 MiB)**, library
**1,381,563 B (1.32 MiB)**, governed budgets 15 MB / 3 MB. Full manifest,
sources, license proof and per-asset notes: [`assets/library/MANIFEST.md`](../../assets/library/MANIFEST.md).
Screenshots showing the library meshes: `flora-v2-hero-pine.png`,
`flora-v2-groundcover.png`, `flora-v2-library-assets.png`.

## Wind sway shader

All near/mid foliage materials share a `ShaderMaterial` (gouache two-band
lighting + warm ink rim + paper grain + distance fog) whose vertex stage
displaces `position.xz` by `uSway * max(localY,0)² * gust(t, worldPos)`:

- quadratic height mask — trunk bases stay planted, canopies move most;
- sublattice phase `worldPos.x*0.33 + worldPos.z*0.27` de-synchronises
  neighbouring instances;
- two-frequency gust (`sin(1.15t+φ)*0.62 + sin(2.35t+1.63φ+1.3)*0.38`);
- amplitudes: heroes 0.011–0.020, ground cards 0.085–0.095, rocks 0 (no sway);
- shared `uTime` updated by the prototype; per-instance `instanceColor`
  multiplies painted vertex colours, and alpha cards use `discard` cutouts.

Wind verification: paused camera, same ring state; `scripts/test-flora.mjs`
renders `t=0` and `t=1.65` and asserts the frame changes (frame diff recorded
below), and asserts every flora species has a non-zero sway amplitude.


## Terrain contract adapter

`experiments/flora/terrain-adapter.js` exports `createTerrainAdapter()` with
the same query surface declared by LD-046/LD-051 `terrain2.js`:

```
heightAt(x, z) · slopeAt(x, z) · waterDistanceAt(x, z) · isBuildable(x, z, opts)
regionAt(x, z) · regionWeightsAt(x, z, out) · normalAt(x, z) · WATER_LEVEL · WORLD_RADIUS
```

It is deterministic (seeded hash noise, no `Math.random`) and models rolling
hills, a meandering river channel, a lake basin, one landmark hill and four
diagonal region bands. Region band frequency is 0.018 in the adapter (tuned so
the 256 m survey spans all four regions); the adapter comment records this and
the contract matches terrain2. **Integration swap:** pass
`createTerrain2({ seed })` from `ws32-world/apps/lumen-drift/terrain2.js` as
`opts.terrain` to `createFloraPrototype` — placement code needs no changes.

`scripts/test-flora.mjs` asserts `heightAt`, `slopeAt`, `waterDistanceAt`,
`isBuildable`, and `regionAt` are all part of the adapter contract.

## Negative-space rules (summary)

- Clearings: low-frequency noise > 0.64 (~36% area): no heroes, 10%
  groundcover, no rocks.
- Spawn vista: 12 m clearing at origin around the default camera; groundcover
  thinned inside 3.5 m.
- Hero spacing 9 m; groundcover clears 4.5 m around every hero trunk (hero
  clear radius 4.5 + own radius).
- Water margins: heroes ≥ 4 m, rock ≥ 2.5 m, groundcover ≥ 0.8 m from water
  edges; slopes capped at 0.5–0.6.
- Seeds drift upward rather than covering the ground plane densely; groundcover
  only where moisture/slope masks agree.

## Screenshots

All in `docs/art/openworld/`, prefix `flora-`:

- [`flora-before-current.png`](../../docs/art/openworld/flora-before-current.png) — shipping game flora today (baseline)
- [`flora-after-v2.png`](../../docs/art/openworld/flora-after-v2.png) — wide valley with the v2 species / LOD rings
- [`flora-v2-hero-parasol.png`](../../docs/art/openworld/flora-v2-hero-parasol.png) — parasol tree close-up
- [`flora-v2-hero-pine.png`](../../docs/art/openworld/flora-v2-hero-pine.png) — Kenney moss pine (library mesh)
- [`flora-v2-hero-ferncrown.png`](../../docs/art/openworld/flora-v2-hero-ferncrown.png) — fern crown (crossed canvas alpha cards)
- [`flora-v2-groundcover.png`](../../docs/art/openworld/flora-v2-groundcover.png) — grass/fern groundcover on the moisture mask with library rock
- [`flora-v2-library-assets.png`](../../docs/art/openworld/flora-v2-library-assets.png) — library pine + Poly Haven fern + moss rock in frame
- [`flora-v2-lod-rings.png`](../../docs/art/openworld/flora-v2-lod-rings.png) — elevated view of near hero meshes / mid cards / far points
- [`flora-v2-wind-t1.65.png`](../../docs/art/openworld/flora-v2-wind-t1.65.png) — wind sway frame at t = 1.65 s
- `flora-v3-{parasolTree,mossPine,fernCrown}-{50m,150m}.png` — LD-053 hero silhouette pair per species (50 m near ring, 150 m mid cards)

## Debug hooks (`window.__floraDebug`)

- `ready` — true after assets load and first frame render
- `pause(bool)`, `setTime(t)`, `renderAt(t)` — deterministic frame control
- `setCamera([x,y,z], [tx,ty,tz])`, `focusHero(species, index, dist, azim, elev)`, `preset(name)`
- `stats()` — instances, species densities, ring counts/tris/meshes, wind,
  library assets, terrain contract, `renderer.info.render` (calls/tris/points)
- `getHeroes()`, `getSpecies(id)` — placed instance positions for integration tests
- `setMode("orbit"|"fly")`

## Follow-ups / integrator notes

- **LD-052 integration:** swap the adapter for `terrain2.js`; the flora group is
  a single `THREE.Group` (`floraV2`) with deterministic ring rebuild on camera
  move; integrate LOD ring thresholds with LD-051 altitude/fog scaling.
- **Gouache parity:** prototype uses its own `ShaderMaterial` (shared palette)
  rather than `ecosystem.js`'s material; port the species builders into
  `heroes.js` / `flora.js` or adapt the ecosystem gouache shader when wiring in.
- **Library textures:** `polyhaven-fern-02` is 6,232 tris at LOD0 (breathing
  room for a near-only mesh); consider capping near ferns on mobile
  (`LD-033` budget) or using LOD1 for mid-ring instances.
- **Library glTF loader:** shipping game has no `GLTFLoader`; if pointed
  assets ship via LD-052, vendor the minimal loader or write merged
  vertex-colour geometry offline.
- **Density tuning:** hero region buckets are noisy at 6.5 ha; re-measure on
  the 2300 u world. Clearing threshold and moisture falloff are the main
  levers for "rich ≠ cluttered".
- **License proof expiry:** MANIFEST records pages fetched 2026-12-18; recheck
  if assets are re-downloaded or new ones added.
