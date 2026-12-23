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
//   #/tour          the Tour, a notebook of how dewcode works (changes not kept);
//                   #/help, its old address, goes there
//   #/share/<code>  a notebook someone shared (changes not kept)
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
import { getNotebook, getContent, blankNotebook, newCell, newId } from "./store.js";
import { saveNotebook, ready as workReady, notebooks, markOpened, onChange, isLive, get as workItem, run as change, planNewFolder, planNewFile } from "./work.js";
import { fromIpynb, fromShareCode } from "./formats.js";
import { el, toast } from "./ui.js";
import { applySettings, loadSettings } from "./settings.js";
import { libraryView } from "./library.js";
import { introView } from "./intro.js";
import { PAGES, frame, goToSection, words } from "./pages.js";
import { aboutPage } from "./about.js";
import { featuresPage } from "./features.js";
import { startTips } from "./tips.js";
import { startOffline, keepForOffline, installed } from "./offline.js";
import { startFolder, lendPage, onNotice, whereKept } from "./folder.js";
import { findView } from "./find.js";

const main = document.getElementById("main");
const masthead = document.getElementById("masthead-slot");
const mastheadEnd = document.getElementById("masthead-end");
let open = null;      // the page on show: a notebook's or a file's
let resting = null;   // while a file is on show, the notebook it was opened from: { page, hash, id, name }
let starters = [];
let library = null;
let intro = null;
let leavePage = null; // what a page about dewcode has to put away when it is left
let shownAt = "";     // the address of the page on show
let pending = null;   // what Find asked to do once a page has opened: { hash, then }

const base = new URL("..", import.meta.url);

async function loadStarters() {
  try { starters = await (await fetch(new URL("starters/index.json", base))).json(); } catch { starters = []; }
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

// The Tour, or a shared notebook, as one of the student's own, at the top of My work.
async function makeOwnCopy(notebook) {
  const copy = structuredClone(notebook);
  copy.id = newId();
  copy.parent = null;
  copy.created = copy.updated = Date.now();
  await saveNotebook(copy);
  location.hash = `#/n/${copy.id}`;
  toast(`This is your own copy now. It saves itself ${whereKept()}.`);
}

// What was typed in the band's cell, as the start of a notebook of the
// student's own, with the cursor in it.
async function carryOn(code) {
  await workReady().catch(() => {});
  const nb = blankNotebook(undefined, [newCell("python", code)]);
  await saveNotebook(nb).catch(() => {});
  go(`#/n/${nb.id}`, () => document.querySelector("#cells .cm-content")?.focus());
}

function letRestGo(how) {
  resting?.page.dispose(how);
  resting = null;
}

function showNotFound(text) {
  letRestGo();
  masthead.replaceChildren();
  mastheadEnd.replaceChildren();
  library.show(location.hash);
  main.replaceChildren(el("div", { class: "page prose" }, el("h1", {}, "Not here"), el("p", {}, text), el("p", {}, el("a", { href: "#/" }, "Back to your newest notebook"))));
}

// A page about dewcode, in the frame they share (pages.js), at one of its
// sections if the address names one.
function renderPage(id, section, { title, lede, body, sections }) {
  if (main.firstElementChild?.dataset.page !== id) {
    masthead.replaceChildren(el("span", { class: "page-name" }, title));
    mastheadEnd.replaceChildren();
    library.show(`#/${id}`);
    document.title = `${title} · dewcode`;
    const made = body();
    leavePage = made.leave;
    main.replaceChildren(frame(id, { lede, body: made.body || made, sections }));
  }
  goToSection(main, section);
}

// Each page's title is its name in PAGES. The Reference has Copy but not
// Insert: Insert lives in a notebook's sidebar.
const PAGE_BODIES = {
  features: { body: () => featuresPage({ go, starters }),
    lede: "A short, silent clip of each feature, and links for trying the feature yourself. Many of the links go to the Tour, a notebook for practising in." },
  reference: { sections: false, body: () => referenceView({ language: "python" }),
    lede: "Short notes on Python, SQL, JavaScript, HTML and CSS, each with an example. With a notebook open, press Reference at the top of the page to read the notes beside your work, and Insert to put an example into your cell." },
  teach: { body: () => words("teach"),
    lede: "For teachers, and for anyone who looks after a school's computers: what dewcode stores, what a school's network must allow, and how notebooks go out to a class and come back." },
  about: { body: aboutPage, lede: "Who made dewcode, where your work is saved, and what happens to your information." },
};

// The notebook opened or changed last in this browser. On a first visit, with
// none yet and the Tour never opened, the Tour; after that, a new notebook
// when there is none.
const TOURED = "dewcode:toured";
async function newest({ tour = false } = {}) {
  await workReady().catch(() => {});
  const list = notebooks().sort((a, b) => Math.max(b.opened || 0, b.updated) - Math.max(a.opened || 0, a.updated));
  if (list.length) return `#/n/${list[0].id}`;
  let toured = true;
  try { toured = !!localStorage.getItem(TOURED); } catch { /* a browser that keeps nothing: no Tour by itself */ }
  if (tour && !toured) return "#/tour";
  const nb = blankNotebook();
  await saveNotebook(nb).catch(() => {});
  return `#/n/${nb.id}`;
}

async function route({ replaced = false } = {}) {
  const hash = location.hash.replace(/^#\/?/, "");
  const [head, ...rest] = hash.split("/");
  if (main.firstElementChild?.dataset.page !== head) { leavePage?.(); leavePage = null; }
  const arg = rest.join("/");
  // A notebook left for a file isn't over: it waits behind the file, so its
  // names and outputs are there when the student comes back.
  let saved = null;
  if (open?.rest && head === "f" && !replaced) {
    const lent = open.lent();
    open.rest();
    resting = { page: open, hash: shownAt, id: open.own() ? open.notebook.id : null, name: lent.name };
  } else saved = open?.dispose({ replaced });
  open = null;
  intro.notebook(null);
  document.body.classList.remove("on-notebook");
  window.scrollTo(0, 0);

  // Several addresses wait on storage, then move on to a notebook's own
  // address; if the reader has gone somewhere else meanwhile, their choice stands.
  const here = location.hash;
  const toNewest = async (how) => { const to = await newest(how); if (location.hash === here) location.replace(to); };
  if (head === "") { await toNewest({ tour: true }); return; }
  if (head === "help") { location.replace("#/tour"); return; }
  const page = PAGES.find((p) => p.id === head);
  if (page) { letRestGo(); renderPage(head, arg, { title: page.name, ...PAGE_BODIES[head] }); return; }
  if (head === "new") {
    await workReady().catch(() => {});
    const nb = blankNotebook(undefined, [], library.here());
    await saveNotebook(nb).catch(() => {});
    if (location.hash === here) location.replace(`#/n/${nb.id}`);
    return;
  }
  if (head === "start") {
    const entry = starters.find((s) => s.file === arg);
    if (!entry) { showNotFound("That example isn't one of dewcode's."); return; }
    const { notebook: nb, files } = await fetchNotebook(`starters/${entry.file}`);
    nb.name = entry.title;
    nb.parent = library.here();
    // One that comes with files gets a folder of its own to hold them, at the
    // top of My work. Started again it gets a second folder, so neither copy
    // can change the other's.
    if (files.length) {
      await workReady();
      nb.parent = (await change(() => planNewFolder(null, entry.title))).item.id;
      for (const { name, bytes, folder } of await library.besideAt(nb.parent, files)) await change(() => planNewFile(folder, name, bytes));
    }
    await saveNotebook(nb);
    if (location.hash === here) location.replace(`#/n/${nb.id}`);
    return;
  }
  if (head === "f") { await showFile(arg, here, saved); return; }
  document.body.classList.add("on-notebook");
  if (resting?.hash === here && !replaced) {
    // Back from a file. What was typed in it is saved first, so that the next
    // cell run here has it.
    await saved;
    if (location.hash !== here || !resting) return;
    library.show(here, { shared: head === "share" ? { name: resting.name } : null });
    open = resting.page;
    resting = null;
    shownAt = here;
    if (head === "n") markOpened(arg);
    open.wake();
    intro.notebook(open);
    doPending(here);
    return;
  }
  letRestGo();
  keepForOffline({ python: true });
  let nb = null;
  let mode = "own";
  if (head === "n") {
    nb = await getNotebook(arg).catch(() => null);
    if (!nb) { showNotFound(installed() ? "There's no notebook at this address on this computer." : "There's no notebook at this address in this browser. Notebooks are kept in the browser they were made in."); return; }
    markOpened(arg);
  } else if (head === "tour") {
    ({ notebook: nb } = await fetchNotebook("notebooks/tour.ipynb"));
    if (installed()) inTheApp(nb);
    nb.name = "Tour";
    mode = "tour";
    try { localStorage.setItem(TOURED, "1"); } catch { /* shown again next time */ }
  } else if (head === "share") {
    try { nb = await fromShareCode(arg); } catch { showNotFound("This share link is damaged or cut short. Ask for the link again, or for the .ipynb file."); return; }
    mode = "shared";
  } else {
    showNotFound("dewcode has no page at this address.");
    return;
  }
  if (location.hash !== here) return;  // moved on while it loaded
  library.show(here, { shared: mode === "shared" ? { name: nb.name } : null });
  open = openNotebook({ main, masthead, mastheadEnd, notebook: nb, mode, library, onCopy: makeOwnCopy });
  intro.notebook(open);
  shownAt = here;
  doPending(here);
}

async function showFile(id, here, saved) {
  await workReady().catch(() => {});
  await saved;   // the file before this one, if it was being typed in
  const item = workItem(id);
  if (location.hash !== here) return;
  if (item?.kind === "notebook" && isLive(item)) { location.replace(`#/n/${id}`); return; }
  const bytes = isLive(item) ? await getContent(id).catch(() => null) : null;
  if (location.hash !== here) return;
  if (!bytes) { showNotFound(`There's no file at this address ${installed() ? "on this computer" : "in this browser"}. Files are kept in the browser they were added in.`); return; }
  const from = resting && { id: resting.id, hash: resting.hash, ...resting.page.lent() };
  library.show(here, { from });
  open = openFile({ main, masthead, mastheadEnd, item: workItem(id), bytes, library, notebook: from });
  shownAt = here;
  doPending(here);
}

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
  document.querySelector(".masthead").after(note);
  show();
}

// The bar wraps onto two lines on a narrow window; whatever sticks under it
// (the column, the sidebar, a heading chosen in the column) reads its height.
const bar = document.querySelector(".masthead");
new ResizeObserver(() => document.documentElement.style.setProperty("--bar", `${bar.offsetHeight}px`)).observe(bar);

smallScreenNote();
startTips();
startOffline();
applySettings(loadSettings());
// A setting changed in another dewcode tab applies here too.
window.addEventListener("storage", (e) => { if (e.key === "dewcode:settings") applySettings(loadSettings()); });
await loadStarters();
library = libraryView({ root: document.getElementById("library"), toggle: document.querySelector(".library-toggle"), starters });
intro = introView({ root: document.getElementById("intro"), toggle: document.querySelector(".wordmark"), carryOn });
bar.insertBefore(findView({ library, current: () => open, go, starters }), document.getElementById("masthead-install"));
window.addEventListener("hashchange", async () => {
  const was = main.childElementCount;   // none as dewcode opens, when Tab starts at the top
  await route();
  // The button that was pressed may be gone with the page it was on. The
  // keyboard then goes to the new page, and not to the top of the window.
  if (was && document.activeElement === document.body) main.focus({ preventScroll: true });
});
// "#main" is a place on this page and not an address of dewcode's.
document.querySelector(".skip-link").addEventListener("click", (e) => { e.preventDefault(); main.focus(); });
// The notebook behind a file was deleted, or its folder was; once its own page
// has heard, it goes.
onChange(() => queueMicrotask(() => {
  if (!resting?.id || isLive(workItem(resting.id))) return;
  letRestGo();
  open?.notebookGone?.();
}));
// The folder on the computer, if the student chose one: what it needs of the
// pages that are open, and the notebook again when it changed there. (A file
// on show hears of its own changes through the tree: filepage.js.)
const openPages = () => [open, resting?.page].filter(Boolean);
const idOf = (page) => (page.file ? page.file.id : page.own() ? page.notebook.id : null);
lendPage({
  held: (id) => openPages().some((page) => idOf(page) === id && (page.busy?.() || page.unsaved())),
  unsaved: () => openPages().some((page) => page.unsaved()),
  flush: async () => { for (const page of openPages()) await page.flush(); },
  reopen(ids) {
    if (resting?.id && ids.includes(resting.id)) {
      const { name } = resting;
      letRestGo({ replaced: true });
      open?.notebookGone?.({ again: true });
      return `${name} was changed in your folder. It opens as it is now when you go back to it, with Python started again.`;
    }
    if (!open?.notebook || !open.own() || !ids.includes(open.notebook.id)) return null;
    const { name } = open.notebook;
    const at = window.scrollY;
    route({ replaced: true }).then(() => window.scrollTo(0, at));
    return `${name} was changed in your folder, so it has opened again as it is now.`;
  },
});
onNotice((words) => toast(words, { timeout: 0 }));
startFolder();
route();
