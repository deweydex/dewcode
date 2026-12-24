// The files in My work that a Web cell's page uses: the ones its code names,
// and no others. They are looked for from the notebook's folder, as Python
// looks for them (work.js), and what a stylesheet names from the
// stylesheet's own folder, as browsers do.
//
// A page drawn here can't reach My work: it is closed off in its frame. So
// each file is written into it as a data: address, which holds the file
// itself. In the HTML and CSS that address stands where the file's name was;
// a file named in JavaScript goes in a list the page looks names up in
// (webpage.js). It is done when the page is drawn or downloaded, not as the
// code is typed.

import * as work from "./work.js";
import { inHtml, inCss, inJs, pathIn } from "./addresses.js";

// How much a page can carry before drawing it takes too long to wait for.
export const PAGE_MOST = 25 * 1024 * 1024;

const TYPES = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon", bmp: "image/bmp",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", vtt: "text/vtt",
  css: "text/css", js: "text/javascript", mjs: "text/javascript", html: "text/html", htm: "text/html",
  json: "application/json", csv: "text/csv", tsv: "text/tab-separated-values", txt: "text/plain", md: "text/markdown", xml: "text/xml", pdf: "application/pdf",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf",
};
const typeOf = (item) => TYPES[item.name.split(".").pop().toLowerCase()] || "application/octet-stream";
// Files that name others, and what reads them.
const readsAs = (item) => ({ "text/css": inCss, "text/javascript": inJs, "text/html": inHtml })[typeOf(item)];

// The file an address names from a folder: { path, item }, item null when
// nothing is there; null for an address on the web. A name with a # or a %
// in it, as a row dragged from the column types it, is found as it is written.
export function lookup(address, folder) {
  const path = pathIn(address);
  if (path === null) return null;
  const item = work.tree.resolve(path, folder) || work.tree.resolve(String(address).trim(), folder);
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
export async function filesOnPage(cell, folder) {
  const found = new Map();
  const missing = new Map();
  const names = new Map();
  const texts = new Map();
  let next = [];

  const visit = (from, part, base, linked) => (address, as, line) => {
    const at = lookup(address, base);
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
    const bytes = await work.bytesFor(now.map((n) => n.item.id));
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

const base64 = (bytes) => new Promise((resolve, reject) => {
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
const halves = (item, body) => { const type = typeOf(item); return [`data:${type}`, `${/^text|json|xml/.test(type) ? ";charset=utf-8" : ""};base64,${body}`]; };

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
  const kept = [...names].filter(([, item]) => !/^(image|audio|video|font)\/|css|javascript/.test(typeOf(item)));
  const bytes = await work.bytesFor(kept.map(([, item]) => item.id));
  return listed(kept, async (item) => halves(item, await base64(bytes.get(item.id))));
}

// The cell with its files inside it, for the page drawn under it, in a tab,
// or in one .html:
//   source, css, js   the cell's three parts, addresses filled in
//   files, names      what its JavaScript names: files is [[start, end]], the
//                     two halves of a data: address, and names is [[address, n]]
//   missing, tooBig   what could not go in
// blank: a file that isn't there is given an address with nothing in it, so
// the browser doesn't ask dewcode's own site for it. still: for a page that
// runs nothing, so its scripts are left as they are.
export async function filledIn(cell, folder, { blank = false, still = false } = {}) {
  const { found, missing, names, texts } = await filesOnPage(cell, folder);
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
  const raw = used.filter((i) => usable.has(i.id) && !fillsIn(i));
  const bytes = await work.bytesFor(raw.map((i) => i.id));
  const packed = new Map(await Promise.all(raw.map(async (i) => [i.id, await base64(bytes.get(i.id))])));

  const made = new Map();
  const inside = new Set();   // being filled in now: two that name each other stop there
  async function halvesOf(item) {
    if (made.has(item.id)) return made.get(item.id);
    let body = packed.get(item.id);
    if (body === undefined) {
      inside.add(item.id);
      body = await base64(new TextEncoder().encode(await fill(readsAs(item), texts.get(item.id), item.parent)));
      inside.delete(item.id);
    }
    made.set(item.id, halves(item, body));
    return made.get(item.id);
  }
  // The text is read twice: for the files it names, then to put them in.
  async function fill(read, text, base) {
    const addresses = new Set();
    read(text, (address, as) => { if (as === "file") addresses.add(address); });
    const ready = new Map();
    for (const address of addresses) {
      const at = lookup(address, base);
      if (!at) continue;
      if (at.item && usable.has(at.item.id) && !inside.has(at.item.id)) {
        const [start, end] = await halvesOf(at.item);
        ready.set(address, `${start}${named(address)}${end}${/#[\s\S]*/.exec(address)?.[0] || ""}`);
      } else if (blank) ready.set(address, `data:text/plain${named(address)},`);
    }
    return read(text, (address, as) => (as === "file" ? ready.get(address) : null));
  }

  const given = await listed(still ? [] : [...names].filter(([, item]) => usable.has(item.id)), halvesOf);
  return {
    ...given, missing, tooBig, js: cell.js || "",
    source: await fill(inHtml, cell.source || "", folder), css: await fill(inCss, cell.css || "", folder),
  };
}

// The cell's three parts for a page kept in a new folder inside this one: each
// address that finds a file has a ../ put before it, so it finds it still.
// Nothing else is changed.
export function oneFolderIn(cell, folder) {
  const further = (address) => {
    const path = pathIn(address);
    const item = lookup(address, folder)?.item;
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
