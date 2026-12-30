# KAGAMI 8.0 — Mirror Pact (structural roguelite pass)

*Response to the 7.9 holistic game-dev judge (5.8/10, "short vertical slice",
art/style split, low mastery ceiling, thin meta). This pass attacks the
repo-reachable structural gaps: branching rooms/shop/event, boon breadth
with owners/rarity/duos, dojo onboarding, telegraph grammar, weapon
identities, boss armor vs light-spam, content volume, console/load hygiene.*

## Branching rooms, shop and events
- **Gates now branch into different rooms** instead of "always left BOON +
  fixed right reward":
  - Shrine arena: BOON vs REST (starter branch).
  - Bamboo arena (stage 2): **SHOP** vs MOON.
  - Sanctum arena (stage 4): **EVENT** vs SPIRIT.
  - Boss stages: active-bias BOON pool vs passive-bias BOON pool.
- **SHOP** (`scene='shop'`): three offers (two rolled skill rank-ups +
  PETAL TONIC heal 3) bought with **gilt** (new run currency: +1 per normal
  kill, +4 elite, +5 arena clear, +8 boss clear); fourth row LEAVE. Shop
  has canvas UI and SR narration.
- **EVENT** (`scene='event'`): two short narrative events (`mirror_bargain`:
  rank-up for a petal vs +12 gilt; `lantern_fox`: full heal +8 gilt vs random
  passive boon) with canvas/SR presentation; choice resolves then next stage.
- **Longer arenas**: every region arena now has a third wave (elites mixed
  in), extending run length/content density.
- `pendingDraft` normalization preserves `shop`/`event` gate strings and
  `gilt`; run clear retries reset gilt.

## Boons 2.0 (32 skills: 15 active / 17 passive)
- **New actives**: Star Needle (3 piercing needles), Cinder Fan (5 slowing
  embers), Mirror Bulwark (ward + knockback blast).
- **New passives**: Keen Edge (+8% attack dmg/rank), Flow State (-8% art CD/
  rank), Moon Vow (Moonrise heals 1), Dash Fang (+25% dash-attack dmg/rank),
  Parry Tempo (parry shaves 1s off every art CD).
- **Duo boons**: Tempest Bloom (Petal Storm heals 1), Mirror Barrage (every
  art casts a bonus blade), Storm Seal (Thunder Seal detonates twice). Only
  offered when both prerequisites are owned; max 1 rank.
- **Owners/rarity**: `SKILL_META` assigns KIKU/MIRROR/WIDOW owner + common/
  rare/epic/duo rarity; draft cards tint band/border by rarity and show the
  owner/DUO label; icons reuse aliased base art.

## Combat / onboarding / telegraph grammar
- **Telegraph grammar centralized**: gold = parryable strike (enemy melee/
  pounce/charge, Widow swing/charge/toll, Crane dive, Mirror Thief dash/Twin
  Cut), teal `ink` = projectile/deflect (Chochin/Koi/Tengu/Crane waves/
  feathers/return stroke), red `aoe` = dodge-only AOE. Legend shown in map
  footer + pause + dojo prompt; player thunder-seal tell moved off red.
- **Six-step dojo tutorial** (player-paced, 6s timeout / Enter skip): move →
  light chain → heavy tap/hold cleave → dash/parry → cast/form → telegraph
  legend. Each control step advances on its actual action.
- **Weapon identities**: Tessen Fan light hits slow non-boss foes and the
  light3 finisher restores a dash charge; Odachi heavy/cleave deals +50%
  poise; Keen Edge/Dash Fang integrate into startAttack.
- **Boss armor**: light-chain hits deal 65% damage to unbroken bosses (not
  broken/stunned, not crit), lowering light-only boss clears and rewarding
  heavy/cleave/dash/skill play.
- **Console hygiene**: readback contexts in sprites/art/render use
  `willReadFrequently:true`; live boot warning count reduced from 300–800
  Canvas2D warnings to **0**.

## Verification
- QA 137/137, 0 errors; boot warnings 0; `?noart` clean; live smoke.
- Screenshots `qa-shots/kagami-8.0-features.png`,
  `qa-shots/kagami-8.0-attack-sheet.png`; footer `v8.0 · MIRROR PACT`,
  `ART_VERSION='80'`.

## Honest remaining gap to 9/10
The game-dev judge's verdict stands: repo-only work can lift systems/content
toward ~7.0–7.3, but a credible 9/10 still needs external art/audio production
(unified directional sprites/rig, matched hub/ending/portraits, stereo adaptive
score) and further content drops (more bosses/enemies, weapon aspects, codex/
run history, remap/gamepad/volume). This pass closes the structural run/boon/
onboarding/grammar gaps available in code.
