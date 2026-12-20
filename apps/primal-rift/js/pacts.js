// The Pact of the Rift: optional difficulty modifiers chosen at the Threshold.
// Each pact adds Heat, and Heat multiplies the Embers a run banks
// (see economy.pactMultiplier: 1 + 0.05 x Heat).

export const PACTS = [
  { id: 'fury', name: 'Ember Fury', desc: 'Foes deal 15% more damage.', heat: 1 },
  { id: 'iron', name: 'Iron Hide', desc: 'Foes have 20% more health.', heat: 1 },
  { id: 'swift', name: 'Swift Shadows', desc: 'Foes move 10% faster.', heat: 1 },
  { id: 'horde', name: 'Rising Horde', desc: 'One extra foe per wave.', heat: 2 },
  { id: 'famine', name: 'Famine', desc: 'Shop prices rise 25%.', heat: 1 },
  { id: 'frail', name: 'Frail Vessel', desc: 'You have 15% less max health.', heat: 2 },
  { id: 'wrath', name: "Warden's Wrath", desc: 'Bosses have 20% more health.', heat: 2 },
];

export function pactById(id) {
  return PACTS.find((p) => p.id === id) || null;
}

export function pactHeat(ids = []) {
  return ids.reduce((n, id) => {
    const p = pactById(id);
    return n + (p ? p.heat : 0);
  }, 0);
}

/** Everything the run systems need to know about a set of chosen pacts. */
export function pactMods(ids = []) {
  const has = (id) => ids.includes(id);
  return {
    enemyDmgMul: has('fury') ? 1.15 : 1,
    enemyHpMul: has('iron') ? 1.2 : 1,
    enemySpeedMul: has('swift') ? 1.1 : 1,
    extraFoes: has('horde') ? 1 : 0,
    shopMul: has('famine') ? 1.25 : 1,
    playerHpMul: has('frail') ? 0.85 : 1,
    bossMul: has('wrath') ? 1.2 : 1,
  };
}
