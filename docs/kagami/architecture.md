# KAGAMI architecture

*How the game is built, who owns what, and the contracts between workstreams.*

---

## 1. Stack

- Static site, **ES modules, Canvas 2D**, no build step, no dependencies.
- Entry: `apps/kagami/index.html` → `apps/kagami/js/main.js`.
- Runs from any static host (GitHub Pages style). All paths relative.
- Internal render target **480 × 270**, integer-scaled to the window.

## 2. File tree and ownership

```
apps/kagami/
  index.html, styles.css        WS-1
  js/main.js                    WS-1
  js/core/                      WS-1  loop, renderer, input, camera, rng, save
  js/world/                     WS-1  room loader, collision, mirror flip, transitions
  js/combat/                    WS-2  player verbs, enemies, bosses, hit feel
  js/entities/                  WS-2  entity base, projectiles, pools
  js/art/                       WS-3  palette, sprite compiler, tilesets, sprites, vfx, ui art
  js/content/                   WS-4  rooms, enemies data, loot, dialogue, boss briefs
  js/systems/                   WS-4  progression, inventory, quests, save data
  js/audio/                     WS-5  music, sfx, mix
  js/ui/                        WS-6  hud, menus, title, touch controls
  assets/                       WS-3  generated reference art only (shipped pixels are code)
  dev/                          everyone: <ws>-lab.html harnesses
```

**Hard rules**

- Only WS-1 edits `index.html`, `styles.css` and `js/main.js`.
- Each workstream edits only its own paths and its own backlog item files.
- If you need a shared file changed, report it; do not edit it.
- Shared contracts live in this document. If something is missing, implement a
  backwards-compatible extension and record the decision in your item Notes.

## 3. Module contracts

### core/render.js (WS-1)

```js
export class IsoRenderer {
  constructor(canvas, { width = 480, height = 270, tileW = 32, tileH = 16 })
  camera = { x: 0, y: 0 };            // world pixels, integer-snapped
  toScreen(wx, wy, wz = 0);           // -> { x, y }
  toWorld(sx, sy);                   // -> { x, y }
  begin();                            // clear, set transform
  end();                              // present
  drawTile(tileset, tx, ty, tz, frame = 0);
  drawSprite(sprite, wx, wy, wz, { flip = false, tint = null, alpha = 1 } = {});
  pushSortKey(x, y, z, id);           // painter's algorithm
}
```

Sort order: `(wx + wy)`, then `wz`, then stable id. 500 draw calls per frame is
the budget.

### core/loop.js (WS-1)

```js
export function startLoop({ update, draw, fixedHz = 60 });
// fixed-timestep accumulator; draw receives an interpolation alpha
export function onInput(handler);    // action names, not keycodes
export const ACTIONS = ['light','heavy','dash','parry','cast1','cast2','cast3','flip','ultimate','pause'];
```

Input is remappable; modules consume `ACTIONS` only.

### world/room.js (WS-1)

```js
export const ROOM_SCHEMA = {
  id: 'shrine_courtyard',
  size: [24, 24],                    // tiles
  layers: {
    living: { ground: [...], walls: [...], props: [...] },
    reflection: { ground: [...], walls: [...], props: [...] },
  },
  spawns: [{ type: 'chochin', at: [6, 9], layer: 'living' }],
  exits: { north: { to: 'shrine_hall', at: [12, 1] } },
  music: 'shrine',
  ambient: ['petals'],
};
export function loadRoom(id);
export function isSolid(tx, ty, layer);
```

### world/mirror.js (WS-1)

```js
export const mirror = {
  layer: 'living',          // 'living' | 'reflection'
  flipCost: 20,             // Luster
  flipping: false,
  canFlip(luster),
  requestFlip(),
  update(dt),
  draw(r, art),
};
```

### combat/player.js (WS-2)

```js
export class Player {
  constructor(world);
  state;                    // 'idle'|'run'|'attack'|'dash'|'parry'|'hurt'|'cast'|'flip'
  hp; maxHp; luster; maxLuster;
  update(dt, input, world);
  draw(r, art);
}
export const FRAME_DATA = { light1: { startup: 4, active: 3, recovery: 6, dmg: 3 }, ... };
```

### combat/enemy.js (WS-2)

```js
export class Enemy {
  constructor(def, world);
  update(dt, { player, world });
  draw(r, art);
}
export const ENEMY_TYPES = { chochin, kasa, sumiNezumi, ... }; // defs come from content
```

### art/palette.js (WS-3)

```js
export const PALETTE = { ink0: '#0b0a12', ..., moon3: '#f2f7ff' };
export function ramp(name);         // dark -> light array
export function shade(color, steps);// palette-aware
```

### art/sprite.js (WS-3)

```js
export function compileSprite(spec);          // rows + palette -> cached canvas
export function drawSprite(ctx, sprite, frame, x, y, opts);
export const SPRITES = { hina: {...}, chochin: {...}, ... };
```

### art/vfx.js (WS-3)

```js
export const vfx = {
  spawn(name, { x, y, dir, tint }),
  update(dt),
  draw(r),
};
```

### content/*.js (WS-4)

Pure data modules, no imports from combat or ui:

```js
export const ENEMY_DEFS = { chochin: { hp: 18, posture: 20, speed: 1.2, moves: [...] } };
export const ROOMS = { shrine_courtyard: { /* ROOM_SCHEMA */ } };
export const CHARMS = [{ id: 'moonthread', name: 'Moonthread', tier: 1, effect: {...} }];
export const DIALOGUE = { kiku_intro: [{ who: 'kiku', face: 'smug', text: '...' }] };
```

### systems/progress.js (WS-4)

```js
export const progress = {
  petalCount, charms, shards, talismansUnlocked,
  load(), save(), grant(itemId), equipCharm(slot, id),
};
```

### audio/audio.js (WS-5)

```js
export const audio = {
  init(),                       // must be called from a user gesture
  sfx(name, { volume = 1, pan = 0 } = {}),
  music(track, { fade = 800 } = {}),
  setVolume(bus, value),         // 'master' | 'music' | 'sfx'
  duck(ms),
};
```

### ui/hud.js (WS-6)

```js
export function drawHud(ctx, state, art);
// state: { hp, maxHp, luster, maxLuster, talismans: [...], combo, rank, boss }
export function drawMenu(ctx, menuState, art);
```

## 4. Game state

```js
const state = {
  scene: 'title' | 'hub' | 'dungeon' | 'boss' | 'gameover',
  player: { hp, maxHp, luster, maxLuster, charms, talismans },
  world: { roomId, layer: 'living' | 'reflection' },
  stage: { id: 'shrine', checkpointId: 'gate', combo: 0, rank: 'D' },
  save: { ... },
};
```

State is plain data. Rendering reads it; systems mutate it through documented
functions only.

## 5. Loop and determinism

- Fixed logic step 60 Hz, interpolated rendering.
- Seeded RNG (`core/rng.js`) for room variation, loot and particles.
- Pause when the tab is hidden. No timers or `setTimeout` in gameplay.
- Particles pooled (512 max). No allocations in `update`.

## 6. Performance budget

| metric | desktop | mobile |
|---|---|---|
| frame | 16.6 ms | 33 ms |
| draw calls | < 500 | < 300 |
| sprites | cached canvases | cached canvases |
| audio voices | 16 | 8 |
| particles | 512 | 192 |

No per-frame `new`, no per-frame string concatenation in hot paths, no
`getImageData` during play.

## 7. Testing and verification

- `node --check` every JS file.
- Each workstream ships `apps/kagami/dev/<ws>-lab.html`: a standalone page with
  mock data that exercises its modules without the rest of the game.
- Browser check for console errors, layout at 1×/2×/3×, and a screenshot when
  the tooling is available.
- Deterministic fixtures for combat frame data and room generation.

## 8. Merge plan

Each workstream pushes its own branch from `main`:

```
kagami/ws1-engine   kagami/ws4-content
kagami/ws2-combat   kagami/ws5-audio
kagami/ws3-art      kagami/ws6-ui
```

Merges are additive (distinct directories). After all six merge, an integration
thread wires `main.js`, HUD, audio and content together and runs the full
playthrough smoke test.

## 9. Pixel-game engineering standard

Adopted from the repo skill `.opencode/skills/pixel-game`. Every engine and
combat thread loads the skill and its references before writing code.

- **Layer stack.** `scene` at art resolution (480 × 270), `light` at ¼
  resolution, `glow` at ¼, `fx` on the art grid, `hud` at native scale.
  Composite once per frame. Glowing art goes on the fx layer, never the lit
  scene.
- **One grid.** `PX` chooses the art pixel size; every position snaps to it.
  `imageSmoothingEnabled = false` everywhere except light and glow upscales.
- **Fixed step.** 1/60 s accumulator, `dt = min(.05, real)`, at most 4
  substeps, render once per frame.
- **Two clocks.** `time` advances with the simulation (frozen during hitstop)
  and drives animation. `clock` always advances and drives input buffers and
  hit flashes.
- **Hitstop skips the update entirely**, never scales `dt` to zero.
- **Exponential decay** for feel values, frame-rate independent:
  `shake *= exp(-9 * STEP)`.
- **Input buffers** (.14 s) and **cancel windows** are mandatory for
  responsiveness.
- **Camera**: look-ahead, fight framing, exponential easing, integer-snapped
  shake, optional sway.
- **Bodies never overlap.** `bw` is half the drawn width; knockback is an
  impulse; the dying body falls away from the blow.
- **Hit flash** is two frames on the clock, a warm per-channel gain, never a
  mix to white. Screen flash is capped at .05; the light map has a ceiling.
- **Text lanes** are measured from the pose's top ink, not the hitbox. One
  banner slot.
- **Enemies** are data-driven state machines with a wind-up telegraph, a glint
  at 60 %, a tell sound, a punishable recovery and an attack token.
- **Testing hooks**: `window.__game` (state, input, compose) and
  `window.__step(n)`; deterministic boot with `?seed=7&step`. Verify
  headlessly, never with wall-clock sleeps.
