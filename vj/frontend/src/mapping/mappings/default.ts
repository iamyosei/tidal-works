/**
 * Default mapping: routes DirtEvents to VisualParams. Per PLAN.md, orbit
 * number is the primary routing key (SuperDirt/Tidal convention: orbit 0 is
 * conventionally the kick/bass orbit, orbit 1 hats, orbit 2 snare/clap —
 * matches the basic-beat mock scenario), with `s` as a secondary key inside
 * each orbit branch to pick the right flavor of hit (and to fall back
 * sanely when a project's orbit convention differs).
 *
 * This file is a hot-reload target (PLAN.md: "mapping/ ... だけをHMR境界内に
 *置く") — it must stay side-effect-free at module scope beyond the plain
 * object literal below, and onEvent must stay O(1)/allocation-free
 * (PLAN.md pitfall #5): no new objects, arrays, or console.log per event.
 */
import type { DirtEvent } from "../../osc/dirt-event";
import type { Mapping, ParamCtl } from "../types";

// Envelope shapes are deliberately varied across orbits so the HUD makes
// the different ParamCtl primitives visually distinguishable:
//   kick  -> impulse (spike + exponential decay)
//   hat   -> impulse (fast decay, cheap eighth-note flicker)
//   snare -> gate    (held on for a beat, then a hard cutoff)
//   synth -> impulse (orbit3/melodic, PLAN.md's melodic scenario), plus a
//            smoothed "pitch" (0..1, from note/n) so scenes/ can drive hue
//            or spin speed off the melody instead of just flashing on hit
const KICK_DECAY_SEC = 0.18;
const HAT_DECAY_SEC = 0.06;
const SNARE_HOLD_SEC = 0.12;
const SYNTH_DECAY_SEC = 0.25;
const PITCH_SMOOTH_TAU_SEC = 0.12;
const GENERIC_DECAY_SEC = 0.15;
const PAN_SMOOTH_TAU_SEC = 0.15;

// note/n values PLAN.md's melodic scenario is expected to range over,
// normalizing to pitch's [0,1] uniform range. Deliberately generous (a
// couple octaves either side of middle C) rather than tightly fit to any
// one scenario's actual note range, so pitch doesn't clip if a future
// scenario goes higher/lower.
const PITCH_NOTE_MIN = 36;
const PITCH_NOTE_MAX = 84;

function normalizedPitch(event: DirtEvent): number {
  const raw = event.note ?? event.n ?? (PITCH_NOTE_MIN + PITCH_NOTE_MAX) / 2;
  const span = PITCH_NOTE_MAX - PITCH_NOTE_MIN;
  return Math.min(1, Math.max(0, (raw - PITCH_NOTE_MIN) / span));
}

function orbit0Kick(event: DirtEvent, p: ParamCtl): void {
  switch (event.s) {
    case "bd":
    case "kick":
      p.impulse("kick", event.gain, KICK_DECAY_SEC);
      break;
    default:
      // Unexpected sample on the kick orbit: still flash "kick", just
      // dimmer, rather than silently dropping the event.
      p.impulse("kick", event.gain * 0.6, GENERIC_DECAY_SEC);
  }
}

function orbit1Hat(event: DirtEvent, p: ParamCtl): void {
  switch (event.s) {
    case "hat":
    case "hh":
    case "oh":
      p.impulse("hat", event.gain, HAT_DECAY_SEC);
      break;
    default:
      p.impulse("hat", event.gain * 0.6, GENERIC_DECAY_SEC);
  }
}

function orbit2Snare(event: DirtEvent, p: ParamCtl): void {
  switch (event.s) {
    case "sn":
    case "snare":
    case "cp":
      p.gate("snare", event.gain, SNARE_HOLD_SEC);
      break;
    default:
      p.impulse("snare", event.gain * 0.6, GENERIC_DECAY_SEC);
  }
}

// orbit3: PLAN.md's melodic scenario (note/n-bearing synth, speed/vowel
// variation). Every hit flashes "synth" like the percussive orbits, plus
// smooths "pitch" toward the hit's normalized note/n so scenes/ has a
// continuous melodic signal to drive hue/spin/etc from, not just a flash.
function orbit3Melodic(event: DirtEvent, p: ParamCtl): void {
  p.impulse("synth", event.gain, SYNTH_DECAY_SEC);
  p.smooth("pitch", normalizedPitch(event), PITCH_SMOOTH_TAU_SEC);
}

// Any orbit without a dedicated handler still gets a visible, uniquely
// named param instead of being dropped silently (PLAN.md pitfall #4 spirit:
// tolerate unknown routing the same way unknown kv keys are tolerated).
function fallbackOrbit(event: DirtEvent, p: ParamCtl): void {
  p.impulse(`orbit${event.orbit}`, event.gain, GENERIC_DECAY_SEC);
}

const ORBIT_HANDLERS: Record<number, (event: DirtEvent, p: ParamCtl) => void> = {
  0: orbit0Kick,
  1: orbit1Hat,
  2: orbit2Snare,
  3: orbit3Melodic,
};

export const defaultMapping: Mapping = {
  id: "default",
  onEvent(event, p) {
    const handler = ORBIT_HANDLERS[event.orbit] ?? fallbackOrbit;
    handler(event, p);

    // Exercises the remaining two ParamCtl primitives on every event,
    // independent of orbit, so all 5 primitives have a live consumer:
    p.smooth("pan", event.pan, PAN_SMOOTH_TAU_SEC); // continuous follow, never jumps
    p.set("cps", event.cps); // latest tempo, no decay
    p.count("hits"); // running total of dispatched events
  },
};

export default defaultMapping;
