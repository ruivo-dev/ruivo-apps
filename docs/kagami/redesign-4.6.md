# KAGAMI 4.6 — Tempo

*The combat feel pass: faster frame data, richer animation sheets, new hero
cutouts, impact stars, camera zoom punch, swing ghosts and perfect-dodge
rewards. Gameplay scope, saves and controls are unchanged.*

## Frame data (`js/game.js`)

| Move | 4.5 dur / active | 4.6 dur / active |
|---|---|---|
| light1 | .20 / .055–.12 | **.18 / .050–.11** |
| light2 | .21 / .055–.13 | **.19 / .050–.115** |
| light3 | .32 / .085–.19 | **.29 / .075–.17** |
| heavy | .40 / .15–.27 | **.37 / .125–.24** |
| cleave | .46 / .15–.28 | **.43 / .125–.25** |
| dash attack | .30 / .035–.155 | **.27 / .030–.14** |

Contact still lands on `active[0]`; dash cancels any recovery after the first
active beat; input buffer stays .19 s.

## More animation sheets (`js/hina.js`, `js/enemies-art.js`, `js/boss-art.js`)

- **New hero cutouts** (Bing Image Creator green-screen → keyed, despilled,
  1 px navy outline, 64-colour palette, anchored 224×144):
  - `hero-run-b.png` — opposite-stride run pose; the run strip now alternates
    `hero-run.png` ↔ `hero-run-b.png` across 8 frames with bob/lean/squash.
  - `hero-dash.png` — low crouched sprint pose; new 4-frame `dash` strip,
    used by the dash state and dash-attack pre-frames, with dash afterimages.
  - `hero-hurt.png` — recoil pose; new 4-frame hurt strip.
- **Expanded hero strips**: light1 & light2 5→7, light3 6→8 (2 active),
  heavy 7→9 (2 active), cleave 8→10 (2 active), dashatk 4→6, cast 4→6,
  parry 3→4 (3-stage guard/deflect/push/recover playback), flip 4→6,
  hurt 2→4 (recoil frames driven by `hurtT`).
- **Expanded yokai sheets**: idle 4→6, wind-up 5→7, strike 3→5 (contact,
  carry, follow, settle), plus chase/run/swim/step/open as before.
- **Expanded boss sheets**: Bell Widow idle 5→7, wind-up 5→7, strike 3→5;
  Ink Crane fly 5→8 (full loop in `pickBossFrame`) and dive 4→6, now stepped
  across the dash instead of showing only two dive frames.
- Rage sets reuse the full strips via palette clones.

## Combat juice

- **Hit-star flashes** — every damaging hit pushes a `kind:'hit'` entry into
  `game.slashes`: a crisp four-point star with stair-step diagonal rays and
  orbiting grit, scaled by light/heavy/crit.
- **Camera zoom punch** — `game.zoom` kicks on hits (.014 light, .034 heavy,
  .055 crit), parries (.05), player hits (.04), boss phase transitions (.06)
  and kills (.026–.075); decays exponentially in every tick branch, and is
  forced to 0 when `settings.reduced` is on. World layer zooms around the
  player; HUD stays fixed.
- **Swing afterimages** — active attack windows emit soft contact-pose ghosts
  every .045 s (`soft:true`, lower alpha) so the body and blade smear through
  the hit; dash ghosts now use the dash cutout.
- **Perfect dodge** — passing through an attack during dash/flip i-frames once
  per dash/flip fires `DODGE` text, +4 bloom, a .06 s slow-mo beat, petal
  burst and a steel arc; resets on next dash/flip.

## Verification

- `scripts/kagami-qa.mjs` → **39/39 checks, 0 console errors** (new hit-juice
  contract for star+zoom+ghost, new perfect-dodge contract; strip-count and
  timing contracts updated to the 4.6 values).
- Before/after artifacts in `qa-shots/`:
  - `kagami-4.6-before-after-actions.png` — 4.5 vs 4.6 matched contact frames
    (light chain, heavy slam, cleave, dash, parry).
  - `kagami-4.6-before-after-sheets.png` — hero strip sheets (frames + counts).
  - `kagami-4.6-before-after-foes.png` — yokai/boss wind-up/strike/dive sheets.
  - `kagami-4.6-combat-focus.webm` — 19.5 s focused after-reel (1280×720,
    30 fps, VP9) capturing the new run/dash/attacks, hurt recoil, yokai
    wind-ups, Bell Widow and Ink Crane strips + juice.
- `?noart` fallback, built `dist/` smoke and live smoke verified.
