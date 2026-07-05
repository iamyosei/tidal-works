import type REGL from "regl";
import frag from "./reactive-tunnel.frag";
import { FULLSCREEN_TRIANGLE_POSITIONS, FULLSCREEN_VERT } from "../../gfx/fullscreen";
import type { Scene, SceneRenderCtx } from "../types";

// Order here is the contract with reactive-tunnel.frag's uniforms and with
// whatever packs SceneRenderCtx.params (main.ts) — see scenes/types.ts's
// `paramNames` doc. kick/hat/snare come from basic-beat's three orbits,
// synth/pitch from melodic's orbit3, pan/cps are set on every event
// regardless of orbit (mapping/mappings/default.ts).
const PARAM_NAMES = ["kick", "hat", "snare", "synth", "pitch", "pan", "cps"] as const;

interface Uniforms {
  uTime: number;
  uResolution: [number, number];
  uKick: number;
  uHat: number;
  uSnare: number;
  uSynth: number;
  uPitch: number;
  uPan: number;
  uCps: number;
}

interface Attributes {
  position: Array<[number, number]>;
}

interface DrawProps {
  framebuffer: REGL.Framebuffer2D;
  time: number;
  kick: number;
  hat: number;
  snare: number;
  synth: number;
  pitch: number;
  pan: number;
  cps: number;
}

type DrawFn = REGL.DrawCommand<REGL.DefaultContext, DrawProps>;

/**
 * Reference scene: a spinning kaleidoscope tunnel reacting to all seven of
 * the default mapping's beat params. Satisfies the "at least one fullscreen
 * GLSL scene" floor for this milestone; more scenes can be added under
 * scenes/scenes/ and swapped in via scenes/index.ts without touching this
 * file or gfx/scene-manager.ts.
 *
 * A fresh instance is constructed per scenes/index.ts hot-swap (rather than
 * this module holding module-scope GL state) so old `draw` closures never
 * leak across a `.frag` edit — see scenes/index.ts's accept handler.
 */
export function createReactiveTunnelScene(): Scene {
  let draw: DrawFn | null = null;

  return {
    id: "reactive-tunnel",
    paramNames: [...PARAM_NAMES],

    init(regl) {
      draw = regl<Uniforms, Attributes, DrawProps>({
        vert: FULLSCREEN_VERT,
        frag,
        attributes: { position: FULLSCREEN_TRIANGLE_POSITIONS },
        count: 3,
        depth: { enable: false },
        framebuffer: regl.prop<DrawProps, "framebuffer">("framebuffer"),
        uniforms: {
          uTime: regl.prop<DrawProps, "time">("time"),
          uResolution: (ctx) => [ctx.viewportWidth, ctx.viewportHeight],
          uKick: regl.prop<DrawProps, "kick">("kick"),
          uHat: regl.prop<DrawProps, "hat">("hat"),
          uSnare: regl.prop<DrawProps, "snare">("snare"),
          uSynth: regl.prop<DrawProps, "synth">("synth"),
          uPitch: regl.prop<DrawProps, "pitch">("pitch"),
          uPan: regl.prop<DrawProps, "pan">("pan"),
          uCps: regl.prop<DrawProps, "cps">("cps"),
        },
      });
    },

    render(fbo, ctx: SceneRenderCtx) {
      if (!draw) throw new Error("reactive-tunnel scene rendered before init()");
      const [kick, hat, snare, synth, pitch, pan, cps] = ctx.params;
      draw({ framebuffer: fbo, time: ctx.time, kick, hat, snare, synth, pitch, pan, cps });
    },

    dispose() {
      draw = null;
    },
  };
}

export default createReactiveTunnelScene;
