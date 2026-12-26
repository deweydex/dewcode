// What Find finds (app/find.js draws it). What is typed is looked for in the
// student's notebooks, folders and files, each with its folder written as a
// path; the headings and lines of their notebooks; the examples; settings; the
// Reference's topics; the Tour's sections; Recently deleted; every action, from
// the list in actions.js; and answers to the few questions that are not a
// control ("how do I save?").
//
// A slash makes it a path: week 2/ lists what is in Week 2, and ../ climbs from
// the open notebook's folder, so the box is a place to practise paths with the
// tree answering.
//
//   const { gather, find } = finder({ here, current, examples });
//   await gather();
//   find("week 2/");
//
// here()      the folder of what is on show, or null for My work
// current()   the open notebook's page, if any
// examples    as examples/index.json lists them

import { ago, count, sizeWords } from "./words.js";
import { ROOT, fileNameOf, isLive } from "./tree.js";
import * as work from "./work.js";
import { headingsIn } from "./markdown.js";
import { getContents } from "./store.js";
import { canUseFolder, whereKept } from "./folder.js";
import { REFERENCES, loadReference } from "./reference.js";
import { fromIpynb } from "./formats.js";
import { settingsPanel } from "./settingspanel.js";
import { available, wordOf } from "./actions.js";

// A handful of written answers, to the questions students ask in words a
// control doesn't use. Each may lead somewhere.
const onFile = () => available().some((a) => a.id === "file-download");
const ANSWERS = [
  { words: "save saving saved export download submit handin pdf print", text: () => `Your work saves itself ${whereKept()} as you go. To keep a file of it, or send it, use ${onFile() ? "Download, in the file's ⋯ menu" : "Download or share"}.`,
    go: () => (onFile() ? "file-download" : "download") },
  { words: "account accounts login signin logon cloud computer laptop sync onedrive",
    text: () => (canUseFolder() ? "dewcode has no accounts. To have your work on another computer, keep it in a folder in OneDrive, or another place that saves your files, and choose that folder in dewcode there."
      : `dewcode has no accounts: your work stays ${whereKept()}. To carry it to another computer, use Download all.`),
    go: () => (canUseFolder() ? "keep-folder" : "download-all") },
  { words: "open opening import importing handout zip unzip extract moodle teams", text: "Add files… brings in a notebook, a .zip or any other file from your computer, and so does dropping it on the page. One notebook on its own opens.", go: "add-files" },
  { words: "undo undelete trash bin deleted restore recover lost", text: "What you delete waits in Recently deleted, at the bottom of the column, for 30 days, and can be put back.", go: "trash", act: "Show Recently deleted" },
  { words: "path paths filenotfounderror notfound", text: "Code runs in its notebook's folder, which the line above the title shows. Right-click a file in the column for Copy path.", go: null },
];

const fold = (text) => text.toLocaleLowerCase();

// How well some text answers the words typed: every word must be in it. A
// match at the start beats one at a word's start, which beats one inside.
function score(text, words, whole) {
  const t = fold(text);
  let total = 0;
  for (const w of words) {
    const at = t.indexOf(w);
    if (at < 0) return 0;
    total += at === 0 ? 30 : /[\s/._-]/.test(t[at - 1]) ? 20 : 8;
  }
  if (t === whole) total += 60;
  else if (t.startsWith(whole)) total += 25;
  else if (words.length > 1 && t.includes(whole)) total += 15;   // the words together, as typed
  return total - Math.min(t.length, 80) / 20;
}

// A path as typed, read without regard to capitals: the folder it reaches,
// null for My work, or undefined.
function folderAtLoosely(literal, from) {
  if (/^\/work(\/|$)/i.test(literal)) return walk(null, literal.slice(5));
  if (literal.startsWith("/")) return undefined;
  if (/^\.\.?(\/|$)/.test(literal)) return walk(from, literal);
  // A name first: the folders called that, anywhere, nearest first.
  const [first, ...more] = literal.split("/");
  for (const folder of work.tree.named(first).filter((i) => i.kind === "folder")) {
    const found = walk(folder.id, more.join("/"));
    if (found !== undefined) return found;
  }
  return undefined;
}

// From a folder (null for My work), down and up the parts of a path.
function walk(at, rest) {
  for (const part of rest.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") { if (at === null) return undefined; at = work.tree.get(at)?.parent ?? null; continue; }
    const next = work.tree.childrenOf(at).find((i) => i.kind === "folder" && fold(i.name) === fold(part));
    if (!next) return undefined;
    at = next.id;
  }
  return at;
}

const where = (folder) => (folder ? `${work.tree.pathOf(folder).slice(ROOT.length + 1)}/` : "My work");
// A notebook, named with its folder: Week 2/Lab, or Lab at the top.
const placeOf = (nb) => (nb.parent ? `${where(nb.parent)}${nb.name}` : nb.name);

export function finder({ here, current, examples }) {
  let written = null;   // the notebooks and what is in them, once gathered: { nbs, bodies }
  let fixed = null;     // the Reference, the Tour and settings: they don't change while the page is open

  // ---------------------------------------------------------------- gathering

  async function gatherFixed() {
    const out = { reference: [], tour: [], settings: [] };
    for (const ref of REFERENCES) {
      try {
        const doc = await loadReference(ref.id);
        for (const section of doc.sections) {
          out.reference.push({ label: section.title, detail: ref.label, words: section.title, lang: ref.id, entry: null, section: section.title });
          for (const entry of section.entries) out.reference.push({ label: entry.title, detail: `${ref.label}: ${section.title}`, words: `${entry.title} ${section.title}`, lang: ref.id, entry: entry.title, section: section.title });
        }
      } catch { /* offline and not kept: that language is left out */ }
    }
    try {
      const response = await fetch(new URL("../notebooks/tour.ipynb", import.meta.url));
      const tour = fromIpynb(await response.text()).notebook;
      let i = 0;
      for (const cell of tour.cells) if (cell.kind === "text") for (const h of headingsIn(cell.source)) out.tour.push({ label: h.text, words: h.text, heading: i++ });
    } catch { /* the Tour isn't found: left out */ }
    for (const setting of settingsPanel(() => {}).querySelectorAll(".setting")) {
      const label = setting.querySelector("[aria-label]")?.getAttribute("aria-label");
      if (label) out.settings.push({ label, words: `${label} ${setting.textContent}` });
    }
    return out;
  }

  // What there is to look in, as it now stands. Names can be found before it
  // is done: headings, cells, settings, the Reference and the Tour only after.
  async function gather() {
    await work.ready();
    fixed ||= await gatherFixed();
    const nbs = work.tree.notebooks();
    const bodies = await getContents(nbs.map((n) => n.id));
    const page = current();
    // The notebook on show, as it is on the page, not as last saved.
    if (page?.notebook && work.tree.get(page.notebook.id)) bodies.set(page.notebook.id, { cells: page.notebook.cells });
    written = { nbs, bodies };
  }

  // ---------------------------------------------------------------- finding

  // Everything that answers what was typed, the best first: { group, label,
  // detail, score } and what choosing it needs (choose() in find.js).
  function find(typed) {
    if (typed.includes("/")) return inFolder(typed);
    const whole = fold(typed);
    const words = whole.split(/\s+/).filter(Boolean);
    const out = [];
    const add = (group, entry, s) => { if (s > 0) out.push({ group, score: s, ...entry }); };

    for (const answer of ANSWERS) {
      // Most of a word is enough: "downlo", but not "file" for filenotfounderror.
      const hit = words.some((w) => answer.words.split(" ").some((a) => a === w || (a.startsWith(w) && w.length * 2 > a.length)));
      const now = (v) => (typeof v === "function" ? v() : v);
      const go = now(answer.go);
      if (hit) add("answer", { label: now(answer.text), go, act: answer.act || (go && go !== "trash" ? wordOf(go) : null) }, 50);
    }
    // What can be done here now, by its word or by the words students use instead.
    for (const a of available()) {
      if (a.disabled) continue;
      // How many other words an action has says nothing about how well it fits.
      const byWord = score(a.word, words, whole);
      const s = Math.max(byWord > 0 ? byWord + 10 : 0, score(`${a.word} ${a.also || ""}`.padEnd(80), words, whole));
      add("action", { label: a.word, detail: a.where, key: a.key, action: a.id }, s);
    }
    for (const item of work.tree.items.values()) {
      if (!isLive(item)) continue;
      const s = score(fileNameOf(item), words, whole);
      if (s <= 0) continue;
      add(item.kind, { label: item.kind === "notebook" ? item.name : fileNameOf(item), detail: where(item.parent), id: item.id }, s + (item.parent === here() ? 15 : 0));
    }
    for (const item of work.tree.recentlyDeleted().map((d) => d.item)) {
      add("deleted", { label: item.kind === "notebook" ? item.name : fileNameOf(item), detail: `was in ${where(item.parent)}, ${ago(item.deleted)}`, id: item.id }, score(fileNameOf(item), words, whole));
    }
    if (written) {
      for (const nb of written.nbs) {
        const cells = written.bodies.get(nb.id)?.cells || [];
        let h = 0;
        cells.forEach((cell, n) => {
          if (cell.kind === "text") for (const head of headingsIn(cell.source)) add("heading", { label: head.text, detail: placeOf(nb), nb: nb.id, heading: h++ }, score(head.text, words, whole));
          const lines = (cell.source || "").split("\n");
          lines.forEach((line, i) => {
            if (!line.trim() || (cell.kind === "text" && /^#{1,3}\s/.test(line))) return;
            const s = score(line, words, whole);
            if (s > 0) add("cell", { label: line.trim().slice(0, 120), detail: `${nb.name}, cell ${n + 1}`, nb: nb.id, cell: cell.id, line: i, code: cell.kind !== "text" }, s - 10);
          });
        });
      }
    }
    // By name first; the rest in the order they are listed in under the mark.
    for (const s of examples) {
      const found = score(s.title, words, whole) || (score(`Example ${s.title} ${s.description}`, words, whole) > 0 ? 1 : 0);
      add("example", { label: s.title, detail: s.description, start: s.file }, found);
    }
    if (fixed) {
      for (const s of fixed.settings) add("setting", s, score(s.words, words, whole) - (fold(s.label).includes(words[0]) ? 0 : 6));
      for (const r of fixed.reference) add("reference", r, score(r.words, words, whole));
      for (const t of fixed.tour) add("tour", t, score(t.words, words, whole));
    }
    return out.sort((a, b) => b.score - a.score);
  }

  // A path: what is in the folder it reaches, narrowed by what follows the
  // last slash.
  function inFolder(typed) {
    const cut = typed.lastIndexOf("/") + 1;
    const folder = folderAtLoosely(typed.slice(0, cut), here());
    if (folder === undefined) return [{ group: "none", label: `No folder ${typed.slice(0, cut)} from here.` }];
    const stem = fold(typed.slice(cut));
    const title = `In ${where(folder)}`;
    const rows = work.tree.childrenOf(folder).filter((i) => fold(fileNameOf(i)).startsWith(stem)).map((i) => ({
      group: "path", title, label: i.kind === "notebook" ? i.name : i.kind === "folder" ? `${i.name}/` : i.name, id: i.id,
      detail: i.kind === "folder" ? count(work.tree.childrenOf(i.id).length, "thing") : i.kind === "notebook" ? "notebook" : sizeWords(i.size || 0),
    }));
    return rows.length ? rows : [{ group: "none", title, label: stem ? `Nothing in ${where(folder)} starts with ${typed.slice(cut)}.` : `${where(folder)} is empty.` }];
  }

  return { gather, find };
}
