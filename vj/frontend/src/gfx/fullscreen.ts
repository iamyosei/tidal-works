/**
 * Shared "big triangle" fullscreen draw geometry + vertex shader, reused by
 * every fullscreen-fragment-shader draw command in this codebase: each scene
 * (scenes/scenes/*.ts) and the post-processing pass (gfx/post.ts). Keeps
 * those call sites down to "supply a fragment shader + uniforms" instead of
 * each re-deriving the same quad.
 */

// A single oversized triangle covering the whole clip-space square
// [-1,1]x[-1,1] and then some — the standard fullscreen-quad trick that
// avoids the diagonal seam (and extra vertex) a two-triangle quad needs.
export const FULLSCREEN_TRIANGLE_POSITIONS: Array<[number, number]> = [
  [-1, -1],
  [3, -1],
  [-1, 3],
];

export const FULLSCREEN_VERT = `
precision highp float;
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;
