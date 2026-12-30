// Node checks for meta progression and unlocks (LD-035): catalog integrity,
// the lumen state machine, persistence, unlock/equip logic, the guarantee
// that nothing gates the base loop, and a DOM-stub pass of the hangar.
//   node scripts/test-meta.mjs
import assert from "node:assert/strict";
import {
  META_KEY,
  META_VERSION,
  AWARDS,
  LUMEN,
  SKINS,
  TRAILS,
  POSTCARDS,
  ITEMS,
  ITEM_BY_KEY,
  DEFAULT_EQUIPPED,
  itemKey,
  itemByKey,
  mergeSaves,
  sameSaveBlob,
  createMetaState,
  UPGRADES,
  createMetaProgression,
} from "../apps/lumen-drift/meta.js";
import { REGION_IDS } from "../apps/lumen-drift/world.js";

function fakeStorage(init = {}) {
  const map = new Map(Object.entries(init));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    dump: () => Object.fromEntries(map),
  };
}

// ---------- Catalog integrity ----------
const keys = ITEMS.map(itemKey);
assert.equal(new Set(keys).size, keys.length, "item keys are unique");
assert.equal(ITEM_BY_KEY.size, ITEMS.length);
for (const item of ITEMS) {
  assert.ok(["skin", "trail", "postcard", "upgrade"].includes(item.kind), `${item.name} has a known kind`);
  assert.ok(item.name && item.desc, `${item.name} is labelled`);
  assert.ok(Number.isFinite(item.cost) && item.cost >= 0, `${item.name} has a sane cost`);
  if (item.kind === "upgrade") {
    // LD-068: upgrades deliberately carry capped gameplay numbers.
    assert.ok(item.max >= 1 && item.costs.length === item.max, `${item.name} has a level curve`);
    assert.deepEqual([...item.costs].sort((a, b) => a - b), item.costs, `${item.name} costs rise`);
    assert.ok(Object.keys(item.effect).length > 0, `${item.name} has an effect`);
    continue;
  }
  // Cosmetics: no item may carry gameplay numbers (speed, carry, ...).
  for (const banned of ["speed", "boost", "carry", "ability", "health", "damage", "radius", "multiplier"]) {
    assert.equal(banned in item, false, `${item.name} must not define ${banned}`);
  }
}
assert.equal(itemByKey("skin:kite-classic").name, "Kite Classic");
assert.equal(itemByKey("nope:nope"), null);
assert.equal(itemByKey(null), null);

// Postcards cover every region exactly once.
assert.deepEqual(POSTCARDS.map((p) => p.region).sort(), [...REGION_IDS].sort());

// The default look is always free and always exists.
for (const kind of Object.keys(DEFAULT_EQUIPPED)) {
  const item = itemByKey(kind + ":" + DEFAULT_EQUIPPED[kind]);
  assert.ok(item, `default ${kind} exists`);
  assert.equal(item.cost, 0, `default ${kind} is free`);
}

// Skins define a full paint set; trails either have a hex or follow the season.
for (const skin of SKINS) {
  for (const slot of ["ink", "hull", "hullDark", "wing", "glass"]) {
    assert.ok(Number.isFinite(skin.colors[slot]), `${skin.name}.${slot} is a color`);
  }
}
for (const trail of TRAILS) {
  assert.ok(trail.hex === null || Number.isFinite(trail.hex), `${trail.name} has a usable color`);
}

// ---------- Fresh profile ----------
const store = fakeStorage();
const meta = createMetaState({ storage: store });
let snap = meta.snapshot();
assert.equal(snap.v, META_VERSION);
assert.equal(snap.profileId, null);
assert.equal(snap.lumen, 0);
assert.equal(snap.earned, 0);
assert.equal(snap.spent, 0);
assert.deepEqual(snap.equipped, DEFAULT_EQUIPPED);
assert.equal(meta.isOwned("skin:kite-classic"), true);
assert.equal(meta.isOwned("trail:season-ribbon"), true);
assert.equal(meta.isOwned("skin:ember-moth"), false);
assert.equal(meta.equippedItem("skin").id, "kite-classic");
assert.equal(meta.equippedItem("trail").id, "season-ribbon");
assert.equal(store.getItem(META_KEY), null, "a fresh profile writes nothing until the first award");

// ---------- Awards from gameplay events ----------
assert.deepEqual(meta.awardEvent({ kind: "delivery", lights: 5 }), { amount: 5, source: "delivery" });
assert.deepEqual(meta.awardEvent({ kind: "payout", lights: 12 }), { amount: AWARDS.chapter, source: "chapter" });
assert.deepEqual(meta.awardEvent({ kind: "landmark" }), { amount: AWARDS.landmark, source: "landmark" });
assert.deepEqual(meta.awardEvent({ kind: "structure" }), { amount: AWARDS.structure, source: "structure" });
assert.equal(meta.awardEvent({ kind: "bloom" }), null, "season blooms are not a meta source");
assert.equal(meta.awardEvent({ kind: "gust", lost: 3 }), null);
assert.equal(meta.awardEvent(null), null);
assert.equal(meta.awardEvent({ kind: "delivery", lights: 0 }).amount, 0, "an empty delivery pays nothing");

const afterEvents = 5 + AWARDS.chapter + AWARDS.landmark + AWARDS.structure;
snap = meta.snapshot();
assert.equal(snap.lumen, afterEvents);
assert.equal(snap.earned, afterEvents);
assert.equal(snap.spent, 0);
assert.equal(snap.counters.deliveries, 2);
assert.equal(snap.counters.chapters, 1);
assert.equal(snap.counters.landmarks, 1);
assert.equal(snap.counters.structures, 1);

// ---------- Distance milestones ----------
const beforeDistance = meta.snapshot().lumen;
assert.equal(meta.addDistance(AWARDS.distanceStep - 1), 0, "no pay before the step");
assert.equal(meta.addDistance(1), AWARDS.distance, "the step pays once");
assert.equal(meta.snapshot().lumen, beforeDistance + AWARDS.distance);
assert.equal(meta.addDistance(AWARDS.distanceStep * 2), AWARDS.distance * 2, "a long jump pays every step");
assert.equal(meta.snapshot().odometer, AWARDS.distanceStep * 3);
assert.equal(meta.addDistance(-5), 0);
assert.equal(meta.addDistance(NaN), 0);

// ---------- Gameplay upgrades (LD-068) ----------
{
  const upMeta = createMetaState({ storage: fakeStorage(), now: () => 1000 });
  const engine = UPGRADES.find((u) => u.id === "engine");
  assert.equal(upMeta.upgradeLevel("engine"), 0);
  assert.deepEqual(upMeta.upgradeStats(), { speed: 1, thrust: 1, turn: 1, lift: 1 });
  const before = upMeta.snapshot().lumen;
  upMeta.awardEvent({ kind: "delivery", lights: engine.costs[0] });
  assert.equal(upMeta.canAfford("upgrade:engine"), true);
  const first = upMeta.unlock("upgrade:engine");
  assert.equal(first.level, 1);
  assert.equal(first.paid, engine.costs[0]);
  assert.equal(upMeta.snapshot().lumen, before);
  assert.equal(upMeta.upgradeLevel("engine"), 1);
  assert.ok(upMeta.upgradeStats().thrust > 1);
  assert.ok(upMeta.upgradeStats().speed > 1);
  assert.equal(upMeta.isOwned("upgrade:engine"), false, "not owned until max");
  assert.equal(upMeta.unlock("upgrade:engine"), null, "cannot afford the next level");
  for (let i = 0; i < 40; i++) upMeta.awardEvent({ kind: "payout" });
  upMeta.unlock("upgrade:engine");
  upMeta.unlock("upgrade:engine");
  assert.equal(upMeta.upgradeLevel("engine"), 3);
  assert.equal(upMeta.isOwned("upgrade:engine"), true);
  assert.equal(upMeta.unlock("upgrade:engine"), null, "max level cannot be bought again");
  assert.equal(upMeta.snapshot().upgrades.engine, 3);

  // Levels survive a reload and merge by max across devices.
  const reloadStore = fakeStorage();
  const firstSession = createMetaState({ storage: reloadStore, now: () => 1000 });
  firstSession.awardEvent({ kind: "delivery", lights: 100 });
  firstSession.unlock("upgrade:rudder");
  const secondSession = createMetaState({ storage: reloadStore, now: () => 1000 });
  assert.equal(secondSession.upgradeLevel("rudder"), 1);
  const merged = mergeSaves(
    { lumen: 0, upgrades: { rudder: 1, lift: 2 } },
    { lumen: 0, upgrades: { rudder: 3, lift: 1 } },
  );
  assert.equal(merged.upgrades.rudder, 3);
  assert.equal(merged.upgrades.lift, 2);
}

// ---------- Field notes (LD-068 hero content) ----------
{
  const fragStore = fakeStorage();
  const fragMeta = createMetaState({ storage: fragStore, now: () => 1000 });
  assert.equal(fragMeta.hasFragment("note:beacon:1"), false);
  const firstNote = fragMeta.collectFragment("note:beacon:1");
  assert.equal(firstNote.lumen, AWARDS.fragment);
  assert.equal(firstNote.count, 1);
  assert.equal(fragMeta.hasFragment("note:beacon:1"), true);
  assert.equal(fragMeta.collectFragment("note:beacon:1"), null, "a field note pays once");
  assert.equal(fragMeta.collectFragment("bad id!"), null);
  assert.ok(fragMeta.snapshot().fragments.includes("note:beacon:1"));
  const reloadedNotes = createMetaState({ storage: fragStore, now: () => 1000 });
  assert.equal(reloadedNotes.hasFragment("note:beacon:1"), true, "notes survive a reload");
  const mergedNotes = mergeSaves(
    { fragments: { "note:a": true } },
    { fragments: { "note:b": true } },
  );
  assert.equal(mergedNotes.fragments["note:a"], true);
  assert.equal(mergedNotes.fragments["note:b"], true, "notes merge across devices");
}

// ---------- Region postcards ----------
assert.equal(meta.visitRegion("moss"), true);
assert.equal(meta.visitRegion("moss"), false, "a region pays once");
assert.equal(meta.isOwned("postcard:moss"), true);
assert.equal(meta.isOwned("postcard:wetland"), false);
assert.ok(meta.snapshot().regions.includes("moss"));

// ---------- Unlock / equip ----------
const emberKey = "skin:ember-moth";
const ember = itemByKey(emberKey);
while (meta.snapshot().lumen < ember.cost) meta.awardEvent({ kind: "payout" });
assert.equal(meta.isOwned(emberKey), false);
assert.equal(meta.canAfford(emberKey), true);
const wallet = meta.snapshot().lumen;
assert.equal(meta.unlock(emberKey).id, "ember-moth");
assert.equal(meta.isOwned(emberKey), true);
assert.equal(meta.isEquipped(emberKey), true, "buying a skin equips it");
assert.equal(meta.snapshot().lumen, wallet - ember.cost);
assert.equal(meta.snapshot().spent, ember.cost);
assert.equal(meta.unlock(emberKey), null, "no double buy");
assert.equal(meta.snapshot().lumen, wallet - ember.cost, "no double charge");

// Equip an owned item, refuse a locked one.
assert.equal(meta.equip("trail:season-ribbon").id, "season-ribbon");
assert.equal(meta.equip("trail:aurora"), null, "cannot equip what you don't own");
// Postcards are earned, never bought.
assert.equal(meta.unlock("postcard:moss"), null);
// Unlocking a trail equips it too.
const apricot = itemByKey("trail:apricot-ember");
while (meta.snapshot().lumen < apricot.cost) meta.awardEvent({ kind: "payout" });
assert.equal(meta.unlock("trail:apricot-ember").id, "apricot-ember");
assert.equal(meta.equippedItem("trail").id, "apricot-ember");

// ---------- Persistence roundtrip ----------
const reloaded = createMetaState({ storage: store });
const saved = reloaded.snapshot();
assert.equal(saved.lumen, meta.snapshot().lumen);
assert.equal(saved.earned, meta.snapshot().earned);
assert.deepEqual(saved.equipped, { skin: "ember-moth", trail: "apricot-ember" });
assert.ok(saved.regions.includes("moss"));
assert.equal(saved.odometer, AWARDS.distanceStep * 3);

// Corrupt blob -> fresh profile, no crash.
const corrupt = fakeStorage({ [META_KEY]: "{not json" });
assert.equal(createMetaState({ storage: corrupt }).snapshot().lumen, 0);

// Blocked storage (private mode) -> session-only, no crash.
const blocked = {
  getItem() { throw new Error("blocked"); },
  setItem() { throw new Error("blocked"); },
  removeItem() { throw new Error("blocked"); },
};
const session = createMetaState({ storage: blocked });
assert.equal(session.awardEvent({ kind: "payout" }).amount, AWARDS.chapter);
assert.equal(session.snapshot().lumen, AWARDS.chapter);

// Forward compatibility: an unknown-version save still loads what it knows,
// and unknown fields (future backend data) survive our next write.
const future = fakeStorage({
  [META_KEY]: JSON.stringify({
    v: 99,
    lumen: 7,
    owned: ["skin:ember-moth"],
    equipped: { skin: "ember-moth" },
    regions: { crystal: true },
    futureField: { hello: "world" },
  }),
});
const migrated = createMetaState({ storage: future });
assert.equal(migrated.snapshot().lumen, 7);
assert.equal(migrated.isOwned("skin:ember-moth"), true);
assert.equal(migrated.equippedItem("skin").id, "ember-moth");
assert.equal(migrated.isOwned("postcard:crystal"), true);
migrated.awardEvent({ kind: "payout" });
assert.deepEqual(JSON.parse(future.getItem(META_KEY)).futureField, { hello: "world" });

// importSave/exportSave is the LD-008 cloud-save seam.
const cloud = createMetaState({ storage: fakeStorage() });
cloud.importSave({ lumen: 42, owned: ["skin:tide-glass"], equipped: { skin: "tide-glass" }, profileId: "player-1" });
assert.equal(cloud.snapshot().lumen, 42);
assert.equal(cloud.snapshot().profileId, "player-1");
assert.equal(cloud.equippedItem("skin").id, "tide-glass");
assert.equal(cloud.exportSave().profileId, "player-1");
assert.match(cloud.exportSave().cloudRecovery, /^[A-Za-z0-9_-]{16,128}$/, "every save carries a recovery secret");

// A remote blob without a recovery secret keeps the local one on import.
const localRecovery = cloud.exportSave().cloudRecovery;
cloud.importSave({ lumen: 43, updatedAt: 10 });
assert.equal(cloud.exportSave().cloudRecovery, localRecovery, "import preserves the local recovery secret");

// A legacy local blob persists a recovery secret on load without bumping updatedAt.
const legacyStore = fakeStorage({
  [META_KEY]: JSON.stringify({ v: 1, lumen: 9, updatedAt: 1234 }),
});
const legacyMeta = createMetaState({ storage: legacyStore, now: () => 9999 });
assert.match(legacyMeta.exportSave().cloudRecovery, /^[A-Za-z0-9_-]{16,128}$/);
assert.equal(legacyMeta.snapshot().updatedAt, 1234, "upgrading a legacy save does not reorder pulls");
const storedLegacy = JSON.parse(legacyStore.getItem(META_KEY));
assert.equal(storedLegacy.cloudRecovery, legacyMeta.exportSave().cloudRecovery, "the secret is persisted for later recovery");

// ---------- LD-039 merge: wallets/unlocks union, max wallet, idempotent ----------
const mRecovery = "M".repeat(24);
const localBlob = {
  v: 1,
  profileId: "p_merge",
  cloudRecovery: mRecovery,
  lumen: 25,
  earned: 40,
  spent: 15,
  owned: { "skin:kite-classic": true, "trail:season-ribbon": true, "skin:ember-moth": true },
  equipped: { skin: "ember-moth", trail: "season-ribbon" },
  regions: { moss: true },
  odometer: 1200,
  distancePaid: 1000,
  counters: { deliveries: 2, lights: 10, chapters: 1, landmarks: 0, structures: 0 },
  updatedAt: 100,
  localOnlyExtra: "keep",
  sharedExtra: "local",
};
const remoteBlobMerge = {
  v: 1,
  profileId: "p_merge",
  cloudRecovery: mRecovery,
  lumen: 50,
  earned: 70,
  spent: 20,
  owned: { "skin:kite-classic": true, "trail:season-ribbon": true, "trail:apricot-ember": true },
  equipped: { skin: "kite-classic", trail: "apricot-ember" },
  regions: { crystal: true },
  odometer: 900,
  distancePaid: 500,
  counters: { deliveries: 5, lights: 30, chapters: 0, landmarks: 1, structures: 2 },
  updatedAt: 200,
  remoteOnlyExtra: "yes",
  sharedExtra: "remote",
};
const mergedBlob = mergeSaves(localBlob, remoteBlobMerge);
assert.equal(mergedBlob.lumen, 50, "wallet takes the max of both sides");
assert.equal(mergedBlob.earned, 70);
assert.equal(mergedBlob.spent, 20);
assert.equal(mergedBlob.owned["skin:ember-moth"], true, "local unlock survives");
assert.equal(mergedBlob.owned["trail:apricot-ember"], true, "remote unlock survives");
assert.equal(mergedBlob.regions.moss, true);
assert.equal(mergedBlob.regions.crystal, true);
assert.deepEqual(mergedBlob.equipped, { skin: "kite-classic", trail: "apricot-ember" }, "newer side's loadout wins");
assert.equal(mergedBlob.odometer, 1200);
assert.equal(mergedBlob.distancePaid, 1000);
assert.deepEqual(mergedBlob.counters, { deliveries: 5, lights: 30, chapters: 1, landmarks: 1, structures: 2 });
assert.equal(mergedBlob.cloudRecovery, mRecovery);
assert.equal(mergedBlob.localOnlyExtra, "keep");
assert.equal(mergedBlob.remoteOnlyExtra, "yes");
assert.equal(mergedBlob.sharedExtra, "remote", "newer side wins unknown-key conflicts");
assert.equal(mergedBlob.updatedAt, 200);
assert.ok(sameSaveBlob(mergeSaves(mergedBlob, remoteBlobMerge), mergedBlob), "merge is idempotent");
assert.ok(sameSaveBlob(mergeSaves(mergedBlob, mergedBlob), mergedBlob));

// State-level mergeSave applies the merge in place and reports changes once.
const mergeState = createMetaState({ storage: fakeStorage(), now: () => 50 });
mergeState.importSave(localBlob);
const firstMerge = mergeState.mergeSave(remoteBlobMerge);
assert.equal(firstMerge.changed, true);
assert.equal(firstMerge.snapshot.lumen, 50);
assert.equal(mergeState.isOwned("skin:ember-moth"), true);
assert.equal(mergeState.isOwned("trail:apricot-ember"), true);
assert.equal(mergeState.isOwned("postcard:moss"), true);
assert.equal(mergeState.isOwned("postcard:crystal"), true);
assert.equal(mergeState.equippedItem("trail").id, "apricot-ember");
assert.equal(mergeState.mergeSave(remoteBlobMerge).changed, false, "second merge is a no-op");
// A remote blob with a different recovery secret adopts the remote one.
const otherRecovery = "N".repeat(24);
const remoteOther = { ...remoteBlobMerge, cloudRecovery: otherRecovery, updatedAt: 300 };
const mergedOther = mergeSaves(mergeState.exportSave(), remoteOther);
assert.equal(mergedOther.cloudRecovery, otherRecovery);

// Reset clears the wallet and storage.
const resetSnap = meta.reset();
assert.equal(resetSnap.lumen, 0);
assert.equal(store.getItem(META_KEY), null);
assert.deepEqual(resetSnap.equipped, DEFAULT_EQUIPPED);

// ---------- Nothing gates the base loop ----------
// A maxed-out profile and a fresh one must earn identically from the same
// events: unlocks never change what the loop pays.
const grind = createMetaState({ storage: fakeStorage() });
for (const item of ITEMS) {
  if (item.kind === "postcard") {
    grind.visitRegion(item.region);
    continue;
  }
  while (grind.snapshot().lumen < item.cost) grind.awardEvent({ kind: "payout" });
  grind.unlock(itemKey(item));
}
const veteran = createMetaState({ storage: fakeStorage() });
const events = [{ kind: "delivery", lights: 7 }, { kind: "payout" }, { kind: "landmark" }, { kind: "structure" }];
let grindTotal = 0;
let vetTotal = 0;
for (const ev of events) {
  grindTotal += grind.awardEvent(ev).amount;
  vetTotal += veteran.awardEvent(ev).amount;
}
assert.equal(grindTotal, vetTotal, "unlocks never change what the loop pays");
// Even an empty profile always resolves a usable default loadout.
for (const kind of ["skin", "trail"]) {
  const item = veteran.equippedItem(kind);
  assert.ok(item, `a default ${kind} always resolves`);
  assert.equal(veteran.isOwned(itemKey(item)), true);
}

// ---------- DOM wiring off the state machine ----------
// A tiny document stub (no browser on this machine): exercises the hangar
// button, panel, tabs, buy/equip flow, toasts and key handling.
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
    removeChild(child) {
      const i = node.children.indexOf(child);
      if (i >= 0) node.children.splice(i, 1);
      child.parentNode = null;
      return child;
    },
    get firstChild() {
      return node.children[0] || null;
    },
    setAttribute(k, v) { node.attributes[k] = String(v); },
    addEventListener(type, fn) { (node.listeners ||= {})[type] = fn; },
    focus() { node.focused = true; },
  };
  return node;
}

function makeDocument(storage) {
  const body = makeNode("body");
  const keyHandlers = [];
  const doc = {
    body,
    createElement: (tag) => makeNode(tag),
    querySelector: () => null,
    getElementById: () => null,
    defaultView: {
      localStorage: storage,
      addEventListener: (type, fn) => {
        if (type === "keydown") keyHandlers.push(fn);
      },
    },
  };
  return { doc, body, keyHandlers };
}

function hasClass(node, cls) {
  return String(node.className || "").split(/\s+/).includes(cls);
}

function findAll(node, cls, out = []) {
  if (hasClass(node, cls)) out.push(node);
  for (const child of node.children) findAll(child, cls, out);
  return out;
}

function find(node, cls) {
  return findAll(node, cls)[0] || null;
}

function cardFor(grid, key) {
  return findAll(grid, "hangar-item").find((c) => c.attributes["data-item"] === key) || null;
}

const domStore = fakeStorage();
const { doc, body, keyHandlers } = makeDocument(domStore);
const loadouts = [];
const hud = createMetaProgression({
  document: doc,
  storage: domStore,
  onLoadout: (item) => loadouts.push(itemKey(item)),
});

const toggleBtn = body.children.find((c) => c.id === "hangar-btn");
const panel = body.children.find((c) => c.id === "hangar");
const toast = body.children.find((c) => c.id === "meta-toast");
assert.ok(toggleBtn && panel && toast, "button, panel and toast are built");
assert.equal(panel.attributes["aria-hidden"], "true");
assert.equal(toggleBtn.attributes["aria-expanded"], "false");
assert.equal(keyHandlers.length, 1, "the module owns one keydown handler");

// Open with the I key, close with Escape.
keyHandlers[0]({ key: "i", preventDefault() {} });
assert.ok(panel.classList.contains("is-open"));
assert.ok(body.classList.contains("hangar-open"));
assert.equal(toggleBtn.attributes["aria-expanded"], "true");
let grid = find(panel, "hangar-grid");
assert.equal(findAll(grid, "hangar-item").length, SKINS.length, "the skins tab lists every skin");
assert.ok(cardFor(grid, "skin:kite-classic").classList.contains("is-equipped"));

// Buying without lumen fails loudly but changes nothing.
cardFor(grid, "skin:ember-moth").listeners.click();
assert.equal(hud.state.isOwned("skin:ember-moth"), false);
assert.ok(toast.classList.contains("is-show"));
assert.match(find(toast, "meta-toast-note").textContent, /Not enough lumen/);

// Close, then earn in play: the wallet badge updates and newly affordable
// unlocks are announced (the panel suppresses those toasts while open).
keyHandlers[0]({ key: "escape", preventDefault() {} });
assert.ok(!panel.classList.contains("is-open"));
hud.awardEvent({ kind: "payout" });
hud.awardEvent({ kind: "payout" });
hud.awardEvent({ kind: "payout" }); // 15 lumen: Ember Moth (12) is affordable
assert.equal(find(toggleBtn, "hangar-count").textContent, "15");
assert.match(find(toast, "meta-toast-note").textContent, /Ember Moth can be unlocked/);

// Reopen and buy the skin: it unlocks, equips and tells the app.
keyHandlers[0]({ key: "i", preventDefault() {} });
assert.ok(panel.classList.contains("is-open"));
grid = find(panel, "hangar-grid");
cardFor(grid, "skin:ember-moth").listeners.click();
assert.equal(hud.state.isOwned("skin:ember-moth"), true);
assert.equal(hud.state.equippedItem("skin").id, "ember-moth");
assert.deepEqual(loadouts, ["skin:ember-moth"]);
assert.match(find(toast, "meta-toast-name").textContent, /Unlocked/);

// Tabs rerender the grid.
find(panel, "hangar-tabs").children[1].listeners.click();
grid = find(panel, "hangar-grid");
assert.equal(grid.attributes["data-tab"], "trail");
assert.equal(findAll(grid, "hangar-item").length, TRAILS.length);
assert.ok(cardFor(grid, "trail:season-ribbon").classList.contains("is-equipped"));

// Postcards are collected by flying, and show up in their tab.
hud.visitRegion("crystal");
find(panel, "hangar-tabs").children[2].listeners.click();
grid = find(panel, "hangar-grid");
assert.equal(findAll(grid, "hangar-item").length, POSTCARDS.length);
const crystalCard = cardFor(grid, "postcard:crystal");
assert.ok(crystalCard.classList.contains("is-owned"));
assert.equal(find(crystalCard, "hangar-note").textContent, "Visited");

// Escape closes and hands the screen back.
keyHandlers[0]({ key: "escape", preventDefault() {} });
assert.ok(!panel.classList.contains("is-open"));
assert.ok(!body.classList.contains("hangar-open"));
assert.equal(toggleBtn.attributes["aria-expanded"], "false");

// LD-069 regression: app.js calls collectFragment on every landmark/structure
// discovery; the DOM wrapper and headless fallback must both expose it.
assert.equal(typeof hud.collectFragment, "function");
const fieldNote = hud.collectFragment("note:test-landmark");
assert.equal(fieldNote.lumen, AWARDS.fragment);
assert.equal(hud.collectFragment("note:test-landmark"), null, "a field note pays once");
hud.update(5);

// Toast lifetime is driven by update(dt), not wall-clock timers.
hud.showToast("Test", "lifetime");
assert.ok(toast.classList.contains("is-show"));
hud.update(5);
assert.ok(!toast.classList.contains("is-show"));

// No DOM at all: the module still exposes the same API surface.
const inert = createMetaProgression({ document: null });
assert.equal(inert.isOpen, false);
assert.equal(inert.open(), false);
assert.equal(typeof inert.collectFragment, "function");
assert.equal(inert.collectFragment("note:headless").lumen, AWARDS.fragment);
assert.equal(inert.equipped("skin").id, "kite-classic");

// A second session reads the same profile back.
const again = createMetaProgression({ document: makeDocument(domStore).doc, storage: domStore });
assert.equal(again.equipped("skin").id, "ember-moth");
assert.equal(again.stats().lumen, hud.stats().lumen);

// The I key never steals keystrokes from a text field.
keyHandlers[0]({ key: "i", target: { tagName: "INPUT" }, preventDefault() {} });
assert.ok(!panel.classList.contains("is-open"));

console.log("meta progression checks passed (" + ITEMS.length + " catalog items, " + LUMEN.name + " wallet)");
