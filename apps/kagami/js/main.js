// KAGAMI entry: one canvas, one fixed-step loop, one input system.
// ?step boots paused for deterministic captures (window.__game / __step).

import {
  W, H, createInput, createLoop, Audio, loadSettings, writeSettings,
} from './core.js';
import { createGame } from './game.js';
import { drawFrame, refreshArtCaches, buildModel, draftRankEffect, tutorialMessage } from './render.js';
import { SKILLS, MIRROR_UPGRADES, BOSSES, EVENTS } from './content.js';
import { resetSprites } from './sprites.js';
import { registerGeneratedBackground } from './art.js';
import { registerHeroPose, registerThiefPose } from './hina.js';
import { registerYokaiPose } from './enemies-art.js';
import { registerBossPose } from './boss-art.js';

const params = new URLSearchParams(location.search);

// Generated key art (FLUX.1-schnell, pixelised to the 640x360 palette).
// Any missing file simply falls back to the procedural Pen backdrop.
const GENERATED_ART = {
  title: './assets/bg-title.png',
  shrine: './assets/bg-shrine.png',
  shrineBoss: './assets/bg-shrine-boss.png',
  bamboo: './assets/bg-bamboo.png',
  bambooBoss: './assets/bg-bamboo-boss.png',
  sanctum: './assets/bg-sanctum.png',
  sanctumBoss: './assets/bg-sanctum-boss.png',
};
const HERO_ART = {
  base: './assets/hero-base.png',
  run: './assets/hero-run.png',
  runB: './assets/hero-run-b.png',
  windup: './assets/hero-windup.png',
  slash: './assets/hero-slash.png',
  rise: './assets/hero-rise.png',
  cast: './assets/hero-cast.png',
  guard: './assets/hero-guard.png',
  dash: './assets/hero-dash.png',
  hurt: './assets/hero-hurt.png',
  cleave: './assets/hero-cleave.png',
  slam: './assets/hero-slam.png',
  sweep: './assets/hero-sweep.png',
  lunge: './assets/hero-lunge.png',
  followSlam: './assets/hero-follow-slam.png',
  followCleave: './assets/hero-follow-cleave.png',
  followSweep: './assets/hero-follow-sweep.png',
  followLunge: './assets/hero-follow-lunge.png',
};
const YOKAI_ART = {
  chochin: { idle: './assets/mon-chochin-idle.png', strike: './assets/mon-chochin-strike.png' },
  kasa: { idle: './assets/mon-kasa-idle.png', strike: './assets/mon-kasa-strike.png' },
  sumi: { idle: './assets/mon-sumi-idle.png', strike: './assets/mon-sumi-strike.png' },
  koi: { idle: './assets/mon-koi-idle.png', strike: './assets/mon-koi-strike.png' },
  oni: { idle: './assets/mon-oni-idle.png', strike: './assets/mon-oni-strike.png' },
};
const BOSS_ART = {
  bell_widow: { idle: './assets/boss-widow-idle.png', strike: './assets/boss-widow-strike.png', slam: './assets/boss-widow-slam.png' },
  ink_crane: { fly: './assets/boss-crane-fly.png', dive: './assets/boss-crane-dive.png' },
};
const THIEF_ART = {
  base: './assets/thief-base.png',
  slash: './assets/thief-slash.png',
  cast: './assets/thief-cast.png',
  dash: './assets/thief-dash.png',
};
const ART_VERSION = '80';

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const finish = (v) => { if (!done) { done = true; clearTimeout(t); resolve(v); } };
    const t = setTimeout(() => finish(null), 18000);
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = `${src}?v=${ART_VERSION}`;
  });
}

async function loadGeneratedArt() {
  // All-or-nothing pack: never mix generated sprites with the Pen fallback
  // (a partial timeout used to show AI hero + procedural enemies). If any
  // required image fails, return false and keep the coherent Pen set.
  const want = [];
  const jobs = [];
  const add = (kind, id, src, role) => {
    const idx = want.length;
    want.push({ kind, id, role, src, ok: false });
    jobs.push(loadImage(src).then((img) => { want[idx].img = img; want[idx].ok = Boolean(img); }));
  };
  for (const [id, src] of Object.entries(GENERATED_ART)) add('bg', id, src);
  for (const [name, src] of Object.entries(HERO_ART)) add('hero', name, src);
  for (const [name, src] of Object.entries(THIEF_ART)) add('thief', name, src);
  for (const [kind, roles] of Object.entries(YOKAI_ART)) for (const [role, src] of Object.entries(roles)) add('yokai', kind, src, role);
  for (const [group, roles] of Object.entries(BOSS_ART)) for (const [role, src] of Object.entries(roles)) add('boss', group, src, role);
  await Promise.all(jobs);
  // One retry for transient failures before giving up on the pack.
  let missing = want.filter((w) => !w.ok);
  if (missing.length) {
    await new Promise((r) => setTimeout(r, 500));
    await Promise.all(missing.map(async (w) => {
      const img = await loadImage(w.src);
      if (img) { w.img = img; w.ok = true; }
    }));
    missing = want.filter((w) => !w.ok);
  }
  if (missing.length) return false;
  for (const w of want) {
    if (w.kind === 'bg') registerGeneratedBackground(w.id, w.img);
    else if (w.kind === 'hero') registerHeroPose(w.id, w.img);
    else if (w.kind === 'thief') registerThiefPose(w.id, w.img);
    else if (w.kind === 'yokai') registerYokaiPose(w.id, w.role, w.img);
    else if (w.kind === 'boss') registerBossPose(w.id, w.role, w.img);
  }
  return true;
}
// Start with procedural pixel art immediately (no top-level await, no network
// dependency); generated images stream in and swap on menu/hub screens. If
// the pack lands mid-run, keep the current coherent pack until the next
// menu/hub so a fight never hot-swaps art styles.
let game = null;
let pendingArtApply = false;
let artApplied = false;
window.__ART_LOADED = params.has('noart');
window.__ART_PENDING = false;
function safeToSwapArt() {
  return !game || game.scene === 'title' || game.scene === 'hub' || game.scene === 'ending';
}
function tryApplyLoadedArt() {
  if (!pendingArtApply || !safeToSwapArt()) return;
  pendingArtApply = false;
  window.__ART_PENDING = false;
  try { resetSprites(); refreshArtCaches(); artApplied = true; window.__ART_APPLIED = true; } catch (e) { /* keep procedural art */ }
}
function showArtFallback() {
  window.__ART_FAILED = true;
  document.body.classList.add('art-failed');
  const el = document.getElementById('art-fallback');
  if (el) el.classList.add('show');
}
if (!params.has('noart')) {
  const retryBtn = document.getElementById('art-retry');
  if (retryBtn) retryBtn.addEventListener('click', () => location.reload());
  loadGeneratedArt().then((ok) => {
    if (ok) {
      pendingArtApply = true;
      window.__ART_PENDING = true;
      tryApplyLoadedArt();
    } else showArtFallback();
    window.__ART_LOADED = true;
  }).catch(() => { showArtFallback(); window.__ART_LOADED = true; });
}

const canvas = document.getElementById('view');
const ctx = canvas && canvas.getContext('2d');
if (!ctx) throw new Error('Canvas 2D is not available in this browser');
ctx.imageSmoothingEnabled = false;

const input = createInput({ target: window }).attach();
const audio = new Audio();
// Raw user preferences persist; the OS reduced-motion switch is a runtime
// overlay only (never written back, reverts when the OS preference clears).
const rawSettings = loadSettings();
const settings = { ...rawSettings };
const reducedMq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
const osReduced = () => Boolean(reducedMq && reducedMq.matches);
function syncEffectiveSettings() {
  const os = osReduced();
  settings.reduced = Boolean(rawSettings.reduced || os);
  settings.shake = Boolean(rawSettings.shake) && !settings.reduced;
  settings.sound = Boolean(rawSettings.sound);
  settings.osReduced = os;
  settings.osLocked = os;
}
syncEffectiveSettings();
audio.enabled = settings.sound !== false;

function onSettingsChange(s) {
  const os = osReduced();
  // Locked rows (OS reduces enabled) never mutate the stored user prefs.
  if (!os) {
    rawSettings.shake = Boolean(s.shake);
    rawSettings.reduced = Boolean(s.reduced);
  }
  rawSettings.sound = Boolean(s.sound);
  writeSettings(rawSettings);
  syncEffectiveSettings();
  audio.setEnabled(settings.sound);
}
if (reducedMq) {
  const onReduceChange = () => { syncEffectiveSettings(); audio.setEnabled(settings.sound); };
  if (reducedMq.addEventListener) reducedMq.addEventListener('change', onReduceChange);
  else if (reducedMq.addListener) reducedMq.addListener(onReduceChange);
}

game = createGame({ input, audio, settings, onSettingsChange });
tryApplyLoadedArt();

function fitCanvas() {
  // Fill the viewport while preserving 16:9: no crop on narrow windows, no
  // letterbox bars on 1600x900 / 1024x576. Pixel edges stay hard via CSS
  // image-rendering: pixelated.
  const vw = (window.visualViewport && window.visualViewport.width) || window.innerWidth;
  const vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
  const scale = Math.max(0.1, Math.min(vw / W, vh / H));
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
  const portrait = vh > vw;
  document.body.classList.toggle('portrait', portrait);
  const sh = document.getElementById('small-hint');
  if (sh) {
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (coarse) {
      sh.classList.add('coarse');
      if (portrait) sh.style.display = 'none';
      else { sh.textContent = 'KEYBOARD REQUIRED · TOUCH CONTROLS NOT AVAILABLE'; sh.style.display = 'block'; }
    } else {
      sh.classList.remove('coarse');
      if (portrait) { sh.textContent = 'ROTATE WINDOW TO LANDSCAPE FOR READABLE TEXT'; sh.style.display = 'block'; }
      else { sh.textContent = 'SMALL WINDOW · RESIZE TO 960×540+ FOR READABLE TEXT'; sh.style.display = (vw < 960 || vh < 540) ? 'block' : 'none'; }
    }
  }
}
window.addEventListener('resize', fitCanvas);
window.addEventListener('orientationchange', fitCanvas);
fitCanvas();

function unlock() { audio.ensure(); }
input.firstInput(unlock);
window.addEventListener('pointerdown', unlock);

let lastSr = '';
function srClean(t) { return String(t || '').replace(/\.+$/, ''); }
function srBuildSummary(g) {
  const m = buildModel(g);
  const arts = m.arts.filter((a) => !a.empty).map((a) => `${a.name} level ${a.rank}, cooldown ${a.cd.toFixed(2)} seconds, ${srClean(a.desc)}`);
  const pass = m.passives.map((p) => `${p.name} level ${p.rank}: ${srClean(p.desc)}`);
  const parts = [`Weapon ${m.weapon.name}: ${srClean(m.weapon.desc)}.`];
  parts.push(arts.length ? `Arts: ${arts.join('; ')}.` : 'No arts equipped.');
  parts.push(pass.length ? `Passives: ${pass.join('; ')}.` : 'No passives yet.');
  if (m.mirror.length) parts.push(`Mirror upgrades: ${m.mirror.map((u) => `${u.name} level ${u.rank}`).join(', ')}.`);
  if (m.hp) parts.push(`HP ${m.hp.hp} of ${m.hp.max}.`);
  parts.push('Controls: W A S D move, J attack, K heavy, hold K cleave, Q cast, L parry, Space dash, F form, M map. Up and Down select, Enter confirm, Escape resume.');
  return parts.join(' ');
}

function updateSrStatus() {
  const el = document.getElementById('sr-status');
  if (!el) return;
  const g = game;
  document.body.dataset.scene = g.scene + (g.overlay ? '-' + g.overlay : '');
  let txt = '';
  if (g.overlay === 'confirm') {
    const c = g.confirm || { title: 'Confirm', cursor: 0 };
    const choice = (c.cursor || 0) === 1 ? 'Yes, abandon run' : 'No, keep run';
    txt = `Confirm: ${srClean(c.title)}. ${c.sub ? srClean(c.sub) + '. ' : ''}Selected: ${choice}. Left and Right change, Enter confirm, Escape cancel.`;
  } else if (g.overlay === 'settings') {
    const rows = [
      ['Screen Shake', g.settings.shake ? 'on' : 'off'],
      ['Reduced Motion', g.settings.reduced ? 'on' : 'off'],
      ['Sound', g.settings.sound ? 'on' : 'off'],
      ['Back', ''],
    ];
    const sel = rows[g.overlayCursor || 0] || rows[0];
    const lock = g.settings.osReduced ? ' Reduced Motion and Screen Shake are locked by system. ' : ' ';
    txt = `Settings. Selected: ${sel[0]}${sel[1] ? ', ' + sel[1] : ''}. Screen Shake ${rows[0][1]}, Reduced Motion ${rows[1][1]}, Sound ${rows[2][1]}.${lock}Up and Down select, Enter toggle, Escape back.`;
  } else if (g.overlay === 'mirror') {
    const meta = (g.progress && g.progress.meta) || {};
    const u = MIRROR_UPGRADES[g.overlayCursor || 0] || MIRROR_UPGRADES[0];
    const rank = Number(meta[u.id] || 0);
    const maxed = rank >= u.max;
    const price = maxed ? 'maxed' : `costs ${u.costs[rank]} Moon`;
    txt = `Mirror of Night. ${meta.moon || 0} Moon shards. Selected: ${u.name}, level ${rank} of ${u.max}, ${u.desc}, ${price}. Up and Down select, Enter buy, Escape back.`;
  } else if (g.overlay === 'pause') {
    const items = ['Resume', 'Restart fight', 'Settings', 'Quit to title'];
    txt = `Paused. Selected: ${items[g.overlayCursor || 0] || items[0]}. ${srBuildSummary(g)}`;
  } else if (g.overlay === 'map') {
    const region = g.region || { act: '', name: '' };
    const boss = g.boss && !g.boss.dead && BOSSES[g.boss.bossId];
    txt = `Route map. ${region.act} ${region.name}. Stage ${g.stageIndex + 1} of 6${boss ? ', boss ' + boss.name : ''}. Press M or Escape to close.`;
  } else if (g.overlay === 'dead') {
    const tot = (g.progress && g.progress.meta && g.progress.meta.moon) || 0;
    const depth = Math.max(1, g.lastDepth || (g.progress.stage || 0) + 1);
    txt = `You died. Moon banked plus ${g.lastMoon || 0}. Moon held ${tot}. Depth ${depth} of 6. Enter returns to the hall. Escape goes to the title.`;
  } else if (g.scene === 'title') {
    const items = g.titleItems || [];
    const sel = items[g.titleCursor || 0] || { label: '' };
    txt = `Title menu. Selected: ${sel.label}${sel.sub ? ', ' + sel.sub : ''}. Options: ${items.map((i) => i.label).join(', ')}. Up and Down move, Enter select.`;
  } else if (g.scene === 'hub') {
    if (g.hub && g.hub.msg) txt = `${g.hub.msg.who}: ${g.hub.msg.text}. Press Enter to close.`;
    else if (g.hub && g.hub.near) txt = `Mirror Hall. ${g.hub.near.label} station selected. Press Enter to interact.`;
    else txt = 'Mirror Hall. Walk to a station. Stations: Mirror, Arsenal, Kiku, Descent gate.';
  } else if (g.scene === 'dialogue' && g.dialogue) {
    const line = g.dialogue.lines[g.dialogue.i] || { who: '', text: '' };
    txt = `${line.who}: ${line.text} Dialogue line ${g.dialogue.i + 1} of ${g.dialogue.lines.length}. Enter next, Escape finish.`;
  } else if (g.scene === 'draft' && g.draft) {
    const d = g.draft;
    const sel = d.choices[d.cursor || 0] || d.choices[0];
    const s = SKILLS[sel.id];
    const cur = (g.progress.lv && g.progress.lv[sel.id]) || 0;
    const nextLv = cur + 1;
    const cleanDesc = (d) => String(d || '').replace(/\.$/, '');
    const choicesTxt = d.choices.map((c, i) => {
      const sk = SKILLS[c.id];
      const lv = (g.progress.lv && g.progress.lv[c.id]) || 0;
      return `${i + 1}: ${sk.name}, ${lv ? 'level ' + lv + ' to ' + (lv + 1) : 'new'}, ${cleanDesc(sk.desc)}. ${draftRankEffect(c.id, lv + 1)}`;
    }).join('. ');
    txt = `Boon draft. Selected: ${s.name}, ${s.kind}, ${cur ? `level ${cur} to ${nextLv}` : 'new'}. ${cleanDesc(s.desc)}. ${draftRankEffect(sel.id, nextLv)}. Choices: ${choicesTxt}. Left and Right move, Enter or 1 to ${d.choices.length} select.`;
  } else if (g.scene === 'shop' && g.shop) {
    const sh = g.shop;
    const sel = sh.cursor < sh.offers.length ? sh.offers[sh.cursor] : null;
    const desc = sel ? (sel.kind === 'heal' ? 'Petal Tonic, heal 3 petals' : `${SKILLS[sel.id] ? SKILLS[sel.id].name : sel.id} rank up, ${SKILLS[sel.id] ? SKILLS[sel.id].desc : ''}`) : 'Leave the peddler and continue';
    const list = sh.offers.map((o) => o.kind === 'heal' ? `Petal Tonic ${o.cost} gilt${o.sold ? ' sold' : ''}` : `${SKILLS[o.id] ? SKILLS[o.id].name : o.id} rank up ${o.cost} gilt${o.sold ? ' sold' : ''}`).join('; ');
    txt = `Shop. ${g.progress.gilt || 0} gilt. Offers: ${list}. Selected: ${sel ? sel.kind === 'heal' ? 'Petal Tonic' : SKILLS[sel.id].name + ' rank up' : 'Leave'}, ${sel ? sel.sold ? 'sold' : sel.cost + ' gilt' : 'free'}. ${desc}. Up and Down select, Enter buy, Escape leave.`;
  } else if (g.scene === 'event' && g.event) {
    const ev = EVENTS[g.event.id] || Object.values(EVENTS)[0];
    const o = ev.options[g.event.cursor || 0] || ev.options[0];
    txt = `Event: ${ev.title}. ${ev.speaker}: ${ev.text} Selected: ${o.label}. ${o.desc}. Left and Right change, Enter confirm.`;
  } else if (g.scene === 'ending') {
    const mins = Math.floor(g.time / 60), secs = Math.floor(g.time % 60);
    const deaths = (g.progress && g.progress.deaths) || 0;
    const moonTot = (g.progress && g.progress.meta && g.progress.meta.moon) || 0;
    const clears = (g.progress && g.progress.clears) || 0;
    txt = `Ending: The Moon Remembers. Time ${mins}:${String(secs).padStart(2, '0')}. Deaths ${deaths}. Moon shards plus ${g.lastMoon || 0}, moon held ${moonTot}. Clears ${clears}. The sky remembers you. Press Enter after the scene settles to return to the Mirror Hall.`;
  } else if (g.scene === 'play') {
    if (g.stageIndex === 0 && g.tutorialT > 0 && !g.stageIntro) {
      txt = `Tutorial. ${tutorialMessage(g)}`;
    } else if (g.clearPhase === 'gates' && g.gates && g.gates.length) {
      const gs = g.gates.map((x) => `${x.label}: ${x.sub}`).join('; ');
      const near = g.gateNear ? `Near ${g.gateNear.label}: ${g.gateNear.sub}. Stay in the ring for 0.8 seconds or press Enter.` : 'Walk into a gate ring to choose.';
      txt = `Room clear. Choose a gate. ${gs}. ${near}`;
    } else if (g.boss && !g.boss.dead) {
      const b = g.boss;
      const bd = BOSSES[b.bossId] || b.def || { name: 'Guardian' };
      const pct = Math.max(0, Math.ceil((b.hp / Math.max(1, b.maxHp)) * 10) * 10);
      txt = `Boss ${bd.name || 'Guardian'}. Phase ${(b.phase || 0) + 1}. HP ${pct} percent.${(b.stunT || 0) > 0 ? ' Guard broken.' : ''}`;
    } else {
      txt = `Stage ${g.stageIndex + 1} of 6. ${g.region ? g.region.name : ''}.`;
    }
  }
  if (txt !== lastSr) { lastSr = txt; el.textContent = txt; }
}
function renderFrame() {
  tryApplyLoadedArt();
  // Test-only fast path: keep SR state updating without painting every step.
  if (window.__SKIP_DRAW) { updateSrStatus(); return; }
  if (game.scene === 'title' && !game.overlay) audio.setTrack('title');
  drawFrame(ctx, game);
  updateSrStatus();
  audio.pump();
}
const loop = createLoop({
  tick(step) { game.tick(step); },
  render() { renderFrame(); },
});

if (params.has('step')) {
  loop.setManual(true);
  loop.advance(0);
} else {
  loop.start();
}

// ---------------------------------------------------------------------------
// Test hooks
// ---------------------------------------------------------------------------

function snapshot() {
  const g = game;
  const p = g.player;
  return {
    scene: g.scene,
    overlay: g.overlay,
    clock: +g.clock.toFixed(3),
    time: +g.time.toFixed(3),
    stage: g.stageIndex,
    region: g.region && g.region.id,
    kind: g.kind,
    room: g.bgId,
    player: p ? {
      x: Math.round(p.x), y: Math.round(p.y), hp: p.hp, maxHp: p.maxHp, state: p.state,
      form: p.form, bloom: Math.round(p.bloom), bloomT: +p.bloomT.toFixed(2), dash: p.dashCharges,
      skillLeft: [0, 1, 2].map((i) => { const id = g.progress.skills[i]; return id ? +((p.cds[id] || 0).toFixed(2)) : null; }),
    } : null,
    enemies: g.enemies.filter((e) => !e.dead).length,
    boss: g.boss ? { id: g.boss.bossId, hp: Math.round(g.boss.hp), maxHp: g.boss.maxHp, phase: g.boss.phase, state: g.boss.state } : null,
    draft: g.draft ? { kind: g.scene, choices: g.draft.choices.map((c) => c.id), cursor: g.draft.cursor } : null,
    dialogue: g.dialogue ? g.dialogue.id : null,
    skills: [...g.progress.skills],
    lv: { ...g.progress.lv },
    title: g.titleItems ? g.titleItems.map((i) => i.id) : [],
    clearPhase: g.clearPhase || null,
    gates: (g.gates || []).map((x) => ({ type: x.type, side: x.side, x: x.x, y: x.y, r: x.r })),
    clearedStage: g.progress.clearedStage ?? null,
    save: Boolean(g.save),
  };
}

window.__game = {
  game, input, loop, audio, settings,
  get scene() { return game.scene; },
  get overlay() { return game.overlay; },
  get player() { return game.player; },
  get boss() { return game.boss; },
  get roomId() { return game.bgId; },
  get stage() { return game.stageIndex; },
  get progress() { return game.progress; },
  get enemies() { return game.enemies; },
  get draft() { return game.draft; },
  get titleItems() { return game.titleItems; },
  press: (action) => input.press(action),
  hold: (action, on = true) => input.hold(action, on),
  release: () => input.releaseAll(),
  newGame: () => game.newGame(),
  continueGame: () => game.loadGame(),
  toTitle: () => game.goTitle(),
  startStage: (i, o) => game.startStage(i, o),
  retry: () => game.retryStage(),
  debug: game.debug,
};

window.__step = (n = 1) => {
  loop.setManual(true);
  loop.advance(n);
  return snapshot();
};
window.__snap = snapshot;
window.__KAGAMI_READY = true;
const bootBox = document.getElementById('boot-status');
if (bootBox) bootBox.style.display = 'none';
