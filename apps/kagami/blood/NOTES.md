# KAGAMI 9.0 Blood core — implementation notes

Source: `apps/kagami/blood/src/*.blood` (namespace `kagami`), single package, zero host imports.
Build output: `apps/kagami/kagami.wasm` (see `build.sh`).

## Layout

| File | Responsibility |
|---|---|
| `src/types.blood` | Contract constants, IDs, snapshot offsets, all Copy data structs, `World.new()` |
| `src/util.blood` | RNG, math, derived stats, attack/enemy/boss/wave tables, target search |
| `src/entities.blood` | Spawners for FX/text/telegraph/projectile/zone/delayed, cleanup, ring helper |
| `src/damage.blood` | Player damage multipliers, enemy/boss damage, poise/BREAK, parry, player hurt/death/revive, area hits |
| `src/player.blood` | Movement, light chain, heavy/cleave, dash + dash attack, parry, cast, form flip, input buffering |
| `src/skills.blood` | All 15 active arts, 17 passives, duos, delayed skill effects |
| `src/enemies.blood` | All 7 yokai, rise/chase/windup/strike/recover/stun, token system, locked telegraphs, wave spawning |
| `src/boss.blood` | Bell Widow, Ink Crane, Mirror Thief two-phase scripts, phase shift, BREAK, death |
| `src/progress.blood` | Run setup/resume, stage start, gates, draft, shop, events, grant helpers, debug/action impl |
| `src/world.blood` | `tick_world`, projectiles, zones, arena flow, gate dwell, 3584-float snapshot writer |
| `src/export.blood` | `k_*` WASM ABI exports, `blood_alloc` available from the Blood runtime |
| `src/kagami_tests.blood` | Native Blood unit + full-run tests (18 tests) |

## ABI / host assumptions

- `k_tick(handle: u64, held, pressed, ax, ay, dt, mut out: [f32]) -> u32`: `out` lowers to
  two wasm params `(ptr, len)`; pass `blood_alloc(3584*4, 16) >>> 0` and `3584`.
  `handle` is an i64/BigInt from `k_init()`. Zero host imports.
- `k_action`/`k_debug` return `1` on success, `0` otherwise. Events they generate are
  queued and returned by the **next** `k_tick` (also `header[32]`). `k_tick` clears its
  event accumulator after writing the snapshot so immediate debug/action calls never
  re-emit stale events.
- `k_resume_run` starts the requested stage immediately (boss is spawned on stage 1/3/5).
  Call `k_set_slot` / `k_set_passive` after `k_resume_run` and before the first tick.
  `reviveUsed` is not part of the resume signature and starts at 0; host should clear
  `flags` bit 1 when saving a run where Second Wind was already spent.
- `flags` bits (`k_begin_run` / `k_resume_run`): bit 0 (1) Opening Hand, bit 1 (2)
  Second Wind, bit 2 (4) **Moonfall** hard mode. Moonfall multiplies enemy HP ×1.25,
  enemy chase/move speed ×1.05 and boss HP ×1.25 (on top of the base boss HP below).
  Everything else is unchanged.
- Scenes: 1 ARENA, 2 BOSS, 3 GATES, 4 DRAFT, 5 SHOP, 6 EVENT, 7 DEAD, 8 ENDING.
  DRAFT/SHOP/EVENT freeze the simulation; drive them with actions 1/2/3/4.
  DEAD and ENDING are quiet (`k_tick` returns 0, snapshot still written).
- GATES: player can move/cast/attack harmlessly. `gateNear = -1..2` (`-1` outside
  rings; arena stages offer 3 gates, boss stages 2). Staying inside a ring for
  0.8 s (`gateDwell` 0..1) auto-picks; pressing interact inside picks immediately;
  `k_action(5, gateIdx)` also picks (`idx` 0..2).
  Gate tables: stage 0 [BOON_ACTIVE, REST, SPIRIT], stage 1 [BOON_ACTIVE,
  BOON_PASSIVE], stage 2 [BOON_ACTIVE, SHOP, MOON], stage 3 [BOON_ACTIVE,
  BOON_PASSIVE], stage 4 [BOON_PASSIVE, EVENT, SPIRIT], stage 5 -> ending.
  3-gate stages place rings at x = 128/320/512, y = 256, r = 44; 2-gate boss
  stages keep x = 176/464, y = 256, r = 44. Entering GATES resets the player
  outside every ring (center x = 320, y = clamp_floor_y(gate_y + r + 12) = 312,
  > r+8 clearance; fallback grid search if a layout changes) and zeroes
  `gate_dwell` / `gate_dwell_t` / `gate_near`. Dwell additionally only
  accumulates after the player has been outside all rings (`gate_armed`), so a
  clear at the center ring cannot silently auto-pick on the first 0.8 s.
- `k_resume_run`: `stage = 0..5`; non-boss stage starts arena wave timer at 0.55 s.
- Snapshot `zoom` (header[18]) is a normalized additive camera-kick `0..1`
  (0 = rest, decays linearly), not an absolute scale factor (`shake` is 0..1 too).
- Player `bloomT` (offset 30) is remaining Moonrise seconds (active while > 0).
  `dashRechargeT` (offset 55) is remaining seconds until the next charge (0 when full).
- `boss.state`: 0 intro/idle, 1 tell, 2 strike, 3 recover, 4 phaseShift, 5 BREAK/stun,
  6 dead. `moveId` is the per-boss move id from the contract; `header[33]` mirrors it,
  `header[34]` is remaining tell time.
- Boss `stanceT` (offset 26) is remaining counter-stance seconds.
- `k_set_slot(slot, 255, 0)` clears; valid levels are clamped to 1..3 (passives 0..3).
- Boss telegraphs (owner=1), enemy telegraphs (owner=0), player-skill telegraphs
  (owner=2, petal style). All telegraphs are created locked and never move.

## Deliberate choices / contract ambiguities (documented deviations)

1. **Poise scaling.** Enemy poise damage uses the attack's `poise` stat directly
   (light 1 / L3 3 / heavy 3 / cleave 3 / dash 3 / skills 1-2), matching the small
   enemy poise values (1-5). Boss poise (max **220**) scales those stats: light
   ×**2.5** (L1/L2=2.5, L3=7.5), heavy/cleave/dash ×**5**, skills ×4; parry adds 35.
   Boss regen +12/s after 1.5 s idle. Boss HP: Bell Widow **4400**, Ink Crane
   **5600**, Mirror Thief **7200**.
2. **Parry vs boss.** Parry applies +35 poise. If that breaks poise, full **1.0 s**
   BREAK; otherwise it interrupts the boss into a 0.45 s stagger/recover. Break
   damage multiplier stays ×1.3 and light-chain armor on unbroken bosses is
   ×**0.75**.
3. **Cleave lunge.** Contract omits cleave lunge; we use 60 (same as heavy). Cleave
   hits its 2.35 rad arc (ring flag drives ring FX); it is not a full 360 hit.
4. **Kasa shield.** Heavy/cleave/dash attack/parry stagger drop the shield for 1.5 s
   and stun 0.8 s; poise break does the same. Light3 carries the `heavy` frame flag
   and therefore also breaks the canopy (documented; light1/2 deal 35% damage).
5. **Weapon identities** (base dmg/reach/kb/lunge/move: katana 1.0/1.0/1.0/1.0/1.0;
   fan 0.94/0.98/0.9/0.9/1.12; odachi 1.2/1.08/1.1/0.78/0.88):
   - **Katana:** heavy/cleave poise ×**1.15**, parry window +**0.02 s**.
   - **Tessen Fan:** light hits slow non-boss enemies 0.8 s; L3 restores 1 dash
     charge; basic cast cooldown ×**0.9**.
   - **Odachi:** heavy/cleave poise ×1.5; hold-to-cleave upgrade threshold
     **0.11 s** instead of 0.15 s.
6. **Attack economy.** Light chain L1/L2/L3 = **12 / 15 / 24** damage, poise
   **1 / 1 / 3** (timings/ranges/arcs/kb/lunge unchanged). Heavy 64 dmg / poise 3
   (dur .38, active .18–.28). Cleave 78 dmg / poise 3 (dur .40, active .13–.23).
   Held cleave repeats only at `atk_t >= 0.23` and a **0.36 s** repeat cadence;
   repeats deal ×**0.80** damage (`cleave_repeat` per-attack flag; first cleave
   from a fresh press is full 78), and each repeat re-aims in the normal
   ±66° / 195 px cone (else keeps aim). Heavy->cleave hold upgrade still carries
   `min(0.11, t + 0.02)`. Dash attack **56** dmg / poise 3 / dur **0.28**
   (active window .034–.13, range/arc/kb/lunge unchanged): a gap-closer/i-frame
   tool, so dash damage < heavy 64 < cleave initial 78.
7. **Shop.** Up to 3 offers in order: up to two rank-ups (kind 1, id = owned
   upgradeable skill lv 1–2, cost 10), **Mystery Boon** (kind **2**, id 0, cost
   **14**, sold flag; only offered if an unowned boon exists), then Petal Tonic
   (kind 0, heal 3, cost 6). Fewer offers when pools are empty; buying a sold
   slot or without enough gilt returns 0. Mystery Boon grants a random new
   rank-1 boon, preferring an unowned active while an active slot is free, else
   an unowned passive (duos only when their prereqs are owned). `shopCount` /
   `shop_n` stay dynamic 1..3.
8. **Events.** `open_event` chooses among ids 0, 1, 2 and avoids immediate
   repeats (`last_event_id`). id 0 mirror_bargain, id 1 lantern_fox, id **2**
   `moon_forge`: option 0 TEMPER upgrades a random owned skill below rank 3
   (else +16 moonBonus); option 1 QUENCH +16 gilt. `eventOptCount` is 2.
9. **Arena gates.** Stages 0/2/4 offer 3 gates at x 128/320/512, y 256, r 44;
   boss stages 1/3 keep 2 gates at x 176/464, y 256, r 44. See the GATES note
   above for the per-stage type tables (stage 0 [0,1,5], stage 2 [0,2,3],
   stage 4 [6,4,5], stage 1/3 [0,6], stage 5 -> ending).
10. **Lighter wave-start FX.** Enemy rise CAST_RING: dur 0.4, a 18 (was 30);
    rise SHOCK_RING a 24 (was 34); enemy kill burst SHOCK_RING a 32 (was 44).
11. **Region-themed waves.** Shrine W1–W3 avoid Koi/Tengu: W1 unchanged
    (chochin, sumi, sumi, chochin, chochin, nekomata); W2 = kasa*, chochin,
    chochin, sumi, sumi, sumi, nekomata; W3 = oni, chochin, chochin, kasa*,
    nekomata, nekomata, sumi, sumi. Bamboo/Sanctum waves keep their
    koi/tengu/oni mix.
12. **Elite enemies** get the contract stat mods (hp×1.6, +1 poise, r+2, speed×1.06)
    and only elite Oni gets the second slam; elite ranged enemies do not gain extra
    projectiles (the contract only specifies the elite Oni slam).
13. **Boss recover timings** are ~0.35–0.55 s followed by 0.10–0.12 s idle (contract
    says "recover ~.45–.8"); bosses avoid repeating the same move, and Mirror Thief's
    counter (move 3) is skipped while its 4 s cooldown runs.
14. **Ink Crane STORM / WING_WAVES**: waves fire into the locked player direction from
    three/four parallel offsets (lane previews are telegraphed from tell start); STORM
    alternates left/right offsets every 0.16 s. FEATHER_RAIN's four seeded points are
    around the player's locked position. This is our reading of "alternating wing waves
    left→right".
15. **Bell Widow TOLL2**: first expanding ring r130 over 0.75 s, second r130 started
    0.3 s later and expanding over 0.75 s (both red, dodge-only, hit once on radius
    crossing). Expanding ring damage checks a 13+PLAYER_R/2 px band against the ring
    radius and marks hit once.
16. **Bloom per hit** is not enumerated in the contract: light +5, heavy/cleave/dash
    +9, skill hit +4, skill cast +4, kill +6, parry +12, perfect dodge +12, hurt −18;
    sakura form ×1.15 and Moonrise ×0.3 apply. Moonrise clears its own timer at stage
    start ("timers cleared") while current bloom value carries over.
17. **Skill edge cases**: Mirror Image uses a 78 px capsule around the 120 px blink path
    for its double cut. Plum Rain fills any missing of its 5 blossoms around the player;
    Thunder Seal with no target in 180 px places one mark at aim×110. Fox Swap moves up
    to 130 px toward the nearest target within 220 (stops short of its body) and drops
    foxfire zones at both ends. Foxfire Step sets `foxfireT=3.0`; the next dash consumes
    it, and casting while dashing consumes it immediately. Chain Draw pulls non-boss
    targets toward the player to 70+10×(lv−1) px (not through the player).
18. **Mirror Thief counter** triggers on any melee or skill-flagged damage hit (including
    skill projectiles); basic cast and Twin Fang (non-skill flags) do not trigger it.
    The blink places the Thief 70 px behind the player along the player's aim and
    starts a 0.35 s gold SHADE_DASH tell (dmg 2, parryable, recover .42 s).
19. **Debug helpers**: `cmd 4` with `a <= 0` runs the normal death/Second Wind path;
    `cmd 5` requires a free active slot for an unowned active; `cmd 7` sets phase=1 and
    49% hp immediately (no 1.2 s phaseShift animation, emits BOSS_PHASE); `cmd 9`
    clears art, cast, parry and flip cooldowns; `cmd 2` advances one wave per call or
    settles into GATES on the last wave.
20. **Second Wind**: revive at 4 hp (capped by max), inv 1.5 s, staggers nearby enemies
    within 150 px for 0.9 s, emits REVIVE; `reviveUsed` is header[35].
21. **Wasm size** is ~177 KB (181,302 bytes after the round-3 fixes), slightly above
    the ~40–150 KB target, with zero imports; this is mostly the Blood runtime/checked
    arithmetic and the full 7-enemy/3-boss/32-boon logic in one cdylib (no wasm-opt is
    installed on this machine to strip it further).
22. **Telegraph tuning (round 3).** Ranged yokai (chochin/koi/tengu) locked
    lanes are len **210**, half-width `pr + 5.0` (12–13 px). Bell Widow
    `BELL_BARRAGE` lanes are len **220**, half-width **10**. Mirror Thief
    `MIRROR_RING` spawns its 8 teal rays starting at radius **54 px** from the
    boss (origins `(b.x + cos·54, b.y + sin·54)`, 45° spacing), len **240**,
    half-width **9**; the 8 `PK_BOSS_ORB` projectiles still spawn at radius 20
    from the boss with identical speed/damage/timing. Hit logic untouched.

23. **Round 5–6 Hades-feel pass.**
    - Dash-cancel: any attack may be cancelled into a dash once `atk_t >= act0`
      (`buf_dash` + dash charges); heavy's chain-out gate still requires full
      recovery for non-dash chains. Move speed 252, dash 930 px/s / 0.15 s.
    - Waves expanded to 8/9/10 with more elites; post-clear pacing 0.5/0.35 s.
    - Weapon/finisher FX encoding: slash-arc FX `aux` bits: bit0 heavy, bit1 L3
      finisher, bits2-3 weapon (0 katana, 1 tessen, 2 odachi); cleave ring colour
      per weapon.
    - Patron verb boons ids 32..40 (see `docs/kagami/9.0-overhaul.md` §3.4):
      `levels` expanded to `[u32; 48]`; snapshot exports choices+64..111;
      `SK_MAX = 48`; `k_set_passive` accepts id < 48; `k_set_slot` accepts only
      active ids < 15; draft pref 0 = Active/Active/Passive-or-Verb; verb boons
      are rank-1 only, no active slot, excluded from rank-up pools; mystery boon
      and lantern-fox passive grant include unowned verb boons.
    - Native tests: 19/19 (new `patron verb boons rewrite attack, dash and cast`).

24. **Round 7 responsiveness pass (playtest: "clunky combat", smaller actors).**
    - Move 252 → **264 px/s**, accel blend 25 → **46/s**; separation push
      0.55 → **0.18** (boss 0.30); post-dash buffer 0.12 → **0.16 s**.
    - Buffered dash/cast/skills/parry/flip now interrupt PS_ATTACK at any
      point (light/heavy chains keep active-window / heavy recovery gates);
      parry dash-cancel allowed after `state_t >= 0.05`.
    - Melee soft-aim half-angle 1.1519 rad (66°) → **2.1 rad (120°)**.
    - Hitstop roughly halved (enemy 0.018/0.030 s, player 0.014 s, crit/heavy
      0.05/0.036/0.034 s); hurt state 0.25 → **0.20 s**.
    - Native tests: **20/20** (added `responsive cancels: dash parry and cast
      interrupt attacks immediately`). Sprite scales live in JS
      (`apps/kagami/js/sheetrig.js`), not Blood.

25. **Round 8 Hades combat pass.**
    - Wind-up / contact / recovery timings (see `atk_def`): L1 .28/.080/.155,
      L2 .30/.080/.150, L3 .42/.105/.200, HEAVY .52/.19/.30, CLEAVE
      .56/.16/.28, DASHATK .34/.05/.15; damage 14/17/28/68/80/60; lunge is
      total px travelled as an ease-out snap step inside [act0, act1] only.
    - Cancel rules: dash (and parry dash-cancel ≥ .05) may interrupt any
      attack; cast/skills/parry/flip are gated to the recovery window
      (`atk_t ≥ act1`, heavy `atk_t ≥ dur`). Combo grace .72 s; cleave repeat
      cadence .42 s (trigger at .30).
    - Enemy cadence: `enemy_token_ok` melee limit 1 (<5 alive) / 2 (≥5), ranged
      limit 1; windup .46–.96, strike .12–.24, recover .62–1.15; window/cone
      56 px /.34 rad, kasa & pounce lanes 22–24 wide; separation ≥ r1+r2+24;
      strafing while cd > .25; preferred rings 68–165 px.
    - Hitstop light .028 / heavy .045 / crit .055 / player .024.
    - Native tests **21/21** (added `attack lunge is a snap step inside the
      active window only`; rewrote the cancel test as `dash cancels freely;
      recovery gates cast and parry weight`).

26. **Round 9 combat depth (Hades).**
    - Real hitstop in `tick_world`: while `w.hitstop > 0` the simulation is
      frozen (events zeroed, snapshot redrawn); presses during the freeze are
      written straight into `w.player.buf_*` so inputs are not dropped.
      Hitstop: kill .04/.06, light hit .035, heavy .06, crit .075, player hurt
      .075, perfect dodge .05, boss phase/break .10–.12.
    - Poise: `enemy_base_poise` 5/3/8/5/12/6/7 for kinds 0..6, elite +2, break
      stun 0.85 s. `hurt_t` (.11 light / .22 heavy) + speed×0.12 while
      flinching; wind-up timer ×0.40 while `hurt_t > 0`; no new attack while
      flinching. Melee chase approaches on a ±0.34 rad flank diagonal.
    - `FX_HIT_SPARK` uses `ax/ay` direction (`fx_hit_spark_dir`); host scales
      dt by 0.45 while `slowmo > .04` (perfect dodge .28, boss break .25,
      phase .4, boss kill .6); audio layered + pitch-jittered, new `dodge` sfx.
    - Native tests **23/23** (added hitstop-freeze/buffer and poise-rework
      tests); QA tap-heavy check waits out real hitstop.

27. **Round 10 Hades II systems.**
    - Player struct += `magick: f32` (60), `magick_max: f32` (60), `sprinting: u32`;
      exported at snapshot p0+58/59/60. Regen 4/s tick in `update_player`;
      +6 Magick in `kill_enemy`; refill to max in `start_stage` and `enter_gates`.
    - Omega Special: heavy→cleave upgrade and each cleave repeat require
      `magick >= OMEGA_COST (15)` and deduct it; otherwise hold stays heavy.
      Triggers `FX_SHOCK_RING` + zoom kick on upgrade.
    - Sprint: in movement block `sprinting = (held & IN_DASH) != 0 && moving &&
      state == PS_IDLE`, speed × `SPRINT_MUL (1.32)`; `sprinting` cleared every
      tick at timers.
    - Heavy buffered during a light attack's recovery now fires at `act1`
      (`buf_heavy && kind != CLEAVE && (kind != HEAVY || atk_t >= dur)`).
    - Tests **26/26** (added magick, sprint, light→heavy cancel tests).

28. **Round 11 Trust & Tempo (agent-prompted, `docs/kagami/hades-combat-prompt.md`).**
    - R11-1: `ES_CHASE` writes real velocity `(pos-ox)/dt`, tracks `aim_x/aim_y`
      and `face` toward the player; RISE/STUNNED/WINDUP/RECOVER zero velocity,
      STRIKE reports per-tick displacement. Snapshot ENEMIES 4/5 = `vx/vy`.
    - R11-2: shared helpers `sumi_hit_range() 80`, `sumi_hit_half() 0.51`,
      `body_charge_pad() 8`; kasa/neko lane half-widths 33/30, ranged lanes
      `pr + PLAYER_R`; boss telegraph dims widened to hit dims (drawn only).
    - R11-3: enemy telegraph `t` synced from owner wind-up each tick (flinch
      0.40x included) and cleared on strike entry; `update_telegraphs` ages
      only `owner != 0`.
    - R11-4: `out[32] = events & 0xFFFFFF`, `out[41] = events >> 24`.
    - R11-5: damage Heavy 40 / Cleave 52 (repeat 42) / Dash-atk 34.
    - R11-7: waves 5/6/6 (`wave_len`/`wave_entry`), ring spawn in `spawn_wave`
      (112-148 px, >=84 push-out, 34 px relaxation x2), token threshold >=6,
      wave gaps 0.55/0.55 s.
    - R11-8: `TXT_CLEAR = 11`; last-kill beat in `kill_enemy` (hitstop .085,
      slowmo .32, zoom .20, shake .6, gold ring 74).
    - R11-9: base dash 2 charges (`empty_player`, `dash_max_of` = 2 + wind-step).
    - Tests **33/33** (7 added); core-check 30/30; QA 78/78.

29. **Round 12 complete combat overhaul (Hades bosses video analysis).**
    - Floor enlarged: `FLOOR_X0 -240, X1 880, Y0 70, Y1 570` (was 40..600 x
      128..332); player spawn (320, 320); gates @ (-80/320/720, y 320) and
      (-40/680, y 320). Ring spawn radius 150-210, push-out >=120.
    - Boss charge lengths: widow CHARGE max 280 -> 560, thief SHADE_DASH
      220 -> 460 (`line_to_wall` caps in `boss.blood`).
    - `atk_def_w(w, kind)`: tessen (weapon 1) dur x0.85, act0 x0.80, act1 x0.85,
      lunge x0.85; odachi (weapon 2) dur x1.15, act0 +0.02, act1 x1.08,
      lunge x0.80; katana unchanged. Used in `start_attack_kind`, PS_ATTACK
      tick and cleave upgrade/repeat. Player struct += `atk_act0/atk_act1`,
      set from def in start/upgrade/repeat, exported at snapshot +61/+62
      (0 when not attacking).
    - Tests **35/35** (per-weapon frames, atkAct export, ring spawn ranges,
      gate positions on the new floor).
30. **Round 12b (JS/art only, no Blood changes)**: denser custom animation
    strips — Hina attack 4->8 frames, sumi/nekomata/oni attack 3->4 custom
    frames (crouch/rear/strike/recover), wired in `sheetrig.pick` with pack
    fallbacks. QA 78/78.
31. **Round 12c (JS/art only)**: custom 8-frame strips for chochin, kitsune
    (koi), kasa, tengu, Bell Widow, Ink Crane, Mirror Thief (human + fox),
    sumi/nekomata/oni rebuilt 4->8 frames, and an 8-frame custom Hina run
    cycle — all RD Flow generated, wired in `sheetrig` (yokai windup plays
    4 frames, strike 2, recover 2; boss tell/strike/recover likewise). QA 78/78.
32. **Round 13 (mostly JS; one Blood line)**: game-feel tricks audit
    (`docs/kagami/game-feel-tricks-audit.md`). Perfect dodge refunds 1 dash
    charge in `hit_player` dash branch. Death flow: `handleDeath` defers Moon
    banking (stash stage-start save in `deadRetrySave`); Enter = instant
    chamber retry at full HP (pay forfeited), Esc = bank + hall. Boss bar
    ghost drain, velocity camera look-ahead, heavy-hit echo layers (JS).
    Blood 35/35, QA 79/79.
33. **Round 13b (art only)**: all custom strips reassembled with uniform
    per-strip scale (target = pack max char height per sheet) and
    feet-centroid anchoring; registrar cell dims updated in `sheetrig.js`.
    QA 79/79.
34. **Round 13c (art only)**: scripted cleanup of all 13 custom strips
    (speckle removal, hole fill, shared 48-color palette per strip, plum
    outline pass, alpha hardening). Pixelorama 1.2.5 installed at
    `~/tools/Pixelorama.app`; headless CLI export verified. QA 79/79.
35. **Round 13d (art only)**: yokai/boss custom strips 8->12 frames (third
    candidate per pose as in-between; windup=6f, strike=3f, recover=3f),
    Hina run 8->12 frames (fps 27). Hina attack stays 8 distinct poses.
    Cleanup pass re-run. QA 79/79.

