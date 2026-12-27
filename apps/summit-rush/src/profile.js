// Player profile: XP, level, unlocks and selections, persisted locally.
import { CHARACTERS } from "./characters.js";
import { MAPS } from "./maps.js";

const KEY = "summit-rush-profile";

export function defaultProfile() {
  return {
    xp: 0,
    level: 1,
    runs: 0,
    rings: 0,
    bestByMap: {},
    unlockedCharacters: [CHARACTERS[0].id],
    // Every map whose unlock level is already met is playable from the first
    // launch (level 1 opens The Peak, Needle Ridge, Glassfall and Glacier).
    unlockedMaps: MAPS.filter((m) => levelForXp(0) >= (m.unlockLevel || 0)).map((m) => m.id),
    selectedCharacter: CHARACTERS[0].id,
    selectedMap: MAPS[0].id,
    selectedLivery: {},
    daily: { date: null, best: 0 },
    missions: {},
    secrets: {},
    race: {},
    survival: {},
    landmarks: {},
    settings: {},
  };
}

// Cumulative XP needed to REACH a level: L2 300, L3 900, L4 1800, L5 3000...
export function xpForLevel(level) {
  const n = Math.max(0, level - 1);
  return 150 * n * (n + 1);
}

export function levelForXp(xp) {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level++;
  return level;
}

export function loadProfile() {
  const base = defaultProfile();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw);
    // Corrupt or partial saves must never crash a run summary: sanitize every
    // field shape back to something the rest of the game can trust.
    const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
    const merged = { ...base, ...(isObj(saved) ? saved : {}) };
    if (!CHARACTERS.some((c) => c.id === merged.selectedCharacter)) merged.selectedCharacter = base.selectedCharacter;
    if (!MAPS.some((m) => m.id === merged.selectedMap)) merged.selectedMap = base.selectedMap;
    merged.xp = Number.isFinite(+merged.xp) && +merged.xp > 0 ? Math.floor(+merged.xp) : 0;
    merged.runs = Number.isFinite(+merged.runs) && +merged.runs > 0 ? Math.floor(+merged.runs) : 0;
    merged.rings = Number.isFinite(+merged.rings) && +merged.rings > 0 ? Math.floor(+merged.rings) : 0;
    merged.bestByMap = isObj(merged.bestByMap) ? merged.bestByMap : {};
    for (const k of Object.keys(merged.bestByMap)) {
      if (!isObj(merged.bestByMap[k])) delete merged.bestByMap[k];
      else merged.bestByMap[k] = {
        score: Math.max(0, Number(merged.bestByMap[k].score) || 0),
        distance: Math.max(0, Number(merged.bestByMap[k].distance) || 0),
        rings: Math.max(0, Number(merged.bestByMap[k].rings) || 0),
        finished: !!merged.bestByMap[k].finished,
      };
    }
    merged.unlockedCharacters = Array.isArray(merged.unlockedCharacters) ? merged.unlockedCharacters : [];
    if (!merged.unlockedCharacters.includes(base.unlockedCharacters[0])) merged.unlockedCharacters.unshift(base.unlockedCharacters[0]);
    // Migration: maps that need no level are always playable, including for
    // profiles saved before a map existed.
    merged.unlockedMaps = Array.isArray(merged.unlockedMaps) ? merged.unlockedMaps : [];
    for (const m of MAPS) {
      if (!m.unlockLevel && !merged.unlockedMaps.includes(m.id)) merged.unlockedMaps.push(m.id);
    }
    merged.selectedLivery = isObj(merged.selectedLivery) ? merged.selectedLivery : {};
    merged.missions = isObj(merged.missions) ? merged.missions : {};
    merged.secrets = isObj(merged.secrets) ? merged.secrets : {};
    merged.race = isObj(merged.race) ? merged.race : {};
    merged.survival = isObj(merged.survival) ? merged.survival : {};
    merged.landmarks = isObj(merged.landmarks) ? merged.landmarks : {};
    merged.daily = isObj(merged.daily) ? merged.daily : { date: null, best: 0 };
    merged.settings = isObj(merged.settings) ? merged.settings : {};
    merged.level = levelForXp(merged.xp || 0);
    // Unlock sweep: a lowered unlock level (or an older save) must not leave
    // an already-earned mountain locked until the next completed run.
    for (const m of MAPS) {
      if (merged.level >= (m.unlockLevel || 0) && !merged.unlockedMaps.includes(m.id)) {
        merged.unlockedMaps.push(m.id);
      }
    }
    return merged;
  } catch {
    return base;
  }
}

export function saveProfile(profile) {
  try {
    localStorage.setItem(KEY, JSON.stringify(profile));
  } catch {
    /* storage unavailable: keep playing with the in-memory profile */
  }
}

export function isCharacterUnlocked(profile, id) {
  return (profile.unlockedCharacters || []).includes(id);
}

export function isMapUnlocked(profile, id) {
  return (profile.unlockedMaps || []).includes(id);
}

// Award a finished run: XP, bests, and any unlocks it triggers.
// Casual (Zen) runs are practice only: no XP, records, missions or unlocks.
// Daily runs earn XP but keep their own daily best in main.js and never
// overwrite the map record book, missions or the personal-best ghost.
export function grantRun(profile, run) {
  const p = JSON.parse(JSON.stringify(profile));
  const prevLevel = levelForXp(p.xp || 0);
  const casual = !!run.casual;
  const daily = !!run.daily;
  const xpGained = casual
    ? 0
    : Math.round((run.distance || 0) / 8) +
      (run.rings || 0) * 20 +
      (run.finished ? 150 : 0) +
      (run.missionXp || 0) +
      (run.secretXp || 0) +
      (run.raceXp || 0);

  // Practice (Zen) touches nothing at all: no runs, XP, records or unlocks.
  if (casual) return { profile: p, xpGained: 0, levelUps: 0, unlocked: [] };

  p.xp = (p.xp || 0) + xpGained;
  p.runs = (p.runs || 0) + 1;
  if (!daily) p.rings = (p.rings || 0) + (run.rings || 0);
  p.level = levelForXp(p.xp || 0);

  if (!daily && run.missions?.length) {
    p.missions = p.missions || {};
    const done = new Set(p.missions[run.mapId] || []);
    for (const id of run.missions) done.add(id);
    p.missions[run.mapId] = [...done];
  }

  if (!daily) {
    p.bestByMap = p.bestByMap || {};
    const best = p.bestByMap[run.mapId] || { score: 0, distance: 0 };
    best.score = Math.max(best.score || 0, run.score || 0);
    best.distance = Math.max(best.distance || 0, Math.round(run.distance || 0));
    best.rings = Math.max(best.rings || 0, run.rings || 0);
    best.finished = !!best.finished || !!run.finished;
    p.bestByMap[run.mapId] = best;
  }

  p.unlockedCharacters = Array.isArray(p.unlockedCharacters) ? p.unlockedCharacters : [CHARACTERS[0].id];
  p.unlockedMaps = Array.isArray(p.unlockedMaps) ? p.unlockedMaps : [];
  const unlocked = [];
  for (const c of CHARACTERS) {
    if (p.unlockedCharacters.includes(c.id)) continue;
    if (characterMeetsUnlock(c, p.level, run)) {
      p.unlockedCharacters.push(c.id);
      unlocked.push({ type: "character", id: c.id, name: c.name });
    }
  }
  for (const m of MAPS) {
    if (p.level >= (m.unlockLevel || 0) && !p.unlockedMaps.includes(m.id)) {
      p.unlockedMaps.push(m.id);
      unlocked.push({ type: "map", id: m.id, name: m.name });
    }
  }

  return { profile: p, xpGained, levelUps: p.level - prevLevel, unlocked };
}

// Unlock rules live here only. A flyer can unlock by level OR by a single-run
// achievement (`unlock: { type: "run", stat, atLeast }`), whichever comes first.
export function characterMeetsUnlock(character, level, run = null) {
  if (!character) return false;
  if (level >= (character.unlockLevel || 0)) return true;
  const u = character.unlock;
  if (!u) return false;
  if (u.type === "level") return level >= (u.level ?? 0);
  if (u.type === "run" && run) {
    const value = u.stat === "finished" ? (run.finished ? 1 : 0) : Number(run[u.stat] ?? 0);
    return value >= (u.atLeast ?? 0);
  }
  return false;
}

// ------------------------------------------------------------- medals

// Medal score targets scale with the course: distance score plus a share of
// the rings a clean run could collect.
export function medalTargets(map) {
  const len = Math.max(1200, 60 - (map?.finishZ ?? -8600));
  const ringMax = Math.round(len / 330) * 250;
  return {
    bronze: Math.round(len * 0.35 + ringMax * 0.25),
    silver: Math.round(len * 0.6 + ringMax * 0.5),
    gold: Math.round(len * 0.85 + ringMax * 0.8),
  };
}

export function medalFor(map, bestScore = 0) {
  const t = medalTargets(map);
  if (bestScore >= t.gold) return "gold";
  if (bestScore >= t.silver) return "silver";
  if (bestScore >= t.bronze) return "bronze";
  return null;
}

// Three stars per mountain: finish it, thread a mountain-scaled ring target
// (harder maps demand fewer), earn gold.
export function ringTargetFor(map) {
  const d = Math.min(5, Math.max(1, map?.difficulty ?? 1));
  return Math.max(5, 9 - Math.round((d - 1) * 0.8));
}

export function starsFor(map, best = {}) {
  const t = medalTargets(map);
  return [!!best.finished, (best.rings || 0) >= ringTargetFor(map), (best.score || 0) >= t.gold];
}

// Total stars earned across every mountain (drives livery unlocks).
export function totalStars(profile) {
  let n = 0;
  for (const m of MAPS) n += starsFor(m, profile?.bestByMap?.[m.id] || {}).filter(Boolean).length;
  return n;
}
