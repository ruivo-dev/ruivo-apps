# Vesper — a murmuration at the edge of night

Guide a golden flock of starlings across the last light — now up to **8,000** birds in a 1200-high sky with 8 hunter slots and a 16-ember field. Fold them into a ribbon and release a Bloom, sweep constellations and comets, light Rise at ×8 and choose when to spend it, draft run blessings, flare goshawks, kestrels, merlins, magpie raiders and the Warden, then lead them into the roost at dawn.

- **Play:** <https://apps.ruivo.dev/vesper/>
- **Campaign:** three legs to dawn — Blue hour, Last light, First light — about two minutes. Pick one of three run-only **Blessings** after each leg clear. Use Fold→Bloom to vacuum embers, carve four-ember constellations, and decide when to spend **Rise** at ×8.
- **Daily Dusk:** one shared date-seeded dusk for everyone, with a deterministic daily **twist** (Gale Surge, Magpie Raid, Merlin Skies or Ember Rush) shown on the title card. Best score for today is saved locally.
- **Long Dusk:** an endless run after dawn (or from the title). Every third leg wakes the Warden; each cycle gets longer, windier, dims ember yield and slows ember cadence. Hunter packs grow from four regular hunters to five, with faster dives, shorter flare stuns and a tougher Warden, plus a magpie raider. Chase your best run.
- **Controls:** mouse / touch drag / `WASD` or arrows / gamepad left stick or D-pad to guide · hold `Shift`, right-click, `LB`/`LT` or the Fold button for a ribbon · click, quick tap, `Space`, `F`, or gamepad `A`/`RT` to flare · `Esc` / `P` / `Start` pauses. Gamepad menus: D-pad or bumpers switch mode on the title, `A`/`Start` starts, continues, resumes or retries, `B` backs out or closes the share card. `?daily=YYYY-MM-DD`, `?mode=endless`, `?seed=123`, `?quality=high|low`, `?mute=1`, `?reduced=1` also work.

## How it plays

| Idea | What it does |
| --- | --- |
| **Fold / Ribbon & Bloom** | Hold Fold to tighten the murmur into a fast ribbon: the star tracks faster, the flock sprints, breath drains, and the chain timer decays 18% slower. Release after at least 0.75s with breath ≥15% to fire a **Bloom** (1.5s cooldown): for 1.2s every ember in a wide radius is dragged into the star and pickup radius grows 1.6×. Run the breath below 15% and there is no Bloom. |
| **Embers, constellations & comets** | Only the guiding star gathers them: amber embers add 18 starlings and score 60 × chain. Most spawns arrive as a curved **four-ember constellation** (linked by a faint golden thread); completing all four within 11s pays +150 score and +1s of chain. Occasional comets cross the valley, add 40 and pay 90 × chain. Chains climb to ×8. Up to 16 ember slots keep the larger sky alive. |
| **Rise & murmuration** | Reaching ×8 lights **Rise**. While lit, each extra ember adds +1s to the chain timer (cap 8s) and the HUD glows “Rise”. Press **Flare** (when Flare is off cooldown) to spend Rise into a giant bird/tide for six seconds plus the flare, or hold it to farm ×8 and gamble on the timer. If the chain timer lapses, Rise fires itself. While shaped the chain stays ×8 with a frozen timer and a gathering aura drags loose embers in; Rise cannot re-light during a shape and the chain resets to ×1 when it ends. Hunters hesitate and come up empty during the shape. |
| **Flare & perfect flare** | Flare startles any hunter in range and spends Rise if it is lit. Flare a dive inside 197 units for a perfect flare: longer stun, +250 score, 1.5s cooldown refund, +0.8s chain timer, +1 chain step (lighting Rise if it hits ×8), a slow-motion beat and a bright chime. |
| **Hunter packs & bite tempo** | Leg I: one goshawk. Leg II: goshawk + kestrel + fast **merlin**, gale lanes and rain. Leg III: four regular hunters (two goshawks, kestrel, merlin) plus the Warden and the roost. Long Dusk fields five regular hunters from cycle two. Merlins dive quickly for short passes and have shorter flare stuns. At most two hunters dive at once (extra hunters stalk and queue), keeping telegraphs readable. Every hawk bite removes one bird **and** takes −1 chain step and −1.0s of chain timer (Warden: −2 steps and −1.5s), which can extinguish Rise. |
| **Magpie raiders** | From leg II a non-lethal **magpie raider** hunts your embers (never in the first 12 seconds, one at a time normally; two in the Magpie Raid daily twist). Steal a glowing ember and it flees; flare it in flight and it returns the stolen light at full value (18 birds + 60×chain, or comet 40 + 90×chain), restores a stolen constellation ember to the sky (or shrinks the arc requirement if it escaped), and adds a 150-point +8-bird cache. A pre-emptive Flare before it steals pays +50. Raiders never eat starlings. |
| **Blessings** | After each leg clear (and each Long Dusk leg) the Blood RNG offers three distinct run-only gifts. Click/tap a card, press 1–3, or use gamepad D-pad + A to pick and fly straight into the next leg; **Continue explicitly skips the blessing** (no silent auto-pick). The pool: **Ribbon Cutter** (Fold costs 35% less breath, recovers faster), **Ember Lure** (embers drift toward the star), **Roost Call** (roost needs 35% / 70% early and pulls farther), **Warden’s Bane** (a perfect Flare drives off the Warden at once; 1.5× bonus), **Rise Heart** (+2.5s murmuration, −2s cooldown), **Second Wind** (once per run survive a collapse with 220 starlings), **Comet Chaser** (2× comet frequency, 1.5× comet score), **Gale Reader** (wind pushes the star and flock 45% less). Offers are deterministic for a seed. |
| **Daily twists** | The date seed chooses one of four deterministic modifiers: **Gale Surge** (1.35× wind), **Magpie Raid** (raiders from leg I, two at a time, faster), **Merlin Skies** (hunter packs arrive one stronger, merlin leads leg I) and **Ember Rush** (ember cadence 22% faster, +20% birds per ember). The title card, run announcement, victory/defeat eyebrow and share line name the twist. |
| **Wind lanes** | From leg II the upper and lower gale lanes push the star, the flock, and drifting comets in opposite directions. |
| **Roost** | For the final 14 seconds of leg III a great tree opens on the far ridge. Sweep the star into its branches and birds wheel inside, safe from the hunt; 80% lets dawn break early, but fewer than 45% at the last light means defeat (35% / 70% with Roost Call). The HUD switches to roost fill with 45% and 80% markers and the roost-open hint states both targets; a roost failure gets its own defeat story and stats (Starlings aloft / In the branches / Dawn needs). The lure radius is 140 units and no longer carries an unattended star. |
| **The Warden** | Appears at 45% of leg III (and every third Long Dusk leg). The first flare enrages it (+16% speed and dive cadence) and the second drives it off; it takes two birds per bite and costs −2 chain steps. If it is still undefeated when the roost opens, it circles the tree: roost lure drops to 62%, pull to 55%, and every 2.4–3s it pulls two banked birds back out of the branches until driven off. Its reward is 2,500 + 10% of the run score (Warden’s Bane: a perfect Flare drives it off at once, reward 3,750 + 15%). |
| **Medals, rank & next target** | Dawnbringer, Cloudherd (3,200 peak), Skybreaker (5,000 peak), Chainkeeper (100 embers), Emberheart (at least 92% of 12+ spawned embers), Quick Hands (8 perfect flares), Keeper of Wings (dawn losing 35 or fewer), Long Night (5 Long Dusk legs), Daily Star. Victory and defeat screens show a **Rank S/A/B/C** in the eyebrow plus a concrete **Next target** line from your medal gap. Dawn unlocks Rose, a 3,200 peak flock unlocks Tide, and four Long Dusk legs unlock Dawn. Locked plumages stay focusable and reveal their criteria on focus or tap; medal chips reveal theirs on focus or tap. |
| **Share card** | Every run end can draw a 1200×630 canvas card (glass bird silhouette, score, medals, seed) to download as PNG, or copy a one-line result. No backend. |
| **Comfort** | Softer flashes, extra contrast and a calm sky live in the pause panel. `prefers-reduced-motion` softens flashes and removes grain automatically. |

## What is inside

| Path | Role |
| --- | --- |
| `blood/vesper.blood` | The whole game world in Blood: spatial-grid boids, orbit steering, fold/breath, embers, comets, murmuration shape slots, eight hawk slots (two goshawks, two kestrels, a merlin, the Warden and two magpie raiders), gale lanes, roost banking, 8 Blessings, 4 daily modifiers, scoring, modes and win/loss rules. 43 unit tests; 0 lint findings. |
| `blood/vesper_tests.blood` | Deterministic Blood tests for spawn, replay, embers, combo decay, flare/cooldown, perfect flares, hawk predation, comets, murmuration guard, carry-over, roost threshold/defeat, Warden bite and bonus, kestrel, merlin and hunter-pack spawns, the 8,000 flock cap, Long Dusk escalation, idle defeat, blessings, Second Wind, Roost Call, Warden’s Bane, Comet Chaser + Ember Lure, magpie steal/drop, raider recovery, bite tempo, daily modifiers, Rise, Bloom, constellations, Rise auto-fire, perfect-flare chain tempo, Warden enrage + roost siege, perfect-flare Warden’s Bane, Daily Dusk seeding and resize. |
| `vesper.wasm` | Build output loaded by the page (`vesper.root`, `wasm32-unknown-unknown` cdylib, ~59 KB, zero imports). |
| `js/main.js` | App shell: Wasm bridge, seeds, modes, daily twists, blessing draft UI, input (mouse/touch/keys/gamepad), HUD, overlays, particle/sprite effects, share card, audio cues, `localStorage` bests/unlocks/plumage/settings, adaptive quality, debug API (`window.vesper`). |
| `js/render.js` | WebGL2 renderer: procedural dusk-to-dawn sky, moon, ridges, mist, rain, lightning, roost tree, instanced birds read straight from Blood memory (8,000-bird instance buffer), five hawk looks (goshawk, kestrel, merlin, Warden, magpie raider), additive sprites, vignette/grain. No textures or libraries. |
| `js/audio.js` | Web Audio synthesis: chord pad, wing-whirr and wind/rain layers driven by live intensity, pentatonic chimes, comets, perfect flares, murmuration swells, Warden growl/down, roost bells, thunder, horns, roost banking plucks. No samples. |
| `fonts/` | Instrument Serif, Instrument Sans and JetBrains Mono under the SIL Open Font License. |

## Design notes

- **Bigger stage, same feel.** The simulation world is 1200 units high (aspect clamp 0.36–3.2) with a world-scale multiplier (`h / 900`): speeds, radii, wind lanes, spawn density and roost pull scale with the taller sky while the renderer keeps sprites crisp and relatively smaller, so 7,000+ starlings, seven hunters and sixteen embers fit without crowding. Orbit growth was retuned (`42 + 2.55·sqrt(count)`) so the 8k silhouette fits inside the 1200-high world without wall clipping.
- The renderer reads the active bird array as a `Float32Array` view over Wasm memory and uploads it as instance attributes each frame. HQ checks in QA measure real frame cost (uncapped rAF, headless macOS caps rAF to 30 Hz on battery): leg II with ~1,900 birds/rain/merlin/raider ~2.9 ms, phone leg III with ~3,200 birds ~2.4 ms, and the 7,200-bird Long Dusk leg 9 stress with five regular hunters + raider + Warden/rain ~4.3 ms average against a 16.7 ms 60 fps budget.
- The flock steers toward a moving orbit around the star, and the star's smoothed velocity is fed forward. During Fold the orbit tightens and the preferred radius collapses; during a murmuration each bird is handed a deterministic slot in a giant bird or tide silhouette; during the roost they stream into a halo inside the tree.
- An unattended star cannot win: wind only pushes while the player is actively steering, only the star collects embers, and the roost lure only reaches within 140 units. Adaptive quality uses measured CPU work plus frame-pacing jitter, ignores a steady 30 Hz display cadence, and floors at 0.72.
- Flock count is both score engine and health: embers add 18 (comets 40); a hunter bite removes one (the Warden takes two). At 200 or fewer, the flock can no longer hold its shape and the run ends; in campaign leg III the last light also requires at least 45% of the flock in the roost. The flock cap is 8,000.
- **Rise / Bloom / constellations** live in Blood: `rise_ready` lights at ×8, adds +1s per extra ember (cap 8s), spends on Flare only when Flare is off cooldown, auto-fires on timer lapse, cannot re-light during a shape, and freezes/resets the chain around the shape. Bloom is a release edge on `fold_time ≥0.75` and breath ≥0.15 that arms a 1.2s pull aura; constellation groups live in state arrays with group id/order piggybacked in the non-comet Mote `vx/vy` fields so the renderer draws the golden thread without changing the flat 8-float Mote layout.
- Blessings are generated by Blood at leg clear using three distinct draws from `rnd`, applied to a bitmask in state, and read by JS through `vesper_blessing_option` / `vesper_take_blessing` / `vesper_blessings`. Daily twists are passed in via `vesper_set_modifier` before a Daily run starts.
- Raider concurrency is capped at one normally (two in Magpie Raid); lethal divers are capped at two at once so telegraphs stay readable even with five regular hunters queued.
- Daily Dusk reseeds from the UTC date; every run reseeds the Blood RNG and resets sim time, so a Daily Dusk or `?seed=` flight is repeatable.

## Build

Requires Blood 0.0.25 (`https://github.com/anomalyco/blood`), `wasm-ld` and a `clang` with a WebAssembly backend.

```sh
export PATH="$HOME/.local/blood:/opt/homebrew/opt/llvm/bin:$PATH"
cd apps/vesper/blood
blood check
blood test
blood lint
blood build vesper.root -o ../vesper.wasm --cdylib --target wasm32-unknown-unknown
```

## QA

`scripts/vesper-qa.mjs` serves `apps/vesper` and drives real Chrome through 203 checks: real mouse, touch, keyboard and gamepad-only menu/flight/overlay flows (B never fires a flare); mode tabs; focusable locked plumages and medal criteria; Fold; flash/contrast/calm settings; pause focus trap; live resize; leg II rain/kestrel/merlin/magpie; the leg III hunter pack and Warden; blessing draft cards, inline card-click pick, explicit Continue skip and gamepad two-step confirm; victory rank and next target; Rise lighting at ×8, Fold→Release Bloom cue, four-ember constellation spawn; Daily twist label and modifier application; roost; victory; share draw/copy/download; Long Dusk; Daily Dusk; defeat; unattended no-input defeats across desktop and portrait seeds; 320×568, 360×640, 568×320 and 667×375 layouts (title, clear with blessing cards, victory primary and every result action); a 1280×720 desktop title check keeping the three-step how-to visible; roost-failure copy/stats and 45%/80% HUD markers; Cloudherd/Tide parity on desktop and portrait; steady-30 Hz adaptive-quality guard; phone portrait/landscape; reduced motion; performance; a ~6,700-bird seven-hunter Long Dusk stress; and the no-WebGL fallback.

```sh
NODE_PATH=/path/to/node_modules node scripts/vesper-qa.mjs
# screenshots + report.json land in qa-shots/vesper/
```

`window.vesper.advance(seconds, aimFn)` fast-forwards the same Blood world at 1/60 s without waiting on wall-clock time; that is how the deterministic full flights in QA are driven.
