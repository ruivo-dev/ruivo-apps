// Summit Rush - optional post-processing passes.
//
// Each factory returns a plain ShaderPass-compatible descriptor:
//
//   { uniforms, vertexShader, fragmentShader }
//
// so main.js can do `new ShaderPass(createSpeedBlurPass({ strength: 1 }))`.
// Both effects are a single full-screen pass: no extra render targets, no
// depth texture, no per-frame allocations.
//
// Driving them: ShaderPass clones the descriptor's uniforms when it is
// constructed, so write to the *pass* uniform each frame:
//
//   speedBlurPass.uniforms.uSpeed.value = t; // 0 = off, 1 = full speed
//
// `setSpeed(pass, t)` below is a clamped convenience wrapper for that line.
// `uSpeed` is the only uniform that must be updated; the rest are static.

const FULLSCREEN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// Map a wingsuit speed (m/s) to the 0..1 amount used by both passes. Uses the
// same 25..110 m/s window as ChaseCamera's speed factor.
export function speedToAmount(speed) {
  return clamp01((speed - 25) / 85);
}

// Drive a pass created from one of these descriptors. Safe to call every frame
// (and safe on menu frames: t clamps to 0, which disables the effect).
export function setSpeed(pass, t) {
  if (pass?.uniforms?.uSpeed) pass.uniforms.uSpeed.value = clamp01(t);
}

/**
 * Radial speed blur: samples a handful of taps along the line from the screen
 * centre to the pixel. Offset grows with distance from centre and with speed,
 * so the centre stays readable and the edges smear as the run gets fast.
 *
 * @param {{ strength?: number }} [options] strength scales the max smear.
 */
export function createSpeedBlurPass({ strength = 1 } = {}) {
  return {
    uniforms: {
      tDiffuse: { value: null },
      uSpeed: { value: 0 },
      uStrength: { value: strength },
    },
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uSpeed;
      uniform float uStrength;
      varying vec2 vUv;

      void main() {
        vec4 base = texture2D(tDiffuse, vUv);
        vec2 dir = vUv - 0.5;
        // Max UV travel at the edge of the screen: ~8% at full speed.
        float amt = uSpeed * uStrength * 0.08;
        if (amt < 0.0001) {
          gl_FragColor = base;
          return;
        }
        vec4 sum = vec4(0.0);
        float total = 0.0;
        for (int i = 0; i < 6; i++) {
          float t = float(i) / 5.0;
          // Weight the sharp centre sample a little heavier than the tail.
          float w = 1.0 - t * 0.55;
          sum += texture2D(tDiffuse, vUv - dir * amt * t) * w;
          total += w;
        }
        gl_FragColor = sum / total;
      }
    `,
  };
}

/**
 * Subtle depth-of-field-ish blur. There is no depth buffer to read (and we do
 * not add one), so focus is approximated in screen space: the centre stays
 * sharp out to `focusDistance` (normalised screen radius), the blur ramps in
 * over `focusRange`, and the whole effect is gated by speed. At rest it is a
 * pure copy.
 *
 * @param {{
 *   focusDistance?: number, // 0..1 screen radius that stays in focus
 *   focusRange?: number,    // falloff width after the focus radius
 *   maxBlur?: number,       // max UV blur radius
 * }} [options]
 */
export function createDofPass({ focusDistance = 0.45, focusRange = 0.4, maxBlur = 0.006 } = {}) {
  return {
    uniforms: {
      tDiffuse: { value: null },
      uSpeed: { value: 0 },
      uFocusDistance: { value: focusDistance },
      uFocusRange: { value: focusRange },
      uMaxBlur: { value: maxBlur },
    },
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uSpeed;
      uniform float uFocusDistance;
      uniform float uFocusRange;
      uniform float uMaxBlur;
      varying vec2 vUv;

      void main() {
        vec4 base = texture2D(tDiffuse, vUv);
        // 0 at the centre, 1 at the edge midpoint, >1 in the corners.
        float r = length((vUv - 0.5) * 2.0);
        float coc = smoothstep(uFocusDistance, uFocusDistance + uFocusRange, r);
        float amt = coc * uSpeed * uMaxBlur;
        if (amt < 0.0003) {
          gl_FragColor = base;
          return;
        }
        vec4 sum = base;
        float total = 1.0;
        // Six golden-angle taps spread over a disc of radius amt.
        for (int i = 0; i < 6; i++) {
          float fi = float(i);
          float a = fi * 2.39996323;
          float rad = sqrt((fi + 1.0) / 6.0) * amt;
          sum += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * rad);
          total += 1.0;
        }
        gl_FragColor = sum / total;
      }
    `,
  };
}
