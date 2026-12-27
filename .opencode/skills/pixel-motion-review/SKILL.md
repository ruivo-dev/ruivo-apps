---
name: pixel-motion-review
description: "Use when a pixel-art character animation (a pixelfx act) has been written or changed and is about to be shown, reported as done, or compared with another version - and whenever judging motion from a strip of frames alone. アニメを見せる前・完成報告の前に数値で測る、コマ列だけで動きを判断しそうな時。"
license: MIT
compatibility: "Animation rules apply to any frame-by-frame pixel art. The scripts need Node.js 18+ and a checkout of patch-gg/pixelfx (MIT); they read files and run shell commands only."
metadata:
  family: pixel-motion
---

# Pixel motion: review by numbers

## Overview

**A strip shows poses. It does not show time.** A 12 fps strip hides every drawing shorter than 83 ms, every hold, and every slide. Baseline acts were all judged "by eye on the strip" and all shipped with faults a count finds in a second.

```
NO ACT IS SHOWN WITHOUT ITS MEASURED NUMBERS AND A FINE STRIP OF THE BLOW
```

## The three looks

Run from the pixelfx folder (`ROOT`), with this skill's folder as `HERE`:

```bash
node HERE/measure.mjs <category>/<name> --root ROOT          # the numbers
node tools/act.mjs <category>/<name> --zoom 3                 # the whole act, 12 fps steps
node tools/act.mjs <category>/<name> --step 0.0333 --from -0.07 --to 0.2 --cols 9 --zoom 6   # the blow, frame by frame
node tools/check.mjs                                          # the library's own checks
```

Look at both strips (open the PNG images). In the fine strip check three frames: the drawing before the blow, the smear, the contact.

## Reading `measure.mjs`

| Line | Good | Bad means |
|---|---|---|
| `pose holds (ms)` | four or more different lengths; longest after contact; 33-67 only on the blow | even timing (pixel-motion-timing) |
| `biggest move` | 60 %+ of the picture changes; the drawing before it held 100 ms+; itself 33-67 ms | no accent, or a blow nobody can read |
| `wind-up against the move` | 4 px+ (jab may be 0) | no anticipation (pixel-motion-posing) |
| `Carried past the contact drawing` | 2-4 px | the strike stops dead (pixel-motion-impact) |
| `Back past its resting place` | 1-2 px | no overshoot (pixel-motion-secondary) |
| `Settling after` | 2+ drawings, 250 ms+ | dead stop |
| `first drawing each part moves on` | hips before hand, feet later | puppet (pixel-motion-secondary) |
| `hit ...` | lands on a drawing; recovery longer than the blow; heavy: recovery 1.5 x startup or more | soft or out-of-step hit |
| `slide` rows, flags | none | skating (pixel-motion-weight) |

Every `FLAG` line is a fault. Fix the act, not the reading of the flag.

## Report slot (required in every hand-over)

```
measure: <N> drawings, holds <list>, flags: <none | each flag and why it stays>
blow: before <ms> / smear <ms> / contact + freeze <ms> / carried <px>
order: hips <n>, hand <n>, head <n>, feet <n>
strips: <path 12 fps>, <path fine>
```

## Rationalizations

| Excuse | Reality |
|---|---|
| "The 12 fps strip looks fine" | The blow lasts 33-67 ms. It is not on that strip |
| "Every key is on the 1/12 grid so each pose is one drawing" | That is the fault: equal holds |
| "The flag is a false positive for my move" | Then say which rule the move breaks on purpose, in the report slot |
| "A finer strip costs a round" | It is one command; a re-do after the reviewer sees it costs more |
| "The numbers pass, so it looks good" | Numbers find faults; only the strips show whether the poses read. Do both |

## Limits

`measure.mjs` counts the body only: smears, sparks and after-images are judged on the fine strip. It follows the near hand, far hand, hips, head and ankles; weapon tips are not tracked. Its `head` rides the chest and ignores `hx`, `hy`: judge a late head on the strip. It samples at 60 Hz, so a 50 ms stop prints as 67 and a 67 ms hold as 83.

## Kicks and wide strips

- `measure` calls the near foot `foot`. Its wind-up line counts only a retreat along the strike's direction: a kick's chamber (the knee folding up) is not counted, so judge it on the strip.
- In the report slot, `order` lists hips, the striking part (hand, foot or weapon), head, feet.
- A strip wider than 2000 px is shown shrunk, and a smear cannot be judged on it. Render the blow with `--from`, `--to` and `--cols` so the strip stays under 2000 px wide.

## Jumps

- The `Carried past the contact drawing` line and `recovery / startup` are written for strikes: on a jump they count the rising hand and the air time. Do not chase them.
- Report slot for a jump: `blow:` becomes `take-off: squash hold / stretch ms` and `landing: contact + freeze / squash hold`.
- A key placed exactly on a 60 Hz tick can print 17 ms early or late; that is the sampling, not the act.
