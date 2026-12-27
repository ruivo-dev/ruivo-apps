---
name: pixel-motion-weight
description: "Use when a pixel-art character must feel heavy or light - jumps, falls, landings, big weapons, armour, steps and lunges across the floor - or when a motion looks floaty, weightless, skating or sliding, or a heavy version differs from the light one only by being slower. 重さ・軽さ、ジャンプ、落下、着地、大きな武器、足が滑る、ふわふわする時。"
license: MIT
compatibility: "Animation rules apply to any frame-by-frame pixel art. The scripts need Node.js 18+ and a checkout of patch-gg/pixelfx (MIT); they read files and run shell commands only."
metadata:
  family: pixel-motion
---

# Pixel motion: weight

## Overview

**Weight is shown by what the body has to do before and after the fast part, never by the fast part.** Gravity is the same for everyone; a heavy body gets a deeper preparation, a later start of the hands, a harder stop and a longer way back.

## The four checks

### 1. Feet do not slide

In pixelfx the root `x` glides every frame while the pose steps. A planted pose with a moving `x` skates (baselines: 9-12 px).

- Change `x` **only on a `"snap"` key**, so root and pose jump on the same drawing, **or** across a drawing where a foot is in the air (`ffy` or `fby` above the floor; the floor is `-4`, so `-5` or less).
- When the body moves by `dx` and a foot stays planted, that foot's field moves by `-dx` (`ffx: old - dx`).
- An eased lean of 1-3 px is fine. Above 3 px it is a step: draw the step.

### 2. Hips first

The mass starts every move: a key where only `crouch`, `lean`, `x` change, hands unchanged, one or two steps before the hands go. See pixel-motion-secondary.

### 3. Time sits after the effort

| | Light | Heavy |
|---|---|---|
| Preparation | 0-100 ms, 2-4 px against the move | 300-500 ms, hips drop 3-5 px, in stages with a held pose between (a wind-up that rises: sink, heave, top) |
| Blow or fall | same speed | same speed |
| Hold after contact or landing | 60-120 ms | 170-400 ms, the longest hold in the act |
| Way back | one drawing home, 1 px overshoot | slow start (`"in"`), parts return one at a time |

### 4. Holds are alive

A hold longer than 300 ms is two keys 1 px apart (`crouch` +1, hand 1 px), not one frozen drawing. Shorter holds, the carry-through included, stay one drawing. In a one-shot act the engine adds its own 1 px breath every third of a second to any hold over 0.4 s.

## Jumps and falls

| Beat | Drawing | Hold |
|---|---|---|
| Squash | `crouch` 5-6 with the near foot under its hip (`ffx: -2`); the far foot 2 px wider (`fbx: 7`); hands low and back. Deeper, or with the near foot back, the thigh reaches the floor: a kneel | light 100-120, heavy 250 |
| Take-off stretch | `crouch` 0, `toeF` and `toeB` with root `y: -3` (the toe flags alone push the toes under the floor), arms thrown up along the line | 33-50, one drawing, `"snap"` |
| Rise | heights 0, 5/9, 8/9, 1 of the apex (gaps 5 : 3 : 1, big first). A heavy jump drops the middle two: one rise drawing (tested root `y`: stretch -3, rise -8, apex -10, fall -6) | 83 each |
| Apex | knees tucked, arms level | 117-133, never longer than the landing squash |
| Fall | heights 1, 8/9, 5/9, 0 (gaps 1 : 3 : 5), legs reaching down, **arms trailing up but bent** (a straight raised arm is the lightest tone and reads as a stick). A heavy jump: one fall drawing | 83 each |
| Landing squash | 1 `crouch` deeper than the take-off squash (tested 6 and 7), near foot still under its hip, hands forward | light 133-150, heavy 283-333: the longest hold of the act |
| Recover | overshoot standing height by 1 px, settle | 250-400 |

Rise and fall must not mirror each other: on the way up the arms lead upward, on the way down they are left behind above the shoulders. Baselines mirrored them and drew no stretch at all.

## Common mistakes

| Mistake | Fix |
|---|---|
| Heavy = every hold longer | Same blow, same fall; only preparation and recovery grow |
| Heavy jump as high as the light one | Lower apex (about half), same gravity, so fewer air drawings and less time in the air |
| A smear painted on the take-off | None: the stretch drawing is the smear. A painted streak reads as a blade |
| A long dead tail of identical standing drawings | End on the settle; cut the rest |

Then run pixel-motion-review: it flags skating and prints which drawing each part starts on.
