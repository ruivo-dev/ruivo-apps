# Lumen Drift v0.42.0 — Judge 2 Model Overhaul Re-score
**Report:** `/Users/ruivo/.t3/worktrees/repo/t3-a9918645-a64ea49d4a4d4561/docs/judging/lumen-drift/models/rescore-2-creatures.md`
**Live build:** `https://apps.ruivo.dev/lumen-drift/?v=042&cb=<ts>&debug=1` — verified `v0.42.0`
**Session:** fresh real Chrome 1440×900, `?debug=1`, “Begin flight”, teleport probes to a live mossback anchor, chase + photo mode (P, FOV 38–44), instance-matrix decoding. No game code modified. ~6-minute timebox: this is a targeted verification, not a full re-audit of every asset.
**Screenshots:** `docs/judging/lumen-drift/models/rescore2-model-*.png` (8 PNGs, all inspected; the attempted grazer shot was invalid due to camera clip and is not kept).

---

## 1. Before → after score table (same 10 areas)

| # | Area | v0.41.1 audit | v0.42.0 re-score | Evidence / why |
|---|---|---:|---:|---|
| 1 | Player scout ship model & material craft | 6.0 | **8.0** | `rescore2-model-ship-photo.png`, `rescore2-model-ray-photo.png`: slatted cream wings with hoops/frame lines, tail fin + antenna, ring canopy, cowled gold-rim engines with visible fan blades; coherent warm cream/olive/gold palette and ink detail. Still clean-vector low-poly rather than gouache brushwork. |
| 2 | Terrestrial megafauna / dinosaurs (mossback, reed grazers) | 4.0 | **7.5** | `rescore2-model-colossus-d40.png`, `-d20.png`, `-d10.png`, `-photo.png`, `rescore2-model-ship-photo.png`: mossback is now a genuinely imposing ~20u animal with constant scale, thick jointed pillar legs + toes/hooves, mosaic shell plates + shelf mushrooms, curved neck with dorsal ridge, beaked skull with brow/eye/horn forms; grazers visible on right of `-d10.png` are larger and more solid. Still faceted paper plates on the neck, and no single screenshot shows the full body + head together from a normal chase/photo angle. |
| 3 | Sky megafauna (dust-drifter sky rays) | 5.0 | **7.5** | `rescore2-model-ray.png`, `rescore2-model-ray-photo.png`: rays are now world-anchored and approachable — nearest ray was at y≈13.8, 20u ahead of a teleport, entering frame as a large blue-grey wing/body with cambered membrane and quad-cell rays. Passes right beside the ship. Face/gills/eyes/tendrils were not clearly readable from below in this pass. |
| 4 | Small fauna (fish, skimmers/birds, jellies, insects) | 3.5 | **6.5** | `rescore2-model-ship-photo.png` top: new skimmers read as long-winged birds with head/neck/tail silhouettes, not flat V strips (56 birds in stats). `rescore2-model-ray.png` / `-d10.png`: leaping fish are visible as small fish-shaped animals in river (blue/red flashes), though still tiny at distance. Jellies not observed. |
| 5 | Hero flora geometry (parasol trees, fan trees, ferns, set pieces) | 5.5 | **7.0** | `rescore2-model-ship-photo.png` background shows more layered multi-pad parasol/mushroom clusters; `-d10.png` riverbank shows varied rosette/fan plants and shelf fungi. I did not get a fresh close-up of the rebuilt riff fans/fiddleheads, so this score is deliberately capped and provisional. |
| 6 | Groundcover, reeds, lilies, rocks & botanical density | 6.5 | **8.0** | `rescore2-model-colossus-d10.png`, `rescore2-model-colossus-photo.png`, `rescore2-model-ship-photo.png`: denser, more three-dimensional rosettes, spiky fans, clover/grass clumps, lily pads, coral tufts and layered ground colour; the old yellow polka-dot look is greatly reduced. Still some repeated rosette stamps. |
| 7 | Structures (beacon, pavilion, bridge, ruins) | 6.5 | **7.0** | No fresh structure close-up captured inside the timebox. `rescore2-model-ray.png` shows a strong volumetric white beacon beam; `rescore2-model-intro.png` shows cleaner distant architecture. Structure geometry detail claim is unverified this round — held at a modest +0.5. |
| 8 | Landmark peaks / terrain rock forms & terrain-as-model | 6.0 | **6.5** | `rescore2-model-ray.png`, `rescore2-model-ray-photo.png`: new authored golden crag is a striking faceted landmark with the beacon beam, and slopes look cleaner. **However the crag visibly floats detached above the valley skyline with no visible rock base**, which reads as a floating island/artifact; terrain slopes still show streaky contour smears. |
| 9 | Scale, staging & pop behavior | 3.0 | **7.5** | Constant-scale bug fixed and verified (table below); mossbacks anchored across ±132u window (2 visible from start); rays world-anchored and approachable; grazer min spacing 3.98u. Remaining: photo mode still orbits only the ship (no creature focus/hide), so a 20u animal cannot be framed whole at 20u; low-altitude grazer teleport put the chase camera inside rock (`rescore2-model-grazer.png`, discarded). |
| 10 | Overall model craft vs Scavengers Reign | 4.5 | **7.5** | `rescore2-model-ship-photo.png` and `-colossus-photo.png` now show real model craft: skulls, hooves, plates, cowled engines, long-wing birds, layered canopy. Still reads as clean stylised low-poly/toy with flat faceted plates and limited ink/brush life; not yet hand-drawn Scavengers Reign. |
| | **Overall model audit** | **5.1** | **7.3** | **Big, real improvement (+2.2). The user’s dinosaur complaint is fixed. Remaining ceiling is camera/photo framing, close-up plate/neck finish, structure/unseen flora verification, and the floating crag.** |

---

## 2. Mossback constant-scale verification (original P0)

Anchor: `fauna.stats().colossusAnchors[0] = {id:-1, x:-11.34, z:-45.80, scale:1.39513}`. Source: `fauna.js:1237-1260` (persistent ±`COLOSSUS_WINDOW` anchors) and `fauna.js:1660-1680` (`var s = g.scale; dummy.scale.set(s, s, s)` — no distance term, no visibility cut).

| Actual ship→anchor distance | `fauna:mossbacks` count | Nearest instance scale (`sx=sy`) | Result |
|---:|---:|---:|---|
| 60.98u | 2 (anchors −1, 0) | **1.395** | visible, constant |
| 40.75u | 2 | **1.395** | visible, constant (`rescore2-model-colossus-d40.png`) |
| 19.92u | 1 | **1.395** | visible, constant (`-d20.png`) |
| 10.00u | 1 | **1.395** | visible, constant (`-d10.png`) |
| 6.00u | 1 | **1.395** | visible, constant |

**Verdict: FIXED.** No shrink, no vanish from 61u down to 6u. The `nearK` block is gone. Authored scale is now 1.24–1.44 (up from 0.86–1.10), so the mossback is ~20u tall at 1.395 and genuinely towers over the ship, trees and grazers. At 20u it fills the frame and the head goes off-screen at default pitch — proof of scale, but it exposes the next gap: there is still no wildlife camera framing.

---

## 3. What genuinely improved (with screenshot evidence)

1. **Dinosaur shrink/pop eliminated.** Measured scale 1.395 at every distance from 61u to 6u; two colossi can be active at once (`count=2` at 40u), and the nearest always renders (`rescore2-model-colossus-d40.png` → `-d20.png` → `-d10.png`).
2. **Mossback silhouette and anatomy are night-and-day.** At 40u it stands like a monumental long-neck overlooking the river; at 10–22u you see heavy legs ending in blunt claws, plated shoulders, a long plated neck, multi-tier shell mushrooms, and a beaked skull with curved horns (`rescore2-model-colossus-photo.png`, `rescore2-model-ship-photo.png` top-left). The old blob-on-sticks is gone.
3. **Scout ship is now a proper hero prop.** `rescore2-model-ship-photo.png` and `rescore2-model-ray-photo.png`: slatted wing panels with structural hoops, ringed canopy, antenna, gold cowls around three engines with turbine fan geometry, and readable cream/olive/gold paint. It holds up at FOV 38 far better than v0.41.
4. **Rays are now real encounters.** No longer locked 88u ahead; the ray appears large in the right foreground and underbelly membrane has visible wing cells (`rescore2-model-ray.png`, `rescore2-model-ray-photo.png`). A ~1m ray at y=13.8 allows genuine fly-beside moments.
5. **Skimmers and fish moved past paper cut-outs.** New skimmers have long gull-like wings, body/neck/tail silhouette (`rescore2-model-ship-photo.png` top); fish flash as recognizable leaping animals in the river (`rescore2-model-ray.png` bottom).
6. **Ground layer is denser and more sculptural.** Multi-blade rosettes, coral-like ground plants, grass tufts, lily pads and mushrooms read as geometry rather than dots (`rescore2-model-colossus-d10.png`, `-photo.png`). Grazers now stand clear on the bank at right in `-d10.png` and the measured minimum grazer spacing is 3.98u (up from ~2.97).

---

## 4. Top remaining gaps (priority order)

1. **P0 (unchanged): no wildlife/creature photo focus or hide-ship.** `photo.js` still targets only the ship. Because the mossback is now 20u tall, at 20–40u the chase camera and FOV 38–44 photo cannot frame the whole animal: `rescore2-model-colossus-d20.png` cuts the head off, `-photo.png` cuts the neck/head off and puts the ship in the middle. Fix: Tab/D-pad focus cycle (ship / nearest creature / structure / landmark), orbit radius 3.5–60u, FOV 30–90, hide-ship toggle, target reticle/name. Acceptance: from 30u, one photo-frame shows the entire mossback head-to-toe at FOV 38–45.
2. **P0/P1: low-altitude chase-camera collision still fails.** Teleporting to a grazer bank at terrain+3.8u put the entire frame inside a dark rock/terrain surface (`rescore2-model-grazer.png`, discarded); camera boom has no collision/raise against terrain. Fix: sphere-cast camera boom against heightfield + structures, shorten/push up when blocked, never render inside terrain. Acceptance: 20 low-bank teleports produce zero frames with >30% of viewport covered by near-clip terrain.
3. **P1: mossback neck/shell close-up finish.** Plates read as separate flat facets pasted on a smooth tube; dorsal ridge is a thin row of pale chips; head still relatively small at 20u and the neck/shoulder join is a straight intersection. Add bevelled plate thickness/gaps, ring-like vertebral segmentation along the whole neck, neck-to-shell skin skirt, heavier brow/jaw planes, and a visible chewing/idle jaw motion in close-up. Neck animation exists in shader (`neckAng` graze 1.30 rad) — verify a graze-cycle screenshot at 12–18u; none of my frames happened to show head-down grazing.
4. **P1: sky-ray face and underside detail not proven.** Approach now works, but close frames show an undifferentiated blue-grey underside and wing only; eyes, mouth, gills, dorsal glow spots and tendrils are unreadable from the normal below/side angle. Add high-contrast belly markings, bright eye/face spots, longer trailing tendrils, and a bank/pitch pass that shows the dorsal side at least once per loop. Acceptance: a 10s close encounter shows face + gills + tendrils in at least one frame.
5. **P1: landmark crag floats visually above the valley.** In `rescore2-model-ray.png` and `-photo.png`, the faceted golden crag cluster hovers in open sky at the end of the beacon beam with sky visible underneath it, reading as an unattached floating rock. Either ground it on a visible ridge/buttress, make it explicitly a floating sanctuary with tether/vines/shadow, or lower it behind the peak line. Acceptance: no authored landmark has open sky between its base and the terrain silhouette unless deliberately designed as floating.
6. **P2: grazer close-up still unverified; small fauna still minimal.** Skimmers are much better but fins are still thin flat surfaces; fish are tiny at gameplay distance; no jellies observed. Grazer rebuild (thicker legs/hooves, jaw) was seen only at 12–20u in `-d10.png`/`-ship-photo`; capture a proper 6–8u photo after camera collision fix. Small-fauna score stays capped at 6.5 without seeing fish/skimmer close-up.
7. **P2: hero flora / structures claims need fresh evidence.** I did not manage a clean close-up of the rebuilt riff fans, fiddlehead croziers, beacon lantern tower, bridge deck or pavilion this round; those areas are scored conservatively (7.0). A follow-up should capture one close-up each of fan tree + fern + beacon + bridge.
8. **P2: gouache/ink finish at close range.** Hull, creature and terrain are still clean vector low-poly: flat value steps, little brush-edge break-up, geometric wing lattices. Add curvature-driven paint wear, hand-ink contour thickness variation and paper-grain dithering to hero meshes (ship, colossus, ray, beacon).

---

## 5. Regression / unchanged P0 status

| Item | Status in v0.42.0 |
|---|---|
| Mossback shrink at distance / vanish near | **FIXED** — constant 1.395 scale at 61u, 40.8u, 19.9u, 10u, 6u; visible throughout. |
| Sky rays unapproachable (locked 88/152u ahead) | **FIXED** — world-anchored sectors; ray at y=13.8 came within ~20u and fills foreground at FOV 42. |
| Grazer/mossback glade clearing | **PARTIAL** — grazers spaced ~3.98u, mossback anchored 0.80–0.95 corridor edge; no grazer-in-flora overlap sample captured, and low-altitude camera clipped into bank during the grazer probe. |
| Photo-mode creature focus / hide ship | **UNCHANGED P0** — still ship-only orbit; now more painful because the 20u mossback cannot fit in chase/photo frame at 20u. |
| New/possible regressions | (1) Golden landmark crag appears to float in open sky (`rescore2-model-ray.png`, `-photo.png`) — verify grounding/intent. (2) Chase camera at low bank altitude clipped inside rock on grazer teleport. (3) At 20u default chase pitch clips the colossus head off the top of the frame (framing, not model). |

---

## 6. Screenshot index (`docs/judging/lumen-drift/models/`)

- `rescore2-model-intro.png` — v0.42.0 title diorama.
- `rescore2-model-colossus-d40.png` — mossback at 40.75u, full 1.395 scale, ship foreground; towers over river.
- `rescore2-model-colossus-d20.png` — 19.92u, scale 1.395; body/legs dominate frame, head exits top (framing limit).
- `rescore2-model-colossus-d10.png` — 10u, scale 1.395; heavy clawed legs, shell plates, neck, grazers at right, fish/lilies.
- `rescore2-model-colossus-photo.png` — FOV 44 at 22u; close beast body, legs, neck, ship foreground; head cropped.
- `rescore2-model-ship-photo.png` — FOV 38 at ~22u from mossback: ship rear close-up (slatted wings, ring canopy, three cowled engines), mossback head/neck/legs behind, new gull-like skimmers overhead.
- `rescore2-model-ray.png` — chase view with approachable ray large right foreground, beacon beam, floating golden crag, leaping fish.
- `rescore2-model-ray-photo.png` — FOV 42 photo: ray underbelly/wing close right, detailed ship close-up, crag/beam background.

*End of re-score.*
