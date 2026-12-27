# KAGAMI 7.5 — Safe (boot watchdog + 7.4 UX fixes)

*Critical boot-safety release plus the 7.4 UX judge's P1 state/layout fixes.*

## Boot safety (black screen report)
- `index.html` now renders a **boot status card** (`KAGAMI · LOADING THE
  MIRROR HALL…`) immediately; a global error/rejection watchdog + 6 s timeout
  replaces it with `KAGAMI COULD NOT START`, the real error message and a
  **RELOAD GAME** button if the module fails/throws. `<noscript>` explains JS
  requirement. A null canvas context throws into the watchdog.
- `main.js` sets `window.__KAGAMI_READY` and hides the card synchronously.
- **Rotate overlay only on `(pointer: coarse)` portrait devices** — desktop
  split/portrait windows now always show the playable game.
- Boot matrix verified: fresh 1920, reduced-motion, desktop portrait,
  600×400, old v4 save, corrupt save/settings JSON, deep draft save, and
  blocked main.js (watchdog error + reload visible).

## UX fixes (7.4 judge P1/P2)
- **Ending-pending save** now shows `CONTINUE · ENDING · THE MOON REMEMBERS`
  instead of falsely claiming an Act I run.
- **Max-HP HUD** wraps to a second petal row above 8 HP in a fixed 146 px
  plate, never overlapping the 332 px boss plate (tested up to 15 HP).
- **Small-window notice**: `SMALL WINDOW · RESIZE TO 960×540+ FOR READABLE
  TEXT` appears below 900×520; portrait rotate now a coarse-pointer overlay.
- Tutorial wave pill now reads `TUTORIAL · READY` instead of falsely showing
  WAVE 1/2; pause/map control copy unified (`K HEAVY / HOLD CLEAVE`);
  MOONRISE idle label contrast raised.

## 7.4 combat judge P1 fixes (included)
- **BREAK vulnerability single-sourced**: removed the extra 1.3x in
  `damageBoss`; `dealHit` now applies +30% (was +35% + 1.3x = +76%) while
  staggered/stunned. QA tests through real `dealHit` (10 → 13 vs 10 normal).
- **Nekomata real pounce**: windup locks a floor-clamped landing lane and
  draws that line telegraph; strike interpolates start→landing with no
  re-homing, reverses or post-cross snap; damage resolves only at contact
  (k >= 0.35), parry still works.
- Residual Y-scale removed from Return Stroke initial vector and Twin Fang;
  boss +1 petal heal now shows `+1 PETAL` text.
- QA strengthened: Nekomata contact-only hit + direction lock; BREAK 1.3x
  via dealHit.

## Verification
- QA 111/111, 0 errors; `?noart` clean; footer `v7.5 · SAFE`.
- If a player still sees a non-loading screen, they now get an explicit error
  and reload button instead of a black canvas.
