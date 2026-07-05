import type REGL from "regl";
import { FULLSCREEN_TRIANGLE_POSITIONS, FULLSCREEN_VERT } from "./fullscreen";

/**
 * Post-processing pass: previous-frame feedback (a trailing glow that keeps
 * bright hits visible for a beat after they fire) + a subtle radial RGB
 * shift (chromatic aberration), both driven by scalar knobs the
 * SceneManager derives from whatever VisualParams the active scene reports
 * (see scenes/manager.ts) so this stays scene-agnostic — it has no idea
 * what "kick" or "snare" mean, only "how hot is this frame right now".
 *
 * Inline GLSL rather than a `.frag` file: unlike scenes/scenes/*.frag, this
 * shader is not a hot-reload target (PLAN.md's HMR boundary only covers
 * mapping/ and scenes/scenes/*, not gfx/), so there's no benefit to paying
 * vite-plugin-glsl's module indirection here.
 */
const POST_FRAG = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uScene;
uniform sampler2D uFeedback;
uniform float uFeedbackAmount;
uniform float uRgbShift;

void main() {
  vec2 uv = vUv;
  vec2 center = uv - 0.5;
  float dist = length(center);
  vec2 dir = dist > 1e-5 ? center / dist : vec2(0.0);

  // Chromatic aberration: sample R/B slightly offset along the radial
  // direction, scaled by both distance-from-center and uRgbShift so it's
  // invisible at rest and blooms outward on loud hits.
  float shift = uRgbShift * (0.0015 + 0.006 * dist);
  vec3 scene;
  scene.r = texture2D(uScene, uv - dir * shift).r;
  scene.g = texture2D(uScene, uv).g;
  scene.b = texture2D(uScene, uv + dir * shift).b;

  // Feedback: sample last frame's post output pulled very slightly toward
  // center (a gentle inward drift so trails don't just freeze in place),
  // then screen-blend it under the fresh frame so bright pulses leave a
  // decaying trail instead of the whole image darkening.
  vec2 feedbackUv = center * 0.996 + 0.5;
  vec3 feedback = texture2D(uFeedback, feedbackUv).rgb * 0.96;

  vec3 blended = scene + feedback * (1.0 - scene) * uFeedbackAmount;
  gl_FragColor = vec4(clamp(blended, 0.0, 1.0), 1.0);
}
`;

interface PostUniforms {
  uScene: REGL.Texture2D;
  uFeedback: REGL.Texture2D;
  uFeedbackAmount: number;
  uRgbShift: number;
}

interface PostAttributes {
  position: Array<[number, number]>;
}

export interface PostProps {
  sceneTex: REGL.Texture2D;
  feedbackTex: REGL.Texture2D;
  feedbackAmount: number;
  rgbShift: number;
  framebuffer: REGL.Framebuffer2D | null;
}

export type PostDrawCommand = REGL.DrawCommand<REGL.DefaultContext, PostProps>;

export function createPostDrawCommand(regl: REGL.Regl): PostDrawCommand {
  return regl<PostUniforms, PostAttributes, PostProps>({
    vert: FULLSCREEN_VERT,
    frag: POST_FRAG,
    attributes: {
      position: FULLSCREEN_TRIANGLE_POSITIONS,
    },
    count: 3,
    depth: { enable: false },
    uniforms: {
      uScene: regl.prop<PostProps, "sceneTex">("sceneTex"),
      uFeedback: regl.prop<PostProps, "feedbackTex">("feedbackTex"),
      uFeedbackAmount: regl.prop<PostProps, "feedbackAmount">("feedbackAmount"),
      uRgbShift: regl.prop<PostProps, "rgbShift">("rgbShift"),
    },
    framebuffer: regl.prop<PostProps, "framebuffer">("framebuffer"),
  });
}
