# Lumen Drift — workstreams & parallel plan

Snapshot: commits `7e77114` (free-flight + world-space streaming) on `main`.
Game source: `apps/lumen-drift/` (`app.js` 2481 lines, `ecosystem.js` 1583 lines, `index.html`, `styles.css`).

This document turns the feedback into independent, mergeable workstreams. It is meant to be
pasted/referenced by separate threads or worktrees. Everyone should read the **Shared foundation**
and **Parallel rules** sections before starting.

---

## 1. What is actually wrong right now (root causes)

1. **Every ecosystem prop is random.**
   `ecosystem.js` spots props with `worldPos()` (random angle + random distance around the ship),
   then snaps only `y` to `terrainHeight`. There is no relation to river, slope, cliff face,
   biome, altitude, or other props.
   - Mushrooms, ferns, rocks, and fan plants spawn inside the river channel and on steep walls.
   - `placeVine()` adds `+4..9` above terrain with no support → floating vines.
   - Root arches spawn at arbitrary angles and often intersect ridges/river.
   - Species are uniformly mixed; nothing clusters, and props have no exclusion radius.
2. **Recycling makes the world unstable.**
   When a prop is farther than `RECYCLE_RANGE = 152`, it respawns on a random ring
   (`127..140` around the ship). The same place changes contents every time you turn around,
   density is uneven depending on heading, and `reset()` re-randomises (despite the header
   comment claiming deterministic restore).
3. **Terrain peaks are random obstacles in the flight lane.**
   `mountainHeight()` puts one peak per 36-unit `z` cell at `canyonCenter ± 4.5`, radius
   `7.5..12`, height `4.5..11.5`, while the river lane is only ~`±7..12` wide. Peaks can
   overlap the river (the shader only masks river colour with `noPeak`; the geometry still rises
   under it). The height formula is duplicated in GLSL (`app.js` ~286–308) and JS
   (`app.js` ~496–515 and `ecosystem.js` fallback ~125–158) and can drift.
4. **No world structure or guidance.**
   The valley is an infinite corridor with no landmarks, no persistent map, no way to tell
   where you are or where to go. Orbs spawn relative to current heading; there is no minimap,
   compass, route, or beacon.
5. **Content is thin and untextured.**
   Flora: 2 fan variants, 1 mushroom cluster, 1 root arch, 1 vine, 3 ground kinds (tuft/fern/rock),
   1 jelly. Sky creatures: 3 kinds (manta, jelly, pod skiff). Terrain/flora use vertex colours and
   procedural shader mottling — no painted texture detail, weather, or biome-specific sets.
6. **Monolithic files block parallel edits.**
   `app.js` owns terrain shader, ship, particles, visitors, audio, camera, input. `ecosystem.js`
   owns all plant geometry + placement. Parallel threads would collide unless new code goes into
   new modules behind small integration seams.

---

## 2. Shared foundation (do first, blocks everything else)

### WS-0 — World module + deterministic placement grid + build hash fix

**Goal:** one source of truth for world math and rules, used by both terrain rendering and prop
placement; deterministic seeded streaming.

**Create**
- `apps/lumen-drift/world.js` — pure ES module, **no THREE import** (so it can be tested in Node):
  - seeded RNG (`mulberry32`) and hash helpers (`hash2`, `hashCell`);
  - terrain queries matching the shader: `canyonCenter(z)`, `corridorHalf(z)`, `forkZone(z)`,
    `riverCenterAt(z)` / `riverDistance(x,z)`, `terrainHeight(x,z)`, `terrainNormal(x,z)`,
    `terrainSlope(x,z)`, `peakHeight(x,z)`, `landmarks(z)` (stub list for WS-1);
  - rule helpers: `biomeAt(x,z) -> id`, `inRiver(x,z,margin)`, `isValleyFloor(x,z)`,
    `isSteepSlope(x,z,max)`, `canPlaceGround(x,z,opts)`, `canPlaceTall/Overhead(...)`;
  - streaming helpers: `cellOf(x,z,size)`, `cellCenter`, `sectorPoints(sector, seed)`;
  - exported `DEFAULT_SEED` (e.g. `20261217`) and `TERRAIN` constants.
- `apps/lumen-drift/rng.js` (optional if small enough to keep in `world.js`): shared deterministic
  random helpers for props/visitors, replacing `Math.random()` in placement.

**Modify**
- `app.js`: import `world.js`; replace local `canyonCenter` / `corridorHalf` / `forkZone` /
  `mountainHeight` / `terrainHeightJS` with world queries (keep GLSL vertex shader expressions
  numerically identical; add a short comment in both places that they must match).
- `ecosystem.js`: accept `world` in config (fallback to current functions) and route
  `terrainHeight` / placement through it.
- `scripts/build.sh`: extend the content-hash pass to rewrite **relative JS→JS imports**
  (`./foo.js` → `./foo.js?v=<10-char hash>`) in addition to HTML asset URLs. Today only HTML is
  hashed, so every new JS module needs a manual hash bump (the `ecosystem.js?v=...` fix was
  exactly this bug). This prevents cache-bust regressions once multiple modules exist.

**Acceptance**
- `bash scripts/build.sh` succeeds; existing visuals unchanged at this stage.
- `node --check apps/lumen-drift/*.js`.
- Node test/smoke script can import `world.js` and assert terrain height / river queries at
  representative points; `reset()` produces the same seed-based layout twice.
- Headless Chromium smoke test (desktop + mobile) still has zero console errors and flight works.

**Do not:** change terrain look, prop counts, or gameplay in this workstream.

---

## 3. Parallel workstreams (after WS-0 lands)

Each workstream gets its own branch/worktree off the integration branch and touches the files
listed. "New file" tracks can run fully in parallel; the integration patch in `app.js` should be
3–10 lines per system.

| ID | Workstream | Owns (files) | Depends on | Can start |
|----|------------|--------------|------------|-----------|
| WS-1 | Terrain, mountains, boundaries, landmarks | `world.js` terrain fns, `app.js` terrain GLSL/uniforms | WS-0 | immediately after WS-0 |
| WS-2 | Ecosystem placement overhaul | `ecosystem.js`, optional `placement.js` | WS-0 | immediately after WS-0 |
| WS-3 | Flora variety + procedural textures | new `flora.js`, `ecosystem.js` species hooks, `app.js` terrain/texture detail | WS-0; coordinates with WS-2 | immediately after WS-0 |
| WS-4 | Buildings / structures / ruins | new `structures.js`, tiny `app.js` hook | WS-0; landmark anchors from WS-1 | after WS-1 anchors or with fallback anchors |
| WS-5 | Minimap + waypoint guidance HUD | new `minimap.js`, `index.html`, `styles.css`, tiny `app.js` hooks | WS-0 queries | immediately after WS-0 |
| WS-6 | Fauna + other ships/traffic | new `fauna.js`, new `ships.js` (or replace visitor section), tiny `app.js` hook | WS-0 | immediately after WS-0 |
| WS-7 | Gameplay loop / experience polish | new `gameplay.js` + HUD/CSS | WS-1, WS-5; coordinates with WS-6 | after WS-1/WS-5 |

### WS-1 — Terrain structure: boundaries, bigger mountains, landmarks

**Problem:** random peaks in the flight lane; no landmarks or guidance; valley has no macro shape.

**Do**
- Replace per-36-unit random peaks with deterministic **macro geography**:
  - high rim massifs / mountain ranges outside the corridor (e.g. 25–90 units tall beyond
    `hw + 8`, varied ridges) so the valley visibly has walls and a horizon silhouette;
  - a deterministic chain of **named landmark peaks** along `z` (every ~120–200 units: twin
    spires, saddle, giant mesa, river gap), placed *outside* the river lane and never overlapping
    a fork channel;
  - keep smaller inside-corridor peaks only if they are off the river (`riverDistance > 4`) and
    deterministic, with clear flyable gaps.
- Fix river/peak interaction at the height level (subtract river bed / suppress peaks within
  `riverDistance < 3.5`), not just in the fragment colour mask.
- Add subtle **guidance**: river as the primary spine, wider sky gaps at landmark saddles,
  optional updraft/wind-road hints later in WS-7. Boundaries should feel natural: high ridges
  rising sharply if you drift far laterally (soft corridor, no invisible wall teleporting).
- Expose `landmarks(z)` and `bigPeaks(x,z)` from `world.js` so minimap (WS-5) and structures
  (WS-4) can draw/place them.
- Check fog/view distance: landmarks need readable silhouettes (raise `camera.far` if needed,
  tune fog near/far without washing out the gouache look; keep it cheap on Pi/mobile).

**Acceptance**
- No random peak overlaps the main or forked river; deterministic from seed.
- Start view shows a clear landmark ahead; flight along river stays open; leaving corridor is
  naturally discouraged and visually legible.
- Node parity check between JS terrain queries and GLSL formula (sample several points).
- Perf: terrain still one draw call, no extra shader loops that blow up mobile frame cost.

### WS-2 — Ecosystem placement overhaul (fix the random scatter)

**Problem:** props everywhere; floating vines; props in river/on cliff faces; no clustering;
random recycling; reset not deterministic.

**Do**
- Delete/replace `worldPos()` ring placement with **sector/cell-based deterministic spawns** from
  `world.js`:
  - grid cells (e.g. 24×24 or 32×32); each cell hashed from `seed` decides counts/species/clusters;
  - activate cells in a radius around the ship, deactivate/recycle when far; no per-frame random
    teleports; layout is stable when you turn around/return.
  - props respawn using deterministic cell coordinates + a stable per-cell hash.
- Enforce placement rules:
  - river: no ground props where `inRiver(x,z, margin)` (reeds/lily pads allowed later explicitly);
  - slope: reject `terrainSlope > ~0.55` for mushrooms/ferns/trees; rocks allowed on slopes;
  - height: no props above/afloat unless supported; **remove floating vines** or anchor them to
    arches/cliff overhangs with a real anchor; root arches placed only across narrow side gaps
    or on flat ground spanning the corridor at fork saddles (nothing intersecting the river lane);
  - spacing: rejection sampling / Poisson minimum distance per species; keep a clear radius
    around spawn and around orbs/landmarks/structures;
  - clustering: mushrooms/fans/ferns in groves with a few outliers; `biomeAt` species weights.
- Deterministic `reset()` using seed; expose debug stats (counts per cell/species) optionally.
- Keep triangle/draw-call budget (≤ ~15k triangles, same instanced draws; if adding species, use
  instancing).

**Acceptance**
- At spawn, no prop blocks the river or floats; no mushrooms on cliffs; denser glades but with
  breathing room.
- Fly 30s forward, turn 180°, return: same groves in same places; no pop-in inside fog.
- `reset()` twice produces identical layout.
- Headless Chromium smoke: no console errors, heap stable over 15s.

### WS-3 — More flora species + textures

**Goal:** visual richness without abandoning the gouache look.

**Do**
- Add a species registry (name, geometry builder, biome weights, min/max scale, placement kind)
  so WS-2 can place them without knowing geometry.
- Add 6–10 new plant types with distinct silhouettes:
  - tall reed plumes / cattails along river banks (water-edge species);
  - broadleaf/wind-bent alien trees with layered canopies;
  - pulsing bulb-lantern plants / glow flowers;
  - crystal-like succulents and spiky rosettes on dry slopes;
  - shelf fungi on rocks and fallen logs;
  - hanging moss curtains / bioluminescent wisteria from arches or cliffs;
  - seed pods / floating dandelion puffs (drifting particles).
- Texture/detail pass:
  - add subtle procedural detail to terrain shader (paper grain, dry-brush strata, stronger
    pebble/erosion marks at close range) and/or CanvasTexture for props (bark rings, cap gills,
    leaf veins). Keep palette-reactive colours and fog.
  - optional wind sway in vertex shaders (time-based) for ferns, reeds, tree canopies;
  - colour variation per instance (already `initShades`) expanded to hue shifts per biome.
- Performance budget: instanced meshes, keep new triangles within ~+8–12k total and draw calls
  +≤4 for the species set (or merge into existing batches).

**Files:** new `apps/lumen-drift/flora.js` + `ecosystem.js` registry integration; terrain detail
in `app.js` shader. Coordinate with WS-2: WS-2 owns placement rules, WS-3 owns builders/species
metadata and can run against a small stub registry initially.

### WS-4 — Buildings / structures / ruins

**Goal:** a sense of other inhabitants and discoverable places; strong landmarks; also gives orbs
and ships destinations.

**Do**
- New `apps/lumen-drift/structures.js` exporting `createStructures(THREE, deps)` with
  `{ group, update, structures }`, gouache/ink-shell style matching the ship.
- Types (procedural, simple geometries; 3–4 initial):
  - **Beacon shrine / lighthouse:** tall lantern tower with pulsing light visible far away;
  - **Stilt pavilion / watch-hut** on riverbank (stilts + roof + glowing windows, dock);
  - **Bridge / aqueduct** spanning narrow river or fork channels;
  - **Ruined observatory / stone ring** on landmark peaks;
  - optional **landing pad / shrine** where delivering lights triggers bloom.
- Placement: deterministic anchors from `world.landmarks(z)` / river bends, never in flight lane
  or over river (except bridges); flatten/sink foundations into terrain; exclude props via
  WS-0 rule masks; lit windows use palette accent.
- Expose structure positions to minimap (WS-5) and fauna/ships (WS-6). Basic interaction hooks can
  be stubs (distance check, ping event) for WS-7 to use.
- Add collision/soft avoidance? At minimum, ship's soft terrain cushion won't hit buildings;
  either place buildings off the main lane or add simple radius lift/steer (coordinate with WS-7).

### WS-5 — Minimap + waypoint/compass guidance

**Goal:** let the player understand where they are, what's around, and where to go.

**Do**
- New `minimap.js` + minimal DOM/CSS:
  - top-right minimap canvas (circular or rounded square, ~140–180px, compact on mobile);
  - north-up or heading-up (pick one; heading-up / rotating is more game-like, north-up simpler);
  - draw: river centerline/fork zones (sampled from `world.js`), landmark peaks, structures,
    glowing orbs (accent dots), visitors/ships, player arrow + heading; optional altitude ring;
  - toggle button + `M` key; hide on intro; pause-safe; handle DPR/quality.
- Off-screen guidance: small edge arrows or a compass strip marking nearest 2 orbs / next
  landmark / shrine; subtle "follow the river" hint at start; waypoint marker in 3D (beacon
  sparkle) for nearest landmark.
- Hooks in `app.js`: pass `{ ship, yaw, orbs, visitors, structures, landmarks }` per frame (cheap,
  no per-frame allocations). Read-only access; don't change game loop internals besides one
  `minimap.update(...)` call and resize call.
- Start screen: tiny map legend/hint.

**Can run in parallel** with a mock provider before WS-1/4 land; interface accepts landmark and
structure arrays (empty allowed).

### WS-6 — Fauna + other ships/traffic

**Goal:** the valley feels alive; other pilots make it social.

**Do**
- Fauna: new `fauna.js` (ground/river animals) and extend sky visitors:
  - grazing herds in valley glades (snapping to terrain, slow wander, scatter when ship passes);
  - river fish schools / leaping fish with splash particles (ties to river path);
  - flocking birds or glider swarms (boid-ish, cheap, instanced);
  - insect/firefly clouds tied to moss areas (reuse glow point pattern).
- Other spaceships:
  - upgrade current pod skiff visitor into 2–3 ship classes (trader barge with cargo pods, patrol
    skiff with lights, racer with ribbon trail);
  - add route-following traffic along the river corridor: deterministic spawn per sector/side,
    fly along `riverCenterAt(z)` at altitude, bank and leave trail particles;
  - occasional head-on passing/whoosh (audio already has `playVisitorPass`) and maybe a rival racer
    to follow; keep density low enough for mood and CPU.
- Avoid terrain via `world.terrainHeight` and altitude clamps; recycle deterministically per
  sector like WS-2.
- Keep draw calls low (instancing/shared geometries), reuse existing `glowTexture`, palette
  reactive colours.

### WS-7 — Gameplay loop / experience polish (later)

**Suggested additions, in order of value:**
1. **Guided journey / landmark trail** — river + beacons + minimap waypoints; discovering each
   landmark reveals map area; reaching milestones triggers season bloom (palette + flora/weather).
2. **Wind currents / updrafts** — visible flowing ribbon particles along the valley; entering a
   current boosts speed / lifts ship; gives natural highways, guidance, and skill.
3. **Light variety & deliveries** — river wisps, sky sparks, shrine flames; deliver to shrines to
   light beacons/unlock map reveals; combo/streak feedback.
4. **Living seasons / weather** — palette change every 5 lights also swaps flora accents, particle
   type (petals/spores/rain/leaves), ambient soundscape.
5. **Radio / narrative chatter** — short HUD messages from passing ships or beacons as you pass
   landmarks (cheap, adds charm); optional discovery journal.
6. **Photo mode / postcard** — hide HUD, freeze/slow time, download PNG screenshot (`canvas.toBlob`);
   zero backend, fits the "stupid apps" vibe.
7. **Comfort & tuning** — camera zoom, reduced-motion toggle, mute persistence, quality toggle,
   mobile touch sensitivity; optional soft speed boost.
8. **Audio depth** — river proximity water layer, landmark gongs, ship flyby whoosh; keep WebAudio
   procedural (no assets).

Pick the top 2–3 for the first gameplay pass; don't bundle everything into one PR.

---

## 4. Parallel rules (avoid merge hell)

1. **Land WS-0 first.** No parallel track should duplicate terrain math or placement rules.
2. **Feature branches + integration branch.** Main auto-deploys via GitHub Pages. Either:
   - use a long-lived `lumen-drift` integration branch where workstreams merge and QAs together,
     and merge `lumen-drift -> main` at milestones; or
   - keep every branch independently releasable and merge to `main` one at a time (small PRs).
   Recommended: `lumen-drift` integration branch; PRs from track branches into it.
3. **New modules over edits to monoliths.** Every new system lives in its own file
   (`world.js`, `flora.js`, `structures.js`, `fauna.js`, `ships.js`, `minimap.js`, `gameplay.js`)
   exposing `createX(THREE, deps) -> { group, update, ... }`. `app.js` integration should be tiny
   (import + instantiate + `update` call + `scene.add`).
4. **File ownership table** (above) is authoritative. If two tracks must touch the same file
   (`ecosystem.js`: WS-2 + WS-3; `app.js`: WS-1 + hooks), sequence them or split first:
   - WS-2 owns placement; WS-3 adds species builders + registration only.
   - WS-1 owns terrain vertex/fragment shader; other tracks add separate lines/sections and merge
     after WS-1 if practical.
5. **Deterministic seed everywhere.** No `Math.random()` in placement, landmarks, structures,
   fauna scheduling, or reset paths; use `world`/seeded RNG. Visual/particle jitter can still use
   seeded streams per system.
6. **Cache-busting:** after extending `scripts/build.sh` in WS-0, no manual `?v=` bumps needed.
7. **Shared acceptance checks on every branch:**
   ```sh
   cd /home/ruivo/workspace/ruivo-apps
   node --check apps/lumen-drift/*.js
   bash scripts/build.sh
   # serve dist/ locally and run headless Chromium smoke test:
   #   load desktop 1280x800 + mobile 390x844, start, fly 15s,
   #   assert zero console errors, screenshot check, heap stable
   ```
   Keep the existing perf budget: adaptive resolution, terrain 1 draw call, ecosystem instanced.
8. **Define a simple `update(dt, time, state)` contract** for new modules; don't reach into
   private vars in `app.js`. If you need new shared state (e.g. landmark positions), add it to
   `world.js` return or a documented `state` object in WS-0.

---

## 5. Recommended kickoff order

1. **WS-0** (one thread): world.js + rules API + deterministic placement helpers + build hash fix.
2. In parallel after WS-0:
   - **WS-1** terrain/mountains/landmarks (fixes random peaks + provides landmarks),
   - **WS-2** ecosystem placement (fixes random scatter/floating props),
   - **WS-5** minimap/guidance (uses world queries; independent),
   - **WS-3** flora/textures (new species in `flora.js`),
   - **WS-6** fauna/ships (new modules).
3. Then **WS-4** structures (anchored to WS-1 landmarks) and **WS-7** gameplay loop (needs WS-1/5).
4. Merge to integration, verify together, then deploy to `main` at a stable milestone.

---

## 6. Quick prompts for threads

**WS-0**
> In `ruivo-apps` apps/lumen-drift, create `world.js` as the single source of truth for seeded world
> math/queries per docs/lumen-drift-workstreams.md WS-0; replace duplicated terrain helpers in
> app.js/ecosystem.js with it; extend scripts/build.sh to cache-bust JS→JS imports; keep visuals
> identical and add a Node smoke check. Acceptance per doc.

**WS-1**
> Using world.js from WS-0, replace random peaks with deterministic macro terrain, high rim
> mountains, and a landmark chain outside the river; fix river/peak overlap in height math; expose
> landmarks; tune fog so landmarks read; keep one terrain draw call and mobile perf. See
> docs/lumen-drift-workstreams.md WS-1.

**WS-2**
> Replace random worldPos/ring spawning in ecosystem.js with deterministic cell-based placement
> using world.js rules (river/slope/support/spacing/biome clusters), fix floating vines/arches and
> deterministic reset. See docs/lumen-drift-workstreams.md WS-2.

**WS-3**
> Create flora.js species registry and add 6–10 new alien plant types + procedural texture/detail
> pass within gouache style and instancing budget. See docs/lumen-drift-workstreams.md WS-3.

**WS-4**
> Create structures.js with 3–4 procedural gouache structures (beacon shrine, stilt pavilion,
> bridge, ruins), deterministically placed at river/landmark anchors, exposed to minimap. See
> docs/lumen-drift-workstreams.md WS-4.

**WS-5**
> Add minimap.js + canvas/CSS/HUD showing river, landmarks, orbs, ships, player heading; toggle
> key M; off-screen waypoint/compass guidance; read-only hooks in app.js. See
> docs/lumen-drift-workstreams.md WS-5.

**WS-6**
> Create fauna.js and ships.js: ground herds, river fish, flocks; 2–3 passing/ship classes with
> deterministic river routes and trails; coordinate with world.js and existing visitors. See
> docs/lumen-drift-workstreams.md WS-6.
