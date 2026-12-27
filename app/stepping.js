// Stepping through a cell's run. In the panel are the ways to move, every name
// with each value it had, and the code of a function that is too far away to
// be in sight. On the page the line that has just run is marked, with what it
// changed beside it, and what is still to be shown is faint.
//
//   const stepping = steppingView({ run, outputs, editor, output, way, draw, covered, close });
//   panel.append(stepping.root);
//   stepping.go(n);         // to the step n, counted from 0
//   stepping.dispose();     // takes the marks off the page
//
// way: the button that opened this. run: what there is to see at each step
// (steps.js). outputs: all the cell showed, and output: where that is on the
// page. editor: the one its code is in. draw(n): shows the drawing as it was
// after n frames. covered(): whether the panel is over the code, as on a narrow
// window. close() is for a press of Close, or Escape anywhere on the page.
//
// It is a recording of the run there was, so nothing here runs any code. A
// debugger wants to know where to stop before the code runs, when a beginner
// can't say yet; this waits until there is something to wonder about.
//
// In a long notebook a function can be far from the line that calls it, or in
// another cell. The page doesn't go there and back: the reader would lose their
// place at each call. It stays at the line that waits, and the function comes to
// the panel, with its own names.

import { createEditor, markLines } from "./editor.js";
import { INTERACT } from "./formats.js";
import { renderDisplay } from "./outputs.js";
import { outputAt } from "./steps.js";
import { gliding, loadSettings, stepTime } from "./settings.js";
import { el, icon } from "./ui.js";

const MISSING = {
  long: "The run took more steps than there is room to keep, so the ones before the end are missing.",
  clock: "The code reads the clock, and keeping its steps would have changed the time measured. So the steps stop where the clock is first read.",
};
const LONG = 18;       // letters in a value, for only the one it has now to be shown
const MOST = 14;       // values of one name to show,
const BEHIND = 8;      // and how many of those are before the one it has now
const MARKS = 60;      // turns of a loop to mark under the bar
const GLIDE = 600;     // ms the page takes to go to a line
const GAP = 24;        // px between a line and the edge of what is in sight
const number = (n) => n.toLocaleString("en");
const short = (text) => (text.length > 28 ? `${text.slice(0, 27)}\u2026` : text);
const made = (value) => /^(function|class|module)$/.test(value);   // by def, say, and with no value to follow

export function steppingView({ run, outputs, editor, output, way, draw, covered, close }) {
  const total = run.count;
  const cutShort = !!run.at(total - 1).missing;   // the last is then not the next step, but how it ended
  let n = -1;
  let playing = 0;         // what will bring the next step, while it plays
  let following = true;    // whether the page goes where the line is, or the reader has scrolled away while it plays

  const move = (words, name, key, act, kind) => el("button", { type: "button", class: `step-button ${kind}`, "data-key": key, "data-tip": words === "Next" ? "On to the next line" : "Back to the line before", onclick: act }, words === "Next" ? words : null, icon(name), words === "Next" ? null : words);
  const backButton = move("Back", "step-back", "\u2190", () => user(n - 1), "");
  const nextButton = move("Next", "step-on", "\u2192", () => user(n + 1), "main");
  const playButton = el("button", { type: "button", class: "step-button step-play", "aria-label": "Play", "data-tip": "Play", onclick: () => (playing ? pause() : play()) }, icon("run"));
  const slider = el("input", { type: "range", class: "step-at", min: "0", max: String(total - 1), step: "1", "aria-label": "Step", oninput: () => user(Number(slider.value)) });
  const marks = el("div", { class: "step-marks", "aria-hidden": "true" }, ...(run.turns.length > MARKS ? [] : run.turns).map((at) => el("i", { style: `left: ${(100 * at) / (total - 1)}%` })));
  const count = el("span", {});
  const turn = el("span", {});
  const controls = el("div", { class: "step-controls" },
    el("div", { class: "step-head" }, el("h2", { class: "pane-title" }, "Step through"),
      el("button", { type: "button", class: "quiet step-close", "data-tip": "Back to the whole cell", "data-key": "Esc", onclick: close }, icon("close"), "Close")),
    slider, marks, el("p", { class: "step-count" }, count, turn),
    el("div", { class: "step-buttons" }, backButton, nextButton, playButton));

  const problem = el("p", { class: "step-error" });
  const missing = el("p", { class: "panel-note" });
  const names = el("div", { class: "step-names" });
  const said = el("p", { class: "visually-hidden", "aria-live": "polite" });
  const root = el("div", { class: "stepping", role: "group", "aria-label": "Stepping through the cell", onkeydown: keys },
    controls, el("div", { class: "step-body" }, problem, missing, names, said));
  const { box: soFar, show: showOutput } = outputSoFar(outputs);
  output.after(soFar);
  way.setAttribute("aria-expanded", "true");

  // ------------------------------------------------------------ moving

  // The reader has asked for this step, so the page goes to it too.
  function user(to) {
    pause();
    following = true;
    go(to);
  }

  function play() {
    following = true;
    if (n === total - 1) go(0);
    const next = () => {
      const glides = go(n + 1);
      if (n === total - 1) pause();
      else playing = setTimeout(next, stepTime(loadSettings().stepPace) + (glides ? GLIDE : 0));   // to be there before the line after it
    };
    playing = setTimeout(next, stepTime(loadSettings().stepPace));
    showPlay();
  }

  function pause() {
    clearTimeout(playing);
    playing = 0;
    showPlay();
  }

  function showPlay() {
    const label = playing ? "Pause" : "Play";
    if (playButton.getAttribute("aria-label") === label) return;
    playButton.replaceChildren(icon(playing ? "pause" : "run"));
    playButton.setAttribute("aria-label", label);
    playButton.dataset.tip = label;
  }

  // The arrows, Home and End are the browser's own on a slider, and these.
  function keys(e) {
    if (e.key === "Escape") close();
    else if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest(".cm-editor")) return;
    else if (e.key === " " && !e.target.matches("button")) playButton.click();
    else if (e.target.matches("input")) return;
    else if (e.key === "ArrowLeft") user(n - 1);
    else if (e.key === "ArrowRight") user(n + 1);
    else if (e.key === "Home") user(0);
    else if (e.key === "End") user(total - 1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  // Escape closes it wherever the keyboard is, but for what has an Escape of its
  // own: a menu, a window, a panel, another cell being written in.
  function escape(e) {
    if (e.key !== "Escape" || e.defaultPrevented || !editor.dom.offsetParent) return;
    const code = e.target.closest(".cm-editor");
    if (e.target.closest(".menu, dialog, .panel") || (code && code !== editor.dom)) return;
    close();
  }

  // Reading elsewhere while it plays is not to be pulled back at the next line.
  function scrolls(e) {
    if (!playing || root.contains(e.target)) return;
    if (e.type !== "keydown" || /^(Page|Arrow|Home|End)/.test(e.key)) following = false;
  }
  const listening = new AbortController();
  const { signal } = listening;
  document.addEventListener("keydown", escape, { signal });
  for (const type of ["wheel", "touchmove", "keydown"]) document.addEventListener(type, scrolls, { signal, passive: true });
  document.addEventListener("mousedown", (e) => { if (e.target === document.documentElement) scrolls(e); }, { signal });   // on the scroll bar

  // ------------------------------------------------------------ a step

  // Gives whether the page is gliding to the line.
  function go(to) {
    const next = Math.max(0, Math.min(total - 1, to));
    if (next === n) return false;
    const opening = n < 0;
    n = next;
    const step = run.at(n);

    slider.value = String(n);
    count.textContent = step.missing ? "The end" : `Step ${number(n + 1)} of ${number(cutShort ? total - 1 : total)}`;
    turn.textContent = !step.turn ? "" : `Turn ${number(step.turn.n)}${step.turn.of === null ? "" : ` of ${number(step.turn.of)}`}`;
    slider.setAttribute("aria-valuetext", [count.textContent, turn.textContent].filter(Boolean).join(", "));
    backButton.setAttribute("aria-disabled", String(n === 0));   // and it keeps the keyboard
    nextButton.setAttribute("aria-disabled", String(n === total - 1));

    const here = inPage(step);
    const now = [step.lines && [...step.lines, lineClass(step), beside(step)]].filter(Boolean);
    markLines(editor, [...step.waiting.map((lines) => [...lines, "step-waits"]), ...(step.elsewhere ? [] : now)]);
    problem.textContent = step.error || "";
    missing.textContent = step.missing ? `${MISSING[step.missing]} ${step.error ? "The code stopped here." : "These are the values at the end."}` : "";
    showNames(step, here);
    showOutput(step, n ? run.at(n - 1) : undefined);
    if (run.draws) draw(step.drawn);
    if (!playing) said.textContent = inWords(step);
    return following && bringIntoSight(step, here, opening);
  }

  const lineClass = ({ error, test }) => `step-line${error ? " bad" : ""}${test === null || test === undefined ? "" : test ? " was-true" : " was-false"}`;

  // What the line changed, in a few words to go beside it.
  function beside({ tables }) {
    const is = (value) => (made(value) ? `a ${value}` : short(value));
    const words = tables.flatMap(({ rows, back }) => [
      ...rows.filter((row) => row.changed).map(({ name, value, was }) => `${name} is ${is(value)}${was ? `, was ${short(was)}` : ""}`),
      ...(back !== null ? [`gives back ${short(back)}`] : [])]);
    return words.slice(0, 2).join("; ") + (words.length > 2 ? "\u2026" : "");
  }

  // ------------------------------------------------------------ the page

  // What can be seen of the page, between the bar and the foot of the window.
  const sight = () => ({ top: (document.querySelector(".bar")?.getBoundingClientRect().bottom || 0) + GAP, bottom: innerHeight - GAP });

  // Where these lines of the cell are, known for those far out of sight too.
  function placeOf(lines) {
    const { doc } = editor.state;
    const at = lines.map((line) => editor.lineBlockAt(doc.line(Math.min(line, doc.lines)).from));
    return { top: editor.documentTop + Math.min(...at.map(({ top }) => top)), bottom: editor.documentTop + Math.max(...at.map(({ bottom }) => bottom)) };
  }

  // The lines to have in sight: the one that has run, and for one in a
  // function, all of that and the lines that wait for it.
  const needed = ({ lines, waiting, tables }) => (tables.length > 1 ? [...tables.at(-1).lines, ...waiting.flat()] : lines);

  // Whether the line can be followed on the page.
  function inPage(step) {
    if (step.elsewhere || covered()) return false;
    if (step.tables.length === 1) return true;
    const { top, bottom } = placeOf(needed(step));
    const { top: from, bottom: to } = sight();
    return bottom - top <= to - from;
  }

  // The page keeps still for as long as the line is in sight, and starts with
  // the whole cell there if there is room for it.
  function bringIntoSight(step, here, opening) {
    const lines = here ? needed(step) : step.waiting.at(-1) || (step.elsewhere ? null : step.lines);
    const { top, bottom } = sight();
    const room = bottom - top;
    window.scrollTo({ top: scrollY, behavior: "instant" });   // stops a glide to the step before, which would carry the page on past this one
    const at = lines && placeOf(lines);
    const seen = !at || (at.top >= top && at.bottom <= bottom);
    if (covered() || (seen && !opening)) return false;
    const code = editor.dom.getBoundingClientRect();
    const end = soFar.getBoundingClientRect().bottom || code.bottom;
    let off = 0;
    if (code.height <= room) off = code.top < top ? code.top - top : Math.min(Math.max(0, end - bottom), code.top - top);
    else if (!seen) off = at.top - top - Math.max(0, Math.min(room / 3, room - (at.bottom - at.top)));   // with room under it for the lines to come
    if (Math.abs(off) < 1) return false;
    const how = gliding();
    window.scrollBy({ top: off, behavior: how });
    return how === "smooth";
  }

  // ------------------------------------------------------------ the names

  const heading = (words, from, ...more) => el("div", { class: "step-heading" }, el("h3", {}, words), from ? el("span", {}, `from ${from}`) : null, ...more);

  // The function that is running first, then those that wait for it, and the
  // cell's names last.
  function showNames(step, here) {
    const { tables: [cell, ...calls], between } = step;
    const inner = calls.at(-1);
    const code = !here && (inner || covered()) && step.lines && codeOf(inner, step);
    names.replaceChildren(...[
      ...calls.toReversed().map((call) => el("section", {},
        heading(`In ${call.title}`, call.from, call.done === null ? null : el("button", { type: "button", class: "link-button", "data-tip": "On to the line after the call", onclick: () => jump(call.done) }, `Finish ${call.title}`)),
        code && call === inner ? code : null, ...rowsOf(call))),
      between ? el("p", { class: "panel-note" }, `And ${between} more ${between === 1 ? "call" : "calls"}`) : null,
      el("section", {}, inner ? heading("In the cell") : null, code && !inner ? code : null, ...rowsOf(cell)),
    ].filter(Boolean));
    if (code) bringLine(code, step);
    // Where they are more than there is room for, what is new is to be seen.
    const news = names.firstElementChild.querySelector(".step-value.new");
    if (inner) names.scrollTop = 0;
    if (!news) return;
    const at = news.getBoundingClientRect();
    const box = names.getBoundingClientRect();
    const top = code ? code.getBoundingClientRect().bottom : box.top;
    if (at.bottom > box.bottom) names.scrollTop += at.bottom - box.bottom + GAP / 2;
    else if (at.top < top) names.scrollTop -= top - at.top + GAP / 2;
  }

  // To a value, or out of a function. What was pressed is drawn afresh there,
  // so the keyboard goes to Next.
  function jump(to) {
    user(to);
    nextButton.focus({ preventScroll: true });
  }

  const rowsOf = ({ rows, back }) => [...rows.filter(({ value }) => !made(value)).map(rowOf),
    back === null ? null : el("div", { class: "step-name" }, el("i", {}, "gives back"), el("div", { class: "step-values" }, el("span", { class: "step-value now new" }, back)))];

  // A name, and the values it has in the run, in their order. What it was
  // before the cell ran, in an earlier run of it say, goes once it has another.
  function rowOf({ name, changed, inside: deep, values, now }) {
    let shown = values.map((_, i) => i).filter((i) => values[i][1] !== null && (values[i][0] >= 0 || i === now));
    if (shown.some((i) => values[i][1].length > LONG)) shown = [now];
    const at = shown.indexOf(now);
    const first = shown.length > MOST ? Math.max(0, Math.min(at - BEHIND, shown.length - MOST)) : 0;
    const some = shown.slice(first, first + MOST);
    const gap = (there, when) => (there ? el("span", { class: `step-value ${when}` }, "\u2026") : null);
    return el("div", { class: "step-name", "data-name": name }, el("b", {}, name), el("div", { class: "step-values" },
      gap(first > 0, "past"),
      ...some.map((i) => {
        const [step, value] = values[i];
        const when = i === now ? `now${changed ? " new" : ""}` : i < now ? "past" : "later";
        if (step < 0) return el("span", { class: `step-value ${when}`, "aria-current": i === now ? "true" : null, "data-tip": "From before the cell ran" }, value);
        return el("button", { type: "button", class: `step-value ${when}`, "aria-current": i === now ? "true" : null, onclick: () => jump(step) }, value);
      }),
      gap(first + MOST < shown.length, "later"),
      deep ? el("small", {}, "changed further in") : null));
  }

  // The lines of a function, or of the cell itself where the panel covers it.
  const editors = new Map();   // the code, and the line it is from -> an editor to read it in
  function codeOf(call, step) {
    const code = call ? call.code : { source: editor.state.doc.toString(), title: "the cell" };
    const [first, last] = call ? call.lines : [1, Infinity];
    const key = `${first} ${code.title} ${code.source}`;
    if (!editors.has(key)) {
      const lines = code.source.split("\n").slice(first - 1, last);
      const indent = /^\s*/.exec(lines[0])[0];   // a method's, say
      const doc = lines.map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line)).join("\n");
      editors.set(key, { first, view: createEditor({ parent: el("div", { class: "step-code" }), doc, language: "python", readOnly: true, matches: false, from: first, label: `The code of ${call?.title || code.title}` }) });
    }
    const { view } = editors.get(key);
    markLines(view, [[...step.lines.map((line) => line - first + 1), lineClass(step)]]);   // what it changed is right under it
    return view.dom.parentNode;
  }
  function bringLine(box, step) {
    const { first, view } = [...editors.values()].find((one) => one.view.dom.parentNode === box);
    const at = view.lineBlockAt(view.state.doc.line(step.lines[0] - first + 1).from);
    const { scrollTop, clientHeight } = view.scrollDOM;
    if (at.top < scrollTop || at.bottom > scrollTop + clientHeight) view.scrollDOM.scrollTop = at.top - clientHeight / 3;
  }

  // What a screen reader hears of a step: the line, and what is different.
  function inWords({ lines, elsewhere: code, tables, error, test, missing: why, turn: round }) {
    const changes = tables.flatMap(({ title, rows, back }) => [
      ...rows.filter((row) => row.changed).map(({ name, value }) => `${name} is ${value ?? "gone"}${title ? `, in ${title}` : ""}`),
      ...(back !== null ? [`${title} gives back ${back}`] : [])]);
    return [why ? "The end" : null, lines ? `Line ${lines[0]}${code ? ` of ${code.title}` : ""}` : null, round ? `Turn ${round.n}` : null, error, test === null ? null : `The test was ${test ? "true" : "false"}`, ...changes].filter(Boolean).join(". ");
  }

  return {
    root, go,
    focus: () => nextButton.focus({ preventScroll: true }),
    dispose() {
      pause();
      listening.abort();
      markLines(editor, []);
      for (const { view } of editors.values()) view.destroy();
      soFar.remove();
      way.removeAttribute("aria-expanded");
    },
  };
}

// What the cell showed, in its place and as large as it was, with what is
// still to come faint.
function outputSoFar(outputs) {
  const box = el("div", { class: "output step-output" });
  let parts = null;
  function show(step, before) {
    const now = outputAt(outputs, step, before);
    if (!parts) {
      parts = now.map(({ output: o }) => {
        if (o.type === "stream") return el("pre", { class: "stream", "data-name": o.name }, el("span", {}), el("mark", {}), el("span", { class: "step-later" }));
        const words = o.type === "note" ? o.text : o.data?.[INTERACT] ? "The controls interact() made are here once you press Close." : null;
        return words ? el("p", { class: "note" }, words) : renderDisplay(o.data || {}, { metadata: o.metadata });
      });
      box.append(...parts);
    }
    now.forEach((part, i) => {
      if ("old" in part) {
        [part.old, part.new, part.later].forEach((text, which) => { if (parts[i].children[which].textContent !== text) parts[i].children[which].textContent = text; });
      } else {
        parts[i].classList.toggle("step-new", part.isNew);
        parts[i].classList.toggle("step-later", part.isLater);
      }
    });
  }
  return { box, show };
}
