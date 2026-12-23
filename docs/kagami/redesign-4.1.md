# KAGAMI 4.1 — It Moves, It Hits, It Reads

*The animation / combat / art iteration on top of the 4.0 remake. Same scope,
same flow, same save key (`kagami_v4_save`); no new systems.*

4.0 proved the fight worked. 4.1 is the pass that made it move like a game:
every actor got real animation strips, every swing got a solid slash and a
reason to aim, and the three courts got depth, props and cleaner VFX.

## Animation

All actor art moved from single poses to baked frame strips, generated at
boot by the same deterministic vector-pixel rasteriser (no external sheets;
image generation was still unavailable).

- **`js/hina.js`** replaces the old 10-frame sheet with full strips for
  `sakura` and `ink` palettes: idle ×6 (breathing, blink), run ×6, light 1/2/3
  ×3, heavy ×3, cleave ×3, dash-attack ×2, cast ×2, parry ×2, flip ×2, hurt.
  Head is built back-hair → face → fringe/side locks so the face, irises and
  highlights stay visible; ponytail, haori, ribbons and blade all move with
  their pose. **`thief`** gets its own 11-group palette set for the Mirror
  Thief.
- **`js/enemies-art.js`**: chochin (idle/chase/windup/strike), kasa
  (idle/chase/windup/strike/open), sumi (idle/run/windup/strike), koi
  (swim/idle/windup/strike), oni (idle/step/windup/strike).
- **`js/boss-art.js`**: Bell Widow calm + rage (idle ×4, windup ×3, strike
  ×3) with a widened 204 px canvas so the mallet never clips; Ink Crane calm
  + rage (fly ×5, dive ×2).
- **`js/icons.js`** pulled the 12 skill icons out of the sprite grab-bag.
- **`js/sprites.js`** exposes `anim` groups (plus the old flat aliases for
  compatibility), lazy tint copies and a 5-step `getDissolve()` used for
  death dissolves.
- **`js/render.js`** picks frames from live state and time: idle blink and
  sway, run cycle, attack windup/contact/follow-through, enemy windup raised
  before the telegraph fires, strike, stagger wobble, swim/run/step loops.

## Combat

- **Auto-aim**: standing light attacks, charged heavy releases and skills
  snap to the nearest target within reach; moving attacks keep movement aim.
  Keyboard combat no longer whiffs because a foe stood a few degrees off.
- **Parry → Riposte**: a perfect parry opens a 0.85 s riposte window. The
  next attack deals ×1.75, adds heavier hitstop/shake, a white ring burst,
  a `RIPOSTE` callout and a gold damage number. You can buffer a light
  straight out of the parry freeze.
- **Juggle bonus**: airborne foes (`z > 3`) take +12 % damage, so launches
  and full clears are worth chasing.
- **Launchers + dissolves**: kills pop the target up with stronger knockback
  and slow-mo; corpses keep their z physics, land in dust and dissolve in
  pixel steps instead of popping out.
- **Frame data & movement**: move 216 px/s (accel 3000, friction 2800), dash
  790 px/s, light 0.20/0.21/0.32 s, heavy 0.40, cleave 0.46, dash-attack 0.30;
  dash i-frames 0.01–0.125 s.
- **Hit feel**: hitstop raised to 0.05 / 0.075 / 0.09 (crit), warm flash
  overlay capped at 0.1, hit tint capped at 0.58–0.6, solid white-cored
  pixel crescents, tapered line slashes with impact diamonds and outer speed
  arcs.
- **Early waves** in Shrine and Bamboo got extra bodies so the first minute
  is a fight, not a queue.

## Art

- **Arena enrichments** (`js/art.js`): Shrine gains processional nobori
  banners, guardian fox statues with vermilion bibs, an old sakura tree at
  the shoulder, puddles and moss; Bamboo gains a weathered torii in the
  grove, three moonlit mist shafts, jade-foxfire pools, floating stepping
  stones and lily pads; Sanctum gains shrine steps to the mirror dais, pillar
  reflection columns, a cold light shaft and rose floor petals.
- **Crisp pixel VFX**: `pixelRing` draws dense solid steps (no dotted
  confetti), `fillEllipseCrisp` / `fillPolyCrisp` alias whole pixels,
  telegraphs are crisp pixel circles, rectangles, lanes and arc sectors with
  progress fills and arrowheads, and parry/slash arcs are solid crescents.
- **Lab**: `dev/art.html` rebuilt with scene mocks (`?v=title|shrine|bamboo|
  sanctum|boss`), per-group animation strips (`?v=cast&g=<group>&z=2`) and a
  boss sheet (`?v=bosses&z=1`).

## Acceptance evidence

- `node scripts/kagami-qa.mjs` → **29/29 checks, 0 console/page errors**:
  the original 25 flow/combat checks plus auto-aim, riposte ×1.75 + callout,
  juggle +12 % and frame-strip/dissolve coverage.
- Review stills in `qa-shots/kagami4-*.png`: clean banner-free shots of all
  three arenas and three bosses, plus `action-light` and `action-cleave`
  showing the new slashes and ring VFX.
- Bot sanity: a simple headless bot clears the Shrine arena in ~9.4 s at
  7/8 petals.
- Title footer bumped to `v4.1 · A PROPER FIGHT`; portal card refreshed with
  the new title still.

## Known limits

- Touch controls still not rebuilt; balance is tuned against a bot, not human
  playtests.
- Generated image art remains blocked on image API balance; all art is
  code-baked behind the same art IDs so it can be swapped later.
