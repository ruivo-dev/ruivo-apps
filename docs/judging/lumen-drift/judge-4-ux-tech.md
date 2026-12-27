# Lumen Drift — Judge 4 report: UX/UI, onboarding, accessibility, mobile, performance, technical quality, release polish

**Judge:** 4 (UX/tech) · **Date:** 2026-12-27 · **Live build judged:** https://apps.ruivo.dev/lumen-drift/ (serves `VERSION = "0.40.0"`)
**Checkout read (read-only):** `apps/lumen-drift/` on branch `t3/lumen-drift-judge-improvements`
**Method:** real-browser play in Playwright Chromium 159 (headless, `--enable-gpu --ignore-gpu-blocklist`, ANGLE Metal on Apple M1, 8 cores / 16 GB), desktop 1440x900 @dpr1 and mobile 390x844 @dpr3 (touch, mid tier), plus 360x640, 320x568, 768x1024, 1024x768, 844x390 landscape. Built-in `?stats=1` overlay, independent rAF sampling, `PerformanceObserver('longtask')`, CDP CPU profile, navigation/resource timing, full DOM/geometry/typography measurement, console/pageerror/network capture, localStorage & reload persistence, PNG download check. Every claim below comes from the live build; source refs are to the checkout and noted where the checkout differs from what is deployed.

> **Bottom line:** 4.8 / 10. Lumen Drift currently feels like a **beautiful toy world wrapped in a generic web-app shell**, with a **broken headline feature in production** (`meta.collectFragment is not a function` firing on every discovery — the fix exists in the checkout but is not deployed), **no pause or settings menu at all**, mobile layout clipping at 390 px, and a first 30 seconds rendered at 62–87 % resolution on an M1 because the adaptive scaler treats the startup shader-compile hitch as sustained slowness. None of this is fundamental: almost every issue is shell/UI/telemetry work, not art.

---

## 1. Executive summary

**What genuinely works (do not throw away):**
- Steady-state performance is excellent on desktop and in mobile emulation: **60.0 fps, median gap 16.7 ms, p95 16.7–16.8 ms, 0 frames > 34 ms** in 3–5 s rAF windows while flying, 60–98 draw calls, 97–164k tris, 435–620 particles.
- Loading is fast: navigation response end 125 ms, DOMContentLoaded 544 ms, load 547 ms, FCP 428 ms, ~4 KB HTML.
- The input layer is real: keyboard + mouse, gamepad, touch stick (verified knob moves with touch pointer, 128 px stick, 54–66 px Boost/Brake/Hover buttons), pointer lock, adaptive control hints (keyboard/gamepad/touch copy).
- Persistence and cloud save work: reload kept 26 lumen, skipped onboarding, showed Bloom Run HUD; PUT `/api/save/<profile>` succeeded (revisions 1→4); audio mix persists; photo mode exports `lumen-drift-20261227-185736.png`; two-tap confirm on "Delete cloud save".
- First-minute loop *can* complete: in one run a straight flight lit the first shrine at ~10 s, then the Bloom Run HUD took over correctly.
- Onboarding architecture is thoughtful on paper (one goal card, adaptive hints, storm grace, shrine always ahead, `docs/onboarding.md`).

**What fails, in order of damage:**
1. **P0 production bug:** live `meta.js` has no `collectFragment` on the DOM wrapper returned by `createMetaProgression`; `app.js:4395` calls it on every landmark/structure discovery. Result: **8 uncaught TypeErrors in 22 s of flying**, each one aborts `simulate()` before `renderFrame()` (dropped frame), **field notes never record** ("0 field notes" in the hangar after 5+ discoveries), and the "Field note · +N lumen" toast never appears. Local checkout `meta.js:1100-1107` already contains the fix — **the deployed build is stale; redeploy + add a pageerror smoke gate.**
2. **No pause, no settings.** `Esc` during flight does nothing (`anyDialogOpen: 0`). There is no menu for sensitivity, invert-Y, remapping, quality, reduced motion, or volume (volume is only in the `O` popover). The only player-facing "remapping" statement is developer copy: *"Everything is remappable in code through the input contract in controls.js"* (`index.html:215`).
3. **The shell reads as a web dashboard, not a game.** `ruivo.dev` + `All apps` site chrome is always visible; the title screen stacks "Gouache valley experiment", a 3-sentence lede, an empty daily leaderboard ("Today's pilots / No pilots yet today / Ghost · Wanderer"), Name/Share, fine print + version + changelog paragraph + daily seed hex in a 751 px tall card; the hangar exposes "SAVE DATA / Export save / Delete cloud save" and "ACCOUNT / Sign in / Create account"; skin/upgrade/postcard "art" is a colour-gradient rectangle.
4. **Mobile layout breaks at the exact size it targets.** At 390x844 `.top-actions` is 396 px wide starting at x=29 (right edge 425) → "All apps" is clipped to "All ap…" on every screen; the audio popover, anchored `right: 0` to that overflowing row, is **clipped off the right edge** (ends at x=425 / 390, "100%" cut to "10"); region pill is 8 px and truncated "CRYSTAL HIG…"; controls/help button is `display:none` on ≤600 px; landscape 844x390 has the minimap drawn **on top of HOVER/BRAKE/BOOST** and the Start button below the fold.
5. **First 30+ seconds are soft on fast hardware.** First 0.4–0.7 s has 67–83 ms frame gaps and a **414 ms long task** (shader compile/first render, profiler shows `three.module.min.js` + native program work, not JS logic). `app.js:4513` sees one frame ≥ 500 ms and `degradePerformance()` (`app.js:4188-4201`) multiplies resolution to 0.67; it only climbs back **+0.05 per ~4.8 s** (0.67@2s → 0.72@6s → 0.77@11s → 0.82@16s → 0.87@20s). The whole onboarding + first impression renders at 62–87 % resolution; any later hitch re-clamps it.
6. **HUD noise.** Two star-glyph currencies (`✦ 3` carried lights vs `✺ 26` lumen) look nearly identical and are unlabelled; toasts stack 2–3 at once (e.g. "Postcard · Crystal Highlands · +3 lumen" at 0:01, "Hangar · Ember Moth can be unlocked" upsell, "Massif discovered · season bloom" / "River Span · map revealed", plus onboarding card, `light-hud`, `quest-hud`, `wind-hud`). Smallest text is 8–11.5 px.
7. **Copy contradictions / broken trust.** Hangar says *"Every unlock is cosmetic: the scout flies the same without it"* (`meta.js:782`) but the Upgrades tab sells "Tuned Engine — More thrust and a higher top speed" (`meta.js:152-154`), "Rudder Weave", "Lift Vanes" (and the flight code reads `upgradeTurn`/`upgradeThrust`). All three upgrade cards share the same teal→tan gradient. Daily board prints "No pilots yet today" above "Ghost · Wanderer". Postcards are flat black/gradient bars.
8. **Onboarding reward is frame-rate dependent.** Welcome lights are static at `shipY` (6.7) but the ship climbs to 20.9 u on plain W-throttle (cushion/terrain/attitude) — in a clean 60 fps run holding W collected **only 1 of 3** welcome lights (debug state at 0.5 s: ship y 8.0 z −8.1; 1.5 s: y 14.0 z −45.6; lights 2/3 at y 6.7 z −20/−30). In a slow first-seconds run all 3 were collected because sim time lagged. The "guaranteed early win" is not guaranteed.
9. **Accessibility is paper-thin.** `prefers-reduced-motion` only zeroes DOM transitions (`styles.css:2128-2160, 2651`); in-game camera shake, boost FOV kick, collect pulse, intro sway and storm are untouched (no `matchMedia` anywhere in JS). Legend dialog does not take focus; hangar has **no focus trap** (Tab walks out to the page behind the modal after "Create account"); audio popover reads `aria-hidden="true"` and fails to open with `O` in one focus state; panel contrast is mostly okay (5.6–8.3:1) but HUD text over bright sky and 8–11 px sizes are not.

**Overall score: 4.8 / 10** — a promising, fast, good-looking *tech demo* whose UX, shell and release hygiene are 3–5 points below "shipped indie beside Scavengers Reign".

---

## 2. Score table

| # | Area | Score | One-line verdict |
|---|---|---|---|
| 1 | Intro / start screen & first impression UX | **5.0** | Pretty card, wrong content; reads like a landing page with a leaderboard, not a title screen. |
| 2 | Onboarding & first 60 seconds | **6.0** | Good architecture, but first toast is unearned, welcome trail is frame-rate dependent, upsell toasts interrupt. |
| 3 | HUD clarity / readability / hierarchy | **5.5** | Clean geometry, but two identical star currencies, 3 stacked toast lanes, 8–11 px text, truncated mobile labels. |
| 4 | Menu, hangar, settings, audio/photo/map UX | **4.0** | No pause/settings at all; hangar is an account dashboard; previews are gradients; copy contradicts upgrades. |
| 5 | Mobile layout & touch UX | **4.5** | Great touch controls, broken top bar/audio panel/landscape/minimap overlap; no in-game help. |
| 6 | Accessibility | **4.0** | Reduced motion is cosmetic only; no focus trap; tiny type; one keyboard-focus bug; decent labels/contrast on panels. |
| 7 | Desktop performance / frame pacing | **6.5** | 60 fps steady, but 414 ms startup long task and a scaler that punishes the startup hitch for 30+ s. |
| 8 | Mobile performance & budgets | **6.0** | 60 fps in emulation, within mid-tier caps; PR drops to 0.69 at start; unverified on real hardware. |
| 9 | Bugs, console errors, broken states | **3.0** | Uncaught TypeError on every discovery (field notes dead), 404 console error on every new profile, layout bugs. |
| 10 | Clarity of controls & feedback / error recovery | **5.0** | Hints adapt well; no pause/remap/settings; dev copy in legend; Esc does nothing; missing shortcut docs. |
| 11 | Visual/narrative cohesion of UI with art direction | **4.0** | Generic glass/rounded web UI + host-site chrome; zero "gouache /lumen" motifs in the shell. |
| 12 | Perceived production value / storefront polish | **4.5** | Fast, persistent, cloud-saved — and still obviously a dev web demo on first load. |
| | **Overall** | **4.8** | |

---

## 3. Top 10 prioritized list (P0/P1 first)

| # | Pri | Change | Why (evidence) | Area(s) |
|---|---|---|---|---|
| 1 | **P0** | **Fix + redeploy `collectFragment`** (local `meta.js:1100-1107`), add a no-pageerror release gate & live-version check | Live throws `meta.collectFragment is not a function` on every discovery (8×/22 s); `simulate()` aborts before `renderFrame()`; field notes stay at 0; v0.40.0 headline feature dead | 9, 12 |
| 2 | **P0** | **Kill startup hitch + gate the adaptive scaler**: `compileAsync`/precompile before first frame or show a 0.5 s painted loading veil; ignore the first ~1.5 s / 3 frames ≥ 500 ms for degradation; recover scale in 2 steps not +0.05/4.8 s | 414 ms long task at 668 ms, 417 ms gap at 1.09 s, PR 0.67 for the first 30 s on M1; entire first impression blurry | 7, 8, 1 |
| 3 | **P0** | **Add a real pause/settings menu on `Esc`** (Resume · Settings · Photo · Hangar · Restart run · Controls): sensitivity, invert-Y, master/music/SFX, quality, reduced motion, remap, "Replay first flight" | `Esc` does nothing in flight; no settings exist; remap only "in code" (`index.html:215`) | 4, 6, 10, 12 |
| 4 | **P0** | **Fix mobile top bar**: collapse secondary tools (audio, sound, photo, map, hangar) into one 44 px "Menu" button or overflow sheet below 600 px; anchor popovers to the viewport (`position: fixed; right: 12px; left: 12px; width:auto` or `max-width: calc(100vw - 24px)`); hide `.back`/brand text or reduce; landscape layout rules | top-actions 396 px at x=29 on 390 vw → "All apps" clipped; audio panel right edge 425 on 390/360/320 vw → "100%" cut; 844x390 minimap overlaps BOOST/HOVER, Start at y=495 | 5, 1, 3 |
| 5 | **P0** | **Make onboarding clean + deterministic**: no region "Postcard" toast on first run (delay region rewards until after first delivery or after onboarding completes); mute "Hangar · X can be unlocked" upsells during onboarding & first 60 s; welcome lights follow the actual flight path (or magnet radius 4 u within first 8 s, or place at `shipY` re-evaluated as ship passes) | "Postcard · Crystal Highlands · +3 lumen" fires at 0:01; "Hangar · Ember Moth can be unlocked" at t+6; holding W collects 1/3 lights when sim runs at full speed | 2, 3, 11 |
| 6 | **P1** | **Rebuild the title screen as a title screen** (see §4.1): full-bleed living vista (not ship close-up), title, 1-line premise, Play + Press any key, Settings/Photo ghost buttons; move leaderboard/changelog/version/seed behind "Daily" & "About" drawers; "Press any key / Click to drift" on desktop | 751 px web card, "Gouache valley experiment", empty daily board + Name/Share + changelog + seed all above the fold; `judge4-01/02` | 1, 11, 12 |
| 7 | **P1** | **Rebuild the hangar into a game garage**: 3D ship turntable/rendered ship thumbnails per skin, real postcard art (auto-captured 16:9 still per region), one unified Lumen glyph + labelled balances ("Carried ✦3" / "Lumen ✺26"), move Save data/Account to a Settings → Account drawer, fix cosmetic-vs-upgrade copy, give each upgrade its own icon/illustration, mark affordable items ("Unlock") | Gradient rectangles as skins/upgrades/postcards; Save data + Sign in/Create account as primary sections; copy contradiction | 4, 11, 12 |
| 8 | **P1** | **HUD hierarchy & toast queue**: single toast lane with priority + queue (one at a time, max 1.6 s gap), label currencies, replace the 2nd star glyph with a drop/lantern icon or text "LUMEN", grow HUD type floor to 12 px (14 px body, 11 px micro-labels min), mobile region pill 11 px/no truncation, show guide row on mobile at least the beacon row | 2 star glyphs, 8 px region/hint, 3 simultaneous messages, guide rows gone on mobile | 3, 5, 6 |
| 9 | **P1** | **Accessibility pass**: JS reduced-motion (shake, FOV kick, pulses, intro sway, bloom flash → off / crossfade), focus move + trap in legend & hangar (`inert` on background), `aria-hidden` fixed when hiding, fix `O` after hangar close, 44 px hit targets for desktop-small controls, visible focus ring on start CTA, captions/toasts for audio cues | `prefers-reduced-motion` CSS-only; Tab escapes hangar; `O` did not open audio after Esc-close; legend activeElement stays `body` | 6, 4 |
| 10 | **P2** | **Presentation & release polish**: remove `ruivo.dev`/`All apps` from inside the game canvas area (or fold into a single small host chip on the title only), remove "Gouache valley experiment", version/changelog/seed from title, drop dev copy, add an intro motion loop/poster frame, add real OG/capsule metadata, and a "State of the valley" daily card instead of an empty leaderboard | Every screenshot shows "ruivo.dev", "All apps", v0.40.0, seed 1F33118C; daily board says "No pilots yet today" + "Ghost · Wanderer" | 1, 11, 12 |

---

## 4. Area-by-area scoring (evidence → what earns 9.5–10)

### 4.1 Intro / start screen & first impression UX — **5.0 / 10**
Screenshots: `docs/judging/lumen-drift/judge4-01-intro-desktop.png`, `judge4-02-intro-desktop.png`, `judge4-20-mobile-intro.png`, `judge4-35-reload-intro.png`, `judge4-vp-844x390-land-intro.png`.

**What works**
- Strong wordmark ("Lumen Drift" 80 px, mint→peach gradient on "Drift"), warm painterly background, good CTA contrast, Enter/Space also starts.
- Returning player gets a compact intro without the onboarding strip (`judge4-35`: `.onboarding-intro` shown only on first run) and keeps 26 lumen.
- Loading is instant-ish (FCP 428 ms, DOMContentLoaded 544 ms).

**What fails (measured on live)**
- Panel is **500 × 751 px at 1440×900 = 83 % of viewport height**, one dense column: eyebrow, title, 4-line lede, goal, 5-chip hint row, CTA, leaderboard, name input, share, fine print, changelog paragraph, daily line (`judge4-02`).
- **Web-demo tells above the fold:** "GOUACHE VALLEY EXPERIMENT" eyebrow (`index.html:117`), "Today's pilots / No pilots yet today / Ghost · Wanderer / NAME [optional · remembered] [Share]" (`index.html:154-165`), "Sound on · No install · Runs in your browser · v0.40.0" (`index.html:167`), "New in v0.40.0: Field notes…" (`#whatsnew`, 10.8 px), "Daily world · Dec 27 · seed 1F33118C". Negative social proof (empty board + ghost) is the second thing a new player reads.
- **CTA wording mismatch:** "Tap to drift" on a desktop mouse (`index.html:152`).
- **Background is a close-up of the ship's wing/body**, heavily blurred and dark, not a vista (`judge4-01`, `judge4-02`). The valley players are about to explore is invisible.
- **Host-site chrome:** `ruivo.dev` top-left and `All apps` top-right sit inside the title screen; on mobile "All apps" is clipped (`judge4-20`).
- **Mobile/landscape:** at 844×390 the Start button is at y=495 → below the fold; CTA requires scrolling a 730 px card in a 390 px viewport (`judge4-vp-844x390-land-intro.png`). At 360×640/320×568 panel overflows (scrollable, but CTA is again below the fold).
- Title screen is *static-ish* under heavy blur — no readable living-world motion, no creature, no shrine silhouette.

**To earn 9.5–10**
1. Split into **Title** (full-bleed, minimal) and **Drawers** (never above the fold): big wordmark with a painted-lantern mark, one line ("A painted alien valley. Gather the lights. Wake the shrines."), single primary CTA ("Begin flight ▸" / "Press any key"), secondary ghost buttons `Daily` · `Photo` · `Settings` · `Credits`. Move leaderboard, name/share, changelog, version, seed, "what's new" into `Daily` and `About` drawers (or a footer ticker at most).
2. Replace the blurred ship close-up with a **living establishing shot**: slow dolly along the river toward a lit shrine with 2–3 sky creatures crossing and drifting motes; keep it running behind a subtle vignette so the title is legible. CTA shows "Click / Press any key" on desktop, "Tap" on touch (use `(pointer: coarse)`).
3. Delete "Gouache valley experiment", "No install / Runs in your browser" (store-page language, not in-game), and put `v0.40.0` + changelog inside About only.
4. Hide `ruivo.dev` / `All apps` inside the game while in title/gameplay (or reduce to a small host chip in About) — the fiction should own the whole viewport.
5. Short-viewport rules: at `max-height: 560px` or landscape ≤ 480px height, collapse the title to wordmark + CTA only; keep everything above the fold.

**Acceptance checks:** at 1440×900, 1280×720, 390×844, 844×390: CTA fully within viewport without scrolling; title panel ≤ 4 text elements above the fold; no "ruivo.dev", "All apps", "v0.40", "seed", "Today's pilots", "No pilots yet", "experiment", "No install" strings visible on the title (DOM text assertion); mobile title DOM width ≤ vw; title background shows moving world (≥ 1 rAF-driven visual delta in a 1 s screenshot diff).

---

### 4.2 Onboarding & first 60 seconds — **6.0 / 10**
Screenshots: `judge4-03-gameplay-start.png`, `judge4-16-onboard-t0.png` … `judge4-19-onboard-3s.png`, `judge4-28-flow-t0.png` … `judge4-33-flow-t20.png`.

**What works**
- `docs/onboarding.md` design is genuinely good: one goal card ("▲ Gather the lights ahead — WASD · mouse · Shift"), adaptive copy per input source (keyboard/gamepad/touch verified in DOM text), then "Fly to the glowing shrine — gather a light 64 u", then "First shrine lit ✦ the valley blooms", then the Bloom Run HUD fades in.
- In the full-speed flow run: start → 3 lights (5.1, 5.9, 6.5 s) → shrine at ~10 s → "First shrine lit" → bloom run card at ~15 s. Storm grace works ("CALM · FIRST FLIGHT").
- Goal card is `pointer-events:none`, never blocks steering.

**What fails**
- **First content after start is an unearned reward toast**: "Postcard · Crystal Highlands · +3 lumen" appears within 1.5 s of start (`judge4-03`, `judge4-22`, flow events at 0:01; `meta.visitRegion` fires at spawn). It is also factually odd: intro implies Mossy Valley, spawn is Crystal Highlands.
- **Upsell toasts interrupt the first minute:** "Hangar · Ember Moth can be unlocked" (`judge4-31`, flow t+6), "Hangar · Rudder Weave can be unlocked" (`judge4-32`, t+10/14), "Hangar · Lift Vanes can be unlocked" (`judge4-33`, t+20). They fire from `meta.js` `checkAffordable()` → `showToast("Hangar", …)` and land in the same `.discovery-toast` slot as discoveries ("Massif discovered · season bloom", "River Span · map revealed").
- **Welcome trail not guaranteed:** on a clean 60 fps debug run holding W, only light 1/3 was collected — ship y went 6.8 → 8.0 (z −8) → 14.0 (z −45) → 20.9 (ceiling) while orbs 2/3 sat at y 6.7 (`judge4-16/17/18/19` show the ship above them). In the slow-start flow run all 3 were collected. The early-win therefore depends on frame rate.
- **No "skip" / "Replay first flight" affordance visible** on the title for returning players; no way to dismiss the onboarding card; after the first delivery the card simply empties for 5 s ("First shrine lit") with nothing to do.
- **Mobile:** onboarding card 170×66 at 12,96 works, but the help button is hidden (`display:none` ≤600 px), so controls are only shown on the title card and the 8 s `#tip`, never re-openable.
- **Sim speed is tied to frame time** (dt clamped 0.05), so on slow starts the first minute stretches in wall time (first run: 1 s samples took 4.4 s wall when screenshots stalled the page).

**To earn 9.5–10**
1. **Silence the first 20 s:** suppress region "Postcard" rewards and all "Hangar · … can be unlocked" toasts during onboarding (and for the first 45 s of any run); deliver the region postcard as part of the shrine celebration instead ("Crystal Highlands postcard unlocked").
2. **Guarantee the opening trail:** place welcome lights at the ship's *predicted* height at each z (sample `terrainHeightJS` + cushion at x≈shipX, z−10/−20/−30), or make them gently home in on the ship within 3.5 u for the first 10 s, or place them 1.8 u above the ship's current path. Also lower initial automatic climb (cushion/attitude) during the first 3 s so straight-line W stays at cruise altitude.
3. Give the goal card a subtle progress affordance: 0/2 lights → 1/2 → 2/2 with a tiny pip row, and a single ghost "Dismiss" affordance (`×`) reachable by pointer; keep card `pointer-events` only on that button.
4. End onboarding cleanly: after "First shrine lit", morph the card into "Bloom Run unlocked → 3 shrines" rather than an empty box; add "Press `?` for controls" (and a touch `?` button in the minimap cluster) on mobile.
5. Speedrun-able first minute: assert via deterministic script (`scripts/first-minute.mjs`) with `W` only, at 60 fps and at 15 fps, that ≥ 3 lights are collected and the first shrine is lit within 15 s sim time.

**Acceptance checks:** zero `.discovery-toast` messages mentioning "Postcard" or "Hangar" before first delivery; at 60 fps holding only W: score ≥ 3 by t+4 s, shrine lit by t+15 s; at 15 fps same; onboarding card `×` works with pointer; no onboarding after reload once completed.

---

### 4.3 HUD clarity / readability / hierarchy — **5.5 / 10**
Screenshots: `judge4-04-gameplay-flight.png`, `judge4-05-gameplay-idle.png`, `judge4-30-flow-t5.png`, `judge4-33-flow-t20.png`, `judge4-23-mobile-flying.png`.

**What works**
- Desktop composition is balanced: compass top-center (240×34), minimap card top-right (176×263), onboarding top-left (252×56), wind chip bottom-left, light-hud bottom-center. No overlaps at ≥ 768 px.
- Custom compass/minimap canvas art is on-palette; region pill has a coloured dot; guide rows show icon + name + tabular distance; minimap toggles with `M` and the button reflects `aria-pressed`.
- Onboarding card has clear type hierarchy (goal 13 px/650, sub 11 px, distance tabular).

**What fails**
- **Two currencies, one glyph.** Score chip `✦ 3` (carried lights) top-bar and `✺ 26` (lumen) hangar chip are the same visual weight, 13 px, both pale gold, no labels. At a glance they are indistinguishable (`judge4-30`: `✦ 3` then `✺ 12`; `judge4-33`: `✦ 3` then `✺ 26`).
- **Top bar has 9–10 elements** (carried, visitors, camera, map, help, sound, audio, lumen, "All apps", brand): every one is a 36 px pill; the bar has no grouping (play-state vs system vs meta).
- **Toast pile-up:** at t+9 s (`judge4-31`): onboarding card top-left + "Hangar · Ember Moth can be unlocked" center + `light-hud` "✦3 ◇◇◇◇◇ shrine 64" bottom-center + "Massif discovered · season bloom" directly below it + wind chip bottom-left + compass + minimap. t+14 (`judge4-32`): onboarding "First shrine lit" + upsell center + "River Span · map revealed" bottom. No queue, no priority, no suppression.
- **Type too small:** census while playing: region pill 10 px, guide distance 10.5 px, guide names 11 px, onboarding sub 10.5 px, discovery toast 12 px, quest storm label 9 px, quest header 9–10 px. On ≤420 px: region pill **8 px**, minimap hint **9 px**, light-hud 11 px. `.fine-whatsnew` 10.8 px in the title.
- **Mobile minimap loses meaning:** `.minimap-guide { display:none }` at ≤420 px (guide rows gone), so "Lights 15u · Waypoint 103u" never appears; region truncates "CRYSTAL HIG…" (`judge4-22`, `judge4-23`); minimap hint 9 px. The onboarding card's distance (e.g. "64 u") becomes the only guidance.
- The `light-hud` pip row (✦3 ◇◇◇◇◇ shrine 64) is cryptic without onboarding context and duplicates both the score chip and the goal card.
- `?stats=1` overlay (debug) overlaps the onboarding card top-left — acceptable for debug, but the overlay is the very tool used for perf QA; move it bottom-left or below the top bar.
- Minimap guide fades out after first minute (`.minimap-guide.is-quiet`) leaving only the region pill — fine, but then nothing tells you where the nearest unlit shrine is.

**To earn 9.5–10**
1. **Label the currencies** and differentiate glyphs: carried lights = a teardrop/lantern icon with a tiny superscript pip row, lumen = a distinct 8-point knot glyph; add `title`/`aria-label` "Carried lights: 3" and "Lumen: 26". Group the top bar: `[lantern 3] [creature 1]` · `[map] [photo] [audio] [menu ⋯]` · `[lumen 26]` · host chip.
2. **One toast lane.** Build a `ToastQueue` (max 1 visible, 1.8 s min gap, priority: onboarding > discovery > reward > hangar; hangar upsells only when idle & after onboarding). Put toasts in one fixed lane (bottom-center above light-hud or top-center under compass, never both); remove the duplicate `light-hud` or fold it into the onboarding card.
3. **Type floor:** HUD micro-labels ≥ 11 px, body/values ≥ 12.5 px, region pill ≥ 11 px mobile (never truncated: wrap or abbreviate to "Crystal"), minimap hint 11 px, mobile keeps a one-line "Nearest shrine 64 u" guide row instead of hiding all guides.
4. **Hierarchy by contrast not by count:** the goal card is the only opaque bright element; compass/minimap at 80 % opacity until first delivery; fade wind chip out of onboarding.
5. On mobile, move the guide distance into the minimap pill ("Lights 15u" under the map) so guidance survives.

**Acceptance checks:** at 1440×900 and 390×844: ≤ 1 toast visible at a time during a 60 s scripted run; DOM minimum font size of visible HUD text ≥ 11 px; both currencies labelled in `aria-label` and visually distinct icons; mobile region pill not ellipsized (`scrollWidth === clientWidth`); no overlaps between minimap and buttons in portrait/landscape (rect intersection == 0).

---

### 4.4 Menu, hangar, settings, audio/photo/map UX — **4.0 / 10**
Screenshots: `judge4-06-controls-legend.png`, `judge4-07-audio-panel.png`, `judge4-08-photo-mode.png`, `judge4-09`…`judge4-14-hangar-*`, `judge4-15-map-hidden.png`, `judge4-24/25-mobile-hangar*`, `judge4-26-mobile-audio.png`, `judge4-27-mobile-photo.png`, `judge4-34-flow-hangar-after.png`.

**What works**
- Hangar opens with `I` or the lumen chip, focus lands on the close button, Escape closes and returns focus to `#hangar-btn` (verified); tabs are `aria-pressed`; items are buttons with descriptive `aria-label` ("Ember Moth, unlock for 12 lumen, not enough lumen"); locked tap gives toast "Hangar · Not enough lumen yet · 10 needed".
- Audio panel (`O`/sliders) is keyboard-operable, persists (`saveMix`), closes on Esc/outside click; photo mode freezes the world, hides HUD, drag-orbit works, `Save PNG`/Enter downloads `lumen-drift-20261227-185736.png` (verified); map button toggles the minimap and aria-pressed.
- Cloud save works end-to-end (GET 404 → PUT 200 revisions 1–4; reload restores lumen/onboarding state).

**What fails**
- **No pause / settings / quit / restart menu.** `Esc` in flight does nothing (measured `anyDialogOpen: 0`). There is no sensitivity, invert-Y, quality, reduced-motion, remap, or even a way to replay the intro. The only audio control is a popover; no music/SFX split is labelled ("Master / Ambience / Effects" only) and fonts are 10–11 px.
- **Hangar is a dashboard, not a garage:**
  - Every skin is a **flat colour-gradient rectangle** (6 cards) — no ship render, no silhouette, no paint detail; "The original gouache scout" copy describes something you cannot see.
  - **Upgrades contradict copy:** banner says "Every unlock is cosmetic: the scout flies the same without it" (`meta.js:782`), then the Upgrades tab sells "Tuned Engine — More thrust and a higher top speed" / "Rudder Weave — quicker yaw" / "Lift Vanes — stronger climb" (`meta.js:152-157`) which do change flight (`upgradeThrust`, `upgradeTurn`, lift). All three cards use the same teal→tan gradient swatch. **Pick one model:** either cosmetic-only (rename upgrades to cosmetic "trail flare / lantern glass / hull trim") or change the banner to "Cosmetics & flight tuning — never pay-to-win, everything earnable by flying".
  - **Postcards are black/dark gradient bars**; unvisited says "Fly this region"; visited says "Visited" with no image. That's a placeholder, not a postcard.
  - **Save data / Account** ("Export save", "Delete cloud save", "Sign in", "Create account", "Local save · cloud sync available when online", "Saved on this device and synced…") take ~30 % of the card, exposed to anonymous players. It belongs in Settings → Account.
  - Card is 560×640 with `scrollHeight 668 > clientHeight 638` at 900 px viewport — the bottom line is cut off until you scroll inside a modal; on 390×844 card scrolls (793 vs 638) and `.hangar-desc` is hidden so locked items lose all flavour text.
  - "0 field notes" after 5+ discoveries (bug §4.9).
- **Controls legend:** activeElement stays `body`, no focus trap, game keeps running behind it (no pause); **developer copy** "Everything is remappable in code through the input contract in `controls.js`" (`index.html:215`); Desktop column lists W/A/S/D, mouse, arrows, Space/C, Shift, X, H, I, L but **omits `M` map, `P` photo, `O` audio, `?` legend**; "Look" row wraps arrows onto a second line; legend is unreachable on mobile (`#help-btn { display:none }` ≤600 px).
- **Audio panel clipped on mobile** (right edge 425 on 390 vw, 382 on 360/320) and fails to open via `O` in one focus state after closing the hangar (observed: `aria-hidden` stayed `true`, `aria-expanded` false, focus on `#hangar-btn`).
- **Photo mode:** bottom bar only has "Save PNG / Exit"; no exposure/FOV/frame/filter/rule-of-thirds, no gallery (photos aren't collected in-game; "Postcards" are unrelated gradient bars); on mobile `.photo-hint` is `display:none` so the drag-orbit/pinch-zoom gestures are undiscoverable (`judge4-27`); in `judge4-08` faint ghost text "Hold Shift to boost"/"Show map" shows at the top behind the photo (tip element not fully hidden by `body.photo` for the map button `title`/hint).
- **No map screen**: "map" is only the minimap toggle; there's no full-valley map/registry to review discovered landmarks, regions, shrines, or field notes — which is exactly how you'd showcase the lore system.
- Sound button is mute-only with no label; audio icon scribble is unreadable at 18 px.

**To earn 9.5–10**
1. **`Esc` → Pause menu** (also a `⋯`/gear button in the top bar): Resume, Settings, Controls, Photo mode, Hangar, Restart run, Quit to title. Pause must freeze `simulate()` (reuse photo-mode freeze path) and suspend audio. Settings: Master / Music / Ambience / SFX sliders, look sensitivity, invert Y, FOV, Quality (Auto/Low/Mid/High → `?quality=`), Reduce motion & flashes (on/off), Screen shake (0–100 %), Subtitles/feedback captions, Replay first flight, Reset save. Remappable keys & gamepad (persist to localStorage).
2. **Hangar v2 (two-pane):** left = live rotating 3D ship on a painted plinth or high-res baked turntable per skin (reuse the actual `ships.js` material parameters); right = item list with name, one-line lore, price/affordability, "Unlock"/"Equip" button, equipped check. Trails preview as an animated ribbon swatch. **Postcards become real 1280×720 stills:** on first visit to a region, capture the canvas (same path as `photo.capture`) and save a downscaled JPEG/WebP in localStorage (or pre-authored art), shown as a real card with region name. Move Save data + Account into a small footer link "Account & save ▸" that opens a drawer.
3. **Unify the economy copy** (one model, consistent across banner, tabs, toasts, docs). If upgrades stay mechanical: banner reads "Lumen unlocks cosmetics and gentle tuning — all earnable by flying"; keep cosmetics cosmetic. Give each upgrade its own icon (propeller, vane, rudder) and a 4-pip level meter, not a gradient.
4. **Controls legend:** remove dev copy; add M/P/O/I and `Esc` rows; make it a real modal (focus moves to close button, trap inside, pause world, `aria-modal` + `inert` on background); add a touch `?` button on mobile (inside minimap cluster) and a compact "Touch" card first on coarse pointers.
5. **Photo mode v2:** small tool tray with FOV slider, 3 framing guides, 3 film/palette LUT toggles (e.g. "Gouache", "Dusk", "Mist"), hide-all-UI toggle; hide `.tip` and any `title` tooltips in `body.photo`; on mobile show a one-line gesture hint ("Drag orbit · pinch zoom"); add "Save to Postcards" next to "Save PNG" so photo mode feeds the collection.
6. **Mobile popover rules:** popovers `position: fixed`, `left: 12px; right: 12px; width: auto; max-width: 420px` under the top bar; audio rows 44 px tall, 14 px labels, 20 px value; close on outside tap & Back.

**Acceptance checks:** `Esc` pauses sim (ship speed stays constant while open) and opens menu; every panel traps focus (Tab cycles inside, Esc closes, focus returns to opener); hangar has zero overflow at 1440×900 and 390×844 without inner scroll on first tab; no "Save data"/"Sign in" outside the Account drawer on the main hangar view; skin tiles include an `<img>`/canvas preview (not CSS gradient); Upgrades copy matches banner; legend contains `M`, `P`, `O`, `Esc` and no "controls.js"/"in code"; audio panel fully inside viewport at 320/360/390 px; `O` opens the panel from any focus state.

---

### 4.5 Mobile layout & touch UX — **4.5 / 10**
Screenshots: `judge4-20-mobile-intro.png`, `judge4-22-mobile-gameplay-start.png`, `judge4-23-mobile-flying.png`, `judge4-24-mobile-hangar.png`, `judge4-26-mobile-audio.png`, `judge4-27-mobile-photo.png`, `judge4-vp-360x640-*`, `judge4-vp-320x568-*`, `judge4-vp-844x390-land-*`.

**What works**
- Touch controls are well-sized and discoverable: 128 px stick bottom-left (16, 694 on 390×844), HOVER/BRAKE/BOOST 54–66 px bottom-right, `pointerdown` capture, knobs move (`translate(0px, -40px)` verified via CDP touch), safe-area insets used throughout.
- Portrait 390×844 composition is actually pleasing once stats overlay is off: compass top-left, minimap top-right, onboarding card, wind chip, stick + buttons (`judge4-23` is very close to good).
- Mobile emulation held 60 fps (rAF median 16.7 ms, p95 16.8, max 16.8 over 300 frames, mid tier).
- Intro panel fits 390×844 without scroll (683 px), touch hint is chosen automatically ("Left stick to fly · drag the right side to look · Boost / Brake / Hover" on intro; "thumb · drag" in card).

**What fails**
- **Top bar overflow (all touch widths tested):** at 390 vw `.top-actions` is `x=29, w=396` (right 425); `.back` is `x=335, w=91` → clipped to "All ap…" on intro and gameplay (`judge4-20`, `judge4-22`, `judge4-23`). At 360 vw right = 382; at 320 vw right = 382 with `#hangar-btn` at x=306 → off-screen. At ≤360 px `.back span` is hidden but the row is still 353 px wide because of the 2 chips + 4–5 icons.
- **Audio popover clipped** (anchored `right:0` to `.top-actions`, so its right edge = top-actions' 425): "100%" cut to "10" at 390 (`judge4-26`), clipped at 360/320 (`x=134..382`).
- **Landscape 844×390 is broken:** minimap (x 652–828, y 62–325) overlaps HOVER (306–360? i.e. 696–750, y 232–286), BRAKE and BOOST; guide rows "Lights 15u / Waypoint 103u / Follow the river" are painted under the HOVER button (`judge4-vp-844x390-land-play.png`). Title Start button is below the fold (y 495 > 390). No `@media (orientation: landscape)` or `max-height` rules exist.
- **Region pill 8 px, truncated** "CRYSTAL HIG…"; minimap hint 9 px; guide rows removed on ≤420 px so the minimap no longer says what the icons mean.
- **Help unreachable:** `#help-btn { display:none }` ≤600 px; no touch-accessible controls panel. New players on phones can only re-read the 3-line title card.
- **Intro is still a wall of web UI on a phone:** eyebrow, 4-line lede, goal, hint chip (2 lines), CTA, "TODAY'S PILOTS / No pilots yet today / NAME + Share", fine print + changelog paragraph + seed — "the first screen on a phone is a newsletter signup" (`judge4-20`).
- **Thumb reach:** the stick's bottom is at 822 (22 px from bottom) and buttons at 696–830; good. But top-bar buttons are 33–36 px (below 44 px iOS HIG) and sit at y 24–60, hard to tap near the notch; 6+ controls in one row.
- **Hangar on mobile:** tabs wrap to 2 rows, `.hangar-desc` hidden, bottom line cut, "SAVE DATA / ACCOUNT" crowds out skins; card scrolls inside modal (`scrollHeight 793` vs `638`).
- **Photo on mobile:** no hint (hidden) → orbit/zoom gestures invisible.
- **Mute/audio state on mobile:** the sound icon and the mix icon are indistinguishable at a glance.

**To earn 9.5–10**
1. **Mobile top bar:** brand dot only; `[✦ 3]` and (if applicable) `[creature 1]`; a single 44 px `☰` or 3-icon cluster: Map · Photo · Menu. Put sound/audio/hangar/back/All apps inside Menu (bottom sheet, 44 px rows, safe-area padded). Hide `All apps` in-game (host navigation belongs on the title/About). Alternatively keep 5 icons max at 40 px each and compute widths: total ≤ `100vw − 24px`.
2. **Responsive popovers:** `position: fixed; top: calc(env(safe-area-inset-top) + 64px); left: 12px; right: 12px; width: auto; max-width: 420px;` — audio panel becomes a bottom/top sheet with 44 px rows.
3. **Landscape and short-height rules:** for `(orientation: landscape) and (max-height: 480px)`: minimap shrinks to 96 px circle with no guide rows and moves to top-right *below* the top bar; touch buttons shrink to 48–52 px and stack along the right edge bottom, collision-tested against minimap; onboarding card becomes a single-line pill under the compass; title hides everything but wordmark + CTA. Add `@media (max-height: 620px)` compaction for title and quest card.
4. **Restore guidance on mobile:** region pill 11 px, allow two lines or shorter names ("Crystal Highlands" fits at 100 px? widen map column to 112 px + padding, or drop the map chart size to 84 and keep pill at full width); show the beacon row ("Waypoint 103u") under the map at 11 px; replace "Follow the river" hint with the onboarding distance.
5. **Mobile help:** `?` button or "Controls" entry in the Menu sheet opening the legend as a bottom sheet with the Touch column first.
6. **Title on mobile:** single column: wordmark, one-line premise, CTA; `Daily` opens the leaderboard drawer; remove Name/Share/changelog/seed from the title surface.
7. **Tap targets:** all top-bar controls ≥ 44×44 incl. hit area (pseudo-element expansion), spacing ≥ 8 px.

**Acceptance checks:** at 320/360/390/430 vw and 844×390 landscape: every visible element's rect is within viewport (scripted audit), zero rect intersections among top bar children, minimap, touch buttons and onboarding card; audio panel `right ≤ vw − 8` and `left ≥ 8`; region pill not ellipsized; Help reachable in ≤ 1 tap; 44 px minimum target audit passes.

---

### 4.6 Accessibility — **4.0 / 10**

**What works**
- Good semantic basics: `aria-label` on icon buttons, `aria-live="polite"` on score/visitors/region, `aria-pressed`/`aria-expanded`/`aria-controls` on toggles, `:focus-visible` outlines on icon buttons, start CTA, back link, hangar tabs/items/close, audio sliders; `aria-hidden` on decorative glyphs; zoom `viewport` without `user-scalable=no`; `prefers-reduced-motion` CSS for panels/toasts/transitions; focus returns to `#hangar-btn` on close and lands on close button on open.
- Panel text contrast is mostly fine: `.lede` 7.8:1, `.eyebrow` 8.6:1, `.legend-row` 8.3:1, `.fine` 5.65:1, `.fine-whatsnew` (85 % opacity) 4.56:1, legend note 4.94:1.

**What fails**
- **Reduced motion is DOM-only.** No `matchMedia("(prefers-reduced-motion: reduce)")` in any JS module. In-game camera shake (`CAMERA.shake`), boost FOV kick (`fovBoost`), collect pulse (`pulse`), intro sway (`idleSway`), bloom flash, storm veil, speed lines, and worst of all **an adaptive-resolution scaler isn't the issue — but nothing lets a motion-sensitive player stop the world's continuous roll/sway**. For a Scavengers-Reign-compareable game where beauty is the point, this is the #1 a11y gap.
- **Type too small:** 8 px (region @≤420), 9 px (minimap hint, quest storm label, `guide-icon`), 10–11 px (audio panel, legend note, guide rows, quest header, onboarding sub). Body copy 11.5–12 px in toasts and fine print. At 390 vw with dpr 3 the 8 px region is ~2.1 mm cap height.
- **Focus management:** legend opens with `activeElement` still on `body` (no focus move, no trap); in the hangar, Tab after "Create account" lands on the page behind the modal (`playing is-onboarding hangar-open:ruivo.dev`), so the dialog is not modal in practice. `aria-modal="true"` is set on `.legend-card` but background isn't `inert`.
- **Audio popover keyboard bug:** after closing the hangar with Esc (focus on `#hangar-btn`), pressing `O` did not open the audio panel (`aria-hidden="true"`, `aria-expanded="false"`). The shortcut appears focus-context dependent; audio sliders could not be reached by keyboard in that state.
- **Contrast over the live scene:** `.brand-dim` (#c0bca9) on bright sky ≈ 1.9:1 (only text-shadow saves it); minimap/wind glass over bright sky is translucent; HUD relies on glass opacity — during the brightest noon frames small 10–11 px labels are hard to read (`judge4-04`). `--glass` 0.74 over sky averages ~3.9–4.8:1 for muted labels — below 4.5 for small text.
- **Canvas has no non-visual equivalent:** `#scene` is `aria-hidden`; the only state exposed to AT is a handful of live regions; quest/storm/gust warnings and "First shrine lit" are visual-only (no `role=status` on the quest HUD or onboarding card; onboarding card isn't `aria-live`).
- **No captions / visual cues toggles** for audio events (delivery chime, gust, visitors); no "reduce flashes" for season-bloom pulse / storm lightning.
- **Hit targets:** top-bar icon buttons are 33–36 px on mobile (below 44 px), the `.legend-close` is 30×30, `.hangar-close` 36×36, audio slider thumb 13 px.
- **Gamepad:** supported for play, but no menu navigation/remapping; no deadzone/sensitivity options.

**To earn 9.5–10**
1. **JS reduced-motion contract:** on `prefers-reduced-motion: reduce` (and a Settings toggle): `CAMERA.shake = 0`, `fovBoost → 0` (or 40 %), disable `idleSway`/camera roll, replace bloom flash with a slow crossfade, freeze speed lines, keep gentle world motion only; add a separate "Reduce flashes" toggle for storm/bloom. Expose via `data-reduce-motion` on `<body>`.
2. **Type & contrast floor:** smallest text 11 px, HUD values 12.5 px, mobile region pill 11 px; raise `--glass` to 0.82 and add a subtle dark text-shadow (`0 1px 6px rgba(0,0,0,.55)`) to all text over glass; verify every HUD label ≥ 4.5:1 against its worst-case backdrop (sample sky-bright frames).
3. **Modal focus contract:** a single `openDialog(el, {returnFocus})` helper: save opener, set `inert` on `#scene`/topbar/other HUD, focus first focusable, trap Tab, Esc closes, restore focus. Use for legend, hangar, pause, audio sheet. Fix the `O` shortcut to work regardless of focus (ignore only when typing) and verify after hangar close.
4. **Announce state:** `aria-live="polite"` (or `role=status`) on onboarding card, toast lane, quest HUD summary ("Shrine lit. Bloom run 1 of 3"), gust warnings. Add a hidden text summary updated at ≤ 1 Hz for screen readers ("Carrying 3 lights. Nearest shrine 64 units."). Canvas keeps `aria-hidden`.
5. **Hit areas:** 44×44 minimum on all touch controls (including close buttons and top-bar icons), 24 px slider thumbs, ≥ 8 px gaps.
6. **Settings accessibility panel:** look sensitivity, invert Y, FOV, shake intensity, reduce motion, reduce flashes, remap keys/gamepad, subtitle-like feedback captions, text size (HUD scale 100/115/130 %).

**Acceptance checks:** with `prefers-reduced-motion: reduce`, camera position variance over 5 s without input ≤ baseline (no idle sway), no FOV change on boost, no shake on collect; every visible text node ≥ 11 px (desktop & mobile census); automated contrast ≥ 4.5:1 on HUD labels over 3 bright frames; Tab cycle inside each dialog never leaves it (20 tabs); `O` opens audio from title, play, after hangar close, after legend close; all touch targets ≥ 44×44.

---

### 4.7 Desktop performance / frame pacing — **6.5 / 10**
Screenshots: `judge4-03-gameplay-start.png` (stats overlay), `judge4-04-gameplay-flight.png`.

**Methodology.** Playwright Chromium 159 headless with `--enable-gpu --ignore-gpu-blocklist`; WebGL renderer reported `ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)` (hardware, not SwiftShader). Viewport 1440×900, dpr 1, fresh browser context (cold cache) for the startup run, `?stats=1` for the built-in overlay plus an independent `requestAnimationFrame` gap logger and `PerformanceObserver('longtask')`; CDP `Profiler` sampling at 200 µs for the startup profile. Server is the live `apps.ruivo.dev`.

**Numbers (live)**
- Navigation: response end 125 ms, DOMContentLoaded 544 ms, load 547 ms, FCP 428 ms; 16+ ES modules each ~112–123 ms (parallel), HTML 3.9 KB.
- **Startup (cold):** first rAF at 193 ms; first 10 frames at 83, 33, 17, 17, 83, 17, 67, 17, 17, 67 ms; **417 ms frame gap at 1.09 s**; long tasks: 88 ms @197, 81 ms @466, **414 ms @668–1082 ms**. CPU profile self-time: `three.module.min.js` 560 ms + native 6.1 s incl. `(program)` 209 ms, `WebGLRenderer.setSize`, `getParameters`, `WebGLCapabilities`, `landRand` 27 ms, `resize` 10 ms → startup cost is dominated by WebGL program compile/link + first-render setup, not game logic.
- **Steady state (flying, desktop):** built-in stats **60 fps / 16.7 ms**, 70–98 draw calls, 148–164k tris, 435–624 particles; independent rAF windows: flying 181 frames / 3 s → avg 16.7 ms, **p95 16.7 ms, max 16.8 ms, 0 frames > 34 ms**; legend open 60 fps; hangar open 60 fps; audio open 60 fps (after warm-up; opening transitions showed one transient sample of 29 fps / 34.7 ms for legend and 18 fps / 54.8 ms for hangar in an earlier run, consistent with the backdrop-filter blur + big DOM paint on open).
- **Adaptive scaler trace:** 1 s → PR 1.00, 2 s → **0.67**, then 0.72 @6 s, 0.77 @11 s, 0.82 @16 s, 0.87 @20 s (≈ +0.05 per 6 stable 800 ms windows). At 1 s the built-in overlay reported `fps 52, frame 19.2`; the very first window in another run was `fps 2, frame 449.9 ms`. During actual flight one 116 ms sample (`fps 9`) was recorded in the stats overlay, matching a discovery `TypeError` frame.
- `?stats=1` overlay overlaps the onboarding card at top-left (debug-only, but it hides the very HUD being reviewed).

**What works**
- Steady-state is genuinely smooth on M1 hardware and 60 fps is held with 70–100 calls; auto-degrade/recover logic exists and is documented (`docs/mobile-performance.md`); stats overlay is useful; quality tiers via `?quality=`.

**What fails**
1. **414 ms startup stall** with 67–83 ms frames before it → bad first impression (janky title) on every cold load.
2. **Scaler punishes the startup hitch:** `app.js:4513` treats any frame ≥ 500 ms (and the 800 ms window avg > 20 ms) as sustained slowness → `degradePerformance` (`app.js:4188-4201`) sets `factor = clamp(sqrt(16.5/avgMs), 0.62, 0.9)` → `qualityScale = max(0.6, 1 × 0.62)`. Recovery is `+0.05` per 6 windows (~4.8 s) → **~35 s to return to 1.0**. The entire onboarding + first shrine renders at 62–87 % resolution (visibly soft in `judge4-03`, `judge4-04`, `judge4-32`).
3. **No startup grace / no shader warm-up:** nothing separates load-time compile from gameplay; `renderer.compile`/`compileAsync` not used, no loading veil, no "warming up" state. (Sources: `app.js` renderer creation + `animate()`; `post.js` post chain adds passes at first frame.)
4. **Discovery TypeError frames** (see §4.9) drop frames mid-flight.
5. **Overlay open hitches:** backdrop-filter blur (8 px) over the full live canvas on legend/hangar/photo-open causes transient drops (29 fps, 18 fps samples). On low-end GPUs this will be worse; consider pausing the render loop under modals and/or using an opaque vignette instead of `backdrop-filter` blur over the canvas.
6. **No pause means no idle state** — the sim + render keep burning GPU on the hangar/legend/tab; a "pause rendering when hidden / under pause" policy would cut battery/thermals.

**To earn 9.5–10**
1. **Warm-up phase:** before first paint of the world, render a `LoadingVeil` (painted paper grain + wordmark, ≤ 700 ms) and compile shaders (`await renderer.compileAsync(scene, camera)` where supported, or render one off-screen frame at 1×1 / hidden canvas) so program link costs are paid behind the veil. First interactive frame ≤ 33 ms after veil lifts.
2. **Scaler startup gate:** ignore the first 2 s or first 3 frames > 250 ms (track `perfSamplesSinceStart`); require 2 consecutive slow windows before degrading; make recovery proportional (`qualityScale = min(1, qualityScale + 0.15)` after 3 stable windows) so it returns to 1.0 within ~3–5 s. Keep `runtimeStep` for sustained slowness only.
3. **Frame budget telemetry in CI:** add a perf smoke script recording startup long tasks (< 80 ms), steady p95 (< 17.5 ms), and time-to-full-res (< 6 s) on a fixed machine; fail the build on regression. Add `?stats=1&trace=1` exporting a JSON of frame-gap histogram.
4. **Pause the world when a modal/pause is open** (render a frozen last frame or keep rendering at 10 Hz), drop `backdrop-filter` blur over the canvas or cap it to the card only, and test legend/hangar open frame times.
5. Move the stats overlay to bottom-left so it no longer covers onboarding card.

**Acceptance checks:** cold load: no frame gap > 100 ms after veil lifts; startup long task ≤ 80 ms (or hidden behind veil); at 1440×900 on M1-class GPU: `qualityScale` reaches 1.0 by t+4 s and stays ≥ 0.95 in 60 s flight; p95 frame gap ≤ 17 ms, 0 frames > 34 ms in 10 s of flight incl. one discovery; hangar/legend open: first 3 frames ≤ 25 ms, sustained 60 fps; time-to-full-res ≤ 6 s.

---

### 4.8 Mobile performance & budgets — **6.0 / 10**
Screenshots: `judge4-22-mobile-gameplay-start.png`, `judge4-23-mobile-flying.png`.

**Methodology.** Mobile context 390×844, `deviceScaleFactor: 3`, `isMobile: true`, `hasTouch: true` (so `(pointer: coarse)` → `detectQualityTier` picks **mid**; `document.body.dataset.quality === "mid"`). Same M1 hardware with ANGLE Metal — i.e., **this is an upper bound, not a mid-range phone**; the project's own budget doc targets a 4 GB Android-class device (`docs/mobile-performance.md`), which this run cannot prove. `?stats=1` + independent rAF sampler + UI geometry audit.

**Numbers (live emulation)**
- Tier mid: pixel-ratio cap 1.25, terrain 120 segments, caps 0.75; draw calls 70–98 (cap 170), triangles 84–99k (cap 130k), particles 237–451 (cap 800), visitor pool 6. All within budget.
- **60 fps steady:** 12–14 one-second samples all `60 / 16.7 ms`; independent 300-frame rAF: span 4983 ms, median 16.7, p95 16.8, max 16.8, 0 frames > 33 ms.
- **Startup on mobile:** intro sampled at `fps 23 / frame 44.4 ms` in one run and `fps 1 / 766.6 ms` right after tapping start in another (screenshot-heavy run); PR at start 0.69–0.85 (max 1.25), then 0.69 → 0.75 @6 s → 0.81 @12 s (same scaler bug as desktop, just less visible because the world is smaller). Effective crispness on a dpr-3 phone at 0.69 × 1.25 ≈ 0.86 CSS px ratio → soft on a 1170×2532 panel.
- No crash reproduced at dpr 3 across 3 runs; one early run lost the page target once without a `crash` event (unreproduced, flagged as "monitor", not counted as a bug).
- DOM cost: full-screen 1170×2532 CSS-px canvas + `backdrop-filter: blur(8px)` on 3 overlay types; opening the hangar at dpr 3 on real hardware is the main risk (untested here).

**What works**
- Budgets are respected with headroom; quality tiers and caps are well designed and documented; low tier auto-selected for ≤ 2 GB / ≤ 2 cores; touch input and safe areas work; 60 fps holds on M1-level GPU at dpr 3.

**What fails**
- **Same startup clamping** drops mobile PR to 0.69 for the first 12+ s → soft, blurry first impression on phones.
- **Real mid-range phone unproven in this review:** no CPU-throttled run, no thermal test, no 30-minute session memory/GC check, no Safari/iOS test (iOS is the dpr-3, `deviceMemory`-absent case).
- **DOM raster cost at dpr 3:** the mobile browser (not the game) rasterizes 1170×2532 of glass panels, blur filters and text; cheap on M1, costly on mid-range. The audio/hangar/legend backdrop blurs are the prime suspects.
- **No reduced particle mode visible to players** other than the hidden `?quality=` param — no in-game Quality setting.

**To earn 9.5–10**
1. Apply the desktop scaler/startup fixes (also raises mobile start PR from 0.69 to ≥ 1.0 quickly).
2. **Measure & publish a real-device matrix:** scripted 60 s runs on (a) a mid-range Android (Mali-G57/Adreno 610 class) over USB Chrome tracing and (b) iPhone Safari via Web Inspector; record p50/p95 frame time, dropped-frame %, first-30 s PR, draw calls, JS heap at 0/5/15 min, battery/thermal delta; add to `docs/mobile-performance.md`.
3. **Adaptive resolution floor for UI-sharp world:** keep PR ≥ 1.0 during onboarding; let the scaler degrade only runtime caps first on mid tier, resolution last.
4. **Quality setting in Pause menu** (Auto / Performance / Balanced / Beauty) wired to `QUALITY_PRESETS` + `?quality=`.
5. **Reduce DOM compositing cost:** remove backdrop blur on mobile (use opaque `--glass` 0.9), lazy-create hangar DOM, throttle minimap to 12 Hz when a modal is open, pause rendering when paused/hidden.
6. **Memory/leak check:** 15-min flight heap sampling via CDP `Runtime.getHeapUsage` and `performance.memory`; verify no growth in DOM nodes/listeners after cycling hangar/photo/legend 30×.

**Acceptance checks:** mid-tier device at 390×844: first 10 s p95 ≤ 20 ms, steady 60 s p95 ≤ 20 ms, dropped frames ≤ 2 %, PR reaches 1.0 within 4 s, heap stable ±10 % over 15 min, no crash; on dpr-3 iPhone: audio/hangar open ≥ 40 fps first frames; `?quality=low|mid|high` all load and report the tier.

---

### 4.9 Bugs, console errors, broken states — **3.0 / 10**
Screenshots: `judge4-31-flow-t9.png`, `judge4-33-flow-t20.png`, `judge4-34-flow-hangar-after.png`, `judge4-22-mobile-gameplay-start.png`, `judge4-26-mobile-audio.png`, `judge4-vp-844x390-land-play.png`.

**P0 — live build is missing a fix that exists in the checkout**
- **`Uncaught TypeError: meta.collectFragment is not a function`** — reproduced on desktop and mobile, **8 times in 22 s** of straight flight (t+7.5 s … t+30.2 s), always right after a landmark/structure discovery (`Massif discovered`, `Mesa discovered`, `River Span · map revealed`, etc.).
  - Caller: `apps/lumen-drift/app.js:4392-4398` inside `updateWorld()`:
    ```js
    if ((found[i].kind === "landmark" || found[i].kind === "structure") && found[i].id) {
      const note = meta.collectFragment("note:" + found[i].id);
    ```
  - Live `https://apps.ruivo.dev/lumen-drift/meta.js` returns from the DOM branch (`return { state, isOpen, open, close, toggle, setOpen, update, beginRun, showToast, awardEvent, addDistance, visitRegion, equipped, render, stats }`) **without** `collectFragment`, even though the state core defines it (`meta.js:442`, `state` return `653`).
  - **The checkout already has the fix** at `meta.js:1100-1107` (`collectFragment: (id) => { const note = state.collectFragment(id); if (note) { render(); checkAffordable(); } return note; }`). Local `meta.js` and live `meta.js` differ (md5 differs; live is v0.40.0 build from before the wrapper landed). **The live deploy is stale relative to the branch — rebuild/redeploy.**
  - Player impact: (a) field notes never record — hangar reports **"0 field notes"** after 5+ discoveries (`judge4-34`); (b) the "Field note · +N lumen" toast never fires; (c) the exception aborts `simulate(dt)` before `renderFrame()`, so that frame drops and any remaining events/blooms in the same `found` array are skipped; (d) console red errors every ~3 s for reviewers and error trackers; (e) v0.40.0's headline changelog feature is dead on arrival.
- **Verification gap:** the intro changelog promises the feature; nothing in the release pipeline caught the missing export. Local tests (`scripts/test-onboarding.mjs` etc.) apparently don't run the app against a live pageerror gate.

**P0/P1 — other reproducible defects**
| Severity | Defect | Evidence |
|---|---|---|
| P0 (new profile console) | On every fresh profile load, `GET /api/save/<profile>` returns 404 (`{"error":"no save for this profile"}`), logged as a red console error (`Failed to load resource: 404`). Expected first-run state should not be a console error for every new player (use 204 / 200 `{exists:false}` or catch quietly in `online.js`). | all runs; `logs` in every script |
| P1 | Top bar overflows at 390/360/320 vw; "All apps" clipped | `.top-actions` 396 px @x=29 (right 425) on 390; 382 on 360/320; `judge4-20/22/23` |
| P1 | Audio panel clipped on mobile (right edge 425/382 vs vw 390/360/320) | `judge4-26`, viewport audit |
| P1 | Landscape phone: minimap overlaps HOVER/BRAKE/BOOST; title CTA below fold | `judge4-vp-844x390-land-play.png`, `-intro.png` |
| P1 | Region pill 8 px truncated "CRYSTAL HIG…" on mobile | `judge4-22/23` |
| P1 | Copy contradiction: "Every unlock is cosmetic" vs Upgrades that change thrust/turn/climb | `meta.js:782` vs `meta.js:152-157`; `judge4-12-hangar-upgrades.png` |
| P1 | Daily board: "No pilots yet today" + "Ghost · Wanderer" listed; empty Name/Share form on title | `judge4-02`, `judge4-20`; `/api/ghosts` returns a ghost with `score: 3` |
| P2 | Welcome trail collected 1/3 vs 3/3 depending on frame rate | debug run: ship y 6.8→20.9, orbs 2/3 at y 6.7 |
| P2 | `O` shortcut did not open audio panel after Esc-closing hangar (focus on `#hangar-btn`) | `audit.mjs` output: `audio aria: { panelHidden: 'true', expanded: 'false', active: 'hangar-btn' }` |
| P2 | Photo mode shows ghost text ("Hold Shift to boost", "Show map") behind the frozen frame | `judge4-08-photo-mode.png` top edge |
| P2 | Hangar modal content overflows at 1440×900 (668 vs 638) requiring inner scroll; bottom line clipped | hangar measurements |
| P2 | `?stats=1` overlay covers the onboarding card | `judge4-02/03/22/23` |
| P2 | One unreproduced page-target loss at mobile dpr 3 (no `crash` event) | first `mobile2.mjs` run |
| P2 | `getState()` debug hook returned zeros for shipX/Y/Z/speed during flight (debug-only; `?debug=1`) | `flow.mjs` snapshots |

**What works**
- LocalStorage + cloud save are consistent; reload restores lumen/onboarding; audio mix persists; photo PNG downloads; "Delete cloud save" needs two taps; locked-item toast is clear; no other console errors in 10+ minutes of scripted testing; offline 404 is handled gracefully elsewhere.

**To earn 9.5–10**
1. **Deploy the `collectFragment` wrapper**, then add a CI release gate: a Playwright smoke that loads the **deployed URL** (or a preview build), plays 20 s, fails on any `pageerror`/console `error`, and asserts a "Field note" toast + hangar field-note count > 0. Add a version-hash check: compare deployed `meta.js`/`app.js` hash with the tag being released.
2. Return **200 `{exists:false}`** (or 204) for unknown profiles; suppress the network error line in `online.js` fetch wrapper.
3. Fix top-bar/mobile/landscape with a layout audit script in CI (rects within viewport, zero overlaps) across 320/360/390/430/844×390/1440×900.
4. Fix copy contradictions and the ghost leaderboard row (either label it "Ghost of the day · Wanderer" as a pace-setter or hide ghosts until a real pilot exists; never print "No pilots yet today" alongside a ghost).
5. Fix the onboarding trail (above), the `O` focus bug, photo ghost text, hangar overflow, stats overlay position.

**Acceptance checks:** 0 `pageerror` and 0 console `error` in a 3-minute scripted session (new profile: only an informational 200/204 save check); field notes count in hangar increments after each discovery and persists across reload; layout audit passes all 6 viewports; no "Ghost" row while "No pilots yet today" is shown.

---

### 4.10 Clarity of controls & feedback / error recovery — **5.0 / 10**

**What works**
- Full legend covers desktop/gamepad/touch; onboarding hints adapt to the active device and update live; 2-line in-flight hints short enough to fit; locked purchase explains cost ("Not enough lumen yet · 10 needed"); delivery chime; progress toward unlock appears as the lumen chip's count; "Replay first-flight tips" exists in code (`onboarding.js` replayBtn) and via debug hook; audio/photo/map toggles are labelled; `?` opens, `Esc` closes legend; `M` toggles map; `P` exits photo; `I` opens hangar.

**What fails**
- **No pause / no way to look up controls mid-flight on desktop except `?`** (which doesn't pause and can't be reached by a visible button before start? The `?` button appears only after start, fine, but on mobile there is none).
- **Dev copy in player UI** (`index.html:215`); legend's Desktop column omits `M`, `P`, `O`, `?`, `Esc`; Hangar says "Hangar / unlocks I" but the top-bar button has no tooltip.
- **No remap, sensitivity or invert-Y** despite the game being a 3D flight game with dual-stick look; gamepad look sensitivity fixed.
- **Esc in flight does nothing** — players expect a pause menu; pressing Esc gives zero feedback and the run keeps going (gusts can strip lights while you're in the hangar/legend/photo — hangar and legend do not pause the sim; photo does).
- **Error recovery:** no offline/unavailable message for cloud save (save status area is blank/“Local save · cloud sync available when online”); no way to reset progress / replay intro from UI (hidden debug only) — problematic when the onboarding completion flag is stuck; `Delete cloud save` is offered before any account exists.
- **Feedback timing:** "First shrine lit" card lingers 5 s then empties; the quest HUD replaces it abruptly; no subtle sound/haptic cue on mobile for gust warnings (audio chime exists for delivery only).
- **Discoverability of photo/audio shortcuts:** `P`, `O`, `M`, `I` only inside legend (and hide the on-screen icons' meaning at 18 px: the audio "sliders" icon is the least legible).

**To earn 9.5–10**
1. Pause menu on `Esc` incl. Controls tab (legend), Remap, Sensitivity/Invert-Y, Audio, Quality, Accessibility, Replay first flight, Restart run, Return to title with two-tap confirm.
2. **Pause the sim** whenever any modal is open (pause, hangar, legend, audio on mobile as sheet, photo already pauses). Onboarding card explains first pause: "Esc — pause & settings" for one session (and "Tap ☰ for menu" on touch).
3. Rewrite legend: Desktop column complete (`W A S D`, `Mouse / arrows`, `Space / C`, `Shift`, `X`, `H`, `L`, `M`, `P`, `I`, `O`, `?`, `Esc`); remove dev sentence; add a "Tip: double-click the view to capture the mouse" line; add a "Reset to defaults" in remap.
4. Visible labels/tooltips on all top-bar icons (custom tooltip after 400 ms hover/focus), and a real gear icon for pause/settings; mobile menu sheet with labelled rows.
5. Error handling: toast/inline status on save failure with Retry; friendly offline state; "Session expired — sign in again" already exists in code (`app.js:3542`) — surface with a button; add "Reset save" behind two-tap confirm in Settings.
6. Add haptics (`navigator.vibrate(8)`) on mobile for collect/deliver/gust (respect reduced-motion/haptics toggle).

**Acceptance checks:** Esc opens pause in ≤ 100 ms, sim frozen; every key listed in legend actually works (automated key→state table); no dev strings in player-facing DOM (`controls.js`, "in code", "remappable in code"); all top-bar buttons have `aria-label` + visible focus + tooltip; modal-open ⇒ `gameplay.stats().gustTimer` unchanged over 3 s.

---

### 4.11 Visual / narrative cohesion of UI with art direction — **4.0 / 10**
Screenshots: compare `judge4-01/02` (title) with `judge4-06` (legend), `judge4-09…12` (hangar), `judge4-23` (mobile flying), `docs/art-direction.md` (palette/shape rules: parasol/lantern/blade, warm ink `#4a332b`, three-value paint, no plastic).

**What works**
- Palette tries to match: deep sage glass (`rgba(28,48,44,.74)`), cream text `#fbf4e4`, amber eyebrow `#e8d3a3`, mint accent `#a6ecd4`, peach secondary. Rounded panels with warm 1 px strokes and soft inner highlights feel "storybook-ish" at a glance. `docs/art-direction.md` has a genuinely good rule set (lantern, parasol, blade).
- Compass, minimap and region pill are custom-drawn and sit in the world nicely; the onboarding arrow and `✦` orb motif echo the world's glow.

**What fails**
- **Typography is the default system UI stack** (`ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto…`), heavy 750 weights, tight tracking — it reads like a SaaS dashboard, not a painted storybook. No display face, no hand-lettered/editorial voice, no texture.
- **Glassmorphism + gradient pills + Material toasts** dominate every surface: 28 px radius cards, `backdrop-filter: blur(8px)`, mint→peach gradient CTA, pill toasts (`discovery-toast`, `meta-toast`). None of the art-direction's **parasol/lantern/blade primitives** or **warm ink contour** language appears in the UI; UI corners are perfect circles/radii, not scalloped/tapered.
- **Host-site chrome inside the canvas:** `ruivo.dev` brand, `All apps` back pill and glow-dot on every screen — a portfolio site framing, breaking immersion constantly.
- **Developer/ops artefacts in player view:** version string, changelog paragraph, daily seed hex, "Gouache valley experiment", "No install · Runs in your browser", code reference in legend.
- **Hangar/storefront visuals are placeholders:** 2-stop gradient bars for 6 ship skins, 3 upgrades, 4 postcards; identical teal→tan for all upgrades; postcards use raw black for unvisited. Nothing here says "painted alien valley".
- **Iconography is generic line icons** (camera, map fold, sliders, speaker) unrelated to the world; audio icon looks like a settings/filter icon; the two star glyphs (✦/✺) are typographic fallbacks, not designed emblems.
- **Narrative layer is invisible in the shell:** no field-note/journal UI, no region lore, no creature codex, no shrine/landmark registry — the world has ecology and megafauna (`fauna.js`, `structures.js`, ecosystem) but the UI never tells that story; "Postcard" is the only narrative wrapper and it's a gradient bar.
- **Modal scrims blur the whole world** (legend/hangar) instead of framing it with a painted border/paper matte — the world is the best asset and the UI hides it.

**To earn 9.5–10**
1. **Art-direct the shell as "a field journal drawn by the pilot":** pair one display face with storybook/humanist character (e.g. Fraunces, Caprasimo, or a custom hand-drawn title with the existing wordmark) + a humanist text face (e.g. Source Serif 4 or IBM Plex Sans) — self-host woff2 subsets, swap `font-family` in `:root` and the 900+ px sizes in `styles.css`; add slight paper grain texture (CSS noise data-URI or SVG turbulence at 3–5 % opacity) to panels; use warm ink (`#4a332b`) borders/accents instead of pure white-alpha strokes; scalloped/leaf-edge SVG masks for panel corners instead of 24–32 px radii.
2. **One emblem set:** lantern (carried light/lumen), parasol (shrine/bloom), blade (creature/visitor), compass rose as a painted 4-point star; custom SVG icons replacing line icons for top bar; use them in the minimap, HUD, hangar tabs, toasts.
3. **Remove portfolio chrome from the game frame** (brand, All apps) or fold into a title-screen footer "Part of ruivo.dev"; make the whole viewport the fiction.
4. **Hangar as a painted workshop:** left side a big lantern-lit ship on a plinth (live 3D or pre-rendered gouache still), cards as "paint chips / swatch jars" with illustrated thumbnails; postcards as real world captures with a painted postage-stamp corner; upgrades as little mechanical drawings (propeller, vane, rudder).
5. **Frame modals like field-journal pages:** warm paper panel on a 70 % dark scrim without blurring the world to mush; a small live viewport edge ("the valley keeps glowing behind the page"); tabs as hand-lettered index tabs.
6. **Convert the HUD into instrument panels:** compass as a brass/wood field instrument, wind chip as a little weather vane, minimap on aged paper with ink contours; keep current geometry but re-skin borders, glyphs, and typography.
7. **Narrative surface:** add a "Field Notes" tab in the hangar/pause with region lore lines + discovered landmarks/creatures illustrated by small painted emblems — using the `FIELD_NOTES` already in `app.js:3331`, fixing the broken count as part of P0.

**Acceptance checks:** no default `system-ui` on headings/body; zero raw gradient-rectangle thumbnails; all top-bar icons from one emblem set; no host-site text inside the game frame (title & play); every panel uses the journal tokens (paper, ink, scallop); a side-by-side screenshot review by an art judge rates the shell "same world as the gameplay".

---

### 4.12 Perceived production value / storefront / presentation polish — **4.5 / 10**

**What works**
- Fast start, tiny footprint; delightful smooth flight once warm; automatic quality tiers; a working photo mode that exports PNG; daily seed + ghost pace-setter + leaderboard server + cloud save + account system + changelog discipline — the *engineering* underneath is more shipped-game than the UI suggests.
- The hanging "wordmark + lantern valley" key art in `judge4-23` and the flow run `judge4-32` show the game can look like a real indie title from the right angle.

**What fails**
- **First-load impression is a web landing page** with an empty leaderboard, a Name input, a changelog, a version, a seed hex, a host-site nav, and a clipped mobile top bar. A storefront/capsule screenshot taken from the title would say "browser experiment".
- **No pause/settings** at all — the single loudest "not a finished game" signal. Players judge polish by whether Esc opens a menu.
- **Store-art / capsule / OG presentation** absent from what's served: title meta is `Lumen Drift · apps.ruivo.dev`, description mentions "glide a Kite-class scout…" but there's no `og:image`, no capsule key art, no looping title video; the preview frame behind the title is a blurred close-up.
- **Changelog-on-title and "v0.40.0"** are developer habits; players don't read patch notes before playing.
- **Trust breaks early:** a red console error on load (404), then a red uncaught exception every few seconds at the first discoveries, field notes advertised in the "New in v0.40.0" blurb but permanently 0 — the worst possible mismatch between promise and delivery.
- **Economy UX feels like a mobile F2P shop** (Hangar upsell toasts, gradient swatches, locked prices, two currencies) rather than a curated collectible album of a serene exploration game.
- **No onboarding for "why am I here" narrative** beyond "Follow the lights to the glowing shrine." Scavengers Reign hooks with mystery; Lumen Drift's title copy reads like a feature list.
- **Mobile title** is a wall of controls/leaderboard text; landscape is broken; smallest text 8 px — reviewers on phones will bounce in 5 seconds.
- **No "reduced data / lite"** or fullscreen entry prompt; no gamepad-first presentation.

**To earn 9.5–10**
1. Execute §4.1, §4.4 and §4.11 (title rebuild, pause/settings, journal-styled shell, emblem set) plus the P0 bug/deploy fixes.
2. **Presentation kit:** 1920×1080 capsule key art (painted ship + lantern shrine vista, wordmark), 30 s silent looping title video (or a deterministic entry camera that renders the same shot), `og:image`/`twitter:card`, themed favicon + PWA manifest + theme-color `#2f5955` already present, an in-game "Share this flight" that exports the PNG plus a stamped postcard frame.
3. **Title screen as a storefront:** wordmark, one line of mystery ("The valley wakes when the shrines are lit."), Play, and a quiet footer `Daily · Photo · About`; no numbers, no seed, no changelog, no host nav.
4. **First-run feedback loop:** after the first shrine lit, show a single tasteful "Field note added" card with the lore line; after 3 shrines, the Bloom Run payoff. Make the narrative systems visible before asking the player to read anything.
5. **Settings/pause parity with shipped indies** (see §4.4), plus "Reset progress", "Replay intro", and persistent fullscreen toggle.
6. **Polish audit before every deploy:** automated screenshot diff at 1440×900 + 390×844, pageerror gate, copy lint (forbid "in code", "seed", "experiment", "v0." on non-About surfaces), layout audit (no clipped rects), and a 5-person first-minute playtest.

**Acceptance checks:** title screenshot contains only wordmark + ≤ 2 lines + CTA + optional quiet footer; `og:image` 1200×630 served; title/pause/hangar all reachable without keyboard-only knowledge; clean console on cold load and 3-min play; field notes increment; mobile title & gameplay have zero clipped elements; an external reviewer asked "is this a finished indie game?" answers yes without caveats about "browser demo".

---

## 5. Implementation plan (P0 → P1 → P2) with files, functions and measurable checks

### P0 — ship-blockers (do first, same day)
| ID | Change | Files / functions | Measurable acceptance |
|---|---|---|---|
| P0-1 | **Redeploy `collectFragment` fix + live smoke gate.** Verify live `meta.js` matches the branch; add `scripts/release-smoke.mjs` running against the deployed URL: load → start → 25 s flight with discovery → assert 0 pageerror, 0 console error, field-note toast seen, hangar field-notes > 0; compare deployed file hashes to tag. | `apps/lumen-drift/meta.js` (DOM return ~1085-1108, local fix at 1100), `app.js:4392-4398`, new `scripts/release-smoke.mjs`, `scripts/backlog`/CI | Live: 0 `pageerror` for 180 s scripted flight with ≥ 3 discoveries; hangar shows "N field notes" = discoveries and persists after reload; CI fails on any `pageerror`/console error |
| P0-2 | **Startup warm-up + scaler grace.** Precompile shaders behind a painted veil (`LoadingVeil` ≤ 700 ms), then lift veil on a frame ≤ 33 ms. In `animate()` (`app.js:4491-4545`) ignore first 2 s / first 3 long frames; require 2 consecutive slow windows before `degradePerformance`; recover `qualityScale` by +0.15 after 3 stable windows. | `app.js` renderer init, `animate()`, `degradePerformance()` 4188-4201, `applySize()` 4086-4103, `post.js`, `styles.css` (veil) | Cold load: no frame gap > 100 ms after veil; long task ≤ 80 ms hidden behind veil; `qualityScale ≥ 0.95` by t+4 s and stays; 60 s flight p95 ≤ 17 ms |
| P0-3 | **Pause & Settings menu on Esc** (freeze sim via photo-style gate; tabs: Resume/Settings/Controls/Photo/Hangar/Restart/Quit). Settings: sensitivity, invert-Y, master/music/SFX/ambience, quality tier, reduce motion/flashes, shake 0-100, HUD scale. | new `apps/lumen-drift/menu.js` or extend `meta.js`/`app.js` `onKeyDown`; `controls.js` for sensitivity/invert; `performance.js` `QUALITY_PRESETS` + `applySize`; `index.html` + `styles.css` | Esc opens in ≤ 100 ms, sim values frozen over 3 s; all settings persist across reload; keyboard & touch reachable |
| P0-4 | **Mobile top bar + popover layout** (responsive cluster / sheet, fixed-position popovers, hide host nav in-game). | `index.html` topbar, `styles.css` `.topbar`/`.top-actions`/`.audio-panel`/`@media (max-width:600px)`/new landscape rules, `app.js` setAudioPanel | Layout audit passes 320/360/390/430/844×390: all rects inside viewport, 0 rect intersections; audio panel inside viewport at all widths |
| P0-5 | **Onboarding quiet zone & deterministic trail** (suppress postcard/upsell toasts until first delivery + 45 s; welcome orbs follow predicted ship height or homing within 3.5 u for 10 s; slow initial auto-climb). | `app.js` `initOrbs()` 2257-2274 & `visitRegion` call ~4360; `meta.js` `visitRegion`/`checkAffordable` toast gating; `gameplay.js` | Scripted 60 fps W-only run: score ≥ 3 by t+4 s, shrine lit ≤ 15 s; 15 fps same; zero "Postcard"/"Hangar" toasts before delivery |

### P1 — high-impact polish (next 1–2 days)
| ID | Change | Files / functions | Measurable acceptance |
|---|---|---|---|
| P1-1 | **Title screen rebuild** (full-bleed living vista, ≤ 4 above-fold elements, Daily/About drawers, pointer-aware CTA, no dev copy/host nav). | `index.html` `#intro`, `styles.css` `.overlay/.panel/#intro-title/.daily-board/.fine`, `app.js` intro/idle camera, `onboarding.js` intro strip (`createOnboarding` ~307-321), `version.js` | At 1440×900 & 390×844 & 844×390: CTA in viewport, banned strings absent, panel ≤ 4 text elements; title DOM height ≤ 60 % vh on mobile |
| P1-2 | **Hangar v2** (ship turntable/preview per skin, per-upgrade icons + pip meter, real postcard stills, unified Lumen emblem, Account/Save in drawer, fix cosmetic-vs-upgrade copy, no inner scroll, "Field notes" tab). | `meta.js` `ITEMS` 130-180, `render()` 960+, copy 782, `styles.css` `.hangar*` 2240-2650; `app.js` account/cloud block 3416-3660; `photo.js` `capture()` reuse for postcards | No `<div>` gradient swatches; each item has an image/canvas or icon; banner/tab copy consistent; no "Save data"/"Sign in" outside drawer; first tab no scroll at 1440×900 & 390×844 |
| P1-3 | **HUD hierarchy + toast queue + mobile guidance** (currency labels, distinct glyphs, single toast lane/queue, type floor, mobile region pill + beacon row, stats overlay move). | `index.html` topbar/`#score-chip`/`#light-hud`; `app.js` `showToast` consumers, `meta.js` `showToast`, `styles.css` HUD blocks, `minimap.js` | ≤ 1 toast visible at once; visible HUD text ≥ 11 px; `aria-label` on both counters; mobile region pill non-truncated; beacon row visible at 390 |
| P1-4 | **Accessibility pass** (JS reduced-motion/flash, modal focus helper + `inert`, fix `O` focus bug, live regions, 44 px targets, HUD contrast tokens, caption toasts). | `app.js` `animate`/`onKeyDown`, `controls.js` `toggleLegend`, `meta.js` `setOpen`/key handler, `photo.js` key handler, `styles.css` tokens/glass/focus, `onboarding.js` card `role=status` | Reduced-motion DOM: no 3D shake/FOV kick/sway; focus trap 20 tabs stays inside each dialog; `O` opens everywhere; contrast ≥ 4.5:1 sampled on bright frames; targets ≥ 44 px |
| P1-5 | **Bug sweep**: 404 save → 200/204; ghost-vs-"no pilots" rule; photo ghost text; hangar overflow; `O` bug; `getState()` debug zeros; PWA manifest/OG tags. | `online.js`, `app.js` ghost/leaderboard section, `photo.js`, `meta.js` render, `index.html` head | Release smoke extended: no 404 console error on fresh profile; daily board never shows both "No pilots yet today" and a pilot; photo screenshot shows no ghost text |

### P2 — release polish & presentation (this week)
| ID | Change | Files / functions | Measurable acceptance |
|---|---|---|---|
| P2-1 | **Journal visual language** (display + text fonts, paper grain, ink/scallop panels, emblem icon set, modal framing, HUD instrument re-skin). | `styles.css` tokens + panels + HUD, `index.html` inline SVG sprites, new font woff2 under `apps/lumen-drift/` | No `system-ui` on headings; all icons from emblem set; screenshot review by art judge = cohesive with world |
| P2-2 | **Real-device mobile performance + memory matrix**, quality selector surfaced, remove mobile backdrop blur, lazy hangar DOM, pause render under modals/hidden. | `docs/mobile-performance.md`, `performance.js`, `styles.css`, `app.js` visibility change | Documented results for mid Android + iPhone; mobile steady p95 ≤ 20 ms; heap ±10 % over 15 min; modals ≥ 40 fps first frames |
| P2-3 | **Presentation kit**: capsule art 1920×1080, `og:image` 1200×630, title loop video or deterministic title fly-by, favicon/PWA icons, "Share flight" postcard export. | `apps/lumen-drift/favicon.svg`, `index.html` meta/OG, `photo.js`, new `apps/lumen-drift/assets/` | OG validator passes; title shows living vista; share exports stamped postcard |
| P2-4 | **Narrative surfacing**: Field Notes tab/registry with region lore + discovered landmarks/creatures, first-delivery "field note added" card, Bloom Run payoff screen. | `app.js` `FIELD_NOTES` 3331-3345, `meta.js` hangar tabs, `onboarding.js` | After 3 discoveries: field-notes UI lists 3 entries with lore lines; no raw ids |
| P2-5 | **QA automation**: Playwright layout audit (6 viewports, rects within viewport, overlaps), copy lint, screenshot baselines, lighthouse/OG check, keyboard-only playthrough script. | `scripts/` new `layout-audit.mjs`, `copy-lint.mjs`, extend `release-smoke.mjs` | CI green on all checks; runs on each deploy |

---

## 6. Evidence appendix — what was actually tested

**Desktop (1440×900 @dpr1, Chromium 159 headless + ANGLE Metal M1):** cold load & 20 s intro stats sampling; intro metrics/DOM/focus tab order (14 tabs captured: `brand → photo → map → help → sound → audio → hangar → back → start → daily-name → share → onboarding → …`); start → fly W 22 s → shrine lit → Bloom Run; debug run inspecting orbs/ship (`?debug=1`); `?stats=1`; `?stats=1&debug=1`; legend, audio, photo (Save PNG download verified), hangar tabs (skins/trails/postcards/upgrades, locked click toast), map hide/show, Esc-in-play, Esc-close focus return; keyboard slider test; reload persistence; localStorage dump; network `/api/*` trace; CPU profile; longtask/rAF sampling; hangar focus order (Tab escapes modal); hidden-focusable audit; playing-text size census.
**Mobile (390×844 @dpr3, isMobile, hasTouch, mid tier):** intro metrics, start, 14 s stats samples, 300-frame rAF, CDP touch drag on stick (knob `translate(0,-40px)`), hangar, tabs, audio, photo, Esc; geometry audit of top bar/minimap/stick/buttons.
**Viewports:** 360×640, 320×568, 768×1024, 1024×768, 844×390 landscape — intro, play, audio, hangar geometry + screenshots.
**Query params exercised:** `?stats=1`, `?debug=1`, `?stats=1&debug=1` on the live build (params `?day=`, `?cycle=off`, `?weather=` were not exercised in this pass; they are read in `app.js:75,173` for quality/day cycle and in `weather.js` — out of scope for this UX/tech brief but noted for the art judges).

**Note on the checkout vs live:** the deployed `meta.js`/`app.js` hashes differ from the working tree; the `collectFragment` wrapper is present locally (`meta.js:1100-1107`) and absent from the live file served by `https://apps.ruivo.dev/lumen-drift/meta.js`. All bug evidence above is from the live build; the conclusion is "fix exists, deploy is stale".

**Screenshots index** (all under `docs/judging/lumen-drift/`):
- Intro/title: `judge4-01-intro-desktop.png`, `judge4-02-intro-desktop.png`, `judge4-20-mobile-intro.png`, `judge4-35-reload-intro.png`, `judge4-vp-320x568-intro.png`, `judge4-vp-360x640-intro.png`, `judge4-vp-844x390-land-intro.png`
- Gameplay / onboarding: `judge4-03-gameplay-start.png`, `judge4-04-gameplay-flight.png`, `judge4-05-gameplay-idle.png`, `judge4-16-onboard-t0.png` … `judge4-19-onboard-3s.png`, `judge4-28-flow-t0.png` … `judge4-33-flow-t20.png`, `judge4-23-mobile-flying.png`, `judge4-36-reload-started.png`
- Panels: `judge4-06-controls-legend.png`, `judge4-07-audio-panel.png`, `judge4-08-photo-mode.png`, `judge4-09-hangar-skins.png` … `judge4-14-hangar-locked-click.png`, `judge4-15-map-hidden.png`, `judge4-34-flow-hangar-after.png`
- Mobile: `judge4-22-mobile-gameplay-start.png`, `judge4-24-mobile-hangar.png`, `judge4-25-mobile-hangar-trails.png`, `judge4-26-mobile-audio.png`, `judge4-27-mobile-photo.png`
- Viewport audit: `judge4-vp-{320x568,360x640,768x1024,1024x768,844x390-land}-{intro,play,audio,hangar}.png`

**Reviewer caveat:** performance figures are from an Apple M1 headless Chromium with hardware ANGLE Metal — a best case, not a mid-range phone or low-end laptop. The project's own target is a 4 GB Android-class phone at 390×844, which should be validated on real hardware before claiming the 60 fps budget (P2-2).
