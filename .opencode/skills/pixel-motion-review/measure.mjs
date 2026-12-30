#!/usr/bin/env node
// Motion as numbers. Plays a pixelfx act at 60 ticks a second and lists every distinct drawing of the body:
// when it appears, how long it is held, how far each part moved to get there. A strip shows poses; this shows timing.
// Usage: node measure.mjs <category>/<name> [--root <pixelfx folder>] [--json]
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const TICK = 1 / 60;
const MAX_SECONDS = 20;
const BIG_MOVE_PX = 4; // a part moving this far in one drawing is "the move", less is settling
const STILL_PX = 0.5;
const MIN_CARRY_PX = 2; // the striking part should travel at least this far past the contact drawing
const SLIVER_MS = 30; // a pose shorter than one rendered frame at 30 fps is an accident of key placement
const SKATE_PX = 3; // a planted pose carried further than this along the floor reads as skating
const PARTS = { hand: "handN", off: "handF", hips: "pelvis", head: "head", foot: "ankleN", offFoot: "ankleF" };
const ms = (s) => Math.round(s * 1000);

const USAGE = "usage: node measure.mjs <category>/<name> [--root <pixelfx folder>] [--json]";
const ONE_STEP = 1 / 12, CRAWL_RUN = 6, CRAWL_CHANGE = 0.1; // a slow move drawn as many one-step drawings that barely differ
const ID_SHAPE = /^[\w-]+\/[\w-]+$/;

function parseArgs(argv) {
  const rootAt = argv.indexOf("--root"), rootValue = rootAt >= 0 ? argv[rootAt + 1] : ".";
  if (!rootValue || rootValue.startsWith("--")) throw new Error(`--root needs a folder. ${USAGE}`);
  const rest = argv.filter((a, i) => i !== rootAt && !(rootAt >= 0 && i === rootAt + 1));
  const unknown = rest.filter((a) => a.startsWith("--") && a !== "--json");
  if (unknown.length) throw new Error(`unknown option ${unknown.join(", ")}. ${USAGE}`);
  const ids = rest.filter((a) => !a.startsWith("--"));
  if (ids.length !== 1 || !ID_SHAPE.test(ids[0])) throw new Error(USAGE);
  return { id: ids[0], root: resolve(rootValue), json: rest.includes("--json") };
}

async function load(root, id) {
  const at = (p) => pathToFileURL(join(root, p)).href;
  const bring = async (p, what) => {
    try {
      return await import(at(p));
    } catch (err) {
      throw new Error(`cannot load ${what} (${join(root, p)}): ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  const core = await bring("src/core/index.js", "the pixelfx core; is --root a pixelfx folder?");
  const mod = await bring(`src/fx/${id}.js`, `effect ${id}`);
  if (!mod.act?.poses?.length) throw new Error(`${id} has no act.poses to measure`);
  return { core, mod };
}

/** The body right now: its pixels (a map of position to color, feet at the origin), its place on the floor, and where its parts are. */
function sample(core, act, wall) {
  const q = act.pose, r = core.posed(q), rx = Math.round(q.x ?? 0), ry = Math.round(q.y ?? 0);
  const pixels = new Map();
  for (let i = 0; i < r.n; i++) pixels.set((r.ys[i] + 2048) * 4096 + r.xs[i] + 2048, r.color[i]);
  const joints = core.skeleton(q).joints;
  const parts = Object.fromEntries(Object.entries(PARTS).map(([k, j]) => [k, [joints[j][0] + rx, joints[j][1] + ry]]));
  return { wall, t: act.t, frozen: act.frozen, pixels, parts, root: [rx, ry], box: [r.x0 + rx, r.y0 + ry, r.x1 + rx, r.y1 + ry] };
}

const samePixels = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
const sameRoot = (a, b) => a.root[0] === b.root[0] && a.root[1] === b.root[1];
const sameDrawing = (a, b) => sameRoot(a, b) && samePixels(a.pixels, b.pixels);
const placed = (s) => new Set([...s.pixels.keys()].map((k) => k + s.root[1] * 4096 + s.root[0]));
const changedShare = (a, b) => {
  const A = placed(a), B = placed(b), both = [...A].filter((k) => B.has(k)).length, union = A.size + B.size - both;
  return union ? 1 - both / union : 0;
};

function play(core, mod) {
  const act = core.createAct(mod, {}), limit = mod.meta?.loop ? (mod.meta.duration ?? 1) * 2 : MAX_SECONDS;
  const ticks = [], hits = [];
  let wall = 0;
  act.onHit = (h) => hits.push({ wall, t: h.t, freeze: h.stop ?? 0, shake: h.shake ?? 0, struck: h.target !== false });
  while (!act.done() && wall < limit) {
    ticks.push(sample(core, act, wall));
    act.update(TICK);
    wall += TICK;
  }
  return { ticks, hits, total: wall, cut: !act.done() && !mod.meta?.loop };
}

/** Consecutive ticks showing the same pixels are one drawing. */
function toDrawings(ticks) {
  const groups = ticks.reduce((acc, s) => {
    const last = acc[acc.length - 1];
    return last && sameDrawing(last[0], s) ? [...acc.slice(0, -1), [...last, s]] : [...acc, [s]];
  }, []);
  return groups.map((g, i) => {
    const prev = i ? groups[i - 1][0] : null, first = g[0];
    const moved = Object.fromEntries(Object.keys(PARTS).map((k) => [k, prev ? Math.hypot(first.parts[k][0] - prev.parts[k][0], first.parts[k][1] - prev.parts[k][1]) : 0]));
    const slide = !!prev && samePixels(prev.pixels, first.pixels);
    return { n: i + 1, at: first.wall, held: g.length * TICK, t: first.t, frozen: g.filter((s) => s.frozen).length * TICK, slide, root: first.root, box: first.box, parts: first.parts, moved, changed: prev ? changedShare(prev, first) : 0 };
  });
}

/** How long each pose is on screen, in ms: a slide of the same pose across the floor does not start a new one. */
const poseHolds = (drawings) => drawings.reduce((acc, d) => (d.slide && acc.length ? [...acc.slice(0, -1), acc[acc.length - 1] + d.held] : [...acc, d.held]), []).map(ms);
const biggest = (d) => Math.max(...Object.values(d.moved));
const mode = (list) => [...new Set(list)].sort((a, b) => list.filter((v) => v === b).length - list.filter((v) => v === a).length)[0];
const leader = (d) => Object.entries(d.moved).sort((a, b) => b[1] - a[1])[0][0];

/** How far, in px, the body is carried along the floor by drawings whose pose did not change (the root glides between limb steps). */
const floorSlide = (drawings) => drawings.reduce((sum, d, i) => (d.slide && d.root[1] === 0 && drawings[i - 1].root[1] === 0 ? sum + Math.abs(d.root[0] - drawings[i - 1].root[0]) : sum), 0);

/** The longest run of drawings in a row that pass a test. */
const longestRun = (list, test) => list.reduce((acc, d) => { const run = test(d) ? acc.run + 1 : 0; return { run, best: Math.max(acc.best, run) }; }, { run: 0, best: 0 }).best;

/** What the numbers say: the strike, its wind-up, overshoot and settle, and the faults a strip does not show. */
function summarize(drawings, hits, mod, cut) {
  const moving = drawings.slice(1), last = Math.max(...mod.act.poses.map((k) => k[0]));
  const strike = moving.reduce((best, d) => (!best || biggest(d) > biggest(best) ? d : best), null);
  const firstMove = moving.find((d) => biggest(d) > STILL_PX);
  const starts = Object.fromEntries(Object.keys(PARTS).map((k) => [k, moving.find((d) => d.moved[k] > STILL_PX)?.n ?? null]));
  const out = { holds: poseHolds(drawings), slides: drawings.filter((d) => d.slide).length, starts, hits: [], flags: [] };
  if (!strike || !firstMove) return { ...out, flags: ["nothing moves"] };
  const part = leader(strike), before = drawings[strike.n - 2], at = (d) => d.parts[part];
  const v = [at(strike)[0] - at(before)[0], at(strike)[1] - at(before)[1]], len = Math.hypot(...v) || 1;
  const along = (p, q) => ((p[0] - q[0]) * v[0] + (p[1] - q[1]) * v[1]) / len;
  const end = at(drawings[drawings.length - 1]);
  const after = drawings.slice(strike.n - 1), settle = drawings.slice(strike.n).filter((d) => biggest(d) > STILL_PX && biggest(d) < BIG_MOVE_PX);
  const middle = out.holds.slice(1, -1);
  out.strike = { drawing: strike.n, part, px: +len.toFixed(1), heldMs: ms(strike.held), holdBeforeMs: ms(before.held), changed: +strike.changed.toFixed(2) };
  out.windupPx = +Math.max(0, ...drawings.slice(0, strike.n - 1).map((d) => -along(at(d), at(drawings[0])))).toFixed(1);
  out.backPastRestPx = +Math.max(0, ...after.map((d) => -along(at(d), end))).toFixed(1);
  out.settle = { drawings: settle.length, ms: ms(settle.reduce((s, d) => s + d.held, 0)) };
  const near = (d, h) => Math.abs(d.at - h.wall) <= TICK * 1.5;
  out.hits = hits.map((h) => {
    const contact = drawings.find((d) => d.frozen > 0 && near(d, h)) ?? drawings.find((d) => near(d, h));
    return { t: +h.t.toFixed(3), startupMs: ms(h.wall - firstMove.at), freezeMs: ms(h.freeze), recoveryMs: ms(last - h.t), onDrawing: contact?.n ?? null };
  });
  const contact = drawings[(out.hits[0]?.onDrawing ?? strike.n) - 1];
  out.pastContactPx = +Math.max(0, ...drawings.slice(contact.n - 1).map((d) => along(at(d), at(contact)))).toFixed(1);
  const began = Object.values(starts).filter((n) => n !== null);
  const common = middle.filter((h) => h === mode(middle)).length;
  if (middle.length >= 5 && common / middle.length >= 0.75) out.flags.push(`${common} of ${middle.length} poses are held ${mode(middle)} ms: even timing reads as weightless`);
  const skate = floorSlide(drawings);
  if (skate > SKATE_PX) out.flags.push(`unchanged poses slide ${skate} px along the floor in all, with no step drawn: he skates`);
  if (began.length >= 3 && new Set(began).size === 1) out.flags.push(`every part starts on drawing ${began[0]}: nothing leads, nothing follows`);
  if (!settle.length) out.flags.push("nothing settles after the biggest move: the stop is dead");
  const slivers = middle.filter((h) => h < SLIVER_MS).length;
  if (slivers) out.flags.push(`${slivers} pose(s) are on screen for under ${SLIVER_MS} ms: an eased segment is not a whole number of 1/12 s steps`);
  const struck = hits.some((h) => h.struck);
  if (struck && out.pastContactPx < MIN_CARRY_PX) out.flags.push(`the ${part} is carried only ${out.pastContactPx} px past the contact drawing: the strike stops dead`);
  const crawl = longestRun(moving, (d) => d.held <= ONE_STEP + TICK / 2 && d.changed < CRAWL_CHANGE);
  if (crawl >= CRAWL_RUN) out.flags.push(`${crawl} drawings in a row each stay one step and change under ${CRAWL_CHANGE * 100} % of the picture: a slow move drawn as crawl, not as held drawings`);
  if (cut) out.flags.push(`the act did not finish within ${MAX_SECONDS} s: the numbers cover only that much`);
  out.hits.forEach((h) => {
    if (!h.freezeMs) out.flags.push(`hit at t = ${h.t} has no freeze`);
    if (h.onDrawing === null) out.flags.push(`hit at t = ${h.t} does not land on a new drawing: contact pose and hit are out of step`);
  });
  return out;
}

function print(id, drawings, sum, total) {
  const pad = (v, n) => String(v).padStart(n), px = (v) => pad(v < STILL_PX ? "." : v.toFixed(0), 4);
  console.log(`${id}: ${drawings.length} drawings in ${ms(total)} ms (freezes included). Body only; effects and after-images are not counted.`);
  console.log("  #  at ms  held  t(act)  root x,y  reach  top | moved px: hand  off hips head foot | changed");
  for (const d of drawings) {
    const m = d.moved, note = (d.slide ? "  slide" : "") + (d.frozen ? `  (frozen ${ms(d.frozen)} ms)` : "");
    console.log(`${pad(d.n, 3)} ${pad(ms(d.at), 6)} ${pad(ms(d.held), 5)} ${pad(d.t.toFixed(2), 7)} ${pad(d.root.join(","), 9)} ${pad(d.box[2], 6)} ${pad(d.box[1], 4)} |          ${px(m.hand)} ${px(m.off)} ${px(m.hips)} ${px(m.head)} ${px(m.foot)} | ${pad(Math.round(d.changed * 100), 5)} %${note}`);
  }
  console.log(`pose holds (ms): ${sum.holds.join(" ")}`);
  if (sum.strike) {
    const s = sum.strike;
    console.log(`biggest move: ${s.part} ${s.px} px into drawing ${s.drawing} (${Math.round(s.changed * 100)} % of the picture changes); the drawing before it is held ${s.holdBeforeMs} ms, this one ${s.heldMs} ms`);
    console.log(`wind-up against the move: ${sum.windupPx} px.  Carried past the contact drawing: ${sum.pastContactPx} px.  Back past its resting place on the way home: ${sum.backPastRestPx} px.  Settling after: ${sum.settle.drawings} drawings, ${sum.settle.ms} ms`);
  }
  console.log(`first drawing each part moves on: ${Object.entries(sum.starts).map(([k, n]) => `${k} ${n ?? "-"}`).join(", ")}`);
  for (const h of sum.hits) console.log(`hit t = ${h.t}: startup ${h.startupMs} ms, freeze ${h.freezeMs} ms, recovery ${h.recoveryMs} ms (recovery / startup ${(h.recoveryMs / Math.max(1, h.startupMs)).toFixed(1)}), lands on drawing ${h.onDrawing ?? "none"}`);
  console.log(sum.flags.length ? sum.flags.map((f) => `FLAG  ${f}`).join("\n") : "no flags");
}

try {
  const args = parseArgs(process.argv.slice(2));
  const { core, mod } = await load(args.root, args.id);
  const { ticks, hits, total, cut } = play(core, mod);
  const drawings = toDrawings(ticks), sum = summarize(drawings, hits, mod, cut);
  if (args.json) console.log(JSON.stringify({ id: args.id, totalMs: ms(total), drawings: drawings.map(({ parts, ...d }) => d), summary: sum }, null, 1));
  else print(args.id, drawings, sum, total);
} catch (err) {
  console.error(`measure: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
