# PRIMAL RIFT — Backlog

Live task board for the game. One row per item; agents work only on items
explicitly assigned to them and never self-assign.

Status: `todo` · `claimed` · `in-progress` · `in-review` · `done` · `blocked`

Last updated: 2026-12-19

Design: [DESIGN-PROGRESSION.md](./DESIGN-PROGRESSION.md) is the progression and
run-structure plan (five-boss roster, 20-depth strata, doors, Threshold hub,
Pacts, economy, roadmap). The `Next` wave below comes from its roadmap.

---

## Workstreams

| WS | Name | Owner area |
|---|---|---|
| WS-1 | Engine & feel | loop, layers, input, HUD, tooling |
| WS-2 | Combat & elements | player kit, elements, reactions |
| WS-3 | Enemies & encounters | roster, AI, boss, hazards |
| WS-4 | Physics | ragdolls, impulses, props |
| WS-5 | Progression | boons, hub, meta, room types |
| WS-6 | Art | characters, silhouettes, theming |
| WS-7 | Audio | SFX, music |
| WS-8 | QA | harness, replays, balance |

---

## Items

| ID | Title | WS | Status | Owner |
|---|---|---|---|---|
| PR-001 | Foundation: modules, fixed-step loop, layered render, input buffer, HUD, test hooks | WS-1 | done | orchestrator |
| PR-002 | In-repo headless test harness (`scripts/smoke.mjs`) | WS-1 | todo | — |
| PR-003 | Arena props: pillars, rubble, breakables | WS-1 | todo | — |
| PR-004 | Options menu (shake, mute, pixel scale) | WS-1 | todo | — |
| PR-010 | Player controller: move, 3-hit chain, dash i-frames, cast | WS-2 | done | orchestrator |
| PR-011 | Six elements: distinct statuses, casts, feedback | WS-2 | done | orchestrator (agents blocked) |
| PR-012 | Element reactions (soak+shock, burn+gust, mark amp) | WS-2 | done | orchestrator |
| PR-013 | Heavy attack and charged cast | WS-2 | todo | — |
| PR-014 | Deflect/parry enemy projectiles with attacks | WS-2 | todo | — |
| PR-020 | Enemy FSM with wind-up telegraphs + attack token | WS-3 | done | orchestrator |
| PR-021 | Roster expansion: brute, wisp, shade, elite variants | WS-3 | done | enemies-agent |
| PR-022 | Boss: the Rift Warden (multi-phase) | WS-3 | done | orchestrator |
| PR-023 | Arena hazards: fire vents, collapsing floor | WS-3 | todo | — |
| PR-030 | Verlet ragdolls with constraints, walls, friction | WS-4 | done | orchestrator |
| PR-031 | Attacks and dashes punt corpses | WS-4 | done | orchestrator |
| PR-032 | Ragdoll-vs-ragdoll collision and pushable props | WS-4 | todo | — |
| PR-033 | Kill slow-motion and impact emphasis | WS-4 | done | orchestrator |
| PR-040 | Boons v1 (16 picks, 3 offered per chamber) | WS-5 | done | orchestrator |
| PR-041 | Threshold hub + persistent Sigils bought with Embers | WS-5 | done | progression-agent |
| PR-042 | Room types: elite, shop, rest, boss gate | WS-5 | done | progression-agent |
| PR-043 | Build synergy tags and set bonuses | WS-5 | todo | — |
| PR-050 | Procedural pixel art v1 (player, imps, floor, HUD) | WS-6 | done | orchestrator |
| PR-051 | Player character sheet and animation states | WS-6 | done | art-agent |
| PR-052 | Enemy silhouettes that read at a glance | WS-6 | done | art-agent |
| PR-053 | Per-depth arena theming | WS-6 | done | orchestrator |
| PR-060 | Synthesized SFX table | WS-7 | done | orchestrator |
| PR-061 | Adaptive music (layers per depth/combat) | WS-7 | done | audio-agent |
| PR-070 | Headless Playwright smoke run (boot → fight → boons → depth) | WS-8 | done | orchestrator |
| PR-071 | Deterministic replay regression tests | WS-8 | todo | — |
| PR-072 | Balance pass: enemy pressure is too low (bot cleared depth 3 at 85 HP) | WS-8 | todo | — |
| PR-080 | Hero/weapon framework + character select (Ember, Tide, Gale) | WS-2 | done | orchestrator |
| PR-081 | Ranged elemental casts (bolt, wave, spikes, vortex, chain, pull bolt) | WS-2 | done | orchestrator |
| PR-082 | Weapon evolution tiers (3 per run, announced) | WS-2 | done | orchestrator |
| PR-083 | Hero element vs. boon infusion identity (element boons now infuse, never replace) | WS-5 | done | orchestrator |
| PR-084 | Character-select portraits and hero-specific idle art | WS-6 | todo | — |
| PR-085 | Add Stone, Storm and Null heroes | WS-2 | todo | — |
| PR-086 | Per-weapon balance (bow/melee dps, kiting viability) | WS-8 | todo | — |
| PR-090 | Boss framework: data-driven `bosses.js` + shared Boss base (roadmap #1) | WS-3 | done | t3 thread |
| PR-091 | Threshold hub UI: tabs, Embers, two-press purchase (roadmap #2) | WS-5 | done | t3 thread |
| PR-092 | Room plan + door choice between chambers (roadmap #3) | WS-1 | done | t3 thread |
| PR-093 | Economy retune + save v2 migration (roadmap #4) | WS-5 | done | t3 thread + orchestrator |
| PR-094 | Cinder Colossus boss: vents, armor, overload (roadmap #5) | WS-3 | done | t3 thread |
| PR-095 | Tidebound Leviathan boss: flood, islands, spouts (roadmap #6) | WS-3 | done | t3 thread |
| PR-096 | Weapon evolution branches + keyboard choice UI (roadmap #7) | WS-2 | done | t3 thread |
| PR-097 | Attack feel: buffered chain, attack steering, finisher hitstop | WS-2 | done | orchestrator |
| PR-098 | Frame-time cuts: render at sim rate, half-res x2 light, glow skip | WS-1 | done | orchestrator |
| PR-099 | Tempest Sovereign boss (roadmap #10) | WS-3 | done | t3 thread |
| PR-100 | Pause menu with abandon-run + card/menu redesign | WS-6 | done | orchestrator |
| PR-101 | Card illustration system: motif library + unique rune medallions | WS-6 | done | orchestrator |
| PR-102 | Painted card illustrations via image model (blocked: API balance empty) | WS-6 | blocked | image gen |
| PR-103 | UX: tier-up replaces the boon offer; reward toast | WS-6 | done | orchestrator |
| PR-104 | UX: alternating rewards + auto-skip doors with no real choice | WS-6 | done | orchestrator |
| PR-105 | Victory flow: seal the Rift at depth 20, bank run, return to Threshold | WS-1 | done | orchestrator |
| PR-106 | Stone hero: Earth gauntlets, heavy poise chain, fist art | WS-2 | done | orchestrator |
| PR-107 | Hollow Sovereign final boss (roadmap #10 complete) | WS-3 | done | t3 thread |
| PR-108 | Storm hero: Lightning arc wand, ranged chain identity | WS-2 | done | orchestrator |
| PR-109 | Null hero: Void rift scythe, wide reaping arcs (roster complete) | WS-2 | done | orchestrator |
| PR-110 | Pact of the Rift: 7 difficulty modifiers, Heat multiplier, Threshold tab | WS-5 | done | orchestrator |
| PR-111 | Monster overhaul: signature move sets, 4 new foes, group tactics | WS-3 | done | t3 thread |
| PR-112 | Player verbs: heavy attack, Rift Charge, per-hero special + ultimate | WS-2 | done | t3 thread |
| PR-113 | Room events + elemental hazards | WS-1 | done | t3 thread |
| PR-114 | VFX and juice overhaul | WS-6 | done | t3 thread |
| PR-115 | Combat feel pass: anticipation/follow-through, layered slash wake, rim hit flash, hold-to-attack | WS-2 | done | orchestrator |
| PR-116 | Mobile: touch stick + action buttons, menu touch bar, responsive layout | WS-1 | done | orchestrator |
| PR-117 | Ambient life motes per chamber (pixel-taste: life everywhere) | WS-6 | done | orchestrator |
| PR-118 | Touch controls as a DOM overlay with real tap sizes + reliable rotate prompt | WS-1 | done | orchestrator |
| PR-119 | Stamina economy (spam costs, winded state) + brighter arena lighting | WS-2 | done | orchestrator |
| PR-120 | First-run title screen + steeper difficulty curve | WS-1 | done | orchestrator |
| PR-121 | Duo boons: tag-pair combos with a dedicated rarity | WS-5 | done | orchestrator |
| PR-122 | Hades-style combat pressure: multi-attacker tokens, poise decay, 2-dash kit, Death Defiance, leaner healing | WS-2 | done | orchestrator |

---

> **Blocked:** subagent sessions cannot run while OpenCode Go is the active
> provider ("Switch to an OpenCode Go model to keep going"). The four items
> above stay assigned; the orchestrator continues them solo until a compatible
> model is selected.

## Active agents

Wave 1 complete: elements, enemies, progression, audio and art all landed and
were integrated. No agents active.

## Log

- **2026-12-19 (wave 1 done)** — SubQ-model agent wave completed:
  - enemies-agent: sentinel (directional shield) and charger (anti-kite dash),
    elite affixes (volatile/swift/armored), follow-up combos, retreats,
    flanking, enrage; seeded deterministic AI.
  - progression-agent: 32 weighted boons with tag synergy, 8 Sigils and the
    Ember meta economy, room-type scheduler.
  - audio-agent: adaptive layered music (drone/pulse/arp/boss) plus six cues,
    wired into main + boss.
  - art-agent: distinct Ember/Tide/Gale silhouettes, refined enemy looks,
    tier glow, fallback riftling.
  Integration: wave pool includes the new foes, element boons now infuse
  instead of replacing the hero element, epic rarity color added. Headless
  suite passes: all three hero kits connect, Gale run reaches depth 4 with a
  tier-2 weapon, Warden clears phases 1→2→3, zero page errors.

- **2026-12-19 (later)** — Second agent wave tried after the user reported the
  provider error gone; all four subagents (art, enemies, progression, audio)
  failed again with "OpenCode Go is active. Switch to an OpenCode Go model to
  keep going." No files written. Orchestrator continued solo: per-depth arena
  theming (7 palettes driving floor, walls, glyph, braziers, fissures and the
  light-map ambient), verified headlessly with no page errors.
- **2026-12-19 (later)** — Combat identity v2: hero/weapon framework and
  character select (Ember = close blade, Tide = mid spear, Gale = long bow);
  ranged elemental casts; three-tier weapon evolution. Ragdoll corpses parked
  (`ragdollsEnabled = false`) since they didn't match monster silhouettes.
  Headless checks: all three kits damage and kill a dummy, Gale run reached
  depth 4 with a tier-2 weapon, no page errors.
- **2026-12-19 (later)** — Orchestrator continued solo: elemental reactions
  (conduct / firestorm / mud / detonate) wired into damage; enemy reach and
  strike lunge tuned (bot now ends the 3-depth run at ~80 HP); Rift Warden boss
  added with three phases, telegraphed slam/volley/charge/beam/summon, a boss
  HUD bar, and a slow-motion death. Headless boss fight passes (phases 1→2→3,
  kill, no page errors).
- **2026-12-19 (later)** — First agent wave failed to start: all four subagent
  sessions errored with "OpenCode Go is active. Switch to an OpenCode Go model
  to keep going." No files were written. Items moved to `blocked`; orchestrator
  continues solo: combat reactions + enemy pressure tuning.
- **2026-12-19** — Foundation landed: playable chamber loop with waves, boons,
  depth progression, ragdoll deaths, HUD, synth SFX, and a passing headless
  smoke run (boot → 26 kills → 2 boons → depth 3, no page errors). First agent
  wave dispatched (elements, enemies, progression, art).
