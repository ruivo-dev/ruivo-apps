# KAGAMI 6.4 — Descent

*The full-screen court + Hades-style navigation + combat/declutter pass,
driven by user feedback ("use the whole screen", "navigation like Hades",
"cluttered", "combat feels clunky, 5–6/10") and the navigation/combat design
judge brief (6.3.1 scores: screen usage 3, navigation 3, combat 5, clarity 4).*

## 1. Full-screen court (screen usage 3 → 9 target)

- **New floor-first arena plates** (6, generated from fresh high-angle
  top-down prompts, 736×414, 56 colours, de-speckled): the stone floor now
  fills nearly the entire frame; architecture is a thin framing band along
  the top/sides. Shrine (blue flagstones + vermilion gates), Shrine boss
  (crimson bell court), Bamboo (mossy teal courtyard), Bamboo boss (ink
  ring), Sanctum (pale violet mirror floor), Sanctum boss (obsidian/silver
  mirror rings). Means 38–60, detail 2.1–4.9.
- **Playable `FLOOR` now 592×284 = 73% of the 640×360 canvas**
  (`x 24..616, y 56..340`; was 536×168 = 39% of the lower half).
  All spawns remapped into the new court; bosses repositioned around the
  upper-middle (Widow 320,182; Crane 320,170 hover 142–192; Thief 320,190);
  player starts at 320,292.
- **Static full-arena camera**: removed the ±22/±8 follow pan (which only
  showed more bleed); the whole court is always readable, with only
  whole-pixel impact kick and shake. QA checks the floor covers ≥65% of the
  canvas, every spawn is inside it, and the camera stays fixed.

## 2. Hades-style navigation: gates, route map, route strip

- **Walk-in reward gates after every cleared chamber** (arena or boss,
  except the final boss): two torii portals rise at the top of the court,
  each with a crisp icon, name and reward preview:
  - **BOON** (left, pink): opens the 3-card skill draft (`CHOOSE A MEMORY`).
  - **REST / MOON / SPIRIT** (right, region-specific):
    - Act I: REST — +2 petals, +8 Moon.
    - Act II: MOON — +20 Moon, +1 petal.
    - Act III: SPIRIT — upgrades one owned skill (+1 level) or +15 Moon if
      none, +8 Moon.
  - **Commit rule**: stand inside the gate ring for 0.25 s. A ring fills
    with ticks as you hold; walking out resets it. No button press needed,
    so movement is the navigation.
  - **Save integrity**: the clear is persisted immediately
    (`progress.clearedStage` + pre-rolled `pendingDraft = {gate:null,
    choices}`), so reloading during gates resumes the same gate screen and
    cards; reloading during the draft after committing the boon resumes the
    same draft; `retryStage` during gates never replays the chamber.
- **Route map (`M` / `Tab`)**: freezes the sim and shows the 6-node descent
  as a zig-zag path with act/region label, current node pulsing, cleared
  nodes gold, boss nodes marked, next-gate reward preview, and the full
  controls legend. `M` / `Tab` / `Esc` closes it.
- **Route strip**: compact 6-node progress strip bottom-left during play
  (`M MAP`), so progress is visible without clutter.
- **Draft pool**: the Boon gate pre-rolls 3 distinct cards; draft title is
  `BOON OF THE MIRROR`, hint is larger and readable, HUD is hidden while
  drafting so the dimmed court stays clean.

## 3. Combat feel (5–6 → 9 target)

- **Free basic Cast on `Q`** from the start of every run: instant (no cast
  lock), 430 px/s piercing blade, 16 dmg, 1.0 s cooldown, soft-aim within
  260 px. Ink form pierces 2 (+15% damage). A successful parry refunds the
  cast cooldown and resets it to ready, creating the Attack → Parry → Cast
  loop.
- **Form Flip on `F` now has real identity**: swaps Sakura (move speed +8%,
  bloom gain +15%) and Ink (all damage +15%, cast pierces 2) stances, with
  an on-field AoE burst. HUD shows the current stance and its bonus.
- **Moonrise auto-triggers at 100 bloom** (no extra R key): 5.5 s of +25%
  damage, faster dash recharge, and kills detonate a petal blast into
  nearby foes. HUD bar shows `MOON 4.6` timer; the old R binding is gone
  from the tutorial/legend.
- **Snappier movement & actions**: move speed 216 → 234 (Sakura 253), dash
  840 px/s for 0.14 s with 0.42 s recharge, buffer 0.32 s, hurt lock
  0.14 s/weak knockback, attack timings trimmed (light 0.16/0.17/0.26,
  heavy 0.34, cleave 0.40, dash-attack 0.24), chain window opens 0.03 s
  before active end, parry window starts at 0 s (no 0.03 dead zone),
  parry total 0.24 s, and parry/cast can cancel attack startup from 0.02 s.
- **Auto-aim respects intent**: standing still still snaps to the nearest
  foe; while moving, auto-aim only considers targets within ±0.65 rad of
  the movement direction, so attacks no longer snap backward.
- **Feel budgets cut ~half**: light/heavy/crit hitstop 0.022/0.05/0.07,
  kick 0.004/0.02/0.032, shake caps 6 (configurable in settings), hurt
  hitstop 0.035 with no slow-mo, parry hitstop 0.05/slow-mo 0.10, kill
  bonus 0.032. Light 13 dmg, light2 15, light3 28 (kills Koi in two lights;
  Sumi in two hits), heavy 34, cleave 48 in a 302° directional arc instead
  of a full 360° hoop.
- **Cleave VFX**: one directional tapered vermilion/gold ink-brush sweep
  matching its 5.28 rad hit arc (removed the full ring, inner steel hoop
  and white pixelBurst circle); small petal flecks instead.
- **Elite + patterns**: elite variants (1.6× HP, gold ring/crown, +1 poise,
  +6% speed, +4 Moon): elite Kasa in Shrine W2, elite Chochin (4-lane fan)
  in Bamboo W2, elite Koi in Sanctum W1, elite Oni in Sanctum W2 (double
  slam with delayed second circle). Enemy speeds +15%.

## 4. Declutter checklist (clarity 4 → 9 target)

- **Plates**: clean floor-first art; no bright floor noise in the play
  centre; ambient particles cut to 5/4/5 at 55% alpha.
- **HUD**: top-left is now just petals + one thin Moonrise bar (no
  CH/WAVE/FOE line); top-right is a compact 86×38 style chip; skills strip
  slimmed to 36 px at bottom-right; new compact bottom-left Cast + Stance
  kit; route strip bottom-left; controls moved off the floor into the map
  overlay (no tutorial strip over combat).
- **HUD hidden** during draft and dead screen; draft overlay dims to 0.84.
- **Text**: damage numbers merge per target (accumulate while fresh);
  status labels replace each other per target and sit above damage; STAGGER
  and BLOCK words removed (pose + stars + sparks carry it); cap 24 texts.
- **VFX**: hit stars only draw orbit grit on heavy/crit; light sparks 4,
  heavy 8; kill 11+4 petals/sparks; cleave no inner ring; afterimage ghosts
  only on heavy-class swings (light1/2 no ghost); dash ghost interval
  slowed; flash cap 0.05 and bloom screen tint removed; low-health warning
  is a 10 px edge vignette.
- **Kiku dialogue portrait** pixelised to a chunky 28→64 px 28-colour
  portrait matching the pixel scene.
- **Boss dead/hud**: boss bar hides once gates phase starts; ending shows
  `MOON SHARDS +80 · MOON HELD N`.

## 5. Verification — QA 81/81, 0 console errors

New/updated 6.4 contracts:
1. Floor covers ≥65% of 640×360; all wave spawns inside; camera static
   (full arena always visible).
2. Clearing an arena opens exactly two walk-in gates (Boon + region gate)
   with pre-rolled 3-card choices, clear heal once only; reload during
   gates resumes the same gates/cards/HP (no replay).
3. `M/Tab` opens a freezing route map and closes again.
4. Walking into the Boon gate with real movement input fills its dwell ring
   and opens the 3-card draft with the same cards; draft reload still works.
5. Boss defeat opens gates; Boon gate enters the reward draft.
6. Right gate rewards: MOON gives +20 Moon/+1 petal and advances to stage
   3; SPIRIT upgrades a skill (+1 level) and gives +8 Moon, advancing to
   stage 5.
7. Q Cast spawns an immediate linear blade, damages, respects cooldown, and
   a perfect parry resets the cooldown to ready.
8. Moonrise auto-triggers at 100 bloom without a key.
9. Ink stance deals +15% damage over Sakura.
10. Elite Koi spawns with `elite` flag and 42 HP (1.6×).
11. Cleave VFX arc is directional (4.5–6.0 rad), not a full hoop.
12. Updated timing contracts: hold sheets match new frame data; impact
    hitstop bands light ≤0.03 / heavy 0.045–0.07 / crit 0.065–0.09;
    moving attacks honour movement aim (no backward snap); static camera;
    arena plates 736×414 within readability band (mean 36–70, std 12–46,
    hf 2.0–8.2). All earlier 6.3/6.3.1 contracts still pass.

Artifacts (`qa-shots/`):
- `kagami-6.4-before-after-arenas.png` — 6.3.1 vs 6.4 same rooms.
- `kagami-6.4-features.png` — title, mirror, gates, map, draft, arenas,
  tapered cleave, Mirror Thief hall.
- `kagami-6.4-descent-reel.webm` — 10 s 60 fps 1280×720 VP9 reel (built from
  the final 6.4 build, verified in Chromium).
