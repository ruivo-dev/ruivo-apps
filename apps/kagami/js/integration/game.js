// WS-7 integration: KAGAMI as one game.
//
// One loop, one input system, one game state. The engine (WS-1) renders, the
// combat layer (WS-2) owns verbs and bodies, the art pipeline (WS-3) draws,
// the content modules (WS-4) say what exists, audio (WS-5) plays and UI (WS-6)
// is the interface. This file only wires them together and owns the story flow:
// title -> save record -> hub -> four stages -> boss gates, with checkpoints
// that keep everything.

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
import { TalismanSystem, TALISMANS } from '../combat/talismans.js';
import { MemoryBuild, draftChoices } from '../combat/memories.js';
import { WaveDirector, buildWavePlan, applyAffix } from '../combat/waves.js';
import { MEMORY_BY_ID, MEMORY_TAGS, MEMORY_CAPSTONES, MEMORY_TAG_ORDER, CAPSTONE_AT } from '../content/memories.js';
import { pacingFor } from '../content/pacing.js';
import { ParticleSystem } from '../entities/particles.js';
import { Rng } from '../entities/rng.js';
import { ACTIONS } from '../core/constants.js';
import { ART, drawRoomArt, prewarmArt } from './art.js';
import { makeRuntimeRoom, buildMapStages, regionOf, stageName } from './rooms.js';
import { createBoss, createArena, isMiniBoss } from './bosses.js';
import { enemyDefFor } from './enemies.js';
import { DIALOGUE, SPEAKERS } from '../content/dialogue.js';
import { ROOMS, CHARM_BY_ID, TALISMAN_BY_ID, BOSSES, MINI_BOSSES } from '../content/index.js';
import {
  createProgress, grant, serialize, deserialize, deriveStats, checkpoint as setCheckpoint,
  defeatBoss, defeatMiniBoss, findSecret, onDeath, equipCharm, equipTalisman,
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
import { drawSprite as drawArtSprite } from '../art/sprite.js';
import { vfx } from '../art/vfx.js';
import { audio } from '../audio/audio.js';

// 1 room tile = 32 combat units. The combat layer was built in its own units;
// this ratio makes its 0.5/0.25 projection land exactly on the renderer's
// 16/8 px-per-tile grid, and keeps bodies, reaches and speeds room-scaled.
const U = 32;
const toTile = (v) => v / U;
const toUnit = (v) => (v + 0.5) * U;

const OPPOSITE = { north: 'south', south: 'north', east: 'west', west: 'east' };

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
  shrine: 'rgb(74,86,112)',
  bamboo: 'rgb(64,96,84)',
  inkwell: 'rgb(50,52,84)',
  sanctum: 'rgb(86,82,120)',
};
const CP_LABEL = {
  hub: 'Courtyard', gate: 'Shrine Gate', bell: 'Bell Pavilion', well: 'Lantern Well',
  widow_gate: 'Widow Gate', widow_arena: 'Bell Dais', bamboo_landing: 'Bamboo Landing',
  crane_perch: 'Crane Perch', cloudfall: 'Cloudfall Shrine', crane_gate: 'Crane Gate',
  crane_arena: 'Ink Sky', ink_stair: 'Ink Stair', ink_mirror: 'Ink Mirror', deep: 'Deep Shrine',
  thief_gate: 'Thief Gate', thief_arena: 'Mirror Seal', sanctum: 'Sanctum Door',
  paper_moon: 'Paper Moon', choice: 'Moon Choice',
};
const checkpointLabel = (id) => CP_LABEL[id] || String(id || '').replace(/_/g, ' ');
const TUTORIAL_HINT = {
  move: 'WASD MOVE · SHIFT DASH · F FLIP',
  light: 'J LIGHT · K HEAVY',
  parry: 'L PARRY ON THE GLINT',
  flip: 'F FLIP THE MIRROR',
};

// Talisman loadout wrapper: the player still presses I/O/P, but which talisman
// answers is whatever the pause menu assigned to that slot.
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
      onRefused: () => this.toast('NO ROOM TO FLIP'),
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
      respawn: (pl) => game.respawn(pl),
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
    if (!this.progress.buildMemories) this.progress.buildMemories = [];
    this.memoryBuild = new MemoryBuild(this.progress.buildMemories || []);
    this.memoryBuild.applyTo({ combo: this.combo, player: this.player });
    this.draftRng = new Rng(this.seed + 551);
    this.draft = null;
    this.combatRooms = 0;
    this.respecCost = 20;
    this.playtime = 0;
    this.activeSlot = null;
    this.room = null;
    this.roomId = null;
    this.visited = new Set();
    this.arena = null;
    this.activeEncounters = [];
    this.boss = null;
    this.dialogue = null;
    this.toastMsg = '';
    this.toastT = 0;
    this.hint = '';
    this.hintT = 0;
    this.cpPrev = null;
    this.sealedT = 0;
    this.musicTrack = null;
    this.musicState = 'explore';

    this.scene = 'title';
    this.titleState = createTitleState(this.seed);
    this.menuOpen = false;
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
    this.enterRoom('shrine_hub', { at: [13, 16], snap: true });
    this.setupAudioUnlock();

    // Dev deep link: ?room=<id>&x=&y=&layer= boots straight into a room.
    const bootRoom = this.params.get('room');
    if (bootRoom && ROOMS[bootRoom]) {
      if (!this.progress.talismans.length) {
        grant(this.progress, 'talisman:blossom');
        this.progress.talismanLoadout = ['blossom', null, null];
      }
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

  toast(text, seconds = 2) {
    this.toastMsg = text;
    this.toastT = seconds;
  }

  reducedMotion() {
    const value = this.settingsStore.get().reducedMotion;
    if (value === 'on') return true;
    if (value === 'off') return false;
    return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  showHint(text, seconds = 4) {
    this.hint = text;
    this.hintT = seconds;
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
    return this.roomId ? regionOf(this.roomId) : null;
  }

  get regionId() {
    const region = this.region;
    return region ? region.id : 'shrine';
  }

  solidAt(x, y, layer = this.layer) {
    if (this.arena && this.arena.blocks && this.arena.blocks(x, y, layer, this.player ? this.player.radius : 7)) return true;
    if (!this.room) return true;
    return this.room.solidAt(Math.floor(x / U), Math.floor(y / U), layer);
  }

  tileX() { return Math.floor(this.player.x / U); }
  tileY() { return Math.floor(this.player.y / U); }

  // -------------------------------------------------------------------------
  // Title, save records, story start
  // -------------------------------------------------------------------------

  menuGameState() {
    const p = this.progress || createProgress();
    const roomId = this.roomId || p.checkpoint.room;
    return {
      player: {
        charms: p.equipped,
        talismans: p.talismanLoadout.map((id) => (id ? { id, label: TALISMAN_BY_ID[id]?.name || id, mark: { blossom: 'petal', chain: 'chain', ward: 'bell' }[id] || 'petal' } : null)),
      },
      charms: p.charms.map((id) => ({ id, name: CHARM_BY_ID[id]?.name || id, tier: 1 })),
      talismans: p.talismans.map((id) => ({ id, label: TALISMAN_BY_ID[id]?.name || id, mark: { blossom: 'petal', chain: 'chain', ward: 'bell' }[id] || 'petal' })),
      map: { stages: buildMapStages(roomId, this.visited) },
      stage: {
        id: this.regionId,
        name: stageName(roomId),
        checkpointName: p.checkpoint.id,
        playtime: this.playtime,
      },
      progress: { charms: p.charms.length, shards: Object.values(p.shards).reduce((a, b) => a + b, 0), petals: p.petals },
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
        this.toast('NO RECORD IN THAT SLOT');
      }
    } else if (res.event === 'continue-empty') {
      this.toast('THE SHRINE HAS NOT REMEMBERED YET');
    } else if (res.event === 'intro-done') {
      if (res.payload === -1) return;
      this.startNewGame(this.pendingNewSlot || 'slot1');
    } else if (res.event === 'settings') {
      this.openMenu('settings');
    }
  }

  startNewGame(slotId) {
    this.progress = createProgress();
    this.memoryBuild = new MemoryBuild();
    this.memoryBuild.applyTo({ combo: this.combo, player: this.player });
    grant(this.progress, 'talisman:blossom');
    this.progress.talismanLoadout = ['blossom', null, null];
    this.activeSlot = isManualSlot(slotId) ? slotId : null;
    this.playtime = 0;
    this.scene = 'play';
    this.lastRegion = null;
    this.syncDerivedStats();
    this.enterRoom('shrine_hub', { fromCheckpoint: true, snap: true });
    this.saveProgress();
    if (this.touch) this.touch.setVisible(true);
  }

  loadSlot(slotId) {
    const record = this.saveStore.read(slotId);
    if (!record || !record.run || !record.run.progress) {
      this.toast('NO RECORD IN THAT SLOT');
      return false;
    }
    this.activeSlot = isManualSlot(slotId) ? slotId : null;
    this.progress = deserialize(JSON.stringify(record.run.progress));
    this.memoryBuild = new MemoryBuild(this.progress.buildMemories || []);
    this.memoryBuild.applyTo({ combo: this.combo, player: this.player });
    this.playtime = record.playtime || 0;
    this.scene = 'play';
    this.lastRegion = null;
    this.syncDerivedStats();
    const roomId = record.run.roomId || this.progress.checkpoint.room;
    this.enterRoom(roomId, { at: null, fromCheckpoint: true, snap: true });
    this.toast('RETURNING TO THE STORY');
    if (this.touch) this.touch.setVisible(true);
    return true;
  }

  toTitle() {
    this.scene = 'title';
    this.menuOpen = false;
    this.titleState = createTitleState(this.seed);
    this.titleSlots = null;
    this.titleLatest = null;
    this.lastRegion = null;
    this.musicTrack = 'shrine';
    this.musicState = 'explore';
    audio.music('shrine', { state: 'explore' });
    if (this.touch) this.touch.setVisible(false);
    this.player.dead = false;
    this.encounter.reset();
    this.dialogue = null;
  }

  makeRecord() {
    const cp = this.progress.checkpoint;
    const regionId = regionOf(cp.room)?.id || 'shrine';
    return {
      version: 1,
      playtime: this.playtime,
      stage: { id: regionId, name: stageName(cp.room) },
      checkpoint: { id: cp.id, name: checkpointLabel(cp.id) },
      player: {
        hp: this.player.hp, maxHp: this.player.maxHp,
        luster: this.player.luster, maxLuster: this.player.maxLuster,
        charms: [...this.progress.equipped],
        talismans: [...this.progress.talismanLoadout],
      },
      progress: {
        charms: this.progress.charms.length,
        shards: Object.values(this.progress.shards).reduce((a, b) => a + b, 0),
        petals: this.progress.petals,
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
    if (this.scene !== 'play') return;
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
    const mem = this.memoryBuild ? this.memoryBuild.effects : {};
    this.player.maxHp = stats.maxHp + (mem.hp || 0);
    this.player.hp = Math.min(this.player.hp || this.player.maxHp, this.player.maxHp);
    if (this.player.hp <= 0) this.player.hp = this.player.maxHp;
    this.player.maxLuster = stats.maxLuster + (mem.lusterMax || 0);
    this.player.luster = Math.min(this.player.luster ?? this.player.maxLuster, this.player.maxLuster);
  }

  // -------------------------------------------------------------------------
  // Rooms
  // -------------------------------------------------------------------------

  enterRoom(id, { dir = null, at = null, layer = 'living', snap = false, fromCheckpoint = false } = {}) {
    const def = ROOMS[id];
    if (!def) {
      this.toast('UNKNOWN ROOM ' + id);
      return false;
    }
    this.roomId = id;
    this.room = makeRuntimeRoom(def);
    this.visited.add(id);
    this.dialogue = null;
    // A toast belongs to the room that raised it; the new room sets its own.
    this.toastMsg = '';
    this.toastT = 0;
    this.arena = null;
    this.boss = null;
    this.activeEncounters.length = 0;
    this.encounter.reset();
    this.mirror.flipping = false;
    this.mirror.frames = 0;
    this.mirror.cross = 0;
    this.mirror.charging = false;
    this.mirror.charge = 0;

    let spawn;
    if (at) spawn = { x: toUnit(at[0]), y: toUnit(at[1]), layer };
    else if (fromCheckpoint && this.progress.checkpoint.id) {
      spawn = this.spawnAtCheckpoint(this.progress.checkpoint.layer || layer);
    } else {
      // spawnFor works in room tiles; the combat layer works in units.
      const s = this.room.spawnFor(dir || 'south', null, layer);
      spawn = { x: s.x * U, y: s.y * U, layer: s.layer };
    }

    this.layer = spawn.layer || layer;
    // Never wake up inside geometry: some exits open onto a void moat or a
    // wall (the boss arenas' scroll edge, the mirror seam). Nudge to the
    // nearest standing spot before the body exists.
    {
      const r = this.player.radius / U;
      const spot = { x: spawn.x / U, y: spawn.y / U };
      if (!canStand(this.room, this.layer, spot.x, spot.y, r)) {
        const out = { x: spot.x, y: spot.y };
        if (resolveOverlap(this.room, this.layer, spot, r, out)) {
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
    this.cpPrev = fromCheckpoint && this.progress.checkpoint.room === this.roomId
      ? this.roomId + ':' + this.progress.checkpoint.id
      : null;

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

    if (this.room.tutorial) this.showHint(TUTORIAL_HINT[this.room.tutorial] || this.room.tutorial.toUpperCase(), 5);
    const region = this.region;
    if (region && this.lastRegion !== region.id) {
      this.lastRegion = region.id;
      this.feel.bannerText(region.name.toUpperCase(), `STAGE ${region.order}`);
    }
    if (def.kind === 'hub') this.showHint('THE HUB · FORGE, ALTAR AND GALLERY AWAIT', 4);

    this.spawnRoomEncounters();
    const objective = this.objective();
    if (objective) this.toast(objective, 2.5);
    return true;
  }

  // One line that says what this room wants from the player.
  objective() {
    if (this.boss && !this.boss.defeated) return 'OBJECTIVE · DEFEAT ' + this.boss.def.name.toUpperCase();
    const locked = this.activeEncounters.find((rec) => !rec.cleared && rec.enc.lock);
    if (locked) return 'OBJECTIVE · CLEAR THE ROOM';
    if (this.roomId === 'shrine_hub') return 'OBJECTIVE · CHOOSE A GATE';
    return null;
  }

  spawnAtCheckpoint(layer = 'living') {
    const cp = this.room.checkpoint;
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
    for (const enc of this.room.encounters || []) {
      const key = this.roomId + ':' + enc.id;
      if (this.progress.flags['clear:' + key]) continue;
      if (enc.trigger && enc.trigger !== 'enter' && enc.trigger !== 'zone') continue;
      this.activateEncounter(enc, key);
    }
    this.spawnRoomMiniBoss();
  }

  spawnRoomMiniBoss() {
    const id = this.room.boss;
    if (!id || !isMiniBoss(id)) return;
    if (this.progress.miniBossesDefeated.includes(id)) return;
    const key = this.roomId + ':miniboss:' + id;
    if (this.progress.flags['clear:' + key]) return;
    const rec = { key, enc: { id: 'miniboss', lock: true, boss: id, reward: null }, enemies: [], boss: null, cleared: false, reward: null };
    this.activeEncounters.push(rec);
    this.arena = createArena(id, this.layer);
    const boss = createBoss(id, this.world, {
      arena: this.arena,
      x: toUnit(Math.floor(this.room.w / 2)),
      y: toUnit(Math.max(2, Math.floor(this.room.h / 2) - 2)),
    });
    if (boss) {
      this.boss = boss;
      this.encounter.spawnBoss(boss);
      rec.boss = boss;
      this.feel.bannerText(boss.def.name.toUpperCase(), 'A KEEPER OF THE WAY');
      audio.setMusicState('boss');
    }
  }

  activateEncounter(enc, key) {
    const rec = { key, enc, enemies: [], boss: null, cleared: false, reward: enc.reward || null, director: null, plan: null };
    this.activeEncounters.push(rec);

    if (enc.dialogue && !this.progress.flags['seen:' + enc.dialogue]) {
      this.startDialogue(enc.dialogue);
      this.progress.flags['seen:' + enc.dialogue] = true;
    }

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
        this.feel.bannerText(boss.def.name.toUpperCase(), 'THE GATE CLOSES');
        audio.setMusicState('boss');
      }
      return;
    }

    const combat = enc.lock || (enc.spawns && enc.spawns.length) || (enc.waves && enc.waves.length);
    if (!combat) {
      // A story beat, not a fight: nothing to seal, nothing to wait for.
      this.clearEncounter(rec);
      return;
    }

    this.combatRooms++;
    const plan = buildWavePlan(enc, { regionId: this.regionId, rng: this.rng, roomIndex: this.combatRooms - 1 });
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
        rec.enemies.push(e);
        return e;
      },
      onWave: (wave, i) => {
        if (i === 0) this.feel.bannerText('THE SEAL CLOSES', `WAVE 1/${plan.waves.length}`);
        else this.feel.bannerText(wave.label, wave.elite ? 'AN ELITE STIRS' : `WAVE ${i + 1}/${plan.waves.length}`);
      },
      onClear: () => this.clearEncounter(rec),
    });
    rec.director = director;
    director.start();
    if (this.combatRooms === 1 && !this.progress.flags['hint:motion']) {
      this.progress.flags['hint:motion'] = true;
      this.showHint('SHIFT DASH · J STRIKE · DASH CANCELS ANYTHING', 6);
    }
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
    const petalGain = 1 + (this.memoryBuild?.effects.petalGain || 0);
    if (reward && reward.petals) {
      const n = Math.round(reward.petals * petalGain);
      this.progress.petals += n;
      this.toast(`+${n} PETALS`);
    }
    if (reward) {
      const rest = { ...reward };
      delete rest.petals;
      if (Object.keys(rest).length) grant(this.progress, rest);
    }
    // Every room pays. An elite or a boss also pays a memory.
    if (rec.plan && rec.plan.waves && rec.plan.waves.some((w) => w.elite)) {
      this.offerDraft('elite', 'draft:enc:' + rec.key);
    }
    this.saveProgress();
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
    if (this.progress.bossesDefeated.includes(bossId)) return;
    const res = defeatBoss(this.progress, bossId);
    if (isMiniBoss(bossId)) defeatMiniBoss(this.progress, bossId);
    for (const rec of this.activeEncounters) {
      if (rec.boss && this.normalizeBossId(rec.boss.def.id) === bossId) this.clearEncounter(rec);
    }
    this.progress.flags[`defeated:${bossId}`] = true;
    this.saveProgress();
    this.toast((res && res.drops) ? `${bossId.replace(/_/g, ' ').toUpperCase()} FALLS` : 'STAGE CLEAR');
    audio.setMusicState('explore');
    this.offerDraft('boss', 'draft:boss:' + bossId);
  }

  canTakeExit(ex) {
    if (!ex || !ex.requires) return true;
    const req = ex.requires;
    if (req.startsWith('defeat:')) return this.progress.bossesDefeated.includes(req.slice(7));
    return Boolean(this.progress.flags[req]);
  }

  checkExit() {
    if (isTransitioning(this.transition)) return;
    const tx = this.tileX();
    const ty = this.tileY();
    const ex = this.room.exitAt(tx, ty);
    if (!ex) return;
    const dir = Object.entries(this.room.exits).find(([, e]) => e === ex)?.[0] || null;
    const sealed = this.exitSeal(ex, dir);
    if (sealed) {
      if (this.sealedT <= 0) {
        this.toast(sealed, 2.5);
        this.sealedT = 2.5;
        audio.sfx('ui_cancel');
      }
      return;
    }
    audio.sfx('door_open');
    startTransition(this.transition, { roomId: ex.to, dir, at: null, layer: this.layer });
  }

  // Null when the exit is open, otherwise the line that says why it is not.
  exitSeal(ex, dir = null) {
    if (this.exitsLocked) return 'SEALED · CLEAR THE ROOM';
    const req = ex?.requires || (dir ? this.storyGate(dir) : null);
    if (!req || this.canTakeExit({ requires: req })) return null;
    return this.sealReason(req);
  }

  sealReason(req) {
    if (!req) return 'THE WAY IS SEALED';
    if (req.startsWith('defeat:')) {
      const id = req.slice(7);
      const name = BOSSES[id]?.name || MINI_BOSSES[id]?.name || id.replace(/_/g, ' ');
      return 'SEALED · DEFEAT ' + String(name).toUpperCase();
    }
    return 'SEALED · THE STORY IS NOT DONE HERE';
  }

  // Story order on the hub's four doors: a later stage opens only after the
  // boss that came before it has fallen. Backtracking is always allowed.
  storyGate(dir) {
    if (this.roomId !== 'shrine_hub') return null;
    const beaten = (id) => this.progress.bossesDefeated.includes(id);
    if (dir === 'east' && !beaten('bell_widow')) return 'defeat:bell_widow';
    if (dir === 'south' && !beaten('ink_crane')) return 'defeat:ink_crane';
    return null;
  }

  checkCheckpoint() {
    if (!this.room.checkpoint) return;
    const cp = this.room.checkpointAt(this.tileX(), this.tileY());
    if (cp) {
      const key = this.roomId + ':' + cp.id;
      if (this.cpPrev !== key) {
        this.cpPrev = key;
        setCheckpoint(this.progress, this.roomId, cp.id);
        this.player.hp = this.player.maxHp;
        this.player.luster = this.player.maxLuster;
        this.feel.bannerText('CHECKPOINT', 'PROGRESS KEPT');
        audio.sfx('checkpoint');
        this.saveProgress();
        // A checkpoint is where the build grows: 1 of 3, once per shrine.
        this.offerDraft('checkpoint', 'draft:cp:' + this.roomId + ':' + cp.id);
      }
    } else {
      this.cpPrev = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Memories: draft, capstones, re-spec
  // ---------------------------------------------------------------------------

  offerDraft(source, key = null) {
    if (this.draft) return false;
    if (key && this.progress.flags[key]) return false;
    const choices = draftChoices(this.draftRng, this.memoryBuild.ids, 3);
    if (!choices.length) {
      this.toast('EVERY MEMORY IS ALREADY YOURS');
      return false;
    }
    this.draft = { mode: 'draft', source, key, choices, cursor: 0, t: 0 };
    this.feel.bannerText('A MEMORY SURFACES', 'CHOOSE ONE');
    audio.sfx('checkpoint');
    return true;
  }

  applyMemory(id) {
    if (!this.memoryBuild.add(id)) return false;
    this.progress.buildMemories = [...this.memoryBuild.ids];
    this.memoryBuild.applyTo({ combo: this.combo, player: this.player });
    this.syncDerivedStats();
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 4);
    const m = MEMORY_BY_ID[id];
    this.toast('MEMORY · ' + String(m?.name || id).toUpperCase(), 2.5);
    for (const tag of this.memoryBuild.capstones) {
      const key = 'capstone:' + tag;
      if (this.progress.flags[key]) continue;
      this.progress.flags[key] = true;
      this.feel.bannerText('CAPSTONE · ' + MEMORY_CAPSTONES[tag].name.toUpperCase(), MEMORY_TAGS[tag].name + ' ×3');
      audio.sfx('boss-phase');
    }
    this.saveProgress();
    return true;
  }

  openRespec() {
    if (this.draft) return false;
    if (!this.memoryBuild.ids.length) {
      this.toast('NO MEMORIES TO RE-SPEC');
      return false;
    }
    this.draft = { mode: 'respec', cursor: 0, t: 0, list: [...this.memoryBuild.ids] };
    audio.sfx('ui_open');
    return true;
  }

  updateDraft(dt) {
    const d = this.draft;
    if (!d) return;
    d.t += dt;
    const n = d.mode === 'draft' ? d.choices.length : d.list.length;
    if (!n) return;
    if (this.input.tap('left') || this.input.tap('up')) {
      d.cursor = (d.cursor + n - 1) % n;
      audio.sfx('ui_move');
    }
    if (this.input.tap('right') || this.input.tap('down')) {
      d.cursor = (d.cursor + 1) % n;
      audio.sfx('ui_move');
    }
    if (d.mode === 'respec' && this.input.tap('pause')) {
      this.draft = null;
      audio.sfx('ui_close');
      return;
    }
    if (!(this.input.tap('light') || this.input.tap('confirm'))) return;
    if (d.mode === 'draft') {
      const m = d.choices[d.cursor];
      if (d.key) this.progress.flags[d.key] = true;
      this.draft = null;
      this.applyMemory(m.id);
      audio.sfx('ui_confirm');
      return;
    }
    // Re-spec: pay petals, lose one memory, then draft its replacement.
    const id = d.list[d.cursor];
    if (this.progress.petals < this.respecCost) {
      this.toast(`NEED ${this.respecCost} PETALS`);
      audio.sfx('ui_cancel');
      return;
    }
    this.progress.petals -= this.respecCost;
    this.memoryBuild.remove(id);
    this.progress.buildMemories = [...this.memoryBuild.ids];
    this.memoryBuild.applyTo({ combo: this.combo, player: this.player });
    this.syncDerivedStats();
    this.saveProgress();
    this.draft = null;
    audio.sfx('ui_confirm');
    this.offerDraft('respec', null);
  }

  // Hub props are services: stand by one and press Enter.
  checkHubServices() {
    this.nearService = null;
    if (this.roomId !== 'shrine_hub') return;
    const px = this.player.x / U;
    const py = this.player.y / U;
    for (const prop of this.room.layer(this.layer).props) {
      if (prop.kind !== 'forge' && prop.kind !== 'altar' && prop.kind !== 'gallery') continue;
      if (Math.hypot(prop.at[0] + 0.5 - px, prop.at[1] + 0.5 - py) > 1.7) continue;
      this.nearService = prop.kind;
      break;
    }
    if (this.nearService && this.input.tap('confirm')) {
      const screen = this.nearService === 'forge' ? 'charms' : this.nearService === 'altar' ? 'talismans' : 'map';
      this.openMenu(screen);
    }
    // The altar also keeps the memory ledger: re-spec a build for petals.
    if (this.nearService === 'altar' && this.input.tap('cast3')) {
      this.openRespec();
    }
  }

  checkSecrets() {
    const tx = this.tileX();
    const ty = this.tileY();
    if (this.room.groundAt(tx, ty, this.layer) !== 's') return;
    const key = `${this.roomId}:${tx}:${ty}`;
    if (this.progress.flags['secret:' + key]) return;
    this.progress.flags['secret:' + key] = true;
    const meta = (this.room.secrets || []).find((s) => s.at[0] === tx && s.at[1] === ty);
    const id = meta?.id || key;
    const res = findSecret(this.progress, id);
    audio.sfx('mirror_shard');
    this.toast(res.reward ? 'SECRET FOUND · ' + id.replace(/_/g, ' ').toUpperCase() : 'A HIDDEN THING');
    this.saveProgress();
  }

  // -------------------------------------------------------------------------
  // Dialogue
  // -------------------------------------------------------------------------

  startDialogue(id) {
    const tree = DIALOGUE[id];
    if (!tree) return false;
    this.dialogue = { id, tree, nodeId: tree.start, node: null, t: 0, choice: 0 };
    this.enterDialogueNode(tree.start);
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
    if (node.set) for (const flag of node.set) this.progress.flags[flag] = true;
    if (node.grant) grant(this.progress, node.grant);
  }

  advanceDialogue() {
    const d = this.dialogue;
    if (!d) return;
    const node = d.node;
    if (node.choices && node.choices.length) {
      const choice = node.choices[d.choice];
      if (choice) {
        if (choice.set) for (const flag of choice.set) this.progress.flags[flag] = true;
        if (choice.grant) grant(this.progress, choice.grant);
        if (choice.next) { this.enterDialogueNode(choice.next); return; }
      }
      this.endDialogue();
      return;
    }
    if (node.next) this.enterDialogueNode(node.next);
    else this.endDialogue();
  }

  endDialogue() {
    this.dialogue = null;
    this.saveProgress();
  }

  updateDialogue(dt) {
    const d = this.dialogue;
    if (!d) return;
    d.t += dt;
    if (this.input.tap('light') || this.input.tap('confirm')) {
      audio.sfx('ui_confirm');
      this.advanceDialogue();
    } else if (d.node && d.node.choices && d.node.choices.length) {
      if (this.input.tap('up')) { d.choice = (d.choice + d.node.choices.length - 1) % d.node.choices.length; audio.sfx('ui_move'); }
      if (this.input.tap('down')) { d.choice = (d.choice + 1) % d.node.choices.length; audio.sfx('ui_move'); }
    }
  }

  // -------------------------------------------------------------------------
  // Menus
  // -------------------------------------------------------------------------

  openMenu(screen = 'pause') {
    this.menu = createMenuController({
      gameState: this.menuGameState(),
      settingsStore: this.settingsStore,
      onEvent: (event, payload) => this.onMenuEvent(event, payload),
    });
    this.menu.open(screen);
    this.menuOpen = true;
    audio.sfx('ui_open');
  }

  closeMenu() {
    this.menuOpen = false;
    audio.sfx('ui_close');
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
    else if (event === 'equip') {
      const res = equipCharm(this.progress, payload.slot, payload.charmId);
      if (res.ok) { this.toast('CHARM SET'); this.menu.invalidate(); this.syncDerivedStats(); }
    } else if (event === 'assign') {
      const res = equipTalisman(this.progress, payload.slot, payload.talismanId);
      if (res.ok) { this.toast('TALISMAN SET'); this.menu.invalidate(); }
    } else if (event === 'travel') {
      const roomId = payload;
      if (this.visited.has(roomId)) {
        this.closeMenu();
        this.enterRoom(roomId, { at: null, fromCheckpoint: true, snap: true });
        this.toast('RETURNED TO ' + (ROOMS[roomId]?.name || roomId).toUpperCase());
      } else {
        this.toast('THAT ROAD IS NOT REMEMBERED YET');
      }
    }
  }

  // -------------------------------------------------------------------------
  // Play update
  // -------------------------------------------------------------------------

  update(dt) {
    this.inputClock = this.loop.state.clock;
    if (this.toastT > 0) this.toastT = Math.max(0, this.toastT - dt);
    if (this.hintT > 0) this.hintT = Math.max(0, this.hintT - dt);
    if (this.sealedT > 0) this.sealedT = Math.max(0, this.sealedT - dt);

    if (this.scene === 'title') {
      this.updateTitle(dt);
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

    // Luster is earned in combat, but two moments must never dead-end on it:
    // a boss phase that demands a flip, and traversal outside a fight. Outside
    // combat it trickles back to one flip's worth (never toward the ultimate);
    // a required boss flip always lends the light.
    if (this.boss && this.boss.awaitingFlip) {
      if (this.player.luster < FLIP_COST) {
        this.player.luster = FLIP_COST;
        if (!this._lentLight) { this._lentLight = true; this.toast('THE MIRROR LENDS YOU LIGHT', 2.5); }
      }
    } else {
      this._lentLight = false;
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

    // The Bloom's petal stream: pooled, seeded, and only while S is held.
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
    this.keepPlayerUnstuck();
    this.checkBreakableWalls();
    this.updateEncounters(dt);
    this.checkExit();
    this.checkHubServices();
    this.checkCheckpoint();
    this.checkSecrets();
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
    this.camera.update(
      dt,
      (p.x - p.y) * 0.5, (p.x + p.y) * 0.25,
      (p.vx - p.vy) * 0.5, (p.vx + p.vy) * 0.25,
      threatX, threatY,
    );
  }

  // Striking a cracked ("breakable") wall opens it. The wall is a real wall
  // until the blow lands: one swing, then the secret room is walkable.
  checkBreakableWalls() {
    const p = this.player;
    if (p.state !== 'attack' || !this.room) return;
    const A = FRAME_DATA[p.attackName];
    if (!A) return;
    const s0 = A.startup / 60;
    const a1 = (A.startup + A.active) / 60;
    if (p.t < s0 || p.t > a1) return;
    const tx = Math.floor((p.x + p.dirX * 22) / U);
    const ty = Math.floor((p.y + p.dirY * 22) / U);
    if (this.room.wallKindAt(tx, ty, this.layer) !== 'breakable') return;
    if (!this.room.breakWall(tx, ty)) return;
    audio.sfx('hit_armor');
    this.feel.request({ shake: 6, hitstop: 0.04 });
    this.spawnVfxAt('hit', (tx + 0.5) * U, (ty + 0.5) * U, 8);
    this.toast('THE CRACKED WALL GIVES WAY', 2);
    this.saveProgress();
  }

  // Knockback and body separation move bodies without collision, so a hit can
  // shove the player into a wall or the koi pool. If that happens, walk them
  // back to the nearest standing tile instead of leaving them trapped.
  keepPlayerUnstuck() {
    const p = this.player;
    if (!this.room || p.dead) return;
    const r = p.radius / U;
    const spot = { x: p.x / U, y: p.y / U };
    if (canStand(this.room, this.layer, spot.x, spot.y, r)) return;
    const RING = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    for (let ring = 1; ring <= 24; ring++) {
      const d = ring * 0.25;
      for (const [ox, oy] of RING) {
        const x = spot.x + ox * d;
        const y = spot.y + oy * d;
        if (!canStand(this.room, this.layer, x, y, r)) continue;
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
    this.toast(layer === 'reflection' ? 'UTSUSHIMI' : 'UTSUTSU', 1.2);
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
        this.toast('NO ROOM TO FLIP');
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

  respawn() {
    const info = onDeath(this.progress);
    const cp = this.progress.checkpoint;
    this.enterRoom(cp.room, { at: null, fromCheckpoint: true, snap: true });
    this.toast(info.line || 'THE SHRINE KEEPS EVERYTHING', 3);
    this.player.hp = this.player.maxHp;
    this.player.luster = Math.max(this.player.luster, this.player.maxLuster * 0.5);
    this.player.state = 'idle';
    this.player.dead = false;
    this.player.inv = 1.2;
    this.saveProgress();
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
      r.camera.x = 0;
      r.camera.y = 0;
      r.begin();
      const slots = this.titleSlots || (this.titleSlots = this.saveStore.listAll());
      drawTitleScreen(r.hudCtx, this.titleState, {
        slots,
        latest: this.titleLatest || (this.titleLatest = this.saveStore.latest()),
        reducedMotion: this.reducedMotion(),
      });
      if (this.menuOpen) this.menu.draw(r.hudCtx);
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
    r.endingSky = this.roomId === 'shrine_hub'
      ? (this.progress.flags.ending_restore ? 'restore' : this.progress.flags.ending_reflection ? 'reflection' : null)
      : null;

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

    this.drawHudLayer(r.hudCtx);
    r.end();
    if (bloom) {
      // A warm wash over the whole frame: the screen is blushing.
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

  drawHudLayer(c) {
    const p = this.player;
    const settings = this.settingsStore.get();
    drawHud(c, this.hudState(), { palette: UI_PAL });
    this.drawWorldText(c);
    this.drawBanner(c);
    this.drawToast(c);
    this.drawHint(c);
    this.drawWayfinding(c);
    this.drawFormHud(c);
    this.drawMemoryHud(c);
    if (this.combo.bloomActive) this.drawBloomHud(c);
    if (this.player.state === 'execute') this.drawExecution(c);
    if (this.dialogue) this.drawDialogue(c);
    if (this.draft) this.drawDraft(c);
    if (this.menuOpen) this.menu.draw(c);
  }

  // Every door in the room gets a marker with its destination, and a reason
  // when it is sealed. This is the map: the exits are the only edges.
  // Every exit keeps its gate diamond, but only the nearest door within three
  // tiles gets a name (fading with distance) and at most one short reason.
  // A sealed door shows a lock glyph; the shared "clear the room" line lives
  // in the objective toast instead of being repeated under every marker.
  drawWayfinding(c) {
    if (!this.room || this.menuOpen || this.dialogue) return;
    const view = this.view();
    const p = this.player;
    const NEAR_FULL = 3 * U;
    const NEAR_MAX = 4.5 * U;

    let nearest = null;
    let nearestSealed = null;
    let nearestScreen = null;
    let nearestDist = Infinity;

    for (const [dir, ex] of Object.entries(this.room.exits)) {
      const wx = (ex.at[0] + 0.5) * U;
      const wy = (ex.at[1] + 0.5) * U;
      const s = view.toScreen(wx, wy, 0);
      const onScreen = s.x >= -8 && s.x <= VIEW_W + 8 && s.y >= -8 && s.y <= VIEW_H + 8;
      const sealed = this.exitSeal(ex, dir);
      if (onScreen) this.drawGateMarker(c, Math.round(s.x), Math.round(s.y), Boolean(sealed));
      const d = Math.hypot(wx - p.x, wy - p.y);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = ex;
        nearestSealed = sealed;
        nearestScreen = onScreen ? s : null;
      }
    }

    if (!nearest || !nearestScreen || nearestDist > NEAR_MAX) return;

    // Full strength inside three tiles, fading out to nothing by 4.5.
    const fade = nearestDist <= NEAR_FULL
      ? 1
      : 1 - (nearestDist - NEAR_FULL) / (NEAR_MAX - NEAR_FULL);
    const x = Math.round(nearestScreen.x);
    const y = Math.round(nearestScreen.y);
    const name = String(ROOMS[nearest.to]?.name || nearest.to).toUpperCase();
    const lock = Boolean(nearestSealed);
    const glyph = lock ? 8 : 0;
    const tw = themeWidth(name, 1) + glyph;
    // Labels sit inward from the door, toward the room: the HUD owns the
    // screen edges, so a label there would collide with it.
    const ix = VIEW_W / 2 - x;
    const iy = VIEW_H / 2 - y;
    const il = Math.hypot(ix, iy) || 1;
    const anchorX = x + Math.round((ix / il) * 24);
    const anchorY = y + Math.round((iy / il) * 18);
    const lx = Math.max(4, Math.min(VIEW_W - tw - 4, anchorX - Math.floor(tw / 2)));
    const ly = Math.max(16, Math.min(VIEW_H - 12, anchorY));

    c.globalAlpha = fade;
    c.fillStyle = 'rgba(11,10,18,0.72)';
    c.fillRect(lx - 2, ly - 1, tw + 4, 9);
    let tx = lx;
    if (lock) {
      this.drawLockGlyph(c, tx, ly);
      tx += glyph;
    }
    themeText(c, name, tx, ly, lock ? UI_PAL.moon1 : UI_PAL.moon3, 1);

    // One reason at most, and never the shared combat lock (the toast says it).
    const reason = lock && !this.exitsLocked ? String(nearestSealed).replace(/^SEALED\s*·\s*/, '') : null;
    if (reason) {
      const rw = themeWidth(reason, 1);
      const rx = Math.max(4, Math.min(VIEW_W - rw - 4, lx + Math.floor(tw / 2) - Math.floor(rw / 2)));
      const ry = Math.max(15, Math.min(VIEW_H - 11, ly + 9));
      c.fillStyle = 'rgba(11,10,18,0.72)';
      c.fillRect(rx - 2, ry - 1, rw + 4, 9);
      themeText(c, reason, rx, ry, UI_PAL.verm3, 1);
    }
    c.globalAlpha = 1;
  }

  // The small 2:1 gate diamond on the floor, dark-backed so it reads anywhere.
  drawGateMarker(c, x, y, sealed) {
    c.fillStyle = 'rgba(11,10,18,0.6)';
    c.fillRect(x - 6, y - 3, 13, 8);
    c.fillStyle = sealed ? UI_PAL.verm2 : UI_PAL.gold2;
    c.fillRect(x - 1, y - 3, 3, 1);
    c.fillRect(x - 3, y - 2, 7, 1);
    c.fillRect(x - 5, y - 1, 11, 1);
    c.fillRect(x - 5, y, 11, 1);
    c.fillRect(x - 3, y + 1, 7, 1);
    c.fillRect(x - 1, y + 2, 3, 1);
    c.fillStyle = sealed ? UI_PAL.ink0 : UI_PAL.moon3;
    c.fillRect(x, y - 1, 1, 2);
    if (sealed) {
      c.fillStyle = UI_PAL.verm2;
      c.fillRect(x - 2, y, 5, 1);
    }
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

  hudState() {
    const p = this.player;
    const boss = this.boss && !this.boss.defeated ? this.boss : null;
    const talismans = [0, 1, 2].map((i) => {
      const id = this.progress.talismanLoadout[i];
      const def = id ? TALISMANS[id] : null;
      const cd = id ? (this.talismans.cooldowns[id] || 0) : 0;
      return {
        mark: { blossom: 'petal', chain: 'chain', ward: 'bell' }[id] || 'petal',
        ready: Boolean(def) && cd <= 0,
        cooldown: def ? Math.min(1, cd / def.cooldown) : 1,
        active: Boolean(this.player.state === 'cast' && this.player.castId === { 0: 'blossom', 1: 'chain', 2: 'ward' }[i]),
      };
    });
    return {
      time: this.feel.time,
      dialogue: Boolean(this.dialogue),
      settings: this.settingsStore.get(),
      player: {
        hp: p.hp, maxHp: p.maxHp, luster: p.luster, maxLuster: p.maxLuster,
        charms: this.progress.equipped, talismans,
      },
      stage: {
        id: this.regionId,
        name: this.room ? this.room.name : stageName(this.roomId),
        checkpointId: this.progress.checkpoint.id,
        checkpointName: checkpointLabel(this.progress.checkpoint.id),
        rank: this.combo.rank,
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
        charms: this.progress.charms.length,
        shards: Object.values(this.progress.shards).reduce((a, b) => a + b, 0),
        petals: this.progress.petals,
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

  drawBanner(c) {
    const b = this.feel.banner;
    if (!b.active) return;
    const w = Math.max(themeWidth(b.word, 2) + 24, 130);
    const h = b.sub ? 32 : 22;
    const y = 58;
    c.fillStyle = 'rgba(11,10,18,0.82)';
    c.fillRect(Math.round(VIEW_W / 2 - w / 2), y - 8, w, h);
    c.fillStyle = UI_PAL.gold1;
    c.fillRect(Math.round(VIEW_W / 2 - w / 2), y - 8, w, 1);
    c.fillRect(Math.round(VIEW_W / 2 - w / 2), y - 8 + h - 1, w, 1);
    themeText(c, b.word, VIEW_W / 2, y - 1, UI_PAL.moon3, 2, 1);
    if (b.sub) themeText(c, b.sub, VIEW_W / 2, y + 14, UI_PAL.gold2, 1, 1);
  }

  drawToast(c) {
    if (this.toastT <= 0 || !this.toastMsg) return;
    const w = themeWidth(this.toastMsg, 1) + 16;
    const x = Math.round(VIEW_W / 2 - w / 2);
    // The boss bar owns the top strip while a boss is alive.
    const y = this.boss && !this.boss.defeated ? 34 : 22;
    c.fillStyle = 'rgba(11,10,18,0.82)';
    c.fillRect(x, y, w, 15);
    c.fillStyle = UI_PAL.gold1;
    c.fillRect(x, y, w, 1);
    c.fillRect(x, y + 14, w, 1);
    themeText(c, this.toastMsg, VIEW_W / 2, y + 5, UI_PAL.gold3, 1, 1);
  }

  drawHint(c) {
    if (this.dialogue) return;
    const text = this.nearService
      ? this.nearService === 'altar'
        ? 'ENTER · TALISMANS   P · MEMORY LEDGER'
        : `ENTER · ${this.nearService.toUpperCase()}`
      : this.hintT > 0 ? this.hint : '';
    if (!text) return;
    const w = themeWidth(text, 1) + 12;
    const x = Math.round(VIEW_W / 2 - w / 2);
    c.fillStyle = 'rgba(11,10,18,0.7)';
    c.fillRect(x, VIEW_H - 46, w, 13);
    themeText(c, text, VIEW_W / 2, VIEW_H - 43, UI_PAL.moon2, 1, 1);
  }

  // The stance chip: which form is in hand, and the mirror-cancel window.
  drawFormHud(c) {
    const form = this.player.formDef;
    if (form.id !== this._formId) {
      this._formId = form.id;
      this._formAt = this.feel.time;
    }
    const inCombat = Boolean(this.boss) || this.combo.combo > 0 || (this.combo.rank && this.combo.rank !== 'D');
    if (!inCombat && this.feel.time - (this._formAt ?? 0) > 3) return;
    const col = form.id === 'ink' ? UI_PAL.moon2 : UI_PAL.sakura1;
    c.fillStyle = 'rgba(11,10,18,0.68)';
    c.fillRect(10, 78, 100, 12);
    c.fillStyle = form.id === 'ink' ? UI_PAL.indigo2 : UI_PAL.verm2;
    c.fillRect(12, 80, 8, 8);
    c.fillStyle = col;
    if (form.id === 'ink') {
      for (let i = 0; i < 4; i++) c.fillRect(13 + i * 2, 81 + (i % 2), 1, 1);
    } else {
      c.fillRect(15, 80, 1, 7);
      c.fillRect(14, 80, 3, 1);
    }
    themeText(c, form.name.toUpperCase(), 23, 81, col, 1);
    if (this.player.mirrorWindow > 0) {
      const k = Math.min(1, this.player.mirrorWindow / (20 / 60));
      c.fillStyle = UI_PAL.gold2;
      c.fillRect(10, 92, Math.round(100 * k), 2);
      themeText(c, 'MIRROR CANCEL', 12, 96, UI_PAL.gold2, 1);
    }
  }

  // The build at a glance: per-tag counts, a gold notch when the capstone is in.
  drawMemoryHud(c) {
    const b = this.memoryBuild;
    if (!b) return;
    const inCombat = Boolean(this.boss) || this.combo.combo > 0 || (this.combo.rank && this.combo.rank !== 'D');
    if (!inCombat) return;
    let x = 118;
    for (const tag of MEMORY_TAG_ORDER) {
      const t = MEMORY_TAGS[tag];
      const n = b.tagCount(tag);
      const cap = b.capstone(tag);
      c.fillStyle = 'rgba(11,10,18,0.6)';
      c.fillRect(x - 2, 77, 22, 11);
      c.fillStyle = n > 0 ? t.col : UI_PAL.moon0;
      c.fillRect(x, 79, 5, 5);
      themeText(c, String(n), x + 7, 79, cap ? UI_PAL.gold3 : n > 0 ? UI_PAL.moon2 : UI_PAL.moon0, 1);
      if (cap) {
        c.fillStyle = UI_PAL.gold2;
        c.fillRect(x + 7, 85, 3, 1);
      }
      x += 24;
    }
  }

  drawBloomHud(c) {
    const k = this.combo.bloomK;
    const x = 402;
    const y = 214;
    c.fillStyle = 'rgba(11,10,18,0.82)';
    c.fillRect(x - 4, y - 2, 72, 20);
    c.fillStyle = UI_PAL.sakura1;
    c.fillRect(x - 4, y - 2, 72, 1);
    themeText(c, 'BLOOM', x + 2, y + 2, UI_PAL.sakura2, 1);
    c.fillStyle = UI_PAL.ink2;
    c.fillRect(x + 2, y + 10, 60, 3);
    c.fillStyle = UI_PAL.sakura1;
    c.fillRect(x + 2, y + 10, Math.round(60 * k), 3);
    c.fillStyle = UI_PAL.gold3;
    c.fillRect(x + 2, y + 10, Math.round(60 * k), 1);
  }

  // Four-frame execution cut: two-tone ink/paper, tapered speed lines, a seal.
  drawExecution(c) {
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
    // Vermilion seal with a brush mark.
    c.fillStyle = '#b8332f';
    c.fillRect(26, 30, 22, 22);
    c.fillStyle = '#f2c14e';
    c.fillRect(30, 34, 14, 2);
    c.fillRect(30, 40, 2, 10);
    c.fillRect(38, 36, 2, 12);
    // Hina's silhouette, blade out.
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
    themeText(c, 'EXECUTION', 22, VIEW_H - 36, fg, 2);
  }

  drawDraft(c) {
    const d = this.draft;
    c.fillStyle = 'rgba(11,10,18,0.9)';
    c.fillRect(0, 0, VIEW_W, VIEW_H);
    if (d.mode === 'draft') {
      themeText(c, 'A MEMORY SURFACES', VIEW_W / 2, 20, UI_PAL.moon3, 2, 1);
      themeText(c, 'BUILDS PERSIST · DEATH KEEPS THEM', VIEW_W / 2, 38, UI_PAL.gold2, 1, 1);
      const cw = 128;
      const ch = 132;
      const gap = 12;
      const x0 = Math.round((VIEW_W - (cw * 3 + gap * 2)) / 2);
      for (let i = 0; i < d.choices.length; i++) {
        const m = d.choices[i];
        const tag = MEMORY_TAGS[m.tag];
        const x = x0 + i * (cw + gap);
        const y = 58;
        const on = i === d.cursor;
        c.fillStyle = 'rgba(27,21,38,0.96)';
        c.fillRect(x, y, cw, ch);
        c.fillStyle = on ? UI_PAL.gold2 : UI_PAL.gold1;
        c.fillRect(x, y, cw, 1);
        c.fillRect(x, y + ch - 1, cw, 1);
        c.fillRect(x, y, 1, ch);
        c.fillRect(x + cw - 1, y, 1, ch);
        c.fillStyle = tag.col;
        c.fillRect(x + 6, y + 7, 8, 8);
        themeText(c, tag.name.toUpperCase(), x + 18, y + 8, tag.col, 1);
        themeText(c, m.name.toUpperCase(), x + 6, y + 24, on ? UI_PAL.moon3 : UI_PAL.moon2, 1);
        let line = '';
        let ly = y + 40;
        for (const word of String(m.text).split(' ')) {
          const test = line ? line + ' ' + word : word;
          if (themeWidth(test, 1) > cw - 12 && line) {
            themeText(c, line, x + 6, ly, UI_PAL.moon1, 1);
            ly += 10;
            line = word;
          } else line = test;
        }
        if (line) themeText(c, line, x + 6, ly, UI_PAL.moon1, 1);
        const have = this.memoryBuild.tagCount(m.tag);
        for (let p = 0; p < CAPSTONE_AT; p++) {
          c.fillStyle = p < have ? tag.col : UI_PAL.ink2;
          c.fillRect(x + 6 + p * 8, y + ch - 20, 5, 5);
        }
        themeText(c, have >= CAPSTONE_AT ? 'CAPSTONE OPEN' : `${have}/${CAPSTONE_AT}`, x + 32, y + ch - 20, have >= CAPSTONE_AT ? UI_PAL.gold3 : UI_PAL.moon0, 1);
        if (on) {
          c.fillStyle = UI_PAL.verm2;
          c.fillRect(x + cw / 2 - 3, y + ch + 4, 6, 3);
        }
      }
      themeText(c, 'ARROWS CHOOSE · J OR ENTER TAKES', VIEW_W / 2, VIEW_H - 22, UI_PAL.moon1, 1, 1);
    } else {
      themeText(c, 'MEMORY LEDGER', VIEW_W / 2, 16, UI_PAL.moon3, 2, 1);
      themeText(c, `RE-SPEC COSTS ${this.respecCost} PETALS · YOU HAVE ${this.progress.petals}`, VIEW_W / 2, 34, UI_PAL.gold2, 1, 1);
      const list = d.list;
      const x = 96;
      const y = 50;
      const w = 288;
      const rowH = 13;
      const visible = 13;
      const start = Math.max(0, Math.min(Math.max(0, list.length - visible), d.cursor - Math.floor(visible / 2)));
      for (let i = 0; i < Math.min(visible, list.length); i++) {
        const idx = start + i;
        const m = MEMORY_BY_ID[list[idx]];
        if (!m) continue;
        const on = idx === d.cursor;
        const tag = MEMORY_TAGS[m.tag];
        c.fillStyle = on ? 'rgba(184,51,47,0.35)' : 'rgba(27,21,38,0.8)';
        c.fillRect(x, y + i * rowH, w, rowH - 2);
        c.fillStyle = tag.col;
        c.fillRect(x + 3, y + i * rowH + 3, 5, 5);
        themeText(c, m.name.toUpperCase(), x + 12, y + i * rowH + 3, on ? UI_PAL.moon3 : UI_PAL.moon2, 1);
        themeText(c, tag.name.toUpperCase(), x + w - 48, y + i * rowH + 3, tag.col, 1);
        if (on) {
          c.fillStyle = UI_PAL.gold2;
          c.fillRect(x - 6, y + i * rowH + 3, 3, 5);
        }
      }
      themeText(c, 'J CHOOSES · ESC CLOSES', VIEW_W / 2, VIEW_H - 22, UI_PAL.moon1, 1, 1);
    }
  }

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
      drawArtSprite(c, HINA_PORTRAIT, 0, px + 18, py + 18);
    } else {
      drawMask(c, node.who === 'moon' ? 'sealMoon' : node.who === 'kiku' ? 'fox' : 'mirror', px - 3, py - 3, UI_PAL.moon2, 6);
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

    if (node.choices && node.choices.length) {
      let cy = y + 36;
      for (let i = 0; i < node.choices.length; i++) {
        const on = i === d.choice;
        themeText(c, node.choices[i].text, x + 76, cy, on ? UI_PAL.gold3 : UI_PAL.moon1, 1);
        if (on) {
          c.fillStyle = UI_PAL.verm2;
          c.fillRect(x + 71, cy + 2, 3, 3);
        }
        cy += 10;
      }
    } else if (((d.t * 2) | 0) % 2 === 0) {
      c.fillStyle = UI_PAL.gold2;
      c.fillRect(x + w - 12, y + h - 10, 1, 1);
      c.fillRect(x + w - 11, y + h - 11, 3, 1);
      c.fillRect(x + w - 10, y + h - 10, 1, 1);
    }
  }
}

export function createGame(opts) {
  return new Game(opts);
}
