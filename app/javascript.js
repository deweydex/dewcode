// JavaScript cells' own engine: one sandboxed frame for a notebook, so that its
// cells share their values the way Python cells do, and none of them can reach
// the page or dewcode's storage. Nor can they reach a Web cell's page: running
// that page again would undo what they did, so its own JavaScript tab is for
// that. It is used as app/engine.js is:
//
//   const javaScript = javaScriptIn(workbench);
//   await javaScript.run(code, onOutput);   // { ok, ms }
//   javaScript.stop();                      // ends the cell that is running

import { el } from "./ui.js";

export function javaScriptIn(parent) {
  let frame = null;
  let loaded = null;
  let running = null;   // { id, onOutput, end }
  let lastId = 0;

  function open() {
    frame?.remove();
    frame = el("iframe", { sandbox: "allow-scripts", hidden: "", title: "JavaScript cells", srcdoc: FRAME });
    loaded = new Promise((resolve) => { frame.addEventListener("load", resolve, { once: true }); });
    parent.append(frame);
  }

  function onMessage({ source, data }) {
    if (source !== frame.contentWindow || data?.dc !== 1 || !running || data.id !== running.id) return;
    if (data.kind === "done") running.end(data.ok);
    else if (data.kind === "stream") running.onOutput({ type: "stream", name: data.name, text: data.text });
    else if (data.kind === "result") running.onOutput({ type: "display", data: { "text/plain": data.text } });
    else if (data.kind === "error") running.onOutput({ type: "error", ename: "Error", text: data.text, hint: "" });
  }

  async function run(code, onOutput) {
    const started = performance.now();
    const id = ++lastId;
    const ended = new Promise((end) => { running = { id, onOutput, end }; });
    loaded.then(() => { if (running?.id === id) frame.contentWindow.postMessage({ dc: 1, id, code }, "*"); });
    const ok = await ended;
    running = null;
    return { ok, ms: Math.round(performance.now() - started) };
  }

  // Nothing can interrupt a script, so its frame goes, with every name in it.
  function stop() {
    if (!running) return;
    running.onOutput({ type: "error", ename: "Stopped", text: "Stopped. JavaScript had to start again, so names made by earlier JavaScript cells are gone: run those cells again.", hint: "" });
    running.end(false);
    open();
  }

  open();
  window.addEventListener("message", onMessage);
  return { run, stop, dispose: () => window.removeEventListener("message", onMessage) };
}

// The frame JavaScript cells run in. It has no access to the page: it is
// sandboxed without allow-same-origin, so it cannot read dewcode's storage.
const FRAME = `<!doctype html><meta charset="utf-8"><script>
const send = (m) => parent.postMessage(Object.assign({ dc: 1 }, m), "*");
const show = (v) => { if (typeof v === "string") return v; try { const s = JSON.stringify(v, null, 2); return s === undefined ? String(v) : s; } catch (e) { return String(v); } };
let current = null;
for (const level of ["log", "info", "warn", "error"]) {
  const original = console[level];
  console[level] = (...args) => { send({ id: current, kind: "stream", name: level === "log" || level === "info" ? "stdout" : "stderr", text: args.map(show).join(" ") + "\\n" }); original.apply(console, args); };
}
addEventListener("error", (e) => send({ id: current, kind: "error", text: String(e.message) }));
addEventListener("unhandledrejection", (e) => send({ id: current, kind: "error", text: String(e.reason) }));
addEventListener("message", async (e) => {
  if (e.source !== parent || !e.data || e.data.dc !== 1) return;
  current = e.data.id;
  try {
    let result = (0, eval)(e.data.code);
    if (result && typeof result.then === "function") result = await result;
    if (result !== undefined) send({ id: current, kind: "result", text: show(result) });
    send({ id: current, kind: "done", ok: true });
  } catch (err) {
    send({ id: current, kind: "error", text: (err && err.name ? err.name + ": " : "") + (err && err.message ? err.message : String(err)) });
    send({ id: current, kind: "done", ok: false });
  }
});
</script>`;
