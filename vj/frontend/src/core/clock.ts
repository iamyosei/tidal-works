/**
 * Single clock the whole app runs on: `performance.now()/1000`, per
 * PROTOCOL.md section 3 ("the frontend does not attempt clock sync with
 * SuperCollider... this is the only clock the frontend runs on"). Every
 * `receivedAt`/`playAt` timestamp anywhere in the system (MockSource,
 * core/engine.ts, core/scheduler.ts, ui/hud.ts) is on this timeline, in
 * seconds.
 */
export type Clock = () => number;

export const performanceClock: Clock = () => performance.now() / 1000;

/**
 * Deterministic, manually-advanced clock for tests — avoids real
 * timers/sleeps when exercising scheduler drain ordering or MockSource
 * scheduling math.
 */
export interface ManualClock {
  now: Clock;
  advance(dtSec: number): void;
  set(tSec: number): void;
}

export function createManualClock(startSec = 0): ManualClock {
  let t = startSec;
  return {
    now: () => t,
    advance(dtSec: number) {
      t += dtSec;
    },
    set(tSec: number) {
      t = tSec;
    },
  };
}
