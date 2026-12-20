// Pixel primitives: offscreen canvases, string-map sprite compilation and the
// few drawing helpers the engine needs for placeholder art.
//
// This is deliberately tiny. WS-3 owns the real art pipeline (js/art/); everything
// here produces engine-side placeholders with whole-pixel fills only.

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w | 0);
  c.height = Math.max(1, h | 0);
  const ctx = c.getContext('2d');
  if (ctx) ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

// Compile one or more frames of palette-indexed rows into cached canvases.
//   rows:   ['..##..', '.#..#.', ...], legend: { '#': '#e8503a', ... }
//   anchor: pixel of the sprite that lands on the world position (feet, bottom-centre).
export function compileFrames(frames, legend, { ax = 0, ay = 0, shadow = null } = {}) {
  const h = frames[0].length;
  let w = 0;
  for (const row of frames[0]) w = Math.max(w, row.length);
  const canvases = frames.map((rows) => {
    const [c, g] = makeCanvas(w, h);
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      for (let x = 0; x < row.length; x++) {
        const col = legend[row[x]];
        if (!col) continue;
        g.fillStyle = col;
        g.fillRect(x, y, 1, 1);
      }
    }
    return c;
  });
  return { w, h, ax, ay, frames: canvases, flipped: null, shadow };
}

// rgba()/rgb()/hex colour with a new alpha. Called at bake time, not per frame.
export function withAlpha(color, a) {
  if (color[0] === '#') {
    const v = parseInt(color.slice(1), 16);
    return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a})`;
  }
  return color.replace(/[\d.]+\)$/, `${a})`);
}

// A soft radial disc baked once at quarter resolution: the light layer is
// allowed to be soft (it is upscaled with smoothing); everything else is not.
export function bakeRadial(color, radius, mid = 0.32) {
  const R = Math.max(2, Math.round(radius / 4));
  const [c, g] = makeCanvas(R * 2, R * 2);
  const grd = g.createRadialGradient(R, R, 0, R, R, R);
  grd.addColorStop(0, withAlpha(color, 1));
  grd.addColorStop(0.5, withAlpha(color, mid));
  grd.addColorStop(1, withAlpha(color, 0));
  g.fillStyle = grd;
  g.fillRect(0, 0, R * 2, R * 2);
  return c;
}

// Hard-edged 2:1 ellipse, whole scanlines only (no canvas ellipse antialiasing).
export function fillEllipse(ctx, cx, cy, rx, ry, color) {
  if (rx < 0.5 || ry < 0.5) return;
  ctx.fillStyle = color;
  const X = Math.round(cx), Y = Math.round(cy), R = Math.max(1, Math.round(ry));
  for (let dy = -R; dy <= R; dy++) {
    const k = (dy + 0.5) / (R + 0.5);
    const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - k * k)));
    if (hw > 0) ctx.fillRect(X - hw, Y + dy, hw * 2, 1);
  }
}
