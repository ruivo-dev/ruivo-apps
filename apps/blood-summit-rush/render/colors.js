// Colour + livery helpers shared by the render-layer scene and rival pack.
import * as THREE from "../vendor/three.module.js";
import { CHARACTERS } from "./characters.js";

const FIELDS = ["suit", "accent", "helmet", "membrane"];

/** Parse a hex number, CSS string, [r,g,b] array or THREE.Color into a Color. */
export function parseColor(value, fallback = 0xffffff) {
  if (value instanceof THREE.Color) return value.clone();
  if (typeof value === "number" && Number.isFinite(value)) return new THREE.Color(value);
  if (typeof value === "string") {
    const s = value.trim();
    if (!s) return new THREE.Color(fallback);
    if (/^[0-9a-f]{6}$/i.test(s)) return new THREE.Color(parseInt(s, 16));
    try {
      return new THREE.Color(s);
    } catch {
      return new THREE.Color(fallback);
    }
  }
  if (Array.isArray(value) && value.length >= 3) {
    const v = value.slice(0, 3).map(Number);
    const max = Math.max(...v);
    const c = new THREE.Color();
    if (max > 1.5) c.setRGB(v[0] / 255, v[1] / 255, v[2] / 255, THREE.SRGBColorSpace);
    else c.setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace);
    return c;
  }
  if (value && typeof value === "object" && Number.isFinite(value.r)) {
    const c = new THREE.Color();
    c.setRGB(value.r, value.g, value.b);
    return c;
  }
  return new THREE.Color(fallback);
}

/** Resolve {suit, accent, helmet, membrane} as THREE.Color values. */
export function resolvePalette(source, fallback) {
  const out = {};
  for (const k of FIELDS) {
    out[k] = parseColor(source?.[k], fallback?.[k] ?? 0xffffff);
  }
  return out;
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Find the roster character for a viewState.characterId (id, index or name). */
export function resolveCharacter(characterId) {
  if (typeof characterId === "number" && Number.isFinite(characterId)) {
    const n = CHARACTERS.length;
    return CHARACTERS[((Math.round(characterId) % n) + n) % n];
  }
  if (typeof characterId === "string" && characterId) {
    const lower = characterId.toLowerCase();
    const found = CHARACTERS.find((c) => c.id === lower || c.name.toLowerCase() === lower);
    if (found) return found;
    const num = Number(characterId);
    if (Number.isFinite(num) && characterId.trim() !== "") {
      const n = CHARACTERS.length;
      return CHARACTERS[((Math.round(num) % n) + n) % n];
    }
    return CHARACTERS[hashStr(lower) % CHARACTERS.length];
  }
  return CHARACTERS[0];
}

/**
 * Resolve the player's character and effective palette from viewState
 * (characterId + optional livery id, hex or {suit,accent,helmet,membrane}).
 */
export function resolvePlayerPalette(characterId, livery) {
  const character = resolveCharacter(characterId);
  let palette = { ...character.colors };
  if (typeof livery === "string") {
    const liv = (character.liveries || []).find((l) => l.id === livery);
    if (liv) palette = { ...palette, ...(liv.colors || {}) };
    else if (/^(#|0x)?[0-9a-f]{3,8}$/i.test(livery.trim())) palette = { ...palette, suit: livery };
    else if (livery.trim()) palette = { ...palette, suit: livery };
  } else if (typeof livery === "number") {
    palette = { ...palette, suit: livery };
  } else if (livery && typeof livery === "object") {
    palette = { ...palette, ...livery };
  }
  const colors = resolvePalette(palette, character.colors);
  return { character, colors, palette };
}

export function paletteKey(palette) {
  return FIELDS.map((k) => (palette?.[k] instanceof THREE.Color ? palette[k].getHexString() : String(palette?.[k] ?? ""))).join("|");
}

export const RIVAL_DEFAULT_NAMES = ["KESTREL", "MISTRAL", "ONYX", "HALO", "RIVET"];
export const RIVAL_DEFAULT_PALETTES = [
  { suit: 0xe23b5a, accent: 0x2a0d14, helmet: 0xffe6ea, membrane: 0xff7d92 },
  { suit: 0xf5b93a, accent: 0x2a1d05, helmet: 0xfff3d6, membrane: 0xffd27a },
  { suit: 0x9b6bff, accent: 0x170d2a, helmet: 0xf0e6ff, membrane: 0xc2a0ff },
  { suit: 0x2ec4b6, accent: 0x08201d, helmet: 0xe3fff9, membrane: 0x7fe6dc },
  { suit: 0x3d7bff, accent: 0x0b1530, helmet: 0xe1ecff, membrane: 0x86adff },
];
export const RIVAL_SHAPE_IDS = ["swift", "albatross", "harrier", "merlin", "condor"];

/** Resolve one viewState.rivals[i] entry into {name, colors, shapeId}. */
export function resolveRivalEntry(entry, index) {
  const i = ((index % 5) + 5) % 5;
  const base = RIVAL_DEFAULT_PALETTES[i];
  const name = (entry && entry.name ? String(entry.name) : RIVAL_DEFAULT_NAMES[i]).toUpperCase();
  const src = entry || {};
  const raw = {
    suit: src.suit ?? src.color ?? base.suit,
    accent: src.accent ?? base.accent,
    helmet: src.helmet ?? base.helmet,
    membrane: src.membrane ?? base.membrane,
  };
  const colors = resolvePalette(raw, base);
  return { name, colors, raw, shapeId: RIVAL_SHAPE_IDS[i] };
}
