# Lumen Drift art direction — Gouache Drift, executable edition

Status: judge-overhaul pass · 2026-12-27 · branch `ld/art-render`

This document is the working art bible: real values, real shader rules and
real acceptance checks. Every number here lives in code —
`apps/lumen-drift/art-palette.js` (palette + atmosphere state),
`sky-shader.js`, `terrain-shader.js`, `post.js`, `weather.js`, `app.js`.

The bar is **Scavengers Reign**: hand-drawn ink contours, flat gouache value
planes, a natural earthy palette with deep teal/green shadows, ochre and
terracotta rock, cream warm highlights, and bioluminescent cyan/coral used
only as small living accents. Dense layered botany, ancient ribbed organic
megastructures, quiet wonder — and a UI that reads like a field instrument,
not a SaaS dashboard.

> **One-sentence test.** Squint at a frame: can you count three clear values
> (deep cool shadow, earthy mid, warm cream light) with small cyan/coral
> points of light on top? If it is milky, sepia or pastel, it is off-style.

---

## 1. Value & colour law

- **60 / 30 / 10 per frame.** 60 % mid earthy local colour (ochre, umber,
  terracotta, sage, teal), 30 % deep cool shadow (teal / indigo / violet,
  never grey, never pure black), 10 % warm cream highlight plus tiny cyan /
  coral living lights.
- **Shadows are cool and saturated, lights are warm and pale.** Terrain and
  sky are lit with cool sky fill (`ambient`) plus a warm key (`keyColor`).
  The post grade split-tones shadows toward teal/violet
  (`uShadowTint = (0.80, 0.99, 1.16)`) and highlights toward ochre/cream
  (`uHighTint = (1.10, 1.025, 0.86)`).
- **No pure white, no pure black.** Ink is warm near-black `#1a1418` by day
  (`#070b14` at night). Bloom is reserved for emitters; nothing in the world
  base colour is allowed to cross the bloom threshold (`1.18`).
- **Clip budget.** At noon < **2 %** of pixels may clip any channel above
  `0.98` (current sweep: **0.03 %**). The composite shoulder rolls off above
  `0.66` so the sky/sun cannot white out.

### Season palettes (`art-palette.js` → `SEASON_PALETTES`)

Seasons advance every `PALETTE_STEP = 5` lights or on a bloom; they lerp over
~2 s and tint the whole valley through the shared live colours.

| Season | accent (lumen) | secondary (coral) | orb (warm light) | deep (shadow) | horizon | rock | moss | water / deep |
|---|---|---|---|---|---|---|---|---|
| 0 Sage Morning | `#6fe6d2` | `#f08a6a` | `#ffe7b0` | `#113c44` | `#e7c9a4` | `#a9623c` | `#2e6350` | `#2a8a86` / `#0d4450` |
| 1 Honey Afternoon | `#62e0cf` | `#f08e5e` | `#ffdf9c` | `#143d3f` | `#f0cc98` | `#b3693a` | `#38684a` | `#2f8f86` / `#0f4650` |
| 2 Rose Dusk | `#8ce4dc` | `#f27a72` | `#ffd9ab` | `#221f45` | `#ee9f86` | `#9c5a55` | `#325954` | `#337c8a` / `#122a4c` |
| 3 Mist Teal | `#74ece2` | `#f29a76` | `#ffedc4` | `#0f3a46` | `#d9d2b6` | `#96725a` | `#2c6558` | `#2b8a8a` / `#0c3e4f` |

Each season also carries sky keys (`skyTop`, `skyMid`, `skyHorizon`,
`sunColor`, `cloudLit`, `cloudShade`) which are the day base for the sky,
clouds, fog and post.

**Shared live colours.** `accent`, `secondary`, `orb`, `deep`, `horizon` are
mutated every frame by `updateLivingWorld()` and read by reference in
flora / fauna / structures / ships / gameplay / wind. `horizon` is set to the
current fog colour so every module's distance fog matches the terrain and sky.
`curRock` / `curMoss` drive the terrain material.

### Region signatures (terrain shader, `vRegionW`)

The four regions keep their tint multipliers (`REGION_TINTS`) but each gets a
legible material treatment on top:

| Region | Surface signature |
|---|---|
| **Mossy Valley** (`w.x`) | deeper richer sage moss, extra pale lichen patches, slightly higher moss line, more bioluminescent specks |
| **Crystal Highlands** (`w.y`) | mauve/violet strata lean, sharper facets, sparse violet crystal glints (diamond cells), less moss, rocky peaks |
| **Autumn Grove** (`w.z`) | amber-ochre strata lean, rust/gold grass patches, coral/ochre leaf flecks near camera |
| **Luminous Wetlands** (`w.w`) | cool teal stone lean, deep teal moss, wider dark wet riverbanks and stronger wet sheen |

---

## 2. One lighting state (`art-palette.js` → `createAtmosphere`)

`dayPhase` (0 sunrise, 0.25 noon, 0.5 sunset, 0.75 midnight) × weather
`storm` (0..1) × `flash` (0..1) × `rain` produce one `atmo` state that feeds
the sky, terrain, ship, fog and post every frame. Nothing is "just a tint".

| State | Phase weights | Key light | Ambient (sky fill) | Exposure |
|---|---|---|---|---|
| **Noon** (elev ≈ 1) | day 1, night 0 | warm palette sun × 0.94 from high behind-left | cool `(0.26, 0.35, 0.39)` | 1.04 |
| **Dusk / dawn** (elev 0) | twi 1, night 0.43, day 0.07 | low orange sun `#ff9558` + moon blend | violet `(0.54, 0.39, 0.47)` | ≈ 0.91 |
| **Night** (elev ≤ −0.42) | night 1, day 0 | cool moon key `(0.62, 0.75, 0.93)` × 0.52 | deep indigo `(0.09, 0.18, 0.28)` | 0.73 |
| **Storm** | + storm 1 | key × (1 − 0.52), dimmer & cooler | slate `(0.29, 0.35, 0.39)` × 0.62 | × 0.84 |

- **Sun path:** rises right-front, arcs high behind-left at noon, sets
  left-front so the low sun and warm horizon glow sit in the valley notch
  ahead of the camera. The moon and ringed planet sit ahead (−z) to frame
  the establishing vista and the chase view.
- **Night:** sky `#050b1c → #0b1d36 → #1a3850`, deep indigo/teal shadows,
  cool moon rim on the ship and ridges, saturated cyan river plankton and
  moss specks; stars + milky band + moon + coral second moon + ringed planet.
- **Storm:** sky → slate (`#1f2c36 / #33444e / #55666c`), cloud cover → 100 %,
  rolling dark cloud wall at the horizon, rain curtains + streaks + ground
  splash rings + wet sheen on terrain, ship dimmed cool, sheet lightning
  (deterministic double pulse every ~8.5 s) briefly lifting sky, ground,
  ambient and exposure.
- **Ship re-light:** gouache ship shaders read `uDim` (day white → night
  `(0.30, 0.39, 0.56)` → storm cool grey) and `uRimCol/uRimAmt` (warm day rim
  → cool night rim). `GOUACHE_SUN` and the modules' `setSunView()` receive the
  same world key direction from `atmo.keyDir`.

---

## 3. Sky (`sky-shader.js`)

Layers bottom-to-top, all procedural, no textures:

1. **Gradient:** horizon → mid → top with a faint brush band. Day
   `skyTop ≈ #1b5370`, `skyMid ≈ #4f96a2`, `skyHorizon ≈ #f0cfa4`.
2. **Stars (night only):** two hashed layers in spherical coordinates,
   concentrated along a tilted milky band with fbm nebula glow; twinkle
   without strobing. Visible from `night > 0.45`.
3. **Celestial bodies:** sun disc (soft limb, radius ≈ 1.5–1.9°) with a
   restrained halo (`pow 140 × 0.26 + pow 22 × 0.16 + pow 4 × 0.07`), never a
   whiteout; cratered moon + coral second moon at night; a small ringed
   planet always present (subtle, dimmed by storm). No flat grey/tan discs.
4. **Clouds:** cumulus deck (`fbm4 + fbm2`) projected on a dome
   (`d.xz / (y + 0.3)`), cover 61 % clear → 108 % storm, masked to the lower
   two-thirds of the sky so the horizon is populated. Shading samples the
   density toward the sun and quantises to 3 gouache value planes:
   `cloudShade` (plum/violet by day, indigo at night) → `cloudLit` (cream by
   day, moonlit blue at night, slate in storm). High cirrus veils on a
   stretched fbm layer.
5. **Storm extras:** tall turbulent cloud wall near the horizon; lightning
   sheet tinted cool blue-white weighted by density and `uFlashDir`.
6. **Horizon haze band** blends to `skyHorizon`; pollen motes only by day.
7. **Values stay < 1.0** except a small sun disc — sky never triggers bloom.

Low tier compiles a reduced-octave variant (`createSkyShader({ detail: "low" })`).

---

## 4. Terrain (`terrain-shader.js`)

The vertex shader and heightfield math are **untouched** (must stay identical
to `world.js`: `canyonCenter`, `corridorHalf`, `forkZone`, `terrainHeight`,
`peaksAt`, `regionWeights`). Only the fragment material is rebuilt. All detail
is world-space and fades with camera distance so there is no UV tiling and no
high-frequency shimmer.

Painter passes, in order:

1. **Strata:** `strata = p.y * 0.58 + warp` (warped by two fbm octaves). Each
   stratum picks from ochre / terracotta / umber / pale cream via layer hash;
   region leans applied. Crisp **ink seams** where `fract(strata)` is near 0
   (plus a secondary thinner seam at `1.55×` frequency).
2. **Chiselled facets:** hard-value gouache planes (`vnoise` + quantise).
3. **Erosion ribs:** vertical dark gullies + ochre shoulders on cliffs, two
   scales, driven by slope. No sine mottling.
4. **Lichen patches:** crisp pale sage islands (`smoothstep(0.60, 0.632, …)`)
   scattered on rock.
5. **Moss:** slope-driven (`up` favours moss, steep faces stay rock), crisp
   edge `smoothstep(0, 0.035, mossField)` with an **ink seam** on the
   boundary. Three painted tones (`mossDeep` 0.42/0.54/0.58 of moss + deep,
   `mossMid`, `mossLight` 30 % toward cream/cyan). Patch shapes from fbm3.
6. **Near detail (< ~60 u):** pebble cells, sparse flecks (autumn leaves,
   moss petals, crystal chips), static paper grain. Skipped at distance.
7. **Lighting:** `ambient * (0.55 + 0.45·up) + key * (lit·0.92 + litHigh·0.30)`
   with `lit = smoothstep(-0.08, 0.34, ndl)` — a toon split with a soft
   terminator. Warm top rim on lit ridges.
8. **Wetness:** dark cool riverbanks (`vec3(0.58, 0.68, 0.72) + deep`),
   storm `uWet` sheen + specular glint (`pow 22`), lifted by lightning.
9. **Bioluminescent specks:** ≤ 3 % of cells, in moss only, cyan/coral,
   0.20 day → 1.25 night, fade with distance.
10. **River:** deep teal body (`waterDeep` → `water`), flow bands along z,
    fresnel sky fill, broken shoreline whitewater, storm chop, night
    plankton flow threads. Follows world light (`uAmbient + uSunColor`) so it
    darkens at night and under storm. Never glows white.
11. **Region gates:** subtle accent twin-line + halo; brighter at night.
12. **Collect pulse:** two thin rings (`9 u/s`, 0.42 u wide, fade by 1.25 s)
    tinted accent→warm, max mix 0.55 — a bioluminescent pulse, not a flood.
13. **Aerial perspective:** cool mid haze `uFogMid = fogColor ← skyTop 38 %`
    from `uFogNear = 58` then full fog to `uFogFar = 214`. Fog colour =
    `skyHorizon → skyMid 58 % × 0.90`, i.e. cool and sky-matched so ridges
    read as layered silhouettes, never as a cream band.

**Do not** add sine "mycelium vein" scribbles, smeared low-frequency blotches,
screen-space UV noise, or pure-white river/ripple terms.

---

## 5. Post-processing (`post.js`)

Pipeline (desktop high tier; `?post=off` bypasses):

| Pass | Resolution | Rule |
|---|---|---|
| Scene | full, HalfFloat | renderer linear-output convention (raw values = display) |
| Bright | ½ | soft-knee threshold **1.18**, knee 0.35, clamped to 8.0 |
| Blur A | ½ | separable 5-tap gaussian (tight halo) |
| Copy + Blur B | ¼ | separable gaussian fed by A (wide soft halo) |
| Composite | full | see below |

Composite, in order:

1. **Bloom** = `0.55·tight + 0.45·wide`, multiplied by `uBloom` (0.85 day →
   1.10 night) and warm-tinted `(1.0, 0.95, 0.86)`; added **before** exposure.
   Only emitters (ship cores, orbs, fireflies, bright glints) exceed 1.18.
2. **Exposure** from the atmosphere (`1.04` noon → `0.73` night → storm ×0.84).
3. **Shoulder:** linear below `0.66`, then `min(c, a) + (c−a)/(1 + 2.1(c−a))`
   → nothing clips; whites roll off to cream.
4. **Luminance-edge ink:** 4-tap neighbour gradient (×1.35 px), smoothed
   `smoothstep(0.10, 0.55)`, mixed 16 % toward ink-coloured dark. Subtle
   hand-inked contours on silhouettes; never a poster filter.
5. **Contrast:** 26 % blend toward smoothstep S-curve (deepens shadows,
   keeps highlights).
6. **Split tone:** shadows × `(0.80, 0.99, 1.16)` (60 %), highlights ×
   `(1.10, 1.025, 0.86)` (65 %), plus `+ (0.006, 0.012, 0.018)` in the deepest
   darks so black is inky teal.
7. **Saturation:** `1.07` day → `1.12` night, over the Rec.709 luma.
8. **Paper grain:** two static hash scales (static = no shimmer), 4 %
   strength, stronger in the mids.
9. **Vignette:** `1 − d² · uVignette · 1.55` (`uVignette` 0.52 → 0.66 night).
10. **Boost fringe:** tiny radial chromatic offset only while `uBoost > 0`.

**Never reintroduce** the old `sqrt → smoothstep → d*d` grade: it lifted
midtones into milk and clipped whites. No sRGB encode: the whole game writes
display-referred values by convention.

---

## 6. Weather (`weather.js`)

- **States:** clear (0) → drizzle (gloom 0.22, rain 0.42) → rain (gloom 0.55,
  rain 0.8) → storm (gloom 1.0, rain 1.0). `?weather=` pins a state;
  `setWeather()` snaps for tests. `gloom` is 0..1 and drives the atmosphere.
- **Rain streaks:** one `LineSegments` pool (200 / 340 / 520 by tier),
  wind-slanted, length scales with rain.
- **Rain curtains:** camera-centred shell (r 34–46, h 56) with a shader that
  draws thin falling dashes (240 columns, 30 % alpha) — reads as depth sheets
  behind the near drops; top third fades out so nothing blocks the sky.
- **Splashes:** 28 / 54 / 84 expanding ring points on the terrain around the
  camera (needs `terrainHeight`), rate tied to rain.
- **Sheet lightning:** deterministic schedule per 8.5 s window, double
  exponential pulse capped at 1.0; exposes `flash` (0..1) and `flashDir`.
  Only fires when `gloom > 0.68` (storm). Response is restrained: exposure
  +7 %, ambient +0.6, terrain flash add 0.12–0.26, sky sheet 0.5 — a brief
  cool lift that rim-lights silhouettes, not a white-out.
- The gameplay storm (gusts) lives in `gameplay.js` and is independent.

---

## 7. Ship, FX and camera

### Kite-class skiff (`app.js`)

- **Silhouette first:** twin booms, swept wings, winglets, dorsal fin and the
  warm-ink contour shell (base thickness `0.021 × inkScale`). The ship must
  read with a flat black fill at 160 px.
- **Lived-in kit:** longitudinal hull seams + rivets, dorsal spine ribs,
  strapped ochre cargo crate on the right wing root, rolled tarp on the left
  wing, hanging charm lantern under the left wingtip, small tail pennant on
  a stub mast. All route through existing palette roles (`curHull`,
  `curHullDark`, `curWing`, `curGlass`, `curDeep`) and ink materials so
  `mergePlayerShipGeometry` folds them into the same draw calls and skins
  still repaint the ship.
- **Emitters (HDR, the only things allowed to bloom):** engine cores =
  `curOrb × 1.95`, rings `curAccent × 1.55`, wing edge strips `× 1.15`.
  Cores are small spheres (r 0.115) inside flared nozzles; glow sprites cut
  to ≈ 0.6–0.7 u (was 1.7–1.9). Hull, wings, canopy stay below 1.0.
- **Re-light:** `uDim` + `uRimCol` from the atmosphere (see §2).

### FX sizes

| Effect | Size / energy |
|---|---|
| Orb sprite | base 0.64–0.98 u, max 54 px, warm core 1.12 + cool halo 0.62, ring 0.28 |
| Fireflies | 0.22–0.34 u, max 28 px, glow 0.58 / core 1.08 |
| Trail motes | 0.065–0.13 u, tinted accent (equipped trail), not whitened |
| Collect burst | 15 particles (scaled by tier), 0.08–0.17 u, speeds 1.4–4.6, accent/coral/orb — no white |
| Collect ripple | two thin terrain rings, radius 9 u/s, life 1.25 s, mix ≤ 0.55 |
| Boost speed lines | 24 lines, opacity 0.32 × boost, accent→orb |
| Ghost replay | normal alpha blending 0.40 opacity, trail 0.50 — never additive white |

### Cameras

- **Chase:** back 9.6 (speed-compensated), height 2.1, look-ahead 13 + speed,
  FOV 72 (86 portrait) + 9 × boost. Ship ≈ 15 % of frame width.
- **Intro establishing vista (`!started`):** camera idles high over the right
  bank (`z ≈ 10.5 → −0.5`, `y ≈ 14.6`, `canyonCenter + 2.6`), aiming left of
  the river toward `z = −92` so the root arch, river S-curve and far bend sit
  right of centre and the left third stays a dark, quiet cliff mass for the
  title card. Gentle push-in dolly (~57 s loop) + slight lateral drift; FOV 60
  (74 portrait). The scout drifts down the river ahead as a small midground
  subject (it never fills the frame).
- **Start transition:** `startDrift()` stores the last intro pose and glides
  position, look target and FOV into the chase rig over 1.15 s (smoothstep).
- **Photo mode:** existing orbit/zoom; the composite's boost fringe is off
  (uBoost = 0) so saved PNGs are clean.

---

## 8. Shape language (assets — `heroes/flora/fauna/structures/ships`)

Everything is built from three painted primitives:

| Primitive | What it is | Used for |
|---|---|---|
| **Parasol** | a thick dome/umbrella with a scalloped drooping rim, visible ribs and painted underside | canopies, mushroom caps, pavilion roofs, shrine crowns |
| **Lantern** | a teardrop/ovoid that swells then pinches at the tip | glow bulbs, bells, beacon lights, jelly bells |
| **Blade** | a tapered ribbon with a raised centre ridge, bending along its length | leaves, reeds, fronds, wings, fins |

1. **One gesture.** A single readable curved spine; straight cylinders are
   scaffolding, never the silhouette.
2. **One dominant mass** (60–80 % of the silhouette), secondary masses ≤ ⅓.
3. **A window.** Negative space between mass and spine so the outline reads.
4. **Taper everything.** Wide where it carries weight, thin at the attach.
5. **Read at 64 px** as a flat black fill; one silhouette accent per asset.
6. **Asymmetry is life** (except built ships/structures).
7. **Scallops over smooth circles.**
8. **Silhouette budget per screen:** one hero mass, a handful of mids, a field
   of ambient — no repeated major silhouette within 300 u.

### Scale tiers

| Tier | Height | Frequency | Detail budget | Glow | Ink |
|---|---|---|---|---|---|
| Hero | 6–12 u flora, 5–16 u structures | 1 per 60–120 m of valley | 900–1,500 tris | 3–5 anchors | warm rim + painted contour |
| Mid | 1.5–4 u | clusters of 2–3 | 150–350 tris | 1 anchor | warm rim only |
| Ambient | 0.3–1.2 u | ground cover, many | < 50 tris | none | none |

### Material rules for assets

- **Three values, no more:** cool/deep shadow, local colour, warm cream light.
  Shade tint ≈ `(0.70, 0.66, 0.68)` before atmosphere dimming; ink `#3d2a26`.
- **No specular metal/plastic.** Patina, seams, moss, carved ribs, cloth wraps
  and weathering instead. Vertex paint or shader mottling, no texture files.
- **Light is a point, not a material.** Emissives are small, saturated, and
  the only parts allowed to exceed 1.0 (so they bloom). A whole plant never
  glows.
- **Structures ground into the terrain** with rock/root aprons; never a flat
  foundation plane. They should consume the shared palette colours; their
  fog should track `horizon` (= `atmo.fogColor`) so they sit in the haze.
- **Megafauna** need 64 px-distinct silhouettes with anatomy (wing spars,
  neck, fins, tendrils) and one quiet staged encounter per region.

---

## 9. Acceptance checks (run before claiming a visual win)

Scoring scripts (temp/harness) at 1440×900, `?debug=1&api=off&cycle=off`:

1. `bash scripts/build.sh` then
   `NODE_PATH=… node scripts/lumen-shots.mjs docs/judging/lumen-drift/after/<role>`
   — read every PNG.
2. **Noon clip:** ≤ 2 % pixels > 0.98 (measured 0.03–0.05 %); p5 ≤ 0.26,
   p95 ≥ 0.65; no milky halo on the ship; river reads teal with foam edges.
3. **Storm vs clear:** mean luminance delta ≥ 35 % (measured 0.41 → 0.21,
   −49 %); cloud cover reads > 50 %; rain curtains + splashes + wet sheen
   visible; lightning flash lifts mean luminance briefly without clipping
   (measured 0.21 → 0.38).
4. **Night:** deep teal/indigo frame (mean RGB blue/green dominant), ≥ 3 light
   colours (cool moon, cyan lumen, warm embers), ship and structures dark
   with rim light, no large day-cream surfaces.
5. **Dusk (`?day=0.5`):** warm low sun / rose-peach horizon in the valley
   notch, violet shadows, not midnight.
6. **Intro:** composed vista (arch + river bend + ridge), not a wing close-up;
   left third calm; clean 1.15 s glide into chase on start.
7. **FX:** ship center not clipped during boost; collect burst reads as
   coloured fireflies, not a white flood; ghost additive white removed.
8. **Tests:** `node scripts/smoke.mjs .` (deterministic ecosystem stats),
   `test-*.mjs`, and `first-minute.mjs` stay green. No new console errors.
9. **Budget:** ~60 fps desktop high tier, draw calls within tier cap
   (post adds 3 full-screen passes over the old chain, weather adds 3 calls).

## 10. Do / Don't

| Do | Don't |
|---|---|
| Deep sage/teal moss, terracotta strata, cream highlights, tiny cyan/coral accents | Sepia/olive wash, pastel gradient skies, neon kelly-green lawns |
| Crisp ink seams on strata and moss edges | White sine "mycelium vein" scribbles, blurred procedural blotches |
| Emissive-only bloom above 1.18 | Bloom on sky/river/hull; sqrt/smoothstep milky grade |
| One atmosphere state re-lighting sky, land, ship, fog and grade | Tinting a sunlit frame at night or leaving structures day-bright |
| Rain curtains, splash rings, wet sheen, cloud wall, sheet lightning | Sparse rain lines over a sunny frame |
| Small HDR engine cores, dark contour, lived-in cargo and charm | Three blown-out white spheres, additive ghost silhouettes |
| Composed establishing vista with calm left third + dolly | Wing/leaf close-up behind the title card |

See [judging/lumen-drift/SYNTHESIS.md](judging/lumen-drift/SYNTHESIS.md) for
the judge baseline and [asset-pipeline.md](asset-pipeline.md) for asset
budgets.
