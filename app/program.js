// A .py file as something to run, in its page (filepage.js): Run under its
// text, what it shows under that, and the shell on the names it has made.
//
// It runs in its own folder, in a Python of its own, which the notebook waiting
// behind the page knows nothing of. Every Run starts from nothing, as it would
// from a terminal. Python starts when the student begins to write or run, not
// when they only look.
//
//   const program = programView({ id, name, text, save, move, goToLine, editor, panel, insertExample });
//   program.host.append(…the editor…);  body.append(program.root);

import { runState, stepLink } from "./cellview.js";
import * as work from "./work.js";
import { codeRunner } from "./runner.js";
import { loadSettings, onSettings } from "./settings.js";
import { wordOf } from "./actions.js";
import { el, icon } from "./ui.js";

// id: the file. name() and text(): what they are now. save(): a promise, of the
// text in My work, where this file's own code finds it. move: puts a file where
// the code looked for it (app/missing.js). goToLine(n): to line n of the text,
// counted from 0.
// editor(): the one the text is in. panel() and insertExample: as in app/runner.js.
export function programView({ id, name, text, save, move, goToLine, editor, panel, insertExample }) {
  // It runs as a cell does, though what it showed isn't kept with the file.
  const file = { kind: "python", get source() { return text(); }, outputs: [] };
  let ran = null;   // the text as it was when it last ran

  const folder = () => work.tree.get(id)?.parent ?? null;
  const paths = work.pathsFrom(folder);

  const barButton = el("button", { type: "button", class: "run-all", "data-tip": "Run the file from the top", "data-key": "Shift+Enter", onclick: () => run() }, icon("run"), wordOf("run-file"));
  const host = el("div");
  const output = el("div", { class: "output", "aria-live": "polite" });
  const cell = el("section", { class: "cell current file-cell", "data-kind": "python", "aria-label": "The file, and what it shows" });
  const state = runState(file, cell, { tip: "Clear what the file showed", clear: () => runner.clear(file), numbered: false });
  const stepButton = stepLink(() => runner.stepThrough(file));
  const showState = (running) => { state.show(running); stepButton.hidden = !runner.canStep(file); };
  const foot = el("div", { class: "cell-foot" },
    el("button", { type: "button", class: "run-button", "data-tip": "Run the file from the top", "data-key": "Shift+Enter", onclick: () => run() }, icon("run"), "Run"),
    stepButton, state.words,
    el("span", { class: "run-hint", "aria-hidden": "true" }, el("kbd", {}, "Shift+Enter"), " runs the whole file"),
    state.clearButton);
  cell.append(el("div", { class: "cell-body" }, host, foot, output));

  const runner = codeRunner({
    files: () => work.pythonFiles(id),
    onChanges: (changes) => work.fromPython(engine, changes),
    runButton: barButton, viewOf: () => ({ output, root: cell, foot, editors: [editor()], stepButton, showState }),
    here: () => ({ name: name(), folder: folder(), move }),
    under: (o, container) => (container === output && o.type === "error" ? lineButton(o.text) : null),
    shell: { paths, apart: true, note: "Type a line of Python to try something on the names the file has made. Nothing typed here goes in the file." },
    onRestart: () => { if (file.count) { file.forgotten = true; showState(); } },
    panel, insertExample,
  });
  const { engine, shell } = runner;
  work.usePython(engine, { file: id });
  runner.showStatus("Python starts when you run the file", "none");
  showState();
  const offSettings = onSettings(() => showState());

  const root = el("div", { class: "program" }, cell, shell.root);
  shell.root.addEventListener("focusin", () => engine.start());

  async function run() {
    if (runner.stillRunning()) return;
    const code = text();
    if (file.count) shell.restarted("The file ran again. Names made before this are gone.");
    // The output is what a run is for: it is brought into sight.
    const show = () => { if (output.getBoundingClientRect().bottom > innerHeight - 48) foot.scrollIntoView({ block: "center" }); };
    const done = runner.carryOut(file, async (hears) => {
      await save();
      return engine.runFile({ code, filename: name(), keep: loadSettings().stepThrough }, hears);
    });
    show();
    const { ok, neverRan } = await done;
    if (!neverRan) ran = code;
    if (ok && !file.outputs.length) runner.collect(file, { type: "note", text: "The file ran and showed nothing. A file shows only what it is told to: a value on a line of its own, which a cell in a notebook would show, needs print() here." });
    show();
  }

  // Under an error, the way to its line: the output is at the file's end,
  // which can be a long way from it.
  function lineButton(words) {
    const at = [...words.matchAll(/File "([^"]*)", line (\d+)/g)].findLast((m) => m[1] === name());
    return at && el("p", { class: "missing-actions" }, el("button", { type: "button", onclick: () => goToLine(Number(at[2]) - 1, true) }, `Go to line ${at[2]}`));
  }

  return {
    root, host, paths, run, runner, barButton,
    start: () => engine.start(),
    // The text is different, by the student's hand or another's.
    edited() {
      file.stale = !!file.count && text() !== ran;
      if (file.stale) runner.closeSteps(file);
      showState();
    },
    dispose() {
      offSettings();
      work.leavePython(engine);
      runner.dispose();
    },
  };
}
