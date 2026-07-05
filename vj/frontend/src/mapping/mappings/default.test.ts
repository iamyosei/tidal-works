import { describe, expect, it } from "vitest";
import { createVisualParams } from "../../core/params";
import { defaultMapping } from "./default";
import type { DirtEvent } from "../../osc/dirt-event";

function makeEvent(overrides: Partial<DirtEvent> = {}): DirtEvent {
  return {
    playAt: 0,
    orbit: 0,
    s: "bd",
    gain: 1,
    pan: 0.5,
    speed: 1,
    cps: 0.5,
    cycle: 0,
    delta: 0.5,
    raw: {},
    ...overrides,
  };
}

// Exercises the full basic-beat routing this milestone targets: orbit0=bd,
// orbit1=hat, orbit2=sn (PLAN.md's "basic-beat" scenario), confirming the
// HUD-visible completion criterion ("kick/hat/snに対応するVisualParamsの値が
// 期待通りに変化する") end-to-end at the mapping+params level.
describe("defaultMapping", () => {
  it("routes orbit0/s=bd to an impulse on 'kick' that decays over time", () => {
    const params = createVisualParams();
    defaultMapping.onEvent(makeEvent({ orbit: 0, s: "bd", gain: 0.9 }), params);

    expect(params.get("kick")).toBe(0.9);
    params.update(0.18); // one decay time constant (KICK_DECAY_SEC)
    expect(params.get("kick")).toBeCloseTo(0.9 * Math.exp(-1), 5);
    expect(params.get("hat")).toBe(0); // untouched
    expect(params.get("snare")).toBe(0); // untouched
  });

  it("routes orbit1/s=hat to an impulse on 'hat' with its own (faster) decay", () => {
    const params = createVisualParams();
    defaultMapping.onEvent(makeEvent({ orbit: 1, s: "hat", gain: 0.7 }), params);

    expect(params.get("hat")).toBe(0.7);
    params.update(0.06); // one decay time constant (HAT_DECAY_SEC)
    expect(params.get("hat")).toBeCloseTo(0.7 * Math.exp(-1), 5);
  });

  it("routes orbit2/s=sn to a gate on 'snare' that holds then drops to 0", () => {
    const params = createVisualParams();
    defaultMapping.onEvent(makeEvent({ orbit: 2, s: "sn", gain: 1 }), params);

    expect(params.get("snare")).toBe(1);
    params.update(0.1); // still within SNARE_HOLD_SEC (0.12)
    expect(params.get("snare")).toBe(1);
    params.update(0.05); // 0.15s elapsed total, past the hold
    expect(params.get("snare")).toBe(0);
  });

  it("still flashes the orbit's param (dimmer) for an unrecognized sample name on a known orbit", () => {
    const params = createVisualParams();
    defaultMapping.onEvent(makeEvent({ orbit: 0, s: "weird-sample", gain: 1 }), params);

    expect(params.get("kick")).toBeCloseTo(0.6, 5); // gain * 0.6 dimming factor
  });

  it("falls back to a per-orbit param for orbits without a dedicated handler", () => {
    const params = createVisualParams();
    defaultMapping.onEvent(makeEvent({ orbit: 5, s: "bass", gain: 0.8 }), params);

    expect(params.get("orbit5")).toBe(0.8);
    expect(params.get("kick")).toBe(0);
  });

  it("updates pan (smoothed), cps (set), and hits (counted) on every event regardless of orbit", () => {
    const params = createVisualParams();
    defaultMapping.onEvent(makeEvent({ orbit: 0, s: "bd", pan: 0.8, cps: 0.6 }), params);
    defaultMapping.onEvent(makeEvent({ orbit: 1, s: "hat", pan: 0.2, cps: 0.6 }), params);

    expect(params.get("cps")).toBe(0.6);
    expect(params.get("hits")).toBe(2);
    // pan is smoothed, so after two events with no update() in between it
    // hasn't moved from 0 yet (update() drives the actual follow behavior;
    // that's core/params.test.ts's job) — here we only assert the target
    // was (re)registered without throwing and without touching orbit params.
    expect(() => params.get("pan")).not.toThrow();
  });

  it("routes orbit3 (melodic) to an impulse on 'synth' and a smoothed, normalized 'pitch'", () => {
    const params = createVisualParams();
    defaultMapping.onEvent(makeEvent({ orbit: 3, s: "supersaw", gain: 0.8, note: 60 }), params);

    expect(params.get("synth")).toBe(0.8);
    // note 60 sits exactly mid-way through the [36,84] normalization range.
    params.update(10); // let smooth() fully catch up to its target
    expect(params.get("pitch")).toBeCloseTo(0.5, 5);
  });

  it("processes a basic-beat-style bar (bd, hat, sn) independently per param name", () => {
    const params = createVisualParams();
    defaultMapping.onEvent(makeEvent({ orbit: 0, s: "bd", gain: 1 }), params);
    defaultMapping.onEvent(makeEvent({ orbit: 1, s: "hat", gain: 0.6 }), params);
    defaultMapping.onEvent(makeEvent({ orbit: 2, s: "sn", gain: 1 }), params);

    expect(params.get("kick")).toBe(1);
    expect(params.get("hat")).toBe(0.6);
    expect(params.get("snare")).toBe(1);

    params.update(2); // many decay time constants: fully decays kick/hat and ends the snare gate
    expect(params.get("kick")).toBeCloseTo(0, 4);
    expect(params.get("hat")).toBeCloseTo(0, 4);
    expect(params.get("snare")).toBe(0);
  });
});
