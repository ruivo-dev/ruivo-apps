# Judge 3 — Model Overhaul Re-Score (Lumen Drift v0.42.0)

**Live build:** https://apps.ruivo.dev/lumen-drift/ (`?debug=1&v=042&cb=rescore3m-1`, fresh tab) · **Version:** v0.42.0 · **Seed:** `1F33118C`  
**Scope:** quick independent re-score of the same 10-area model rubric; 1440×900 real browser, debug teleport, free-camera close-ups with clean frame, instance-matrix readouts, and live mossback scale sampling.  
**Screenshots:** `docs/judging/lumen-drift/models/rescore3-model-*.png` (6 fresh). No game code or earlier reports modified.

---

## Executive summary

**Overall model craft: 3.5 → 4.8 / 10 (+1.3).** This is a genuine model overhaul, not a repaint. The mossback is now a large, persistent, shell-plated animal with jointed legs and a proper long neck; the sky ray is a cambered two-lobe animal with dorsal scales and head/tail tendrils rather than a folded triangle; the parasol tree has branches, overlapping drooping lobes and lanterns; the riff fan finally reads as a wide ribbed fan; groundcover is rooted 3D blades rather than card slabs; structures gained real railings, posts and beam detail. The dinosaur shrink/pop bug is **fixed and verified**.

It is still below 8: close-ups remain visibly low-poly/faceted with flat-shaded planes and smooth gradient fills, not hand-painted organic surfaces; mossback shell plates read as folded cardboard panels; parasol petals are big flat polygons; groundcover blades are thick flat planks; the atlas/texture craft is not visible enough at close range. The world now reads as a coherent stylised 3D game at chase distance; up close it is still a clean low-poly model set rather than *Scavengers Reign* hand-drawn naturalism.

---

## 1. Before → after rubric table

| # | Area | v0.41.1 | v0.42.0 | Δ | Evidence (fresh screenshots / readout) |
|---|---|---:|---:|---:|---|
| 1 | Player scout ship model & material craft | 5.0 | **6.0** | +1.0 | `rescore3-model-01-start.png`: Kite now has ring-cowled outboard engines + distinct central intake, layered/segmented wings with warm tips, raised winglets, panel breaks and more mechanical read. Still no clean close-up captured; likely still boxy at 4.5 u. |
| 2 | Terrestrial megafauna / dinosaurs (mossback, grazers) | 2.5 | **5.0** | +2.5 | `rescore3-model-02-mossback-close.png`: mossback now has overlapping shell plates, bulky shoulder/hip masses, jointed legs with toe/claw polygons, long painted neck, tail, large authored scale (1.416); grazer in `rescore3-model-05` shows articulated legs, hooves, long neck, antlered skull. Still flat-shaded faceted plates, no skin paint/texture, head not cleanly framed. |
| 3 | Sky megafauna (dust-drifter rays) | 3.0 | **4.5** | +1.5 | `rescore3-model-03-sky-ray-close.png`: cambered twin-lobe wings, thicker body, pale dorsal scale marks, curved front tendrils, ribbon tail streamers, approachable low position (y≈12.75); much better than folded-paper wedge. Still broad smooth polygon slabs with flat gradient, face/gills not legible in inspected angle. |
| 4 | Small fauna (fish, skimmers, jellies, insects/fireflies) | 3.0 | **3.5** | +0.5 | `rescore3-model-01-start.png`: skimmers still read as dark boomerang/chevron silhouettes at distance, modestly fuller shapes; fish/jellies/fireflies not captured close-up this pass, so only modest credit. Source rebuild claimed in `creature-models.js`/`fauna.js`; not independently verified at close range. |
| 5 | Hero flora geometry (parasol, riff fan, fiddlehead, set pieces) | 3.0 | **4.5** | +1.5 | `rescore3-model-04-parasol-tree-close.png`: branched trunk, 4–5 overlapping drooping pointed lobes, visible underside depth, hanging lanterns — no longer a solid umbrella. `rescore3-model-05-riff-fan-grazer-close.png`: wide ribbed fan fronds on a trunk with base/leaf swords, real luminous tips. Fiddlehead croziers not recaptured. Still large flat-shaded polygon petals/lobes; no painted vein/texture visible at close range. |
| 6 | Groundcover, reeds, lilies, rocks & botanical density | 4.0 | **4.5** | +0.5 | `rescore3-model-06-groundcover-close.png`: no rectangular card slabs; 3D curved blades/rosettes rooted in clumps, richer density (343 ground-cover, 32 fiddle ferns, 20 reeds, 6 parasols, 6 trees, 12 geodes at z=170). Foreground blades are still thick flat-shaded plank shapes with square-cut ends; pebble-dot ground persists; rocks stay faceted plain lumps (`rescore3-model-05` top-left). |
| 7 | Structures (beacon, pavilion, twin-rib bridge, ruins) | 5.0 | **6.0** | +1.0 | `rescore3-model-03-sky-ray-close.png` (camera over structure) shows a rebuilt deck with posts, rails, planked walkway, cross-braces, caps and curved rib support; `rescore3-model-01` shows ship/structure midground. Much richer secondary geometry; volumetric beacon beam/detail not directly re-captured here. Still flat fills at close range. |
| 8 | Landmark peaks / terrain rock forms & terrain-as-model | 3.5 | **3.5** | 0.0 | Not directly verified in fresh close-ups this pass. Source adds `landmarks.js` crags for spire/massif; wide `rescore3-model-01` still shows smooth painted V-slope terrain and pebble dots; no evidence yet that landmark silhouettes/rock detail were transformed. Unchanged pending evidence. |
| 9 | Scale, staging & pop behavior | 2.5 | **5.5** | +3.0 | **Regression fixed and measured** (below): constant 1.416 scale at 40.5 u / 21.5 u / 13 u, count stays 1, no disappear; 1.35× authored size gives real giant presence in `rescore3-model-01`. Still no free-camera photo inspect verified; ray now very low/approachable and may create new camera/occlusion edge cases; sector window still changes active anchor count at range edge. |
| 10 | Overall model craft vs Scavengers Reign | 3.0 | **4.5** | +1.5 | Real authored silhouettes and improved anatomy across the board, cohesive palette and ink language; still faceted low-poly + flat-shaded planes with smooth gradients, not tactile hand-painted organic surfaces; close-ups lack layered paint/brush detail and fine anatomy. |
| | **Average** | **3.5** | **4.8** | **+1.3** | **4.75 / 10** |

---

## 2. Mossback constant-scale verification (live, v0.42.0)

Source now: `fauna.js` `COLOSSUS_WINDOW = 132`, `COLOSSUS_CAP = 3`, `sectorColossus()` scale `1.24 + rng()*0.20`, anchors rebuilt within a ±132 u window; no `nearK` scale/cull remains in the approach path. Live readout of `fauna:mossbacks` instances around anchor id 0 at x≈11.4, z≈106.3–106.9:

| Ship z | Nearest mossback distance | Instance count (active) | Rendered scale | Anchors reported |
|---:|---:|---:|---:|---|
| 146.5 | **40.5 u** | 2 active (nearest + next) | **1.416** | id 0 (1.416), id 1 (1.364) |
| 126.5 | **21.5 u** | 1 near + next out of window | **1.416** | id 0 (1.416) |
| 116.5 | **13.0 u** | 1 | **1.416** | id 0 (1.416) |

No scale change, no cull, no vanish between 40.5 u and 13 u. `rescore3-model-01-start.png` also shows the mossback holding giant size near the ship at start. **The user-reported "dinosaurs get tiny all of a sudden" bug is resolved.** Remaining caveat: `rescore3-model-02` had to be shot from ~15 u outside the animal because the free camera at ~9.5 u was inside its flank — that is evidence of true size, but also shows there is still no near-plane push-out/fade for the camera itself; third-person gameplay avoids it via corridor geometry, but photo/free camera can clip.

---

## 3. What genuinely improved (with screenshot citations)

- **Mossback anatomy & presence** — `rescore3-model-02-mossback-close.png`, `rescore3-model-01-start.png`: from five cone spikes on a blob to layered shell plates, heavy shoulders/hips, four jointed legs with toes, a long neck with pale painted patches, and a real tail; scale 1.42 makes it a landmark in the valley.
- **Grazer anatomy** — visible in `rescore3-model-05-riff-fan-grazer-close.png`: four slender articulated legs with joint bulbs and hooves, pale segmented neck, antlered head, darker dorsal stripe; much closer to a living animal than the earlier smooth llama-tube.
- **Sky ray** — `rescore3-model-03-sky-ray-close.png`: cambered two-lobe wing mass, body thickness, dorsal scale triangles, curled pale prodding tendrils and ribbon tail; no longer reads as a flat folded paper dart.
- **Parasol tree** — `rescore3-model-04-parasol-tree-close.png`: real branch attachments under canopy, multi-petal drooping canopy instead of one solid umbrella, visible negative space and hanging lantern strands.
- **Riff fan** — `rescore3-model-05-riff-fan-grazer-close.png`: now a wide, ribbed, multi-frond fan with a proper trunk and luminous speck tips; reads as an alien coral-fan tree rather than a vertical card bundle.
- **Groundcover** — `rescore3-model-06-groundcover-close.png`: geometry-led rooted tufts/blades replace the card slabs; the carpet is denser and reads softer at chase distance.
- **Structure detailing** — `rescore3-model-03-sky-ray-close.png`: visible deck planks, railing posts with pale caps, cross-braces, beams and curved ribs; substantial craft jump over smooth grey masses.
- **Ship** — `rescore3-model-01-start.png`: richer engine/wing/hull detail and stronger silhouette at start distance.
- **UI truth fix** — top chip now reads `0 LIGHTS` (plural fix) instead of `0 CARRIED`, consistent with the field-instrument direction.

---

## 4. Top remaining gaps to 8+ (priority order)

1. **Mossback/ray surfaces still read as flat-shaded low-poly plates, not paint.** `rescore3-model-02` shell plates have hard linear edges, flat uniform fills and smooth gradient shading; no scale mottling, lichen patches, seams, wrinkles or warm/cool brush breakup. `rescore3-model-03` wings are three large smooth gradient slabs with tiny triangular markings. **Fix:** add painted skin textures / layered vertex-colour patches and normal/ridge detail on plates and wings, break silhouette with overlapping secondary scutes, and give both creatures a clearly framed face close-up test (eyes, nostrils, jaw/mouth, gills/cephalic lobes visible).
2. **Hero flora is now structured but still paper-flat.** `rescore3-model-04` petals are big flat polygons with sharp corners and almost no texture; `rescore3-model-05` frond ribs are thin raised strips on flat green planes. **Fix:** curved segmented lobe geometry with rolled edges, layered alpha-detail leaf cards on each petal (veins, tears, scallops), painted gradient from deep base to warm translucent tip, and rim-ink variation; never a single flat polygon facet > ~1.5 u across.
3. **Groundcover blades are thick planks; ground still dot-tiled.** `rescore3-model-06` root clumps are better but foreground blades are rectangular-section tapered slabs with square-cut tips, and the terrain still shows a checker/mottled tile with uniform yellow pebble dots. **Fix:** thin ribbon blades with centre fold and tapered tips, 4–6 per tuft at varying heights, sub-surface tip colour, and geometric/clustered pebbles instead of the painted dot stamp.
4. **Landmark terrain/rock forms unchanged in evidence.** No fresh crag close-up captured; `rescore3-model-01` wide view is still a smooth painted V-canyon. **Fix/verify:** render the new `landmarks.js` spire/massif crags in free-camera close-up and confirm unique silhouettes, strata, overhang and region rock language; otherwise this area remains 3.5.
5. **Small fauna not proven.** Skimmers still read as dark chevrons at distance in `rescore3-model-01`; fish/jellies/fireflies rebuilds need close-up verification. **Fix/verify:** free-camera close-up sheet for skimmer glide/downstroke, fish school, jelly bell/tentacles; give each ≥2 painted markings and 2–3 silhouette poses.
6. **Photo/free-camera inspect & near-plane handling.** Free camera at ~10 u inside a mossback still clips (why `mossback2` needed ~15 u); the built-in photo mode remains ship-anchored. **Fix:** ship an Inspect mode or camera collision/alpha-dither near plane for megafauna so close-up model review and player photography are reliable without hiding geometry.
7. **Paint/ink craft & atlas resolution.** The 2048 atlas/outline work isn't showing as brush-rich gouache at the inspected close-ups; fills still look vector-flat. **Fix:** verify the new atlas cells are sampled at the right UV scale, add 5–7 visible paint layers per hero cell, hairline broken ink contours, and hue-shift shadows; compare close-up renders side-by-side against concept plates.
8. **Ship close-up not demonstrated.** Start distance shows gains; need a clean 4.5 u photo to verify panel seams, engine rings, canopy frame and non-identical thruster details.

---

## 5. Regressions / unchanged P0 status

- **Fixed (P0):** mossback shrink/cull/sector pop — verified constant 1.416 scale at 40.5/21.5/13 u, no vanish; anchors persist across a ±132 u window.
- **Fixed (P0):** parasol/solid-umbrella, riff-fan card bundle, card-slab groundcover, paper-kite ray, blob-and-cones mossback, primitive structure deck are all materially improved in fresh close-ups.
- **Unchanged / unproven (P0):** landmark terrain crags (not verified in fresh close-ups); small-fauna close-up craft (skimmers still chevrons at distance; no proof yet); hero flora painted surface craft (structured silhouettes, still flat polygons); no free-camera inspect/near-plane guarantee for megafauna.
- **No new obvious regression observed** in the inspected frames. One staging note: sky rays now fly much lower (y≈12.75 at z≈224), which makes them approachable and dramatic, but watch for ray-vs-camera/wall clipping in the narrow corridor since earlier they were held at y+34/+38.

---

## 6. Bottom line

**3.5 → 4.8 / 10.** The model overhaul is real: silhouettes, anatomy, scale staging and secondary geometry all jumped, and the dinosaur shrink bug is gone. What still separates Lumen Drift from an 8+ *Scavengers Reign* shelf is close-up surface craft: the new forms are assembled from visibly flat-shaded polygons and smooth gradients rather than layered, painted, tactile organic surfaces. The next wave should not add more instances; it should put the six hero assets (mossback, grazer, ray, parasol, riff fan, ship) through a free-camera close-up inspection gate and push painted texture, curvature, secondary detail and face staging until every one holds up at 4–8 u.
