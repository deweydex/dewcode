// The cell to try in the band under the mark: the first thing on a first visit.
//
// It has no Python of its own, which would take as much memory again: it runs
// in the Python of the notebook under it, in names of its own, so that
// nothing it makes is there when that notebook's cells run. Run can be pressed
// before Python is ready, and the words beside it say what is happening.

import { el, icon } from "./ui.js";
import { createEditor } from "./editor.js";
import { askIn } from "./notebook.js";

const CODE = 'name = "Sam"\nprint("Hello,", name)';
const SLOW = 400;  // ms a run may take before Run turns into Stop

const WORDS = {
  starting: () => "Python is starting, and the first time takes longest. You can press Run now: your code will run as soon as Python is ready.",
  waiting: () => "Python is still starting. Your code will run when Python is ready.",
  ready: () => "You can also press Shift+Enter to run your code.",
  running: () => "Your code is running.",
  again: () => "Change the code and press Run again.",
  failed: () => (navigator.onLine ? "Python could not start. Press Run to try again."
    : "Your computer is offline, and Python needs the internet to start for the first time. Connect to the internet, then press Run."),
};

export function firstCell({ onCarryOn }) {
  let notebook = null;
  let run = null;      // the run in hand: { stopped }
  let count = 0;
  let waiters = [];    // runs pressed before the notebook had opened

  const words = el("span", { class: "first-words", role: "status" });
  const number = el("span", { class: "cell-count" });
  const button = el("button", { type: "button", class: "primary first-run", onclick: () => (run?.stop ? run.stop() : go()) });
  const output = el("div", { class: "output first-output", "aria-live": "polite" });
  const host = el("div", { class: "cell-editor" });
  const root = el("div", { class: "first-cell" },
    el("div", { class: "first-code" }, host, el("span", { class: "first-kind", "aria-hidden": "true" }, "Python")),
    el("div", { class: "cell-foot" }, button, number, words),
    output,
    el("button", { type: "button", onclick: () => onCarryOn(editor.state.doc.toString()) }, "Carry on in my own notebook"));
  const editor = createEditor({
    parent: host, doc: CODE, language: "python", label: "Python, a cell to try",
    keys: { run: () => go(), runAndNext: () => go(), escape: () => { button.focus(); return true; } },
  });

  function say(state) {
    root.dataset.state = state;
    words.textContent = WORDS[state]();
    const stops = state === "running";
    button.replaceChildren(icon(stops ? "stop" : "run"), stops ? "Stop" : "Run");
  }

  function follow(engine) {
    engine.start().then(() => "ready", () => "failed").then((state) => {
      if (engine === notebook?.engine && !run) say(state === "ready" && count ? "again" : state);
    });
  }

  async function go() {
    if (run) return;
    const mine = run = {};
    const given = () => run !== mine;  // another notebook has taken this one's place
    if (root.dataset.state !== "ready" && root.dataset.state !== "again") say("waiting");
    if (!notebook) await new Promise((done) => waiters.push(done));
    const { engine } = notebook;
    // Python that could not start is given another go.
    const started = await engine.start().catch(() => (given() ? null : engine.restart())).then(() => true, () => false);
    if (given()) return;
    if (!started) { run = null; say("failed"); return; }
    output.replaceChildren();
    const slow = setTimeout(() => { mine.stop = () => engine.stop(); say("running"); }, SLOW);
    const { ok, stopped } = await engine.run({ kind: "python", code: editor.state.doc.toString(), number: count + 1, aside: true }, {
      onOutput: (o) => notebook.draw(output, o),
      onInput: (prompt, answer) => askIn(output, prompt, (value) => { notebook.draw(output, { type: "stream", name: "stdout", text: `${prompt}${value}\n` }); answer(value); }),
    });
    clearTimeout(slow);
    if (given()) return;
    run = null;
    if (!stopped) number.textContent = `[${++count}]`;
    say(ok ? "again" : "ready");
  }

  say("starting");
  return {
    root,
    use(next) {
      if (notebook) run = null;
      notebook = next;
      if (!next) return;
      if (!run) say("starting");
      follow(next.engine);
      for (const done of waiters) done();
      waiters = [];
    },
  };
}
