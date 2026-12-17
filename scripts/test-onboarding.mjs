// Node checks for the first-flight onboarding (LD-034): the state machine,
// localStorage gating, adaptive copy, bearing math and the guaranteed shrine.
//   node scripts/test-onboarding.mjs
import assert from "node:assert/strict";
import {
  ONBOARDING_KEY,
  STAGE,
  bearingTo,
  controlsHint,
  createOnboarding,
  createOnboardingState,
  goalFor,
  hintDevice,
  onboardingStored,
  storeOnboarding,
} from "../apps/lumen-drift/onboarding.js";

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

// ---------- Approaching the shrine flips the goal even with no carry ----------
const approaching = createOnboardingState({});
approaching.begin();
approaching.update({ dt: 0.1, carried: 0, beaconDistance: 60 });
assert.equal(approaching.snapshot().stage, STAGE.shrine);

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

// ---------- Goal copy per stage ----------
assert.equal(goalFor(STAGE.collect, { hint: "H" }).goal, "Gather the drifting lights");
assert.equal(goalFor(STAGE.collect, { hint: "H" }).sub, "H");
assert.equal(goalFor(STAGE.shrine, { carried: 0, beaconDistance: 42.4 }).dist, "42");
assert.equal(goalFor(STAGE.shrine, { carried: 2, beaconDistance: 42.4 }).sub, "deliver your lights");
assert.equal(goalFor(STAGE.shrine, { carried: 0, beaconDistance: 42.4 }).sub, "gather a light on the way");
assert.ok(goalFor(STAGE.win, {}).goal.includes("shrine"));
assert.equal(goalFor(STAGE.done, {}), null);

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
assert.equal(card.children[1].children[0].textContent, "Gather the drifting lights");

carried = 3;
beacon = { x: 10, z: -100, distance: 100 };
onboarding.update(0.2, input, true);
assert.equal(card.children[1].children[0].textContent, "Fly to the glowing shrine");
assert.equal(card.children[2].textContent, "100");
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

console.log("onboarding checks passed");
