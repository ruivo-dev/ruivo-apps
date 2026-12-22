// The live build: which memories are owned, what tags they count, which
// capstones are open, and the merged effect object the player reads.
//
// Persistence is a plain array of ids (the integration keeps it on the save's
// progress object), so a build survives every checkpoint and every death and
// can be reconstructed from JSON alone.

import {
  MEMORY_BY_ID, MEMORY_TAGS, MEMORY_TAG_ORDER, MEMORY_CAPSTONES, CAPSTONE_AT,
} from '../content/memories.js';

function mergeEffect(dst, src) {
  for (const [k, v] of Object.entries(src)) {
    if (typeof v === 'number') dst[k] = (dst[k] || 0) + v;
    else if (typeof v === 'boolean') dst[k] = Boolean(dst[k]) || v;
    else if (v && typeof v === 'object') {
      if (k === 'parryRing') {
        const old = dst[k];
        dst[k] = !old || (v.radius || 0) >= (old.radius || 0) ? { ...v } : old;
      } else {
        dst[k] = { ...(dst[k] || {}), ...v };
      }
    } else dst[k] = v;
  }
  return dst;
}

export class MemoryBuild {
  constructor(ids = []) {
    this.ids = [];
    this.version = 0;
    this.effects = {};
    this.tags = {};
    this.capstones = [];
    for (const id of ids) this.add(id);
  }

  static from(ids) {
    return new MemoryBuild(ids);
  }

  has(id) {
    return this.ids.includes(id);
  }

  // How many copies of a memory are owned: its rank for a ranked skill.
  rankOf(id) {
    let n = 0;
    for (const owned of this.ids) if (owned === id) n++;
    return n;
  }

  maxRankOf(id) {
    return MEMORY_BY_ID[id]?.rank || 1;
  }

  // Adds a memory. A ranked skill (active) can be added again: the duplicate
  // raises its rank instead of being refused, up to its rank cap.
  add(id) {
    const m = MEMORY_BY_ID[id];
    if (!m) return false;
    if (this.rankOf(id) >= (m.rank || 1)) return false;
    this.ids.push(id);
    this.recompute();
    return true;
  }

  remove(id) {
    const i = this.ids.indexOf(id);
    if (i === -1) return false;
    this.ids.splice(i, 1);
    this.recompute();
    return true;
  }

  clear() {
    this.ids.length = 0;
    this.recompute();
  }

  tagCount(tag) {
    return this.tags[tag] || 0;
  }

  capstone(tag) {
    return this.capstones.includes(tag);
  }

  // 0..CAPSTONE_AT for the HUD's little tag pips.
  tagProgress(tag) {
    return Math.min(CAPSTONE_AT, this.tagCount(tag));
  }

  recompute() {
    const effects = {};
    const tags = {};
    for (const tag of MEMORY_TAG_ORDER) tags[tag] = 0;
    const seenTags = new Set();
    for (const id of this.ids) {
      const m = MEMORY_BY_ID[id];
      if (!m) continue;
      // Tag resonance is about breadth: a skill's ranks do not count thrice.
      if (!seenTags.has(id)) {
        seenTags.add(id);
        tags[m.tag] = (tags[m.tag] || 0) + 1;
      }
      mergeEffect(effects, m.effect || {});
    }
    const capstones = [];
    for (const tag of MEMORY_TAG_ORDER) {
      if (tags[tag] >= CAPSTONE_AT) {
        capstones.push(tag);
        mergeEffect(effects, MEMORY_CAPSTONES[tag].effect);
      }
    }
    this.tags = tags;
    this.capstones = capstones;
    this.effects = effects;
    this.version++;
    return this;
  }

  // Anything that reacts to the build (the combo's decay, the player's stats).
  applyTo({ combo = null, player = null } = {}) {
    if (combo) {
      combo.bloomBonus = this.effects.bloomLength || 0;
      combo.decayMul = 1 / (1 + (this.effects.rankKeep || 0));
    }
    if (player && player.applyMemoryBuild) player.applyMemoryBuild(this);
    return this;
  }

  summary() {
    return {
      ids: [...this.ids],
      tags: { ...this.tags },
      capstones: [...this.capstones],
      effects: { ...this.effects },
    };
  }
}

// Draft 1 of 3. Fresh skills come before duplicates, and tags are spread when
// possible, so the first offer always teaches that tags exist instead of
// showing three Petal cards. Ranked actives below their rank cap can appear
// again - that is how a skill levels up.
export function draftChoices(rng, owned = [], n = 3, pool = null) {
  const source = pool || Object.keys(MEMORY_BY_ID);
  const counts = {};
  for (const id of owned) counts[id] = (counts[id] || 0) + 1;
  const available = source.filter((id) => {
    const m = MEMORY_BY_ID[id];
    return m && (counts[id] || 0) < (m.rank || 1);
  });
  const fresh = available.filter((id) => !counts[id]);
  const dupes = available.filter((id) => counts[id]);
  const ordered = [...shuffle(rng, fresh), ...shuffle(rng, dupes)];
  const picked = [];
  const seenTags = new Set();
  // First pass: one per tag, shuffled.
  for (const id of ordered) {
    if (picked.length >= n) break;
    const tag = MEMORY_BY_ID[id].tag;
    if (seenTags.has(tag)) continue;
    seenTags.add(tag);
    picked.push(id);
  }
  // Second pass: fill the rest from anything left.
  if (picked.length < n) {
    for (const id of ordered) {
      if (picked.length >= n) break;
      if (!picked.includes(id)) picked.push(id);
    }
  }
  return picked.map((id) => MEMORY_BY_ID[id]);
}

// Fisher-Yates on a copy, driven by the seeded Rng (or Math.random if absent).
export function shuffle(rng, list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor((rng ? rng.next() : Math.random()) * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

export { MEMORY_TAGS, MEMORY_CAPSTONES };
