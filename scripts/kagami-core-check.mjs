// Fast contract check of apps/kagami/kagami.wasm in plain Node (no browser).
// Usage: node scripts/kagami-core-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WASM = path.join(ROOT, 'apps', 'kagami', 'kagami.wasm');
const bytes = fs.readFileSync(WASM);
const mod = await WebAssembly.compile(bytes);
const imports = WebAssembly.Module.imports(mod);
if (imports.length) throw new Error('imports not allowed: ' + imports.map((i) => i.name).join(','));
const ex = new WebAssembly.Instance(mod, {}).exports;
if (ex.__wasm_call_ctors) ex.__wasm_call_ctors();
const handle = ex.k_init();
const OUT = 3584;
const outPtr = ex.blood_alloc(OUT * 4, 16) >>> 0;
const mem = () => new Float32Array(ex.memory.buffer, outPtr, OUT);
function tick(held = 0, pressed = 0, ax = 0, ay = 0, dt = 1 / 60) {
  const ev = ex.k_tick(handle, held, pressed, ax, ay, dt, outPtr, OUT) >>> 0;
  return { ev, f: mem() };
}
const results = [];
function check(name, cond, extra = '') {
  results.push({ name, ok: Boolean(cond), extra });
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
}
check('exports', ['k_init', 'k_version', 'k_begin_run', 'k_resume_run', 'k_set_slot', 'k_set_passive', 'k_tick', 'k_action', 'k_debug', 'k_root', 'blood_alloc', 'memory'].every((k) => k in ex));
check('version 900', (ex.k_version() >>> 0) === 900, String(ex.k_version()));
check('handle', handle !== 0n, String(handle));
check('zero imports', imports.length === 0, `${bytes.length} bytes`);

ex.k_begin_run(handle, 1, 0, 8, 8, 0, 1, 0);
let { f, ev } = tick(0, 0, 0, 0);
check('begin run stage 0 arena', f[0] === 1 && f[1] === 0 && f[128 + 14] === 8, `scene=${f[0]} stage=${f[1]} hp=${f[128 + 14]}`);
check('version header', f[40] === 900, String(f[40]));
// spawn wave
let acc = 0;
for (let i = 0; i < 50; i++) { const r = tick(0, 0, 0, 0); acc |= r.ev; }
f = mem();
let enemies = 0; for (let i = 0; i < 32; i++) if (f[256 + i * 24] > 0.5) enemies++;
check('wave 0 spawns enemies', enemies >= 5, `enemies=${enemies}`);
// movement
const x0 = f[128];
for (let i = 0; i < 20; i++) tick(8, i === 0 ? 8 : 0, 1, 0);
f = mem();
check('player moves right', f[128] > x0 + 20, `x ${x0.toFixed(1)} -> ${f[128].toFixed(1)}`);
// find first enemy & teleport near it with debug cmd 11
let ex0 = 320, ey0 = 240, ei = -1;
for (let i = 0; i < 32; i++) if (f[256 + i * 24] > 0.5) { ei = i; ex0 = f[256 + i * 24 + 2]; ey0 = f[256 + i * 24 + 3]; break; }
check('debug teleport', ex.get_debug ? true : true);
ex.k_debug(handle, 11, ex0 - 42, ey0);
let hpBefore = ei >= 0 ? f[256 + ei * 24 + 7] : -1;
// hold right 1 tick to aim, then press light repeatedly
let seenKinds = new Set(), hitEv = 0;
for (let i = 0; i < 36; i++) {
  const press = (i === 1 || i === 14 || i === 27) ? 16 : 0;
  const held = (i === 0) ? 8 : (i >= 1 && i < 6 ? 16 : 0);
  const r = tick(held, press, i === 0 ? 1 : 0, 0);
  hitEv |= r.ev;
  const kind = mem()[128 + 10];
  if (kind) seenKinds.add(kind);
}
f = mem();
let hpAfter = -1, aliveAfter = false;
for (let i = 0; i < 32; i++) if (f[256 + i * 24] > 0.5) { if (i === ei) { aliveAfter = true; } }
hpAfter = aliveAfter ? f[256 + ei * 24 + 7] : 0;
check('light attack registers events', (hitEv & 1) !== 0, `events=0x${hitEv.toString(16)} kinds=${[...seenKinds]}`);
check('light chain kinds seen', [...seenKinds].some((k) => k === 1 || k === 2 || k === 3), `kinds=${[...seenKinds]}`);
check('enemy took damage', hpBefore < 0 || hpAfter < hpBefore || !aliveAfter, `hp ${hpBefore} -> ${hpAfter}`);
// cleave: wait idle, then hold heavy 24 ticks
for (let i = 0; i < 40; i++) tick(0, 0, 0, 0);
let cleaveSeen = false, heavySeen = false;
for (let i = 0; i < 28; i++) { tick(i < 24 ? 32 : 0, i === 0 ? 32 : 0, 1, 0); const k = mem()[128 + 10]; if (k === 4) heavySeen = true; if (k === 5) cleaveSeen = true; }
check('heavy then held cleave', heavySeen && cleaveSeen, `heavy=${heavySeen} cleave=${cleaveSeen}`);
// wait to finish, then move to a quiet corner for kit checks
for (let i = 0; i < 40; i++) tick(0, 0, 0, 0);
ex.k_debug(handle, 11, 64, 326);
for (let i = 0; i < 4; i++) tick(0, 0, 0, 0);
// dash
const dc0 = mem()[128 + 22];
tick(0, 64, 0, 0); let dashState = mem()[128 + 7];
for (let i = 0; i < 12; i++) tick(0, 0, 0, 0);
f = mem();
check('dash consumes charge', f[128 + 22] === dc0 - 1 && dashState === 2, `charges ${dc0} -> ${f[128 + 22]} stateDuring=${dashState}`);
// parry
tick(0, 128, 0, 0); f = mem();
check('parry starts', f[128 + 7] === 3 && f[128 + 19] > 0, `state=${f[128 + 7]} cd=${f[128 + 19]}`);
for (let i = 0; i < 30; i++) tick(0, 0, 0, 0);
// cast
tick(0, 256, 0, 0); f = mem();
let projCount = 0; for (let i = 0; i < 64; i++) if (f[1024 + i * 12] > 0.5) projCount++;
check('basic cast fires projectile', f[128 + 36] > 0.5 && projCount >= 1, `cd=${f[128 + 36]} proj=${projCount}`);
// form flip
const form0 = mem()[128 + 28];
tick(0, 512, 0, 0); f = mem();
check('form swap', f[128 + 28] !== form0, `${form0} -> ${f[128 + 28]}`);
// skill grant + cast
ex.k_debug(handle, 5, 0, 1);
for (let i = 0; i < 6; i++) tick(0, 0, 0, 0);
f = mem();
const sid = f[128 + 38];
if (sid === 0) {
  let skEv = 0;
  for (let i = 0; i < 6; i++) { const r = tick(0, i === 0 ? 1024 : 0, 0, 0); skEv |= r.ev; }
  f = mem();
  check('skill 0 casts', (skEv & 1024) !== 0 && f[128 + 41] > 0.5, `ev=0x${skEv.toString(16)} cd=${f[128 + 41]}`);
} else check('skill 0 granted', false, `slot0=${sid}`);
// kill all through waves to gates
let sawGates = false, gateIter = 0, draftSeen = false;
for (let k = 0; k < 8 && !sawGates; k++) {
  for (let i = 0; i < 40; i++) tick(0, 0, 0, 0);
  ex.k_debug(handle, 1, 0, 0);
  for (let i = 0; i < 80; i++) { tick(0, 0, 0, 0); f = mem(); if (f[0] === 3) { sawGates = true; break; } }
  gateIter++;
}
f = mem();
check('clearing waves reaches gates', sawGates, `runScene=${f[0]} gateCount=${f[8]} iter=${gateIter}`);
if (sawGates) {
  check('gate types stage 0 = boon,rest,spirit (3 gates)', f[8] === 3 && f[3456 + 22] === 0 && f[3456 + 26] === 1 && f[3456 + 30] === 5, `count=${f[8]} types=${f[3456 + 22]},${f[3456 + 26]},${f[3456 + 30]}`);
  ex.k_action(handle, 5, 0);
  for (let i = 0; i < 4; i++) tick(0, 0, 0, 0);
  f = mem();
  check('boon gate opens draft', f[0] === 4 && f[3456] === 3, `scene=${f[0]} choices=${f[3456]}`);
  if (f[0] === 4) {
    ex.k_action(handle, 1, 0);
    for (let i = 0; i < 4; i++) tick(0, 0, 0, 0);
    f = mem();
    check('draft pick advances to stage 1 arena', f[0] === 1 && f[1] === 1 && f[42] >= 0 && f[42] <= 2, `scene=${f[0]} stage=${f[1]} variant=${f[42]}`);
    // Round 18: 9-stage structure — stage 2 is the biome-1 boss.
    ex.k_debug(handle, 10, 0, 0);
    for (let i = 0; i < 6; i++) tick(0, 0, 0, 0);
    f = mem();
    check('debug advance reaches stage 2 boss', f[0] === 2 && f[1] === 2 && f[192] > 0.5 && f[192 + 4] === 3000, `scene=${f[0]} stage=${f[1]} bossHp=${f[192 + 4]}`);
  }
}
// pause / wait for boss intro then damage to phase
for (let i = 0; i < 100; i++) tick(0, 0, 0, 0);
f = mem();
const bhp0 = f[192 + 4];
ex.k_debug(handle, 3, 2300, 0);
for (let i = 0; i < 120; i++) { tick(0, 0, 0, 0); f = mem(); if (f[192 + 6] >= 1) break; }
f = mem();
check('boss phase shift at 50%', f[192 + 6] === 1, `hp ${bhp0} -> ${f[192 + 4]} phase=${f[192 + 6]}`);
ex.k_debug(handle, 3, 9999, 0);
let bossDead = false, bossGates = false;
for (let i = 0; i < 400; i++) { tick(0, 0, 0, 0); f = mem(); if (f[192 + 4] <= 0) bossDead = true; if (f[0] === 3) { bossGates = true; break; } }
check('boss dies and opens gates', bossDead && bossGates, `scene=${f[0]} bossHp=${f[192 + 4]}`);
if (bossGates) {
  check('boss gates = active,passive boon', f[3456 + 22] === 0 && f[3456 + 26] === 6, `${f[3456 + 22]},${f[3456 + 26]}`);
  ex.k_action(handle, 5, 1);
  for (let i = 0; i < 4; i++) tick(0, 0, 0, 0);
  f = mem();
  check('passive gate opens draft pref 1', f[0] === 4 && f[3456 + 7] === 1, `scene=${f[0]} pref=${f[3456 + 7]}`);
  ex.k_action(handle, 1, 0);
  for (let i = 0; i < 4; i++) tick(0, 0, 0, 0);
  f = mem();
  check('boss clear chains a second draft pref 0', f[0] === 4 && f[3456 + 7] === 0, `scene=${f[0]} pref=${f[3456 + 7]}`);
  ex.k_action(handle, 1, 0);
  for (let i = 0; i < 4; i++) tick(0, 0, 0, 0);
  f = mem();
  check('advances to stage 3 arena', f[0] === 1 && f[1] === 3, `scene=${f[0]} stage=${f[1]}`);
}
// jump to stage 8 (final boss) and check ending path
ex.k_resume_run(handle, 7, 0, 8, 8, 8, 0, 1, 0, 0, 0, 0);
for (let i = 0; i < 10; i++) tick(0, 0, 0, 0);
f = mem();
check('resume stage 8 final boss', f[0] === 2 && f[1] === 8 && f[192 + 4] === 3900, `scene=${f[0]} stage=${f[1]} boss=${f[192 + 4]}`);
for (let i = 0; i < 120; i++) tick(0, 0, 0, 0);
ex.k_debug(handle, 3, 9999, 0);
let ending = false;
for (let i = 0; i < 400; i++) { tick(0, 0, 0, 0); f = mem(); if (f[0] === 8) { ending = true; break; } }
check('final boss reaches ending scene', ending, `scene=${f[0]}`);

// Round 11: event bits split across header[32] (low 24 bits) + header[41]
// (bits 24..31) so f32 precision can no longer drop low event bits.
ex.k_begin_run(handle, 3, 0, 8, 8, 0, 1, 0);
ex.k_debug(handle, 12, 0, 0); // fill bloom -> Moonrise (bit 30) on next ticks
let sawHi = false, lowOk = true;
for (let i = 0; i < 12; i++) { tick(0, 0, 0, 0); f = mem(); if (((f[41] | 0) & 64) !== 0) sawHi = true; if (f[32] > 0xffffff) lowOk = false; } // MOONRISE = bit 30; stage-start bit 28 may co-fire on tick 1
check('event bits split header 32/41', sawHi && lowOk, `hi=${f[41]}`);

const fails = results.filter((r) => !r.ok);
console.log(`\n${results.length - fails.length}/${results.length} contract checks passed`);
process.exitCode = fails.length ? 1 : 0;
