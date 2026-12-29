# KAGAMI 9.0 → Hades I/II combat — gap diagnosis, ranked roadmap, and execution prompt

Scope: `apps/kagami` @ branch `kagami/9.0` (HEAD `674f1b7`, round 10).
Audience: the orchestrator and any coding agent asked to run the next round(s).
Everything below was verified by reading the code at this commit; file:line
references are exact at `674f1b7` and should be re-checked if the tree moved.

Truth sources if anything disagrees:
1. `docs/kagami/9.0-overhaul.md` §3.5 (authoritative numbers) and §5 (snapshot).
2. `apps/kagami/blood/src/util.blood` (`atk_def`, `wave_len`, `wave_entry`, enemy
   stats).
3. `docs/kagami/combat-animation-analysis.md` (Hades I / Hades II reference).

---

## 1. Evidence-based gap diagnosis

### 1.1 What is already in place (do not rebuild it)

Frame data (wind-up/active/recovery), snap lunge, dash-as-universal-cancel,
real hitstop + input buffering, host slow-mo (0.45×), poise/flinch instead of
stun-lock, attack tokens, locked telegraphs, accumulating damage numbers,
directional hit sparks, procedural white-hot slash arcs, per-hit pitch jitter,
Magick + Ω Special, sprint, follow camera. The mechanics are **not** why the
user still says "combat needs to be stone better like Hades." The defects are
in what those mechanics actually produce on screen and in the numbers.

### 1.2 Verified defects (ranked by damage to feel)

Each one is a concrete code bug or contract violation, not a taste opinion.

| # | Defect | Evidence | Player-perceived symptom |
|---|---|---|---|
| D1 | **Heavy one-shots every trash mob in every region, all weapons.** Enemy HP: sumi 20, chochin 18, kasa 46, koi 26, oni 118, nekomata 34, tengu 52 (`util.blood:238-246`); region hpMul ≤ 1.25 (`util.blood:344-346`). Heavy = 68 dmg (`util.blood:225-226`), fan ×0.94 = 64, odachi ×1.2 = 81.6. A single K kill everything except Oni. Light chain L1+L2+L3 = 14+17+28 = 59 for 3 presses. | "Everything feels like spam": optimal play is hold K → Ω cleave (80 + 64×repeats at 0.42 s, `player.blood:698-726`; 152 DPS) or mash heavy (131 DPS), never the light chain (117 DPS). Thoughtful attack selection never emerges. |
| D2 | **Enemy facing/motion contract is broken.** The snapshot contract says ENEMIES `4 vx 5 vy` (`9.0-overhaul.md` §5) but `world.blood:326-327` writes `e.kb_x / e.kb_y` into offsets 4/5. `Enemy.vx/vy` are never written anywhere in `enemies.blood` (only initialised to 0 at `enemies.blood:24`). During `ES_CHASE` neither `aim_x/aim_y` nor `face` is updated (`enemies.blood:418-493` only sets face when `abs(mvx) > 0.2`, which misses vertical strafing and never runs while `cd > 0.25` strafing has `mvx=±`… it sets face from *strafe direction*, not the player). `render.js:769-770` derives facing from `e.aimX/e.aimY` (stale `(1,0)` from spawn, `enemies.blood:26`) → every yokai faces right while chasing. `render.js:802` gates the chase lean/bob on `hypot(e.vx,e.vy) > 4`, which is knockback, so the bob only plays while being knocked back. | Yōkai moonwalk sideways/leftwards facing right with no run animation lean; packs read as sliding cut-outs. Enemies also never face the player while waiting their turn in the ring. |
| D3 | **Telegraphs are smaller than hitboxes.** Sumi cone telegraph = range 56, half-angle 0.34 (`enemies.blood:115`); its hit test = `d <= 70 + PLAYER_R` (80) and angle ≤ `0.45 + 0.06` (0.51) (`enemies.blood:205`). Kasa charge lane half-width 11, Nekomata pounce lane half-width 12 (`enemies.blood:134,153`); body collision radius = `e.r + PLAYER_R + 8` = 33 / 30 (`enemies.blood:365,377`, `PLAYER_R = 10` at `types.blood:93`). Ranged lanes half-width `pr + 5` = 12/13 (`enemies.blood:186`); projectile hit radius = `pr + PLAYER_R` (`world.blood` projectile block). | You get hit standing visibly outside the cone/lane. Players stop trusting ground shapes — the single most important Hades contract ("what you see is what kills you"). |
| D4 | **Telegraph timing desyncs from wind-up and can vanish before the strike.** Every hit sets `hurt_t` .11 s light / .22 s heavy (`damage.blood:118`); while `hurt_t > 0` the enemy wind-up advances at `dt * 0.40` (`enemies.blood:331`), but telegraphs age at full `dt` and self-expire when `t >= dur` (`entities.blood:222-229`, called `world.blood:561`). | Light pressure stretches the actual wind-up 2–6× while the ground fill completes on schedule and then disappears — the enemy strikes out of an empty floor. Feels random, not fair. |
| D5 | **Event bit precision loss in the snapshot.** `out[32] = w.events.to_f32()` (`world.blood:208`). f32 has a 24-bit mantissa; any event mask containing bits ≥ 2^24 (EV_REVIVE 2^23 upward: BOSS_DIE 2^27, MOONRISE 2^30, etc.) rounds away lower bits. Host reads events only from the float snapshot (`bridge.js:49`). | Combined events (e.g. MOONRISE + HIT_ENEMY, BOSS_DIE + KILL) silently drop their low bits → missing hit SFX, missing kill SFX, missing flashes on big beats. |
| D6 | **Yokai attacks are near-silent and tell audio is a UI beep.** `ENEMY_TELL` plays `audio.sfx('warn')` — a single 880 Hz square beep for all 7 kinds and all 4 attack types (`host.js:772`, `core.js:604`). Enemy strike start emits no event (`enemies.blood:193-246`) and the host plays nothing on the strike or projectile launch; only boss tells have dedicated sounds (`host.js:773-780`). | Fights read as silent slash FX; the ear gives no "he's swinging now / shot fired" confirmation, so the player can't build a rhythm. |
| D7 | **One 4-frame strip drives every Hina attack and every weapon.** `miko_attack` is 4 frames (`sengoku-manifest.js`). `sheetrig.js:241-252` maps all six kinds (light1/2/3/heavy/cleave/dashatk) to frame 0 (wind-up) → frame 1 or 2 (contact) → frame 3 (recovery). The only per-move difference is procedural `atkMotion` offsets in `render.js:671-704`. The same strip, same slash shapes and same timings serve katana, tessen and odachi; weapons differ only by multipliers (`util.blood:111-147`, `content.js` `WEAPONS`). Yōkai/boss attacks are 3-frame strips: wind-up = one static frame 0, strike sweeps 1..n, recovery = last frame held (`sheetrig.js:284-298, 319-343`). | "Combat animation is really bad": wind-ups freeze on one drawing for 80–960 ms, every attack looks like the same swing, and the fan/odachi have no visual identity beyond slash tint. |
| D8 | **Encounter shape is a mosh pit.** Arena = 3 waves of 8/9/10 = 27/27/25 kills per chamber (`util.blood:427-475`), all spawned simultaneously at random floor spots only constrained to be > 70 px from the player (`enemies.blood:50-59`), 0.42 s rise (`enemies.blood:25`), on a 560 × 204 px floor (`types.blood:89-92`). Token cap = 1 melee + 1 ranged below 5 alive, 2 melee + 1 ranged at ≥ 5 alive (`enemies.blood:63-80`). | Every room is a 25–30-second attrition blob; 5–7 idle yokai circle in a tiny box while 3 tells overlap. Hades rooms are 5–12 kills with a readable 2–3 tell rhythm. |
| D9 | **Base dash is 1 charge, not 2.** `types.blood:732` initialises `dash_charges: 1, dash_max: 1`; `dash_max_of` = `1 + wind_step` (`util.blood:103-105`). `9.0-overhaul.md` §3.5 and `combat-animation-analysis.md` both claim 2 charges ("base 1 + wind-step", matrix says "2 charges"). | Dash→dash kiting, the core Hades I movement feel, is impossible without the Wind Step boon; every gap is gated by the 0.42 s recharge. |
| D10 | **No clear/victory beat.** Last arena enemy dies → 0.35 s later `settle_arena_clear` clears all projectiles/telegraphs and calls `enter_gates` in the same tick (`progress.blood:723-735`, `world.blood:41-60`). No slow-mo, no callout, no heavy final hitstop. Boss death has slow-mo .6 and a 1 s death anim (`damage.blood:264-293`) but no screen-space "victory" moment; the death screen (`render.js:1547-1560`) shows only depth/Moon, no run summary. | Room clears feel like the game cut to a menu; killing a boss doesn't land as a payoff. |
| D11 | **Build/verb depth is shallow.** Only 9 verb boons exist (3 patrons × Attack/Dash/Cast, ids 32–40), all rank-1, flat damage/splash additions (`content.js:114-124`, `player.blood:362-381`). No boon touches the Ω Special or adds status effects, and there is no rank 2/3 path for verbs. Actives are cooldown skills in 3 slots, not attack modifiers. | Hades' "my Attack / Special / Cast / Dash each become a different god's toy" loop is missing; drafts don't change how you press buttons after the first few. |
| D12 | **Duplicate hard-coded frame tables drift.** `render.js:671-678` (`HINA_ATK`) and `sheetrig.js:242` (`PH`) each re-declare the Blood `atk_def` active windows. Any frame-data change must be mirrored in 3 places; there is no snapshot field for `act0/act1` (player offsets 61–63 are reserved zero). | Guaranteed desync window for the next round of timing/animation work. |
| D13 | **Dead pack-FX code.** `sheetfx.js:106-144` implements `paintSlashArc` but `RULES` (`sheetfx.js:254-264`) never registers kinds 1/2, so it is unreachable; slash arcs are procedural only (`vfx.js:2451-2532, 2533-2575`). Not a bug, but worth knowing before anyone "re-enables" flat pack slashes — the procedural crescents are better. | — |

### 1.3 Structural ceilings (honest limits)

1. **4-frame strip ceiling.** With `miko_attack` at 4 frames (1 wind-up, 2 contact, 1 guard) the player can never see a real multi-frame swing: there is no smear frame, no direction change for up/down attacks, no weapon-specific arc drawn on the body, no 8-way facing (only horizontal flip, `sheetrig.js:383-387`). Hades I/II are 3D-authored with 60 fps blends. Procedural pose offsets (`atkMotion`), afterimages, slash FX and hitstop can carry the feel a long way, but **beating** Hades on animation requires new hand-keyed 6–8 frame strips per weapon/attack (Round 13, flagged below). Do not promise it from the existing pack.
2. **Enemy readability requires trust in the floor, not more particles.** D3/D4 are the real reasons fights feel unfair; adding FX would worsen it.
3. **Camera/scale is fine.** Hina ≈ 50 px tall at 0.75 × 94 px cell (`sheetrig.js:67`, manifest `miko_idle 72×94`) ≈ 14 % of the 360-high internal frame, matching Hades' ~10 % of screen. Leave scale alone.

---

## 2. Ranked roadmap (rounds 11–13)

Ordering = player-perceived impact per unit of effort. "Existing assets" = ships
with the current Sengoku sheets + procedural FX/audio. "Needs new art" = must
not be attempted in a code-only round.

| Rank | Item | Impact | Effort | Assets | Round |
|---|---|---|---|---|---|
| 1 | **R11-5 Combat economy**: light chain is the DPS default; heavy/cleave/dash are poise/burst tools; no one-shot mobs (D1) | Very high | Low | Existing | 11 |
| 2 | **R11-1 Enemy facing + velocity contract** (D2) | Very high | Low | Existing | 11 |
| 3 | **R11-2 Telegraphs == hitboxes** (D3) | Very high | Low–Med | Existing | 11 |
| 4 | **R11-3 Telegraph fill tied to actual wind-up, no early vanish** (D4) | Very high | Low | Existing | 11 |
| 5 | **R11-7 Encounter density + ring spawn staging** (D8) | High | Low | Existing | 11 |
| 6 | **R11-6 Yokai tell/strike audio per kind** (D6) | High | Low | Existing (synth) | 11 |
| 7 | **R11-4 Split event bits into header[32] + header[41]** (D5) | Med–High | Low | Existing | 11 |
| 8 | **R11-9 Dash base 2 charges** (D9) | Med–High | Trivial | Existing | 11 |
| 9 | **R11-8 Last-kill / room-clear / boss-slain beat + fuller death card** (D10) | Med | Low | Existing | 11 |
| 10 | **R11-10 Two-stage wind-up / strike staging in `sheetrig` poses** (part of D7) | Med | Low | Existing sheets | 11 |
| 11 | **R12-1 Snapshot `atkAct0/atkAct1` (offsets 61/62) + delete duplicated frame tables** (D12) | Med (unblocks 12) | Low | Existing | 12 |
| 12 | **R12-2 Per-weapon frame data & feel** (`atk_def(w, kind)`) | High | Med | Existing sheets + FX | 12 |
| 13 | **R12-3 Ω boons (ids 41–43) + verb rank-ups + one status hook** (D11) | Med | Med | Existing | 12 |
| 14 | **R12-4 Enemy strafe spacing + spawn formation polish, boss pacing sweep** | Med | Med | Existing | 12 |
| 15 | **R13-1 New hand-keyed attack strips** (Hina 3 weapons × 6 moves, 8 frames; 4-dir) | High (the only way past the ceiling) | High | **Needs new art** | 13 |
| 16 | **R13-2 Per-weapon enemy/boss move sheets** (e.g. Widow distinct attack strips) | Med | High | **Needs new art** | 13 |

**Do NOT attempt**
- Re-enabling the pack `paintSlashArc` flat strips (dead code in `sheetfx.js:106-144`); the procedural crescents are the better look.
- Adding more particles, more screen flash, or larger additive glows (previous rounds already had to remove whiteout stacks; QA caps near-white share).
- More enemy count or more elites to "raise difficulty"; density is going down in R11.
- In-session subagents / parallel threads editing the same files without worktrees.
- Snapshot field reordering or changing `OUT_FLOATS`, section offsets, or stride sizes.
- 8-way rotating/scaling pixel sheets (will shimmer); only horizontal flip + pose offsets until R13 art exists.
- New verbs (wall jump, grapple, extra weapon buttons) or a Hades-style 3D camera.
- Adding attack i-frames, contact-damage removal, or "auto-dodge".
- Writing a brand-new game mode or more than ~3 new boons in R12.

---

## 3. Round 11 specs — "Trust & Tempo" (all existing assets)

Round goal: every hitbox matches its telegraph, enemies move and face like
living creatures, the ground never lies, the room never becomes a mosh pit,
and the light chain is the thing you want to press. Target: the combat
category of the judge rises by re-recording the demo and looking at it.

Global rules for every item below:
- Blood owns rules; JS owns presentation. Never put balance constants in JS.
- If a mirror of a Blood number lives in JS, this round removes one (R12-1) —
  until then update all mirrors listed in each item.
- Snapshot contract: only additive use of reserved slots (`header[41]`,
  `player[61..63]`). Never move existing offsets.
- Build: `BLOOD_CC=/opt/homebrew/opt/llvm/bin/clang BLOOD_WASM_LD=/opt/homebrew/bin/wasm-ld bash apps/kagami/blood/build.sh`
  (also runs `blood test`, `blood check`, `blood lint`, rebuilds `apps/kagami/kagami.wasm`).
- After the round: `node scripts/kagami-core-check.mjs` and
  `node scripts/kagami-qa.mjs` must both be green with **0 console errors and
  0 warnings**; then re-record the demo with
  `node apps/kagami/dev/demo-video.mjs <outdir>`.

### R11-1 — Enemy facing, velocity and motion truth (D2)

**Files:** `apps/kagami/blood/src/enemies.blood`, `apps/kagami/blood/src/world.blood`,
`apps/kagami/js/render.js`.

1. `enemies.blood update_enemies`, `ES_CHASE` (lines 418-493):
   - Before moving, capture `ox = e5.x`, `oy = e5.y`.
   - After the clamp write real velocity back to the struct:
     `e5.vx = (e5.x - ox) / dt`, `e5.vy = (e5.y - oy) / dt` (guard `dt > 0.0001`).
   - Track the player during chase: `e5.aim_x = ux; e5.aim_y = uy` and
     `e5.face = if ux < -0.01 { -1.0 } else if ux > 0.01 { 1.0 } else { e5.face }`.
     `aim_x/aim_y` are overwritten again at the top of `start_enemy_windup`
     (lines 100-102) and by the locked direction for kasa/nekomata, so this is
     safe for locked telegraphs.
   - In `ES_WINDUP`, `ES_RECOVER`, `ES_STUNNED`, `ES_RISE`: set `vx = 0, vy = 0`
     (write once when the state is entered or per tick in those branches).
   - In `ES_STRIKE` for kasa/nekomata interpolation (lines 356-386) and sumi
     lunge (lines 387-394): set `vx/vy` from the displacement actually applied
     this tick (store `ox/oy` before the update for those branches).
2. `world.blood write_snapshot` ENEMIES block (lines 323-345): replace
   `out[eo + 4] = e.kb_x; out[eo + 5] = e.kb_y` with `out[eo + 4] = e.vx; out[eo + 5] = e.vy`.
   This restores the documented contract (`9.0-overhaul.md` §5 ENEMIES `4 vx 5 vy`).
   Knockback is internal only; position already reflects it.
3. `render.js enemyPose` (lines 764-817):
   - Default direction: if `e.state === 1` use `dx = e.vx || 0, dy = e.vy || 0`;
     if its magnitude is ≤ 4 fall back to `dx = e.face || 1, dy = 0.35`. For
     states 2/3/4/7 keep using `e.aimX/e.aimY` (locked direction).
   - Set `face` as: for state 1, `e.face || 1`; otherwise existing logic.
   - Pass `dirX: st === 1 ? (e.face || 1) : dx` in the returned pose so
     `sheetrig` flips by real facing, not a stale vector.
   - The existing `st === 1` block (`mv > 4` → lean + bob, lines 801-804) then
     starts working from true velocity. Keep thresholds; optionally raise bob
     amplitude from `1.1` to `1.4` px and lean from `.06` to `.08` rad.
4. **Tests** (`kagami_tests.blood`, new test `enemy chase exports velocity and
   faces the player`): spawn sumi at (420, 292), player at (250, 292), step via
   `test_step` with `dt = 1/60` until `state == ES_CHASE` is true and 5 more
   ticks; assert `e.vx < -10.0`, `e.face == -1.0`, snapshot
   `out[OFF_ENEMIES + 4] < -10.0`, `out[OFF_ENEMIES + 20] == -1.0`, and
   `abs(out[OFF_ENEMIES + 13] + 1.0) < 0.05` (aimX toward player on the left).
   If existing tests rely on ENEMIES offset 4/5 being knockback, rewrite them
   to read `w.enemies[i].kb_x`.
5. **QA/screenshot:** add a QA check in the combat-kit block: after wave 0
   spawns and the player stands still for ~40 ticks, read `__game.snap.enemies`
   and assert at least one enemy has `Math.hypot(e.vx, e.vy) > 5` and its
   `Math.sign(e.x - p.x) === -Math.sign(e.face)`. Save
   `qa-shots/kagami-9.0-enemy-facing.png` mid-chase.
6. **Risks:** `vx/vy` also flows into `enemyPose` for state 3 (strike) if you
   forget the state guard; make sure strike still uses locked aim. `f32` divide
   by `dt` — clamp if `dt <= 0`.

### R11-2 — Telegraphs equal hitboxes (D3)

**Files:** `apps/kagami/blood/src/util.blood` (constants), `enemies.blood`,
`boss.blood` (audit only), `kagami_tests.blood`.

Add named constants in `util.blood` next to enemy helpers:
```
priv fn sumi_hit_range() -> f32 { 70.0 + PLAYER_R }   // 80.0
priv fn sumi_hit_half() -> f32 { 0.45 + 0.06 }        // 0.51
priv fn body_charge_pad() -> f32 { 8.0 }              // kasa/neko capsule padding
```
1. **Sumi** (`enemies.blood:115` telegraph, `:205` hit test): telegraph
   `TS_CONE a = sumi_hit_range() (80.0), b = sumi_hit_half() (0.51)`; hit test
   `d <= sumi_hit_range()` and `angle_diff <= sumi_hit_half()`. One source of
   truth; no literal 70/56/0.34/0.45 left in the two places.
2. **Kasa charge lane** (`enemies.blood:153`): telegraph half-width
   `b = e2.r + PLAYER_R + body_charge_pad()` = 15 + 10 + 8 = **33.0** (was 11.0).
3. **Nekomata pounce lane** (`enemies.blood:134`): telegraph half-width
   `b = e2.r + PLAYER_R + body_charge_pad()` = 12 + 10 + 8 = **30.0** (was 12.0).
   Keep the lane length as the actual clamped travel (`ll`), unchanged.
4. **Ranged lanes** (`enemies.blood:186`): telegraph half-width
   `b = pr + PLAYER_R` (was `pr + 5.0`): chochin 8+10 = 18, koi 7+10 = 17,
   tengu 8+10 = 18. Matches projectile collision `dist < pr + PLAYER_R`
   (`world.blood` projectile block).
5. **Oni slam** is already exact (telegraph `TS_CIRCLE a = 64.0` at
   `enemies.blood:161`; hit test `dist <= 64.0` at `:213`) — leave it.
6. **Boss audit (no silent mismatch):** in `boss.blood`, for every move verify
   telegraph dims vs hit tests; the known ones to check are `BELL_BARRAGE`
   lanes (`b = 10.0` vs boss projectile radius + PLAYER_R), `INK_CRANE`
   `FEATHER_RAIN` circles (`r 34` vs feather hit radius), `MIRROR_RING` orbs
   (`b = 9.0` vs orb r 8 + PLAYER_R). If any mismatch exists, set the telegraph
   dimension to the hit dimension using shared constants and update the
   geometry test. Do not change hit difficulty, only the drawn shape.
7. **Tests:**
   - Update `telegraph geometry: yokai lanes, widow barrage, thief ring`
     (`kagami_tests.blood:1077-1148`): ranged lane assertion `t.b == pr + 5.0`
     becomes `t.b == pr + 10.0`; add sumi cone assertions `t.a == 80.0 &&
     t.b == 0.51`, kasa lane `t.b == 33.0`, neko lane `t.b == 30.0` in the same
     or a sibling test.
   - New test `telegraph equals hitbox for every yokai`: for each kind, start a
     windup, read the telegraph slots, and assert each `a/b` equals the constant
     or formula the strike branch uses.
8. **Visual note:** vfx `tgLine` clamps drawn width to ≤ 42 % of length; at
   156 px length the 66 px kasa lane is 42.3 % → it will sit at the clamp. Keep
   the lane length ≥ 160 px for kasa (`maxl = minf(156.0, d + 30.0)` →
   `minf(168.0, d + 30.0)`) so the drawn lane is not pinched, and check the
   charge distance hit test still matches `e3.atk_x/y` (it interpolates to the
   same clamped endpoint, so it does).
9. **Risks:** bigger cones/lanes look scarier; that is correct — they are the
   real danger area. Watch QA death test ("standing still can kill the keeper")
   and the enemy-token test; neither should change timing, only geometry.
   Screenshot: `qa-shots/kagami-9.0-telegraph-matches.png` showing sumi cone
   and kasa lane at full fill next to the player just outside the edge, proving
   no hit (add to QA as a hit-test assertion: place player 2 px outside cone
   edge, force strike, assert `hp` unchanged).

### R11-3 — Telegraph fill follows the real wind-up (D4)

**Files:** `apps/kagami/blood/src/entities.blood`, `enemies.blood`.

1. `entities.blood update_telegraphs` (lines 222-229): only age and expire
   **boss** telegraphs here:
   ```
   if w.telegraphs[i].active != 0 && w.telegraphs[i].owner != 0 { ... existing ... }
   ```
   Enemy telegraphs (`owner == 0`) are owned by their enemy and cleared
   explicitly (already done by `clear_enemy_tells` on stagger/kill/shield
   break/strike transition).
2. `enemies.blood update_enemies`, `ES_WINDUP` branch (lines 328-349):
   - Compute `let flinch = if e4.hurt_t > 0.0 { 0.40 } else { 1.0 }` and
     `let t = e4.state_t + dt * flinch` as today.
   - Before/when writing `w.enemies[idx] = e4`, sync every telegraph owned by
     this enemy: loop `ti in 0..MAX_TELEGRAPHS`, if active, `owner == 0`,
     `owner_idx == idx` → `w.telegraphs[ti].t = minf(t, w.telegraphs[ti].dur)`.
   - When `t >= e4.state_dur` and the enemy switches to `ES_STRIKE`: call
     `clear_enemy_tells(mut w, idx.to_u32())` in that transition (right before
     `enemy_strike_start`). Do **not** call it inside `stagger_enemy` differently;
     order of assignment matters — write the telegraph clear after `w.enemies[idx] = e4`.
   - `tell_idx` is only used for bookkeeping; ranged yōkai create up to 3 lanes
     and only the last index is stored (`enemies.blood:186` discards earlier
     returns). The loop above fixes all lanes.
3. **Tests:**
   - Update `enemy telegraphs stay locked and tokens gate windups`
     (`kagami_tests.blood` lines 310-350): it currently calls
     `update_telegraphs(mut w, 0.01)` and asserts `t > 0.0`. Rewrite to assert
     enemy telegraphs do **not** age via `update_telegraphs`, then step the
     world one tick and assert `t` advanced with the wind-up (and stays locked
     in x/y/ax/ay).
   - New test `flinch delays windup and telegraph together`: put an enemy in
     wind-up, set `hurt_t = 0.11`, step both a tick with and without flinch and
     assert `telegraph.t == enemy.state_t` within 0.02 and that the telegraph is
     still active at `state_t` past the original dur (because wind-up is
     delayed); then step until strike and assert no `owner == 0` telegraph for
     that enemy remains active.
4. **Risks:** if an enemy is killed/staggered, `clear_enemy_tells` already runs
   (`damage.blood:40, 64, 140, 162`; `stagger_enemy:40`). Check the `ES_STUNNED`
   and reveal cases leave no orphan telegraphs: add an invariant check in the
   test loop after kill. Boss telegraph behaviour is unchanged.

### R11-4 — Event bits survive the snapshot (D5)

**Files:** `apps/kagami/blood/src/world.blood`, `bridge.js`, docs.

1. `world.blood write_snapshot` (line 208):
   ```
   let ev = w.events
   out[32] = (ev & 0x00FFFFFF).to_f32()
   out[41] = (ev >> 24).to_f32()
   ```
   (Blood supports `>>` — see `util.blood:62`.) `out[41]` is in the reserved
   header block (`9.0-overhaul.md` §5 `41..127 zero`); update that line to
   `41 eventsHi (bits 24..31), 42..127 zero`.
2. `bridge.js parse` (line 49):
   `events: ((((f[h + 41] >>> 0) & 0xff) << 24) | ((f[h + 32] >>> 0) & 0xffffff)) >>> 0`.
3. **Tests:**
   - Blood test `snapshot splits event bits across header 32 and 41`: set
     `w.events = EV_MOONRISE | EV_HIT_ENEMY | EV_KILL`, `write_snapshot`, assert
     `out[32] == float(EV_HIT_ENEMY | EV_KILL)` and
     `out[41] == float(EV_MOONRISE >> 24)` (i.e. 64.0).
   - core-check: add `events split` check driving a tick that triggers a low
     event (hit) and asserting `f[32]` low bits and `f[41]` within range.
   - QA: verify `/hades`… no: verify `window.__game.snap.header.events` contains
     a bit ≥ 2^24 right after forcing Moonrise (debug cmd 12 fill bloom, step
     until MOONRISE) combined with a hit; simplest check: assert
     `(snap.header.events & EV.MOONRISE) !== 0` at the moment of the Moonrise
     event and `audio.lastSfx` is not undefined for that tick.
4. **Risks:** keep `>>> 0` everywhere in JS (`<< 24` yields signed neg for bit
   31). Event bit 31 is still unused; do not add new events without checking
   this split first.

### R11-5 — Combat economy: light chain is the default, heavy is the tool (D1)

**Files:** `apps/kagami/blood/src/util.blood` (`atk_def`), `apps/kagami/blood/src/kagami_tests.blood`,
`docs/kagami/9.0-overhaul.md` §3.5, `docs/kagami/combat-animation-analysis.md`
matrix line 142.

Change only damage (keep timings, windows, ranges, arcs, lunge, poise, kb):

| Move | Old dmg | **New dmg** | Dur / active | Poise / kb / lunge |
|---|---|---|---|---|
| L1 | 14 | 14 | .28 / .080–.155 | 1 / 150 / 16 |
| L2 | 17 | 17 | .30 / .080–.150 | 1 / 170 / 18 |
| L3 | 28 | 28 | .42 / .105–.200 | 3 / 250 / 28 |
| Heavy | 68 | **40** | .52 / .19–.30 | 3 / 310 / 22 |
| Cleave (Ω) | 80 | **52** (repeat ×0.80 → 41.6 → rounds 42) | .56 / .16–.28 | 4 / 210 / 8 |
| Dash attack | 60 | **34** | .34 / .05–.15 | 3 / 270 / 34 |

Resulting sustained DPS (katana, no boons):
- Light chain cancelled at act1: contacts at .08 / .235 / .410, cycle .505 s
  for 59 dmg → **117 DPS**.
- Heavy mashed: 40 / .52 → **77 DPS**; chained L1→heavy: (14+40) / .675 → 80.
- Cleave Ω held: 52 first + 42 per .42 s repeat while Magick lasts → burst
  52/42/42 over ~1.3 s ≈ 105 DPS, then Magick-gated; cleave poise 4 vs light 1.
- Dash-strike: 34 per dash cycle (dash .15 + atk) ≈ 70–100 DPS, repositioning
  + 3 poise.
- Boss (light ×0.875 before crit/boons): lights ≈ 102 DPS vs heavy 77 DPS,
  heavy/cleave/dash deal full poise ×5 (cleave ≈ 4×5=20 poise per hit vs light
  1×2.5=2.5) → light for damage, heavy/cleave for BREAK.

Enemy TTK (base HP, region 0): chochin 18 → L1+L2 (31); sumi 20 → L1+L2 or dash
34; koi 26 → L1+L2; nekomata 34 → L1+L2+L3 (59) or dash+L1; kasa 46 with shield
→ heavy (breaks shield, 40 dmg, stun .8 s) then L1; tengu 52 → L1+L2+L3 (59) or
heavy+L1 (54); oni 118 → L1+L2+L3 ×2 (118 exact) or heavy ×3 (120) plus poise
breaks at 12. Elite ×1.6 HP unchanged. No trash mob dies to one unboosted heavy.

**Tests / mirrors to update:**
- `attack economy, weapon identities and cleave repeat cadence`
  (`kagami_tests.blood:772-913`): `hv.dmg == 40.0`, `cl.dmg == 52.0`,
  `da.dmg == 34.0`; keep `da.dmg < hv.dmg && hv.dmg < cl.dmg`; cleave drop
  assertions `drop == 52.0` (first) and `drop == 42.0` (repeats, both 2nd/3rd).
  Verify cadence windows still hold (`t_second - t_first` between .43 and .53
  with hitstop).
- Grep the whole test file for `68.0`, `80.0`, `64.0`, `60.0` in damage
  contexts; update only attack-damage assertions (energy/timings untouched).
- `scripts/kagami-core-check.mjs`: no damage assertions known; re-run.
- QA: the combat checks only assert hits/first-hit, not exact numbers, but the
  "standing still can kill the keeper" test depends on enemy damage only — fine.
- Update `9.0-overhaul.md` §3.5 and §3.4/table numbers (attack rows) and the
  comparative matrix row "Feedback" only if wording mentions values; update
  `redesign-9.0.md` with a new §2k round note.
- Also update `docs/kagami/hades-combat-prompt.md` only if you find a mistake
  here (otherwise leave it as the spec).

**Risks:** Boss fights get slightly longer (heavy was doing 68 unarmored; at 40
boss TTK rises ~40 % if the player only presses heavy). That is the intended
fix — light chain on bosses is already 102 DPS. If full-run test relies on
heavy damage to kill Oni in a fixed number of steps, update its loop bound.

### R11-6 — Yokai tell & strike audio (D6)

**Files:** `apps/kagami/js/core.js` (`Audio.sfx` switch ~line 585-627),
`apps/kagami/js/host.js` (`handleEvents` 755-797, `resetFxTracking` 340-344,
`prevEnemyState` state).

1. `host.js`: add `prevEnemyState: new Int8Array(32)` in host init, clear it in
   `resetFxTracking()` (fill with -1). In `handleEvents(snap, dt)` (or right
   after it in `tickRun`), loop `snap.enemies`: for each `e`,
   `prev = host.prevEnemyState[e.idx]`, `cur = e.state`;
   - `cur === 2 && prev !== 2` → `audio.sfx('etell_' + e.kind)`;
   - `cur === 3 && prev === 2` → `audio.sfx('eswing_' + e.kind)`;
   - store `cur`; for slots not present set `-1` (loop 32 each tick).
   Remove the generic `if (ev & EV.ENEMY_TELL) audio.sfx('warn')` line
   (`host.js:772`) — `EV_ENEMY_TELL` remains for QA/state only.
2. `core.js Audio.sfx`: add these cases (volumes relative to existing 'warn'
   vol .09 and 'swing' vol .2; keep all under ~0.16 so they sit under player
   swings):
   - `etell_0` (sumi/slash): `tone({ freq: 420, to: 330, dur: 0.07, type: 'square', vol: 0.06 })`
   - `etell_1` (chochin/ember): `tone({ freq: 520, to: 760, dur: 0.12, type: 'triangle', vol: 0.07 })`
   - `etell_2` (kasa/charge): `noise({ dur: 0.16, vol: 0.07, freq: 260, sweepTo: 720, q: 1.4 })`
   - `etell_3` (koi/ink): `tone({ freq: 600, to: 860, dur: 0.12, type: 'sine', vol: 0.07 })`
   - `etell_4` (oni/slam): `tone({ freq: 96, to: 58, dur: 0.22, type: 'sawtooth', vol: 0.13 })`
   - `etell_5` (bakeneko/pounce): `tone({ freq: 700, to: 980, dur: 0.08, type: 'triangle', vol: 0.06 })`
   - `etell_6` (tengu/gale): `noise({ dur: 0.14, vol: 0.08, freq: 900, sweepTo: 1800, q: 1.8 })`
   - `eswing_0`: `noise({ dur: 0.10, vol: 0.14, freq: 1700, sweepTo: 500, q: 1.6 })` + `tone({ freq: 300, to: 180, dur: 0.06, type: 'triangle', vol: 0.05 })`
   - `eswing_1`, `eswing_3`, `eswing_6` (ranged launch): `tone({ freq: 460, to: 220, dur: 0.09, type: 'triangle', vol: 0.10 })` + `noise({ dur: 0.07, vol: 0.08, freq: 1600, sweepTo: 600, q: 1.6 })`
   - `eswing_2` (kasa charge): `noise({ dur: 0.20, vol: 0.13, freq: 300, sweepTo: 1500, q: 1.2 })`
   - `eswing_4` (oni slam): `tone({ freq: 74, to: 38, dur: 0.26, type: 'sine', vol: 0.18 })` + `noise({ dur: 0.18, vol: 0.14, freq: 500, sweepTo: 120, q: 0.8 })`
   - `eswing_5` (neko pounce): `noise({ dur: 0.09, vol: 0.12, freq: 1200, sweepTo: 2400, q: 1.8 })`
   Each new case can reuse the pitch-jitter idiom (`R = 0.94 + Math.random()*0.12`).
3. Tell trim: add one pitch-jitter and shorten `warn` usage to gate-only:
   `EV_WAVE_START` keeps `warn` but lower its volume in `core.js:604` from
   .09 to .05 so wave-start doesn't read as an enemy tell; `EV_STUN` keeps
   `warn` (line 788) or switches to `block`.
4. **QA:** add a check that when an enemy transitions to strike,
   `window.__game.audio.lastSfx` (expose `host.audio` / confirm it's reachable —
   `core.js` Audio instance is on host) matches `/^eswing_[0-6]$/`; and during
   wind-up matches `/^etell_[0-6]$/`. Test via stepping a fresh arena until the
   first enemy reaches `state === 2`. Also assert generic `warn` is not the
   last sfx during a yokai wind-up.
5. **Risks:** overlapping tells from 2 melee + 1 ranged at once — keep volumes
   low; if too busy, drop the 3rd simultaneous sound via a 60 ms min-gap
   (`host.lastTellSfxT`).

### R11-7 — Encounter density and staged spawning (D8)

**Files:** `apps/kagami/blood/src/util.blood` (`wave_len`, `wave_entry`),
`apps/kagami/blood/src/enemies.blood` (`spawn_wave`, token gate),
`apps/kagami/blood/src/world.blood` (`update_arena_flow`),
`kagami_tests.blood`, `scripts/kagami-core-check.mjs` (thresholds),
`docs/kagami/9.0-overhaul.md` §3.2.

1. **Wave tables** — 5 / 6 / 6 = 17 kills per chamber (was 25–27). Keep each
   region's roster identity and elite count roughly intact, and keep shrine
   free of koi(3)/tengu(6):
   ```
   shrine:
    W1 (5): [1, 0, 0, 1, 5]                 chochin, sumi, sumi, chochin, nekomata
    W2 (6): [0x102, 1, 0, 0, 5, 0x105]      kasa*, chochin, sumi, sumi, nekomata, nekomata*
    W3 (6): [4, 0x102, 0x104, 5, 0, 1]      oni, kasa*, oni*, nekomata, sumi, chochin
   bamboo:
    W1 (5): [3, 3, 2, 0, 6]                 koi, koi, kasa, sumi, tengu
    W2 (6): [0, 0, 0, 3, 0x101, 4]          sumi×3, koi, chochin*, oni
    W3 (6): [0x104, 6, 3, 3, 5, 2]          oni*, tengu, koi, koi, nekomata, kasa
   sanctum:
    W1 (5): [3, 0x103, 2, 4, 0]             koi, koi*, kasa, oni, sumi
    W2 (6): [0x104, 1, 1, 2, 3, 6]          oni*, chochin, chochin, kasa, koi, tengu
    W3 (6): [4, 0x104, 3, 3, 5, 6]          oni, oni*, koi, koi, nekomata, tengu
   ```
   `wave_len` returns 5 / 6 / 6 for all regions (shrine W1 5, W2 6, W3 6; same
   bamboo; same sanctum). Wave 0 has 5 enemies so the existing `>= 5` checks in
   `kagami-core-check.mjs` and `kagami-qa.mjs` keep passing.
2. **Ring spawn** in `spawn_wave` (replace the random 90..550 / 135..310 loop):
   - For each entry `i` of `len`: `ang = rng_range(mut w, 0.0, TAU) + i * TAU / len`
     (even spread with a random rotation), `rad = rng_range(mut w, 112.0, 148.0)`;
     `sx = clamp_floor_x(p.x + cos(ang) * rad, r0)`, `sy = clamp_floor_y(p.y + sin(ang) * rad, r0)`.
   - If `dist(sx, sy, p.x, p.y) < 84.0` (corner clamp pulled it in), push the
     point out radially from the player to 84 px and re-clamp once.
   - Two relaxation passes against already-placed enemies of this wave: if
     `dist < 34.0`, move the new point away by the overlap along the
     center-to-center vector. This guarantees a ring around the Keeper instead
     of a corner clump or an on-top spawn.
3. **Token gate** (`enemies.blood:78`): change `count_alive_enemies(w) >= 5` to
   `>= 6` so 5-enemy rooms are pure 1-melee + 1-ranged duels until the wave
   thins; 2 melee only when 6 are alive (the 6-enemy waves).
4. **Wave gaps** (`world.blood:41-60`): next-wave threshold 0.5 → **0.55 s**;
   final clear threshold 0.35 → **0.55 s** (pairs with R11-8's last-kill beat).
5. **Tests:** rewrite `shrine waves avoid koi and tengu`
   (`kagami_tests.blood:1196-1220`) for the new lengths/entries; keep
   `entry_kind` / `is_elite_entry` assertions meaningful (e.g. W1 first is
   chochin; W2 first is elite kasa; W3 first is oni and holds an elite oni;
   no kind 3 or 6 anywhere in region 0). Add a test `ring spawn keeps wave off
   the player and spread`: call `spawn_wave` on a fresh arena and assert every
   spawned enemy is 80..170 px from the player and every pair is ≥ 24 px apart
   (relaxation passes guarantee 34 target; account for floor clamps at corners
   by using ≥ 20 px).
   Check other tests that hard-code wave indices or counts (e.g. full-run test,
   `gates, draft, shop` uses debug kills, QA `clearRoom` loops 90-step waits —
   a 17-kill room still clears via debug killAll).
6. **Risks:** QA/core-check "wave 0 spawns enemies >= 5" holds at exactly 5.
   QA "standing still in a wave can kill the keeper" may need more steps now
   that fewer enemies attack simultaneously; increase its max steps (it uses
   `until(..., max)`) rather than changing numbers back. Magic refill on wave
   clear is unchanged.

### R11-8 — Last-kill, room-clear and boss-slain beats; richer death card (D10)

**Files:** `apps/kagami/blood/src/damage.blood` (`kill_enemy`),
`apps/kagami/blood/src/progress.blood` (`settle_arena_clear` untouched),
`apps/kagami/js/content.js` (`TEXT_WORDS`), `apps/kagami/js/render.js`
(`drawRun`, `drawDead`), docs §5 text ids.

1. **Last-kill beat** in `damage.blood kill_enemy` (lines 60-86): after
   `w.enemies[idx] = e` (active 0), detect:
   ```
   let last = w.scene == SCENE_ARENA && w.wave + 1 >= w.wave_count && count_alive_enemies(w) == 0
   ```
   When `last`: override the normal kill feedback with
   `hitstop = max(hitstop, 0.085)`, `slowmo = max(slowmo, 0.32)`,
   `zoom = max(zoom, 0.20)`, `shake = max(shake, 0.6)`, and spawn
   `spawn_text(mut w, TX_CALLOUT, w.player.x, w.player.y - 90.0, TXT_CLEAR, 2.0, 0.9)`
   with new `TXT_CLEAR = 11.0` (content.js `TEXT_WORDS[11] = 'CLEAR'`, render
   `drawTexts` kind 3/5 already looks up TEXT_WORDS; update docs §5 text ids).
   Add `fx_ring(mut w, FX_GOLD_RING, e.x, e.y, 74.0, 2.0, 0.34)`.
2. **Boss slain stamp** in `render.js drawRun`: when `h.kind === 1 && b && b.present && b.state === 6` (BS_DEAD, the 1.0 s death anim), after `vfx.drawOver`/before HUD draw letterbox bars:
   `ctx.fillStyle='rgba(4,6,14,0.82)'` rect `(0, 92, W, 18)` and `(0, H-60, W, 18)`
   (slide in with `easeOutCubic(min(1, b.stateT / 0.12))` horizontal inset from 40 px to 0)
   and centered gold display text `SLAIN` at `(W/2, 76)` scale 3 with ink outline
   `#070a14`, alpha ramping in over `b.stateT ∈ [0.05, 0.18]`, plus a small
   `BOSSES[region].name` line under it (size 1, `#ffe9a8`), both inside the bars
   at y 84/96. Hide once `runScene !== RUN_SCENE.BOSS`. Skip under `host.cleanShot`.
3. **Death card** (`render.js drawDead`, lines 1547-1560): keep title/pay; add
   a stats row `FOES {h.kills}  ·  TIME {fmtTime(h.runTime)}  ·  STAGE {depth}/6`
   at `py + 92` (size 1, `UI.steel3`) and move the two button lines to
   +118/+134; increase panel height 168 → 180 and recenter (`py = 90`). Reads
   `snap.header.kills` / `snap.header.runTime` which already exist.
4. **Doc:** §5 text ids add `11 CLEAR`.
5. **Tests:** Blood test `last arena kill triggers clear beat and callout`:
   set up arena with `wave = wave_count - 1`, one enemy left, kill it with
   `damage_enemy(..., 9999, DF_HEAVY)`, assert `w.slowmo >= 0.3`,
   `w.hitstop >= 0.08`, and a text slot with `kind == 5 && value == 11.0`
   exists. Also assert non-last kills inside a wave do not set slowmo.
6. **QA/screens:** add screenshots `kagami-9.0-room-clear.png` (text visible),
   `kagami-9.0-boss-slain.png` (existing boss-clear sequence, capture at
   `b.state === 6 && b.stateT < 0.6`), and death card re-shot. Assert in QA
   that `snap.boss.state === 6` occurs before gates open for stage 1. If QA's
   `clearRoom` or "boss death opens gates" waits on `until(... 90)` steps,
   extend max steps to 150 because of the slow-mo beat.
7. **Risks:** slow-mo `.32` + host 0.45× makes the 0.55 s clear delay feel like
   0.25 s of slow motion then normal; total delay ≈ 0.55 s game time + ~0.15 s
   real extra. Fine. Ensure `EV_ROOM_CLEAR` timing unchanged (fires at settle).

### R11-9 — Dash: base 2 charges (D9)

**Files:** `apps/kagami/blood/src/types.blood:732`, `util.blood:103-105`,
`docs/kagami/9.0-overhaul.md` §3.5, `docs/kagami/combat-animation-analysis.md`
matrix row Dash.

1. `types.blood:732`: `dash_charges: 2, dash_max: 2`.
2. `util.blood dash_max_of`: `2 + (if skill_lv(w, SK_WIND_STEP) >= 1 { 1 } else { 0 })`
   → 2 base, 3 with Wind Step (still capped by existing logic in
   `player.blood:470-487`).
3. Keep recharge 0.42 s per charge, i-frames 0.15 s, speed 930 → decay 0.58.
4. Docs: replace "2 charges (base 1 + wind-step)" with "2 charges base
   (+1 from Wind Step), .42 s recharge each".
5. **Tests:** `movement, dash i-frames...` (`kagami_tests.blood:295`) asserts
   `dash_charges == 0` after one dash → now `1`; also `dash cancels freely`
   and `sprint` tests — check any exact charge counts. The Wind Step test at
   lines ~850 sets `dash_max = 2` manually — update to 3 or rewrite against
   `dash_max_of`. Add a new assertion in the movement test: two consecutive
   dashes are possible back-to-back and the third is gated until recharge.
6. **Risks:** QA HUD dash pips now draw 2 by default (loop already uses
   `p.dashMax`), fine. Perfect-dodge/charge tests may need an extra tick.

### R11-10 — Two-stage wind-up / strike pose staging with existing sheets (D7 partial)

**Files:** `apps/kagami/js/sheetrig.js` (`pick` for mobs lines 274-309 and
bosses 311-344). No Blood changes.

1. **Yōkai `windup`:** currently static `f: 0` for the whole tell. Use the
   `pose.stateT / pose.stateDur` already returned by `enemyPose` (`render.js:813`):
   - `u = stateT / max(.01, stateDur)`; if `u < 0.32` draw the mob's `idle`
     strip (looping, `loopFrame(idle, time*1.530)` slow) — a settle/breath;
     else draw `attack` frame 0. This gives a 2-key anticipation (settle →
     coil) instead of a 0.4–1.0 s freeze on frame 0. The coil offsets/gleam in
     `enemyPose` (`render.js:783-788`) only begin ramping at `easeOutCubic(u)`
     from 0; retime them in `render.js` to stay near 0 until `u = 0.32` then
     ramp `(u - 0.32) / 0.68` so pose and strip agree.
2. **Yōkai `strike`:** sweep `attack` frames `1..n-1` over the first 62 % of
   `stateDur`, then hold the last frame for the remaining 38 % (contact hold):
   `const u = clamp01(pose.stateT / Math.max(.01, pose.stateDur)); const f = u < 0.62 ? progressFrame(at, u / 0.62 * dur, dur, 1) : at.frames - 1;`
   (equivalently pass a scaled t to `progressFrame(at, min(t, dur*0.62), dur, 1)`).
3. **Boss `tell` / `strike`:** same rule with `0.30` settle threshold for tell
   (bosses are bigger, hold frame 0 longer) and `0.70` sweep window for strike.
4. **Hina:** tighten the contact hold — contact frame stays through `a1 +
   0.38*(dur - a1)` then guard frame 3 (was 0.62; see `sheetrig.js:250-251`).
   Move `atkMotion`'s hold release in `render.js:697-703` from `r > 0.45` to
   `r > 0.38` to match. On the contact frame (`atk_t` crosses `a0`), existing
   `drawPlayerActor` speed lines fire — leave them.
5. **QA/screens:** re-shoot the existing cleave/telegraph/boss shots; add two
   mid-windup captures at `u≈0.2` and `u≈0.8` for a charging Oni
   (`qa-shots/kagami-9.0-windup-stages.png` is optional; the demo video shows
   it). No new Blood tests needed; visual verification only.
6. **Risks:** `pick` receives `pose.time/stateT/stateDur` only through
   `enemyPose`/`bossPose`; verify `bossPose` returns `stateT/stateDur` (yes,
   `render.js:861`) and that `sheetrig` mobs' `idle` strip exists for every
   `set`/`eliteSet` (it does — `shOf(set,'idle')`).
7. Also fix in the same pass: `drawPlayerActor` afterimages pass `form: 0`
   (`render.js:895, 931, 939`) — pass `form: p.form | 0` so pose data is
   truthful (silhouettes are tinted via `silhouette` anyway).

### Round 11 acceptance checklist

- `bash apps/kagami/blood/build.sh` with the overridden `BLOOD_CC`/`BLOOD_WASM_LD`:
  blood test ≥ 31/31, check ok, lint 0 findings, wasm zero imports, `k_version()==900`.
- `node scripts/kagami-core-check.mjs` green (29/29 or more with the new event
  split check).
- `node scripts/kagami-qa.mjs` green, 0 console errors, 0 warnings, new checks
  for enemy facing/velocity, tell audio, telegraph==hitbox, clear beat.
- Zoomed 1280×720 screenshots reviewed before claiming done: `enemy-facing`,
  `telegraph-matches`, `room-clear`, `boss-slain`, plus refreshed `frame-combat`,
  `frame-cleave`, `frame-boss-widow`, death card.
- Demo re-recorded (`node apps/kagami/dev/demo-video.mjs qa-shots/demo-r11` then
  replace `qa-shots/kagami-9.0-demo.mp4` + poster) — verify by eye: yokai face
  the player, no hit lands outside a ground shape, a room takes ~40 % fewer
  kills, and the bot's light chain (not only heavy) is visible.
- Docs updated: `9.0-overhaul.md` §3.2 wave table, §3.5 numbers (attack table,
  dash charges, telegraph widths), §4/§5 header[41] eventsHi + text id 11;
  `redesign-9.0.md` new `## 2k. Round 11 — Trust & Tempo` with verification
  and the new screenshots/video paths; `combat-animation-analysis.md` matrix
  rows updated (Light attack damage line, Dash charges, Enemy design).

---

## 4. Round 12/13 specs (condensed, still concrete)

### R12-1 — Snapshot exposes `atkAct0/atkAct1`; delete duplicated frame tables (D12)

- `world.blood write_snapshot` PLAYER block: `out[po + 61] = p.atk_act0`
  (new field on Player, set in `start_attack_kind`/cleave upgrade/repeat from
  `def.act0`) and `out[po + 62] = p.atk_act1`; zero them when attack ends.
  Offsets 61–62 were reserved zero (`9.0-overhaul.md` §5); update §5 to
  `61 atkAct0 62 atkAct1 63 zero`.
- `bridge.js` player parse: `atkAct0: f[p0+61], atkAct1: f[p0+62]`.
- `render.js`: delete `HINA_ATK` (671-678); `atkMotion(kind, t, dur, ax, ay, face, a0, a1)` uses `p.atkAct0/p.atkAct1`;
  `playerPose` passes them in the returned pose (`act0, act1`); `drawPlayerActor`
  speed lines read `p.atkAct0/atkAct1` (lines 907-908).
- `sheetrig.js`: delete `PH` table (line 242); use `pose.act0 ?? 0.08`,
  `pose.act1 ?? 0.155`, `pose.dur || ...`.
- Tests: Blood test asserts `out[128+61] == 0.08` and `out[128+62] == 0.155`
  during L1; QA checks the same live; `core-check` add a field check.
- Risk: zero.

### R12-2 — Per-weapon frame data (weapons become movesets, not multipliers)

**Files:** `util.blood` (`atk_def` → `atk_def_w(w, kind)` taking `w.weapon`;
update the 5 call sites in `player.blood:52, 627, 681, 725, 793`, and tests
that call `atk_def(...)`), `player.blood` (cleave threshold), `kagami_tests`,
`9.0-overhaul.md` §3.5, `content.js WEAPONS` copy.

Base rows = R11-5 numbers. Weapon overrides (katana = base):

| Row | Katana | Tessen (fan) | Odachi |
|---|---|---|---|
| dmg mul | 1.0 | 0.94 | 1.20 |
| move mul | 1.0 | 1.12 | 0.88 |
| L1 dur / act | .28 / .080–.155 | **.24 / .060–.120** | **.34 / .110–.200** |
| L1 range / arc / lunge | 68 / 1.6 / 16 | 64 / 1.9 / 14 | 78 / 1.7 / 18 |
| L2 | .30 / .080–.150 / 70 / 1.65 / 18 | **.26 / .060–.120 / 66 / 2.0 / 16**, reverse sweep | **.36 / .110–.200 / 82 / 1.8 / 20** |
| L3 | .42 / .105–.200 / 86 / 2.15 / 28 | **.34 / .085–.160 / 84 / 2.8 (full spin) / 22** | **.50 / .140–.260 / 106 / 2.5 / 34** |
| Heavy | .52 / .19–.30 / 92 / 2.3 / 40 / lunge 22 | .46 / .16–.25 / 86 / 2.4 / 34: fires a fan-wave projectile (existing `PK_BLADE` sprite, speed 380, dmg 14, pierce 2, life .5) while the melee still hits in close range | .62 / .24–.38 / 108 / 2.5 / 52 / lunge 18 |
| Cleave | .56 / .16–.28 / 110 / 2.35 / 52 | .52 / .14–.26 / 104 / 2.5 / 46 (repeat .42 s) | .66 / .20–.34 / 124 / 2.45 / 66 (repeat .48 s, repeat dmg ×.80) |
| Dash-atk | .34 / .05–.15 / 102 / 2.45 / 34 | .30 / .04–.13 / 96 / 2.5 / 30 | .40 / .07–.18 / 112 / 2.4 / 42 |
| Cleave upgrade | .15 s | .13 s | .12 s |
| Cast cd mul | 1.0 | .90 | 1.0 |

Keep existing bonus identities (fan light slow .8 s, L3 dash refund, poise
muls). Note odachi cleave repeat cadence needs `cleave_repeat_t` set from a
per-weapon function `cleave_cadence(w)` — update `start_attack_kind`
(`player.blood:101`) and the repeat reset (`player.blood:666, 713`) instead of
the literal 0.42. Update tests to construct `World` with each `weapon` and
assert the table rows (`test_world_gates` helper already exists). Update
`drawPlayerActor`/`atkMotion` scale multipliers by weapon via `p.weapon`
(e.g. odachi pull/push ×1.25, fan ×0.8). `content.js WEAPONS` descriptions
updated. New QA check: start each weapon via debug/hub and assert `atkDur`
differs (fan L1 < katana < odachi). Still existing sheets — real weapon art is
R13.

### R12-3 — Ω boons (ids 41–43) + verb rank-ups

- `types.blood` `SK_MAX` already 48; snapshot levels 41–47 are reserved zero
  (`9.0-overhaul.md` §5). Add verb boons ids 41/42/43 (KIKU/MIRROR/WIDOW)
  granted as rank-1 passives that rewrite the Ω Special (cleave) spend:
  - 41 **TEMPEST SPIN** (KIKU): Ω Special (and each Ω repeat) leaves a petal
    ring: `area_hit_targets` r 56, 10 dmg, poise 1, kb 120 using `DF_SKILL`, plus
    `FX_PETAL_NOVA` a 40, dur .3.
  - 42 **MIRROR SPIN** (MIRROR): Ω Special start fires 4 `PK_MIRROR_BLADE` at
    ±0.37/±0.74 rad relative to aim, 12 dmg, pierce 2, life .5, speed 500.
  - 43 **BELL SPIN** (WIDOW): Ω Special first swing + repeat deals poise 6
    (instead of 4) and spawns a `FX_BELL_TOLL` r 48 at your feet (no extra dmg).
  Draft pool: only offered once the player owns at least one verb boon or from
  stage 2 onward (pref 0 third slot / pref 1 second slot); rank-up shop/shop
  mystery can grant them; `k_action` and `skill_lv` work unchanged because
  `levels` is already 48 long. Also make the 9 existing verb boons rank 1–3:
  rank 2/3 scale their numbers linearly (e.g. PETAL EDGE shard 7/10/13 dmg and
  pierce 1/1/2; MIRROR EDGE wave 12/16/20 dmg; BELL EDGE AoE 14/18/22). Add
  `kagami_tests`: each new boon changes Omega output (damage or projectile
  count / poise) and rank-up increases values. Update `content.js SKILLS`,
  9.0-overhaul §3.4 table with 41–43 and rank scaling, and draft hints. Keep
  UI: `render.js drawHud` art slots only show `id < 32` active arts (unchanged);
  verb boons appear in pause BUILD via `host.js buildSummary` (already loops
  all SKILLS passives, `host.js:889-890`). QA: grant 41–43 by debug and cast
  Ω; assert no errors and visible new FX slot.

### R12-4 — Enemy spacing/pack polish + boss pacing sweep

- Ring distance by kind: ranged stand-off already 110–250; melee `want`
  (68/100/132/165) plus pack limit: max 3 melee circling at once; further
  yokai hold 130 px and strafe slower (0.18 instead of 0.30).
- Boss "intermission breathing": after each boss recover ends, add a 0.25 s
  idle pause with a visible breath pose before the next tell so players can
  read the arena. Tests: boss state durations assertions updated if any.

### R13-1 — New art (the real ceiling): hand-keyed approach to Hades animation

**Explicitly needs new sprite/keyframe art; do not smuggle into a code round.**
- Target: Hina 3 weapons × (idle 4, run 6, light1/2/3 6–8 each, heavy 7,
  cleave 6, dash 4, dashatk 6, cast 4, parry 3, hurt 2, death 6) — 8-direction
  is overkill; 4-direction (down/up/side) with horizontal flip is enough for
  this top-down-ish plane. Frame anatomy per attack: 2 anticipation (settle,
  coil), 1 smear/overshoot, 1 contact (held by hitstop), 2 follow-through,
  1–2 recovery-to-guard. Cell 96×96 at 0.75 scale (≈ 55 px character), 1 px
  outline, same palette ramp as `miko_*`.
- Pipeline: generate/block poses with RD Flow 64 (`scripts/kagami-rdflow-art.py`
  pattern, non-commercial weights are fine for this hobby project) → hand-fix
  in Aseprite/Piskel → export strips → add to `sengoku-manifest.js` or a new
  `art/hina-keyframes.js` with the same `{cw,ch,frames,fps,bx,fy}` schema →
  `sheetrig.pick` plays them using `pose.act0/act1/dur` (from R12-1) → QA
  `sheetrig`/`rig-sweep` style checks + 4 screenshot angles per move.
- Acceptance: each of the 18 attack strips contains ≥ 3 distinct silhouette
  poses between wind-up and guard (currently 2), and wind-up visibly moves.

### R13-2 — Per-move enemy/boss strips

Same process for 7 yokai (one distinct attack strip each — already exist at 3
frames; extend to 5–6) and one extra move-specific strip per boss for the
moves that share `attack_a/attack_b` today (`sheetrig.js BOSS_MOVES` maps
Widow's 6 moves to one `attack` strip). Flagged: new art.

---

## 5. MASTER PROMPT (copy-paste into a coding agent)

```
You are working alone in the KAGAMI repo worktree at /Users/ruivo/.t3/worktrees/repo/kagami-overhaul
(branch kagami/9.0; create your own branch e.g. kagami/9.0-r11 if asked to isolate).
This is a non-commercial hobby project.

TASK: Deliver "Round 11 — Trust & Tempo" for KAGAMI 9.0 combat, exactly as specified in
docs/kagami/hades-combat-prompt.md §3 (items R11-1 through R11-10). Read that file's §1 (diagnosis),
§3 (all specs), and §5 checklist before editing anything. Also read docs/kagami/9.0-overhaul.md
§3.2, §3.5, §5 (wave tables, authoritative combat numbers, snapshot layout) and
docs/kagami/redesign-9.0.md §2h–2j for style of changes.

WHY: playtesters say combat still feels spammy, unfair (hits land outside telegraphs), enemies
slide/moonwalk, yokai attacks are silent, rooms are mosh pits, and heavy attacks one-shot every mob so
the light chain is pointless. Fix those root causes — do NOT add more particles, more flash, more
enemies, or new verbs.

DO, in this order (each item lists files, exact numbers and tests in §3):
1. R11-1 Enemy facing/velocity truth (enemies.blood chase writes vx/vy/aim/face; world.blood ENEMIES
   offsets 4/5 export e.vx/e.vy; render.js enemyPose uses e.face/e.vx for chase).
2. R11-2 Telegraphs equal hitboxes (sumi cone 80.0 / 0.51; kasa lane half-width 33.0; nekomata 30.0;
   ranged lanes pr + PLAYER_R; shared helper constants; audit boss telegraphs vs hit tests and only
   fix mismatches using shared constants).
3. R11-3 Enemy telegraph t follows the owner's wind-up (including 0.40x flinch slowdown) and is cleared
   on transition to ES_STRIKE; update_telegraphs only ages owner==1 (boss) telegraphs.
4. R11-4 Event bit split: world.blood out[32] = events & 0xFFFFFF, out[41] = events >> 24; bridge.js
   recombines; update docs §5 (header[41] eventsHi).
5. R11-5 Combat economy: atk_def dmg L1 14, L2 17, L3 28, Heavy 68->40, Cleave 80->52, Dash-atk 60->34;
   update tests (cleave drops 52 / 42), docs §3.5 and the comparison matrix.
6. R11-6 Yokai tell/strike audio: host diffs enemy state (prevEnemyState) to play etell_<kind> on windup
   and eswing_<kind> on strike; add the 14 synth cases in core.js Audio.sfx per §3; remove generic
   'warn' for yokai tells; lower wave-start 'warn' vol.
7. R11-7 Encounter density: wave_len/wave_entry become the 5/6/6 tables in §3 (17 kills per chamber,
   shrine stays free of koi/tengu); spawn_wave places enemies on an 112..148 px ring around the player
   with 34 px separation relaxation; token melee limit 2 only at >= 6 alive; wave gaps 0.55 s / 0.55 s;
   update the shrine-wave test and add the ring-spawn test.
8. R11-8 Clear/victory beats: last arena kill -> hitstop .085, slowmo .32, zoom .20, TEXT id 11 CLEAR
   callout + gold ring (content.js TEXT_WORDS[11]='CLEAR'); boss-slain letterbox "SLAIN" stamp in
   render.js drawRun while boss.state===6; death card adds FOES/TIME/STAGE row (panel height 180).
9. R11-9 Dash base 2 charges (types.blood:732 + util.blood dash_max_of 2 + wind-step; update tests/docs).
10. R11-10 Two-stage wind-up/strike staging in sheetrig.js using pose.stateT/stateDur (yokai windup:
    idle strip until u=0.32 then attack frame 0; strike sweeps frames 1..n-1 over 62% then holds;
    boss tell 0.30 / strike 0.70; Hina contact hold 0.38); retime enemyPose coil/gleam to match;
    pass form to afterimages.

HARD CONSTRAINTS:
- Work only in this worktree. Do not touch files outside apps/kagami, scripts/kagami-*, qa-shots,
  docs/kagami. Do not edit docs/kagami/hades-combat-prompt.md except to fix a verified factual error.
- Do NOT reorder snapshot sections or change OUT_FLOATS = 3584, section bases, or stride sizes.
  Only use reserved fields named in §3: header[41] (eventsHi), text id 11, player[61..63] reserved
  for a later round (leave zero this round). Do not add new k_action/k_tick ABI entries.
- Build with exactly:
  BLOOD_CC=/opt/homebrew/opt/llvm/bin/clang BLOOD_WASM_LD=/opt/homebrew/bin/wasm-ld bash apps/kagami/blood/build.sh
  (this must pass blood test, check, lint, and rebuild apps/kagami/kagami.wasm with zero imports,
  k_version()==900).
- Keep `node scripts/kagami-core-check.mjs` and `node scripts/kagami-qa.mjs` green with 0 console
  errors and 0 warnings. Update their assertions where §3 says the old value is intentionally
  changing (e.g. ranged lane width pr+10, wave sizes >=5 still hold, dash charge counts). Do not
  weaken checks to "> 0" where an exact contract assertion exists.
- Update docs as you go: docs/kagami/9.0-overhaul.md (§3.2 wave table, §3.5 numbers/telegraphs/dash,
  §5 header 41 + text id 11), docs/kagami/combat-animation-analysis.md matrix rows affected, and add
  `## 2k. Round 11 — Trust & Tempo` to docs/kagami/redesign-9.0.md with Blood test count, core-check,
  QA count, screenshots and demo path.
- Verify visually, not just by tests: capture/read the QA screenshots named in §3 (enemy-facing,
  telegraph-matches, room-clear, boss-slain, plus refreshed combat/cleave/boss/death shots) and look at
  them; then re-record the demo:
  node apps/kagami/dev/demo-video.mjs /tmp/kagami-r11-demo
  copy the resulting video/poster into qa-shots/kagami-9.0-demo.mp4 and
  qa-shots/kagami-9.0-demo-poster.png (only after confirming it plays and shows the fixed behaviour).
- Commit only your own files with a clear message; do not amend or rebase other people's work.
- If a spec item conflicts with reality in the code, follow the evidence, write down the deviation
  and the reason in your final report, and keep tests/docs truthful.

DONE MEANS:
- blood test all green (list count), check + lint clean, wasm rebuilt and zero-import.
- core-check green (list count), QA green (list count) with 0 errors / 0 warnings.
- All §3 tests added and passing; docs updated; demo re-recorded and inspected.
- Final report: branch, commit SHA, files changed, test counts, screenshot/video paths, any deviations
  or follow-ups (especially anything that needs new sprite art for R13).
```

---

## 6. Quick verification snippets (for the executor)

- Blood test count before round 11: **26/26**; core-check: **29/29**; QA: **73/73**.
- After R11 the minimum expected Blood tests: 26 + R11-1 facing + R11-2 hitbox +
  R11-3 flinch/tell + R11-4 event split + R11-8 clear beat = **31** (plus any
  extra split tests you add). Update the count in `redesign-9.0.md`.
- Mirror map for numbers that exist in more than one place today:
  - Attack windows/durations: `util.blood atk_def` ↔ `render.js HINA_ATK` ↔
    `sheetrig.js PH` ↔ `9.0-overhaul.md` §3.5. (R12-1 collapses the JS mirrors;
    until then keep them equal.)
  - Telegraph sizes: `enemies.blood spawn_telegraph` ↔ `enemies.blood` strike
    checks ↔ `kagami_tests.blood` geometry test ↔ `9.0-overhaul.md` §3.1/§3.5.
  - Wave tables: `util.blood wave_len/wave_entry` ↔ `9.0-overhaul.md` §3.2 ↔
    `kagami_tests.blood` shrine wave test.
  - Text ids: `content.js TEXT_WORDS` ↔ `9.0-overhaul.md` §5.
