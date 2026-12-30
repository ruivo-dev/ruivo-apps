# KAGAMI 7.4.1 — Boot-safe hotfix

*Response to the user-reported black screen on browser start. Normal live
boot passed across fresh/reduced-motion/old-save/corrupt-save/ending-save
contexts in headless Chromium, so this patch removes the remaining ways a
player could see an unexplained black page and surfaces any real startup
error.*

## Fixes
- **Visible boot watchdog**: `index.html` now shows a `KAGAMI / LOADING THE
  MIRROR HALL…` status card immediately; if the module fails, throws, rejects
  or takes >6 s, the card turns into `KAGAMI COULD NOT START` with the actual
  error text and a **RELOAD GAME** button. `main.js` hides it synchronously
  once `window.__KAGAMI_READY` is set. No more unexplained black canvas.
- **`<noscript>` fallback** explains that JavaScript is required.
- **Canvas context guard**: a null 2D context now throws a visible error for
  the watchdog instead of crashing silently.
- **Rotate overlay limited to touch/coarse-pointer portrait devices**
  (`(orientation: portrait) and (pointer: coarse)`): desktop split/portrait
  windows now always render the playable title instead of a dark rotate screen.
- Verified boot matrix: fresh 1920×1080, reduced-motion, portrait desktop,
  small 600×400, old v4 save, corrupt save JSON, corrupt settings, deep draft
  save, and blocked `main.js` (watchdog shows error + reload).
- QA 111/111, 0 errors; `?noart` clean; footer `v7.4.1 · TRUE`.
