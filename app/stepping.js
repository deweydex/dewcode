// Stepping through a cell's run: the code with the line that has just run
// marked and what it changed beside it, and under the code the names, what was
// printed and, on the canvas, the drawing, all as they were then. The controls
// come out beside Step through, in the row Run is in.
//
//   const stepping = steppingView({ run, outputs, editor, foot, way, draw, close });
//   stepping.go(n);         // to the step n, counted from 0
//   stepping.dispose();     // puts the row back, and takes the marks off the code
//
// foot: the row under the code. way: the button in it that opened this. It is
// beside Run, so that it stays under the pointer, for the press that closes.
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
import { gliding, loadSettings, stepTime } from "./settings.js";
import { el, icon } from "./ui.js";

const MISSING = {
  long: "This code took more steps than there is room to keep, so the ones before this are missing.",
  clock: "This code reads the clock, and keeping its steps would have changed the time it measured. So they stop where it first does.",
};
const number = (n) => n.toLocaleString("en");

export function steppingView({ run, outputs, editor, foot, way, draw, close }) {
  const total = run.count;
  const cutShort = !!run.at(total - 1).missing;   // the last is then not the next step, but how it ended
  let n = -1;
  let tallest = 0;
  let playing = 0;    // what will bring the next step, while it plays

  const move = (name, tip, key, act) => el("button", { type: "button", class: "step-button", "aria-label": tip, "data-tip": tip, "data-key": key, onclick: act }, icon(name));
  const by = (change) => () => { pause(); go(n + change); };
  const backButton = move("step-back", "Back a step", "\u2190", by(-1));
  const onButton = move("step-on", "Forward a step", "\u2192", by(1));
  const playButton = move("run", "Play", null, () => (playing ? pause() : play()));
  const count = el("span", { class: "step-count" });
  const slider = el("input", { type: "range", class: "step-at", min: "0", max: String(total - 1), step: "1", "aria-label": "Step", oninput: () => { pause(); go(Number(slider.value)); } });
  const controls = el("div", { class: "step-controls" }, backButton, count, onButton, slider, playButton,
    el("button", { type: "button", class: "step-close", "data-tip": "Back to all the cell showed", "data-key": "Esc", onclick: close }, icon("close"), "Close"));

  const problem = el("p", { class: "step-error" });
  const missing = el("p", { class: "note" });
  const where = el("p", { class: "step-where" });
  const elsewhere = el("div", { class: "step-elsewhere", hidden: "" }, where);
  const names = el("div", { class: "step-names" });
  const output = el("div", { class: "output" });
  const soFar = el("div", {}, el("p", { class: "step-caption" }, "Shown so far"), output);
  const said = el("p", { class: "visually-hidden", "aria-live": "polite" });
  const shown = el("div", { class: "step-shown" }, problem, missing, elsewhere, el("div", { class: "step-sides" }, names, outputs.some(({ type }) => type !== "error") ? soFar : null));
  const root = el("div", { class: "stepping", role: "group", "aria-label": "Stepping through this cell", onkeydown: keys });
  foot.replaceWith(root);
  root.append(foot, shown, said);   // one box, which stays in sight under long code
  way.after(controls);
  way.setAttribute("aria-expanded", "true");

  // ------------------------------------------------------------ playing

  function later() {
    playing = setTimeout(() => {
      go(n + 1);
      if (n === total - 1) pause(); else later();
    }, stepTime(loadSettings().stepPace));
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
    if (e.key === " " && !e.target.matches("button")) playButton.click();
    else if (e.target.matches("input")) return;
    else if (e.key === "ArrowLeft") backButton.click();
    else if (e.key === "ArrowRight") onButton.click();
    else if (e.key === "Home") { pause(); go(0); }
    else if (e.key === "End") { pause(); go(total - 1); }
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
    count.textContent = step.missing ? "The end" : `${number(n + 1)} of ${number(last)}`;
    slider.setAttribute("aria-valuetext", count.textContent);
    backButton.setAttribute("aria-disabled", String(n === 0));   // and it keeps the keyboard
    onButton.setAttribute("aria-disabled", String(n === total - 1));

    markCode(step);
    problem.textContent = step.error || "";
    missing.textContent = step.missing ? `${MISSING[step.missing]} ${step.error ? "This is where it stopped." : "This is how things were at the end."}` : "";
    names.replaceChildren(...tablesOf(step));
    showOutput(step, before);
    if (run.draws) draw(step.drawn);
    if (!playing) said.textContent = inWords(step);
    // What is under the cell keeps its place as the names come and go.
    tallest = Math.max(tallest, shown.offsetHeight);
    shown.style.minHeight = root.classList.contains("over-code") ? "" : `${tallest}px`;
    // With many names, the one that is new is to be seen among them.
    const news = shown.scrollHeight > shown.clientHeight && names.querySelector(".changed");
    if (news) shown.scrollTop += news.getBoundingClientRect().top - shown.getBoundingClientRect().top - shown.clientHeight / 3;
    bringIntoSight(step.elsewhere ? step.waiting.at(0)?.[0] : step.lines?.[0]);
  }

  const lineClass = ({ error, test }) => `step-line${error ? " bad" : ""}${test === null || test === undefined ? "" : test ? " was-true" : " was-false"}`;

  // What the line changed, in a few words to go beside it. The names under the
  // code have all of it.
  function beside({ tables }) {
    const short = (text) => (text.length > 28 ? `${text.slice(0, 27)}\u2026` : text);
    const is = (value) => (/^(function|class|module)$/.test(value) ? `a ${value}` : short(value));
    const said = tables.flatMap(({ rows, back }) => [
      ...rows.filter((row) => row.changed).map(({ name, value, was }) => `${name} is ${is(value)}${was ? `, was ${short(was)}` : ""}`),
      ...(back !== null ? [`gives back ${short(back)}`] : [])]);
    return said.slice(0, 2).join("; ") + (said.length > 2 ? "\u2026" : "");
  }

  function markCode(step) {
    const here = step.lines && !step.elsewhere ? [[...step.lines, lineClass(step), beside(step)]] : [];
    markLines(editor, [...step.waiting.map((lines) => [...lines, "step-waits"]), ...here]);
    elsewhere.hidden = !step.elsewhere;
    if (step.elsewhere) showElsewhere(step);
    root.classList.toggle("over-code", editor.dom.offsetHeight > innerHeight * 0.45);
  }

  // The line is between the bar and the buttons, which stay at the foot of the
  // window under code that is longer than it. Under shorter code, as much of
  // the names as there is room for is in sight too, with the code whole.
  function bringIntoSight(line) {
    window.scrollTo({ top: scrollY, behavior: "instant" });   // stops a glide to the step before, which would carry the page on past this one
    const code = editor.dom.getBoundingClientRect();
    const block = line && editor.lineBlockAt(editor.state.doc.line(Math.min(line, editor.state.doc.lines)).from);   // known for a line far out of sight too
    const at = block && { top: editor.documentTop + block.top, bottom: editor.documentTop + block.bottom };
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
  function showElsewhere(step) {
    const { elsewhere: code, lines, tables } = step;
    if (!others.has(code)) others.set(code, createEditor({ parent: elsewhere, doc: code.source, language: "python", readOnly: true, label: `Code from ${code.title}` }));
    const view = others.get(code);
    if (other !== view) { other?.dom.setAttribute("hidden", ""); view.dom.removeAttribute("hidden"); other = view; }
    where.textContent = `${tables.at(-1).title}, from ${code.title}`;
    markLines(view, [[...lines, lineClass(step), beside(step)]]);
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
      const held = foot.contains(document.activeElement) && document.activeElement;   // Run, say, which has just been pressed
      controls.remove();
      way.removeAttribute("aria-expanded");
      root.replaceWith(foot);
      if (held) held.focus({ preventScroll: true });
    },
  };
}
