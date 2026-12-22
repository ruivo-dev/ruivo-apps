// The shrine courtyard (WS-4, KG-019; menu backdrop in 3.0).
//
// The Shrine is a menu now, not a walking level: this room is only the
// illustrated vista drawn behind the Gate / Mirror / Altar tablet. No NPCs,
// no services, no quest props. One exit keeps the room schema valid.
import { makeRoom } from '../schema.js';

const hub = makeRoom({
  id: 'shrine_hub', name: 'Moonmirror Shrine', region: 'shrine', kind: 'hub',
  size: [26, 20], ground: '.',
  features: [
    { rect: [10, 3, 6, 5], ground: ',' },
    { rect: [3, 6, 5, 4], ground: ',' },
    { rect: [18, 6, 5, 4], ground: ',' },
    { rect: [9, 12, 8, 4], ground: ',' },
    { rect: [2, 8, 22, 2], ground: ',' },
    { rect: [6, 4, 2, 2], wall: 'wall' },
    { rect: [18, 4, 2, 2], wall: 'wall' },
    { rect: [6, 14, 2, 2], wall: 'wall' },
    { rect: [18, 14, 2, 2], wall: 'wall' },
  ],
  props: [
    { kind: 'shrine', at: [13, 5] },
    { kind: 'moon', at: [13, 1] },
    { kind: 'sakura', at: [8, 3] },
    { kind: 'sakura', at: [18, 3] },
    { kind: 'sakura', at: [8, 16] },
    { kind: 'sakura', at: [18, 16] },
    { kind: 'lantern', at: [10, 8] },
    { kind: 'lantern', at: [16, 8] },
    { kind: 'torii', at: [13, 18] },
  ],
  exits: {
    north: { to: 'shrine_court_1', at: [13, 0] },
  },
  checkpoint: { id: 'hub', at: [13, 16], layer: 'living' },
  music: 'shrine_hub', ambient: ['petals', 'motes'],
  notes: 'Menu vista only. The Shrine tablet draws over this courtyard.',
});

export const HUB_ROOM = hub;
