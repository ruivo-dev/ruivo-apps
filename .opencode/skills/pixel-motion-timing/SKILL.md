---
name: pixel-motion-timing
description: "Use when deciding how long each drawing of a pixel-art animation is held - before writing pose keys for an attack, jump or reaction - or when a finished motion reads as even, mechanical, floaty or slideshow-like, or when every key sits on the same 1/12 s grid. コマの長さ（ホールド）、タメとツメ、テンポが一定すぎる、機械的、紙芝居に見える時。"
license: MIT
compatibility: "Animation rules apply to any frame-by-frame pixel art. The scripts need Node.js 18+ and a checkout of patch-gg/pixelfx (MIT); they read files and run shell commands only."
metadata:
  family: pixel-motion
---

# Pixel motion: timing

## Overview

**Timing is a list of unequal holds, written before the poses.** The baseline habit is "every key on the 1/12 s grid": 22 of 26 poses held 83 ms. Even time has no accent, so nothing in it reads as fast or heavy.

## The timing sheet (write this first, in the file, as a comment)

```
beat            drawing(s)        hold
rest            GUARD             -
hips start      SINK ("snap")     170
wind-up         -> WIND "out"     2 steps (one 83 in-between), slowing in
read-hold       WIND, LOAD        100 + 100
blow            DRIVE (smear)     33
contact         STRIKE            33 + freeze 120
carry-through   PRESS             270      <- longest hold of the act
home            HOME              130
overshoot       OVER              83
settle          -> REST "out"     3 steps (250)
```

The sheet is right when:

- it has **at least four different hold lengths**;
- the drawing before the blow is held **100 ms or more** (the eye needs it to read the pose) and the blow itself **33-67 ms**;
- the **longest hold comes after contact**, not before it;
- no run of more than three equal holds anywhere.

## The ladder

| Hold | Use |
|---|---|
| 33 / 50 / 67 ms | smear, snap, impact flash. Only by `"snap"` keys closer than 83 ms; the floor is one rendered frame (`meta.fps`) |
| 83 ms | one in-between; never a storytelling pose |
| 100-170 ms | a pose that must be read |
| 170-400 ms | read-hold before a blow, weight after it, the squash after a landing |

In-betweens between two keys: 0-1 violent, 2-4 sharp, 5-8 casual, 9+ slow or heavy.

## Budgets (startup / blow / contact hold / recovery, ms)

| Move | Wind-up | Blow | Contact held | Recovery | Total |
|---|---|---|---|---|---|
| Jab | 100 (a hips-only dip, no arm wind-up) | 33-50 | 100 | 250-350, settle included | 500-600 |
| Cross, straight | 100-250 | 33-50 | 120-150 | 250-400 | 450-700 |
| Sword side cut | 100 | 50 | 100 | 150 | ~400 |
| Two-handed overhead | 300-500 | 50-67 | 150-200 | 600-1000 (1.5 x the wind-up or more) | 1100-1800 |
| Enemy telegraphed slash | 150-400 | 50 | 100 | 200 | ~600 |

Street Fighter II reference (60 fps frames, startup/active/recovery): Ryu standing light punch 3/4/4, heavy 6/6/22; Zangief heavy 7/6/29. In SF2 a heavy's recovery is three to four times its startup (on this rig the floor the review checks is 1.5 times), not a slower strike.

## pixelfx mechanics

- Eased segment length = whole steps: `[t0, A], [t0 + 3 * STEP, B, "out"]`. Otherwise a 17 ms sliver is drawn.
- `"out"` slows into the key (use into every extreme: ツメ, the held, slowed-in end of a move). `"in"` starts slowly (heavy things leaving rest). Default smoothstep for neutral moves. `"line"` for nothing a body does.
- A hold is two keys with the same pose, or the gap before a `"snap"`. In a one-shot act the engine adds its own 1 px breath to a hold over 0.4 s between near-identical keys: for a dead-still hold key the same pose again every 4 steps or less (pixel-motion-quiet-acting).

## Common mistakes

| Mistake | Fix |
|---|---|
| Adding drawings to make it smoother | Add them only next to keys (slow in, slow out), never across the blow |
| Wind-up as a long even climb | Fast out of rest, most of the time spent near the extreme |
| Speeding up by shortening everything | Remove in-betweens from the blow; keep the holds |

Then run pixel-motion-review: it prints the real hold list (`pose holds (ms)`); compare it with the sheet.

The contact drawing and its freeze count as one hold (for example 67 + 150 ms).
