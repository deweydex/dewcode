// A folder on the computer, and My work, both only in memory: what app/disk.js
// asks of each, so that keeping the two the same can be tested in Node.

import { fromIpynb } from "../../app/formats.js";
import { Tree } from "../../app/tree.js";

const no = (name) => new DOMException(name, name);
const encode = (text) => new TextEncoder().encode(text);
const decode = (bytes) => new TextDecoder().decode(bytes);
export const ipynb = (source, more = {}) => JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: more.name ? { dewcode: { name: more.name } } : {},
  cells: [...(more.cells || []), { cell_type: "code", execution_count: null, metadata: {}, outputs: [], source }] });
// What a file says: a notebook's code, and any other file's words.
const wordsOf = (path, bytes) => { try { return path.endsWith(".ipynb") ? fromIpynb(decode(bytes)).notebook.cells.map((c) => c.source).join("|") : decode(bytes); } catch { return decode(bytes); } };

// The browser's handles on it, and what another program does: write, move and
// remove, and hold(path), to have a file open so that it can be read and not
// changed, until letGo(path).
export function fakeFolder() {
  let clock = 1000;
  let next = null;       // { doing, then }: see meanwhile
  const root = { kids: new Map() };
  const at = (path, make = false) => path.split("/").filter(Boolean).reduce((dir, name) => {
    if (make && !dir.kids.has(name)) dir.kids.set(name, { kids: new Map() });
    return dir?.kids?.get(name);
  }, root);
  const cut = (path) => [path.slice(0, Math.max(0, path.lastIndexOf("/"))), path.slice(path.lastIndexOf("/") + 1)];
  const now = async (doing) => { if (next?.doing === doing) { const { then } = next; next = null; await then(); } };
  const change = (node) => { if (node.open) throw no("NoModificationAllowedError"); };

  const child = (node, name, isDir, create) => {
    let kid = node.kids.get(name);
    if (!kid && !create) throw no("NotFoundError");
    if (!kid) node.kids.set(name, kid = isDir ? { kids: new Map() } : { bytes: new Uint8Array(), mtime: ++clock });
    if (!!kid.kids !== isDir) throw no("TypeMismatchError");
    return kid;
  };
  const dirHandle = (node) => ({
    kind: "directory", node,
    getDirectoryHandle: async (name, { create = false } = {}) => dirHandle(child(node, name, true, create)),
    getFileHandle: async (name, { create = false } = {}) => fileHandle(child(node, name, false, create), node, name),
    async *entries() { for (const [name, kid] of [...node.kids]) yield [name, kid.kids ? dirHandle(kid) : fileHandle(kid, node, name)]; },
    async removeEntry(name) {
      const kid = node.kids.get(name);
      if (!kid) throw no("NotFoundError");
      change(kid);
      if (kid.kids?.size) throw no("InvalidModificationError");
      node.kids.delete(name);
    },
  });
  const fileHandle = (node, dir, name) => ({
    kind: "file",
    async getFile() {
      if (dir.kids.get(name) !== node) throw no("NotFoundError");
      const { bytes, mtime } = node;
      return { lastModified: mtime, size: bytes.length, arrayBuffer: async () => { await now("read"); return bytes.slice().buffer; } };
    },
    async createWritable() {
      change(node);
      let to;
      return { write: async (bytes) => { await now("write"); to = new Uint8Array(bytes); }, abort: async () => {}, close: async () => { node.bytes = to; node.mtime = ++clock; } };
    },
    async move(toDir, toName) {
      if (folder.cantMove) throw no("NotSupportedError");
      await now("move");
      change(node);
      if (dir.kids.get(name) !== node) throw no("NotFoundError");
      dir.kids.delete(name);
      [dir, name] = [toDir.node, toName];
      dir.kids.set(name, node);
    },
  });

  const folder = {
    handle: dirHandle(root),
    cantMove: false,     // true where a file can only be copied
    makeDir(path) { at(path, true); },
    write(path, words) {
      const [dir, name] = cut(path);
      const { kids } = at(dir, true);
      kids.set(name, Object.assign(kids.get(name) || {}, { bytes: encode(words), mtime: ++clock }));
    },
    remove(path) { const [dir, name] = cut(path); at(dir).kids.delete(name); },
    move(from, to) { const node = at(from); this.remove(from); const [dir, name] = cut(to); at(dir, true).kids.set(name, node); },
    hold(path) { at(path).open = true; },
    letGo(path) { at(path).open = false; },
    // Once, just as dewcode does something ("read", "write" or "move").
    meanwhile(doing, then) { next = { doing, then }; },
    read: (path) => decode(at(path).bytes),
    // Everything in it: { path: its words }, a folder's path ending in a /.
    holds() {
      const out = {};
      const walk = (node, path) => { for (const [name, kid] of node.kids) { if (kid.kids) { out[`${path}${name}/`] = ""; walk(kid, `${path}${name}/`); } else out[path + name] = wordsOf(name, kid.bytes); } };
      walk(root, "");
      return out;
    },
  };
  return folder;
}

// store and work are what app/disk.js is handed, as app/store.js and app/work.js.
export function fakeWork() {
  const contents = new Map();
  const records = new Map();
  const work = {
    tree: new Tree(),
    ready: async () => {},
    async run(plan) {
      const made = typeof plan === "function" ? plan() : plan;
      work.tree = work.tree.after(made);
      for (const { id, body } of made.contents || []) contents.set(id, structuredClone(body));
      return made;
    },
  };
  const store = {
    allItems: async () => structuredClone([...work.tree.items.values()]),
    getContent: async (id) => structuredClone(contents.get(id)),
    diskRecords: async () => structuredClone([...records.values()]),
    async writeDisk({ put = [], drop = [] }) { for (const id of drop) records.delete(id); for (const r of put) records.set(r.id, structuredClone(r)); },
  };
  const id = (path) => work.tree.resolve(`/work/${path}`)?.id;
  const pathOf = (item) => work.tree.pathOf(item.id).slice("/work/".length) + (item.kind === "folder" ? "/" : "");
  const wordsIn = (item) => (item.kind === "folder" ? "" : item.kind === "file" ? decode(contents.get(item.id)) : contents.get(item.id).cells.map((c) => c.source).join("|"));
  return {
    store, work, id,
    // What the student does. A folder on the way to a path is there already.
    add(path, words) {
      const [dir, name] = path.endsWith("/") ? [path.slice(0, -1), null] : [path, words];
      const cut = dir.lastIndexOf("/");
      const folder = cut < 0 ? null : id(dir.slice(0, cut));
      const title = dir.slice(cut + 1);
      if (name === null) return work.run(work.tree.planNewFolder(folder, title));
      return work.run(title.endsWith(".ipynb") ? work.tree.planNewNotebook({ parent: folder, name: title.slice(0, -6), cells: [{ id: "a", kind: "python", source: words }] }) : work.tree.planNewFile(folder, title, encode(words)));
    },
    edit(path, words) {
      const item = work.tree.get(id(path));
      const body = item.kind === "file" ? encode(words) : { cells: [{ id: "a", kind: "python", source: words }], format: 1 };
      return work.run({ patches: [{ id: item.id, updated: Math.max(Date.now(), item.updated + 1) }], contents: [{ id: item.id, body }] });
    },
    rename(path, name) { return work.run(work.tree.planRename(id(path), name)); },
    move(path, folder) { return work.run(work.tree.planMove(id(path), folder ? id(folder) : null)); },
    remove(path) { return work.run(work.tree.planDelete(id(path))); },
    holds: () => Object.fromEntries(work.tree.inside(null).map((item) => [pathOf(item), wordsIn(item)])),
    recentlyDeleted: () => work.tree.recentlyDeleted().map(({ item, count }) => [item.name, count]),
    // Everything it has anywhere, Recently deleted too.
    allWords: () => [...work.tree.items.values()].filter((item) => contents.has(item.id)).map(wordsIn),
  };
}
