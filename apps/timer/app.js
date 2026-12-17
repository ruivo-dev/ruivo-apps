(() => {
  const STORAGE_KEY = "ruivo.timer";
  const DEFAULT_MINUTES = 5;
  const display = document.getElementById("display");
  const label = document.getElementById("label");
  const ring = document.getElementById("ring");
  const state = document.getElementById("state");
  const startBtn = document.getElementById("start-btn");
  const resetBtn = document.getElementById("reset-btn");
  const presetBtns = Array.from(document.querySelectorAll("[data-minutes]"));

  let durationMs = DEFAULT_MINUTES * 60 * 1000;
  let remainingMs = durationMs;
  let endAt = null;
  let interval = null;
  let audioCtx = null;

  function format(ms) {
    const total = Math.ceil(ms / 1000);
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  function describe(ms) {
    const total = Math.round(ms / 60000);
    if (total >= 60) {
      const hours = Math.floor(total / 60);
      const mins = total % 60;
      return mins ? `${hours} h ${mins} min` : `${hours} hour${hours === 1 ? "" : "s"}`;
    }
    return `${total} minute${total === 1 ? "" : "s"}`;
  }

  function isRunning() {
    return endAt !== null;
  }

  function render() {
    const shown = Math.max(0, remainingMs);
    display.textContent = format(shown);
    const progress = durationMs > 0 ? (shown / durationMs) * 100 : 0;
    ring.style.setProperty("--progress", progress.toFixed(2));

    const presets = presetBtns;
    for (const btn of presets) {
      const minutes = Number(btn.dataset.minutes);
      btn.classList.toggle("selected", minutes * 60000 === durationMs && !isRunning());
    }

    if (remainingMs <= 0 && !isRunning()) {
      label.textContent = "Time's up";
      state.textContent = "Done";
      state.classList.remove("running");
      state.classList.add("done");
      startBtn.textContent = "Start";
      document.title = "Time's up · Timer";
    } else if (isRunning()) {
      label.textContent = describe(durationMs);
      state.textContent = "Running";
      state.classList.add("running");
      state.classList.remove("done");
      startBtn.textContent = "Pause";
      document.title = `${format(shown)} · Timer`;
    } else {
      label.textContent = describe(durationMs);
      state.textContent = remainingMs < durationMs ? "Paused" : "Ready";
      state.classList.remove("running", "done");
      startBtn.textContent = "Start";
      document.title = "Timer · apps.ruivo.dev";
    }
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        durationMs,
        remainingMs,
        endAt,
      }));
    } catch {
      // Storage unavailable — timer still works for this session.
    }
  }

  function tick() {
    if (!isRunning()) return;
    remainingMs = Math.max(0, endAt - Date.now());
    if (remainingMs <= 0) {
      endAt = null;
      clearInterval(interval);
      interval = null;
      persist();
      render();
      beep();
      return;
    }
    render();
  }

  function ensureAudio() {
    if (audioCtx) return audioCtx;
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioCtor) audioCtx = new AudioCtor();
    } catch {
      audioCtx = null;
    }
    return audioCtx;
  }

  function beep() {
    const ctx = ensureAudio();
    if (!ctx) return;
    try {
      if (ctx.state === "suspended") ctx.resume();
      const now = ctx.currentTime;
      [0, 0.24, 0.48].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.25, now + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.19);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.22);
      });
    } catch {
      // Audio is best-effort.
    }
  }

  function start() {
    if (remainingMs <= 0) remainingMs = durationMs;
    if (remainingMs <= 0) return;
    const ctx = ensureAudio();
    if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    endAt = Date.now() + remainingMs;
    clearInterval(interval);
    interval = setInterval(tick, 200);
    persist();
    render();
  }

  function pause() {
    if (!isRunning()) return;
    remainingMs = Math.max(0, endAt - Date.now());
    endAt = null;
    clearInterval(interval);
    interval = null;
    persist();
    render();
  }

  function reset() {
    endAt = null;
    clearInterval(interval);
    interval = null;
    remainingMs = durationMs;
    persist();
    render();
  }

  function selectPreset(minutes) {
    durationMs = minutes * 60000;
    remainingMs = durationMs;
    endAt = null;
    clearInterval(interval);
    interval = null;
    persist();
    render();
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && Number.isFinite(saved.durationMs) && saved.durationMs > 0) {
          durationMs = saved.durationMs;
          remainingMs = Math.max(0, Math.min(saved.durationMs, Number.isFinite(saved.remainingMs) ? saved.remainingMs : saved.durationMs));
          if (Number.isFinite(saved.endAt)) {
            remainingMs = Math.max(0, saved.endAt - Date.now());
            if (remainingMs <= 0) {
              endAt = null;
              remainingMs = 0;
            } else {
              endAt = saved.endAt;
              interval = setInterval(tick, 200);
            }
          }
        }
      }
    } catch {
      // Ignore corrupt saved state.
    }
    render();
  }

  startBtn.addEventListener("click", () => {
    if (isRunning()) pause();
    else start();
  });

  resetBtn.addEventListener("click", reset);

  for (const btn of presetBtns) {
    btn.addEventListener("click", () => selectPreset(Number(btn.dataset.minutes)));
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) tick();
  });

  load();
})();
