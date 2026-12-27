# KAGAMI 6.8 — Grounded

*Visual-correctness pass after the user spotted actors standing on buildings in
the 6.6 footage. Closes that class of bug everywhere, upgrades navigation and
ending/summary staging, and raises hub art quality.*

## 1. Actors only walk on painted floor

- New `STAGE_FLOORS` in `art.js` defines a walkable shape per battle stage:
  - **Vermilion Shrine**: main courtyard rect + raised inner dais (no roof,
    steps or side buildings).
  - **Vermilion Shrine boss**: sunken court ellipse.
  - **Bamboo Court**: long lower path + narrow upper path.
  - **Bamboo boss**: moon clearing ellipse.
  - **Sanctum**: central floor + north landing + south apron rects.
  - **Sanctum boss / hub / ending**: great mirror ellipse.
- `setStageFloor(bgId)` sets the active bounds on stage start, resume, hub and
  ending; `goTitle` restores the full-screen plate.
- `clampToStageFloor(bgId,x,y,r)` / `inStageFloor(...)` are used by:
  - player/enemy `clampFloor` (replaces the old rectangular clamp),
  - wave spawning (`spawnEnemy` snaps every spawn to the painted floor),
  - hub movement (ellipse clamp inside the mirror ring).
- Content wave spawns that sat on architecture were remapped inside the floor
  shapes: shrine chochin 79,151→140,126; 569,136→500,124; bamboo sumi
  579,215→566,215; sanctum kasa 108,248→124,248; chochin 579,165→518,176.
- QA now asserts **every wave spawn across all regions** passes
  `art.inStageFloor(region.bg, x, y, 8)`, all six stage shapes exist, boss
  floors are ellipses, and a roof point clamps back inside the floor.

## 2. Gate staging rework

- Reward gates redrawn as walk-in shrine portals: lapis/vermilion torii with
  upswept kasagi, shimenawa rope + shide, hanging lanterns with warm halos,
  stone plinths, a rising portal shaft with drifting motes, ground light pool
  and matching trigger ring, floating reward medallion, and a text-sized
  label plate (name + dual-boon sub-line).
- Near state brightens the ring/lanterns/medallion and shows the ENTER
  prompt; dwell progress is a partial dot ring.

## 3. Route map and hub

- **Map overlay** gets three tinted act bands (Shrine / Bamboo / Sanctum)
  with colored rules and headers behind the room nodes, making the 3-act
  route legible at a glance while keeping connectors/nodes on top.
- **Hub stations redrawn**: full torii descent gate with crest/lanterns/rope;
  ornate standing mirror with gold frame, moon reflection, glass sparkles;
  wooden arsenal rack displaying katana/tessen/odachi with current-blade
  highlight glow; seated white fox Kiku with red bib, bell, curled tail,
  floating ofuda and serene face.
- **Kiku portrait** rebuilt as a 64×64 hand-pixelled night-halo fox keeper
  (mask, ears, teal eyes, vermilion markings, haori collar and bell),
  replacing the flat vector mask; the old unused raster asset was removed.
- Title gets a living moon/lantern pulse and drifting mist wisps. Ending gets
  a layered mended-mirror moon disc behind the keeper.

## 4. Verification — QA 95/95, 0 console errors

- All 6.6/6.7 contracts still pass, plus the per-stage floor contract.
- `?noart` smoke clean; live smoke passes; footer `v6.8 · GROUNDED`,
  `ART_VERSION='68'`.

Artifacts: `kagami-6.8-features.png`, fresh `kagami4-*.png` (hub, gates,
ending, title, region/boss/action shots).

## 5. Still open

The remaining gap to a true 10 is content breadth and production value:
branching room graph with shop/trial/event rooms, larger patron boon pool
with rarity/duos, more enemy archetypes and room-specific waves, bespoke
boss animation keys, per-region tileset/prop layers, stereo 44.1 kHz adaptive
OST with stems, and gamepad/rebinding/accessibility. 6.8 fixes the visible
correctness and staging problems and keeps the build clean.
