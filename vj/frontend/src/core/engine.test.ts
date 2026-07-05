import { describe, expect, it } from "vitest";
import { createEngine } from "./engine";
import { encodeKvMessage, encodeOscBundle, type KvValue } from "../osc/encode";
import { decodeOscPacket, isOscBundle } from "../osc/decode";
import type { DirtEvent } from "../osc/dirt-event";
import type { EventSource } from "../source/types";

/** A controllable stand-in for MockSource/WebSocketSource: feeds packets on demand instead of on a timer. */
function createFakeSource(): EventSource & { emit(data: Uint8Array, receivedAt: number): void } {
  const callbacks: Array<(data: Uint8Array, receivedAt: number) => void> = [];
  let started = false;
  let stopped = false;
  return {
    start() {
      started = true;
    },
    stop() {
      stopped = true;
    },
    onPacket(cb) {
      callbacks.push(cb);
    },
    emit(data, receivedAt) {
      if (!started || stopped) throw new Error("fake source not running");
      for (const cb of callbacks) cb(data, receivedAt);
    },
  };
}

function playMessage(pairs: Array<[string, KvValue]>): Uint8Array {
  return encodeKvMessage("/vj/play", pairs);
}

/** Decodes a kv-encoded message back into an OscMessage, for building bundles out of it. */
function decodedPlayMessage(pairs: Array<[string, KvValue]>) {
  const packet = decodeOscPacket(playMessage(pairs));
  if (isOscBundle(packet)) throw new Error("expected a message");
  return packet;
}

describe("createEngine", () => {
  it("decodes a /vj/play packet, computes playAt = receivedAt + lag, and drains it once due", () => {
    const source = createFakeSource();
    const events: DirtEvent[] = [];
    const engine = createEngine({ source, onEvent: (e) => events.push(e) });

    engine.start();
    source.emit(
      playMessage([
        ["orbit", { kind: "i", value: 0 }],
        ["s", { kind: "s", value: "bd" }],
        ["cps", { kind: "f", value: 0.5 }],
        ["cycle", { kind: "f", value: 0 }],
        ["delta", { kind: "f", value: 0.5 }],
        ["lag", { kind: "f", value: 0.2 }],
      ]),
      10,
    );

    expect(engine.scheduler.pending).toBe(1);
    engine.tick(10.1); // before playAt (~10.2) -> not yet due
    expect(events).toHaveLength(0);

    // lag travels the wire as an OSC float32, so playAt is ~10.2 but not
    // bit-exact; tick a hair past it to avoid a false "not yet due".
    engine.tick(10.2001);
    expect(events).toHaveLength(1);
    expect(events[0].orbit).toBe(0);
    expect(events[0].s).toBe("bd");
    expect(events[0].playAt).toBeCloseTo(10.2, 5);
  });

  it("ignores non-/vj/play addresses (e.g. /vj/rms) without throwing", () => {
    const source = createFakeSource();
    const events: DirtEvent[] = [];
    const engine = createEngine({ source, onEvent: (e) => events.push(e) });

    engine.start();
    source.emit(encodeKvMessage("/vj/rms", [["orbit", { kind: "i", value: 0 }], ["rms", { kind: "f", value: 0.5 }]]), 0);
    engine.tick(1000);

    expect(events).toHaveLength(0);
    expect(engine.scheduler.pending).toBe(0);
  });

  it("unwraps bundles, feeding each contained /vj/play message to the scheduler", () => {
    const source = createFakeSource();
    const events: DirtEvent[] = [];
    const engine = createEngine({ source, onEvent: (e) => events.push(e) });
    engine.start();

    const bundle = encodeOscBundle({
      timeTag: { seconds: 0, fraction: 1 },
      elements: [
        decodedPlayMessage([
          ["orbit", { kind: "i", value: 0 }],
          ["s", { kind: "s", value: "bd" }],
          ["lag", { kind: "f", value: 0.1 }],
        ]),
        decodedPlayMessage([
          ["orbit", { kind: "i", value: 1 }],
          ["s", { kind: "s", value: "hat" }],
          ["lag", { kind: "f", value: 0.1 }],
        ]),
      ],
    });

    source.emit(bundle, 5);
    engine.tick(5.101); // playAt is ~5.1 (float32 lag), tick a hair past it

    expect(events).toHaveLength(2);
    expect(events.map((e) => e.s).sort()).toEqual(["bd", "hat"]);
  });

  it("does not crash on malformed/truncated packets and keeps working afterward", () => {
    const source = createFakeSource();
    const events: DirtEvent[] = [];
    const engine = createEngine({ source, onEvent: (e) => events.push(e) });
    engine.start();

    source.emit(new Uint8Array([1, 2, 3]), 0);
    source.emit(playMessage([["orbit", { kind: "i", value: 0 }], ["s", { kind: "s", value: "bd" }], ["lag", { kind: "f", value: 0 }]]), 1);
    engine.tick(1);

    expect(events).toHaveLength(1);
  });

  it("start() registers onPacket and calls source.start(); stop() calls source.stop()", () => {
    let startCalls = 0;
    let stopCalls = 0;
    const source: EventSource = {
      start: () => startCalls++,
      stop: () => stopCalls++,
      onPacket: () => {},
    };
    const engine = createEngine({ source, onEvent: () => {} });

    engine.start();
    engine.stop();

    expect(startCalls).toBe(1);
    expect(stopCalls).toBe(1);
  });
});
