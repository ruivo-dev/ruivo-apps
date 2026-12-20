# Gloamvault - game brief

A browser roguelite by ruivo.dev. Three classes descend into a vault that
rearranges itself; you fight room to room, stack relics, and see how deep you
get before the dark keeps you.

Live at **https://apps.ruivo.dev/gloamvault/** · source `apps/gloamvault/`.

## Engine decision

**Phaser 4.3** (vendored UMD build, MIT).

Researched Dec 2026 across engine comparisons and shipping-studio write-ups:

- For a full 2D browser game, Phaser is the default answer: scenes, arcade +
  Matter physics, input (keyboard/pointer/gamepad), audio, cameras, tweens,
  particles and tilemaps in one maintained framework.
- PixiJS is a renderer only - we would have rebuilt game loop, physics, input
  and scenes ourselves.
- KAPLAY is the fastest prototype path but scales poorly and sits well below
  Phaser on performance.
- Godot/Unity web exports add megabytes and an editor workflow we don't need
  for a static, code-first app in this repo.
- Phaser's Safari/iOS performance is the best of the JS options, which matters
  because this repo deploys to phones as well as desktops.
- The 345 KB gzipped runtime is fine for GitHub Pages, and the UMD build means
  no bundler: `scripts/build.sh` copies the app folder as-is.

## Pillars

1. **Instantly playable.** One click to descend, no account, no download,
   keyboard or touch. 60fps on a laptop and a phone.
2. **Readable chaos.** Auto-attack removes aiming friction; positioning,
   dash timing and ability use are the skill. Everything telegraphs.
3. **Builds, not luck.** Relics stack multiplicatively and change how a class
   plays. Every room should make the next one feel different.
4. **The vault remembers.** Meta currency persists between runs; the map is
   fresh every time but progress is not.

## Core loop

1. Pick a class (Warden / Strider / Emberwright).
2. Enter a procedurally generated floor (random-walk rooms, BFS depth).
3. Clear a room -> doors unlock -> claim one of three relics.
4. Treasure and elite rooms offer better rewards; the Vault Sentinel waits
   at the deepest room.
5. Kill the boss -> descend (harder, richer) or cash out.
6. Die or cash out -> gloam is banked for meta progression.

## Classes

| Class | Role | Attack | Ability |
|---|---|---|---|
| Warden | Bulwark | Melee arc cleave | Shockwave (AoE stun) |
| Strider | Skirmisher | Fast piercing bolts | Dagger Fan (7 bolts) |
| Emberwright | Hexwright | Homing embers, splash + burn | Cinder Nova (14 embers) |

## Systems

- **Relics** (`src/upgrades.js`): 21 stackable upgrades across common/rare/epic,
  weighted offers after every room.
- **Classes** (`src/classes.js`): data-driven stats, attack style, ability.
- **Enemies** (`src/enemies.js`, `src/enemy.js`): chase, kite, bomber, brute and
  a phased boss; scale with floor and room depth.
- **Dungeon** (`src/dungeon.js`): seeded random-walk layout, BFS depth, boss at
  the deepest room, treasure/elite markers.
- **Run orchestration** (`src/scenes/GameScene.js`): rooms, doors, combat,
  loot, upgrades, descend, death, persistence.
- **Presentation**: procedural textures (`src/art.js`), synth audio
  (`src/audio.js`), DOM UI (`src/ui.js`, `styles.css`).

## Tech constraints

- Static site only: no backend, no secrets, no build dependencies beyond
  Phaser. Everything must work from plain files on GitHub Pages.
- App folder is self-contained under `apps/gloamvault/` with relative paths.
- Save data in `localStorage` (`gloamvault.save.v1`); never assume it exists.
- Target: Chrome, Safari (iOS), Firefox; keyboard and touch.
- Keep the initial payload lean - it is deployed alongside other apps.

## Backlog

Work is tracked in `docs/gloamvault/backlog/` (see its README for the
protocol). The foundation slice is GV-001; the next waves are meta
progression, combat depth, room variety, presentation and quality.
