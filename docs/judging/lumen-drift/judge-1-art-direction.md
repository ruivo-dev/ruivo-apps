# Lumen Drift — Judge 1: Art Direction, Visual Identity, Rendering, VFX & UI Art

**Build judged:** https://apps.ruivo.dev/lumen-drift/ (v0.40.0, live; live `app.js` matches checkout except cache-bust query strings)
**Checkout:** `/Users/ruivo/.t3/worktrees/repo/t3-a9918645-a64ea49d4a4d4561` (read-only; no game files changed)
**Judge:** 1 — art direction / visual identity / rendering / VFX / character, vehicle, flora, fauna, structure & UI art
**Viewports:** 1440×900 desktop (primary); 390×844 narrow viewport
**Date:** 2026-12-27

---

## 1. Executive summary

**Overall art-direction score: 2.7 / 10.** This is not a 7 that needs polish; it is a visual identity that has not yet been built. Lumen Drift currently reads as a **low-poly Three.js prototype with a sepia/olive color wash and a heavy bloom pass**, not as a playable gouache painting that could sit beside *Scavengers Reign*.

The direction is named in the code and docs — “Gouache Drift,” parasol/lantern/blade primitives, warm ink, three-value paint (`docs/art-direction.md`) — and some of those intentions are visible in isolated assets (the dual-arch root, the Kite twin-boom silhouette, the lighthouse-like beacon, the sage river palette). **The implementation does not deliver them on screen.** At normal play distance the player sees:

- a milky, over-exposed beige/olive valley with clipped white blooms where the river, ship and lights should be;
- terrain that is one continuous smooth, smeared gradient with giant empty hillsides, scattered white “vein” scribbles and flat, palette-swapped regions;
- hero flora made of huge flat slabs and banana-shaped blades, with none of the scalloped parasol rims, ribs, underside paint or lantern accents the art doc promises;
- hero structures that are primitive kit-bashed boxes/cylinders/cones, often visibly floating on flat wedge foundations;
- wind currents and air particles that read as giant dotted wire arches wrapped around the ship;
- a night state where the bridge and ship remain day-bright against a navy sky, and a storm state that adds only sparse line-segment rain to an unchanged bright frame;
- a UI that is clean and legible but visually belongs to a SaaS dashboard: dark green glass cards, pill buttons, plain gradient swatches and a generic geometric title.

The gap to *Scavengers Reign* is therefore not a texture-polish gap. It is a **shape-language, value-structure, lighting, composition and art-direction rebuild**, achievable in this codebase only if the team stops adding features and spends a dedicated workstream on the visual core: sky/light/post, terrain material, hero flora/fauna/structures, VFX and UI art.

**Best things on screen today:** the overall 60 fps clean-run budget is healthy; the Kite silhouette is readable; the dual-arch root plus beacon-shrine silhouette gives one genuinely evocative composition (`judge1-12-beacon-photo.png`); the minimap is useful; the title card is clean and readable.

**Worst things on screen today:** bloom/grade clipping most of the frame to milk; flat slab foliage and tube roots; floating, blocky structures on paper-thin foundations; invisible weather and non-cohesive night lighting; wind ribbons that look like broken dotted geometry; mobile HUD overflow.

### Score table

| # | Area | Score | One-line verdict |
|---|---|---:|---|
| 1 | First impression / title & intro art | **3.5 / 10** | Clean type, but muddy backdrop, generic panel, overflow at 900 px height; no key art. |
| 2 | Overall art direction & *Scavengers Reign* resemblance | **2.5 / 10** | Named “Gouache Drift,” but on screen reads as low-poly blockout + sepia wash; no line, ecology or ancient-world density. |
| 3 | Color palette & lighting | **3.0 / 10** | Good palette seeds (sage, ochre, teal), ruined by low contrast, clipped highs, uniform beige haze and pasted-on night. |
| 4 | Terrain & environment materials | **2.0 / 10** | Smooth smeared gradients, giant empty slopes, noisy white vein lines, no rock strata, no ground micro-detail. |
| 5 | Flora design & silhouettes | **2.5 / 10** | Some family variety, but hero canopies are stacked flat slabs, fans are banana tubes, roots are plain arcs; no micro-ecology. |
| 6 | Fauna / creature design | **2.0 / 10** | Fish, birds and jellies read as low-poly confetti/blobs; no anatomy, no behavior read, no megafauna moment. |
| 7 | Hero structures / landmarks / ruins | **2.5 / 10** | Arch gives framing; otherwise blocky aqueduct, scaffolding pavilion, lighthouse cone; flat wedge foundations float. |
| 8 | Player ship model & readability | **3.5 / 10** | Twin-boom Kite reads; three blown-out spheres dominate; toy-drone detail level; no weathering or scale story. |
| 9 | Post-processing / atmosphere / bloom / fog | **2.0 / 10** | Bloom threshold is far too low, grade clips mids, fog flattens all depth; no volumetric light, DOF or tonal separation. |
| 10 | Weather / day-night / visual states | **2.5 / 10** | Params pin states, but storm is sparse rain lines on a sunny frame; night leaves structures/ship day-lit. |
| 11 | VFX (trails, particles, glows) | **2.5 / 10** | Collect ripple/+1 works, but wind ribbons are giant dotted arches, glows are blown-out discs, particles lack hierarchy. |
| 12 | UI / HUD visual design | **4.0 / 10** | Legible, consistent dark-teal glass; but generic SaaS-dashboard style, art-free hangar swatches, cluttered/overflowing mobile HUD. |
| | **Average** | **2.7 / 10** | **Not yet beside Scavengers Reign; needs a visual-foundation rebuild before feature polish.** |

### Top 10 prioritized changes

1. **P0 — Rebuild post/grade/bloom.** Raise bloom threshold, cut bloom/additive exposure by ~60–70%, remove the sqrt/contrast grade that lifts everything into milk, add split-tone grade and filmic rolloff. Acceptance: river/ship highlights retain painted colour and edge detail; <2% clipped pixels at noon; visible black/warm-shadow anchor in every frame.
2. **P0 — Replace uniform cream fog with depth-layered atmosphere and a real sky.** Three aerial-perspective bands, painterly cloud deck/veils, storm cloud wall, sun/moon with controlled halo. Acceptance: foreground/midground/background separate in value & saturation; horizon silhouette reads as shapes, not a white band.
3. **P0 — Rewrite terrain material and ground treatment.** Kill the repeating `sin()` bands and bright vein scribbles; add world-space strata, erosion ribs, lichen/moss patches with crisp ink seams, dark cliff feet, and mesh rock outcrops/boulders/ground cover. Acceptance: terrain holds up at 8 m chase distance and in photo zoom; no visible 3D grid facets or smeared noise; <20% bare flat slope per frame.
4. **P0 — Rebuild hero flora geometry.** Replace flat slab tiers/tube fans with real scalloped parasol canopies (thickness, ribs, drooped rim, painted warm underside), bent blade clusters with leaflet cuts and central ridge, root buttresses with taper and joints. Acceptance: black-fill silhouette test at 64 px distinguishes parasol tree, fan, arch, mushroom; hero canopies never read as flat wedges.
5. **P0 — Ground and re-art-direct structures.** Add terrain-conforming rock aprons/skirts, not flat wedges; redesign bridge, pavilion and shrine with organic load paths, struts, buttresses, patina, carved/ribbed detail and asymmetric ancient-alien form language. Acceptance: structure bases never show a floating cut plane; bridge reads as one continuous inhabited megastructure from 150 m; pavilion stilts terminate in terrain.
6. **P0 — Redesign wind/VFX and tame glows.** Wind becomes 2–3 thin silk ribbons + low mote streams hugging the river, only visible within ~25 m; orb/firefly/thruster sprite radii cut 50–65%; collect ripple becomes a thin multi-ring pulse with chromatic shift, not a white flood. Acceptance: no wind ribbon exceeds ~1.5° visual width outside 8 m; ship silhouette is not occluded by its own glow; collect burst readable for 1.2 s without whitening the frame.
7. **P0 — Unify day/night/weather lighting across all materials.** Introduce shared `uDayTint / uSkyLight / uStorm` uniforms consumed by terrain, structures, ship, flora/fauna; rebuild night as deep teal/indigo with moon rim + saturated bioluminescence; rebuild storm with cloud ceiling, darker cool light, wet sheen on rock/bridge, gusts in foliage, splashes/puddles, rare lightning sheet. Acceptance: structure/ship luminance tracks terrain within ±15% in night/storm; storm and clear differ in cloud, light direction, surface wetness and motion, not just streak count.
8. **P1 — Rebuild ship as hero prop & fix photo/chase framing.** Add layered hull panels, seams, fabric/wood patina, ink contour at grazing angles, asymmetric cargo/charm, smaller shaped engine emitters; keep twin-boom silhouette. Photo mode: collision clearance, min zoom outside geometry, free-focus options. Acceptance: ship occupies 10–14% of frame width at chase distance; no blown-white center; photo orbit never enters terrain/flora for 20 sampled poses.
9. **P1 — Fauna & megafauna pass.** Replace diamond birds/blobby grazers with 3–5 anatomically readable species (manta with wing undulation + trailing filaments, long-necked grazer herds, translucent lantern-jelly with inner organ glow, river skimmers), add one scripted quiet megafauna encounter per region. Acceptance: each species distinguishable as a 64 px silhouette; nearest creature can be framed in photo mode at ≥220 px height with readable anatomy.
10. **P1 — UI art direction: from SaaS glass to field journal.** Paper/ink/brass palette accents, hand-drawn map linework, illustrated ship/skin/upgrade thumbnails, custom display lettering, compact HUD, mobile top bar reflow, dismissible quest card. Acceptance: 390×844 shows no clipped buttons/labels; HUD covers <18% of viewport at rest; hangar shows rendered ship previews; title fits one viewport at 1440×900 with no clipped footer.

---

## 2. How this was judged (evidence & method)

- Played the live build in real Chromium via an isolated incognito profile at **1440×900**, plus a separate shared-Chrome cross-check. Flew with `W`, `Shift` boost and `W+C` descent, collected a light (near-orb approach; a naive manual pass missed because the river wind lifted the ship to the ceiling), opened hangar, upgrades, controls, photo mode (P), orbit/zoom, and pinned day/weather URL states.
- Captured and visually inspected 19 screenshots, all under `docs/judging/lumen-drift/judge1-*.png`; key evidence is referenced inline below.
- Read the relevant source and docs: `app.js`, `post.js`, `weather.js`, `photo.js`, `structures.js`, `heroes.js`, `ecosystem.js`, `fauna.js`, `ships.js`, `minimap.js`, `performance.js`, `styles.css`, `index.html`, `docs/art-direction.md`, `version.js`.
- Clean-run desktop stats at 1440×900 (incognito, `?stats=1`): **60 fps, 16.7 ms, 68–99 draw calls, 137k–163k triangles, 377–556 particles, pixel ratio 1.20, tier high** (`judge1-02-intro-stats.png`, `judge1-03-onboarding-start-stats.png`). Under shared-browser contention/adaptive scaling the renderer dropped to **pixel ratio 0.60 at 42–45 fps / 22–23 ms** and the image became visibly soft — a reminder that the art must stay crisp and readable at the lower scaler step.
- Narrow viewport was tested by resizing the live page to **390×844** in desktop Chromium; touch/coarse-pointer chrome was not active in that capture, so mobile findings below are layout findings, not a touch-control verdict.
- No game code, backlog, version or existing files were modified.

---

## 3. What “Scavengers Reign” actually demands (the bar)

*Scavengers Reign* does not look expensive because it is high-resolution; it looks expensive because of **decisions**:

1. **Hand-drawn line + flat gouache shape.** Every plant, cliff and creature has an authored contour and 2–4 deliberate value planes; forms are simplified but never generic primitives.
2. **Natural, grounded color.** Earthy ochre/umber/sage bases, cool teal/violet shadows, and saturated biological accents reserved for living lights and fluids; light is motivated and directional.
3. **Dense layered ecology at every scale.** Readable megafauna → mid-size plants/creatures → groundcover → spores/fungi/insects → atmospheric motes; nothing is an empty slope.
4. **Tactile, ancient world.** Ruins feel grown and weathered: ribbed, eroded, asymmetric, overgrown, half-buried; nothing looks extruded yesterday or placed on a plane.
5. **Quiet observational composition.** The camera lets you breathe: clear silhouettes against sky/haze, foreground framing masses, midground action, distant scale cues.
6. **A cohesive graphic language** across world and UI — the interface feels like a field instrument from the same world, not a generic web app.

Lumen Drift currently has the *words* of this in `docs/art-direction.md`, but almost none of the *pixels*. The code docs describe a far better game than the build renders.

---

## 4. Area-by-area scoring

### 1) First impression / title & intro art — **3.5 / 10**

**What works**
- The logotype “Lumen Drift” is crisp, legible and has a restrained mint-to-apricot gradient on “Drift.”
- The intro is calm: translucent dark-teal panel, clear single CTA, readable version/daily-world lines.
- The live 3D backdrop is a good idea; the panel does not fully hide the world.

**What fails (visual/play evidence)**
- At 1440×900 the intro card runs off the bottom of the viewport; the version/daily-seed footer is clipped (`judge1-01-intro-desktop.png`).
- The backdrop is the game at its muddiest: a giant flat tan blade fills the left, a bent tube arch at right, a pink low-poly mushroom, and an over-bright white river streak behind the panel. It reads as muddy placeholder geometry, not a painted key-art scene.
- Typography is a generic geometric sans (Poppins-like) with wide bold headline; no hand-lettered, organic or illustrated identity.
- The hint block is a wall of keyboard pills (six rows on desktop, all six stacked on 390×844), pushing the CTA and leaderboard below the fold on mobile (`judge1-19-mobile-intro.png`).
- The stats overlay at top-left collides with other overlays when enabled, hinting at fragile HUD stacking (`judge1-03-onboarding-start-stats.png`).

**To reach 9.5–10**
- Paint a real title backdrop: a composed vista (midground arch + distant spire + foreground hero flora + drifting light, one luminous focal point at the panel’s visual exit). Freeze/slow the camera on a curated hero angle rather than dumping the raw spawn view.
- Replace the geometric title with a custom or hand-drawn display face (organic, slightly flawed ink edges), and add a small painted emblem/creature glyph.
- Restructure the intro: one-line promise, 3–4 key hints max on desktop, touch hints only on coarse pointers, CTA above the fold at 1440×900 and 390×844. Put leaderboard/share behind a secondary “Today’s pilots” drawer.
- Remove the giant card’s opaque mass; consider a left-aligned editorial layout with illustrated field-journal framing so the world is visible on the right.

---

### 2) Overall art direction & *Scavengers Reign* resemblance — **2.5 / 10**

**What works**
- The art bible (`docs/art-direction.md`) is genuinely strong: parasol/lantern/blade language, silhouette rules, warm ink, three-value paint. The beacon shrine + root arch + pale spire composition (`judge1-12-beacon-photo.png`) briefly hints at the intended quiet alien valley.
- Region identity exists in code (moss / crystal / autumn / wetland) and the minimap reflects it.
- The world is calm and non-combative; that tonal choice fits the reference.

**What fails**
- **The render does not look hand-painted.** There are almost no authored contours, ink edges or shape-based shading; most forms are flat-faceted meshes with vertex-gradient colors plus additive glow. The terrain shader produces blurry procedural blotches that read like a compressed JPEG or smeared watercolor, not gouache.
- **Shape language collapses at hero scale.** The parasol tree is three stacked planks (`judge1-16-flora-parasol.png`); root arches are plain brown tubes; fans are giant flat banana blades (`judge1-17-flora-jelly-closeup.png`); structures are boxes/cylinders/cones.
- **No micro-ecology.** Frames are dominated by 60–80% empty slope + bright sky/river. Ground cover is sparse tiny sticks and a few mushrooms; there are no layered fern beds, fungal shelves, hanging vines, epiphyte mats, insect swarms or small animals at readable density.
- **No ancient/mysterious world-building.** Ruins and structures look newly extruded and untextured; there is no sense of culture, growth, erosion or time.
- **Glow replaces paint.** Saturated additive sprites and a bloom pass do the work that value, silhouette and color design should do, producing a soft consumer-game glow instead of biological light.

**To reach 9.5–10**
- Adopt a **two-tier rendering language**: (a) opaque world forms get a custom “gouache shell” material with 3-band value quantization + warm rim ink + screen-space-stable paper grain; (b) only emissive accents use additive glow, tightly masked and never clipping.
- Enforce a per-frame **composition budget**: one foreground framing mass (large, darker, cropped), one midground focal asset (hero flora/fauna/structure), one distant landmark silhouette, plus 3 layers of micro-detail. Every region needs one signature silhouette and one signature color accent.
- Make the art bible executable: add a shader + geometry test scene with 5 approved hero assets and compare screenshots against the checklist before adding any more content.

---

### 3) Color palette & lighting — **3.0 / 10**

**What works**
- The palette seeds are pleasant: sage morning, honey afternoon, rose dusk, mist teal (`app.js` `PALETTES`), and region tints.
- Warm haze/cream sun, teal river and apricot accents are the right *family* for a gentle alien valley.

**What fails**
- **No value structure.** Everything sits in a narrow mid-high band: tan slopes, pale-green moss, cream sky, white river, cream ship, white glows. There is no dark anchor in the frame except thin ink lines and a few brown trunks. It feels like a washed-out sepia photo.
- **Bloom + grade lift mids into milk.** Default post is bloom 0.4 with threshold 0.78 and a `sqrt` + smoothstep contrast + `d*d` composite (`post.js:56-84`), which clips the already-bright sky/river and smears glow over the ship and terrain.
- **Lighting is not directional or naturalistic.** The same pale sun haze sits over every view; terrain shading uses one fixed sun vector with soft bands; structures/ship use independent shading; trees have little cast grounding. The scene lacks cool shadow vs warm light contrast, bounce, occlusion, or atmospheric color shift.
- **Time-of-day is a tint, not a re-light.** `updateLivingWorld` multiplies palette colors and raises `uNight` only for the sky; structures and ship stay day-bright (see midnight screenshot, `judge1-09-midnight.png`).
- **Region drift is palette-swapping, not place-making:** same smooth hill shapes in mauve/ochre/teal.

**To reach 9.5–10**
- Define a strict **60-30-10 value/color rule** per palette: 60% mid earthy local color, 30% deep cool/warm shadow, 10% cream highlight + bioluminescent accent. Add an explicit “deep ink/umber” anchor in every view (cliff feet, foreground foliage, underside).
- Replace the composite grade with a filmic, hue-preserving pipeline: exposure pre-bloom, soft-knee highlight rolloff, highlight bloom only above ~1.2 luminance, green/teal shadow split, warm highlight split, low-strength grain. Target <2% clipped pixels at noon.
- Shift light direction by day phase and region; give terrain a cool sky-fill term and warm key rim; shade structures and ship from the same sun/sky uniforms.
- Reserve high saturation for small biological accents (lumen coral, fungi, insects) against desaturated mineral/plant bases; ban large pure-white additive surfaces outside direct sun disc.

---

### 4) Terrain & environment materials — **2.0 / 10**

**What works**
- Terrain silhouette shaping has a valley corridor, river bed, fork zones, peaks and a 450u streaming tile; the far ridges can frame a horizon.
- The river’s luminous ribbon is a strong wayfinding idea and reads instantly.

**What fails**
- **Smeared procedural look.** `terrainFrag` (`app.js:555-754`) mixes `uRock/uMoss` with sine mottles, strata and paper noise; at 1440×900 it reads as soft, low-frequency blurry patches with no crisp rock structure, no believable strata, no pebble/boulder shapes.
- **Giant empty slopes.** The right half of many frames is a single featureless green-brown wall (`judge1-06-collect-vfx.png`, `judge1-08-dusk.png`). No ledges, overhangs, scree, gullies, roots, vegetation mats.
- **White vein lines everywhere.** The “mycelium vein” term produces bright white sine scribbles across cliffs and slopes (`judge1-04-gameplay-start.png`), looking like a debug grid/string art rather than organic growth; it competes with the river and wind.
- **Visible simplified forms at hero scale.** Landmark peaks are smooth banded cones (`judge1-11-pavilion.png`, `judge1-12-beacon-photo.png`), like low-poly concept maquettes.
- **Geometry/ground intersection.** Structures sit on flat wedge slabs or leave gaps; bridge piers barely meet banks; river bank edges are a flat color change without wet stones, reeds or foam.

**To reach 9.5–10**
- Rebuild terrain shading in world space: triplanar/top-down strata masks, flow-aligned erosion lines, hard-edged painted bands (not sine-only), slope-dependent rock vs moss with crisp inked seams, sparse and subtle bioluminescent veins (≤2% coverage, never brighter than river).
- Add a **terrain detail layer**: instanced boulder/scree clusters, cliff ledge shelves, riverbank wet stones, reed beds, ground-cover mats. Aim for 150–300 extra near-field props per view with 2–3 draw calls (instanced).
- Replace smooth cone peaks with sculpted asymmetric mesas/spires: noise-warped silhouette, stepped strata, broken tops, hanging vegetation, and a distinct shape per landmark kind.
- Add a wetness/roughness term used by weather, and paint river edges with foam lines, bank darkening and shallow-to-deep hue shift.

---

### 5) Flora design & silhouettes — **2.5 / 10**

**What works**
- There is genuine family variety in code and on screen: parasol trees/saplings, fan plants, mushrooms, ferns/tufts, root arches, hanging vines, floating jellies, bioluminescent dots. The dual-arch root frame is the best flora silhouette in the game.
- Intent hierarchy (hero/mid/ambient) exists in `heroes.js` and `ecosystem.js`.

**What fails**
- **The hero parasol is a stack of flat wedges.** In `judge1-16-flora-parasol.png`, `judge1-11-pavilion.png` and `judge1-04-gameplay-start.png`, the “parasol tree” reads as three stacked paper plates/pizza slices with huge planar triangles and visible seams. The promised scalloped rim, underside paint, ribs and hanging lantern bells are not legible at gameplay distance.
- **Fan/rosette plants are banana tubes.** Foreground blades are thick, uniformly lit flat cones (`judge1-17-flora-jelly-closeup.png`) with no leaflet cuts, midrib, bend variation, translucency or ink edge; they block the camera and ship in photo mode.
- **Root arches are plain brown tubes** with no taper, bark, moss or branching; they frame nicely once, then repeat as identical-looking bends.
- **Mushrooms are flat colored caps on sticks**, pink/teal/ochre, lacking gills, warts, glow gradients or clustered ecology.
- **No micro-ecology density.** Ambient tufts are tiny dark strokes; most ground is bare. No carpet species, lichen shelves, epiphytes, bulb colonies, seed pods or fungal rings.
- **Vertex paint loses to bloom.** The careful warm/cool palette in `heroes.js` is washed to cream/olive by lighting + post.

**To reach 9.5–10**
- Rebuild `buildParasolTree` / `parasolGeometry` (`heroes.js:72-400`): a real thick shell with rolled/scalloped rim, 6–9 visible rib ridges underneath, drooping asymmetric lobes, a warm dark underside (two-tone), mottled top color and 2–3 hanging lantern bells with tiny non-blooming cores. Break the canopy into overlapping lobes with varied plane normals; no single flat triangle >~0.8u.
- Rebuild fan/blade species from tapered curved ribbons (`Blade` primitive): central ridge, split tips/leaflets, along-length color gradient, subtle twist and bend; cap size relative to ship (foreground blade height ≤ 1.5× ship height unless it is a deliberate framing hero).
- Rebuild root arches with tapering, knots, secondary roots, hanging aerial roots/vines, moss shelf patches and ink contour; vary curvature per instance.
- Add a real micro-ecology layer per region: 4–6 low ground-cover species (clover-like mats, bulb clusters, fern rosettes, lichen shelves, pod stalks), clustered via Poisson-ish patches, with saturated accent only at 3–5% of assets.
- Acceptance check: black-fill silhouettes at 64 px for each species; no hero canopy is a stack of flat plates; foreground framing species never occludes the ship from chase camera.

---

### 6) Fauna / creature design — **2.0 / 10**

**What works**
- There is a plan for grazers, fish, birds, sky creatures (manta, jelly, pod) and river traffic; creatures add motion to the valley.
- The sky jelly color/teal silhouette in `judge1-17-flora-jelly-closeup.png` is at least identifiable as a jelly.

**What fails**
- **Reads as low-poly confetti and blobs.** In screenshots, the most visible “creatures” are floating tan/pink triangles and diamonds (birds/rays?) around the sky (`judge1-16-flora-parasol.png`, `judge1-12-beacon-photo.png`) and tiny pale fish-glyph clusters along the river (`judge1-04-gameplay-start.png`, `judge1-11-pavilion.png`). They look like paper scraps, not animals.
- **No anatomical hierarchy:** no eyes, mouths, fins, limbs, wing membranes, tails, shells or internal glow are readable at gameplay distance. The jelly is a dark teal dome with four thin sticks.
- **No behavior read.** Motion is not visible in stills and barely on screen; nothing grazes, schools, banks, pulses or reacts. The “sky creatures spotted” counter increments but the encounter is not staged for the player.
- **No megafauna.** *Scavengers Reign*’s soul is giant, quiet, strange animals sharing the valley. Lumen Drift has no creature larger than the ship that the player can fly beside and simply watch.
- **Scale mismatch:** creatures are too small/far to read or too flat/abstract when near.

**To reach 9.5–10**
- Design 5 signature species with distinct 64 px silhouettes and explicit anatomy:
  1. **Cloud Manta** — broad undulating wing with visible spar/finger ridges, trailing 3–5 ribbon filaments, soft underside glow, 12–24u wingspan; slow banking path over the river at predictable windows.
  2. **Reed Grazer** — long-necked, four-legged gentle herd animal with a lantern throat sac; grazing/idle/alert states; groups of 3–6 in glades.
  3. **Lantern Jelly** — translucent ribbed bell with bright inner organ, 6–10 wavy tentacles, pulse-swim, small flotilla near cliffs at dusk/night.
  4. **River Skimmer** — fast low-winged insect/bird that leaves a thin wake line over water; readable banking silhouettes.
  5. **Mossback Pod** — large slow armored herbivore with moss/fungus growing on its back (walking ecosystem), the signature “living island” moment.
- Build them with layered geometry + 3-band paint + thin ink contour, animated with simple procedural bones/shadens; give each a silhouette-defining accent (horns, tail fan, dorsal sails).
- Stage at least one quiet encounter in the opening 60 seconds: e.g., a manta shadow passes overhead, then a grazer herd looks up as you cross the river. Tie onboarding/HUD copy to it.
- Acceptance: each species holds up at 220+ px tall in photo mode; black-fill silhouette test passes; no creature is a flat untextured diamond.

---

### 7) Hero structures / landmarks / ruins — **2.5 / 10**

**What works**
- Beacon Shrine silhouette (tower + conical roof + thin sky beam) is readable and the best of the four (`judge1-12-beacon-photo.png`).
- Bridge gives clear wayfinding and an arch frame; the pavilion adds vertical interest; the root arch + shrine + spire composition is the closest the game gets to quiet wonder.
- Ink-shell idea is right in principle.

**What fails**
- **Floating, paper-thin foundations.** Beacon sits on a flat beige trapezoid sticking out of the slope (`judge1-12-beacon-photo.png`); bridge piers end in mid-air/are hidden; pavilion stilts extend past the deck like scaffolding and terminate in chunky rock blocks (`judge1-11-pavilion.png`). These read as ungrounded kit pieces.
- **Blockout geometry.** Bridge = extruded shape with three arch holes + slab deck; pavilion = boxes + long cylinders + four-sided pyramid roof; shrine = 8-sided cylinders + cone. No organic/ancient detail, ornament, structural logic, weathering or moss.
- **Lighting/material mismatch.** Structures are flat tan/plum with little shading variation; at midnight the bridge is still day-lit cream (`judge1-09-midnight.png`), proving they do not participate in world lighting.
- **Landmarks are cones.** Peaks are smooth, evenly banded cones—visually closer to sandcastles than *Scavengers Reign*’s eroded, overgrown monoliths.
- **No ruined/story detail:** no broken spans, collapsed roofs, hanging cables, carved glyphs, nests, roots splitting stone, or scale cues.

**To reach 9.5–10**
- Make grounding a hard rule: every structure gets a rock/root apron that samples terrain across its footprint and merges into the slope (skirt with noisy displacement, rocks, moss). No flat foundation wedges visible from any flight angle.
- Rebuild the four hero types with an **organic-ancient-megastructure** language:
  - **Beacon Shrine:** ribbed, cocoon/lantern tower; asymmetric flared buttresses; carved bands and hanging bells; warm inner glow leaking through slit windows; moss/roots climbing the base. Keep the readable tower + beam.
  - **River Span:** multi-arch viaduct-gateway with thick tapered piers rooted into banks, broken side spans, hanging roots/vines, beacons at keystones, a walkable/landing deck; make it feel ancient and inhabited.
  - **Stilt Pavilion:** cluster of woven/ribbed pod dwellings growing from 2–3 trunk-like stilts that branch into the slope; no overlong poles piercing the deck; dock like a root tendril over water.
  - **Ruined Observatory:** tilted domed shell cracked open, ring of leaning monoliths with weathered carvings, hanging astrolabe/lens, overgrowth; silhouette visible from 150 m.
- Add landing/overgrowth layers: moss caps, vine curtains, small nesting creatures/glow fungi on structures; 2–3 damage states per type.
- Acceptance: in 10 random teleport shots, no structure base shows a floating plane; bridge reads as one continuous structure from 150 m; every type has at least 3 detail scales (silhouette, mid rib/arch, near ornament/moss).

---

### 8) Player ship model & readability — **3.5 / 10**

**What works**
- The Kite-class twin-boom silhouette is distinctive and readable from behind; cream hull + sage/teal trim + apricot wing accents fits the palette family.
- New player skins/trails give progression hooks; ship stays centered for easy orientation.

**What fails**
- **Blown-out core.** The three central bright spheres/glows merge into a white blob (`judge1-04-gameplay-start.png`, `judge1-07-bridge-hud.png`), destroying the center of the model; the ship reads as a white “Mickey” shape from behind.
- **Toy-drone detail.** At 1440×900 the ship is only ~260 px wide and made of simple cylinders, cones and flat panels; no panel lines, fasteners, fabric wraps, patina, edge wear or asymmetric cargo that would sell “lived-in scout”.
- **No ink/contour presence at chase distance.** The doc’s “warm ink” is barely visible; the ship merges into bright backgrounds and is dominated by bloom.
- **Camera/scale issues.** It is often occluded by foreground blades/canopy (chase camera has no foliage clearance? photo mode definitely not), and relative to 10u flora it feels like a small toy rather than a craft dwarfed by an alien world.
- **Skin system is UI-only in feel:** there is no painted/decal identity beyond recolor gradients.

**To reach 9.5–10**
- Rebuild the ship as a hero prop: keep twin-boom Kite planform, but add layered hull shells with thick chamfered panels, visible seams/rivets, fabric/tarp wraps, wood/brass or ceramic patina, asymmetric antenna/charm/cargo, a clear cockpit “eye”, and a tapered engine bell per side. Add a dedicated hand-inked contour pass at chase distance.
- Shrink/reshape engine glow to two small warm cores + short soft plume; remove the central white bloom sphere. Ensure the ship silhouette reads dark against bright river/sky and bright against dark cliffs.
- Increase on-screen presence: reduce chase distance slightly or widen ship by ~15%; add gentle banking/lag, thruster puffs, and a thin organic power trail tinted by the equipped trail.
- Add camera collision/occlusion handling against hero flora and terrain in chase and photo modes; clamp photo min distance outside geometry and add auto-pull-forward on obstruction.
- Acceptance: ship remains readable with a black-fill silhouette at 160 px width; center pixels never exceed bloom knee; at least 5 distinct skin identities visible in hangar previews, not just hue swaps.

---

### 9) Post-processing / atmosphere / bloom / fog — **2.0 / 10**

**What works**
- A hand-rolled post chain exists and runs fast (4 extra draw calls, half-res bloom); desktop gets bloom + grade + vignette; `?post=off` exists.
- Vignette gives a slight cinematic frame; stars appear at night.

**What fails**
- **Bloom is the primary visual bug.** With `threshold = 0.78`, `knee 0.25`, `bloom 0.4` and additive bright pass (`post.js:84-160`), the bright sky, river, ship and glows all cross threshold. The bloom then smears over the whole frame, creating a milky halo around the ship (visible in every gameplay shot) and washing out color.
- **The grade crushes/milks midtones.** `sqrt` decode + smoothstep contrast 0.4 + saturation 1.12 + d*d re-encode (`post.js:56-81`) lifts low mids into pale beige and clips highs. The result is low contrast, chalky, and desaturated where it should be richest.
- **Atmosphere is a single creamy fog.** Terrain fades to `haze` from 74→224u (`app.js` terrainFrag) with almost no hue/saturation/value shift; distant ridges vanish into pale yellow soup instead of reading as layered blue/teal silhouettes. There are no light shafts, no depth-of-field, no cloud shadows, no volumetric glow around sun/moon, no heat/cold color separation.
- **Half-res bloom is visibly blocky/haloed** around thin geometry (ship beams, arch tubes) — in screenshots you can see a soft cream halo bleeding over edges.
- **No secondary post identity:** no painterly paper/canvas grain, no ink edge pass, no chromatic aberration (except maybe subtle), no motion blur/DOF for boost.

**To reach 9.5–10**
Implement a new post stack (keep the same render-target skeleton in `post.js`):
1. Scene render → HDR-ish RGBA16F target (already HalfFloat).
2. **Bloom only on true emitters:** threshold ~1.25–1.5 scene-linear, soft knee 0.3; 3-level mip/downsample blur (not single half-res) with low intensity ~0.12–0.2; tint bloom warm/cool by source; exclude sky/sun/river base color from bloom by writing an emissive mask or keeping their linear values below threshold.
3. Exposure/tonemap: filmic ACES-like or custom soft shoulder; preserve hue; exposure per day/weather uniform.
4. Grade: cool teal-green shadows, warm amber highlights; mild saturation 1.05–1.1; contrast curve anchored at 0.45; optional 3D LUT generated once (256³ or 16³ via shader) rather than ad hoc math.
5. Atmosphere: depth-based 3-band aerial perspective (near crisp, mid desaturated cool, far low-contrast sky-tinted), plus sun in-scattering halo, god-ray wedge quads or screen-space radial blur from sun with occlusion; subtle paper grain overlay (static screen-space 2–4% opacity); depth-of-field only in photo mode/boost.
6. Vignette 0.25–0.4 (not 0.9); optional subtle chromatic edge only on boost.
- Update terrain/flora/fauna/structure/ship fog uniforms to match the new atmosphere; remove the pale `haze` mix that hides midground.
- Acceptance: at 1440×900 noon, highlight clipping <2% of pixels; ship edge and arch tubes have no cream halo; far ridge colors are cooler/bluer than foreground; every frame has values <0.25 and >0.85 in the 5th/95th percentile; bloom visibly only on small emissive accents.

---

### 10) Weather / day-night / visual states — **2.5 / 10**

**What works**
- URL pinning works: `?weather=clear|drizzle|rain|storm`, `?day=0..1`, `?cycle=off`; stats confirmed weather/gloom/rain values.
- Night adds stars and darkens terrain/sky; a storm state exists and rain streaks follow the camera.
- Automatic warm→cool weather cycle and gameplay storm are distinct systems (good separation).

**What fails**
- **Storm is nearly invisible.** `judge1-10-storm.png`: same pale beige sky, same cream sun, same bright river, sparse thin blue-gray vertical line segments (460 drops, one LineSegments draw call, `weather.js`), no cloud ceiling, no darkening of light direction, no wet reflection on bridge/rocks/leaves, no wind motion in foliage, no puddle rings, no lightning, no haze density change. It reads as “light rain lines drawn over a sunny scene.”
- **Drizzle/rain are only a streak-count/opacity slider** (`weather.js:40-80`), with `gloom` only scaling palette colors slightly (`app.js:179-201`); sky does not switch to clouds, sun stays visible.
- **Night leaves the world day-lit.** `judge1-09-midnight.png`: bridge, ship and arch stay cream/tan; haze at the horizon remains daylight cream; river stays bright white-green; only sky/stars and terrain tint change. Dusk (`judge1-08-dusk.png`, day=0.5, night=0.7) is a muddy gray-brown with bright bridge and a weird cream horizon band.
- **Sun/moon discs look like flat gray/tan circles** even in day; ringed planet is a pale blob; stars are uniform white hash dots.
- **No transition craft:** no painted cloud drift, no storm front roll-in, no glints/fireflies awakening at dusk, no long blue shadows at sunrise/sunset.
- **Weather has no gameplay/visual readability:** no wetness on UI? no wind UI except tiny wind pill; no danger mood.

**To reach 9.5–10**
- Create a single **LivingSky / Atmosphere state** with 4 time bands (dawn/noon/dusk/night) × 4 weather states, driving shared uniforms: sun direction/color/intensity, sky zenith/horizon colors, cloud coverage/color/speed, fog density/color, ambient cool fill, wetness, wind strength, bloom/grade exposure.
- Sky shader: replace sine/`vnoise` gradient with layered fbm cloud deck (2–3 octaves, shaped cirrus + cumulus near horizon), sun/moon disc with soft limb + halo, ringed planet with painterly bands, stars concentrated in a Milky Way band with twinkle; night sky deep indigo/teal with subtle nebula.
- Storm rebuild: thick rolling cloud wall (sky shader + large camera-following cloud planes), 40–50% darker cool key light, blue-gray fog with depth, rain as layered camera-facing ribbon particles (near streaks + far sheets) + ground splashes/ripple sprites on river and bridge, wetness specular/lookdev on rock/wood/metal, foliage gust sway amplitude ×2.5, occasional soft sheet-lightning flash that briefly rim-lights terrain/silhouettes (no harsh bolt needed), wind audio. Puddles on bridge deck using normal perturbation in structure shader.
- Night rebuild: moon key + cool fill uniforms applied to terrain, structures, ship, flora; emissive accents boosted 2–3× saturation (teal/orange), fireflies and river plankton become primary lights; long soft shadows/occlusion, warm window/lantern pools around shrine/pavilion.
- Dusk/dawn: move sun low on horizon, warm rim on rock tops, cool violet-shadow valley, saturated peach/rose sky bands, 2× longer shadows.
- Acceptance: clear vs storm screenshots differ in mean luminance by ≥35%, sky cloud coverage >50%, visible wet specular/reflections, and foliage motion; structure/ship relative luminance tracks terrain in all day phases (ratio 0.8–1.25); night contains at least 3 distinct light colors (moon cool, lumen teal, warm window) and zero day-cream large surfaces.

---

### 11) VFX (trails, particles, glows) — **2.5 / 10**

**What works**
- Collect feedback exists: score chip pop, +1 counter, firefly orbiting the ship, terrain ripple ring, particle burst, chime; `judge1-06-collect-vfx.png` shows the ripple clearly.
- Engine/wing glows, orb sprites, visitor glows, wind motes, trail particles, onboarding dotted trail — the system list is rich.
- Performance holds 60 fps with ~350–550 particles.

**What fails**
- **Wind ribbons are a visual bug at gameplay scale.** In nearly every forward-flying shot (`judge1-04-gameplay-start.png`, `judge1-05-gameplay-fly.png`, `judge1-12-beacon-photo.png`), the 8 wind strands render as giant cream dotted wire arches looping over/around the ship and across the river, looking like broken debug splines or a particle net. They dominate the center of the screen and obscure hero assets. Cause: wide billboard quads (0.3–0.66u×8) close to camera + additive bright orb color + window extending 168u behind ship, with no near-camera fade or max visual width.
- **Collect ripple is a giant white band.** The terrain ripple (`uRippleAge`, radius grows 17u/s, additive `mix(uOrb,1.0,0.3)` at 0.95) floods a wide strip of ground with cream light (`judge1-06-collect-vfx.png`), reading like a searchlight sweep, not a delicate bioluminescent pulse.
- **Glow hierarchy is flat.** Orbs, thruster cores, fireflies, collect bursts and window planes are all near-white additive; nothing is dim or saturated teal/orange. Ship center blows out; lights read as white balls rather than colored living light.
- **Particles are generic.** Sphere-trail puffs and burst particles look like soft white cotton; no streaks, no species-specific spores/pollen, no sense of air resistance or current.
- **Onboarding/wind trails clutter.** Dotted arcs of wind + orb rings + ship trail overlap, turning the hero into a snowstorm of dots and lines.
- **No impact/boost read:** boost speed lines are faint; no FOV kick/blur, no wake distortion, no color separation.

**To reach 9.5–10**
- Rewrite `wind.js` presentation: 2–3 thin silk-like ribbons (actual width ≤ 0.12–0.2u) that hug the river surface, fade out within 20m of camera (never cross the ship), glow teal/aqua with subtle dashed flow; motes as tiny sparse sparkles biased to water level. Cap near-camera opacity to zero; replace additive cream with teal/white core.
- Rebuild glow sprites with colored falloff: saturated inner color, no white-out; clamp screen-space size; HDR values chosen so only cores cross bloom threshold. Reduce orb size 40%, firefly size 35%, thruster glow 65%.
- Rework collect FX: 3 concentric thin pulsed rings (teal→warm, 0.6–1.2s), 12–20 short directional spark streaks that arc into the ship, brief local firefly bloom, subtle paper/ink ripple decal; no full-screen exposure bump or terrain flood.
- Trail: curved ribbon mesh with tapered alpha, color by palette + equipped trail, faint paper-fiber texture, breaks into motes on boost; speed lines only during boost/current, thin and sparse.
- Add ambient VFX layers per region: drifting pollen in sunbeams, fireflies at dusk, river mist near forks, falling leaf flecks in autumn, crystal dust in highlands; all low-opacity and depth-aware.
- Acceptance: in 10 boost/current frames, no wind ribbon occludes the ship or exceeds 2% screen area; ship core pixels <2% clipped; collect ring max luminance below bloom knee + 0.1; all emissive VFX use at least two hue families.

---

### 12) UI / HUD visual design — **4.0 / 10**

**What works**
- HUD is legible and consistent: dark teal translucent surfaces, cream text, thin borders, coherent icon set, keyboard hints, good contrast.
- Minimap is informative: river band, landmarks, lights, visitors, region label, guide rows, compass strip; active `M` toggle and `?` legend work.
- Photo mode hides HUD cleanly; hangar and controls modals are readable with sensible tabs; audio mix panel exists.
- Some thoughtful UX: onboarding goal card, quest storm meter, wind-current pill, toasts.

**What fails**
- **Generic SaaS-dashboard aesthetic.** Rounded glass cards, Inter/Poppins-like sans, pill tabs, plain gradient swatch rectangles (`judge1-13-hangar.png`, `judge1-14-hangar-upgrades.png`). Nothing about the UI suggests an alien field journal, a hand-made instrument, or *Scavengers Reign*’s organic graphic language. It is the same UI template used by countless AI-generated web apps.
- **No art in the shop.** Hangar cards show a single gradient strip instead of a painted ship/upgrade/trail preview; skins differ only by a hue ramp; upgrades share identical pastel bars. The player cannot see what they are buying.
- **HUD overload at 1440×900.** At rest the frame carries: brand, score chip, visitor chip, photo, map, help, sound, audio, lumen chip, All apps, compass strip, bloom-run card (left), minimap panel with guide (right), wind pill (bottom left), bottom pill (+1 / pips / shrine distance), onboarding/goal card, toast, top-left tip, and stats overlay. Five separate overlays compete with the world; the ship and horizon are boxed in by UI.
- **Overlap/collision bugs.** Stats overlay collides with the onboarding goal card and tip at top-left (`judge1-03-onboarding-start-stats.png`, `judge1-05-gameplay-fly.png`); center-screen unlock toast sits on top of the ship/landmark (`judge1-11-pavilion.png`); bottom "Beacon Shrine · bring lights here" overlaps lower scene.
- **Mobile layout breaks.** At 390×844 (`judge1-18-mobile-gameplay.png`): brand text is reduced to a dot at far left; “All apps” clips off the right edge; compass strip sits under the top bar; bloom-run card (260px wide) and minimap panel overlap the upper third; region label truncates to “CRYSTAL HIG…”; minimap guide rows vanish; the ship sits behind the HUD stack. On mobile intro (`judge1-19-mobile-intro.png`), the card overflows the viewport and the CTA is below a wall of desktop key hints.
- **Minimap art is generic radar.** Dark navy glass with thin teal rings and text; it could be a map from any sci-fi HUD. No painted/topographic/ink character, no hand-drawn landmarks, no explorative cartography feel.
- **Typography lacks distinction.** Title, HUD and body all use one geometric/neutral sans family; no display face, no hand-drawn labels, no editorial hierarchy beyond weight/size.
- **Photo bar/HUD labels are functional but charmless:** “Save PNG”, “Exit”, “Photo mode · drag orbit · scroll/pinch zoom · P exit · Enter save”.

**To reach 9.5–10**
- Define a UI art bible: **“field instrument / naturalist’s journal”** — warm vellum/ink/dark-teal lacquer, brass/apricot accent, hand-drawn map linework, engraved or brush-drawn icons, a custom organic display face for titles and region names, humanist sans for body. Keep WCAG contrast.
- Minimap as hand-drawn cartography: parchment/teal wash, ink contour river, hand-sketched landmark glyphs, discovery ink blooming onto paper as you explore, compass rose with character. Use the same map art in a full-screen map (Tab/M) with region journal entries.
- Hangar as a living workshop: left column painted 3D ship preview on a turntable (use live Three.js thumbnail renderer or pre-rendered sprite sheets), illustrated icons for each skin/trail/upgrade, before/after stat bars that look like carved gauges; no plain gradient rectangles.
- HUD consolidation: at rest show only score/lumen, compact compass, minimap, and one contextual goal card. Move bloom-run pips/storm meter into the minimap card or fold-out; auto-hide guide rows after first minute; make toasts top-center beneath compass with backdrop and no overlap; move stats overlay to a reserved debug corner or hidden behind `?stats=1` + key.
- Mobile-first layout: 390×844 top bar = brand mark + 3 primary icons (photo, map, help) + overflow sheet; hide full “All apps” text behind icon; move minimap to collapsible bottom sheet, goal card compact, ensure nothing clips and ship stays visible; touch hints only on coarse pointers; intro CTA above fold with hints collapsed to one line.
- Title/controls/photo bar restyled consistently; use illustrated keycaps or ink glyphs.
- Acceptance: at 1440×900 resting HUD covers <18% of pixels and no element overlaps; at 390×844 zero clipped text/buttons, CTA visible without scroll, at least 50% of viewport clear of persistent UI; hangar contains rendered previews for every item; UI type uses a distinct display + text pairing.

---

## 5. Concrete comparison: current frame vs *Scavengers Reign*

| Dimension | *Scavengers Reign* bar | Lumen Drift today (evidence) | Gap |
|---|---|---|---|
| Line & shape | Authored ink contours, deliberate organic silhouettes, asymmetric anatomy | Flat-shaded low-poly unions; huge planar triangles; tube arcs; smooth cones (`judge1-16`, `judge1-12`) | No authored shape pass; primitive-driven |
| Paint/surface | Flat gouache with visible brush variation, paper tooth, 2–4 value blocks | Vertex gradients + sine noise + bloom; smeary hillsides, white vein scribbles (`judge1-04`, `judge1-08`) | Material rebuild needed |
| Color/light | Naturalistic earth base, cool deep shadows, saturated biological accents; motivated sun/moon | Beige/olive monochrome, clipped whites, no cool shadow anchor; night unlit structures (`judge1-09`) | Rebuild grade + shared lighting |
| Ecology density | Every frame layered with megafauna, mid flora, groundcover, fungi, insects, spores | Empty slopes; sparse tiny sticks/mushrooms; flat diamond birds, fish glyphs (`judge1-04`, `judge1-11`) | Missing micro + mega layers |
| World texture | Ancient, weathered, grown-over structures and ruins | Extruded bridge, box pavilion, ship-on-wedge foundations (`judge1-07`, `judge1-11`, `judge1-12`) | Grounding + art pass |
| Atmosphere | Layered haze, volumetric shafts, weather as a character | Cream fog + low-threshold bloom + sparse rain lines (`judge1-10`) | New post stack + living sky |
| Camera/composition | Quiet, patient, foreground-midground-background staging | Ship centered in a tunnel of HUD; foreground leaves clip camera; wind arcs clutter center | Composition budget + camera fixes |
| UI | Part of the world’s graphic language | Generic dark-glass SaaS dashboard with gradient swatches (`judge1-13`, `judge1-14`) | Full UI art direction |

---

## 6. Implementation plan (P0 / P1 / P2)

All estimates assume current Three.js codebase, procedural assets only (no external art pipeline required), and and mobile budget target: 60 fps high desktop, ≥30 fps mid mobile with crisp silhouette readability at reduced pixel ratio.

### P0 — Foundation (must land first; without these, asset upgrades will still look wrong)

**P0-1. Post/grade/atmosphere rewrite** — `apps/lumen-drift/post.js` (`createPost`, `COMPOSITE_FRAGMENT`, `BRIGHT_FRAGMENT`), `app.js` (render path ~265-277, `terrainFrag` fog block 728-753, sky frag 300-419), new shared `atmosphere` uniforms.
- Raise bloom threshold to 1.25–1.5, bloom intensity 0.12–0.2, 3-level blur; add emissive-only mask or keep base materials below threshold.
- Replace composite grade with filmic tonemap + shadow/highlight split + mild grain; expose `uExposure`.
- Replace terrain haze with 3-band depth atmosphere; sky gets fbm cloud deck, painterly sun/moon, storm cover.
- **Acceptance checks:** automated screenshot check at 3 pinned day phases: 1440×900 noon clipped pixels <2%; 5th/95th percentile luminance spans ≤0.22 to ≥0.86; no cream halo around ship edge; clear vs storm mean luminance delta ≥35%; measured frame time stays ≤16.7 ms on the reference desktop.

**P0-2. Terrain & ground-cover rebuild** — `app.js` `terrainFrag` (555-754), `vertexShader`, `ecosystem.js` (`buildTuftGeometry`, `buildRockGeometry`, placement streams), `world.js` helpers.
- World-space strata/erosion shading; remove/reduce sine-vein scribble; add slope/cavity/height masks; crisp inked moss seams; darker wet bank.
- Add instanced boulders/scree/reed beds/lichen shelves; region-specific surface signatures.
- **Acceptance checks:** near-ground photo shot at 8 m shows rock strata + 3 detail scales; vein accent coverage <2%; valley-floor screenshots have ≥25% non-bare pixels; no visible terrain tile seam across 450u stream.

**P0-3. Hero flora shape rebuild** — `heroes.js` (`parasolGeometry`, `buildParasolTree`, `buildParasolSapling`, `buildLumenTuft`), `ecosystem.js` (`buildFanGeometry`, `buildArchGeometry`, `buildMushroomCaps`, `buildJellyBell`), `docs/art-direction.md` as acceptance sheet.
- New thick scalloped parasol shell with ribs/underside/lanterns; curved split blades; tapered organic arches with secondary roots; clustered mushrooms with gills/glow; ambient groundcover mats.
- **Acceptance checks:** 64 px black-fill silhouette sheet for 8 species, all distinct; hero canopy uses no flat plate >0.8u; foreground framing plant never intersects chase camera over 200 sampled frames; close-up screenshots judged against reference checklist by a second reviewer blind to implementation.

**P0-4. Structures grounding & redesign** — `structures.js` (`buildBeacon`, `buildPavilion`, `buildBridge`, `buildRuins`, `STRUCT_FRAG`, instancing).
- Terrain-conforming rock aprons; remove flat wedges; redesign each type to organic/ancient language; add patina, moss, roots, glowing slit windows, structural ribs; share day/night/storm lighting uniforms.
- **Acceptance checks:** 12 teleport viewpoints across 4 types: zero visible foundation cut-planes; bridge continuous from 150 m; structure night luminance within 0.8–1.25× neighboring terrain; draw calls +≤8 vs current.

**P0-5. VFX cleanup + weather/night unification** — `wind.js` (ribbon geometry/shader), `app.js` (orb/firefly/glow/ripple constants at 2173-2840, 3960-4035), `weather.js`, `app.js` `updateLivingWorld` (173-201), new shared lighting uniforms in all material shaders.
- Wind silk strands; reduced glow sizes; collect rings; shared `uDayTint/uSkyLight/uStorm` consumed by terrain, structures, ship, flora, fauna; storm cloud/rain sheets/wetness + lightning flash; night moon key + saturated emissives; day-phase sun movement.
- **Acceptance checks:** no wind ribbon within 20 m of camera; ship center clipped pixels <1%; collect ring max luminance below bloom knee + 0.1; night structure/ship relative luminance ratio 0.8–1.25× terrain; storm frame shows cloud cover >50%, rain sheet density ≥3× current, specular wet response on bridge, foliage sway amplitude ≥2.5× clear.

### P1 — Identity & content (after P0 lands)

**P1-1. Ship hero rebuild + camera/photo fixes** — `app.js` ship builders (~1331-2160), `photo.js` (`ORBIT`, `applyOrbit`, collision), chase camera block in `app.js`.
- Layered hull, ink contour, patina, asymmetric details, smaller engine cores; camera obstruction avoidance; photo min-distance auto-clear.
- **Acceptance:** ship reads at 160 px black fill; no photo pose inside geometry in 20 sampled orbit/zoom poses; ≥5 skin previews.

**P1-2. Fauna & megafauna pass** — `fauna.js` builders/placement, `app.js` visitor creatures (~2358-2748), `ships.js` river traffic.
- 5 species redesign + one staged sky manta encounter in first 60 s; anatomy, animation, silhouette accents; no flat diamonds.
- **Acceptance:** silhouette sheet; photo-frame heights ≥220 px; 3 species visible in a 60 s opening flight; creature draw calls +≤6.

**P1-3. UI art direction & mobile layout** — `styles.css`, `index.html`, `meta.js`/hangar rendering in `app.js` (~3322-3830), `minimap.js`, `photo.js` bar.
- Field-journal design system, hand-drawn minimap, hangar previews, HUD consolidation, mobile top bar/CTA fixes.
- **Acceptance:** 1440×900 HUD coverage <18%, no overlaps; 390×844 no clipped labels, CTA above fold, ship visible; hangar previews render for all items; axe contrast pass.

**P1-4. Title/intro key art & onboarding presentation** — `index.html` intro, `styles.css` (`.overlay/.panel/.start-btn`), `app.js` pre-start camera, `onboarding.js` copy.
- Curated painted backdrop, custom display type, compact hints, above-fold CTA, single-goal onboarding card restyled as field note.
- **Acceptance:** intro fits 100vh at 1440×900 and 390×844 without scroll; CTA visible; backdrop shows at least one hero flora + one landmark silhouette + one moving creature in first frame.

### P2 — Polish & depth (to move 9.5 → 10)

**P2-1. Region signature passes** — `world.js`, `ecosystem.js`, `terrainFrag`, structures: four regions each get unique flora families, color script, landmark type, ambient VFX (autumn leaves, wetland fireflies/mist, crystal dust, moss spores) and a signature megafauna.
**P2-2. Cinematic states & photo mode** — photo free-camera/dolly/DOF/filter presets; boost camera shake/blur; sunrise/dusk golden hour grading; storm lightning; resting creature encounters.
**P2-3. Motion & secondary life** — wind sway on all flora, creature breathing/blinking, cloth/flag flutter on structures, water flow foam, floating spores, interactive lumens (plants react to ship pass). Acceptance: every static screenshot contains at least 3 visible motion cues; per-frame CPU remains within budget.

---

## 7. Screenshot index (all under `docs/judging/lumen-drift/`)

| File | What it proves |
|---|---|
| `judge1-01-intro-desktop.png` | Clean desktop intro at 1440×900: muddy backdrop, generic type, footer clipped at bottom. |
| `judge1-02-intro-stats.png` | Intro with `?stats=1`: 60 fps / 16.7 ms / 82 calls / 163k tris / pr 1.25 on clean run. |
| `judge1-03-onboarding-start-stats.png` | First-flight gameplay at 1440×900: 60 fps / 16.7 ms / 68 calls / 137k tris / pr 1.20; blown-out river, wind arcs, HUD collisions. |
| `judge1-04-gameplay-start.png` | Clean gameplay start (onboarding skipped): sepia/olive wash, white vein scribbles, sparse flora, big arcs around ship. |
| `judge1-05-gameplay-fly.png` | Forward flight: dotted wind arcs, arch, cone spire, empty slopes; stats overlay overlaps goal copy. |
| `judge1-06-collect-vfx.png` | Collect +1 state: giant white-green terrain ripple, rain lines, flat green slope, pink mushroom cluster. |
| `judge1-07-bridge-hud.png` | River Span with HUD: blocky aqueduct, flat foundation, pale river, banded cone peak. |
| `judge1-08-dusk.png` | `?day=0.5&cycle=off&weather=clear` photo view: grey-blue sky, stars, day-bright bridge/ship, cream horizon band. |
| `judge1-09-midnight.png` | `?day=0.75`: bridge and ship still cream/day-lit against navy sky. |
| `judge1-10-storm.png` | `?weather=storm`: same sunny beige valley with sparse thin rain lines. |
| `judge1-11-pavilion.png` | Stilt Pavilion: overlong poles/scaffolding, chunky footing blocks, floating-looking deck; wind ribbons and cone spire. |
| `judge1-12-beacon-photo.png` | Photo mode clean frame near Beacon Shrine + root arch + spire: best composition, still flat wedge foundation and washed terrain. |
| `judge1-13-hangar.png` | Hangar skins tab: generic glass dashboard, gradient-strip swatches, no ship previews. |
| `judge1-14-hangar-upgrades.png` | Upgrades tab: identical pastel bars, no illustrated identity. |
| `judge1-15-controls.png` | Controls legend: legible but generic modal. |
| `judge1-16-flora-parasol.png` | Hero parasol tree from side: three stacked flat tiers, flat-shaded facets, floating diamond birds in sky. |
| `judge1-17-flora-jelly-closeup.png` | Photo zoom inside foreground: giant banana-blade fan, flat teal jelly blob, clipped camera. |
| `judge1-18-mobile-gameplay.png` | 390×844 gameplay layout: clipped brand/All apps, stacked HUD covering upper frame, truncated region. |
| `judge1-19-mobile-intro.png` | 390×844 intro: desktop hint wall, CTA below fold, clipped top bar. |

---

## 8. Final verdict

Lumen Drift has an art bible and a feature list that point toward *Scavengers Reign*, but the live build’s actual pixels are still a prototype: primitive geometry, an over-bloomed sepia wash and a generic glass HUD. The fastest path to 9.5–10 is not more flora species or more UI cards. It is a **P0 visual rebuild** of post/light/atmosphere, terrain material, hero flora/structures, VFX wind/glow readability, and shared day/weather lighting — followed by ship/fauna/UI art direction. Until then, every new feature lands on a canvas that actively fights it.

**Current overall art score: 2.7 / 10. Target after P0+P1: 9.5–10 / 10.**
