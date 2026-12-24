// Keeping a folder on the computer and My work the same (app/folder.js says
// when). Nothing here draws anything.
//
// The browser's copy (app/store.js) stays the one the page works from, so
// dewcode opens at once and goes on working when the folder is out of reach.
// For each item the store's third store holds a record of what the folder had
// when the two last agreed:
//
//   { id, path, dir, name, parent, mtime, size, hash, says, updated }
//
// path is where it is in the folder, with / between folders; name and parent
// are what My work called it and where it was; mtime and size are the file's,
// and hash and says are fingerprints (below) of its bytes and of what it says;
// updated is the item's. So each side can be asked what it has changed since,
// and only that is carried across:
//
//   pull   what changed in the folder comes into My work, as app/agree.js decides;
//   push   what changed in My work goes out to the folder.
//
// What both changed is kept twice: this one under its name, the folder's as
// "Lab (other copy)". Something gone from the folder goes to Recently deleted,
// as something deleted in the column does; something deleted in the column is
// deleted from the folder, and Recently deleted holds the copy.
//
// A file dewcode has no use for (isUsed, app/textfile.js) is never read, moved
// or deleted by itself; it is only counted, for the line that says it is not
// shown.
//
// Both are handed the store (app/store.js), and pull My work (app/work.js), so
// they can be tested with a folder and a store that are only in memory.

import { JUNK, readThing } from "./adding.js";
import { baseOf, dirOf, depth, planFromFolder } from "./agree.js";
import { isUsed } from "./textfile.js";
import { Tree, bytesOf, fileNameOf, fold, isLive } from "./tree.js";

export const BIGGEST = 50 * 1024 * 1024;
export const FOLDER = "@folder";

const join = (dir, name) => (dir ? `${dir}/${name}` : name);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const missing = (err) => err?.name === "NotFoundError" || err?.name === "TypeMismatchError";

async function hashOf(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

const whyLeftOut = (name, size) => (!isUsed(name) ? "type" : size > BIGGEST ? "size" : null);

// ------------------------------------------------------------------ names

// Windows and the browser refuse some names a notebook can have ("What is
// 2?"), so the file has a name close to it and My work keeps its own.
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
function safe(text) {
  let name = text.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/^\s+|[\s.]+$/g, "");
  if (RESERVED.test(name.split(".")[0])) name = `${name.split(".")[0]}_${name.slice(name.split(".")[0].length)}`;
  if (/\.(lnk|scf|url|local|crswap|tmp|crdownload)$/i.test(name)) name += "_";
  if (JUNK(name)) name = `_${name.replace(/^\.+/, "")}`;
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 && name.length - dot < 12 ? name.slice(dot) : "";
  return `${name.slice(0, name.length - ext.length).slice(0, 120) || "Untitled"}${ext}`;
}
const fileName = (item) => fileNameOf({ ...item, name: safe(item.name) });

function numbered(name, n) {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? `${name.slice(0, dot)} ${n}${name.slice(dot)}` : `${name} ${n}`;
}

// ------------------------------------------------------------------ the folder itself

async function dirAt(root, path, create = false) {
  let dir = root;
  for (const part of path.split("/").filter(Boolean)) dir = await dir.getDirectoryHandle(part, { create });
  return dir;
}

// What is at a path: { dir, mtime, size }, or null.
async function whatIsAt(root, path) {
  try {
    const file = await (await (await dirAt(root, dirOf(path))).getFileHandle(baseOf(path))).getFile();
    return { dir: false, mtime: file.lastModified, size: file.size };
  } catch (err) {
    if (err.name === "NotFoundError") return null;
    if (err.name === "TypeMismatchError") return { dir: true };
    throw err;
  }
}

// Something changed while it was being looked at or written: it is looked at again.
export class Changed extends Error { constructor() { super("changed meanwhile"); this.name = "Changed"; } }

// The browser writes beside the file and swaps the two when it closes, which
// a virus scanner or a syncing app can stop for a moment by holding the file:
// so it is tried again before it is called a failure. `was` is the file as it
// was looked at, or null for a new one: it is looked at once more just before
// the swap, and one another program has saved meanwhile is left as it is.
async function putFile(root, path, bytes, was = null) {
  const dir = await dirAt(root, dirOf(path), true);
  const handle = await dir.getFileHandle(baseOf(path), { create: true });
  for (let tries = 0; ; tries++) {
    let writer = null;
    try {
      writer = await handle.createWritable();
      await writer.write(bytes);
      const now = await handle.getFile();
      if (was ? now.lastModified !== was.mtime || now.size !== was.size : now.size) throw new Changed();
      await writer.close();
      const file = await handle.getFile();
      if (file.size !== bytes.byteLength) throw new Changed();
      return { mtime: file.lastModified, size: file.size };
    } catch (err) {
      await writer?.abort().catch(() => {});
      if (err instanceof Changed) throw err;
      if (err.name === "NotAllowedError" || tries === 3) {
        if (!was) await dir.removeEntry(baseOf(path)).catch(() => {});
        throw err;
      }
      await pause(200 * 3 ** tries);
    }
  }
}

// The time given to a file that another program had changed by the time it was
// moved: one no file has, so that it still counts as changed.
const UNREAD = -1;

// `was` is the file as it was last read. Gives the file as it is now.
async function moveFile(root, from, to, was = null) {
  const now = (at, file = at) => (!at || (was && (file.mtime !== was.mtime || file.size !== was.size)) ? { size: 0, ...at, mtime: UNREAD } : at);
  const capitals = fold(from) === fold(to); // alone changed: the same file, to Windows and a Mac
  const old = await dirAt(root, dirOf(from));
  const handle = await old.getFileHandle(baseOf(from));
  const dir = await dirAt(root, dirOf(to), true);
  if (!capitals && await whatIsAt(root, to)) throw new Changed(); // it has arrived since
  try {
    if (capitals) await handle.move(dir, `${baseOf(to)}.moving`);
    await handle.move(dir, baseOf(to));
  } catch (err) {
    if (err.name === "NotAllowedError") throw err;
    const file = await handle.getFile();
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (capitals) await handle.remove?.();
    await putFile(root, to, bytes);
    // One that can't be taken from where it was hasn't moved, and isn't left
    // in both. (A virus scanner may be reading the new copy just then.)
    // Nor is one that was saved again while it was copied.
    if (!capitals) try {
      const now = await handle.getFile();
      if (now.lastModified !== file.lastModified || now.size !== file.size) throw new Changed();
      await old.removeEntry(baseOf(from));
    } catch (e) {
      for (const wait of [0, 200, 600]) { await pause(wait); if (await dir.removeEntry(baseOf(to)).then(() => true, () => false)) break; }
      throw e;
    }
    return now(await whatIsAt(root, to), { mtime: file.lastModified, size: file.size });
  }
  return now(await whatIsAt(root, to));
}

// A folder can't be renamed in place, so what it holds moves, the files
// dewcode doesn't show among it: all of it or none. A file open in another
// program may not move, and a folder left half in each place would be taken
// for two, and for one more with every try.
// Gives what moveFile gives for each file, by the path it had.
async function moveDir(root, from, to, read) {
  if (fold(from) === fold(to)) {
    const between = `${to} (moving)`;
    const first = await moveDir(root, from, between, read);
    const there = (path) => between + path.slice(from.length);
    try {
      const then = await moveDir(root, between, to, new Map([...first].map(([path, at]) => [there(path), at])));
      return new Map([...first.keys()].map((path) => [path, then.get(there(path))]));
    } catch (err) { await moveBack(root, between, from); throw err; }
  }
  const moved = new Map();
  try { await moveInside(root, from, to, read, moved); return moved; } catch (err) {
    if (missing(err) && !(await whatIsAt(root, from).catch(() => null))) throw err; // the folder itself has gone
    await moveBack(root, to, from);
    throw missing(err) ? new Changed() : err;
  }
}

async function insideOf(root, path) {
  const inside = [];
  for await (const [name, handle] of (await dirAt(root, path)).entries()) inside.push([name, handle.kind]);
  return inside;
}

async function moveInside(root, from, to, read, moved) {
  const inside = await insideOf(root, from);
  await dirAt(root, to, true);
  for (const [name, kind] of inside) {
    const path = join(from, name);
    try {
      if (kind === "directory") await moveInside(root, path, join(to, name), read, moved);
      else moved.set(path, await moveFile(root, path, join(to, name), read.get(path)));
    } catch (err) {
      // Another program's passing file, gone since: there is nothing to move.
      if (!missing(err) || await whatIsAt(root, path)) throw err;
    }
  }
  await (await dirAt(root, dirOf(from))).removeEntry(baseOf(from));
}

// As much of it as will go.
async function moveBack(root, from, to) {
  for (const [name, kind] of await insideOf(root, from).catch(() => [])) {
    await (kind === "directory" ? moveBack : moveFile)(root, join(from, name), join(to, name)).catch(() => {});
  }
  await dirAt(root, dirOf(from)).then((dir) => dir.removeEntry(baseOf(from))).catch(() => {});
}

// Everything in the folder: { entries: Map(path -> { path, dir, handle, mtime,
// size }), left: [{ path, why }] }. known(path) is true for what My work has
// already, which is never left out. A folder that holds only what is left out
// is left out with it.
export async function look(root, known = () => false) {
  const entries = new Map();
  const left = [];
  // Gives whether there is anything to show in it, or it is empty.
  const walk = async (dir, at) => {
    const inside = [];
    for await (const [name, handle] of dir.entries()) if (!JUNK(name)) inside.push([join(at, name), handle]);
    const kept = await Promise.all(inside.map(async ([path, handle]) => {
      if (handle.kind === "directory") {
        const worth = await walk(handle, path) || known(path);
        if (worth) entries.set(path, { path, dir: true, handle });
        return worth;
      }
      try {
        const file = await handle.getFile();
        const why = known(path) ? null : whyLeftOut(baseOf(path), file.size);
        if (why) { left.push({ path, why }); return false; }
        entries.set(path, { path, dir: false, handle, mtime: file.lastModified, size: file.size });
        return true;
      } catch (err) { if (missing(err)) return false; throw err; }
    }));
    return kept.some(Boolean) || !inside.length;
  };
  await walk(root, "");
  left.sort((a, b) => a.path.localeCompare(b.path));
  return { entries, left };
}

// ------------------------------------------------------------------ what a file holds

// A file as My work would have it: { kind, name, body, packed }, its body as
// the store keeps it. A notebook keeps the name it was given in dewcode if the
// file's name was made from it.
function read(path, bytes) {
<<<<<<< HEAD
  const { kind, name, notebook, files } = readThing({ name: baseOf(path), bytes });
  if (kind === "file") return { kind, name, body: bytes, packed: [] };
  const given = String(notebook.name);
  return { kind, name: !given.includes("/") && safe(given) === name ? given : name, body: { cells: notebook.cells }, packed: files };
=======
  const name = baseOf(path);
  if (/\.ipynb$/i.test(name)) {
    try {
      const json = JSON.parse(text(bytes));
      const { notebook, files } = fromIpynb(json);
      const stem = name.slice(0, -6);
      const given = json.metadata?.dewcode?.name;
      return { kind: "notebook", name: typeof given === "string" && !given.includes("/") && safe(given) === stem ? given : stem, body: { cells: notebook.cells }, packed: files };
    } catch { /* not a notebook: a file */ }
  }
  return { kind: "file", name, body: bytes, packed: [] };
>>>>>>> origin/main
}

// Two fingerprints of an item: hash, of the bytes of its file, and says, of
// what it says. A notebook another program wrote is spaced and ordered
// differently, so says is of the notebook as dewcode writes it, without its
// name and its cells' ids: a program that writes no ids gives it new ones each
// time it is read.
async function fingerprintsOf(item, body, bytes = bytesOf(item, body)) {
  const hash = await hashOf(bytes);
  if (item.kind !== "notebook") return { hash, says: hash };
  return { hash, says: await hashOf(bytesOf({ ...item, name: "" }, { cells: (body?.cells || []).map((cell) => ({ ...cell, id: undefined })) })) };
}

const recordsOf = async (store) => (await store.diskRecords()).filter((r) => r.id !== FOLDER);

// ------------------------------------------------------------------ pull

// What changed in the folder, into My work. held(id) is true for a notebook
// that can't be changed under the student now (it is running, or being typed
// in): it is left for the next look.
// Gives { left, removed, both, met, again } (app/agree.js; left is look's).
export async function pull(root, { store, work, held = () => false }) {
  // From the store, since another tab may have written what work.tree has yet to hear of.
  const tree = new Tree(await store.allItems());
  const records = await recordsOf(store);
  const recordAt = new Map(records.map((r) => [r.path, r]));
  const { entries: files, left } = await look(root, (path) => recordAt.has(path));

  // What each side says, read where it may have changed.
  const names = new Set();   // of the files that are new
  for (const file of files.values()) {
    const r = recordAt.get(file.path);
    if (file.dir || (r && r.mtime === file.mtime && r.size === file.size)) continue;
    const now = await file.handle.getFile();
    const bytes = new Uint8Array(await now.arrayBuffer());
    Object.assign(file, { mtime: now.lastModified, size: now.size }, read(file.path, bytes));
    Object.assign(file, await fingerprintsOf(file, file.body, bytes));
    if (!r) names.add(fold(fileNameOf(file)));
  }
  const recordOf = new Map(records.map((r) => [r.id, r]));
  const says = new Map();
  for (const item of tree.inside(null)) {
    const r = recordOf.get(item.id);
    const mayDiffer = r ? r.updated !== item.updated || files.get(r.path)?.hash : names.has(fold(fileNameOf(item)));
    if (item.kind !== "folder" && mayDiffer) says.set(item.id, (await fingerprintsOf(item, await store.getContent(item.id))).says);
  }

  const { plan, put, drop, ...out } = planFromFolder({ tree, records, files, says, held });
  if (plan.patches.length || plan.drop.length) {
    await work.ready();
    await work.run(() => { stillSo(plan, tree, work.tree, held); return plan; });
  }
  if (put.length || drop.length) await store.writeDisk({ put, drop });
  return { ...out, left };
}

// Whether a plan made on one tree can be carried out on another: Changed if
// anything it touches has changed here while the folder was being read. So too
// for what is around a thing that comes in: put into a folder since deleted it
// would be out of sight, and beside a name since taken, one of two.
function stillSo(plan, seen, now, held) {
  const as = (item) => JSON.stringify([item?.name, item?.parent, item?.updated, item?.deleted]);
  const changed = (id) => as(now.get(id)) !== as(seen.get(id));
  const will = seen.after(plan);
  const ids = new Set([...plan.patches.map((p) => p.id), ...plan.drop]);
  for (const id of ids) {
    if (changed(id) || (held(id) && plan.fresh.includes(id))) throw new Changed();
    const item = will.get(id);
    if (!isLive(item)) continue;
    const other = now.clash(item.name, item.kind, item.parent, id);
    if ((other && changed(other.id)) || (item.parent && !ids.has(item.parent) && changed(item.parent))) throw new Changed();
  }
}

// ------------------------------------------------------------------ push

<<<<<<< HEAD
// What changed in My work, out to the folder, in four passes. Before a file is
// written over, moved or deleted it is looked at, and left alone if the
// folder's has changed since the two agreed: again then asks for a pull. What
// can't be done because another program has the file open is in held, and the
// rest goes. looked: a pull has just been made, so what My work hasn't seen in
// the folder is what it doesn't show.
// Gives { again, held: [{ what: "save", "move" or "delete", was, to, dir, id }] }.
export async function push(root, { store, looked = false, onStep = () => {}, onWrote = () => {} }) {
  const tree = new Tree(await store.allItems());
  const out = new ToFolder(root, store, tree, await recordsOf(store), looked, onWrote);
  await out.deleteFiles();   // first, so that what replaces one can have its name
  await out.placeFolders();
  await out.writeFiles(onStep);
  await out.deleteFolders();
  await out.checkNumbered();
  return { again: out.again, held: out.held };
}

class ToFolder {
  constructor(root, store, tree, records, looked, onWrote) {
    Object.assign(this, { root, store, tree, looked, onWrote, again: false, held: [], numbered: [] });
    this.records = new Map(records.map((r) => [r.id, r]));
  }

  // Each record is written as soon as it is true, since dewcode may be closed
  // before the next step.
  async note(...records) {
    for (const r of records) this.records.set(r.id, r);
    await this.store.writeDisk({ put: records });
  }
  async forget(id) {
    this.records.delete(id);
    await this.store.writeDisk({ drop: [id] });
  }

  isLive(r) { return isLive(this.tree.get(r.id)); }
  deleted(dir) { return [...this.records.values()].filter((r) => r.dir === dir && !this.isLive(r)); }
  inside(r) { return [...this.records.values()].filter((x) => x.path.startsWith(`${r.path}/`)); }

  // Something another program may be in the way of. what goes in held if the
  // file is open there; the browser's name for that differs from one computer
  // to the next, so it is any refusal but the ones that stop everything: no
  // permission, no room. null when it couldn't be done.
  async attempt(what, paths, act) {
    this.onWrote(...paths);
    try { return await act(); } catch (err) {
      if (err instanceof Changed || missing(err)) this.again = true;
      else if (!(err instanceof DOMException) || ["NotAllowedError", "QuotaExceededError"].includes(err.name)) throw err;
      else this.held.push(what);
      return null;
    }
  }
  async remove(path) {
    await (await dirAt(this.root, dirOf(path))).removeEntry(baseOf(path));
    return true;
  }

  // -------------------------------------------------------------- names

  // Whether an item's file is where it should be, by the name it should have.
  // One that had to be numbered takes its name once it is free.
  async isPlaced(item, r) {
    if (!r || r.name !== fileNameOf(item) || r.parent !== item.parent) return false;
    const path = join(dirOf(r.path), fileName(item));
    return fold(path) === fold(r.path) || !!this.holderOf(path, item) || !!(await whatIsAt(this.root, path));
  }
  // What had the name may have moved on since, as when two swap names.
  async checkNumbered() {
    for (const item of this.numbered) if (!(await this.isPlaced(item, this.records.get(item.id)))) this.again = true;
  }
  holderOf(path, item) { return [...this.records.values()].find((r) => r.id !== item.id && fold(r.path) === fold(path)); }

  // A free path for an item, numbered where another item, or a file that isn't
  // shown, has the name. One a deleted folder still holds is free, and a new
  // folder takes over one that is there already. null: there is something there
  // that My work hasn't seen, so the folder is looked at first.
  async freePath(item, r) {
    const dir = item.parent ? this.records.get(item.parent)?.path : "";
    for (let n = 1; dir !== undefined; n++) {
      if (n === 2) this.numbered.push(item);
      const name = n === 1 ? fileName(item) : numbered(fileName(item), n);
      const path = join(dir, name);
      const holder = this.holderOf(path, item);
      if (holder?.dir && !this.isLive(holder)) { await this.forget(holder.id); return path; }
      if (holder) continue;
      if (r && fold(path) === fold(r.path)) return path;
      const there = await whatIsAt(this.root, path);
      if (!there || (there.dir && item.kind === "folder" && this.looked && !r)) return path;
      if (!this.looked || (!there.dir && !whyLeftOut(name, there.size))) break;
    }
    this.again = true;
    return null;
  }

  // -------------------------------------------------------------- the passes

  async deleteFiles() {
    for (const r of this.deleted(false)) {
      const there = await whatIsAt(this.root, r.path);
      if (there && !this.agrees(r, there)) continue;
      if (!there || await this.attempt({ what: "delete", was: r.path }, [r.path], () => this.remove(r.path))) await this.forget(r.id);
    }
  }
  // Whether a file is as the two last agreed. One that isn't is read first.
  agrees(r, there) {
    const same = !!there && there.mtime === r.mtime && there.size === r.size;
    if (!same) this.again = true;
    return same;
  }

  async placeFolders() {
    for (const item of this.tree.inside(null)) {
      const r = this.records.get(item.id);
      if (item.kind !== "folder" || await this.isPlaced(item, r)) continue;
      const path = await this.freePath(item, r);
      if (path === null) continue;
      const placed = { id: item.id, path, dir: true, name: item.name, parent: item.parent };
      if (r && r.path !== path) await this.moveFolder(r, placed);
      else {
        this.onWrote(path);
        await dirAt(this.root, path, true);
        await this.note(placed);
      }
    }
  }
  async moveFolder(r, placed) {
    const inside = this.inside(r);
    const now = await this.attempt({ what: "move", was: r.path, to: placed.path, dir: true }, [r.path, placed.path],
      () => moveDir(this.root, r.path, placed.path, new Map(inside.map((x) => [x.path, x]))));
    if (!now) return;
    const moved = inside.map((x) => ({ ...x, ...(x.dir ? {} : now.get(x.path) ?? { mtime: UNREAD }), path: placed.path + x.path.slice(r.path.length) }));
    if (moved.some((x) => x.mtime === UNREAD)) this.again = true;
    await this.note(placed, ...moved);
  }

  async writeFiles(onStep) {
    const due = [];
    for (const item of this.tree.inside(null)) {
      const r = this.records.get(item.id);
      if (item.kind !== "folder" && (r?.updated !== item.updated || !(await this.isPlaced(item, r)))) due.push(item);
    }
    for (const [n, item] of due.entries()) {
      onStep(n, due.length);
      const r = await this.placeFile(item, this.records.get(item.id));
      if (r && r.updated !== item.updated) await this.writeFile(item, r);
    }
    onStep(due.length, due.length);
  }
  // Its record, once its file is where it should be; null if it can't be yet.
  async placeFile(item, r) {
    if (r && !this.agrees(r, await whatIsAt(this.root, r.path))) return null;
    if (await this.isPlaced(item, r)) return r;
    const path = await this.freePath(item, r);
    if (path === null) return null;
    const placed = { ...r, id: item.id, path, dir: false, name: fileNameOf(item), parent: item.parent };
    if (!r) return placed;
    if (path !== r.path) {
      const now = await this.attempt({ what: "move", was: r.path, to: path }, [r.path, path], () => moveFile(this.root, r.path, path, r));
      if (!now) return null;
      Object.assign(placed, now);
    }
    await this.note(placed);
    if (placed.mtime !== UNREAD) return placed;
    this.again = true;
    return null;
  }
  async writeFile(item, r) {
    const body = await this.store.getContent(item.id);
    const bytes = bytesOf(item, body);
    const prints = await fingerprintsOf(item, body, bytes);
    const now = prints.hash === r.hash ? {} : await this.attempt({ what: "save", was: r.path, id: item.id }, [r.path], () => putFile(this.root, r.path, bytes, r.hash ? r : null));
    if (now) await this.note({ ...r, ...now, ...prints, updated: item.updated });
  }

  // Deepest first. One that still holds something dewcode doesn't show stays
  // on the computer.
  async deleteFolders() {
    for (const r of this.deleted(true).sort((a, b) => depth(b.path) - depth(a.path))) {
      if (this.inside(r).length) { this.again = true; continue; }
      const done = await this.attempt({ what: "delete", was: r.path, dir: true }, [r.path], () => this.remove(r.path).catch((err) => {
        if (!missing(err) && err.name !== "InvalidModificationError") throw err;
        return true;
      }));
      if (done) await this.forget(r.id);
    }
  }
=======
// What changed in My work, out to the folder. Before a file is written over,
// moved or deleted it is looked at, and left alone if the folder's has changed
// since the two agreed: { again: true } then asks for a pull. What can't be
// done because another program has the file open is in held, and the rest goes.
export async function push(root, { looked = false, onStep = () => {}, onWrote = () => {} } = {}) {
  const items = new Map((await allItems()).map((i) => [i.id, i]));
  const base = new Map((await diskRecords()).filter((b) => b.id !== FOLDER).map((b) => [b.id, b]));
  const live = (item) => !!item && !item.deleted;
  const out = { again: false, held: [] };
  const save = async (...records) => { for (const r of records) base.set(r.id, r); await writeDisk({ put: records }); };
  const forget = async (id) => { base.delete(id); await writeDisk({ drop: [id] }); };
  const agrees = async (b) => { const s = await statOf(root, b.path); return !!s && s.mtime === b.mtime && s.size === b.size; };
  const parentOf = (item) => (item.parent && live(items.get(item.parent)) ? item.parent : null);
  const pathFor = (parent) => (parent ? base.get(parent)?.path : "");
  // The browser's name for a file held open differs from one computer to the
  // next, so it is any refusal but the ones that stop everything: no
  // permission, no room, no folder.
  const heldUp = (err, what) => {
    if (err instanceof Changed) out.again = true;
    else if (!(err instanceof DOMException) || missing(err) || ["NotAllowedError", "QuotaExceededError"].includes(err.name)) throw err;
    else out.held.push(what);
  };

  // A free path in the folder for an item, numbered where another item or a
  // file that isn't shown has the name. One a deleted folder still holds is
  // free, and a new folder takes over one that is there already. null: there is
  // something there that My work hasn't seen, so the folder is looked at first.
  const freePath = async (dir, name, self, isDir = false) => {
    const used = new Map([...base.values()].filter((b) => b.id !== self).map((b) => [fold(b.path), b]));
    const own = self ? fold(base.get(self).path) : null;
    for (let n = 1; ; n++) {
      const path = join(dir, n === 1 ? name : numbered(name, n));
      const holder = used.get(fold(path));
      if (holder?.dir && !live(items.get(holder.id))) { await forget(holder.id); return path; }
      if (holder) continue;
      if (fold(path) === own) return path;
      const there = await whatIsAt(root, path);
      if (!there || (there.dir && isDir && looked && !self)) return path;
      if (!looked || (!there.dir && !whyLeftOut(baseOf(path), there.size))) return null;
    }
  };
  // The name an item's file should have, when it had to be numbered and the
  // other has since gone.
  const free = async (path, self) => ![...base.values()].some((b) => b.id !== self && fold(b.path) === fold(path)) && !(await whatIsAt(root, path));
  const misnamed = async (b, name) => baseOf(b.path) !== name && fold(baseOf(b.path)) !== fold(name) && await free(join(dirOf(b.path), name), b.id);

  // Files deleted here go first, so what replaces one can have its name.
  for (const b of [...base.values()]) {
    if (b.dir || live(items.get(b.id))) continue;
    if (await statOf(root, b.path)) {
      if (!(await agrees(b))) { out.again = true; continue; }
      onWrote(b.path);
      try { await (await dirAt(root, dirOf(b.path))).removeEntry(baseOf(b.path)); } catch (err) { heldUp(err, { what: "delete", was: b.path }); continue; }
    }
    await forget(b.id);
  }

  const level = (item) => { let n = 0; for (let i = item; i && n < 200; i = items.get(parentOf(i))) n++; return n; };
  const folders = [...items.values()].filter((i) => i.kind === "folder" && live(i)).sort((a, b) => level(a) - level(b));
  for (const item of folders) {
    const parent = parentOf(item);
    const dir = pathFor(parent);
    if (dir === undefined) { out.again = true; continue; }
    const b = base.get(item.id);
    if (b && b.name === item.name && b.parent === parent && !(await misnamed(b, safe(item.name)))) continue;
    const path = await freePath(dir, safe(item.name), b ? item.id : null, true);
    if (path === null) { out.again = true; continue; }
    onWrote(path);
    if (!b || b.path === path) {
      await dirAt(root, path, true);
      await save({ id: item.id, path, dir: true, name: item.name, parent });
    } else {
      onWrote(b.path);
      // A file changed there and not yet read is moved with the rest, and
      // still counts as changed: its time is set to one no file has.
      const inside = [...base.values()].filter((x) => x.path.startsWith(`${b.path}/`));
      let at = null;
      try { at = await moveDir(root, b.path, path, new Map(inside.map((x) => [x.path, x]))); } catch (err) {
        if (missing(err)) { await forget(item.id); out.again = true; } else heldUp(err, { what: "move", was: b.path, to: path, dir: true });
        continue;
      }
      const moved = [{ ...b, path, name: item.name, parent }];
      for (const x of inside) {
        const now = at.get(x.path);
        const unread = !x.dir && (!now || now.changed);
        if (unread) out.again = true;
        moved.push({ ...x, path: path + x.path.slice(b.path.length), ...(x.dir ? {} : unread ? { mtime: -1 } : { mtime: now.mtime, size: now.size }) });
      }
      await save(...moved);
    }
  }

  const files = [...items.values()].filter((i) => i.kind !== "folder" && live(i));
  const due = [];
  for (const i of files) {
    const b = base.get(i.id);
    if (!b || b.name !== fileNameOf(i) || b.parent !== parentOf(i) || b.updated !== i.updated || await misnamed(b, fileName(i))) due.push(i);
  }
  for (const [n, item] of due.entries()) {
    onStep(n, due.length);
    const parent = parentOf(item);
    const dir = pathFor(parent);
    if (dir === undefined) { out.again = true; continue; }
    let b = base.get(item.id);
    const isNew = !b;
    if (b && !(await agrees(b))) { out.again = true; continue; }
    const name = fileNameOf(item);
    if (!b || b.name !== name || b.parent !== parent || baseOf(b.path) !== fileName(item)) {
      const path = await freePath(dir, fileName(item), b ? item.id : null);
      if (path === null) { out.again = true; continue; }
      if (b && path !== b.path) {
        onWrote(b.path, path);
        let at = null;
        try { at = await moveFile(root, b.path, path, b); } catch (err) { heldUp(err, { what: "move", was: b.path, to: path }); continue; }
        // Saved by another program just before it moved: it counts as changed.
        b = { ...b, path, name, parent, mtime: at.changed ? -1 : at.mtime, size: at.size ?? b.size };
        await save(b);
        if (at.changed) { out.again = true; continue; }
      } else if (b) { b = { ...b, name, parent }; await save(b); }
      else b = { id: item.id, path, dir: false, name, parent, hash: null, updated: 0 };
    }
    if (b.updated === item.updated) continue;
    const bytes = bytesOf(item, await getContent(item.id));
    const hash = await hashOf(bytes);
    if (hash !== b.hash) {
      onWrote(b.path);
      try { b = { ...b, ...(await putFile(root, b.path, bytes, isNew ? null : b)), hash }; } catch (err) { heldUp(err, { what: "save", was: b.path, id: item.id }); continue; }
    }
    await save({ ...b, updated: item.updated });
  }
  onStep(due.length, due.length);

  // Folders deleted here, deepest first. One that still holds something
  // dewcode doesn't show stays on the computer.
  for (const b of [...base.values()].filter((x) => x.dir && !live(items.get(x.id))).sort((x, y) => depth(y.path) - depth(x.path))) {
    if ([...base.values()].some((r) => r.path.startsWith(`${b.path}/`))) { out.again = true; continue; }
    onWrote(b.path);
    try { await (await dirAt(root, dirOf(b.path))).removeEntry(baseOf(b.path)); } catch (err) {
      if (!missing(err) && err.name !== "InvalidModificationError") { heldUp(err, { what: "delete", was: b.path, dir: true }); continue; }
    }
    await forget(b.id);
  }
  return out;
>>>>>>> origin/main
}
