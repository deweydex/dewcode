// The page's side of Python: starts engine/worker.js, sends it cells, and
// passes what comes back to whoever asked.
//
//   const engine = new Engine({ onStatus, files, onChanges });
//   await engine.run({ kind: "python", code, number, own }, { onOutput, onInput });
//   await engine.callWidget(widgetId, values, { onOutput });   // an interact() control changed
//   await engine.runFile({ code, filename }, { onOutput, onInput });   // a .py file, with none of the names there were
//   engine.stop();      // interrupt, or start Python again if it cannot be interrupted
//   engine.restart();   // forget every name and table; Python that could not start tries again
//   await engine.change(steps);   // the student changed the tree in the column
//
// A run gives { ok, ms }, and says so when it was cut short:
//   restarted   Python was started again under it, or stopped by itself
//   neverRan    it was stopped, or Python could not start, before its turn
//               came. why: what to tell the student, if there is something.
//
// onModules(changed) hears which modules have changed since Python read them,
// { name: { file, gone } }, as soon as that is known; a run's own onModules
// hears which of them its code used.
//
// files() gives the student's work for Python to start with (app/work.js
// pythonFiles); it is asked again at every start, so a restart begins from
// what the store holds. onChanges(changes) hears what each cell's code
// changed, before the cell's run is over.

import { PYODIDE_URL, PRELOADED } from "./config.js";

const WORKER_URL = new URL("../engine/worker.js", import.meta.url);
const PYTHON_URLS = ["dewcode_canvas.py", "turtle.py", "dewcode_widgets.py", "dewcode_modules.py", "dewcode_hints.py", "dewcode_runtime.py"]
  .map((name) => new URL(`../python/${name}`, import.meta.url).href);

// What a student is told when Python could not start.
export const couldNotStart = () => (navigator.onLine
  ? `Python could not start. Press Run to try again. If it keeps happening, your network may be blocking ${new URL(PYODIDE_URL).host}, where Python comes from.`
  : "Your computer is offline, and Python needs the internet to start for the first time. Connect to the internet, then press Run.");

const NEVER_RAN = { ok: false, ms: 0, neverRan: true };

export class Engine {
  constructor({ onStatus = () => {}, onVariables = () => {}, onRestart = () => {}, files = async () => null, onChanges = () => {}, onModules = () => {} } = {}) {
    this.onStatus = onStatus;
    this.onVariables = onVariables;
    this.onRestart = onRestart;
    this.files = files;
    this.onChanges = onChanges;
    this.onModules = onModules;
    this.worker = null;
    this.ready = null;        // start()'s promise, while Python is starting or has started
    this.starting = null;     // what settles it, until Python has started or failed to
    // Everything to be run and not yet done, by id: cells and widget calls.
    // The worker takes them one at a time, in the order sent.
    this.runs = new Map();    // id -> { resolve, handlers }
    this.asks = new Map();
    this.nextId = 1;
    this.isolated = self.crossOriginIsolated === true;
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
      // Byte 0 is Python's Stop flag; the number at byte 4 says which run
      // Stop was pressed for.
      this.interruptBuffer = new SharedArrayBuffer(8);
      this.inputBuffer = new SharedArrayBuffer(8 + 64 * 1024);
    }
    this.ready = new Promise((resolve) => { this.starting = resolve; });
    // init is sent once the student's work has been read; changes from the
    // column can follow it at once, without waiting for Python to be ready.
    this.posted = this.files().catch(() => null).then((work) => {
      if (worker !== this.worker) return;  // stopped or started again meanwhile
      const transfer = (work?.entries || []).filter((e) => e.bytes).map((e) => e.bytes.buffer);
      worker.postMessage({
        type: "init", indexURL: PYODIDE_URL, preload: PRELOADED, pythonURLs: PYTHON_URLS,
        interruptBuffer: this.interruptBuffer, inputBuffer: this.inputBuffer, work,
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
        this.onVariables(msg.vars || []);
        this.finish(msg.id, { ok: msg.ok, ms: msg.ms });
        return;
      case "modules":
        this.onModules(msg.changed);
        this.runs.get(msg.id)?.handlers.onModules?.(msg.used || []);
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
  // notebook's cells never see. shell: a line from the shell, not a cell.
  run({ kind, code, number, own = null, aside = false, shell = false }, handlers) {
    return this.send({ type: "run", kind, code, number, filename: `<${shell ? "shell" : "cell"} ${number}>`, own, aside, shell }, handlers);
  }

  // A .py file, from nothing: names made before it are gone, and it reads its
  // modules as they now are.
  runFile({ code, filename }, handlers) {
    return this.send({ type: "run", kind: "python", file: true, code, filename }, handlers);
  }

  callWidget(widget, values, handlers) {
    return this.send({ type: "widget", widget, values }, handlers);
  }

  answer(text) {
    const flag = new Int32Array(this.inputBuffer, 0, 2);
    const bytes = new TextEncoder().encode(text).slice(0, 64 * 1024);
    new Uint8Array(this.inputBuffer, 8).set(bytes);
    flag[1] = bytes.length;
    Atomics.store(flag, 0, 1);
    Atomics.notify(flag, 0);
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
      const stopFlag = new Uint8Array(this.interruptBuffer, 0, 1);
      new Int32Array(this.interruptBuffer, 4, 1)[0] = running;
      stopFlag[0] = 2; // SIGINT
      // Python can take the flag in its own workings around the cell's code
      // and carry on, so ask again until that run has ended.
      clearInterval(this.stopTimer);
      this.stopTimer = setInterval(() => {
        if (this.runs.has(running)) stopFlag[0] = 2; else clearInterval(this.stopTimer);
      }, 200);
      const flag = new Int32Array(this.inputBuffer, 0, 2);
      if (Atomics.load(flag, 0) === 0) { Atomics.store(flag, 0, 2); Atomics.notify(flag, 0); }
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

  complete(code, line, column) { return this.ask("complete", { code, line, column }); }
}
