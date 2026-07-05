/**
 * mapping/ layer's own contract. `Mapping` lives here (not core/) because
 * it's mapping/'s shape to define; it type-only imports from core/ and
 * osc/ (the one direction PLAN.md allows: "依存方向は mapping -> core(型のみ)
 * のみ許可") and must never be statically imported back from core/.
 */
import type { DirtEvent } from "../osc/dirt-event";
import type { ParamCtl } from "../core/params";

export interface Mapping {
  id: string;
  /** Reacts to one drained DirtEvent. Must be O(1) / allocation-free (PLAN.md pitfall #5) — no new objects, no console.log. */
  onEvent(e: DirtEvent, p: ParamCtl): void;
  /** Optional continuous per-frame logic (e.g. idle/ambient params not tied to a discrete event). */
  update?(dt: number, p: ParamCtl): void;
}

export type { ParamCtl };
