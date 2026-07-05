/**
 * VisualParams: a named registry of float envelopes that sit between
 * mapping/ (which writes via the 5 ParamCtl primitives, once per DirtEvent)
 * and scenes/ (which will read the current values as shader uniforms, once
 * scenes/ lands). This module owns the envelope math; mapping/ stays purely
 * "which primitive, with what arguments" and never touches decay curves
 * directly (PLAN.md: "エンベロープの実体...はcore/params.tsが保持. mapping/
 * 配下は純関数的な変換ロジックのみ").
 *
 * Hot-path contract (PLAN.md pitfall #5): every ParamCtl primitive below is
 * O(1) and allocates nothing on repeat calls for a name already seen. The
 * only allocation is the one-time ParamState created the first time a given
 * name is used (mirrors ui/hud.ts's lane-map pattern) — the set of names is
 * fixed by mapping code, not by event volume, so this never grows with
 * event rate.
 */

export interface ParamCtl {
  /** Jumps `name` to `v`, then exponentially decays toward 0 with time constant `decaySec`. Retriggerable (e.g. a kick flash). */
  impulse(name: string, v: number, decaySec: number): void;
  /** Jumps `name` to `v` and holds it there for `holdSec`, then drops straight to 0 (no decay tail). Retriggerable (e.g. a snare on/off flash). */
  gate(name: string, v: number, holdSec: number): void;
  /** Sets `name` to `v` immediately and leaves it there until the next write (no decay/hold/smoothing). */
  set(name: string, v: number): void;
  /** Exponentially smooths `name` toward target `v` with time constant `tauSec`, continuing every `update(dt)` until retargeted. */
  smooth(name: string, v: number, tauSec: number): void;
  /** Increments `name`'s internal counter by 1 (optionally wrapped `% mod`) and exposes that as its value. */
  count(name: string, mod?: number): void;
}

export interface VisualParams extends ParamCtl {
  /** Advances every envelope by `dt` seconds (impulse decay, gate hold countdown, smooth follow). Call once per frame. */
  update(dt: number): void;
  /** Current value of `name`, or 0 if it has never been written. */
  get(name: string): number;
  /** All (name, value) pairs currently registered, for diagnostics (ui/hud.ts). Order is insertion order, not guaranteed stable across primitives. */
  entries(): IterableIterator<[string, number]>;
}

type Mode = "idle" | "impulse" | "gate" | "smooth" | "set" | "count";

/**
 * All fields always present (rather than added/deleted per primitive call)
 * so a param's shape never changes after its first write — keeps V8's
 * hidden-class assumptions stable on what is, for impulse/smooth params, a
 * genuine per-frame hot path.
 */
class ParamState {
  value = 0;
  mode: Mode = "idle";
  decayTau = 0;
  holdRemaining = 0;
  smoothTarget = 0;
  smoothTau = 0;
  count = 0;
}

export function createVisualParams(): VisualParams {
  const states = new Map<string, ParamState>();

  function stateFor(name: string): ParamState {
    let state = states.get(name);
    if (!state) {
      state = new ParamState();
      states.set(name, state);
    }
    return state;
  }

  function impulse(name: string, v: number, decaySec: number): void {
    const state = stateFor(name);
    state.mode = "impulse";
    state.value = v;
    state.decayTau = decaySec;
  }

  function gate(name: string, v: number, holdSec: number): void {
    const state = stateFor(name);
    state.mode = "gate";
    state.value = v;
    state.holdRemaining = holdSec;
  }

  function set(name: string, v: number): void {
    const state = stateFor(name);
    state.mode = "set";
    state.value = v;
  }

  function smooth(name: string, v: number, tauSec: number): void {
    const state = stateFor(name);
    state.mode = "smooth";
    state.smoothTarget = v;
    state.smoothTau = tauSec;
  }

  function count(name: string, mod?: number): void {
    const state = stateFor(name);
    state.mode = "count";
    state.count += 1;
    state.value = mod !== undefined && mod > 0 ? state.count % mod : state.count;
  }

  function update(dt: number): void {
    if (dt <= 0) return;
    for (const state of states.values()) {
      switch (state.mode) {
        case "impulse":
          state.value *= state.decayTau > 0 ? Math.exp(-dt / state.decayTau) : 0;
          break;
        case "gate":
          state.holdRemaining -= dt;
          if (state.holdRemaining <= 0) {
            state.value = 0;
            state.holdRemaining = 0;
          }
          break;
        case "smooth": {
          const follow = state.smoothTau > 0 ? 1 - Math.exp(-dt / state.smoothTau) : 1;
          state.value += (state.smoothTarget - state.value) * follow;
          break;
        }
        case "set":
        case "count":
        case "idle":
          break;
      }
    }
  }

  function get(name: string): number {
    return states.get(name)?.value ?? 0;
  }

  function* entries(): IterableIterator<[string, number]> {
    for (const [name, state] of states) yield [name, state.value];
  }

  return { impulse, gate, set, smooth, count, update, get, entries };
}
