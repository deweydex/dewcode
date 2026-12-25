// dewcode's start: reads the address and shows the page it names. There is no
// start page: the notebook is the page, and what dewcode is folds open at its
// top from the mark in the bar (intro.js).
//
//   #/              the newest notebook; on a first visit, the Tour
//   #/new           a new notebook
//   #/n/<id>        one of the student's notebooks
//   #/f/<id>        one of the student's files (app/filepage.js); the notebook
//                   it was opened from waits behind it, its Python alive
//   #/start/<file>  a copy of an example, then that copy
//   #/tour          the Tour, a notebook of how dewcode works (changes not kept)
//   #/share/<code>  a notebook someone shared (copied to My work when it is run or changed)
//   #/reference     the Reference, on its own page
//   #/features      what dewcode can do, with a clip of each thing
//   #/teach         for a teacher, or whoever looks after a school's computers
//   #/about         who made dewcode, where work is kept, licences
//                   (#/about/privacy opens it at that section)
//
// Everything after # stays in the browser, so the site is a set of static
// files and a share link is never sent to any server.

import { referenceView } from "./reference.js";
import { openNotebook } from "./notebook.js";
import { openFile } from "./filepage.js";
import { getNotebook, getContent } from "./store.js";
import { blankNotebook, freshNotebook, newCell, newId } from "./cells.js";
import { isLive } from "./tree.js";
import { planExample } from "./adding.js";
import * as work from "./work.js";
import { fromIpynb, fromShareCode } from "./formats.js";
import { el, toast } from "./ui.js";
import { applySettings, loadSettings } from "./settings.js";
import { columnView } from "./column.js";
import { introView } from "./intro.js";
import { PAGES, frame, goToSection, words } from "./pages.js";
import { aboutPage } from "./about.js";
import { provide } from "./actions.js";
import { barPlace } from "./pagetop.js";
import { panelButton } from "./panel.js";
import { featuresPage } from "./features.js";
import { startTips } from "./tips.js";
import { startOffline, keepForOffline, installed } from "./offline.js";
import { startFolder, lendBusy, whereKept } from "./folder.js";
import { findView } from "./find.js";
import { left, startSaving } from "./saver.js";
import { lendNotice } from "./telling.js";
import { earlierCopy, rememberCopy } from "./sharebanner.js";

const main = document.getElementById("main");
let open = null;      // the page on show: a notebook's or a file's
let resting = null;   // while a file is on show, the notebook it was opened from: { page, hash, id, name }
let examples = [];
let column = null;
let intro = null;
let leavePage = null; // what a page about dewcode has to put away when it is left
let shownAt = "";     // the address of the page on show
let pending = null;   // what Find asked to do once a page has opened: { hash, then }

const base = new URL("..", import.meta.url);

async function loadExamples() {
  try { examples = await (await fetch(new URL("examples/index.json", base))).json(); } catch { examples = []; }
}

async function fetchNotebook(path) {
  const response = await fetch(new URL(path, base));
  if (!response.ok) throw new Error(`${path} could not be loaded`);
  return fromIpynb(await response.text());
}

// In the installed app the Tour says "on this computer" where a tab says "in
// this browser": nothing in the app's window says it is a browser.
const TOUR_IN_THE_APP = [
  ["Your notebooks are kept in this browser, on this computer. Another browser or computer won't have them, and clearing this browser's data for dewcode deletes them.",
    "Your notebooks are kept on this computer, inside dewcode. Another computer won't have them, and removing dewcode from this computer may remove them."],
  ["dewcode can be installed as an app. It opens in a window of its own and works without the internet. In Chrome and Edge it isn't a second copy: the app and this page share the same notebooks. Safari gives the app notebooks of its own, so bring yours over with **Download all**. An installed dewcode also asks the browser to keep its storage, and Safari clears a site's storage after a week away unless it's installed.",
    "This is dewcode installed as an app: it opens in a window of its own, works without the internet, and holds on to your notebooks when the disk runs short. To install it on another computer:"],
  ["dewcode's Python runs inside your browser, which is why there's nothing to install.", "dewcode's Python runs inside dewcode itself, which is why there's nothing else to install."],
  ["a browser page can't open one", "dewcode can't open one"],
  ["in this browser", "on this computer"],
];
function inTheApp(nb) {
  for (const cell of nb.cells) {
    if (cell.kind === "text") for (const [tab, app] of TOUR_IN_THE_APP) cell.source = cell.source.replaceAll(tab, app);
  }
}

// The Tour as one of the student's own, at the top of My work.
async function makeOwnCopy(notebook) {
  const copy = structuredClone(notebook);
  copy.id = newId();
  copy.parent = null;
  copy.updated = Date.now();
  await work.saveNotebook(copy);
  location.hash = `#/n/${copy.id}`;
  toast(`This is your own copy now. It saves itself ${whereKept()}.`);
}

// The shared notebook on show is in My work now: the address, and so a reload
// or a bookmark, is the copy's from here on.
function nowOwn(nb, code) {
  rememberCopy(code, nb.id);
  const address = `#/n/${nb.id}`;
  if (resting?.page.notebook === nb) Object.assign(resting, { hash: address, id: nb.id });
  if (open?.notebook !== nb) return;
  history.replaceState(null, "", address);
  shownAt = address;
  column.show(address);
  work.markOpened(nb.id).catch(() => {});
}

// What was typed in the intro's cell, as the start of a notebook of the
// student's own, with the cursor in it.
async function carryOn(code) {
  await work.ready().catch(() => {});
  const nb = blankNotebook(undefined, [newCell("python", code)]);
  await work.saveNotebook(nb).catch(() => {});
  go(`#/n/${nb.id}`, () => document.querySelector("#cells .cm-content")?.focus());
}

// The bar of a page with no panel: its name, and Settings, which opens over
// the newest notebook so that a change shows as it is made.
const settingsElsewhere = panelButton("settings", () => openSettings());
function plainBar(name = "") {
  barPlace("page").replaceChildren(el("span", { class: "page-name" }, name));
  barPlace("panel").replaceChildren(settingsElsewhere);
}
function openSettings() { go("#/", (page) => page.openPanel("settings")); }

function letRestGo() {
  resting?.page.dispose();
  resting = null;
}

function showNotFound(text) {
  letRestGo();
  plainBar();
  column.show(location.hash);
  main.replaceChildren(el("div", { class: "page prose" }, el("h1", {}, "Not here"), el("p", {}, text), el("p", {}, el("a", { href: "#/" }, "Back to your newest notebook"))));
}

// A page about dewcode, in the frame they share (pages.js), at one of its
// sections if the address names one.
function renderPage(id, section, { title, lede, body, sections }) {
  if (main.firstElementChild?.dataset.page !== id) {
    plainBar(title);
    column.show(`#/${id}`);
    document.title = `${title} · dewcode`;
    const made = body();
    leavePage = made.leave;
    main.replaceChildren(frame(id, { lede, body: made.body || made, sections }));
  }
  goToSection(main, section);
}

// Each page's title is its name in PAGES. The Reference has Copy but not
// Insert: Insert lives in the panel.
const PAGE_BODIES = {
  features: { body: () => featuresPage({ go, examples }),
    lede: "A short, silent clip of each feature, and links for trying the feature yourself. Many of the links go to the Tour, a notebook for practising in." },
  reference: { sections: false, body: () => referenceView({ language: "python" }),
    lede: "Short notes on Python, SQL, JavaScript, HTML and CSS, each with an example. With a notebook open, press Reference at the top of the page to read the notes beside your work, and Insert to put an example into your cell." },
  teach: { body: () => words("teach"),
    lede: "For teachers, and for anyone who looks after a school's computers: what dewcode stores, what a school's network must allow, and how notebooks go out to a class and come back." },
  about: { body: aboutPage, lede: "Who made dewcode, where your work is saved, and what happens to your information." },
};

// The notebook opened or changed last in this browser, or the Tour when there
// is none: on a first visit, under the intro with its cell to try (intro.js).
async function newest() {
  await work.ready().catch(() => {});
  const list = work.tree.notebooks().sort((a, b) => Math.max(b.opened || 0, b.updated) - Math.max(a.opened || 0, a.updated));
  return list.length ? `#/n/${list[0].id}` : "#/tour";
}

// One change of address, and the page it leads to. Opening a page waits on
// storage and the network, and by then the reader may be on the way somewhere
// else, or the same address may have been asked for again: only the last visit
// goes on, so that one page is open and not two.
let visits = 0;
function newVisit() {
  const number = ++visits;
  const address = location.hash;
  return { address, goesOn: () => number === visits && location.hash === address };
}

// An address that only leads to another, a notebook's own.
function leadTo(visit, address) {
  if (visit.goesOn()) location.replace(address);
}

async function route() {
  const visit = newVisit();
  const [head, ...rest] = visit.address.replace(/^#\/?/, "").split("/");
  const arg = rest.join("/");
  if (main.firstElementChild?.dataset.page !== head) { leavePage?.(); leavePage = null; }
  const saved = putAway({ forFile: head === "f" });
  window.scrollTo(0, 0);

  if (head === "") { leadTo(visit, await newest()); return; }
  if (head === "new") { leadTo(visit, `#/n/${await makeNotebook()}`); return; }
  if (head === "start") {
    const example = examples.find((s) => s.file === arg);
    if (example) leadTo(visit, `#/n/${await copyExample(example)}`);
    else showNotFound("That example isn't one of dewcode's.");
    return;
  }
  const page = PAGES.find((p) => p.id === head);
  if (page) { letRestGo(); renderPage(head, arg, { title: page.name, ...PAGE_BODIES[head] }); return; }
  if (head === "f") { await showFile(arg, visit, saved); return; }
  document.body.classList.add("on-notebook");
  if (resting?.hash === visit.address) await comeBack(visit, saved);
  else await showNotebook(head, arg, visit);
}

// The page on show steps aside for the next. A notebook left for a file isn't
// over: it waits behind the file, so its names and outputs are there when the
// student comes back. Losing them for a look at a file would teach students
// not to look. Only one waits, as each holds a Python of its own. Gives a
// promise, once a file that was being written in is saved.
function putAway({ forFile }) {
  const leaving = open;
  open = null;
  intro.notebook(null);
  document.body.classList.remove("on-notebook");
  if (!forFile || !leaving?.rest) return leaving?.dispose();
  const { name } = leaving.lent();
  leaving.rest();
  resting = { page: leaving, hash: shownAt, id: leaving.own() ? leaving.notebook.id : null, name };
  return null;
}

// ---------------------------------------------------------------- a new notebook

async function makeNotebook() {
  await work.ready().catch(() => {});
  const nb = freshNotebook(undefined, column.here());
  await work.saveNotebook(nb).catch(() => {});
  return nb.id;
}

async function copyExample({ file, title }) {
  const { notebook: nb, files } = await fetchNotebook(`examples/${file}`);
  nb.name = title;
  await work.ready();
  if (files.length) await work.run(() => planExample(work.tree, nb, files));
  else await work.saveNotebook(Object.assign(nb, { parent: column.here() }));
  return nb.id;
}

// ---------------------------------------------------------------- a notebook's page

// The notebook an address names, by what the address starts with, and how it
// is to be opened (openNotebook in notebook.js says what each is). Or, where
// there is none, the words that say so.
const NOTEBOOK_AT = {
  async n(id) {
    const unsaved = await left(id);
    const nb = unsaved || await getNotebook(id).catch(() => null);
    if (nb) return { notebook: nb, mode: "own", unsaved: !!unsaved };
    return installed() ? "There's no notebook at this address on this computer." : "There's no notebook at this address in this browser. Notebooks are kept in the browser they were made in.";
  },
  async tour() {
    const { notebook: nb } = await fetchNotebook("notebooks/tour.ipynb");
    if (installed()) inTheApp(nb);
    nb.name = "Tour";
    return { notebook: nb, mode: "tour" };
  },
  async share(code) {
    let nb;
    try { nb = await fromShareCode(code); } catch { return "This share link is damaged or cut short. Ask for the link again, or for the .ipynb file."; }
    await work.ready().catch(() => {});
    return { notebook: nb, mode: "shared", earlier: earlierCopy(code), onKept: (kept) => nowOwn(kept, code) };
  },
};

async function showNotebook(head, arg, visit) {
  letRestGo();
  keepForOffline({ python: true });
  const found = Object.hasOwn(NOTEBOOK_AT, head) ? await NOTEBOOK_AT[head](arg) : "dewcode has no page at this address.";
  if (!visit.goesOn()) return;
  if (typeof found === "string") { showNotFound(found); return; }
  if (found.mode === "own") work.markOpened(arg);
  column.show(visit.address, { shared: found.mode === "shared" ? { name: found.notebook.name } : null });
  nowOnShow(openNotebook({ main, column, examples, onCopy: makeOwnCopy, ...found }), visit);
}

// Back from a file to the notebook that waited behind it. What was typed in
// the file is saved first, so that the next cell run here has it.
async function comeBack(visit, saved) {
  await saved;
  if (!visit.goesOn() || !resting) return;
  const { page, id, name } = resting;
  resting = null;
  column.show(visit.address, { shared: visit.address.startsWith("#/share/") ? { name } : null });
  if (id) work.markOpened(id);
  page.wake();
  nowOnShow(page, visit);
}

function nowOnShow(page, visit) {
  open = page;
  shownAt = visit.address;
  if (page.notebook) intro.notebook(page);
  doPending(visit.address);
}

// ---------------------------------------------------------------- a file's page

// saved: a promise from the file before this one, if it was being typed in.
async function showFile(id, visit, saved) {
  await work.ready().catch(() => {});
  await saved;
  if (!visit.goesOn()) return;
  const item = work.tree.get(id);
  if (item?.kind === "notebook" && isLive(item)) { leadTo(visit, `#/n/${id}`); return; }
  const unsaved = await left(id);
  const bytes = unsaved?.bytes || (isLive(item) ? await getContent(id).catch(() => null) : null);
  if (!visit.goesOn()) return;
  if (!bytes) { showNotFound(`There's no file at this address ${installed() ? "on this computer" : "in this browser"}. Files are kept in the browser they were added in.`); return; }
  const from = resting && { id: resting.id, hash: resting.hash, ...resting.page.lent() };
  column.show(visit.address, { from });
  nowOnShow(openFile({
    main, item: work.tree.get(id), bytes, written: unsaved?.written, unsaved: !!unsaved, column, notebook: from,
    reopen: () => { if (visit.goesOn()) showFile(id, visit, putAway({ forFile: true })); },
  }), visit);
}

// ---------------------------------------------------------------- something to do on a page once it is open

function doPending(here) {
  if (pending && (pending.hash === here || pending.hash === "#/")) {
    const { then } = pending;
    pending = null;
    requestAnimationFrame(() => then(open));
  }
}

// Find opens a page and then does something on it: the page itself if it is
// on show already, or once it has opened. #/ means whichever notebook opens.
function go(hash, then) {
  if (open && (location.hash === hash || (hash === "#/" && open.notebook))) { then?.(open); return; }
  pending = then ? { hash, then } : null;
  location.hash = hash;
}

// dewcode is laid out for a laptop or larger. A phone gets a plain word about
// that, once per visit, rather than a cramped page with no explanation.
function smallScreenNote() {
  const narrow = matchMedia("(max-width: 40rem)");
  const note = el("aside", { class: "small-screen-note", "aria-label": "On a small screen", hidden: "" },
    el("p", {}, "dewcode works best on a bigger screen: a laptop, a desktop, or a tablet turned sideways. You can look around here, but the cells will be cramped."),
    el("button", { type: "button", onclick: () => { sessionStorage.setItem("dewcode:small-screen-note", "closed"); note.hidden = true; } }, "Close"));
  const show = () => { note.hidden = !narrow.matches || sessionStorage.getItem("dewcode:small-screen-note") === "closed"; };
  narrow.addEventListener("change", show);
  document.querySelector(".bar").after(note);
  show();
}

// The bar wraps onto two lines on a narrow window; whatever sticks under it
// (the column, the panel, a heading chosen in the column) reads its height.
const bar = document.querySelector(".bar");
new ResizeObserver(() => document.documentElement.style.setProperty("--bar", `${bar.offsetHeight}px`)).observe(bar);

smallScreenNote();
startTips();
startOffline();
lendNotice((words, { still }) => toast(words, { timeout: 0, still }));
startSaving();
applySettings(loadSettings());
// A setting changed in another dewcode tab applies here too.
window.addEventListener("storage", (e) => { if (e.key === "dewcode:settings") applySettings(loadSettings()); });
await loadExamples();
column = columnView({ root: document.getElementById("column"), toggle: document.querySelector(".column-toggle"), examples });
intro = introView({ root: document.getElementById("intro"), toggle: document.querySelector(".wordmark"), carryOn });
bar.insertBefore(findView({ column, current: () => open, go, examples }), barPlace("install"));
// Where there is a panel, the page itself opens Settings.
provide("no panel", { handlers: () => (open ? {} : { settings: { run: openSettings } }), control: () => settingsElsewhere });
window.addEventListener("hashchange", async () => {
  await route();
  // The button that was pressed may be gone with the page it was on. The
  // keyboard then goes to the new page, and not to the top of the window.
  // As dewcode opens, nobody has pressed anything, and Tab starts at the top.
  if (navigator.userActivation?.hasBeenActive && document.activeElement === document.body) main.focus({ preventScroll: true });
});
// "#main" is a place on this page and not an address of dewcode's.
document.querySelector(".skip-link").addEventListener("click", (e) => { e.preventDefault(); main.focus(); });
// The notebook behind a file was deleted, or its folder was; once its own page
// has heard, it goes.
work.onChange(() => queueMicrotask(() => {
  if (!resting?.id || isLive(work.tree.get(resting.id))) return;
  letRestGo();
  open?.notebookGone?.();
}));
// The folder on the computer waits for a notebook whose code is running.
lendBusy((id) => [open, resting?.page].some((page) => page?.busy?.() && page.own() && page.notebook.id === id));
startFolder();
await route();
dispatchEvent(new Event("dewcode:started"));   // index.html waits to hear it
