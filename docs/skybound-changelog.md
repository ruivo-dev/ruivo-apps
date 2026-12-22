# SKYBOUND — progress & changelog

The player-facing progress log for SKYBOUND. The orchestrator updates this
file on every merge/release. Release versions live in
`apps/skybound/version.js`; the root `CHANGELOG.md` gets an entry at first
deploy. Design: [skybound-design.md](skybound-design.md) ·
Backlog: [INDEX.md](backlog/INDEX.md) (filter `SB-*`).

Last updated: 2026-12-22 · Current version: **2.0.0** (STREET BRAWLER rebuild, **live** at apps.ruivo.dev/skybound)

## 🥊 v2.0.0 — STREET BRAWLER (2026-12-22)

User verdict on 1.0.0: the flying game is not decent — the hero just flapped
its legs, the screen was unreadable, the gameplay was the wrong thing.
Chosen replacement: a **side-scrolling comic-ink beat-'em-up** in the same
`/skybound/` slot. Flight code deleted (`hero.js`, `hero-model.js`,
`world.js`, `post.js`, Three.js vendors, GLB hero assets). New spec:
[skybound-brawler.md](skybound-brawler.md).

- **SB-057 sim core** — `game.js` (pure, deterministic, seeded): lock-on
  lanes `x 0..6760`, `z 0..100`; 3-hit jab→cross→uppercut chain; dash with
  0.26 s i-frames; grunts / bottle throwers / super-armor bruisers; four
  arenas with waves, clear → GO → walk to the next street; boss **The
  Warden** (slam, charge into wall-stagger, uppercut stagger, phase 2 at
  50% HP with shockwaves); combo/score/KO/clear/time bonuses under the API
  cap; all contract events. 22/22 Node tests (`test/game.test.mjs`).
- **SB-058 art** — `art.js`: procedural Canvas vector comic art. Nova
  (blue suit, yellow cape, red gloves/boots, ink outline) with grounded
  run cycle and keyed jab/cross/uppercut/dash/hurt/down/win; grunt (bandana
  + green jacket), thrower (purple hoodie + bottles), bruiser (huge
  shoulders + tank), boss Warden (navy/gold armor, phase-2 cracks); every
  state incl. spawn, wind-up telegraph, launched, down, getup, dead,
  charge, stagger. Contact sheet reviewed (`art-sheet.png`).
- **SB-059 street + FX** — `street.js`: 1280×720 comic street across four
  arenas (5th & Hero / Market Street / The Docks / City Hall) with
  parallax sunset, ink storefronts, signs, lamps, trees, crane, water,
  city hall columns + banners; calm walk band `y 474..624`; pre-rendered
  layers. `fx.js`: POW/BAM/THWACK/SOCK starbursts, KO bursts, dust,
  shards, dash afterimages, boss slam/charge/shock FX, win confetti,
  reduced-motion + high-contrast aware.
- **SB-060 shell** — `index.html`, `styles.css`, `meta.js`, `audio.js`:
  bold comic-cover menu (SKYBOUND / STREET BRAWLER, No. 12, 25¢, NOVA
  burst, hero code), live attract scene behind it, compact HUD (NOVA HP,
  pause, SCORE, TIME, combo, boss HP, GO→), touch stick + STRIKE/DASH,
  pause/settings/results panels, portrait rotate gate, 3 settings (mute,
  reduced motion, high contrast), WebAudio-only SFX + ~118 BPM arcade
  music loop, simplified meta (kept `dailySeed`).
- **SB-061 integration** — new `main.js`: fixed-step loop, 8-way keyboard /
  pad / touch input, camera follow in travel gaps, z-sorted render with
  street → fighters → projectiles → FX → foreground → overlay, HUD sync,
  event→sound/FX/banner mapping, daily leaderboard (`net.js` kept),
  results/best/AGAIN, pause, attract mode; portrait phones get a full-screen
  rotate gate that freezes the sim. Flight code deleted (no Three.js).
  35/35 sim tests (worker 22 + contract 13), 24/24 CDP checks desktop +
  mobile landscape/portrait, zero console errors. **Live**: Pages run
  `51144284984`, `SKYBOUND_VERSION = "2.0.0"`.
- Portal card refreshed: "Comic brawler" / new thumbnail (`portal/shots/skybound.webp`).

### Retrospective note
v0.4–v1.0 (flight) is preserved in git history and below; it is no longer
shipped. Same app slot, new game.

## 🚀 v1.0.0 — arcade release (2026-12-21)

- **SB-056 controls final simplification** (`321f2f5`, merged): three
  verbs only - steer (WASD ≡ arrows ≡ left stick ≡ touch, 0.09s ramp),
  dash (Space/Shift/pad/touch), strike (J/click/pad X/touch). Assist
  selector, pity ramp, boost/brake keys, mouse-aim paths and dead hints
  deleted; settings trimmed to mute/reduced-motion/colorblind/contrast.
  29/29 CDP checks, ring 1 in ~1.05s with no input, zero console errors.
- SKYBOUND 1.0: playable, deployable, and small enough to stay fun.

## 🚀 v0.13.0 — ARCADE STRIP (2026-12-21)

User direction: strip to a tight arcade mini-game. SB-054 + SB-055:
- **Main flow** (`d6b06b6`): one mode, one TAKE OFF, HUD = score/timer/
  boss HP, simple results (score/best/AGAIN), mode selector, contracts,
  gear pick, shop, quest/citizen wiring and mission leftovers deleted.
- **World** (`67e71b9`): one 18-ring line into the boss arena, districts
  demoted to backdrop, 2 pursuers max, hazards only in the arena, fewer
  props. Corridor guarantees, boss, colliders, atmosphere kept.
- ~3,400 lines removed; build clean; boot smoke test with zero console
  errors. A final controls pass is queued before 1.0.0.
- Both worker threads failed mid-run; their work was preserved and merged
  by the orchestrator after build verification.

## 🚀 v0.12.0 — COMIC-INK OVERHAUL (2026-12-20)

R3 complete (SB-049..053): ink-edged, posterized, halftoned post pipeline
with comic presets; comic city palette/props/billboards + citizens, quest
markers and boss towers API; comic hero v4 with ink shell, bold
proportions and land/run/jump verbs; comic-cover title and HUD lettering
with POW bursts; and the action layer - rooftop land/run/jump, citizen
rescues, 3-step quest chain - all wired into the live game.

## 🚀 v0.11.0 — R2 complete (2026-12-20)

- **SB-046 audio mix v2** (`16812bc`+`fcdae7c`, merged): `Sound.setFlowTier(0..3)`
  driven by Flow/Overdrive/Link (score opens on Overdrive, tightens with
  Link; speed bands remain fallback), boss duck layered under the new
  tiers, music/sfx/ui bus balance against the final event set,
  reduced-motion stingers. 96/96 fake-audio + 24/24 wiring checks,
  peak ≤ 0.95, voice cap respected.
- **R2 plan (SB-039..047) is now fully implemented and deployed.**

## 🚀 v0.10.1 — encounter pacing (2026-12-20)

- **SB-045** (`52ad20a`, merged): run builds in three beats — storm front
  at 40s (aimed lightning cadence), hunter pair at 60s, boss gate beacon at
  80s with the Warden armed once you enter its arena. Fairness rule:
  damage only after a visible/audible telegraph, zero offscreen hits.
  Pursuers still gated behind the first smash. 23/23 harness checks with a
  scripted 90s run hitting the beats and win/lose boss paths.
  Recovery note: original thread failed mid-run; its scaffold was salvaged
  and the recovery thread finished + proved the work.

## 🚀 v0.10.0 — R2 rebuild + boss fight (2026-12-19)

SB-037..044 + SB-047 merged: boss fight (Storm Warden, HUD/strikes/
telegraphs/phases/victory), control spec v4 (one intent model, swept
capture, assist tiers, HUD budget), world readability (shaped course,
guide ribbon, gateway), hero v3 (silhouette, 2 draw calls, 100ms yaw),
fun loop v2 (Flow/Overdrive/Link, results v2, missions removed), photo
filters. Remaining R2 items: SB-045 encounter pacing, SB-046 audio mix.

## 🚀 v0.9.0 — REDESIGN release (2026-12-19)

R1 complete (SB-028..032): flight v3 + pointer-lock aim + banked chase cam
+ shadows/ACES; environment v3 (layered skyline, landmarks, street atlas,
atmosphere); cockpit-glass HUD/title; post pipeline (bloom, grade,
aberration, vignette, grain) wired with quality tiers; VFX v2; dash grade
kicks and reduced-motion respect. 23/23 wiring harness; fog shifts
verified per district; mobile low tier verified.

## 🚀 v0.8.0 — gameplay wave (2026-12-19)

Wave 5 complete: pursuit drones (SB-023) with full reactions wired
(SB-027): proximity warnings, contact hits (knockback/combo reset/−50/
i-frames), speed dodge bonuses; storm FX pack live (lightning flash
replaces the CSS overlay, rain splashes, ring shatter, dash afterimages,
combo bursts at 3/5/7/9); hero stunt poses + victory on game over
(SB-024); settings panel with persisted accessibility options
(SB-026/027). SB-027 harness 37/37, zero console errors in both modes.

## 🚀 v0.7.0 — feel wave (2026-12-19)

All of wave 4 merged and verified: adaptive synth soundtrack (SB-018),
game modes + Storm Rush survival (SB-020), hero model v2 (SB-022), storm
quarter + hazards (SB-019), unified controls (SB-021: WASD≡arrows≡stick,
auto-cruise, brake-first down, 0.13s ramp, tuning consts at top of
main.js; 24/24 harness, brake cruise→stop 0.485s). Plus 27 vendored
agent skills.

## 🚀 v0.6.0 — content wave (2026-12-19)

- **SB-016 sunset district** (`f5dd3a3`): west band of the canyon, 3 warm
  tower families, low roofs (9–30u), own 9-ring amber/rose chain inserted
  after core ring 13, +billboards/crates/drones. Core sequence untouched
  (all 16 original ring positions identical). 7-seed kinematic collision
  sweep: 0 tower hits, 2000 collides = 2.1ms. A 179° hairpin in v1 was
  caught by the harness and fixed before review.
- **SB-017 photo mode** (see previous entry).

## 🚀 v0.5.0 — online live (2026-12-19)

- **SB-015 online wiring** (`096e861`): daily leaderboard panel (top-5 +
  rank + pilot name), 10Hz ghost recording, translucent ghost racer
  replaying the board-top run. Fake-fetch harness 17/17, offline graceful.
  Backend per-game partition still pending (docs/skybound-online.md).
- **SB-013 sky** + **v0.4.0 SB-012 feel** included in this deploy line.
- Next wave filed: SB-016 sunset district (world), SB-017 photo mode +
  meta tidy (main/meta) — dispatched in parallel.

## 🚀 v0.3.1 — perf & feel QA (2026-12-19)

- **SB-009** (`ce9ed33` tip, 9 fix commits): mobile DPR tier 1.5 (+37% fps,
  fill-bound confirmed), camera feed-forward (hero 55px→126px tall at
  cruise on 390×844, cape readable), hot-loop cuts (fx particles, wind
  events, input allocs, HUD writes), audio unlock, Timer migration,
  bug sweep clean (blur/resize/storage-throw). Ring 1 at 1.15s verified.
  Follow-ups filed: SB-012 (keyboard feather hint + dynamic res), SB-014
  (daily leaderboard/ghost client).

## 🚀 v0.3.0 — wave 2 tuning (2026-12-19)

- **SB-006 gameplay tuning** (`3839d7a`+`a3d06c3`): scoring ramp ×1…×11
  effective, near-miss pays without raising chain (anti-farm), rotating
  20-second missions (rings/smashes/near-misses/rescues, ◆10–25 bonuses),
  last-10s **Frenzy ×2 shards**, gentle difficulty climb in world layout.
  Screenshot + CDP-verified (missions HUD, frenzy banner, game over).
- **SB-011 shop layout** (`4a6270d`): panel clipping on short/narrow
  screens fixed; all 3 upgrade cards visible at 0 shards, desktop+mobile.
- **SB-010 cape** (merged earlier): streaming trapezoid cape, dash snap.

## 🚀 v0.2.0 — first flight (2026-12-19)

Vertical slice complete and verified end-to-end (headless Chrome smoke:
menu renders, auto-play reaches hero+city+rings in-world, no console crash;
mobile 390×844 menu verified). Portal card added; root `CHANGELOG.md` gained
a SKYBOUND section. Known issues filed: SB-011 (shop cards clipped on
desktop / text overflow mobile), SB-010 (cape bunching).

## ✅ Implemented (merged to `skybound`)

- **SB-050 comic city + action API** (`4fa4f1c`, merged): flat bright comic
  palette, chunky rooftop props, canvas comic billboards, halftone ground;
  `world.citizens` + `onCitizen` (bounded ≤4), `setQuestTarget({pos,kind})`
  comic marker, boss tower beacons. 7-seed corridor guarantees hold,
  draw calls ≤18, zero-alloc.
- **SB-051 comic hero v4** (`c996ab8`, merged): toon-band shell + inverted
  hull ink outline (3 draw calls), bold palette, exaggerated head/hands/
  feet; `grounded`/`jump()`/`land()` verbs with run/land/jump poses.
  Harness 20/20 contract + 14/14 verbs.
- **SB-052 comic cover UI** (`cbf7767`, merged): title screen as a real
  comic cover (masthead, issue number, price, "approved by the sky code",
  barcode), comic HUD lettering, `.pow` burst contract, panel-grid
  results, comic settings. All main.js DOM ids preserved, desktop+mobile.

- **SB-049 comic-ink post** (`987e659`, merged): depth+normal ink edge
  pass, posterize (5 bands), halftone, paper tint/grain, `COMIC_PRESETS`
  (`ink`/`inkNeon`/`sunsetInk`) + `setComic()`, display-space print pass,
  transparent objects skipped in the ink prepass, quality-tier aware
  (low = no halftone). Verified on the real scene at 1280×800 and
  390×844. Wiring to the live game = SB-053.

- **SB-043 hero v3** (`974d2d2`, merged): merged GLB shell into one
  SkinnedMesh + helmet dome, wraparound visor, V-crest, pauldrons, chest
  gem; palette remap + fresnel rim via onBeforeCompile; **2 draw calls**
  (≤3 target); twin-tail cape with pleats at 15 Hz normals; flight v4
  P-controller on §2.2 only — **90% yaw authority at 100ms**, min turn
  radius **7.63u**. 36/36 harness, contract 20/20. Fallback hero kept.

- **SB-047 post v3** (`e3a45d3`, merged): photo filters (`FILTERS`:
  neon/noir/sunset/storm/clean) via grade-only switching (zero reallocs,
  `null` restores base), letterbox mask in the composite shader (21:9
  verified pixel-exact), FXAA-lite final pass (luma-clamped), stats
  extended. Photo-mode UI wiring = SB-044/next main item.

- **SB-042 control spec v4** (`f797cc0`, merged): ONE intent model
  `{ix,iy,boost,brake,dash}` (contract frozen in main.js header) — mouse/
  right-stick move the camera only; W/S/A/D steer, Shift boost, Ctrl brake,
  Space dash; camera v4 (bank 0 while steering, path framing, FOV 50–78,
  shake ≤0.35, tower pull-in); swept ring capture (no tunneling, radius
  per assist tier 3.0/3.4/3.8); assist OFF/LIGHT/STRONG with pity ramp;
  touch stick math; HUD cut to 4 in-flight elements. 14/14 CDP checks.
  Follow-ups: hero response params (to SB-043), assist setting into meta
  (SB-044), legacy input bridge removal after SB-043.

- **SB-040 world readability** (`d7902e2`, merged): course shaping solver
  (max step 29.8u, max turn 54.5°, 0 tower hits across 7 seeds; was
  47–53u/63–72°), authored Hermite spawn funnel, next-3 ring emissive/scale
  hierarchy + dashed guide ribbon (1 instanced draw), first pursuer gated
  behind first smash, storm gateway landmark, facade glow unified per
  district, far band dimmed. 14 draw calls static city, heap flat.
  NOTE: core-ring bit-identical invariant intentionally retired (old
  course was the defect); per-seed determinism proven.

- **SB-041 feedback juice v3** (`acdfea8`+`a868c78`, merged): input
  micro-feedback (thrust puff/brake flare/turn streak, 1 shared instanced
  draw hidden when idle), pickup escalation tiers 0–4 with audio layers,
  distinct event signatures, 4-voice SFX cap with priority stealing,
  speed-band music with hysteresis, `setMix({music,sfx,ui})` and a hard
  0.95 master ceiling. 104/104 harness, heap +128 KiB over 20k effects.
  Main wiring of exact input audio = follow-up in SB-042+.

- **SB-038 hero asset** (`7a32a5a`, merged): real rigged+animated CC0 hero
  (KayKit Adventurers 2.0 Mage, CC0, license saved) at **0.56 MB**
  `hero.glb` with one 512 atlas; vendored r187 `GLTFLoader`; new
  `hero-model.js` (one AnimationMixer, chest-bone cape anchors); 9 clip
  states with 0.15s crossfades (idle/cruise/climb/brake/dash/kick/punch/
  hit/victory); procedural fallback proven (94/94 harness both paths);
  all hero contracts + verlet cape preserved; mixer 0.004 ms/frame.

- **SB-037 boss-fight wiring** (`44846af`, merged): BOSS HUD (segmented HP,
  phase pips), strike input (J/click/gamepad X/touch STRIKE) → damage via
  `strikeContact` with hitstop/i-frames/hit ticks, telegraph edge warning,
  slam hit (−150, knockback) vs dodge (+150), phase banner + grade flash +
  thunder, victory (bossDefeat, +2000, WARDEN DOWN), Classic gating.
  31/31 CDP checks, zero console errors. Deploys with v0.10.0.

- **SB-039 R2 redesign spec** (`6413df7`, merged): harsh evidence-based
  teardown + control spec v4 (tuning table), fun loop v2 (flow/overdrive/
  link, reward cadence, cut list), art fixes, implementation plan, and a
  10-criterion rubric. **Current 47/100 (avg 4.7) → target ≥80.** Worst:
  player silhouette 3, control clarity 4, fun-in-10s 4. Headline bugs:
  three steering models fighting, invisible 2.8u ring capture inside a
  2.4u torus, 17.4u min turn radius, camera banking while aiming.
- **R2 implementation plan filed:** SB-042 (main: controls/camera/capture/
  assist/HUD), SB-043 (hero v3 silhouette), SB-044 (loop/results/meta),
  SB-045 (encounters/boss pacing), SB-046 (audio mix). Dispatch as files
  free up (SB-037/038/040/041 in flight).

- **SB-034 Storm Warden (world-side)** (`cc280b1`+`88354f6`, merged):
  procedural boss with counter-rotating shield rings, fins, eye halo;
  arena centered on the storm ring chain; documented `world.boss` API +
  `onBossEvent("telegraph"|"slam"|"phase")`; 3-phase machine from hp01;
  pooled ground-ring + beam telegraphs. 7 seeds bit-identical rings,
  120s/seed no NaN, no-clip, 2000 collides 0.8–0.9ms. Wiring = SB-037.

- **SB-033 post v2** (`52339ab`, merged): runtime `setQuality` (rebuild only
  on change, old targets disposed), `getStats()` API, photo capture renders
  through the composer (PNGs include bloom/grade), RT memory cap per tier
  (DPR2 high: 72.7 MiB GPU vs 207 uncapped; phone 37.4 MiB), dynamic tier
  follows dyn-res with 3s hysteresis. 22/22 harness, no texture leak.

- **SB-035 boss VFX kit** (`b47482e`+`59886f4`, merged): `bossCharge(pos,t01)`
  tendrils, `bossSlam(pos,radius)` double ring + dust + debris + kick,
  `bossPhaseShift(pos,phase,onGrade?)` with post-grade callback,
  `bossDefeat(pos)` 3-burst sequence + embers; Sound `thunderSting`,
  `bossHitTick(combo)`, `setBossIntensity` (pad duck + drone). 76 checks,
  heap +0.19MB over 20k effects, reduced-motion + quality aware.

- **SB-036 hero combat moves** (`9df7aef`, merged): `playStrike` punch/kick/
  dive with windup→contact→recover, `strikeContact` 60ms window (one edge),
  `hitstop(ms)` (pose frozen, cape flows), punch→punch→kick chain within
  0.5s, strike precedence over barrel roll. 86/86 harness checks, zero-alloc.
  Wiring = SB-037.

- **SB-029 environment art v3** (`5108391`+`5108391`, merged): 3 instanced
  tower silhouettes w/ facade atlas (12 window patterns, per-instance
  tint/glow), far silhouette band, 4 hero landmarks flowing with the course
  (spawn arch concentric with ring 1, megatower, skybridge, hovering titan
  sign), street atlas v2 on one vertex-tinted ground, rooftop kits, lamp
  pools, `world.atmosphere` per district, shadow flags. 12 draw calls
  city+landmarks, 7-seed sweep 0 hits, 2000 collides 1.1ms, zero-alloc.
  Wiring = SB-032.

- **SB-028 flight/camera/input v3** (`bb6e231`, merged): velocity-target
  flight with yaw+bank and limited pitch, `hero.forward`; pointer-lock
  mouse aim (+HUD chip, Esc), W throttle / S brake, gamepad+touch v3;
  spring chase camera with look-ahead, bank, bounded FOV, per-frame tower
  pull-in; ACESFilmic + sRGB + PCF shadows with hero-following sun
  frustum. 35/35 CDP checks, 60s audit 3633 frames 0 tower hits, 60fps
  with shadows. Note: r187 removed PCFSoftShadowMap → PCF+radius.

- **SB-030 HUD/menu redesign** (`1d2fddd`+`7451069`, merged): "cockpit
  glass" UI v2 — single score/time/mode capsule, shard+best pills, icon
  row, mission card, stacked combo badge, segmented dash ring with READY,
  safe-area + high-contrast variant; title with layered-glow wordmark,
  mode tabs, launch order, kbd-chip legend; results hierarchy; settings
  with custom sliders/toggles. 63/63 DOM ids preserved, 0 page errors.

- **SB-031 post pipeline + VFX v2** (`fe834f2`, merged): new core-only
  `post.js` composer (HalfFloat RT → bright pass → blur mips → composite
  with ACES grade, edge-weighted aberration, vignette, animated grain,
  quality tiers, reduced-motion aware; one full-screen quad, no examples
  imports). `fx.js` v2: tapered speed lines, impact spark cones, dash
  chromatic smear, storm motes, `setQuality`. 95/95 fx checks + 19/19
  browser post checks. **SB-032 wires it into the render loop.**

- **SB-023 pursuit drones** (`a0a5f8b`+`aad0566`, merged): hunting saucer
  drones with steering AI (accel 36, max 25–28 u/s vs hero cruise 33),
  orbit standoff, tower avoidance, ground danger decals, documented
  `world.pursuers` API, pool capped at 6, spawn cadence tightens with run
  time. 60s sim clean, 2000 collides 1.42ms. Reactions wired by SB-027.

- **SB-024 hero stunts v3** (`488b7e8`+`c4f50b7`, merged): dash barrel roll
  (strafe-correct direction, 0.35s), climb tuck, dive streamline, hard-turn
  bank with inside-arm tuck, additive `playVictory()` pose. 20/20 contract
  checks, cape untouched. SB-027 wires `playVictory()` on game over.

- **SB-025 storm FX pack** (`f05ce2f`, merged): additive pooled effects —
  `lightningFlash` (reduced-motion aware), rain splashes, ring shatter
  (14 torus fragments, instanced), dash afterimages, combo milestone
  bursts. 63 harness checks, heap +0.08MB over 30k effects, caps bounded.
  SB-027 wires the calls from main.

- **SB-026 settings schema** (`deccec6`, merged): meta v2 with settings
  (sensitivity, invertY, reducedMotion, colorblind mode, FOV, highContrast),
  clamped `getSetting`/`setSetting`, colorblind-safe ring palettes
  (Machado-verified, min ΔE ≥33.6 vs base protan 1.9), v1 saves migrate in
  place. 23/23 Node checks. UI wiring = SB-027.

- **SB-019 storm quarter** (`a326107`, merged): east-band violet/slate
  district with taller spires, 220-quad instanced rain, 9-ring storm chain
  inserted after core ring 5 (core rings exact across 7 seeds), documented
  `world.hazards` API `{pos,radius,ttl,id}` with pooled bolt + flash light,
  feathered ground edges at x=±74. 7-seed sweep 0 hits, 2000 collides 1.1ms.

- **SB-020 game modes** (`1f3895d`, merged): Classic (90s) / **Storm Rush**
  (60s lightning survival) with mode selector, per-mode bests (legacy
  `best` migration), HUD mode chip, strike hit = knockback+combo reset
  −50, near bolt +100, gamepad photo orbit. 38/38 browser harness + 24/24
  meta tests.
- **SB-022 hero model v2** (`563d953`, merged): full caped-hero rebuild —
  helmet + cyan visor + hair, shoulder pads, gloves, boots, belt gem,
  chest badge, thruster pack, grouped joints, hover bob. Procedural (no
  CC0 asset: none ships cape/flight rig). Cape pins moved to new
  shoulders, physics untouched, 30/30 contract harness.
- **27 vendored agent skills** (`6e86c8b`): MengTo/Skills MIT set in
  `.opencode/skills/` (three.js game dev, character rig, cloth, VFX, perf).

- **SB-018 sound depth** (`2c9b46a`+`45589e2`, merged): adaptive 4-bar synth
  score (Am–F–C–G, 120bpm) — pad always, bass/drums from speed, arp from
  combo; master limiter (compressor + tanh soft-clip); one lookahead
  scheduler that survives tab throttling; mute silences all. 38/38
  fake-audio checks, zero per-frame node allocs, backward-compatible API.

- **SB-017 photo mode** (`6182386`, merged): F/button freezes sim, orbit
  cam (drag/wheel/pinch/keys), HUD hides, Capture downloads clean PNG
  (render-on-demand, zero steady-state cost), resume restores chase cam
  exactly. Feather-hint flag migrated into meta schema. 22/22 harness.
  Optional follow-up: gamepad orbit in photo mode.

- **SB-013 sky dome** (`2be87cf`, merged via recovery thread): procedural
  gradient dome + sun glow + cloud wisps, fog-matched horizon (#b9c6bd),
  follows hero, zero alloc. Screenshot-verified in-game.

SB-015 online wiring has pushed its first commit (`096e861`) — review/merge
in progress as of this entry.

- **SB-012 feel** (`5c6555b`+`1339c5d`, merged): keyboard axis 150ms ramp
  (taps nudge, holds climb; ring-1 by binary feather in CDP sim), first-run
  "tap W gently" hint (own localStorage flag — schema home TBD), dynamic
  resolution tier on mobile (1.5→1.25→1.0 by frame time, desktop untouched).
  19/19 CDP checks, zero console errors.

- **SB-014 online client phase 1** (`7b425ab`, merged): new `net.js` —
  daily-seed leaderboard + 10Hz ghost record/replay mirroring Lumen Drift
  patterns, curl-verified against live api.ruivo.dev (see
  [skybound-online.md](skybound-online.md)). Backend delta still needed
  (per-game partition; LD `seconds` bound rejects SB scores so client omits
  it). Wiring into the loop = SB-015 (after SB-012).

- **SB-010 cape polish** (`36c950b`+`bfd3503`, merged): root cause was
  absolute-velocity damping acting as headwind; now relative-velocity
  damping, wider/longer trapezoid cape, sag/wind retune, traveling ripple.
  Screenshot-verified cruise/dash/turn (cape 37×35px blob → 54×68px clear
  streaming shape). Hero still small at chase distance = camera item for QA.

- **Playable scaffold** (`863c218`): menu → 90-second run → game over →
  shards banked. Three.js 0.187 vendored, zero-build ES modules,
  `scripts/build.sh` verified (`dist/skybound/` builds clean).
- **SB-005 meta/upgrades** (`7593f0a`, merged `b5b796e`): versioned
  localStorage schema with corrupt-save migration, shards bank, three
  upgrades ×3 levels (thrust / dash cooldown / magnet), top-5 leaderboard
  with dates, daily seed. Pure logic, Node-tested.
- **SB-003 city world** (`2eab302`, merged): instanced neon canyon city
  (3 draw calls for towers), seeded 16-ring course (first ring 2.6s from
  spawn), 12 smashable billboards/crates, 5 rescue drones, AABB colliders
  with spatial broadphase. Headless-verified: callbacks fire once, sphere
  pushed out of towers/ground/bounds, 2000 collide calls in 0.8ms.
- **SB-002 hero + cape** (`ff3869b`, merged): spring-damper flight model,
  dash with cooldown, procedural hero (streamline/kick poses), verlet cape
  with velocity wind + dash snap. Recovery-committed after the original
  thread crashed pre-commit; known follow-up SB-010 (cape reads bunched at
  shoulders — polish in wave 2).
- **SB-004 FX + audio** (`8023ba6`, merged): pooled particles (zero-alloc
  bursts), shockwaves, debris, speed lines; full WebAudio synth — pickup
  ladder rises with combo (508→1521 Hz), dash whoosh, smash, rescue, wind
  loop. Recovery-committed; SB-001 wires `setSpeed01/setWind/smashFX/
  dashKick/nearMiss` hooks (steered).
- **SB-008 asset research** (`8847740`, merged): CC0 shortlist with license
  proof ([skybound-assets.md](skybound-assets.md)). **Decision: keep the
  procedural hero + instanced city** — no CC0 rig has a flight cape;
  exception pre-approved: Poly Haven 1k HDR sky for reflections.
- **Integration fix**: vendored `three.core.min.js` (0.187.0) alongside
  `three.module.min.js` — the module imports it; without it the game 404s
  in-browser. Caught by SB-003, fixed by orchestrator on merge.
- **Release tracking** (`634d162`): `apps/skybound/version.js` mirrors the
  Lumen Drift pattern — orchestrator bumps version + changelog on deploy.

## 🚧 In progress (threads running)

| Item | Work | Branch | Thread |
|---|---|---|---|
| SB-009 | Perf & feel QA: mobile fps budget, hot loops, bug sweep | `sb9-qa` | dispatched wave 3 |

Wave 1 complete: SB-001 shell merged (`79dad7c` tip — incl. SB-004 FX hook
wiring + two merge-compat fixes: world `taken` guard, inverted dashCd).
Follow-up already queued into SB-001 from SB-005: wire `multipliers()` +
`buyUpgrade` into the on-screen upgrade shop.

## 📋 Planned (backlog, dispatch order)

- **SB-006 — Gameplay tuning** (wave 2, after wave-1 merges): scoring ramp,
  near-miss bonuses, rotating 20-second missions, last-10-seconds frenzy.
- **SB-009 — Perf & feel QA** (wave 3): mobile fps budget at 390×844,
  first-60-seconds fun check, allocation/hot-loop sweep.
- **SB-007 — Portal + first deploy** (wave 3): portal card, root
  `CHANGELOG.md` entry, merge `skybound → main` → live at
  apps.ruivo.dev/skybound. **Version target: 0.2.0 “first flight”** (vertical
  slice: all wave-1 modules playable together).
- **Post-launch candidates** (become SB items from thread feedback):
  CC0 hero swap if SB-008 finds a winner, ghost replays / daily-seed
  leaderboard (backend patterns exist in Lumen Drift LD-008/LD-037),
  new districts/biomes, photo mode.

## How this file is maintained

Orchestrator rule (also in the 45-minute orchestration tick): on every
merge, move the item from *In progress* to *Implemented* with its commit
SHA, bump `apps/skybound/version.js` at deploy time, and trim stale
follow-ups into real `SB-*` backlog items.
