// Node checks for the first-flight onboarding (LD-034): the state machine,
// localStorage gating, adaptive copy, bearing math and the guaranteed shrine.
//   node scripts/test-onboarding.mjs
import assert from "node:assert/strict";
import {
  ONBOARDING_KEY,
  STAGE,
  bearingTo,
  cardHint,
  controlsHint,
  createOnboarding,
  createOnboardingState,
  formatDistance,
  goalFor,
  guidedBeacon,
  hintDevice,
  onboardingStored,
  storeOnboarding,
} from "../apps/lumen-drift/onboarding.js";
import {
  STORM_FIRST_PERIOD,
  STORM_GRACE,
  STORM_PERIOD,
  createGameplay,
  gustLoss,
  stormPhaseAt,
} from "../apps/lumen-drift/gameplay.js";

function fakeStorage(init = {}) {
  const map = new Map(Object.entries(init));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    dump: () => Object.fromEntries(map),
  };
}

// ---------- Storage gating ----------
const storage = fakeStorage();
assert.equal(onboardingStored(storage), false);
storeOnboarding(storage, true);
assert.equal(onboardingStored(storage), true);
assert.equal(storage.getItem(ONBOARDING_KEY), "1");
storeOnboarding(storage, false);
assert.equal(onboardingStored(storage), false);

// A throwing storage (private mode) is a no-op, not a crash.
const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
assert.equal(onboardingStored(blocked), false);
storeOnboarding(blocked, true);
storeOnboarding(null, true);

// ---------- The happy path: collect -> shrine -> win -> done ----------
const first = fakeStorage();
const sm = createOnboardingState({ storage: first });
assert.equal(sm.isFirstRun(), true);
assert.equal(sm.snapshot().stage, STAGE.idle);
assert.equal(sm.begin(), true);
assert.equal(sm.snapshot().stage, STAGE.collect);

sm.update({ dt: 0.1, carried: 1, beaconDistance: 320 });
assert.equal(sm.snapshot().stage, STAGE.collect);
// Carrying lights is not enough: the goal only moves on when a shrine is in
// range (otherwise the arrow would have nothing to point at).
sm.update({ dt: 0.1, carried: 3, beaconDistance: null });
assert.equal(sm.snapshot().stage, STAGE.collect);
sm.update({ dt: 0.1, carried: 2, beaconDistance: 320 });
assert.equal(sm.snapshot().stage, STAGE.shrine);

assert.equal(sm.onDelivery({ lights: 4 }), true);
assert.equal(sm.snapshot().stage, STAGE.win);
assert.equal(sm.snapshot().delivered, 4);
assert.equal(first.getItem(ONBOARDING_KEY), "1", "the early win persists the flag");

sm.update({ dt: 3, carried: 0 });
assert.equal(sm.snapshot().stage, STAGE.win);
sm.update({ dt: 3, carried: 0 });
assert.equal(sm.snapshot().stage, STAGE.done);

// ---------- Second run: gated off ----------
const second = createOnboardingState({ storage: first });
assert.equal(second.isFirstRun(), false);
assert.equal(second.begin(), false);
assert.equal(second.snapshot().stage, STAGE.done);

// ---------- Replay re-arms it ----------
second.replay();
assert.equal(second.isFirstRun(), true);
assert.equal(first.getItem(ONBOARDING_KEY), null);
assert.equal(second.begin(), true);
assert.equal(second.snapshot().stage, STAGE.collect);

// ---------- An existing journey skips the flow (and is remembered) ----------
const veteranStore = fakeStorage();
const veteran = createOnboardingState({ storage: veteranStore, experienced: true });
assert.equal(veteran.isFirstRun(), false);
assert.equal(veteran.begin(), false);
assert.equal(veteranStore.getItem(ONBOARDING_KEY), "1");
// ...but an explicit replay still works.
veteran.replay();
assert.equal(veteran.begin(), true);

// ---------- The goal never flips to the shrine empty-handed ----------
// (Judge 2 P0-5 / Judge 4 P0-5: collect persists until >=2 carried, or the
// shrine is reached WITH a light aboard.)
const approaching = createOnboardingState({});
approaching.begin();
approaching.update({ dt: 0.1, carried: 0, beaconDistance: 60 });
assert.equal(approaching.snapshot().stage, STAGE.collect, "zero carry keeps the collect goal");
approaching.update({ dt: 0.1, carried: 0, beaconDistance: 26 });
assert.equal(approaching.snapshot().stage, STAGE.collect, "reaching the shrine empty-handed still gathers first");
approaching.update({ dt: 0.1, carried: 1, beaconDistance: 26 });
assert.equal(approaching.snapshot().stage, STAGE.shrine, "shrine reached with a light flips the goal");
const holding = createOnboardingState({});
holding.begin();
holding.update({ dt: 0.1, carried: 1, beaconDistance: 320 });
assert.equal(holding.snapshot().stage, STAGE.collect, "one light + distant shrine stays collecting");
holding.update({ dt: 0.1, carried: 2, beaconDistance: 320 });
assert.equal(holding.snapshot().stage, STAGE.shrine, "two lights flips the goal");

// ---------- Patience bows out of the UI without losing the win ----------
const patient = createOnboardingState({ storage: fakeStorage() });
patient.begin();
for (let i = 0; i < 160; i++) patient.update({ dt: 1, carried: 0, beaconDistance: 500 });
assert.equal(patient.snapshot().patience, true);
assert.equal(patient.snapshot().stage, STAGE.collect);
patient.onDelivery({ lights: 1 });
assert.equal(patient.snapshot().stage, STAGE.win);

// ---------- Adaptive hint picks the device actually in use ----------
assert.equal(hintDevice({ source: "touch" }), "touch");
assert.equal(hintDevice({ source: "gamepad" }), "gamepad");
assert.equal(hintDevice({ source: "mouse" }), "keyboard");
assert.equal(hintDevice({ source: "keyboard" }), "keyboard");
assert.equal(hintDevice({ source: "keyboard" }, { coarse: true }), "touch");
assert.equal(hintDevice({ source: "keyboard", gamepadConnected: true }, { beforeStart: true }), "gamepad");
assert.equal(hintDevice({ source: "touch" }, { beforeStart: true, coarse: true }), "touch");

const hints = ["keyboard", "touch", "gamepad"].map(controlsHint);
assert.equal(new Set(hints).size, 3, "each device gets its own hint");
for (const h of hints) assert.ok(h.length > 10 && h.length < 80, `hint stays short: ${h}`);
assert.ok(hints[1].includes("thumb"));
assert.ok(hints[2].includes("stick"));

// ---------- Bearing: 0 ahead, negative right, positive left ----------
assert.ok(Math.abs(bearingTo(0, 0, -10)) < 1e-9);
assert.ok(bearingTo(0, 10, 0) < 0);
assert.ok(bearingTo(0, -10, 0) > 0);
assert.ok(Math.abs(Math.abs(bearingTo(0, 0, 10)) - Math.PI) < 1e-9);
for (const yaw of [0, 1.2, 3, -2.5, Math.PI * 1.9]) {
  for (const [dx, dz] of [[0, -1], [1, 0], [-1, 0], [0, 1], [3, -4]]) {
    const b = bearingTo(yaw, dx, dz);
    assert.ok(b >= -Math.PI && b <= Math.PI, "bearing wraps into [-pi, pi]");
  }
}

// ---------- Goal copy per stage (tightened in LD-041) ----------
assert.equal(goalFor(STAGE.collect, { hint: "H" }).goal, "Gather the lights ahead");
assert.equal(goalFor(STAGE.collect, { hint: "H" }).sub, "H");
assert.equal(goalFor(STAGE.shrine, { carried: 0, beaconDistance: 42.4 }).dist, "42 u");
assert.equal(goalFor(STAGE.shrine, { carried: 2, beaconDistance: 42.4 }).sub, "deliver them");
assert.equal(goalFor(STAGE.shrine, { carried: 0, beaconDistance: 42.4 }).sub, "gather a light");
assert.equal(goalFor(STAGE.shrine, { carried: 0, beaconDistance: 0.2 }).dist, "1 u");
assert.equal(goalFor(STAGE.shrine, { carried: 0, beaconDistance: NaN }).dist, "");
assert.ok(goalFor(STAGE.win, {}).goal.includes("shrine"));
assert.equal(goalFor(STAGE.win, {}).sub, "the valley blooms");
assert.equal(goalFor(STAGE.done, {}), null);

// Card hint is a short separate line so it fits desktop and 170px touch cards.
assert.equal(formatDistance(368.4), "368 u");
for (const d of ["keyboard", "touch", "gamepad"]) {
  const short = cardHint(d);
  assert.ok(short.length > 8 && short.length <= 26, `card hint stays short: ${short}`);
  assert.ok(controlsHint(d).length > short.length, "full hint stays on the intro card");
}
assert.ok(cardHint("touch").includes("thumb"));
assert.ok(cardHint("gamepad").includes("stick"));

// ---------- Shrine-ahead guidance (LD-041) ----------
// Nearest beacon strictly ahead of the ship, never one behind or beside it.
const beaconList = [
  { type: "beacon", x: 27.5, z: 99.6 },   // behind spawn
  { type: "beacon", x: 5, z: -12 },      // too close / alongside
  { type: "beacon", x: 24.6, z: -367.6 },
  { type: "beacon", x: -25.7, z: -625.0 },
  { type: "pavilion", x: 0, z: -80 },
];
const guided = guidedBeacon({ x: 1.9, z: 0 }, beaconList);
assert.equal(guided.x, 24.6);
assert.equal(guided.z, -367.6);
assert.ok(Math.abs(guided.distance - Math.hypot(24.6 - 1.9, -367.6)) < 1e-9);
assert.equal(guidedBeacon({ x: 0, z: 0 }, [{ type: "beacon", x: 0, z: 50 }]), null);
assert.equal(guidedBeacon({ x: 0, z: 0 }, null), null);

// ---------- DOM wiring off the state machine ----------
// A tiny document stub (no browser on this machine): exercises the intro
// strip, the goal card, the win handoff and replay without any rendering.
function makeClassList() {
  const set = new Set();
  return {
    add: (...names) => names.forEach((n) => set.add(n)),
    remove: (...names) => names.forEach((n) => set.delete(n)),
    contains: (n) => set.has(n),
    toggle: (n, force) => {
      const on = force === undefined ? !set.has(n) : !!force;
      if (on) set.add(n); else set.delete(n);
      return on;
    },
  };
}

function makeNode(tag) {
  const node = {
    tagName: tag.toUpperCase(),
    children: [],
    parentNode: null,
    className: "",
    textContent: "",
    hidden: false,
    style: {},
    attributes: {},
    classList: makeClassList(),
    appendChild(child) {
      child.parentNode = node;
      node.children.push(child);
      return child;
    },
    insertBefore(child, ref) {
      const i = ref ? node.children.indexOf(ref) : node.children.length;
      child.parentNode = node;
      node.children.splice(i < 0 ? node.children.length : i, 0, child);
      return child;
    },
    setAttribute(k, v) { node.attributes[k] = String(v); },
    get nextSibling() {
      if (!node.parentNode) return null;
      const i = node.parentNode.children.indexOf(node);
      return node.parentNode.children[i + 1] || null;
    },
    addEventListener(type, fn) { (node.listeners ||= {})[type] = fn; },
    click() { node.listeners?.click?.(); },
  };
  return node;
}

const stubStorage = fakeStorage();
const body = makeNode("body");
const panel = makeNode("div");
const startButton = makeNode("button");
panel.appendChild(startButton);
const stubDoc = {
  body,
  createElement: (tag) => makeNode(tag),
  getElementById: (id) => (id === "start-btn" ? startButton : null),
  querySelector: (sel) => (sel === "#intro .panel" ? panel : null),
  defaultView: { localStorage: stubStorage, matchMedia: () => ({ matches: false }) },
};
let carried = 0;
let beacon = null;
let input = { source: "keyboard", gamepadConnected: false };
const onboarding = createOnboarding({
  document: stubDoc,
  storage: stubStorage,
  getInput: () => input,
  getPlayer: () => ({ x: 0, y: 6, z: 0, yaw: 0 }),
  getBeacon: () => beacon,
  getOrbs: () => [{ x: 0, y: 0, z: -10 }, { x: 5, y: 0, z: -20 }],
  getCarried: () => carried,
  hasProgress: () => false,
});

assert.equal(onboarding.isFirstRun(), true);
assert.ok(body.classList.contains("onboarding-intro"));
const introStrip = panel.children[0];
assert.ok(introStrip.classList.contains("is-show"));
assert.equal(panel.children[1].className, "onboarding-replay");
assert.equal(panel.children[1].hidden, true);

onboarding.update(0.016, input, false);
assert.ok(introStrip.children[1].textContent.includes("WASD"));
input = { source: "keyboard", gamepadConnected: true };
onboarding.update(0.016, input, false);
assert.ok(introStrip.children[1].textContent.includes("stick"), "intro hint follows a connected pad");
input = { source: "keyboard", gamepadConnected: false };

assert.equal(onboarding.begin(), true);
assert.ok(body.classList.contains("is-onboarding"));
assert.ok(!body.classList.contains("onboarding-intro"));
onboarding.update(0.2, input, true);
const card = body.children.find((c) => c.className === "onboarding-hud");
assert.ok(card && card.classList.contains("is-show"));
assert.equal(card.children[1].children[0].textContent, "Gather the lights ahead");
assert.equal(card.children[1].children[1].textContent, cardHint("keyboard"));

carried = 3;
beacon = { x: 10, z: -100, distance: 100 };
onboarding.update(0.2, input, true);
assert.equal(card.children[1].children[0].textContent, "Fly to the glowing shrine");
assert.equal(card.children[2].textContent, "100 u");
assert.match(card.children[0].style.transform, /rotate\(/);

onboarding.onGameplayEvent({ kind: "delivery", lights: 4 });
assert.equal(card.children[1].children[0].textContent, "First shrine lit ✦");
assert.ok(card.classList.contains("is-win"));
assert.equal(stubStorage.getItem(ONBOARDING_KEY), "1");

for (let i = 0; i < 20; i++) onboarding.update(0.5, input, true);
assert.ok(!body.classList.contains("is-onboarding"), "hands back to the quest HUD");
assert.ok(!card.classList.contains("is-show"));

onboarding.replay();
assert.equal(onboarding.isFirstRun(), true);
assert.equal(stubStorage.getItem(ONBOARDING_KEY), null);

// ---------- A shrine is guaranteed ahead of spawn ----------
// structures.js is imported after the pure checks so the core flow can be
// tested even where the Three.js build is unavailable.
const THREE = await import("../apps/lumen-drift/three.module.min.js");
const { createWorld } = await import("../apps/lumen-drift/world.js");
const { createStructures, structureAnchor } = await import("../apps/lumen-drift/structures.js");
const world = createWorld();

// The beacon stream is deterministic: the closest shrine ahead of spawn.
let starter = null;
for (let i = -6; i <= 0; i++) {
  const a = structureAnchor(world, "beacon", i);
  if (!a || a.z > -40) continue;
  if (!starter || a.z > starter.z) starter = a;
}
assert.ok(starter, "the beacon stream has a shrine ahead of spawn");
assert.ok(starter.z > -420, `the first shrine ahead is within a minute of flight (z=${starter.z.toFixed(1)})`);

// And it is streamed in (never de-overlapped away) by the time the ship is
// mid-way to it.
const structures = createStructures(THREE, { world });
const midX = world.canyonCenter(-200);
structures.update(0.016, 0, midX, 6, -200, 0, 10, true);
const near = structures.nearest(midX, -200, "beacon");
assert.ok(near, "a beacon is active mid-valley");
assert.equal(near.structure.id, starter.id, "the starter shrine is the active one");
assert.ok(near.distance < 180, `it is close by then (${near.distance.toFixed(1)})`);

// The guided beacon helper picks that same first shrine ahead of spawn.
const spawnX = world.canyonCenter(0);
const realBeacons = [];
for (let i = -6; i <= 2; i++) {
  const a = structureAnchor(world, "beacon", i);
  if (a) realBeacons.push(a);
}
const guidedStarter = guidedBeacon({ x: spawnX, z: 0 }, realBeacons);
assert.ok(guidedStarter, "guidedBeacon finds the shrine ahead of spawn");
assert.equal(guidedStarter.z, starter.z);
assert.ok(Math.abs(guidedStarter.distance - Math.hypot(starter.x - spawnX, starter.z)) < 1e-9);

// LD-069: beacons are protected from de-overlap, so the starter shrine is a
// real active structure from spawn (no more phantom guide to a culled beacon).
const freshStructures = createStructures(THREE, { world });
const activeStarter = guidedBeacon({ x: spawnX, z: 0 }, freshStructures.structures);
assert.ok(activeStarter, "the active starter shrine is present from spawn");
assert.equal(activeStarter.z, starter.z);
const streamAhead = freshStructures.ahead("beacon", spawnX, 0);
assert.ok(streamAhead, "structures.ahead finds a shrine ahead from spawn");
assert.equal(streamAhead.id, starter.id);
assert.ok(Math.abs(streamAhead.distance - guidedStarter.distance) < 1e-9);
// At the shrine itself (within minAhead), the next one ahead is chosen.
const nextAhead = freshStructures.ahead("beacon", starter.x, starter.z);
assert.ok(nextAhead && nextAhead.z < starter.z - 20, "the next shrine ahead follows it");
assert.equal(freshStructures.ahead("beacon", spawnX, 0, 2000), null);

// ---------- LD-041: storm grace window and softer first cycle ----------
// Pure schedule + loss fractions first.
assert.equal(stormPhaseAt(0).phase, "calm");
assert.equal(stormPhaseAt(17).phase, "calm");
assert.equal(stormPhaseAt(18).phase, "warn");
assert.equal(stormPhaseAt(25).phase, "gust");
assert.equal(stormPhaseAt(25).cycle, 0);
assert.equal(stormPhaseAt(25).first, true);
assert.equal(stormPhaseAt(STORM_FIRST_PERIOD + 14).phase, "calm");
assert.equal(stormPhaseAt(STORM_FIRST_PERIOD + 15).phase, "warn");
assert.equal(stormPhaseAt(STORM_FIRST_PERIOD + 21).phase, "gust");
assert.equal(stormPhaseAt(STORM_FIRST_PERIOD + 21).cycle, 1);
assert.equal(stormPhaseAt(STORM_FIRST_PERIOD + 21).first, false);
assert.equal(STORM_FIRST_PERIOD > STORM_PERIOD, true);
assert.equal(gustLoss(8, true), 2);
assert.equal(gustLoss(5, true), 2);
assert.equal(gustLoss(1, true), 1);
assert.equal(gustLoss(0, true), 0);
assert.equal(gustLoss(8, false), 4);
assert.equal(gustLoss(5, false), 3);
assert.equal(gustLoss(0, false), 0);

// Drive the real gameplay module with a fake structures API (no browser).
function stormHarness() {
  const pings = [];
  let shelterDist = Infinity;
  const api = {
    drainEvents: () => pings.splice(0),
    nearest: (x, z, type) => {
      if (type !== "beacon" || !Number.isFinite(shelterDist)) return null;
      return { structure: { id: "beacon:-2", type: "beacon" }, distance: shelterDist };
    },
  };
  const gp = createGameplay(THREE, { world, getStructures: () => [], getStructuresApi: () => api });
  const sx = world.canyonCenter(0);
  let t = 0;
  function step(dt, count = 1) {
    const out = [];
    for (let i = 0; i < count; i++) {
      t += dt;
      gp.update(dt, t, sx, 6, 0, true);
      out.push(...gp.drainEvents());
    }
    return out;
  }
  return { gp, pings, step, setShelter: (d) => { shelterDist = d; } };
}

// (a) With no delivery, the first 45 s stay calm and hold the carry.
const h = stormHarness();
h.gp.reset();
for (let i = 0; i < 5; i++) h.gp.addLight(0, 6, 0);
assert.equal(h.gp.stats().quest.storm, "held");
let evs = h.step(0.25, 176); // 44 s
assert.equal(evs.filter((e) => e.kind === "gust").length, 0, "no gust during the first 44 s");
assert.equal(h.gp.stats().quest.storm, "held");
assert.equal(h.gp.stats().quest.graceLeft, 1);
assert.equal(h.gp.stats().carried, 5, "carry is untouched during grace");

// Crossing 45 s starts the soft first cycle: calm -> warn -> gust.
evs = h.step(0.25, 4); // 45 s total
assert.equal(evs.filter((e) => e.kind === "gust").length, 0);
assert.equal(h.gp.stats().quest.storm, "calm");
assert.equal(h.gp.stats().quest.graceLeft, 0);
assert.equal(h.gp.stats().quest.firstCycle, true);
let sawWarn = false;
let gust = null;
for (let i = 0; i < 120 && !gust; i++) {
  const e = h.step(0.25, 1);
  if (h.gp.stats().quest.storm === "warn") sawWarn = true;
  gust = e.find((x) => x.kind === "gust") || null;
}
assert.ok(sawWarn, "the first cycle warns before gusting");
assert.ok(gust, "the first gust fires after the grace window");
assert.equal(gust.lost, 2, "first gust scatters a quarter of 5 (ceil 1.25 = 2)");
assert.equal(h.gp.stats().carried, 3);
assert.equal(gust.kind, "gust");
assert.ok(h.gp.stats().quest.firstCycle, "that gust was still the opening cycle");

// The second cycle is the normal rhythm: half the carry.
for (let i = 0; i < 5; i++) h.gp.addLight(0, 6, 0); // 3 -> 8
let gust2 = null;
for (let i = 0; i < 120 && !gust2; i++) {
  const e = h.step(0.25, 1);
  gust2 = e.find((x) => x.kind === "gust") || null;
}
assert.ok(gust2, "the next cycle gusts again");
assert.equal(gust2.lost, 4, "second gust scatters half of 8");
assert.equal(h.gp.stats().carried, 4);
assert.equal(h.gp.stats().quest.firstCycle, false);

// (b) A first delivery ends the grace window early and starts the soft cycle.
const d = stormHarness();
d.gp.reset();
for (let i = 0; i < 4; i++) d.gp.addLight(0, 6, 0);
d.step(0.25, 8); // 2 s in, still held
assert.equal(d.gp.stats().quest.storm, "held");
d.pings.push({ type: "beacon", id: "beacon:-2", name: "Beacon Shrine", x: world.canyonCenter(0), y: 0, z: 0 });
evs = d.step(0.25, 1);
assert.ok(evs.some((e) => e.kind === "delivery"), "an empty-handed ping with carry delivers");
assert.equal(d.gp.stats().carried, 0);
assert.equal(d.gp.stats().quest.storm, "calm", "first delivery ends the grace window");
assert.equal(d.gp.stats().quest.graceLeft, 0);
for (let i = 0; i < 8; i++) d.gp.addLight(0, 6, 0);
evs = d.step(0.25, 93); // ~23.25 s after delivery, before the first gust
assert.equal(evs.filter((e) => e.kind === "gust").length, 0, "no gust before the soft cycle finishes");
let deliveredGust = null;
for (let i = 0; i < 12 && !deliveredGust; i++) {
  const e = d.step(0.25, 1);
  deliveredGust = e.find((x) => x.kind === "gust") || null;
}
assert.ok(deliveredGust, "the soft cycle gusts after its longer calm");
assert.equal(deliveredGust.lost, 2, "first gust scatters a quarter of 8");

// (c) A shrine within shelter radius still holds the gust entirely.
const s = stormHarness();
s.gp.reset();
for (let i = 0; i < 8; i++) s.gp.addLight(0, 6, 0);
s.setShelter(10);
s.step(0.25, 180); // past 45 s
let shelteredGust = null;
for (let i = 0; i < 120 && !shelteredGust; i++) {
  const e = s.step(0.25, 1);
  if (e.some((x) => x.kind === "gust")) shelteredGust = e.find((x) => x.kind === "gust");
}
assert.equal(shelteredGust, null, "sheltered carry is not scattered");
assert.equal(s.gp.stats().carried, 8);

console.log("onboarding checks passed");
