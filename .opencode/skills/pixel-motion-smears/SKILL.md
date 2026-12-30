---
name: pixel-motion-smears
description: "Use when a limb, fist, foot or body in a pixel-art animation crosses a long distance in one or two frames and reads as a teleport, or when asked for smear frames, distorted or stretched in-between drawings (オバケ, 中割りの歪んだ絵) in the manner of Street Fighter II and other 2D fighting games, or when tempted to use ghost after-images or a glowing streak for speed. スミア、オバケ、中割りの歪んだ絵、瞬間移動に見える速い動き、残像やグローで速さを出したくなった時。"
license: MIT
compatibility: "Animation rules apply to any frame-by-frame pixel art. The scripts need Node.js 18+ and a checkout of patch-gg/pixelfx (MIT); they read files and run shell commands only."
metadata:
  family: pixel-motion
---

# Pixel motion: smears (the distorted drawing)

## Overview

A smear is **one opaque drawing of the limb itself, stretched along the path it travels, shown for one or two frames, and gone before contact**. It replaces the in-betweens; it is not an effect laid over a normal pose.

Baselines got this wrong in two ways: `ghost` after-images (soft light blobs behind the body, "a muddy olive blob"), and a white bar painted on the fist for four frames while the body under it already stood in the strike pose.

## Recipe

1. **Clock.** Put the act's `t = 0` on the smear drawing (effects cannot paint earlier). Contact is the next drawing: `HIT = 1 / meta.fps` for a path up to 28 px, two frames with two different smear drawings for anything longer.
2. **Its own pose.** The smear drawing has its own key, `"snap"`: body already past the middle of the move, leaning into it, one foot off the floor if it steps. Joints may break here (elbow the wrong way, torso too long); nobody sees one frame, everybody feels it.
3. **Paint the limb, stretched.** With `smear.js` (copy it beside the effect as `_smear.js`):

```js
import { smear, jointAt, limbColors, between } from "./_smear.js";
// in create(o):
const to = jointAt(DRIVE, "handN");                         // where the fist is on the smear drawing
const from = between(jointAt(LOAD, "handN"), to, 0.3);      // where it was, pulled in so no tail sticks out behind the back
const colors = limbColors(DRIVE);                           // the body's own two brightest colours and its ink
// in draw(p), front layer:
if (t < HIT) smear(p, from, to, colors, { width: 3 });      // exactly one drawing
```

   Curved paths (hooks, kicks, overhead swings) pass `via: [x, y]`, the point the path bends toward (it passes about halfway to it); `span: [0.75, 0.92]` paints only that stretch of the path, which is how the second smear of a long arc is cut: a smear follows the arc, never the chord. Feet use `"ankleN"`, `"ankleF"`.
4. **Second smear drawing (long paths only).** A second key further along the same path, and the same `smear` call with `span: [0.75, 0.92]` and `width: 2`: only the last stretch of the path, shorter and thinner, collapsing toward the leading end.
5. **Clean contact.** From `t >= HIT` paint no smear. The freeze must hold a sharp, fully drawn contact pose.

## Which kind

| Kind | Looks like | Use for |
|---|---|---|
| Elongated in-between | the limb pulled long along its path | punches, kicks, lunges (the recipe above) |
| Multiples | the limb drawn two or three times along the arc | rapid repeated hits, spins: call `smear` per copy with short paths |
| Trail, dry brush | a thinning wedge behind an edge | weapons: `trace` and the arc-band `smear` in `src/fx/melee/_lib.js` (a different function from this skill's `smear.js`) |
| After-image (`ghost`) | pale copies of the whole body | dashes and teleports only |

## Rules that make it read

- Opaque, in the limb's own paint. Transparency and glow turn it into a light effect.
- Thin where the limb left, full width where it arrives; no wider than the thing smeared (a limb is 3-4 px on the stock body; a hammer head is its own width). The path length that decides one smear drawing or two is the fastest drawn tip's: the weapon head, not the hand.
- `limbColors` reads the whole drawing. With a weapon in hand it returns the weapon's whites: pass the pose without `weapon` to smear an arm.
- 33-50 ms per smear drawing. At 67 ms and above the eye reads the shape and sees a plank.
- Never on the wind-up or the recovery. Slow parts get in-betweens, fast parts get the smear.
- The drawing before it is a held pose (100 ms or more): smear after stillness is what reads as speed.

## Common mistakes

| Mistake | Fix |
|---|---|
| Smear over the finished strike pose | Give the smear drawing its own mid-move key |
| Smear still visible during hit-stop | Stop painting at `HIT`; check a `--step 0.0333` strip |
| `ghost: 1` "for speed" on a punch | Remove it; ghosts are for whole-body travel |
| Tail poking out behind the torso | Pull `from` forward with `between` |

Honest limit: no published source identifies which Street Fighter II drawings are distorted or for how many frames; the durations here follow general 2D-fighter practice and are starting values.

Next skill: pixel-motion-review (fine strip around the blow).
