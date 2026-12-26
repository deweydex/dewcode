// What a notebook is: { id, parent, name, updated, cells }, and what a cell
// is. Every cell has { id, kind, source, outputs }. A run leaves on it count
// (its place in the order they ran), ms, at (when), ok (false for an error)
// stale (its code has changed since) and forgotten (Python has started again
// since, and has none of its names). A Web cell's source is its HTML,
// beside css and js. A text cell's attachments hold its pictures. hideCode and
// hideOutput fold those parts away, and onCanvas has what the cell shows on the
// canvas and not under it, for the kinds that can.

export const KINDS = {
  python: { label: "Python", a: "a", runs: true, inPython: true, canvas: true },
  text: { label: "Text", a: "a", runs: false },
  sql: { label: "SQL", a: "an", runs: true, inPython: true, canvas: true },
  javascript: { label: "JavaScript", a: "a", runs: true },
  web: { label: "Web", a: "a", runs: true },
};

// Every id dewcode makes: a cell's, a notebook's, a file's.
export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 10);
}

export function blankNotebook(name = "Untitled notebook", cells = [], parent = null) {
  return { id: newId(), parent, name, updated: Date.now(), cells };
}

// A new notebook of a student's: one Python cell, ready to be written in.
export const freshNotebook = (name, parent) => blankNotebook(name, [newCell("python")], parent);

// Nothing has been written in it, and nothing has come of running it.
export const isBlank = (cell) => ![cell.source, cell.css, cell.js].some((part) => part?.trim()) && !cell.outputs.length;

export function newCell(kind, source = "", extra = {}) {
  return { id: newId(), kind, source, outputs: [], ...extra };
}

// What a run leaves on a cell: as it is before one, and as it is now.
export const notRun = () => ({ outputs: [], count: null, ms: null, ok: undefined, stale: false, forgotten: false });
export const resultOf = ({ outputs, count, ms, ok, stale, forgotten }) => ({ outputs, count, ms, ok, stale, forgotten });

// What is saved of a cell: what was typed. A press of Run brings the rest back.
export function typed(cell) {
  const { outputs: _o, count: _c, ms: _m, ok: _k, stale: _s, forgotten: _f, ...rest } = cell;
  return { ...rest, ...notRun() };
}

// A text cell's pictures that its words still name, or null if none: a
// picture whose words were deleted is left behind when the notebook is saved
// as a file, as Jupyter leaves it.
export function usedPictures(cell) {
  const used = Object.entries(cell.attachments || {}).filter(([name]) => cell.source.includes(`attachment:${name}`) || cell.source.includes(`attachment:${encodeURI(name)}`));
  return used.length ? Object.fromEntries(used) : null;
}
