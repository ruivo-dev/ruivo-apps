# Lumen Drift v0.41.1 — Judge 2 Model & Creature Staging Audit
**Specialty this round:** creature anatomy, jointed animation, scale staging, LOD/culling — especially the “dinosaurs get tiny” bug.
**Report:** `/Users/ruivo/.t3/worktrees/repo/t3-a9918645-a64ea49d4a4d4561/docs/judging/lumen-drift/models/judge-2-gameplay-feel.md`
**Live build:** `https://apps.ruivo.dev/lumen-drift/?v=0411&cb=<ts>&debug=1` (`v0.41.1` verified from `#version-label`)
**Screenshots:** `/Users/ruivo/.t3/worktrees/repo/t3-a9918645-a64ea49d4a4d4561/docs/judging/lumen-drift/models/j2-*.png` (16 PNGs, 1440×900; all inspected)
**Method:** Real Chrome 1440×900, fresh `?debug=1` session, “Begin flight”, teleport probes to a mossback at (−10.15, −46.82), chase + photo mode (P) with FOV 36–42, instance-matrix decoding for scale, and direct source reading. No game code modified. I did not have a physical gamepad; this round is model/animation/staging only.

---

## 1. Executive summary

**Overall model craft: 5.1 / 10.** The world’s *painting and composition* have improved dramatically since v0.40 — the valley now has real atmosphere, dense groundcover, good palette separation and readable landmarks. The **models themselves are still mostly primitive assemblies wearing a good paint job**, and the user’s specific complaint is fully reproduced and has a single exact cause.

### The dinosaur-get-tiny bug is real, deterministic and caused by one block

In `apps/lumen-drift/fauna.js:1791-1815` (`updateColossus()`):

```js
var nearK = startedLike ? smoothstep(18, 36, Math.sqrt(ddx * ddx + ddz * ddz)) : 1;
if (nearK <= 0.02) { /* hide instance, zero sparks */ continue; }
var s = g.scale * (0.55 + 0.45 * nearK);
```

A mossback therefore:
- renders at **100% scale only at ≥36 units**,
- shrinks smoothly to **55% scale by ~18.4 units**,
- and is **hard-culled entirely once the ship is closer than ~18.4 units**.

Measured on the live build against the starting mossback at (−10.15, −46.82), ship facing it at ~6u altitude:

| Ship→mossback distance | `fauna:mossbacks` instance count | Decoded instance scale | What the player sees |
|---:|---:|---:|---|
| 100u | 1 | 1.046 | full size, small |
| 60u | 1 | 1.046 | full size (`j2-colossus-d60.png`) |
| 40u | 1 | 1.046 | full size |
| 36u | 1 | 1.046 | full size |
| 32u | 1 | 1.010 | barely shrinking |
| 28u | 1 | 0.883 | visibly smaller |
| 24u | 1 | **0.725** | “tiny dinosaur” (`j2-colossus-d24.png`) |
| 20u | 1 | **0.603** | 60% toy-size |
| 18u | 0 | — | **popped out** |
| 16u → 5u | 0 | — | invisible while flying right past it |
| 0–12u | 0 | — | nothing (`j2-colossus-d12.png`) |

The comment says “never let a colossus fill the lens… fades out within ~18u … scales in smoothly” — but the “fade” is a scale-down + hard visibility cut, not a fade. Because the colossus is **10.6u tall at scale 1.0**, at 55% it becomes **5.8u tall** — shorter than the herb layer and smaller than the 6–9u parasol trees next to it. The player sees a giant dinosaur dwindle to pony-size and disappear in front of them. This is the #1 model-quality issue in the build.

### Second big staging bug: sky rays can never be approached

`rayPose()` (`fauna.js:1728-1758`) locks ray #1 at `shipZ − 88` and ray #2 at `shipZ − 152`; `updateRays()` (`fauna.js:1766-1789`) places them from that formula every frame. Teleporting toward a ray simply moves it with the ship: after my teleport, the ray was still **101.6u ahead** at `(−16.4, 35.3, −234.6)` while the ship sat at z=−133. At FOV 38 photo zoom the ray is still a ~170px silhouette (`j2-ray-photo.png`), so its cephalic horns, tail, tendrils and glowing back spots are never inspectable in play. They read as distant manta-shaped sky kites, not megafauna.

### Where the models do work

- **Composition and paint:** intro (`j2-intro.png`), the mossback at 60u (`j2-colossus-d60.png`), the grazer glade (`j2-grazer-close-chase.png`) and beacon approach (`j2-beacon-chase.png`) are genuinely attractive diorama frames. The palette, atmospheric fade, cloud bands, river, reeds, parasol trees and bridge composition are at a different level from v0.40.
- **Mossback silhouette at distance:** the asymmetric shell dome with fungal cones, long curved neck, twin swept horns and throat lantern reads as a “walking island” from 40–60u.
- **Scout ship:** the rear close-up (`j2-ship-photo.png`) is clean and readable — three engine pods, cream swept wings, dark panel/ink stripes, central tail fin with light. It is coherent toy-illustration craft, if not yet hand-drawn Scavengers Reign craft.
- **Hero flora:** tiered parasol trees with knee roots, giant orange-capped mushrooms, fan trees and grass tufts give the valley real botanical variety at chase distance.

### Where it fails against Scavengers Reign

1. **Creature anatomy is primitive-assembly, not jointed anatomy.** Mossback: 4 straight `sweepGeo` pillar legs, ellipsoid body, hemisphere shell, `sweepGeo` neck, 1 ellipsoid head, 2 cones for horns, 1 ellipsoid throat. No shoulder/hip, knee, hock, fetlock or hoof; no jaw, nostril, eyelids, ears or neck-to-shell membrane. Grazer: 4 straight needle legs, small ellipsoid barrel, 4-point neck, single ellipsoid head, cone horns. Close-up (`j2-grazer-close-chase.png`) reads as a long-legged giraffe-antelope made of tapered rods, with no facial planes or weight.
2. **Animation is almost entirely whole-body matrix rotation/bob.** Mossback only nods `dummy.rotation.x` and breathes; neck never grazes to the ground, no leg swing, no tail sway, no ear/tendril follow-through (`updateColossus` 1794-1822). Grazers only wobble/translate + whole-body pitch (`updateGrazers` 1559-1606); there is no walk cycle because they mostly hover-slide around an anchor. Rays bank/pitch only; flex is a vertex-shader flap on all wings, no per-wing phase or tail chain. Fish/birds are rigid instanced meshes with orientation only.
3. **Materials are flat vertex-colour + toon band + screen-space rim ink; there is no hand-drawn line variation, no brush-edge, no normal/plane break-up on creature skin.** Close-up ship and creatures show smooth plastic gradients and uniform thin outlines.
4. **Photo mode cannot frame wildlife.** `photo.js:52-62, 218-251` always orbits the **ship** at 4.5–34u; `getTarget` is the ship. Every creature close-up is either blocked by the 6u-wide scout in the foreground or too far away. Even at 38 FOV, the colossus photo (`j2-colossus-photo.png`) is half-hidden behind the ship and a fan tree.
5. **Scene dressing occludes hero models.** A ribbed fan tree and giant fern stand directly on top of the grazer herd in `j2-grazer-close-chase.png`; the shipping lane grazer is 50% hidden. The grazers themselves cluster at 4–6 animals within ~4u and overlap.
6. **Small fauna are paper cut-outs.** Fish are 4-vertex rings (a diamond cross-section) with 2-triangle tail, 1-triangle dorsal and pectorals (`buildFishGeo`, fauna.js:684-741); skimmers are 4-station × 3-row flat wing grids + 2-triangle streamers (`buildBirdGeo`, 743-797). At gameplay distance they read as pale paper darts and flat V kites, especially the 31-bird flock in `j2-ship-photo.png` and `j2-ray-photo.png`.
7. **No LOD or pop management.** Creatures are one merged instanced mesh per species; there is no distance LOD, no alpha/dither fade, no near-camera clearance strategy (for mossback: shrink+delete; for rays: lock at set distance; for grazers: none). `structures.js` / flora also hard-pop at streaming boundaries (not measured this round).

---

## 2. Rubric score table

| # | Area | Score | Verdict |
|---|---|---:|---|
| 1 | Player scout ship model & material craft | **6.0** | Clean readable retro scout with ink stripes and triple glow pods (`j2-ship-photo.png`); flat paper wings, plain cylinder engines, no cockpit/pilot, no hand-drawn line variation; toy-clean rather than tactile gouache. |
| 2 | Terrestrial megafauna / dinosaurs (mossback, reed grazers) | **4.0** | Mossback at distance has a good shell/neck silhouette, but anatomy is rod-legs + ellipsoids, animation is body nod only, grazers are spindly tube animals, and the mossback shrinks to 55% then vanishes <18u — the exact user complaint. |
| 3 | Sky megafauna (dust-drifter sky rays) | **5.0** | Good manta plan-form, scalloped wings, horns/tendrils/tail in source; locked 88/152u ahead means the craft is never seen close, at FOV 38 still a small silhouette (`j2-ray-photo.png`); no approachable megafauna moment. |
| 4 | Small fauna (fish, skimmers/birds, jellies, insects) | **3.5** | Fish = 4-vertex diamond darts; skimmers = flat wing strips/tail triangles reading as paper planes; fireflies = additive points; no jellies found in `fauna.js`; no fin/wing articulation beyond a flex uniform. |
| 5 | Hero flora geometry (parasol trees, fan trees, fiddlehead ferns, set pieces) | **5.5** | Parasol trees and orange-cap mushrooms are the best models in the build (`j2-colossus-d60.png`, `j2-ray-photo.png`); fan trees are flat spiky palmetto blades and ferns are wiry leaf-card scribbles that also occlude grazers. |
| 6 | Groundcover, reeds, lilies, rocks & botanical density | **6.5** | Dense, varied and painterly at chase distance (`j2-intro.png`, `j2-ship-photo.png`); repeated identical tufts and dot-pattern grass; rocks are low-detail lumps; still the strongest model layer. |
| 7 | Structures (beacon shrine, pod pavilion, twin-rib bridge, ruins/observatory) | **6.5** | Beacon antler-lantern tower and bridge rib arches are readable landmark shapes with good ink trim (`j2-beacon-chase.png`); primitive lattice kit-bash, crude fork-top, sparse joints/struts; pavilion seen in intro is a parasol-on-stilts. |
| 8 | Landmark peaks / terrain rock forms & terrain-as-model | **6.0** | Strong painted terrain colour and contour-line ink; hills are smooth noise cones with streaks and seams, no stratified cliffs, arches or giant rock silhouettes that read as “models.” |
| 9 | Scale, staging & pop behavior | **3.0** | Mossback 1.02→0.60× by 20u and hard-culled ≤18u; rays permanently 88/152u ahead; grazer herds embedded in fan trees/ferns; photo mode orbits the ship only, so wildlife can’t be framed; no LOD/fade system. |
| 10 | Overall model craft vs Scavengers Reign | **4.5** | Palette, density and diorama composition nod to the show; anatomy, joints, skin planes, ink language and close-up credibility are several tiers below — reads as a handsome procedural toy diorama, not hand-drawn living ecology. |
| | **Overall model audit** | **5.1** | **Composition/paint is ahead of geometry/anatomy by ~2 points; staging bug actively destroys the best creature.** |

---

## 3. Per-asset deep dive

### 3.1 Mossback / colossus (`buildColossusGeo`, `fauna.js:945-1080`; `sectorColossus`, 1399-1438; `updateColossus`, 1791-1835)

**What works.**
- At 40–60u (`j2-colossus-d60.png`, `j2-intro.png`): big dome-back silhouette, fungal cones on the crown, curved neck rising and turning to a small horned head, pale throat lantern, long tail; reads as a gentle long-neck grazer / walking island.
- Scale at 36u+ (`scale 0.86–1.10`, height 10.6u) makes it taller than the parasol trees; it anchors the glade. Placement one per 150u sector (candidate current + previous if within 95u) is a good cadence.
- Paint palette (moss green crown, cream belly, terracotta fungal accents, glowing throat) fits the valley.

**What fails.**
1. **The shrink/vanish bug** (table above). Photo at 38u (`j2-colossus-photo.png`) already looks like a medium animal because ship + foreground fan tree block half its body; at 24u (`j2-colossus-d24.png`) it is 72% scale and visibly a toy; at 20u ~60%; at ≤18u gone.
2. **Anatomy is disconnected primitives.** In `buildColossusGeo`: four straight `sweepGeo` legs at `(±1.78, ±2.25)` with a constant taper function `0.62*(1-t*0.3)+0.2*(1-t)^4`; no knee, ankle, foot, weight-bearing bulge or shoulder joint, so legs enter the ellipsoid body like four table legs. Neck is a single swept tube `(0,3.2,2.7)→(0,8.35,6.2)` with no visible vertebrae, throat fold, or muscle line; head is a single ellipsoid `0.8×0.68×1.12` with two swept horns and two glowing dots; no upper/lower jaw, brow, nostril, ear, cheek or eye socket. The flattened `SphereGeometry` shell is a smooth cap, with the groove pattern painted via vertex colour (`sin(ang*4)*sin(t*7)`) rather than actual plate gaps. Fungal growths are 6 plain cones.
3. **Animation is whole-rig nod only.** `updateColossus`: `pitch = nod`, `yaw = g.yaw + sin(...)`, `roll = sin(...)`. There is no neck reaching to ground, no jaw chew, no leg walk cycle, no tail swish, no ear flick, no startle state. `graze` from RNG (`0.5–1.0`) is never used in the update. The creature floats/anchors rather than walks the glade.
4. **Photo staging:** photo mode targets the ship, so the colossus is always a background element behind a foreground scout. You cannot get the creature isolated.

**Exact redesign spec (actionable).**
- **Remove `nearK` shrink/cull entirely.** Never alter instance scale based on ship distance. Replace with a camera-clearance system (see §4).
- **Skeleton/geometry:** keep `mergeGeoms` instancing but split the baked geometry into named regions with vertex attributes `aRegion` (0 body/shell, 1 neck, 2 head, 3 jaw, 4 tail, 5 legFL/FR/BL/BR, 6 ear/horn, 7 growths) and build a **joint chain** in the shader or via per-instance rigid sub-meshes:
  - legs: 3-segment profile per leg with shoulder (r≈0.82), knee (r≈0.58), ankle (r≈0.42), foot pad + 3 blunt toenails (r≈0.72, slightly splayed). Hock/knee bends opposite for rear/front (rear knee bends forward, like sauropod; front like elephant).
  - neck: 7–9 tapered segments along an S-curve; add `aSpine` collar ridges (0.1u raised bands) at 6 stations and a ventral throat groove.
  - head: separate cranium (ellipsoid 0.72×0.62×0.95), upper beak/muzzle (tapered wedge 0.55×0.34×0.55), hinged lower jaw (0.6×0.22×0.62) with mouth interior dark; brow ridge over each eye; 2 eyes with dark pupil and emissive iris; 2 nostrils; 2 backswept ears/frills; horns should curve back and *outward*, thicker at base (0.28→0.05), with 4–5 growth rings.
  - shell: make the cap a set of **overlapping plates** (6–8 raised dome segments with 0.06–0.1u seams and bevel edge), not a smooth sphere; rim skirt with scalloped edge; 10–14 growths (mix of 3 cone mushrooms, 2 shelf fungi, 2 hanging moss clumps) with real stems/caps.
  - tail: 5–6 segment chain, heavy base (r≈0.92) tapering to a moss tuft, hanging in a gentle S with 2u ground clearance.
  - silhouette win: at 64px black fill, the character must read as dome-back + high neck + tiny head + heavy legs + tail, with visible negative space under the belly and between legs.
- **Ink/gouache material:** keep the shared toon ramp, but add a second darker ink line on region seams (collar rings, leg joints, shell plates) by baking `aInk` vertex colour mask; add a broad 2–3 band value ramp per region (belly cream highlight, mid olive body, deep moss shadow, terracotta fungal caps) and a soft dither/noise brush-break in the fragment shader using object-space normal + time-independent noise so close-ups don’t look plastic. Add a subtle dark contour shell (inverted hull, 0.03u offset) only for the hero silhouette, not every leaf.
- **Jointed animation via vertex shader using `aRegion`/`aJoint` + uniform phase:**
  - walk: 4-beat lateral-sequence walk, stride 0.7u, leg swing ±0.22 rad at hip, knee flex 0.35 rad on swing; body bobs 2–3cm, shell lags 1 frame (sin phase offset −0.4), tail counter-sways; speed ≈ 0.25u/s around anchor so it actually ambles 1–2u.
  - graze cycle (8–12s): neck eases from high (pitch +0.55 at base, head at y≈8.4) down to ground (base −0.65, head at y≈1.2) over 2.5s, holds 2–3s with jaw chew (±0.12 rad at 2.2 Hz), lifts over 2s; tail + ears lag.
  - startle (ship within 12u & closing): head snaps up, ears flare, body shifts 0.8u sideways and 0.6 rad yaw away over 0.5s, then resumes graze; no scale change, no vanish.
- **LOD/scale rule:** scale stays `g.scale` always. Use one LOD only if perf demands: far >110u use a 150-tri proxy merged into the same instanced mesh; never shrink for proximity.

---

### 3.2 Reed grazers (`buildGrazerGeo`, `fauna.js:561-640`; `updateGrazers`, 1555-1640)

**What works.**
- Charming side-profile at 6–12u: long neck, two backswept horns, small ears, cream-to-olive body with dappled back, hang-glowing throat sac, tail tuft. At valley scale (`j2-grazer-close-chase.png`, left animal) they read as a herd of alert antelope-giraffes.
- Herd placement (cells, salt 201) and the startle mechanic (`want` based on <12u + altitude <7.5; hop via `abs(sin(time*8.5))*0.22*spook`) is a good gameplay-facing idea.
- Visually fits the parasol/moss palette.

**What fails.**
- **Close-up is spindly:** 4 legs are single 3-point `sweepGeo` tapers (r 0.085→0.02), no knee/hock/hoof, so they look like sticks. Torso is a 0.42×0.36×0.66 ellipsoid; neck is 4 points from y=1.0 to 1.62; head is 0.155×0.145×0.25 — body reads as an afterthought connecting neck to legs; no jaw, cheeks or eye socket (eye is a point spark in `updateGrazers`, not geometry).
- **Horns are cones with a 3-point sweep;** no ring/ridge. Ear is 2-point spine. Tail is 3-point wire + ellipsoid tuft.
- **Animation is not a walk or graze:** `nod` oscillates ±0.06–0.11 rad on the whole body around the feet and `grazing` is suggested by a body pitch, not a neck bend. `g.spook` makes the whole animal lift (`gy += abs(sin)*0.22*spook`) — they levitate 22cm rather than startle-hop with leg push. `targetYaw` rotates whole body toward drift movement.
- **Herd staging collision:** in `j2-grazer-close-chase.png` a 5u fan tree stands directly in front of the central grazer; grazing anchor radius lets grazers overlap each other. In the wider `j2-colossus-d60.png` the grazer group is a tiny cluster under the tree.
- **Size:** `scale 1.0–1.44`, total height ~1.9–2.7u; body barrel ~1.2u; ship is 2.5u long and 6u wingspan, so a grazer body is smaller than the scout's engine pods — they are “sheep-sized” in game, not megafauna-adjacent. Fine as herbivores, but close-up photo makes them look like models next to the ship.

**Exact redesign spec.**
- Replace rod legs with articulated 3-part legs (upper/lower/hoof) and add joints to `aRegion`; front leg elbow, rear hock; hooves dark triangular wedges. Widen barrel to 0.56×0.46×0.82 and add chest/haunch ellipsoids blended under vertex-colour shading.
- Head rebuild: cranium + tapered muzzle + separate jaw + cheeks; two dark nostrils; brow ridges; real eye geometry (dark sclera + tiny glow iris) instead of a floating spark; ears as leaf-shaped blades; horns with 3 growth ridges and ivory-to-amber gradient.
- Neck: 7 control points with slight S; add mane/back ridge strip and throat folds. Keep throat lantern sac but add 3 small root tendrils attaching it to throat.
- Animation: procedural gait at 1.2 Hz — diagonal pairs alternate; neck graze lowers head by 0.55–0.7u; spook becomes 0.25s crouch + 0.35s spring hop using leg compression, ears pin back, head up, then scatter 2–3u in a direction away from ship; implement via shader joint angles, not whole-body bob. Add idle weight-shift and tail flick.
- Staging: move grazer cluster origins to 0.45–0.65 corridor fraction (clear central river lane), enforce spacing ≥2.6u between grazers and exclusion radius ≥7u around fan trees; avoid spawning inside giant ferns. Spawn ≥3 in a line along the bank so they read as a herd from the intended approach direction.
- Scale: increase base by 1.25× (body ~1.5u, head height ~2.8–3.4u) so the herd reads at 40–60u and remains proportionally smaller than the mossback.

---

### 3.3 Dust-drifter sky rays (`buildRayGeo`, `fauna.js:801-943`; `rayPose`, 1728-1758; `updateRays`, 1766-1789)

**What works.**
- Strong manta plan-form: 6-station body, wings to 9.6u span with scalloped sawtooth trailing edge, swept cephalic horns, tapering tail, 5 trailing tendrils, 4 glowing back spots per animal. Good palette bands (teal/grey mid, cream edge). It reads as a ray at distance (`j2-ray-photo.png`, `j2-colossus-d24.png`).
- Vertex flex shader (`aPart`, `aFlex`, flapAmp 1.7, flapFreq 1.05, tendrilAmp 1.8, rimInk 0.36) is a good procedural-animation base, and two rays per scene at different depths is good cadence.

**What fails.**
- **Unapproachable by construction:** ray #1 is always `shipZ − 88` with x offset `±24*sin`, y = terrain+34; ray #2 `shipZ − 152`. There is no world anchor, no encounter state; teleporting to a ray moves the ray. At 88u even FOV 38 shows a ~170px animal (`j2-ray-photo.png`) where you cannot see horns, mouth, gill slits, tendrils or back spots clearly. This is the definition of set dressing, not megafauna.
- **At 34u above terrain it is above the flight ceiling (22.5u):** the player can never rise to its level; always looking up from below, so the dorsal markings, back spots and eyes (if any) are never seen. No underside mouth/gill detail or belly radial pattern.
- **Anatomy gaps:** torso is a 4-sided cross-section ring; wings are a 3-row flat grid; no wing shoulder/root membrane, no cephalic lobe mouth/eyes, no gill slits, no dorsal ridge, no tail spine articulation. Horns are swept tubes attached at nose; tail is 3-point whip. No visible eyes.
- **Animation:** only whole-mesh bank/pitch plus shader flap on every wing uniformly; tail/tendrils wave but no phase offset per appendage, no body undulation, no banking asymmetry between left/right wings. It reads as a kite, not an animal.
- **No LOD:** at 88u the 9.6u-span mesh is small; at FOV 35–38 you zoom into low-poly triangles.

**Exact redesign spec.**
- **World-anchored, approachable encounters:** put one ray per ~350u sector on a slow soaring circuit around a valley landmark at altitude 26–40u, x within ±22 of canyon center (over the flyable corridor). Keep one distant “always present” ray only as a far silhouette if desired, but add an encounter ray that can be approached within 8–30u. Optional: allow the scout to climb to 30u using updrafts near rays, or bring the ray down to 18–24u when it descends to skim the river/spores.
- **Anatomy:** body built as a dorsoventrally flattened loft from 10 stations (not 4-sided rings), with rounder cross-sections, separate head lobe (width 1.6u) and two forward cephalic horns curling around a mouth/scoop; add 2 eyes on the sides of the head (dark glossy sphere + tiny highlight), 5 pairs of gill slits as inset dark vertex-colour bands, dorsal ridge plates, and 3 pairs of glowing lateral spots; wing root should have a raised shoulder pad blending into the body; add scalloped trailing-edge geometry as actual lobes (currently sawtooth by sinusoidal offset); tail 6-segment chain with a leaf-shaped tip.
- **Animation:** vertex shader with per-wing phase (left/right offset when banking), slow flap amplitude 0.35–0.9u over 4–6s; secondary lag on trailing edge, 3–5 tendrils with phase offsets along length; tail sway; slight body pitch when ascending; banking turns should bank one wing down, one up.
- **Staging & photo:** ray passes should run **toward, beside and ahead of** the player on a patrol loop; when within 30u it should not change scale. In photo mode, add creature focus (see §4) so FOV 40 can frame the ray at 15u.

---

### 3.4 Small fauna (`buildFishGeo` 684-741, `buildBirdGeo` 743-797, `updateFish` 1642-1742, `updateBirds` 1744-1764)

**What works.**
- Fish schools animate along the river with sinusoidal weave and leap arcs (`updateFish`); bird flocks orbit with banking (`updateBirds`); blue/cream palette pops against the teal river and green slopes; fireflies are additive sprites that read as sparks. Density and motion add real life to the valley (`j2-intro.png`, `j2-ship-photo.png`).

**What fails.**
- **Fish geometry is a paper dart:** 5 stations × 4-vertex diamond cross-section, tail is 2 degenerate-ish triangles (a `tailPts` flat wedge 0.44–0.9u long), dorsal and pectorals are single triangles. At the scale shown in `j2-grazer-close-chase.png` (pale crossed shapes along the riverbank) they read as confetti/paper planes, not fish. No eyes, no gill, no depth.
- **Skimmers are paper planes:** `buildBirdGeo` wing is 4 span stations × 3 chord rows? No — body ellipsoid + 4-station × 2-row wing strip + 2 triangles of tail streamer, flex attributes. In `j2-ship-photo.png` and `j2-ray-photo.png` 31 birds look like uniform black-and-cream gliders/arrows circling; no wing chord thickness, head/beak, tail fan, feet, feather layering or varied poses. Identical instances at identical scale bands (0.62–0.92) create wallpaper.
- **Jellies/insects:** I found no jelly builders in `fauna.js` (only grazers, fish, birds, rays, mossbacks, fireflies). If jellies live in `ecosystem.js`/`flora.js`, they are not in the gameplay fauna layer. Fireflies are 1-point sprites; fine as effect, not a model.
- **No per-individual variation:** all grazers same geometry; birds same silhouette; fish same; only scale/color/phase vary. No juvenile/adult, no albino/seasonal coat, no damaged horn.

**Exact redesign spec.**
- Fish: rebuild as 8-station lofted body with 6-sided rounded sections, 3-lobed caudal fin (two triangles each lobe), separate dorsal/anal/pelvic fins, dark eye spheres, painted lateral line and belly gradient; animate tail fin via vertex flex (aFlex by z) and pectorals via phase. Variants: 2–3 species silhouettes (slender, disc, eel-like) with distinct colours per biome. Size up near-path leapers for readability (0.9–1.5u).
- Skimmers: add a head + beak, neck, tail fan, two-layer wing (arm/primaries with 5 separate feather-tip quads), and bank pose; use 3 species variants (gull-like, heron-like, moth-ray-like). Vary scale 0.5–1.4 and orbit radius; keep flocks ≤11 per cell, spread 3–8u apart so they don’t wallpaper. Add clear wing-flap vertex flex (currently only bank/rotation, `aFlex` unused for birds? `birdFlexMat` exists but no animated uniforms in updateBirds).
- Jellies: add 2–3 translucent bell/jelly species in wet biomes with pulsing bell vertex flex, 4–6 trailing tentacles, and emissive rim; keep as small readable fauna.
- Acceptance: at 8–12u the fish and skimmer silhouettes must not look like flat triangles; each small-fauna family has ≥2 distinct species shapes visible in game.

---

### 3.5 Player scout ship (`app.js:1641-2130` scout mesh assembly; `shipGeos` 1310+; photo `j2-ship-photo.png`, `j2-ray-photo.png`)

**What works.**
- Clean, readable silhouette from rear/top: cream swept main wing with dark ink stripes and small roundels, moss-grey fuselage with a raised central spine, three glowing engine pods with ring discs, twin forward prongs, tail fin with beacon light, wingtip stabilizers. Good palette cohesion with valley. Pilot view (chase) still reads clearly after glow tame-down.

**What fails.**
- **Flat model:** wings are paper-thin planes with a single top vertex-colour gradient; no thickness/airfoil, no control surfaces (ailerons/trim tabs), no struts, no panel seams or rivets/bolts, no access hatches. Engine pods are plain cylinders with circular emissive discs; no intake geometry, cowling, propeller/turbine detail, exhaust plume or heat staining. No cockpit glass/pilot/canopy frame from rear; central fuselage reads as a soft bullet.
- **Material:** flat vertex colour + ink lines + additive glows; at 36 FOV close-up it's clean vector-toy, not gouache. No roughness/paint wear/hand-inked wobble.
- **Photo framing:** rear view only in my captures; orbit is functional but target lock to ship keeps the camera centered on the engines, hiding the front silhouette and scale context.

**Exact redesign spec.**
- Add wing thickness via extruded airfoil profile (12% camber) with separate leading-edge cream cap and trailing-edge dark edge; cut aileron/flap seam lines as geometry tubes or baked ink strips; add 2 underwing struts/pylons and tip pods with small lights.
- Engines: replace plain cylinders with 2-stage cowls — intake lip torus, inner dark turbine disc with 6–8 radial blades, outer cooling fins, exhaust nozzle cone; add heat-stain vertex gradient (bronze→cream→grey). Make glow a small inner core + thin annulus, not full disc white.
- Fuselage: build from 6–7 lathe/loft stations with a real canopy (dark teal glass wedge + frame), hatch line, antenna mast, tow hook/landing skid, 4–6 external bolts; add a small hanging lantern/rope at the tail for charm.
- Material: per-vertex curvature-driven colour variation (cream on sun-facing plane, ochre patina in crevices, dark moss-grey underside), subtle procedural paper grain/dither in fragment shader, and 1.2–1.8px ink contour with slight vertex-noise wobble. Swap skins by replaying palette uniforms, not only recolour, so skins change trim naming/accents as now.
- Acceptance: 36 FOV rear + front photos must show ≥8 distinct sub-parts on the ship without labels; wheel/engine/fuselage geometry non-degenerate from 3/4 view; a black-fill 64px silhouette still reads as the scout.

---

### 3.6 Hero flora & set pieces (`heroes.js`, `flora.js`, `ecosystem.js`; evidence `j2-intro.png`, `j2-colossus-d60.png`, `j2-grazer-close-chase.png`, `j2-ship-photo.png`, `j2-beacon-chase.png`)

**What works.**
- Tiered parasol tree (right foreground in `j2-colossus-d60.png`) has a real silhouette: curved knee-root trunk, 3-tier scalloped canopy, olive/sage/cream planes, warm rim; the giant orange-cap mushroom (`j2-ship-photo.png` mid-left) is a delightful oddity; giant ribbed fan trees (lower-left of `j2-beacon-chase.png`, foreground right of `j2-colossus-d60.png`) create vertical accents; ground layer dense and varied.

**What fails.**
- **Fan trees are flat spiky blades:** a ring of long tapered cones/prisms radiating from a base, no curved spine, no leaf blades, no branches. At close range in `j2-grazer-close-chase.png` the central one looks like a bundle of green daggers and it completely blocks the grazer behind it.
- **Ferns/fiddleheads are leaf-card scribbles:** bottom-left of `j2-grazer-close-chase.png` shows black wireframe-like radial fronds with no solid leaflets; at ground level they look like broken geometry rather than lush ferns.
- **Parasol canopies repeat** with little variation; giant mushrooms have flat circular caps with no gills/underside detail; hanging moss feels stringy.
- **Placement collision with fauna** (see grazer staging) makes the best models fight the hero creatures.

**Exact redesign spec.**
- Fan tree (`heroes.js`/`flora.js` fan builder): build a curved central spine (5-point sweep) with 3 whorls of 7–9 ribbed blades; each blade is a curved ribbon with raised midrib, 0.08–0.12u thickness, serrated or scalloped edge, and 2–3 leaflets in a fan; add a papery crown sheath and 2 hanging seed pods. Cap at ~1000 tris.
- Fiddlehead: 2–3 true helico-spiral fronds (8–12 segment tapered ribbon curling inward at tip) + 5–7 pinnate leaflets as small two-sided elliptical blades, solid (not wire); cluster 3 ferns with varied height.
- Giant mushroom: add underside gill disc (radial ridges via vertex colour + 12 thin radial fins), bulging stem sheath and 2–3 smaller satellites; vary cap tilt.
- Enforce flora exclusion around grazer herd anchors (≥7u) and colossus (≥10u), and keep giant fan trees 4–7u off the centreline so they frame rather than occlude the lane.
- Material: keep palette but add 2-tone value split on each blade and warm ink edge; vary hue by region slightly.

---

### 3.7 Groundcover, reeds, lilies, rocks (`flora.js`, `ecosystem.js`, `heroes.js`; evidence `j2-intro.png`, `j2-ship-photo.png`, `j2-grazer-close-chase.png`, `j2-beacon-chase.png`)

**What works.**
- Density is genuinely lush: 30+ species-looking tufts, star grass, low palm rosettes, mushroom clusters, pink/red small flora, lily pads in the river, reeds/bulrushes, fallen logs/rocks. Painted yellow/green ground mottling creates a convincing storybook floor. Strongest area in the audit.

**What fails.**
- Repetition is visible when hovering: the same yellow-dot tuft, 5-arm star grass, and low fan rosette recur every few metres; colours are applied as near-identical dot patterns. Rocks are smooth low-poly lumps without strata, chips or moss ledges. Reeds are thin sticks with brown sausage heads (good enough at distance). No interactive grass (bend from ship wash) visible.

**Exact redesign spec.**
- Add 3–4 new groundcover species per biome (succulent rosette with thick leaves, bell-cup moss, tall seed-head grass, creeping red vine mats) and vary scale/hue by deterministic hash 0.7–1.35×. Add 2–3 rock archetypes (fractured slab, stacked cairn, moss-capped boulder) with 3–5 flat facet planes and painted strata lines; place them at herb-layer breaks and river bends. Add wind-bend vertex sway driven by the existing wind uniform. Acceptance: a 360° hover pan must show at least 8 distinct groundcover silhouettes and rocks that read as stone, not blobs.

---

### 3.8 Structures (`structures.js`: beacon builder, pavilion, bridge, ruins; evidence `j2-beacon-chase.png`, `j2-intro.png`, `j2-ship-photo.png`)

**What works.**
- Beacon shrine (`j2-beacon-chase.png`, centre): tall antler/trident-lantern tower with cream ribs, teal collar bands, glowing throat panel, crowning fork prongs; reads immediately as an objective from 100u; matches the world’s palette. Bridge: double-rib arch (seen behind beacon and in `j2-ship-photo.png`) is an elegant landmark line; pod pavilion in `j2-ship-photo.png` top-right sits on a cliff with a tiered parasol roof and hanging supports — good silhouette; tripod ruin in `j2-grazer-close-chase.png` top-left adds mystery.
- Scale relative to ship works: beacon ~12–14u, bridge spans the corridor, pavilion 8–10u.

**What fails.**
- **Beacon top is an awkward trident/fork:** prongs are simple thick swept tubes with flat cut ends, crossbars are unadorned tubes; body reads as stacked panels rather than carved/lantern architecture. No lantern glass/cage detail, no cloth banners, no wear at base. At 15u (`j2-beacon-chase.png`) its base is hidden by the ship/terrain; lower third is a plain column with fan trees overlapping.
- **Bridge** (behind beacon) is two thin parallel ribs with sparse posts; looks like scaffolding/hose loops rather than a massive aqueduct/rib-bridge. In `j2-ship-photo.png` the arch lines dominate but lack deck thickness, wear, or hanging growth (though small tufts help).
- **Pavilion** seen from afar is a parasol box on stilts; needs visible under-deck, ladder/ramp, hanging lanterns; **ruins** are a thin tripod with a ring, sparse.
- Materials again flat vertex colour; no decals/erosion/moss accumulation at bases except basic tints.

**Exact redesign spec.**
- Beacon: widen the body into a tiered lantern tower — octagonal stone base with 3 moss steps, ring gallery at 4u, carved vertical ribs with 3–4 recessed glyph panels, hanging cloth prayer banners, a cage of 6 curved ribs around a large glowing lantern at 8–10u, top finial with 2–3 curved horns (not vertical fork). Add broken-patch asymmetry and creepers at the base.
- Bridge: give the twin ribs square/rectangular cross-section with visible rivet/notch rhythm, add a 1.2–1.5u walkable deck between them with missing planks, underside cross-braces, hanging root/vine curtains, and a gate arch at each end. Raise it slightly so the player passes under rather than camera clipping.
- Pavilion: add 4 visible stilt feet with joint braces, a slatted wood deck, ladder, hanging lantern and cloth awning edges; make roof tiers scalloped like the parasol tree.
- Ruins: 4–5 broken columns, a tilted ring/armillary with a missing wedge, rubble scatter; place at glade edges.
- Acceptance: each structure must have ≥3 readable silhouette features at 60u and ≥8 sub-parts at 15u; no floating/unsupported pieces; beacon base never fully hidden by a single fan tree.

---

### 3.9 Terrain rock forms & landmarks (`terrain2.js`, `terrain-shader.js`, `world.js`, `sky-shader.js`; evidence `j2-intro.png`, `j2-colossus-d60.png`, `j2-ship-photo.png`)

**What works.**
- Terrain painting is lush and reads as hand-coloured: cream/ochre strata bands, green moss runs, dark eroded gullies, contour-like ink lines on slopes (`j2-colossus-d60.png` left slope, `j2-intro.png` right slope). Landmark hills/cones and the far temple/megastructure silhouette give the valley depth. Sky/cloud palette is excellent.
- Scale: ridges frame the valley and create natural corridor walls.

**What fails.**
- Hills are **smooth noise cones** with the same line treatment everywhere; close-up slopes show stretched streaks and visible seam/hard bands (e.g. large smeared patches on the left slope of `j2-grazer-close-chase.png` and right of `j2-beacon-chase.png`). No hero rock architecture (natural arches, overhangs, columnar basalt, wave-cut terraces) to give the eye a landmark that is geometry, not paint. “Terrain-as-model” is not yet a thing: it is a heightfield + shader.
- Landmark peak in `j2-ship-photo.png` centre is a smooth triangular cone; the distant pale megastructure is misty but low-detail.

**Exact redesign spec.**
- Add a geometry layer of 6–10 hand-shaped rock set pieces per region (natural arch, leaning slab, stacked mesa spire, ribbed cliff buttress, hollow log-stone) built as low-poly faceted meshes placed deterministically at bends; paint strata with flat planes, not only screen-space lines. Give peaks 2–3 distinct profiles via world.landmarks radius/shape parameters (not just cone height).
- Terrain shader: reduce noisy dot/mottled texture near camera, increase contour-line crispness and slope-dependent strata bands; mask seams with large-scale color variation. Add moss/cap blending where slope <0.3.
- Acceptance: 3 landmark silhouettes recognisable in black fill at 64px; no visible texture seam/stretch in a 360° hover at ground level; at least one natural arch/overhang per region.

---

### 3.10 Scale, staging & pop behavior (`fauna.js:1399-1438, 1555-1640, 1728-1835`; `photo.js:52-62, 128-150, 218-251`; `fauna.js` stream cells)

**What works.**
- Mossback per-150u-sector placement with “current + previous” is a good cadence; grazer herds in glades, riverside fish schools, bird flocks, two sky rays per sky, fireflies — each depth layer has a population logic. Streaming cells exist. Photo mode supports orbit, zoom and FOV in DOM (35–95°), and captures clean PNGs. Scale relationship is good on paper: ship 2.5u, grazers ~2u, mossback ~10–11u, rays 9.6u span, beacon 13u, bridge span ~30u.

**What fails.**
1. **Mossback shrink 55% + hard pop at 18u** (measured above). This is the largest visible regression and needs deleting immediately.
2. **Ray distance lock** 88/152u ahead; never closer, never behind, never crossing overhead; teleporting doesn’t help. No approachable megafauna moment.
3. **Grazer herd occlusion** by fan trees/ferns; clustered at 3–6u; grazer body overlaps ship lane at 60u.
4. **Photo mode cannot target anything but the ship** (`photo.js`: `getTarget` = ship; `ORBIT.minDistance 4.5, maxDistance 34`). All creature portraits are blocked by the scout or taken from 30–60u. The user cannot inspect models up close — bad for a game selling painted models.
5. **No pop-in/fade strategy** for flora/structures/instances at streaming radius; instances switch abruptly when sector anchors change. `fauna.js` cells cap and active radius stream with no dither/fade. (I did not measure flora pop timing this round.)
6. **No distance LOD:** merged single meshes have one tri budget per instance; far ray/bird counts remain full cost, near mossback has no extra detail budget (it has none to begin with).
7. **Camera clearance is solved by hiding the animal.** The chase camera has no collision avoidance with structures/terrain (seen earlier at bridges), and photo mode orbit can clip terrain (my colossus photo sits behind a fan tree).

**Exact staging/culling/size solution (implement this, not more scale hacks).**
- **Delete `nearK` scaling and visibility cutoff.** Scale = `g.scale` for all distances. If the mossback’s body intersects the camera near the ship, do a *camera-side* clearance: raycast a 1.2u sphere from ship/camera forward; if it hits the mossback capsule, push the chase camera up/side by 0.5–1.5u and fade the 6–8u part of the creature that would fill the lens by dithered alpha (or shorten camera boom), never shrink the whole animal and never delete it.
- **Spawn mossbacks at ≥28u lateral from the lane centre**, on the glade side at 0.72–0.95 corridor fraction, facing slightly toward the river, with a clearing radius ≥11u from parasol/fan trees. Then a fly-through naturally gives 25–45u viewing distance and never needs the 18u cull. Keep the start-of-sector offset so the colossus is visible on approach for 2–4s before passing.
- **Make the mossback an encounter:** sector colossus sits at the grazing glade; within 60u it lifts its head; within 30u a second juvenile mossback is visible; optional interaction: stay quietly within 15–25u for 4s → it bows, throat lantern brightens, drops a light/reveals a shrine fragment. No scaling, no vanish.
- **Rays:** world-anchor one ray to a 250–350u sector, altitude 22–32u initially, circling a 27u radius in a figure-8 that crosses the corridor. Bring it down to 16–20u at one waypoint so the player can meet it within 8–20u. Keep the always-ahead ray only as a far silhouette (≥120u, no detailed expectations). Expose ray current/wingtip sparkles to lead the player. Scale stays 1.0–1.35 always.
- **Grazers:** place in bank groups of 2–4 with 2.8–4u spacing, clear of fan trees by 7u; startle-hop uses leg compression; scale unchanged.
- **LOD system:** per species define 2–3 discrete LODs (full <35u, mid <90u, proxy >90u) with dithered cross-fade or alpha hash over 6–8u, plus frustum culling per instance (currently `frustumCulled=false` on instanced meshes). Cap counts by distance band rather than truncating arrays arbitrarily.
- **Photo mode focus system:** add `focus` target state (`ship | creature | structure | landmark`) cycled with Tab / D-pad or clicking `/`; camera target lerps to creature chest/head, orbit min 3.5u max 60u, FOV 30–90. Photo HUD lists creature name + live scale/distance; include “hide ship” toggle. Acceptance: pick nearest mossback from 30u, photo cam at FOV 40 reaches 12u from it with ship hidden; creature fills 60% of frame.
- **Acceptance test:** automated probe reports mossback instance matrix scale variance ≤0.02 across d=10…150u and instance count stays 1 until behind frustum; ray-to-ship distance reaches ≤22u in a 30s elapsed session; zero fan-tree trunks within 7u of any grazer anchor; all creature photo shots at 35°–45° FOV frame target >50% viewport height.

---

## 4. Top 10 prioritized fixes

### P0 — must ship immediately
1. **Delete mossback `nearK` shrink + hard cull (`fauna.js:1801-1811`).** Set `s = g.scale` always; remove `if (nearK <= 0.02) continue;`. Replace with glade placement ≥28u off-centre and camera clearance. This alone fixes the user’s “dinosaurs get tiny” complaint. Acceptance: at 0u, 6u, 12u, 18u, 24u, 36u the scale is constant (variance <0.02); creature remains visible while within frustum.
2. **World-anchor sky rays + approach loop (`rayPose`, `updateRays`, `fauna.js:1728-1789`).** Stop locking `x,z` to `shipZ − 88/152`; schedule approachable passes at 12–30u, altitude 16–28u. Acceptance: a 60s flight brings one ray within 22u and at least one ray crosses within ±40° of camera heading for ≥2s.
3. **Add photo-mode creature focus + hide ship (`photo.js`).** Target select among ship/nearest creature; orbit radius 3.5–60u; FOV 30–90; hide ship toggle. Acceptance: 35–45° FOV close-up of mossback, grazer and ray each fill ≥50% viewport with no ship occlusion.
4. **Clear grazer/mossback glades of fan trees/ferns (`ecosystem.js`/placement in `fauna.js` + flora exclusion).** Acceptance: minimum 7u between any grazer anchor and giant flora trunk; zero overlap in a 20-herd sample.

### P1 — anatomy and animation upgrade that makes them feel alive
5. **Mossback skeleton & shader-joint rig (`buildColossusGeo`, `updateColossus`).** Separate leg (hip/knee/hock/hoof), neck (7–9 rings), head (cranium/jaw/beak/brow/eyes/ears), plated shell (6–8 plates + skirt + 12 growths), 6-segment tail; region attribute + walk cycle, graze-down cycle, jaw chew, startle; drop the single-pose float. Acceptance: video/animation trace shows ≥4 moving parts (legs, neck, jaw, tail/ears) in idle and graze; black-fill silhouette reads at 64px.
6. **Grazer rebuild + herd animation (`buildGrazerGeo`, `updateGrazers`).** Articulated 3-part legs, real barrel/haunch, rebuilt head with jaw/eyes/ears/nostrils, ridged horns, 7-point neck; 4-beat walk, graze dip, spring-hop startle; scale +25%; herd spacing ≥2.8u. Acceptance: grazer close-up at 36° FOV reads with face/leg joints; startle hop compresses legs and lands before moving, no levitation.
7. **Sky ray anatomy & secondary motion (`buildRayGeo`, `rayFlexMat`).** 10-station flattened loft, head/cephalic horn scoop, eyes, gill bands, dorsal spots, raised wing shoulders, lobed trailing edge, 6-segment tail; per-wing bank asymmetry, trailing-edge/tendril phase lag, 4–6s flap; lower/faster patrol near corridor. Acceptance: at 18–25u the eyes, horns and tendrils are readable; silhouette has ≥4 distinct lobes.
8. **Small fauna de-papering (`buildFishGeo`, `buildBirdGeo`).** 8-station fish + 3-lobe tail + fins/eyes + species variants; skimmers with head/beak/tail fan/2-layer wing + wing flex; add jellies; cap flock density and vary scale. Acceptance: 36° FOV photo at 8–12u shows a fish/skimmer as a volumetric animal, not flat triangles.

### P2 — craft, structures and world-rock polish
9. **Scout ship close-up craft (`app.js:1641-2130`).** Real airfoil wing thickness, control-surface seams, engine cowls with intake lip/turbine blades/fins/exhaust, canopy glass + frame, hatches, struts, bolts, hanging lantern; curvature-patina vertex paint + paper-grain dither + variable ink contour. Acceptance: 36° rear/front photos show ≥8 distinct sub-parts; silhouette at 64px still reads.
10. **Hero flora, structures and terrain rock forms.** Rebuild fan trees (ribbed blade whorls on curved spine), ferns (helical fronds with leaflets), mushrooms (gill discs); beacon lantern tower with base/gallery/banners/finial; bridge deck+braces+vines; add 6–10 hand-shaped rock set pieces per region (arches, slabs, buttresses) and clean terrain shader seams/streaks. Acceptance: ≥3 new landmark silhouettes at 64px; close-up hero flora shows thickness/midrib/leaflets; no smear seams on 360° ground hover.

---

## 5. What could realistically reach 8+ in one focused implementation wave

| Area | Current | One-wave path to 8+ |
|---|---:|---|
| Player scout | 6.0 | P2-9 airfoil wings, detailed cowls/turbine, canopy, panel seams, patina paint + wobble ink → 8.0–8.5. |
| Terrestrial megafauna | 4.0 | Fix P0-1 shrink/cull + P1-5 mossback rig and P1-6 grazer rebuild/herd spacing → 7.5–8.5 (anatomy is the long pole; even without full walk cycle, jointed legs/neck/jaw + graze + startle + grazing glades gets close). |
| Sky rays | 5.0 | P0-2 approachable world loop + P1-7 body/head/eyes/gill/secondary flex → 8.0. |
| Small fauna | 3.5 | P1-8 fish/skimmer rebuilds + jellies + species/scale variants → 7.5–8.0. |
| Hero flora | 5.5 | P2-10 fan/fern/mushroom rebuilds + 7u fauna exclusion → 7.5–8.0. |
| Groundcover/density | 6.5 | 3–4 new species per biome, rock archetypes, wind sway, scale/hue variation → 8.0–8.5 (already close). |
| Structures | 6.5 | Beacon base/gallery/lantern cage/banners, bridge deck/braces/vines, pavilion stilts/ladder, ruins columns → 8.0. |
| Terrain rock forms | 6.0 | 6–10 faceted rock set pieces/region + cleaner strata/contour shader, reduced dot mottling → 7.5–8.0. |
| Scale/staging/pop | 3.0 | The P0 set (no shrink/cull, world-anchored rays, creature-focus photo, grazer glade clearance) + distance LOD/dither fade + camera clearance → 8.0. This is the highest-leverage wave for the lowest score. |
| Overall craft vs Scavengers Reign | 4.5 | After the above, palette/density/composition + articulated hero creatures + inspectable close-ups would land ≈7.8–8.3; reaching 9.5–10 still needs bespoke art-direction (hand-drawn line wobble, gouache grain, asymmetric wear, more creature species) beyond one wave. |

**Bottom line:** fix `nearK` today, unchain the rays, let photo mode target creatures, and rebuild the mossback/grazer with actual joints and graze/walk cycles. Those four moves alone would move the model rubric from 5.1 to roughly 7.0–7.5 and directly answer the user’s complaint.

---

## 6. Screenshot index (all `docs/judging/lumen-drift/models/`)

- `j2-intro.png` — v0.41.1 title diorama; mossback + flock + parasol trees + dense valley.
- `j2-colossus-d60.png` — mossback at 60u, full scale (1.046), flanked by hero parasol tree and river.
- `j2-colossus-d32.png` — 32u, scale 1.010.
- `j2-colossus-d24.png` — 24u, scale 0.725: the “tiny dinosaur” effect in action, ship foreground for size comparison.
- `j2-colossus-d18.png` — 18u: instance count 0, animal gone.
- `j2-colossus-d12.png` — 12u: empty hillside where the mossback stood; no animal, no fade.
- `j2-colossus-d0.png` — directly on the anchor: instance count 0.
- `j2-colossus-38-chase.png` — chase view at 38u (full size, partly behind fan tree/ship).
- `j2-colossus-photo.png` — Photo mode FOV 38 at ~38u: ship centers frame; mossback half-occluded; photo-mode framing limitation.
- `j2-ship-photo.png` — Photo mode FOV 36 scout rear three-quarter: engine pods, wings, ink stripes; clean but flat.
- `j2-grazer-photo.png` — FOV 40 photo of edge grazer herd (occluded/cut off by frame and fauna spacing).
- `j2-grazer-close-chase.png` — 7.5u grazer close view: long-necked herd, thin stick legs, fan tree overlapping centre grazer, fish as paper darts in river, 31-bird flock, parasol mushrooms, beacon/river.
- `j2-grazer-close-photo.png` — Photo mode FOV 42 same glade (ship foreground).
- `j2-ray-chase.png` — Ray view after pitch-up; ray 101u ahead due to ship-locked `rayPose`.
- `j2-ray-photo.png` — Photo mode FOV 38: ray still a small kite at 88u; ship close-up from above; cloud/terrain/bridge context.
- `j2-beacon-chase.png` — Beacon shrine at 15u: antler tower, twin-rib bridge behind, fan trees/ferns, second mossback in distance, rain and bioluminescent rain particles.

*End of model audit.*
