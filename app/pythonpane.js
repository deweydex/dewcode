// What the panel holds for Python: how Python is and the ways to start it
// again, the names the code has made, and the shell under them, with an edge
// between the two to drag. A .py file has its shell on its own page
// (app/program.js), so there the names have all the room. Three more parts are
// there for those who switch them on in Settings: the files the code wrote,
// its libraries, and the other notebooks whose variables are still there. The
// tables in the database are there once there are any.
//
//   const pane = pythonPane({ whole, shell, restart, again });
//   pane.say("Python is ready");
//   pane.ran(variables, inUse, tables);
//   box.append(pane.root);
//
// whole    asks Python for all of a value (app/names.js)
// shell    the shell's root, or null
// restart  starts Python again
// again    the handler of Restart and run all (app/actions.js), where there is one

import { wordOf } from "./actions.js";
import { draggableEdge } from "./edge.js";
import { namesView } from "./names.js";
import { loadSettings, onSettings } from "./settings.js";
import { el, icon } from "./ui.js";
import { count } from "./words.js";
import { fileButtons } from "./wrote.js";

// main.js lends what it knows of the other notebooks: given a pane, those that
// aren't its own as [{ name, hash, letGo }]. It says when that has changed.
let others = () => [];
const panes = new Set();
export function lendOthers(fn) { others = fn; }
export const othersChanged = () => { for (const draw of panes) draw(); };

export function pythonPane({ whole, shell, restart, again }) {
  const status = el("p", { class: "python-status" });
  const restartButton = el("button", { type: "button", onclick: restart }, icon("restart"), wordOf("restart"));
  const againButton = again && el("button", { type: "button", onclick: again }, wordOf("restart-run-all"));
  const names = namesView({ whole });
  const tables = el("div", { class: "python-more" });
  const more = el("div", { class: "python-more" });
  const files = new Set();   // the code has written, since Python started
  let inUse = null;          // { python, libraries: [[name, version]] }
  let named = 0;

  const section = (title, ...inside) => el("section", { "aria-label": title }, el("h2", { class: "pane-title" }, title), ...inside);
  const none = (words) => el("p", { class: "panel-note" }, words);

  function drawMore() {
    const s = loadSettings();
    more.replaceChildren(...[
      s.paneFiles && section("Files written", files.size
        ? el("ul", {}, ...[...files].map((path) => el("li", {}, el("code", {}, path), " ", ...fileButtons(path))))
        : none("Files your code writes appear here.")),
      s.panePackages && section("Libraries", inUse?.libraries.length
        ? el("ul", {}, ...inUse.libraries.map(([name, version]) => el("li", {}, el("code", {}, name), " ", el("span", { class: "type" }, version))))
        : none("Libraries your code imports appear here."),
      inUse && none(`Python ${inUse.python}`)),
      s.paneOthers && section("Other notebooks", ...(() => {
        const list = others(pane);
        return list.length
          ? [el("ul", {}, ...list.map(({ name, hash, letGo }) => el("li", {}, el("a", { href: hash }, name), " ",
            el("button", { type: "button", class: "link-button", "aria-label": `Forget the variables of ${name}`, "data-tip": "Forgets its variables, and gives back the memory they take", onclick: letGo }, "Forget its variables"))))]
          : [none("When another notebook still has its variables, it is listed here.")];
      })()),
    ].filter(Boolean));
  }

  const parts = [
    el("div", { class: "python-head" }, status, el("div", { class: "python-again" }, restartButton, againButton)),
    el("div", { class: "python-names" }, section("Variables", names.root), tables, more),
  ];
  if (shell) {
    shell.id = "shell";
    const edge = draggableEdge(shell, { side: "top", setting: "shellHeight", least: 128, most: 0.7, label: "Shell height", tip: "Drag to change the shell's height" });
    edge.hidden = false;
    parts.push(edge, shell);
  }
  const letGo = onSettings(drawMore);
  panes.add(drawMore);
  const root = el("div", { class: "python-pane" }, ...parts);
  let guest = null;
  const pane = {
    root,
    // Something else has all of its place for a while (app/stepping.js), or null.
    lodge(other) {
      guest?.remove();
      guest = other;
      root.classList.toggle("lent", !!guest);
      if (guest) root.append(guest);
    },
    restartButton, againButton,
    say(words) { status.textContent = words; },
    // A run is over, or Python has started again and has no variables.
    ran(variables, using, inDatabase = []) {
      tables.replaceChildren(...(inDatabase.length ? [section("Tables", el("ul", {}, ...inDatabase.map(({ name, rows, columns }) => el("li", { class: "db-table" },
        el("b", {}, name), " ", el("span", { class: "type" }, rows === null ? "view" : count(rows, "row")), el("p", {}, columns.join(", "))))))] : []));
      named = variables.length;
      names.show(variables);
      if (!using) files.clear();
      inUse = using;
      drawMore();
    },
    wrote(paths) { for (const path of paths) { files.delete(path); files.add(path); } drawMore(); },
    hasNames: () => named > 0,
    dispose() { letGo(); panes.delete(drawMore); },
  };
  drawMore();
  return pane;
}
