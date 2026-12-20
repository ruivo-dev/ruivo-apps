// Touch controls: an analog stick for movement, action buttons during a run,
// and a navigation bar for menus. Drawn on the HUD layer at 1920x1080 and hit
// tested in the same space, so it stays aligned however the canvas is scaled.

const W = 1920;
const H = 1080;

export function runLayout() {
  return {
    stick: { x: 300, y: 790, r: 150, knob: 58 },
    buttons: [
      { a: 'light', x: 1620, y: 790, r: 100, label: 'ATK' },
      { a: 'heavy', x: 1795, y: 925, r: 62, label: 'HVY' },
      { a: 'dash', x: 1415, y: 940, r: 72, label: 'DASH' },
      { a: 'cast', x: 1810, y: 670, r: 70, label: 'CAST' },
      { a: 'special', x: 1490, y: 680, r: 62, label: 'E' },
      { a: 'ult', x: 1300, y: 850, r: 62, label: 'Q' },
    ],
  };
}

export function menuLayout() {
  const y = 960;
  return {
    buttons: [
      { a: 'left', x: 150, y, r: 52, label: '◀' },
      { a: 'right', x: 350, y, r: 52, label: '▶' },
      { a: 'up', x: 250, y: 880, r: 52, label: '▲' },
      { a: 'down', x: 250, y: 1035, r: 52, label: '▼' },
      { a: 'b1', x: 560, y, r: 52, label: '1' },
      { a: 'b2', x: 680, y, r: 52, label: '2' },
      { a: 'b3', x: 800, y, r: 52, label: '3' },
      { a: 'confirm', x: 1000, y, r: 72, label: 'OK' },
      { a: 'tab', x: 1190, y, r: 52, label: 'TAB' },
      { a: 'restart', x: 1390, y, r: 52, label: 'GO' },
      { a: 'cast', x: 1580, y, r: 52, label: '↻' },
      { a: 'pause', x: 1760, y, r: 52, label: 'ESC' },
    ],
  };
}

const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

export function attachTouch(canvas, input, getMode) {
  input.touchActive = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const pointers = new Map();

  const toCanvas = (e) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * W,
      y: ((e.clientY - r.top) / r.height) * H,
    };
  };

  const hit = (list, pt) => list.find((b) => dist(pt.x, pt.y, b.x, b.y) <= b.r);

  const updateStick = (pt, stick) => {
    const dx = pt.x - stick.x;
    const dy = pt.y - stick.y;
    const len = Math.hypot(dx, dy) || 1;
    const m = Math.min(1, len / stick.r);
    input.touchVec = m < 0.18
      ? { x: 0, y: 0, m: 0 }
      : { x: (dx / len) * m, y: (dy / len) * m, m };
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && !input.touchActive) return;
    input.touchActive = true;
    const pt = toCanvas(e);
    if (getMode() === 'run') {
      const L = runLayout();
      if (dist(pt.x, pt.y, L.stick.x, L.stick.y) <= L.stick.r * 1.3) {
        pointers.set(e.pointerId, { kind: 'stick' });
        updateStick(pt, L.stick);
      } else {
        const b = hit(L.buttons, pt);
        if (b) { pointers.set(e.pointerId, { kind: 'btn', a: b.a }); input.pressAction(b.a); }
      }
    } else {
      const b = hit(menuLayout().buttons, pt);
      if (b) { pointers.set(e.pointerId, { kind: 'btn', a: b.a }); input.pressAction(b.a); }
    }
    if (pointers.has(e.pointerId)) {
      try { if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      e.preventDefault();
    }
  }, { passive: false });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p || p.kind !== 'stick') return;
    updateStick(toCanvas(e), runLayout().stick);
    e.preventDefault();
  }, { passive: false });

  const end = (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    if (p.kind === 'stick') input.touchVec = { x: 0, y: 0, m: 0 };
    else input.releaseAction(p.a);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
}

function ring(ctx, x, y, r, stroke, fill) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function drawTouch(ctx, input, mode) {
  if (!input.touchActive) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 20px ui-monospace, Menlo, monospace';

  if (mode === 'run') {
    const L = runLayout();
    const s = L.stick;
    ring(ctx, s.x, s.y, s.r, 'rgba(180,200,230,0.28)', 'rgba(10,14,22,0.28)');
    const kx = s.x + input.touchVec.x * s.r * 0.8;
    const ky = s.y + input.touchVec.y * s.r * 0.8;
    ring(ctx, kx, ky, s.knob, 'rgba(200,220,255,0.55)', 'rgba(160,190,240,0.22)');
    for (const b of L.buttons) {
      const on = input.down[b.a];
      ring(ctx, b.x, b.y, b.r,
        on ? 'rgba(255,220,140,0.9)' : 'rgba(180,200,230,0.3)',
        on ? 'rgba(255,200,100,0.20)' : 'rgba(10,14,22,0.3)');
      ctx.fillStyle = on ? '#ffe28a' : 'rgba(220,230,250,0.72)';
      ctx.fillText(b.label, b.x, b.y + 1);
    }
  } else {
    for (const b of menuLayout().buttons) {
      const on = input.down[b.a];
      ring(ctx, b.x, b.y, b.r,
        on ? 'rgba(255,220,140,0.9)' : 'rgba(180,200,230,0.28)',
        on ? 'rgba(255,200,100,0.18)' : 'rgba(10,14,22,0.28)');
      ctx.fillStyle = on ? '#ffe28a' : 'rgba(220,230,250,0.7)';
      ctx.fillText(b.label, b.x, b.y + 1);
    }
  }
  ctx.restore();
}
