// Where the student's work is kept: IndexedDB, in this browser.
//
// One tree of folders, notebooks and files, the same tree Python sees under
// /work (app/work.js). Its two stores:
//
//   items     one record per folder, notebook or file:
//             { id, parent, name, kind, created, updated, written?, opened?,
//               size?, deleted?, deletedRoot? }
//             parent is a folder's id, or null for the top of the tree (My
//             work). A notebook's name has no .ipynb; Python sees it with one.
//             written names the last writing of its contents (app/work.js).
//             deleted is when it went to Recently deleted, and deletedRoot the
//             item that was deleted with it, so a folder comes back whole.
//   contents  { id, body }: a notebook's { cells, format }, a file's bytes.
//
// A third store, disk, is for a student who keeps their work in a folder on
// the computer (app/folder.js): the folder itself, under the id "@folder",
// and for each item what the folder held when the two last agreed.
//
// The column reads only items, so a long list stays quick. localStorage would
// be simpler but holds about five megabytes for the whole site. Settings are
// small and must be read before the page draws, so they stay in localStorage
// (app/settings.js).

const DB_NAME = "dewcode";
const DB_VERSION = 3;

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      // Before folders, notebooks were one store and files Python's own
      // database. Nobody's work was kept in them before launch, so they go.
      if (db.objectStoreNames.contains("notebooks")) db.deleteObjectStore("notebooks");
      if (!db.objectStoreNames.contains("items")) db.createObjectStore("items", { keyPath: "id" }).createIndex("parent", "parent");
      if (!db.objectStoreNames.contains("contents")) db.createObjectStore("contents", { keyPath: "id" });
      if (!db.objectStoreNames.contains("disk")) db.createObjectStore("disk", { keyPath: "id" });
      try { indexedDB.deleteDatabase("/files"); } catch { /* nothing to remove */ }
    };
    request.onsuccess = () => {
      // A newer dewcode in another tab may need to change the stores: let it.
      request.result.onversionchange = () => { request.result.close(); dbPromise = null; };
      resolve(request.result);
    };
    request.onerror = () => { dbPromise = null; reject(request.error); };
  });
  return dbPromise;
}

function transact(stores, mode, work) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const result = work(...[].concat(stores).map((s) => tx.objectStore(s)));
    // Every request is queued above, so the write is committed now rather
    // than when this task ends: leaving the page (a reload just after typing)
    // can end it first, and the browser then throws the write away.
    if (mode === "readwrite") tx.commit?.();
    // A read hands back its request; the answer is the request's result, which
    // is undefined for a record that isn't there.
    tx.oncomplete = () => resolve(result instanceof IDBRequest ? result.result : result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("saving was stopped"));
  }));
}

export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 10);
}

export function allItems() {
  return transact("items", "readonly", (items) => items.getAll());
}

export function getItem(id) {
  return transact("items", "readonly", (items) => items.get(id));
}

export async function getContent(id) {
  const record = await transact("contents", "readonly", (contents) => contents.get(id));
  return record?.body;
}

// Several contents at once, as a Map from id to body.
export async function getContents(ids) {
  const out = new Map();
  await transact("contents", "readonly", (contents) => {
    for (const id of ids) {
      const request = contents.get(id);
      request.onsuccess = () => { if (request.result) out.set(id, request.result.body); };
    }
  });
  return out;
}

// One change to the tree, all or nothing: items to put, contents to put, and
// ids whose item and contents go for good. Whoever asked with onWrite hears of
// each one, once it is written, but for a quiet one (when a notebook was opened).
const writers = new Set();
export function onWrite(fn) { writers.add(fn); }
export async function write({ items = [], contents = [], drop = [], quiet = false }) {
  await transact(["items", "contents"], "readwrite", (itemStore, contentStore) => {
    for (const item of items) itemStore.put(item);
    for (const c of contents) contentStore.put(c);
    for (const id of drop) { itemStore.delete(id); contentStore.delete(id); }
  });
  if (!quiet) for (const fn of writers) fn();
}

// What is known of the folder on the computer: every record, and changes to
// them ({ put: [records], drop: [ids] }, or { clear: true } first).
export function diskRecords() { return transact("disk", "readonly", (disk) => disk.getAll()); }
export function diskRecord(id) { return transact("disk", "readonly", (disk) => disk.get(id)); }
export function writeDisk({ put = [], drop = [], clear = false }) {
  return transact("disk", "readwrite", (disk) => {
    if (clear) disk.clear();
    for (const id of drop) disk.delete(id);
    for (const record of put) disk.put(record);
  });
}

// A notebook as the page uses it: its item's name and dates, with its cells.
export async function getNotebook(id) {
  const [item, body] = await Promise.all([getItem(id), getContent(id)]);
  if (!item || item.kind !== "notebook" || item.deleted) return undefined;
  return { id, parent: item.parent, name: item.name, created: item.created, updated: item.updated, written: item.written, cells: body?.cells || [], format: 1 };
}

export function blankNotebook(name = "Untitled notebook", cells = [], parent = null) {
  const now = Date.now();
  return { id: newId(), parent, name, created: now, updated: now, cells, format: 1 };
}

export function newCell(kind, source = "", extra = {}) {
  return { id: newId(), kind, source, outputs: [], ...extra };
}
