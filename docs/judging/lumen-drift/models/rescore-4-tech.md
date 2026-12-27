# Lumen Drift — Judge 4 MODEL RE-SCORE (v0.42.0): technical craft, staging, pop/LOD

**Judge:** 4 · **Round:** model overhaul re-score · **Date:** 2026-12-27 · **Live:** https://apps.ruivo.dev/lumen-drift/ (`VERSION = "0.42.0"`, cache-busted `?cb=r42m1`, `?debug=1&stats=1`)
**Repo:** `/Users/ruivo/.t3/worktrees/repo/t3-a9918645-a64ea49d4a4d4561/apps/lumen-drift/` — new `creature-models.js` (1468 L), `landmarks.js` (685 L); `fauna.js` 1846 L, `structures.js` 2556 L
**Runtime:** Playwright Chromium 159 headless, ANGLE Metal (Apple M1), 1440×900 @dpr1, hardware GPU, `resetScaler()` before each close-up so shots are PR 1.0
**Method constraints:** ~6-minute box — teleport + photo-mode close-ups for mossback, grazer, ray, ship, beacon, bridge, ruins; no fresh flight loop, no mobile pass, no automated orbit-clearance retest. Statements below are limited to what was captured/inspected.
**Screenshots (prefix `rescore4-model-`, in `docs/judging/lumen-drift/models/`):**
`rescore4-model-01-title.png`, `-02-colossus-10u.png`, `-02-colossus-20u.png`, `-02-colossus-40u.png`, `-03-colossus-40u-photo.png`, `-05-creature-photo.png`, `-07-ray-photo.png`, `-09-ship-macro-side.png`, `-10-beacon.png`, `-10-bridge.png`, `-10-ruins.png` (plus `-04-creature-close`, `-06-ray-chase`, `-08-ship-macro-rear`, `-02-colossus-*`).

---

## 1. Mossback constant-scale verification (the user-reported regression)

Live read of `fauna:mossbacks` instance matrices (`instanceMatrix` translation + column-0 length) after `__lumenDebug.teleport(col.x+5, col.z+D, facing, 6.5)`:

| Teleport distance | Mesh | Instances alive | Nearest colossus distance | Matrix scale | Result |
|---|---|---|---|---|---|
| 40 u | `fauna:mossbacks` | 2 | 40.3 u | **1.395** | full size |
| 20 u | `fauna:mossbacks` | 2 | 20.7 u | **1.395** | full size |
| 10 u | `fauna:mossbacks` | 2 | 11.4 u | **1.395** | full size, not culled |

- v0.41.1 baseline for comparison: 1.046 @70 u → 0.587 @19.7 u → **0 instances** at 17.6 / 15 / 10 u.
- Source confirms: `fauna.js:1157-1160` "rendered scale is ALWAYS the authored g.scale (no distance shrink or cull)"; `updateColossus` (`fauna.js` ~1659-1700) `var s = g.scale; dummy.scale.set(s, s, s);`; anchor window `COLOSSUS_WINDOW = 132`, `COLOSSUS_CAP = 3`, authored `scale = 1.24 + rng()*0.20`, glade placement 0.80–0.95 corridor half-width with 4-pad ground sampling.
- **Verdict: FIXED and measured.** The animal now grows on screen as you approach and fills the frame at 10 u (`rescore4-model-02-colossus-10u.png`, `-03-colossus-40u-photo.png`).

---

## 2. Before → after score table (same 10 areas / names as the audit)

| # | Area | v0.41.1 audit | v0.42.0 | One-line evidence |
|---|---|---|---|---|
| 1 | Player scout ship model & material craft | 5.5 | **8.0** | Layered feather-like wing panels, three gold-cowled engine pods with glowing cores (blue ring + spinner), canopy dome, antenna, hull banding and struts (`rescore4-model-05`, `-09-ship-macro-side`, `-07-ray-photo`); still cream "paper kit", a bit noisy/overlapping strakes, no ink/paint noise |
| 2 | Terrestrial megafauna (mossback colossus, reed grazers) | 4.0 | **7.5** | Colossus now ~13–16 u tall with sculpted skull/beak/horns, moss-banded neck, shoulder mass, jointed legs with 3-toed feet, plate shell (`-03-colossus-40u-photo`, `-01-title`, `-02-colossus-10u`); grazer has horn/leaf ears and jointed legs with hooves (`-05`). Deductions: **dark square atlas patch on grazer flank** (`-05` left), stilt-like grazer legs with abrupt joints, colossus neck is a large smooth tube smeared with low-res texture at 10 u and fills/occludes the camera, gait not verifiable from stills |
| 3 | Sky megafauna (dust-drifter sky rays) | 4.5 | **8.0** | Ray is now a genuine manta: cambered closed wings with layered feather tips, cephalic fins, face, gills/belly layering, curling tendrils (`-07-ray-photo`, 753 verts vs 189); anchored low (observed at y = 13.1 near ship) so close passes happen; no overhead black square seen. Deductions: wing panels still read as notched flat card, paint contrast low |
| 4 | Small fauna (fish, skimmers, jellies, fireflies) | 4.5 | **6.5** | Budget re-invested: fish 70 verts (was 35), skimmers 98 (was 91); skimmers still read as dark bowties from below in `-05`/`-07`; no dedicated fish/jelly close-up captured this pass |
| 5 | Hero flora geometry (parasols, riff fans, fiddleheads, set pieces) | 5.0 | **7.0** | Spray/ribbed fans and leafy crowns now geometry-led (large white ribbed fan in `-10-beacon`, palm-like sprays, mushroom clusters in `-05`, new plant forms in title); atlas-driven. Not re-verified: parasol dome/gills and fiddlehead croziers up close |
| 6 | Groundcover, reeds, lilies, rocks & botanical density | 5.5 | **7.0** | Tufts, pebble stacks (white stone piles in `-09`), diverse rosettes, curved white blades; confetti dots still speckle the turf, some flat card clusters remain; eco tris 184.6 k (was 91.3 k), 1122 inst / 28 draws |
| 7 | Structures (beacon, pavilion, bridge, ruins/observatory) | 5.0 | **7.5** | Beacon is a ringed/carved totem with petal crown, flowing ribbon streamers and volumetric beam (`-10-beacon`); bridge has a railed deck, hangers and thick tapering ribs (`-10-bridge`); ruins now sit on a carved mesa with root arcs instead of grey ribbons across the sky (`-10-ruins`); mesa base is still a plain grey dome |
| 8 | Landmark peaks / terrain rock forms & terrain-as-model | 6.0 | **7.0** | Authored landmark crags now land in every vista: golden faceted crystal-spire cluster (`-10-beacon`, `-05`, `-07`) and pale stacked towers (`-10-bridge`), give real skyline identity and the title composition; but they are flat-faceted origami slabs with zero strata/ink/paint variation, reading as low-poly crystals; terrain/peaks unchanged |
| 9 | Scale, staging & pop behavior | 2.5 | **8.5** | Constant 1.395 scale at 40/20/10 u, 2 instances alive at all times, 132 u window; title frames the colossus; rays now approachable and low; overhead ray artifact not re-seen. Residual: at 10 u the colossus neck/legs crowd and occlude the ship/camera (no push-out observed); boot PR 0.62 and PR 0.60 after teleports (scaler still punishes hitches); wall toast fires on teleports |
| 10 | Overall model craft vs Scavengers Reign | 4.5 | **7.5** | Moved from "primitives + vertex paint" to authored low-poly creatures with skulls/jaws/eyes, jointed limbs, layered wings, atlas materials and landmark silhouettes; still short of hand-drawn ink/paint texture: smooth plastic necks, UV smear, faceted un-inked crags, flat card wings |
| | **Overall** | **4.7** | **7.5** | +2.8, the largest single improvement of any round so far |

---

## 3. What genuinely improved (cite screenshots)

1. **Mossback is now a real megafauna and it stays huge.** `rescore4-model-03-colossus-40u-photo.png`: towering long-neck with horned/beaked skull, moss band along neck, shoulder bulge, shell dome + growths; fills ~70 % of frame height and dwarfs the rebuilt scout. `-02-colossus-10u.png`: at 10.7 u the animal is intact — three-toed feet, haunch, shell — no shrink, no cull; HUD stats there read **60 fps / 16.7 ms, 392 k tris, 88 draws, PR 1.00**. `-01-title.png` now uses the colossus as title hero.
2. **Scout is a crafted object.** `-05-creature-photo.png` rear + `-09-ship-macro-side.png` side: feather-panel wings with gold accents, ringed engine cowls with glowing cyan cores + central spinner, ribbed canopy, antenna, strake work. No longer the flat plank + three discs.
3. **Sky ray has anatomy.** `-07-ray-photo.png`: a close pass (ray anchored at y = 13 u) shows cambered closed wings with layered finger tips, cephalic fins, belly/gill bands, and curling tendrils; no dark slab or black square overhead.
4. **Beacon & bridge are designed landmarks.** `-10-beacon.png`: carved totem with collars, petal crown, emissive core, ribbon streamers and a vertical light beam; `-10-bridge.png`: deck with posts/rails, hanger cables, tapered arch ribs and abutments, flocking skimmers, white glowing fan plant.
5. **Ruins no longer deface the sky.** `-10-ruins.png`: root/rib basket on a mesa with an observatory arch; the lane is clear.
6. **Grazer silhouette rebuilt.** `-05-creature-photo.png` left: horned antelope-like grazer with leaf ears, shoulder and haunch masses, knee joints and dark hooves (was a pale tube-neck with stick legs).
7. **Small fixes landed:** HUD chip reads **"1 LIGHT"** / "1 SEEN" (pluralisation fixed, visible in every gameplay shot); field-note toast works (`Field note · +2 …` in `-10-bridge`); solid-mesh atlas sampling is visible on creatures/plants.

---

## 4. Top remaining gaps (priority order)

1. **Budget tripled without proof on mobile.** Scene 410 k tris / 122 draws at spawn (was 244.7 k / 117): ecosystem 184.6 k (was 91.3 k), structures 62.0 k (was 31.6 k), fauna 34.6 k (was 18.3 k), landmark/new static 33.8 k + 2.9 k, terrain 80 k. On M1 high tier it holds 60 fps at 371–412 k tris / 87–114 draws (`-02-colossus-10u`, `-10-bridge`), but the documented high-tier budget is 180 k tris and mid-tier 130 k; mid tier will drop caps and thin the new flora, and low-end phones are untested. → Add far-instance LODs (drop hero blade sub-parts / fan segments beyond 70 u, collapse groundcover to 2-tri cards), publish new budgets, and run a mobile dpr-3 + low-tier pass before calling it safe.
2. **Boot/warp softness (unchanged).** `?debug=1&stats=1` at start: **pixel ratio 0.62**, 60 fps; teleports drop it to 0.60 and it needs `resetScaler()` to recover. The startup-hitch scaler clamp from v0.41.0/0.41.1 is still there. → `compileAsync`/warm-up frame behind veil + 2 s scaler grace; never start below 1.0.
3. **Close-range megafauna framing.** At 10 u the neck tube fills the centre and the animal is cut by the camera; the neck texture is visibly smeared/stretched at this range (`-02-colossus-10u`). → camera/creature capsule push-out (chase + `photo.js applyOrbit` ground clamp), better neck UV density, mesh-shear/vertex-colour banding instead of stretched atlas on the neck.
4. **Grazer atlas artifact + legs.** Dark square patch on the flank in `-05-creature-photo.png` (likely a UV rect sampling outside its atlas cell or a bad paint island); legs are thin stilts with abrupt knee blocks and oversized hooves. → fix the UV rect/padding, thicken upper leg (r 0.085 → 0.11), add tapered cannon bone and blend the haunch into the thigh.
5. **Landmark crags read as origami crystals, not rock.** Golden faceted slabs (`-10-beacon`, `-10-bridge`, `-05`, `-07`) and white stacked towers have large flat planes, hard straight edges, uniform fills and no strata, moss, lichen or ink contour. → vertex-colour strata bands + noise, 0.04 u ink-rim shell, asymmetric broken shoulders, talus at base, 2–3 extra subdivision steps at the silhouette, moss cap on upward faces.
6. **Hero flora parity not yet verified and partly still flat.** White fan in `-10-beacon` is big and readable but blades read as flat strips; parasol dome/gills/rolled rim and fiddlehead crozier close-ups were not captured this pass — require a photo-mode proof pass for `heroes.js` parasol, `flora.js` riff/fiddle, `ecosystem.js` fan/arches.
7. **Small fauna still thin.** Skimmers are dark bowties from below in `-05`/`-07`; fish/jelly close-ups unverified; raise bird wing camber/tail fan/body volume and add a larger flock hero near the first shrine.
8. **Residual staging bugs.** `Canyon wall · ease back toward the river` still fires immediately on teleports/near-wall spawns (`-10-ruins`); ruins mesa base is an untextured grey balloon; ray wings keep hard notch gaps between panels; no shadows/contact darkening under megafauna -> add a soft elliptical ground-shadow decal (vertex-alpha quad) for colossus/grazer/ray ceiling pass.

---

## 5. Original P0 / unchanged items

| Item | Status v0.42.0 | Evidence |
|---|---|---|
| Mossback shrink + cull at 18 u | **FIXED** | scale 1.395 at 40.3 / 20.7 / 11.4 u, count = 2 every time; `-02-colossus-10u`, `-03-colossus-40u-photo` |
| Sector-boundary pop (95 u keep band) | **FIXED in source** | `COLOSSUS_WINDOW = 132`, `colossusCache` per sector, 2–3 instances held; observed 2 at all three stations |
| Overhead ray dark slab + black-square spark | **Not re-observed** (not exhaustively retested) | ray seen low at y = 13.1 in `-07-ray-photo`; underside now layered belly paint |
| Photo-mode orbit clipping through terrain (`photo.js applyOrbit`) | **Unverified this pass** | not re-tested against a wall-adjacent teleport; `-03-colossus-40u-photo` and `-09` framed cleanly, but no ground-clamp check was run — keep as open until asserted |
| Scaler clamps boot/warp to PR 0.60–0.62 | **STILL OPEN** (unchanged) | `STATS0` at t≈1 s: pixel ratio 0.62, 60 fps; after teleports 0.60 until `resetScaler()` |
| "1 LIGHTS" HUD chip label | **FIXED** | now `1 LIGHT` / `1 SEEN`; live chip texts `["Light","Seen"]` |
| "Canyon wall" warning on start/teleport | **STILL PRESENT** | toast visible in `-10-ruins`, `-10-bridge` teleports |
| HUD debug overlay visible in close-ups | debug-only (`?stats=1`) | — |

---

## 6. Bottom line

v0.42.0 is a real model overhaul, not a bump: the mossback regression is fixed and measured, the creature/scout/structure/landmark families are recognisably authored and hold up in photo-mode close-ups, and steady-state frame time stayed at 60 fps / 16.7 ms on M1. Moving the rubric from 4.7 → **7.5** is earned. The next 1.5–2 points are not more polygons — they are **texture/UV discipline** (grazer atlas block, neck smear), **painted rock rendering for the new crags** (strata + ink, stop the origami look), **camera clearance at creature range**, **small-fauna body volumes**, and **proving the tripled triangle budget on mobile + ending the boot-time resolution clamp**.
