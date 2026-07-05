import "./style.css";
import { createGfxContext } from "./gfx/context";
import { createSceneManager } from "./gfx/scene-manager";
import { createHud } from "./ui/hud";
import { createEngine } from "./core/engine";
import { createVisualParams } from "./core/params";
import { mapping } from "./mapping";
import { sceneSlot } from "./scenes";
import { MockSource } from "./source/mock/mock-source";
import { scenarios } from "./source/mock/scenarios";
import type { EventSource } from "./source/types";

// main.ts is wiring-only: it owns the rAF loop and connects gfx/ + ui/ +
// core/ + source/ + mapping/ + scenes/; nothing state-carrying should live
// in this file.
//
// core/ must never statically import mapping/ or scenes/ (PLAN.md: HMR
// boundary), so this file is the only place that holds a VisualParams
// instance alongside the mapping/ and scenes/ slots, and it's the one that
// wires scheduler-drained events through mapping.onEvent into params,
// per-frame decay through params.update + mapping.update, and (new this
// milestone) per-frame VisualParams snapshots into the active scene via
// gfx/scene-manager.ts.

const canvas = document.querySelector<HTMLCanvasElement>("#gl");
const hudEl = document.querySelector<HTMLDivElement>("#hud");
if (!canvas || !hudEl) {
  throw new Error("expected #gl canvas and #hud element in index.html");
}

const gfx = createGfxContext(canvas);
const hud = createHud(hudEl);

// Source selection per PROTOCOL.md section 6: ?source=mock (default) or
// ?source=ws. Only mock is implemented this milestone — source/websocket.ts
// lands once the Go bridge exists.
const DEFAULT_SCENARIO_ID = "basic-beat";

function currentScenarioId(): string {
  return new URLSearchParams(window.location.search).get("scenario") ?? DEFAULT_SCENARIO_ID;
}

function createSourceFromUrl(): EventSource {
  const sourceParam = new URLSearchParams(window.location.search).get("source") ?? "mock";
  if (sourceParam === "ws") {
    console.warn("[main] ?source=ws requested but source/websocket.ts isn't implemented yet; falling back to mock");
  }
  const scenarioId = currentScenarioId();
  const scenario = scenarios[scenarioId];
  if (!scenario) {
    throw new Error(`unknown ?scenario=${scenarioId}; known scenarios: ${Object.keys(scenarios).join(", ")}`);
  }
  return new MockSource(scenario);
}

// Nice-to-have per this milestone's completion notes: cycle ?scenario=...
// with a keypress instead of hand-editing the URL. Reloads the page (the
// simplest correct way to swap MockSource scenarios, which schedule ahead
// via setTimeout and aren't designed to be torn down mid-run) rather than
// trying to hot-swap the running scenario in place.
function cycleScenario(): void {
  const ids = Object.keys(scenarios);
  const url = new URL(window.location.href);
  const index = ids.indexOf(currentScenarioId());
  url.searchParams.set("scenario", ids[(index + 1) % ids.length]);
  window.location.href = url.toString();
}

window.addEventListener("keydown", (event) => {
  if (event.key.toLowerCase() === "s") cycleScenario();
});

const params = createVisualParams();

const engine = createEngine({
  source: createSourceFromUrl(),
  onEvent: (event) => {
    hud.pushEvent(event); // diagnostics: lane flash + scrolling log
    mapping.onEvent(event, params); // real pipeline: DirtEvent -> VisualParams
  },
  // Advances every envelope (impulse decay / gate hold / smooth follow) by
  // dt before this frame's due events are drained, then gives the active
  // mapping a chance to run any continuous (non-event-triggered) logic.
  onTick: (dt) => {
    params.update(dt);
    mapping.update?.(dt, params);
  },
});
engine.start();

// gfx/scene-manager.ts owns the FBO chain (scene target + feedback
// ping-pong) and the post (feedback + RGB shift) pass; sceneSlot (scenes/
// index.ts) is the hot-swappable Scene it's handed each frame, exactly the
// same "concrete instance lives in main.ts, consumer only sees the type"
// relationship mapping/index.ts has with core/engine.ts's onEvent/onTick.
const sceneManager = createSceneManager(gfx.regl, gfx.canvas.width, gfx.canvas.height);
sceneSlot.init(gfx.regl);

// Reused across frames and only reallocated when the active scene's
// paramNames length changes (i.e. right after a scenes/ hot-swap) — avoids
// a per-frame allocation on what is otherwise a fixed-shape rAF hot path.
let sceneParamsBuffer = new Float32Array(sceneSlot.paramNames.length);
function readSceneParams(): Float32Array {
  const names = sceneSlot.paramNames;
  if (sceneParamsBuffer.length !== names.length) sceneParamsBuffer = new Float32Array(names.length);
  for (let i = 0; i < names.length; i++) sceneParamsBuffer[i] = params.get(names[i]);
  return sceneParamsBuffer;
}

const startTime = performance.now();
let lastFrameTime = startTime;
let lastCanvasWidth = gfx.canvas.width;
let lastCanvasHeight = gfx.canvas.height;

function frame(now: number): void {
  const dtMs = now - lastFrameTime;
  lastFrameTime = now;

  // Picks up any canvas size change gfx.resize() applied (e.g. from the
  // window "resize" listener) before we issue GL calls this frame.
  gfx.regl.poll();
  if (gfx.canvas.width !== lastCanvasWidth || gfx.canvas.height !== lastCanvasHeight) {
    lastCanvasWidth = gfx.canvas.width;
    lastCanvasHeight = gfx.canvas.height;
    sceneManager.resize(gfx.canvas.width, gfx.canvas.height);
  }

  // Same performance.now()/1000 timeline MockSource/engine use for
  // playAt/receivedAt (PROTOCOL.md section 3) — `now` here is already a
  // performance.now()-style DOMHighResTimeStamp from requestAnimationFrame.
  engine.tick(now / 1000);

  const t = (now - startTime) / 1000;
  sceneManager.render(sceneSlot, { time: t, params: readSceneParams() });

  hud.setParams(params.entries());
  hud.tick(dtMs);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
