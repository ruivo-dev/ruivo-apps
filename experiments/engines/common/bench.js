/**
 * bench.js - engine-agnostic frame collector for the open-world prototypes.
 *
 * Each page owns its render loop and calls frame(now, stats) after every
 * rendered frame. The first `warmupMs` are discarded (shader compile, chunk
 * upload); the next `durationMs` are measured. Results are exposed on
 * window.__bench.result for the Playwright runner.
 */

export function createBenchmark(options) {
  const opts = options || {};
  const warmupMs = opts.warmupMs === undefined ? 1500 : opts.warmupMs;
  const durationMs = opts.durationMs === undefined ? 8000 : opts.durationMs;
  const engine = opts.engine || "unknown";
  const extra = {};
  const t0 = performance.now();

  let firstFrame = 0;
  let lastNow = 0;
  let frames = 0;
  let sum = 0;
  let times = [];
  let lastStats = { calls: 0, tris: 0 };
  let finished = false;

  window.__bench = { engine, ready: false, result: null };

  function finish(at) {
    if (finished) return;
    finished = true;
    times.sort((a, b) => a - b);
    const pct = (p) => (times.length ? times[Math.min(times.length - 1, Math.floor(times.length * p))] : 0);
    const fps = sum > 0 ? (frames * 1000) / sum : 0;
    const result = {
      engine,
      warmupMs,
      durationMs,
      measuredMs: Math.round(sum),
      frames,
      fps: +fps.toFixed(2),
      avgFrameMs: +(sum / Math.max(1, frames)).toFixed(2),
      p50FrameMs: +pct(0.5).toFixed(2),
      p95FrameMs: +pct(0.95).toFixed(2),
      maxFrameMs: +(times.length ? times[times.length - 1] : 0).toFixed(2),
      calls: lastStats.calls,
      tris: lastStats.tris,
      chunkBuilds: lastStats.chunkBuilds || 0,
      avgChunkBuildMs: +(lastStats.avgChunkBuildMs || 0).toFixed(3),
      totalMs: +((at || performance.now()) - t0).toFixed(1),
      ...extra,
    };
    window.__bench.result = result;
    window.__bench.ready = true;
  }

  /** Returns true when the benchmark just finished. */
  function frame(now, stats) {
    if (finished) return true;
    const at = typeof now === "number" ? now : performance.now();
    if (!firstFrame) firstFrame = at;
    const dt = lastNow ? at - lastNow : 0;
    lastNow = at;

    if (at - firstFrame >= warmupMs) {
      if (dt > 0) {
        frames += 1;
        sum += dt;
        times.push(dt);
      }
      if (stats) lastStats = stats;
    }
    if (at - firstFrame >= warmupMs + durationMs) {
      finish(at);
      return true;
    }
    return false;
  }

  return {
    frame,
    finish,
    extra,
    get finished() {
      return finished;
    },
  };
}

export function glRenderer(graphicsDevice) {
  try {
    const gl = graphicsDevice || null;
    if (!gl) return "unknown";
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    return dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  } catch {
    return "unknown";
  }
}
