// The notebook page: the cells, and its buttons beside its title; Download
// or share is downloadwindow.js. main.js calls openNotebook() and later dispose().

import { startJavaScript } from "./javascript.js";
import { insertAtCursor } from "./editor.js";
import { KIND_FOR } from "./reference.js";
import { headingsIn } from "./markdown.js";
import { filledIn } from "./pagefiles.js";
import { openDownloadDialog } from "./downloadwindow.js";
import { getNotebook } from "./store.js";
import { KINDS, isBlank, newCell, newId, notRun, resultOf, usedPictures } from "./cells.js";
import { cellView } from "./cellview.js";
import { bytesOf, isLive } from "./tree.js";
import * as work from "./work.js";
import { codeRunner } from "./runner.js";
import { webFrame } from "./webframe.js";
import { downloadPage, linkInCell, makeProject, openPage } from "./webcell.js";
import { keepPicture } from "./pictures.js";
import { dragCell } from "./dragcell.js";
import { onSettings } from "./settings.js";
import { sidePanel } from "./panel.js";
import { copyText, el, icon, menu, toast } from "./ui.js";
import { pageBar, putOnShow, titleBlock } from "./pagetop.js";
import { offerOnce } from "./folderwindow.js";
import { saver } from "./saver.js";
import { shareBanner } from "./sharebanner.js";
import { starters } from "./starters.js";
import { savedWords, onFolderChange, whereKept } from "./folder.js";
import { menuFrom, provide, wordOf } from "./actions.js";

// mode: "own" (saved as it changes), "tour" (changes are not kept) or "shared"
// (from a link: the student's own from the first run or change on).
// onCopy(nb): the Tour is to be copied to My work. onKept(nb): a shared notebook
// is in My work now, and this page goes on as that notebook's. earlier: the
// copy My work already has of a shared notebook.
// column: the column on the left (column.js), which this fills with headings.
// examples: the ones to offer under a notebook with nothing in it.
// unsaved: the notebook as another page left it, with something in it that
// couldn't be saved, which this page goes on trying to save.
export function openNotebook({ main, notebook, mode = "own", unsaved = false, onCopy, onKept, earlier = null, column, examples }) {
  const nb = notebook;
  // Pictures whose words were deleted last time go now, when no undo can want them.
  for (const cell of nb.cells) if (cell.kind === "text" && cell.attachments) { const used = usedPictures(cell); if (used) cell.attachments = used; else delete cell.attachments; }
  const views = new Map();          // cell id -> { root, editors, output, ... }
  let current = null;
  let stopAll = false;
  let disposed = false;
  let resting = false;              // another page is on show, and this one waits (rest, below)

  let own = mode === "own";
  let ipynbChanged = false;  // since Python was last given this notebook's .ipynb
  // The folder this notebook's code runs in (null for /work), and what to
  // call the notebook when saying where it looked.
  const folderHere = () => (own ? work.tree.get(nb.id)?.parent ?? null : null);
  // Who looks for a file, for the account of one that isn't there (missing.js).
  const here = () => ({ name: own ? nb.name : "This notebook", folder: folderHere(), move: own ? column.move : null });
  const runsAt = () => `${work.tree.pathOf(folderHere())}/`;
  // A string offers what is reachable from the folder; a row dragged in from
  // the column types its path from there (app/editor.js).
  const paths = {
    choices: (typed) => work.tree.pathChoices(typed, folderHere()),
    dropped: (id) => (isLive(work.tree.get(id)) ? work.tree.relativePath(id, folderHere()) : null),
  };

  // ------------------------------------------------------------ the title

  // The notebook's name is its file name in its folder, so it can't be one
  // already there; a name that can't be used is said under it, and let go
  // when the title is left.
  const title = titleBlock({ name: nb.name, label: "Notebook name", whereTip: "The folder this notebook's code runs in" });
  title.input.readOnly = mode === "tour";
  title.saved.hidden = mode === "tour";
  title.saved.textContent = own ? savedWords(nb.id) || "" : "Not saved yet";
  title.where.textContent = runsAt();
  let savedName = nb.name;   // the name as the store has it
  const problemWith = (wanted) => (own ? work.tree.nameProblem(wanted, "notebook", folderHere(), nb.id) : null);
  const typedName = () => title.input.value.trim() || "Untitled notebook";
  title.input.addEventListener("input", () => {
    const problem = problemWith(typedName());
    title.sayProblem(problem);
    if (problem) return;
    nb.name = typedName();
    sayName();
    scheduleSave();
  });
  title.input.addEventListener("blur", () => {
    if (!problemWith(typedName())) return;
    title.setName(nb.name);
    title.sayProblem(null);
  });
  // Kept in a folder on the computer, it is saved once it is there.
  const offFolder = onFolderChange(() => keeper.saySaved());
  // Renamed or deleted from the column, or from another tab.
  const offWork = work.onChange(() => {
    if (!own || deleted) return;
    const item = work.tree.get(nb.id);
    if (!item) return;
    if (item.deleted) { deleted = true; keeper.stop(); return; }
    title.where.textContent = runsAt();
    if (item.name !== savedName) {
      savedName = nb.name = item.name;
      if (document.activeElement !== title.input) title.setName(item.name);
      if (!resting) sayName();
    }
    look();
  });
  function sayName() {
    document.title = `${nb.name} · dewcode`;
    column.setName(nb.name);
  }

  // ------------------------------------------------------------ the notebook's buttons, beside its title

  // Run all becomes Stop while anything runs, and Run all again after.
  const runAllButton = el("button", { type: "button", class: "run-all", "data-tip": "Run every cell, top to bottom", onclick: () => runCells(nb.cells) }, icon("run-all"), wordOf("run-all"));
  const moreButton = el("button", { type: "button", class: "quiet", "aria-label": "More for this notebook", "data-tip": "More for this notebook", "aria-haspopup": "menu", onclick: (e) => notebookMenu(e.currentTarget) }, icon("more"));
  // Says where a cell moved to, for a screen reader; the page shows it already.
  const announcer = el("p", { class: "visually-hidden", "aria-live": "polite" });

  const cellsRoot = el("div", { class: "notebook", id: "cells" });
  const area = el("div", { class: "notebook-area" }, cellsRoot);
  // The bar, the column and the browser's tab are this notebook's while it is
  // on show, and again when it comes back (wake, below).
  function takeBar() {
    bar.put({ tools: [runAllButton, runner.stopButton, moreButton], says: runner.statusLine });
    bar.take({ onHeading: goToHeading, onDownload: () => openDownload() });
    sayName();
  }

  // ------------------------------------------------------------ Python

  // Python starts with a copy of the student's work and runs code in this
  // notebook's folder; what a cell changes there is kept (app/work.js). The
  // Tour and a shared notebook have no folder: their code runs at the top.
  const runner = codeRunner({
    files: () => work.pythonFiles(own ? nb.id : null),
    onChanges: (changes) => work.fromPython(engine, changes),
    runButton: runAllButton, viewOf: (cell) => views.get(cell.id), again: () => restartAndRun(nb.cells), here,
    shell: { paths, note: "Type a line of Python to try something on the names your cells have made. Nothing typed here goes in the notebook." },
    own: ownIpynb,
    neverRan: () => { ipynbChanged = true; },
    changed: () => scheduleSave(),
    onRestart: () => {
      ipynbChanged = false;
      // The numbers begin again, and what the cells show is from before.
      for (const cell of nb.cells) if (cell.count) { cell.stale = true; views.get(cell.id)?.showState(); }
    },
    onStop: () => { stopAll = true; javaScript.stop(); },
    panel: () => panel, insertExample,
    goTo: (cell) => {
      views.get(cell.id)?.root.scrollIntoView({ block: "center" });
      focusCell(cell);
    },
  });
  const { engine } = runner;
  work.usePython(engine, own ? { notebook: nb } : {});
  runner.showStatus("Starting Python…", "busy");
  engine.start();

  // The Reference opens on the language of the cell being worked on.
  const panel = sidePanel({ own: { canvas: { root: runner.canvas.root }, python: { root: runner.pane.root, sign: runner.newSign() } }, language: () => (KINDS[current?.kind]?.runs ? current.kind : "python"), insert: () => insertExample });
  const workbench = el("div", { class: "workbench", "data-notebook": nb.id }, area, panel.handle, panel.aside, announcer);
  putOnShow(main, workbench);
  const javaScript = startJavaScript();
  const signInFile = runner.newSign();   // on the page of a file opened from here
  const bar = pageBar({ label: "This notebook", title, area, panel, column });

  const isNothing = () => own && !deleted && nb.cells.every(isBlank) && /^Untitled notebook( \d+)?$/.test(nb.name);

  // Over the cells: what becomes of changes in a notebook that isn't the student's.
  let above = null;
  const banner = mode === "shared" ? shareBanner({ nb, earlier, keep: () => makeOwn(), dismissed: () => { above = null; title.input.focus({ preventScroll: true }); } }) : null;
  if (banner) above = banner.root;
  if (mode === "tour") {
    above = el("div", { class: "read-only-note" }, el("span", {}, "This is the Tour of how dewcode works. Run and change anything; changes here aren't kept."),
      el("button", { type: "button", class: "primary", onclick: () => onCopy?.(nb) }, "Make my own copy"));
  }

  // ------------------------------------------------------------ saving

  let deleted = false;   // deleted from the column while open: never saved again
  const mark = newId();
  const newName = () => (nb.name === savedName ? null : nb.name);
  const keeper = saver({
    id: nb.id, name: () => nb.name, body: () => ({ cells: nb.cells }), holds: () => nb,
    say: (words) => { title.saved.textContent = words; }, saved: () => savedWords(nb.id),
    write: async (body) => {
      const name = newName();
      nb.written = await work.save(nb.id, body, { known: nb.written, by: mark, name });
      if (name) savedName = name;
    },
    atOnce: async (body) => { nb.written = await work.saveAtOnce(nb.id, body, { by: mark, name: newName() }); },
    done: () => {
      if (disposed) return;
      if (!above) offerOnce();   // one thing asked at a time
      look();
    },
  });
  function scheduleSave() {
    ipynbChanged = true;
    if (own) { if (!deleted) keeper.changed(); } else if (mode === "shared") makeOwn();
  }

  // A shared notebook becomes the student's own where it is: the page, its
  // Python and the cursor stay as they are. What is typed while the copy is
  // made is saved after it.
  let making = false;
  async function makeOwn() {
    if (making || own) return;
    making = true;
    if (!disposed) work.usePython(engine, { notebook: nb });   // it may read its own .ipynb, and not write it
    try {
      await work.saveNotebook(nb);
    } catch {
      making = false;   // the next change tries again
      if (disposed) return;
      work.usePython(engine, {});
      if (!above) { above = banner.root; layout(); }
      banner.failed();
      return;
    }
    own = true;
    savedName = nb.name;
    if (!disposed) {
      if (document.activeElement !== title.input) title.setName(nb.name);
      banner.kept();
      onKept(nb);
      if (!resting) { takeBar(); scheduleOutline(); }
    }
    keeper.changed();
  }

  // Written by something else (another tab, code, the folder on the computer):
  // the cells that changed are drawn again where they are, and Python keeps
  // what it knows. Something typed here and not yet saved comes first, and so
  // does a cell that is running: the save after it finds the change, and both
  // are kept.
  async function look() {
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const behind = () => own && !disposed && !deleted && !keeper.pending() && !runner.busy() && work.tree.get(nb.id)?.written !== nb.written;
    if (!behind()) return;
    const newer = await getNotebook(nb.id).catch(() => null);
    if (!newer || !behind()) return;
    nb.written = newer.written;
    if (same(nb.cells, newer.cells)) return;
    const at = window.scrollY;
    const mine = new Map(nb.cells.map((cell) => [cell.id, cell]));
    const focused = current && views.get(current.id)?.root.contains(document.activeElement);
    nb.cells = newer.cells.map((cell) => {
      const old = mine.get(cell.id);
      mine.delete(cell.id);
      if (!old) return cell;
      if (!same(old, cell)) {
        dropView(old);
        for (const key of Object.keys(old)) delete old[key];
        Object.assign(old, cell);
      }
      return old;
    });
    for (const gone of mine.values()) dropView(gone);
    if (current && !nb.cells.includes(current)) current = null;
    layout();
    if (current) views.get(current.id).root.classList.add("current");
    if (focused && current && document.activeElement === document.body) focusCell(current);
    if (!resting) window.scrollTo(0, at);
    ipynbChanged = true;
    keeper.sayNews("Changed somewhere else just now, and shown as it is.");
  }

  // ------------------------------------------------------------ cells

  // A Web cell's page, with the files it uses in it. What a cell above has
  // just written is in My work first, so its picture is there to show.
  async function renderWeb(cell, view) {
    await work.settled();
    const page = await filledIn(cell, folderHere(), { blank: true });
    if (disposed || views.get(cell.id) !== view) return;
    view.page ||= webFrame(view.output, { here, onLink: (to) => linkInCell(view.output, to, folderHere()) });
    view.page.show(page, "Web cell page");
  }

  function cellNumber(cell) { return nb.cells.indexOf(cell) + 1; }

  const MENUS = {
    cell: (cell, button) => menu(button, menuFrom("cell", cellHandlers(cell))),
    // Running this cell with the ones above or below it, from the ▾ beside Run.
    run: (cell, button) => menu(button, menuFrom("run", cellHandlers(cell)), { align: "left" }),
    kind: (cell, button) => menu(button, Object.entries(KINDS).map(([kind, { label }]) =>
      [kind === cell.kind ? `${label}, as now` : label, () => changeKind(cell, kind), kind === cell.kind]), { align: "left" }),
  };

  function buildCell(cell) {
    const view = cellView(cell, {
      run: () => runCell(cell),
      runAndNext: () => { runCell(cell); focusNext(cell); },
      clear: () => { runner.clear(cell); scheduleSave(); },
      work: () => setCurrent(cell),
      edited: () => edited(cell),
      written: () => scheduleOutline(),
      hide: (key, hidden) => setHidden(cell, key, hidden),
      toCanvas: () => runner.showOnCanvas(cell),
      drag: (e) => startDrag(cell, e),
      move: (by) => { moveCellTo(cell, nb.cells.indexOf(cell) + by); view.grip.focus(); },
      menu: (name, button) => MENUS[name](cell, button),
      paths,
      complete: runner.complete,
      picture: async (file) => {
        const name = await keepPicture(cell, file);
        if (name) edited(cell);
        return name;
      },
    });
    views.set(cell.id, view);
    if (cell.kind !== "text") runner.renderOutputs(cell);
    return view;
  }

  function edited(cell) {
    if (startersHere.isConnected !== untouched()) layout();
    if (cell.count && !cell.stale) { cell.stale = true; views.get(cell.id)?.showState(); }
    if (cell.kind === "text") scheduleOutline();
    scheduleSave();
  }

  function setCurrent(cell) {
    if (current === cell) return;
    const before = current && views.get(current.id);
    if (before && current.kind === "text") before.write();
    before?.root.classList.remove("current");
    current = cell;
    views.get(cell.id)?.root.classList.add("current");
  }

  const focusCell = (cell) => views.get(cell.id)?.focus();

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

  // A notebook with nothing in it yet but the cell it began with.
  const untouched = () => own && nb.cells.length === 1 && isBlank(nb.cells[0]);
  const startersHere = starters(examples);

  function layout() {
    const parts = [title.block];
    if (above) parts.push(above);
    // What is already in its place isn't touched: a web page that is taken out
    // and put back starts again, and the window can lose its place. A cell
    // that moves loses the keyboard, so it is given back.
    const held = cellsRoot.contains(document.activeElement) ? document.activeElement : null;
    const draw = () => {
      for (const child of [...cellsRoot.children]) if (!parts.includes(child)) child.remove();
      parts.forEach((part, i) => { if (cellsRoot.children[i] !== part) cellsRoot.insertBefore(part, cellsRoot.children[i] || null); });
      if (held?.isConnected && held !== document.activeElement) held.focus({ preventScroll: true });
    };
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
    if (untouched()) parts.push(startersHere);
    draw();
    scheduleOutline();
  }

  // ------------------------------------------------------------ headings, for the column on the left

  let outline = [];                 // { cell, n (which heading in the cell), level, text }
  let outlineTimer = null;
  const outlineNow = () => nb.cells.filter((c) => c.kind === "text").flatMap((cell) => headingsIn(cell.source).map((h, n) => ({ cell, n, ...h })));
  function scheduleOutline() {
    clearTimeout(outlineTimer);
    outlineTimer = setTimeout(() => {
      if (resting) return;
      outline = outlineNow();
      column.setHeadings(outline.map(({ level, text }) => ({ level, text })));
      markReading();
    }, 250);
  }

  // Where a heading is on the page: the heading itself in a text cell that
  // is showing its words, or else the top of its cell.
  function headingPlace(h) {
    const view = views.get(h.cell.id);
    if (!view) return null;
    if (view.isWritten()) return view.prose.querySelectorAll("h1, h2, h3")[h.n] || view.root;
    return view.root;
  }

  function goToHeading(i) {
    const h = outline[i];
    const place = h && headingPlace(h);
    if (!place) return;
    place.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    setCurrent(h.cell);
    const view = views.get(h.cell.id);
    (view.isWritten() ? view.prose : view.editors[0])?.focus({ preventScroll: true });
    column.mark(i);
  }

  // The heading being read: the last one above a line a little under the bar.
  let readingFrame = 0;
  function markReading() {
    if (resting) return;
    if (!outline.length) { column.mark(-1); return; }
    const line = document.querySelector(".bar").getBoundingClientRect().bottom + 48;
    let at = -1;
    outline.forEach((h, i) => {
      const top = headingPlace(h)?.getBoundingClientRect().top;
      if (top <= line) at = i;
    });
    column.mark(at);
  }
  const onScroll = () => { cancelAnimationFrame(readingFrame); readingFrame = requestAnimationFrame(markReading); };
  window.addEventListener("scroll", onScroll, { passive: true });
  const toPaper = () => runner.toPaper(nb.cells);
  window.addEventListener("beforeprint", toPaper);
  window.addEventListener("afterprint", runner.fromPaper);

  function addCell(kind, index, source = "", extra = {}) {
    const cell = newCell(kind, source, kind === "web" ? { css: "", js: "", ...extra } : extra);
    nb.cells.splice(index, 0, cell);
    layout();
    scheduleSave();
    return cell;
  }

  // What the page made for a cell goes: it was deleted, or is to be drawn afresh.
  function dropView(cell) {
    views.get(cell.id)?.dispose();
    views.delete(cell.id);
    runner.drop(cell);
  }

  function removeCell(cell) {
    const index = nb.cells.indexOf(cell);
    nb.cells.splice(index, 1);
    dropView(cell);
    if (current === cell) current = null;
    layout();
    scheduleSave();
    // The keyboard goes to the same button of the cell now in its place.
    const next = nb.cells[Math.min(index, nb.cells.length - 1)];
    (next ? views.get(next.id).moreButton : cellsRoot.querySelector(".empty-notebook button"))?.focus({ preventScroll: true });
    toast(`${KINDS[cell.kind].label} cell deleted.`, { action: "Undo", onAction: () => { nb.cells.splice(index, 0, cell); layout(); scheduleSave(); } });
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

  function startDrag(cell, e) {
    dragCell(e, {
      cells: nb.cells.map((c) => views.get(c.id).root),
      seams: [...cellsRoot.querySelectorAll(":scope > .seam")],
      from: nb.cells.indexOf(cell),
      dropped: (to) => { moveCellTo(cell, to); views.get(cell.id)?.grip.focus(); },
    });
  }

  // A cell keeps its words when its kind changes; its output belonged to the
  // old kind, so it goes. A Web cell's CSS and JavaScript are kept in case it changes back.
  function changeKind(cell, kind) {
    if (kind === cell.kind) return;
    const { kind: before, source, hideCode, hideOutput, onCanvas } = cell;
    const was = resultOf(cell);
    const changes = { kind, ...notRun() };
    if (kind === "web") changes.css = cell.css ?? "";
    if (!KINDS[kind].runs) changes.hideCode = changes.hideOutput = false;
    if (!KINDS[kind].canvas) changes.onCanvas = false;
    change(cell, changes);
    toast(`Now ${KINDS[kind].a} ${KINDS[kind].label} cell.`, { action: "Undo", onAction: () => {
      change(cell, { kind: before, hideCode, hideOutput, onCanvas, ...was, stale: !!was.count && (was.stale || cell.source !== source) });
    } });
  }
  // What a cell is, changed: it is drawn afresh.
  function change(cell, changes) {
    dropView(cell);
    Object.assign(cell, changes);
    layout();
    focusCell(cell);
    scheduleSave();
  }

  function setHidden(cell, key, hidden) {
    if (hidden) cell[key] = true;
    else delete cell[key];
    views.get(cell.id)?.showHidden();
    scheduleSave();
    if (key === "hideCode" && !hidden) focusCell(cell);
    else if (hidden) views.get(cell.id)?.focusStub(key);
  }

  // Has what a cell shows on the canvas, or under the cell. Neither is hidden.
  function setOnCanvas(cell, on) {
    if (cell.hideOutput) setHidden(cell, "hideOutput", false);
    runner.setOnCanvas(cell, on);
    scheduleSave();
    if (!cell.outputs?.length) toast(on ? "What this cell shows will be on the Canvas." : "What this cell shows will be under it.");
  }

  function clearAllOutputs() {
    const saved = nb.cells.map((c) => [c, resultOf(c)]);
    nb.cells.forEach(runner.clear);
    scheduleSave();
    toast("Every output cleared.", { action: "Undo", onAction: () => {
      for (const [c, was] of saved) { Object.assign(c, was); runner.renderOutputs(c); views.get(c.id)?.showState(); }
      scheduleSave();
    } });
  }

  // Python reads every file as it now is, and has the names a cell needs when
  // it gets to it.
  async function restartAndRun(cells) {
    stopAll = true;
    javaScript.stop();
    await runner.restart();
    await runCells(cells);
  }

  // What this notebook's page can do, for its menus, Find and Show me.
  function notebookHandlers() {
    const busy = runner.busy();
    return {
      ...(own && work.tree.get(nb.id) ? column.notebookHandlers(nb.id) : null),
      "run-all": { run: () => runCells(nb.cells), when: () => !busy },
      "clear-all": { run: () => clearAllOutputs(), disabled: () => !nb.cells.some((c) => c.outputs?.length || c.count) },
      "show-hidden": { run: () => showAllHidden(), when: () => nb.cells.some((c) => c.hideCode || c.hideOutput) },
      rename: { run: () => { title.input.focus(); title.input.select(); }, when: () => mode !== "tour" },
      download: { run: () => openDownload() },
      stop: { run: () => runner.stop(), when: () => busy },
      restart: { run: () => runner.restart() },
      "restart-run-all": { run: () => restartAndRun(nb.cells), when: () => !resting },
      python: { run: () => panel.open("python") },
      shell: { run: () => { panel.open("python"); runner.shell.focus(); } },
      reference: { run: () => panel.open("reference") },
      settings: { run: () => panel.open("settings") },
    };
  }

  function showAllHidden() {
    for (const c of nb.cells) { delete c.hideCode; delete c.hideOutput; views.get(c.id)?.showHidden(); }
    scheduleSave();
  }

  // What can be done to a cell, for its ⋯, its ▾ and Find.
  function cellHandlers(cell) {
    const i = () => nb.cells.indexOf(cell);
    const runs = () => !!KINDS[cell.kind].runs;
    const web = () => cell.kind === "web";
    const more = () => views.get(cell.id)?.moreButton;
    return {
      "run-cell": { run: () => runCell(cell), when: runs },
      "run-above": { run: () => runCells(nb.cells.slice(0, i() + 1)), when: runs },
      "run-below": { run: () => runCells(nb.cells.slice(i())), when: runs },
      clear: { run: () => { runner.clear(cell); scheduleSave(); }, when: () => runs() && !views.get(cell.id)?.clearButton.hidden },
      "hide-code": { run: () => setHidden(cell, "hideCode", !cell.hideCode), when: runs, word: () => (cell.hideCode ? "Show code" : "Hide code") },
      "hide-output": { run: () => setHidden(cell, "hideOutput", !cell.hideOutput), when: () => runs() && !cell.onCanvas, word: () => (cell.hideOutput ? "Show output" : "Hide output") },
      "output-place": { run: () => setOnCanvas(cell, !cell.onCanvas), when: () => !!KINDS[cell.kind].canvas, word: () => (cell.onCanvas ? "Show output under the cell" : "Show output on the Canvas") },
      "open-page": { run: () => openPage(cell, here, nb.name), when: web },
      "make-project": { run: () => makeProject(cell, folderHere(), nb.name), when: web },
      "download-page": { run: () => downloadPage(cell, folderHere(), nb.name, cellNumber(cell)), when: web },
      "copy-code": { run: () => copyCode(cell) },
      "add-below": { run: () => setTimeout(() => menu(more(), Object.entries(KINDS).map(([kind, { label }]) => [label, () => focusCell(addCell(kind, i() + 1))])), 0) },
      "duplicate-cell": { run: () => focusCell(addCell(cell.kind, i() + 1, cell.source, cell.kind === "web" ? { css: cell.css, js: cell.js || "" } : cell.attachments ? { attachments: structuredClone(cell.attachments) } : {})) },
      "move-up": { run: () => moveCell(cell, -1), disabled: () => i() === 0 },
      "move-down": { run: () => moveCell(cell, 1), disabled: () => i() === nb.cells.length - 1 },
      "delete-cell": { run: () => removeCell(cell) },
    };
  }

  // The ⋯ by the title: the notebook's row menu, with what acts on the whole
  // notebook above it. With the column folded it also carries the column's
  // foot: Help's Tour and Keys, and Give feedback. (Settings is in the bar.)
  function notebookMenu(anchor) {
    const items = menuFrom("notebook", notebookHandlers());
    if (column.isFolded()) items.push(null, ...column.footItems(anchor));
    menu(anchor, items);
  }

  function copyCode(cell) {
    const text = cell.kind === "web"
      ? [cell.source, cell.css?.trim() && `<style>\n${cell.css}\n</style>`, cell.js?.trim() && `<script>\n${cell.js}\n</script>`].filter(Boolean).join("\n\n")
      : cell.source;
    copyText(text, { code: true });
  }

  // ------------------------------------------------------------ running

  async function runCell(cell) {
    if (cell.kind === "text") { views.get(cell.id).write(); return true; }
    if (runner.stillRunning()) return false;
    const { ok } = await runner.carryOut(cell, async (handlers) => {
      if (cell.kind === "web") { await renderWeb(cell, views.get(cell.id)); return { ok: true, ms: 0 }; }
      if (cell.kind === "javascript") return javaScript.run(cell.source, handlers.onOutput);
      return engine.run({ kind: cell.kind, code: cell.source, number: cellNumber(cell), own: ownIpynb() }, handlers);
    });
    scheduleSave();
    return ok;
  }

  // Code that reads this notebook's own .ipynb finds it as it is now.
  function ownIpynb() {
    if (!own || !ipynbChanged || deleted) return null;
    ipynbChanged = false;
    return { path: work.tree.pathOf(nb.id), bytes: bytesOf({ kind: "notebook", name: nb.name }, nb) };
  }

  // One after another, until one fails or Stop is pressed: those that were
  // there as it began, and still are.
  async function runCells(cells) {
    stopAll = false;
    for (const cell of [...cells]) {
      if (!nb.cells.includes(cell)) continue;
      if (!await runCell(cell) || stopAll) break;
    }
  }

  // An example from the Reference goes into the cell being worked on when it
  // is the right kind (CSS into a Web cell's CSS box), or else into a new
  // cell below it. Returns what happened, for a screen reader.
  function insertExample({ code, lang, block }) {
    const kind = KIND_FOR[lang];
    if (!kind) return "";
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

  const offSettings = onSettings(() => { for (const cell of nb.cells) views.get(cell.id)?.showSettings(); });

  // ------------------------------------------------------------ download or share

  function openDownload() { return openDownloadDialog(nb, { own: own && !deleted }); }

  // What Find and Show me reach on this page: the notebook's actions, and
  // the cell being worked on's.
  const doings = {
    handlers: () => ({ ...notebookHandlers(), ...(current ? cellHandlers(current) : {}) }),
    openMenu(name) {
      if (name === "notebook") { notebookMenu(moreButton); return true; }
      const view = current && views.get(current.id);
      if (!view) return false;
      view.root.scrollIntoView({ block: "nearest" });
      if (name === "run" && !KINDS[current.kind].runs) return false;
      MENUS[name](current, name === "run" ? view.runMore : view.moreButton);
      return true;
    },
    control(name) {
      const view = current && views.get(current.id);
      if (name.startsWith("restart")) panel.open("python");
      return { "run-all": runAllButton, stop: runner.stopButton, ...panel.buttons, shell: panel.buttons.python, restart: runner.pane.restartButton, "restart-run-all": runner.pane.againButton,
        "run-cell": view?.runButton, clear: view?.clearButton }[name] || null;
    },
  };
  let unprovide = provide("page", doings);
  let at = 0;   // how far down the page was when it stepped aside for a file

  // ------------------------------------------------------------ start

  // Asked for from the column before this page was up.
  function doAsked() {
    if (column.takeAsked(nb.id) === "download") setTimeout(() => openDownload(), 0);
  }
  doAsked();

  layout();
  takeBar();
  if (nb.cells.length) setCurrent(nb.cells[0]);
  // A new notebook that was asked for opens ready to be typed in. As dewcode
  // opens, nobody has pressed anything, and the keyboard starts at the top.
  if (untouched() && navigator.userActivation?.hasBeenActive) focusCell(nb.cells[0]);

  // For Find: a heading, or a line of a cell, scrolled to, with the caret there.
  function goTo({ heading, cell: id, line }) {
    if (heading !== undefined) { outline = outlineNow(); goToHeading(heading); return; }
    const cell = nb.cells.find((c) => c.id === id);
    const view = cell && views.get(cell.id);
    if (!view) return;
    view.root.scrollIntoView({ block: "center" });
    const editor = view.editors[0];
    if (cell.kind === "text" && view.isWritten()) { focusCell(cell); return; }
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
    openPanel: panel.open,
    openSetting: panel.openSetting,
    openReference: panel.openReference,
    goTo,
    headings: () => outlineNow().map((h) => h.text),
    // For the cell in the intro (app/firstcell.js).
    draw: (container, output) => runner.showOutput(container, output),
    own: () => own && !deleted,
    // Whether code is running, for the folder on the computer (app/folder.js).
    busy: runner.busy,
    // Whether there is nothing to come back to: it was deleted, or it is a new
    // notebook left as it was made.
    isOver: () => deleted || isNothing(),
    // Another page is on show, and this one waits (main.js says how many do):
    // hidden, with its Python alive, its outputs and its place, and it comes
    // back as it was. Code that is running goes on. Python hears of every
    // change to My work meanwhile (app/work.js), and a file opened from here
    // has its Stop and its Python on the file's page (lent()).
    rest() {
      at = window.scrollY;
      bar.leave();
      unprovide();
      resting = true;
      panel.rest();
      runner.pane.againButton.hidden = true;   // it would run cells out of sight
      keeper.flush();
      workbench.hidden = true;
      cellsRoot.id = "";   // the notebook on show has it
    },
    wake() {
      resting = false;
      cellsRoot.id = "cells";
      putOnShow(main, workbench);
      panel.wake();
      runner.pane.againButton.hidden = false;
      takeBar();
      unprovide = provide("page", doings);
      column.setHeadings(outlineNow().map(({ level, text }) => ({ level, text })));
      scheduleOutline();
      for (const view of views.values()) for (const editor of view.editors) editor.requestMeasure();
      window.scrollTo(0, at);
      doAsked();
    },
    lent: () => ({ name: nb.name, folder: folderHere(), stop: runner.stopButton, says: runner.statusLine, pane: runner.pane, python: { root: runner.pane.root, sign: signInFile },
      handlers: () => {
        const { stop, restart } = notebookHandlers();
        return { stop, restart };
      } }),
    dispose() {
      if (disposed) return;
      disposed = true;
      bar.dispose();
      // Nothing isn't kept: otherwise every New notebook would leave one
      // behind. Anything else is saved only if it changed, so that looking at
      // a notebook doesn't make it the newest.
      if (isNothing()) {
        keeper.stop();
        work.forget(nb.id).catch(() => {});
      } else keeper.flush();
      offSettings();
      javaScript.dispose();
      window.removeEventListener("scroll", onScroll);
      clearTimeout(outlineTimer);
      offWork();
      offFolder();
      work.leavePython(engine);
      unprovide();
      if (resting) workbench.remove();
      for (const view of views.values()) view.dispose();
      window.removeEventListener("beforeprint", toPaper);
      window.removeEventListener("afterprint", runner.fromPaper);
      runner.dispose();
    },
  };
}
