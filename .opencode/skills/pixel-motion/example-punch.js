// Worked example for the pixel-motion skills: a strong straight punch with the rear hand.
// Copy to src/fx/<category>/ together with _smear.js (from pixel-motion-smears) and render it:
//   node tools/act.mjs <category>/example-punch --step 0.0333 --zoom 3
// Each comment names the skill that asked for the line.
import { Particles, Lights, P, Rng, fit, sparkle, WHITE } from "../../core/index.js";
import { smear, jointAt, limbColors, between } from "./_smear.js";

export const meta = {
  name: "Example punch",
  desc: "A rear-hand straight punch: hips first, one smeared drawing, a clean held contact, a carry-through and a settle.",
  tags: ["melee", "punch", "unarmed", "combat", "directional", "one-shot", "example"],
  size: [150, 80],
  origin: [44, 70],
  duration: 0.6,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: ["#3a1408", "#7a2a10", "#c4501a", "#f08a2a", "#ffc94a", "#fff2a8", "#ffffff"], sparks: ["#ffffff", "#fff2a8", "#ffc94a"], seed: 5 },
};

const STEP = 1 / 12; // limbs move in steps this long between eased keys: eased segments are whole steps
const FRAME = 1 / 30; // one rendered frame: the shortest drawing there is
const GO = 0; // the smear drawing starts here: effects cannot paint before t = 0
const HIT = GO + FRAME; // timing: the fist crosses in ONE frame, contact is the next drawing
const TARGET_X = 50, FIST_Y = -25;

// He faces right with the far foot leading, so the near hand is the rear hand.
const GUARD = { crouch: 3, lean: 1, fx: 5, fy: -26, bx: 13, by: -28, ffx: -6, fbx: 8 };
// secondary: the hips go first. Only the weight moves; the hands have not heard yet.
const SINK = { ...GUARD, crouch: 5, lean: -1, ffx: -6, fbx: 8 };
// posing: wind up along the line of the blow, the other way. The off hand sights the target.
const WIND = { ...SINK, crouch: 6, lean: -4, twist: -0.5, fx: -8, fy: -22, bx: 15, by: -27, hx: 1 };
// weight: a moving hold. The same pose, 1 px deeper, so the wait is alive.
const LOAD = { ...WIND, crouch: 7, fx: -9, fy: -21 };
// smears: the body on the smear drawing is already past the middle; the lead foot is in the air (a step, not a slide).
const DRIVE = { ...GUARD, x: 5, crouch: 5, lean: 5, twist: 0.5, fx: 14, fy: -24, bx: 2, by: -23, ffx: -10, fbx: 9, fby: -6, toeF: true, hx: -1 };
// posing: contact is the clearest silhouette. Arm straight, rear leg straight, off hand torn back to the hip.
const STRIKE = { ...GUARD, x: 8, crouch: 5, lean: 6, twist: 0.7, fx: 21, fy: -25, bx: -4, by: -21, ffx: -12, fbx: 10, toeF: true };
// impact: carry through. The body arrives after the fist; the head comes last.
const PRESS = { ...STRIKE, x: 9, crouch: 6, lean: 8, fx: 23, fy: -24, hx: 2 };
// weight: the way home is slower and on another line (the fist comes back lower).
const HOME = { ...GUARD, x: 6, crouch: 4, lean: 3, fx: 12, fy: -22, bx: 6, by: -25, ffx: -9, fbx: 10 };
// secondary: overshoot. Past the guard by a pixel or two, then settle into it.
const OVER = { ...GUARD, x: 4, crouch: 2, lean: -1, fx: 3, fy: -28, bx: 12, by: -29, ffx: -7, fbx: 9 };
const REST = { ...GUARD, x: 4 };

export const act = {
  target: { x: TARGET_X },
  poses: [
    [GO - 0.2 - 2 * STEP - 0.17, GUARD],
    [GO - 0.2 - 2 * STEP - 0.09, SINK, "snap"], // hips lead, hands still; held 170 ms in all
    [GO - 0.2 - 2 * STEP, SINK],
    [GO - 0.2, WIND, "out"], // 2 steps: fast out of the guard, slowing into the extreme (ツメ)
    [GO - 0.1, LOAD, "snap"], // WIND held 100 ms, then LOAD held 100 ms: a moving hold before the blow (タメ)
    [GO, DRIVE, "snap"], // 33 ms: the smear drawing
    [HIT, STRIKE, "snap"], // contact, held by the freeze
    [HIT + 0.07, PRESS, "snap"], // carried past contact
    [HIT + 0.34, HOME, "snap"], // PRESS held 270 ms: the weight of the blow is here, not in the strike
    [HIT + 0.47, OVER, "snap"],
    [HIT + 0.47 + 3 * STEP, REST, "out"], // 3 steps to settle
  ],
  hits: [{ t: HIT, stop: 0.12, shake: 0.18, amp: 2, push: 2.6, straw: 14, flash: 0.05, y: FIST_Y }],
  dust: [{ t: GO, x: -6, n: 4, dir: -1 }],
};

export function create(o) {
  const C = fit(o.palette, 7), R = new Rng(o.seed), ps = new Particles({ rng: R, ground: () => 0, sparks: o.sparks }), lights = new Lights();
  // smears: the tail starts where the fist was, pulled forward until it no longer sticks out behind the back
  const to = jointAt(DRIVE, "handN"), from = between(jointAt(LOAD, "handN"), to, 0.3), colors = limbColors(DRIVE);
  const hitX = jointAt(STRIKE, "handN")[0] + 2;
  let t = 0, burst = false;
  return {
    update(dt) {
      t += dt;
      if (t >= HIT && !burst) {
        burst = true;
        lights.add(hitX, FIST_Y, 18, C[4], 0.5, 0.14);
        for (let i = 0; i < 8; i++) {
          const a = R.range(-1.2, 1.2), sp = R.range(60, 170);
          ps.spawn(P.SPARK, hitX, FIST_Y, Math.cos(a) * sp, Math.sin(a) * sp - 20, R.range(0.1, 0.25));
        }
      }
      ps.update(dt);
      lights.update(dt);
    },
    draw(p) {
      if (t < HIT) smear(p, from, to, colors, { width: 3 }); // one drawing only: nothing of it survives into the freeze
      if (t >= HIT && t < HIT + 0.1) sparkle(p, hitX, FIST_Y, 2 + 4 * (1 - (t - HIT) / 0.1), WHITE, C[4], 0.5);
      ps.draw(p);
      lights.draw(p);
    },
  };
}
