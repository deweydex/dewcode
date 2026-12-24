// The notebook page: the cells and its buttons in the bar; Download
// or share is downloadwindow.js. main.js calls openNotebook() and later dispose().

import { Engine } from "./engine.js";
import { javaScriptIn } from "./javascript.js";
import { createEditor, insertAtCursor } from "./editor.js";
import { KIND_FOR } from "./reference.js";
import { headingsIn } from "./markdown.js";
import { filledIn } from "./pagefiles.js";
import { openDownloadDialog } from "./downloadwindow.js";
import { getNotebook } from "./store.js";
import { KINDS, newCell, newId, notRun, resultOf, usedPictures } from "./cells.js";
import { cellView, runState } from "./cellview.js";
import { bytesOf, isLive } from "./tree.js";
import * as work from "./work.js";
import { PY_MARKER } from "./formats.js";
import { appendOutput, keepOutput } from "./outputs.js";
import { interactControls } from "./interact.js";
import { missingFile } from "./missing.js";
import { moduleNotices } from "./modulenotice.js";
import { webFrame } from "./webframe.js";
import { downloadPage, linkInCell, makeProject, openPage } from "./webcell.js";
import { keepPicture } from "./pictures.js";
import { dragCell } from "./dragcell.js";
import { CellsInFile, fileText } from "./fileview.js";
import { onSettings } from "./settings.js";
import { sidePanel } from "./panel.js";
import { shellView } from "./shell.js";
import { copyText, el, icon, menu, toast, askIn } from "./ui.js";
import { pageBar, titleBlock } from "./pagetop.js";
import { offerOnce } from "./folderwindow.js";
import { saver } from "./saver.js";
import { shareBanner } from "./sharebanner.js";
import { savedWords, onFolderChange, whereKept } from "./folder.js";
import { menuFrom, provide, wordOf } from "./actions.js";

// mode: "own" (saved as it changes), "tour" (changes are not kept) or "shared"
// (from a link: the student's own from the first run or change on).
// onCopy(nb): the Tour is to be copied to My work. onKept(nb): a shared notebook
// is in My work now, and this page goes on as that notebook's. earlier: the
// copy My work already has of a shared notebook.
// column: the column on the left (column.js), which this fills with headings.
// unsaved: the notebook as another page left it, with something in it that
// couldn't be saved, which this page goes on trying to save.
export function openNotebook({ main, notebook, mode = "own", unsaved = false, onCopy, onKept, earlier = null, column }) {
  const nb = notebook;
  // Pictures whose words were deleted last time go now, when no undo can want them.
  for (const cell of nb.cells) if (cell.kind === "text" && cell.attachments) { const used = usedPictures(cell); if (used) cell.attachments = used; else delete cell.attachments; }
  const views = new Map();          // cell id -> { root, editors, output, ... }
  let current = null;
  let runCounter = 0;
  let running = false;
  let linesRunning = 0;             // the shell's, which wait for one another in Python
  let stopAll = false;
  let disposed = false;
  let resting = false;              // a file is on show in this page's place (rest, below)
  let file = null;                  // { cells, editor } while File view is up
  let pythonUsed = false;           // since Python last started, so a file run knows whether to start it again

  // ------------------------------------------------------------ the engine

  // Python starts with a copy of the student's work and runs code in this
  // notebook's folder; what a cell changes there is kept (app/work.js). The
  // Tour and a shared notebook have no folder: their code runs at the top.
  let own = mode === "own";
  const engine = new Engine({
    onStatus: (text, state) => showStatus(text, state),
    onVariables: (vars) => showVariables(vars),
    onRestart: () => {
      controls.forget();
      modules.clear();
      shell.restarted();
      ipynbChanged = false;
      pythonUsed = false;
      // The numbers begin again, and what the cells show is from before.
      runCounter = 0;
      file?.cells.allStale();
      for (const cell of nb.cells) if (cell.count) { cell.stale = true; views.get(cell.id)?.showState(); }
    },
    files: () => work.pythonFiles(own ? nb.id : null),
    onChanges: (changes) => work.fromPython(changes),
    onModules: (changed) => modules.changed(changed),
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
  engine.start();

  // ------------------------------------------------------------ the title

  // The notebook's name is its file name in its folder, so it can't be one
  // already there; a name that can't be used is said under it, and let go
  // when the title is left.
  const title = titleBlock({ name: nb.name, label: "Notebook name", whereTip: "The folder this notebook's code runs in", viewsLabel: "Show the notebook as" });
  title.input.readOnly = mode === "tour";
  title.saved.hidden = !own;
  title.saved.textContent = own ? savedWords(nb.id) || "" : "";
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
    title.input.value = nb.name;
    title.sayProblem(null);
  });
  // Kept in a folder on the computer, it is saved once it is there.
  const offFolder = onFolderChange(() => keeper.saySaved());
  // The notebook as cells, or as one Python file: two ways to see the page
  // under it, so the switch is by the title.
  const viewButton = (toFile, label, tip) => el("button", { type: "button", "aria-pressed": String(!toFile), "data-tip": tip, onclick: () => setView(toFile) }, label);
  title.views.append(viewButton(false, "Cells", "The notebook in cells"), viewButton(true, "File", "The whole notebook as one Python file"));
  // Renamed or deleted from the column, or from another tab.
  const offWork = work.onChange(() => {
    if (!own || deleted) return;
    const item = work.tree.get(nb.id);
    if (!item) return;
    if (item.deleted) { deleted = true; keeper.stop(); return; }
    title.where.textContent = runsAt();
    if (item.name !== savedName) {
      savedName = nb.name = item.name;
      if (document.activeElement !== title.input) title.input.value = item.name;
      if (!resting) sayName();
    }
    look();
  });
  function sayName() {
    document.title = `${nb.name} · dewcode`;
    column.setName(nb.name);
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
  const stopButton = el("button", { type: "button", class: "stop", hidden: "", "data-tip": "Stop the code that is running", onclick: () => stop() }, icon("stop"), "Stop");
  const moreButton = el("button", { type: "button", class: "quiet", "aria-label": "More for this notebook", "data-tip": "More for this notebook", "aria-haspopup": "menu", onclick: (e) => notebookMenu(e.currentTarget) }, icon("more"));
  // Says where a cell moved to, for a screen reader; the page shows it already.
  const announcer = el("p", { class: "visually-hidden", "aria-live": "polite" });

  const cellsRoot = el("div", { class: "notebook", id: "cells" });
  const area = el("div", { class: "notebook-area" }, cellsRoot);
  // The names the code has made, and under them the shell. Both stay as they
  // are while the panel shows something else.
  const names = el("div");
  const shell = shellView({ run: runLine, ready: () => linesRunning > 0 || !stillRunning(), complete: (code, line, column) => engine.complete(code, line, column), paths });
  showVariables([]);
  // The Reference opens on the language of the cell being worked on.
  const panel = sidePanel({ own: { variables: (box) => box.append(names, shell.root) }, language: () => (KINDS[current?.kind]?.runs ? current.kind : "python"), insert: () => insertExample, column });
  const workbench = el("div", { class: "workbench", "data-notebook": nb.id }, area, panel.handle, panel.aside, announcer);
  main.replaceChildren(workbench);
  const javaScript = javaScriptIn(workbench);
  const bar = pageBar({ column, label: "This notebook", title, area, panel });

  // The bar, the column and the browser's tab are this notebook's while it is
  // on show, and again when it comes back from a file (wake, below).
  function takeBar() {
    bar.put([runAllButton, stopButton, pythonChip, moreButton], statusLine);
    bar.take({ onHeading: goToHeading, onDownload: () => openDownload() });
    sayName();
  }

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
    if (!disposed) work.usePython(engine, nb);   // it may read its own .ipynb, and not write it
    try {
      await work.saveNotebook(nb);
    } catch {
      making = false;   // the next change tries again
      if (disposed) return;
      work.usePython(engine);
      if (!above) { above = banner.root; layout(); }
      banner.failed();
      return;
    }
    own = true;
    savedName = nb.name;
    if (!disposed) {
      if (document.activeElement !== title.input) title.input.value = nb.name;
      title.saved.hidden = false;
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
    const behind = () => own && !disposed && !deleted && !keeper.pending() && !running && !controls.busy() && work.tree.get(nb.id)?.written !== nb.written;
    if (!behind()) return;
    const newer = await getNotebook(nb.id).catch(() => null);
    if (!newer || !behind()) return;
    nb.written = newer.written;
    if (same(nb.cells, newer.cells)) return;
    const [asFile, at] = [!!file, window.scrollY];
    if (asFile) showCells();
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
    for (const gone of mine.values()) { dropView(gone); modules.used(gone, []); }
    if (current && !nb.cells.includes(current)) current = null;
    layout();
    if (current) views.get(current.id).root.classList.add("current");
    if (asFile) showFile();
    else if (focused && current && document.activeElement === document.body) focusCell(current);
    if (!resting) window.scrollTo(0, at);
    ipynbChanged = true;
    keeper.sayNews("Changed somewhere else just now, and shown as it is.");
  }

  // ------------------------------------------------------------ what a cell shows

  // Who looks for a file, for the account of one that isn't there (missing.js).
  const here = () => ({ name: whoRuns(), folder: folderHere(), move: own ? column.move : null });
  const showOutput = (container, o, cell = null) => appendOutput(container, o, {
    controls: () => controls.view(o, cell),
    under: () => [file && container === views.get(fileCell.id).output ? lineButton(o.text) : null, missingFile(o, here())],
  });

  function renderOutputs(cell) {
    const view = views.get(cell.id);
    if (!view) return;
    view.output.replaceChildren();
    for (const o of cell.outputs || []) showOutput(view.output, o);
  }

  // A line of the shell has its output with it.
  const outputOf = (cell) => cell.output || views.get(cell.id)?.output;

  function collect(cell, o) {
    if (controls.receive(o)) return;
    const output = keepOutput(cell.outputs, o);
    const under = outputOf(cell);
    if (under) showOutput(under, output, cell);
  }

  function askInput(cell, prompt, answer) {
    askIn(outputOf(cell), prompt, (value) => {
      collect(cell, { type: "stream", name: "stdout", text: `${prompt}${value}\n` });
      answer(value);
    });
  }

  const controls = interactControls({
    call: (id, values, cell, onOutput) => engine.callWidget(id, values, { onOutput, onInput: (prompt, answer) => askInput(cell, prompt, answer), onModules: (used) => modules.used(cell, used) }),
    draw: showOutput,
    changed: () => scheduleSave(),
    onBusy: () => syncStop(),
  });

  // A Web cell's page, with the files it uses in it. What a cell above has
  // just written is in My work first, so its picture is there to show.
  async function renderWeb(cell, view) {
    await work.settled();
    const page = await filledIn(cell, folderHere(), { blank: true });
    if (disposed || views.get(cell.id) !== view) return;
    view.page ||= webFrame(view.output, { here, onLink: (to) => linkInCell(view.output, to, folderHere()) });
    view.page.show(page, "Web cell page");
  }

  // Under a cell that used a module whose file has changed since.
  const modules = moduleNotices(() => [...nb.cells, fileCell].filter((cell) => views.has(cell.id)).map((cell) => ({
    cell, notice: views.get(cell.id).notice,
    ...(cell === fileCell ? { run: "this run", button: { word: "Run the file", press: () => runFile() } }
      : { run: "this cell", button: { word: "Restart and run to here", tip: "Start Python afresh, then run each cell from the top down to this one", press: () => restartAndRunTo(cell) } }),
  })));

  // ------------------------------------------------------------ cells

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
      clear: () => { clearCell(cell); scheduleSave(); },
      work: () => setCurrent(cell),
      edited: () => edited(cell),
      written: () => scheduleOutline(),
      hide: (key, hidden) => setHidden(cell, key, hidden),
      drag: (e) => startDrag(cell, e),
      move: (by) => { moveCellTo(cell, nb.cells.indexOf(cell) + by); view.grip.focus(); },
      menu: (name, button) => MENUS[name](cell, button),
      paths,
      complete: (code, line, column) => engine.complete(code, line, column),
      picture: async (file) => {
        const name = await keepPicture(cell, file);
        if (name) edited(cell);
        return name;
      },
    });
    views.set(cell.id, view);
    if (cell.kind !== "text") renderOutputs(cell);
    return view;
  }

  function edited(cell) {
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
      modules.draw();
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
    const root = el("section", { class: "cell current file-cell", "data-kind": "python", "aria-label": "The notebook as one Python file" });
    const state = runState(fileCell, root, { tip: "Clear what the file showed", clear: () => clearCell(fileCell), numbered: false });
    const foot = el("div", { class: "cell-foot" },
      el("button", { type: "button", class: "run-button", "data-tip": "Start Python afresh and run the file", "data-key": "Shift+Enter", onclick: () => runFile() }, icon("run"), "Run the file"),
      state.words,
      el("span", { class: "run-hint", "aria-hidden": "true" }, "from the top, in a fresh Python"),
      state.clearButton);
    const skips = el("p", { class: "file-skips" });
    root.append(el("div", { class: "cell-body" }, host, foot, skips, notice, output));
    const view = { root, host, foot, skips, notice, output, editors: [], showState: state.show, showSettings: state.show,
      dispose() { for (const editor of this.editors) editor.destroy(); } };
    views.set(fileCell.id, view);
    views.get(fileCell.id)?.showState();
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
    fileCell.stale = fileCell.count && text !== ranText;
    views.get(fileCell.id)?.showState();
    showSkips();
    scheduleOutline();
    scheduleSave();
  }

  function setView(toFile) {
    if (!!file === toFile) return;
    // The page stays where it is, unless its title has been scrolled past:
    // then it goes to the same place in the other view.
    const scrolled = title.block.getBoundingClientRect().bottom < barBottom();
    if (toFile) showFile(); else showCells();
    [...title.views.children].forEach((b, i) => b.setAttribute("aria-pressed", String(!!i === toFile)));
    labelRunAll();
    panel.changed("reference");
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
    fileCell.stale = fileCell.count && text !== ranText;
    views.get(fileCell.id)?.showState();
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
      if (nb.cells.includes(cell) && cell.source === source && cell.css === css && cell.js === js) { views.get(cell.id)?.showState(); continue; }
      dropView(cell);
    }
    layout();
    if (at) setCurrent(at.cell);
  }

  const lineAt = (n) => { const { doc } = file.editor.state; return doc.line(Math.min(Math.max(n + 1, 1), doc.lines)); };
  const barBottom = () => document.querySelector(".bar").getBoundingClientRect().bottom;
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
    if (stillRunning()) return;
    const view = views.get(fileCell.id);
    const text = fileCell.source;
    // The output is what a run is for: it is brought into sight.
    const show = () => { if (file && view.output.getBoundingClientRect().bottom > innerHeight - 48) view.foot.scrollIntoView({ block: "center" }); };
    const done = carryOut(fileCell, (handlers) => {
      if (pythonUsed) restart();   // the file runs once Python is there again
      pythonUsed = true;
      return engine.runFile({ code: text, filename: fileName(), own: ownIpynb() }, handlers);
    });
    show();
    const { ok, neverRan } = await done;
    if (!neverRan) ranText = text;
    if (ok && !fileCell.outputs.length) collect(fileCell, { type: "note", text: "The file ran and showed nothing. A file shows only what it is told to: a value on a line of its own, which a cell would show, needs print() here." });
    show();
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

  const headingLine = (h) => { const p = file.cells.placeOf(h.cell); return p ? p.body + h.line : 0; };

  function goToHeading(i) {
    const h = outline[i];
    if (file) { if (h) { goToLine(headingLine(h)); column.mark(i); } return; }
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
    const line = barBottom() + 48;
    let at = -1;
    outline.forEach((h, i) => {
      const top = file ? lineTop(headingLine(h)) : headingPlace(h)?.getBoundingClientRect().top;
      if (top <= line) at = i;
    });
    column.mark(at);
  }
  const onScroll = () => { cancelAnimationFrame(readingFrame); readingFrame = requestAnimationFrame(markReading); };
  window.addEventListener("scroll", onScroll, { passive: true });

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
    controls.forget(cell);
  }

  function removeCell(cell) {
    const index = nb.cells.indexOf(cell);
    nb.cells.splice(index, 1);
    dropView(cell);
    modules.used(cell, []);
    if (current === cell) current = null;
    layout();
    scheduleSave();
    // The keyboard goes to the same button of the cell now in its place.
    const next = nb.cells[Math.min(index, nb.cells.length - 1)];
    (next ? views.get(next.id).moreButton : cellsRoot.querySelector(".empty-notebook button"))?.focus({ preventScroll: true });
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
    const { kind: before, source, hideCode, hideOutput } = cell;
    const was = resultOf(cell);
    const changes = { kind, ...notRun() };
    if (kind === "web") changes.css = cell.css ?? "";
    if (!KINDS[kind].runs) changes.hideCode = changes.hideOutput = false;
    change(cell, changes);
    toast(`Now ${KINDS[kind].a} ${KINDS[kind].label} cell.`, { action: "Undo", onAction: () => {
      setView(false);
      change(cell, { kind: before, hideCode, hideOutput, ...was, stale: !!was.count && (was.stale || cell.source !== source) });
    } });
  }
  // What a cell is, changed: it is drawn afresh.
  function change(cell, changes) {
    dropView(cell);
    modules.used(cell, []);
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

  function clearCell(cell) {
    controls.forget(cell);
    modules.used(cell, []);
    Object.assign(cell, notRun());
    renderOutputs(cell);
    views.get(cell.id)?.showState();
  }

  function clearAllOutputs() {
    const saved = nb.cells.map((c) => [c, resultOf(c)]);
    nb.cells.forEach(clearCell);
    scheduleSave();
    toast("Every output cleared.", { action: "Undo", onAction: () => {
      for (const [c, was] of saved) { Object.assign(c, was); renderOutputs(c); views.get(c.id)?.showState(); }
      scheduleSave();
    } });
  }

  // Python reads every file as it now is, and has the names a cell needs when
  // it gets to it.
  async function restartAndRun(cells) {
    stopAll = true;
    javaScript.stop();
    await restart();
    await runCells(cells);
  }

  // From the notice under a cell, whose button is about to go: the keyboard
  // stays with the cell.
  function restartAndRunTo(cell) {
    const view = views.get(cell.id);
    if (cell.hideCode) view.focusStub("hideCode"); else view.runButton.focus();
    return restartAndRun(nb.cells.slice(0, nb.cells.indexOf(cell) + 1));
  }

  // What this notebook's page can do, for its menus, Find and Show me.
  function notebookHandlers() {
    const busy = !stopButton.hidden;
    const cells = () => !file;
    return {
      ...(own && work.tree.get(nb.id) ? column.notebookHandlers(nb.id) : null),
      "run-all": { run: () => runWhole(), when: () => !busy, word: () => (file ? "Run the file" : wordOf("run-all")) },
      "file-view": { run: () => setView(!file), word: () => (file ? "Show as cells" : wordOf("file-view")) },
      "clear-all": { run: () => clearAllOutputs(), when: cells, disabled: () => !nb.cells.some((c) => c.outputs?.length || c.count) },
      "show-hidden": { run: () => showAllHidden(), when: () => cells() && nb.cells.some((c) => c.hideCode || c.hideOutput) },
      rename: { run: () => { title.input.focus(); title.input.select(); }, when: () => mode !== "tour" },
      download: { run: () => openDownload() },
      stop: { run: () => stop(), when: () => busy },
      restart: { run: () => restart() },
      "restart-run-all": { run: () => restartAndRun(nb.cells), when: () => cells() && !resting },
      variables: { run: () => panel.open("variables") },
      shell: { run: () => { panel.open("variables"); shell.focus(); } },
      reference: { run: () => panel.open("reference") },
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
      clear: { run: () => { clearCell(cell); scheduleSave(); }, when: () => runs() && !views.get(cell.id)?.clearButton.hidden },
      "hide-code": { run: () => setHidden(cell, "hideCode", !cell.hideCode), when: runs, word: () => (cell.hideCode ? "Show code" : "Hide code") },
      "hide-output": { run: () => setHidden(cell, "hideOutput", !cell.hideOutput), when: runs, word: () => (cell.hideOutput ? "Show output" : "Hide output") },
      "open-page": { run: () => openPage(cell, here, nb.name), when: web },
      "make-project": { run: () => makeProject(cell, folderHere(), nb.name), when: web },
      "download-page": { run: () => downloadPage(cell, folderHere(), nb.name, cellNumber(cell)), when: web },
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
    if (column.isFolded()) items.push(null, ...column.footItems(anchor));
    menu(anchor, items);
  }

  function pythonMenu(anchor) {
    menu(anchor, [{ note: pythonStatus }, ...menuFrom("python", notebookHandlers())]);
  }

  function copyCode(cell) {
    const text = cell.kind === "web"
      ? [cell.source, cell.css?.trim() && `<style>\n${cell.css}\n</style>`, cell.js?.trim() && `<script>\n${cell.js}\n</script>`].filter(Boolean).join("\n\n")
      : cell.source;
    copyText(text, { code: true });
  }

  function syncStop() {
    const busy = running || controls.busy();
    if (busy === !stopButton.hidden) return;
    // The keyboard stays on whichever of the two is showing.
    const had = document.activeElement === runAllButton || document.activeElement === stopButton;
    stopButton.hidden = !busy;
    runAllButton.hidden = busy;
    if (had) (busy ? stopButton : resting ? pythonChip : runAllButton).focus();
  }

  // ------------------------------------------------------------ running

  // One thing runs at a time; asked for another, this says so.
  function stillRunning() {
    if (running) toast("The code is still running. Wait for it, or press Stop.");
    return running;
  }

  async function runCell(cell) {
    if (cell.kind === "text") { views.get(cell.id).write(); return true; }
    if (stillRunning()) return false;
    const { ok } = await carryOut(cell, async (handlers) => {
      if (cell.kind === "web") { await renderWeb(cell, views.get(cell.id)); return { ok: true, ms: 0 }; }
      if (cell.kind === "javascript") return javaScript.run(cell.source, handlers.onOutput);
      pythonUsed = true;
      return engine.run({ kind: cell.kind, code: cell.source, number: cellNumber(cell), own: ownIpynb() }, handlers);
    });
    scheduleSave();
    return ok;
  }

  // Runs what a cell holds, or the whole file: begin(handlers) sets it going
  // and gives its result (app/engine.js says what is in one).
  async function carryOut(cell, begin) {
    running = true;
    syncStop();
    const { output, root } = views.get(cell.id);
    const { outputs, source } = cell;
    controls.forget(cell);
    modules.used(cell, []);
    cell.outputs = [];
    output.replaceChildren();
    root.classList.remove("failed");
    let result;
    try {
      result = await begin({
        onOutput: (o) => collect(cell, o),
        onInput: (prompt, answer) => askInput(cell, prompt, answer),
        onModules: (used) => modules.used(cell, used),
      });
    } finally {
      running = false;
      syncStop();
    }
    if (result.neverRan) {   // what it showed before still stands
      cell.outputs = outputs;
      renderOutputs(cell);
      if (result.why) showOutput(output, { type: "note", text: result.why });
      ipynbChanged = true;   // Python never had the .ipynb it would have been given
    } else if (result.restarted) Object.assign(cell, { ...notRun(), outputs: cell.outputs });
    else Object.assign(cell, { count: ++runCounter, at: Date.now(), ms: result.ms, ok: result.ok, stale: cell.source !== source });
    views.get(cell.id)?.showState();
    return result;
  }

  // A line of the shell (app/shell.js), on the notebook's names.
  async function runLine(code, line) {
    linesRunning++;
    running = true;
    pythonUsed = true;
    syncStop();
    try {
      const { neverRan, why } = await engine.run({ kind: "python", code, number: line.number, own: ownIpynb(), shell: true },
        { onOutput: (o) => collect(line, o), onInput: (prompt, answer) => askInput(line, prompt, answer) });
      if (neverRan) ipynbChanged = true;
      if (why) showOutput(line.output, { type: "note", text: why });
    } finally {
      linesRunning--;
      running = linesRunning > 0;
      syncStop();
    }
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

  function runWhole() { return file ? runFile() : runCells(nb.cells); }

  // The running cell ends, and those that were to follow it don't run.
  function stop() {
    stopAll = true;
    engine.stop();
    javaScript.stop();
  }

  function restart() {
    showStatus("Starting Python again…", "busy");
    return engine.restart();
  }

  // ------------------------------------------------------------ the panel's own part, and what it asks

  function showVariables(variables) {
    if (!variables.length) { names.replaceChildren(el("p", { class: "panel-note" }, "Names your code makes appear here after a cell runs.")); return; }
    const table = el("table", { class: "var-table" });
    for (const v of variables) table.append(el("tr", {}, el("td", {}, v.name), el("td", {}, el("div", { class: "type" }, v.type), el("div", { class: "value" }, v.value))));
    names.replaceChildren(table);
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

  const offSettings = onSettings(() => { for (const cell of [...nb.cells, fileCell]) views.get(cell.id)?.showSettings(); });

  // ------------------------------------------------------------ download or share

  function openDownload() { return openDownloadDialog(nb, { own: own && !deleted }); }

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
      if (name === "run" && !KINDS[current.kind].runs) return false;
      MENUS[name](current, name === "run" ? view.runMore : view.moreButton);
      return true;
    },
    control(name) {
      const view = current && views.get(current.id);
      return { "run-all": runAllButton, "file-view": title.views.children[file ? 0 : 1], stop: stopButton, ...panel.buttons,
        "run-cell": view?.runButton, clear: view?.clearButton }[name] || null;
    },
  };
  let unprovide = provide("page", doings);
  let at = 0;   // how far down the page was when it stepped aside for a file

  // ------------------------------------------------------------ start

  // Asked for from the column before this page was up.
  function doAsked() {
    const asked = column.takeAsked(nb.id);
    if (asked === "settings") setTimeout(() => panel.open("settings"), 0);
    else if (asked === "download") setTimeout(() => openDownload(), 0);
  }
  doAsked();

  layout();
  takeBar();
  if (nb.cells.length) setCurrent(nb.cells[0]);

  // For Find: a heading, or a line of a cell, scrolled to, with the caret there.
  function goTo({ heading, cell: id, line }) {
    if (heading !== undefined) { outline = outlineNow(); goToHeading(heading); return; }
    const cell = nb.cells.find((c) => c.id === id);
    if (file) { if (cell) goToLine(file.cells.placeOf(cell).body + line, true); return; }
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
    openSetting: panel.openSetting,
    openReference: panel.openReference,
    goTo,
    headings: () => outlineNow().map((h) => h.text),
    // For the cell in the intro (app/firstcell.js).
    draw: (container, output) => showOutput(container, output),
    own: () => own && !deleted,
    // Whether code is running, for the folder on the computer (app/folder.js).
    busy: () => running || controls.busy(),
    // A file opened from the column shows in this page's place. The notebook
    // isn't left: it waits, hidden, with its Python alive, its outputs and
    // its place, and comes back as it was. While it waits, its Stop and its
    // Python's chip are in the file's bar (lent()), and Python hears of every
    // change to the file (app/work.js).
    rest() {
      at = window.scrollY;
      bar.leave();
      unprovide();
      resting = true;
      panel.rest();
      keeper.flush();
      workbench.hidden = true;
    },
    wake() {
      resting = false;
      for (const other of [...main.children]) if (other !== workbench) other.remove();
      workbench.hidden = false;
      panel.wake();
      takeBar();
      unprovide = provide("page", doings);
      column.setHeadings(outlineNow().map(({ level, text }) => ({ level, text })));
      scheduleOutline();
      for (const view of views.values()) for (const editor of view.editors) editor.requestMeasure();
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
      bar.dispose();
      // A new notebook left as it was made, empty and unnamed, isn't kept:
      // otherwise every New notebook or first visit would leave one behind.
      // Otherwise it is saved only if something changed, so that looking at a
      // notebook doesn't make it the newest.
      if (own && !deleted && !nb.cells.length && /^Untitled notebook( \d+)?$/.test(nb.name)) {
        keeper.stop();
        work.forget(nb.id).catch(() => {});
      } else keeper.flush();
      offSettings();
      shell.dispose();
      javaScript.dispose();
      window.removeEventListener("scroll", onScroll);
      clearTimeout(outlineTimer);
      offWork();
      offFolder();
      work.usePython(null);
      unprovide();
      if (resting) workbench.remove();
      for (const view of views.values()) view.dispose();
      engine.terminate();
    },
  };
}
