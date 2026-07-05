/**
 * Debug HUD: FPS counter, a per-orbit "lane" meter that flashes on each
 * drained DirtEvent, a live snapshot of VisualParams (core/params.ts), and a
 * scrolling log of the most recent events. This is a diagnostic overlay
 * only — it has no bearing on the real scene/mapping pipeline (scenes/ lands
 * in a later milestone) and is not held to that layer's O(1)/
 * allocation-free hot-path bar.
 */
import type { DirtEvent } from "../osc/dirt-event";

export interface Hud {
  tick(dtMs: number): void;
  /** Records one drained DirtEvent: pulses its orbit's lane and appends it to the scrolling log. */
  pushEvent(event: DirtEvent): void;
  /**
   * Replaces the params snapshot shown in the "params" panel. Call once per
   * frame (e.g. right after `params.update(dt)` + mapping dispatch) with
   * `VisualParams.entries()` — the HUD copies it eagerly, so it's safe to
   * pass a fresh iterator each time.
   */
  setParams(entries: Iterable<[string, number]>): void;
}

const SMOOTHING = 0.1; // EMA factor applied to the instantaneous fps sample
const UPDATE_INTERVAL_MS = 250; // how often the DOM text is touched
const LANE_DECAY_TAU_SEC = 0.15; // exponential decay time constant for the lane flash
const EVENT_LOG_CAPACITY = 14;
const LANE_BAR_WIDTH = 12;

interface LaneState {
  s: string;
  intensity: number; // 0..1, decays toward 0 every tick
}

function formatEvent(event: DirtEvent): string {
  const t = event.playAt.toFixed(3);
  const extras: string[] = [];
  if (event.gain !== 1) extras.push(`gain=${event.gain.toFixed(2)}`);
  if (event.pan !== 0.5) extras.push(`pan=${event.pan.toFixed(2)}`);
  if (event.speed !== 1) extras.push(`speed=${event.speed.toFixed(2)}`);
  if (event.n !== undefined) extras.push(`n=${event.n}`);
  if (event.note !== undefined) extras.push(`note=${event.note}`);
  const extraStr = extras.length > 0 ? " " + extras.join(" ") : "";
  return `${t}  orbit${event.orbit} ${event.s}${extraStr}`;
}

function laneBar(intensity: number): string {
  const filled = Math.round(Math.max(0, Math.min(1, intensity)) * LANE_BAR_WIDTH);
  return "#".repeat(filled) + "-".repeat(LANE_BAR_WIDTH - filled);
}

const PARAM_NAME_WIDTH = 10;

export function createHud(el: HTMLElement): Hud {
  let smoothedFps = 0;
  let msSinceUpdate = 0;
  const lanes = new Map<number, LaneState>();
  const log: string[] = []; // newest first
  let paramEntries: [string, number][] = [];

  function render(): void {
    const lines: string[] = [`FPS: ${smoothedFps.toFixed(1)}`, ""];

    const orbits = [...lanes.keys()].sort((a, b) => a - b);
    for (const orbit of orbits) {
      const lane = lanes.get(orbit)!;
      lines.push(`orbit${orbit} ${lane.s.padEnd(4)} [${laneBar(lane.intensity)}]`);
    }

    lines.push("", "params:");
    // Sorted by name (rather than insertion order) so the panel doesn't
    // visually reshuffle as mapping/ registers new param names over time.
    const sortedParams = [...paramEntries].sort(([a], [b]) => a.localeCompare(b));
    for (const [name, value] of sortedParams) {
      lines.push(`  ${name.padEnd(PARAM_NAME_WIDTH)} ${value.toFixed(3)}`);
    }

    lines.push("", "recent events (newest first):");
    for (const line of log) lines.push(`  ${line}`);

    el.textContent = lines.join("\n");
  }

  return {
    tick(dtMs: number) {
      const instantFps = dtMs > 0 ? 1000 / dtMs : 0;
      smoothedFps = smoothedFps === 0 ? instantFps : smoothedFps + (instantFps - smoothedFps) * SMOOTHING;

      const dtSec = dtMs / 1000;
      const decay = Math.exp(-dtSec / LANE_DECAY_TAU_SEC);
      for (const lane of lanes.values()) lane.intensity *= decay;

      msSinceUpdate += dtMs;
      if (msSinceUpdate >= UPDATE_INTERVAL_MS) {
        msSinceUpdate = 0;
        render();
      }
    },

    pushEvent(event: DirtEvent) {
      const lane = lanes.get(event.orbit);
      if (lane) {
        lane.s = event.s;
        lane.intensity = 1;
      } else {
        lanes.set(event.orbit, { s: event.s, intensity: 1 });
      }

      log.unshift(formatEvent(event));
      if (log.length > EVENT_LOG_CAPACITY) log.length = EVENT_LOG_CAPACITY;
    },

    setParams(entries: Iterable<[string, number]>) {
      paramEntries = [...entries];
    },
  };
}
