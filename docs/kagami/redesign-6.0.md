# KAGAMI 6.0 — Top-Down

*The presentation pivot to a Hades-style high-angle top-down arena game.
Every room is now a painted 3/4 top-down court with a follow camera, grounded
actors, wave spawn sigils and a quiet chamber readout. Combat rules, boss
moves, skills, saves and controls are unchanged from 5.x.*

## Why 6.0

5.2's combat had the moves, but the framing still read as side-view cutouts
sliding over a flat floor ("characters flying around"). 6.0 rebuilds the
stage underneath the combat: painted high-angle arenas, depth scaling,
contact shadows, a follow camera, and Hades-style room dressing.

## Painted top-down arenas (6 new 640×360 backdrops)

Generated with **Bing Image Creator (MAI-Image-2.6-Flash)** using high-angle
prompts — "High-angle top-down video game arena background, looking down at …,
empty open center floor, no characters, no people, no text, no UI, painted
anime game concept art, 16:9" — then cropped 16:9 (top/bottom 65 px removed
including the AI corner badge), Lanczos-downscaled to 640×360, lightly
sharpened (+contrast 1.04, +colour 1.03) and quantised to **56 colours** with
no dithering (112–136 KB palette PNGs).

| Asset | Prompt subject |
|---|---|
| `bg-shrine.png` | broad vermilion shrine courtyard at night from 45° above: torii + shrine roofs ring the top, red lanterns, cherry branches, petal-strewn stone |
| `bg-shrine-boss.png` | circular blood-red bell court under a giant red moon, golden bells on the perimeter, circular stone floor |
| `bg-bamboo.png` | high-angle emerald bamboo clearing: mossy circular stone floor, puddles, bamboo wall, jade fireflies |
| `bg-bamboo-boss.png` | moonlit circular bamboo glade ringed by broken ink torii and jade lanterns |
| `bg-sanctum.png` | obsidian mirror hall seen from above: black glass floor, silver-violet reflections, purple lanterns |
| `bg-sanctum-boss.png` | shattered mirror sanctum with cracked moon disc, fractured mosaic floor, violet-rose arches |

`main.js` `ART_VERSION = '60'`; `art.js` keeps the procedural Pen fallbacks
for `?noart`, and existing loading/registration code is untouched.

## Top-down camera & floor

- **Floor**: `FLOOR = { x0: 74, x1: 566, y0: 178, y1: 330 }` — height grows
  124 → 152 px (+23%), area +15%, margins tightened so actors stay on the
  painted floor. Region wave spawns are remapped inside it (`x 92..548`,
  `y 190..318`).
- **Follow camera**: `game.cam` (reset each `startStage`) damped toward
  `(p.x - W/2) * 0.16 + p.aimX * 6 * bias`, `(p.y - 286) * 0.16`, clamped
  ±22 px / ±8 px; bias is 1 during attack/cast/dash else 0.35; target 0 when
  `settings.reduced`.
- **Draw transform**: `translate(W/2 + shake) · scale(1.12 + impact zoom) ·
  translate(-(W/2 + cam.x), -(H/2 + cam.y))` — a 1.12 crop for a closer
  Hades-like framing plus up to 22 px look-ahead. The visible world rectangle
  always stays inside the 640×360 painting even with max shake. HUD, vignette
  and flash render after `restore()` in screen space.
- **Cinematic vignette**: soft 3-stop radial darkening (0 → 0.05 → 0.42
  alpha) after the world layer, before HUD.

## Grounded actors

- **Two-step contact shadow** (`drawShadow`): outer pool at 0.62×alpha, denser
  core at 1.22×alpha, anchored at the feet.
- **Depth scale**: `depthScale(y)` = 0.94 at the top of the floor → 1.06 at
  the bottom, passed to player/enemy/boss `drawSprite` (after recoil sx/sy),
  giving a subtle perspective without touching hitboxes or feedback.
- **Enemy health pips**: `damageEnemy` sets `e.hpShowT = 1.8`; `drawEnemy`
  draws a 30×4 px red/white pip above the cutout while it decays (last 0.35 s
  fades). Bosses keep the top centre HP bar.

## Hades-style chamber dressing

- **Spawn sigils**: every enemy in a wave gets a floor `castRing` VFX, an
  inward-gathering ring (`ringFx(x, y, 44, 8, regionCol, 0.52, 3)`) and a
  dust puff while it rises, region-tinted (amber / jade / petal).
- **Chamber readout**: quiet line at (14, 44) under the bloom gauge —
  `CHAMBER 2/6 · WAVE 1/2 · 5 FOES` in arenas (flips to `CLEAR` in amber) or
  `CHAMBER 3/6 · GUARDIAN` in boss rooms.
- **Clear beat**: arena clear floats `CHAMBER CLEAR`; healing floats
  `+1 PETAL`.
- **Draft**: overlay lightened 0.86 → 0.78 with a faint floor glow so the new
  arena stays visible behind the boon cards.

## Verification

- `scripts/kagami-qa.mjs` → **55/55, 0 console errors** (4 new contracts):
  1. seven painted backgrounds registered (title + 6 rooms);
  2. floor dimensions (≥480×140) and every wave spawn inside floor bounds;
  3. camera follows right >12 px and ≤22 px / ≤8 px, reduced motion returns
     to <1.5 px;
  4. first wave spawns ≥5 floor spawn sigils + ≥5 inward rings + ≥5 rising
     foes, and a hit sets `hpShowT > 0`.
- All 51 prior contracts (combat, bosses, VFX, style, animation) still pass.
- `?noart` fallback smoke-tested; saves (`kagami_v4_save`), controls and
  story unchanged.

Artifacts (untracked in `qa-shots/`):
`kagami-6.0-before-after-arenas.png`,
`kagami-6.0-topdown-reel.webm` (11.7 s, 1280×720 VP9, verified frame-by-frame
in Chromium).

## Files changed

- `apps/kagami/assets/bg-*.png` (6 replaced with top-down 56-colour art)
- `apps/kagami/js/art.js` (`FLOOR`), `content.js` (wave spawn remap),
  `game.js` (camera, spawn sigils, clear callouts, `hpShowT`),
  `render.js` (camera transform, vignette, depth scale, two-step shadows,
  enemy health pips, chamber readout, draft veil, footer `v6.0 · TOP-DOWN`),
  `main.js` (`ART_VERSION` 60), `scripts/kagami-qa.mjs` (+4 contracts)
- `docs/kagami/redesign-6.0.md`, `architecture.md`,
  `combat-animation-standard.md`, `CHANGELOG.md`, backlog KG-067
