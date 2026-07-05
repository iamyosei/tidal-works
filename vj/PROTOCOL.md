# VJ Protocol

Defines the wire protocol and timing contract between TidalCycles/SuperDirt
and the VJ frontend. This document is the source of truth for the
Go bridge (not yet implemented), the SuperCollider side (not yet
implemented), and the frontend's `osc/` and `source/` layers.

## 1. Transport

```
TidalCycles -> SuperDirt (SuperCollider) -> [Go bridge] -> WebSocket -> frontend
                                UDP:57121              ws://localhost:8080/ws
```

- The Go bridge listens for OSC datagrams on **UDP `:57121`** (SuperDirt's
  default OSC send port, matched via SuperDirt's `sendSpec`/`OSCTarget`
  config so it can act as an additional listener alongside or instead of the
  default `57120`/`57121` targets).
- Every UDP datagram received is relayed **verbatim, unmodified, 1:1** as a
  single binary WebSocket frame to every connected client on
  `ws://localhost:8080/ws`.
- No re-framing, re-encoding, batching, or splitting. One datagram in -> one
  binary WS frame out. The frontend's OSC decoder (`osc/decode.ts`) operates
  directly on the raw OSC bytes it receives per WS message, exactly as if it
  had read the UDP payload itself.
- This keeps the bridge a dumb pipe: all OSC semantics live in SuperCollider
  (what to send) and the frontend (how to interpret it), not in the bridge.

## 2. Address space

Two OSC addresses are defined. Both may appear as plain OSC messages or
inside an OSC bundle; the frontend must handle both.

### `/vj/play`

One performance event (a single Dirt-style hit). Argument layout is a flat
**key/value pair sequence**: `key1, val1, key2, val2, ...` — not fixed
positional args. Order is not guaranteed and unknown keys must be tolerated
(carried through into `DirtEvent.raw`).

Always-present keys:

| key      | type  | meaning                                              |
|----------|-------|-------------------------------------------------------|
| `orbit`  | int   | orbit number, primary routing key                     |
| `s`      | string| sample/synth name, secondary routing key               |
| `cps`    | float | cycles per second at send time                         |
| `cycle`  | float | current cycle position                                 |
| `delta`  | float | event duration in seconds (pattern step length)        |
| `lag`    | float | seconds from *send time* until the event should *play* |

Frequent optional keys (pass-through, no special handling required):
`n`, `gain`, `pan`, `speed`, `note`, `shape`, `room`, `size`, `cut`,
`crush`, `coarse`, `vowel`, `sustain`.

Type tags for numeric values may arrive as OSC `i` (int32) or `f`/`d`
(float) inconsistently for the same key across events — the decoder must
normalize both to JS `number` and never branch on the wire type.

### `/vj/rms`

Per-orbit audio level (RMS), sent continuously (independent of note
triggers) so the frontend can drive ambient/idle visuals even during
silence. Proposed argument layout (also kv-pairs, for consistency):

| key      | type  | meaning                    |
|----------|-------|-----------------------------|
| `orbit`  | int   | orbit number                |
| `rms`    | float | current RMS level, ~0..1    |

Exact SC-side emission rate is not fixed yet (candidate: 20-30Hz per
orbit); the frontend should treat it as a smoothed continuous signal, not a
discrete event, regardless of rate.

## 3. Timing contract

Tidal/SuperDirt send `/vj/play` **ahead of** the actual audio trigger by
roughly 0.1-0.3s (SuperDirt's scheduling lookahead). The message always
carries `lag`: the number of seconds, measured from send time, until the
event should actually play.

The frontend does **not** attempt clock sync with SuperCollider (no NTP-style
absolute-time alignment, no attempt to match SC's logical clock). Instead:

```
playAt = receivedAt + lag
```

where `receivedAt` is `performance.now()/1000` at the moment the WS message
is handled, and `playAt` is on that same `performance.now()/1000` timeline.
This is the **only** clock the frontend runs on. A scheduler drains all
events with `playAt <= now` on every `requestAnimationFrame` tick (a cheap
insertion-sorted queue is sufficient at expected event rates).

Consequences / constraints this places on other components:

- The Go bridge must not add material buffering delay (it's a relay, not a
  queue) — added latency directly desyncs `playAt`.
- SuperCollider must populate `lag` accurately (i.e. it should reflect
  SuperDirt's actual scheduled lookahead for that event, not a constant).
- Clients do not need synchronized wall clocks with the server; only the
  relative `lag` value matters.

## 4. Go bridge (future implementation notes)

Not implemented in this phase; captured here so the frontend's assumptions
stay honest and so the future implementer has the intended shape:

- Library: `gorilla/websocket`.
- One UDP listener socket on `:57121`, fanning out to N connected WS
  clients.
- Each client gets its own **buffered channel** for outbound frames; the
  UDP-read goroutine pushes into every client's channel, it does not write
  to sockets directly (avoids one slow client blocking the relay).
- If a client's buffered channel is full (client too slow / stalled
  connection), **drop the oldest** queued frame to make room for the new
  one, rather than blocking or dropping the newest. Recency matters more
  than completeness for a realtime visual feed.
- No protocol translation, no OSC parsing on the Go side — it forwards raw
  bytes only.

## 5. SuperCollider side (future implementation notes)

Not implemented in this phase:

- Hook into SuperDirt's per-event dispatch (`~dirt.orbits[i].receiveActionSet` /
  the analogous `receiveAction` mechanism.
  on each Dirt event) to also emit `/vj/play` with the kv-pairs described
  above, computing `lag` from the event's scheduled play time minus current
  send time.
- Use SuperDirt's `startSendRMS` (per-orbit RMS analysis/broadcast) as the
  source for `/vj/rms`, re-addressed/re-shaped to match the schema above if
  its native output differs.
- Both messages are sent as plain OSC (or bundled together if they fire in
  the same scheduling tick) to the Go bridge's UDP port.

## 6. Frontend source switching

The frontend selects its `EventSource` implementation at load time via a URL
query parameter:

```
?source=mock   (default if omitted)
?source=ws
```

- `mock`: `source/mock/*` synthesizes OSC-encoded packets in-process
  (see mock scenario definitions) without any network dependency. This is
  the default so `npm run dev` works with no backend running.
- `ws`: `source/websocket.ts` (not yet implemented) connects to
  `ws://localhost:8080/ws` and forwards received binary frames unmodified
  into the same `EventSource.onPacket` contract the mock source uses —
  the rest of the pipeline (decode -> DirtEvent -> mapping -> scene) is
  identical regardless of which source is active.
