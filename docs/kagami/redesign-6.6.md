# KAGAMI 6.6 — Resonance

*The judge-driven correctness + animation + audio pass on 6.5 (judge scores:
combat 8.0, visuals 5.5, navigation/UX 6.7, audio 5.0).*

## 1. Judge P0/P1 fixes

- **Ending payout is atomic and reload-safe**: `settleClear` now pays +80
  Moon, increments `clears`, resets the run and persists `endingPending=true`
  at the moment the final boss dies; `showEnding` is display-only. Reloading
  during the 1.2 s death beat resumes the ending and never double-pays or
  re-grants Continue; legacy 6.5 final-beat saves migrate once.
- **Foxfire Step no longer stacks**: each dash replaces the single foxfire
  pool (r26, 3.0 s, 4+2×level/tick); tick damage is flagged `dot` and skips
  hitstop, kick, shake, hitstar, heavy SFX, text spam and stagger, with only
  tiny bloom gain — no DoT hitstop flood or instant Moonrise.
- **Hitboxes match drawings**:
  - Enemy rings hit-test the drawn ellipse `(x, y-8, r×0.62)` instead of a
    Euclidean circle.
  - Boss dash telegraphs widened to match contact width: Widow 86, Crane 86,
    Thief 76 (contact `b.r+p.r+8`).
  - Mirror Thief's MIRRORED counter only triggers within `46 + p.r` reach.
- **Stagger lock broken**: poise damage is ignored for 1.8 s after a stagger
  triggers (`staggerImmune`), so mobs act between stun windows.
- **Elite Moon farm closed**: each elite slot gets an `eliteKey`
  (`stage:wave:index`); +4 Moon is granted once per slot via
  `progress.eliteClaims` (reset on new run/death/ending), not per restart.
- **Boss depth**: Mirror Thief P1 sequence now includes BLADE RAIN (not just
  dash/stance); boss slow (dead code) removed; boss mark duration matches
  1.1 s; style-rank bloom uses the gainBloom helper; cast-cooldown HUD uses
  the Cast Focus maximum; SPIRIT fallback toast fixed.
- **Onboarding timing**: tutorial prompts wait for the stage intro banner,
  run 12 s after it, then mark `tutorialDone` so later runs stay clean.
  Gate prompt text changed from `HOLD` to `ENTER` (it is an auto-dwell).

## 2. Bespoke Mirror Thief + real second-drawing hero frames

- **Mirror Thief has her own boss art** (previously recolored Hina frames):
  four green-screen cutouts generated with Bing Image Creator — base (tall
  mirror sorceress, cracked halo, shard cape, twin blades), slash, cast and
  dash — keyed/despilled/outlined/quantized with a 126 px thief pipeline
  (`thief-base/slash/cast/dash.png` on the 224×144 canvas). `registerThiefPose`
  feeds `buildGeneratedHeroSet('thief')` directly, so all boss strips
  (`idle/run/atk1/atk2/atk3/heavy/cleave/dashatk/cast/parry/flip/hurt`) are
  authored from her own silhouette; sprites aliases only fill missing keys.
  Boss scale 1.02 (~122 px, ~1.9× hero) with floor pool, orbiting mirror
  shards and halo.
- **Hero follow-through cutouts**: four new green-screen poses
  (`hero-follow-slam/cleave/sweep/lunge.png`, 224×144) generated and
  processed with the hero pipeline. They replace affine-only carry/settle
  frames in the strips for:
  - heavy: slam recovery (10 frames)
  - cleave: spin follow-through + low sweep settle (11 frames)
  - light3: sweep recovery (9 frames)
  - dash-attack: lunge follow-through (6 frames)
  Frame counts and `HINA_HOLDS` budgets are unchanged, so contact sync and
  hold-sheet contracts still pass while hold frames now contain genuine
  second drawings.
- **Cold-open Kiku** now uses the procedural Pen pixel-art fox mask portrait
  instead of the blurry 56×56 downscale.
- Draft card names auto-fit with the new threshold (MIRROR IMAGE renders at
  full 2× hierarchy); enemy HP bars anchor closer to visible sprite tops;
  QA action shots cleared stale text and moved off the bottom clip edge.

## 3. Produced music + ambience + reverb (audio 5.0 → target 8+)

- **Seven offline-composed 20–24 s looping tracks** generated in Python
  (numpy): title, shrine, bamboo, sanctum, boss, boss_p2, ending. Each mixes
  koto/pluck arpeggios, pentatonic/mode melodies, flute lead, taiko/clack
  percussion, bass, pads, wind beds and a circular FFT reverb, normalized to
  −3 dBFS; stored as 16 kHz 16-bit WAV in `assets/music/` (~4.8 MB total).
- **WebAudio sample engine**: on first unlock, `Audio` loads/decodes tracks,
  plays looping buffer sources through a shared convolver reverb send and
  crossfades track changes (0.35 s in / 0.28 s out), preloads all tracks
  shortly after unlock, and runs a per-track filtered-noise ambience bed
  (wind in halls/groves, low rumble for bosses, shimmer for sanctum). If a
  sample fails to load, the existing longer-synth fallback still runs.
- All existing SFX/tells remain; music/SFX route through master compressor.

## 4. Verification — QA 92/92, 0 console errors

New 6.6 contracts:
- 7 produced WAV tracks present (>500 KB each);
- bespoke thief cutouts + 4 hero follow-through images load at 224×144 and
  thief strips are full length (idle ≥6, atk1 ≥7, atk3 ≥9, heavy ≥10,
  cleave ≥11, cast ≥6);
- Foxfire keeps one pool, ticks as dot with no hitstop (<0.015) and zero
  floating text;
- stagger immunity blocks chain re-stagger; elite Moon claim pays +4 once
  per slot;
- Mirror Thief MIRRORED counter deals no damage at range and hurts in reach;
- tutorial clock stays 12 s during stage intro, counts down after, marks
  `tutorialDone`;
- ending payout atomic + reload resumes ending (never boss kill, never
  double-pays, Continue hidden after title);
- earlier 86 contracts (gates/map/reload, dual-boon previews, Mirror 5 rows,
  Cast Focus/Second Wind, 135° cleave, top-band projectiles, gate ellipse,
  press-frame dash, etc.) all pass.

## 5. Still open for 6.7+

- Visual judges still want: authored pixel-cluster background tilesets per
  region (not retinted cobble), animated title art, authored torii/map
  glyphs, art-passed draft emblems, and more animation drawings per attack.
- Structural/navigation judges still want: a walkable Mirror Hall hub,
  branching 14-room run graph, shop/trial rooms, weapons/aspects, a larger
  patron boon ecosystem with rarity/duos, and a full audio OST with stems/
  voice. 6.6 delivers produced loops for the existing seven states; further
  composition/adaptive layering remains.
