// The student's work as one tree: folders, notebooks and files, kept in this
// browser (app/store.js) and copied into Python under /work, which the column
// shows as My work. Every change goes through here, so the column, the store
// and Python agree.
//
// A change is planned first: the items it changes, as patches, and the
// contents it writes. From the tree before and the tree after come the steps
// Python must take (remove, move, mkdir, write) and the warnings about paths
// a change would break. The steps go to Python at once and the store changes
// at once; neither waits for the other. A cell running meanwhile finishes
// before Python takes the steps, so what it reports names paths as they were
// before them: those paths are carried through the steps still on their way
// (through()) before they are written here.
//
// After each cell Python says what its code changed (engine/worker.js), and
// fromPython() writes that here. Something a cell deletes goes to Recently
// deleted, like something deleted in the column.

import { allItems, write, getItem, getContent, getContents, blankNotebook, newId } from "./store.js";
import { contentsOf } from "./saver.js";
import { toIpynb, fromIpynb } from "./formats.js";
import { pathsOnPage } from "./addresses.js";

export const ROOT = "/work";
const KEEP_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
const ORDER = { folder: 0, notebook: 1, file: 2 };

let items = new Map();          // id -> item, every item, deleted ones too
let loading = null;
let python = null;              // { engine, notebook }: the open notebook's Python, and the notebook if it is the student's
const listeners = new Set();
const bothKept = new Set();     // told when a file changed in two places, and both are kept
const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("dewcode-work") : null;

// The store is written in one order: what Python changed and what the column
// changed, as each arrives. Changes from the column are also taken one at a
// time, so one is planned on the tree the last one left.
let writing = Promise.resolve();
let acting = Promise.resolve();
const serial = (work) => { const next = writing.then(work); writing = next.catch(() => {}); return next; };
// A change from the column is planned once what Python reported has been written.
export const act = (work) => { const next = acting.then(() => writing).then(work); acting = next.catch(() => {}); return next; };
// Once what Python reported, and every change before now, is in the store.
export const settled = () => writing;
let onTheirWay = [];   // steps sent to Python and not yet taken, in order

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function tell() { for (const fn of listeners) fn(); }
// fn({ id, name, other }): the file that kept its name, and what the other
// version of it is called now.
export function onBothKept(fn) { bothKept.add(fn); return () => bothKept.delete(fn); }
const tellBoth = (what) => { for (const fn of bothKept) fn(what); };
function changed() { tell(); channel?.postMessage("changed"); }
// Another dewcode tab changed something: read the tree again. Its Python keeps
// its own copy. The page on show looks at what it holds (written, below).
channel?.addEventListener("message", () => { load().then(tell, () => {}); });

export async function load() {
  const all = await allItems();
  const cutoff = Date.now() - KEEP_DAYS * DAY;
  const expired = all.filter((i) => i.deleted && i.deleted < cutoff);
  if (expired.length) await write({ drop: expired.map((i) => i.id) });
  items = new Map(all.filter((i) => !expired.includes(i)).map((i) => [i.id, i]));
  // Something whose folder was deleted for good sits at the top.
  for (const item of items.values()) if (item.parent && !items.has(item.parent)) items.set(item.id, { ...item, parent: null });
  return items;
}

export function ready() { return (loading ||= load().catch((err) => { loading = null; throw err; })); }

// ------------------------------------------------------------------ reading the tree

export const get = (id) => items.get(id);
export const all = () => items;
export const isLive = (item) => !!item && !item.deleted;
export const pyName = (item) => (item.kind === "notebook" ? `${item.name}.ipynb` : item.name);
const byName = (a, b) => ORDER[a.kind] - ORDER[b.kind] || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });

// Each folder's live children, sorted: folders, notebooks, files, by name.
// Worked out once per tree, since the column and the path checks ask often.
const indexes = new WeakMap();
function index(map) {
  let found = indexes.get(map);
  if (found) return found;
  found = new Map();
  for (const item of map.values()) {
    if (!isLive(item)) continue;
    if (!found.has(item.parent)) found.set(item.parent, []);
    found.get(item.parent).push(item);
  }
  for (const list of found.values()) list.sort(byName);
  indexes.set(map, found);
  return found;
}
export const childrenOf = (parent, map = items) => index(map).get(parent) || [];
const childNamed = (parent, name, map) => childrenOf(parent, map).find((i) => pyName(i) === name);

export function pathOf(id, map = items) {
  const parts = [];
  for (let item = map.get(id), n = 0; item && n < 200; item = item.parent ? map.get(item.parent) : null, n++) parts.unshift(pyName(item));
  return [ROOT, ...parts].join("/");
}
export const folderPath = (folder, map = items) => (folder ? pathOf(folder, map) : ROOT);
export const folderName = (folder, map = items) => (folder ? map.get(folder)?.name || "My work" : "My work");

// Every item inside a folder, at any depth, live or not.
function within(id, map = items) {
  const out = [];
  const walk = (parent) => { for (const item of map.values()) if (item.parent === parent) { out.push(item); if (item.kind === "folder") walk(item.id); } };
  walk(id);
  return out;
}

export function isInside(id, folder, map = items) {
  for (let item = map.get(id); item; item = item.parent ? map.get(item.parent) : null) if (item.parent === folder) return true;
  return false;
}

export function notebooks(map = items) { return [...map.values()].filter((i) => i.kind === "notebook" && isLive(i)); }

// The notebooks opened last, newest first.
export function recent(count = 3) {
  return notebooks().filter((n) => n.opened).sort((a, b) => b.opened - a.opened).slice(0, count);
}

// What Recently deleted holds: each thing deleted, with how many went with it.
export function recentlyDeleted() {
  return [...items.values()].filter((i) => i.deleted && i.deletedRoot === i.id)
    .map((i) => ({ item: i, count: [...items.values()].filter((j) => j.deletedRoot === i.id).length - 1 }))
    .sort((a, b) => b.item.deleted - a.item.deleted);
}

// A path as code writes it, from a folder: relative (data.csv, ../x.py,
// ./notes) or from /work. The item it names, or null.
export function resolve(literal, folder, map = items) {
  let item;
  let rest;
  if (literal === ROOT || literal.startsWith(`${ROOT}/`)) { item = null; rest = literal.slice(ROOT.length); } else if (literal.startsWith("/")) return null;
  else { item = folder ? map.get(folder) : null; rest = literal; }
  let named = false;
  for (const part of rest.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") { if (!item) return null; item = item.parent ? map.get(item.parent) : null; continue; }
    if (item && item.kind !== "folder") return null;
    item = childNamed(item ? item.id : null, part, map);
    if (!item) return null;
    named = true;
  }
  return named ? item : null;
}

// The path code running in a folder would use to reach an item: relative,
// as ../Week 2/marks.csv. Relative paths still work after a download, so
// they are the ones offered first. A folder reaches itself as ".".
export function relativePath(id, from, map = items) {
  const chain = (start) => { const out = []; for (let at = start, n = 0; at && n < 200; at = map.get(at)?.parent ?? null, n++) out.unshift(at); return out; };
  const a = chain(from);
  const b = chain(id);
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) same++;
  return [...Array(a.length - same).fill(".."), ...b.slice(same).map((i) => pyName(map.get(i)))].join("/") || ".";
}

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

// Everything in My work called this, capitals aside, nearest first.
export function named(name, map = items) {
  const wanted = name.toLocaleLowerCase();
  return [...map.values()].filter((i) => isLive(i) && pyName(i).toLocaleLowerCase() === wanted)
    .sort((x, y) => pathOf(x.id, map).split("/").length - pathOf(y.id, map).split("/").length);
}

// The folder a path names, from a folder: its id, null for /work, or
// undefined when there is none.
export function folderAt(literal, folder, map = items) {
  let at;
  let rest;
  if (literal === ROOT || literal.startsWith(`${ROOT}/`)) { at = null; rest = literal.slice(ROOT.length); } else if (literal.startsWith("/")) return undefined;
  else { at = folder; rest = literal; }
  for (const part of rest.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") { if (at === null) return undefined; at = map.get(at)?.parent ?? null; continue; }
    const next = childNamed(at, part, map);
    if (!next || next.kind !== "folder") return undefined;
    at = next.id;
  }
  return at;
}

// What a path typed so far could go on to, from a folder: the names in the
// folder it has reached that start with what follows the last slash.
// Folders end in a slash, so choosing one goes on into it.
export function pathChoices(typed, folder, map = items) {
  const cut = typed.lastIndexOf("/") + 1;
  const at = folderAt(typed.slice(0, cut), folder, map);
  if (at === undefined) return [];
  const stem = typed.slice(cut).toLocaleLowerCase();
  const out = childrenOf(at, map).map((i) => ({ label: i.kind === "folder" ? `${i.name}/` : pyName(i), kind: i.kind }))
    .filter((c) => c.label.toLocaleLowerCase().startsWith(stem));
  if (at !== null && "../".startsWith(stem) && !typed.slice(0, cut).replace(/\.\.\//g, "")) out.push({ label: "../", kind: "up" });
  return out;
}

// ------------------------------------------------------------------ names

const article = (item) => ({ folder: "a folder", notebook: "a notebook", file: "a file" })[item.kind];
const fold = (text) => text.toLocaleLowerCase();
const fullName = (name, kind) => (kind === "notebook" ? `${name}.ipynb` : name);

// The item already called this in a folder. Names are compared without
// regard to capitals, since Windows and macOS would not tell them apart.
export function clash(name, kind, parent, { except = null, map = items } = {}) {
  const wanted = fold(fullName(name, kind));
  return childrenOf(parent, map).find((i) => i.id !== except && fold(pyName(i)) === wanted) || null;
}

// Why a name can't be used here, in a sentence, or null when it can.
export function nameProblem(name, { parent = null, kind, except = null, map = items } = {}) {
  const n = name.trim();
  if (!n) return "A name can't be empty.";
  if (n.includes("/")) return "A name can't have a / in it: in a path, / separates folders.";
  if (n === "." || n === "..") return "In a path that name means a folder, so it can't be a name.";
  const other = clash(n, kind, parent, { except, map });
  if (other) return `${folderName(parent, map)} already has ${article(other)} called ${other.name}.`;
  return null;
}

// The name, or the name with a number added, so that it is free here:
// data.csv, data 2.csv, data 3.csv. A number already on the end counts on
// only where the name without it is here too, so it is a copy's number:
// Lab 2 beside Lab gives Lab 3, but a second Week 3 is Week 3 2, not Week 2.
export function freeName(name, kind, parent, map = items) {
  if (!clash(name, kind, parent, { map })) return name;
  const dot = kind === "file" ? name.lastIndexOf(".") : -1;
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  const bare = stem.replace(/ \d+$/, "");
  const base = bare !== stem && clash(`${bare}${ext}`, kind, parent, { map }) ? bare : stem;
  for (let n = 2; ; n++) if (!clash(`${base} ${n}${ext}`, kind, parent, { map })) return `${base} ${n}${ext}`;
}

// The name for the second of two versions of one thing, both kept because
// each had changes of its own: marks (other copy).csv.
export function otherCopy(name, kind, n = 1) {
  const words = n > 1 ? ` (other copy ${n})` : " (other copy)";
  const dot = kind === "file" ? name.lastIndexOf(".") : -1;
  return dot > 0 ? `${name.slice(0, dot)}${words}${name.slice(dot)}` : `${name}${words}`;
}
function freeCopy(name, kind, parent, map = items) {
  for (let n = 1; ; n++) if (!clash(otherCopy(name, kind, n), kind, parent, { map })) return otherCopy(name, kind, n);
}

// ------------------------------------------------------------------ plans

// A plan: { patches: [{ id, ...fields }], contents: [{ id, body }], drop: [ids],
// fresh: [ids whose contents Python must be given again], quiet: only other
// tabs need hear }. A patch for a new item is the whole item.
function after(plan, map = items) {
  const next = new Map(map);
  for (const patch of plan.patches || []) next.set(patch.id, { ...(next.get(patch.id) || {}), ...patch });
  for (const id of plan.drop || []) next.delete(id);
  return next;
}

export function planNewFolder(parent, name = "New folder") {
  const now = Date.now();
  const item = { id: newId(), parent, name: freeName(name, "folder", parent), kind: "folder", created: now, updated: now };
  return { patches: [item], item };
}

export function planNewNotebook(notebook) {
  const parent = notebook.parent && isLive(items.get(notebook.parent)) ? notebook.parent : null;
  const now = Date.now();
  const item = { id: notebook.id, parent, name: freeName(notebook.name, "notebook", parent), kind: "notebook", created: notebook.created || now, updated: now };
  return { patches: [item], contents: [{ id: item.id, body: { cells: notebook.cells, format: 1 } }], item };
}

export function planNewFile(parent, name, bytes) {
  const now = Date.now();
  const item = { id: newId(), parent, name, kind: "file", created: now, updated: now, size: bytes.byteLength };
  return { patches: [item], contents: [{ id: item.id, body: new Uint8Array(bytes) }], item };
}

export function planRename(id, name) {
  return { patches: [{ id, name: name.trim(), updated: Date.now() }] };
}

export function planMove(id, parent) {
  return { patches: [{ id, parent }] };
}

// To Recently deleted, with everything inside it that isn't there already.
export function planDelete(id, now = Date.now()) {
  const inside = within(id).filter(isLive);
  return { patches: [{ id, deleted: now, deletedRoot: id }, ...inside.map((i) => ({ id: i.id, deleted: now, deletedRoot: id }))], count: inside.length };
}

// Back where it was, or at the top if its folder has gone, with a number
// added to its name if the name has been taken meanwhile.
export function planPutBack(rootId) {
  const root = items.get(rootId);
  const parent = root.parent && isLive(items.get(root.parent)) ? root.parent : null;
  const name = freeName(root.name, root.kind, parent);
  const group = [...items.values()].filter((i) => i.deletedRoot === rootId);
  return { patches: group.map((i) => ({ id: i.id, deleted: null, deletedRoot: null, ...(i.id === rootId ? { parent, name } : {}) })) };
}

export function planDeleteNow(rootId) {
  return { drop: [...items.values()].filter((i) => i.deletedRoot === rootId).map((i) => i.id) };
}

export function joinPlans(...plans) {
  return {
    patches: plans.flatMap((p) => p.patches || []), contents: plans.flatMap((p) => p.contents || []),
    drop: plans.flatMap((p) => p.drop || []), fresh: plans.flatMap((p) => p.fresh || []),
  };
}

// ------------------------------------------------------------------ carrying a plan out

const encoder = new TextEncoder();
export function bytesOf(item, body) {
  if (item.kind === "notebook") return encoder.encode(JSON.stringify(toIpynb({ name: item.name, cells: body?.cells || [] }), null, 1));
  return body instanceof Uint8Array ? body : new Uint8Array(body || 0);
}

const depth = (id, map) => { let d = 0; for (let i = map.get(id); i?.parent; i = map.get(i.parent)) d++; return d; };

// What Python must do to go from one tree to the other.
async function stepsFor(before, next, plan) {
  const steps = [];
  const was = (id) => isLive(before.get(id));
  const is = (id) => isLive(next.get(id));
  for (const [id, item] of before) {
    if (was(id) && !is(id) && !(item.parent && was(item.parent) && !is(item.parent))) steps.push({ op: "remove", path: pathOf(id, before) });
  }
  const moved = [...next.values()].filter((i) => is(i.id) && was(i.id) && (before.get(i.id).parent !== i.parent || before.get(i.id).name !== i.name))
    .sort((a, b) => depth(a.id, next) - depth(b.id, next));
  const middle = new Map(before);
  for (const item of moved) {
    const from = pathOf(item.id, middle);
    middle.set(item.id, { ...middle.get(item.id), parent: item.parent, name: item.name });
    steps.push({ op: "move", from, to: pathOf(item.id, middle) });
  }
  const created = [...next.values()].filter((i) => is(i.id) && !was(i.id)).sort((a, b) => depth(a.id, next) - depth(b.id, next));
  const fresh = (plan.fresh || []).filter((id) => is(id) && was(id)).map((id) => next.get(id));
  const given = new Map((plan.contents || []).map((c) => [c.id, c.body]));
  const wanted = [...created, ...fresh].filter((i) => i.kind !== "folder" && !given.has(i.id)).map((i) => i.id);
  const read = wanted.length ? await getContents(wanted) : new Map();
  const own = python?.notebook?.id;
  for (const item of [...created, ...fresh]) {
    const path = pathOf(item.id, next);
    if (item.kind === "folder") steps.push({ op: "mkdir", path });
    else steps.push({ op: "write", path, bytes: bytesOf(item, given.get(item.id) ?? read.get(item.id)), readonly: item.id === own });
  }
  // The open notebook's code runs in its folder, and can't write its own file.
  if (own && is(own) && pathOf(own, before) !== pathOf(own, next)) {
    steps.push({ op: "place", cwd: folderPath(next.get(own).parent, next), readonly: pathOf(own, next) });
  }
  return steps;
}

// The steps to Python, and the change to the store, together (see the top).
export async function commit(plan) {
  await ready();
  const next = after(plan);
  if (python) {
    const steps = await stepsFor(items, next, plan);
    if (steps.length) {
      onTheirWay.push(steps);
      const taken = () => { onTheirWay = onTheirWay.filter((s) => s !== steps); };
      python.engine.change(steps).then(taken, taken);
    }
  }
  return serial(() => apply(plan));
}

// A path Python reported, as it will be once the steps on their way are
// taken; null if one of them removes it.
function through(path, steps) {
  let full = `${ROOT}/${path}`;
  for (const s of steps.flat()) {
    if (s.op === "move" && (full === s.from || full.startsWith(`${s.from}/`))) full = s.to + full.slice(s.from.length);
    else if (s.op === "remove" && (full === s.path || full.startsWith(`${s.path}/`))) return null;
  }
  return full.slice(ROOT.length + 1);
}

// Whether one of those steps writes the file at this path: what was typed
// into it here, or added over it, while the code ran.
function writtenOver(path, steps) {
  let full = `${ROOT}/${path}`;
  for (const s of steps.flat()) {
    if (s.op === "move" && (full === s.from || full.startsWith(`${s.from}/`))) full = s.to + full.slice(s.from.length);
    else if (s.op === "write" && s.path === full) return true;
  }
  return false;
}

// Patches are laid over the tree as it is now, which may hold what a cell
// changed after the plan was made.
async function apply(plan) {
  const merged = new Map();
  for (const patch of plan.patches || []) merged.set(patch.id, { ...(merged.get(patch.id) || items.get(patch.id) || {}), ...patch });
  const contents = plan.contents || [];
  for (const { id, written } of contents) merged.set(id, { ...(merged.get(id) || items.get(id)), written: written || newId() });
  await write({ items: [...merged.values()], contents: contents.map(({ id, body }) => ({ id, body })), drop: plan.drop || [] });
  const next = new Map(items);
  for (const record of merged.values()) next.set(record.id, record);
  for (const id of plan.drop || []) next.delete(id);
  items = next;
  if (plan.quiet) channel?.postMessage("changed"); else changed();
}

// A plan, or a function that makes one: made in its turn, on the tree the
// change before it left, so a name it picks is still free when it is used.
export const run = (plan) => act(async () => { const made = typeof plan === "function" ? plan() : plan; await commit(made); return made; });

// ------------------------------------------------------------------ saving what is on show

// An item's `written` names the last writing of its contents, whoever wrote
// them: a page, code, another tab, or the folder on the computer. A page keeps
// the name of the one it has on show, so it can tell when there is a newer.

const nextOf = (item, name) => ({
  updated: Math.max(Date.now(), item.updated + 1),
  ...(name && name !== item.name && !nameProblem(name, { parent: item.parent, kind: item.kind, except: item.id }) ? { name } : {}),
});
export const same = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);

// Two tabs that save at the same moment take turns, so the second sees what
// the first wrote.
const alone = (work) => (navigator.locks ? navigator.locks.request("dewcode-save", work) : work());

// Puts what a page holds in the store: a notebook's { cells } with its name,
// or a file's bytes. known is the writing the page has on show, and by the
// page's own mark. If something else has written it since, both versions are
// kept: the page's under the name, the other beside it. Gives the name of this
// writing, or null if the item has gone.
export function save(id, body, { known, by, name = null }) {
  return act(() => alone(async () => {
    await ready();
    const item = await getItem(id);
    if (!isLive(item)) return null;
    const written = `${by} ${newId()}`;
    const file = item.kind === "file";
    const plan = {
      patches: [{ id, ...nextOf(item, name), ...(file ? { size: body.byteLength } : {}) }],
      contents: [{ id, body, written }],
      fresh: file ? [id] : [],
    };
    if (item.written !== known && !item.written?.startsWith(`${by} `)) {
      const there = await getContent(id);
      if (!same(bytesOf(item, there), bytesOf(item, body))) {
        const other = freeCopy(item.name, item.kind, item.parent);
        await commit(joinPlans(plan, file ? planNewFile(item.parent, other, there) : planNewNotebook({ ...blankNotebook(other, there.cells), parent: item.parent })));
        tellBoth({ id, name: item.name, other });
        return written;
      }
    }
    // The tree looks the same for a notebook's cells, so only other tabs hear.
    await commit({ ...plan, quiet: !file && !plan.patches[0].name });
    return written;
  }));
}

// The window is closing: written now, in this task, without waiting for the
// queues, which the page may not live to see drain. Python is going too, so it
// is told nothing. Gives the name of this writing.
export function saveAtOnce(id, body, { by, name = null }) {
  const item = items.get(id);
  if (!isLive(item)) return Promise.resolve(null);
  const written = `${by} ${newId()}`;
  const record = { ...item, ...nextOf(item, name), written, ...(item.kind === "file" ? { size: body.byteLength } : {}) };
  items = new Map(items).set(id, record);
  return write({ items: [record], contents: [{ id, body }] }).then(() => written);
}

// A notebook that is new to My work: a blank one, an example, a copy, one
// brought in. It takes the name it is given there.
export async function saveNotebook(notebook) {
  await ready();
  const { item } = await run(() => planNewNotebook(notebook));
  Object.assign(notebook, { name: item.name, parent: item.parent, written: items.get(item.id).written });
}

// A notebook made and left empty: not kept, and not in Recently deleted.
export function forget(id) { return run({ drop: [id] }); }

export function markOpened(id) {
  return serial(async () => {
    const item = items.get(id);
    if (!item) return;
    const record = { ...item, opened: Date.now() };
    await write({ items: [record], quiet: true });
    items = new Map(items).set(id, record);
    changed();
  });
}

// Everything live inside a folder (My work for null), at any depth, folders
// before what they hold.
export function liveInside(folder, map = items) {
  const out = [];
  const walk = (parent) => { for (const item of childrenOf(parent, map)) { out.push(item); if (item.kind === "folder") walk(item.id); } };
  walk(folder);
  return out;
}

// The bytes of notebooks and files, as a download carries them: a notebook
// as its .ipynb.
export async function bytesFor(ids) {
  const bodies = await contentsOf(ids);
  const out = new Map();
  for (const id of ids) {
    const item = items.get(id);
    if (!item || item.kind === "folder") continue;
    out.set(id, bytesOf(item, bodies.get(id)));
  }
  return out;
}

export function notebookBytes(notebook) { return bytesOf({ kind: "notebook", name: notebook.name }, { cells: notebook.cells }); }

// ------------------------------------------------------------------ Python

// While a notebook is open, its Python, and the notebook if it is the
// student's own (the Tour and a shared notebook have no place in the tree).
export function usePython(engine, notebook = null) { python = engine ? { engine, notebook } : null; }

// Everything Python starts with: the tree, notebooks as .ipynb files, the
// folder its code runs in, and the notebook's own file, which it may read but
// not write.
export async function pythonFiles(notebookId) {
  await ready();
  const live = [...items.values()].filter(isLive).sort((a, b) => depth(a.id, items) - depth(b.id, items));
  const bodies = await getContents(live.filter((i) => i.kind !== "folder").map((i) => i.id));
  // Without what was deleted while its contents were read, as an empty
  // notebook is when another opens in its place.
  const entries = live.filter((i) => isLive(items.get(i.id))).map((i) => (i.kind === "folder" ? { path: pathOf(i.id), dir: true } : { path: pathOf(i.id), bytes: bytesOf(i, bodies.get(i.id)) }));
  const own = notebookId && isLive(items.get(notebookId)) ? items.get(notebookId) : null;
  return { entries, cwd: own ? folderPath(own.parent) : ROOT, readonly: own ? pathOf(own.id) : null };
}

// What a cell changed, from Python: { removed, dirs, files: [{ path, bytes }] },
// paths under /work without it. Applied removals first, so a folder that
// became a file (or the other way) comes out right.
export function fromPython(reported) {
  // Carried through what is on its way now, as the report arrives.
  const ahead = onTheirWay.slice();
  const carry = (list) => list.map((path) => through(path, ahead)).filter((p) => p !== null);
  const changes = {
    removed: carry(reported.removed), dirs: carry(reported.dirs),
    files: reported.files.map((f) => ({ ...f, path: through(f.path, ahead), over: writtenOver(f.path, ahead) })).filter((f) => f.path !== null),
  };
  return serial(async () => {
    const now = Date.now();
    let map = new Map(items);
    const records = [];
    const contents = [];
    const own = python?.notebook?.id;
    let ownLost = false;
    const both = [];
    const put = (record) => { map = new Map(map).set(record.id, record); records.push(record); };
    const find = (path) => resolve(`${ROOT}/${path}`, null, map);

    for (const path of [...changes.removed].sort((a, b) => a.length - b.length)) {
      const item = find(path);
      if (!item) continue;
      if (item.id === own) { ownLost = true; continue; }
      const group = [item, ...within(item.id, map).filter(isLive)];
      for (const i of group) put({ ...i, deleted: now, deletedRoot: item.id });
    }
    const folder = (path) => {
      let parent = null;
      for (const part of path.split("/").filter(Boolean)) {
        let next = childNamed(parent, part, map);
        if (!next) { next = { id: newId(), parent, name: part, kind: "folder", created: now, updated: now }; put(next); }
        if (next.kind !== "folder") return undefined;
        parent = next.id;
      }
      return parent;
    };
    for (const path of changes.dirs) folder(path);
    for (const { path, bytes, over } of changes.files) {
      const cut = path.lastIndexOf("/");
      const parent = folder(path.slice(0, cut + 1));
      if (parent === undefined) continue;
      const name = path.slice(cut + 1);
      const item = childNamed(parent, name, map);
      if (item?.kind === "notebook") {
        if (item.id === own) continue;  // read-only to code; what it wrote isn't taken
        try {
          const { notebook } = fromIpynb(new TextDecoder().decode(bytes));
          put({ ...item, updated: now });
          contents.push({ id: item.id, body: { cells: notebook.cells, format: 1 } });
        } catch { /* not a notebook any more: the notebook stays as it was */ }
      } else if (item?.kind === "file" && over) {
        // The student changed the file while the code that wrote it ran. The
        // file is as they left it, in Python too once it takes the step on its
        // way, and what the code wrote is kept beside it.
        const other = freeCopy(name, "file", parent, map);
        put({ id: newId(), parent, name: other, kind: "file", created: now, updated: now, size: bytes.byteLength });
        contents.push({ id: records[records.length - 1].id, body: bytes });
        both.push({ id: item.id, name, other });
        python?.engine.change([{ op: "write", path: pathOf(records[records.length - 1].id, map), bytes }]).catch(() => {});
      } else if (item?.kind === "file") {
        put({ ...item, updated: now, size: bytes.byteLength });
        contents.push({ id: item.id, body: bytes });
      } else if (!item) {
        let made = false;
        // A .ipynb a cell writes is a notebook, if it reads as one.
        if (/\.ipynb$/i.test(name)) {
          try {
            const { notebook } = fromIpynb(new TextDecoder().decode(bytes));
            put({ id: newId(), parent, name: name.slice(0, -6), kind: "notebook", created: now, updated: now });
            contents.push({ id: records[records.length - 1].id, body: { cells: notebook.cells, format: 1 } });
            made = true;
          } catch { /* kept as a file */ }
        }
        if (!made) {
          put({ id: newId(), parent, name, kind: "file", created: now, updated: now, size: bytes.byteLength });
          contents.push({ id: records[records.length - 1].id, body: bytes });
        }
      }
    }
    // The open notebook's own file was deleted by code: it comes back.
    if (ownLost && python) {
      const item = items.get(own);
      python.engine.change([{ op: "write", path: pathOf(own), bytes: bytesOf(item, { cells: python.notebook.cells }), readonly: true }]).catch(() => {});
    }
    if (!records.length) return;
    for (const { id } of contents) put({ ...map.get(id), written: newId() });
    const latest = new Map();
    for (const r of records) latest.set(r.id, r);
    await write({ items: [...latest.values()], contents });
    items = map;
    changed();
    both.forEach(tellBoth);
  });
}

// ------------------------------------------------------------------ paths a change would break

// The paths in a cell's code: what is between quotes, and the files an
// import names (import helper reads helper.py).
export function pathsIn(source) {
  const found = new Set();
  for (const m of source.matchAll(/(["'])((?:\\.|(?!\1)[^\\\n])+)\1/g)) if (m[2].length < 200) found.add(m[2]);
  for (const m of source.matchAll(/^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w., ]+))/gm)) {
    for (const name of (m[1] || m[2]).split(",")) {
      const top = name.trim().split(/\s+/)[0]?.split(".")[0];
      if (top) { found.add(`${top}.py`); found.add(top); }
    }
  }
  return found;
}

// For a planned change: each notebook whose code names something by a path
// that found it before and won't after. [{ notebook, path, name }]
export async function brokenBy(plan) {
  await ready();
  const before = items;
  const next = after(plan);
  const affected = notebooks(next).filter((n) => isLive(before.get(n.id)));
  const own = python?.notebook;
  const bodies = await getContents(affected.filter((n) => n.id !== own?.id).map((n) => n.id));
  const out = [];
  for (const nb of affected) {
    const cells = nb.id === own?.id ? own.cells : bodies.get(nb.id)?.cells || [];
    const seen = new Set();
    for (const cell of cells) {
      if (cell.kind !== "python" && cell.kind !== "web") continue;
      for (const literal of cell.kind === "web" ? pathsOnPage(cell) : pathsIn(cell.source)) {
        if (seen.has(literal)) continue;
        seen.add(literal);
        const target = resolve(literal, before.get(nb.id).parent, before);
        if (!target || target.id === nb.id) continue;
        if (resolve(literal, nb.parent, next)?.id !== target.id) out.push({ notebook: nb.name, path: literal, name: pyName(target) });
      }
    }
  }
  return out;
}
