// Painted card art loaded from assets/cards/<key>.<ext>. Falls back silently:
// if a file is missing the card keeps its procedural sigil.

const ART = {};
const EXT = ['png', 'jpg', 'webp'];

const TAG_ELEMENT = {
  burn: 'fire', chain: 'lightning', poise: 'earth', mobility: 'wind',
  leech: 'water', mark: 'void', guard: 'earth',
};

export function artKeyFor(card) {
  if (!card) return 'void';
  return card.element || TAG_ELEMENT[card.tag] || 'void';
}

function tryLoad(key, i) {
  if (i >= EXT.length) return;
  const img = new Image();
  img.onload = () => { ART[key] = img; };
  img.onerror = () => tryLoad(key, i + 1);
  img.src = `assets/cards/${key}.${EXT[i]}`;
}

export function loadCardArt() {
  for (const key of new Set(['fire', 'water', 'earth', 'wind', 'lightning', 'void'])) {
    tryLoad(key, 0);
  }
}

export function cardArt(key) {
  const img = ART[key];
  return img && img.complete && img.naturalWidth ? img : null;
}

/** Draw an image covering the rect, centered and cropped. */
export function drawCover(ctx, img, x, y, w, h) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const iw = img.naturalWidth * s;
  const ih = img.naturalHeight * s;
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}
