import type { Scenario } from "../pattern";

/**
 * basic-beat: orbit0 = bd four-on-the-floor, orbit1 = hat eighth notes with
 * gain wobble, orbit2 = sn on beats 2 and 4. Matches PLAN.md's basic-beat
 * scenario definition — the minimum scenario this milestone requires;
 * melodic/buildup/chaos/silence are left for a later milestone.
 */

const HAT_STEPS = 8;

// Deterministic pseudo-random in [0,1), seeded by two integers. Avoids
// pulling in a PRNG dependency and keeps hat gain wobble reproducible
// run-to-run, which makes it easy to eyeball the HUD against expected
// output (same cycle/step always wobbles the same way).
function hash01(a: number, b: number): number {
  const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export const basicBeatScenario: Scenario = {
  id: "basic-beat",
  cps: 0.5, // 2s/cycle, 4 beats/cycle -> a steady, easy-to-eyeball quarter-note grid
  patterns: [
    {
      orbit: 0,
      s: "bd",
      stepsPerCycle: 4,
      hits: [0, 1, 2, 3].map((step) => ({ pos: step / 4 })),
    },
    {
      orbit: 1,
      s: "hat",
      stepsPerCycle: HAT_STEPS,
      hits: (cycleIndex) =>
        Array.from({ length: HAT_STEPS }, (_, step) => {
          const gain = 0.55 + 0.35 * hash01(cycleIndex, step);
          return { pos: step / HAT_STEPS, extra: { gain: { kind: "f" as const, value: gain } } };
        }),
    },
    {
      orbit: 2,
      s: "sn",
      stepsPerCycle: 4,
      // Beats 2 and 4 of a 4-beat cycle -> grid steps 1 and 3 (0-indexed).
      hits: [1, 3].map((step) => ({ pos: step / 4 })),
    },
  ],
};
