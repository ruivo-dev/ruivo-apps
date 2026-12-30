# Game-feel tricks audit — Jessica Daniels' "20 game design tricks" vs KAGAMI 9.0

Source: https://x.com/Jessica74087045/status/2137682677822079089 (Dec 28, 2026) —
a 20-card carousel ("Game Design Field Notes", one technique per card).
Downloaded the 20 cards on 2026-12-29 and read them in full. This audit maps
each trick to KAGAMI 9.0's implementation status at round 12, and records what
round 13 added. Legend: **HAVE** = already implemented (evidence cited),
**ADDED R13** = implemented this round, **PARTIAL**, **N/A** = platformer-only
concept with no analogue in a top-down action game.

## The 20 tricks

| # | Trick | Status | Evidence / notes |
|---|---|---|---|
| 01 | Coyote Time | N/A (partial analogue) | No jumping/ledges in a top-down game. Analogues exist: post-dash attack window (0.16 s), combo grace timer (0.72 s), hitstop input capture (round 9). |
| 02 | Input Buffering | **HAVE** | All actions buffer 0.32 s (`player.blood` buffer timers); presses during hitstop are captured into buffers (`world.blood` freeze path, round 9). |
| 03 | Hit Stop | **HAVE** | Real simulation freeze on connect (light .035 s, heavy .06 s, crit .075 s, kill .04–.06 s) with the contact pose held (`world.blood`, `damage.blood`); pose hold via `atkMotion` hold window. |
| 04 | Forgiving Hurtboxes | PARTIAL (have) | Player hurt radius 10 vs ~30 px visual width at 0.6× (torso ≈ 18 px); enemy melee checks subtract target radius. Documented as compliant; no change (shrinking further risks "direct hits look broken", the card's own warning). |
| 05 | Faster Falling | N/A | No gravity/jumps. |
| 06 | Variable Jump Height | N/A | No jumps. Analogue: tap vs hold heavy (slam vs Ω cleave), tap vs hold dash (dash vs sprint). |
| 07 | Camera Look-Ahead | **ADDED R13** | Was aim-only 16 px look-ahead (round 12). Now blends aim intent + sustained velocity direction (up to 22 px), eased by the existing follow smoothing (`render.js` camera). |
| 08 | Animation Cancels | **HAVE** | Dash cancels any attack after contact (and anytime); cast/arts/parry cancel at the recovery gate; light→Special/cast at act1 (rounds 8/10). Heavy stays committed to full recovery — the card's "unrestricted cancel" mistake avoided by design. |
| 09 | Attack Telegraphs | **HAVE** | Distinct silhouettes per attack (custom crouch/rear/strike poses, rounds 12b/12c), gleam ramp held through windup, ground shapes == hitboxes (round 11), strike exits in the promised direction (locked aim). |
| 10 | Invincibility Frames | **HAVE** | Dash grants i-frames for its whole 0.15 s; perfect-dodge detection + slow-mo. Ending is risky via post-dash vulnerability + dash-charge economy. |
| 11 | Bullet Magnetism | **HAVE** | Melee soft-aim cone ±120°/195 px; cast soft-aim 260 px; chain re-aim 360°/170 px (`util.blood` `auto_aim_dir` call sites). |
| 12 | Last-Chance Health | **HAVE (variant)** | Second Wind mirror upgrade: lethal hit revives at 4 HP once per run with 1.5 s invulnerability + stagger burst (`damage.blood` `revive_player`). Card variant (survive at 1 HP) not used; ours is the charm form the card mentions. |
| 13 | Delayed Health Bars | **ADDED R13** | Boss HP bar now draws a pale ghost strip: holds pre-hit value 0.35 s, then drains at 0.85/s (`render.js` drawHud). |
| 14 | Attack Slots | **HAVE** | Enemy token system: 1 melee + 1 ranged windup (<6 alive), 2 melee + 1 ranged at ≥6; waiting yokai circle/strafe at ring range (rounds 8/11). |
| 15 | Offscreen Attacks | **HAVE (by range)** | Ranged yokai only start windups within 320 px (`enemies.blood` attack decision), inside the 366 px half-diagonal view; ring spawns guarantee on-screen context. Bosses traverse the arena Hades-style. No offscreen firing without a seen windup in practice. |
| 16 | Pickup Magnetism | N/A (already frictionless) | No physical coin/pickup entities: gilt, bloom and heals are granted instantly on kill/hit. Nothing to magnetise. |
| 17 | Dash Resets | **ADDED R13** | Existing: tessen L3 finisher refunds a dash charge. Added: perfect dodge now instantly refunds 1 dash charge (`damage.blood`). No air/landing concept top-down. |
| 18 | Layered Impact Sounds | **ADDED R13** (completed) | Already layered synth (crack click + thud + crunch, pitch-jittered, round 9). Added quiet echo tail layers (delayed low thump + filtered noise) to heavy hits (`core.js` `heavyhit`). |
| 19 | Instant Retries | **ADDED R13** | Death card: **Enter instantly retries the chamber** at full HP from the stage-start save (Moon pay forfeited — banking deferred until Esc); Esc banks pay and returns to the Mirror Hall (`host.js` handleDeath/retryFromDeath/bankDeathPay). |
| 20 | Teach, Test, Twist | **HAVE (design)** | Wave structure teaches (W1 melee/ranged basics), tests (W2 elites mixes), twists (W3 brutes + elites); patron verb boons twist one verb per draft. Documented principle for future encounter work. |

## Round 13 changes shipped

1. Delayed (ghost) boss health bar — trick 13.
2. Velocity-blended camera look-ahead — trick 07.
3. Perfect-dodge dash refund — trick 17.
4. Impact echo tail layers on heavy hits — trick 18.
5. Instant chamber retry on death (Enter), deferred Moon banking to Esc — trick 19.

Verification: Blood 35/35 (perfect-dodge refund asserted in the movement test),
core-check 30/30, QA 79/79 (death retry + deferred banking checks replace the
old bank-on-death checks).
