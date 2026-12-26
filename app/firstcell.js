// The cell to try in the intro: the first thing on a first visit. There are a
// few things to choose from (firstexamples.js), each with a picture that its
// code drew beside it, so there is something to see before Python is ready.
//
// What a turtle draws, and a chart that changes, plays there beside the code:
// this has an easel of its own (easel.js), as the canvas has.
//
// It has no Python of its own, which would take as much memory again: it runs
// in the Python of the notebook under it, in names of its own, so that
// nothing it makes is there when that notebook's cells run. Run can be pressed
// before Python is ready, and the words beside it say what is happening.

import { askIn, el, icon } from "./ui.js";
import { createEditor } from "./editor.js";
import { couldNotStart } from "./engine.js";
import { easelView } from "./easel.js";
import { EXAMPLES, premise } from "./firstexamples.js";

const SLOW = 400;  // ms a run may take before Run turns into Stop

const WORDS = {
  ready: ({ ask, change, to }) => [ask, " Change ", el("b", {}, change), " to ", el("b", {}, to), " and press ", el("b", {}, "Run"), "."],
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
  let example = EXAMPLES[0];
  const typed = new Map();   // what the student has made of each, for coming back to

  const words = el("p", { class: "first-words", role: "status" });
  const button = el("button", { type: "button", class: "primary first-run", onclick: () => (run?.stop ? run.stop() : go()) });
  const carryOn = el("button", { type: "button", class: "link-button", hidden: "", onclick: () => onCarryOn(example, editor.state.doc.toString()) }, "Carry on in my own notebook");
  const easel = easelView({ tell: (event) => notebook?.engine.tell(event), hurry: (on) => notebook?.engine.hurry(on), squares: false });
  const output = el("div", { class: "output first-output", "aria-live": "polite" });
  const choices = el("div", { class: "first-choices", role: "group", "aria-label": "Choose something to try" },
    ...EXAMPLES.map((one) => el("button", { type: "button", "aria-pressed": "false", onclick: () => choose(one) }, one.name)));
  const about = el("div", { class: "first-about", tabindex: "0", role: "region", "aria-label": "About this program" });
  const host = el("div", { class: "cell-editor" });
  const root = el("div", { class: "first-cell" }, choices, about,
    el("div", { class: "first-code" }, host),
    el("div", { class: "first-foot" }, button, words, carryOn),
    output);
  let editor = null;

  // The picture its code drew, and the number to change selected, so its line
  // is the one marked, and typing there replaces it.
  function choose(next) {
    if (editor) typed.set(example, editor.state.doc.toString());
    if (run?.began) notebook?.engine.stop();
    run = null;
    example = next;
    EXAMPLES.forEach((one, i) => choices.children[i].setAttribute("aria-pressed", String(one === example)));
    about.replaceChildren(...premise(example).map((words) => el("p", {}, words)));
    about.scrollTop = 0;
    const doc = typed.get(example) ?? example.code;
    editor?.destroy();
    editor = createEditor({
      parent: host, doc, language: "python", label: "Python, a cell to try", matches: false,
      keys: { run: () => go(), runAndNext: () => go(), escape: () => { button.focus(); return true; } },
    });
    if (doc === example.code) {
      const at = doc.indexOf(`= ${example.change}\n`) + 2;
      editor.dispatch({ selection: { anchor: at, head: at + example.change.length } });
    }
    output.replaceChildren(el("img", { src: new URL(`../style/first/${example.id}.png`, import.meta.url).href, alt: example.shows, class: "first-still" }));
    say("ready");
  }

  function say(state) {
    root.dataset.state = state;
    words.replaceChildren(...WORDS[state](example));
    runOrStop();
  }

  const runOrStop = () => button.replaceChildren(icon(run?.stop ? "stop" : "run"), run?.stop ? "Stop" : "Run");

  function follow(engine) {
    engine.start().then((why) => {
      if (engine === notebook?.engine && !run) say(why ? "failed" : count ? "again" : "ready");
    });
  }

  async function go() {
    if (run) return;
    const mine = run = {};
    const given = () => run !== mine;  // the notebook that was running this has been left
    const starting = setTimeout(() => say("waiting"));   // a Python that is ready answers before this
    if (!notebook) await new Promise((done) => waiters.push(done));
    const { engine } = notebook;
    const why = await engine.start();
    clearTimeout(starting);
    if (given()) return;
    if (why) { run = null; say("failed"); return; }
    // What the last run showed stays until this one has something to show, so
    // that the picture changes and nothing blinks.
    let shown = false;
    const clear = () => { if (!shown) output.replaceChildren(); shown = true; };
    mine.began = true;
    say("running");
    const slow = setTimeout(() => { mine.stop = () => engine.stop(); runOrStop(); }, SLOW);
    const { restarted } = await engine.run({ kind: "python", code: editor.state.doc.toString(), number: count + 1, aside: true }, {
      onOutput: (o) => {
        // Some of these only end with Stop, which is no fault.
        if (given() || o.ename === "KeyboardInterrupt") return;
        if (o.type === "draw") {
          if (!shown || !output.contains(easel.around)) { clear(); output.append(easel.around); }
          easel.take(o, mine);
          return;
        }
        if (o.drawing && shown && output.contains(easel.around)) { easel.pictured(o.data["text/plain"]); return; }
        clear();
        notebook.draw(output, o);
      },
      onInput: (prompt, answer) => { clear(); askIn(output, prompt, (value) => { notebook.draw(output, { type: "stream", name: "stdout", text: `${prompt}${value}\n` }); answer(value); }); },
    });
    clearTimeout(slow);
    if (given()) return;
    easel.ended();
    clear();
    run = null;
    if (!restarted) count++;
    carryOn.hidden = false;
    say("again");
  }

  choose(example);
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
