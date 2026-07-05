/**
 * Hot-swappable mapping slot. main.ts imports this module's `mapping`
 * object once and wires it into engine's onEvent/onTick callbacks; the
 * object identity never changes, only which underlying Mapping it
 * delegates to. That's what lets mappings/default.ts (and future
 * mappings/*.ts) be replaced via HMR without main.ts re-wiring anything
 * (PLAN.md: "mapping/index.ts で import.meta.hot.accept(newMod =>
 * engine.setMapping(newMod.default))" — implemented here as delegation
 * instead of an engine method, since engine.ts must not import mapping/ at
 * all, not even indirectly through a setter's type).
 */
import defaultMapping from "./mappings/default";
import type { DirtEvent } from "../osc/dirt-event";
import type { Mapping, ParamCtl } from "./types";

let active: Mapping = defaultMapping;

export const mapping: Mapping = {
  id: "mapping-slot",
  onEvent(event: DirtEvent, p: ParamCtl): void {
    active.onEvent(event, p);
  },
  update(dt: number, p: ParamCtl): void {
    active.update?.(dt, p);
  },
};

if (import.meta.hot) {
  import.meta.hot.accept("./mappings/default", (newModule) => {
    if (newModule) active = (newModule as unknown as { default: Mapping }).default;
  });
}
