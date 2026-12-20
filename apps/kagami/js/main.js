// KAGAMI shell: boots the isometric engine with the shrine courtyard, a walkable
// player, the Mirror Flip and checkpoint saves.
//
// This file owns the wiring only. Systems live in js/core and js/world:
//   core:   loop, render, input, camera, rng, save, pixel, font, math
//   world:  room, collision, player, mirror, transition, ambient, scene, rooms
//
// Integration hooks for the other workstreams:
//   - WS-2 replaces the shell player with combat/player.js (same events).
//   - WS-3 replaces world/mock-art.js + world/scene.js with js/art/*.
//   - WS-4 replaces world/rooms.js with js/content/rooms data.
//   - WS-5 listens on world.onMusic.
//   - WS-6 draws the real HUD in place of drawHud() here.

import { IsoRenderer } from './core/render.js';
import { createLoop } from './core/loop.js';
import { createInput } from './core/input.js';
import { createCamera } from './core/camera.js';
import { createRng } from './core/rng.js';
import { createSaveSystem, snapshotSave } from './core/save.js';
import { drawText, textWidth } from './core/font.js';
import { PAL, VIEW_W, VIEW_H } from './core/constants.js';
import { fillEllipse } from './core/pixel.js';
import { loadRoom } from './world/room.js';
import { DEMO_ROOMS } from './world/rooms.js';
import { createPlayer, updatePlayer, drawPlayer, screenX, screenY, screenVX, screenVY, PLAYER_EVENT } from './world/player.js';
import { createMirror, updateMirror, drawMirror } from './world/mirror.js';
import { createTransition, startTransition, updateTransition, drawTransition, isTransitioning } from './world/transition.js';
import { createAmbient, updateAmbient, drawAmbient, setAmbientMode } from './world/ambient.js';
import { createSceneArt, drawRoom } from './world/scene.js';

const params = new URLSearchParams(location.search);
const view = document.getElementById('view');

const world = {
  room: null,
  roomId: null,
  player: createPlayer(),
  mirror: createMirror(),
  luster: { value: 100, max: 100 },
  rng: createRng(+(params.get('seed') || 7)),
  camera: createCamera(),
  transition: createTransition({ onBlack: (pending) => enterPending(pending) }),
  ambient: null,
  art: createSceneArt(),
  save: createSaveSystem(),
  checkpoint: null,
  cpPrev: null,
  toast: '',
  toastT: 0,
  paused: false,
  dead: false,
  deathT: 0,
  music: null,
  onMusic: null,     // WS-5 integration hook
  playtime: 0,
  petals: 0,
  items: [],
  flags: {},
};
world.ambient = createAmbient({ rng: world.rng });

const r = new IsoRenderer(view);
const input = createInput({ getClock: () => loop.state.clock });
let loop = null;

// ---------------------------------------------------------------------------
// Room flow
// ---------------------------------------------------------------------------

function enterRoom(id, at = null, layer = 'living', snapCamera = true) {
  world.room = loadRoom(id, DEMO_ROOMS);
  world.roomId = id;
  const p = world.player;
  const pos = at || world.room.spawn.at;
  p.x = pos[0] + 0.5;
  p.y = pos[1] + 0.5;
  p.px = p.x;
  p.py = p.y;
  p.vx = 0;
  p.vy = 0;
  p.dashT = 0;
  p.state = 'idle';

  const m = world.mirror;
  m.layer = layer;
  m.from = layer;
  m.to = layer;
  m.flipping = false;
  m.frames = 0;
  m.cross = 0;
  m.charging = false;
  m.charge = 0;

  setAmbientMode(world.ambient, layer === 'reflection' ? 'motes' : 'petals');

  const b = world.room.bounds();
  world.camera.setBounds(b.minX, b.minY, b.maxX, b.maxY);
  if (snapCamera) world.camera.jump(screenX(p, 1), screenY(p, 1));

  world.cpPrev = null;
  if (world.room.music) setMusic(world.room.music);
}

function setMusic(track) {
  world.music = track;
  if (world.onMusic) world.onMusic(track);
}

function enterPending(pending) {
  if (!pending) return;
  enterRoom(pending.roomId, pending.at, pending.layer || world.mirror.layer, true);
}

// ---------------------------------------------------------------------------
// Save / checkpoint / death
// ---------------------------------------------------------------------------

function saveState() {
  return {
    roomId: world.roomId,
    layer: world.mirror.layer,
    checkpoint: world.checkpoint,
    progress: {
      hp: world.player.hp,
      maxHp: world.player.maxHp,
      luster: world.luster.value,
      maxLuster: world.luster.max,
      petals: world.petals,
      items: world.items,
      flags: world.flags,
    },
    rng: world.rng.snapshot(),
  };
}

function saveCheckpoint() {
  world.save.checkpoint(snapshotSave(saveState()));
}

function saveSlot(slot) {
  return world.save.save(slot, snapshotSave(saveState()));
}

function loadSlot(slot) {
  const data = world.save.load(slot);
  if (!data) return false;
  world.rng.restore(data.rng);
  if (data.checkpoint) world.checkpoint = data.checkpoint;
  const p = data.progress || {};
  world.player.hp = p.hp ?? world.player.maxHp;
  world.luster.value = p.luster ?? world.luster.max;
  world.petals = p.petals ?? 0;
  world.items = p.items || [];
  world.flags = p.flags || {};
  const at = world.checkpoint ? [Math.floor(world.checkpoint.x), Math.floor(world.checkpoint.y)] : null;
  enterRoom(data.roomId || (world.checkpoint && world.checkpoint.roomId) || 'shrine_courtyard', at, data.layer || 'living');
  if (world.checkpoint) { world.player.x = world.checkpoint.x; world.player.y = world.checkpoint.y; }
  world.toast = 'SAVE LOADED';
  world.toastT = 2;
  return true;
}

function checkCheckpoint() {
  const tx = Math.floor(world.player.x);
  const ty = Math.floor(world.player.y);
  const cp = world.room.checkpointAt(tx, ty);
  if (cp && world.cpPrev !== cp.id) {
    world.cpPrev = cp.id;
    world.checkpoint = { id: cp.id, roomId: world.roomId, x: cp.at[0] + 0.5, y: cp.at[1] + 0.5, layer: world.mirror.layer };
    world.luster.value = world.luster.max;
    world.player.hp = world.player.maxHp;
    world.toast = 'CHECKPOINT SAVED';
    world.toastT = 2;
    saveCheckpoint();
  } else if (!cp) {
    world.cpPrev = null;
  }
}

// Continuous progression: death only moves you back to the checkpoint.
// Items, petals, flags and story state are never touched.
function kill() {
  if (world.dead) return false;
  world.dead = true;
  world.deathT = 1.2;
  return true;
}

function respawn() {
  const cp = world.checkpoint;
  if (!cp) return false;
  enterRoom(cp.roomId, [Math.floor(cp.x), Math.floor(cp.y)], cp.layer);
  world.player.x = cp.x;
  world.player.y = cp.y;
  world.player.hp = world.player.maxHp;
  world.luster.value = world.luster.max;
  world.toast = 'RESPAWNED AT CHECKPOINT';
  world.toastT = 2;
  return true;
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------

function onFlip(layer) {
  setAmbientMode(world.ambient, layer === 'reflection' ? 'motes' : 'petals');
  world.toast = layer === 'reflection' ? 'UTSUSHIMI' : 'UTSUTSU';
  world.toastT = 1.2;
}

// Hoisted so the fixed-step update allocates nothing: one context object and
// stable callbacks for the whole session.
const MIRROR_CTX = {
  holding: false,
  luster: world.luster,
  room: null,
  player: world.player,
  addSlowmo: (s) => loop.slowmoFor(s),
  addShake: (n) => world.camera.addShake(n),
  onFlip,
  onRefused: () => { world.toast = 'NO ROOM TO FLIP'; world.toastT = 1.2; },
  rng: world.rng,
};

function update(dt) {
  world.playtime += dt;
  if (world.toastT > 0) world.toastT = Math.max(0, world.toastT - dt);

  if (input.tap('pause')) world.paused = !world.paused;
  if (world.paused) return;

  if (world.dead) {
    world.deathT -= dt;
    if (world.deathT <= 0) {
      world.dead = false;
      respawn();
    }
    return;
  }

  const m = world.mirror;
  MIRROR_CTX.holding = input.down('flip');
  MIRROR_CTX.room = world.room;
  updateMirror(m, dt, MIRROR_CTX);

  const ev = updatePlayer(world.player, dt, input, world.room, m);
  if (ev & PLAYER_EVENT.DASH) world.camera.addShake(1.5);

  // exits
  const tx = Math.floor(world.player.x);
  const ty = Math.floor(world.player.y);
  const ex = world.room.exitAt(tx, ty);
  if (ex && !isTransitioning(world.transition)) {
    startTransition(world.transition, { roomId: ex.to, at: ex.arrive || null, layer: m.layer, music: null });
  }
  updateTransition(world.transition, dt);

  updateAmbient(world.ambient, dt, world.player.x, world.player.y);
  checkCheckpoint();

  world.camera.update(
    dt,
    screenX(world.player, 1), screenY(world.player, 1),
    screenVX(world.player), screenVY(world.player),
  );
}

// ---------------------------------------------------------------------------
// Draw
// ---------------------------------------------------------------------------

function drawCrescent(c, x, y, rad, k, col) {
  c.save();
  c.beginPath();
  c.rect(x - rad, y - rad, Math.max(2, Math.round(rad * 2 * k)), rad * 2);
  c.clip();
  fillEllipse(c, x, y, rad, rad, col);
  c.globalCompositeOperation = 'destination-out';
  fillEllipse(c, x + 2, y - 1, rad - 1.5, rad - 1.5, '#000');
  c.restore();
  c.globalCompositeOperation = 'source-over';
}

function drawHud() {
  const c = r.hudCtx;
  const m = world.mirror;

  // location, top-left
  drawText(c, world.room ? world.room.name.toUpperCase() : '', 8, 6, PAL.moon3, 1);
  drawText(c, m.layer === 'reflection' ? 'REFLECTION' : 'LIVING WORLD', 8, 14, m.layer === 'reflection' ? PAL.jade2 : PAL.sakura1, 1);

  // luster, bottom-left: a crescent that fills from tip to tip
  const k = world.luster.value / world.luster.max;
  drawText(c, 'LUSTER', 10, VIEW_H - 17, PAL.moon2, 1);
  drawCrescent(c, 16, VIEW_H - 8, 5, k, k >= 1 ? PAL.gold3 : PAL.gold2);
  drawText(c, String(Math.round(world.luster.value)).padStart(3, ' '), 24, VIEW_H - 10, PAL.gold3, 1);

  // hints, bottom-right
  const hint = 'WASD MOVE  SHIFT DASH  F HOLD FLIP';
  drawText(c, hint, VIEW_W - textWidth(hint) - 8, VIEW_H - 10, PAL.moon1, 1);

  // flip charge
  if (m.charging) {
    const w = Math.round(40 * Math.min(1, m.charge / m.holdTime));
    c.fillStyle = PAL.ink1;
    c.fillRect(VIEW_W / 2 - 20, VIEW_H - 28, 40, 3);
    c.fillStyle = m.charge >= m.holdTime ? PAL.moon3 : PAL.gold2;
    c.fillRect(VIEW_W / 2 - 20, VIEW_H - 28, w, 3);
  }

  // toast, centre
  if (world.toastT > 0 && world.toast) {
    const w = textWidth(world.toast, 1) + 16;
    c.fillStyle = 'rgba(11,10,18,0.8)';
    c.fillRect(VIEW_W / 2 - w / 2, 40, w, 15);
    c.fillStyle = PAL.gold1;
    c.fillRect(VIEW_W / 2 - w / 2, 40, w, 1);
    c.fillRect(VIEW_W / 2 - w / 2, 54, w, 1);
    drawText(c, world.toast, VIEW_W / 2 - textWidth(world.toast, 1) / 2, 45, PAL.gold3, 1);
  }

  // death
  if (world.dead) {
    c.fillStyle = 'rgba(11,10,18,0.55)';
    c.fillRect(0, 0, VIEW_W, VIEW_H);
    const s = 'FALLEN';
    drawText(c, s, VIEW_W / 2 - textWidth(s, 2) / 2, VIEW_H / 2 - 5, PAL.verm2, 2);
  }

  // pause
  if (world.paused) {
    c.fillStyle = 'rgba(11,10,18,0.66)';
    c.fillRect(0, 0, VIEW_W, VIEW_H);
    drawText(c, 'PAUSED', VIEW_W / 2 - textWidth('PAUSED', 2) / 2, VIEW_H / 2 - 12, PAL.moon3, 2);
    drawText(c, 'ESC TO RESUME', VIEW_W / 2 - textWidth('ESC TO RESUME', 1) / 2, VIEW_H / 2 + 6, PAL.moon1, 1);
  }
}

function draw(alpha) {
  const off = world.camera.offsetFor(loop.state.time);
  r.camera.x = off.x;
  r.camera.y = off.y;
  r.ambient = world.mirror.layer === 'reflection' ? 'rgb(44,52,88)' : 'rgb(74,86,112)';
  r.background = world.mirror.layer === 'reflection' ? PAL.ink0 : PAL.indigo0;
  r.vignetteStrength = 0.5;

  r.begin();
  if (world.room) drawRoom(r, world.room, world.mirror.layer, world.art, loop.state.time);
  drawPlayer(r, world.player, alpha, world.art.player);
  drawMirror(world.mirror, r, world.player);
  drawAmbient(world.ambient, r);
  drawHud();
  r.end();
  drawTransition(world.transition, r);
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

loop = createLoop({ update, draw, autoStart: false });

enterRoom(params.get('room') || 'shrine_courtyard', params.has('x') ? [+params.get('x'), +params.get('y')] : null, params.get('layer') || 'living');
if (params.has('step')) {
  loop.setManual(true);
  draw(1);
} else {
  loop.start();
}

// ---------------------------------------------------------------------------
// Hooks: the same shape the pixel-game standard asks for.
// ---------------------------------------------------------------------------

window.__game = {
  world, r, loop, input,
  art: world.art,
  get room() { return world.room; },
  get player() { return world.player; },
  get mirror() { return world.mirror; },
  get luster() { return world.luster; },
  get save() { return snapshotSave(saveState()); },
  get time() { return loop.state.time; },
  get clock() { return loop.state.clock; },
  press: (k) => input.press(k),
  hold: (k, on = true) => input.hold(k, on),
  release: () => input.releaseAll(),
  layers: { scene: r.scene, fx: r.fx, light: r.light, glow: r.glow, hud: r.hud },
  kill,
  respawn,
  saveSlot,
  loadSlot,
  enterRoom,
  resume() { loop.setManual(false).start(); },
};

window.__step = (n = 1) => {
  loop.setManual(true);
  loop.advance(n);
  return {
    t: +loop.state.time.toFixed(3),
    clock: +loop.state.clock.toFixed(3),
    room: world.roomId,
    layer: world.mirror.layer,
    x: +world.player.x.toFixed(3),
    y: +world.player.y.toFixed(3),
    state: world.player.state,
  };
};
