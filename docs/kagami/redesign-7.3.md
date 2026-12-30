# KAGAMI 7.3 — Clarity (7.2 visual judge fixes)

*Follow-up to the 7.2 visual judge (6.8 overall): telegraph clarity, boss
guard HUD, BREAK ceremony, hit-flash identity, new-yokai art/placement,
hub panel occlusion and HUD polish.*

## Telegrams / hazard language
- **AOE moved to crimson** (`232,62,82` + vermilion cancels) and **parry gold
  moved to pale yellow** (`255,236,150`), separating dodge vs parry by hue and
  value. Fill alpha reduced (0.12/0.24) so telegraphs no longer dominate
  actors; hatch strengthened to 2px at 0.42 alpha, diagonal + cross-hatch;
  perimeter **true × marks at four cardinals** drawn outside the ring radius
  so they stay visible around the actor. Tutorial line now teaches
  `RED × = DODGE ONLY`.
- Bell toll rings are dodge-only with orange/red rim X marks; MIRROR BURST is
  crimson AOE.

## Boss HUD + BREAK ceremony
- Boss plate widened to **332 px**; `GUARD` label lives inside the plate
  beside a **6 px / 5-segment poise bar**; GUARD BROKEN banner moved up to
  y=52 directly beneath the plate (no longer covers boss head/damage numbers)
  and suppresses the boss callout plate while active.
- Removed the duplicate mid-arena style-rank popup (top-right style chip is
  the single source of rank); break keeps burst/ring/hitstop/slow-mo.
- Boss/enemy hit-flash tint alpha reduced (boss 0.24 max, enemy 0.26 max) so
  identities stay readable during breaks/ripostes.

## Yokai / hub / HUD
- **Tengu Gale** redrawn richer: long hooked tengu nose with nostril,
  vermilion/white yamabushi beard tufts, larger ribbed leaf fan with gust
  trails when winding up, folded robe and cuff. **Nekomata** enriched with
  fur tufts, belly highlight, four stripes, tail bands, claws, mane ruff,
  collar rim and multi-tone bell; scale raised 0.64→0.70. Spawns moved away
  from the hero start (Shrine 470,300; Bamboo 455,300; Sanctum 430,250).
- **Hub messages** anchor beside the keeper (Kiku panel left, other stations
  opposite side, gate centered) at 360 px width with dynamic height, so the
  hero is no longer hidden; portrait stays inside.
- QA 108/108, 0 console errors; `?noart` clean; footer `v7.3 · CLARITY`.

## Still open for 7.4+
Branching room graph with shop/event/trial/rest exits; boon owners/rarity/
duos; weapon-specific movesets/aspects; interactive tutorial; gamepad/remap/
touch; stereo adaptive audio; integer scaling policy.
