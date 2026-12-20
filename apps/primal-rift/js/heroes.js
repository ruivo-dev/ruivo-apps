// Hero roster: a hero is an element plus a weapon family and its move set.
// Three starters now (close / mid / long); Stone, Storm and Null come later.
//
// chain entries are attack verbs:
//   dur, a0..a1 active window, reach, arc, dmg, lunge
//   shot: fire a projectile once instead of a melee sweep
//   shots: projectiles per swing
//   pierce: projectile passes through targets

export const HEROES = {
  ember: {
    id: 'ember',
    name: 'EMBER',
    title: 'The Cinderblade',
    element: 'fire',
    weapon: 'Cinderblade',
    wtype: 'blade',
    range: 'CLOSE',
    blurb: 'A duelist who lives inside the swing. Fast cuts that stack burn and snowball.',
    hp: 100,
    speed: 98,
    tierNames: ['Cinderblade', 'Blazing Edge', 'Phoenix Fang'],
    chain: [
      { dur: 0.22, a0: 0.06, a1: 0.13, reach: 28, arc: 1.6, dmg: 12, lunge: 80 },
      { dur: 0.24, a0: 0.07, a1: 0.15, reach: 31, arc: 1.7, dmg: 14, lunge: 90 },
      { dur: 0.34, a0: 0.12, a1: 0.24, reach: 36, arc: 2.0, dmg: 22, lunge: 120 },
    ],
  },

  tide: {
    id: 'tide',
    name: 'TIDE',
    title: 'The Deepcurrent',
    element: 'water',
    weapon: 'Tidal Trident',
    wtype: 'spear',
    range: 'MID',
    blurb: 'A patient harpoon. Long thrusts that pierce a whole line and leave foes soaked.',
    hp: 115,
    speed: 90,
    tierNames: ['Tidal Trident', 'Deepcurrent', 'Abyssal Fang'],
    chain: [
      { dur: 0.28, a0: 0.09, a1: 0.18, reach: 42, arc: 0.75, dmg: 15, lunge: 70 },
      { dur: 0.30, a0: 0.10, a1: 0.20, reach: 46, arc: 0.75, dmg: 17, lunge: 80 },
      { dur: 0.40, a0: 0.14, a1: 0.27, reach: 52, arc: 0.85, dmg: 25, lunge: 110 },
    ],
  },

  gale: {
    id: 'gale',
    name: 'GALE',
    title: 'The Storm Bow',
    element: 'wind',
    weapon: 'Storm Bow',
    wtype: 'bow',
    range: 'LONG',
    blurb: 'Keeps the room at arm’s length. Piercing arrows that shove foes where she wants them.',
    hp: 90,
    speed: 104,
    tierNames: ['Storm Bow', 'Gale Recurve', 'Tempest Longbow'],
    chain: [
      { dur: 0.24, a0: 0.07, a1: 0.09, reach: 190, arc: 0, dmg: 12, lunge: 20, shot: true },
      { dur: 0.26, a0: 0.08, a1: 0.10, reach: 200, arc: 0, dmg: 14, lunge: 20, shot: true },
      { dur: 0.38, a0: 0.13, a1: 0.15, reach: 240, arc: 0, dmg: 26, lunge: 0, shot: true, shots: 2 },
    ],
  },

  stone: {
    id: 'stone',
    name: 'STONE',
    title: 'The Quakefist',
    element: 'earth',
    weapon: 'Quake Gauntlets',
    wtype: 'fist',
    range: 'CLOSE',
    blurb: 'A mountain that punches back. Slow, heavy blows that shatter poise and shake the floor.',
    hp: 130,
    speed: 82,
    tierNames: ['Quake Gauntlets', 'Tectonic Fists', 'Worldbreaker'],
    chain: [
      { dur: 0.32, a0: 0.11, a1: 0.19, reach: 26, arc: 1.7, dmg: 18, lunge: 70 },
      { dur: 0.36, a0: 0.12, a1: 0.21, reach: 28, arc: 1.8, dmg: 20, lunge: 80 },
      { dur: 0.50, a0: 0.19, a1: 0.33, reach: 32, arc: 2.2, dmg: 34, lunge: 110 },
    ],
  },

  storm: {
    id: 'storm',
    name: 'STORM',
    title: 'The Arc Wand',
    element: 'lightning',
    weapon: 'Arc Wand',
    wtype: 'wand',
    range: 'MID-LONG',
    blurb: 'Rides the current. Quick bolts that arc to whatever is already shocked.',
    hp: 95,
    speed: 100,
    tierNames: ['Arc Wand', 'Storm Rod', 'Thunderheart'],
    chain: [
      { dur: 0.26, a0: 0.07, a1: 0.09, reach: 150, arc: 0, dmg: 9, lunge: 15, shot: true },
      { dur: 0.28, a0: 0.08, a1: 0.10, reach: 160, arc: 0, dmg: 11, lunge: 15, shot: true },
      { dur: 0.40, a0: 0.13, a1: 0.15, reach: 200, arc: 0, dmg: 19, lunge: 0, shot: true, shots: 2 },
    ],
  },

  null: {
    id: 'null',
    name: 'NULL',
    title: 'The Rift Scythe',
    element: 'void',
    weapon: 'Rift Scythe',
    wtype: 'scythe',
    range: 'MID',
    blurb: 'Harvests what the dark marks. Wide reaping arcs that drag foes into the void.',
    hp: 100,
    speed: 95,
    tierNames: ['Rift Scythe', 'Eventide', 'Oblivion’s Edge'],
    chain: [
      { dur: 0.30, a0: 0.09, a1: 0.17, reach: 36, arc: 1.9, dmg: 14, lunge: 70 },
      { dur: 0.32, a0: 0.10, a1: 0.19, reach: 38, arc: 2.0, dmg: 16, lunge: 80 },
      { dur: 0.46, a0: 0.15, a1: 0.29, reach: 44, arc: 2.4, dmg: 27, lunge: 110 },
    ],
  },
};

export const HERO_ORDER = ['ember', 'tide', 'gale', 'stone', 'storm', 'null'];
