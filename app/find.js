// Find: one field, by the title or in the bar (app/pagetop.js), opened from
// anywhere with Ctrl K (⌘K on a Mac). finding.js works out what answers what is
// typed; this lists it and does what is chosen. With nothing typed it lists
// every action, grouped by whose it is.
//
// It is built to the combobox pattern: the field keeps focus while the arrow
// keys move through the results, and each result is read with its folder.
// Each group lists its best few, with a line under them that shows more.
// Enter opens a result, or does an action; Shift+Enter shows it in the column
// without opening it, or shows where an action lives (Show me); Escape closes.

import { el, icon } from "./ui.js";
import { count } from "./words.js";
import { ROOT } from "./tree.js";
import * as work from "./work.js";
import { finder } from "./finding.js";
import { OWNERS, available, perform, showMe } from "./actions.js";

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
  const { gather, find } = finder({ here: () => column.here(), current, examples });
  let results = [];
  let active = -1;
  const extra = new Map();   // a group -> how many more of it than usual are listed, until something else is typed
  let moved = false;    // the student chose a result with an arrow
  let gathering = null;
  let from = null;      // where the keyboard was, to go back to

  function prepare() {
    if (!gathering) gathering = gather().catch(() => { /* names and actions are still found */ }).finally(() => { gathering = null; if (!list.hidden || document.activeElement === input) update({ keep: true }); });
    return gathering;
  }

  // What was found, as it is listed: a path's folder as it is, or else each
  // group in its place, its best first.
  function listed(typed) {
    const found = find(typed);
    if (typed.includes("/")) return found;
    return GROUPS.flatMap(([group]) => firstOf(group, found.filter((r) => r.group === group)));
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
    results = input.value.trim() ? listed(input.value.trim()) : browse();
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
    if (!back || document.activeElement !== input) return;
    if (from?.isConnected) from.focus({ preventScroll: true });
    if (document.activeElement === input) input.blur();   // that place is gone, or hidden, and can't take the keyboard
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
