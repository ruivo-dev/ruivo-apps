// WS-7 integration: KAGAMI as one game (Flow 3.0).
//
// One loop, one input system, one game state. The engine (WS-1) renders, the
// combat layer (WS-2) owns verbs and bodies, the art pipeline (WS-3) draws,
// the content modules (WS-4) say what exists, audio (WS-5) plays and UI (WS-6)
// is the interface. This file wires them together and owns the 3.0 flow:
//
//   title -> (Continue: Shrine) | (New Game: cold open -> arena)
//   arena -> 1 of 3 skills -> next arena ... -> mini-boss -> boss
//   boss -> keystone -> Shrine -> next region ... -> Paper Moon -> THE END
//
// Death is a retry of the arena you fell in: full HP and Luster, every skill,
// petal and unlock kept. The Shrine is a menu (Gate / Mirror / Altar), never a
// walking level. The HUD is silent: drawHud plus a 2.5 s caption, a keycap
// when something is in reach, the reward draft, dialogue and menus.

import { IsoRenderer } from '../core/render.js';
import { createLoop } from '../core/loop.js';
import { createCamera } from '../core/camera.js';
import { PAL, VIEW_W, VIEW_H } from '../core/constants.js';
import { createMirror, drawMirror, updateMirror, otherLayer } from '../world/mirror.js';
import { createTransition, startTransition, updateTransition, isTransitioning, drawTransition } from '../world/transition.js';
import { createAmbient, updateAmbient, drawAmbient, setAmbientMode } from '../world/ambient.js';
import { canStand, resolveOverlap } from '../world/collision.js';
import { Player, FLIP_COST, FRAME_DATA } from '../combat/player.js';
import { InputBuffer } from '../combat/input.js';
import { Feel } from '../combat/feel.js';
import { ComboTracker } from '../combat/combo.js';
import { Encounter } from '../combat/encounter.js';
import { TalismanSystem, TALISMANS as COMBAT_TALISMANS } from '../combat/talismans.js';
import { MemoryBuild, shuffle } from '../combat/memories.js';
import { WaveDirector, buildWavePlan, applyAffix } from '../combat/waves.js';
import { MEMORY_BY_ID, MEMORY_TAGS } from '../content/memories.js';
import { ParticleSystem } from '../entities/particles.js';
import { Rng } from '../entities/rng.js';
import { ACTIONS } from '../core/constants.js';
import { ART, drawRoomArt, prewarmArt } from './art.js';
import {
  makeRuntimeRoom, GAUNTLET, GAUNTLET_BY_ROOM, fightAt, fightIndexForRoom,
  regionFights, duelEntries, isGauntletRoom, REGION_BY_ID,
} from './rooms.js';
import { createBoss, createArena, isMiniBoss } from './bosses.js';
import { enemyDefFor } from './enemies.js';
import { DIALOGUE, SPEAKERS } from '../content/dialogue.js';
import { ROOMS } from '../content/index.js';
import {
  createProgress, grant, serialize, deserialize, deriveStats, checkpoint as setCheckpoint,
  defeatBoss, defeatMiniBoss, onDeath,
  ALTAR_UPGRADES, altarLevel, altarCost, buyAltar,
  skillRank, setSkillRank, grantKeystone,
} from '../systems/progress.js';
import { createSettingsStore } from '../ui/a11y.js';
import { createSaveStore, isManualSlot } from '../ui/save.js';
import { createTitleState, updateTitle, handleTitleInput, drawTitleScreen, startIntro } from '../ui/title.js';
import { drawHud } from '../ui/hud.js';
import { createMenuController } from '../ui/menus.js';
import { createTouchControls } from '../ui/touch.js';
import { drawText as themeText, textWidth as themeWidth, PALETTE as UI_PAL, drawMask } from '../ui/theme.js';
import { panel as uiPanel } from '../art/ui.js';
import { HINA_PORTRAIT } from '../art/hina.js';
import { KIKU_PORTRAIT } from '../art/kiku.js';
import { drawSprite as drawArtSprite } from '../art/sprite.js';
import { vfx } from '../art/vfx.js';
import { audio } from '../audio/audio.js';

// 1 room tile = 32 combat units. The combat layer was built in its own units;
// this ratio makes its 0.5/0.25 projection land exactly on the renderer's
// 16/8 px-per-tile grid, and keeps bodies, reaches and speeds room-scaled.
const U = 32;
const toTile = (v) => v / U;
const toUnit = (v) => (v + 0.5) * U;

// Projected centre of a room's walkable ground: what an arena camera frames.
// Sealed fights keep the court and its landmark on screen instead of chasing
// the keeper into a corner; the keeper only nudges the frame past a dead zone.
function arenaFocus(room) {
  if (room._focus) return room._focus;
  const L = room.layer('living');
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let ty = 0; ty < room.h; ty++) {
    const row = L.ground[ty] || '';
    for (let tx = 0; tx < room.w; tx++) {
      const ch = row[tx];
      if (!ch || ch === ' ' || ch === '~') continue;
      sx += tx + 0.5;
      sy += ty + 0.5;
      n++;
    }
  }
  const cx = (n ? sx / n : room.w / 2) * U;
  const cy = (n ? sy / n : room.h / 2) * U;
  room._focus = { x: (cx - cy) * 0.5, y: (cx + cy) * 0.25 };
  return room._focus;
}

// Combat hook names -> audio cue names.
const SFX_MAP = {
  hit: 'hit_flesh',
  'heavy-hit': 'hit_heavy',
  parry: 'parry_perfect',
  kill: 'enemy_death',
  hurt: 'hurt',
  death: 'death',
  block: 'hit_armor',
  land: 'land',
  spot: 'enemy_tell',
  tell: 'enemy_tell',
  flip: 'flip',
  'boss-phase': 'boss_phase',
  'boss-down': 'boss_roar',
  'boss-expose': 'parry_perfect',
  ultimate: 'ultimate',
  bell: 'talisman_ward',
  'ink-rain': 'talisman_chain',
};

const REGION_TRACK = { shrine: 'shrine', bamboo: 'bamboo', inkwell: 'inkwell', sanctum: 'sanctum' };
const REGION_AMBIENT = {
  shrine: 'rgb(88,98,126)',
  bamboo: 'rgb(64,96,84)',
  inkwell: 'rgb(50,52,84)',
  sanctum: 'rgb(86,82,120)',
};

// First-time keycap hints: one at a time, once per save, gone when used.
const TUTORIAL_ORDER = ['dash', 'light', 'parry', 'flip'];
const TUTORIAL_LABEL = { dash: 'SHIFT DASH', light: 'J STRIKE', parry: 'L PARRY', flip: 'F FLIP' };

// The three verbs that live on I / O / P before any memory is drafted. They
// ride the existing talisman substrate so the loadout works today; WS-12's
// active skills slot into the same loadout through MEMORY_BY_ID[id].active.
const INNATE_SKILLS = [
  { id: 'innate-petal', name: 'Petal Fan', tag: 'petal', mark: 'petal', talisman: 'blossom', desc: 'A fan of cutting petals.' },
  { id: 'innate-chain', name: 'Chain Draw', tag: 'ink', mark: 'chain', talisman: 'chain', desc: 'Hook a foe; break its guard.' },
  { id: 'innate-bell', name: 'Glass Bell', tag: 'bell', mark: 'bell', talisman: 'ward', desc: 'A ring that stuns what crosses it.' },
];
const INNATE_BY_ID = Object.fromEntries(INNATE_SKILLS.map((s) => [s.id, s]));
const TAG_TALISMAN = { petal: 'blossom', ink: 'chain', bell: 'ward', mirror: 'chain' };

// Boss keystones. They are strong upgrade cards, all expressed through the
// memory effect channel the player already reads.
const KEYSTONES = [
  { id: 'moon-heart', name: 'Moon Heart', tag: 'mirror', text: '+10 max HP.', effect: { hp: 10 } },
  { id: 'deep-mirror', name: 'Deep Mirror', tag: 'ink', text: '+10 max Luster.', effect: { lusterMax: 10 } },
  { id: 'gold-parry', name: 'Gold Parry', tag: 'bell', text: 'Parry window +2 frames.', effect: { parryWindow: 2 } },
  { id: 'petal-edge', name: 'Petal Edge', tag: 'petal', text: '+10% damage.', effect: { dmg: 0.1 } },
  { id: 'bell-ring', name: 'Bell Ring', tag: 'bell', text: 'Parries ring a stunning bell.', effect: { parryRing: { stun: 0.45, radius: 52 } } },
  { id: 'foxfire-step', name: 'Foxfire Step', tag: 'petal', text: 'Dashes leave a burning wake.', effect: { dashBurn: 4 } },
  { id: 'mirror-beat', name: 'Mirror Beat', tag: 'mirror', text: 'Parries heal one petal.', effect: { parryHeal: 1 } },
  { id: 'ink-tide', name: 'Ink Tide', tag: 'ink', text: 'Ink hits leave a slowing pool.', effect: { inkPool: 1 } },
  { id: 'swift-bloom', name: 'Swift Bloom', tag: 'mirror', text: '+8% attack speed.', effect: { atkSpeed: 0.08 } },
  { id: 'petal-crown', name: 'Petal Crown', tag: 'petal', text: 'Kills release homing petals.', effect: { killPetals: 3 } },
  { id: 'moon-thread', name: 'Moon Thread', tag: 'mirror', text: 'Mirror-cancel window +6 frames.', effect: { mirrorWindow: 6 } },
  { id: 'widow-luck', name: 'Widow Luck', tag: 'bell', text: 'Rank decays slower.', effect: { rankKeep: 0.25 } },
];
const KEYSTONE_BY_ID = Object.fromEntries(KEYSTONES.map((k) => [k.id, k]));

// Merge one effect bag into another, matching combat/memories.js rules:
// numbers add, booleans OR, objects merge (the widest parry ring wins).
function mergeFx(dst, src) {
  for (const [k, v] of Object.entries(src || {})) {
    if (typeof v === 'number') dst[k] = (dst[k] || 0) + v;
    else if (typeof v === 'boolean') dst[k] = Boolean(dst[k]) || v;
    else if (v && typeof v === 'object') {
      if (k === 'parryRing') {
        const old = dst[k];
        dst[k] = !old || (v.radius || 0) >= (old.radius || 0) ? { ...v } : old;
      } else dst[k] = { ...(dst[k] || {}), ...v };
    } else dst[k] = v;
  }
  return dst;
}

// One line, at most `n` words: reward cards never become paragraphs.
function shortWords(text, n = 9) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length <= n) return words.join(' ');
  return words.slice(0, n).join(' ') + '\u2026';
}

// Talisman loadout wrapper: the player still presses I/O/P, but which talisman
// answers is whatever the Shrine's Mirror page assigned to that slot.
class LoadoutTalismans extends TalismanSystem {
  constructor(opts, getLoadout) {
    super(opts);
    this.getLoadout = getLoadout;
  }

  mapSlot(id) {
    const index = { blossom: 0, chain: 1, ward: 2 }[id];
    if (index === undefined) return id;
    const load = this.getLoadout();
    const mapped = load && load[index];
    return mapped || null;
  }

  begin(id) {
    const mapped = this.mapSlot(id);
    return mapped ? super.begin(mapped) : false;
  }

  resolve(id) {
    const mapped = this.mapSlot(id);
    if (mapped) super.resolve(mapped);
  }

  durationOf(id) {
    const mapped = this.mapSlot(id);
    return super.durationOf(mapped || id);
  }

  effectFrameOf(id) {
    const mapped = this.mapSlot(id);
    return super.effectFrameOf(mapped || id);
  }
}

class Game {
  constructor({ canvas, input, params }) {
    this.r = new IsoRenderer(canvas);
    this.input = input;
    this.params = params || new URLSearchParams();
    this.seed = Number(this.params.get('seed') ?? 7) || 7;

    this.settingsStore = createSettingsStore();
    this.saveStore = createSaveStore();
    this.applyBindings();

    this.rng = new Rng(this.seed);
    this.fxRng = new Rng(this.seed + 101);
    this.particles = new ParticleSystem({ cap: 512, seed: this.seed });

    this.hooks = {
      sfx: (name) => this.playHookSfx(name),
      stageClear: (id) => this.onBossCleared(id),
      checkpoint: () => this.saveProgress(),
    };
    this.feel = new Feel({ particles: this.particles, rng: this.fxRng, hooks: this.hooks });
    this.combo = new ComboTracker();

    this.layer = 'living';
    this.mirror = createMirror();
    const game = this;
    this.lusterView = {
      get value() { return game.player.luster; },
      get max() { return game.player.maxLuster; },
    };
    this.mirrorCtx = {
      holding: false,
      luster: this.lusterView,
      room: null,
      player: null,
      addSlowmo: (s) => this.feel.request({ slowmo: s }),
      addShake: (n) => this.feel.request({ shake: n }),
      onFlip: (layer) => this.onFlip(layer),
      onRefused: () => audio.sfx('ui_cancel'),
      rng: this.rng,
    };

    this.world = {
      get layer() { return game.layer; },
      get enemies() { return game.encounter ? game.encounter.enemies : game._enemies; },
      set enemies(v) { game._enemies = v; },
      get memories() { return game.memoryBuild; },
      bounds: { minX: 0, minY: 0, maxX: 1, maxY: 1 },
      solidAt: (x, y, layer) => game.solidAt(x, y, layer),
      flip: () => game.flipWorld(),
      respawn: () => game.openRetry(),
      hooks: this.hooks,
      feel: this.feel,
      combo: this.combo,
      particles: this.particles,
      rng: this.rng,
    };

    this.player = new Player(this.world, {
      feel: this.feel, combo: this.combo, particles: this.particles, rng: this.rng,
      luster: 40, hp: 100,
    });
    this.encounter = new Encounter({
      world: this.world, player: this.player, feel: this.feel,
      combo: this.combo, particles: this.particles, rng: this.rng,
    });
    this.talismans = new LoadoutTalismans({
      player: this.player, encounter: this.encounter, feel: this.feel,
      particles: this.particles, rng: this.fxRng,
    }, () => this.progress.talismanLoadout);
    this.player.talismans = this.talismans;
    // Assist settings wrap the one damage entry point; combat stays untouched.
    const hurt = this.player.hurt.bind(this.player);
    this.player.hurt = (dmg, fromX, fromY, o) => hurt(dmg * (this.settingsStore.get().damageTaken ?? 1), fromX, fromY, o);

    this.cinput = new InputBuffer({ buffer: 0.14 });
    this.camera = createCamera();
    this.bridgeFeel();
    this.transition = createTransition({
      onBlack: (pending) => {
        if (pending) this.enterRoom(pending.roomId, { dir: pending.dir, at: pending.at, layer: pending.layer, snap: true });
      },
    });
    this.ambient = createAmbient({ rng: this.rng });

    this.progress = createProgress();
    this.memoryBuild = new MemoryBuild(this.progress.buildMemories || []);
    this.buildFx = {};
    this.rebuildSkills();

    this.draftRng = new Rng(this.seed + 551);
    this.draft = null;
    this.retry = null;
    this.deathT = 0;
    this.deathCounted = false;
    this.caption = null;
    this.sealedT = 0;
    this.playtime = 0;
    this.activeSlot = null;
    this.room = null;
    this.roomId = null;
    this.visited = new Set();
    this.arena = null;
    this.activeEncounters = [];
    this.boss = null;
    this.dialogue = null;
    this.afterDialogue = null;
    this.menuOpen = false;
    this.fight = null;
    this.fightMode = 'run';
    this.duelId = null;
    this.runFightIndex = 0;
    this.shrineReturn = null;
    this.shrinePage = 'gate';
    this.endingT = 0;
    this.musicTrack = null;
    this.musicState = 'explore';

    this.scene = 'title';
    this.musicTrack = 'shrine';
    this.musicState = 'explore';
    this.titleState = createTitleState(this.seed);
    this.menu = createMenuController({
      gameState: this.menuGameState(),
      settingsStore: this.settingsStore,
      onEvent: (event, payload) => this.onMenuEvent(event, payload),
    });

    this.prevPlayer = { state: 'idle', attack: null, cast: null, parry: false, dash: false };
    this.touchAxis = { x: 0, y: 0, active: false };
    this.setupTouch();

    this.loop = createLoop({
      update: (dt) => this.update(dt),
      draw: (alpha) => this.draw(alpha),
      autoStart: false,
    });

    prewarmArt();
    this.setupAudioUnlock();

    // Dev deep link: ?room=<id>&x=&y=&layer= boots straight into a room.
    const bootRoom = this.params.get('room');
    if (bootRoom && ROOMS[bootRoom]) {
      this.scene = 'play';
      const at = this.params.has('x') ? [Number(this.params.get('x')), Number(this.params.get('y'))] : null;
      this.enterRoom(bootRoom, { at, layer: this.params.get('layer') || 'living', snap: true });
    }
  }

  // -------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------

  applyBindings() {
    const bindings = this.settingsStore.get().bindings || {};
    for (const [action, code] of Object.entries(bindings)) {
      if (code) this.input.bind(action, code);
    }
    // Menus and the title read this name; Escape stays 'pause' (back in menus).
    this.input.bind('confirm', 'Enter');
    this.input.bind('confirm', 'NumpadEnter');
    // Reward draft: 1/2/3 pick a card, arrows + Enter also work.
    ['Digit1', 'Numpad1'].forEach((c) => this.input.bind('draft1', c));
    ['Digit2', 'Numpad2'].forEach((c) => this.input.bind('draft2', c));
    ['Digit3', 'Numpad3'].forEach((c) => this.input.bind('draft3', c));
  }

  setupAudioUnlock() {
    this.audioUnlocked = false;
    const unlock = () => {
      if (this.audioUnlocked) return;
      this.audioUnlocked = true;
      audio.init();
      if (this.musicTrack) audio.music(this.musicTrack, { state: this.musicState });
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    this.unlockAudio = unlock;
  }

  setupTouch() {
    const isTouch = typeof navigator !== 'undefined' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window);
    this.isTouch = isTouch;
    if (!isTouch) return;
    this.touch = createTouchControls({
      container: document.body,
      actions: ['light', 'heavy', 'dash', 'parry', 'flip', 'ultimate'],
      onAction: (action, phase) => {
        if (phase === 'down') this.input.press(action);
        this.input.hold(action, phase === 'down');
      },
      onMove: (x, y, active) => {
        const prev = this.touchAxis;
        if (active) {
          // Menus read the same taps as the keyboard, one per crossing.
          if (y > 0.55 && prev.y <= 0.55) this.input.press('down');
          if (y < -0.55 && prev.y >= -0.55) this.input.press('up');
          if (x > 0.55 && prev.x <= 0.55) this.input.press('right');
          if (x < -0.55 && prev.x >= -0.55) this.input.press('left');
        }
        prev.x = x;
        prev.y = y;
        prev.active = active;
      },
    });
  }

  start() {
    this.loop.start();
    return this;
  }

  // -------------------------------------------------------------------------
  // Small helpers
  // -------------------------------------------------------------------------

  reducedMotion() {
    const value = this.settingsStore.get().reducedMotion;
    if (value === 'on') return true;
    if (value === 'off') return false;
    return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  playSfx(name, opts) {
    audio.sfx(name, opts);
  }

  // WS-2's feel layer already decides when a hit, parry or kill happens. Wrap
  // those three entry points so the same moment also emits WS-3 VFX on the fx
  // layer, without touching either module.
  bridgeFeel() {
    const feel = this.feel;
    const hit = feel.hit.bind(feel);
    feel.hit = (o) => {
      const res = hit(o);
      if (o && o.target) this.spawnVfxAt('hit', o.target.x, o.target.y, (o.target.z || 0) + o.target.height * 0.55);
      return res;
    };
    const parry = feel.parry.bind(feel);
    feel.parry = (target, x, y, z) => {
      const res = parry(target, x, y, z);
      this.spawnVfxAt('parry', x, y, z);
      return res;
    };
    const kill = feel.kill.bind(feel);
    feel.kill = (target, x, y, z) => {
      const res = kill(target, x, y, z);
      this.spawnVfxAt('kill', x, y, z);
      return res;
    };
  }

  spawnVfxAt(name, x, y, z = 8) {
    vfx.spawn(name, { x: (x - y) * 0.5, y: (x + y) * 0.25 - z, dir: 0 });
  }

  audioInfo() {
    return { ready: audio.isReady(), track: this.musicTrack, state: this.musicState, music: audio.getMusicInfo(), volumes: audio.getSettings() };
  }

  playHookSfx(name) {
    const cue = SFX_MAP[name] || name;
    if (cue) audio.sfx(cue);
  }

  get region() {
    return this.roomId ? ROOMS[this.roomId]?.region || null : null;
  }

  get regionId() {
    const id = this.region;
    return id || 'shrine';
  }

  solidAt(x, y, layer = this.layer) {
    if (this.arena && this.arena.blocks && this.arena.blocks(x, y, layer, this.player ? this.player.radius : 7)) return true;
    if (!this.room) return true;
    return this.room.solidAt(Math.floor(x / U), Math.floor(y / U), layer);
  }

  tileX() { return Math.floor(this.player.x / U); }
  tileY() { return Math.floor(this.player.y / U); }

  // -------------------------------------------------------------------------
  // Skills, ranks, keystones, altar
  // -------------------------------------------------------------------------

  skillById(id) {
    if (!id) return null;
    if (INNATE_BY_ID[id]) return INNATE_BY_ID[id];
    const m = MEMORY_BY_ID[id];
    if (!m) return null;
    return {
      id: m.id, name: m.name, tag: m.tag, desc: m.desc || m.text,
      active: Boolean(m.active), mark: MEMORY_TAGS[m.tag]?.mark || 'petal',
    };
  }

  skillForSlot(slot) {
    const id = this.progress.activeLoadout?.[slot];
    const skill = this.skillById(id);
    if (!skill) return null;
    return {
      ...skill,
      tagName: MEMORY_TAGS[skill.tag]?.name || skill.tag,
      tagCol: MEMORY_TAGS[skill.tag]?.col || UI_PAL.sakura1,
      rank: INNATE_BY_ID[skill.id] ? 1 : skillRank(this.progress, skill.id),
    };
  }

  // Keep the combat I/O/P substrate in sync with the Mirror page loadout.
  syncActiveLoadout() {
    const load = this.progress.activeLoadout || [null, null, null];
    this.progress.talismanLoadout = [0, 1, 2].map((i) => {
      const skill = this.skillById(load[i]);
      if (!skill) return null;
      return skill.talisman || TAG_TALISMAN[skill.tag] || 'blossom';
    });
  }

  cycleLoadout(slot) {
    if (slot < 0 || slot > 2) return;
    const candidates = [
      ...INNATE_SKILLS.map((s) => s.id),
      ...this.memoryBuild.ids.filter((id) => MEMORY_BY_ID[id]?.active),
    ];
    const current = this.progress.activeLoadout?.[slot] || null;
    const i = candidates.indexOf(current);
    const next = candidates.length ? candidates[(i + 1 + candidates.length) % candidates.length] : null;
    if (!this.progress.activeLoadout) this.progress.activeLoadout = [null, null, null];
    this.progress.activeLoadout[slot] = next;
    this.syncActiveLoadout();
    this.saveProgress();
  }

  // Extra effects from skill ranks, keystones and the Altar, merged on top of
  // the memory build (which counts each owned skill once).
  rankBonuses() {
    const out = {};
    for (const id of this.memoryBuild.ids) {
      const rank = skillRank(this.progress, id);
      const m = MEMORY_BY_ID[id];
      if (!m) continue;
      for (let r = 1; r < rank; r++) mergeFx(out, m.effect);
    }
    for (const kid of this.progress.keystones || []) {
      const k = KEYSTONE_BY_ID[kid];
      if (k) mergeFx(out, k.effect);
    }
    mergeFx(out, { dmg: altarLevel(this.progress, 'skill-power') * 0.1 });
    return out;
  }

  rebuildSkills() {
    this.memoryBuild.applyTo({ combo: this.combo, player: this.player });
    const base = { ...(this.memoryBuild.effects || {}) };
    this.buildFx = mergeFx(base, this.rankBonuses());
    this.player.memoryFx = this.buildFx;
    this.syncDerivedStats();
  }

  applyMemory(id) {
    const m = MEMORY_BY_ID[id];
    if (!m) return false;
    const owned = this.memoryBuild.has(id);
    if (!owned) {
      if (!this.memoryBuild.add(id)) return false;
    } else {
      setSkillRank(this.progress, id, skillRank(this.progress, id) + 1);
    }
    this.progress.buildMemories = [...this.memoryBuild.ids];
    this.rebuildSkills();
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 4);
    return true;
  }

  cardFor(id) {
    const m = MEMORY_BY_ID[id];
    if (!m) return null;
    const owned = this.memoryBuild.has(id);
    const current = owned ? skillRank(this.progress, id) : 0;
    const next = Math.max(1, Math.min(3, current + 1));
    return {
      id, name: m.name, tag: m.tag,
      tagName: MEMORY_TAGS[m.tag]?.name || m.tag,
      tagCol: MEMORY_TAGS[m.tag]?.col || UI_PAL.sakura1,
      mark: MEMORY_TAGS[m.tag]?.mark || 'petal',
      text: m.desc || m.text,
      rank: next, maxRank: 3, owned, active: Boolean(m.active), keystone: false,
    };
  }

  cardForKeystone(id) {
    const k = KEYSTONE_BY_ID[id];
    if (!k) return null;
    return {
      id, name: k.name, tag: k.tag,
      tagName: MEMORY_TAGS[k.tag]?.name || k.tag,
      tagCol: MEMORY_TAGS[k.tag]?.col || UI_PAL.gold2,
      mark: MEMORY_TAGS[k.tag]?.mark || 'mirror',
      text: k.text, rank: 1, maxRank: 1, owned: (this.progress.keystones || []).includes(id),
      active: false, keystone: true,
    };
  }

  rollSkillDraft() {
    const all = Object.keys(MEMORY_BY_ID);
    const fresh = all.filter((id) => !this.memoryBuild.has(id));
    const upgrades = all.filter((id) => this.memoryBuild.has(id) && skillRank(this.progress, id) < 3);
    const picked = [];
    for (const id of shuffle(this.draftRng, fresh)) {
      if (picked.length >= 3) break;
      picked.push(id);
    }
    if (picked.length < 3) {
      for (const id of shuffle(this.draftRng, upgrades)) {
        if (picked.length >= 3) break;
        if (!picked.includes(id)) picked.push(id);
      }
    }
    return picked.map((id) => this.cardFor(id)).filter(Boolean);
  }

  rollKeystoneDraft() {
    const owned = new Set(this.progress.keystones || []);
    const pool = KEYSTONES.filter((k) => !owned.has(k.id));
    const source = pool.length ? pool : KEYSTONES;
    return shuffle(this.draftRng, source).slice(0, 3).map((k) => this.cardForKeystone(k.id)).filter(Boolean);
  }

  // -------------------------------------------------------------------------
  // Title, save records, story start
  // -------------------------------------------------------------------------

  menuGameState() {
    const p = this.progress;
    const fight = this.fight || fightAt(this.runFightIndex || 0);
    const cleared = [...new Set(p.clearedArenas || [])]
      .map((id) => GAUNTLET_BY_ROOM[id])
      .filter((f) => f && f.kind === 'arena')
      .map((f) => ({ id: f.roomId, name: f.name, regionName: f.regionName }));
    const duels = duelEntries().map((f) => ({
      id: f.roomId,
      name: f.name,
      kind: f.kind,
      beaten: Boolean(
        (f.bossId && p.bossesDefeated.includes(f.bossId)) ||
        (f.miniBossId && p.miniBossesDefeated.includes(f.miniBossId)) ||
        (p.duels || []).includes(f.roomId),
      ),
    })).filter((d) => d.beaten);
    const resume = fightAt(p.flow?.fightIndex ?? 0);
    return {
      stage: {
        id: this.regionId,
        name: fight ? fight.regionName : 'Moonmirror Shrine',
        checkpointName: fight ? fight.name : '',
        playtime: this.playtime,
      },
      player: {
        hp: this.player.hp, maxHp: this.player.maxHp,
        luster: this.player.luster, maxLuster: this.player.maxLuster,
        talismans: this.hudTalismans(),
        skills: [0, 1, 2].map((i) => this.skillForSlot(i)),
      },
      shrine: {
        page: this.shrinePage || 'gate',
        petals: p.petals,
        canContinue: Boolean(resume),
        continueLabel: resume ? resume.name : 'Gauntlet complete',
        regionName: fight ? fight.regionName : '',
        clearedArenas: cleared,
        duels,
        loadout: [0, 1, 2].map((i) => this.skillForSlot(i)),
        altar: ALTAR_UPGRADES.map((u) => {
          const cost = altarCost(p, u.id);
          return {
            id: u.id, name: u.name, desc: u.desc,
            level: altarLevel(p, u.id), max: u.max, cost,
            affordable: cost != null && p.petals >= cost,
          };
        }),
      },
      progress: { petals: p.petals, skills: this.memoryBuild ? this.memoryBuild.ids.length : 0 },
    };
  }

  titleAction() {
    if (this.input.tap('up')) return 'up';
    if (this.input.tap('down')) return 'down';
    if (this.input.tap('left')) return 'left';
    if (this.input.tap('right')) return 'right';
    if (this.input.tap('light') || this.input.tap('confirm')) return 'confirm';
    if (this.input.tap('pause')) return 'back';
    if (this.input.tap('heavy')) return 'skip';
    return null;
  }

  updateTitle(dt) {
    updateTitle(this.titleState, dt, { reducedMotion: this.settingsStore.get().reducedMotion === 'on' });
    if (this.menuOpen) {
      this.updateMenu(dt);
      return;
    }
    const action = this.titleAction();
    if (!action) return;
    if (action === 'confirm' || action === 'back' || action === 'skip') audio.sfx(action === 'back' ? 'ui_cancel' : 'ui_confirm');
    else audio.sfx('ui_move');
    const res = handleTitleInput(this.titleState, action, { saveStore: this.saveStore });
    if (!res || !res.event) return;
    if (res.event === 'slot') {
      const { id, purpose } = res.payload;
      const record = this.saveStore.read(id);
      if (purpose === 'new') {
        this.pendingNewSlot = id;
        startIntro(this.titleState);
      } else if (record && record.run) {
        this.loadSlot(id);
      } else {
        audio.sfx('ui_cancel');
      }
    } else if (res.event === 'continue-empty') {
      audio.sfx('ui_cancel');
    } else if (res.event === 'intro-done') {
      if (res.payload === -1) return;
      this.startNewGame(this.pendingNewSlot || 'slot1');
    } else if (res.event === 'settings') {
      this.openMenu('settings');
    }
  }

  startNewGame(slotId) {
    this.progress = createProgress();
    this.progress.activeLoadout = INNATE_SKILLS.map((s) => s.id);
    this.syncActiveLoadout();
    this.memoryBuild = new MemoryBuild();
    this.rebuildSkills();
    this.activeSlot = isManualSlot(slotId) ? slotId : null;
    this.playtime = 0;
    this.scene = 'play';
    this.runFightIndex = 0;
    this.shrineReturn = null;
    this.draft = null;
    this.retry = null;
    this.dialogue = null;
    this.saveProgress();
    this.startFight(0, 'run', { intro: true });
    if (this.touch) this.touch.setVisible(true);
  }

  loadSlot(slotId) {
    const record = this.saveStore.read(slotId);
    if (!record || !record.run || !record.run.progress) {
      audio.sfx('ui_cancel');
      return false;
    }
    this.activeSlot = isManualSlot(slotId) ? slotId : null;
    let progress;
    try {
      progress = deserialize(JSON.stringify(record.run.progress));
    } catch {
      progress = createProgress();
    }
    this.migrateProgress(progress);
    this.progress = progress;
    this.memoryBuild = new MemoryBuild(progress.buildMemories || []);
    this.runFightIndex = progress.flow?.fightIndex ?? 0;
    this.fight = fightAt(this.runFightIndex);
    this.playtime = record.playtime || 0;
    this.scene = 'title';
    this.rebuildSkills();
    this.syncActiveLoadout();
    // Continue lands in the Shrine, Hades-style: the run is one Continue away.
    this.openShrine('title');
    if (this.touch) this.touch.setVisible(true);
    return true;
  }

  // Old saves keep every skill, petal and unlock; their checkpoint is mapped
  // onto the 3.0 gauntlet since the 34-room graph no longer exists.
  migrateProgress(progress) {
    if (!progress.flow) progress.flow = { fightIndex: 0 };
    const roomId = progress.checkpoint?.room;
    if (roomId && GAUNTLET_BY_ROOM[roomId]) {
      progress.flow.fightIndex = fightIndexForRoom(roomId);
    } else {
      const idx = this.legacyFightIndex(progress);
      const f = fightAt(idx);
      progress.flow.fightIndex = idx;
      if (f) progress.checkpoint = { room: f.roomId, id: f.roomId };
      else progress.checkpoint = { room: GAUNTLET[0].roomId, id: GAUNTLET[0].roomId };
    }
    if (!progress.activeLoadout || !progress.activeLoadout.some(Boolean)) {
      progress.activeLoadout = INNATE_SKILLS.map((s) => s.id);
    }
    if (!Array.isArray(progress.clearedArenas)) progress.clearedArenas = [];
    if (!Array.isArray(progress.duels)) progress.duels = [];
    if (!Array.isArray(progress.keystones)) progress.keystones = [];
    if (!progress.skillRanks) progress.skillRanks = {};
    if (!progress.altar) progress.altar = {};
  }

  legacyFightIndex(progress) {
    const room = String(progress.checkpoint?.room || '');
    const beaten = progress.bossesDefeated || [];
    let region = 'shrine';
    if (/^(ink_|sumi|brush|drowning|paper_ward|unfinished|blot|mirror_thief|deep)/.test(room)) region = 'inkwell';
    else if (/^(bamboo|cloud|swaying|koi|crane|drifting|reed)/.test(room)) region = 'bamboo';
    else if (/^(sanctum|folded|mirror_corridor|paper_moon|moon_choice)/.test(room)) region = 'sanctum';
    else if (room === 'shrine_hub' || !room || room === 'shrine_gate') {
      if (beaten.includes('mirror_thief')) region = 'sanctum';
      else if (beaten.includes('ink_crane')) region = 'inkwell';
      else if (beaten.includes('bell_widow')) region = 'bamboo';
    }
    const list = regionFights(region);
    return list.length ? list[0].index : 0;
  }

  toTitle() {
    this.scene = 'title';
    this.menuOpen = false;
    this.titleState = createTitleState(this.seed);
    this.titleSlots = null;
    this.titleLatest = null;
    this.musicTrack = 'shrine';
    this.musicState = 'explore';
    audio.music('shrine', { state: 'explore' });
    if (this.touch) this.touch.setVisible(false);
    this.player.dead = false;
    this.encounter.reset();
    this.dialogue = null;
    this.draft = null;
    this.retry = null;
  }

  makeRecord() {
    const cp = this.progress.checkpoint;
    const fight = GAUNTLET_BY_ROOM[cp.room];
    const regionId = fight ? fight.regionId : 'shrine';
    return {
      version: 2,
      playtime: this.playtime,
      stage: { id: regionId, name: fight ? fight.regionName : 'Moonmirror Shrine' },
      checkpoint: { id: cp.id, name: fight ? fight.name : 'Shrine' },
      player: {
        hp: this.player.hp, maxHp: this.player.maxHp,
        luster: this.player.luster, maxLuster: this.player.maxLuster,
        charms: [], talismans: [...(this.progress.talismanLoadout || [])],
      },
      progress: {
        charms: 0,
        shards: 0,
        petals: this.progress.petals,
        skills: this.memoryBuild ? this.memoryBuild.ids.length : 0,
        flags: { ...this.progress.flags },
      },
      world: { roomId: cp.room, layer: 'living' },
      run: {
        progress: JSON.parse(serialize(this.progress)),
        roomId: cp.room,
        layer: 'living',
      },
    };
  }

  saveProgress() {
    if (!this.progress || !this.player) return;
    const record = this.makeRecord();
    this.saveStore.autosave(record);
    if (this.activeSlot) this.saveStore.write(this.activeSlot, record);
    this.titleSlots = null;
    this.titleLatest = null;
  }

  syncDerivedStats() {
    const stats = deriveStats(this.progress, this.regionId);
    this.stats = stats;
    if (!this.player) return;
    const fx = this.buildFx || (this.memoryBuild ? this.memoryBuild.effects : {});
    this.player.maxHp = stats.maxHp + (fx.hp || 0) + altarLevel(this.progress, 'max-hp') * 10;
    if (!this.player.dead) {
      const hp = this.player.hp;
      this.player.hp = Math.min(hp > 0 ? hp : this.player.maxHp, this.player.maxHp);
    }
    this.player.maxLuster = stats.maxLuster + (fx.lusterMax || 0) + altarLevel(this.progress, 'luster-cap') * 10;
    this.player.luster = Math.min(this.player.luster ?? this.player.maxLuster, this.player.maxLuster);
  }

  // -------------------------------------------------------------------------
  // Flow: fights, drafts, Shrine, retry, ending
  // -------------------------------------------------------------------------

  startFight(index, mode = 'run', { retry = false, intro = false } = {}) {
    const fight = fightAt(index);
    if (!fight) return false;
    this.fight = fight;
    this.fightMode = mode;
    this.duelId = mode === 'duel' ? fight.roomId : null;
    this.menuOpen = false;
    this.draft = null;
    this.retry = null;
    this.deathT = 0;
    this.deathCounted = false;
    this.scene = 'play';
    if (mode === 'run') {
      this.runFightIndex = index;
      this.progress.flow = { ...(this.progress.flow || {}), fightIndex: index };
      setCheckpoint(this.progress, fight.roomId, fight.roomId);
    }
    const roomDef = ROOMS[fight.roomId];
    const at = roomDef?.checkpoint?.at || null;
    this.enterRoom(fight.roomId, mode === 'run' ? { fromCheckpoint: true, snap: true } : { at, snap: true });
    if (retry || mode === 'duel') {
      this.player.hp = this.player.maxHp;
      this.player.luster = this.player.maxLuster;
    }
    // A duel is the same keeper, remembered harder.
    if (mode === 'duel' && this.boss) {
      this.boss.hp = Math.round(this.boss.hp * 1.35);
      this.boss.maxHp = this.boss.hp;
    }
    if (intro) {
      this.startDialogue('cold_open');
    } else if (fight.roomId === 'ink_mirror_thief' && !this.progress.flags['seen:thief_final']) {
      this.startDialogue('thief_final');
    }
    this.saveProgress();
    return true;
  }

  startSideFight(roomId, mode) {
    const index = fightIndexForRoom(roomId);
    if (index < 0) return false;
    return this.startFight(index, mode);
  }

  // A press that opened an overlay must not also activate its first row:
  // drop buffered taps when a draft, menu, dialogue or retry card takes over.
  swallowInput() {
    const actions = ['light', 'heavy', 'dash', 'parry', 'flip', 'ultimate', 'confirm', 'up', 'down', 'left', 'right', 'draft1', 'draft2', 'draft3'];
    for (const a of actions) this.input.consume(a);
  }

  openDraft(kind = 'skill') {
    if (this.draft) return false;
    const choices = kind === 'keystone' ? this.rollKeystoneDraft() : this.rollSkillDraft();
    if (!choices.length) {
      // Never re-enter the fight loop from inside clearEncounter: advance on
      // the next update instead.
      this.deferredReward = true;
      return false;
    }
    this.draft = { kind, choices, cursor: 0, t: 0 };
    this.swallowInput();
    audio.sfx('checkpoint');
    return true;
  }

  updateDraft(dt) {
    const d = this.draft;
    if (!d) return;
    d.t += dt;
    const n = d.choices.length;
    if (!n) return;
    if (this.input.tap('left') || this.input.tap('up')) {
      d.cursor = (d.cursor + n - 1) % n;
      audio.sfx('ui_move');
    }
    if (this.input.tap('right') || this.input.tap('down')) {
      d.cursor = (d.cursor + 1) % n;
      audio.sfx('ui_move');
    }
    for (let i = 0; i < 3; i++) {
      if (this.input.tap('draft' + (i + 1))) {
        this.pickDraft(i);
        return;
      }
    }
    if (this.input.tap('light') || this.input.tap('confirm')) {
      this.pickDraft(d.cursor);
    }
  }

  pickDraft(i) {
    const d = this.draft;
    if (!d) return;
    const card = d.choices[i];
    if (!card) return;
    this.draft = null;
    if (card.keystone) {
      grantKeystone(this.progress, card.id);
      this.rebuildSkills();
    } else {
      this.applyMemory(card.id);
    }
    audio.sfx('ui_confirm');
    this.saveProgress();
    this.afterReward();
  }

  afterReward() {
    const fight = this.fight;
    if (!fight) return;
    if (this.fightMode !== 'run') {
      this.openShrine('replay');
      return;
    }
    if (fight.kind === 'boss') {
      if (fight.index >= GAUNTLET.length - 1) {
        this.showEnding();
        return;
      }
      this.progress.flow = { ...(this.progress.flow || {}), fightIndex: fight.index + 1 };
      this.saveProgress();
      this.openShrine('boss');
      return;
    }
    this.startFight(fight.index + 1, 'run');
  }

  openShrine(returnTo = 'pause') {
    this.shrineReturn = returnTo;
    this.shrinePage = 'gate';
    this.menu = createMenuController({
      gameState: this.menuGameState(),
      settingsStore: this.settingsStore,
      onEvent: (event, payload) => this.onMenuEvent(event, payload),
    });
    this.menu.open('shrine', { page: this.shrinePage });
    this.menuOpen = true;
    this.retry = null;
    this.swallowInput();
    audio.sfx('ui_open');
  }

  closeShrine() {
    const to = this.shrineReturn;
    this.shrineReturn = null;
    this.menuOpen = false;
    audio.sfx('ui_close');
    if (to === 'title') return;
    if (to === 'pause') {
      this.openMenu('pause');
      return;
    }
    if (to === 'death') {
      this.retry = { t: 0 };
      return;
    }
    // boss / replay / duel: back to the run
    const next = fightAt(this.progress.flow?.fightIndex ?? 0);
    if (next) this.startFight(next.index, 'run');
  }

  openRetry() {
    if (this.retry) return;
    this.retry = { t: 0 };
    this.swallowInput();
    audio.sfx('ui_open');
  }

  updateRetry(dt) {
    this.retry.t += dt;
    if (this.input.tap('confirm') || this.input.tap('light')) {
      audio.sfx('ui_confirm');
      this.startFight(this.fight.index, this.fightMode, { retry: true });
    } else if (this.input.tap('pause')) {
      audio.sfx('ui_cancel');
      this.openShrine('death');
    }
  }

  showEnding() {
    this.progress.ending = 'paper_moon';
    this.progress.ngPlus = (this.progress.ngPlus || 0) + 1;
    this.progress.flow = { ...(this.progress.flow || {}), fightIndex: 0 };
    this.saveProgress();
    this.scene = 'ending';
    this.endingT = 0;
    this.musicTrack = 'shrine';
    this.musicState = 'explore';
    audio.music('shrine', { state: 'explore' });
  }

  updateEnding(dt) {
    this.endingT += dt;
    if (this.endingT < 1.2) return;
    if (this.input.tap('confirm') || this.input.tap('light')) {
      audio.sfx('ui_confirm');
      this.toTitle();
    }
  }

  // -------------------------------------------------------------------------
  // Menus
  // -------------------------------------------------------------------------

  openMenu(screen = 'pause') {
    if (screen === 'shrine') {
      this.openShrine('pause');
      return;
    }
    this.menu = createMenuController({
      gameState: this.menuGameState(),
      settingsStore: this.settingsStore,
      onEvent: (event, payload) => this.onMenuEvent(event, payload),
    });
    this.menu.open(screen);
    this.menuOpen = true;
    this.swallowInput();
    audio.sfx('ui_open');
  }

  closeMenu() {
    this.menuOpen = false;
    audio.sfx('ui_close');
  }

  refreshMenu() {
    if (!this.menu) return;
    this.menu.setGameState(this.menuGameState());
  }

  updateMenu(dt) {
    this.menu.tick(dt);
    let action = null;
    if (this.input.tap('up')) action = 'up';
    else if (this.input.tap('down')) action = 'down';
    else if (this.input.tap('left')) action = 'left';
    else if (this.input.tap('right')) action = 'right';
    else if (this.input.tap('light') || this.input.tap('confirm')) action = 'confirm';
    else if (this.input.tap('pause')) action = 'back';
    if (!action) return;
    if (action === 'back' || action === 'confirm') audio.sfx(action === 'back' ? 'ui_cancel' : 'ui_confirm');
    else audio.sfx('ui_move');
    this.menu.handle(action);
  }

  onMenuEvent(event, payload) {
    if (!event) return;
    if (event === 'resume') this.closeMenu();
    else if (event === 'back' && this.scene === 'title') this.closeMenu();
    else if (event === 'title') { this.closeMenu(); this.toTitle(); }
    else if (event === 'shrine-open') this.openShrine(this.scene === 'title' ? 'title' : 'pause');
    else if (event === 'shrine-close') this.closeShrine();
    else if (event === 'shrine-page') {
      this.shrinePage = payload;
    } else if (event === 'shrine-continue') {
      this.menuOpen = false;
      const fight = fightAt(this.progress.flow?.fightIndex ?? 0);
      if (fight) this.startFight(fight.index, 'run');
      else this.showEnding();
    } else if (event === 'shrine-replay') {
      this.menuOpen = false;
      this.startSideFight(payload, 'replay');
    } else if (event === 'shrine-duel') {
      this.menuOpen = false;
      this.startSideFight(payload, 'duel');
    } else if (event === 'shrine-cycle') {
      this.cycleLoadout(payload);
      this.refreshMenu();
    } else if (event === 'shrine-buy') {
      const res = buyAltar(this.progress, payload);
      if (res.ok) {
        this.rebuildSkills();
        this.saveProgress();
        audio.sfx('ui_confirm');
      } else {
        audio.sfx('ui_cancel');
      }
      this.refreshMenu();
    }
  }

  // -------------------------------------------------------------------------
  // Rooms
  // -------------------------------------------------------------------------

  enterRoom(id, { dir = null, at = null, layer = 'living', snap = false, fromCheckpoint = false } = {}) {
    const def = ROOMS[id];
    if (!def) return false;
    this.roomId = id;
    this.room = makeRuntimeRoom(def);
    this.visited.add(id);
    this.dialogue = null;
    this.arena = null;
    this.boss = null;
    this.activeEncounters.length = 0;
    this.encounter.reset();
    this.mirror.flipping = false;
    this.mirror.frames = 0;
    this.mirror.cross = 0;
    this.mirror.charging = false;
    this.mirror.charge = 0;
    this.deathT = 0;
    this.deathCounted = false;
    this.retry = null;
    this.caption = this.captionFor(def);

    let spawn;
    if (at) spawn = { x: toUnit(at[0]), y: toUnit(at[1]), layer };
    else if (fromCheckpoint && this.progress.checkpoint.id) {
      spawn = this.spawnAtCheckpoint(this.progress.checkpoint.layer || layer);
    } else {
      const s = this.room.spawnFor(dir || 'south', null, layer);
      spawn = { x: s.x * U, y: s.y * U, layer: s.layer };
    }

    this.layer = spawn.layer || layer;
    // Never wake up inside geometry: nudge to the nearest standing spot.
    {
      const rad = this.player.radius / U;
      const spot = { x: spawn.x / U, y: spawn.y / U };
      if (!canStand(this.room, this.layer, spot.x, spot.y, rad)) {
        const out = { x: spot.x, y: spot.y };
        if (resolveOverlap(this.room, this.layer, spot, rad, out)) {
          spawn.x = out.x * U;
          spawn.y = out.y * U;
        }
      }
    }
    this.mirror.layer = this.layer;
    this.mirror.from = this.layer;
    this.mirror.to = this.layer;

    const p = this.player;
    p.x = spawn.x;
    p.y = spawn.y;
    p.vx = p.vy = 0;
    p.kbx = p.kby = 0;
    p.z = 0;
    p.vz = 0;
    p.state = 'idle';
    p.t = 0;
    p.attackName = null;
    p.castId = null;
    p.inv = Math.max(p.inv, 0.4);
    p.dead = false;

    this.cinput.clear();
    this.feel.reset();
    this.combo.reset();
    this.particles.clear();
    vfx.reset();

    this.world.bounds.minX = 0.5 * U;
    this.world.bounds.minY = 0.5 * U;
    this.world.bounds.maxX = (this.room.w - 0.5) * U;
    this.world.bounds.maxY = (this.room.h - 0.5) * U;

    const b = this.room.bounds();
    this.camera.setBounds(b.minX, b.minY, b.maxX, b.maxY);
    if (snap) this.camera.jump((p.x - p.y) * 0.5, (p.x + p.y) * 0.25);

    this.syncDerivedStats();
    this.musicTrack = REGION_TRACK[this.regionId] || 'shrine';
    this.musicState = 'explore';
    audio.music(this.musicTrack, { state: 'explore' });
    setAmbientMode(this.ambient, this.layer === 'reflection' ? 'motes' : this.regionId === 'shrine' ? 'petals' : 'motes');

    this.spawnRoomEncounters();
    return true;
  }

  // The 2.5 s room caption: region on top, arena slot under it. The HUD owns
  // the room name, so the caption never repeats it.
  captionFor(def) {
    const f = this.fight;
    const regionName = f ? f.regionName : (REGION_BY_ID[ROOMS[def.id]?.region]?.name || '');
    const prettyRegion = regionName ? String(regionName).replace(/_/g, ' ').toUpperCase() : '';
    let sub = '';
    if (f) {
      if (f.kind === 'boss') sub = 'BOSS';
      else if (f.kind === 'mini-boss') sub = 'MINI-BOSS';
      else {
        const arenas = regionFights(f.regionId).filter((x) => x.kind === 'arena');
        const n = arenas.findIndex((x) => x.roomId === f.roomId) + 1;
        sub = 'ARENA ' + n + '/' + arenas.length;
      }
    }
    return { text: prettyRegion, sub, t: 0 };
  }

  spawnAtCheckpoint(layer = 'living') {    const cp = this.room.checkpoint;
    if (!cp) {
      const s = this.room.spawnFor('north');
      return { x: s.x * U, y: s.y * U, layer: s.layer };
    }
    const [tx, ty] = cp.at;
    const l = cp.layer || layer;
    for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, -1]]) {
      if (!this.room.solidAt(tx + dx, ty + dy, l)) {
        return { x: toUnit(tx + dx), y: toUnit(ty + dy), layer: l };
      }
    }
    return { x: toUnit(tx), y: toUnit(ty), layer: l };
  }

  spawnRoomEncounters() {
    const gauntlet = isGauntletRoom(this.roomId);
    for (const enc of this.room.encounters || []) {
      const key = this.roomId + ':' + enc.id;
      if (!gauntlet && this.progress.flags['clear:' + key]) continue;
      if (enc.trigger && enc.trigger !== 'enter' && enc.trigger !== 'zone') continue;
      this.activateEncounter(enc, key);
    }
  }

  activateEncounter(enc, key) {
    const rec = { key, enc, enemies: [], boss: null, cleared: false, reward: enc.reward || null, director: null, plan: null };
    this.activeEncounters.push(rec);

    if (enc.boss || enc.miniBoss) {
      const bossId = enc.boss || enc.miniBoss;
      this.arena = createArena(bossId, this.layer);
      const bx = toUnit(Math.floor(this.room.w / 2));
      const by = toUnit(Math.max(2, Math.floor(this.room.h / 2) - 2));
      const boss = createBoss(bossId, this.world, { arena: this.arena, x: bx, y: by });
      if (boss) {
        this.boss = boss;
        this.encounter.spawnBoss(boss);
        rec.boss = boss;
        audio.setMusicState('boss');
      }
      return;
    }

    const combat = enc.lock || (enc.spawns && enc.spawns.length) || (enc.waves && enc.waves.length);
    if (!combat) {
      this.clearEncounter(rec);
      return;
    }

    const plan = buildWavePlan(enc, { regionId: this.regionId, rng: this.rng, roomIndex: this.fight ? this.fight.index : 0 });
    rec.plan = plan;
    if (!rec.reward || !Object.keys(rec.reward).length) rec.reward = plan.reward;
    const director = new WaveDirector({
      plan,
      feel: this.feel,
      spawn: (s) => {
        const at = s.at ? [s.at[0], s.at[1]] : this.pickEnemySpawn();
        const e = this.encounter.spawn(enemyDefFor(s.type), toUnit(at[0]), toUnit(at[1]), { rise: 0.35 });
        if (!e) return null;
        if (s.elite) applyAffix(e, s.affix, { hpMul: plan.pacing.eliteHp });
        // A sealed arena has no stealth half: the room locks, the room comes
        // for you. Unsealed encounters keep the unaware/backstab opening.
        if (enc.lock) e.alert = 4;
        rec.enemies.push(e);
        return e;
      },
      onClear: () => this.clearEncounter(rec),
    });
    rec.director = director;
    director.start();
  }

  // A floor tile for a generated spawn: walkable, reachable from the player,
  // not an exit, not on top of them. Seeded, so the same room and seed always
  // place the same foes, and a sealed room can always be cleared.
  pickEnemySpawn() {
    const p = this.player;
    const ptx = Math.floor(p.x / U);
    const pty = Math.floor(p.y / U);
    const w = this.room.w;
    const h = this.room.h;
    const key = (x, y) => x + ',' + y;
    const seen = new Set([key(ptx, pty)]);
    const queue = [[ptx, pty]];
    const reach = [];
    for (let head = 0; head < queue.length; head++) {
      const [x, y] = queue[head];
      if (!this.room.solidAt(x, y, this.layer) && !this.room.exitAt(x, y)) {
        const wx = toUnit(x);
        const wy = toUnit(y);
        if ((wx - p.x) ** 2 + (wy - p.y) ** 2 > 90 * 90) reach.push([x, y]);
      }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = key(nx, ny);
        if (seen.has(k)) continue;
        if (this.room.solidAt(nx, ny, this.layer)) continue;
        seen.add(k);
        queue.push([nx, ny]);
      }
    }
    if (!reach.length) return [Math.floor(w / 2), Math.floor(h / 2)];
    return reach[Math.floor(this.rng.next() * reach.length)];
  }

  clearEncounter(rec) {
    if (rec.cleared) return;
    rec.cleared = true;
    this.progress.flags['clear:' + rec.key] = true;
    const reward = rec.reward || rec.plan?.reward || null;
    const petalGain = 1 + (this.buildFx?.petalGain || 0);
    if (reward && reward.petals) this.progress.petals += Math.round(reward.petals * petalGain);
    if (reward) {
      const rest = { ...reward };
      delete rest.petals;
      if (Object.keys(rest).length) {
        try { grant(this.progress, rest); } catch { /* unknown legacy reward: keep playing */ }
      }
    }
    if (this.fight) {
      if (!this.progress.clearedArenas.includes(this.fight.roomId)) this.progress.clearedArenas.push(this.fight.roomId);
      if (this.fightMode === 'duel' && !this.progress.duels.includes(this.fight.roomId)) this.progress.duels.push(this.fight.roomId);
    }
    this.saveProgress();
    if (this.fight) this.openDraft(this.fight.kind === 'boss' ? 'keystone' : 'skill');
  }

  updateEncounters(dt = 0) {
    for (const rec of this.activeEncounters) {
      if (rec.cleared) continue;
      if (rec.boss) {
        if (rec.boss.defeated && rec.boss.defeatStage >= 1) this.clearEncounter(rec);
        continue;
      }
      if (rec.director) {
        let alive = 0;
        for (const e of rec.director.bodies) if (!e.dead) alive++;
        rec.director.update(dt, alive);
        continue;
      }
      let alive = false;
      for (const e of rec.enemies) if (!e.dead) { alive = true; break; }
      if (!alive) this.clearEncounter(rec);
    }
    const locked = this.activeEncounters.some((rec) => !rec.cleared && rec.enc.lock);
    this.exitsLocked = locked;
  }

  normalizeBossId(id) {
    if (!id) return id;
    if (id === 'inkCrane') return 'ink_crane';
    return id;
  }

  onBossCleared(id) {
    const bossId = this.normalizeBossId(id);
    const beaten = this.progress.bossesDefeated.includes(bossId) || this.progress.miniBossesDefeated.includes(bossId);
    if (!beaten) {
      defeatBoss(this.progress, bossId);
      if (isMiniBoss(bossId)) defeatMiniBoss(this.progress, bossId);
    }
    this.progress.flags[`defeated:${bossId}`] = true;
    for (const rec of this.activeEncounters) {
      if (rec.boss && this.normalizeBossId(rec.boss.def.id) === bossId) this.clearEncounter(rec);
    }
    this.saveProgress();
    audio.setMusicState('explore');
  }

  canTakeExit(ex) {
    if (!ex || !ex.requires) return true;
    const req = ex.requires;
    if (req.startsWith('defeat:')) return this.progress.bossesDefeated.includes(req.slice(7));
    return Boolean(this.progress.flags[req]);
  }

  checkExit() {
    if (this.draft || this.dialogue || this.menuOpen || this.retry) return;
    if (isTransitioning(this.transition)) return;
    if (this.exitsLocked) return;
    const tx = this.tileX();
    const ty = this.tileY();
    const ex = this.room.exitAt(tx, ty);
    if (!ex) return;
    if (ex.requires && !this.canTakeExit(ex)) {
      if (this.sealedT <= 0) {
        this.sealedT = 1.2;
        audio.sfx('ui_cancel');
      }
      return;
    }
    const dir = Object.entries(this.room.exits).find(([, e]) => e === ex)?.[0] || null;
    audio.sfx('door_open');
    startTransition(this.transition, { roomId: ex.to, dir, at: null, layer: this.layer });
  }

  nearestExit(maxDist = U * 1.1) {
    if (!this.room) return null;
    const p = this.player;
    let best = null;
    let bestD = Infinity;
    for (const [dir, ex] of Object.entries(this.room.exits)) {
      const wx = (ex.at[0] + 0.5) * U;
      const wy = (ex.at[1] + 0.5) * U;
      const d = Math.hypot(wx - p.x, wy - p.y);
      if (d < bestD) { bestD = d; best = { dir, ex, wx, wy, dist: d, sealed: this.exitsLocked || (ex.requires && !this.canTakeExit(ex)) }; }
    }
    return best && best.dist <= maxDist ? best : null;
  }

  // -------------------------------------------------------------------------
  // Dialogue (exactly two conversations)
  // -------------------------------------------------------------------------

  startDialogue(id) {
    const tree = DIALOGUE[id];
    if (!tree) return false;
    this.progress.flags['seen:' + id] = true;
    this.dialogue = { id, tree, nodeId: tree.start, node: null, t: 0, choice: 0 };
    this.enterDialogueNode(tree.start);
    this.swallowInput();
    audio.duck?.(600);
    return true;
  }

  enterDialogueNode(nodeId) {
    const d = this.dialogue;
    if (!d) return;
    const node = d.tree.nodes[nodeId];
    if (!node) { this.endDialogue(); return; }
    d.nodeId = nodeId;
    d.node = node;
    d.t = 0;
    d.choice = 0;
  }

  advanceDialogue() {
    const d = this.dialogue;
    if (!d) return;
    const node = d.node;
    if (node.next) this.enterDialogueNode(node.next);
    else this.endDialogue();
  }

  endDialogue() {
    this.dialogue = null;
    this.saveProgress();
    const after = this.afterDialogue;
    this.afterDialogue = null;
    if (after) after();
  }

  updateDialogue(dt) {
    const d = this.dialogue;
    if (!d) return;
    d.t += dt;
    if (this.input.tap('pause')) {
      // Esc skips the whole conversation.
      audio.sfx('ui_cancel');
      this.endDialogue();
      return;
    }
    if (this.input.tap('light') || this.input.tap('confirm')) {
      audio.sfx('ui_confirm');
      this.advanceDialogue();
    }
  }

  // -------------------------------------------------------------------------
  // Play update
  // -------------------------------------------------------------------------

  update(dt) {
    this.inputClock = this.loop.state.clock;
    if (this.caption && this.caption.t < 10) this.caption.t += dt;
    if (this.sealedT > 0) this.sealedT = Math.max(0, this.sealedT - dt);

    if (this.scene === 'title') {
      this.updateTitle(dt);
      return;
    }
    if (this.scene === 'ending') {
      this.updateEnding(dt);
      return;
    }
    if (this.scene !== 'play') return;
    this.playtime += dt;

    // A fade keeps running through dialogue and menus: it is presentation.
    if (isTransitioning(this.transition)) updateTransition(this.transition, dt);

    if (this.menuOpen) {
      this.updateMenu(dt);
      return;
    }
    if (this.draft) {
      this.updateDraft(dt);
      return;
    }
    if (this.dialogue) {
      this.updateDialogue(dt);
      return;
    }
    if (this.retry) {
      this.updateRetry(dt);
      return;
    }
    if (this.deferredReward) {
      this.deferredReward = false;
      this.afterReward();
      return;
    }
    if (this.input.tap('pause')) {
      this.openMenu('pause');
      return;
    }
    this.updatePlay(dt);
  }

  feedCombatInput(dt) {
    const c = this.cinput;
    c.tick(dt);
    const ax = this.input.axis();
    c.setAxis(this.touchAxis.active ? this.touchAxis.x : ax.x, this.touchAxis.active ? this.touchAxis.y : ax.y);
    for (const action of ACTIONS) {
      if (this.input.tap(action)) c.press(action);
      c.hold(action, this.input.down(action));
    }
  }

  updatePlay(dt) {
    const live = this.feel.tick(dt);
    this.feedCombatInput(dt);

    if (!live) {
      // Hitstop: world frozen, but the mirror's palette beat keeps its clock.
      return;
    }

    const sdt = dt * this.feel.timeScale();

    // Luster trickles back outside a fight so traversal never dead-ends on a
    // flip; a boss phase that demands the mirror is lent its light.
    if (this.boss && this.boss.awaitingFlip) {
      if (this.player.luster < FLIP_COST) this.player.luster = FLIP_COST;
    } else {
      let threat = false;
      for (const e of this.encounter.enemies) if (!e.dead && !e.defeated) { threat = true; break; }
      if (!threat && this.player.luster < FLIP_COST) {
        this.player.luster = Math.min(FLIP_COST, this.player.luster + 12 * dt);
      }
    }

    // The mirror is a visual state driven by the player's flip verb.
    this.mirrorCtx.room = this.room;
    this.mirrorCtx.player = this.player;
    updateMirror(this.mirror, dt, { ...this.mirrorCtx, holding: false });

    this.player.update(sdt, this.cinput, this.world);
    this.talismans.update(sdt);
    this.combo.update(sdt);
    this.encounter.update(sdt, this.feel.clock);
    this.particles.update(sdt, this.feel.time);
    vfx.update(sdt);
    if (this.arena) this.arena.update(sdt);
    updateAmbient(this.ambient, dt, toTile(this.player.x), toTile(this.player.y));

    // Altar: dash recharge, one frame per level.
    const dashLevel = altarLevel(this.progress, 'dash-recharge');
    if (dashLevel > 0 && this.player.dashCd > 0) {
      this.player.dashCd = Math.max(0, this.player.dashCd - (dt * dashLevel) / 60);
    }

    // The Bloom's petal stream: pooled, seeded, only while S is held.
    if (this.combo.bloomActive) {
      this.bloomTick = (this.bloomTick || 0) + dt;
      if (this.bloomTick >= 0.06) {
        this.bloomTick = 0;
        const an = this.fxRng.range(0, Math.PI * 2);
        this.particles.spawn('petal', {
          x: this.player.x + Math.cos(an) * 26,
          y: this.player.y + Math.sin(an) * 26,
          z: this.fxRng.range(2, 22),
          vx: -Math.cos(an) * 34,
          vy: -Math.sin(an) * 34,
          vz: this.fxRng.range(4, 18),
          g: -40,
          life: this.fxRng.range(0.5, 1.1),
          col: '#f4a7b9', col2: '#ffd3dd', size: 2, wob: (this.fxRng.next() * 6) | 0, drag: 1.4,
        });
      }
    }

    this.watchPlayer();
    this.watchTutorials();
    this.keepPlayerUnstuck();
    this.updateEncounters(dt);
    this.checkExit();
    this.updateMusic();

    const p = this.player;
    let threatX = null;
    let threatY = null;
    let best = Infinity;
    for (const e of this.encounter.enemies) {
      if (e.dead) continue;
      const d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
      if (d < best && d < 300 * 300) { best = d; threatX = (e.x - e.y) * 0.5; threatY = (e.x + e.y) * 0.25; }
    }
    let camX = (p.x - p.y) * 0.5;
    let camY = (p.x + p.y) * 0.25;
    let camVX = (p.vx - p.vy) * 0.5;
    let camVY = (p.vx + p.vy) * 0.25;
    if (this.exitsLocked && this.room) {
      // Sealed arena: frame the court and landmark; a dead zone lets the
      // keeper nudge the shot a little without losing the stage.
      const f = arenaFocus(this.room);
      camX = f.x + Math.max(-26, Math.min(26, (camX - f.x) * 0.42));
      camY = f.y + Math.max(-17, Math.min(17, (camY - f.y) * 0.42));
      camVX *= 0.15;
      camVY *= 0.15;
      threatX = null;
      threatY = null;
    }
    this.camera.update(dt, camX, camY, camVX, camVY, threatX, threatY);

    if (p.dead) {
      if (!this.deathCounted) {
        this.deathCounted = true;
        onDeath(this.progress);
      }
      this.deathT += dt;
      if (this.deathT >= 0.72) this.openRetry();
    }
  }

  // One-time keycap hints, per save, gone the moment the verb is used.
  watchTutorials() {
    const id = TUTORIAL_ORDER.find((k) => !this.progress.flags['hint:' + k]);
    if (!id) return;
    const p = this.player;
    let used = false;
    if (id === 'dash') used = p.state === 'dash';
    else if (id === 'light') used = p.state === 'attack';
    else if (id === 'parry') used = p.state === 'parry';
    else if (id === 'flip') used = this.mirror.flipping || this.mirror.frames > 0;
    if (used) {
      this.progress.flags['hint:' + id] = true;
      this.saveProgress();
    }
  }

  // Knockback and body separation move bodies without collision, so a hit can
  // shove the player into a wall. Walk them back to the nearest standing tile.
  keepPlayerUnstuck() {
    const p = this.player;
    if (!this.room || p.dead) return;
    const rad = p.radius / U;
    const spot = { x: p.x / U, y: p.y / U };
    if (canStand(this.room, this.layer, spot.x, spot.y, rad)) return;
    const RING = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    for (let ring = 1; ring <= 24; ring++) {
      const d = ring * 0.25;
      for (const [ox, oy] of RING) {
        const x = spot.x + ox * d;
        const y = spot.y + oy * d;
        if (!canStand(this.room, this.layer, x, y, rad)) continue;
        p.x = x * U;
        p.y = y * U;
        p.vx = p.vy = 0;
        p.kbx = p.kby = 0;
        return;
      }
    }
  }

  watchPlayer() {
    const p = this.player;
    const prev = this.prevPlayer;
    if (p.state === 'attack' && p.attackName && p.attackName !== prev.attack) {
      const cue = {
        heavy: 'blade_heavy', iaiCharge: 'blade_light_3', iai: 'blade_heavy',
        light1: 'blade_light_1', light2: 'blade_light_2', light3: 'blade_light_3',
        light4: 'blade_light_3', light5: 'blade_heavy',
        ink1: 'blade_light_1', ink2: 'blade_light_2', ink3: 'blade_heavy', inkSpin: 'blade_heavy',
        yankCharge: 'blade_light_1', inkYank: 'talisman_chain',
        sakuraDash: 'blade_light_2', inkDash: 'blade_light_2',
      }[p.attackName];
      if (cue) audio.sfx(cue);
    }
    if (p.state === 'execute' && prev.state !== 'execute') audio.sfx('parry_perfect');
    if (p.state === 'dash' && prev.state !== 'dash') audio.sfx('dash');
    if (p.state === 'cast' && p.castId && p.castId !== prev.cast) audio.sfx('talisman_' + (p.castId || 'blossom'));
    if (p.parrySuccess && !prev.parry) audio.sfx('parry');
    prev.state = p.state;
    prev.attack = p.attackName;
    prev.cast = p.castId;
    prev.parry = p.parrySuccess;
  }

  updateMusic() {
    let state = 'explore';
    if (this.boss && !this.boss.defeated) state = 'boss';
    else {
      for (const e of this.encounter.enemies) if (!e.dead && e.alert > 0) { state = 'combat'; break; }
    }
    if (state !== this.musicState) {
      this.musicState = state;
      audio.setMusicState(state);
    }
  }

  // -------------------------------------------------------------------------
  // World / player events
  // -------------------------------------------------------------------------

  onFlip(layer) {
    setAmbientMode(this.ambient, layer === 'reflection' ? 'motes' : this.regionId === 'shrine' ? 'petals' : 'motes');
    vfx.spawn('flip', {
      x: (this.player.x - this.player.y) * 0.5,
      y: (this.player.x + this.player.y) * 0.25 - 10,
    });
  }

  flipWorld() {
    const next = otherLayer(this.layer);
    const p = this.player;
    const tx = p.x / U;
    const ty = p.y / U;
    if (!canStand(this.room, next, tx, ty, p.radius / U)) {
      const out = { x: tx, y: ty };
      if (!resolveOverlap(this.room, next, { x: tx, y: ty }, p.radius / U, out)) {
        p.luster = Math.min(p.maxLuster, p.luster + FLIP_COST);
        audio.sfx('ui_cancel');
        return false;
      }
      p.x = out.x * U;
      p.y = out.y * U;
    }
    this.mirror.from = this.layer;
    this.mirror.to = next;
    this.mirror.layer = next;
    this.mirror.flipping = true;
    this.mirror.frames = 0;
    this.mirror.cross = 0;
    this.layer = next;
    this.onFlip(next);
    return true;
  }

  // -------------------------------------------------------------------------
  // Draw
  // -------------------------------------------------------------------------

  view() {
    if (!this._view) {
      const game = this;
      this._view = {
        ctx: null,
        camX: 0,
        camY: 0,
        clock: 0,
        toScreen(x, y, z = 0) {
          return { x: (x - y) * 0.5 - game._view.camX, y: (x + y) * 0.25 - z - game._view.camY };
        },
        sx(x, y) { return (x - y) * 0.5 - game._view.camX; },
        sy(x, y, z = 0) { return (x + y) * 0.25 - z - game._view.camY; },
      };
    }
    return this._view;
  }

  queueEntity(e, sid) {
    if (!e._cmd) {
      const game = this;
      e._cmd = (ctx, rr) => {
        const v = game.view();
        v.ctx = ctx;
        v.camX = rr.camera.x;
        v.camY = rr.camera.y;
        v.clock = game.feel.clock;
        e.draw(v, ART);
      };
      e._sid = sid;
    }
    this.r.pushSortKey(toTile(e.x), toTile(e.y), e.z * 0.05, e._sid, e._cmd);
  }

  draw(alpha) {
    const st = this.loop.state;
    const r = this.r;
    const settings = this.settingsStore.get();

    if (this.scene === 'title') {
      r.begin();
      if (this.menuOpen && this.menu.state.screen === 'shrine') {
        this.drawShrineBackdrop(r);
        this.menu.draw(r.hudCtx);
      } else {
        r.camera.x = 0;
        r.camera.y = 0;
        const slots = this.titleSlots || (this.titleSlots = this.saveStore.listAll());
        drawTitleScreen(r.hudCtx, this.titleState, {
          slots,
          latest: this.titleLatest || (this.titleLatest = this.saveStore.latest()),
          reducedMotion: this.reducedMotion(),
        });
        if (this.menuOpen) this.menu.draw(r.hudCtx);
      }
      r.end();
      return;
    }

    if (this.scene === 'ending') {
      r.begin();
      this.drawEndingStill(r.hudCtx);
      r.end();
      return;
    }

    // Camera + one shake source (the feel layer).
    this.camera.sway = !this.reducedMotion();
    const off = this.camera.offsetFor(st.time);
    const shake = this.feel.shakeOffset();
    const shakeK = settings.screenShake === 0 ? 0 : settings.screenShake == null ? 1 : settings.screenShake;
    r.camera.x = off.x + Math.round(shake.x * shakeK);
    r.camera.y = off.y + Math.round(shake.y * shakeK);
    const v = this.view();
    v.camX = r.camera.x;
    v.camY = r.camera.y;
    v.clock = this.feel.clock;
    const bloom = Boolean(this.combo && this.combo.bloomActive);
    r.ambient = bloom
      ? (this.layer === 'reflection' ? 'rgb(84,62,108)' : 'rgb(112,72,86)')
      : this.layer === 'reflection' ? 'rgb(44,52,88)' : REGION_AMBIENT[this.regionId] || 'rgb(74,86,112)';
    r.background = bloom ? PAL.plum0 : this.layer === 'reflection' || this.regionId === 'inkwell' ? PAL.ink0 : PAL.indigo0;
    r.vignetteStrength = 0.5;

    r.begin();
    if (this.room) {
      drawRoomArt(r, this.room, this.layer, this.feel.time);
      this.queueEntity(this.player, 1);
      let sid = 2;
      for (const e of this.encounter.enemies) {
        if (e.dead && e.deathT > 2) continue;
        this.queueEntity(e, sid++);
      }
    }
    drawMirror(this.mirror, r, this.player);
    if (this.arena) {
      v.ctx = r.fxCtx;
      this.arena.draw(v);
      v.ctx = null;
    }
    drawAmbient(this.ambient, r);
    if (settings.particles !== 0) {
      this.particles.draw(r.fxCtx, this.view(), 'hot');
      this.particles.draw(r.fxCtx, this.view(), 'cool');
    }
    vfx.draw(r.fxCtx);

    // World-anchored feedback and the barrier: fx layer, not HUD.
    this.drawWorldText(r.fxCtx);
    this.drawExecution(r.fxCtx);
    this.drawArenaBarrier(r);

    this.drawHudLayer(r.hudCtx);
    r.end();
    if (bloom) {
      r.viewCtx.fillStyle = 'rgba(244,167,185,0.055)';
      r.viewCtx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
    const flash = this.feel.flash * (settings.flashes ?? 1);
    if (flash > 0.004) {
      r.viewCtx.fillStyle = `rgba(255,240,220,${Math.min(0.05, flash)})`;
      r.viewCtx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
    drawTransition(this.transition, r);
  }

  drawShrineBackdrop(r) {
    if (!this.shrineRoom) this.shrineRoom = makeRuntimeRoom(ROOMS.shrine_hub);
    r.camera.x = -192;
    r.camera.y = 49;
    r.background = PAL.indigo0;
    r.ambient = 'rgb(74,86,112)';
    r.vignetteStrength = 0.55;
    drawRoomArt(r, this.shrineRoom, 'living', this.feel.time);
  }

  // ---------------------------------------------------------------------------
  // HUD: drawHud + caption + one keycap + draft + dialogue + menus. Nothing else.
  // ---------------------------------------------------------------------------

  drawHudLayer(c) {
    if (!this.menuOpen) drawHud(c, this.hudState(), { palette: UI_PAL });
    this.drawRoomCaption(c);
    this.drawInteractPrompt(c);
    this.drawKeycapHint(c);
    if (this.dialogue) this.drawDialogue(c);
    if (this.draft) this.drawDraft(c);
    if (this.retry) this.drawRetry(c);
    if (this.menuOpen) this.menu.draw(c);
  }

  drawRoomCaption(c) {
    const cap = this.caption;
    if (!cap || cap.t > 2.5) return;
    if (this.draft || this.dialogue || this.menuOpen || this.retry) return;
    const alpha = cap.t < 2 ? 1 : Math.max(0, 1 - (cap.t - 2) / 0.5);
    c.globalAlpha = alpha;
    themeText(c, String(cap.text || '').toUpperCase(), 12, VIEW_H - 14, UI_PAL.moon2, 1);
    if (cap.sub) themeText(c, String(cap.sub).toUpperCase(), 12, VIEW_H - 22, UI_PAL.moon0, 1);
    c.globalAlpha = 1;
  }

  drawKeycap(c, x, y, label, color = UI_PAL.moon3) {
    const w = themeWidth(label, 1) + 8;
    c.fillStyle = 'rgba(11,10,18,0.85)';
    c.fillRect(x - 1, y - 1, w + 2, 11);
    c.fillStyle = UI_PAL.ink2;
    c.fillRect(x, y, w, 9);
    c.fillStyle = UI_PAL.moon0;
    c.fillRect(x, y, w, 1);
    c.fillRect(x, y + 8, w, 1);
    themeText(c, label, x + 4, y + 1, color, 1);
    return w;
  }

  drawInteractPrompt(c) {
    if (this.menuOpen || this.dialogue || this.draft || this.retry) return;
    const near = this.nearestExit();
    if (!near) return;
    const s = this.view().toScreen(near.wx, near.wy, 0);
    const x = Math.round(s.x);
    const y = Math.round(s.y) - 20;
    if (near.sealed) {
      this.drawLockGlyph(c, x - 3, y);
    } else {
      const w = this.drawKeycap(c, x - 14, y, 'ENTER');
      void w;
    }
  }

  drawKeycapHint(c) {
    if (this.isTouch || this.menuOpen || this.dialogue || this.draft || this.retry) return;
    const id = TUTORIAL_ORDER.find((k) => !this.progress.flags['hint:' + k]);
    if (!id) return;
    const label = TUTORIAL_LABEL[id];
    const w = themeWidth(label, 1) + 10;
    this.drawKeycap(c, Math.round(240 - w / 2), 248, label, UI_PAL.gold3);
  }

  drawLockGlyph(c, x, y) {
    c.fillStyle = UI_PAL.gold2;
    c.fillRect(x + 1, y, 4, 1);
    c.fillRect(x, y + 1, 1, 2);
    c.fillRect(x + 5, y + 1, 1, 2);
    c.fillRect(x, y + 3, 6, 4);
    c.fillStyle = UI_PAL.ink0;
    c.fillRect(x + 2, y + 4, 2, 2);
  }

  // Red barrier + chains across every exit while an arena is sealed.
  drawArenaBarrier(r) {
    if (!this.exitsLocked || !this.room) return;
    const v = this.view();
    const g = r.fxCtx;
    for (const ex of Object.values(this.room.exits)) {
      if (!ex || !ex.at) continue;
      const wx = (ex.at[0] + 0.5) * 32;
      const wy = (ex.at[1] + 0.5) * 32;
      const x = Math.round((wx - wy) * 0.5 - r.camera.x);
      const y = Math.round((wx + wy) * 0.25 - r.camera.y);
      if (x < -20 || x > VIEW_W + 20 || y < -20 || y > VIEW_H + 20) continue;
      const pulse = 0.72 + 0.18 * Math.sin(this.feel.time * 6 + ex.at[0]);
      g.globalAlpha = pulse * 0.5;
      g.fillStyle = '#b82a31';
      for (let i = -12; i <= 12; i++) {
        const h = 22 - Math.abs(i);
        if (h > 0) g.fillRect(x + i, y - h, 1, h);
      }
      g.globalAlpha = pulse;
      g.fillStyle = '#e84a3c';
      g.fillRect(x - 12, y - 10, 25, 1);
      g.fillRect(x - 8, y - 14, 17, 1);
      // chain links
      g.fillStyle = '#ff8f66';
      for (let i = -10; i <= 10; i += 5) g.fillRect(x + i, y - 12 + (i % 3), 3, 1);
      g.globalAlpha = 1;
    }
  }

  hudTalismans() {
    return [0, 1, 2].map((i) => {
      const skill = this.skillForSlot(i);
      const tid = this.progress.talismanLoadout ? this.progress.talismanLoadout[i] : null;
      const def = tid ? COMBAT_TALISMANS[tid] : null;
      const cd = tid ? (this.talismans.cooldowns[tid] || 0) : 0;
      return {
        mark: skill ? skill.mark : 'petal',
        name: skill ? skill.name : '',
        ready: Boolean(def) && cd <= 0,
        cooldown: def ? Math.min(1, cd / def.cooldown) : 1,
        active: Boolean(this.player.state === 'cast' && this.player.castId === tid),
      };
    });
  }

  hudState() {
    const p = this.player;
    const boss = this.boss && !this.boss.defeated ? this.boss : null;
    return {
      time: this.feel.time,
      dialogue: Boolean(this.dialogue),
      settings: this.settingsStore.get(),
      player: {
        hp: p.hp, maxHp: p.maxHp, luster: p.luster, maxLuster: p.maxLuster,
        charms: [], talismans: this.hudTalismans(),
      },
      stage: {
        id: this.regionId,
        name: this.room ? this.room.name : '',
        checkpointId: this.progress.checkpoint.id,
        checkpointName: this.fight ? this.fight.name : '',
        rank: this.combo.rank,
        combo: this.combo.combo,
        bloom: this.combo.bloomActive,
        bloomK: this.combo.bloomK,
        form: this.player.form,
        mirrorWindow: this.player.mirrorWindow,
        playtime: this.playtime,
      },
      memories: {
        count: this.memoryBuild.ids.length,
        tags: { ...this.memoryBuild.tags },
        capstones: [...this.memoryBuild.capstones],
      },
      progress: {
        petals: this.progress.petals,
        skills: this.memoryBuild.ids.length,
      },
      boss: boss ? {
        name: boss.def.name,
        hp: boss.hp,
        maxHp: boss.maxHp,
        phase: boss.phase + 1,
        phases: boss.phases.length,
      } : null,
    };
  }

  drawWorldText(c) {
    const feel = this.feel;
    for (const t of feel.texts) {
      if (!t.active || !t.target) continue;
      const tg = t.target;
      const top = tg.textTop ?? tg.height ?? 20;
      const s = this.view().toScreen(tg.x, tg.y, (tg.z || 0) + top);
      const k = t.t / t.life;
      const rise = k * (t.kind === 'dmg' ? 8 : 12);
      const lane = t.kind === 'dmg' ? 10 + t.line * 9 : 24 + t.line * 8;
      const x = Math.round(s.x) + (t.kind === 'dmg' ? t.drift : 0);
      const y = Math.round(s.y) - lane - rise;
      if (t.kind === 'dmg') {
        themeText(c, t.str, x, y, t.col, t.str.includes('✦') ? 2 : 1, 1);
      } else {
        themeText(c, t.str, x, y, t.col, 1, 1);
      }
    }
  }

  // Four-frame execution cut: two-tone ink/paper, tapered speed lines, a seal.
  drawExecution(c) {
    if (this.player.state !== 'execute') return;
    const t = this.player.t;
    if (t > 0.18) return;
    const f = Math.floor(t * 60);
    const invert = f % 4 < 2;
    const bg = invert ? '#f2f7ff' : '#0b0a12';
    const fg = invert ? '#0b0a12' : '#f2f7ff';
    c.fillStyle = bg;
    for (let y = 0; y < VIEW_H; y++) {
      const w = Math.min(VIEW_W, Math.round(90 + y * 0.9 + f * 7));
      c.fillRect(0, y, w, 1);
    }
    c.fillStyle = invert ? '#b8332f' : '#e8503a';
    for (let i = 0; i < 10; i++) {
      const y = 12 + i * 26;
      const len = 40 + ((i * 53 + f * 11) % 150);
      c.fillRect(0, y, len, i % 3 === 0 ? 2 : 1);
    }
    c.fillStyle = '#b8332f';
    c.fillRect(26, 30, 22, 22);
    c.fillStyle = '#f2c14e';
    c.fillRect(30, 34, 14, 2);
    c.fillRect(30, 40, 2, 10);
    c.fillRect(38, 36, 2, 12);
    const sx = 132;
    const sy = 156;
    c.fillStyle = fg;
    c.fillRect(sx - 8, sy - 40, 16, 40);
    c.fillRect(sx - 13, sy - 36, 26, 9);
    c.fillRect(sx - 6, sy - 52, 12, 13);
    c.fillRect(sx + 8, sy - 30, 28, 2);
    c.fillRect(sx + 32, sy - 32, 6, 5);
    c.fillStyle = invert ? '#f4a7b9' : '#b8332f';
    c.fillRect(sx - 4, sy - 48, 8, 3);
  }

  // --- Reward draft ---------------------------------------------------------

  drawDraft(c) {
    const d = this.draft;
    if (!d || !d.choices.length) return;
    c.fillStyle = 'rgba(7,10,20,0.88)';
    c.fillRect(0, 0, VIEW_W, VIEW_H);

    const keystone = d.kind === 'keystone';
    const title = keystone ? 'A KEYSTONE FORMS' : 'A MEMORY SURFACES';
    themeText(c, title, VIEW_W / 2, 16, UI_PAL.moon3, 2, 1);
    themeText(c, keystone ? 'THE BOSS REMEMBERS YOU' : 'PICK ONE · IT IS YOURS FOR GOOD', VIEW_W / 2, 34, UI_PAL.gold2, 1, 1);

    const CW = 104;
    const CH = 132;
    const GAP = 14;
    const n = d.choices.length;
    const x0 = Math.round((VIEW_W - (CW * n + GAP * (n - 1))) / 2);
    const y0 = 52;

    for (let i = 0; i < n; i++) {
      const card = d.choices[i];
      const x = x0 + i * (CW + GAP);
      const on = i === d.cursor;
      this.drawRewardCard(c, card, x, y0, CW, CH, on, i);
    }

    themeText(c, '1 2 3 OR ARROWS + ENTER · CHOOSE TO CONTINUE', VIEW_W / 2, VIEW_H - 18, UI_PAL.moon1, 1, 1);
  }

  drawRewardCard(c, card, x, y, w, h, on, index) {
    const tagCol = card.tagCol || UI_PAL.sakura1;
    // lacquer body
    c.fillStyle = on ? 'rgba(43,31,61,0.98)' : 'rgba(27,21,38,0.96)';
    c.fillRect(x, y, w, h);
    c.fillStyle = on ? UI_PAL.gold2 : UI_PAL.gold1;
    c.fillRect(x, y, w, 1);
    c.fillRect(x, y + h - 1, w, 1);
    c.fillRect(x, y, 1, h);
    c.fillRect(x + w - 1, y, 1, h);
    // tag band
    c.fillStyle = 'rgba(11,10,18,0.9)';
    c.fillRect(x + 1, y + 1, w - 2, 12);
    drawMask(c, card.mark || 'petal', x + 5, y + 3, tagCol, 1);
    themeText(c, String(card.tagName || card.tag || '').toUpperCase(), x + 16, y + 4, tagCol, 1);

    // 24 px icon art
    drawMask(c, card.mark || 'petal', x + w / 2 - 12, y + 20, on ? UI_PAL.moon3 : tagCol, 3);

    // name
    themeText(c, String(card.name || '').toUpperCase(), x + w / 2, y + 48, on ? UI_PAL.moon3 : UI_PAL.moon2, 1, 1);

    // effect line, at most 9 words, wrapped
    const text = shortWords(card.text, 9);
    let line = '';
    let ly = y + 62;
    for (const word of text.split(' ')) {
      const test = line ? line + ' ' + word : word;
      if (themeWidth(test, 1) > w - 12 && line) {
        themeText(c, line, x + 6, ly, UI_PAL.moon1, 1);
        ly += 10;
        line = word;
      } else line = test;
    }
    if (line) themeText(c, line, x + 6, ly, UI_PAL.moon1, 1);

    // rank pips
    for (let p = 0; p < (card.maxRank || 3); p++) {
      const filled = p < (card.rank || 1);
      c.fillStyle = filled ? tagCol : UI_PAL.ink2;
      c.fillRect(x + 8 + p * 8, y + h - 18, 5, 5);
      if (filled) {
        c.fillStyle = UI_PAL.moon3;
        c.fillRect(x + 8 + p * 8, y + h - 18, 5, 1);
      }
    }
    if (card.owned) themeText(c, 'LV ' + (card.rank || 1), x + w - 8, y + h - 18, UI_PAL.gold2, 1, 2);

    // keycap
    this.drawKeycap(c, x + w - 16, y + 2, String(index + 1), on ? UI_PAL.gold3 : UI_PAL.moon1);

    if (on) {
      c.fillStyle = UI_PAL.verm2;
      c.fillRect(x + w / 2 - 3, y + h + 4, 6, 3);
    }
  }

  // --- Retry ----------------------------------------------------------------

  drawRetry(c) {
    c.fillStyle = 'rgba(7,10,20,0.78)';
    c.fillRect(0, 0, VIEW_W, VIEW_H);
    const w = 208;
    const h = 76;
    const x = Math.round((VIEW_W - w) / 2);
    const y = 92;
    uiPanel(c, x, y, w, h, { alpha: 0.94 });
    themeText(c, 'RETRY', VIEW_W / 2, y + 12, UI_PAL.moon3, 3, 1);
    themeText(c, 'EVERYTHING IS KEPT', VIEW_W / 2, y + 38, UI_PAL.gold2, 1, 1);
    this.drawKeycap(c, x + 24, y + 54, 'ENTER RETRY');
    this.drawKeycap(c, x + w - 88, y + 54, 'ESC SHRINE', UI_PAL.moon2);
  }

  // --- Dialogue --------------------------------------------------------------

  drawDialogue(c) {
    const d = this.dialogue;
    if (!d || !d.node) return;
    const node = d.node;
    const x = 40;
    const y = 190;
    const w = 400;
    const h = 62;
    uiPanel(c, x, y, w, h, { alpha: 0.92 });
    const speaker = SPEAKERS[node.who] || { name: node.who || 'HINA' };
    const name = String(speaker.name || 'HINA').toUpperCase();
    c.fillStyle = UI_PAL.verm1;
    c.fillRect(x + 10, y - 5, themeWidth(name, 1) + 10, 11);
    c.fillStyle = UI_PAL.gold2;
    c.fillRect(x + 10, y - 5, themeWidth(name, 1) + 10, 1);
    themeText(c, name, x + 15, y - 4, UI_PAL.moon3, 1);

    // Portrait: Hina's moon-round face; other speakers get a mask in the frame.
    const px = x + 22;
    const py = y + 18;
    c.fillStyle = UI_PAL.ink0;
    c.fillRect(px - 4, py - 4, 44, 44);
    if (node.who === 'hina') {
      const blink = Math.floor(d.t * 4) % 6 === 4;
      drawArtSprite(c, HINA_PORTRAIT, blink ? 1 : 0, px + 18, py + 18);
    } else if (node.who === 'kiku') {
      const blink = Math.floor(d.t * 4) % 5 === 3;
      drawArtSprite(c, KIKU_PORTRAIT, blink ? 1 : 0, px + 18, py + 18);
    } else {
      drawMask(c, 'mirror', px + 2, py + 2, UI_PAL.moon2, 4);
    }

    const maxW = w - 88;
    const words = String(node.text || '').split(' ');
    let line = '';
    let ly = y + 16;
    for (const word of words) {
      const test = line ? line + ' ' + word : word;
      if (themeWidth(test, 1) > maxW && line) {
        themeText(c, line, x + 76, ly, UI_PAL.moon3, 1);
        ly += 11;
        line = word;
      } else line = test;
    }
    if (line) themeText(c, line, x + 76, ly, UI_PAL.moon3, 1);

    if (((d.t * 2) | 0) % 2 === 0) {
      c.fillStyle = UI_PAL.gold2;
      c.fillRect(x + w - 12, y + h - 10, 1, 1);
      c.fillRect(x + w - 11, y + h - 11, 3, 1);
      c.fillRect(x + w - 10, y + h - 10, 1, 1);
    }
    themeText(c, 'ESC SKIP', x + w - 58, y + h - 13, UI_PAL.moon1, 1);
  }

  // --- Ending ----------------------------------------------------------------

  drawEndingStill(c) {
    const t = this.endingT;
    // night
    c.fillStyle = '#070a14';
    c.fillRect(0, 0, VIEW_W, VIEW_H);
    const bands = [['#0d1626', 60], ['#15233b', 40], ['#1f3352', 26]];
    let by = 0;
    for (const [col, h] of bands) {
      c.fillStyle = col;
      c.fillRect(0, by, VIEW_W, h);
      by += h;
    }
    // big cracked moon
    const mx = 330;
    const my = 66;
    const mr = 42;
    for (let y = -mr; y <= mr; y++) {
      for (let x = -mr; x <= mr; x++) {
        const d = x * x + y * y;
        if (d > mr * mr) continue;
        const edge = Math.sqrt(d) / mr;
        c.fillStyle = edge > 0.92 ? '#b4d3e6' : edge > 0.6 ? '#e9f5fc' : '#fff8ec';
        c.fillRect(mx + x, my + y, 1, 1);
      }
    }
    // the crack
    c.fillStyle = '#15233b';
    for (let i = 0; i < 40; i++) {
      const yy = my - 30 + i;
      const xx = mx + Math.round(Math.sin(i * 0.4) * 6 + i * 0.5);
      if ((i & 1) === 0) c.fillRect(xx, yy, 2, 1);
    }
    // ridge
    c.fillStyle = '#0d1626';
    for (let x = 0; x < VIEW_W; x++) {
      const hh = 150 + Math.round(Math.sin(x * 0.012) * 9 + Math.sin(x * 0.027 + 1) * 5);
      c.fillRect(x, hh, 1, VIEW_H - hh);
    }
    // shrine roof + torii
    c.fillStyle = '#070a14';
    c.fillRect(90, 138, 70, 22);
    c.fillRect(82, 132, 86, 7);
    c.fillStyle = '#7a1a2a';
    c.fillRect(250, 148, 4, 26);
    c.fillRect(300, 148, 4, 26);
    c.fillRect(245, 143, 64, 4);
    c.fillRect(248, 151, 58, 3);
    // lantern glows
    c.fillStyle = '#f6c453';
    c.fillRect(108, 146, 2, 3);
    c.fillRect(140, 146, 2, 3);
    // Hina, from behind, on the crossbeam: hair mass first, then haori, blade.
    const hx = 276;
    const feet = 145;
    // legs + hakama
    c.fillStyle = '#0d1626';
    c.fillRect(hx - 4, feet - 9, 3, 9);
    c.fillRect(hx + 1, feet - 9, 3, 9);
    c.fillRect(hx - 6, feet - 15, 12, 7);
    c.fillRect(hx - 7, feet - 12, 14, 4);
    // haori torso + sleeves
    c.fillStyle = '#e84a3c';
    c.fillRect(hx - 6, feet - 26, 12, 12);
    c.fillRect(hx - 10, feet - 25, 5, 9);
    c.fillRect(hx + 6, feet - 25, 5, 8);
    c.fillStyle = '#b82a31';
    c.fillRect(hx - 6, feet - 26, 2, 12);
    c.fillRect(hx - 10, feet - 17, 5, 1);
    // white under-robe collar
    c.fillStyle = '#fff8ec';
    c.fillRect(hx - 1, feet - 26, 2, 7);
    // silver-white hair: a big mass with two trailing tails
    c.fillStyle = '#e9f5fc';
    c.fillRect(hx - 5, feet - 36, 10, 9);
    c.fillRect(hx - 3, feet - 38, 6, 3);
    c.fillRect(hx - 9, feet - 34, 4, 15);
    c.fillRect(hx + 5, feet - 35, 4, 17);
    c.fillStyle = '#b4d3e6';
    c.fillRect(hx - 5, feet - 36, 10, 1);
    c.fillRect(hx - 9, feet - 21, 4, 2);
    c.fillRect(hx + 5, feet - 20, 4, 2);
    // face shadow under the hair
    c.fillStyle = '#2c4a6b';
    c.fillRect(hx - 2, feet - 30, 4, 3);
    // katana, held low in the right hand
    c.fillStyle = '#2c4a6b';
    c.fillRect(hx + 10, feet - 19, 4, 2);
    c.fillStyle = '#e9f5fc';
    c.fillRect(hx + 14, feet - 18, 32, 1);
    c.fillRect(hx + 14, feet - 17, 28, 1);
    // petals
    for (let i = 0; i < 26; i++) {
      const px = (i * 53 + t * (6 + (i % 5)) * 3) % VIEW_W;
      const py = (i * 37 + t * (3 + (i % 3))) % 180;
      c.fillStyle = i % 3 ? '#dd7695' : '#f5b0c3';
      c.fillRect(Math.round(px), Math.round(120 + py * 0.6), 2, 1);
    }
    // text
    themeText(c, 'THE END', VIEW_W / 2, 206, '#fff8ec', 3, 1);
    themeText(c, 'THE MOON REMEMBERS', VIEW_W / 2, 234, '#f6c453', 1, 1);
    if (t > 1.2) themeText(c, 'ENTER', VIEW_W / 2, 248, '#b4d3e6', 1, 1);
  }
}

export function createGame(opts) {
  return new Game(opts);
}
