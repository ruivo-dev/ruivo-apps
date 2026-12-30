# Judge 3 — World Building, Ecology, Exploration, Wonder & Scavengers Reign Authenticity

**Game:** Lumen Drift · **Live build:** https://apps.ruivo.dev/lumen-drift/ · **Version:** v0.40.0  
**Judge:** Judge 3 — world building, ecology, exploration, sense of wonder, environmental storytelling, audio, atmosphere, Scavengers Reign authenticity  
**Tested:** 27 Dec 2026 · daily seed `1F33118C` (`523440524`) · desktop 1440×900 · mobile 390×844 (DSO 2, touch) · `?debug=1`, `?day=`, `?cycle=off`, `?weather=clear\|drizzle\|rain\|storm`, `?stats=1`  
**Overall score:** **2.4 / 10** — *a narrow procedural corridor wearing a gouache palette, not a living alien world.*

---

## 1. Executive summary

Lumen Drift is not yet exploring a mysterious living alien planet. It is flying down an endless **14–24 unit-wide canyon** with a **22.5-unit ceiling**, watching the same green-and-rose slopes, the same flat glowing river stripe, the same low-poly arch, and the same five or six primitive plant shapes repeat through all four "regions." The live experience reads as an early WebGL tech demo with a pleasant palette, not as a shipped indie world that could sit beside *Scavengers Reign*.

The gap between the art-direction document and the live build is severe. `docs/art-direction.md` promises gouache shape language, warm ink, silhouette hierarchy and painted micro-detail; the live build delivers vertex-coloured primitives, near-total absence of item detail, untextured box/cylinder buildings, no cast shadows, white-clipped bloom, and a shader-drawn "river." The existing world-building prototypes (`terrain2.js`, `placement2.js`, `explore2.js`) explicitly say they are **not imported by the shipping game**.

What actually works: flight is smooth and controllable; the deterministic river/terrain math streams without seams; night stars and a ringed planet give two or three genuinely nice frames; the desktop minimap is readable; collecting a light and lighting a shrine produce clear toasts and chimes; weather/day/night query parameters do function. None of these reach the bar of a 9.5–10 world.

Most damaging, the **core exploration loop is partly broken by world placement**:

- In a live sample at `z≈720`, **only 1 of 16 light orbs was inside the flyable canyon** (15 outside the walls or above the ceiling). On a fresh start, **3 of 16** were in bounds. `placeOrb()` (`app.js:2238`) scatters up to 125 units sideways while `keepInValley()` (`app.js:3882`) clamps the ship to `corridorHalf + 1`.
- **Beacons sit outside the reachable corridor.** Observed Beacon Shrine at `x=-16.0, z=130.8` while the ship limit at that z is `x≈10.3` from the canyon center. Delivery happens through a 42-unit drive-by ping; the player never reaches or sees the shrine they are supposedly lighting (`gameplay.js` delivery via `structures` ping).
- **Field notes are eight generic lines hashed by ID** (`app.js:3331-3345`), not place-specific lore. In the live session the Hangar summary showed **0 field notes after 20 discoveries**, and the meta snapshot's `fragments` array was empty (`counters.landmarks=7`, `structures=10`).
- **Postcards are black rectangles**, awarded automatically for entering a region (`meta.js:172`, Hangar → Postcards screenshot). There is no atlas, codex, secret, scan, or journal entry screen.
- **Audio is a thin bass drone.** A 24-second tap of the live master bus measured **RMS −37.1 dBFS, peak −24.7 dBFS**; **93.7% of spectral energy is below 300 Hz**, only **0.8% is above 1 kHz**. Rain and storm are completely silent.

If the goal is *Scavengers Reign*, the fix is not more tinting and another HUD card. It is a ground-up move to an **open, authored, hand-painted 2.5D world** with real biome identity, megastructure-scale landmarks, ecological behaviour, environmental stories, and a layered soundscape. The good news: the repo already contains contracts for much of the open-world math (`terrain2.js`, `placement2.js`, `explore2.js`) that can be integrated instead of invented from zero.

---

## 2. Score table

| # | Area | Score | One-line verdict |
|---|---|---:|---|
| 1 | World scale & layout | **2.5** / 10 | A 20-unit-wide endless corridor with a 22.5-unit ceiling, not an open valley. |
| 2 | Region / biome identity & transitions | **2.0** / 10 | Four names, one place: palette tint over identical geology and flora; gates invisible. |
| 3 | Ecosystem believability | **2.5** / 10 | Good placement-rule skeleton, but live flora/fauna are tiny primitives with no ecological interaction. |
| 4 | Landmark placement & navigational composition | **2.5** / 10 | Three generic hill types every 180 u and four primitive building types, several unreachable. |
| 5 | Discovery & secrets / field notes / lore | **2.0** / 10 | Discovery = proximity toast; eight hashed aphorisms; no atlas, secrets or real postcards. |
| 6 | Environmental storytelling & ruins | **1.5** / 10 | Box-and-cylinder buildings with no history, decay, symbols or overgrowth. |
| 7 | Sense of wonder / awe moments | **2.5** / 10 | Two nice night/arch frames cannot carry a washed-out, repetitive daytime world. |
| 8 | Scavengers Reign tone / authenticity | **1.5** / 10 | Gamified glass HUD + low-poly tech-demo look; the opposite of quiet, hand-drawn alien naturalism. |
| 9 | Audio design & music | **3.0** / 10 | Technically complete graph, but measured as a near-static sub-300 Hz drone with no weather/region score. |
| 10 | Weather, day/night, seasonal states | **3.0** / 10 | Params and timers work; visually weather is thin rain lines + tint; seasons are palette swaps. |
| 11 | Minimap / compass / guidance as world experience | **4.0** / 10 | Best area: readable desktop radar, but it is a local radar, not a map; mobile layout collides. |
| 12 | Replay / return motivation in the living world | **2.0** / 10 | The world does not visibly live or change between visits beyond a tint and a weather timer. |

**Average: 2.42 / 10.** Highest: minimap (4.0). Lowest: environmental storytelling and Scavengers Reign authenticity (1.5).

---

## 3. Prioritized top 10

| Rank | Priority | Change | Areas moved | Headline acceptance |
|---:|---|---|---|---|
| 1 | **P0** | **Replace the corridor with a real open world**: ~2.3 km playable footprint, ceiling ≥280 u, 360° flight, natural soft boundaries, lakes/tributaries/hero peaks (integrate/validate `terrain2.js`). | 1, 2, 4, 7, 12 | Fly 300 u+ laterally and climb 150 u+; zero auto-yaw at walls; 0 unreachable orbs/shrines across 50 seeds. |
| 2 | **P0** | **Rebuild the art pipeline and every visible hero asset** in a hand-painted 2.5D/cutout or richly painted GLB style; forbid untextured primitive hero assets. | 2, 3, 4, 6, 7, 8 | Blind art review vs. painted sci-fi plates ≥8/10; ≥12 flora and ≥6 fauna silhouettes per region; zero bare boxes/cylinders in hero shots. |
| 3 | **P0** | **Fix rendering/exposure and paint the terrain**: remove white clipping, cap bloom, tone-map, add cast/contact shadows, texture the ground, kill the "spiderweb" vein lines, build a real river mesh. | 1, 2, 7, 8 | Midday clipped-white pixels <3%; ship/terrain readable in every biome; ≥0.85 render scale on desktop high tier. |
| 4 | **P0** | **Make four authored biomes** with distinct geology, hydrology, climate, flora, fauna, sky, audio and landmark kits; stage transitions as visible gate wonders. | 2, 4, 7, 10 | 5 blind viewers classify ≥90% of unlabelled region screenshots; gate visible from 80 u; every region has endemic species + 1 unique wonder. |
| 5 | **P0** | **Repair the exploration loop and ship the atlas/journal**: reachable orbs/shrines, destinations worth reaching, real named lore, `explore2.js` atlas, vista/hidden/vertical entries, real captured postcards. | 5, 11, 12 | ≥95% objects reachable; every discovery has a unique name + 50–90 word lore entry; 48–64 atlas entries; postcards contain real frames. |
| 6 | **P0** | **Author 12–16 Wonders and a ruin kit**: megafauna skeletons, sky-leviathans, fungal cathedrals, drowned observatories, rib-vault gates; 3-beat story per ruin; placed on reachable level plots (`placement2.js`). | 4, 6, 7 | A distinct landmark is visible at all times on the main route; 8/10 players navigate landmark-to-landmark without minimap; 0 unreachable structures. |
| 7 | **P0** | **Overhaul audio**: region/day/night/weather beds, adaptive score, engine/boost/rain/thunder/fauna/shrine/UI layers, positional mixes, balanced master. | 9, 10, 12 | −16 LUFS integrated, peaks <−1 dBFS; storm energy above 1 kHz ≥15%; 4 distinct region beds; 8/10 playtesters call audio "alive". |
| 8 | **P0** | **Make weather, day/night and seasons real**: clouds, lightning + thunder, wet surfaces, puddles, splashes, wind-bent flora, layered palettes, species swaps. | 7, 10, 12 | 4 day phases × 4 weather states are unmistakably different in screenshots and audio; seasons alter ≥25% of visible flora/fauna set. |
| 9 | **P0** | **Recast intro, HUD and mobile layout** as a quiet naturalist-expedition interface; remove leaderboard/meta copy from the world layer; fix 390×844 collisions. | 8, 11 | Intro fits 1440×900 and 390×844 with no clipping/scroll; mobile top bar right edge ≤390; HUD ≤12% of screen; 0 overlapping HUD/touch controls. |
| 10 | **P1** | **Turn the world into a living system with a return loop**: seasonal restoration arcs, migrations, daily ecological events, specimen journal, photo postcards, regional bloom state that persists visibly. | 3, 5, 7, 10, 12 | Returning on 3 different days produces ≥3 visibly different world states; restoring a region changes ≥3 asset layers; each region has ≥3 multi-step restoration beats. |

---

## 4. Method and live evidence

I played the live deployment in a real Chrome tab at 1440×900, plus a second 390×844 touch viewport, with `?debug=1&cycle=off&day=…&weather=…` for reproducible state captures and `?stats=1` for renderer counters. I flew with held `W` (3.5 s reached 21.7 u/s at z≈−59), hovered, used photo mode (`P`), hangar (`I`), map (`M`), audio controls, and the debug teleport to reach regions and landmarks after normal flight could not cover 2+ km inside the time box. I collected and delivered one light with the live loop and captured the toasts. I also read the relevant shipping source and the unshipped `terrain2.js` / `placement2.js` / `explore2.js` prototypes. I did not modify game code, saves, backlog, or version files.

| Evidence | Observed result | Screenshot / source |
|---|---|---|
| Desktop intro, 1440×900 | Intro card covers the art; footer/What's-new text clipped at fold; "Gouache valley experiment" + leaderboard framing | [judge3-01-intro.png](judge3-01-intro.png) |
| Flight start | Auto-flight at ceiling ~20.7; white bloom core; shader river; spiderweb contour/vein overlays | [judge3-02-start.png](judge3-02-start.png) |
| Four region teleports (z=170, 470, 720, 960) | Same canyon/geology/assets/palette family; only subtle tint and region label change | [03](judge3-03-region-mossy-valley.png), [04](judge3-04-region-luminous-wetlands.png), [05](judge3-05-region-autumn-grove.png), [06](judge3-06-region-crystal-highlands.png) |
| Boundary at z=113 (Crystal→Moss), viewed from z=92 looking north | No readable gate/threshold; HUD says Crystal Highlands while terrain already blends | [judge3-07-landmark-gate-arch.png](judge3-07-landmark-gate-arch.png) |
| Stilt Pavilion, photo mode | Platform on sticks, flat box hut, cone lamps, blocky polygonal parasol; no cast shadows | [judge3-08-structure-stilt-pavilion-photo.png](judge3-08-structure-stilt-pavilion-photo.png) |
| River Span, photo mode | Blocky three-arch beige bridge; flat river stripe; blown sky/peaks | [judge3-09-photo-river-span.png](judge3-09-photo-river-span.png) |
| Night at Wetlands | Best-looking frame: stars, arch silhouette; but flora goes pale neon and river/ship still blow out | [judge3-10-night.png](judge3-10-night.png) |
| Storm at Wetlands, same camera | Almost identical to clear afternoon; thin rain lines only; no dark clouds/lightning/wetness | [judge3-11-storm.png](judge3-11-storm.png) |
| `?debug=1&cycle=off&day=0.62&weather=rain&stats=1` | Confirms `cycle:false`, pinned day, rain/gloom state, FPS 60, 81 calls, 137k tris, pixel ratio had dropped to 0.60 | [judge3-12-weather-rain-stats.png](judge3-12-weather-rain-stats.png) |
| Mobile 390×844 intro | Panel fills screen; top bar overflows right; "All apps" clipped | [judge3-13-mobile-intro.png](judge3-13-mobile-intro.png) |
| Mobile 390×844 gameplay | `.back` x=335 w=91 → right=425 > 390; "CRYSTAL HIG…" truncated; hint bar overlaps stick/buttons; HUD crowds upper half | [judge3-14-mobile-gameplay.png](judge3-14-mobile-gameplay.png) |
| Hangar → Postcards | Four black rectangles with auto-awarded "Postcard from …"; no images | [judge3-15-hangar-postcards.png](judge3-15-hangar-postcards.png) |
| Collect + deliver live loop | Collected orb at x≈−1.8 z≈492; flew in to Beacon Shrine; toast "Beacon Shrine lit · +1 lights · map revealed"; progress 1/3; Hangar still showed **0 field notes** | [judge3-16-delivery-shrine-toast.png](judge3-16-delivery-shrine-toast.png), [judge3-17-collect-light.png](judge3-17-collect-light.png) |
| Hangar defaults | Six swatch cards, no ship view; stats include 0 field notes after discoveries | [judge3-18-hangar-skins.png](judge3-18-hangar-skins.png) |
| Minimap/compass crop | Radar-style circular map readable on desktop; compass strip minimal | [judge3-19-minimap-compass-crop.png](judge3-19-minimap-compass-crop.png) |
| Orb reachability samples | z≈720: 1/16 orbs within corridor; fresh start: 3/16; `placeOrb` spread 125 u vs corridor limit ~9–12 u | `app.js:2238-2255`, `app.js:3882-3899`, `world.js:87-90` |
| Structure reachability | Beacon at x=−16.0,z=130.8 vs limit 10.3; same pattern at z≈470 (beacon x≈25) | `structures.js:89-96`, live `structures` query |
| Audio measurement | 24.06 s live tap: RMS −37.1 dBFS, peak −24.7 dBFS; band energy 43.4% 20–120 Hz / 50.3% 120–300 Hz / 5.5% 300–1k / 0.7% 1–4k / 0.1% 4–12k; peaks 75.4, 107.7, 150.7, 172.3 Hz | `app.js:2946-3270` + headless WebAudio tap |
| Unshipped open-world prototypes | `terrain2.js` header: "the shipping game does not import it yet"; `explore2.js` atlas not imported by `app.js` | `terrain2.js:1-35`, `explore2.js:1-40`, `app.js:1-24` |

**Limitation:** audio was measured with a WebAudio tap and code reading, not by ear in a treated room. The tap measures the actual live master bus, so the spectral/loudness conclusions are sound; timbre judgements come from the graph (triangle wave drone through a 480 Hz low-pass, random sine pings). The shared browser profile had prior progress ("Journey restored · 2 shrines lit"); all region/landmark/orb tests were still run live and did not depend on that save except the persisted HUD counters.

---

## 5. Area-by-area findings

### 5.1 World scale & layout — **2.5 / 10**

**What works**
- Flight has hover, brake, reverse, strafe, boost and climb/dive; within the corridor it is smooth and the chase camera holds a usable framing.
- Terrain height, river centerline, fork channels and region bands are deterministic; streamed tiles share the same math as CPU placement, so there are no seams or popping at tile boundaries.
- Fog, speed lines and the minimal camera lag give a basic sense of forward motion; `?stats=1` reported 60 fps at 81 draw calls / 137k triangles before quality degradation.
- Celestial dressing (pale sun, ringed planet, second moon, stars at night) is a good instinct.

**What fails**
- **The "open valley" is a corridor.** `corridorHalf(z)` ranges from 7.0 to ~11.8 u (`world.js:87-90`); `keepInValley` clamps the ship to `corridorHalf + 1.0` and actively rotates yaw back along the valley (`app.js:3882-3899`). `FLIGHT.ceiling = 22.5` (`app.js:113`) while landmarks are 30–64 u and rim ridges rise 62 u above the floor (`world.js` terrain math). You cannot fly over or around a landmark and cannot climb high enough to see more than a narrow slice of the world.
- **No geographic destination.** The world is an infinite z-strip: every ~180 u has one side-bumped hill, every ~1080 u the palette sine repeats. There are no basins, plateaus, lakes, islands, caves, passes, switchbacks, waterfalls, or horizon landmarks with real depth. Teleporting to z=170, 470, 720 and 960 produces essentially the same V-shaped screenshot.
- **No physical water or terrain objects.** The river is a fragment-shader colour band (`app.js:690-700`), not a mesh: no surface, depth, shoreline, foam, reflections, flow direction, or collision. Terrain is a coarse displaced grid with shader stripes rather than sculpted geology; ground cover is sparse.
- **No scale hierarchy.** The ceiling puts the camera below the top of the greatest "landmarks"; large arches are only 2–3× the ship; every arch spans the full corridor and dominates the frame. There is no megafauna, no 20–60 u flora, no 40 u architecture to make the ship feel small.
- **Camera framing rarely gives a vista.** Auto-altitude keeps set-pieces centred; there are almost no composed long views, no summit reveal, no sense of "I want to fly toward that."

**Changes that would earn 9.5–10**
1. Ship the open-world terrain contract already prototyped in `terrain2.js`: ~2300 u footprint (`WORLD_RADIUS 1150`), 9 hero peaks up to ~198 u, 3 lakes, tributaries, thermals/updrafts and flight ceiling 280 u (`terrain2.js:27-35`). Until validated in the live renderer, treat the prototype as unshipped.
2. Remove `keepInValley`'s auto-yaw/teleport clamp. Replace it with natural boundaries: high-altitude cold/fuel pressure, storm walls, cliff updrafts, and a soft world edge; allow free 360° flight and hovering anywhere.
3. Build a real river/lake system with a separate water shader (depth-based colour, animated normal/foam, reflections, shoreline wet mask), volumetric waterfall and spring sources, and terrain sculpted around them. Water should be the navigation spine, not a single strip.
4. Add vertical route design and layered biomes: valley floor (`0–25 u`), canopy (`25–90 u`), ridge (`90–150 u`), summit (`150–195 u`), high sky (`195–280 u`), each with different flora, updrafts, weather and landmarks, as `terrain2.js` `ALTITUDE_BANDS` already describes.
5. Use two scale anchors in every view: a 20–60 u flora/ruin/megafauna silhouette and many 0.5–3 u micro-details at ground level. Ensure at least one long sightline to a 150 u+ hero peak for most of the map.
6. Acceptance: 50-seed automated sample shows ≥95% of spawned orbs, shrines and landmarks lie inside the flyable volume and can be reached by a scripted flight; a player can climb above 150 u within 60 s and fly 300 u laterally; three unscripted 10-minute flights each yield ≥3 distinct vistas.

---

### 5.2 Region / biome identity & transitions — **2.0 / 10**

**What works**
- Four named regions exist with distinct *intended* hues (Mossy Valley sage, Crystal Highlands mauve, Autumn Grove ochre, Luminous Wetlands teal) and the tint math blends continuously (`world.js:280-322`).
- The minimap paints region bands and the HUD chip names the region; the terrain shader includes a couple of region-gate lines.
- Gate lines / boundary bisection are implemented deterministically.

**What fails**
- **All four live regions look the same.** Compare [Mossy Valley](judge3-03-region-mossy-valley.png), [Luminous Wetlands](judge3-04-region-luminous-wetlands.png), [Autumn Grove](judge3-05-region-autumn-grove.png) and [Crystal Highlands](judge3-06-region-crystal-highlands.png): identical V-canyon, identical green floor and rose slopes, identical river stripe, identical root arches, same fan/mushroom/parasol set. "Crystal Highlands" has no crystals, no rock geometry, no alpine sky; "Luminous Wetlands" has no wetland pools, reeds-dominant marsh or floating islands; "Autumn Grove" is not autumnal; "Mossy Valley" is not especially mossy.
- **Identity is a tint multiplier** (`REGION_TINTS`) plus a faint shader term (`app.js:624-652`). There is no difference in terrain heightfield, hydrology, climate, sky, particle palette, flora species mix, fauna mix or audio.
- **No readable transition.** The seed's Crystal→Moss boundary is at `z≈113`. Viewed from 20 u away in [judge3-07](judge3-07-landmark-gate-arch.png), no gate, arch, colour shift, sound cue or camera beat marks the crossing. The HUD name changes after the fact. Because region weights are overlapping sine cubes (`REGION_FREQ 0.0058`, `world.js:283-305`), mixed weights (e.g. 0.51 vs 0.45) produce mushy 100+ u crossfades with no authored transition moment.
- **Season palettes are also global tints**: four `PALETTES` (`app.js:141-150`) interpolate the same colour set; no foliage life-cycle, no weather coupling, no species change.

**Changes that would earn 9.5–10**
1. Re-found the four regions as authored biome sheets, each with its own terrain generator, water story, sky/weather weighting, flora/fauna roster, audio bed, landmark kit and UI art. For example:
   - **Mossy Valley:** terraced fern ravine, giant ribbed parasol trees 15–30 u, mist pockets, slow glowing river, mossy ribs and hanging seed-cradles.
   - **Crystal Highlands:** fractured mauve plateaus and crystal pillars, cold clear sky, geode fields with internal light, wind-carved spires, sparse lichen and reflective pools.
   - **Autumn Grove:** copper fungal forest, amber/ochre canopy 20–40 u, drifting seed fluff, fallen spore-cups, warm low sun, towering bracket-fungus shelves.
   - **Luminous Wetlands:** braided lagoon/marsh archipelago, dark teal water, floating lily pads, mangrove-like buttress roots, sky-jelly rookeries, bioluminescent tide.
2. Author explicit transitions: a 100–150 u hybrid border zone, plus **three landmark gates per boundary** (root bridge, rib arch, crystal headland, tide gate) placed across the river, visible from 80 u, with a short audio sting and HUD line that feels like entering a country, not switching a tint.
3. Guarantee endemism: ≥12 region-specific flora silhouettes and ≥6 region-specific fauna per region, plus at least one unique Wonder visible within 30 s of entry.
4. Make region identity survive night, rain and all seasons: test unlabelled screenshots across 4 day phases × 4 weathers and require classification.
5. Acceptance: 5 blind viewers classify ≥90% of unlabelled screenshots (n≥40); pixel/colour histogram separability between biomes exceeds an agreed threshold; each boundary gate is visible from 80 u; an audio-bus check shows 8 distinct sound layers across 4 region beds.

---

### 5.3 Ecosystem believability — **2.5 / 10**

**What works**
- The code skeleton is sensible: cell-based deterministic placement with biome rules (`ecosystem.js:1172-1430`), a flora registry with water-edge reeds, broadleaf trees, lantern clusters, dry-slope rosettes, shelf fungus, wisteria, seed puffs (`flora.js:470-600`), plus hero parasol tree/sapling/tuft (`heroes.js`).
- Fauna placement respects environment: grazers in glades, fish constrained by `riverDistance`, leaping fish, bird flocks, fireflies (`fauna.js:590-780`). Observed live counts at z=170: 28 grazers, 132 fish, 64 birds, 15 fireflies, 12 mushrooms, 11 trees, 16 lantern clusters.
- There is motion: grazers hop/scatter when the ship passes low, fish circle/leap, birds wheel, jellies pulse, flora sways.

**What fails**
- **Live rendering flattens every creature to an unreadable primitive.** At [judge3-17](judge3-17-collect-light.png) grazers read as beige tables or tiny llamas; fish are pale-blue paper triangles strung through the river; birds are tan arrowheads; mushrooms are flat parasol discs; jellies are tiny blue/purple bells; trees are stacked plates. At gameplay speed the player cannot name, count or care about them.
- **No ecology — only placement filters.** Nothing eats, pollinates, parasitizes, decomposes, builds, migrates, breeds, dies, or alters terrain. No creature interacts with another species; no plant changes with time, weather, player presence or season; no tracks, nests, burrows, seed dispersal, grazing patches, skeletons or scat. The eight lantern recipes merely pulse with the palette.
- **Sparse and repetitive.** Across 162 active ecosystem cells we observed 2 jellies, 4–6 parasol trees, 6–12 mushrooms, 5–9 roots, etc. In a 10 s forward flight the eye sees perhaps 5 distinct shapes repeated, dominated by arches and fans; there is almost no ambient ground-life carpet, no macro-fungi, no epiphyte load, no canopy life.
- **Species are not visually distinct between biomes.** The same parasol tree, fan, arch, reeds and rosettes appear in every region at similar sizes and spacing; region weights in `flora.js` are mild multipliers, not species replacement.
- **Ecosystem does not respond to weather/day**: no closing flowers at night, no rain blooms, no wind-bent grass, no night-active species, no dawn spore release.

**Changes that would earn 9.5–10**
1. Build a real food web per region and encode it as an ecology matrix: ≥12 flora species + ≥6 fauna species per region, each with a niche (canopy builder, filter feeder, pollinator, grazer, scavenger, ambush predator, decomposer, drifting aerial). At least 3 cross-species dependencies visible in play per region.
2. Replace static instanced primitives with high-craft 2.5D cutout animation or painted GLB rigs: parallax-layered leaves, breathing caps, tendrils, blinking eyes, articulated grazer legs/necks, fish bodies with fins/tails, wing membranes with visible beats, jelly tentacles. Every fauna needs idle, travel, feed and flee states; at least two have curiosity/approach behaviours toward the ship.
3. Make flora reactive agents with 3+ states: open/closed by day-night; bloom during rain; eject spore bursts on approach; turn toward light; droop after storm; seasonal decay/regrowth; trellis growth on ruins. Add micro-fauna trails, grazing cropped patches, pollinator clouds, plant-insect-fish chains.
4. Add ground-level density layers: moss mats, pebbles, bones, fallen caps, roots, puddles, flower carpets, fungal shelves, detritus; each 10 s frame should have at least 15 distinct living silhouettes and 3 scales of detail (0.3–1 u, 1.5–4 u, 6–30 u).
5. Give each region an endemic roster and a flagship species with behaviour (e.g. Mossy Valley giant sporeback grazers that crop glowing grass and leave luminous trails; Wetland sky-jellies that rise at dusk; Crystal skitterers that refract light; Autumn seed-herders that carry spore balls).
6. Acceptance: automated 10 s flight clip has ≥15 distinct silhouettes and ≥3 recognizable behaviours; behaviour audit shows every fauna has ≥2 visible states and ≥1 interspecies interaction; 0 floating/clipping fauna over 50 sampled frames; blind viewers can name ≥3 species from memory after one minute.

---

### 5.4 Landmark placement & navigational composition — **2.5 / 10**

**What works**
- Landmarks alternate sides every 180 u (`world.js:98-134`); peaks have beacon sparkles and the minimap guides to the next one.
- Structures stream around the ship, avoid spawn and (some) roads; River Span bridges the canyon with clear open arches you can fly under (`judge3-09`).
- A proximity gong plays near landmarks; discovery adds a burst.

**What fails**
- **Landmarks are terrain bumps, not landmarks.** Only three kinds — spire, massif, mesa — built by one Gaussian-like height function, rendered as smooth brown cones/pyramids with the same ring-line shader (see giant tan cone in [judge3-03](judge3-03-region-mossy-valley.png), [judge3-07](judge3-07-landmark-gate-arch.png)). Names are literally "Spire / Massif / Mesa" in gameplay and minimap (`gameplay.js`, `minimap.js:51`). Nothing about them invites a story, a photo, or a route choice.
- **Impossible scale and placement.** With a 22.5 u ceiling, 40–64 u peaks are always above the ship; they are scenery bumps beyond the corridor, not destinations. Every 180 u placement is independent of region or composition, so skylines repeat.
- **Buildings are rote primitives.** Four types (`structures.js:89-94`): Beacon Shrine (stacked tan boxes with a lantern roof, looks like a harbour lighthouse), Stilt Pavilion (sticks + flat platform + box hut + hanging cone lamps; [judge3-08](judge3-08-structure-stilt-pavilion-photo.png)), River Span (beige block arcade; [judge3-09](judge3-09-photo-river-span.png)), Ruined Observatory (unseen at close range in this run; built from same box/cylinder/cone primitives, `structures.js:989`). None has carved detail, ornament, material variety, overgrowth or patina.
- **Beacons are unreachable during normal flight** (e.g. offset 18.8 u vs 10.3 u limit); delivery is a drive-by radius check, not a visit. A shrine you "light" is usually behind or outside your frame (`judge3-16` shows +1 light toast with the shrine off-screen left).
- **Hierarchy collapse:** giant root arches (cosmetic) are bigger and more eye-catching than "landmarks" and appear every ~40–80 u, so the intended hero layer is drowned by procedural mid props. This directly violates `docs/art-direction.md` §3 ("one hero mass, a handful of mids, a field of ambient").

**Changes that would earn 9.5–10**
1. Author 12–16 **Wonders** (4 per region) with unique silhouettes, readable black-filled at 64 px, scaled 25–80 u so they dwarf a 16 u ship, placed by `placement2.js` `vistaScore`/`findPlot` rules on reachable, flat-ish pads with approach sightlines. Candidate set: a beached sky-leviathan ribcage over the river; a floating houseflock roost tethered to a summit; a drowned brass observatory with a still-turning orrery; a giant luminous parasol tree whose seeds drift for 200 u; a crystal geode arch with interior glow; a terraced fungal amphitheatre; a waterfall-carved titan skull; a ring of standing rib-monoliths.
2. Enforce explicit landmark spacing/pacing: one major skyline wonder visible from every point on the river corridor; no repeat within 400 u; per-region landmark species, not universal terrain bumps. Remove or greatly thin cosmetic root arches so the hierarchy is Wonder > landmark > structure > ecology > ambient.
3. Make every structure a destination: reachable by flight and/or hover-dock; entrance readable; delivery only when within ~8 u line of sight or after a deliberate hover/scan. Foundation skirts flatten terrain; orientation faces river/approach; overgrowth and seasonal state.
4. Give each landmark a name, a 3-beat optional story, a photo vantage, a unique chime motif and a map illustration. Add navigational composition: gates at bends, landmark pairings that frame the sun/planet, a "postcard vantage" that lines up river + wonder + celestial body.
5. Acceptance: 100% of landmarks and 100% of delivery shrines lie within the reachable volume; a 15-minute flight passes ≥12 distinct Wonders; a player can navigate 3 landmark hops with the minimap hidden; screenshot audit finds no reused major silhouette within 300 u; every Wonder has a unique name/lore/audio cue.

---

### 5.5 Discovery & secrets / field notes / lore — **2.0 / 10**

**What works**
- Proximity discoveries are recorded, persisted in localStorage and announced with a toast; the minimap has fog-of-war reveal buckets and hides undiscovered landmarks/structures; delivered shrines reveal nearby landmarks.
- Field notes are paid once and counted in the Hangar; region postcards are awarded once on first entry.
- `explore2.js` already specifies the right shape of the missing layer: atlas entries for regions/landmarks/vistas/hidden/vertical places, placeholder clues, lore payouts, explored cells, annotations, postcards and routes. It is simply not wired into `app.js`.

**What fails**
- **No atlas, journal, codex, map screen, or collection UI.** Discoveries live as toast + minimap icon; there is no way to re-read a discovery, see silhouettes of unknown places, or browse what remains.
- **Field notes are 8 generic aphorisms hashed from the id** (`app.js:3331-3345`): "The valley remembers every light you carry." "Every postcard is a place that missed you." They are not tied to the Spire/Massif/Mesa/Pavilion/Shrine discovered and could be assigned to any object anywhere. In my live run, Hangar showed "0 field notes" after gameplay reported 9 landmarks and 11 structures discovered (meta snapshot `fragments: []`, `counters.landmarks=7`, `structures=10`), so the reward loop also appeared broken or non-backfilled.
- **Only one discovery verb: fly near.** No scanning, observing, photographing, feeding, tracing, decoding, climbing, diving, or puzzle. Everything is found by passing within ~42–60 u. No hidden places, no vertical secrets, no clues leading to another place.
- **Postcards are literal black rectangles** (`judge3-15-hangar-postcards.png`), auto-granted at region entry with no image, caption, date or place inside the region; `meta.js:172` only stores a region ID.
- **No mystery.** Names are functional ("Beacon Shrine", "River Span", "Stilt Pavilion", "Spire"), not evocative or specific. The world never asks a question.

**Changes that would earn 9.5–10**
1. Wire and finish `explore2.js` (or port its contract): 48–64 atlas entries total — per region: 1 region card, 4–6 named landmarks, 3 vistas, 3 hidden places, 2 vertical/altitude secrets; placeholders with compass/riddle clues for undiscovered entries; discovered entries show name, 50–90 word place-specific lore, a painted vignette, ecological notes and a postcard.
2. Replace `FIELD_NOTES` with an authored content table keyed by place ID (not hash): unique name, 2–3 sentence naturalist field note, 1 "what to look for" hint, 1 audio/visual memory cue, optional 1–2 follow-up clue. Backfill or migrate existing saves; show count in Hangar and a dedicated **Journal** entry.
3. Add 3–4 non-combat discovery verbs: **Scan/Observe** (hover and hold to identify species/place, filling the journal), **Photograph** (a real saved frame becomes a postcard), **Trace** (follow tracks/glow trails to hidden nooks), **Resonate** (ring chimes at shrine bells in the right sequence; opens a vault/turns a ruin's lights on). Each secret should require two steps of attention, not RNG.
4. Place genuine secrets: canopy nests above the ceiling you can now reach; underwater grottos beneath falls; rock arches hiding wall-paintings; rare rain-only blooms; dawn mist-only shrines; a geoglyph visible only from 150 u up.
5. Acceptance: 100% of atlas entries have unique hand-written name + lore; 0 hash assignments; 12+ discoverable entries per region; 6+ secrets require an observation/photograph/route rather than proximity; Hangar/journal fragment count equals discovered note entries; postcards render real captured images; a player can explain 3 discovered places from their journal without the game prompting.

---

### 5.6 Environmental storytelling & ruins — **1.5 / 10**

**What works**
- The four structure names (Beacon Shrine, Stilt Pavilion, River Span, Ruined Observatory) sketch a lost culture; the ringed planet and two moons suggest an alien setting; the gong gives landmarks a ritual feel.
- A giant arch at night frames the stars effectively ([judge3-10](judge3-10-night.png)); that single frame hints at the mood the whole game could have.

**What fails**
- **Nothing in or around a structure tells a story.** The Stilt Pavilion is a plank platform on round sticks with a box hut, a rail, and six hanging cones; no door logic, furniture, ropes, ladders, cloth, lanterns in use, food, tools, inhabitants, decay, moss or broken parts. The River Span is three blocky beige arches and a slab; it looks like a greybox asset, not a ruin anyone built or abandoned.
- **No ruin language:** no inscriptions, murals, glyphs, carvings, statues, offerings, arrangement, wear, broken pieces, fallen blocks, sediment, roots cracking masonry, vines reclaiming walls. No answers or questions about who built this, when, why, or what happened to them.
- **No environmental vignettes.** No crashed survey skiff, abandoned camp, dead campfire, bones of a giant creature, shed carapace, trail of discarded tools, cairn, grave, nursery, laboratory, harvest site, or seasonal ritual. The world has no human or alien history embedded in terrain.
- **Shrines are functionally invisible in the act of delivery**: lit at a distance while off-screen; after lighting, the only difference is a HUD pip and a marker, so the player never sees a "before → after" transformation in the world.
- **Placard-less world:** no diorama staging; props are scattered procedurally without clustering or relation to each other.

**Changes that would earn 9.5–10**
1. Build an authored ruin kit per region (5–6 vignettes each) with 20–40 unique props and a 3-beat story told visually and reinforced by an optional inscription/scan:
   - Example, **Drowned Observatory**: collapsed brass dome half-sunk in a wetland pool; a still-turning orrery projecting dim constellations; star charts carved on plinths that point to the next hidden observatory; desks, lenses, flooded lower archive, glass-bell chimes; scan the orrery to unlock a sky event and lore entry.
   - Example, **Ribcage of the Sky-Whale**: 60 u skeleton arching over a mossy clearing, fungi growing on bone, smaller fauna nesting inside, a broken harness/mooring ring suggesting it was once tamed; a field journal page explains the valley's "flying houses".
2. Give every ruin a physical state machine: dormant/unlit → investigation piece → restored/lit. Restoration visibly changes emissive lights, water level, plant bloom, sound bed and local fauna within a 40–60 u radius; make the change visible on the spot.
3. Add micro-narrative dressing at 0.2–2 u scale: worn threshold stones, hand/foot prints, tool marks, children's carved shapes, dried flowers, pottery shards, ropes, lanterns, rain-catching vessels, moss patterns shaped by use. Put 60% of story in things you see without text.
4. Place ruins on level, reachable pads with an approach path from the river and a clear "entrance" silhouette; show overgrowth coverage and settlement age; light them like theatre (pool of light, framing branch, silhouette against sky).
5. Acceptance: for each shipped ruin, a blind viewer can describe ≥3 story facts from one screenshot; ≥12 ruins/vignettes in the world (≥3 per region); 100% reachable; before/after restore frames differ in ≥3 asset layers; 0 untrimmed primitive boxes or bare cylinders in hero structure screenshots.

---

### 5.7 Sense of wonder / awe moments — **2.5 / 10**

**What works**
- Night at the Wetlands ([judge3-10](judge3-10-night.png)) is the one moment that approaches mood: stars, a soft dark-teal valley, giant arch framing the sky, a few pale fish and glowing mushrooms.
- Drifting spores, firefly points, the pale sun/ringed planet, the occasional giant ribbed fan silhouette and the sky visitor (winged creature in [judge3-16](judge3-16-delivery-shrine-toast.png)) show where wonder could come from.
- No combat and no fail-state pressure is the right tonal choice.

**What fails**
- **Daytime kills awe with exposure.** Across most frames the centre of the image is a white-yellow smear: sun halo + bloom + bright river + glowing ship stack to clipped white. Peaks become flat pale triangles, and the player's eye has no rich dark anchor or colour depth ([judge3-02](judge3-02-start.png), [judge3-09](judge3-09-photo-river-span.png)).
- **Nothing is rare.** The same arch spans the river repeatedly; by minute two it is wallpaper, not wonder. There is no event pacing, no first-time reveal, no unique creature/migration/phenomenon that changes the skyline.
- **No megafauna, no vastness.** Everything tops out at a few ship-lengths, the ceiling blocks views, and no creature or structure makes the player feel tiny. No herds moving across plains, no giant shadow passing overhead, no cliff waterfall, no cloud break, no aurora, no planet alignment, no singing crystal field.
- **Discovery feedback is the same small toast + particle burst** for every place; no camera widening, slow-mo, world reaction, music swell or photo prompt. A "wow" moment is not staged.
- **Bioluminescence is underused.** Night simply darkens green to dark green; glowing plants read as pale neon blobs; there is no dark canvas for light to own, no reflection in water, no synced pulse across a valley.

**Changes that would earn 9.5–10**
1. Author 12 **signature awe beats** (3 per region), triggered by place/time/weather/action, each with bespoke staging: camera breathing/FOV widen, audio swell, particle choreography, temporary world reaction and a photo-mode invitation:
   - summit/dream reveal of all four biomes; first sky-whale migration passing overhead with cloud shadow and a low drone; night river where every spore and jelly lights up in sequence; storm parting to reveal a giant ringed planet; waterfall updraft lifting the ship past a 100 u cliff; ghost bloom of giant ghost-flowers at dawn; crystal field resonating at midday; lantern-forest igniting when a shrine is relit; sky-jelly tide rising out of the wetland; seed-rain from a 50 u parasol tree; eclipse of the two moons; ancient gate breathing light as you pass through.
2. Schedule events so silence and smallness come first: 60–90 s of quiet travel, ambient ecology, a distant silhouette, then a single authored wonder. Never let a hero prop repeat inside a 20 s window.
3. Fix lighting contrast so darkness can exist: dark teal night, pools of accent light, rim-lit silhouettes, dark foreground framing, water reflections, volumetric shafts; reserve pure white for one tiny focal point.
4. Build "photo vantage" spots and an in-game field-camera prompt when entering a composed view; save the real frame as a postcard.
5. Acceptance: a first-time 15-minute play session contains ≥3 unscripted "wow" beats a player can recall unprompted; each region has ≥2 events tied to time/weather; 8/10 playtesters rate "sense of wonder" ≥8/10; contrast/clipping checks pass; record clip proof.

---

### 5.8 Scavengers Reign tone / authenticity — **1.5 / 10**

**What works**
- The *intent* is right in places: muted sage/cream/terracotta palette direction, restrained UI accent colours, organic parasol/lantern/blade vocabulary in `docs/art-direction.md`, alien arches, ringed planet, sky creatures, no guns or combat, a gentle collect-deliver loop.
- The art-direction one-pager is a solid starting brief (warm shadows, limited values, silhouette primitives, sparse heroes, region palettes). It is just not what the live build renders.
- Photo mode (clean HUD-free framing, orbit/zoom, save PNG) is a good feature for an art-led game and should be expanded, not removed.

**What fails**
- **The live art is not hand-painted; it is low-poly primitives with vertex gradients.** Compare the document to the frame: the doc forbids "stacked flat leaf discs" and "straight cylinders"; the live trees are stacked flat plates, the pavilion is straight cylinders and boxes, the bridge is beveled slabs, the mountains are smooth cones with procedural ring stripes. There are almost no ink contours on assets, no textures, no brush/grain on objects, no cast shadows, no ambient occlusion, no material variation (wood, stone, cloth, bone, chitin all read as the same matte plastic). This is closer to an early PS1/N64 greybox with a bloom filter than to the lush gouache storybook doc or to *Scavengers Reign*'s dense hand-drawn naturalism.
- **Tone is casual live-service, not quiet alien survival.** "GOUACHE VALLEY EXPERIMENT", "Tap to drift", "TODAY'S PILOTS" leaderboard, name input, Share button, version notes, "Bloom Run", "Payout +12 ✦ · season bloom", "Wake the shrines", "Unlock" — the language of a web toy/arcade dashboard, not an expedition into the uncanny. The giant dark glass intro card covers most of the art and clips its own footer at 1440×900.
- **HUD says "game," not "world."** Nine top-bar buttons, a currency chip, a visitor counter chip, a region chip, a quest card with gem pips and a progress bar, a radar, a persistent tip bar. It resembles a SaaS dashboard/reward loop; *Scavengers Reign* lets landscape, silence and creature behaviour carry the experience.
- **The visual contrast/colour grading is wrong for the reference.** Scavengers Reign is rich, layered, detailed, and confident with deep darks and saturated foliage/creature accents; Lumen Drift is milky, low-contrast in daylight, and cramped by bloom.
- **No narrative frame.** No crashed survivors, no expedition log, no mystery about the planet, no ethical or curious stance toward the ecosystem; the player is a tourist collecting gems for a shop.

**Changes that would earn 9.5–10**
1. **Commit to a hand-painted 2.5D pipeline** (or an equivalent stylised 3D pipeline with genuinely painted textures, normal/detail overlays, brush-stroke edge treatment, and custom ink lines): layered parallax backgrounds for distant terrain; camera-facing painted cutouts for flora/fauna/wonders (multi-plane for depth), painted hero GLBs only where rotation is required. Gouache/ink grain should live in textures and post, not just additive noise. Hire/emulate a 2D background painter's comps: thumbnail, value study, colour script, final at 1440×900 for every region/time.
2. **Raise detail density by an order of magnitude.** Each screen should have foreground framing (dark foliage), midground story objects, background layered silhouettes with atmospheric fade, moving micro-life, particles, and 4–5 depth planes. No flat untextured surface larger than ~15% of the frame.
3. **Recast the narrative frame as a quiet expedition / naturalist's journal.** Remove leaderboard, Share, "Today's pilots", XP/payout language and achievement popups from the play layer. Intro: one full-bleed painted plate, tiny logline ("A scout. An unmapped valley. No way home."), one "Begin drift" action, zero fine print or version notes above the fold. Replace quest card with an in-world field journal tab; use diegetic instruments (brass compass, folded map, specimen sketches).
4. **Write an art bible + style rubric and enforce it in CI/review.** Every asset must pass: silhouette read at 64 px, 3+ values, 2+ material cues, 2+ micro-details at 1:1, palette sampled from the region colour script. Reference mood boards and a side-by-side approval gate against 5 *Scavengers Reign* stills (mood, density, colour, texture, tone—not copying designs).
5. **Hire/assign a dedicated art director and 2D concept painter; generate a colour script for all 16 region×time-of-day combinations before modelling.** Fix the lighting/exposure (bloom near 0.08, tone mapping, filmic contrast) and remove generic SaaS UI styling.
6. Acceptance: blind A/B with 5 outside viewers comparing an unlabelled Lumen Drift frame to a *Scavengers Reign* still on "looks like a hand-painted sci-fi production": ≥4/5 choose the new build as "same shelf" after one art pass; design review confirms no glassmorphism cards, currency chips, leaderboard, or "payout" copy in the play layer; every shipped region has a painted colour script and hero plate.

---

### 5.9 Audio design & music — **3.0 / 10**

**What works**
- The game has a real WebAudio graph, not nothing: separate master/ambience/effects buses with persisted sliders (`O` panel), a delay send, a 4-oscillator triangle pad, noise wind, a river-proximity noise layer, a collect chime (pentatonic-ish scale), delivery 3-note chime, landmark gong and visitor pass whoosh (`app.js:2847-3270`).
- Sound respects mute, mix percentages and photo-mode suspension; collect/deliver feedback is pleasant and readable in the live loop.
- The gong on approaching a peak and the river layer fade with distance are good *ideas* worth keeping.

**What fails (measured and read)**
- **It is a near-static low drone with random pings.** Live 24.06 s tap of the master bus: RMS **−37.1 dBFS**, peak **−24.7 dBFS**, crest 12.4 dB; per-second RMS varies only −38.9…−35.6 dB. Spectral energy: **43.4%** 20–120 Hz, **50.3%** 120–300 Hz, **5.5%** 300–1k, **0.7%** 1–4k, **0.1%** 4–12k. Dominant peaks: 75.4, 107.7, 150.7, 172.3 Hz — exactly the D2/A2/D3/F3 triangle drone through a 480 Hz low-pass (`app.js:2978-2992`). The "chimes" (`AMBIENT_SCALE`, ~0.035 gain) are mostly buried and random; there is no melody, theme, harmonic movement or rhythm.
- **One bed for the whole game.** No music/ambience change for any of the four regions, day/dusk/night, altitude, weather (clear vs storm), season, shrine restoration, or ruin. Rain and storm add **zero** audio layer—no rain hiss, no drops, no thunder, no wind rise, no creaking flora.
- **No vehicle or interaction sound identity.** No engine hum/pitch, thrust swell, boost whoosh, hover whine, brake hiss, pass-by wind speed tied to velocity; UI buttons are silent; no landing/takeoff or warning cue for storm gust beyond HUD.
- **"Creature calls" are not creatures.** `playCall` is a random sine glide (base 196–392 Hz → ×1.25–1.7 → ×0.85) unrelated to any visible creature, distance, species or behaviour. The gong repeats every 8.5 s whenever within 70 u of any landmark—same partials, no per-place motif.
- **No spatialisation or depth.** Everything is a 2D stereo node graph; no PannerNode/HRTF, no distance filtering, no occlusion, no reverb space (only a 0.44 s feedback delay); river layer is just gain scaling from world distance; no positional shrine bell or fauna in 3D.
- **Mixing/mastering absent.** No compressor/limiter; 93.7% of energy below 300 Hz means tiny speakers/phone speakers (typical cutoff ~400–500 Hz) will hear almost nothing but faint rumble. The mix slider helps level, not spectrum.

**Changes that would earn 9.5–10**
1. Build a dedicated audio module/director (e.g. `audio.js`) owning: **4 region score beds** (each an evolving 2–4 min generative or recorded ambient piece with a distinctive mode/instrument palette—e.g. reed flutes/glass pads for Wetlands, bowed crystal for Highlands, warm marimba/mycelial pulses for Grove, low breathy horns/wood for Moss), plus night variants, plus restoration layers that add instruments as regions heal.
2. **Three-layer dynamic ambience:** (a) continuous weather bed (clear breeze, drizzle patter, heavy rain hiss, storm gusts/thunder, wet drips); (b) ecological layer of creature calls tied to species/proximity/time (herd lowing, fish plops/splashes, bird flock chatter, jelly hums, insect shimmer) placed with HRTF/spatial panning; (c) physical world layer (river proximity/fork roar, waterwheel, shrine hum, wing-whisper near sky creatures, creaking giants). Add 2–3 s crossfaded transitions on weather/region changes.
3. **Vehicle & action voice:** continuous engine/pulse tone with pitch/gain tied to speed, boost layer with rush + doppler-like wind, hover stabiliser, brake exhale, collect arpeggio that rises with streak, shrine bell motif per region, low structural gong on Wonders, subtle thruster stereo pan.
4. **Composition, not random notes:** use authored motifs/leitmotifs per region and per wonder, slow chord progressions with register movement, occasional melodic phrase with call-and-response from fauna; leave deliberate silence between phrases.
5. **Mix & master:** target roughly −16 LUFS integrated for gameplay (ambience alone ~−24 LUFS), true peak below −1 dBFS; high-pass the bed above ~25–35 Hz; apply gentle compressor on master and dynamic ducking of ambience on chimes/gongs; measure spectral balance target roughly 20–35% below 120 Hz, 30–40% 120–1k, 25–35% 1–6k, 5–15% >6k (not all beds, but overall). Ensure phone speakers reproduce the bouquet.
6. Add an Audio page or in-world sound test plus per-layer focus/mute (score/ambience/fauna/vehicle) for accessibility; keep the existing master/ambience/effects buses.
7. Acceptance: 24 s clear tap of new build has energy >1 kHz at ≥15% and −16 LUFS ±2; storm tap shows ≥15% >1 kHz and ≥3 dB RMS increase over clear; 4 region beds are spectrally and melodically distinguishable by ear and in feature embeddings; 8/10 playtesters say "the world sounds alive"; 0 clipping on collect/delivery/gong peaks; spatial audio panning verified when orbiting a shrine/river (left/right RMS balance shifts).

---

### 5.10 Weather, day/night, seasonal states — **3.0 / 10**

**What works**
- Query params work: `?day=…` pins dayPhase, `?cycle=off` freezes the cycle (`living.cycle:false` verified), `?weather=clear|drizzle|rain|storm` pins weather, `?stats=1` shows renderer stats. The 600 s day cycle and weather state timer function.
- Night adds stars (`skyFrag` star field) and deepens the palette; [judge3-10](judge3-10-night.png) is the strongest atmosphere frame in the build.
- Night→day formula, wind state, rain streak pool and seasonal palette transition are all deterministic and cheap; the storm gust mechanic (26 s/22 s cadence, 6 s warning, shrine shelter) is a meaningful design idea.
- Season changes every 5 delivered lights; 4 palettes exist.

**What fails**
- **Weather is just 460 line segments and a colour multiply.** `weather.js` has one `LineSegments` pool, opacity 0.18→0.58, subtle horizontal gust and a `gloom` scalar that darkens colours. Compare [judge3-11-storm](judge3-11-storm.png) with [judge3-04](judge3-04-region-luminous-wetlands.png): near-identical framing, slightly darker, a few thin vertical streaks. No cloud cover change, no darkening sky to storm grey/indigo, no lightning flash, no thunder, no wind bending flora (wind affects only rain drop drift), no splashes/ripples, no puddles, wet sheen, fog thickening or reduced view distance, no lightning shadows. The rain lines fall straight through canopy without interaction.
- **Rain/storm are completely silent** (see 5.9).
- **Weather is a fixed timer, not a place.** Clear 42 s → drizzle 18 s → rain 22 s → storm 12 s → repeat (`weather.js:40-45`), identical in every region regardless of biome, altitude, landform or dayPhase. No fronts arriving on the horizon, no forecast clues in the sky/fauna, no shelter/thermal logic in 3D.
- **Day/night is colour multiplication, not lighting.** `updateLivingWorld` (`app.js:179-204`) multiplies shared base colours by `dark = (1 - night*0.68)*(1 - storm*0.55)`. There is no sun/moon directional light change, no cast shadow direction, no sky reddening except the one pinned palette, no change to ambient hue. At night flora turns pale mint-green (multiplying canopy accents) rather than being lit by local bioluminescence; the river remains nearly white; the ship's lights blow out. `dayPhase 0.52` already yields `night=1` because `night` clamps at elevation ≤ −0.12, so dusk is effectively absent.
- **Seasons are only palette lerps.** No leaf colour/flush/fall, no blossoms, no seed fluff, no changed fauna, no frozen/risen water, no migration, no weather shift. The same fan/mushroom/parasol assets remain. The "world bloom into a new season" promise from the intro is not visible as a world change beyond tint.
- **UI/feedback:** weather state is not shown in HUD (no wind/temp/forecast), storm gust is a red progress bar, rain never affects flight feel, and the storm overlay's `--gloom` is only a HUD vignette hint rather than an in-world event.

**Changes that would earn 9.5–10**
1. **Atmosphere system:** layered sky shader with physically-motivated sun/moon direction, keyframed sky/horizon/fog colours for dawn (warm pink + mist), morning (clear pale), noon (rich blue-teal + cumulus), golden hour, dusk (violet/orange), night (indigo + stars + moon); match sun direction to shadow/rim light on terrain, flora, ship; add moving volumetric cloud decks and distance haze layers; night must darken ambient strongly and let emissive life own the scene.
2. **Weather as weather fronts:** 3D volumetric rain sheets/streaks with depth and wind slant; splash sprites and ripple rings where rain hits river/ground/puddles; glossy wet-terrain shader with puddles in low areas and reflected highlights; storm cloud deck + rapid darkening + wind gusts visibly bending reeds/trees/vines and driving particles; branching lightning geometry with 2–3 frame screen flash, delayed thunder audio, silhouette flashes on ridges; light shafts/petrichor haze after rain; weather transitions over 10–20 s with darkening sky, lowering fog, distant cloud bank and bird/insect behaviour change.
3. **Biome & altitude weighting:** Wetland storms more frequent/softer; Crystal clear/cold with snow-dust or rime; Autumn drifting seed/flurries; Mossy valley long mist mornings; altitude bands add cloud layer, cold fog and thinner air. Pin with `?weather=` and add `?season=` for QA.
4. **Seasons as ecological state sets:** each season selects authored asset variants and behaviours: e.g. spring bloom (lantern flowers open, spore fluff), summer lush (full canopies, insects), autumn rust (leaf palette, falling leaf particles, seed cargo), winter blue-mist (closed caps, frost rims, low river, cold glow); plus migrations/species swaps and season-specific weather. Blend over 8–12 s with particle cues. Make season visible in HUD only as a small wordmark if at all.
5. Acceptance: screenshots at 0.1/0.3/0.5/0.7 day phases × clear/drizzle/rain/storm are unmistakably different in luminance, colour temperature, fog, cloud cover and rain density; storm frames contain visible lightning strike ≥1 per 8 s in a 30 s capture; splashes/ripples present; measured clear-vs-storm RMS and >1 kHz energy differences pass; each season changes ≥25% of visible flora/fauna assets.

---

### 5.11 Minimap / compass / guidance as world experience — **4.0 / 10**

**What works**
- The desktop circular minimap is the most finished world-facing UI: readable river ribbon, region bands, explored-only reveal, region labels, landmark triangles, structure markers, orb and visitor blips, ship arrow, NEXT waypoint treatment and lit-shrine markers ([judge3-19](judge3-19-minimap-compass-crop.png)).
- The top compass strip shows cardinal N with waypoint pips at the top centre; guide rows show nearest lights, next waypoint distance and region.
- `M` toggles the map; the map remembers explored z-buckets; undiscovered places stay hidden (fog of war) until found; tapping/restoring reveals around shrines.
- It gives real guidance during play ("Follow the river", waypoint distance) and is legible at a glance on desktop.

**What fails**
- **It is a local radar, not a world map.** `MAP_RANGE = 155` (`minimap.js:41`); no pan, zoom, full-screen view, labels for named landmarks, topography, vista art, route planning, custom markers, lore cards or region atlas. There is no way to see the world as a place; you only see 155 u of blips around you. Region label is the only geography.
- **Guidance is thin and fragile.** Guide rows auto-hide after 8 s (`GUIDE_DURATION_MS`), leaving an empty dark card (observed during live use: minimap guide area blank except region label); on first load the main line is "Follow the river", and the compass is a tiny row of dots with only a single letter. Waypoint names are only "Spire/Massif/Mesa". There is no altitude indicator, no weather/front marker, no explored-% or landmark count, no "return to shrine" route.
- **The minimap is visually generic radar/glass,** not a diegetic journal/map: circular dark-green disc inside a dark glass rounded card, cream text, blips; it could belong to any sci-fi HUD. It does not sell wonder or frontier.
- **Mobile is broken and crowded.** Measured at 390×844: `.back` x=335 w=91 → right edge 425 (35 px clipped "All apps"); topbar brand text hidden (only a 9 px dot); compass at x=12,y=56,w=156 overlaps the 69 px-high topbar zone; minimap x=278,y=56,w=100,h=116 truncates "CRYSTAL HIG…"; quest card x=12,y=96,w=158,h=111 fills the remaining top-left; HUD cards occupy most of the top 207 px; bottom hint bar y=798 overlaps touch stick (y=694–822) and touch buttons. On mobile the map/guidance competes with the screen instead of helping exploration.
- **No navigational gameplay beyond markers:** no reason to leave the river line; no route choices, no hint system, no discovery clues tied to the map. It guides forward, not curious.

**Changes that would earn 9.5–10**
1. **Two-tier navigation.** In-flight: a slender, diegetic compass ribbon at top centre + micro altitude/wind pips + optional small circular minimap (toggleable) using a hand-painted map style (warm vellum/ink, region wash, contour hatching, illustrated landmark icons, animated fog brush). On `M`/tap: a full-screen **Expedition Atlas**: pan/zoom map of the 2.3 km world; discovered vs. guessed regions; illustrated landmarks, vistas, hidden/secret glyphs; discovered routes, stamps, field notes, postcards; click/tap entries for lore; player pins and route drawing.
2. **Discovery-first cartography:** map starts as mostly unknown hand-drawn "terra incognita" with compass roses, sailor-style warnings and faint guesses from rumors; flying reveals brush-stroke cells; scanning a vista reveals a large area; climbing a summit reveals terrain layers (relief/topography). Make map reveal itself feel like a reward—animate ink spreading, paint blooming, a soft music layer.
3. **Contextual guidance:** guide only what the player chooses ("track nearest light", "next wonder", "last shrine", "home"), show named destinations, ETA/time, altitude and storm arrival; allow custom waypoints by pointing at the world with an in-world beacon; never auto-hide into an empty box. Add a "no HUD" purity toggle (photo mode already close).
4. **Mobile re-layout:** collapse to a 44 px tall top strip that fits within 390 px (icons: sound, photo, journal, map; no clipped "All apps" or brand text); minimap becomes a 72–84 px round optional widget with one-line region under it; quest card collapses to a single objective pill that can be swiped/tapped open; compass integrates beneath top bar only when map is hidden; remove the bottom hint after onboarding; respect safe areas; ensure touch stick/buttons don't overlap text. Test at 320×568 too.
5. Accessibility: don't rely on colour alone for markers; offer map contrast toggle and larger text; screen-reader label for journal entries.
6. Acceptance: 0 HUD overlaps at 390×844 and 320×568; every top-bar child right edge ≤ viewport width; full-screen atlas opens in ≤1 frame and lists all discovered entries; 3 users can plan a 2-wonder route using only the atlas; map reveal animations observed; no blank guide card state; compass/waypoint accuracy ±2°; HUD covers ≤12% of mobile viewport during normal flight.

---

### 5.12 Replay / return motivation in the living world — **2.0 / 10**

**What works**
- Progress persists: lit shrines, score, lumen, distance odometer, visited regions, skins/trails, seasonal palette index and discoveries survive reload ("Journey restored · 2 shrines lit").
- A daily world seed and leaderboard exist; the Hangar gives 6 skins, trails and upgrades, providing a light long-term wallet; upgrades affect flight stats.
- There is a weather timer, day/night cycle and 5-light season step—the skeleton of a changing world.

**What fails**
- **The loop is thin and partly unreachable.** Orbs are mostly outside the corridor (1–3 of 16 reachable in samples); shrine delivery is a fly-by ping to an off-screen building; rewards are +1 light, a HUD pip, and occasional +12 payout. With reachable orbs so rare, ordinary play stalls at score 0 while the HUD says "shrine 139 u" pointing at a wall.
- **The world does not change meaningfully when you return.** Lighting a shrine adds a marker and pip, not a visible local bloom; delivering 5 lights switches a palette tint; chapters (3 shrines) do not visibly transform anything; nothing new appears in ecology, weather, structures, flora, fauna, music or lore except counters. Our session after 2 shrines lit showed the same corridor, same flora, same all-region look.
- **An endless corridor has no "next place".** The 180 u landscape loop repeats forever; no unlocks open new regions, routes, altitudes or secrets. Returning just means flying the same strip again.
- **Collection layers are hollow:** postcards are black placeholders; field notes are generic and empty in our save; no atlas/secrets/specimens; Hangar has no ship preview and mostly colour swatches; the daily board is disconnected from the world.
- **No time-based or social living-world hooks:** no migrations, no weather forecasts, no seasonal festivals/events, no community goal, no rare spawns, no ecology changes between visits, no shared discovery map. "Daily world" is only a leaderboard repeat of the same procedural layout with a new seed—not a reason to return to the *place*.
- **Tone of return is arcade.** "Today's pilots", "Payout", "Bloom Run", "Unlock" frame return as grinding currency, not as wanting to see what the valley does next.

**Changes that would earn 9.5–10**
1. **Regional restoration arcs (the core return loop):** each region has 3–5 shrine nodes and 2–3 Wonders; restoring nodes is a multi-step expedition (survey → find lost bell/seed → relight shrine → wake guardian flora) that visibly heals the region in layers: river brightens and clears, dormant giant flora blooms, new fauna return, ruins power up, weather softens, music adds an instrument layer, map gains full colour. Persist each restored layer and show before/after in the world. Across 4 regions this gives 12–20 meaningful return goals.
2. **A living calendar, not a grind:** daily seeded ecological states (e.g. "Sky-whale migration passes the Wetlands at dusk", "Crystal bloom under the ringed moon", "Spore tide in Autumn Grove"), forecast in the journal; rare weather fronts; 7-day seasonal arc that changes flora/fauna sets; first-visit-of-day vignettes and photo prompts; no daily login streak currency.
3. **Collection with substance:** 48–64-entry naturalist atlas with hand-drawn specimen plates, 3–4 field notes per region, 8 real photo postcards auto-saved from photo mode, 12+ hidden secrets, shrine bells and route medals; all viewable in a beautiful journal that is itself a reason to return and share.
4. **Photo mode as postcard economy:** every in-game photo can be saved as a postcard (with location, region stamp, date) and pinned in the Hangar/journal; regional "postcard from the field" quests prompt returning to a spot in a specific weather/time to capture a rare composition.
5. **Daily / community layer tied to the world:** daily seed changes migration routes and rare events, not just leaderboard; show a "Today in the valley" field note on the intro; optional asynchronous community goal (e.g. 10k lights delivered unlocks a sky phenomenon) without gating core content.
6. **Hangar as a workshop/aviary study, not a swatch grid:** view and rotate the ship, see unlocked trail flight previews, display collected specimens, postcards, map stamps and restored-region dioramas; upgrades should be sidegrades/discoveries (e.g. a thermal glider enabling updraft climbing to high sky) that unlock new exploration rather than flat thrust multipliers.
7. Acceptance: 3 return sessions on different in-game days yield ≥3 visibly different world states (flora/fauna/weather/event) without changing seed; restoring a region changes ≥3 asset layers (sky/river/ruins/flora/audio) and is visible in before/after frames; postcards generated from player frames ≥1 per region; a 7-day playtest shows D1 ≥40% and D7 ≥15% voluntary return with ≥80% citing "want to see more of the world" (not currency) on survey; 0 "payout/leaderboard" wording in primary play HUD.

---

## 6. P0 / P1 / P2 implementation plan

> The live build is not shippable toward the brief with incremental tint tweaks. P0 must land before art/content polish; P1 adds the living-world depth; P2 finishes quality, performance and tools. Likely files/functions are from the current repo; new modules are suggestions.

| ID | Priority | Change | Likely files / functions | Measurable acceptance |
|---|---|---|---|---|
| P0-1 | P0 | Open-world terrain & flight: integrate/validate `terrain2.js` (2300 u footprint, 280 u ceiling, 9 hero peaks, lakes, thermals); remove auto-yaw clamp; natural boundaries; 360° flight | `terrain2.js`, `app.js` `FLIGHT.ceiling`, `keepInValley`, terrain mesh/uniforms, `world.js`; new `terrainRenderer` | Playable volume ≥2.3 km × 2.3 km × 280 u; 0 auto-yaw; 50-seed reachability ≥95% objects; 300 u lateral + 150 u climb in <60 s |
| P0-2 | P0 | Art direction to production: full asset rebuild in hand-painted 2.5D/cutout + painted GLB pipeline; no bare primitives in hero layer | `heroes.js`, `flora.js`, `ecosystem.js`, `fauna.js`, `structures.js`, `ships.js`; new `art/` texture/pipeline | 0 untextured primitive hero assets; ≥12 flora & ≥6 fauna per region; blind painted-style review ≥8/10; art bible sign-off |
| P0-3 | P0 | Lighting, exposure, post, terrain/water shaders: no white clipping; tone-map/grade; shadows/AO; textured terrain; real water mesh; remove spiderweb veins | `post.js` (bloom 0.4/threshold 0.78), `app.js` `skyFrag`/`terrainFrag` (vein/ink/gates), `app.js` render/scaler | Midday clipped-white ≤3%; ship contrast ≥3:1 vs local bg; desktop high render scale ≥0.85; no blowout in 16 region×time screenshots; cast shadows visible |
| P0-4 | P0 | Four authored biomes + transition gates + colour scripts | `world.js` regions, `app.js` `PALETTES`/`REGION_TINTS`/gates, assets, new biome config | Blind classification ≥90% (5 viewers × 40 unlabelled frames); gate visible at 80 u; 4 distinct flora/fauna/audio rosters; 4 unique wonder kits |
| P0-5 | P0 | Fix exploration loop: constrain orbs/structures to reachable volume; reachable shrines with deliberate delivery; remove 42 u drive-by | `app.js` `placeOrb`/`initOrbs`/`updateOrbs`/`collectOrb`, `structures.js` `anchor`/`rebuild`/`checkPings`, `gameplay.js` delivery | 100% spawned orbs & beacons reachable over 50 seeds; delivery only within 8–10 u & visible; 0 orbs inside cliffs/above ceiling; loop completes in <5 min without teleport |
| P0-6 | P0 | Atlas/journal/lore/postcards: wire `explore2.js`; authored field notes keyed to IDs; real photo postcards; scan/observe/photograph verbs | `explore2.js`, `app.js` `FIELD_NOTES`/`fieldNoteFor`, `meta.js` (postcards/fragments), `gameplay.js`, `index.html`, `styles.css`, `photo.js` | 48–64 unique entries; 0 hashed notes; 6+ non-proximity secrets; postcards contain real frames; Hangar/journal note count == discoveries; save backfill works |
| P0-7 | P0 | Authored Wonders & ruin kit + placement grammar | `placement2.js`, `structures.js` (`buildBeacon/Pavilion/Bridge/Ruins` or new `wonders.js`), `ecosystem.js`, `explore2.js` | 12–16 Wonders (3–4/region), all reachable; 1 visible at all times on main route; 12+ story vignettes; no reused hero silhouette within 300 u; 3-beat story verified per ruin |
| P0-8 | P0 | Audio overhaul: region/night/weather beds, adaptive score, vehicle/action/fauna/thunder audio, spatialisation, mastering | `app.js` audio block → new `audio.js`; `weather.js`, `fauna.js`, `ecosystem.js` hooks | −16 LUFS ±2, peak <−1 dBFS; >1 kHz energy ≥15% (storm ≥15% & ≥+3 dB vs clear); 4 distinct beds; 8/10 "alive" survey; pan shift near river/shrine |
| P0-9 | P0 | Intro/HUD/mobile recast: naturalist-journal UI; remove leaderboard/currency/payout copy from play layer; responsive layout | `index.html`, `styles.css`, `minimap.js`, `gameplay.js` quest HUD, `meta.js` hangar, `onboarding.js` | 0 overflow at 390×844 & 320×568 (right edge ≤ viewport); HUD ≤12% mobile viewport; intro fits 1440×900 & 390×844 with 0 scroll/clipping; no "payout/bloom run/today's pilots" in play layer |
| P1-1 | P1 | Living ecology: behaviour state machines, interspecies links, reactive flora, endemic species, micro-fauna | `fauna.js`, `ecosystem.js`, `flora.js`, `heroes.js`, new ecology rules | ≥15 silhouettes & ≥3 behaviours per 10 s clip; every fauna ≥2 states + ≥1 interaction; 0 floating/clipping; region endemism matrix complete |
| P1-2 | P1 | Weather fronts, wet surfaces, lightning/thunder, seasons as asset/behaviour states; `?season=` QA | `weather.js`, sky/terrain/water shaders, `app.js` `updateLivingWorld`,`PALETTES`, audio bus | 4 day phases × 4 weathers visually distinct; ≥1 lightning/8 s in storm; splashes/puddles/wet sheen present; ≥25% visible asset change per season |
| P1-3 | P1 | Awe-beat director + photo vantages + camera/audio staging | new `events.js`/`awe.js` in `app.js`, `photo.js`, `camera`, audio | ≥3 scripted/unscripted awe beats in first 15 min; ≥2/region tied to time/weather; 8/10 wonder rating; clips recorded |
| P1-4 | P1 | Return loop: regional restoration, daily ecological events, specimen journal, photo-postcard quests, living Hangar | `gameplay.js`, `meta.js`, `online.js`, `explore2.js`, `minimap.js` | 3 days → ≥3 distinct world states; restoration changes ≥3 asset layers; D1 ≥40%/D7 ≥15% in playtest; 0 currency-grind framing in primary HUD |
| P1-5 | P1 | Full-screen illustrated atlas + custom pins/routes + diegetic compass/guidance; compact mobile map | `minimap.js` → new `atlas.js`, `index.html`, `styles.css`, `explore2.js` | Atlas opens in ≤1 frame, all discovered entries listed; 3 users plan 2-wonder route from atlas; compass ±2°; no blank guide state; 0 overlap |
| P2-1 | P2 | Performance parity: adaptive quality never drops below 0.85 on desktop high; mobile 48–60 fps at medium tier; reduce draw calls via batching/atlases | `performance.js`, `app.js` scaler, new asset atlases | Desktop high ≥50 fps @1440×900 with pr≥0.85; iPhone-12-class mobile ≥45 fps; render scale logs verified; stats overlay no HUD overlap |
| P2-2 | P2 | Photo mode expansion (DOF, framing guides, tilt, filters, postcard stamp), accessibility (reduced motion, captions, colour-blind markers, remapping UI) | `photo.js`, `styles.css`, `controls.js`, `index.html` | Save ≥8 real postcards; keyboard-only & touch-only full loop; reduced-motion disables camera shake/speed lines; contrast AA on HUD text |
| P2-3 | P2 | Content/QA tooling & art pipeline automation: asset style linter, screenshot diff harness for region/time/weather, save migration, telemetry for discovery reachability | `scripts/`, `preview/`, `docs/art-direction.md` update, save versioning | CI blocks untextured/primitive hero assets; weekly screenshot matrix 16 combos; 0 P0/P1 bugs at release gate; reachability report per commit |

---

## 7. Release gate — measurable checks for a 9.5–10 claim

- **World/loop:** 0 unreachable orbs, shrines or Wonders in 50 seeds; player can fly 360° around at least 3 landmarks and climb above 150 u; 10-minute unscripted session hits ≥3 Wonders and ≥1 awe beat.
- **Visual:** 16-frame matrix (4 regions × 4 times/weather) blind-classified ≥90%; midday clipped-white ≤3%; every screenshot includes foreground/midground/background layers and ≥3 scales of detail; no bare primitive hero assets; 5-viewer A/B vs *Scavengers Reign* stills passes "same shelf" (≥4/5).
- **Content:** 48–64 unique atlas entries with authored lore; 12–16 Wonders; 24+ flora and 12+ fauna with endemism; 12+ story vignettes; 8+ real postcards; 6+ observation-gated secrets.
- **Audio:** spectral/loudness gates in P0-8; 4 region beds, weather & vehicle layers; spatial pan test passes; 8/10 "world sounds alive".
- **UI/mobile:** 0 overflow at 390×844 and 320×568; intro fits 1440×900 and 390×844 with no scroll/clip; HUD ≤12% mobile viewport; 0 overlapping interactive hit regions.
- **Return:** 3 different-day sessions show 3 clearly different world states; D1 ≥40%, D7 ≥15% voluntary return in a small playtest; survey blames "want to see the world" not currency.
- **Process:** every shipped asset has an art-bible sign-off; all P0 and P1 tickets closed; automated reachability, screenshot-matrix and audio-spectrum checks green in CI.

---

## 8. Closing verdict

Lumen Drift has a good skeleton of systems and a genuinely pretty palette idea, but the live experience is not close to *Scavengers Reign* or to a 9.5–10 indie world game. **2.4/10 overall** reflects what the player actually sees: a short, narrow, washed-out procedural canyon populated by tiny primitive shapes and off-screen deliveries, wrapped in a casual-game HUD, with a bass drone for a soundtrack. The fastest route to the target is not more polish on this corridor; it is to **integrate the open-world terrain prototype, rebuild the visible world in a hand-painted 2.5D style, author real biomes and Wonders, fix the reachable exploration/journal loop, and compose a layered living soundscape**. Until then, it will keep reading as a sparse procedural tech demo rather than a place anyone needs to return to.
