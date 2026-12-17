# Browser engine evaluation (LD-026)

Status: research spike, docs only · date 2026-12-17 · branch `ws16-r`
Question: should Lumen Drift stay on Three.js, or move to Babylon.js,
PlayCanvas or Godot 4's web export?

Method: web search was unavailable, so this reads primary sources directly
with webfetch (official docs, npm registry metadata, GitHub repositories) and
measures the game's own code in this worktree. No prototype was built and no
engine was benchmarked on a device; performance statements below are
evidence plus clearly-labelled estimates.

## TL;DR

**Stay on Three.js.** The game uses Three.js as a renderer and nothing more
(no physics, no asset pipeline, no editor dependency), it already ships in
~1.2 MB with a sub-200 KB gzipped core, and the four-engine comparison says a
move would cost weeks of rewrite to buy engine features this game does not
need yet. Godot 4 is the worst fit for a GitHub Pages, instant-load web toy:
its web export is a WebAssembly engine with a ~40 MB uncompressed wasm
module (4.3 numbers) restricted to the Compatibility renderer. Babylon and
PlayCanvas are credible engines, but they are the right answer only when a
different requirement appears (physics/XR/networking for Babylon; a visual
editor and team pipeline for PlayCanvas).

Revisit only if one of the triggers in §8 happens.

## 1. What the game actually is

Measured in this worktree (`apps/lumen-drift/`):

| Fact | Value |
|---|---|
| Game code | 12,338 lines of vanilla ES modules (`app.js` 2,980 + 8 modules) |
| Renderer | Three.js r160, vendored as `three.module.min.js` |
| Three.js payload | 670,681 bytes minified · 166,250 bytes gzip -9 |
| Our JS payload | `app.js` 108,979 bytes · 29,656 bytes gzip -9 |
| Whole app folder | 1.2 MB |
| Built site (`dist/`) | 1.3 MB (portal + apps) |
| Custom shaders | 22 `THREE.ShaderMaterial` instances (GLSL written in-repo) |
| Geometry | 100% procedural builders (`SphereGeometry`, `TubeGeometry`, `LatheGeometry`, `ExtrudeGeometry`, …) |
| Assets | none (no glTF, no texture files; `CanvasTexture`/`DataTexture` generated at runtime) |
| Instancing | 6 `InstancedMesh` uses |
| Physics | none; hand-rolled flight and collision code |
| UI | DOM/HTML + CSS HUD, minimap drawn on canvas |
| Audio | Web Audio API synthesis (`AudioContext`), no audio files |
| Persistence | `localStorage` |
| Deploy | GitHub Actions → static artifact → GitHub Pages (`main`), no server, no custom headers |

Implication: the only engine service consumed is **rendering + math**. The
"engine" (streaming world, spawning, gameplay, HUD, audio) is our own code.
The deepest coupling to Three.js is the 22 hand-written GLSL shaders.

## 2. Criteria

For this game the criteria, in order of weight, are:

1. 3D open-world flight with procedural streaming (draw calls, culling,
   chunk generation, no loading screens).
2. Mobile browsers (touch, memory, GPU budget, no header tricks).
3. GitHub Pages static deploy (no server, no COOP/COEP headers).
4. Bundle size and cold start (a link should open instantly).
5. Ecosystem and long-term maintenance.
6. Learning cost and migration cost for the existing code.

## 3. The four options

### Three.js (current)

Primary sources: [three.js README](https://github.com/mrdoob/three.js),
[npm registry](https://registry.npmjs.org/three/latest), this repo.

- Kind: a 3D **library** ("The aim of the project is to create an easy-to-use,
  lightweight, cross-browser, general-purpose 3D library"), MIT, WebGL and
  WebGPU renderers plus `examples/jsm` addons.
- Ecosystem: 121.5k stars, 37.3k forks, 48,925 commits on `dev`; npm `three`
  0.187.0 with a 21.0 MB unpacked package (includes examples/docs/tests, not
  what you ship).
- Has: renderer, scene graph, math, animation, audio primitives, WebXR,
  loaders, post-processing addons.
- Does not have: physics, an input layer, an asset/scene streaming system,
  a game editor workflow. That is why this game has its own modules for all
  of it.
- Fit: best possible payload and cold start (already 670 KB / 162 KB gzip);
  static hosting is trivial; mobile is plain WebGL2, the same constraint as
  any web engine. Learning cost for the team: zero.
- Risk: we own every system; `app.js` is 2,980 lines and growing.

### Babylon.js

Primary sources: [Babylon docs](https://doc.babylonjs.com/),
[ES6/tree-shaking docs](https://doc.babylonjs.com/setup/frameworkPackages/es6Support),
[npm registry](https://registry.npmjs.org/%40babylonjs%2Fcore/latest),
[GitHub repo](https://github.com/BabylonJS/Babylon.js).

- Kind: a full 3D **engine and framework** ("powerful, beautiful, simple, and
  open game and rendering engine"), Apache-2.0, TypeScript-first.
- Ecosystem: 26.7k stars, 3.8k forks, 48,221 commits; `@babylonjs/core`
  9.40.0 weighs 75.7 MB unpacked across 10,190 files (dev surface, not the
  shipped bundle).
- Bundle evidence: the ES6 docs' basic example is "about 700Kb versus 2.3Mb
  before" with tree shaking. So a minimal Babylon scene is roughly the size of
  our entire current Three.js renderer before our game code.
- Has: engine, scene graph, physics (Havok), GUI, inspector, audio, input,
  XR, glTF pipeline, node material editor.
- Fit: strong for mobile web and static hosting. Migration means porting all
  geometry builders, materials and 22 shaders to Babylon's material/engine
  plumbing. Estimate in §6.

### PlayCanvas

Primary sources: [PlayCanvas docs](https://developer.playcanvas.com/),
[standalone engine guide](https://developer.playcanvas.com/user-manual/engine/standalone/),
[bundle size/tree shaking](https://developer.playcanvas.com/user-manual/engine/bundle-size/),
[npm registry](https://registry.npmjs.org/playcanvas/latest),
[GitHub repo](https://github.com/playcanvas/engine).

- Kind: web-first **engine + browser editor**, MIT. ECS architecture, WebGPU
  and WebGL2, tree-shakable ES modules (`sideEffects: false`), `AppBase`
  registers only the component systems you list.
- Ecosystem: 17.5k stars, 2.1k forks, 14,320 commits; npm `playcanvas` 2.25.0
  is 54.6 MB unpacked across 4,384 files.
- Has: ECS, editor, physics (ammo), audio, input, XR, UI, asset pipeline,
  post-processing.
- Fit: the editor and team workflow are the real product; this project works
  code-first in git, so the main benefit would go unused. Migration cost is
  higher than Babylon because the architecture changes (ECS + shader chunks).
  Estimate in §6.

### Godot 4 web export

Primary sources:
[Exporting for the Web](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html),
[Optimizing a build for size](https://docs.godotengine.org/en/stable/engine_details/development/compiling/optimizing_for_size.html),
[Web Export in 4.3 blog](https://godotengine.org/article/progress-report-web-export-in-4-3/),
[GitHub repo](https://github.com/godotengine/godot).

- Kind: a complete **game engine + editor**, MIT, GDScript/C++ (C# exists
  but cannot export to web in Godot 4, per the export docs).
- Ecosystem: 122.4k stars, 28.0k forks, 88,598 commits.
- Web export facts from the docs:
  - Requires WebAssembly and **WebGL 2.0**.
  - **Compatibility renderer only** on web; Forward+ and Mobile are not
    supported there, and Godot has no WebGPU support yet.
  - Since 4.3 the **single-threaded export is the default and preferred**
    path; threaded export needs `Cross-Origin-Opener-Policy: same-origin` and
    `Cross-Origin-Embedder-Policy: require-corp` headers (or the PWA service
    worker workaround). GitHub Pages cannot set those headers.
  - The docs name **GitHub Pages (gzip)** as a host that compresses on the
    fly, so static deploy works; `.wasm` must be served as `application/wasm`.
  - Mobile web "can run … with some caveats"; CPU/GPU is "at a premium …
    even more so when running a project exported to Web (as it's WebAssembly
    instead of native code)". The docs also warn Safari has WebGL 2 issues.
  - The 4.3 wasm was **~40 MB uncompressed and ~5 MB Brotli** (blog). GitHub
    Pages serves gzip, not Brotli; the docs say wasm compresses to about a
    quarter with gzip, i.e. roughly 10 MB over the wire plus the `.pck`
    (derived estimate from those two sources, not a measurement of 4.8).
  - Export output is `index.html` + `.js` + `.wasm` + `.pck` + splash `.png`.
- Fit: the best editor/tooling of the four, but the worst cold start, the
  most constrained web renderer, and by far the largest rewrite: game logic
  in GDScript, shaders in Godot's shading language, DOM HUD moved into Godot
  Control nodes (or bridged), Web Audio work reworked.

## 4. Comparison for THIS game

| | Three.js (current) | Babylon.js | PlayCanvas | Godot 4 web export |
|---|---|---|---|---|
| Kind | 3D library | 3D engine | ECS engine + editor | Full engine + editor |
| License | MIT | Apache-2.0 | MIT | MIT |
| Latest checked | npm 0.187.0 (we vendor r160) | npm 9.40.0 | npm 2.25.0 | docs 4.8 stable |
| Payload evidence | 670 KB min / 166 KB gzip core (ours) | ~700 KB min for a basic tree-shaken scene (docs) | tree-shakable, no published number | ~40 MB wasm uncompressed / ~5 MB Brotli (4.3 blog) |
| Cold start on Pages | instant (JS only) | fast (JS only) | fast (JS only) | wasm download + compile + pck load; slowest by far |
| GitHub Pages static deploy | trivial | trivial | trivial | works (gzip), threads need headers or PWA |
| Mobile web | WebGL2, our budget | WebGL2/WebGPU, engine optimized | WebGL2/WebGPU, engine optimized | WebGL2 Compatibility only, "caveats", Safari issues |
| Procedural streaming | we build it (already done) | we build it | we build it | we build it in GDScript; engine resource streaming exists |
| Custom GLSL | direct (`ShaderMaterial`) | `ShaderMaterial` (GLSL) | shader chunks / materials | Godot shading language |
| Physics/input/audio/UI included | no / no / primitives / DOM | yes / yes / yes / GUI | yes / yes / yes / UI | yes / yes / yes / Control |
| Editor | no game editor | inspector + node editor | full browser editor | full editor |
| Keeps our DOM/CSS HUD | yes | yes | yes | no (canvas UI or JS bridge) |
| Keeps our Web Audio synthesis | yes | yes | yes | rework / bridge |
| Migration for this game | none | 3-5 weeks (est.) | 4-7 weeks (est.) | 8-14 weeks (est.) |

## 5. Recommendation

**Stay on Three.js, add no engine dependency now.** The evidence:

1. **The bottleneck is game design, not rendering.** The redesign doc's
   diagnosis is controls, world readability, loop, art direction. None of
   the three alternatives fixes "it is not fun", and each removes weeks from
   the workstreams that do.
2. **We consume only the renderer.** Our procedural world, streaming,
   gameplay and HUD are engine-agnostic JavaScript. Swapping the renderer
   would leave most of the value in place but require re-plumbing all of it.
3. **Payload and cold start favour Three.js.** 670 KB minified / 162 KB gzip
   today; a minimal Babylon scene is already ~700 KB min (docs); Godot starts
   with a multi-megabyte wasm download. For a link that should open instantly
   on a phone, this is the deciding practical factor.
4. **GitHub Pages with no server.** JS engines are plain static files. Godot
   works but drags in wasm/pck, MIME requirements and the threads/PWA
   story.
5. **The look lives in 22 custom shaders.** They are portable-ish to
   Babylon, awkward in PlayCanvas's material system, and a rewrite in
   Godot's shading language.
6. **Ecosystem risk is low.** Three.js is MIT, actively released, and has
   the largest 3D-web community (121.5k stars).

What to do instead of migrating: finish the redesign workstreams
(LD-027/028 controls and flight, LD-029/030 world and structures, LD-031
loop, LD-032 art direction), and only add a focused library if a workstream
proves the need (for example a physics helper for flight collisions, or
three's own post-processing addons). The native Gamepad API needs no
library.

## 6. Migration cost estimate

Basis: 12,338 lines, 22 shaders, DOM UI, Web Audio, localStorage, all
procedural geometry, no asset pipeline. Estimates are engineering
judgements for one developer already fluent in the target engine; they
exclude playtesting and polish.

| Target | Work | Estimate | Main risks |
|---|---|---|---|
| Babylon.js | Port renderer bootstrap, geometry builders, 22 shaders to Babylon `ShaderMaterial`, instancing to thin instances, camera/input plumbing; keep DOM UI, audio, storage | 3-5 weeks | shader uniform/attribute differences; engine API surface size |
| PlayCanvas | Re-architect modules into ECS components/scripts, port shaders into its material system, app/asset setup, keep DOM UI, audio, storage | 4-7 weeks | architecture change, editor-vs-code workflow mismatch |
| Godot 4 | Rewrite logic in GDScript, translate shaders, rebuild HUD as Control nodes or JS bridge, rework audio, set up web export + Pages deploy | 8-14 weeks | full language/engine change; web renderer limits; wasm cold start; mobile web caveats |

Doing nothing costs 0 and keeps a working, shipping game.

## 7. What we keep if we stay (and what changes)

Keep:

- Every game module (`app.js`, `world.js`, `ecosystem.js`, `flora.js`,
  `fauna.js`, `structures.js`, `ships.js`, `wind.js`, `gameplay.js`,
  `minimap.js`, `photo.js`).
- The vendored Three.js build and the `scripts/build.sh` + Pages workflow.
- The DOM/CSS HUD, Web Audio synthesis and localStorage progress.

Possible small additions, only when a workstream needs them:

- Native **Gamepad API** for LD-027 (no dependency).
- A small physics helper (or better flight integration) for LD-028/LD-033.
- Three.js addons (`examples/jsm`) for post-processing or controls if photo
  mode or camera work needs them.

Housekeeping, separate from this spike: we vendor r160 while npm latest is
0.187.0. An upgrade is worth its own item; it is not a reason to change
engines.

## 8. When to revisit

- We need a visual editor, collaboration or a designer-led workflow →
  PlayCanvas.
- We need built-in physics, networking, XR or a GUI system for real →
  Babylon.
- The product needs native desktop/mobile/console builds or a non-web-first
  editor → Godot.
- Our own systems layer grows past the renderer (we are effectively writing
  an engine) → re-run this comparison.
- LD-033 (mobile perf budget) fails on Three.js with no fix in reach.

## 9. Sources

- Three.js README and repo: https://github.com/mrdoob/three.js
- Three.js npm metadata (latest 0.187.0, unpacked size): https://registry.npmjs.org/three/latest
- Babylon.js documentation: https://doc.babylonjs.com/
- Babylon ES6/tree shaking (700 KB vs 2.3 MB): https://doc.babylonjs.com/setup/frameworkPackages/es6Support
- Babylon.js npm metadata (9.40.0, 75.7 MB unpacked): https://registry.npmjs.org/%40babylonjs%2Fcore/latest
- Babylon.js repo: https://github.com/BabylonJS/Babylon.js
- PlayCanvas documentation: https://developer.playcanvas.com/
- PlayCanvas engine standalone: https://developer.playcanvas.com/user-manual/engine/standalone/
- PlayCanvas bundle size/tree shaking: https://developer.playcanvas.com/user-manual/engine/bundle-size/
- PlayCanvas npm metadata (2.25.0, 54.6 MB unpacked): https://registry.npmjs.org/playcanvas/latest
- PlayCanvas engine repo: https://github.com/playcanvas/engine
- Godot web export docs: https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html
- Godot size optimization docs: https://docs.godotengine.org/en/stable/engine_details/development/compiling/optimizing_for_size.html
- Godot "Web Export in 4.3" (~40 MB wasm / ~5 MB Brotli): https://godotengine.org/article/progress-report-web-export-in-4-3/
- Godot repo: https://github.com/godotengine/godot
