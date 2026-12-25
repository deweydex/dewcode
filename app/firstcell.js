// The cell to try in the intro: the first thing on a first visit. It opens with
// the picture its code draws already beside it (style/flower.png, made by
// running that code here), so there is something to see before Python is ready.
//
// It has no Python of its own, which would take as much memory again: it runs
// in the Python of the notebook under it, in names of its own, so that
// nothing it makes is there when that notebook's cells run. Run can be pressed
// before Python is ready, and the words beside it say what is happening.

import { askIn, el, icon } from "./ui.js";
import { createEditor } from "./editor.js";
import { couldNotStart } from "./engine.js";

const PETALS = "7";
const CODE = `import numpy as np
import matplotlib.pyplot as plt

petals = ${PETALS}
angle = np.linspace(0, 2 * np.pi, 1000)
flower = 1 + np.cos(petals * angle)

plt.figure(facecolor="none")
plt.axes(projection="polar").axis("off")
plt.fill(angle, flower, color="#c96d2c")
plt.fill(angle, flower / 2, color="#e9b44c")
plt.show()`;
const SLOW = 400;  // ms a run may take before Run turns into Stop

const WORDS = {
  ready: () => ["Change ", el("b", {}, PETALS), " to another number, then press ", el("b", {}, "Run"), "."],
  waiting: () => ["Python is starting. The first time takes longest."],
  running: () => ["Your code is running."],
  again: () => ["Change the code and press ", el("b", {}, "Run"), " again."],
  failed: () => [couldNotStart()],
};

export function firstCell({ onCarryOn }) {
  let notebook = null;
  let run = null;      // the run in hand, with stop() once it has gone on a while
  let count = 0;
  let waiters = [];    // runs pressed before the notebook had opened

  const words = el("p", { class: "first-words", role: "status" });
  const button = el("button", { type: "button", class: "primary first-run", onclick: () => (run?.stop ? run.stop() : go()) });
  const carryOn = el("button", { type: "button", class: "link-button", hidden: "", onclick: () => onCarryOn(editor.state.doc.toString()) }, "Carry on in my own notebook");
  const output = el("div", { class: "output first-output", "aria-live": "polite" },
    el("img", { src: new URL("../style/flower.png", import.meta.url).href, alt: "What the code draws: a flower with seven orange petals", width: 428, height: 428 }));
  const host = el("div", { class: "cell-editor" });
  const root = el("div", { class: "first-cell" },
    el("div", { class: "first-code" }, host),
    el("div", { class: "first-foot" }, button, words, carryOn),
    output);
  const editor = createEditor({
    parent: host, doc: CODE, language: "python", label: "Python, a cell to try",
    keys: { run: () => go(), runAndNext: () => go(), escape: () => { button.focus(); return true; } },
  });
  // The number to change starts selected, so its line is the one marked, and
  // typing there replaces it.
  const at = CODE.indexOf(PETALS);
  editor.dispatch({ selection: { anchor: at, head: at + PETALS.length } });

  function say(state) {
    root.dataset.state = state;
    words.replaceChildren(...WORDS[state]());
    const stops = state === "running";
    button.replaceChildren(icon(stops ? "stop" : "run"), stops ? "Stop" : "Run");
  }

  function follow(engine) {
    engine.start().then((why) => {
      if (engine === notebook?.engine && !run) say(why ? "failed" : count ? "again" : "ready");
    });
  }

  async function go() {
    if (run) return;
    const mine = run = {};
    const given = () => run !== mine;  // the notebook that was running this has been left
    say("waiting");
    if (!notebook) await new Promise((done) => waiters.push(done));
    const { engine } = notebook;
    const why = await engine.start();
    if (given()) return;
    if (why) { run = null; say("failed"); return; }
    // What the last run showed stays until this one has something to show, so
    // that the picture changes and nothing blinks.
    let shown = false;
    const clear = () => { if (!shown) output.replaceChildren(); shown = true; };
    const slow = setTimeout(() => { mine.stop = () => engine.stop(); say("running"); }, SLOW);
    const { restarted } = await engine.run({ kind: "python", code: editor.state.doc.toString(), number: count + 1, aside: true }, {
      onOutput: (o) => { if (given()) return; clear(); notebook.draw(output, o); },
      onInput: (prompt, answer) => { clear(); askIn(output, prompt, (value) => { notebook.draw(output, { type: "stream", name: "stdout", text: `${prompt}${value}\n` }); answer(value); }); },
    });
    clearTimeout(slow);
    if (given()) return;
    clear();
    run = null;
    if (!restarted) count++;
    carryOn.hidden = false;
    say("again");
  }

  say("ready");
  return {
    root,
    use(next) {
      // The notebook may wait behind the next page, where this code would go
      // on with nothing on show to stop it.
      if (run) notebook?.engine.stop();
      if (notebook) run = null;
      notebook = next;
      if (!next) return;
      follow(next.engine);
      for (const done of waiters) done();
      waiters = [];
    },
  };
}
