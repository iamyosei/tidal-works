import { describe, expect, it } from "vitest";
import { decodeOscPacket, isOscBundle, type OscMessage } from "./decode";
import { encodeKvMessage, type KvValue } from "./encode";
import { toDirtEventFields } from "./dirt-event";

function decodeMessage(bytes: Uint8Array): OscMessage {
  const packet = decodeOscPacket(bytes);
  if (isOscBundle(packet)) throw new Error("expected a message");
  return packet;
}

describe("toDirtEventFields", () => {
  it("normalizes numeric kv values to number regardless of int/float wire tag", () => {
    const intTagged = decodeMessage(
      encodeKvMessage("/vj/play", [
        ["orbit", { kind: "i", value: 0 }],
        ["s", { kind: "s", value: "bd" }],
        ["gain", { kind: "i", value: 1 }],
      ]),
    );
    const floatTagged = decodeMessage(
      encodeKvMessage("/vj/play", [
        ["orbit", { kind: "f", value: 0 }],
        ["s", { kind: "s", value: "bd" }],
        ["gain", { kind: "f", value: 1 }],
      ]),
    );

    const a = toDirtEventFields(intTagged);
    const b = toDirtEventFields(floatTagged);

    expect(a.orbit).toBe(0);
    expect(b.orbit).toBe(0);
    expect(a.gain).toBe(1);
    expect(b.gain).toBe(1);
    expect(typeof a.orbit).toBe("number");
    expect(typeof b.orbit).toBe("number");
  });

  it("extracts known always-present fields and applies defaults for absent optional ones", () => {
    const message = decodeMessage(
      encodeKvMessage("/vj/play", [
        ["orbit", { kind: "i", value: 2 }],
        ["s", { kind: "s", value: "hat" }],
        ["cps", { kind: "f", value: 0.5625 }],
        ["cycle", { kind: "d", value: 41.75 }],
        ["delta", { kind: "f", value: 0.125 }],
        ["lag", { kind: "f", value: 0.187 }],
      ]),
    );

    const fields = toDirtEventFields(message);

    expect(fields.orbit).toBe(2);
    expect(fields.s).toBe("hat");
    expect(fields.cps).toBeCloseTo(0.5625, 6);
    expect(fields.cycle).toBeCloseTo(41.75, 6);
    expect(fields.delta).toBeCloseTo(0.125, 6);
    expect(fields.lag).toBeCloseTo(0.187, 5);
    // Not present on the wire -> SuperDirt-style defaults, not crashes.
    expect(fields.gain).toBe(1);
    expect(fields.pan).toBe(0.5);
    expect(fields.speed).toBe(1);
    expect(fields.n).toBeUndefined();
    expect(fields.note).toBeUndefined();
  });

  it("passes every kv pair through into raw, including unknown keys, in a pair scan (no fixed-index access)", () => {
    const pairs: Array<[string, KvValue]> = [
      ["orbit", { kind: "i", value: 1 }],
      ["s", { kind: "s", value: "sn" }],
      ["vowel", { kind: "s", value: "a" }],
      ["crush", { kind: "i", value: 4 }],
      ["someFutureKey", { kind: "f", value: 3.14 }],
    ];
    const message = decodeMessage(encodeKvMessage("/vj/play", pairs));

    const fields = toDirtEventFields(message);

    expect(fields.raw.orbit).toBe(1);
    expect(fields.raw.s).toBe("sn");
    expect(fields.raw.vowel).toBe("a");
    expect(fields.raw.crush).toBe(4);
    expect(fields.raw.someFutureKey).toBeCloseTo(3.14, 5);
  });

  it("does not compute playAt (scheduler's responsibility, per PROTOCOL.md timing contract)", () => {
    const message = decodeMessage(
      encodeKvMessage("/vj/play", [
        ["orbit", { kind: "i", value: 0 }],
        ["s", { kind: "s", value: "bd" }],
        ["lag", { kind: "f", value: 0.2 }],
      ]),
    );

    const fields = toDirtEventFields(message);

    expect("playAt" in fields).toBe(false);
    expect(fields.lag).toBeCloseTo(0.2, 5);
  });

  it("throws if a kv key position holds a non-string arg (malformed pairing)", () => {
    const message: OscMessage = {
      address: "/vj/play",
      args: [{ type: "i", value: 1 }, { type: "i", value: 2 }],
    };
    expect(() => toDirtEventFields(message)).toThrow(/string key/);
  });
});
