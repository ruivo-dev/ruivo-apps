# KAGAMI 4.4 — The Keeper Redrawn

*Completes the 4.3 art reset by throwing out the procedural Hina sprite. The
hero, her Ink form and the Mirror Thief are now cut from generated anime
character art and rebuilt as the same multi-frame combat strips.*

## What changed

- **New Hina art (`apps/kagami/assets/hero-*.png`)** — seven generated
  full-body pose cutouts, each a transparent 224×144 sprite placed on a fixed
  foot anchor (`ax=104, ay=138`, 104 px body height):
  - `hero-base.png` — combat stance, katana low at her side
  - `hero-run.png` — sprinting stride, haori and ponytail streaming
  - `hero-windup.png` — coiled overhead wind-up
  - `hero-slash.png` — lunging diagonal slash with a painted light arc
  - `hero-rise.png` — leaping rising cut
  - `hero-cast.png` — vertical blade raised, petals and glow
  - `hero-guard.png` — braced horizontal guard
- **Generation** — Bing Image Creator (`MAI-Image-2.6-Flash`), four candidates
  per prompt; candidate 0 of each prompt batch was kept. Prompt template:
  *"full body anime character illustration, the same beautiful young shrine
  maiden swordswoman with long flowing silver-blue hair in a high forked
  ponytail, gold hairpin, crimson haori with gold trim and sakura crest, cream
  crossed collar, indigo pleated hakama, gold obi knot with cord, white tabi
  and red-strap zori sandals … detailed 1990s dark fantasy anime style, crisp
  cel shading, strong rim light, entire body visible from head to toe,
  centered with margin, plain solid pure bright chroma green background only,
  no scenery, no text, no letters, no frame, no border"*, with the pose clause
  swapped per asset.
- **Cutout pipeline** — per-image corner-sampled chroma key (the seven images
  had different greens), watermark badge blanked before keying, green despill
  + surviving-fringe scrub, shared scale from the base pose so all seven stay
  proportional, foot-centred placement on the fixed canvas, 1 px navy ink
  outline, 64-colour palette — 97 KB total for all seven PNGs.
- **Ink form and Mirror Thief** — generated once, then palette-swapped in
  `recolorHeroFrame` (`hina.js`): reds → indigo/violet, gold trim → jade/rose,
  silver hair → pale lavender for the Thief; skin hues are protected. This
  keeps the silhouette identical across forms without a second generation
  pass.
- **Animation strips preserved** — `buildGeneratedHeroSet()` builds the same
  strip counts and `[pre | active | post]` layout the 4.3 standard requires
  (idle 6 via breathing/settling transforms, run 8 with a stride bob, light1/2
  5, light3 6, heavy 7, cleave 8, dashatk/cast/flip 4, parry 3, hurt 2) using
  the generated poses plus anchored rotation/scale variants around the feet.
  `sprites.js`, `pickPlayerFrame` and the hit clock are unchanged.
- **Fallback** — if `hero-base.png` is missing (`?noart` or failed load),
  `buildHinaAnimSet()` falls through to the previous procedural Pen strips
  unchanged.

## Verification

- `scripts/kagami-qa.mjs` → **36/36 checks, 0 console errors**; new assertion
  verifies the generated hero set is live at 224×144 and all three palettes
  are populated.
- `?noart` fallback smoke-tested with 0 errors.
- Updated stills in `qa-shots/`: `kagami4-arena-shrine.png`,
  `kagami4-action-light.png`, `kagami4-action-cleave.png`,
  `kagami4-boss-mirror-thief.png`, `kagami4-ending.png`.
- `CHANGELOG.md` 4.4.0, architecture note, backlog KG-061.
