// KAGAMI charms and mirror shards (WS-4).
// Data only. systems/progress.js applies these effects; combat/ui read the
// derived stat object from systems/progress.js deriveStats().

// A charm has up to three tiers and one or two shard sockets. A socketed shard
// whose element matches one of the charm's socketKinds raises its effective
// tier by one (never above 3). Shards are permanent once found.
export const SOCKET_RULE = 'effectiveTier = clamp(tier + matchingSocketedShards, 1, 3)';

export const SHARD_TYPES = {
  moon: { id: 'moon', name: 'Moon Shard', element: 'moon', colour: 'moon2', text: 'A sliver of the stolen moon. Sharp on one side.' },
  foxfire: { id: 'foxfire', name: 'Foxfire Shard', element: 'foxfire', colour: 'jade2', text: 'Kiku insists this is not one of her tails. She is a poor liar.' },
  sakura: { id: 'sakura', name: 'Sakura Shard', element: 'sakura', colour: 'sakura1', text: 'A petal pressed until it became glass.' },
  ink: { id: 'ink', name: 'Ink Shard', element: 'ink', colour: 'indigo2', text: 'A drop of the abyss, dry on the outside.' },
  bell: { id: 'bell', name: 'Bell Shard', element: 'bell', colour: 'gold2', text: 'Bronze from a bell that has rung for every funeral but its own.' },
  wind: { id: 'wind', name: 'Wind Shard', element: 'wind', colour: 'moon1', text: 'Cloud sea, compressed. It hums when the moon is out.' },
};

export const SHARDS = Object.values(SHARD_TYPES);

export const CHARMS = [
  {
    id: 'moonthread', name: 'Moonthread', sockets: 2, socketKinds: ['moon', 'sakura'], source: 'shrine-shop',
    flavor: 'A single silver thread. It remembers being part of a mirror.',
    tiers: [
      { tier: 1, effect: { parryWindow: 2 }, text: '+2 frames of parry window.' },
      { tier: 2, effect: { parryWindow: 3 }, text: '+3 frames of parry window.' },
      { tier: 3, effect: { parryWindow: 4, parryLuster: 5 }, text: '+4 frames of parry window; perfect parries refund 5 Luster.' },
    ],
  },
  {
    id: 'petal-guard', name: 'Petal Guard', sockets: 1, socketKinds: ['sakura'], source: 'shrine-shop',
    flavor: 'A charm shaped like a closed flower. It opens when you bleed.',
    tiers: [
      { tier: 1, effect: { hpRegen: 1 }, text: 'Regenerate 1 HP after 6 s without taking damage.' },
      { tier: 2, effect: { hpRegen: 2 }, text: 'Regenerate 2 HP after 6 s without taking damage.' },
      { tier: 3, effect: { hpRegen: 3 }, text: 'Regenerate 3 HP after 6 s without taking damage.' },
    ],
  },
  {
    id: 'foxfire-wick', name: 'Foxfire Wick', sockets: 2, socketKinds: ['foxfire', 'moon'], source: 'boss:ink_crane',
    flavor: 'Kiku gave it away, then spent an hour pretending she had lost it.',
    tiers: [
      { tier: 1, effect: { lusterGain: 0.15 }, text: '+15% Luster from parries and perfect dodges.' },
      { tier: 2, effect: { lusterGain: 0.25 }, text: '+25% Luster from parries and perfect dodges.' },
      { tier: 3, effect: { lusterGain: 0.35, flipCost: -4 }, text: '+35% Luster gain; flips cost 4 less.' },
    ],
  },
  {
    id: 'bell-echo', name: 'Bell Echo', sockets: 2, socketKinds: ['bell', 'moon'], source: 'boss:bell_widow',
    flavor: 'The after-ring of the Widow\'s bell, folded into a knot.',
    tiers: [
      { tier: 1, effect: { parryRing: { stun: 0.25, radius: 40 } }, text: 'Perfect parry releases a small stunning ring.' },
      { tier: 2, effect: { parryRing: { stun: 0.4, radius: 52 } }, text: 'A wider ring, stunning longer.' },
      { tier: 3, effect: { parryRing: { stun: 0.55, radius: 64 }, parryLuster: 4 }, text: 'A wide ring and +4 Luster on a perfect parry.' },
    ],
  },
  {
    id: 'ink-feather', name: 'Ink Feather', sockets: 1, socketKinds: ['ink'], source: 'secret',
    flavor: 'It writes your name when you are not looking. It spells it correctly.',
    tiers: [
      { tier: 1, effect: { talismanCost: -1 }, text: 'Talismans cost 1 less Luster.' },
      { tier: 2, effect: { talismanCost: -1, talismanDmg: 0.1 }, text: 'Talismans cost 1 less and deal +10% damage.' },
      { tier: 3, effect: { talismanCost: -2, talismanDmg: 0.2 }, text: 'Talismans cost 2 less and deal +20% damage.' },
    ],
  },
  {
    id: 'mirror-bloom', name: 'Mirror Bloom', sockets: 2, socketKinds: ['moon', 'sakura'], source: 'boss:mirror_thief',
    flavor: 'It shows a flower. The flower is not there. The charm insists.',
    tiers: [
      { tier: 1, effect: { parryFlipRefund: true }, text: 'A perfect parry refunds the last flip\'s Luster.' },
      { tier: 2, effect: { parryFlipRefund: true, flipIframe: 2 }, text: 'Refund, and +2 i-frame beats on a flip.' },
      { tier: 3, effect: { parryFlipRefund: true, flipIframe: 3, ultimateGain: 0.1 }, text: 'Refund, +3 i-frame beats, +10% ultimate charge.' },
    ],
  },
  {
    id: 'sakura-pact', name: 'Sakura Pact', sockets: 1, socketKinds: ['sakura'], source: 'mini-boss:lantern_warden',
    flavor: 'Signed in petal ink. The shrine keeps its copy.',
    tiers: [
      { tier: 1, effect: { maxHp: 10 }, text: '+10 max HP.' },
      { tier: 2, effect: { maxHp: 20 }, text: '+20 max HP.' },
      { tier: 3, effect: { maxHp: 30, hpRegen: 1 }, text: '+30 max HP and slow regeneration.' },
    ],
  },
  {
    id: 'lantern-heart', name: 'Lantern Heart', sockets: 1, socketKinds: ['bell'], source: 'shrine-shop',
    flavor: 'A little flame that refuses to be a metaphor.',
    tiers: [
      { tier: 1, effect: { dashIframe: 2 }, text: '+2 i-frame frames on dash.' },
      { tier: 2, effect: { dashIframe: 3 }, text: '+3 i-frame frames on dash.' },
      { tier: 3, effect: { dashIframe: 4, dashLuster: 4 }, text: '+4 dash i-frames; dashes refund 4 Luster.' },
    ],
  },
  {
    id: 'koi-drift', name: 'Koi Drift', sockets: 2, socketKinds: ['wind', 'moon'], source: 'secret',
    flavor: 'The koi in the cloud sea have never touched water. They seem fine.',
    tiers: [
      { tier: 1, effect: { moveSpeedReflection: 0.08 }, text: '+8% move speed in the reflection.' },
      { tier: 2, effect: { moveSpeedReflection: 0.15 }, text: '+15% move speed in the reflection.' },
      { tier: 3, effect: { moveSpeedReflection: 0.22, airControl: 0.1 }, text: '+22% reflection speed and better air control.' },
    ],
  },
  {
    id: 'paper-skin', name: 'Paper Skin', sockets: 1, socketKinds: ['ink'], source: 'boss:paper_moon',
    flavor: 'One fold of the moon\'s own paper. It is thinner than it looks.',
    tiers: [
      { tier: 1, effect: { freeHit: 1 }, text: 'Survive one hit per checkpoint with 1 HP.' },
      { tier: 2, effect: { freeHit: 1, freeHitHeal: 10 }, text: 'Survive one hit and heal 10 HP when it saves you.' },
      { tier: 3, effect: { freeHit: 2 }, text: 'Survive two hits per checkpoint.' },
    ],
  },
  {
    id: 'crescent-edge', name: 'Crescent Edge', sockets: 2, socketKinds: ['moon', 'foxfire'], source: 'mini-boss:koi_ascendant',
    flavor: 'A crescent of the old blade. It hums when your combo is high.',
    tiers: [
      { tier: 1, effect: { rankDecay: 0.15 }, text: 'Combo rank decays 15% slower.' },
      { tier: 2, effect: { rankDecay: 0.3 }, text: 'Combo rank decays 30% slower.' },
      { tier: 3, effect: { rankDecay: 0.45, comboDmg: 0.1 }, text: 'Rank decays 45% slower; +10% damage at rank A or higher.' },
    ],
  },
  {
    id: 'shrine-bell', name: 'Shrine Bell', sockets: 1, socketKinds: ['bell'], source: 'shrine-shop',
    flavor: 'Every offering to the shrine passes through it. Most come back.',
    tiers: [
      { tier: 1, effect: { petalGain: 0.2 }, text: '+20% petals from enemies.' },
      { tier: 2, effect: { petalGain: 0.35 }, text: '+35% petals from enemies.' },
      { tier: 3, effect: { petalGain: 0.5, shopDiscount: 0.1 }, text: '+50% petals and 10% off shrine upgrades.' },
    ],
  },
];

export const CHARM_IDS = CHARMS.map((c) => c.id);

export const CHARM_BY_ID = Object.fromEntries(CHARMS.map((c) => [c.id, c]));

export const MAX_CHARM_SLOTS = 3;

export const CHARM_SOURCES = CHARMS.reduce((acc, c) => {
  (acc[c.source] ??= []).push(c.id);
  return acc;
}, {});
