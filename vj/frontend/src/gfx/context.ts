import REGL from "regl";

/**
 * Thin wrapper around canvas + regl setup: sizing, DPR handling, resize wiring.
 * Lives in gfx/ (outside the HMR boundary) per the VJ frontend architecture —
 * mapping/ and scenes/ are the only hot-reloadable layers.
 */
export interface GfxContext {
  regl: REGL.Regl;
  canvas: HTMLCanvasElement;
  /** Re-measure the viewport and resize the canvas backing store if needed. */
  resize(): void;
  dispose(): void;
}

// Cap DPR so very high density displays (3x) don't tank fill-rate before any
// real scene work has landed.
const MAX_DEVICE_PIXEL_RATIO = 2;

export function createGfxContext(canvas: HTMLCanvasElement): GfxContext {
  const regl = REGL({
    canvas,
    attributes: { antialias: true, alpha: false, depth: false, stencil: false },
  });

  function resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DEVICE_PIXEL_RATIO);
    const width = Math.max(1, Math.round(window.innerWidth * dpr));
    const height = Math.max(1, Math.round(window.innerHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  resize();
  window.addEventListener("resize", resize);

  return {
    regl,
    canvas,
    resize,
    dispose() {
      window.removeEventListener("resize", resize);
      regl.destroy();
    },
  };
}
