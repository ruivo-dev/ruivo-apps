/**
 * onboarding.js - the first 60 seconds (LD-034).
 *
 * A first-run-only flow layered over the intro card and the HUD:
 *
 *   intro ──▶ collect ──▶ shrine ──▶ win ──▶ done
 *
 * - `intro`   the intro card shows ONE controls hint for the device in use
 *             and a single goal line instead of the full hint wall.
 * - `collect` after Start: "Gather the drifting lights", with an arrow that
 *             points at the nearest light and a hint that follows the hands.
 * - `shrine`  once a couple of lights are aboard (or the shrine is close):
 *             "Fly to the glowing shrine" with a live distance + bearing.
 * - `win`     the first delivery celebrates for a few seconds, then the
 *             normal quest HUD fades back in.
 *
 * Completion is stored in localStorage (`lumen-drift:onboarding:v1`) so the
 * flow never returns. Players with an existing journey skip it, and the
 * "Replay first-flight tips" button on the intro card re-arms it.
 *
 * The state machine and copy helpers are pure and exported for the Node
 * check in scripts/test-onboarding.mjs; only createOnboarding() touches DOM.
 */

export const ONBOARDING_KEY = "lumen-drift:onboarding:v1";

export const STAGE = Object.freeze({
  idle: "idle",
  collect: "collect",
  shrine: "shrine",
  win: "win",
  done: "done",
});

const COLLECT_GOAL = 2;        // lights aboard before the shrine goal takes over
const SHRINE_REACH = 30;       // ...or this close to the shrine WITH a light aboard
const WIN_SECONDS = 6;         // celebration before the normal HUD returns
const HANDOVER_SECONDS = 2.4;  // win copy morphs to the Bloom Run handover after this
const PATIENCE_SECONDS = 150;  // after this the card bows out (state stays live)

// ---------------------------------------------------------------------------
// Persistence (best effort: private mode just replays every session).
// ---------------------------------------------------------------------------

export function onboardingStored(storage) {
  try {
    return !!storage && storage.getItem(ONBOARDING_KEY) === "1";
  } catch (err) {
    return false;
  }
}

export function storeOnboarding(storage, done) {
  try {
    if (!storage) return;
    if (done) storage.setItem(ONBOARDING_KEY, "1");
    else storage.removeItem(ONBOARDING_KEY);
  } catch (err) {
    // Private mode / blocked storage: the flow just replays next time.
  }
}

// ---------------------------------------------------------------------------
// Pure state machine (no DOM) - exercised by scripts/test-onboarding.mjs.
// ---------------------------------------------------------------------------

/**
 * @param {object} [options]
 * @param {object} [options.storage]   localStorage-like { getItem, setItem, removeItem }
 * @param {boolean} [options.experienced] the player already has a saved journey
 */
export function createOnboardingState(options = {}) {
  const storage = options.storage || null;
  let stored = onboardingStored(storage);
  let skip = !!options.experienced;
  let stage = STAGE.idle;
  let carried = 0;
  let delivered = 0;
  let elapsed = 0;
  let winTimer = 0;
  let patience = false;

  function isFirstRun() {
    return !stored && !skip;
  }

  // Called when the player presses Start. Returns true when the flow runs.
  function begin() {
    if (!isFirstRun()) {
      // A returning player with an old journey: remember the decision.
      if (!stored && skip) {
        stored = true;
        storeOnboarding(storage, true);
      }
      stage = STAGE.done;
      return false;
    }
    stage = STAGE.collect;
    carried = 0;
    delivered = 0;
    elapsed = 0;
    winTimer = 0;
    patience = false;
    return true;
  }

  function update(input = {}) {
    const dt = Number.isFinite(input.dt) ? Math.max(0, input.dt) : 0;
    if (stage === STAGE.idle || stage === STAGE.done) return stage;
    elapsed += dt;
    if (Number.isFinite(input.carried)) carried = input.carried;
    if (!patience && elapsed >= PATIENCE_SECONDS && stage !== STAGE.win) patience = true;

    if (stage === STAGE.collect) {
      // Never hand over to the shrine goal empty-handed: the player needs at
      // least one light aboard, and either two lights or a shrine right in
      // front of them (inside SHRINE_REACH) to move on.
      const near = carried > 0 && Number.isFinite(input.beaconDistance) && input.beaconDistance <= SHRINE_REACH;
      const ready = carried >= COLLECT_GOAL && Number.isFinite(input.beaconDistance);
      if (near || ready) stage = STAGE.shrine;
    }
    if (stage === STAGE.win) {
      winTimer += dt;
      if (winTimer >= WIN_SECONDS) stage = STAGE.done;
    }
    return stage;
  }

  // First delivery at a shrine is the early win; it also finishes onboarding.
  function onDelivery(info = {}) {
    if (stage !== STAGE.collect && stage !== STAGE.shrine) return false;
    stage = STAGE.win;
    winTimer = 0;
    delivered = Number.isFinite(info.lights) ? info.lights : 0;
    stored = true;
    storeOnboarding(storage, true);
    return true;
  }

  function replay() {
    stored = false;
    skip = false;
    stage = STAGE.idle;
    carried = 0;
    delivered = 0;
    elapsed = 0;
    winTimer = 0;
    patience = false;
    storeOnboarding(storage, false);
  }

  function snapshot() {
    return {
      stage,
      carried,
      delivered,
      elapsed,
      winTime: winTimer,
      patience,
      firstRun: isFirstRun(),
      stored,
    };
  }

  return { begin, update, onDelivery, replay, snapshot, isFirstRun };
}

// ---------------------------------------------------------------------------
// Copy helpers (pure).
// ---------------------------------------------------------------------------

// Which device owns the hint? `source` comes from controls.js and is exact
// once the player has touched anything; before that (intro, first frames)
// we fall back to the pointer type and a connected gamepad.
export function hintDevice(input = {}, options = {}) {
  const source = input.source || "keyboard";
  if (source === "touch") return "touch";
  if (source === "gamepad") return "gamepad";
  if (source === "mouse") return "keyboard";
  if (options.coarse) {
    if (options.beforeStart && input.gamepadConnected) return "gamepad";
    return "touch";
  }
  if (options.beforeStart && input.gamepadConnected) return "gamepad";
  return "keyboard";
}

export function controlsHint(device) {
  if (device === "touch") return "Left thumb flies · drag to look · Boost / Brake / Hover";
  if (device === "gamepad") return "Left stick flies · right stick looks · RT boost";
  return "WASD fly · mouse look · Space climb · Shift boost · H hover";
}

// Progress pips for the goal card (two lights to the first shrine handover).
export function pipsFor(stage, carried) {
  if (stage === STAGE.collect || stage === STAGE.shrine) {
    const n = Math.max(0, Math.min(COLLECT_GOAL, Number(carried) || 0));
    return (n >= 1 ? "\u25c6" : "\u25c7") + (n >= 2 ? "\u25c6" : "\u25c7");
  }
  if (stage === STAGE.win) return "\u2726";
  return "";
}

// Short copy for the in-flight goal card: the full controls line stays on
// the intro card, while the card's sub line must fit a 170px touch card.
export function cardHint(device) {
  if (device === "touch") return "thumb · drag";
  if (device === "gamepad") return "stick · RT";
  return "WASD · mouse · Shift";
}

// World distance as shown on the goal card: rounded with a unit so the
// number reads as a distance on both desktop and touch cards.
export function formatDistance(distance) {
  const n = Number(distance);
  if (!Number.isFinite(n)) return "";
  return Math.max(1, Math.round(n)) + " u";
}

// The guided shrine is the nearest beacon *ahead* of the ship: the opening
// stretch also has one behind spawn, and pointing backwards would be a bad
// first goal. `minAhead` keeps shrines beside/behind the ship out of it.
export function guidedBeacon(player, structures, minAhead = 20) {
  const px = Number(player && player.x) || 0;
  const pz = Number(player && player.z) || 0;
  const list = structures || [];
  let ahead = null;
  let aheadD = Infinity;
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (!s || s.type !== "beacon" || s.z >= pz - minAhead) continue;
    const d = Math.hypot(s.x - px, s.z - pz);
    if (d < aheadD) {
      aheadD = d;
      ahead = s;
    }
  }
  return ahead ? { x: ahead.x, z: ahead.z, distance: aheadD } : null;
}

// Radians from the nose to a target: 0 ahead, + left, - right.
export function bearingTo(yaw, dx, dz) {
  const target = Math.atan2(-dx, -dz);
  let d = target - (Number(yaw) || 0);
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function goalFor(stage, ctx = {}) {
  const carried = Number(ctx.carried) || 0;
  if (stage === STAGE.collect) {
    return {
      goal: "Gather the lights ahead",
      sub: ctx.hint || controlsHint("keyboard"),
      dist: "",
      pips: pipsFor(stage, carried),
    };
  }
  if (stage === STAGE.shrine) {
    return {
      goal: "Fly to the glowing shrine",
      sub: carried > 0 ? "deliver them" : "gather a light",
      dist: formatDistance(ctx.beaconDistance),
      pips: pipsFor(stage, carried),
    };
  }
  if (stage === STAGE.win) {
    return {
      goal: "First shrine lit ✦",
      sub: "the valley blooms",
      dist: "",
      pips: pipsFor(stage, carried),
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// DOM layer.
// ---------------------------------------------------------------------------

function makeEl(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function createOnboarding(deps = {}) {
  const doc = deps.document || (typeof document !== "undefined" ? document : null);
  if (!doc || !doc.body) {
    return {
      begin: () => false,
      update: () => {},
      onGameplayEvent: () => {},
      replay: () => false,
      isFirstRun: () => false,
      stats: () => ({}),
    };
  }
  const win = doc.defaultView || (typeof window !== "undefined" ? window : null);
  let storage = deps.storage;
  if (storage === undefined) {
    try {
      storage = win ? win.localStorage : null;
    } catch (err) {
      storage = null;
    }
  }
  const coarse = !!(win && win.matchMedia && win.matchMedia("(pointer: coarse)").matches);

  const getInput = typeof deps.getInput === "function" ? deps.getInput : () => ({});
  const getPlayer = typeof deps.getPlayer === "function" ? deps.getPlayer : () => ({ x: 0, y: 0, z: 0, yaw: 0 });
  const getBeacon = typeof deps.getBeacon === "function" ? deps.getBeacon : () => null;
  const getOrbs = typeof deps.getOrbs === "function" ? deps.getOrbs : () => [];
  const getCarried = typeof deps.getCarried === "function" ? deps.getCarried : () => 0;

  const machine = createOnboardingState({
    storage,
    experienced: typeof deps.hasProgress === "function" ? !!deps.hasProgress() : false,
  });

  // ---------- Intro strip (replaces the hint wall on the first run) ----------
  const introBlock = makeEl(doc, "div", "onboarding-intro");
  const introGoal = makeEl(doc, "p", "onboarding-intro-goal", "Follow the lights to the glowing shrine.");
  const introHint = makeEl(doc, "p", "onboarding-intro-hint");
  introBlock.appendChild(introGoal);
  introBlock.appendChild(introHint);
  const panel = doc.querySelector("#intro .panel");
  const startBtn = doc.getElementById("start-btn");
  if (panel) {
    if (startBtn && startBtn.parentNode === panel) panel.insertBefore(introBlock, startBtn);
    else panel.appendChild(introBlock);
  }
  const replayBtn = makeEl(doc, "button", "onboarding-replay", "Replay first-flight tips");
  replayBtn.type = "button";
  if (introBlock.parentNode) introBlock.parentNode.insertBefore(replayBtn, introBlock.nextSibling);

  // ---------- In-flight goal card ----------
  const card = makeEl(doc, "aside", "onboarding-hud");
  card.id = "onboarding-hud";
  card.setAttribute("role", "status");
  card.setAttribute("aria-live", "polite");
  card.setAttribute("aria-label", "First-flight goal");
  const arrowEl = makeEl(doc, "span", "onboarding-arrow");
  arrowEl.setAttribute("aria-hidden", "true");
  arrowEl.textContent = "\u25b2";
  const copyEl = makeEl(doc, "span", "onboarding-copy");
  const goalEl = makeEl(doc, "span", "onboarding-goal");
  const subEl = makeEl(doc, "span", "onboarding-sub");
  copyEl.appendChild(goalEl);
  copyEl.appendChild(subEl);
  const pipsEl = makeEl(doc, "span", "onboarding-pips");
  pipsEl.setAttribute("aria-hidden", "true");
  copyEl.appendChild(pipsEl);
  const distEl = makeEl(doc, "span", "onboarding-dist");
  distEl.setAttribute("aria-hidden", "true");
  card.appendChild(arrowEl);
  card.appendChild(copyEl);
  card.appendChild(distEl);
  doc.body.appendChild(card);

  let started = false;
  let cardVisible = false;
  let lastStage = STAGE.idle;
  let lastCopy = null;
  let introHintText = "";
  let tick = 0;

  function isFirstRun() {
    return machine.isFirstRun();
  }

  function renderIntro(input = {}) {
    const first = isFirstRun();
    doc.body.classList.toggle("onboarding-intro", first);
    introBlock.classList.toggle("is-show", first);
    replayBtn.hidden = first;
    if (first) {
      const device = hintDevice(input, { coarse, beforeStart: true });
      const text = controlsHint(device);
      introHintText = text;
      introHint.textContent = text;
    }
  }

  function nearestOrb(player) {
    const list = getOrbs() || [];
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (!o) continue;
      const dx = o.x - player.x;
      const dz = o.z - player.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
    return best;
  }

  function renderCard(input) {
    const snap = machine.snapshot();
    const player = getPlayer() || {};
    const beacon = snap.stage === STAGE.shrine ? getBeacon() : null;
    const copy = goalFor(snap.stage, {
      hint: cardHint(hintDevice(input, { coarse })),
      carried: snap.carried,
      beaconDistance: beacon ? beacon.distance : undefined,
    });
    if (!copy) return;
    // Celebration morphs into the Bloom Run handover before it ends, so the
    // card never sits empty and the next goal is named immediately.
    const handover = snap.stage === STAGE.win && (snap.winTime || 0) >= HANDOVER_SECONDS;
    const sub = handover ? "Bloom Run \u00b7 wake 3 shrines" : copy.sub;
    const pips = copy.pips || "";
    if (!lastCopy || lastCopy.goal !== copy.goal) goalEl.textContent = copy.goal;
    if (!lastCopy || lastCopy.sub !== sub) subEl.textContent = sub;
    if (!lastCopy || lastCopy.dist !== copy.dist) distEl.textContent = copy.dist;
    if (!lastCopy || lastCopy.pips !== pips) pipsEl.textContent = pips;
    lastCopy = { goal: copy.goal, sub, dist: copy.dist, pips };

    // Bearing arrow: nearest light while gathering, the shrine afterwards.
    let target = null;
    if (snap.stage === STAGE.collect) target = nearestOrb(player);
    else if (snap.stage === STAGE.shrine && beacon) target = beacon;
    if (target && snap.stage !== STAGE.win) {
      const dx = target.x - (player.x || 0);
      const dz = target.z - (player.z || 0);
      const deg = (-bearingTo(player.yaw, dx, dz) * 180) / Math.PI;
      arrowEl.style.transform = "rotate(" + Math.round(deg) + "deg)";
      arrowEl.classList.remove("is-off");
    } else {
      arrowEl.classList.add("is-off");
    }
    card.classList.toggle("is-win", snap.stage === STAGE.win);
    if (snap.stage !== lastStage) {
      lastStage = snap.stage;
      card.classList.remove("is-pop");
      void card.offsetWidth;
      card.classList.add("is-pop");
    }
  }

  function setCard(show) {
    if (show === cardVisible) return;
    cardVisible = show;
    card.classList.toggle("is-show", show);
    if (!show) lastCopy = null;
  }

  function begin() {
    started = true;
    doc.body.classList.remove("onboarding-intro");
    const active = machine.begin();
    if (active) {
      doc.body.classList.add("is-onboarding");
      setCard(true);
      renderCard(getInput());
    } else {
      doc.body.classList.remove("is-onboarding");
      setCard(false);
    }
    return active;
  }

  function update(dt, input = {}, playing = false) {
    // Intro hint keeps up with a gamepad plugged in before Start.
    if (!playing) {
      const device = hintDevice(input, { coarse, beforeStart: true });
      const text = controlsHint(device);
      if (text !== introHintText && isFirstRun()) {
        introHintText = text;
        introHint.textContent = text;
      }
    }

    const beacon = getBeacon();
    machine.update({
      dt,
      carried: getCarried(),
      beaconDistance: beacon ? beacon.distance : null,
    });
    const snap = machine.snapshot();

    if (snap.stage === STAGE.done) {
      doc.body.classList.remove("is-onboarding");
      setCard(false);
      return;
    }
    const active = !snap.patience && (snap.stage === STAGE.collect || snap.stage === STAGE.shrine || snap.stage === STAGE.win);
    setCard(active);
    if (!active) {
      doc.body.classList.remove("is-onboarding");
      return;
    }
    tick -= dt;
    if (tick <= 0 || snap.stage !== lastStage) {
      tick = 0.12;
      renderCard(input);
    }
  }

  function onGameplayEvent(event) {
    if (!event) return;
    if (event.kind !== "delivery" && event.kind !== "payout") return;
    if (machine.onDelivery(event)) {
      doc.body.classList.add("is-onboarding");
      setCard(true);
      renderCard(getInput());
    }
  }

  function replay() {
    machine.replay();
    if (started) begin();
    else renderIntro(getInput());
    return true;
  }

  replayBtn.addEventListener("click", () => replay());

  function stats() {
    const snap = machine.snapshot();
    return {
      ...snap,
      device: hintDevice(getInput(), { coarse }),
      card: cardVisible,
    };
  }

  renderIntro(getInput());

  return { begin, update, onGameplayEvent, replay, isFirstRun, stats };
}

export default createOnboarding;
