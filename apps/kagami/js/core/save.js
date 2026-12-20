// Save data: checkpoint autosave, named slots and the seeded RNG state that
// makes a reload continue the exact same sequence.
//
// Progress is never destroyed. A death returns the player to the last
// checkpoint's position and restores HP, but items, currency, flags and story
// state stay exactly as they were (continuous progression, no run resets).

import { SAVE_PREFIX, SAVE_VERSION } from './constants.js';

export function emptySave() {
  return {
    version: SAVE_VERSION,
    savedAt: 0,
    playtime: 0,
    roomId: null,
    layer: 'living',
    checkpoint: null,          // { id, roomId, x, y, layer }
    progress: {
      hp: 100, maxHp: 100,
      luster: 100, maxLuster: 100,
      petals: 0,
      items: [],               // mirrors, charms, shards, talismans: everything kept forever
      flags: {},               // story flags
    },
    rng: null,                 // { seed, state }
  };
}

function clone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

export function createSaveSystem({ prefix = SAVE_PREFIX, storage = (typeof localStorage !== 'undefined' ? localStorage : null) } = {}) {
  const key = (slot) => `${prefix}-save-${slot}`;
  let lastError = null;

  const sys = {
    get lastError() { return lastError; },

    write(slot, data) {
      if (!storage) return false;
      try {
        storage.setItem(key(slot), JSON.stringify(data));
        lastError = null;
        return true;
      } catch (e) {
        lastError = e;
        return false;
      }
    },

    read(slot) {
      if (!storage) return null;
      try {
        const raw = storage.getItem(key(slot));
        if (!raw) return null;
        const data = JSON.parse(raw);
        if (!data || data.version !== SAVE_VERSION) {
          lastError = new Error(`save version mismatch in slot ${slot}`);
          return null;
        }
        lastError = null;
        return data;
      } catch (e) {
        lastError = e;
        return null;
      }
    },

    list(slots = ['auto', '1', '2', '3']) {
      const out = [];
      for (const slot of slots) {
        const data = sys.read(slot);
        out.push({ slot, exists: !!data, roomId: data && data.roomId, savedAt: data && data.savedAt, petals: data && data.progress ? data.progress.petals : 0 });
      }
      return out;
    },

    remove(slot) {
      if (!storage) return;
      try { storage.removeItem(key(slot)); } catch (e) { lastError = e; }
    },

    // Checkpoint autosave: the single write the world does on its own.
    checkpoint(data) {
      const d = clone(data);
      d.version = SAVE_VERSION;
      d.checkpoint = data.checkpoint;
      return sys.write('auto', d);
    },

    load(slot) { return sys.read(slot); },

    // A manual slot is a copy of the current snapshot.
    save(slot, data) {
      const d = clone(data);
      d.version = SAVE_VERSION;
      return sys.write(slot, d);
    },
  };
  return sys;
}

// Snapshot the live game into save shape. `state` is plain data owned by main.
export function snapshotSave(state) {
  const s = emptySave();
  s.savedAt = state.savedAt || 0;
  s.playtime = state.playtime || 0;
  s.roomId = state.roomId;
  s.layer = state.layer;
  s.checkpoint = clone(state.checkpoint) || null;
  s.progress = clone(state.progress);
  s.rng = state.rng ? { seed: state.rng.seed, state: state.rng.state } : null;
  return s;
}

// What death restores: the checkpoint's place, full HP, everything else kept.
// Returns a plain object; does not mutate progress.
export function respawnPoint(save) {
  if (!save || !save.checkpoint) return null;
  const cp = save.checkpoint;
  return { roomId: cp.roomId, x: cp.x, y: cp.y, layer: cp.layer, checkpointId: cp.id };
}
