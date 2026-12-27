# KAGAMI 6.1 — Clarity

*The readability pass on the 6.0 top-down arenas. The painted courts keep
their composition and mood, but they are denoised, graded down and darkened
behind the action so the keeper, enemies, tells and VFX read first.*

## Why 6.1

6.0 nailed the top-down framing, but the Bing-painted plates were
high-contrast, high-frequency images: petals, cracks, reflections, lanterns
and lantern pools competed with the sprites and telegraphs. 6.1 treats the
backgrounds as a **calm stage**, not another character.

## Background plate regrade (six arena plates)

Re-processed from the 6.0 1248×832 sources (`/scratch/raw/bg60_*.jpg`) to
640×360 palette PNGs (40 colours, no dithering):

1. **Denoise / depth of field**: 3×3 median filter merges single-pixel
   speckle into clean clusters; then a radial blur mix — 0.35 px sigma on
   the central playable floor, 0.85 px on the perimeter and top
   architecture (`edge` mask 0.72–1.28, `top` mask 0.18–0.42).
2. **Tonal calm**: desaturate ×0.74, contrast curve ×0.90 around mid-grey,
   exposure ×0.88.
3. **Radial navy wash**: blend toward `#090d1a` by 10% on the centre floor
   up to ~30% at the perimeter / ~24% at the top, baked into the plate.
4. **40-colour quantisation** (was 56) removes chroma speckle.

Measured on the six arena plates (luma 0–255):

| Plate | 6.0 mean / std / high-freq | 6.1 mean / std / high-freq |
|---|---|---|
| `bg-shrine` | 46.7 / 30.6 / 12.2 | 39.8 / 15.0 / 2.6 |
| `bg-shrine-boss` | 37.0 / 26.2 / 9.6 | 34.1 / 13.1 / 2.2 |
| `bg-bamboo` | 50.8 / 33.9 / 11.7 | 41.6 / 16.3 / 2.2 |
| `bg-bamboo-boss` | 40.1 / 41.0 / 13.0 | 34.9 / 19.4 / 3.2 |
| `bg-sanctum` | 61.4 / 53.3 / 18.3 | 46.8 / 24.3 / 3.9 |
| `bg-sanctum-boss` | 44.9 / 43.9 / 16.1 | 37.3 / 19.6 / 3.4 |

(mean luma / luma std / mean adjacent-pixel luma delta). Detail energy drops
~4–5×, tonal spread roughly halves; `bg-title.png` is key art and untouched.

## Runtime layer separation

- **Background-only veil**: after `ctx.drawImage(bg, 0, 0)` in `drawPlay`, a
  6% `#050812` veil covers the background before ambient, tells, actors and
  VFX. Actors and telegraphs stay full-bright; the stage sits back.
- **Calmer ambient**: petals 26→15, leaves 20→12, motes 28→16 so floating
  specks no longer add to the noise floor.
- `ART_VERSION = '61'` busts cached plates; footer `v6.1 · CLARITY`.

## Verification

- `scripts/kagami-qa.mjs` → **56/56, 0 console errors**. New contract
  `arena background plates stay dark and low-noise for readability`:
  samples each generated plate to a 640×360 canvas, computes luma mean,
  luma std and adjacent-pixel delta, and requires mean ≤ 50, std ≤ 28,
  high-freq ≤ 4.5 for all six arena/boss plates. (6.0 failed this at hf
  9.6–18.3; 6.1 sits at 2.2–3.9.)
- All 55 prior contracts still pass; `?noart` fallback smoke-tested; saves,
  controls and combat rules unchanged.

Artifacts (untracked in `qa-shots/`):
`kagami-6.1-before-after-clarity.png` (6.0 noisy plates vs 6.1 graded
plates in every room), `kagami-6.1-clarity-reel.webm` (11.7 s, 1280×720
VP9, frame-verified in Chromium).

## Files changed

- `apps/kagami/assets/bg-{shrine,shrine-boss,bamboo,bamboo-boss,sanctum,sanctum-boss}.png`
  (regraded 40-colour plates)
- `apps/kagami/js/render.js` (background-only veil, ambient counts, footer
  `v6.1 · CLARITY`), `apps/kagami/js/main.js` (`ART_VERSION` 61)
- `scripts/kagami-qa.mjs` (clarity contract; 56 checks)
- `docs/kagami/redesign-6.1.md`, `architecture.md`,
  `combat-animation-standard.md`, `CHANGELOG.md`, backlog KG-068
