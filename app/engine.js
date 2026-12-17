// The page's side of Python: starts engine/worker.js, sends it cells, and
// passes what comes back to whoever asked.
//
//   const engine = new Engine({ onStatus });
//   await engine.run({ kind: "python", code, number }, { onOutput, onInput });
//   engine.stop();      // interrupt, or start Python again if it cannot be interrupted
//   engine.restart();   // forget every name and table

import { PYODIDE_URL, PRELOADED } from "./config.js";

const WORKER_URL = new URL("../engine/worker.js", import.meta.url);
const RUNTIME_URL = new URL("../python/dewcode_runtime.py", import.meta.url).href;

export class Engine {
  constructor({ onStatus = () => {}, onVariables = () => {} } = {}) {
    this.onStatus = onStatus;
    this.onVariables = onVariables;
    this.worker = null;
    this.ready = null;
    this.current = null;      // { id, resolve, handlers }
    this.asks = new Map();
    this.nextId = 1;
    this.isolated = self.crossOriginIsolated === true;
  }

  start() {
    if (this.ready) return this.ready;
    this.worker = new Worker(WORKER_URL);
    this.worker.onmessage = (e) => this.receive(e.data);
    this.worker.onerror = (e) => this.onStatus(`Python stopped: ${e.message || "unknown error"}`, "error");
    if (this.isolated) {
      this.interruptBuffer = new SharedArrayBuffer(1);
      this.inputBuffer = new SharedArrayBuffer(8 + 64 * 1024);
    }
    this.ready = new Promise((resolve, reject) => { this.readyResolve = resolve; this.readyReject = reject; });
    this.worker.postMessage({
      type: "init", indexURL: PYODIDE_URL, preload: PRELOADED, runtimeURL: RUNTIME_URL,
      interruptBuffer: this.interruptBuffer, inputBuffer: this.inputBuffer,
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
        if (!this.current) { this.onStatus(`Python could not start: ${msg.text}`, "error"); this.readyReject?.(new Error(msg.text)); return; }
        this.current.handlers.onOutput({ type: "error", ename: "Error", text: msg.text, hint: "" });
        this.finish({ ok: false, ms: 0 });
        return;
      }
      case "done":
        this.onVariables(msg.vars || []);
        this.finish({ ok: msg.ok, ms: msg.ms });
        return;
      case "input":
        this.current?.handlers.onInput?.(msg.prompt, (answer) => this.answer(answer));
        return;
      default:
        if (this.current && msg.id === this.current.id) this.current.handlers.onOutput(msg);
    }
  }

  finish(result) {
    const current = this.current;
    this.current = null;
    current?.resolve(result);
  }

  async run({ kind, code, number }, handlers) {
    await this.start();
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.current = { id, resolve, handlers };
      this.worker.postMessage({ type: "run", id, kind, code, number, filename: `<cell ${number}>` });
    });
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
    if (!this.current) return;
    if (this.isolated) {
      new Uint8Array(this.interruptBuffer)[0] = 2; // SIGINT
      const flag = new Int32Array(this.inputBuffer, 0, 2);
      if (Atomics.load(flag, 0) === 0) { Atomics.store(flag, 0, 2); Atomics.notify(flag, 0); }
      return;
    }
    this.current.handlers.onOutput({
      type: "error", ename: "Stopped",
      text: "Stopped. Python had to start again, so names made by earlier cells are gone: run those cells again.",
      hint: "",
    });
    this.restart();
  }

  restart() {
    const current = this.current;
    this.current = null;
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    for (const ask of this.asks.values()) ask.reject(new Error("Python restarted"));
    this.asks.clear();
    current?.resolve({ ok: false, ms: 0, stopped: true });
    this.onVariables([]);
    return this.start();
  }

  terminate() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
  }

  async ask(type, extra = {}, transfer = []) {
    await this.start();
    const ask = this.nextId++;
    return new Promise((resolve, reject) => {
      this.asks.set(ask, { resolve, reject });
      this.worker.postMessage({ type, ask, ...extra }, transfer);
    });
  }

  listFiles() { return this.ask("files"); }
  readFile(path) { return this.ask("read", { path }); }
  writeFile(path, bytes) { return this.ask("write", { path, bytes }, [bytes]); }
  removeFile(path) { return this.ask("remove", { path }); }
  complete(code, line, column) { return this.ask("complete", { code, line, column }); }
}
