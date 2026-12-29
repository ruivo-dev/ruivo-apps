// ---------------------------------------------------------------------------
// Frame cache + public drawActor
// ---------------------------------------------------------------------------
const CACHE = new Map();
const CACHE_MAX = 2800;
const EMPTY_POSE = { clip: 'idle', t: 0, dirX: 1, dirY: 0, form: 0, alpha: 1, scale: 1, time: 0 };

function viewOf(dx, dy) {
  // views: 0 side, 1 front, 2 back, 3 front-side, 4 back-side
  const l = Math.hypot(dx, dy);
  if (l > 1e-6) { dx /= l; dy /= l; } else { dx = 1; dy = 0; }
  const ax = Math.abs(dx);
  if (dy > 0.62 && ax < 0.62) return [1, 1];
  if (dy < -0.62 && ax < 0.62) return [2, 1];
  const face = dx < 0 ? -1 : 1;
  if (dy > 0.30) return [3, face];
  if (dy < -0.30) return [4, face];
  return [0, face];
}

function buildFrame(actor, clipName, clip, view, face, frameIdx, u, pose, flash) {
  const fb = actor._fb || (actor._fb = new FB(actor.cw, actor.ch, actor.ox, actor.oy));
  fb.reset();
  let c2 = actor.pickClip ? (actor.pickClip(clipName, pose) || clip) : clip;
  const vg = view === 1 ? 'F' : view === 2 ? 'B' : 'S';
  const track = c2.v[vg];
  const p = actor._pose || (actor._pose = {});
  sampleClip(track, u, p);
  fb.mx = (view === 0 || view === 3 || view === 4) ? face : 1;
  fb.s = (pose.scale || 1) * (actor.baseScale || 1);
  // hit recoil / squash derived purely from hitFlash (no extra pose fields):
  // a 1-2px knock away from facing on side views + a small vertical squash.
  const fq = flash || 0;
  fb.sqy = 1 - 0.055 * fq;
  fb.bx = (fq > 0 && (view === 0 || view === 3 || view === 4)) ? -face * 2.2 * fq : 0;
  fb.by = 0;
  p._u = u; p._view = view; p._face = face; p._fi = frameIdx;
  actor.draw(fb, p, pose || EMPTY_POSE, view, face);
  const r = fb.finish(flash);
  return r;
}

function drawActor(ctx, kind, x, y, pose) {
  const actor = ACTORS[kind];
  if (!actor) return;
  pose = pose || EMPTY_POSE;
  const clipName = actor.clips[pose.clip] ? pose.clip : (actor.clips.idle ? 'idle' : Object.keys(actor.clips)[0]);
  const clip = actor.clips[clipName];
  let t = pose.t || 0, dur = pose.dur || 0;
  if (actor.bossStates && pose.stateDur > 0 && pose.stateT !== undefined && !pose._lab) { t = pose.stateT; dur = pose.stateDur; }
  const dx = pose.dirX === undefined ? 1 : pose.dirX, dy = pose.dirY === undefined ? 0 : pose.dirY;
  const vw = viewOf(dx, dy);
  const view = vw[0], face = vw[1];
  let frameIdx, u;
  if (clip.loop) {
    const cyc = clip.cycle;
    let ph = cyc > 0 ? (t / cyc) : 0; ph -= Math.floor(ph);
    frameIdx = Math.floor(ph * clip.frames) % clip.frames;
    u = (frameIdx + 0.5) / clip.frames;
  } else {
    if (dur <= 0) dur = clip.defDur || (actor.clipDur && actor.clipDur[clipName]) || 0.3;
    const tt = Math.max(0, Math.min(dur, t));
    const fps = clip.fps || 60;
    const total = Math.max(1, Math.round(dur * fps));
    frameIdx = Math.min(total, Math.round(tt * fps));
    u = frameIdx / total;
  }
  const hf = Math.max(0, Math.min(1, pose.hitFlash || 0));
  const flashQ = hf < 0.12 ? 0 : hf < 0.42 ? 0.35 : hf < 0.72 ? 0.65 : 1;
  let extra = actor.variantKey ? actor.variantKey(pose, clipName) : ((pose.form ? 1 : 0) + '' + (pose.elite ? 1 : 0) + ((pose.enraged || pose.phase) ? 1 : 0));
  const key = kind + '|' + clipName + '|' + view + (face < 0 ? 'L' : 'R') + '|' + frameIdx + '|' + extra + '|' + flashQ;
  let fr = CACHE.get(key);
  if (fr === undefined) {
    fr = buildFrame(actor, clipName, clip, view, face, frameIdx, u, pose, flashQ);
    if (CACHE.size >= CACHE_MAX) {
      let drop = 420;
      for (const k of CACHE.keys()) { CACHE.delete(k); if (--drop <= 0) break; }
    }
    CACHE.set(key, fr);
  }
  if (!fr.canvas) return;
  const a = pose.alpha === undefined ? 1 : pose.alpha;
  if (a <= 0.01) return;
  const px = Math.round(x) - fr.ox, py = Math.round(y) - fr.oy;
  if (a < 0.999) { const g = ctx.globalAlpha; ctx.globalAlpha = g * a; ctx.drawImage(fr.canvas, px, py); ctx.globalAlpha = g; }
  else ctx.drawImage(fr.canvas, px, py);
}

function drawActorPreview(ctx, kind, x, y, pose) { drawActor(ctx, kind, x, y, pose); }

function rigCacheInfo() { return { size: CACHE.size, max: CACHE_MAX }; }

// ---------------------------------------------------------------------------
// Contact-sheet helper (used by dev/rig-lab.html)
// opts: { actor, clip, frames:[u...], dir:[dx,dy], form, elite, enraged, phase, moveId,
//         hitFlash, scale, x, y, w, h }
// ---------------------------------------------------------------------------
function drawRigSheet(ctx, opts) {
  const o = opts || {};
  const actorKinds = o.kinds || RIG_KINDS;
  let cx = o.x || 64, cy = o.y || 84, rowH = o.rowH || 76;
  for (const kind of actorKinds) {
    const rows = o.rows || [['idle', [0.5]]];
    for (const [clip, times] of rows) {
      let px = cx;
      for (const tt of times) {
        drawActor(ctx, kind, px, cy, {
          clip, t: tt, dur: (o.durs && o.durs[clip]) || 0.4, dirX: o.dir ? o.dir[0] : 1, dirY: o.dir ? o.dir[1] : 0,
          form: o.form || 0, elite: o.elite, enraged: o.enraged, phase: o.phase, moveId: o.moveId || 0,
          scale: o.scale || 1, hitFlash: o.hitFlash || 0, _lab: true,
        });
        px += o.colW || 64;
      }
      cy += rowH;
    }
  }
}

export { drawActor, drawActorPreview, drawRigSheet, rigCacheInfo, C, P, FB, EASES };
export const RIG_KINDS = ['hina', 'thief', 'sumi', 'chochin', 'kasa', 'koi', 'oni', 'nekomata', 'tengu', 'bell_widow', 'ink_crane'];
export const RIG_CLIPS = {
  hina: ['idle', 'run', 'light1', 'light2', 'light3', 'heavy', 'cleave', 'dashatk', 'cast', 'parry', 'dash', 'hurt', 'flip', 'dead', 'charge'],
  thief: ['idle', 'run', 'light1', 'light2', 'light3', 'heavy', 'cleave', 'dashatk', 'cast', 'parry', 'dash', 'hurt', 'flip', 'dead', 'charge', 'counter', 'intro', 'tell', 'phaseShift', 'break'],
  yokai: ['rise', 'chase', 'windup', 'strike', 'recover', 'stun', 'dead'],
  kasa: ['rise', 'chase', 'windup', 'strike', 'recover', 'stun', 'dead', 'shield', 'guard'],
  boss: ['intro', 'idle', 'tell', 'strike', 'recover', 'phaseShift', 'break', 'dead'],
};
