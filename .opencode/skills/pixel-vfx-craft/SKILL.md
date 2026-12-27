---
name: pixel-vfx-craft
description: "Design or critique frame-by-frame pixel-art VFX for browser/canvas games: hit sparks, slashes, projectiles, explosions, auras, shields, ninja magic and boss bursts. Use when an effect reads as a soft blob, a loading ring, a sticker or a flat alpha fade, or when a hit needs a hot core, cool rim, erosion, contrast frame or a real contact beat."
license: MIT
---

# Pixel VFX craft

Distilled from **HoangLong256/spritefx** (https://github.com/HoangLong256/spritefx,
MIT) and **patch-gg/pixelfx** (https://github.com/patch-gg/pixelfx, MIT). The full
craft reference is in `references/spritefx-craft.md`; the upstream libraries also
carry runnable builders if you ever want to render sheets from specs.

Use with `create-game-vfx` for the layering/readability rules and `pixel-motion-*`
for the character performance the effect has to match.

## The short form

- **Phases, not a fade.** Flash (1-2 frames, 33-100 ms) -> burst (sharp) -> decay
  (>= 1.5x the rise). Smoke and dust outlive fire 1.5-2x. One-shots end empty.
- **Contrast frame first** on big hits: one dark step before the white flash makes
  the flash read. Never hold white for more than ~100 ms.
- **Hot core, cool rim.** Pale yellow / white in the middle, saturated hue, dark
  low-chroma edge. Never a flat white blob; never rim as light as the core.
- **Projectiles need a 1 px dark outline** (or bright-plus-dark rim) so they read
  over bright petals, lanterns and moonlit floors. Gas, fire and magic stay
  unoutlined; projectiles and thrown weapons do not.
- **Erode, don't alpha-fade.** Blob -> crescent -> dots, each step down the ramp.
  Alpha fades and dithered speckle make a sheet look generated rather than drawn.
- **Shape language.** Sharp = danger (stars, rays, jagged bolts, angular blasts).
  Round = benevolent (discs, rings, rounded auras, no shrapnel).
- **Slashes are crescents**: thick bright head, narrow trailing tail, full shape
  alive 1-2 frames, then shatter to slivers. Never an even-width progress arc.
- **Few particles, purposeful**: 3-8 sparks per hit plus debris is plenty. Keep the
  spark off the body's silhouette so the character stays readable through impact.
- **Noisy emission ramps fail.** 4-6 steps per ramp beats 64 colours; step down
  the ramp to fade rather than mixing toward grey.
- **Readable at 1x on dark, mid and light ground.** Judge the contact frame first,
  then the loop seam, then the strip.
- **Events on frames, not vibes**: hit lands on the flash/burst frame, never on the
  dark contrast frame; the game owns hitstop/shake on top.
