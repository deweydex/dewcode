// The shell: one line of Python after another, on the names the page's code has
// made, with each answer above the next line. Nothing typed here goes in the
// notebook or the file. It is under the names in a notebook's panel (app/pythonpane.js), and under
// a .py file.
//
//   const shell = shellView({ run, ready, note, complete, paths });
//   box.append(shell.root);
//
// run(code, line)   runs what was typed. line is { number, outputs, output }:
//                   where its answer is kept and drawn, as a cell's is
// ready()           whether a line can run now; if not, it has said why
// note              the words over it while it is empty
// complete, paths   as in app/editor.js

import { createEditor, highlightInto } from "./editor.js";
import { goesOn } from "./pythonlines.js";
import { el } from "./ui.js";

export function shellView({ run, ready, note: words, complete, paths }) {
  let count = 0;        // lines run, so that an error can say which it is in
  const typed = [];     // each of them, for the up arrow
  let at = 0;           // which of them is in the box; typed.length: a new one
  let unfinished = "";  // the new one, while an earlier one is in its place

  const prompt = () => el("span", { class: "shell-prompt", "aria-hidden": "true" }, ">>>");
  const note = el("p", { class: "panel-note" }, words);
  const log = el("div", { class: "shell-log", role: "log", tabindex: "0", "aria-label": "Lines run in the shell" });
  const clearButton = el("button", { type: "button", class: "quiet", hidden: "", "aria-label": "Clear the shell", onclick: () => {
    log.replaceChildren();
    tidy();
    editor.focus();
  } }, "Clear");
  const host = el("div", { class: "shell-host" });
  const root = el("section", { class: "py-shell", "aria-label": "Shell" },
    el("div", { class: "shell-head" }, el("h2", {}, "Shell"), clearButton), note, log,
    el("div", { class: "shell-line" }, prompt(), host));
  const editor = createEditor({ parent: host, doc: "", language: "python", label: "A line of Python for the shell", complete, paths,
    keys: { enter: () => !goesOn(text()) && enter(), run: enter, runAndNext: enter, up: () => earlier(-1), down: () => earlier(1) } });

  const text = () => editor.state.doc.toString();
  function put(words) {
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: words }, selection: { anchor: words.length } });
  }
  function tidy() {
    const some = !!log.childElementCount;
    note.hidden = some;
    clearButton.hidden = !some;
  }
  function toEnd() {
    log.scrollTop = log.scrollHeight;
    root.lastElementChild.scrollIntoView({ block: "nearest" });
  }

  // Gives true: the key has been dealt with.
  function enter() {
    const code = text().trimEnd();
    if (!code.trim() || !ready()) return true;
    if (typed.at(-1) !== code) typed.push(code);
    at = typed.length;
    put("");
    const output = el("div", { class: "output" });
    log.append(el("div", { class: "shell-said" }, prompt(), highlightInto(el("pre", {}), code, "python")), output);
    tidy();
    toEnd();
    run(code, { number: ++count, outputs: [], output }).then(toEnd);
    return true;
  }

  // The arrows go through the lines already run, from the first and the last
  // line of what is in the box; anywhere else they move the cursor.
  function earlier(by) {
    const { doc, selection } = editor.state;
    const line = doc.lineAt(selection.main.head).number;
    if (line !== (by < 0 ? 1 : doc.lines)) return false;
    const to = at + by;
    if (to < 0 || to > typed.length) return true;
    if (at === typed.length) unfinished = text();
    at = to;
    put(typed[to] ?? unfinished);
    return true;
  }

  return {
    root,
    focus() { editor.focus(); toEnd(); },
    // The names the lines above made are gone, which the words say, once.
    restarted(words) {
      if (log.childElementCount && !log.lastElementChild.matches(".panel-note")) log.append(el("p", { class: "panel-note" }, words));
    },
    dispose() { editor.destroy(); },
  };
}
