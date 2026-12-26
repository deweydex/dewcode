// What a page needs to run code, a notebook's or a .py file's: its Python and
// what says how Python is; Stop; what the code prints, shows and asks, under
// what was run; and the panel's parts for Python, with the names and the shell,
// and for the canvas, where its turtle draws.
//
//   const runner = codeRunner({ files, runButton, viewOf, … });
//   bar.put({ tools: [runButton, runner.stopButton], says: runner.statusLine });
//   await runner.carryOut(cell, (handlers) => runner.engine.run({ … }, handlers));
//
// A cell here is whatever has code and what it showed: a notebook's cell, or a
// whole file. { source, outputs } and, once it has run, { count, at, ms, ok,
// stale } (app/cells.js).
//
// files        what Python starts with, and
// onChanges    what the code changed in My work, as in app/engine.js
// runButton    the bar's Run, which gives its place to Stop while code runs
// viewOf(cell) where it is drawn, { output, root, showState }, or undefined.
// shell        { note, paths, apart }: the words over an empty shell, its paths,
//              and whether the page has it apart from the panel
// again        starts Python again and runs everything, or null
// here()       who looks for a file, for one that isn't there (app/missing.js)
// under(o, container)   anything more to go under an error
// own()        the notebook's .ipynb for Python, if it needs it afresh, and
// neverRan()   code was given it and never ran
// changed()    what is under a control of interact()'s is different
// onRestart()  Python began again, so what cells show is from before
// onStop()     Stop was pressed
// onBusy()     code began to run, or is done
// panel()      the panel the canvas is in, which opens when code draws
// insertExample  as the Reference is given it: for the canvas's own example

import { canvasPane } from "./canvaspane.js";
import { Engine } from "./engine.js";
import { notRun } from "./cells.js";
import { interactControls } from "./interact.js";
import { missingFile } from "./missing.js";
import { appendOutput, keepOutput } from "./outputs.js";
import { pythonPane } from "./pythonpane.js";
import { loadSettings } from "./settings.js";
import { shellView } from "./shell.js";
import { askIn, el, icon, toast } from "./ui.js";

const nothing = () => {};

// What the reader has chosen for code that prints without end (app/printer.js).
export const printing = () => loadSettings().printing;

export function codeRunner({
  files, onChanges, runButton, viewOf, shell: { note, paths, apart = false }, again = null, here,
  under = () => null, own = () => null, neverRan = nothing, changed = nothing, onRestart = nothing, onStop = nothing, onBusy = nothing,
  panel, insertExample,
}) {
  let running = false;
  let linesRunning = 0;   // the shell's, which wait for one another in Python
  let runs = 0;           // since Python last started

  const engine = new Engine({
    files, onChanges, printing,
    onStatus: showStatus,
    onVariables: showNames,
    onRestart: () => {
      controls.forget();
      runs = 0;
      oldModules.remove();
      shell.restarted("Python started again. Names made before this are gone.");
      onRestart();
    },
  });

  // ------------------------------------------------------------ how Python is

  // A dot on the panel's button, the words in the panel, and the same words
  // beside Run all while Python is busy or has failed. A screen reader hears
  // each change from there.
  const signs = [];
  const statusLine = el("span", { class: "python-says", role: "status" });
  let status = ["", "none"];
  function showStatus(text, state) {
    status = [text, state];
    for (const sign of signs) sign.dataset.state = state;
    pane.say(text);
    statusLine.textContent = text;
    statusLine.dataset.state = state;
  }
  // One for each page that shows this Python: a notebook, and a file opened from it.
  function newSign() {
    const sign = el("span", { class: "status-dot", "data-state": status[1] });
    signs.push(sign);
    return sign;
  }

  const stopButton = el("button", { type: "button", class: "stop", hidden: "", "data-tip": "Stop the code that is running", onclick: () => stop() }, icon("stop"), "Stop");
  function syncStop() {
    if (busy() === !stopButton.hidden) return;
    // The keyboard stays on whichever of the two is showing. A file opened from
    // a notebook has Stop alone, and then it goes to Python in the bar.
    const had = document.activeElement === runButton || document.activeElement === stopButton;
    stopButton.hidden = !busy();
    runButton.hidden = busy();
    onBusy();
    if (had) (busy() ? stopButton : runButton.checkVisibility() ? runButton : document.querySelector(".bar [data-panel=python]"))?.focus();
  }

  // ------------------------------------------------------------ what code shows

  const showOutput = (container, o, cell = null) => appendOutput(container, o, {
    controls: () => controls.view(o, cell),
    under: () => [under(o, container), missingFile(o, here())],
  });

  function renderOutputs(cell) {
    const view = viewOf(cell);
    if (!view) return;
    view.output.replaceChildren();
    for (const o of cell.outputs || []) showOutput(view.output, o);
  }

  // A line of the shell has its output with it.
  const outputOf = (cell) => cell.output || viewOf(cell)?.output;

  function collect(cell, o) {
    if (drawn(o, cell) || controls.receive(o)) return;
    // The shell's lines go on with one drawing: where the canvas is in sight,
    // that is where to see it.
    if (o.drawing && cell.output && canvas.inSight()) return;
    const output = keepOutput(cell.outputs, o);
    const container = outputOf(cell);
    if (container) showOutput(container, output, cell);
  }

  // The canvas hears of a drawing first. Gives whether that was all it was
  // for: the picture of the whole goes under the code too.
  const canvas = canvasPane({
    insert: (code) => insertExample({ code, lang: "python", block: true }),
    more: () => panel().openReference("python", null, "Drawing with a turtle"),
    tell: (event) => engine.tell(event),
    hurry: (on) => engine.hurry(on),
  });
  function drawn(o, cell) {
    if (o.drawing) canvas.pictured(o.data["text/plain"]);
    if (o.type !== "draw") return false;
    // The canvas opening would hide the panel's shell while the student types there.
    if (o.new && (apart || !cell.output)) panel().offer("canvas");
    // And code that waits for a key or a click can't go on without it.
    if (o.hears && o.widget == null && !canvas.inSight()) panel().open("canvas");
    canvas.take(o, cell);
    return true;
  }

  // Python reads a module's file once, so after a change to it the old version
  // is at work, and Python never says. One line does, under whatever ran last,
  // until Python restarts or the file is as it was.
  const oldModules = el("p", { class: "note old-modules" });
  function sayOldModules(cell, files = []) {
    oldModules.remove();
    if (!files.length) return;
    const [has, it] = files.length === 1 ? ["has", "it"] : ["have", "them"];
    oldModules.replaceChildren(...files.flatMap((file, i) => [i === 0 ? "" : i === files.length - 1 ? " and " : ", ", el("code", {}, file)]),
      ` ${has} changed since Python read ${it}. Restart Python to use the new version: press Python, at the top right.`);
    outputOf(cell)?.append(oldModules);
  }

  function askInput(cell, prompt, answer) {
    askIn(outputOf(cell), prompt, (value) => {
      collect(cell, { type: "stream", name: "stdout", text: `${prompt}${value}\n` });
      answer(value);
    });
  }

  const hears = (cell) => ({
    onOutput: (o) => collect(cell, o),
    onInput: (prompt, answer) => askInput(cell, prompt, answer),
  });

  const controls = interactControls({
    call: async (id, values, cell, onOutput) => {
      const result = await engine.callWidget(id, values, { ...hears(cell), onOutput: (o) => { if (!drawn(o, cell)) onOutput(o); } });
      canvas.ended();
      sayOldModules(cell, result.oldModules);
      return result;
    },
    draw: showOutput,
    changed,
    onBusy: () => syncStop(),
  });

  // ------------------------------------------------------------ running

  const busy = () => running || controls.busy();

  // One thing runs at a time; asked for another, this says so.
  function stillRunning() {
    if (running) toast("The code is still running. Wait for it, or press Stop.");
    return running;
  }

  // Runs what a cell holds: begin(handlers) sets it going and gives its result
  // (app/engine.js says what is in one).
  async function carryOut(cell, begin) {
    running = true;
    syncStop();
    const { output, root } = viewOf(cell);
    const { outputs, source } = cell;
    letGo(cell);
    cell.outputs = [];
    output.replaceChildren();
    root.classList.remove("failed");
    const lasts = setTimeout(() => viewOf(cell)?.showState(true), 400);   // most code is done sooner, and the words would only flash
    let result;
    try {
      result = await begin(hears(cell));
    } finally {
      running = false;
      clearTimeout(lasts);
      syncStop();
      canvas.ended();
    }
    if (result.neverRan) {   // what it showed before still stands
      cell.outputs = outputs;
      renderOutputs(cell);
      if (result.why) showOutput(output, { type: "note", text: result.why });
      neverRan();
    } else if (result.restarted) Object.assign(cell, { ...notRun(), outputs: cell.outputs });
    else Object.assign(cell, { count: ++runs, at: Date.now(), ms: result.ms, ok: result.ok, stale: cell.source !== source, forgotten: false });
    viewOf(cell)?.showState(false);
    sayOldModules(cell, result.oldModules);
    return result;
  }

  // A line of the shell (app/shell.js), on the names the page's code has made.
  async function runLine(code, line) {
    linesRunning++;
    running = true;
    syncStop();
    try {
      const { neverRan: never, why, oldModules: old } = await engine.run({ kind: "python", code, number: line.number, own: own(), shell: true }, hears(line));
      if (never) neverRan();
      if (why) showOutput(line.output, { type: "note", text: why });
      sayOldModules(line, old);
    } finally {
      linesRunning--;
      running = linesRunning > 0;
      syncStop();
      canvas.ended();
    }
  }

  function stop() {
    onStop();
    engine.stop();
  }

  function restart() {
    showStatus("Starting Python again…", "busy");
    return engine.restart();
  }

  // What Python still held for a cell: its controls.
  const letGo = (cell) => controls.forget(cell);

  function clear(cell) {
    letGo(cell);
    Object.assign(cell, notRun());
    renderOutputs(cell);
    viewOf(cell)?.showState();
  }

  // ------------------------------------------------------------ names, and the shell

  // Both stay as they are while the panel shows something else.
  const names = el("div");
  function showNames(variables) {
    if (!variables.length) { names.replaceChildren(el("p", { class: "panel-note" }, "Names your code makes appear here after it runs.")); return; }
    names.replaceChildren(el("table", { class: "var-table" }, ...variables.map(({ name, type, value }) =>
      el("tr", {}, el("td", {}, name), el("td", {}, el("div", { class: "type" }, type), el("div", { class: "value" }, value))))));
  }
  showNames([]);

  const complete = (code, line, column) => engine.complete(code, line, column);
  const shell = shellView({ run: runLine, ready: () => linesRunning > 0 || !stillRunning(), note, complete, paths });
  const pane = pythonPane({ names, shell: apart ? null : shell.root, restart: () => restart(), again });

  return {
    engine, statusLine, stopButton, pane, canvas, newSign, shell, complete,
    showStatus, busy, stillRunning, carryOut, stop, restart, collect, showOutput, renderOutputs, letGo, clear,
    dispose() {
      shell.dispose();
      canvas.dispose();
      engine.terminate();
    },
  };
}
