// The page's side of Python: starts engine/worker.js, sends it cells, and
// passes what comes back to whoever asked.
//
//   const engine = new Engine({ onStatus, files, onChanges });
//   await engine.run({ kind: "python", code, number, own }, { onOutput, onInput });
//   await engine.callWidget(widgetId, values, { onOutput });   // an interact() control changed
//   await engine.runFile({ code, filename }, { onOutput, onInput });   // a .py file, with none of the names there were
//   engine.stop();      // interrupt, or start Python again if it cannot be interrupted
//   engine.tell(event); // a key or a click, for code that has asked to hear of them
//   engine.hurry(true); // the turtle is to walk without waiting between its steps
//   engine.restart();   // forget every name and table; Python that could not start tries again
//   await engine.change(steps);   // the student changed the tree in the column
//
// A run gives { ok, ms, steps, oldModules }. steps is what each of its lines did,
// for app/steps.js to read, or null; oldModules are the files changed since
// Python read them (python/dewcode_modules.py). It says so when it was cut short:
//   restarted   Python was started again under it, or stopped by itself
//   neverRan    it was stopped, or Python could not start, before its turn
//               came. why: what to tell the student, if there is something.
//
// files() gives the student's work for Python to start with (app/work.js
// pythonFiles); it is asked again at every start, so a restart begins from
// what the store holds. onChanges(changes) hears what each cell's code
// changed, before the cell's run is over.

import { PYODIDE_URL, PRELOADED } from "./config.js";

const WORKER_URL = new URL("../engine/worker.js", import.meta.url);
const PYTHON_URLS = ["dewcode_colours.py", "dewcode_window.py", "dewcode_canvas.py", "stdlib/turtle.py", "dewcode_charts.py", "dewcode_widgets.py", "dewcode_modules.py", "dewcode_hints.py", "dewcode_values.py", "dewcode_steps.py", "dewcode_runtime.py"]
  .map((name) => new URL(`../python/${name}`, import.meta.url).href);

// What a student is told when Python could not start.
export const couldNotStart = () => (navigator.onLine
  ? `Python could not start. Press Run to try again. If it keeps happening, your network may be blocking ${new URL(PYODIDE_URL).host}, where Python comes from.`
  : "Your computer is offline, and Python needs the internet to start for the first time. Connect to the internet, then press Run.");

// Memory that the page and the worker both hold, laid out as engine/worker.js
// has it, which says what it is for: numbers, the answer to input(), and the
// events told to the code.
const [BELL, STOP_FOR, HURRY_FOR, ANSWERED, TOLD, TAKEN] = [0, 1, 2, 3, 4, 5];
const [ANSWER_BYTES, EVENTS, EVENT_BYTES] = [64 * 1024, 256, 64];
const SHARED_BYTES = 24 + ANSWER_BYTES + EVENTS * EVENT_BYTES;
const sharedWith = (buffer) => ({
  numbers: new Int32Array(buffer, 0, 6),
  answer: new Uint8Array(buffer, 24, ANSWER_BYTES),
  events: new Uint8Array(buffer, 24 + ANSWER_BYTES, EVENTS * EVENT_BYTES),
});

const NEVER_RAN = { ok: false, ms: 0, neverRan: true };

export class Engine {
  constructor({ onStatus = () => {}, onVariables = () => {}, onRestart = () => {}, files = async () => null, onChanges = () => {} } = {}) {
    this.onStatus = onStatus;
    this.onVariables = onVariables;
    this.onRestart = onRestart;
    this.files = files;
    this.onChanges = onChanges;
    this.worker = null;
    this.ready = null;        // start()'s promise, while Python is starting or has started
    this.starting = null;     // what settles it, until Python has started or failed to
    // Everything to be run and not yet done, by id: cells and widget calls.
    // The worker takes them one at a time, in the order sent.
    this.runs = new Map();    // id -> { resolve, handlers }
    this.asks = new Map();
    this.nextId = 1;
    this.isolated = self.crossOriginIsolated === true;
    this.shared = null;
  }

  // Gives null once Python is ready, or why it could not start, in words for
  // the student. Asked again after that, it tries again.
  start() {
    if (this.ready) return this.ready;
    const worker = this.worker = new Worker(WORKER_URL);
    worker.onmessage = (e) => { if (worker === this.worker) this.receive(e.data); };
    worker.onerror = (e) => {
      const why = e.message || "unknown error";
      if (this.starting) this.failed(why); else this.died(why);
    };
    if (this.isolated) {
      this.interruptBuffer = new SharedArrayBuffer(1);   // Python's own flag for Stop
      this.shared = sharedWith(new SharedArrayBuffer(SHARED_BYTES));
    }
    this.ready = new Promise((resolve) => { this.starting = resolve; });
    // init is sent once the student's work has been read; changes from the
    // column can follow it at once, without waiting for Python to be ready.
    this.posted = this.files().catch(() => null).then((work) => {
      if (worker !== this.worker) return;  // stopped or started again meanwhile
      const transfer = (work?.entries || []).filter((e) => e.bytes).map((e) => e.bytes.buffer);
      worker.postMessage({
        type: "init", indexURL: PYODIDE_URL, preload: PRELOADED, pythonURLs: PYTHON_URLS,
        interruptBuffer: this.interruptBuffer, sharedBuffer: this.shared?.numbers.buffer, work,
      }, transfer);
    });
    return this.ready;
  }

  // Python could not start: the student hears so where they pressed Run, and
  // the browser's console has the cause, for whoever looks into it.
  failed(cause) {
    console.error(`Python could not start: ${cause}`);
    const settle = this.starting;
    this.end("Python could not start");
    this.onStatus("Python could not start", "error");
    settle(couldNotStart());
  }

  // Python stopped by itself, as it does when it has no memory left. The next
  // run starts another.
  died(cause) {
    console.error(`Python stopped: ${cause}`);
    this.cutShort("Python stopped, so the names your code had made are gone. Press Run to start it again.");
    this.onStatus("Python stopped", "error");
  }

  // Ends Python and everything it was to run. words: what is said under code
  // that had begun; code still waiting for Python to start has done nothing,
  // so nothing is said there.
  cutShort(words) {
    const runs = [...this.runs.values()];
    this.runs.clear();
    const begun = !this.starting;
    this.end("Python restarted");
    for (const { handlers, resolve } of runs) {
      if (begun) handlers.onOutput({ type: "error", ename: "Stopped", text: words, hint: "" });
      resolve(begun ? { ok: false, ms: 0, restarted: true } : NEVER_RAN);
    }
    this.onVariables([]);
    this.onRestart();
  }

  // Ends the worker, if there is one. What it was asked goes unanswered.
  end(why) {
    clearInterval(this.stopTimer);
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.starting = null;
    for (const ask of this.asks.values()) ask.reject(new Error(why));
    this.asks.clear();
  }

  receive(msg) {
    switch (msg.type) {
      case "status": this.onStatus(msg.text, msg.state); return;
      case "ready": this.starting(null); this.starting = null; return;
      case "reply": {
        const ask = this.asks.get(msg.ask);
        this.asks.delete(msg.ask);
        if (ask) ask.resolve(msg.value);
        return;
      }
      case "fatal": {
        if (msg.ask && this.asks.has(msg.ask)) { this.asks.get(msg.ask).reject(new Error(msg.text)); this.asks.delete(msg.ask); return; }
        const run = this.runs.get(msg.id);
        if (!run) { if (this.starting) this.failed(msg.text); return; }
        run.handlers.onOutput({ type: "error", ename: "Error", text: msg.text, hint: "" });
        this.finish(msg.id, { ok: false, ms: 0 });
        return;
      }
      case "done":
        if (msg.changes && (msg.changes.removed.length || msg.changes.dirs.length || msg.changes.files.length)) this.onChanges(msg.changes);
        this.onVariables(msg.vars || [], msg.inUse || null, msg.tables);
        this.finish(msg.id, { ok: msg.ok, ms: msg.ms, steps: msg.steps ?? null, oldModules: msg.oldModules, wrote: (msg.changes?.files || []).map(({ path }) => path) });
        return;
      case "input":
        this.runs.get(msg.id)?.handlers.onInput?.(msg.prompt, (answer) => this.answer(answer));
        return;
      default:
        this.runs.get(msg.id)?.handlers.onOutput(msg);
    }
  }

  finish(id, result) {
    const run = this.runs.get(id);
    this.runs.delete(id);
    run?.resolve(result);
  }

  send(message, handlers) {
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.runs.set(id, { resolve, handlers });
      this.start().then((why) => {
        if (why) this.finish(id, { ...NEVER_RAN, why });
        else if (this.runs.has(id)) this.worker.postMessage({ ...message, id });
      });
    });
  }

  // own: { path, bytes }, the notebook's .ipynb as it now stands, when it has
  // changed since Python last had it. aside: in names of its own, which the
  // notebook's cells never see. shell: a line from the shell, not a cell. keep:
  // the steps it takes come back too, to go through.
  run({ kind, code, number, own = null, aside = false, shell = false, keep = true }, handlers) {
    return this.send({ type: "run", kind, code, number, filename: `<${shell ? "shell" : "cell"} ${number}>`, own, aside, shell, keep }, handlers);
  }

  // A .py file, from nothing: names made before it are gone, and it reads its
  // modules as they now are.
  runFile({ code, filename, keep = true }, handlers) {
    return this.send({ type: "run", kind: "python", file: true, code, filename, keep }, handlers);
  }

  callWidget(widget, values, handlers) {
    return this.send({ type: "widget", widget, values }, handlers);
  }

  answer(text) {
    const { numbers, answer } = this.shared;
    const bytes = new TextEncoder().encode(text).slice(0, answer.length);
    answer.set(bytes);
    Atomics.store(numbers, ANSWERED, bytes.length + 1);
    this.ring();
  }

  // Something the reader did that the code running has asked to hear of:
  // [what, x, y, which] (app/canvaspane.js). Python takes them in when it next
  // looks, or at once if it is waiting for one. One too many is dropped.
  tell(event) {
    if (!this.shared) return;
    const { numbers, events } = this.shared;
    const told = numbers[TOLD];
    const bytes = new TextEncoder().encode(JSON.stringify(event));
    if (told - Atomics.load(numbers, TAKEN) >= EVENTS || bytes.length >= EVENT_BYTES) return;
    events.set([bytes.length, ...bytes], (told % EVENTS) * EVENT_BYTES);
    Atomics.store(numbers, TOLD, told + 1);
    this.ring();
  }

  // Whether the turtle is to take its steps without waiting between them:
  // nobody is watching, or the reader has skipped ahead. Gives whether it can.
  hurry(on) {
    if (!this.shared) return false;
    const [running = 0] = this.runs.keys();
    Atomics.store(this.shared.numbers, HURRY_FOR, on ? running : 0);
    return true;
  }

  // Wakes Python, if it is waiting for anything.
  ring() {
    const { numbers } = this.shared;
    Atomics.add(numbers, BELL, 1);
    Atomics.notify(numbers, BELL);
  }

  // Stop the running cell. Python keeps its names when it can be interrupted;
  // otherwise it starts again, and the cell's output says so.
  stop() {
    if (!this.runs.size) return;
    if (this.starting) {   // nothing has reached Python, so what waits for it is let go
      for (const id of [...this.runs.keys()]) this.finish(id, NEVER_RAN);
      return;
    }
    if (this.isolated) {
      const [running] = this.runs.keys();
      const stopFlag = new Uint8Array(this.interruptBuffer);
      Atomics.store(this.shared.numbers, STOP_FOR, running);
      stopFlag[0] = 2; // SIGINT
      // Python can take the flag in its own workings around the cell's code
      // and carry on, so ask again until that run has ended.
      clearInterval(this.stopTimer);
      this.stopTimer = setInterval(() => {
        if (this.runs.has(running)) stopFlag[0] = 2; else clearInterval(this.stopTimer);
      }, 200);
      this.ring();
      return;
    }
    this.restart("Stopped. Python had to start again, so the names your code had made are gone.");
  }

  // Starts Python afresh, and gives what start() does. words: what is said
  // under code this cuts short.
  restart(words = "Stopped. Python was started again while this was running.") {
    const { starting } = this;
    this.cutShort(words);
    const ready = this.start();
    starting?.(ready);   // whoever waited for the start this cut short waits for this one
    return ready;
  }

  terminate() { this.end("Python stopped"); }

  async ask(type, extra = {}, transfer = []) {
    if (!this.ready || await this.ready) throw new Error("Python isn't there to ask");
    const ask = this.nextId++;
    return new Promise((resolve, reject) => {
      this.asks.set(ask, { resolve, reject });
      this.worker.postMessage({ type, ask, ...extra }, transfer);
    });
  }

  // Steps from app/work.js, sent at once: the worker takes them after the
  // cell it is running, if any. The answer (the steps that failed) comes when
  // it has. Nothing to do if Python isn't running: it reads the store when it
  // starts. If Python starts again before taking them, the new one may have
  // read the store before the change reached it, so they go to it too; taken
  // twice, a step does no harm.
  async change(steps) {
    for (let tries = 0; tries < 3 && this.worker; tries++) {
      const worker = this.worker;
      await this.posted;
      if (worker !== this.worker) continue;
      const ask = this.nextId++;
      try {
        return await new Promise((resolve, reject) => {
          this.asks.set(ask, { resolve, reject });
          worker.postMessage({ type: "change", ask, steps });
        });
      } catch (err) {
        if (!/restarted/.test(err.message)) throw err;
      }
    }
    return [];
  }

  // All of a value that is folded in the list of names; null if it has gone.
  whole(name) { return this.ask("whole", { name }); }

  complete(code, line, column) { return this.ask("complete", { code, line, column }); }
}
