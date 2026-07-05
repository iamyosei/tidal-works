/**
 * OSC binary encoder — internal, used by the M2 mock event source to
 * synthesize `/vj/play`-shaped packets (see PROTOCOL.md section 2) without
 * a running SuperCollider/Go bridge. Mirrors decode.ts's wire format
 * exactly so encode -> decode round-trips losslessly (see decode.test.ts).
 */

import { isOscBundle, type OscArg, type OscBundle, type OscMessage, type OscPacket, type OscTimeTag } from "./decode";

const TEXT_ENCODER = new TextEncoder();

function padded4(len: number): number {
  return Math.ceil(len / 4) * 4;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function writeOscString(value: string): Uint8Array {
  const strBytes = TEXT_ENCODER.encode(value);
  // Zero-initialized Uint8Array already supplies the NUL terminator plus
  // any additional pad bytes; we only need to size the buffer correctly.
  const out = new Uint8Array(padded4(strBytes.length + 1));
  out.set(strBytes, 0);
  return out;
}

function writeTimeTag(tag: OscTimeTag): Uint8Array {
  const out = new Uint8Array(8);
  const view = new DataView(out.buffer);
  view.setUint32(0, tag.seconds >>> 0, false);
  view.setUint32(4, tag.fraction >>> 0, false);
  return out;
}

function writeArg(arg: OscArg): Uint8Array {
  switch (arg.type) {
    case "i": {
      const out = new Uint8Array(4);
      new DataView(out.buffer).setInt32(0, arg.value, false);
      return out;
    }
    case "f": {
      const out = new Uint8Array(4);
      new DataView(out.buffer).setFloat32(0, arg.value, false);
      return out;
    }
    case "d": {
      const out = new Uint8Array(8);
      new DataView(out.buffer).setFloat64(0, arg.value, false);
      return out;
    }
    case "h": {
      const out = new Uint8Array(8);
      new DataView(out.buffer).setBigInt64(0, arg.value, false);
      return out;
    }
    case "t":
      return writeTimeTag(arg.value);
    case "s":
      return writeOscString(arg.value);
    case "b": {
      const size = arg.value.length;
      const out = new Uint8Array(4 + padded4(size));
      new DataView(out.buffer).setInt32(0, size, false);
      out.set(arg.value, 4);
      return out;
    }
  }
}

export function encodeOscMessage(message: OscMessage): Uint8Array {
  const typeTag = "," + message.args.map((arg) => arg.type).join("");
  return concatBytes([writeOscString(message.address), writeOscString(typeTag), ...message.args.map(writeArg)]);
}

export function encodeOscBundle(bundle: OscBundle): Uint8Array {
  const elementChunks = bundle.elements.map((element) => {
    const encoded = encodeOscPacket(element);
    const size = new Uint8Array(4);
    new DataView(size.buffer).setInt32(0, encoded.length, false);
    return concatBytes([size, encoded]);
  });
  return concatBytes([writeOscString("#bundle"), writeTimeTag(bundle.timeTag), ...elementChunks]);
}

export function encodeOscPacket(packet: OscPacket): Uint8Array {
  return isOscBundle(packet) ? encodeOscBundle(packet) : encodeOscMessage(packet);
}

/**
 * A single kv-pair value as SuperDirt/Tidal would tag it on the wire. Only
 * the three primitive shapes PROTOCOL.md's `/vj/play` and `/vj/rms` use —
 * `i`/`f`/`d`/`h`/`t`/`b` are all valid on the wire (see decode.ts) but the
 * mock source only ever needs to synthesize int, float, and string values.
 */
export type KvValue = { kind: "i" | "f" | "d"; value: number } | { kind: "s"; value: string };

function kvValueToArg(value: KvValue): OscArg {
  switch (value.kind) {
    case "i":
      return { type: "i", value: value.value };
    case "f":
      return { type: "f", value: value.value };
    case "d":
      return { type: "d", value: value.value };
    case "s":
      return { type: "s", value: value.value };
  }
}

/**
 * Encodes a `/vj/play`/`/vj/rms`-style message: a flat key/value pair
 * sequence as OSC args (`key1, val1, key2, val2, ...`), matching
 * PROTOCOL.md section 2. Order of `pairs` is preserved on the wire but per
 * protocol must not be relied upon by decoders.
 */
export function encodeKvMessage(address: string, pairs: Array<[string, KvValue]>): Uint8Array {
  const args: OscArg[] = [];
  for (const [key, value] of pairs) {
    args.push({ type: "s", value: key });
    args.push(kvValueToArg(value));
  }
  return encodeOscMessage({ address, args });
}
