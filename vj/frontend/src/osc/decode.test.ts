import { describe, expect, it } from "vitest";
import {
  decodeOscPacket,
  isOscBundle,
  OSC_IMMEDIATE_TIMETAG,
  timeTagToUnixSeconds,
  unixSecondsToTimeTag,
  type OscArg,
  type OscBundle,
  type OscMessage,
} from "./decode";
import { encodeOscBundle, encodeOscMessage } from "./encode";

describe("encode -> decode round trip", () => {
  it("round-trips a /vj/play-shaped message with mixed arg types", () => {
    const message: OscMessage = {
      address: "/vj/play",
      args: [
        { type: "s", value: "orbit" },
        { type: "i", value: 2 },
        { type: "s", value: "s" },
        { type: "s", value: "bd" },
        { type: "s", value: "gain" },
        { type: "f", value: 0.875 },
        { type: "s", value: "cps" },
        { type: "d", value: 0.5625 },
      ],
    };

    const decoded = decodeOscPacket(encodeOscMessage(message));

    expect(isOscBundle(decoded)).toBe(false);
    expect(decoded).toEqual(message);
  });

  it("round-trips every supported type tag: i f s d h t b", () => {
    const args: OscArg[] = [
      { type: "i", value: -42 },
      { type: "f", value: 1.5 },
      { type: "s", value: "hello" },
      { type: "d", value: 123.456 },
      { type: "h", value: 9007199254740993n },
      { type: "t", value: { seconds: 123456, fraction: 789 } },
      { type: "b", value: new Uint8Array([1, 2, 3, 4, 5]) },
    ];
    const message: OscMessage = { address: "/vj/test", args };

    const decoded = decodeOscPacket(encodeOscMessage(message));
    if (isOscBundle(decoded)) throw new Error("expected a message");

    expect(decoded.address).toBe("/vj/test");
    expect(decoded.args[0]).toEqual({ type: "i", value: -42 });
    expect(decoded.args[1]).toEqual({ type: "f", value: 1.5 });
    expect(decoded.args[2]).toEqual({ type: "s", value: "hello" });
    expect(decoded.args[3]).toEqual({ type: "d", value: 123.456 });
    expect(decoded.args[4]).toEqual({ type: "h", value: 9007199254740993n });
    expect(decoded.args[5]).toEqual({ type: "t", value: { seconds: 123456, fraction: 789 } });
    expect(decoded.args[6]).toEqual({ type: "b", value: new Uint8Array([1, 2, 3, 4, 5]) });
  });

  it("round-trips a message with zero args", () => {
    const message: OscMessage = { address: "/vj/ping", args: [] };
    const decoded = decodeOscPacket(encodeOscMessage(message));
    expect(decoded).toEqual(message);
  });
});

describe("int/float wire-tag equivalence", () => {
  it("decodes the same numeric value identically whether tagged i or f", () => {
    const intTagged = decodeOscPacket(encodeOscMessage({ address: "/vj/play", args: [{ type: "i", value: 4 }] }));
    const floatTagged = decodeOscPacket(encodeOscMessage({ address: "/vj/play", args: [{ type: "f", value: 4 }] }));
    if (isOscBundle(intTagged) || isOscBundle(floatTagged)) throw new Error("expected messages");

    expect(intTagged.args[0].value).toBe(4);
    expect(floatTagged.args[0].value).toBe(4);
  });
});

describe("bundle (timetag) decoding", () => {
  it("round-trips a bundle containing multiple messages", () => {
    const timeTag = unixSecondsToTimeTag(1_700_000_000.25);
    const bundle: OscBundle = {
      timeTag,
      elements: [
        { address: "/vj/play", args: [{ type: "s", value: "s" }, { type: "s", value: "bd" }] },
        { address: "/vj/rms", args: [{ type: "i", value: 0 }, { type: "f", value: 0.42 }] },
      ],
    };

    const decoded = decodeOscPacket(encodeOscBundle(bundle));

    expect(isOscBundle(decoded)).toBe(true);
    if (!isOscBundle(decoded)) throw new Error("expected a bundle");
    expect(decoded.timeTag).toEqual(timeTag);
    expect(decoded.elements[0]).toEqual(bundle.elements[0]);
    // 0.42 is not exactly representable as float32 ('f'); compare through
    // the same round-trip precision loss rather than bitwise.
    expect(decoded.elements[1]).toEqual({
      address: "/vj/rms",
      args: [
        { type: "i", value: 0 },
        { type: "f", value: Math.fround(0.42) },
      ],
    });
    // Sub-second precision (1 / 2^32 s) should survive the round trip well
    // within a microsecond.
    expect(timeTagToUnixSeconds(decoded.timeTag)).toBeCloseTo(1_700_000_000.25, 6);
  });

  it("round-trips a nested bundle (bundle containing a bundle)", () => {
    const inner: OscBundle = {
      timeTag: OSC_IMMEDIATE_TIMETAG,
      elements: [{ address: "/vj/play", args: [{ type: "s", value: "n" }, { type: "i", value: 3 }] }],
    };
    const outer: OscBundle = {
      timeTag: unixSecondsToTimeTag(1_000_000),
      elements: [inner, { address: "/vj/rms", args: [] }],
    };

    const decoded = decodeOscPacket(encodeOscBundle(outer));

    expect(isOscBundle(decoded)).toBe(true);
    if (!isOscBundle(decoded)) throw new Error("expected a bundle");
    expect(decoded.elements[0]).toEqual(inner);
    expect(decoded.elements[1]).toEqual(outer.elements[1]);
  });
});

describe("OSC string padding", () => {
  // OSC strings are NUL-terminated then zero-padded to a 4-byte boundary.
  // Exercise lengths straddling every possible remainder mod 4, including
  // exact multiples of 4, to catch off-by-one padding bugs.
  it.each([0, 1, 2, 3, 4, 5, 7, 8, 9])("round-trips an address of length %i", (len) => {
    const address = "/" + "a".repeat(Math.max(0, len - 1));
    const message: OscMessage = { address, args: [{ type: "i", value: 1 }] };

    const encoded = encodeOscMessage(message);
    // Address field must occupy a whole number of 4-byte words.
    const addressFieldLen = Math.ceil((address.length + 1) / 4) * 4;
    expect(encoded.length).toBeGreaterThanOrEqual(addressFieldLen);

    const decoded = decodeOscPacket(encoded);
    if (isOscBundle(decoded)) throw new Error("expected a message");
    expect(decoded.address).toBe(address);
  });

  it.each(["", "a", "bd", "sn3", "hats", "clap5"])("round-trips a string arg value %j", (value) => {
    const message: OscMessage = { address: "/vj/play", args: [{ type: "s", value }] };
    const decoded = decodeOscPacket(encodeOscMessage(message));
    if (isOscBundle(decoded)) throw new Error("expected a message");
    expect(decoded.args[0]).toEqual({ type: "s", value });
  });

  it("correctly places a subsequent arg after a string whose length is an exact multiple of 4", () => {
    // "abcd" is 4 bytes with no NUL yet, so it needs a full extra 4-byte
    // pad word for the terminator — a classic off-by-one spot.
    const message: OscMessage = {
      address: "/vj/play",
      args: [
        { type: "s", value: "abcd" },
        { type: "i", value: 99 },
      ],
    };
    const decoded = decodeOscPacket(encodeOscMessage(message));
    expect(decoded).toEqual(message);
  });
});
