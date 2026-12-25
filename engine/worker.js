/* Python for one notebook or one .py file, in a Web Worker.
 *
 * The page (app/engine.js) starts this worker, sends it "init", then one
 * message per cell to run. Python runs here, off the page's thread, so the page
 * stays responsive while a cell works and Stop can interrupt it.
 *
 * Messages in:  init, run, widget, change, complete
 * Messages out: status, stream, display, note, error, draw, input, modules, done, reply, fatal
 *
 * The student's work is copied in at init, under /work (app/work.js), and
 * held in memory. Code runs in the notebook's or the file's folder, which is first on
 * sys.path, so open("data.csv") and import helper find what sits beside the
 * notebook. The notebook's own .ipynb is read-only to code. After each cell
 * and each widget call, done carries what the code changed, so the page can
 * keep it; change carries what the student changed in the column. modules says
 * which imported modules have changed since Python read them: before and after
 * each cell, and after each change (python/dewcode_modules.py finds them).
 *
 * input() and Stop need memory shared with the page (SharedArrayBuffer), which
 * browsers give only to a cross-origin-isolated page. When the page is not
 * isolated, init carries no buffers: Stop then ends this worker and starts a
 * new one, input() explains why it cannot wait, and time.sleep() is Pyodide's.
 */

/* global loadPyodide */

let pyodide = null;
let runtime = null;
let currentId = null;
let inputFlag = null;     // Int32Array over the shared input buffer
let inputBytes = null;
let interrupt = null;     // Uint8Array over Python's Stop flag: 2 means Stop
let stopFor = null;       // Int32Array: the run Stop was last pressed for
let queue = Promise.resolve();

const post = (msg, transfer) => self.postMessage(msg, transfer || []);
const status = (text, state = "busy") => post({ type: "status", text, state });

// print() output reaches the page as it is written, not when the cell ends.
function streamWriter(name) {
  const decoder = new TextDecoder();
  return {
    write(bytes) {
      const text = decoder.decode(bytes, { stream: true });
      if (text) post({ type: "stream", id: currentId, name, text });
      return bytes.length;
    },
  };
}

// ------------------------------------------------------------ the student's work

const WORK = "/work";
let snapshot = new Map();   // path -> "dir", or a file's modified time and size, as last reported

const parentOf = (path) => path.slice(0, path.lastIndexOf("/")) || "/";
const relative = (path) => path.slice(WORK.length + 1);

function scan() {
  const FS = pyodide.FS;
  const out = new Map();
  const walk = (dir) => {
    for (const name of FS.readdir(dir)) {
      if (name === "." || name === ".." || name === "__pycache__") continue;
      const path = `${dir}/${name}`;
      let st;
      try { st = FS.stat(path); } catch { continue; }
      if (FS.isDir(st.mode)) { out.set(path, "dir"); walk(path); } else if (FS.isFile(st.mode)) out.set(path, `${+st.mtime}:${st.size}`);
    }
  };
  walk(WORK);
  return out;
}

// What code changed since the last report: removed paths, new folders, and
// files written, with their bytes.
function changes() {
  const now = scan();
  const out = { removed: [], dirs: [], files: [] };
  const transfer = [];
  for (const [path, sign] of now) {
    const was = snapshot.get(path);
    if (was === sign) continue;
    if (was && (was === "dir") !== (sign === "dir")) out.removed.push(relative(path));
    if (sign === "dir") out.dirs.push(relative(path));
    else {
      const bytes = pyodide.FS.readFile(path);
      out.files.push({ path: relative(path), bytes });
      transfer.push(bytes.buffer);
    }
  }
  for (const path of snapshot.keys()) if (!now.has(path)) out.removed.push(relative(path));
  snapshot = now;
  return { changes: out, transfer };
}

function writeFile(path, bytes, readonly) {
  const FS = pyodide.FS;
  FS.mkdirTree(parentOf(path));
  try { FS.chmod(path, 0o666); } catch { /* a new file */ }
  FS.writeFile(path, bytes);
  if (readonly) FS.chmod(path, 0o444);
}

function removeTree(path) {
  const FS = pyodide.FS;
  if (!FS.isDir(FS.stat(path).mode)) { FS.unlink(path); return; }
  for (const name of FS.readdir(path)) if (name !== "." && name !== "..") removeTree(`${path}/${name}`);
  FS.rmdir(path);
}

// Code runs in this folder, and may not write this file, the notebook's own.
// file: the name of the .py file it is, for one and not a notebook.
function place({ cwd, readonly, file }) {
  const FS = pyodide.FS;
  FS.mkdirTree(cwd);
  runtime.place(cwd, file);
  if (readonly) { try { FS.chmod(readonly, 0o444); } catch { /* not there yet */ } }
}

// The file system won't move the folder code is standing in, so for that, code
// steps out first and in again under the new name.
function move(from, to) {
  const FS = pyodide.FS;
  const at = FS.cwd();
  const inside = at === from || at.startsWith(`${from}/`);
  FS.mkdirTree(parentOf(to));
  if (inside) FS.chdir(WORK);
  try { FS.rename(from, to); } catch (err) { if (inside) FS.chdir(at); throw err; }
  if (inside) FS.chdir(to + at.slice(from.length));
}

// One step the page asks for: { op: mkdir | write | move | remove | place }.
function step(s) {
  const FS = pyodide.FS;
  if (s.op === "mkdir") FS.mkdirTree(s.path);
  else if (s.op === "write") writeFile(s.path, new Uint8Array(s.bytes), s.readonly);
  else if (s.op === "move") move(s.from, s.to);
  else if (s.op === "remove") removeTree(s.path);
  else if (s.op === "place") place(s);
}

function finished(msg, ok, started) {
  const vars = JSON.parse(runtime.variables());
  const { changes: changed, transfer } = changes();
  status("Python is ready", "ready");
  post({ type: "done", id: msg.id, ok, ms: Math.round(performance.now() - started), vars, changes: changed, oldModules: msg.kind === "sql" ? [] : JSON.parse(runtime.changed_modules()) }, transfer);
  currentId = null;
}

// The libraries Pyodide has are loaded as code first imports them. names is
// what runtime.libraries() found. Gives the ones that couldn't be fetched.
async function loadLibraries(names) {
  const missed = [];
  try {
    await pyodide.loadPackagesFromImports(names.map((name) => `import ${name}`).join("\n"), {
      messageCallback(line) {
        if (!/^Loading /.test(line)) return;
        // It names all they depend on as well: say those that were asked for.
        const asked = names.filter((name) => line.includes(name));
        status(asked.length ? `Loading ${asked.join(", ")}…` : line.replace(/\s*$/, "…"));
      },
      errorCallback(line) { missed.push(...(/error occurred while loading (.+):/.exec(line)?.slice(1) || [])); },
    });
  } catch { /* the import fails, and Python says so */ }
  return missed;
}

const librariesOf = (code) => JSON.parse(runtime.libraries(code));
const triedForCompletion = new Set();

function readInput(prompt) {
  if (!inputFlag) return undefined;  // Python's None, which null isn't
  Atomics.store(inputFlag, 0, 0);
  post({ type: "input", id: currentId, prompt });
  Atomics.wait(inputFlag, 0, 0);
  const state = Atomics.load(inputFlag, 0);
  if (state === 2) return "\x03"; // Stop pressed while waiting
  const length = inputFlag[1];
  return new TextDecoder().decode(inputBytes.slice(0, length));
}

// Wait this many ms, for time.sleep(). Gives whether Stop was pressed for this
// run, just before the wait or during it: the page wakes this as it wakes
// input(), and Python's own look at Stop's flag is not needed.
function sleep(ms) {
  Atomics.store(inputFlag, 0, 0);
  const stopped = Atomics.load(stopFor, 0) === currentId || Atomics.wait(inputFlag, 0, 0, ms) !== "timed-out";
  if (stopped) interrupt[0] = 0;
  return stopped;
}

// Stop reaches Python only while a cell's own code runs (dewcode_runtime turns
// it on and off). A Stop pressed for this run before its code began is kept;
// one meant for an earlier run is dropped.
function stoppable(on) {
  if (!interrupt) return;
  if (on) {
    interrupt[0] = stopFor[0] === currentId ? 2 : 0;
    pyodide.setInterruptBuffer(interrupt);
  } else {
    pyodide.setInterruptBuffer(undefined);
    interrupt[0] = 0;
  }
}

function emit(kind, json) {
  post({ type: kind, id: currentId, ...JSON.parse(json) });
}

const handlers = {
  async init(msg) {
    status("Starting Python…");
    importScripts(msg.indexURL + "pyodide.js");
    pyodide = await loadPyodide({ indexURL: msg.indexURL });
    if (msg.interruptBuffer) {
      interrupt = new Uint8Array(msg.interruptBuffer, 0, 1);
      stopFor = new Int32Array(msg.interruptBuffer, 4, 1);
    }
    if (msg.inputBuffer) {
      inputFlag = new Int32Array(msg.inputBuffer, 0, 2);
      inputBytes = new Uint8Array(msg.inputBuffer, 8);
    }
    pyodide.setStdout(streamWriter("stdout"));
    pyodide.setStderr(streamWriter("stderr"));

    await pyodide.loadPackage(msg.preload, { messageCallback() {}, errorCallback() {} });

    const FS = pyodide.FS;
    for (const url of msg.pythonURLs) {
      const source = await (await fetch(url)).text();
      FS.writeFile(`/home/pyodide/${url.slice(url.lastIndexOf("/") + 1)}`, source);
    }
    // dewcode's own Python, and all it imports, before any file of the
    // student's can be found: one called numbers.py would be taken for Python's.
    pyodide.runPython("import sys; sys.path.remove(''); sys.path.insert(0, '/home/pyodide')");
    runtime = pyodide.pyimport("dewcode_runtime");
    runtime.setup(emit, readInput, stoppable, inputFlag && interrupt ? sleep : undefined);

    // The student's work, in memory, from the page.
    const work = msg.work || { entries: [], cwd: WORK, readonly: null };
    FS.mkdirTree(WORK);
    for (const entry of work.entries) {
      if (entry.dir) FS.mkdirTree(entry.path); else writeFile(entry.path, entry.bytes, false);
    }
    place(work);
    snapshot = scan();
    status("Python is ready", "ready");
    post({ type: "ready" });
  },

  async run(msg) {
    currentId = msg.id;
    const started = performance.now();
    // The notebook as it stands on the page, so code that reads it sees this.
    if (msg.own) {
      try {
        writeFile(msg.own.path, msg.own.bytes, true);
        const st = pyodide.FS.stat(msg.own.path);
        snapshot.set(msg.own.path, `${+st.mtime}:${st.size}`);
      } catch { /* its folder is being moved: the next run writes it */ }
    }
    if (msg.kind === "python") {
      const names = librariesOf(msg.code);
      const missed = names.length ? await loadLibraries(names) : [];
      runtime.loaded(JSON.stringify(names), missed.join(" and "));
    }
    status(msg.file ? `Running ${msg.filename}` : msg.shell ? "Running" : `Running cell ${msg.number}`);
    let ok;
    if (msg.kind === "sql") ok = runtime.run_sql(msg.code, msg.filename);
    else if (msg.file) ok = await runtime.run_file(msg.code, msg.filename);
    else if (msg.aside) ok = await runtime.run_aside(msg.code, msg.filename);
    else ok = await runtime.run_cell(msg.code, msg.filename);
    stoppable(false);  // in case a Stop landed while Python was turning it off
    finished(msg, ok, started);
  },

  // A control made by interact() changed: call its function again.
  async widget(msg) {
    currentId = msg.id;
    const started = performance.now();
    status("Running");
    const ok = runtime.call_widget(msg.widget, JSON.stringify(msg.values));
    stoppable(false);
    finished(msg, ok, started);
  },

  // The student changed the tree in the column: the same change here. A step
  // that fails is reported and the rest still taken.
  async change(msg) {
    const errors = [];
    for (const s of msg.steps) {
      try { step(s); } catch (err) { errors.push(`${s.op} ${s.path || s.from}: ${err.message || err}`); }
    }
    snapshot = scan();
    post({ type: "reply", ask: msg.ask, value: errors });
  },

  // Typing after `import numpy as np` loads numpy, so that np. has names to
  // offer before the cell has run. Each library is tried once this way.
  async complete(msg) {
    // Each import line by itself, since code still being typed can't be read whole.
    const lines = msg.code.split("\n").filter((line, i) => i !== msg.line - 1 && /^\s*(import|from)\s/.test(line));
    const names = runtime ? lines.flatMap((line) => librariesOf(line.trim())).filter((name) => !triedForCompletion.has(name)) : [];
    if (names.length) {
      names.forEach((name) => triedForCompletion.add(name));
      await loadLibraries(names);
      status("Python is ready", "ready");
    }
    const value = runtime ? JSON.parse(runtime.complete(msg.code, msg.line, msg.column)) : [];
    post({ type: "reply", ask: msg.ask, value });
  },
};

self.onmessage = (event) => {
  const msg = event.data;
  queue = queue.then(() => handlers[msg.type](msg)).catch((err) => {
    post({ type: "fatal", id: msg.id, ask: msg.ask, text: String(err && err.message || err) });
  });
};
