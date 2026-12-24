// What the panel holds for Python: how Python is and the ways to start it
// again, the names the code has made, and the shell under them, with an edge
// between the two to drag. A .py file has its shell on its own page
// (app/program.js), so there the names have all the room.
//
//   const pane = pythonPane({ names, shell, restart, again });
//   pane.say("Python is ready");
//   box.append(pane.root);
//
// names    where the names are listed (app/runner.js)
// shell    the shell's root, or null
// restart  starts Python again
// again    the handler of Restart and run all (app/actions.js), where there is one

import { wordOf } from "./actions.js";
import { draggableEdge } from "./edge.js";
import { el, icon } from "./ui.js";

export function pythonPane({ names, shell, restart, again }) {
  const status = el("p", { class: "python-status" });
  const restartButton = el("button", { type: "button", onclick: restart }, icon("restart"), wordOf("restart"));
  const againButton = again && el("button", { type: "button", onclick: again }, wordOf("restart-run-all"));
  const parts = [
    el("div", { class: "python-head" }, status, el("div", { class: "python-again" }, restartButton, againButton)),
    el("section", { class: "python-names", "aria-label": "Variables" }, el("h2", { class: "pane-title" }, "Variables"), names),
  ];
  if (shell) {
    shell.id = "shell";
    const edge = draggableEdge(shell, { side: "top", setting: "shellHeight", least: 128, most: 0.7, label: "Shell height", tip: "Drag to change the shell's height" });
    edge.hidden = false;
    parts.push(edge, shell);
  }
  return {
    root: el("div", { class: "python-pane" }, ...parts),
    restartButton, againButton,
    say(words) { status.textContent = words; },
  };
}
