# Blood Summit Rush — full port notes, parity checklist & QA contract

Target: **Blood Summit Rush** (`apps/blood-summit-rush/`) — a full Blood-language
port of **Summit Rush** (`apps/summit-rush/`, kept intact as the behavioural
reference). The simulation is a dependency-free WebAssembly module built from
`apps/blood-summit-rush/src/main.blood`; the browser host is a thin WebGL2/UI
layer around it.

> **Snapshot status (branch `t3/blood-port-qa-docs`):**
> - Core thread completed **`t3/blood-port-core` commit `3f84dc9`**: 18/18
>   Blood tests pass, check/lint clean, wasm ~59,857 bytes with zero imports,
>   `package.blood` ffi symbols updated to `reset, to_menu, tick, world_data,
>   world_height, center_x`. Layout corrected to the **non-overlapping 768-float
>   packet** below (world/tick require outLen ≥ 700; host passes 768).
> - **Host is still v1** in this worktree (`main.js` / `index.html` still call
>   old signatures and have no v2 map/mode/settings/daily UI); the host thread
>   is pending merge.
> - `scripts/test-blood-summit.mjs` and this document are the QA/docs
>   deliverable. `game.wasm` is owned by the core thread and is not committed
>   here.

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
| Rendering / post / audio | None | WebGL2 terrain + FX + bloom/CA/speed blur, WebAudio synthesis |
| Input / UI / accessibility | Input bitmask contract only | Keyboard/mouse/touch/gamepad, menus, pause/summary, onboarding, focus/ARIA, responsive layout |

---

## 2. Feature parity checklist vs `apps/summit-rush/`

Legend: **Core** = in the v2 Blood core (`3f84dc9`); **Host** = in the browser
host (v1 unless noted); **Gap** = not yet implemented in the host/core or a
documented parity difference. “Tested” refers to
`scripts/test-blood-summit.mjs` after core+host merge.

### 2.1 Runtime, maps and world

| Feature | Summit Rush reference | Blood port status | Test coverage |
|---|---|---|---|
| Dependency-free wasm core, zero imports | Three.js app (no wasm) | **Core**: built at `3f84dc9`, 59,857 B, zero imports; exports `memory`, `blood_alloc`, `blood_free`, `__wasm_call_ctors`, `reset`, `to_menu`, `tick`, `world_data`, `world_height`, `center_x`; `package.blood` ffi list updated | Static compile/imports/exports/MIME checks |
| 7 maps: The Peak, Needle Ridge, Hollow Giant, Redhorn, Gale Pass, Glassfall, Glacier Bores | `src/maps.js`: seeds, finishZ, difficulty, wind, course profile, theme/mods, landmark, hazard kit, palette/climate | **Core**: 7 `Course` entries + `world_data` header (id 0..6, difficulty, theme 0 alpine / 1 city / 2 glacier, hazard 0..6, landmark 0..6, finish_z, course params, wind, turn/drag/draft, ring spacing/caps). **Host**: v1 is single generic valley; v2 must render per-map theme/palette/sky. Palettes/climate stay host metadata | Core header checks for all 7; host runs on Peak(0), Glassfall(5), Glacier(6), Gale(4) |
| Terrain & valley shape per map | `world.setCourseProfile`, `heightAt`, `centerX` | **Core**: `world_height` / `center_x` use per-course bend/twist/width/ridge/spur/phase/theme wall terms; tests confirm valley walls (`side - centre > 40m`) and distinct centreline | `world_data` terrain profile check; host must call core exports (v1 host mirrors old math — **Gap**) |
| 32 rings per course: normal, risky (red), boost, landmark | `world.rings`, 5-ring lines, risky/boost/landmark gates, drifting gate support | **Core**: 32 rings, kinds 0..3, aligned landmark ring at `landmark_ring_index`, 5-ring line, risky ×`risky_mult`, boost speed/0.9 s, landmark +1000 base. **Gap**: ring `yaw` is 0 everywhere; Summit drifting gates not modelled | Core ring counts/kinds/alignment; normal/risky×2/boost/landmark/line events; host ring pass HUD |
| Obstacles: pillars, rotors, ice spires, Glassfall towers | `world.colliders` / rotors / city towers | **Core**: 40 obstacles (kind 0 pillar, 1 rotor, 2 ice spire, 3 city tower); rotors use 3 blades + spin; collision tests cover pillar/tower/spire; near miss rings around obstacles | Core validity/kinds per theme; crash kinds (pillar=1, spire=3, tower=4, terrain=0); host static world_data |
| Hazard kits: thermals, ridge shear, cold sinks, rockfalls, gusts, canyon gusts+draft, icefalls | `maps.hazardKit` + `world`/`player` zone effects | **Core**: 10 hazard zones, counts 8 (Peak) / 6 / 4; thermals=updraft (+bonus), sinks=downdraft, shear/gust/canyon=side force; Glassfall draft from towers; Glacier turn/drag mods. Core design note: **rockfall/icefall maps use corridor forces, not falling-object collision** (documented parity difference vs Summit falling rocks/ice) | Core hazard count/strength/entities; survival/race host; hazard VFX not asserted |
| 4 secrets per map | `world.secrets` + per-map profile persistence | **Core**: 4 secrets inside the corridor (`±240..280 m`), pickups once each (`secret_mask`), +250 + surge, found flag in tick output slot `676 + i*4 + 3`. **Host**: v2 must persist found secrets per map; v1 has none | Core pickup/once/flag; host persistence not yet covered |
| One signature landmark per map (7 kinds) | iceLake / colossalArch / hangingGlacier / monolith / iceCascade / glassCrown / iceBore | **Core**: landmark geometry + gate (`x,y,z,gx,gy,gz,r,kind` at `692..699`); landmark ring aligned to gate; passing pays 1000 base. **Host**: v2 must model each landmark; v1 lacks | Core alignment + landmark pass score; host world_data alignment on 4 maps |
| City draft (Glassfall) & ice handling (Glacier) | `maps.js` `mods: {draft}`, `{turn, drag}` | **Core**: `header.draft=1` for Glassfall, draft speed from towers; Glacier `turn_mod=0.78`, `drag_mod=0.93`, ice spire obstacles | Core header mods/kinds; deterministic draft numeric test is a follow-up (host/flight feel) |

### 2.2 Flight, tricks, scoring & modes

| Feature | Summit Rush reference | Blood port status | Test coverage |
|---|---|---|---|
| Wingsuit flight: dive/pull, bank→turn, stall, speed/altitude | `src/player.js` | **Core**: pitch/roll smoothing, gravity/drag, tuck/flare modifiers, speed clamp, stall sink, wind + hazard coupling, skim, draft | Deterministic core physics: dive accelerates/pitches down, pull climbs, tuck faster than glide, flare bleeds speed/climbs, bank left/right roll+yaw; host ArrowDown/ArrowUp keyboard |
| Tuck / flare (Space / Shift / touch hold) | `player.js`, HUD controls | **Core** input bits 1/2; **Host** v1 keyboard/touch wired, v2 must preserve | Core tuck/flare; host keys |
| Barrel roll (Q/E) & front/back flip (Z/C), buffered combos | `player.js` trick system, `COMBO_NAMES` | **Core**: input bits 4/8/16/32, 0.55 s roll/flip with path coupling, queued trick, recovery (0.68 turn, 1.3 drag for 1 s), combo/variety/low-altitude multipliers, low trick bit. **Gap**: no named trick set (Double/Corkscrew/etc.) or style-rank UI | Core roll/flip type, trick event, low-trick bit, recovery, score; host Q trick + mobile touch ROLL |
| Proximity / low-line / skim scoring | `player.proxMult`, ground effect, style sustain | **Core**: `prox` 1..3 by altitude, `low_line_time`, skim speed bonus + surge + points | Core low-line prox/skim |
| Rings, chains, 5-ring lines, risky/boost gates, landmark gate | `main.js`, `hud.js` | **Core**: chain ×1.25..×3 (cap 8), risky gate ×`risky_mult`, boost +12 speed/0.9 s, landmark event, 5-ring line bonus, event bits; score in output | Core normal/risky (×1 vs ×2)/boost/landmark/line events; host ring pass |
| Flow surge auto-fire | `player.chargeSurge`, HUD surge meter | **Core**: surge 0..1, auto-fires at 1 (event 128), 2.2 s speed boost/cap +26 | Core surge trigger (`EV_SURGE`, `surgeT`, speed); host surge HUD via out |
| Near-miss | Summit near-miss chain/audio | **Core**: obstacle near miss in `[1.15r, 2.3r]` pays `60 × prox`, +0.05 surge, `EV_NEAR` (2048), 0.35 s cooldown; tested | Core near-miss check (points/surge/no crash) |
| Crash kinds & summary | crash titles, DNF rules, summary highlights/grade/medals/XP | **Core**: terrain/pillar/rotor/spire/tower/avalanche crash kinds (0..5), mode 5, event 64; finish mode 6, event 256, `finish_time`; finished state locks outcome. **Host v1**: basic crash/finish summary + fixed medals; v2 needs DNF/highlights/XP/race/daily/ghost/medals parity | Core all crash kinds + finish lock; host crash → summary → FLY AGAIN restart |
| Modes: Descent / Survival / Race / Zen | `mode-btn[data-mode]`, mode descriptions, mode-specific records | **Core**: mode 1..4 in `reset`; survival starts avalanche active; race updates rivals/standings; zen crashes bump instead; race has no avalanche (core note) | Host menu 4 modes; host survival/race/zen runs; core zen tower/terrain immunity |
| Survival avalanche chase / ride / outrun | `src/avalanche.js` | **Core**: starts 150 m behind, escalates in survival, closes/catches when gap < 6 m (crash kind 5), ride bonus/surge, outrun at wall end line (+500, `EV_OUTRAN`, clears active), activates in late descent at 68% | Core survival active/closes/escalates/burial, outrun, descent activation; host survival active |
| Race: 5 rivals, schedules, rubber-band, standings, pass event, sector splits | `src/rival.js`, race HUD, records | **Core**: 5 rival slots seeded from difficulty/seed, rubber-band ±6% based on gap (ahead/behind tested), `race_pos`/`race_total=6`, `race_target`, `EV_RACE_PASS`, finish ranking against already-finished rivals (core test), 3 sector splits at 25/50/75% (`EV_SECTOR` on crossing). **Gap**: generic rivals only (no named flyers/per-map temperaments/outcomes/records); host v2 must render field/standings/outcome | Core field/rubber-band/pass event/sector splits; host race field/rubber-band/sector |
| Daily / weekly challenges | `src/daily.js`: date hash → map, seed, rotating modifier; own record history | **Core**: accepts `seed`, `wind_mod`, `tailwind`, `risky_mult` in `reset` and echoes them (output 51..53); **Gap/limitation**: `world_data(map_id)` is stateless and has no seed, so ring/obstacle/hazard/secret layout cannot vary by daily seed under the contract (reset `seed` varies rival phase only). Date hashing, modifiers, challenge UI/history are host work | Host menu checks buttons exist/select/start; deterministic seed layout not asserted (gap) |

### 2.3 Meta, menus, presentation and platform

| Feature | Summit Rush reference | Blood port status | Test coverage |
|---|---|---|---|
| Profile: XP, levels, unlocks, best by map, secrets, race/survival/daily/weekly history, settings persistence | `src/profile.js`, localStorage | **Gap**: core has no profile; v1 host only persists global `blood-summit-rush-best`. Host v2 must implement full profile/localStorage schema | Host menu stats; host zen no-record comparison; tests unlock maps via exposed profile/storage before map runs |
| Missions (3 per map), medals, stars, ring targets | `src/missions.js`, `profile.js`, HUD mission list | **Gap** (host + persistence). Core output supplies rings/risky/tricks/lines/ride/low line/top speed/landmarks/secrets metrics | Not asserted (follow-up) |
| Flyers/characters (8 with perks/stats/liveries/quips), portraits | `src/characters.js`, `models.js`, `portraits.js` | **Gap**: not in core; v1 host has one procedural suit, no roster/livery picker | Not asserted (follow-up) |
| Personal-best ghost + live ghost split | `src/ghost.js`, output slots `ghost_target_time`/`ghost_delta` | **Core**: output slots 49/54 compute delta vs `target_time`; **Host gap**: v1 has no ghost recording/replay/persistence | Not asserted (follow-up) |
| Start menu: map/mode pickers, challenge buttons, brief, missions, secrets, best, settings/sound, launch | `summit-rush/index.html` + `main.js` | **Host v1**: single map/mode, best stats, launch, sound, controls legend. **Host v2 gap**: all map/mode/settings/daily/weekly UI | Tests locate controls by `data-map`, `.mode-btn`/`data-mode`, text fallbacks; assert 7 maps, 4 modes, launch/settings/daily/weekly on desktop & mobile |
| Settings sheet: sensitivity, invert pitch, FOV, camera distance, shake, volume, reduced motion; reset defaults; accessible from pause | `summit-rush` settings dialog | **Host v1**: only sound mute + OS reduced-motion. **Host v2 gap**: settings dialog/sliders/persistence/pause integration | Test opens settings, requires ≥2 visible inputs, changes one, checks storage/UI persistence, closes via close/Escape |
| Onboarding/tutorial modal (desktop/touch/gamepad aware, freezes run) | `#onboard`, `hud.isTutorialOpen()` | **Gap**: v1 shows only a text hint; v2 pending. Tests auto-dismiss any visible onboarding via hooks/buttons | Not asserted (follow-up) |
| Pause / resume / restart / quit, true freeze | `pause` overlay, Esc, R | **Host v1**: pause/resume/restart/quit implemented; **v2** must keep mode semantics and integrate settings/records/race/survival | Host pause/resume freeze check (out time/z unchanged, then advances) |
| Run summary: score, dist, top speed, rings, time, best trick, medals, XP/level, highlights, race/daily/ghost, share line | `#over`, `hud.js`, summary logic | **Host v1**: score/dist/top/rings/time/best trick/best score + fixed thresholds. **v2 gap**: XP, highlights, share, race/daily/ghost, medals scaling, zen practice label | Host crash summary visible, crash copy, FLY AGAIN restart resets run; zen no summary |
| HUD: speed/alt, score/dist/rings/time, proximity, recovery, combo, surge, flash, rival/ghost gap, finish cue, level/XP | `src/hud.js` | **Host v1**: speed/alt, score/dist/rings/time, surge, combo, recover, low tag, finish cue, flash, telemetry. **v2 gap**: mode-specific HUD/avalanche/rival/ghost/mission/level tags | Desktop/mobile HUD layout; telemetry SIM µs + FPS; host ring/trick HUD updates |
| Rendering: procedural terrain/trees/sky/aurora/palettes, landmark models, towers/ice, rings/rotors/avalanche wall, flyer/rivals, snow/speed lines, bloom/CA/speed blur, rock detail texture | Three.js `world.js`, `sky.js`, `models.js`, `particles.js`, `bloom.js`, `postfx.js`, `textures.js` | **Host v1**: WebGL2 procedural single-valley terrain, instanced pines, sky shader, additive FX, bloom/CA/speed blur, adaptive resolution. **v2 gap**: build geometry from `world_data`/`world_height`/`center_x` using the new offsets; per-map themes/sky/climate/landmarks/hazards/avalanche/rivals/ghost visuals; no Three.js | Suite checks WebGL canvas fills desktop/mobile viewport, no console errors, host renders/runs; art/visual parity not pixel-tested |
| Audio: synthesized wind, ring/trick/surge/near-miss/crash/finish/level-up, mute persisted | `src/audio.js` | **Host v1**: synthesized wind bed, chimes/whoosh/riser/crash/finish, mute toggle persisted. **v2 gap**: mode/menu/avalanche/rival cues, volume setting | Not asserted beyond no errors |
| Input: keyboard (WASD/arrows, Space/Shift, Q/E, Z/C, Esc, R), mouse drag, touch drag + hold/action buttons, gamepad flight + menu nav | `player.js`, `main.js`, HUD | **Host v1**: keyboard, pointer mouse/touch drag, touch buttons (Roll/Flip/Tuck/Flare), gamepad flight + Start pause/restart; no gamepad menu navigation. **v2** must keep touch UI on coarse pointers and add settings/summary keys | Host keyboard dive/pull; mobile touch ROLL sends trick; touch buttons visible/in viewport; pause via button |
| Responsive desktop (1280×720) & mobile (390×844) layouts | `summit-rush/styles.css` | **Host v1**: CSS responsive exists but menu lacks v2 controls. **v2 gap**: all new menus/HUD/summary/settings responsive, no horizontal overflow, touch controls reachable | Dedicated desktop + mobile viewport checks, menu/HUD/touch layout |
| Reduced motion | OS media query + setting | **Host v1**: honors `prefers-reduced-motion` (camera FOV); no menu setting. **v2 gap**: settings toggle + persistence | Not asserted (follow-up) |
| Adaptive quality / resolution | `src/quality.js` (windowed trimmed sampler, cooldowns, no ping-pong) | **Host v1**: 5-step quality ladder (`0.55..1.15`) adjusted from 350 ms EMA; less robust than Summit (no trim/hysteresis/blacklist). **Gap** | Not asserted (follow-up) |
| Daily/weekly + race/survival/daily records isolation, zen practice-only | `main.js`/`profile.js` | **Host v1**: no profile/modes/records; **v2 gap**. Zen enforced in core (no crash) and host must also suppress XP/records/ghosts | Host zen records snapshot unchanged + no crash/summary |
| Online/backend | None | None (local-only, deterministic) | N/A |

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

### What the suite covers (58 checks)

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
8. **Host flight/HUD/telemetry** (6): keyboard dive/pull; host ring pass updates
   score/surge/HUD; Q trick; telemetry SIM µs + FPS; desktop HUD layout.
9. **Host life-cycle** (6): pause freezes tick + resume continues; crash enters
   mode 5 + summary + FLY AGAIN restart; zen no crash/summary/record writes;
   survival active avalanche; race 6-strong field/5 rivals/rubber-band both
   directions/sector split.
10. **Mobile 390×844** (3): menu fits with all controls and no horizontal
    overflow; run HUD fits, pause + ≥4 touch buttons in viewport; tapping ROLL
    sends a trick into the core.
11. **Console health** (2): zero page errors / console errors on desktop +
    mobile.

### Validation status before host merge

- `node --check scripts/test-blood-summit.mjs`: **PASS**.
- **With core `3f84dc9` wasm compiled in a temp dir and copied into the ignored
  `dist/` only (v1 host unchanged): 28/58 checks pass.** All 24 core/static
  checks and all 4 per-map host `world_data` checks pass (including the new
  non-overlapping layout, near miss, outrun, risky×2, boost, landmark, lines,
  surge, secrets, sectors, race rubber-band, zen, crash/finish). The 30 failures
  are exactly the v2 host features missing from `main.js`/`index.html` (menu
  maps/modes/settings/daily, v2 reset/out calls, pause/crash/summary/zen/
  survival/race host flows, mobile layout/touch controls).
- With the worktree's committed v1 `game.wasm` + v1 host, 9/58 harness/basic
  checks pass and all v2 core/host checks fail as expected.
- **Run after core + host merge:**
  ```sh
  bash scripts/build.sh
  NODE_PATH=/Users/ruivo/Projects/lumen-harness/node_modules node scripts/test-blood-summit.mjs .
  ```
  Target: 58/58 pass (or triage each failure against this doc).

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

1. **v2 host integration** — currently v1: 64-float state / 256-float output,
   old `reset(statePtr, len)` / `to_menu(statePtr, len)` calls (causes wasm
   `unreachable` trap with the v2 core), single-valley JS math mirroring old
   core, no `world_data` use. Must adopt the v2 calls and new packet offsets,
   allocate 192/768 buffers, pass ≥700 floats to `world_data`/`tick`.
2. **Menu & modes** — 7 map cards (`[data-map]`), 4 mode buttons
   (`[data-mode]`), launch, settings dialog, daily/weekly buttons/brief,
   modal onboarding, keyboard/gamepad focusable, responsive.
3. **Profile/meta** — XP/levels/unlocks, medals/stars, missions, secrets
   persistence, race/survival/daily/weekly records, zen practice-only
   suppression, ghost save/replay, share line.
4. **Settings** — sensitivity, invert pitch, FOV, camera distance, shake,
   volume, reduced motion; persistence; reset defaults; pause integration.
5. **Per-map rendering/content** — palettes/sky/climate, landmark structures,
   towers/ice spires, hazard visuals, avalanche wall, rivals/ghosts, secret
   pickups, snow/speed particles; drive all placement from core `world_data`
   and `world_height`/`center_x`.
6. **HUD/finish/summary parity** — mode-specific HUD (avalanche gap, rival
   gap/standings, ghost split, missions, level/XP), crash/finish/race/daily
   summaries, highlights, medals, practice-only zen labeling.
7. **Input/platform** — keyboard/mouse/touch/gamepad flight + touch buttons on
   coarse pointers; gamepad menu navigation; adaptive quality hardening;
   reduced-motion setting; mobile 390×844 layout for every new panel.
8. **Audio** — richer synthesis, volume setting, mode/menu/avalanche/rival
   cues.

### QA follow-ups after merge

- Run `scripts/test-blood-summit.mjs`; fix/triage failures in core/host
  threads (QA owns only the test + doc).
- Add tests once features land: floating hazard projectiles, drifting gates,
  daily/weekly record isolation & seeded layouts, mission/XP/unlock flows,
  onboarding modal, settings-from-pause, ghost replay, share line, gamepad menu
  navigation, adaptive quality hysteresis.
- Manual check matrix: 7 maps × 4 modes on desktop + mobile; fresh profile vs
  max-level profile; reduced-motion OS + setting; mute + reload persistence;
  full finishes on all 7 maps for finish summary/records.
