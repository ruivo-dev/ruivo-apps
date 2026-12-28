# Blood Summit Rush — Game Director / Environment Art Director Review

Judge run: commit `441c649` (main), local `dist/` from `bash scripts/build.sh`, Chromium via Playwright (`--use-angle=metal --ignore-gpu-blocklist`), desktop 1280×720 + mobile 390×844@2x + landscape 844×390. Screenshots and logs: `qa-shots/judge/` (capture harness `qa-shots/judge/capture.mjs`, measurements `measure.mjs`, `diag.mjs`, `ringpulse.mjs`). Review-only: no app source edited.

**Note on timing:** the ring look-ahead / zoom-pulse camera lock measured below was removed and shipped on main in `15d844f` *after* these captures. Numbers for it are from `441c649`; re-run the measurement to confirm the fix (see §3).

---

## 1. What the player actually sees (evidence)

| Shot | What it shows |
| --- | --- |
| `desktop-peak-start.png`, `desktop-peak-mid1300.png`, `desktop-peak-high.png` | One smooth V-trough from start to finish. Same silhouette at 100 m, 1.4 km, 3.4 km. Snow with large soft brown smudges. Black cone pylons with orange tips line the line. |
| `desktop-peak-landmark-approach.png`, `desktop-peak-landmark-near.png` | "Mirror Tarn" is a flat translucent blue ellipse with a hard edge, stuck on the snow; a white ribbon (waterfall) floats over the left wall; a cluster of dark faceted shapes hangs mid-air on the left. |
| `desktop-needle-mid2400.png`, `desktop-needle-high.png` | Same trough, slightly bluer snow. Dark clusters at top-right are `#buildBirds` flocks reading as floating boulders. |
| `desktop-redhorn-mid1300.png`, `desktop-redhorn-landmark-approach.png`, `desktop-redhorn-high.png` | Rust-brown leather-textured floor, snow only as soft white streaks; tiny cone trees in one streak; black blobs in the sky. |
| `desktop-glassfall-mid1300.png`, `-high.png`, `-landmark-near.png` | The best-composed map: real skyline depth, river + road ribbons, lamps. But towers are flat dark boxes with a noisy window texture, and giant flat pink/cyan quads ("glass shards") float at camera height. |
| `desktop-glacier-mid1300.png`, `-high.png`, `-landmark-near.png` | Washed-out monochrome ice-blue trough; many identical cone "ice spikes"; the Blue Bore portal is the one landmark that reads. Floating cubes in the sky. |
| `desktop-outro-finish-peak.png` | The forest runout is the best-looking frame in the whole game — and only exists in the last few hundred metres. |
| `desktop-outro-finish-glassfall.png` | Finish plaza: a giant flat magenta blob draped over / clipping the ground. |
| `desktop-race-redhorn-start.png`, `desktop-race-glassfall-start.png`, `mobile-race-glassfall.png` | Every rival tag is printed twice ("RIVET RIVET", "KESTREL KESTREL"…). Race chip overlaps the wordmark on mobile. A rival rotor blade fills the screen at start. |
| `landscape-peak-mid.png` | Landscape HUD: hint pill, AVALANCHE/FLOW SURGE/RING LINE bars and the flyer all overlap in the centre. |
| `mobile-peak-start.png`, `mobile-peak-mid.png`, `mobile-redhorn-mid.png` | Portrait HUD fits, touch deck fits; flyer is small, huge dead snow in the middle, hint pill sits on top of the next ring. |

Budgets observed (`capture-log.txt`): desktop 176–294 calls, 302k–606k tris, 60 fps at 1152×648 (quality 0.90) then 1280×720; Glassfall race start 568 calls. Mobile Peak: 227 calls, 521k tris, canvas 780×1688, **51 fps**. Sim 28–96 µs/tick.

---

## 2. Why the terrain & environment read as "could be a lot better"

1. **The landform is literally a parabola.** `src/main.blood:115-124` `terrain_y` = `base_y(z) + ±16 m sin + ±10 m sin + (0.00048 + 0.00018·ridge)·d² + (0.055+0.045·ridge)·d + ridge sines (±55 m, ±22 m)`, where `d = |x − center_x_calc(z)|`. `center_x_calc` (`src/main.blood:104-108`) wanders only ±122 m over wavelengths of 4.8 km and 2.0 km. So the course is a 2-D extruded gutter: identical cross-section everywhere, no bowls, no spurs projecting into the flight line, no side gullies, no headwalls, no sub-peaks, no saddle or runout until the very end. A shipped SSX slope has *acts*: a drop-in headwall, a narrow chute, a bowl, a ridge run, a valley floor — each with its own silhouette. Ours has one.
2. **Mesh resolution and colour grid are coarse.** `render/world.js:900-971` `#buildTerrain`: 190×540 segments over 3800×9780 m = **20 m × 18 m cells**, 205k tris. Snow/rock/strata are written per *vertex* from `slopeAt`, `fbm`, `strata = sin(h·0.045…)`, so every rock/snow boundary is a 20 m-wide linear gradient. That is exactly what the brown "dirty snow" blotches are.
3. **The material fights it.** `render/world.js:267-420` `makeTerrainMaterial`: `rockAmt` is driven by `1 − faceUp + grain·0.16` and `colRock` from vertex luminance; rock tint gets a `0.80 + big·0.35` albedo multiplier and strata tint `(0.94, 0.90, 0.84)`. Result: rock is a semi-transparent brown stain blended into white snow, never a crisp outcrop with a snow lip above it and shadowed strata below it. Snow itself is a single flat texture (`triDetail(uSnow, …, 0.14) * 1.05`) with no sastrugi, ridges or sparkle.
4. **No altitude scale cues.** snowline 1200 / treeline 1060 vs `base_y(0) = 1500`, so from z = 0 to ≈ z −5000 the height is above the snowline: the first 5–6 km are pure snow field (no trees, no rock faces except smudges). Trees only exist in the last 1–2 km and only in a thin valley patch (`#plantSpecies` rejects `h > treeline`). The forest runout frame proves how much life trees add — and the player only sees it in the finish orbit.
5. **The prop kit is the same on every map and reads as placeholder.** `#buildObstacles` pillars are dark tapered cones with a glowing orange tip and band (looks like traffic cones / wizard hats), repeated every 100–300 m. `#buildArches` are smooth lumpy black tubes. `#buildIceShards` in Glassfall are untextured flat quads. `#buildBirds` are 3 m opaque dark triangles placed 130–350 m up, reading as floating rocks. Waterfalls are flat ribbons hovering off the wall. None of it is grounded with grime, snow caps or contact occlusion.
6. **Landmarks don't carry the horizon.** Only one landmark per 6–8 km run; until you are inside it the horizon is empty valley. Mirror Tarn (`#landmarkIceLake`, `world.js:2533`) samples `Math.max(level, heightAt+1.5)` on a single ring of vertices so it bridges the basin as a flat disc with a crisp rim. Glassfall's finish plaza is the same failure in magenta.
7. **Sky/atmosphere is invisible from inside the trough.** `render/sky.js` has a gradient dome, two cloud layers and puffs, but the visible sky is a 15° slot: all we ever see is a clean purple→orange gradient. Fog is linear `fogNear 1000 / fogFar 6400` (`THEME_SKY`, sky.js:46-48) — too far to produce in-valley aerial perspective; there is no height fog, no sun-side scattering, no visible sun disc until the finish orbit, no cloud deck at ridge height. Lighting is one backlit directional + hemi; shadows on terrain are vertex-baked (`#buildTerrain` step-march, 240 steps, coarse grid); props/flyer cast no real shadow.
8. **Palette per map isn't pushed.** All three themes are the same hue family (sunset purple→orange) with a tint swap; Glacier is one flat pale blue with no deep blue ice or dark water/rock contrast; Redhorn is one flat brown; Needle vs Peak are indistinguishable in stills.

**What SSX-caliber does at our budget:** sculpted terrain with readable ridge lines, cliff bands and gullies; snow that follows slope + aspect + wind (crisp lips, blue shadowed faces, white sunlit faces, exposed strata on steep faces only); a clear hero landmark on the horizon from km 1; 3–4 depth layers (near snow details, mid gates/rocks, far sub-peaks, sky/cloud deck); a strong per-map lighting key; trees and rock fields that thin with altitude; atmospheric perspective. None of this needs more than ~100–150k extra terrain tris + shader math — we have headroom (sim 0.03–0.09 ms, 60 fps at 0.9 res, 176–294 calls).

---

## 3. Camera / feel / ring lock (measured)

On `441c649`, `render/scene.js` `updateCamera`:
- **Look-ahead toward next ring** (lines 670-684, 718-720): `ringW = 0.2·(1 − d/560)`, `_camTarget.lerp(_ringCenter, ringW)`. With an autopilot steering run on The Peak, **camera yaw sat 7–9° off the flight heading whenever the next ring was 12–14° off-axis at 150–260 m** (`autopilot-trace.json`, worst −9.0° at ring bearing −13.2°). Formula peak ≈ 13–16° for a 30–45° bearing inside 100 m. Because it is in *look-at target* space and smoothed at 8.5/s, it reads as the camera swivelling to face the ring, not the player.
- **Ring zoom pulse** (`triggerCue`, scene.js:497-500; `fovTarget` line 686): each ring adds `zoomPulse = 1` → −3.6° FOV recovering at 3.2/s plus a +1.4° FOV punch; measured FOV 67.25 → 65.82 → recovering over ~0.4 s after a ring pass (`ringpulse.mjs`). Combined with radial speed lines this is a per-ring camera "snap".
- Both have since been removed on main (`15d844f`). **Verify:** re-run the `diag.mjs` trace — expect |camYaw − playerYaw| ≤ ~1.5° while the next ring is within 250 m and no FOV dip after ring passes. Keep the look-ahead as an opt-in accessibility/assist setting if wanted, not default.
- Remaining camera issues: portrait framing leaves the flyer small with half the screen empty snow (`mobile-peak-mid.png`); race start puts the player behind/below rivals with a rotor blade filling the frame (`desktop-race-redhorn-mid.png`); camera terrain push-up `heightAt + 3.2` can pop against walls.

---

## 4. Scorecard

| Category | Score | Evidence |
| --- | --- | --- |
| Terrain | **2.5 / 10** | One parabolic trough at every z (`main.blood:115-124`); 20 m vertex paint → brown smudges; no ridges/gullies/bowls; Redhorn brown floor, Glacier monochrome cone field. |
| Environment / Scenery | **3 / 10** | Glassfall skyline is composed (≈5.5) but other maps: cone-tip pylons, lumpy black arches, floating ribbons, dark bird "boulders", pink confetti shards, flat tarn disc, magenta finish blob. Finish forest runout is the only rich frame. |
| Skies / Atmosphere / Lighting | **3 / 10** | Sky slot reads as a flat 2-colour gradient; no cloud structure, sun disc, height fog or aerial perspective in-run; uniform backlit light, baked vertex shadows only; all themes share one sunset family. |
| Models / Characters | **4 / 10** | Flyer and rivals read (membranes, palettes, 5 shapes) but chunky low-poly; obstacles/arches/rings are the weakest art in the game. |
| Camera / Feel | **5.5 / 10** (4.5 before `15d844f`) | Smooth chase, FOV speed stretch, launch/crash/finish moves good; ring look-ahead + zoom pulse felt intrusive (now removed); portrait framing and race-start occlusion weak. |
| HUD / Menu / UI | **7 / 10** | Menu, pause, settings, summary are genuinely strong and cohesive; duplicate rival tags, mobile race chip over wordmark, landscape centre-HUD pile-up, hint pill covering rings. |
| Audio | **5 / 10** (not auditioned) | Headless capture cannot judge sound; code: synthesized wind bed, chimes, crash/finish stings, no music. Treat as provisional. |
| Performance / Mobile | **6.5 / 10** | 60 fps desktop at 0.9→1.0 res; mobile portrait 51 fps at full 780×1688, 521k tris, 227 calls; race Glassfall 568 calls; big CPU headroom (sim ≤0.1 ms). |

**Overall: ≈ 3.5 / 10.** vs SSX 3 (9+): not in the same conversation on terrain/environment; flight feel + menu/presentation are the parts that hold up. vs original Summit Rush: presentation (menu, models, HUD, cinematics) is clearly ahead; the *world* is only marginally ahead — nicer materials and a real forest at the bottom, but still one extruded valley with a prop kit.

---

## 5. Top-10 defects (ranked by player-visible impact)

### Terrain / environment
1. **Single parabolic valley, no geomorphology** — evidence `src/main.blood:104-124`, `desktop-*-mid1300.png` all identical silhouettes. Fix: rewrite `terrain_y` + `center_x_calc` with (a) ridged multi-sine walls keyed to `ridge/spur/phase`, (b) 3–4 valley "acts" along z using `bend/twist/width/lift`, (c) real centerline swing (±350–500 m over 1.5–2 km), (d) a headwall drop at start and bowl at runout. All ring/obstacle/landmark Y already derive from `terrain_y`, so gameplay stays consistent; update `render/world.js` `#buildTerrain` AABB and biome thresholds. Effort: L (Blood + render + QA). Impact: **transformative**.
2. **Snow/rock material reads as dirty smudges** — `render/world.js:267-420` `makeTerrainMaterial`, `#buildTerrain` palette. Fix: per-pixel mask from world normal + curvature + 2-octave triplanar noise; rock only where slope > ~0.55 or curvature < 0 (convex lips) with a hard-ish smoothstep; bright snow lip on ridge tops; strata via world-y bands on rock only; snow roughness map / drift normals; neutralise rock tint (`0.80 + big·0.35` is too dark/brown) and drop the `colRock` luminance branch. Effort: M. Impact: **very high**, biggest visual return per hour.
3. **20 m × 18 m terrain grid + no strata geometry** — `#buildTerrain` `segX=190, segZ=540`. Fix: non-uniform grid — 3–5 m cells inside ±220 m of centerline, 15–25 m outside (≈300–380k tris, still under budget), plus instanced cliff-band meshes (layered, snow-capped) along steep walls via `#buildCliffs` to break the smooth parabola. Effort: M. Impact: high.
4. **Placeholder prop kit & floating clutter** — `#buildObstacles` (orange-tip cones), `#buildArches` (black tubes), `#buildIceShards` (flat quads), `#buildWaterfalls` (ribbons), `#buildBirds` (dark triangles at +130–350 m read as floating boulders), `#placeRocks` slabs. Fix: theme-specific grounded obstacle kit (strata spire w/ snow cap, dead pine snag, glacier serac, city crane/pylon) with base contact shadow; arch → ribbed strata with snow ledge; remove/downsize bird flocks to near-valley small silhouettes; drape waterfalls on wall height with mist; regenerate ice shards as faceted 3D prisms. Effort: M-L. Impact: high.
5. **Landmarks and finish plaza are glued decals** — `#landmarkIceLake` (`world.js:2533`) flat disc; `desktop-outro-finish-glassfall.png` magenta polygon. Fix: tarn as recessed basin (carve via `terrain_y` or build rim), fresnel sky reflection + depth gradient + ice edge foam; rebuild finish plaza from terrain-sampled grid like the lake disc, or delete; make each landmark a multi-ring moment with a visible horizon beacon (spire/light column) from ≥2 km. Effort: M. Impact: high.
6. **Sky & atmosphere invisible in-run** — `render/sky.js` cloud layers / `THEME_SKY` fog. Fix: cloud deck at ridge height with FBM shader + sun-side rim, per-map key art (alpine golden-hour crepuscular rays; Redhorn dust haze; Glacier low sun + ice glitter + deep blue zenith; Glassfall violet smog + lit cloud bellies), replace linear fog with height-aware exponential + sun-tinted in-scatter, visible sun glow; per-map grade in `postfx`/`gradePass`. Effort: M. Impact: high.
7. **Flat lighting / no contact shadows** — `#buildTerrain` baked sun march only; props unshadowed. Fix: tune `THEME_SKY` sun:hemi ratio (~3:1), snow albedo near white with blue fill, enable a tight shadow cascade or baked high-res AO for props/flyer, add snow-glint specular/bloom. Effort: S-M (tuning) / M (shadows). Impact: high.

### Everything else
8. **Duplicate rival name tags + mobile race chip overlap + hint pill covering rings** — `main.js:787-840` `setupRivalTags`/tag update, `index.html:32-35` `#race-strip`, `styles.css:289-294, 379-382, 577-579`. Evidence `desktop-race-redhorn-start.png`, `mobile-race-glassfall.png`, `landscape-peak-mid.png`. Fix: dedupe tags, clamp to viewport, move race strip below header on <480 px, hide hint after first input/ring, reflow landscape centre HUD. Effort: **S (<1h)**. Impact: medium-high.
9. **Mobile/portrait framing & race-start occlusion** — `render/scene.js` `updateCamera` (`aspectDolly`, `dist`, `lookAt`), `render/rivals.js`. Portrait: flyer small, dead snow; race start: camera inside rival pack/rotor. Fix: portrait-specific dolly reduction + vertical offset, fade/hide rivals closer than ~6 m to camera, start camera higher for first 1.5 s. Effort: S-M. Impact: medium.
10. **Mobile/perf headroom not used well** — mobile Peak 51 fps at 780×1688, 521k tris; Glassfall race 568 calls. Fix: cap DPR to 1.5 on mobile, start quality ladder at 0.85, corridor LOD (defect 3), instanced/merged city tower tiers with texture atlas, reduce terrain shader cost via defect 2 rewrite. Effort: M. Impact: medium (locks 60 fps and buys budget for art).

**Quick wins (<1h each):** dedupe rival tags; mobile race chip layout; landscape HUD reflow; hide hint on first input; drop `#buildBirds` far-distance flocks or shrink to <1.2 m; retune `makeTerrainMaterial` rock thresholds/tint and snow albedo; per-theme fog/exposure tweak; remove the Glassfall finish decal; add landmark beacon column.
**Deep rework:** defects 1, 2, 3, 4, 6 (geomorphology, terrain shader v5, grid/cliff bands, prop kit re-skin, sky/atmosphere).

---

## 6. Next-round art-direction brief (implementation agents)

**Theme for the round: "Three-act mountains you can read from 2 km away."**

1. **Geomorphology v3 (`src/main.blood` `terrain_y` / `center_x_calc`, mirrored thresholds in `render/world.js`).** Compose landform from: `base_y` grade + ridged multi-sine walls + 3–5 Gaussian spurs/gullies along `center_x(z)` + 3 course acts (headwall drop z∈[0,−600]; chute/bowl z∈[−600,−finish·0.7]; widening runout). Use existing `width/ridge/spur/twist/bend/phase/lift` params so all 7 maps get distinct silhouettes (Needle: narrow jagged chute; Hollow: wide bowl; Redhorn: terraced mesas + spires; Gale: twin ridges; Glassfall: low banks so skyline dominates; Glacier: broad U-valley with seracs). Keep all entity Y on `terrain_y`. *Perf:* still analytic sines; <10 extra flops per query; no change in draw calls.
2. **Terrain shading v5 (`makeTerrainMaterial`, `#buildTerrain`, `textures.js`).** Per-pixel snow/rock: `snow = smoothstep(slope, …) · (1 − convexity) · aspect(wind)`; crisp snow lips above rock; strata on rock faces (world-y bands warped by low-freq noise) + triplanar scanned rock at two scales; snow micro-normal (drift ripples) + sparkle spec; neutral white snow, cool blue ambient. Colour per map from `MAP_VISUALS` palettes. *Perf:* replaces current 2–6 texture fetches with ≤6 taps; skip rock branch where `rockAmt<0.02`.
3. **Sky, fog, light & grade (`render/sky.js` `THEME_SKY`, `createSky`, cloud shader; `render/scene.js` tone/grade).** Cloud deck at ridge height w/ sun rim + underlighting, sun glow disc always in slot, height-exponential fog tinted by sun direction, per-map key art (Alpine golden hour, Redhorn warm dust, Gale storm ceiling, Glacier low polar sun + ice glitter, Glassfall violet smog + magenta cloud bellies), grade split (warm high / teal low). *Perf:* 1 extra fullscreen noise in cloud shader; fog change is free.
4. **Prop kit & landmarks re-skin (`#buildObstacles`, `#buildArches`, `#buildIceShards`, `#placeRocks`, `#buildCliffs`, `#landmark*`).** Grounded theme obstacles, snow-capped strata arch, faceted ice, draped waterfall, tarn basin with fresnel, far-beacon column for every landmark, mid/far secondary ridge silhouettes (`#buildSkyline` ring of 6–10 peaks at 6–10 km) so every horizon has depth. *Perf:* all instanced; budget ≤40 calls for props.
5. **Speed/altitude depth cues (`render/particles.js`, `world.js` `#buildTrees`, `#buildClouds`).** Snow drift + spindrift streaks near ground, cloud wisps passing at ridge height, trees/rock fields extending to treeline proportion, foreground rim-lit outcrops. *Perf:* existing particle pools; no new targets.

**Budgets to hold:** desktop 60 fps at 1280×720 (res ≥1.0), ≤400 calls, ≤650k tris (terrain ≤350k with corridor-dense grid); mobile 60 fps target ≥50 at DPR 1.5, start res 0.85, ≤300 calls. **Verify:** re-run `qa-shots/judge/capture.mjs`, `diag.mjs` (camera offset ≤ ~1.5° post-`15d844f`), `ringpulse.mjs` (no FOV dip on ring), plus `scripts/test-blood-summit.mjs --shots`.
