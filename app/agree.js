// What to do when the folder on the computer and My work differ. Nothing here
// reads or writes: app/disk.js hands over what each side has, with a record
// for each thing of what the two had when they last agreed, and carries out
// the plan that comes back.

import { planUnpack } from "./adding.js";
import { fileNameOf, isLive, joinPlans } from "./tree.js";

// Paths in the folder have / between folders, and none at the start.
export const baseOf = (path) => path.slice(path.lastIndexOf("/") + 1);
export const dirOf = (path) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
export const depth = (path) => path.split("/").length;
const isNotebookFile = (path) => /\.ipynb$/i.test(path);

// For a file both have had: down the side, what became of the folder's since
// the two agreed; across, what became of ours.
//   trash    ours goes to Recently deleted
//   forget   there is no longer a record: ours, if there is one, is written again
//   note     the record alone is brought up to date, and ours goes out if it changed
//   take     My work has theirs now
//   both     ours keeps the name and is written again, with theirs beside it
//   new      theirs comes in as something new
const WHAT_TO_DO = {
  //          as it was here   changed here   deleted here
  gone:      ["trash",         "forget",      "forget"],
  "as it was": ["note",        "note",        "note"],
  changed:   ["take",          "both",        "new"],
  broken:    ["both",          "both",        "new"],   // a notebook's file that no longer reads as one
  whole:     ["new",           "both",        "new"],   // a file that now reads as a notebook, as one seen half copied does
};
const HERE = ["as it was", "changed", "deleted"];

// Which record each file and folder belongs to: the one at its path, or, for a
// file gone from one place while the same file is new in another, the one that
// moved. A folder has moved when a file in it has, and kept its own name.
//   found: record's id -> its file or folder. fresh, freshDirs: the paths of
//   those no record is for.
function matched(records, files) {
  const at = new Map(records.map((r) => [r.path, r]));
  const found = new Map();
  const fresh = new Set();
  const freshDirs = new Set();
  for (const f of files.values()) {
    const r = at.get(f.path);
    if (r && r.dir === f.dir) found.set(r.id, f); else (f.dir ? freshDirs : fresh).add(f.path);
  }
  for (const r of records) {
    if (r.dir || found.has(r.id)) continue;
    const same = [...fresh].filter((path) => files.get(path).hash === r.hash && isNotebookFile(path) === isNotebookFile(r.path));
    const path = same.find((p) => baseOf(p) === baseOf(r.path)) || same[0];
    if (!path) continue;
    found.set(r.id, files.get(path));
    fresh.delete(path);
    let [was, is] = [r.path, path];
    while (baseOf(was) === baseOf(is)) {
      [was, is] = [dirOf(was), dirOf(is)];
      const folder = at.get(was);
      if (!folder || found.has(folder.id) || !freshDirs.has(is)) break;
      found.set(folder.id, files.get(is));
      freshDirs.delete(is);
    }
  }
  return { found, fresh, freshDirs };
}

// What changed in the folder, as a plan for My work.
//   tree      My work, as the store has it
//   records   [{ id, path, dir, name, parent, mtime, size, hash, says, updated }] (app/disk.js)
//   files     Map(path -> { path, dir, mtime, size }), and for a file that is
//             new or has changed, what it holds: { hash, says, kind, name, body, packed }
//   says      Map(id -> what ours says), for ours that may have changed
//   held(id)  whether it can't be changed just now
// Gives { plan, put, drop, removed, both, met, again }: put and drop are the
// records to write and to let go; removed is how many things went to Recently
// deleted; both and met are [{ kept, other }], what is now kept twice; again is
// true when something held was passed over.
export function planFromFolder({ tree, records, files, says, held = () => false }) {
  const coming = new FromFolder(tree, records, files, says, held);
  coming.whereThingsAre();
  coming.whatBothHad();
  coming.seenFirst();
  coming.unpack();
  coming.foldersGone();
  return coming.result();
}

class FromFolder {
  constructor(tree, records, files, says, held) {
    Object.assign(this, { tree, records, files, says, held }, matched(records, files));
    this.plan = joinPlans();
    this.noted = new Map(records.map((r) => [r.id, r]));   // the records as they will be
    this.folders = new Map();   // path in the folder -> the id of its folder here
    this.packed = [];           // [{ files, folder }]: what came inside notebooks
    this.going = new Set();     // ids on their way to Recently deleted
    this.out = { both: [], met: [], again: false };
  }

  // From here on, tree is My work with this carried out.
  make(plan) {
    this.plan = joinPlans(this.plan, plan);
    this.tree = this.tree.after(plan);
    return plan.item;
  }

  note(id, more) { this.noted.set(id, { ...this.noted.get(id), id, ...more }); }

  // The name, or one that is free, for what comes into a folder.
  nameFor(name, kind, folder, self = null) { return this.tree.clash(name, kind, folder, self) ? this.tree.freeCopy(name, kind, folder) : name; }

  // The folder here for a folder there, made if My work has none.
  folderAt(path) {
    if (!path) return null;
    const known = this.folders.get(path);
    if (known && isLive(this.tree.get(known))) return known;
    if (known) this.noted.delete(known);   // deleted here, and something new is in it
    const parent = this.folderAt(dirOf(path));
    const name = baseOf(path);
    const there = this.tree.clash(name, "folder", parent);
    const item = there?.kind === "folder" && !this.noted.has(there.id) ? there : this.make(this.tree.planNewFolder(parent, this.nameFor(name, "folder", parent)));
    this.note(item.id, { path, dir: true, name: item.name, parent });
    this.folders.set(path, item.id);
    return item.id;
  }

  // Something new here, with what it holds.
  add(folder, name, { kind, body, packed }) {
    if (packed.length) this.packed.push({ files: packed, folder });
    return this.make(kind === "notebook" ? this.tree.planNewNotebook({ parent: folder, name, cells: body.cells }) : this.tree.planNewFile(folder, name, body, { arrived: true }));
  }

  // The same, for a file in the folder that is now this one.
  bring(file) {
    const folder = this.folderAt(dirOf(file.path));
    this.agreed(this.add(folder, this.nameFor(file.name, file.kind, folder), file), file);
  }
  agreed(item, file) { this.note(item.id, { path: file.path, dir: false, name: fileNameOf(item), parent: item.parent, updated: item.updated, ...stateOf(file) }); }

  // -------------------------------------------------------------- the steps

  // What moved there moves here, each folder before what it holds.
  whereThingsAre() {
    const moved = new Map();
    for (const r of this.records) {
      const file = this.found.get(r.id);
      if (r.dir && file) this.folders.set(file.path, r.id);
      if (file && file.path !== r.path) moved.set(file.path, r);
    }
    for (const path of [...this.freshDirs, ...moved.keys()].sort((a, b) => depth(a) - depth(b))) {
      if (moved.has(path)) this.follow(moved.get(path), this.files.get(path)); else this.folderAt(path);
    }
  }

  follow(r, file) {
    const item = this.tree.get(r.id);
    if (!isLive(item)) { this.note(r.id, { path: file.path }); return; }
    const parent = this.folderAt(dirOf(file.path));
    // Moved here too: ours stands, and is sent. So it does when a folder was
    // put into another here, and that one into it there: each would be inside
    // the other without end.
    const oursMoved = fileNameOf(item) !== r.name || item.parent !== r.parent;
    if (oursMoved || parent === r.id || this.tree.isInside(parent, r.id)) { this.note(r.id, { path: file.path, parent }); return; }
    const name = this.nameFor(file.name ?? baseOf(file.path), item.kind, parent, r.id);
    this.make({ patches: [{ id: r.id, parent, name }] });
    this.note(r.id, { path: file.path, parent, name: fileNameOf({ ...item, name }) });
  }

  // Files that have gone come first, so that what comes in can have their names.
  whatBothHad() {
    const files = this.records.filter((r) => !r.dir);
    for (const r of files.filter((x) => !this.found.has(x.id))) this.settle(r, null);
    for (const r of files) if (this.found.get(r.id)?.hash) this.settle(r, this.found.get(r.id));
  }

  settle(r, file) {
    const item = this.tree.get(r.id);
    const says = this.says.get(r.id);
    const held = isLive(item) && this.held(r.id);
    const there = became(r, file, item);
    const here = !isLive(item) ? "deleted" : (says !== undefined && says !== r.says) || (!file && held) ? "changed" : "as it was";
    if (held && file && there !== "as it was") { this.out.again = true; return; }
    if (file && file.says === says) { this.note(r.id, { ...stateOf(file), updated: item.updated }); return; }   // the same change in both
    const what = WHAT_TO_DO[there][HERE.indexOf(here)];
    if (what === "note") this.note(r.id, stateOf(file));
    if (what === "take") this.take(r, item, file);
    if (what === "both") this.keepBoth(r, item, file, here === "changed");
    if (what === "trash" || what === "forget" || what === "new") this.noted.delete(r.id);
    if (what === "trash") this.trash(r.id);
    if (what === "new") {
      if (isLive(item)) this.make({ drop: [r.id] });
      this.bring(file);
    }
  }

  take(r, item, file) {
    const updated = Date.now();
    this.make({ patches: [{ id: r.id, updated, ...(file.kind === "file" ? { size: file.size } : {}) }], contents: [{ id: r.id, body: file.body }], fresh: [r.id] });
    if (file.packed.length) this.packed.push({ files: file.packed, folder: item.parent });
    // An .ipynb holds its notebook's name: one renamed here is written again.
    this.note(r.id, { ...stateOf(file), updated: fileNameOf(item) === r.name ? updated : 0 });
  }

  // An empty file has nothing to keep.
  keepBoth(r, item, file, tell) {
    this.note(r.id, { ...stateOf(file), updated: 0 });
    if (!file.size) return;
    const other = this.add(item.parent, this.tree.freeCopy(file.kind === item.kind ? item.name : file.name, file.kind, item.parent), file);
    if (tell) this.out.both.push({ kept: fileNameOf(item), other: fileNameOf(other) });
  }

  trash(id) {
    this.going.add(id);
    this.make({ patches: [{ id, deleted: Date.now(), deletedRoot: id }] });
  }

  seenFirst() {
    for (const path of [...this.fresh].sort()) {
      const file = this.files.get(path);
      const folder = this.folderAt(dirOf(path));
      const ours = this.tree.clash(file.name, file.kind, folder);
      if (!ours || ours.kind === "folder" || this.noted.has(ours.id)) { this.bring(file); continue; }
      // The same name in both, never matched before: one thing if they say the
      // same, or if the file was only ever begun.
      if (!file.size || file.says === this.says.get(ours.id)) {
        this.agreed(ours, file);
        if (!file.size) this.note(ours.id, { updated: 0 });
        continue;
      }
      // Otherwise both are kept, and the folder's keeps its name, since
      // another computer knows it by that.
      const name = this.tree.freeCopy(ours.name, ours.kind, folder);
      this.make({ patches: [{ id: ours.id, name }] });
      this.bring(file);
      this.out.met.push({ kept: ours.name, other: name });
    }
  }

  // Once everything is in: the folder often has the packed files too.
  unpack() { for (const { files, folder } of this.packed) this.make(planUnpack(this.tree, files, folder)); }

  // Deepest first. One that is empty goes with nothing to keep, and one whose
  // things have all gone to Recently deleted goes with them.
  foldersGone() {
    for (const r of this.records.filter((x) => x.dir && !this.found.has(x.id)).sort((a, b) => depth(b.path) - depth(a.path))) {
      this.noted.delete(r.id);
      if (!isLive(this.tree.get(r.id)) || this.tree.childrenOf(r.id).length) continue;
      if ([...this.going].some((id) => this.tree.get(id).parent === r.id)) this.trash(r.id); else this.make({ drop: [r.id] });
    }
  }

  result() {
    // What went with its folder comes back with it.
    const roots = [...this.going].map((id) => ({ id, deletedRoot: this.tree.wayTo(id).find((item) => this.going.has(item.id)).id }));
    this.make({ patches: roots });
    const before = new Set(this.records);
    return {
      ...this.out, plan: this.plan, removed: roots.filter(({ id, deletedRoot }) => id === deletedRoot).length,
      put: [...this.noted.values()].filter((r) => !before.has(r)),
      drop: this.records.filter((r) => !this.noted.has(r.id)).map((r) => r.id),
    };
  }
}

const stateOf = ({ mtime, size, hash, says }) => ({ mtime, size, hash, says });

function became(r, file, item) {
  if (!file) return "gone";
  if (file.says === r.says) return "as it was";
  if (!item || item.kind === file.kind) return "changed";
  return item.kind === "notebook" ? "broken" : "whole";
}
