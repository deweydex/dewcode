// Which files a notebook's code uses: the ones its Python names between quotes
// or imports, and the ones a Web cell's page names. A download holds these
// files, a page is drawn with them, and moving one of them is warned about.
//
// Paths are looked for from the notebook's folder, where its code runs, and
// what a stylesheet names from the stylesheet's own folder, as browsers do.
// A name that code puts together as it runs can't be found by reading it.
//
// tree is My work (app/tree.js), and bytesFor(ids) gives what files hold.

import { python } from "../vendor/editor.js";
import { inHtml, inCss, inJs, pathIn } from "./addresses.js";
import { fileNameOf, isLive } from "./tree.js";
import { readWords, typeOf, writeWords } from "./files.js";

// ------------------------------------------------------------------ Python

const WRITERS = new Set(["to_csv", "to_excel", "to_json", "to_parquet", "to_html", "savefig", "write_text", "write_bytes"]);
const LOOKS_LIKE_A_FILE = /^[^:<>|*?\n]{1,120}\.[A-Za-z0-9]{1,6}$/;

// What Python code names: [{ path, how }], how being "imported", "written" or
// "read". Most of what is between quotes is no path at all; that is for the
// caller to find out. import helper names helper.py, or a folder called helper.
function namedInPython(source) {
  const out = [];
  const text = (node) => source.slice(node.from, node.to);
  // Whether a string is given to something that writes: open(it, "w"), Path(it).write_text().
  const written = (string) => {
    for (let call = string.parent; call && !/Statement|Script/.test(call.name); call = call.parent) {
      if (call.name !== "CallExpression") continue;
      const name = text(call.firstChild).split(".").at(-1).trim();
      if (WRITERS.has(name)) return true;
      if (name === "open" && call.lastChild.getChildren("String").some((s) => s.from !== string.from && /^["'][wax]b?\+?["']$/.test(text(s)))) return true;
    }
    return false;
  };
  python().language.parser.parse(source).iterate({ enter({ name, node }) {
    if (name === "ImportStatement") {
      for (let at = node.firstChild; at; at = at.nextSibling) {
        if (at.name !== "VariableName" || !["from", "import", ","].includes(at.prevSibling.name)) continue;
        for (const path of [`${text(at)}.py`, text(at)]) out.push({ path, how: "imported" });
        if (node.firstChild.name === "from") break;
      }
    } else if (name === "String" || (name === "FormatString" && !node.getChild("FormatReplacement"))) {
      const [, , path] = text(node).match(/^\w*("""|'''|"|')([^]*)\1$/) || [];
      if (path && path.length < 200) out.push({ path, how: written(node) ? "written" : "read" });
    }
  } });
  return out;
}

// ------------------------------------------------------------------ a page

// Files that name others, and what reads them.
export const readsAs = (item) => ({ "text/css": inCss, "text/javascript": inJs, "text/html": inHtml })[typeOf(item.name)];

// The file an address names from a folder: { path, item }, item null when
// nothing is there; null for an address on the web. A name with a # or a %
// in it, as a row dragged from the column types it, is found as it is written.
export function lookup(tree, address, folder) {
  const path = pathIn(address);
  if (path === null) return null;
  const item = tree.resolve(path, folder) || tree.resolve(String(address).trim(), folder);
  return { path, item: item?.kind === "file" ? item : null };
}

// What a Web cell's page uses, reading the stylesheets, scripts and pages it
// names for what they name in turn.
//   found    [{ item, how: "used" | "linked" }]: linked is only gone to, by
//            pressing a link, so it goes in a download but not in the page
//   missing  [{ path, folder, from, part, line }]: named by the page and not
//            there. folder is where it was looked for, from the file that
//            names it (null for the cell), part and line where it is named.
//   names    address -> item, for what JavaScript names
//   texts    item's id -> its text, for the files read
export async function filesOnPage(tree, bytesFor, cell, folder) {
  const found = new Map();
  const missing = new Map();
  const names = new Map();
  const texts = new Map();
  let next = [];

  const visit = (from, part, base, linked) => (address, as, line) => {
    const at = lookup(tree, address, base);
    if (!at) return;
    if (!at.item) {
      // A string in JavaScript may be anything; a page that asks for a file
      // by one that isn't there says so when it asks.
      const key = `${from?.id || ""} ${at.path}`;
      if (as === "file" && !linked && !missing.has(key)) missing.set(key, { path: at.path, folder: base, from, part, line });
      return;
    }
    if (as === "name" && !linked) names.set(address, at.item);
    const how = linked || as === "link" ? "linked" : "used";
    const before = found.get(at.item.id);
    if (before && (before.how === "used" || how === "linked")) return;
    found.set(at.item.id, { item: at.item, how });
    if (readsAs(at.item)) next.push({ item: at.item, linked: how === "linked" });
  };

  inHtml(cell.source || "", visit(null, "HTML", folder, false));
  inCss(cell.css || "", visit(null, "CSS", folder, false));
  inJs(cell.js || "", visit(null, "JavaScript", folder, false));
  while (next.length) {
    const now = next;
    next = [];
    const bytes = await bytesFor(now.map((n) => n.item.id));
    for (const { item, linked } of now) {
      const text = new TextDecoder().decode(bytes.get(item.id));
      texts.set(item.id, text);
      const read = readsAs(item);
      // A script's names are looked for from the page it runs in.
      read(text, visit(item, item.name, read === inJs ? folder : item.parent, linked));
    }
  }
  return { found: [...found.values()], missing: [...missing.values()], names, texts };
}

// ------------------------------------------------------------------ a whole notebook

// The files a notebook's code names, in the order it first names them:
// [{ item, path, how, cell }], cell counted from 1; how is as above, or for a
// page "used" or "linked". missing: what looks like a file and is not there,
// [{ path, cell }]. An imported module is read for what it names in turn, and
// a folder imported as a package is used whole.
export async function filesUsed(tree, bytesFor, cells, folder) {
  const used = new Map();
  const missing = new Map();
  let modules = [];
  const use = (item, path, how, cell) => {
    if (used.has(item.id)) return;
    used.set(item.id, { item, path, how, cell });
    if (how === "imported" && /\.py$/i.test(item.name)) modules.push({ item, cell });
  };
  const miss = (path, cell) => { if (!missing.has(path)) missing.set(path, { path, cell }); };
  const inPython = (source, cell, notThere = () => {}) => {
    for (const { path, how } of namedInPython(source)) {
      const item = tree.resolve(path, folder);
      if (item?.kind === "file") use(item, path, how, cell);
      else if (item && how === "imported") for (const it of tree.inside(item.id)) if (it.kind === "file") use(it, tree.relativePath(it.id, folder), how, cell);
      if (!item && how === "read" && LOOKS_LIKE_A_FILE.test(path) && !path.includes("://")) notThere(path, cell);
    }
  };
  for (const [i, cell] of cells.entries()) {
    if (cell.kind === "web") {
      const page = await filesOnPage(tree, bytesFor, cell, folder);
      for (const { item, how } of page.found) use(item, tree.relativePath(item.id, folder), how, i + 1);
      for (const { path } of page.missing) miss(path, i + 1);
    }
    if (cell.kind !== "python") continue;
    inPython(cell.source, i + 1, miss);
    while (modules.length) {
      const now = modules;
      modules = [];
      const bytes = await bytesFor(now.map(({ item }) => item.id));
      for (const { item, cell: n } of now) inPython(new TextDecoder().decode(bytes.get(item.id)), n);
    }
  }
  return { used: [...used.values()], missing: [...missing.values()] };
}

// ------------------------------------------------------------------ a change

// Every path the parts of a Web cell name, links included.
function namedOnPage(cell) {
  const out = [];
  const visit = (address) => { const path = pathIn(address); if (path) out.push({ path }); };
  inHtml(cell.source || "", visit);
  inCss(cell.css || "", visit);
  inJs(cell.js || "", visit);
  return out;
}

// What stops being found when My work goes from one tree to the next:
// [{ notebook, path, name }], each a path in a notebook's code and the name of
// what it found. cellsOf(id) gives a notebook's cells.
export function brokenBy(before, next, cellsOf) {
  const out = [];
  for (const notebook of next.notebooks().filter((n) => isLive(before.get(n.id)))) {
    const paths = new Set(cellsOf(notebook.id).flatMap((cell) => (cell.kind === "web" ? namedOnPage(cell) : cell.kind === "python" ? namedInPython(cell.source) : [])).map(({ path }) => path));
    for (const path of paths) {
      const target = before.resolve(path, before.get(notebook.id).parent);
      if (!target || target.id === notebook.id) continue;
      if (next.resolve(path, notebook.parent)?.id !== target.id) out.push({ notebook: notebook.name, path, name: fileNameOf(target) });
    }
  }
  return out;
}

// The files of websites that name others by paths which that change would leave
// leading somewhere else, with those paths put right: [{ id, bytes }]. A file
// that can't be written back as it was, and one that is too long to be read
// through, stay as they are.
const FOLLOW_MOST = 2 * 1024 * 1024;
export async function followed(before, next, bytesFor) {
  const files = before.inside(null).filter((item) => item.kind === "file" && readsAs(item) && isLive(next.get(item.id)) && (item.size || 0) <= FOLLOW_MOST);
  const bytes = await bytesFor(files.map(({ id }) => id));
  // A script's names are looked for from the page it runs in.
  const runsIn = new Map();
  for (const page of files.filter((item) => readsAs(item) === inHtml)) {
    const { found } = await filesOnPage(before, bytesFor, { source: new TextDecoder().decode(bytes.get(page.id)) }, page.parent);
    for (const { item, how } of found) if (how === "used" && !runsIn.has(item.id)) runsIn.set(item.id, page.id);
  }
  const out = [];
  for (const { id, name } of files) {
    const words = readWords(bytes.get(id));
    if (!words?.safe) continue;
    const read = readsAs({ name });
    const base = read === inJs ? runsIn.get(id) ?? id : id;
    const [from, to] = [before.get(base).parent, next.get(base)?.parent ?? null];
    const text = read(words.text, (address, as) => {
      const target = lookup(before, address, from)?.item;
      if (!target || !isLive(next.get(target.id)) || lookup(next, address, to)?.item?.id === target.id) return null;
      const path = pathIn(address)?.startsWith("/") ? next.pathOf(target.id) : next.relativePath(target.id, to);
      if (as === "name" && /["'`\\]/.test(path)) return null;   // it would end the string it stands in
      return path.replace(/[%?#]/g, encodeURIComponent) + (/[?#][^]*$/.exec(address)?.[0] ?? "");
    });
    if (text !== words.text) out.push({ id, bytes: writeWords(text, words.encoding) });
  }
  return out;
}
