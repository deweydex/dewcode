// A website's page: an .html file open with the stylesheets and scripts it uses,
// a tab for each, and beside them the page they make, on the Canvas
// (sitecanvas.js), which keeps up as they are typed. Pressing any of them in My
// work opens it here, at its tab; site.js says which files belong together.
//
// Point and change, on the Canvas, joins the two. A press on anything on the page
// gives it a tab of its own, with the lines of every file that it comes from
// (gathering.js); pointing at a line of code lights up what the line is about; and
// a double press on words lets them be typed where they stand. All of it changes
// the files' own text, by way of their editors, so there is one website and not
// two that must agree.
//
// Each file keeps itself (heldfile.js), as one does on a page of its own, and
// the title is the name of the file whose tab was turned to last.

import { EditorView, historyKeymap, keymap } from "../vendor/editor.js";
import { menuFrom, provide } from "./actions.js";
import { pageZip } from "./downloads.js";
import { createEditor, insertAtCursor } from "./editor.js";
import { differenceOf, endingOf, indentOf, languageOf } from "./files.js";
import { filesOnPage } from "./filesused.js";
import { onFolderChange } from "./folder.js";
import { gatherLines, gathering } from "./gathering.js";
import { heldFile, takeUp } from "./heldfile.js";
import { sliders } from "./knobs.js";
import { readCode, rewritten, thingAt } from "./pagecode.js";
import { asOneFile } from "./pagefiles.js";
import { pageBar, putOnShow, titleBlock } from "./pagetop.js";
import { sidePanel } from "./panel.js";
import { REFERENCE_FOR, TAKES } from "./reference.js";
import { barePage, lineFor, pageFor, SMALL_PAGE, wholeSite } from "./site.js";
import { siteCanvas } from "./sitecanvas.js";
import { isLive } from "./tree.js";
import { download, el, icon, menu, slug, toast } from "./ui.js";
import { onePage, pageTitle } from "./webpage.js";
import { count } from "./words.js";
import * as work from "./work.js";

const HINTS = { html: "Write HTML here.", css: "Write CSS here.", javascript: "Write JavaScript here." };
const NOTHING_READ = { things: [], rules: [], media: [], asks: [], strings: "", whole: true };
const READ_MOST = 400_000;   // letters: a longer file is a library, and not read for what is in it
const A_FEW = 8;             // lines: a thing with more in it has only its first and last gathered
const ONE_STEP = 500;        // ms: changes closer together than this are undone together, as in an editor

const undo = historyKeymap.find(({ key }) => key === "Mod-z").run;

// What is needed to open a file as part of a website: { page, files, unused },
// page being the id of the page it goes with, files what takeUp gives for each,
// and unused as wholeSite has it. Null when it is to be opened alone.
export async function siteWith(id) {
  const page = await pageFor(work.tree, work.bytesFor, id).catch(() => null);
  if (!page) return null;
  const all = await wholeSite(work.tree, work.bytesFor, page);
  const files = (await Promise.all(all.files.map((item) => takeUp(item.id)))).filter(Boolean);
  return files[0]?.id === page && files.some((file) => file.id === id) ? { page, files, unused: all.unused } : null;
}

// site: what siteWith gave for the file id. column, notebook and reopen are as
// openFile in filepage.js has them. onTurn(id, page): a tab was turned to, so the
// address is that file's now; page is the id of the website's page.
export function openSite({ main, id, site, column, notebook = null, reopen, onTurn }) {
  let pageId = site.page;        // the page on the Canvas
  let from = notebook;
  let order = [];                // the ids of its files, as their tabs stand
  let { unused } = site;         // those of them the page has no line for yet
  let last = id;                 // the file whose tab was turned to last
  let tab = id;                  // the tab on show: that file's, or "thing"
  let chosen = null;             // what was pressed on the page, as inpage.js tells of it
  let chosenAt = null;           // where it starts in the HTML
  let under = null;              // what is pointed at
  let byUs = false;              // the editors are being changed from elsewhere, not by the student
  let steps = [];                // which file each change was to, for undoing from the page
  let stepped = 0;
  let trail = [];                // the pages gone through by links, on the way here
  const ran = new Set();         // pages that were on the Canvas, or are to be, by a link pressed there
  let disposed = false;

  // ---------------------------------------------------------------- the files

  const files = new Map();   // id -> { id, name, language, held, read, view, slide, box, heading, none }

  function hold({ id: which, bytes, written, unsaved }) {
    if (files.has(which)) return;
    const { name } = work.tree.get(which);
    const file = { id: which, name, language: languageOf(name), read: NOTHING_READ, view: null, slide: null };
    file.held = heldFile({ id: which, bytes, written, name: () => file.name,
      say: (words) => { title.saved.textContent = words; },
      onSaved: () => {},
      onOther(goesOn) {
        if (file.view && goesOn) {
          byUs = true;
          file.held.putIn(file.view);
          byUs = false;
        } else redrawEditor(file);
        readAgain(file);
        canvas.update("other");
        sortOut();
      },
    });
    if (!file.held.words) return;   // not words, whatever its name says
    files.set(which, file);
    file.heading = el("h2", {});
    file.none = el("p", { class: "file-none", hidden: "" });
    file.host = el("div", { class: "cell-editor" });
    file.box = el("section", { class: "site-file" }, file.heading, file.none, file.host);
    readAgain(file);
    if (unsaved) file.held.touched();
  }

  function readAgain(file) {
    const { text } = file.held;
    file.read = text.length > READ_MOST ? NOTHING_READ : readCode(file.language, text);
  }
  const pageFile = () => files.get(pageId);
  // A file goes by its name, or if two of them share one, by where it is from the
  // page's folder: css/style.css.
  const callOf = (file) => (order.some((one) => one !== file.id && files.get(one).name === file.name)
    ? work.tree.relativePath(file.id, work.tree.get(pageId)?.parent ?? null) : file.name);

  // Which files the page uses, found again: one may have been named in it, or
  // made, or taken away.
  let sorting = null;
  function sortOut() {
    clearTimeout(sorting);
    sorting = setTimeout(async () => {
      const at = pageId;
      if (disposed || !isLive(work.tree.get(at))) return;
      const { files: items, unused: without } = await wholeSite(work.tree, canvas.bytesFor, at);
      const wanted = await Promise.all(items.filter((item) => !files.has(item.id)).map((item) => takeUp(item.id)));
      if (disposed || at !== pageId) return;
      wanted.filter(Boolean).forEach(hold);
      setOrder(items.map((item) => item.id), without);
    }, 250);
  }
  function setOrder(ids, without) {
    const now = ids.filter((one) => files.has(one));
    // The file being written in keeps its tab, though the page no longer names it.
    if (files.has(last) && !now.includes(last)) { now.push(last); without.add(last); }
    const same = now.join() === order.join();
    const sameUse = [...without].join() === [...unused].join();
    order = now;
    unused = without;
    if (!same) drawFiles(); else if (!sameUse && tab === "thing") mark(true);
    if (!same || !sameUse) canvas.update("typed");
  }

  // ---------------------------------------------------------------- the title and the bar

  const title = titleBlock({ name: work.tree.get(id).name, label: "File's name", whereTip: "The folder this website is in",
    problemWith: (wanted) => work.tree.nameProblem(wanted, "file", work.tree.get(last)?.parent ?? null, last),
    rename: async (wanted) => { if (!disposed) await column.rename(last, wanted); } });

  const save = el("button", { type: "button", class: "quiet", "aria-haspopup": "menu", onclick: () => menu(save, downloads()) }, icon("download"), "Download");
  const more = el("button", { type: "button", class: "quiet", "aria-label": "More for this file", "data-tip": "More for this file", "aria-haspopup": "menu", onclick: () => fileMenu() }, icon("more"));
  let backLink = null;
  function drawBar() {
    backLink = from && el("a", { class: "bar-back", href: from.hash, "data-tip": `Back to ${from.name}, as you left it` }, el("span", { "aria-hidden": "true" }, "\u2039"), el("span", { class: "bar-back-name" }, from.name));
    bar.put({ back: backLink, tools: [from?.stop, save, more] });
  }
  function fileMenu() {
    const items = menuFrom("file", { ...column.fileHandlers(last), "file-rename": { run: rename } });
    if (column.isFolded()) items.push(null, ...column.footItems(more));
    menu(more, items);
  }
  function rename() {
    title.input.focus();
    const { name } = files.get(last);
    title.input.setSelectionRange(0, name.lastIndexOf(".") > 0 ? name.lastIndexOf(".") : name.length);
  }

  // ---------------------------------------------------------------- downloads

  const downloads = () => [
    { id: "site-one", label: "The website as one file (.html)", run: () => downloadOne() },
    { id: "site-files", label: "The website\u2019s files (.zip)", run: () => downloadFiles() },
    null,
    { id: "file-download", label: `Only ${files.get(last).name}`, run: () => column.fileHandlers(last)["file-download"].run() },
  ];
  const titleOf = () => pageTitle({ source: pageFile().held.text }, pageFile().name);
  const nameToGive = () => slug(titleOf()) || "website";
  async function downloadOne() {
    const page = await asOneFile(pageFile().held.text, work.tree.get(pageId).parent, async (one) => files.get(one)?.held.text ?? new TextDecoder().decode((await work.bytesFor([one])).get(one)));
    download(new Blob([onePage(page, titleOf())], { type: "text/html" }), `${nameToGive()}.html`);
    const { found } = await filesOnPage(work.tree, work.bytesFor, { source: pageFile().held.text }, work.tree.get(pageId).parent);
    const others = found.filter(({ item, how }) => how === "linked" && item.id !== pageId).map(({ item }) => item);
    const names = (list) => list.map(({ name }) => name).join(", ");
    const left = [page.tooBig.length && `Too large to go inside the page: ${names(page.tooBig)}.`, others.length && `One file holds one page, without those that its links go to: ${names(others)}.`].filter(Boolean);
    if (left.length) toast(`${left.join(" ")} The website's files (.zip) have everything.`, { timeout: 0 });
  }
  async function downloadFiles() {
    await saveAll();
    const { blob, index } = await pageZip({ source: pageFile().held.text }, work.tree.get(pageId).parent, titleOf(), pageFile().name, [...unused]);
    download(blob, `${nameToGive()}.zip`);
    if (index.includes("/")) toast(`Once it is unzipped, the page is ${index}, since its code uses files outside its own folder.`);
  }

  // ---------------------------------------------------------------- the page

  const tabs = el("div", { class: "site-tabs", role: "tablist", "aria-label": "The website's files" });
  const about = el("div", { class: "site-about" });
  const boxes = el("div", { class: "site-files", id: "site-files", role: "tabpanel" });
  const page = el("div", { class: "notebook file-page site-page" }, title.block, el("div", { class: "file-body" }, tabs, about, boxes));
  const area = el("div", { class: "notebook-area" }, page);
  const back = el("button", { type: "button", class: "quiet small site-back", hidden: "", onclick: () => goTo(back.dataset.to) });

  const canvas = siteCanvas({
    back,
    page: () => pageId,
    files: () => order.filter((one) => !unused.has(one)).map((one) => files.get(one)).map((file) => ({ id: file.id, name: callOf(file), text: file.held.text, read: file.read })),
    textOf: (one) => files.get(one)?.held.text ?? null,
    waits: () => !!work.tree.get(pageId)?.arrived && !ran.has(pageId),
    run: () => work.run({ patches: [{ id: pageId, arrived: false }] }),   // the change draws it
    chosen: () => chosen && { n: chosen.n, steps: chosen.steps },
    goTo,
    show: (which, at) => { turnTo(which); goToPlace(files.get(which), at); },
    put: (which, start, end, insert) => putIn(files.get(which), start, end, insert),
    make: makeFile,
    // The files with something in them that the page has no line for.
    unused: () => [...unused].map((one) => files.get(one)).filter((file) => file?.held.text.trim()).map((file) => ({ id: file.id, name: callOf(file) })),
    join: writeLine,
    starts,
    heard: {
      under(now) { under = now?.n === undefined || (now.n === null && !now.chain) ? null : now; drawTabs(); if (tab !== "thing") mark(); },
      chosen(now) { choose(now); show("thing"); },
      still(now) { choose(now); drawTabs(); drawAbout(); mark(true); },
      gone() { if (chosen) letGo(); },
      writing() { typed = { text: pageFile().held.text, things: pageFile().read.things }; drawAbout("Type on the page. Enter keeps the words, and Escape puts them back."); },
      wrote: writeWords,
      written(now) { choose(now); drawAbout(); },
      notItsWords(now) { choose(now); show("thing"); drawAbout(canvas.wordsOf(now) ? null : "A script changed these words as the page ran, so they are changed there."); },
      escape() { letGo(true); },
      undo: undoLast,
    },
  });

  const panel = sidePanel({ own: { canvas: { root: canvas.root, stays: true }, ...(from?.python && { python: from.python }) },
    language: () => REFERENCE_FOR[endingOf(files.get(last).name)] || "web", insert: () => insertExample });
  const workbench = el("div", { class: "workbench on-site", "data-file": id }, area, panel.handle, panel.aside);
  const bar = pageBar({ label: "This file", title, area, panel, column });

  // ---------------------------------------------------------------- editors

  const paths = work.pathsFrom(() => work.tree.get(last)?.parent ?? null);

  // A file's editor is made when the file is first shown.
  function shownEditor(file) {
    if (file.view) return file;
    const { held } = file;
    const why = held.whyNot();
    file.why = why && el("p", { class: "file-note" }, why);
    if (why) file.host.before(file.why);
    file.slide = file.language === "javascript" ? null : sliders({ language: file.language, measure: (what) => canvas.measure(what) });
    const doc = held.shown();
    file.view = createEditor({
      parent: file.host, doc, language: doc.length < held.text.length ? "plain" : file.language, label: `${file.name}, its text`, readOnly: held.looking,
      indent: indentOf(held.text, "  "), hint: HINTS[file.language], paths,
      more: [gathering, file.slide?.extension || [],
        EditorView.updateListener.of((update) => { if (update.docChanged) changed(file, update); }),
        EditorView.domEventHandlers({
          mousemove(e, view) { if (canvas.pointing && !e.buttons) light(file, view.posAtCoords({ x: e.clientX, y: e.clientY }, false)); },
          mouseleave() { light(null); },
        }),
        // Where there is no number or colour for a slider.
        keymap.of([{ key: "Alt-Enter", run: (view) => pointFrom(file, view.state.selection.main.head) }])],
    });
    return file;
  }
  function redrawEditor(file) {
    if (!file.view) return;
    file.view.destroy();
    file.view = null;
    file.why?.remove();
    if (!file.box.hidden && file.box.isConnected) shownEditor(file);
  }

  function changed(file, update) {
    if (!byUs) {
      file.held.type(update.state.doc.toString());
      const undoing = update.transactions.some((one) => one.isUserEvent("undo"));
      if (!undoing && (steps.at(-1) !== file.id || performance.now() - stepped > ONE_STEP)) steps.push(file.id);
      stepped = performance.now();
    }
    readAgain(file);
    if (file.id === pageId && chosen) {
      if (chosenAt !== null) chosenAt = update.changes.mapPos(chosenAt, 1);
      chosen.n = file.read.things.find((thing) => thing.from === chosenAt)?.n ?? null;
    }
    drawCounts();
    if (byUs) return;
    canvas.update("typed");
    sortOut();
  }

  // Undo pressed on the page takes back the last change to any of the files.
  function undoLast() {
    while (steps.length) {
      const file = files.get(steps.pop());
      const was = file?.held.text;
      if (file?.view) undo(file.view);
      if (file && file.held.text !== was) return;
    }
  }

  // Words typed on the page, into the HTML they came from. The numbers of the
  // tags among them are those the page had when the typing began.
  let typed = null;
  function writeWords(n, now) {
    const { held, read } = pageFile();
    const place = read.things[n]?.words;
    const change = place && typed && differenceOf(held.text.slice(place.from, place.to), rewritten(typed.text, typed.things, n, now));
    if (change) shownEditor(pageFile()).view.dispatch({ changes: { from: place.from + change.from, to: place.from + change.to, insert: change.insert }, userEvent: "input.type.page" });
  }

  // A file that the page asks for and My work has not, made with nothing in it.
  async function makeFile(folder, name) {
    const { item } = await work.run(() => work.tree.planNewFile(folder, name, new Uint8Array()));
    if (!files.has(item.id)) hold(await takeUp(item.id));
    if (!order.includes(item.id)) order.push(item.id);
    drawFiles();
    turnTo(item.id);
    files.get(item.id).view.focus();
    sortOut();
  }

  const pathTo = (which) => work.tree.relativePath(which, work.tree.get(pageId).parent);
  function putIn(file, from, to, insert) { shownEditor(file).view.dispatch({ changes: { from, to, insert }, userEvent: "input" }); }

  // The line in the page that makes it use a file.
  function writeLine(which) {
    const { from: at, insert } = lineFor(pathTo(which), pageFile().held.text, pageFile().read.things);
    putIn(pageFile(), at, at, insert);
    turnTo(pageId);
    goToPlace(pageFile(), at + insert.length - insert.trimStart().length);
  }

  // What a page with nothing in it can start from: [{ words, run }].
  function starts() {
    const others = order.filter((one) => one !== pageId);
    const start = (words, texts) => ({ words, run() {
      for (const [which, text] of texts) putIn(files.get(which), 0, files.get(which).held.text.length, text);
      turnTo(pageId);
      const { view, read } = pageFile();
      const body = read.things.find(({ tag }) => tag === "body");
      view.dispatch({ selection: { anchor: Math.min(body.head + 3, view.state.doc.length) } });
      view.focus();
      canvas.update("other");
    } });
    const styles = others.filter((one) => files.get(one).language === "css");
    const small = new Map([pageId, ...others].map((one, i) => [one, i ? SMALL_PAGE[pathTo(one)] : SMALL_PAGE["index.html"]]));
    const fits = others.length === 2 && others.every((one) => small.get(one) && !files.get(one).held.text.trim());
    return [
      fits && start("A small working page", small),
      start("The lines every page starts with", [[pageId, barePage(styles.map(pathTo), others.filter((one) => !styles.includes(one)).map(pathTo))]]),
    ].filter(Boolean);
  }

  // An example from the Reference goes in at the cursor, in this file or in the
  // first that takes its language.
  function insertExample({ code, lang, block }) {
    const takes = (one) => TAKES[files.get(one).language]?.includes(lang) && !files.get(one).held.looking;
    const which = [last, ...order].find(takes);
    if (!which) return "There is no file here for that. Copy it instead.";
    turnTo(which);
    const { view, read } = files.get(which);
    // With the cursor never yet put anywhere: at the start of what is on the
    // page, or after all that is there.
    if (!view.state.selection.main.head) view.dispatch({ selection: { anchor: read.things.find(({ tag }) => tag === "body")?.head ?? view.state.doc.length } });
    insertAtCursor(view, code, { block });
    return `Put in ${files.get(which).name}.`;
  }

  // ---------------------------------------------------------------- the tabs

  // Only the boxes that come or go are moved, so the cursor stays where it is.
  function drawFiles() {
    const now = order.map((one) => files.get(one).box);
    for (const box of [...boxes.children]) if (!now.includes(box)) box.remove();
    now.forEach((box, i) => { if (boxes.children[i] !== box) boxes.insertBefore(box, boxes.children[i] ?? null); });
    drawTabs();
    drawBoxes();
  }

  // How many lines of a file what is pointed at, or was pressed, comes from.
  const lineAt = (file, at) => file.held.text.slice(0, at).split("\n").length;
  function linesOf(about) {
    const mine = new Map(order.map((one) => [one, new Set()]));
    const off = new Set();
    if (!about) return { mine, off };
    const add = (which, start, end, on = true) => {
      const file = files.get(which);
      if (!file || !mine.has(which)) return;
      for (let n = lineAt(file, start); n <= lineAt(file, end); n++) { mine.get(which).add(n); if (!on) off.add(`${which} ${n}`); }
    };
    const thing = pageFile().read.things[about.n];
    if (thing) {
      if (lineAt(pageFile(), thing.to) - lineAt(pageFile(), thing.from) < A_FEW) add(pageId, thing.from, thing.to);
      else { add(pageId, thing.from, thing.head); add(pageId, thing.to, thing.to); }
    }
    for (const { file, from: start, to, on } of about.rules) add(file, start, to, on);
    for (const { file, spans } of about.asks) for (const span of spans) add(file, span.from, span.to);
    const words = canvas.wordsOf(about);
    if (words?.file) add(words.file, words.from, words.from);
    return { mine, off };
  }

  function drawTabs() {
    const now = chosen || under ? linesOf(under || chosen).mine : null;
    const make = (key, words, lines) => {
      const button = el("button", { type: "button", role: "tab", "data-tab": key, "aria-selected": String(tab === key), "aria-controls": "site-files", tabindex: tab === key ? null : "-1",
        onclick: () => (key === "thing" ? show(key) : turnTo(key)) }, words, lines ? el("span", { class: "web-lines", "data-tip": count(lines, "line") }, lines) : null);
      return button;
    };
    const held = document.activeElement?.closest?.(".site-tabs [role=tab]")?.dataset.tab;
    tabs.replaceChildren(...(chosen ? [make("thing", chosen.name)] : []), ...order.map((one) => make(one, callOf(files.get(one)), now?.get(one)?.size)));
    if (held) tabs.querySelector(`[data-tab="${CSS.escape(held)}"]`)?.focus();
  }
  tabs.addEventListener("keydown", (e) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    const all = [...tabs.children];
    if (!by || !all.length) return;
    e.preventDefault();
    const next = all[(all.findIndex((one) => one.dataset.tab === tab) + by + all.length) % all.length].dataset.tab;
    if (next === "thing") show(next); else turnTo(next);
    tabs.querySelector("[aria-selected=true]")?.focus();
  });

  const drawCounts = () => { if (tab === "thing") for (const one of order) drawHeading(files.get(one)); };
  function drawHeading(file, mine = null) {
    if (mine !== null) file.mine = mine;
    file.heading.replaceChildren(callOf(file), el("span", {}, file.mine && file.view ? ` ${count(file.mine, "line")} of ${file.view.state.doc.lines}` : ""));
  }

  // Which files are on show, and how much of each.
  function drawBoxes() {
    const together = tab === "thing";
    page.classList.toggle("together", together);
    for (const one of order) {
      const file = files.get(one);
      file.box.hidden = !together && one !== tab;
      if (!file.box.hidden) shownEditor(file);
    }
    boxes.setAttribute("aria-label", together ? `${chosen.name}, its code` : callOf(files.get(tab)));
    drawAbout();
    mark();
  }

  let marked = "";
  // Marks the lines of what is pointed at or was pressed, and with its own tab on
  // show folds the rest. keep: what is folded stays so if it is the same thing, so
  // that a fold opened by hand stays open as the code is changed.
  function mark(keep = false) {
    const together = tab === "thing";
    const about = together ? chosen : under || chosen;
    const { mine, off } = linesOf(about);
    const now = JSON.stringify([together, about?.n ?? null, about?.steps, about?.rules.map(({ file, selector, on }) => [file, selector, on]), about?.asks.map(({ file, selector }) => [file, selector])]);
    const same = keep && now === marked;
    marked = now;
    for (const one of order) {
      const file = files.get(one);
      if (!file.view) continue;
      const own = mine.get(one);
      const none = together && !own.size;
      file.host.hidden = none;
      file.none.hidden = !none;
      if (none) file.none.textContent = noneOf(file);
      drawHeading(file, own.size);
      gatherLines(file.view, { mine: own, off: new Set([...own].filter((n) => off.has(`${one} ${n}`))), folded: same ? null : together && !none });
      file.view.requestMeasure();
    }
  }
  const noneOf = (file) => (unused.has(file.id) ? `${callOf(pageFile())} has no line for this file yet.` : {
    html: "Nothing here is this on the page: a script made it as the page ran.",
    css: "No rule here is for this. Its colours and letters come from what is around it.",
    javascript: "Nothing here asks for this.",
  })[file.language];

  // Turns to a file's tab, and says whether there is one.
  function turnTo(which) {
    if (!files.has(which) || !order.includes(which)) return false;
    if (last !== which) { last = which; sayFile(); onTurn(which, pageId); }
    show(which);
    return true;
  }
  function show(key) {
    for (const { view, slide } of files.values()) if (view) slide?.close(view);
    const was = tab;
    tab = key === "thing" && !chosen ? last : key;
    drawTabs();
    drawBoxes();
    if (tab === "thing" || was === tab || !chosen) return;
    const [first] = linesOf(chosen).mine.get(tab);
    const { view } = files.get(tab);
    if (first) goToPlace(files.get(tab), view.state.doc.line(first).from, false);
  }
  // What goes with the file whose tab is on show: its name, and whether it is saved.
  function sayFile() {
    const file = files.get(last);
    title.setName(file.name);
    title.where.textContent = `${work.tree.pathOf(work.tree.get(last)?.parent ?? null)}/`;
    document.title = `${file.name} \u00b7 dewcode`;
    file.held.keeper.saySaved();
    panel.newReference();
  }

  // Goes to a place in a file, a little under the bar. A line far off is only
  // roughly measured until it is on the page, so it is placed again once it is.
  function goToPlace(file, at, focus = true) {
    const { view } = file;
    if (!view) return;
    const place = () => {
      if (!file.view) return;
      const top = document.querySelector(".bar").getBoundingClientRect().bottom + tabs.offsetHeight;
      const line = view.documentTop + view.lineBlockAt(at).top;
      if (focus || line < top || line > innerHeight - 60) window.scrollBy(0, line - top - 40);
    };
    if (focus) { view.dispatch({ selection: { anchor: Math.min(at, view.state.doc.length) } }); view.focus(); }
    place();
    requestAnimationFrame(() => requestAnimationFrame(place));
  }

  // ---------------------------------------------------------------- what was pressed on the page

  function choose(now) {
    chosen = now;
    under = null;
    chosenAt = pageFile().read.things[now.n]?.from ?? null;
  }
  function letGo(tell = false) {
    chosen = under = null;
    if (tell) canvas.choose(null);
    if (tab === "thing") show(last); else { drawTabs(); mark(); }
  }
  // From the code, with the keyboard: the thing its cursor is in is pressed.
  function pointFrom(file, at) {
    const thing = file.id === pageId && thingAt(file.read.things, at);
    if (!thing) return false;
    if (!canvas.pointing) canvas.point(true);
    canvas.choose(thing.n);
    return true;
  }

  // Where it is on the page, from the outside in, and what can be done with it.
  function drawAbout(words = null) {
    if (tab !== "thing" || !chosen) { about.replaceChildren(); return; }
    const { chain } = chosen;
    const names = chain.flatMap(({ n: number, name }, i) => [i ? el("span", { "aria-hidden": "true" }, "\u203a") : null,
      i === chain.length - 1 ? el("strong", {}, name) : number === null ? el("span", {}, name) : el("button", { type: "button", class: "link-button", onclick: () => canvas.choose(number) }, name)]);
    const place = canvas.wordsOf(chosen);
    const line = place?.file && el("button", { type: "button", class: "link-button", onclick: () => { turnTo(place.file); goToPlace(files.get(place.file), place.from); } },
      `${callOf(files.get(place.file))}, line ${lineAt(files.get(place.file), place.from)}`);
    about.replaceChildren(
      el("p", { class: "site-chain" }, ...names),
      el("span", { class: "site-doings" },
        place?.here ? el("button", { type: "button", class: "small", onclick: () => canvas.write(chosen) }, "Write on the page") : null,
        el("button", { type: "button", class: "small quiet", onclick: () => letGo(true) }, "Done")),
      words ? el("p", { class: "site-word", role: "status" }, words)
        : line ? el("p", { class: "site-from" }, ...(place.here ? ["These words are in ", line, "."] : ["A script made these words as the page ran, from ", line, "."])) : "");
  }

  // Pointing at a line lights up, on the page, what the line is about.
  let lit = "{}";
  function light(file, at) {
    let what = {};
    if (file?.id === pageId) {
      const thing = thingAt(file.read.things, at);
      if (thing && !["html", "body", "head"].includes(thing.tag)) what = { n: thing.n };
    }
    if (file && what.n === undefined) {
      const line = file.view.state.doc.lineAt(at);
      const rule = file.read.rules.findLast((one) => one.from <= at && at <= one.to);
      const ask = file.read.asks.find(({ spans }) => spans.some((span) => span.from <= line.to && span.to >= line.from));
      const selector = rule?.selector ?? ask?.selector;
      if (selector && !/^(html|body|:root|\*)$/.test(selector.trim())) what = { selector };
    }
    if (JSON.stringify(what) === lit) return;
    lit = JSON.stringify(what);
    canvas.glow(what);
  }

  // ---------------------------------------------------------------- from page to page

  // A link was pressed on the page, or the way back. The files here are saved
  // where they stand, and those of the other page take their place.
  // The browser's own Back and Forward go between the pages in the same way.
  function goTo(to) {
    ran.add(pageId).add(to);
    location.hash = `#/f/${to}`;
  }
  async function takePage(to) {
    if (trail.at(-1) === to) trail.pop(); else trail.push(pageId);
    const next = await siteWith(to);
    if (disposed || location.hash !== `#/f/${to}`) return;
    if (!next) { reopen(); return; }
    next.files.forEach(hold);
    pageId = to;
    last = to;
    chosen = under = null;
    order = next.files.map((file) => file.id).filter((one) => files.has(one));
    ({ unused } = next);
    sayFile();
    onTurn(to, to);
    show(to);
    drawFiles();
    drawBack();
    canvas.update("other");
    if (document.activeElement?.localName === "iframe" || document.activeElement === document.body) back.focus();
  }
  function drawBack() {
    const to = trail.at(-1);
    back.hidden = !to;
    if (!to) return;
    back.dataset.to = to;
    back.textContent = `\u2039 ${work.tree.get(to)?.name ?? ""}`;
  }

  // ---------------------------------------------------------------- changed from elsewhere

  const offWork = work.onChange(() => {
    // Without its page there is no website. Without the file on show, the column
    // goes to the page (leaveIfGone), and so does this.
    if (!isLive(work.tree.get(pageId))) { if (last !== pageId) reopen(); return; }
    if (!isLive(work.tree.get(last))) turnTo(pageId);
    if (from?.id && isLive(work.tree.get(from.id)) && work.tree.get(from.id).name !== from.name) { from.name = work.tree.get(from.id).name; drawBar(); }
    let renamed = false;
    const looks = [];
    for (const file of files.values()) {
      const now = work.tree.get(file.id);
      if (!isLive(now)) continue;
      if (now.name !== file.name) {
        if (languageOf(now.name) !== file.language) { if (order.includes(file.id)) { reopen(); return; } }
        file.name = now.name;
        renamed = true;
      }
      looks.push(file.held.look());
    }
    title.where.textContent = `${work.tree.pathOf(work.tree.get(last).parent)}/`;
    if (renamed) { title.setName(files.get(last).name); document.title = `${files.get(last).name} \u00b7 dewcode`; drawTabs(); drawBack(); }
    // A new name for one file may have come with a change to those that use it.
    Promise.all(looks).then(() => { if (disposed) return; canvas.update("other"); sortOut(); });
  });
  const offFolder = onFolderChange(() => files.get(last).held.keeper.saySaved());
  const saveAll = () => Promise.all([...files.values()].map(({ held }) => held.keeper.flush()));

  // ---------------------------------------------------------------- start

  putOnShow(main, workbench);
  site.files.forEach(hold);
  order = site.files.map((file) => file.id).filter((one) => files.has(one));
  sayFile();
  drawBar();
  drawFiles();
  panel.offer("canvas");
  canvas.update("other");
  bar.take({ onHeading: null });
  column.setHeadings([]);
  for (const { held } of files.values()) held.look();
  if (column.takeAsked(id) === "write") files.get(last).view.focus();

  const unprovide = provide("page", {
    handlers: () => ({
      ...column.fileHandlers(last), "file-rename": { run: rename }, ...(from?.handlers() || {}),
      "back-to-notebook": from ? { run: () => { location.hash = from.hash; }, word: () => `Back to ${from.name}` } : null,
      "point-and-change": { run: () => { panel.open("canvas"); canvas.point(!canvas.pointing); }, word: () => (canvas.pointing ? "Use the page" : "Point and change") },
      "download-site": { run: () => { save.click(); } },
      canvas: { run: () => panel.open("canvas") },
      reference: { run: () => panel.open("reference") },
      settings: { run: () => panel.open("settings") },
      ...(panel.buttons.python && { python: { run: () => panel.open("python") } }),
    }),
    openMenu(which) {
      if (which === "file") { fileMenu(); return true; }
      return false;
    },
    control(which) {
      if (which === "point-and-change") panel.open("canvas");
      return ({ "back-to-notebook": backLink, "point-and-change": canvas.control(), "download-site": save, ...panel.buttons, stop: from?.stop, restart: from?.pane?.restartButton })[which] || null;
    },
  });

  return {
    file: { id },
    openPanel: panel.open,
    openSetting: panel.openSetting,
    openReference: panel.openReference,
    goTo() {},
    // The address is another file's now. Gives whether that file is on show here.
    turnTo(which) {
      if (!order.includes(which) && ran.has(which)) { takePage(which); return true; }
      return turnTo(which);
    },
    notebookGone() {
      from = null;
      column.forgetFrom();
      panel.drop("python");
      drawBar();
    },
    // Gives a promise: all of it is saved.
    dispose() {
      if (disposed) return Promise.resolve();
      disposed = true;
      const saved = Promise.all([...files.values()].map(({ held }) => held.dispose()));
      clearTimeout(sorting);
      canvas.dispose();
      bar.dispose();
      offWork();
      offFolder();
      unprovide();
      for (const { view } of files.values()) view?.destroy();
      return saved;
    },
  };
}
