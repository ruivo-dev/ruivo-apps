// KAGAMI quests (WS-4, KG-019).
// Quests are flag graphs, not timers: a stage is done when its story flag is
// set, and a reward is claimed once, permanently. No quest can fail or expire.
import { QUEST_HOOKS } from '../content/dialogue.js';
import { grant, hasFlag, setFlag } from './progress.js';

export function questView(state, questId) {
  const quest = QUEST_HOOKS[questId];
  if (!quest) return null;
  const stages = quest.stages.map((s) => ({ ...s, done: hasFlag(state, s.flag) }));
  const done = stages.filter((s) => s.done).length;
  return {
    ...quest,
    stages,
    done,
    complete: done === stages.length,
    claimed: hasFlag(state, `quest_claimed:${questId}`),
  };
}

export function allQuests(state) {
  return Object.keys(QUEST_HOOKS).map((id) => questView(state, id));
}

export function claimQuest(state, questId) {
  const view = questView(state, questId);
  if (!view) return { ok: false, reason: 'unknown' };
  if (!view.complete) return { ok: false, reason: 'incomplete', done: view.done };
  if (view.claimed) return { ok: false, reason: 'claimed' };
  setFlag(state, `quest_claimed:${questId}`);
  const log = grant(state, view.reward);
  return { ok: true, questId, reward: view.reward, log };
}
