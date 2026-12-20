// The shrine hub (WS-4, KG-019).
// A safe room, never a run start: no enemies, four doors, three services and
// the moon's empty socket in the sky. Everything the player earns is here.
import { makeRoom } from '../schema.js';
import { HUB_NPCS } from '../npcs.js';

const hub = makeRoom({
  id: 'shrine_hub', name: 'Moonmirror Shrine', region: 'shrine', kind: 'hub',
  size: [26, 20], ground: '.',
  features: [
    { rect: [10, 3, 6, 5], ground: ',' },
    { rect: [3, 6, 5, 4], ground: ',' }, { rect: [18, 6, 5, 4], ground: ',' },
    { rect: [9, 12, 8, 4], ground: ',' }, { rect: [2, 8, 22, 2], ground: ',' },
    { rect: [6, 4, 2, 2], wall: 'wall' }, { rect: [18, 4, 2, 2], wall: 'wall' },
    { rect: [6, 14, 2, 2], wall: 'wall' }, { rect: [18, 14, 2, 2], wall: 'wall' },
  ],
  props: [
    { kind: 'shrine', at: [13, 5] }, { kind: 'moon', at: [13, 1] },
    { kind: 'forge', at: [4, 7] }, { kind: 'altar', at: [21, 7] }, { kind: 'gallery', at: [13, 14] },
    { kind: 'sakura', at: [8, 3] }, { kind: 'sakura', at: [18, 3] }, { kind: 'sakura', at: [8, 16] },
    { kind: 'sakura', at: [18, 16] }, { kind: 'lantern', at: [10, 8] }, { kind: 'lantern', at: [16, 8] },
    { kind: 'torii', at: [13, 18] },
  ],
  exits: {
    north: { to: 'shrine_gate', at: [13, 0] },
    west: { to: 'well_shrine', at: [0, 10] },
    east: { to: 'cloudfall_shrine', at: [25, 10] },
    south: { to: 'deep_shrine', at: [13, 19] },
  },
  checkpoint: { id: 'hub', at: [13, 16], layer: 'living' },
  music: 'shrine_hub', ambient: ['petals', 'motes'],
  notes: 'Four doors: the shrine road, the well, the cloudfall and the ink stair. Services at forge, altar, gallery.',
});

hub.npcs = HUB_NPCS.map((n) => ({ id: n.id, at: [...n.at], layer: n.layer ?? 'living' }));

export const HUB_ROOM = hub;
