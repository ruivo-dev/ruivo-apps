# KAGAMI 7.6 — On Model (animation alignment + attack redraws)

*First response to the user's report that the basic attack sheet does not
match and that game art/animation consistency is the main blocker.*

## Diagnosis
1. **Foot pivots drifted per cutout**: raw 224×144 generated frames without
   consistent anchoring (hero-base foot x≈105, slash ≈122, lunge ≈130, run
   ≈89; thief slash ≈90 vs base ≈101). Swapping from idle to slash therefore
   shifted the body 15–25 px and changed the apparent size/pose continuity;
   run frames slid sideways.
2. **Attack strips reused a single slash drawing**: light1/2/3 held rotated
   copies of `hero-slash` / `hero-rise` / `hero-sweep` with `heroSmear` skew
   (stretching the body) instead of distinct contact→follow-through drawings.
3. **No common follow-through drawings** in light attacks even though the
   generated `follow-sweep` / `follow-slam` / `follow-cleave` / `follow-lunge`
   cutouts exist and match the later follow-through intent.

## Fix (in hina.js)
- **Foot-pivot normalization at load** (`heroFrameFromImage`): compute opaque
  bbox + bottom-20% foot centroid on each generated image, shift the pixels so
  every hero/thief pose shares `HERO_AX` foot x and `HERO_AY` bottom (readback
  guarded for privacy browsers). Applies to all hero frames and Mirror Thief.
- **Redrawn attack strips** (same 7/7/9/10/11/6 frame counts and hold-sheet
  timing so hitboxes/QA sync stay exact):
  - Light1: base → coil (windup) → shifted coil → `slash` contact → 2×
    `follow-sweep` carry → base.
  - Light2: base → coil → rising anticipation → `rise` contact → `follow-sweep`
    → settle → base.
  - Light3: base → coil → coil shift → `sweep` contact → `follow-sweep` ×2 →
    `follow-cleave` → base → base.
  - Heavy: base → windup ×2 → slam anticipation → `slam` contact ×2 →
    `follow-slam` ×3 → base.
  - Cleave: windup ×2 → cleave → cleave contact ×2 → `follow-cleave` ×2 →
    `follow-sweep` → base → base.
  - Dash attack: dash → lunge coil → `lunge` contact → `follow-lunge` → settle
    → base.
- Removed excessive smear skew/stretch from the attack strips so body/weapon
  scale stays continuous between drawings.

## Research
`docs/kagami/art-pipeline-research.md` documents how teams keep this
consistent in 2026: reference-locked generators (Retro Diffusion RD Core/Pro +
Advanced Animations $0.10–0.25/run, up to 9 references/palette lock;
PixelLab skeleton-v3 $0.04–0.06/clip + consistent-style refs), Aseprite MCP /
sprite-forge normalization pipelines, hand-authored 6-frame attack timing from
Slynyrd/Neverknights, Spine/DragonBones cutout rigs, and video-to-sprite
workflows (Kling Omni + Auto-Sprite). Recommended next step: one master Hina
reference + individually generated custom actions ingested/aligned/palette-
locked, or a paper-doll cutout rig for unlimited attacks on one model.

## Next
Frame-by-frame contact sheets at 60 fps are the review gate; see
`qa-shots/kagami-7.6-attack-sheet.png` (new aligned frames).

## Additional 7.6 fixes from the live judge round
- **`hero-lunge.png` flipped**: the raw cutout faced left while every other
  attack faces right; the asset is now mirrored to face right (dash-attack
  contact and follow-lunge agree with the hit cone/FX).
- **Directional attack drawings**: vertical attacks select rising (up) or
  slam (down) strips (`atk1U/D`, `atk2U/D`, `atk3U/D`, `heavyU`, `dashatkU/D`)
  instead of playing a sideways slash; horizontal keeps slash/sweep/lunge.
- **Recovery drawings**: strips no longer snap to idle base inside recovery;
  they end on follow-through drawings; light3 no longer inserts the light1
  slash pose at ~233 ms.
- **All-or-nothing generated art pack**: all 44 images load first; if any
  fails/times out, the game stays on the coherent procedural Pen pack instead
  of mixing AI hero + Pen enemies. Boot is still non-blocking; image timeout
  12 s.
- **Combat feel**:
  - Cleave hold upgrade now triggers at 0.055 s and **carries elapsed time into
    the cleave wind-up** (`atk.t = a.t+0.02`), hitting ~0.11 s from press and
    removing the crouch→stand pop; cleave dmg 46→58, range 102→110, poise 4.
  - Dash attack dmg 28→40, range 92→100, poise 3.
  - Parry starts active on the press tick (`PARRY_WIN[0]=0`, no 33 ms dead
    zone).
  - Auto-aim is cone-limited (±66°) even when standing; cannot snap to an
    enemy 170° behind.
  - Enemy/boss knockback is suppressed during wind-ups (kb ×0.08; boss slides
    only while idle) so telegraph origin never drifts from the body.
  - Removed full-body soft afterimage ghosts on heavy hits; player slash arcs
    now draw above actors (`slashFx(..., top=true)`).
- **UX**: small-window notice moved to bottom and hidden in portrait/coarse
  rotate mode; threshold matches 960×540; blocked-JS error no longer
  overwritten by the 10 s timeout; tutorial extended to 15 s (5 s per prompt,
  equal pacing) and teaches `1-3 ARTS`; pause/map control copy restored
  (`1-3 ARTS`, `M / ESC CLOSE`, gate dwell wording).
- QA **111/111**, 0 errors; `?noart` clean; footer `v7.6 · ON MODEL`.
