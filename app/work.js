// My work, kept: the tree as it is now (app/tree.js), in the browser's storage
// (app/store.js) and in Python's copy under /work. Every change goes through
// here, so the column, the store and Python agree.
//
// A change is a plan. Python is told the steps that bring its copy up to date
// and the store is written, neither waiting for the other. A cell running
// meanwhile finishes before Python takes the steps, so what it reports names
// paths as they were before them; tree.planFromCode carries those paths
// through the steps still on their way.
//
// After each cell Python says what its code changed (engine/worker.js), and
// fromPython() writes that here. Something a cell deletes goes to Recently
// deleted, like something deleted in the column.

import { allItems, write, getItem, getContent, getContents, blankNotebook, newId } from "./store.js";
import { contentsOf } from "./saver.js";
import { Tree, ROOT, isLive, fileNameOf, bytesOf, sameBytes, joinPlans } from "./tree.js";
import { pathsOnPage } from "./addresses.js";

const KEEP_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

// My work as it is now. Every import of this sees the newest.
export let tree = new Tree();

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
  const all = new Tree(await allItems());
  const cutoff = Date.now() - KEEP_DAYS * DAY;
  const drop = [...all.items.values()].filter((i) => i.deleted && i.deleted < cutoff).map((i) => i.id);
  if (drop.length) await write({ drop });
  const kept = all.after({ drop });
  // Something whose folder was deleted for good sits at the top.
  tree = kept.after({ patches: [...kept.items.values()].filter((i) => i.parent && !kept.get(i.parent)).map(({ id }) => ({ id, parent: null })) });
}

export function ready() { return (loading ||= load().catch((err) => { loading = null; throw err; })); }

// ------------------------------------------------------------------ carrying a plan out

const onTheirWay = new Set();   // lists of steps sent to Python and not yet taken, in order

// Sends steps to Python, each write with its bytes: those the plan gives, or
// those in the store. The open notebook's code can't write its own file.
async function tellPython(steps, contents = []) {
  const given = new Map(contents.map((c) => [c.id, c.body]));
  const read = await getContents(steps.filter((s) => s.op === "write" && !given.has(s.item.id)).map((s) => s.item.id));
  if (!python) return;
  const full = steps.map(({ item, ...step }) => (item ? { ...step, bytes: bytesOf(item, given.get(item.id) ?? read.get(item.id)), readonly: item.id === python.notebook?.id } : step));
  onTheirWay.add(full);
  const taken = () => onTheirWay.delete(full);
  python.engine.change(full).then(taken, taken);
}

// The steps to Python, and the change to the store, together (see the top).
export async function commit(plan) {
  await ready();
  const next = tree.after(plan);
  if (python) {
    const steps = tree.stepsTo(next, plan.fresh);
    const own = python.notebook?.id;
    // The open notebook's code runs in its folder, wherever that is now.
    if (isLive(next.get(own)) && tree.pathOf(own) !== next.pathOf(own)) steps.push({ op: "place", cwd: next.pathOf(next.get(own).parent), readonly: next.pathOf(own) });
    if (steps.length) await tellPython(steps, plan.contents);
  }
  return serial(() => apply(plan));
}

// The plan is laid over the tree as it is by then, which may hold what a cell
// changed after the plan was made.
async function apply({ patches = [], contents = [], drop = [], quiet = false }) {
  const stamps = contents.map(({ id, written = newId() }) => ({ id, written }));
  const next = tree.after({ patches: [...patches, ...stamps], drop });
  const touched = new Set([...patches, ...stamps].map((p) => p.id));
  await write({ items: [...touched].map((id) => next.get(id)).filter(Boolean), contents: contents.filter(({ id }) => next.get(id)).map(({ id, body }) => ({ id, body })), drop });
  tree = next;
  if (quiet) channel?.postMessage("changed"); else changed();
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
  ...(name && name !== item.name && !tree.nameProblem(name, item.kind, item.parent, item.id) ? { name } : {}),
});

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
      if (!sameBytes(bytesOf(item, there), bytesOf(item, body))) {
        const other = tree.freeCopy(item.name, item.kind, item.parent);
        await commit(joinPlans(plan, file ? tree.planNewFile(item.parent, other, there) : tree.planNewNotebook({ ...blankNotebook(other, there.cells), parent: item.parent })));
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
  const item = tree.get(id);
  if (!isLive(item)) return Promise.resolve(null);
  const written = `${by} ${newId()}`;
  const record = { ...item, ...nextOf(item, name), written, ...(item.kind === "file" ? { size: body.byteLength } : {}) };
  tree = tree.after({ patches: [record] });
  return write({ items: [record], contents: [{ id, body }] }).then(() => written);
}

// A notebook that is new to My work: a blank one, an example, a copy, one
// brought in. It takes the name it is given there.
export async function saveNotebook(notebook) {
  await ready();
  const { item } = await run(() => tree.planNewNotebook(notebook));
  Object.assign(notebook, { name: item.name, parent: item.parent, written: tree.get(item.id).written });
}

// A notebook made and left empty: not kept, and not in Recently deleted.
export function forget(id) { return run({ drop: [id] }); }

export function markOpened(id) {
  return serial(async () => {
    const item = tree.get(id);
    if (!item) return;
    const record = { ...item, opened: Date.now() };
    await write({ items: [record], quiet: true });
    tree = tree.after({ patches: [record] });
    changed();
  });
}

// The bytes of notebooks and files, as a download carries them: a notebook
// as its .ipynb.
export async function bytesFor(ids) {
  const bodies = await contentsOf(ids);
  const items = ids.map((id) => tree.get(id)).filter((item) => item && item.kind !== "folder");
  return new Map(items.map((item) => [item.id, bytesOf(item, bodies.get(item.id))]));
}

// ------------------------------------------------------------------ Python

// While a notebook is open, its Python, and the notebook if it is the
// student's own (the Tour and a shared notebook have no place in the tree).
export function usePython(engine, notebook = null) { python = engine ? { engine, notebook } : null; }

// Everything Python starts with: the tree, notebooks as .ipynb files, the
// folder its code runs in, and the notebook's own file, which it may read but
// not write.
export async function pythonFiles(notebookId) {
  await ready();
  const all = tree.inside(null);
  const bodies = await getContents(all.filter((i) => i.kind !== "folder").map((i) => i.id));
  // Without what was deleted while its contents were read, as an empty
  // notebook is when another opens in its place.
  const entries = all.filter((i) => isLive(tree.get(i.id))).map((i) => ({ path: tree.pathOf(i.id), ...(i.kind === "folder" ? { dir: true } : { bytes: bytesOf(i, bodies.get(i.id)) }) }));
  const own = tree.get(notebookId);
  return { entries, cwd: isLive(own) ? tree.pathOf(own.parent) : ROOT, readonly: isLive(own) ? tree.pathOf(own.id) : null };
}

// What a cell changed, from Python: { removed, dirs, files: [{ path, bytes }] },
// paths under /work without it.
export function fromPython(reported) {
  const steps = [...onTheirWay].flat();   // on their way as the report arrives
  return serial(async () => {
    const own = python?.notebook;
    const { plan, both, ownLost } = tree.planFromCode(reported, { steps, own: own?.id });
    const back = both.map(({ path, bytes }) => ({ op: "write", path, bytes }));
    // The open notebook's own file was deleted by code: it comes back.
    if (ownLost) back.push({ op: "write", path: tree.pathOf(own.id), bytes: bytesOf(tree.get(own.id), { cells: own.cells }), readonly: true });
    if (back.length) python?.engine.change(back).catch(() => {});
    if (plan.patches?.length) await apply(plan);
    both.forEach(({ id, name, other }) => tellBoth({ id, name, other }));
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
  const before = tree;
  const next = tree.after(plan);
  const affected = next.notebooks().filter((n) => isLive(before.get(n.id)));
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
        const target = before.resolve(literal, before.get(nb.id).parent);
        if (!target || target.id === nb.id) continue;
        if (next.resolve(literal, nb.parent)?.id !== target.id) out.push({ notebook: nb.name, path: literal, name: fileNameOf(target) });
      }
    }
  }
  return out;
}
