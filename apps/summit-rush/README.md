# Summit Rush

A wingsuit descent game: launch from the summit of an alpine massif, dive to
build speed, bank through the valley, thread the rings and try not to paint
the rocks. Runs in the browser on Three.js, no build step, no backend.

## Run it

```sh
# from the repo root
bash scripts/build.sh
python3 -m http.server 8080 --directory dist
# open http://localhost:8080/summit-rush/
```

## Structure

```
index.html          canvas, HUD and overlays
styles.css          HUD + menu styling
favicon.svg
src/main.js         boot, game loop, state machine (menu / flying / over)
src/world.js        procedural terrain, height sampling, trees, rocks, arches, rings
src/player.js       wingsuit flight model (glide, drag, bank-to-turn, stall) + input
src/camera.js       chase camera with speed FOV and partial roll
src/sky.js          gradient sky dome with sun glow, fog and lights
src/particles.js    speed-line streaks
src/hud.js          DOM HUD + start/end overlays
src/audio.js        synthesized wind and chimes (WebAudio)
vendor/             vendored Three.js r187 (three.module.js + three.core.js)
ENGINE-RESEARCH.md  why Three.js (2026 engine comparison)
BACKLOG.md          workstream board
backlog/SR-*.md     one file per backlog item
```

## Controls

- `↑` / `↓` (or W/S): pull up / dive
- `←` / `→` (or A/D): bank and turn
- Touch: drag to steer
- `Enter` / `Space` / `R` restarts after a run

## Notes

- Terrain, trees and rocks are procedural - the only "asset" is Three.js.
- `window.__summitRush` exposes `{ player, world, startRun, state }` for
  debugging and automated tests.
