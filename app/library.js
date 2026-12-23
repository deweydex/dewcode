// The column on the left, on every page: the student's work as one tree, My
// work, which is the folder Python calls /work. Folders, notebooks and files,
// at any depth; above them the notebooks opened last, and below them what was
// deleted in the last 30 days. At its foot, dewcode's own corner: Help (the
// Tour, Keys and Find), Settings, Install and Give feedback. The notebook or
// file on show unfolds to its headings, and the heading being read is marked.
//
// main.js makes it once and tells it which page is showing. notebook.js (and
// filepage.js, for a file) fills in the headings, marks the one being read,
// and is told when one is chosen.
// Every change to the tree goes through app/work.js, which keeps the store and
// the open notebook's Python in step.
//
// The tree is a tree for the keyboard too: arrows move, open and close,
// Enter opens, F2 renames, Delete deletes, and typing a name's first letters
// goes to it. Right-click, or the menu key, opens a row's menu.
//
// On a wide window the column sits beside the page, folds away from the
// button at the left of the bar, and its right edge drags to any width. On a
// narrower window it is folded until that button opens it over the page.

import { installRow } from "./install.js";
import { el, icon, menu, download, toast, ask, slug, openKeys, ago } from "./ui.js";
import { menuFrom, provide, wordOf } from "./actions.js";
import { getContent, blankNotebook } from "./store.js";
import { toIpynb, fromIpynb, fromPy } from "./formats.js";
import * as work from "./work.js";
import { LINKS } from "./config.js";
import { unzip } from "./zip.js";
import { folderZip, handInName } from "./handin.js";
import { loadSettings } from "./settings.js";
import { readWords, kindOf, endingOf } from "./textfile.js";
import { JUNK } from "./disk.js";
import { canUseFolder, inUse, onFolderChange } from "./folder.js";
import { openGuide, openFolder, folderLine, leftLine } from "./keep.js";

const WIDE = "(min-width: 64rem)";
const FOLDED = "dewcode:rail";
const OPENED = "dewcode:folders-open";
const WIDTH = "dewcode:library-width";
const WIDTH_MIN = 192;
const widthMax = () => Math.max(WIDTH_MIN, Math.round(window.innerWidth * 0.5));
const KIND_WORD = { folder: "folder", notebook: "notebook", file: "file" };
const ALL_KEY = "dewcode:downloaded-all";
const DAY = 24 * 60 * 60 * 1000;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const readSet = (key) => { try { return new Set(JSON.parse(localStorage.getItem(key) || "[]")); } catch { return new Set(); } };
const keep = (key, value) => { try { localStorage.setItem(key, value); } catch { /* kept for this visit only */ } };

// starters: the examples, as starters/index.json lists them.
export function libraryView({ root, toggle, starters = [] }) {
  const wide = matchMedia(WIDE);
  const upload = el("input", { type: "file", id: "add-files", multiple: "", hidden: "", "aria-label": "Add files" });
  const folderPicker = el("input", { type: "file", id: "add-folder", webkitdirectory: "", multiple: "", hidden: "", "aria-label": "Add a folder" });
  const addButton = el("button", { type: "button", class: "quiet library-add", "aria-label": "New notebook, folder or files", "data-tip": "New notebook, folder or files",
    "aria-haspopup": "menu", onclick: () => menu(addButton, menuFrom("add", addHandlers(here()))) }, icon("new"));
  // My work is /work to code: the two names side by side, once, where the tree starts.
  const workTitle = el("h2", { class: "work-title" }, el("span", { id: "work-title" }, "My work"), " ", el("code", { class: "work-root", "data-tip": "What code calls My work" }, "/work"));
  const shownTree = el("ul", { class: "work-tree shown-tree", role: "tree", "aria-label": "On show", hidden: "" });
  const recentTitle = el("h3", { id: "recent-title", class: "library-subhead" }, "Recent");
  const recentList = el("ul", { class: "recent-list", "aria-labelledby": "recent-title" });
  const recentBox = el("div", { class: "recent", hidden: "" }, recentTitle, recentList);
  const tree = el("ul", { class: "work-tree", role: "tree", "aria-labelledby": "work-title" });
  const workHead = el("div", { class: "library-head" }, workTitle, addButton, upload, folderPicker);

  // Help is a small menu: the Tour, Keys and Find. Settings, at the bar's
  // right end over the panel it opens, opens the panel at Settings, so a
  // change shows on the notebook as it is made; on a page with no notebook it
  // opens the newest first.
  const helpButton = el("button", { type: "button", class: "quiet library-foot-row", "aria-haspopup": "menu",
    onclick: () => menu(helpButton, menuFrom("help", helpHandlers()), { align: "left" }) }, icon("tour"), el("span", {}, "Help"));
  const settingsButton = el("button", { type: "button", class: "quiet panel-button", "aria-controls": "sidebar", "aria-expanded": "false", "data-word-tip": "",
    onclick: () => openSettings() }, icon("settings"), el("span", { class: "bar-word" }, wordOf("settings")));
  document.getElementById("masthead-settings")?.replaceChildren(settingsButton);
  const feedbackButton = el("button", { type: "button", class: "quiet library-foot-row", "aria-haspopup": "dialog", "aria-expanded": "false",
    onclick: () => feedback(feedbackButton) }, icon("flag"), el("span", {}, "Give feedback"));
  // Download all: My work as one .zip, which brings it all back on another
  // computer or a wiped browser. Under it, when that last happened; the line
  // turns rust once there are changes a week old that it does not have. It
  // never interrupts.
  const allLine = el("span", { class: "library-foot-note", id: "download-all-when" });
  const allButton = el("button", { type: "button", class: "quiet library-foot-row download-all", "aria-describedby": "download-all-when",
    onclick: () => downloadAll() }, icon("download"), el("span", { class: "library-foot-two" }, el("span", {}, wordOf("download-all")), allLine));

  // A folder on the computer, where the browser can use one: which it is,
  // under the heading; what in it isn't shown, under the tree; and the row at
  // the foot that chooses it, and later says how it stands.
  const inFolder = folderLine();
  const notShown = leftLine();
  const keepWord = () => (inUse() ? "Your folder…" : wordOf("keep-folder"));
  const keepLabel = el("span", {}, keepWord());
  const keepFolder = () => (inUse() ? openFolder() : openGuide());
  const keepButton = el("button", { type: "button", class: "quiet library-foot-row", hidden: canUseFolder() ? undefined : "", "aria-haspopup": "dialog", onclick: () => keepFolder() }, icon("folder"), keepLabel);
  onFolderChange(() => { inFolder.update(); notShown.update(); keepLabel.textContent = keepWord(); showAllLine(); if (!work.liveInside(null).length) render(); });

  root.replaceChildren(
    shownTree,
    recentBox,
    workHead,
    inFolder,
    tree,
    notShown,
    el("div", { class: "library-foot" }, keepButton, allButton, helpButton, installRow(), feedbackButton));
  root.setAttribute("aria-label", "Notebooks and files");

  let route = "";
  let shown = null;        // { name } of a shared notebook, which has no place in the tree
  let from = null;         // while a file is on show, the notebook it was opened from: { id, name, hash }
  let name = "";           // the notebook on show, as its title now reads
  let headings = [];
  let marked = -1;
  let headingsFolded = false;
  let opened = readSet(OPENED);
  let focusId = null;      // the row Tab comes back to
  let renaming = null;     // the row being renamed: the tree waits to redraw
  let uploadTo = null;     // the folder what is chosen goes in,
  let apartTo = null;      // and the one a .zip or a folder goes in, as a folder of its own
  let currentWasLive = false;
  let reveal = false;      // open the folders the notebook on show is in, once it is known

  // The notebook or file on show, if it is one in the tree.
  const currentId = () => (/^#\/[nf]\//.test(route) ? route.slice(4) : null);
  // Where something new goes: the folder of what is on show, or the top.
  const here = () => { const item = work.get(currentId()); return item && work.isLive(item) ? item.parent : null; };
  // Paths are given from the folder code runs in: the notebook on show's, or
  // My work's for the Tour and a shared notebook, whose code runs there. With
  // a file on show it is the notebook the file was opened from, since a module
  // or a table is read by that notebook's code; a web page finds its files
  // from its own folder.
  const runsIn = () => {
    const item = work.get(currentId());
    if (!work.isLive(item)) return { folder: null, name: "My work" };
    if (item.kind === "notebook") return { folder: item.parent, name: name || item.name };
    if (/^(html?|css|js|svg)$/.test(endingOf(item.name))) return { folder: item.parent, name: item.name };
    if (!from) return { folder: item.parent, name: work.folderName(item.parent) };
    const notebook = work.get(from.id);
    return work.isLive(notebook) ? { folder: notebook.parent, name: notebook.name } : { folder: null, name: "My work" };
  };

  // ---------------------------------------------------------------- folding the column

  const folded = () => (wide.matches ? localStorage.getItem(FOLDED) === "folded" : !root.classList.contains("open"));
  function showFolded() {
    const off = folded();
    root.hidden = off;
    handle.hidden = off || !wide.matches;
    document.body.classList.toggle("library-folded", off);
    toggle.setAttribute("aria-expanded", String(!off));
    const words = off ? "Show your notebooks and files" : "Hide your notebooks and files";
    toggle.setAttribute("aria-label", words);
    toggle.dataset.tip = words;
    if (!handle.hidden) tellWidth(width());
  }
  toggle.addEventListener("click", () => {
    if (wide.matches) {
      if (folded()) { try { localStorage.removeItem(FOLDED); } catch { /* kept for this page only */ } } else keep(FOLDED, "folded");
    } else {
      root.classList.toggle("open");
    }
    showFolded();
    if (!root.hidden) focusRow(focusId || currentId());
  });
  wide.addEventListener("change", () => { root.classList.remove("open"); showFolded(); });
  // Over the page on a narrow window: Escape, or choosing something, closes it.
  root.addEventListener("keydown", (e) => { if (e.key === "Escape" && !wide.matches && !root.hidden && !renaming) { root.classList.remove("open"); showFolded(); toggle.focus(); } });
  root.addEventListener("click", (e) => { if (!wide.matches && e.target.closest("a[href]")) { root.classList.remove("open"); showFolded(); } });

  // ---------------------------------------------------------------- its width

  // Like the sidebar's edge: drag it, or focus it and use the arrow keys; a
  // double-click goes back to the width in text units. Kept between visits.
  const handle = el("div", { class: "library-handle", role: "separator", tabindex: "0", hidden: "", "aria-orientation": "vertical",
    "aria-controls": "library", "aria-label": "Column width", "data-tip": "Drag to change the column's width" });
  root.after(handle);
  const width = () => Math.round(root.getBoundingClientRect().width);
  function tellWidth(w) {
    handle.setAttribute("aria-valuenow", String(w));
    handle.setAttribute("aria-valuemin", String(WIDTH_MIN));
    handle.setAttribute("aria-valuemax", String(widthMax()));
  }
  function setWidth(px, save = true) {
    const w = Math.min(widthMax(), Math.max(WIDTH_MIN, Math.round(px)));
    document.documentElement.style.setProperty("--library-width", `${w}px`);
    tellWidth(w);
    if (save) keep(WIDTH, String(w));
  }
  const saved = Number(localStorage.getItem(WIDTH));
  if (saved) setWidth(saved, false);
  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const start = width();
    handle.classList.add("dragging");
    const move = (ev) => setWidth(start + ev.clientX - startX, false);
    const up = (ev) => {
      handle.releasePointerCapture(ev.pointerId);
      handle.classList.remove("dragging");
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      setWidth(width());
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
  });
  handle.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 64 : 16;
    if (e.key === "ArrowRight") setWidth(width() + step);
    else if (e.key === "ArrowLeft") setWidth(width() - step);
    else if (e.key === "Home") setWidth(WIDTH_MIN);
    else if (e.key === "End") setWidth(widthMax());
    else return;
    e.preventDefault();
  });
  handle.addEventListener("dblclick", () => {
    document.documentElement.style.removeProperty("--library-width");
    try { localStorage.removeItem(WIDTH); } catch { /* nothing kept */ }
    tellWidth(width());
  });
  showFolded();

  // ---------------------------------------------------------------- drawing

  work.onChange(() => render());
  work.ready().then(() => render(), () => {
    tree.replaceChildren(el("li", { class: "library-empty", role: "none" }, "This browser won't keep your work (a private window can do this). You can still work, then download a copy."));
  });

  function render() {
    if (renaming) return;
    const focused = document.activeElement?.closest?.("[role=treeitem]");
    const refocus = focused && root.contains(focused) ? focused.dataset.id : null;
    renderShown();
    renderRecent();
    renderTree();
    showAllLine();
    if (refocus) focusRow(refocus);
    // The notebook on show went with something deleted, or from another tab.
    const id = currentId();
    if (id && work.all().size) {
      const live = work.isLive(work.get(id));
      // Unless the reader is already on the way somewhere else: an empty
      // notebook is dropped as they leave it (notebook.js).
      if (currentWasLive && !live && location.hash === route) location.hash = from && (!from.id || work.isLive(work.get(from.id))) ? from.hash : "#/";
      currentWasLive = live;
    }
  }

  // The Tour or a shared notebook, while it is on show: a tree of one, so its
  // headings unfold as a notebook's in the tree do.
  function renderShown() {
    if (route !== "#/tour" && !shown) { shownTree.hidden = true; shownTree.replaceChildren(); return; }
    shownTree.hidden = false;
    const label = route === "#/tour" ? "Tour" : name || shown.name;
    shownTree.replaceChildren(notebookRow({ id: "shown", name: label, href: route, note: shown ? "shared with you" : null, tour: route === "#/tour" }, 1, true));
    roving(shownTree);
  }

  function renderRecent() {
    const all = work.notebooks();
    const list = work.recent(3);
    recentBox.hidden = all.length <= 3 || !list.length;
    recentList.replaceChildren(...list.map((nb) => el("li", {},
      el("a", { href: `#/n/${nb.id}`, "aria-current": currentId() === nb.id ? "page" : undefined },
        icon("notebook"), el("span", { class: "tree-name" }, nb.id === currentId() && name ? name : nb.name),
        el("span", { class: "library-sub" }, work.folderName(nb.parent))))));
  }

  function renderTree() {
    // The folders the page on show is in open when it opens; after that
    // they stay as the student leaves them.
    const id = currentId();
    if (reveal && work.get(id)) {
      reveal = false;
      for (let item = work.get(id); item?.parent; item = work.get(item.parent)) opened.add(item.parent);
      keep(OPENED, JSON.stringify([...opened]));
    }
    const rows = rowsOf(null, 1);
    const trash = work.recentlyDeleted();
    if (trash.length) rows.push(trashRow(trash));
    tree.setAttribute("role", rows.length ? "tree" : "list");  // with no rows it is no tree
    if (!rows.length) rows.push(el("li", { class: "library-empty" }, "Nothing here yet. Make a notebook with +",
      canUseFolder() && !inUse() ? [", or ", el("button", { type: "button", class: "link-button", onclick: () => openGuide() }, "open a folder you already have"), "."] : "."));
    tree.replaceChildren(...rows);
    roving(tree);
  }

  function rowsOf(parent, level) {
    return work.childrenOf(parent).map((item) => {
      if (item.kind === "folder") return folderRow(item, level);
      if (item.kind === "notebook") return notebookRow(item, level, item.id === currentId());
      return fileRow(item, level);
    });
  }

  // A row: the treeitem, holding its line and, when open, its group.
  function rowItem(item, level, kind, line, extra = {}) {
    const li = el("li", { role: "treeitem", class: `tree-item kind-${kind}`, "data-id": item.id, "data-kind": kind, "aria-level": String(level), tabindex: "-1", ...extra }, line);
    line.style.setProperty("--level", String(level - 1));
    return li;
  }

  function moreButton(item, label) {
    const more = el("button", { type: "button", class: "quiet library-more", tabindex: "-1", "aria-label": `More for ${label}`, "aria-haspopup": "menu", "data-tip": "Rename, move, download or delete" }, icon("more"));
    more.addEventListener("click", (e) => { e.stopPropagation(); openMenu(item.id, more); });
    return more;
  }

  // A file's name tells, under the mouse, both paths code could use for it.
  function pathTip(span, id) {
    const from = runsIn();
    span.dataset.tip = `From ${from.name}: ${work.relativePath(id, from.folder)}. In full: ${work.pathOf(id)}`;
    return span;
  }

  function nameSpan(item, text) { return el("span", { class: "tree-name", id: `name-${item.id}` }, text); }

  function folderRow(item, level) {
    const open = opened.has(item.id);
    const line = el("div", { class: "tree-row", draggable: "true" },
      el("span", { class: "twisty", "aria-hidden": "true" }, icon("chevron")),
      icon("folder"), nameSpan(item, item.name), moreButton(item, item.name));
    const li = rowItem(item, level, "folder", line, { "aria-expanded": String(open), "aria-labelledby": `name-${item.id}` });
    if (open) {
      const kids = rowsOf(item.id, level + 1);
      if (kids.length) li.append(el("ul", { role: "group" }, ...kids));
      else li.append(el("p", { class: "tree-empty", style: `--level: ${level}` }, "Nothing here yet"));
    }
    return li;
  }

  function notebookRow(item, level, isCurrent) {
    const label = isCurrent && name ? name : item.name;
    const href = item.href || `#/n/${item.id}`;
    const line = el("div", { class: "tree-row", draggable: item.href ? undefined : "true" },
      el("span", { class: "twisty", "aria-hidden": "true" }, isCurrent && headings.length ? icon("chevron") : null),
      item.tour ? icon("tour") : icon("notebook"),
      el("a", { href, tabindex: "-1", class: "tree-name", id: `name-${item.id}` }, label));
    if (item.note) line.append(el("span", { class: "library-sub" }, item.note));
    // The notebook on show keeps a copy from here: .ipynb, .py, a link, .html or print.
    if (isCurrent) {
      line.append(el("button", { type: "button", class: "quiet library-keep", tabindex: "-1", "aria-label": "Download or share", "data-tip": "Download or share: a file, a link or print",
        "aria-haspopup": "dialog", onclick: (e) => { e.stopPropagation(); library.onKeep?.(); } }, icon("download")));
    }
    if (!item.href) line.append(moreButton(item, label));
    const extra = { "aria-labelledby": `name-${item.id}` };
    if (isCurrent) extra["aria-current"] = "page";
    if (isCurrent && headings.length) extra["aria-expanded"] = String(!headingsFolded);
    const li = rowItem(item, level, "notebook", line, extra);
    if (isCurrent) li.classList.add("current");
    if (isCurrent && headings.length && !headingsFolded) li.append(outlineOf(level + 1, label));
    return li;
  }

  function outlineOf(level, label) {
    return el("ul", { role: "group", class: "rail-outline", style: `--level: ${level - 2}`, "aria-label": `Headings in ${label || "this page"}` },
      ...headings.map((h, i) => el("li", { role: "treeitem", class: `tree-item kind-heading level-${h.level}`, "data-id": `heading-${i}`, "data-kind": "heading", "data-index": String(i),
        "aria-level": String(level), tabindex: "-1", "aria-current": i === marked ? "location" : undefined }, el("span", { class: "heading-text" }, h.text))));
  }

  function fileRow(item, level) {
    const isCurrent = item.id === currentId();
    const unfolds = isCurrent && headings.length > 0;
    const line = el("div", { class: "tree-row", draggable: "true" },
      el("span", { class: "twisty", "aria-hidden": "true" }, unfolds ? icon("chevron") : null), icon("file"),
      pathTip(el("a", { href: `#/f/${item.id}`, tabindex: "-1", class: "tree-name", id: `name-${item.id}` }, item.name), item.id),
      el("span", { class: "library-sub file-size" }, formatSize(item.size || 0)), moreButton(item, item.name));
    const li = rowItem(item, level, "file", line, { "aria-labelledby": `name-${item.id}`, "aria-current": isCurrent ? "page" : undefined, "aria-expanded": unfolds ? String(!headingsFolded) : undefined });
    if (isCurrent) li.classList.add("current");
    if (unfolds && !headingsFolded) li.append(outlineOf(level + 1, item.name));
    return li;
  }

  function trashRow(trash) {
    const open = opened.has("trash");
    const total = trash.length;
    const line = el("div", { class: "tree-row", "data-tip": "Kept here for 30 days, then deleted for good" },
      el("span", { class: "twisty", "aria-hidden": "true" }, icon("chevron")), icon("delete"),
      el("span", { class: "tree-name", id: "name-trash" }, "Recently deleted"), el("span", { class: "library-sub" }, String(total)));
    const li = rowItem({ id: "trash" }, 1, "trash", line, { "aria-expanded": String(open), "aria-labelledby": "name-trash" });
    if (open) {
      li.append(el("ul", { role: "group" }, ...trash.map(({ item, count }) => {
        const label = item.name;
        const row = el("div", { class: "tree-row" },
          el("span", { class: "twisty", "aria-hidden": "true" }), icon(item.kind === "folder" ? "folder" : item.kind),
          nameSpan(item, label), count ? el("span", { class: "library-sub" }, `+${count}`) : null,
          el("button", { type: "button", class: "quiet library-put-back", tabindex: "-1", "aria-label": `Put back ${label}`, "data-tip": `Put back in ${work.folderName(item.parent)}`,
            onclick: (e) => { e.stopPropagation(); putBack(item.id); } }, icon("put-back")),
          moreButton(item, label));
        return rowItem(item, 2, "deleted", row, { "aria-labelledby": `name-${item.id}`, "aria-description": count ? `with ${count} thing${count === 1 ? "" : "s"} inside` : undefined });
      })));
    }
    return li;
  }

  // ---------------------------------------------------------------- the keyboard

  // One row of each tree is in the Tab order: the one last used, or the
  // notebook on show, or the first.
  function roving(treeEl) {
    const rows = [...treeEl.querySelectorAll("[role=treeitem]")];
    if (!rows.length) return;
    const pick = rows.find((r) => r.dataset.id === focusId) || rows.find((r) => r.classList.contains("current")) || rows[0];
    for (const r of rows) r.tabIndex = r === pick ? 0 : -1;
  }

  function focusRow(id) {
    const row = root.querySelector(`[role=treeitem][data-id="${CSS.escape(id || "")}"]`);
    if (!row) return false;
    focusId = id;
    for (const treeEl of [tree, shownTree]) roving(treeEl);
    row.tabIndex = 0;
    row.focus({ preventScroll: false });
    return true;
  }

  const visibleRows = (treeEl) => [...treeEl.querySelectorAll("[role=treeitem]")];
  let typed = "";
  let typedTimer = null;

  function onTreeKey(e) {
    const row = e.target.closest?.("[role=treeitem]");
    if (!row || e.target !== row) return;
    const treeEl = row.closest("[role=tree]");
    const rows = visibleRows(treeEl);
    const i = rows.indexOf(row);
    const kind = row.dataset.kind;
    const expandable = row.hasAttribute("aria-expanded");
    const isOpen = row.getAttribute("aria-expanded") === "true";
    const go = (r) => { if (r) { e.preventDefault(); focusRow(r.dataset.id); } };
    if (e.key === "ArrowDown") go(rows[i + 1]);
    else if (e.key === "ArrowUp") go(rows[i - 1]);
    else if (e.key === "Home") go(rows[0]);
    else if (e.key === "End") go(rows[rows.length - 1]);
    else if (e.key === "ArrowRight") {
      e.preventDefault();
      if (expandable && !isOpen) setOpen(row, true); else if (isOpen) go(row.querySelector("[role=treeitem]"));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (isOpen) setOpen(row, false); else go(row.parentElement.closest("[role=treeitem]"));
    } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(row, e); }
    else if (e.key === "F2" && ["folder", "notebook", "file"].includes(kind) && row.dataset.id !== "shown") { e.preventDefault(); startRename(row.dataset.id); }
    else if ((e.key === "Delete" || (e.key === "Backspace" && (e.metaKey || e.ctrlKey))) && ["folder", "notebook", "file"].includes(kind) && row.dataset.id !== "shown") { e.preventDefault(); remove(row.dataset.id); }
    else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) { e.preventDefault(); openMenu(row.dataset.id, row.querySelector(".library-more") || row); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== " ") {
      // Type-ahead: the next row whose name starts with what was typed.
      clearTimeout(typedTimer);
      typed += e.key.toLowerCase();
      typedTimer = setTimeout(() => { typed = ""; }, 600);
      const order = [...rows.slice(i + (typed.length === 1 ? 1 : 0)), ...rows.slice(0, i + 1)];
      go(order.find((r) => (r.querySelector(".tree-name, .heading-text")?.textContent || "").toLowerCase().startsWith(typed)));
    }
  }
  tree.addEventListener("keydown", onTreeKey);
  shownTree.addEventListener("keydown", onTreeKey);

  function setOpen(row, open) {
    const id = row.dataset.id;
    if (row.dataset.kind === "notebook" || row.dataset.kind === "file") headingsFolded = !open;
    else { if (open) opened.add(id); else opened.delete(id); keep(OPENED, JSON.stringify([...opened])); }
    focusId = id;
    if (row.closest("[role=tree]") === shownTree) renderShown(); else renderTree();
    focusRow(id);
  }

  function activate(row, e) {
    const kind = row.dataset.kind;
    const id = row.dataset.id;
    if (kind === "folder" || kind === "trash") setOpen(row, row.getAttribute("aria-expanded") !== "true");
    else if (kind === "notebook" || kind === "file") {
      const href = row.querySelector("a")?.getAttribute("href");
      if (href && location.hash !== href) location.hash = href;
      else if (e?.type === "click" && row.hasAttribute("aria-expanded") && e.target.closest(".twisty")) setOpen(row, row.getAttribute("aria-expanded") !== "true");
    } else if (kind === "heading") library.onHeading?.(Number(row.dataset.index));
    else if (kind === "deleted") openMenu(id, row.querySelector(".library-more") || row);
  }

  // A click anywhere on a row does what Enter does; a link inside it is left
  // to the browser, so a notebook or a file can open in a new tab.
  function onTreeClick(e) {
    const row = e.target.closest("[role=treeitem]");
    if (!row || e.target.closest("button") || e.target.closest(".tree-rename")) return;
    if (row.querySelector(":scope > .tree-row") && !row.querySelector(":scope > .tree-row").contains(e.target)) return;
    const link = e.target.closest("a[href]");
    focusId = row.dataset.id;
    if (link) { if (location.hash === link.getAttribute("href") && e.target.closest(".twisty")) e.preventDefault(); else return; }
    activate(row, e);
  }
  tree.addEventListener("click", onTreeClick);
  shownTree.addEventListener("click", onTreeClick);
  tree.addEventListener("contextmenu", (e) => {
    const row = e.target.closest("[role=treeitem]");
    if (!row || !["folder", "notebook", "file", "deleted"].includes(row.dataset.kind) || e.target.closest(".tree-rename")) return;
    e.preventDefault();
    focusRow(row.dataset.id);
    openMenu(row.dataset.id, row.querySelector(".library-more") || row);
  });

  // ---------------------------------------------------------------- menus

  function addHandlers(folder) {
    return {
      "new-notebook": { run: () => newNotebook(folder) },
      "new-file": { run: () => newFile(folder) },
      "new-folder": { run: () => newFolder(folder) },
      example: { run: () => chooseExample(), when: () => starters.length > 0 },
      // A folder or a .zip from the computer is a handout, a week of its own,
      // so it goes at the top, not inside the folder of the notebook on show.
      "add-files": { run: () => { uploadTo = folder; apartTo = null; upload.click(); } },
      "add-folder": { run: () => { apartTo = null; folderPicker.click(); } },
    };
  }

  function helpHandlers() {
    return {
      tour: { run: () => { location.hash = "#/tour"; } },
      keys: { run: () => openKeys() },
      find: { run: () => document.querySelector(".find")?.focusField?.() },
      features: { run: () => { location.hash = "#/features"; } },
      teach: { run: () => { location.hash = "#/teach"; } },
      about: { run: () => { location.hash = "#/about"; } },
    };
  }

  // Settings opens in a notebook's panel; from a page with none, the newest
  // notebook opens first.
  let pending = null;   // "settings" or a notebook's id to open Download or share… for, once its page is up
  function openSettings() {
    if (library.onSettings) library.onSettings();
    else { pending = "settings"; location.hash = "#/"; }
  }

  // A notebook's row menu and the bar's ⋯ share these: the same words, in the same order.
  function notebookHandlers(id) {
    return {
      ...pathHandlers(id),
      rename: { run: () => startRename(id), key: "F2" },
      duplicate: { run: () => copyNotebook(id) },
      move: { run: () => chooseMove(id) },
      download: { run: () => downloadOrShare(id) },
      delete: { run: () => remove(id), key: "Del" },
    };
  }

  // A file's row menu, and the bar's ⋯ while it is open.
  function fileHandlers(id) {
    const paths = pathHandlers(id);
    return {
      "file-path": paths["copy-path"],
      "file-full-path": paths["copy-full-path"],
      "file-as-notebook": { run: () => openAsNotebook(id), when: () => /\.py$/i.test(work.get(id)?.name || "") },
      "file-rename": { run: () => startRename(id), key: "F2" },
      "file-move": { run: () => chooseMove(id) },
      "file-download": { run: () => downloadItem(id) },
      "file-delete": { run: () => remove(id), key: "Del" },
    };
  }

  // Download or share… is the notebook page's window; for another notebook,
  // that notebook opens first.
  function downloadOrShare(id) {
    if (id === currentId() && library.onKeep) { library.onKeep(); return; }
    pending = id;
    location.hash = `#/n/${id}`;
  }

  function openMenu(id, anchor) {
    const item = work.get(id);
    if (!item) return;
    let items;
    if (item.deleted) {
      items = [["Put back", () => putBack(id)], null, ["Delete now", () => deleteNow(id), false, "danger"]];
    } else if (item.kind === "folder") {
      items = [
        ...pathItems(id),
        ["New notebook here", () => newNotebook(id)],
        ["New file here…", () => newFile(id)],
        ["New folder here", () => newFolder(id)],
        ["Add files here…", () => { uploadTo = id; apartTo = id; upload.click(); }],
        null,
        { label: wordOf("rename"), run: () => startRename(id), key: "F2" },
        { label: wordOf("move"), run: () => chooseMove(id) },
        null,
        { label: wordOf("delete"), run: () => remove(id), danger: true, key: "Del" },
      ];
    } else if (item.kind === "notebook") {
      items = menuFrom("notebook", notebookHandlers(id));
    } else items = menuFrom("file", fileHandlers(id));
    menu(anchor, items, { align: "left" });
  }

  // Copy path, from the folder code runs in and in full. Each item shows the
  // path it copies, so the menu itself teaches what a path looks like.
  function pathHandlers(id) {
    const from = runsIn();
    const relative = work.relativePath(id, from.folder);
    const full = work.pathOf(id);
    const line = (words, path) => el("span", { class: "menu-two" }, el("span", {}, words), el("code", { class: "menu-path" }, path));
    return {
      "copy-path": { run: () => copyPath(relative), label: () => line(`Copy path from ${from.name}`, relative), word: () => `Copy path from ${from.name}` },
      "copy-full-path": { run: () => copyPath(full), label: () => line("Copy full path", full) },
    };
  }

  function pathItems(id) {
    const h = pathHandlers(id);
    return [{ label: h["copy-path"].label(), run: h["copy-path"].run }, { label: h["copy-full-path"].label(), run: h["copy-full-path"].run }, null];
  }

  async function copyPath(path) {
    try { await navigator.clipboard.writeText(path); toast(`Copied ${path}`); } catch { toast(`Copying didn't work. The path is ${path}`, { timeout: 0 }); }
  }

  // ---------------------------------------------------------------- making things

  // What was made opens, and the keyboard goes with it to the new page.
  function openMade(hash) {
    document.activeElement?.blur();
    location.hash = hash;
  }

  async function newNotebook(folder) {
    if (folder === here() && !currentId()) { openMade("#/new"); return; }
    const nb = blankNotebook(undefined, [], folder);
    await work.saveNotebook(nb);
    openMade(`#/n/${nb.id}`);
  }

  // A file by name, ending and all: the ending says what it is, to dewcode and
  // to every other program. It opens empty, ready to be written in.
  async function newFile(folder) {
    const input = el("input", { type: "text", id: "new-file-name", class: "ask-name", autocomplete: "off", spellcheck: "false", "aria-describedby": "new-file-hint new-file-problem" });
    const problem = el("p", { class: "name-note", id: "new-file-problem", role: "alert", hidden: "" });
    const why = () => {
      const wanted = input.value.trim();
      const ending = endingOf(wanted);
      const kind = ending === "ipynb" ? "notebook" : "file";
      const taken = work.nameProblem(kind === "notebook" ? wanted.slice(0, -6) : wanted, { parent: folder, kind });
      if (taken) return taken;
      if (!ending) return `Give it an ending, which says what it is: ${wanted.replace(/\.+$/, "") || "notes"}.txt, for one.`;
      if (kind === "file" && !kindOf(wanted).text) return `A .${ending} file isn't written by hand. Bring one from your computer with Add files.`;
      return null;
    };
    const say = (words) => { problem.textContent = words || ""; problem.hidden = !words; if (words) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid"); };
    input.addEventListener("input", () => say(null));
    const answer = await ask({
      title: "New file",
      body: [
        el("p", {}, "In ", el("code", {}, `${work.folderPath(folder)}/`)),
        el("label", { for: "new-file-name", class: "ask-label" }, "Its name, with its ending"),
        input, problem,
        el("p", { class: "setting-note", id: "new-file-hint" }, "The ending says what it is: .py for Python your notebooks can import, .csv for a table, .txt or .md for words, .html, .css and .js for a web page."),
      ],
      buttons: [{ label: "Make it", value: "make", when: () => { const words = why(); say(words); if (words) input.focus(); return !words; } }, { label: "Cancel", value: "no" }],
      onOpen: (dialog) => {
        input.focus();
        input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); dialog.querySelector(".dialog-actions button").click(); } });
      },
    });
    if (answer !== "make") return;
    const wanted = input.value.trim();
    if (endingOf(wanted) === "ipynb") {
      const nb = blankNotebook(wanted.slice(0, -6), [], folder);
      await work.saveNotebook(nb);
      openMade(`#/n/${nb.id}`);
      return;
    }
    const { item } = await work.run(() => work.planNewFile(folder, work.freeName(wanted, "file", folder), new Uint8Array()));
    pending = item.id;
    openMade(`#/f/${item.id}`);
  }

  async function newFolder(folder) {
    const plan = await work.run(() => work.planNewFolder(folder));
    if (folder) { opened.add(folder); keep(OPENED, JSON.stringify([...opened])); }
    renderTree();
    startRename(plan.item.id);
  }

  async function copyNotebook(id) {
    const item = work.get(id);
    const body = await getContent(id);
    const nb = blankNotebook(`${item.name} copy`, structuredClone(body?.cells || []), item.parent);
    await work.saveNotebook(nb);
    toast(`Duplicated ${item.name} as ${nb.name}.`);
    focusRow(nb.id);
  }

  // A .py file's cells as a notebook of its own, beside it: its # %% marks
  // become cells, and a file without them is one cell. The file stays as it is.
  async function openAsNotebook(id) {
    const item = work.get(id);
    try {
      await library.flushFile?.();
      const { notebook } = fromPy(readWords(await getContent(id) || new Uint8Array())?.text ?? "", item.name.replace(/\.py$/i, ""));
      notebook.parent = item.parent;
      await work.saveNotebook(notebook);
      location.hash = `#/n/${notebook.id}`;
    } catch (err) { toast(`${item.name} couldn't be opened as a notebook: ${err.message}`, { timeout: 0 }); }
  }

  // The examples, a line on each. Choosing one makes a copy of it beside the
  // notebook on show, as New notebook makes one.
  function chooseExample() {
    const dialog = el("dialog", { class: "ask examples", "aria-labelledby": "examples-title" },
      el("h2", { id: "examples-title" }, "Start from an example"),
      el("p", {}, "Each opens as your own copy, ready to run and change."),
      el("ul", { class: "ruled" }, ...starters.map((s) => el("li", {},
        el("a", { class: "title", href: `#/start/${s.file}`, onclick: () => { dialog.close(); document.activeElement?.blur(); } }, s.title), el("span", { class: "desc" }, s.description)))),
      el("div", { class: "dialog-actions" }, el("button", { type: "button", onclick: () => dialog.close() }, "Cancel")));
    dialog.addEventListener("close", () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
  }

  upload.addEventListener("change", async () => {
    const things = [...upload.files].map((file) => ({ file }));
    upload.value = "";
    await addThings(things, uploadTo, apartTo);
  });

  // What was chosen in Add files…, or dropped from the computer:
  // [{ file, entry? }], entry being what a drop says of a folder. A .zip or a
  // folder becomes a folder of its own, in `apart`; the rest go in `folder`.
  // One notebook on its own opens, since that is what it was added for.
  // Otherwise the page stays as it is, and one notice says what was added,
  // and where.
  async function addThings(things, folder, apart) {
    const said = [];
    const loose = [];
    let failed = false;
    const couldNot = (name, err) => { failed = true; said.push(`${name} couldn't be added: ${err.message.replace(/\.$/, "")}.`); };
    for (const { file, entry } of things) {
      const name = entry?.name || file.name;
      try {
        if (entry?.isDirectory) said.push(await bringIn(await readTree(entry), { name, folder: apart }));
        else if (/\.zip$/i.test(name)) said.push(await bringIn(await unzip(file), { name: name.replace(/\.zip$/i, ""), folder: apart }));
        else loose.push({ name, bytes: new Uint8Array(await file.arrayBuffer()), folder });
      } catch (err) { couldNot(name, err); }
    }
    let notes = [];
    try {
      const alone = things.length === 1;
      const { made, packed, notes: found } = await addEntries(loose, { alone });
      notes = found;
      for (const at of new Set([...made, ...packed].map((i) => i.parent))) if (at) opened.add(at);
      if (made.length) { keep(OPENED, JSON.stringify([...opened])); renderTree(); }
      if (alone && made[0]?.kind === "notebook") {
        location.hash = `#/n/${made[0].id}`;
        if (packed.length) said.push(`${made[0].name} came with ${count(packed.length, "file")} packed inside, now back where its code looks for ${packed.length === 1 ? "it" : "them"}.`);
      } else if (made.length) said.push(`Added ${made.length === 1 ? work.pyName(made[0]) : amounts([...made, ...packed])} to ${work.folderName(folder)}.`);
    } catch (err) { couldNot(loose.length === 1 ? loose[0].name : "Some of those", err); }
    const words = [...said, ...notes].filter(Boolean).join(" ");
    if (words) toast(words, { timeout: failed ? 0 : notes.length ? 10000 : undefined });
  }

  // 2 notebooks and 1 file.
  const amounts = (items) => {
    const notebooks = items.filter((i) => i.kind === "notebook").length;
    const files = items.filter((i) => i.kind === "file").length;
    return [notebooks && count(notebooks, "notebook"), files && count(files, "file")].filter(Boolean).join(" and ");
  };

  // A notebook from an .ipynb's bytes, or null and a note when it can't be
  // read as one: it is kept, as a file.
  function readNotebook(bytes, fileName, notes) {
    try { return fromIpynb(new TextDecoder().decode(bytes), fileName.slice(0, -6)); } catch {
      notes.push(`${fileName} can't be read as a notebook, so it is there as a file.`);
      return null;
    }
  }

  // The name for a notebook added on its own. Download or share names a file
  // for a teacher's pile (Sam Okafor - Week 3 - Lab), and a browser numbers a
  // second download (Lab (1)): it is still Lab. A file someone has renamed
  // keeps its new name.
  function ownName(stem, inside) {
    const plain = stem.replace(/ ?\(\d+\)$/, "");
    const written = handInName([inside], "");
    return plain === written || plain.endsWith(` - ${written}`) ? inside : stem;
  }

  // Each into its folder: [{ name, bytes, folder }]. A .ipynb becomes a
  // notebook, and any files packed inside it go back beside it; anything
  // else, a .py included, stays a file that code can open or import. A name
  // already there is a question: Replace it, Keep both, or Cancel. Gives what
  // was made, what came packed inside it, and anything to say about them.
  async function addEntries(given, { alone = false } = {}) {
    const entries = [...given];
    const made = [];
    const packed = [];
    const notes = [];
    let always = null;
    for (let i = 0; i < entries.length; i++) {
      const { bytes, folder } = entries[i];
      let { name } = entries[i];
      let kind = "file";
      const found = [];
      const read = /\.ipynb$/i.test(name) ? readNotebook(bytes, name, found) : null;
      if (read) {
        kind = "notebook";
        name = name.slice(0, -6);
        if (alone) name = ownName(name, read.notebook.name);
        found.push(...read.notes.map((note) => (alone ? note : `${name}: ${note}`)));
      }
      const other = work.clash(name, kind, folder);
      let choice = "add";
      if (other) {
        choice = always || await askSameName({ other, folder, verb: "add", rest: entries.length - i - 1 }).then(({ choice: c, all }) => { if (all) always = c; return c; });
        if (choice === "cancel") continue;
      }
      let item = null;
      await work.run(() => {
        const free = choice === "both" ? work.freeName(name, kind, folder) : name;
        const plan = read ? work.planNewNotebook({ ...read.notebook, name: free, parent: folder }) : work.planNewFile(folder, free, bytes);
        item = plan.item;
        return choice === "replace" ? work.joinPlans(work.planDelete(other.id), plan) : plan;
      });
      (i < given.length ? made : packed).push(item);
      notes.push(...found);
      if (read?.files.length) entries.push(...await besideAt(folder, read.files));
    }
    return { made, packed, notes };
  }

  // Files packed inside a notebook, as entries at the paths its code uses
  // from its folder, making the folders on the way (../data/ gives a folder
  // data beside the notebook's). A path that climbs above My work stops there.
  async function besideAt(folder, files) {
    const out = [];
    for (const f of files) {
      const parts = f.path.split("/").filter((p) => p && p !== ".");
      const name = parts.pop();
      if (!name) continue;
      let at = folder;
      for (const part of parts) {
        if (part === "..") { at = at ? work.get(at)?.parent ?? null : null; continue; }
        const found = work.childrenOf(at).find((i) => i.kind === "folder" && i.name === part);
        at = found ? found.id : (await work.run(() => work.planNewFolder(at, part))).item.id;
      }
      out.push({ name, bytes: f.bytes, folder: at });
    }
    return out;
  }

  // ---------------------------------------------------------------- bringing work in, and keeping it all

  folderPicker.addEventListener("change", async () => {
    const files = [...folderPicker.files];
    folderPicker.value = "";
    if (!files.length) return;
    try {
      const entries = [];
      for (const file of files) {
        const path = file.webkitRelativePath || file.name;
        // What the computer made for itself is counted but not read: a .git
        // inside can be larger than the work.
        entries.push(path.split("/").some(JUNK) ? { path } : { path, bytes: new Uint8Array(await file.arrayBuffer()) });
      }
      const words = await bringIn(entries, { name: (files[0].webkitRelativePath || "Folder").split("/")[0], folder: apartTo });
      if (words) toast(words);
    } catch (err) { toast(`That folder couldn't be added: ${err.message}.`, { timeout: 0 }); }
  });

  const fileOf = (entry) => new Promise((done, fail) => entry.file(done, fail));

  // A folder dropped from the computer, everything inside it, empty folders
  // too: [{ path, bytes } | { path, dir }]. What the computer makes for itself
  // is named, to be counted, but not read.
  async function readTree(dir, base = dir.name) {
    const out = [{ path: `${base}/`, dir: true }];
    const reader = dir.createReader();
    for (;;) {
      const batch = await new Promise((done, fail) => reader.readEntries(done, fail));
      if (!batch.length) break;
      for (const entry of batch) {
        if (JUNK(entry.name)) { out.push({ path: `${base}/${entry.name}` }); continue; }
        if (entry.isDirectory) out.push(...await readTree(entry, `${base}/${entry.name}`));
        else out.push({ path: `${base}/${entry.name}`, bytes: new Uint8Array(await (await fileOf(entry)).arrayBuffer()) });
      }
    }
    return out;
  }

  // A .zip or a folder from the computer, as a plain folder of the student's,
  // inside `folder`: [{ path, bytes } | { path, dir }], paths with the folder's
  // own name first. A .zip of loose files has none, so it is called `name`.
  // A .zip from Download all, whose one folder is My work, brings what it
  // holds back into the folder, not a My work inside it. A name already there
  // is the same question as for files. Gives the words that say what came in.
  async function bringIn(entries, { name, folder }) {
    let left = 0;
    const clean = [];
    for (const e of entries) {
      const parts = e.path.split("/").filter((p) => p && p !== "." && p !== "..");
      if (!parts.length) continue;
      if (parts.some(JUNK)) { if (!e.dir) left++; continue; }
      clean.push({ parts, bytes: e.bytes, dir: !!e.dir });
    }
    if (!clean.some((e) => !e.dir)) return `${name} has no files in it to add.`;
    const firsts = new Set(clean.map((e) => e.parts[0]));
    const oneFolder = firsts.size === 1 && clean.every((e) => e.dir || e.parts.length > 1);
    let units;
    if (oneFolder && firsts.has("My work")) {
      const groups = new Map();
      for (const e of clean) {
        const rest = e.parts.slice(1);
        if (!rest.length) continue;
        if (!groups.has(rest[0])) groups.set(rest[0], []);
        groups.get(rest[0]).push({ ...e, parts: rest });
      }
      units = [...groups].map(([unitName, list]) => ({ name: unitName, list }));
    } else if (oneFolder) units = [{ name: [...firsts][0], list: clean }];
    else units = [{ name, list: clean.map((e) => ({ ...e, parts: [name, ...e.parts] })) }];

    let always = null;
    const came = [];     // the notebooks and files, for the count
    const notes = [];
    let first = null;
    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      // A file on its own at the top of My work, from Download all.
      if (unit.list.length === 1 && !unit.list[0].dir && unit.list[0].parts.length === 1) {
        const { made, notes: found } = await addEntries([{ name: unit.name, bytes: unit.list[0].bytes, folder }]);
        came.push(...made);
        notes.push(...found);
        continue;
      }
      let top = unit.name;
      const other = work.clash(top, "folder", folder);
      if (other) {
        const choice = always || await askSameName({ other, folder, verb: "add", rest: units.length - i - 1 }).then(({ choice: c, all }) => { if (all) always = c; return c; });
        if (choice === "cancel") continue;
        if (choice === "replace") await work.run(() => work.planDelete(other.id));
        else top = work.freeName(top, "folder", folder);
      }
      // The folders first, so what they hold has somewhere to go.
      const ids = new Map();
      await work.run(() => {
        const plans = [];
        const folderFor = (parts) => {
          const key = parts.join("/");
          if (ids.has(key)) return ids.get(key);
          const parent = parts.length === 1 ? folder : folderFor(parts.slice(0, -1));
          const plan = work.planNewFolder(parent, parts.length === 1 ? top : parts[parts.length - 1]);
          plans.push(plan);
          ids.set(key, plan.item.id);
          return plan.item.id;
        };
        folderFor([unit.name]);
        for (const e of unit.list) folderFor(e.dir ? e.parts : e.parts.slice(0, -1));
        return work.joinPlans(...plans);
      });
      await work.run(() => work.joinPlans(...unit.list.filter((e) => !e.dir).map((e) => {
        const parent = ids.get(e.parts.slice(0, -1).join("/"));
        const fileName = e.parts[e.parts.length - 1];
        const read = /\.ipynb$/i.test(fileName) ? readNotebook(e.bytes, fileName, notes) : null;
        const plan = read ? work.planNewNotebook({ ...read.notebook, name: fileName.slice(0, -6), parent }) : work.planNewFile(parent, fileName, e.bytes);
        came.push(plan.item);
        return plan;
      })));
      first ??= ids.get(unit.name);
      opened.add(ids.get(unit.name));
    }
    if (!came.length) return "";
    if (folder) opened.add(folder);
    keep(OPENED, JSON.stringify([...opened]));
    renderTree();
    if (first && units.length === 1) focusRow(first);
    const words = units.length === 1 && first ? `Added ${work.get(first).name} to ${work.folderName(folder)}: ${amounts(came)}.` : `Added ${amounts(came)} to ${work.folderName(folder)}.`;
    if (left) notes.unshift(`Left out ${count(left, "hidden file")} the computer made for itself.`);
    return [words, ...notes].join(" ");
  }

  // My work, all of it, as one .zip named for the day. The notebook on show
  // goes as it is on the page.
  async function downloadAll() {
    await library.flushFile?.();
    if (!work.liveInside(null).length) { toast("My work is empty, so there is nothing to download yet."); return; }
    try {
      const blob = await folderZip(null, library.notebookOnShow?.() || null);
      const file = handInName([loadSettings().yourName, "My work", new Date().toISOString().slice(0, 10)], ".zip");
      download(blob, file);
      keep(ALL_KEY, String(Date.now()));
      showAllLine();
      toast(`Downloaded ${file}. Add it to dewcode on any computer to bring all of My work back.`, { timeout: 9000 });
    } catch (err) { toast(`My work couldn't be downloaded: ${err.message}.`, { timeout: 0 }); }
  }

  function showAllLine() {
    // Kept in a folder, the work is on the computer already: no reminder.
    const last = Number(localStorage.getItem(ALL_KEY)) || 0;
    const since = work.liveInside(null).map((i) => i.updated || 0).filter((t) => t > last);
    const stale = !inUse() && since.length > 0 && Date.now() - Math.min(...since) > 7 * DAY;
    allLine.textContent = !stale ? `Last downloaded: ${ago(last)}` : last ? `Last downloaded: ${ago(last)}, changed since` : "Never downloaded, after a week of work";
    allButton.classList.toggle("stale", stale);
  }

  async function downloadItem(id) {
    await library.flushFile?.();
    const item = work.get(id);
    const body = await getContent(id);
    if (item.kind === "notebook") download(new Blob([JSON.stringify(toIpynb({ name: item.name, cells: body?.cells || [] }), null, 1)], { type: "application/x-ipynb+json" }), `${slug(item.name) || "notebook"}.ipynb`);
    else download(new Blob([body || new Uint8Array()]), item.name);
  }

  // ---------------------------------------------------------------- renaming, in place

  function startRename(id) {
    const row = tree.querySelector(`[role=treeitem][data-id="${CSS.escape(id)}"]`);
    const item = work.get(id);
    if (!row || !item) return;
    const label = row.querySelector(":scope > .tree-row .tree-name");
    renaming = id;
    const input = el("input", { class: "tree-rename", id: label.id, value: item.name, spellcheck: "false", "aria-label": `New name for the ${KIND_WORD[item.kind]} ${item.name}` });
    const note = el("p", { class: "tree-error", role: "alert", style: `--level: ${Number(row.getAttribute("aria-level"))}` });
    label.replaceWith(input);
    row.querySelector(":scope > .tree-row").after(note);
    input.focus();
    // A file's name is chosen without its ending, which is usually kept.
    const dot = item.kind === "file" ? item.name.lastIndexOf(".") : -1;
    input.setSelectionRange(0, dot > 0 ? dot : item.name.length);
    let settled = false;
    const end = () => { settled = true; renaming = null; render(); focusRow(id); };
    const settle = async (save) => {
      if (settled) return;
      const value = input.value.trim();
      if (!save || value === item.name) { end(); return; }
      const problem = work.nameProblem(value, { parent: item.parent, kind: item.kind, except: id });
      if (problem) {
        note.textContent = problem;
        input.setAttribute("aria-invalid", "true");
        return;
      }
      end();
      await renameTo(id, value);
    };
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); settle(true); }
      else if (e.key === "Escape") { e.preventDefault(); settle(false); }
    });
    input.addEventListener("input", () => { note.textContent = ""; input.removeAttribute("aria-invalid"); });
    // Leaving the box keeps a good name and lets a bad one go.
    input.addEventListener("blur", () => setTimeout(() => {
      if (settled || document.activeElement === input) return;
      if (work.nameProblem(input.value, { parent: item.parent, kind: item.kind, except: id })) settle(false); else settle(true);
    }, 0));
  }

  // A file given the ending .ipynb becomes the notebook it holds.
  async function renameTo(id, value) {
    const item = work.get(id);
    if (item.kind !== "file" || !/\.ipynb$/i.test(value)) return change(work.planRename(id, value), "Rename");
    await library.flushFile?.();
    try {
      const { notebook } = fromIpynb(readWords(await getContent(id)).text, value.slice(0, -6));
      const plan = work.joinPlans({ drop: [id] }, work.planNewNotebook({ ...notebook, name: value.slice(0, -6), parent: item.parent }));
      const open = currentId() === id;
      if (open) currentWasLive = false;
      await work.run(plan);
      if (open) location.hash = `#/n/${notebook.id}`;
      return true;
    } catch { toast(`${item.name} doesn't hold a notebook, so its name can't end in .ipynb.`); return false; }
  }

  // A change that could leave code looking in the wrong place: the paths it
  // would break are said first, with the choice to go ahead.
  function change(plan, verb) {
    return work.act(async () => {
      const broken = await work.brokenBy(plan);
      if (broken.length && !(await askBroken(broken, verb))) return false;
      await work.commit(plan);
      return true;
    });
  }

  // ---------------------------------------------------------------- moving

  async function chooseMove(id) {
    const to = await chooseFolder(id);
    if (to !== undefined) await moveTo(id, to);
  }

  async function moveTo(id, folder) {
    const item = work.get(id);
    if (!item || item.parent === folder) return;
    if (item.kind === "folder" && (folder === id || work.isInside(folder, id))) { toast("A folder can't go inside itself."); return; }
    let plan = work.planMove(id, folder);
    const other = work.clash(item.name, item.kind, folder);
    if (other) {
      const { choice } = await askSameName({ other, folder, verb: "move" });
      if (choice === "cancel") return;
      if (choice === "both") plan = work.joinPlans(plan, { patches: [{ id, name: work.freeName(item.name, item.kind, folder) }] });
      else plan = work.joinPlans(work.planDelete(other.id), plan);
    }
    if (await change(plan, "Move")) {
      if (folder) { opened.add(folder); keep(OPENED, JSON.stringify([...opened])); renderTree(); }
      focusRow(id);
    }
  }

  // Drag a row onto a folder, or onto a row inside it, to move it there; onto
  // My work for the top. Files dragged in from the computer are added there.
  const DRAG = "application/x-dewcode-item";
  let dragged = null;
  const dropFolder = (target) => {
    const row = target.closest("[role=treeitem]");
    if (!row) return target.closest(".library-head, .work-tree") === workHead || target.closest(".work-tree") === tree ? null : undefined;
    const kind = row.dataset.kind;
    if (kind === "folder") return row.dataset.id;
    if (kind === "notebook" || kind === "file") return work.get(row.dataset.id)?.parent ?? null;
    if (kind === "heading") return work.get(currentId())?.parent ?? null;
    return undefined;
  };
  function markDrop(target) {
    root.querySelector(".drop-target")?.classList.remove("drop-target");
    if (target === undefined) return;
    const row = target === null ? workHead : tree.querySelector(`[role=treeitem][data-id="${CSS.escape(target)}"] > .tree-row`);
    row?.classList.add("drop-target");
  }
  tree.addEventListener("dragstart", (e) => {
    const row = e.target.closest?.("[role=treeitem]");
    if (!row || !["folder", "notebook", "file"].includes(row.dataset.kind)) return;
    dragged = row.dataset.id;
    e.dataTransfer.setData(DRAG, dragged);
    e.dataTransfer.effectAllowed = "copyMove";  // moved in the column, copied as a path into code
  });
  tree.addEventListener("dragend", () => { dragged = null; markDrop(undefined); });
  for (const zone of [tree, workHead]) {
    zone.addEventListener("dragover", (e) => {
      const types = [...e.dataTransfer.types];
      if (!types.includes(DRAG) && !types.includes("Files")) return;
      const folder = zone === workHead ? null : dropFolder(e.target);
      if (folder === undefined) { if (!types.includes(DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = "none"; } return; }
      e.preventDefault();
      e.dataTransfer.dropEffect = types.includes(DRAG) ? "move" : "copy";
      markDrop(folder);
    });
    zone.addEventListener("dragleave", (e) => { if (!zone.contains(e.relatedTarget)) markDrop(undefined); });
    zone.addEventListener("drop", (e) => {
      const folder = zone === workHead ? null : dropFolder(e.target);
      markDrop(undefined);
      if (folder === undefined) return;
      e.preventDefault();
      const id = e.dataTransfer.getData(DRAG) || dragged;
      if (id) moveTo(id, folder);
      // On a folder, everything goes in that folder, a .zip's own folder too.
      else if (e.dataTransfer.files.length) addThings(dropped(e.dataTransfer), folder, folder);
    });
  }

  // What was dropped, taken at once: the browser forgets it when the event ends.
  const dropped = (data) => [...data.items].filter((i) => i.kind === "file").map((i) => ({ entry: i.webkitGetAsEntry?.(), file: i.getAsFile() }));

  // Dropped anywhere else on the page, files go where Add files… in the +
  // puts them. Left alone, the browser would leave dewcode to show the file,
  // and a cell would take its text as code. A picture dropped on the words of
  // a text cell is that cell's (editor.js). Something dragged from the page
  // itself, such as a plot, isn't from the computer.
  let ours = false;
  document.addEventListener("dragstart", () => { ours = true; }, true);
  document.addEventListener("dragend", () => { ours = false; }, true);
  const elsewhere = (e) => {
    if (ours || !e.dataTransfer?.types.includes("Files") || tree.contains(e.target) || workHead.contains(e.target)) return false;
    const picture = [...e.dataTransfer.items].some((i) => i.type.startsWith("image/"));
    return !(picture && e.target.closest?.(".cell[data-kind=text] .cm-editor"));
  };
  document.addEventListener("dragover", (e) => {
    if (!elsewhere(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const asking = !!document.querySelector("dialog[open]");
    e.dataTransfer.dropEffect = asking ? "none" : "copy";
    if (!asking) markDrop(here());
  }, true);
  document.addEventListener("dragleave", (e) => { if (!e.relatedTarget) markDrop(undefined); });
  document.addEventListener("drop", (e) => {
    if (!elsewhere(e)) return;
    e.preventDefault();
    e.stopPropagation();
    markDrop(undefined);
    if (!document.querySelector("dialog[open]")) addThings(dropped(e.dataTransfer), here(), null);
  }, true);

  // ---------------------------------------------------------------- deleting

  // To Recently deleted, with Undo. Focus goes to the row after it.
  async function remove(id) {
    const item = work.get(id);
    if (!item) return;
    const rows = visibleRows(tree);
    const at = rows.findIndex((r) => r.dataset.id === id);
    const plan = await work.run(() => work.planDelete(id));
    const more = plan.count ? `, with the ${plan.count === 1 ? "1 thing" : `${plan.count} things`} in it` : "";
    toast(`Deleted ${item.name}${more}.`, { action: "Undo", onAction: () => putBack(id), timeout: 10000 });
    const next = rows.slice(at + 1).find((r) => r.isConnected && r.dataset.id !== id && !rows[at].contains(r)) || rows[at - 1];
    if (next && root.contains(document.activeElement)) focusRow(next.dataset.id);
  }

  // Find shows a thing in the column: its folders open, the column unfolded
  // if it was folded, and its row focused. "trash" shows Recently deleted.
  function showInColumn(id) {
    if (id === "trash") opened.add("trash");
    else {
      const item = work.get(id);
      if (!item) return;
      if (item.deleted) opened.add("trash");
      for (let at = work.get(item.parent); at; at = work.get(at.parent)) opened.add(at.id);
    }
    keep(OPENED, JSON.stringify([...opened]));
    unfold();
    renderTree();
    focusRow(id);
  }

  function unfold() {
    if (!folded()) return;
    if (wide.matches) { try { localStorage.removeItem(FOLDED); } catch { /* kept for this page only */ } } else root.classList.add("open");
    showFolded();
  }

  async function putBack(id) {
    const item = work.get(id);
    if (!item?.deleted) return;
    await work.run(() => work.planPutBack(id));
    const back = work.get(id);
    if (back.parent) { opened.add(back.parent); keep(OPENED, JSON.stringify([...opened])); renderTree(); }
    toast(`Put back ${back.name} in ${work.folderName(back.parent)}.`);
    focusRow(id);
  }

  async function deleteNow(id) {
    const item = work.get(id);
    const label = item.name;
    const sure = await ask({
      title: `Delete ${label} for good?`,
      body: [el("p", {}, "It can't be put back after this.")],
      buttons: [{ label: "Delete for good", value: "yes", className: "danger" }, { label: "Cancel", value: "no" }],
    });
    if (sure !== "yes") return;
    await work.run(() => work.planDeleteNow(id));
    toast(`Deleted ${label} for good.`);
  }

  // ---------------------------------------------------------------- questions

  async function askSameName({ other, folder, verb, rest = 0 }) {
    const label = other.name;
    const all = rest ? el("input", { type: "checkbox", id: "same-all" }) : null;
    const choice = await ask({
      title: `${work.folderName(folder)} already has ${({ folder: "a folder", notebook: "a notebook", file: "a file" })[other.kind]} called ${label}`,
      body: [
        el("p", {}, `Replace it puts the one there now in Recently deleted. Keep both ${verb === "move" ? "moves this one" : "adds this one"} as ${work.freeName(other.name, other.kind, folder)}.`),
        all ? el("p", { class: "ask-option" }, all, el("label", { for: "same-all" }, `Do the same for the other ${rest === 1 ? "file" : `${rest} files`} with a name already here`)) : null,
      ],
      buttons: [{ label: "Replace it", value: "replace" }, { label: "Keep both", value: "both" }, { label: "Cancel", value: "cancel" }],
    });
    return { choice, all: !!all?.checked };
  }

  async function askBroken(broken, verb) {
    const list = el("ul", { class: "ask-list" }, ...broken.slice(0, 8).map((b) => el("li", {}, el("strong", {}, b.notebook), " finds ", el("code", {}, b.name), " as ", el("code", {}, b.path))));
    const answer = await ask({
      title: "This will break a path in your code",
      body: [
        el("p", {}, `Code names files by their path from the notebook's folder. After this, these paths won't find what they name:`),
        list,
        broken.length > 8 ? el("p", {}, `And ${broken.length - 8} more.`) : null,
        el("p", {}, "You can change the paths in the code afterwards."),
      ],
      buttons: [{ label: `${verb} anyway`, value: "yes" }, { label: "Cancel", value: "no" }],
    });
    return answer === "yes";
  }

  // Move to…: every folder, as a list to choose one from. The folder it is in
  // now, and for a folder itself and what is inside it, can't be chosen.
  function chooseFolder(id) {
    const item = work.get(id);
    return new Promise((resolve) => {
      const options = [];
      const add = (folder, depth) => {
        const fid = folder ? folder.id : null;
        if (folder && (folder.id === id)) return;
        const here = item.parent === fid;
        const input = el("input", { type: "radio", name: "move-to", value: fid ?? "", id: `move-${fid ?? "top"}`, disabled: here ? "" : undefined });
        options.push(el("li", { role: "none", style: `--level: ${depth}` }, input,
          el("label", { for: input.id }, icon("folder"), folder ? folder.name : "My work", here ? el("span", { class: "library-sub" }, "here now") : null)));
        for (const child of work.childrenOf(fid)) if (child.kind === "folder") add(child, depth + 1);
      };
      add(null, 0);
      const moveButton = el("button", { type: "submit", class: "primary", disabled: "" }, "Move");
      const form = el("form", { method: "dialog" },
        el("h2", { id: "move-title" }, `Move ${item.name} to…`),
        el("ul", { class: "move-list", role: "radiogroup", "aria-labelledby": "move-title" }, ...options),
        el("div", { class: "dialog-actions" }, moveButton, el("button", { type: "button", onclick: () => dialog.close("") }, "Cancel")));
      const dialog = el("dialog", { "aria-labelledby": "move-title", class: "ask" }, form);
      form.addEventListener("change", () => { moveButton.disabled = !form.querySelector("input:checked"); });
      form.addEventListener("submit", (e) => { e.preventDefault(); const picked = form.querySelector("input:checked"); dialog.close(picked ? `to:${picked.value}` : ""); });
      dialog.addEventListener("close", () => {
        dialog.remove();
        const v = dialog.returnValue;
        resolve(v.startsWith("to:") ? (v.slice(3) || null) : undefined);
      });
      document.body.append(dialog);
      dialog.showModal();
      (form.querySelector("input:not([disabled])"))?.focus();
    });
  }

  // ---------------------------------------------------------------- give feedback

  // A small box beside what opened it, with three doors to GitHub. It holds a
  // few lines and is read once, so it is not a panel.
  let box = null;
  function closeFeedback() {
    if (!box) return;
    box.remove();
    box = null;
    feedbackButton.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", outside, true);
  }
  function outside(e) { if (box && !box.contains(e.target) && !e.target.closest(".library-foot-row")) closeFeedback(); }
  function feedback(anchor) {
    if (box) { const was = box.anchor; closeFeedback(); if (was === anchor) return; }
    const door = (href, words, hint) => el("li", {}, el("a", { href, target: "_blank", rel: "noopener" }, words), el("span", {}, hint));
    box = el("div", { class: "feedback", role: "dialog", "aria-labelledby": "feedback-title" },
      el("h2", { id: "feedback-title" }, "Give feedback"),
      el("ul", {},
        door(LINKS.question, "I have a question", "Ask it in the discussions, where others can answer too."),
        door(LINKS.reportError, "Something gives an error", "Tell us what you ran and what it said."),
        door(LINKS.reportPage, "The page is wrong, or I could not follow it", "Say which part, and what you expected.")),
      el("p", {}, "These open GitHub, which asks you to sign in."));
    box.anchor = anchor;
    const r = anchor.getBoundingClientRect();
    if (anchor === feedbackButton) Object.assign(box.style, { left: `${r.right + 8}px`, bottom: `${Math.max(8, innerHeight - r.bottom)}px` });
    else Object.assign(box.style, { right: `${Math.max(8, innerWidth - r.right)}px`, top: `${r.bottom + 6}px` });
    box.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); closeFeedback(); anchor.focus(); } });
    document.body.append(box);
    if (anchor === feedbackButton) feedbackButton.setAttribute("aria-expanded", "true");
    document.addEventListener("pointerdown", outside, true);
    box.querySelector("a").focus();
  }

  // ---------------------------------------------------------------- what the pages call

  const library = {
    onHeading: null,
    onKeep: null,
    // A new page: which address it is, for a shared notebook its name, and for
    // a file the notebook it was opened from.
    show(to, { shared = null, from: before = null } = {}) {
      route = to; shown = shared; from = before; name = ""; headings = []; marked = -1; headingsFolded = false;
      currentWasLive = false;
      reveal = true;
      focusId = null;
      closeFeedback();
      if (to === "#/tour") helpButton.dataset.here = ""; else delete helpButton.dataset.here;
      library.onHeading = null;
      render();
    },
    // Where a new notebook goes: beside what is on show.
    here,
    // Where the files packed inside an example go (main.js saves them).
    besideAt,
    // The folder paths are given from, and what to call it.
    runsIn,
    // The notebook a file was opened from has gone.
    forgetFrom() { from = null; },
    // Move something, asking what the column's own moves ask.
    move: (id, folder) => moveTo(id, folder),
    // From Find: show something in the column, or put it back from Recently deleted.
    reveal: (id) => showInColumn(id),
    putBack: (id) => putBack(id),
    // The notebook's ⋯ menu carries the foot while the column is folded.
    isFolded: () => root.hidden,
    footItems: (anchor) => [
      ...menuFrom("help", helpHandlers()).filter((i) => i?.id !== "find"),
      { id: "feedback", label: wordOf("feedback"), run: () => feedback(anchor) },
    ],
    // The bar's ⋯ draws a notebook's row menu from these, and a file's from fileHandlers.
    fileHandlers: (id) => fileHandlers(id),
    // Renaming from a page's title: asks about paths it would break, as the
    // column does. True if it was renamed.
    rename: (id, to) => renameTo(id, to),
    // The file page lends this, so what is typed is saved before it is read.
    flushFile: null,
    pathHandlers: (id) => pathHandlers(id),
    duplicate: (id) => copyNotebook(id),
    chooseMove: (id) => chooseMove(id),
    remove: (id) => remove(id),
    onSettings: null,
    // The notebook page lends the notebook as it is, for Download all.
    notebookOnShow: null,
    settingsShown: (on) => settingsButton.setAttribute("aria-expanded", String(on)),
    // What a notebook's page should do once it is up: open Settings, or
    // Download or share… for that notebook.
    takePending(id) {
      const was = pending;
      if (was === "settings" || was === id) pending = null;
      return was === "settings" ? "settings" : was === id ? (route.startsWith("#/f/") ? "write" : "download") : null;
    },
    giveFeedback: (anchor) => feedback(anchor),
    setName(text) {
      name = text;
      for (const link of root.querySelectorAll(".work-tree .current > .tree-row .tree-name, .recent-list [aria-current] .tree-name")) link.textContent = text || "Untitled notebook";
      const more = root.querySelector(".work-tree .current > .tree-row .library-more");
      if (more) more.setAttribute("aria-label", `More for ${text}`);
    },
    setHeadings(next) {
      const same = next.length === headings.length && next.every((h, i) => h.level === headings[i].level && h.text === headings[i].text);
      if (same) return;
      headings = next;
      if (marked >= headings.length) marked = -1;
      if (!renaming) { renderShown(); renderTree(); }
    },
    mark(i) {
      if (i === marked) return;
      marked = i;
      root.querySelectorAll(".rail-outline [role=treeitem]").forEach((b, j) => {
        if (j === i) b.setAttribute("aria-current", "location"); else b.removeAttribute("aria-current");
      });
    },
  };

  // What Find and Show me reach in the column: its + and Help, and its foot.
  provide("column", {
    handlers: () => ({
      ...addHandlers(here()),
      ...helpHandlers(),
      settings: { run: () => openSettings() },
      feedback: { run: () => { unfold(); feedback(feedbackButton); } },
      "download-all": { run: () => downloadAll() },
      start: { run: () => document.querySelector(".wordmark")?.click() },
      "keep-folder": { run: () => keepFolder(), when: () => canUseFolder(), word: () => keepWord() },
    }),
    openMenu(name) {
      unfold();
      if (name === "add") { addButton.click(); return true; }
      if (name === "help") { helpButton.click(); return true; }
      return false;
    },
    control(name) {
      if (name === "start") return document.querySelector(".wordmark");
      unfold();
      return { settings: settingsButton, feedback: feedbackButton, "download-all": allButton, "keep-folder": keepButton }[name] || null;
    },
  });
  return library;
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// The headings in a text cell's Markdown, outside code blocks: # to ###, as
// plain text without the * and ` marks.
export function headingsIn(source) {
  const found = [];
  let fence = null;
  for (const [at, line] of source.split("\n").entries()) {
    const f = line.match(/^\s*(`{3,}|~{3,})/);
    if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = null; continue; }
    if (fence) continue;
    const m = line.match(/^(#{1,3})\s+(.+?)\s*#*\s*$/);
    if (m) found.push({ level: m[1].length, text: plain(m[2]), line: at });
  }
  return found;
}

function plain(text) {
  return text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`~]/g, "").replace(/\$/g, "").trim();
}
