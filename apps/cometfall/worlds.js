/**
 * worlds.js - the six casino areas.
 *
 * Each world is five stages: four tables and a boss table. Clearing a world's
 * boss unlocks the next area as a starting point, so progress is saved even
 * though every run starts a fresh build. Beyond world six the tables loop
 * with a new number so the run can keep going.
 */

export const STAGES_PER_WORLD = 5;

export const WORLDS = [
  { id: 1, name: "Brass Lobby", blurb: "Red carpet, low blinds.", theme: 0 },
  { id: 2, name: "Emerald Room", blurb: "Green felt and fast company.", theme: 1 },
  { id: 3, name: "Blue Table", blurb: "High stakes under cool neon.", theme: 2 },
  { id: 4, name: "Golden Floor", blurb: "Amber lights and heavy bets.", theme: 3 },
  { id: 5, name: "Ruby Vault", blurb: "The house keeps its best here.", theme: 4 },
  { id: 6, name: "Violet Pit", blurb: "Last table before the jackpot.", theme: 5 },
];

export const worldByNumber = (n) =>
  WORLDS[Math.max(0, Math.min(WORLDS.length - 1, (Math.round(Number(n)) || 1) - 1))];

/** 0-based world index for a global stage number (loops past the last world). */
export function worldIndexForStage(stage) {
  return Math.floor((Math.max(1, stage) - 1) / STAGES_PER_WORLD) % WORLDS.length;
}

export const worldForStage = (stage) => WORLDS[worldIndexForStage(stage)];

/** 1-based table number within the world's five stages. */
export const stageStep = (stage) => ((Math.max(1, stage) - 1) % STAGES_PER_WORLD) + 1;

export const isWorldBoss = (stage) => stageStep(stage) === STAGES_PER_WORLD;

export const stageTheme = (stage) => worldForStage(stage).theme;

/** Display name for a stage: the area, numbered after the last world. */
export function stageDisplayName(stage) {
  const world = worldForStage(stage);
  const lap = Math.floor((Math.max(1, stage) - 1) / (STAGES_PER_WORLD * WORLDS.length));
  return lap > 0 ? `${world.name} ${lap + 1}` : world.name;
}

/** Power-ups granted when a run starts at a later world. */
export const headStartPicks = (world) =>
  Math.max(0, (Math.max(1, Math.round(Number(world)) || 1) - 1) * STAGES_PER_WORLD);
