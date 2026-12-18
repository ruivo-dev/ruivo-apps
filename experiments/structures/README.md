# Structures v2 prototype — placement grammar, hamlets & sky-harbour (LD-048)

Standalone preview beside the shipping game: `experiments/structures/index.html`
imports the vendored Three.js, `apps/lumen-drift/world.js` and the pure placement
grammar in `apps/lumen-drift/placement2.js`. Nothing in the shipping app
(`app.js`, `structures.js`, …) is modified; LD-052 wires this in.

- Preview: `python3 -m http.server` in the repo root, then
  `http://localhost:8000/experiments/structures/index.html?view=scale`
  (views: `scale`, `hamlet`, `grounding`, `mooring`, `shrine`).
- Placement tests: `node scripts/test-placement2.mjs` (205 assertions:
  synthetic worlds for every rule + shipping `createWorld()` + a terrain2-shaped
  fixture through the adapter).
- Headless boot/screenshots: `NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules
  node scripts/smoke-structures.mjs --shots` (writes `docs/art/openworld/structures-*.png`).

## 1. The placement grammar (`placement2.js`)

Every candidate plot is evaluated against a **world query adapter**, never
against raw random scatter. `asPlacementWorld(source)` accepts either the
shipping `createWorld()` or a terrain2 instance (LD-046) and caches the adapter:

| Canonical query | `createWorld()` | `terrain2` (LD-046) |
|---|---|---|
| `terrainHeight(x,z)` | `terrainHeight` | `heightAt` |
| `terrainSlope(x,z)` | `terrainSlope` | `slopeAt` (finite diff fallback) |
| `riverDistance(x,z)` | distance to channel centreline | `waterDistanceAt` (distance past water edge; slightly stricter) |
| `canyonCenter(z)` | `canyonCenter` | `riverCenterX(z)` |
| `corridorHalf(z)` | `corridorHalf` | `TERRAIN2_CORRIDOR_HALF = 9u` (river + banks) |
| `regionInfoAt(x,z)` | `regionInfoAt(z).id` | `regionAt(x,z).id` |
| `peakHeight(x,z)` | `peakHeight` | hero-peak gaussian proxy from `heroPeaks` |
| `rngFor(cx,cz,salt)` | `world.rngFor` | `world.js rngFor` seeded with `source.seed` (or its own) |
| `isBuildable(x,z,opts)` | wrapped `canPlaceGround` | passthrough `isBuildable` (plus `normalAt` passthrough) |

### Tier table

| Tier | Kind | Footprint r | Pad r | Max slope | Max drop | Min river | Axis band vs corridor | Height band | Vista min | Clear r | Spacing (mega / midi / mini) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `mega` | flying house mooring | 8 | 11 | 0.62 | 9.0 | 10 | +18 … +120 | 14–90 | 0.60 | 30 | **340** / 85 / 70 |
| `midi` | hamlet house | 4.5 | 5.8 | 0.42 | 3.2 | 6.0 | −2.5 … +55 | −1–42 | 0 | 5.8 | 85 / **42** / 30 |
| `mini` | vista shrine / beacon | 3 | 4 | 0.60 | 3.4 | 5.0 | +6 … +90 | 10–80 | 0.62 | 4 | 70 / 30 / **65** |

Per-plot metrics returned by `evaluatePlot(x, z, tier, opts)`:
`padHeight` (footprint mean), `cut`, `fill`, `skirtDepth = fill + tier.skirtSink`,
`effectiveSlope = max(centre slope, footprint drop / diameter)`, `riverDistance`,
`bendExtra`, `axisDistance`, `corridorHalf`, `height`, `peakHeight`,
`vistaScore`, `region`, `yaw`, `contourYaw`, `downhillYaw`, `metrics`.

### Accept / reject rules (reason codes)

| Reason | Rule |
|---|---|
| `non-finite` | x/z must be finite |
| `slope-too-steep` | effectiveSlope > tier maxSlope |
| `drop-too-large` | footprint height range > tier maxDrop |
| `water-too-close` | riverDistance < tier minRiver |
| `river-bend-too-close` | riverDistance < minRiver + bendExtra; `bendExtra = clamp(curvature·700, 0, 3)` from the valley centreline's 2nd derivative at z |
| `sightline-blocked` | axisDistance < corridorHalf + tier axisMin (keeps river / down-valley flight lane clear) |
| `off-shoulder` | axisDistance > corridorHalf + tier axisMax |
| `height-out-of-band` | footprint centre height outside tier band |
| `on-peak` | peakHeight > tier maxPeak (midi houses never squat on landmarks) |
| `vista-too-low` / `prominence-too-low` | vistaScore < tier vistaMin (shrines are vista-only; moorings prominent) |
| `region-wetland-flood` | wetland region + midi house below 0.8u |
| `too-close:<tier>[:id]` | centre distance < `spacingBetween(a, b, sameHamlet)` |
| `mega-requires-explicit-mooring` | tier mega without `opts.explicitMooring === true` |

`findPlot(cx, cz, tier, opts)` deterministically samples up to `attempts`
(default 180) seeded candidates in `searchRadius`, scores `slope·10 + drop·1.2
+ distance·0.04` (vista bonus for mini/mega) and returns the best accepted plot
or `null`. **`findPlot(..., "mega", ...)` returns `null` unless explicitMooring
is true**, and `planGroundSettlement()` schedules only hamlets and shrines
(`megaScheduled: 0`) — flying-house moorings are explicit landmarks, never
ground scatter.

### Hamlet clustering & paths (`findHamlet`)

1. Find a midi centre plot near `(cx, cz)` with the rules above.
2. Valley-scale uphill direction comes from a 7u baseline finite difference
   (`wideUphill`) so valley-floor micro-dunes cannot flip the street onto a
   steep hillside. Path tangent is perpendicular to uphill (sign matched to the
   local contour).
3. The path runs `HAMLET_PATH_OFFSET = 4.6u` downhill of the house row (inside
   the flattened pad front, clear of the retaining rim and river). Row 1 sits
   on the centre contour; a second terrace row sits `HAMLET_ROW2_GAP = 12u`
   uphill, half a step (6.5u) along.
4. Slots run along the path every `HAMLET_STEP = 13u` (≥ `HAMLET_SPACING =
   12.5u`). Try 0 is the exact grid slot; later tries add deterministic jitter
   ±1u/±0.5u to avoid barracks rows. Each candidate is re-evaluated with all
   previously accepted plots (`too-close` enforces `HAMLET_SPACING` inside the
   hamlet and 42u to other hamlets / 30u to shrines).
5. Every house's yaw faces its `doorTo` path point (local +Z = door); long axis
   follows the contour (local X). A door spur connects the door step to the
   path.
6. Returns `{ center, plots, pathDir, pathOrigin, pathPoints, pathWidth:2.0,
   hamletId }`. `pathPoints` is sampled every 4u along the path line and
   extended 8u past the end houses.

`planGroundSettlement({world, zStart, zEnd, hamletEvery, shrineEvery, ...})`
walks the valley: alternating-side hamlets first (only hamlets with ≥
`minHamlet` plots are kept), then vista shrines searched on the shoulders
(`corridorHalf + 26`) through the shared `placed` list; never mega.

### Collision bounds

`collisionBounds(plot, opts)` / `pointHitsPlot(plot, x, y, z, margin, opts)`
return/test analytic bounds matching the tier table and prototype geometry:

| Tier | Shapes | Dimensions |
|---|---|---|
| `midi` | OBB (yaw-aligned) | width 6.5 × height 6 × depth 5u, base at `padHeight` |
| `mini` | cylinder | r 2.3 × 4.4u tall from `padHeight` |
| `mega` | OBB + 2 cylinders | sky-house 13 wide × 19 tall × 48 long centred at `padHeight + 52 + bobOffset` (+ driftX/Z/yaw offsets); mooring spire r 2.4 × 24u from pad; footing r 4.2 × 3.2u around pad level |

`pointHitsPlot` expands OBBs by the querying sphere margin (ship radius 1.2u)
and returns the hit shape (`flying-house`, `mooring-spire`, `hamlet-house`,
`vista-shrine`) or `null`.

## 2. Prototype scene

One deterministic scene on the shipping `world.js` valley using the grammar
live (final placements in `window.__structures.getState().placement`):

| Element | Placement | Grounding / orientation |
|---|---|---|
| Hamlet (5 houses, midi) | z ≈ 568.7–620.6, x ≈ 11.9–13.9, valley-right bank | `findHamlet` centre (12.7, 607.7); every plot `drop` 1.8–2.8u, `skirtDepth` 1.8–2.3u; pads flattened to `padHeight` with 5.8u radius + blended terrain, retaining skirt + stone rim, path at x ≈ 8–9.6 running 68u along z with door spurs; all doors face −x toward the path |
| Vista shrine (mini) | (75.67, 685.13), pad height 40.05u | `vistaScore = 1.00`; 4u pad + skirt; 4.6u base, roof/parasol + lantern + sky beam |
| Mooring plot (mega, explicit) | (−75.87, 538.24), pad height 48.35u | `vistaScore = 1.00`; 11u pad + skirt; 24u stone spire with gallery, outrigger lanterns, beacon beam; sky-house centre 100.3u (pad + 52u) |
| Flying sky-house | anchored over mooring | 48u long × 13u diameter envelope (40u envelope), 30×11×9u keel cabin; nose parallel to valley axis (+Z); 3 tethers to spire top; warm window/lantern glow + additive beacons + point light; slow motion: bob ±1.7u (~28.6s period), drift ±1.1/±0.9u (~57/70s), yaw sway ±0.035 rad (~90s) |
| Player ship (Kite scout) | (3.2, 8.0, 581) | scale 0.86, length 2.43u; free-fly WASD/Space/C, orbit drag/zoom; collision checked through `pointHitsPlot` with axis-slide blocking |
| Context | 12 parasol trees, 10 boulders | deterministic `world.rngFor` placement avoiding pads, path, river and ship start |

Scale hierarchy (instantly readable): **flying sky-house 48u ≫ hamlet house
6.5u (6u tall) > vista shrine 4.6u > player ship 2.43u**. The flying house is
≈20× the ship length and ≈8× the house height; the ship is clearly smaller
than even the shrine.

## 3. Measurements (headless Chromium, SwiftShader, 1280×800)

Measured via `scripts/smoke-structures.mjs` using `renderer.info.render` after
a paused deterministic render (`getState().drawCalls` / README updated below):

| View | Draw calls | Triangles |
|---|---|---|
| scale | 12 | 44,902 |
| hamlet / grounding / mooring / shrine | per-view values in smoke output | — |

Budget breakdown: terrain 22,600 tris (one mesh), static merged ground
(pads/skirts/houses/shrine/spire/trees/rocks) ≈10.3k tris, flying house
≈3.7k tris, ship ≈0.3k tris, paths/water/sky/tethers/low-overhead. Draw calls:
terrain, river, paths, static opaque, static glow, flying opaque, flying glow,
3 tethers, ship opaque, ship glow, sky = 12 (no shadow pass). Sky sphere is
shaded flat; glow is one additive vertex-coloured material shared by all glow
meshes.

## 4. Screenshots (`docs/art/openworld/`)

See the `structures-*.png` files produced by `smoke-structures.mjs --shots`:

- `structures-scale.png` — wide valley shot: sky-house (left, y≈100) on its
  mooring spire, 5-house hamlet + path (centre), vista shrine (right) and the
  player ship in the foreground; HUD reads scale + numbers.
- `structures-hamlet.png` — hamlet from the river/downhill side: houses on
  flattened pads with retaining skirts, path and door spurs, doors facing the
  path.
- `structures-grounding.png` — low close-up of two pads/skirts + path + doors.
- `structures-flying-house.png` — sky-house at altitude with tethers down to
  the 24u mooring spire, windows/lanterns/beacons.
- `structures-shrine.png` — vista shrine on its high shoulder pad.

## 5. Follow-ups for LD-052 integration

1. Pass `terrain2` directly as `world` to `evaluatePlot/findPlot/findHamlet`
   (adapter handles mapping); verify the assumed `corridorHalf = 9u` and
   `peakHeight` hero-peak proxy against the final terrain2 contract, especially
   `waterDistanceAt` semantics (distance past edge vs channel centre — the
   grammar's `minRiver` values are conservative either way).
2. Replace `structures.js` scatter with `planGroundSettlement()` + explicit
   `findPlot(..., "mega", {explicitMooring:true})` for sky-harbours; migrate
   bridges/ruins to the grammar or keep them as explicit landmarks.
3. Reuse `collisionBounds`/`pointHitsPlot` in `floorAt`/ship avoidance and test
   against the flying house's live bob/drift offsets; add shader/fog variants to
   the gouache material for the new big meshes, and stream the merged static
   chunk per cell instead of one local prototype patch.
4. Budget check on the shipping terrain: sky-house geometry should get a
   distance LOD (envelope + cabin merged levels) so far sky-harbours stay cheap;
   current prototype is 3.7k tris for the hero flying house.
5. Shrines need a beam distance fade; the prototype's beam is intentionally
   visible far away for the screenshot.
