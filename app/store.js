// Where notebooks are kept: IndexedDB, in this browser, one record each.
//
// localStorage would be simpler but holds about five megabytes for the whole
// site, and one notebook with a few plots can come near that. Settings are
// small and must be read before the page draws, so they stay in localStorage
// (app/settings.js).

const DB_NAME = "dewcode";
const DB_VERSION = 1;
const STORE = "notebooks";

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("updated", "updated");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

function transact(mode, work) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const result = work(tx.objectStore(STORE));
    // A read hands back its request; the answer is the request's result, which
    // is undefined for a notebook that isn't there.
    tx.oncomplete = () => resolve(result instanceof IDBRequest ? result.result : result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Saving was stopped by the browser"));
  }));
}

export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 10);
}

export async function listNotebooks() {
  const all = await transact("readonly", (store) => store.getAll());
  return all
    .map(({ id, name, updated, cells }) => ({ id, name, updated, count: cells.length }))
    .sort((a, b) => b.updated - a.updated);
}

export function getNotebook(id) {
  return transact("readonly", (store) => store.get(id));
}

export function saveNotebook(notebook) {
  const copy = structuredClone(notebook);
  copy.updated = Date.now();
  return transact("readwrite", (store) => store.put(copy)).then(() => copy.updated);
}

export function deleteNotebook(id) {
  return transact("readwrite", (store) => store.delete(id));
}

export function blankNotebook(name = "Untitled notebook", cells = []) {
  const now = Date.now();
  return { id: newId(), name, created: now, updated: now, cells, format: 1 };
}

export function newCell(kind, source = "", extra = {}) {
  return { id: newId(), kind, source, outputs: [], ...extra };
}
