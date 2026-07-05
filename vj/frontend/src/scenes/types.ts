/**
 * scenes/ layer's own contract, mirroring mapping/types.ts's role: this file
 * defines the shape scene implementations (scenes/scenes/*.ts) and the
 * SceneManager (gfx/scene-manager.ts) agree on, without either statically
 * depending on the other's concrete module — the SceneManager only ever
 * type-imports from here, and main.ts is the one place that wires a
 * concrete Scene (via scenes/index.ts's hot-swappable slot) into it. Same
 * "mapping -> core (types only)" direction rule PLAN.md applies to
 * mapping/core applies here between scenes/ and gfx/.
 */
import type REGL from "regl";

export interface SceneRenderCtx {
  /** Seconds since the scene pipeline started (a free-running clock scenes can animate against). */
  time: number;
  /** Current value of each name in `paramNames`, in the same order — read from VisualParams by main.ts once per frame. */
  params: Float32Array;
}

export interface Scene {
  id: string;
  /**
   * VisualParams names this scene reads, in the exact order it expects them
   * packed into `SceneRenderCtx.params`. Declared up front (rather than the
   * scene pulling values by name itself) so scenes/ never needs a runtime
   * dependency on core/params.ts — main.ts builds the Float32Array.
   */
  paramNames: string[];
  /** One-time GL resource setup (draw command compilation, etc). Called by the SceneManager once, immediately after construction and again after every hot-swap. */
  init(regl: REGL.Regl): void;
  /** Renders one frame of this scene into `fbo`. Must not touch the default framebuffer — the SceneManager composites `fbo`'s output through the post chain afterward. */
  render(fbo: REGL.Framebuffer2D, ctx: SceneRenderCtx): void;
  /** Releases any GL resources created in `init`. Called before a hot-swapped replacement's `init` runs, and on app teardown. */
  dispose(): void;
}
