/**
 * Normalizes a decoded `/vj/play` OSC message (address + flat kv-pair arg
 * sequence, per PROTOCOL.md section 2) into the DirtEvent shape shared by
 * mapping/ and scenes/.
 *
 * Scope boundary: this module only extracts known fields and builds `raw`.
 * Computing `playAt` (= receivedAt + lag) is the scheduler's job (M2,
 * core/scheduler.ts) because it needs `receivedAt`, which this module never
 * sees — it operates on an already-decoded OscMessage with no timing
 * context. `lag` is surfaced on the returned value (in addition to `raw`)
 * so the scheduler doesn't have to re-derive it from the untyped raw map.
 */

import type { OscArg, OscMessage } from "./decode";
import { timeTagToUnixSeconds } from "./decode";

/**
 * Core cross-milestone type. Kept here because osc/ is the layer
 * responsible for producing it; core/, mapping/, and scenes/ consume it by
 * type-only import (never construct it themselves).
 */
export interface DirtEvent {
  playAt: number;
  orbit: number;
  s: string;
  n?: number;
  note?: number;
  gain: number;
  pan: number;
  speed: number;
  cps: number;
  cycle: number;
  delta: number;
  raw: Record<string, number | string>;
}

/**
 * Everything normalize() can produce without a receive timestamp: DirtEvent
 * minus `playAt`, plus the raw `lag` seconds the scheduler needs to compute
 * it (`playAt = receivedAt + lag`).
 */
export type DirtEventFields = Omit<DirtEvent, "playAt"> & { lag: number };

// SuperDirt defaults for kv keys PROTOCOL.md lists as "frequent optional"
// (i.e. may legitimately be absent from a given event).
const DEFAULT_GAIN = 1;
const DEFAULT_PAN = 0.5;
const DEFAULT_SPEED = 1;

function argToRawValue(arg: OscArg): number | string {
  switch (arg.type) {
    case "i":
    case "f":
    case "d":
      // PROTOCOL.md: numeric kv values may arrive tagged i or f/d
      // inconsistently for the same key across events — normalize to
      // number here so nothing downstream ever branches on wire type.
      return arg.value;
    case "s":
      return arg.value;
    case "h":
      // Not used by /vj/play or /vj/rms today; coerced for completeness
      // since decode.ts supports the tag. Precision loss above 2^53 is
      // accepted — no expected kv value approaches that range.
      return Number(arg.value);
    case "t":
      return timeTagToUnixSeconds(arg.value);
    case "b":
      // Not used by this protocol's kv values; stored as hex so `raw`
      // (typed as Record<string, number | string>) stays lossless-ish and
      // representable rather than silently dropped.
      return Array.from(arg.value, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
}

function asNumber(value: number | string | undefined, fallback: number): number {
  return typeof value === "number" ? value : fallback;
}

/**
 * Walks an OSC message's flat kv-pair arg sequence (key: always type `s`,
 * value: any type) into a `raw` map plus typed known fields. Pair order is
 * not assumed meaningful (PROTOCOL.md: order not guaranteed); every pair is
 * pushed into `raw` regardless of whether the key is recognized (known
 * pitfall #4 in PLAN.md — no fixed-index access, no dropping unknown keys).
 */
export function toDirtEventFields(message: OscMessage): DirtEventFields {
  const raw: Record<string, number | string> = {};
  for (let i = 0; i + 1 < message.args.length; i += 2) {
    const keyArg = message.args[i];
    const valueArg = message.args[i + 1];
    if (keyArg.type !== "s") {
      throw new Error(`expected string key at arg index ${i}, got OSC type "${keyArg.type}"`);
    }
    raw[keyArg.value] = argToRawValue(valueArg);
  }

  const n = typeof raw.n === "number" ? raw.n : undefined;
  const note = typeof raw.note === "number" ? raw.note : undefined;

  return {
    orbit: asNumber(raw.orbit, 0),
    s: typeof raw.s === "string" ? raw.s : "",
    ...(n !== undefined ? { n } : {}),
    ...(note !== undefined ? { note } : {}),
    gain: asNumber(raw.gain, DEFAULT_GAIN),
    pan: asNumber(raw.pan, DEFAULT_PAN),
    speed: asNumber(raw.speed, DEFAULT_SPEED),
    cps: asNumber(raw.cps, 0),
    cycle: asNumber(raw.cycle, 0),
    delta: asNumber(raw.delta, 0),
    lag: asNumber(raw.lag, 0),
    raw,
  };
}
