// Stepping through a cell's run: the code with the line that has just run
// marked, and under it the names, what was printed and, on the canvas, the
// drawing, all as they were then. The buttons are a music player's, and stand
// where Run was.
//
//   const stepping = steppingView({ run, outputs, editor, draw, close });
//   foot.after(stepping.root);
//   stepping.go(n);         // to the step n, counted from 0
//   stepping.dispose();     // takes the marks off the code
//
// run: what there is to see at each step (steps.js). outputs: all the cell
// showed. editor: the one its code is in. draw(n): shows the drawing as it was
// after n frames. close() is for a press of Close, or Escape anywhere on the page.
//
// It is a recording of the run there was, so nothing here runs any code. A
// debugger wants to know where to stop before the code runs, when a beginner
// can't say yet; this waits until there is something to wonder about.

import { createEditor, markLines } from "./editor.js";
import { INTERACT } from "./formats.js";
import { renderDisplay } from "./outputs.js";
import { outputAt } from "./steps.js";
import { gliding, loadSettings, updateSettings } from "./settings.js";
import { el, icon } from "./ui.js";

const SLOWEST = 3000;   // ms from one step to the next as it plays, and
const FASTEST = 30;
const msFor = (pace) => SLOWEST * (FASTEST / SLOWEST) ** (pace / 100);   // each part of the way is as many times faster

const MISSING = {
  long: "This code took more steps than there is room to keep, so the ones before this are missing.",
  clock: "This code reads the clock, and keeping its steps would have changed the time it measured. So they stop where it first does.",
};
const number = (n) => n.toLocaleString("en");

export function steppingView({ run, outputs, editor, draw, close }) {
  const total = run.count;
  const cutShort = !!run.at(total - 1).missing;   // the last is then not the next step, but how it ended
  let n = -1;
  let playing = 0;    // what will bring the next step, while it plays

  const move = (name, tip, key, act) => el("button", { type: "button", class: "step-button", "aria-label": tip, "data-tip": tip, "data-key": key, onclick: act }, icon(name));
  const by = (to) => () => { pause(); go(to()); };
  const firstButton = move("step-first", "First step", "Home", by(() => 0));
  const backButton = move("step-back", "Back a step", "\u2190", by(() => n - 1));
  const onButton = move("step-on", "Forward a step", "\u2192", by(() => n + 1));
  const lastButton = move("step-last", "Last step", "End", by(() => total - 1));
  const playButton = move("run", "Play", null, () => (playing ? pause() : play()));
  playButton.classList.add("step-play");

  const slider = el("input", { type: "range", class: "step-at", min: "0", max: String(total - 1), step: "1", "aria-label": "Step", oninput: () => { pause(); go(Number(slider.value)); } });
  const count = el("span", { class: "step-count" });
  const pace = el("input", { type: "range", min: "0", max: "100", step: "5", value: String(loadSettings().stepPace), "aria-label": "How fast it plays", oninput: () => {
    updateSettings({ stepPace: Number(pace.value) });
    sayPace();
    if (playing) { clearTimeout(playing); later(); }
  } });
  const sayPace = () => pace.setAttribute("aria-valuetext", `A step every ${(msFor(Number(pace.value)) / 1000).toFixed(2)} seconds`);
  sayPace();

  const problem = el("p", { class: "step-error" });
  const missing = el("p", { class: "note" });
  const where = el("p", { class: "step-where" });
  const elsewhere = el("div", { class: "step-elsewhere", hidden: "" }, where);
  const names = el("div", { class: "step-names" });
  const output = el("div", { class: "output" });
  const soFar = el("div", {}, el("p", { class: "step-caption" }, "Shown so far"), output);
  const said = el("p", { class: "visually-hidden", "aria-live": "polite" });
  const shown = el("div", { class: "step-shown" }, problem, missing, elsewhere, el("div", { class: "step-sides" }, names, outputs.some(({ type }) => type !== "error") ? soFar : null));
  const root = el("div", { class: "stepping", role: "group", "aria-label": "Stepping through this cell", onkeydown: keys },
    el("div", { class: "step-row" }, slider, count),
    el("div", { class: "step-row" },
      el("div", { class: "step-moves" }, firstButton, backButton, playButton, onButton, lastButton),
      el("button", { type: "button", class: "step-close", "data-tip": "Back to the cell and all it showed", onclick: close }, icon("close"), "Close", el("kbd", { "aria-hidden": "true" }, "Esc")),
      el("label", { class: "step-pace" }, el("span", { "aria-hidden": "true" }, "Slower"), pace, el("span", { "aria-hidden": "true" }, "Faster"))),
    shown, said);

  // ------------------------------------------------------------ playing

  function later() {
    playing = setTimeout(() => {
      go(n + 1);
      if (n === total - 1) pause(); else later();
    }, msFor(Number(pace.value)));
  }

  function play() {
    if (n === total - 1) go(0);
    later();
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
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest(".cm-editor")) return;
    const onSlider = e.target.matches("input");
    if (e.key === " " && !e.target.matches("button")) playButton.click();
    else if (onSlider) return;
    else if (e.key === "ArrowLeft") backButton.click();
    else if (e.key === "ArrowRight") onButton.click();
    else if (e.key === "Home") firstButton.click();
    else if (e.key === "End") lastButton.click();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  // Escape closes it wherever the keyboard is, but for what has an Escape of its
  // own: a menu, a window, a panel, another cell being written in.
  function escape(e) {
    if (e.key !== "Escape" || e.defaultPrevented || !root.offsetParent) return;
    const code = e.target.closest(".cm-editor");
    if (e.target.closest(".menu, dialog, .panel") || (code && code !== editor.dom && !root.contains(code))) return;
    close();
  }
  document.addEventListener("keydown", escape);

  // ------------------------------------------------------------ a step

  function go(to) {
    const next = Math.max(0, Math.min(total - 1, to));
    if (next === n) return;
    n = next;
    const step = run.at(n);
    const before = n ? run.at(n - 1) : undefined;

    slider.value = String(n);
    const last = cutShort ? total - 1 : total;
    count.textContent = step.missing ? "The end" : `Step ${number(n + 1)} of ${number(last)}`;
    slider.setAttribute("aria-valuetext", count.textContent);
    for (const button of [firstButton, backButton]) button.setAttribute("aria-disabled", String(n === 0));   // and it keeps the keyboard
    for (const button of [onButton, lastButton]) button.setAttribute("aria-disabled", String(n === total - 1));

    markCode(step);
    problem.textContent = step.error || "";
    missing.textContent = step.missing ? `${MISSING[step.missing]} ${step.error ? "This is where it stopped." : "This is how things were at the end."}` : "";
    names.replaceChildren(...tablesOf(step));
    showOutput(step, before);
    if (run.draws) draw(step.drawn);
    if (!playing) said.textContent = inWords(step);
    // With many names, the one that is new is to be seen among them.
    const news = shown.scrollHeight > shown.clientHeight && names.querySelector(".changed");
    if (news) shown.scrollTop += news.getBoundingClientRect().top - shown.getBoundingClientRect().top - shown.clientHeight / 3;
    bringIntoSight(step.elsewhere ? step.waiting.at(0)?.[0] : step.lines?.[0]);
  }

  const lineClass = ({ error, test }) => `step-line${error ? " bad" : ""}${test === null || test === undefined ? "" : test ? " was-true" : " was-false"}`;

  function markCode(step) {
    const here = step.lines && !step.elsewhere ? [[...step.lines, lineClass(step)]] : [];
    markLines(editor, [...step.waiting.map((lines) => [...lines, "step-waits"]), ...here]);
    elsewhere.hidden = !step.elsewhere;
    if (step.elsewhere) showElsewhere(step);
    root.classList.toggle("over-code", editor.dom.offsetHeight > innerHeight * 0.45);
  }

  // The line is between the bar and the buttons, which stay at the foot of the
  // window under code that is longer than it. Under shorter code, as much of
  // the names as there is room for is in sight too, with the code whole.
  function bringIntoSight(line) {
    const code = editor.dom.getBoundingClientRect();
    const at = line && editor.coordsAtPos(editor.state.doc.line(Math.min(line, editor.state.doc.lines)).from);
    const top = (document.querySelector(".bar")?.getBoundingClientRect().bottom || 0) + 24;
    const player = root.getBoundingClientRect();
    const bottom = Math.min(player.top, innerHeight - 24);
    const below = Math.min(player.bottom - innerHeight + 12, code.top - top);
    const off = at && at.top < top ? at.top - top : at && at.bottom > bottom ? at.bottom - bottom : Math.max(0, below);
    if (off && root.isConnected) window.scrollBy({ top: off, behavior: playing ? "auto" : gliding() });
  }

  // A function from another cell has its code shown here, since its cell can
  // be anywhere, and may have changed since.
  const others = new Map();   // the code -> an editor to read it in
  let other = null;
  function showElsewhere({ elsewhere: code, lines, error, test, tables }) {
    if (!others.has(code)) others.set(code, createEditor({ parent: elsewhere, doc: code.source, language: "python", readOnly: true, label: `Code from ${code.title}` }));
    const view = others.get(code);
    if (other !== view) { other?.dom.setAttribute("hidden", ""); view.dom.removeAttribute("hidden"); other = view; }
    where.textContent = `${tables.at(-1).title}, from ${code.title}`;
    markLines(view, [[...lines, lineClass({ error, test })]]);
    const { top } = view.coordsAtPos(view.state.doc.line(lines[0]).from) || {};
    if (top !== undefined) view.scrollDOM.scrollTop += top - view.scrollDOM.getBoundingClientRect().top - view.scrollDOM.clientHeight / 3;
  }

  function tablesOf({ tables, between }) {
    const drawn = tables.map(({ title, rows, back }, i) => el("table", { class: "step-table" },
      el("caption", {}, title ? `In ${title}` : tables.length > 1 ? "In the cell" : "Names"),
      ...rows.map(({ name, value, was, changed, inside }) => el("tr", { class: changed ? "changed" : null },
        el("th", { scope: "row" }, name), el("td", {}, value, was || inside ? el("span", { class: "step-was" }, was ? `was ${was}` : "changed further in") : null))),
      back !== null ? el("tr", { class: "changed" }, el("th", { scope: "row", class: "step-back" }, "gives back"), el("td", {}, back)) : null,
      !rows.length && back === null ? el("tr", {}, el("td", { class: "step-none" }, i ? "No names" : "No names yet")) : null));
    if (between) drawn.splice(1, 0, el("p", { class: "step-between" }, `and ${between} more ${between === 1 ? "call" : "calls"}`));
    return drawn;
  }

  let seen = "";
  function showOutput(step, before) {
    const parts = outputAt(outputs, step, before);
    const now = JSON.stringify([step.printed, step.shown, before?.printed, before?.shown]);
    if (now === seen) return;
    seen = now;
    output.replaceChildren(...parts.map((part) => {
      const { output: o } = part;
      if (o.type === "stream") return el("pre", { class: "stream", "data-name": o.name }, part.old, part.new ? el("mark", {}, part.new) : null);
      const words = o.type === "note" ? o.text : o.data?.[INTERACT] ? "The controls interact() made are here once you press Close." : null;
      const one = words ? el("p", { class: "note" }, words) : renderDisplay(o.data || {}, { metadata: o.metadata });
      if (part.isNew) one.classList.add("step-new");
      return one;
    }));
    soFar.classList.toggle("none", !parts.length);
    output.scrollTop = output.scrollHeight;
  }

  // What a screen reader hears of a step: the line, and what is different.
  function inWords({ lines, elsewhere: code, tables, error, test, missing: why }) {
    const changes = tables.flatMap(({ title, rows, back }) => [
      ...rows.filter((row) => row.changed).map(({ name, value }) => `${name} is ${value ?? "gone"}${title ? `, in ${title}` : ""}`),
      ...(back !== null ? [`${title} gives back ${back}`] : [])]);
    return [why ? "The end" : null, lines ? `Line ${lines[0]}${code ? ` of ${code.title}` : ""}` : null, error, test === null ? null : `The test was ${test ? "true" : "false"}`, ...changes].filter(Boolean).join(". ");
  }

  return {
    root, go,
    // Then the space bar plays, and the arrows step.
    focus: () => (n === 0 ? playButton : backButton).focus({ preventScroll: true }),
    dispose() {
      pause();
      document.removeEventListener("keydown", escape);
      markLines(editor, []);
      for (const view of others.values()) view.destroy();
      root.remove();
    },
  };
}
