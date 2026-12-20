// Handing work in: which files a notebook's code uses, what each form of
// download holds, and the name the file goes by in a teacher's pile.
// download.js draws the window; this works out what goes in it.

import * as work from "./work.js";
import { toIpynb, toPackedIpynb } from "./formats.js";
import { zip } from "./zip.js";

// A line that writes what it names, rather than reading it.
const WRITES = /\.(to_csv|to_excel|to_json|to_parquet|to_html|savefig|write_text|write_bytes)\s*\(|\bopen\s*\([^)]*,\s*(mode\s*=\s*)?["'][wax]b?\+?["']|\.open\s*\(\s*(mode\s*=\s*)?["'][wax]/;
const LOOKS_LIKE_A_FILE = /^[^:<>|*?\n]{1,120}\.[A-Za-z0-9]{1,6}$/;

// The files a notebook's code names, in the order it first names them:
// [{ item, path, how: "read" | "imported" | "written", cell }], cell counted
// from 1. missing: what looks like a file in a string but is not there,
// [{ path, cell }]. folder: where the notebook is, which its code runs in.
export function filesUsed(cells, folder) {
  const used = new Map();
  const missing = new Map();
  cells.forEach((cell, i) => {
    if (cell.kind !== "python") return;
    const n = i + 1;
    for (const line of cell.source.split("\n")) {
      const imports = line.match(/^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w., ]+))/);
      if (imports) {
        for (const name of (imports[1] || imports[2]).split(",")) {
          const top = name.trim().split(/\s+/)[0]?.split(".")[0];
          const item = top && work.resolve(`${top}.py`, folder);
          if (item?.kind === "file" && !used.has(item.id)) used.set(item.id, { item, path: `${top}.py`, how: "imported", cell: n });
        }
        continue;
      }
      for (const m of line.matchAll(/(["'])((?:\\.|(?!\1)[^\\])+)\1/g)) {
        const literal = m[2];
        if (literal.length > 200) continue;
        const item = work.resolve(literal, folder);
        if (item?.kind === "file") {
          if (!used.has(item.id)) used.set(item.id, { item, path: literal, how: WRITES.test(line) ? "written" : "read", cell: n });
        } else if (!item && LOOKS_LIKE_A_FILE.test(literal) && !literal.includes("://") && !WRITES.test(line) && !missing.has(literal)) {
          missing.set(literal, { path: literal, cell: n });
        }
      }
    }
  });
  return { used: [...used.values()], missing: [...missing.values()] };
}

// The folder that holds all of them, and each one's path from just above it,
// so a .zip unpacks to one folder with every relative path still working.
function laidOut(ids) {
  const chain = (id) => { const out = []; for (let at = work.get(id)?.parent ?? null, n = 0; at && n < 200; at = work.get(at)?.parent ?? null, n++) out.unshift(at); return out; };
  const chains = ids.map(chain);
  let common = [];
  if (chains.length) {
    common = chains[0];
    for (const c of chains.slice(1)) { let k = 0; while (k < common.length && k < c.length && common[k] === c[k]) k++; common = common.slice(0, k); }
  }
  const top = common.length ? common[common.length - 1] : null;
  const name = work.folderName(top);
  return { top, name, pathOf: (id) => `${name}/${work.relativePath(id, top)}` };
}

// The notebook and the files chosen, in one .zip.
export async function notebookZip(nb, files) {
  const ids = [nb.id, ...files.map((f) => f.item.id)];
  const bytes = await work.bytesFor(ids, nb);
  const { pathOf } = laidOut(ids);
  return zip(ids.map((id) => ({ name: pathOf(id), bytes: bytes.get(id) })));
}

// The notebook with the files chosen packed inside, as one .ipynb.
export async function packedNotebook(nb, files) {
  const bytes = await work.bytesFor(files.map((f) => f.item.id));
  const folder = work.get(nb.id)?.parent ?? null;
  const json = toPackedIpynb(nb, files.map((f) => ({ path: work.relativePath(f.item.id, folder), bytes: bytes.get(f.item.id) })));
  return new Blob([JSON.stringify(json, null, 1)], { type: "application/x-ipynb+json" });
}

export function notebookAlone(nb) {
  return new Blob([JSON.stringify(toIpynb(nb), null, 1)], { type: "application/x-ipynb+json" });
}

// A whole folder, as it stands: each notebook an .ipynb beside its files,
// empty folders kept.
export async function folderZip(folder, nb) {
  const inside = work.liveInside(folder);
  const bytes = await work.bytesFor(inside.filter((i) => i.kind !== "folder").map((i) => i.id), nb);
  const name = work.folderName(folder);
  const entries = inside.map((i) => (i.kind === "folder"
    ? { name: `${name}/${work.relativePath(i.id, folder)}/`, bytes: new Uint8Array() }
    : { name: `${name}/${work.relativePath(i.id, folder)}`, bytes: bytes.get(i.id) }));
  return zip(entries);
}

export function sizeOf(files) {
  return files.reduce((n, f) => n + (f.item.size || 0), 0);
}

// A name for a teacher's pile: Sam Okafor - Week 3 - Lab.zip, not thirty
// copies of untitled.ipynb. Characters no computer allows in a file name
// become hyphens.
export function handInName(parts, ending) {
  const clean = (text) => String(text || "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/\s+/g, " ").trim();
  const name = parts.map(clean).filter(Boolean).join(" - ") || "notebook";
  return `${name}${ending}`;
}
