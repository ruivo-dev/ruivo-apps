# Lumen Drift — Model Quality Audit & Overhaul Plan (v0.41.1)

Trigger: user feedback — the painted world is better, but the models still read as
poor primitives, and the "dinosaurs" suddenly get tiny when approached.

Four judges re-audited live v0.41.1 with photo-mode close-ups, debug teleports and
instance-matrix measurements.

| Judge | Model-craft overall | Report |
|---|---:|---|
| 1 — hero props, ship, structures, landmarks, material craft | 4.9 | [judge-1-art-direction.md](judge-1-art-direction.md) |
| 2 — creature anatomy, jointed animation, scale staging | 5.1 | [judge-2-gameplay-feel.md](judge-2-gameplay-feel.md) |
| 3 — flora, ecology forms, landmark terrain, biome model language | 3.5 | [judge-3-world-atmosphere.md](judge-3-world-atmosphere.md) |
| 4 — model pipeline, pop/LOD/scale consistency, technical craft | 4.7 | [judge-4-ux-tech.md](judge-4-ux-tech.md) |
| **Combined** | **4.55** | |

## Shared rubric (average across judges)

| Area | J1 | J2 | J3 | J4 | Avg |
|---|---:|---:|---:|---:|---:|
| Player scout ship | 5.5 | 6.0 | 5.0 | 5.5 | 5.5 |
| Terrestrial megafauna ("dinosaurs") | 4.0 | 4.0 | 2.5 | 4.0 | 3.6 |
| Sky megafauna (rays) | 5.0 | 5.0 | 3.0 | 4.5 | 4.4 |
| Small fauna | 4.5 | 3.5 | 3.0 | 4.5 | 3.9 |
| Hero flora geometry | 5.0 | 5.5 | 3.0 | 5.0 | 4.6 |
| Groundcover/reeds/rocks/density | 6.5 | 6.5 | 4.0 | 5.5 | 5.6 |
| Structures | 5.5 | 6.5 | 5.0 | 5.0 | 5.5 |
| Landmarks / terrain rock forms | 4.5 | 6.0 | 3.5 | 6.0 | 5.0 |
| Scale, staging & pop | 3.5 | 3.0 | 2.5 | 2.5 | 2.9 |
| Overall craft vs Scavengers Reign | 5.0 | 4.5 | 3.0 | 4.5 | 4.3 |

## The "dinosaurs get tiny" bug — exact cause

`apps/lumen-drift/fauna.js` `updateColossus()` (v0.41.1):

```js
var nearK = startedLike ? smoothstep(18, 36, dist) : 1;
if (nearK <= 0.02) { ... continue; }
var s = g.scale * (0.55 + 0.45 * nearK);
```

Measured live on the starting mossback at (-10.15, -46.82):

| Ship→mossback | Instances | Scale | % full |
|---:|---:|---:|---:|
| 60u | 1 | 1.046 | 100% |
| 36u | 1 | 1.046 | 100% |
| 30u | 1 | 0.929 | 89% |
| 24u | 1 | 0.725 | 69% |
| 20u | 1 | 0.603 | 58% |
| ≤18u | 0 | hidden | — |

So from 36u to 20u the dinosaur shrinks to ~58% and then vanishes entirely inside
18u. This was an over-correction for camera clipping and must be removed: the
colossus must never change scale with distance; keep constant authored scale and
solve camera clearance with placement/staging, not shrink.

Also reported: sector flip (`sectorColossus` / `rebuildActiveProps`) swaps which
colossus exists around ±95u, so one can pop in/out while flying.

## Cross-cutting model failures

1. **Terrestrial megafauna (avg 3.6):** mossback is an ellipsoid barrel + half-sphere
   shell + constant-radius tube neck + straight pillar legs + ellipsoid head + cone
   growths. No knee/ankle/hoof/jaw/brow/nostrils/ear/scutes/tail chain. Animation is
   only a whole-body nod; no walk or graze cycle. Grazers are rod-legged boxes with
   blank faces; size is sheep-like. Shrink/cull + sector pop (above).
2. **Sky rays (4.4):** 4-sided diamond loft body, flat 3-row paper-kite wings, no
   face/eyes/mouth/gills, thin wire tendrils, dark unlit underside + black-square
   spark artifact from below. Locked 88/152u ahead so they can never be approached
   or framed; photo mode orbits only the ship (and has no terrain clamp).
3. **Hero flora (4.6):** parasol canopy is a faceted solid umbrella with thick slab
   rim and no branches carrying tiers; riff fan collapses to thin card bundle (not a
   wide fan tree); fiddlehead is dominated by a flat outlined card while spiral
   croziers disappear; groundcover still shows rectangular card slabs; painted card
   atlas is only 256px/cell with heavy vector outlines; rocks are smooth blobs.
4. **Ship (5.5):** toy delta-wing with flat plank wings, three identical white glow
   discs dominating rear view, plain cylinder nacelles, no canopy frame/pilot, weak
   panel/seam/wear language, floating cube cargo.
5. **Structures & landmarks (5.5 / 5.0):** good macros (antler-lantern beacon, twin-rib
   bridge, pod pavilion, domed observatory) but close-up lacks secondary geometry,
   joinery, masonry, cloth/rope, weathering, carved detail; sky beam is a hard
   translucent rectangle with bright edge; landmark peaks remain banded heightfield
   cones with no authored crags/ledges/overhangs; terrain contour lines read as map
   squiggles on steep slopes.
6. **Small fauna (3.9):** fish are diamond darts, skimmers are flat dark V-darts,
   jellies are simple domes; they only need to read at close range and not cost much.
7. **Staging/craft infrastructure (2.9):** no persistent megafauna anchor window;
   photo mode cannot target/frame wildlife and clips into terrain; streaming rebuilds
   create pops; terrain contour lines and card outlines compete with geometry.
8. **Budget reality (Judge 4):** fauna uses only 7% of triangles (18k / 245k) and ~5%
   of draws. We can afford richer creatures (target: mossback ≤ 1.4k tris, grazer ≤
   650, ray ≤ 900, fish ≤ 160, bird ≤ 180) inside the same instanced draws.

## Implementation workstreams (v0.42.0 — model overhaul)

| Branch | Owner | Scope |
|---|---|---|
| `ld/model-creatures` | Creature worker | `fauna.js`, new model test: fix shrink/cull completely + persistent colossus anchors; rebuild mossback (skull/jaw/brow/eyes/neck rings/ribcage/shoulder-hip/leg joints+hooves/scute plates/tail, walk + graze + startle animation, hero scale ~1.25–1.45); rebuild grazers (jointed legs, hooves, muzzle/jaw/eyes/ears, gait+graze, larger + spacing); rebuild sky ray (8-point ring body, cambered closed wing with wing-finger ribs/scalloped membrane, eyes/mouth/gills/cephalic lobes, ribbon tendrils, underside paint, world-anchored approachable soaring/descent path); improve fish/skimmer silhouettes. |
| `ld/model-flora` | Flora worker | `heroes.js`, `flora.js`, `ecosystem.js`, `painted-cards.js`: branched multi-pad parasol canopy with visible limb scaffold and teardrop lanterns; true wide planar riff fan tree with 3D ribs; fiddlehead with visible spiral croziers + leaflet rows; groundcover removes rectangular slab cards (3D rosette clumps + fringe); 3 sculpted rock variants; painted-cards atlas to 2048 with softer/hairline outlines and more gouache layers; keep determinism/caps/APIs. |
| `ld/model-props` | Props worker | `app.js` ship + beam/landmark wiring, `structures.js`, new `landmarks.js`: lofted gull wing with camber/thickness and feather/three-blade winglets; one recessed central drive + two smaller distinct thrusters with dark throat/petal cowls; hull panels/seams/rivets/canopy frame/seat hint/straps/lantern/tassel/wear noise; beacon beam soft volumetric cone (not flat quad); beacon/pavilion/bridge/observatory secondary detail (joinery, railings, masonry, moss, rope/cloth, braces, windows); authored landmark rock/crag meshes per kind & region so peaks aren't bare heightfield cones. |
| orchestrator | Integration | Merge, resolve app.js, retune terrain contour line density if needed, tests/build/deploy/re-score. |

Acceptance for the wave:
- Colossus matrix scale constant (authored scale ±2%) at 5–120u; no disappear inside
  active window; persistent anchor/sector window; close-up shows anatomy/joints and
  visibly animated walk/graze; hero scale feels colossal.
- Ray is approachable and close-up reads as an animal from below and above.
- No flat solid parasol umbrella, wide planar riff fan, visible crozier ferns, no
  rectangular groundcover slabs; ship close-up has distinct engines and layered hull;
  peak landmarks have authored silhouettes.
- Tests: build, smoke, onboarding/controls/meta/world/explore, first-minute, gameplay
  fixes, new model tests (scale constancy + budgets), responsive sanity, screenshots.

## Outcome — v0.42.0

Merged `ld/model-creatures` (`21c5619`), `ld/model-props` (`8fdb4b7`, `78f24c6`),
and `ld/model-flora` (`784e865`) on top of the audit (`65b8083`).

- **Dinosaur scale bug eliminated:** `updateColossus` no longer scales or culls by
  distance; the mossback keeps authored scale (≈1.25–1.45) at 5–120u and anchors
  persist across a ±132u window. `test-models.mjs` asserts 1,950 checks including
  constant matrix scale across approach, persistent anchors, and species triangle
  budgets.
- **Creatures rebuilt** in `creature-models.js`: mossback (lofted body, shoulder
  hump, jointed legs with toes, sculpted skull/brow/eyes/jaw/mouth/ears/horns,
  overlapping shell plates, mushroom/vine growths, tail; shader walk/graze/ear/tail
  rig), grazers (chest/haunch, jointed legs + hooves, muzzle/jaw/eyes/ears, gait and
  graze rigs, larger bodies), sky ray (8-point elliptical body, closed cambered
  wings with spar + finger ribs + scalloped membrane, eyes/mouth/gills/cephalic
  lobes, ribbon tendrils, belly markings; world-anchored approachable circuits), plus
  upgraded fish and skimmers.
- **Flora rebuilt:** branched multi-pad parasol canopies with limb scaffold and
  teardrop lanterns; true wide planar riff-fan tree with 3D ribs/trusses; visible
  spiral fiddlehead croziers with leaflet fronds; geometry-led groundcover clumps
  (no slab cards); three sculpted rock variants; 2048px atlas with finer ink and
  richer gouache passes.
- **Props rebuilt:** lofted gull-wing scout with camber/thickness, ribs, flaps and
  feather winglets; recessed central ringed drive + two smaller flared outboard
  bells; framed teardrop canopy with pilot silhouette; strapped cargo, tarp,
  lantern, antenna; soft volumetric beacon shaft; more joinery/masonry/railings/
  cloth/lanterns on pavilion, twin-rib bridge and observatory; authored crag caps
  on spire/massif landmarks (mesa overlay removed after reading as floating slabs).
- **Integration fixes found during merge testing:**
  - `ribbon3` in `creature-models.js` passed raw vertex index as `aFlex` (max 23
    instead of 0..1), making the ray flex shader blow vertices into screen-filling
    polygons. Fixed to normalized row parameter (and clamped in `tagGeo`).
  - Ecosystem gouache shader now uses a solid fragment variant for root/rock
    meshes instead of atlas alpha testing; overhead root gates were retired because
    the combined rib/ink/vine assembly read as dotted orbital arcs from the lane.
  - `1 LIGHTS` chip pluralised to `1 Light`.
- **QA on merged build:** smoke 0 errors; meta/controls/onboarding/world/explore
  green; `test-models` 1950/1950; `test-props` green; screenshot sweep + storm/night
  /mobile verified with zero console errors.

Remaining honest gap to 9.5–10 in model craft: creatures are now real articulated
models but still stylized-mid-poly rather than hand-drawn close-up art; grazer/ray
close-ups and animated gag clips should get another art pass, landmarks still sit
between heightfield and authored rock, and photo mode still needs a free-camera /
creature focus mode for unframed inspection.

## Independent re-score — v0.42.0 (same four judges)

| Judge | Audit | v0.42.0 | Δ | Report |
|---|---:|---:|---:|---|
| 1 — hero props, ship, structures | 4.9 | **6.4** | +1.5 | [rescore-1-hero-props.md](rescore-1-hero-props.md) |
| 2 — creature anatomy, animation, staging | 5.1 | **7.3** | +2.2 | [rescore-2-creatures.md](rescore-2-creatures.md) |
| 3 — flora, ecology forms, rock language | 3.5 | **4.8** | +1.3 | [rescore-3-flora.md](rescore-3-flora.md) |
| 4 — pipeline, pop/LOD, technical craft | 4.7 | **7.5** | +2.8 | [rescore-4-tech.md](rescore-4-tech.md) |
| **Combined** | **4.55** | **6.5** | **+1.95** | |

All four independently verified the reported bug is gone: `fauna:mossbacks`
keeps constant authored scale (1.395–1.416) and stays visible at 40u, 20u, 10u
and 6u; the colossus is now a towering, jointed, shell-plated animal. They also
credited the rebuilt scout (gold-cowled engines, layered wings/canopy), the
approachable cambered sky ray, the branching parasol/riff fan, slat-deck bridge,
volumetric beacon and geometry-led groundcover.

Top remaining gaps they named:
- **Surface paint / UV discipline:** models are still clean flat-shaded low-poly
  at close range; grazer flank shows a dark atlas/UV patch; colossus neck UV
  smears at 10u.
- **Photo inspect / camera clearance:** photo mode still orbits the ship only
  (cannot frame a 20u mossback whole), low-bank camera can clip terrain, and
  rays can still photobomb hero structures (addressed by 0.42.1 clearance).
- **Landmark crags** read as floating origami prisms (disabled in 0.42.1 until
  a ground-integrated rock pass).
- **Budget:** scene grew to ~370–410k tris / 87–114 draws on M1 at 60fps;
  mid/low mobile budget needs LODs and a real device pass.
- **Remaining model craft:** neck/shell plate finish, ray face/gills readable
  from below, small-fauna close-ups, hull paint wear.

### v0.42.1 follow-up

- Landmark crag overlays disabled (keeps module/API for a future grounded pass).
- Sky rays keep a 13.5u camera-clearance bubble so close passes stay dramatic
  without covering the lens or hero structures.
- Verified: smoke 0 errors, test-models 1950/1950, test-props, onboarding, meta,
  gameplay-fixes, first-minute, screenshot sweep with zero console errors.
