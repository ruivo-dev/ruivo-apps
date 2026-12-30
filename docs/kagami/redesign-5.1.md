# KAGAMI 5.1 — Performance

*The animation-performance pass, driven by the installed `pixel-motion` skills:
uneven hold sheets, opaque smear drawings before contact, a stricter impact
contract and eased enemy wind-ups. Rules, saves and controls are unchanged.*

## Hold sheets (`js/render.js`)

`HINA_HOLDS` gives every drawing of every hero attack its own hold time
(seconds). `pickAttackFrame` walks the sheet when its length matches the strip,
otherwise falls back to 4.6's uniform split.

| Move | Strip | Pre holds | Active holds | Post holds | Distinct |
|---|---|---|---|---|---|
| light1 | 7f | .015 .015 .020 = .050 | .060 | .034 .024 .012 = .070 | 6 |
| light2 | 7f | .015 .015 .020 = .050 | .065 | .034 .025 .016 = .075 | 6 |
| light3 | 9f | .020 .020 .035 = .075 | .070 .025 = .095 | .055 .035 .017 .013 = .120 | 7 |
| heavy | 10f | .020 .035 .045 .025 = .125 | .065 .050 = .115 | .065 .035 .020 .010 = .130 | 7 |
| cleave | 11f | .030 .055 .040 = .125 | .070 .055 = .125 | .070 .045 .030 .020 .010 .005 = .180 | 8 |
| dashatk | 6f | .012 .018 = .030 | .110 | .055 .045 .030 = .130 | 6 |

The sheet is written before the poses: anticipation frames hold, the frame
before contact (the smear) is a single short beat, contact spans the exact
`active` window, and carry-through/settle holds breathe out. QA asserts totals,
active boundaries, distinct holds (≥5), pickup by midpoint and contact on
`active[0]`.

## Smear drawings (`js/hina.js`, `js/enemies-art.js`, `js/boss-art.js`)

- `heroSmear(spr, o)` draws one opaque, sheared (`skew`), stretched and
  slightly rotated take of the strike cutout — no transparency, no glow.
- Hero strips now carry a smear at `pre - 1`:
  light1/2 frame 2, light3 3-frame coil + smear, heavy 3-frame coil + smear,
  cleave 2-frame coil + smear, dashatk immediate smear.
- Generated yokai set the **last wind-up frame** to a smear of the strike
  cutout; Bell Widow's wind-up ends on a smear of the slam; Ink Crane's dive
  frame 2 is a smear.
- `skew` was added to `heroTransform`, `yokaiTransform` and `bossTransform`.

## Impact contract (`js/game.js`, `js/render.js`)

- **Hitstop tiers**: light `.055 s`, heavy/skill `.095 s`, crit `.120 s`;
  kills `.08 s` + slow-motion `.22 s`; parry `.10 s`.
- **Recoil**: `damageEnemy` / `damageBoss` set `recoilT = recoilDur`
  (`.08/.12/.14`) plus direction and weight. `drawEnemy` / `drawBoss` apply
  `recoilOf(o)` through `drawSprite`'s new `sx/sy`: the body shoves 2 px
  (4 heavy/crit) along the blow and squashes wider + shorter through the
  freeze, then decays (world updates are paused during hitstop so the contact
  frame holds the squash).
- **Impact star off-centre**: `hitFlashStar` sizes drop to 8/11/15 and its
  position shifts to the contact side of the body (`e.x - dirX * min(18,
  6 + r*.25)`); sparks get a `vx` bias away from the attacker.
- **Eased enemy/boss performance**: wind-up `k^1.3` (coil holds, then snaps
  into the smear), strike `1-(1-k)^1.7` (burst out of contact, settle slowly).

## Verification

- `scripts/kagami-qa.mjs` → **46/46 checks, 0 console errors**. New:
  - hold sheets sum to frame data, match strip counts, have ≥5 distinct holds,
    pick each frame at its midpoint, keep contact on `active[0]`, active window
    through `active[1]`, and recovery after;
  - smear frames differ from contact frames on yokai/Widow/Crane wind-ups;
  - impact tiers ordered light < heavy < crit; recoil exists and decays after
    hitstop; star sits ≥3 px off the body centre; recoil weight flags correct.
- `?noart` fallback + main boot smoke-tested; title footer `v5.1 · PERFORMANCE`.
- Review artifacts (untracked in `qa-shots/`):
  `kagami-5.1-before-after-impact.png`, `kagami-5.1-before-after-motion.png`,
  `kagami-5.1-performance-reel.webm` (6.5 s, 60 fps, 1280×720 VP9, verified
  frame-by-frame in Chromium).

## Files changed

- `js/render.js` (`HINA_HOLDS`, `pickAttackFrame`, `drawSprite` sx/sy,
  `recoilOf`, enemy/boss recoil + easing, footer), `js/hina.js` (skew,
  `heroSmear`, rebuilt strips), `js/enemies-art.js`, `js/boss-art.js`,
  `js/game.js` (impact tiers/recoil/star offsets/parry/kill timings),
  `scripts/kagami-qa.mjs` (+3 contracts), `js/main.js` (`ART_VERSION` 51).
- `docs/kagami/redesign-5.1.md`, `architecture.md`,
  `combat-animation-standard.md`, `CHANGELOG.md`, backlog KG-065.
