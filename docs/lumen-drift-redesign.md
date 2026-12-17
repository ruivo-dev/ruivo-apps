# Lumen Drift redesign

Status: planning · started 2026-12-17 · owner: orchestrator thread

The game looks pleasant but does not yet feel like a game you want to play.
This document is the makeover plan: what is wrong, the pillars, and the
workstreams. It supersedes the "polish" mindset of
`docs/lumen-drift-workstreams.md` (which stays as history).

## 1. Honest diagnosis

**Feel / controls**
- The ship is always moving forward at 17-24 u/s. You cannot stop, hover,
  look around, back up or orbit. Exploration is impossible; everything
  streams past.
- Controls are arrow keys + drag-anywhere. Mobile is one undifferentiated
  drag; no separate look/steer, no boost/brake buttons, no gamepad.
- The chase camera is fixed. You cannot look to the side while flying.

**Gameplay**
- The loop is thin: fly, touch lights, deliver to shrines. No goals,
  challenge, risk, progression or reason to explore.
- Nothing surprises the player after the first minute.

**World / map**
- Biome transitions are palette blends; you cannot tell where you are or
  that a new region began.
- The minimap is abstract dots; no region names, no route, no sense of map.
- Structures are anchored deterministically but read as randomly dropped:
  wrong orientation to the river, poor grounding, odd scale next to flora.

**Visuals**
- Procedural primitives with one toon material. The palette is lovely but
  everything has the same soft, small, glowing silhouette.
- There is no art direction document, so each thread invents its own look.

**Tech**
- One 2.8k-line `app.js` plus modules; no formal engine. Three.js is a
  renderer, not an engine: no scene management, physics or input layer.

## 2. Engine question

Three.js (current) | Babylon.js | PlayCanvas | Godot 4 (web export)

Known trade-offs to verify in the spike (LD-026):
- **Three.js**: tiny, flexible, already ours; we build the game systems.
- **Babylon.js**: batteries-included 3D engine (physics, input, audio,
  optimization), heavier payload.
- **PlayCanvas**: engine + editor, web-first, strong for teams.
- **Godot 4 web export**: real game editor, but a multi-MB WASM download,
  slower cold start and awkward deployment to GitHub Pages.

Recommendation to validate: **keep Three.js** and adopt small focused
libraries if needed (e.g. a physics or input helper), because the problem is
game design, not rendering. Rewriting on another engine would cost weeks and
not fix "it is not fun".

## 3. Pillars (what "very good" means)

1. **Freedom first** - stop, hover, look, reverse, explore. The world exists
   to be discovered, not merely flown through.
2. **Readable world** - distinct regions, clear transitions, landmarks you
   can navigate by, a map that means something.
3. **A loop with intent** - every session has a goal, a risk and a reward
   (e.g. bring light to a dark region: find shrines, deliver, the region
   blooms; storms or shadow creatures add pressure).
4. **One cohesive art direction** - a short style guide every asset follows.
5. **Smooth everywhere** - 60 fps on a phone, controls that feel good with
   thumbs, keyboard and gamepad.

## 4. Workstreams (backlog LD-026+)

| ID | Workstream | Summary |
|----|------------|---------|
| LD-026 | Engine spike | Evaluate Three.js / Babylon / PlayCanvas / Godot web; recommend with evidence |
| LD-027 | Controls overhaul | Desktop (WASD + mouse look, gamepad), mobile (left stick, right look, boost/brake/hover buttons), remap UI |
| LD-028 | Flight model | Momentum, hover, brake, reverse, vertical thrust; tuned and testable |
| LD-029 | World & map clarity | Region identity, visible transitions, landmarks, map labels |
| LD-030 | Structure placement v2 | Orient to river, ground properly, sensible scale/spacing |
| LD-031 | Core loop redesign | Goals, progression, risk/reward; design doc + prototype |
| LD-032 | Art direction + assets | Style guide; Blender/glTF pipeline or procedural v2 |
| LD-033 | Mobile perf budget | 60 fps target on phone viewport, device budget |
| LD-034 | Onboarding | First 60 seconds, tutorial prompts |
| LD-035 | Meta progression | Unlocks/profile; may depend on backend (LD-008) |

## 5. Waves

- **Wave 1 (now)**: LD-026 engine spike (docs only), LD-027 + LD-028
  controls/flight, LD-029 + LD-030 world/map/structures, LD-031 loop design
  + prototype. Each in its own worktree and T3 thread.
- **Wave 2**: LD-032 art direction (after the loop prototype shows what the
  game is), LD-033 mobile budget, LD-034 onboarding.
- **Wave 3**: LD-035 meta progression, backend (LD-008), release 1.0.

Merge order matters: the loop prototype (LD-031) and the engine
recommendation (LD-026) inform the others; nothing bans changing direction
after wave 1 review.
