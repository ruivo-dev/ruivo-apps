# Lumen Drift — Open World v2

Decision date: 2026-12-18. The corridor game (LD-001..LD-043) shipped to
v0.21.0. The player verdict: exploration feels forced, assets read flat
except the ship, structures sit wrong, and the map needs to be *big* —
bigger mountains, higher flight, huge things in the sky.

This wave keeps what works (free-flight controls from LD-027/28, Bloom Run
loop as an optional mode, meta/online layers, the Pi API) and rebuilds the
world layer around it. Prototypes land beside the shipping game; the
integration ticket (LD-052) is the only one allowed to replace it.

## Tickets

| ID | Work | Owner branch |
|----|------|--------------|
| LD-044 | Professional design research + vision (`docs/open-world-design.md`) | ws30-design |
| LD-045 | Engine decision with benchmarks (Three r187 vs Babylon vs PlayCanvas vs Godot); may recommend `lumen-drift-v2` on a new engine | ws31-engine |
| LD-046 | Terrain v2 prototype: open 2D map, big mountains, raised ceiling, chunked streaming, placement queries | ws32-world |
| LD-047 | Flora v2: detailed hero species, rule-based density, LOD rings, wind | ws33-flora |
| LD-048 | Structures v2 grammar + flying houses / sky-harbour at altitude | ws34-structures |
| LD-049 | Free-exploration loop: discovery atlas, vistas, player-chosen goals | ws35-explore |
| LD-050 | CC0 online asset library: sourcing, licenses, cleanup, LOD tooling | ws33-flora |
| LD-051 | Flight/camera v2: altitude bands, thermals, camera+fog scaling | ws32-world |
| LD-052 | Vertical slice integration (gate: beats the shipping game side-by-side) | unclaimed until wave 1 reports |

## Non-negotiable constraints

- Browser only, smooth on a mid-range phone at 390x844 (the LD-033 budget
  and `?stats=1` instrumentation carry over).
- Free flight stays: no forced forward motion, ever.
- Offline-safe: online layer remains optional (LD-008).
- Rich ≠ cluttered: negative space and sightlines are design features;
  groundcover noise outside its masks is a bug.
- Structures obey the terrain: slope, water, spacing and sightline rules
  decide placement; random scatter is banned.
- Scale hierarchy must read instantly: mountain > sky-harbour/flying
  house > hamlet houses > shrines > player ship.
- Licensed assets only (CC0 or equivalent), with license notes in-repo.
