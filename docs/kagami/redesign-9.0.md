# KAGAMI 9.0 "BLOOD MOON" — full-stack overhaul

*Response to the 7.9 holistic judge (5.8/10: "short vertical slice", split AI/Pen
art, low mastery ceiling, cutout-only animation) and the user's brief: port
the game to Blood, rebuild animation/art/VFX, go big on particles and skills,
and run an AI game-dev judge loop toward 9+/10.*

## 1. What changed

### Blood core (the whole run simulation is now Blood → WASM)
- `apps/kagami/blood/` is a Blood 0.0.25 package compiled to
  `apps/kagami/kagami.wasm` (~zero host imports). See `docs/kagami/9.0-overhaul.md`
  for the ABI and snapshot layout.
- Blood owns every rule of a run: 60 Hz movement, attack frame data (3-hit
  light chain, heavy, hold-cleave + repeat, dash / dash attack, parry + riposte,
  basic cast, form swap, Moonrise), auto-aim cones, 7 yokai with the
  attacker-token system and zero-drift locked telegraphs, 3 two-phase bosses
  with distinct move tables and poise/BREAK + light-chain armor, all 32 boons
  (15 actives / 17 passives / 3 duos), 3 weapons, 3-wave arenas, gates
  (boon/rest/shop/moon/event/spirit), draft, shop, events, gilt, death/revive
  and ending.
- JS (`bridge.js`, `host.js`, `render.js`) is a thin host: WASM boot, input
  routing, snapshot parsing, title/hub/meta/save, rendering, audio, a11y.

### New animation + art system
- `apps/kagami/js/rig.js`: one key-posed pixel rig for Hina, the Mirror Thief
  and all 7 yokai + 3 bosses. 8-way facing, clip per action, uneven holds,
  anticipation / drive / contact / follow-through / settle, secondary motion.
- `apps/kagami/js/vfx.js`: pooled particle + FX renderer, additive glow layers,
  hand-shaped crescent slashes, hot-core hit sparks, telegraph grammar,
  zones, projectiles and 26 core FX kinds, 20+ named bursts, 3000+ particle
  budget.
- `apps/kagami/js/art/backdrops.js`: painted 640×360 plates + live layers
  (drifting petals/leaves/motes, mist, light shafts, vignette, low-HP pulse);
  procedural fallbacks for `?noart`; a new moonlit Mirror Hall hub and
  restored-moon ending.
- `apps/kagami/js/art/ui.js` + `render.js`: rewritten HUD (petal pips, Bloom /
  Moonrise, style rank, boss HP + poise + phase, art slots with cooldowns,
  form chip, dash charges), draft cards with rarity/owner/rank, shop, event,
  pause BUILD sheet, route map with telegraph grammar, settings (volume,
  reduced motion), Mirror, confirm and 6-page dojo.

### New content / UX surface
- Gates branch: BOON/REST → active+passive BOON drafts → SHOP/MOON →
  EVENT/SPIRIT. Gilt economy. 32 boons with owners, rarity and duos.
- Volume control + OS reduced-motion lock. Save-at-stage-entry with
  CONTINUE on the title. Fresh title/hub/ending renders using the same plates.
- Dojo onboarding is skippable, player-paged and teaches the three telegraph
  colours; pause shows a full BUILD sheet (arts with effective cooldowns,
  passives with descriptions, HP/gilt/dash/state).

## 2. Verification (round 2, after judge fixes)

- **Blood core:** `bash apps/kagami/blood/build.sh` → `blood test` **16/16**,
  `blood check` ok, `blood lint` 0 findings, wasm rebuilt (**180,453 bytes,
  zero imports**, `k_version()==900`). `node scripts/kagami-core-check.mjs` →
  **29/29** contract checks (new balance, 3-gate tables, shop mystery boon).
- **Headless browser QA:** `node scripts/kagami-qa.mjs` → **71/71**, **0**
  console errors, **0** warnings. `?step` now uses a fixed seed (424242),
  `__step(n)` renders every tick (VFX ages like the live 60 Hz loop), and each
  combat-kit check runs in its own fresh run before wave 0 spawns (no
  flakes). Added checks: Moonfall station, Mirror purchase, Restart Fight,
  Abandon Run, Ink Crane + Mirror Thief captures, near-white VFX budget
  (Petal Storm 1.45% < 2%).
- **Bug found & fixed:** `host.prevFxT` stored milliseconds while comparing
  against seconds, so every core FX was re-spawned on every tick after 60 ms
  (the real cause of the stacked whiteouts and particle soup). FX dedup is now
  unit-correct; screenshots show clean actors + readable effects.
- **Round-2 changes landed:** dedup fix; removed per-cast levelUp burst;
  additive glow damping + radius cap; death star/ink blob/colour rework;
  cast-ring / kill-spark colour remap; gates labels above VFX + slim gateOpen
  burst; cleave/counter off crimson→petal/gold; boss tell outlines above
  actors; teal lanes dimmed; reduced motion disables zoom/flash too; title +
  ending rebuilt with 3× pixel-rig Hina on the painted shrine plates; hub
  mirror/torii/arsenal/Kiku/Moonfall redrawn; settings/pause/map/HUD layout
  fixes; title menu hidden under cold-open; thief dialogue restored on
  CONTINUE; legacy modules moved to `apps/kagami/legacy/`.
- **Blood core round 2:** light 12/15/24 (L3 poise 3), heavy 64, cleave 78
  poise 3 + held repeat .36 s at ×0.72 with re-aim, boss armor ×0.75, boss HP
  4400/5600/7200, boss poise 220, BREAK 1.0 s, weapon identities (katana
  poise/parry, fan slow + cast cd, odachi poise + fast cleave), 3 gates on
  arenas ([BOON,REST,SPIRIT] / [BOON,SHOP,MOON] / [BOON,EVENT,SPIRIT]),
  Mystery Boon shop offer (14 gilt), third event `moon_forge`, Moonfall flag
  (bit 2: enemies ×1.25 HP, ×1.05 speed; host pays +25% Moon), lighter rise
  FX, shrine waves without Koi/Tengu.
- **Rig round 2:** short body-level smears (no double crescents), per-move
  Bell Widow & Ink Crane tells/strikes, yakoi anticipation/snap poses, Kasa &
  Sumi back views, Thief keyline+rim, warm hit flash + recoil, Crane P2
  crimson/jade palette, and `pose.weapon` (katana / tessen fan / odachi)
  silhouettes + smears (`qa-shots/rig-weapons.png`).
- **VFX lab:** `node apps/kagami/dev/vfx-qa.mjs demo` refreshed
  `qa-shots/vfx-*.png`; pooled renderer unchanged in architecture.

## 2b. Round 3 (after round-2 judges: 7.4 game-dev / 6.7 art)

Judge-reported fixes:
- **Shop Mystery Boon regression**: LEAVE row now uses sentinel type 9; Mystery
  Boon renders as its own "MYSTERY BOON · 14 GILT" row with icon; header lists
  RANK UPS 10 · MYSTERY BOON 14 · TONIC 6. QA checks row model + unique LEAVE.
- **Center gate auto-pick**: Blood core resets the keeper outside all gate rings
  on gates entry (320,312) and latches dwell until the player has been outside a
  ring (gate_armed). QA asserts the keeper is clear of rings on gates open.
- **Hub hotspot mismatch**: one shared `HUB_STATIONS` table in `content.js`
  (Moonfall prop+hotspot (320,248)); opaque mini-plates behind every hub label;
  keeper start moved to (320,300); no label collisions at 1280 or 1024.
- **Telegraph geometry**: Mirror Ring 8 rays start at r=54 around the Thief,
  len 240, half-width 9; ranged yokai lanes 210 × (pr+5); Bell Widow barrage
  220 × 10; crane short lanes draw ≥64 px long and clamp width to 42% of
  length. Boss tell outlines use 2.4 px strokes.
- **Combat balance**: dash attack 68→56 dmg, dur .24→.28; held-cleave repeat
  ×.72→×.80 (cadence .36 s). Native test asserts dash < heavy < cleave.
- **Readability**: Petal Storm keeps a clear eye around Hina (petals spawn on
  r≥26 ring, orbs cut ~50%, glow halved); damage numbers anti-stack; Hina is
  drawn above bosses/enemies; actor layer composited with a per-arena light
  grade (cool moon top, warm lantern sides, tinted floor bounce via
  source-atop); BOON gate ring off danger-red (petal-gold).
- **Art Direction v2 (rig)**: selective plum-navy outlines + 1 px cool/warm rim
  polish on every actor; Hina & Thief ~1.25× bigger (≈68–70 px) with 5-tone
  ramps, faces/eyes, hair strands, haori folds, geta, scaled weapons; yokai
  redesigned (lantern oni-mask Chochin with flame crown, one-eyed umbrella
  Kasa with straw cloak, sleek ink-wolf Sumi, ornate ghost koi, demon-cat
  Nekomata, fierce yamabushi Tengu, armored Oni); Ink Crane brightened with
  red-orange eye; `rig-sweep.mjs` 18,063 draws 0 errors; bench cached 0.36
  ms/frame (mixed 6.6 ms), cache bounded 2800 frames.
- **Audio**: 7 new synthesised music loops (title, shrine, bamboo, sanctum,
  boss, boss_p2, ending) at 44.1 kHz stereo 16-bit, 36–45 s, seamless loops
  with layered koto/taiko/flute/pad/choir/bell arrangements (50 MB total);
  reproducible generator in `scripts/gen-kagami-music.py`.

Verification (round 3): Blood 18/18 tests + check + lint, wasm **181,302
bytes** zero imports `k_version()==900`; core-check **29/29**; QA **73/73**,
0 console errors, 0 warnings; real-time keyboard smoke 0 errors.

## 2c. Round 4 — sourced pixel-art sprite sheets + pack FX (user art pivot)

Trigger: the user rejected the procedural Art Direction v2 rig as "AI slop
full of artifacts" and asked for real sheets found online; round-3 judges
(7.8 game-dev / 6.9 art) agreed the procedural rig/illustration density still
read cheap. The procedural rig pass was stopped and replaced with a vendored
CC0 sheet pack.

- **Asset source**: *Sengoku Pixel Pack* (willYEE, CC0 1.0, itch.io). The
  pack's README discloses AI-generated base images (Gemini) that were then
  cut, cleaned, aligned and assembled by hand/script; the vendored subset is
  86 character strips + 13 FX strips (see `apps/kagami/assets/sengoku/CREDITS.md`
  for the full provenance/license note). Fallback non-AI candidate evaluated:
  *Ninja Adventure* (Pixel-boy & AAA, CC0, 16 px chibi top-down) — rejected
  for the main cast because it is 16 px chibi and stylistically far from the
  dark Blood Moon tone.
- **New actor renderer** `js/sheetrig.js` (same `drawActor(ctx, kind, x, y,
  pose)` contract as `rig.js`, which stays as the load/`?noart` fallback):
  - Hina = shrine-maiden strip (idle/walk/attack/cast/block/dash/hurt/death).
    Ink form (`F`) palette-swaps vermilion/gold to indigo/jade; hit flash is
    a cached white silhouette; anchoring uses per-sheet foot/body columns.
  - Sumi = kamaitachi weasel; Chochin = lantern ghost (+ purple elite);
    Kasa = kasa-obake umbrella; Koi = **Kitsune** fox spirit (+ silver
    elite; renamed KOI SPIRIT → KITSUNE); Oni = red oni (+ blue elite);
    Nekomata = **Bakeneko** (+ hue-shift elite; renamed); Tengu = crow tengu
    (+ hue-shift elite).
  - Bell Widow = Jorogumo spider-woman at 2× (idle/move/attack/hurt/death).
  - Ink Crane → **The Ink Tengu** = Daitengu (red crow-tengu with black
    wings, leaf fan, wind vortex special).
  - Mirror Thief = Tamamo court lady with nine tails (phase 1) and the
    nine-tailed fox (phase 2 transformation).
  - Hub Kiku = silver kitsune sprite.
  - Enemy/attack poses map wind-up → attack frame 0, strike → frames 1..n,
    recover → last attack frame, dead → death strip.
- **Pixel FX layer** `js/art/sheetfx.js` + optional `vfx.packFx` hook in
  `vfx.js` (procedural fallback if a strip is missing): pack strips replace
  the procedural over/under rendering for slash arc (`iai_slash`),
  slash ring (`spin_slash`), parry flash (`ward_barrier`), petal storm
  (`petal_storm` orbiting four clear-eye copies + `seal_circle` ground seal),
  chain beam (`chain_bind`), thunder (`raikiri`), foxfire (`kitsunebi`),
  mirror burst (`cross_slash`), bell toll (`drum_wave`), death pop
  (`ink_splatter`, kind-tinted), blink (`smoke_escape`). Strips are
  runtime-tinted and cached; a stray opaque black bar in `jp_petal_storm`
  frames 5–11 is masked before tinting. Hit sparks, cast rings, ground
  telegraphs and particles stay procedural.
- **Hub/labels**: station props and labels split; plaques now draw above all
  actors so Hina can never bury Moonfall/Mirror/Arsenal/Descent/Kiku text.
- **Combat economy (game-dev R3 P1 #1)**: a chained heavy now waits out the
  full 0.38 s recovery instead of re-chaining at act1 0.28 s; hold-cleave
  (≈177 DPS) beats heavy-mash (≈168 DPS) and light (≈110). Blood tests still
  18/18.
- **Display copy**: ENEMY_NAMES → KAMAITACHI / LANTERN IMP / UMBRELLA YOKAI /
  KITSUNE / ONI BRUTE / BAKENEKO / TENGU GALE; boss 1 name → THE INK TENGU
  (ids unchanged; Blood core untouched except the heavy-chain gate).
- **Audio**: final 44.1 kHz stereo WAVs + `scripts/README-music.md` from the
  music pass committed. Music now loads **per scene** (only the current track
  is fetched; title ≈7.4 MB on unlock instead of all 7 tracks ≈53 MB).
- **Shop copy**: the peddler header now lists only the offers actually
  present in that shop (e.g. no "TONIC 6" when the tonic row is absent).

Verification (round 4): Blood 18/18 + check + 0 lint; wasm zero imports
`k_version()==900`; core-check **29/29**; QA **73/73** with 0 console
errors/warnings, Petal Storm near-white share 0.98 %; noart fallback intact.

**Round-4 judge verdicts** (see `judging/9.0-round4-reports.md`): game-dev
**8.0/10** (+0.2; Animation & Art 8.1, Combat 7.4, Enemies 7.8, Run 6.5,
UX 7.7, Audio 7.1, Tech 8.8); art **7.5/10** (+0.6; Animation 7.4, Art
direction 7.7, VFX 7.4, UI 7.1) — "the AI-slop/artifacts complaint is fixed at
the visible level", solid mid-tier commercial indie tier. Round-4b then
closed the remaining P0/P1s that were cheap and surgical: heavy commit gate
(no chain-out before 0.38 s / no cancel into heavy before full recovery),
L2/L3 act1 .092/.13 + boss light armour ×0.875, boss sprite `safeTop` clamp
below the HP bar + ENRAGED merged into the bar header, active hub plaque
hidden at its station + Kiku depth-sorted, telegraph min lane 150 px / ≤28 %
width, smaller spin-ring scale, death splat drawn under actors at ~0.6×,
parry uses the talisman ward-ring frame instead of the pale slab.

Still open for round 5: illustrated draft/shop/event/dialogue plates and
portraits (draft/shop/event/dialogue portrait+icon pass landed in 2d); per-move
miko attack differentiation (weapon/finisher FX bits in 2d); stronger actor
light grade / pixel backdrops; pause BUILD footer wrap; run depth (3 acts,
3 events, rank-up shops); lazier FX/fallback loading; audio audition.

## 2d. Round 5 — "Hades-like" feel + presentation pass

Trigger: user feedback that the game plays 1/10 next to Hades and asked for a
Hades-style overhaul (non-commercial hobby project) + noted Hugging Face models
might be the answer for proper animation sheets (research captured in
`docs/kagami/art/hf-animation-models-2026.md`).

- **Combat feel (Blood)**:
  - Dash-cancel: once an attack's active window opens (`atk_t >= act0`) a dash
    charge cancels its recovery (Hades attack→dash→dash-attack rhythm); dash
    charges still gate the loop, and heavy's full-recovery chain gate still
    blocks free cancel chains.
  - Move speed 234→252, dash 0.14 s/840 → 0.15 s/930; light/heavy/kill hitstop,
    shake & zoom nudged up for chunkier contact.
  - Faster wave pacing after clears (0.9/0.55 → 0.5/0.35 s); waves enlarged to
    8/9/10 enemies with more elites (Elite Oni in final waves, double-elite
    bamboo/sanctum waves).
  - Weapon & finisher identity in slash FX: `aux` now encodes weapon (katana /
    tessen / odachi), L3 finisher and heavy; tessen uses `sickle_wind` +
    `shuriken_scatter` finisher, odachi gets larger gold crescents, katana keeps
    pink/jade `iai_slash`, L3 uses `cross_slash`; cleave ring tinted per weapon.
- **Presentation (render.js / sengoku-ui.js)**:
  - **Boss intro cards**: letterboxed title card with act tag, boss name
    (scale 2 display font), subtitle and gold rule during the 0.9 s intro.
  - **Boon draft**: patron-coloured Hades-style screen — "BLESSING OF {owner}",
    aura + ornamental rule, owner colour bands, 64×64 pack skill/item icon
    medallions with glow, rarity/type/level/footer hierarchy (3 columns).
  - **Portraits**: dialogue box gets a speaker bust frame (Hina, Kiku, cropped
    Tamamo thief); shop shows the pack merchant portrait + "TEA & RELICS"
    plate; events show a portrait/fox illustration panel (Onmyoji mirror voice,
    Kitsune fox, Smith moon forge) beside the option panel.
  - **HUD**: active-art slots use pack skill icons; shop/draft use pack icons.
- **Vendored assets**: 22 FX strips (+sickle_wind, shuriken_scatter, tidal_wave,
  crow_swarm, flame_wall, tatsumaki, paper_cranes, quake, arrow_rain), 25 UI
  skill/item icons, 55 NPC portraits (128 px) from the same CC0 pack.

Verification (round 5 in progress): Blood 18/18 + check + lint, core-check
29/29, QA 73/73 (0 errors/warnings), near-white Petal Storm 0.98 %.

## 2e. Round 5b — local RD Flow 64 art (free Hugging Face weights)

Ran **RD Flow 64** (Retro Diffusion; `Retro-Diffusion/rd-flow-64` on Hugging
Face; code MIT, weights non-commercial — fine for this hobby project, outputs
are ours) locally on the M1/16 GB via MPS: cached load ~30 s, 4 candidates per
prompt in ~60 s. Generation script: `scripts/kagami-rdflow-art.py` +
`scripts/kagami-rdflow-art-events.py`; selected outputs (seeds) and licensing
in `apps/kagami/assets/rdflow/CREDITS.md`. Research notes:
`docs/kagami/art/hf-animation-models-2026.md`.

Shipped:
- **Hina key art** (silver ponytail, crimson haori, navy hakama, katana, sakura;
  seed 74) replaces the 3× miko sheet on the title (4×) and ending (3×, flipped
  to face the moon/ledger); the gameplay sheet remains the fallback and the
  in-run sprite.
- **Patron god portraits** generated per owner — KIKU (fox spirit, seed 13),
  MIRROR (moon priestess with silver mirror, seed 33), WIDOW (bell–spider
  goddess, seed 53) — drawn at 2× in the boon draft's new left patron panel
  ("KIKU / PATRON OF BLOOM"), and at 1× in dialogue portraits (Kiku, Hina).
  Draft layout moved to a 142 px patron column + 3×150 px cards centred on
  the card grid; cursor changes swap the patron art + owner colours live.
- **Bespoke event illustrations** at 2× in the event frame: lantern fox
  (seed 103), moon forge (seed 112), mirror bargain (seed 121), replacing the
  placeholder NPC portraits (pack portraits stay as fallback).
- Helper module `js/art/rdflow-art.js` loads the 7 images (3–4 KB each) in
  `preloadRdflow()`.

Not yet run locally: Wan 2.2 image-to-video pixel-animate LoRAs (too heavy for
16 GB M1 / 30 GB free disk) — the planned next step for 6–8 frame directional
attack/dash sheets, plus boon-slot mechanics.

Verification: QA 73/73 (0 errors/warnings), Blood 18/18, core-check 29/29.

## 2f. Round 6 — Hades feel: patron verb boons + mixed drafts

- **9 new patron verb boons (ids 32..40)** that rewrite Attack / Dash / Cast,
  the core Hades boon fantasy: KIKU (Petal Edge / Step / Cast: petal shard on
  lights, petal burst on dash end, 3-blade fan cast), MIRROR (Mirror Edge / Step
  / Twin Cast: piercing mirror wave on heavy/cleave, mirror wave on dash-attack,
  twin piercing blades on cast), WIDOW (Bell Edge / Step / Cast: bell AoE on L3
  finisher, staggering bell on dash end, heavy piercing bell-wave cast).
- **Draft spread**: pref-0 drafts now offer Active / Active / Passive-or-Verb
  (so a verb/passive appears every draft), pref-1 keeps passives/verbs first.
- **Blood**: `levels` expanded to 48, snapshot exports skill levels at
  choices+64..111 (contract doc updated), `SK_MAX=48`, verb boons rank-1 and
  slot-less, mystery boon + lantern-fox passive grant include verbs, mirror/
  bell/petal effects wired in `player.blood` (dash-end burst, start-FX
  projectiles, basic_cast branches). Native tests **19/19**; core-check 29/29;
  QA 73/73.
- **Docs**: `docs/kagami/9.0-overhaul.md` §3.4 updated.


## 2g. Round 7 — smaller actors + de-clunked combat controls

Triggered by playtest feedback ("combat feels clunky af, make the characters
smaller too so we can leverage movement").

- **Actors 0.75×** in `apps/kagami/js/sheetrig.js`: Hina + all yokai render at
  0.75 scale with matching smaller shadows; Bell Widow 1.5 (was 2), Ink Crane
  and Mirror Thief 0.82 (boss tininess fixed relative to the 0.75 field; boss
  safe-top clamp unchanged). More arena floor is visible per screen and arena
  caps read as real space to kite in.
- **Movement**: run speed 252 → **264 px/s** (sakura form ×1.08 still applies,
  dash stays 930 px/s / 0.15 s), acceleration blend 25 → **46/s** (near-instant
  direction changes, no ice-skating). Body overlap push between player/enemies
  0.55 → **0.18** (boss 0.55 → **0.30**) so bodies slide past each other instead
  of locking horns.
- **Instant cancels**: dash, cast, skills (1/2/3), parry and form-flip buffered
  inputs now interrupt any attack at any moment — no waiting for active frames
  or recovery. Light/heavy chains keep their active-window / heavy-recovery
  gates. Dash/cast during dash unchanged. Parry can be dash-cancelled after
  0.05 s. Post-dash buffer window 0.12 → **0.16 s**.
- **Keyboard-friendly aim**: melee soft-aim half-angle 66° → **120°** (2.1 rad)
  within 195 px, so attacks snap onto nearby enemies even without precise
  cursor aim.
- **Snappier hit feedback**: hitstop roughly halved (enemy hit 0.032/0.05 →
  0.018/0.030 s; player hit 0.028/0.026 → 0.014 s; crit/heavy 0.08/0.07 →
  0.05/0.036–0.034 s); hurt lock 0.25 → **0.20 s**.
- **Blood**: 20/20 native tests (new `responsive cancels: dash parry and cast
  interrupt attacks immediately`), core-check 29/29, QA 73/73 (0 errors / 0
  warnings). `kagami.wasm` rebuilt.
- **Demo video re-recorded** at 47.6 s with the smaller actors
  (`qa-shots/kagami-9.0-demo.mp4`, poster `kagami-9.0-demo-poster.png`).

## 2h. Round 8 — Hades combat clone: weighty attacks, readable tells, animation overhaul

Triggered by playtest feedback ("combat still feels like spam; animation is
really bad — analyze a Hades combat video and clone it"). We downloaded the
official *Hades* v1.0 Gameplay Showcase (Steam HLS, 720p30) and stepped through
its combat beats frame-by-frame (`docs/kagami/combat-animation-analysis.md`).

**Combat rhythm — from spam to commit-and-dash (Blood)**
- Attack timings now follow the Hades wind-up / contact / recovery shape:
  L1 .28 s (contact .080–.155), L2 .30 s (.080–.150), L3 .42 s (.105–.200),
  heavy .52 s (.19–.30), cleave .56 s (.16–.28), dash-attack .34 s (.05–.15).
  Damage rebalanced 14 / 17 / 28 / 68 / 80 / 60.
- Lunge is now a snap step inside the active window only (16/18/28/22/8/34 px,
  ease-out peak at contact) — wind-ups plant on the ground.
- **Cancel rules**: dash is the universal cancel (any time, plus parry after
  .05 s). Cast / skills / parry / form-flip no longer cut attacks instantly;
  they wait at the recovery gate (lights `atk_t ≥ act1`, heavy full dur). Light
  chains still link at `atk1` within a .72 s combo grace.
- Enemy cadence: 1 melee + 1 ranged wind-up below 5 living enemies (2 melee in
  brawls), wider wind-ups (.46 sumi / .70 chochin / .76 kasa / .74 koi / .96 oni
  / .42 nekomata / .80 tengu), longer punish recoveries (.62–1.15 s), melee
  yokai hold ring spacing (68–165 px), strafe on cooldown and keep
  r1+r2+24 px separation. Telegraphs: sumi cone 56 px / .34 rad, kasa & pounce
  lanes 22–24 px wide, teal projectile lanes dimmed to 46%, stronger ground
  fill sweep (Hades-style charging danger area).
- Hitstop restored for weight: light .028 s, heavy .045 s, crit .055 s,
  player hit .024 s.

**Animation — pose-driven sprite motion + Hades FX**
- `sheetrig.js`: every actor pose accepts `offX/offY/rot/sx/sy/shadowK` and a
  silhouette tint. Hina attacks play anticipation (frame 0 raise) → contact
  (frame 1 thrust for L1/cleave, frame 2 swing for L2/L3/heavy) → held key pose
  → guard (frame 3); dash-strike reuses the dash lean; run leans and bobs;
  cast recoils; parry crouches; flip squashes through the swap; hurt leans on
  knockback. Dash and dash-strike draw 2–3 fading tinted silhouette ghosts
  behind the Keeper (pink in sakura form, blue in ink form).
- Enemies: wind-up coils back/crouches and **gleams white-hot** as the tell
  completes (with a late tremble); strike snaps forward + stretches; recovery
  visibly slumps; mobs lean into their chase; bosses mirror the same grammar
  (smaller amplitudes, safe-top clamp preserved).
- Slash FX (now procedural again instead of flat single-colour pack tint):
  white-hot outer edge → pale → saturated → rose inner tail with an ink
  under-stroke, 3-frame sweep, held contact crescent, erosion to slivers,
  speed accents and a star glint at the leading head. Finisher (L3) and
  dash-strike add a crossed echo arc; weapon palettes: tessen ice-steel,
  odachi gold, ink form teal. Cleave ring thinned to a crisp ribbon + white
  core and scaled to 0.82× range (no more giant flat pink hoop).
- Hit feedback: Hades-style tight hit spark (4 rays + white-core 4-point star
  + 3 slivers, no shock ring/shard storm), fewer slash petals, smaller glow.
- **Accumulating damage numbers**: ordinary hits within 26×30 px and .55 s
  merge into one ticking counter with a pop; crits stay separate (Hades
  patch 040/041 rule). QA 73/73; Blood **21/21** (new lunge test; cancel test
  rewritten for dash-only cancels); core-check 29/29.
- **Demo video re-recorded** (47.15 s) with a Hades-style bot: light chain at
  swing rhythm, periodic dash → dash-strike, cast on cooldown.


## 2i. Round 9 — combat depth: real hitstop, enemy counterplay, slow-mo, audio

Triggered by "combat needs to be stone better like Hades". Playtest digestion of
round 8 found the actual blocker: enemies were being stun-locked by light spam.

- **Root cause fixed — poise/stun rework (Blood).** Base enemy poise 2–5 meant
  two light jabs broke poise and cancelled the enemy's wind-up with a 1.0 s
  STUNNED, so mashing light kept every yokai harmless. Poise is now 5 (sumi)
  / 3 (chochin) / 8 (kasa) / 5 (koi) / 12 (oni) / 6 (nekomata) / 7 (tengu) +2
  elite; poise-break stun 0.85 s. A full L1→L2→L3 chain (1+1+3 = 5) breaks a
  trash mob, basic jabs never do; brutes need heavies/dash/cleave/skills.
- **Flinch without stun-lock.** Every hit sets `hurt_t` (.11 s light / .22 s
  heavy): enemies recoil (footspeed 12%), cannot start a new attack while
  reeling, and an in-progress wind-up ticks at 40% speed while flinching — so
  pressure delays tells without cancelling them. Poise is only restored on
  break.
- **Flanking.** Melee yokai approach along a ±0.34 rad diagonal until near the
  player, then close in, so packs surround instead of queueing on one line.
- **Real hitstop.** Previously `hitstop` only froze VFX while the simulation
  kept running. `tick_world` now freezes the whole world for the hitstop
  duration (light .035 s, heavy .06 s, crit .075 s, kill .04–.06 s, boss
  phase/break .10–.12 s, player hurt .075 s); snapshot is still drawn and
  presses during the freeze are captured into the player's input buffers.
  Shake/zoom values raised to match (heavy .42/.13, crit .52–.54/.18–.19).
- **Slow motion** actually works now: host scales the core timestep to 0.45×
  while `header.slowmo` is active (after hitstop releases) — perfect dodge
  .28, boss break .25, phase shift .4, boss kill .6, player hurt .24.
  Perfect dodge also plays a crystalline `dodge` chime.
- **Directional impact + flinch animation.** `FX_HIT_SPARK` inherits the hit
  vector (`ax/ay`): rays, slivers and a long white slash streak orient along
  the blow; enemy sprites pop (squash/stretch + recoil tilt) on real damage;
  Hina gets three crisp speed lines trailing the blade during contact frames.
- **Audio pass.** Layered, richer combat SFX with per-hit pitch jitter: swing
  whoosh + high air layer, low thud + crunch + bright click for hits, sub boom
  + crunch for heavy hits, kill downward sweep + chime, metallic parry bell,
  perfect-dodge shimmer.
- **Verification**: Blood **23/23** (new tests: `real hitstop freezes the world
  and buffers inputs through the freeze`, `poise rework: light jabs do not
  stun-lock, finisher breaks poise`), core-check 29/29, QA 73/73 (tap-heavy
  check now waits out the real hitstop before retrying). QA shots and the
  47 s demo video refreshed.


## 2j. Round 10 — Hades II systems: Magick, Omega Special, Sprint, combo cancel, camera

Triggered by "analyze a Hades 1 and Hades 2 combat video, thoroughly, then copy
it to this game". We analysed the official Steam v1.0 trailers for both games
frame-by-frame (`hades-trailer.mp4` 720p30, 152 s; `hades2-showcase.mp4`
1080p60, 160 s, downloaded to `/tmp` only) — notes and mapping in
`docs/kagami/combat-animation-analysis.md`.

**What the Hades II footage adds over Hades I**
- **Magick bar** under the HP bar, spent on **Omega (Ω) moves** (hold Attack or
  Special to channel a powered move).
- **Sprint**: hold Dash to run faster; dash chains into sprint; bright
  saturated magic VFX, cast rune circles on the floor, staff swing arcs in
  black ink + white-hot edge with gold sparks.
- **Faster combo geometry**: attack → attack → Special/cast cancels recovery
  at the contact window, while Special/Omega and Dash-strike remain the
  committed heavy verbs.

**Implemented in KAGAMI 9.0 (round 10)**
- **Magick resource (Blood)**: player Magick [max 60] regenerates 4/s, +6 per
  kill, fully refilled on room clear and at stage start/resume. Exported at
  snapshot player offsets 58/59; HUD gains a cyan **MAGICK** bar + numeric
  readout under BLOOM (top-left panel 46 → 58 px, gilt chip moved below).
- **Omega Special**: the hold-heavy spin-cleave is now the Ω Special — the
  first swing and every held repeat cost 15 Magick. With <15 Magick holding
  heavy stays a normal heavy (red ring); kills/room clears refill the engine
  so the loop is spend → refill. A contracting cyan channel ring + converging
  sparks plays while holding Special, and a teal shock ring marks the Omega
  trigger.
- **Sprint**: holding Dash while moving sprints at ×1.32 (348 px/s base),
  chaining seamlessly out of a dodge; faint afterimage + wind streaks, faster
  run cycle with stronger lean, HUD tag flips DASH → SPRINT. No i-frames.
- **Hades II combo cancel**: buffered heavy (Special) cancels a light chain's
  recovery at `act1` (cast already did); heavy itself stays committed until
  full recovery. (L1 → L2 → Special / cast / dash / dash-strike.)
- **Hades-style follow camera**: base zoom 1.055 + smoothed look-ahead
  follow clamped to ±16/±9 px so the entire floor always stays on screen;
  off under reduced motion.
- Copy/hints updated on title, tutorial tips, pause SR and HUD.
- **Verification**: Blood **26/26** (new tests: magick gating/regen/refill/kill
  return; sprint speed + release; light-cancel-into-heavy at act1),
  core-check 29/29, QA 73/73 (0 errors/warnings), 49.5 s demo re-recorded
  (dash → sprint segment added).


## 2k. Round 11 — Trust & Tempo (from the agent-authored Hades prompt)

Executed from `docs/kagami/hades-combat-prompt.md` (spawned-agent diagnosis +
MASTER PROMPT). Verified-defect fixes, all with existing assets:

- **Enemy motion truth (R11-1)**: chase now writes real `vx/vy` + player-tracking
  aim/face; snapshot ENEMIES offsets 4/5 export velocity (not knockback);
  non-chase states zero velocity, strike states report displacement.
- **Telegraphs == hitboxes (R11-2)**: sumi cone 80 px/.51 rad from shared
  helpers; kasa lane half-width 33, nekomata 30; ranged lanes pr+PLAYER_R;
  boss telegraphs widened to their hit dims (barrage/mirror-ring 18, wing
  waves 33, twin-cut 32.5, dash lanes 37–41, widow cone 106/.86). Drawn only —
  no hit difficulty changes.
- **Telegraph timing (R11-3)**: enemy telegraph `t` syncs to the owner's
  wind-up (including 0.40× flinch slowdown) and clears on strike entry;
  `update_telegraphs` ages boss telegraphs only.
- **Event split (R11-4)**: header[32] low 24 bits + header[41] bits 24..31;
  bridge recombines (Moonrise + low bits no longer drop each other).
- **Combat economy (R11-5)**: Heavy 68→40, Cleave 80→52 (repeat 42), Dash-atk
  60→34. Light chain (117 DPS) is the default; heavy/cleave are poise/burst
  tools. No trash mob dies to one unboosted heavy.
- **Yokai audio (R11-6)**: per-kind `etell_<kind>` / `eswing_<kind>` synth
  voices from enemy state transitions (60 ms tell gap); generic warn retired
  for yokai (vol .05, wave/stun only).
- **Encounters (R11-7)**: waves 5/6/6 (17 kills/chamber), ring spawn
  112–148 px with ≥34 px relaxation, melee token 2 only at ≥6 alive, wave
  gaps .55/.55 s.
- **Clear beats (R11-8)**: last arena kill → hitstop .085 + slow-mo .32 +
  zoom .20 + gold ring + CLEAR callout (text id 11); boss death shows a
  letterbox **SLAIN** stamp; death card adds FOES · TIME · STAGE row.
- **Dash (R11-9)**: base **2 charges** (+1 Wind Step), from the start.
- **Pose staging (R11-10)**: two-stage wind-ups (idle settle → coil), strike
  sweeps over 62% (yokai) / 70% (bosses) then holds; Hina contact hold .38;
  afterimages pass real form.
- **Verification**: Blood **33/33** (7 new tests: chase velocity/facing, flinch
  telegraph sync, event split, telegraph==hitbox, last-kill beat, ring spawn,
  2-charge dash), core-check **30/30** (new event-split check), QA **78/78**
  (new facing/tell/strike/moonrise/slain checks) with 0 errors/warnings.
  Screenshots: `enemy-facing`, `telegraph-matches`, `room-clear`,
  `boss-slain`, refreshed cleave/light/dead. Demo re-recorded (49.6 s).


## 2l. Round 12 — complete combat overhaul: big rooms, small actors, per-weapon frame data, new Hina sprites

Triggered by "how can we overhaul the combat completely? … smaller characters
and bigger maps like Hades? we need better sprites" + the *Hades — All Bosses
& Ending* compilation (YouTube Ho4ShLqMVDY, 38 min; sliced per boss and
sampled frame-by-frame — see `docs/kagami/combat-animation-analysis.md`).

**Reference findings**
- Hades rooms are **2–3 screens**; the camera pans (bosses routinely off-screen).
- Player is **~10% of screen height**; bosses 2–4× player size; attacks
  traverse 40–50% of the screen (charges, leaps, spear sweeps).
- Weapon identity is **swing geometry** (bow lines, spear crescents, fist
  bursts), not damage multipliers.

**Implemented**
- **Bigger map**: floor 560×204 → **1120×500** (`FLOOR_*` −240..880 × 70..570);
  gates spread across it (−80/320/720 and −40/680 at y=320); ring spawns
  150–210 px; boss charge/dash lengths to the wall (widow 560, thief 460).
- **Scrolling follow camera**: smoothed centre follow with 16 px aim
  look-ahead clamped to [-70..710]×[190..450]; base zoom 1.0 + hit zoom kick;
  static map-centre under reduced motion/clean shots. Backdrops now draw in
  **world space** stretched over a 1680×880 rect so the room pans.
- **Smaller actors**: 0.75× → **0.60×** heroes/yokai (shadows scaled), bosses
  1.5/0.82 → 1.2/0.68. Hina ≈ 37 px tall in the 360-high frame (~10%).
- **Per-weapon frame data** (`atk_def_w`): tessen quicker (×0.85 dur,
  ×0.80 act0), odachi slower/heavier (×1.15 dur, act0 +0.02) — weapons now
  change *timing*, not just multipliers.
- **Snapshot attack windows**: player[61/62] export live `atkAct0/atkAct1`;
  JS pose/sprite staging follows Blood per-weapon truth (no mirrored tables).
- **Better Hina sprites**: custom RD Flow 64 attack strip (windup raise /
  thrust / sweep / guard, seeds in `assets/rdflow/CREDITS.md`) wired into
  `sheetrig` attacks with pack-strip fallback; judged in-game at 0.6× and
  kept (same palette/outfit/hair, stronger poses). Boss/enemy strip
  regeneration is the documented next art step, not done here.
- **Verification**: Blood **35/35** (per-weapon frames, atkAct export, ring
  spawn on the big floor), core-check **30/30**, QA **78/78** (0 errors/warnings;
  QA gate teleports updated for the new gate row). Demo re-recorded (49.44 s)
  showing the panning camera, small actors and sparser 5/6/6 waves.


## 2m. Round 12b — denser animation strips (more frames per sheet)

Playtest follow-up: "we need to polish the animations, like more sprites fps
per sheet." The pack strips are 3–4 frames; attacks re-read the same drawings.

- **Hina attack strip 4 → 8 frames** (custom RD Flow strip rebuilt):
  crouch anticipation → raised windup → thrust-mid → thrust contact →
  follow-through → sweep contact → sweep-recover → guard. `sheetrig` maps
  each move onto the timeline (L1 thrust path, L2/L3/heavy sweep path, cleave
  spins thrust→follow→sweep), with the pack strip as fallback.
- **Yokai custom attack strips** (crouch / rear-up / strike / recover, 4
  generated poses each) for **sumi, nekomata, oni** — the three most-read
  silhouettes. Windup plays crouch→rear, strike snaps rear→strike, recovery
  uses the slumped pose. Elites with pack colourways keep the pack strip;
  hue-shifted elites transform the custom strip. Chochin/koi/kasa/tengu and
  all bosses keep pack strips this round (bosses next, they need bespoke
  multi-pose work to avoid style clash at large sizes).
- Generated locally with RD Flow 64 (prompts/seeds in
  `scripts/`-adjacent notes + `assets/rdflow/CREDITS.md`); candidates judged
  in-game at 0.6× via frame captures before wiring.
- **Verification**: QA **78/78** (0 errors/warnings, near-white gate intact),
  demo re-recorded (49.6 s). No Blood changes.


## 2n. Round 12c — way more strips: every yokai + all bosses + Hina run cycle

Follow-up to 12b ("generate way more strips" / "add more frames").

- **8-frame attack strips for every remaining yokai** (chochin, kitsune/koi,
  kasa, tengu): crouch×2 → rear×2 → strike×2 → recover×2, using each pose
  batch's top-2 candidates as in-betweens. Windups now play 4 distinct frames.
  Sumi/nekomata/oni rebuilt 4→8 frames the same way.
- **Boss custom strips**: Bell Widow (spider-woman crouch/rear-bell-toll/
  claw-lunge/recover), Ink Crane (fan-raise storm tell, dive slash), Mirror
  Thief human + nine-tailed fox phase-2 forms — all 8 frames, wired into
  tell/strike/recover with pack idle/move/death/special retained.
- **Hina run cycle**: custom 8-frame run strip (alternating stride/passing/
  push-off phases from 4 generated pose prompts ×2), pack walk as fallback.
- All generated locally with RD Flow 64; candidates judged on contact sheets
  and in-game captures before wiring. Seeds/picks in
  `apps/kagami/assets/rdflow/CREDITS.md`.
- **Verification**: QA **78/78** (0 errors/warnings); demo re-recorded
  (49.14 s). No Blood changes.


## 2o. Round 13 — game-feel tricks audit (from Jessica Daniels' 20-tricks carousel)

Source: https://x.com/Jessica74087045/status/2137682677822079089 — a 20-card
"Game Design Field Notes" carousel. Full audit mapping all 20 tricks to
KAGAMI evidence: `docs/kagami/game-feel-tricks-audit.md`. The game already
implemented ~12 of them (buffering, hitstop, cancels, telegraphs, i-frames,
soft-aim, attack slots, last-chance revive, layered synth hits…); round 13
closes the five applicable gaps:

- **Delayed health bars (13)**: boss HP bar draws a pale ghost strip that
  holds the pre-hit value 0.35 s then drains.
- **Camera look-ahead (07)**: follow target now blends aim intent with
  sustained velocity direction (was aim-only).
- **Dash resets (17)**: a perfect dodge instantly refunds 1 dash charge
  (tessen finisher refund already existed).
- **Layered impact sounds (18)**: heavy hits gain delayed echo-tail layers
  (low thump + filtered noise) under the crack/weight layers.
- **Instant retries (19)**: death card **Enter instantly retries the chamber**
  at full HP from the stage-start save; Moon pay is deferred and only banked
  on **Esc** (retry forfeits it — no death-farming). Death count still
  increments immediately.
- Platformer-only tricks (coyote time, faster falling, variable jump height)
  documented as N/A with their top-down analogues noted in the audit.

**Verification**: Blood **35/35** (perfect-dodge refund asserted), core-check
**30/30**, QA **79/79** (death retry + deferred-banking checks). Demo
re-recorded (49.36 s).


## 2p. Round 13b — sprite consistency normalization (the "clusterfuck" fix)

Playtest: custom strips had inconsistent character sizes — each generated
frame had been fit-scaled individually, so poses within one animation were
different heights, and boss custom poses were up to 40% taller than the pack
idle frames they cut to.

- **Reassembled every custom strip with one uniform scale per strip**:
  the tallest frame matches the pack sheet's max character height exactly
  (measured per pack sheet), all frames share that single scale factor.
- **Feet-centroid anchoring**: frames align by the centroid of their bottom
  25% (feet/contact patch) on a shared baseline per cell — no more horizontal
  popping when a lunge extends the bounding box.
- Cell sizes recomputed per strip; `sheetrig` registrar updated (anchors
  ax=cw/2, ay=ch−8). Crane/Thief customs are 2.5–2.7× NN upscales of 64 px
  generations to reach pack heights (159/157/164 px) — chunkier texels,
  correct screen size.
- **Verification**: consistency preview contact sheets (baseline-aligned
  frames), in-game idle-vs-attack captures (size now matches), QA **79/79**,
  demo re-recorded (49.74 s). No Blood changes.


## 2q. Round 13c — sprite cleanup pass (Pixelorama installed, scripted cleanup)

Installed Pixelorama 1.2.5 (`~/tools/Pixelorama.app`, GitHub release DMG;
Homebrew cask is Gatekeeper-disabled). Its headless CLI
(`--headless --quit -- project.pxo --export/--spritesheet -o …`) is verified
working, but .pxo authoring needs the GUI, so the cleanup itself is a
scripted pass over the custom strips (`/tmp/opencode/cleanup-strips.py`):

- speckle/alpha-noise removal (components < 4 px),
- enclosed-hole filling,
- **shared 48-color palette per strip** (median-cut over all 8 frames,
  nearest-color mapping) — kills per-candidate color drift,
- dark-plum outline pass on silhouette edges (matches pack outline style),
- alpha hardening.

Round-13b uniform scale + feet anchoring unchanged. Before/after sheets
judged visually (cleaner shading, crisp outlines, locked baseline);
in-game captures confirm no size popping vs idle. QA **79/79**, demo
re-recorded (49.6 s). Remaining identity drift between independently
generated poses can only be fully fixed by hand-redrawing over pack/base
frames in Pixelorama/Aseprite with onion skinning — the headless export
path for those `.pxo` projects is verified ready.


## 2r. Round 13d — 12-frame strips (more frames per sheet)

Follow-up ("add more frames — what does a polished game use, like 20?"):
polished pixel games typically run 8–12 frames per attack (2–4 anticipation,
2–4 action/smear, 2–4 recovery) and 6–10 per run cycle; 20+ is hand-drawn
24 fps territory. Hina's attack stays 8 *distinct* poses (quality over
count); every yokai/boss strip goes 8 → **12 frames** by promoting the
remaining generated candidates to true in-betweens (crouch×3, rear×3,
strike×3, recover×3 — windups now play 6 frames), and the custom run cycle
goes 8 → **12 frames** (fps retimed 18→27 for the same cadence). Assembly
keeps round-13b uniform scale + feet anchoring, then the round-13c cleanup
pass re-runs over the new strips. QA **79/79**, demo re-recorded (50.88 s).


## 2s. Round 14 — "Eyes on the fight" (trust, framing, first-run flow)

Response to the game-design critique (`docs/kagami/game-design-critique.md`,
4.8/10): every choice, threat and reward must be visible and the first run
must reach the real game through the hub.

- **Gates rebuilt in-frame.** Gate rings moved to x 320/160/480 (boss gates
  220/420) at y 326 with r 44; gates rooms use a fixed camera at (320,340) so
  every ring + label plate is on screen and clear of the HUD. BOON is always
  the centre gate; the player resets 76 px south of it, so walking forward
  takes the draft (no zero-boon path). Labels sit at g.y-82 with the glyph at
  g.y-46.
- **Boss director.** Director camera blends the Keeper/boss midpoint and zooms
  out (0.68..1) to keep the boss framed; bosses are soft-leashed ±280/±160 px
  and charges capped at 320 px. World-space `safeTop` removed from the boss
  sprite pose (it was desyncing sprite vs hitbox near the top lane).
- **Spawn staging.** Wave spawns use an in-view ellipse around the Keeper
  (rx 145..235, ry 58..100) with 34 px separation, so no yokai starts cropped
  or under the HUD.
- **First-run flow.** Title NEW RUN → Mirror Hall hub (with a MIRROR HALL item
  before MIRROR/SETTINGS); the hub's Descent gate starts the cold open
  (condensed to 2 lines) → 3-page dojo that now teaches Magick/Ω, Bloom/
  Moonrise, arts, gates/shop and the telegraph grammar → run. First control is
  reached in ≤4 confirms once the cold open/dojo are dismissed.
- **Honest UI.** Draft card rarity labels replaced by ART / VERB / DUO /
  PASSIVE until real rarity exists; BUILD footer wraps inside the panel; BUILD
  arts line drops the rarity word.
- **QA + demo.** QA grew from 79 to 83 checks: gate rings + labels inside the
  viewport, BOON centre-stage, boss on screen for ≥97% of sampled ticks, hub
  flow (title → hub → descent → cold open → dojo). New dev tools:
  `apps/kagami/dev/demo-bot.js` (legal-input gameplay bot, no debug hooks) and
  `apps/kagami/dev/demo-sim.mjs` (seeded offline runner on the ?step harness).

## 2t. Round 15 — "Builds that change the buttons" + combat tuning

- **Combat tuning from bot baseline** (adaptive bot vs `--policy=basic` bot
  that only uses light/cast/dash, no heavy/Ω/arts):
  - dash recharge .42 → **0.62 s** (Wind Step still shaves 12%/rank);
  - post-hit invulnerability 1.0 → **0.55 s**;
  - melee token limit **2** even in small rooms;
  - boss HP 4400/5600/7200 → **3300/4400/4600** (tuned to a 60–90 s median
    boss fight with a drafted build; basic bot dies at the Ink Tengu, the
    adaptive bot clears the full run with 7 drafts / 6 hits — see sim log).
- **Boon 2.0 (ids 41..47, rank cap 2, all in the passive/verb draft pool):**
  - 41 DEEP WELL — Magick max +18 and regen +1.5/s per rank.
  - 42 OMEGA EDGE — Ω cleave +35% dmg and −4 Magick cost per rank (min 6).
  - 43 RITE OF RETURN — kills +5 Magick, parries +4 per rank.
  - 44 OMEGA WARD — Ω cleave grants a 1-hit ward for 2.5 s (+0.8 s/rank).
  - 45 TEMPO STEP (Dash) — dash-strike hits shave 0.8 s (+0.4 s/rank) off all
    art cooldowns and restore 2 Magick.
  - 46 FLIP BURST (Form) — form flip releases a petal nova (r 58, 14 dmg,
    +6/rank) and +8 Bloom.
  - 47 PARRY AEGIS (Parry) — parry grants a 1-hit ward for 2.5 s; rank 2 adds
    +0.3 s riposte.
- **Seven drafts per run.** Picking a BOON gate on boss stages (1 and 3) sets
  `draft_chain=1`: the chosen draft is followed by a second draft from the
  opposite pool (active-biased ↔ passive-biased) before advancing. With a
  BOON pick on every stage a run gets 5 + 2 = **7 drafts**.
- **Visible weapon identity.** New in-hand weapon overlay (`drawWeapon`):
  katana pale steel blade, tessen pink 5-rib fan wedge, odachi long gold
  cleaver with swing arc; angles follow live `atkAct0/atkAct1` frame data so
  the weapon matches the HUD name.
- **Own-build HUD strip.** Passives, verbs, duos and Ω boons (ids 15..47) show
  as small icons beside the art slots with rank badges (`L2`, `+N` overflow),
  so the build is visible without opening the pause sheet.
- **Blood tests** 37/37 (new `round 15b verb boons` test + Magick boon test);
  core-check 31/31; QA 84 checks.

## 2u. Round 16-lite — more reasons to return (landed with R14/R15 ship)

- **Boss phase-2 adds.** `boss_phase_shift` now calls two region-flavoured
  yokai into the duel (Widow: lantern + rat; Tengu: koi + lantern; Thief:
  nekomata + rat) at x±96/y±44 from the boss, so the second phase changes the
  arena instead of only the boss speed.
- **Reactive hub + epilogue.** Kiku picks from a context pool (first death,
  clear, Tengu reached, Thief reached, open descent, Moonfall) and the ending
  epilogue varies with clears and deaths (`host.js` `kikuLineFor`, `epilogue`).
- **Compressed audio.** Seven 40–45 s WAV masters (50 MB) encoded to AAC
  `.m4a` at 112 kbps → **4.1 MB total**; `core.js` loads `assets/music/*.m4a`.
- **Demo re-recorded, no cheats.** `qa-shots/kagami-9.0-demo.mp4` is now a
  **complete unassisted run** played by the legal-input bot
  (`dev/demo-bot.js`): title → Mirror Hall → walk to Descent → 2-line cold open
  → 3-page dojo → Shrine arena → gates → draft → Bell Widow (with phase-2
  adds) → double boss draft → Bamboo arena → Tengu → double draft → Sanctum
  arena → draft → Mirror Thief (nine-tailed P2) → ending. 6:20, 1280×720
  H.264/AAC, no `setHp`/`killAll`/`damageBoss`; ending ledger: 60 kills,
  7 drafts, 114 gilt, 2 HP left, Moon +80. Poster: `qa-shots/kagami-9.0-demo-poster.png`.

## 2v. Round 17 — critique-r2 defect pass: rank-ups, arena pressure, finish

Response to `docs/kagami/game-design-critique-r2.md` (5.8/10):
- **Rank 2 reachable.** New shared `skill_cap(id)` rule (0..28 → 3, 29..40 → 1,
  41..47 → 2) drives drafts, shop, SPIRIT gate, all three events, Mystery Boon
  and debug grants. Owned rank-1 boons 41..47 now appear at rank 2 in drafts
  and every upgrade pool (new Blood test `round 17: omega boons 41..47 can
  reach rank 2 through normal play`, 38/38).
- **Arena pressure.** Periodic telegraphed red ground burst under the Keeper
  in arenas (3.2/2.95/2.7 s cadence by region, r 36/40/44, 0.72 s windup,
  dmg 1); enemy attack tokens raised to 3 melee / 2 ranged when the room is
  crowded. Adaptive sim now clears 19.4 s / 22.6 s / 25.5 s arenas and takes
  arena hazard damage in the sanctum; overall hit count 5 and HP 6/8 end.
- **Boss pacing.** HP 3000/3800/3900 (was 3300/4400/4600) to counter the added
  pressure and land adaptive fights nearer 60–90 s.
- **Gate pick on walk-through.** Ring dwell 0.8 s → 0.25 s so holding forward
  through the centre BOON ring selects the draft without stopping.
- **BUILD footer fits.** Controls line wraps inside the 426 px panel; passives
  area shifted up 8 px so nothing clips at the right border.
- Sim evidence: adaptive bot clears the full 7-draft run (60 kills, 5 hits,
  6/8 HP); `--policy=basic` dies to the Ink Tengu with the boss at ~107 HP.
- Note: `qa-shots/kagami-9.0-demo.mp4` was recorded on the R15/R16-lite build
  just before this R17 balance pass (no arena bursts yet); the full unassisted
  run is still reproducible with `node apps/kagami/dev/demo-video.mjs`.

## 2w. Round 18 — "Nine chambers": content scale, statuses, pacts, weapon Ω, boss patterns

Heavy pass against the r2 critique's top blockers (six-room volume, flat arenas,
shallow builds, shared weapon kit, thin boss patterns, no difficulty ladder):

- **9-chamber run.** Stages are `region*3 + [arena, arena, boss]`: 9 stages
  (bosses at 2, 5, 8), 10 drafts per run (BOON on six arena stages + chained
  double drafts after both bosses). Adaptive bot run grows to ~6:56 game time,
  114 kills, 10 drafts, 12 hits. Route map redrawn with 9 nodes in three act
  bands; all "of 6" UI/ARIA/death/ledger text updated to 9.
- **Three chamber variants per biome** (seed + stage deterministic, snapshot
  header[42]): v0 keeps 5/6/6 waves; v1 "Pilgrim's Court / Whispering Canes /
  Mirror Cloister" and v2 "Bell Procession / Cloud Stair / Throne of Glass"
  use new 6/7/7 wave tables and their own hazard language (v0 chase burst,
  v1 twin mirrored bursts, v2 expanding ring from the Keeper's feet). Variant
  name shows on the arena intro card.
- **Status families.** CHILL (slow), MARK (+25% damage taken from Petal Storm /
  Plum Rain / Glass Bell), BURN (DoT from Cinder Fan). Status pips above yokai;
  Mark amp also applies to bosses.
- **Duo pairing bias.** Owning one half of a duo guarantees its missing half in
  the next draft when legal, tagged `DUO PAIR`; the 3 duos are reachable.
- **Six events** (added Blood Forge, Lantern Riddle, Thread Tailor).
- **Weapon Ω identities.** Tessen Ω = 360° petal spin; Odachi Ω = crescent
  wave on every cleave; Katana keeps balanced arc + parry edge.
- **Boss phase-2 patterns.** Widow REQUIEM (double rings + 8 embers), Tengu
  CROSSING STORM (4 cardinal wave lanes), Thief THOUSAND CUTS (three-line gold
  fan).
- **Moonfall pacts I–III.** 3-tier ladder in flags bits 2–3 (+25% HP/speed and
  +25% Moon per tier); hub station cycles tiers; old boolean saves migrate.
- **Late-biome pressure:** sanctum enemy hits deal 2 petals (×1.5 rounded),
  bamboo/sanctum enemy cadence tightens (cd ×0.90 / ×0.80), enemy move speed
  +4% per biome, and sanctum arena hazards deal 2.
- **Sim baselines (seed 424242):** adaptive bot clears the 9-stage, 10-draft,
  114-kill run in 6:38 game time with 12 hits taken and 8/8 HP left; the
  light/cast/dash-only basic bot also clears after 10 drafts but takes 7:52
  and leaves 5/8 HP (it cannot use heavy/Ω/arts). Note: with ten drafts both
  policies can finish; the adaptive policy is ~16% faster and ends healthier.
- **Verification:** Blood 40/40, core-check 32/32, QA 86/86.

## 2x. Round 19 — horizontal meta: keepsakes, weapon aspects, RELICS station

- **Three keepsakes** unlocked in the Mirror (Fox Charm 70 Moon → start with
  Petal Storm rank 1; Mirror Lens 80 → Mirror Image rank 1; Bell Token 90 →
  Glass Bell rank 1). New hub station **RELICS** cycles the equipped keepsake
  (NONE → owned); flags bits 4–5 carry the choice; Opening Hand no longer
  overwrites a keepsake art.
- **Three weapon aspects** unlocked in the Mirror (Sakura Oath 100 → Katana L3
  fires a 12-dmg petal blade wave; Tempest Vow 100 → Tessen Ω cost −3 and
  chill light slow +0.4 s; Oni Vow 100 → Odachi heavy/cleave poise ×1.25 and
  crescent wave 14→18). Aspects are active whenever that weapon is equipped
  (flags bits 6–7), giving each blade an unlockable build identity.
- **Mirror panel** expanded to 11 rows in a compact 520×326 layout (linear
  rows, keepsakes, aspects); hub RELICS prop added with glow on the equipped
  charm; save/load migrates new meta fields with ownership validation.
- **Verification:** Blood 41/41 (new keepsake/aspect test proves all 3 relics,
  Opening Hand non-overwrite, Tessen Ω cost/chill, Odachi poise 1.875 and
  Katana aspect blade wave), core-check 32/32, QA suite re-run.

## 2y. Round 20 — health-economy & critique-r3 hotfix pass

Response to `docs/kagami/game-design-critique-r3.md` (6.2/10):
- **No free clear heals.** Removed the automatic +1 petal on every arena clear
  (`settle_arena_clear`) and every boss kill (`kill_boss`). Recovery is now a
  choice (Rest/Moon gates, events) or an earned boon (Moon Vow, Mirror Heart).
  Result: the light/cast/dash-only basic bot now **dies at stage 5 to the Ink
  Tengu** (6 hits, 75 kills, 230 s), while the adaptive bot still clears all 9
  stages / 10 drafts / 114 kills in 6:38 with 12 hits and 8/8 HP (its sustain
  comes from drafted Moon Vow + Mirror Heart).
- **Migration fixes:** title CONTINUE region label now uses `floor(stage/3)`
  (no more wrong Act at boss stages 2/5); SR gate copy says 0.25 s; Ω/° glyphs
  replaced with OMEGA/360 in display strings; Mirror help line moved inside
  the 520×332 panel.
- **Demo refreshed:** `qa-shots/kagami-9.0-demo.mp4` is now the full unassisted
  **9-stage / 10-draft / 114-kill** run (6:19, 378.9 s, 1280×720 H.264/AAC,
  adaptive legal bot, no cheats; recorded on the R19 build just before the
  R20 heal removal; new poster `qa-shots/kagami-9.0-demo-poster.png`).
- **Verification:** Blood 41/41, core-check 32/32, QA suite green.

### Demo video

`qa-shots/kagami-9.0-demo.mp4` (6:19, 378.9 s, 1280×720, H.264/AAC, 79 MB;
AAC loop bed from the in-game music) — recorded live in real-time via
`apps/kagami/dev/demo-video.mjs` (Playwright video capture + ffmpeg) using
`apps/kagami/dev/demo-bot.js` only (read public snapshot, send legal inputs,
no setHp/killAll/damageBoss): title → Mirror Hall → walk to Descent → 2-line
cold open → 3-page dojo → 9-stage run (3 biomes × arena/arena/boss) with one
of three chamber variants per biome, 10 boon drafts, statuses, new boss
phase-2 patterns, gates, boss fights and the ending. Final ledger: 114 kills,
201 gilt, 4/8 HP, Moon +80. Poster: `qa-shots/kagami-9.0-demo-poster.png`.
Verify parity with `node apps/kagami/dev/demo-sim.mjs` (adaptive clears the
full run; `--policy=basic`, light/cast/dash only, dies at the Ink Tengu on
stage 5).

