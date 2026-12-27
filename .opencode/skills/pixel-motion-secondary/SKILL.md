---
name: pixel-motion-secondary
description: "Use when the parts of a pixel-art character's body all start and stop on the same drawing - the motion looks like a rigid puppet or a pose-to-pose slideshow - or when adding lead and follow, overlap, drag, follow-through, overshoot and settle to hips, head, off hand, weapon, hair or cloth. 二次運動、先導と遅れ、オーバーラップ、行き過ぎと落ち着き、体の各部が同時に動いて操り人形に見える時。"
license: MIT
compatibility: "Animation rules apply to any frame-by-frame pixel art. The scripts need Node.js 18+ and a checkout of patch-gg/pixelfx (MIT); they read files and run shell commands only."
metadata:
  family: pixel-motion
---

# Pixel motion: lead, follow and settle

## Overview

**Parts move in order: hips, chest, arm, hand, then head and whatever hangs.** In pixelfx every field of a pose interpolates together, so by default every part starts on the same drawing (measured on baselines: "every part starts on drawing 2"). Order has to be built with extra keys.

## The offset table (fill it in for every move)

| Part | Starts | Arrives | pixelfx fields |
|---|---|---|---|
| Hips, weight | first | first | `crouch`, `lean`, `x` |
| Chest | +1 step | | `twist`, `turn` |
| Striking part (hand; for a kick the foot) | +1-2 steps | on contact | `fx`, `fy` (kick: `ffx`, `ffy`) |
| Off hand | with the chest, opposite way | 1 key after contact | `bx`, `by` |
| Head | last | 1 key after the chest | `hx`, `hy` |
| Weapon | after the hand | 1 key after the hand | `sa` lags the hand's turn |

## How to build it

```js
const SINK = { ...GUARD, crouch: 5, lean: -1 };                    // hips only: hand fields untouched
const WIND = { ...SINK, crouch: 6, lean: -4, twist: -0.5, fx: -8, fy: -22, bx: 15, by: -27, hx: 1 };  // now the hands
...
const PRESS = { ...STRIKE, x: 9, lean: 8, fx: 23, hx: 2 };          // after contact: body and head arrive late
const OVER = { ...GUARD, crouch: 2, lean: -1, fx: 3, fy: -28 };     // past the guard
const REST = { ...GUARD };                                          // settle
```

- **Lead**: a key that changes only the leading part's fields, one or two steps before the key that moves the rest.
- **Follow**: on the key where the main part stops, keep the trailing part's fields at their previous values; move them on the next key.
- **Overshoot and settle**: one key 1-2 px past the resting pose, then ease `"out"` into rest over 250-400 ms (3-4 steps). Amplitudes shrink: 3, 2, 1, 0 px.
- **Hanging things** (weapon tip, cloth, hair): stay where they were on the first drawing of a move and catch up one drawing later; lag 1-2 drawings per link.

## What "done" looks like

In the output of pixel-motion-review:

- `first drawing each part moves on`: hips at least one drawing before hand; feet later still.
- After the contact drawing, at least one part (head, off hand) still moves on a drawing where the striking part does not. (The `head` in `measure` ignores `hx`, `hy`: check a late head on the strip.)
- `Settling after`: 2 or more drawings, 250 ms or more.
- `Back past its resting place on the way home`: 1-2 px.

## Common mistakes

| Mistake | Fix |
|---|---|
| "Skipped twist to save rounds" | The hip key is one line; it is the cheapest thing that adds weight |
| Lead of 1 px | Under 2 px does not read; hips drop 2-4 px |
| Everything settles together | Let the head arrive one key after the chest |
| Overshoot bigger than the move | 1-2 px for one drawing |
