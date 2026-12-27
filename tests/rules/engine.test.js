// The page's side of Python, with a stand-in for the worker Python runs in:
// a test says what comes back from it, and when.

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

let workers = [];
globalThis.self = globalThis;
globalThis.crossOriginIsolated = true;
Object.defineProperty(globalThis.navigator, "onLine", { value: true });
globalThis.Worker = class {
  constructor() { this.sent = []; workers.push(this); }
  postMessage(message) { this.sent.push(message); }
  terminate() { this.over = true; }
  says(data) { this.onmessage({ data }); }
  get ran() { return this.sent.filter((m) => m.type === "run"); }
};
const { Engine } = await import("../../app/engine.js");

const soon = () => new Promise((done) => setImmediate(done));
const cell = (code = "1") => ({ kind: "python", code, number: 1 });

// A cell run, with what it was told and how it ended.
function run(engine, code) {
  const it = { told: [], end: null };
  engine.run(cell(code), { onOutput: (o) => it.told.push(o) }).then((end) => { it.end = end; });
  return it;
}

let engine;
let status;
beforeEach(() => {
  workers = [];
  engine = new Engine({ onStatus: (text) => { status = text; } });
});

test("a cell run before Python is ready runs once it is", async () => {
  const first = run(engine, "1 + 1");
  await soon();
  assert.equal(workers[0].ran.length, 0);
  workers[0].says({ type: "ready" });
  await soon();
  assert.equal(workers[0].ran[0].code, "1 + 1");
  workers[0].says({ type: "done", id: workers[0].ran[0].id, ok: true, ms: 3, oldModules: [] });
  await soon();
  assert.deepEqual(first.end, { ok: true, ms: 3, steps: null, oldModules: [], wrote: [] });
});

test("Stop, pressed while a cell waits for Python, takes the run back, and its code never runs", async () => {
  const first = run(engine);
  engine.stop();
  workers[0].says({ type: "ready" });
  await soon();
  assert.equal(first.end.neverRan, true);
  assert.deepEqual(first.told, []);
  assert.equal(workers[0].ran.length, 0);
  run(engine, "2");
  await soon();
  assert.equal(workers[0].ran[0].code, "2");
});

test("Restart ends the cell that is running, and one still waiting for Python", async () => {
  const waiting = run(engine);
  engine.restart();
  await soon();
  assert.equal(waiting.end.neverRan, true);
  workers[1].says({ type: "ready" });
  const running = run(engine);
  await soon();
  engine.restart();
  await soon();
  assert.equal(running.end.restarted, true);
  assert.deepEqual(workers.map((w) => !!w.over), [true, true, false]);
});

test("Python that can't start says why, and the next Run tries again", async () => {
  const first = run(engine);
  await soon();
  workers[0].says({ type: "fatal", text: "pyodide.js failed to load" });
  await soon();
  assert.equal(first.end.neverRan, true);
  assert.match(first.end.why, /could not start.*Run.*cdn\.jsdelivr\.net/);
  assert.equal(status, "Python could not start");
  const second = run(engine);
  await soon();
  workers[1].says({ type: "ready" });
  await soon();
  assert.equal(workers[1].ran.length, 1);
  assert.equal(second.end, null);
});

test("Python that dies as a cell runs says so there, and the next Run starts another", async () => {
  const first = run(engine);
  workers[0].says({ type: "ready" });
  await soon();
  workers[0].onerror({ message: "out of memory" });
  await soon();
  assert.equal(first.end.restarted, true);
  assert.match(first.told[0].text, /stopped.*names.*gone/);
  assert.equal(workers.length, 1);
  run(engine);
  assert.equal(workers.length, 2);
});

test("where the page can't interrupt Python, Stop starts it again and says what is lost", async () => {
  engine.isolated = false;
  const first = run(engine);
  workers[0].says({ type: "ready" });
  await soon();
  engine.stop();
  await soon();
  assert.match(first.told[0].text, /names your code had made are gone/);
  assert.equal(first.end.restarted, true);
  assert.equal(workers.length, 2);
});

test("a change to My work that a restart overtakes goes to the new Python too", async () => {
  engine.start();
  const steps = [{ op: "mkdir", path: "/work/Week 3" }];
  const changed = engine.change(steps);
  await soon();
  engine.restart();
  await soon();
  const asked = workers[1].sent.find((m) => m.type === "change");
  assert.deepEqual(asked.steps, steps);
  workers[1].says({ type: "reply", ask: asked.ask, value: [] });
  assert.deepEqual(await changed, []);
});

test("names are suggested only once Python has started", async () => {
  await assert.rejects(engine.complete("x", 1, 1));
  assert.equal(workers.length, 0);
});
