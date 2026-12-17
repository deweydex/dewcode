// The student's files, read straight from the browser storage Python keeps
// them in, so the column can list them whether or not Python is running.
//
// Python's /files folder is an Emscripten IDBFS mount (engine/worker.js). The
// worker copies it to IndexedDB after every cell, upload and delete, so what is
// stored here is always up to date. Its shape is Emscripten's: a database
// named after the folder, one record per path, keyed by the full path, each
// { timestamp, mode, contents }. Folders are records without contents.
//
// While a notebook is open, Python holds the folder in memory, so additions
// and deletions go through Python (the engine) instead; see library.js.

const DB_NAME = "/files";
const DB_VERSION = 21;  // Emscripten's IDBFS.DB_VERSION
const STORE = "FILE_DATA";
const ROOT = "/files/";
const FILE_MODE = 0o100666;  // a plain file anyone may read and write

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    // A first visit: make the store as Emscripten would, so Python finds it.
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE).createIndex("timestamp", "timestamp", { unique: false });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transact(mode, work) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const result = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(result instanceof IDBRequest ? result.result : result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("The browser stopped the change"));
    });
  } finally {
    db.close();  // so Python can open the same database without waiting on us
  }
}

const isFile = (entry) => entry && entry.contents !== undefined && (entry.mode & 0o170000) === 0o100000;

// [{ path, size }], by name, leaving out Python's own __pycache__ folders.
export async function storedFiles() {
  const out = [];
  await transact("readonly", (store) => {
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const key = String(cursor.key);
      if (key.startsWith(ROOT) && isFile(cursor.value) && !key.includes("/__pycache__/")) {
        out.push({ path: key.slice(ROOT.length), size: cursor.value.contents.byteLength });
      }
      cursor.continue();
    };
  });
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

export async function readStored(path) {
  const entry = await transact("readonly", (store) => store.get(ROOT + path));
  if (!isFile(entry)) throw new Error(`${path} isn't there any more`);
  return entry.contents;
}

export function writeStored(name, bytes) {
  return transact("readwrite", (store) => {
    store.put({ timestamp: new Date(), mode: FILE_MODE, contents: new Uint8Array(bytes) }, ROOT + name);
  });
}

export function removeStored(path) {
  return transact("readwrite", (store) => { store.delete(ROOT + path); });
}
