import "./style.css";
import { createGfxContext } from "./gfx/context";
import { createHud } from "./ui/hud";

// main.ts is wiring-only: it owns the rAF loop and connects gfx/ + ui/.
// core/, source/, mapping/, scenes/ land in later milestones and get plugged
// in here; nothing state-carrying should live in this file.

const canvas = document.querySelector<HTMLCanvasElement>("#gl");
const hudEl = document.querySelector<HTMLDivElement>("#hud");
if (!canvas || !hudEl) {
  throw new Error("expected #gl canvas and #hud element in index.html");
}

const gfx = createGfxContext(canvas);
const hud = createHud(hudEl);

const startTime = performance.now();
let lastFrameTime = startTime;

function frame(now: number): void {
  const dtMs = now - lastFrameTime;
  lastFrameTime = now;

  // Picks up any canvas size change gfx.resize() applied (e.g. from the
  // window "resize" listener) before we issue GL calls this frame.
  gfx.regl.poll();

  // Placeholder visual: time-varying clear color, phase-offset per channel.
  // Replaced by the real scene pipeline once scenes/ lands.
  const t = (now - startTime) / 1000;
  const angle = t * 0.6;
  const r = 0.5 + 0.5 * Math.sin(angle);
  const g = 0.5 + 0.5 * Math.sin(angle + (2 * Math.PI) / 3);
  const b = 0.5 + 0.5 * Math.sin(angle + (4 * Math.PI) / 3);
  gfx.regl.clear({ color: [r, g, b, 1], depth: 1 });

  hud.tick(dtMs);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
