// Body smears for pixelfx acts: the one stretched drawing between two poses (the "distorted frame", オバケ).
// Copy this file to src/fx/<category>/_smear.js and import it from the effect beside it.
// The smear is made of the body's own paint (its two brightest colours and its ink), fully opaque,
// thin where the limb left and full width where it arrives. It is a drawing of the limb, not a light effect.
import { skeleton, posed, luma } from "../../core/index.js";

const DEFAULT_WIDTH = 4; // px across at the leading end: about a fist on the stock 24 x 38 body
const TAIL_WIDTH = 1; // px across where the limb left
const TAPER = 0.6; // below 1 the smear fattens early, so most of its length reads as limb
const SAMPLE = 0.5; // px between samples: fine enough to leave no holes after rounding
const WHOLE_PATH = [0, 1];
const STEPS = 16; // straight pieces a curved path is measured in
const RIM = 1; // px of ink outside the fill

/** Where a pose puts a joint (handN, handF, ankleN, ankleF, head ...), in the effect's space. */
export function jointAt(pose, joint) {
  const joints = skeleton(pose).joints, found = Object.hasOwn(joints, joint) ? joints[joint] : null;
  if (!found) throw new Error(`smear: no joint named "${joint}"`);
  return [found[0] + (pose.x ?? 0), found[1] + (pose.y ?? 0)];
}

/** [brightest, second brightest, darkest] of the colours a pose is drawn with. */
export function limbColors(pose) {
  const body = posed(pose);
  const unique = [...new Set(Array.from(body.color).slice(0, body.n))].filter((c) => c !== 0);
  if (unique.length < 2) throw new Error("smear: the posed body has fewer than two colours");
  const byLight = [...unique].sort((a, b) => luma(b) - luma(a));
  return [byLight[0], byLight[1], byLight[byLight.length - 1]];
}

/** A point part of the way from a to b: between(from, to, 0.6) is the start of a collapsing remnant. */
export const between = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

const curve = (from, via, to) => (u) => (via ? between(between(from, via, u), between(via, to, u), u) : between(from, to, u));

function pathLength(at) {
  let total = 0;
  for (let i = 0; i < STEPS; i++) {
    const a = at(i / STEPS), b = at((i + 1) / STEPS);
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return total;
}

/** Calls paint(x, y, across, halfWidth) for every sample of the tapered shape, cap included. */
function sweep(at, length, half, paint) {
  const along = Math.max(1, Math.ceil(length / SAMPLE));
  const end = at(1), before = at(1 - 1 / along);
  const dir = Math.hypot(end[0] - before[0], end[1] - before[1]) || 1;
  const ux = (end[0] - before[0]) / dir, uy = (end[1] - before[1]) / dir;
  for (let i = 0; i <= along; i++) {
    const u = i / along, here = at(u), next = at(Math.min(1, u + 1 / along)), prev = at(Math.max(0, u - 1 / along));
    const span = Math.hypot(next[0] - prev[0], next[1] - prev[1]) || 1;
    const nx = -(next[1] - prev[1]) / span, ny = (next[0] - prev[0]) / span;
    const hw = TAIL_WIDTH / 2 + (half - TAIL_WIDTH / 2) * Math.pow(u, TAPER);
    for (let o = -hw - RIM; o <= hw + RIM; o += SAMPLE) paint(here[0] + nx * o, here[1] + ny * o, o * (ny || nx), hw, Math.abs(o));
  }
  for (let d = SAMPLE; d <= half + RIM; d += SAMPLE) {
    const hw = Math.sqrt(Math.max(0, half * half - Math.min(d, half) ** 2)) - Math.max(0, d - half);
    for (let o = -hw - RIM; o <= hw + RIM; o += SAMPLE) paint(end[0] + ux * d - uy * o, end[1] + uy * d + ux * o, o * (ux || -uy), hw, Math.abs(o));
  }
}

/**
 * Paint one smear drawing from where the limb was to where it is now.
 * from, to   [x, y] in the effect's space (see jointAt)
 * colors     [bright, second, ink] (see limbColors)
 * width      px across at the leading end; via  an [x, y] the path bends toward (a curve's control point), for swings and kicks;
 * span       [from, to] as fractions of the path: paint only that stretch
 */
export function smear(p, from, to, colors, { width = DEFAULT_WIDTH, via = null, span = WHOLE_PATH } = {}) {
  const whole = curve(from, via, to), at = (u) => whole(span[0] + (span[1] - span[0]) * u);
  const [bright, second, ink] = colors, length = pathLength(at), half = width / 2;
  if (length < 1) return;
  sweep(at, length, half, (x, y) => p.dot(x, y, ink));
  sweep(at, length, half, (x, y, side, hw, off) => {
    if (off <= hw) p.dot(x, y, side < 0 ? bright : second);
  });
}
