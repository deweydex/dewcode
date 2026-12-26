// Find: one field, by the title or in the bar (app/pagetop.js), opened from anywhere with Ctrl K (⌘K on a
// Mac). It finds the student's notebooks, folders and files, each with its
// folder written as a path; the headings and lines of their notebooks; the
// examples; settings; the Reference's topics; the Tour's sections; what is in Recently
// deleted; every action, from the list in actions.js; and answers to the few
// questions that are not a control ("how do I save?"). With nothing typed it
// lists every action, grouped by whose it is. A slash makes it a path: week 2/ lists what is in Week 2, and
// ../ climbs from the open notebook's folder, so the box is a place to
// practise paths with the tree answering.
//
// It is built to the combobox pattern: the field keeps focus while the arrow
// keys move through the results, and each result is read with its folder.
// Each group lists its best few, with a line under them that shows more.
// Enter opens a result, or does an action; Shift+Enter shows it in the column
// without opening it, or shows where an action lives (Show me); Escape closes.

import { el, icon } from "./ui.js";
import { ago, count, sizeWords } from "./words.js";
import { ROOT, fileNameOf, isLive } from "./tree.js";
import * as work from "./work.js";
import { headingsIn } from "./markdown.js";
import { getContents } from "./store.js";
import { canUseFolder, whereKept } from "./folder.js";
import { REFERENCES, loadReference } from "./reference.js";
import { fromIpynb } from "./formats.js";
import { settingsPanel } from "./settingspanel.js";
import { OWNERS, available, perform, showMe, wordOf } from "./actions.js";

const MAC = /Mac|iPhone|iPad/.test(navigator.platform);
const KEY = MAC ? "⌘K" : "Ctrl K";
// How many of each group are listed at first, and how many each "Show more"
// adds. Only the best answer is given, with no more to show.
const MORE = 50;
const LIMIT = { answer: 1, action: 5, notebook: 6, folder: 5, file: 6, heading: 6, example: 8, setting: 4, reference: 5, tour: 4, cell: 8, deleted: 4 };
const GROUPS = [
  ["answer", "Answer"], ["notebook", "Notebooks"], ["folder", "Folders"], ["file", "Files"], ["heading", "Headings"], ["action", "Do"], ["example", "Examples"],
  ["setting", "Settings"], ["reference", "Reference"], ["tour", "In the Tour"], ["cell", "In cells"], ["deleted", "In Recently deleted"],
];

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

// field: where the field goes. current(): the open notebook's page, if any.
// go(hash, then): open a page and do something there once it has opened.
// examples: the examples, as examples/index.json lists them.
export function findView({ column, current, go, examples = [] }) {
  const input = el("input", {
    type: "text", class: "find-input", role: "combobox", "aria-expanded": "false", "aria-controls": "find-results", "aria-autocomplete": "list",
    "aria-label": "Find a notebook, file, heading or setting", placeholder: "Find", autocomplete: "off", spellcheck: "false",
  });
  const opener = el("button", { type: "button", class: "quiet find-opener", "aria-label": "Find", "data-tip": "Find", "data-key": KEY }, icon("search"), el("span", { class: "find-word" }, "Find"));
  const list = el("div", { class: "find-results", id: "find-results", role: "listbox", "aria-label": "Results", hidden: "" });
  const said = el("p", { class: "find-said", "aria-live": "polite" });
  const root = el("div", { class: "find", role: "search" }, opener, el("span", { class: "find-box" }, icon("search"), input, el("kbd", { class: "find-key", "aria-hidden": "true" }, KEY)), list, said);
  let results = [];
  let active = -1;
  const extra = new Map();   // a group -> how many more of it than usual are listed, until something else is typed
  let moved = false;    // the student chose a result with an arrow
  let data = null;      // what was gathered when the field opened
  let fixed = null;     // the Reference, the Tour and settings: they don't change while the page is open
  let gathering = null;
  let from = null;      // where the keyboard was, to go back to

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

  async function gather() {
    await work.ready();
    fixed ||= await gatherFixed();
    const nbs = work.tree.notebooks();
    const bodies = await getContents(nbs.map((n) => n.id));
    const page = current();
    // The notebook on show, as it is on the page, not as last saved.
    if (page?.notebook && work.tree.get(page.notebook.id)) bodies.set(page.notebook.id, { cells: page.notebook.cells });
    data = { nbs, bodies };
  }

  function prepare() {
    if (!gathering) gathering = gather().catch(() => { data ||= { nbs: [], bodies: new Map() }; }).finally(() => { gathering = null; if (!list.hidden || document.activeElement === input) update({ keep: true }); });
    return gathering;
  }

  // ---------------------------------------------------------------- finding

  function find(query) {
    const typed = query.trim();
    if (!typed) return [];
    if (typed.includes("/")) return inFolder(typed);
    const whole = fold(typed);
    const words = whole.split(/\s+/).filter(Boolean);
    const here = column.here();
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
      add(item.kind, { label: item.kind === "notebook" ? item.name : fileNameOf(item), detail: where(item.parent), id: item.id }, s + (item.parent === here ? 15 : 0));
    }
    for (const item of work.tree.recentlyDeleted().map((d) => d.item)) {
      add("deleted", { label: item.kind === "notebook" ? item.name : fileNameOf(item), detail: `was in ${where(item.parent)}, ${ago(item.deleted)}`, id: item.id }, score(fileNameOf(item), words, whole));
    }
    if (data) {
      for (const nb of data.nbs) {
        const cells = data.bodies.get(nb.id)?.cells || [];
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
    return GROUPS.flatMap(([group]) => firstOf(group, out.filter((r) => r.group === group).sort((a, b) => b.score - a.score)));
  }

  // A group's best few, or as many as have been asked for, and the line that
  // shows more. That line is never there for one result: it takes its place.
  function firstOf(group, all) {
    const most = LIMIT[group] + (extra.get(group) || 0);
    const rest = all.length - most;
    if (group === "answer") return all.slice(0, most);
    if (rest <= 1) return all;
    return [...all.slice(0, most), { group, more: rest, label: rest > MORE ? `Show ${MORE} more of ${rest}` : `Show ${rest} more` }];
  }

  // A path: what is in the folder it reaches, narrowed by what follows the
  // last slash.
  function inFolder(typed) {
    const cut = typed.lastIndexOf("/") + 1;
    const folder = folderAtLoosely(typed.slice(0, cut), column.here());
    if (folder === undefined) return [{ group: "none", label: `No folder ${typed.slice(0, cut)} from here.` }];
    const stem = fold(typed.slice(cut));
    const title = `In ${where(folder)}`;
    const rows = work.tree.childrenOf(folder).filter((i) => fold(fileNameOf(i)).startsWith(stem)).map((i) => ({
      group: "path", title, label: i.kind === "notebook" ? i.name : i.kind === "folder" ? `${i.name}/` : i.name, id: i.id,
      detail: i.kind === "folder" ? count(work.tree.childrenOf(i.id).length, "thing") : i.kind === "notebook" ? "notebook" : sizeWords(i.size || 0),
    }));
    return rows.length ? rows : [{ group: "none", title, label: stem ? `Nothing in ${where(folder)} starts with ${typed.slice(cut)}.` : `${where(folder)} is empty.` }];
  }

  // ---------------------------------------------------------------- showing

  // With nothing typed: every action that applies, grouped by whose it is,
  // Jupyter's menubar shown only when asked for.
  function browse() {
    const all = available().filter((a) => !a.disabled);
    return OWNERS.flatMap(([owner, title]) => all.filter((a) => a.owner === owner)
      .map((a) => ({ group: `do-${owner}`, title, label: a.word, detail: a.where, key: a.key, action: a.id })));
  }

  // keep: the results are drawn again because more was gathered, not because
  // something was typed, so a result an arrow has reached stays chosen.
  function update({ keep = false } = {}) {
    if (!keep) extra.clear();
    const same = (a, b) => (a.more && b.more ? a.group === b.group : a.group === b.group && a.label === b.label && a.detail === b.detail && a.id === b.id);
    const was = keep && moved ? results[active] : null;
    results = input.value.trim() ? find(input.value) : browse();
    // Browsing, nothing is chosen until an arrow chooses it: Enter in an empty field does nothing.
    active = input.value.trim() ? results.findIndex((r) => r.group !== "none") : -1;
    const still = was ? results.findIndex((r) => same(r, was)) : -1;
    moved = still >= 0;
    if (moved) active = still;
    list.replaceChildren();
    if (!input.value.trim()) {
      list.append(el("p", { class: "find-hint" }, "Type a name, a heading, a word from a cell, a setting, or what you want to do. A / looks inside a folder: week 2/ or ../"));
    } else if (!results.length) {
      list.append(el("p", { class: "find-hint" }, gathering ? "Looking…" : `Nothing matches ${input.value.trim()}. Try fewer letters.`));
    }
    let group = null;
    let box = null;
    results.forEach((r, i) => {
      const title = r.title || GROUPS.find(([g]) => g === r.group)?.[1];
      if (r.group !== group) {
        group = r.group;
        const id = `find-group-${i}`;
        box = el("div", { role: "group", "aria-labelledby": id }, el("p", { class: "find-group", id, role: "presentation" }, title));
        list.append(box);
      }
      if (r.group === "none") { box.append(el("p", { class: "find-hint" }, r.label)); return; }
      const option = el("div", { role: "option", id: `find-${i}`, class: `find-option find-${r.group}${r.action ? " find-action" : ""}${r.more ? " find-more" : ""}`, "aria-selected": String(i === active) },
        el("span", { class: r.code ? "find-label find-code" : "find-label" }, r.label),
        r.key ? el("kbd", { class: "find-keycap" }, r.key) : null,
        r.detail ? el("span", { class: "find-detail" }, r.detail) : null,
        r.act ? el("span", { class: "find-detail" }, r.act) : null);
      option.addEventListener("pointerdown", (e) => e.preventDefault());  // keep focus in the field
      option.addEventListener("click", (e) => choose(i, e.shiftKey));
      box.append(option);
    });
    if (results.some((r) => r.action)) list.append(el("p", { class: "find-hint find-foot" }, "Enter does it. Shift+Enter shows where it lives, so you can find it there next time."));
    setActive(active);
    open(true);
    const found = results.reduce((n, r) => n + (r.group === "none" ? 0 : r.more || 1), 0);
    list.setAttribute("role", found ? "listbox" : "group");  // words alone aren't a list to choose from
    if (input.value.trim()) tell(found ? count(found, "result") : "No results");
  }

  function setActive(i) {
    active = i;
    for (const option of list.querySelectorAll("[role=option]")) option.setAttribute("aria-selected", String(option.id === `find-${i}`));
    const chosen = i >= 0 ? list.querySelector(`#find-${i}`) : null;
    if (chosen) { input.setAttribute("aria-activedescendant", chosen.id); chosen.scrollIntoView({ block: "nearest" }); } else input.removeAttribute("aria-activedescendant");
  }

  function move(by) {
    const choices = results.map((r, i) => (r.group === "none" ? -1 : i)).filter((i) => i >= 0);
    if (!choices.length) return;
    const at = choices.indexOf(active);
    moved = true;
    setActive(choices[(at + by + choices.length) % choices.length]);
  }

  function open(on) {
    list.hidden = !on;
    input.setAttribute("aria-expanded", String(on));
    root.classList.toggle("open", on || document.activeElement === input);
  }

  function close({ clear = false, back = true } = {}) {
    open(false);
    if (clear) input.value = "";
    root.classList.remove("open");
    if (back && document.activeElement === input) { if (from?.isConnected) from.focus({ preventScroll: true }); else input.blur(); }
  }

  function tell(text) { said.textContent = ""; requestAnimationFrame(() => { said.textContent = text; }); }

  // ---------------------------------------------------------------- choosing

  function choose(i, inColumn) {
    const r = results[i];
    if (!r || r.group === "none") return;
    if (r.more) { showMore(i); return; }
    close({ clear: true });
    if (r.group === "answer" && r.go === "trash") { column.reveal("trash"); return; }
    const action = r.action || r.go;   // an answer can name the action to do
    if (action) { if (inColumn) showMe(action); else perform(action); return; }
    if (r.group === "answer") return;
    if (inColumn) { showInColumn(r); return; }
    if (r.group === "deleted") { column.putBack(r.id); return; }
    if (r.id) {
      const item = work.tree.get(r.id);
      if (item?.kind === "notebook") go(`#/n/${item.id}`);
      else if (item?.kind === "file") go(`#/f/${item.id}`);
      else if (item?.kind === "folder" && r.group === "path") { input.value = `${work.tree.pathOf(item.id).slice(ROOT.length + 1)}/`; focus(); update(); } else column.reveal(r.id);
      return;
    }
    if (r.group === "example") { location.hash = `#/start/${r.start}`; return; }
    if (r.group === "heading") go(`#/n/${r.nb}`, (page) => page.goTo({ heading: r.heading }));
    else if (r.group === "cell") go(`#/n/${r.nb}`, (page) => page.goTo({ cell: r.cell, line: r.line }));
    else if (r.group === "tour") go("#/tour", (page) => page.goTo({ heading: r.heading }));
    else if (r.group === "setting") withPage((page) => page.openSetting(r.label));
    else if (r.group === "reference") withPage((page) => page.openReference(r.lang, r.entry, r.section), () => { location.hash = "#/reference"; });
  }

  // More of a group, where its line was; the first of them is now chosen.
  function showMore(i) {
    const { group } = results[i];
    extra.set(group, (extra.get(group) || 0) + MORE);
    update({ keep: true });
    moved = true;
    setActive(i);
  }

  // Settings and the Reference open in a notebook's panel; on a page with
  // none, the newest notebook opens first.
  function withPage(then, otherwise) {
    const page = current();
    if (page) then(page);
    else if (otherwise) otherwise();
    else go("#/", then);
  }

  function showInColumn(r) {
    if (r.group === "deleted") column.reveal("trash");
    else if (r.group === "example") showMe("example");
    else if (r.id) column.reveal(r.id);
    else if (r.nb) column.reveal(r.nb);
  }

  // ---------------------------------------------------------------- the keys

  function focus() {
    root.classList.add("open");
    input.focus();
    input.select();
  }

  input.addEventListener("focus", (e) => { from = e.relatedTarget; root.classList.add("open"); prepare(); update(); });
  input.addEventListener("input", () => update());
  input.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== input) close({ back: false }); }, 0));
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); if (list.hidden) update(); else move(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
    else if (e.key === "Enter") { e.preventDefault(); if (active >= 0) choose(active, e.shiftKey); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (input.value) { input.value = ""; update(); } else close(); }
    else if (e.key === "Tab") close({ back: false });  // or the list, which scrolls, would be the next stop
  });
  opener.addEventListener("click", () => focus());
  document.addEventListener("keydown", (e) => {
    if ((MAC ? e.metaKey : e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") { e.preventDefault(); e.stopPropagation(); focus(); }
  }, { capture: true });

  root.focusField = focus;
  return root;
}
