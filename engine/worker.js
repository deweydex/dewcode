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
 * keep it, and after a cell each step the code took (python/dewcode_steps.py).
 * change carries what the student changed in the column. modules says
 * which imported modules have changed since Python read them: before and after
 * each cell, and after each change (python/dewcode_modules.py finds them).
 *
 * input(), Stop, and keys and clicks for a turtle need memory shared with the
 * page (SharedArrayBuffer), which browsers give only to a cross-origin-isolated
 * page. When the page is not isolated, init carries no buffers: Stop then ends
 * this worker and starts a new one, input() explains why it cannot wait, and
 * time.sleep() is Pyodide's.
 */

/* The shared memory, which app/engine.js lays out in the same way: six numbers,
 * the answer to input(), and a ring of events, each in 64 bytes: how many of
 * them it uses, then itself as JSON. While code waits, this worker sleeps on
 * the bell. The page rings it after every change, and what woke this looks
 * at the rest to see whether that was for it. */
const [BELL, STOP_FOR, HURRY_FOR, ANSWERED, TOLD, TAKEN] = [0, 1, 2, 3, 4, 5];
const [ANSWER_BYTES, EVENTS, EVENT_BYTES] = [64 * 1024, 256, 64];

/* global loadPyodide */

let pyodide = null;
let runtime = null;
let currentId = null;
let shared = null;        // what the page and this worker both hold: { numbers, answer, events }
let interrupt = null;     // Uint8Array over Python's Stop flag: 2 means Stop
let queue = Promise.resolve();

const post = (msg, transfer) => self.postMessage(msg, transfer || []);
const status = (text, state = "busy") => post({ type: "status", text, state });

// print() output reaches the page as it is written, not when the cell ends.
let printed = null;   // app/printer.js, at init

function streamWriter(name) {
  const decoder = new TextDecoder();
  return {
    write(bytes) {
      printed.print(name, decoder.decode(bytes, { stream: true }));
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
  printed.flush();
  const ms = Math.round(performance.now() - started - runtime.steps_cost());   // what the code took
  const vars = JSON.parse(runtime.variables());
  const inUse = JSON.parse(runtime.libraries_in_use());
  const tables = JSON.parse(runtime.tables());
  const { changes: changed, transfer } = changes();
  status("Python is ready", "ready");
  post({ type: "done", id: msg.id, ok, ms, steps: runtime.steps_taken(), vars, inUse, tables, changes: changed, oldModules: msg.kind === "sql" ? [] : JSON.parse(runtime.changed_modules()) }, transfer);
  currentId = null;
}

// Libraries that Pyodide hasn't, and dewcode brings: each with what it needs.
const BROUGHT = { openpyxl: ["et_xmlfile-2.0.0-py3-none-any.whl", "openpyxl-3.1.5-py2.py3-none-any.whl"] };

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
    for (const name of names.filter((one) => Object.hasOwn(BROUGHT, one))) {
      status(`Loading ${name}…`);
      await pyodide.loadPackage(BROUGHT[name].map((file) => new URL(`../vendor/wheels/${file}`, self.location).href), { messageCallback() {}, errorCallback() { missed.push(name); } });
    }
  } catch { /* the import fails, and Python says so */ }
  return missed;
}

const librariesOf = (code) => JSON.parse(runtime.libraries(code));
const triedForCompletion = new Set();

// Waits until ready() says so, or this many ms have gone. Gives which.
function until(ready, ms = Infinity) {
  const end = performance.now() + ms;
  for (;;) {
    const rung = Atomics.load(shared.numbers, BELL);   // before looking, so that nothing slips in between
    if (ready()) return true;
    const left = end - performance.now();
    if (left <= 0) return false;
    Atomics.wait(shared.numbers, BELL, rung, left);
  }
}

// Whether Stop was pressed for this run. Whoever asks passes it on, so
// Python's own look at Stop's flag is not needed.
function stopped() {
  if (Atomics.load(shared.numbers, STOP_FOR) !== currentId) return false;
  interrupt[0] = 0;
  return true;
}

function readInput(prompt) {
  if (!shared) return undefined;  // Python's None, which null isn't
  Atomics.store(shared.numbers, ANSWERED, 0);
  printed.flush();
  post({ type: "input", id: currentId, prompt });
  let stop = false;
  until(() => (stop = stopped()) || Atomics.load(shared.numbers, ANSWERED) > 0);
  return stop ? "\x03" : text(shared.answer, shared.numbers[ANSWERED] - 1);
}

const text = (bytes, length) => new TextDecoder().decode(bytes.slice(0, length));   // a copy: it won't read shared memory

// Wait this many ms, for time.sleep(). Gives whether Stop was pressed.
const sleep = (ms) => { printed.flush(); return until(stopped, ms); };

// What the page has told since the last time, waiting up to this many ms for
// something: JSON for each, a line apart. "\x03" for Stop.
function events(ms) {
  if (!shared) return undefined;
  const { numbers } = shared;
  const some = () => Atomics.load(numbers, TOLD) !== numbers[TAKEN];
  let stop = false;
  until(() => (stop = stopped()) || some(), ms);
  if (stop) return "\x03";
  const told = [];
  while (some()) {
    const event = shared.events.subarray((numbers[TAKEN] % EVENTS) * EVENT_BYTES);
    told.push(text(event.subarray(1), event[0]));
    Atomics.add(numbers, TAKEN, 1);
  }
  return told.join("\n");
}

// Whether the turtle is to walk without waiting (engine.js, hurry()).
const hurried = () => Boolean(shared) && Atomics.load(shared.numbers, HURRY_FOR) === currentId;

// How wide these words are in this font, in px, where the browser can say.
let ruler = null;
function width(words, font) {
  ruler ||= typeof OffscreenCanvas === "undefined" ? null : new OffscreenCanvas(1, 1).getContext("2d");
  if (!ruler) return undefined;
  ruler.font = font;
  return ruler.measureText(words).width;
}

// Code is about to run: what was told to the code before it isn't for this.
function begin(id) {
  currentId = id;
  printed.begin();
  if (shared) Atomics.store(shared.numbers, TAKEN, Atomics.load(shared.numbers, TOLD));
}

// Stop reaches Python only while a cell's own code runs (dewcode_runtime turns
// it on and off). A Stop pressed for this run before its code began is kept;
// one meant for an earlier run is dropped.
function stoppable(on) {
  if (!interrupt) return;
  if (on) {
    interrupt[0] = shared.numbers[STOP_FOR] === currentId ? 2 : 0;
    pyodide.setInterruptBuffer(interrupt);
  } else {
    pyodide.setInterruptBuffer(undefined);
    interrupt[0] = 0;
  }
}

function emit(kind, json) {
  printed.flush();
  if (kind === "display") printed.shows();
  post({ type: kind, id: currentId, ...JSON.parse(json) });
}

const handlers = {
  async init(msg) {
    status("Starting Python…");
    const { printer } = await import("../app/printer.js");
    printed = printer((o) => post({ ...o, id: currentId }));
    importScripts(msg.indexURL + "pyodide.js");
    pyodide = await loadPyodide({ indexURL: msg.indexURL });
    if (msg.sharedBuffer) {
      interrupt = new Uint8Array(msg.interruptBuffer);
      shared = {
        numbers: new Int32Array(msg.sharedBuffer, 0, 6),
        answer: new Uint8Array(msg.sharedBuffer, 24, ANSWER_BYTES),
        events: new Uint8Array(msg.sharedBuffer, 24 + ANSWER_BYTES, EVENTS * EVENT_BYTES),
      };
    }
    pyodide.setStdout(streamWriter("stdout"));
    pyodide.setStderr(streamWriter("stderr"));

    // Without a word about each file it fetches, which %pip would put in a cell's output.
    const load = pyodide.loadPackage;
    pyodide.loadPackage = (names, options) => load(names, options || { messageCallback() {} });
    await pyodide.loadPackage(msg.preload, { messageCallback() {}, errorCallback() {} });

    const FS = pyodide.FS;
    for (const url of msg.pythonURLs) {
      const source = await (await fetch(url)).text();
      const path = `/home/pyodide/${url.slice(url.lastIndexOf("/python/") + 8)}`;
      FS.mkdirTree(parentOf(path));
      FS.writeFile(path, source);
    }
    // dewcode's own Python, and all it imports, before any file of the
    // student's can be found: one called numbers.py would be taken for Python's.
    pyodide.runPython("import sys; sys.path.remove(''); sys.path.insert(0, '/home/pyodide')");
    runtime = pyodide.pyimport("dewcode_runtime");
    runtime.setup.callKwargs(emit, readInput, stoppable, { wait: shared ? sleep : undefined, events, hurried, width });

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
    begin(msg.id);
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
    else if (msg.file) ok = await runtime.run_file(msg.code, msg.filename, msg.keep);
    else if (msg.aside) ok = await runtime.run_aside(msg.code, msg.filename);
    else ok = await runtime.run_cell(msg.code, msg.filename, false, msg.keep);
    stoppable(false);  // in case a Stop landed while Python was turning it off
    finished(msg, ok, started);
  },

  // A control made by interact() changed: call its function again.
  async widget(msg) {
    begin(msg.id);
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
  whole(msg) { post({ type: "reply", ask: msg.ask, value: runtime ? JSON.parse(runtime.whole_of(msg.name)) : null }); },
};

self.onmessage = (event) => {
  const msg = event.data;
  queue = queue.then(() => handlers[msg.type](msg)).catch((err) => {
    post({ type: "fatal", id: msg.id, ask: msg.ask, text: String(err && err.message || err) });
  });
};
