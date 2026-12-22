> **STATUS (2026-12-22): superseded by SKYBOUND 2.0 — STREET BRAWLER.**
> The flight game described below (v0.1–v1.0) has been retired and its code
> deleted. The active design + frozen contracts are in
> [skybound-brawler.md](skybound-brawler.md). This file is kept for history.

# SKYBOUND — design & module contracts

A browser GOTY candidate: you are Nova, a kid with a rocket-cape who flies
through a neon canyon city. 90-second runs. Thread rings, smash billboards,
near-miss towers, rescue falling drones, chain combos. Bank shards between
runs, upgrade, beat your best. Fun in the first 10 seconds or it failed.

Inspiration: the viral Three.js physics clips (verlet cloth, springy bodies,
debris) — we bake those feels in natively, no physics engine download:
verlet cape, spring-damper flight, sphere-vs-AABB collision, debris shards.

## Engine / deploy decisions (frozen)

- **Three.js 0.187**, vendored at `apps/skybound/three.module.min.js`
  (copied from lumen-drift; same version, zero CDN risk, works offline).
- **Zero npm/build.** ES modules, relative imports — same as every app in
  this repo. `scripts/build.sh` already copies `apps/*/ ` into `dist/`.
- Deploy = merge `skybound` → `main` → GitHub Pages at `/skybound/`
  (apps.ruivo.dev/skybound). Portal card added in SB-007.
- Custom lightweight physics only. No Rapier/WASM: keeps the app static,
  fast, and reviewable. All physics is spring/verlet/AABB math we own.
- Audio: WebAudio synth (no assets). Art: procedural + instanced meshes.
  External CC0 models are a *researched follow-up* (SB-008), not a blocker.

## Files & ownership (one thread, one file — no collisions)

| File | Owner item | Responsibility |
|---|---|---|
| `apps/skybound/index.html`, `styles.css`, `main.js` | SB-001 | Renderer, chase camera, HUD/menus, run loop, score/combo/timer, input (keys+touch+gamepad), wiring |
| `apps/skybound/hero.js` | SB-002 | Hero model+limbs, flight model, dash, verlet cape, hero-vs-world collision response |
| `apps/skybound/world.js` | SB-003 | City canyon (instanced towers), ground, rings course, smashable billboards/crates, colliders, rescue drones |
| `apps/skybound/fx.js` | SB-004 | Particles, debris bursts, shockwaves, speed lines/FOV kick/shake helpers, WebAudio synth SFX (`Sound` class) |
| `apps/skybound/meta.js` | SB-005 | localStorage meta: shards, upgrades (thrust/dash/magnet), best scores, daily seed. Pure logic, no DOM |

Stubs for every file already exist and run. Fill your file; do not edit
another thread's file. Contract changes = report to orchestrator.

## Frozen contracts

```js
// hero.js
export class Hero {
  constructor(scene)            // builds group; this.group, this.position (Vector3), this.velocity
  reset()                       // spawn point, zero velocity
  update(dt, input, world)      // input={mx,my,thrust,dash(pressed edge),brake}; world.collideSphere(pos,r,normal)->bool
  // main assigns: hero.onEvent = (kind, data) => {}  kinds: "dash" | "wallHit" | "nearMiss"
  get dashReady01()             // 0..1 cooldown refill, for HUD meter
  upgrades = { thrust:1, dash:1 } // multipliers set by main from meta
}

// world.js
export class World {
  constructor(scene)
  reset(seed)                   // rebuild course layout for seed
  update(dt, t, heroPos)        // spins rings, bob drones, debris pool
  collideSphere(pos, radius, outNormal) // -> true if pushed out; AABB towers + ground plane y>=0
  rings = []                    // { pos:Vector3, mesh, taken }
  drones = []                   // { pos, mesh, state } rescue targets
  colliders = []                // AABBs {min,max} (debug/perf)
  onRing, onSmash, onRescue     // callbacks assigned by main: (item) => {}
  bounds = { x: 220, z: 220, top: 90 }
}

// fx.js
export class FX {
  constructor(scene, camera)
  burst(pos, colorHex, n=24, speed=8)
  shockwave(pos, colorHex)
  update(dt)                    // particles, debris, rings-of-light
  kick(amount)                  // camera shake impulse (main applies w/ its camera too)
  speedFov(speedNorm)           // returns fov offset helper value main may use
}
export class Sound {
  resume(); setMuted(b)
  pickup(step) smash() dash() rescue() ui() gameOver()
}

// meta.js  (pure, no DOM, no three)
export const UPGRADES = [ {id:"thrust", name, desc, baseCost, costs:[...]}, ... ] // thrust, dash, magnet
export function loadMeta()      // -> { shards, levels:{thrust,dash,magnet}, best, scores:[], muted }
export function saveMeta(m)
export function addScore(m, score, dateStr) // keeps top 5, returns rank or -1
export function dailySeed()     // YYYYMMDD int
export function mulberry32(seed) // seeded rng for world layout
```

Input shape from main: `mx,my ∈ [-1,1]` (screen-relative strafe/lift),
`thrust` held = forward boost along facing/camera forward projected,
`dash` = edge-triggered, `brake` held = air brake.

## Game feel targets (the whole point)

- First ring reachable in <3s from spawn; first dash available immediately.
- Cape must ripple with velocity + turns (verlet, 8×6 grid, wind from
  velocity). Hero leans into acceleration; arms trail, legs kick when idle.
- Dash: FOV kick +8°, speed lines, whoosh, cape snaps. Cooldown 2.2s (upgradable).
- Smash: billboard breaks into 10 debris chunks with gravity + spin, +combo.
- Near-miss (<2.2u from a tower surface while fast): +points, tick sound.
- Combo: each pickup/smash/rescue within 3.5s window ×1, decays; multiplier
  shown big. Magnet upgrade pulls rings/drones pickups toward hero.
- Chase camera: spring lag, looks ahead of velocity, banks on turns, shake
  on smash/wall hit. Never clips far plane; soft-follow on mobile.
- 60fps on a mid phone: instanced towers, pooled particles/debris, no
  per-frame allocations in hot loops (reuse temp vectors).

## Run structure

90s timer. Score = rings×100 + smashes×150 + rescues×300 + near-miss×50,
all × combo multiplier. Shards earned = score/25 banked at game over whether
finished or crashed (wall hit at speed = crash ends run early? No — wall hit
kills combo + slowdown; run always lasts 90s unless timer ends it. Keep it
kind: addiction > punishment.)

## Worker environment rules (approval-prompt avoidance)

Worker threads run `full-access`, but the harness still prompts once per
session for any path **outside the worker's own worktree** (shared temp
dir, `/tmp`, sibling worktrees) — and no tool can approve those prompts
for the user. Therefore: all scratch (screenshots, harnesses, temp
files) goes in `.sb-scratch/` inside your own worktree (untracked, never
commit it), and launches pass `runtimeMode: "full-access"` explicitly.
Orchestrator reads `.sb-scratch/` artifacts directly from the worktree.

## Verification per thread

`bash scripts/build.sh` passes; serve `dist/` and screenshot your module in
action (headless Chrome via your own tooling if available); report fps if
measurable. Each thread: set its backlog item to `in-review` with SHA+tests.
