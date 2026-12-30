// KAGAMI sprite manifest: wraps every baked frame with lazy tint copies and a
// lazy pixel-dissolve set, and exposes flat aliases for labs / docs.

import { PAL } from './core.js';
import { makeTint } from './art.js';
import { buildHinaAnimSet } from './hina.js';
import { buildYokaiFrames } from './enemies-art.js';
import { buildBossFrames } from './boss-art.js';
import { buildIcons } from './icons.js';

const TINT_COLORS = {
  white: PAL.paper, warm: PAL.verm4, cool: PAL.steel3, pink: PAL.petal3,
  gold: PAL.amber4, jade: PAL.fox3, dark: PAL.night0, flash: '#ffe2b8',
};

function wrapFrame(raw) {
  const canvas = raw.canvas;
  const spr = { canvas, w: canvas.width, h: canvas.height, ax: raw.ax, ay: raw.ay };
  for (const [name, col] of Object.entries(TINT_COLORS)) {
    let cached = null;
    Object.defineProperty(spr, name, {
      get() { if (!cached) cached = makeTint(canvas, col); return cached; },
      enumerable: false,
    });
  }
  return spr;
}

function mapAnim(rawAnim) {
  const out = {};
  for (const [key, frames] of Object.entries(rawAnim)) out[key] = frames.map(wrapFrame);
  return out;
}

function hash2(x, y) {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

// 5-step pixel dissolve for deaths: chunks of 2x2 pixels are chewed away in a
// stable order, so the body breaks into ink/petal crumbs instead of fading.
export function getDissolve(spr) {
  if (spr._dissolve) return spr._dissolve;
  const src = spr.canvas;
  const w = src.width, h = src.height;
  const sg = src.getContext('2d', { willReadFrequently: true });
  const img = sg.getImageData(0, 0, w, h);
  const d = img.data;
  const cuts = [0.86, 0.68, 0.5, 0.32, 0.16];
  const frames = cuts.map((cut) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    const out = g.createImageData(w, h);
    const o = out.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (d[i + 3] === 0) continue;
        const v = hash2(x >> 1, y >> 1);
        if (v < cut) continue;
        o[i] = d[i]; o[i + 1] = d[i + 1]; o[i + 2] = d[i + 2]; o[i + 3] = 255;
      }
    }
    g.putImageData(out, 0, 0);
    return c;
  });
  spr._dissolve = frames;
  return frames;
}

let cached = null;
export function resetSprites() { cached = null; }

export function getSprites() {
  if (cached) return cached;
  const hinaRaw = buildHinaAnimSet();
  const yokaiRaw = buildYokaiFrames();
  const bossRaw = buildBossFrames();

  const anim = {};
  anim.hina_sakura = mapAnim(hinaRaw.sakura);
  anim.hina_ink = mapAnim(hinaRaw.ink);
  const thief = mapAnim(hinaRaw.thief);
  if (!thief.atk3) thief.atk3 = thief.atk1;
  if (!thief.heavy) thief.heavy = thief.atk1;
  if (!thief.cleave) thief.cleave = thief.atk1;
  if (!thief.dashatk) thief.dashatk = thief.atk1;
  if (!thief.parry) thief.parry = thief.cast;
  if (!thief.flip) thief.flip = thief.cast;
  if (!thief.hurt) thief.hurt = thief.idle;
  if (!thief.dash) thief.dash = thief.run;
  anim.thief = thief;
  anim.chochin = mapAnim(yokaiRaw.chochin);
  anim.kasa = mapAnim(yokaiRaw.kasa);
  anim.sumi = mapAnim(yokaiRaw.sumi);
  anim.koi = mapAnim(yokaiRaw.koi);
  anim.oni = mapAnim(yokaiRaw.oni);
  if (yokaiRaw.tengu) anim.tengu = mapAnim(yokaiRaw.tengu);
  if (yokaiRaw.nekomata) anim.nekomata = mapAnim(yokaiRaw.nekomata);
  anim.bell_widow = mapAnim(bossRaw.bell_widow);
  anim.bell_widow_rage = mapAnim(bossRaw.bell_widow_rage);
  anim.ink_crane = mapAnim(bossRaw.ink_crane);
  anim.ink_crane_rage = mapAnim(bossRaw.ink_crane_rage);

  const spr = {};
  for (const [group, set] of Object.entries(anim)) {
    for (const [key, frames] of Object.entries(set)) {
      spr[`${group}_${key}`] = frames[0];
    }
  }
  // Named aliases used by older call sites, the art lab and the renderer.
  const first = (group, key) => anim[group][key][0];
  const contact = (group) => {
    const a = anim[group].atk1;
    return a.length >= 7 ? a[3] : a[Math.min(1, a.length - 1)];
  };
  const dashFrame = (group) => anim[group].dash ? anim[group].dash[0] : anim[group].run[0];
  Object.assign(spr, {
    chochin: first('chochin', 'idle'), chochin_open: first('chochin', 'windup'),
    kasa: first('kasa', 'idle'), kasa_open: first('kasa', 'open'),
    sumi: first('sumi', 'idle'), koi: first('koi', 'idle'), oni: first('oni', 'idle'),
    tengu: yokaiRaw.tengu ? first('tengu', 'idle') : undefined, nekomata: yokaiRaw.nekomata ? first('nekomata', 'idle') : undefined,
    bell_widow: first('bell_widow', 'idle'), bell_widow_rage: first('bell_widow_rage', 'idle'),
    ink_crane: first('ink_crane', 'fly'), ink_crane_rage: first('ink_crane_rage', 'fly'),
    thief_idle: first('thief', 'idle'), thief_attack: contact('thief'),
    hina_sakura_idle: first('hina_sakura', 'idle'), hina_sakura_run: first('hina_sakura', 'run'),
    hina_sakura_dash: dashFrame('hina_sakura'), hina_sakura_attack: contact('hina_sakura'), hina_sakura_cast: first('hina_sakura', 'cast'),
    hina_sakura_hurt: first('hina_sakura', 'hurt'),
    hina_ink_idle: first('hina_ink', 'idle'), hina_ink_run: first('hina_ink', 'run'),
    hina_ink_dash: dashFrame('hina_ink'), hina_ink_attack: contact('hina_ink'), hina_ink_cast: first('hina_ink', 'cast'),
    hina_ink_hurt: first('hina_ink', 'hurt'),
  });

  cached = { spr, anim, icons: buildIcons() };
  return cached;
}
