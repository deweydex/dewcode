// The page's side of Python: starts engine/worker.js, sends it cells, and
// passes what comes back to whoever asked.
//
//   const engine = new Engine({ onStatus, files, onChanges });
//   await engine.run({ kind: "python", code, number, own }, { onOutput, onInput });
//   await engine.callWidget(widgetId, values, { onOutput });   // an interact() control changed
//   await engine.runFile({ code, filename, own }, { onOutput, onInput });   // File view's Run the file
//   engine.stop();      // interrupt, or start Python again if it cannot be interrupted
//   engine.restart();   // forget every name and table
//   await engine.change(steps);   // the student changed the tree in the column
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
const PYTHON_URLS = ["dewcode_widgets.py", "dewcode_modules.py", "dewcode_runtime.py"]
  .map((name) => new URL(`../python/${name}`, import.meta.url).href);

export class Engine {
  constructor({ onStatus = () => {}, onVariables = () => {}, onRestart = () => {}, files = async () => null, onChanges = () => {}, onModules = () => {} } = {}) {
    this.onStatus = onStatus;
    this.onVariables = onVariables;
    this.onRestart = onRestart;
    this.files = files;
    this.onChanges = onChanges;
    this.onModules = onModules;
    this.worker = null;
    this.ready = null;
    // Everything sent to Python and not yet done, by id: cells and widget
    // calls. The worker takes them one at a time, in the order sent.
    this.runs = new Map();    // id -> { resolve, handlers }
    this.asks = new Map();
    this.nextId = 1;
    this.isolated = self.crossOriginIsolated === true;
  }

  start() {
    if (this.ready) return this.ready;
    this.worker = new Worker(WORKER_URL);
    this.worker.onmessage = (e) => this.receive(e.data);
    this.worker.onerror = (e) => {
      this.onStatus(`Python stopped: ${e.message || "unknown error"}`, "error");
      this.readyReject?.(new Error(e.message || "Python stopped"));  // if it was still starting
    };
    if (this.isolated) {
      // Byte 0 is Python's Stop flag; the number at byte 4 says which run
      // Stop was pressed for.
      this.interruptBuffer = new SharedArrayBuffer(8);
      this.inputBuffer = new SharedArrayBuffer(8 + 64 * 1024);
    }
    this.ready = new Promise((resolve, reject) => { this.readyResolve = resolve; this.readyReject = reject; });
    const worker = this.worker;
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

  receive(msg) {
    switch (msg.type) {
      case "status": this.onStatus(msg.text, msg.state); return;
      case "ready": this.readyResolve(); return;
      case "reply": {
        const ask = this.asks.get(msg.ask);
        this.asks.delete(msg.ask);
        if (ask) ask.resolve(msg.value);
        return;
      }
      case "fatal": {
        if (msg.ask && this.asks.has(msg.ask)) { this.asks.get(msg.ask).reject(new Error(msg.text)); this.asks.delete(msg.ask); return; }
        const run = this.runs.get(msg.id);
        if (!run) { this.onStatus(`Python could not start: ${msg.text}`, "error"); this.readyReject?.(new Error(msg.text)); return; }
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

  get busy() { return this.runs.size > 0; }

  async send(message, handlers) {
    await this.start();
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.runs.set(id, { resolve, handlers });
      this.worker.postMessage({ ...message, id });
    });
  }

  // own: { path, bytes }, the notebook's .ipynb as it now stands, when it has
  // changed since Python last had it. aside: in names of its own, which the
  // notebook's cells never see.
  run({ kind, code, number, own = null, aside = false }, handlers) {
    return this.send({ type: "run", kind, code, number, filename: `<cell ${number}>`, own, aside }, handlers);
  }

  // The whole notebook as one Python file, under the name it would have.
  runFile({ code, filename, own = null }, handlers) {
    return this.send({ type: "run", kind: "python", file: true, code, filename, own }, handlers);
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

  get canInterrupt() { return this.isolated; }

  // Stop the running cell. Python keeps its names when it can be interrupted;
  // otherwise it starts again, and the cell's output says so.
  stop() {
    if (!this.busy) return;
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
    const [first] = this.runs.values();
    first.handlers.onOutput({
      type: "error", ename: "Stopped",
      text: "Stopped. Python had to start again, so names made by earlier cells are gone: run those cells again.",
      hint: "",
    });
    this.restart();
  }

  restart() {
    clearInterval(this.stopTimer);
    const runs = [...this.runs.values()];
    this.runs.clear();
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    for (const ask of this.asks.values()) ask.reject(new Error("Python restarted"));
    this.asks.clear();
    for (const run of runs) run.resolve({ ok: false, ms: 0, stopped: true });
    this.onVariables([]);
    this.onRestart();
    return this.start();
  }

  terminate() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.posted = null;
    for (const ask of this.asks.values()) ask.reject(new Error("Python stopped"));
    this.asks.clear();
  }

  async ask(type, extra = {}, transfer = []) {
    await this.start();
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
