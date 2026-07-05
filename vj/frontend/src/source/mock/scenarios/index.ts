import { basicBeatScenario } from "./basic-beat";
import { melodicScenario } from "./melodic";
import type { Scenario } from "../pattern";

/**
 * Scenario registry, keyed by id. basic-beat and melodic are implemented
 * this milestone (Scenes+Post needs both to exercise the scene's full
 * param set); buildup/chaos/silence (PLAN.md) get added here without
 * touching mock-source.ts or main.ts's lookup logic.
 */
export const scenarios: Record<string, Scenario> = {
  "basic-beat": basicBeatScenario,
  melodic: melodicScenario,
};
