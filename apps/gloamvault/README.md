# Gloamvault

A browser roguelite: pick a class, fight room to room through a shifting
vault, stack relics, and see how deep you can get before the dark keeps you.

Playable at **https://apps.ruivo.dev/gloamvault/**.

## Stack

- **Phaser 4.3** (vendored at `vendor/phaser.min.js`, UMD build, MIT) -
  scenes, arcade physics, input, tweens, particles.
- **Vanilla ES modules** for the game code. No build step: `scripts/build.sh`
  copies the folder into `dist/` as-is.
- **Procedural everything** - sprites, floor tiles, glow, runes and sound
  effects are generated at runtime (see `src/art.js` and `src/audio.js`).
  No external assets, no dependencies beyond Phaser itself.

## Classes

| Class | Role | Style |
|---|---|---|
| Warden | Bulwark | Heavy melee cleave, shockwave, damage reduction |
| Strider | Skirmisher | Rapid piercing bolts, dagger fan, short dash |
| Emberwright | Hexwright | Homing embers, splash + burn, cinder nova |

## Controls

- Move: WASD / arrow keys, or drag the left half of the screen on touch.
- Attacks fire automatically at the nearest enemy in range.
- Dash: SPACE / SHIFT (brief invulnerability), or the touch button.
- Ability: E, or the touch button.
- Pause: ESC / P.

## Architecture

```
index.html          DOM shell: HUD + all menus/overlays
styles.css          the entire look
src/main.js         wires Phaser, the UI and the event bus
src/bus.js          tiny pub/sub shared by scenes and DOM UI
src/config.js       constants, palette, difficulty curve
src/classes.js      the three classes
src/enemies.js      enemy roster + boss definition
src/upgrades.js     relic pool + weighted roll
src/dungeon.js      procedural floor generation (random walk + BFS depth)
src/player.js       stats, auto-attack, dash, class abilities
src/enemy.js        enemy AI entities + the Vault Sentinel boss
src/art.js          every texture, drawn procedurally at boot
src/audio.js        WebAudio synth SFX + generative music
src/ui.js           menu / HUD / overlays / minimap
src/scenes/BootScene.js
src/scenes/GameScene.js   run orchestration: rooms, combat, loot, floors
```

Save data (banked gloam, best floor, run counts) lives in `localStorage`
under `gloamvault.save.v1`.

## Local preview

```sh
bash scripts/build.sh
python3 -m http.server 8080 --directory dist
# open http://localhost:8080/gloamvault/
```
