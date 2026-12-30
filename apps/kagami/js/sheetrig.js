// KAGAMI 9.0 actor renderer — CC0 Sengoku Pixel Pack sprite sheets.
//
// Drop-in replacement for rig.js: exports the same drawActor(ctx, kind, x, y,
// pose) contract used by render.js (title banner, hub, run actors, dev tests).
// If a sheet is still loading (or missing) it falls back to the procedural rig
// so the game never draws nothing.
//
// Sheet provenance: assets/sengoku/ (willYEE, CC0 1.0 Universal; author
// discloses AI-assisted base images cut/cleaned/aligned into sheets).

import { drawActor as drawFallbackRig } from './rig.js';
import { SENGOKU_SHEETS } from './art/sengoku-manifest.js';

export const RIG_KINDS = ['hina', 'thief', 'sumi', 'chochin', 'kasa', 'koi', 'oni', 'nekomata', 'tengu', 'bell_widow', 'ink_crane'];
export const RIG_CLIPS = {
  hina: ['idle', 'run', 'light1', 'light2', 'light3', 'heavy', 'cleave', 'dashatk', 'cast', 'parry', 'dash', 'hurt', 'flip', 'dead', 'charge'],
  thief: ['idle', 'run', 'light1', 'light2', 'light3', 'heavy', 'cleave', 'dashatk', 'cast', 'parry', 'dash', 'hurt', 'flip', 'dead', 'charge', 'counter', 'intro', 'tell', 'phaseShift', 'break'],
  yokai: ['rise', 'chase', 'windup', 'strike', 'recover', 'stun', 'dead'],
  kasa: ['rise', 'chase', 'windup', 'strike', 'recover', 'stun', 'dead', 'shield', 'guard'],
  boss: ['intro', 'idle', 'tell', 'strike', 'recover', 'phaseShift', 'break', 'dead'],
};

// ---------------------------------------------------------------------------
// Asset registry
// ---------------------------------------------------------------------------
const IMGS = {};
const loaded = {};
for (const [key, def] of Object.entries(SENGOKU_SHEETS)) {
  IMGS[key] = { ...def, key, img: null, ready: false, ax: null, ay: null, err: false };
}
for (const sh of Object.values(IMGS)) {
  const img = new Image();
  img.decoding = 'sync';
  sh.img = img;
  img.onload = () => {
    if (img.naturalWidth <= 0) return;
    sh.ready = true;
    if (sh.bx != null) { sh.ax = sh.bx; sh.ay = sh.fy; }
    loaded[sh.key] = true;
  };
  img.onerror = () => { sh.err = true; };
  img.src = sh.src;
}

// Round 12 custom attack strips: RD Flow 64 generated poses (local, outputs
// ours — see assets/rdflow/CREDITS.md). Each falls back to the pack strip.
function registerCustom(key, file, cw, ch, frames, ax, ay) {
  const sh = { key, cw, ch, frames, fps: 8, loop: false, img: null, ready: false, ax, ay, err: false };
  IMGS[key] = sh;
  const img = new Image();
  img.decoding = 'sync';
  sh.img = img;
  img.onload = () => { if (img.naturalWidth > 0) { sh.ready = true; loaded[sh.key] = true; } };
  img.onerror = () => { sh.err = true; };
  img.src = './assets/sengoku/characters/' + file;
}
registerCustom('miko_attack2', 'custom_miko_attack.png', 104, 120, 8, 52, 112);
registerCustom('miko_run2', 'custom_miko_run.png', 80, 104, 12, 40, 96);
IMGS.miko_run2.fps = 27;
registerCustom('custom_sumi_attack', 'custom_sumi_attack.png', 96, 104, 12, 48, 96);
registerCustom('custom_neko_attack', 'custom_neko_attack.png', 104, 112, 12, 52, 104);
registerCustom('custom_oni_attack', 'custom_oni_attack.png', 96, 112, 12, 48, 104);
registerCustom('custom_cho_attack', 'custom_cho_attack.png', 88, 104, 12, 44, 96);
registerCustom('custom_koi_attack', 'custom_koi_attack.png', 104, 112, 12, 52, 104);
registerCustom('custom_kasa_attack', 'custom_kasa_attack.png', 88, 112, 12, 44, 104);
registerCustom('custom_tengu_attack', 'custom_tengu_attack.png', 88, 104, 12, 44, 96);
registerCustom('custom_widow_attack', 'custom_widow_attack.png', 96, 112, 12, 48, 104);
registerCustom('custom_crane_attack', 'custom_crane_attack.png', 176, 192, 12, 88, 184);
registerCustom('custom_thiefh_attack', 'custom_thiefh_attack.png', 176, 192, 12, 88, 184);
registerCustom('custom_thieff_attack', 'custom_thieff_attack.png', 192, 200, 12, 96, 192);
const CUST_YOKAI = { sumi: 'custom_sumi_attack', nekomata: 'custom_neko_attack', oni: 'custom_oni_attack', chochin: 'custom_cho_attack', koi: 'custom_koi_attack', kasa: 'custom_kasa_attack', tengu: 'custom_tengu_attack' };

export function preloadSprites(timeout = 9000) {
  const waits = Object.values(IMGS).map((sh) => new Promise((resolve) => {
    if (sh.ready || sh.err) return resolve();
    let done = false;
    const fin = () => { if (!done) { done = true; resolve(); } };
    const t = setTimeout(fin, timeout);
    sh.img.addEventListener('load', () => { clearTimeout(t); fin(); }, { once: true });
    sh.img.addEventListener('error', () => { clearTimeout(t); fin(); }, { once: true });
  }));
  return Promise.all(waits);
}

export function sheetsReady() {
  return Object.keys(SENGOKU_SHEETS).every((k) => IMGS[k] && IMGS[k].ready);
}

// ---------------------------------------------------------------------------
// Actors
// ---------------------------------------------------------------------------
// face: which way the source sheet faces (+1 right, -1 left).
// scale: integer pixel scale applied to the sheet.
const ACTORS = {
  hina: { set: 'miko', face: 1, scale: 0.6, shadow: 6 },
  sumi: { set: 'kamaitachi', face: -1, scale: 0.6, shadow: 8, eliteHue: 238 },
  chochin: { set: 'chochin', face: -1, scale: 0.6, shadow: 6, eliteSet: 'chochin_e' },
  kasa: { set: 'kasa', face: -1, scale: 0.6, shadow: 6, eliteHue: 246 },
  koi: { set: 'kitsune', face: -1, scale: 0.6, shadow: 6, eliteSet: 'kitsune_e' },
  oni: { set: 'oni', face: -1, scale: 0.6, shadow: 8, eliteSet: 'oni_e' },
  nekomata: { set: 'bakeneko', face: -1, scale: 0.6, shadow: 8, eliteHue: 250 },
  tengu: { set: 'tengu', face: -1, scale: 0.6, shadow: 8, eliteHue: 205 },
  bell_widow: { set: 'jorogumo', face: -1, scale: 1.2, shadow: 20, boss: true },
  ink_crane: { set: 'daitengu', face: -1, scale: 0.68, shadow: 14, boss: true },
  thief: { set: 'tamamo_h', setP2: 'tamamo_f', face: -1, scale: 0.68, shadow: 12, boss: true },
  kiku: { set: 'kitsune_e', face: -1, scale: 0.6, shadow: 6 },
};

// Boss moveId -> which attack sheet carries the wind-up (tell) and strike.
const BOSS_MOVES = {
  bell_widow: { 0: 'attack', 1: 'attack', 2: 'attack', 3: 'attack', 4: 'attack', 5: 'attack', 6: 'attack' },
  ink_crane: { 0: 'attack_a', 1: 'attack_b', 2: 'special', 3: 'attack_a', 4: 'special', 5: 'special', 6: 'special' },
  thief: { 0: 'attack_a', 1: 'attack_a', 2: 'attack_b', 3: 'idle', 4: 'attack_a', 5: 'special', 6: 'attack_a' },
};

const OFFHAND = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// Per-frame white silhouette cache (hit flash) and transformed sheet caches.
const _flashCache = new Map();
const _tintCache = new Map();
const _inkCache = new Map();

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

function loopFrame(sh, t) {
  const f = Math.floor((t || 0) * sh.fps) % sh.frames;
  return f < 0 ? 0 : f;
}
function progressFrame(sh, t, dur, from = 0) {
  const u = dur > 0 ? clamp01(t / dur) : 0;
  const n = Math.max(1, sh.frames - from);
  return Math.min(sh.frames - 1, from + Math.min(n - 1, Math.floor(u * n)));
}

// Anchor (feet / body column) of a mob or boss sheet, derived from its idle
// sheet's first frame: bottom-most opaque pixels define the ground contact.
function charAnchor(setName) {
  const idle = IMGS[`${setName}_idle`];
  if (!idle) return { ax: 0, ay: 0 };
  if (idle.ax != null) return idle;
  if (!idle.ready) return null;
  const c = OFFHAND(idle.cw, idle.ch);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = false;
  g.drawImage(idle.img, 0, 0, idle.cw, idle.ch, 0, 0, idle.cw, idle.ch);
  let data;
  try { data = g.getImageData(0, 0, idle.cw, idle.ch).data; } catch { idle.ax = idle.cw / 2; idle.ay = idle.ch - 2; idle.topH = idle.ay * 0.9; return idle; }
  const w = idle.cw, h = idle.ch;
  let bottom = -1, topY = h;
  for (let y = h - 1; y >= 0 && bottom < 0; y--) {
    let cnt = 0;
    for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 24) cnt++;
    if (cnt >= 2) bottom = y;
  }
  for (let y = 0; y < h; y++) {
    let cnt = 0;
    for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 24) cnt++;
    if (cnt >= 1) { topY = y; break; }
  }
  if (bottom < 0) { idle.ax = w / 2; idle.ay = h - 2; idle.topH = idle.ay * 0.9; return idle; }
  const top = Math.max(0, bottom - 4);
  let sx = 0, n = 0;
  for (let y = top; y <= bottom; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 24) { sx += x; n++; }
    }
  }
  idle.ax = n ? Math.round(sx / n) + 0.5 : w / 2;
  idle.ay = bottom + 1;
  idle.topH = Math.max(16, idle.ay - topY);
  return idle;
}

// Cached full-sheet transform (elite hue shift / ink form).
function transformedSheet(sh, kind, mode) {
  const cache = mode === 'ink' ? _inkCache : _tintCache;
  const ck = `${kind}:${mode}:${sh.key}`;
  let hit = cache.get(ck);
  if (hit) return hit;
  const c = OFFHAND(sh.img.naturalWidth || sh.cw * sh.frames, sh.img.naturalHeight || sh.ch);
  const g = c.getContext('2d', { willReadFrequently: mode === 'ink' });
  g.imageSmoothingEnabled = false;
  if (mode === 'ink') {
    g.drawImage(sh.img, 0, 0);
    try {
      const id = g.getImageData(0, 0, c.width, c.height);
      const d = id.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 8) continue;
        const r = d[i], gg = d[i + 1], b = d[i + 2];
        if (r > 62 && r > gg * 1.34 && r > b * 1.28) {
          // vermilion / maroon cloth -> deep indigo-violet, keeping shading
          d[i] = Math.min(255, r * 0.42 + 24);
          d[i + 1] = Math.min(255, gg * 0.55 + 16);
          d[i + 2] = Math.min(255, r * 0.58 + 46);
        } else if (r > 130 && r > b * 1.62 && gg > b * 1.38) {
          // gold / warm trim -> jade / moon-teal
          d[i] = Math.min(255, r * 0.34);
          d[i + 1] = Math.min(255, gg * 0.92);
          d[i + 2] = Math.min(255, b * 0.75 + 70);
        }
      }
      g.putImageData(id, 0, 0);
    } catch { /* tainted canvas: plain sheet */ }
  } else {
    // elite hue shift (cursed violet / jade variants for kinds without a pack colourway)
    const hue = mode === 'elite' ? (ACTORS[kind].eliteHue || 230) : 230;
    try {
      g.filter = `hue-rotate(${hue}deg) saturate(1.18) brightness(0.96)`;
      g.drawImage(sh.img, 0, 0);
      g.filter = 'none';
    } catch { g.drawImage(sh.img, 0, 0); }
  }
  cache.set(ck, c);
  return c;
}

const _silCache = new Map();
function silhouetteFrame(sh, frame, hex) {
  const key = `${sh.key}:${frame}:${hex}`;
  let hit = _silCache.get(key);
  if (hit) return hit;
  const c = OFFHAND(sh.cw, sh.ch);
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(sh.img, frame * sh.cw, 0, sh.cw, sh.ch, 0, 0, sh.cw, sh.ch);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = hex;
  g.fillRect(0, 0, sh.cw, sh.ch);
  _silCache.set(key, c);
  return c;
}

function flashFrame(sh, frame) {
  const key = `${sh.key}:${frame}`;
  let hit = _flashCache.get(key);
  if (hit) return hit;
  const c = OFFHAND(sh.cw, sh.ch);
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(sh.img, frame * sh.cw, 0, sh.cw, sh.ch, 0, 0, sh.cw, sh.ch);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#fff4e2';
  g.fillRect(0, 0, sh.cw, sh.ch);
  _flashCache.set(key, c);
  return c;
}

// ---------------------------------------------------------------------------
// Clip -> sheet + frame
// ---------------------------------------------------------------------------
function pick(kind, pose) {
  const def = ACTORS[kind];
  if (!def) return null;
  const clip = pose.clip || 'idle';
  const t = pose.t || 0;
  const dur = pose.dur || 0;
  const time = pose.time || 0;
  const shOf = (set, anim) => IMGS[`${set}_${anim}`] || IMGS[`${set}_idle`];

  if (kind === 'hina') {
    // Round 8: pose-driven attack animation. Every move reads as
    // anticipation (frame 0 raise) -> whip contact (frame 1/2) -> held key
    // pose -> guard recovery (frame 3), with the dash-strike reusing the
    // dash lean so it launches out of the dash at speed.
    const atkFrames = ['light1', 'light2', 'light3', 'heavy', 'cleave', 'dashatk'];
    switch (clip) {
      case 'run': {
        const rsh = IMGS.miko_run2 && IMGS.miko_run2.ready ? IMGS.miko_run2 : IMGS.miko_walk;
        return { sh: rsh, f: loopFrame(rsh, t) };
      }
      case 'light1': case 'light2': case 'light3': case 'heavy': case 'cleave': case 'dashatk': {
        const PH = { light1: [0.080, 0.155, 0.28], light2: [0.080, 0.150, 0.30], light3: [0.105, 0.200, 0.42], heavy: [0.190, 0.300, 0.52], cleave: [0.160, 0.280, 0.56], dashatk: [0.050, 0.150, 0.34] }[clip];
        const a0 = pose.atkAct0 > 0 ? pose.atkAct0 : PH[0];
        const a1 = pose.atkAct1 > a0 ? pose.atkAct1 : PH[1];
        const d = dur || PH[2];
        const atkSh = IMGS.miko_attack2 && IMGS.miko_attack2.ready ? IMGS.miko_attack2 : IMGS.miko_attack;
        const custom = atkSh.key === 'miko_attack2';
        if (clip === 'dashatk') {
          if (t <= a1 + (d - a1) * 0.62) return { sh: IMGS.miko_dash, f: 1 };
          return { sh: atkSh, f: custom ? 7 : 3 };
        }
        if (custom) {
          // 8-frame timeline: crouch -> raise -> thrust-mid -> thrust -> follow
          // -> sweep -> sweep-recover -> guard.
          if (t < a0) return { sh: atkSh, f: t < a0 * 0.45 ? 0 : 1 };
          const holdEnd = a1 + (d - a1) * 0.38;
          if (clip === 'light1') {
            if (t <= holdEnd) return { sh: atkSh, f: t < a0 + (a1 - a0) * 0.3 ? 2 : 3 };
            return { sh: atkSh, f: t < a1 + (d - a1) * 0.62 ? 4 : 7 };
          }
          if (clip === 'cleave') {
            if (t <= holdEnd) return { sh: atkSh, f: t < a0 + (a1 - a0) * 0.4 ? 3 : (t < a1 + (d - a1) * 0.2 ? 4 : 5) };
            return { sh: atkSh, f: 7 };
          }
          if (t <= holdEnd) return { sh: atkSh, f: 5 };
          return { sh: atkSh, f: t < a1 + (d - a1) * 0.62 ? 6 : 7 };
        }
        if (t < a0) return { sh: atkSh, f: 0 };
        const strikeF = (clip === 'light1' || clip === 'cleave') ? 1 : 2;
        if (t <= a1 + (d - a1) * 0.38) return { sh: atkSh, f: strikeF };
        return { sh: atkSh, f: 3 };
      }
      case 'dash':
        return { sh: IMGS.miko_dash, f: (t || 0) < 0.035 ? 0 : 1 };
      case 'flip':
        return { sh: IMGS.miko_idle, f: 0 };
      case 'cast':
        return { sh: IMGS.miko_cast, f: progressFrame(IMGS.miko_cast, t, dur || 0.18) };
      case 'parry':
        // hold the talisman ward ring (cast strip frame 0) instead of the
        // pack block strip's pale slab; a successful parry adds ward_barrier FX
        return { sh: IMGS.miko_cast, f: 0 };
      case 'hurt':
        return { sh: IMGS.miko_hurt, f: Math.min(IMGS.miko_hurt.frames - 1, Math.floor(clamp01(t / (dur || 0.2)) * IMGS.miko_hurt.frames)) };
      case 'dead':
        return { sh: IMGS.miko_death, f: progressFrame(IMGS.miko_death, t, dur || 0.8) };
      case 'charge': {
        const cs = IMGS.miko_attack2 && IMGS.miko_attack2.ready ? IMGS.miko_attack2 : IMGS.miko_attack;
        return { sh: cs, f: cs.key === 'miko_attack2' ? 1 : 0 };
      }
      default:
        return { sh: IMGS.miko_idle, f: loopFrame(IMGS.miko_idle, t || time) };
    }
  }

  // Yokai share the pack's mob layout: idle / move / attack / hurt / death.
  if (!def.boss) {
    const set = (pose.elite && def.eliteSet) ? def.eliteSet : def.set;
    // Round 12b custom denser attack strips (crouch/rear/strike/recover) for
    // sumi/nekomata/oni; elites with pack colourways keep the pack strip.
    const custKey = CUST_YOKAI[kind] || null;
    const cust = custKey && IMGS[custKey] && IMGS[custKey].ready && !(pose.elite && def.eliteSet) ? IMGS[custKey] : null;
    switch (clip) {
      case 'rise':
        return { sh: shOf(set, 'idle'), f: loopFrame(shOf(set, 'idle'), t || time) };
      case 'chase': {
        const mv = shOf(set, 'move') || shOf(set, 'idle');
        return { sh: mv, f: loopFrame(mv, t || time) };
      }
      case 'windup': {
        // Two-stage tell: idle settle/breath, then coil pose (attack f0).
        // Custom strips: crouch (f0) -> rear-up (f1).
        const sd = Math.max(0.01, pose.stateDur || dur || 0.4);
        const u = clamp01((pose.stateT || 0) / sd);
        if (cust) return { sh: cust, f: Math.min(5, Math.floor(u * 6)) };
        if (u < 0.32) { const id = shOf(set, 'idle'); return { sh: id, f: loopFrame(id, (pose.time || 0) * 0.53) }; }
        const at = shOf(set, 'attack');
        return { sh: at, f: 0 };
      }
      case 'strike': {
        const sd = Math.max(0.01, pose.stateDur || dur || 0.22);
        const u = clamp01((pose.stateT || 0) / sd);
        if (cust) return { sh: cust, f: u < 0.18 ? 5 : u < 0.5 ? 6 : u < 0.8 ? 7 : 8 };
        const at = shOf(set, 'attack');
        const dd = dur || sd;
        return { sh: at, f: u < 0.62 ? progressFrame(at, (u / 0.62) * dd, dd, 1) : at.frames - 1 };
      }
      case 'recover': {
        if (cust) { const sd = Math.max(0.01, pose.stateDur || dur || 0.6); const u = clamp01((pose.stateT || 0) / sd); return { sh: cust, f: u < 0.4 ? 9 : u < 0.75 ? 10 : 11 }; }
        const at = shOf(set, 'attack');
        return { sh: at, f: at.frames - 1 };
      }
      case 'stun': {
        const id = shOf(set, 'idle');
        return { sh: id, f: 0 };
      }
      case 'dead': {
        const dt = shOf(set, 'death');
        return { sh: dt, f: progressFrame(dt, t, dur || 0.5) };
      }
      default: {
        const id = shOf(set, 'idle');
        return { sh: id, f: loopFrame(id, t || time) };
      }
    }
  }

  // Bosses: idle / move / attack_a / attack_b / special / hurt / death.
  const isThief = kind === 'thief';
  const p2 = (def.setP2 && ((pose.phase | 0) >= 1 || pose.enraged)) ? def.setP2 : null;
  // Tamamo fox form only has the fox sheets; human form when not enraged.
  const set = isThief ? (p2 || def.set) : def.set;
  const mvMap = BOSS_MOVES[kind] || {};
  const atk = shOf(set, mvMap[pose.moveId | 0] || 'attack_a');
  const bossCustKey = kind === 'bell_widow' ? 'custom_widow_attack' : kind === 'ink_crane' ? 'custom_crane_attack' : (p2 ? 'custom_thieff_attack' : 'custom_thiefh_attack');
  const bcust = IMGS[bossCustKey] && IMGS[bossCustKey].ready ? IMGS[bossCustKey] : null;
  switch (clip) {
    case 'tell': {
      const sd = Math.max(0.01, pose.stateDur || dur || 0.5);
      const u = clamp01((pose.stateT || 0) / sd);
      if (u < 0.30) { const id = shOf(set, 'idle'); return { sh: id, f: loopFrame(id, (pose.time || 0) * 0.53) }; }
      if (bcust) return { sh: bcust, f: Math.min(5, Math.floor(((u - 0.3) / 0.7) * 6)) };
      return { sh: atk, f: 0 };
    }
    case 'strike': {
      const sd = Math.max(0.01, pose.stateDur || dur || 0.28);
      const u = clamp01((pose.stateT || 0) / sd);
      if (bcust) return { sh: bcust, f: u < 0.2 ? 5 : u < 0.5 ? 6 : u < 0.8 ? 7 : 8 };
      const dd = dur || sd;
      return { sh: atk, f: u < 0.70 ? progressFrame(atk, (u / 0.70) * dd, dd, 1) : atk.frames - 1 };
    }
    case 'recover': {
      if (bcust) { const sd = Math.max(0.01, pose.stateDur || dur || 0.6); const u = clamp01((pose.stateT || 0) / sd); return { sh: bcust, f: u < 0.4 ? 9 : u < 0.75 ? 10 : 11 }; }
      return { sh: atk, f: atk.frames - 1 };
    }
    case 'phaseShift': {
      const sp = shOf(set, 'special');
      return { sh: sp, f: progressFrame(sp, t, dur || 0.5) };
    }
    case 'break':
      return { sh: shOf(set, 'idle'), f: 0 };
    case 'dead': {
      const dt = shOf(set, 'death');
      return { sh: dt, f: progressFrame(dt, t, dur || 1.0) };
    }
    case 'counter':
      return { sh: shOf(set, 'idle'), f: 0 };
    case 'intro':
    case 'idle':
    default: {
      const id = shOf(set, 'idle');
      return { sh: id, f: loopFrame(id, t || time) };
    }
  }
}

// ---------------------------------------------------------------------------
// Public draw
// ---------------------------------------------------------------------------
export function drawActor(ctx, kind, x, y, pose = {}) {
  const def = ACTORS[kind];
  if (!def) { drawFallbackRig(ctx, kind, x, y, pose); return; }
  // Elite bosses don't use the elite flag; the run passes it only for yokai.
  const chosen = pick(kind, pose);
  if (!chosen || !chosen.sh || !chosen.sh.ready) {
    if (kind !== 'kiku') drawFallbackRig(ctx, kind, x, y, pose);
    return;
  }

  // Resolve per-character anchor (mobs/bosses auto-derived from idle frame).
  let ax = chosen.sh.ax, ay = chosen.sh.ay;
  if (ax == null) {
    const a = charAnchor(kind === 'thief' && chosen.sh.key.startsWith('tamamo_f') ? 'tamamo_f' : def.set);
    if (!a) { drawFallbackRig(ctx, kind, x, y, pose); return; }
    ax = a.ax != null ? a.ax : chosen.sh.cw / 2;
    ay = a.ay != null ? a.ay : chosen.sh.ch - 2;
  }

  const alpha = pose.alpha == null ? 1 : pose.alpha;
  if (alpha <= 0.01) return;
  const ps = pose.scale == null ? 1 : pose.scale;
  const s = def.scale * (ps >= 1.35 ? 2 : 1);
  const pairSet = kind === 'thief' && chosen.sh.key.startsWith('tamamo_f') ? 'tamamo_f' : def.set;
  // Boss-safe framing: never let a tall boss sprite slide under the boss HP
  // panel; when it would, the sprite (and its shadow) settle just below it.
  let clampY = 0;
  if (pose.safeTop != null) {
    const idle = IMGS[`${pairSet}_idle`];
    const topH = (idle && idle.topH) || (ay * 0.92);
    const minY = Math.ceil(pose.safeTop + topH * s);
    if (y < minY) clampY = minY - y;
  }
  const dirX = pose.dirX || 0;
  const want = Math.abs(dirX) > 0.08 ? Math.sign(dirX) : (pose.face ? Math.sign(pose.face) : (pose.dirY || 0));
  // facing: use explicit horizontal aim when present, else stored face, else flip by dy (small bias)
  let facing = Math.abs(dirX) > 0.08 ? Math.sign(dirX) : (pose.face ? Math.sign(pose.face) : 1);
  if (!want && pose.dirY) facing = 1;
  const flip = (def.face * facing) < 0;

  // Elite / ink form transforms
  let sheetCanvas = null;
  if (kind === 'hina' && (pose.form | 0) === 1) sheetCanvas = transformedSheet(chosen.sh, kind, 'ink');
  else if (!def.boss && pose.elite && !def.eliteSet && def.eliteHue) sheetCanvas = transformedSheet(chosen.sh, kind, 'elite');

  // Round 8 pose offsets/rotation/squash: applied around the feet anchor so
  // wind-ups lean back, strikes snap forward, and dashes stretch along travel.
  const offX = pose.offX || 0, offY = pose.offY || 0;
  const rot = pose.rot || 0;
  const sx = pose.sx == null ? 1 : pose.sx;
  const sy = pose.sy == null ? 1 : pose.sy;
  const shadowK = pose.shadowK == null ? 1 : pose.shadowK;
  const gx = Math.round(x), gy = Math.round(y + clampY);
  const rx = Math.round(x + offX), ry = Math.round(y + clampY + offY);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = false;

  // soft ground contact shadow (anchored on the ground, not the bobbing sprite)
  if (def.shadow && pose.clip !== 'dead' && pose.shadow !== false && !pose.silhouette) {
    const shW = Math.max(3, def.shadow * shadowK);
    ctx.fillStyle = 'rgba(4,6,14,0.42)';
    ctx.beginPath();
    ctx.ellipse(gx, gy - 1, shW, Math.max(2, shW * 0.32), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.translate(rx, ry);
  if (rot) ctx.rotate(rot);
  if (s !== 1 || sx !== 1 || sy !== 1) ctx.scale((flip ? -s : s) * sx, s * sy);
  else if (flip) ctx.scale(-1, 1);
  const px = chosen.f * chosen.sh.cw;
  if (pose.silhouette) {
    const sc = silhouetteFrame(chosen.sh, chosen.f, pose.silhouette);
    ctx.drawImage(sc, 0, 0, chosen.sh.cw, chosen.sh.ch, -ax, -ay, chosen.sh.cw, chosen.sh.ch);
  } else if (sheetCanvas) {
    // transformed sheet: same cell layout as the source strip
    ctx.drawImage(sheetCanvas, px, 0, chosen.sh.cw, chosen.sh.ch, -ax, -ay, chosen.sh.cw, chosen.sh.ch);
  } else {
    ctx.drawImage(chosen.sh.img, px, 0, chosen.sh.cw, chosen.sh.ch, -ax, -ay, chosen.sh.cw, chosen.sh.ch);
  }
  const hf = clamp01(pose.hitFlash || 0);
  if (hf > 0.02 && !pose.silhouette) {
    const fc = flashFrame(chosen.sh, chosen.f);
    ctx.globalAlpha = alpha * Math.min(1, hf);
    ctx.drawImage(fc, 0, 0, chosen.sh.cw, chosen.sh.ch, -ax, -ay, chosen.sh.cw, chosen.sh.ch);
  }
  ctx.restore();
}

export function drawActorPreview(ctx, kind, x, y, pose) { drawActor(ctx, kind, x, y, pose); }

export function sheetActorInfo() {
  const out = {};
  for (const k of Object.keys(ACTORS)) out[k] = { ready: Object.keys(SENGOKU_SHEETS).some((s) => s.startsWith(ACTORS[k].set + '_') && IMGS[s].ready) };
  return out;
}

export default { drawActor, drawActorPreview, preloadSprites, sheetsReady, RIG_KINDS, RIG_CLIPS };
