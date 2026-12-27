# Lumen Drift — Judge 4 MODEL AUDIT (v0.41.1): 3D models, staging, pop/LOD, technical craft

**Judge:** 4 · **Round:** model quality deep audit · **Date:** 2026-12-27
**Live build judged:** https://apps.ruivo.dev/lumen-drift/ (`VERSION = "0.41.1"`, every load cache-busted `?cb=…`; `?debug=1&stats=1` for teleport/instancing inspection)
**Repo read:** `/Users/ruivo/.t3/worktrees/repo/t3-a9918645-a64ea49d4a4d4561/apps/lumen-drift/` (`fauna.js` 1967 L, `flora.js` 1044 L, `heroes.js` 712 L, `ecosystem.js`, `structures.js`, `ships.js`, `photo.js`, `app.js`)
**Browser/runtime:** Playwright Chromium 159 headless, hardware ANGLE Metal (Apple M1, 8 cores/16 GB), 1440×900 @dpr1. Close-ups captured through `__lumenDebug.teleport(x,z,heading,altitude)` + photo mode (`P`, wheel zoom, drag orbit, FOV slider) and through `__lumenDebug.resetScaler()` before every close-up so pixel ratio is 1.0 for honest geometry judgement (without it the game sits at PR 0.60–0.67 after any teleport — see §6).
**Prefix:** `j4-` · **Screenshots:** `docs/judging/lumen-drift/models/` (index §8)

---

## 0. Executive summary

**Overall model craft: 4.7 / 10.** The valley reads as a cohesive painted diorama at chase distance, and the v0.41 art wave improved palette, terrain paint and overall richness. But judged as *models* — anatomy, silhouette, planes, joints, material response, close-up credibility beside Scavengers Reign — everything is still built from the same small kit: **ellipsoids, constant-radius tube `sweepGeo` lofts, 3–7 sided rings and flat vertex-colour bands**, instanced as static single meshes with no articulated parts. At 1440×900 in photo mode the seams show immediately: the mossback is a mushroom-backed tube-neck with column legs; the grazer is a pale llama-goat with a featureless neck; the sky ray is a 4-sided box torso with two flat sheet wings that turns into a **dark paper dart or an unlit black slab when it passes overhead**; the scout is a flat-plank toy plane dominated by three glowing discs; the ruins are giant untextured grey ribbons laid across the sky.

**And the user-reported regression is real, reproduced and measured:** the mossback colossus does not just pop — it **shrinks to 55 % of full size as you approach (1.046 → 0.587 matrix scale between 36 u and 19.7 u) and is then deleted from the instance buffer at < 18.4 u** (`fauna.js:1804-1813`, `updateColossus`). Measured in the live build:

| Teleport distance to mossback | Instances alive | Colossus matrix scale | % of full size |
|---|---|---|---|
| 70.3 u | 1 | 1.046 | 100 % |
| 52.4 u | 1 | 1.046 | 100 % |
| 40.5 u | 1 | 1.046 | 100 % |
| 34.6 u | 1 | 1.038 | 99 % |
| 30.6 u | 1 | 0.946 | 90 % |
| 26.7 u | 1 | 0.802 | 77 % |
| 22.9 u | 1 | 0.661 | 63 % |
| 20.5 u | 1 | 0.600 | 57 % |
| 19.7 u | 1 | 0.587 | **56 %** |
| 17.6 u | **0** | **HIDDEN** | — |
| 15.0 u | **0** | **HIDDEN** | — |
| 10.0 u | **0** | **HIDDEN** | — |

Net effect in play: from 37 u to 20 u the colossus grows *no larger on screen at all* (1.85× closer × 0.55 scale = same apparent size; compare `j4-21` vs `j4-23`), then at ~18 u it vanishes in a single frame — "dinosaurs get tiny all of a sudden." The code even says so: *"never let a colossus fill the lens. It fades out within ~18u of the scout and scales in smoothly to full size by 36u"* (`fauna.js:1801-1803`) — it is a scale-down + cull, not a fade, and it is the single worst staging decision in the build.

**Second staging bug (same area):** photo-mode orbit has no terrain clamp (`photo.js:238-255` `applyOrbit` places the camera at `target + spherical(orbit)` with no ground query). Orbiting the ship next to a canyon wall puts the camera inside the rock: `j4-04-colossus-photo-24u.png` is **two-thirds filled by the dark back-face of the terrain** with the world visible only through a slit. That was my first "close-up the colossus" attempt and it failed.

**Budget (live at start, `?debug=1&stats=1`, high tier):** 244,674 tris / 117 scene-graph draws (stats overlay shows 98 render draws after culling, 60 fps / 16.7 ms, 0 dropped frames on M1). Triangle split: terrain mesh 80,000 (1 draw); **ecosystem 91,270 tris / 1105 instances / 29 draws**; structures 31,586 tris / 10 instances / 9 draws; **fauna 18,252 tris / 191 instances / 6 draws** (grazers 15×140, fish 120×~11, birds 56×~30, rays 2×~63, mossback 1×~305); ships 2,740 / 4 draws. The fauna — the creatures players are asked to care about — receives **7 % of the triangle budget** and **~5 % of draw calls**. The models are not limited by the engine; they are simply under-built.

**Also logged in v0.41.1 (technical/UX residue that touches model presentation):**
- Top-bar chip label is now `Lights` → reads **"1 LIGHTS"** on every gameplay screenshot (`index.html:98`; was `CARRIED` in v0.41.0) — grammar regression.
- Adaptive scaler still drops to **PR 0.67 at boot** and **0.60** after a teleport/scene rebuild during a 14 s review, i.e. every close-up in normal play is soft unless the player waits ~5 s for recovery (see v0.41.0 rescore §4.1; unchanged root cause `app.js:4588-4616`).
- Some fauna arrays rebuild on streaming: teleporting re-rolled the grazer list (positions changed between probes) — props are re-generated per active cell, so a grazer cluster can be replaced when cells stream (`rebuildActiveProps`, `fauna.js:1436`).

---

## 1. Rubric score table

| # | Area | Score /10 | One-line verdict |
|---|---|---|---|
| 1 | Player scout ship model & material craft | **5.5** | Readable delta-wing toy plane; flat plank wings, glowing disc engines, zero paint/wear breakup at macro. |
| 2 | Terrestrial megafauna (mossback colossus, reed grazers) | **4.0** | Strong concept silhouette at 37 u, but tube neck + ellipsoid body + column legs, no joints or gait; grazers are pale stick-legged goats; and the colossus shrinks to 56 % then culls at 18 u. |
| 3 | Sky megafauna (dust-drifter sky rays) | **4.5** | Good far silhouette (manta + cephalic horns + tendrils); 4-sided box body, 2-row flat wings, unlit dark slab from below, black-square spark artifact overhead. |
| 4 | Small fauna (fish, skimmer birds, jellies, fireflies) | **4.5** | Cheap and coherent (6 draws / 18 k tris for 191 instances); fish are 35-vert darts, birds read as dark paper bats, jellies are single bell+ribbon instanced props. |
| 5 | Hero flora geometry (parasols, fan trees, fiddleheads, set pieces) | **5.0** | Parasol tree = stacked flat scalloped discs on a bent trunk; ribbed fans read as agave rosettes; flat blades, no volume/underside/subsurface at close range. |
| 6 | Groundcover, reeds, lilies, rocks & botanical density | **5.5** | Dense and varied (1105 instances, 29 draws); reads painterly at chase distance, but cream dots look like confetti, big leaf plates look like pancakes, rocks are dark blobs. |
| 7 | Structures (beacon, pavilion, bridge, ruins/observatory) | **5.0** | Beacon is a totem with a nice particle arch; bridge is two thin arcs + vines with no deck/ribs/abutments; ruins are huge untextured grey ribbons that dominate the lens. |
| 8 | Landmark peaks / terrain rock forms & terrain-as-model | **6.0** | Painted strata + contour lines are the best-looking "model" in the game; peaks are simple cones/needles, rock detail is painted not sculpted. |
| 9 | Scale, staging & pop behavior (dinosaur shrink, camera clearance, LOD, photo close-up) | **2.5** | Colossus shrinks 100 % → 56 % → 0 at 18 u; photo orbit clips through terrain; rays fill the frame as a dark slab; sector-boundary pop. |
| 10 | Overall model craft vs Scavengers Reign | **4.5** | Concept-strong, execution-weak: procedural primitives with vertex paint, no hand-drawn anatomy, no tactile gouache surface, not close-up credible. |
| | **Overall** | **4.7** | |

---

## 2. Per-asset deep dive

### 2.1 Player scout ship — 5.5 / 10
**Built in:** `app.js:1205` `// Ship geometry (Kite-class scout, nose toward -Z)`, player group at `app.js:1314`.
**Screenshots:** `j4-31-ship-macro-rear.png`, `j4-32-ship-macro-side.png`, `j4-12-ship-photo-zoom.png`, `j4-30-ray-photo-below.png` (top-down).

**What works**
- Instantly readable silhouette from behind and above: delta wing + three cylindrical thruster pods + dorsal fin + tan winglets + two cargo boxes. Reads "small scout craft" at any distance (also as ghost in other modes).
- Palette sits in the valley: mint hull, cream wings, tan accents. Hard-surface symmetry is allowed by `docs/art-direction.md` §2.
- Cheap: ~2.7 k tris for the 4 ambient ships; player ship + trail + fireflies fit in a handful of draws; no z-fighting seen.

**What fails (macro + side, `j4-32`)**
- **Flat plank wings**: wings are extruded thin slabs with zero airfoil camber, thickness taper, or scallop; the wing-tip "winglets" are paper triangles with a hard crease, reading as cardboard fins.
- **Three glowing discs dominate**: rear view is 60 % three flat emissive circles with crisp rings — looks like a flashlight toy, not engine nozzles with depth, petals, inner turbulence or heat gradient. They blow out the hull paint.
- **No surface design**: single-colour vertex bands on smooth low-poly tubes; no paint patches, hand-painted edge wear, ink contour that varies with view, panel seams, or signature mark; the tan boxes hover as separate simple cubes (visible seam) instead of being strapped/socketed.
- **Toy proportions**: fuselage is a short fat dome (almost a tin can) with a vertical fin like a shark fin; cockpit/glass reads as a dark blue wedge with no frame, pilot hint or reflection.
- Thin wing trailing edges alias/shimmer at PR < 1; at native PR facets are clean but faceted (12–16 side cylinders).

**Redesign spec to 8+**
1. `app.js:1205` replace the wing box/extrusion with a **lofted gull wing**: 6 spanwise sections (root chord 2.6 u → tip 0.9 u), each with a cambered 5-point profile (leading edge round, 12 % thickness, trailing-edge 1.5 %), 4° dihedral + 6° sweep, tip feather/tri-blade winglet (0.55 u, 3 tapered blades) instead of a single triangle. Smooth normals via computed vertex normals.
2. **Thruster pods**: keep 3-nacelle layout but 3-section cowl (inlet ring with 8 petal flaps, body, scalloped nozzle at 12 segments), inner emissive cone recessed 0.35 u so the glow reads as depth; drive emissive intensity with throttle/boost (`boostAmount` already computed) through the material uniform instead of a constant white disc. Add 2 thin intake fins per pod.
3. **Paint craft**: give hull vertices a 3-tone gouache breakup driven by a cheap 3D value noise on position (large sage/cream patches + darker underside + sun-bleached dorsal stripe), plus an ink-rim contour shell (`uRimInk` already exists in the fauna/flora shaders) at 0.035 u thickness; strap cargo with 2 dark bands and a tiny lantern hung under the left wing (ties to the `lantern` emblem).
4. **Cockpit**: replace the wedge with a 6-segment teardrop glass dome, thin cream frame ribs, faint coral canopy emblem; emissive pilot-glow dot for readability at distance.
5. Add subtle animated antenna flag/tassel (2-bone ribbon, 6 tris) on the tail that flutters with speed — sells "handmade and alive" in chase view for near-zero cost.
**Acceptance:** at photo zoom 4.5 u: nozzle inner cone visible, ≥ 3 distinct paint tones on hull + 1 ink rim; wing thickness at tip < 30 % of root; no flat plank faces visible from front/side; ship reads as alien craft (blind A/B silhouette + paint vs current).

### 2.2 Terrestrial megafauna — 4.0 / 10
**Built in:** `fauna.js:945-1073` `buildColossusGeo()` (mossback, 916 verts merged into one instanced mesh `fauna:mossbacks`), `fauna.js:560-660` `buildGrazerGeo()` (reed grazer, 420 verts, 15 instances); placement `sectorColossus()` `fauna.js:1399-1434`, `generateCell()` grazer spawns ~`fauna.js:1210-1240`; per-frame `updateGrazers()` `fauna.js:1556-1627`, `updateColossus()` `fauna.js:1791-1840`.
**Screenshots:** `j4-03-colossus-d40.png`, `j4-20-colossus-37u-fullsize.png`, `j4-21-colossus-37u-photo-zoom.png`, `j4-22-colossus-20u-shrunk.png`, `j4-23-colossus-20u-photo-zoom.png`, `j4-24-colossus-12u-gone.png`, `j4-25-grazer-close-chase.png`, `j4-26-grazer-close-photo.png`, `j4-03-colossus-d19_5.png`.

**Mossback — what works**
- The **concept** is strong at 37 u: a mushroom/lichen shell dome with coral growths, an S-curved long neck, small beak head with swept horns, glowing throat sac, pillar legs. It reads as a "walking ecosystem" in one glance (`j4-21`). That silhouette is worth protecting.
- Cheap: ~305 tris per instance, one draw call; throat/eye sparks are additive points that track instance scale; slow breathing scale + nod/sway sells "there is a giant animal over there" at distance.

**Mossback — what fails (close-up at 37 u full size and 20 u shrunk)**
- **Anatomy is assembly-line**: body is `ellipsoid(2.3,1.45,3.25)`; neck is a 5-point `sweepGeo` with radius 1.22 → 0.54, constant circular cross-section, no throat/neck ridge, no shoulder or chest mass, no transition where neck meets body (tube emerges from the ellipsoid at a hard crease); legs are 4 identical 4-ring tapered columns with **no knee, ankle, foot or toe**, not even a bulge for the shoulder/hip; tail is a 3-point taper; head is a 0.8×0.68×1.12 ellipsoid with a 3-point horn pair.
- **No articulation, so no gait**: `updateColossus` moves one rigid matrix per animal (`mesh.setMatrixAt(count, dummy.matrix)`). All four legs are frozen in a square stance; there is no walk cycle, no step bob, no neck reach, no weight shift; the whole animal only rocks ±0.045 rad. It translates at 0 because it's stationary (`wx = g.x + sin(...)*0.6`), so it's a statue that breathes — at 20 u you can see the legs never plant.
- **Surface**: shell is a 14×8 partial sphere with radial stripe painting baked into vertex colours (`c2.multiplyScalar(0.78+0.22*|sin(ang*4)|…)`), so plate bands are *shader-like stripes*, not sculpted plates; growths are straight `ConeGeometry` spikes; the neck colour code has a dead term (`-y*0.0`) and paints moss on a constant `|x|<0.55` band, producing a hard vertical seam visible in `j4-21`/`j4-23`.
- **Scale reads "large cow", not colossus**: 10.6 u tall at scale 1.0 ≈ 2.6× ship length; at 37 u it only slightly outsizes the scout; the user's complaint is partly this: it doesn't feel *colossal* even before it shrinks.
- **The shrink/cull** (see §0, §3). At 20 u it is 56 % size and mostly hidden behind river plants; at 17.6 u it is gone. There is no close-up of the mossback possible in normal play.
- `sectorColossus` slides to a fallback `zz` offset when `canPlaceGround` fails, and picks `side` from `wallSide`; in `j4-23` the shrunk colossus sits in the planting bed at the river bank with legs half-sunk behind reeds (grounding is only `terrainHeight - 0.05`, feet are flat, no foot depression).
- `rebuildActiveProps` includes `prev` colossus only when `|prev.z - ship.z| < 95` (`fauna.js:1448`), so there is a second pop at sector boundaries (~95 u) when the previous animal is dropped.

**Grazer — what works**: small herding quadruped silhouette (long neck, horn pair, lantern sac, tail tuft), colour bands cream→sage, herds of 3–6 along the river, cheap (140 tris). At 6–10 u a herd reads as "alien gazelles".

**Grazer — what fails (`j4-26`, `j4-25`)**
- **Body = ellipsoid(0.42,0.36,0.66) + tube neck radius 0.18→0.086 + stick legs radius 0.085→0.045**: at 4 u it is a smooth pale llama with sausage legs, no shoulder/haunch, no fetlock, no hooves (colour-only "hooves"), no jaw/cheek/ear volume (ears are 2-point sweeps), no neck-to-chest blend, no ribs/back ridge.
- **Face is blank**: eyes are only additive sparks (`sparkEye`, allocated in `rebuildActiveProps`), so in daylight/zoom the face has no sockets, nostril or eye geometry; in `j4-26` the head is a cream blob with antenna-like horns.
- **No animation**: `updateGrazers` bobs whole matrices (`sin(time…)` offsets in Y + tiny yaw); no leg swing, no head-down grazing pose, no ear/tail motion, no hop.
- Grazer list changes after streaming (teleport re-rolls cells), i.e. no stable world identity for a herd you just saw.

**Redesign spec to 8+**
1. **Colossus scale & anatomy (fauna.js:945)**: raise `g.scale` base to **1.30–1.55** (≈ 14–16.5 u tall); lengthen the body to an 8-station loft (chest 2.9 u wide → hips 2.3 u), add **shoulder hump** and **hip/haunch masses** (two ellipsoids 1.5×1.3×1.7 at ±1.55, y 2.5, z ±2.2), and blend the neck with a 3-ring flared base (radius 1.9 → 1.25) that enters the chest at z +2.2.
2. **Legs with joints**: 5-station swept leg: shoulder/hip (r 0.95) → knee (r 0.62, forward +0.25 u) → hock/ankle (r 0.40) → foot pad (r 0.72, 10-sided, flattened y 0.18) → 3 toe wedges; rear legs with backward hock. Split the merged geometry into **two parts** (front+body+neck+head, rear+tail+legs? better: 3 rigid groups per animal so you can animate) — or keep single merged mesh for instancing and bake a **leg-swing via vertex shader** using an `aPart` attribute (part 1 = front-left leg, 2 = front-right, 3 = rear-left, 4 = rear-right, 5 = neck, 6 = tail): the fauna shader already has `aPart`/`aFlex` for rays, reuse it: legs rotate ±0.18 rad at 0.55 Hz with diagonal pairs, neck nods 0.06 rad at 0.25 Hz, tail sways. This gives a real walk cycle without multi-mesh draw calls (still 1 draw call).
3. **Shell as plates, not stripes**: replace single hemisphere with 5–7 overlapping scalloped plate shells (each a lofted arc segment with 0.12 u lip thickness, arranged along the spine from z −3.8 to +2.6, widths 2.4→3.8→2.6), 6–8 plate bands painted via vertex colours as light/dark plate + lichen crown; growths: replace `ConeGeometry` with `lantern` caps (parasol mini roofs, 6-seg, 0.55–0.9 u) in 3 clusters + 2 hanging vine strands (use `buildVineGeometry` pattern from ecosystem.js) on the shell edge for the "walking ecosystem" read.
4. **Head**: add lower jaw/beak (2-seg wedge), brow ridges (2 small lofted wedges), cheek frill (3-fan), visible eye spheres with dark pupil ring (geometry, not only spark), nostril indentation via darker vertex colour; horns as 4-point S-curves with taper 0.26→0.05.
5. **Material**: switch mossback from flat vertex paint to the gouache shader with **ambient occlusion baked into vertex colour** (darken by `smoothstep` between legs/belly/shell overlap) and a 0.03 u ink rim; add macro value noise (3-octave hash on world pos in vertex shader) to break flat gradients into paint patches.
6. **Grazer**: new 620-tri skeleton: body 8-station loft (chest 0.44 → waist 0.36 → rump 0.40), haunch + shoulder ellipsoids, neck 4-ring flared base, head with wedge muzzle + jaw + eye sockets + 3-blade leaf ears; legs 4-station with knee/hock/foot; add `aPart` shader gait (diagonal leg pairs ±0.28 rad at 1.6 Hz when moving, and a "graze" mode where neck pitches down 0.5 rad and front legs splay when `g.graze` timer is active). Use the graze field already stored on colossus (`graze: 0.5+rng()*0.5`) for the same behaviour.
**Acceptance:** at 20 u, colossus fills ≥ 45 % of frame height at FOV 72 and is still visible; leg swing amplitude visible over 2 s; at 6 u grazer shows eye + jaw + 4-joint legs; per-instance tris ≤ 1.4 k colossus / ≤ 650 grazer; still 1 draw call each.

### 2.3 Sky megafauna — dust-drifter sky rays — 4.5 / 10
**Built in:** `fauna.js:801-944` `buildRayGeo()` (189 verts), `updateRays()` `fauna.js:1764-1790`, `rayPose()` `fauna.js:1728-1762`.
**Screenshots:** `j4-21` (ray upper-right), `j4-12-ship-photo-zoom.png` (top-right cluster), `j4-03-colossus-d19_5.png` (overhead dark slab + black square), `j4-28-ray-chase.png`, `j4-29-ray-photo.png`, `j4-30-ray-photo-below.png` (top-down after orbit).

**What works**
- **Far silhouette is the best in the fauna**: manta planform with scalloped trailing edge (span 9.6 u each side, 19.2 u total) + twin forward cephalic horns + 5 trailing tendrils 8–11.5 u with a flex shader (`aPart=2`), 4 additive glowing back spots; at 40–90 u against the sky it reads as a living sky ray (`j4-21` top-right, `j4-28`). Wing-tip flex grows as `pow(t,1.15)` so tips lag the body. Body stations produce a fine tapered planform.
- Subtle bank/pitch from `rayPose` and a slow breathing scale; two rays per valley stretch read nicely as a "pod".

**What fails**
- **Body is a 4-sided ring loft** (`ring = top,right,bottom,left` per station) → a diamond cross-section, zero lateral curvature, hard horizontal crease down the flank; computeVertexNormals gives split/flat shading on 8 tris per segment; from below it is a long flat-bottomed lozenge.
- **Wings are 2 quad rows per side across 5 spans (3 rows: leading ridge, mid, trailing)** → 16 quads total per wing: the leading edge is a razor line, there is **no thickness, no underside**, and the whole wing bends as hard flat facets. When banked/seen edge-on, wings disappear into hairlines; from below the wing paint is only in the `mid` row so the underside is flat dark.
- **From directly below it is an unlit dark slab**: only `uRim` + half-lambert mixing; underside palette `C_RAY_BELLY` still goes near-black in shade, and there are no belly markings, gills, mouth or eye so it reads as a hang-glider. `j4-03-colossus-d19_5.png` shows it filling the top third of the frame as a huge dark polygon with **a small black square** (the additive back-spot quad rendered black when the point sprite clips / alpha fails) — this is a visible rendering artifact right over the ship.
- **Tendrils are 2-vertex-wide ribbons (1 quad strip, 5 segments)**: invisible edge-on, uniform width taper, no secondary curl, all in one plane.
- **No tail-to-body blend**: tail is a 3-point sweep plugged into a square torso; horns are 3-point cones floating 0.7 u off the nose sides (`sector` gap visible in top view).
- **Staging**: ray altitude 35–40 u, always above the ship; they cross the frame at the top and exit, never descend below ~30 u, so you never see a ray against the horizon or near the river. `sx` in `rayPose` is ±14–20 u corridors; no reaction to the ship (no avoidance, no curiosity).
- **Pop**: rays are always in the pool (`VISITOR`/ray count 2) so no pop, but spawn at high altitude behind fog; acceptable.

**Redesign spec to 8+**
1. **Body**: replace 4-ring loft with 8-point elliptical rings (top, upper L/R, equator L/R, lower L/R, bottom) across the same 6 stations + 2 extra nose stations; flatten belly 0.55× and add a slight keel; add a mouth slit (dark wedge at z 4.2, x 0, y −0.15) and two small eye spheres at ±0.55, z 3.3 with a dark iris ring; add 3 gill slits per side painted dark on the flank.
2. **Wings as 4-row cambered surface with thickness**: rows = leading-edge tube (r 0.12→0.04 swept along span as separate thin tube), top surface (2 rows), trailing edge, underside (1 row mirrored, 0.12 u below) closed with an edge strip; 8 spanwise sections; add 3 **wing finger ribs** (raised 0.06 u ridges as vertex displacement along span at 35 %, 60 %, 82 %); scallop trailing edge with 0.45 u lobes and hanging fringe (6 short ribbon strips per wing, 2 verts each, flex shader). Result: ~700–900 tris, still 1 draw call.
3. **Belly & markings**: brighten `C_RAY_BELLY` 1.35× with warm coral underlight; add 3 rows of lantern spots on the underside (vertex-colour rings, not just additive sparks) and a darker dorsal saddle band; switch the additive back-spot quads so they never render black: clamp alpha `smoothstep(0.05,0.25,a)` in the point fragment shader and `discard` when `a < 0.02`; optionally replace back-spots with emissive vertex colours on the wing (cheaper, no quad artifact).
4. **Tendrils**: 3-vertex-wide ribbons (left/center/right) with center raised 0.08 u, 8 segments, non-planar curl (`sin(ph+u*4)` in x and y), width taper 0.16→0.03, and `aFlex` amplitude 1.5× at tips; add 2 shorter pectoral streamers near the horn roots.
5. **Staging**: give each ray a **descent arc**: every 40–60 s, dive from 38 u to 16–20 u over the river for ~8 s (pitch −0.25 rad, speed 1.3×) then climb back — the ray becomes a close pass-over event (with a soft shadow blob on the terrain via a dark vertex-alpha decal or a point light on the river) instead of permanent sky furniture; when the ship is within 25 u, bias the ray laterally away by ≥ 8 u so it never fills the lens from directly above; add a HUD "Seen" sparkle only once per ray.
6. Camera clearance: if a ray is within 12 u horizontally of the ship's camera and above it, push its altitude +6 u.
**Acceptance:** from directly below at 20 u a ray shows belly colour + markings + visible wing thickness (no flat black slab, no black square); wings have closed leading edge; tendrils visible from front/back/side; ~900 tris ≤ 1 draw call; close-pass event occurs within 90 s of flying.

### 2.4 Small fauna — fish, skimmer birds, jellies/fireflies — 4.5 / 10
**Built in:** `fauna.js:661-737` `buildFishGeo()` (35 verts, 120 instances), `fauna.js:738-800` `buildBirdGeo()` (91 verts, 56 instances, `birdFlexMat` wing-tip flex), fireflies `updateFireflies()` + `spawnFireflies` in cell gen, points-based; ecosystem jellies: `ecosystem.js:1036-1141` `buildJellyBell()`/`buildJellyTendrils()`.

**What works**
- Fish: slim lozenge with forked tail + dorsal/pectoral fins as flat tris, river schools read as glittering movement in the water; 11 tris each — excellent budget.
- Birds ("skimmers"): manta-wing 2-segment wing with flexible tips (flex shader), tail streamers; flying in flocks around the arch/beacon creates the "alien flock" beat; `j4-26` upper shows them as dark V-darts, acceptable at distance.
- Fireflies: additive sparks orbiting the ship/swarm; 6 draw calls total for all fauna; palette driven by shared `colors`.

**What fails**
- **Birds are paper darts**: single flat sheet wings, no body volume (probably a small wedge), no head/beak; seen against bright sky they are dark silhouettes with 3–5 facets, and when close (arch flies) they read as bats/leaves, not creatures (`j4-26` top cluster). No wing camber, no tail fan.
- **Fish have no eyes, no body roundness, no animation** beyond rigid instance translation/heading; the vertex count 35 allows at most a 4-sided body. At the river surface from 8 u they are barely legible as fish.
- **Jellies**: bell + tendrils as two instanced meshes; from ground/air they read as glowing hanging lanterns, fine at distance; bell is likely an 8-seg half-sphere with no interior lip/ribs.
- **No shadows or contact cues** for any small fauna; fish don't ripple the water (if `terrainUniforms.uRipple` exists, only ship uses it).

**Redesign spec to 8+**
- Fish (`buildFishGeo`): 5-station body loft with 6-sided rings (≈ 120 tris), belly lighter, dark eye dots painted in vertex colour at head sides, taller sail dorsal + 2 pelvic fins, forked tail with 2 lobes (6 tris); add shader wiggle along `aFlex` tail (reuse `aPart`), so schools undulate. Acceptance: at photo zoom 6 u a fish shows eye + fins + curved tail; ≤ 160 tris.
- Birds (`buildBirdGeo`): 7-station body (head, neck pinch, chest, tail root), 3-row wing per side with camber + 2 finger scallops, tail fan (2 tris), beak cone; ~180 tris; wing flex stays. Acceptance: at 15 u bird reads as a creature with head/tail, not a dart.
- Jellies: add inner bell lip ring + 4 radial ribs, 2 longer oral arms with wavy width, bell pulse via scale-y breathing already driven by instance matrix; acceptance: bell underside not empty at 15 u looking up.

### 2.5 Hero flora geometry — 5.0 / 10
**Built in:** `heroes.js:339` `buildParasolTree()`, `heroes.js:525` `buildParasolSapling()`, `heroes.js:612` `buildLumenTuft()`, `flora.js:295` `buildBroadleafTree()`, `flora.js:454` `buildRiffFan()`, `flora.js:510` `buildFiddleFern()`, `flora.js:220` `buildReedClump()`, `flora.js:643` `buildLilyCluster()`; `ecosystem.js:692` `buildFanGeometry()` + `buildArchGeometry()` roots, `buildVineGeometry()`.
**Screenshots:** `j4-07-grazer-approach.png`, `j4-12-ship-photo-zoom.png` (parasol right of centre), `j4-23-colossus-20u-photo-zoom.png` (left tall frond), `j4-26-grazer-close-photo.png` (reeds right + foliage).

**What works**
- **Silhouette variety is real**: parasol trees (stacked scalloped caps on bent trunks), tall ribbed fan/pine-like fronds, pinnate fern trees, reeds with brown cattail heads, lily pads, mushroom clusters — the canopy reads as designed, not random; hero parasol at right in `j4-07`/`j4-12` is instantly "Scavengers Reign-ish mushroom tree".
- Scalloped rims & leaning trunks follow `docs/art-direction.md` §1-2; palette bands and moss gradients make the wall of green feel painted at chase distance.

**What fails**
- **Parasols are literally stacked discs**: 3–4 flat scalloped pancakes with a visible gap/edge, zero dome height, no underside ribs, no rolled lip, trunk is a 3-point tube with same radius top/bottom; from the side (`j4-12` right) it is a "pancake stack on a pole", and the top disc floats slightly above the one below.
- **Blades are flat ribbons**: fiddleheads/ferns/fan leaves are single-sided or zero-thickness extrusions with 2–3 segments; big foreground fan in `j4-23` left shows parallel strips that self-intersect the ship and look like cut paper; no curl/spring in the fiddlehead beyond whatever vertex bake, no veins/raised midrib.
- **No transparency / translucency**: leaves render opaque with the same gouache as trunks; no backlit rim or thin-leaf translucency term to make them glow at dusk, no alpha cut, no ink contour at hero edges.
- **Self-shadow / ambient occlusion is missing**: stacks and fronds are uniformly lit top to bottom; undersides are the same value as top faces (only a global gradient). That is the biggest reason they read "plastic" at 5–15 u.
- Giant set pieces (arch roots, wisteria curtains, giant fronds) are thin tubes/ribbons; the arch in `j4-28`/`j4-34` reads as bent wire rather than a rooted botanical megastructure (no flare at ground, no root buttresses, no bark).

**Redesign spec to 8+**
- `buildParasolTree`: rebuild each canopy tier as a **dome cap**: 12-segment scalloped rim (r = 2.3 u, alternating radii ±0.12 u, 12 lobes), apex height 0.9 u, rolled lip ring (0.10 u tube along rim), 12 underside gills as 6 radial quads each (24 tris) painted warm dark, 3 tiers at y 3.6/5.4/7.0 with radii 2.4/1.8/1.15 and slight offsets; trunk 6-station S-curve with 1.55× flared base (knee roots: 3 short curved buttress sweeps), 8-sided; underside AO: darken vertex colour by `1 - 0.45*exp(-(rim_z))`… simpler: multiply underside vertices by 0.72 and gill vertices by 0.55.
- `buildRiffFan`/`buildFiddleFern`: give every blade a **V-fold cross-section** (3 verts: left, raised center ridge +0.06 u, right) so ribs catch sun; taper to a point, add a 8-point curled tip on fiddleheads (spiral radius 0.35 u); thickness via duplicate back faces only on hero LOD; pick a lighter yellow-green tip gradient and a 8 % backlight translucency term in `foliageMat` (`dot(n, -view)` * tip colour) so leaves glow when between camera and sun.
- Add **hero ink contour** on parasol/fan hero meshes (reuse `CONTOUR_VERT` approach at 0.03–0.045 u) to match the emblems and creatures.
- Arch roots: add root flare + 2 buttress wings + bark band vertex colours (`sin(y*8)` ridges via radial radius modulation in `sweepGeo` radiusFn).
**Acceptance:** parasol at 8 u shows dome height, rolled rim, gill underside, scalloped shadowed rim, trunk flare; fiddlehead at 6 u shows curled tip and V-rib highlight; triangle delta ≤ +35 k in ecosystem (currently 91 k; stay under 130 k at high tier or trim far-LOD instances).

### 2.6 Groundcover, reeds, lilies, rocks & botanical density — 5.5 / 10
**Built in:** `ecosystem.js:692-1300` (`buildFanGeometry`, `buildMushroomStems/Caps`, `buildArchGeometry`, `buildVineGeometry`, `buildTuftGeometry`, `buildFernGeometry`, `buildRockGeometry`), `flora.js:561` `buildGroundCover()`, `flora.js:580` `buildAmberFungus()`, `flora.js:405` `buildDryRosette()`, `flora.js:712` `buildShelfFungus()`, `flora.js:673` `buildGeodeSpire()`.

**What works**
- Density and rhythm: 1105 ecosystem instances / 29 draws cover slopes, banks and riverbed in a readable composition; cream flower dots create a painterly meadow texture at 30–80 u; river lilies (disc clusters) and reed clumps frame the waterways (`j4-07`, `j4-23`); mushrooms/parasol clusters and dry rosettes vary the mid-tier; palette follows region tints.
- Very efficient: 91 k tris across 1105 instances (~82 tris/instance).

**What fails**
- **Flat "polka-dot" meadow**: the yellow-cream ground dots are bright uniform ellipses scattered with near-equal size/spacing across every surface, reading as confetti/spotted fabric rather than flowers (`j4-03`, `j4-23`); they ignore slope and shade; no stems.
- **Pancake leaf plates**: broadleaf canopies / ground fan plates are large flat scalloped discs lying at ground level (`j4-16` foreground, `j4-23` right) that look like green lily pads / floating carpets; they pop against the terrain with visible hard edge and no thickness.
- **Rocks** are low-poly spheres squashed into dark brown lumps (`buildRockGeometry`), identical material to soil, no strata or wetness, no boulder clusters; they read as dirt mounds.
- **Reeds** are parallel thin sticks with a brown cylinder head — fine at 20 u, crude at 4 u; lilies are flat discs with no notch/stem/pad curl; ferns flat.
- Some foreground plants intersect the ship camera (giant fan in `j4-23`/`j4-32`) because there is no keep-out radius for large instances around camera or the ship; the world pops through the hero.
- No wind flutter / secondary motion is visible on ground cover in screenshots; everything is rigid instanced (except vines?), so the meadow is static except for water.

**Redesign spec to 8+**
- Ground dots → **flower tufts**: replace point ellipses with a 3-blade rosette cluster + 2 tiny height-varied bloom heads per clump (14–20 tris), scale variance 0.5–1.4, and break the uniform density with a 2-octave noise mask in `generateCell`/placement (clustered patches 6–10 u across, 35 % bare patches) + tint toward region accent (apricot/rose) instead of uniform cream.
- Broadleaf plates → cup-shaped parasol leaves: lift the rim 0.12–0.25 u (lathe ring), add underside darkening and a center stem; half the count, 1.4× size variance.
- Rocks → 3 rock archetypes: faceted boulder (icosahedron subdiv 1, deformed 5-station noise + 4 vertex-colour strata bands + moss cap on top vertices), flat slab stack (3 tilted slabs), pebble cluster (5 small); roughness via vertex colour; place in clusters near cliff feet and riverbanks.
- **Camera/ship keep-out for big flora**: `generateCell` must reject fan/arch/parasol instances within 2.2 u of the river centreline corridor the ship uses (already `riverMargin`; widen for visual clearance) — this removes foreground clipping.
- Wind: add `uWindTime` phase per instance (`instanceMatrix` seed or vertex shader using world pos) bending blade tips by 0.04–0.10 u at 0.6 Hz; cheap.
**Acceptance:** at 8 u the meadow shows distinct flower clusters with stems, cup leaves with dark undersides, and rocks with strata; no big leaf plate within 3 u of camera path over 60 s flight; tuft/rock triangles ≤ 40 tris each; under 120 k eco tris.

### 2.7 Structures — 5.0 / 10
**Built in:** `structures.js:992` `buildBeacon()`, `:1185` `buildPavilion()`, `:1382` `buildBridge()`, `:1548` `buildRuins()`; instancing `structures.js:1754-1755`; glow batch shared.
**Screenshots:** `j4-16-beacon-photo.png`, `j4-15-beacon-approach.png`, `j4-34-bridge-chase.png`, `j4-35-bridge-photo.png`, `j4-35-ruins-photo.png`, `j4-28-ray-chase.png`, `j4-26-grazer-close-photo.png` (arch background). (Pavilion exists in the `structures` list but was not individually photographed in this pass.)

**What works**
- **Beacon shrine** has the strongest identity: a cream totem/lantern tower with a flared bud/leaf crown at the top, emissive core lights, flanked by **two huge curved rib "particle arcs"** (stippled dot arcs) that frame the tower from far away and read as a hand-drawn halo (`j4-16`). It is the one structure that looks designed for this world.
- **Bridge**: twin thin arcs spanning the canyon with hanging vine strands — from chase distance (`j4-28`, `j4-26`) it is an elegant "rib bridge" silhouette, big scale, good landmark function.
- Structures are batched: 31.6 k tris, 10 instances, 9 draws; glow in one shared batch.

**What fails**
- **Beacon close-up**: geometry is hard-edged stacked blocks/cylinders (octagonal shaft, box brackets, cone-ish petals) with flat cream fill; no carved bands, no runes/lantern niches, no moss/weathering, no ink rim; at 26 u in photo mode it looks like an unfinished white toy pagoda half-buried in mushroom props (`j4-16`).
- **Bridge = 2 bent tubes + lattice strip + vines**: zero deck, no rib arches under, no abutments merging into terrain (the arcs simply dive into grass), uniform tube radius (no taper, no doubled ribs/trusses), no traffic/scale detail; at close range in `j4-35-bridge-photo`/`j4-28` it reads as two coat-hangers with string.
- **Ruins/observatory**: `j4-35-ruins-photo.png` is dominated by **4–5 giant flat dark-grey ribbons** arcing across the entire frame with hard polygonal elbows, zero texture/paint/ink, no connection to the terrain visible, no cut pattern/openings; they intersect the ship's view and look like bendy plastic extrusions. The observatory dome sits half visible right of them. This is the most "unfinished placeholder" asset in the build.
- **Pavilion** (seen only from distance in earlier rounds' shots — not inspected here) shares the cream-block kit.
- Intersections: structures do not carve terrain — bases meet slopes with hard intersection lines (visible at beacon base under foliage and the bridge right abutment in `j4-28`).

**Redesign spec to 8+**
- `buildBeacon`: keep silhouette; re-carve shaft as 12-sided lathe with 3 ring collars, 4 lantern niches (emissive insets 0.22 u + dark bronze frames), carved spiral band via radial radius modulation (`r + 0.05*sin(y*6 + ang*2)`), top crown as 5 petal leaves with V-fold + center vein, base plinth with knee-root buttresses merging into a painted moss skirt (vertex colour darkening at y<0.6); add ink rim shell; add 2 floating lantern orbs on the particle arc.
- `buildBridge`: add a **ribbed deck**: 9 pallet slabs (1.6×0.18×2.6 u) laid along a catenary y = arc − 0.5, 2 rails (tapered sweeps r 0.14→0.09), 7 vertical hanger rods from arc to deck, 2 abutment pylons (tapered lathe, r 1.4→0.9, height 3.2 u, moss skirt) + root flare into terrain; arcs get **double-tube with lattice strips** (like current top strip but on both ribs) and taper 0.42→0.24 u; keep vines. Paint: cream/tan stone with teal shadow and rust-orange lichen patches at joints (vertex colour noise).
- `buildRuins`: replace flat ribbon extrusions with **ribbed spinal arcs**: each rib is a 10-segment tapered loft (r 0.9→0.35) with 5 vertebra collars (short fat rings) and 6 pairs of short curved rib teeth (0.7 u) growing off the inner side; paint desaturated slate-teal with cream sunlit tops and rust streaks (vertex colour by normal.y + noise); add 3 broken segments (jagged end caps, not clean cuts) and 2 hanging cable/vine strands; ground the two ends in broken plinths (lathe 2.2 u radius) that enter the terrain 1.5 u. Keep them ≥ 30 u from river centreline so they never frame-fill the lane (they currently arc over the river).
- Add a simple **ground-skirt AO ring** (dark vertex-colour band on structure bases) and reject placement on slopes > 0.35 so bases don't float/clip.
**Acceptance:** at 22 u in photo mode, beacon shows ≥ 4 carved element types (collars/niches/band/petals) and no raw box faces; bridge has visible deck, hangers, abutments; ruins close-up has vertebra rhythm and paint strata, no flat grey ribbons; still ≤ 45 k tris total for structures (currently 31.6 k).

### 2.8 Landmark peaks / terrain rock forms — 6.0 / 10
**Built in:** `terrain2.js`, `terrain-shader.js`, `world.js` (`landmarkStop`, `landRand`, `terrainHeight`), `app.js` terrain mesh 200 segments high tier (80 k tris) + skirt.
**Screenshots:** `j4-01-title-veil-gone.png` (valley vista), `j4-26-grazer-close-photo.png` (mid peaks), `j4-16-beacon-photo.png` (cone spire right of beacon), `j4-28-ray-chase.png` (spire), `j4-05-colossus-photo-zoom.png` (canyon wall up close).

**What works**
- The painted strata, contour lines, moss caps and watercolour blotches in `terrain-shader.js` are the most convincing "model craft" surface in the game; canyon walls + river valley compose beautifully at chase distance and in the title shot.
- Terrain-as-model is a single 80 k-tri mesh at high tier: cheap for its look, 1 draw call, no cracks visible; peaks anchor the horizon.

**What fails**
- **Landmark peaks are untextured cones/needles**: the tall spire behind the beacon (`j4-16-beacon-photo`) is a smooth tan cone with a few faint contour lines and a uniform gradient — no cliff bands, no ledges, no cap rock, no scree base; reads as a cone primitive with the terrain shader.
- **No rock geometry at cliff feet / canyon flanks**: the terrain folds are smooth heightfield with painted strata; there are no ledges, overhangs, boulders or talus to give silhouette parallax up close; the "side wall" in `j4-05` is a smooth green-brown slope with contour stripes.
- **Strata are projected paint**: contour lines run straight through moss and grass bands without following rock/soil boundaries, giving a "topographic map" look on the grassy canyon walls in `j4-03`/`j4-23` (brown contour lines over green). At close range (j4-05) lines are slightly stair-stepped (PR dependent) and the surface is flat-shaded smooth.
- Waterline: river is a pale teal ribbon in the terrain shader with hard bank edge; no foam/wet darkening band at the shore.

**Redesign spec to 8+**
- Landmark peaks: add dedicated hero peak geometry on top of terrain (3 landmark archetypes: **strata mesa** with 3 stacked rim ledges; **split horn** with an off-axis leaning spire + broken shoulder; **arch tooth**), 600–1200 tris each, placed at `landmarkStop` anchors, sharing the terrain material but with own vertex-colour strata bands + vertical cliff streaking and a 0.05 u ink contour. Acceptance: at 80 u a landmark has ≥ 3 distinct silhouette breaks, not a cone.
- Terrain shader: mask contour lines by slope/rock weight (only on rock/soil, fade on grass/moss), add 2 octave value-noise break-up to strata edges, add wet band at `height ≈ waterLevel ± 0.3` (darker + slight desat), and a fine paper-grain dither (0.03 strength) so close-ups read as gouache paper rather than gradient.
- Cliff-foot geometry: scatter 20–40 faceted talus boulders (see §2.6 rock archetypes) per active cell near slopes > 0.5, plus 30–60 grass/shrub tufts on ledges; instanced with rocks in ecosystem (no new draw call).
- Add 3–4 horizontal ledge cuts to the canyon wall height function near `corridorHalf` (a stepped `floor`/terrace term) so the valley walls read as stratified rock, not a ramp.
**Acceptance:** at 40 u from a spire, ≥ 3 strata ledges + base talus visible; contour lines absent on > 60 % of grass pixels; terrain stays ≤ 85 k tris high tier.

### 2.9 Scale, staging & pop behavior — 2.5 / 10 (the user-reported bug)
**Code:** `fauna.js:1791-1840` `updateColossus()`, `fauna.js:1399-1434` `sectorColossus()`, `fauna.js:1436-1450` `rebuildActiveProps()`, `photo.js:238-255` `applyOrbit()`, `app.js:946-970` `teleport` (debug only), camera follow in `app.js` `CAMERA`.

**Failure log (measured live, `?debug=1`)**
1. **Colossus shrink + cull** (table in §0): `nearK = startedLike ? smoothstep(18, 36, hypot(dx,dz)) : 1;` → `if (nearK <= 0.02) continue;` → `s = g.scale * (0.55 + 0.45*nearK)` (`fauna.js:1804-1809`). Since `smoothstep(18,36,d) ≤ 0.02` at d ≤ 18.37 u, the animal is culled at 18.37 u; at 19.7 u it is 0.587/1.046 = 56 % scale. No alpha fade, no dither — a hard scale ramp + pop. Also applies **only when `startedLike`** (so the title screen shows it full-size, and the shrink starts only after "Begin flight").
2. **No camera clearance in photo orbit** (`photo.js:238-255`): camera position is pure spherical around the ship; at 24 u from a colossus near the canyon wall, photo mode put the camera inside rock (`j4-04-colossus-photo-24u.png`: 65 % of the frame is a dark terrain backface, ship visible through a slit; `j4-04` has `pixel ratio 0.67`). Chase camera in `app.js` has hull clearance for the ship but no spherecast for the camera vs terrain/wall in tight canyons (ship at alt 6 with wall 4 u behind → camera clips).
3. **Sector boundary pop**: `prev` colossus kept only if `Math.abs(prev.z - shipped.z) < 95` (`fauna.js:1448`) while the active sector advances every 150 u (`sector = Math.floor((shipped.z - 70)/150)`): a colossus behind you disappears mid-view at the boundary. `colossusProps` cap `COLOSSUS_CAP` also truncated (`fauna.js:1450`).
4. **Overhead ray slab + black square** (`j4-03-colossus-d19_5.png`): with the ray at ~35 u altitude and camera directly below, the ray's unlit underside fills the top third of the frame as a dark grey polygon; one of the four additive `sparkAlpha` spots renders as a **solid black square** (~34×34 px) below it. Cause candidates: additive point with zero/invalid alpha still writing colour, or the wing's back-facing glow spot quad; in either case a visible artifact when rays cross overhead.
5. **Grazer/fauna rebuild churn on streaming**: teleporting rebuilds `grazerProps` from active cells; the nearest-grazer set changed between probes (`[-7.1,19.2]` vs `[-11.3,-61.6]` etc.) — herds are not stable identities across streaming, and cluster placement is per-cell random so near a boundary a herd can disappear/re-roll within visible range (fog hides most of it, but not all; radius 104 high tier × 1.08).
6. **Foreground flora clips the camera/ship**: giant fan/leaf plates intersect the hull and fill the lens during photo orbit at river edge (`j4-23`, `j4-32`) — no keep-out for hero flora near the flight lane.
7. **Scaler punishes warps/rebuilds**: after teleports (scene rebuild) PR fell to 0.60–0.67 and stayed; real players see this after any hitch (startup, mode switch). Close-up screenshots required `resetScaler()` to be honest.
8. **Colossus grounding**: `gy = terrainHeight(wx,wz) - 0.05` with no slope adaptation, feet flat on slopes; in river-bank glades the lower legs are hidden by reeds, reading as sunk.

**Exact fix spec — kill the shrink, keep the awe**
```js
// fauna.js updateColossus(): full size at every distance, no scale ramp, no cull.
var wx = g.x + Math.sin(time * 0.05 + phase) * 0.6;
var wz = g.z + Math.cos(time * 0.04 + phase) * 0.5;
var s = g.scale;                         // never 0.55 + 0.45*nearK
// optional soft dissolve only in the last ~3 u, by DITHER not scale:
var ddx = wx - shipped.x, ddz = wz - shipped.z;
var d = Math.sqrt(ddx * ddx + ddz * ddz);
var fade = smoothstep(2.5, 6.0, d);      // 1 outside 6u, 0 inside 2.5u
if (fade <= 0.01) { /* keep spark slots zeroed */ }
```
- Replace `colossusMesh` material with one that supports a per-instance `aFade` (`InstancedBufferAttribute`, 1 float, updated per frame) and in `fauna.js` fragment shader do a **screen-door dissolve**: `if (aFade < 0.999 && hash(gl_FragCoord.xy) > aFade) discard;` — scale stays `g.scale`, the animal only dissolves when the camera is literally inside it. No scale change at any distance.
- **Camera clearance instead of hiding**: add `fauna.colossusAt(x,z)` returning `{x,z,r: 4.2*scale}`; in `app.js` chase-camera update clamp `camY = Math.max(camY, terrainHeightJS(camX,camZ)+1.4)` and push camera horizontally out of any colossus/large structure capsule; in `photo.js applyOrbit` accept `deps.groundAt(x,z)` from `app.js` and after computing the orbit position, do `camera.position.y = Math.max(camera.position.y, groundAt(camera.position.x, camera.position.z) + 1.2)` and, if the ray from target→camera crosses terrain, shorten `orbit.distance` to 70 % of the first blocked sample (8-step march). This fixes the `j4-04` terrain-backface fill and all wall clipping.
- **Scale to feel colossal**: `scale = 1.25 + rng()*0.35` (world height 13–17 u), glade placement ≥ 0.68 corridor half so the lane stays clear, and `g.x` offset ≥ 12 u from river centreline.
- **Streaming**: keep `prev` while `|prev.z - currentShip.z| < 170` (one full sector + margin) or select the two nearest sector colossi by |z − ship.z| with hysteresis band 12 u; never truncate an active one mid-view.
- **Rays overhead**: in `updateRays` / `rayPose`, if ray within 14 u horizontally of ship, lift base altitude +7 u and bank away; clamp underside shade (`C_RAY_BELLY` × 1.35) and `discard` additive spark when `alpha < 0.03`.
- **Foreground keep-out**: `generateCell` reject fan/arch/parasol candidates within `abs(x - canyonCenter(z)) < 3.4 + 1.1*scale` (river-lane keep-out) so no giant blade ever crosses the camera.
- **Grounding**: drop colossus/grazer y by sampling 4 foot points and using the min + tilt: align pitch/roll to terrain normal (quaternion from normal) within ±0.15 rad; sink feet 0.08 u.

**Automated regression tests (add to `scripts/`)**
1. `scripts/test-megafauna-staging.mjs` (pure, no browser): export `colossusStaging(dist)` from `fauna.js` (or duplicate formula import) and assert for d ∈ [0..200] step 0.5: `scaleFactor(d) === 1` (old code fails at d=18 → 0.55), `visible(d) === true` for all d; assert `rayLift(dx,dz)` ≥ +5 u when horizontal distance < 14 u; assert `prevKeep(dz)` true for |dz| < 170.
2. `scripts/megafauna-approach.mjs` (Playwright, `?debug=1`, headless): load → Enter → read `fauna:mossbacks` instance matrix; for D in [70,52,40,34,30,26,22,20,18,16,12,8] teleport to (col.x+5, col.z+D) facing it, wait 250 ms, read `mesh.count` and matrix scale; **assert `count === 1` and `|matrixScale/baseScale − 1| < 0.02` at every D**; assert projected apparent height `= worldH / (D−?)` strictly increases as D decreases (allow 5 % tolerance); assert no sample with `0.02 < scale/baseScale < 0.98`; screenshot `colossus-37u.png` & `colossus-20u.png` and assert pixel bounding-box height ratio ≥ 1.5× via canvas readback (or just matrix math). Also 24 photo-orbit positions at a wall-adjacent teleport (`col.x+8, col.z+12`): assert `camera.position.y ≥ terrainHeightJS(camX,camZ) + 1.0` and the back-face clip ratio (sample centre pixel dark-plane) is 0. Runtime < 25 s.
3. `scripts/test-model-budget.mjs`: load `?debug=1`, sum scene tris by top-level group, assert fauna ≤ 45 k, ecosystem ≤ 130 k, structures ≤ 48 k, total ≤ 270 k at high tier; assert `fauna.stats().drawCalls ≤ 8`.

### 2.10 Overall model craft vs Scavengers Reign — 4.5 / 10
Scavengers Reign's creatures/plants work because (a) every silhouette is **asymmetric, weighted and jointed** (heavy hips, thin ankles, hanging mass, off-centre necks), (b) surfaces are **hand-drawn**: ink line weight variation, paint patches, flat value blocks with dry-brush edges, no smooth plastic gradients, (c) scenes **stage scale through proximity and framing** (a creature fills the frame, gets partly cropped, breathes, reacts), and (d) **motion** (walk cycles, weight shifts, tendrils, secondary jiggle). Lumen Drift currently has (a) at concept level for colossus/ray/parasol, (b) only as smooth vertex gradients + one rim term, (c) explicitly *anti-staged* for the colossus (shrink + cull), and (d) almost no articulation (rigid instanced matrices; only ray wings + bird tips move in a shader). Model craft is the right next wave: the engine, palette, terrain and UI are no longer the bottleneck.

---

## 3. Top 10 prioritized fixes

| # | Pri | Fix | Exact files/functions | Acceptance / regression |
|---|---|---|---|---|
| 1 | **P0** | **Remove colossus shrink + cull; add camera clearance & keep-out** (dissolve by dither via `aFade` only within 2.5–6 u, full `g.scale` at all distances, push camera out of creature/terrain capsules, scale up to 1.25–1.6, widen `prev` keep to 170 u) | `fauna.js:1791-1840` `updateColossus`, `:1399-1434` `sectorColossus`, `:1436-1450` `rebuildActiveProps`, `fauna.js` `makeFaunaMaterial` (add `aFade` + dither discard), `photo.js:238-255` `applyOrbit` (ground clamp + march), `app.js` chase-camera block | `megafauna-approach.mjs` green (count 1 & scale within 2 % at all D 8–70 u; apparent size monotonic); photo orbit never below terrain + 1.0; no frame with intermediate scale |
| 2 | **P0** | **Ray overhead artifact + underside**: clamp/dither additive spark alpha, brighten underside, add wing thickness/4-row camber, descent arcs + lateral avoidance within 25 u, never leave a dark slab overhead | `fauna.js:349-416` spark shader, `:801-944` `buildRayGeo`, `:1728-1790` `rayPose`/`updateRays` | From directly below at 20 u: no black square, belly markings visible, wings have edge thickness; close-pass within 90 s |
| 3 | **P1** | **Mossback anatomy + gait**: shoulder/hip masses, 5-station jointed legs with foot pads, flared neck base, lower jaw/eye geometry, plate-shell tiers, `aPart` vertex-shader walk cycle (diagonal legs ±0.18 rad, neck nod, tail sway) | `fauna.js:945-1073` `buildColossusGeo`, `fauna.js:316-348` `makeFlexMaterial`, `updateColossus` rotation/anim uniforms | At 20 u: ≥ 45 % frame height, visible leg swing over 2 s, jaw + eyes present; ≤ 1.4 k tris, 1 draw |
| 4 | **P1** | **Grazer redesign**: 620-tri jointed quadruped with haunch/shoulder, eye sockets, wedge jaw, 4-station legs, leaf ears, `aPart` walk + graze pose | `fauna.js:560-660` `buildGrazerGeo`, `:1556-1627` `updateGrazers` | At 6 u: eye, jaw, 4-joint legs readable; gait when moving; herds stable across streaming |
| 5 | **P1** | **Scout ship surface & wings**: lofted cambered gull wing with tri-blade winglets, recessed throttle-driven nozzles, 3-tone paint noise + ink rim, strapped cargo + lantern, cockpit dome ribs, tail tassel | `app.js:1205-1315` ship geometry/group, ship material | Photo zoom: ≥ 3 paint tones + ink rim, nozzles have depth, no flat plank wing |
| 6 | **P1** | **Hero flora volume**: dome parasol caps with rolled rims + gill undersides + flared root trunks, V-fold blades with curled fiddleheads, translucency term, ink contour on heroes | `heroes.js:339-525` `buildParasolTree`, `flora.js:454-560` `buildRiffFan`/`buildFiddleFern`, foliage material | 8 u parasol shows dome/rim/gills; ≤ 120 k eco tris |
| 7 | **P1** | **Structures**: ribbed bridge deck + hangers + abutment pylons; carved beacon (collars, niches, spiral band, petal crown, ink); ruins rebuilt as tapered vertebral ribs with plinths + broken caps, routed off the flight lane | `structures.js:992-1100` beacon, `:1382-1547` bridge, `:1548-1700` ruins, placement keep-out | Close-up: beacon ≥ 4 carved element types; bridge has deck/hangers/abutments; ruins show vertebra rhythm, no flat grey ribbons; ≤ 48 k tris |
| 8 | **P1** | **Groundcover & rocks**: flower-tuft clusters (14–20 tris) with noise-clustered placement and accent tint, cup-shaped broadleaf leaves, 3 rock archetypes with strata+moss, wind flutter in vertex shader, river-lane keep-out for big flora | `ecosystem.js:692-1300`, `flora.js:561-760`, `flora.js:295` `buildBroadleafTree` | 8 u: flower clusters with stems, cup leaves, stratified rocks; no big plate within 3 u of camera over 60 s |
| 9 | **P2** | **Terrain/peaks as hero models**: 3 landmark peak meshes (strata mesa / split horn / arch tooth) on landmark anchors; slope-masked contour lines, wet bank band, paper grain, terraced canyon ledges, talus boulders at cliff feet | `terrain-shader.js`, `terrain2.js`, `world.js` `landmarkStop`, `ecosystem.js` `buildRockGeometry` placement | At 80 u a landmark shows ≥ 3 silhouette breaks; contours gone from grass > 60 %; terrain ≤ 85 k tris |
| 10 | **P2** | **Small fauna + polish**: fish 120-tri loft with eyes/fins/wiggle; bird 180-tri with head/tail fan; jelly inner lip; fix chip label "1 LIGHTS" → "1 LIGHT" (pluralise "Lights" only at ≠1); scaler grace after scene rebuild so close-ups don't go soft at PR 0.60 | `fauna.js:661-800` fish/bird, `ecosystem.js:1036` jelly, `index.html:98` chip label + `app.js` score render, `app.js:4588-4616` scaler | Fish/bird/jelly close-ups readable; HUD never says "1 LIGHTS"; PR stays 1.0 after teleport/mode switch |

---

## 4. What could realistically reach 8+ in one focused wave

- **Area 9 (staging/pop) 2.5 → 8.5**: fixes #1 (de-shrink + camera clearance) and #2 (ray overhead + descent arcs) alone; ~1 day; no art risk; fully testable with the two scripts in §2.9.
- **Area 2 (terrestrial megafauna) 4.0 → 7.5–8**: #3 + #4 (jointed legs, shoulder/hip, face, shader gait, plate shell, scale up). With 1.3 k-tri colossus & 620-tri grazer, still 1 draw each and < +1.5 k tris total.
- **Area 3 (sky rays) 4.5 → 8**: #2 geometry + underside paint + thicker wings/tendrils.
- **Area 1 (ship) 5.5 → 8**: #5.
- **Area 5+6 (flora + groundcover) 5.0/5.5 → 8**: #6 + #8 within the existing 130 k eco budget.
- **Area 7 (structures) 5.0 → 7.5–8**: #7 (bridge + ruins are the big wins; beacon is close).
- **Area 8 (terrain/peaks) 6.0 → 8**: #9 peaks + shader masks.
- **Area 10 (overall craft) 4.5 → 7.5–8** follows if #1–#8 land; 9+ needs a second wave on hand-painted texture/ink line variation and hero-specific animation (breathing, reactions, herd behaviour).

---

## 5. Reviewer notes & caveats

- All measurements in §0/§2.9 come from live v0.41.1 with `?debug=1` (`__lumenDebug.teleport`, `getState`, `fauna.group` instance matrices, `resetScaler`). `teleport` is a debug hook; its rebuild hitch also triggers the production adaptive scaler, which is why close-up captures call `resetScaler()` first. Normal play lowers resolution after any big hitch too (v0.41.0 rescore §4.1).
- Tri counts are scene-graph sums (geometry tris × instances) at spawn, not per-frame GPU counters; stats overlay at the same moment reported 98 draw calls / 240 k tris / 60 fps / 16.7 ms (high tier, M1). Draw calls in the table include hidden/debug meshes (117 vs 98 rendered).
- Pavilion, observatory dome interior, wisteria curtains, and the giant set-piece arches were not individually photographed up close in this pass due to the 10-minute box; the ruins ribbons and bridge/beacon were.
- All 10 areas scored on the shared model rubric from the judge brief; comparisons to Scavengers Reign are to its hand-drawn anatomy, paint/ink craft and staging.

---

## 6. Screenshot index (`docs/judging/lumen-drift/models/`)

- Title/veil & start: `j4-01-title-veil-gone.png`, `j4-02-start-chase.png`
- Colossus approach series (before/after teleport, stats overlay on): `j4-03-colossus-d70.png`, `j4-03-colossus-d40.png`, `j4-03-colossus-d30.png`, `j4-03-colossus-d19_5.png` (overhead ray slab + black square), `j4-03-colossus-d17_6.png`
- Photo mode & terrain-clip bug: `j4-04-colossus-photo-24u.png` (camera inside terrain), `j4-05-colossus-photo-zoom.png`, `j4-06-colossus-photo-orbit.png`
- Grazer: `j4-07-grazer-approach.png`, `j4-08-grazer-photo-zoom.png`, `j4-25-grazer-close-chase.png`, `j4-26-grazer-close-photo.png`, `j4-27-grazer-close-photo-orbit.png`
- Rays: `j4-09-ray-approach.png`, `j4-10-ray-photo.png`, `j4-28-ray-chase.png`, `j4-29-ray-photo.png`, `j4-30-ray-photo-below.png`
- Ship: `j4-11-ship-photo-default.png`, `j4-12-ship-photo-zoom.png`, `j4-13-ship-photo-orbit.png`, `j4-14-ship-photo-macro.png`, `j4-31-ship-macro-rear.png`, `j4-32-ship-macro-side.png`, `j4-33-ship-macro-front.png`
- Structures: `j4-15-beacon-approach.png`, `j4-16-beacon-photo.png`, `j4-34-beacon-chase.png`, `j4-35-beacon-photo.png`, `j4-15-bridge-approach.png`, `j4-16-bridge-photo.png`, `j4-34-bridge-chase.png`, `j4-35-bridge-photo.png`, `j4-34-ruins-chase.png`, `j4-35-ruins-photo.png` (grey ribbons). (Pavilion is in the structures list but was not individually photographed in this pass.)
- Crisp megafauna comparison (resetScaler, PR 1.0): `j4-20-colossus-37u-fullsize.png`, `j4-21-colossus-37u-photo-zoom.png` (full size), `j4-22-colossus-20u-shrunk.png`, `j4-23-colossus-20u-photo-zoom.png` (56 % scale), `j4-24-colossus-12u-gone.png` (culled)
- Flight: `j4-17-chase-after-fly.png`
