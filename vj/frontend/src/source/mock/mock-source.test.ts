import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockSource } from "./mock-source";
import { decodeOscPacket, isOscBundle } from "../../osc/decode";
import { toDirtEventFields } from "../../osc/dirt-event";
import type { Scenario } from "./pattern";

// Tiny scenario: one hit per cycle on orbit 0, cps=1 (1s cycles), so cycle N's
// hit plays at t = N seconds — easy to reason about by hand.
const oneHitPerSecond: Scenario = {
  id: "test-one-hit",
  cps: 1,
  patterns: [{ orbit: 0, s: "bd", stepsPerCycle: 1, hits: [{ pos: 0 }] }],
};

function decodePacket(data: Uint8Array) {
  const packet = decodeOscPacket(data);
  if (isOscBundle(packet)) throw new Error("expected a message");
  return toDirtEventFields(packet);
}

describe("MockSource", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("fires the first hit's packet ~lookaheadSec before its play time, carrying a matching lag", () => {
    let clockSec = 100;
    const received: Array<{ data: Uint8Array; receivedAt: number }> = [];
    const source = new MockSource(oneHitPerSecond, {
      now: () => clockSec,
      lookaheadSec: 0.2,
      jitterSec: 0, // deterministic for this assertion
      random: () => 0.5,
    });
    source.onPacket((data, receivedAt) => received.push({ data, receivedAt }));

    source.start();
    // start() schedules the first hit's send at delay ~0 (cycle 0 begins one
    // lookahead into the future, see mock-source.ts); flush that zero-delay
    // timer without advancing the mocked clock itself.
    vi.advanceTimersByTime(0);
    expect(received).toHaveLength(1);

    const fields = decodePacket(received[0].data);
    expect(fields.orbit).toBe(0);
    expect(fields.s).toBe("bd");
    expect(fields.lag).toBeCloseTo(0.2, 5);

    source.stop();
  });

  it("computes playAt = receivedAt + lag equal to the intended absolute play time", () => {
    let clockSec = 100;
    const received: Array<{ data: Uint8Array; receivedAt: number }> = [];
    const source = new MockSource(oneHitPerSecond, {
      now: () => clockSec,
      lookaheadSec: 0.2,
      jitterSec: 0,
      random: () => 0.5,
      scheduleHorizonSec: 3,
    });
    source.onPacket((data, receivedAt) => received.push({ data, receivedAt }));
    source.start();

    // Advance the clock so pending setTimeouts (whose delay was computed
    // against the clock at schedule time) fire; keep `now()` in sync with
    // fake-timer time so lag is computed against a consistent clock.
    for (let i = 0; i < 30; i++) {
      clockSec += 0.1;
      vi.advanceTimersByTime(100);
    }

    expect(received.length).toBeGreaterThanOrEqual(3); // cycles 0,1,2 within a 3s horizon

    // Cycle 0 starts at 100 + lookaheadSec (see mock-source.ts's start()),
    // and oneHitPerSecond's single hit is at cycle-relative pos 0, so every
    // fired event's playAt should land exactly on that grid: 100.2, 101.2, ...
    for (const { data, receivedAt } of received) {
      const fields = decodePacket(data);
      const playAt = receivedAt + fields.lag;
      const offsetFromGridStart = playAt - 100.2;
      expect(offsetFromGridStart).toBeGreaterThanOrEqual(-1e-6);
      expect(Math.abs(offsetFromGridStart - Math.round(offsetFromGridStart))).toBeLessThan(1e-6);
    }

    source.stop();
  });

  it("stop() prevents further packets from firing", () => {
    let clockSec = 0;
    const received: Array<Uint8Array> = [];
    const source = new MockSource(oneHitPerSecond, {
      now: () => clockSec,
      random: () => 0.5,
    });
    source.onPacket((data) => received.push(data));

    source.start();
    vi.advanceTimersByTime(0);
    const countAfterStart = received.length;
    expect(countAfterStart).toBeGreaterThan(0);
    source.stop();

    for (let i = 0; i < 50; i++) {
      clockSec += 0.1;
      vi.advanceTimersByTime(100);
    }

    expect(received.length).toBe(countAfterStart);
  });

  it("passes extra kv pairs (e.g. gain) through onto the wire", () => {
    const scenarioWithExtra: Scenario = {
      id: "test-extra",
      cps: 1,
      patterns: [
        {
          orbit: 3,
          s: "hat",
          stepsPerCycle: 1,
          hits: [{ pos: 0, extra: { gain: { kind: "f", value: 0.42 } } }],
        },
      ],
    };
    let clockSec = 0;
    const received: Uint8Array[] = [];
    const source = new MockSource(scenarioWithExtra, { now: () => clockSec, random: () => 0.5 });
    source.onPacket((data) => received.push(data));
    source.start();
    vi.advanceTimersByTime(0);

    expect(received).toHaveLength(1);
    const fields = decodePacket(received[0]);
    expect(fields.raw.gain).toBeCloseTo(0.42, 5);

    source.stop();
  });
});
