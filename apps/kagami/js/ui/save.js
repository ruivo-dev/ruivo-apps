// KAGAMI UI - save slots and checkpoint autosave.
//
// The UI never owns progress: systems/progress.js (WS-4) is the source of
// truth. This module is a thin, replaceable view over a save adapter so the
// title and slot screens can render stage / checkpoint / playtime without
// importing another workstream.
//
// Adapter contract (inject one from systems/progress.js when integrating):
//
//   {
//     read(slotId)        -> record | null,
//     write(slotId, data) -> void,
//     remove(slotId)      -> void,
//   }
//
// Record shape consumed here (extra fields are preserved untouched):
//
//   {
//     version, slot, kind: 'manual' | 'checkpoint', savedAt, playtime,
//     stage: { id, name }, checkpoint: { id, name },
//     player: { hp, maxHp, luster, maxLuster, charms, talismans },
//     progress: { charms, shards, petals, flags },
//     world: { roomId, layer },
//   }

import { formatTime, stageName, checkpointName } from './theme.js';

export const SAVE_VERSION = 2;
export const SAVE_STORAGE_KEY = 'kagami.saves.v1';
export const MANUAL_SLOT_IDS = Object.freeze(['slot1', 'slot2', 'slot3']);
export const CHECKPOINT_SLOT_ID = 'checkpoint';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

function localStorageAdapter(storage) {
  const keyFor = (slotId) => SAVE_STORAGE_KEY + '.' + slotId;
  return {
    read(slotId) {
      try {
        const raw = storage.getItem(keyFor(slotId));
        return raw ? JSON.parse(raw) : null;
      } catch (error) {
        return null;
      }
    },
    write(slotId, data) {
      try {
        storage.setItem(keyFor(slotId), JSON.stringify(data));
      } catch (error) {
        // Storage can be disabled; the session still works in memory.
      }
    },
    remove(slotId) {
      try {
        storage.removeItem(keyFor(slotId));
      } catch (error) {
        // ignore
      }
    },
  };
}

export function isManualSlot(slotId) {
  return MANUAL_SLOT_IDS.indexOf(slotId) >= 0;
}

export function slotLabel(slotId) {
  if (slotId === CHECKPOINT_SLOT_ID) return 'Checkpoint';
  const index = MANUAL_SLOT_IDS.indexOf(slotId);
  return index >= 0 ? 'Record ' + (index + 1) : String(slotId);
}

export function migrateRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const record = { ...raw };
  record.version = record.version || SAVE_VERSION;
  record.savedAt = Number(record.savedAt) || 0;
  record.playtime = Number(record.playtime) || 0;
  if (!record.stage || typeof record.stage !== 'object') record.stage = { id: 'shrine', name: '' };
  if (!record.stage.name) record.stage.name = stageName(record.stage.id);
  if (!record.checkpoint || typeof record.checkpoint !== 'object') record.checkpoint = { id: 'gate', name: '' };
  if (!record.checkpoint.name) record.checkpoint.name = checkpointName(record.checkpoint.id);
  if (!record.player || typeof record.player !== 'object') record.player = {};
  if (!record.progress || typeof record.progress !== 'object') record.progress = {};
  if (!record.world || typeof record.world !== 'object') record.world = { roomId: '', layer: 'living' };
  if (!record.kind) record.kind = isManualSlot(record.slot) ? 'manual' : 'checkpoint';
  return record;
}

/**
 * A display summary. Allocation happens only when a menu opens, never per
 * frame.
 */
export function summarize(record, slotId) {
  const migrated = migrateRecord(record);
  const progress = (migrated && migrated.progress) || {};
  const skills = Number(progress.skills ?? progress.memories ?? progress.charms);
  const skillCount = isFinite(skills) ? skills : 0;
  return {
    id: slotId,
    label: slotLabel(slotId),
    kind: migrated ? migrated.kind : isManualSlot(slotId) ? 'manual' : 'checkpoint',
    empty: !migrated,
    stageName: migrated ? migrated.stage.name : '',
    checkpointName: migrated ? migrated.checkpoint.name : '',
    playtime: migrated ? migrated.playtime : 0,
    playtimeLabel: formatTime(migrated ? migrated.playtime : 0),
    charms: skillCount,
    charmsLabel: skillCount + (skillCount === 1 ? ' skill' : ' skills'),
    savedAt: migrated ? migrated.savedAt : 0,
    record: migrated,
  };
}

export function createSaveStore({ storage, adapter, now } = {}) {
  const store =
    storage || (typeof localStorage !== 'undefined' ? localStorage : memoryStorage());
  const io = adapter || localStorageAdapter(store);
  const clock = now || (() => Date.now());

  function read(slotId) {
    return migrateRecord(io.read(slotId));
  }

  function listManual() {
    const out = [];
    for (let i = 0; i < MANUAL_SLOT_IDS.length; i++) {
      const id = MANUAL_SLOT_IDS[i];
      out.push(summarize(read(id), id));
    }
    return out;
  }

  function checkpoint() {
    return summarize(read(CHECKPOINT_SLOT_ID), CHECKPOINT_SLOT_ID);
  }

  function listAll() {
    const out = listManual();
    out.push(checkpoint());
    return out;
  }

  function write(slotId, record) {
    const next = migrateRecord({
      ...record,
      version: SAVE_VERSION,
      slot: slotId,
      kind: isManualSlot(slotId) ? 'manual' : 'checkpoint',
      savedAt: clock(),
    });
    io.write(slotId, next);
    return next;
  }

  function autosave(record) {
    return write(CHECKPOINT_SLOT_ID, record);
  }

  function remove(slotId) {
    io.remove(slotId);
  }

  /** Newest record across manual slots and the checkpoint autosave. */
  function latest() {
    let best = null;
    const all = listAll();
    for (let i = 0; i < all.length; i++) {
      const entry = all[i];
      if (!entry.empty && (!best || entry.savedAt > best.savedAt)) best = entry;
    }
    return best;
  }

  function hasContinue() {
    return latest() !== null;
  }

  return {
    read,
    write,
    autosave,
    remove,
    listManual,
    checkpoint,
    listAll,
    latest,
    hasContinue,
    adapter: io,
  };
}
