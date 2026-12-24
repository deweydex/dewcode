// The notebook page: the cells, its buttons in the bar and the sidebar; Download
// or share is download.js. main.js calls openNotebook() and later dispose().

import { Engine } from "./engine.js";
import { createEditor, insertAtCursor } from "./editor.js";
import { referenceView, KIND_FOR } from "./reference.js";
import { renderMarkdown, typeset, latexAsMarkdown } from "./markdown.js";
import { framePage, onePage, siteFiles, pageTitle } from "./webpage.js";
import { filledIn, oneFolderIn, PAGE_MOST } from "./pagefiles.js";
import { pathIn } from "./addresses.js";
import { pageZip } from "./handin.js";
import { openDownloadDialog } from "./download.js";
import { sanitize } from "./sanitize.js";
import { newCell, newId, getNotebook } from "./store.js";
import { bytesOf, fileNameOf, isLive, joinPath, joinPlans } from "./tree.js";
import * as work from "./work.js";
import { INTERACT, PY_MARKER, bytesToBase64, usedPictures } from "./formats.js";
import { CellsInFile, fileText } from "./fileview.js";
import { ACCENTS, loadSettings, updateSettings, resetSettings, onSettings } from "./settings.js";
import { el, icon, menu, toast, ask, download, slug } from "./ui.js";
import { headingsIn } from "./library.js";
import { installBarButton } from "./install.js";
import { offerOnce } from "./keep.js";
import { saver } from "./saver.js";
import { savedWords, onFolderChange, whereKept } from "./folder.js";
import { menuFrom, provide, wordOf } from "./actions.js";

export const KINDS = {
  python: { label: "Python", a: "a", runs: true },
  text: { label: "Text", a: "a", runs: false },
  sql: { label: "SQL", a: "an", runs: true },
  javascript: { label: "JavaScript", a: "a", runs: true },
  // A web page, from HTML, CSS and JavaScript. Shown as HTML/CSS while it had
  // two parts; with JavaScript as the third it is a Web cell again.
  web: { label: "Web", a: "a", runs: true },
};

// Pictures in text cells: past a megabyte one is drawn again smaller, and
// past five it is too large to keep.
const PICTURE_BIG = 1024 * 1024;
const PICTURE_MOST = 5 * 1024 * 1024;
const PICTURE_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/svg+xml": "svg" };

// The picture at most 1600 pixels across, as a JPEG on white, or null if that
// isn't smaller.
async function smaller(file) {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
    const g = canvas.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? blob : null;
  } catch {
    return null;
  }
}

// A name for a picture that no other picture in the cell has: from the file's
// own name, or "picture" for a pasted one, which browsers all call image.png.
function pictureName(cell, fileName, type) {
  const ext = PICTURE_TYPES[type] || "png";
  let base = (fileName || "").replace(/\.[^.]*$/, "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!base || base === "image") base = "picture";
  const taken = cell.attachments || {};
  let name = `${base}.${ext}`;
  for (let n = 2; name in taken; n++) name = `${base}-${n}.${ext}`;
  return name;
}

// mode: "own" (saved as it changes), "tour" or "shared" (changes are not kept).
// masthead, mastheadEnd: the bar's middle, for the name and the notebook's
// buttons, and its right end, for the sidebar button.
// library: the column on the left (library.js), which this fills with headings
// and lends Python to, so the files it adds go where Python sees them.
const sameCells = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// unsaved: the notebook as another page left it, with something in it that
// couldn't be saved, which this page goes on trying to save.
export function openNotebook({ main, masthead, mastheadEnd, notebook, mode = "own", unsaved = false, onCopy, library = null }) {
  const nb = notebook;
  // Pictures whose words were deleted last time go now, when no undo can want them.
  for (const cell of nb.cells) if (cell.kind === "text" && cell.attachments) { const used = usedPictures(cell); if (used) cell.attachments = used; else delete cell.attachments; }
  const views = new Map();          // cell id -> { root, editors, output, ... }
  let current = null;
  let runCounter = 0;
  let running = false;
  let stopAll = false;
  let variables = [];
  let disposed = false;
  let resting = false;              // a file is on show in this page's place (rest, below)
  const widgets = new Map();        // interact() widget id -> its controls, while Python has it
  let widgetCalls = 0;
  let file = null;                  // { cells, editor } while File view is up
  let pythonUsed = false;           // since Python last started, so a file run knows whether to start it again
  let changedModules = {};          // modules whose file has changed since Python read them: name -> { file, gone }
  const noticeAt = new Map();       // each of those a cell has used -> the cell that used it last

  // ------------------------------------------------------------ the engine

  // Python starts with a copy of the student's work and runs code in this
  // notebook's folder; what a cell changes there is kept (app/work.js). The
  // Tour and a shared notebook have no folder: their code runs at the top.
  const own = mode === "own";
  const engine = new Engine({
    onStatus: (text, state) => showStatus(text, state),
    onVariables: (vars) => { variables = vars; if (activeTab === "variables") renderSidebar(); },
    onRestart: () => { forgetWidgets(); noticeAt.clear(); modulesChanged({}); ipynbChanged = false; pythonUsed = false; },
    files: () => work.pythonFiles(own ? nb.id : null),
    onChanges: (changes) => work.fromPython(changes),
    onModules: (changed) => modulesChanged(changed),
  });
  work.usePython(engine, own ? nb : null);
  let ipynbChanged = false;  // since Python was last given this notebook's .ipynb
  // The folder this notebook's code runs in (null for /work), and what to
  // call the notebook when saying where it looked.
  const folderHere = () => (own ? work.tree.get(nb.id)?.parent ?? null : null);
  const whoRuns = () => (own ? nb.name : "This notebook");
  const runsAt = () => `${work.tree.pathOf(folderHere())}/`;
  // A string offers what is reachable from the folder; a row dragged in from
  // the column types its path from there (app/editor.js).
  const paths = {
    choices: (typed) => work.tree.pathChoices(typed, folderHere()),
    dropped: (id) => (isLive(work.tree.get(id)) ? work.tree.relativePath(id, folderHere()) : null),
  };
  engine.start().catch(() => {});

  // ------------------------------------------------------------ the title

  // The notebook's name is the page's title, above the cells, with where it
  // is kept under it. The bar keeps to what acts on the notebook.
  const nameInput = el("input", { class: "nb-name", value: nb.name, "aria-label": "Notebook name", spellcheck: "false", readonly: mode === "tour" ? "" : undefined });
  // The name is the notebook's file name in its folder, so it can't be one
  // already there; a name that can't be used is said under it, and let go
  // when the title is left.
  const nameNote = el("p", { class: "name-note", role: "alert", hidden: "" });
  let savedName = nb.name;   // the name as the store has it
  nameInput.addEventListener("input", () => {
    const wanted = nameInput.value.trim() || "Untitled notebook";
    const problem = own ? work.tree.nameProblem(wanted, "notebook", work.tree.get(nb.id)?.parent ?? null, nb.id) : null;
    nameNote.hidden = !problem;
    nameNote.textContent = problem || "";
    if (problem) { nameInput.setAttribute("aria-invalid", "true"); return; }
    nameInput.removeAttribute("aria-invalid");
    nb.name = wanted;
    document.title = `${nb.name} · dewcode`;
    library?.setName(nb.name);
    scheduleSave();
  });
  nameInput.addEventListener("keydown", (e) => { if (e.key === "Enter") nameInput.blur(); });
  nameInput.addEventListener("blur", () => {
    if (!nameNote.hidden) { nameInput.value = nb.name; nameNote.hidden = true; nameInput.removeAttribute("aria-invalid"); }
  });
  const savedNote = el("p", { class: "saved-note", "aria-live": "polite" }, mode === "own" ? savedWords(notebook.id) || "" : "");
  // Kept in a folder on the computer, it is saved once it is there.
  const offFolder = onFolderChange(() => keeper.saySaved());
  // Where the code runs, as a path, over the title: the folder code's own
  // paths start from.
  const whereLine = el("p", { class: "nb-where" }, el("code", { "data-tip": "The folder this notebook's code runs in" }, runsAt()));
  // The notebook as cells, or as one Python file: two ways to see the page
  // under it, so the switch is by the title.
  const viewButton = (toFile, label, tip) => el("button", { type: "button", "aria-pressed": String(!toFile), "data-tip": tip, onclick: () => setView(toFile) }, label);
  const viewSwitch = el("div", { class: "segmented view-switch", role: "group", "aria-label": "Show the notebook as" },
    viewButton(false, "Cells", "The notebook in cells"), viewButton(true, "File", "The whole notebook as one Python file"));
  const titleBlock = el("header", { class: "nb-head" }, el("div", { class: "nb-title" }, whereLine, el("h1", {}, nameInput), nameNote, mode === "own" ? savedNote : null), viewSwitch);
  // Renamed or deleted from the column, or from another tab.
  const offWork = work.onChange(() => {
    if (!own || deleted) return;
    const item = work.tree.get(nb.id);
    if (!item) return;
    if (item.deleted) { deleted = true; keeper.stop(); return; }
    whereLine.firstChild.textContent = runsAt();
    if (item.name !== savedName) {
      savedName = nb.name = item.name;
      if (document.activeElement !== nameInput) nameInput.value = item.name;
      if (!resting) sayName();
    }
    look();
  });
  function sayName() {
    document.title = `${nb.name} · dewcode`;
    library?.setName(nb.name);
  }

  // ------------------------------------------------------------ the notebook's buttons, in the bar

  // Python's chip: how Python is, in words while it is busy and as "Python"
  // once ready, and a menu with Restart Python and Restart and run all. The
  // status is announced from a line outside the button, so a screen reader
  // hears each change without the button being renamed under its focus.
  const statusDot = el("span", { class: "status-dot", "data-state": "busy" });
  const chipWord = el("span", { class: "chip-word" }, "Starting Python…");
  const statusLine = el("span", { class: "visually-hidden", role: "status" }, "Starting Python…");
  let pythonStatus = "Starting Python…";
  const pythonChip = el("button", { type: "button", class: "python-chip", "aria-haspopup": "menu", "aria-label": "Python: Starting Python…", "data-tip": "Starting Python…",
    onclick: (e) => pythonMenu(e.currentTarget) }, statusDot, chipWord, el("span", { class: "chip-caret", "aria-hidden": "true" }, "\u25be"));
  function showStatus(text, state) {
    pythonStatus = text;
    statusDot.dataset.state = state;
    chipWord.textContent = state === "ready" ? "Python" : text;
    pythonChip.dataset.tip = text;
    pythonChip.setAttribute("aria-label", `Python: ${text}`);
    statusLine.textContent = text;
  }
  // Run all becomes Stop while anything runs, and Run all again after.
  // In File view it is Run the file.
  const runAllButton = el("button", { type: "button", class: "run-all", onclick: () => runWhole() });
  function labelRunAll() {
    runAllButton.replaceChildren(icon(file ? "run" : "run-all"), file ? "Run the file" : wordOf("run-all"));
    runAllButton.dataset.tip = file ? "Start Python afresh and run the file, top to bottom" : "Run every cell, top to bottom";
  }
  labelRunAll();
  const stopButton = el("button", { type: "button", class: "stop", hidden: "", "data-tip": "Stop the code that is running", onclick: () => { stopAll = true; engine.stop(); } }, icon("stop"), "Stop");
  const moreButton = el("button", { type: "button", class: "quiet", "aria-label": "More for this notebook", "data-tip": "More for this notebook", "aria-haspopup": "menu", onclick: (e) => notebookMenu(e.currentTarget) }, icon("more"));
  // What opens the panel on the right sits at the right of the bar, above it:
  // a button for each of its parts, named for what it shows. The one whose
  // part is open stays pressed; pressing it again shuts the panel.
  const panelButton = (id, label, iconName, wordless) => el("button", {
    type: "button", class: wordless ? "quiet panel-button wordless" : "quiet panel-button", "aria-expanded": "false", "aria-controls": "sidebar",
    "data-panel": id, "data-tip": wordless ? label : undefined, "aria-label": wordless ? label : undefined, "data-word-tip": wordless ? undefined : "", onclick: () => togglePanel(id),
  }, icon(iconName), wordless ? null : el("span", { class: "bar-word" }, label));
  // Settings opens the panel too, from the bar's right end (library.js).
  const panelButtons = [panelButton("variables", wordOf("variables"), "variables"), panelButton("reference", wordOf("reference"), "book")];
  // Run all, Python's chip and ⋯: one group, which on a wide window starts
  // where the notebook's title starts (alignBar, below).
  const barTools = el("span", { class: "bar-tools", role: "toolbar", "aria-label": "This notebook" }, runAllButton, stopButton, pythonChip, moreButton);
  // Install sits left of the panel's buttons, outside the panel's width.
  const installSlot = document.getElementById("masthead-install");
  // Says where a cell moved to, for a screen reader; the page shows it already.
  const announcer = el("p", { class: "visually-hidden", "aria-live": "polite" });

  const cellsRoot = el("div", { class: "notebook", id: "cells" });
  const area = el("div", { class: "notebook-area" }, cellsRoot);
  const sidebar = el("aside", { class: "sidebar", id: "sidebar", hidden: "", "aria-label": "Sidebar" });
  const handle = sidebarHandle(sidebar);
  const workbench = el("div", { class: "workbench", "data-notebook": nb.id }, area, handle, sidebar, announcer);
  main.replaceChildren(workbench);
  takeBar();

  // The bar, the column and the browser's tab are this notebook's while it is
  // on show, and again when it comes back from a file (wake, below).
  function takeBar() {
    barTools.replaceChildren(runAllButton, stopButton, pythonChip, moreButton);
    masthead.replaceChildren(barTools, statusLine);
    installSlot?.replaceChildren(installBarButton());
    mastheadEnd.replaceChildren(panelButtons[0], panelButtons[1]);
    sayName();
    if (!library) return;
    library.onKeep = () => openKeepDialog();
    library.onHeading = (i) => goToHeading(i);
    library.onSettings = () => { openPanel("settings"); focusTab(sidebar); };
  }
  function leaveBar() {
    // A dialog or menu left open would sit over the next page and block it.
    for (const dialog of document.querySelectorAll("dialog")) { dialog.close(); dialog.remove(); }
    document.querySelector(".menu")?.remove();
    barTools.style.marginLeft = "";
    if (library) { library.onHeading = null; library.onKeep = null; library.onSettings = null; library.settingsShown(false); }
    mastheadEnd.replaceChildren();
    installSlot?.replaceChildren();
  }

  if (mode !== "own") {
    const words = mode === "tour"
      ? "This is the Tour of how dewcode works. Run and change anything; changes here aren't kept."
      : "Someone shared this notebook with you. Run and change anything; changes aren't kept until you make your own copy.";
    cellsRoot.append(el("div", { class: "read-only-note" }, el("span", {}, words),
      el("button", { type: "button", class: "primary", onclick: () => onCopy?.(nb) }, "Make my own copy")));
  }

  // ------------------------------------------------------------ saving

  let deleted = false;   // deleted from the column while open: never saved again
  const mark = newId();
  const newName = () => (nb.name === savedName ? null : nb.name);
  const keeper = saver({
    id: nb.id, name: () => nb.name, body: () => ({ cells: nb.cells, format: 1 }), holds: () => nb,
    say: (words) => { savedNote.textContent = words; }, saved: () => savedWords(nb.id),
    write: async (body) => {
      const name = newName();
      nb.written = await work.save(nb.id, body, { known: nb.written, by: mark, name });
      if (name) savedName = name;
    },
    atOnce: async (body) => { nb.written = await work.saveAtOnce(nb.id, body, { by: mark, name: newName() }); },
    done: () => {
      if (disposed) return;
      offerOnce();
      look();
    },
  });
  function scheduleSave() {
    ipynbChanged = true;
    if (own && !deleted) keeper.changed();
  }

  // Written by something else (another tab, code, the folder on the computer):
  // the cells that changed are drawn again where they are, and Python keeps
  // what it knows. Something typed here and not yet saved comes first, and so
  // does a cell that is running: the save after it finds the change, and both
  // are kept.
  async function look() {
    const behind = () => own && !disposed && !deleted && !keeper.pending() && !running && !widgetCalls && work.tree.get(nb.id)?.written !== nb.written;
    if (!behind()) return;
    const newer = await getNotebook(nb.id).catch(() => null);
    if (!newer || !behind()) return;
    nb.written = newer.written;
    if (sameCells(nb.cells, newer.cells)) return;
    const [asFile, at] = [!!file, window.scrollY];
    if (asFile) showCells();
    const mine = new Map(nb.cells.map((cell) => [cell.id, cell]));
    const focused = current && views.get(current.id)?.root.contains(document.activeElement);
    nb.cells = newer.cells.map((cell) => {
      const old = mine.get(cell.id);
      mine.delete(cell.id);
      if (!old) return cell;
      if (!sameCells(old, cell)) {
        dropView(old);
        for (const key of Object.keys(old)) delete old[key];
        Object.assign(old, cell);
      }
      return old;
    });
    for (const gone of mine.values()) { dropView(gone); modulesUsed(gone, []); }
    if (current && !nb.cells.includes(current)) current = null;
    layout();
    if (current) views.get(current.id).root.classList.add("current");
    if (asFile) showFile();
    else if (focused && current && document.activeElement === document.body) focusCell(current);
    if (!resting) window.scrollTo(0, at);
    ipynbChanged = true;
    keeper.sayNews("Changed somewhere else just now, and shown as it is.");
  }

  // ------------------------------------------------------------ JavaScript cells

  // One sandboxed frame per notebook, so JavaScript cells share their values
  // the way Python cells do, and none of them can reach this page or its storage.
  const jsFrame = el("iframe", { sandbox: "allow-scripts", hidden: "", title: "JavaScript cells", srcdoc: JS_FRAME });
  workbench.append(jsFrame);
  const jsReady = new Promise((resolve) => { jsFrame.addEventListener("load", resolve, { once: true }); });
  let jsWaiting = null;
  const webFrames = new Map();

  function onFrameMessage(e) {
    const data = e.data || {};
    if (e.source === jsFrame.contentWindow && data.dc === 1 && jsWaiting && data.id === jsWaiting.id) {
      if (data.kind === "done") { const w = jsWaiting; jsWaiting = null; w.resolve(data.ok); }
      else if (data.kind === "stream") w_out({ type: "stream", name: data.name, text: data.text });
      else if (data.kind === "result") w_out({ type: "display", data: { "text/plain": data.text } });
      else if (data.kind === "error") w_out({ type: "error", ename: "Error", text: data.text, hint: "" });
    }
    if (data.dcweb !== 1) return;
    for (const [id, frame] of webFrames) {
      if (e.source !== frame.contentWindow) continue;
      if (data.kind === "size" && resting) continue;  // hidden, a page has no size
      if (data.kind === "size") frame.style.height = `${Math.min(Math.max(data.h, 80), 900)}px`;
      // What the page prints, and its errors, show under it, as a
      // JavaScript cell's do. They belong to this run of the page only.
      else if (data.kind === "log" || data.kind === "error") {
        const output = views.get(id)?.output;
        if (!output) continue;
        if (data.kind === "log") appendOutput(output, { type: "stream", name: data.name, text: data.text });
        else appendOutput(output, { type: "error", ename: "Error", text: data.text, hint: "" });
      } else if (data.kind === "missing" || data.kind === "link") {
        const output = views.get(id)?.output;
        if (output) sayUnder(output, data, frame.tooBig);
      }
    }
  }
  const w_out = (o) => jsWaiting?.output(o);
  window.addEventListener("message", onFrameMessage);

  async function runJavaScript(cell, output) {
    await jsReady;
    const id = Math.random().toString(36).slice(2);
    return new Promise((resolve) => {
      jsWaiting = { id, resolve, output };
      jsFrame.contentWindow.postMessage({ dc: 1, id, code: cell.source }, "*");
    });
  }

  // The page, with the files it uses in it. What a cell above has just written
  // is in My work first, so its picture is there to show.
  async function renderWeb(cell, view) {
    await work.settled();
    const page = await filledIn(cell, folderHere(), { blank: true });
    if (disposed) return;
    const frame = el("iframe", { class: "web-frame", sandbox: "allow-scripts allow-modals", title: "Web cell page" });
    frame.srcdoc = framePage(page);
    frame.tooBig = page.tooBig;
    view.output.replaceChildren(frame, ...leftOut(page));
    webFrames.set(cell.id, frame);
  }

  // What a page names and couldn't be given, said under it.
  function leftOut(page) {
    const said = page.missing.map(missingOnPage);
    if (page.tooBig.length) {
      const names = page.tooBig.map((i) => i.name).join(", ");
      said.push(el("p", { class: "note" }, `Left out: ${names}. A page shown here can carry ${PAGE_MOST / 1024 / 1024} MB of files. Download the page as separate files and ${page.tooBig.length === 1 ? "it goes" : "they go"} too.`));
    }
    return said;
  }

  // What a page asks for as it runs: a file its JavaScript names, or a link
  // pressed. One too big to give it has been named already.
  function sayUnder(container, { kind, path, to }, tooBig) {
    if (kind === "missing" && typeof path === "string") {
      if (tooBig.includes(work.tree.resolve(path, folderHere()))) return;
      if (![...container.querySelectorAll("[data-path]")].some((box) => box.dataset.path === path)) container.append(missingOnPage({ path, folder: folderHere() }));
      return;
    }
    if (typeof to !== "string") return;
    const said = linkNote(to);
    const last = container.querySelector(".link-note");
    if (last) last.replaceWith(said); else container.append(said);
  }

  function linkNote(to) {
    const path = pathIn(to);
    if (path === null) {
      const web = /^(https?:)?\/\//i.test(to);
      return el("p", { class: "note link-note" }, "That link goes to ", web ? el("a", { href: to, target: "_blank", rel: "noopener" }, to) : to, ", outside this page, and can't be shown inside it.");
    }
    const there = work.tree.resolve(path, folderHere())?.kind === "file";
    return el("p", { class: "note link-note" }, "That link goes to ", el("code", {}, path), ". A Web cell shows one page, so links between pages don't work here. ",
      there ? "They do once you download the page as separate files, which takes that file too." : `There is no ${path} in My work, either.`);
  }

  // ------------------------------------------------------------ cells

  function cellNumber(cell) { return nb.cells.indexOf(cell) + 1; }

  function buildCell(cell) {
    const kind = KINDS[cell.kind];
    // Beside Run: the order it ran in, how long it took and when, or what
    // state it is in. The number keeps its own element; the words follow it.
    const countEl = el("span", { class: "cell-count" });
    const stateEl = el("span", { class: "run-state" });
    // The grip, to the left of the cell: drag it, or Tab to it and use the arrows.
    const grip = el("button", { type: "button", class: "cell-grip", "aria-label": `Move this ${kind.label} cell: drag it, or press the up and down arrows`, "data-tip": "Drag to move it", "data-key": "\u2191 \u2193" }, icon("grip"));
    grip.addEventListener("pointerdown", (e) => startDrag(cell, e));
    grip.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      moveCellTo(cell, nb.cells.indexOf(cell) + (e.key === "ArrowUp" ? -1 : 1));
      views.get(cell.id)?.grip.focus();
    });
    // The corner, at the cell's top right, inside it: its kind (a button that
    // changes it) and ⋯. Light on other cells, full strength on this one.
    const kindButton = el("button", { type: "button", class: "cell-kind", "aria-haspopup": "menu", "aria-label": `${kind.label} cell: change its kind`, "data-tip": "Change the kind of cell", onclick: (e) => kindMenu(cell, e.currentTarget) }, kind.label);
    const corner = el("div", { class: "cell-corner" });
    const notice = el("div", { class: "module-notice", "aria-live": "polite" });
    const output = el("div", { class: "output", "aria-live": "polite" });
    const meta = el("span", { class: "run-meta" }, countEl, stateEl);
    const clearButton = el("button", { type: "button", class: "quiet cell-clear", hidden: "", "data-tip": "Clear what the cell showed", onclick: () => { clearCell(cell); scheduleSave(); } }, "Clear");
    // Run sits under the code, at its left edge, where the hand already is
    // after typing. On other cells it is a hollow triangle; on this one, the
    // filled Run, with ▾ beside it for the cells above and below.
    const foot = kind.runs
      ? el("div", { class: "cell-foot" },
          el("span", { class: "run-group" },
            el("button", { type: "button", class: "run-button", "data-tip": "Run this cell", "data-key": "Shift+Enter", onclick: () => runCell(cell) }, icon("run"), el("span", { class: "run-word" }, "Run")),
            el("button", { type: "button", class: "run-more", "aria-label": "Run more", "aria-haspopup": "menu", "data-tip": "Run this with the cells above or below", onclick: (e) => runMenu(cell, e.currentTarget) }, el("span", { "aria-hidden": "true" }, "\u25be"))),
          meta,
          el("span", { class: "run-hint", "aria-hidden": "true" }, el("kbd", {}, "Shift+Enter"), " runs it and moves on"),
          clearButton)
      : null;
    // A text cell changes only from its Edit button, so its words can be
    // selected and copied like any page's. While it is being edited the
    // button reads Display, and shows the words written out again.
    const textButton = cell.kind === "text"
      ? el("button", { type: "button", class: "text-toggle", onclick: () => (views.get(cell.id).root.classList.contains("rendered") ? editText(cell) : displayText(cell)) }, "Display")
      : null;
    if (textButton) corner.append(textButton);
    corner.append(kindButton);
    corner.append(el("button", { type: "button", class: "cell-more", "aria-label": "More for this cell", "data-tip": "More for this cell", "aria-haspopup": "menu", onclick: (e) => cellMenu(cell, e.currentTarget) }, icon("more")));
    const body = el("div", { class: "cell-body" }, corner);
    const root = el("section", { class: "cell", "data-kind": cell.kind, "data-id": cell.id }, grip, body);
    const codeStub = el("button", { type: "button", class: "hidden-stub", onclick: () => setHidden(cell, "hideCode", false) }, "Show code");
    const outputStub = el("button", { type: "button", class: "hidden-stub", onclick: () => setHidden(cell, "hideOutput", false) }, "Show output");
    body.append(codeStub);
    const view = { root, corner, foot, notice, output, meta, countEl, stateEl, clearButton, grip, codeStub, outputStub, textButton, editors: [], prose: null };
    // Right-click on a cell's corner, foot or margin, or the menu key there,
    // opens its ⋯. In code and output the browser's own menu stays, for copy
    // and paste.
    const ownMenu = (target) => !target.closest(".cm-editor, .output, .prose, input, textarea, select");
    root.addEventListener("contextmenu", (e) => {
      if (!ownMenu(e.target)) return;
      e.preventDefault();
      setCurrent(cell);
      cellMenu(cell, corner.querySelector(".cell-more"));
    });
    root.addEventListener("keydown", (e) => {
      if (!(e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) || !ownMenu(e.target)) return;
      e.preventDefault();
      cellMenu(cell, corner.querySelector(".cell-more"));
    });

    const keys = {
      run: () => runCell(cell),
      runAndNext: () => { runCell(cell); focusNext(cell); },
      escape: cell.kind === "text" ? () => { if (!cell.source.trim()) return false; displayText(cell); return true; } : null,
    };
    const onFocus = () => setCurrent(cell);
    const complete = cell.kind === "python" ? (code, line, column) => engine.complete(code, line, column) : null;

    if (cell.kind === "web") buildWebParts(cell, view, body, keys, onFocus);
    else {
      const host = el("div", { class: "cell-editor" });
      body.append(host);
      const hints = { python: "Write Python here. Shift+Enter runs it and moves on.", text: "Write notes here. # makes a heading, **two stars** make bold, $x^2$ is maths, and a picture can be pasted in.", sql: "Write SQL here. Shift+Enter runs it and moves on.", javascript: "Write JavaScript here. Shift+Enter runs it and moves on." };
      const language = cell.kind === "text" ? "text" : cell.kind;
      view.editors.push(createEditor({ parent: host, doc: cell.source, language, keys, onFocus, complete, paths: cell.kind === "python" || cell.kind === "javascript" ? paths : null, pictures: cell.kind === "text" ? (file) => addPicture(cell, file) : null, hint: hints[cell.kind], onLayout: () => scheduleCorner(cell), onChange: (t) => { cell.source = t; edited(cell); } }));
    }
    if (cell.kind === "text") {
      // Clicking the words makes the cell the current one, and nothing more.
      // From the keyboard, Enter on the words edits them, as the button does.
      view.prose = el("div", { class: "cell-prose", tabindex: "0", role: "group", "aria-label": "Text, press Enter to edit" });
      view.prose.addEventListener("pointerdown", () => setCurrent(cell));
      view.prose.addEventListener("focus", () => setCurrent(cell));
      view.prose.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target === view.prose) { e.preventDefault(); editText(cell); } });
      body.append(view.prose);
    }
    body.append(...(foot ? [foot, notice] : []), output, outputStub);
    root.addEventListener("focusin", () => setCurrent(cell));
    views.set(cell.id, view);
    applyHidden(cell);
    if (cell.kind === "text") { if (cell.source.trim()) renderText(cell); }
    else renderOutputs(cell);
    showCount(cell);
    showModules(cell);
    return view;
  }

  // A Web cell's three parts, HTML, CSS and JavaScript, as tabs or side by
  // side (a setting, and the button beside the tabs). Each tab says how many
  // lines its part holds, so a part with code in it is never out of sight.
  const WEB_PARTS = [
    ["HTML", "html", "source", "HTML: what's on the page"],
    ["CSS", "css", "css", "CSS: how it looks"],
    ["JavaScript", "javascript", "js", "JavaScript: what the page does"],
  ];
  function buildWebParts(cell, view, body, keys, onFocus) {
    const tabs = el("div", { class: "web-tabs", role: "tablist", "aria-label": "The page's parts" });
    const panes = el("div", { class: "web-panes" });
    const tabButtons = [];
    const lines = (text) => (text?.trim() ? text.replace(/\n+$/, "").split("\n").length : 0);
    let active = 0;
    const show = (i, focus = false) => {
      active = i;
      tabButtons.forEach((b, j) => { b.setAttribute("aria-selected", String(j === i)); b.tabIndex = j === i ? 0 : -1; });
      [...panes.children].forEach((p, j) => p.classList.toggle("active", j === i));
      scheduleCorner(cell);
      if (focus) view.editors[i]?.focus();
      return view.editors[i];
    };
    WEB_PARTS.forEach(([label, language, field, hint], i) => {
      const id = `${cell.id}-${language}`;
      const count = el("span", { class: "web-lines" });
      const setCount = () => { const n = lines(cell[field]); count.textContent = n ? String(n) : ""; count.dataset.tip = n ? `${n} line${n === 1 ? "" : "s"}` : ""; };
      setCount();
      const tab = el("button", { type: "button", role: "tab", id: `tab-${id}`, "aria-controls": `pane-${id}`, onclick: () => show(i, true) }, label, count);
      tab.addEventListener("keydown", (e) => {
        const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!by) return;
        e.preventDefault();
        const next = (i + by + WEB_PARTS.length) % WEB_PARTS.length;
        show(next); tabButtons[next].focus();
      });
      tabButtons.push(tab);
      tabs.append(tab);
      const host = el("div", { class: "cell-editor" });
      panes.append(el("div", { class: "web-pane", id: `pane-${id}`, role: "tabpanel", "aria-labelledby": `tab-${id}` }, el("div", { class: "web-pane-label", "aria-hidden": "true" }, label), host));
      view.editors.push(createEditor({ parent: host, doc: cell[field] || "", language, keys, paths, onFocus: () => { onFocus(); if (active !== i) show(i); }, hint, onLayout: () => scheduleCorner(cell), onChange: (t) => { cell[field] = t; setCount(); edited(cell); } }));
    });
    // Tabs or side by side: a button in the corner, by the kind, as the
    // choice is about the whole cell. Side by side, each part is named over
    // its own box and the tabs go.
    const split = el("button", { type: "button", class: "web-view", onclick: () => updateSettings({ webView: loadSettings().webView === "split" ? "tabs" : "split" }) });
    const label = () => {
      const isSplit = loadSettings().webView === "split";
      const words = isSplit ? "Show as tabs" : "Side by side";
      split.replaceChildren(icon(isSplit ? "tabs" : "split"));
      split.setAttribute("aria-label", words);
      split.dataset.tip = isSplit ? "Show as tabs, one part at a time" : "Side by side: all three parts at once";
      scheduleCorner(cell);
    };
    label();
    view.syncWebView = label;
    view.corner.prepend(split);
    body.append(el("div", { class: "web-editors" }, el("div", { class: "web-bar" }, tabs), panes));
    show(0);
    view.showPart = (i) => show(i);
  }

  // A cell's corner is clear until the code or words under it reach it;
  // then it takes the colour behind it, so what runs under it fades out
  // rather than showing through the kind's name. Measured, as only the text's
  // own boxes say how far a line reaches.
  const cornersDue = new Set();
  let cornerFrame = 0;
  function scheduleCorner(cell) {
    cornersDue.add(cell.id);
    if (!cornerFrame) cornerFrame = requestAnimationFrame(() => {
      cornerFrame = 0;
      for (const id of cornersDue) { const view = views.get(id); if (view) checkCorner(view); }
      cornersDue.clear();
    });
  }
  function checkCorner(view) {
    const box = view.corner.getBoundingClientRect();
    if (!box.width || !view.root.isConnected) return;
    const range = document.createRange();
    let reached = false;
    let onActive = false;
    let below = box.bottom;
    for (const block of view.root.querySelectorAll(".cm-content, .cell-prose")) {
      for (const line of block.children) {
        const r = line.getBoundingClientRect();
        if (r.top >= box.bottom) break;
        if (r.bottom <= box.top || !r.width) continue;
        range.selectNodeContents(line);
        let here = false;
        for (const t of range.getClientRects()) {
          if (t.right > box.left && t.top < box.bottom && t.bottom > box.top) { here = true; below = Math.max(below, t.bottom); }
        }
        if (!here) continue;
        reached = true;
        if (line.classList.contains("cm-activeLine")) onActive = true;
      }
    }
    view.corner.classList.toggle("reached", reached);
    view.corner.classList.toggle("on-active", reached && onActive);
    // The corner is shorter than a line of code: its cover reaches down to
    // the foot of the lines it meets.
    view.corner.style.setProperty("--cover", `${Math.ceil(below - box.bottom)}px`);
  }

  function edited(cell) {
    if (cell.ran && !cell.stale) { cell.stale = true; showCount(cell); }
    if (cell.kind === "text") scheduleOutline();
    scheduleSave();
  }

  // What Run's row says about the cell: its number, then how long it took
  // and when, or that it changed since it ran, failed, or hasn't run. The
  // state is always in words as well as colour.
  function showCount(cell) {
    const view = views.get(cell.id);
    if (!view) return;
    const s = loadSettings();
    view.countEl.textContent = cell.count ? `[${cell.count}]` : "";
    view.countEl.classList.toggle("stale", !!cell.stale);
    const state = !KINDS[cell.kind].runs ? "" : cell.stale && cell.count ? "changed" : cell.ok === false ? "failed" : cell.count ? "ran" : "none";
    view.root.dataset.state = state;
    let words = "";
    if (state === "changed") words = "Changed since it ran";
    else if (state === "failed") words = "Failed";
    else if (state === "none") words = cell.outputs?.length ? "" : "Not run yet";
    else if (state === "ran") {
      const parts = [];
      if (s.runTimes && cell.ms != null && cell.kind !== "web") parts.push(formatMs(cell.ms));
      if (s.runWhen && cell.at) parts.push(`at ${new Date(cell.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
      words = parts.join(", ");
    }
    view.stateEl.textContent = words;
    view.stateEl.className = `run-state ${state}`;
    view.clearButton.hidden = !(cell.outputs?.length || cell.count);
    view.root.classList.toggle("failed", cell.ok === false);
  }

  function renderText(cell) {
    const view = views.get(cell.id);
    if (!cell.source.trim()) return;
    view.prose.innerHTML = renderMarkdown(cell.source, cell.attachments);
    typeset(view.prose).then(() => scheduleCorner(cell));
    scheduleOutline();
    view.root.classList.add("rendered");
    view.textButton.textContent = "Edit";
    scheduleCorner(cell);
  }

  // A picture pasted or dropped into a text cell is kept on the cell, under a
  // name of its own. One larger than a megabyte is drawn again, at most 1600
  // pixels across, so that the notebook stays quick to save and to send.
  async function addPicture(cell, file) {
    let blob = file;
    if (file.size > PICTURE_BIG && /^image\/(png|jpeg|webp)$/.test(file.type)) blob = (await smaller(file)) || file;
    if (blob.size > PICTURE_MOST) {
      toast(`That picture is too large to keep in a notebook (${(blob.size / 1048576).toFixed(1)} MB). A screenshot of the part that matters will fit.`, { timeout: 0 });
      return null;
    }
    const name = pictureName(cell, file.name, blob.type);
    cell.attachments = { ...(cell.attachments || {}), [name]: { [blob.type]: bytesToBase64(new Uint8Array(await blob.arrayBuffer())) } };
    if (blob !== file) toast("The picture was made smaller, to keep the notebook light.");
    edited(cell);
    return name;
  }

  function editText(cell) {
    const view = views.get(cell.id);
    view.root.classList.remove("rendered");
    view.textButton.textContent = "Display";
    view.editors[0].focus();
    scheduleCorner(cell);
  }

  // Display from the button, or Escape: write the words out and keep the keyboard on the
  // cell, on its words. An empty cell has nothing to show, so it stays open.
  function displayText(cell) {
    const view = views.get(cell.id);
    if (!cell.source.trim()) { view.editors[0].focus(); toast("Write something first: an empty text cell has nothing to display."); return; }
    renderText(cell);
    view.prose.focus();
  }

  function setCurrent(cell) {
    if (current === cell) return;
    if (current && current.kind === "text" && views.get(current.id)) renderText(current);
    if (current) views.get(current.id)?.root.classList.remove("current");
    current = cell;
    views.get(cell.id)?.root.classList.add("current");
  }

  function focusCell(cell) {
    const view = views.get(cell.id);
    if (!view) return;
    if (cell.kind === "text" && view.root.classList.contains("rendered")) { setCurrent(cell); view.prose.focus(); return; }
    if (cell.hideCode) { setCurrent(cell); view.codeStub.focus(); return; }
    view.editors[0].focus();
  }

  function focusNext(cell) {
    const i = nb.cells.indexOf(cell);
    let next = nb.cells[i + 1];
    if (!next) {
      // At the end, a new cell follows, as in Jupyter, but not after an empty
      // one: that would only add a second empty cell under the first.
      if (!cell.source.trim()) return;
      next = addCell(cell.kind === "text" ? "python" : cell.kind, i + 1);
    }
    focusCell(next);
    views.get(next.id)?.root.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  // ------------------------------------------------------------ the list of cells

  // The seam between cells: + the kind of the nearest code cell above it
  // (Python where there is none), + Text, and + more for the other kinds.
  // The first button never moves, so it always makes more of the same; Text
  // is never offered twice, as the cell above being text doesn't count.
  function seam(index) {
    const above = nb.cells.slice(0, index).reverse().find((c) => c.kind !== "text");
    const same = above?.kind || "python";
    const rest = Object.keys(KINDS).filter((kind) => kind !== same && kind !== "text");
    const add = (kind) => focusCell(addCell(kind, index));
    const s = el("div", { class: "seam", role: "group", "aria-label": "Add a cell here" });
    s.append(
      el("button", { type: "button", class: "add", onclick: () => add(same) }, `+ ${KINDS[same].label}`),
      el("button", { type: "button", class: "add", onclick: () => add("text") }, "+ Text"),
      el("button", { type: "button", class: "add add-more", "aria-haspopup": "menu", "data-tip": rest.map((kind) => KINDS[kind].label).join(", "),
        onclick: (e) => menu(e.currentTarget, rest.map((kind) => [KINDS[kind].label, () => add(kind)]), { align: "left" }) },
        "+ more", el("span", { "aria-hidden": "true" }, " \u25be")));
    return s;
  }

  function layout() {
    const keep = cellsRoot.querySelector(".read-only-note");
    const parts = [titleBlock];
    if (keep) parts.push(keep);
    // What is already in its place isn't touched: a web page that is taken out
    // and put back starts again, and the window can lose its place. A cell
    // that moves loses the keyboard, so it is given back.
    const held = cellsRoot.contains(document.activeElement) ? document.activeElement : null;
    const draw = () => {
      for (const child of [...cellsRoot.children]) if (!parts.includes(child)) child.remove();
      parts.forEach((part, i) => { if (cellsRoot.children[i] !== part) cellsRoot.insertBefore(part, cellsRoot.children[i] || null); });
      if (held?.isConnected && held !== document.activeElement) held.focus({ preventScroll: true });
    };
    if (file) {
      parts.push(views.get(fileCell.id).root);
      draw();
      scheduleOutline();
      return;
    }
    if (!nb.cells.length) {
      parts.push(el("div", { class: "empty-notebook" },
        el("p", {}, `An empty notebook. Your work saves itself ${whereKept()} as you go.`),
        el("div", { class: "actions" }, ...Object.entries(KINDS).map(([kind, { label }]) =>
          el("button", { type: "button", class: kind === "python" ? "primary" : undefined, onclick: () => focusCell(addCell(kind, 0)) }, `+ ${label}`)))));
    }
    nb.cells.forEach((cell, i) => {
      parts.push(seam(i));
      const { root } = views.get(cell.id) || buildCell(cell);
      root.setAttribute("aria-label", `${KINDS[cell.kind].label} cell, ${i + 1} of ${nb.cells.length}`);
      parts.push(root);
    });
    if (nb.cells.length) { const end = seam(nb.cells.length); end.classList.add("always"); parts.push(end); }
    draw();
    scheduleOutline();
  }

  // ------------------------------------------------------------ File view

  // The whole notebook as one Python file (fileview.js reads it back into
  // cells at every change). The file runs as a cell does and shows its output
  // under it, so it stands in for one here: fileCell isn't among nb.cells,
  // and what it showed isn't kept with the notebook.
  const fileCell = { id: "file", kind: "python", source: "", outputs: [] };
  let ranText = null;   // the file as it was when it last ran

  function buildFile() {
    const host = el("div", { class: "cell-editor" });
    const notice = el("div", { class: "module-notice", "aria-live": "polite" });
    const output = el("div", { class: "output", "aria-live": "polite" });
    const stateEl = el("span", { class: "run-state" });
    const clearButton = el("button", { type: "button", class: "quiet cell-clear", hidden: "", "data-tip": "Clear what the file showed", onclick: () => clearCell(fileCell) }, "Clear");
    const foot = el("div", { class: "cell-foot" },
      el("button", { type: "button", class: "run-button", "data-tip": "Start Python afresh and run the file", "data-key": "Shift+Enter", onclick: () => runFile() }, icon("run"), "Run the file"),
      el("span", { class: "run-meta" }, stateEl),
      el("span", { class: "run-hint", "aria-hidden": "true" }, "from the top, in a fresh Python"),
      clearButton);
    const skips = el("p", { class: "file-skips" });
    const root = el("section", { class: "cell current file-cell", "data-kind": "python", "aria-label": "The notebook as one Python file" },
      el("div", { class: "cell-body" }, host, foot, skips, notice, output));
    const view = { root, host, foot, skips, notice, output, stateEl, countEl: el("span"), clearButton, editors: [] };
    views.set(fileCell.id, view);
    showCount(fileCell);
    return view;
  }

  // Kinds a .py keeps as comments don't run in it, which is said before it runs.
  function showSkips() {
    const kinds = ["sql", "javascript", "web"].filter((kind) => nb.cells.some((c) => c.kind === kind)).map((kind) => KINDS[kind].label);
    const named = kinds.length > 1 ? `${kinds.slice(0, -1).join(", ")} and ${kinds.at(-1)}` : kinds[0];
    const { skips } = views.get(fileCell.id);
    skips.hidden = !kinds.length;
    skips.textContent = kinds.length ? `${named} cells are comments in a Python file, so running the file passes over them.` : "";
  }

  function fileEdited(text) {
    fileCell.source = text;
    nb.cells = file.cells.read(text);
    fileCell.stale = fileCell.ran && text !== ranText;
    showCount(fileCell);
    showSkips();
    scheduleOutline();
    scheduleSave();
  }

  function setView(toFile) {
    if (!!file === toFile) return;
    // The page stays where it is, unless its title has been scrolled past:
    // then it goes to the same place in the other view.
    const scrolled = titleBlock.getBoundingClientRect().bottom < barBottom();
    if (toFile) showFile(); else showCells();
    [...viewSwitch.children].forEach((b, i) => b.setAttribute("aria-pressed", String(!!i === toFile)));
    labelRunAll();
    if (activeTab === "reference") renderSidebar();
    announcer.textContent = toFile ? "Shown as one Python file." : "Shown as cells.";
    if (!scrolled) return;
    if (toFile) goToLine(file.editor.state.doc.lineAt(file.editor.state.selection.main.head).number - 1);
    else if (current) { views.get(current.id).root.scrollIntoView({ block: "start" }); focusCell(current); }
  }

  function showFile() {
    const was = current;
    if (current) views.get(current.id)?.root.classList.remove("current");
    current = null;
    const text = fileText(nb.cells);
    const view = views.get(fileCell.id) || buildFile();
    file = { cells: new CellsInFile(nb.cells) };
    file.editor = createEditor({ parent: view.host, doc: text, language: "python", label: "The notebook as one Python file", sections: PY_MARKER, paths,
      keys: { run: () => runFile(), runAndNext: () => runFile() }, complete: (code, line, column) => engine.complete(code, line, column),
      hint: "Write Python here. A line that starts # %% starts a new cell.", onChange: fileEdited });
    view.editors = [file.editor];
    fileCell.source = text;
    fileCell.stale = fileCell.ran && text !== ranText;
    showCount(fileCell);
    showSkips();
    layout();
    // The cursor waits at the cell that was being worked on.
    const place = was && file.cells.placeOf(was);
    if (place) file.editor.dispatch({ selection: { anchor: lineAt(place.body).from } });
  }

  function showCells() {
    const { cells, editor } = file;
    const at = cells.at(editor.state.doc.lineAt(editor.state.selection.main.head).number - 1);
    editor.destroy();
    views.get(fileCell.id).editors = [];
    file = null;
    // A cell the file changed is drawn again; the rest are as they were left.
    for (const { cell, source, css, js } of cells.were) {
      if (nb.cells.includes(cell) && cell.source === source && cell.css === css && cell.js === js) { showCount(cell); continue; }
      dropView(cell);
    }
    layout();
    if (at) setCurrent(at.cell);
  }

  const lineAt = (n) => { const { doc } = file.editor.state; return doc.line(Math.min(Math.max(n + 1, 1), doc.lines)); };
  const barBottom = () => document.querySelector(".masthead").getBoundingClientRect().bottom;
  const lineTop = (n) => file.editor.documentTop + file.editor.lineBlockAt(lineAt(n).from).top;

  // A line of the file (from 0), scrolled to a little under the bar, with the
  // cursor on it, or all of it selected. Lines far off are only roughly
  // measured until they are on the page, so it is placed again once they are.
  function goToLine(n, select = false) {
    const { from, to } = lineAt(n);
    file.editor.dispatch({ selection: select ? { anchor: from, head: to } : { anchor: from } });
    file.editor.focus();
    const place = () => { if (file) window.scrollBy(0, lineTop(n) - barBottom() - 32); };
    place();
    requestAnimationFrame(() => requestAnimationFrame(place));
  }

  // Under an error in the file, the way to its line: the output is at the
  // file's end, which can be a long way from it.
  function lineButton(text) {
    const at = [...text.matchAll(/File "([^"]*)", line (\d+)/g)].findLast((m) => m[1] === fileName());
    if (!at) return null;
    return el("p", { class: "missing-actions" }, el("button", { type: "button", onclick: () => goToLine(Number(at[2]) - 1, true) }, `Go to line ${at[2]}`));
  }

  const fileName = () => `${nb.name}.py`;

  async function runFile() {
    if (running) { toast("The code is still running. Wait for it, or press Stop."); return; }
    running = true;
    stopAll = false;
    syncStop();
    const view = views.get(fileCell.id);
    const text = fileCell.source;
    forgetWidgets(fileCell);
    modulesUsed(fileCell, []);
    fileCell.outputs = [];
    view.output.replaceChildren();
    view.root.classList.remove("failed");
    // The output is what a run is for: it is brought into sight.
    const show = () => { if (file && view.output.getBoundingClientRect().bottom > innerHeight - 48) view.foot.scrollIntoView({ block: "center" }); };
    show();
    let result = { ok: false, ms: 0 };
    try {
      if (pythonUsed) await restart();
      if (stopAll) collect(fileCell, { type: "error", ename: "Stopped", text: "Stopped.", hint: "" });
      else {
        pythonUsed = true;
        result = await engine.runFile({ code: text, filename: fileName(), own: ownIpynb() }, {
          onOutput: (o) => collect(fileCell, o),
          onInput: (prompt, answer) => askInput(fileCell, prompt, answer),
          onModules: (used) => modulesUsed(fileCell, used),
        });
      }
    } finally {
      running = false;
      syncStop();
    }
    if (result.ok && !fileCell.outputs.length) collect(fileCell, { type: "note", text: "The file ran and showed nothing. A file shows only what it is told to: a value on a line of its own, which a cell would show, needs print() here." });
    ranText = text;
    Object.assign(fileCell, { count: 1, at: Date.now(), ms: result.ms, ok: result.ok, ran: true, stale: fileCell.source !== text });
    showCount(fileCell);
    show();
  }

  // ------------------------------------------------------------ headings, for the column on the left

  let outline = [];                 // { cell, n (which heading in the cell), level, text }
  let outlineTimer = null;
  const outlineNow = () => nb.cells.filter((c) => c.kind === "text").flatMap((cell) => headingsIn(cell.source).map((h, n) => ({ cell, n, ...h })));
  function scheduleOutline() {
    if (!library) return;
    clearTimeout(outlineTimer);
    outlineTimer = setTimeout(() => {
      if (resting) return;
      outline = outlineNow();
      library.setHeadings(outline.map(({ level, text }) => ({ level, text })));
      markReading();
    }, 250);
  }

  // Where a heading is on the page: the heading itself in a text cell that
  // is showing its words, or else the top of its cell.
  function headingPlace(h) {
    const view = views.get(h.cell.id);
    if (!view) return null;
    if (view.root.classList.contains("rendered")) return view.prose.querySelectorAll("h1, h2, h3")[h.n] || view.root;
    return view.root;
  }

  const headingLine = (h) => { const p = file.cells.placeOf(h.cell); return p ? p.body + h.line : 0; };

  function goToHeading(i) {
    const h = outline[i];
    if (file) { if (h) { goToLine(headingLine(h)); library?.mark(i); } return; }
    const place = h && headingPlace(h);
    if (!place) return;
    place.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    setCurrent(h.cell);
    const view = views.get(h.cell.id);
    (view.root.classList.contains("rendered") ? view.prose : view.editors[0])?.focus({ preventScroll: true });
    library.mark(i);
  }

  // The heading being read: the last one above a line a little under the bar.
  let readingFrame = 0;
  function markReading() {
    if (resting) return;
    if (!library || !outline.length) { library?.mark(-1); return; }
    const line = barBottom() + 48;
    let at = -1;
    outline.forEach((h, i) => {
      const top = file ? lineTop(headingLine(h)) : headingPlace(h)?.getBoundingClientRect().top;
      if (top <= line) at = i;
    });
    library.mark(at);
  }
  const onScroll = () => { cancelAnimationFrame(readingFrame); readingFrame = requestAnimationFrame(markReading); };
  if (library) window.addEventListener("scroll", onScroll, { passive: true });

  function addCell(kind, index, source = "", extra = {}) {
    const cell = newCell(kind, source, kind === "web" ? { css: "", js: "", ...extra } : extra);
    nb.cells.splice(index, 0, cell);
    layout();
    scheduleSave();
    return cell;
  }

  // What the page made for a cell goes: it was deleted, or is to be drawn afresh.
  function dropView(cell) {
    views.get(cell.id)?.editors.forEach((v) => v.destroy());
    views.delete(cell.id);
    webFrames.delete(cell.id);
    forgetWidgets(cell);
  }

  function removeCell(cell) {
    const index = nb.cells.indexOf(cell);
    nb.cells.splice(index, 1);
    dropView(cell);
    modulesUsed(cell, []);
    if (current === cell) current = null;
    layout();
    scheduleSave();
    // The keyboard goes to the same button of the cell now in its place.
    const next = nb.cells[Math.min(index, nb.cells.length - 1)];
    (next ? views.get(next.id).root.querySelector(".cell-more") : cellsRoot.querySelector(".empty-notebook button"))?.focus({ preventScroll: true });
    toast(`${KINDS[cell.kind].label} cell deleted.`, { action: "Undo", onAction: () => { setView(false); nb.cells.splice(index, 0, cell); layout(); scheduleSave(); } });
  }

  function moveCell(cell, by) {
    if (moveCellTo(cell, nb.cells.indexOf(cell) + by)) focusCell(cell);
  }

  // Put a cell at place `to` (counted from 0) among the cells. False if it can't go there.
  function moveCellTo(cell, to) {
    const from = nb.cells.indexOf(cell);
    if (to < 0 || to >= nb.cells.length || to === from) return false;
    nb.cells.splice(from, 1);
    nb.cells.splice(to, 0, cell);
    layout();
    scheduleSave();
    announcer.textContent = `Moved to place ${to + 1} of ${nb.cells.length}.`;
    return true;
  }

  // Dragging a cell by its grip. The seam where it would land shows a line;
  // near the top or bottom of the window the page scrolls; Escape cancels.
  function startDrag(cell, e) {
    if (e.button !== 0 || nb.cells.length < 2) return;
    e.preventDefault();
    const grip = e.currentTarget;
    grip.setPointerCapture(e.pointerId);
    const root = views.get(cell.id).root;
    const from = nb.cells.indexOf(cell);
    const seams = [...cellsRoot.querySelectorAll(":scope > .seam")];
    let target = from;
    let y = e.clientY;
    let frame = 0;
    root.classList.add("dragging");
    document.body.classList.add("dragging-cell");

    function place() {
      target = nb.cells.length;
      for (let i = 0; i < nb.cells.length; i++) {
        const r = views.get(nb.cells[i].id).root.getBoundingClientRect();
        if (y < r.top + r.height / 2) { target = i; break; }
      }
      const stays = target === from || target === from + 1;
      seams.forEach((s, i) => s.classList.toggle("drop", !stays && i === target));
    }
    function scroll() {
      const edge = 72;
      const by = y < edge ? -(edge - y) / 3 : y > innerHeight - edge ? (y - innerHeight + edge) / 3 : 0;
      if (by) { window.scrollBy(0, by); place(); }
      frame = requestAnimationFrame(scroll);
    }
    const move = (ev) => { y = ev.clientY; place(); };
    const key = (ev) => { if (ev.key === "Escape") { target = from; end({ type: "cancel" }); } };
    function end(ev) {
      cancelAnimationFrame(frame);
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", end);
      grip.removeEventListener("pointercancel", end);
      document.removeEventListener("keydown", key);
      root.classList.remove("dragging");
      document.body.classList.remove("dragging-cell");
      seams.forEach((s) => s.classList.remove("drop"));
      if (ev.type === "pointerup" && target !== from && target !== from + 1) {
        moveCellTo(cell, target > from ? target - 1 : target);
        views.get(cell.id)?.grip.focus();
      }
    }
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", end);
    grip.addEventListener("pointercancel", end);
    document.addEventListener("keydown", key);
    place();
    frame = requestAnimationFrame(scroll);
  }

  function kindMenu(cell, anchor) {
    menu(anchor, Object.entries(KINDS).map(([kind, { label }]) =>
      [kind === cell.kind ? `${label}, as now` : label, () => changeKind(cell, kind), kind === cell.kind]), { align: "left" });
  }

  // A cell keeps its words when its kind changes; its output belonged to the
  // old kind, so it goes. A Web cell's CSS and JavaScript are kept in case it changes back.
  function changeKind(cell, kind) {
    const before = cell.kind;
    if (kind === before) return;
    dropView(cell);
    modulesUsed(cell, []);
    cell.kind = kind;
    if (kind === "web" && cell.css == null) cell.css = "";
    if (!KINDS[kind].runs) { delete cell.hideCode; delete cell.hideOutput; }
    Object.assign(cell, { outputs: [], count: null, ms: null, ok: undefined, stale: false, ran: false });
    layout();
    focusCell(cell);
    scheduleSave();
    toast(`Now ${KINDS[kind].a} ${KINDS[kind].label} cell.`, { action: "Undo", onAction: () => { setView(false); changeKind(cell, before); } });
  }

  function applyHidden(cell) {
    const view = views.get(cell.id);
    if (!view) return;
    view.root.classList.toggle("code-hidden", !!cell.hideCode);
    view.root.classList.toggle("output-hidden", !!cell.hideOutput);
    const count = (cell.source.match(/\n/g) || []).length + 1;
    view.codeStub.textContent = `Show code (${count} line${count === 1 ? "" : "s"})`;
    view.codeStub.hidden = !cell.hideCode;
    view.outputStub.hidden = !cell.hideOutput;
  }

  function setHidden(cell, key, hidden) {
    if (hidden) cell[key] = true;
    else delete cell[key];
    applyHidden(cell);
    scheduleSave();
    if (key === "hideCode" && !hidden) focusCell(cell);
    else if (hidden) views.get(cell.id)?.[key === "hideCode" ? "codeStub" : "outputStub"].focus();
  }

  function clearCell(cell) {
    forgetWidgets(cell);
    modulesUsed(cell, []);
    Object.assign(cell, { outputs: [], count: null, ms: null, ok: undefined, stale: false });
    renderOutputs(cell);
    showCount(cell);
    views.get(cell.id)?.root.classList.remove("failed");
  }

  function clearAllOutputs() {
    const saved = nb.cells.map((c) => [c, { outputs: c.outputs, count: c.count, ms: c.ms, ok: c.ok, stale: c.stale }]);
    nb.cells.forEach(clearCell);
    scheduleSave();
    toast("Every output cleared.", { action: "Undo", onAction: () => {
      for (const [c, was] of saved) { Object.assign(c, was); renderOutputs(c); showCount(c); }
      scheduleSave();
    } });
  }

  async function restartAndRunAll() {
    stopAll = true;
    await restart();
    await runAll();
  }

  // Restart, and the cells again from the first to this one: Python reads every
  // file as it now is, and has the names this cell needs when it gets to it.
  async function restartAndRunTo(cell) {
    stopAll = true;
    // The button is about to go: the keyboard stays with the cell.
    const { foot, codeStub } = views.get(cell.id);
    (cell.hideCode ? codeStub : foot.querySelector(".run-button")).focus();
    await restart();
    await runRange(0, nb.cells.indexOf(cell));
  }

  // What this notebook's page can do, for its menus, Find and Show me.
  function notebookHandlers() {
    const own = mode === "own" && library && work.tree.get(nb.id);
    const busy = !stopButton.hidden;
    const cells = () => !file;
    return {
      "run-all": { run: () => runWhole(), when: () => !busy, word: () => (file ? "Run the file" : wordOf("run-all")) },
      "file-view": { run: () => setView(!file), word: () => (file ? "Show as cells" : wordOf("file-view")) },
      "clear-all": { run: () => clearAllOutputs(), when: cells, disabled: () => !nb.cells.some((c) => c.outputs?.length || c.count) },
      "show-hidden": { run: () => showAllHidden(), when: () => cells() && nb.cells.some((c) => c.hideCode || c.hideOutput) },
      "copy-path": own ? library.pathHandlers(nb.id)["copy-path"] : null,
      "copy-full-path": own ? library.pathHandlers(nb.id)["copy-full-path"] : null,
      rename: { run: () => { nameInput.focus(); nameInput.select(); }, when: () => mode !== "tour" },
      duplicate: own ? { run: () => library.duplicate(nb.id) } : null,
      move: own ? { run: () => library.chooseMove(nb.id) } : null,
      download: { run: () => openKeepDialog() },
      delete: own ? { run: () => library.remove(nb.id) } : null,
      stop: { run: () => { stopAll = true; engine.stop(); }, when: () => busy },
      restart: { run: () => restart() },
      "restart-run-all": { run: () => restartAndRunAll(), when: () => cells() && !resting },
      variables: { run: () => openPanel("variables") },
      reference: { run: () => openPanel("reference") },
    };
  }

  function showAllHidden() {
    for (const c of nb.cells) { delete c.hideCode; delete c.hideOutput; applyHidden(c); }
    scheduleSave();
  }

  // What can be done to a cell, for its ⋯, its ▾ and Find.
  function cellHandlers(cell) {
    const i = () => nb.cells.indexOf(cell);
    const runs = () => !!KINDS[cell.kind].runs;
    const web = () => cell.kind === "web";
    const more = () => views.get(cell.id)?.corner.querySelector(".cell-more");
    return {
      "run-cell": { run: () => runCell(cell), when: runs },
      "run-above": { run: () => runRange(0, i()), when: runs },
      "run-below": { run: () => runRange(i(), nb.cells.length - 1), when: runs },
      clear: { run: () => { clearCell(cell); scheduleSave(); }, when: () => runs() && !views.get(cell.id)?.clearButton.hidden },
      "hide-code": { run: () => setHidden(cell, "hideCode", !cell.hideCode), when: runs, word: () => (cell.hideCode ? "Show code" : "Hide code") },
      "hide-output": { run: () => setHidden(cell, "hideOutput", !cell.hideOutput), when: runs, word: () => (cell.hideOutput ? "Show output" : "Hide output") },
      "open-page": { run: () => openPage(cell), when: web },
      "make-project": { run: () => makeProject(cell), when: web },
      "download-page": { run: () => askPageForm(cell), when: web },
      "copy-code": { run: () => copyCode(cell) },
      "add-below": { run: () => setTimeout(() => menu(more() || pythonChip, Object.entries(KINDS).map(([kind, { label }]) => [label, () => focusCell(addCell(kind, i() + 1))])), 0) },
      "duplicate-cell": { run: () => focusCell(addCell(cell.kind, i() + 1, cell.source, cell.kind === "web" ? { css: cell.css, js: cell.js || "" } : cell.attachments ? { attachments: structuredClone(cell.attachments) } : {})) },
      "move-up": { run: () => moveCell(cell, -1), disabled: () => i() === 0 },
      "move-down": { run: () => moveCell(cell, 1), disabled: () => i() === nb.cells.length - 1 },
      "delete-cell": { run: () => removeCell(cell) },
    };
  }

  // The bar's ⋯: the notebook's row menu, with what acts on the whole
  // notebook above it. With the column folded it also carries the column's
  // foot: Help's Tour and Keys, and Give feedback. (Settings is in the bar.)
  function notebookMenu(anchor) {
    const items = menuFrom("notebook", notebookHandlers());
    if (library?.isFolded()) items.push(null, ...library.footItems(anchor));
    menu(anchor, items);
  }

  function pythonMenu(anchor) {
    menu(anchor, [{ note: pythonStatus }, ...menuFrom("python", notebookHandlers())]);
  }

  // Running this cell with the ones above or below it, from the ▾ beside Run.
  function runMenu(cell, anchor) {
    menu(anchor, menuFrom("run", cellHandlers(cell)), { align: "left" });
  }

  // ⋯: what is done to a cell now and then. Running and clearing are by Run.
  function cellMenu(cell, anchor) {
    menu(anchor, menuFrom("cell", cellHandlers(cell)));
  }

  async function copyCode(cell) {
    const text = cell.kind === "web"
      ? [cell.source, cell.css?.trim() && `<style>\n${cell.css}\n</style>`, cell.js?.trim() && `<script>\n${cell.js}\n</script>`].filter(Boolean).join("\n\n")
      : cell.source;
    try { await navigator.clipboard.writeText(text); toast("Code copied."); } catch { toast("Copying didn't work. Select the code and copy it instead."); }
  }

  // The page full size in a tab of its own. It runs in a sandboxed frame, as
  // in the cell, so its script cannot reach dewcode or your notebooks. What it
  // couldn't be given, and where a link goes, is said along the tab's foot.
  async function openPage(cell) {
    const title = pageTitle(cell, nb.name);
    const tab = window.open("", "_blank");
    if (!tab) { toast("The new tab was blocked. Allow pop-ups for dewcode, or download the page instead."); return; }
    tab.opener = null;
    const page = await filledIn(cell, folderHere(), { blank: true });
    if (tab.closed) return;
    const doc = tab.document;
    doc.open();
    doc.write(`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%}body{display:flex;flex-direction:column}
iframe{flex:1;border:0;width:100%}#said{font:15px/1.5 system-ui,sans-serif;color:#1b2440;background:#f1f4f9;border-top:1px solid #d3ddec;padding:0 1rem;max-height:40%;overflow:auto}
#said:empty{display:none}#said button{display:none}#said p{margin:.5rem 0}</style>`);
    doc.close();
    doc.title = title;
    const frame = doc.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts allow-modals allow-forms");
    frame.setAttribute("title", title);
    frame.srcdoc = framePage(page, title);
    const said = doc.createElement("div");
    said.id = "said";
    said.setAttribute("role", "status");
    said.append(...leftOut(page));
    doc.body.append(frame, said);
    tab.addEventListener("message", (e) => {
      if (e.source === frame.contentWindow && e.data?.dcweb === 1 && (e.data.kind === "missing" || e.data.kind === "link")) sayUnder(said, e.data, page.tooBig);
    });
  }

  // The page as real files: a folder named after it, beside this notebook,
  // with index.html, style.css and script.js in it, and index.html opened. The
  // files the page uses stay where they are, and its paths go to them.
  async function makeProject(cell) {
    const title = pageTitle(cell, nb.name);
    const name = title.replace(/[\\/:*?"<>|\s]+/g, " ").replace(/^[. ]+|[. ]+$/g, "").slice(0, 60).trim() || "Website";
    const encoder = new TextEncoder();
    let index;
    try {
      const page = oneFolderIn(cell, folderHere());
      // The page gets its title in its head, so a cell that names it needs it there only.
      if (!/<html[\s>]/i.test(page.source)) page.source = page.source.replace(/<title[^>]*>[\s\S]*?<\/title>\s*/i, "");
      await work.run(() => {
        const folder = work.tree.planNewFolder(folderHere(), name);
        const files = siteFiles(page, title).map((f) => work.tree.planNewFile(folder.item.id, f.name, encoder.encode(f.text)));
        index = files[0].item.id;
        return joinPlans(folder, ...files);
      });
    } catch (err) { toast(`The project couldn't be saved (${err.message}).`, { timeout: 0 }); return; }
    location.hash = `#/f/${index}`;
  }

  // Download the page…: as one file or as three, chosen with one press.
  async function askPageForm(cell) {
    const form = await ask({
      title: "Download the page",
      body: [el("dl", { class: "ask-choices" },
        el("dt", {}, "One file (.html)"), el("dd", {}, "The page, with everything it uses inside it. It opens in any browser, and is easy to send."),
        el("dt", {}, "Separate files (.zip)"), el("dd", {}, "index.html, style.css and script.js, with any files the page uses, the way a website is kept."))],
      buttons: [{ label: "One file", value: "one" }, { label: "Separate files", value: "three" }, { label: "Cancel", value: "" }],
    });
    if (form) downloadPage(cell, form);
  }

  // A Web cell's page as files that open in any browser and can go on a
  // website: one index.html with everything inside, or index.html, style.css,
  // script.js and the files it uses in a .zip.
  async function downloadPage(cell, form) {
    const base = `${slug(nb.name) || "notebook"}-page-${cellNumber(cell)}`;
    const title = pageTitle(cell, nb.name);
    await work.settled();
    if (form === "one") {
      const page = await filledIn(cell, folderHere());
      download(new Blob([onePage(page, title)], { type: "text/html" }), `${base}.html`);
      if (page.tooBig.length) toast(`Too large to go inside the page: ${page.tooBig.map((i) => i.name).join(", ")}. Separate files take everything.`, { timeout: 0 });
      return;
    }
    const { blob, index } = await pageZip(cell, folderHere(), title);
    download(blob, `${base}.zip`);
    if (index.includes("/")) toast(`Once it is unzipped, the page is ${index}, since its code uses files outside its own folder.`);
  }

  // ------------------------------------------------------------ output

  function renderOutputs(cell) {
    const view = views.get(cell.id);
    if (!view) return;
    view.output.replaceChildren();
    for (const o of cell.outputs || []) appendOutput(view.output, o);
  }

  function appendOutput(container, o, cell = null) {
    if (o.type === "display" && o.data?.[INTERACT]) { container.append(widgetView(o, cell)); return; }
    if (o.type === "stream") {
      const last = container.lastElementChild;
      if (last && last.classList.contains("stream") && last.dataset.name === (o.name || "stdout")) { last.textContent += o.text; return; }
      container.append(el("pre", { class: "stream", "data-name": o.name || "stdout" }, o.text));
      return;
    }
    if (o.type === "note") { container.append(el("p", { class: "note" }, o.text)); return; }
    if (o.type === "error") {
      const box = el("div", { class: "error", role: "alert" }, el("pre", {}, o.text));
      if (o.hint) box.append(el("p", { class: "hint" }, o.hint));
      const line = file && container === views.get(fileCell.id).output ? lineButton(o.text) : null;
      if (line) box.append(line);
      const missing = missingFile(o);
      if (missing) box.append(missing);
      container.append(box);
      return;
    }
    if (o.type === "display") container.append(renderDisplay(o.data || {}));
  }

  // Under a FileNotFoundError, the plain account: where Python looked, and
  // where in My work something of that name is, with its path from here.
  // Python's own message stays above it, as it is.
  function missingFile(o) {
    if (o.ename && o.ename !== "FileNotFoundError") return null;
    const m = /No such file or directory: (['"])(.+?)\1/.exec(o.evalue || o.text || "");
    return m ? whereItIs(m[2]) : null;
  }

  // The same for a file a page names: from is the stylesheet or page in My
  // work that names it, if not the cell, and part and line where.
  function missingOnPage({ path, folder, from = null, part = null, line = null }) {
    const who = from ? work.tree.relativePath(from.id, folderHere()) : null;
    const box = el("div", { class: "error", role: "alert", "data-path": path });
    const item = work.tree.resolve(path, folder);
    if (item?.kind === "file") {
      box.append(el("div", { class: "missing" }, el("p", {}, "The page asked for ", el("code", {}, path),
        ", a name its JavaScript put together as it ran. A page here is given only the files named in full in its code: write the whole name in quotes somewhere in the JavaScript, in a list for example, and run it again.")));
    } else if (item) {
      box.append(el("div", { class: "missing" }, el("p", {}, "The page asked for ", el("code", {}, path), `, which is a ${item.kind}. A page can use files.`)));
    } else box.append(whereItIs(path, { folder, who: who || "The page", from: who || whoRuns(), counts: "a website" }) || el("p", {}, path));
    if (part) box.querySelector("p").append(` It is named in ${from ? who : `the ${part}`}, line ${line}.`);
    return box;
  }

  function whereItIs(wanted, { folder = folderHere(), who = whoRuns(), from = who, counts = "Python" } = {}) {
    const cut = wanted.lastIndexOf("/") + 1;
    const base = wanted.slice(cut);
    if (!base) return null;
    const looked = joinPath(work.tree.pathOf(folder), wanted.slice(0, cut));
    const into = work.tree.folderAt(wanted.slice(0, cut), folder);
    const found = work.tree.named(base).filter((i) => i.kind !== "folder" && !(into !== undefined && i.parent === into && fileNameOf(i) === base));
    const box = el("div", { class: "missing" });
    const code = (text) => el("code", {}, text);
    // C:\Users\Sam\cat.png is a place on one computer, not in My work.
    const outside = /^[a-z]:\//i.test(wanted);
    const said = el("p", {}, `${who} looked for `, code(base), " in ", code(outside ? wanted.slice(0, cut) : looked), outside ? ", a folder on one computer that code here can't reach" : "");
    box.append(said);
    if (!found.length) {
      said.append(`, and there is nothing called ${base} in My work. Add it with + at the top of the column, or drag it there from your computer.`);
      return box;
    }
    const copy = (path) => el("button", { type: "button", class: "quiet", onclick: async (e) => {
      try { await navigator.clipboard.writeText(path); e.currentTarget.textContent = "Copied"; } catch { e.currentTarget.textContent = "Select and copy"; }
    } }, "Copy that path");
    const pathFrom = (item) => [`From ${from}, its path is `, code(`"${work.tree.relativePath(item.id, folder)}"`), "."];
    const capitals = (item) => (fileNameOf(item) === base ? [] : [` Its name is `, code(fileNameOf(item)), `: the capitals differ, and ${counts} counts them.`]);
    if (found.length === 1) {
      const item = found[0];
      said.append(", but it is in ", code(`${work.tree.pathOf(item.parent)}/`), ".", ...capitals(item), " ", ...pathFrom(item));
      const actions = el("p", { class: "missing-actions" }, copy(work.tree.relativePath(item.id, folder)));
      // Moved to where the code looked, if that folder is there.
      if (into !== undefined && library && own) {
        actions.append(el("button", { type: "button", class: "quiet", onclick: async () => {
          await library.move(item.id, into);
          if (work.tree.get(item.id)?.parent === into) box.replaceChildren(el("p", {}, `Moved ${fileNameOf(work.tree.get(item.id))} to `, code(`${work.tree.pathOf(into)}/`), ". Run it again."));
        } }, "Move it here"));
      }
      box.append(actions);
      return box;
    }
    said.append(`. There are ${found.length} things called ${base} elsewhere in My work:`);
    box.append(el("ul", {}, ...found.slice(0, 5).map((item) => el("li", {}, "In ", code(`${work.tree.pathOf(item.parent)}/`), ".", ...capitals(item), " ", ...pathFrom(item), " ", copy(work.tree.relativePath(item.id, folder))))));
    return box;
  }

  // ------------------------------------------------------------ a changed module

  // Python reads a module's file once, so a file changed since then is an old
  // version at work, which Python never says. It is said here, under the last
  // cell to use the module: one notice for each, which moves to the next cell
  // that uses it, so it is where the student is looking and in one place only.
  // It goes when Python restarts, when the file is what Python read once more,
  // and when its cell is cleared.
  function modulesChanged(changed) {
    changedModules = changed;
    for (const name of noticeAt.keys()) if (!changed[name]) noticeAt.delete(name);
    showNotices();
  }

  function modulesUsed(cell, used) {
    for (const [name, at] of noticeAt) if (at === cell) noticeAt.delete(name);
    for (const name of used) noticeAt.set(name, cell);
    showNotices();
  }

  function showNotices() {
    for (const cell of nb.cells) showModules(cell);
    showModules(fileCell);
  }

  function showModules(cell) {
    const notice = views.get(cell.id)?.notice;
    if (!notice) return;
    const names = [...noticeAt].filter(([, at]) => at === cell).map(([name]) => name).sort();
    // Drawn again only when it says something else, so a screen reader
    // doesn't hear it twice.
    const says = JSON.stringify(names.map((name) => changedModules[name]));
    if (notice.dataset.says === says) return;
    notice.dataset.says = says;
    const list = (files) => files.flatMap((file, i) => [i === 0 ? "" : i === files.length - 1 ? " and " : ", ", el("code", {}, file)]);
    const files = (gone) => names.map((name) => changedModules[name]).filter((m) => m.gone === gone).map((m) => m.file);
    const old = files(false);
    const lost = files(true);
    const run = cell === fileCell ? "this run" : "this cell";
    const box = el("div", {});
    if (old.length) {
      const [has, them, version] = old.length === 1 ? ["has", "it", "version"] : ["have", "them", "versions"];
      box.append(el("p", {}, ...list(old), ` ${has} changed since Python read ${them}, so ${run} used the old ${version}. `,
        el("span", { class: "why" }, "Python reads a file once, the first time it is imported, and keeps that copy until it restarts.")));
    }
    if (lost.length) box.append(goneNotice(lost, list, run));
    if (old.length) {
      box.append(cell === fileCell
        ? el("button", { type: "button", onclick: () => runFile() }, icon("restart"), "Run the file")
        : el("button", { type: "button", "data-tip": "Start Python afresh, then run each cell from the top down to this one", onclick: () => restartAndRunTo(cell) }, icon("restart"), "Restart and run to here"));
    }
    notice.replaceChildren(...(names.length ? [box] : []));
  }

  // A module whose file was moved, renamed or deleted works until Python
  // restarts. A button to restart would only take the working copy away, so
  // there is none: the words say where the file went.
  function goneNotice(files, list, run) {
    const [copy, them] = files.length === 1 ? ["copy", "it"] : ["copies", "them"];
    const p = el("p", {}, "Python can't find ", ...list(files), ` now. ${run[0].toUpperCase()}${run.slice(1)} used the ${copy} it read before, and importing ${them} will fail once Python restarts.`);
    for (const file of files) {
      const base = file.split("/").pop();
      const [there, ...others] = base === "__init__.py" ? [] : work.tree.named(base).filter((i) => i.kind === "file");
      if (there && !others.length) p.append(" ", el("code", {}, base), " is in ", el("code", {}, `${work.tree.pathOf(there.parent)}/`), ".");
      else if (!there && [...work.tree.items.values()].some((i) => i.deleted && i.name === base)) p.append(" ", el("code", {}, base), " is in Recently deleted, where Put back returns it.");
    }
    return p;
  }

  function renderDisplay(data) {
    if (data["text/html"]) { const d = el("div", { class: "rich" }); d.innerHTML = sanitize(data["text/html"]); return d; }
    for (const mime of ["image/png", "image/jpeg"]) {
      if (data[mime]) return el("img", { src: `data:${mime};base64,${data[mime].replace(/\s/g, "")}`, alt: data["text/plain"] ? `Picture: ${data["text/plain"].slice(0, 80)}` : "A picture from the cell" });
    }
    if (data["image/svg+xml"]) return el("img", { src: `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(data["image/svg+xml"])))}`, alt: "A drawing from the cell" });
    if (data["text/markdown"]) { const d = el("div", { class: "rich cell-prose" }); d.innerHTML = renderMarkdown(data["text/markdown"]); typeset(d); return d; }
    if (data["text/latex"]) { const d = el("div", { class: "rich cell-prose" }); d.innerHTML = renderMarkdown(latexAsMarkdown(data["text/latex"])); typeset(d); return d; }
    return el("pre", { class: "result" }, data["text/plain"] ?? "");
  }

  // Keep an output, joining a run of print() text into one, as Jupyter does.
  function keep(outputs, o) {
    const last = outputs[outputs.length - 1];
    if (o.type === "stream" && last && last.type === "stream" && last.name === o.name) last.text += o.text;
    else outputs.push(o);
  }

  function collect(cell, o) {
    if (o.widget != null && widgets.has(o.widget)) { widgets.get(o.widget).receive(o); return; }
    const { id: _id, widget: _widget, ...output } = o;
    keep(cell.outputs, output);
    const view = views.get(cell.id);
    if (view) appendOutput(view.output, output, cell);
  }

  // ------------------------------------------------------------ interact()

  // The controls interact() asked for, and what its function last showed under
  // them. `cell` is null for outputs drawn from a saved notebook: Python no
  // longer has the function, so the controls are shown but cannot be used.
  function widgetView(o, cell) {
    const spec = o.data[INTERACT];
    o.widgetOutputs ||= [];
    const out = el("div", { class: "widget-output" });
    for (const x of o.widgetOutputs) appendOutput(out, x);
    const fields = [];
    const controls = el("div", { class: "widget-controls" });
    const uid = `w${Math.random().toString(36).slice(2, 8)}`;

    for (const [i, c] of spec.controls.entries()) {
      const id = `${uid}-${i}`;
      if (c.kind === "int" || c.kind === "float") {
        const places = c.kind === "float" ? decimals(c.step) : 0;
        const field = el("input", { type: "range", id, min: c.min, max: c.max, step: c.step, value: c.value });
        const shown = el("output", { for: id }, Number(c.value).toFixed(places));
        field.addEventListener("input", () => { c.value = field.valueAsNumber; shown.textContent = field.valueAsNumber.toFixed(places); changed(); });
        controls.append(el("div", { class: "control" }, el("label", { for: id }, c.label), field, shown));
        fields.push(field);
      } else if (c.kind === "select") {
        const field = el("select", { id }, ...c.options.map((label, n) => el("option", { value: String(n) }, label)));
        field.value = String(c.value);
        field.addEventListener("change", () => { c.value = Number(field.value); changed(); });
        controls.append(el("div", { class: "control" }, el("label", { for: id }, c.label), field));
        fields.push(field);
      } else if (c.kind === "check") {
        const field = el("input", { type: "checkbox", id });
        field.checked = !!c.value;
        field.addEventListener("change", () => { c.value = field.checked; changed(); });
        controls.append(el("div", { class: "control check" }, field, el("label", { for: id }, c.label)));
        fields.push(field);
      } else {
        const field = el("input", { type: "text", id, value: c.value, placeholder: c.placeholder || "", autocomplete: "off", spellcheck: "false" });
        field.addEventListener("input", () => { c.value = field.value; changed(); });
        field.addEventListener("keydown", (e) => { if (e.key === "Enter" && spec.manual) { e.preventDefault(); update(); } });
        controls.append(el("div", { class: "control" }, el("label", { for: id }, c.label), field));
        fields.push(field);
      }
    }
    if (spec.manual) {
      // The cell has its own Run button, so this one says whose it is to a screen reader.
      const name = spec.manual_name || "Run";
      const button = el("button", { type: "button", class: "primary", "aria-label": name === "Run" ? `Run ${spec.function}` : name, onclick: () => update() }, icon("run"), name);
      controls.append(el("div", { class: "control" }, button));
      fields.push(button);
    }
    const note = el("p", { class: "note widget-note", hidden: "" }, "Run the cell to use these controls.");
    const root = el("div", { class: "widget", role: "group", "aria-label": `Controls for ${spec.function}` }, controls, note, out);

    let busy = false;
    let again = false;
    let fresh = false;   // the last call's output is still shown, until the new one starts
    let live = !!cell;

    function values() { return Object.fromEntries(spec.controls.map((c) => [c.name, c.value])); }
    function changed() { scheduleSave(); if (!spec.manual) update(); }
    function clearIfFresh() { if (fresh) { out.replaceChildren(); o.widgetOutputs = []; fresh = false; } }

    function receive(x) {
      clearIfFresh();
      const { id: _id, widget: _widget, ...output } = x;
      keep(o.widgetOutputs, output);
      appendOutput(out, output);
    }

    // A slider dragged quickly changes many times a second. One call runs at a
    // time; changes made meanwhile are gathered into one more call at the end.
    async function update() {
      if (!live) return;
      if (busy) { again = true; return; }
      busy = true;
      fresh = true;
      widgetCalls++;
      syncStop();
      root.setAttribute("aria-busy", "true");
      try {
        await engine.callWidget(spec.id, values(), { onOutput: receive, onInput: (prompt, answer) => askInput(cell, prompt, answer), onModules: (used) => modulesUsed(cell, used) });
      } finally {
        busy = false;
        widgetCalls--;
        syncStop();
        root.removeAttribute("aria-busy");
      }
      clearIfFresh();
      scheduleSave();
      if (again) { again = false; update(); }
    }

    function disable() {
      live = false;
      again = false;
      for (const field of fields) field.disabled = true;
      note.hidden = false;
      root.classList.add("stale");
    }

    if (live) widgets.set(spec.id, { cell, receive, disable });
    else disable();
    return root;
  }

  function decimals(step) {
    const text = String(step);
    if (text.includes("e-")) return Number(text.split("e-")[1]);
    return text.includes(".") ? text.split(".")[1].length : 0;
  }

  // Controls whose function Python no longer has: after Restart, or when their
  // cell runs again or is cleared or deleted.
  function forgetWidgets(cell = null) {
    for (const [id, widget] of widgets) {
      if (cell && widget.cell !== cell) continue;
      widget.disable();
      widgets.delete(id);
    }
  }

  function syncStop() {
    const busy = running || widgetCalls > 0;
    if (busy === !stopButton.hidden) return;
    // The keyboard stays on whichever of the two is showing.
    const had = document.activeElement === runAllButton || document.activeElement === stopButton;
    stopButton.hidden = !busy;
    runAllButton.hidden = busy;
    if (had) (busy ? stopButton : resting ? pythonChip : runAllButton).focus();
  }

  function askInput(cell, prompt, answer) {
    askIn(views.get(cell.id).output, prompt, (value) => {
      collect(cell, { type: "stream", name: "stdout", text: `${prompt}${value}\n` });
      answer(value);
    });
  }

  // ------------------------------------------------------------ running

  async function runCell(cell) {
    if (cell.kind === "text") { renderText(cell); return true; }
    if (running) { toast("A cell is still running. Wait for it, or press Stop."); return false; }
    running = true;
    syncStop();
    const view = views.get(cell.id);
    forgetWidgets(cell);
    modulesUsed(cell, []);
    cell.outputs = [];
    view.output.replaceChildren();
    view.root.classList.remove("failed");
    let ok = true;
    let ms = 0;
    const started = performance.now();
    try {
      if (cell.kind === "web") { await renderWeb(cell, view); }
      else if (cell.kind === "javascript") { ok = await runJavaScript(cell, (o) => collect(cell, o)); ms = Math.round(performance.now() - started); }
      else {
        pythonUsed = true;
        const result = await engine.run({ kind: cell.kind, code: cell.source, number: cellNumber(cell), own: ownIpynb() }, {
          onOutput: (o) => collect(cell, o),
          onInput: (prompt, answer) => askInput(cell, prompt, answer),
          onModules: (used) => modulesUsed(cell, used),
        });
        ok = result.ok; ms = result.ms;
      }
    } finally {
      running = false;
      syncStop();
    }
    cell.count = ++runCounter;
    cell.at = Date.now();
    cell.ms = ms;
    cell.ok = ok;
    cell.ran = true;
    cell.stale = false;
    showCount(cell);
    scheduleSave();
    return ok;
  }

  // Code that reads this notebook's own .ipynb finds it as it is now.
  function ownIpynb() {
    if (!own || !ipynbChanged || deleted) return null;
    ipynbChanged = false;
    return { path: work.tree.pathOf(nb.id), bytes: bytesOf({ kind: "notebook", name: nb.name }, nb) };
  }

  async function runRange(from, to) {
    stopAll = false;
    for (let i = from; i <= to && i < nb.cells.length; i++) {
      const cell = nb.cells[i];
      if (!KINDS[cell.kind].runs) { if (cell.kind === "text") renderText(cell); continue; }
      const ok = await runCell(cell);
      if (!ok || stopAll) break;
    }
  }

  function runAll() { return runRange(0, nb.cells.length - 1); }
  function runWhole() { return file ? runFile() : runAll(); }

  async function restart() {
    showStatus("Starting Python again…", "busy");
    runCounter = 0;
    file?.cells.allStale();
    for (const cell of nb.cells) { if (cell.count) { cell.stale = true; showCount(cell); } }
    await engine.restart();
  }

  // ------------------------------------------------------------ sidebar

  // Files are in the column on the left, with the notebooks.
  let activeTab = "variables";
  const TABS = [["variables", "Variables"], ["reference", "Reference"], ["settings", "Settings"]];
  // The Reference is built once and kept, so its search and scroll survive
  // switching tabs. It opens on the language of the cell being worked on,
  // until the reader chooses one.
  let reference = null;
  let referenceChosen = false;
  const REFERENCE_FOR = { python: "python", sql: "sql", javascript: "javascript", web: "web" };

  function toggleSidebar(force) {
    const open = force ?? sidebar.hidden;
    sidebar.hidden = !open;
    handle.hidden = !open;
    showPressed();
    if (open) renderSidebar();
  }

  function togglePanel(id) {
    if (!sidebar.hidden && activeTab === id) { toggleSidebar(false); return; }
    openPanel(id);
    focusTab(sidebar);
  }

  function showPressed() {
    for (const b of panelButtons) b.setAttribute("aria-expanded", String(!sidebar.hidden && b.dataset.panel === activeTab));
    if (!resting) library?.settingsShown(!sidebar.hidden && activeTab === "settings");
  }

  function openPanel(id) {
    activeTab = id;
    toggleSidebar(true);
  }

  function renderSidebar() {
    if (sidebar.hidden || resting) return;
    drawSidebar(sidebar, { tabs: TABS, active: activeTab, close: () => toggleSidebar(false),
      show: (id) => { activeTab = id; showPressed(); renderSidebar(); },
      fill: { variables: renderVariables, reference: renderReference, settings: renderSettings }[activeTab] });
  }

  function renderVariables(panel) {
    if (!variables.length) { panel.append(el("p", { class: "panel-note" }, "Names your code makes appear here after a cell runs.")); return; }
    const table = el("table", { class: "var-table" });
    for (const v of variables) table.append(el("tr", {}, el("td", {}, v.name), el("td", {}, el("div", { class: "type" }, v.type), el("div", { class: "value" }, v.value))));
    panel.append(table);
  }

  function renderReference(panel) {
    const follow = REFERENCE_FOR[current?.kind] || "python";
    if (!reference) {
      reference = referenceView({ language: follow, onLanguage: () => { referenceChosen = true; }, insert: insertExample });
    } else if (!referenceChosen) {
      reference.setLanguage(follow);
    }
    panel.classList.add("reference-panel");
    panel.append(reference);
  }

  // An example from the Reference goes into the cell being worked on when it
  // is the right kind (CSS into a Web cell's CSS box), or else into a new
  // cell below it. Returns what happened, for a screen reader.
  function insertExample({ code, lang, block }) {
    const kind = KIND_FOR[lang];
    if (!kind) return "";
    if (file && kind === "python") { insertAtCursor(file.editor, code, { block }); return "Put in the file."; }
    setView(false);  // the other kinds would be comments in the file
    // A JavaScript example goes into the JavaScript tab of the Web cell
    // being worked on, where it can reach that cell's page.
    if (lang === "javascript" && current?.kind === "web" && views.get(current.id)) {
      const cell = current;
      if (cell.hideCode) setHidden(cell, "hideCode", false);
      insertAtCursor(views.get(cell.id).showPart(2), code, { block });
      return "Put in this Web cell's JavaScript.";
    }
    if (current && current.kind === kind && views.get(current.id)) {
      const cell = current;
      if (cell.hideCode) setHidden(cell, "hideCode", false);
      const view = views.get(cell.id);
      const editor = kind === "web" ? view.showPart(lang === "css" ? 1 : 0) : view.editors[0];
      insertAtCursor(editor, code, { block });
      return `Put in this ${KINDS[kind].label} cell.`;
    }
    const index = current ? nb.cells.indexOf(current) + 1 : nb.cells.length;
    const cell = lang === "css" ? addCell("web", index, "", { css: code }) : addCell(kind, index, code);
    const editors = views.get(cell.id)?.editors;
    if (lang === "css" && editors?.[1]) { views.get(cell.id).showPart(1); editors[1].focus(); } else focusCell(cell);
    return `Put in a new ${KINDS[kind].label} cell below.`;
  }

  function renderSettings(panel) {
    panel.append(settingsPanel(() => renderSidebar()));
  }

  const offSettings = onSettings(() => { for (const cell of [...nb.cells, fileCell]) { showCount(cell); views.get(cell.id)?.syncWebView?.(); scheduleCorner(cell); } });

  // ------------------------------------------------------------ download or share

  function openKeepDialog() { return openDownloadDialog(nb, { own: mode === "own" && !deleted }); }

  // What Find and Show me reach on this page: the notebook's actions, and
  // the cell being worked on's.
  const doings = {
    handlers: () => ({ ...notebookHandlers(), ...(current ? cellHandlers(current) : {}) }),
    openMenu(name) {
      if (name === "notebook") { notebookMenu(moreButton); return true; }
      if (name === "python") { pythonMenu(pythonChip); return true; }
      const view = current && views.get(current.id);
      if (!view) return false;
      view.root.scrollIntoView({ block: "nearest" });
      if (name === "cell") { cellMenu(current, view.corner.querySelector(".cell-more")); return true; }
      const more = view.root.querySelector(".run-more");
      if (name === "run" && more) { runMenu(current, more); return true; }
      return false;
    },
    control(name) {
      const view = current && views.get(current.id);
      return { "run-all": runAllButton, "file-view": viewSwitch.children[file ? 0 : 1], stop: stopButton, variables: panelButtons[0], reference: panelButtons[1],
        "run-cell": view?.root.querySelector(".run-button"), clear: view?.clearButton }[name] || null;
    },
  };
  let unprovide = provide("page", doings);
  let at = 0;   // how far down the page was when it stepped aside for a file

  // ------------------------------------------------------------ start

  // Asked for from the column before this page was up.
  function doAsked() {
    const asked = library?.takePending?.(nb.id);
    if (asked === "settings") setTimeout(() => openPanel("settings"), 0);
    else if (asked === "download") setTimeout(() => openKeepDialog(), 0);
  }
  doAsked();

  layout();
  if (nb.cells.length) setCurrent(nb.cells[0]);

  // On a wide window the bar's group starts where the title starts, so Run
  // all sits over the notebook it runs. It follows the page as the column
  // and the panel open and shut. Corners are measured again then too, as
  // lines rewrap.
  const wide = window.matchMedia("(min-width: 64rem)");
  const alignBar = () => {
    // The title's words, not its box, which reaches a little to their left.
    const style = getComputedStyle(nameInput);
    const edge = nameInput.getBoundingClientRect().left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
    const shift = wide.matches && nameInput.isConnected && !resting ? edge - masthead.getBoundingClientRect().left : 0;
    barTools.style.marginLeft = shift > 1 ? `${Math.round(shift)}px` : "";
  };
  const onResize = () => {
    alignBar();
    for (const cell of nb.cells) scheduleCorner(cell);
  };
  const resized = new ResizeObserver(() => requestAnimationFrame(onResize));
  resized.observe(area);
  wide.addEventListener("change", onResize);
  document.fonts?.ready.then(() => { if (!disposed) onResize(); });

  // What Find asks of the page.
  // A setting: the panel opens at Settings with that setting's control focused.
  function openSetting(label) {
    activeTab = "settings";
    toggleSidebar(true);
    const control = [...sidebar.querySelectorAll(".setting [aria-label]")].find((c) => c.getAttribute("aria-label") === label);
    const target = control?.matches("input, select, button") ? control : control?.querySelector("button, input, select");
    target?.scrollIntoView({ block: "nearest" });
    target?.focus();
  }
  // A topic of the Reference: the panel opens at it, in its language.
  function openReference(language, entry, section) {
    activeTab = "reference";
    referenceChosen = true;
    toggleSidebar(true);
    return reference.showEntry(language, entry, section);
  }
  // A heading, or a line of a cell: scrolled to, with the caret there.
  function goTo({ heading, cell: id, line }) {
    if (heading !== undefined) { outline = outlineNow(); goToHeading(heading); return; }
    const cell = nb.cells.find((c) => c.id === id);
    if (file) { if (cell) goToLine(file.cells.placeOf(cell).body + line, true); return; }
    const view = cell && views.get(cell.id);
    if (!view) return;
    view.root.scrollIntoView({ block: "center" });
    const editor = view.editors[0];
    if (cell.kind === "text" && view.root.classList.contains("rendered")) { focusCell(cell); return; }
    if (cell.hideCode || !editor) { focusCell(cell); return; }
    setCurrent(cell);
    const doc = editor.state.doc;
    const at = doc.line(Math.min(Math.max(line + 1, 1), doc.lines));
    editor.dispatch({ selection: { anchor: at.from, head: at.to }, scrollIntoView: true });
    editor.focus();
  }

  if (unsaved) scheduleSave(); else look();
  return {
    notebook: nb,
    engine,
    openSetting,
    openReference,
    goTo,
    headings: () => outlineNow().map((h) => h.text),
    // For the cell in the band under the mark (app/firstcell.js).
    draw: (container, output) => appendOutput(container, output),
    own: () => own && !deleted,
    // Whether code is running, for the folder on the computer (app/folder.js).
    busy: () => running || widgetCalls > 0,
    // A file opened from the column shows in this page's place. The notebook
    // isn't left: it waits, hidden, with its Python alive, its outputs and
    // its place, and comes back as it was. While it waits, its Stop and its
    // Python's chip are in the file's bar (lent()), and Python hears of every
    // change to the file (app/work.js).
    rest() {
      at = window.scrollY;
      leaveBar();
      unprovide();
      resting = true;
      sidebar.replaceChildren();
      sidebar.id = "";
      keeper.flush();
      workbench.hidden = true;
    },
    wake() {
      resting = false;
      for (const other of [...main.children]) if (other !== workbench) other.remove();
      workbench.hidden = false;
      sidebar.id = "sidebar";
      takeBar();
      unprovide = provide("page", doings);
      showPressed();
      renderSidebar();
      if (library) { library.setHeadings(outlineNow().map(({ level, text }) => ({ level, text }))); scheduleOutline(); }
      for (const view of views.values()) for (const editor of view.editors) editor.requestMeasure();
      onResize();
      window.scrollTo(0, at);
      doAsked();
    },
    lent: () => ({ name: nb.name, folder: folderHere(), tools: [stopButton, pythonChip], status: statusLine, handlers: () => {
      const { stop, restart: again } = notebookHandlers();
      return { stop, restart: again };
    }, openMenu: () => { pythonMenu(pythonChip); return true; }, stop: stopButton }),
    dispose() {
      if (disposed) return;
      disposed = true;
      resized.disconnect();
      wide.removeEventListener("change", onResize);
      if (!resting) leaveBar();
      // A new notebook left as it was made, empty and unnamed, isn't kept:
      // otherwise every New notebook or first visit would leave one behind.
      // Otherwise it is saved only if something changed, so that looking at a
      // notebook doesn't make it the newest.
      if (own && !deleted && !nb.cells.length && /^Untitled notebook( \d+)?$/.test(nb.name)) {
        keeper.stop();
        work.forget(nb.id).catch(() => {});
      } else keeper.flush();
      offSettings();
      window.removeEventListener("message", onFrameMessage);
      window.removeEventListener("scroll", onScroll);
      clearTimeout(outlineTimer);
      offWork();
      offFolder();
      work.usePython(null);
      unprovide();
      if (resting) workbench.remove();
      for (const view of views.values()) view.editors.forEach((v) => v.destroy());
      engine.terminate();
    },
  };
}

// What input() asked, under the cell that asked it, with a box for the answer.
export function askIn(output, prompt, answered) {
  const field = el("input", { type: "text", "aria-label": prompt || "Your answer", autocomplete: "off" });
  const row = el("div", { class: "input-row" }, el("span", { class: "stream" }, prompt), field,
    el("button", { type: "button", class: "primary", onclick: () => send() }, "Enter"));
  const send = () => { row.remove(); answered(field.value); };
  field.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); send(); } });
  output.append(row);
  field.focus();
}

// The sidebar's tabs, its Close button and the panel under them, on a
// notebook's page and a file's. show(id): another tab was chosen. fill(panel)
// puts in what the tab on show holds.
export function drawSidebar(sidebar, { tabs, active, show, close, fill }) {
  // Drawn again when a setting is chosen in it: the keyboard stays on its control.
  const controls = () => [...sidebar.querySelectorAll("button, input, select, summary, a")];
  const at = controls().indexOf(document.activeElement);
  const choose = (id) => { show(id); focusTab(sidebar); };
  const list = el("div", { role: "tablist", "aria-label": "Sidebar" }, ...tabs.map(([id, label], i) =>
    el("button", { type: "button", role: "tab", id: `tab-${id}`, "aria-selected": String(id === active), "aria-controls": "sidebar-panel", tabindex: id === active ? "0" : "-1",
      onclick: () => choose(id),
      onkeydown: (e) => {
        const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (by) { e.preventDefault(); choose(tabs[(i + by + tabs.length) % tabs.length][0]); }
      } }, label)));
  // Closing goes back to the button in the bar that opened it.
  const closer = el("button", { type: "button", class: "quiet close", "aria-label": "Close the sidebar", onclick: () => {
    const from = document.querySelector(".masthead [aria-controls=sidebar][aria-expanded=true]");
    close();
    from?.focus();
  } }, icon("close"));
  const panel = el("div", { role: "tabpanel", id: "sidebar-panel", "aria-labelledby": `tab-${active}` });
  sidebar.replaceChildren(el("div", { class: "sidebar-head" }, list, closer), panel);
  fill(panel);
  if (at >= 0) controls()[at]?.focus({ preventScroll: true });
}

// The panel comes after every cell in the Tab order, so opening it takes the keyboard there.
export const focusTab = (sidebar) => sidebar.querySelector("[role=tab][aria-selected=true]").focus();

// The edge between the notebook and the sidebar. Drag it, or focus it and use
// the arrow keys; double-click puts the width back. The width is remembered.
const SIDEBAR_MIN = 256;
const sidebarMax = () => Math.max(SIDEBAR_MIN, Math.round(window.innerWidth * 0.6));

export function sidebarHandle(sidebar) {
  const handle = el("div", { class: "sidebar-handle", role: "separator", tabindex: "0", hidden: "",
    "aria-orientation": "vertical", "aria-controls": "sidebar", "aria-label": "Sidebar width",
    "data-tip": "Drag to change the sidebar's width" });
  const current = () => Math.round(sidebar.getBoundingClientRect().width) || loadSettings().sidebarWidth || 320;
  const tell = (width) => {
    handle.setAttribute("aria-valuenow", String(width));
    handle.setAttribute("aria-valuemin", String(SIDEBAR_MIN));
    handle.setAttribute("aria-valuemax", String(sidebarMax()));
  };
  tell(current());
  handle.addEventListener("focus", () => tell(current()));
  const setWidth = (px, keep = true) => {
    const width = Math.min(sidebarMax(), Math.max(SIDEBAR_MIN, Math.round(px)));
    document.documentElement.style.setProperty("--sidebar-width", `${width}px`);
    tell(width);
    if (keep) updateSettings({ sidebarWidth: width });
  };
  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startWidth = current();
    handle.classList.add("dragging");
    const move = (ev) => setWidth(startWidth + (startX - ev.clientX), false);
    const up = (ev) => {
      handle.releasePointerCapture(ev.pointerId);
      handle.classList.remove("dragging");
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      setWidth(current());
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
  });
  handle.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 64 : 16;
    if (e.key === "ArrowLeft") setWidth(current() + step);
    else if (e.key === "ArrowRight") setWidth(current() - step);
    else if (e.key === "Home") setWidth(SIDEBAR_MIN);
    else if (e.key === "End") setWidth(sidebarMax());
    else return;
    e.preventDefault();
  });
  // A double-click lets the dragged width go, back to the default in text units.
  handle.addEventListener("dblclick", () => {
    updateSettings({ sidebarWidth: null });
    tell(current());
  });
  return handle;
}

export function settingsPanel(rerender) {
  const s = loadSettings();
  const wrap = el("div", {}, el("h2", { class: "visually-hidden" }, "Settings"));
  const segmented = (key, options, label) => {
    const group = el("div", { class: "segmented", role: "group", "aria-label": label });
    for (const [value, text] of options) {
      group.append(el("button", { type: "button", "aria-pressed": String(s[key] === value), onclick: () => { updateSettings({ [key]: value }); rerender(); } }, text));
    }
    return el("div", { class: "setting" }, el("span", {}, label), group);
  };
  const range = (key, min, max, step, label, unit) => {
    const input = el("input", { type: "range", min, max, step, value: s[key], "aria-label": label });
    const out = el("output", {}, `${s[key]}${unit}`);
    input.addEventListener("input", () => { out.textContent = `${input.value}${unit}`; updateSettings({ [key]: Number(input.value) }); });
    return el("div", { class: "setting" }, el("span", {}, label, " ", out), input);
  };
  const toggle = (key, label) => {
    const input = el("input", { type: "checkbox", "aria-label": label });
    input.checked = !!s[key];
    input.addEventListener("change", () => updateSettings({ [key]: input.checked }));
    return el("label", { class: "setting" }, el("span", {}, label), input);
  };
  const select = (key, options, label) => {
    const sel = el("select", { "aria-label": label });
    for (const [value, text] of options) sel.append(el("option", { value, ...(s[key] === value ? { selected: "" } : {}) }, text));
    sel.addEventListener("change", () => updateSettings({ [key]: typeof s[key] === "number" ? Number(sel.value) : sel.value }));
    return el("div", { class: "setting" }, el("span", {}, label), sel);
  };
  const text = (key, label) => {
    const input = el("input", { type: "text", value: s[key] || "", "aria-label": label, autocomplete: "name", spellcheck: "false" });
    input.addEventListener("change", () => updateSettings({ [key]: input.value.trim() }));
    return el("label", { class: "setting setting-text" }, el("span", {}, label), input);
  };
  // Code is set at a share of the text size, so it grows with it. The
  // control moves the share, and shows what it comes to in pixels.
  const codeScale = () => {
    const input = el("input", { type: "range", min: 0.7, max: 1.1, step: 0.05, value: s.codeScale, "aria-label": "Code size, beside the text" });
    const out = el("output", {});
    const show = () => { out.textContent = `${Math.round(loadSettings().textSize * Number(input.value))}px`; };
    input.addEventListener("input", () => { updateSettings({ codeScale: Number(input.value) }); show(); });
    wrap.addEventListener("input", (e) => { if (e.target.getAttribute("aria-label") === "Text size") show(); });
    show();
    return el("div", { class: "setting" }, el("span", {}, "Code size ", out), input);
  };
  const swatches = () => {
    const group = el("div", { class: "swatches", role: "group", "aria-label": "Accent colour" });
    for (const [value, name, colour] of ACCENTS) {
      group.append(el("button", { type: "button", class: "swatch", style: `background: ${colour}`, "data-tip": name, "aria-label": name,
        "aria-pressed": String(s.accent === value), onclick: () => { updateSettings({ accent: value }); rerender(); } }));
    }
    return el("div", { class: "setting" }, el("span", {}, "Accent colour"), group);
  };
  wrap.append(
    el("h3", {}, "Page"),
    segmented("theme", [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]], "Theme"),
    swatches(),
    select("font", [["serif", "Literata, a serif (default)"], ["atkinson", "Atkinson Hyperlegible"], ["lexend", "Lexend"], ["dyslexic", "OpenDyslexic"], ["system", "This computer's"], ["mono", "Monospace"]], "Font"),
    segmented("contrast", [["normal", "Normal"], ["high", "High"]], "Contrast"),
    range("textSize", 16, 24, 1, "Text size", "px"),
    select("columns", [[60, "60 characters"], [72, "72 characters"], [80, "80 characters (default)"], [88, "88 characters"], [100, "100 characters"]], "Line length"),
    el("p", { class: "setting-note" }, "The longest line of code before it wraps. Paragraphs of writing stop at about seven eighths of it."),
    el("h3", {}, "Editor"),
    codeScale(),
    segmented("spacing", [["compact", "Compact"], ["cozy", "Cozy"], ["relaxed", "Relaxed"]], "Spacing"),
    segmented("cursor", [["thin", "Thin"], ["medium", "Medium"], ["thick", "Thick"]], "Cursor"),
    toggle("lineNumbers", "Line numbers"),
    toggle("activeLine", "Highlight the current line"),
    el("h3", {}, "Cells"),
    select("borders", [["none", "None"], ["faint", "Faint (default)"], ["clear", "Clear"], ["strong", "Strong"], ["highest", "Highest contrast"]], "Borders round code"),
    select("kindColours", [["standard", "A colour for each (default)"], ["safe", "Colour-blind safe"], ["one", "One colour"], ["off", "No colour"]], "Kinds of cell"),
    el("p", { class: "setting-note" }, "Each kind of cell is named at its top right; the colour is a second sign. Colour-blind safe uses colours told apart with any colour vision."),
    toggle("cornerLabels", "Name the kind on every cell, not only the one you're in"),
    toggle("runWord", "The word Run on every cell, not only the one you're in"),
    toggle("runNumber", "Beside Run: the order each cell ran in"),
    toggle("runTimes", "Beside Run: how long it took"),
    toggle("runWhen", "Beside Run: the time it ran"),
    segmented("webView", [["tabs", "Tabs"], ["split", "Side by side"]], "A Web cell's parts"),
    el("h3", {}, "Handing in"),
    text("yourName", "Your name, for files you hand in"),
    el("p", { class: "setting-note" }, "Put at the front of a download's name, so a teacher's pile reads Sam Okafor - Week 3 - Lab.zip."),
    el("div", { class: "panel-actions" }, el("button", { type: "button", onclick: () => { resetSettings(); rerender(); } }, "Reset all settings")));
  return wrap;
}

function formatMs(ms) { return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`; }

// The frame JavaScript cells run in. It has no access to the page: it is
// sandboxed without allow-same-origin, so it cannot read dewcode's storage.
const JS_FRAME = `<!doctype html><meta charset="utf-8"><script>
const send = (m) => parent.postMessage(Object.assign({ dc: 1 }, m), "*");
const show = (v) => { if (typeof v === "string") return v; try { const s = JSON.stringify(v, null, 2); return s === undefined ? String(v) : s; } catch (e) { return String(v); } };
let current = null;
for (const level of ["log", "info", "warn", "error"]) {
  const original = console[level];
  console[level] = (...args) => { send({ id: current, kind: "stream", name: level === "log" || level === "info" ? "stdout" : "stderr", text: args.map(show).join(" ") + "\\n" }); original.apply(console, args); };
}
addEventListener("error", (e) => send({ id: current, kind: "error", text: String(e.message) }));
addEventListener("unhandledrejection", (e) => send({ id: current, kind: "error", text: String(e.reason) }));
addEventListener("message", async (e) => {
  if (e.source !== parent || !e.data || e.data.dc !== 1) return;
  current = e.data.id;
  try {
    let result = (0, eval)(e.data.code);
    if (result && typeof result.then === "function") result = await result;
    if (result !== undefined) send({ id: current, kind: "result", text: show(result) });
    send({ id: current, kind: "done", ok: true });
  } catch (err) {
    send({ id: current, kind: "error", text: (err && err.name ? err.name + ": " : "") + (err && err.message ? err.message : String(err)) });
    send({ id: current, kind: "done", ok: false });
  }
});
</script>`;
