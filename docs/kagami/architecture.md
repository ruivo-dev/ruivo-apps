# KAGAMI architecture (4.6)

*11 modules, one canvas, one fixed-step loop. See `redesign-4.0.md` for the
game design, `redesign-4.1.md` for the animation/combat iteration,
`redesign-4.2.md` for the hand-drawn redraw, `redesign-4.3.md` for the
generated painted backdrops + combat animation rewrite, `redesign-4.4.md`
for the generated hero sprite set, `redesign-4.5.md` for the generated
yokai/boss cutouts + Kiku portrait and `redesign-4.6.md` for the tempo /
frame-data / juice pass.*

## Layers

One 640×360 canvas (`#view`), drawn in one pass per animation frame at whole
pixels:

1. painted arena backdrop: a generated 640×360 PNG under `apps/kagami/assets/`
   loaded by `main.js` and registered in `art.js` (`registerGeneratedBackground`);
   missing assets fall back to the deterministic Pen bake (`?noart` skips the
   loader entirely)
2. animated ambient motes/petals/leaves
3. floor telegraphs, zones, rings (all in the same `(x, y)` floor space as
   hit detection, so the painted warning is the hitbox)
4. afterimages
5. actors depth-sorted by `y` (player, yokai, boss) with contact shadows
6. slash arcs, projectiles, particles
7. floating damage/status text
8. warm screen flash / low-health vignette
9. HUD (petals, bloom, active skill slots, boss bar, stage banner, hint)
10. overlay (dialogue, draft cards, pause, settings, retry)

`imageSmoothingEnabled = false` on every context; CSS integer-scales the
canvas (640×360 → 1280×720 at 2×, 1920×1080 at 3×).

## Loop and input

- `createLoop` in `core.js`: fixed 60 Hz step via accumulator, max 5 steps
  per frame, render once per frame. `?step` boots paused; `window.__step(n)`
  runs n steps and renders once.
- `game.tick(step)` always advances the input clock, then:
  hitstop skips the simulation (shake/flash still decay); otherwise
  `dt = step * (slowmo > 0 ? 0.34 : 1)` and the simulation advances.
- Input has a 0.18 s press buffer consumed through `input.tap(action)`.
  `game.js` copies presses into the player's per-action buffer, so an input
  made during hitstop or at the end of an attack still fires on the first
  legal frame. Default bindings are in `core.js` (`KEYMAP`).

## Modules

| file | exports / owns |
|---|---|
| `core.js` | `W/H`, `PAL`, math, `createInput`, `createLoop`, `drawText/textWidth/wrapLines`, `Audio` (SFX + sequenced tracks), save/settings |
| `art.js` | `Pen` (scanline pixel rasteriser + outline), `getBackground(id)`, `FLOOR` bounds |
| `hina.js` | Hina + Mirror Thief frame strips: generated `assets/hero-*.png` pose cutouts when loaded (`registerHeroPose`), palette-swapped for `ink` / `thief`, with anchored transform variants; procedural Pen strips as `?noart` fallback |
| `enemies-art.js` | Yokai frame strips (`chochin`, `kasa`, `sumi`, `koi`, `oni`): generated `assets/mon-*-{idle,strike}.png` cutouts when loaded (`registerYokaiPose`), transforms for chase/run/swim/step/open; Pen generators as fallback |
| `boss-art.js` | Bell Widow + Ink Crane calm/rage frame strips: generated `assets/boss-widow-{idle,strike,slam}.png` / `boss-crane-{fly,dive}.png` (`registerBossPose`), rage sets palette-cloned from calm frames; Pen generators as fallback |
| `icons.js` | 12 skill icons |
| `sprites.js` | `getSprites()` → `{ spr, icons, anim }`, `getDissolve(frame)`; each frame has `canvas`, `ax/ay` and lazy tinted copies (`warm/cool/gold/jade/pink/dark/white`); `anim` holds per-actor frame groups and flat aliases kept for old ids |
| `content.js` | `REGIONS`, `stageInfo(i)`, `ENEMIES`, `BOSSES`, `SKILLS`, `DIALOGUE`, `ENDING` |
| `game.js` | `createGame({ input, audio, settings, onSettingsChange })`; owns flow, player, enemies, bosses, skills, draft, save |
| `render.js` | `drawFrame(ctx, game)`; reads state only |
| `main.js` | preloads generated backdrops (`assets/bg-*.png`), hero poses (`assets/hero-*.png`), yokai/boss cutouts (`mon-*`, `boss-*`) and `kiku-portrait.png`; `?noart` skips all generated art; canvas fit, input/audio/settings wiring, hooks |

## State and flow

`game.scene` ∈ `title | dialogue | draft | play | ending`.
`game.overlay` ∈ `null | pause | settings | dead` (pauses the simulation).
`game.progress` (saved as `kagami_v4_save`):
`{ v:4, stage, skills[3], lv{id:1..3}, seen[], deaths, totalTime, completed }`.

- `newGame()` clears the save, plays `cold_open`, then `startStage(0)`.
- `startStage(i)` sets region/kind/background, spawns wave data or the boss,
  saves progress, and for the Mirror Thief may open `thief` dialogue once.
- Arena: waves spawn one after another in `tick` (0.55 s first delay,
  0.9 s breath between waves); clearing the last wave sets `awaitingClear`
  → heals one petal → `openDraft()`.
- Boss: `damageBoss` triggers the 50 % transition then death; death clears
  telegraphs/projectiles/rings, kills adds, and queues the reward draft
  (or the ending after stage 5).
- `openDraft()` offers three distinct cards: unowned actives while
  `skills.length < 3`, any owned skill below level 3, unowned passives.
  `pickDraft(i)` applies the pick, saves, and starts the next stage.
- Death: `killPlayer()` saves, `overlay='dead'` after 0.85 s; Enter calls
  `retryStage()` (same stage, full petals, skills untouched).

## Generated cast pipeline (4.5)

- `apps/kagami/assets/mon-{chochin,kasa,sumi,koi,oni}-{idle,strike}.png` are
  transparent cutouts on fixed canvases: `chochin` 104×104 (ax 52, ay 96),
  `kasa` 128×120 (64/112), `sumi` 96×64 (48/56), `koi` 160×96 (80/86),
  `oni` 200×152 (100/146).
- `boss-widow-{idle,strike,slam}.png` sit on 256×216 (128/208);
  `boss-crane-{fly,dive}.png` on 288×208 (144/200). Rage variants use
  `recolorBossFrame` (widow: indigo→oxblood, gold→ember; crane: paper→steel,
  red/gold→jade) on every frame.
- `enemies-art.js` builds `idle` 4, `windup` 5, `strike` 3 plus chase/run/
  swim/step/open from the two cutouts via anchored transforms;
  `boss-art.js` builds Widow `idle` 5 / `windup` 5 / `strike` 3 and Crane
  `fly` 5 / `dive` 4. Missing files fall back per character to the Pen strips.
- `kiku-portrait.png` (64×64, palette-quantised) replaces the procedural
  dialogue portrait through `registerKikuPortrait` in `render.js`; fallback
  remains.

## Hero sprite pipeline

- `apps/kagami/assets/hero-{base,run,windup,slash,rise,cast,guard}.png` are
  224×144 RGBA palette PNGs with the feet anchored at `(104, 138)`; all were
  cut from Bing Image Creator (MAI-Image-2.6-Flash) green-screen illustrations
  and share one scale (`104 px` base body height).
- `registerHeroPose(name, img)` in `hina.js` stores the decoded images;
  `buildGeneratedHeroSet(mode)` turns them into frame strips. `sakura` uses
  the cutouts directly, `ink` / `thief` pass through `recolorHeroFrame`
  (HSV region remap protecting skin hue). Missing `hero-base.png` falls back
  to the old Pen strips.
- Frame objects use the same `{canvas, ax, ay}` contract, so tinting,
  afterimages, dissolves and `pickAttackFrame` work unchanged.

## Combat animation timeline

- Player attack strips are segmented `[pre-contact | active | post-contact]`
  (`HINA_ATTACK_ANIM` in `render.js`). `pickAttackFrame` walks pre frames over
  `[0, active[0]]`, active frames over `[active[0], active[1]]` and post
  frames over `[active[1], dur]` from the same `atk.t` clock `coneHit` uses.
  Contact pose therefore lands on the first hit tick and follows through
  after the hit window instead of snapping.
- Strips (4.6): light1/light2 7 frames (pre 3 / active 1 / post 3), light3 8
  (2 active), heavy 9 (2 active), cleave 10 (2 active), dashatk 6, cast 6,
  parry 4, flip 6, hurt 4, run 8 (alternating `hero-run.png` +
  `hero-run-b.png` stride cutouts), dash 4 (`hero-dash.png`), idle 6.
  Cast/parry/flip/hurt map their own `stateT/parryT/flipT/hurtT` windows in
  `pickPlayerFrame`.
- Enemy/boss strips (4.6): every yokai idle 6, wind-up 7, strike 5; Bell Widow
  idle 7 / wind-up 7 / strike 5; Ink Crane fly 8 / dive 6 (walked across the
  dash). The shared `docs/kagami/combat-animation-standard.md` records the
  numbered rules and the QA assertions that enforce them.
- Combat juice: `game.zoom` (impact zoom punch, decayed each tick, disabled by
  `settings.reduced`), `game.slashes` `kind:'hit'` impact stars, soft active
  afterimages (`hina_*_attack`), perfect-dodge reward in `damagePlayer` when
  dashing/flipping (`DODGE` + bloom + slow-mo beat, once per dash/flip).

## Combat contracts

- All distances are screen-floor pixels `(x, y)`; actors are circles `r`.
  FLOOR = `{ x0:58, x1:582, y0:216, y1:340 }`.
- Player: `state` ∈ `idle | dash | attack | charge | cast | parry | flip |
  hurt | dead`; actions are in `game.js` (`startAttack`, `startDash`,
  `startParry`, `startFlip`, `castSkill`). Attack `active: [a0,a1]` frames
  resolve through `coneHit` with a per-swing `Set`; dash cancels any attack
  after its first active beat and chains the dash attack out of the dash.
- `damagePlayer` order: invuln → dash/flip i-frames → parry window →
  Shield → hit. Parry calls `parrySuccess` (slow-mo, hitstop, bloom,
  Mirror Heart, stagger source).
- Enemies: `state` ∈ `rise | chase | windup | strike | recover | stagger |
  dead`. `startEnemyWindup` creates the exact floor telegraph(s) in
  `game.telegraphs` whose `onFire` commits the hit/projectile; enemy state
  only drives pose/lunge/cooldown. Attack tokens: `enemyToken()` allows two
  melee or one ranged wind-up.
- Bosses: own objects in `game.boss`; `busy` gates new attacks, telegraphs
  drive the damage, `dashT` interpolates dashes, `phase` flips after
  `transition`. All per-boss logic lives in `updateBellWidow`,
  `updateInkCrane`, `updateMirrorThief`.
- Projectiles (`game.projectiles`), zones (`game.zones`), rings
  (`game.rings`), timers (`game.timers`), particles, texts and slash VFX
  are plain arrays on `game` updated in `tick`.
- HP is integer petals (8 max); enemies hit for 1 (oni and most boss blows 2;
  rings/zones 1). Boss HP 540 / 640 / 780; `player.bloom` 0..100.

## Testing hooks

`window.__game` (`game`, `input`, `loop`, `audio`, getters, `press/hold/
release`, `newGame`, `continueGame`, `toTitle`, `startStage`, `retry`,
`debug.{spawnEnemy,spawnBoss,damageEnemy,damageBoss,dealHit,castSkill,…}`),
`window.__step(n)` (advances n fixed steps, renders once, returns snapshot),
`window.__snap()`.

Run `node scripts/kagami-qa.mjs`: it serves `apps/kagami/`, boots Chromium
at 1280×720, asserts 29 feel/flow contracts (including auto-aim, riposte
×1.75, juggle damage and multi-frame strips/dissolve) and writes clean review
stills plus action shots to `qa-shots/`.

4.1 combat contracts: `autoAim(p, range)` snaps standing light/heavy/skill
aim to the nearest target; `parrySuccess` sets `player.riposteT = 0.85` and
the next attack gets `atk.riposte` (×1.75, crit hitstop/shake, `RIPOSTE`
text); `dealHit` multiplies damage ×1.12 when a non-boss target has `z > 3`;
`killEnemy` launches with `vz` and `render.js` plays `getDissolve()` over the
0.55 s `deathT`.

## 5.0 VFX + style layer

- `js/vfx-art.js`: 23 anchored multi-frame sheets (`sheet(w,h,ax,ay,n,fps,loop,draw)`),
  `getVfx(name)`, `VFX_NAMES`. Frames are `Pen` raster canvases; `solidOutline`
  adds a 1 px ink rim to the solid body of projectile sheets. No network
  assets; `drawFx` falls back if a sheet is missing.
- `game.fx` + `spawnFx({name,x,y,dur,loop,fps,rot,scale,sx,sy,alpha,additive,layer,
  vx,vy,spin,x1,y1,x2,y2})`, `updateFx(dt)`. `render.js` `drawFx(ctx,game,layer)`
  draws `floor` before zones and `over` after projectiles/particles; `vfxDraw`
  blits a sheet frame at an anchor with rotation/scale/alpha. Special-cased
  names: `chainBeam` (links + hook extend/reel along a segment), `mirrorDash`
  (three cooling attack-pose afterimages + ripple). Projectile trails push
  `particles` from `updateProjectiles` every 0.04 s.
- Style: `STYLE_RANKS` in `content.js` (`min/name/word/color`), score in
  `player.style`, decay clock `styleT`, rank-up flash `styleRankUp`.
  `addStyle(p, n)` handles rank-up callout/ring/zoom/bloom; `breakStyle(p)`
  cuts score to 40% on damage; player tick decays 34/s after 2.4 s idle;
  `debug.styleRankIdx(score)` exposed for QA. HUD box/progress bar drawn in
  `drawHud` top-right.
- QA is now 43/43 (adds VFX sheet coverage, per-skill FX sequence, projectile
  trail and style climb/break contracts).

## 5.1 Performance layer

- **Hold sheets**: `HINA_HOLDS` in `render.js` gives per-drawing hold seconds
  for light1/2/3, heavy, cleave and dashatk. `pickAttackFrame` consumes it
  when `holds.length === strip.length` (else falls back to the 4.x uniform
  pre/active/post split). Boundaries remain exact: contact = `active[0]`,
  last active holds to `active[1]`, recovery from `active[1]`.
- **Smears + transforms**: `heroTransform` / `heroSmear` (hina.js) and
  `yokaiTransform` / `bossTransform` accept a `skew` shear. Generated attack
  strips include a dedicated opaque smear frame at `pre - 1`; yokai wind-ups,
  Bell Widow wind-up and Crane dive end/insert a smear built from the strike
  cutout. `enemyFrame` and `pickBossFrame` ease wind-up (`pow(k,1.3)`) and
  strike (`1-pow(1-k,1.7)`).
- **Impact**: damageEnemy/damageBoss set `recoilT`/`recoilDur`/`recoilDir`/
  `recoilHeavy`, decayed in their update loops; `drawSprite` accepts `sx/sy`
  and the renderer applies `recoilOf(o)` (shove + squash) around the sprite
  anchor. Hitstop tiers .055/.095/.12; `hitFlashStar` sizes 8/11/15 and is
  offset toward the contact side; sparks get a directional `vx`.

## 5.2 Boss duel layer

- **Boss state**: `spawnBoss` adds `move`, `moveT`, `lastMove`, `dashTrailT`.
  `bossCall(b, move, name, color)` sets the move tag, resets `moveT`, stores
  `lastMove` and floats a callout above the boss; `bossCanFollow(b)` gates
  queued follow-ups (false when dead, transitioning, stunned, invulnerable or
  no longer `game.boss`).
- **Track-then-lock tells**: telegraph objects may carry `trackSrc`, `trackT`
  and `locked`. `updateTelegraphs` rewrites `ax/ay` toward the player while
  `t.t < dur * trackT`, then freezes them (`locked = true`). `onFire`
  closures read the telegraph's final `ax/ay` (e.g. `tel.ax`), so the swept
  lane matches the frozen tell.
- **Boss moves**: `updateBellWidow` (swing/toll/toss/charge + P2 `swing2`,
  `toss_echo`), `updateInkCrane` (sweep/dive/feathers/storm + P2 `sweep2`,
  `feathers2`, second ring), `updateMirrorThief` (dash/stance/rain/twin +
  P2 `burst`, `rain2`, `twin2`). Follow-ups schedule with `later(...)` +
  `bossCanFollow`, and extend `b.busy` so no new move overlaps them.
- **Rendering**: `pickBossFrame` reads `b.move` for thief poses (dash, cast,
  atk2, parry), crane dive fold-in/fast wingbeat, and existing widow
  windup/strike easing. `drawBoss` handles recoil via `recoilOf`.
- **QA** is 51/51; tests fire moves directly by resetting boss
  `phase`/`cycle`/`busy`/`cd`, advance with `__step(1)` and inspect
  `game.telegraphs`, `lastMove`, projectiles and parry outcomes.

## 6.0 Top-down presentation layer

- **Painted top-down arenas**: `assets/bg-{shrine,shrine-boss,bamboo,bamboo-boss,sanctum,sanctum-boss}.png`
  replaced with 640×360 56-colour high-angle backdrops (Bing Image Creator,
  cropped 16:9, downscaled, quantised). `main.js` `ART_VERSION = '60'`;
  `art.js` still falls back to procedural bakes under `?noart`.
- **Floor**: `FLOOR = { x0: 74, x1: 566, y0: 178, y1: 330 }`. Region wave
  coordinates in `content.js` are remapped inside these bounds.
- **Camera**: `game.cam = { x, y }` reset in `startStage`, updated at the end
  of `tick` from `p.x/p.y/p.aimX` (clamped ±22 / ±8; target 0 when
  `settings.reduced`; damped with `lerp(..., damp(6, step))`). `drawPlay`
  transforms world by `translate(W/2+shake) · scale(1.12 + zoom) ·
  translate(-(W/2+cam.x), -(H/2+cam.y))`; HUD/vignette/flash draw after
  `ctx.restore()` in screen space.
- **Grounded actors**: two-step `drawShadow`; `depthScale(y)` (0.94..1.06)
  passed as `scale` to actor `drawSprite` calls. `drawEnemy` draws a small
  health pip while `e.hpShowT > 0` (set to 1.8 in `damageEnemy`, decayed in
  `updateEnemy`).
- **Arena dressing**: `spawnWave` emits a `castRing` floor fx, inward
  `ringFx` (44→8) and dust burst per enemy; `drawHud` prints chamber/wave/foe
  readout at (14, 44); arena clear adds `CHAMBER CLEAR` / `+1 PETAL` texts.
- **QA** 55/55: adds painted-background presence, floor/wave bounds, camera
  follow/clamp/reduced-motion, spawn-sigil + health-pip contracts.

## 6.1 Clarity layer

- **Arena plate regrade**: the six `assets/bg-{shrine,shrine-boss,bamboo,bamboo-boss,sanctum,sanctum-boss}.png`
  files are re-baked from the 6.0 raw 1248×832 sources: 3×3 median filter,
  radial blur (0.35 px centre floor → 0.85 px perimeter/top), saturation
  ×0.74, contrast ×0.90, exposure ×0.88, radial navy wash (10% centre → 30%
  edge), 40-colour quantise. `bg-title.png` untouched.
- **Runtime separation**: `drawPlay` draws the plate, then a 6%
  `rgba(5,8,18)` veil before `drawAmbient` / telegraphs / actors / VFX.
  `AMBIENT` counts are 15 (shrine petals), 12 (bamboo leaves), 16 (sanctum
  motes). Vignette, HUD and flash unchanged.
- **QA**: 56/56; new `clarity` check rasterises the six plates to a canvas
  and asserts luma mean ≤ 50, luma std ≤ 28 and mean adjacent-pixel delta
  ≤ 4.5 (guards against noisy replacements).

## 6.2 Fluid combat layer

- **Constants (`game.js`)**: `BUFFER_TIME = 0.32`, `CLEAVE_HOLD = 0.15`,
  `CLEAVE_REPEAT = 0.25`, `FLIP_CD = 1.0`, `GATE_DWELL = 0.8`. `bufferInputs`
  writes `BUFFER_TIME` on tap.
- **Heavy / cleave**: idle heavy press starts `HEAVY` immediately.
  `case 'attack'` upgrades `def.name === 'heavy'` at `a.t >= CLEAVE_HOLD`
  while `input.down('heavy')` is still true, before heavy's active frame,
  calling `startAttack(p, CLEAVE, ...)`. No charge state is entered.
- **Movement**: idle accel/stop `damp(22, dt)`, dash/lunge y uses full speed
  (no 0.72 factor); dash end seeds `vx/vy` from held input; dash-cancel
  check in `updatePlayer` cancels any attack once `atk.t >= 0.02`, plus
  cast/charge/parry/idle. Dash i-frames `stateT 0.01–0.14` in
  `damagePlayer` and `0.01–0.13` for zones.
- **Soft aim**: `softAim(p, range)` and `autoAim` applied on idle light/heavy
  (195), every attack chain link (200), cleave upgrade (200), dash attack
  (180) and `castSkill` (280), even while moving.
- **Cast / flip**: `castSkill` sets `castT = 0.14`; `case 'cast'` ends at
  `.14` or cancels to idle at `.06` when light/heavy/flip/parry is
  buffered; render strip maps `/0.14`. `case 'flip'` ends at `.18`
  (`pickPlayerFrame` `/0.18`).
- **Impact tuning**: hitstop light .042 / heavy .082 / crit .105; killEnemy
  sets hitstop .06 and no slow-mo; parry .09 hitstop, .18 slow-mo. Camera
  follow `damp(10, step)`.

## 6.3 Hunt layer (run, clarity, authored attacks)

- **Save/run model**: progress adds `hp`, `meta {moon,vit,parry,hand}`,
  `clears`, `pendingDraft`. `maxHpOf = min(12, 8 + meta.vit)`.
  `startStage` applies `progress.hp` + maxHp, clears `pendingDraft`, and
  saves; clearing persists healed `hp`. `pickDraft` clears `pendingDraft`
  and advances atomically. `openDraft` saves `{stage, choices}` and
  `resumeDraft(s)` (called from `loadGame` when a draft was pending) restores
  the draft scene directly. `hasActiveRun` recognizes `pendingDraft`/`hp`.
  `killPlayer` banks `12+4*stage` Moon, resets stage/skills/lv/hp/pendingDraft
  and saves; dead confirm calls `retryRun()` (resets `game.time`); pause
  `retryStage` carries actual current HP. `showEnding` banks +80 Moon, keeps
  meta, resets run. `newGame` preserves meta. `MIRROR_UPGRADES` buys ranks via
  `overlay==='mirror'`; purchases write save and rebuild title items. Opening
  Hand picks a seeded-random active on fresh stage 1.
- **Pixel-exact stage**: `drawPlay` translates by whole pixels
  `(shakeX - camX, shakeY - camY - kick)` with `camX ∈ ±22`, `camY ∈ ±8`,
  `kick = round(zoom*90)`; backgrounds are 736×414 drawn at (-48,-27); no
  ctx.scale, no depthScale, no radial vignette. `ACTOR_SCALE` (hero .62, sumi
  1.12, chochin .82, kasa .72, koi .95, oni .66) / `BOSS_SCALE` (widow .84,
  crane .80, thief .76) feed `drawSprite`, which down-bakes scaled sprites
  once through a WeakMap cache (`scaledEntry`, high-quality smoothing) and
  draws them 1:1 with mirrored flip. Shadows use `fillEllipseCrisp`.
- **Hero strips**: `HERO_ART` adds cleave/slam/sweep/lunge; `buildGeneratedHeroSet`
  uses `sweepP` for light3, `slamP` for heavy, `cleaveP` for cleave, `lungeP`
  for dash attack, each with `heroSmear` from the same pose. Attack
  afterimages store `akey/form` (render resolves the active attack frame);
  they only spawn when `def.lunge >= 60` and the keeper displaced ≥3 px.
  `drawSlashes(ctx, game, 'under'|'over')` splits attack arcs from hit
  stars/line slashes; cleave draws a full-TAU vermilion/gold crescent with a
  quiet inner ring.
- **Balance/honesty**: `spawnEnemy` scales HP by `region.hpMul`;
  `enemyToken` uses `Boolean(def.melee)` → 2 melee or 1 ranged windup;
  `dashMax = 1 + wind-step`, `DASH_RECHARGE .46`; `damagePlayer` i-frames only
  on dash; `updateBoss` gates `busy` on `stageIntro > .6`; transitions clear
  tells/rings/projectiles/zones and `setTrack('boss_p2')`; projectile
  telegraphs and spawns share the same `(sx,sy)` origin, direction from
  `(vx,vy)`, width `2*(r+14)`; projectiles draw at collision y; RETURN
  STROKE uses fixed 230 px/s; arc slack .06; stance .62 s + `damagePlayer`;
  parry high bound `PARRY_WIN[1] + .02*meta.parry` mirrored in render.
- **Audio**: `core.js` adds `boss_p2` track, `tell_*` / `bosstell_*` cues
  (mapped in `BOSS_TELL_SFX`), `heartbeat` (118→88 Hz), `playerdie`;
  `Audio.lastSfx` recorded for QA; clear chime always plays.
- **QA**: 71 checks (see redesign-6.3.md).


## 6.3.1 correctness layer

- **Ranged enemies**: `ENEMIES.chochin/koi.atk.strike = 0.12`; `updateEnemy`
  uses `(a.strike > 0 ? a.strike : 0.12)` and sets a fallback on windup end,
  so ranged foes cycle windup→strike→recover→cooldown and can fire multiple
  volleys; `enemyToken` still allows one ranged (`windup || strike`) at a
  time.
- **Persistence at source**: `damagePlayer` saves `progress.hp` on any
  surviving hit; `parrySuccess` Mirror Heart heal does the same. `newProgress`
  adds `healedStage: -1` (normalized). `settleClear(heal)` runs at arena/boss
  clear: clears enemy hazards, heals once (`healedStage !== stageIndex`),
  persists `hp`, builds `pendingDraft` via `buildDraftChoices()` immediately,
  saves, then schedules `onFightCleared` → `enterDraft()`. `retryStage` with a
  pending draft calls `enterDraft()` instead of `startStage`; `enterDraft`
  guards scene/player-dead. Boss transition/death clear
  `zones/ringsV/timers`; Crane dive `later` callback guards
  `bossCanFollow(b)`.
- **Truthful return stroke/parry**: RETURN STROKE `onFire` fires along
  `rt.ax/rt.ay` from `rt.x/rt.y + 18` along the lane; boss spawn offsets are
  collinear; render draws a full 360° parry ring; riposte chains heavy and
  `tryCastBuffered`; Mirror Thief stance no longer double-increments `cycle`.
- **QA**: 72 checks; added ranged volleys/no-freeze, reload damaged HP, draft
  once-only heal, and post-lock RETURN STROKE direction/offset.


## 6.4 Descent layer (full court, gates/map, cast/stance, declutter)

- **World**: `PLAYER/TOTAL` constants unchanged (640×360). `FLOOR = {x0:24,
  x1:616, y0:56, y1:340}` in `art.js` (592×284, 73%). Six floor-first
  736×414 plates drawn at (-48,-27). Camera is static: `camTx=camTy=0`
  (impact kick/shake only).
- **Gates**: `settleClear(heal)` clears hazards, heals once via
  `healedStage`, pre-rolls `buildDraftChoices()`, sets `clearPhase='gates'`,
  `gates=makeGates()` (`BOON` left / `REST|MOON|SPIRIT` right by
  `regionIndex`), `progress.clearedStage=stageIndex`, and saves. In `tick`
  play, the player's distance to each gate accumulates `gateOpen`; at
  `>=0.25` s `commitGate(g)` runs: Boon marks `pendingDraft.gate='boon'`,
  saves, `enterDraft()`; other gates apply rewards (hp/Moon/skill level),
  clear pending/clearedStage, save and `nextStage()`. `retryStage` routes
  pendingDraft to draft or leaves gates; `resumeGates(s)` rebuilds a cleared
  play scene from saved gates; `loadGame` routes `pendingDraft.gate==='boon'`
  to `resumeDraft`, `gate===null`/`clearedStage` to `resumeGates`, legacy
  6.3 pendingDraft (no gate field) to `resumeDraft`.
- **Map**: `KeyM`/`Tab` → `map` action; play tick sets `overlay='map'`
  (freezes sim); overlay handler closes on map/pause/confirm. Draw:
  `drawRouteStrip` (bottom-left 6-node strip during play) and
  `drawMapOverlay` (full route panel with act label, node states, gate
  previews, controls legend); `drawGates` draws torii frames, portals,
  emblems, labels and dwell ring in world space under actors.
- **Input/kit**: `KeyQ: 'cast'` added to `KEYMAP`/`INPUT_ACTIONS` and
  `bufferInputs`; `basicCast(p)` sets `p.castCd=1.0`, fires a `blade`
  projectile (r16, 430 px/s, dmg 16, pierce 2, life .82) without locking
  state; `parrySuccess` sets `p.castCd=0`. `startFlip` swaps
  `p.form`; `dealHit` applies Ink ×1.15; idle move speed Sakura ×1.08;
  bloom gain Sakura ×1.15; Moonrise auto-triggers when `bloom>=100` in
  `updatePlayer` (`bloomT=5.5`); killEnemy while `bloomT>0` blasts enemies
  within 60px for 10. Parry cancel/cast cancel added in global input block
  for `state==='attack' && atk.t>=0.02`.
- **Feel**: constants at top of `game.js`; `HINA_HOLDS` in `render.js`
  match new attack durations; autoAim cone ±0.65 rad while moving;
  hitstop/kick/shake budgets in damageEnemy/damageBoss/damagePlayer/
  parrySuccess/killEnemy; `addDamageText` merges per target;
  `addStatusText` replaces per target.
- **Elites**: `spawnEnemy(kind,x,y,delay,{elite})` → 1.6× HP, +2 radius,
  +1 poise, speed ×1.06, `elite`; `spawnWave` passes `s.elite`; ranged
  elites add one lane; elite Oni schedules a delayed second slam;
  `drawEnemy` draws gold ring/crown and gold HP bar; `killEnemy` awards
  +4 Moon.
- **HUD/overlays**: drawHud compact (petals+Moonrise, style chip, skill
  strip, Cast/Stance kit); HUD drawn only when `scene==='play'` and
  overlay not dead; `drawDraft` title/hint updated, overlay 0.84;
  ending includes Moon reward + held; flash/vignette budgets reduced.
- **QA**: 81 checks (see redesign-6.4.md).


## 6.5 Ascent layer (correctness, balance, dual boon gates, Mirror depth)

- **Bounds/dash**: `updateProjectiles` culls outside `FLOOR ± (60/70,60/40)`;
  `tick` order is timers → player → telegraphs → gates/toast → waves/enemies/
  projectiles; `damagePlayer` and zones accept dash i-frames from `stateT=0`
  to `.14`; `separatePlayer` returns during dash/flip.
- **Gates**: `makeGates` reads pre-rolled `pendingDraft.choices` (active
  bias) and `choicesB` (passive bias); odd `stageIndex` (boss cleared) yields
  two BOON gates with previews, even yields BOON + region reward. `GATE_DWELL
  .2`, `GATE_RY .636`; dwell ellipse test `(dx/r)^2+(dy/(r*RY))^2<=1` shared
  with `drawGates`. `commitGate` slot 1 boon swaps in `choicesB`, sets
  `pendingDraft.gate='boon'`, saves, enters draft; other gates apply reward,
  set `toast`, clear pending/clearedStage, save, `nextStage`.
- **Ending persistence**: final clear sets `progress.clearedStage=5` before
  `onFightCleared`; `loadGame` resumes `scene='ending'` for that state;
  `retryStage` routes it to `showEnding`.
- **Combat**: `gainBloom(amount)` applies Sakura×1.15 and Moonrise×0.3;
  cleave `arc 2.35, range 102, dmg 46, active [.13,.23]`, `HINA_HOLDS.cleave`
  matches; `PARRY_WIN [.02,.14]`, `PARRY_TOTAL .28`, cd `.44`, riposte 1.6;
  `FLIP_CD 1.0`, flip dmg 6/mark 1.1; `basicCast` pierce `ink?2:1` and
  cooldown `1.0*(1-.15*meta.castCd)`; `killPlayer` Second Wind branch sets
  `usedRevive`, hp 4, inv 1.6; elite Chochin 4 lanes spread .5; enemy `fx/fy`
  facing for shield dot; `spawnEnemy` initializes fx/fy.
- **Meta**: `defaultMeta` adds `castCd`, `revive`; `newProgress` adds
  `usedRevive`; `MIRROR_UPGRADES` has 5 rows; `drawMirror` 5-row panel;
  `onboarding` tutorialT plate; `toast`.
- **Render**: `scaledEntry` alpha threshold + 5-bit RGB posterize;
  `drawShadow` 3-band contact; boss scales `.90/.86/1.02` + thief halo/pool;
  `drawGates` outline/glow/ellipse; map/route/HUD layout fixes.
- **QA**: 86 checks.


## 6.6 Resonance layer (ending atomicity, dot foxfire, bespoke thief, produced audio)

- **Ending**: final `settleClear` pays +80 Moon, clears++, resets run fields,
  sets `progress.endingPending=true`, saves; `showEnding` only switches scene
  and clears the flag. `hasActiveRun` recognizes endingPending (Continue
  resumes ending via `loadGame`, which clears the flag and writes save;
  legacy `clearedStage===5` saves pay once). `retryStage` routes endingPending
  to `showEnding`.
- **Combat correctness**: `addZone.dot`; `updateZones` passes `dot:true` for
  foxfire (single pool replaced per dash, r26/dur3/dmg 4+2*lvl); damageEnemy/
  damageBoss short-circuit feel/poise/text for dot; `spawnEnemy.staggerImmune`
  (1.8 s, ticked in updateEnemy) blocks poise application; `spawnWave` sets
  `e.eliteKey`; killEnemy grants +4 Moon only if not in `progress.eliteClaims`;
  updateRings hit-tests ellipse `hypot(dx,(dy-8)/.62)`; boss dash telegraph
  widths 86/86/76; MIRRORED range `dist<=46+p.r`; boss markT 1.1; thief P1
  sequence includes rain; boss slowT removed.
- **Art pipeline**: `THIEF_IMG`/`registerThiefPose` in hina.js; THIEF_ART in
  main.js (base/slash/cast/dash); `buildGeneratedHeroSet('thief')` maps those
  onto the shared strip builder without recolor; HERO_ART adds followSlam/
  followCleave/followSweep/followLunge and strips use them for post frames.
- **Audio**: `assets/music/{title,shrine,bamboo,sanctum,boss,boss_p2,ending}.wav`
  generated offline (16 kHz 16-bit mono); `Audio.ensure` builds sampleBus,
  convolver reverb IR, ambience noise loop; `startSampleMusic` fetches/
  decodes (`loadMusicBuffer`), crossfades (`stopSampleMusic`), preloads all;
  `setTrack` swaps buffers; `pump` falls back to synth only when no buffer.
- **UI/onboarding**: tutorialT waits for stageIntro and sets tutorialDone;
  Kiku portrait procedural; draft name fit cw-8; enemy hp bar kind offsets;
  gate prompt ENTER; QA 92 checks.


## 6.7 Hall layer (walkable hub, weapons, idempotent ending)

- **Hub**: game state `hub {x,y,face,moving,runT,near,msg}`, `hubTalkIdx`,
  `HUB_STATIONS` (gate 320,132 r56; mirror 140,196 r52; arsenal 238,146 r46;
  kiku 500,196 r52). `newGame` resets run (preserving meta), saves and calls
  `enterHub` (scene='hub', audio 'title'). `tick` routes scene hub to
  `updateHub(dt)`: WASD movement/clamps, nearest station, confirm actions
  (`gate`→`startRunFromHub`, `mirror`→overlay, `arsenal`→cycle meta.weapon +
  message, `kiku`→rotating tip), pause→goTitle. `drawFrame` draws `drawHub`
  (+ mirror overlay). `startRunFromHub` opens cold_open first time else
  startStage(0).
- **Weapons**: `WEAPONS` table (`katana/fan/odachi`) with dmg/reach/kb/
  lunge/move multipliers; `defaultMeta.weapon` normalized; `startAttack`
  clones def with scaled dmg/range/kb/lunge; idle/dash-exit speed multiplies
  `weapon.move`.
- **Ending**: `endingPending` + `endingPaid` persisted; final settleClear
  pays/reset/sets both; showEnding keeps pending; loadGame resumes ending
  without paying (legacy pays once); `updateEnding` confirm clears both and
  writes clean save before goTitle.
- **Combat fixes**: MIRRORED condition adds `dist<=46+p.r`; ring band
  `width/2+4`; staggerEnemy/Bell set/respect staggerImmune (35% duration
  during immunity); eliteClaims not reset in killPlayer/retryRun; dealHit
  dot skips mark/stagger multipliers; gate confirm commits; progress.
  tutorialDone persisted; title mirror sub shows clears.
- **QA**: 95 checks.


## 6.8 Grounded layer (per-stage floors, gate staging, hub art)

- **Floors**: `art.js` exports `FLOOR_MAX`, mutable `FLOOR`, `STAGE_FLOORS`
  (shrine/shrineBoss/bamboo/bambooBoss/sanctum/sanctumBoss), `setStageFloor`,
  `inStageFloor`, `clampToStageFloor` (rect unions + ellipses). game.js calls
  `setStageFloor(game.bgId)` in startStage/resume, sets hub/ending to
  `sanctumBoss`, resets on title. `clampFloor`, wave `spawnEnemy` and hub
  movement use it. Five wave spawn positions moved onto painted floor.
- **Gates**: drawGates rewritten with detailed torii geometry, rope/shide,
  lantern glows, portal shaft, reward medallion, dynamic label plate.
- **Map**: drawMapOverlay draws 3 act bands before connectors.
- **Hub art**: drawHub stations detailed (torii, standing mirror, 3-weapon
  rack with weapon glow, seated fox Kiku + ofuda); kikuPortrait redrawn via
  Pen; dialogue portrait draws 52×52 inside frame; removed
  assets/kiku-portrait.png and its loader constant.
- **Title/ending**: drawTitle pulse/mist; drawEnding mended-mirror disc.
- **Version**: footer v6.8 · GROUNDED, ART_VERSION 68. QA 95 checks.


## 6.9 Rite layer (flow safety, display type, crisp actors, build depth)

- **Safe intro**: `stageIntro` clamps to 0; during intro, waves wait and
  enemy/boss/projectile/zone/ring updates are skipped; tutorialT begins
  after intro. QA helper wraps `__game.startStage` to skip intros except the
  dedicated intro test.
- **Flow**: `retryRun` resets run fields incl. eliteClaims, saves and calls
  `enterHub`; `updateEnding` confirm clears endingPending, saves and enters
  hub; `newGame` preserves meta + seen + tutorialDone; title NEW RUN opens
  `overlay='confirm'` when active save exists; drawConfirm modal; settings
  overlayReturn pause restores pause; goTitle/enterHub/startStage/draft call
  `input.clearTaps`.
- **Viewport**: `fitCanvas` CSS fit = min(vw/W, vh/H); no crop; reduced
  motion media query seeds `loadSettings`.
- **Hub**: HUB_STATIONS have block/anchorY/talkR; updateHub pushes player out
  of station footprint circles before ellipse clamp; near test anchors;
  drawHub depth-sorts stations around the keeper; prompt plate bottom-center.
- **Display type**: core.js `D` 7x9 alphabet, `dispRows`, `displayWidth`,
  `drawDisplay`; render.js uses for logo, hub, draft, pause, settings,
  mirror, boss intro, map, death, ending.
- **Crisp sprites**: `scaledEntry` area-coverage downsample + hard alpha
  threshold + `crispPalette` snap; nearest fallback if readback blocked.
- **Combat readability**: addDamageText merges <0.5s and stacks with
  collision; bossCall writes `game.bossCall` drawn under boss bar; tick
  decays it.
- **Portraits**: thiefPortrait/hinaPortrait Pen 64x64 caches; drawDialogue
  uses 52x52 for all marks.
- **Screens**: map rewrite with region cards/motifs; drawDead compact card;
  drawEnding procedural dawn/mirror-mirror scene.
- **Content**: SKILLS 21; icons ICON_KINDS 21; castSkill cases fox-swap,
  lotus-bloom, blade-flurry, thunder-seal; passives hooks in maxHpOf,
  startAttack, damagePlayer parry window, parrySuccess, moonMul/settleClear.
  BOSSES hp 1400/1800/2300; settleClear(0) on clear; REST +3, MOON +2.
- **Safety**: floor rect overlaps >=30px; updateProjectiles/Zones/Rings/
  Telegraphs/Timers iterate slices and remove by identity via removeFrom.
- **QA**: 103 checks.


## 7.0 Guard layer

- **Dodge-only hazards**: oni slam (2 places), Bell toss blast, Crane storm,
  Thief rain/hail call damagePlayer/bossHit with `parryable:false`; telegraph
  style `aoe` (TELE_STYLE + inner X in drawTelegraphs).
- **Boss poise**: spawnBoss adds `poise/poiseMax=130`; damageBoss non-dot
  adds poise and triggers stunT/busy/cd + BREAK text/ring/audio; reset on
  phase transition. BOSSES hp 3000/4000/5000.
- **Misc**: stance telegraph r=46+p.r; spiritTarget() deterministic pick
  reused by gateRightInfo/commitGate (+1 petal heal); maxHpOf adds vigor
  level; bloomT base 5.5 + 0.5*moon-siphon; lastDepth saved in killPlayer;
  lastMoon normalized/saved in progress; boss dash targets use
  clampToStageFloor.
- **QA**: 107 checks.


## 7.1 Gale & Claw layer
- enemies-art.js adds `tengu`/`nekomata` Pen drawings + frame tables
  (tenguFrames: idle/chase/windup/strike; nekomataFrames: idle/run/windup/
  strike); buildYokaiFrames registers them; sprites.js maps `anim.tengu` /
  `anim.nekomata` + idle aliases; render ACTOR_SCALE adds 0.78 / 0.64.
- content.js ENEMIES adds `nekomata` (fast melee) and `tengu` (3-way
  ranged) and adds them to region waves (validated by inStageFloor QA).
- QA: 108 checks.


## 7.2 Edge layer
- game.js: break clears telegraphs/rings/ringsV, filters boss projectiles and
  zones, sets breakT; updateBoss returns early while stunT>0; poise guarded by
  stunT; dash endpoint no 0.62 factor + dashDur; MIRROR BURST aoe/parryable
  false; ring objects parryable:false; previews use moonMul; maxHpOf cap 15;
  pickDraft heals Fox Vigor max gain; damage lanes y-74/-84, RIPOSTE y-100;
  ring draw X marks; break banner + poise meter in drawHud; compact hub msg;
  tutorial copy teaches gold vs orange X.
- render.js/index.html/styles.css: version v7.2, portrait rotate overlay.
- QA: 108 checks.


## 7.3 Clarity layer
- render.js: TELE_STYLE gold pale / aoe crimson; drawTelegraphs fill alpha
  lowered, 2px hatch + crosshatch, perimeter X at cardinals r+5; ring X
  marks; tutorial copy; boss plate 332 w/ GUARD inside + 6px 5-segment bar;
  break banner y=52 + bossCall suppressed during breakT; hitFlash tint
  alphas 0.24/0.26; hub message panel 360w side-anchored dynamic height.
- game.js: addStyle no longer spawns floating rank text (HUD chip only).
- enemies-art.js: richer tengu/nekomata drawings; content spawns moved;
  render scale nekomata 0.70. QA 108 checks; version v7.3/ART 73.


## 7.4 True layer
- game.js: full-speed enemy/boss projectile velocities; Nekomata normalized
  lunge; dash telegraph clamped endpoints; poise 170/2-10-14, stun 1.5,
  broken damage x1.3, breakT 1.35; boss settleClear(1). render.js: tutorial
  y284/short copy, wave indicator, MOONRISE idle label, map info wrap, hub
  idle hint; styles rotate overlay all portrait. QA 111 checks.

## 7.6 On Model layer
- hina.js `heroFrameFromImage` foot-pivot normalization (bbox + bottom-20%
  centroid → HERO_AX 104 / HERO_AY 138); generated attack strips use real
  follow drawings; hero-lunge flipped right; U/D strips added
  (atk1-3U/D, heavyU/D, dashatkU/D). main.js all-or-nothing 44-image pack
  (12 s timeout), non-blocking boot with procedural fallback.
- game.js: cleave hold carry (0.055 s, atk.t +0.02), PARRY_WIN[0]=0,
  cone-limited auto-aim ±1.15 rad, windup knockback suppressed, slash arcs
  `top=true`. Version v7.6 · ON MODEL.
- animation/art judge 5.0/10; combat 6.3/10; UX 6.4/10.

## 7.7 Attuned layer
- render.js: `attackDirSuffix` fixed (`Math.abs(aimX ?? 0)`, vertical
  threshold 0.6) so pure vertical/45° aims select U/D and cleave included;
  `pickPlayerFrame` chain carry-over uses previous strip's post-contact frame
  for first hold beat; light pre-holds lengthened; pause two-panel BUILD
  inspector; footer v7.7 · ATTUNED. HINA_HOLDS sums preserved. `steel1`
  #6992b0; `#view:focus-visible`; `#sr-status` aria-live.
- hina.js: cleave contact uses sweep pose (bakes-free ring), authored
  cleaveU/cleaveD 11-frame strips; heavyD/heavyU vertical recovery.
- game.js: LIGHT 11/13/18, HEAVY 68, CLEAVE 78, DASH_ATK 68; startAttack
  records `from` + previous aim for chain carry; kbMul windup/strike 0;
  enemy lunge locked at windup start. Measured DPS light 147.4 / dash 153.0
  / heavy 178.5 / cleave 185.8.
- main.js: ART_VERSION 77; 18 s image timeout; one retry of missing images;
  generated pack applied only on title/hub/ending (`__ART_PENDING` deferral,
  never mid-fight).
- QA 114/114, 0 errors; noart clean; docs redesign-7.7.md + KG-085.

## 7.8 True Aim layer
- content.js exports `WEAPONS` (fan dmg .94 move 1.12; odachi dmg 1.2
  reach 1.08 move .88 lunge .78); passive/guard descriptions updated.
- game.js: chain re-aim = movement input else `nearestTargetAny(240)`;
  dash-exit re-aim; heavy buffer preserved except light1/2->heavy chains;
  HOLD CLEAVE repeats while held; late upgrade requires `a.t < active[0]`;
  enemy telegraphs tagged `src`, cancelled on kill/poise-break/stagger and
  skipped by `updateTelegraphs`; enemy/boss facing locked while committed;
  Widow melee override removed; Sakura Guard shieldT 5/5.4/5.8;
  light1/2 active[0]=0.052, dash active[0]=0.034; tutorial three-step
  player-paced (`tutorialStep`, 6s timeout/Enter) with `tutorialMessage`.
- render.js: `HINA_HOLDS` all >=0.0167s and sums exact; vertical strips
  follow-through exits; cleaned hero-slash/rise/sweep assets; `heavyD`
  separate slam strip; lunge/sweep horizontal contacts; `buildModel`,
  `effectiveSkillCd`, `draftRankEffect`, `tutorialMessage` exported; pause
  BUILD truthful + 2-column passives; draft rank delta line; reduced-motion
  title/ending/ambient/pulse/flash gating; shake-off disables zoom kick;
  footer v7.8 · TRUE AIM.
- main.js: state-aware `#sr-status` (selected rows, build, draft effects,
  tutorial, gates, boss phase/HP bucket, ending, dead, overlay priority,
  stable play SR); OS reduced-motion precedence + media listener; coarse
  landscape keyboard-required hint; art fallback notice/RELOAD ART.
- enemies-art/boss-art: wind-up coils idle/base silhouette, strike cutout
  only at contact. QA 127/127, 0 errors; noart clean; docs redesign-7.8.md
  + KG-086.

## 7.9 Reliable layer
- game.js: HEAVY dur .38 active [.18,.28], CLEAVE_HOLD .15, CLEAVE_REPEAT .25
  with `p.cleaveRepeatT` gating idle hold-repeat and set at cleave end;
  boss facing follows unlocked `trackSrc` telegraph then freezes; owner
  guard in updateTelegraphs also checks boss stun/dead; cancelEnemyTelegraphs
  added for stagger-immune branch, Kasa shield break, Glass Bell zone;
  dash-exit aims held movement or 360° nearest; Sakura Guard shieldT
  4.1/4.2/4.3; tutorial step2 peeks `cast`; centralized `toggleSetting`
  denying locked rows.
- main.js: rawSettings + effective `settings` with OS reduced-motion runtime
  overlay (`syncEffectiveSettings`), media listener never writes prefs;
  settings SR lock note; pause SR controls; copy cleanups; ART_VERSION 79;
  art-failed body class.
- render.js: HINA_HOLDS.heavy [.030,.045,.055,.050,.050,.050,.032,.028,.022,
  .018]; buildArtEffect/draftRankEffect per-skill truthful effects (ASCII -);
  BUILD panel py16/ph328, HP/weapon header, effective cd + per-skill effect
  per art, full 2-line passives in 2 columns; draft effect wraps <=136px;
  settings system-lock line; reduced-motion telegraph/ending/hub static.
- hina.js: restored full hand+katana cutouts assets (revert cleanup);
  up strips recover on rise, down on followSlam; no followCleave teleports;
  flip no cast pose. core.js: interactive-button Enter/Space passthrough;
  loadSettings returns raw prefs only. CSS: small hint hidden on non-coarse
  title, coarse top-right, art-fallback top-right + hides hint.
- QA 134/134, 0 errors; noart clean; live smoke; docs redesign-7.9.md + KG-087.

## 8.0 Mirror Pact layer
- content.js: 32 SKILLS (15 active/17 passive; 3 actives + 5 passives + 3
  duos added), SKILL_META owners/rarity, EVENTS (2), third arena waves per
  region, WEAPONS identity descriptions.
- game.js: gilt currency (newProgress/normalize/kill/clear/retry reset);
  makeGates branches (stage 2 SHOP vs MOON, stage 4 EVENT vs SPIRIT);
  openShop/updateShop/finishShop, openEvent/updateEvent/finishEvent scenes;
  grantSkill helper; new castSkill cases + duo effects (Tempest, Barrage,
  Storm Seal second blast) + flow-state cd; keen-edge/dash-fang/odachi poise/
  fan slow/light3 dash refill; bossArmor lightChain x0.65; six-step dojo in
  tutorial logic; telegraph styles gold/ink/aoe normalized.
- render.js: drawShop/drawEvent scenes; drawDraft owner/rarity bands +
  wrapped effect; tutorialMessage 6 dojo prompts; map/pause legend; pause
  empty-arts copy + gilt; buildArtEffect/draftRankEffect new entries; footer
  v8.0 · MIRROR PACT.
- main.js: SR branches for shop/event; ART_VERSION 80. icons.js: aliases for
  11 new skills. sprites/art/render readback contexts use
  willReadFrequently:true (0 boot warnings). QA 137/137.

