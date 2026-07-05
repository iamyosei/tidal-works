precision highp float;
varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;

// VisualParams, in the exact order reactive-tunnel.ts's paramNames lists
// them: kick (orbit0 impulse), hat (orbit1 impulse), snare (orbit2 gate),
// synth (orbit3/melodic impulse), pitch (orbit3 note, smoothed 0..1), pan
// (smoothed 0..1), cps (current tempo).
uniform float uKick;
uniform float uHat;
uniform float uSnare;
uniform float uSynth;
uniform float uPitch;
uniform float uPan;
uniform float uCps;

#define PI 3.14159265359

// Cheap deterministic hash noise for the hi-hat sparkle layer.
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Warm/cool rotating palette; `t` walks the hue, `pitch` biases it so
// higher melodic notes read as visibly "brighter"/cooler.
vec3 palette(float t) {
  vec3 a = vec3(0.55, 0.45, 0.55);
  vec3 b = vec3(0.45, 0.45, 0.45);
  vec3 c = vec3(1.0, 0.9, 1.1);
  vec3 d = vec3(0.10, 0.35, 0.65);
  return a + b * cos(2.0 * PI * (c * t + d));
}

void main() {
  vec2 uv = vUv - 0.5;
  uv.x *= uResolution.x / max(uResolution.y, 1.0);

  // Kick punches a quick inward zoom (tunnel lurches toward the viewer).
  float zoom = 1.0 + 0.35 * uKick;
  uv /= zoom;

  // Pan drifts the whole tunnel left/right; smoothed upstream so this never
  // jumps, only glides.
  uv.x += (uPan - 0.5) * 0.5;

  float radius = length(uv);
  float angle = atan(uv.y, uv.x);

  // Spin speed follows tempo (cps) plus a melodic-note offset so the
  // melodic scenario visibly speeds/slows the kaleidoscope as notes change.
  float spin = uTime * (0.2 + 0.6 * uCps) + uPitch * 4.0;
  float segments = 8.0;
  float wedge = mod(angle + spin, 2.0 * PI / segments) - PI / segments;
  vec2 kuv = vec2(cos(wedge), sin(wedge)) * radius;

  // Concentric rings, modulated by the melodic/synth impulse so orbit3 hits
  // visibly ripple the tunnel independent of the kick.
  float rings = 0.5 + 0.5 * sin(radius * 18.0 - uTime * 2.2 - uSynth * 8.0);

  // Hi-hat drives a sparkle layer: cheap per-fragment noise gated by uHat
  // so it's invisible between hits and flickers on each one.
  float sparkle = uHat * step(0.965, hash21(kuv * 45.0 + floor(uTime * 30.0)));

  float hue = fract(radius * 0.55 - uTime * 0.04 + uPitch * 0.5);
  vec3 color = palette(hue) * (0.45 + 0.55 * rings);

  // Soft center glow that breathes with the kick.
  float glow = smoothstep(0.9, 0.0, radius) * (0.35 + 0.65 * uKick);
  color += glow * palette(hue + 0.5);
  color += sparkle;

  // Snare is a gated envelope (held high for its whole hit): flash the
  // frame toward white while it's active rather than adding another ring
  // layer, so it reads as a distinct, punchier event from kick/hat/synth.
  color = mix(color, vec3(1.0), uSnare * 0.45);

  gl_FragColor = vec4(color, 1.0);
}
