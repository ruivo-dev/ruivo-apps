// KAGAMI entry: one canvas, one loop, one input system, one game state.
//
// Everything the game is lives in js/integration/game.js; this file only boots
// it, chooses manual vs live clock (?step for deterministic captures) and
// exposes the test hooks the pixel-game standard asks for.

import { createInput } from './core/input.js';
import { createGame } from './integration/game.js';

const params = new URLSearchParams(location.search);
const view = document.getElementById('view');

let loop = null;
const input = createInput({ getClock: () => loop.state.clock });
const game = createGame({ canvas: view, input, params });
loop = game.loop;

if (params.has('step')) {
  loop.setManual(true);
  game.draw(1);
} else {
  game.start();
}

// ---------------------------------------------------------------------------
// Hooks: window.__game (state, input, compose) and window.__step(n).
// ---------------------------------------------------------------------------

window.__game = {
  game,
  input,
  loop,
  get scene() { return game.scene; },
  get room() { return game.room; },
  get roomId() { return game.roomId; },
  get player() { return game.player; },
  get encounter() { return game.encounter; },
  get boss() { return game.boss; },
  get progress() { return game.progress; },
  get titleState() { return game.titleState; },
  get menu() { return game.menu; },
  get layer() { return game.layer; },
  get dialogue() { return game.dialogue; },
  get toast() { return game.toastMsg; },
  get audio() { return game.audioInfo(); },
  get saveStore() { return game.saveStore; },
  press: (action) => input.press(action),
  hold: (action, on = true) => input.hold(action, on),
  release: () => input.releaseAll(),
  enterRoom: (id, opts) => game.enterRoom(id, opts),
  startNewGame: (slot) => game.startNewGame(slot),
  loadSlot: (slot) => game.loadSlot(slot),
  openMenu: (screen) => game.openMenu(screen),
  saveProgress: () => game.saveProgress(),
  layers: { scene: game.r.scene, fx: game.r.fx, light: game.r.light, glow: game.r.glow, hud: game.r.hud },
  resume() { loop.setManual(false); },
};

window.__step = (n = 1) => {
  loop.setManual(true);
  loop.advance(n);
  const g = game;
  const boss = g.boss;
  return {
    t: +g.feel.time.toFixed(3),
    clock: +g.feel.clock.toFixed(3),
    scene: g.scene,
    room: g.roomId,
    layer: g.layer,
    x: +g.player.x.toFixed(2),
    y: +g.player.y.toFixed(2),
    state: g.player.state,
    hp: Math.round(g.player.hp),
    luster: Math.round(g.player.luster),
    enemies: g.encounter.enemies.filter((e) => !e.dead).length,
    boss: boss ? { id: boss.def.id, hp: Math.round(boss.hp), phase: boss.phase, defeated: !!boss.defeated } : null,
    menu: g.menuOpen ? g.menu.state.screen : null,
    dialogue: g.dialogue ? g.dialogue.id : null,
  };
};
