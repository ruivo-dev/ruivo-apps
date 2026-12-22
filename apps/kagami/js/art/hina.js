// Hina, keeper of the Moonmirror Shrine.
// 32x40, feet anchor (16,39), 10 fps. Frames are composed from hand-authored
// palette-indexed parts at integer offsets, so every pose shares one set of
// proportions, one outline and one palette. Four directions: down, up, left,
// right (right is the exact mirror of left).
//
// KG-047: the animated core is still the original 24x32 body (every pose and
// blade offset stays valid), but it is composed onto a 32x40 presence layer -
// long hair behind, wide sleeves, a haori hem and front locks - so the sprite
// that ships is genuinely 32x40 with a filled silhouette, not padding.

import { Paint, blank, stamp, mirror, outline, rim } from './kit.js';
import { compileSprite, registerSprite } from './sprite.js';

export const HINA_W = 32;
export const HINA_H = 40;
export const HINA_ANCHOR = [16, 39];
const CORE_W = 24;
const CORE_H = 32;
const CORE_AT = [4, 8];

export const HINA_LEGEND = {
  k: 'ink1', K: 'ink0',
  h: 'moon2', H: 'moon3',
  s: 'skin0', S: 'skin1', T: 'skin2',
  v: 'verm1', V: 'verm2', x: 'verm3', X: 'gold3',
  w: 'moon2', W: 'moon3', n: 'moon1',
  g: 'gold0', G: 'gold1', Y: 'gold2', Z: 'gold3',
  m: 'moon1', M: 'moon2', N: 'paper',
  a: 'sak0', A: 'sak1', B: 'sak2',
  j: 'jade0', J: 'jade1',
  i: 'ind0', I: 'ind1', L: 'ind2',
};

// ---------------------------------------------------------------------------
// Parts
// ---------------------------------------------------------------------------

const PARTS = {
  head_front: [
    '...hhhhh...',
    '..hNhhhhh..',
    '.hhMhhhhhh.',
    '.hhHHHHHhh.',
    '.hSSSSSSSh.',
    '.hSWkSWkSh.',
    '.hSSSSSSSh.',
    '.hSSSkSSSh.',
    '..SSSSSSS..',
    '...SSSSS...',
    '....kkk....',
  ],
  head_side: [
    '....hhhh...',
    '..hNhhhhhh.',
    '.hNMhhhhhhh',
    '.hhhHHHHhh.',
    '.hhSSSSHhh.',
    '.hSSSSSHhh.',
    '.hSWkSSHhh.',
    '.hSSSkSHhh.',
    '.hSSSSSHhh.',
    '..SSSSHhh..',
    '...kkkhhh..',
  ],
  head_back: [
    '...hhhhh...',
    '..hNhhhhh..',
    '.hhMhhhhhh.',
    '.hhHHHHHhh.',
    '.hHHHHHHHh.',
    '.hHhhhhhHh.',
    '.hHhhhhhHh.',
    '.hHhhhhhHh.',
    '..hhhhhhh..',
    '...hhhhh...',
    '....kkk....',
  ],
  torso_front: [
    '...wwww...',
    '..wwVVww..',
    '.VVVVVVVV.',
    '.VxVVVVvV.',
    '.VVVwwVVV.',
    '.VVVwwVVV.',
    '.vVGGGGVv.',
    '.vVVVVVVv.',
    '..vVVVVv..',
    '..vvvvvv..',
  ],
  torso_side: [
    '..wwww..',
    '.wwVVww.',
    '.VVVVVV.',
    '.VxVVVv.',
    '.VVwwVv.',
    '.VVwwVv.',
    '.VGGGVv.',
    '.VVVVVv.',
    '..VVVv..',
    '..vvvv..',
  ],
  torso_back: [
    '...wwww...',
    '..wwwwww..',
    '.VVVVVVVV.',
    '.VxVVVVvV.',
    '.VVVGMGVV.',
    '.VVVGMGVV.',
    '.vVGGGGVv.',
    '.vVVVVVVv.',
    '..vVVVVv..',
    '..vvvvvv..',
  ],
  legs_stand: [
    '..nnnn..',
    '.nVVVVn.',
    '.nVVVVn.',
    '.nVvvVn.',
    '.nVvvVn.',
    '.kVVVVk.',
    '.KK..KK.',
    '.KM..MK.',
    '.KK..KK.',
    '.kk..kk.',
  ],
  legs_run_a: [
    '..nnnn..',
    '.nVVVVn.',
    '.nVvvVn.',
    '.kVVVVk.',
    '.KK..KK.',
    '.KM..MK.',
    'KK....KK',
    'kK....Kk',
    '.k....k.',
    '........',
  ],
  legs_run_b: [
    '..nnnn..',
    '.nVVVVn.',
    '.nVvvVn.',
    '.kVVVVk.',
    '.KK..KK.',
    '.KM..MK.',
    '.KK..KK.',
    '.kk..kk.',
    '..kkkk..',
    '........',
  ],
  legs_dash: [
    '..nnnn..',
    '.nVVVVn.',
    '.nVvvVn.',
    '.kVVVVk.',
    '.KK..KK.',
    'KK....KK',
    'KM....MK',
    'KK....KK',
    '.k....k.',
    '........',
  ],
  legs_kneel: [
    '..nnnn..',
    '.nVVVVn.',
    '.nVvvVn.',
    '.kVVVVk.',
    '.KK..KK.',
    '.KM..MK.',
    'KK....KK',
    '.k....k.',
    '........',
    '........',
  ],
  legs_flip: [
    '..nnnn..',
    '.nVVVVn.',
    '.kVVVVk.',
    '.KK..KK.',
    'KK....KK',
    'KM....MK',
    '.k....k.',
    '........',
    '........',
    '........',
  ],
  arm_idle: [
    '.VVV.',
    'VVVV.',
    'Vvvv.',
    '.vv..',
    '.SS..',
    '.SS..',
    '..S..',
    '.....',
  ],
  arm_light_wind: [
    '..VVV.',
    '.VVVV.',
    'VVVv..',
    'vv....',
    'SS....',
    'SS....',
    '......',
    '......',
  ],
  arm_light_slash: [
    '......',
    '......',
    '..VVVV',
    '.VVVv.',
    'VVv...',
    'SS....',
    'SS....',
    '......',
  ],
  arm_heavy_wind: [
    '.VVVVV.',
    'VVVVVv.',
    'VVVv...',
    '.vv....',
    '.SS....',
    '.SS....',
    '.......',
    '.......',
  ],
  arm_heavy_slash: [
    '.......',
    '.......',
    'VVVVVVV',
    'VVVvv..',
    '.SS....',
    '.SS....',
    '.......',
    '.......',
  ],
  arm_parry: [
    '.VVVV.',
    'VVVVv.',
    'VVmM..',
    '.vmM..',
    '.SS...',
    '.SS...',
    '......',
    '......',
  ],
  arm_cast: [
    '.VVV..',
    'VVVV..',
    'Vvv...',
    '.v....',
    '.S....',
    '.S....',
    '......',
    '......',
  ],
  arm_hurt: [
    'VVVV..',
    'VVVv..',
    '.vv...',
    '.SS...',
    '.SS...',
    '......',
    '......',
    '......',
  ],
  blade_up: [
    'N.',
    'M.',
    'M.',
    'm.',
    'M.',
    'M.',
    'N.',
    'm.',
    'N.',
    'M.',
    'm.',
    '..',
  ],
  blade_forward: [
    '........',
    '........',
    'NMmMNNmM',
    '........',
    '........',
    '........',
  ],
  blade_down: [
    'm.',
    'M.',
    'N.',
    'M.',
    'm.',
    'M.',
    'N.',
    'm.',
    '..',
    '..',
    '..',
    '..',
  ],
  // Sheathed-low carry for idle: the blade is always part of her silhouette.
  blade_low: [
    '.........N',
    '........NM',
    '.......NM.',
    '......NM..',
    '.....NM...',
    '....NM....',
    '...NM.....',
    '..NM......',
    '.NM.......',
    'NM........',
  ],
  talisman: [
    'WWW.',
    'WgW.',
    'WYW.',
    'WgW.',
    'WWW.',
  ],
  mirror_hip: [
    '.mM.',
    'mMMm',
    '.mm.',
  ],
  hair_tail_a: [
    'hhh..',
    'hhhh.',
    '.hhhh',
    '..hhh',
    '..hhh',
    '...hh',
    '...hh',
    '....h',
    '.....',
  ],
  hair_tail_b: [
    '.hhh.',
    'hhhh.',
    'hhhh.',
    '.hhh.',
    '.hhh.',
    '..hh.',
    '..hh.',
    '...h.',
    '.....',
  ],
  hair_back: [
    '..hhhhh..',
    '.hhhhhhh.',
    'hhhhhhhhh',
    'hhhhhhhhh',
    'hhhhhhhhh',
    '.hhhhhhh.',
    '.hhhhhhh.',
    '..hhhhh..',
    '..hhhhh..',
    '...hhh...',
    '...hhh...',
    '....h....',
  ],

  // KG-047 presence layers (composed around the 24x32 core on a 32x40 canvas).
  presence_hair: hairMass(),
  presence_sleeve: [
    '..wVVw..',
    '.wVVVVw.',
    'wVVVVVVw',
    'wVVVVVVw',
    'wVVVxVVw',
    'wVVVVVVw',
    '.wVVVVw.',
    '.wVvvVw.',
    '..vVVv..',
    '..vVVv..',
    '...vv...',
    '...vv...',
    '...vv...',
    '........',
  ],
  presence_hem: [
    '..wwwwwwwwww..',
    '.wWWWWWWWWWWw.',
    'wWWWxWWWWxWWWw',
    'wWWv.vWWv.vWWw',
    '.vv...vv...vv.',
    '......vv......',
    '......VV......',
  ],
  presence_lock: [
    '.hHh',
    'hHHh',
    'hHhh',
    '.hhh',
    '.hhh',
    '..hh',
    '..hh',
    '...h',
    '...h',
    '....',
  ],
};

// Long hair mass behind the head: a filled shape with the moon-silver streak on
// the lit (upper-left) side and a plum highlight on the shadow side.
function hairMass() {
  const shape = [
    '........hhhh........',
    '.......hhhhhh.......',
    '......hhhhhhhh......',
    '.....hhhhhhhhhh.....',
    '....hhhhhhhhhhhh....',
    '....hhhhhhhhhhhh....',
    '...hhhhhhhhhhhhhh...',
    '...hhhhhhhhhhhhhh...',
    '...hhhhhhhhhhhhhh...',
    '..hhhhhhhhhhhhhhhh..',
    '..hhhhhhhhhhhhhhhh..',
    '..hhhhhhhhhhhhhhhh..',
    '..hhhhhhhhhhhhhhhh..',
    '..hhhhhhhhhhhhhhhh..',
    '...hhhhhhhhhhhhhh...',
    '...hhhhhhhhhhhhhh...',
    '....hhhhhhhhhhhh....',
    '....hhhhhhhhhhhh....',
    '.....hhhhhhhhhh.....',
    '.....hhhhhhhhhh.....',
    '......hhhhhhhh......',
    '.......hhhhhh.......',
    '........hhhh........',
  ];
  return shape.map((row, y) => {
    if (y < 5 || y > 17) return row;
    const x = row.indexOf('h');
    if (x < 0) return row;
    const chars = row.split('');
    if (y >= 7 && y <= 11) chars[x] = 'N';
    else if (chars[x + 1] === 'h') chars[x + 1] = 'H';
    return chars.join('');
  });
}

// ---------------------------------------------------------------------------
// Composition
// ---------------------------------------------------------------------------

function partRows(name, flip = false) {
  const rows = PARTS[name];
  if (!rows) throw new Error(`missing Hina part: ${name}`);
  return flip ? mirror(rows) : rows;
}

const ARM_OFFSETS = {
  down: { right: [16, 14], left: [3, 14] },
  up: { right: [16, 14], left: [3, 14] },
  left: { right: [12, 14], left: [1, 14] },
};

const HEAD_OFFSETS = {
  down: [6, 1],
  up: [6, 1],
  left: [6, 1],
};

const TORSO_OFFSETS = {
  down: [7, 12],
  up: [7, 12],
  left: [8, 12],
};

const LEG_OFFSETS = {
  down: [8, 22],
  up: [8, 22],
  left: [8, 22],
};

function compose(view, pose) {
  const entries = [];
  const headName = view === 'up' ? 'head_back' : view === 'left' ? 'head_side' : 'head_front';
  const torsoName = view === 'up' ? 'torso_back' : view === 'left' ? 'torso_side' : 'torso_front';
  const bob = pose.bob ?? 0;
  const shift = pose.shift ?? 0;

  // Hair behind everything, lagging one frame.
  if (view === 'up') {
    entries.push(['hair_back', 7 + shift, 4 + bob]);
  } else if (view === 'left') {
    entries.push([pose.hair ?? 'hair_tail_a', 17, 7 + bob]);
  } else {
    entries.push([pose.hair ?? 'hair_tail_a', 3 - shift, 7 + bob]);
  }

  const arm = pose.arm ?? null;
  const armR = arm ? `arm_${arm}` : 'arm_idle';
  const armL = pose.armL ? `arm_${pose.armL}` : 'arm_idle';
  const off = ARM_OFFSETS[view];

  const drawArms = (front) => {
    if (view === 'up' && front) return; // arms behind in back view
    if (view !== 'up' && !front) return;
    entries.push([armR, off.right[0] + shift, off.right[1] + bob]);
    if (view !== 'left') entries.push([armL, off.left[0] - shift, off.left[1] + bob, true]);
  };
  drawArms(false);

  const legs = pose.legs ?? 'legs_stand';
  entries.push([legs, LEG_OFFSETS[view][0], LEG_OFFSETS[view][1]]);

  entries.push([torsoName, TORSO_OFFSETS[view][0] + shift, TORSO_OFFSETS[view][1] + bob]);
  if (view !== 'up') entries.push(['mirror_hip', view === 'left' ? 6 : 4, 19 + bob]);

  drawArms(true);

  // Blade and prop overlays, attached to the right hand.
  if (pose.blade) {
    const [bx0, by] = pose.bladeAt ?? [18, 12];
    // In the side view the hand is on the left: mirror the attachment.
    const bx = view === 'left' ? CORE_W - bx0 - 2 : bx0;
    entries.push([pose.blade, bx + shift, by + bob]);
  }
  if (pose.prop === 'talisman') entries.push(['talisman', 17 + shift, 8 + bob]);

  entries.push([headName, HEAD_OFFSETS[view][0] + shift, HEAD_OFFSETS[view][1] + bob]);

  let core = blank(CORE_W, CORE_H);
  for (const [name, x, y, flip] of entries) core = stamp(core, partRows(name, flip), x, y);
  // The core keeps its own outline and moon rim so it separates from the
  // presence layers; the composite gets a second rim/outline on its silhouette.
  core = rim(core, { char: 'M', side: 'u' });
  core = outline(core, { char: 'k', above: 'K', diagonal: false });

  // Presence: a real 32x40 silhouette around the animated core.
  let rows = blank(HINA_W, HINA_H);
  const hairX = view === 'left' ? 8 : 6;
  rows = stamp(rows, partRows('presence_hair'), hairX, 2 + bob);
  rows = stamp(rows, partRows('presence_hem'), 9, 30 + bob);
  rows = stamp(rows, partRows('presence_sleeve'), 0, 19 + bob);
  rows = stamp(rows, partRows('presence_sleeve', true), 24, 19 + bob);
  rows = stamp(rows, core, CORE_AT[0], CORE_AT[1]);
  if (view !== 'up') {
    rows = stamp(rows, partRows('presence_lock'), 8 - shift, 18 + bob);
    rows = stamp(rows, partRows('presence_lock', true), 20 + shift, 18 + bob);
  }
  // One selective outline on the composited silhouette, then the moon rim
  // just inside it on the upper-left edge. Never per part, never pure black.
  rows = rim(rows, { char: 'M', side: 'u' });
  rows = outline(rows, { char: 'k', above: 'K', diagonal: false });
  return rows;
}

// Pose -> frame tables. One entry per displayed frame.
const POSE_DATA = {
  down: {
    idle: [{ blade: 'blade_down', bladeAt: [19, 19] }, { bob: -1, blade: 'blade_down', bladeAt: [19, 18] }, { bob: -1, hair: 'hair_tail_b', blade: 'blade_down', bladeAt: [19, 18] }, { hair: 'hair_tail_b', blade: 'blade_down', bladeAt: [19, 19] }],
    run: [
      { legs: 'legs_run_a', bob: -1, hair: 'hair_tail_b' },
      { legs: 'legs_run_b', hair: 'hair_tail_a' },
      { legs: 'legs_run_a', bob: 1, hair: 'hair_tail_b' },
      { legs: 'legs_run_b', bob: -1, hair: 'hair_tail_a' },
      { legs: 'legs_run_a', hair: 'hair_tail_b' },
      { legs: 'legs_run_b', bob: 1, hair: 'hair_tail_a' },
    ],
    dash: [
      { legs: 'legs_dash', shift: 2, hair: 'hair_tail_b' },
      { legs: 'legs_dash', shift: 1, hair: 'hair_tail_b', bob: -1 },
    ],
    light: [
      { arm: 'light_wind', blade: 'blade_up', bladeAt: [17, 1], legs: 'legs_stand' },
      { arm: 'light_slash', blade: 'blade_forward', bladeAt: [16, 14], shift: 1 },
      { arm: 'light_slash', blade: 'blade_forward', bladeAt: [15, 15], shift: 2, bob: 1 },
      { arm: 'light_wind', blade: 'blade_down', bladeAt: [19, 15] },
    ],
    heavy: [
      { arm: 'heavy_wind', blade: 'blade_up', bladeAt: [16, 0], legs: 'legs_kneel', bob: 1 },
      { arm: 'heavy_slash', blade: 'blade_forward', bladeAt: [14, 16], shift: 2 },
      { arm: 'heavy_slash', blade: 'blade_down', bladeAt: [19, 18], bob: 1 },
    ],
    parry: [
      { arm: 'parry', armL: 'parry', legs: 'legs_stand' },
      { arm: 'parry', armL: 'parry', legs: 'legs_stand', bob: -1, shift: -1 },
    ],
    hurt: [
      { arm: 'hurt', shift: -2, bob: 1 },
      { arm: 'hurt', shift: -3, bob: 2, hair: 'hair_tail_b' },
    ],
    cast: [
      { arm: 'cast', prop: 'talisman', legs: 'legs_stand' },
      { arm: 'cast', prop: 'talisman', bob: -1 },
      { arm: 'cast', prop: 'talisman', bob: -1, shift: 1 },
    ],
    flip: [
      { legs: 'legs_flip', arm: 'hurt', hair: 'hair_tail_b', bob: 2 },
      { legs: 'legs_flip', arm: 'hurt', hair: 'hair_tail_b', bob: 3 },
    ],
  },
  up: {
    idle: [{ blade: 'blade_down', bladeAt: [19, 19] }, { bob: -1, blade: 'blade_down', bladeAt: [19, 18] }, { bob: -1, hair: 'hair_tail_b', blade: 'blade_down', bladeAt: [19, 18] }, { hair: 'hair_tail_b', blade: 'blade_down', bladeAt: [19, 19] }],
    run: [
      { legs: 'legs_run_a', bob: -1 },
      { legs: 'legs_run_b' },
      { legs: 'legs_run_a', bob: 1 },
      { legs: 'legs_run_b', bob: -1 },
      { legs: 'legs_run_a' },
      { legs: 'legs_run_b', bob: 1 },
    ],
    dash: [
      { legs: 'legs_dash', shift: 2 },
      { legs: 'legs_dash', shift: 1, bob: -1 },
    ],
    light: [
      { arm: 'light_wind', blade: 'blade_up', bladeAt: [17, 1] },
      { arm: 'light_slash', blade: 'blade_forward', bladeAt: [16, 14], shift: 1 },
      { arm: 'light_slash', blade: 'blade_forward', bladeAt: [15, 15], shift: 2, bob: 1 },
      { arm: 'light_wind', blade: 'blade_down', bladeAt: [19, 15] },
    ],
    heavy: [
      { arm: 'heavy_wind', blade: 'blade_up', bladeAt: [16, 0], legs: 'legs_kneel', bob: 1 },
      { arm: 'heavy_slash', blade: 'blade_forward', bladeAt: [14, 16], shift: 2 },
      { arm: 'heavy_slash', blade: 'blade_down', bladeAt: [19, 18], bob: 1 },
    ],
    parry: [
      { arm: 'parry', armL: 'parry', legs: 'legs_stand' },
      { arm: 'parry', armL: 'parry', legs: 'legs_stand', bob: -1, shift: -1 },
    ],
    hurt: [
      { arm: 'hurt', shift: -2, bob: 1 },
      { arm: 'hurt', shift: -3, bob: 2 },
    ],
    cast: [
      { arm: 'cast', prop: 'talisman' },
      { arm: 'cast', prop: 'talisman', bob: -1 },
      { arm: 'cast', prop: 'talisman', bob: -1, shift: 1 },
    ],
    flip: [
      { legs: 'legs_flip', arm: 'hurt', bob: 2 },
      { legs: 'legs_flip', arm: 'hurt', bob: 3 },
    ],
  },
  left: {
    idle: [{ blade: 'blade_down', bladeAt: [19, 19] }, { bob: -1, blade: 'blade_down', bladeAt: [19, 18] }, { bob: -1, hair: 'hair_tail_b', blade: 'blade_down', bladeAt: [19, 18] }, { hair: 'hair_tail_b', blade: 'blade_down', bladeAt: [19, 19] }],
    run: [
      { legs: 'legs_run_a', bob: -1, hair: 'hair_tail_b' },
      { legs: 'legs_run_b', hair: 'hair_tail_a' },
      { legs: 'legs_run_a', bob: 1, hair: 'hair_tail_b' },
      { legs: 'legs_run_b', bob: -1, hair: 'hair_tail_a' },
      { legs: 'legs_run_a', hair: 'hair_tail_b' },
      { legs: 'legs_run_b', bob: 1, hair: 'hair_tail_a' },
    ],
    dash: [
      { legs: 'legs_dash', shift: 2, hair: 'hair_tail_b' },
      { legs: 'legs_dash', shift: 1, bob: -1, hair: 'hair_tail_b' },
    ],
    light: [
      { arm: 'light_wind', blade: 'blade_up', bladeAt: [15, 1] },
      { arm: 'light_slash', blade: 'blade_forward', bladeAt: [6, 14], shift: 1 },
      { arm: 'light_slash', blade: 'blade_forward', bladeAt: [5, 15], shift: 2, bob: 1 },
      { arm: 'light_wind', blade: 'blade_down', bladeAt: [16, 15] },
    ],
    heavy: [
      { arm: 'heavy_wind', blade: 'blade_up', bladeAt: [7, 0], legs: 'legs_kneel', bob: 1 },
      { arm: 'heavy_slash', blade: 'blade_forward', bladeAt: [4, 16], shift: 2 },
      { arm: 'heavy_slash', blade: 'blade_down', bladeAt: [4, 18], bob: 1 },
    ],
    parry: [
      { arm: 'parry', armL: 'parry', legs: 'legs_stand' },
      { arm: 'parry', armL: 'parry', legs: 'legs_stand', bob: -1, shift: -1 },
    ],
    hurt: [
      { arm: 'hurt', shift: -2, bob: 1 },
      { arm: 'hurt', shift: -3, bob: 2, hair: 'hair_tail_b' },
    ],
    cast: [
      { arm: 'cast', prop: 'talisman' },
      { arm: 'cast', prop: 'talisman', bob: -1 },
      { arm: 'cast', prop: 'talisman', bob: -1, shift: 1 },
    ],
    flip: [
      { legs: 'legs_flip', arm: 'hurt', hair: 'hair_tail_b', bob: 2 },
      { legs: 'legs_flip', arm: 'hurt', hair: 'hair_tail_b', bob: 3 },
    ],
  },
};

const STATE_ORDER = ['idle', 'run', 'dash', 'light', 'heavy', 'parry', 'hurt', 'cast', 'flip'];

function buildDirection(view) {
  const frames = [];
  const states = {};
  for (const state of STATE_ORDER) {
    const poses = POSE_DATA[view][state];
    const indices = [];
    for (const pose of poses) {
      indices.push(frames.length);
      frames.push(compose(view, pose));
    }
    states[state] = { frames: indices, loop: state === 'idle' || state === 'run', fps: 10 };
  }
  return { frames, states };
}

function buildHina() {
  const out = {};
  for (const view of ['down', 'up', 'left']) {
    const { frames, states } = buildDirection(view);
    out[view] = compileSprite({
      w: HINA_W,
      h: HINA_H,
      anchor: HINA_ANCHOR,
      legend: HINA_LEGEND,
      frames,
      states,
      fps: 10,
      name: `hina_${view}`,
    });
    registerSprite(`hina_${view}`, out[view]);
  }
  const left = out.left;
  out.right = compileSprite({
    ...left,
    name: 'hina_right',
    frames: left.frames.map((rows) => mirror(rows)),
    _cache: undefined,
  });
  registerSprite('hina_right', out.right);
  return out;
}

export const HINA = buildHina();

// ---------------------------------------------------------------------------
// Portrait: 48x48, moon-round frame, blink + three expressions.
// ---------------------------------------------------------------------------

function portraitBase() {
  const P = new Paint(48, 48, '.');
  // Field behind the bust.
  P.ellipse(23.5, 23.5, 23, 23, 'i');
  P.ellipse(23.5, 23.5, 22, 22, 'I');
  P.ellipse(23.5, 23.5, 20, 20, 'i');
  // Moon behind her, upper-left, silver.
  P.ellipse(15, 15, 12, 12, 'm');
  P.ellipse(15, 15, 11, 11, 'M');
  P.ellipse(15, 15, 10, 10, 'N');
  P.ellipse(12, 12, 3, 2, 'M');
  P.ellipse(18, 18, 2, 2, 'M');
  P.set(11, 11, 'N');
  // Hair mass: crown, sides, tails.
  P.ellipse(24, 22, 16, 15, 'h');
  P.ellipse(24, 20, 14, 12, 'h');
  P.rect(9, 19, 5, 17, 'h');
  P.rect(34, 19, 5, 17, 'h');
  P.rect(7, 27, 5, 14, 'h');
  P.rect(36, 27, 5, 14, 'h');
  // Fringe, cut into points over the brow.
  P.rect(13, 12, 22, 7, 'h');
  for (let x = 13; x < 35; x += 3) {
    P.set(x, 17, 'h');
    P.set(x + 1, 18, 'h');
  }
  P.hline(13, 34, 11, 'H');
  // Moon-silver streak in the fringe.
  P.line(13, 11, 15, 16, 'M');
  P.set(14, 12, 'N');
  P.set(15, 15, 'N');
  // Face.
  P.ellipse(24, 26, 9, 10, 'S');
  P.ellipse(24, 27, 8, 9, 'S');
  P.hline(20, 28, 18, 'S');
  // Jaw shadow and chin.
  P.set(20, 33, 's');
  P.set(27, 33, 's');
  P.set(23, 35, 'S');
  P.set(24, 35, 's');
  // Neck.
  P.rect(21, 34, 6, 6, 'S');
  P.hline(21, 26, 34, 's');
  P.hline(22, 25, 35, 'S');
  // Haori shoulders, white under-robe, gold obi.
  P.rect(11, 40, 26, 8, 'v');
  P.rect(19, 40, 10, 8, 'w');
  P.hline(11, 36, 40, 'V');
  P.hline(11, 36, 46, 'G');
  P.line(19, 39, 23, 45, 'k');
  P.line(28, 39, 24, 45, 'k');
  P.line(20, 39, 23, 44, 'M');
  P.line(27, 39, 24, 44, 'M');
  // Robe folds.
  P.vline(14, 42, 47, 'V');
  P.vline(33, 42, 47, 'V');
  // Hairpin.
  P.set(33, 16, 'A');
  P.set(34, 16, 'B');
  P.set(33, 17, 'a');
  P.set(32, 17, 'A');
  // Mirror earring.
  P.rect(36, 30, 3, 3, 'm');
  P.set(37, 30, 'N');
  P.set(37, 32, 'M');
  // Moon-round frame, last so nothing paints over it.
  P.circle(23.5, 23.5, 23, 'k');
  P.circle(23.5, 23.5, 22, 'g');
  P.circle(23.5, 23.5, 21, 'G');
  return P;
}

function portraitFace(P, expression, blink) {
  const eyeY = 24;
  const lx = 18;
  const rx = 27;
  const drawEye = (x, open = 1) => {
    if (blink) {
      P.hline(x, x + 3, eyeY + 3, 'k');
      P.set(x + 1, eyeY + 2, 's');
      return;
    }
    P.rect(x, eyeY, 3, open ? 4 : 2, 'M');
    P.rect(x + 1, eyeY, 2, open ? 4 : 2, 'k');
    P.set(x, eyeY + 1, 'N');
    P.set(x + 2, eyeY + (open ? 3 : 1), 'm');
  };
  if (expression === 'determined') {
    P.line(lx - 1, eyeY - 2, lx + 3, eyeY - 1, 'h');
    P.line(rx + 3, eyeY - 2, rx - 1, eyeY - 1, 'h');
  } else if (expression === 'sad') {
    P.line(lx - 1, eyeY - 1, lx + 3, eyeY - 2, 'h');
    P.line(rx + 3, eyeY - 1, rx - 1, eyeY - 2, 'h');
  } else {
    P.line(lx, eyeY - 2, lx + 3, eyeY - 2, 'h');
    P.line(rx, eyeY - 2, rx + 3, eyeY - 2, 'h');
  }
  drawEye(lx, expression !== 'determined');
  drawEye(rx, expression !== 'determined');
  // Nose: one shadow pixel.
  P.set(24, 29, 's');
  // Mouth.
  if (expression === 'determined') {
    P.hline(23, 25, 32, 'k');
    P.set(22, 31, 's');
  } else if (expression === 'sad') {
    P.set(23, 32, 'k');
    P.set(24, 31, 'k');
    P.set(25, 32, 'k');
  } else {
    P.hline(23, 24, 32, 'k');
  }
  // Blush, dithered.
  P.set(17, 30, 'a');
  P.set(19, 30, 'a');
  P.set(29, 30, 'a');
  P.set(31, 30, 'a');
  P.set(18, 31, 'A');
  P.set(30, 31, 'A');
}

function portraitFrame(expression, blink) {
  const P = portraitBase();
  portraitFace(P, expression, blink);
  return P.out();
}

export const PORTRAITS = {
  neutral_open: portraitFrame('neutral', false),
  neutral_blink: portraitFrame('neutral', true),
  determined_open: portraitFrame('determined', false),
  determined_blink: portraitFrame('determined', true),
  sad_open: portraitFrame('sad', false),
  sad_blink: portraitFrame('sad', true),
};

export const HINA_PORTRAIT = compileSprite({
  w: 48,
  h: 48,
  anchor: [24, 24],
  legend: HINA_LEGEND,
  frames: [
    PORTRAITS.neutral_open,
    PORTRAITS.neutral_blink,
    PORTRAITS.determined_open,
    PORTRAITS.determined_blink,
    PORTRAITS.sad_open,
    PORTRAITS.sad_blink,
  ],
  states: {
    neutral: { frames: [0, 0, 0, 1], loop: true, fps: 2 },
    determined: { frames: [2, 2, 2, 3], loop: true, fps: 2 },
    sad: { frames: [4, 4, 4, 5], loop: true, fps: 2 },
  },
  fps: 2,
  name: 'hina_portrait',
});
registerSprite('hina_portrait', HINA_PORTRAIT);
