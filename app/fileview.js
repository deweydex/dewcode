// File view's words: the notebook's cells as one Python file, and an edited
// file as cells again. notebook.js draws the view; nothing here touches the page.
//
// The file is always read against the cells as they were when File view
// opened. A cell whose part of the file is as it was then is that very cell,
// outputs, pictures and all, wherever it now stands; one whose part was edited
// keeps its identity, its outputs and what it hides, marked as changed. So
// undoing in the file puts a cell back, and cutting a cell and pasting it
// elsewhere moves it.

import { cellAsPy, fromPy, PY_MARKER } from "./formats.js";
import { newCell } from "./store.js";

const kindAt = (row) => { const m = row?.match(PY_MARKER); return m ? m[1] || "python" : null; };
const blank = (row) => !row.trim();
const trimEnd = (rows) => { let n = rows.length; while (n > 1 && blank(rows[n - 1])) n--; return rows.slice(0, n); };

export const fileText = (cells) => cells.flatMap((cell) => [...cellAsPy(cell), ""]).join("\n").replace(/\n+$/, "");

export class CellsInFile {
  constructor(cells) {
    this.were = cells.map((cell) => ({ cell, kind: cell.kind, source: cell.source, css: cell.css, js: cell.js, stale: cell.stale, rows: trimEnd(cellAsPy(cell)) }));
    this.made = [];   // cells the edits have added, kept from one reading to the next
    this.read(fileText(cells));
  }

  // The file's cells, in order: this.places holds { cell, line, body }, the
  // lines (from 0) of the cell's # %% and of the first line of its own.
  read(text) {
    const rows = text.replace(/\r\n/g, "\n").split("\n");
    const { were } = this;
    const unused = new Set(were.keys());
    const matches = (k, at) => were[k].rows.every((row, i) => rows[at + i] === row);
    // Where the part starting at `at` ends, if it is cell k's as it was: the
    // next cell's line, past any blank lines, or the end of the file.
    const endOf = (k, at) => {
      if (at + were[k].rows.length > rows.length || !matches(k, at)) return -1;
      let end = at + were[k].rows.length;
      while (end < rows.length && blank(rows[end])) end++;
      if (end === rows.length) return end;
      const next = kindAt(rows[end]);
      return next && !(were[k].kind === "web" && (next === "css" || next === "js")) ? end : -1;
    };
    const places = [];
    const keep = (k, line) => { unused.delete(k); return { was: k, line, body: line + 1 }; };

    // The cells before the first edit, then those after the last.
    let start = 0;
    while (start < rows.length && blank(rows[start])) start++;
    let first = 0;
    for (; first < were.length; first++) {
      const end = endOf(first, start);
      if (end < 0) break;
      places.push(keep(first, start));
      start = end;
    }
    const after = [];
    let stop = rows.length;
    for (let k = were.length - 1; k >= first; k--) {
      let end = stop;
      while (end > start && blank(rows[end - 1])) end--;
      const at = end - were[k].rows.length;
      if (at < start || !matches(k, at)) break;
      after.unshift(keep(k, at));
      stop = at;
    }

    // Between them: cells moved whole, and parts edited or new.
    while (start < stop) {
      let end = -1;
      const from = places.at(-1)?.was ?? -1;
      const order = [...unused].sort((a, b) => (a < from) - (b < from) || a - b);
      const k = kindAt(rows[start]) ? order.find((n) => (end = endOf(n, start)) >= 0 && end <= stop) : undefined;
      if (k !== undefined) { places.push(keep(k, start)); start = end; continue; }
      const kind = kindAt(rows[start]);
      end = start + 1;
      while (end < stop && !(kindAt(rows[end]) && !(kind === "web" && /^(css|js)$/.test(kindAt(rows[end]))))) end++;
      const part = rows.slice(start, end);
      if (kind || part.some((row) => !blank(row))) {
        const cell = fromPy(part.join("\n")).notebook.cells[0] || newCell("python", "");
        // Empty lines before its first are not the cell's, nor empty comments.
        const empty = !kind || kind === "python" ? blank : (row) => /^#?\s*$/.test(row);
        let body = kind ? start + 1 : start;
        while (body < end - 1 && empty(rows[body])) body++;
        places.push({ read: cell, line: start, body });
      }
      start = end;
    }
    places.push(...after);

    this.pair(places, unused);
    this.places = places.map((p) => ({ cell: p.cell || this.settle(p), line: p.line, body: p.body }));
    this.made = places.filter((p) => p.fresh).map((p) => p.cell);
    return this.places.map((p) => p.cell);
  }

  // Which cell each edited part was: one of its kind from the same stretch
  // between untouched cells, in order when there are as many of each, or the
  // one most like it. What is left over is new.
  pair(places, unused) {
    const stretches = [];
    let stretch = null;
    places.forEach((p, i) => {
      if (p.read === undefined) { stretch = null; return; }
      if (!stretch) stretches.push(stretch = { from: places[i - 1]?.was ?? -1, parts: [], to: Infinity });
      stretch.parts.push(p);
      stretch.to = places[i + 1]?.was ?? Infinity;
    });
    const share = (parts, loose) => {
      for (const kind of new Set(parts.map((p) => p.read.kind))) {
        const mine = parts.filter((p) => p.read.kind === kind);
        const theirs = loose.filter((k) => this.were[k].kind === kind);
        if (mine.length === theirs.length) mine.forEach((p, i) => { p.was = theirs[i]; });
        else {
          for (const p of mine) {
            const best = theirs.map((k) => [likeness(p.read.source, this.were[k].source), k]).sort((a, b) => b[0] - a[0])[0];
            if (best && best[0] > 0.3) { p.was = best[1]; theirs.splice(theirs.indexOf(best[1]), 1); }
          }
        }
        for (const p of mine) if (p.was !== undefined) unused.delete(p.was);
      }
    };
    for (const s of stretches) if (s.from < s.to) share(s.parts, [...unused].filter((k) => k > s.from && k < s.to));
    // Cells the edits added before keep being the same ones as they grow.
    const made = [...this.made];
    for (const p of places) {
      if (p.was !== undefined) continue;
      const i = made.findIndex((cell) => cell.kind === p.read.kind);
      p.fresh = true;
      p.cell = i >= 0 ? made.splice(i, 1)[0] : p.read;
      p.cell.source = p.read.source;
      if (p.cell.kind === "web") { p.cell.css = p.read.css || ""; p.cell.js = p.read.js || ""; }
      this.pictures(p.cell);
    }
  }

  // The cell a part belongs to, holding what the file now says.
  settle(p) {
    const was = this.were[p.was];
    const { cell } = was;
    if (!p.read) {
      Object.assign(cell, { source: was.source, stale: was.stale });
      if (cell.kind === "web") Object.assign(cell, { css: was.css, js: was.js });
      return cell;
    }
    cell.source = p.read.source;
    if (cell.kind === "web") { cell.css = p.read.css || ""; cell.js = p.read.js || ""; }
    cell.stale = !!(cell.ran || cell.count);
    this.pictures(cell);
    return cell;
  }

  // A text cell's words can name a picture kept on another cell, when a cell
  // was split or its words moved: the picture comes with them.
  pictures(cell) {
    if (cell.kind !== "text") return;
    for (const { cell: from } of this.were) {
      for (const [name, data] of Object.entries(from.attachments || {})) {
        if (cell.attachments?.[name] || !(cell.source.includes(`attachment:${name}`) || cell.source.includes(`attachment:${encodeURI(name)}`))) continue;
        cell.attachments = { ...(cell.attachments || {}), [name]: data };
      }
    }
  }

  // Python started again while the file was up: its cells' outputs are old.
  allStale() { for (const was of this.were) if (was.cell.count) was.stale = true; }

  placeOf(cell) { return this.places.find((p) => p.cell === cell) || null; }
  at(line) { return this.places.findLast((p) => p.line <= line) || this.places[0] || null; }
}

// How much two pieces of code share at their start and end, from 0 to 1.
function likeness(a, b) {
  const most = Math.max(a.length, b.length);
  if (!most) return 1;
  const least = Math.min(a.length, b.length);
  let head = 0;
  while (head < least && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < least - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return (head + tail) / most;
}
