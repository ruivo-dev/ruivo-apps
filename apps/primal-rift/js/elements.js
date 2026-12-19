// Element and status-effect data. Single source of truth for colors and
// behavior tags; systems read from here instead of hard-coding element names.

export const ELEMENTS = {
  fire: {
    key: 'fire', name: 'Fire', verb: 'Ember',
    color: '#ff7a3c', dark: '#8e2f18', light: '#ffd9a0', glow: '#ff5a1f',
    status: 'burn',
    blurb: 'Burns. Damage over time that stacks with aggression.',
    cast: { kind: 'bolt', radius: 40, dmg: 16, cd: 1.6, range: 90 },
    dash: { kind: 'trail', dmg: 8 },
  },
  water: {
    key: 'water', name: 'Water', verb: 'Tide',
    color: '#3aa0ff', dark: '#163e6e', light: '#a8dcff', glow: '#2f8cff',
    status: 'soak',
    blurb: 'Soaks. Slows, and conducts lightning between wet foes.',
    cast: { kind: 'wave', radius: 80, dmg: 10, cd: 1.4, range: 45 },
    dash: { kind: 'wave', dmg: 6 },
  },
  earth: {
    key: 'earth', name: 'Earth', verb: 'Stone',
    color: '#b98a4a', dark: '#573d20', light: '#e8c48c', glow: '#d19a4e',
    status: 'quake',
    blurb: 'Quakes. Heavy poise damage; shatters armored foes.',
    cast: { kind: 'spikes', radius: 40, dmg: 22, cd: 1.9, range: 55 },
    dash: { kind: 'slam', dmg: 12 },
  },
  wind: {
    key: 'wind', name: 'Wind', verb: 'Gale',
    color: '#6fe8c0', dark: '#1d5e4c', light: '#c8fff0', glow: '#4fe0b0',
    status: 'gust',
    blurb: 'Gusts. Hurls foes away and feeds your own momentum.',
    cast: { kind: 'vortex', radius: 85, dmg: 8, cd: 1.2, range: 55 },
    dash: { kind: 'blink', dmg: 4 },
  },
  lightning: {
    key: 'lightning', name: 'Lightning', verb: 'Storm',
    color: '#ffe66d', dark: '#6e5a12', light: '#fffbe0', glow: '#ffd633',
    status: 'shock',
    blurb: 'Shocks. Arcs to nearby foes, and farther through soaked ones.',
    cast: { kind: 'chain', radius: 150, dmg: 14, cd: 1.5, range: 150 },
    dash: { kind: 'zap', dmg: 10 },
  },
  void: {
    key: 'void', name: 'Void', verb: 'Null',
    color: '#c07aff', dark: '#3f1d63', light: '#ecc8ff', glow: '#a64dff',
    status: 'mark',
    blurb: 'Marks. Marked foes take extra damage from everything.',
    cast: { kind: 'bolt', radius: 46, dmg: 9, cd: 1.8, range: 80, pull: true },
    dash: { kind: 'phase', dmg: 6 },
  },
};

export const ELEMENT_KEYS = Object.keys(ELEMENTS);

export const STATUS = {
  burn:  { name: 'Burning', duration: 3.2, tick: 0.45, dmg: 3.4, color: '#ff7a3c' },
  soak:  { name: 'Soaked', duration: 4.0, slow: 0.3, color: '#3aa0ff' },
  quake: { name: 'Quaked', duration: 1.2, poise: 0.5, color: '#b98a4a' },
  gust:  { name: 'Gusted', duration: 0.8, push: 1, color: '#6fe8c0' },
  shock: { name: 'Shocked', duration: 2.2, chain: 1, color: '#ffe66d' },
  mark:  { name: 'Marked', duration: 4.0, vuln: 0.25, color: '#c07aff' },
};

export function applyStatus(target, kind, power = 1) {
  if (!target.statuses) target.statuses = {};
  const prev = target.statuses[kind];
  target.statuses[kind] = {
    t: STATUS[kind].duration,
    power: prev ? Math.min(3, prev.power + power * 0.5) : power,
  };
  return target.statuses[kind];
}

export function statusMul(target, kind) {
  const s = target.statuses && target.statuses[kind];
  return s ? 1 + (s.power - 1) * 0.2 : 1;
}

// Elemental reactions: an incoming element meeting a status already on the
// target. Data only; the combat layer decides how to spend them.
export const REACTIONS = {
  conduct:   { name: 'CONDUCT',   color: '#fff7b0', dmg: 0.5,  chain: 2 },
  firestorm: { name: 'FIRESTORM', color: '#ff9a3c', dmg: 0.35, spread: true },
  mud:       { name: 'MUD',       color: '#9a7a4a', dmg: 0.15, slow: 2.5 },
  detonate:  { name: 'DETONATE',  color: '#c07aff', dmg: 0.45 },
};

export function reactionFor(elementKey, statuses) {
  if (!statuses) return null;
  const el = ELEMENTS[elementKey];
  const st = el && el.status;
  if (!st) return null;
  if (st === 'shock' && statuses.soak) return { key: 'conduct', ...REACTIONS.conduct };
  if (st === 'burn' && statuses.gust) return { key: 'firestorm', ...REACTIONS.firestorm };
  if (st === 'quake' && statuses.soak) return { key: 'mud', ...REACTIONS.mud };
  if (statuses.mark && st !== 'mark') return { key: 'detonate', ...REACTIONS.detonate };
  return null;
}
