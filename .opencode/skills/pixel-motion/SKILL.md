---
name: pixel-motion
description: "Use when animating a pixel-art character in code (e.g. pixelfx acts, pose keys, sprite frames) - attacks, hits, jumps, landings - or when such a motion looks stiff, floaty, weightless, evenly paced, sliding, or like a slideshow, and before showing any animated act to its reviewer. ドット絵キャラのアニメーションをコードで作る・直す時（攻撃、被弾、ジャンプ、着地）、動きが硬い、ふわふわ、一定のテンポ、滑る、紙芝居に見える時の入口。"
license: MIT
compatibility: "Animation rules apply to any frame-by-frame pixel art. The scripts need Node.js 18+ and a checkout of patch-gg/pixelfx (MIT); they read files and run shell commands only."
metadata:
  family: pixel-motion
---

# Pixel motion (director)

Harness differences (where skills live, how to open an image, what to do without sub-agents): `references/harnesses.md`. A "skill" below means a sibling folder of this set, read as a whole before use.

## Overview

A pixel act looks good when the **time is uneven, the body moves in order, and the fastest part is one deliberately wrong drawing**. Each of those is a department with its own skill. This file only routes.

Untrained acts fail the same way every time (measured on baselines): every drawing held 83 ms, every part starting on the same drawing, a planted pose sliding along the floor, an after-image used in place of a smear, nothing carried past contact.

## Words used in this set

| Word | Meaning |
|---|---|
| department | one skill of this set that owns one concern (timing, posing, weight, smears, impact, secondary, quiet acting, review) |
| act | one animation written as code in pixelfx's format (`meta`, keyed poses, `hits`, an effect layer) |
| key, pose | a keyed set of body fields (`crouch`, `lean`, `fx`, ...) at a time; the body is drawn from them |
| drawing | one distinct picture of the body that stays on screen for a while; a hold is how long it stays |
| step | 1/12 s (83 ms): the rate at which limbs change between eased keys |
| hold | how long one drawing stays (ms); "uneven holds" is the core of good timing |
| `"snap"`, `"out"`, `"in"`, `"line"` | key easings: jump on the key; slow into the key; start slowly; linear |
| smear | one opaque drawing of a limb stretched along its path, shown for 1-2 frames (オバケ) |
| hit-stop (`stop`) | freezing everything for a moment at contact so the hit reads |
| carry-through, overshoot, settle | the striking part going 2-4 px past contact; a part going 1-2 px past rest; the small returns that end the move |
| ghost | pixelfx after-images of the whole body (for dashes, not smears) |
| stock body | pixelfx's default 24 x 38 px figure; all sizes in px are tuned on it |
| baseline | an act written without these skills, measured to find the usual faults |
| flag | a line of `measure.mjs` output marked `FLAG`: a rule the act breaks |
| ツメ | holding and slowing into an extreme pose |

## Order of work

1. **Timing sheet first.** Next skill: pixel-motion-timing. Beats and holds in ms, before any pose.
2. **Key poses.** Next skill: pixel-motion-posing.
3. **Order inside the body.** Next skill: pixel-motion-secondary.
4. **Where the mass is.** Next skill: pixel-motion-weight (always for jumps, landings, heavy weapons, any travel across the floor).
5. **Contact.** Next skill: pixel-motion-impact (any hit or landing).
6. **The fast part.** Next skill: pixel-motion-smears (any limb that crosses the body 12 px or more in under 83 ms; not a jump's take-off, where the whole body moves).
7. **Measure before showing.** Next skill: pixel-motion-review. No act is shown without its numbers.

**An act with no blow** (idle, breathing, a weight shift, a slow turn): use pixel-motion-quiet-acting, in place of the weight, smears and impact steps.

## Engine facts every department relies on (pixelfx 0.3)

| Fact | Consequence |
|---|---|
| Between eased keys the limbs step every 1/12 s counted from the key; root `x`, `y` glide every frame | An eased segment must be a whole number of 83 ms steps, or a 17 ms sliver drawing appears. A root that glides under a stepped pose skates |
| `"snap"` holds the previous pose, then jumps on the key | The only way to get a drawing shorter than 83 ms, and to move the root together with the pose |
| The effect is drawn only from `t = 0` | Put `t = 0` on the first drawing the effect must paint (the smear), not on contact |
| A hit's `stop` freezes body, target and effect alike | Whatever is on screen at the hit is held: it must be the clean contact drawing |
| No scale field in a pose | Squash is `crouch` plus spread feet and hands; stretch is toes, straight limbs and `y` |
| `ghost` paints after-images as light | It is a trail for dashes. It is not a smear |

## Worked example

`example-punch.js` (in this folder) with `smear.js` from pixel-motion-smears is one act that passes every department; each line is tagged with the skill that asked for it. It runs only inside a pixelfx checkout: copy it to `src/fx/<category>/` and copy `smear.js` to the same folder as `_smear.js`. Read it before writing your first act.

## Sources

`SOURCES.md` beside this file lists what the numbers come from and which are unsourced starting values.
