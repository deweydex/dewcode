// Under a cell whose code wrote files: which they are, each to open or have on
// the computer. A file appears in the column too, but nobody running a cell is
// looking there.

import { ROOT } from "./tree.js";
import { downloadThing } from "./things.js";
import * as work from "./work.js";
import { el } from "./ui.js";

const MOST = 3;   // that are named: code can write hundreds

// Open and Download for a file at this path from the top of My work. It may not
// be in My work yet, so it is looked for as it is asked for.
export function fileButtons(path) {
  const act = (words, does) => el("button", { type: "button", class: "link-button", "aria-label": `${words} ${path}`, onclick: async () => {
    await work.settled();
    const item = work.tree.resolve(`${ROOT}/${path}`, null);
    if (item) does(item);
  } }, words);
  return [
    act("Open", ({ id, kind }) => { location.hash = `#/${kind === "notebook" ? "n" : "f"}/${id}`; }), " ",
    act("Download", ({ id }) => downloadThing(id)),
  ];
}

export function wroteLine(paths) {
  const more = paths.length - MOST;
  return el("div", { class: "note wrote" },
    ...paths.slice(0, MOST).map((path) => el("p", {}, "Wrote ", el("code", {}, path), " to My work. ", ...fileButtons(path))),
    more > 0 ? el("p", {}, `And ${more} more, in the column.`) : null);
}
