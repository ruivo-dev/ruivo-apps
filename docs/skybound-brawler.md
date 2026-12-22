# SKYBOUND 2.0 — STREET BRAWLER (R4 rebuild)

Status: **active build spec** (2026-12-22). Replaces the flying ring-chaser
(1.0.0) completely. User verdict on flight: *"this game is shit… player model
is just flapping the legs… change the gameplay completely, a whole different
thing."* Chosen replacement: **side-scrolling comic-ink beat-'em-up**.

Old flight code (`hero.js`, `hero-model.js`, `world.js`, `post.js`, Three.js
vendors, `assets/hero/`) is dead and gets deleted at integration. The app
stays at `apps/skybound/` and deploys to https://apps.ruivo.dev/skybound/.
`version.js` becomes **2.0.0** on release.

## The game

- **Title:** SKYBOUND — STREET BRAWLER. Issue #12, "The streets hit back."
- **Hero:** Nova. Royal-blue suit, big yellow cape, red gloves/boots, bold
  ink outline, readable silhouette. A grounded cartoon hero, not a rig.
- **Camera:** locked side-on, 2.5D beat-'em-up lane. 1280×720 logical canvas,
  scaled with CSS. Arrows/WASD/left stick/touch stick move on the street
  (x = along street, z = depth lane 0..100).
- **Controls (3 verbs):**
  - Move — 8-way (x/z), speed 250 / 190 px/s normalized.
  - Strike — J / X / click / pad X / touch STRIKE. Holding chains a 3-hit
    combo: **jab → cross → uppercut** (uppercut launches). Auto-facing at
    nearest enemy within 130px when not moving, otherwise facing from input.
  - Dash — Space / Shift / K / pad B / touch DASH. 0.18s burst at 760px/s,
    invulnerable for 0.26s, 0.45s cooldown, cancels attack recovery.
  - Pause P / Esc / Start. Mobile has a left thumbstick + STRIKE + DASH.
- **Structure:** four street arenas at camX `0, 1800, 3600, 5400`
  (`5TH & HERO`, `MARKET STREET`, `THE DOCKS`, `CITY HALL`), 520px travel
  gaps between them. Clear the wave(s), a **GO →** prompt opens the street;
  run right to the next arena. Final arena: boss **THE WARDEN**.
  - Arena 0: 3 grunts.
  - Arena 1: wave 1 = 2 grunts + 1 thrower; wave 2 = 1 bruiser + 2 grunts.
  - Arena 2: 1 grunt + 1 thrower + 1 bruiser + 1 grunt.
  - Arena 3: The Warden (boss, 2 phases at 50% HP).
- **Enemies:** all attacks have a visible wind-up ≥0.35s and at most two
  thugs may be winding-up/attacking at once (others reposition).
  - `grunt` — fast jab, 8 dmg, 100 HP.
  - `thrower` — keeps distance (240–380px), lobs straight bottles along the
    lane, 10 dmg, 70 HP.
  - `bruiser` — slow heavy swing, 14 dmg, 160 HP, super armor (only uppercut
    flinches; damage always counts).
  - `boss` — 480 HP. Slam (wind-up, ground hit in front, 20 dmg; phase 2
    sends two shockwaves along the lane), Charge (wind-up, 620px/s dash
    across the arena, 24 dmg; hitting the arena edge stuns him 0.9s —
    the punish window). Uppercut staggers him briefly. Phase 2 at ≤50% HP:
    faster cooldowns + shockwaves. No offscreen hits ever.
- **Hero:** 100 HP. 0.6s invulnerability after a hit, 0.28s hurt stun.
  HP shown as a bar. Death → results (`lose` state) with AGAIN.
- **Scoring:** every hit adds `base * mult` where
  `mult = 1 + min(3, floor(combo / 6))`, `base = [10, 12, 25]` for
  jab/cross/uppercut. KO = `+100 * mult`. Wave clear +500, arena clear +300,
  boss +5000. Win time bonus `max(0, round((240 - time) * 10))`. Combo
  window 2.2s; combo resets on timeout or when Nova is hurt. Max possible
  score stays under 100000 (API cap).
- **Arcade flow:** title cover (live attract scene on canvas behind it) →
  run → results (score, best, time, AGAIN, MENU, daily leaderboard) .
  Keep the existing daily leaderboard (`net.js`, seeded by `dailySeed`),
  pilot name, local best, pause and the small settings panel: mute, reduced
  motion, high contrast. No shop/quests/ghosts/photo mode/Three.js.

## Screen mapping (frozen)

```
sx = worldX - camX
groundY = 474 + z * 1.5          // z 0..100  -> y 474..624
scale = 0.9 + z * 0.0016         // depth scale
feetY = groundY - alt            // alt = vertical knock-up px
```
World/camera: `WORLD_W = 6760`. Arena i has `camX = i * 1800`,
`xMin = camX + 130`, `xMax = camX + 1150`. During `fight` / `clear` /
`boss` the camera is locked to `camX` and the hero is clamped to
`[xMin, xMax]`. During `go` the camera follows the hero
(`clamp(hero.x - 640, arena.camX, nextArena.camX)`) and the hero may walk
right to `nextArena.xMin + 130`; crossing `nextArena.xMin + 80` starts the
next arena. z clamped to `[0, 100]` always.

## Visual direction (comic ink, flat color, heavy outline)

- Paper `#f7efdc`, ink `#171310`, red `#e5383b`, yellow `#ffcf1f`,
  blue `#2f63c8`, teal `#1fb5ad`, deep red `#9e1b1e`.
- Every fighter: 4–6px ink outline, flat fills, hard offset shadow, chunky
  proportions, big hands/boots/head. No gradients on characters.
- **Nova's legs must read as running on ground** (contact, down, passing,
  up poses; front/back leg swing, foot plants at y=0, torso lean, cape
  trailing). No flapping. Idle is a light boxer's bounce with swaying cape.
- Street: warm sunset/dusk comic city; distinct landmarks per arena.
  Ground lane y≈474..624 stays clean enough that fighters pop; foreground
  road y>630.

## Module ownership (one thread owns each file)

| Item | Files | Owner thread |
|---|---|---|
| SB-057 | `apps/skybound/game.js`, `apps/skybound/test/game.test.mjs` | sim thread |
| SB-058 | `apps/skybound/art.js` | art thread |
| SB-059 | `apps/skybound/street.js`, `apps/skybound/fx.js` | world/fx thread |
| SB-060 | `apps/skybound/index.html`, `styles.css`, `meta.js`, `audio.js` | shell thread |
| — | `main.js`, `version.js`, docs, cleanup, integration | orchestrator |

Rules: ES modules, relative imports, no npm, no external assets/fonts/CDNs,
no Three.js in new files. Keep ALL scratch/tests/screenshots inside
`.sb-scratch/` in your own worktree (never `/tmp`, never shared temp, never
sibling worktrees). Commit early and push your branch (`git push -u origin
<branch>`), set your SB item `in-review` with a short report.

---

## `game.js` contract (SB-057, pure simulation — no DOM, no canvas)

```js
export const Z_MIN = 0, Z_MAX = 100;
export const ARENAS = [
  { index: 0, camX: 0,    xMin: 130,  xMax: 1150, name: "5TH & HERO" },
  { index: 1, camX: 1800, xMin: 1930, xMax: 2950, name: "MARKET STREET" },
  { index: 2, camX: 3600, xMin: 3730, xMax: 4750, name: "THE DOCKS" },
  { index: 3, camX: 5400, xMin: 5530, xMax: 6550, name: "CITY HALL" },
];
export const WORLD_W = 6760;
export function createGame(seed = 1) -> game
```

`game` fields (main and art read these):
- `phase`: `"fight" | "clear" | "go" | "boss" | "bossDown" | "win" | "lose"`.
  Start at `"fight"` in arena 0 with wave 0 spawning (short spawn-in).
- `arenaIndex`, `arena` (the ARENAS entry), `waveIndex`, `waveCount`.
- `hero`: `{ x, z, facing: 1|-1, action, actionT, alt: 0, runPhase, comboStage,
  hp, maxHp: 100, invuln, flash, ...extra }`.
  `action` ∈ `idle | run | jab | cross | upper | dash | hurt | down | win`.
  `actionT` = seconds in current action; `runPhase` is a cyclic 0..1 run
  cycle advanced by distance; `flash` > 0 for ~0.1s after damage.
- `enemies`: array of live enemies `{ id, kind, x, z, facing, state, stateT,
  alt, hp, maxHp, flash, phase: 1|2, bossMove: "slam"|"charge"|null, ... }`.
  kinds `grunt | bruiser | thrower | boss`.
  `state` ∈ `spawn | chase | windup | attack | recover | hurt | launched |
  down | getup | dead | charge | stagger | phase`.
  `stateT` = seconds in state; `alt` = knock-up height px; `flash` > 0 for
  ~0.1s after damage. Wind-up ≥0.35s for every attack. Dead enemies are
  removed from `enemies` after their KO beat (~0.5s); boss stays until
  `bossDown`.
- `boss` = boss entity or null (also present in `enemies`).
- `projectiles`: `{ x, z, alt, vx, dir, kind: "bottle"|"shock", ttl }`.
- `score, combo, comboT, bestCombo, time, hitstop` (seconds), `over` (bool),
  `result` (`null` until win/lose: `{ won, score, time, bestCombo, kills }`).
- `events` — append-only event objects; provide `drainEvents()` returning
  the current list and clearing it.
- `update(dt, input)` — fixed-step friendly, deterministic given seed +
  inputs; tolerate any `dt` in (0, 0.05] and substep internally if needed.
  Input: `{ mx, mz, strike, dash }`; `mx/mz` in [-1,1]; `strike`/`dash` are
  held booleans, the game edge-detects them itself.

### Events (consumed by main / FX / audio)

```
{type:"swing", stage:0|1|2, x, z, facing}
{type:"hit", stage, x, z, facing, heavy, dmg, ko, kind, combo, targetId}
{type:"hurt", x, z, dmg, fromDir, hp}
{type:"dash", x, z, dir}
{type:"spawn", kind, x, z}
{type:"throw", x, z, dir}
{type:"bottleHit", x, z} | {type:"bottleBreak", x, z}
{type:"ko", x, z, kind}
{type:"waveClear", arena, wave, bonus}
{type:"arenaClear", arena, bonus}
{type:"go", arena}
{type:"arenaStart", arena, name}
{type:"bossIntro", x, z}
{type:"bossWindup", kind, x, z, facing}
{type:"bossSlam", x, z, facing}
{type:"bossChargeStart", x, z, dir}
{type:"bossWallHit", x, z, dir}
{type:"bossPhase", phase, x, z}
{type:"bossDown", x, z}
{type:"win", score, time}
{type:"lose", x, z}
```

### Required sim tests (`test/game.test.mjs`, `node --test`)

Deterministic no-browser tests: boot + spawn; movement/lane clamp; 3-hit
combo damage/chaining and combo timeout; uppercut launch + landing; enemy
wind-up before damage and two-attacker token cap; thrower bottle hit and
dash i-frames; bruiser super armor; wave clear → GO → walk to next arena;
boss phase change, slam/charge, wall stagger, win; lose + result; score cap
< 100000 on a scripted perfect-ish run; same seed + same inputs → identical
state hash. Aim for ≥25 assertions.

## `art.js` contract (SB-058 — procedural canvas vector art)

```js
export function drawHero(ctx, hero, t)    // ctx is ALREADY translated to
export function drawEnemy(ctx, enemy, t)  // feet (sx, feetY) and scaled by
export function drawFighter(ctx, entity, t) // scale * facing; +x = forward
```
- `drawFighter` dispatches by `entity.kind` (hero has no `kind`).
- Origin (0,0) is the fighter's feet on the ground, facing RIGHT (+x),
  y negative = up. Main applies
  `ctx.translate(sx, feetY); ctx.scale(scale * facing, scale)` where
  `facing` is `1` or `-1`; art always draws the character facing right in
  its own local space and never applies its own facing flip. Art must not
  rely on readable text (no right-reading text inside character art).
  Art draws feet/shadow at y=0 and lifts the body by `-entity.alt`
  internally. Do `ctx.save()/restore()`.
- Entity fields available: see game.js contract above. Sizes (at scale 1):
  Nova ~122px tall; grunt ~114; thrower ~110; bruiser ~150; boss ~188.
  Bounding box about x∈[-95,115], y∈[-215,8]. Shadows: flattened ink ellipse
  at y=0 (stays on ground while `alt` lifts the body).
- Hero palette: suit `#2f63c8`, cape `#ffcf1f`, gloves/boots/mask accent
  `#e5383b`, skin `#f2c79b`, hair `#2a1c16`, ink `#171310`, highlight
  `#fffaf0`. Cape always flows behind (left); longer stream when running /
  dashing. Action poses:
  - `idle`: boxer bounce, fists up, cape sway.
  - `run`: real ground run cycle from `runPhase` (0..1): contact, down,
    passing, up for both legs; feet stay on/near y=0; arm pump; torso lean;
    cape streams. No flapping/wheeling legs.
  - `jab`, `cross`, `upper`: keyed poses over `actionT` (wind-up → full
    extension at the hit frame → recover). Uppercut ends with fist high and
    body stretched upward.
  - `dash`: low horizontal streak pose, cape straight back.
  - `hurt`: recoil. `down`: on the ground. `win`: fist raised.
  - `invuln`: quick blink (skip drawing or alpha 0.45), `flash`: draw
    white/hot overlay silhouette for the hit flash.
- Enemies readable by silhouette + color at a glance:
  - grunt: red bandana/balaclava, dark green jacket, grey pants, ~114px.
  - thrower: skinny, purple hoodie + cap, satchel, holds bottle in wind-up.
  - bruiser: massive shoulders, black tank, tan skin, red suspenders, huge
    fists, tiny head / mohawk, ~150px.
  - boss THE WARDEN: huge armored storm-warden, navy/indigo armor + yellow
    trim/hazard stripes, peaked cap/visor, storm baton/hammer, big boots,
    ~188px. Phase 2: red/orange glow cracks. States: spawn (drop/flash),
    chase/walk, windup (obvious raised weapon / glowing charge + red "!"
    mark), attack, recover, hurt, launched (airborne limbs spread), down
    (flat), getup, dead (collapsed/KO), charge (leaning lunge), stagger
    (slumped, stars), phase (roar, cape flares).
- Big comic shapes, bold 5–6px round-join ink outline, flat fills, tiny
  hard offset shadow shapes, no ctx.filter/shadowBlur in hot path (slow).
- Acceptance: your own `.sb-scratch` lab page renders a contact sheet of
  Nova every action + run cycle frames (0, .125, .25, … .875), every enemy
  state/kind, boss phases; plus a 1440×900 "street scene" mock. Screenshots
  reviewed with headless Chrome. Committed `.sb-scratch/art-sheet.png` copy
  optional; scratch is ignored by build (build copies `apps/skybound` only).

## `street.js` + `fx.js` contract (SB-059)

```js
// street.js
export class Street {
  constructor(seed = 1)
  draw(ctx, camX, t, opts)           // full background + road (behind fighters)
  drawForeground(ctx, camX, t, opts) // optional front curb/props/vignette
}
```

- 1280×720 logical; world x 0..6760 (`sx = worldX - camX`). Ground walk band
  is y 474..624, back sidewalk/building bases around y 430–450, foreground
  road below 640. Keep the walk band readable (calm value, low clutter;
  fighters provide contrast).
- Arenas at camX `0 | 1800 | 3600 | 5400`: 5th & Hero (downtown, comic
  shop), Market Street (awnings/stalls/neon), The Docks (warehouses, crane,
  water), City Hall (columns, steps, banners, stormier sky). Travel gaps
  between arenas are continuous street. Parallax: sky/sun slow, far skyline
  ~0.2, mid buildings ~0.6, street props/buildings ~1.0. Pre-render static
  layers into offscreen canvases in the constructor for speed (works in
  headless Chrome; use `document.createElement("canvas")`).
- Comic style: cream paper sky with sunset bands + halftone dots, bold ink
  outlines, flat colors, signs with chunky comic lettering, halftone
  shadows. No external images/fonts. Seed varies minor details (windows,
  signs, watermarks) but arena landmarks stay fixed for readability.
- Acceptance: `.sb-scratch` lab page renders the street at camX 0, 1800,
  3600, 5400 plus two travel midpoints, 1280×720 screenshots reviewed.

```js
// fx.js
export class FX {
  constructor()
  reset()
  handle(event, view)              // view = { hero } (hero ref for trails)
  update(dt, camX)                 // advance particles/popups; decay shake
  get shake()                      // px amplitude (main applies to screen)
  draw(ctx, camX, t, opts)         // world-space fx: POW bursts, sparks, dust,
                                   // shards, rings, afterimages, shock rings
  drawOverlay(ctx, t, opts)        // screen-space: optional speed lines /
                                   // hit flash edges; respect reducedMotion
}
```
- Handle every event type above without throwing (unknown → ignore).
  Maps world (x,z) to screen with `sx = x - camX`, `y = 474 + z*1.5`.
- Comic hit text: big rotated starburst + `POW!`, `BAM!`, `THWACK!`,
  `SOCK!`, `WHAM!` on hits (heavy/boss bigger), `KO!` on kills, small
  yellow sparks/dust. Dash → afterimages + dust; bottle → glass shards;
  boss slam/charge → dust/ground crack burst; win/lose → confetti/ink burst.
- `opts = { reducedMotion, highContrast }`: reduced motion cuts shake and
  big motion bursts, keeps readable hit feedback. Cap popups to ~24 live.

## `index.html` + `styles.css` + `meta.js` + `audio.js` (SB-060)

Page shell: paper background, `#stage` with `<canvas id="game" width="1280"
height="720">` (CSS 16:9, contain), HUD + overlays. No external resources;
only script tag `<script type="module" src="main.js"></script>` (main.js is
written by the orchestrator later).

Required IDs/classes (main.js wires them):
- HUD `#hud` (hidden on menu via `.hidden` or body state): `#score`,
  `#timer`, `#combo` (`x3 COMBO · 12 HITS` style, hidden when idle),
  `#hp-fill` (width %), `#hp-num`, `#boss-hud` (hidden), `#boss-fill`,
  `#boss-phase`, `#wave-banner` (text + CSS animation; show/hide by class
  `.show` or hidden attr), `#go-arrow` (hidden; "GO →").
- Touch: `#touch-controls` (hidden unless `html.touch`): `#stick`,
  `#stick-knob`, `#strike-btn`, `#dash-btn`. Buttons need
  `touch-action:none; user-select:none`.
- Menu/results overlay `#overlay` with `.panel.cover`: cover masthead
  ("SKYBOUND", subtitle "STREET BRAWLER", issue tag, burst "NOVA!"),
  `#overlay-title`, `#overlay-text`, `#results` (hidden) with `#res-score`,
  `#res-best`, `#res-line`, menu actions `#play-btn` ("HIT THE STREET" →
  main changes to "AGAIN" / "BACK TO THE STREET"), `#to-menu-btn` (hidden),
  `#settings-btn`, `#online-panel` with `#board-seed`, `#leaderboard`,
  `#board-status`, `#your-rank` (hidden), `#pilot-name`, `#save-name-btn`,
  `#name-status`, controls legend (Move / Strike / Dash + touch + pause),
  `#version-note`.
- Pause overlay `#pause-overlay` (starts `.hidden`): `#pause-title`,
  `#resume-btn`, `#pause-restart-btn`, `#pause-menu-btn`,
  `#pause-settings-btn`.
- Settings overlay `#settings-overlay` (starts `.hidden`):
  `#settings-fields` (main fills from SETTINGS), `#settings-close-btn`.
- `#rotate-hint` (optional): "Rotate for the full street" shown by CSS only
  in portrait on coarse pointers.
- States: `body[data-state="menu|playing|paused|settings|results"]` (style
  hooks; main toggles `.hidden` + this attribute).
- `meta.js` (pure, no DOM assumptions beyond guarded localStorage):
  - `export function dailySeed(date = new Date())` → `YYYYMMDD` number
    (net.js imports this — must keep exact name/semantics).
  - `export const SETTINGS = { mute: {type:"boolean", def:false, label:"Mute
    sound"}, reducedMotion: {...}, highContrast: {...} }` + `SETTING_KEYS`.
  - `loadMeta()`, `saveMeta(meta)`: schema
    `{ best: 0, settings: { mute:false, reducedMotion:false,
    highContrast:false } }`, key `"skybound-brawler-v1"`, normalize/guard
    corrupt JSON; `export function defaultMeta()`.
- `audio.js`: WebAudio synth only, no assets, fail-safe when unavailable.
  `export class Sound` with `resume()`, `setMuted(b)`, `startMusic()`,
  `stopMusic()`, `pauseMusic(b)`, `play(name)`. SFX names: `jab`, `cross`,
  `upper`, `whiff`, `hit`, `heavyHit`, `ko`, `dash`, `hurt`, `playerDown`,
  `bottleThrow`, `bottleBreak`, `spawn`, `go`, `waveClear`, `arenaClear`,
  `bossIntro`, `bossWindup`, `bossSlam`, `bossCharge`, `bossWall`,
  `bossPhase`, `bossDown`, `win`, `lose`, `ui`, `pause`. Arcade music loop:
  driving synth bass + kick/snare/hat groove (~118 BPM), quiet under SFX;
  no clipping; stop on pause/menu.
- Acceptance: `.sb-scratch` lab page with dummy canvas + screenshot at
  1280×800 and 390×844 (menu, and a mock playing HUD via class/attr toggles)
  reviewed; no external network requests; buttons ≥44px on touch.

## Integration (orchestrator)

`main.js` wires everything: fixed 60Hz sim, input (keyboard/pad/touch/click),
camera, render order (street → y-sorted fighters by z → projectiles → fx →
street foreground → fx overlay), lead-in/clear/GO flow, HUD/overlays,
settings, audio (map events), leaderboard (net.js), version note, attract
scene behind cover. Then delete dead flight files, bump 2.0.0, test with CDP
(desktop + mobile emulation: keyboard play, combo/hit, dash, wave clear, boss,
win/lose, pause, settings, leaderboard mock), build, deploy `skybound → main`,
verify live.
