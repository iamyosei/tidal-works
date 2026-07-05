import type REGL from "regl";

/**
 * A single-color-attachment render target sized to the canvas. Keeps an
 * explicit handle to the backing texture (rather than reaching into
 * `Framebuffer2D`'s runtime `.color` array, which regl's shipped type
 * definitions don't declare) so scenes/post passes can sample "whatever was
 * just drawn here" as a plain `REGL.Texture2D` uniform.
 *
 * Lives in gfx/ (outside the HMR boundary, per the architecture notes in
 * scenes/manager.ts) — it's infrastructure the SceneManager owns for the
 * lifetime of the app, recreated only on dispose, not on scene/mapping hot
 * swaps.
 */
export interface RenderTarget {
  readonly fbo: REGL.Framebuffer2D;
  readonly texture: REGL.Texture2D;
  resize(width: number, height: number): void;
  dispose(): void;
}

export function createRenderTarget(regl: REGL.Regl, width: number, height: number): RenderTarget {
  const texture = regl.texture({
    width: Math.max(1, width),
    height: Math.max(1, height),
    wrap: "clamp",
    mag: "linear",
    min: "linear",
  });
  const fbo = regl.framebuffer({ color: texture, depth: false, stencil: false });

  return {
    fbo,
    texture,
    resize(width, height) {
      // Framebuffer2D#resize resizes the framebuffer *and all of its
      // attachments* in place (same object identities survive), so the
      // `texture` reference captured above stays valid across resizes
      // without needing a separate texture.resize() call.
      fbo.resize(Math.max(1, width), Math.max(1, height));
    },
    dispose() {
      fbo.destroy();
      texture.destroy();
    },
  };
}
