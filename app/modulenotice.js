// Python reads a module's file once, so a file changed since then is an old
// version at work, which Python never says. It is said here, under the last
// cell to use the module: one notice for each module, which moves to the next
// cell that uses it, so it is where the student is looking and in one place
// only. It goes when Python restarts, when the file is what Python read once
// more, and when its cell is cleared. (python/dewcode_modules.py finds them.)

import { el, icon } from "./ui.js";
import * as work from "./work.js";

// places(): what can have a notice under it: [{ cell, notice, run, button }].
// notice is the element for it, run what to call what was run ("this cell"),
// and button { word, tip, press } what reads the file afresh.
export function moduleNotices(places) {
  let changed = {};          // the modules whose file has changed: name -> { file, gone }
  const at = new Map();      // each of those a cell has used -> the cell that used it last

  function draw() {
    for (const { cell, notice, run, button } of places()) {
      const mine = [...at].filter(([name, where]) => where === cell && changed[name]).map(([name]) => changed[name]).sort((a, b) => (a.file < b.file ? -1 : 1));
      // Drawn again only when it says something else, so a screen reader
      // doesn't hear it twice.
      const says = JSON.stringify(mine);
      if (notice.dataset.says === says) continue;
      notice.dataset.says = says;
      const [old, gone] = [false, true].map((which) => mine.filter((m) => m.gone === which).map((m) => m.file));
      notice.replaceChildren(...(mine.length ? [el("div", {},
        old.length ? oldNotice(old, run) : null,
        gone.length ? goneNotice(gone, run) : null,
        old.length ? el("button", { type: "button", "data-tip": button.tip, onclick: button.press }, icon("restart"), button.word) : null)] : []));
    }
  }

  return {
    draw,
    // Which modules have changed, from Python, after a run or a change to a file.
    changed(now) {
      changed = now;
      for (const name of at.keys()) if (!changed[name]) at.delete(name);
      draw();
    },
    // Which of those a cell has just used: none, for a cell cleared or gone.
    used(cell, names) {
      for (const [name, where] of at) if (where === cell) at.delete(name);
      for (const name of names) at.set(name, cell);
      draw();
    },
    clear() { at.clear(); this.changed({}); },
  };
}

const list = (files) => files.flatMap((file, i) => [i === 0 ? "" : i === files.length - 1 ? " and " : ", ", el("code", {}, file)]);

function oldNotice(files, run) {
  const [has, them, version] = files.length === 1 ? ["has", "it", "version"] : ["have", "them", "versions"];
  return el("p", {}, ...list(files), ` ${has} changed since Python read ${them}, so ${run} used the old ${version}. `,
    el("span", { class: "why" }, "Python reads a file once, the first time it is imported, and keeps that copy until it restarts."));
}

// A module whose file was moved, renamed or deleted works until Python
// restarts. A button to restart would only take the working copy away, so
// there is none: the words say where the file went.
function goneNotice(files, run) {
  const [copy, them] = files.length === 1 ? ["copy", "it"] : ["copies", "them"];
  const p = el("p", {}, "Python can't find ", ...list(files), ` now. ${run[0].toUpperCase()}${run.slice(1)} used the ${copy} it read before, and importing ${them} will fail once Python restarts.`);
  for (const file of files) {
    const base = file.split("/").pop();
    const [there, ...others] = base === "__init__.py" ? [] : work.tree.named(base).filter((i) => i.kind === "file");
    if (there && !others.length) p.append(" ", el("code", {}, base), " is in ", el("code", {}, `${work.tree.pathOf(there.parent)}/`), ".");
    else if (!there && [...work.tree.items.values()].some((i) => i.deleted && i.name === base)) p.append(" ", el("code", {}, base), " is in Recently deleted, where Put back returns it.");
  }
  return p;
}
