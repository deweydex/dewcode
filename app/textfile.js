// What a file in My work is, and its words read so that they can be written
// back without harm. Nothing here touches the page or the store, so the rules
// can be read, and tested, on their own; app/filepage.js draws the page.

export const endingOf = (name) => (/[^.]\.([^.]+)$/.exec(name)?.[1] || "").toLowerCase();

// The languages the editor colours, by a file's ending; anything else is plain.
const LANGUAGE = {
  py: "python", js: "javascript", mjs: "javascript", css: "css", html: "html", htm: "html", svg: "html", xml: "html",
  json: "json", ipynb: "json", geojson: "json", sql: "sql", md: "text", markdown: "text",
};
export const languageOf = (name) => LANGUAGE[endingOf(name)] || "plain";

// The type a browser knows a file by, from its ending.
const TYPES = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon", bmp: "image/bmp",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4", flac: "audio/flac", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", vtt: "text/vtt",
  css: "text/css", js: "text/javascript", mjs: "text/javascript", html: "text/html", htm: "text/html",
  json: "application/json", csv: "text/csv", tsv: "text/tab-separated-values", txt: "text/plain", md: "text/markdown", xml: "text/xml", pdf: "application/pdf",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf",
};
export const typeOf = (name) => TYPES[endingOf(name)] || "application/octet-stream";

// Files that are not text whatever they start with, and what to call them.
const OTHER = {
  db: "An SQLite database", sqlite: "An SQLite database", sqlite3: "An SQLite database",
  zip: "A .zip: files packed into one", pdf: "A PDF document",
  xlsx: "An Excel workbook", xls: "An Excel workbook", ods: "A spreadsheet",
  docx: "A Word document", doc: "A Word document", pptx: "A PowerPoint presentation",
  npy: "Numbers saved by numpy", npz: "Numbers saved by numpy", pkl: "Something saved by Python's pickle", pickle: "Something saved by Python's pickle",
  parquet: "A Parquet table", ttf: "A font", otf: "A font", woff: "A font", woff2: "A font",
};

// Whether dewcode, or code in it, has a use for a file: any kind named above
// but a document only another program opens, a few more kinds of text, and a
// file with no ending, which is taken for text. A folder on the computer keeps
// the rest, and My work doesn't show them.
const DOCUMENTS = ["pdf", "doc", "docx", "pptx"];
const MORE = ["jsonl", "yaml", "yml", "toml", "ini", "cfg", "log", "tex", "rst", "gz"];
const USED = new Set([LANGUAGE, TYPES, OTHER].flatMap(Object.keys).concat(MORE).filter((ending) => !DOCUMENTS.includes(ending)));
export const isUsed = (name) => !endingOf(name) || USED.has(endingOf(name));

// What the page shows of a file: { view, language, mime, words }.
//   view: "table", "words" (Markdown) or "picture", which are ways to see a
//   file's text, with the text a press away; null for text alone.
//   other: what a file that isn't text is, for the page to say.
export function kindOf(name) {
  const ending = endingOf(name);
  const mime = typeOf(name);
  const seen = { image: "picture", audio: "sound", video: "film" }[mime.split("/")[0]];
  if (seen) return { view: seen, mime, text: ending === "svg" };
  if (OTHER[ending]) return { view: null, text: false, other: OTHER[ending] };
  const view = ending === "csv" || ending === "tsv" ? "table" : ending === "md" || ending === "markdown" ? "words" : null;
  return { view, text: true };
}

// ------------------------------------------------------------------ bytes to words, and back

const BOM = "\ufeff";

// A file's words, or null when its bytes aren't words at all.
//   encoding: "utf-8", or "utf-8-sig" (UTF-8 that starts with a mark some
//   Windows programs write), "utf-16" or "cp1252", by Python's names.
//   safe: whether what is typed can be written back without changing the rest.
//   dewcode writes UTF-8 only, so a file in another encoding is for reading:
//   writing it back would change bytes nobody touched.
export function readWords(bytes) {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    return { text: new TextDecoder(bytes[0] === 0xff ? "utf-16le" : "utf-16be").decode(bytes), encoding: "utf-16", safe: false };
  }
  if (bytes.includes(0)) return null;
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    if (tooStrange(text)) return null;
    return text.startsWith(BOM) ? { text: text.slice(1), encoding: "utf-8-sig", safe: true } : { text, encoding: "utf-8", safe: true };
  } catch { /* not UTF-8 */ }
  // Every byte means something in Windows-1252, so this is a guess, and a
  // good one for a file saved by Excel or an older Windows program.
  const text = new TextDecoder("windows-1252").decode(bytes);
  return tooStrange(text) ? null : { text, encoding: "cp1252", safe: false };
}

// Whether a line is this long or longer.
export function hasLineOf(length, text) {
  for (let at = 0; at < text.length;) {
    const next = text.indexOf("\n", at);
    const end = next < 0 ? text.length : next;
    if (end - at >= length) return true;
    at = end + 1;
  }
  return false;
}

// Words have few control characters. More than one in a hundred, near the
// start, and it is some program's own format.
function tooStrange(text) {
  const start = text.slice(0, 8000);
  return (start.match(/[\x01-\x08\x0e-\x1a\x1c-\x1f\x7f-\x9f]/g) || []).length > start.length / 100;
}

export function writeWords(text, encoding) {
  return new TextEncoder().encode(encoding === "utf-8-sig" ? BOM + text : text);
}

const ENDS = /\r\n|\r|\n/g;
const linesOf = (text) => text.split(ENDS);

// The editor keeps lines, not how each one ended. What was typed gets the
// file's own line endings back: a file from Windows stays one, and a file
// with some of each keeps each where it was, so that a change on one line is
// a change to one line.
export function withEndings(original, edited) {
  const ends = original.match(ENDS) || [];
  const counts = new Map();
  for (const end of ends) counts.set(end, (counts.get(end) || 0) + 1);
  const usual = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || "\n";
  const now = linesOf(edited);
  if (counts.size <= 1) return now.join(usual);
  const was = linesOf(original);
  let top = 0;
  while (top < was.length && top < now.length && was[top] === now[top]) top++;
  let foot = 0;
  while (foot < was.length - top && foot < now.length - top && was[was.length - 1 - foot] === now[now.length - 1 - foot]) foot++;
  let out = "";
  for (let i = 0; i < now.length - 1; i++) {
    const left = now.length - 1 - i;  // lines after this one
    const kept = left < foot || (left === foot && was.length > top + foot);  // or the last line changed, whose ending stays
    out += now[i] + (i < top && i < ends.length ? ends[i] : kept ? ends[was.length - 1 - left] : usual);
  }
  return out + now[now.length - 1];
}

// The one change that turns one text into another, from the first place they
// differ to the last: { from, to, insert }, or null when they are the same.
export function differenceOf(before, now) {
  if (before === now) return null;
  let from = 0;
  while (from < before.length && from < now.length && before[from] === now[from]) from++;
  let end = 0;
  while (end < before.length - from && end < now.length - from && before[before.length - 1 - end] === now[now.length - 1 - end]) end++;
  return { from, to: before.length - end, insert: now.slice(from, now.length - end) };
}

// How a file indents, for Tab in the editor: the smallest step its lines take.
export function indentOf(text, fallback = "    ") {
  let least = 0;
  for (const m of text.slice(0, 20000).matchAll(/^(\t| {2,8})\S/gm)) {
    if (m[1] === "\t") return "\t";
    least = least ? Math.min(least, m[1].length) : m[1].length;
  }
  return least ? " ".repeat(least) : fallback;
}

// ------------------------------------------------------------------ tables

export const SEPARATORS = { ",": "commas", ";": "semicolons", "\t": "tabs", "|": "vertical lines" };

// What separates the cells: the mark found most often in the lines at the
// top, outside quotes. A spreadsheet set to a language that writes 3,5 for
// three and a half saves its .csv with semicolons.
export function separatorOf(text, name = "") {
  if (endingOf(name) === "tsv") return "\t";
  const top = text.slice(0, 20000).replace(/"(?:[^"]|"")*"/g, "").split(ENDS).filter(Boolean).slice(0, 10);
  let best = ",";
  let most = 0;
  for (const mark of Object.keys(SEPARATORS)) {
    const counts = top.map((line) => line.split(mark).length - 1);
    const least = Math.min(...counts);
    if (counts.length && least > most) { best = mark; most = least; }
  }
  return best;
}

// A .csv as rows of cells, read as pandas and a spreadsheet read it: a cell in
// quotes can hold the separator, a new line, and a quotation mark written
// twice; blank lines are passed over. The first row is the headings. Only the
// first `most` rows are kept, but all are counted.
//   { headings, rows, total, columns, unclosed: the line of a quotation mark
//     that is never closed, or null }
export function readTable(text, separator = ",", most = 300) {
  const rows = [];
  let total = 0;
  let columns = 0;
  let row = [];
  let cell = "";
  let quoted = false;   // the row has a cell in quotes, so it isn't blank even if that cell is empty
  let line = 1;
  let unclosed = null;
  const endRow = () => {
    row.push(cell);
    if (quoted || row.length > 1 || row[0] !== "") {
      total++;
      if (rows.length <= most) { rows.push(row); columns = Math.max(columns, row.length); }
    }
    row = [];
    cell = "";
    quoted = false;
  };
  let at = 0;
  while (at < text.length) {
    if (text[at] === '"' && cell === "") {
      quoted = true;
      const opened = line;
      let from = at + 1;
      for (;;) {
        const close = text.indexOf('"', from);
        const piece = text.slice(from, close < 0 ? text.length : close);
        line += (piece.match(ENDS) || []).length;
        cell += piece;
        if (close < 0) { unclosed = opened; at = text.length; break; }
        if (text[close + 1] !== '"') { at = close + 1; break; }
        cell += '"';
        from = close + 2;
      }
      continue;
    }
    const c = text[at];
    if (c === separator) { row.push(cell); cell = ""; at++; }
    else if (c === "\n" || c === "\r") { at += c === "\r" && text[at + 1] === "\n" ? 2 : 1; line++; endRow(); }
    else {
      // To the end of this cell in one step.
      let next = at + 1;
      while (next < text.length && text[next] !== separator && text[next] !== "\n" && text[next] !== "\r") next++;
      cell += text.slice(at, next);
      at = next;
    }
  }
  if (cell !== "" || row.length || quoted) endRow();
  const [headings = [], ...rest] = rows;
  return { headings, rows: rest, total: Math.max(0, total - 1), columns, unclosed };
}

export const isNumber = (cell) => /^\s*[-+]?(\d[\d,]*\.?\d*|\.\d+)([eE][-+]?\d+)?\s*%?\s*$/.test(cell);

// ------------------------------------------------------------------ the code that reads it

const KEYWORDS = new Set("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" "));
const isName = (word) => /^[\p{L}_][\p{L}\p{N}_]*$/u.test(word) && !KEYWORDS.has(word);

// A name for what is read, from the file's: Week 3 marks.csv gives week_3_marks.
function nameFor(file, fallback) {
  const name = file.replace(/\.[^.]*$/, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "");
  return isName(name) ? name : fallback;
}

// The Python that reads a file, by its path from the notebook, and shows what
// it read: what a student wants next, having looked at the file. null where
// there is no short answer.
//   path: from the folder the code runs in. encoding, separator: as found.
export function codeToRead(file, path, { encoding = "utf-8", separator = "," } = {}) {
  const ending = endingOf(file);
  const quoted = JSON.stringify(path);
  const how = encoding === "utf-8" ? "" : `, encoding="${encoding}"`;
  if (ending === "csv" || ending === "tsv") {
    const sep = separator === "," ? "" : `, sep=${JSON.stringify(separator)}`;
    // pandas passes over the mark at the start of a file by itself.
    const enc = encoding === "utf-8-sig" ? "" : how;
    const name = nameFor(file, "table");
    return `import pandas as pd\n${name} = pd.read_csv(${quoted}${sep}${enc})\n${name}.head()`;
  }
  if (ending === "json" || ending === "geojson") { const name = nameFor(file, "data"); return `import json\n${name} = json.load(open(${quoted}${how}))\n${name}`; }
  if (ending === "txt" || ending === "md" || ending === "log") { const name = nameFor(file, "words"); return `${name} = open(${quoted}${how}).read()\nprint(${name})`; }
  if (["png", "jpg", "jpeg", "gif", "webp", "bmp"].includes(ending)) { const name = nameFor(file, "picture"); return `from PIL import Image\n${name} = Image.open(${quoted})\n${name}`; }
  if (["db", "sqlite", "sqlite3"].includes(ending)) return `import sqlite3\n${nameFor(file, "db")} = sqlite3.connect(${quoted})`;
  if (ending === "npy") return `import numpy as np\n${nameFor(file, "numbers")} = np.load(${quoted})`;
  if (ending === "py") {
    // A module is found by name from the notebook's folder, down but not up.
    const parts = path.replace(/\.py$/i, "").split("/");
    if (!parts.every(isName)) return null;
    const module = parts.pop();
    return parts.length ? `from ${parts.join(".")} import ${module}` : `import ${module}`;
  }
  return null;
}

export function sizeWords(bytes) {
  if (bytes < 1024) return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
