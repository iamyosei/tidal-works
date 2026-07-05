/**
 * OSC binary decoder: messages and bundles, per PROTOCOL.md (`/vj/play`,
 * `/vj/rms`) and the type tags SuperDirt is expected to emit (i f s d h t
 * b).
 *
 * Internal implementation, no osc.js: that package's usable entry point
 * (`osc-node.js`) pulls in `ws`/`serialport`/`long` as hard dependencies
 * meant for Node transports, which is exactly the UMD/bundling trap
 * PLAN.md called out — not worth the detour for a wire format this small
 * and this fully specified.
 *
 * Wire format reference (OSC 1.0):
 * - OSC-string: ASCII bytes, NUL-terminated, then zero-padded so the total
 *   length (payload + terminator) is a multiple of 4.
 * - OSC-blob: int32 byte count (big-endian) + that many bytes, then
 *   zero-padded so the data portion's length is a multiple of 4.
 * - Numeric args (i/f/d/h/t) are big-endian, sizes 4/4/8/8/8 bytes.
 * - Bundle = "#bundle" string + 8-byte NTP timetag + repeated
 *   (int32 element size + element bytes), where each element recursively
 *   decodes as a message or a nested bundle.
 *
 * Per PROTOCOL.md, numeric kv values may arrive tagged `i` or `f`/`d`
 * inconsistently for the same key across events. This module normalizes
 * on read; callers (dirt-event.ts) must never branch on `arg.type` for
 * numeric fields.
 */

const TEXT_DECODER = new TextDecoder();

/** NTP epoch (1900-01-01) to Unix epoch (1970-01-01) offset, in seconds. */
export const NTP_UNIX_EPOCH_OFFSET_SECONDS = 2208988800;

export interface OscTimeTag {
  /** Seconds since the NTP epoch (1900-01-01), as a uint32. */
  seconds: number;
  /** Fractional seconds, numerator over 2^32, as a uint32. */
  fraction: number;
}

/** The reserved 64-bit timetag value (all-zero seconds, fraction=1) meaning "execute immediately". */
export const OSC_IMMEDIATE_TIMETAG: OscTimeTag = { seconds: 0, fraction: 1 };

export function timeTagToUnixSeconds(tag: OscTimeTag): number {
  return tag.seconds - NTP_UNIX_EPOCH_OFFSET_SECONDS + tag.fraction / 4294967296;
}

export function unixSecondsToTimeTag(unixSeconds: number): OscTimeTag {
  const ntpSeconds = unixSeconds + NTP_UNIX_EPOCH_OFFSET_SECONDS;
  const seconds = Math.floor(ntpSeconds);
  const fraction = Math.round((ntpSeconds - seconds) * 4294967296);
  return { seconds, fraction };
}

export type OscArg =
  | { type: "i"; value: number }
  | { type: "f"; value: number }
  | { type: "s"; value: string }
  | { type: "d"; value: number }
  | { type: "h"; value: bigint }
  | { type: "t"; value: OscTimeTag }
  | { type: "b"; value: Uint8Array };

export interface OscMessage {
  address: string;
  args: OscArg[];
}

export interface OscBundle {
  timeTag: OscTimeTag;
  elements: OscPacket[];
}

export type OscPacket = OscMessage | OscBundle;

export function isOscBundle(packet: OscPacket): packet is OscBundle {
  return "elements" in packet;
}

function padded4(len: number): number {
  return Math.ceil(len / 4) * 4;
}

function readOscString(bytes: Uint8Array, offset: number): { value: string; nextOffset: number } {
  let end = offset;
  while (end < bytes.length && bytes[end] !== 0) end++;
  const value = TEXT_DECODER.decode(bytes.subarray(offset, end));
  // +1 accounts for the mandatory NUL terminator before rounding up to a
  // 4-byte boundary (a string whose raw length is already a multiple of 4
  // still needs a full extra 4-byte pad for the terminator).
  const nextOffset = offset + padded4(end - offset + 1);
  return { value, nextOffset };
}

function readTimeTag(view: DataView, offset: number): OscTimeTag {
  return { seconds: view.getUint32(offset, false), fraction: view.getUint32(offset + 4, false) };
}

function readArg(
  type: string,
  view: DataView,
  bytes: Uint8Array,
  offset: number,
): { arg: OscArg; nextOffset: number } {
  switch (type) {
    case "i":
      return { arg: { type: "i", value: view.getInt32(offset, false) }, nextOffset: offset + 4 };
    case "f":
      return { arg: { type: "f", value: view.getFloat32(offset, false) }, nextOffset: offset + 4 };
    case "d":
      return { arg: { type: "d", value: view.getFloat64(offset, false) }, nextOffset: offset + 8 };
    case "h":
      return { arg: { type: "h", value: view.getBigInt64(offset, false) }, nextOffset: offset + 8 };
    case "t":
      return { arg: { type: "t", value: readTimeTag(view, offset) }, nextOffset: offset + 8 };
    case "s": {
      const { value, nextOffset } = readOscString(bytes, offset);
      return { arg: { type: "s", value }, nextOffset };
    }
    case "b": {
      const size = view.getInt32(offset, false);
      const dataStart = offset + 4;
      const value = bytes.slice(dataStart, dataStart + size);
      return { arg: { type: "b", value }, nextOffset: dataStart + padded4(size) };
    }
    default:
      throw new Error(`unsupported OSC type tag: "${type}"`);
  }
}

function decodeArgs(typeTagChars: string, view: DataView, bytes: Uint8Array, offset: number): OscArg[] {
  const args: OscArg[] = [];
  let cursor = offset;
  for (const type of typeTagChars) {
    const { arg, nextOffset } = readArg(type, view, bytes, cursor);
    args.push(arg);
    cursor = nextOffset;
  }
  return args;
}

/**
 * Decodes a single raw OSC packet (one WebSocket binary frame / one UDP
 * datagram, per PROTOCOL.md section 1: relayed 1:1, no re-framing).
 * Dispatches to message or bundle decoding based on the leading address
 * string, and recurses into bundle elements.
 */
export function decodeOscPacket(data: Uint8Array): OscPacket {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const { value: address, nextOffset } = readOscString(data, 0);

  if (address === "#bundle") {
    const timeTag = readTimeTag(view, nextOffset);
    let cursor = nextOffset + 8;
    const elements: OscPacket[] = [];
    while (cursor < data.length) {
      const size = view.getInt32(cursor, false);
      cursor += 4;
      elements.push(decodeOscPacket(data.subarray(cursor, cursor + size)));
      cursor += size;
    }
    return { timeTag, elements };
  }

  const { value: typeTagString, nextOffset: argsOffset } = readOscString(data, nextOffset);
  if (!typeTagString.startsWith(",")) {
    throw new Error(`expected OSC type tag string starting with ",", got "${typeTagString}"`);
  }
  const args = decodeArgs(typeTagString.slice(1), view, data, argsOffset);
  return { address, args };
}
