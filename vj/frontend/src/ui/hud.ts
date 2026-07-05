/**
 * Minimal debug HUD: currently just an exponentially-smoothed FPS counter.
 * Grows to show scheduler queue depth / active mapping id / etc. in later
 * milestones.
 */
export interface Hud {
  tick(dtMs: number): void;
}

const SMOOTHING = 0.1; // EMA factor applied to the instantaneous fps sample
const UPDATE_INTERVAL_MS = 250; // how often the DOM text is touched

export function createHud(el: HTMLElement): Hud {
  let smoothedFps = 0;
  let msSinceUpdate = 0;

  return {
    tick(dtMs: number) {
      const instantFps = dtMs > 0 ? 1000 / dtMs : 0;
      smoothedFps =
        smoothedFps === 0 ? instantFps : smoothedFps + (instantFps - smoothedFps) * SMOOTHING;

      msSinceUpdate += dtMs;
      if (msSinceUpdate >= UPDATE_INTERVAL_MS) {
        msSinceUpdate = 0;
        el.textContent = `FPS: ${smoothedFps.toFixed(1)}`;
      }
    },
  };
}
