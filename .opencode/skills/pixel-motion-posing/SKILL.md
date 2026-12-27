---
name: pixel-motion-posing
description: "Use when choosing or correcting the key poses of a pixel-art character animation - wind-up, contact, apex, landing, recoil - or when poses look alike, a wind-up reads as standing still, changes are too small to see at sprite size, or left and right sides or rise and fall mirror each other. キーポーズの選び方と直し方、ポーズが似ている、予備動作が見えない、小さいサイズで差が出ない時。"
license: MIT
compatibility: "Animation rules apply to any frame-by-frame pixel art. The scripts need Node.js 18+ and a checkout of patch-gg/pixelfx (MIT); they read files and run shell commands only."
metadata:
  family: pixel-motion
---

# Pixel motion: posing

## Overview

At 24 x 38 px **a pose reads by its outline or not at all**. Each key must change the outline; anything under 2 px is noise. The baseline's own verdicts: "the dip in the first four drawings is subtle and reads almost as a hold", "BREATH is barely visible at this size", "rise and fall arm poses are close to mirror images".

## Every key pose states four things

Write them as the comment above the pose constant.

1. **Line**: one curve from the planted foot through hips and chest to the head (`crouch`, `lean`, `twist`, `hx`). Wind-up and contact bend it in opposite directions.
2. **Outside the body**: at least one hand or foot clear of the torso's outline by 4 px or more. A hand in front of the chest is invisible.
3. **Difference from the previous key**: 40 % or more of the picture changes on a storytelling key (pixel-motion-review prints `changed`). In-betweens change 10-20 %.
4. **Asymmetry**: the two hands at different heights, the two feet at different distances; never the same pose mirrored for rise and fall or for out and back.

## Sizes that read on the stock body

| Thing | Minimum | Strong |
|---|---|---|
| Wind-up against the move (hand) | 4 px | 9-16 px |
| Hip drop for effort | 2 px | 4-6 px |
| Lean | 2 | 4-6 |
| Head lag (`hx`, `hy`) | 1 | 2 |
| Breathing, settle | 1 | 1 |

Arms reach about 15 px from the shoulder (y near -29), legs 17 px. To reach further, move the body (`x`, `lean`) instead of asking the arm.

## The poses of a strike

| Key | What the outline does |
|---|---|
| Wind-up | Everything goes the other way: weight on the rear leg, striking hand (or the kicking leg's knee) behind the body's outline, off hand out toward the target |
| Contact | Longest line of the act: striking arm straight, rear leg straight, off hand thrown back past the hip, head down the line |
| Carry-through | The body catches up with the hand: more lean, 2-3 px past contact, head last |
| Home | A different, lower path than the way out |

## Common mistakes

| Mistake | Fix |
|---|---|
| Changing five fields by 1 px each | Change two fields by 4 px |
| Wind-up across the face | Beside or above the head |
| Contact pose with a bent, comfortable arm | Straighten it; step the body in if it cannot reach |
| Same arms on the way up and the way down | Arms lead the rise, trail the fall |

Next: pixel-motion-timing gives each of these poses its hold.
