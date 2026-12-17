/* Python for one notebook, in a Web Worker.
 *
 * The page (app/engine.js) starts this worker, sends it "init", then one
 * message per cell to run. Python runs here, off the page's thread, so the page
 * stays responsive while a cell works and Stop can interrupt it.
 *
 * Messages in:  init, run, widget, files, read, write, remove, complete
 * Messages out: status, stream, display, note, error, input, done, reply, fatal
 *
 * input() and Stop need memory shared with the page (SharedArrayBuffer), which
 * browsers give only to a cross-origin-isolated page. When the page is not
 * isolated, init carries no buffers: Stop then ends this worker and starts a
 * new one, and input() explains why it cannot wait.
 */

/* global importScripts, loadPyodide */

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

function syncFiles(populate) {
  return new Promise((resolve) => pyodide.FS.syncfs(populate, () => resolve()));
}

function readInput(prompt) {
  if (!inputFlag) return null;
  Atomics.store(inputFlag, 0, 0);
  post({ type: "input", id: currentId, prompt });
  Atomics.wait(inputFlag, 0, 0);
  const state = Atomics.load(inputFlag, 0);
  if (state === 2) return "\x03"; // Stop pressed while waiting
  const length = inputFlag[1];
  return new TextDecoder().decode(inputBytes.slice(0, length));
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

    status("Loading numpy, pandas and matplotlib…");
    await pyodide.loadPackage(msg.preload, { messageCallback() {}, errorCallback() {} });

    // The student's files live in /files, kept in this browser between visits.
    const FS = pyodide.FS;
    FS.mkdirTree("/files");
    FS.mount(FS.filesystems.IDBFS, {}, "/files");
    await syncFiles(true);
    FS.chdir("/files");

    for (const url of msg.pythonURLs) {
      const source = await (await fetch(url)).text();
      FS.writeFile(`/home/pyodide/${url.slice(url.lastIndexOf("/") + 1)}`, source);
    }
    pyodide.runPython("import sys; sys.path.insert(0, '/files'); sys.path.insert(0, '/home/pyodide')");
    runtime = pyodide.pyimport("dewcode_runtime");
    runtime.setup(emit, readInput, stoppable);
    status("Python is ready", "ready");
    post({ type: "ready" });
  },

  async run(msg) {
    currentId = msg.id;
    const started = performance.now();
    if (msg.kind === "python") {
      try {
        await pyodide.loadPackagesFromImports(msg.code, {
          messageCallback(line) { if (/^Loading /.test(line)) status(line.replace(/\s*$/, "…")); },
          errorCallback() {},
        });
      } catch (_) { /* the import itself will say what is missing */ }
    }
    status(`Running cell ${msg.number}`);
    let ok;
    if (msg.kind === "sql") ok = runtime.run_sql(msg.code, msg.filename);
    else ok = await runtime.run_cell(msg.code, msg.filename);
    stoppable(false);  // in case a Stop landed while Python was turning it off
    await syncFiles(false);
    const vars = JSON.parse(runtime.variables());
    status("Python is ready", "ready");
    post({ type: "done", id: msg.id, ok, ms: Math.round(performance.now() - started), vars });
    currentId = null;
  },

  // A control made by interact() changed: call its function again.
  async widget(msg) {
    currentId = msg.id;
    const started = performance.now();
    status("Running");
    const ok = runtime.call_widget(msg.widget, JSON.stringify(msg.values));
    stoppable(false);
    await syncFiles(false);
    const vars = JSON.parse(runtime.variables());
    status("Python is ready", "ready");
    post({ type: "done", id: msg.id, ok, ms: Math.round(performance.now() - started), vars });
    currentId = null;
  },

  async files(msg) {
    const FS = pyodide.FS;
    const out = [];
    const walk = (dir) => {
      for (const name of FS.readdir(dir)) {
        if (name === "." || name === "..") continue;
        const path = `${dir}/${name}`;
        const st = FS.stat(path);
        if (FS.isDir(st.mode)) { if (name !== "__pycache__") walk(path); }
        else out.push({ path: path.slice("/files/".length), size: st.size });
      }
    };
    walk("/files");
    out.sort((a, b) => a.path.localeCompare(b.path));
    post({ type: "reply", ask: msg.ask, value: out });
  },

  async read(msg) {
    const bytes = pyodide.FS.readFile("/files/" + msg.path);
    post({ type: "reply", ask: msg.ask, value: bytes }, [bytes.buffer]);
  },

  async write(msg) {
    const path = "/files/" + msg.path;
    pyodide.FS.mkdirTree(path.slice(0, path.lastIndexOf("/")));
    pyodide.FS.writeFile(path, new Uint8Array(msg.bytes));
    await syncFiles(false);
    post({ type: "reply", ask: msg.ask, value: true });
  },

  async remove(msg) {
    pyodide.FS.unlink("/files/" + msg.path);
    await syncFiles(false);
    post({ type: "reply", ask: msg.ask, value: true });
  },

  async complete(msg) {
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
