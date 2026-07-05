import type { Scenario } from "../pattern";
import type { KvValue } from "../../../osc/encode";

/**
 * melodic: orbit3 carries a note/n-bearing synth line with per-step speed
 * and vowel (formant) variation (PLAN.md's "melodic" scenario: "orbit3に
 * note/n付きシンセ、speed・vowel変化"). Deliberately has no percussion orbits
 * of its own — basic-beat (?scenario=basic-beat) already covers kick/hat/
 * snare, so this scenario's job is exercising the mapping/scene's melodic
 * path (mapping/mappings/default.ts's "synth"/"pitch" params) in isolation.
 */

// A short rising-then-falling MIDI note sequence so the melody has an
// audible/visual shape rather than being uniformly random — easy to
// eyeball against the HUD's "pitch" param and the scene's hue sweep.
const NOTE_SEQUENCE = [60, 63, 65, 67, 70, 67, 65, 63];
const VOWELS = ["a", "e", "i", "o", "u"] as const;
const STEPS_PER_CYCLE = NOTE_SEQUENCE.length;

export const melodicScenario: Scenario = {
  id: "melodic",
  cps: 0.35, // slower than basic-beat's 0.5 -> notes have room to breathe
  patterns: [
    {
      orbit: 3,
      s: "supersaw",
      stepsPerCycle: STEPS_PER_CYCLE,
      hits: (cycleIndex) =>
        NOTE_SEQUENCE.map((note, step) => {
          const speed = 0.85 + 0.3 * Math.sin((cycleIndex + step / STEPS_PER_CYCLE) * 1.7);
          const vowel = VOWELS[(cycleIndex + step) % VOWELS.length];
          const extra: Record<string, KvValue> = {
            note: { kind: "i", value: note },
            speed: { kind: "f", value: speed },
            vowel: { kind: "s", value: vowel },
          };
          return { pos: step / STEPS_PER_CYCLE, extra };
        }),
    },
  ],
};
