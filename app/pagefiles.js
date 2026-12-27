// A Web cell's page with the files it uses (filesused.js) inside it.
//
// A page drawn here can't reach My work: it is closed off in its frame, since
// a page that could ask would let a notebook from someone else try any name.
// So each file its code names, and no other, is written into the page as a
// data: address, which holds the file itself. In the HTML and CSS that address stands where the file's name was;
// a file named in JavaScript goes in a list the page looks names up in
// (webpage.js). It is done when the page is drawn or downloaded, not as the
// code is typed.

import * as work from "./work.js";
import { inHtml, inCss, inJs, pathIn } from "./addresses.js";
import { filesOnPage, lookup, readsAs } from "./filesused.js";
import { typeOf } from "./files.js";
import { readCode } from "./pagecode.js";
import { inScript, inStyle } from "./webpage.js";

// How much a page can carry before drawing it takes too long to wait for.
export const PAGE_MOST = 25 * 1024 * 1024;

export const base64 = (bytes) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(new Blob([bytes]));
});

// The address as it was written goes along in the data: address, as its name,
// so the page can still be told img.src is cat.png, and an error in a script
// can say which.
const named = (address) => `;name=${encodeURIComponent(address).replace(/'/g, "%27")}`;

// The two halves of a file's data: address, its name going between them.
const halves = (item, body) => { const type = typeOf(item.name); return [`data:${type}`, `${/^text|json|xml/.test(type) ? ";charset=utf-8" : ""};base64,${body}`]; };

// What JavaScript names, as the page is given it: files, the halves of each,
// and names, [[address, which of files]], each address as written and tidied.
async function listed(names, halvesOf) {
  const files = [];
  const list = [];
  const at = new Map();
  for (const [address, item] of names) {
    if (!at.has(item.id)) { at.set(item.id, files.length); files.push(await halvesOf(item)); }
    for (const key of new Set([address, pathIn(address)])) list.push([key, at.get(item.id)]);
  }
  return { files, names: list };
}

// The files JavaScript names that a page opened from a folder can't read for
// itself: those it would read with fetch(), not pictures, sounds, fonts,
// stylesheets or scripts, which the browser loads (siteFiles in webpage.js).
export async function readByScript(names) {
  const kept = [...names].filter(([, item]) => !/^(image|audio|video|font)\/|css|javascript/.test(typeOf(item.name)));
  const bytes = await work.bytesFor(kept.map(([, item]) => item.id));
  return listed(kept, async (item) => halves(item, await base64(bytes.get(item.id))));
}

// What files hold, in base64, by id.
async function packed(items) {
  const bytes = await work.bytesFor(items.map((item) => item.id));
  return new Map(await Promise.all(items.map(async ({ id }) => [id, await base64(bytes.get(id))])));
}

// The cell with its files inside it, for the page drawn under it, in a tab,
// or in one .html:
//   source, css, js   the cell's three parts, addresses filled in
//   files, names      what its JavaScript names: files is [[start, end]], the
//                     two halves of a data: address, and names is [[address, n]]
//   missing, tooBig   what could not go in
//   given             each address in the HTML, and what went in its place
// bytesFor(ids) and pack(items) give what files hold, pack in base64, by id: a
// page that is drawn as its files are typed has them at hand (sitecanvas.js).
// blank: a file that isn't there is given an address with nothing in it, so
// the browser doesn't ask dewcode's own site for it. still: for a page that
// runs nothing, so its scripts are left as they are.
export async function filledIn(cell, folder, { blank = false, still = false, bytesFor = work.bytesFor, pack = packed } = {}) {
  const { found, missing, names, texts } = await filesOnPage(work.tree, bytesFor, cell, folder);
  const used = found.filter((f) => f.how === "used" && !(still && readsAs(f.item) === inJs)).map((f) => f.item);
  const usable = new Set();
  const tooBig = [];
  let total = 0;
  for (const item of used) {
    if (total + (item.size || 0) > PAGE_MOST) { tooBig.push(item); continue; }
    total += item.size || 0;
    usable.add(item.id);
  }
  // Stylesheets and pages are packed once their own addresses are filled in.
  const fillsIn = (item) => readsAs(item) === inCss || readsAs(item) === inHtml;
  const raw = await pack(used.filter((i) => usable.has(i.id) && !fillsIn(i)));

  const made = new Map();
  const inside = new Set();   // being filled in now: two that name each other stop there
  async function halvesOf(item) {
    if (made.has(item.id)) return made.get(item.id);
    let body = raw.get(item.id);
    if (body === undefined) {
      inside.add(item.id);
      body = await base64(new TextEncoder().encode(await fill(readsAs(item), texts.get(item.id), item.parent)));
      inside.delete(item.id);
    }
    made.set(item.id, halves(item, body));
    return made.get(item.id);
  }
  // The text is read twice: for the files it names, then to put them in.
  async function fill(read, text, base, ready = new Map()) {
    const addresses = new Set();
    read(text, (address, as) => { if (as === "file") addresses.add(address); });
    for (const address of addresses) {
      const at = lookup(work.tree, address, base);
      if (!at) continue;
      if (at.item && usable.has(at.item.id) && !inside.has(at.item.id)) {
        const [start, end] = await halvesOf(at.item);
        ready.set(address, `${start}${named(address)}${end}${/#[\s\S]*/.exec(address)?.[0] || ""}`);
      } else if (blank) ready.set(address, `data:text/plain${named(address)},`);
    }
    return read(text, (address, as) => (as === "file" ? ready.get(address) : null));
  }

  const forScript = await listed(still ? [] : [...names].filter(([, item]) => usable.has(item.id)), halvesOf);
  const given = new Map();
  return {
    ...forScript, missing, tooBig, given, js: cell.js || "",
    source: await fill(inHtml, cell.source || "", folder, given), css: await fill(inCss, cell.css || "", folder),
  };
}

// A page that is a file, as one file: filled in, for onePage in webpage.js.
// Its stylesheets and scripts are written inside it, to be read and changed
// there, and what else it uses goes in as data: addresses. textOf(id) gives a
// file's text.
export async function asOneFile(html, folder, textOf) {
  const { things } = readCode("html", html);
  let source = html;
  let late = "";   // scripts that wait for the whole page
  for (const { tag, attributes, from, to } of [...things].reverse()) {
    const address = tag === "script" ? attributes.src : tag === "link" && /\bstylesheet\b/i.test(attributes.rel || "") ? attributes.href : null;
    const item = address && lookup(work.tree, address, folder)?.item;
    // A module keeps its address, since what it imports is found from there.
    if (!item || attributes.type === "module") continue;
    const text = tag === "link" ? inCss(await textOf(item.id), addressesFrom(item.parent, folder)) : await textOf(item.id);
    const before = /[ \t]*$/.exec(source.slice(0, from))[0];
    const lines = text.trimEnd().split("\n").map((line) => (line && `${before}  ${line}`)).join("\n");
    const kept = Object.entries(attributes).filter(([name]) => !["rel", "href", "src", "defer", "async", "integrity", "crossorigin"].includes(name)).map(([name, value]) => ` ${name}="${value}"`).join("");
    const inside = tag === "link" ? `<style${kept}>\n${inStyle(lines)}\n${before}</style>` : `<script${kept}>\n${inScript(lines)}\n${before}</script>`;
    const waits = tag === "script" && ("defer" in attributes || "async" in attributes);
    if (waits) late = `${before}${inside}\n${late}`;
    source = source.slice(0, waits ? from - before.length : from) + (waits ? "" : inside) + source.slice(waits ? to + (source[to] === "\n" ? 1 : 0) : to);
  }
  if (late) source = /<\/body>/i.test(source) ? source.replace(/[ \t]*<\/body>(?![\s\S]*<\/body>)/i, (end) => late + end) : `${source}\n${late}`;
  return filledIn({ source }, folder);
}

// An address in a file in one folder, as a page in another would write it.
const addressesFrom = (from, to) => (address) => {
  const item = from === to ? null : lookup(work.tree, address, from)?.item;
  return item ? work.tree.relativePath(item.id, to).split("/").map(encodeURIComponent).join("/") : null;
};

// The cell's three parts for a page kept in a new folder inside this one: each
// address that finds a file has a ../ put before it, so it finds it still.
// Nothing else is changed, and the files stay where they are: one picture, and
// not two that drift apart.
export function oneFolderIn(cell, folder) {
  const further = (address) => {
    const path = pathIn(address);
    const item = lookup(work.tree, address, folder)?.item;
    if (!item) return null;
    const rest = work.tree.resolve(path, folder) === item ? /[?#][\s\S]*$/.exec(address)?.[0] || "" : "";
    return `../${work.tree.relativePath(item.id, folder).replace(/[%?#]/g, encodeURIComponent)}${rest}`;
  };
  return { source: inHtml(cell.source || "", further), css: inCss(cell.css || "", further), js: inJs(cell.js || "", further) };
}

// Every Web cell's page as the .html copy of the notebook shows it, by cell id.
export async function stillPages(cells, folder) {
  const out = new Map();
  for (const cell of cells) if (cell.kind === "web" && !cell.hideOutput) out.set(cell.id, await filledIn(cell, folder, { still: true }));
  return out;
}
