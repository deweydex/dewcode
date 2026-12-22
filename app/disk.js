// Keeping a folder on the computer and My work the same (app/folder.js says
// when). Nothing here draws anything.
//
// The browser's copy (app/store.js) stays the one the page works from, so
// dewcode opens at once and goes on working when the folder is out of reach.
// For each item the store's third store holds a record of what the folder had
// when the two last agreed:
//
//   { id, path, dir, name, parent, mtime, size, hash, updated }
//
// path is where it is in the folder, with / between folders; name and parent
// are what My work called it and where it was; mtime, size and hash are the
// file's; updated is the item's. So each side can be asked what it has changed
// since, and only that is carried across:
//
//   pull   what changed in the folder comes into My work;
//   push   what changed in My work goes out to the folder.
//
// What both changed is kept twice: this one under its name, the folder's as
// "Lab (other copy)". Something gone from the folder goes to Recently deleted,
// as something deleted in the column does; something deleted in the column is
// deleted from the folder, and Recently deleted holds the copy.
//
// A file dewcode has no use for (USED, below) is never read, moved or deleted
// by itself; it is only counted, for the line that says it is not shown.

import { allItems, getContent, diskRecords, writeDisk, newId } from "./store.js";
import { fromIpynb } from "./formats.js";
import * as work from "./work.js";

// What dewcode, or code in it, can open: notebooks and code, data, words, web
// pages and what goes in them. A file with no ending is taken for text.
const USED = new Set(("ipynb py sql js mjs html htm css "
  + "csv tsv json jsonl geojson xml yaml yml toml ini cfg db sqlite sqlite3 xlsx xls parquet npy npz pkl pickle zip gz "
  + "txt md log tex rst "
  + "png jpg jpeg gif webp svg bmp ico mp3 wav ogg m4a mp4 webm woff woff2 ttf otf").split(" "));
export const BIGGEST = 50 * 1024 * 1024;
export const FOLDER = "@folder";

// What a computer makes that is nobody's work: a Mac's __MACOSX and
// .DS_Store, Windows' Thumbs.db, Python's and Jupyter's own copies, a file
// half written, and hidden files and folders generally.
export const JUNK = (part) => part.startsWith(".") || part.startsWith("~$") || part === "__MACOSX" || part === "__pycache__" || part === "node_modules"
  || /^(thumbs\.db|desktop\.ini)$/i.test(part) || /\.(crswap|tmp|crdownload)$/i.test(part);

const fold = (path) => path.normalize("NFC").toLocaleLowerCase();
const baseOf = (path) => path.slice(path.lastIndexOf("/") + 1);
const dirOf = (path) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
const join = (dir, name) => (dir ? `${dir}/${name}` : name);
const depth = (path) => path.split("/").length;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const missing = (err) => err?.name === "NotFoundError" || err?.name === "TypeMismatchError";

async function hashOf(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

function whyLeftOut(name, size) {
  const dot = name.lastIndexOf(".");
  if (dot > 0 && !USED.has(name.slice(dot + 1).toLowerCase())) return "type";
  return size > BIGGEST ? "size" : null;
}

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
const fileName = (item) => (item.kind === "notebook" ? `${safe(item.name)}.ipynb` : safe(item.name));

function numbered(name, n) {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? `${name.slice(0, dot)} ${n}${name.slice(dot)}` : `${name} ${n}`;
}
function otherCopy(name, kind, n) {
  const words = n > 1 ? ` (other copy ${n})` : " (other copy)";
  const dot = kind === "file" ? name.lastIndexOf(".") : -1;
  return dot > 0 ? `${name.slice(0, dot)}${words}${name.slice(dot)}` : `${name}${words}`;
}

// ------------------------------------------------------------------ the folder itself

async function dirAt(root, path, create = false) {
  let dir = root;
  for (const part of path.split("/").filter(Boolean)) dir = await dir.getDirectoryHandle(part, { create });
  return dir;
}

async function statOf(root, path) {
  try {
    const file = await (await (await dirAt(root, dirOf(path))).getFileHandle(baseOf(path))).getFile();
    return { mtime: file.lastModified, size: file.size };
  } catch (err) { if (missing(err)) return null; throw err; }
}

// What is at a path: { dir, size }, or null.
async function whatIsAt(root, path) {
  try {
    const file = await (await (await dirAt(root, dirOf(path))).getFileHandle(baseOf(path))).getFile();
    return { dir: false, size: file.size };
  } catch (err) {
    if (err.name === "NotFoundError") return null;
    if (err.name === "TypeMismatchError") return { dir: true, size: 0 };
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

// `was` is the file as it was last read. Gives the file as it is now, and
// whether another program had changed it by the time it moved.
async function moveFile(root, from, to, was = null) {
  const differs = (file) => !!was && (file.mtime !== was.mtime || file.size !== was.size);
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
    return { ...await statOf(root, to), changed: differs({ mtime: file.lastModified, size: file.size }) };
  }
  const at = await statOf(root, to);
  return { ...at, changed: !at || differs(at) };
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
      return new Map([...first].map(([path, at]) => [path, { ...then.get(there(path)), changed: at.changed || (then.get(there(path))?.changed ?? true) }]));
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
  const walk = async (dir, at) => {
    let any = false;
    let passed = false;
    const inside = [];
    for await (const [name, handle] of dir.entries()) {
      if (JUNK(name)) continue;
      any = true;
      inside.push([join(at, name), handle]);
    }
    const kept = await Promise.all(inside.map(async ([path, handle]) => {
      if (handle.kind === "directory") {
        const entry = { path, dir: true, handle };
        entries.set(path, entry);
        const worth = await walk(handle, path) || known(path);
        if (!worth) entries.delete(path);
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
    passed = kept.some(Boolean);
    return passed || !any;
  };
  await walk(root, "");
  left.sort((a, b) => a.path.localeCompare(b.path));
  return { entries, left };
}

// ------------------------------------------------------------------ what a file holds

const text = (bytes) => new TextDecoder().decode(bytes);

// A file as an item: a notebook where it reads as one. The notebook keeps the
// name it was given in dewcode if the file's name was made from it.
function read(path, bytes) {
  const name = baseOf(path);
  if (/\.ipynb$/i.test(name)) {
    try {
      const json = JSON.parse(text(bytes));
      const { notebook, files } = fromIpynb(json);
      const stem = name.slice(0, -6);
      const given = json.metadata?.dewcode?.name;
      return { kind: "notebook", name: typeof given === "string" && !given.includes("/") && safe(given) === stem ? given : stem, body: { cells: notebook.cells, format: 1 }, packed: files };
    } catch { /* not a notebook: a file */ }
  }
  return { kind: "file", name, body: bytes, packed: [] };
}

// Whether a file says what an item says. A notebook another program wrote is
// spaced and ordered differently, so notebooks are compared as dewcode writes them.
async function same(item, body, found) {
  if (item.kind !== found.kind) return false;
  const named = { ...item, name: "" };
  return await hashOf(work.bytesOf(named, body)) === await hashOf(work.bytesOf(named, found.body));
}

// ------------------------------------------------------------------ pull

// What changed in the folder, into My work. held(id) is true for a notebook
// that can't be changed under the student now (it is running, or being typed
// in): it is left for the next look.
// Gives { left, reopened: [ids], removed, both: [{ kept, other }], met: [...], again }.
export async function pull(root, { held = () => false } = {}) {
  const seen = new Map((await allItems()).map((i) => [i.id, i]));
  const base = new Map((await diskRecords()).filter((b) => b.id !== FOLDER).map((b) => [b.id, b]));
  const at = new Map([...base.values()].map((b) => [b.path, b]));
  const { entries, left } = await look(root, (path) => at.has(path));
  const out = { left, reopened: [], removed: 0, both: [], met: [], again: false };

  const tree = new Map(seen);         // My work as it will be
  const patched = new Map();          // id -> whole record
  const contents = [];
  const fresh = [];
  const dropped = [];                 // ids that go without a stop in Recently deleted
  const records = new Map();          // id -> record to put, or null to drop
  const now = Date.now();
  const live = (id) => tree.has(id) && !tree.get(id).deleted;
  const put = (item) => { const was = tree.get(item.id); if (was) unname(was); tree.set(item.id, item); patched.set(item.id, item); if (!item.deleted) names.set(key(item.parent, work.pyName(item)), item.id); };
  const key = (parent, name) => `${parent ?? ""}/${fold(name)}`;
  const names = new Map();
  for (const item of tree.values()) if (!item.deleted) names.set(key(item.parent, work.pyName(item)), item.id);
  const unname = (item) => { const k = key(item.parent, work.pyName(item)); if (names.get(k) === item.id) names.delete(k); };
  const taken = (parent, name, kind) => names.get(key(parent, kind === "notebook" ? `${name}.ipynb` : name));
  const freeOther = (parent, name, kind) => { for (let n = 1; ; n++) if (!taken(parent, otherCopy(name, kind, n), kind)) return otherCopy(name, kind, n); };
  const record = (id, more) => records.set(id, { ...(records.get(id) || base.get(id) || {}), id, ...more });
  const recordOf = (id) => (records.has(id) ? records.get(id) : base.get(id));

  // What the files hold, read once each.
  const readings = new Map();
  const bytesAt = async (entry) => {
    if (!readings.has(entry.path)) {
      const file = await entry.handle.getFile();
      const bytes = new Uint8Array(await file.arrayBuffer());
      readings.set(entry.path, { bytes, hash: await hashOf(bytes), mtime: file.lastModified, size: file.size });
    }
    return readings.get(entry.path);
  };
  const stats = (r) => ({ mtime: r.mtime, size: r.size, hash: r.hash });
  // Whether My work has changed an item since the two agreed.
  const changedHere = async (item, b) => item.updated !== b.updated && await hashOf(work.bytesOf(item, await getContent(item.id))) !== b.hash;

  const gone = [];
  const freshFiles = new Map();
  const freshDirs = [];
  for (const b of base.values()) { const e = entries.get(b.path); if (!e || e.dir !== b.dir) gone.push(b); }
  for (const e of entries.values()) {
    const b = at.get(e.path);
    if (b && b.dir === e.dir) continue;
    if (e.dir) freshDirs.push(e.path); else freshFiles.set(e.path, e);
  }
  freshDirs.sort((a, b) => depth(a) - depth(b));

  // A file gone from one place and the same file new in another was moved, or
  // renamed: it is still that notebook. Folders are followed by their files.
  const moves = new Map();           // id -> its new path
  const movedDirs = new Map();       // new path -> record
  for (const b of gone) {
    if (b.dir) continue;
    const alike = [...freshFiles.values()].filter((e) => e.size === b.size && ![...moves.values()].includes(e.path))
      .sort((x, y) => (baseOf(y.path) === baseOf(b.path)) - (baseOf(x.path) === baseOf(b.path)));
    for (const e of alike) {
      if ((await bytesAt(e)).hash !== b.hash) continue;
      moves.set(b.id, e.path);
      const from = b.path.split("/");
      const to = e.path.split("/");
      while (from.length > 1 && to.length > 1 && from.pop() === to.pop()) {
        const was = at.get(from.join("/"));
        const is = to.join("/");
        if (!was?.dir || entries.has(was.path) || !freshDirs.includes(is) || movedDirs.has(is) || [...movedDirs.values()].includes(was)) break;
        movedDirs.set(is, was);
        if (from[from.length - 1] !== to[to.length - 1]) break;
      }
      break;
    }
  }
  for (const path of moves.values()) freshFiles.delete(path);

  // The item for a folder at a path in the folder, made if My work has none
  // (or has since deleted it).
  const folders = new Map([...base.values()].filter((b) => b.dir && entries.get(b.path)?.dir).map((b) => [b.path, b.id]));
  const makeFolder = (path) => {
    const parent = folderAt(dirOf(path));
    const wanted = baseOf(path);
    const there = taken(parent, wanted, "folder");
    let id;
    if (there && tree.get(there).kind === "folder" && !recordOf(there)) id = there;
    else {
      id = newId();
      put({ id, parent, name: there ? freeOther(parent, wanted, "folder") : wanted, kind: "folder", created: now, updated: now });
    }
    record(id, { path, dir: true, name: tree.get(id).name, parent });
    folders.set(path, id);
    return id;
  };
  function folderAt(path) {
    if (!path) return null;
    const id = folders.get(path);
    if (id && live(id)) return id;
    if (id) records.set(id, null);
    return makeFolder(path);
  }
  for (const path of freshDirs) {
    const b = movedDirs.get(path);
    if (!b || !live(b.id)) { if (!folders.has(path)) makeFolder(path); continue; }
    const item = tree.get(b.id);
    const parent = folderAt(dirOf(path));
    if (item.name === b.name && item.parent === b.parent) {
      put({ ...item, parent, name: taken(parent, baseOf(path), "folder") ? freeOther(parent, baseOf(path), "folder") : baseOf(path), updated: now });
      record(b.id, { path, name: tree.get(b.id).name, parent });
    } else record(b.id, { path });
    folders.set(path, b.id);
  }

  const add = (parent, found, { name = found.name, stat = null, path = null } = {}) => {
    const id = newId();
    const item = { id, parent, name, kind: found.kind, created: now, updated: now, ...(found.kind === "file" ? { size: found.body.byteLength } : {}) };
    put(item);
    contents.push({ id, body: found.body });
    if (path) record(id, { path, dir: false, name: work.pyName(item), parent, updated: now, ...stat });
    packed.push(...found.packed.map((f) => ({ ...f, parent })));
    return item;
  };
  const packed = [];

  for (const [id, path] of moves) {
    const b = base.get(id);
    const item = tree.get(id);
    const r = await bytesAt(entries.get(path));
    if (!live(id)) { record(id, { path, ...stats(r) }); continue; }
    if (work.pyName(item) === b.name && item.parent === b.parent) {
      const parent = folderAt(dirOf(path));
      const found = read(path, r.bytes);
      const name = item.kind === "notebook" ? found.name : baseOf(path);
      const other = taken(parent, name, item.kind);
      const wasUpdated = item.updated === b.updated;
      put({ ...item, parent, name: other && other !== id ? freeOther(parent, name, item.kind) : name, updated: now });
      record(id, { path, ...stats(r), name: work.pyName(tree.get(id)), parent, updated: wasUpdated ? now : 0 });
    } else record(id, { path, ...stats(r) });
  }

  for (const b of base.values()) {
    const e = entries.get(b.path);
    if (b.dir || !e || e.dir || (e.mtime === b.mtime && e.size === b.size)) continue;
    const r = await bytesAt(e);
    const item = tree.get(b.id);
    if (r.hash === b.hash) { record(b.id, stats(r)); continue; }
    if (item && held(b.id)) { out.again = true; continue; }
    const found = read(b.path, r.bytes);
    if (!live(b.id)) {
      // Deleted here, changed there: the change is kept.
      records.set(b.id, null);
      const parent = folderAt(dirOf(b.path));
      add(parent, found, { name: taken(parent, found.name, found.kind) ? freeOther(parent, found.name, found.kind) : found.name, stat: stats(r), path: b.path });
      continue;
    }
    // A notebook's file that no longer reads as one (half copied, or broken by
    // another program) is written again from ours, and what it held is kept.
    if (found.kind !== item.kind && item.kind === "notebook") {
      if (r.size) add(item.parent, found, { name: freeOther(item.parent, found.name, "file") });
      record(b.id, { ...stats(r), updated: 0 });
      continue;
    }
    // A file that now reads as a notebook, as one seen before it had finished
    // arriving does, becomes that notebook.
    if (found.kind !== item.kind && !(await changedHere(item, b))) {
      unname(item);
      tree.delete(item.id);
      patched.delete(item.id);
      dropped.push(item.id);
      records.set(b.id, null);
      add(item.parent, found, { name: taken(item.parent, found.name, "notebook") ? freeOther(item.parent, found.name, "notebook") : found.name, stat: stats(r), path: b.path });
      continue;
    }
    if (await same(item, await getContent(item.id), found)) { record(b.id, { ...stats(r), updated: item.updated }); continue; }
    if (await changedHere(item, b)) {
      const other = add(item.parent, found, { name: freeOther(item.parent, item.name, item.kind) });
      record(b.id, { ...stats(r), updated: 0 });
      out.both.push({ kept: work.pyName(item), other: work.pyName(other) });
      continue;
    }
    put({ ...item, updated: now, ...(item.kind === "file" ? { size: r.size } : {}) });
    contents.push({ id: item.id, body: found.body });
    fresh.push(item.id);
    record(b.id, { ...stats(r), updated: now });
    out.reopened.push(item.id);
  }

  for (const [path, e] of [...freshFiles].sort(([a], [b]) => a.localeCompare(b))) {
    const r = await bytesAt(e);
    const found = read(path, r.bytes);
    const parent = folderAt(dirOf(path));
    const there = taken(parent, found.name, found.kind);
    if (!there) { add(parent, found, { stat: stats(r), path }); continue; }
    const item = tree.get(there);
    if (recordOf(there)) { add(parent, found, { name: freeOther(parent, found.name, found.kind), stat: stats(r), path }); continue; }
    // The same name in both, never matched before: one thing if they say the
    // same, or if the file was only ever begun. Otherwise both are kept, and
    // the folder's keeps its name, since another computer knows it by that.
    const link = { path, dir: false, name: work.pyName(item), parent, ...stats(r) };
    if (r.size === 0 && item.kind === found.kind) { record(there, { ...link, updated: 0 }); continue; }
    if (await same(item, await getContent(there), found)) { record(there, { ...link, updated: item.updated }); continue; }
    if (r.size === 0) { add(parent, found, { name: freeOther(parent, found.name, found.kind), stat: stats(r), path }); continue; }
    const name = freeOther(parent, item.name, item.kind);
    put({ ...item, name, updated: now });
    add(parent, found, { stat: stats(r), path });
    out.met.push({ kept: item.name, other: name });
  }

  // Files packed inside a notebook that is new here go beside it, as when one
  // is opened, unless the folder has them already.
  for (const f of packed) {
    const parts = f.path.split("/").filter((p) => p && p !== ".");
    if (parts.length !== 1 || taken(f.parent, parts[0], "file")) continue;
    const id = newId();
    put({ id, parent: f.parent, name: parts[0], kind: "file", created: now, updated: now, size: f.bytes.byteLength });
    contents.push({ id, body: f.bytes });
  }

  // Gone from the folder: to Recently deleted, unless it was changed here
  // since, when it is written back.
  const going = new Set();
  for (const b of gone) {
    if (b.dir || moves.has(b.id)) continue;
    records.set(b.id, null);
    if (!live(b.id)) continue;
    if (held(b.id) || await changedHere(tree.get(b.id), b)) continue;
    going.add(b.id);
  }
  for (const b of gone.filter((x) => x.dir).sort((x, y) => depth(y.path) - depth(x.path))) {
    if ([...movedDirs.values()].includes(b)) continue;
    records.set(b.id, null);
    if (!live(b.id)) continue;
    const kids = [...tree.values()].filter((i) => !i.deleted && i.parent === b.id);
    if (!kids.length) { dropped.push(b.id); unname(tree.get(b.id)); tree.delete(b.id); patched.delete(b.id); }
    else if (kids.every((k) => going.has(k.id))) going.add(b.id);
  }
  for (const id of going) {
    let top = id;
    while (going.has(tree.get(top).parent)) top = tree.get(top).parent;
    put({ ...tree.get(id), deleted: now, deletedRoot: top });
    if (top === id) out.removed++;
  }

  if (patched.size || dropped.length) {
    await work.ready();
    await work.run(() => {
      // Changed here while the folder was being read: look again. So too for
      // what is around a thing that comes in: put into a folder since deleted
      // it would be out of sight, and beside a name since taken, one of two.
      const as = (item) => JSON.stringify([item?.name, item?.parent ?? null, item?.updated, item?.deleted ?? null]);
      const moved = (id) => as(work.get(id)) !== as(seen.get(id));
      for (const id of [...patched.keys(), ...dropped]) if (moved(id) || held(id) && fresh.includes(id)) throw new Changed();
      for (const item of patched.values()) {
        if (item.deleted) continue;
        const other = work.clash(item.name, item.kind, item.parent, { except: item.id });
        if (other && moved(other.id) || item.parent && !patched.has(item.parent) && moved(item.parent)) throw new Changed();
      }
      const patches = [...patched.values()].map((p) => (work.get(p.id)?.opened ? { ...p, opened: work.get(p.id).opened } : p));
      return { patches, contents, drop: dropped, fresh };
    });
  }
  const changes = [...records];
  if (changes.length) await writeDisk({ put: changes.filter(([, r]) => r).map(([, r]) => r), drop: changes.filter(([, r]) => !r).map(([id]) => id) });
  return out;
}

// ------------------------------------------------------------------ push

// What changed in My work, out to the folder. Before a file is written over,
// moved or deleted it is looked at, and left alone if the folder's has changed
// since the two agreed: { again: true } then asks for a pull. What can't be
// done because another program has the file open is in held, and the rest goes.
export async function push(root, { looked = false, onStep = () => {}, onWrote = () => {} } = {}) {
  const items = new Map((await allItems()).map((i) => [i.id, i]));
  const base = new Map((await diskRecords()).filter((b) => b.id !== FOLDER).map((b) => [b.id, b]));
  const live = (item) => !!item && !item.deleted;
  const out = { again: false, wrote: 0, held: [] };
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
      out.wrote++;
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
    out.wrote++;
  }

  const files = [...items.values()].filter((i) => i.kind !== "folder" && live(i));
  const due = [];
  for (const i of files) {
    const b = base.get(i.id);
    if (!b || b.name !== work.pyName(i) || b.parent !== parentOf(i) || b.updated !== i.updated || await misnamed(b, fileName(i))) due.push(i);
  }
  for (const [n, item] of due.entries()) {
    onStep(n, due.length);
    const parent = parentOf(item);
    const dir = pathFor(parent);
    if (dir === undefined) { out.again = true; continue; }
    let b = base.get(item.id);
    const isNew = !b;
    if (b && !(await agrees(b))) { out.again = true; continue; }
    const name = work.pyName(item);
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
        out.wrote++;
        if (at.changed) { out.again = true; continue; }
      } else if (b) { b = { ...b, name, parent }; await save(b); }
      else b = { id: item.id, path, dir: false, name, parent, hash: null, updated: 0 };
    }
    if (b.updated === item.updated) continue;
    const bytes = work.bytesOf(item, await getContent(item.id));
    const hash = await hashOf(bytes);
    if (hash !== b.hash) {
      onWrote(b.path);
      try { b = { ...b, ...(await putFile(root, b.path, bytes, isNew ? null : b)), hash }; } catch (err) { heldUp(err, { what: "save", was: b.path, id: item.id }); continue; }
      out.wrote++;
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
    out.wrote++;
  }
  return out;
}
