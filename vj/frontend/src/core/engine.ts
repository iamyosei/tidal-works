/**
 * Wiring skeleton: source -> decode -> normalize (DirtEvent) -> scheduler.
 * Owns nothing UI/GL-related; main.ts drives `tick()` once per rAF frame
 * and hands drained events to whatever sink it's wired up with (the HUD in
 * this milestone, mapping/ once M3 lands — see PLAN.md's "mapping layer"
 * section for why that hookup deliberately isn't here yet: mapping/ must
 * never be statically imported from core/).
 *
 * engine.ts itself takes no clock dependency: main.ts owns the rAF loop
 * (per the architecture note in PLAN.md — "main.ts is wiring-only... owns
 * the rAF loop"), so `now` is threaded in per-tick rather than pulled from
 * a clock this module holds.
 */
import { decodeOscPacket, isOscBundle, type OscMessage, type OscPacket } from "../osc/decode";
import { toDirtEventFields, type DirtEvent } from "../osc/dirt-event";
import { createScheduler, type Scheduler } from "./scheduler";
import type { EventSource } from "../source/types";

const VJ_PLAY_ADDRESS = "/vj/play";

export interface EngineOptions {
  source: EventSource;
  /**
   * Called for every DirtEvent as it becomes due (`playAt <= now`), in
   * `tick()`. Must be O(1) / allocation-free once this is on a hot path
   * (PLAN.md pitfall #5) — today's only sink is ui/hud.ts, which is not yet
   * held to that bar since it's diagnostics-only, but future mapping/
   * wiring will replace/augment this.
   */
  onEvent: (event: DirtEvent) => void;
  /**
   * Called once per `tick()`, before draining due events, with the elapsed
   * seconds since the previous `tick()` call (0 on the first call). Wires
   * core/params.ts's per-frame envelope decay (impulse/gate/smooth) and any
   * mapping.update hook without engine.ts statically importing either —
   * main.ts (the only layer allowed to import both core/ and mapping/)
   * supplies the combined callback. Optional so engine.ts stays usable
   * without a params/mapping layer (e.g. in engine.test.ts).
   */
  onTick?: (dt: number) => void;
}

export interface Engine {
  start(): void;
  stop(): void;
  /** Advances `onTick` by the elapsed time since the previous call, then drains all events due by `now` (performance.now()/1000 timeline). Call once per rAF frame. */
  tick(now: number): void;
  readonly scheduler: Scheduler;
}

export function createEngine(opts: EngineOptions): Engine {
  const scheduler = createScheduler();
  let lastTickAt: number | null = null;

  function handleMessage(message: OscMessage, receivedAt: number): void {
    // /vj/rms and any other future address land in a later milestone; only
    // /vj/play carries DirtEvents the scheduler understands.
    if (message.address !== VJ_PLAY_ADDRESS) return;

    const { lag, ...fields } = toDirtEventFields(message);
    const event: DirtEvent = { ...fields, playAt: receivedAt + lag };
    scheduler.push(event);
  }

  function handlePacket(packet: OscPacket, receivedAt: number): void {
    if (isOscBundle(packet)) {
      for (const element of packet.elements) handlePacket(element, receivedAt);
      return;
    }
    handleMessage(packet, receivedAt);
  }

  function onPacket(data: Uint8Array, receivedAt: number): void {
    let packet: OscPacket;
    try {
      packet = decodeOscPacket(data);
    } catch (err) {
      console.error("[engine] failed to decode OSC packet", err);
      return;
    }
    handlePacket(packet, receivedAt);
  }

  return {
    start() {
      opts.source.onPacket(onPacket);
      opts.source.start();
    },
    stop() {
      opts.source.stop();
    },
    tick(now: number) {
      const dt = lastTickAt === null ? 0 : Math.max(0, now - lastTickAt);
      lastTickAt = now;
      opts.onTick?.(dt);
      scheduler.drain(now, opts.onEvent);
    },
    scheduler,
  };
}
