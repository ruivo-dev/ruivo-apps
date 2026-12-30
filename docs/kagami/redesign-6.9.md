# KAGAMI 6.9 — Rite

*Response to the 6.8 judges (art 6.2 / combat 5.0 / navigation 3.5). Fixes the
P0 correctness and flow traps, replaces placeholder UI art with bespoke
display lettering and illustrated screens, and expands build/encounter
depth and boss durability.*

## 1. Hades loop + first-run safety (UX P0s)

- **Tutorial now actually renders**: stage intros are clamped at 0 and are a
  true safe tableau — waves do not spawn and enemies/bosses/projectiles/zones/
  rings do not tick until the banner clears. The 12 s onboarding strip then
  runs (WASD/J/K → Q/Space/L → F/M/gates). QA verifies no damage and no
  enemies during the banner.
- **Mirror Hall is home**: dying now resets the run and returns to the hub
  (not straight into stage 0); dismissing the ending also returns to the hub.
  Descent then starts a clean run (cold open only if never seen).
- **`NEW RUN` is honest + guarded**: when an active save exists, choosing
  NEW RUN opens an `ABANDON CURRENT RUN?` modal (NO keeps the run intact;
  YES creates a fresh hall run preserving Moon/Mirror). Cold open and
  tutorial completion persist across runs.
- **Settings returns to Pause** instead of dropping into live combat.
- **Hub staging**: station props are solid footprints (walk around, not
  through), stand-off anchors sit well in front of each prop, actor and
  stations are depth-sorted by ground line, and the ENTER prompt lives on
  its own opaque plate above the help bar — never under the hero.
- **Viewport fit**: canvas scales to fill any window (`pixelated`), no crop
  below 640 px (390 px mobile shows the whole 16:9 frame; 1024×576 and
  1600×900 fill the viewport), `prefers-reduced-motion` seeds the default.
- Missing font glyphs (`—`, `&`, `•`) added; draft cursor taps are cleared
  on scene transitions; title shows persistent MOON/CLEARS; Kiku recognises
  clears in the hub; Mirror pips have ink outlines and visible empty wells;
  title menu plate is opaque; boss intro uses an opaque ink band.

## 2. Graphics / UI art pass

- **7×9 heavy display alphabet** (`drawDisplay` in core.js) for KAGAMI,
  THE MIRROR HALL, BOON OF THE MIRROR, THE DESCENT, PAUSED, SETTINGS,
  MIRROR OF NIGHT, boss intro names, YOU DIED and THE MOON REMEMBERS;
  body copy stays on the original 5×7 face.
- **Crisp actor bake**: `scaledEntry` now does an area-coverage downsample
  with hard alpha edge + 56-colour palette snap (no smoothing pass, no
  5-bit per-channel quantisation), fixing the soft/fractional look on all
  scaled hero/enemy/boss frames.
- **Combat readability**: damage numbers merge for 0.5 s and stack with
  collision resolution clamped to the arena; boss callouts moved to a
  dedicated opaque plate under the boss bar (no longer buried in the boss
  sprite or duplicated).
- **Bespoke dialogue portraits** for all three speakers: Kiku (64×64 night
  halo fox), Mirror Thief (shard-crowned porcelain mask) and Hina (silver
  hair, haori, ribbon); gameplay sprites are no longer used as portraits.
- **Map overview** rebuilt: larger-information layout, per-act tinted cards
  with shrine/bamboo/mirror motif glyphs, guardian mask nodes, current-node
  label plate, compact controls footer, next-reward line.
- **Death card** rebuilt as a compact illustrated card: broken mirror
  shards, seal mark, MOON BANKED / MOON HELD / DEPTH stat boxes and a
  correctly sized `ENTER · RETURN TO HALL` plate.
- **Ending rebuilt as a scene**: banded dawn sky, stars, ridge and torii
  silhouette, huge mended mirror moon with healing seams/sparkles,
  reflections in mirror water, reflected keeper, drifting petals, and an
  asymmetric stat/letter card.
- **Hub art** enhanced: station collision/anchors, seated fox Kiku, weapon
  rack with active glow, moon mirror sparkles, full torii.

## 3. Content + balance (combat P0/P1)

- **21 skills** (up from 12): 12 actives (adds **Fox Swap** blink slash,
  **Lotus Bloom** delayed field, **Blade Flurry** 3-blade fan, **Thunder
  Seal** multi-target detonation) and 9 passives (adds **Fox Vigor** +1/+2
  petals, **Moon Siphon** +15% clear/moon-gate Moon per rank, **Quick Draw**
  +0.02 s parry window per rank, **Cleave Mastery** +15% damage/6% reach per
  rank, **Thorn Petals** parry-triggered petal burst). All have bespoke icons.
- **Boss durability**: Bell Widow 540→1400, Ink Crane 640→1800, Mirror
  Thief 780→2300 HP, so parry/dodge/cleave matter across real phases rather
  than 6–16 s melts.
- **No free clear heal**: clearing a room no longer auto-heals; healing is a
  gate choice. REST now +3 petals (+8 Moon), MOON +20 Moon and +2 petals,
  SPIRIT upgrades a skill +8 Moon.
- **Fairness/crash fixes**:
  - `STAGE_FLOORS` overlaps deepened to 30+ px so dais/bridge/apron seams are
    walkable (QA samples continuous columns across every multi-rect stage).
  - Projectile/zone/ring/telegraph/timer updates snapshot their arrays and
    re-check membership after every hit, fixing the `TypeError` when a
    projectile kills/transitions a boss while other hazards are alive.
  - `eliteClaims` resets on new runs (death → hub → new run) instead of
    silently disabling elite Moon forever.
  - MIRRORED ranged fairness, ring band, stagger immunity, dot multipliers,
    gate ENTER and ending idempotency from 6.7/6.6 retained.

## 4. Verification — QA 103/103, 0 console errors

New 6.9 contracts: 21 skills + icons; 4 new actives cast real fx/cooldowns;
passive math (Fox Vigor HP 8→9/10, Quick Draw window, Thorn Petals, Cleave
damage); Moon Siphon payout 92; lethal projectile boss kill while adds are in
flight without errors; continuous floor seams on all three stages; safe
intro + tutorial timer; hub station collision/prompt; Settings→Pause return;
New Run confirm (NO preserves run, YES abandons to hall); glyph coverage.
Flow tests updated for hub-after-death/ending and no auto-heal.

Artifacts: `kagami-6.9-features.png`, fresh `kagami4-*.png` incl.
`hub-near`, `confirm`, `tutorial`, `dead`, `thief-talk`, `ending`.

## 5. Remaining gap to 10 (honest)

Still open for 7.0+: true branching multi-exit room graph with shop /
event / trial / rest nodes and procedural room variants; more than five
enemy archetypes (new yokai with distinct AI/sprite sets); boon owners +
rarity/duo synergies and weapon-specific movesets/aspects; bespoke boss and
hero key drawings beyond the existing generated strips; adaptive 44.1/48 kHz
stereo layered OST; gamepad/remap/touch input, codex/records and hub
relationships. 6.9 is the correctness, first-run onboarding, UI-art and
build-depth step; those structural expansions remain the path to 9–10.
