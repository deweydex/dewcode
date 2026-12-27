// The plain account of a file that isn't where code looked for it: where that
// was, and where in My work something of that name is, with its path from the
// folder the code runs in.
//
// here is who was looking: { name, folder, move, page }. name is what to call it,
// folder the id of the folder its paths start from (null for My work itself),
// and move(id, folder), if there is one, puts a file where the code looked. page
// is what to call a page that does the looking, if not "The page".

import { fileNameOf, joinPath } from "./tree.js";
import * as work from "./work.js";
import { copyText, el } from "./ui.js";

const code = (text) => el("code", {}, text);
const folderPath = (id) => `${work.tree.pathOf(id)}/`;

// Under Python's FileNotFoundError, whose own message stays above it.
export function missingFile(o, here) {
  if (o.ename && o.ename !== "FileNotFoundError") return null;
  const m = /No such file or directory: (['"])(.+?)\1/.exec(o.evalue || o.text || "");
  return m ? whereItIs(m[2], here) : null;
}

// Under a page, for a file it names. from is the stylesheet or page in My
// work that names it, if it isn't the page itself; folder is where that path
// starts, and part and line where the name is.
export function missingOnPage({ path, folder, from = null, part = null, line = null }, here) {
  const who = from && work.tree.relativePath(from.id, here.folder);
  const box = el("div", { class: "error", role: "alert", "data-path": path });
  const item = work.tree.resolve(path, folder);
  const asked = (...words) => el("div", { class: "missing" }, el("p", {}, "The page asked for ", code(path), ...words));
  if (item?.kind === "file") {
    box.append(asked(", a name its JavaScript put together as it ran. A page here is given only the files named in full in its code: write the whole name in quotes somewhere in the JavaScript, in a list for example, and run it again."));
  } else if (item) box.append(asked(`, which is a ${item.kind}. A page can use files.`));
  else box.append(whereItIs(path, { ...here, folder, name: who || here.page || "The page" }, { from: who || here.name, counts: "a website" }) || el("p", {}, path));
  // Lessons elsewhere link the page to its two other files. In a Web cell they are the tabs beside it.
  const tab = !item && part === "HTML" && !here.page && /\.(css|js)$/i.exec(path)?.[1].toLowerCase();
  if (tab) box.append(el("p", {}, `A Web cell needs no such line for the code in its own ${tab === "css" ? "CSS" : "JavaScript"} tab: the page has that already, so the line can go.`));
  if (part) box.querySelector("p").append(` It is named in ${who || `the ${part}`}, line ${line}.`);
  return box;
}

function whereItIs(wanted, here, { from = here.name, counts = "Python" } = {}) {
  const { folder, move } = here;
  const cut = wanted.lastIndexOf("/") + 1;
  const [dir, base] = [wanted.slice(0, cut), wanted.slice(cut)];
  if (!base) return null;
  const into = work.tree.folderAt(dir, folder);
  const found = work.tree.named(base).filter((i) => i.kind !== "folder" && !(into !== undefined && i.parent === into && fileNameOf(i) === base));
  // C:\Users\Sam\cat.png is a place on one computer, not in My work.
  const outside = /^[a-z]:\//i.test(wanted);
  const said = el("p", {}, `${here.name} looked for `, code(base), " in ", code(outside ? dir : joinPath(work.tree.pathOf(folder), dir)), outside ? ", a folder on one computer that code here can't reach" : "");
  const box = el("div", { class: "missing" }, said);
  if (!found.length) {
    said.append(`, and there is nothing called ${base} in My work. Add it with + at the top of the column, or drag it there from your computer.`);
    return box;
  }
  const pathTo = (item) => work.tree.relativePath(item.id, folder);
  const copy = (item) => el("button", { type: "button", class: "quiet", onclick: () => copyText(pathTo(item)) }, "Copy that path");
  const isIn = (item) => [code(folderPath(item.parent)), ".",
    ...(fileNameOf(item) === base ? [] : [" Its name is ", code(fileNameOf(item)), `: the capitals differ, and ${counts} counts them.`]),
    ` From ${from}, its path is `, code(`"${pathTo(item)}"`), "."];
  if (found.length > 1) {
    said.append(`. There are ${found.length} things called ${base} elsewhere in My work:`);
    box.append(el("ul", {}, ...found.slice(0, 5).map((item) => el("li", {}, "In ", ...isIn(item), " ", copy(item)))));
    return box;
  }
  const [item] = found;
  said.append(", but it is in ", ...isIn(item));
  const actions = el("p", { class: "missing-actions" }, copy(item));
  if (move && into !== undefined) {
    actions.append(el("button", { type: "button", class: "quiet", onclick: async () => {
      await move(item.id, into);
      const moved = work.tree.get(item.id);
      if (moved?.parent === into) box.replaceChildren(el("p", {}, `Moved ${fileNameOf(moved)} to `, code(folderPath(into)), ". Run it again."));
    } }, "Move it here"));
  }
  box.append(actions);
  return box;
}
