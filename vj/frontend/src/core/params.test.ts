import { describe, expect, it } from "vitest";
import { createVisualParams } from "./params";

describe("createVisualParams", () => {
  it("returns 0 for a name that has never been written", () => {
    const params = createVisualParams();
    expect(params.get("nope")).toBe(0);
  });

  describe("impulse", () => {
    it("jumps to v immediately and decays exponentially toward 0", () => {
      const params = createVisualParams();
      params.impulse("kick", 2, 0.1); // decaySec = 0.1
      expect(params.get("kick")).toBe(2);

      params.update(0.1); // one time constant elapsed
      expect(params.get("kick")).toBeCloseTo(2 * Math.exp(-1), 5);

      params.update(0.1); // two time constants elapsed total
      expect(params.get("kick")).toBeCloseTo(2 * Math.exp(-2), 5);
    });

    it("is retriggerable: a new impulse call resets the decay clock", () => {
      const params = createVisualParams();
      params.impulse("kick", 1, 0.1);
      params.update(0.1);
      const decayed = params.get("kick");
      expect(decayed).toBeLessThan(1);

      params.impulse("kick", 1, 0.1); // retrigger before fully decayed
      expect(params.get("kick")).toBe(1);
    });

    it("drops straight to 0 on the next update when decaySec is 0", () => {
      const params = createVisualParams();
      params.impulse("kick", 1, 0);
      params.update(0.001);
      expect(params.get("kick")).toBe(0);
    });

    it("ignores non-positive dt (no decay, no time travel)", () => {
      const params = createVisualParams();
      params.impulse("kick", 1, 0.1);
      params.update(0);
      expect(params.get("kick")).toBe(1);
      params.update(-1);
      expect(params.get("kick")).toBe(1);
    });
  });

  describe("gate", () => {
    it("holds v for holdSec, then drops to 0 with no decay tail", () => {
      const params = createVisualParams();
      params.gate("snare", 1, 0.2);

      params.update(0.1);
      expect(params.get("snare")).toBe(1); // still within hold window

      params.update(0.05);
      expect(params.get("snare")).toBe(1); // 0.15s elapsed, still holding

      params.update(0.1); // 0.25s elapsed total, past the 0.2s hold
      expect(params.get("snare")).toBe(0);
    });

    it("is retriggerable: a new gate call resets the hold countdown", () => {
      const params = createVisualParams();
      params.gate("snare", 1, 0.1);
      params.update(0.08);
      expect(params.get("snare")).toBe(1);

      params.gate("snare", 1, 0.1); // retrigger just before it would have dropped
      params.update(0.08);
      expect(params.get("snare")).toBe(1); // would have been 0 without the retrigger
    });

    it("drops immediately when holdSec is 0", () => {
      const params = createVisualParams();
      params.gate("snare", 1, 0);
      params.update(0.001);
      expect(params.get("snare")).toBe(0);
    });
  });

  describe("smooth", () => {
    it("exponentially follows the target with time constant tauSec", () => {
      const params = createVisualParams();
      params.smooth("pan", 1, 0.5);
      expect(params.get("pan")).toBe(0); // no update yet

      params.update(0.5); // one time constant
      expect(params.get("pan")).toBeCloseTo(1 - Math.exp(-1), 5);

      params.update(0.5); // two time constants total
      expect(params.get("pan")).toBeCloseTo(1 - Math.exp(-2), 5);
    });

    it("keeps following a retargeted value across subsequent updates", () => {
      const params = createVisualParams();
      params.smooth("pan", 1, 0.5);
      params.update(0.5);
      const midway = params.get("pan");

      params.smooth("pan", 0, 0.5); // retarget toward 0 without resetting current value
      expect(params.get("pan")).toBeCloseTo(midway, 5); // value doesn't jump on retarget
      params.update(0.5);
      expect(params.get("pan")).toBeLessThan(midway); // now decaying toward the new target
    });

    it("jumps to the target immediately when tauSec is 0", () => {
      const params = createVisualParams();
      params.smooth("pan", 0.75, 0);
      params.update(0.001);
      expect(params.get("pan")).toBe(0.75);
    });
  });

  describe("set", () => {
    it("assigns immediately and never decays on update", () => {
      const params = createVisualParams();
      params.set("cps", 0.5);
      expect(params.get("cps")).toBe(0.5);
      params.update(10);
      expect(params.get("cps")).toBe(0.5);
    });
  });

  describe("count", () => {
    it("increments by 1 per call and never decays on update", () => {
      const params = createVisualParams();
      params.count("hits");
      params.count("hits");
      params.count("hits");
      expect(params.get("hits")).toBe(3);
      params.update(10);
      expect(params.get("hits")).toBe(3);
    });

    it("wraps with modulo when mod is provided", () => {
      const params = createVisualParams();
      for (let i = 0; i < 5; i++) params.count("beat", 4);
      // 5 calls -> internal count 5 -> 5 % 4 = 1
      expect(params.get("beat")).toBe(1);
    });
  });

  describe("entries", () => {
    it("yields every registered name/value pair", () => {
      const params = createVisualParams();
      params.impulse("kick", 1, 0.1);
      params.set("cps", 0.5);

      const map = new Map(params.entries());
      expect(map.get("kick")).toBe(1);
      expect(map.get("cps")).toBe(0.5);
      expect(map.size).toBe(2);
    });
  });
});
