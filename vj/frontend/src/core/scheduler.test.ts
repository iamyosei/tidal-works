import { describe, expect, it } from "vitest";
import { createScheduler } from "./scheduler";
import type { DirtEvent } from "../osc/dirt-event";

function makeEvent(playAt: number, s = "bd"): DirtEvent {
  return {
    playAt,
    orbit: 0,
    s,
    gain: 1,
    pan: 0.5,
    speed: 1,
    cps: 0.5,
    cycle: 0,
    delta: 0.5,
    raw: {},
  };
}

describe("createScheduler", () => {
  it("does not drain events whose playAt is in the future", () => {
    const scheduler = createScheduler();
    scheduler.push(makeEvent(10));

    const drained: DirtEvent[] = [];
    scheduler.drain(5, (e) => drained.push(e));

    expect(drained).toHaveLength(0);
    expect(scheduler.pending).toBe(1);
  });

  it("drains events with playAt <= now, in ascending playAt order, regardless of push order", () => {
    const scheduler = createScheduler();
    scheduler.push(makeEvent(3, "c"));
    scheduler.push(makeEvent(1, "a"));
    scheduler.push(makeEvent(2, "b"));

    const drained: DirtEvent[] = [];
    scheduler.drain(2.5, (e) => drained.push(e));

    expect(drained.map((e) => e.s)).toEqual(["a", "b"]);
    expect(scheduler.pending).toBe(1);
  });

  it("drains an event exactly at playAt === now (inclusive boundary)", () => {
    const scheduler = createScheduler();
    scheduler.push(makeEvent(5));

    const drained: DirtEvent[] = [];
    scheduler.drain(5, (e) => drained.push(e));

    expect(drained).toHaveLength(1);
    expect(scheduler.pending).toBe(0);
  });

  it("leaves later events queued after a partial drain, and drains them on a subsequent call", () => {
    const scheduler = createScheduler();
    scheduler.push(makeEvent(1, "a"));
    scheduler.push(makeEvent(2, "b"));
    scheduler.push(makeEvent(3, "c"));

    const drained: string[] = [];
    scheduler.drain(1.5, (e) => drained.push(e.s));
    scheduler.drain(2.5, (e) => drained.push(e.s));
    scheduler.drain(10, (e) => drained.push(e.s));

    expect(drained).toEqual(["a", "b", "c"]);
    expect(scheduler.pending).toBe(0);
  });

  it("is a no-op when nothing is due", () => {
    const scheduler = createScheduler();
    let calls = 0;
    scheduler.drain(100, () => calls++);
    expect(calls).toBe(0);
  });
});
