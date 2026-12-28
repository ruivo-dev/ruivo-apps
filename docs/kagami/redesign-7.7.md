# KAGAMI 7.7 — Attuned (access/build inspector + 7.6 judge fixes)

*Combined response to the 7.6 UX (6.4/10), combat (6.3/10) and animation/art
(5.0/10) judge rounds: accessibility/build transparency plus the animation
P0s, attack-economy rebalance and telegraph freeze.*

## Animation/art P0 fixes (from 7.6 judge)
- **Directional strip selector fixed**: `render.js attackDirSuffix()` no
  longer falls back `aimX || 1` (which made straight up/down and 45° aims
  select horizontal strips). Up/down and diagonals now select `*U`/`*D`
  strips; cleave is included and has authored `cleaveU`/`cleaveD` strip sets.
- **Light combo chain carry-over**: chained attacks no longer pop to the
  upright base drawing. For the first hold beat of a buffered follow-up,
  `pickPlayerFrame` draws the previous strip's post-contact follow pose
  (light1→follow-sweep→light2 windup, etc.), including vertical chains and
  the light3→light1 loop. Light strip pre-holds lengthened to make the carry
  pose readable at 60 fps.
- **Cleave baked-swirl collision removed**: generated cleave strips use the
  sweep pose (no baked white ring) so the engine's single orange crescent is
  the only cleave ring. Vertical cleave strips use rise (up) / slam (down)
  contact drawings.

## Combat economy (from 7.6 bombat judge)
- Light chain 11 / 13 / 18 dmg (loops light3→light1), heavy 68, cleave 78,
  dash attack 68. Simulated 10 s DPS on a pinned dummy (60 Hz, including
  hitstop): **light 147.4 < dash 153.0 < heavy 178.5 < cleave 185.8**.
  Heavy/cleave/dash now out-damage light mashing instead of light leading.
- **Telegraph origin freeze**: enemy knockback multiplier during windup and
  strike is now exactly 0 (was 0.08); lunge direction is locked at windup
  start. QA asserts zero drift under 3 consecutive cleaves. Boss knockback
  stays frozen while busy.
- QA contracts expanded to 114 checks: press-tick parry, directional frame
  identity for up/down/45° aims, chain carry-over frame identity, rest-pose
  pivot bounds (≤3 px), windup no-drift geometry, attack kit values.

## Art pack delivery (from 7.6 bombat judge)
- **No mid-run art hot-swap**: if the generated pack finishes loading during
  a stage, it stays pending (`__ART_PENDING`) and is applied on the next
  title/hub/ending screen; the fight keeps the coherent pack it started with.
- **Pack retry**: transient failed images get one retry after 500 ms; per
  image timeout raised 12 s → 18 s. Still all-or-nothing (never mixed packs).

## UX (from 7.6 UX judge, 6.4/10)
- **Pause is now a two-panel screen**: left keeps Resume / Restart / Settings
  / Quit + compact controls; right shows a live **BUILD** inspector with 3
  ART slots (name, level, cooldown, wrapped description) and all owned
  PASSIVES (ranks), plus "PASSIVES STACK ALL RUN · 3 ARTS EQUIPPED".
- **Reduced motion disables screen shake**: render ignores shake when
  settings.reduced is on; toggling reduced motion also switches shake off.
- **Tab is no longer hijacked** by the map binding (M remains map); browser
  focus can leave the canvas.
- **Focus ring**: `#view:focus-visible` shows a 2px gold outline.
- **Screen-reader live region** (`#sr-status`, aria-live polite, visually
  hidden) updated from the game loop with title menu items, hub station
  prompt, dialogue speaker/text, draft choices, stage/HP/enemy count, pause
  build summary, map, dead and ending prompts.
- **Contrast**: `steel1` raised #49708f → #6992b0 (~4.5:1 secondary copy).
- **Desktop portrait hint**: non-coarse portrait windows show
  `ROTATE WINDOW TO LANDSCAPE FOR READABLE TEXT`; coarse portrait still gets
  the rotate overlay; small-window hint stays bottom-center landscape
  <960×540.
- **Copy**: tutorial third prompt no longer teaches `1-3 ARTS` before arts
  exist (`F FORM · M MAP · RED × = DODGE ONLY`); ending duplicate line changed
  to `CLEARS n · THE SKY REMEMBERS YOU`; controls consolidated in pause/map.

## Verification
- QA **114/114**, 0 errors; `?noart` clean; dummy DPS table measured locally;
  generated pack loads/applies at title (`__ART_APPLIED`). Attack contact
  sheet `qa-shots/kagami-7.7-attack-sheet.png`; features sheet
  `qa-shots/kagami-7.7-features.png`. Footer `v7.7 · ATTUNED`,
  `ART_VERSION='77'`.

## Still open (structural 10/10 gaps)
- Hero strips still recycle 2–4 source drawings; baked white slash/rise arcs
  remain in the hero pack; enemy/boss strips are still pose-swap puppets;
  movement has no true 4-way run drawings. Requires reference-locked
  generation or a cutout rig (see `art-pipeline-research.md`) — not solved
  by code alone.
- Branching rooms/shop/event/trial/rest, boon owners/rarity/duos, weapon
  movesets/aspects, remap/gamepad/touch/volume, adaptive audio.
