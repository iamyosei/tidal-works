/**
 * Wire-agnostic event source contract. Both MockSource (source/mock/, this
 * milestone) and the future WebSocket source (source/websocket.ts, per
 * PROTOCOL.md section 6, not yet implemented) implement this: callers
 * (core/engine.ts) only ever see raw OSC bytes plus a receive timestamp,
 * never anything source-specific. This keeps decode/normalize/schedule
 * identical regardless of which source is active.
 */
export interface EventSource {
  start(): void;
  stop(): void;
  /**
   * Registers a callback invoked once per raw OSC packet (one WS binary
   * frame / one UDP datagram, per PROTOCOL.md section 1 — relayed 1:1,
   * decoding is the engine's job, not the source's). `receivedAt` is
   * `performance.now()/1000` at the moment the packet was received (or, for
   * MockSource, synthesized) and is the basis for
   * `playAt = receivedAt + lag` (PROTOCOL.md section 3). May be called
   * multiple times to register more than one listener.
   */
  onPacket(cb: (data: Uint8Array, receivedAt: number) => void): void;
}
