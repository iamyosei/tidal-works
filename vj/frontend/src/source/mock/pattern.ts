/**
 * Declarative pattern definition consumed by MockSource. Kept separate from
 * mock-source.ts so scenario files (basic-beat.ts today; melodic/buildup/
 * chaos/silence per PLAN.md later) can be added without touching
 * scheduling logic.
 */
import type { KvValue } from "../../osc/encode";

export interface PatternHit {
  /** Fractional position within the cycle, in [0, 1). */
  pos: number;
  /** Extra kv pairs beyond the always-present ones (gain wobble, note, vowel, ...). */
  extra?: Record<string, KvValue>;
}

export interface OrbitPattern {
  orbit: number;
  s: string;
  /**
   * Grid resolution for this orbit, used to compute `delta`
   * (PROTOCOL.md: "event duration in seconds (pattern step length)") —
   * independent of how many of those steps are actually hit (e.g. sn only
   * hits 2 of 4 steps but still reports a quarter-cycle delta).
   */
  stepsPerCycle: number;
  /**
   * Static hit list, or a generator keyed by cycle index — lets a pattern
   * vary per cycle (gain wobble, buildup density, etc.) without the
   * scheduler needing to know anything special.
   */
  hits: PatternHit[] | ((cycleIndex: number) => PatternHit[]);
}

export interface Scenario {
  id: string;
  /** Cycles per second this scenario runs at (mirrors Tidal's `cps`). */
  cps: number;
  patterns: OrbitPattern[];
}

export function hitsForCycle(pattern: OrbitPattern, cycleIndex: number): PatternHit[] {
  return typeof pattern.hits === "function" ? pattern.hits(cycleIndex) : pattern.hits;
}
