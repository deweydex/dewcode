// What is added from the computer, as things in My work: a file, a notebook
// with the files packed inside it, or all that a folder or a .zip holds. Each
// plan (app/tree.js) adds one thing. The column asks what to do about a name
// that is taken, and carries the plans out (app/column.js).

import { fromIpynb, handInName } from "./formats.js";
import { fileNameOf, joinPlans } from "./tree.js";
import { count } from "./words.js";

// What a computer makes that is nobody's work: a Mac's __MACOSX and
// .DS_Store, Windows' Thumbs.db, Python's and Jupyter's own copies, a file
// half written, and hidden files and folders generally.
export const JUNK = (name) => name.startsWith(".") || name.startsWith("~$") || name === "__MACOSX" || name === "__pycache__" || name === "node_modules"
  || /^(thumbs\.db|desktop\.ini)$/i.test(name) || /\.(crswap|tmp|crdownload)$/i.test(name);

const partsOf = (path) => path.split("/").filter((part) => part && part !== ".");

// The things to add from a .zip or a folder on the computer, whose contents
// are [{ path, bytes } | { path, dir }]: usually one folder. A .zip of loose
// files becomes a folder called `name`, and one from Download all (My work -
// 2026-12-24) gives each thing in My work. A .zip handed in is named for the
// pile (Sam Okafor - Week 3 - Lab), and its folder, Week 3, takes that name,
// so a class's work arrives side by side.
//   things: [{ name, bytes } | { name, entries }], each entry's path from
//   inside its folder. left: how many files were the computer's own.
export function thingsIn(contents, name) {
  const mine = contents.map((entry) => ({ ...entry, parts: partsOf(entry.path).filter((part) => part !== "..") })).filter((entry) => entry.parts.length);
  const entries = mine.filter((entry) => !entry.parts.some(JUNK));
  const left = mine.filter((entry) => !entry.dir && entry.parts.some(JUNK)).length;
  if (entries.every((entry) => entry.dir)) return { things: [], left };
  const each = (list) => [...Map.groupBy(list, (entry) => entry.parts[0])].map(([first, inside]) => (inside.some((entry) => entry.dir || entry.parts.length > 1)
    ? { name: first, entries: inside.map((entry) => ({ ...entry, parts: entry.parts.slice(1) })).filter((entry) => entry.parts.length) }
    : { name: first, bytes: inside[0].bytes }));
  const things = each(entries);
  if (things.length > 1 || things[0].bytes) return { things: [{ name, entries }], left };
  const [folder] = things;
  const pile = name.replace(/ ?\(\d+\)$/, "");   // the browser's number, on a second download
  if (folder.name === "My work" && pile.startsWith("My work")) return { things: each(folder.entries), left };
  const says = folder.name === "My work" || pile.split(" - ").includes(folder.name);
  return { things: [{ ...folder, name: says ? pile : folder.name }], left };
}

// A thing with its kind. An .ipynb is a notebook, named without the ending,
// if it reads as one; anything else, a .py included, stays a file that code
// can open or import. notes: what to say about it.
// alone: it is the one thing added, so it takes the name it was written with
// when its file was named for a teacher's pile (Sam Okafor - Week 3 - Lab) or
// numbered by the browser (Lab (1)). A file someone renamed keeps its name.
export function readThing({ name, bytes, entries }, { alone = false } = {}) {
  if (entries) return { kind: "folder", name, entries, notes: [] };
  if (!/\.ipynb$/i.test(name)) return { kind: "file", name, bytes, notes: [] };
  const stem = name.slice(0, -6);
  try {
    const { notebook, notes, files } = fromIpynb(new TextDecoder().decode(bytes), stem);
    const plain = stem.replace(/ ?\(\d+\)$/, "");
    const written = handInName([notebook.name], "");
    const own = alone && (plain === written || plain.endsWith(` - ${written}`));
    return { kind: "notebook", name: own ? notebook.name : stem, notebook, files, notes: alone ? notes : notes.map((note) => `${stem}: ${note}`) };
  } catch {
    return { kind: "file", name, bytes, notes: [`${name} can't be read as a notebook, so it is there as a file.`] };
  }
}

// The folder of this name in a folder, as the plan that makes it, which does
// nothing where it is there already.
function folderIn(tree, at, name) {
  const there = tree.childNamed(at, name);
  return there?.kind === "folder" ? { item: there } : tree.planNewFolder(at, name);
}

// The plan that puts the files packed inside a notebook back to the paths its
// code uses from its folder, with the folders on the way.
//   packed  the files made
//   taken   [{ name, bytes, folder }]: those whose place has something already
export function planUnpack(tree, files, folder) {
  let now = tree;
  let plan = {};
  const make = (made) => { plan = joinPlans(plan, made); now = now.after(made); return made.item; };
  const packed = [];
  const taken = [];
  for (const { path, bytes } of files) {
    const parts = partsOf(path);
    const name = parts.pop();
    if (!name) continue;
    // A path that climbs above My work stops there.
    const place = parts.reduce((to, part) => (part === ".." ? now.get(to)?.parent ?? null : make(folderIn(now, to, part)).id), folder);
    if (now.clash(name, "file", place)) taken.push({ name, bytes, folder: place });
    else packed.push(make(now.planNewFile(place, name, bytes, { arrived: true })));
  }
  return { ...plan, packed, taken };
}

// The plan that adds a thing (from readThing) to a folder. Its name is made
// free with a number, unless `over`, the id of what has the name, is given:
// that goes to Recently deleted. Files packed inside a notebook are put back.
// With the plan:
//   item    what was made: the folder, the notebook or the file
//   came    the notebooks and files made, all through a folder
//   packed  the files that came inside notebooks
//   taken   [{ name, bytes, folder }]: those whose place has a file already
//   notes   anything to say
export function planAdd(tree, thing, folder, over = null) {
  let now = tree;
  let plan = {};
  const make = (made) => { plan = joinPlans(plan, made); now = now.after(made); return made.item; };
  if (over) make(tree.planDelete(over));
  const came = [];
  const packed = [];
  const taken = [];
  const notes = [...thing.notes];

  const one = (it, at) => {
    const made = make(it.kind === "notebook" ? now.planNewNotebook({ ...it.notebook, name: it.name, parent: at }) : now.planNewFile(at, now.freeName(it.name, "file", at), it.bytes, { arrived: true }));
    came.push(made);
    return made;
  };
  const putBack = (files, at) => {
    const back = planUnpack(now, files, at);
    make(back);
    packed.push(...back.packed);
    taken.push(...back.taken.filter((file) => tree.clash(file.name, "file", file.folder)));   // else it came in the same folder
  };

  let item;
  if (thing.kind === "folder") {
    item = make(now.planNewFolder(folder, thing.name));
    const notebooks = [];
    for (const { parts, bytes, dir } of thing.entries) {
      const at = (dir ? parts : parts.slice(0, -1)).reduce((to, part) => make(folderIn(now, to, part)).id, item.id);
      if (dir) continue;
      const it = readThing({ name: parts.at(-1), bytes });
      one(it, at);
      // Of a pile of notebooks, only what couldn't be read is worth a line.
      if (it.kind === "file") notes.push(...it.notes);
      if (it.files?.length) notebooks.push([it.files, at]);
    }
    // Once everything is in: the folder often has the packed files too.
    for (const [files, at] of notebooks) putBack(files, at);
  } else {
    item = one(thing, folder);
    putBack(thing.files || [], folder);
  }
  return { ...plan, item, came, packed, taken, notes };
}

// The plan for an example that comes with files: a folder of its own to hold
// them all, at the top of My work. Started again it gets a second folder, so
// neither copy can change the other's.
export function planExample(tree, notebook, files) {
  const folder = tree.planNewFolder(null, notebook.name);
  const inside = planAdd(tree.after(folder), { kind: "notebook", name: notebook.name, notebook, files, notes: [] }, folder.item.id);
  return joinPlans(folder, inside);
}

// What was added, in a sentence. added: what planAdd gave, one or more.
export function addedWords(added, where) {
  const all = added.flatMap(({ came, packed }) => [...came, ...packed]);
  const amounts = ["notebook", "file"].map((kind) => [all.filter((item) => item.kind === kind).length, kind])
    .filter(([n]) => n).map(([n, kind]) => count(n, kind)).join(" and ");
  if (added.length > 1) return `Added ${amounts} to ${where}.`;
  const { item } = added[0];
  return `Added ${fileNameOf(item)} to ${where}${item.kind === "folder" ? `: ${amounts || "nothing in it"}` : ""}.`;
}
