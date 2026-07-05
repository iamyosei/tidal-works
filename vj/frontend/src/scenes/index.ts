/**
 * Hot-swappable scene slot, mirroring mapping/index.ts's role for
 * mapping/mappings/default.ts: gfx/scene-manager.ts imports this module's
 * `sceneSlot` once and drives it purely through the `Scene` interface; the
 * object identity never changes, only which underlying Scene instance it
 * delegates to.
 *
 * Unlike mapping's swap (pure logic, no GL state), swapping scenes must
 * also manage GL resource lifetime: on a scenes/scenes/reactive-tunnel
 * (.ts or its .frag) edit, this module disposes the old Scene instance and
 * `init()`s a fresh one with the same `regl` the SceneManager originally
 * handed this slot — so gfx/scene-manager.ts (outside the HMR boundary)
 * never has to know a swap happened, and no old draw-command/texture
 * resources leak (PLAN.md: "旧resourceは必ずdispose").
 */
import type REGL from "regl";
import createReactiveTunnelScene from "./scenes/reactive-tunnel";
import type { Scene, SceneRenderCtx } from "./types";

let active: Scene = createReactiveTunnelScene();
let reglRef: REGL.Regl | null = null;

export const sceneSlot: Scene = {
  id: "scene-slot",
  paramNames: active.paramNames,

  init(regl: REGL.Regl) {
    reglRef = regl;
    active.init(regl);
  },

  render(fbo: REGL.Framebuffer2D, ctx: SceneRenderCtx) {
    active.render(fbo, ctx);
  },

  dispose() {
    active.dispose();
    reglRef = null;
  },
};

if (import.meta.hot) {
  import.meta.hot.accept("./scenes/reactive-tunnel", (newModule) => {
    if (!newModule) return;
    const factory = (newModule as unknown as { default: () => Scene }).default;
    const next = factory();
    active.dispose();
    active = next;
    // Keep the slot's advertised paramNames in sync with whatever the new
    // scene instance wants; main.ts re-reads this every frame so a swap
    // that changes the param list (or their order) picks up cleanly.
    sceneSlot.paramNames = next.paramNames;
    if (reglRef) active.init(reglRef);
  });
}
