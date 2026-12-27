# Lumen Drift v0.41.1 — Judge 1 Model Quality Audit: Hero Props, Ship, Structures, Landmarks & Material Craft

**Live build:** https://apps.ruivo.dev/lumen-drift/ — v0.41.1, cache-busted (`?cb=j1model`)
**Checkout:** `/Users/ruivo/.t3/worktrees/repo/t3-a9918645-a64ea49d4a4d4561`
**Scope:** all 10 shared rubric areas; deep-dive specialty = hero props, scout ship, beacon shrine, pod pavilion, twin-rib bridge, ruins/observatory, terrain landmarks, material craft.
**Method:** fresh incognito Chromium at 1440×900; real start + photo mode (`P`) close-ups at min zoom 4.5, synthetic wheel zoom and pointer orbit; `?debug=1` teleports to every active structure and the mossback colossus; direct inspection of `fauna:mossbacks` `instanceMatrix` across distances; source reads of `fauna.js`, `app.js` ship block, `structures.js`, `heroes.js`, `ecosystem.js`, `painted-cards.js`, `terrain-shader.js`, `sky-shader.js`. No game code or existing reports changed.

**Screenshots (all under `docs/judging/lumen-drift/models/`):** `j1-ship-rear-closeup.png`, `j1-ship-side-parasol-closeup.png`, `j1-beacon-shrine-photo.png`, `j1-pavilion-pod-photo.png`, `j1-bridge-arch-photo.png`, `j1-ruins-observatory-photo.png`, `j1-colossus-22u-shrunk.png`, `j1-colossus-17u-popped.png`.

---

## 1. Executive summary

**Overall model craft: 4.9 / 10.** v0.41.1 has real art direction and several genuinely good macro silhouettes — the twin-boom scout reads instantly, the twin-rib bridge is a strong arch landmark, the Beacon Shrine is now grounded and rooted, and groundcover density is dramatically better. But **up close, the models are still procedural kit-bashes of lathes, tubes, ellipsoids and flat cards with ink outlines drawn over them**. They sell a painted postcard from chase distance; they do not survive photo-mode close-ups beside *Scavengers Reign*.

**The dinosaur shrink bug is confirmed and has a precise cause.** The mossback colossus is deliberately scaled down between 36u and 18u and then culled inside 18u:

```js
// fauna.js:1801-1810
// Judge re-score: never let a colossus fill the lens. It fades out
// within ~18u of the scout and scales in smoothly to full size by 36u.
var nearK = startedLike ? smoothstep(18, 36, dist) : 1;
if (nearK <= 0.02) { ... continue; }
var s = g.scale * (0.55 + 0.45 * nearK);
```

Measured live on `fauna:mossbacks` at world (-10.4, -47.1): **44u → scale 1.046; 34u → 1.032; 30u → 0.929; 26u → 0.777; 22u → 0.639; ≤18u → instance count 0.** So the colossus shrinks smoothly to ~61% of full size as you approach 22u (`j1-colossus-22u-shrunk.png`), then **pops out entirely at 18u** (`j1-colossus-17u-popped.png`). That is the exact “dinosaurs get tiny all of a sudden” regression. It is a staging patch that contradicts the entire point of megafauna.

**Biggest close-up failures (hero-prop specialty):**
- **Scout:** rear view is three giant white glowing discs swallowing the hull; hull/wings are flat slabs with almost no seams, fasteners, weathering or layered construction (`j1-ship-rear-closeup.png`, `j1-ship-side-parasol-closeup.png`).
- **Beacon Shrine:** good ribbed monolith idea, but the crown is plumbing-pipe antlers, the body is a flat totem panel, the rock apron is grey chunks, and the sky beam is a hard rectangular translucent strip (`j1-beacon-shrine-photo.png`).
- **Pod Pavilion:** the pod/root concept is visible and more organic than before, but the pod body is a plain barrel with a few hoops, the deck/rails are flat black sticks, and the root supports look like emptied tree forks with rock chunks stuck on (`j1-pavilion-pod-photo.png`).
- **Twin-rib bridge:** best structure silhouette — two arching ribs carrying a high deck with a mini pod roof — but ribs are smooth plank-like extrusions, railings are flat bars, the pier bases are simple blocks, and there is no moss, carving, wear or structural joinery (`j1-bridge-arch-photo.png`).
- **Ruins/observatory:** smooth grey dome shell on a huge angular rock slab with leaning stick ribs; reads as a collapsed dome on a boulder, not an ancient observatory (`j1-ruins-observatory-photo.png`).
- **Hero parasol tree:** close side view is a stack of flat pale-green plates with thick black seams on a simple brown trunk, with no visible ribs/underside/lanterns from the side (`j1-ship-side-parasol-closeup.png`).
- **Landmarks:** distant peaks are still banded cones with grid-like brick texture; terrain strata lines read like contour map lines painted on broad smooth meshes.

---

## 2. Rubric score table

| # | Area | Score | Verdict |
|---|---|---:|---|
| 1 | Player scout ship model & material craft | **5.5 / 10** | Charming, readable ink-outlined seaplane-Kite; rear glow discs and slab wings kill close-up credibility. |
| 2 | Terrestrial megafauna / dinosaurs | **4.0 / 10** | Colossus has a real parts list (shell garden, throat sac, horns, long neck) but reads smooth/primitive and **shrinks then vanishes as you approach**. Grazers are peg-legged box-deer. |
| 3 | Sky megafauna / dust-drifter rays | **5.0 / 10** | Good sky presence and readable manta silhouette with streamers; close-up still flat paper-kite geometry with wire tendrils. |
| 4 | Small fauna (fish, birds/skimmers, jellies, insects) | **4.5 / 10** | Fish schools/leaf tails and flocks give life at distance; silhouettes are repeated paper darts/slivers with little anatomy. |
| 5 | Hero flora geometry | **5.0 / 10** | Layered parasol + ink rosettes exist, but hero parasol is stacked flat plates; painted-card ferns read as 2D stickers close-up. |
| 6 | Groundcover, reeds, lilies, rocks & density | **6.5 / 10** | Strongest area: lush, readable, varied scatter fills the valley; still repetitive glyph tufts and low-poly boulders. |
| 7 | Structures (shrine, pavilion, bridge, ruins) | **5.5 / 10** | Distinct silhouettes, grounded aprons, rooted forms; up close still tubes/slabs/flat rails and a rectangular beam quad. |
| 8 | Landmark peaks / terrain rock forms | **4.5 / 10** | Painted strata works mid-distance; peaks remain banded cones, slopes smooth planes with contour-map lines, no true ledges/overhangs. |
| 9 | Scale, staging & pop behavior | **3.5 / 10** | Colossus shrink/cull is a hard failure; wind dotted arcs loop over hero props; megafauna never achieves awe at 10u tall. |
| 10 | Overall model craft vs *Scavengers Reign* | **5.0 / 10** | Coherent ink-and-gouache look, but primitive anatomy/architecture and flat material response keep it out of reference-grade close-up territory. |
| | **Average** | **4.9 / 10** | **Good silhouettes from afar; close-up model craft is not there yet.** |

---

## 3. Per-asset deep dive

### 3.1 Player scout ship (`app.js:1205-1312` geometry; assembly ~1683-1850)

**What works**
- Twin-boom Kite planform, nose spindle, glass canopy dome, wingtip upturned fins, twin side nacelles, tail fin, cargo crate, whip antenna and landing skid all read in the side close-up (`j1-ship-side-parasol-closeup.png`).
- Cream/cream-teal/coral palette with thick dark contour lines reads clearly against the green valley; the side view has genuine illustration charm.
- Photo mode close-up works at min distance 4.5 without clipping; silhouette stays readable in rear view (`j1-ship-rear-closeup.png`).

**What fails**
- **Rear view is three white discs.** The three engine cores/nozzles (`shipGeos.nozzle`, `engineCore`, ring at app.js ~1760-1795) are equal-sized additive white circles taking ~40% of the rear silhouette — they read like stove burners/owl eyes, not engines. They also still bloom the lower hull.
- **Materials are flat.** Fuselage is a lathe spindle with one pale-teal color; wings are single flat cream slabs with a single ink outline; wingtip fins are flat triangles; only a thin seam/rivet loop and one crate add detail. No panel break-up, hatches, vents, struts, fabric wraps, paint chipping, brushed edge wear, patina or decals.
- **Nacelles are plain cylinders** with two rings; no intake shape, cooling gills, mounting pylons or exhaust shaping.
- **Silhouette asymmetry is minimal:** one crate and one antenna are the only non-mirrored notes; the ship still reads as a symmetric toy.
- **Scale/presence:** at 4.5u photo zoom the model is ~550px wide, but at chase distance it is small and plain; no engine glow spec variation, no trailing heat, no skid/belly detailing.

**Exact redesign spec (one wave → 8+)**
- **Engines:** replace 3 identical exposed discs with **one recessed central ringed drive + two smaller side thruster bells.** Put a dark inner throat disc behind each glow, an outer flared nozzle lip, 2 thin brass/ink clamp rings, and shorten the emissive core to 35–45% of the current diameter (app.js `addShipThruster` / `engineCore` / `engineRing`). Acceptance: rear view silhouette shows hull + wings, no glow disc >8% of ship width, zero clipped whites.
- **Hull layering:** add 6–8 custom panel shells over the lathe hull: belly keel plate, nose cap seam, cockpit sill frame, dorsal spine plate, two side equipment pods, rear engine bulkhead. Use small bevelled extrusions and 6–10 visible fasteners/slots per side (`uprightPanel`/`latheZ` helpers already exist). Paint a wear band along leading edges (lighter cream) and dark ochre underside.
- **Canopy/glass:** make canopy 20% larger, add 3-piece frame ribs and a visible pilot-seat/lantern silhouette inside (opaque dark teal shape) so the craft has a “face.”
- **Wings:** give wings 3–4 spanwise rib lines, a slight dihedral bend at 70% span, separate trailing-edge flap pieces, one painted stripe/registration mark per wing and asymmetric cargo on one side only (strapped crate with rope bands, rolled tarp on the other). Remove the flat triangular tip fin or reshape it as a swept feather-blade.
- **Material response:** break vertex-color uniformity with noise-driven patina on lower hull (green-brown salt/oxidation), edge highlight bands in the gouache material, and 1–2 hand-painted decals; keep ink contour thickness stable across zoom.

---

### 3.2 Terrestrial megafauna: mossback colossus & grazers (`fauna.js:561-658` grazer, `946-1070` colossus, `1399-1430` placement, `1791-1832` update)

**What works**
- Colossus parts list has a clear concept: 4 pillar legs, barrel body, giant shell dome, plate-pattern vertex paint, moss/fungus patches, 6 coral/mushroom growths, S-curved neck, head with brow, 2 swept horns, glowing throat sac, tapering tail (`fauna.js:946-1070`).
- At full scale it reads as a shell-backed sauropod; the throat lantern and shell growths are a good “walking ecosystem” hook.
- Grazers have body, sweeping neck, head, horn/ear pairs, four legs, tail, throat glow, and form herds.

**What fails**
- **Catastrophic staging regression:** shrink from 1.046 to 0.639 by 22u, culled at ≤18u (see executive summary; live measurements). The dinosaur literally gets smaller as you fly toward it, then vanishes. Screenshots `j1-colossus-22u-shrunk.png` vs `j1-colossus-17u-popped.png`.
- **Too small even at full scale:** scale 0.86–1.10 on a model whose neck top is ~10.6u, in a valley with 30–60u walls and a 2.5u ship; it reads as a large cow, not a colossus. (sectorColossus `fauna.js:1401-1428`.)
- **Anatomy is tube-stack:** neck and tail are swept circular tubes of near-constant girth; head is a plain ellipsoid with two stick horns; legs are straight pillar sweeps with no knee/ankle/hoof/toe, no shoulder/hip mass, no skin folds at joints. Body/shell intersection is hidden under a half-sphere dome; no plates, rim lip or segmented scutes in geometry (only vertex-color darkening).
- **No face/expression:** eyes are two small orange ellipsoids; no brow ridge silhouette, jaw line, nostril, mouth slit, ears or eyelids. At 22u the head is an unreadable lump.
- **Animation:** `updateColossus` moves position slowly, adds a tiny pitch nod and 1.4% breathe scale; neck does not bend, legs do not step, tail does not sway, head does not graze, shell growths are static.
- **Grazers:** boxy torso + peg legs; at herd distance in `j1-pavilion-pod-photo.png` they look like repeated toy antelope, all same pose/scale.
- **Photo-mode close-up impossible** because inside 18u the creature is culled; there is no way for a player to frame it.

**Exact redesign spec (one wave → 8+)**
- **Staging fix (P0):** delete the `nearK` scale/cull block (`fauna.js:1801-1810`). Never change model scale with distance. To avoid clipping: keep colossus placement at 0.78–0.95 corridor fraction and add a soft camera/craft avoid radius only if desired; if near-camera disappearance is needed, use a 2u dither/fade at the last 3–4u, never scaling. Acceptance: live `instanceMatrix` scale constant across distances 4u→120u; creature visible and full-size at 10–15u.
- **Scale:** increase base model height to **18–22u** (neck top) and sector scale 1.0–1.25; body length ~12u. At 25u distance it should fill ≥55% of viewport height in photo mode.
- **Legs/joints:** rebuild each leg as 3 tapered segments (thigh radius 0.95→knee 0.62→ankle 0.42→foot) with explicit knee/ankle bulges, a broad foot pad with 3–4 toenails, and a wrinkle ring at hip/shoulder. Add visible shoulder and hip masses under the shell.
- **Shell:** replace half-sphere with 5–7 overlapping segmented carapace plates (individual bevelled lathe/extrusion shells with rim lip, stepped overlaps, cracked edges, trailing moss curtain geometry and 10–14 mushroom/coral growths with stems+caps). Give the rim thickness so it reads from the side.
- **Head/neck:** build neck as 7–9 vertebral segments with decreasing radius + dorsal ridge spines, explicit throat pouch folds, sculpted skull with brow ridge, cheek plate, jaw/beak wedge, nostril, eyelids and a dark mouth line; horns as 2-segment curved swept tubes with ridged bases. Head must read in profile silhouette.
- **Animation:** procedural chain for neck (4-bone swing) + tail (3-bone sway) + head nod/graze cycle + leg walk via 2-bone IK or simple stepping offsets; ear/crest flap and throat glow pulse. Acceptance: photo-mode 5s clip shows neck sway, step, breathe, tail sweep and head lower.
- **Grazers:** lengthen legs, add hooves, neck taper, ears/horns, tail tuft, 2–3 pose variants (grazing, alert, walking) via instance rotation/scale; keep height 1.8–2.4u.

---

### 3.3 Sky megafauna: dust-drifter rays (`fauna.js:802-944` geometry, `347` flex material, `sectorRay` placement)

**What works**
- Rays are visible in the opening frame, intro art, bridge and shrine shots; large Manta silhouette with teal top, cream edge/belly, trailing filament cluster and flex-based wing flap/tendril wave (`fauna.js:347`, `886-940`).
- Wing-span dominates the sky and gives the valley vertical scale.

**What fails**
- **Paper-kite geometry:** body is a slim diamond/lozenge; wings are thin sheets meeting at a razor seam with sharp triangular tips; no airfoil thickness, leading-edge tube, camber or down-curled wingtips. From below in `j1-ship-rear-closeup.png` and `j1-colossus-22u-shrunk.png` they read as paper gliders.
- **No face:** no cephalic lobes, eye, mouth, gill slits or underside markings beyond a gradient; no pilot-like tail spine; streamers look like four straight wires.
- **Scale/staging:** good large size in sky but always far; no near fly-by or banking window, no shadow cast on the valley, no interaction with ship/updrafts.

**Exact redesign spec**
- Add **thick airfoil wing** (profile extrusion/lofted surface with 0.25–0.35u thickness at root tapering to 0.04u at tip), curled-down wingtips, leading-edge spar tube and 3–4 visible wing-finger ribs on the underside.
- Build cephalic lobes at the front, dark eye + rim, mouth slit, 5 gill slits under the body, and a segmented whip tail with 2 fin blades.
- Replace 4 straight streamer wires with 5 tapered ribbon streamers attached to the wing root/body, each subdivided into 6–8 segments and animated with phase-lagged sine flex (extend existing `uFlex` shader). Add luminous teal underside spots.
- Stage one ray passing within 12–20u overhead in the first 20s, banking so the underside markings show; add its soft moving shadow blob on the river.

---

### 3.4 Small fauna: fish, birds/skimmers, jellies, insects/fireflies (`fauna.js:661-800`, `ecosystem.js:1036-1140`)

**What works**
- Fish schools along the river with cream/teal bodies and coral tails add motion and color; bird flocks and small white “skimmer” darts in the sky read as ambient life; fireflies/lumen specks present at night.

**What fails**
- Birds/skimmers are repeated identical paper-dart triangles with long straight antenna-fins; in `j1-bridge-arch-photo.png` the large white birds near the camera look like folded paper planes.
- Fish are tiny leaf-shapes with no visible fins/eye at close range; schools repeat one silhouette. Jellies were not visibly close in captures; previous rounds showed flat bell + stick tentacles.

**Exact redesign spec**
- Birds: 5-segment tapered body, separate head/beak, 3-feather wing layers (primary/secondary/coverts), tail fan, 2–3 body-color variants and wingbeat phase variation.
- Fish: add forked caudal fin, dorsal/pectoral fins, eye spot, belly highlight; 3 size/species variants.
- Add one near-field “skimmer” flock that crosses the river ahead of the player with readable wing shape.

---

### 3.5 Hero flora geometry (`heroes.js:110-337` parasol shell/ribs, `339-524` buildParasolTree; `ecosystem.js:692-...` fan trees, `913-...` arches, `1159` ferns)

**What works**
- `heroes.js` now constructs a proper scalloped parasol shell with lobes, underside warm paint, rib stripes, separate rib geometry, a painted-card fringe, branching trunk and lantern bells (`heroes.js:110-337`, `339-500`).
- Rosettes/agaves with thick ink outlines and pale tips are the best-looking flora close-up (`j1-pavilion-pod-photo.png` bottom-left, `j1-ship-side-parasol-closeup.png` foreground edge); root arches carry hanging vines.
- Painted-card atlas adds soft fern fronds and leaf clusters that break up the hills at mid-distance.

**What fails**
- **Parasol side close-up still reads as stacked flat plates:** in `j1-ship-side-parasol-closeup.png` the canopy is 3 overlapping pale-green polygonal tiers with heavy black seams and huge flat facets; ribs, underside shadow and lantern bells are not visible from the side, the rim is blocky/faceted rather than drooping scallops, and the trunk is a smooth brown column with simple stick roots.
- **Painted cards read as stickers:** on steep slopes (bridge shot) ferns appear as flat 2D icons pasted over the terrain; they do not bend with the surface or catch rim light.
- Fan/ribbed trees and fiddleheads were not inspectable at close range in this timebox; at valley distance most trees collapse into the same pale-green tiered canopy silhouette.

**Exact redesign spec**
- Parasol: double the ring segment count on the outer 30% rim so scallops are curved, not polygonal; increase droop 1.6× and add a thick rolled rim tube; hang 4–6 lantern bells below the lowest tier with visible cords; make underside 30% darker/warmer and add radial gill-like ribs with geometry; trunk needs 3–4 bark ridge strips and knee roots.
- Make tiers vary in radius/height/rotation more aggressively (not concentric 3-layer cake); add one asymmetric broken/leaning lobe.
- Painted cards: tilt/sink cards 0.05–0.1u into terrain and blend base color to terrain moss via vertex tint; reduce card scale at steep slopes, add a second crossed card for volume.

---

### 3.6 Groundcover, reeds, lilies, rocks & botanical density (`ecosystem.js:1142-1260` tuft/fern/rock, placement)

**What works**
- Density and variety are the best model-category improvement: ink-outlined agave tufts, fan blades, ferns/maidenhair-like stems, reeds with pale tips, lily pads, amber fungus, boulders and petal flecks fill the floor and banks in every shot.
- Color accents (yellow petals, lilac flowers, coral mushrooms) give the valley an authored palette.

**What fails**
- Many tufts are the same 6–8 blade glyph at same scale, repeating like stamps across slopes; rocks are smooth/faceted grey-brown blobs with no strata, moss cap or sharp fracture planes; yellow flecks read as scattered confetti; large agave can block chase camera at 1440×900 (previous round).
- Ground cover distribution still leaves big bright green empty patches on hillsides.

**Exact redesign spec**
- 4–5 tuft species silhouettes (fan, clump, broadleaf, spiky rosette, low mat) with 2–3 size classes and randomized rotation/lean; vary blade bend and add a dark inner-base band.
- Rocks: replace generic blob with 3 rock family meshes (layered slab, fractured cube, moss-capped boulder) using flat-shaded strata planes and an ink crevice line; scatter scree clusters at cliff feet.
- Build density masks from slope + river distance; increase cover 1.5× near river banks and cliff toes, thin on high slopes.

---

### 3.7 Structures — close-up hero-prop audit (`structures.js:992` beacon, `1185` pavilion, `1382` bridge, `1548` ruins)

**Shared strengths:** all four now have distinct silhouettes, rock/apron grounding, ribbed/organic elements, procedural palette paint and glow accents; none reads as a plain box any more.

**Beacon Shrine (`j1-beacon-shrine-photo.png`)**
- *Works:* big antler/petal crown of branching ribs, vertical rib cage around a warm slit core, grounded boulder apron with moss chunks, hanging vines, readable silhouette from 20u+.
- *Fails:* crown branches are uniform round tubes that curl like pipes; body panels are flat cream slats; no window tracery, carvings, bells, lanterns; apron is 8–10 chunky grey blocks, not a continuous rock mound; the sky beam is a hard-edged translucent rectangle (clearly visible as a flat strip up the frame), and shrine height ~12u barely tops the nearby parasol tree — not a “hero landmark.”
- *Redesign spec:* scale to 18–22u; replace antler tubes with 5 tapered, flattened petal ribs with inner ridges and brass collars; cut 4 arched slit windows glowing warm; add 3 hanging lantern bells with chains; build apron as one displaced rock mesh + 12 boulders with moss tops; make the beam an additive cone/cylinder shader with soft radial falloff, noise breakup and distance fade (no hard quad edges). Acceptance: close-up 4.5u screenshot shows zero rectangular beam edge; base merges into terrain with no visible gap.

**Pod Pavilion (`j1-pavilion-pod-photo.png`)**
- *Works:* ribbed hanging pod + root-like support legs + branch deck with railing/lamp is a strong organic concept; reads as a treehouse dwelling.
- *Fails:* pod shell is a plain barrel with 3–4 thin hoops, no door/porthole/canopy detail visible; deck/rails are thin flat black bars; support legs are forked tubes with random grey rock chunks stuck mid-air; framing partly clipped, but visible lack of layered construction; underside of deck is bare.
- *Redesign spec:* pod as a 6–8 panel ribbed seed-pod with a round brass-rimmed door, 2 glowing portholes, woven roof thatch, hanging lantern and ladder/vine; deck planks with visible spacing/thickness and curved branch bracing; root supports must descend into a single rock outcrop/ground mound, with bark grooves and moss; remove floating rock chunks. Acceptance: from 8–10u all supports meet terrain/apron; pod shows at least 3 material layers (shell, rib/brass, cloth/thatch).

**Twin-rib Bridge (`j1-bridge-arch-photo.png`)**
- *Works:* best structure silhouette. Twin sweeping ribs across the valley carry a high deck with railing and center pod/lamp; strong landmark, clear flight lane through arch and over deck; grounded pier blocks on banks.
- *Fails:* ribs are smooth rectangular/grey-beige extrusions with no segmented voussoirs, ribbing or paint wear; railings are flat black sticks; deck edge is a flat strip; pier feet are plain block + 2 boulders; no moss curtains, hanging lanterns, repair patches or carved glyphs; arch/deck junction held by thin posts. Material is flat grey, not painterly wood/stone.
- *Redesign spec:* split each rib into 7–9 tapered stone/wood segments with visible joints, keystone crest and painted edge highlight; add underside shadow ribs and 3–4 hanging lanterns/vines; thicken deck with fascia beams, individual post caps and rope rails; root each pier into a displaced rock apron with wet-line/moss band and 2–3 supporting buttress roots. Acceptance: close-up shows ≥3 material zones (weathered stone, dark wood, moss) and no bare single-extrusion ribs.

**Ruins / Observatory (`j1-ruins-observatory-photo.png`)**
- *Works:* large cracked-dome silhouette on a high promontory with leaning rib/monolith pieces and a brass telescope arm; reads as a broken ancient structure.
- *Fails:* dome is a smooth grey shell with one color and no cracks/tiles/oculus; rock base is a massive flat-sided slab with a few polygonal rocks; ribs look like stick scaffolding; whole piece visually overhangs the slope and is mostly hidden/awkwardly framed at 20u; lacks glowing rune ring/observatory lens focal point.
- *Redesign spec:* dome = partial lathe shell with 12–16 rib segments, missing wedge, cracked rim, copper-green patina bands, small oculus glowing teal; base = stepped circular plinth half-buried with boulder apron and leaning standing stones; add a brass armillary ring/telescope protruding from broken dome as silhouette accent; plant moss/vines over 30% of shell. Acceptance: silhouette is unique from front/side/rear; no flat slab base face wider than 3u.

---

### 3.8 Landmark peaks / terrain rock forms (`terrain-shader.js:125-184` strata/ink seams; landmark geometry in `world.js`)

**What works**
- Painted strata layers, warped seams and moss/ochre/teal region tints give the cliffs real illustration character at mid-distance; rock outcrops and boulder aprons integrate structures better.

**What fails**
- Landmark peaks are smooth conical meshes with 3–4 horizontal texture bands and brick-grid noise (`j1-bridge-arch-photo.png`, `j1-beacon-shrine-photo.png`); they read as termite mounds/sandcastles, not eroded alien mesas.
- Terrain is still a heightfield of broad smooth slopes; close-ups show large triangular facets, contour lines that look like a topographic map overlay, and no true overhangs, columnar joints, boulder fields or cliff shelves.
- Rock outcrops are tinted patches on the heightfield, not model geometry.

**Exact redesign spec**
- Replace landmark cone primitive with 2–3 authored landmark archetypes: (a) split mesa: flattened top, 2–3 stepped terraces, one vertical cleft, overhanging cap; (b) basalt/column spire cluster: 5–7 tapered hexagonal columns of varying height; (c) arched sea-stack/hoodoo with hole. Build as displaced low-poly shells (not heightfield) with 500–1200 tris, strata vertex colors + ink crevice edges.
- Add instanced cliff outcrop meshes (ledges, overhang shelves, boulder piles) along steep slopes to break silhouette and shadow.
- Acceptance: 3 landmark types distinguishable by black-fill silhouette; photo close-up shows clean faceted rock planes + strata bands, no grid/brick texture.

---

### 3.9 Scale, staging & pop behavior

- **Colossus shrink/cull (P0, confirmed):** patch in `fauna.js:1801-1810` destroys scale staging. At 44u it is full size; at 22u it is 64% scale; at ≤18u it is gone. Fix by removing near-distance scaling entirely; stage with placement, camera clearance, or at most opacity dither inside 4u.
- **Hero size:** colossus full-scale height ~10.6u vs 2.5u ship and 30–60u walls — not colossal. Raise base to ~20u. Beacon Shrine ~12u also feels building-sized, not landmark-sized; raise to 18–22u. Rays are appropriately large in sky.
- **Staging framing:** bridge is best framed (dead ahead in valley); shrine is tucked behind a parasol tree and off-lane; pavilion sits partly out of legal flight lane; ruins overhang is awkward from lane. Move/rotate landmark anchors so they present a 3/4 silhouette from the river approach and add a small clear sightline radius in ecosystem placement.
- **Wind arcs:** dotted elliptical ribbons still appear wrapped around ship/shrine/valley in 6 of 8 screenshots (intro/bridge/shrine/pavilion/night) — an unfixed staging/VFX overlay that visually tangles with hero props. Disable or make near-invisible around hero structures/ship camera.
- **Photo mode:** orbit/zoom/FOV work and min zoom 4.5 is safe for ship and terrain; because colossus is culled <18u, it cannot be framed close-up at all. After staging fix, verify photo poses at 5–20u from each hero asset.

---

### 3.10 Overall model craft vs *Scavengers Reign*

- **Gains:** a consistent ink-outlined gouache language now unifies ship, flora, fauna, shrine and bridge; color scripting is coherent; macro silhouettes read; ground ecology is dense.
- **Remaining gap:** reference-grade close-ups rely on authored anatomy and construction logic — real joints, layered plates, growth rings, wear, functional joins — whereas here almost every asset is still 1–5 lofted primitives with contour lines and gradient paint. At 1440×900 chase distance it passes as painterly stylization; at photo-mode 4.5–12u it reads as charming low-poly concept maquettes.

---

## 4. Top 10 prioritized fixes

### P0 — must fix now
1. **Remove colossus near-distance shrink/cull (`fauna.js:1791-1832`).** Delete `nearK` scale logic; keep matrix scale constant; if needed fade only <4u. Acceptance: telemetry across 44u→8u shows constant scale (1.05–1.15), count 1; screenshot at 12u shows full-size colossus.
2. **Upsize terrestrial megafauna to true scale (`buildColossusGeo`, `sectorColossus`, `buildGrazerGeo`).** Colossus 18–22u tall, 12u long, scale 1.0–1.25; grazers 1.8–2.4u. Acceptance: at 25u in photo mode colossus fills ≥55% frame height; ship fits under its belly/neck silhouette.
3. **Colossus anatomy rebuild (`buildColossusGeo`).** Segmented carapace plates with rim thickness, 8 vertebrae neck, sculpted skull/jaw/brow, 3-segment legs with feet/toes, joint masses; add procedural neck/tail/leg animation in `updateColossus`. Acceptance: profile + 3/4 photo close-up shows readable head, shell plates, leg joints; motion clip shows neck/tail/step.
4. **Ship rear readability: engine/nozzle redesign + hull layering (`app.js` ship block 1205-1312, assembly 1683-1850).** Replace 3 equal glow discs with 1 recessed central drive + 2 smaller side thrusters; shrink cores 55–65%; add panel shells, seams, fasteners, wing ribs, asymmetric cargo/tarp, patina. Acceptance: rear view shows hull outline with no glow disc >8% ship width; side close-up shows ≥8 distinct sub-shapes and 3 material values.

### P1 — next wave
5. **Beacon Shrine hero rebuild (`buildBeacon` structures.js:992).** Scale 18–22u; petal-rib crown with brass collars, glowing arched slits, hanging bells, continuous displaced rock apron; replace rectangular beam quad with soft additive cone/shaft shader with edge falloff/noise. Acceptance: no hard beam edge; base merges into terrain; silhouette reads 150u away.
6. **Bridge & pavilion craft pass (`buildBridge` 1382, `buildPavilion` 1185).** Segmented rib voussoirs, keystone, lantern/vine curtains, thick deck/rail joinery, rooted pier aprons; pod panels/door/portholes/thatch, remove floating rocks, join root supports to ground. Acceptance: close-ups show 3+ material layers per structure and no floating pieces.
7. **Ruins/observatory rebuild (`buildRuins` 1548).** Ribbed partial dome with missing wedge, oculus glow, patina, armillary/telescope silhouette accent, stepped plinth with standing stones replacing giant flat slab. Acceptance: unique silhouette from front/side/back; no slab face >3u.
8. **Hero parasol & card foliage craft (`heroes.js:110-337`, `ecosystem.js:1159`).** Higher-segment scalloped rim with droop, rolled edge, visible gills/ribs and hanging lanterns; bark ridge trunk + knee roots; sink cards into terrain and vary tuft species. Acceptance: side close-up of parasol shows scalloped curve, ribs, underside shadow and ≥3 bells; no flat-plate tier look.

### P2 — depth & polish
9. **Sky ray model & close fly-by (`buildRayGeo` fauna.js:802, material 347).** Airfoil thickness, curved wingtips, cephalic lobes/eye/gills, ribbon streamers with lag flex; scripted 12–20u banking pass in first 20s. Acceptance: underside close-up shows body thickness and ≥5 anatomical features; streamers curve, not wires.
10. **Landmark peaks as authored rock models + remove wind-arc clutter (`world.js`/terrain peaks, `wind.js`).** Three landmark archetypes (split mesa, column cluster, hoodoo arch) as displaced shell meshes with 3 silhouettes; disable wind ribbons around hero props/camera or replace with subtle river motes. Acceptance: 64px black-fill silhouettes distinct; no dotted arc larger than 5% screen in hero shots.

---

## 5. What can realistically reach 8+ in one focused implementation wave (by area)

| Area | One-wave path to 8+ |
|---|---|
| 1 Scout ship | Engine redesign (1+2), layered hull panels/fasteners, wing rib/flap break-up, asymmetry, patina — geometry-only in `app.js` ship block. |
| 2 Terrestrial megafauna | Delete shrink/cull, upscale to 18–22u, segmented shell plates + jointed legs + sculpted skull + procedural neck/tail/step animation. |
| 3 Sky rays | Airfoil wings + cephalic lobes/eye/gills + ribbon streamers + one scripted low banking pass. |
| 4 Small fauna | New bird (layered wings/head/beak) + 2 new fish species + near skimmer flock; reuse existing instancing/material. |
| 5 Hero flora | Parasol rim segments/droop/ribs/lanterns/bark; card sink + second crossed card. |
| 6 Groundcover | Already 6.5; add 3 tuft species + 3 rock family meshes + slope/river density masks → 8. |
| 7 Structures | Beacon & bridge first (highest visibility), then pavilion & ruins; primarily geometry/detail passes in `structures.js` plus beam shader. |
| 8 Landmarks | Three authored landmark archetype meshes + instanced cliff outcrops; replace cone primitives. |
| 9 Scale/staging | Staging fix + upsize megafauna/shrine + clear sightlines + wind cleanup; cheapest highest-impact score jump. |
| 10 Overall craft | The above model passes together move close-up credibility from maquette to illustrated hero prop. |

**Final verdict: 4.9 / 10 overall model craft.** Strong dramatic improvement in macro art direction, but the models remain thin under photo-mode scrutiny, and the colossus shrink/cull bug is an active, user-visible failure that must be removed before any other fauna polish.
