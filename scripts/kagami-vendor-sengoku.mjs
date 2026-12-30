// Vendor a selected subset of the CC0 Sengoku Pixel Pack (willYEE) into
// apps/kagami/assets/sengoku/ and generate the JS manifest.
// usage: node scripts/kagami-vendor-sengoku.mjs /path/to/Sengoku_Pixel_Pack
import fs from 'node:fs';
import path from 'node:path';

const srcRoot = process.argv[2];
if (!srcRoot) { console.error('usage: node scripts/kagami-vendor-sengoku.mjs <pack-root>'); process.exit(1); }
const here = path.dirname(new URL(import.meta.url).pathname);
const repo = path.resolve(here, '..');
const destRoot = path.join(repo, 'apps/kagami/assets/sengoku');
const pack = JSON.parse(fs.readFileSync(path.join(srcRoot, 'pack.json'), 'utf8'));

// Character sheet selection: [charId, pack base name, animations]
const CHARS = [
  ['miko', 'jp_hero_miko', ['idle', 'walk', 'attack', 'cast', 'block', 'dash', 'hurt', 'death', 'fall', 'jump']],
  ['kamaitachi', 'jp_mob_kamaitachi', ['idle', 'move', 'attack', 'hurt', 'death']],
  ['chochin', 'jp_mob_chochin', ['idle', 'move', 'attack', 'hurt', 'death']],
  ['chochin_e', 'jp_mob_chochin_v_purple', ['idle', 'move', 'attack', 'hurt', 'death']],
  ['kasa', 'jp_mob_kasaobake', ['idle', 'move', 'attack', 'hurt', 'death']],
  ['kitsune', 'jp_mob_kitsune', ['idle', 'move', 'attack', 'hurt', 'death']],
  ['kitsune_e', 'jp_mob_kitsune_v_silver', ['idle', 'move', 'attack', 'hurt', 'death']],
  ['oni', 'jp_mob_oni', ['idle', 'move', 'attack', 'hurt', 'death']],
  ['oni_e', 'jp_mob_oni_v_blue', ['idle', 'move', 'attack', 'hurt', 'death']],
  ['bakeneko', 'jp_mob_bakeneko', ['idle', 'move', 'attack', 'hurt', 'death']],
  ['tengu', 'jp_mob_tengu', ['idle', 'move', 'attack', 'hurt', 'death']],
  ['jorogumo', 'jp_mob_jorogumo', ['idle', 'move', 'attack', 'hurt', 'death']],
  ['daitengu', 'jp_boss_daitengu', ['idle', 'move', 'attack_a', 'attack_b', 'special', 'hurt', 'death']],
  ['tamamo_h', 'jp_boss_tamamo_human', ['idle', 'move', 'attack_a', 'attack_b', 'special', 'hurt', 'death']],
  ['tamamo_f', 'jp_boss_tamamo', ['idle', 'move', 'attack_a', 'attack_b', 'special', 'hurt', 'death']],
];

// Optional extra assets copied as-is (relative to pack root)
const COPY_EXTRA = ['LICENSE.txt'];

// FX strips: [fxId, pack sheet name] (all 256px cells, white->grey, tintable)
const FX = [
  ['iai_slash', 'jp_iai_slash'],
  ['spin_slash', 'jp_spin_slash'],
  ['cross_slash', 'jp_cross_slash'],
  ['petal_storm', 'jp_petal_storm'],
  ['ward_barrier', 'jp_ward_barrier'],
  ['chain_bind', 'jp_chain_bind'],
  ['raikiri', 'jp_raikiri'],
  ['kitsunebi', 'jp_kitsunebi'],
  ['ink_splatter', 'jp_ink_splatter'],
  ['drum_wave', 'jp_drum_wave'],
  ['afterimage_dash', 'jp_afterimage_dash'],
  ['smoke_escape', 'jp_smoke_escape'],
  ['seal_circle', 'jp_seal_circle'],
  ['sickle_wind', 'jp_sickle_wind'],
  ['shuriken_scatter', 'jp_shuriken_scatter'],
  ['tidal_wave', 'jp_tidal_wave'],
  ['crow_swarm', 'jp_crow_swarm'],
  ['flame_wall', 'jp_flame_wall'],
  ['tatsumaki', 'jp_tatsumaki'],
  ['paper_cranes', 'jp_paper_cranes'],
  ['quake', 'jp_quake'],
  ['arrow_rain', 'jp_arrow_rain'],
];

function mkdirp(p) { fs.mkdirSync(p, { recursive: true }); }
const charOut = path.join(destRoot, 'characters');
mkdirp(charOut);

const manifest = {};
let copied = 0;
for (const [id, base, anims] of CHARS) {
  for (const anim of anims) {
    const key = `${base}_${anim}`;
    const meta = pack.characters[key];
    if (!meta) { console.warn('missing meta', key); continue; }
    const file = `${key}.png`;
    const src = path.join(srcRoot, 'characters', file);
    if (!fs.existsSync(src)) { console.warn('missing file', file); continue; }
    fs.copyFileSync(src, path.join(charOut, file));
    copied++;
    manifest[`${id}_${anim}`] = {
      src: `./assets/sengoku/characters/${file}`,
      cw: meta.cell, ch: meta.cell_h, frames: meta.frames,
      fps: meta.fps || 8, loop: Boolean(meta.loop),
      ...(meta.body_x != null ? { bx: meta.body_x, fy: meta.foot_y } : {}),
    };
  }
}
const fxOut = path.join(destRoot, 'fx');
mkdirp(fxOut);
const fxManifest = {};
for (const [id, base] of FX) {
  const meta = pack.fx[base];
  if (!meta) { console.warn('missing fx meta', base); continue; }
  const file = `${base}.png`;
  const src = path.join(srcRoot, 'fx', file);
  if (!fs.existsSync(src)) { console.warn('missing fx file', file); continue; }
  fs.copyFileSync(src, path.join(fxOut, file));
  fxManifest[id] = { src: `./assets/sengoku/fx/${file}`, cell: meta.cell || 256, frames: meta.frames, anchor: meta.anchor || 'center' };
}
for (const rel of COPY_EXTRA) {
  const src = path.join(srcRoot, rel);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(destRoot, rel));
}

// UI skill/item icons (32x32)
const uiOut = path.join(destRoot, 'ui');
mkdirp(uiOut);
const uiManifest = {};
const uiKeys = ['barrier', 'block', 'cast', 'dash', 'fire', 'heal', 'shuriken', 'slash', 'stealth', 'talisman', 'thrust', 'whirlwind'];
for (const k of uiKeys) {
  const f = `ui_sengoku_skill_${k}.png`;
  const src = path.join(srcRoot, 'ui', f);
  if (fs.existsSync(src)) { fs.copyFileSync(src, path.join(uiOut, f)); uiManifest[`skill_${k}`] = `./assets/sengoku/ui/${f}`; }
}
for (const k of ['key', 'koban', 'lantern_blue', 'lantern_red', 'medicine', 'onigiri', 'rice_bag', 'rope', 'sake', 'scroll', 'smoke_bomb', 'talisman', 'tea_bowl']) {
  const f = `ui_sengoku_item_${k}.png`;
  const src = path.join(srcRoot, 'ui', f);
  if (fs.existsSync(src)) { fs.copyFileSync(src, path.join(uiOut, f)); uiManifest[`item_${k}`] = `./assets/sengoku/ui/${f}`; }
}

// Dialogue / shop / event portraits (128px, 3 expressions each where present)
const portraitOut = path.join(destRoot, 'portraits');
mkdirp(portraitOut);
const portraitManifest = {};
const npcs = ['merchant', 'teahouse', 'kannushi', 'onmyoji', 'smith', 'geisha', 'daimyo', 'kunoichi', 'tomoe', 'monk', 'farmer'];
for (const npc of npcs) {
  for (const ex of ['neutral', 'happy', 'angry', 'surprised', 'worried', 'battle']) {
    const f = `jp_npc_${npc}_${ex}.png`;
    const src = path.join(srcRoot, 'characters', f);
    if (fs.existsSync(src)) { fs.copyFileSync(src, path.join(portraitOut, f)); portraitManifest[`${npc}_${ex}`] = `./assets/sengoku/portraits/${f}`; }
  }
}

const jsOut = path.join(repo, 'apps/kagami/js/art/sengoku-manifest.js');
mkdirp(path.dirname(jsOut));
const lines = [
  '// Generated by scripts/kagami-vendor-sengoku.mjs — do not edit by hand.',
  '// Sengoku Pixel Pack (willYEE) — CC0 1.0 Universal. See assets/sengoku/LICENSE.txt.',
  'export const SENGOKU_SHEETS = {',
  ...Object.entries(manifest).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`),
  '};',
  '',
  'export const SENGOKU_FX = {',
  ...Object.entries(fxManifest).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`),
  '};',
  '',
  'export const SENGOKU_UI = {',
  ...Object.entries(uiManifest).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`),
  '};',
  '',
  'export const SENGOKU_PORTRAITS = {',
  ...Object.entries(portraitManifest).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`),
  '};',
  '',
];
fs.writeFileSync(jsOut, lines.join('\n'));
console.log(`copied ${copied} character sheets -> ${path.relative(repo, charOut)}`);
console.log(`manifest ${Object.keys(manifest).length} entries -> ${path.relative(repo, jsOut)}`);
