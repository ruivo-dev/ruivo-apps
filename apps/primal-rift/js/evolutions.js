// Weapon evolution branches: the tier-2 / tier-3 tree chosen after boss kills.
//
// Design source: docs/primal-rift/DESIGN-PROGRESSION.md section 4.4.
//
// A node is pure data:
//   { id, hero, tier, parent, children, name, desc, tag, apply(player) }
//
// `apply` is deliberately conservative. It only touches fields the Player
// already owns:
//   * player.chain entries (always copied per instance first, so HEROES is
//     never mutated),
//   * player.stats.* (dmgMul, crit, dashRegen, lifesteal, speedMul, ...),
//   * documented flags, collected in player.evoFlags.
//
// The flags are the contract with the combat code. Nothing in this module
// reads them; player.js / main.js consume them once the orchestrator wires the
// tree in. docs/primal-rift/weapon-evolutions.md lists every flag and the
// exact hook for each one.
//
// Determinism: no Math.random, no clocks, no I/O. The same player state plus
// the same id always produces the same result.

// ---------------------------------------------------------------------------
// small helpers shared by the apply functions
// ---------------------------------------------------------------------------

// Copy chain entries before mutating. HEROES[*].chain is shared by every
// Player instance, so a branch must never write through to it.
function chain(p) {
  if (!Array.isArray(p.chain)) return [];
  p.chain = p.chain.map((c) => ({ ...c }));
  return p.chain;
}

function stats(p) {
  return p.stats || (p.stats = {});
}

function flags(p) {
  return p.evoFlags || (p.evoFlags = {});
}

function addFlag(p, key, n) {
  const f = flags(p);
  f[key] = (f[key] || 0) + n;
}

function maxFlag(p, key, n) {
  const f = flags(p);
  f[key] = Math.max(f[key] || 0, n);
}

function eachChain(p, fn) {
  const ch = chain(p);
  for (let i = 0; i < ch.length; i++) fn(ch[i], i, ch);
  return ch;
}

function finisher(p) {
  const ch = chain(p);
  return ch.length ? ch[ch.length - 1] : null;
}

// ---------------------------------------------------------------------------
// the tree
// ---------------------------------------------------------------------------

export const EVOLUTION_TREE = {
  ember: {
    hero: 'ember',
    name: 'EMBER',
    weapon: 'Cinderblade',
    roots: ['ember_blazing', 'ember_duelist'],
    nodes: {
      // ---- tier 2 ---------------------------------------------------------
      ember_blazing: {
        id: 'ember_blazing', hero: 'ember', tier: 2, parent: null,
        children: ['ember_phoenix', 'ember_reaper'],
        name: 'Blazing Edge', tag: 'burn',
        desc: 'Wider cuts, longer reach, +15% damage. Burn spreads to foes near the hit.',
        apply(p) {
          eachChain(p, (c) => { c.arc *= 1.45; c.reach *= 1.06; });
          stats(p).dmgMul *= 1.15;
          addFlag(p, 'burnPower', 1);
          flags(p).burnSpread = true;
        },
      },
      ember_duelist: {
        id: 'ember_duelist', hero: 'ember', tier: 2, parent: null,
        children: ['ember_executioner', 'ember_mirror'],
        name: "Duelist's Edge", tag: 'poise',
        desc: 'Narrower, longer cuts. +10% crit and the finisher breaks 30% more poise.',
        apply(p) {
          eachChain(p, (c) => { c.arc *= 0.78; c.reach *= 1.12; });
          stats(p).crit += 0.10;
          maxFlag(p, 'finisherPoiseMul', 1.3);
        },
      },

      // ---- tier 3, from Blazing Edge --------------------------------------
      ember_phoenix: {
        id: 'ember_phoenix', hero: 'ember', tier: 3, parent: 'ember_blazing',
        children: [],
        name: 'Phoenix Fang', tag: 'burn',
        desc: 'The finisher is 20% stronger and detonates burn in a 30 px burst.',
        apply(p) {
          const c = finisher(p);
          if (c) c.dmg *= 1.2;
          maxFlag(p, 'detonateBurn', 30);
        },
      },
      ember_reaper: {
        id: 'ember_reaper', hero: 'ember', tier: 3, parent: 'ember_blazing',
        children: [],
        name: 'Ashen Reaper', tag: 'leech',
        desc: 'Burn ticks heal you for 1%. The finisher executes foes below 15% health.',
        apply(p) {
          stats(p).lifesteal += 0.02;
          maxFlag(p, 'burnHeal', 0.01);
          maxFlag(p, 'executeBelow', 0.15);
        },
      },

      // ---- tier 3, from Duelist's Edge ------------------------------------
      ember_executioner: {
        id: 'ember_executioner', hero: 'ember', tier: 3, parent: 'ember_duelist',
        children: [],
        name: 'Executioner', tag: 'mark',
        desc: 'Crits deal ×2.2 instead of ×1.8. +8% crit chance.',
        apply(p) {
          stats(p).crit += 0.08;
          maxFlag(p, 'critMul', 2.2);
        },
      },
      ember_mirror: {
        id: 'ember_mirror', hero: 'ember', tier: 3, parent: 'ember_duelist',
        children: [],
        name: 'Mirror Blade', tag: 'mobility',
        desc: 'A dash through an enemy refunds the dash; the next hit always crits.',
        apply(p) {
          stats(p).dashRegen *= 0.9;
          flags(p).dashRefund = true;
          flags(p).dashCrit = true;
        },
      },
    },
  },

  tide: {
    hero: 'tide',
    name: 'TIDE',
    weapon: 'Tidal Trident',
    roots: ['tide_deepcurrent', 'tide_riptide'],
    nodes: {
      // ---- tier 2 ---------------------------------------------------------
      tide_deepcurrent: {
        id: 'tide_deepcurrent', hero: 'tide', tier: 2, parent: null,
        children: ['tide_abyssal', 'tide_maelstrom'],
        name: 'Deepcurrent', tag: 'chain',
        desc: 'Thrusts reach further and pierce one more target. Soak lasts 1 s longer.',
        apply(p) {
          eachChain(p, (c) => {
            c.pierce = (c.pierce || 0) + 1;
            c.reach *= 1.08;
          });
          addFlag(p, 'soakBonus', 1.0);
        },
      },
      tide_riptide: {
        id: 'tide_riptide', hero: 'tide', tier: 2, parent: null,
        children: ['tide_undertow', 'tide_leviathan'],
        name: 'Riptide', tag: 'poise',
        desc: '+15% reach. Every hit pulls foes 100 px toward you.',
        apply(p) {
          eachChain(p, (c) => { c.reach *= 1.15; });
          maxFlag(p, 'finisherPull', 100);
        },
      },

      // ---- tier 3, from Deepcurrent --------------------------------------
      tide_abyssal: {
        id: 'tide_abyssal', hero: 'tide', tier: 3, parent: 'tide_deepcurrent',
        children: [],
        name: 'Abyssal Fang', tag: 'chain',
        desc: 'Soaked foes take +25%. Your cast leaves a lingering pool.',
        apply(p) {
          addFlag(p, 'soakedAmp', 0.25);
          flags(p).castPool = true;
          stats(p).dmgMul *= 1.05;
        },
      },
      tide_maelstrom: {
        id: 'tide_maelstrom', hero: 'tide', tier: 3, parent: 'tide_deepcurrent',
        children: [],
        name: 'Maelstrom Point', tag: 'poise',
        desc: 'The finisher sweeps a full 360° and pulls foes 120 px.',
        apply(p) {
          const c = finisher(p);
          if (c) { c.arc = Math.PI * 2; c.reach *= 1.1; }
          maxFlag(p, 'finisherPull', 120);
          flags(p).finisher360 = true;
        },
      },

      // ---- tier 3, from Riptide ------------------------------------------
      tide_undertow: {
        id: 'tide_undertow', hero: 'tide', tier: 3, parent: 'tide_riptide',
        children: [],
        name: 'Undertow', tag: 'guard',
        desc: 'Pulled foes that are soaked are mired in mud (+30 px pull).',
        apply(p) {
          flags(p).mudOnPull = true;
          addFlag(p, 'finisherPull', 30);
        },
      },
      tide_leviathan: {
        id: 'tide_leviathan', hero: 'tide', tier: 3, parent: 'tide_riptide',
        children: [],
        name: "Leviathan's Reach", tag: 'chain',
        desc: 'The finisher is 25% longer and launches a piercing wave.',
        apply(p) {
          const c = finisher(p);
          if (c) c.reach *= 1.25;
          flags(p).finisherWave = true;
        },
      },
    },
  },

  gale: {
    hero: 'gale',
    name: 'GALE',
    weapon: 'Storm Bow',
    roots: ['gale_recurve', 'gale_stormstring'],
    nodes: {
      // ---- tier 2 ---------------------------------------------------------
      gale_recurve: {
        id: 'gale_recurve', hero: 'gale', tier: 2, parent: null,
        children: ['gale_tempest', 'gale_windrunner'],
        name: 'Gale Recurve', tag: 'mobility',
        desc: 'The finisher fires one extra arrow. +10% move speed.',
        apply(p) {
          const c = finisher(p);
          if (c) c.shots = (c.shots || 1) + 1;
          stats(p).speedMul *= 1.10;
        },
      },
      gale_stormstring: {
        id: 'gale_stormstring', hero: 'gale', tier: 2, parent: null,
        children: ['gale_thunderclap', 'gale_voidshot'],
        name: 'Stormstring', tag: 'chain',
        desc: 'Arrows reach further, pierce, chain once at 40% and apply shock.',
        apply(p) {
          eachChain(p, (c) => {
            c.reach *= 1.08;
            c.pierce = (c.pierce || 0) + 1;
          });
          maxFlag(p, 'chainShot', 0.4);
          flags(p).shockOnHit = true;
        },
      },

      // ---- tier 3, from Gale Recurve -------------------------------------
      gale_tempest: {
        id: 'gale_tempest', hero: 'gale', tier: 3, parent: 'gale_recurve',
        children: [],
        name: 'Tempest Longbow', tag: 'chain',
        desc: 'Every arrow gains one shot; arrows split into two on hit.',
        apply(p) {
          eachChain(p, (c) => { c.shots = (c.shots || 1) + 1; });
          maxFlag(p, 'splitOnHit', 2);
        },
      },
      gale_windrunner: {
        id: 'gale_windrunner', hero: 'gale', tier: 3, parent: 'gale_recurve',
        children: [],
        name: 'Windrunner', tag: 'mobility',
        desc: 'Dashing resets the finisher and leaves a gust. Dash recharges 15% faster.',
        apply(p) {
          stats(p).dashRegen *= 0.85;
          flags(p).dashResetFinisher = true;
          flags(p).dashGust = true;
        },
      },

      // ---- tier 3, from Stormstring --------------------------------------
      gale_thunderclap: {
        id: 'gale_thunderclap', hero: 'gale', tier: 3, parent: 'gale_stormstring',
        children: [],
        name: 'Thunderclap', tag: 'chain',
        desc: 'Every third arrow calls a lightning strike.',
        apply(p) {
          maxFlag(p, 'everyNthLightning', 3);
        },
      },
      gale_voidshot: {
        id: 'gale_voidshot', hero: 'gale', tier: 3, parent: 'gale_stormstring',
        children: [],
        name: 'Voidshot', tag: 'mark',
        desc: 'Arrows mark foes; marked foes take +25% from you. +5% damage.',
        apply(p) {
          stats(p).dmgMul *= 1.05;
          flags(p).markOnHit = true;
          maxFlag(p, 'markedAmp', 0.25);
        },
      },
    },
  },
};

export const EVOLUTION_HEROES = ['ember', 'tide', 'gale'];

const EVO_BY_ID = new Map();
for (const heroId of EVOLUTION_HEROES) {
  const tree = EVOLUTION_TREE[heroId];
  for (const id of Object.keys(tree.nodes)) EVO_BY_ID.set(id, tree.nodes[id]);
}

export function evolutionById(id) {
  return EVO_BY_ID.get(id) || null;
}

// The two choices a player should see for `tier`.
//
// tier 2: the hero's two roots.
// tier 3: the two children of the tier-2 branch the player already owns. With
//         no root owned it previews the first root's children; taken ids are
//         always filtered out, so the result is 2 (or fewer once one is taken).
export function optionsFor(heroId, tier, takenIds = []) {
  const tree = EVOLUTION_TREE[heroId];
  if (!tree) return [];
  const taken = new Set(takenIds || []);

  let pool;
  if (tier <= 2) {
    pool = tree.roots.slice();
  } else {
    const ownedRoots = tree.roots.filter((id) => taken.has(id));
    const roots = ownedRoots.length ? ownedRoots : tree.roots.slice(0, 1);
    pool = [];
    for (const rootId of roots) {
      const root = tree.nodes[rootId];
      if (root) pool.push(...root.children);
    }
  }

  const out = [];
  for (const id of pool) {
    if (taken.has(id)) continue;
    out.push(tree.nodes[id]);
    if (out.length === 2) break;
  }
  return out;
}

// Apply one branch to a live player.
//
// Returns { ok, evo } and refuses unknown ids, cross-hero picks, duplicates and
// tier-3 nodes whose tier-2 parent is not owned. On success it also records the
// id in player.evoIds (a documented flag; see the integration doc).
export function applyEvolution(player, id) {
  const evo = EVO_BY_ID.get(id);
  if (!evo) return { ok: false, evo: null, reason: 'unknown' };
  if (!player) return { ok: false, evo: null, reason: 'no-player' };
  if (player.heroId && player.heroId !== evo.hero) return { ok: false, evo: null, reason: 'hero' };

  if (!Array.isArray(player.evoIds)) player.evoIds = [];
  if (player.evoIds.includes(id)) return { ok: false, evo: null, reason: 'owned' };
  if (evo.parent && !player.evoIds.includes(evo.parent)) {
    return { ok: false, evo: null, reason: 'parent' };
  }

  evo.apply(player);
  player.evoIds.push(id);
  return { ok: true, evo };
}
