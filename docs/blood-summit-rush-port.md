# Blood Summit Rush — full port notes, parity checklist & QA contract

Target: **Blood Summit Rush** (`apps/blood-summit-rush/`) — a full Blood-language
port of **Summit Rush** (`apps/summit-rush/`, kept intact as the behavioural
reference). The simulation is a dependency-free WebAssembly module built from
`apps/blood-summit-rush/src/main.blood`; the visual stack is Three.js driven
entirely from Blood's world/physics packet.

> **Snapshot status (current main — geomorphology v3 + art/sky v4 + Blender hero + wingsuit assets):**
> - **Core complete:** Blood v0.0.25, 20/20 Blood tests, `game.wasm`
>   88,453 bytes with zero imports (sha256 `c84beac80802cdca…`), non-overlapping
>   768-float packet below. Handling tuned for snappier feel (roll ease 9.5,
>   pitch ease 6.2, pitch rate 2.3/2.7 rad/s, yaw authority 1.04).
> - **Geomorphology v3**: rewrote `terrain_y` / `center_x_calc` in Blood — three-act
>   mountains (headwall/chute → bowl/chute → runout), 436–650 m centerline
>   swings, ridged walls, Gaussian spurs/gullies, per-map archetypes. Rivals
>   launch near the player's drop-in altitude (`rival_start_lift`).
> - **More & bigger moving fans (Blood + render):** obstacle mix now 20 rotors /
>   20 pillars (alpine), 18 rotors / 22 towers (Glassfall), 20 rotors / 20 ice
>   spires (Glacier); rotor radius 46–66 m, faster spin 1.4–2.1 rad/s and a live
>   drifting center (`sin(runTime*0.52+phase*1.9)*22*width`, `cos(runTime*0.43+phase*1.3)*13`)
>   shared by Blood collision and renderer sync.
> - **Environment/sky v4**: per-pixel terrain material, corridor-dense non-uniform
>   grid (~330k tris), snow-capped strata cliffs, per-map animated skies (Glacier
>   aurora, Glassfall searchlights/smog, Gale storm sheet-lightning, Redhorn dust,
>   Peak god rays, Needle cirrus halo, Hollow mist), plus living map systems:
>   alpine gondola lift lines with 10 moving cabins, 2 drifting airships on every
>   map, spindrift; Glassfall 60 moving cars, 8 river barges with wakes, animated
>   holo billboards, skybridges, rooftop halos; Glacier snow devils, drifting ice
>   shards, serac clusters, ice arches, frozen leviathan ribcage.
> - **Blender-authored hero assets**: headless Blender 5.3.1 pipeline
>   (`tools/blender/`, regenerate via `tools/blender/build_all.sh`) produces 9
>   modelled, vertex-coloured game assets (`fan_blade`, `fan_shroud`, `fan_hub`,
>   `airship`, `gondola`, `city_car`, `river_boat`, `ice_crystal`, `icicle_pillar`;
>   ~10.2k tris, 256 KB base64 runtime pack under `render/assets/models/`) plus
>   10 biome signature models (`render/assets/models/biome/`, 14k tris), a 6-part
>   pilot fidelity kit (`render/assets/models/pilot/`, 6k tris) and a complete
>   wingsuit body + wing kit (`render/assets/models/wingsuit/`, 10.9k tris:
>   sculpted torso/pelvis/tail, neck collar, articulated arms/legs with joint
>   armour, 8 character-specific cambered closed-airfoil wings with ribs, trim,
>   livery tip panels, tip fins and lights) — all live in-game, replacing every
>   procedural body/wing primitive; previews in `qa-shots/blender/`.
> - **CC0 external surface/detail round**: curated Poly Haven + ambientCG CC0
>   downloads (ledger at [asset-licenses.md](asset-licenses.md), manifest at
>   `tools/cc0/manifest.json`) normalized in Blender to 10 scanned rock/forest/
>   prop models (`render/assets/models/cc0/`, 8.2k tris) + 512px snow/ice diffuse
>   & normal maps (`render/assets/tex/cc0/`). Live in `world.js`/`textures.js` with
>   procedural fallback; rival helmets/accents tinted per pilot livery.
> - **Camera**: ring look-ahead + ring zoom pulse removed (15d844f); smoothed
>   chase camera with translation carry, FOV/dolly + aspect compensation,
>   launch swoop, crash/finish pullback + crane orbit outro, smooth hand-offs.
> - **Host/UI polish**: single rival tag per rival, hint dismisses on first
>   input/ring, responsive portrait race strip, 844×390 landscape HUD reflow,
>   larger portrait framing, rival near-camera fade/LOD, mobile DPR cap 1.5 with
>   0.85 adaptive start.
> - **QA:** `blood test` **20/20**; `scripts/test-blood-summit.mjs` **87/87**
>   (83 previous + CC0/pilot kit + full Blender wingsuit replacement check); old `scripts/test-summit.mjs` **71/71** untouched. Judge
>   review archived at [blood-summit-rush-judge-review.md](blood-summit-rush-judge-review.md).
> - Desktop 1280×720: 60 fps, 294–324 calls / 610k–714k tris, sim ~120–220 µs/tick.
>   Mobile 390×844: 60 fps at 1.25× quality, 279–312 calls / 677k–713k tris.

---

## 1. Ownership split: Blood core vs browser host

| Concern | Blood core (`src/main.blood`) | Browser host (`main.js`, `index.html`, `styles.css`) |
|---|---|---|
| Terrain height & valley centreline | `world_height(map, x, z)`, `center_x(map, z)` — single source of truth | Builds mesh/trees/sky from the core functions; never mirrors the math in JS |
| Map catalog & course shape | 7 `Course` records: difficulty, theme, hazard kind, landmark kind, seed, finish_z, bend/twist/width/ridge/spur/phase, wind, turn/drag/draft mods, lift | Skyscapes, palettes, climate/snow, landmark/tower/ice models keyed by theme/map id |
| Entity generation | 32 rings, 40 obstacles, 5 rival seeds, 10 hazard zones, 4 secrets, 1 landmark gate (`world_data`) | Instances/renders them from the packet; landmarks align to the gate at `692..699` |
| Frame simulation | `reset`, `to_menu`, `tick`: gravity/drag/lift, tuck/flare, bank→turn, stall, trick coupling/recovery, wind & hazard forces, draft, rings/lines/chain, tricks, near misses, risky/boost/landmark gates, secrets, collision/crash, avalanche, race standings/rubber-band, sectors, finish, zen rules | Calls `reset`/`to_menu`/`tick` at display rate, feeds input bits/axes, reads the 768-float output packet |
| Scoring & events | Score = dist + bonus + skim; ring/trick/line/landmark/secret/near-miss/surge points; event bit mask | Flash/toast/HUD copy, audio/FX on event bits, summary/medals/records |
| Modes | `mode` 1 descent, 2 survival, 3 race, 4 zen; 5 crash, 6 finish | Mode buttons/descriptions, mode-specific HUD/summary/records |
| Persistence / meta | None (deterministic stats only; `seed`/`wind_mod`/`tailwind`/`risky_mult`/`target_time` inputs) | Profile, XP/levels/unlocks, missions, secrets found, records, daily/weekly history, ghosts, settings, audio mute |
| Rendering / post | None | **Three.js visual stack** (`render/`, `vendor/`): scene, sky/lighting, terrain meshes sampled from `world_height`/`center_x`, entities placed from `world_data`, upgraded flyer models, landmarks/city/ice, particles, bloom/ACES/speed blur |
| Audio | None | WebAudio synthesis in host |
| Input / UI / accessibility | Input bitmask contract only | Keyboard/mouse/touch/gamepad, menus, pause/summary, onboarding, focus/ARIA, responsive layout |

### 1.1 Render architecture: Blood simulation + Three.js visual stack

```
Blood core (game.wasm, 59.8 KB, zero imports)
  reset / to_menu / tick / world_data / world_height / center_x
        │  768-float output packet (header 0..63 + rings/obstacles/rivals/
        │  hazards/secrets/landmark 64..699) + 192-float state
        ▼
Host (apps/blood-summit-rush/main.js, index.html, styles.css)
  input capture · camera · HUD/menu/settings/summary · profile/meta · audio
  viewState built from Blood out packet + cosmetic metadata only
        │  setMap(mapId, worldDataF32)      (map change)
        │  update(outF32, viewState, dt, now) (every frame)
        │  renderInfo() -> { calls, tris, backend, quality, ... }
        ▼
Three.js render layer (render/scene.js + render/*.js + vendor/**)
  scene graph · sky/fog/lights · terrain from world_height/center_x
  rings/obstacles/hazards/secrets/landmark from world_data coordinates
  player + 5 rival flyers (models.js, upgraded beyond Summit) · trails/FX
  bloom + ACES grade + speed blur + adaptive resolution
```

**Hard rules**

1. **Blood is the only game/world-math authority.** The render layer never
   computes terrain heights, valley centre, course bends, collision, scoring or
   rival pace in JS; it samples `world_height`/`center_x` and reads entity
   positions from the 768-float packet (`world_data` at map load, `tick` output
   each frame).
2. **Host owns the frame contract.** `R.setMap(mapId, worldDataF32)` on map
   switch; `R.update(outF32, viewState, dt, now)` per frame; `R.renderInfo()`
   for telemetry/QA. A missing render module degrades to a cleared canvas, not
   a crash.
3. **QA observes the Three stack from outside.** The test suite appends a
   non-invasive wrapper to the served `vendor/three.module.js`
   (`WebGLRenderer.prototype.render`) to capture `{ renderer, scene, camera }`
   without requiring host-only debug code, then inspects renderer info and the
   scene graph against Blood `world_data`. The host may also expose
   `window.__bloodSummit.three = { renderer, scene, camera }` (optional, not
   required).

---

## 2. Feature parity checklist vs `apps/summit-rush/`

Legend: **Core** = in the v2 Blood core (`3f84dc9`); **Host** = in the browser
host (`2b76be5`, v2); **Three** = in the pending Three.js render layer
(`t3/blood-art-three-js-render-layer`); **Gap** = not yet implemented or a
documented parity difference. “Tested” refers to `scripts/test-blood-summit.mjs`.

### 2.1 Runtime, maps and world

| Feature | Summit Rush reference | Blood port status | Test coverage |
|---|---|---|---|
| Dependency-free wasm core, zero imports | Three.js app (no wasm) | **Core**: built at `3f84dc9`, 59,857 B, zero imports; exports `memory`, `blood_alloc`, `blood_free`, `__wasm_call_ctors`, `reset`, `to_menu`, `tick`, `world_data`, `world_height`, `center_x`; `package.blood` ffi list updated | Static compile/imports/exports/MIME checks |
| 7 maps: The Peak, Needle Ridge, Hollow Giant, Redhorn, Gale Pass, Glassfall, Glacier Bores | `src/maps.js`: seeds, finishZ, difficulty, wind, course profile, theme/mods, landmark, hazard kit, palette/climate | **Core**: 7 `Course` entries + `world_data` header (id 0..6, difficulty, theme 0 alpine / 1 city / 2 glacier, hazard 0..6, landmark 0..6, finish_z, course params, wind, turn/drag/draft, ring spacing/caps). **Host v2**: per-map metadata, sky/palette, runs on all 7; **Three**: per-map relief/sky/climate/landmark models pending merge (visual checks prepared) | Core header checks for all 7; host runs + screenshots/pixel probe on all 7; Three visual group pending |
| Terrain & valley shape per map | `world.setCourseProfile`, `heightAt`, `centerX` | **Core**: `world_height` / `center_x` use per-course bend/twist/width/ridge/spur/phase/theme wall terms; tests confirm valley walls (`side - centre > 40m`) and distinct centreline. **Host v2**: terrain mesh samples Blood exports (no JS course mirror); **Three**: richer terrain strata/relief/instancing pending | `world_data` terrain profile check; new visual check requires 7 distinct terrain meshes (≥1500 tris) built from Blood heights |
| 32 rings per course: normal, risky (red), boost, landmark | `world.rings`, 5-ring lines, risky/boost/landmark gates, drifting gate support | **Core**: 32 rings, kinds 0..3, aligned landmark ring at `landmark_ring_index`, 5-ring line, risky ×`risky_mult`, boost speed/0.9 s, landmark +1000 base. **Gap**: ring `yaw` is 0 everywhere; Summit drifting gates not modelled | Core ring counts/kinds/alignment; normal/risky×2/boost/landmark/line events; host ring pass HUD |
| Obstacles: pillars, rotors, ice spires, Glassfall towers | `world.colliders` / rotors / city towers | **Core**: 40 obstacles (kind 0 pillar, 1 rotor, 2 ice spire, 3 city tower); rotors use 3 blades + spin; collision tests cover pillar/tower/spire; near miss rings around obstacles | Core validity/kinds per theme; crash kinds (pillar=1, spire=3, tower=4, terrain=0); host static world_data |
| Hazard kits: thermals, ridge shear, cold sinks, rockfalls, gusts, canyon gusts+draft, icefalls | `maps.hazardKit` + `world`/`player` zone effects | **Core**: 10 hazard zones, counts 8 (Peak) / 6 / 4; thermals=updraft (+bonus), sinks=downdraft, shear/gust/canyon=side force; Glassfall draft from towers; Glacier turn/drag mods. Core design note: **rockfall/icefall maps use corridor forces, not falling-object collision** (documented parity difference vs Summit falling rocks/ice) | Core hazard count/strength/entities; survival/race host; hazard VFX not asserted |
| 4 secrets per map | `world.secrets` + per-map profile persistence | **Core**: 4 secrets inside the corridor (`±240..280 m`), pickups once each (`secret_mask`), +250 + surge, found flag in tick output slot `676 + i*4 + 3`. **Host v2**: secret pickups/FX + profile fields; **Three**: secret pickup models pending | Core pickup/once/flag; host persistence not yet covered |
| One signature landmark per map (7 kinds) | iceLake / colossalArch / hangingGlacier / monolith / iceCascade / glassCrown / iceBore | **Core**: landmark geometry + gate (`x,y,z,gx,gy,gz,r,kind` at `692..699`); landmark ring aligned to gate; passing pays 1000 base. **Host v2**: basic landmark stack; **Three**: signature landmark models per kind pending merge; new check requires geometry near each Blood gate | Core alignment + landmark pass score; host world_data alignment on 4 maps; new visual landmark check pending |
| City draft (Glassfall) & ice handling (Glacier) | `maps.js` `mods: {draft}`, `{turn, drag}` | **Core**: `header.draft=1` for Glassfall, draft speed from towers; Glacier `turn_mod=0.78`, `drag_mod=0.93`, ice spire obstacles | Core header mods/kinds; deterministic draft numeric test is a follow-up (host/flight feel) |

### 2.2 Flight, tricks, scoring & modes

| Feature | Summit Rush reference | Blood port status | Test coverage |
|---|---|---|---|
| Wingsuit flight: dive/pull, bank→turn, stall, speed/altitude | `src/player.js` | **Core**: pitch/roll smoothing, gravity/drag, tuck/flare modifiers, speed clamp, stall sink, wind + hazard coupling, skim, draft | Deterministic core physics: dive accelerates/pitches down, pull climbs, tuck faster than glide, flare bleeds speed/climbs, bank left/right roll+yaw; host ArrowDown/ArrowUp keyboard |
| Tuck / flare (Space / Shift / touch hold) | `player.js`, HUD controls | **Core** input bits 1/2; **Host v2** keyboard/touch wired and tested | Core tuck/flare; host keys |
| Barrel roll (Q/E) & front/back flip (Z/C), buffered combos | `player.js` trick system, `COMBO_NAMES` | **Core**: input bits 4/8/16/32, 0.55 s roll/flip with path coupling, queued trick, recovery (0.68 turn, 1.3 drag for 1 s), combo/variety/low-altitude multipliers, low trick bit. **Gap**: no named trick set (Double/Corkscrew/etc.) or style-rank UI | Core roll/flip type, trick event, low-trick bit, recovery, score; host Q trick + mobile touch ROLL |
| Proximity / low-line / skim scoring | `player.proxMult`, ground effect, style sustain | **Core**: `prox` 1..3 by altitude, `low_line_time`, skim speed bonus + surge + points | Core low-line prox/skim |
| Rings, chains, 5-ring lines, risky/boost gates, landmark gate | `main.js`, `hud.js` | **Core**: chain ×1.25..×3 (cap 8), risky gate ×`risky_mult`, boost +12 speed/0.9 s, landmark event, 5-ring line bonus, event bits; score in output | Core normal/risky (×1 vs ×2)/boost/landmark/line events; host ring pass |
| Flow surge auto-fire | `player.chargeSurge`, HUD surge meter | **Core**: surge 0..1, auto-fires at 1 (event 128), 2.2 s speed boost/cap +26 | Core surge trigger (`EV_SURGE`, `surgeT`, speed); host surge HUD via out |
| Near-miss | Summit near-miss chain/audio | **Core**: obstacle near miss in `[1.15r, 2.3r]` pays `60 × prox`, +0.05 surge, `EV_NEAR` (2048), 0.35 s cooldown; tested | Core near-miss check (points/surge/no crash) |
| Crash kinds & summary | crash titles, DNF rules, summary highlights/grade/medals/XP | **Core**: terrain/pillar/rotor/spire/tower/avalanche crash kinds (0..5), mode 5, event 64; finish mode 6, event 256, `finish_time`; finished state locks outcome. **Host v2**: crash/finish summary with medal, highlights, sectors/ghost/race, FLY AGAIN restart; **Gap**: XP/share-line depth vs Summit | Core all crash kinds + finish lock; host crash → summary → FLY AGAIN restart; new visual summary backdrop check |
| Modes: Descent / Survival / Race / Zen | `mode-btn[data-mode]`, mode descriptions, mode-specific records | **Core**: mode 1..4 in `reset`; survival starts avalanche active; race updates rivals/standings; zen crashes bump instead; race has no avalanche (core note) | Host menu 4 modes; host survival/race/zen runs; core zen tower/terrain immunity |
| Survival avalanche chase / ride / outrun | `src/avalanche.js` | **Core**: starts 150 m behind, escalates in survival, closes/catches when gap < 6 m (crash kind 5), ride bonus/surge, outrun at wall end line (+500, `EV_OUTRAN`, clears active), activates in late descent at 68% | Core survival active/closes/escalates/burial, outrun, descent activation; host survival active |
| Race: 5 rivals, schedules, rubber-band, standings, pass event, sector splits | `src/rival.js`, race HUD, records | **Core**: 5 rival slots seeded from difficulty/seed, rubber-band ±6% based on gap (ahead/behind tested), `race_pos`/`race_total=6`, `race_target`, `EV_RACE_PASS`, finish ranking against already-finished rivals (core test), 3 sector splits at 25/50/75% (`EV_SECTOR` on crossing). **Host v2**: race strip, positions, sector chips, 5 rival tags; **Three**: 5 rival 3D flyer models pending merge (new check); **Gap**: generic rivals only (no named temperaments/outcomes) | Core field/rubber-band/pass event/sector splits; host race field/rubber-band/sector; new visual 5-rival-model check pending |
| Daily / weekly challenges | `src/daily.js`: date hash → map, seed, rotating modifier; own record history | **Core**: accepts `seed`, `wind_mod`, `tailwind`, `risky_mult` in `reset` and echoes them (output 51..53); **Host v2**: date hash → map/seed/modifier, challenge chips/brief/history; **Gap/limitation**: `world_data(map_id)` is stateless so ring/obstacle/hazard/secret layout cannot vary by daily seed (reset `seed` varies rival phase only) | Host menu checks buttons exist/select/start; deterministic seed layout not asserted (gap) |

### 2.3 Meta, menus, presentation and platform

| Feature | Summit Rush reference | Blood port status | Test coverage |
|---|---|---|---|
| Profile: XP, levels, unlocks, best by map, secrets, race/survival/daily/weekly history, settings persistence | `src/profile.js`, localStorage | **Host v2**: `localStorage` profile (`blood-summit-rush-v2`): career/per-map bests, per-map ghost time, race records, daily/weekly history, settings; secrets/XP/mission depth still partial | Host menu stats; host zen no-record comparison; tests unlock maps via exposed profile/storage before map runs |
| Missions (3 per map), medals, stars, ring targets | `src/missions.js`, `profile.js`, HUD mission list | **Gap** (host + persistence). Core output supplies rings/risky/tricks/lines/ride/low line/top speed/landmarks/secrets metrics | Not asserted (follow-up) |
| Flyers/characters (perks/stats/liveries), portraits | `src/characters.js`, `models.js`, `portraits.js` | **Host v2**: cosmetic roster metadata/colours for player + rivals; **Three**: upgraded 3D flyer models (sculpted helmet/visor, articulated limbs, membrane seams, livery, flutter) pending merge; full Summit roster/perks picker still partial | New visual player + 5 rival model checks pending; roster UI not asserted |
| Personal-best ghost + live ghost split | `src/ghost.js`, output slots `ghost_target_time`/`ghost_delta` | **Core**: output slots 49/54 compare against `target_time`; **Host v2**: stores per-map ghost time + live ghost delta chip; **Gap**: full recorded ghost replay model | Not asserted (follow-up) |
| Start menu: map/mode pickers, challenge buttons, brief, missions, secrets, best, settings/sound, launch | `summit-rush/index.html` + `main.js` | **Host v2**: 7 map cards, 4 modes, daily/weekly chips + brief, best/record rail, settings/sound, launch | Tests assert 7 maps, 4 modes, launch/settings/daily/weekly on desktop & mobile |
| Settings sheet: sensitivity, invert pitch, FOV, camera distance, shake, volume, reduced motion; reset defaults; accessible from pause | `summit-rush` settings dialog | **Host v2**: dialog with live ranges/checkboxes, persistence, reset defaults, accessible from menu + pause | Test opens settings, requires ≥2 visible inputs, changes one, checks storage/UI persistence, closes via close/Escape |
| Onboarding/tutorial modal (desktop/touch/gamepad aware, freezes run) | `#onboard`, `hud.isTutorialOpen()` | **Gap/partial**: hints present; full Summit onboarding sequence not verified | Suite auto-dismisses any visible onboarding; flow not asserted (follow-up) |
| Pause / resume / restart / quit, true freeze | `pause` overlay, Esc, R | **Host v2**: pause/resume/restart/quit, settings from pause, true Blood tick freeze | Host pause/resume freeze check; new visual live-frame check behind pause overlay |
| Run summary: score, dist, top speed, rings, time, best trick, medals, XP/level, highlights, race/daily/ghost, share line | `#over`, `hud.js`, summary logic | **Host v2**: score/dist/top/rings/time/best trick/medals/highlights/sector/ghost/race lines, FLY AGAIN restart; **Gap**: XP/share-line depth | Host crash summary visible, crash copy, FLY AGAIN restart resets run; zen no summary; new visual backdrop check |
| HUD: speed/alt, score/dist/rings/time, proximity, recovery, combo, surge, flash, rival/ghost gap, finish cue, level/XP | `src/hud.js` | **Host v2**: speed/alt, score/dist/rings/time, surge, combo, recovery, low-line tag, avalanche gap, race strip, ghost chip, sector chip, finish cue, telemetry + touch deck; **Gap**: mission/XP/level tags | Desktop/mobile HUD layout; telemetry SIM µs + FPS; host ring/trick HUD updates |
| Rendering: procedural terrain/trees/sky/aurora/palettes, landmark models, towers/ice, rings/rotors/avalanche wall, flyer/rivals, snow/speed lines, bloom/CA/speed blur, rock detail texture | Three.js `world.js`, `sky.js`, `models.js`, `particles.js`, `bloom.js`, `postfx.js`, `textures.js` | **Host base `2b76be5`**: primitive WebGL2 single-valley terrain, instanced pines, sky shader, props/FX, bloom/CA/speed blur, **chevron player/rival quads**. **Three (merged)**: `render/` + `vendor/` scene with upgraded models/maps/landmarks/city/glacier/post — see §2.4; polish pass adds smoothed chase camera + cinematics | Baseline non-blank pixel probes + 11 Three visual checks pass (83/83) |
| Audio: synthesized wind, ring/trick/surge/near-miss/crash/finish/level-up, mute persisted | `src/audio.js` | **Host v2**: synthesized wind/avalanche beds, chimes/whoosh/riser/crash/finish/secret/sector, master volume + persisted mute | Not asserted beyond no errors |
| Input: keyboard (WASD/arrows, Space/Shift, Q/E, Z/C, Esc, R), mouse drag, touch drag + hold/action buttons, gamepad flight + menu nav | `player.js`, `main.js`, HUD | **Host v2**: keyboard, pointer/touch drag + touch deck (Tuck/Flare/Roll/Flip), gamepad flight + Start pause; **Gap**: full gamepad menu navigation | Host keyboard dive/pull; mobile touch ROLL sends trick; touch buttons visible/in viewport; pause via button |
| Responsive desktop (1280×720) & mobile (390×844) layouts | `summit-rush/styles.css` | **Host v2**: menu/HUD/summary/settings/pause responsive, no overflow, touch deck reachable | Dedicated desktop + mobile viewport checks, menu/HUD/touch layout; new mobile visual check pending |
| Reduced motion | OS media query + setting | **Host v2**: OS `prefers-reduced-motion` + settings toggle persisted | Settings persistence test; effect not visually asserted |
| Adaptive quality / resolution | `src/quality.js` (windowed trimmed sampler, cooldowns, no ping-pong) | **Host v2**: render-scale ladder; **Three**: adaptive resolution pass pending merge; **Gap**: full summit hysteresis/blacklist parity | Not asserted (follow-up) |
| Daily/weekly + race/survival/daily records isolation, zen practice-only | `main.js`/`profile.js` | **Host v2**: challenge records separate from map records; zen suppresses summary/records | Host zen records snapshot unchanged + no crash/summary |
| Online/backend | None | None (local-only, deterministic) | N/A |

### 2.4 Visual parity checklist — Three.js stack (target after render merge)

User verdict on the base host (`2b76be5`): **“like 50% done, player models are
missing, the maps still look like shit too.”** The base host's chevron quads
and single-valley snow shader are an accepted baseline only. The Three.js stack
must reach and ideally surpass Summit Rush; the user explicitly allows
upgrading the models rather than copying Summit's low-poly art verbatim
(“make them more beautiful, more realistic if need be, we have more performance
now, since we're using blood-lang”).

| Visual requirement | Target / quality bar | Automated QA proof |
|---|---|---|
| Player flyer | Real wingsuit pilot 3D model, multi-mesh (not a single chevron/quad): sculpted helmet + glossy visor, articulated arms/legs, membrane with seams/trim, character-specific silhouette/perk cue, metallic/canvas/rim materials, livery accents, wing flutter/trick animation, contact shadow | New check: player flyer in scene has ≥6 visible meshes, ≥100 tris, ≥3 materials, ≥2 geometry types, bbox ≥0.6×0.15×0.5; scene intentionally *not* a flat quad |
| Rival flyers (race) | 5 rival pilots modeled, liveried, placed at Blood rival positions, visibly distinct, with contrails/name tags | New check: 5 visible 3D flyer models matched to the 5 Blood rival slots, each ≥6 meshes/≥100 tris/≥3 mats, distinct positions (>1 m apart) |
| Terrain (7 maps) | Per-map relief/strata/snow-rock detail sampled from `world_height`/`center_x`; distinct valley geometry per course; instanced pine/ice/rock detail; no JS terrain mirror | New check: each map has a visible terrain mesh ≥1500 base tris / ≥500 verts, 7/7 distinct geometry signatures, non-blank frame |
| Signature landmarks (7 maps) | Mirror Tarn, Needle Gate, Hanging Giant, Red Obelisk, Weeping Wall, Glass Crown, Blue Bore modeled with scale cues near the Blood landmark gate (kind matches map) | New check: landmark geometry (≥2 points/≥60 tris) within 260 m of the Blood landmark gate coords, kind/name matches expected map kind; metadata optional |
| Glassfall city | Downtown canyon: ≥20 tower models/instances at Blood tower obstacle coords (23 expected), detailed curtain-wall facades/lit windows, river/roads/lamps, glass crown landmark | New check: ≥60% of Blood tower obstacle positions matched by scene geometry *or* ≥20 explicit/instanced towers; theme city |
| Glacier | Readable blue ice spires at Blood ice obstacle coords (30 expected), ice cliffs/shards/glacier tone, Blue Bore landmark, frost/snow atmosphere (not washed-out white) | New check: ≥55% of Blood ice-spire obstacle positions matched by scene geometry *or* ≥20 explicit ice instances/objects; cool-blue ice materials present |
| Renderer health | Three.js `WebGLRenderer`, `renderer.info` calls/tris sane; no WebGL error, no context loss, no console/page errors on any map | New check: renderer + scene found, calls 1..900, tris 2..9M, geometries ≥5, glError 0, contextLost false, 7/7 maps clean; `R.renderInfo()` aggregate calls/tris if exposed |
| Effects / grade | HDR bloom, ACES tone mapping, volume-ish haze, sun shafts/sky, snow/speed particles/trails, contact shadows; exposure balanced so models/terrain read clearly (no blown-out chevron/whiteout) | Visual audit screenshots + pixel spread/colour-bucket probe; exposure balance below |
| Lifecycle & mobile | Pause/summary keep a live rendered backdrop; desktop 1280×720 and mobile 390×844 keep surface non-blank with the 3D player model and no WebGL/console errors | New checks: pause live frame, summary backdrop, mobile Three frame + flyer model; existing 58 lifecycle/mobile checks stay green |
| Performance | 60 fps target at 1280×720 with adaptive resolution; instancing/merged geometry where practical; report measured renderer.info calls/tris + sim µs | Telemetry HUD check + renderer info probe; manual/profile numbers recorded in §4/§6 |
| Atmosphere content (visual, follow-up) | Arches/tunnels/bridges/waterfalls/updrafts, river/roads/lamps, avalanche wall, secret/hazard models, ghost flyer, reduced-motion variants | Manual matrix / future assertions (not all automated yet) |

---

## 3. Blood v2 core contract (`t3/blood-port-core` @ `3f84dc9`)

`apps/blood-summit-rush/package.blood` now lists the v2 ffi symbols:
`["reset", "to_menu", "tick", "world_data", "world_height", "center_x"]`.
Blood lowers slice `[f32]` parameters to `(ptr, len)` in wasm, so host/QA call
the exports below with those pointer/length argument lists (out buffers must be
at least 700 floats; host passes 768):

```
reset(statePtr, 192, map_id:u32, mode:u32, seed:u32, target_time:f32,
      wind_mod:f32, tailwind:f32, risky_mult:f32)
to_menu(statePtr, 192, map_id:u32, t:f32)
tick(statePtr, 192, input:u32, ax:f32, ay:f32, dt:f32, outPtr, 768) -> u32 event bits
world_data(map_id:u32, outPtr, 768) -> u32 len (768)
world_height(map_id:u32, x:f32, z:f32) -> f32
center_x(map_id:u32, z:f32) -> f32
```

`mode`: `0` idle/menu, `1` descent, `2` survival, `3` race, `4` zen; output/state
becomes `5` on crash, `6` on finish (finish locks outcome; subsequent ticks emit
no events).

Input bits: `1` tuck, `2` flare, `4` roll left, `8` roll right, `16` flip
front, `32` flip back.

Event bits returned by `tick` (also echoed as float at output slot 55):
`1` ring, `2` risky, `4` boost, `8` landmark, `16` line, `32` trick, `64` crash,
`128` surge, `256` finish, `512` low trick, `1024` combo, `2048` near miss,
`4096` avalanche, `8192` outran, `16384` sector, `32768` secret, `65536` race pass.

### Unified 768-float output / world_data packet (non-overlapping)

Header `0..63`:

| Slot | Field | Slot | Field |
|---|---|---|---|
| 0 | mode | 32 | avalanche_gap |
| 1 | x | 33 | avalanche_active |
| 2 | y | 34 | avalanche_ride |
| 3 | z | 35 | avalanche_just_started (event flag: 1 on the tick the event fires) |
| 4 | yaw | 36 | avalanche_speed |
| 5 | pitch | 37 | race_pos |
| 6 | roll | 38 | race_total (6) |
| 7 | speed | 39 | race_target_time |
| 8 | altitude above terrain | 40 | race_passed_flag |
| 9 | surge (0..1) | 41 | sector_next |
| 10 | surge_t | 42 | last_sector_time |
| 11 | score | 43 | last_sector_split |
| 12 | distance | 44 | low_line_time |
| 13 | rings | 45 | ride_time |
| 14 | chain | 46 | low_tricks |
| 15 | ring_line | 47 | best_trick |
| 16 | run_time | 48 | secrets_found |
| 17 | boost_t | 49 | ghost_target_time |
| 18 | trick_type | 50 | map_id |
| 19 | trick_angle | 51 | modifier_wind |
| 20 | recover | 52 | tailwind |
| 21 | prox | 53 | risky_mult |
| 22 | event_value | 54 | ghost_delta |
| 23 | crash_kind | 55 | event_bits (float) |
| 24 | trick_active | 56 | outran_flag |
| 25 | trick_time | 57-59 | sector_times[3] |
| 26 | trick_dir | 60-62 | sector_splits[3] |
| 27 | trick_chain | 63 | finish_time |
| 28 | trick_flash | | |
| 29 | ring_next | | |
| 30 | risky_count | | |
| 31 | landmark_count | | |

Entity block offsets (both `world_data` and the live `tick` output):

| Block | Offset | Stride | Count | Fields |
|---|---|---|---|---|
| Rings | 64 | 6 | 32 | `x,y,z,r,kind (0 normal/1 risky/2 boost/3 landmark),yaw in world_data / is_next flag in tick output` |
| Obstacles | 256 | 8 | 40 | `x,y,z,r,top,phase,spin,kind (0 pillar/1 rotor/2 ice spire/3 city tower)` |
| Rivals | 576 | 8 | 5 | `x,y,z,base_speed,current_speed,rubber,finished_at,phase` |
| Hazards | 616 | 6 | 10 | `x,y,z,r,strength,width` (direction from index parity / phase) |
| Secrets | 676 | 4 | 4 | `x,y,z,found_flag` |
| Landmark | 692 | 8 | 1 | `x,y,z,gx,gy,gz,r,kind` |

`world_data` header `0..23`: `[0 id, 1 difficulty, 2 theme (0 alpine/1 city/2
glacier), 3 hazard_kind, 4 landmark_kind, 5 seed, 6 finish_z, 7 bend, 8 twist,
9 width, 10 ridge, 11 spur, 12 phase, 13 wind, 14 turn_mod, 15 drag_mod,
16 draft, 17 ring_spacing, 18 hazard_count, 19 hazard_strength,
20 landmark_ring_index, 21 lift, 22 ring_cap (32), 23 obs_cap (40)]`.
`world_data` returns 768 and requires outLen ≥ 700; it writes all 32 ring / 40
obstacle / 5 rival / 10 hazard / 4 secret / landmark slots.

**Internal state layout** (host state buffer, 192 floats; used by host and by
the tests' fresh rig): prefix `[0 x, 1 y, 2 z, 3 yaw, 4 pitch, 5 roll, 6 speed,
7 prev_z, 8 mode, 9 map_id, 10 run_time, 11 ring_next, 12 ring_line, ...]`;
`[54]` = avalanche front z, `[56]` = avalanche active; rivals at `64..139`;
race fields at `141..142`; extra fields `[146] draft, [147] secret_mask,
[148] near_cd, [149] race_passed_flag, [150] last_target`. Keeping this prefix
stable (or exposing a debug placement hook) lets tests place the player on
rings/terrain/obstacles without touching host files.

---

## 4. Build, serve and test

### Rebuild the Blood core (core thread; Blood 0.0.25 + Clang + wasm-ld)

```sh
export PATH="/private/var/folders/q7/p_y9npxn7xb6zbsw9r8zk11m0000gn/T/opencode/bloodtool/install:$PATH"
export BLOOD_CC=/opt/homebrew/opt/llvm/bin/clang
export BLOOD_WASM_LD=/opt/homebrew/opt/lld/bin/wasm-ld
cd apps/blood-summit-rush
sh build.sh          # blood test && blood build --target wasm32-unknown --emit cdylib -o game.wasm
```

`3f84dc9` builds cleanly: `blood test` reports 18/18 passed, wasm ~59,857 B,
zero imports (validated in a temp archive of `t3/blood-port-core` without
touching this worktree's tracked files). `game.wasm` is owned by the core
thread and not committed by QA/docs.

### Build the static site and run QA

```sh
# from repo root
bash scripts/build.sh
NODE_PATH=/Users/ruivo/Projects/lumen-harness/node_modules \
  node scripts/test-blood-summit.mjs . [--shots]

# manual serve
python3 -m http.server 8080 --directory dist
# open http://127.0.0.1:8080/blood-summit-rush/
# server must map .wasm -> application/wasm; the test suite's own server does
```

Syntax check: `node --check scripts/test-blood-summit.mjs`.

### What the suite covers (86 checks = 58 baseline + 11 visual parity + 2 polish input + 8 host/mobile + 1 moving fans + 3 Blender/living world + 1 distinct obstacle layouts + 1 biome signature + 1 CC0/pilot kit + 1 full wingsuit kit)

`scripts/test-blood-summit.mjs` serves `dist/` (after `bash scripts/build.sh`),
launches Chromium (`--use-angle=metal --ignore-gpu-blocklist`), and checks:

1. **Wasm static health** (3): compiles, zero imports, exports `memory`,
   `blood_alloc`, `reset`, `to_menu`, `tick`, `world_data`, `world_height`,
   `center_x`; served as `application/wasm`.
2. **Boot/menu/layout/meta** (7): debug handle, visible menu/canvas, 7 maps,
   4 modes, settings + daily + weekly + launch; daily/weekly selectable;
   settings opens, has live controls, persists, closes; desktop 1280×720 menu
   layout.
3. **Core world_data** (3): independent fresh wasm instance; all 7 headers
   (id/theme/hazard/landmark/finish/caps/terrain walls); 32 valid rings with all
   4 kinds and aligned landmark gate ring; 40 valid obstacles with
   theme-appropriate kinds; 4 secrets; 5 rival seed slots; hazard zones.
4. **Core flight physics** (4): dive accelerates/pitches down, pull climbs, tuck
   faster than glide, flare bleeds speed/climbs, bank left/right roll+yaw,
   roll/flip tricks with score + recovery, low-altitude trick bit.
5. **Core events/scoring** (4): normal/risky×2/boost/landmark rings, 5-ring
   line, surge auto-fire, secrets (+250 + found flag), low-line proximity/skim.
6. **Core rules** (10): terrain/pillar/tower/spire crashes + crash kinds,
   finish mode/time, survival avalanche active→escalates→closes→buries, near
   miss bonus, avalanche outrun, descent avalanche activation, race field/pass
   event, rubber-band ahead/behind, 25/50/75% sector splits, zen terrain/tower
   immunity.
7. **Host multi-map runs** (8): starts descent runs on Peak, Glassfall,
   Glacier, Gale via UI; asserts Blood `mode=1`, `map_id`, and per-map
   world_data entity counts/kinds/alignment.
8. **Host flight/HUD/telemetry** (7): keyboard dive/pull; host ring pass updates
   score/surge/HUD; Q trick; double-tap steering tricks (→ roll, ↑ backflip);
   telemetry SIM µs + FPS; desktop HUD layout.
9. **Host life-cycle** (8): pause freezes tick + resume continues; crash enters
   mode 5 + summary + FLY AGAIN restart; zen no crash/summary/record writes;
   survival active avalanche; race 6-strong field/5 rivals/rubber-band both
   directions/sector split.
10. **Mobile 390×844** (5): menu fits with all controls and no horizontal
    overflow; run HUD fits, pause + ≥4 touch buttons in viewport; tapping ROLL
    sends a trick into the core; tapping FLIP ↑ sends a backflip (type 2, dir
    +1); mobile Three.js frame non-blank with player flyer model.
11. **Visual parity — Blood + Three.js render stack** (10 new desktop checks):
    - `visual: Three.js renderer + scene exposed with sane draw calls/triangles`
      (`renderer.info` calls/tris, geometries, glError 0, scene mesh/tri counts).
    - `visual: 3D player flyer model is a multi-mesh sculpted flyer (not a
      chevron quad)` (≥6 meshes, ≥100 tris, ≥3 materials, ≥2 geometry types,
      flyer bbox; not a flat single quad).
    - `visual: all 7 maps render distinct terrain geometry from Blood
      world_height` (7 distinct mesh signatures, ≥1500 base tris / ≥500 verts
      each).
    - `visual: all 7 maps render their signature landmark geometry near the
      Blood landmark gate` (geometry within 260 m of landmark `x,z` at slot
      692..699, kind/name matches map kind when exposed).
    - `visual: all 7 maps draw non-blank frames with no WebGL errors, context
      loss or console errors` (pure-canvas pixel std/colour buckets + renderer
      calls/tris + glError/context-lost + per-map console delta).
    - `visual: Glassfall renders 3D city towers at Blood tower obstacle
      positions` (23 expected; ≥60% coordinate match or explicit/instanced
      towers ≥20; theme city).
    - `visual: Glacier renders ice spires/ice geometry at Blood ice obstacle
      positions` (30 expected; ≥55% coordinate match or explicit ice ≥20 /
      named ice ≥8; cool-blue materials).
    - `visual: race shows 5 rival 3D flyer models (plus player) with distinct
      positions` (5 visible multi-mesh models matched to the 5 Blood rival
      slots, positions >1 m apart, player present, non-blank frame).
    - `visual: pause keeps a live non-blank Three.js frame behind the overlay`.
    - `visual: crash summary keeps rendered backdrop + readable summary panel`.
12. **Console health** (2): zero page errors / console errors on desktop +
    mobile.

**How the visual probe works without editing host/core files**

- The suite's static server appends a tiny non-invasive wrapper to the served
  `three.module.js` that records `renderer`, `scene`, `camera` passed to
  `WebGLRenderer.prototype.render` (`window.__qaThree`). If the host/render layer
  also exposes `window.__bloodSummit.three = { renderer, scene, camera }`, the
  probe finds it directly; either path works.
- `window.__qa.visualProbe(mapId)` reads `window.__bloodSummit.renderInfo` for
  aggregate `calls`/`tris`, traverses the Three scene graph, classifies flyer
  candidates (names `flyer-*`/player/rival/racer, `userData.wings`, or explicit
  `playerModel`/`rivalModels`/`racers` arrays), finds terrain (largest
  non-instanced mesh), landmarks (objects near Blood landmark coordinates /
  named kinds), and matches scene mesh/instance positions against Blood
  `world_data` obstacle coordinates (`obstacles 256..575`) for tower/spire
  evidence.
- Pure-canvas pixel stats hide DOM chrome for one frame, screenshot, and compute
  luminance mean/std, dark fraction, unique 4-bit RGB buckets and mean RGB — so
  a black/blank canvas cannot pass even if the UI is visible. Screenshots are
  saved with `--shots`.

`--shots` writes audit screenshots to `qa-shots/` (JPEG):
`blood-summit-menu.jpg`, `blood-summit-{peak,needle,hollow,redhorn,gale,glassfall,glacier}.jpg`,
`blood-summit-race.jpg`, `blood-summit-pause.jpg`, `blood-summit-summary.jpg`,
`blood-summit-mobile.jpg`. Re-running after the render layer merges overwrites
them with the post-merge visuals for side-by-side comparison.

### Validation status (this branch, base `2b76be5` + QA commit)

- `node --check scripts/test-blood-summit.mjs`: **PASS**.
- **Current base host (`2b76be5`, primitive WebGL2 renderer): 58/69 pass.**
  - All **58 baseline checks pass** (core, host, lifecycle, mobile, console).
  - The **11 new visual parity checks fail as expected** with
    `Three.js renderer/scene not exposed on window.__bloodSummit — render layer
    pending` (render layer + host integration branches not merged yet).
  - Baseline evidence is still exercised: pure-canvas pixel probes on all 7
    maps, pause, summary, race and mobile are non-blank, with zero WebGL/console
    errors.
- **Run after Three.js render layer + host integration merge:**
  ```sh
  bash scripts/build.sh
  NODE_PATH=/Users/ruivo/Projects/lumen-harness/node_modules \
    node scripts/test-blood-summit.mjs . --shots
  ```
  Target: **87/87 pass**, fresh `qa-shots/blood-summit-*.jpg` for visual review,
  and measured renderer.info calls/tris + fps in the detail lines.

### Audit baseline screenshots (pre-render-layer, `2b76be5`)

These are the evidence for the “~50% done / maps look like shit / player models
missing” verdict. Every flight shot shows the player as a glowing chevron quad;
maps are a single procedural snow valley (Glacier is mostly white-out, Glassfall
has box towers but no city ground life, landmarks are not readable as signature
structures).

| Frame | Audit screenshot | Observation |
|---|---|---|
| Menu | ![Menu audit](../qa-shots/blood-summit-menu.jpg) | 7 map cards + 4 modes + daily/weekly + launch are present and pass layout checks. |
| The Peak | ![Peak audit](../qa-shots/blood-summit-peak.jpg) | Snow canyon + pines; player is a glowing triangle; no sculpted flyer model. |
| Needle Ridge | ![Needle Ridge audit](../qa-shots/blood-summit-needle.jpg) | Same valley shader with slight palette shift; no Needle Gate landmark. |
| Hollow Giant | ![Hollow Giant audit](../qa-shots/blood-summit-hollow.jpg) | Same valley; no Hanging Giant landmark geometry. |
| Redhorn | ![Redhorn audit](../qa-shots/blood-summit-redhorn.jpg) | Warm palette, same valley; no Red Obelisk. |
| Gale Pass | ![Gale Pass audit](../qa-shots/blood-summit-gale.jpg) | Same valley; gullies read as soft noise. |
| Glassfall | ![Glassfall audit](../qa-shots/blood-summit-glassfall.jpg) | Lit box towers exist at Blood tower coords, but no river/roads/lamps/facade detail or Glass Crown landmark; player is a chevron. |
| Glacier Bores | ![Glacier audit](../qa-shots/blood-summit-glacier.jpg) | Pale white-out; small ice props barely read; Blue Bore missing; exposure washes the frame out. |
| Race (Gale) | ![Race audit](../qa-shots/blood-summit-race.jpg) | Race HUD/position works, but rivals are tiny chevrons with no 3D pilot models. |
| Pause | ![Pause audit](../qa-shots/blood-summit-pause.jpg) | Pause overlay fits; backdrop stays rendered. |
| Summary | ![Summary audit](../qa-shots/blood-summit-summary.jpg) | Crash summary readable; backdrop stays rendered. |
| Mobile 390×844 | ![Mobile audit](../qa-shots/blood-summit-mobile.jpg) | Menu/HUD/touch deck fit; 3D player model still missing. |

---

## 5. Host test hooks & selector contract requested / used

Tests never edit host files. They prefer `window.__bloodSummit` and fall back
across common selector names. To make the suite deterministic after merge,
the host should provide:

### Debug handle (`window.__bloodSummit`)

- Keep `core` exposed as `{ exports, memory, statePtr, outPtr }` where
  `outPtr` points at the 768-float frame packet (tests read the packet directly
  from wasm memory; fallback reads `state` fields). Host must allocate the
  output buffer for ≥768 floats and call:
  `reset(statePtr,192,map_id,mode,seed,target_time,wind_mod,tailwind,risky_mult)`,
  `to_menu(statePtr,192,map_id,t)`,
  `tick(statePtr,192,input,ax,ay,dt,outPtr,768)`,
  `world_data(map_id,outPtr,768)`.
- Keep `state`, `mode`, `summaryOpen`, `paused` getters; functions
  `startRun()`, `quitToMenu()`, `togglePause()`; optional `renderInfo()`.
- Helpful (not strictly required): `selectMap(id)`, `selectMode(mode)`,
  `startRun({ mapId, mode, daily, weekly })`, `worldData(mapId)`,
  `debugSet(x, y, z, { speed, yaw, pitch, roll })`, profile object +
  `saveProfile()`/`refreshMenu()` (tests use these to unlock all maps before
  running Gale; otherwise map controls must not lock Gale on a fresh profile).
- Keep state layout prefix stable (`[x,y,z,yaw,pitch,roll,speed,prev_z]`,
  `[mode,map_id,run_time,ring_next]`, avalanche front at 54, rivals at 64..)
  so tests can place the player via the state pointer when no debug setter
  exists.

### Three.js render observation contract (required for visual parity checks)

The suite does not require host-private debug code to find the Three stack: its
static server wraps `vendor/three.module.js` at serve time so
`WebGLRenderer.prototype.render(scene, camera)` records `renderer`, `scene`,
`camera` in `window.__qaThree`. To let the scene-graph assertions pass
reliably after the render layer merges, the render layer/host should keep:

- **Renderer/scene:** a single `THREE.WebGLRenderer` rendering the scene via
  `renderer.render(scene, camera)` (or EffectComposer whose RenderPass calls
  it). Optionally also expose `window.__bloodSummit.three = { renderer, scene,
  camera }` (or getters `renderer`, `scene`) — both are probed.
- **Render info:** `R.renderInfo()` / `window.__bloodSummit.renderInfo` returns
  numeric `calls` and `tris` (or `triangles`) plus `backend: "three"`. The probe
  reads `renderer.info.render.calls/triangles` as well; if post-processing
  resets info to the final fullscreen pass, `aggCalls`/`aggTris` from
  `renderInfo` are used for the aggregate sanity bound.
- **Flyer models:** `createFlyerModel` groups keep a recognizable
  `name` (`flyer-<id>`) and/or `userData.wings` (array of 2) plus multi-mesh
  geometry (≥6 meshes, ≥100 tris, ≥3 materials, 2+ geometry types); the player
  group sits at the Blood player position; 5 rival groups are visible and placed
  at the 5 Blood rival coordinates in race mode. Distinct liveries/colors per
  rival help visual audit.
- **Blood-driven placement:** terrain mesh is built from `world_height` /
  `center_x` and replaced per map (distinct geometry signatures); landmark
  geometry is placed near the Blood landmark (`world_data` slots 692..699);
  obstacle models (towers on Glassfall, ice spires on Glacier, pillars, rotors)
  are placed at `world_data` obstacle coordinates (slots 256..575, stride 8).
  Instanced meshes may use `instanceMatrix` translations — the probe reads
  those too. If the Three world wrapper is exposed (e.g. `window.__bloodSummit.
  world`), optional `landmarks` / `cityTowers` (InstancedMesh with `.count`) /
  `spires` metadata is also accepted as evidence.
- **No console/WebGL noise on map switches:** dispose old world geometry and
  avoid 404s/probe errors; the suite fails on any console/page error or
  `gl.getError() !== 0`.
- **Lifecycle:** renderer keeps drawing behind pause and summary overlays, and
  on mobile 390×844 with the player model visible.

### DOM selectors the suite looks for (with fallbacks)

| Area | Preferred | Fallbacks accepted |
|---|---|---|
| Menu visible | `#menu`, `#start` toggled via `.hidden`/`hidden`/display | `.overlay-menu`, `.start-screen` |
| Map buttons (7) | `[data-map="peak|needle|hollow|redhorn|gale|glassfall|glacier"]` or numeric 0..6 | `[data-map-id]`, `.map-card`, `.map-btn`, button text matching map name |
| Mode buttons (4) | `.mode-btn[data-mode="descent|survival|race|zen"]` / `[data-mode]` | button text Descent/Survival/Race/Zen |
| Launch | `#btn-start` | `.btn-launch`, button text Launch/Start/Fly |
| Settings | `#btn-settings` opens `#settings` (visible), close `#btn-settings-close` or Done/Escape | `[aria-label*="setting"]`, `[data-settings]`, `.settings-panel`; controls any visible `input`/`select` with `input`/`change` events, persistence in localStorage or profile |
| Daily / weekly | `#btn-daily`, `#btn-weekly` (or `[data-challenge]`) | buttons whose text contains Daily/Weekly; clicking must change challenge state/brief or start a run |
| Pause/resume | `#btn-pause`, `#pause`, `#btn-resume` | button aria-label Pause, button text Resume, Esc |
| Summary/restart | `#over`, `#over-title`, `#over-eyebrow`, `#over-score`, `#btn-again`, `#btn-menu` | visible dialog/panel, button text Again/Retry/Restart/Fly, Menu/Quit |
| HUD stats | `#hud`, `#h-rings`/`#stat-rings`, `#h-score`/`#stat-score`, `#h-dist`/`#stat-dist`, `#h-time`/`#stat-time`, `#h-speed`/`#stat-speed`, `#h-alt`/`#stat-alt` | `[data-hud="..."]`, `.stat-*`; HUD text labels Score/Dist/Rings/Speed/Alt/Time |
| Telemetry | `#tel-sim` text matching `SIM <n> µs` (or µs/us/ms), `#tel-fps` matching `<n> FPS` | any visible leaf element in `#hud` with those patterns |
| Touch controls (coarse pointer) | `#touch-actions button` / `.touch-btn` / `#hud .tbtn` labelled Tuck, Flare, Roll, Flip; visible on mobile emulation | `[class*="touch"] button`; tapping ROLL must send input bit 4/8 |
| Flash/event toast | `#flash` / `#ring-flash` / `.ring-flash` (optional read for detail) | any visible toast |

### Requested host behaviour notes

- On first run, if an onboarding/tutorial modal is shown, give its dismiss
  button text like “Got it”/“Start flying” or ids `#btn-onboard-ok`; the suite
  auto-dismisses it, but the Blood tick must not be permanently frozen after
  dismissal.
- Expose map/mode selection without requiring unlocked levels for the four
  test maps (Peak/Glassfall/Glacier/Gale) **or** provide an in-memory `profile`
  with `unlockedMaps` + save/refresh so tests can unlock; fresh-profile test
  reads 7 map controls regardless of lock state.
- Keep `map_id` in the 768-float output at slot 50; the suite distinguishes
  the four map runs by it (not by host JS state).
- On crash, enter output mode `5` (crash_kind in slot 23) and show the summary
  within a couple of seconds; FLY AGAIN must call `reset` so output mode
  returns to `1` and `run_time` restarts.
- Zen must stay mode `4` through terrain/obstacle impacts and must not write
  profile/record/ghost keys.
- Host must read entity blocks from the new non-overlapping offsets
  (`rings 64`, `obstacles 256`, `rivals 576`, `hazards 616`, `secrets 676`,
  `landmark 692`) and pass 768-float buffers to `tick`/`world_data` (≥700
  required).

---

## 6. Remaining gaps / follow-ups

### Blood core (`t3/blood-port-core` @ `3f84dc9`)

Resolved by the core commit: ABI/length lowering (`reset`/`to_menu`/`tick`/
`world_data` v2 signatures), `package.blood` ffi symbols, non-overlapping 768
layout, `draft` struct field, survival avalanche 150 m start + escalation +
outrun, near-miss scoring/event, sectors event, race finish ranking, secrets
corridor placement and one-time flag, 18 Blood tests passing. Remaining:

1. **Drifting gates** — ring `yaw` is 0 for every ring; Summit's moving gates
   are not modelled (slot exists in `world_data` for host rendering/extension).
2. **Rockfall / icefall hazards** — Redhorn/Glacier use corridor side-force
   zones (core design note) rather than falling rock/ice projectiles/collision;
   keep as documented parity difference or extend core later.
3. **Daily/weekly layout seed** — `world_data(map_id)` is stateless; `reset`
   seed only varies rival phases. Daily/weekly fixed seeds cannot alter ring/
   obstacle/hazard/secret layout without a contract extension; today they can
   only drive host modifiers (`wind_mod`, `tailwind`, `risky_mult`) and rival
   phase variation.
4. **Racing depth** — generic rival pace/weave/rubber-band only; named rival
   temperaments/flyers, per-map schedules, outcomes/records live host-side or
   need extra outputs.
5. **Named tricks / style rank** — core has roll/flip types + combo/recovery
   scoring, not Summit's named trick set/style-rank presentation.
6. **Ghost delta support** — output slots 49/54 compare against `target_time`;
   real personal-best ghost capture/replay/persistence needs host support.
7. **Manual feel/balance pass** — verify trick queue/variety decay, recovery
   tuning, skim/draft and hazard forces against Summit feel in real play.

### Host (`apps/blood-summit-rush/main.js`, `index.html`, `styles.css`)

v2 host integration, menu/modes/settings/daily/weekly, HUD, pause/summary,
mobile layout, profile/records and audio landed in base `2b76be5` (58/58
baseline checks). Remaining gaps:

1. **Three.js render layer not yet merged** — base host still uses the
   primitive WebGL2 renderer (chevron player/rivals, single-valley terrain,
   box towers, no signature landmarks, washed-out Glacier). Host integration
   branch adds `R.setMap` / `R.update` / `R.renderInfo` frame contract; render
   layer branch adds `render/` + `vendor/`. Merge both and rerun QA.
2. **Flyer model quality (user direction: surpass Summit)** — player and 5
   rivals must be upgraded multi-mesh wingsuit pilots (sculpted helmet + glossy
   visor, articulated upper/lower arms + legs, membrane panel seams/trim,
   character-specific wing silhouettes/perk cues, metallic/canvas/rim-lit
   materials, livery accents, wing/cloth flutter and trick animation, strong
   chase-camera silhouette, contact shadow) — not old low-poly copies and not
   glowing chevrons.
3. **Map quality (user direction: surpass Summit)** — richer terrain relief
   and snow/rock strata, instanced pine/ice/rock detail, Glassfall river/roads/
   lamps + tower facades, Glacier ice shards/blue bore, signatures for Mirror
   Tarn / Needle Gate / Hanging Giant / Red Obelisk / Weeping Wall / Glass
   Crown / Blue Bore, arches/tunnels/bridges/waterfalls/updrafts where
   appropriate. All placement driven from Blood `world_data` / `world_height` /
   `center_x`.
4. **Effects & exposure** — keep HDR bloom, ACES grade, volumetric-ish haze,
   sun shafts, particles and speed lines, but balance exposure so models and
   terrain read clearly (audit baseline shows blown-out chevron and whiteout
   Glacier). Contact shadows, trails, avalanche wall, secret/hazard visuals,
   ghost flyer visuals still required.
5. **Performance** — target 60 fps at 1280×720 with adaptive resolution; use
   instancing/merged geometry; report measured renderer.info calls/tris and
   sim µs (base telemetry ~30–70 µs/tick).
6. **Remaining meta depth** — full missions/XP/level unlocks, character roster
   picker + perks, ghost replay, share line, onboarding/tutorial sequence,
   gamepad menu navigation, drifting gates, daily/weekly seeded layouts.

### QA follow-ups after render merge

- **Run after merging render + host integration:**
  ```sh
  bash scripts/build.sh
  NODE_PATH=/Users/ruivo/Projects/lumen-harness/node_modules \
    node scripts/test-blood-summit.mjs . --shots
  ```
  Expected: **87/87**. Triage any failing `visual:` check against §5's render
  observation contract (expose/observe renderer+scene, flyer names/wings,
  Blood-coordinate placement, non-blank frames) — do not weaken the baseline 58.
- Review fresh `qa-shots/blood-summit-*.jpg` against §2.4 and the user's
  “more beautiful / more realistic” direction; compare side-by-side with the
  pre-render baseline gallery in §4.
- Add tests once features land: floating hazard projectiles, drifting gates,
  daily/weekly record isolation & seeded layouts, mission/XP/unlock flows,
  onboarding modal, settings-from-pause, ghost replay, share line, gamepad menu
  navigation, adaptive quality hysteresis, contact shadow/wing flutter.
- Manual check matrix: 7 maps × 4 modes on desktop + mobile; fresh profile vs
  max-level profile; reduced-motion OS + setting; mute + reload persistence;
  full finishes on all 7 maps for finish summary/records; perf at 1280×720
  (renderer.info calls/tris, fps) and on 390×844 mobile.
