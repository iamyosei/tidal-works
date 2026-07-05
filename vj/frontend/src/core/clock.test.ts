import { describe, expect, it } from "vitest";
import { createManualClock } from "./clock";

describe("createManualClock", () => {
  it("starts at the given time and only advances when told to", () => {
    const clock = createManualClock(10);
    expect(clock.now()).toBe(10);
    expect(clock.now()).toBe(10);
  });

  it("advance() accumulates relative time", () => {
    const clock = createManualClock(0);
    clock.advance(0.2);
    clock.advance(0.05);
    expect(clock.now()).toBeCloseTo(0.25, 10);
  });

  it("set() jumps to an absolute time", () => {
    const clock = createManualClock(0);
    clock.advance(5);
    clock.set(1);
    expect(clock.now()).toBe(1);
  });
});
