// JavaScript cells' own engine: one worker for a notebook, so that its cells
// share their values the way Python cells do. A worker has no page, and this
// one, made from a data: address, belongs to no site: the cells can reach
// neither dewcode's page nor its storage. Nor can they reach a Web cell's page:
// running that page again would undo what they did, so its own JavaScript tab
// is for that. It is used as app/engine.js is:
//
//   const javaScript = startJavaScript({ printing });   // as in app/engine.js
//   await javaScript.run(code, onOutput);   // { ok, ms }
//   javaScript.stop();                      // ends the cell that is running

import { printer } from "./printer.js";

const NO_PAGE = "A JavaScript cell has no page to change. Code that changes a page goes in the JavaScript tab of a Web cell.";

export function startJavaScript({ printing = () => "newest" } = {}) {
  let worker = null;
  let running = null;   // { id, onOutput, end }
  let lastId = 0;

  function start() {
    worker?.terminate();
    worker = new Worker(`data:text/javascript,${encodeURIComponent(WORKER)}`);
    worker.addEventListener("message", onMessage);
  }

  function onMessage({ data }) {
    if (!running || data.id !== running.id) return;
    if (data.kind === "done") running.end(data.ok);
    else if (data.kind === "stream") running.onOutput({ type: "stream", name: data.name, text: data.text, end: data.end });
    else if (data.kind === "note") running.onOutput({ type: "note", text: data.text, long: data.long });
    else if (data.kind === "stop") stop();
    else if (data.kind === "result") running.onOutput({ type: "display", data: { "text/plain": data.text } });
    else if (data.kind === "error") running.onOutput({ type: "error", ename: "Error", text: data.text, hint: /\bdocument is not defined/.test(data.text) ? NO_PAGE : "" });
  }

  async function run(code, onOutput) {
    const started = performance.now();
    const id = ++lastId;
    const ended = new Promise((end) => { running = { id, onOutput, end }; });
    worker.postMessage({ id, code, printing: printing() });
    const ok = await ended;
    running = null;
    return { ok, ms: Math.round(performance.now() - started) };
  }

  // Nothing can interrupt a script, so its worker goes, with every name in it.
  function stop() {
    if (!running) return;
    running.onOutput({ type: "error", ename: "Stopped", text: "Stopped. JavaScript had to start again, so names made by earlier JavaScript cells are gone: run those cells again.", hint: "" });
    running.end(false);
    start();
  }

  start();
  return { run, stop, dispose: () => worker.terminate() };
}

// What the worker runs. It is in braces so that its own names are out of the
// cells' way: a cell can have a `show` or a `send`. window is there because
// lessons write window.score = 1.
const WORKER = `{
self.window = self;
const send = (m) => postMessage({ id: current, ...m });
const show = (v) => { if (typeof v === "string") return v; try { const s = JSON.stringify(v, null, 2); return s === undefined ? String(v) : s; } catch (e) { return String(v); } };
let current = null;
const printed = (${printer})(({ type, ...o }) => send({ kind: type, ...o }));
for (const level of ["log", "info", "warn", "error"]) {
  const original = console[level];
  console[level] = (...args) => { if (printed.print(level === "log" || level === "info" ? "stdout" : "stderr", args.map(show).join(" ") + "\\n")) original.apply(console, args); };
}
addEventListener("error", (e) => { e.preventDefault(); send({ kind: "error", text: String(e.message) }); });
addEventListener("unhandledrejection", (e) => { e.preventDefault(); send({ kind: "error", text: String(e.reason) }); });
addEventListener("message", async ({ data }) => {
  current = data.id;
  printed.begin(data.printing);
  try {
    let result = (0, eval)(data.code);
    if (result && typeof result.then === "function") result = await result;
    printed.showEnd();
    if (result !== undefined) send({ kind: "result", text: show(result) });
    send({ kind: "done", ok: true });
  } catch (err) {
    printed.showEnd();
    send({ kind: "error", text: (err && err.name ? err.name + ": " : "") + (err && err.message ? err.message : String(err)) });
    send({ kind: "done", ok: false });
  }
});
}`;
