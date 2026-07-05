import { describe, expect, it } from "vitest";
import { createHud } from "./hud";
import type { DirtEvent } from "../osc/dirt-event";

function makeEvent(overrides: Partial<DirtEvent> = {}): DirtEvent {
  return {
    playAt: 1.234,
    orbit: 0,
    s: "bd",
    gain: 1,
    pan: 0.5,
    speed: 1,
    cps: 0.5,
    cycle: 0,
    delta: 0.5,
    raw: {},
    ...overrides,
  };
}

describe("createHud", () => {
  it("writes a smoothed FPS line to the element after enough elapsed time", () => {
    const el = { textContent: "" } as unknown as HTMLElement;
    const hud = createHud(el);

    // Each tick is a 16.6ms frame (~60fps); feed enough to cross the
    // internal 250ms update interval at least once.
    for (let i = 0; i < 20; i++) {
      hud.tick(16.6);
    }

    expect(el.textContent).toMatch(/^FPS: \d+\.\d$/m);
  });

  it("renders a lane and log entry for each pushed event, keyed by orbit", () => {
    const el = { textContent: "" } as unknown as HTMLElement;
    const hud = createHud(el);

    hud.pushEvent(makeEvent({ orbit: 0, s: "bd", playAt: 1.0 }));
    hud.pushEvent(makeEvent({ orbit: 2, s: "sn", playAt: 1.5, gain: 0.8 }));

    for (let i = 0; i < 20; i++) hud.tick(16.6);

    expect(el.textContent).toContain("orbit0 bd");
    expect(el.textContent).toContain("orbit2 sn");
    expect(el.textContent).toMatch(/1\.500\s+orbit2 sn gain=0\.80/);
  });

  it("caps the scrolling event log instead of growing unbounded", () => {
    const el = { textContent: "" } as unknown as HTMLElement;
    const hud = createHud(el);

    for (let i = 0; i < 50; i++) {
      hud.pushEvent(makeEvent({ orbit: 0, s: "bd", playAt: i }));
    }
    for (let i = 0; i < 20; i++) hud.tick(16.6);

    const logLines = (el.textContent ?? "").split("\n").filter((line) => /^\s*\d+\.\d{3}\s+orbit/.test(line));
    expect(logLines.length).toBeLessThanOrEqual(14);
    // Newest event (playAt=49) should be first in the log.
    expect(logLines[0]).toContain("49.000");
  });

  it("renders a params panel from the latest setParams snapshot, sorted by name", () => {
    const el = { textContent: "" } as unknown as HTMLElement;
    const hud = createHud(el);

    hud.setParams([
      ["kick", 0.732],
      ["hat", 0.1],
    ]);
    for (let i = 0; i < 20; i++) hud.tick(16.6);

    const text = el.textContent ?? "";
    expect(text).toContain("hat");
    expect(text).toContain("0.732");
    // "hat" sorts before "kick" regardless of the order passed to setParams.
    expect(text.indexOf("hat")).toBeLessThan(text.indexOf("kick"));
  });

  it("replaces (not merges) the params panel on each setParams call", () => {
    const el = { textContent: "" } as unknown as HTMLElement;
    const hud = createHud(el);

    hud.setParams([["kick", 1]]);
    hud.setParams([["snare", 1]]);
    for (let i = 0; i < 20; i++) hud.tick(16.6);

    const text = el.textContent ?? "";
    expect(text).toContain("snare");
    expect(text).not.toContain("kick");
  });
});
