# Lumen Drift — Open-World Design Vision (v2)

Status: **binding design vision**, LD-044 · 2026-12-18 · branch `ws30-design`
Audience: LD-046 terrain, LD-047 flora, LD-048 structures, LD-049 exploration,
LD-051 flight/camera, LD-052 integration.
Contract: this document is written against the `terrain2.js` vocabulary and
defaults already exported by the LD-046 prototype: `WORLD_RADIUS = 1150`,
`FLIGHT_CEILING = 280`, `WATER_LEVEL = 2.0`, `TILE_SIZE = 96`, and
`ALTITUDE_BANDS` valley 0–25 / ridge 25–90 / alpine 90–150 / summit 150–195 /
high sky 195–280. One world unit is one metre. The prototype summit samples at
about 242 u. Nothing here changes that contract; it tells the terrain, flora,
structures and exploration agents what to build inside it.

---

## 0. The one-page rule card

If you implement only ten things, implement these:

1. **A valley is 300–600 m wide, not 14–24 m.** The current corridor's full
   width is `2 × corridorHalf`, i.e. 14–23.6 m; the new primary valley floor is
   300–600 m between ridge crests, with 120–250 m secondary side valleys.
2. **The ceiling is 280 m, not 22.5 m.** Cruise altitude is a choice, not a
   rail: 5–20 m in the valley, 60–120 m over the ridge, 180–280 m in the high
   sky.
3. **At least 65% of the valley floor is bare.** Richness comes from the 35%
   that is authored, not from filling every cell. Ridge 70%, alpine 80%,
   summit 95% bare.
4. **One hero silhouette per 30° of horizon, at most 3 on screen.** A hero
   mountain, a sky-harbour, or a flying-house cluster, never all three in the
   same 30° sector.
5. **Hero spacing in metres:** mountains ≥700 m apart; sky-harbours ≥1,200 m;
   flying-house clusters 250–400 m; hamlets 600–900 m; shrines 220–280 m;
   hero trees 60–120 m.
6. **Every POI gets a 120° clear approach cone.** No object taller than 25% of
   the POI's height within 60 m of that cone. No arch, tree or rock crosses the
   flight lane.
7. **Discovery is knowledge, not power.** The atlas records what you have seen;
   it never unlocks a stat gate. No icons or quest markers point at
   undiscovered places.
8. **The game invites, the player chooses.** Keep 2–3 visible invitations
   within 400 m and 60° of view; never assign a mission.
9. **Scale hierarchy must read before colour:** mountain (150–242 m) >
   sky-harbour (120–160 m span) > flying house (20–28 m) > hamlet house
   (12–18 m) > shrine (10–14 m) > hero tree (7–11 m) > groundcover
   (0.3–1.2 m), with the 2.5 m ship as the reference unit.
10. **Cut the corridor.** No z-only canyon, no 180 m landmark lattice, no
    245 m beacon stream, no fog opaque at 205 m, no centre-sun blowout.

---

## 1. The problem, measured

The shipping corridor is a beautiful tube. That is the design failure: a tube
gives the player one axis, one route and one composition, then repeats it.

Measured from the shipping code in this worktree:

| Property | Current build | Why it hurts |
|---|---|---|
| Valley width | `corridorHalf(z)` = 7.0–11.8 u, so **14–23.6 m** across | About 6–9 ship lengths; the walls are always in the near field. |
| Flight ceiling | **22.5 m** | The ridge crests (≈60–100 m with landmark peaks) are above the player; the sky is a strip, not a space. |
| Wall distance from centreline | 7–12 m | No room for a 120° approach cone or a 150 m vista. |
| Ridge rise | 16 m base + 62 m macro over 90 m + landmark peaks 24–68 m (≈60–100 m typical, ≈150 m at peaks) | Vertical relief exists, but it is beside the player, not in front of them. |
| Fog | props near 30 / far 104; terrain fade 58–205, **opaque at 205 m** | Midground is milk; depth reads as a wall of haze. |
| Landmarks | every **180 m**, radius 11–36 m, height 24–68 m | A regular lattice; the eye learns the spacing and stops being curious. |
| Structures | beacon 245 m, pavilion 300 m, bridge 365 m, ruins 365 m; stream radius 235 m | Placement is a global 1-D schedule, not a response to terrain or sightline. |
| Region drift | ~1,080 m full cycle, 130–220 m per region | Region changes are a colour wash, not a change of play space. |
| Hero flora | 6–12 m tall | Reads at ship scale; the mushroom in the screenshot is roughly the ship's height, so nothing feels large. |
| Camera / terrain ring | far 820; terrain around 450 m | Cannot show a 242 m summit and its valley in one frame. |

### 1.1 Current-build evidence

These are fresh captures of the shipping build on this branch (1024×640,
SwiftShader, `?quality=low` for deterministic startup on this Pi; HUD hidden in
all three to expose composition).

![Current corridor, wide](art/openworld/design-current-wide.png)

**Wide shot.** The valley is a slot. Both walls enter the frame inside the
near third; the sun and its bloom sit dead centre; the arch and the mushroom
cap sit on the same visual scale as the ship. There is no second ridge, no
saddle and no distant hero to fly toward. The frame is 100% "near", 0% "far".

![Current shrine approach](art/openworld/design-current-shrine.png)

**Shrine approach.** The shrine is a destination, but the composition gives it
no approach cone: the wall, the glow and the river all compete at the same
depth. A player can see the shrine and still not read *how* to approach it.

![Current valley wall](art/openworld/design-current-wall.png)

**Side-on wall.** The wall is close enough to fill the frame and tall enough to
block the sky, but it has no silhouette event: no saddle, no secondary peak, no
gap. This is the "fishbowl" the player described. The fix is not more detail on
the wall; it is distance and a skyline with gaps.

> Screenshot note: the three images above are staged with the debug teleport
> hook (`?debug=1`) at fixed poses so the teardown is comparable run to run.
> `design-current-wide.png` is at cruise near the ceiling, looking down-valley;
> `design-current-shrine.png` is 42 m before a beacon; `design-current-wall.png`
> looks side-on at the nearest massif from the valley floor. The pre-existing
> `current-corridor.png` is the untouched spawn view and is kept for comparison.

---

## 2. Reference teardown

The references are not mood boards. Each one is cited for a specific structural
decision that maps to a number in §4–§8. Claims below are limited to what the
fetched source says; "Lumen takeaway" is our design inference. The "Current
Lumen Drift" column is evidenced by the three fresh screenshots in §1.1.

| Reference | What the fetched source actually says | What it proves | Current Lumen Drift | Lumen takeaway |
|---|---|---|---|---|
| **Journey** (thatgamecompany, 2012) | Jenova Chen's GDC 2013 talk covered three years of experiments, many of which failed; the team built the landscape from the emotional arc, and Chen said the world "could not be noisy", with no guns and not too many people. The final level was opened up to free exploration, and walking into the light is the player's decision. [1][2][3] | Restraint is authored: remove noisy systems, make the world quiet enough that a single landmark or companion reads, and let the player choose the ending. | The corridor is noisy at the near field: glow, particles, arch, mushrooms, river, minimap all at once; there is no quiet negative space. | Negative space is a designed material, not leftover emptiness. Treat "quiet" as a budget: one hero, a few mids, a field of ambient (§4). |
| **ABZÛ** (Giant Squid, 2016) | Matt Nava's GDC 2017 talk describes vast animated fish and kelp, artistically authored terrain, and a pipeline built for constant revision. In the 80.lv interview he names the core tension as "visual noise versus clarity": overwhelming amounts of fish, kelp, particles and coral, with readability protected by choosing the most iconic elements and simplifying the rest; environments guide the player through "composition, color, and detail placement", so players feel "exploring but never too lost". [4][5] | Abundance is compatible with clarity only when the silhouette vocabulary is reduced and placement is composed. Density is not the enemy; undifferentiated density is. | Density is low but undifferentiated: every cell gets similar mushrooms and tufts, so more density would only make mud. | Define species by iconic silhouette, then place by mask and composition. Density budgets per band, not global scatter (§4.2). |
| **Breath of the Wild** (Nintendo, 2017) | The GDC 2017 talk frames the goal as "a game where the user can truly experience freedom in an expansive play field", with a 2D prototype testing one rule: "There's a situation and a goal. Can you reach it?" The team authored situations and goals, not solutions; objects react to the player and to each other. The GDC overview calls the result a world of interacting systems and "chemistry". [6][7] | Freedom is produced by a small set of consistent rules plus authored situations, not by removing authorship. The player's route can be emergent while the landmarks are deliberate. | The route is authored as a single river corridor; the player has little choice of goal or approach. | Author the *situation* (a shrine on a ridge, a hamlet at a ford, a harbour above a thermal), then let the player solve the approach. The terrain and POI rules in §4–§7 are the "situations". |
| **Tears of the Kingdom** (Nintendo, 2023) | Nintendo's Ask the Developer Vol. 9, Part 3 says the team added "one sky island after another" and the designers "scolded us" because they had "made the skies messy" and "pretty cluttered". When the islands were placed to scale, they looked "too small from the ground" and "only looked like loose specks of trash"; the designers then adjusted their appearance. Part 1 describes the seamless dive from sky to surface as a deliberate new layer of the same world. [8][9] | A vertical layer is not automatically good: too many sky objects read as clutter, and true-scale distant objects read as specks. Distant heroes need exaggerated silhouette and spacing. | No sky layer at all; the ceiling is 22.5 m, so the question has never been asked. | Sky content is sparse and oversized: 1 harbour per ~6 km², 250–400 m between flying-house clusters, silhouettes large enough to read at 1.5 km (§4.2, §5, §6). |
| **Outer Wilds** (Mobius Digital, 2019) | The GDC 2021 talk describes the goal as motivating exploration "not through assigning missions or other forms of explicit gameplay direction, but instead through a more diegetic and player-determined approach", rewarding curiosity in a time-looping solar system. The GDC 2020 4D level-design talk describes levels that control the pacing and delivery of narrative information in a world that changes over time. [10][11] | Knowledge can be the only progression. The world can change without invalidating what the player learned. | Progression is lights and shrines; the map reveals by z-bucket, and the player is nudged by a quest HUD. | Make the atlas the progression: discoveries persist as knowledge, no stat gates, no markers to undiscovered POIs. The world may change (seasons, storms), but learned places stay learned (§7, §8). |
| **The Wind Waker** (Nintendo, 2002/2013) | Iwata Asks says the open sea was chosen because it could be used "in designing the mechanics of the game world". The HD team describes the look as "anything extra cut out. Only what's good is left over", and notes one concrete pacing fix: "how the speed of the ship has doubled". [12][13][14] | A large empty space is only pleasant when traversal speed and visual comfort are tuned to it. Negative space has a time cost. | The corridor is short and slow; emptiness is not the issue, compression is. | When the world gets 20× wider, raise cruise speed and thermal lift with it. Empty water is a pacing decision, not a map-size flex (§8). |
| **No Man's Sky** (Hello Games, 2016) — cautionary | The GDC 2017 talk describes procedural generation "by necessity" and a continuous pipeline from voxels to population. The RPS pre-launch interview has artist Grant Duncan saying procedural worlds often feel like "a rolling landscape with a tree plonked on there and these trees plonked", while authored composition is "everything's placed so you turn and it moves your eye around"; Sean Murray answers that "random is bad" and the world is "governed by a set of rules". The 2016 GamesBeat review says "even the 'endless' planets often look a lot alike" and "I am seeing endless worlds. But what I'm not engaging in is endless types of experiences." [15][16][17] | Procedural scale without authored anchors produces sameness and visual noise. Rules are necessary but not sufficient; the eye still needs composed hero moments. | The corridor is the opposite failure: authored, but only one authored idea, repeated on a 180 m lattice. | Rule-based placement must be *constrained* by hero anchors, sightlines and density masks. Random scatter is banned; a seeded lattice is also banned if it reads as a lattice (§4, §9). |

### 2.1 What the teardown changes in one sentence

Journey and ABZÛ say **reduce the vocabulary and compose the remainder**;
Breath of the Wild and Outer Wilds say **author situations, let the player
solve them**; Tears of the Kingdom says **a vertical layer needs air**; Wind
Waker says **size must be paid for in traversal speed**; No Man's Sky says
**rules without hero anchors become sameness**.

---

## 3. Design pillars

1. **Air before detail.** The player should feel the world's size in the first
   three seconds: a 300–600 m valley, a 150–242 m mountain, a 280 m ceiling.
   Detail is what you fly *toward*, not what fills the screen.
2. **One read per 30°.** Every horizontal sector has at most one hero
   silhouette. The eye can name what it is looking at without parsing clutter.
3. **Authored situations, player solutions.** Shrines, hamlets, harbours and
   thermals are placed; the route between them is the player's.
4. **Discovery is knowledge.** The atlas is the progression. Nothing is gated
   behind a stat, and nothing undiscovered is marked.
5. **Quiet is a feature.** Silence gaps, bare ground and open sky are designed
   and defended in code review, not treated as "not finished yet".

---

## 4. Richness without clutter: the numeric laws

These are build rules. "Lumen law" means the number is ours, derived from the
cited principle; it is not a claim about the reference game.

### 4.1 Negative space and screen budget

| Law | Target | Measurement | Rationale |
|---|---|---|---|
| **N1 — bare ground** | Valley **≥65%** bare painted ground/water; ridge ≥70%; alpine ≥80%; summit ≥95% | Top-down mask over a 100 × 100 m sample; count pixels not covered by props | ABZÛ keeps readability while dense by simplifying and composing [5]; Jim Brown's teardown names "disruptive distribution of detail" as a failure [17]. |
| **N2 — open sky** | **≥85%** of the forward 60° cone at cruise is sky/haze; **≤15%** is objects | Screenshot at 5 fixed poses; count non-sky pixels in the upper half | Journey's world "could not be noisy" [2]; TotK's sky became "messy" when islands were added without restraint [8]. |
| **N3 — hero budget** | **≤1 hero silhouette per 30°**; **≤3 heroes on screen**; **≤7 POIs on screen**; **≤3 undiscovered** | Object pass with tier tags, bucket by bearing | UT2003's 806 navigation points vs UT's 59 produced "lack of figure-ground contrast" and "sensory overload" [17]. |
| **N4 — silence gap** | One **400 m** stretch with no structures and no hero flora per 2 km of route; **≥20%** of each region area is a no-POI zone | Route sampling; POI density map | Negative space is what makes the next landmark legible [2][17]. |
| **N5 — key light** | Sun/key light **≥25° off** the initial forward axis; no bloom disc >10% of frame width; no hero silhouette within 10° of the sun | Spawn pose and 4 compass poses | The current spawn puts the sun dead centre and blows out the midground; the reference look keeps light as a direction, not a wall [1][5]. |
| **N6 — detail distance** | Ambient props only **≤120 m**; mid props **≤400 m**; heroes **≤1,200 m**; sky harbours **≤2,500 m** | Per-tier visibility cutoff | ABZÛ's readability came from simplifying small elements [5]; TotK's distant islands read as "specks of trash" until adjusted [8]. |
| **N7 — flight lane** | Keep **±20 m vertical** and **±12 m lateral** clear around the desire line; no object taller than 25% of the frame within 30 m of the camera | Ray/sphere cast along the route | The current arch crosses the lane; the player hits visual, not physical, clutter. |
| **N8 — colour budget** | One region tint per frame; no more than **3 glow anchors** visible within 150 m | Count emissive anchors | Art direction already limits glow to small points; the corridor screenshot shows the violation [18]. |

**Per-region budget.** A region is ~800 m of world (the `terrain2` diagonal
band period is ~802 m). In one region: 2–4 hero mountains, 1 sky-harbour at
most, 2–3 hamlets, 8–12 shrines, 1 silence gap of 400 m, and ≥20% no-POI area.
If a region needs a sixth hero to feel full, the answer is a bigger valley, not
another hero.

### 4.2 Density per hectare by altitude band

"Ground props" means ambient and mid flora placed on terrain. "Hero props"
means the tier that owns a silhouette. Density is counted only inside the
band's valid mask (slope, water, sightline); zero outside the mask.

| Band | Height (m) | Ground props / ha (in mask) | Hero props / ha | Structure spacing | Bare ground |
|---|---|---|---|---|---|
| **Valley floor** | 0–25 | **1,500–4,000** | **1–1.5** hero trees | Shrine 220–280 m; hamlet 600–900 m; pavilion 400–600 m | ≥65% |
| **Ridge air** | 25–90 | **200–600** | **0.1–0.2** rock/hero trees | Ridge shrine 500–700 m; aerie 600–900 m | ≥70% |
| **Alpine** | 90–150 | **20–60** | **0.02–0.05** lone heroes | Aerie 900–1,200 m; first flying house 600–900 m | ≥80% |
| **Summit** | 150–195 | **0–5** (lichen only) | **0** | Summit marker: 1 per hero peak | ≥95% |
| **High sky** | 195–280 | **0** (no ground) | 0 | Harbour 1 per ~6 km² (≥1,200 m apart); flying-house cluster 1 per 0.8 km² (250–400 m apart) | ≥95% open air |

Sanity checks:

- 1,500–4,000 props/ha = **0.15–0.4 props/m²**. A 100 × 100 m meadow holds
  1,500–4,000 tufts, not 20,000.
- 1–1.5 hero trees/ha = one hero every 65–100 m in a 100 m-wide band. That
  matches the existing art-direction rule of 1 per 60–120 m of valley [18],
  but the band is now 300–600 m wide, so heroes are *sparser per hectare* and
  read as landmarks.
- 220–280 m shrine spacing is the current beacon spacing (245 m) reused as a
  *route* rule rather than a global z-schedule. A route is any traversable
  line (river, ridge, thermal chain), not the centre of the map.

### 4.3 Sightline protection

| Law | Target | How to test |
|---|---|---|
| **S1 — approach cone** | Every POI has a **120° clear cone** from its primary approach bearing. No object taller than **25% of the POI height** inside 60 m of the cone. | Raycast from 20 bearings at the discovery radius; fail on blocker. |
| **S2 — valley section** | Primary valley half-width **≥150 m** (full width 300–600 m). Ridge crest subtends **8–20°** above eye level from the valley floor. | Cross-section at 50 m intervals; compute angle to crest. |
| **S3 — skyline gaps** | **15–35%** of the visible skyline is saddle/gap/open sky. No continuous wall >120° of bearing. | Panorama render; measure skyline segments. |
| **S4 — hero separation** | Hero peaks ≥**700 m** apart; nearest hero ≥**250 m** from the player's likely route; **2–4** hero peaks visible from any valley point. | Distance matrix on `heroPeaks`; visibility sample. |
| **S5 — sun discipline** | Key light **≥25°** off the initial forward axis; no hero silhouette within **10°** of the sun; sun disc **≤10%** of frame width. | Spawn render + 4 compass renders. |
| **S6 — fog by band** | Valley: near **250 m**, opaque **900 m**. Ridge: 350/1,200. Alpine: 500/1,600. Summit: 700/2,000. High sky: 1,000/2,800. Camera far **6,000 m**. | Read uniforms; screenshot at each band. |
| **S7 — LOD rings** | Ambient **120 m**; mid **400 m**; hero **1,200 m**; sky harbour **2,500 m**. | Draw-call and triangle counters. |
| **S8 — occlusion** | Hero peaks occlude each other **≤30%**; each summit has a distinct silhouette from at least **2 of 4** cardinal approaches. | Silhouette comparison from 4 directions. |

The current build fails S1, S2, S3, S5, S6 and S7 by construction: walls are
7–12 m from the centreline, fog is opaque at 205 m, and the camera far plane is
820.

### 4.4 Render and detail budget

The world gets bigger, so the budget must get *tighter*, not looser.

| Budget | Target |
|---|---|
| Visible triangles | ≤250k on desktop, ≤120k on mobile |
| Draw calls | ≤70 (instanced props count as 1 per species per ring) |
| Hero mountain mesh | 8k–20k tris, 1–3 LODs |
| Sky-harbour mesh | 6k–12k tris, 2 LODs |
| Flying house | 2k–4k tris, 2 LODs |
| Hamlet house | 1k–2k tris, 1 LOD + billboard |
| Shrine | 2k–4k tris, 2 LODs |
| Hero tree | 900–1,500 tris (art-direction budget) [18] |
| Mid tree | 150–350 tris |
| Groundcover | <50 tris, instanced |
| Frame rate | 60 fps desktop / 30 fps mobile at 390 × 844 |

The current camera far plane (820) and terrain ring (~450 m) must be replaced
by the S6/S7 values. Use fog to hide the ring, not to hide the world.

---

## 5. Scale hierarchy

The hierarchy must read from silhouette alone, before colour. The ship is the
reference ruler at **2.5 m**.

| Tier | Characteristic size | Height | Ratio to ship | Max on screen | Detail budget |
|---|---|---|---|---|---|
| **Mountain** | base **300–600 m** | **150–242 m** | 60–97× height | 4 | 8k–20k tris |
| **Sky-harbour** | span **120–160 m** | **50–70 m** | 20–28× height | 1 | 6k–12k tris |
| **Flying house** | span **20–28 m** | **18–26 m** | 7.2–10.4× height | 3 per cluster | 2k–4k tris |
| **Hamlet house** | span **10–16 m**; hamlet cluster **60–120 m** | **12–18 m** | 4.8–7.2× height | 7 houses | 1k–2k tris |
| **Shrine** | footprint **8–12 m** | **10–14 m** | 4–5.6× height | 1 | 2k–4k tris |
| **Hero tree** | canopy **7–12 m** | **7–11 m** | 2.8–4.4× height | 3 | 900–1,500 tris |
| **Mid tree** | canopy **3–6 m** | **4–7 m** | 1.6–2.8× height | 6 | 150–350 tris |
| **Groundcover** | **0.3–1.2 m** | **0.3–1.2 m** | 0.12–0.48× | field | <50 tris |
| **Ship (reference)** | **2.5 m** long | ~1.5 m | 1× | 1 | current |

Rules:

- **No tier may overlap the next by more than 20% in its characteristic
  dimension.** That is why the shrine is 10–14 m tall and the hero tree is
  7–11 m: the shrine is a built vertical, the tree is a soft canopy. The
  silhouette, not the size alone, carries the tier.
- **Never repeat a silhouette at two scales.** The hero tree, mid tree and
  groundcover are different proportions, not scaled copies (art direction §2)
  [18].
- **Distant heroes are exaggerated, not true-scale.** TotK's islands at true
  scale read as "specks of trash" from the ground [8]. A sky-harbour at 2 km
  must be **120–160 m** wide, not 20 m, or it will not read.
- **The mountain owns the horizon.** From the valley floor, a hero mountain
  should subtend **12–25°** of vertical angle at 700–1,200 m. If it subtends
  less than 8°, it is a hill, not a hero.

---

## 6. Altitude bands and what lives in each

The ceiling is raised from **22.5 m to 280 m**. The bands are exactly the
`terrain2` `ALTITUDE_BANDS`; this table is the content contract for each.

| Band | Height | Flight | Lives here | Density | Fog / visibility |
|---|---|---|---|---|---|
| **Valley floor** | 0–25 | Cruise 5–20 m; hover 2–6 m | River and fords, meadows, groundcover, hero trees, hamlet houses, shrines, drifting lights, river fauna | Ground 1,500–4,000/ha; heroes 1–2/ha; shrines 220–280 m; hamlets 600–900 m | 250 / 900 |
| **Ridge air** | 25–90 | Cruise 25–70 m; thermals begin | Ridge forests, wind-bent trees, cliff shrines, waterfalls, gliding fauna, first bridges between ridges | Ground 200–600/ha; heroes 0.1–0.2/ha; ridge shrines 500–700 m | 350 / 1,200 |
| **Alpine** | 90–150 | Cruise 60–120 m; thermal-assisted | Rock gardens, moss and lichen, lone hero trees, aerie outposts, first flying houses, cloud banks below | Ground 20–60/ha; heroes 0.02–0.05/ha; aeries 900–1,200 m | 500 / 1,600 |
| **Summit** | 150–195 | Cruise 120–190 m; strongest thermals | Bare rock, snow/cream light, summit beacons, a single marker per hero peak, no trees, no groundcover except lichen | Ground 0–5/ha; heroes 0; 1 marker per peak | 700 / 2,000 |
| **High sky** | 195–280 | Cruise 180–280 m; ceiling 280 | Sky-harbour (220–260 m), flying-house flotillas (200–240 m), cloud seas, sky creatures, no terrain collision | No ground props; harbour 1 per ~6 km²; flying clusters 1 per 0.8 km²; 1 flock per 1.5 km² | 1,000 / 2,800 |

Band rules:

1. **The valley is not the whole game.** A player who never climbs sees a
   beautiful river valley; a player who climbs sees the ridge, the alpine and
   the harbour. Both are complete sessions.
2. **Each band has one job.** Valley = society and route; ridge = traversal and
   risk; alpine = solitude and scale; summit = reward and vista; high sky =
   destination and wonder.
3. **No band borrows another's density.** No groundcover above 150 m; no
   hamlet above 90 m; no flying house below 60 m; no sky-harbour below 180 m.
4. **Thermals are the lift contract.** Keep the two `terrain2` thermals
   (summit shoulder, lake valley) and add one per hero peak and one per lake;
   strength 26–30 u/s², top 185 m (valley) or 272 m (summit). A thermal must be
   visible as a shimmer/column from 300 m.
5. **The ceiling is a soft wall, not a box.** At 280 m the world edge must be
   hidden by haze and a cloud-sea rim at 1,000–1,150 m, not by an invisible
   plane the player can see. Fog far at the ceiling is 2,800 m so the whole
   2,300 m map reads; the rim cloud sea hides the last 150 m.

---

## 7. POI tiers and discovery rules

Every place belongs to one tier. The tier decides visibility, discovery,
iconography and how many may share a screen.

| Tier | Examples | Visual range | Discovery | Map icon | Max on screen |
|---|---|---|---|---|---|
| **T0 — Horizon anchor** | Hero mountain summit, sky-harbour | 1,500–2,500 m | Line of sight at **600 m** | After discovery only | 2 |
| **T1 — Destination** | Shrine, hamlet, aerie | 600–900 m | **120 m** proximity or **300 m** line of sight | After discovery only | 2 |
| **T2 — Encounter** | Drifting-light cluster, sky-creature flock, thermal | 300–600 m | **60 m** proximity | No persistent icon | 3 |
| **T3 — Secret** | Hidden grove, cave shrine, cloud island | ≤150 m, or only when inside | **30 m** proximity | **Never** | 1 |

Discovery rules:

1. **No icon before discovery.** The minimap/atlas shows terrain and discovered
   places only. Undiscovered POIs are not drawn, not hinted, not counted.
2. **Line of sight matters.** A POI behind a ridge is not discovered by flying
   within 300 m of its map coordinate; the raycast must clear.
3. **Knowledge is the progression.** The atlas persists discoveries; it never
   grants speed, carry capacity or access. Outer Wilds' player-determined,
   mission-free progression is the model [10].
4. **One curiosity cue per POI.** At **1.5×** the discovery radius, a cue is
   visible: a light column, a bird spiral, a thermal shimmer, a lantern trail.
   The cue is the invitation; the icon is the reward.
5. **No quest markers.** The game never draws an arrow to an undiscovered
   place. The Bloom Run HUD is the only objective UI, and only while that mode
   is active (§8.2).
6. **Atlas entries are local knowledge.** Each entry records: name, tier,
   first-seen bearing, altitude band, silhouette thumbnail, and one sentence of
   lore. No waypoint spam; the atlas is a book, not a checklist.
7. **Discoveries are stable under world change.** Seasons, storms and the
   day/night palette may change what a place looks like; the player's knowledge
   of it does not reset [11].

---

## 8. The free-exploration loop

### 8.1 Player chooses, game invites

The default loop has no objective. It has **invitations**.

```
SEE  →  CHOOSE  →  TRAVERSE  →  DISCOVER  →  MARK  →  NEW INVITATION
```

- **SEE.** At any moment the game maintains **2–3 invitations** within **400 m**
  and **60°** of the view: a hero silhouette on the horizon, a drifting-light
  trail bending toward a POI, a creature flock circling a thermal, a lantern
  column at a shrine.
- **CHOOSE.** The player picks one, ignores all, or flies past. There is no
  timer, no fail state, no forced forward motion. Free flight stays exactly as
  it is (LD-027/28).
- **TRAVERSE.** The route is the gameplay: follow the river, climb the ridge,
  catch the thermal, thread the saddle. Terrain slope, wind and thermals are
  the resistance; the ship is never on rails.
- **DISCOVER.** Proximity + line of sight triggers the atlas entry and a cue
  payoff (a chime, a bloom, a map stroke). The POI does not grant power.
- **MARK.** The atlas records the place; the minimap gains one mark. The mark is
  knowledge, not a quest.
- **NEW INVITATION.** The world offers the next 2–3 visible things. The loop
  repeats at the player's pace.

Session shapes:

| Session | What happens | Target |
|---|---|---|
| **Drift** | 3–15 min of free flight, 2–5 discoveries, no objective | The default |
| **Climb** | 10–20 min to a summit or harbour, 1–2 T0 discoveries, thermal play | Optional |
| **Bloom Run** | 2–4 min chapter, 3 shrines, storm pressure, payout | Optional mode |

### 8.2 How Bloom Run survives

Bloom Run is **not** the default loop. It survives as an optional mode that
uses the same world and the same POIs:

- **Entry:** activate at any discovered shrine or sky-harbour. The atlas marks
  the nearest three shrines of the current chapter.
- **Rules:** unchanged from LD-031 — carry lights, deliver to three shrines,
  storm gusts scatter half the carry unless sheltered; no fail state; +12
  payout and a season bloom.
- **UI:** the quest HUD appears only in this mode. Outside it, the HUD is the
  atlas, the compass and the light counter; no "0/3".
- **World:** chapters use the same shrine anchors as free exploration, so a
  Bloom Run never creates a second map or a second set of places.
- **Why keep it:** it is the one loop that gives the world a clock and a
  destination without taking away free flight. It is a mode, not the spine.

### 8.3 Onboarding, adapted

The first 60 seconds (LD-034) keep their guarantee: three lights on the flight
path and a shrine ahead. The change is the target: the shrine must be a **T1
POI with a 120° clear approach cone**, visible from the spawn, not a generic
beacon at 368 m down a tube. The onboarding card still shows one goal; after
the first discovery it hands off to the atlas, not to a quest list.

---

## 9. What to cut from the corridor design

Cut means delete, not hide behind a toggle.

| Cut | Current implementation | Why | Replacement |
|---|---|---|---|
| **Z-only canyon** | `canyonCenter(z)`, `corridorHalf(z)`, `terrainHeight` as a function of `dx` | One axis, one route, walls always near | 2-D `terrain2.heightAt(x, z)`, primary valleys 300–600 m wide |
| **22.5 m ceiling** | `FLIGHT.ceiling` in `app.js` | The sky is a strip; no vertical play | `FLIGHT_CEILING = 280`; bands per §6 |
| **180 m landmark lattice** | `LANDMARK_SPACING = 180`, `LANDMARK_OFFSET = 90` | Regular spacing reads as a fence; every landmark is the same distance apart | Hero peaks ≥700 m, 2–4 visible, seeded but irregular |
| **245 m beacon stream** | `STREAM_DEFS.beacon` spacing 245 | A global 1-D schedule, not a route | Shrines 220–280 m along traversable routes; no global lattice |
| **300/365 m structure streams** | pavilion 300, bridge 365, ruins 365 | Same | Authored clusters: hamlets at fords, pavilions at viewpoints, bridges at crossings, ruins on ridges |
| **Fog opaque at 205 m** | terrain fade 58–205; prop fog 30–104 | Kills the midground and hides the new mountains | Fog 250/900 valley scaling to 1,000/2,800 sky; far plane 6,000 |
| **Universal groundcover** | every cell gets similar tufts/mushrooms | Density without differentiation = mud | Masked groundcover, 0 outside masks, 0 in sightline cones |
| **Centre-sun blowout** | sun and glow dominate the spawn frame | No silhouette can compete; eye has no path | Key light ≥25° off axis; sun disc ≤10% width; hero silhouettes clear of it |
| **Arch over the flight lane** | hero arch spans the lane | Visual clutter at the exact point the player must fly | Remove, or lift to ≥40 m clearance and move off the desire line |
| **Ship-scale mushrooms** | hero flora 6–12 m, arch ~ship height | Nothing reads as large | Hero tree 7–11 m is retained, but the mountain/harbour carry the scale; mid 4–7 m, ambient 0.3–1.2 m |
| **Follow-the-river single route** | river is the spine; minimap says "Follow the river" | One route, one discovery order | Three route families: river/ford, ridge/saddle, thermal chain |
| **Z-bucket fog-of-war minimap** | `minimap.js` z-bucket reveal | A 1-D map for a 1-D world | 2-D atlas: discovered discs on a painted map, no z-buckets |
| **Default quest HUD** | Bloom Run HUD is always on | Turns exploration into a checklist | HUD only in Bloom Run; atlas in free flight |

Keep: free-flight controls, the ship, region palettes, season bloom, drifting
lights, shrine ping, photo mode, Web Audio, meta/online layers, persistence,
and Bloom Run as a mode.

---

## 10. Build contract for the wave agents

### 10.1 LD-046 — terrain v2

- Implement `terrain2` defaults; do not change `WORLD_RADIUS`,
  `FLIGHT_CEILING`, `WATER_LEVEL` or the band edges without updating this doc.
- Carve **primary valleys 300–600 m wide** and **secondary valleys 120–250 m**
  into the height field. The current `terrain2` river channels are 6.4 m wide;
  they are water threads inside the valley, not the valley itself.
- Place hero peaks from `heroPeaks` with **≥700 m** centre-to-centre spacing;
  keep **2–4** visible from a valley point; summit at ~242 m.
- Expose placement queries: `heightAt`, `normalAt`, `slopeAt`,
  `waterDistanceAt`, `isBuildable`, `regionAt`, `thermalLiftAt`, plus
  `poiAnchor(kind, x, z)` and `routeAnchor(kind, z)` for the structure and
  exploration agents.
- Add a `valleyWidthAt(x, z)` query so flora can mask groundcover and
  structures can test sightlines.
- Raise the fog/far-plane contract per S6/S7; the terrain ring is 1.5 km at
  ground and 2.5 km at the ceiling, not 450 m.

### 10.2 LD-047 — flora v2

- Species tiers: hero tree 7–11 m, mid tree 4–7 m, groundcover 0.3–1.2 m.
  Keep the art-direction triangle budgets (900–1,500 / 150–350 / <50) [18].
- Place only inside masks: slope <0.5, water margin ≥3, band-specific species,
  no groundcover above 150 m.
- Hero spacing 60–120 m along valley bands; **max 5 hero trees per 400 m**;
  **0 props** inside a 120° POI approach cone within 60 m.
- Density per §4.2. Count per hectare, not per chunk.
- LOD rings: ambient 120 m, mid 400 m, hero 1,200 m. Instanced groundcover;
  no per-instance draw calls.
- Wind: one global field, shared by flora/fauna; no per-plant simulation on
  mobile.

### 10.3 LD-048 — structures v2

- Grammar: hamlet (3–7 houses), shrine, pavilion, bridge, ruin, aerie,
  flying house, sky-harbour. Each has a footprint, a height, a tier and a
  placement rule.
- Gates: `isBuildable` with slope ≤0.5, water margin ≥3, min height above
  water 0.8; no structure in a 120° approach cone; no structure in the flight
  lane (±20 m vertical, ±12 m lateral).
- Spacing per §4.2: shrines 220–280 m, hamlets 600–900 m, pavilions 400–600 m,
  aeries 900–1,200 m, flying-house clusters 250–400 m at 60–180 m altitude,
  sky-harbours ≥1,200 m apart at 180–260 m.
- Sky content: 1 harbour per ~6 km²; 1 flying-house cluster per 0.8 km².
  Buildings are 20–28 m span; harbours 120–160 m span. Exaggerate silhouette
  for distance (TotK's specks lesson [8]).
- No random scatter. Every anchor must pass the sightline test and record why
  it exists (ford, viewpoint, thermal, ridge saddle).

### 10.4 LD-049 — free exploration

- Atlas schema: `{ id, kind, tier, x, z, y, band, firstSeen, bearing,
  silhouette, lore, discovered }`; persist to the existing journey blob.
- Discovery: proximity + LOS + tier radius per §7; emit one event per first
  discovery; never emit a marker for an undiscovered POI.
- Invitations: 2–3 within 400 m / 60°; refresh when the player turns or
  discovers; no timers.
- HUD: atlas/compass/light counter in free flight; Bloom Run HUD only in mode.
- Bloom Run: entry at discovered shrine/harbour; 3 shrines; storm; +12; no
  second map.

### 10.5 LD-051 — flight and camera

- Ceiling 280; cruise 5–20 valley, 25–70 ridge, 60–120 alpine, 120–190 summit,
  180–280 sky.
- Thermals: use `thermalLiftAt`; 26–30 u/s²; top 185/272; visible cue.
- Camera: far 6,000; fog by band; FOV unchanged; chase camera must not clip
  terrain at 280 m over a 242 m summit.
- Speed: raise cruise/boost with valley width. Wind Waker's HD ship doubled its
  speed when the sea got big [14]; do the same for the sky, or the world will
  feel like a commute.

### 10.6 LD-052 — integration gate

The vertical slice must beat the shipping game side-by-side on all five:

1. **Vista count:** ≥3 distinct hero vistas in a 3-minute flight.
2. **POI density:** 4–8 discoveries in 15 minutes, with no marker to an
   undiscovered place.
3. **Traversal freedom:** a player can leave the river and reach a ridge,
   alpine or harbour without a scripted path.
4. **Frame budget:** 60 fps desktop / 30 fps mobile at 390 × 844; ≤70 draw
   calls; ≤250k visible tris.
5. **Negative space:** at 5 fixed poses, ≥65% bare valley ground, ≥85% open
   sky in the forward cone, ≤3 hero silhouettes.

### 10.7 Acceptance tests (copy into the PRs)

- **Scale test.** Park the ship 30 m from each tier and screenshot. Screen
  height order must be mountain > harbour > flying house > hamlet house >
  shrine > hero tree > mid > groundcover. Any inversion is a fail.
- **Density test.** Sample 10 random hectares per band. Counts must fall inside
  §4.2. Report min/median/max.
- **Sightline test.** For 20 POIs, raycast from the primary approach bearing at
  the discovery radius. No blocker >25% of POI height within 60 m.
- **Negative-space test.** Five fixed poses; count hero silhouettes (≤3), POIs
  (≤7), undiscovered icons (≤3), sky pixels (≥85% of forward cone).
- **Discovery test.** 15-minute scripted flight; 4–8 atlas entries; zero
  markers to undiscovered POIs.
- **Performance test.** `?stats=1` on desktop and 390 × 844 mobile; record
  draw calls, tris, fps; kill the run if it exceeds §4.4.

---

## 11. Open questions and follow-ups for LD-052

1. **Valley carving is not in `terrain2` yet.** The prototype has a river and
   cell peaks, but no explicit 300–600 m valley mask. LD-046 must add it; the
   density and sightline laws depend on it.
2. **Hero peak count.** `terrain2` seeds 9 hero peaks in a 2,300 m map. With
   ≥700 m spacing and 2–4 visible, that is plausible, but the 300 m cell peaks
   may crowd the horizon. Tune the mask so cell peaks read as ridge, not hero.
3. **Sky placement is ground-only.** `isBuildable` has no altitude variant.
   LD-048 needs a sibling query for cloud/thermal anchors and a "no-fly"
   clearance around harbours.
4. **Flora budget at 300–600 m valley width.** 1,500–4,000 props/ha is a lot of
   instances; confirm instancing and LOD rings before promising it on mobile.
5. **Art-direction tiers move.** Hero structures are 5–16 m today; v2 needs
   10–28 m. Update `docs/art-direction.md` §3 on merge, keeping the triangle
   and glow budgets [18].
6. **Bloom Run tuning.** Its 22 s storm period was a first guess; with 300–600 m
   valleys and faster cruise, re-tune warning length and scatter fraction.
7. **Atlas/minimap merge.** `minimap.js` still assumes z-buckets and
   `canyonCenter`. LD-049 and LD-052 must replace it with the 2-D atlas rather
   than layering a second map on top.
8. **Screenshot hygiene.** The three v2 evidence shots are staged with the
   debug teleport; keep a fixed-pose script so future teardowns are comparable.

---

## 12. Sources

All links below were fetched for this document on 2026-12-18. Quotes are
limited to the fetched text.

1. **GDC Vault — Designing Journey (Jenova Chen, GDC 2013)** —
   https://www.gdcvault.com/play/1017700/designing
2. **Adventure Gamers — GDC 2013: Designing Journey (talk recap, pp. 1–2)** —
   https://adventuregamers.com/article/designing_journey and
   https://adventuregamers.com/article/designing_journey?cp=2
3. **GDC Vault — The Art of Journey (Matt Nava, GDC 2013)** —
   https://gdcvault.com/play/1017799/The-Art-of
4. **GDC Vault — Creating the Art of ABZÛ (Matt Nava, GDC 2017)** —
   https://www.gdcvault.com/play/1024409/Creating-the-Art-of-ABZU
5. **80.lv — Interview with the Creative Director of ABZÛ (Matt Nava, 2016)** —
   https://80.lv/articles/interview-with-the-creative-director-of-abzu
6. **GDC Vault — Change and Constant: Breaking Conventions with The Legend of
   Zelda: Breath of the Wild (GDC 2017)** —
   https://gdcvault.com/play/1024562/Change-and-Constant-Breaking-Conventions
7. **GDAD Wiki — source summary of the BotW GDC 2017 talk (transcript-based)** —
   https://gdad.wiki/wiki/sources/source-botw-breaking-conventions-gdc-2017
8. **Nintendo — Ask the Developer Vol. 9, Tears of the Kingdom, Part 3: A world
   connected all the way to the skies (2023)** —
   https://www.nintendo.com/us/whatsnew/ask-the-developer-vol-9-the-legend-of-zelda-tears-of-the-kingdom-part-3/
9. **Nintendo — Ask the Developer Vol. 9, Tears of the Kingdom, Part 1: What to
   change, and what to keep (2023)** —
   https://www.nintendo.com/us/whatsnew/ask-the-developer-vol-9-the-legend-of-zelda-tears-of-the-kingdom-part-1/
10. **GDC Vault — Sparking Curiosity-Driven Exploration Through Narrative in
    Outer Wilds (Kelsey Beachum, GDC 2021)** —
    https://www.gdcvault.com/play/1027008/Independent-Games-Summit-Sparking-Curiosity
11. **Game Developer — See the 4D level design of Outer Wilds deconstructed at
    GDC 2020** —
    https://www.gamedeveloper.com/design/see-the-4d-level-design-of-i-outer-wilds-i-deconstructed-at-gdc-2020-
12. **Iwata Asks — The Legend of Zelda: The Wind Waker HD, page 3** —
    https://iwataasks.nintendo.com/interviews/wiiu/wind-waker/0/2/
13. **Iwata Asks — The Legend of Zelda: The Wind Waker HD, page 5:
    "Over-designed"** —
    https://iwataasks.nintendo.com/interviews/wiiu/wind-waker/0/4/
14. **Iwata Asks — The Legend of Zelda: The Wind Waker HD, page 6: "Pure
    Entertainment"** —
    https://iwataasks.nintendo.com/interviews/wiiu/wind-waker/0/5/
15. **GamesBeat — No Man's Sky procedural universe can't match your
    imagination (review, 2016)** —
    https://gamesbeat.com/no-mans-sky-procedural-universe-cant-match-your-imagination/
16. **Rock Paper Shotgun — Interview: No Man's Sky And Procedural Generation** —
    https://www.rockpapershotgun.com/interview-no-mans-sky-and-procedural-generation
17. **GDC Vault — Jim Brown, The Importance of Nothing: Using Negative Space in
    Level Design (slides PDF, GDC 2014)** —
    https://media.gdcvault.com/GDC2014/Presentations/Brown_Jim_Importance_Of_Nothing.pdf
18. **Lumen Drift art direction (LD-032)** — `docs/art-direction.md` in this
    repository: shape language, silhouette budget, tier sizes and glow limits.
19. **GDC Vault — Continuous World Generation in No Man's Sky (Innes
    McKendrick, GDC 2017)** —
    https://www.gdcvault.com/play/1024265/Continuous-World-Generation-in-No
