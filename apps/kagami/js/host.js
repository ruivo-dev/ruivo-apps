// KAGAMI 9.0 host: scenes, menus, meta progression, save, input routing and
// accessibility. The run simulation itself lives in Blood (kagami.wasm).

import { W, H, clamp, TAU } from './core.js';
import {
  INPUT, EV, RUN_SCENE, SECTIONS, N_FX, N_ENEMIES, N_PROJ, N_TEL, N_ZONES, E_STRIDE, P_STRIDE, T_STRIDE,
} from './bridge.js';
import {
  REGIONS, BOSSES, SKILLS, WEAPONS, MIRROR_UPGRADES, DIALOGUE, EVENTS, GATES, TUTORIAL_TIPS, STYLE_RANKS, HUB_STATIONS,
} from './content.js';

const META_KEY = 'kagami_v9_meta';
const RUN_KEY = 'kagami_v9_run';
const SETTINGS_KEY = 'kagami_v9_settings';

export { SETTINGS_KEY };

function defaultMeta() {
  return {
    v: 9, moon: 0, vit: 0, parry: 0, hand: 0, castCd: 0, revive: 0, weapon: 0,
    clears: 0, deaths: 0, totalTime: 0, bestStage: 0, bestMoon: 0, pact: 0, moonfall: false,
    relic: 0, relicFox: 0, relicLens: 0, relicBell: 0, aspectKatana: 0, aspectFan: 0, aspectOdachi: 0,
    tutorialSeen: false, seen: { cold_open: false, thief: false },
  };
}

export function loadMeta() {
  const m = defaultMeta();
  try {
    const raw = localStorage.getItem(META_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && typeof d === 'object') {
        m.moon = Math.max(0, Math.round(Number(d.moon) || 0));
        m.vit = clamp(Math.round(Number(d.vit) || 0), 0, 4);
        m.parry = clamp(Math.round(Number(d.parry) || 0), 0, 2);
        m.hand = clamp(Math.round(Number(d.hand) || 0), 0, 1);
        m.castCd = clamp(Math.round(Number(d.castCd) || 0), 0, 2);
        m.revive = clamp(Math.round(Number(d.revive) || 0), 0, 1);
        m.weapon = [0, 1, 2].includes(Number(d.weapon)) ? Number(d.weapon) : 0;
        m.clears = Math.max(0, Math.round(Number(d.clears) || 0));
        m.deaths = Math.max(0, Math.round(Number(d.deaths) || 0));
        m.totalTime = Math.max(0, Number(d.totalTime) || 0);
        m.bestStage = Math.max(0, Math.round(Number(d.bestStage) || 0));
        m.bestMoon = Math.max(0, Math.round(Number(d.bestMoon) || 0));
        m.pact = m.clears >= 1 ? clamp(Math.round(Number(d.pact != null ? d.pact : (d.moonfall ? 1 : 0)) || 0), 0, 3) : 0;
        m.moonfall = m.pact > 0;
        m.relicFox = d.relicFox ? 1 : 0; m.relicLens = d.relicLens ? 1 : 0; m.relicBell = d.relicBell ? 1 : 0;
        m.aspectKatana = d.aspectKatana ? 1 : 0; m.aspectFan = d.aspectFan ? 1 : 0; m.aspectOdachi = d.aspectOdachi ? 1 : 0;
        m.relic = clamp(Math.round(Number(d.relic) || 0), 0, 3);
        if ((m.relic === 1 && !m.relicFox) || (m.relic === 2 && !m.relicLens) || (m.relic === 3 && !m.relicBell)) m.relic = 0;
        m.tutorialSeen = Boolean(d.tutorialSeen);
        m.seen = { cold_open: Boolean(d.seen && d.seen.cold_open), thief: Boolean(d.seen && d.seen.thief) };
      }
    }
  } catch { /* private mode */ }
  return m;
}

export function saveMeta(meta) {
  try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch { /* ignore */ }
}

export function loadRun() {
  try {
    const raw = localStorage.getItem(RUN_KEY);
    if (!raw) return null;
    const r = JSON.parse(raw);
    if (!r || typeof r !== 'object') return null;
    if (!Number.isFinite(Number(r.stage)) || Number(r.stage) < 0 || Number(r.stage) > 8) return null;
    return r;
  } catch { return null; }
}

export function saveRun(run) {
  try {
    if (run) localStorage.setItem(RUN_KEY, JSON.stringify(run));
    else localStorage.removeItem(RUN_KEY);
  } catch { /* ignore */ }
}

export function createHost({ core, audio, input, settings, onSettingsChange }) {
  const host = {
    core, audio, input, settings, onSettingsChange,
    scene: 'title', time: 0, frame: 0,
    overlay: null, overlayCursor: 0, overlayReturn: null,
    titleCursor: 0, titleItems: [],
    meta: loadMeta(), runSave: loadRun(),
    run: null, snap: null, prevFxT: new Float32Array(N_FX).fill(-1),
    prevEnemyActive: new Uint8Array(N_ENEMIES), prevProjActive: new Uint8Array(N_PROJ), prevEnemyState: new Int8Array(N_ENEMIES).fill(-1), lastTellSfxT: -9,
    dialogue: null, dojoPage: 0, pendingAfterDojo: null,
    draftCursor: 0, shopCursor: 0, eventCursor: 0,
    toast: null, confirm: null, endingInfo: null, deadInfo: null,
    hub: { x: 320, y: 300, dirX: 0, dirY: 1, runT: 0, near: null, msg: null, msgWho: '' },
    settingsCursor: 0, mirrorCursor: 0,
    version: '9.0', versionName: 'BLOOD MOON',
    lastMusic: '',
    lastEvents: 0,
    runStartT: 0,
  };

  // -------------------------------------------------------------------------
  // Small utilities
  // -------------------------------------------------------------------------
  function setToast(text, color = '#ffe9a8', dur = 2.4) {
    host.toast = { text, color, t: 0, dur };
  }
  function curMaxHp() { return Math.min(15, 8 + (host.meta.vit || 0)); }
  function runFlags(weapon) {
    const wsel = clamp(weapon == null ? (host.meta.weapon | 0) : (weapon | 0), 0, 2);
    const aspOn = [host.meta.aspectKatana, host.meta.aspectFan, host.meta.aspectOdachi][wsel] ? wsel + 1 : 0;
    const rel = clamp(host.meta.relic | 0, 0, 3);
    const relOk = rel === 1 ? (host.meta.relicFox ? 1 : 0) : rel === 2 ? (host.meta.relicLens ? 2 : 0) : rel === 3 ? (host.meta.relicBell ? 3 : 0) : 0;
    return (host.meta.hand ? 1 : 0) | (host.meta.revive ? 2 : 0) | (pactLevel() << 2) | (relOk << 4) | (aspOn << 6);
  }
  function pactLevel() { return host.meta.clears >= 1 ? clamp(host.meta.pact | 0, 0, 3) : 0; }
  function moonfallOn() { return pactLevel() > 0; }
  function parryBonus() { return 0.02 * (host.meta.parry || 0); }
  function castCdMul() { return 1 - 0.15 * (host.meta.castCd || 0); }
  function activeSkillIds() { return SKILLS.filter((s) => s.kind === 'active'); }

  function buildTitleItems() {
    const items = [];
    if (host.runSave) {
      const st = host.runSave.stage | 0;
      const reg = REGIONS[Math.min(2, Math.floor(st / 3))];
      items.push({
        id: 'continue', label: 'CONTINUE',
        sub: `STAGE ${st + 1} · ${reg.act}${st % 3 === 2 ? ' · BOSS' : ' · ARENA'}`,
      });
    }
    items.push({
      id: 'new', label: 'NEW RUN',
      sub: host.runSave ? 'REPLACE THE CURRENT RUN' : 'MIRROR HALL · CHOOSE A BLADE',
    });
    items.push({ id: 'hub', label: 'MIRROR HALL', sub: 'ARSENAL · KIKU · DESCENT' });
    items.push({ id: 'mirror', label: 'MIRROR', sub: `${host.meta.moon} MOON` });
    items.push({ id: 'settings', label: 'SETTINGS', sub: 'SOUND · MOTION · SHAKE' });
    host.titleItems = items;
    if (host.titleCursor >= items.length) host.titleCursor = items.length - 1;
    return items;
  }

  function musicFor() {
    if (host.scene === 'title' || host.scene === 'hub' || host.scene === 'dialogue') return 'title';
    if (host.scene === 'ending') return 'ending';
    if (host.scene === 'run' && host.snap) {
      const h = host.snap.header;
      if (h.runScene === RUN_SCENE.ENDING) return 'ending';
      if (h.kind === 1) return (host.snap.boss.present && host.snap.boss.phase >= 1) ? 'boss_p2' : 'boss';
      const reg = REGIONS[clamp(h.region | 0, 0, 2)];
      return reg.music;
    }
    return 'title';
  }
  function syncMusic() {
    const m = musicFor();
    if (m !== host.lastMusic) {
      host.lastMusic = m;
      audio.setTrack(m);
    }
  }

  // -------------------------------------------------------------------------
  // Title
  // -------------------------------------------------------------------------
  function goTitle() {
    host.scene = 'title';
    host.overlay = null; host.dialogue = null; host.snap = null;
    host.titleCursor = 0;
    buildTitleItems();
    syncMusic();
  }

  function tickTitle(ev) {
    buildTitleItems();
    const items = host.titleItems;
    if (ev.down) { host.titleCursor = (host.titleCursor + 1) % items.length; audio.sfx('ui'); }
    if (ev.up) { host.titleCursor = (host.titleCursor - 1 + items.length) % items.length; audio.sfx('ui'); }
    if (ev.confirm) activateTitle(items[host.titleCursor] || items[0]);
  }

  function activateTitle(item) {
    if (!item) return;
    audio.sfx('confirm');
    if (item.id === 'continue') { continueRun(); return; }
    if (item.id === 'new') {
      // Round 14: NEW RUN enters the Mirror Hall (Arsenal / Kiku / Mirror /
      // Descent) instead of skipping straight into the cold open.
      if (host.runSave) {
        openConfirm('ABANDON CURRENT RUN?', 'THE CURRENT RUN WILL BE LOST.', () => { saveRun(null); host.runSave = null; goHub(); });
      } else goHub();
      return;
    }
    if (item.id === 'hub') { goHub(); return; }
    if (item.id === 'mirror') { openMirror(); return; }
    if (item.id === 'settings') { openSettings(null); return; }
  }

  // -------------------------------------------------------------------------
  // Hub
  // -------------------------------------------------------------------------
  const STATIONS = HUB_STATIONS;
  const KIKU_LINES = [
    ["THE MOON'S BEEN STOLEN, KEEPER. RUDE, HONESTLY.", 'HUB IS QUIET WITHOUT IT.'],
    ['THE MIRROR REMEMBERS EVERY RUN YOU SPEND.', 'SPEND MOON THERE TO GROW STRONGER.'],
    ['GOLD MEANS PARRY. TEAL IS INK. RED HATCH IS DODGE ONLY.', 'READ THE FLOOR AND YOU WILL NEVER BE HIT.'],
    ['HOLD HEAVY TO CLEAVE. LET GO EARLY AND IT IS ONLY A HEAVY.', 'THE WIDOW HATES THE SPIN.'],
    ['THE THIEF WEARS YOUR FACE. DO NOT LET HER BORROW YOUR BLADE.', 'GOOD LUCK DOWN THERE.'],
  ];
  // Round 16: hub reactivity — Kiku notices deaths, clears, depth and an
  // unfinished descent instead of the same five lines every time.
  const KIKU_REACTIVE = {
    firstDeath: ['YOU CAME BACK. THE MOON REMEMBERS EVERY FALL.', 'TRY A DIFFERENT PATRON DOOR THIS TIME.'],
    clear: ['THE MOON IS HOME. FOR NOW.', 'SOMETHING ELSE IS WEARING ITS FACE DOWN THERE.'],
    tengu: ['THE CRANE LIES WITH ITS BRUSH.', 'IT NEVER LEARNED TO PAINT YOU.'],
    thief: ['SHE KNOWS YOUR NAME NOW, KEEPER.', 'NEXT TIME SHE WEARS IT BETTER.'],
    save: ['YOUR DESCENT IS STILL OPEN.', 'THE MIRROR KEPT IT WARM FOR YOU.'],
    moonfall: ['MOONFALL MAKES THEM STRONGER. AND THE MOON RICHER.', 'YOUR CALL.'],
  };
  function kikuLineFor(meta) {
    const pool = KIKU_LINES.slice();
    if (meta.deaths > 0) pool.push(KIKU_REACTIVE.firstDeath);
    if (meta.clears > 0) pool.push(KIKU_REACTIVE.clear);
    if (meta.bestStage >= 5) pool.push(KIKU_REACTIVE.tengu);
    if (meta.bestStage >= 8) pool.push(KIKU_REACTIVE.thief);
    if (host.runSave) pool.push(KIKU_REACTIVE.save);
    if ((meta.pact | 0) > 0) pool.push(KIKU_REACTIVE.moonfall);
    const idx = (meta.clears * 3 + meta.deaths * 7 + meta.bestStage * 5 + (host.runSave ? 2 : 0) + (meta.pact | 0)) % pool.length;
    return pool[idx];
  }

  function goHub() {
    host.scene = 'hub';
    host.overlay = null; host.dialogue = null; host.snap = null;
    host.hub.x = 320; host.hub.y = 300; host.hub.dirX = 0; host.hub.dirY = 1; host.hub.near = null; host.hub.msg = null;
    host.runSave = loadRun();
    audio.setTrack('title');
    host.lastMusic = 'title';
  }

  function tickHub(ev) {
    const h = host.hub;
    if (h.msg) {
      if (ev.confirm || ev.back) { h.msg = null; audio.sfx('ui'); }
      return;
    }
    const ax = (input.down('right') ? 1 : 0) - (input.down('left') ? 1 : 0);
    const ay = (input.down('down') ? 1 : 0) - (input.down('up') ? 1 : 0);
    const l = Math.hypot(ax, ay);
    if (l > 0) {
      const nx = ax / l, ny = ay / l;
      h.x = clamp(h.x + nx * 138 * (1 / 60), 96, 548);
      h.y = clamp(h.y + ny * 110 * (1 / 60), 186, 318);
      h.dirX = nx; h.dirY = ny; h.runT += 1 / 60;
    } else h.runT = 0;
    let near = null, bd = 42;
    for (const s of STATIONS) {
      const d = Math.hypot(s.x - h.x, s.y - h.y);
      if (d < bd) { bd = d; near = s; }
    }
    h.near = near;
    if (ev.confirm && near) {
      audio.sfx('confirm');
      if (near.id === 'mirror') { openMirror(); }
      else if (near.id === 'arsenal') {
        const next = (host.meta.weapon + 1) % WEAPONS.length;
        host.meta.weapon = next; saveMeta(host.meta);
        setToast(`ARSENAL · ${WEAPONS[next].name} EQUIPPED`, '#ffe9a8');
        audio.sfx('pick');
      } else if (near.id === 'kiku') {
        const line = kikuLineFor(host.meta);
        h.msg = { who: 'KIKU', lines: line, t: 0 };
        audio.sfx('ui');
      } else if (near.id === 'relics') {
        const owned = [];
        if (host.meta.relicFox) owned.push(1);
        if (host.meta.relicLens) owned.push(2);
        if (host.meta.relicBell) owned.push(3);
        if (!owned.length) { audio.sfx('deny'); setToast('NO KEEPSAKES · UNLOCK THEM IN THE MIRROR', '#ff8a86'); }
        else {
          const cur = clamp(host.meta.relic | 0, 0, 3);
          let next = 0;
          for (const id of owned) { if (id > cur) { next = id; break; } }
          if (next === 0 && cur !== 0) next = 0;
          host.meta.relic = next; saveMeta(host.meta);
          audio.sfx(next ? 'pick' : 'ui');
          const names = ['NONE', 'FOX CHARM · PETAL STORM', 'MIRROR LENS · MIRROR IMAGE', 'BELL TOKEN · GLASS BELL'];
          setToast(`KEEPSAKE · ${names[next]}`, next ? '#ffe9a8' : '#9db4cc');
        }
      } else if (near.id === 'moonfall') {
        if (host.meta.clears < 1) {
          audio.sfx('deny'); setToast('MOONFALL LOCKED · CLEAR THE MOON TO UNLOCK', '#ff8a86');
        } else {
          const next = ((host.meta.pact | 0) + 1) % 4;
          host.meta.pact = next; host.meta.moonfall = next > 0; saveMeta(host.meta);
          audio.sfx(next > 0 ? 'pick' : 'ui');
          const names = ['', 'I', 'II', 'III'];
          setToast(next > 0 ? `MOONFALL ${names[next]} · FOES +${25 * next}% HP · +${25 * next}% MOON` : 'MOONFALL OFF · STANDARD DESCENT', next > 0 ? '#ffe9a8' : '#9db4cc');
        }
      } else if (near.id === 'descent') {
        if (host.runSave) { continueRun(); }
        else startNewRunFlow();
      }
    } else if (ev.back || ev.map) {
      if (ev.back) { audio.sfx('ui'); goTitle(); }
    }
  }

  // -------------------------------------------------------------------------
  // Run lifecycle
  // -------------------------------------------------------------------------
  function startNewRunFlow() {
    const begin = () => {
      const dojo = () => {
        if (!host.meta.tutorialSeen) openDojo(() => beginRun());
        else beginRun();
      };
      if (!host.meta.seen.cold_open) {
        openDialogue('cold_open', () => {
          host.meta.seen.cold_open = true; saveMeta(host.meta);
          dojo();
        });
      } else dojo();
    };
    begin();
  }

  function makeSeed() {
    const fixed = (typeof window !== 'undefined' && window.__FIXED_SEED) ? (window.__FIXED_SEED >>> 0) : 0;
    if (fixed) return fixed;
    return ((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0 || 1;
  }

  function beginRun() {
    const seed = makeSeed();
    const hp = curMaxHp();
    core.beginRun({
      seed, weapon: host.meta.weapon | 0, maxHp: hp, hp,
      parryBonus: parryBonus(), castCdMul: castCdMul(), flags: runFlags(),
    });
    host.run = { seed, weapon: host.meta.weapon | 0, started: true, savedKey: '', deadHandled: false, endHandled: false, thiefShown: false, stage: 0 };
    host.runStartT = host.time;
    host.overlay = null; host.snap = null; host.toast = null;
    resetFxTracking();
    if (host.vfx) host.vfx.reset();
    host.scene = 'run';
    host.deadInfo = null; host.endingInfo = null;
    audio.sfx('gate');
    host.lastMusic = '';
    // consume a first tick so the snapshot exists and save the run
    const snap = core.tick(0, 0, 0, 0, 1 / 60);
    host.snap = snap;
    handleEvents(snap, 1 / 60);
    saveRunFromSnap(snap);
  }

  function continueRun() {
    const r = host.runSave;
    if (!r) { goTitle(); return; }
    const slots = Array.isArray(r.slots) ? r.slots : [];
    const pass = Array.isArray(r.passives) ? r.passives : [];
    const flags = runFlags(r.weapon | 0) & ((r.reviveUsed || false) ? ~2 : ~0);
    const ok = core.resumeRun({
      seed: r.seed >>> 0, weapon: (r.weapon | 0) || 0, stage: r.stage | 0,
      maxHp: +r.maxHp || 8, hp: clamp(+r.hp || 8, 1, +r.maxHp || 8),
      parryBonus: parryBonus(), castCdMul: castCdMul(), flags,
      gilt: r.gilt | 0, moonBonus: +r.moonBonus || 0, runTime: +r.runTime || 0,
    });
    if (!ok) { setToast('SAVE COULD NOT BE RESTORED', '#ff8a86'); saveRun(null); host.runSave = null; goTitle(); return; }
    for (let i = 0; i < 3; i++) {
      const s = slots[i];
      if (s && Number.isFinite(Number(s.id)) && Number(s.id) >= 0) core.setSlot(i, Number(s.id), clamp(Number(s.lv) || 1, 1, 3));
      else core.setSlot(i, 255, 0);
    }
    for (const p of pass) if (p && Number.isFinite(Number(p[0]))) core.setPassive(Number(p[0]), clamp(Number(p[1]) || 1, 1, 3));
    // set_slot must run before set_passive? either order is fine for the core contract.
    host.run = {
      seed: r.seed >>> 0, weapon: r.weapon | 0, started: true, savedKey: '', deadHandled: false,
      endHandled: false, thiefShown: false, stage: r.stage | 0,
    };
    host.overlay = null; host.snap = null;
    resetFxTracking();
    if (host.vfx) host.vfx.reset();
    host.scene = 'run';
    host.deadInfo = null; host.endingInfo = null;
    audio.sfx('gate');
    host.lastMusic = '';
    const snap = core.tick(0, 0, 0, 0, 1 / 60);
    host.snap = snap;
    handleEvents(snap, 1 / 60);
    saveRunFromSnap(snap);
  }

  function resetFxTracking() {
    host.prevFxT.fill(-1);
    host.prevEnemyActive.fill(0);
    host.prevProjActive.fill(0);
    host.prevEnemyState.fill(-1);
  }

  function buildSaveFromSnap(snap) {
    const p = snap.player, h = snap.header, lv = snap.choices.lv;
    const slots = [];
    for (let i = 0; i < 3; i++) {
      const id = p.skillId[i];
      if (id >= 0 && id < 32 && (p.skillLv[i] > 0 || lv[id] > 0)) slots.push({ id, lv: Math.max(1, p.skillLv[i] || lv[id] || 1) });
      else slots.push(null);
    }
    const slotIds = new Set(slots.filter(Boolean).map((s) => s.id));
    const passives = [];
    for (let id = 0; id < SKILLS.length; id++) {
      if (SKILLS[id].kind === 'passive' && lv[id] > 0 && !slotIds.has(id)) passives.push([id, lv[id]]);
    }
    return {
      v: 9, seed: host.run ? host.run.seed : 1, weapon: p.weapon | 0, stage: h.stage | 0,
      hp: Math.max(1, Math.round(p.hp)), maxHp: Math.round(p.maxHp), gilt: h.gilt | 0,
      moonBonus: h.moonBonus, runTime: h.runTime, slots, passives,
      reviveUsed: Boolean(h.reviveUsed),
    };
  }

  function saveRunFromSnap(snap) {
    if (!host.run) return;
    const r = buildSaveFromSnap(snap);
    host.runSave = r;
    saveRun(r);
  }

  function finishRun(snap) {
    if (!host.run || host.run.endHandled) return;
    host.run.endHandled = true;
    const lv = snap.choices.lv;
    const siphon = clamp(lv[20] || 0, 0, 3);
    const hardMul = 1 + 0.25 * pactLevel();
    const moon = Math.max(0, Math.round((80 + snap.header.moonBonus) * (1 + 0.15 * siphon) * hardMul));
    host.meta.moon += moon;
    host.meta.clears += 1;
    host.meta.totalTime += snap.header.runTime;
    host.meta.bestStage = 8;
    host.meta.bestMoon = Math.max(host.meta.bestMoon, moon);
    saveMeta(host.meta);
    saveRun(null); host.runSave = null;
    const epilogue = host.meta.clears >= 2
      ? 'THE MOON REMEMBERS EVERY KEEPER.'
      : (host.meta.deaths >= 3 ? 'THE MIRROR IS WHOLE. YOU ARE STILL HERE.' : 'THE MIRROR IS WHOLE. THE SKY IS QUIET. FOR NOW.');
    host.endingInfo = {
      moon, moonBonus: snap.header.moonBonus, total: host.meta.moon, time: snap.header.runTime,
      deaths: host.meta.deaths, clears: host.meta.clears, kills: snap.header.kills, epilogue,
    };
    host.scene = 'ending';
    host.snap = snap;
    host.overlay = null;
    audio.sfx('bell');
    host.lastMusic = '';
    syncMusic();
  }

  function handleDeath(snap) {
    if (!host.run || host.run.deadHandled) return;
    host.run.deadHandled = true;
    const bonus = Math.round(snap.header.moonBonus || 0);
    const pay = Math.max(0, 12 + 4 * (snap.header.stage | 0) + bonus);
    // Round 13 (Instant Retries trick): stash the stage-start save and defer
    // Moon banking until the player leaves — Enter retries, Esc banks.
    host.deadRetrySave = host.runSave ? { ...host.runSave } : null;
    host.deadBanked = false;
    host.meta.deaths += 1;
    host.meta.totalTime += snap.header.runTime;
    host.meta.bestStage = Math.max(host.meta.bestStage, snap.header.stage | 0);
    saveMeta(host.meta);
    saveRun(null); host.runSave = null;
    host.deadInfo = { pay, total: host.meta.moon, depth: (snap.header.stage | 0) + 1, bonus };
  }

  function bankDeathPay() {
    if (host.deadBanked || !host.deadInfo) return;
    host.deadBanked = true;
    host.meta.moon += host.deadInfo.pay;
    if (host.deadInfo) host.deadInfo.total = host.meta.moon;
    saveMeta(host.meta);
  }

  function retryFromDeath() {
    const r = host.deadRetrySave;
    host.deadRetrySave = null;
    if (!r || !host.run) { bankDeathPay(); returnToHubFromRun(); return; }
    r.hp = +r.maxHp || 8;
    host.deadBanked = false;
    host.deadInfo = null;
    saveRun(r); host.runSave = r;
    host.run.deadHandled = false; host.run.endHandled = false; host.run.savedKey = '';
    host.camCx = null; host.camCy = null;
    continueRun();
    setToast('CHAMBER RETRIED', '#ffe9a8');
  }

  function returnToHubFromRun() {
    host.run = null; host.snap = null;
    goHub();
  }

  function restartStage() {
    const snap = host.snap;
    if (!snap || !host.run) return;
    const r = buildSaveFromSnap(snap);
    r.hp = clamp(Math.round(r.hp), 1, r.maxHp);
    saveRun(r); host.runSave = r;
    host.run.deadHandled = false; host.run.endHandled = false; host.run.savedKey = '';
    host.runSave = r;
    host.overlay = null;
    continueRun();
    setToast('STAGE RESTARTED', '#9db4cc');
  }

  // -------------------------------------------------------------------------
  // Dialogue overlay (cold open / thief talk)
  // -------------------------------------------------------------------------
  function openDialogue(id, onEnd) {
    const lines = DIALOGUE[id] || [];
    host.dialogue = { id, lines, i: 0, onEnd, t: 0 };
    audio.sfx('ui');
  }

  function tickDialogue(ev) {
    const d = host.dialogue;
    if (!d) return;
    d.t += 1 / 60;
    const ok = ev.confirm || input.tap('light', 0.2);
    const skip = ev.back || input.tap('flip', 0.2);
    if (ok) {
      audio.sfx('ui');
      d.i += 1; d.t = 0;
      if (d.i >= d.lines.length) finishDialogue();
    } else if (skip) {
      audio.sfx('ui');
      finishDialogue();
    }
  }

  function finishDialogue() {
    const d = host.dialogue;
    host.dialogue = null;
    if (host.overlay === 'dialogue') host.overlay = null;
    if (d && d.onEnd) d.onEnd();
  }

  // -------------------------------------------------------------------------
  // Dojo overlay (first-run tutorial pages)
  // -------------------------------------------------------------------------
  function openDojo(onDone) {
    host.overlay = 'dojo'; host.dojoPage = 0; host.pendingAfterDojo = onDone;
    audio.sfx('ui');
  }
  function tickDojo(ev) {
    const pages = TUTORIAL_TIPS.length;
    if (ev.left || ev.up) { host.dojoPage = Math.max(0, host.dojoPage - 1); audio.sfx('ui'); }
    if (ev.right || ev.down) { host.dojoPage = Math.min(pages - 1, host.dojoPage + 1); audio.sfx('ui'); }
    if (ev.confirm) {
      if (host.dojoPage < pages - 1) { host.dojoPage += 1; audio.sfx('ui'); }
      else closeDojo(true);
    } else if (ev.back) closeDojo(true);
  }
  function closeDojo(done) {
    host.overlay = null;
    if (done) { host.meta.tutorialSeen = true; saveMeta(host.meta); }
    const fn = host.pendingAfterDojo; host.pendingAfterDojo = null;
    audio.sfx('confirm');
    if (fn) fn();
  }

  // -------------------------------------------------------------------------
  // Overlays: settings, mirror, confirm, pause, map
  // -------------------------------------------------------------------------
  function openSettings(returnTo) {
    host.overlay = 'settings'; host.settingsCursor = 0; host.overlayReturn = returnTo || host.overlayReturn || null;
    if (returnTo) host.overlayReturn = returnTo;
  }
  function openMirror() {
    host.overlay = 'mirror'; host.mirrorCursor = 0;
    host.overlayReturn = host.scene === 'run' ? 'pause' : null;
  }
  function openConfirm(title, sub, onYes) {
    host.overlay = 'confirm'; host.confirm = { title, sub: sub || '', onYes, cursor: 0 };
    audio.sfx('ui');
  }
  function openPause() {
    host.overlay = 'pause'; host.overlayCursor = 0; host.overlayReturn = null; host.toast = null;
    audio.sfx('ui');
  }
  function openMap() { host.overlay = 'map'; host.toast = null; audio.sfx('ui'); }

  function settingsRows() {
    return [
      { id: 'shake', label: 'SCREEN SHAKE', value: settings.shake ? 'ON' : 'OFF', locked: settings.osLocked && (settings.reduced || false) },
      { id: 'reduced', label: 'REDUCED MOTION', value: settings.reduced ? 'ON' : 'OFF', locked: Boolean(settings.osLocked) },
      { id: 'sound', label: 'SOUND', value: settings.sound ? 'ON' : 'OFF', locked: false },
      { id: 'volume', label: 'VOLUME', value: `${Math.round((settings.volume ?? 0.8) * 100)}%`, locked: false },
      { id: 'back', label: 'BACK', value: '', locked: false },
    ];
  }
  function changeSetting(row, dir) {
    if (!row || row.id === 'back') return;
    if (row.locked) { audio.sfx('deny'); return; }
    const s = { ...settings };
    if (row.id === 'shake') s.shake = !s.shake;
    else if (row.id === 'reduced') { s.reduced = !s.reduced; if (s.reduced) s.shake = false; }
    else if (row.id === 'sound') s.sound = !s.sound;
    else if (row.id === 'volume') {
      const steps = [0, 0.25, 0.5, 0.75, 1];
      const cur = Math.round((s.volume ?? 0.8) * 4) / 4;
      let idx = steps.findIndex((v) => Math.abs(v - cur) < 0.13);
      if (idx < 0) idx = 3;
      idx = clamp(idx + dir, 0, steps.length - 1);
      s.volume = steps[idx];
    }
    audio.sfx('ui');
    if (onSettingsChange) onSettingsChange(s);
  }
  function tickSettings(ev) {
    const rows = settingsRows();
    if (ev.down) { host.settingsCursor = (host.settingsCursor + 1) % rows.length; audio.sfx('ui'); }
    if (ev.up) { host.settingsCursor = (host.settingsCursor - 1 + rows.length) % rows.length; audio.sfx('ui'); }
    const row = rows[host.settingsCursor] || rows[0];
    if (ev.left) changeSetting(row, -1);
    if (ev.right) changeSetting(row, 1);
    if (ev.confirm) {
      if (row.id === 'back') { audio.sfx('confirm'); closeOverlay(); }
      else changeSetting(row, 1);
    }
    if (ev.back) { audio.sfx('confirm'); closeOverlay(); }
  }
  function tickMirror(ev) {
    const rows = MIRROR_UPGRADES;
    if (ev.down) { host.mirrorCursor = (host.mirrorCursor + 1) % rows.length; audio.sfx('ui'); }
    if (ev.up) { host.mirrorCursor = (host.mirrorCursor - 1 + rows.length) % rows.length; audio.sfx('ui'); }
    if (ev.confirm) {
      const u = rows[host.mirrorCursor];
      const rank = host.meta[u.id] || 0;
      if (rank >= u.max) { audio.sfx('deny'); }
      else if (host.meta.moon < u.costs[rank]) { audio.sfx('deny'); setToast('NOT ENOUGH MOON', '#ff8a86'); }
      else {
        host.meta.moon -= u.costs[rank]; host.meta[u.id] = rank + 1; saveMeta(host.meta);
        audio.sfx('pick');
        setToast(`${u.name} · RANK ${rank + 1}`, '#ffe9a8');
      }
    }
    if (ev.back || ev.map) { audio.sfx('confirm'); closeOverlay(); }
  }
  function tickConfirm(ev) {
    const c = host.confirm;
    if (!c) { host.overlay = null; return; }
    if (ev.left || ev.right || ev.up || ev.down) { c.cursor = 1 - c.cursor; audio.sfx('ui'); }
    if (ev.confirm) {
      const yes = c.cursor === 1;
      host.overlay = null; host.confirm = null; host.overlayReturn = null;
      if (yes) { audio.sfx('confirm'); if (c.onYes) c.onYes(); }
      else audio.sfx('ui');
    } else if (ev.back) { host.overlay = null; host.confirm = null; host.overlayReturn = null; audio.sfx('ui'); }
  }
  const PAUSE_ITEMS = [
    { id: 'resume', label: 'RESUME' },
    { id: 'restart', label: 'RESTART FIGHT' },
    { id: 'settings', label: 'SETTINGS' },
    { id: 'abandon', label: 'ABANDON RUN' },
  ];
  function tickPause(ev) {
    const items = PAUSE_ITEMS;
    if (ev.down) { host.overlayCursor = (host.overlayCursor + 1) % items.length; audio.sfx('ui'); }
    if (ev.up) { host.overlayCursor = (host.overlayCursor - 1 + items.length) % items.length; audio.sfx('ui'); }
    if (ev.back) { host.overlay = null; audio.sfx('ui'); return; }
    if (ev.confirm) {
      const it = items[host.overlayCursor] || items[0];
      if (it.id === 'resume') { host.overlay = null; audio.sfx('ui'); }
      else if (it.id === 'restart') { restartStage(); }
      else if (it.id === 'settings') { openSettings('pause'); audio.sfx('ui'); }
      else if (it.id === 'abandon') {
        host.overlay = 'confirm';
        host.confirm = {
          title: 'ABANDON THIS RUN?', sub: 'THE RUN WILL END WITHOUT PAYING MOON.', cursor: 0,
          onYes: () => { host.overlay = null; host.run = null; host.runSave = null; saveRun(null); host.snap = null; goTitle(); },
        };
      }
    }
  }
  function tickMap(ev) {
    if (ev.back || ev.map || ev.confirm) { host.overlay = null; audio.sfx('ui'); }
  }
  function closeOverlay() {
    if (host.overlay === 'settings' && host.overlayReturn === 'pause') {
      host.overlay = 'pause'; host.overlayReturn = null;
    } else {
      host.overlay = null; host.overlayReturn = null;
    }
  }

  // -------------------------------------------------------------------------
  // Run tick
  // -------------------------------------------------------------------------
  function feedCore(ev, dt) {
    const held = (
      (input.down('up') ? INPUT.up : 0) | (input.down('down') ? INPUT.down : 0) |
      (input.down('left') ? INPUT.left : 0) | (input.down('right') ? INPUT.right : 0) |
      (input.down('light') ? INPUT.light : 0) | (input.down('heavy') ? INPUT.heavy : 0) |
      (input.down('dash') ? INPUT.dash : 0) | (input.down('parry') ? INPUT.parry : 0) |
      (input.down('cast') ? INPUT.cast : 0) | (input.down('flip') ? INPUT.flip : 0) |
      (input.down('skill1') ? INPUT.skill1 : 0) | (input.down('skill2') ? INPUT.skill2 : 0) |
      (input.down('skill3') ? INPUT.skill3 : 0)
    );
    let pressed = 0;
    if (ev.confirm) pressed |= INPUT.interact;
    const curScene = host.snap ? host.snap.header.runScene : 0;
    const menuScene = curScene === RUN_SCENE.GATES || curScene === RUN_SCENE.DRAFT || curScene === RUN_SCENE.SHOP || curScene === RUN_SCENE.EVENT;
    if (!menuScene) {
      for (const [act, bit] of [
        ['light', INPUT.light], ['heavy', INPUT.heavy], ['dash', INPUT.dash], ['parry', INPUT.parry],
        ['cast', INPUT.cast], ['flip', INPUT.flip], ['skill1', INPUT.skill1], ['skill2', INPUT.skill2], ['skill3', INPUT.skill3],
      ]) {
        if (input.tap(act, 0.18)) pressed |= bit;
      }
    }
    let ax = (input.down('right') ? 1 : 0) - (input.down('left') ? 1 : 0);
    let ay = (input.down('down') ? 1 : 0) - (input.down('up') ? 1 : 0);
    const l = Math.hypot(ax, ay);
    if (l > 1) { ax /= l; ay /= l; }
    // Dramatic slow-motion on perfect dodges, boss breaks/phases/deaths.
    // Only once hitstop has released so the freeze frame lands first.
    let tdt = dt;
    const sh0 = host.snap ? host.snap.header : null;
    if (sh0 && !menuScene && sh0.hitstop <= 0.0001 && sh0.slowmo > 0.04) tdt = dt * 0.45;
    return core.tick(held, pressed, ax, ay, tdt);
  }

  function tickRun(ev, dt) {
    if (host.overlay) {
      if (host.overlay === 'pause') tickPause(ev);
      else if (host.overlay === 'map') tickMap(ev);
      else if (host.overlay === 'settings') tickSettings(ev);
      else if (host.overlay === 'mirror') tickMirror(ev);
      else if (host.overlay === 'confirm') tickConfirm(ev);
      else if (host.overlay === 'dojo') tickDojo(ev);
      return;
    }
    const snap0 = host.snap;
    // Dead overlay: Enter instantly retries the chamber (pay forfeited),
    // Esc banks the Moon pay and returns to the Mirror Hall.
    if (snap0 && snap0.header.runScene === RUN_SCENE.DEAD) {
      if (ev.confirm) { audio.sfx('confirm'); retryFromDeath(); }
      else if (ev.back) { audio.sfx('ui'); bankDeathPay(); returnToHubFromRun(); }
      return;
    }
    const sceneNow = snap0 ? snap0.header.runScene : 0;
    const menuRun = sceneNow === RUN_SCENE.DRAFT || sceneNow === RUN_SCENE.SHOP || sceneNow === RUN_SCENE.EVENT;
    if (ev.back && !menuRun) { openPause(); return; }
    if (ev.map && !menuRun) { openMap(); return; }

    const snap = feedCore(ev, dt);
    host.snap = snap;
    const h = snap.header;
    handleEvents(snap, dt);
    if (host.scene !== 'run') return; // ending may have changed scene

    // Stage-start save (also covers resume/restart entries).
    if ((h.runScene === RUN_SCENE.ARENA || h.runScene === RUN_SCENE.BOSS)) {
      const key = `${h.stage}:${h.kind}`;
      if (host.run && host.run.savedKey !== key) {
        host.run.savedKey = key; host.run.stage = h.stage | 0; host.run.deadHandled = false;
        saveRunFromSnap(snap);
      }
      if (h.stage === 8 && !host.meta.seen.thief && host.run && !host.run.thiefShown) {
        host.run.thiefShown = true;
        openDialogue('thief', () => {
          host.meta.seen.thief = true; saveMeta(host.meta);
        });
        return;
      }
    }

    // Dead / ending transitions.
    if (h.runScene === RUN_SCENE.DEAD) {
      handleDeath(snap);
      return;
    }
    if (h.runScene === RUN_SCENE.ENDING || (h.events & EV.RUN_END)) {
      finishRun(snap);
      return;
    }

    // Scene-specific menu input.
    if (h.runScene === RUN_SCENE.GATES) {
      if (ev.confirm && h.gateNear < 0) {
        // Enter without standing in a gate does nothing; number keys pick directly.
      }
      if (input.tap('skill1', 0.18)) { core.action(5, 0); }
      else if (input.tap('skill2', 0.18)) { core.action(5, 1); }
      else if (input.tap('skill3', 0.18)) { core.action(5, 2); }
    } else if (h.runScene === RUN_SCENE.DRAFT && snap.choices.draftCount > 0) {
      const n = snap.choices.draftCount;
      if (ev.left) { host.draftCursor = (host.draftCursor + n - 1) % n; audio.sfx('ui'); }
      if (ev.right) { host.draftCursor = (host.draftCursor + 1) % n; audio.sfx('ui'); }
      if (ev.up || ev.down) { host.draftCursor = (host.draftCursor + 1) % n; audio.sfx('ui'); }
      host.draftCursor = clamp(host.draftCursor, 0, n - 1);
      let pick = -1;
      if (ev.confirm) pick = host.draftCursor;
      if (input.tap('skill1', 0.18)) pick = 0;
      if (input.tap('skill2', 0.18)) pick = 1;
      if (input.tap('skill3', 0.18)) pick = 2;
      if (pick >= 0 && pick < n) { core.action(1, pick); host.draftCursor = 0; audio.sfx('pick'); }
    } else if (h.runScene === RUN_SCENE.SHOP) {
      const n = snap.choices.shopCount;
      const total = n + 1; // last row = leave
      if (ev.down) { host.shopCursor = (host.shopCursor + 1) % total; audio.sfx('ui'); }
      if (ev.up) { host.shopCursor = (host.shopCursor - 1 + total) % total; audio.sfx('ui'); }
      host.shopCursor = clamp(host.shopCursor, 0, total - 1);
      if (ev.confirm) {
        if (host.shopCursor >= n) { core.action(3, 0); audio.sfx('confirm'); host.shopCursor = 0; }
        else { const ok = core.action(2, host.shopCursor); audio.sfx(ok ? 'pick' : 'deny'); }
      } else if (ev.back) { core.action(3, 0); audio.sfx('confirm'); host.shopCursor = 0; }
      else {
        if (input.tap('skill1', 0.18)) { audio.sfx(core.action(2, 0) ? 'pick' : 'deny'); }
        if (input.tap('skill2', 0.18) && n > 1) { audio.sfx(core.action(2, 1) ? 'pick' : 'deny'); }
        if (input.tap('skill3', 0.18) && n > 2) { audio.sfx(core.action(2, 2) ? 'pick' : 'deny'); }
      }
    } else if (h.runScene === RUN_SCENE.EVENT) {
      const n = Math.max(1, snap.choices.eventOptCount);
      if (ev.left || ev.right || ev.up || ev.down) { host.eventCursor = (host.eventCursor + 1) % n; audio.sfx('ui'); }
      host.eventCursor = clamp(host.eventCursor, 0, n - 1);
      let pick = -1;
      if (ev.confirm) pick = host.eventCursor;
      if (input.tap('skill1', 0.18)) pick = 0;
      if (input.tap('skill2', 0.18)) pick = 1;
      if (pick >= 0 && pick < n) { core.action(4, pick); host.eventCursor = 0; audio.sfx('pick'); }
    }
  }

  // -------------------------------------------------------------------------
  // Core events -> audio / VFX / host state
  // -------------------------------------------------------------------------
  function handleEvents(snap, dt) {
    // Yokai tell/strike voices from state transitions (runs even on quiet ticks).
    {
      const seen = new Uint8Array(N_ENEMIES);
      for (const e of snap.enemies || []) {
        seen[e.idx] = 1;
        const prev = host.prevEnemyState[e.idx], cur = e.state | 0;
        if (cur === 2 && prev !== 2) {
          if (host.time - host.lastTellSfxT > 0.06) { audio.sfx('etell_' + (e.kind | 0)); host.lastTellSfxT = host.time; }
        } else if (cur === 3 && prev === 2) {
          audio.sfx('eswing_' + (e.kind | 0));
        }
        host.prevEnemyState[e.idx] = cur;
      }
      for (let i = 0; i < N_ENEMIES; i++) if (!seen[i]) host.prevEnemyState[i] = -1;
    }
    const ev = snap.header.events >>> 0;
    host.lastEvents = ev;
    if (!ev) return;
    const p = snap.player;
    if (ev & EV.SWING_LIGHT) audio.sfx(p.atkKind === 3 ? 'heavy' : (p.atkKind === 2 ? 'swing2' : 'swing'));
    if (ev & EV.SWING_HEAVY) audio.sfx('heavy');
    if (ev & EV.SWING_CLEAVE) audio.sfx('heavy');
    if (ev & EV.DASH) audio.sfx('dash');
    if (ev & EV.CAST) audio.sfx('swing2');
    if (ev & EV.SKILL_CAST) audio.sfx('skill');
    if (ev & EV.HIT_ENEMY) audio.sfx(p.atkKind >= 4 ? 'heavyhit' : 'hit');
    if (ev & EV.KILL) audio.sfx('die');
    if (ev & EV.PLAYER_HURT) { audio.sfx('hurt'); if (host.vfx) host.vfx.burst('playerHurt', p.x, p.y - 16); }
    if (ev & EV.PARRY) audio.sfx('parry');
    if (ev & EV.PERFECT_DODGE) audio.sfx('dodge');
    if (ev & EV.BOSS_BREAK) { audio.sfx('heavyhit'); audio.sfx('bell'); }
    // EV.ENEMY_TELL handled by per-kind state-diff voices above.
    if (ev & EV.BOSS_TELL) {
      const keys = [
        ['swing', 'toll', 'charge', 'toss', 'toll', 'swing'],
        ['dive', 'storm', 'feathers', 'sweep', 'storm'],
        ['dash', 'twin', 'rain', 'stance', 'burst', 'rain'],
      ][clamp(snap.header.region | 0, 0, 2)];
      audio.sfx('bosstell_' + (keys[snap.header.bossMoveId % keys.length] || 'burst'));
    }
    if (ev & EV.BOSS_PHASE) { audio.sfx('phase'); audio.sfx('roar'); }
    if (ev & EV.ROOM_CLEAR) audio.sfx('bell');
    if (ev & EV.GATE_PICKED) audio.sfx('pick');
    if (ev & (EV.DRAFT_OPEN | EV.SHOP_OPEN | EV.EVENT_OPEN)) audio.sfx('gate');
    if (ev & EV.WAVE_START) audio.sfx('warn');
    if (ev & EV.DEATH) audio.sfx('playerdie');
    if (ev & EV.REVIVE) { audio.sfx('heal'); audio.sfx('bell'); }
    if (ev & EV.STUN) audio.sfx('warn');
    if (ev & EV.HEAL) audio.sfx('heal');
    if (ev & EV.FORM_SWAP) audio.sfx('cast');
    if (ev & EV.BOSS_DIE) audio.sfx('roar');
    if (ev & EV.STAGE_START) audio.sfx('gate');
    if (ev & EV.SHIELD_BREAK) audio.sfx('block');
    if (ev & EV.MOONRISE) { audio.sfx('phase'); }
    host.lastEvents = 0;
    host.lastEventBits = ev;
  }

  // -------------------------------------------------------------------------
  // Main tick
  // -------------------------------------------------------------------------
  function tick(dt) {
    host.time += dt; host.frame += 1;
    input.setClock(host.time);
    if (host.toast) { host.toast.t += dt; if (host.toast.t >= host.toast.dur) host.toast = null; }
    if (host.hub && host.hub.msg) host.hub.msg.t += dt;
    if (host.dialogue) host.dialogue.t += dt;
    // Per-tick edge snapshot for menus (consumes presses).
    const ev = {
      up: input.tap('up', 0.2), down: input.tap('down', 0.2), left: input.tap('left', 0.2), right: input.tap('right', 0.2),
      confirm: input.tap('confirm', 0.2), back: input.tap('pause', 0.2), map: input.tap('map', 0.2),
    };
    if (host.overlay === 'dojo') {
      // Dojo can sit above title/hub before a run exists; dialogue doesn't overlap it.
      tickDojo(ev);
      if (host.scene === 'title') buildTitleItems();
      return;
    }
    if (host.dialogue) {
      tickDialogue(ev);
      return;
    }
    if (host.overlay && host.scene !== 'run') {
      if (host.overlay === 'settings') tickSettings(ev);
      else if (host.overlay === 'mirror') tickMirror(ev);
      else if (host.overlay === 'confirm') tickConfirm(ev);
      return;
    }
    if (host.scene === 'title') tickTitle(ev);
    else if (host.scene === 'hub') tickHub(ev);
    else if (host.scene === 'ending') {
      if (ev.confirm) { audio.sfx('confirm'); returnToHubFromRun(); }
      else if (ev.back) { audio.sfx('ui'); goTitle(); }
    } else if (host.scene === 'run') tickRun(ev, dt);
    syncMusic();
  }

  // -------------------------------------------------------------------------
  // Per-frame render bookkeeping (VFX spawn from new core FX slots)
  // -------------------------------------------------------------------------
  function prepareFrame(dt) {
    const snap = host.snap;
    if (host.scene !== 'run' || !snap || !host.vfx) return;
    const fx = snap.fx;
    const seen = new Uint8Array(N_FX);
    for (const f of fx) {
      seen[f.idx] = 1;
      const prev = host.prevFxT[f.idx];
      // f.t is seconds; prev is the last seen seconds for this slot. A slot is
      // a new FX when it was inactive (-1) or its clock jumped backwards.
      if (prev < 0 || f.t < prev - 0.002) {
        // 9.0 VFX budget: no white-opaque cast rings / kill flashes. The core
        // encodes "paper" (6) for skill cast rings and kill sparks; remap to
        // the keeper's form colour / gold so actors stay readable.
        let fx = f;
        if (f.kind === 5 && f.c === 6) {
          fx = { ...f, c: (snap.player.form | 0) === 1 ? 7 : 0, a: Math.min(f.a, 34) };
        } else if (f.kind === 3 && f.c === 6) {
          fx = { ...f, c: 2 };
        }
        host.vfx.spawnFx(fx);
      }
      host.prevFxT[f.idx] = f.t;
    }
    for (let i = 0; i < N_FX; i++) if (!seen[i]) host.prevFxT[i] = -1;
    const frozen = snap.header.hitstop > 0.0001;
    const vdt = frozen ? 0 : dt;
    host.vfx.update(vdt);
  }

  // -------------------------------------------------------------------------
  // Accessibility live region
  // -------------------------------------------------------------------------
  let lastSr = '';
  function srClean(t) { return String(t || '').replace(/\.+$/, ''); }
  function skillName(id) { return SKILLS[id] ? SKILLS[id].name : 'ART'; }
  function buildSummary(snap) {
    const lv = snap.choices.lv;
    const arts = [];
    for (let i = 0; i < 3; i++) {
      const id = snap.player.skillId[i];
      if (id >= 0 && id < 32 && lv[id] > 0) {
        const s = SKILLS[id];
        const flow = 1 - 0.08 * Math.min(3, lv[25] || 0);
        const cd = s.cd * (1 - 0.12 * (lv[id] - 1)) * flow;
        arts.push(`${s.name} level ${lv[id]}, cooldown ${cd.toFixed(1)} seconds: ${srClean(s.desc)}`);
      }
    }
    const pass = [];
    for (let id = 0; id < SKILLS.length; id++) if (SKILLS[id].kind === 'passive' && lv[id] > 0) pass.push(`${SKILLS[id].name} level ${lv[id]}: ${srClean(SKILLS[id].desc)}`);
    const parts = [`Weapon ${WEAPONS[clamp(snap.player.weapon, 0, 2)].name}.`];
    parts.push(arts.length ? `Arts: ${arts.join('; ')}.` : 'No arts equipped.');
    parts.push(pass.length ? `Passives: ${pass.join('; ')}.` : 'No passives yet.');
    parts.push(`HP ${Math.max(0, Math.ceil(snap.player.hp))} of ${Math.round(snap.player.maxHp)}.`);
    return parts.join(' ');
  }
  const CONTROLS_SR = 'Controls: W A S D move, J light, K heavy, hold K cleave, Space dash, L parry, Q cast, F form, M map, Escape pause. 1 2 3 arts.';
  function srText() {
    const snap = host.snap;
    if (host.overlay === 'dojo') {
      const tip = TUTORIAL_TIPS[host.dojoPage] || TUTORIAL_TIPS[0];
      return `Dojo page ${host.dojoPage + 1} of ${TUTORIAL_TIPS.length}: ${tip[0]}. ${tip[1]}. Left and right change page, Enter next, Escape skip.`;
    }
    if (host.scene === 'title') {
      if (host.overlay === 'settings') return srSettings();
      if (host.overlay === 'mirror') return srMirror();
      if (host.overlay === 'confirm') return srConfirm();
      const it = host.titleItems[host.titleCursor] || { label: '' };
      return `KAGAMI 9.0 Blood Moon title menu. Selected: ${it.label}${it.sub ? ', ' + it.sub : ''}. Options: ${host.titleItems.map((i) => i.label).join(', ')}. Up and down move, Enter select.`;
    }
    if (host.scene === 'hub') {
      if (host.overlay === 'settings') return srSettings();
      if (host.overlay === 'mirror') return srMirror();
      const h = host.hub;
      if (h.msg) return `${h.msg.who}: ${h.msg.lines.join(' ')} Enter to close.`;
      const pl = pactLevel();
      const mf = host.meta.clears < 1 ? 'Moonfall is locked until the first clear.' : pl > 0 ? `Moonfall tier ${pl} is ON: foes have ${25 * pl} percent more health and Moon rewards are up ${25 * pl} percent.` : 'Moonfall is off.';
      return `Mirror Hall. ${host.meta.moon} Moon, ${host.meta.clears} clears, weapon ${WEAPONS[host.meta.weapon].name}. ${mf} ${h.near ? h.near.label + ' station in reach. Press Enter.' : 'Walk to a station: Mirror, Arsenal, Moonfall, Descent gate, Kiku.'} Escape returns to title.`;
    }
    if (host.scene === 'ending') {
      const e = host.endingInfo || {};
      return `Ending: The Moon Remembers. Time ${Math.floor((e.time || 0) / 60)} minutes ${Math.floor((e.time || 0) % 60)} seconds. Clears ${e.clears || 0}. Moon earned ${e.moon || 0}, total ${e.total || 0}. The sky remembers you. Press Enter to return to the Mirror Hall.`;
    }
    if (host.scene !== 'run' || !snap) return '';
    const h = snap.header, p = snap.player;
    if (host.dialogue) {
      const l = host.dialogue.lines[host.dialogue.i] || { who: '', text: '' };
      return `Dialogue, ${l.who}: ${l.text} Line ${host.dialogue.i + 1} of ${host.dialogue.lines.length}. Enter next, Escape skip.`;
    }
    if (host.overlay === 'pause') {
      return `Paused. Selected: ${(PAUSE_ITEMS[host.overlayCursor] || PAUSE_ITEMS[0]).label}. ${buildSummary(snap)} ${CONTROLS_SR} Up and down select, Enter confirm, Escape resume.`;
    }
    if (host.overlay === 'settings') return srSettings();
    if (host.overlay === 'mirror') return srMirror();
    if (host.overlay === 'confirm') return srConfirm();
    if (host.overlay === 'map') {
      const reg = REGIONS[clamp(h.region, 0, 2)];
      return `Route map. ${reg.act} ${reg.name}. Stage ${h.stage + 1} of 9${h.kind === 1 ? ', boss' : ', arena'}. Telegraph legend: gold is parryable, teal is ink, red hatch is dodge only. Press M or Escape to close.`;
    }
    if (h.runScene === RUN_SCENE.DEAD) {
      const d = host.deadInfo || {};
      return `You fell. Depth ${d.depth || 1} of 9. Press Enter to instantly retry this chamber (Moon pay forfeited), or Escape to bank ${d.pay || 0} Moon and return to the Mirror Hall.`;
    }
    if (h.runScene === RUN_SCENE.DRAFT) {
      const ch = snap.choices.draft;
      const list = ch.map((c, i) => `${i + 1}: ${skillName(c.id)}, ${c.nextRank <= 1 ? 'new' : 'level ' + c.nextRank}, ${srClean(SKILLS[c.id].desc)}`).join('. ');
      const sel = ch[clamp(host.draftCursor, 0, Math.max(0, ch.length - 1))];
      return `Boon draft. Selected: ${sel ? skillName(sel.id) : ''}. Choices: ${list}. Left and right move, Enter or 1 2 3 pick.`;
    }
    if (h.runScene === RUN_SCENE.SHOP) {
      const offers = snap.choices.shop.map((o) => `${o.type === 0 ? 'Petal tonic' : o.type === 2 ? 'Mystery boon' : skillName(o.id) + ' rank up'}, ${o.cost} gilt${o.sold ? ', sold' : ''}`).join('; ');
      const leave = host.shopCursor >= snap.choices.shopCount;
      return `Shop. ${h.gilt} gilt. Offers: ${offers}. Selected: ${leave ? 'Leave' : 'offer ' + (host.shopCursor + 1)}. Up and down select, Enter buy, Escape leave.`;
    }
    if (h.runScene === RUN_SCENE.EVENT) {
      const e = EVENTS[h.eventId] || EVENTS[0];
      const o = e.options[clamp(host.eventCursor, 0, 1)];
      return `Event: ${e.title}. ${e.speaker}: ${e.text} Selected: ${o.label}, ${o.desc}. Left and right change, Enter confirm.`;
    }
    if (h.runScene === RUN_SCENE.GATES) {
      const gs = snap.choices.gates.map((g) => `${GATES[g.type] ? GATES[g.type].label : 'GATE'}: ${GATES[g.type] ? GATES[g.type].sub : ''}`).join('; ');
      return `Room clear. Choose a gate: ${gs}. Walk into a ring for 0.25 seconds or press Enter inside it, or press 1 or 2.`;
    }
    if (h.kind === 1 && snap.boss.present) {
      const b = snap.boss, bd = BOSSES[h.region] || BOSSES[0];
      const pct = Math.max(0, Math.ceil((b.hp / Math.max(1, b.maxHp)) * 10) * 10);
      return `Boss ${bd.name}. Phase ${b.phase + 1}. HP ${pct} percent.${b.state === 5 ? ' Guard broken.' : ''} ${buildSummary(snap)}`;
    }
    return `Stage ${h.stage + 1} of 9. ${REGIONS[clamp(h.region, 0, 2)].name}. Wave ${h.wave + 1} of ${Math.max(1, h.waveCount)}. Enemies ${h.aliveEnemies}. HP ${Math.max(0, Math.ceil(p.hp))} of ${Math.round(p.maxHp)}. ${buildSummary(snap)}`;
  }
  function srSettings() {
    const rows = settingsRows();
    const sel = rows[host.settingsCursor] || rows[0];
    return `Settings. Selected: ${sel.label}${sel.value ? ', ' + sel.value : ''}${sel.locked ? ', locked by system reduced motion' : ''}. ${rows.map((r) => r.label + (r.value ? ' ' + r.value : '')).join(', ')}. Up and down select, Left and right change, Enter toggle, Escape back.`;
  }
  function srMirror() {
    const u = MIRROR_UPGRADES[host.mirrorCursor] || MIRROR_UPGRADES[0];
    const rank = host.meta[u.id] || 0;
    const cost = rank >= u.max ? 'maxed' : `costs ${u.costs[rank]} Moon`;
    return `Mirror of Night. ${host.meta.moon} Moon shards. Selected: ${u.name}, rank ${rank} of ${u.max}, ${u.desc}, ${cost}. Up and down select, Enter buy, Escape back.`;
  }
  function srConfirm() {
    const c = host.confirm || { title: 'Confirm', cursor: 0 };
    return `Confirm: ${srClean(c.title)}. ${c.sub ? srClean(c.sub) + '. ' : ''}Selected: ${c.cursor === 1 ? 'Yes' : 'No'}. Left and right change, Enter confirm, Escape cancel.`;
  }
  function updateAria(el) {
    if (!el) return;
    const txt = srText();
    if (txt && txt !== lastSr) { lastSr = txt; el.textContent = txt; }
    const overlay = host.overlay || (host.scene === 'run' && host.snap && host.snap.header.runScene === RUN_SCENE.DEAD ? 'dead' : '');
    document.body.dataset.scene = host.scene + (overlay ? '-' + overlay : '');
  }

  // -------------------------------------------------------------------------
  // Debug / test helpers exposed to main.js
  // -------------------------------------------------------------------------
  host.debug = {
    action: (a, arg) => core.action(a, arg),
    coreDebug: (cmd, a, b) => core.debug(cmd, a, b),
    forceStage: (stage) => {
      const r = { seed: 12345, weapon: host.meta.weapon | 0, stage: clamp(stage | 0, 0, 8), hp: curMaxHp(), maxHp: curMaxHp(), gilt: 0, moonBonus: 0, runTime: 0, slots: [null, null, null], passives: [] };
      saveRun(r); host.runSave = r; continueRun();
    },
    grantSkill: (id, lv = 1) => core.debug(5, id, lv),
    killAll: () => core.debug(1, 0, 0),
    forceClear: () => core.debug(2, 0, 0),
    damageBoss: (dmg) => core.debug(3, dmg, 0),
    setHp: (hp) => core.debug(4, hp, 0),
    setGilt: (g) => core.debug(8, g, 0),
    skipBossPhase: () => core.debug(7, 0, 0),
    nextStage: () => core.debug(10, 0, 0),
    clearCds: () => core.debug(9, 0, 0),
    setBloom: () => core.debug(12, 0, 0),
    restartStage,
    goTitle, goHub, beginRun, continueRun,
  };

  host.updateAria = updateAria;
  host.srText = srText;
  host.prepareFrame = prepareFrame;
  host.tick = tick;
  buildTitleItems();
  syncMusic();

  return host;
}
