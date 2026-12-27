// Handing work in: what each form of download holds. downloadwindow.js draws the
// window; this makes what goes in it.

import * as work from "./work.js";
import { toIpynb, toPackedIpynb } from "./formats.js";
import { zip } from "./zip.js";
import { inHtml, inCss, inJs, pathIn } from "./addresses.js";
import { filesOnPage, lookup } from "./filesused.js";
import { readByScript } from "./pagefiles.js";
import { siteFiles } from "./webpage.js";

// The folder that holds all of them, and each one's path from just above it,
// so a .zip unpacks to one folder with every relative path still working.
// folder, when given, is held too: a page's own, whose files aren't in the tree.
function laidOut(ids, folder) {
  const chain = (inner) => { const out = []; for (let at = inner, n = 0; at && n < 200; at = work.tree.get(at)?.parent ?? null, n++) out.unshift(at); return out; };
  const chains = [...ids.map((id) => work.tree.get(id)?.parent ?? null), ...(folder === undefined ? [] : [folder])].map(chain);
  let common = [];
  if (chains.length) {
    common = chains[0];
    for (const c of chains.slice(1)) { let k = 0; while (k < common.length && k < c.length && common[k] === c[k]) k++; common = common.slice(0, k); }
  }
  const top = common.length ? common[common.length - 1] : null;
  const name = work.tree.folderName(top);
  return { top, name, pathOf: (id) => `${name}/${work.tree.relativePath(id, top)}` };
}

// The notebook and the files chosen, in one .zip.
export async function notebookZip(nb, files) {
  const ids = [nb.id, ...files.map((f) => f.item.id)];
  const bytes = await work.bytesFor(ids);
  const { pathOf } = laidOut(ids);
  return zip(ids.map((id) => ({ name: pathOf(id), bytes: bytes.get(id) })));
}

// A Web cell's page as separate files, with the files it uses at the paths its
// code uses, so it opens in a browser with no dewcode. Where a path climbs
// (../images/cat.png), the .zip starts from the folder that holds them all and
// the page is in its own folder there: { blob, index }, index the page's path.
// name: what the page is called, for one that is a file (sitepage.js). more: the
// ids of files to go with it, beside those it uses.
export async function pageZip(cell, folder, title, name = null, more = []) {
  const { found, names } = await filesOnPage(work.tree, work.bytesFor, cell, folder);
  // A page that another links back to is in there already.
  const itself = name && work.tree.resolve(name, folder);
  // Each once: a page changed a moment ago can use one of the others by now.
  const ids = [...new Set([...found.map((f) => f.item.id).filter((id) => id !== itself?.id), ...more])];
  const { top } = laidOut(ids, folder);
  const here = folder === top ? "" : `${work.tree.relativePath(folder, top)}/`;
  const files = ids.map((id) => ({ name: work.tree.relativePath(id, top), id }));
  // An address that only dewcode understands, a full /work path or a name with
  // a bare # or %, is written as a browser needs it.
  const plain = (address) => {
    const item = lookup(work.tree, address, folder)?.item;
    if (!item || (!pathIn(address).startsWith("/") && work.tree.resolve(pathIn(address), folder) === item)) return null;
    return work.tree.relativePath(item.id, folder).split("/").map(encodeURIComponent).join("/");
  };
  const page = { source: inHtml(cell.source || "", plain), css: inCss(cell.css || "", plain), js: inJs(cell.js || "", plain) };
  const read = await readByScript(new Map([...names].map(([address, item]) => [plain(address) ?? address, item])));
  const taken = new Set(files.filter((f) => f.name.startsWith(here)).map((f) => f.name.slice(here.length).toLowerCase()));
  const parts = siteFiles({ ...page, ...read }, title, taken, name).map((f) => ({ ...f, name: here + f.name }));
  const bytes = await work.bytesFor(ids);
  return { blob: await zip([...parts, ...files.map((f) => ({ name: f.name, bytes: bytes.get(f.id) }))]), index: parts[0].name };
}

// The notebook with the files chosen packed inside, as one .ipynb.
export async function packedNotebook(nb, files) {
  const bytes = await work.bytesFor(files.map((f) => f.item.id));
  const folder = work.tree.get(nb.id)?.parent ?? null;
  const json = toPackedIpynb(nb, files.map((f) => ({ path: work.tree.relativePath(f.item.id, folder), bytes: bytes.get(f.item.id) })));
  return new Blob([JSON.stringify(json, null, 1)], { type: "application/x-ipynb+json" });
}

export function notebookAlone(nb) {
  return new Blob([JSON.stringify(toIpynb(nb), null, 1)], { type: "application/x-ipynb+json" });
}

// A whole folder, as it stands: each notebook an .ipynb beside its files,
// empty folders kept.
export async function folderZip(folder) {
  const inside = work.tree.inside(folder);
  const bytes = await work.bytesFor(inside.filter((i) => i.kind !== "folder").map((i) => i.id));
  const name = work.tree.folderName(folder);
  const entries = inside.map((i) => (i.kind === "folder"
    ? { name: `${name}/${work.tree.relativePath(i.id, folder)}/`, bytes: new Uint8Array() }
    : { name: `${name}/${work.tree.relativePath(i.id, folder)}`, bytes: bytes.get(i.id) }));
  return zip(entries);
}

export function sizeOf(files) {
  return files.reduce((n, f) => n + (f.item.size || 0), 0);
}
