// Boons: the Hades-style reward picks between chambers. Pure data + apply
// functions, so a run's build is just the list of ids it collected.
//
// Every boon carries a rarity (common / rare / element / epic) and a build tag
// (burn / chain / poise / mobility / leech / mark / guard). The tag is what
// offerBoons uses to nudge later picks toward the build a run is already
// leaning into; the rarity decides how often a card shows up at all.

export const BOONS = [
  // ---- common ------------------------------------------------------------
  { id: 'ember_heart', name: 'Ember Heart', rarity: 'common', tag: 'guard', desc: '+25 max health. Heal 25.', apply: (p) => { p.maxHp += 25; p.hp = Math.min(p.maxHp, p.hp + 25); } },
  { id: 'fleetfoot', name: 'Fleetfoot', rarity: 'common', tag: 'mobility', desc: '+12% move speed.', apply: (p) => { p.stats.speedMul *= 1.12; } },
  { id: 'keen_edge', name: 'Keen Edge', rarity: 'common', tag: 'poise', desc: '+15% damage.', apply: (p) => { p.stats.dmgMul *= 1.15; } },
  { id: 'quickstep', name: 'Quickstep', rarity: 'common', tag: 'mobility', desc: 'Dash recharges 25% faster.', apply: (p) => { p.stats.dashRegen *= 0.75; } },
  { id: 'attunement', name: 'Attunement', rarity: 'common', tag: 'chain', desc: 'Casts 20% faster.', apply: (p) => { p.stats.castCdMul *= 0.8; } },
  { id: 'tectonic_grip', name: 'Tectonic Grip', rarity: 'common', tag: 'poise', desc: '+25% knockback.', apply: (p) => { p.stats.knockMul *= 1.25; } },
  { id: 'warding_sigil', name: 'Warding Sigil', rarity: 'common', tag: 'guard', desc: 'Take 6% less damage.', apply: (p) => { p.stats.armor = 1 - (1 - (p.stats.armor || 0)) * 0.94; } },
  { id: 'cinder_grip', name: 'Cinder Grip', rarity: 'common', tag: 'burn', desc: '+8% damage. Your flames bite deeper.', apply: (p) => { p.stats.dmgMul *= 1.08; } },
  { id: 'hunter_eye', name: 'Hunter Eye', rarity: 'common', tag: 'mark', desc: '+6% crit chance.', apply: (p) => { p.stats.crit += 0.06; } },
  { id: 'streaming_edge', name: 'Streaming Edge', rarity: 'common', tag: 'mobility', desc: '+6% move speed. Dash recharges 10% faster.', apply: (p) => { p.stats.speedMul *= 1.06; p.stats.dashRegen *= 0.9; } },

  // ---- rare --------------------------------------------------------------
  { id: 'fracture_point', name: 'Fracture Point', rarity: 'rare', tag: 'mark', desc: '+12% crit chance.', apply: (p) => { p.stats.crit += 0.12; } },
  { id: 'rift_step', name: 'Rift Step', rarity: 'rare', tag: 'mobility', desc: '+1 dash charge.', apply: (p) => { p.stats.maxDash++; p.dash.max++; p.dash.charges++; } },
  { id: 'sanguine_rune', name: 'Sanguine Rune', rarity: 'rare', tag: 'leech', desc: 'Heal 8% of damage dealt.', apply: (p) => { p.stats.lifesteal += 0.08; } },
  { id: 'iron_skin', name: 'Iron Skin', rarity: 'rare', tag: 'guard', desc: 'Take 15% less damage.', apply: (p) => { p.stats.armor = 1 - (1 - (p.stats.armor || 0)) * 0.85; } },
  { id: 'pyre_heart', name: 'Pyre Heart', rarity: 'rare', tag: 'burn', desc: '+22% damage. The fire spreads.', apply: (p) => { p.stats.dmgMul *= 1.22; } },
  { id: 'voltaic_coil', name: 'Voltaic Coil', rarity: 'rare', tag: 'chain', desc: 'Casts 18% faster. +8% damage.', apply: (p) => { p.stats.castCdMul *= 0.82; p.stats.dmgMul *= 1.08; } },
  { id: 'quake_fist', name: 'Quake Fist', rarity: 'rare', tag: 'poise', desc: '+35% knockback. +6% damage.', apply: (p) => { p.stats.knockMul *= 1.35; p.stats.dmgMul *= 1.06; } },
  { id: 'void_lens', name: 'Void Lens', rarity: 'rare', tag: 'mark', desc: '+10% crit chance. Marks linger.', apply: (p) => { p.stats.crit += 0.1; } },
  { id: 'bloodpact', name: 'Bloodpact', rarity: 'rare', tag: 'leech', desc: 'Heal 5% of damage dealt. +10 max health.', apply: (p) => { p.stats.lifesteal += 0.05; p.maxHp += 10; p.hp = Math.min(p.maxHp, p.hp + 10); } },

  // ---- element -----------------------------------------------------------
  { id: 'wildfire', name: 'Wildfire', rarity: 'element', tag: 'burn', element: 'fire', desc: 'Infuse Fire. Your hits burn and spread.', apply: (p) => { p.infuse = 'fire'; } },
  { id: 'tidecall', name: 'Tidecall', rarity: 'element', tag: 'chain', element: 'water', desc: 'Infuse Water. Your hits soak and conduct.', apply: (p) => { p.infuse = 'water'; } },
  { id: 'stonewake', name: 'Stonewake', rarity: 'element', tag: 'poise', element: 'earth', desc: 'Infuse Earth. Your hits break poise.', apply: (p) => { p.infuse = 'earth'; } },
  { id: 'gale_bind', name: 'Gale Bind', rarity: 'element', tag: 'mobility', element: 'wind', desc: 'Infuse Wind. Your hits hurl foes.', apply: (p) => { p.infuse = 'wind'; } },
  { id: 'storm_seed', name: 'Storm Seed', rarity: 'element', tag: 'chain', element: 'lightning', desc: 'Infuse Lightning. Your hits chain.', apply: (p) => { p.infuse = 'lightning'; } },
  { id: 'null_pact', name: 'Null Pact', rarity: 'element', tag: 'mark', element: 'void', desc: 'Infuse Void. Your hits mark foes.', apply: (p) => { p.infuse = 'void'; } },

  // ---- epic --------------------------------------------------------------
  { id: 'phoenix_core', name: 'Phoenix Core', rarity: 'epic', tag: 'burn', desc: '+30% damage. +20 max health, heal 20.', apply: (p) => { p.stats.dmgMul *= 1.3; p.maxHp += 20; p.hp = Math.min(p.maxHp, p.hp + 20); } },
  { id: 'storm_heart', name: 'Storm Heart', rarity: 'epic', tag: 'chain', desc: '+1 dash charge. Casts 25% faster.', apply: (p) => { p.stats.maxDash++; p.dash.max++; p.dash.charges++; p.stats.castCdMul *= 0.75; } },
  { id: 'colossus', name: 'Colossus', rarity: 'epic', tag: 'poise', desc: '+40% knockback. Take 12% less damage. +20 max health.', apply: (p) => { p.stats.knockMul *= 1.4; p.stats.armor = 1 - (1 - (p.stats.armor || 0)) * 0.88; p.maxHp += 20; p.hp = Math.min(p.maxHp, p.hp + 20); } },
  { id: 'crimson_feast', name: 'Crimson Feast', rarity: 'epic', tag: 'leech', desc: 'Heal 10% of damage dealt.', apply: (p) => { p.stats.lifesteal += 0.1; } },
  { id: 'executioner', name: 'Executioner', rarity: 'epic', tag: 'mark', desc: '+20% crit chance.', apply: (p) => { p.stats.crit += 0.2; } },
  { id: 'aegis_eternal', name: 'Aegis Eternal', rarity: 'epic', tag: 'guard', desc: 'Take 25% less damage.', apply: (p) => { p.stats.armor = 1 - (1 - (p.stats.armor || 0)) * 0.75; } },
  { id: 'gale_force', name: 'Gale Force', rarity: 'epic', tag: 'mobility', desc: '+25% move speed. +1 dash charge.', apply: (p) => { p.stats.speedMul *= 1.25; p.stats.maxDash++; p.dash.max++; p.dash.charges++; } },
];

// How often each rarity shows up. Element boons are meant to be a real choice,
// epics a rare spike; commons keep the early pool readable.
export const RARITY_WEIGHT = { common: 60, rare: 26, element: 10, epic: 6 };

// A boon that shares a tag with something already owned is slightly more
// likely, so runs converge on a build instead of staying a bag of stats.
const TAG_AFFINITY = 1.35;

const BOON_BY_ID = new Map(BOONS.map((b) => [b.id, b]));

export function boonById(id) {
  return BOON_BY_ID.get(id) || null;
}

// ---------------------------------------------------------------- duo boons
// A duo only enters the pool once you own boons of both required tags. It
// combines them into behavior no single boon gives. Effects ride the same
// combat flags the evolution system already consumes.
function flag(p, key, val) {
  if (!p.evoFlags) p.evoFlags = {};
  if (typeof val === 'number' && typeof p.evoFlags[key] === 'number') {
    p.evoFlags[key] = Math.max(p.evoFlags[key], val);
  } else {
    p.evoFlags[key] = val;
  }
}

export const DUO_BOONS = [
  {
    id: 'steam_burst', name: 'Steam Burst', rarity: 'duo', tag: 'burn', requires: ['burn', 'chain'],
    desc: 'Soaked foes take +30% damage. Conduct erupts into scalding steam.',
    apply: (p) => { flag(p, 'soakedAmp', 0.3); },
  },
  {
    id: 'bloodflame', name: 'Bloodflame', rarity: 'duo', tag: 'leech', requires: ['burn', 'leech'],
    desc: 'Burning foes feed you. The finisher executes below 20% health.',
    apply: (p) => { flag(p, 'burnHeal', 0.02); flag(p, 'executeBelow', 0.2); },
  },
  {
    id: 'mudslide', name: 'Mudslide', rarity: 'duo', tag: 'poise', requires: ['poise', 'chain'],
    desc: 'The finisher drags foes in and mires soaked targets in mud.',
    apply: (p) => { flag(p, 'finisherPull', 120); flag(p, 'mudOnPull', true); },
  },
  {
    id: 'thunderhead', name: 'Thunderhead', rarity: 'duo', tag: 'chain', requires: ['chain', 'mobility'],
    desc: 'Bolts leap to a second foe, and every dash guarantees a crit.',
    apply: (p) => { flag(p, 'chainShot', 0.6); flag(p, 'dashCrit', true); },
  },
  {
    id: 'void_anchor', name: 'Void Anchor', rarity: 'duo', tag: 'mark', requires: ['mark', 'poise'],
    desc: 'Marked foes take +30% damage; the finisher detonates burn.',
    apply: (p) => { flag(p, 'markedAmp', 0.3); flag(p, 'detonateBurn', 26); },
  },
  {
    id: 'gale_step', name: 'Gale Step', rarity: 'duo', tag: 'mobility', requires: ['mobility', 'guard'],
    desc: 'Dashing releases a gust and refunds a charge when it hits.',
    apply: (p) => { flag(p, 'dashGust', true); flag(p, 'dashRefund', true); },
  },
];

export function offerBoons(rng, ownedIds = [], count = 3) {
  const next = typeof rng === 'function' ? rng : () => rng.next();
  const owned = new Set(ownedIds);
  const pool = BOONS.filter((b) => !owned.has(b.id));

  const ownedTags = new Set();
  for (const id of owned) {
    const b = BOON_BY_ID.get(id);
    if (b && b.tag) ownedTags.add(b.tag);
  }

  const out = [];
  while (out.length < count && pool.length) {
    const weights = pool.map((b) => {
      const w = RARITY_WEIGHT[b.rarity] ?? 10;
      return ownedTags.has(b.tag) ? w * TAG_AFFINITY : w;
    });
    let roll = next() * weights.reduce((a, b) => a + b, 0);
    let idx = 0;
    while (idx < pool.length - 1 && roll >= weights[idx]) {
      roll -= weights[idx];
      idx++;
    }
    out.push(pool[idx]);
    pool.splice(idx, 1);
  }

  // A duo can take the last slot once both parent tags are owned.
  const duos = DUO_BOONS.filter((d) => !owned.has(d.id) && d.requires.every((r) => ownedTags.has(r)));
  if (duos.length && out.length && next() < 0.5) {
    out[out.length - 1] = duos[Math.floor(next() * duos.length) % duos.length];
  }
  return out;
}
