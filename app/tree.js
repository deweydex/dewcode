// My work as one tree of folders, notebooks and files: what each thing is
// called, where it is, how a path reaches it, and what a change would do. The
// column shows the tree, and Python sees the same one under /work.
//
// A Tree never changes. A change is a plan, and after(plan) is the tree with
// the plan carried out, so a change can be looked at before it is made.
// app/work.js holds the tree as it is now, and carries plans out.
//
// An item is { id, parent, name, kind, updated, size?, opened?,
// written?, deleted?, deletedRoot? }, as app/store.js keeps it: parent is a
// folder's id, or null for the top.
//
// A plan is { patches: [{ id, ...fields }], contents: [{ id, body }], drop:
// [ids], fresh: [ids whose contents Python must be given again], cellsOnly:
// true when the tree looks the same after it }. A patch for a new item is the whole item.

import { newId } from "./cells.js";
import { toIpynb, fromIpynb } from "./formats.js";

export const ROOT = "/work";
const ORDER = { folder: 0, notebook: 1, file: 2 };

// ------------------------------------------------------------------ one item

export const isLive = (item) => !!item && !item.deleted;

// Its name as a file: a notebook's own name has no .ipynb.
const withEnding = (name, kind) => (kind === "notebook" ? `${name}.ipynb` : name);
export const fileNameOf = (item) => withEnding(item.name, item.kind);

// A name as computers compare them: capitals aside, and an accent the same
// whether it is part of its letter or, as a Mac may keep it, beside it.
export const fold = (text) => text.normalize("NFC").toLocaleLowerCase();
const { compare } = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const byName = (a, b) => ORDER[a.kind] - ORDER[b.kind] || compare(a.name, b.name);
const article = (item) => ({ folder: "a folder", notebook: "a notebook", file: "a file" })[item.kind];

// A file's name in two: marks and .csv. A name that starts with its only dot,
// or a folder's, has no ending.
function cutEnding(name, kind) {
  const dot = kind === "file" ? name.lastIndexOf(".") : -1;
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
}

// The name for the second of two versions of one thing, both kept because
// each had changes of its own: marks (other copy).csv.
export function otherCopy(name, kind, n = 1) {
  const [stem, ending] = cutEnding(name, kind);
  return `${stem} (other copy${n > 1 ? ` ${n}` : ""})${ending}`;
}

export const sameBytes = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);
const encoder = new TextEncoder();
// What an item's file holds: a notebook as its .ipynb, a file's own bytes.
export function bytesOf(item, body) {
  if (item.kind === "notebook") return encoder.encode(JSON.stringify(toIpynb({ name: item.name, cells: body?.cells || [] }), null, 1));
  return body instanceof Uint8Array ? body : new Uint8Array(body || 0);
}

// ------------------------------------------------------------------ paths

// A path written in code, joined to the folder it runs in and tidied:
// /work/Week 3 and ../data/ give /work/data/. Paths that climb out of
// /work stay as Python would see them.
export function joinPath(base, literal) {
  const parts = [];
  for (const part of (literal.startsWith("/") ? literal : `${base}/${literal}`).split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop(); else parts.push(part);
  }
  return `/${parts.join("/")}${literal.endsWith("/") || literal === "" ? "/" : ""}`;
}

// ------------------------------------------------------------------ plans

// A new thing in a folder, by exactly this name.
function planNew(kind, folder, name, body, more = {}) {
  const item = { id: newId(), parent: folder, name, kind, updated: Date.now(), ...more };
  return { patches: [item], contents: body ? [{ id: item.id, body }] : [], item };
}

export function joinPlans(...plans) {
  const all = (key) => plans.flatMap((plan) => plan[key] || []);
  return { patches: all("patches"), contents: all("contents"), drop: all("drop"), fresh: all("fresh") };
}

// ------------------------------------------------------------------ the tree

export class Tree {
  // items: every item, deleted ones too.
  constructor(items = []) {
    this.items = new Map(items.map((item) => [item.id, item]));
    this.inFolder = Map.groupBy(items.filter(isLive), (item) => item.parent);   // in no order
    this.sorted = new Map();
  }

  get(id) { return this.items.get(id); }

  // What is in a folder (null for the top), sorted: folders, notebooks,
  // files, by name.
  childrenOf(folder) {
    if (!this.sorted.has(folder)) this.sorted.set(folder, (this.inFolder.get(folder) || []).toSorted(byName));
    return this.sorted.get(folder);
  }

  // The thing in a folder whose file has exactly this name.
  childNamed(folder, name) { return this.inFolder.get(folder)?.find((item) => fileNameOf(item) === name); }

  // Everything in a folder at any depth, each folder before what it holds.
  inside(folder) { return this.childrenOf(folder).flatMap((item) => [item, ...(item.kind === "folder" ? this.inside(item.id) : [])]); }

  // The folders an item is in, from the top, and then the item itself.
  wayTo(id) {
    const way = [];
    for (let item = this.get(id); item && !way.includes(item); item = this.get(item.parent)) way.unshift(item);
    return way;
  }
  isInside(id, folder) { return this.wayTo(id).slice(0, -1).some((item) => item.id === folder); }

  notebooks() { return [...this.items.values()].filter((item) => item.kind === "notebook" && isLive(item)); }

  // The notebooks opened last, newest first.
  recent(count) { return this.notebooks().filter((item) => item.opened).sort((a, b) => b.opened - a.opened).slice(0, count); }

  // What Recently deleted holds, newest first: each thing deleted, with how
  // many went with it.
  recentlyDeleted() {
    const gone = Map.groupBy([...this.items.values()].filter((item) => item.deleted), (item) => item.deletedRoot);
    return [...gone].filter(([root]) => this.get(root)?.deleted).map(([root, group]) => ({ item: this.get(root), count: group.length - 1 }))
      .sort((a, b) => b.item.deleted - a.item.deleted);
  }

  // ---------------------------------------------------------------- from an item to its path

  // In full, as Python sees it: /work/Week 3/marks.csv, and /work for null.
  pathOf(id) { return [ROOT, ...this.wayTo(id).map(fileNameOf)].join("/"); }
  folderName(folder) { return this.get(folder)?.name || "My work"; }

  // The path code running in a folder would use to reach an item: ../Week
  // 2/marks.csv. Relative paths still work after a download, so they are the
  // ones offered first. A folder reaches itself as ".".
  relativePath(id, from) {
    const here = this.wayTo(from);
    const there = this.wayTo(id);
    let same = 0;
    while (same < here.length && here[same] === there[same]) same++;
    return [...here.slice(same).map(() => ".."), ...there.slice(same).map(fileNameOf)].join("/") || ".";
  }

  // ---------------------------------------------------------------- from a path to an item

  // Follows a path as code writes it, from a folder: relative (data.csv,
  // ../x.py) or from /work. The id it reaches, null for the top, or undefined
  // when there is nothing there.
  follow(path, folder) {
    let at = folder ?? null;
    let rest = path;
    if (path.startsWith("/")) {
      if (path !== ROOT && !path.startsWith(`${ROOT}/`)) return undefined;
      at = null;
      rest = path.slice(ROOT.length);
    }
    for (const part of rest.split("/")) {
      if (part === "" || part === ".") continue;
      if (at !== null && this.get(at)?.kind !== "folder") return undefined;
      if (part === "..") {
        if (at === null) return undefined;
        at = this.get(at).parent;
        continue;
      }
      const next = this.childNamed(at, part);
      if (!next) return undefined;
      at = next.id;
    }
    return at;
  }

  // The item a path names, or null. A path of only dots names none.
  resolve(path, folder) {
    if (!/[^./]/.test(path.startsWith(ROOT) ? path.slice(ROOT.length) : path)) return null;
    return this.get(this.follow(path, folder)) || null;
  }

  // The folder a path names: its id, null for the top, or undefined.
  folderAt(path, folder) {
    const at = this.follow(path, folder);
    return at === null || this.get(at)?.kind === "folder" ? at : undefined;
  }

  // Everything called this, capitals aside, nearest the top first.
  named(name) {
    return [...this.items.values()].filter((item) => isLive(item) && fold(fileNameOf(item)) === fold(name))
      .sort((a, b) => this.wayTo(a.id).length - this.wayTo(b.id).length);
  }

  // What a path typed so far could go on to, from a folder: the names in the
  // folder it has reached that start with what follows the last slash.
  // Folders end in a slash, so choosing one goes on into it.
  pathChoices(typed, folder) {
    const cut = typed.lastIndexOf("/") + 1;
    const at = this.folderAt(typed.slice(0, cut), folder);
    if (at === undefined) return [];
    const stem = fold(typed.slice(cut));
    const out = this.childrenOf(at).map((item) => ({ label: item.kind === "folder" ? `${item.name}/` : fileNameOf(item), kind: item.kind }))
      .filter((choice) => fold(choice.label).startsWith(stem));
    if (at !== null && "../".startsWith(stem) && !typed.slice(0, cut).replace(/\.\.\//g, "")) out.push({ label: "../", kind: "up" });
    return out;
  }

  // ---------------------------------------------------------------- names

  // The item already called this in a folder. Names are compared without
  // regard to capitals, since Windows and macOS would not tell them apart.
  clash(name, kind, folder, except = null) {
    const wanted = fold(withEnding(name, kind));
    return this.inFolder.get(folder)?.find((item) => item.id !== except && fold(fileNameOf(item)) === wanted) || null;
  }

  // Why a name can't be used in a folder, in a sentence, or null when it can.
  nameProblem(name, kind, folder, except = null) {
    const n = name.trim();
    if (!n) return "A name can't be empty.";
    if (n.includes("/")) return "A name can't have a / in it: in a path, / separates folders.";
    if (n === "." || n === "..") return "In a path that name means a folder, so it can't be a name.";
    const other = this.clash(n, kind, folder, except);
    return other ? `${this.folderName(folder)} already has ${article(other)} called ${other.name}.` : null;
  }

  // The name, or the name with a number added, so that it is free here:
  // data.csv, data 2.csv, data 3.csv. A number already on the end counts on
  // only where the name without it is here too, so it is a copy's number:
  // Lab 2 beside Lab gives Lab 3, but a second Week 3 is Week 3 2, not Week 2.
  freeName(name, kind, folder) {
    if (!this.clash(name, kind, folder)) return name;
    const [stem, ending] = cutEnding(name, kind);
    const bare = stem.replace(/ \d+$/, "");
    const base = bare !== stem && this.clash(`${bare}${ending}`, kind, folder) ? bare : stem;
    for (let n = 2; ; n++) if (!this.clash(`${base} ${n}${ending}`, kind, folder)) return `${base} ${n}${ending}`;
  }
  freeCopy(name, kind, folder) {
    for (let n = 1; ; n++) if (!this.clash(otherCopy(name, kind, n), kind, folder)) return otherCopy(name, kind, n);
  }

  // ---------------------------------------------------------------- plans

  // The tree with a plan carried out. A change to something that has gone
  // since the plan was made is passed over.
  after({ patches = [], drop = [] }) {
    if (!patches.length && !drop.length) return this;
    const next = new Tree();
    next.items = new Map(this.items);
    next.inFolder = new Map(this.inFolder);
    const set = (id, item) => {
      const was = next.items.get(id);
      if (isLive(was)) next.inFolder.set(was.parent, next.inFolder.get(was.parent).filter((other) => other !== was));
      if (item) next.items.set(id, item); else next.items.delete(id);
      if (isLive(item)) next.inFolder.set(item.parent, [...(next.inFolder.get(item.parent) || []), item]);
    };
    for (const patch of patches) if (next.items.has(patch.id) || patch.kind) set(patch.id, { ...next.items.get(patch.id), ...patch });
    for (const id of drop) set(id, null);
    return next;
  }

  // A folder or a notebook takes a name that is free. A file's name is asked
  // about where it is added, so it is taken as it is.
  planNewFolder(folder, name = "New folder") { return planNew("folder", folder, this.freeName(name, "folder", folder)); }

  // One whose folder has gone goes to the top.
  planNewNotebook({ id = newId(), parent, name, cells }) {
    const folder = isLive(this.get(parent)) ? parent : null;
    return planNew("notebook", folder, this.freeName(name, "notebook", folder), { cells }, { id });
  }

  // arrived: it was brought in, not made here, so a page waits for Run (sitecanvas.js).
  planNewFile(folder, name, bytes, { arrived = false } = {}) { return planNew("file", folder, name, new Uint8Array(bytes), { size: bytes.byteLength, ...(arrived && { arrived }) }); }

  planRename(id, name) { return { patches: [{ id, name: name.trim(), updated: Date.now() }] }; }

  // over: what is there already by that name, which goes to Recently deleted.
  // It may be the folder the thing is moved out of (Week 3/Week 3, moved up).
  planMove(id, folder, over = null) {
    const move = { patches: [{ id, parent: folder }] };
    return over ? joinPlans(move, this.after(move).planDelete(over)) : move;
  }

  // To Recently deleted, with everything inside it that isn't there already.
  planDelete(id) {
    const deleted = Date.now();
    const going = [this.get(id), ...this.inside(id)].filter(isLive);
    return { patches: going.map((item) => ({ id: item.id, deleted, deletedRoot: id })), count: going.length - 1 };
  }

  // Back where it was, or at the top if its folder has gone, with a number
  // added to its name if the name has been taken meanwhile.
  planPutBack(id) {
    const root = this.get(id);
    const parent = isLive(this.get(root.parent)) ? root.parent : null;
    const name = this.freeName(root.name, root.kind, parent);
    return { patches: this.deletedWith(id).map((item) => ({ id: item.id, deleted: null, deletedRoot: null, ...(item === root ? { parent, name } : {}) })) };
  }

  planDeleteNow(id) { return { drop: this.deletedWith(id).map((item) => item.id) }; }

  // Gone for good: what was deleted before this time. Something still here whose
  // folder is gone sits at the top.
  planForget(before) {
    const gone = (item) => !item || (item.deleted && item.deleted < before);
    const all = [...this.items.values()];
    return {
      drop: all.filter(gone).map((item) => item.id),
      patches: all.filter((item) => !gone(item) && item.parent && gone(this.get(item.parent))).map(({ id }) => ({ id, parent: null })),
    };
  }

  deletedWith(id) { return [...this.items.values()].filter((item) => item.deletedRoot === id); }

  // ---------------------------------------------------------------- keeping Python's copy the same

  // What must be done to Python's copy to go from this tree to the next, in
  // order: { op: "remove", path }, { op: "move", from, to }, { op: "mkdir",
  // path } and { op: "write", path, item }, whose bytes the caller adds.
  stepsTo(next, fresh = []) {
    // Whether a thing can stay in Python's copy, moved or not. One moved out of
    // a folder that is deleted, or into one that is new, is made again.
    const inBoth = ({ id }) => isLive(this.get(id)) && isLive(next.get(id));
    const stays = (id) => this.wayTo(id).length > 0 && [...this.wayTo(id), ...next.wayTo(id)].every(inBoth);
    // Those of the next tree that pass a test, each folder before what it holds.
    const those = (pass) => [...next.items.values()].filter((item) => isLive(item) && pass(item)).sort((a, b) => next.wayTo(a.id).length - next.wayTo(b.id).length);
    const moved = ({ id, parent, name }) => stays(id) && (this.get(id).parent !== parent || this.get(id).name !== name);
    const steps = [];
    // What goes with its folder needs no step of its own.
    for (const item of this.inside(null)) if (!stays(item.id) && (!item.parent || stays(item.parent))) steps.push({ op: "remove", path: this.pathOf(item.id) });
    // Each move is from where the moves before it have left the thing.
    let middle = this;
    for (const { id, parent, name } of those(moved)) {
      const from = middle.pathOf(id);
      middle = middle.after({ patches: [{ id, parent, name }] });
      steps.push({ op: "move", from, to: middle.pathOf(id) });
    }
    const write = (item) => ({ op: "write", path: next.pathOf(item.id), item });
    for (const item of those(({ id }) => !stays(id))) steps.push(item.kind === "folder" ? { op: "mkdir", path: next.pathOf(item.id) } : write(item));
    for (const id of fresh) if (stays(id)) steps.push(write(next.get(id)));
    return steps;
  }

  // What code changed, as a plan. reported: { removed, dirs, files: [{ path,
  // bytes }] }, paths under /work without it. steps: those on their way to
  // Python that it had not taken when the code ran, so what it reports is
  // where things were before them. own: the id of the notebook on show, whose
  // file code may read and not write.
  //   both: [{ id, name, other, path, bytes }], files changed here and by the
  //   code, where what the code wrote is kept beside the file as other.
  //   ownLost: whether the code deleted the open notebook's own file.
  planFromCode(reported, { steps = [], own = null } = {}) {
    let tree = this;
    let plan = {};
    const make = (made) => { plan = joinPlans(plan, made); tree = tree.after(made); return made.item; };
    const updated = Date.now();
    const both = [];
    let ownLost = false;
    const carried = (path) => through(`${ROOT}/${path}`, steps);

    // What is removed goes first, so a folder that became a file, or the
    // other way, comes out right; and a folder before what it held.
    for (const path of reported.removed.map(carried).filter(Boolean).sort((a, b) => a.length - b.length)) {
      const item = tree.resolve(path, null);
      if (!item) continue;
      if (item.id === own) ownLost = true; else make(tree.planDelete(item.id));
    }
    // The folder at a path, made if it isn't there: null for the top, and
    // undefined where a file is in the way.
    const folderFor = (path) => {
      let at = null;
      for (const name of path.slice(ROOT.length).split("/").filter(Boolean)) {
        const there = tree.childNamed(at, name) || make(planNew("folder", at, name));
        if (there.kind !== "folder") return undefined;
        at = there.id;
      }
      return at;
    };
    for (const path of reported.dirs.map(carried).filter(Boolean)) folderFor(path);

    for (const { path: was, bytes } of reported.files) {
      const path = carried(was);
      if (!path) continue;
      const cut = path.lastIndexOf("/");
      const folder = folderFor(path.slice(0, cut));
      if (folder === undefined) continue;
      const name = path.slice(cut + 1);
      const item = tree.childNamed(folder, name);
      if (item && item.id === own) continue;
      const cells = /\.ipynb$/i.test(name) && item?.kind !== "file" ? cellsIn(bytes) : null;
      if (item?.kind === "notebook") {
        // One that is no longer a notebook stays as it was.
        if (cells) make({ patches: [{ id: item.id, updated }], contents: [{ id: item.id, body: { cells } }] });
      } else if (item?.kind === "file" && writtenBy(`${ROOT}/${was}`, steps)) {
        // Typed into here, or added over, while the code that wrote it ran.
        const copy = make(tree.planNewFile(folder, tree.freeCopy(name, "file", folder), bytes));
        both.push({ id: item.id, name, other: copy.name, path: tree.pathOf(copy.id), bytes });
      } else if (item?.kind === "file") {
        make({ patches: [{ id: item.id, updated, size: bytes.byteLength }], contents: [{ id: item.id, body: bytes }] });
      } else if (!item) {
        make(cells ? planNew("notebook", folder, name.slice(0, -6), { cells }) : tree.planNewFile(folder, name, bytes));
      }
    }
    return { plan, both, ownLost };
  }
}

// The cells in the bytes of an .ipynb, or null if it isn't a notebook.
function cellsIn(bytes) {
  try { return fromIpynb(new TextDecoder().decode(bytes)).notebook.cells; } catch { return null; }
}

const isAt = (path, place) => path === place || path.startsWith(`${place}/`);

// Where a path is once the steps are taken, or null if one of them removes it.
function through(path, steps) {
  let at = path;
  for (const step of steps) {
    if (step.op === "move" && isAt(at, step.from)) at = step.to + at.slice(step.from.length);
    else if (step.op === "remove" && isAt(at, step.path)) return null;
  }
  return at;
}

// Whether one of the steps writes the file at a path.
function writtenBy(path, steps) { return steps.some((step, i) => step.op === "write" && step.path === through(path, steps.slice(0, i))); }
