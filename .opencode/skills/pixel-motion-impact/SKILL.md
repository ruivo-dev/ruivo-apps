---
name: pixel-motion-impact
description: "Use when a pixel-art animation contains a hit, a landing or any contact - choosing hit-stop, shake, push-back, the contact drawing and what follows it - or when a hit feels soft, a spark hides the body, the strike stops dead on contact, or a heavy and a light hit feel the same. ヒット、着地、接触、ヒットストップ、揺れ、手応えが弱い、火花で体が隠れる、当たって止まる時。"
license: MIT
compatibility: "Animation rules apply to any frame-by-frame pixel art. The scripts need Node.js 18+ and a checkout of patch-gg/pixelfx (MIT); they read files and run shell commands only."
metadata:
  family: pixel-motion
---

# Pixel motion: impact

## Overview

**A hit is three drawings: a clean contact held by the freeze, a carry-through past it, and a recoil.** Baselines already scale hit-stop and shake to the blow. What they leave out is the carry-through (0-1.5 px measured) and they bury the contact under effects.

## Contact contract

Every hit in `act.hits` satisfies all of these:

- It lands on a **new drawing** (the contact key is `"snap"` at the hit's `t`), and that drawing is the clean contact pose: no smear, no after-image.
- The next key carries the striking part **2-4 px past contact** with the body following (lean +2, head last), held 100-270 ms.
- Then a recoil on a different path, a 1 px overshoot past rest, a settle.
- The spark is smaller than the attacker's reach and off the body's outline; the body stays readable through it.

## Scale by weight

| | Light | Medium | Heavy |
|---|---|---|---|
| `stop` | 0.04-0.06 | 0.08-0.12 | 0.13-0.2 |
| `shake` / `amp` | 0.08 / 1 | 0.18 / 2 | 0.3 / 3 |
| `push` | about 1 | 2-3 | 3+ |
| Carry-through hold | 100 ms | 170 | 270+ |
| Sparks | 4-6 | 8 | 12+, plus dust at the feet |

Fighting-game reference: about 9 / 11 / 13 frames at 60 fps for light / medium / heavy. pixelfx warns above 0.3 s.

## Landings and floor hits

A landing is a hit with no target: `{ t, stop: 0.05-0.08, shake, amp, target: false }` plus `dust` at the feet on the same `t`. Light landings take no stop at all, only dust. A heavy landing: `stop: 0.08, shake: 0.25, amp: 2`, six dust puffs a side.

## Second hits

A heavy blow that lands and then thuds (hammer on the floor after the target) is two hits 67-100 ms apart, the second smaller. Never two hits of equal size.

## Engine limits to work with

- The target is drawn solid white for the whole freeze. Keep `flash` short (0.04-0.08) and put sparks beside the target, not over it.
- Everything freezes together, effect included: the effect's contact frame must also look right held still.

## Common mistakes

| Mistake | Fix |
|---|---|
| Strike pose held, then straight home | Insert the carry-through key |
| A large star or ring centred on the fist | Small, offset toward the target, 100 ms |
| Hit `t` between two keys | Contact key and hit share one `t` |
| Same stop for jab and smash | Use the table |

Then run pixel-motion-review: it prints `Carried past the contact drawing` and the drawing each hit lands on.
