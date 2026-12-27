---
name: pixel-motion-quiet-acting
description: "Use when a pixelfx act has no blow in it (standing, idle, breathing, shifting weight, looking round, a slow turn), or when a slow move crawls, shimmers, slides or reads as \"turn, stop, turn\". 待機、呼吸、体重移動、見回す、ゆっくり振り向く、ゆっくりの動きがちらつく・這う時。"
license: MIT
compatibility: "Animation rules apply to any frame-by-frame pixel art. The scripts need Node.js 18+ and a checkout of patch-gg/pixelfx (MIT); they read files and run shell commands only."
metadata:
  family: pixel-motion
---

# Quiet acting

Slow does not mean many in-betweens. At 24 x 38 px a slow move is **a few drawings held for a long, uneven time**; an eased segment across it redraws the body every step with 1-2 px of difference and the eye sees crawling pixels, not a figure turning.

**Read first:** pixel-motion-timing (steps, `"snap"`) and pixel-motion-review (`measure.mjs`).

Tested on the stock body only (one idle loop; a turn from `yaw` 0 to 1.9, written twice from this skill), judged on strips, not in motion. Known leftover: the pivot foot shifts 1 px at Plant and at Past.

## What the engine does on its own

| Fact | Consequence |
|---|---|
| In a one-shot act the body breathes by itself (1 px on `crouch`, `fy`, `by`, switched every third of a second) between two keys that are more than 0.4 s apart and differ by under 1.5 in `fx fy bx by crouch lean x y` (`yaw`, `turn`, `hy` and the feet do not count), and always after the last key | A long hold is cut into pieces of 150-333 ms. **For a dead-still hold key the same pose again every 4 steps or less, and put the last key on `meta.duration`.** Then key a breath only where you want one |
| A `loop` act never gets that breath | An idle loop keys its own |
| The head takes 35 % of `turn` and cannot turn alone; it reads in three states (side, front, other side). `hy` nods, `hx` tilts | The head cannot lead a turn. The chest leads (`turn`), the nod marks the thought |
| `yaw`, `turn` change the drawing only in 0.05 rad steps; most other fields in whole pixels | Smaller changes draw nothing |
| The floor is `ffy`, `fby` = `-4` | A stepping foot is `-7` or less |
| Hand and foot fields are in the body's frame and turn with `yaw`; root `x` is in screen pixels | At `yaw` 0, when the root shifts by `x`, move `ffx`, `fbx` the other way by the same amount. Under a turned body choose `ffx` per drawing and check on the strip that the planted foot stays on its pixel |
| `crouch` 1 is almost nothing at `yaw` 0, a clear knee sag near `yaw` 2 | No `crouch` on the far side of a turn |

## A slow turn

Key every drawing `"snap"`. No `"in"`, `"out"`, `"line"` between the first and last drawing of the turn. The values are the ones that read on the stock body for an end `yaw` of 1.9 (facing the other way). Rows 2-8 are changes on top of the row above; row 9 is the whole pose. Standing feet are `ffx: -2, fbx: 3`.

| # | Drawing | What changes (two parts at most) | Values | Hold (ms) |
|---|---|---|---|---|
| 1 | Rest | | `{}` | 400-1000 |
| 2 | Lead | chest opens, head nods | `turn: 1.0-1.15, hy: 2` | 250-500 |
| 3 | Shift | hips over the near foot (the pivot) | `x: -1, lean: -1`, both feet `+1` in x | 250 |
| 4 | Step | far foot off the floor, body starts round | `yaw: 0.3, fby: -7` (`-6` still touches the floor row) | 167 |
| 5 | Pass | the wide front view, foot still up | `yaw` half the end (0.9), `turn: 1.0`, `x: 0` | **83-117: the shortest hold of the act** |
| 6 | Plant | foot down, narrow front view | `yaw: 1.45, fby: -4, fbx: 3` | 167 |
| 7 | Past | 0.15 beyond the end, arms left behind | `yaw: 2.05, fx: 0, fz: 5.4, bx: 2, bz: -6.5` | 250-333 |
| 8 | There | end view, arms still behind | `yaw: 1.9`, same arms | 400 |
| 9 | Hands | arms come home | `{ yaw: 1.9 }` | to the end, 600 or more |

- The holds get shorter toward the pass and longer after it. A long hold on the front view reads as "turn to camera, stop, turn away".
- Slower means longer holds at 1, 2, 8 and 9, not more drawings. The rotation itself (4 to 7) stays near 450 ms; a turn that must rotate more slowly than that is outside what was tested.
- The 83 ms rule and "the longest hold comes after contact" in pixel-motion-timing are about blows. The pass is a passing drawing, not a storytelling pose.

## Idle loop

There is no chest-only field: the breath is `crouch` 0 to 1 (a slight knee bend). The loop that read as alive and calm, 4 s, all `"snap"`:

| Drawing | Change | Hold (ms) |
|---|---|---|
| Rest | | 1167 |
| Out | `crouch: 1` | 167 |
| Hands follow | `fy`, `by` + 1 | 583 |
| Weight shift | `x: 1`, both feet `-1` in x | 917 |
| In | `crouch: 0` | 167 |
| Hands follow | `fy`, `by` back | 333 |
| Rest | `x: 0` | 667 |

Chest first, hands two steps later, feet never, uneven holds, one breath per loop.

## Reading `measure` on a quiet act

The `biggest move`, wind-up, carried, settling and hit lines do not apply. Check instead:

- no `crawl` flag (six or more one-step drawings in a row that each change under 10 %);
- Step, Pass, Plant and Past each change 10 % or more. Lead, There and a breath may score less: `changed` counts outline pixels only, so a chest turning inside the outline scores low. Do not add a move to raise the number;
- in `pose holds`, the shortest hold is the pass and the longest two are the first rest and the last;
- on a loop the tool plays two loops and does not join the hold across the seam.

For pixel-motion-review: the fine strip is of the pass (Step to Past, `--step 0.05`), and the report's `blow:` line becomes `pass: drawing n, hold ms`.

`tools/check.mjs` reports "draws nothing" (and exits 1) for an act whose effect is empty; that is expected for a pure acting test.
