# Engine research: what should Summit Rush run on?

Date: 2026-12-19 · Status: decided

## The shortlist

| Engine | What it is | Licence | Physics | Editor | Fit for Summit Rush |
|---|---|---|---|---|---|
| **Three.js** | 3D rendering library (scene graph, materials, loaders, postprocessing) | MIT | bring your own | none | **Best fit** |
| Babylon.js | Full 3D engine (physics via Havok, GUI, audio, inspector, playground) | Apache 2.0 | built in | web-based | Strong runner-up |
| PlayCanvas | Engine + collaborative browser editor | MIT engine | ammo.js | browser editor (commercial) | Editor is the point; needs hosted workflow |
| Godot 4 (web export) | Full game engine exported to WASM | MIT | built in | desktop | Heavy web builds, WASM payload, awkward for a static GitHub Pages app |
| Unity WebGL | Full engine exported to WASM | proprietary | built in | desktop | Huge builds, slow first load |
| Phaser 4 / PixiJS | 2D engines | MIT | 2D | none | 2D only |

## Why Three.js wins here

1. **It is exactly the kind of game Three.js is best at**: a custom 3D arcade
   flight game. The gameplay is a bespoke flight model + procedural terrain,
   not rigid-body physics, so Babylon's built-in Havok physics buys us little.
2. **Small, static-friendly footprint.** We vendor two files
   (`three.module.js` + `three.core.js`) into `apps/summit-rush/vendor/`.
   No bundler, no build step, no CDN dependency at runtime - it fits this
   repo's "self-contained static app" model perfectly.
3. **Biggest ecosystem** of examples, GLTF assets and shaders to borrow from.
4. **Fast by default.** The research (browsergaming, html5gamesstudio,
   evonx comparisons, late 2026) consistently finds Three.js the lightest 3D
   option; Babylon is ~10x the runtime, Godot/Unity exports are 10-100x.

Babylon.js would be the pick if we wanted built-in physics, GUI and an
inspector with no assembly - worth remembering if the project grows.

## Our stack choices on top of Three.js

- **No physics engine**: custom energy-based wingsuit model (gravity along
  the flight path, quadratic drag, bank-to-turn). Diving trades altitude for
  speed; flaring trades speed back for altitude. Deterministic and tunable.
- **Procedural world**: value-noise heightfield valley with instanced trees,
  rocks and arches - zero external model assets, tiny download.
- **WebAudio synthesis**: wind and chimes generated at runtime, no audio files.
- **Vanilla DOM HUD** over the canvas.

## Sources consulted

- html5gamesstudio.com - HTML5 3D games guide & engine comparison (Oct 2026)
- browsergaming.com - choosing a browser game stack (Nov 2026)
- app.cinevva.com - PlayCanvas vs Three.js vs Babylon.js vs Unity WebGL (Jun 2026)
- ai-game.dev - web game engine comparison (2026)
- evonx.ai - browser game engines compared (Nov 2026)
- niallarnfield.com - Three.js vs Babylon.js vs PlayCanvas bundle sizes
