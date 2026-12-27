// The column on the left, on every page: the student's work as one tree, My
// work, which is the folder Python calls /work. Above the tree are the
// notebooks opened last. At the column's foot is dewcode's own corner: Help
// (the Tour, Keys and Find), Install, Give feedback, and keeping it all.
//
// treeview.js draws the tree and dropping.js hears what is dragged. What can
// be done to a thing is in things.js; every change to the tree goes through
// work.js, which keeps the store and the open notebook's Python in step.
// main.js makes the column once and tells it which page is showing. That page
// fills in the headings, marks the one being read, and hears when one is chosen.
//
// On a wide window the column sits beside the page, folds away from the
// button at the left of the bar, and its right edge drags to any width. On a
// narrower window it is folded until that button opens it over the page.

import { installRow } from "./install.js";
import { draggableEdge } from "./edge.js";
import { copyText, el, icon, menu, download, toast, openKeys } from "./ui.js";
import { DAY, ago, count } from "./words.js";
import { menuFrom, provide, wordOf } from "./actions.js";
import { freshNotebook } from "./cells.js";
import { handInName } from "./formats.js";
import { isLive } from "./tree.js";
import { treeView } from "./treeview.js";
import { dropPlaces } from "./dropping.js";
import * as work from "./work.js";
import * as things from "./things.js";
import { bringIn, chosenFiles, chosenFolder } from "./bringin.js";
import { folderZip } from "./downloads.js";
import { giveFeedback, closeFeedback } from "./feedback.js";
import { loadSettings } from "./settings.js";
import { endingOf } from "./files.js";
import { canUseFolder, inUse, onFolderChange } from "./folder.js";
import { openGuide, openFolder, folderLine, leftLine } from "./folderwindow.js";

const WIDE = "(min-width: 64rem)";
const FOLDED = "dewcode:column";
const ALL_KEY = "dewcode:downloaded-all";

const keep = (key, value) => { try { localStorage.setItem(key, value); } catch { /* kept for this visit only */ } };
const footRow = (name, words, attrs) => el("button", { type: "button", class: "quiet column-foot-row", ...attrs }, icon(name), words);

// examples: the examples, as examples/index.json lists them.
export function columnView({ root, toggle, examples = [] }) {
  // What is on show. route: its address. id: which notebook or file it is, if
  // it is one in the tree. shared: { name } of a shared notebook, which has no
  // place in the tree. from: the notebook a file was opened from, { id, name,
  // hash }.
  // site: with a file of a website, the id of the website's page.
  const page = { route: "", id: null, shared: null, from: null, site: null };
  let wasLive = false;     // whether it was in the tree at the last look

  // Where something new goes: the folder of what is on show, or the top.
  const here = () => { const item = work.tree.get(page.id); return isLive(item) ? item.parent : null; };
  // Paths are given from the folder code runs in: the notebook on show's, or
  // My work's for the Tour and a shared notebook, whose code runs there. With
  // a file on show it is the notebook the file was opened from, since a module
  // or a table is read by that notebook's code; a web page finds its files
  // from its own folder.
  const runsIn = () => {
    const item = work.tree.get(page.id);
    if (!isLive(item)) return { folder: null, name: "My work" };
    if (item.kind === "notebook") return { folder: item.parent, name: item.name };
    if (/^(html?|css|js|svg)$/.test(endingOf(item.name))) return { folder: item.parent, name: item.name };
    if (!page.from) return { folder: item.parent, name: work.tree.folderName(item.parent) };
    const notebook = work.tree.get(page.from.id);
    return isLive(notebook) ? { folder: notebook.parent, name: notebook.name } : { folder: null, name: "My work" };
  };

  // ---------------------------------------------------------------- its parts

  const view = treeView(page, {
    menu: openMenu, rename, remove, putBack,
    download: () => column.onDownload?.(),
    heading: (i) => column.onHeading?.(i),
    // Both paths code could use for it.
    tip(id) {
      const from = runsIn();
      return `From ${from.name}: ${work.tree.relativePath(id, from.folder)}. In full: ${work.tree.pathOf(id)}`;
    },
  });

  // My work is /work to code: the two names side by side, once, where the tree starts.
  const addButton = el("button", { type: "button", class: "quiet column-add", "aria-label": "New notebook, folder or files", "data-tip": "New notebook, folder or files",
    "aria-haspopup": "menu", onclick: () => menu(addButton, menuFrom("add", addHandlers(here()))) }, icon("new"));
  const upload = el("input", { type: "file", id: "add-files", multiple: "", hidden: "", "aria-label": "Add files" });
  const folderPicker = el("input", { type: "file", id: "add-folder", webkitdirectory: "", multiple: "", hidden: "", "aria-label": "Add a folder" });
  const workHead = el("div", { class: "column-head" },
    el("h2", { class: "work-title" }, el("span", { id: "work-title" }, "My work"), " ", el("code", { class: "work-root", "data-tip": "What code calls My work" }, "/work")),
    addButton, upload, folderPicker);

  const recentList = el("ul", { class: "recent-list", "aria-labelledby": "recent-title" });
  const recentBox = el("div", { class: "recent", hidden: "" }, el("h3", { id: "recent-title", class: "column-subhead" }, "Recent"), recentList);

  // A folder on the computer, where the browser can use one: which it is,
  // under the heading; what in it isn't shown, under the tree; and the row at
  // the foot that chooses it, and later says how it stands.
  const inFolder = folderLine();
  const notShown = leftLine();
  const keepWord = () => (inUse() ? "Your folder…" : wordOf("keep-folder"));
  const keepLabel = el("span", {}, keepWord());
  const keepFolder = () => (inUse() ? openFolder() : openGuide());
  const keepButton = footRow("folder", keepLabel, { hidden: canUseFolder() ? undefined : "", "aria-haspopup": "dialog", onclick: () => keepFolder() });

  // Download all: My work as one .zip, which brings it all back on another
  // computer or a wiped browser. Under it, when that last happened; the line
  // turns rust once there are changes a week old that it does not have. It
  // never interrupts.
  const allLine = el("span", { class: "column-foot-note", id: "download-all-when" });
  const allButton = footRow("download", el("span", { class: "column-foot-two" }, el("span", {}, wordOf("download-all")), allLine), { class: "quiet column-foot-row download-all", "aria-describedby": "download-all-when", onclick: () => downloadAll() });

  const helpButton = footRow("tour", el("span", {}, "Help"), { "aria-haspopup": "menu", onclick: () => menu(helpButton, menuFrom("help", helpHandlers()), { align: "left" }) });
  const feedbackButton = footRow("flag", el("span", {}, "Give feedback"), { "aria-haspopup": "dialog", "aria-expanded": "false", onclick: () => giveFeedback(feedbackButton) });

  root.setAttribute("aria-label", "Notebooks and files");
  root.replaceChildren(view.shownTree, recentBox, workHead, inFolder, view.tree, notShown,
    el("div", { class: "column-foot" }, keepButton, allButton, helpButton, installRow(), feedbackButton));

  // ---------------------------------------------------------------- folding it, and its width

  const wide = matchMedia(WIDE);
  const handle = draggableEdge(root, { side: "right", setting: "columnWidth", least: 192, most: 0.5, label: "Column width", tip: "Drag to change the column's width" });
  root.after(handle);

  // Beside the page, whether it is folded is remembered. Over the page, on a
  // narrow window, it is open only until something is chosen.
  //
  // It folds when the Canvas opens, so that the code and what it makes have the
  // window, and is as it was once the Canvas has gone. One press brings it back
  // meanwhile; that is for as long as the Canvas is there, and isn't remembered.
  let beside = false;    // the Canvas is open,
  let forNow = null;     // and the column is folded for it (true) or was brought back (false)
  const isFolded = () => (wide.matches ? forNow ?? localStorage.getItem(FOLDED) === "folded" : !root.classList.contains("open"));
  function fold(off) {
    if (wide.matches && beside) forNow = off;
    else if (wide.matches) { if (off) keep(FOLDED, "folded"); else localStorage.removeItem(FOLDED); }
    root.classList.toggle("open", !off && !wide.matches);
    showFolded();
  }
  // on: the page on show has the Canvas open. From one such page to another,
  // the column stays as it is.
  function makeRoom(on) {
    if (on === beside) return;
    beside = on;
    const { activeElement } = document;
    const had = root.contains(activeElement);
    // A name being typed there isn't taken away from under the keyboard.
    forNow = on && !(had && activeElement.matches("input, textarea")) ? true : null;
    showFolded();
    if (had && root.hidden) toggle.focus({ preventScroll: true });
  }
  function showFolded() {
    const off = isFolded();
    root.hidden = off;
    handle.hidden = off || !wide.matches;
    document.body.classList.toggle("column-folded", off);
    toggle.setAttribute("aria-expanded", String(!off));
    toggle.dataset.tip = off ? "Show your notebooks and files" : "Hide your notebooks and files";
    toggle.setAttribute("aria-label", toggle.dataset.tip);
  }
  showFolded();
  toggle.addEventListener("click", () => {
    fold(!isFolded());
    if (!root.hidden) view.focusRow();
  });
  wide.addEventListener("change", () => { root.classList.remove("open"); showFolded(); });
  root.addEventListener("keydown", (e) => { if (e.key === "Escape" && !wide.matches && !root.hidden) { fold(true); toggle.focus(); } });
  root.addEventListener("click", (e) => { if (!wide.matches && e.target.closest("a[href]")) fold(true); });

  // ---------------------------------------------------------------- drawing

  work.onChange(() => draw());
  work.ready().then(() => draw(), () => {
    view.tree.replaceChildren(el("li", { class: "column-empty", role: "none" }, "This browser won't keep your work (a private window can do this). You can still work, then download a copy."));
  });
  onFolderChange(() => { inFolder.update(); notShown.update(); keepLabel.textContent = keepWord(); showAllLine(); if (!work.tree.inside(null).length) view.draw(); });

  function draw() {
    view.draw();
    drawRecent();
    showAllLine();
    leaveIfGone();
  }

  // The notebook or file on show went with something deleted, here or in
  // another tab. Unless the reader is already on the way somewhere else: an
  // empty notebook is dropped as they leave it (notebook.js).
  function leaveIfGone() {
    if (!page.id || !work.tree.items.size) return;
    const live = isLive(work.tree.get(page.id));
    const { from, site } = page;
    const goes = wasLive && !live && location.hash === page.route;
    if (goes && isLive(work.tree.get(site))) location.hash = `#/f/${site}`;
    else if (goes) location.hash = from && (!from.id || isLive(work.tree.get(from.id))) ? from.hash : "#/";
    wasLive = live;
  }

  function drawRecent() {
    const list = work.tree.recent(3);
    recentBox.hidden = work.tree.notebooks().length <= 3 || !list.length;
    recentList.replaceChildren(...list.map(({ id, name, parent }) => el("li", {},
      el("a", { href: `#/n/${id}`, "aria-current": id === page.id ? "page" : undefined },
        icon("notebook"), el("span", { class: "tree-name" }, name),
        el("span", { class: "column-sub" }, work.tree.folderName(parent))))));
  }

  // ---------------------------------------------------------------- menus

  function addHandlers(folder) {
    return {
      "new-notebook": { run: () => newNotebook(folder) },
      "new-file": { run: () => newFile(folder) },
      "new-website": { run: () => newWebsite(folder) },
      "new-folder": { run: () => newFolder(folder) },
      example: { run: () => chooseExample(), when: () => examples.length > 0 },
      // A folder or a .zip from the computer is a handout, a week of its own,
      // so it goes at the top, not inside the folder of the notebook on show.
      "add-files": { run: () => chooseFiles(folder, null) },
      "add-folder": { run: () => folderPicker.click() },
    };
  }

  function helpHandlers() {
    return {
      tour: { run: () => { location.hash = "#/tour"; } },
      keys: { run: () => openKeys() },
      find: { run: () => document.querySelector(".find")?.focusField?.() },
      teach: { run: () => { location.hash = "#/teach"; } },
      about: { run: () => { location.hash = "#/about"; } },
    };
  }

  let asked = null;   // what the next page to open should do: { what: "download", "write" or { code }, id }

  // What a notebook's row menu and the bar's ⋯ share: the same words, in the same order.
  function notebookHandlers(id) {
    return {
      ...pathHandlers(id),
      rename: { run: () => view.startRename(id) },
      duplicate: { run: async () => view.focusRow((await things.duplicate(id)).id) },
      move: { run: () => chooseMove(id) },
      download: { run: () => downloadOrShare(id) },
      delete: { run: () => remove(id) },
    };
  }

  // The same for a file.
  function fileHandlers(id) {
    const paths = pathHandlers(id);
    return {
      "file-path": paths["copy-path"],
      "file-full-path": paths["copy-full-path"],
      "file-as-notebook": { run: () => openAsNotebook(id), when: () => /\.py$/i.test(work.tree.get(id)?.name || "") },
      "file-rename": { run: () => view.startRename(id) },
      "file-move": { run: () => chooseMove(id) },
      "file-download": { run: () => things.downloadThing(id) },
      "file-delete": { run: () => remove(id) },
    };
  }

  // Download or share… is the notebook page's window; for another notebook,
  // that notebook opens first.
  function downloadOrShare(id) {
    if (id === page.id && column.onDownload) { column.onDownload(); return; }
    asked = { what: "download", id };
    location.hash = `#/n/${id}`;
  }

  // Copy path, from the folder code runs in and in full. Each item shows the
  // path it copies, so the menu itself teaches what a path looks like.
  function pathHandlers(id) {
    const from = runsIn();
    const relative = work.tree.relativePath(id, from.folder);
    const full = work.tree.pathOf(id);
    const line = (words, path) => el("span", { class: "menu-two" }, el("span", {}, ...[words].flat()), el("code", { class: "menu-path" }, path));
    return {
      "copy-path": { run: () => copyText(relative), label: () => line(`Copy path from ${from.name}`, relative), word: () => `Copy path from ${from.name}` },
      "copy-full-path": { run: () => copyText(full), label: () => line(["Copy full path", el("span", { class: "menu-aside" }, " (works only in dewcode)")], full) },
    };
  }

  function openMenu(id, anchor) {
    const item = work.tree.get(id);
    if (!item) return;
    const items = item.deleted ? deletedMenu(id) : item.kind === "folder" ? folderMenu(id)
      : menuFrom(item.kind, item.kind === "notebook" ? notebookHandlers(id) : fileHandlers(id));
    // The keys a row answers to (treeview.js).
    const keys = { rename: "F2", "file-rename": "F2", delete: "Del", "file-delete": "Del" };
    menu(anchor, items.map((one) => (one?.id in keys ? { ...one, key: keys[one.id] } : one)), { align: "left" });
  }

  const deletedMenu = (id) => [["Put back", () => putBack(id)], null, ["Delete now", () => things.deleteForGood(id), false, "danger"]];

  function folderMenu(id) {
    return [
      ...Object.values(pathHandlers(id)).map(({ label, run }) => ({ label: label(), run })),
      null,
      ["New notebook here", () => newNotebook(id)],
      ["New file here…", () => newFile(id)],
      ["New website here", () => newWebsite(id)],
      ["New folder here", () => newFolder(id)],
      ["Add files here…", () => chooseFiles(id, id)],
      null,
      { id: "rename", label: wordOf("rename"), run: () => view.startRename(id) },
      { label: wordOf("move"), run: () => chooseMove(id) },
      { label: "Download (.zip)", run: () => downloadOne(id) },
      null,
      { id: "delete", label: wordOf("delete"), run: () => remove(id), danger: true },
    ];
  }

  // ---------------------------------------------------------------- making things

  // What was made opens, and the keyboard goes with it to the new page.
  function openMade(hash) {
    document.activeElement?.blur();
    location.hash = hash;
  }

  async function newNotebook(folder) {
    if (folder === here() && !page.id) { openMade("#/new"); return; }
    const nb = freshNotebook(undefined, folder, loadSettings());
    await work.saveNotebook(nb);
    openMade(`#/n/${nb.id}`);
  }

  // A file just made opens ready to be written in.
  async function newFile(folder) {
    const item = await things.newFile(folder);
    if (!item) return;
    if (item.kind === "file") asked = { what: "write", id: item.id };
    openMade(`#/${item.kind === "file" ? "f" : "n"}/${item.id}`);
  }

  async function newWebsite(folder) {
    const { id } = await things.newWebsite(folder);
    asked = { what: "write", id };
    openMade(`#/f/${id}`);
  }

  async function newFolder(folder) {
    const plan = await work.run(() => work.tree.planNewFolder(folder));
    view.openRows(folder);
    view.startRename(plan.item.id);
  }

  async function openAsNotebook(id) {
    try { location.hash = `#/n/${(await things.notebookFrom(id)).id}`; } catch (err) { toast(`${work.tree.get(id).name} couldn't be opened as a notebook: ${err.message}`, { timeout: 0 }); }
  }

  // The examples, a line on each. Choosing one makes a copy of it beside the
  // notebook on show, as New notebook makes one.
  function chooseExample() {
    const dialog = el("dialog", { class: "ask examples", "aria-labelledby": "examples-title" },
      el("h2", { id: "examples-title" }, "Start from an example"),
      el("p", {}, "Each opens as your own copy, ready to run and change."),
      el("ul", { class: "ruled" }, ...examples.map((s) => el("li", {},
        el("a", { class: "title", href: `#/start/${s.file}`, onclick: () => { dialog.close(); document.activeElement?.blur(); } }, s.title), el("span", { class: "desc" }, s.description)))),
      el("div", { class: "dialog-actions" }, el("button", { type: "button", onclick: () => dialog.close() }, "Cancel")));
    dialog.addEventListener("close", () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
  }

  // ---------------------------------------------------------------- adding from the computer

  // The folder the chosen files go in, and the one a .zip among them goes in,
  // as a folder of its own.
  let addTo = { folder: null, apart: null };
  function chooseFiles(folder, apart) {
    addTo = { folder, apart };
    upload.click();
  }
  upload.addEventListener("change", async () => {
    const files = chosenFiles(upload.files);
    upload.value = "";
    await add(files, addTo.folder, addTo.apart);
  });
  folderPicker.addEventListener("change", async () => {
    const folder = folderPicker.files.length ? [chosenFolder([...folderPicker.files])] : [];
    folderPicker.value = "";
    await add(folder, null, null);
  });

  // One notebook added on its own opens, since that is what it was added for,
  // and so does one file where the student has nothing of theirs open, as on
  // the welcome page. Otherwise the page stays as it is, and the column shows what came.
  async function add(given, folder, apart) {
    const { added, alone } = await bringIn(given, folder, apart);
    view.openRows(...added.flatMap(({ item, packed }) => (item.kind === "folder" ? [item.parent, item.id] : [item, ...packed].map((one) => one.parent))));
    if (added.length !== 1) return;
    const [{ item }] = added;
    if (item.kind === "folder") view.focusRow(item.id);
    else if (alone && item.kind === "notebook") location.hash = `#/n/${item.id}`;
    else if (alone && !page.id) location.hash = `#/f/${item.id}`;
  }

  dropPlaces({ tree: view.tree, top: workHead, here, move, add });

  // ---------------------------------------------------------------- keeping it all

  // A folder and all in it as one .zip, named for whoever hands it in. Gives
  // the file's name, or null if there was nothing to download.
  async function downloadFolder(folder, called) {
    if (!work.tree.inside(folder).length) { toast(`${called} is empty, so there is nothing to download yet.`); return null; }
    try {
      const blob = await folderZip(folder);
      const file = handInName([loadSettings().yourName, called, folder ? "" : new Date().toISOString().slice(0, 10)], ".zip");
      download(blob, file);
      return file;
    } catch (err) { toast(`${called} couldn't be downloaded: ${err.message}.`, { timeout: 0 }); return null; }
  }

  async function downloadOne(folder) {
    const file = await downloadFolder(folder, work.tree.folderName(folder));
    if (file) toast(`Downloaded ${file}.`);
  }

  // My work, all of it, with the day in its name.
  async function downloadAll() {
    const file = await downloadFolder(null, "My work");
    if (!file) return;
    keep(ALL_KEY, String(Date.now()));
    showAllLine();
    toast(`Downloaded ${file}. Add it to dewcode on any computer to bring all of My work back.`, { timeout: 9000 });
  }

  function showAllLine() {
    // Kept in a folder, the work is on the computer already: no reminder.
    const last = Number(localStorage.getItem(ALL_KEY)) || 0;
    const since = work.tree.inside(null).map((i) => i.updated || 0).filter((t) => t > last);
    const stale = !inUse() && since.length > 0 && Date.now() - Math.min(...since) > 7 * DAY;
    allLine.hidden = !work.tree.inside(null).length;   // nothing to download yet
    allLine.textContent = !stale ? `Last downloaded: ${ago(last)}` : last ? `Last downloaded: ${ago(last)}, changed since` : "Never downloaded, after a week of work";
    allButton.classList.toggle("stale", stale);
  }

  // ---------------------------------------------------------------- another name, another place, gone and back

  // A file on show that becomes a notebook opens as one.
  async function rename(id, name) {
    const opens = page.id === id && endingOf(name) === "ipynb";
    if (opens) wasLive = false;   // or its page would close, the file being gone
    const item = await things.rename(id, name);
    if (opens && item) location.hash = `#/n/${item.id}`;
  }

  async function chooseMove(id) {
    const folder = await things.chooseFolder(id);
    if (folder !== undefined) await move(id, folder);
  }

  async function move(id, folder) {
    if (!(await things.move(id, folder))) return;
    view.openRows(folder);
    view.focusRow(id);
  }

  // To Recently deleted, with Undo. A keyboard that was in the column goes on
  // from the row beside it, unless it has gone somewhere else by then.
  async function remove(id) {
    const item = work.tree.get(id);
    if (!item) return;
    const inColumn = () => root.contains(document.activeElement);
    const next = inColumn() ? view.besides(id) : null;
    const { count: inside } = await work.run(() => work.tree.planDelete(id));
    toast(`Deleted ${item.name}${inside ? `, with the ${count(inside, "thing")} in it` : ""}.`, { action: "Undo", onAction: () => putBack(id), timeout: 10000 });
    if (next && (inColumn() || document.activeElement === document.body)) view.focusRow(next);
  }

  async function putBack(id) {
    if (!work.tree.get(id)?.deleted) return;
    await work.run(() => work.tree.planPutBack(id));
    const { name, parent } = work.tree.get(id);
    view.openRows(parent);
    toast(`Put back ${name} in ${work.tree.folderName(parent)}.`);
    view.focusRow(id);
  }

  // Shows a thing in the column: its folders open, the column unfolded if it
  // was folded, and its row focused. "trash" shows Recently deleted.
  function reveal(id) {
    const item = work.tree.get(id);
    if (!item && id !== "trash") return;
    fold(false);
    view.openRows(!item || item.deleted ? "trash" : null, ...(item ? work.tree.wayTo(item.parent) : []).map((folder) => folder.id));
    view.focusRow(id);
  }

  // ---------------------------------------------------------------- what the pages call

  const column = {
    // What the page on show does when a heading is chosen, and when Download or
    // share is pressed. Each page sets its own.
    onHeading: null,
    onDownload: null,
    // A new page: its address and, as above, a shared notebook's name or the
    // notebook a file was opened from.
    show(route, { shared = null, from = null, site = null } = {}) {
      Object.assign(page, { route, id: /^#\/[nf]\//.test(route) ? route.slice(4) : null, shared, from, site });
      wasLive = false;
      column.onHeading = null;
      closeFeedback();
      if (route === "#/tour") helpButton.dataset.here = ""; else delete helpButton.dataset.here;
      view.newPage();
      draw();
    },
    // The notebook a file was opened from has gone.
    forgetFrom() { page.from = null; },
    setHeadings: view.setHeadings,
    mark: view.mark,
    makeRoom, here, runsIn, move, reveal, putBack, rename, notebookHandlers, fileHandlers,
    // The bar's ⋯ carries the foot while the column is folded.
    isFolded: () => root.hidden,
    footItems: (anchor) => [
      ...menuFrom("help", helpHandlers()).filter((i) => i?.id !== "find"),
      { id: "feedback", label: wordOf("feedback"), run: () => giveFeedback(anchor) },
    ],
    // Goes to a notebook and puts code in a cell of it.
    putIn(id, code) { asked = { what: { code }, id }; location.hash = `#/n/${id}`; },
    // What a page should do once it is up, if it was opened for that: show
    // Download or share… ("download"), be ready to "write" in, or put { code } in a cell.
    takeAsked(id) {
      if (asked?.id !== id) return null;
      const { what } = asked;
      asked = null;
      return what;
    },
  };

  // What Find and Show me reach in the column: its + and Help, and its foot.
  const wordmark = () => document.querySelector(".bar .wordmark");
  provide("column", {
    handlers: () => ({
      ...addHandlers(here()),
      ...helpHandlers(),
      feedback: { run: () => { fold(false); giveFeedback(feedbackButton); } },
      "download-all": { run: () => downloadAll() },
      start: { run: () => wordmark()?.click() },
      "keep-folder": { run: () => keepFolder(), when: () => canUseFolder(), word: () => keepWord() },
    }),
    openMenu(name) {
      const button = { add: addButton, help: helpButton }[name];
      if (!button) return false;
      fold(false);
      button.click();
      return true;
    },
    control(name) {
      if (name === "start") return wordmark();
      fold(false);
      return { feedback: feedbackButton, "download-all": allButton, "keep-folder": keepButton }[name] || null;
    },
  });
  return column;
}
