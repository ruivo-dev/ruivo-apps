# Cometfall

A cosmic drop roguelite in Three.js. Aim a comet at the top of a star-peg
vault, let gravity and bounce do the rest, break every ward before your
comets run out, and draft a force between chambers.

Live at **https://apps.ruivo.dev/cometfall/**.

## Play

- **Aim**: move the pointer, drag, or ← → / A D
- **Drop**: click, tap, release, or Space
- **Nudge**: N or the nudge button - kicks the comet, limited charges
- **Pause**: Esc
- **Mute**: M

Mouse, touch and keyboard all work. Settings for reduced motion and bloom
live in the pause screen.

## Loop

1. Drop a comet into the peg vault.
2. Peg hits build the combo multiplier; crystals charge the jackpot;
   wards are the stage objective.
3. Clear every ward to finish the stage, then draft 1 of 3 forces.
4. Descend. Out of comets ends the run; score and stardust are banked.
5. Spend stardust in the Star Forge on permanent perks.

## Structure

```
index.html          shell + all UI screens
styles.css          HUD, screens, cards, responsive layout
main.js             boot, input, frame loop
game.js             run state machine, scoring, stage flow
view.js             Three.js scene, instanced pegs, particles, bloom post
sim.js              2D physics on the board plane
stage.js            seeded stage / pattern generation
upgrades.js         draft pool and run modifiers
meta.js             save data, perks, stardust
ui.js               DOM HUD and screens
audio.js            synthesized SFX + generative music bed
version.js          version and changelog
```

Pure logic (`sim`, `stage`, `upgrades`, `meta`) has no DOM dependency and is
covered by `scripts/test-cometfall.mjs`. The visual and interaction layer is
driven by `scripts/cometfall-qa.mjs` with Playwright.

## Run locally

```sh
python3 -m http.server 8080 --directory apps/cometfall
# open http://localhost:8080
```

## Test

```sh
node scripts/test-cometfall.mjs

# headless browser playtest + screenshots (needs playwright-core)
NODE_PATH=/path/to/node_modules node scripts/cometfall-qa.mjs --drops 4 --smart --fast
```

Useful QA flags: `--stage N`, `--drops N`, `--smart`, `--fast`, `--mobile`,
`--flow-only`. Screenshots land in `/tmp/opencode/cometfall-qa`.

## Backlog

`docs/cometfall/backlog` is the task board; regenerate its index with
`node scripts/cometfall-backlog.mjs index`.
