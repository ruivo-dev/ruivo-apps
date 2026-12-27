# Abyssfall

A neon casino drop roguelite (the app keeps the `/cometfall/` URL). Drop a
glowing pearl through a table of pegs, break every ward, stack charms and chase
the jackpot.

Live at **https://apps.ruivo.dev/cometfall/**.

## Play

- **Aim**: move the pointer, drag, or ← → / A D
- **Drop**: click, tap, release, or Space
- **Updraft**: N or the button - lifts the pearl toward your aim, limited charges
- **Pause**: Esc
- **Mute**: M
- **Draft**: 1 - 3 to choose, R to reel again for one pearl

Mouse, touch, keyboard and gamepad all work (left stick aims, A drops, X
fires an updraft, Start pauses). Settings for reduced motion, bloom and pixel mode live
in the pause screen.

## Loop

1. Drop a pearl onto the table.
2. Peg hits build one combo multiplier; crystals, wards and bosses charge
   the jackpot meter; wards are the stage objective. At x3+ the cabinet
   glows with fever (visual only).
3. Clear every ward to finish the table, spin the stage slot for a payout,
   then pick 1 of 3 power-ups (or reel again for a pearl). Power-ups stack for
   the run.
4. Tables come in worlds of five; clearing a world boss unlocks the next area
   as a saved starting point on the title screen (with a head start of
   power-ups). Boss tables are three-phase fights with six bosses across the
   worlds: The House slides, The Dealer re-deals guards, The Pit Boss skims
   pearls and magnetizes the wheel, The Shark circles vertically, The Vault
   hides behind a guard shield, and The Collector skims updrafts. Out of
   pearls ends the run; score and chips are banked. You start with 5 pearls,
   2 updrafts and 1 gate refund per table.
5. Spend chips in the Chip Cage on permanent perks and souvenirs.

## Structure

```
index.html          shell + all UI screens
styles.css          HUD, screens, cards, responsive layout
main.js             boot, input, frame loop
game.js             run state machine, scoring, stage flow
view.js             2D canvas pixel renderer (world + effects)
hud.js              pixel-art cabinet HUD (bitmap font, panels, gauges, popups)
titlescene.js       animated pixel-art casino stage behind the title screen
slotart.js          16x16 slot reel symbols shared by the slot and title
sim.js              2D physics on the board plane
stage.js            seeded stage / pattern / boss generation
anomalies.js        per-stage rule twists
upgrades.js         draft pool and run modifiers
icons.js            16x16 pixel sigils for the upgrades
unlocks.js          comet skins and achievements
worlds.js           six areas: stage mapping, themes, head start
rewards.js          combo tiers, slot symbols and payouts
meta.js             save data, worlds unlocked, perks, chips, daily streak
ui.js               DOM HUD and screens
audio.js            synthesized SFX + generative music bed
version.js          version and changelog
```

Pure logic (`sim`, `stage`, `upgrades`, `meta`, `anomalies`, `icons`,
`unlocks`) has no DOM dependency and is covered by
`scripts/test-cometfall.mjs`. The visual and interaction layer is driven by
`scripts/cometfall-qa.mjs` with Playwright.

## Run locally

```sh
node scripts/serve-cometfall.mjs          # LAN dev server, no cache
# or
python3 -m http.server 8080 --directory apps/cometfall
# open http://localhost:8080
```

## Test on a Steam Deck (or a phone)

The Deck is just another browser on your network, so the fastest loop is a
dev server on the Mac and the Deck pointed at it:

1. Put the Deck and the Mac on the same Wi-Fi.
2. On the Mac: `node scripts/serve-cometfall.mjs` - it prints every device URL,
   e.g. `http://192.168.1.86:8080/`.
3. On the Deck, open that URL:
   - **Desktop mode**: Firefox (or any browser) directly.
   - **Gaming mode**: add Firefox/Chromium as a non-Steam game
     (*Add a Non-Steam Game*), then launch it from your library. The right
     trackpad works as a pointer out of the box; with Steam Input you can map
     the left trackpad to the mouse and a trigger to Space for a
     controller-first layout.
4. Edit on the Mac and just reload on the Deck - the server sends
   `cache-control: no-store`, so you always get the latest files.

You can also open the live URL (`https://apps.ruivo.dev/cometfall/`) on the
Deck to test the deployed build. The game is a single 2D canvas, so it is light
on the Deck's hardware.

### Install it as an app (no executable needed)

Abyssfall is a PWA (`manifest.webmanifest` + an offline service worker), so on
the Deck it can launch from an icon instead of a browser tab:

1. In desktop mode, open the live URL in Chrome/Chromium (Firefox on Linux does
   not install PWAs).
2. Use the install icon in the address bar (or menu -> *Install Abyssfall*).
3. It runs in its own window, gets a launcher icon and keeps working offline
   after the first load.
4. To reach it from gaming mode, add its `.desktop` entry (usually under
   `~/.local/share/applications/`) with Steam's *Add a Non-Steam Game*.

A true native binary (a Tauri AppImage) is possible, but it needs a Linux/Rust
build pipeline; the PWA covers the Deck without one.

## Test

```sh
node scripts/test-cometfall.mjs

# headless browser playtest + screenshots (needs playwright-core)
NODE_PATH=/path/to/node_modules node scripts/cometfall-qa.mjs --drops 4 --smart --fast

# real-run balance bot (playwright-core + Chromium)
node scripts/cometfall-runs.mjs --trials 12 --out /tmp/opencode/cometfall-runs.json
```

Useful QA flags: `--stage N`, `--anomaly ID`, `--drops N`, `--smart`,
`--fast`, `--mobile`, `--flow-only`, `--daily`, `--gate`, `--win`, `--reroll`,
`--hot` (fever HUD at x3+), `--boss` (three-phase boss mechanics),
`--progress` (world chooser, souvenirs, House Rules, Daily rule/calendar),
`--ux` (settings, tutorial, Esc/focus behavior), `--fun` (Pip wager, Mab bat, 1/2/3-lane drop plans). Screenshots land in `/tmp/opencode/cometfall-qa`.

## Backlog

`docs/cometfall/backlog` is the task board; regenerate its index with
`node scripts/cometfall-backlog.mjs index`.
