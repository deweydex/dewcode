// What a page needs to run code, a notebook's or a .py file's: its Python and
// what says how Python is; Stop; what the code prints, shows and asks, under
// what was run or on the canvas; and the panel's parts for Python, with the
// names and the shell, and for the canvas.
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
// viewOf(cell) where it is drawn, { output, root, foot, editors, stepButton,
//              showState }, or undefined; sayOnCanvas(words), for cells that
//              can have their output there; and page, a Web cell's (webparts.js)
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
// uncover(cell) its code is to be seen, if it is hidden
// panel()      the panel the canvas is in, which opens when code draws
// goTo(cell)   takes the reader to a cell from the canvas, or null for no such way
// insertExample  as the Reference is given it: for the canvas's own example

import { canvasPane } from "./canvaspane.js";
import { Engine } from "./engine.js";
import { KINDS, notRun } from "./cells.js";
import { interactControls } from "./interact.js";
import { missingFile } from "./missing.js";
import { appendOutput, keepOutput } from "./outputs.js";
import { pythonPane } from "./pythonpane.js";
import { loadSettings, onSettings } from "./settings.js";
import { shellView } from "./shell.js";
import { stepsOf } from "./steps.js";
import { steppingView } from "./stepping.js";
import { wroteLine } from "./wrote.js";
import { askIn, el, icon, moveInto, toast } from "./ui.js";

const nothing = () => {};

export function codeRunner({
  files, onChanges, runButton, viewOf, shell: { note, paths, apart = false }, again = null, here,
  under = () => null, own = () => null, neverRan = nothing, changed = nothing, onRestart = nothing, onStop = nothing, onBusy = nothing,
  uncover = nothing, panel, goTo = null, insertExample,
}) {
  let running = false;
  let drew = false;       // and has begun a drawing on the canvas,
  let frames = 0;         // has sent so many frames of what it draws,
  let newAt = 0;          // and had sent so many when the drawing there now began
  let linesRunning = 0;   // the shell's, which wait for one another in Python
  let runs = 0;           // since Python last started

  const engine = new Engine({
    files, onChanges,
    onStatus: showStatus,
    onVariables: (variables, inUse, tables) => pane.ran(variables, inUse, tables),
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

  // cell: the one it is from, for all but the cell to try in the intro.
  // fresh: its code has just made it, so its controls can be used.
  const showOutput = (container, o, cell = null, fresh = false) => appendOutput(container, o, {
    controls: () => controls.view(o, cell, fresh),
    under: () => [under(o, container), missingFile(o, here())],
    beside: () => (cell && !cell.output ? [enlarger(cell)] : []),
  });

  // A cell can have what it shows on the canvas. What there is to say of its
  // code, an error or a note, stays under the code.
  const isOnCanvas = (cell) => !!cell.onCanvas && !!KINDS[cell.kind]?.canvas;
  const NOTE = { type: "note" };
  const ofCode = ({ type }) => type === "error" || type === "note";

  // Where an output of a cell goes, or its next question. A line of the shell
  // has its output with it.
  const outputOf = (cell, o = null) => cell.output || (isOnCanvas(cell) && !(o && ofCode(o)) ? canvas.outputOf(cell) : viewOf(cell)?.output);

  function empty(cell) {
    if (viewOf(cell)?.page) return;   // which draws itself
    viewOf(cell)?.output.replaceChildren();
    if (isOnCanvas(cell)) canvas.outputOf(cell).replaceChildren();
  }

  function renderOutputs(cell) {
    if (!viewOf(cell)) return;
    if (viewOf(cell).page) { placePage(cell); return; }
    empty(cell);
    for (const o of cell.outputs || []) showOutput(outputOf(cell, o), o, cell);
    canvas.arrange();
    showPlaces(cell);
    offerStepBack(cell);
  }

  function collect(cell, o) {
    if (o.type === "draw" && o.widget == null) frames++;
    if (drawn(o, cell)) return;
    if (controls.receive(o)) { picturesChanged(cell); return; }
    // The shell's lines go on with one drawing: where the canvas is in sight,
    // that is where to see it.
    if (o.drawing && cell.output && canvas.inSight()) return;
    const output = keepOutput(cell.outputs, o);
    const container = outputOf(cell, output);
    if (!container) return;
    showOutput(container, output, cell, true);
    if (o.drawing) {
      ofDrawing?.classList.remove("of-drawing");
      ofDrawing = container.lastElementChild;
      ofDrawing.classList.add("of-drawing");
    }
    if (isOnCanvas(cell) && !ofCode(output)) {
      panel().offer("canvas", true);
      canvas.bring(cell, running);
    }
    if (output.type === "display") picturesChanged(cell);
  }

  // ------------------------------------------------------------ what the canvas has

  const canvas = canvasPane({
    insert: (code) => insertExample({ code, lang: "python", block: true }),
    more: () => panel().openReference("python", null, "Drawing with a turtle"),
    tell: (event) => engine.tell(event),
    hurry: (on) => engine.hurry(on),
    goTo: goTo && ((cell) => { panel().uncover(); goTo(cell); }),
    changed: () => {
      const [before, now] = [inFront, canvas.front()];
      inFront = now;
      for (const cell of new Set([before, now])) if (cell) showPlaces(cell);
    },
  });
  let inFront = null;     // the cell it has now, and that knows it
  let ofDrawing = null;   // the picture made of the last thing that code drew there
  let onEasel = null;     // the picture under a cell that the reader has asked to see there

  // The canvas hears of a drawing first. Gives whether that was all it was
  // for: the picture of the whole goes under the code too.
  function drawn(o, cell) {
    if (o.drawing) canvas.pictured(o.data["text/plain"]);
    if (o.type !== "draw") return false;
    if (o.new) { drew = true; newAt = frames - 1; }
    // The canvas opening would hide the panel's shell while the student types there.
    if (o.new && (apart || !cell.output)) panel().offer("canvas", isOnCanvas(cell));
    // And code that waits for a key or a click can't go on without it.
    if (o.hears && o.widget == null && !canvas.inSight()) panel().open("canvas");
    canvas.take(o, cell);
    return true;
  }

  // Each picture under a cell can be brought to the canvas, where there is room
  // to look closer. It stays under the cell too, and when the cell draws it
  // again, with a slider or in another run, so does the canvas.
  const picturesOf = (cell) => (cell.output ? [] : [...(viewOf(cell)?.output.querySelectorAll(".picture") || [])]);
  const enlarger = (cell) => el("button", { type: "button", class: "picture-show", onclick: (e) => enlarge(cell, e.currentTarget.parentElement) }, icon("canvas"), el("span", {}, "Show on the Canvas"));

  // Which of a cell's pictures the canvas has, if any.
  function enlarged(cell) {
    const there = canvas.drawn();
    if (there?.cell !== cell) return null;
    return there.n === null ? ofDrawing : picturesOf(cell)[there.n];
  }

  function enlarge(cell, picture) {
    panel().open("canvas");
    if (picture === enlarged(cell)) canvas.bring(cell);
    else lookAt(cell, picture);
  }

  function lookAt(cell, picture) {
    onEasel = picture;
    const img = picture.querySelector("img");
    img.decode().then(() => {
      const n = picturesOf(cell).indexOf(picture);
      if (n < 0 || onEasel !== picture) return;   // there is a newer one
      const size = ["width", "height"].map((side) => Number(img.getAttribute(side)) || img[side === "width" ? "naturalWidth" : "naturalHeight"]);
      canvas.look(cell, n, { data: img.src, size, words: img.alt });
    }, () => {});   // a picture that is broken here too
  }

  function picturesChanged(cell) {
    const there = canvas.drawn();
    const again = there?.cell === cell && there.n !== null && picturesOf(cell)[there.n];
    if (again && again !== onEasel) lookAt(cell, again);
    showPlaces(cell);
  }

  // Under a cell: which of its pictures is on the canvas, or that all it shows is.
  function showPlaces(cell) {
    const there = canvas.shows(cell) && enlarged(cell);
    for (const picture of picturesOf(cell)) {
      const button = picture.querySelector(".picture-show");
      button.classList.toggle("shown", picture === there);
      button.lastElementChild.textContent = picture === there ? "On the Canvas" : "Show on the Canvas";
    }
    const page = viewOf(cell)?.page;
    const what = page ? "page" : "output";
    viewOf(cell)?.sayOnCanvas?.(!isOnCanvas(cell) || !(page ? page.isOn() : canvas.outputOf(cell).childElementCount) ? null
      : canvas.shows(cell) ? `The ${what} is on the Canvas` : `Show the ${what} on the Canvas`);
  }

  function showOnCanvas(cell) {
    makeWay(cell);
    panel().open("canvas");
    canvas.bring(cell);
  }

  // A Web cell's page draws itself, and keeps up with its code. Here it is put
  // under the code or on the canvas, or taken from both, as the cell has it.
  function placePage(cell) {
    const { page, output } = viewOf(cell);
    const there = isOnCanvas(cell) && page.isOn();
    if (there) canvas.house(cell, page.root);
    else {
      if (page.root.parentNode !== output) moveInto(output, page.root);
      canvas.leave(cell);
    }
    page.place(there);
    page.show();
    showPlaces(cell);
  }
  // From its beginning, for Run.
  async function runPage(cell) {
    cell.live = true;
    if (isOnCanvas(cell)) makeWay(cell);
    if (isOnCanvas(cell)) panel().offer("canvas", true);
    placePage(cell);
    if (isOnCanvas(cell)) canvas.bring(cell);
    await viewOf(cell).page.run();
    return { ok: true, ms: 0 };
  }
  // The canvas has the page of the Web cell that is being worked on.
  function follow(cell) {
    if (stepping?.frames) return;   // the drawing being stepped through stays
    if (canvas.houses(cell) && canvas.front() !== cell) canvas.bring(cell);
  }

  // What a cell shows is on the canvas from now on, or under it again. What
  // there is of it goes there as it is, since controls that were drawn afresh
  // would have no function to call.
  function setOnCanvas(cell, on) {
    if (viewOf(cell)?.page) {
      if (on) cell.onCanvas = true; else delete cell.onCanvas;
      if (on) makeWay(cell);
      if (on && viewOf(cell).page.isOn()) panel().open("canvas");   // before it goes there, so that it goes on
      placePage(cell);
      if (on) canvas.bring(cell); else if (!canvas.front()) panel().close("canvas");
      return;
    }
    if (canvas.drawn()?.cell === cell && canvas.drawn().n !== null) canvas.leave(cell);
    const from = outputOf(cell);
    if (on) cell.onCanvas = true;
    else delete cell.onCanvas;
    const to = outputOf(cell);
    to.prepend(...[...from.children].filter((shown) => !shown.matches(".error, .note")));
    if (on && to.childElementCount) showOnCanvas(cell);
    else canvas.arrange();
    showPlaces(cell);
  }

  // Paper has no canvas: while a notebook is printed, all its cells show is under them.
  const printed = new Map();   // a cell -> what is under it only for that
  function toPaper(cells) {
    for (const cell of cells.filter(isOnCanvas)) {
      const { page, output } = viewOf(cell) || {};
      if (page) { moveInto(output, page.root); page.place(false); printed.set(cell, null); continue; }
      printed.set(cell, [...canvas.outputOf(cell).children]);
      viewOf(cell)?.output.prepend(...printed.get(cell));
    }
  }
  function fromPaper() {
    for (const [cell, shown] of printed) if (shown) canvas.outputOf(cell).prepend(...shown); else placePage(cell);
    printed.clear();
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
    outputOf(cell, NOTE)?.append(oldModules);
  }

  function askInput(cell, prompt, answer) {
    const field = askIn(outputOf(cell), prompt, (value) => {
      collect(cell, { type: "stream", name: "stdout", text: `${prompt}${value}\n` });
      answer(value);
    });
    if (!isOnCanvas(cell)) return;
    showOnCanvas(cell);   // the code can't go on without an answer
    field.focus();
  }

  const hears = (cell) => ({
    onOutput: (o) => collect(cell, o),
    onInput: (prompt, answer) => askInput(cell, prompt, answer),
  });

  const controls = interactControls({
    call: async (id, values, cell, onOutput) => {
      const result = await engine.callWidget(id, values, { ...hears(cell), onOutput: (o) => {
        if (drawn(o, cell)) return;
        onOutput(o);
        picturesChanged(cell);
      } });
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
    const { root } = viewOf(cell);
    const { outputs, source } = cell;
    closeSteps();
    letGo(cell);
    cell.outputs = [];
    canvas.begin(cell);
    empty(cell);
    drew = false;
    frames = 0;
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
      if (result.why) showOutput(outputOf(cell, NOTE), { ...NOTE, text: result.why });
      neverRan();
    } else if (result.restarted) Object.assign(cell, { ...notRun(), outputs: cell.outputs });
    else Object.assign(cell, { count: ++runs, at: Date.now(), ms: result.ms, ok: result.ok, stale: cell.source !== source, forgotten: false });
    if (!result.neverRan) {
      recordings.delete(cell);
      if (result.steps) recordings.set(cell, { steps: result.steps, source, frames: canvas.frames(cell), newAt });
      offerStepBack(cell);
    }
    viewOf(cell)?.showState(false);
    // What the canvas has of this cell is from before, if the code draws no
    // such thing now.
    if (result.ok && (canvas.drawn()?.n === null ? !drew : !enlarged(cell))) canvas.undraw(cell);
    canvas.arrange();
    showPlaces(cell);
    if (result.wrote?.length) {
      outputOf(cell, NOTE)?.append(wroteLine(result.wrote));
      pane.wrote(result.wrote);
    }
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

  // The cell is no longer on the page, or not as it was.
  function drop(cell) {
    closeSteps(cell);
    letGo(cell);
    canvas.leave(cell);
  }

  function clear(cell) {
    closeSteps(cell);
    recordings.delete(cell);
    letGo(cell);
    Object.assign(cell, notRun());
    canvas.leave(cell);
    renderOutputs(cell);
    viewOf(cell)?.showState();
  }

  // ------------------------------------------------------------ stepping through a run

  // What each cell's last run did, a step at a time, for as long as its page is
  // open: { steps, source, frames, newAt }. It is of the code as it was then.
  const recordings = new WeakMap();
  let stepping = null;   // { cell, view, frames, leave }

  const canStep = (cell) => loadSettings().stepThrough && recordings.get(cell)?.source === cell.source && !!cell.count;
  const offSettings = onSettings(({ stepThrough: on }) => { if (!on) closeSteps(); });

  // From the first step, or from the line that failed.
  // Asked for again, it closes.
  function stepThrough(cell, fromError = false) {
    if (stepping?.cell === cell && !fromError) { closeSteps(cell, true); return; }
    if (stillRunning() || !canStep(cell)) return;
    closeSteps();
    uncover(cell);
    const { root, output, stepButton, editors: [editor] } = viewOf(cell);
    const { steps, frames: all, newAt: before } = recordings.get(cell);
    const run = stepsOf(steps);
    const drawing = run.draws && all;
    const view = steppingView({
      run, editor, output, way: stepButton, outputs: cell.outputs, close: () => closeSteps(cell, true), covered: panel().covers,
      draw: (n) => { if (drawing) canvas.stepTo(cell, all, Math.max(0, n - before)); },
    });
    // In the panel, with the drawing if there is one, and the panel is then as it was.
    const [part, id] = drawing ? [canvas, "canvas"] : [pane, "python"];
    part.lodge(view.root);
    const giveBack = panel().hold(id, () => closeSteps(cell, true));
    stepping = { cell, view, frames: drawing, leave: () => { part.lodge(null); giveBack(); } };
    root.classList.add("stepped");
    view.go(fromError ? run.lastError : 0);
    view.focus();
  }

  // cell: only if it is that one. back: the reader closed it, so the keyboard
  // goes back to where it was opened from.
  // This cell's things are wanted on the canvas, and not the drawing of another
  // that is being stepped through.
  function makeWay(cell) {
    if (stepping?.frames && stepping.cell !== cell) closeSteps();
  }
  function closeSteps(cell = null, back = false) {
    if (!stepping || (cell && stepping.cell !== cell)) return;
    const { cell: its, view, frames: all, leave } = stepping;
    stepping = null;
    const page = viewOf(its);
    const elsewhere = document.activeElement !== document.body && !view.root.contains(document.activeElement);   // in the code, say, where it stays
    view.dispose();
    leave();
    page?.root.classList.remove("stepped");
    if (all) canvas.stepTo(its, all);
    if (back && !elsewhere) page?.stepButton.focus();
  }

  // Under an error, the way back through the lines before it. To be stopped is none.
  function offerStepBack(cell) {
    const error = canStep(cell) && viewOf(cell)?.output.querySelector(":scope > .error");
    const stopped = cell.outputs.some(({ ename }) => ename === "KeyboardInterrupt");
    if (!error || stopped || cell.ok !== false || error.querySelector(".step-from-here")) return;
    error.append(el("p", { class: "missing-actions step-from-here" }, el("button", { type: "button", onclick: () => stepThrough(cell, true) }, icon("step-back"), "Step back from here")));
  }

  // ------------------------------------------------------------ names, and the shell

  const complete = (code, line, column) => engine.complete(code, line, column);
  const shell = shellView({ run: runLine, ready: () => linesRunning > 0 || !stillRunning(), note, complete, paths });
  const pane = pythonPane({ whole: (name) => engine.whole(name), shell: apart ? null : shell.root, restart: () => restart(), again });

  return {
    engine, statusLine, stopButton, pane, canvas, newSign, shell, complete,
    showStatus, busy, stillRunning, carryOut, stop, restart, collect, showOutput, renderOutputs, runPage, follow, setOnCanvas, showOnCanvas, toPaper, fromPaper, drop, clear,
    canStep, stepThrough, closeSteps,
    dispose() {
      offSettings();
      pane.dispose();
      closeSteps();
      shell.dispose();
      canvas.dispose();
      engine.terminate();
    },
  };
}
