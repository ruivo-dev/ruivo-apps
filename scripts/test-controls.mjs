// Node checks for the physical-key mapping in controls.js (LD-067).
//   node scripts/test-controls.mjs
import assert from "node:assert/strict";
import { keyName } from "../apps/lumen-drift/controls.js";

// Same physical key, same identity - Shift, Caps Lock or layout cannot split it.
assert.equal(keyName({ code: "KeyW", key: "w" }), "w");
assert.equal(keyName({ code: "KeyW", key: "W", shiftKey: true }), "w", "Shift+W is still W");
assert.equal(keyName({ code: "ArrowUp", key: "ArrowUp", shiftKey: true }), "arrowup", "Shift+ArrowUp is still ArrowUp");
assert.equal(keyName({ code: "ShiftLeft", key: "Shift" }), "shift");
assert.equal(keyName({ code: "ShiftRight", key: "Shift" }), "shift", "both shifts share one identity");
assert.equal(keyName({ code: "Space", key: " " }), " ");
assert.equal(keyName({ code: "Slash", key: "?" }), "/", "? and / share the legend toggle");

// Unknown codes fall back to the logical key.
assert.equal(keyName({ code: "KeyQ", key: "q" }), "q");
assert.equal(keyName({ key: "Escape" }), "escape");
assert.equal(keyName({}), "");

// The combo the player reported: each held key stays independent.
const held = new Set();
for (const event of [
  { code: "ShiftLeft", key: "Shift" },
  { code: "ArrowUp", key: "ArrowUp" },
  { code: "KeyW", key: "W" },
]) held.add(keyName(event));
assert.deepEqual([...held].sort(), ["arrowup", "shift", "w"]);
for (const event of [
  { code: "KeyW", key: "w" },
  { code: "ArrowUp", key: "ArrowUp" },
  { code: "ShiftLeft", key: "Shift" },
]) held.delete(keyName(event));
assert.equal(held.size, 0, "every key releases under its own identity");

console.log("controls checks passed (physical key mapping)");
