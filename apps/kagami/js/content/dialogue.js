// KAGAMI dialogue (WS-4, KG-019; stripped to two conversations in KG-054).
//
// KAGAMI 3.0 tells exactly two conversations, both linear:
//   1. cold_open   - Kiku at the start, eight short lines, skipped with Esc.
//   2. thief_final - the Mirror Thief before her arena, six lines.
// No NPC chatter, no quests, no branching ending. The ending is a still.
//
// Data-only trees with portrait expression keys. The integration reads
// SPEAKERS for portraits; the content lab plays the trees with mock state.

export const SPEAKERS = {
  hina: { name: 'Hina', portrait: 'hina', faces: ['neutral', 'dry', 'worried', 'soft', 'hurt'] },
  kiku: { name: 'Kiku', portrait: 'kiku', faces: ['smug', 'bored', 'serious', 'sweet', 'alarmed'] },
  moon: { name: 'The Moon', portrait: 'moon', faces: ['distant', 'wounded', 'vain', 'tender'] },
  thief: { name: 'Mirror Thief', portrait: 'thief', faces: ['masked', 'cracked', 'furious', 'sad'] },
  nagi: { name: 'Nagi', portrait: 'nagi', faces: ['gruff', 'focused', 'proud'] },
  suzu: { name: 'Suzu', portrait: 'suzu', faces: ['warm', 'knowing'] },
  enji: { name: 'Enji', portrait: 'enji', faces: ['sleepy', 'keen'] },
};

export const DIALOGUE_SCHEMA = {
  dialogue: { id: 'string', start: 'node id', nodes: 'Record<nodeId, DialogueNode>' },
  node: {
    who: 'speaker id from SPEAKERS',
    face: 'expression key from SPEAKERS[who].faces',
    text: 'string, one or two short lines',
    next: 'node id (optional)',
    set: 'flag ids set when the node is reached (optional)',
    end: 'true when the tree ends here',
  },
  rules: [
    'Every node ends with next or end.',
    'The 3.0 trees are linear: no choices, no grants.',
    'The whole conversation is skippable with Esc.',
  ],
};

function defineDialogue(id, entries) {
  const nodes = {};
  const ids = entries.map((e, i) => e.id ?? `${id}_${i}`);
  entries.forEach((e, i) => {
    const nodeId = ids[i];
    if (Array.isArray(e)) {
      const [who, face, text] = e;
      nodes[nodeId] = { who, face, text, ...(i < entries.length - 1 ? { next: ids[i + 1] } : { end: true }) };
    } else {
      const node = { ...e };
      if (!node.next && !node.choices && !node.end && i < entries.length - 1) node.next = ids[i + 1];
      if (i === entries.length - 1 && !node.next && !node.choices) node.end = true;
      nodes[nodeId] = node;
    }
  });
  return { id, start: ids[0], nodes };
}

const DIALOGUES = [
  // 1. Cold open: seven short lines, all skippable.
  defineDialogue('cold_open', [
    ['kiku', 'smug', 'The moon is gone, keeper. Rude of it.'],
    ['hina', 'dry', 'I noticed. The sky is empty.'],
    ['kiku', 'bored', 'Not empty. Stolen. There is a difference and it matters.'],
    ['kiku', 'serious', 'Something wearing our reflection took it downstairs.'],
    ['hina', 'neutral', 'Then I will take it back.'],
    ['kiku', 'sweet', 'Good. Try to look graceful while hitting things.'],
    ['kiku', 'smug', 'Go on. The shrine keeps your progress. It always does.'],
  ]),

  // 2. The Thief, before the pre-final mirror arena: six lines, no more.
  defineDialogue('thief_final', [
    ['thief', 'masked', 'You came down wearing my face.'],
    ['hina', 'neutral', 'I came down wearing my own.'],
    ['thief', 'cracked', 'I was you. Last cycle. I failed.'],
    ['hina', 'worried', 'Then tell me how.'],
    ['thief', 'sad', 'You do not stop. That is what I am counting on.'],
    ['thief', 'cracked', 'Do not disappoint me. Again.'],
  ]),
];

export const DIALOGUE = Object.fromEntries(DIALOGUES.map((d) => [d.id, d]));

// Kept as empty exports so older labs and systems still import cleanly.
// The companion barks and the quest graph are retired in 3.0.
export const KIKU_BARKS = {};
export const QUEST_HOOKS = {};

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export function validateDialogue(dialogue, speakers = SPEAKERS) {
  const errors = [];
  const id = dialogue?.id ?? '(no id)';
  const push = (m) => errors.push(`${id}: ${m}`);
  if (!dialogue?.nodes || !dialogue.start) return { ok: false, errors: [`${id}: missing nodes or start`] };
  if (!dialogue.nodes[dialogue.start]) push(`start "${dialogue.start}" does not exist`);
  for (const [nodeId, node] of Object.entries(dialogue.nodes)) {
    const sp = speakers[node.who];
    if (!sp) push(`${nodeId}: unknown speaker "${node.who}"`);
    else if (!sp.faces.includes(node.face)) push(`${nodeId}: "${node.face}" is not a ${node.who} face`);
    if (typeof node.text !== 'string') push(`${nodeId}: text must be a string`);
    if (node.next && !dialogue.nodes[node.next]) push(`${nodeId}: next "${node.next}" missing`);
    if (node.choices) {
      node.choices.forEach((c, i) => {
        if (!c.text) push(`${nodeId}: choice ${i} has no text`);
        if (!dialogue.nodes[c.next]) push(`${nodeId}: choice ${i} next "${c.next}" missing`);
      });
    }
    if (!node.next && !node.choices && !node.end) push(`${nodeId}: dead end (no next, choices or end)`);
  }
  // Reachability
  const seen = new Set();
  const queue = [dialogue.start];
  while (queue.length) {
    const n = queue.shift();
    if (!n || seen.has(n) || !dialogue.nodes[n]) continue;
    seen.add(n);
    const node = dialogue.nodes[n];
    if (node.next) queue.push(node.next);
    for (const c of node.choices ?? []) queue.push(c.next);
  }
  for (const n of Object.keys(dialogue.nodes)) if (!seen.has(n)) push(`${n}: unreachable`);
  return { ok: errors.length === 0, errors };
}

export function validateAllDialogues() {
  const errors = Object.values(DIALOGUE).flatMap((d) => validateDialogue(d).errors);
  return { ok: errors.length === 0, errors };
}
