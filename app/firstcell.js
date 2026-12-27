// The cell to try in the intro: the first thing on a first visit. There are a
// few things to choose from (firstexamples.js), each with a picture that its
// code drew beside it, so there is something to see before Python is ready.
//
// Each is a small lesson, in the order a student learns from code best: read
// what this is, guess, run, find out what happened and why, then change a
// number. So the first run needs nothing changed, and what happened is said
// only after a run, or there would be nothing to guess.
//
// What a turtle draws, and a chart that changes, plays there beside the code:
// this has an easel of its own (easel.js), as the canvas has. Here the picture
// is most of the page, so a drawing fills the room there is.
//
// It has no Python of its own, which would take as much memory again: it runs
// in the Python of the notebook under it, in names of its own, so that
// nothing it makes is there when that notebook's cells run. Run can be pressed
// before Python is ready, and the words beside it say what is happening.

import { askIn, el, icon } from "./ui.js";
import { createEditor } from "./editor.js";
import { couldNotStart } from "./engine.js";
import { easelView } from "./easel.js";
import { isDark, onDark } from "./settings.js";
import { EXAMPLES, TURTLE } from "./firstexamples.js";

const SLOW = 400;  // ms a run may take before Run turns into Stop

const FILL = { largest: 3, least: 420 };  // the programs draw within 210 steps of the middle (easel.js)

const theRun = () => el("b", {}, "Run");

// What the student has the example's number at, in code that begins as the
// example does up to there; null where the code has become something else.
function numberIn({ code: given, change }, code) {
  const upTo = given.slice(0, given.indexOf(` = ${change}\n`) + 3);
  return code.startsWith(upTo) ? code.slice(upTo.length).split("\n")[0].trim() : null;
}

// What there is to say about a run, which is only about that one: nothing, if
// the student has gone their own way.
function lesson(example, code) {
  const number = numberIn(example, code);
  if (number === example.change) return { happened: example.after, next: example.ask };
  return { happened: number === example.to ? example.answer : null, next: null };
}

const WORDS = {
  ready: ({ guess }) => [el("p", {}, el("b", {}, "Take a guess. "), guess), el("p", {}, "Then press ", theRun(), " and find out.")],
  waiting: () => [el("p", {}, "Python is starting. The first time takes longest.")],
  running: ({ guess }, code, first) => [el("p", {}, "Your code is running."), first && el("p", {}, guess)].filter(Boolean),
  again: (example, code) => {
    const { happened, next } = lesson(example, code);
    return [
      happened && el("p", {}, el("b", {}, "What happened? "), happened),
      next
        ? el("p", {}, el("b", {}, "Your turn. "), next, " Change ", el("b", { class: "first-change" }, example.change), " to ", el("b", { class: "first-to" }, example.to), " and press ", theRun(), " again.")
        : el("p", {}, "Now change anything you like, and press ", theRun(), " again."),
    ].filter(Boolean);
  },
  wrong: () => [el("p", {}, "Something in the code went wrong. Read what Python says about it, change the code, and press ", theRun(), " again.")],
  failed: () => [el("p", {}, couldNotStart())],
};

export function firstCell({ onCarryOn }) {
  let notebook = null;
  let run = null;      // the run in hand, with stop() once it has gone on a while
  let count = 0;
  let waiters = [];    // runs pressed before the notebook had opened
  let example = EXAMPLES[0];
  const typed = new Map();   // what the student has made of each, for coming back to

  const words = el("div", { class: "first-words", role: "status" });
  const button = el("button", { type: "button", class: "primary first-run", onclick: () => (run?.stop ? run.stop() : go()) });
  const carryOn = el("button", { type: "button", class: "link-button", hidden: "", onclick: () => onCarryOn(toKeep()) }, "Carry on in my own notebook");
  const easel = easelView({ tell: (event) => notebook?.engine.tell(event), hurry: (on) => notebook?.engine.hurry(on), squares: false, fill: FILL });
  const output = el("div", { class: "output first-output", "aria-live": "polite" });
  const choices = el("div", { class: "first-choices", role: "group", "aria-label": "Choose something to try" },
    ...EXAMPLES.map((one) => el("button", { type: "button", "aria-pressed": "false", onclick: () => choose(one) }, one.name)));
  const title = el("h2", { class: "first-title" });
  const about = el("p", { class: "first-about" });
  const story = el("div", { class: "first-story", role: "group", "aria-label": "About this program" }, title, about, el("p", {}, TURTLE), words);
  // The keyboard can scroll it, where there is more of it than there is room.
  const scrolls = () => { if (story.scrollHeight > story.clientHeight) story.tabIndex = 0; else story.removeAttribute("tabindex"); };
  new ResizeObserver(scrolls).observe(story);
  const host = el("div", { class: "cell-editor" });
  const root = el("div", { class: "first-cell" }, choices, story,
    el("div", { class: "first-foot" }, button, carryOn),
    el("div", { class: "first-code" }, host),
    output);
  let editor = null;

  // The picture its code drew, and the number to change selected, so typing
  // there replaces it.
  function choose(next) {
    if (editor) typed.set(example, editor.state.doc.toString());
    if (run?.began) notebook?.engine.stop();
    run = null;
    example = next;
    EXAMPLES.forEach((one, i) => choices.children[i].setAttribute("aria-pressed", String(one === example)));
    title.textContent = example.title;
    about.textContent = example.about;
    const doc = typed.get(example) ?? example.code;
    editor?.destroy();
    editor = createEditor({
      parent: host, doc, language: "python", label: "Python, a cell to try", matches: false,
      keys: { run: () => go(), runAndNext: () => go(), escape: () => { button.focus(); return true; } },
    });
    // A browser puts the cursor at the top of what the keyboard comes to, and the
    // editor puts it back only if it hears of that at once. While Python starts it
    // may not, and typing would land above the code. So put it back here.
    const mine = editor;
    mine.contentDOM.addEventListener("focus", () => mine.focus());
    if (doc === example.code) toChange();
    showStill();
    say("ready");
  }

  // The picture there is before a run, whose words are in the page's own ink.
  function showStill() {
    const file = `../style/first/${example.id}${isDark() ? "-dark" : ""}.png`;
    output.replaceChildren(el("img", { src: new URL(file, import.meta.url).href, alt: example.shows, class: "first-still" }));
  }
  onDark(() => { if (output.querySelector(".first-still")) showStill(); });

  // For a notebook of the student's own: the code, and what the page says about
  // it, as Markdown. Code that has become something else goes without.
  function toKeep() {
    const code = editor.state.doc.toString();
    if (numberIn(example, code) === null) return { code };
    const { happened, next } = lesson(example, code);
    return {
      code, name: example.name,
      before: `# ${example.title}\n\n${example.about}\n\n${TURTLE}\n\n**Take a guess.** ${example.guess}`,
      after: [happened && `**What happened?** ${happened}`, next && `**Your turn.** ${next} Change **${example.change}** to **${example.to}** and run the code again.`].filter(Boolean).join("\n\n"),
    };
  }

  // The same place in what the student has made of it: all before it is as it was.
  // It is in the first few lines, so only the code goes back up, and not the page.
  function toChange() {
    const at = example.code.indexOf(` = ${example.change}\n`) + 3;
    editor.dispatch({ selection: { anchor: at, head: at + example.change.length } });
    host.scrollTop = 0;
  }

  function say(state) {
    const code = editor.state.doc.toString();
    const fromTop = state === "ready" || root.dataset.state === "again";
    root.dataset.state = state;
    words.replaceChildren(...WORDS[state](example, code, numberIn(example, code) === example.change));
    // Where the story is longer than its room, what happened takes all of it.
    words.style.minHeight = "";
    const long = state === "again" && story.scrollHeight > story.clientHeight;
    if (long) words.style.minHeight = `${story.clientHeight}px`;
    if (long) story.scrollTop = words.offsetTop - story.offsetTop;
    else if (fromTop) story.scrollTop = 0;
    scrolls();
    if (state === "again" && lesson(example, code).next) toChange();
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
    let wrong = false;
    mine.began = true;
    say("running");
    const slow = setTimeout(() => { mine.stop = () => { mine.stopped = true; engine.stop(); }; runOrStop(); }, SLOW);
    const { restarted } = await engine.run({ kind: "python", code: editor.state.doc.toString(), number: count + 1, aside: true }, {
      onOutput: (o) => {
        // Some of these only end with Stop, which is no fault.
        if (given() || o.ename === "KeyboardInterrupt" || mine.stopped && o.type === "error") return;
        if (o.type === "draw") {
          if (!shown || !output.contains(easel.around)) { clear(); output.append(easel.around); }
          easel.take(o, mine);
          return;
        }
        if (o.drawing && shown && output.contains(easel.around)) { easel.pictured(o.data["text/plain"]); return; }
        clear();
        wrong ||= o.type === "error";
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
    say(wrong ? "wrong" : "again");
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
