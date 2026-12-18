# Lumen Drift — Open World v2 prototype (LD-046 / LD-051)

Standalone preview of the v2 terrain, flight envelope and camera. It lives
beside the shipping corridor game and does not import or modify `app.js`.
Everything is deterministic from `TERRAIN2_SEED = 20261218` (no `Math.random`).

## Open it

From the repo root, serve the checkout over HTTP (plain ES modules need a
server, not `file://`):

```bash
python3 -m http.server 8080
# open http://localhost:8080/experiments/world2/
```

Query options: `?quality=low|mid|high` (default `mid`), `?view=valley|summit|thermal`,
and `?paused=1` (boot idle; used by the headless test with `step`/`renderOnce`).
Keys `1` / `2` / `3` snap between those views.

Screenshots (1280×800, `docs/art/openworld/`):
`world-valley.png`, `world-summit.png`, `world-thermal.png`.

## Controls (same module as the shipping game)

Input comes from `apps/lumen-drift/controls.js`, so all three control paths
stay intact:

- **Desktop**: `W/S` throttle, `A/D` strafe, mouse drag or arrows look,
  `Space`/`C` climb/dive, `Shift` boost, `X` brake, `H` hover.
- **Gamepad**: left stick move, right stick look, RT boost, LT brake,
  A hover, RB climb, LB dive.
- **Touch**: left stick, drag right side to look, Boost/Brake/Hover buttons.

## Altitude bands (LD-044 vocabulary, playable)

| Band id | HUD label | LD-044 band | Height (u) | What changes |
|---|---|---|---|---|
| `valley` | Valley floor | ground | 0–25 | River/lake level; old corridor ceiling was 22.5u |
| `ridge` | Ridge air | rooftops | 25–90 | First big peaks and updraft bases |
| `alpine` | Alpine | high-valley | 90–150 | Ridge skimming; thermals reach full strength |
| `summit` | Summit | sky-harbour | 150–195 | Summit shoulders; flight ceiling 4×+ above old |
| `sky` | High sky | cloud-layer | 195–280 | Peaks pierce the layer; camera/fog widen |

`altitudeBandAt(y)` in `apps/lumen-drift/terrain2.js` exports these bands
(with `id`, `label`, `ld044`, `min`, `max`). `FLIGHT_CEILING = 280u`
(12.4× today's 22.5u cruise ceiling); the hero summit is 249.0u and the
scanned max is 261.1u, leaving ~19u of sky above the tallest sampled peak.

## Terrain v2 prototype (`apps/lumen-drift/terrain2.js`)

- Open 2D map, `WORLD_RADIUS = 1150` (~2300u across), not a z-corridor.
- Big mountains: hero summit **249.0u**, coarse scan max **261.1u**, versus
  today's corridor scan max 82.3u (landmark tips 93.7u, typical wall ~62u):
  **~4.0× typical corridor wall relief** and ~11× today's cruise ceiling.
  (A literal 4× of today's 93.7u landmark tip would be 375u, above the
  280u envelope; follow-up for LD-052 if the ceiling should rise further.)
- Four named 2D regions on diagonal bands (reusing `world.js` palette/ids):
  Mossy Valley, Crystal Highlands, Autumn Grove, Luminous Wetlands. The
  prototype blends each region's ground/palette colour into the mesh and
  shows the region name in the HUD; flying east/west at fixed z changes the
  leading region (verified all 4 along a 2D sweep, 4 transitions).
- Rivers + tributary carved as winding channels, 3 lake basins kept clear
  of hero peaks; all submerged centres/beds are unit-tested.
- CPU queries exported: `heightAt`, `normalAt`, `slopeAt`,
  `waterDistanceAt`, `regionAt`, `regionWeightsAt`, `isBuildable`,
  `thermalLiftAt`, `riverCenterX`, `tributaryCenterZ`, `heroPeaks`, `lakes`,
  `thermals`, `summit`, `altitudeBandAt`.
- Chunked/streamed rendering: 96u tiles generated from the seeded analytic
  heightfield around the ship, distance LOD rings (`≤192u / ≤384u / else`),
  outer stream radius grows 35% with altitude (`streamGrow = 0.35`).

### Measured rendering numbers (headless Chromium, SwiftShader, 1280×800, `low` profile)

Final run: `node scripts/test-world2-preview.mjs --quality low`.

| View | Tiles | Draw calls | Triangles | Altitude | Fog near–far | Camera far | Chase |
|---|---|---|---|---|---|---|---|
| valley | 67 | 81 | 7,574 | 15.2u (valley) | 130–519 | 3000 | 8.5u |
| summit | 120 | 134 | 11,336 | 274.0u (sky) | 374–1106 | 5149 | 15.8u |
| thermal | 85 | 97 | 7,656 | 123.3u (alpine) | 229–758 | 3874 | 11.5u |

Headless numbers were taken at `low` because the Pi shares software
rendering with other worktree jobs (`?quality=low`; `--quality low`). `mid`
is the default preview profile on desktop GPUs: radius 560 / segs 16-8-4;
`high`: radius 650 / segs 20-10-5. Stream radius grows 35% with altitude.

### Before/after (LD-051)

| | Shipping corridor (today) | v2 valley | v2 summit / sky |
|---|---|---|---|
| Ceiling | 22.5u | 280u | 280u |
| Terrain relief max | 82.3u scan (93.7u landmark) | summit 249u / scan 261u | reachable to 280u |
| Fog near–far | 58–205 (shader) | 130–519 (low) / 130–661 (mid) | 374–1106 (low) / 380–1120 (sky) |
| Camera far plane | 820u | 3000u | 5149u (low) / 5200u (sky) |
| Chase distance | 9.6u (`backBase`) | 8.5u | 15.8u + up to 4u speed lag |
| Speed | 23 u/s (35 boost) | 27 u/s (58 boost) | 27 u/s (58 boost) |

## Thermals (LD-051)

Two deterministically placed columns from `terrain.thermals`, rendered as
warm translucent cylinders with rising spiralling particles and HUD
`▲ THERMAL LIFT +N` feedback:

- **Summit Thermal** — radius 34u, base 122.7u, top 272u, strength 30 u/s².
  Headless 2s no-input test raised the ship **22.0u**.
- **Lake Valley Thermal** — radius 30u, base 81.3u, top 185u, strength
  26 u/s². Headless 2s no-input test raised the ship **19.1u**.

Climb test: holding `Space` from the valley reaches the 280u ceiling
(> 4× the old 22.5u ceiling), and from the 249u hero summit reaches 280u
(31u AGL) — summits are reachable.

## Debug hooks

`window.__world2`:

- `getStats()` — calls, triangles, tiles, settled, altitude/AGL, band,
  region, fog, camera far, chase distance, lift, speed, position, yaw/pitch,
  control source.
- `setView(name)` — `valley` | `summit` | `thermal`.
- `teleport(x, y, z)`, `streamUpdate(force)`, `settle()`.
- `setPaused(bool)`, `step(dt, count)`, `renderOnce()` — deterministic
  simulation/screenshot stepping without waiting on rAF.
- `controls` — the live `createControls` instance.

## Tests

```bash
node scripts/test-world.mjs
node scripts/test-terrain2.mjs
NODE_PATH=/home/ruivo/workspace/lumen-harness/node_modules \
  node scripts/test-world2-preview.mjs --quality low
```

The preview test boots the page headless, asserts zero console/page errors,
checks camera/fog/chase scaling valley → summit, both thermal columns lift
the ship, climbs past 4× the old ceiling to 280u off the valley and summit,
desktop keyboard + touch button + gamepad stub feed `controls.js`, all four
regions transition in 2D, and writes the three screenshots. It closes its
Chromium process on exit.

## Follow-ups for LD-052 (integration)

- Decide ceiling vs. relief: 280u keeps all current peaks reachable; raising
  the literal 4× landmark relief (≈375u) would need a higher envelope.
- Replace prototype primitive ship with shipping art, keep `controls.js`
  and the altitude-scale curve; reuse `terrain2.js` queries for flora /
  structures placement (already exported as the shared contract).
- Expand environmental set dressing (groundcover/structures) inside the
  region masks; river/lake margins already enforced by `isBuildable`.
- Profile `mid`/`high` on a real mid-range phone GPU (headless Pi numbers
  here are SwiftShader, not a device budget).
