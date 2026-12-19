// Notebooks in and out of dewcode: Jupyter's .ipynb, and one .py file.
//
// Python and Text cells are Jupyter's own code and markdown cells. SQL,
// JavaScript and HTML/CSS cells have no Jupyter equivalent, so they travel as
// markdown cells holding a fenced code block, with the kind in the cell's
// metadata under "dewcode". Jupyter and Colab show them as readable text;
// dewcode turns them back into cells.

import { blankNotebook, newCell } from "./store.js";

const META_KEY = "dewcode";
const FENCE_LANG = { sql: "sql", javascript: "javascript", web: "html" };
export const PY_HEADER = "# dewcode export";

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
    if (o.type === "display") return { output_type: "display_data", data: o.data, metadata: o.widgetCount != null ? { [META_KEY]: { widgetOutputs: o.widgetCount } } : {} };
    if (o.type === "error") return { output_type: "error", ename: o.ename || "Error", evalue: o.evalue || "", traceback: [o.text] };
    return { output_type: "stream", name: "stdout", text: lines(o.text || "") };
  });
}

function outputsFromIpynb(outputs = []) {
  const out = [];
  for (const o of outputs) {
    if (o.output_type === "stream") out.push({ type: "stream", name: o.name, text: joinSource(o.text) });
    else if (o.output_type === "display_data" || o.output_type === "execute_result") {
      const data = {};
      // A JSON kind of output is kept as it is; the rest may come as lines.
      for (const [mime, value] of Object.entries(o.data || {})) data[mime] = typeof value === "object" && !Array.isArray(value) ? value : joinSource(value);
      out.push({ type: "display", data, ...(data[INTERACT] ? { widgetCount: o.metadata?.[META_KEY]?.widgetOutputs ?? 0 } : {}) });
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

function hiddenFrom(c) {
  const j = c.metadata?.jupyter || {};
  return { ...(j.source_hidden ? { hideCode: true } : {}), ...(j.outputs_hidden ? { hideOutput: true } : {}) };
}

export function toIpynb(notebook) {
  const cells = notebook.cells.map((cell) => {
    if (cell.kind === "python") {
      return { cell_type: "code", execution_count: cell.count ?? null, metadata: hiddenMeta(cell), source: lines(cell.source), outputs: outputsToIpynb(cell.outputs) };
    }
    if (cell.kind === "text") return { cell_type: "markdown", metadata: {}, source: lines(cell.source) };
    const meta = { kind: cell.kind };
    if (cell.kind === "web") { meta.css = cell.css || ""; if (cell.js) meta.js = cell.js; }
    return { cell_type: "markdown", metadata: { [META_KEY]: meta, ...hiddenMeta(cell) }, source: lines(fence(cell.source, FENCE_LANG[cell.kind])) };
  });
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

export function fromIpynb(json, fallbackName = "Imported notebook") {
  const data = typeof json === "string" ? JSON.parse(json) : json;
  if (!data || !Array.isArray(data.cells)) throw new Error("This file isn't a Jupyter notebook: it has no list of cells.");
  const notes = [];
  const cells = data.cells.map((c) => {
    const source = joinSource(c.source);
    const meta = c.metadata?.[META_KEY];
    if (meta?.kind && FENCE_LANG[meta.kind]) {
      return newCell(meta.kind, unfence(source), { ...(meta.kind === "web" ? { css: meta.css || "", js: meta.js || "" } : {}), ...hiddenFrom(c) });
    }
    if (c.cell_type === "markdown" || c.cell_type === "raw") return newCell("text", source);
    if (/^\s*%%(?!sql)/.test(source) || /^\s*!/m.test(source)) notes.push("A cell uses a Jupyter command (% or !) that doesn't run here.");
    if (/^\s*%%sql\b/.test(source)) return newCell("sql", source.replace(/^\s*%%sql[^\n]*\n?/, ""), hiddenFrom(c));
    return newCell("python", source, { outputs: outputsFromIpynb(c.outputs), count: c.execution_count ?? null, ...hiddenFrom(c) });
  });
  const name = data.metadata?.[META_KEY]?.name || fallbackName;
  const notebook = blankNotebook(name, cells);
  return { notebook, notes: [...new Set(notes)] };
}

export function toPy(notebook) {
  const out = [`${PY_HEADER}: ${notebook.name}`, ""];
  for (const cell of notebook.cells) {
    if (cell.kind === "python") out.push("# %%", cell.source, "");
    else if (cell.kind === "text") out.push("# %% [markdown]", ...cell.source.split("\n").map((l) => (l ? `# ${l}` : "#")), "");
    else {
      out.push(`# %% [${cell.kind}]`, ...cell.source.split("\n").map((l) => (l ? `# ${l}` : "#")));
      if (cell.kind === "web" && cell.css) out.push("# %% [css]", ...cell.css.split("\n").map((l) => (l ? `# ${l}` : "#")));
      if (cell.kind === "web" && cell.js) out.push("# %% [js]", ...cell.js.split("\n").map((l) => (l ? `# ${l}` : "#")));
      out.push("");
    }
  }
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
      cells[cells.length - 1][kind] = buffer.map(uncomment).join("\n").replace(/^\n+|\n+$/g, "");
    } else if (kind === "markdown" || kind === "sql" || kind === "javascript" || kind === "web") {
      const source = buffer.map(uncomment).join("\n").replace(/^\n+|\n+$/g, "");
      cells.push(newCell(kind === "markdown" ? "text" : kind, source));
    } else if (body) {
      cells.push(newCell("python", body));
    }
    buffer = [];
  };
  for (const row of rows) {
    const m = row.match(/^# %%(?:\s*\[(\w+)\])?/);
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
