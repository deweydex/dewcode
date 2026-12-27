// What a notebook is: { id, parent, name, updated, cells }, and what a cell
// is. Every cell has { id, kind, source, outputs }. A run leaves on it count
// (its place in the order they ran), ms, at (when), ok (false for an error)
// stale (its code has changed since) and forgotten (Python has started again
// since, and has none of its names). A Web cell's source is its HTML,
// beside css and js. A text cell's attachments hold its pictures. hideCode and
// hideOutput fold those parts away, and onCanvas has what the cell shows on the
// canvas and not under it, for the kinds that can. A Web cell that is live has its
// page running: it was run or made here. That stays here, and in no file or link,
// so that a page from somebody else waits for Run.

export const KINDS = {
  python: { label: "Python", a: "a", runs: true, inPython: true, canvas: true },
  text: { label: "Text", a: "a", runs: false },
  sql: { label: "SQL", a: "an", runs: true, inPython: true, canvas: true },
  javascript: { label: "JavaScript", a: "a", runs: true },
  web: { label: "Web", a: "a", runs: true, canvas: true },
};

// Every id dewcode makes: a cell's, a notebook's, a file's.
export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 10);
}

export function blankNotebook(name = "Untitled notebook", cells = [], parent = null) {
  return { id: newId(), parent, name, updated: Date.now(), cells };
}

// The cells a new notebook of a student's has: one Python cell, ready to be
// written in, or as they chose in Settings (newStarts and myCells there).
function startingCells({ newStarts, myCells = [] }) {
  if (newStarts === "mine" && myCells.length) return myCells.map(({ kind, source, css, js }) => newCell(kind, source, { ...(css && { css }), ...(js && { js }), ...(kind === "web" && { live: true }) }));
  if (newStarts === "title") return [newCell("text", "# Title\n\nWhat this notebook is about."), newCell("python")];
  return [newCell("python")];
}
const saysOf = (cells) => JSON.stringify(cells.map(({ kind, source, css = "", js = "" }) => [kind, source, css, js]));
const made = new Map();   // the notebooks made since dewcode opened: id -> what their cells said
export function freshNotebook(name, parent, settings = {}) {
  const nb = blankNotebook(name, startingCells(settings), parent);
  made.set(nb.id, saysOf(nb.cells));
  return nb;
}

// Whether a notebook is still as it was made. One that only says the same may
// be the one the student took their cells from.
export const isFresh = ({ id, cells }) => made.get(id) === saysOf(cells) && !cells.some((cell) => cell.outputs.length);

// Nothing has been written in it, and nothing has come of running it.
export const isBlank = (cell) => ![cell.source, cell.css, cell.js].some((part) => part?.trim()) && !cell.outputs.length;

export function newCell(kind, source = "", extra = {}) {
  return { id: newId(), kind, source, outputs: [], ...extra };
}

// What a run leaves on a cell: as it is before one, and as it is now.
export const notRun = () => ({ outputs: [], count: null, ms: null, ok: undefined, stale: false, forgotten: false, live: undefined });
export const resultOf = ({ outputs, count, ms, ok, stale, forgotten, live }) => ({ outputs, count, ms, ok, stale, forgotten, live });

// A text cell's pictures that its words still name, or null if none: a
// picture whose words were deleted is left behind when the notebook is saved
// as a file, as Jupyter leaves it.
export function usedPictures(cell) {
  const used = Object.entries(cell.attachments || {}).filter(([name]) => cell.source.includes(`attachment:${name}`) || cell.source.includes(`attachment:${encodeURI(name)}`));
  return used.length ? Object.fromEntries(used) : null;
}
