// Notebooks in and out of dewcode: Jupyter's .ipynb, and one .py file.
//
// Python and Text cells are Jupyter's own code and markdown cells. Jupyter has
// no cells for SQL, JavaScript and web pages, so those travel as
// markdown cells holding a fenced code block, with the kind in the cell's
// metadata under "dewcode". Jupyter and Colab show them as readable text;
// dewcode turns them back into cells.

import { blankNotebook, newCell, newId, usedPictures } from "./cells.js";

const META_KEY = "dewcode";
const FENCE_LANG = { sql: "sql", javascript: "javascript", web: "html" };
const PY_HEADER = "# dewcode export";
// The line that starts a cell in a .py, its kind in brackets when not Python.
const PY_MARKER = /^# %%(?:\s*\[(\w+)\])?/;

const lines = (text) => {
  const parts = text.split("\n");
  return parts.map((line, i) => (i < parts.length - 1 ? line + "\n" : line)).filter((l, i, a) => !(i === a.length - 1 && l === ""));
};
const joinSource = (src) => (Array.isArray(src) ? src.join("") : src || "");

function fence(source, lang) {
  const longest = Math.max(2, ...(source.match(/`+/g) || []).map((m) => m.length));
  const ticks = "`".repeat(longest + 1);
  return `${ticks}${lang}\n${source}\n${ticks}`;
}

function unfence(text) {
  const match = text.match(/^(`{3,})[^\n]*\n([\s\S]*?)\n?\1\s*$/);
  return match ? match[2] : text;
}

// The output that describes interact()'s controls (python/dewcode_widgets.py).
export const INTERACT = "application/vnd.dewcode.interact+json";

function outputsToIpynb(outputs = []) {
  // Jupyter cannot draw interact()'s controls, so it shows the line naming the
  // function and its values, then what it last showed. The controls travel
  // beside that line, in a kind of output Jupyter passes over, with a count
  // of the outputs after it that are theirs, so dewcode draws them again.
  const flat = outputs.flatMap((o) => (o.type === "display" && o.data?.[INTERACT]
    ? [{ type: "display", data: { "text/plain": o.data["text/plain"] || "interactive()", [INTERACT]: o.data[INTERACT] }, widgetCount: (o.widgetOutputs || []).length }, ...(o.widgetOutputs || [])]
    : [o]));
  return flat.map((o) => {
    if (o.type === "stream") return { output_type: "stream", name: o.name || "stdout", text: lines(o.text) };
    if (o.type === "display") return { output_type: "display_data", data: o.data, metadata: o.widgetCount != null ? { [META_KEY]: { widgetOutputs: o.widgetCount } } : o.metadata || {} };
    if (o.type === "error") return { output_type: "error", ename: o.ename || "Error", evalue: o.evalue || "", traceback: [o.text] };
    return { output_type: "stream", name: "stdout", text: lines(o.text || "") };
  });
}

// How large to show a picture, which Jupyter keeps beside it.
function sizesFrom(metadata) {
  const sizes = Object.entries(metadata || {}).filter(([mime, about]) => mime.startsWith("image/") && Number.isFinite(about?.width) && Number.isFinite(about?.height))
    .map(([mime, { width, height }]) => [mime, { width, height }]);
  return sizes.length ? { metadata: Object.fromEntries(sizes) } : {};
}

function outputsFromIpynb(outputs = []) {
  const out = [];
  for (const o of outputs) {
    if (o.output_type === "stream") out.push({ type: "stream", name: o.name, text: joinSource(o.text) });
    else if (o.output_type === "display_data" || o.output_type === "execute_result") {
      const data = {};
      // A JSON kind of output is kept as it is; the rest may come as lines.
      for (const [mime, value] of Object.entries(o.data || {})) data[mime] = typeof value === "object" && !Array.isArray(value) ? value : joinSource(value);
      out.push({ type: "display", data, ...sizesFrom(o.metadata), ...(data[INTERACT] ? { widgetCount: o.metadata?.[META_KEY]?.widgetOutputs ?? 0 } : {}) });
    } else if (o.output_type === "error") {
      // Jupyter's tracebacks carry terminal colour codes; they mean nothing here.
      const text = (o.traceback || []).join("\n").replace(/\u001b\[[0-9;]*m/g, "");
      out.push({ type: "error", ename: o.ename, evalue: o.evalue, text, hint: "" });
    }
  }
  // interact()'s controls take back the outputs that were theirs.
  const gathered = [];
  for (let i = 0; i < out.length; i++) {
    const o = out[i];
    if (o.widgetCount == null) { gathered.push(o); continue; }
    const n = o.widgetCount;
    delete o.widgetCount;
    o.widgetOutputs = out.slice(i + 1, i + 1 + n);
    gathered.push(o);
    i += n;
  }
  return gathered;
}

// Hidden code and output, in the metadata JupyterLab reads for the same thing.
function hiddenMeta(cell) {
  const jupyter = {};
  if (cell.hideCode) jupyter.source_hidden = true;
  if (cell.hideOutput) jupyter.outputs_hidden = true;
  return Object.keys(jupyter).length ? { jupyter } : {};
}

// Where a cell's output is shown, when that isn't under it, beside what else
// only dewcode knows of the cell.
const dewcodeMeta = (cell, meta = {}) => {
  const all = { ...meta, ...(cell.onCanvas ? { output: "canvas" } : {}) };
  return Object.keys(all).length ? { [META_KEY]: all } : {};
};

function hiddenFrom(c) {
  const j = c.metadata?.jupyter || {};
  const onCanvas = c.metadata?.[META_KEY]?.output === "canvas";
  return {
    ...(j.source_hidden ? { hideCode: true } : {}),
    ...(onCanvas ? { onCanvas } : j.outputs_hidden ? { hideOutput: true } : {}),
  };
}

// Each cell keeps its id, which Jupyter's format asks for: the same cell in a
// notebook changed on another computer is known for the same cell here.
export function toIpynb(notebook) {
  const cells = notebook.cells.map((cell) => ({ id: cell.id, ...cellToIpynb(cell) }));
  return {
    nbformat: 4, nbformat_minor: 5,
    metadata: {
      kernelspec: { display_name: "Python 3 (Pyodide)", language: "python", name: "python3" },
      language_info: { name: "python" },
      [META_KEY]: { name: notebook.name },
    },
    cells,
  };
}

function cellToIpynb(cell) {
  if (cell.kind === "python") {
    return { cell_type: "code", execution_count: cell.count ?? null, metadata: { ...dewcodeMeta(cell), ...hiddenMeta(cell) }, source: lines(cell.source), outputs: outputsToIpynb(cell.outputs) };
  }
  if (cell.kind === "text") {
    const attachments = usedPictures(cell);
    return { cell_type: "markdown", metadata: {}, ...(attachments ? { attachments } : {}), source: lines(cell.source) };
  }
  const meta = { kind: cell.kind };
  if (cell.kind === "web") { meta.css = cell.css || ""; if (cell.js) meta.js = cell.js; }
  return { cell_type: "markdown", metadata: { ...dewcodeMeta(cell, meta), ...hiddenMeta(cell) }, source: lines(fence(cell.source, FENCE_LANG[cell.kind])) };
}

// ------------------------------------------------------------------ files packed inside

// An .ipynb has one place for other files: a text cell's attachments, meant
// for a picture pasted into notes. dewcode packs the files a notebook uses
// into a first text cell, which says what it holds, and puts them back
// beside the notebook when it is opened here. Jupyter keeps them when it
// saves, but never puts them in the folder.
export const PACK_LIMIT = 10 * 1024 * 1024;
const PICTURES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
// Pictures keep their kind, so Jupyter can show them; anything else goes as
// bytes, since a text kind would be read as text rather than base64.
const packKind = (name) => PICTURES[name.split(".").pop().toLowerCase()] || "application/octet-stream";

export function bytesToBase64(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
export function base64ToBytes(text) {
  const raw = atob(text.replace(/\s+/g, ""));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

// files: [{ path, bytes }], each path relative to the notebook's folder.
export function toPackedIpynb(notebook, files) {
  const json = toIpynb(notebook);
  const names = files.map((f) => `\`${f.path}\``).join(", ");
  const one = files.length === 1;
  const text = `**${one ? "One file" : `${files.length} files`} packed inside this notebook:** ${names}.\n\n`
    + `Opened in dewcode, ${one ? "it is" : "they are"} put back beside the notebook. Jupyter and Colab keep packed files `
    + `but cannot put them in the folder, so there the code needs ${one ? "it" : "them"} saved beside the notebook first.`;
  const attachments = Object.fromEntries(files.map((f) => [f.path, { [packKind(f.path)]: bytesToBase64(f.bytes) }]));
  json.cells.unshift({ id: newId(), cell_type: "markdown", metadata: { [META_KEY]: { packed: true } }, attachments, source: lines(text) });
  return json;
}

function unpack(cell) {
  const files = [];
  for (const [path, bundle] of Object.entries(cell.attachments || {})) {
    const [kind, value] = Object.entries(bundle || {})[0] || [];
    if (value == null) continue;
    const binary = kind === "application/octet-stream" || (kind.startsWith("image/") && kind !== "image/svg+xml");
    try { files.push({ path, bytes: binary ? base64ToBytes(joinSource(value)) : new TextEncoder().encode(joinSource(value)) }); } catch { /* left out */ }
  }
  return files;
}

// Jupyter's commands: those that make a cell of another kind, and those that
// Python here takes as they are (python/dewcode_runtime.py).
const MAGIC = { sql: "sql", html: "web", HTML: "web", javascript: "javascript", js: "javascript" };
const UNDERSTOOD = /^\s*(%matplotlib\b|[%!]\s*(python3?\s+-m\s+)?pip3?\s+install\s)/;

// A notebook from an .ipynb. files: what was packed inside, to go beside it.
export function fromIpynb(json, fallbackName = "Imported notebook") {
  const data = typeof json === "string" ? JSON.parse(json) : json;
  if (!data || !Array.isArray(data.cells)) throw new Error("This file isn't a Jupyter notebook: it has no list of cells.");
  const notes = [];
  const files = [];
  const taken = new Set();
  // The cell's own id, unless it has none, or one its notebook has used already.
  const idOf = (c) => {
    const id = typeof c.id === "string" && /^[\w-]{1,64}$/.test(c.id) && !taken.has(c.id) ? c.id : newId();
    taken.add(id);
    return id;
  };
  const cells = data.cells.filter((c) => {
    if (!c.metadata?.[META_KEY]?.packed) return true;
    files.push(...unpack(c));
    return false;
  }).map((c) => ({ ...cellFrom(c), id: idOf(c) }));
  const name = data.metadata?.[META_KEY]?.name || fallbackName;
  const notebook = blankNotebook(name, cells);
  return { notebook, notes: [...new Set(notes)], files };

  function cellFrom(c) {
    const source = joinSource(c.source);
    const meta = c.metadata?.[META_KEY];
    if (meta?.kind && FENCE_LANG[meta.kind]) {
      return newCell(meta.kind, unfence(source), { ...(meta.kind === "web" ? { css: meta.css || "", js: meta.js || "" } : {}), ...hiddenFrom(c) });
    }
    if (c.cell_type === "markdown" && c.attachments && typeof c.attachments === "object") return newCell("text", source, { attachments: c.attachments });
    if (c.cell_type === "markdown" || c.cell_type === "raw") return newCell("text", source);
    // %%sql, %%html or %%javascript on its first line says what a cell is.
    const [, magic, rest] = /^\s*%%(\w+)[^\n]*\n?([^]*)$/.exec(source) || [];
    if (Object.hasOwn(MAGIC, magic)) return newCell(MAGIC[magic], rest, { ...(MAGIC[magic] === "web" && { css: "", js: "" }), ...hiddenFrom(c) });
    if (magic || source.split("\n").some((line) => /^\s*(!|%[a-z])/i.test(line) && !UNDERSTOOD.test(line))) notes.push("A cell uses a Jupyter command (% or !) that dewcode doesn't have.");
    return newCell("python", source, { outputs: outputsFromIpynb(c.outputs), count: c.execution_count ?? null, ...hiddenFrom(c) });
  }
}

// One cell as its part of the .py, a line each: the # %% line, then its code,
// or its words commented out.
function cellAsPy(cell) {
  // Words that start with %% would read as a # %% line, so they go in as #%%.
  const commented = (text) => text.split("\n").map((l) => (l.startsWith("%%") ? `#${l}` : l ? `# ${l}` : "#"));
  if (cell.kind === "python") return ["# %%", ...cell.source.split("\n")];
  if (cell.kind === "text") return ["# %% [markdown]", ...commented(cell.source)];
  const out = [`# %% [${cell.kind}]`, ...commented(cell.source)];
  if (cell.kind === "web" && cell.css) out.push("# %% [css]", ...commented(cell.css));
  if (cell.kind === "web" && cell.js) out.push("# %% [js]", ...commented(cell.js));
  return out;
}

export function toPy(notebook) {
  const out = [`${PY_HEADER}: ${notebook.name}`, "", ...notebook.cells.flatMap((cell) => [...cellAsPy(cell), ""])];
  return out.join("\n").replace(/\n+$/, "\n");
}

export function fromPy(text, fallbackName = "Imported notebook") {
  const rows = text.replace(/\r\n/g, "\n").split("\n");
  let name = fallbackName;
  if (rows[0]?.startsWith(PY_HEADER)) {
    name = rows.shift().slice(PY_HEADER.length).replace(/^:\s*/, "") || fallbackName;
  }
  const cells = [];
  let kind = null;
  let buffer = [];
  const uncomment = (l) => l.replace(/^# ?/, "");
  const flush = () => {
    if (kind === null && !buffer.join("").trim()) { buffer = []; return; }
    const body = buffer.join("\n").replace(/^\n+|\n+$/g, "");
    if ((kind === "css" || kind === "js") && cells.length && cells[cells.length - 1].kind === "web") {
      // A second [css] or [js] part adds to the first.
      const web = cells[cells.length - 1];
      web[kind] = [web[kind], buffer.map(uncomment).join("\n").replace(/^\n+|\n+$/g, "")].filter(Boolean).join("\n");
    } else if (kind === "markdown" || kind === "sql" || kind === "javascript" || kind === "web") {
      const source = buffer.map(uncomment).join("\n").replace(/^\n+|\n+$/g, "");
      cells.push(newCell(kind === "markdown" ? "text" : kind, source));
    } else if (body) {
      cells.push(newCell("python", body));
    }
    buffer = [];
  };
  for (const row of rows) {
    const m = row.match(PY_MARKER);
    if (m) { flush(); kind = m[1] || "python"; continue; }
    buffer.push(row);
  }
  flush();
  return { notebook: blankNotebook(name, cells), notes: [] };
}

// Share links: the notebook packed into the address, after #/share/.
// Outputs and pictures are left out to keep the link short.

const toBase64Url = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromBase64Url = (text) => {
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export async function toShareCode(notebook) {
  const slim = { n: notebook.name, c: notebook.cells.map((c) => (c.kind === "web" ? (c.js ? [c.kind, c.source, c.css || "", c.js] : [c.kind, c.source, c.css || ""]) : [c.kind, c.source])) };
  const packed = await pipe(new TextEncoder().encode(JSON.stringify(slim)), new CompressionStream("deflate-raw"));
  return toBase64Url(packed);
}

export async function fromShareCode(code) {
  const bytes = await pipe(fromBase64Url(code), new DecompressionStream("deflate-raw"));
  const slim = JSON.parse(new TextDecoder().decode(bytes));
  const cells = slim.c.map(([kind, source, css, js]) => newCell(kind, source, kind === "web" ? { css, js: js || "" } : {}));
  return blankNotebook(slim.n || "Shared notebook", cells);
}

// A name for a teacher's pile: Sam Okafor - Week 3 - Lab.zip, not thirty
// copies of untitled.ipynb. Characters no computer allows in a file name
// become hyphens.
export function handInName(parts, ending) {
  const clean = (text) => String(text || "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/\s+/g, " ").trim();
  const name = parts.map(clean).filter(Boolean).join(" - ") || "notebook";
  return `${name}${ending}`;
}
