# Where the pixel-motion numbers come from

## Base skill

Timing ladder, in-between counts, attack order, smear lengths and durations, hit-frame holds, hit-stop steps,
jump arc and fall spacing, secondary lag and settle values are adapted from
**with-pebbly/aseprite-ai-artist** (MIT License, Copyright (c) 2026 with-pebbly), rules
`40-timing-and-spacing`, `43-jump-fall-land`, `44-attacks-and-impacts`, `45-secondary-motion`,
`81-impacts-and-game-feel`. That skill drives Aseprite; these skills restate its motion rules for
code-drawn acts in **patch-gg/pixelfx** (MIT) and add what baseline tests showed was missing.

## Research (read 2026-11-11)

- Mariel Cartwright, "Fluid and Powerful Animation Within Frame Restrictions" (GDC, Skullgirls): anticipation,
  smear, main key, return; uneven holds; one overshoot frame; breaking the body; hit-stop by strength.
- 2D Will Never Die (2dwillneverdie.com): fighting-game sprite tutorials, smear types.
- Pedro Medeiros (saint11.art): pixel animation tutorials (smears, overshoot, frame economy, sub-pixel).
- Thomas Vasseur, Dead Cells animation write-up: add frames only before and after keys.
- Derek Yu, pixel art tutorial.
- Street Fighter II: The World Warrior frame data (startup / active / recovery) for the reference rows.
- Published game-feel numbers quoted in the skills (Celeste squash and dash freeze, fall spacing 1:3:5).

## Measured here

The failure list each skill answers comes from baseline acts written without the skills and measured
with `pixel-motion-review/measure.mjs` (light jab, heavy smash, straight punch, light and heavy jump).

## Unsourced or weak (treat as starting values)

- No source found states which Street Fighter II drawings are distorted, or for how many frames.
- No sources found on smears in Celeste, Owlboy, Blasphemous or Katana Zero.
- Richard Williams and Preston Blair were not read directly; classic principles are second-hand.
- Sizes "that read on the stock body" and the hit scale table are tuned on pixelfx's 24 x 38 figure only.
- Quiet acting (idle, breathing, slow turns) has little baseline testing: pixel-motion-quiet-acting rests on one tested idle loop and turn.

## Quiet acting

No outside source. The rules come from the baseline failures (a slow turn drawn as crawl; a front view held longest), the engine source (`src/core/act.js` line 59: the breath condition; `src/core/rig.js` line 95: the head) and one tested idle loop and turn.

## Body form (read 2026-11-11, not yet used by any skill)

Capcom's internal guide 「あやしい美術解剖図 ― スプライトデッサンの基礎」 (fighting-game dot team, Vampire era), 14 pages published by Capcom on 2017-04-03 (column "アートの話 No.001", `game.capcom.com/cfn/sfv/column/131606`; read from the Internet Archive snapshot 20181230023855). Two half-pages checked by eye, the rest by transcription.

- It is about the form of the body, not motion: nothing in the 14 pages on timing, in-betweens, smears or pixels. It does not source any number in the other skills.
- Points that matter when a body is drawn or its shape is changed (the stock pixelfx body has fixed shapes in `src/core/rig.js`, so none of this applies to posing it): think in solids and cross-sections (waist = rectangle with the corners cut, shin = roughly a triangle, ribcage = an egg narrowing to the neck); the joints between parts must not look weak; the shoulders rise above the chin only when the head drops, the arm is raised or the shoulder comes forward (keep the neck); elbow at the waist, wrist at the crotch for an ordinary build; a form that is pointed at the back has the same silhouette width as its front, so do not draw the ankle too thin; a raised arm thins the chest muscle; wrist direction and biceps direction move together.
- Not read: the full document (printed in 『ストリートファイター キャラクターメイキング』) and the sister document 「ストⅡ～バンパイアのキャラクター作りのポイント」.
