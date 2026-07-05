/**
 * Synthesizes `/vj/play` OSC packets for a Scenario (pattern.ts), firing
 * each one ~200ms (+/- jitter) before its computed play time — mirroring
 * SuperDirt's real scheduling lookahead (PROTOCOL.md section 3) so the
 * rest of the pipeline (decode -> DirtEvent -> scheduler) never needs to
 * know it isn't talking to a real Tidal session. This is PLAN.md's "Mock
 * data design" section made concrete.
 *
 * Deliberately depends on nothing in core/ (not even Clock's type) — the
 * `now`/`random` functions below are structurally identical to
 * `core/clock.ts`'s `Clock` but declared locally so source/ stays
 * independent of core/ (mirrors the "mapping -> core (types only)" only
 * dependency rule the architecture applies elsewhere; here it's just kept
 * to zero).
 */
import type { EventSource } from "../types";
import { encodeKvMessage, type KvValue } from "../../osc/encode";
import { hitsForCycle, type Scenario } from "./pattern";

export interface MockSourceOptions {
  /**
   * Seconds of lookahead before the actual play time that packets are
   * sent, mirroring SuperDirt's own scheduling lookahead (PROTOCOL.md
   * section 3: "ahead of the actual audio trigger by roughly 0.1-0.3s").
   */
  lookaheadSec?: number;
  /** +/- jitter applied to lookaheadSec per event, so sends aren't perfectly uniform. */
  jitterSec?: number;
  /** How far ahead (seconds of scenario time) to keep events scheduled via setTimeout at any moment. */
  scheduleHorizonSec?: number;
  /** How often to top up the schedule horizon. */
  topUpIntervalMs?: number;
  /** Clock in seconds, matching performance.now()/1000 semantics. Overridable for tests. */
  now?: () => number;
  /** RNG in [0,1). Overridable for deterministic tests. */
  random?: () => number;
}

type ResolvedMockSourceOptions = Required<MockSourceOptions>;

const DEFAULTS: ResolvedMockSourceOptions = {
  lookaheadSec: 0.2,
  jitterSec: 0.005,
  scheduleHorizonSec: 4,
  topUpIntervalMs: 500,
  now: () => performance.now() / 1000,
  random: Math.random,
};

export class MockSource implements EventSource {
  private readonly scenario: Scenario;
  private readonly opts: ResolvedMockSourceOptions;
  private readonly callbacks: Array<(data: Uint8Array, receivedAt: number) => void> = [];
  private readonly pendingTimers = new Set<ReturnType<typeof setTimeout>>();
  private topUpTimer: ReturnType<typeof setInterval> | undefined;
  private running = false;
  private startClockSec = 0;
  private nextCycleToSchedule = 0;

  constructor(scenario: Scenario, options: MockSourceOptions = {}) {
    this.scenario = scenario;
    this.opts = { ...DEFAULTS, ...options };
  }

  onPacket(cb: (data: Uint8Array, receivedAt: number) => void): void {
    this.callbacks.push(cb);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    // Cycle 0 begins one lookahead into the future rather than at `now`, so
    // the very first hit (cycle 0, pos 0) sends essentially immediately
    // with a correct, positive lag — instead of firing "late" with a
    // negative lag as a startup artifact.
    this.startClockSec = this.opts.now() + this.opts.lookaheadSec;
    this.nextCycleToSchedule = 0;
    this.scheduleAhead();
    this.topUpTimer = setInterval(() => this.scheduleAhead(), this.opts.topUpIntervalMs);
  }

  stop(): void {
    this.running = false;
    for (const timer of this.pendingTimers) clearTimeout(timer);
    this.pendingTimers.clear();
    if (this.topUpTimer !== undefined) clearInterval(this.topUpTimer);
    this.topUpTimer = undefined;
  }

  private scheduleAhead(): void {
    const cycleDurSec = 1 / this.scenario.cps;
    const horizon = this.opts.now() + this.opts.scheduleHorizonSec;
    while (this.startClockSec + this.nextCycleToSchedule * cycleDurSec < horizon) {
      this.scheduleCycle(this.nextCycleToSchedule, cycleDurSec);
      this.nextCycleToSchedule++;
    }
  }

  private scheduleCycle(cycleIndex: number, cycleDurSec: number): void {
    const cycleStartSec = this.startClockSec + cycleIndex * cycleDurSec;
    for (const pattern of this.scenario.patterns) {
      const delta = cycleDurSec / pattern.stepsPerCycle;
      for (const hit of hitsForCycle(pattern, cycleIndex)) {
        const playAt = cycleStartSec + hit.pos * cycleDurSec;
        const cycle = cycleIndex + hit.pos;
        this.scheduleHit(playAt, cycle, delta, pattern.orbit, pattern.s, hit.extra);
      }
    }
  }

  private scheduleHit(
    playAt: number,
    cycle: number,
    delta: number,
    orbit: number,
    s: string,
    extra: Record<string, KvValue> | undefined,
  ): void {
    const jitter = (this.opts.random() * 2 - 1) * this.opts.jitterSec;
    const sendAtSec = playAt - this.opts.lookaheadSec + jitter;
    const delayMs = Math.max(0, (sendAtSec - this.opts.now()) * 1000);

    const timer = setTimeout(() => {
      this.pendingTimers.delete(timer);
      if (!this.running) return;
      this.emit(playAt, cycle, delta, orbit, s, extra);
    }, delayMs);
    this.pendingTimers.add(timer);
  }

  private emit(
    playAt: number,
    cycle: number,
    delta: number,
    orbit: number,
    s: string,
    extra: Record<string, KvValue> | undefined,
  ): void {
    const receivedAt = this.opts.now();
    // Recompute lag from the actual fire time rather than the nominal
    // lookaheadSec: setTimeout is only advisory-precise, and playAt must
    // stay correct regardless of timer jitter (playAt = receivedAt + lag,
    // PROTOCOL.md section 3).
    const lag = playAt - receivedAt;

    const pairs: Array<[string, KvValue]> = [
      ["orbit", { kind: "i", value: orbit }],
      ["s", { kind: "s", value: s }],
      ["cps", { kind: "f", value: this.scenario.cps }],
      ["cycle", { kind: "f", value: cycle }],
      ["delta", { kind: "f", value: delta }],
      ["lag", { kind: "f", value: lag }],
    ];
    if (extra) {
      for (const [key, value] of Object.entries(extra)) pairs.push([key, value]);
    }

    const bytes = encodeKvMessage("/vj/play", pairs);
    for (const cb of this.callbacks) cb(bytes, receivedAt);
  }
}
