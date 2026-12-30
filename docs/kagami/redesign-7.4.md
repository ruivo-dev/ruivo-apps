# KAGAMI 7.4 — True (7.2 combat/UX judge fixes)

*Follow-up to the 7.2 combat (6.0) and UX (5.6) judge reports, on top of the
7.3 Clarity art pass.*

## Combat correctness
- **Ranged aim fixed everywhere**: removed the 0.7/0.75/0.72 Y-speed
  compression from enemy projectiles (Chochin/Koi/Tengu) and boss wave/fan/
  return/spite attacks. A vertically offset stationary target now gets hit;
  telegraph lines and projectile paths match.
- **Nekomata is a real pouncer**: exact full-distance lunge curve (150 px
  over the 0.1 s strike) instead of ~12 px, trigger range 92 vs reach
  78+radius, chase want 84; QA measures actual strike displacement >=70 px.
- **Dash telegraph endpoints are clamped to the stage floor** (same
  clampToStageFloor endpoint used for the dash): Bell/Crane/Thief line
  telegraphs no longer overrun by 33–68 px at edges.
- **BREAK tuning**: poise threshold 170 with light 2 / heavy 10 / crit 14 so
  light spam no longer fills it passively; stun 1.5 s; BROKEN targets take
  **+30% damage** while stunned; breakT 1.35 s. QA verifies 1.5 s stun and
  10→13 damage.
- **Attrition**: clearing a boss now restores **+1 petal** (arena clears stay
  0; REST +3, MOON +2, SPIRIT +1).

## UX / readability
- Tutorial prompt moved from y333 to **y284** so it never covers the route
  strip / `M MAP`; copy shortened: `L PARRY GOLD RING`, `RED × = DODGE ONLY`.
- Rotate overlay now applies to **all portrait viewports** (not just <=600px).
- **Wave indicator** top-center for arenas (`WAVE 1 / 2`, `ROOM CLEAR`).
- **MOONRISE** label always visible (dim until charged/active).
- Map info line wraps to 2 lines when a long SPIRIT preview would overflow.
- Hub shows `WALK TO DESCENT · ENTER TO BEGIN` hint when not near a station.

## Verification — QA 111/111, 0 errors
New contracts: vertical ranged projectile hits + speed >190, Nekomata strike
displacement >=70 px, BREAK 1.5 s + 1.3x damage; prior 108 retained.
`?noart` clean; footer `v7.4 · TRUE`.

## Still open 7.5+
Branching node map with shop/event/trial/rest exits; boon owners/rarity/
duos; weapon movesets/aspects; interactive tutorial practice + enemy codex;
gamepad/remap/touch/volumes; stereo 44.1 kHz adaptive audio; integer scaling.
