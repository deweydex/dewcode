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

import { allItems, write, getItem, getContent, getContents } from "./store.js";
import { blankNotebook, newId } from "./cells.js";
import { contentsOf } from "./saver.js";
import { tellStudent } from "./telling.js";
import { DAY } from "./words.js";
import { Tree, ROOT, isLive, bytesOf, sameBytes, joinPlans } from "./tree.js";
import { brokenBy as pathsBroken, followed } from "./filesused.js";

const KEEP_DAYS = 30;

// My work as it is now. Every import of this sees the newest.
export let tree = new Tree();

let loading = null;
// The Pythons there are, a page's each: engine -> { notebook, file, onTheirWay }.
// notebook is the notebook the page shows, if it is the student's, and file the
// id of the .py file. onTheirWay holds the lists of steps sent to this Python
// and not yet taken, in order.
const pythons = new Map();
const listeners = new Set();
const channel = new BroadcastChannel("dewcode-work");

// Two lines to wait in. The store's: what Python changed and what the student
// changed are written one at a time, as each arrives. The student's: each
// change is planned on the tree the last one left, and once what Python
// reported before it has been written.
let writing = Promise.resolve();
let acting = Promise.resolve();
const inStoresTurn = (work) => { const next = writing.then(work); writing = next.catch(() => {}); return next; };
const inStudentsTurn = (work) => { const next = acting.then(() => writing).then(work); acting = next.catch(() => {}); return next; };
// Once what Python reported, and every change before now, is in the store.
export const settled = () => writing;

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function tell() { for (const fn of listeners) fn(); }
// Something was written in two places at once, another tab or code being one of
// them: name is what the page wrote, and other what the rest is called now.
const tellBothKept = ({ name, other }) => tellStudent(`${name} was changed somewhere else while you were writing in it. Both are kept: ${name} is yours, and ${other} is the other one.`);
function changed() { tell(); channel.postMessage("changed"); }
// Another dewcode tab changed something: read the tree again. Its Python keeps
// its own copy. The page on show looks at what it holds (written, below).
channel.addEventListener("message", () => { load().then(tell, () => {}); });

export async function load() {
  const all = new Tree(await allItems());
  const old = all.planForget(Date.now() - KEEP_DAYS * DAY);
  if (old.drop.length) await write({ drop: old.drop });
  tree = all.after(old);
}

export function ready() { return (loading ||= load().catch((err) => { loading = null; throw err; })); }

// ------------------------------------------------------------------ carrying a plan out

// Sends each Python its steps, stepsFor(page), each write with its bytes: those
// given, or those in the store. A notebook's code can't write its own file.
async function tellPythons(stepsFor, contents = []) {
  const told = [...pythons].map(([engine, page]) => ({ engine, page, steps: stepsFor(page) })).filter(({ steps }) => steps.length);
  if (!told.length) return;
  const given = new Map(contents.map((c) => [c.id, c.body]));
  const wanted = new Set(told.flatMap(({ steps }) => steps).filter((s) => s.op === "write" && !given.has(s.item.id)).map((s) => s.item.id));
  const read = await getContents([...wanted]);
  for (const { engine, page, steps } of told) {
    const full = steps.map(({ item, ...step }) => (item ? { ...step, bytes: bytesOf(item, given.get(item.id) ?? read.get(item.id)), readonly: item.id === page.notebook?.id } : step));
    page.onTheirWay.add(full);
    const taken = () => page.onTheirWay.delete(full);
    engine.change(full).then(taken, taken);
  }
}

// The steps to Python, and the change to the store, together (see the top).
async function commit(plan) {
  await ready();
  const next = tree.after(plan);
  await tellPythons(({ notebook, file }) => {
    const steps = tree.stepsTo(next, plan.fresh);
    const own = notebook?.id ?? file;
    // A page's code runs in its folder, wherever that is now.
    if (isLive(next.get(own)) && tree.pathOf(own) !== next.pathOf(own)) steps.push({ op: "place", ...placeOf(next, own) });
    return steps;
  }, plan.contents);
  return inStoresTurn(() => apply(plan));
}

// The plan is laid over the tree as it is by then, which may hold what a cell
// changed after the plan was made.
async function apply({ patches = [], contents = [], drop = [], cellsOnly = false }) {
  const stamps = contents.map(({ id, written = newId() }) => ({ id, written }));
  const next = tree.after({ patches: [...patches, ...stamps], drop });
  const touched = new Set([...patches, ...stamps].map((p) => p.id));
  await write({ items: [...touched].map((id) => next.get(id)).filter(Boolean), contents: contents.filter(({ id }) => next.get(id)).map(({ id, body }) => ({ id, body })), drop });
  tree = next;
  if (cellsOnly) channel.postMessage("changed"); else changed();
}

// A plan, or a function that makes one: made in its turn, on the tree the
// change before it left, so a name it picks is still free when it is used.
export const run = (plan) => inStudentsTurn(async () => { const made = typeof plan === "function" ? await plan() : plan; await commit(made); return made; });

// ------------------------------------------------------------------ saving what is on show

// An item's `written` names the last writing of its contents, whoever wrote
// them: a page, code, another tab, or the folder on the computer. A page keeps
// the name of the one it has on show, so it can tell when there is a newer.

const later = (item) => Math.max(Date.now(), item.updated + 1);

// Two tabs that save at the same moment take turns, so the second sees what
// the first wrote. At an http:// address, as on a school's own network, there
// are no locks, and dewcode does without.
const inThisTabsTurn = (work) => (navigator.locks ? navigator.locks.request("dewcode-save", work) : work());

// Puts what a page holds in the store: a notebook's { cells }, or a file's
// bytes. known is the writing the page has on show, and by the page's own
// mark. If something else has written it since, both versions are
// kept: the page's under the name, the other beside it. Gives the name of this
// writing, or null if the item has gone.
export function save(id, body, { known, by }) {
  return inStudentsTurn(() => inThisTabsTurn(async () => {
    await ready();
    const item = await getItem(id);
    if (!isLive(item)) return null;
    const written = `${by} ${newId()}`;
    const file = item.kind === "file";
    const plan = {
      patches: [{ id, updated: later(item), ...(file ? { size: body.byteLength } : {}) }],
      contents: [{ id, body, written }],
      fresh: file ? [id] : [],
    };
    if (item.written !== known && !item.written?.startsWith(`${by} `)) {
      const there = await getContent(id);
      if (!sameBytes(bytesOf(item, there), bytesOf(item, body))) {
        const other = tree.freeCopy(item.name, item.kind, item.parent);
        await commit(joinPlans(plan, file ? tree.planNewFile(item.parent, other, there) : tree.planNewNotebook({ ...blankNotebook(other, there.cells), parent: item.parent })));
        tellBothKept({ name: item.name, other });
        return written;
      }
    }
    // The tree looks the same for a notebook's cells, so only other tabs hear.
    await commit({ ...plan, cellsOnly: !file });
    return written;
  }));
}

// The window is closing: written now, in this task, without waiting for the
// queues, which the page may not live to see drain. Python is going too, so it
// is told nothing. Gives the name of this writing.
export function saveAtOnce(id, body, { by }) {
  const item = tree.get(id);
  if (!isLive(item)) return Promise.resolve(null);
  const written = `${by} ${newId()}`;
  const record = { ...item, updated: later(item), written, ...(item.kind === "file" ? { size: body.byteLength } : {}) };
  tree = tree.after({ patches: [record] });
  return write({ items: [record], contents: [{ id, body }] }).then(() => written);
}

// The same for a name still being typed. There is no time to ask about the
// code that finds the thing by the name it had.
export function renameAtOnce(id, name) {
  const record = { ...tree.get(id), name, updated: later(tree.get(id)) };
  tree = tree.after({ patches: [record] });
  return write({ items: [record] });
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
  return inStoresTurn(async () => {
    const item = tree.get(id);
    if (!item) return;
    const record = { ...item, opened: Date.now() };
    await write({ items: [record], forFolder: false });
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

// The paths an editor offers and types (paths in app/editor.js), from the
// folder its code runs in, which folder() gives: a string offers what is
// reachable from there, and a row dragged in from the column types its path.
export const pathsFrom = (folder) => ({
  choices: (typed) => tree.pathChoices(typed, folder()),
  dropped: (id) => (isLive(tree.get(id)) ? tree.relativePath(id, folder()) : null),
});

// ------------------------------------------------------------------ Python

// A page's Python hears of every change from here on, until the page leaves it.
// notebook: the one the page shows, if it is the student's own (the Tour and a
// shared notebook have no place in the tree). file: the id of a .py file's page.
export function usePython(engine, { notebook = null, file = null }) {
  pythons.set(engine, { notebook, file, onTheirWay: pythons.get(engine)?.onTheirWay || new Set() });
}
export const leavePython = (engine) => pythons.delete(engine);
const openNotebooks = () => [...pythons.values()].map(({ notebook }) => notebook).filter(Boolean);

// The folder an item's code runs in; and a notebook's own file, which its code
// may read but not write, or the name of a .py file.
function placeOf(inTree, id) {
  const { kind, name, parent } = inTree.get(id);
  return { cwd: inTree.pathOf(parent), ...(kind === "notebook" ? { readonly: inTree.pathOf(id) } : { file: name }) };
}

// Everything Python starts with: the tree, notebooks as .ipynb files, and the
// place of the notebook or .py file it runs, or the top for one with none.
export async function pythonFiles(id) {
  await ready();
  const all = tree.inside(null);
  const bodies = await getContents(all.filter((i) => i.kind !== "folder").map((i) => i.id));
  // Without what was deleted while its contents were read, as an empty
  // notebook is when another opens in its place.
  const entries = all.filter((i) => isLive(tree.get(i.id))).map((i) => ({ path: tree.pathOf(i.id), ...(i.kind === "folder" ? { dir: true } : { bytes: bytesOf(i, bodies.get(i.id)) }) }));
  return { entries, ...(isLive(tree.get(id)) ? placeOf(tree, id) : { cwd: ROOT }) };
}

// What code changed, from the Python that ran it: { removed, dirs, files:
// [{ path, bytes }] }, paths under /work without it. Another page's Python is
// told of it, as of any change.
export function fromPython(engine, reported) {
  const from = pythons.get(engine);
  const steps = [...(from?.onTheirWay || [])].flat();   // on their way as the report arrives
  return inStoresTurn(async () => {
    const own = from?.notebook;
    const { plan, both, ownLost } = tree.planFromCode(reported, { steps, own: own?.id });
    const back = both.map(({ path, bytes }) => ({ op: "write", path, bytes }));
    // The open notebook's own file was deleted by code: it comes back.
    if (ownLost) back.push({ op: "write", path: tree.pathOf(own.id), bytes: bytesOf(tree.get(own.id), { cells: own.cells }), readonly: true });
    if (back.length) engine.change(back).catch(() => {});
    if (plan.patches?.length) {
      const next = tree.after(plan);
      await tellPythons((page) => (page === from ? [] : tree.stepsTo(next, (plan.contents || []).map((c) => c.id))), plan.contents);
      await apply(plan);
    }
    both.forEach(tellBothKept);
  });
}

// ------------------------------------------------------------------ files code uses

// The paths in every notebook's code that a planned change would stop
// working (filesused.js).
export async function brokenBy(plan) {
  await ready();
  const open = new Map(openNotebooks().map((notebook) => [notebook.id, notebook]));   // as they are on the page
  const bodies = await getContents(tree.notebooks().map((n) => n.id).filter((id) => !open.has(id)));
  return pathsBroken(tree, tree.after(plan), (id) => (open.get(id) || bodies.get(id))?.cells || []);
}

// The same change, with the pages, stylesheets and scripts of websites written
// again where they name what it moves, so that each still finds it.
const FOLLOWED = "followed";
export async function withFollowers(plan) {
  const files = await followed(tree, tree.after(plan), bytesFor);
  return joinPlans(plan, {
    patches: files.map(({ id, bytes }) => ({ id, updated: later(tree.get(id)), size: bytes.byteLength })),
    contents: files.map(({ id, bytes }) => ({ id, body: bytes, written: `${FOLLOWED} ${newId()}` })),
    fresh: files.map(({ id }) => id),
  });
}
// Whether that was its last writing.
export const hasFollowed = (id) => !!tree.get(id)?.written?.startsWith(FOLLOWED);
