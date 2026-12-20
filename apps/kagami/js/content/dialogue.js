// KAGAMI dialogue (WS-4, KG-019).
// Data-only trees with portrait expression keys. The ui thread reads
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
    choices: '[{ text, next, require?: flag, set?: flag[], grant?: item }] (optional)',
    set: 'story flag ids set when the node is reached (optional)',
    grant: '{ petals?, charm?, shard?, talisman?, key? } (optional)',
    end: 'true when the tree ends here',
  },
  rules: [
    'Every node ends with next, choices or end.',
    'Choices may require a flag; unavailable choices are hidden, not greyed.',
    'Flags are permanent story progress and survive death and checkpoints.',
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
  defineDialogue('prologue_missing_moon', [
    ['kiku', 'smug', 'You polished that mirror all morning. The moon is still missing.'],
    ['hina', 'dry', 'The mirror is clean. The sky is not my department.'],
    ['kiku', 'smug', 'It is now. I\'m Kiku. Consultant.'],
    ['hina', 'dry', 'To whom?'],
    ['kiku', 'sweet', 'To the moon. She\'s a difficult client.'],
    ['hina', 'worried', 'There\'s a road under the shrine that shouldn\'t be here.'],
    ['kiku', 'bored', 'There\'s a road under everything. Usually it\'s upside down.'],
    ['hina', 'neutral', 'Stay behind me.'],
    ['kiku', 'smug', 'Absolutely not.'],
    { id: 'end', who: 'kiku', face: 'smug', text: 'Try to keep up, keeper.', set: ['story_road_open'], end: true },
  ]),

  defineDialogue('story_shard_in_bell', [
    ['hina', 'worried', 'The bell was ringing. Nothing touched it.'],
    ['kiku', 'bored', 'Bells are like that. Very dramatic.'],
    ['hina', 'soft', 'There\'s a piece of the moon inside it.'],
    ['kiku', 'serious', 'The world is made of her memory. Try not to drop it.'],
    ['hina', 'dry', 'I never drop anything.'],
    ['kiku', 'smug', 'You dropped me earlier.'],
    ['hina', 'dry', 'That was a rescue.'],
    { id: 'end', who: 'hina', face: 'dry', text: 'Then I\'ll carry it carefully.', set: ['shard_bell_found'], end: true },
  ]),

  defineDialogue('bamboo_arrival', [
    ['kiku', 'bored', 'The cloud sea. Mind the wind. It has opinions.'],
    ['hina', 'neutral', 'The floor is optional here.'],
    ['kiku', 'smug', 'So is the ceiling. Enjoy.'],
  ]),

  defineDialogue('inkwell_arrival', [
    ['hina', 'neutral', 'Everything here is wet and looks at me.'],
    ['kiku', 'smug', 'That\'s ink. The looking is extra.'],
  ]),

  defineDialogue('story_thief_first', [
    ['thief', 'masked', 'You\'re late.'],
    ['hina', 'neutral', 'I didn\'t know we had an appointment.'],
    ['thief', 'cracked', 'You always make the same joke. It was funnier the first time.'],
    ['hina', 'worried', 'Who are you?'],
    ['thief', 'masked', 'Someone who knows your name before you say it. Hina.'],
    ['kiku', 'alarmed', 'We should go. Now. That way. Any way.'],
    ['hina', 'worried', 'You know her.'],
    ['kiku', 'serious', 'I know the road she\'s standing on. Move.'],
    { id: 'end', who: 'kiku', face: 'serious', text: 'Move first. Be curious later.', set: ['thief_seen'], end: true },
  ]),

  defineDialogue('bell_widow_gate', [
    ['kiku', 'serious', 'The Bell Widow. She rings for the dead, and she has excellent posture.'],
    ['hina', 'neutral', 'Any advice?'],
    ['kiku', 'smug', 'Parry on the second ring. Never the first.'],
    ['hina', 'dry', 'And if I miss?'],
    ['kiku', 'sweet', 'I\'ll say something encouraging from over here.'],
  ]),

  defineDialogue('ink_crane_gate', [
    ['kiku', 'serious', 'The Ink Crane paints as it fights. Step where the brush has already been.'],
    ['hina', 'neutral', 'So the floor is a lie.'],
    ['kiku', 'smug', 'The floor is a painting. Different problem.'],
  ]),

  defineDialogue('mirror_thief_gate', [
    ['thief', 'masked', 'You brought the fox. She brought you.'],
    ['kiku', 'alarmed', 'I resent that.'],
    ['thief', 'cracked', 'You\'ll fight me with my own hands, Hina. I know every move you have. I invented half of them.'],
    ['hina', 'neutral', 'Then you know I don\'t stop.'],
    ['thief', 'sad', 'That\'s what I\'m counting on.'],
    { id: 'end', who: 'thief', face: 'sad', text: 'Don\'t disappoint me. Again.', set: ['thief_gate_seen'], end: true },
  ]),

  defineDialogue('moon_reveal', [
    ['moon', 'wounded', 'You took your time, keeper.'],
    ['hina', 'worried', 'You\'re the moon.'],
    ['moon', 'vain', 'Obviously. Who else would hang this badly?'],
    ['kiku', 'serious', 'She stole herself, Hina. She got tired of being worshipped.'],
    ['moon', 'wounded', 'I got tired of being looked at. There is a difference.'],
    ['hina', 'worried', 'The Thief. She\'s me.'],
    ['moon', 'tender', 'She was. Last cycle. She failed. You are allowed to do better.'],
    ['hina', 'hurt', 'And you? You lied.'],
    ['kiku', 'sweet', 'I\'m the moon\'s messenger. I\'m sorry I lied. I\'m not sorry I was charming.'],
    ['hina', 'dry', 'You\'re not charming.'],
    ['kiku', 'smug', 'I\'m a little charming.'],
    { id: 'end', who: 'moon', face: 'tender', text: 'Come up. I want to see what you do with me.', set: ['moon_revealed'], end: true },
  ]),

  defineDialogue('sanctum_arrival', [
    ['hina', 'neutral', 'It\'s the shrine. Upside down.'],
    ['kiku', 'bored', 'It\'s the shrine as it remembers itself. Try not to take it personally.'],
    ['hina', 'dry', 'The moon is below us.'],
    ['kiku', 'smug', 'She\'s shy.'],
  ]),

  defineDialogue('final_choice', [
    ['moon', 'tender', 'One choice, keeper. Put me back, or keep this.'],
    ['hina', 'worried', 'Keep what?'],
    ['moon', 'wounded', 'The reflection. The spirits live here. They always have. If I go back, this world folds.'],
    ['kiku', 'serious', 'Don\'t look at me. I live in both. It\'s very tiring.'],
    ['hina', 'worried', 'And the Thief?'],
    ['moon', 'tender', 'She stays where the mirror leaves her.'],
    {
      id: 'choose', who: 'hina', face: 'neutral', text: 'The moon waits. The mirror waits.',
      choices: [
        { text: 'Put the moon back.', next: 'restore' },
        { text: 'Keep the reflection.', next: 'keep' },
      ],
    },
    { id: 'restore', who: 'hina', face: 'soft', text: 'The sky was never mine. Put her back.' },
    ['moon', 'tender', 'Thank you. I think I\'ll be less vain. Slightly.'],
    ['kiku', 'bored', 'The spirits will be upset.'],
    ['hina', 'dry', 'They can visit.'],
    { id: 'restore_end', who: 'moon', face: 'tender', text: 'Goodnight, keeper.', set: ['ending_restore'], end: true },
    { id: 'keep', who: 'hina', face: 'soft', text: 'The moon stays here. The spirits keep their home.' },
    ['moon', 'vain', 'Then I am a reflection forever. How fashionable.'],
    ['kiku', 'smug', 'The shrine will be very busy.'],
    ['hina', 'dry', 'Good. I like busy.'],
    { id: 'keep_end', who: 'moon', face: 'vain', text: 'Then I shall be the most beautiful reflection.', set: ['ending_reflection'], end: true },
  ]),

  defineDialogue('bell_widow_after', [
    ['kiku', 'bored', 'She rang her last. Take the bell shard.'],
    ['hina', 'hurt', 'That was a person.'],
    ['kiku', 'serious', 'They usually are.'],
  ]),

  defineDialogue('ink_crane_after', [
    ['hina', 'neutral', 'The painting stopped.'],
    ['kiku', 'smug', 'No, it finished. Different thing.'],
  ]),

  defineDialogue('mirror_thief_after', [
    ['thief', 'cracked', 'You did it faster than I did.'],
    ['hina', 'worried', 'Did you have a fox?'],
    ['thief', 'sad', 'I had a fox.'],
    ['kiku', 'alarmed', 'I\'m not a possession.'],
    ['thief', 'cracked', 'She\'s exactly the same.'],
    ['hina', 'soft', 'Go rest.'],
    ['thief', 'sad', 'I\'ve been resting for a hundred years.'],
    { id: 'end', who: 'hina', face: 'soft', text: 'Then rest here. The shrine remembers.', set: ['thief_resolved'], end: true },
  ]),

  defineDialogue('paper_moon_after', [
    ['moon', 'wounded', 'You unfolded me.'],
    ['hina', 'dry', 'You were in the way.'],
    ['moon', 'vain', 'Rude. Correct, but rude.'],
  ]),

  defineDialogue('drifting_isle', [
    ['kiku', 'bored', 'An island only in the reflection. I\'m sure it\'s nothing.'],
    ['hina', 'neutral', 'It has a charm on it.'],
    ['kiku', 'smug', 'I\'m sure it\'s a nothing with a charm.'],
  ]),

  // --- Hub NPCs -----------------------------------------------------------
  defineDialogue('forge_intro', [
    ['nagi', 'gruff', 'Mirror-smith. Bring me shards and charms, I\'ll make them agree.'],
    ['hina', 'neutral', 'They argue?'],
    ['nagi', 'focused', 'Everything argues. Forging is mediation.'],
  ]),

  defineDialogue('forge_socket', [
    ['nagi', 'focused', 'A shard in the right socket raises the charm a tier. Wrong socket, it just sulks.'],
    ['hina', 'dry', 'Charm diplomacy.'],
    ['nagi', 'proud', 'My life\'s work.'],
  ]),

  defineDialogue('altar_intro', [
    ['suzu', 'warm', 'The altar keeps what you\'ve earned. It does not keep what you\'ve lost. There is no such thing here.'],
    ['hina', 'neutral', 'That\'s reassuring.'],
    ['suzu', 'knowing', 'It\'s policy.'],
  ]),

  defineDialogue('altar_upgrade', [
    ['suzu', 'warm', 'Petals for the shrine. The shrine remembers. Permanently, keeper.'],
    ['hina', 'dry', 'I like permanently.'],
    ['suzu', 'knowing', 'So does the shrine.'],
  ]),

  defineDialogue('gallery_intro', [
    ['enji', 'sleepy', 'Boss memories. Stand still and they\'ll stand stiller.'],
    ['hina', 'dry', 'That\'s not a word.'],
    ['enji', 'keen', 'It is in the gallery.'],
  ]),

  defineDialogue('gallery_bosses', [
    ['enji', 'keen', 'Four portraits so far. The mirrors remember the fights better than you do.'],
    ['hina', 'worried', 'Do they remember losing?'],
    ['enji', 'sleepy', 'They remember everything. That\'s the point of a gallery.'],
  ]),

  defineDialogue('kiku_hub', [
    ['kiku', 'smug', 'Hub day. I like hub day. Nobody hits me.'],
    ['hina', 'dry', 'I could fix that.'],
    ['kiku', 'alarmed', 'I withdraw the sentiment.'],
  ]),
];

export const DIALOGUE = Object.fromEntries(DIALOGUES.map((d) => [d.id, d]));

// Contextual companion lines. Systems pick a line by key; no logic here.
export const KIKU_BARKS = {
  on_flip: ['The world is on its other face. Try not to think about it.', 'You look better in indigo. Don\'t tell anyone I said that.', 'Careful. The reflection has opinions about floors.'],
  on_parry: ['Second ring. I told you.', 'That was almost elegant.', 'Do it again and I\'ll be impressed.'],
  low_hp: ['You are leaking.', 'Hina. Petals. You are losing petals.', 'I could carry you. I won\'t, but I could.'],
  on_death: ['The shrine keeps everything. Walk back.', 'You dropped nothing. You never do.', 'Get up. The moon is embarrassed for you.'],
  boss: ['Big one. Second ring.', 'If it paints the floor, don\'t stand on the wet part.', 'I\'ll be right here. Strategically.'],
  secret: ['Oh. That was hidden.', 'You found it. I definitely knew it was there.', 'A secret. How nostalgic.'],
};

// Quests live here as flag graphs; npcs.js attaches them to characters.
export const QUEST_HOOKS = {
  shrine_restoration: {
    id: 'shrine_restoration', name: 'Four Lanterns', giver: 'suzu', optional: false,
    hook: 'Four lanterns around the hub are out. Each region holds one.',
    stages: [
      { flag: 'story_road_open', text: 'The road under the shrine is open.' },
      { flag: 'bell_widow_defeated', text: 'The Bell Widow\'s lantern is lit.' },
      { flag: 'ink_crane_defeated', text: 'The Ink Crane\'s lantern is lit.' },
      { flag: 'mirror_thief_defeated', text: 'The Ink Mirror\'s lantern is lit.' },
      { flag: 'moon_revealed', text: 'The fourth lantern shows the moon.' },
    ],
    reward: { petals: 150, charm: 'shrine-bell' },
  },
  forged_memory: {
    id: 'forged_memory', name: 'A Memory for Nagi', giver: 'nagi', optional: true,
    hook: 'Nagi wants a shard from every region to make something she won\'t describe.',
    stages: [
      { flag: 'shard_bell_found', text: 'A bell shard from the shrine.' },
      { flag: 'shard_bamboo_found', text: 'A wind shard from the cloud sea.' },
      { flag: 'shard_ink_found', text: 'An ink shard from the depths.' },
    ],
    reward: { charm: 'moonthread', petals: 60 },
  },
  unfinished_portrait: {
    id: 'unfinished_portrait', name: 'The Unfinished Portrait', giver: 'enji', optional: true,
    hook: 'Enji says one portrait in the gallery is blank. It is waiting for the Thief.',
    stages: [
      { flag: 'thief_seen', text: 'You saw her face.' },
      { flag: 'thief_resolved', text: 'She put the mask down.' },
    ],
    reward: { petals: 100, memory: 'mirror_thief' },
  },
};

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
