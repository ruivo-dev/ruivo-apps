# Lumen Drift v0.42.0 — Judge 1 Model Overhaul RE-SCORE (Hero Props, Ship, Structures, Landmarks)

**Build:** https://apps.ruivo.dev/lumen-drift/ — v0.42.0, cache-busted (`?cb=j1m42&v=0.42.0&debug=1`)
**Previous audit:** `docs/judging/lumen-drift/models/judge-1-art-direction.md` (v0.41.1, 4.9 / 10)
**Screenshots (fresh, under `docs/judging/lumen-drift/models/`):** `rescore1-model-01-start.png`, `rescore1-model-02-colossus-closeup.png`, `rescore1-model-03-ship-closeup.png`, `rescore1-model-04-beacon-landmark.png`, `rescore1-model-05-bridge-obstructed.png`
**Method:** fresh incognito Chromium, 1440×900, cache-busted live URL, real start + debug teleport + photo mode, live `fauna:mossbacks` instanceMatrix telemetry at 40u/20u/10u/6u. No game code or existing reports modified.

---

## 1. Executive summary

**Overall model craft: 4.9 → 6.4 / 10 (+1.5).** v0.42.0 is a real model overhaul, not a cosmetic pass. The two biggest user-visible failures are fixed:

1. **Mossback shrink/cull is gone.** Live telemetry on the nearby mossback at (-10.5, -45.8):
   - 40u → count 2, local `sx = sy = 1.3951`
   - 20u → count 1 (far anchor left the ±132u window), local `sx = sy = 1.3951`
   - 10u → count 1, `sx = sy = 1.3951`
   - 6u → count 1, `sx = sy = 1.3951`
   The nearby colossus never shrinks and never vanishes; at 14u it fills the frame (`rescore1-model-02-colossus-closeup.png`).
2. **Scout rear view is fixed.** One large brass-ringed central drive with dark turbine hub + two smaller teal-cored side engines replace the three identical white discs; wing ribs, seams, fasteners, canopy and curved tip blades make the ship look like an authored hero prop (`rescore1-model-03-ship-closeup.png`).

The valley also loses the dotted overhead wind/root arcs in the baseline frame (`rescore1-model-01-start.png`), and the mossback now reads as a genuine towering sauropod with crest, curved neck, shell garden and jointed legs. Beacon beam is now a soft volumetric column and its crown has hanging lanterns (`rescore1-model-04-beacon-landmark.png`).

**But v0.42.0 introduces a serious new staging problem:** at the Beacon Shrine a **huge opaque pale-cyan ribbon band** slices across the whole frame, and at the bridge approach a **giant blue ray-like form plus another pale ribbon** completely block the hero structure (`rescore1-model-05-bridge-obstructed.png`). A pale-yellow flat cutout cloud blob also sits directly behind the ship/colossus in `rescore1-model-02` and `03`. These look like bugs, not style, and must be fixed before the model gains can be enjoyed.

**Score table — before → after (same 10 areas)**

| # | Area | v0.41.1 | v0.42.0 | Δ | Evidence |
|---|---|---:|---:|---:|---|
| 1 | Player scout ship model & material craft | 5.5 | **7.5** | +2.0 | Ringed central drive + smaller side engines, teal cores, wing ribs/seams/rivets, curved tip blades, canopy (`rescore1-model-03`). Still flat cream wing slabs, camera-lens central engine, little weathering. |
| 2 | Terrestrial megafauna / dinosaurs | 4.0 | **7.0** | +3.0 | Constant 1.3951 scale at 40/20/10/6u; huge at 14u; crest/head/horn, curved segmented neck, moss shell + mushroom caps, jointed legs/feet (`01`, `02`, `03`). Neck still a smooth kinked hose; shell reads like a soft green plate; gait/animation not verified; head small. |
| 3 | Sky megafauna / dust-drifter rays | 5.0 | **6.0** | +1.0 | Rays are world-anchored and visible in baseline, with cambered silhouettes and streamers (`01`). But the only near view is a giant untextured blue blob with spikes filling the bridge shot (`05`) — no readable face/gills/tendrils close-up; near-camera occlusion is a regression. |
| 4 | Small fauna (fish, birds/skimmers, jellies, insects) | 4.5 | **5.5** | +1.0 | Fish schools show warmer orange/teal variety along the river; skimmer/bird flocks remain repetitive small silhouettes (`01`, `03`). No close-up verification of fish/skimmer anatomy in this pass. |
| 5 | Hero flora geometry | 5.0 | **6.0** | +1.0 | New broad frond/fan clusters and vines frame the shrine (`04`), more varied than old slabs; hero parasol close-up not recaptured, so cannot verify rib/underside/lantern claims. |
| 6 | Groundcover, reeds, lilies, rocks & density | 6.5 | **7.0** | +0.5 | Geometry-led clumps with crisp ink blades, reeds, ferns, lilies and pebbled scatter fill the floor (`01`, `03`); still yellow confetti flecks and large bare green slopes. |
| 7 | Structures (shrine, pavilion, bridge, ruins) | 5.5 | **6.5** | +1.0 | Shrine has lanterns, clustered base rocks, branching crown and a soft volumetric beam instead of a flat quad (`04`). Pavilion/ruins/bridge detail could not be verified because bridge shot is fully occluded (`05`). |
| 8 | Landmark peaks / terrain rock forms | 4.5 | **6.0** | +1.5 | New authored ochre crag cluster/spire is far more interesting than the old banded cone (`04`), but it reads as a faceted origami/crystal pile of flat banded polygons perched on a hill; terrain still smooth green slopes with contour lines. |
| 9 | Scale, staging & pop behavior | 3.5 | **6.0** | +2.5 | Colossus scale/cull fixed (verified), colossus truly looms (`02`, `03`). New blockers: pale ribbon across shrine (`04`), ray/ribbon fully blocking bridge (`05`), yellow cutout cloud blob (`02`, `03`). |
| 10 | Overall model craft vs *Scavengers Reign* | 5.0 | **6.5** | +1.5 | Real hand-inked hero props now exist (ship, colossus, shrine), but anatomy remains stylized/simplified and staging bugs undermine the hero moments. |
| | **Average** | **4.9** | **6.4** | **+1.5** | **Big credible model gain; new visual regressions block 7.5+.** |

---

## 2. What genuinely improved (with evidence)

- **Mossback staging & presence:** `rescore1-model-01-start.png` shows the colossus as the dominant valley silhouette with arched neck and crown; `rescore1-model-02-colossus-closeup.png` at 14u shows full-size shell with moss/mushroom caps, articulated grey legs, toes, long curved neck, horned/crested head. Telemetry proves no scale change or cull at 40/20/10/6u. This directly resolves the user complaint.
- **Scout ship close-up:** `rescore1-model-03-ship-closeup.png` — central brass-ring engine + 2 teal-core thrusters, ribbed cream wings, panel seams/rivets, dark teal canopy, curved wingtip blades, tail fin. Reads as a characterful painted scout, not a blob.
- **Shrine beam/detail:** `rescore1-model-04-beacon-landmark.png` — soft green-blue volumetric light shaft; antler crown hung with lantern bells; rubble/rock cluster at base; ferns/frond cover around the plinth.
- **Ribbon/overhead dotted arcs:** baseline `01` has a clean sky with no dotted ellipses; the old wind-arc clutter is absent there.
- **Landmark variety:** giant ochre faceted crag cluster (`04`) replaces the plain smooth cone; planet, mantas and layered cliffs read well behind the beacon.

---

## 3. What still fails / new regressions

1. **P0 regression — giant pale-cyan band/ribbon across the hero frame.** `rescore1-model-04-beacon-landmark.png` shows an opaque light-blue ribbon wider than the ship slicing from left edge through the shrine crown to the right hillside. It completely breaks the hero composition. In `rescore1-model-05-bridge-obstructed.png`, the same material plus a huge blue ray-like hull covers ~70% of the frame. Whether wind ribbon, root gate, or ray wing, it must not render within ~25u of camera or across hero structures.
2. **P0 regression — near-camera ray/world-anchored megafauna occlusion.** World-anchored rays now intersect the player camera at bridge; the form reads as an untextured blue dome with spikes, no eye/gills/mouth/tendrils. Add camera avoidance radius, fade/dither within 6u, and keep rays above 14u altitude with 20u lateral clearance from structure sightlines.
3. **P1 — flat yellow cloud cutout.** `02`/`03` show a hard-edged pale-yellow polygonal blob directly behind the colossus/sky. This is a shader/alpha regression that reads like an unfinished sprite.
4. **P1 — colossus neck/head/shell craft.** Neck is a smooth constant-ish tube with an abrupt bend; head is small with a bulky crest but weak jaw/eye read; shell is a single soft plate with one flat mushroom cluster; legs are columnar with simple feet. Needs segmented underslung throat, jaw/beak planes, shell rim thickness/overlapping plates and shoulder/hip muscle masses. Gait/sway not verified in 6-minute window.
5. **P1 — landmark crag reads as origami crystal.** The new ochre crag is a pile of flat faceted prisms with uniform banding; it needs irregular erosion, overhangs, moss caps, base integration and varied silhouette (not a crystal cluster).
6. **P1 — sky/backdrop and clouds.** Lavender/cream cloud strips remain blobby; yellow blob regression; the model improvements deserve a cleaner painterly sky.
7. **P2 — ship material craft.** Ship is much better, but wings are still flat cream sheets, central engine reads like a camera lens, and there is still little brush wear/patina, edge chipping, decals or asymmetric cargo depth. Add wing thickness/leading-edge tube, engine intake vanes, hull wear bands and 2–3 painted decals.
8. **P2 — unverified assets.** Pavilion, ruins, twin-rib bridge, riff fans, fiddleheads, parasol underside, fish/skimmer close-ups and grazer anatomy were not observable in captures; do not credit them until a clean close-up pass proves them.

---

## 4. Status of previous audit P0s

| Previous P0 | Status |
|---|---|
| Colossus shrink/cull (`nearK`) | **FIXED — verified** constant scale 1.3951 at 40/20/10/6u, no near cull. |
| Upsize megafauna | **FIXED** (1.395–1.416 scale, massive at 14u); grazers still small but herds visible. |
| Colossus anatomy rebuild | **PARTIAL → good progress** (crest, horn, jointed legs/feet, mossy shell, mushrooms); neck/head/shell still simplified. |
| Ship rear/engine/hull detail | **FIXED for silhouette/read** (`03`); material wear still shallow. |
| Beacon volumetric beam + structure detail | **FIXED beam** (`04`); new ribbon blocks the view. |
| Sky ray/attitude staging | **REGRESSED at bridge** — giant ray/ribbon blocks camera (`05`). |

---

## 5. Top remaining fixes (priority)

1. **P0 — Remove near-camera ribbon/ray occlusion.** Fade any ribbon/root/ray to zero within 25u of camera; never draw ribbon bands across structure sightlines; add ray camera-clearance sphere (10–14u) and altitude floor. Acceptance: beacon/bridge photo shots contain zero ribbon bands and zero near ray hull.
2. **P0 — Fix yellow cloud cutout / sky blob.** Remove hard polygon blob behind ship; restore soft fbm cloud gradient or hide cloud object. Acceptance: no hard-edged yellow shape in start/ship/colossus frames.
3. **P1 — Colossus second pass:** segment neck base/throat, add jaw/mouth/brow/eye lids, split shell into 5–7 overlapping rimmed plates, add shoulder/hip bulges and a visible walk/neck-sway cycle. Acceptance: 8u close-up shows eye, jaw line, 5 shell plates, 3 joints per leg.
4. **P1 — Landmark crag rework:** break prisms into layered eroded slabs with moss caps, add asymmetric overhang and ground apron; vary 3 landmark archetypes. Acceptance: 3 distinct 64px silhouettes, no uniform prism cluster.
5. **P1 — Verify/fix bridge, pavilion, ruins.** Re-capture clean close-ups after ribbon/ray fix; add joinery, moss, patina as previously specified.
6. **P2 — Ship weathering pass:** wing thickness/leading-edge, engine vanes, patina/wear band, painted decals, asymmetric tarp/crate. Acceptance: side close-up shows ≥3 material values and visible wear patches.
7. **P2 — Ray/small fauna close-up:** airfoil underside, gills/face, ribbon tendrils; skimmer/fish species variety.

---

## 6. Verdict

v0.42.0 earns its gain: **4.9 → 6.4 / 10**. The dinosaur bug is genuinely fixed, and the new colossus and scout are the first close-up hero props that hold up as painted game models. The remaining ceiling is now set by **new staging regressions (ribbon band, near-camera ray, yellow cloud cutout)** and second-order anatomy/material craft — fix the blockers and the same models will read at 7.5+.
