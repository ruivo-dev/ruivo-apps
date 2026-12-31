# Changelog

All notable app changes, newest first. Each app also keeps its own changelog
in `apps/<app>/version.js`; bump both together when deploying.

## Hoshi Hop: Gloomfall — Nightfall (2026-12-31)

- **Nightfall redesign**: the pastel shrine becomes a dark blood-moon night. New Clay-baked Nightfall kit (`gloomfall-kit.glb`) with moonlit obsidian islands, dead trees, thorn bushes, grave lanterns, tombstones, candles and glowing spirit shrooms; dark Gloomlings; an **eclipse Star Lantern** with crimson halo and eclipse disc; crimson rift portals; and shadow springs (`gloom-spring`). The Three.js host adds a procedural blood-moon/stars sky shader, starfield stars, darkened clouds and far islands, ember motes, vignette, and a Cinzel Decorative display face (SIL OFL).
- **Modest skills replace Bloom/Hanami Burst**: `Q` **Crescent Slash** (Lv 1 start: forward arc, 1 dmg, 2.5 → 2.0 s cooldown, 2.0 → 2.6 m reach), `E` **Foxfire** (unlock: 2–4 seeking wisps, 1 dmg each, 3.8 → 3.1 s cooldown), `F` **Spirit Bell** (unlock: stuns 1.1 → 1.4 s in 2.0 → 2.6 m, **0 damage**, 8.5 → 6.9 s cooldown). All max Lv 3 and scale modestly; stomp ring is deliberately short (1.25 → 1.38 m).
- **Vampire-Survivors-style platforming loop**: killing enemies drops soul motes (2 drops = 1 mote); motes pull in, fill XP, and level-ups pause for a **3-card boon draft** (keyboard `1/2/3`, click, tap or gamepad). Draft pool: Crescent, Foxfire, Spirit Bell, Heavy Stomp, Fleet Step, Soul Magnet, Lantern Ward, Quickening; maxed cards never appear. HUD gains XP bar, level badge and three cooldown skill chips (also tappable on touch).
- **Blood core rewrite (0.0.25 → WASM)**: 11/11 tests green; new 7,024-float snapshot (768 enemies × 8, 48 motes × 5, 96 events × 6), `gf_pick` draft resume, skill input bits, stun timers. Balance: 7 lantern lights, 2.4 s drain, 0.75 s ward; waves 20/26/34 s with budgets 105/250/400 and caps 96/190/230; Bloaters 3 HP split into 4 Crawlers.
- **QA (`scripts/test-hoshi-hop.mjs`)**: 22/22 — load + real-keyboard move/jump/Q cast, idle loss + Same-seed retry, full autopilot win on seed 101 (88.5 s, 7/7 lights, level 15, 55,350 score, 964 kills, 14 drafts), 720-agent stress wave at 60.1 fps vsync (0 frames > 33 ms, 976 calls, 3.74 M tris) and mobile touch move/jump/Crescent tap. Refresh QA screenshots, portal shelf shot and card copy.

## Hoshi Hop: Gloomfall — First Flight (2026-12-31)

- **New game at `/hoshi-hop/`**: Hoshi guards the Star Lantern from a Gloomling swarm across three waves on a procedurally assembled floating shrine. Stomp chains, spring blooms, splitting Bloaters, flying Flutterers, a full-Bloom **Hanami Burst**, lantern lights, finish-screen stats, seed sharing (`?seed=N`), retry/new-seed buttons, keyboard + gamepad + touch controls and a mobile rotate hint.
- **Entire simulation in Blood 0.0.25 → WebAssembly**: 44.7 KB zero-import `game.wasm` owns seeded arena generation, platformer physics, platforms/springs/respawns, up to 720 concurrent Gloomlings in 768 slots (lane walking, hop arcs, flying, draining, splitting), stomp rings, combo/score, Bloom/Burst, wave pacing and win/loss. 9 Blood tests green. Snapshot ≈ 6,784 f32 per frame.
- **Clay Engine 0.6.3 procedural kit**: the arena, Gloomling and lantern/rift models are generated in a Clay lab (`experiments/anime-platformer-demo/src/models/gloomfall-kit.ts`) and baked to `gloomfall-kit.glb`: 8 side-island variants, 4 center islands, 4 Gloomling models, Star Lantern and rift portal. Three.js r187 renders the kit with instanced Gloomlings, soft point particles and expanding rings — zero Clay runtime code ships in the web app.
- **QA (`scripts/test-hoshi-hop.mjs`)**: load + real-keyboard smoke, idle loss + Same-seed retry, autopilot win on seed 101 (86.5 s, 6/6 lights, ~3.5k kills, peak 272), 720-agent stress wave at 60 fps vsync (no frames over 33 ms), mobile touch jump. Portal card and shelf shot added; game count 11 → 12.

## Emberwake 0.8.0 — Keystones and the Long Night (2026-12-31)

- **Keystone boons**: six capstone offers (Pyrebrand, Conductor, Shatterglass, Aftershock, Duelist's Oath, Reactive) with their own slot-0 guarantee while a run holds no keystone or duo, so the first draft always sets a direction: half-price Vowbreak plus finisher Pyre, ramping chain hops with a boosted restrike, frozen-foe vulnerability and death shatter, a cleave aftershock ring, a damaging shock dash, and stronger reactions that pay extra Pyre.
- **Patron ascension**: owning three base boons of a patron awakens it — Forge cleave blast, Deep dash frost trail, Storm dash shock ring, Blade +30% against foes under 35% vitality. The draft CARRIED row shows coloured `ASCENDANT` chips (and `2 / 3` progress chips one boon away), and a floater and chime mark the moment.
- **Trial and Quiet doors**: after the chamber-one draft a path screen offers two doors — **Trial** (two extra foes with a guaranteed Vowbrand elite; +60 Cinders, +25 Pyre and +600 score on clear) or **Quiet** (heal 20 and an immediate free boon draft, then straight to the boss). Pick with a click, `1`/`2` or arrows/`A`/`D`.
- **Boss final stand**: at 25% health every boss starts a six-second last-stand pattern (four scripted bursts over 4.8 s, then a 1.2 s stagger window at 4.8–6.0 s where it takes +40% damage), announced by a `FINAL STAND` banner and phase pill; phase-2 bosses act 15% faster.
- **Act hazards**: Act I's tide ring slows the outermost band near the wall (×0.86 beyond 10.8 m); Act II adds three ice slicks (2.2 m: walk ×1.18, dash recharge ×1.45); Act III fires four foundry vents on a 4 s cycle (0.45 s eruption, 10 damage in 1.5 m, telegraphed from 3.1 s), all drawn on the floor with their own overlay art.
- **Vowbrand sigils (Blender)**: `assets/models/brands.glb` (from `blender/brand_sigils.py`) adds three emissive emblems — flame diamond, ice crystal and hex shield — that hover and turn above Kindled, Frostbound and Warded elites via the new `BrandRig`.
- Blood core tests 30 → 35, browser QA 52 → 54 (door cards, keystone-or-duo in every draft, hazards, final stand, sigils); wasm 112 KB.

## Emberwake 0.7.1 — Step Into the Court (2026-12-31)

- **Move keys start the run from the hub**: the calm menu shows the live hero standing in the court, so pressing `WASD` / arrows there now starts the run and moves on that same key press instead of doing nothing (drawers open still swallow the key; `Enter` still starts).
- **Clearer hub**: a keycap strip under the buttons lists the core controls (move, aim, strike, dash, spells) with a pointer to HOW TO PLAY, and the first-time nudge mentions pressing Enter or a move key.
- QA 52/52 with a new check that a movement key on the hub starts the run.

## Emberwake 0.7.0 — Heavy Steel, Wild Vows (2026-12-30)

- **Heavy, impactful sword swings**: real wind-ups before contact (Sever 0.16 s, Rising backhand 0.17 s, Ruinous cleave 0.34 s), longer recoveries, a lunge that steps into the target instead of sliding past it, stronger knockback (2.6 / 2.9 / 6.2) and hit-stop on every landed blade hit (0.05 / 0.066 / 0.105 s). Rewritten key poses with held coils, fast snaps, deep overshoot and a ground-crouch hold; lighter camera shake on the draw and a heavy kick on contact; the cleave adds a 0.12 s slow-motion accent, flash star, stone chips, dust, double shock ring and a `cleaveSlam` thump; light hits get a flash star, ground chip ring and extra sparks; whooshes and hit sounds are delayed to peak on contact and carry more low end.
- **Vowbrand elites**: 18% (+6% per Vow rank, cap 2 per chamber) of non-boss spawns carry one of three brands, shown as a dashed ring under the enemy and a sigil beside its HP bar — **Kindled** (leaves a 2.2 m burning patch for 3.5 s on death, +12 Pyre on kill), **Frostbound** (+25% HP; death burst chills nearby foes for 2 s), **Warded** (front 120° takes 45% of blade/fire/frost until shocked, frozen or flanked; "WARDED" floater, +16 Pyre on kill).
- **Hexer hex well**: every second Hexer cast plants a 2.4 m well at your feet (wind-up ring telegraph, 4 s): inside, move speed −26% and dash recharge pauses; it collapses with the Hexer.
- **Typed pickups**: ember (60%, +8 HP), ash (25%, +30 Pyre) and shard (15%, 10 s of +15% damage with a violet timer arc), each with its own glow, glyph, pickup burst and sound; bosses drop an ember plus one random pickup.
- **Draft reroll**: one free reroll per run, then 15 Pyre; button + `R` in the draft footer; offers prefer distinct patrons.
- **A fresh seed every run**: elites, drops, drafts and AI cadence differ run to run (`?seed=N` replays a specific run).
- Core tests 25 → 30, QA 51 checks (Vowbrand/pickup/hazard coverage and the free reroll).

## Emberwake 0.6.1 — Quiet Threshold (2026-12-30)

- **Calm main menu**: the first screen is now just the title, tagline, three record numbers, **ENTER THE COURT**, and two quiet doors — **SANCTUM** and **HOW TO PLAY** — plus the sound toggle. The live court fills the right side of the screen again instead of sitting under panels.
- **Drawers instead of a wall**: the Sanctum (aspect, Vow, Cinder offerings, Chronicle) and the How-to-play panel (controls, reactions, Vowguard and Pyre notes, tech line) slide in over the arena one at a time, dimming the menu with a scrim; the scrim, close button, `Esc` or `Enter` dismisses them. Opening the chronicle from the Sanctum returns you to the open Sanctum.
- **Gentle nudges**: a Cinder badge on the Sanctum button and one quiet line under the buttons (affordable offerings, or a first-time pointer to HOW TO PLAY).
- QA 49/49 with new checks for the closed-by-default drawers, How-to-play open/Escape close, and closing the Sanctum before entering the court.

## Emberwake 0.6.0 — Gifts of the Patrons (2026-12-30)

- **Boon draft redesign**: the between-chamber draft is now a proper beat — three ornate patron cards with corner-bracket frames, a glowing medallion (spinning rune ring + patron glyph), an oversized patron watermark, a patron-coloured top rail and a hover sheen. Hover/focus lifts and lights the card while the other two dim.
- **New card content**: every boon gains a one-line flavour quote and 2–3 effect tags (`FINISHER · BURN · 2.5 s`); numbers in the effect text are bolded (`+25%`, `1.2 s`). Duo boons add a `RARE` chip, an animated prismatic top rail, a gold medallion and a `DUO · FORGE + STORM` patron line.
- **Carried boons**: the draft lists the boons the run already holds as a `CARRIED` chip row beneath the subtitle.
- **Screen dressing**: embers drift up through the overlay, the title carries an ember-gold gradient and glow, the HUD hides while the court stays visible behind a lighter blur, and cards enter in a stagger (reduced-motion safe). Landscape phones get a compact three-column draft; portrait screens stack.
- **QA**: new check that every draft shows three complete cards with flavour, tags and carried boons, and the draft screenshot now waits for the entrance animation. 47/47.

## Emberwake 0.5.0 — Living Court (2026-12-30)

- **Hero reactions and footwork**: procedural hit-flinch on the authored hero (root recoil, spine/chest/head snap, braced arms, planted lead leg, guard drop), strafe aim (hips and chest turn toward the aim while the legs keep the run direction) and heel-to-toe foot roll on the planted gait.
- **Combat text**: reaction callouts (`MELT`, `OVERLOAD`, `SUPERCONDUCT`) are bordered pills drawn above plain numbers, merge repeated reactions on the same target, and clear nearby numbers; plain numbers sit beyond the target away from the hero, merge within 0.32 s, are capped per screen and shrink on touch; player damage pins to the hero's left shoulder; kill score floats above the pack.
- **Spell identity**: Frost = cyan shard ring with radial spikes and blue mist; Ember = tall pillar with dark smoke puffs; Chain Lightning = vertical sky-strike ribbons (violet corona, blue mid, white core) with longer restrike decals.
- **Telegraphs**: wide boss lanes read as two rails around a dimmed channel, large circles keep a thin ring with fewer spokes, wide cones fill less, and brightness falls with size so boss zones no longer white out the court.
- **Per-act arenas**: Act I water moat with kerbs, broken piers, slabs and rune strips; Act II hexagonal rime inlay rings and nested ice arches; Act III iron gear ring with teeth, molten radial channels and slotted pylons; per-act floor sigils (flame wheel, snowflake, storm gear), pillar heights and camera yaw/distance. Braziers are clamped to amber.
- **Boss chambers**: eight rune obelisks and twin pulsing rune rings (tinted teal, violet or amber per boss) frame every boss fight.
- **Adaptive score**: lookahead-scheduled WebAudio music with calm bell, combat pulse and boss brass/choir layers crossfaded by fight state, plus a low-health tremolo.
- **Story and touch**: the story interlude hides the HUD and touch controls behind a darker blurred backdrop with an opaque card; the touch stick shows directional arrows and an active glow.
- QA 46/46, now running on hardware GL on macOS so the screenshots show the real live FPS badge; boss and story shots wait out the banner/card transitions. Isolated render cost 3.2 ms median at 1920×1200 with all round-4 geometry.

## Emberwake 0.4.2 — Readable Steel (2026-12-29)

- **Foot planting**: the run root height is compensated analytically from the leg pose (shortest leg's 2-bone shortening), so the stance foot stays on the floor; measured stance-foot variation 11.4 cm → 2.2 cm, matching the idle. Stride frequency now follows ground speed to stop skating.
- **Telegraphs**: cones, circles and lines gain a tapered far end, a bright center spine, swept hatching behind the lead edge and radial spokes, so enemy and boss attacks read as shaped zones instead of flat additive quads.
- **Vowbreak**: adds a camera/FOV punch to the existing flash, shake and slow-mo.
- **Per-act dressing**: larger silhouettes — leaning drowned ruin arches over pools, tall rime ice spires, and foundry chimneys with glowing throats, vent slots and gold bands.
- QA 46/46; 60 fps at full scale (p50/p95/p99 16.7/16.7/16.8 ms) in all five Metal GPU scenes at 1920×1200.

## Emberwake 0.4.1 — Living Hero (2026-12-28)

- **Idle & locomotion overhaul**: the hero now idles in a low ready guard with a slow weight shift, breathing, head scan and cape drape; the run has a two-footfall stride with contact-synced bob, knee lift, pelvis/chest counter-rotation, opposite arm swing, a tucked sword arm, turn banking and a start/stop settle. The guard fades out during swings/casts/dash so key-posed actions stay clean.
- **Boss framing**: wider boss camera (focus shifted toward the boss, lifted target, fov 30) so every boss silhouette and weapon stays in frame; the duplicate floating nameplate is removed; large emissive boss surfaces are dimmed out of bloom white-out.
- **Per-act arena identity**: drowned pools and broken slabs (Act I), rime ice shard clusters (Act II) and glowing foundry vents (Act III) around the rim, toggled with the act theme.
- **Combat text**: damage-number lanes 3 → 5 and a longer merge window so stacked hits stay readable.
- **Mobile HUD**: the non-interactive desktop ability bar is hidden on touch, leaving only the real touch buttons.
- QA 46/46 with refreshed screenshots.

## Emberwake 0.4.0 — Heavy Blades (2026-12-28)

- **Key-posed heavy sword combo**: the hero's three basic attacks are rebuilt as authored anticipation → snap → follow-through swings driven by the Blood swing clock. Sever (diagonal cross-body cut), Rising backhand (low-to-high return cut) and Ruinous cleave (arching overhead slam) move the whole body: root yaw/pitch/roll/lunge, torso twist, both arms, hand blade angle, planted legs and cape drag.
- **Heavier third hit**: `attack_contact/dur/lunge` for the cleave go 0.19/0.62/1.5 → 0.25/0.76/1.95 so the overhead wind-up reads before the slam lands; core tests stay 25/25.
- **Sword trail & contact FX**: the trail ribbon is sub-sampled 5× per frame and aged continuously into a smooth crescent (brighter and longer for the cleave); contact spawns edge sparks on fast cuts and a floor-slam pulse (dust ring, shock-pulse + scorch decal, embers, light flash, camera/FOV kick) for the cleave.
- **Hero model**: the sword is rebuilt as a heavier cleaver — broader blade with glowing fuller, thicker spine, larger swept guard wings, bigger pommel gem and blade collar — and the cape gains a gold-bezelled ember sigil and studs so the hero reads from the gameplay camera behind him.
- **Fixes**: the authored root now uses `YXZ` rotation so yaw/pitch/roll compose correctly; trail UVs carry true sample age instead of per-segment feathering.
- QA 46/46; 60 fps in all five Metal GPU test scenes at 1920×1200.

## Emberwake 0.3.0 — Author 3D Pass (2026-12-28)

- **Blender-authored cast**: hero, three bosses and five enemy kinds rebuilt as rigged, skinned GLBs (14–36k tris each) with procedural bone animation, per-instance state tinting, aspect recolours, ice bursts and trail, keeping the procedural rigs as fallback.
- **Readability**: warm fresnel rim on characters, brighter floor and dark outer basin/sky fade, larger HUD ability labels and stat pill, solid phase pill, merged damage-number lanes, reactions cleared and drawn last.
- **Boss fights**: tighter boss camera with focus shift and lift, blocking pillars fade, larger bosses, floating nameplate; Warden closed great-helm + bigger shield, Regent ember furnace heart + ragged cloak; Thrall cowl + shield, Brute slab shoulders, larger eye-crest Vowguard shield, brighter Hound and Hexer.
- **Story art**: in-engine act plates on story cards and hub chronicle tiles.
- QA 46/46; 60 fps in all five Metal GPU test scenes at 1920×1200.

## KAGAMI 8.0.0 — Mirror Pact (2026-12-28)

- **Branching rooms**: arena gates now branch into BLOCK/room choices —
  Shrine BOON vs REST, Bamboo **SHOP** (3 relics with new **gilt** currency)
  vs MOON, Sanctum **EVENT** (2 narrative events with choices) vs SPIRIT;
  boss stages dual boon pools. Arenas add a third wave; run clear grants
  gilt; UI + SR for shop/event scenes.
- **Boons 2.0**: 32 skills (15 active / 17 passive) incl. Star Needle,
  Cinder Fan, Mirror Bulwark, Keen Edge, Flow State, Moon Vow, Dash Fang,
  Parry Tempo and 3 duo boons (Tempest Bloom, Mirror Barrage, Storm Seal);
  owner/rarity metadata + card tint; duo gating in drafts; icons aliased.
- **Dojo onboarding**: 6-step player-paced tutorial (move → light chain →
  heavy/hold cleave → dash/parry → cast/form → telegraph legend).
- **Telegraph grammar**: gold = parryable, teal = projectile/deflect, red =
  dodge-only across enemies/bosses; legend in map/pause/dojo.
- **Weapon identities & boss armor**: fan lights slow + light3 resets dash;
  odachi heavy/cleave +50% poise; light-chain hits deal 65% to unbroken
  bosses; console readback warnings cut 300–800 → 0; ART_VERSION 80.
- QA 137/137; footer `v8.0 · MIRROR PACT`.

## KAGAMI 7.9.0 — Reliable (2026-12-28)

- **Combat P1s**: HEAVY wind-up 0.38s + CLEAVE hold threshold 0.15s (tap
  stays HEAVY); hold-repeat cleave gains 0.25s recovery gap (sustained hold
  below light DPS); boss facing follows tracking tells and freezes at lock;
  ghost-telegraph cancellation added for stagger-immune/Kasa shield-break/
  Glass Bell paths and stunned boss owners; dash exit obeys held movement;
  Sakura Guard 4.1/4.2/4.3s (≤63% lv3 uptime); per-skill truthful effects.
- **Animation**: restored full-silhouette hero slash/rise/sweep cutouts
  (reverted over-aggressive arc cleanup); removed followCleave recovery
  teleports; up/down strips recover on rise/slam poses; flip drops cast
  sparkle; fallback notice relocated + keyboard-native buttons;
  willReadFrequently readback canvases; ART_VERSION 79.
- **UX**: tutorial Q-cast advances; OS reduced-motion is a runtime overlay
  (keeps raw prefs, locks/reverts rows, freezes ending/hub/telegraph motion);
  BUILD shows HP/weapon/per-skill rank effects/effective cooldowns and full
  passive meanings (9-passive fit); draft effect lines wrap inside cards;
  ASCII minus; small-hint overlap/coarse portrait fixes; SR copy fixes.
  QA 134/134; footer `v7.9 · RELIABLE`.

## KAGAMI 7.8.0 — True Aim (2026-12-28)

- **Combat P0**: buffered light chains re-aim from movement/nearest target
  (no cone lock); light-only bots now clear all arenas and all 3 bosses;
  dash attack re-aims after passing a close target.
- **Heavy input**: heavy press during recovery buffered; HOLD CLEAVE repeats
  cleave; late hold can no longer upgrade into a double hit; enemy kill/
  stagger cancels source telegraphs (no ghost hits); facing locks during
  commits; Bell Widow cycles all moves at melee range.
- **Balance**: Sakura Guard duration always below cooldown; fan/odachi
  retuned as sidegrades; cleave knockback/lunge keeps single-target in range.
- **Animation**: cleaned baked white arcs from hero slash/rise/sweep;
  vertical strips exit on follow-through (no base snap); distinct heavyD;
  light2/heavy horizontal contact poses; all holds >=1 60Hz tick; wind-up
  drawings no longer pop to strike mid-windup; art fallback RELOAD ART notice.
- **UX**: inset visible focus ring; state-aware screen-reader live region with
  selected rows/build/draft/tutorial/gates/boss/ending/dead; truthful BUILD
  inspector (effective cooldowns, passive descriptions, weapon/Mirror,
  dynamic footer, 9-passive overflow); draft rank deltas; player-paced
  tutorial with Enter; OS reduced-motion precedence + shake-off kick; honest
  coarse-landscape keyboard notice. QA 127/127; footer `v7.8 · TRUE AIM`.

## KAGAMI 7.7.0 — Attuned (2026-12-28)

- **Animation P0 fixes**: directional attack selector corrected (up/down/45°
  aims use `*U`/`*D`; cleave included with authored vertical strips); light
  combo chain carry-over shows prior follow-through instead of popping to
  upright base; generated cleave uses sweep pose (removes baked ring stacking).
- **Combat economy**: light chain 11/13/18, heavy 68, cleave 78, dash 68 →
  measured DPS light 147.4 < dash 153.0 < heavy 178.5 < cleave 185.8; enemy
  windup knockback frozen to 0 + lunge direction locked; QA windup-drift
  contract.
- **Art pack**: deferred hot-swap on menu/hub (no mid-run style swap), one
  retry for transient image failures, 18 s timeout, ART_VERSION 77.
- **UX**: two-panel pause with BUILD inspector (3 arts + passives);
  reduced-motion disables shake; Tab no longer hijacked; focus-visible ring;
  #sr-status live region; steel1 contrast raised; desktop portrait hint;
  tutorial/ending copy fixed. QA 114/114, 0 errors; `?noart` clean; footer
  `v7.7 · ATTUNED`.

## KAGAMI 7.6.0 — On Model (2026-12-28)

- **Hero/Thief foot-pivot normalization**: every generated pose is shifted at
  load (opaque bbox + bottom-20% centroid → HERO_AX/AY) so idle→slash→lunge
  no longer teleports the body 15–25 px or changes apparent scale.
- **Attack sheets redrawn**: light1/2/3 use wind-up → contact → `follow-sweep`
  / `follow-cleave` carry drawings; heavy uses slam → follow-slam; cleave uses
  cleave → follow-cleave → follow-sweep; dash uses lunge → follow-lunge.
  Removed stretched smear frames; frame counts/hold-sheet sync unchanged.
- **Art pipeline research doc** (`docs/kagami/art-pipeline-research.md`):
  Retro Diffusion / PixelLab reference-locked animation, Aseprite MCP /
  sprite-forge ingest, Slynyrd/Neverknights timing, Spine/cutout rigs and
  video-to-sprite workflows with costs/tradeoffs.
- **Directional attacks**: `hero-lunge.png` flipped to face right; up/down
  attack strips (rise/slam) selected by aim; recovery ends on follow-through
  drawings; light3 no longer reuses the light1 slash pose.
- **All-or-nothing art pack**: 44 images validated before switching; failed
  images keep the coherent Pen pack (no mixed AI/Pen sessions).
- **Combat feel**: cleave hold carries elapsed time (contact ~0.11s from
  press, dmg 58/range 110/poise 4); dash attack 40 dmg/100 range/poise 3;
  parry has no startup dead zone; cone-limited auto-aim (±66°); enemy/boss
  knockback frozen during wind-ups (telegraphs stay aligned); no full-body
  attack ghosts; player slash arcs draw over actors.
- **UX**: small-window notice bottom/hidden in portrait, 960×540 threshold;
  blocked-JS message not overwritten; tutorial 15s equal prompts incl. 1-3
  ARTS; pause/map copy restored; QA 111/111; footer `v7.6 · ON MODEL`.

## KAGAMI 7.5.1 — Safe boot follow-up (2026-12-27)

- **Removed top-level await** from main.js (SyntaxError on older Safari/
  WebViews) and **stopped blocking boot on image downloads**: game starts
  immediately with procedural art and streams generated art in background,
  refreshing caches when loaded (per-image 8s timeout). Slow PNGs delayed 4s:
  playable title at 1.2s. Watchdog raised to 10s.
- QA 111/111; footer `v7.5.1 · SAFE`.

## KAGAMI 7.5.0 — Safe (2026-12-27)

- **Boot watchdog** (from 7.4.1): loading card, error/rejection/timeout
  detection showing the real error + RELOAD GAME button, noscript fallback,
  canvas-context guard; ready hook hides it synchronously.
- **Rotate overlay only for coarse-pointer portrait devices**; desktop
  portrait windows show game.
- **Ending save Continue** labelled `ENDING · THE MOON REMEMBERS`.
- **Max-HP HUD** wraps to 2 rows above 8 petals in fixed 146 px plate (no
  boss-plate overlap up to 15 HP); small-window notice below 900×520;
  tutorial wave pill `TUTORIAL · READY`; unified control copy; brighter
  MOONRISE idle label.
- **Combat 7.4 judge fixes**: BREAK vuln single-sourced at +30% (was double
  1.35×1.3 = +76%); Nekomata locks pounce lane/landing at windup, moves
  there with no re-homing, resolves hit only at contact; residual Y-scale
  removed from Return Stroke/Twin Fang; boss +1 heal shows `+1 PETAL`.
- QA 111/111; footer `v7.5 · SAFE`.

## KAGAMI 7.4.1 — Boot-safe hotfix (2026-12-27)

- **No more silent black screen**: loading status card in index.html, global
  error/rejection watchdog (6 s timeout) showing the real error + RELOAD GAME
  button, `<noscript>` fallback, canvas-context guard; hidden synchronously
  once main.js is ready.
- **Rotate overlay only on coarse-pointer portrait devices** (desktop portrait
  windows now show the game); verified boot across fresh/reduced/portrait/
  small/old-save/corrupt-save/blocked-JS contexts.
- QA 111/111; footer `v7.4.1 · TRUE`.

## KAGAMI 7.4.0 — True (2026-12-27)

- **Ranged aim bug fixed**: removed Y-speed compression from enemy projectiles
  and boss wave/fan/return/spite shots; vertical targets are now hit and
  telegraphs match paths.
- **Nekomata pounce**: exact full-distance 150px lunge curve, trigger range 92
  (was 128 vs ~77 reach), chase want 84; QA asserts >=70px strike travel.
- **Boss dash telegraphs** clamped to the same floor endpoint as the dash
  (no 33–68px edge overrun).
- **BREAK tuning**: poise 170 with 2/10/14 gains (light spam no longer fills
  it), 1.5 s stun, +30% damage while broken, 1.35 s banner; boss clears heal
  +1 petal for post-boss recovery.
- **UX**: tutorial plate moved clear of route strip with clearer copy; rotate
  overlay all portrait viewports; arena WAVE indicator; always-visible
  MOONRISE label; map info wrap; hub descent hint.
- **QA 111/111**, 0 errors; `?noart` clean; footer `v7.4 · TRUE`; docs
  redesign-7.4.md, architecture, standard, backlog KG-082.

## KAGAMI 7.3.0 — Clarity (2026-12-27)

- **AOE/parry grammar**: dodge-only hazards now crimson (232,62,82) vs pale
  yellow parry gold; stronger 2px hatch + cross-hatch, half fill alpha, true
  × marks at four cardinals outside the ring; tutorial teaches RED × = DODGE.
- **Boss HUD**: 332 px boss plate with GUARD label inside beside a 6px
  segmented poise bar; GUARD BROKEN banner sits under the plate (no boss-head
  occlusion) and hides the callout while active; duplicate mid-arena style
  rank popup removed; reduced hit-flash tint so boss identity stays readable.
- **Yokai polish**: richer Tengu Gale (long hooked nose, beard tufts, ribbed
  leaf fan + gust trails, robe folds) and Nekomata (fur tufts, claws, mane,
  tail bands, collar/bell); spawns moved clear of hero start; Nekomata 0.70.
- **Hub**: compact side-anchored message panels keep hero visible.
- **QA 108/108**, 0 errors; footer `v7.3 · CLARITY`; docs redesign-7.3.md,
  architecture, standard, backlog KG-081.

## Lumen Drift 0.42.1 — Model re-score polish (2026-12-27)

- Landmark crag overlays disabled: the spire/massif caps still read as
  floating origami slabs above the heightfield peaks in judge captures; the
  module/API stays for a future ground-integrated rock pass.
- Sky rays keep a 13.5u camera-clearance bubble (lateral + lift push) so close
  approachable fly-bys never slice a wing across shrines, bridges or the lens.
- Same four judges re-scored v0.42.0 model rubric: **4.6 → 6.5** (Art 4.9→6.4,
  Creatures 5.1→7.3, Flora 3.5→4.8, Tech 4.7→7.5). Mossback scale verified
  constant (1.395–1.416×) at 40u/20u/10u/6u with no vanish. Remaining gap is
  surface paint/UV craft, free-camera photo inspect and mobile budget proof.

## Lumen Drift 0.42.0 — Model Overhaul (2026-12-27)

Second judge round (model-quality audit, overall 4.6/10; reports in
`docs/judging/lumen-drift/models/`), driven by user feedback that the 3D
models still read as cheap primitives and that the "dinosaurs" shrink when
approached.

- **Dinosaur shrink bug fixed:** removed the distance-based scale/cull in
  `updateColossus`; mossbacks keep constant authored scale at every distance
  and stay active across a persistent ±132u window (no sector pop). Hero
  scale raised to ~1.25–1.45 for a 18–20u neck height.
- **Creature rebuild (`creature-models.js` + `fauna.js`):**
  - Mossback: lofted chest/rump body, shoulder hump, jointed legs with
    knee/hock/foot pad/toes, 7-ring neck with spine plates/ruff, sculpted
    skull with brow, eyes, muzzle, hinged jaw + dark mouth, leaf ears, ridged
    swept horns, overlapping carapace plates, mushroom/vine growths, tail
    chain; shader rig for walk, graze (head lowers, jaw chews), ear/tail follow.
  - Grazers: chest/haunch volumes, 3-part jointed legs + hooves, sculpted
    head/muzzle/jaw/eyes/ears/horns, gait/graze shader rig, larger herds with
    spacing.
  - Sky ray: 8-point ring body, closed cambered wings with leading-edge spar,
    wing-finger ribs + scalloped trailing margin, eyes/mouth/gills/cephalic
    lobes, 3-wide ribbon tendrils, painted belly markings; world-anchored
    approachable soaring circuits.
  - Fish and skimmers rebuilt with eyes/fins/bodies; fixed ribbon `aFlex`
    index-vs-parameter bug that had blown ray geometry up after launch.
- **Flora rebuild:** parasol trees as branched three-tier canopies of
  overlapping scalloped pads with visible limb scaffold and 3D lanterns; wide
  planar riff-fan trees with 3D ribs and forked stems; visible spiral
  fiddlehead croziers with leaflet fronds; geometry-led groundcover clumps
  (no card slabs); 3 sculpted rock families; 2048px painted-card atlas with
  fine broken ink outlines and richer gouache passes.
- **Props rebuild:** lofted gull-wing Kite with camber/thickness, ribs, flaps
  and feather winglets; one recessed central ringed drive + two smaller
  flared outboard bells with dark throats/petal cowls; framed teardrop canopy
  with pilot silhouette; strapped crate, tarp, lantern, tether details;
  volumetric soft beacon sky-beam shader; extra joinery/masonry/railings/
  banners/lamps on pavilion, twin-rib bridge and observatory; authored crag
  overlays on spire/massif landmarks (mesa crag disabled after it read as
  floating slabs).
- **Integration fixes:** eco gouache shader no longer samples/discards atlas
  on solid meshes (dedicated solid material for roots/rocks); overhead root
  gates retired (they were the "dotted sky arcs" reported as wind VFX);
  pluralised "1 Light" chip.
- **QA:** new `scripts/test-models.mjs` (1950 checks incl. constant colossus
  scale across approach, anchors, budgets), `scripts/test-props.mjs`, smoke
  0 errors, meta/controls/onboarding/world/explore green, before/after
  screenshots under `docs/judging/lumen-drift/models/`.

## KAGAMI 7.2.0 — Edge (2026-12-27)

- **BREAK interrupt**: guard break clears boss telegraphs, rings, boss
  projectiles and boss zones (keeps player shots), zeroes stance/dash, freezes
  boss updates for the 1.25 s stun, blocks poise accumulation while stunned;
  new full-width GUARD BROKEN banner + segmented GUARD meter under boss HP.
- **Dash geometry**: removed *0.62 y compression on boss dash endpoints;
  per-dash durations (0.22/0.24/0.20) drive interpolation.
- **One ground-hazard language**: MIRROR BURST is `aoe` + unparryable; Bell
  toll rings are dodge-only with orange rim X marks; AOE telegraphs add hatch
  fill + perimeter X marks; tutorial teaches gold parry vs orange × dodge.
- **Truthful previews**: SPIRIT preview includes target/+8 Moon/+1 petal;
  MOON preview scales with Moon Siphon; Fox Vigor cap 15 and mid-run pickup
  heals the new petal.
- **Readability**: damage/heavy/crit/RIPOSTE lanes clear of HP bars; compact
  hub panels; shorter gate-clear plate; portrait phones show rotate overlay.
- **QA 108/108**, 0 errors; footer `v7.2 · EDGE`; docs redesign-7.2.md,
  architecture, standard, backlog KG-080.

## KAGAMI 7.1.0 — Gale & Claw (2026-12-27)

- **Two new yokai archetypes** (7 total): **Tengu Gale** (wind-crow ranged
  archer, 3-projectile gale spread, 52 HP, bespoke procedural sprite strip)
  and **Nekomata** (twin-tailed fast pouncer, 152 speed, 34 HP, heterochromia
  amber/jade eyes, bespoke strip). 4 idle / 4 chase / 7 windup / 5 strike
  frames each; rim-lit and scaled to the roster.
- **Wave placements** across all three acts (Shrine/Bamboo/Sanctum), all
  verified on painted floor shapes.
- **QA 108/108**, 0 errors; `?noart` clean; footer `v7.1 · GALE`; docs
  redesign-7.1.md, architecture, standard, backlog KG-079.

## KAGAMI 7.0.0 — Guard (2026-12-27)

- **Dodge-only ground AOEs**: oni slam, Bell Widow toss/echo, Ink Crane
  storm and Mirror Thief rain/hail ignore parry (`parryable:false`); new
  orange `aoe` telegraph with X caution mark distinguishes them.
- **Boss poise BREAK**: non-dot hits build boss poise (light 4 / heavy 8 /
  crit 12, threshold 130); break stuns 1.25 s with BREAK callout, ring,
  hitstop; resets on phase change. Boss HP 3000/4000/5000.
- **Fixes**: Mirror Thief stance ring radius matches trigger (46+p.r);
  SPIRIT gate heals +1 petal, deterministic target + previewed skill name;
  Fox Vigor +1 max petal per rank; Moon Siphon extends Moonrise +0.5 s/rank;
  boss dashes clamp to stage floor shape; death card shows true DEPTH;
  ending reload restores persisted lastMoon payout.
- **QA 107/107**, 0 errors; `?noart` clean; footer `v7.0 · GUARD`; docs
  redesign-7.0.md, architecture, standard, backlog KG-078.

## KAGAMI 6.9.1 — Rite follow-up (2026-12-27)

- **Safe tutorial**: tutorial strip now gates wave spawns and enemy/boss/
  hazard ticks for its full duration on stage 0; completion only while alive
  (idle newcomer takes 0 damage, then wave 1 enters).
- **Hub**: anchors moved farther in front (gate 236 / arsenal 254 / mirror
  and Kiku 298); weapon and SPEND MOON labels moved to the top stack; Kiku
  hub message shows her pixel portrait.
- **Gates**: dwell raised to 0.8 s with a fill ring (no accidental crossing
  commits); Enter still commits immediately.
- **Title**: menu plate auto-sizes to label + sub (CONTINUE overflow fixed),
  4-item rows compact to 28 px, footer scrim, seal moved clear of wordmark.
- **?noart**: paintBg uses 640x360 fallback at (0,0) and clears frames;
  no ghost HUD; title plate always drawn.
- **Readability**: enemy damage numbers above HP bars; sumi/kasa rim light
  brightened. QA 103/103, 0 errors; docs redesign-6.9.1.md.

## KAGAMI 6.9.0 — Rite (2026-12-27)

- **First-run + Hades loop**: safe stage intro (waves/enemies/bosses frozen
  until banner clears; stageIntro clamped); tutorial strip now renders;
  death and ending return to Mirror Hall; NEW RUN guarded by abandon-confirm
  modal when a run is active; Settings returns to Pause; cold open/tutorial
  persist; canvas fills any viewport without cropping; prefers-reduced-motion
  default; missing glyphs (— & •) added; draft tap bleed fixed.
- **Hub staging**: solid station footprints + front stand-off anchors +
  depth sorting; opaque ENTER prompt plate; Kiku reacts to clears; title
  shows persistent Moon/Clears; Mirror pips outlined; title menu opaque.
- **Art/UI**: new 7x9 heavy display font for all major titles; crisp
  area-coverage+palette-snap sprite bake (no smooth downscale); damage-number
  merge/stacking; boss callouts on a fixed plate under boss bar; bespoke
  Kiku/Thief/Hina 64x64 dialogue portraits; rebuilt map, death card and
  ending moon-mirror scene; opaque boss intro band.
- **Content/balance**: 21 skills (4 new actives + 5 new passives, all with
  icons); boss HP 1400/1800/2300; no free clear heal (REST +3 petals, MOON
  +2 petals/+20 Moon); eliteClaims reset per run; floor seam overlap fix;
  snapshot array iteration fixes boss-kill projectile crash; Moon Siphon,
  Fox Vigor, Quick Draw, Cleave Mastery, Thorn Petals effects.
- **QA 103/103**, 0 errors; `?noart` clean; docs `redesign-6.9.md`,
  architecture, standard, backlog KG-077; footer `v6.9 · RITE`.

## Lumen Drift 0.41.1 — Re-score pass (2026-12-27)

- Wind VFX rebuilt: 3 narrow silk streaks + fewer motes hugging the river
  surface, faded well before the camera and hidden on title/photo (kills the
  dotted orbital arcs flagged in re-score).
- Megafauna camera clearance: mossbacks fade in between 18-36u and sit closer
  to the cliff-foot glades; sky-rays fly further ahead/higher and smaller, so
  they frame views instead of blocking the lens.
- HUD truth: top chip now reads Lights (gathered total, not carried cargo);
  first-load canyon-wall warning suppressed for the opening 8 seconds.
- Hangar: Account & save collapsed by default (Skins tab fits 900px, no inner
  scroll); smoke suite opens it explicitly.
- Boot/console hygiene: scene shaders precompiled while the painted veil is up;
  veil lifts on the first painted frame. Fresh profiles skip the pointless
  cloud GET that logged a 404; returning profiles still pull/merge.
- Mix loudness: master raised 0.52 -> 1.5 (~+9 dB, limiter-protected).
- Mobile: smaller minimap/objective cards and wrapping tip strip; day grade
  saturation tamed slightly.
- QA: smoke, first-minute (desktop+touch), gameplay-fixes browser, and
  before/after sweep all green with zero page errors or request failures.

## Lumen Drift 0.41.0 — The Painted Valley (2026-12-27)

Four-judge overhaul (baseline combined 3.4/10; reports in
`docs/judging/lumen-drift/`).

- **Art/render**: rebuilt palette + unified atmosphere (day/night/storm drives
  sky, terrain, ship, fog and post together); gouache sky with layered cloud
  decks, fine stars and storm wall; world-space strata, moss shelves, wet
  banks, deep teal river and inked terrain seams; filmic split-tone post with
  high bloom threshold, paper grain and ink edge; ship glows tamed, scavenger
  skiff detail, curated establishing title vista; reduced-motion support.
- **World/assets**: lit gouache materials and painted botanical card atlas;
  rebuilt parasol trees, ribbed fans, fiddlehead ferns, reeds and region
  species (crystal geodes, amber fungus, wetland lilies); dense groundcover,
  long-neck reed grazers, lantern jellies, skimmer flocks, sky-ray and
  mossback megafauna; protected beacons as ribbed lantern-trees with sky
  beams; grounded pod pavilions, twin-rib river spans and overgrown ruins;
  organic visitor craft.
- **Gameplay/flight**: reachable river lantern chains (100% inside corridor,
  straight cruise collects 20+), active-beacon 3-shrine chapters that pay +12
  once, physical 17u delivery, single objective source; zero-input drift 0,
  level-flight trim, Hover = altitude hold + drift stop that still glides,
  speed-driven FOV, soft corridor pushback, 34u ceiling, bridge underpass
  clearance; storm warning/gust/clear events drive weather, scatter, camera
  shove and HUD; opening trail works after a 5s wait at 60fps and 20fps.
- **Audio**: new adaptive procedural director — wind/river/rain/rumble beds,
  per-region pad chords and sparse pentatonic plucks, speed-tied engine,
  collect/delivery/payout/gong/visitor cues and storm cues through a
  compressor/limiter; existing mix/mute controls preserved.
- **UX/shell**: cinematic field-journal title with Daily/About drawers; new
  field-instrument HUD with labelled Carried lights vs Lumen, single toast
  lane styling and type floor; mobile menu sheet and popover fixes (no
  overflow 320-1440, clean 844x390 landscape); illustrated hangar (ship skins,
  trails, region postcards, upgrade icons/levels, explicit action buttons,
  collapsible account/save); pause/settings sheet on Esc with sensitivity,
  invert Y, reduce motion/flashes, shake, quality and audio; focus-trapped
  modals, inert background and focus restore; loading veil covers shader
  compile and the adaptive scaler ignores the 1.8s boot hitch; photo mode FOV
  slider + mobile gesture hint.
- **Fixes**: `meta.collectFragment is not a function` (field notes now record
  and pay), ghost first shrine, bridge ribs teleporting the ship, 414ms boot
  scaler collapse.
- **QA**: smoke green; onboarding/controls/meta/world/explore tests green;
  first-minute desktop + touch green; gameplay-fixes pure + browser green;
  responsive sweep 1440/1280/390/360/320/844x390 zero overflow; before/after
  screenshots under `docs/judging/lumen-drift/`.

## KAGAMI 6.8.0 — Grounded (2026-12-27)

- **Grounded actors (no more models on roofs)**: per-stage walkable floor
  shapes (`STAGE_FLOORS` in art.js) for all three regions + bosses + hub;
  `clampToStageFloor` / `inStageFloor` drive player/enemy clamps, wave
  spawns and hub movement; five off-floor spawns remapped; QA asserts every
  wave spawn sits on painted floor and roof points clamp inward.
- **Gate staging rework**: full walk-in torii portals (upswept kasagi,
  shimenawa/shide, hanging lanterns, stone plinths, portal shaft + motes,
  light pool/ring, medallion, text-sized label plate), near highlight +
  dwell ring + ENTER prompt.
- **Route map**: three tinted act bands behind the nodes.
- **Hub art**: redrawn Descent torii, ornate moon mirror, three-weapon
  arsenal rack with current-blade glow, seated fox Kiku with bib/bell/tail/
  ofuda; new 64×64 pixel-night-halo Kiku portrait (removed old raster);
  title moon/lantern pulse + drifting mist; ending mended-mirror moon disc.
- **QA 95/95**, 0 errors; `?noart` clean; footer `v6.8 · GROUNDED`;
  docs `redesign-6.8.md`, architecture, standard, backlog KG-076.

## KAGAMI 6.7.0 — Hall (2026-12-27)

- **Mirror Hall hub**: walkable full-screen inter-run hub (title ENTER HALL)
  with four stations — DESCENT torii gate (starts cold open once / run),
  MIRROR pedestal (Mirror of Night overlay), ARSENAL rack (cycles weapons),
  KIKU fox-mask NPC (rotating tips); WASD movement, nearest highlight +
  ENTER prompt, message panel, ESC title; plates auto-size; Moon/clears/blade
  status. `newGame()` enters hub preserving meta; `startRunFromHub()`.
- **Weapons**: meta.weapon Katana / Tessen Fan (0.8 dmg, 0.94 reach, +8%
  move) / Odachi (1.35 dmg, 1.12 reach, 1.2 kb, 0.96 move) applied through
  weaponized attack-def clones while preserving frame data/holds; persists
  via save and Arsenal rack.
- **6.6 P1 fixes**: ending idempotency (`endingPending` kept through card,
  `endingPaid` prevents double pay; reload during ending replays card;
  dismiss clears; legacy migration); MIRRORED only counters within melee
  reach (ranged hits pass through); ring hit band matches drawn thickness;
  stagger immunity covers parry/Glass Bell; eliteClaims no longer reset on
  death/retryRun; dot ticks skip mark/stagger multipliers; gate ENTER key
  commits; progress.tutorialDone persisted; title MIRROR sub shows clears.
- **QA 95/95**, 0 errors; docs `redesign-6.7.md`, architecture, standard,
  backlog KG-075; footer `v6.7 · HALL`; 6.7 features sheet.

## KAGAMI 6.6.0 — Resonance (2026-12-27)

- **P0/P1 correctness**: ending payout moved to settleClear (+80 Moon,
  clears++, run reset, `endingPending` saved) — reload resumes ending, never
  double-pays; Foxfire single pool + dot ticks skip hitstop/kick/shake/
  text/stagger; enemy rings hit-test drawn ellipse; boss dash lanes widened
  (Widow 86, Crane 86, Thief 76); Mirror Thief MIRRORED range-limited;
  stagger immunity 1.8 s; elite Moon claims once per slot (`eliteClaims`);
  Thief P1 adds BLADE RAIN; boss slow removed; mark 1.1 s; style bloom via
  gainBloom; Cast HUD uses Cast Focus cd; SPIRIT toast fixed; tutorial waits
  for stage intro + marks done; gate prompt `ENTER`.
- **Bespoke Mirror Thief + follow-through frames**: 4 generated green-screen
  Thief cutouts (base/slash/cast/dash, 224×144) build her full boss strip
  set; 4 hero follow-through cutouts (slam/cleave/sweep/lunge) replace affine
  carry/settle frames in heavy/cleave/light3/dash-attack while preserving
  frame counts and hold sheets; cold-open uses procedural pixel fox Kiku.
- **Produced audio**: 7 offline-composed 20–24 s WAV loops (title, shrine,
  bamboo, sanctum, boss, boss_p2, ending) with koto/flute/taiko/bass/pads +
  circular reverb; WebAudio sample engine with convolver reverb send,
  crossfades, preload, per-track ambience beds, synth fallback; ~4.8 MB.
- **Visual polish**: draft name hierarchy fixed, enemy HP bars closer to
  sprites, QA action shots cleaned/repositioned.
- **QA 92/92**, 0 errors; docs `redesign-6.6.md`, architecture, standard,
  backlog KG-074; footer `v6.6 · RESONANCE`; 6.6 features sheet and reel.

## KAGAMI 6.5.0 — Ascent (2026-12-27)

- **P0 fixes**: projectile cull uses FLOOR bounds (top-band shots/casts no
  longer vanish); gate dwell matches the drawn ellipse (44×28, 0.2 s);
  telegraphs resolve after player input + dash i-frames start at stateT 0 +
  body separation skipped during dash/flip; route strip/map/petal HUD
  collisions fixed and HUD hidden under overlays; final-boss clear persists
  `clearedStage` and reloads into the ending; thief dialogue `seen` saved;
  draft wraps by choice count; boss draft subtitle generic.
- **Balance/feel**: cleave 135°/102 range/46 dmg/active [0.13,0.23]; light3
  30, dash-attack 28; parry [0.02,0.14] total .28 cd .44, Mirror Eye 0.18 s
  at rank 2, riposte 1.6×, stun/stagger .7/.95 s; flip cd 1.0/AoE 6/mark
  1.1 s; bloom `gainBloom` applies Sakura +15% everywhere and ×0.3 during
  Moonrise; Sakura dash-exit speed; trimmed lunges + stronger light knockback;
  elite Chochin 4-lane fan; Kasa facing-vector shield; Mirror Image hits
  twice; Foxfire 3 s matching desc; single Glass Bell sfx; R bloom binding
  removed; gate reward toasts.
- **Navigation/meta**: boss clears offer two Boon gates (active-biased vs
  passive-biased) with first-card previews; arena clears offer Boon vs
  REST/MOON/SPIRIT; Mirror expanded to 5 rows with **Cast Focus** (-15% cast
  cd per rank, 60/100) and **Second Wind** (once/run revive at 4 petals,
  120); Mirror overlay re-laid; contextual first-run onboarding prompts +
  pause controls legend.
- **Visual**: scaled actor sprites alpha-thresholded + 5-bit posterized
  (no blurry fringes, thief purple preserved); 3-band contact shadows; boss
  scales Widow .90 / Crane .86 / Thief 1.02 with floor pool + orbiting mirror
  shards; ink-outlined grounded gates + clear plate; HUD accent cleanup,
  style word, route strip fix; map overlay clean; compact cold-open panel.
- **QA 86/86**, 0 errors; docs `redesign-6.5.md`, architecture, standard,
  backlog KG-073; footer `v6.5 · ASCENT`; 6.5 features sheet and reel.

## KAGAMI 6.4.0 — Descent (2026-12-27)

- **Full-screen court**: six new floor-first 736×414 arena plates (Shrine
  blue flagstones, crimson bell court, Bamboo mossy courtyard/ink ring, Sanctum
  violet mirror floor, obsidian/silver mirror rings); playable `FLOOR` now
  592×284 (73% of the 640×360 canvas, `x24..616 y56..340`); all waves remapped
  and bosses repositioned; static full-arena camera (no ±22/±8 pan; only
  whole-pixel kick/shake).
- **Hades-style navigation**: after every non-final clear, two walk-in torii
  gates appear — **BOON** (3-card draft) and region reward (**REST** +2 petals
  +8 Moon / **MOON** +20 Moon +1 petal / **SPIRIT** skill level-up +8 Moon).
  Hold inside a gate ring for 0.25 s to commit. Gates state persists
  (`clearedStage`, pre-rolled `pendingDraft`) across reloads; no chamber
  replay. **Route map** on M/Tab freezes the sim, shows the 6-node descent,
  current/cleared/boss nodes, gate rewards and full controls; compact route
  strip bottom-left in play.
- **Combat feel**: free **Q Cast** instant piercing blade (16 dmg, 1.0 s cd,
  parry refunds to ready); **F Form** stance swap now matters (Sakura +8%
  move/+15% bloom, Ink +15% damage/cast pierce 2); **Moonrise** auto-triggers
  at 100 bloom (5.5 s, kills chain petal blasts; no R key); snappier timings
  (move 234, dash 840/0.14/0.42, light 0.16/0.17/0.26, heavy 0.34, cleave 0.40,
  hurt 0.14, parry [0,0.16] total 0.24, parry/cast cancel attack startup);
  moving auto-aim cone (±0.65 rad) instead of backward snap; hitstop/kick/
  shake cut roughly half; light 13/15/28; cleave 48 in a 302° directional
  tapered brush sweep (no full hoop); elite variants (1.6× HP, gold ring,
  +4 Moon; elite Kasa/Chochin/Koi/Oni with extra lanes/double slam); enemy
  speeds +15%.
- **Declutter**: compact HUD (petals + Moonrise bar only; 86×38 style chip;
  slim skill strip; bottom-left Cast/Stance kit); HUD hidden on draft/dead;
  merged per-target damage numbers and single status label; removed STAGGER/
  BLOCK words, cleave inner rings/pixelBurst, light orbit grit, light attack
  ghosts; fewer particles/ambient motes; flash cap 0.05; 10px low-health
  vignette; pixelised Kiku dialogue portrait; map/legend replaces tutorial
  strip.
- **QA 81/81**, 0 console errors (new contracts: 73% floor + static camera,
  gates + reload resume + walk-in dwell, map overlay freeze, right-gate Moon/
  Spirit rewards, Q cast/cooldown/parry refund, Moonrise auto, Ink +15%,
  elite HP, directional cleave arc, updated hold/impact/auto-aim contracts).
  Docs `redesign-6.4.md`, architecture, combat standard, backlog KG-072;
  footer `v6.4 · DESCENT`; before/after arenas sheet, features sheet and
  10 s Descent reel in `qa-shots/`.

## KAGAMI 6.3.1 — Hunt fixes (2026-12-27)

Follow-up judge pass (combat 7.0/10, visuals 8.0/10) closed the remaining
exploits and loop bugs.

- **Ranged AI fixed**: Chochin/Koi had no `strike` duration, so after firing
  once they froze in `strike` forever and held the only ranged token
  (blocking every other ranged foe). Both attacks now have a 0.12 s release
  beat with a defensive fallback, return to `recover`/cooldown and fire
  repeated volleys; ranged token counts the short release beat.
- **Run/save integrity**: `damagePlayer` and Mirror Heart heals persist
  `progress.hp` immediately, so reloading mid-stage keeps damaged HP; the
  clear heal is once per stage (`healedStage`) and the draft (`pendingDraft`)
  is persisted at the moment of clear, closing the post-clear restart/refresh
  heal exploit. Clearing clears telegraphs/projectiles/zones first; dead/
  post-clear guards added to draft/ending transitions; boss phase transitions
  and death also clear `zones`/`ringsV`/`timers`; Crane dive's delayed inkpool
  checks `bossCanFollow`.
- **Honest RETURN STROKE**: the Crane's P2 return wave fires down the locked
  telegraph direction (was using the pre-lock aim) from a collinear spawn
  offset; sweep/feather spawn offsets are collinear too. QA tests post-lock
  angle error (<0.03 rad) and cross-track offset (<1.5 px) after moving the
  keeper following lock.
- **Parry truth**: the guard now draws a full 360° ring (matching the hit
  rule) plus the brighter facing crescent; the riposte window chains heavy
  and buffered skills as well as light.
- **Bosses/polish**: removed Mirror Thief's extra `cycle++` in stance (no more
  skipped sequence entries); HUD foe counter includes rising foes; ending
  shows `MOON SHARDS +80 · MOON HELD`; footer `v6.3.1`.
- **QA 72/72**, 0 console errors (new contracts: repeated ranged volleys +
  no strike freeze, reload keeps damaged HP, draft resume keeps once-only
  heal, RETURN STROKE post-lock truth). Live smoke verified.

## KAGAMI 6.3.0 — Hunt (2026-12-27)

- **Run stakes + Mirror of Night**: HP now carries chamber to chamber
  (`progress.hp`; arena clear +1, boss +2); death ends the run, banks
  `12 + 4×stage` Moon Shards (max 32), resets stage/skills/lv/hp and saves a
  fresh run; clearing the game awards **+80 Moon** and `clears`. Drafts persist
  (`progress.pendingDraft`) so reloading mid-draft resumes the same 3 cards;
  pause Restart Fight keeps actual current HP (no free heal). New title
  **MIRROR** overlay (`MIRROR_UPGRADES`): Petal Vitality (+1 max petal, 4
  ranks 40/80/120/160), Mirror Eye (+0.02 s parry window, 50/90 — mirrored in
  the parry crescent/frames), Opening Hand (fresh run starts with a seeded
  random active skill, 90). Meta persists across New Game and reloads; old v4
  saves normalize with default meta.
- **Crisp 1:1 stage + smaller cast + more space**: removed the 1.12
  fractional zoom and fractional depthScale; world is pixel-exact 1:1 over
  **736×414** plates (pan/kick are whole pixels). New scale ladder — hero
  ~64 px, Sumi 1.12, Chochin .82, Kasa .72, Koi .95, Oni .66, Bell Widow .84
  (~140 px), Ink Crane .80, Mirror Thief .76 — with collision radii sized to
  the art, a larger `FLOOR` (52..588 × 168..336, +20% area) and remapped wave
  spawns (Sanctum W2 split so the two Oni arrive in separate waves). Scaled
  actor sprites are down-baked once (high-quality resample cache) and drawn
  1:1 to end nearest-neighbour row dropout. Plates regraded + de-speckled at
  736×414: brighter stage colour than 6.1, quieter glints than first 6.3 (QA
  band mean 36–70 / std 12–46 / detail 2.5–8.2).
- **Presentation**: crisp scanline shadows (no AA ellipse), no gradient
  vignette, outlined floating text; HUD lacquer plates with compact labels,
  dynamic petal spacing/width (fits 12 petals clear of the boss plate),
  framed boss bar with 25% ticks + per-boss transition names; draft cards
  with exact 2× icon medallion, auto-fit names, chevron cursor; brighter
  title menu rows + outlined logo; dead screen summary card with Moon total
  and ESC hint.
- **Combat balance & honesty**: mobs are multi-hit and scale with
  `region.hpMul` (Sumi 20/2, Chochin 18/1, Koi 26/2, Kasa 46/3, Oni 118/5);
  dash back to 1 base charge (+Wind Step), recharge .46 s; flip loses
  i-frames and dodge rewards; enemies/bosses take turns (ranged cap 1
  windup); projectile telegraph origins now equal the spawn point, widths
  equal `2*(r+14)`, projectiles draw at collision y (no -8 visual offset),
  RETURN STROKE flies at a fixed 230 px/s; arc slack .22→.06 rad, Kasa charge
  lane 64 px; Mirror Thief stance duration matches its tell and counters via
  `damagePlayer`; boss AI waits out the intro banner, phase transitions clear
  telegraphs/rings/projectiles/zones, BELL ECHO re-aims at the keeper's
  current spot, `boss_p2` track; raised audio tell volumes, 118→88 Hz
  heartbeat, separate `playerdie` cue, clear chime; `;` glyph + Wind Step
  comma fix; draft no longer offers level-3 cards when thin.
- **Authored hero attack art**: new generated cutouts `hero-sweep`,
  `hero-slam`, `hero-cleave`, `hero-lunge` (Bing green-screen → existing
  hero_process pipeline) wired into light3 / heavy / cleave / dash-attack
  and their smear frames; active-swing afterimages resolve the actual attack
  frame, only spawn when the lunge displaced the keeper, and use a lower
  alpha; cleave VFX is a full-circle vermilion/gold crescent under actors
  plus a quiet ground ring.
- **QA 71/71**, 0 console errors (new contracts: draft reload resume, Opening
  Hand, Mirror Eye 0.20 s parry, glyph coverage, ranged turn-taking,
  projectile telegraph origin, pause-restart HP, clear-vs-death Moon, plus
  all 6.3 contracts: 736×414 plates, multi-hit mobs + hpMul + 1-charge dash,
  authored hero cutouts, HP carry 5→6, death banking + run reset, ending
  meta + Mirror purchase, Crane velocity-matched lanes). Docs
  `redesign-6.3.md`, architecture, combat standard, backlog KG-070; title
  footer `v6.3 · RUN`; author/rebuild of before/after arenas sheet, features
  sheet and 60 fps reel in `qa-shots/`.

## KAGAMI 6.2.0 — Fluid (2026-12-27)

- **Input & movement feel**: isotropic top-down movement (vertical speed no
  longer ×0.72/0.82), tighter accel/stop (damp 22), dash carries momentum
  into held movement instead of stopping dead, dash i-frames widened to
  0.01–0.14 s, input buffer .19 → .26 s, camera follow tightened (damp 10),
  flip shortened .24 → .18 s with cooldown 1.05 → 0.75 s.
- **Instant heavy + hold-to-cleave**: pressing heavy now swings HEAVY
  immediately (no charge stance / key-release wait); holding heavy through
  the 0.13 s wind-up upgrades the same swing into CLEAVE before heavy's
  active frame (never double-hits). Tutorial strip updated.
- **Dash cancel flexibility**: dash now cancels attack startups from t≥.02 s
  (was active[0]−.02) as well as cast/parry/idle; cast recovery cut .20 →
  .14 s and cancels into light/heavy/flip/parry after .06 s; dash attack
  softly re-aims at the nearest foe.
- **Soft auto-aim everywhere**: every light chain link, heavy, cleave, dash
  attack and skill cast snaps to the nearest target in reach (170–280 px)
  even while moving; moving attacks no longer swing in the run direction
  and whiff (QA: moving left → aim right, enemy 999→987).
- **Less stop-start**: regular enemy kills no longer trigger slow-motion
  (was .22 s per kill; boss/death slow-mo kept); hitstop retuned for flow:
  light .042 s, heavy .082 s, crit .105 s, kills .06 s, parry .09 s.
- **QA 61/61**, 0 console errors (5 new fluid contracts + updated impact
  thresholds): instant heavy tap, hold-upgrade without hitting on heavy,
  two-tick dash cancel, moving soft-aim hit, cast recovery/cancel timing,
  no slow-mo on regular kills. Docs `redesign-6.2.md`, architecture,
  combat standard, backlog KG-069; title footer `v6.2 · FLUID`; before/after
  input strips + 60 fps fluid reel in `qa-shots/`.

## KAGAMI 6.1.0 — Clarity (2026-12-27)

- **Regraded top-down arena plates**: all six arena/boss backdrops
  re-processed from the 1248×832 sources — 3×3 median denoise, radial depth
  blur (0.35 px floor → 0.85 px perimeter/top), saturation ×0.74, contrast
  ×0.90, exposure ×0.88, radial navy wash 10→30%, 40-colour quantise.
  High-frequency luma detail drops 4–5× (9.6–18.3 → 2.2–3.9), luma spread
  roughly halves (clarity QA contract: mean ≤ 50, std ≤ 28, hf ≤ 4.5).
  Title key art untouched.
- **Layer separation**: 6% background-only veil drawn after the plate so
  ambient, telegraphs, actors and VFX stay full-bright; ambient density
  reduced (petals 26→15, leaves 20→12, motes 28→16).
- **QA 56/56**, 0 console errors (new readability contract over the six
  generated plates); `?noart` clean; `ART_VERSION` 61; footer
  `v6.1 · CLARITY`. Docs `redesign-6.1.md`, architecture, combat standard,
  backlog KG-068; before/after clarity sheet + 11.7 s clarity reel in
  `qa-shots/`.

## KAGAMI 6.0.0 — Top-Down (2026-12-27)

- **High-angle top-down arena art**: all six arena/boss backdrops regenerated
  with Bing Image Creator (MAI-Image-2.6-Flash) as top-down 3/4 painted
  courts — shrine + bell court, bamboo clearing + moonlit torii ring, mirror
  hall + shattered sanctum — cropped 16:9, downscaled to 640×360, quantised
  to 56 colours. `ART_VERSION` 60; procedural `?noart` fallbacks unchanged.
- **Top-down follow camera**: `game.cam` damped look-ahead toward the keeper
  and facing (clamped ±22 / ±8 world px, forced to 0 under reduced motion);
  `drawPlay` applies a 1.12 base crop + follow pan + impact zoom punch, so
  the painted arena always fills the 640×360 frame. New soft cinematic
  vignette before HUD.
- **Arena floor & waves**: `FLOOR` becomes a taller top-down court
  (`x 74..566, y 178..330`, height 124→152, area +15%); all region wave
  spawns remapped across it (`x 92..548, y 190..318`).
- **Grounded actors**: two-step contact shadows (soft outer pool + denser
  core), subtle depth scale (0.94→1.06 by floor y), enemy health pips
  (`hpShowT`, 1.8 s) above damaged foes.
- **Hades-style chamber dressing**: arena waves enter through spawn sigils
  (`castRing` floor sheet + inward ring + dust per spawn), chamber/wave/foe
  readout under the bloom gauge (`CHAMBER 1/6 · WAVE 1/2 · 5 FOES`),
  `CHAMBER CLEAR` (+ `+1 PETAL`) callout on clear, lighter draft veil so the
  arena stays visible behind boon cards.
- **QA 55/55**, 0 console errors (new contracts: 7 painted backgrounds;
  floor/wave bounds; follow camera clamp + reduced motion; spawn sigils +
  health pips). Docs `redesign-6.0.md`, architecture, combat standard,
  backlog KG-067. Title footer `v6.0 · TOP-DOWN`; before/after arena sheet
  and 11.7 s top-down reel in `qa-shots/`.

## KAGAMI 5.2.0 — Duel (2026-12-27)

- **Boss duels rebuilt around commit → lock → second decision** (game-bosses
  rules): wind-ups now track the keeper for a fraction of the tell, then lock
  and freeze the telegraph; every move prints a readable callout over the
  boss and uses move-specific poses/FX.
- **Bell Widow**: BELL SWING tracks 42% then locks, locks arc and can be
  parried; phase 2 adds a return **SECOND CUT** 0.32 s later (different arc,
  tracked 34%) that is cancelled if the first cut is parried. DEEP TOLL adds
  a `glassBell` mandala VFX and a second sequential ring. GRAVE TOSS in P2
  leaves a delayed **BELL ECHO** at the locked impact spot. BELL CHARGE gets
  a dash trail.
- **Ink Crane**: INK SWEEP releases 2 (P1) / 3 (P2) waves; P2 adds a tracked
  **RETURN STROKE** after the fan. FEATHER FAN now telegraphs every feather
  with its own honest line (5 lines per volley); P2 fires a re-aimed
  **SECOND FAN**. DIVE adds a floor shock ring on landing in P2. INK STORM
  grows to 8 circles in P2. Crane folds into its dive cutout during dive
  wind-up.
- **Mirror Thief**: SHADE/MIRROR DASH adds a delayed **MIRROR BURST** circle
  in P2; BLADE RAIN adds **MIRROR HAIL** (4 extra circles) in P2; TWIN CUT is
  now two sequential telegraphed cuts (first locked, **SECOND CUT** tracked)
  instead of one simultaneous pair; move-specific thief poses (dash, cast,
  atk2, parry) and `mirrorBurst`/`mirrorCut` VFX.
- **Boss callouts, VFX & trails**: per-move names above the boss (`lastMove`
  for tests), `glassBell` on TOLL, `glassShatter` on TOSS blasts,
  `mirrorBurst`/`mirrorCut` on Thief moves, `petalStorm` on boss death, and
  dash trail puffs/petals for every boss dash.
- QA **51/51**, 0 console errors (new contracts: track-then-lock swing;
  SECOND CUT queued and parry-cancelled; Crane 5-line feather fan + RETURN
  STROKE; BELL ECHO; sequential Twin Cut). Docs: `redesign-5.2.md`,
  `boss-moves.md`, architecture/combat standard, backlog KG-066. Title footer
  `v5.2 · DUEL`; before/after sheet + 15 s boss reel in `qa-shots/`.

## KAGAMI 5.1.0 — Performance (2026-12-27)

- **Hold sheets** (`HINA_HOLDS`): every hero attack now walks an uneven
  per-drawing hold table instead of uniform sampling — anticipation holds,
  the pre-contact smear is one short beat, contact spans the exact active
  window, and carry-through/settle breathe out. Light1/2 7f, light3 9f,
  heavy 10f, cleave 11f, dashatk 6f; contact still lands on `active[0]` and
  the last active drawing holds through `active[1]`.
- **Smear drawings**: opaque, sheared + stretched strike-pose smear frames
  added right before contact on every hero attack, on every yokai wind-up
  (last wind-up frame), Bell Widow's wind-up and Ink Crane's dive. No soft
  glow/ghost substitute for the blow. Enemy/boss wind-ups ease in (`k^1.3`)
  and strikes snap out then settle (`1-(1-k)^1.7`).
- **Impact contract**: hitstop tiers light .055 s / heavy .095 s / crit
  .12 s (boss hits same); hit bodies get recoil squash-and-shove (2 px light,
  4 px heavy, wider + shorter sprite through the freeze, decays after);
  impact star shrunk and moved to the contact side so it stays off the
  body's centre; sparks fly away from the attacker; kill slow-mo raised to
  .22 and kill hitstop to .08; parry hitstop .10.
- **Skills/doc reference**: unchanged 5.0 VFX sheets + Style meter. New
  `docs/kagami/redesign-5.1.md`, architecture + combat animation standard
  updated, backlog KG-065.
- QA **46/46**, 0 console errors (new contracts: uneven hold sheets sum to
  frame data and stay in sync; smear frames on wind-ups; hitstop tiering +
  recoil + off-centre stars). Title footer `v5.1 · PERFORMANCE`; before/after
  stills and a 60 fps focused reel in `qa-shots/`.

## KAGAMI 5.0.0 — Style (2026-12-27)

- **VFX sprite sheets**: new `apps/kagami/js/vfx-art.js` bakes 23 anchored
  multi-frame pixel strips (no network assets): projectiles `ember`, `ink`,
  `wave`, `feather`, `blade`, `bladeInk`, `tide`; skill/impact sheets
  `castRing`, `petalStorm`, `glassBell`, `glassShatter`, `chainLink`,
  `hookHead`, `mirrorCut`, `mirrorBurst`, `foxfirePool`, `foxfireBurst`,
  `plumMark`, `plumBolt`, `plumBurst`, `inkPool`, `petalGuard`, `guardBreak`.
  Projectiles are no longer rectangles: they use animated sheets with a 1 px
  ink rim, hot-core/cool-rim ramps and comet-trail particles.
- **FX queue + renderer**: `game.fx` with `spawnFx` / `updateFx`, `drawFx` /
  `vfxDraw` floor/over layers; multi-part sequences for Chain Draw (link chain
  + animated hook, reel) and Mirror Image (3 cooling attack-pose ghosts +
  ripple + mirrored cut arcs).
- **All 8 active skills rebuilt as sequences**: Petal Storm spiral-petal nova;
  Chain Draw chain+hook+reel; Mirror Image ghost dash + double cut; Glass Bell
  mandala then shatter burst/stun; Foxfire Step burst + animated trail pools;
  Ink Tide wave projectile + ink burst; Plum Rain ground sigils + falling
  bolts + five-petal bursts; Sakura Guard orbiting ward + guard-break FX.
  Skill hits/guards/kills keep the existing zoom, hitstop and flash.
- **Style rank meter** (`STYLE_RANKS`): D → C (60, CLEAN) → B (180, BRUTAL) →
  A (360, ARTFUL) → S (600, SAKURA). Gains on hits, heavies/skills, crits,
  guards, perfect dodges, parries and kills; decays after 2.4 s idle; taking a
  hit cuts score to 40%. Rank-up fires ring + zoom + callout + bloom bonus
  (+ petal storm at S). Top-right HUD box shows rank letter + progress bar.
- **New game-dev skills installed** under `.opencode/skills/`: 2MeterScale
  pixel-motion family (9 animation skills, MIT) and our `pixel-vfx-craft`
  distillation of spritefx/pixelfx craft rules.
- Title footer `v5.0 · STYLE`; `ART_VERSION` 50; saves (`kagami_v4_save`),
  controls and story budget unchanged.
- QA **43/43**, 0 console errors (VFX sheet coverage, all 8 skill FX
  sequences, projectile trails, style climb/break). Before/after stills and a
  focused skill/VFX reel in `qa-shots/`; docs `redesign-5.0.md`, architecture,
  combat animation standard, backlog KG-064.

## KAGAMI 4.6.0 — Tempo (2026-12-27)

- Combat feel pass: snappier frame data (light1 .18s, light2 .19s, light3 .29s,
  heavy .37s, cleave .43s, dash attack .27s), input/window timings re-tested.
- Juice: crisp hit-star flashes at every impact, camera zoom punch on hits,
  parries, boss phases and kills, soft active-swing afterimages behind the
  blade, perfect-dodge reward (`DODGE` callout + bloom + slow-mo beat) on dash
  or flip i-frame passes, and new low-sprint dash cutout with trailing ghosts.
- More animation frames + new hero cutouts: `hero-run-b.png` alternates into an
  8-frame two-stride run cycle; `hero-dash.png` powers a new 4-frame dash
  strip; `hero-hurt.png` powers a 4-frame recoil strip. Attack strips expanded:
  light1/light2 5→7, light3 6→8 (2 active), heavy 7→9 (2 active), cleave 8→10
  (2 active), dashatk 4→6, cast 4→6, parry 3→4, flip 4→6.
- Enemy/boss strips expanded: every yokai idle 4→6, windup 5→7, strike 3→5;
  Bell Widow idle→7, windup→7, strike→5; Ink Crane fly 5→8 (full loop),
  dive 4→6 (played across the dash). Rage palette clones reuse all frames.
- QA 39/39, 0 console errors (new hit-juice and perfect-dodge contracts;
  timing/strip assertions updated); docs `redesign-4.6.md`, architecture note,
  combat-animation standard, backlog KG-063; before/after captures + focused
  combat reel in `qa-shots/`.

## KAGAMI 4.5.0 — Night Parade (2026-12-27)

- Rest of the cast now matches the generated hero art: all five yokai
  (Ink Rat, Lantern Imp, Umbrella Yokai, Koi Spirit, Oni Brute), both bosses
  (Bell Widow, Ink Crane) and Kiku's dialogue portrait.
- Assets in `apps/kagami/assets/`: `mon-*-{idle,strike}.png` (5 pairs),
  `boss-widow-{idle,strike,slam}.png`, `boss-crane-{fly,dive}.png` and
  `kiku-portrait.png` (64x64). Every cutout is chroma-keyed from Bing Image
  Creator (MAI-Image-2.6-Flash) green-screen art with despill, anchored fixed
  canvases, 1 px navy outline and 64-colour palette.
- `enemies-art.js` / `boss-art.js` build the same strip counts as before from
  the cutouts via anchored transforms: yokai idle 4 / windup 5 / strike 3 plus
  chase/run/swim/step/open; Bell Widow idle 5 / windup 5 / strike 3; Ink Crane
  fly 5 / dive 4. Rage phases are palette clones (widow oxblood/ember, crane
  steel/jade) preserving silhouette and timing. `?noart` falls back to the
  previous Pen frames per character.
- Kiku's dialogue portrait is a pixelised 64x64 generated illustration loaded
  via `registerKikuPortrait` with the Pen fallback intact.
- QA 37/37, 0 console errors (new generated-cast size assertion); docs
  `redesign-4.5.md`, architecture note, backlog KG-062; fresh stills.

## KAGAMI 4.4.0 — The Keeper Redrawn (2026-12-27)

- Main character art completely replaced: seven generated full-body anime
  pose cutouts (base, run, windup, slash, rise, cast, guard) on a shared
  224x144 transparent sprite canvas / foot anchor, 104 px body height.
  Sources came from Bing Image Creator (MAI-Image-2.6-Flash, green-screen
  prompts), keyed with a per-image corner-sampled chroma matte, despilled,
  1 px navy outline, 64-colour palette (97 KB total in
  `apps/kagami/assets/hero-*.png`).
- Ink form and Mirror Thief are palette swaps of the same generated poses
  (indigo/jade and violet/rose, skin protected) instead of separate
  procedural builds.
- Animation strips keep the 4.3 timeline contract: idle 6, run 8, light1/2 5,
  light3 6, heavy 7, cleave 8, dashatk/cast/flip 4, parry 3, hurt 2, built
  from the generated poses plus anchored rotation/scale variants. `?noart`
  still falls back to the old Pen strips.
- QA 36/36, 0 console errors (new generated-hero assertion); docs
  `redesign-4.4.md`, architecture note, backlog KG-061; fresh stills.

## KAGAMI 4.3.0 — Painted Worlds, Real Swings (2026-12-27)

- Generated painted backdrops replace the procedural title and arena bakes:
  640x360 PNGs in `apps/kagami/assets/` loaded before boot, with the old Pen
  bakes kept as automatic fallback (`?noart` forces them). Title key art and
  Shrine come from FLUX.1-schnell (HF Space); the five remaining arenas from
  Bing Image Creator (MAI-Image-2.6-Flash), cropped to 16:9 and each
  downscaled/palette-quantised to the game grid.
- Title screen uses the painted poster (procedural Hina hidden when it is
  loaded) and an ink plate keeps the menu readable.
- Combat animation rewrite: multi-frame attack strips (light 5, light3 6,
  heavy 7, cleave 8, dash attack/cast/flip 4, parry 3, hurt 2, run 8) walked
  through `[pre-contact | active | post-contact]` segments on the hit clock;
  contact lands on `active[0]` and holds through `active[1]`, follow-through
  covers recovery. Enemy wind-ups now 5 poses and strikes 3; Bell Widow
  wind-up 5 and Ink Crane dive 4.
- New standard `docs/kagami/combat-animation-standard.md`, docs
  `redesign-4.3.md`, architecture note; QA 35/35 with 0 console errors
  (cross-platform Playwright runner), 6 new animation contracts; portal card
  refreshed; backlog KG-059/KG-060.

## KAGAMI 4.2.0 — Redrawn (2026-12-23)

- Art overhaul so the game no longer reads like 4.0/4.1 at a glance; image
  generation retried and still blocked by empty API balance, so all art is
  hand-authored with the pixel rasteriser.
- Hero redraw (`hina.js`): new hair/ponytail/ornaments, larger expressive
  face, crimson haori with gold hem and sakura crest, lined bell sleeves,
  pleated hakama, tabi/zori, obi knot, ribbon tails, detailed katana and an
  indigo/jade Ink form with chain-whip, droplets and sickle hook; porcelain
  masked Mirror Thief. Title and ending animate the idle strip.
- New title key art: recomposed night sky, larger cracked moon, pagoda, cloud
  sea, grand torii with shimenawa and lanterns, sweeping crossbeam, carved
  stone fox guardian, two lush sakura boughs, sky lanterns, new logo/menu
  treatment (`v4.2`).
- Arena redraws: Shrine lantern strings, sky lanterns and bough; Bamboo
  layered moon corona, lantern strings and fireflies; Sanctum stained-glass
  rose window around the mirror plus crystal votive chains.
- QA 29/29, 0 console errors; fresh review stills, portal card, docs
  `redesign-4.2.md`, architecture note, backlog KG-058.

## KAGAMI 4.1.0 — It Moves, It Hits, It Reads (2026-12-23)

- Animation pass: baked frame strips for Hina (idle/run/light×3/heavy/cleave/
  dashatk/cast/parry/flip/hurt in both forms), the Mirror Thief, all five
  yokai and both boss palettes; new `hina.js`, `enemies-art.js`,
  `boss-art.js`, `icons.js`; Bell Widow canvas widened so the mallet never
  clips; 5-step pixel death dissolve; live frame pickers in `render.js`.
- Combat pass: standing attacks and skills auto-aim at the nearest foe;
  perfect parry opens a 0.85 s riposte (×1.75, `RIPOSTE` callout, extra
  hitstop/shake/white ring); airborne foes take +12 % juggle damage; kills
  launch with slow-mo and dissolve; faster movement/dash and tighter frame
  data; denser early Shrine and Bamboo waves.
- Art pass: crisper solid-pixel rings, crescents, telegraphs and slashes;
  Shrine gains nobori banners, fox statues, a sakura tree and puddles; Bamboo
  gains a weathered torii, mist shafts, jade pools, stepping stones and lily
  pads; Sanctum gains dais steps, pillar reflections and a light beam.
- `dev/art.html` rebuilt with scene mocks, animation strips and boss sheets.
- `scripts/kagami-qa.mjs` now 29/29 (auto-aim, riposte, juggle, strips and
  dissolve) with clean per-stage review stills and action shots; 0 console
  errors. Docs: `docs/kagami/redesign-4.1.md`, architecture updated, portal
  card refreshed, backlog KG-057.

## KAGAMI 4.0.0 — A Proper Fight (2026-12-23)

- Complete remake from zero: old iso 3.0 app removed; new 640x360 3/4-view
  single-screen arena game in 7 modules.
- Baked pixel art: three painted arenas (Vermilion Shrine, Bamboo Sea,
  Moonmirror Sanctum) with boss variants, title key art, ten Hina frames,
  five yokai, three bosses, twelve skill icons; lantern-lit courts, moon,
  ambient petals/motes.
- Combat verbs: 3-hit light chain, heavy + charged Cleave, 2-charge dash
  that cancels any attack recovery, dash-attack, perfect parry (slow-mo,
  stagger, reflect), Flip between Sakura Blade and Ink Chain, Bloom, three
  drafted active skills + passives.
- Every enemy blow has a real floor telegraph + tell; attack tokens, poise
  breaks, umbrella guard breaks, oni slams, koi fans, lantern lanes.
- Three regions x (arena + boss): Bell Widow, Ink Crane, Mirror Thief, each
  with a 50% phase transition and new patterns. Reward draft after every
  fight; 12 skills, 3 levels each.
- Story cut to two short conversations; ending still; death Retry keeps
  everything; Continue after reload; old 3.0 saves ignored (`kagami_v4_save`).
- `scripts/kagami-qa.mjs`: 25/25 headless checks, zero console errors,
  review stills in `qa-shots/`. Portal card refreshed with new key art.

## KAGAMI 3.0.0 — Nightbloom (2026-12-23)

- Full makeover (`docs/kagami/redesign-3.0.md`): Moonlit Lacquer 30-colour
  palette, painted per-arena court plates (landmark, calm floor, lantern
  pools, re-lit reflection), poster title key art, larger outlined Hina,
  redesigned yokai silhouettes, bright gameplay VFX, Kiku dialogue portrait.
- Silent HUD: petals + Luster top-left, three skill glyphs with keycaps
  bottom-right, rank only in combat, boss bar bottom-centre, 2.5 s room
  caption. No banners, toasts, door sentences, form chip or memory counters.
- Hades-pace combat: crisp acceleration, 2-charge dash that cancels any
  recovery, 4-hit chain with buffer, charged heavy launcher, flip-cancel and
  mirror cut, slow-mo parry + riposte, executes, hitstop/shake/warm flashes.
- 8 yokai archetypes with telegraphed wind-ups and attack tokens; 4 bosses
  with three visibly distinct phases each.
- Story cut to exactly two conversations (cold open + Mirror Thief); NPCs,
  quests, story gates, hub walking and the ending choice are gone. Ending is
  one illustrated still + THE END.
- 4 regions x 5 fights = 20 sealed arenas over painted sets; clear any arena
  for a 1-of-3 skill draft (8 active skills on I/O/P + passives, 3 ranks),
  bosses give keystones. Shrine hub is a 3-page menu (Gate / Mirror /
  Altar), plus Duels rematching defeated bosses. Death opens a Retry card
  and keeps everything.
- Portal card refreshed with the new key art; QA harness flow/migration/
  loadout/arena-UI/labs all pass with zero console errors.

## SKYBOUND 2.0.0 — STREET BRAWLER (2026-12-22)

- Complete game replacement: the flying ring-chaser is retired. SKYBOUND is
  now a side-scrolling comic-ink beat-'em-up.
- Grounded Nova with a real run cycle and a 3-hit jab → cross → uppercut
  combo; dash with i-frames; grunts, bottle throwers, armored bruisers.
- Four arenas (5th & Hero, Market Street, The Docks, City Hall) with waves,
  GO travel and the two-phase boss The Warden (slam, charge, wall stagger,
  phase-2 shockwaves).
- Comic-cover menu, compact HUD, touch landscape controls + portrait rotate
  gate, POW/BAM hit bursts, arcade synth soundtrack, daily leaderboard kept.
- Three verbs on every device: Move (WASD/arrows/stick/touch), Strike
  (J/X/click/pad X), Dash (Space/Shift/pad B). 2.0 removes Three.js and
  every flight system.

## Abyssfall Blood 0.35.0-blood — 2026-12-30

- Full Blood-language port in `apps/blood-abyssfall/`: stage generation,
  anomalies, bosses, drop plans, physics, scoring/combo, jackpot, slots,
  drafts, all 24 upgrades, Pip wagers, Mab, gate, tutorial and game-over flow
  compile into a dependency-free 110 KB `game.wasm` (38.5 KB gzip).
- Reuses the original Canvas2D renderer, HUD, DOM screens, save/meta, settings
  and WebAudio synth around a thin snapshot bridge; original `apps/cometfall`
  stays untouched as the reference.
- Core simulation benchmark: Blood/WASM 2.79× faster than JS modules in
  Chromium on the 200 × 6 × 10-stage workload; the whole-app update loop is
  at parity (1.02×, median of 5 interleaved rounds) because the snapshot bridge
  offsets the gain and rendering/DOM dominate real frame time.
- 7 Blood tests + Playwright QA suite `scripts/test-blood-abyssfall.mjs`
  covering base flow, UX, progress/meta, reroll/skip/build, Pip/Mab/updraft/
  lanes, bosses, win tier, vault gate, fever, daily, mobile and gamepad input.

## Abyssfall 0.35.0 — 2026-12-27

- Exact drop preview: one ballistic lane per pearl (gravity, wall bounce,
  first-peg cross and bounce hint), colour-coded lanes, a cradle showing 1/2/3
  waiting pearls, and an X2/X3 badge beside the launcher. Twin Drops and
  Split Bet draw two lanes; the preview always matches what launches.
- New epic Triple Shot card: every drop launches 3 pearls in a fan and
  overrides Twin Drops; preview shows all three lanes.
- How to Play lane-preview copy and screen-reader drop-count status.

## Abyssfall 0.34.0 — 2026-12-27

- Round 3 interactivity: Pip the Croupier one-drop wagers (tap PIP to
  accept/decline; ward or 6-peg targets with pearl/score stakes) and Mab the
  Railrunner (B / Mab button bats a low pearl back toward aim once per table).
- New cards: Updraft Blast, Ward Chain, Pair Up; slot cabinet legend and
  FEVER +25% HUD label; aim preview default-on with first-bounce hint.
- Round-2 layout fixes: wrapped banners inside board, wrapped toasts,
  tutorial/hint collision fixed, opaque phone How-to, legacy pause toggles
  removed, 44px phone menu buttons, larger Chip Cage text, spelled-out phone
  boss tags, touch tutorial copy. Difficulty smoothed stages 7-10.

## Abyssfall 0.33.0 — 2026-12-27

- Phase 5: controls, feel, accessibility, mobile and onboarding. Title +
  pause Settings (volume sliders, motion, shake, bloom, pixel, aim preview,
  every-hit score, test SFX); 8-plaque How to Play; 3-beat tutorial; Esc
  closes modals + focus trap + game-over autofocus; live sr status; 44px
  phone targets; phone HUD area name; neutral normal pegs; deterministic
  anti-stuck; wider/slower gate; stale drop fast-forward; twists every
  stage 2+.
- 27 logic checks; UX/progress/desktop/mobile/daily/gate/win/reroll/hot/boss
  QA pass; bot naive median 9, skilled median 11, max 23.

## Abyssfall 0.32.0 — 2026-12-27

- Phase 4: meta, Daily and world picker. Chip Cage now has 8 perks and a
  642-chip track (House Credit, High Limit, House Cut, Short Fuse + raised
  caps); 12 inline-read souvenirs with skin swatches and 8 skins.
- House Rules tier after clearing the World 6 boss (+tier ward/boss HP,
  +25% chips per tier); Daily gets a deterministic daily rule, 7-day
  calendar, title summary and rule-named share line; world button opens an
  explicit chooser sheet with lock/boost info.
- 26 logic checks; progress/desktop/mobile/daily/gate/win/reroll/boss QA
  all pass; desktop/phone screenshots reviewed.

## Abyssfall 0.31.0 — 2026-12-27

- Phase 3: draft clarity and build depth. Reroll excludes the previous hand,
  rarity shows shape+word badges, Wardbreaker copy fixed, skip-for-pearl
  added, and a Power-ups drawer (desktop + phone) lists owned cards with
  rarity, stacks and effects.
- New behaviour-changing epics: Bombardier (ward/boss hit AoE), Second Wind
  (refund a no-ward drained pearl once per run), High Roller (slot triples
  5×). New icons and slot pay text follow the boosted multiplier.
- 25 logic checks; QA reroll checks no repeats, rarity badges, skip, build
  drawer and Escape close.

## Abyssfall 0.30.0 — 2026-12-27

- Phase 2: Bosses 2.0. Six bosses cover Worlds 1-6: The House, The
  Dealer, The Pit Boss, The Shark (vertical sweep), The Vault (shielded
  while guards live), The Collector (skims updrafts).
- Every phase 2/3 beat changes state: wider sweep / blink step, guard
  re-deals (revive or fresh reserve spawn), pearl magnet + payout cuts,
  guard calls, shield re-plating, updraft skims. Persistent boss chip on
  the HUD; phase banners queue until a live drop ends.
- New pixel art for Shark, Vault and Collector plus magnet rings; full
  sweep/reserve-spot arena clearing; QA `--boss` covers all six bosses.

## Abyssfall 0.29.0 — 2026-12-27

- Phase 1 of the judge feedback: real-run economy, difficulty curve and
  scoring scale. Pearls cap at 9 (overflow becomes score), clear pays +1,
  lucky pegs feed jackpot, hearts rarer, head starts cap at 8 boosted picks.
- Ward HP/count and boss HP now ramp steeply after stage 13 to end the
  snowball; first boss stays fair (bare sim 83% within 6 drops).
- Bell 1500+450×stage, dud 900+180×stage, jackpot 1600+380×stage × mult;
  win tiers 15k/40k/100k; fever ×3 charges jackpot 25% faster; How to Play
  lists charge and slot values.
- Chips: `min(45, 6 + 2×(stage-1) + floor(sqrt(score)/120))`.
- New `scripts/cometfall-runs.mjs` bot. 48/48/24/24 trials: naive median
  stage 8, skilled median 14, max 27, World 3 median 14, avg chips 26-45.

## Abyssfall 0.28.0 — 2026-12-26

- Harder defaults: 5 starting pearls, 2 updrafts, 1 gate refund per table.
  Wards scale in count and HP; boss wards take 2-3 hits; warden HP scales
  with depth and fights through three phases (2/3 and 1/3 HP), shown by
  gold ticks on the HUD boss bar.
- Boss mechanics: The House slides side to side across a sweep-cleared lane;
  The Dealer revives up to 2 fallen orbiting guards at each phase; The Pit
  Boss skims a pearl (never the last) and cuts payout to 0.60 then 0.45.
  Guard orbit and boss speed ramp 1.45x/1.95x per phase.
- Fresh-loadout 6-drop balance sim (stages 1-20): 99/99/95/96/62/73/70/76/
  62/61/58/60/56/60/46/28/29/28/21/29% clear. New `--boss` QA flag; 23
  logic checks and all browser QA flows pass.

## Abyssfall 0.27.2 — 2026-12-26

- Draft card spacing fixed: tags/names/effects have consistent gaps, the
  effect block reserves two lines so pips align across cards, and phone rows
  centre the sigil with even padding. Both drafts still fit without scroll.

## Abyssfall 0.27.1 — 2026-12-26

- Power-up draft cards show their one-line effect again under the name
  (icon, tag, name, effect, pips); rarity labels remain removed.

## Abyssfall 0.27.0 — 2026-12-26

- Simpler mechanics: removed the Pot / Bank-or-Ride bet and the separate
  Heat / Hot Streak meter. Score + one Combo multiplier + Jackpot meter +
  power-up draft remain; combo x3+ is a visual-only fever glow.
- Jackpot at 100% pays `(900 + stage*150) * multiplier` straight into score.
  Slot bounties remapped to Cherry/Bell/Lemon/Clover/Diamond/BAR and Lucky 7
  (Diamond +15% jackpot, BAR +1 updraft cap, Lucky 7 +12% / x3 on triple).
- Less copy: draft cards show icon, name, tag and pips only (effects in
  tooltips); How to play is six short plaques; pot/heat/rarity labels gone
  from desktop HUD, mobile strip and menus.

## Abyssfall 0.26.0 — 2026-12-26

- Full screen review: Game Over, Pause, Chip Cage, How to Play and Release
  Ledger restyled to the pixel-cabinet language and cut down to the essentials.
- Game Over stage tile fixes the 3-line wrap (W2 · 2/5); pixel share strip for
  Daily; Chip Cage compact perk rows + souvenir chips; 7 short rules plaques.
- All menus fit a 390x730 phone screen without scrolling.

## Abyssfall 0.25.0 — 2026-12-26

- Minimal phone HUD: slim score + pearls/wards/jackpot top strip, one thin
  info line (stage, boss, twist or combo), no bottom bar, hint text, power-up
  rail or updraft pips. Board is full width again; Updraft floats alone.
- Simplified title: logo, short tagline, one-line world picker, three buttons
  and a tiny footer (skin dot, How to play, version stamp for the ledger).

## Abyssfall 0.24.0 — 2026-12-26

- Less is more on the draft screen: removed the subtitle, rarity legend note,
  pot hint sentence and per-card stack prose; pot row hidden at zero.

## Abyssfall 0.23.0 — 2026-12-26

- Board fits the free area between HUD margins on all viewports (shared
  hudMetrics), so HUD panels never hide the launcher, top pegs, Twist row or
  controls on real phones.
- Redrawn launcher cradle + brighter aim arc; slimmer mobile strips; Twist in
  its own row; compact landscape pips; wrapping mobile banners.
- Fixed stray origin particle square in the first second of a run.

## Abyssfall 0.22.0 — 2026-12-26

- Power-up draft redesigned as pixel cabinet cards: lacquer plaque frames,
  square sigil plates, mono uppercase titles, role tags and rarity labels.
- Phone layout fixed: compact horizontal card rows, tighter pot and legend
  controls, so header + all three cards + reroll fit one screen without scroll.

## Abyssfall 0.21.0 — 2026-12-26

- New pixel-art title stage drawn on the game canvas: velvet curtains,
  spotlights, marquee bulb frame, drifting suits/coins/glitter and a slot
  cabinet with spinning reels and a lever.
- Title restyled as an arcade-casino marquee: chunky gold/cream mono lettering,
  gold-bordered plaque buttons, lacquer best-line strip and footer tabs.
- Shared 16x16 slot symbols moved to slotart.js for both the slot and title.

## Abyssfall 0.20.0 — 2026-12-26

- Cabinet HUD redrawn on the game canvas in pixel art: bitmap 5x7 font,
  gold/red lacquer panels with bulb corners, pixel icons, segmented combo/heat
  and jackpot gauges, power-up chips, updraft pips, boss bar and twist plaque.
- Side columns in landscape and a top strip + bottom deck on phones sit in the
  letterbox margins, so the playfield is never covered. Pixel score popups,
  restyled buttons and toasts, and the HUD hides on menus.

## Abyssfall 0.19.0 — 2026-12-26

- Worlds save progress: six areas of five tables (Brass Lobby to Violet Pit),
  one room theme per area, boss at table 5. Clearing a boss unlocks and selects
  the next area; the title screen cycles unlocked areas, and starting later
  grants a head start of 5 power-ups per area skipped.
- Jackpot: the HUD shows JACKPOT percentage and POT labels, charges pop
  "+N%" at their source, fill rate is roughly three times slower, and the
  takeover names the payout.
- Menus: power-up cards show rarity legend, role tags, stack counts and pot
  advice; Chip Cage perks show Now to Next; how-to rewritten.
- Music: a new swing lounge loop (walking bass, off-beat piano, brushes,
  vibraphone) that builds with combo.

## Abyssfall 0.18.0 — 2026-12-25

- Fixed clipped-gradient headlines ("force", the Abyssfall logo, JACKPOT)
  that could render black in some browsers: solid bright gold with outlines.
- Peg hits scale up and flash white with a four-point impact star; chunkier
  score popups and a bigger combo bounce.
- Draft cards recoloured to casino burgundy and gold with hover tilt, deal-in
  overshoot and a foil sheen on rare/epic cards.

## Abyssfall 0.17.0 — 2026-12-25

- Pop pass: slot wins stamp PAIR!/TRIPLE!/LUCKY 7! over the reels with a gold
  payline, cabinet rattle, coin bursts and a dedicated jingle.
- Hot streak enters neon mode: HOT STREAK marquee sign, rainbow rim bulbs,
  rainbow card suits and a pulsing warm screen wash.
- Jackpot becomes a full-screen takeover with rays, a giant JACKPOT word and
  hopping 7-7-7 reels; colored glitter twinkles fill the room.

## Abyssfall 0.16.0 — 2026-12-24

- Classic slot-machine look: rooms cycle bright casino colours (red carpet,
  green baize, royal blue, amber, ruby, violet).
- Stage slot rebuilt as a red-and-gold cabinet with chasing bulbs, a pull
  lever, cream reels, a red payline and pixel-art symbols (Cherry, Bell,
  Lemon, Clover, Diamond, BAR, Lucky 7).

## Abyssfall 0.15.0 — 2026-12-23

- Stage payout is now a slot machine: three reels spin after every clear,
  pairs pay, triples pay ×3, and the ★ symbol charges the jackpot meter and
  the pot. Reels lock left to right and the draft waits for the spin.

## Abyssfall 0.14.0 — 2026-12-23

- Bank or ride: the draft now shows the jackpot pot with two choices. Bank it
  for guaranteed score, or let it ride at ×1.5 and keep it exposed until the
  next jackpot (or lose it if the run ends).

## Abyssfall 0.13.0 — 2026-12-23

- Full casino reskin: the deep-sea setting retires. The board is a neon
  casino parlor (spotlight cones, velvet drapes, drifting card suits and
  chips, gold sparks, marquee-lit table) with six room moods and poker-chip
  peg hues.
- Boss cast renamed and redrawn: The House (top hat and bow tie), The Dealer
  (card fan and ante chip), The Pit Boss (roulette wheel).
- Stage names Brass Lobby to Last Call (Jackpot floors beyond), chips as the
  currency, and casino copy across menus, upgrades, anomalies, perks, skins,
  achievements, the README and the portal card.

## Abyssfall 0.12.1 — 2026-12-23

- Fix: the updraft impulse was inverted and pushed the pearl downward
  (positive vy is upward on this board). `updraft()` now lives in sim.js with
  the sign convention documented and a regression test.
- The aim column stays faintly visible mid-drop so the steer direction reads,
  and the updraft slow-mo is a touch longer.

## Abyssfall 0.12.0 — 2026-12-23

- Nudge reworked into Updraft: it lifts the pearl and steers it toward the aim
  line (with slow-mo, a rising whoosh and a cyan wind burst) instead of shoving
  it downward at random. Aim can be steered mid-drop from mouse, keyboard and
  gamepad, so the updraft direction is a real choice.
- Copy across the HUD, how-to, anomalies, upgrades and the pearl forge now says
  updraft.

## Abyssfall 0.11.0 — 2026-12-23

- Addiction pass: the HUD tracks your personal best live and flips it gold with
  a New record banner when you beat it mid-run.
- Named combo ladder (WARM to ABYSSAL) with a HUD tier label and banners on the
  big milestones.
- Jackpot near-misses ("92% · so close") and a weighted stage-clear bounty
  reel: pearls, score, heat, draft luck, pot or a permanent nudge cap.

## Abyssfall 0.10.0 — 2026-12-23

- Bubble redesign: regular pegs are now large glossy jewel bubbles in six
  candy colours, drawn per-pixel with dark outlines, gloss highlights and rim
  light. Special pegs carry stamped 7x7 glyphs on saturated hues (gem, star,
  clover, heart, shield, burst) with animated extras: tentacled ward eyes that
  track the pearl, bomb spikes and a spinning rainbow prism ring.
- Bigger board: peg radius 0.19 to 0.30, pearl radius 0.21 to 0.27, with
  rescaled grid/ring/spiral spacing and boss clearances so stages keep their
  density and stay passable.

## Abyssfall 0.9.0 — 2026-12-22

- New palette: a Balatro-inspired crimson and gold deep - warm magenta water,
  gold chrome, cream pegs and vivid red, blue and teal accents. Every stage
  theme recoloured, plus the HUD, the upgrade sigils and the app theme colours.

## Abyssfall 0.8.0 — 2026-12-22

- Bigger pearl (collision radius 0.21, peg spacing widened to keep passability),
  punch-zoom on ward breaks, win tiers and jackpots, and peg bursts that grow
  with the combo multiplier.
- Gamepad support: left stick aims, A drops, X nudges, Start pauses - Steam
  Deck ready, with a fake-gamepad QA test.
- Installable app: manifest, 192/512 icons and an offline service worker
  (network-first), so it can run as its own window on the Deck.
- Dev tooling: `scripts/serve-cometfall.mjs`, a no-cache LAN server that prints
  every device URL for testing on the Deck or a phone.

## Abyssfall 0.7.0 — 2026-12-21

- Pop pass (CF-024): phones render at native pixel density, the reef is
  brighter, score popups are bigger and outlined, every hit throws gold chips,
  caustic bands drift down the vault and small fish cross the water column.
- Fever: during the hot streak the comet glow and trail cycle through a
  rainbow, and the jackpot fires a coin shower.
- Biome palettes: each stage theme owns its water ramp, peg tint and kelp
  depths; ward eyes blink as well as follow the pearl.

## Abyssfall 0.6.0 — 2026-12-21

- Boss roster (CF-022): the Leviathan's Eye (hardened wards), The Maw (sealed
  gate) and the Angler (dim waters) take turns by depth, each with its own
  pixel silhouette and debuff rule, hp that scales with depth, and a named HUD
  bar.
- Brighter abyss: more chroma and contrast across peg colours, water bands,
  kelp and the vault window, keeping the ink floor a deep indigo.

## Abyssfall 0.5.0 — 2026-12-21

- Casino layer (CF-021): marquee bulbs, BIG/MEGA/COLOSSAL win tiers with
  coin showers, a rolling payout counter, a jackpot pot fed by crystals,
  press-your-luck draft reels (one more hand for a pearl), an 8 s hot-streak
  double-payout window, and casino audio (coin, reel, win stings, pot ticks).
- Force cards redesigned: 4x pixel sigils, layered medallions, rarity foil
  and a staggered flip reveal.
- Organic reef: three peg variants, contact shadows, ward eyes that track the
  pearl, and a depth gradient inside the vault window.

## Abyssfall 0.4.1 — 2026-12-20

- Custom 16x16 pixel sigils for every upgrade (CF-019), painted onto canvases
  in the draft cards and the build rail.
- Living abyss background: parallax kelp, rising bubbles, caustic shimmer,
  and life that reacts (plankton scatter, bubbles pop as the pearl passes).
- Pixel-taste pass (CF-020): whole-number canvas scaling with letterboxing,
  flat water bands with narrow dithered seams, hue-shifting ramps that never
  fall to black, depth-correct kelp.

## Abyssfall 0.4.0 — 2026-12-20

- Deep-sea rework (CF-018): the game is now **Abyssfall**. The cosmic vault
  becomes a bioluminescent abyss - the comet is a pearl, the Star forge is the
  Pearl forge, stardust is silt, the Daily drop is the Daily dive and the
  Warden is the Leviathan. New palette, stage, anomaly, skin, upgrade and perk
  names. The app URL stays `/cometfall/`.
- True 2D pixel renderer: `view.js` is a 2D canvas renderer on one art grid
  (integer pixels, nearest-neighbour upscale, ordered-dither water backdrop,
  pixel primitives for every peg type, pixel particles and rings). three.js is
  removed - 795 KB lighter.
- Fixed a negative-`dt` clock bug: under heavy load the first rAF timestamp can
  predate boot-time `performance.now()`, which poisoned animations. `dt` is now
  clamped at zero in `main.js` and in the view.

## Cometfall 0.3.0 — 2026-12-20

- Pixel mode (CF-017): the 3D vault renders into a half-resolution target,
  upscaled nearest-neighbour and quantised to 26 levels with a 4x4 Bayer
  dither on the pixel grid; the DOM HUD stays crisp. Pause-menu toggle,
  persisted in the save.
- Souvenirs (CF-015): five comet skins and six achievements. Skins unlock with
  achievements, are selectable on the title, and only retint the comet.
- Warden boss pass (CF-011): the guard ring orbits (the orbit corridor is
  cleared at generation), the eye pulses, and boss clears bias the next draft
  toward rare/epic forces.
- Force sigil draft cards and feel details: peg hit-kick, drain near-miss
  feedback, segmented combo gauge.

## Cometfall 0.2.0 — 2026-12-20

- Vault anomalies (CF-014): six per-stage rule twists rolled from the stage
  seed - crystal bloom, comet rain, ward surge, hollow vault, dense vault and
  twin moons. Each is announced on the stage banner and shown as a HUD chip;
  boss stages only draw boss-safe twists. New `apps/cometfall/anomalies.js`.
- Daily Drop (CF-010): the run summary shows a shareable result line with a
  Copy button. Daily bests stay separate from all-time bests.
- QA: `scripts/cometfall-qa.mjs` gains `--daily` (same layout across reloads,
  share line) and `--anomaly`; desktop and mobile flows are clean. Logic suite
  is at 11 checks.

## 0.40.0 — 2026-12-20

- Hero content, first slice (LD-068): field notes. Discovering a landmark or
  structure leaves a deterministic line of lore in the save, paid once (+2
  lumen) and toasted after the discovery message. Notes persist, merge across
  devices with the cloud save and are counted in the hangar stats line.
  `test-meta` covers payout-once, reload and merge; smoke passes.

## 0.39.0 — 2026-12-19

- Progression depth (LD-068): hangar Upgrades tab with three lumen-bought,
  three-level tracks - Tuned Engine (thrust/top speed), Rudder Weave
  (yaw/pitch) and Lift Vanes (climb/dive). Levels persist in the save, merge by
  max across devices and apply to the flight model immediately on purchase.
  `test-meta` covers level curves, purchase caps, reload and merge; smoke
  checks the tab renders all three tracks. Full unit gate and smoke pass.

## 0.38.0 — 2026-12-19

- Weather layer (LD-068): new `apps/lumen-drift/weather.js` with a
  camera-following rain `LineSegments` pool and a slow
  clear → drizzle → rain → storm cycle; the palette cools and dims with the
  storm gloom (shared with the day/night tint). `?weather=` pins a state and
  `?debug=1` exposes `weather`/`setWeather`. Cosmetic only - the gameplay gust
  system is untouched. Full unit gate and smoke pass.

## 0.37.0 — 2026-12-19

- Living world day/night cycle (LD-068): a 10-minute cycle tints the shared
  palette toward night (terrain and horizon darken, accent/orb glow stays),
  the sky deepens to indigo and reveals a twinkling star field. Season colour
  transitions keep running underneath; `?day=0..1` pins the phase and
  `?cycle=off` freezes it, and `?debug=1` exposes `setDayPhase()`/`livingWorld()`.
  Low/mid tiers get the same logic; smoke and the full unit gate pass.

## 0.36.0 — 2026-12-19

- PC density pass: the high tier raises ecosystem/fauna radius and caps (×1.08
  radius, ×1.2 caps), effects ×1.15 and fog ×1.04 for a livelier valley on
  desktop. Low/mid unchanged; the adaptive scaler still steps quality down on
  slow frames. Smoke passes.

## 0.35.1 — 2026-12-19

- Controls fix (LD-067): keyboard state now maps `e.code` (physical keys)
  instead of `e.key`, so Shift/Caps Lock/layout cannot split or stick
  W/arrows/Shift (`ShiftLeft` and `ShiftRight` share one identity).
  Arrow-key look softened (pitch 1.25 → 0.8 rad/s, yaw 1.85 → 1.4 rad/s).
  New `scripts/test-controls.mjs` covers the reported Shift+ArrowUp+W combo;
  smoke passes.

## 0.35.0 — 2026-12-19

- PC terrain resolution (LD-065 follow-up): the high tier's terrain grid goes
  from 150 to 200 segments (2.25u near grid), sharpening ridge silhouettes.
  Low/mid tiers are unchanged and the adaptive scaler still protects frame
  time. Full gate + smoke pass.

## 0.34.0 — 2026-12-19

- Atmosphere tuning (LD-065 follow-up): terrain haze starts at 74u instead of
  58u (still fully covered by the tile edge), keeping midground colour; the sun
  disc is tighter with a stronger halo falloff. Full gate + smoke pass.

## 0.33.0 — 2026-12-19

- Desktop post-processing for the shipping game (LD-065): new
  `apps/lumen-drift/post.js` with bloom, contrast, saturation, split-tone and
  vignette on the high quality tier (`?post=off` disables). The composite keeps
  the game's linear output convention and the stats overlay reports the scene
  pass, not the composite. Full gate + smoke pass with post active.
- Open-world v2 slice retired (LD-064): `apps/lumen-drift-v2/`, its test
  harness, portal card and v2slice art removed; history remains in git.

## 0.32.0 — 2026-12-19

- LD-063 PC-quality pass for the open-world v2 slice:
  - Desktop defaults to the `high` profile (`ultra` available), with DPR 2 and
    2048² shadows; the phone/mid profile and its ≤70-call gate are unchanged.
  - New `post.js` (no addons): bloom, filmic shoulder, saturation, split-tone
    and vignette, composited from a linear target with a single sRGB encode.
  - Adaptive resolution (0.6–1.0 backing-store scale) holds a frame-time
    budget; the shadow map refreshes only when the viewer moves.
  - Terrain normal perturbation from the baked detail field + stronger colour
    separation; more detailed ship model with a sun shadow on desktop.
  - `test-v2` green on the pinned mid profile; desktop shot harness green with
    post enabled (69 calls / 108.8k tris).

## 0.31.0 — 2026-12-19

- LD-060 abuse reporting and moderation controls:
  - Backend (`pi4-homelab` `4c02807`, live): migration `006_reports`
    (`reports` table, `hidden` flags on leaderboard/ghosts); `POST /api/reports`
    accepts an existing public entry `{kind, id, reason?}`, dedupes per
    (target, reason) with a counter, caps open reports at 5,000 and prunes
    resolved ones after 90 days; `GET /api/admin/reports` and
    `POST /api/admin/hide` are operator routes guarded by `ADMIN_TOKEN`; hidden
    rows leave the public lists and stay hidden across later score writes.
  - Client: flag button on each daily-board row and on the replayed ghost row;
    sends only kind + id, disables while sending, and reports the outcome in
    the board note with an offline fallback. Leaderboard/ghost ids now survive
    the client mapping.
  - Tests: backend 43 cases all pass with Postgres (report dedupe, hide/
    restore, retention cap, admin auth); `test-net` covers report payload/
    offline/rejection and id retention; full client gate and smoke pass.

## 0.30.0 — 2026-12-19

- LD-062 open-world render quality pass:
  - Water (`apps/lumen-drift-v2/water.js`): one shader plane with per-pixel
    wave normals from analytic derivatives, per-wave footprint fade, Schlick
    fresnel into the sky gradient, sun glitter aligned with the light, rain
    rings, stylised reflection tint and scene fog.
  - Terrain: fragment-shader detail on the existing material (world-space fbm
    grain, slow hue patches, slope-aware rock, wet band above the waterline
    with lower roughness). No new draw calls.
  - Grading: `NeutralToneMapping`, with the sky and water shaders running the
    same tone-map/output chunks; region tint softened 0.45 → 0.3.
  - Sun shadows: 1024² map, ±85u frustum anchored on the viewer, static
    structure mesh casts (one extra call), terrain receives; the ship and
    structure pads share one instanced contact-shadow blob.
  - Budget: valley 63, hamlet 57, storm summit 70, night 57 calls; `test-v2`
    green with zero console errors; shots refreshed.

## 0.29.0 — 2026-12-19

- LD-061 living world for the open-world v2 slice:
  - `wonder.js`: one sky shader (horizon gradient, sun disk + halo sharing the
    directional light, drifting FBM clouds, stars after dusk, lightning
    flash), a slow day cycle driving sky/light/fog, and a weather state
    machine (clear → breeze → rain → storm) blending cloud cover, wind and
    rain; wind feeds the flight model as a gentle gust.
  - Wildlife: instanced birds circling the landmarks (wings folded in the
    vertex shader) and fireflies at night; rain is one bounded `LineSegments`
    pool around the camera.
  - Cost: +3 draw calls at most (birds always; rain/fireflies only when
    active); every view stays within the ≤70 calls slice gate. `test-v2`
    asserts birds per view, storm rain/wind, night stars/fireflies and budgets
    (storm 63 calls, night 57, summit in rain 69, zero errors); shots
    refreshed.

## 0.28.0 — 2026-12-19

- LD-058 optional accounts and cross-device cloud save sign-in:
  - Backend (`pi4-homelab` `48bc0ea`, live): migration `005_accounts`
    (`accounts`, `account_sessions`, `saves.account_id`); scrypt password
    hashes with per-account salts; 192-bit session tokens stored as SHA-256
    hashes and sent as `x-account-token`; 20 sessions per account; legacy saves
    are linked with save-token/recovery proof and their token/recovery hashes
    are discarded; linked saves refuse recovery (`409`).
  - Client: hangar Account row (sign in / create account, save list with
    restore, sign out, two-step revoke all). Sign-in on another device
    switches profile, pulls, merges local+remote progress and pushes once.
    Revoked/expired sessions clear locally and fall back to offline play;
    signed-out play is unchanged.
  - Tests: `test-net` account register/link/login/restore/merge/explicit save/
    logout/revoke/expired/offline/account delete; smoke covers the offline
    account form. Full release gate passes.

## 0.27.0 — 2026-12-19

- LD-059 ghost moderation and expiry (backend + client coverage):
  - Backend (`pi4-homelab` `e86e545`, live): migration `004_ghost_expiry`;
    ghosts older than **14 days**, beyond **25 per seed** (best scores kept)
    or **500 globally** are pruned on `GET` and `POST /api/ghosts`.
  - Lightweight name moderation (`name contains blocked language`, 400) with
    leetspeak/separator handling on leaderboard/ghost names and save
    display-name fields; ordinary names keep existing validation.
  - Client: empty/404 ghost pools fall back silently to no ghost, and a
    rejected ghost post stays retryable. Backend `npm test` 34 cases (31 pass,
    3 Postgres-gated skips); `test-net` and full release gate pass; live curl
    checks passed on api.ruivo.dev.
  - Docs: `docs/backend-integration.md` records retention/caps/moderation.

## 0.26.0 — 2026-12-19

- LD-057 save data controls (client + backend):
  - Hangar gains a "Save data" row: **Export save** downloads
    `lumen-drift-save-<profileId>.json`, a JSON backup of the local save blob
    (including the cloud recovery key, with a "keep it private" note).
    **Delete cloud save** uses a two-step confirm and only deletes the remote
    copy; local progress, unlocks and settings stay intact.
  - Backend (`pi4-homelab` `57c8339`, live): `DELETE /api/save/:profileId`
    requires the save token (401 without it, 404 when missing), deletes the
    row + hashes and returns `{ profileId, deleted: true }`; CORS allows
    `DELETE`. A legacy unclaimed row must be claimed first.
  - Delete clears the stored token/revision and resets the saved marker so no
    stale credential is reused and the current state is not pushed back
    immediately; the next local change creates a fresh cloud save and token.
    Offline/unauthorized deletes leave both credentials and the cloud copy
    untouched; 404 clears stale credentials.
  - Lost tokens recover via `/recover` and retry DELETE once. Tests: backend
    31 cases; client `test-net` (delete helper, backup JSON, credential
    clearing, recreate with fresh token, 401 recovery, 404, offline) and
    `smoke` now drives the hangar controls (download filename + offline
    two-step confirm); live client integration against api.ruivo.dev passed.

## 0.25.0 — 2026-12-19

- LD-039 cloud save auth and conflict merge (client + backend):
  - Backend (`pi4-homelab` `4b2cc40`, live at https://api.ruivo.dev):
    migration `003_save_auth` adds `token_hash`, `recovery_hash` and a CAS
    `revision` to `saves`. The first auth-capable PUT issues a 192-bit token
    (returned in `x-save-token`) and GET/PUT require it (401 otherwise).
    Legacy rows stay readable by old cached clients until claimed; auth-capable
    clients claim them on first GET/PUT. `POST /api/save/:id/recover` verifies
    the save blob's `cloudRecovery` secret and rotates in a fresh token. Stale
    `x-save-revision` PUTs return 409 with the current revision instead of
    overwriting. CORS updated for the new headers.
  - Client: `meta.js` embeds a random `cloudRecovery` secret and implements
    `mergeSaves`/`mergeSave` (union owned unlocks + regions, max wallet /
    odometer / counters, newer side's loadout, unknown keys preserved). The
    token persists in `lumen-drift:save-token:v1` and the revision in
    `lumen-drift:save-rev:v1`; 401 triggers recovery from the local save and
    one retry; GET always merges local + remote and pushes back when the
    merged result differs; a 409 conflict pulls, merges and retries once.
  - Tests: backend `api/test` (30 pass) and live curl/client integration
    checks; client `test-meta`/`test-net` (new merge, token/recovery and
    409-retry cases), `test-world`, `test-onboarding`, `test-terrain2`,
    `test-placement2`, `test-explore`, `test-flora`, `test-v2 --shots`,
    `validate-assets`, and `smoke` all pass.
- The shipping game at `/lumen-drift/` picks up the new cloud-save layer in
  this release; v2 stays experimental at `/lumen-drift-v2/`.

## 0.24.0 — 2026-12-19

- LD-053 flora v3: hero silhouettes now read at distance. Mid-ring crossed
  cards scale to each species' height (a bug left them ~1u tall, so 150m
  heroes vanished into fog), use 3 planes (6 tris) and layered asymmetric
  foliage clusters; mossPine's Kenney library mesh gains five merged lobed
  boughs (524 tris, same draw call), and parasol/pine cards break their
  stacked-cone silhouettes. Evidence: `flora-v3-*-{50m,150m}.png`.
- Grounding: every flora/rock prop samples its footprint (rim + inner ring)
  and seats on the lowest terrain sample minus `sink`. The audit covers all
  1,821 prototype props (max float -0.010u, max embed beyond sink 0.006u)
  and all 1,435 v2 slice props; the slice excludes pads with a 4.0u margin
  so every flora seat agrees with raw terrain2 (`groundAt` == `heightAt`).
- Flora draw calls stay at the LD-047 ceiling of 14 (7 near + 6 mid + 1 far
  points); slice mid-tier budget stays ~61 calls / 94k tris in the valley.
  `scripts/test-flora.mjs` asserts grounding, <=14 calls and the 120k mobile
  tri target; `scripts/test-v2.mjs` asserts grounding + pad clearance.
- The shipping game at `/lumen-drift/` is unchanged apart from this version
  bump; v2 stays experimental pending the real-device frame check (LD-055).

## 0.23.0 — 2026-12-19

- Open-world v2 vertical slice (LD-052/LD-054) is playable at
  <https://apps.ruivo.dev/lumen-drift-v2/>: a new standalone app built from
  `terrain2` (280u ceiling, valley carving, chunked streaming), `placement2`
  (6-house Mosslight Hamlet, Lantern Shrine, mega mooring with a flying
  house 52u above it), merged structure meshes, thermal columns, free-flight
  altitude camera/fog, flora v2 LOD rings (1,435 instances, CC0 library at
  LOD0/LOD2) and `explore2`'s 28-entry atlas with a 2D atlas minimap (`M`).
  Mid-tier 1280x800 budget measured at 60 calls / 89k tris in the valley
  (44-71k in other views), inside the <=70 calls / <=250k tris slice gate.
- LD-054 finished: the v2 slice's minimap is the 2D explore2 atlas itself
  (no z-bucket / `canyonCenter` code), with thermal rings, discovered vs
  undiscovered entries, the first-light pulse and player arrow.
- The shipping game at `/lumen-drift/` is unchanged apart from this version
  bump; v2 is experimental until the real-device frame check and LD-053
  polish land. `scripts/test-v2.mjs` joins the build gate.

## 0.22.0 — 2026-12-18

- LD-040 draw-call pass: the player ship's 72 static detail meshes are baked
  and merged by material (`mergePlayerShipGeometry()`), and each structure
  type's ink contour shell merges into its instanced body mesh. Spawn draw
  calls **162 -> 94 (-42%)** with identical visuals (before/after screenshots
  differ in 0.1% of pixels, from float rounding only).
- LD-042 live mobile measurement: new `scripts/measure-mobile.mjs` drives a
  390x844 phone profile and samples the `?stats=1` overlay per tier. The mid
  tier's pixel-ratio cap drops 1.5 -> 1.25, a fourth auto-degrade step (0.46)
  is added, and a sustained 0.5-2.0 s frame overrun now spends a degrade step
  immediately instead of resetting the sample forever.
- LD-041 first-flight calm: the storm is held until the first delivery or
  45 s, then a softer first cycle; goal-card copy/distances corrected for
  desktop and touch. `scripts/first-minute.mjs` verifies it headlessly
  (delivery at 19.5 s, first gust at 44.25 s, shrine reached, no errors).
- LD-043 docs refreshed to the shipped Three.js r187 split build with real
  payload numbers; ghost ships (LD-037) and leaderboard integrity (LD-038,
  including the deployed backend migration) are now documented as shipped.
- Smoke determinism: snapshots reset the adaptive scaler first, so exercised
  play's degrade steps no longer shrink the compared stream caps.

## 0.21.0 — 2026-12-18

- Online layer ([docs/backend-integration.md](docs/backend-integration.md)),
  optional and fully offline-safe: daily world seed from `api.ruivo.dev`
  cached per UTC day, cloud saves keyed by a local profile id, a top-5
  leaderboard with remembered pilot name, and ghost-run record/post/replay as
  a translucent marker.
- `net.js` API client with a 3 s timeout and `?api=` override (`?api=off`
  disables the online layer); `online.js` owns seed, saves, leaderboard and
  ghosts with silent fallbacks. The smoke harness now runs hermetically with
  `?api=off` and Pi-safe timeouts.
- Backend: `api` service deployed on the Pi behind `api.ruivo.dev`
  (pi4-homelab `ws25-api`) - daily seed, leaderboard, saves and ghosts on the
  existing Postgres.

## 0.20.0 — 2026-12-18

- Meta progression ([docs/meta-progression.md](docs/meta-progression.md)): a
  Lumen wallet earned from delivered lights, chapter blooms, landmark and
  structure discoveries, first region visits and distance milestones.
- Hangar UI (`I` or the ✺ button, Esc closes): 6 ship skins, 6 trails and 4
  region postcards to unlock and equip, with in-play toasts for new unlocks.
- Cosmetic only - nothing gates the base loop. One versioned localStorage
  blob (`lumen-drift:meta:v1`) with a liberal reader and an
  `exportSave()`/`importSave()` seam for the LD-008 backend.

## 0.19.0 — 2026-12-17

- Three.js upgraded from r160 to r187 (current release), vendored as the
  split `three.module.min.js` + `three.core.min.js` build. No game-code API
  migrations were needed; the duplicate-instance warning was fixed by making
  both core specifiers share one cache hash.
- Mobile performance budget ([docs/mobile-performance.md](docs/mobile-performance.md)):
  low/mid/high quality presets with device detection, `?quality=` override,
  runtime auto-degrade/recover, and an opt-in `?stats=1` overlay (fps, frame
  ms, draw calls, triangles, particles, pixel ratio). `scripts/measure-budget.mjs`
  prints the static budget table. Desktop high tier is unchanged.
- Onboarding for the first 60 seconds ([docs/onboarding.md](docs/onboarding.md)):
  first-run flow with one goal line, adaptive controls hints, a welcome light
  trail, shrine guidance and an early win. Replayable, persisted, skipped for
  returning players.
- Fix: the onboarding intro block and the body modifier shared a class name,
  which set `display: none` on the whole page on first run.

## 0.18.0 — 2026-12-17

- Art direction: [docs/art-direction.md](docs/art-direction.md) style guide
  (shape language, silhouette rules, scale hierarchy, region palettes,
  material rules) plus before/after plates in `docs/art/`.
- Asset pipeline evaluation in [docs/asset-pipeline.md](docs/asset-pipeline.md)
  with a glTF prototype round trip.
- Hero flora family (`heroes.js`): parasol tree, sapling and lumen tuft at three
  scales, merged into the flora registry (+3 draw calls, +6.7k triangles).

## 0.17.0 — 2026-12-17

- Region identity: region-specific terrain treatments, painted gate seams
  that flare as you cross, a region chip in the HUD and banded region labels
  on the minimap.
- Explored map: the minimap fills in as you fly, with waypoint names.
- Structure placement v2: footprint scoring, river-facing orientation,
  grounding skirts, flyable-band limits, and better scale/spacing per type.

## 0.16.0 — 2026-12-17

- Free-flight model: momentum with throttle, brake, reverse, strafe, vertical
  thrust and hover; the ship is no longer always moving forward.
- Unified controls (`controls.js`): keyboard (WASD + mouse look, arrows
  fallback, optional pointer lock), gamepad, and touch (left stick, right-side
  look, boost/brake/hover hold buttons).
- Controls legend (`?`) and adaptive in-flight hints; pitch-aware aiming and a
  free-moving chase camera.

## 0.15.0 — 2026-12-17

- Bloom Run core loop: chapters of three beacon shrines; lighting them pays
  out +12 lights and a season bloom, with chapter pips in the HUD.
- Storm pressure: a 22-second cycle with a 6-second warning that scatters
  half of your carried lights and breaks the combo unless you shelter at a
  shrine.
- Quest HUD card and storm veil, with photo-mode/mobile/reduced-motion rules.
- Design write-up with three candidate loops and playtest notes in
  `docs/gameplay-loop.md`.

## 0.14.1 — 2026-12-17

- Smoke test now ships in the repo (`scripts/smoke.mjs`) and compares a
  deterministic seeded snapshot at a fixed pose/time instead of flaky live
  counts.

## 0.14.0 — 2026-12-17

- Audio settings panel (top bar or `O`): master, ambience and effects volume
  sliders wired to the WebAudio buses, persisted across reloads.

## 0.13.0 — 2026-12-17

- Structures now fade with distance like flora and fauna (no more crisp
  pop-in beyond the haze).
- Ship/structure avoidance: beacons, pavilion decks, rails and bridge arches
  are solid; the ship softly lifts and steers around them instead of flying
  through.

## 0.12.0 — 2026-12-17

- Photo mode: orbit and zoom while frozen (drag, mouse wheel, pinch), exported
  postcard unaffected.
- Wind HUD: the boost is now direction-aware (strongest downstream) and a
  small indicator shows current direction and strength.
- Persistent progress: discoveries, lit shrines and season are saved in
  localStorage and restored on reload, with a reset control on the intro card.
- Soft procedural chime when a shrine is lit.

## 0.11.0 — 2026-12-17

- Calmer flight feel: cruise speed −23%, camera higher and further back, more
  look-ahead, softer banking/roll/shake; FOV kick and speed lines only during
  boost.
- Readability pass: ambient particles cut 38–69% (spores, glows, fireflies,
  motes, trails), ground noise thinned, hero flora 20–30% bigger, props fade
  earlier with distance, brightest accent reserved for interactive things.
- HUD declutter: auto-hiding tip and guide rows, compact minimap on mobile,
  light chip hidden when idle.
- Net effect at the same spot: draw calls 206 → 153, triangles −7%.

## 0.10.0 — 2026-12-17

- Bigger world: terrain view distance, stream radii (ecosystem, structures,
  fauna, ships), fog and camera far plane pushed outward; distant mesas now
  read on the horizon.
- Four z-region biomes (Crystal Highlands, Mossy Valley, Luminous Wetlands,
  Autumn Grove) with distinct palettes, species weights and particle accents,
  seamlessly blended.
- Budgeted cell streaming and far-cell point-only LOD keep the frame time
  stable as the world grows.

## 0.9.0 — 2026-12-17

- River wind currents: visible ribbon strands and drifting motes along the
  river spine; flying one boosts speed/lift.
- Shrine light deliveries: carry lights with a combo window, deliver them to
  shrines to light beacons and reveal the map; season bloom every 5 lights.

## 0.8.0 — 2026-12-17

- Photo mode: hide the HUD, freeze the world and export a clean PNG postcard
  (`P` or the camera button).
- Audio depth: river water layer, soft landmark gongs, mute state persisted.

## 0.7.0 — 2026-12-17

- Version badge and a "new in this version" line on the intro screen, so you
  can tell what's deployed while playing.
- This changelog.

## 0.6.0 — 2026-12-17

- Guided landmark trail: each landmark has a beacon sparkle and a minimap
  waypoint; flying near one discovers it, reveals that map area and triggers a
  season bloom (palette + flora accent change).
- Minimap fog of war: landmarks and structures only appear once discovered.

## 0.5.0 — 2026-12-17

- Ten new flora silhouettes: riverbank reeds/cattails, layered-canopy trees,
  bulb-lantern glow flowers, crystal succulents, dry-slope rosettes, shelf
  fungi, hanging moss, bioluminescent wisteria and drifting seed puffs.
- Species registry (`flora.js`), biome hue variation, paper-grain and
  dry-brush terrain detail, wind sway on reeds/canopies/ferns.

## 0.4.0 — 2026-12-17

- Structures, ruins and beacons: beacon shrine, stilt pavilion, river
  aqueduct and ruined observatory, deterministically placed.
- Fauna and river traffic: glade herds, river fish, bird flocks, fireflies;
  trader barges, patrol skiffs and racers following the river.

## 0.3.0 — 2026-12-17

- Minimap and compass guidance HUD with river, landmarks, lights, visitors
  and distance readouts; `M` toggles it.

## 0.2.0 — 2026-12-17

- Deterministic world foundation (`world.js`): seeded terrain, river and
  biome rules shared by the shader and placement code.
- Macro mountains, landmark chain and a soft valley boundary.
- Cell-based ecosystem streaming: stable prop placement, no floating vines,
  clustered ground cover.

## 0.1.0 — 2026-12-17

- Free-flight steering (turn 360°, climb, dive) and world-space streaming for
  terrain, props, orbs and sky creatures.

## SKYBOUND (separate app — versions independent of Lumen Drift above)

Full progress log: `docs/skybound-changelog.md`; release versions in
`apps/skybound/version.js`.

### SKYBOUND 0.2.0 — 2026-12-19

- First flight vertical slice at `/skybound/`: caped hero with spring-damper
  flight + verlet cape, instanced neon canyon city, seeded 16-ring course,
  smashable billboards, rescue drones, pooled FX + WebAudio synth SFX, shard
  bank + upgrade shop (thrust/dash/magnet), touch + gamepad input. (SB-001..005, SB-008)

### SKYBOUND 0.3.0 — 2026-12-19

- Wave-2 tuning: combo scoring ramp (effective ×11), anti-farm near-miss,
  rotating 20s missions with shard bonuses, last-10s Frenzy ×2 shards,
  streaming verlet cape, shop/menu layout fixes. (SB-006, SB-010, SB-011)

### SKYBOUND 0.4.0–0.6.0 — 2026-12-19

- 0.4.0: keyboard axis ramp + first-run hint, dynamic resolution on mobile.
- 0.5.0: daily leaderboard, ghost racer, pilot name; gradient sky dome.
- 0.6.0: photo mode + meta tidy; sunset district; 27 vendored agent skills.

### SKYBOUND 0.7.0 — 2026-12-19

- Feel wave: unified controls (WASD≡arrows≡stick, auto-cruise, brake,
  tuning consts), hero model v2, Storm Rush mode + per-mode bests, storm
  quarter with rain/lightning hazards, adaptive synth soundtrack.

### SKYBOUND 0.8.0 — 2026-12-19

- Gameplay wave: pursuit drones with warning/hit/dodge reactions, storm FX
  pack (lightning flash, splashes, ring shatter, afterimages, combo
  bursts), stunt poses + victory, settings panel (sensitivity, invert,
  reduced motion, colorblind palettes, FOV, contrast, mute) persisted.

### SKYBOUND 0.9.0 — 2026-12-19 (REDESIGN release)

- Flight v3: velocity-target steering, yaw+bank, pointer-lock mouse aim,
  throttle/brake semantics, spring chase camera with tower pull-in, real
  shadows + ACES tone mapping.
- Environment v3: depth-layered skyline with far silhouette band, 4 hero
  landmarks, street atlas (crosswalks, lamp pools), per-district
  atmosphere, 12 draw calls.
- Cockpit-glass HUD and title-screen redesign.
- Post pipeline: bloom, ACES grade, chromatic aberration, vignette,
  grain, quality tiers; VFX v2; dash grade kicks; reduced-motion aware.

### SKYBOUND 0.10.0 — 2026-12-19 (R2 rebuild + boss fight)

- Controls v4: one intent model (WASD steer, Shift boost, Ctrl brake,
  Space dash, mouse = camera only), swept ring capture, assist tiers with
  pity ramp, 4-element flight HUD.
- Readable course: shaped corridor (≤30u step, ≤55° turn), guide ribbon,
  next-3 ring hierarchy, spawn funnel, gated encounters, storm gateway.
- Hero v3: helmet/visor/V-crest, twin-tail cape, 2 draw calls, 90% yaw
  authority at 100ms, min radius 7.63u.
- Fun loop v2: Flow → Overdrive → Link, run contracts, results v2 with
  gear pick and ghost splits; rotating missions removed.
- Storm Warden boss fight: HP HUD with phases, strike combat with hitstop,
  telegraph dodging, phase flashes, victory.
- Photo filters/letterbox/FXAA; feedback juice v3 (voice cap, mix buses).

### SKYBOUND 0.12.0 — 2026-12-20 (COMIC-INK OVERHAUL)

- Comic-ink post pipeline: depth/normal ink edges, posterize, halftone,
  paper grain, `setComic()` presets.
- Comic city: flat bright palette, comic billboards, rooftop props;
  citizens, quest markers and boss towers API.
- Comic hero v4: ink outline shell, toon bands, bold proportions,
  land/run/jump verbs.
- Comic-cover title screen, HUD lettering, POW bursts, panel results.
- Action verbs: rooftop land/run/jump, citizen rescue, 3-step quest chain.

### SKYBOUND 1.0.0 — 2026-12-21

- Arcade release: stripped to a tight mini-game (one mode, one goal,
  3-element HUD), 18-ring line into the boss arena, 3-verb controls
  (steer/dash/strike, WASD≡arrows≡stick≡touch), no assist selector.
- Daily leaderboard + ghost racer, photo mode, settings (mute, reduced
  motion, colorblind, contrast).
