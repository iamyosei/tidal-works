import { describe, expect, it } from "vitest";
import { createHud } from "./hud";

// Minimal smoke test: mostly here to prove the vitest harness itself is
// wired up correctly for this project (config, tsconfig, module resolution).
describe("createHud", () => {
  it("writes a smoothed FPS string to the element after enough elapsed time", () => {
    const el = { textContent: "" } as unknown as HTMLElement;
    const hud = createHud(el);

    // Each tick is a 16.6ms frame (~60fps); feed enough to cross the
    // internal 250ms update interval at least once.
    for (let i = 0; i < 20; i++) {
      hud.tick(16.6);
    }

    expect(el.textContent).toMatch(/^FPS: \d+\.\d$/);
  });
});
