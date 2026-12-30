// Version shown in Abyssfall Blood's title/meta UI. Bump this and CHANGELOG.md
// whenever a change is deployed to main. Newest entry first.
export const VERSION = "0.35.0-blood";

export const CHANGELOG = [
  {
    version: "0.35.0-blood",
    notes: [
      "Full Blood-language port: all gameplay rules live in a dependency-free WebAssembly core built from apps/blood-abyssfall/src (Blood 0.0.28): stage generation, anomalies, bosses, drop plans, physics, scoring/combo, jackpot, slots, drafts, upgrades, wagers, Mab, gate and tutorial flow.",
      "The browser layer keeps the original Abyssfall pixel renderer, HUD, DOM screens, persistence and synthesized audio, projecting the Blood snapshot each frame.",
      "Core simulation throughput is ~2.8× faster than the JavaScript modules in Chromium (200 trials × 6 drops × 10 stages, median of interleaved reps). The full game WASM is 110 KB raw / 38.5 KB gzip.",
    ],
  },
  {
    version: "0.35.0",
    notes: [
      "The drop preview is now exact: one lane per pearl with its own ballistic path, first-peg impact cross and bounce hint, plus a 1/2/3-pearl cradle and an X2 or X3 badge beside the launcher. Twin Drops and Split Bet show two lanes; single drops show one.",
      "New epic power-up Triple Shot: every drop launches 3 pearls in a fan. Triple Shot takes precedence over Twin Drops and the preview shows all three lanes.",
      "How to Play explains the lane preview and drop-count badge, and screen-reader status announces how many pearls the next drop will launch.",
    ],
  },
  {
    version: "0.34.0",
    notes: [
      "New NPCs with real play: Pip the Croupier offers a one-drop wager each table (hit a ward for +1 pearl or hit 6 pegs for score, miss pays the house) - tap PIP to take or decline it; Mab the Railrunner bats a low falling pearl back toward your aim once per table with B or the Mab button.",
      "New behaviour-changing power-ups: Updraft Blast (updrafts damage nearby pegs), Ward Chain (ward breaks zap the nearest peg) and Pair Up (slot pairs pay an extra time).",
      "Layout and readability pass from round-2 judging: banners wrap inside the board, toasts wrap without clipping, tutorial no longer collides with hints, phone How to Play has an opaque backdrop, legacy pause toggles removed, phone menu buttons are 44px, Chip Cage text is larger and wraps, phone boss tags spell out SHIELDED/RE-DEALS, touch tutorial says drag/tap.",
      "Scoring/feel: slot cabinet shows PAIR x1 / TRIPLE x3 while spinning, combo panel shows FEVER +25% while lit, aim preview is on by default with a first-bounce hint, difficulty curve smoothed across stages 7-10, and pause labels Changelog.",
    ],
  },
  {
    version: "0.33.0",
    notes: [
      "Settings from the title and pause: Reduce motion, Screen shake, Bloom, Pixel mode, optional Aim preview line and Score on every hit, Music and SFX volume sliders with persisted values and a Test SFX button.",
      "Onboarding and accessibility: complete 8-plaque How to Play, a 3-beat first-run tutorial (aim a red ward → drop → updraft), Esc closes every modal with a Tab focus trap, Game Over focuses One more run, live screen-reader status, 44px phone touch targets and the phone HUD now names the area.",
      "Board clarity: normal pegs are neutral cream/stone so wards, crystals, prism, lucky, heart and bomb keep their hues; stale drops fast-forward and finish sooner; gate catch radius is 1.35 and slows while a pearl is low; haptics on ward/boss breaks and jackpots.",
      "Every table from stage 2 carries a twist (anomaly); anti-stuck physics is deterministic for seeded Daily replays; pause button renamed Changelog.",
    ],
  },
  {
    version: "0.32.0",
    notes: [
      "Chip Cage expanded to 8 perks and 642 chips total: House Credit (extra gate refunds), High Limit (+jackpot charge), House Cut (+chips banked) and Short Fuse (earlier fever), alongside raised caps on the classics. Perks show Now → Next effects.",
      "12 souvenirs with visible inline requirements and skin swatches; 8 skins now (Gold, Violet and Crimson join the set).",
      "House Rules after World 6: clear the final boss to unlock tier I in Chip Cage; each tier adds ward/boss HP and +25% chips (up to III).",
      "Daily Drop has a deterministic daily rule (Hot Table, Deep Pockets, Triple Threat, Loaded Dice, Short Fuse), a 7-day calendar and title summary (rule, best, streak, yesterday hint, top), and the share line names the rule.",
      "World button now opens an explicit world chooser with active/unlocked/locked worlds, blurbs, boss lock requirements and head-start boost counts.",
    ],
  },
  {
    version: "0.31.0",
    notes: [
      "Draft: reroll now deals a genuinely new hand - no card repeats from the previous hand - and costs 1 pearl with improved odds. Rarity is readable in grayscale with shape + word badges (● COMMON, ◆ RARE, ★ EPIC).",
      "New epics that change how a run plays: Bombardier (ward/boss hits can blast nearby pegs), Second Wind (refunds one no-ward drained pearl per run) and High Roller (slot triples pay 5×). Wardbreaker's copy now matches its effect: wards break 1 hit sooner.",
      "Skip option: pass on the draft for +1 pearl (S key or button). New Power-ups drawer (desktop top-right button, phone bottom bar) lists every owned card with icon, rarity, stacks and effect; Esc/Back closes.",
    ],
  },
  {
    version: "0.30.0",
    notes: [
      "Bosses 2.0: six distinct bosses now cover the six worlds - The House, The Dealer, The Pit Boss, The Shark (vertical circles), The Vault (shielded while guards live) and The Collector (skims updrafts).",
      "Every phase 2/3 beat changes the fight: House widens its sweep then blinks, Dealer always re-deals two guards, Pit Boss adds a pearl magnet and payout cuts, Shark widens/blinks and calls guards, Vault re-plates its shield, Collector skims updrafts and cuts payout.",
      "Persistent boss rule/payout chip on the HUD boss bar (compact tag on phones); phase banners during a live drop wait until the shot ends so they never cover live pegs.",
      "New boss pixel art for Shark, Vault and Collector plus magnet rings; arena generation clears the full sweep path and guard spawn spots; QA --boss covers all six bosses.",
    ],
  },
  {
    version: "0.29.0",
    notes: [
      "Run economy rebalanced from the judges' real-run bot: pearls cap at 9 and overflow converts to score, clears pay +1 pearl, Lucky pegs feed +10% jackpot instead of a pearl, hearts are rarer, head starts cap at 8 boosted picks, and clear chips scale sublinearly with a 45-chip cap.",
      "Difficulty curve rebuilt: early wards are lighter (stage 1-6 at 1 HP), then ward count/HP and boss HP ramp steeply from stage 13 to stop snowballing; first boss tuned to a fair 83% bare-sim clear.",
      "Scoring brought onto one scale: Bell 1,500 + 450×stage, dud 900 + 180×stage, jackpot base 1,600 + 380×stage × multiplier, win tiers at 15k / 40k / 100k. Fever at ×3 charges the jackpot 25% faster.",
      "How to Play now lists jackpot charge values and slot symbol effects. New scripts/cometfall-runs.mjs real-run bot for balance regression checks.",
    ],
  },
  {
    version: "0.28.0",
    notes: [
      "Harder run: start with 5 pearls (was 6), 2 updrafts (was 3) and 1 gate refund per table (was 2). Wards get tougher and more numerous as you climb, and boss wards take 2-3 hits.",
      "Boss tables are three-phase fights. HUD boss bars show phase ticks, and crossing 2/3 or 1/3 health fires a phase banner, bigger effects and faster orbiting guards.",
      "The House slides across the table and speeds up each phase. The Dealer re-deals fallen guards at each phase. The Pit Boss skims a pearl and cuts payout (to 0.60 then 0.45) at each phase.",
      "Arena generation clears the full boss sweep path so moving bosses and orbiting guards never overlap pegs.",
    ],
  },
  {
    version: "0.27.2",
    notes: [
      "Draft card spacing fixed: tags and names get breathing room, effect lines reserve two lines so pips line up across every card, and phone rows centre the icon with even gaps.",
    ],
  },
  {
    version: "0.27.1",
    notes: [
      "Power-up draft cards show their one-line effect again under the name, alongside icon, tag and pips; rarity labels stay out.",
    ],
  },
  {
    version: "0.27.0",
    notes: [
      "Simpler run: removed the Pot and Bank-or-Ride bet, and removed the separate Heat / Hot Streak meter. Score is now just Score, one Combo multiplier and the Jackpot meter.",
      "Jackpot pays straight into your score when it hits 100%. Combo x3 or higher (16 hits) lights up fever as a pure visual glow - no second meter to watch.",
      "Slot symbols all feed the run: Cherry +2 pearls, Bell score, Lemon updraft, Clover pearl, Diamond +15% jackpot, BAR +1 updraft cap, Lucky 7 +12% jackpot (x3 on triple).",
      "Less text: draft cards are icon, name, tag and pips (effects moved to tooltips); How to play cut to six short plaques; leftover rarity labels and pot/heat wording removed from the HUD and menus.",
    ],
  },
  {
    version: "0.26.0",
    notes: [
      "Every screen reviewed and brought into the pixel cabinet style: pixel headings and buttons, lacquer plaques, no more smooth glass menus.",
      "Run over: compact stat tiles (stage shows as W2 · 2/5, no wrap), clearer record line and pixel share strip for Daily runs. Pause is a tight column of pixel buttons and toggles.",
      "Chip cage trimmed to compact rows: icon, name, pips, next effect and cost; souvenirs are compact chips with descriptions on hover. How to play is 7 short numbered plaques; the ledger is compact pixel entries.",
      "Every menu now fits a 390x730 phone screen without scrolling.",
    ],
  },
  {
    version: "0.25.0",
    notes: [
      "Minimal phone HUD: one slim top strip (score, pearls, wards, jackpot gauge) and one thin line for stage, boss, twist or combo. No bottom bar, no hint text, no power-up rail, no updraft pips.",
      "The playfield gets its space back: on a phone the board is full width again and the only extra control is the floating Updraft button.",
      "Simplified title screen: just the logo, a short tagline, a one-line world picker, three play buttons and a tiny footer (pearl skin dot, How to play, version stamp).",
    ],
  },
  {
    version: "0.24.0",
    notes: [
      "Less is more: the power-up draft is just the choices now. Dropped the explanatory subtitle, the rarity legend sentence, the pot hint line and the per-card stack prose.",
      "The pot bank/ride row stays hidden until there is actually a pot to bet; pips alone show how many copies of a power-up you own. Tooltips keep the longer explanations out of the way.",
    ],
  },
  {
    version: "0.23.0",
    notes: [
      "The board now fits inside the cabinet HUD margins on every screen, so the HUD never covers the launcher, the top pegs, the Twist row or the controls - including on shorter phone viewports.",
      "New pearl launcher: a gold cradle ring with a waiting pearl, clamps, halo and a chevron pointing at the board, plus a brighter, chunkier aim arc.",
      "Mobile polish: slimmer top strips, Twist in its own row, bottom deck clear of the Updraft button, landscape pips beside the button, and stage banners wrap instead of clipping.",
      "Fixed a stray white square at the board centre (unused particle slots were drawn at the origin for the first second).",
    ],
  },
  {
    version: "0.22.0",
    notes: [
      "Power-up draft rebuilt in the pixel cabinet style: gold/red plaque cards with square sigil frames, mono uppercase names, role tags and rarity labels.",
      "Mobile draft fixed: the three choices are compact horizontal rows now, with a pixel heading, pot buttons and reroll. The whole draft fits one phone screen - no scrolling, no clipped header.",
    ],
  },
  {
    version: "0.21.0",
    notes: [
      "New opening screen: the title is now a pixel-art casino stage - velvet curtains, sweeping spotlights, a gold-and-red marquee bulb frame, floating card suits, coins and confetti, and a slot cabinet up top with three spinning reels that lock a triple seven.",
      "The title layout joins the in-game cabinet style: chunky uppercase arcade lettering, gold-bordered plaque buttons, a lacquer best-line strip and matching footer tabs (world picker, pearl skin, how to play, release ledger).",
      "Once you hit Deal me in, the stage swaps straight to the board and cabinet HUD.",
    ],
  },
  {
    version: "0.20.0",
    notes: [
      "New cabinet HUD drawn in pixel art on the game canvas: chunky gold-and-red lacquer panels, a bitmap pixel font, pixel icons and segmented gauges that belong beside the table instead of floating DOM glass over it.",
      "Desktop keeps score, wards, area, twist, boss bar and controls in a left column and pearls, jackpot meter, pot, combo/heat gauges, owned power-ups and updraft pips on the right; phones get a compact top strip and a bottom control deck. Nothing overlaps the playfield.",
      "Score popups, pot/pearl/jackpot readouts and the controls hint are pixel-crisp now; mute/pause/updraft buttons and toasts match the cabinet style, and the HUD hides cleanly on menus.",
    ],
  },
  {
    version: "0.19.0",
    notes: [
      "Worlds: six saved areas of five tables each (Brass Lobby to Violet Pit), one room theme per area and a boss on table 5. Clear a boss to unlock the next area as a starting point - the title screen lets you switch areas, with a head start of 5 power-ups per area skipped.",
      "Jackpot is clearer and rarer: the HUD shows JACKPOT % and POT, hits pop '+N%' at the source (crystals, wards, boss breaks, Lucky 7s), and the meter takes about three times longer to fill. The takeover names your payout.",
      "Clearer menus: Choose a power-up shows rarity legend, role tags, owned/next stacks and pot bank-or-ride advice; the Chip Cage lists Now to Next effect per perk; the how-to explains every system.",
      "New casino lounge soundtrack: a swing-time loop with walking bass, off-beat electric piano, brushed drums and vibraphone flourishes that grow with your combo.",
    ],
  },
  {
    version: "0.18.0",
    notes: [
      "Fixed headline contrast: Choose a force, the Abyssfall logo and the JACKPOT word now use solid bright gold with crisp outlines instead of clipped gradients, so they never render black.",
      "Peg hits punch harder: the bubble scales up and flashes white with a four-point impact star, score popups are chunkier and the combo numeral bounces bigger.",
      "Draft cards reworked in casino burgundy and gold with a deal-in overshoot, hover tilt and a foil sheen on rare/epic cards.",
    ],
  },
  {
    version: "0.17.0",
    notes: [
      "Slot wins go loud: PAIR!, TRIPLE! and LUCKY 7! stamp over the reels with a gold payline, cabinet rattle, coin bursts and their own rising jingle.",
      "Hot streak turns the room neon: a red-and-gold HOT STREAK ×2 marquee sign, rainbow chasing rim bulbs, rainbow card suits and a pulsing warm wash.",
      "Jackpot is now a full-screen takeover: spinning gold rays, a giant JACKPOT word and a hopping 7-7-7 reel trio, plus bigger coin showers.",
      "Vibrant ambience: colored confetti twinkles drift through the room, richer sparks and brighter background dust.",
    ],
  },
  {
    version: "0.16.0",
    notes: [
      "Classic slot-machine look: the rooms now cycle bright casino colours - red carpet, green baize, royal blue, golden amber, ruby floor and violet pit.",
      "The stage slot is a proper red-and-gold cabinet: chasing marquee bulbs, a pull lever that swings on spin, cream reels with a red payline and gold lock ring.",
      "Classic reel symbols drawn in 16x16 pixel art: Cherry, Bell, Lemon, Clover, Diamond, BAR and Lucky 7, with payout lines that name the line (TRIPLE Bell · +1,250 score x3).",
    ],
  },
  {
    version: "0.15.0",
    notes: [
      "Stage payout is a slot machine now: three reels spin after every clear. A pair pays that symbol, a triple pays it three times, and the rare ★ symbol charges the jackpot meter and the pot.",
      "Reels lock left to right with a glow, the payout line names the line, and the draft waits for the spin (with reduced motion skipping straight to the result).",
    ],
  },
  {
    version: "0.14.0",
    notes: [
      "Bank or ride: every draft shows your pot with two choices. Bank it for guaranteed score, or let it ride at ×1.5 and keep it exposed until the next jackpot (or lose it if the run ends).",
      "The choice is once per draft and survives a reroll; empty pots fade and spent buttons disable.",
    ],
  },
  {
    version: "0.13.0",
    notes: [
      "Casino reskin: the deep-sea setting is retired. The board is a neon casino parlor now - spotlight cones, velvet drapes, drifting card suits and chips, gold sparks and a marquee-lit table.",
      "Six parlor moods recolour the room stage by stage (brass lobby, green baize, violet pit, amber high roller, ruby card room, midnight neon), and pegs use poker-chip hues.",
      "New boss cast: The House (top hat and bow tie), The Dealer (a card fan with an ante chip) and The Pit Boss (a roulette wheel), each with its own rule.",
      "Stage names run from Brass Lobby to Last Call, with Jackpot floors beyond; bosses are named on the HUD.",
      "Copy pass: Deal me in, Daily spin, Chip cage, chips as the currency, plus casino names for upgrades, anomalies, forge perks, skins and achievements.",
    ],
  },
  {
    version: "0.12.1",
    notes: [
      "Updraft now actually lifts the pearl: the impulse was inverted and pushed it down instead. Positive vertical speed is upward on this board, and the fix is pinned by a regression test.",
      "The aim column stays faintly visible while a pearl is falling, so you can see the direction the updraft will steer, and the slow-mo is a touch longer.",
    ],
  },
  {
    version: "0.12.0",
    notes: [
      "Nudge is now Updraft: it kicks the pearl back upward and steers it toward your aim instead of shoving it down at random. A breath of slow motion sells the save.",
      "You can steer the aim line while the pearl is falling (mouse, arrows, gamepad), so the updraft direction is yours to decide.",
      "New rising updraft sound, cyan wind burst and an UPDRAFT popup; the how-to, anomaly, upgrade and forge copy all say updraft now.",
    ],
  },
  {
    version: "0.11.0",
    notes: [
      "One-more-dive hooks: your personal best lives under the score and turns gold the moment you beat it, with a New record banner and coin shower.",
      "Named combo ladder (WARM, NICE, GREAT, CRAZY, INSANE, ULTRA, ABYSSAL): the HUD names your tier and the big ones hit with a banner, punch and flash.",
      "Jackpot near-miss: a drop that stops at 78-99% tells you how close you were.",
      "Every stage clear rolls a bounty reel before the draft: pearls, a score windfall, heat, draft luck, pot or a permanent nudge cap.",
    ],
  },
  {
    version: "0.10.0",
    notes: [
      "Bubble redesign: every peg is now a big glossy jewel bubble in six candy colours (cyan, pink, yellow, green, violet, orange), with crisp outlines, gloss highlights and a rim light.",
      "Special pegs read at a glance: gem, star, clover, heart, shield and burst glyphs stamped on their own hues, plus tentacled ward eyes, bomb spikes and a spinning rainbow prism ring.",
      "Bigger pearl and bubbles (~30% larger) with rescaled boards, rings, spirals and gaps so stages stay fair and clearable.",
    ],
  },
  {
    version: "0.9.0",
    notes: [
      "New palette: a Balatro-inspired crimson and gold deep - warm magenta water, gold chrome, cream pegs and vivid red, blue and teal accents.",
      "Every stage theme recoloured, plus the HUD, the icon sigils and the app icons' surrounding chrome.",
    ],
  },
  {
    version: "0.8.0",
    notes: [
      "Bigger pearl, punch-zoom on ward breaks, win tiers and jackpots, and peg bursts that grow with the combo multiplier.",
      "Gamepad support: left stick aims, A drops, X nudges, Start pauses - Steam Deck ready.",
      "Installable app: manifest, app icons and an offline service worker, so it can run as its own window on the Deck.",
      "Dev tooling: a LAN server (scripts/serve-cometfall.mjs) that prints every device URL for testing on the Deck or a phone.",
    ],
  },
  {
    version: "0.7.0",
    notes: [
      "Pop pass: native-resolution rendering on phones, a brighter reef, bigger outlined score popups, gold chips on every hit, drifting caustics and fish.",
      "Fever: while the hot streak burns, the comet glow and trail cycle through a rainbow, and the jackpot showers coins.",
      "Biome palettes: every stage theme now owns its water ramp, peg tint and kelp depths, and ward eyes blink as well as track the pearl.",
    ],
  },
  {
    version: "0.6.0",
    notes: [
      "Boss roster: the Leviathan's Eye (hardened wards), The Maw (sealed gate) and the Angler (dim waters) take turns by depth, each with its own silhouette and rule.",
      "Boss hp scales with depth, and the HUD names the boss.",
      "Brighter abyss: more chroma and contrast across pegs, water, kelp and the vault window, while the ink floor stays deep indigo.",
    ],
  },
  {
    version: "0.5.0",
    notes: [
      "Casino layer: marquee bulbs, win tiers (BIG / MEGA / COLOSSAL) with coin showers, a rolling payout counter and a jackpot pot fed by crystals.",
      "Press your luck: reel the draft once more for a pearl to deal a luckier hand.",
      "Hot streak: a full heat meter opens an 8 s double-payout window.",
      "Force cards redesigned: 4x pixel sigils, layered medallions, rarity foil and a flip reveal.",
      "Casino audio: coin clinks, reel ratchets, payout stings and pot ticks.",
      "The reef is organic now: three hand-drawn peg variants, contact shadows, tracking ward eyes and a deeper vault window.",
    ],
  },
  {
    version: "0.4.1",
    notes: [
      "Custom 16x16 pixel sigils for every upgrade, in the draft cards and the build rail.",
      "Living abyss: parallax kelp, rising bubbles and caustic shimmer, with plankton that scatter and bubbles that pop as the pearl passes.",
      "Pixel-taste pass: whole-number scaling with letterboxing, flat water bands with narrow dithered seams, hue-shifting ramps and depth-correct kelp.",
    ],
  },
  {
    version: "0.4.0",
    notes: [
      "Deep-sea rework: the cosmic vault becomes a bioluminescent abyss, and the game is now Abyssfall.",
      "True 2D pixel renderer: one art grid, nearest-neighbour upscale, ordered dither and a limited palette. three.js is gone.",
      "The comet is a pearl, the Star forge is the Pearl forge, stardust is silt, the Daily drop is the Daily dive and the Warden is the Leviathan.",
    ],
  },
  {
    version: "0.3.0",
    notes: [
      "Pixel mode: the vault renders at a fraction of the screen resolution with a nearest-neighbour upscale and a 26-level ordered dither; toggle it in the pause menu.",
      "Souvenirs: five comet skins and six achievements, with a skin selector on the title and a souvenir grid in the Star forge.",
      "Warden boss: the guard ring orbits, the eye breathes and boss clears bias the next draft toward rarer forces.",
      "Force sigil draft cards, peg hit-kick and drain near-miss feedback.",
    ],
  },
  {
    version: "0.2.0",
    notes: [
      "Vault anomalies: six per-stage rule twists (crystal bloom, comet rain, ward surge, hollow vault, dense vault, twin moons), announced on the stage banner and kept as a HUD chip.",
      "Daily Drop: the run summary now shows a shareable result line with a Copy button.",
      "Balance re-checked from the physics sim with anomalies on; the logic suite is now 11 checks.",
    ],
  },
  {
    version: "0.1.0",
    notes: [
      "Cometfall opens: aim and drop comets through the vault.",
      "Ward targets, combo multiplier, crystal jackpot and nudge.",
      "Draft a force after every cleared stage; stardust persists between runs.",
      "Star forge meta upgrades, Daily Drop mode and the Warden boss stage.",
      "Cosmic audio bed and synthesized feedback for every hit.",
    ],
  },
];
