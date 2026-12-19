# PRIMAL RIFT — Audio

Two modules, no audio assets:

- `apps/primal-rift/js/audio.js` — the `Audio` class: synthesized SFX cues.
- `apps/primal-rift/js/music.js` — the `Music` class: adaptive layered music.

Everything is oscillators/noise shaped by gain envelopes. This document covers
the cue list, the music engine, and exactly how `main.js` should drive it.
`main.js` is **not** changed by this work; the wiring below is the proposal.

---

## 1. Signal flow

```
SFX voices ─┐
            ├─> Audio.master (gain 0.3) ─> DynamicsCompressor ─> destination
Music out ──┘
```

Music connects its own output gain to `audio.master`, so it shares the master
level, the compressor and the mute state with SFX.

---

## 2. SFX (`audio.js`)

```js
const audio = new Audio();
audio.init();                 // lazily on first input, as browsers require
audio.play('hit');            // name, optional pitch
audio.play('die', -0.4);       // pitch is a multiplier offset: p = 1 + pitch
audio.muted = true;           // the M key toggles this
```

Low-level helpers (also usable by other modules that hold `world.audio`):
`tone(freq, dur, type, vol, slide, delay)` and
`noise(dur, vol, freq, q, delay)`.

### Cue list

| Cue | Suggested caller | Character |
|---|---|---|
| `swing` | player attack active window | short filtered noise sweep |
| `hit` | enemy hurt (non-crit) | noise thud + low square |
| `crit` | crit, stagger, (currently reactions) | brighter noise + two-tone stab |
| `dash` | dash | airy noise + falling sine |
| `cast` | elemental cast, wisp/boss casts | two rising saw/sine tones |
| `boom` | AoE, boss slam/beam/phase | heavy low noise + sub drop |
| `hurt` | player takes damage | square drop + mid noise |
| `die` | enemy death, player death, boss death | long falling saw + rumble |
| `pick` | boon offer/pick, weapon evolve | two-note sparkle |
| `ui` | menu confirm, pause | tiny square blip |
| `wave` | wave start, boss banner | saw swell + noise |
| `tele` | enemy/boss wind-up | high ping |
| **`select`** | hero pick confirm | bright two-note confirm |
| **`evolve`** | weapon tier up | rising triad + shimmer |
| **`bossphase`** | Rift Warden phase gate | sub hit + dark noise |
| **`bossdie`** | Rift Warden death | long falling saw + double rumble |
| **`reaction`** | elemental reaction proc | zing + noise snap |
| **`boon`** | boon card chosen | soft major chord |

All cues are short (≤ ~1 s) and sit under the compressor. New cues reuse the
existing `tone`/`noise` helpers, so they inherit `audio.muted`.

> Call sites still use the older generic cues (`pick` for boons and evolution,
> `boom` for boss phases, `crit` for reactions). Swapping them for the new names
> is a follow-up in the files that own those call sites.

---

## 3. Music engine (`music.js`)

```js
import { Music } from './music.js';

const music = new Music();
music.start(audio);                       // safe before or after audio.init()
music.setMood({ depth: 1, combat: 0, boss: 0, hp: 1 });
music.stop();
```

`start()` is idempotent. If `audio.ctx` does not exist yet it polls lightly
(every 120 ms) until `audio.init()` creates it, then builds. `stop()` fades out,
stops the drone oscillators and disconnects the graph.

### Layers

| Layer | Sources | Level driver |
|---|---|---|
| `drone` | 3 continuous oscillators (root, octave, fifth) | always on; root retuned by `depth` |
| `pulse` | kick, off-beat kick, hat, snare | `combat` (0.10 → 0.50) |
| `arp` | triangle + octave sine, pentatonic | off below 0.04 combat, else `0.06 + combat·0.34` |
| `boss` | square + detuned saw tritone pulse | off unless `boss > 0`, else `0.30 + boss·0.35` |

Layer gains fade with `setTargetAtTime` (0.5 s), so mood changes cross-fade.

### Mood mapping (`setMood`)

| Field | Range | Effect |
|---|---|---|
| `depth` | ≥ 1 | Retunes the drone through a minor-pentatonic ladder from A1 (one step per depth band). |
| `combat` | 0..1 | Pulse level and density; arp fades in and speeds from every 4th step → 2 → 1; arp jumps an octave above 0.5; snare above 0.6. |
| `boss` | 0..1 | Fades in the boss layer (half-note tritone pulse). |
| `hp` | 0..1 | Below 0.35 adds a soft heartbeat kick on steps 0 and 3. |

`setMood` takes any subset and diffs values: unchanged fields schedule nothing,
so a caller can pass derived values often without pile-ups.

---

## 4. Wiring into `main.js`

### 4.1 Setup

```js
import { Music } from './music.js';
// ...
const audio = new Audio();
const music = new Music();
window.addEventListener('keydown', () => { audio.init(); music.start(audio); }, { once: true });
```

The existing once-keydown handler only calls `audio.init()`; extend it as above.
`start()` also tolerates being called before `init()` completes, so the select
screen's `audio.init()` path can call `music.start(audio)` too.

### 4.2 Run and chamber transitions

In `newRun()`, after `world.chamber.start(world)`:

```js
music.setMood({ depth: world.depth, combat: 0, boss: 0, hp: 1 });
```

In `nextChamber()`, after the new chamber starts:

```js
music.setMood({
  depth: world.depth,
  combat: 0,
  boss: world.chamber.isBoss ? 1 : 0,
  hp: world.player.hp / world.player.maxHp,
});
```

That single call covers boss chambers: `Chamber.isBoss` is `depth % 3 === 0`, and
`Chamber.start()` spawns the Warden. If the boss mood should track phases, also
call `music.setMood({ boss: world.boss.phase / 3 })` wherever the Warden changes
phase (the `boss.js` phase gate).

### 4.3 Combat state

Drive it from `tick()` at the edges, not per frame. Add a helper near the run
functions and call it after `world.chamber.update(dt, world)`:

```js
let lastCombat = -1;
let lastHpBucket = -1;

function updateMusicMood() {
  const p = world.player;
  if (!p || world.mode !== 'run') return;
  const combat = world.enemies.some((e) => !e.dead) ? 1 : 0;
  const hpBucket = Math.ceil((p.hp / p.maxHp) * 10); // 0..10
  if (combat === lastCombat && hpBucket === lastHpBucket) return;
  lastCombat = combat;
  lastHpBucket = hpBucket;
  music.setMood({ combat, boss: world.boss ? 1 : 0, hp: p.hp / p.maxHp });
}
```

Reset `lastCombat`/`lastHpBucket` to `-1` in `newRun()` so a fresh run re-sends
its mood.

Optional softer mix: use `combat: 0.5` while the wave banner is up
(`world.chamber.banner > 0`) and `1` once enemies are actually engaged.

### 4.4 Boons, pause, death, restart

```js
// world.offerBoons(): the chamber just cleared
music.setMood({ combat: 0 });

// pickBoon(): reward chosen, next chamber starts immediately
music.setMood({ combat: 0 });

// death (world.playerDied)
music.setMood({ combat: 0, boss: 0 });
music.stop();                    // or keep the drone and skip stop()

// restart (R) -> newRun() runs again; if music was stopped:
music.start(audio);
music.setMood({ depth: 1, combat: 0, boss: 0, hp: 1 });
```

Pause has no dedicated API: to actually silence the music while paused, suspend
the shared context (`audio.ctx.suspend()` on pause, `audio.ctx.resume()` on
resume); the scheduler stops advancing while suspended and resumes cleanly.

---

## 5. Muting

- **Everything (default):** the M key already flips `audio.muted` in `tick()`.
  SFX helpers early-return while muted, and the music scheduler reads
  `audio.muted` every tick and ramps its output to 0 (0.05 s). Unmute ramps it
  back. No extra music wiring is needed.
- **Music only:** call `music.stop()` (and `music.start(audio)` to bring it back).
- **Programmatic / options menu:** set `audio.muted = true` for a global mute;
  a future PR-004 options screen can add separate `sfxVolume`/`musicVolume`
  fields (`Music.volume` already exists, default 0.55).

---

## 6. Performance budget

- **Voices per layer ≤ 8:** drone 3 persistent oscillators; pulse at most 4
  short voices (kick, off-beat kick, hat, snare/heartbeat); arp 2; boss 2.
- Scheduling runs on the AudioContext clock: a 60 ms wake-up schedules 180 ms
  ahead (16th notes at 92 BPM), with a 32-step guard after a stall. The timer
  never plays a note itself.
- One shared 0.5 s noise buffer; every one-shot disconnects in `onended`;
  `stop()` stops and disconnects the drone and output.
- The pattern only advances while `ctx.state === 'running'`, so a suspended
  context cannot queue a burst.

---

## 7. Validation

```sh
TMP=/private/var/folders/q7/p_y9npxn7xb6zbsw9r8zk11m0000gn/T/opencode
cp apps/primal-rift/js/audio.js "$TMP/audio.mjs"
cp apps/primal-rift/js/music.js "$TMP/music.mjs"
node --check "$TMP/audio.mjs"   # audio.js OK
node --check "$TMP/music.mjs"   # music.js OK
```

Only `apps/primal-rift/js/audio.js`, `apps/primal-rift/js/music.js` and this
document are part of this change.

---

## 8. Follow-ups

- Wire `Music` into `main.js` with the snippets in §4 (main.js is owned by the
  orchestrator while agents share the tree).
- Swap generic cues at call sites: `pick` → `boon` (boon pick), `pick` →
  `evolve` (`syncWeaponTier`), `boom` → `bossphase` (`boss.js` phase gate),
  add `bossdie` in `world.killBoss`, `reaction` in the reaction branch of
  `world.damageEnemy`, and `select` on hero confirm.
- PR-004 options menu: independent SFX/music volume and a persistent mute.
- Per-depth melodic themes (each depth band could pick its own arp scale).
- Tie `boss` intensity to the Warden's phase (currently a 0/1 switch).
- Duck music briefly during the boss-death slow motion.
