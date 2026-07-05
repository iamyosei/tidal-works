/**
 * Lag-based event scheduler (PROTOCOL.md section 3 / PLAN.md's timing
 * contract): holds DirtEvents keyed on `playAt` and drains everything due
 * (`playAt <= now`) once per rAF frame, in ascending `playAt` order.
 *
 * A plain ascending array with insertion-sort-on-push is deliberately used
 * instead of a heap: PLAN.md calls this out explicitly ("挿入ソート程度で十分"
 * — insertion-sort-level performance is sufficient at expected event
 * rates), and events arrive close to time-ordered in practice (SuperDirt
 * sends each event ~lag seconds before it plays, so pushes are almost
 * always at or near the tail), which keeps the backward scan in `push`
 * effectively O(1) amortized.
 */
import type { DirtEvent } from "../osc/dirt-event";

export interface Scheduler {
  /** Inserts an event, keeping the internal queue sorted by ascending `playAt`. */
  push(event: DirtEvent): void;
  /**
   * Invokes `cb` once for every queued event with `playAt <= now`, in
   * ascending `playAt` order, removing them from the queue. Events with
   * `playAt > now` are left queued for a future call.
   */
  drain(now: number, cb: (event: DirtEvent) => void): void;
  /** Number of events currently queued (not yet due). */
  readonly pending: number;
}

export function createScheduler(): Scheduler {
  const queue: DirtEvent[] = [];

  function push(event: DirtEvent): void {
    let i = queue.length;
    while (i > 0 && queue[i - 1].playAt > event.playAt) i--;
    queue.splice(i, 0, event);
  }

  function drain(now: number, cb: (event: DirtEvent) => void): void {
    let dueCount = 0;
    while (dueCount < queue.length && queue[dueCount].playAt <= now) dueCount++;
    if (dueCount === 0) return;
    const due = queue.splice(0, dueCount);
    for (const event of due) cb(event);
  }

  return {
    push,
    drain,
    get pending() {
      return queue.length;
    },
  };
}
