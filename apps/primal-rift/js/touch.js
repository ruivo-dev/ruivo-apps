// Touch controls as a DOM overlay, not canvas art: buttons stay a real,
// tappable CSS size on any screen instead of scaling down with the 1920-wide
// game canvas. The stick and buttons feed the same actions as the keyboard.

const RUN_BUTTONS = [
  { a: 'light', label: 'ATK', cls: 'atk' },
  { a: 'dash', label: 'DASH', cls: 'dash' },
  { a: 'cast', label: 'CAST', cls: 'cast' },
  { a: 'special', label: 'E', cls: 'special' },
  { a: 'ult', label: 'Q', cls: 'ult' },
  { a: 'heavy', label: 'HVY', cls: 'hvy' },
];

const MENU_BUTTONS = [
  { a: 'left', label: '◀' }, { a: 'right', label: '▶' },
  { a: 'up', label: '▲' }, { a: 'down', label: '▼' },
  { a: 'b1', label: '1' }, { a: 'b2', label: '2' }, { a: 'b3', label: '3' },
  { a: 'confirm', label: 'OK' }, { a: 'tab', label: 'TAB' },
  { a: 'restart', label: 'GO' }, { a: 'cast', label: '↻' }, { a: 'pause', label: 'ESC' },
];

export function attachTouch(canvas, input, getMode) {
  input.touchActive = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (typeof document === 'undefined' || !document.body) return;

  const root = document.createElement('div');
  root.id = 'touch-ui';
  document.body.appendChild(root);

  // ---- movement stick
  const stick = document.createElement('div');
  stick.className = 'tstick';
  const knob = document.createElement('div');
  knob.className = 'tknob';
  stick.appendChild(knob);
  root.appendChild(stick);

  // ---- action buttons
  const runWrap = document.createElement('div');
  runWrap.className = 'trun';
  root.appendChild(runWrap);
  const runEls = RUN_BUTTONS.map((b) => {
    const el = document.createElement('div');
    el.className = `tbtn ${b.cls}`;
    el.textContent = b.label;
    el.dataset.a = b.a;
    runWrap.appendChild(el);
    return el;
  });

  const menuWrap = document.createElement('div');
  menuWrap.className = 'tmenu';
  root.appendChild(menuWrap);
  const menuEls = MENU_BUTTONS.map((b) => {
    const el = document.createElement('div');
    el.className = 'tbtn small';
    el.textContent = b.label;
    el.dataset.a = b.a;
    menuWrap.appendChild(el);
    return el;
  });

  // ---- button presses
  for (const el of [...runEls, ...menuEls]) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      input.touchActive = true;
      try { el.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
      el.classList.add('on');
      input.pressAction(el.dataset.a);
    });
    const up = () => {
      el.classList.remove('on');
      input.releaseAction(el.dataset.a);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  }

  // ---- stick drag
  let stickId = null;
  const updateStick = (cx, cy) => {
    const r = stick.getBoundingClientRect();
    const ox = r.left + r.width / 2;
    const oy = r.top + r.height / 2;
    const dx = cx - ox;
    const dy = cy - oy;
    const len = Math.hypot(dx, dy) || 1;
    const max = r.width * 0.33;
    const m = Math.min(1, len / max);
    knob.style.transform = `translate(${(dx / len) * m * max}px, ${(dy / len) * m * max}px)`;
    input.touchVec = m < 0.18
      ? { x: 0, y: 0, m: 0 }
      : { x: (dx / len) * m, y: (dy / len) * m, m };
  };
  stick.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    stickId = e.pointerId;
    try { stick.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    updateStick(e.clientX, e.clientY);
  });
  stick.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    updateStick(e.clientX, e.clientY);
  });
  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    knob.style.transform = '';
    input.touchVec = { x: 0, y: 0, m: 0 };
  };
  stick.addEventListener('pointerup', endStick);
  stick.addEventListener('pointercancel', endStick);

  // ---- show the right control set for the mode (cheap: only on change)
  let lastMode = null;
  input.syncTouch = (mode) => {
    if (mode === lastMode) return;
    lastMode = mode;
    const run = mode === 'run';
    root.classList.toggle('active', !!input.touchActive);
    stick.style.display = run ? 'block' : 'none';
    runWrap.style.display = run ? 'block' : 'none';
    menuWrap.style.display = run ? 'none' : 'flex';
  };
}

/** Called from the render loop; just syncs the DOM overlay to the mode. */
export function drawTouch(ctx, input, mode) {
  if (input.syncTouch) input.syncTouch(mode);
}
