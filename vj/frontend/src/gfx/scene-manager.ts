import type REGL from "regl";
import { createRenderTarget, type RenderTarget } from "./fbo";
import { createPostDrawCommand, type PostDrawCommand, type PostProps } from "./post";
import type { Scene, SceneRenderCtx } from "../scenes/types";

/**
 * Owns the FBO chain and drives the "scene -> post chain -> screen"
 * pipeline PLAN.md's Scenes+Post milestone calls for: renders the current
 * Scene into its own render target, then composites that through a
 * feedback (previous-frame trail) + RGB-shift post pass onto the canvas.
 *
 * Lives in gfx/ — outside the HMR boundary alongside core/ (PLAN.md: "状態
 * (VisualParams・regl・スケジューラ)はHMR境界の外... に置き") — because it owns
 * GL resources (framebuffers/textures) with app lifetime, unlike the Scene
 * it's handed each frame, which can be hot-swapped out from under it via
 * scenes/index.ts. This module only ever type-imports scenes/types.ts, the
 * same "mapping -> core (types only)" direction PLAN.md applies elsewhere:
 * main.ts is the sole place that imports the concrete `sceneSlot` and
 * passes it in per-frame, so a scene hot-swap never requires touching this
 * file.
 */
export interface SceneManager {
  /** Draws `scene` into its own FBO, then composites through the feedback+RGB-shift post chain onto the canvas. Call once per rAF frame, after this tick's VisualParams updates. */
  render(scene: Scene, ctx: SceneRenderCtx): void;
  /** Resizes every internal render target to match the canvas's current backing-store size. Call after gfx.resize() applies a size change, before render(). */
  resize(width: number, height: number): void;
  dispose(): void;
}

// Feedback trail strength and RGB-shift bloom both scale with "how
// energetic is this frame" — derived generically from the active scene's
// own params (whatever they mean to that scene) rather than a hardcoded
// param name, so the post chain works unchanged for any future scene
// (PLAN.md: "ポストの掛かり具合もVisualParamsで駆動できるように", without this
// file needing to know what "kick" or "synth" mean).
const BASE_FEEDBACK = 0.32;
const FEEDBACK_ENERGY_GAIN = 0.5;
const MAX_FEEDBACK = 0.92;
const RGB_SHIFT_ENERGY_GAIN = 1.6;
const MAX_RGB_SHIFT = 1;

function energyOf(params: Float32Array): number {
  let max = 0;
  for (let i = 0; i < params.length; i++) if (params[i] > max) max = params[i];
  return Math.min(1, max);
}

export function createSceneManager(regl: REGL.Regl, initialWidth: number, initialHeight: number): SceneManager {
  const sceneTarget: RenderTarget = createRenderTarget(regl, initialWidth, initialHeight);
  // Ping-pong pair: `feedbackRead` holds last frame's finished composite,
  // `feedbackWrite` is this frame's write target; they swap every frame so
  // the shader always samples a complete previous frame, never one
  // currently being written.
  let feedbackRead: RenderTarget = createRenderTarget(regl, initialWidth, initialHeight);
  let feedbackWrite: RenderTarget = createRenderTarget(regl, initialWidth, initialHeight);
  regl.clear({ framebuffer: feedbackRead.fbo, color: [0, 0, 0, 1] });
  regl.clear({ framebuffer: feedbackWrite.fbo, color: [0, 0, 0, 1] });

  const postDraw: PostDrawCommand = createPostDrawCommand(regl);

  function render(scene: Scene, ctx: SceneRenderCtx): void {
    scene.render(sceneTarget.fbo, ctx);

    const energy = energyOf(ctx.params);
    const shared: Omit<PostProps, "framebuffer"> = {
      sceneTex: sceneTarget.texture,
      feedbackTex: feedbackRead.texture,
      feedbackAmount: Math.min(MAX_FEEDBACK, BASE_FEEDBACK + energy * FEEDBACK_ENERGY_GAIN),
      rgbShift: Math.min(MAX_RGB_SHIFT, energy * RGB_SHIFT_ENERGY_GAIN),
    };

    // Composite into next frame's feedback source, then again straight to
    // the screen. Two draws of the same cheap fullscreen shader is simpler
    // than adding a third "blit" shader purely to copy feedbackWrite's
    // texture to the canvas, and plenty fast at this scene count.
    postDraw({ ...shared, framebuffer: feedbackWrite.fbo });
    postDraw({ ...shared, framebuffer: null });

    const swap = feedbackRead;
    feedbackRead = feedbackWrite;
    feedbackWrite = swap;
  }

  function resize(width: number, height: number): void {
    sceneTarget.resize(width, height);
    feedbackRead.resize(width, height);
    feedbackWrite.resize(width, height);
  }

  function dispose(): void {
    sceneTarget.dispose();
    feedbackRead.dispose();
    feedbackWrite.dispose();
  }

  return { render, resize, dispose };
}
