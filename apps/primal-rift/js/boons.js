// Boons: the Hades-style reward picks between chambers. Pure data + apply
// functions, so a run's build is just the list of ids it collected.

export const BOONS = [
  { id: 'ember_heart', name: 'Ember Heart', rarity: 'common', desc: '+25 max health. Heal 25.', apply: (p) => { p.maxHp += 25; p.hp = Math.min(p.maxHp, p.hp + 25); } },
  { id: 'fleetfoot', name: 'Fleetfoot', rarity: 'common', desc: '+12% move speed.', apply: (p) => { p.stats.speedMul *= 1.12; } },
  { id: 'keen_edge', name: 'Keen Edge', rarity: 'common', desc: '+15% damage.', apply: (p) => { p.stats.dmgMul *= 1.15; } },
  { id: 'fracture_point', name: 'Fracture Point', rarity: 'rare', desc: '+12% crit chance.', apply: (p) => { p.stats.crit += 0.12; } },
  { id: 'rift_step', name: 'Rift Step', rarity: 'rare', desc: '+1 dash charge.', apply: (p) => { p.stats.maxDash++; p.dash.max++; p.dash.charges++; } },
  { id: 'quickstep', name: 'Quickstep', rarity: 'common', desc: 'Dash recharges 25% faster.', apply: (p) => { p.stats.dashRegen *= 0.75; } },
  { id: 'sanguine_rune', name: 'Sanguine Rune', rarity: 'rare', desc: 'Heal 8% of damage dealt.', apply: (p) => { p.stats.lifesteal += 0.08; } },
  { id: 'attunement', name: 'Attunement', rarity: 'common', desc: 'Casts 20% faster.', apply: (p) => { p.stats.castCdMul *= 0.8; } },
  { id: 'tectonic_grip', name: 'Tectonic Grip', rarity: 'common', desc: '+25% knockback.', apply: (p) => { p.stats.knockMul *= 1.25; } },
  { id: 'iron_skin', name: 'Iron Skin', rarity: 'rare', desc: 'Take 15% less damage.', apply: (p) => { p.stats.armor = 1 - (1 - (p.stats.armor || 0)) * 0.85; } },
  { id: 'wildfire', name: 'Wildfire', rarity: 'element', element: 'fire', desc: 'Attune to Fire. Burn spreads harder.', apply: (p) => { p.element = 'fire'; } },
  { id: 'tidecall', name: 'Tidecall', rarity: 'element', element: 'water', desc: 'Attune to Water. Soak conducts.', apply: (p) => { p.element = 'water'; } },
  { id: 'stonewake', name: 'Stonewake', rarity: 'element', element: 'earth', desc: 'Attune to Earth. Break poise.', apply: (p) => { p.element = 'earth'; } },
  { id: 'gale_bind', name: 'Gale Bind', rarity: 'element', element: 'wind', desc: 'Attune to Wind. Move like the storm.', apply: (p) => { p.element = 'wind'; } },
  { id: 'storm_seed', name: 'Storm Seed', rarity: 'element', element: 'lightning', desc: 'Attune to Lightning. Chain the shock.', apply: (p) => { p.element = 'lightning'; } },
  { id: 'null_pact', name: 'Null Pact', rarity: 'element', element: 'void', desc: 'Attune to Void. Marked foes take more.', apply: (p) => { p.element = 'void'; } },
];

export function offerBoons(rng, owned, count = 3) {
  const pool = BOONS.filter((b) => !owned.includes(b.id));
  const out = [];
  const bag = pool.slice();
  for (let i = 0; i < count && bag.length; i++) {
    const j = Math.floor(rng.next() * bag.length);
    out.push(bag[j]);
    bag.splice(j, 1);
  }
  return out;
}
