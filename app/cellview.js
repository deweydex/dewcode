// One cell on the page: its code or writing, the corner with its kind and ⋯,
// the row with Run, and what it showed. It draws the cell and hears what is
// pressed; what is then done is the notebook's to do (acts, below).

import { createEditor } from "./editor.js";
import { writing, openWriting } from "./writing.js";
import { renderMarkdown, typeset } from "./markdown.js";
import { KINDS } from "./cells.js";
import { loadSettings, updateSettings } from "./settings.js";
import { count } from "./words.js";
import { el, icon } from "./ui.js";

const HINTS = {
  python: "Write Python here.",
  sql: "Write SQL here.",
  javascript: "Write JavaScript here.",
  text: "Write here. # and a space begin a heading, - and a space a list. Select words to format them.",
};

const button = (name, attrs, ...inside) => el("button", { type: "button", class: name, ...attrs }, ...inside);

// acts: run(), runAndNext(), clear(), step() (go through its run a step at a
// time, which canStep() says it has), work() (this is the cell being worked
// on), edited(), written() (its words have been written out), hide(key, yes),
// toCanvas() (what the cell shows is on the canvas, and is to be seen),
// drag(event), move(by), menu(name, button) (its "cell", "run" or "kind"
// menu), and what its editor is given: paths, complete and picture (editor.js).
export function cellView(cell, acts) {
  const { label, runs } = KINDS[cell.kind];
  const text = cell.kind === "text";
  const root = el("section", { class: "cell", "data-kind": cell.kind, "data-id": cell.id });
  const output = el("div", { class: "output", "aria-live": "polite" });
  const state = runState(cell, root, { tip: "Clear what the cell showed", clear: acts.clear });

  // The grip, to the left of the cell: drag it, or Tab to it and use the arrows.
  // Alt with the arrows is taken: it moves a line in the editor.
  const grip = button("cell-grip", { "aria-label": `Move this ${label} cell: drag it, or press the up and down arrows`, "data-tip": "Drag to move it", "data-key": "\u2191 \u2193", onpointerdown: acts.drag }, icon("grip"));
  grip.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    acts.move(e.key === "ArrowUp" ? -1 : 1);
  });

  // The corner, at the cell's top right, inside it: its kind (a button that
  // changes it) and ⋯. Light on other cells, full strength on this one.
  const moreButton = button("cell-more", { "aria-label": "More for this cell", "data-tip": "More for this cell", "aria-haspopup": "menu", onclick: () => acts.menu("cell", moreButton) }, icon("more"));
  const corner = el("div", { class: "cell-corner" },
    button("cell-kind", { "aria-haspopup": "menu", "aria-label": `${label} cell: change its kind`, "data-tip": "Change the kind of cell", onclick: (e) => acts.menu("kind", e.currentTarget) }, label),
    moreButton);

  // Run sits under the code, at its left edge, where the hand already is
  // after typing. On other cells it is a hollow triangle; on this one, the
  // filled Run, with ▾ beside it for the cells above and below.
  const runButton = button("run-button", { "data-tip": "Run this cell", "data-key": "Shift+Enter", onclick: acts.run }, icon("run"), el("span", { class: "run-word" }, "Run"));
  const runMore = button("run-more", { "aria-label": "Run more", "aria-haspopup": "menu", "data-tip": "Run this with the cells above or below", onclick: () => acts.menu("run", runMore) }, el("span", { "aria-hidden": "true" }, "\u25be"));
  const stepButton = stepLink(acts.step);
  const foot = el("div", { class: "cell-foot" },
    el("span", { class: "run-group" }, runButton, runMore),
    state.words, stepButton,
    el("span", { class: "run-hint", "aria-hidden": "true" }, el("kbd", {}, "Shift+Enter"), " runs it and moves on"),
    state.clearButton);

  const stub = (key) => button("hidden-stub", { onclick: () => acts.hide(key, false) });
  const codeStub = stub("hideCode");
  const outputStub = stub("hideOutput");
  const canvasStub = button("hidden-stub canvas-stub", { hidden: "", onclick: acts.toCanvas }, icon("canvas"), el("span"));

  const shared = {
    paths: acts.paths, onFocus: acts.work,
    keys: { run: acts.run, runAndNext: acts.runAndNext, escape: text ? finish : null },
  };
  const parts = cell.kind === "web" ? webParts(cell, { ...shared, edited: acts.edited }) : null;
  const editors = parts?.editors || [];
  const host = parts?.root || el("div", { class: "cell-editor" });
  if (parts) corner.prepend(parts.viewButton);
  else {
    editors.push(createEditor({ ...shared, parent: host, doc: cell.source, language: cell.kind, hint: HINTS[cell.kind],
      paths: cell.kind === "python" || cell.kind === "javascript" ? acts.paths : null,
      complete: cell.kind === "python" ? acts.complete : null, pictures: text ? acts.picture : null,
      words: text ? writing({ attachments: () => cell.attachments }) : null,
      onChange: (words) => { cell.source = words; acts.edited(); } }));
  }

  // The words as they are read. Pressed, or Enter from the keyboard, they are
  // open to be written in (writing.js), looking as they did. A link is followed.
  const prose = text ? el("div", { class: "cell-prose", tabindex: "0", role: "group", "aria-label": "Text, press Enter to edit", onmousedown: press,
    onkeydown: (e) => { if (e.key === "Enter" && e.target === prose) { e.preventDefault(); edit(); } } }) : null;

  root.append(grip, el("div", { class: "cell-body" }, corner, codeStub, host, prose, ...(runs ? [foot] : []), canvasStub, output, outputStub));
  root.addEventListener("focusin", acts.work);
  // Right-click on a cell's corner, foot or margin, or the menu key there,
  // opens its ⋯. In code and output the browser's own menu stays, for copy
  // and paste.
  const openMenu = (e) => {
    if (e.target.closest(".cm-editor, .output, .prose, input, textarea, select")) return;
    e.preventDefault();
    acts.work();
    acts.menu("cell", moreButton);
  };
  root.addEventListener("contextmenu", openMenu);
  root.addEventListener("keydown", (e) => { if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) openMenu(e); });

  const isWritten = () => root.classList.contains("rendered");

  let read = null;   // the Markdown the words to read were made from

  // A text cell's words, written out. An empty one has nothing to show, so it
  // stays open.
  function write() {
    if (!cell.source.trim()) return;
    if (cell.source !== read) {                            // only looked at, the words are there already
      prose.replaceChildren(renderMarkdown(cell.source, cell.attachments));
      typeset(prose);
      read = cell.source;
    }
    root.classList.add("rendered");
    acts.written();
  }

  function edit() {
    const was = root.getBoundingClientRect().top;
    openWriting(editors[0], true);
    root.classList.remove("rendered");
    editors[0].focus();
    editors[0].coordsAtPos(0);                             // it measures its lines, and may scroll the page as it does
    scrollBy(0, root.getBoundingClientRect().top - was);
  }

  // The editor takes the place of the words under the mouse, and the press is
  // handed on to it: the cursor goes where it was, and a drag selects.
  function press(e) {
    if (e.button !== 0 || e.target.closest("a, button, summary, input, video, audio")) { acts.work(); return; }
    e.preventDefault();
    acts.work();
    edit();
    editors[0].contentDOM.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, view: window, button: 0, buttons: 1, detail: e.detail, clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey }));
  }

  // Escape: the words are read again, and the keyboard stays on them.
  function finish() {
    if (!cell.source.trim()) return false;
    write();
    prose.focus();
    return true;
  }

  function showHidden() {
    root.classList.toggle("code-hidden", !!cell.hideCode);
    root.classList.toggle("output-hidden", !!cell.hideOutput);
    codeStub.textContent = `Show code (${count(cell.source.split("\n").length, "line")})`;
    outputStub.textContent = "Show output";
    codeStub.hidden = !cell.hideCode;
    outputStub.hidden = !cell.hideOutput;
  }

  // Its state in words, and whether there is a run to step through.
  function showState(running) {
    state.show(running);
    stepButton.hidden = !acts.canStep();
  }

  showHidden();
  if (text) { if (cell.source.trim()) write(); else openWriting(editors[0], false); }
  showState();

  return {
    root, output, foot, grip, editors, prose, moreButton, runButton, runMore, stepButton, clearButton: state.clearButton,
    page: null,   // a Web cell's page, once it has run (webframe.js)
    isWritten, write, showHidden, showState,
    // A Web cell's part, brought to the front: 0 is its HTML, 1 its CSS and 2
    // its JavaScript. Gives its editor.
    showPart: parts?.show,
    showSettings() { showState(); parts?.showSettings(); },
    // The keyboard goes to the code, or to what stands for it.
    focus() {
      acts.work();
      if (text && isWritten()) prose.focus();
      else if (cell.hideCode) codeStub.focus();
      else editors[0].focus();
    },
    // In place of what is on the canvas: words that say so, or null.
    sayOnCanvas(words) {
      canvasStub.hidden = !words;
      canvasStub.lastElementChild.textContent = words || "";
    },
    focusStub: (key) => (key === "hideCode" ? codeStub : outputStub).focus(),
    dispose() { this.page?.dispose(); for (const editor of editors) editor.destroy(); },
  };
}

// The way into a cell's run, a step at a time (stepping.js). It is there once
// there is a run to go through.
export const stepLink = (step) => button("cell-step", { hidden: "", "data-tip": "Go through what it did, a line at a time", onclick: step }, icon("step-on"), "Step through");

// The words beside Run, and Clear: the order the cell ran in, then how long it
// took and when, or that it is running, changed since it ran, ran before
// Python restarted, failed, or hasn't run. The state is always in words as
// well as colour. A .py file has them too (program.js), without a number.
export function runState(cell, root, { tip, clear, numbered = true }) {
  const number = numbered ? el("span", { class: "cell-count" }) : null;
  const said = el("span", { class: "run-state" });
  const clearButton = button("quiet cell-clear", { hidden: "", "data-tip": tip, onclick: clear }, "Clear");

  let running = false;
  function show(now = running) {
    running = now;
    const state = running ? "running" : !KINDS[cell.kind].runs ? "" : cell.stale && cell.count ? "changed" : cell.forgotten && cell.count ? "forgotten" : cell.ok === false ? "failed" : cell.count ? "ran" : "none";
    said.textContent = { "": "", running: "Running", changed: "Changed since it ran", forgotten: "Python has restarted since this ran", failed: "Failed", none: cell.outputs?.length ? "" : "Not run yet", ran: howItRan(cell) }[state];
    said.className = `run-state ${state}`;
    root.dataset.state = state;
    root.classList.toggle("failed", cell.ok === false);
    const cleared = document.activeElement === clearButton;
    clearButton.hidden = !(cell.outputs?.length || cell.count);
    if (cleared && clearButton.hidden) root.querySelector(".run-button").focus();   // Clear has gone, and the keyboard was on it
    if (!number) return;
    number.textContent = cell.count ? `[${cell.count}]` : "";
    number.classList.toggle("stale", !!(cell.stale || cell.forgotten));
  }
  return { words: el("span", { class: "run-meta" }, number, said), clearButton, show };
}

function howItRan({ kind, ms, at }) {
  const { runTimes, runWhen } = loadSettings();
  return [
    runTimes && ms != null && kind !== "web" && (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`),
    runWhen && at && `at ${new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`,
  ].filter(Boolean).join(", ");
}

const WEB_PARTS = [
  ["HTML", "html", "source", "HTML: what's on the page"],
  ["CSS", "css", "css", "CSS: how it looks"],
  ["JavaScript", "javascript", "js", "JavaScript: what the page does"],
];

// A Web cell's three parts, as tabs or side by side: a setting, and a button
// in the corner, by the kind, as the choice is about the whole cell. Each tab
// says how many lines its part holds, so a part with code in it is never out
// of sight. Side by side, each part is named over its own box.
function webParts(cell, { keys, paths, onFocus, edited }) {
  const tabs = el("div", { class: "web-tabs", role: "tablist", "aria-label": "The page's parts" });
  const panes = el("div", { class: "web-panes" });
  const editors = [];
  let active = 0;

  function show(i) {
    active = i;
    [...tabs.children].forEach((tab, j) => { tab.setAttribute("aria-selected", String(j === i)); tab.tabIndex = j === i ? 0 : -1; });
    [...panes.children].forEach((pane, j) => pane.classList.toggle("active", j === i));
    return editors[i];
  }

  WEB_PARTS.forEach(([label, language, field, hint], i) => {
    const id = `${cell.id}-${language}`;
    const lines = el("span", { class: "web-lines" });
    const countLines = () => {
      const code = (cell[field] || "").trimEnd();
      const n = code ? code.split("\n").length : 0;
      lines.textContent = n || "";
      lines.dataset.tip = n ? count(n, "line") : "";
    };
    countLines();
    const tab = button(undefined, { role: "tab", id: `tab-${id}`, "aria-controls": `pane-${id}`, onclick: () => show(i).focus() }, label, lines);
    tab.addEventListener("keydown", (e) => {
      const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!by) return;
      e.preventDefault();
      const next = (i + by + WEB_PARTS.length) % WEB_PARTS.length;
      show(next);
      tabs.children[next].focus();
    });
    tabs.append(tab);
    const host = el("div", { class: "cell-editor" });
    panes.append(el("div", { class: "web-pane", id: `pane-${id}`, role: "tabpanel", "aria-labelledby": `tab-${id}` }, el("div", { class: "web-pane-label", "aria-hidden": "true" }, label), host));
    editors.push(createEditor({ parent: host, doc: cell[field] || "", language, keys, paths, hint,
      onFocus: () => { onFocus(); if (active !== i) show(i); },
      onChange: (words) => { cell[field] = words; countLines(); edited(); } }));
  });

  const isSplit = () => loadSettings().webView === "split";
  const viewButton = button("web-view", { onclick: () => updateSettings({ webView: isSplit() ? "tabs" : "split" }) });
  function showSettings() {
    viewButton.replaceChildren(icon(isSplit() ? "tabs" : "split"));
    viewButton.setAttribute("aria-label", isSplit() ? "Show as tabs" : "Side by side");
    viewButton.dataset.tip = isSplit() ? "Show as tabs, one part at a time" : "Side by side: all three parts at once";
  }
  showSettings();
  show(0);
  return { root: el("div", { class: "web-editors" }, el("div", { class: "web-bar" }, tabs), panes), editors, viewButton, show, showSettings };
}
