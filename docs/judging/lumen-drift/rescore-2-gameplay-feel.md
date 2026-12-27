# Lumen Drift — Judge 2 RE-SCORE (v0.41.0): gameplay, game feel, controls, flight, loop, progression

**Report path:** `docs/judging/lumen-drift/docs/judging/lumen-drift/rescore-2-gameplay-feel.md`
**Original report:** `docs/judging/lumen-drift/judge-2-gameplay-feel.md` (v0.40.0, overall 3.6)
**Live build:** `https://apps.ruivo.dev/lumen-drift/?v=041&cb=<timestamp>&debug=1` — verified `v0.41.0`
**Viewports:** 1440×900 desktop, 390×844 mobile emulation (coarse pointer / touch)
**Evidence:** fresh journey reset through `gameplay.resetProgress()` + removed onboarding flag before reload; real key events held via the real control listeners; natural first delivery; subsequent chapter beacons tested with debug `teleport()` + `gameplay.addLight(3)` as explicitly marked. Gamepad not hardware-tested; pointer lock not re-tested; a full natural three-shrine chapter run was not completed inside the timebox.
**Screenshots:** `docs/judging/lumen-drift/rescore/rescore2-*.png` (all viewed before citing).

---

## 1. Before → after score table

| # | Area | Before (v0.40) | After (v0.41) | One-line evidence for the new score |
|---|---|---:|---:|---|
| 1 | Controls & input responsiveness (desktop) | 6.5 | **8.0** | Level-flight trim now holds altitude exactly (`y=11.00` for 3s zero input); Space/C trim, pause settings add look sensitivity, invert-Y, shake; wall strafe still hard-stops at corridor limit. |
| 2 | Controls / mobile / gamepad | 5.0 | **7.5** | 390×844 now has zero overflow, top chips fit, touch hint moved to y≈569 above controls, no HUD/button overlap, controls 54–66px; gamepad still not hardware-tested, no rebind, persistent hint remains. |
| 3 | Flight model & camera feel | 4.5 | **7.5** | Idle drift 0.0u/3s, boost holds `y=11.00` while accelerating to 36.8 u/s in 2s, FOV 72→80.7 tied to speed, no ceiling slam; strafe 2.5s still pins against a hard wall and drops speed 9.6→1.7. |
| 4 | Core gameplay loop | 2.0 | **7.0** | 16/16 orbs reachable, 4 lights collected in 5s after a 4.8s wait, first beacon exists and delivers, 2/3 → 3/3 completed a chapter (`×1`, +12 lumen, `chapters=1`); but full chapter is only ~3 shrines / ~450u apart and still thin. |
| 5 | Objective clarity & moment-to-moment motivation | 3.0 | **6.5** | Onboarding and light HUD now agree (135u/134u, 90u/92u) and track a real active shrine; minimap still disagrees (Waypoint 91u vs shrine 135u), top `CARRIED` shows 17 after payout with 0 physically carried, duplicate carry/season HUDs remain. |
| 6 | Risk/reward & tension (storm, carry) | 3.5 | **6.5** | Storm now brings real rain/weather and HUD warning organically (boost frame: rain, `GUST IN 6S`), carry mass slows speed/turn (1.2%/light speed, 1%/light turn) and gust scatter/recoverable lights/audio exist; carrying 3–4 lights changes handling only ~4%, so greed is still barely felt. |
| 7 | Collection / delivery feedback & juice | 5.0 | **7.5** | Hull is readable with no white blowout or ghost block; dense painted world, chain lights, field notes, chapter-bloom beat, rain and fauna make collection/delivery feel authored; delivery still fires as a proximity flyby, `17 CARRIED` payout bug and double HUD dilute it. |
| 8 | Progression & unlocks | 4.0 | **8.0** | Hangar is now “Field Locker”: illustrated ship cards, explicit `Unlock · 12/20/…` buttons, corrected copy (“Skins… cosmetic. Flight upgrades tune the scout”), working `1 chapter bloomed` and 10 field notes; cosmetics are still one silhouette recoloured. |
| 9 | Pacing & session shape | 3.0 | **6.5** | First minute now succeeds even after waiting 4.8s (4 lights + delivery by 18.7s); but a chapter completes in ~3 shrines 240–250u apart (~30–45s at cruise, ~20s boosted), so the 2–4 minute chapter shape still isn’t there and boost still crosses regions fast. |
| 10 | Content variety & replayability | 3.5 | **7.0** | Huge visual/ecological variety now (sky rays, birds, grazing megafauna, distinct biomes, rain, field notes, daily world, illustrated skins); gameplay verbs remain collect/deliver/storm — no creature interaction, no objective modifiers observed. |
| 11 | Challenge / balance | 2.5 | **6.5** | Lights are plentiful and collectible, altitude is controllable, chapters pay out, storm/carry trade-off exists; still no fail state, delivery is automatic, hard wall stalls strafing, and carry slowdown is too weak to force decisions at 3–4 lights. |
| 12 | Bugs / friction discovered | 2.0 | **6.5** | All four hard loop blockers are fixed; new/remaining friction: false `17 CARRIED`, minimap waypoint mismatch, hard corridor stop, noisy duplicate HUD, stray `Mesa discovered · season bloom` toast during onboarding. No new crash or freeze observed. |
| | **Overall gameplay & feel** | **3.6** | **7.1** | Big, real turnaround: the game is now playable, legible and often beautiful, with a working first chapter. It is not yet a 9.5–10 because the loop is still short/shallow, HUD truth is inconsistent in two places, and carrying/storm decisions are under-tuned. |

---

## 2. Overall

**Before 3.6 / 10 → After 7.1 / 10 (+3.5).**

This is a genuine turnaround, not a score for effort. In v0.40 I could not complete a chapter, could not reliably collect a light after the tutorial, was lifted to the ceiling with no input, and was guided to a shrine that did not exist. In v0.41:

- **Lights:** 16/16 active orbs lie inside the playable corridor (`collection.js` chain placement; verified in fresh state). Holding W after a 4.8-second wait collected 3 trail lights plus 1 extra within 5s (`score=4` at z≈-123).
- **Flight:** After a Hover stop at `y=11.00`, six 0.5s samples over 3s kept `y=11.00`, `trimeY=11`, `vy=0.00`. W+Shift for 2s held `y=11.00` for every sample while speed went 0→11.7→23.6→33.8→36.8 and FOV 72→74.8→78.6→80.7.
- **Chapters:** Real first delivery at the first active shrine (`beacon:-1`, z≈-160) set 1/3 and triggered onboarding's “First shrine lit ✦”. Moving to active `beacon:-2` and delivering showed **2/3**; delivering to active `beacon:-3` produced **Chapter bloomed**, `×1`, `chapters=1`, and +12 lumen (103→118 plus new field-note awards).
- **Presentation & UX:** Intro, valley, weather, hangar and pause are transformed. The title screen now looks like a painted alien valley rather than a UI card over a muddy canyon (`rescore2-intro.png`). The hangar is fully illustrated with per-card Unlock buttons (`rescore2-hangar.png`). Pause is a real options sheet with sensitivity, invert-Y, shake, quality, reduce motion, soften flashes and sound (`rescore2-pause.png`).

It is now a **7/10 game** in this specialty: a good-looking, functional arcade flight-collect-deliver toy with a working one-chapter loop, but not yet a 9.5–10 because chapters are over almost as soon as they begin, there is little mechanical variety or mastery pressure, the storm/carry trade-off only bites at high carry counts, and the HUD still contradicts itself in two places.

---

## 3. What genuinely improved (with evidence)

### 3.1 The P0 loop blockers are fixed

| Original P0 | v0.41 evidence |
|---|---|
| Ghost first beacon / no shrine at guide target | Fresh run: guide reads “Fly to the glowing shrine 135 u” while a real active shrine exists at the valley bend; holding W delivered at z≈-195 and showed “First shrine lit ✦ · Bloom Run · wake 3 shrines”. No jump to 250u; no missing shrine. `rescore2-onboard-shrine.png`, `rescore2-after-deliver.png`. |
| Missing beacons make chapters impossible | Active sequence `beacon:-1` → `-2` → `-3` progressed 1/3 → 2/3 → **Chapter bloomed**: HUD `×1`, next chapter `0/3`, `meta.chapters:1`, `meta.lumen 103→118`, toast `Chapter bloomed · +12 lights · next chapter ahead`. `rescore2-quest-2of3.png`, `rescore2-chapter-payout.png`. Source: `gameplay.js` `buildChapterGroups` groups active beacons in threes; `structures.js` protects beacons from de-overlap. |
| Unreachable light supply | Fresh audit: **16/16** active orbs inside `corridorHalf`; 4 collected in first 5s of throttle after a 4.8s idle wait. `collection.js` lantern-strand placement; `rescore2-onboard-collect.png`, `rescore2-onboard-shrine.png`. |
| Uncommanded climb / ceiling slam | Idle 3s: `y=11.00` at every sample; boost 2s at `y=11.00` every sample; FOV tracks airspeed; trimY holds level. No ceiling hit in normal level flight. |
| Onboarding only works if you mash W immediately | Waited 4.8s after pressing “Begin flight”: state was still `stage:"collect"`, `carried:0`, `y:6.68`, speed 0.3; then W collected 1 at 0.5s, 2 at 1.0s, 3 at 1.5s, 4 at 5.0s. `rescore2-onboard-wait.png`. |

### 3.2 Flight & controls feel intentional

- Hover H now gives a true stop and hold: after boost at ~37 u/s, H reduced speed to 1.7 u/s within 0.5s while altitude remained `y=11.00`.
- Boost is smoother and honest: camera/FOV ramp with speed (72→80.7), not with wind at a fixed speed.
- Strafe wall behaviour no longer forces a 57° auto-yaw; yaw stays 0° and a `corridorPush` signal (0.23) now exists. However see remaining gap #4: it still hard-stops.
- Pause is a complete, accessible settings surface (`rescore2-pause.png`): Resume, Photo, Hangar, Controls, minimap toggle, Replay first flight, Restart run, Quit to title, Look sensitivity ×1.00, Invert look Y, Screen shake 100%, Render quality Auto/Low/Mid/High, Reduce motion, Soften flashes, Master/Ambience/Effects.

### 3.3 It now looks and sounds like a place worth flying through

- Intro (`rescore2-intro.png`): layered painted slopes, giant quadruped, flock in the sky, blue river, cloud bank. No older muddy V-canyon look.
- Gameplay (`rescore2-onboard-collect.png`, `rescore2-onboard-shrine.png`, `rescore2-chapter-payout.png`): readable ship, giant sky creature, towering trunk-like structures, reeds/moss/pads, dense ground cover, light beam marking the shrine, field-note toast.
- Weather is live in normal play: `rescore2-boost-rain.png` shows rain, clouded sky, `GUST IN 6S` bar and storm countdown while flying Autumn Grove — not just a HUD tint.
- Chapter payout (`rescore2-chapter-payout.png`): `×1`, `Chapter bloomed` feedback, field-note toast, next region and 0/3, 118 lumen. This is the first time the Bloom Run feels like it completes.

### 3.4 Hangar & mobile are no longer rough

- Hangar (`rescore2-hangar.png`): every ship has a different painted card (Kite Classic, Ember Moth, Tide Glass, Sun Heron, Night Orchid, Prism Drift), a LOCKED/EQUIPPED state, explicit `Unlock · N` buttons, and real stats: `1 chapter bloomed · 4 regions visited · 3075 units flown · 10 field notes`. Copy is honest: “Skins, trails and postcards are cosmetic. Flight upgrades tune the scout. Everything is earnable by flying.”
- Mobile 390×844 (`rescore2-mobile-play.png`): top bar fits `0 CARRIED`, `129 LUMEN`, menu; quest card and minimap don’t collide; the long touch hint sits at y≈569, clear of the stick (16,696), Hover (306,696), Brake (250,762), Boost (310,760); zero horizontal overflow. This is playable on a phone now.

### 3.5 Carry & storm systems are wired

- `FLIGHT.carrySlow = 0.012` per light (cap 14%), `FLIGHT.carryTurn = 0.01` (cap 10%) — carrying now has a mechanical cost in `app.js`.
- Gust events trigger storm weather, camera shake, scatter sparks, recoverable lights and audio (`app.js` around 4387–4405); HUD shows `SHELTERED` near a shrine (visible in `rescore2-chapter-payout.png`).
- The storm arrives after the first delivery with working countdown and visible rain (`rescore2-boost-rain.png`).

---

## 4. Biggest remaining gaps to 9.5–10 (priority order, concrete fixes)

### Gap 1 — The chapter is still a 30–45 second snack, not a 2–4 minute arc (P1, P0-level for “fun for 10+ minutes”)

**Evidence.** Deliveries: first active shrine z≈-160 (natural run at 18.7s with 4.8s idle), second at z≈-428, third at z≈-610 — roughly 450u of travel, about 25–35s at base speed, ~15–20s boosted. Regions changed at z≈-228 already (after first delivery), so one chapter is already spilling into another biome. Storm enters at first delivery with a 26s first cycle; the chapter ends before the storm has finished one real pressure beat. In `rescore2-chapter-payout.png`, the HUD has barely shown `×1` before it is `0/3` for the next chapter.

**Concrete fix.**
- Make each chapter 3–4 active shrines spread 500–700u apart across 2–3 beats, or keep 3 shrines but place them 350–450u apart with one environmental gate between each (e.g., a lift-only updraft plateau, a storm-locked bridge, a daylight/nightfall requirement).
- Tie the storm cycle to chapter progress: first gust lands ~35–45s after first delivery, second ~25s later; do not let the player outrun a gust by holding Shift. Give chapter 1 three explicit beats: collect (0:00–0:45), first pressure + deliver (0:45–2:00), second/third pressure + bloom (2:00–3:30).
- Gate region changes by chapter completion in guided play (free flight can still ignore gates).
- Acceptance: a clean first-chapter run is 2–4 min; 10-minute session delivers 2–3 chapters; no chapter ends before the first gust warning has been experienced at least once (or its par time is <60s deliberately labeled as “sprint”).

### Gap 2 — HUD still contradicts itself, and the new label creates a false carry state (P1)

**Evidence.**
- At z≈-46 (`rescore2-onboard-collect.png`): onboarding **135 u**, bottom light HUD **shrine 134** (good), minimap **Waypoint 91 u** (wrong target or wrong math). At z≈-123 (`rescore2-onboard-shrine.png`): onboarding **90 u**, bottom **shrine 92**, minimap has no waypoint row. The three sources still do not share one target/audience.
- After chapter payout (`rescore2-chapter-payout.png`, `rescore2-pause.png`): top HUD reads **17 CARRIED**, light HUD is absent, `gameplay.stats().carried = 0`, `delivered = 7`; pause overlay also repeats `CARRIED 17 · LUMEN 129`. `app.js` adds payout lights to the legacy `score` variable (`score += ev.lights`) which the new top bar labels `CARRIED`. This actively lies about carried lights and will mislead storm/carry decisions.
- Duplicate status: top `3 CARRIED` and bottom `✦ 3 ×1.3 ◇◇◇◇◇ shrine 92`; onboarding `◆◆` pips vs bottom `◇◇◇◇◇` season pips; top `1 SEEN` has no explanation; onboarding “deliver them” appears at 2 carried while 3 are shown. A `Mesa discovered · season bloom` toast fired during the onboarding run before any delivery, conflating landmark discovery with chapter bloom.

**Concrete fix.**
- Make `gameplay.stats().carried` the only source for a `CARRIED` label; either rename the top chip to `LIGHTS`/`SCORE` and show delivered total, or remove the `score += ev.lights` carry confusion and show payout as a separate run-score `+12` banner. Never label payout lights as carried.
- Have the minimap read `quest.target` (same object as onboarding/light HUD) and print the same rounded distance/bearing; remove or rename minimap `Waypoint` when it points at a landmark.
- Merge bottom light HUD into the top run strip or make it the only carry display; keep season pips only in the Bloom Run card. Limit visible HUD to: carried count, lumen wallet, region, objective + distance, storm timer, combo. Put `SEEN` in the pause/field-notes panel unless it has a mechanic.
- Change landmark discovery toast to “Mesa found · field note +2” and reserve “season bloom” for chapter bloom/payout.
- Acceptance: one target state drives onboarding, minimap, light HUD and compass — distances agree within 1u; after payout with 0 carried the top count reads 0 or the chip is renamed and shows the right number; a screenshot audit finds no duplicate “carried” counter.

### Gap 3 — Carry weight and storm risk are implemented but too weak to create decisions (P1)

**Evidence.** At 3–4 carried lights, speed drop is `1-0.036..0.048` = 3.6–4.8% and turn drop 3–4%: imperceptible. Chapters complete before the first storm cycle pays off; `rescore2-boost-rain.png` shows the storm arriving while already in Autumn Grove after payout, not during the decision to deliver. The HUD reported `17 CARRIED` after payout, so even the game's own display can't be trusted to reason about carry risk. No gust-loss event was witnessed in this pass (only code/weather state); the previous round's 0.17→0.31→0.62 dim is now paired with rain, but scatter/shelter readability in real play remains unverified.

**Concrete fix.**
- Retune carry mass: `carrySlow` ≈ 0.03/light (cap ~30% at 10 lights), `carryTurn` ≈ 0.022/light, plus vertical lift penalty above 5 lights; make it visible with a hull glow mass + a speed/turn readout in the pause card while carrying.
- Add explicit greed math on the Bloom Run card: “Carry 5: speed −15%, payout ×1.2” or a tariff ring near the shrine; make arriving 1s before a gust materially better than waiting.
- Make gust the centerpiece of a chapter: 7s warning with sky darkening, wind streak, audio; gust is a 1.2s force that shoves the ship, visibly rips N lights into a recoverable arc ahead, and has a clear “Sheltered at shrine” ring/zone on the ground, not just a HUD suffix.
- Acceptance: 10/10 first-time players can state what the gust does and when; carrying 8 lights reduces top speed/turn by ~20–25% and is noticeable in a 2s flight test; in a 10-min run the player chooses to deliver early or shelter at least twice because of the storm.

### Gap 4 — Corridor wall handling still acts like a hidden rail (P1)

**Evidence.** Strafe D test at z=-250, y=11: `off` goes 0.76→2.99→6.49→10.92→11.88 in 2s; at 2.5s speed drops from 9.6 to 1.7 u/s, x pins at 12.92 (`limit=11.88`, x is center+limit+~1), and holding D for 4s keeps speed ~1.1–1.3 u/s. `corridorPush` = 0.21–0.23 (new signal) and auto-yaw is gone, which is better, but there is no visible wall collision, no sliding along the boundary, and the player stalls if they hold strafe. Looking at the improved painted valley, walls read as flyable slopes, so an invisible stop is more jarring than before.

**Concrete fix.**
- Convert lateral clamp into a soft bank/slide: preserve the tangential component of horizontal velocity along the corridor tangent, bleed only the normal component, add roll/bank + wind-spray particles + a short “updraft wall” audio cue; show a thin edge shimmer if needed.
- Alternatively widen the corridor to the visual slope base and use terrain height cushion to let players climb the lower banks.
- Acceptance: holding D at the wall still yields tangential forward motion when W is held or at least no sudden speed floor; bank/particles trigger within 0.2s; ship never sits at 1 u/s pinned for 2s with input held.

### Gap 5 — Delivery is still a proximity aura, not a felt docking act (P1)

**Evidence.** The natural run delivered at z≈-195 after holding W; the shrine/HUD card changed and onboarding switched to “First shrine lit”, but from the screenshot `rescore2-after-deliver.png` the player is near the bend, not visibly docked at a shrine. `gameplay.js` still uses `DELIVER_RADIUS` around the beacon; after first shrine, moving to beacon locations with teleport triggers delivery immediately. Compare `rescore2-chapter-payout.png`, where the beacon structure is behind/left of the camera and payout fires anyway. It works, but it doesn't *feel* like giving light to a shrine.

**Concrete fix.**
- Add a visible approach beat: a glowing ring/beam cone at the shrine with radius ~18u; entering it starts a 0.8s docking pull (camera nudges, carried fireflies stream into the beacon, HUD pips count up), then payout. If you fly past at >6u altitude, the ring tugs softly rather than hard-blocking.
- Add directional cue to the off-screen shrine when within 60u; play beacon hum rising with proximity.
- Acceptance: a delivery frame shows the ship, shrine and light stream in the same shot; delivery timing aligns with visible beam contact; no delivery fires while shrine is off-screen behind the camera.

### Gap 6 — Content is visually varied but mechanically one-note (P1)

**Evidence.** The world now has sky rays, birds, megafauna, varied flora/structures, rain and field notes (`rescore2-intro.png`, `rescore2-onboard-collect.png`, `rescore2-chapter-payout.png`, `rescore2-boost-rain.png`), but the only verbs are still: hold throttle, touch lights, touch shrine, wait for storm. Creatures are set dressing; no creature reacted to the ship in observed frames. Field notes are awarded by proximity/discovery (+2), not by observation or interaction. Replaying produces the same three-shrine chapter with the same orb-shrine logic.

**Concrete fix.**
- One creature mechanic per region: sky-ray wakes lift you and carry a bonus light; spore blooms conceal/reveal clusters; a migrating herd opens a wind corridor. Make at least one creature observable from a distance and interactable by flying alongside it.
- Add chapter modifiers seeded per run/day (“Low mist”, “Gust first”, “Long night”) and weekly/day contracts (“deliver 5 lights before the second gust”), shown on the Bloom Run card before first input.
- Acceptance: each region has one unique interaction visible in a 5-min play; 3 runs produce ≥2 modifiers; field-note entries include a thumbnail/lore line tied to the encounter.

### Gap 7 — Progression is polished but still shallow (P1/P2)

**Evidence.** Hangar is excellent now (`rescore2-hangar.png`): illustrated, explicit buttons, honest copy, working chapter counter. But the six ship skins are the same silhouette in six colourways; all upgrades remain 3 linear levels; field notes are only a count in a stats line; no visible unlock tree, no postcard art shown in this pass, no end-of-chapter summary screen. Pause shows `129 lumen` while hangar showed `129` and stats line `139 earned`, which is fine but unexplained.

**Concrete fix.**
- Give each skin one silhouette accent (wing shape, tail/fin, beacon ornament) plus recolour; add an illustrated trail/skin preview in the hangar; add an end-of-run summary card (lights, chapters, field notes, lumen earned, next unlock).
- Surface field-note entries as a small illustrated codex discoverable from pause; tie one non-cosmetic flight module to chapter 2 (e.g., wind-ride ability) so progression changes play, not only numbers.
- Acceptance: any two skins differ in silhouette as well as colour; end-of-run summary appears on quit/after chapter; a new player can name their next unlock and how far away it is from the intro/pause.

### Gap 8 — Mobile/gamepad still need real-device validation and landscape care (P1/P2)

**Evidence.** 390×844 portrait now fits (`rescore2-mobile-play.png`): hint is above controls, buttons are clear, no overflow. The hint is still a persistent pill ("Left stick fly · right side look · Boost / Brake / Hover") floating over the lower third after start; onboarding/getting-started card was hidden (stored) so first-run touch onboarding wasn't re-captured. Landscape 844×390 not tested this round; gamepad not hardware-tested; no rebinding UI; pause controls has sensitivity/invert but no look deadzone.

**Concrete fix.**
- Auto-dismiss the touch hint after first use or 6s; keep onboarding card and quest card from stacking at top-left (they were both visible as boxes in the DOM even when onboarding had zero opacity); test 844×390 and 320×568; run a hardware gamepad pass with glyph hints, deadzone calibration and pause sensitivity.
- Acceptance: hint fades after first touch; 844×390 shows all controls + minimap + objective without overlap; gamepad plays a full chapter on real hardware.

---

## 5. Status of original P0s

| Original P0 (v0.40) | Status in v0.41 | Evidence |
|---|---|---|
| Ghost first beacon / guide target doesn’t exist | **FIXED** | First guide target is an active, real shrine; natural delivery at `beacon:-1` lit the first shrine, onboarding “First shrine lit ✦”. Beacons now protected from de-overlap (`structures.js` comments) and guide uses placed/registered beacons. |
| Missing beacons / uncompletable chapters | **FIXED** | Active `beacon:-1 → -2 → -3` produced 1/3 → 2/3 → **Chapter bloomed** (`×1`, `chapters=1`, +12 lumen). Chapters are built from active beacons in threes (`gameplay.js` `buildChapterGroups`). Note: only the first three active beacons were exercised; full-route ordering was not re-scanned exhaustively inside the timebox. |
| Unreachable light supply | **FIXED** | 16/16 active orbs inside corridor on fresh state; 4 collected in first 5s after idle wait; `collection.js` strand placement. |
| Uncommanded wind lift / ceiling slam | **FIXED** | 3s idle holds `y=11.00` exactly; 2s boost holds `y=11.00` while speed reaches 36.8 u/s; FOV 72→80.7 follows speed. |
| Onboarding fails if the player waits before pressing W | **FIXED** | 4.8s idle at start then W collected 3 trail lights + 1 extra by 5s. |
| One unified objective target / no conflicting distances | **PARTIALLY FIXED / ONE REGRESSION** | Onboarding and light HUD now agree (135/134, 90/92) and track a real target. **Still broken:** minimap Waypoint disagreed (91u vs 135u) at z≈-46; top HUD `CARRIED` falsely shows **17** after chapter payout while physical carried=0 (`app.js` adds payout to legacy `score`; `rescore2-chapter-payout.png`, `rescore2-pause.png`). Bottom light HUD still duplicates top carry and season pips, and a landmark discovery toast still says “season bloom” during onboarding. |

**Regressed?** Nothing from the old P0 list regressed except the *meaning* of the top `CARRIED` label, which is newly exposed/created by the redesigned HUD: payout adds +12 to the variable now displayed as carried lights. The hard corridor stop is not new (it existed), but it is more noticeable now that auto-yaw is gone and the visual valley looks fully flyable. No new crash/freeze/console-failure was observed in this pass.

---

## 6. Screenshot index (this round)

All under `docs/judging/lumen-drift/rescore/`:

- `rescore2-intro.png` — new painted intro, 1440×900 (viewed).
- `rescore2-intro-stats.png` — intro with `?stats=1` (38 fps / 26.7 ms, 94 calls, 225k tris, 477 particles, pixel ratio 0.60, high tier under concurrent load; not scored as performance verdict).
- `rescore2-onboard-wait.png` — fresh run after waiting 4.8s before throttle; ship level at `y=6.68`, onboarding unchanged.
- `rescore2-onboard-collect.png` — 3 carried after ~1.5s of W; onboarding 135u, light HUD 134, minimap Waypoint 91u; giant sky rays, dense painted valley; duplicate carry HUD.
- `rescore2-onboard-shrine.png` — 90u onboarding vs shrine 92 in light HUD; minimap waypoint row absent here; “Mesa discovered · season bloom” toast during onboarding.
- `rescore2-after-deliver.png` — first delivery in natural cruise: HUD 1/3, onboarding “First shrine lit”, 0 carried, Bloom Run card.
- `rescore2-quest-2of3.png` — controlled probe after delivering at active `beacon:-2`: 2/3 in the same chapter key.
- `rescore2-chapter-payout.png` — controlled probe after active `beacon:-3`: ×1, new chapter 0/3, +12 payout, `SHELTERED`, field-note toast; falsely shows **17 CARRIED**.
- `rescore2-boost-rain.png` — W+Shift boost in live rain storm, `GUST IN 6S`; shows FOV/speed feel, weather atmosphere and top `17 CARRIED` persistence.
- `rescore2-hangar.png` — new illustrated Field Locker hangar with Unlock buttons and honest copy.
- `rescore2-pause.png` — new pause/options sheet (sensitivity, invert Y, shake, quality, comfort, sound); duplicate `CARRIED 17` visible.
- `rescore2-mobile-intro.png` — 390×844 intro.
- `rescore2-mobile-play.png` — 390×844 in-flight: top bar fits, hint above controls, touch stick/buttons clear, no horizontal overflow.

*End of Judge 2 rescore.*
