// dewcode's start: reads the address and shows the page it names. There is no
// start page: the notebook is the page, and what dewcode is folds open at its
// top from the mark in the bar (intro.js).
//
//   #/              the newest notebook; on a first visit, the Tour
//   #/new           a new notebook
//   #/n/<id>        one of the student's notebooks
//   #/f/<id>        one of the student's files (app/filepage.js), or if it is part
//                   of a website, all of it at that file (app/sitepage.js)
//   #/start/<file>  a copy of an example, then that copy
//   #/tour          the Tour, a notebook of how dewcode works (changes not kept)
//   #/share/<code>  a notebook someone shared (copied to My work when it is run or changed)
//   #/reference     the Reference, on its own page
//   #/teach         for a teacher, or whoever looks after a school's computers
//   #/about         who made dewcode, where work is kept, licences
//                   (#/about/privacy opens it at that section)
//
// A notebook that is left waits behind the next page for a while (waiting,
// below), so that its variables and outputs are there on the way back.
//
// Everything after # stays in the browser, so the site is a set of static
// files and a share link is never sent to any server.

import { referenceView } from "./reference.js";
import { openNotebook } from "./notebook.js";
import { openFile } from "./filepage.js";
import { openSite, siteWith } from "./sitepage.js";
import { takeUp } from "./heldfile.js";
import { getNotebook } from "./store.js";
import { blankNotebook, freshNotebook, newCell, newId } from "./cells.js";
import { isLive } from "./tree.js";
import { planExample } from "./adding.js";
import * as work from "./work.js";
import { fromIpynb, fromShareCode } from "./formats.js";
import { ask, el, toast } from "./ui.js";
import { loadSettings, applySettings, settingsFile, settingsIn, settingsFromElsewhere, takeSettings, onSettings } from "./settings.js";
import { columnView } from "./column.js";
import { introView } from "./intro.js";
import { PAGES, frame, goToSection, words } from "./pages.js";
import { aboutPage } from "./about.js";
import { provide } from "./actions.js";
import { barPlace, putOnShow } from "./pagetop.js";
import { panelButton } from "./panel.js";
import { startTips } from "./tips.js";
import { startOffline, keepForOffline, installed } from "./offline.js";
import { startFolder, lendBusy, lendSettings, settingsChanged, whereKept } from "./folder.js";
import { findView } from "./find.js";
import { left, startSaving } from "./saver.js";
import { lendOthers, othersChanged } from "./pythonpane.js";
import { lendNotice } from "./telling.js";
import { earlierCopy, rememberCopy } from "./sharebanner.js";

const main = document.getElementById("main");
let open = null;      // the page on show: a notebook's or a file's
let waiting = [];     // the notebooks left and not yet let go, the last one left first: { page, hash, id, name }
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
  ["dewcode can be installed as an app. It opens in a window of its own and works without the internet.",
    "This is dewcode installed as an app: it opens in a window of its own, works without the internet, and holds on to your notebooks when the disk runs short. To install dewcode on another computer:"],
  ["\n\nInstalling also helps to keep your work safe: an installed dewcode asks the browser to keep its storage, and Safari clears a site's storage after a week away unless it's installed.", ""],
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
  const itself = waiting.find((one) => one.page.notebook === nb);
  if (itself) Object.assign(itself, { hash: address, id: nb.id });
  if (open?.notebook !== nb) return;
  history.replaceState(null, "", address);
  shownAt = address;
  column.show(address);
  work.markOpened(nb.id).catch(() => {});
}

// What was typed in the intro's cell, as the start of a notebook of the
// student's own, with the cursor in it. What the page says about it goes along,
// before the code and after it.
async function carryOn({ code, name, before, after }) {
  await work.ready().catch(() => {});
  const nb = blankNotebook(name, [before && newCell("text", before), newCell("python", code), after && newCell("text", after)].filter(Boolean));
  await work.saveNotebook(nb).catch(() => {});
  go(`#/n/${nb.id}`, () => document.querySelector("#cells .cell[data-kind='python'] .cm-content")?.focus());
}

// The bar of a page with no panel: its name, and Settings, which opens over
// the newest notebook so that a change shows as it is made.
const settingsElsewhere = panelButton("settings", () => openSettings());
function plainBar(name = "") {
  barPlace("page").replaceChildren(el("span", { class: "page-name" }, name));
  barPlace("panel").replaceChildren(settingsElsewhere);
  column.makeRoom(false);
}
function openSettings() { go("#/", (page) => page.openPanel("settings")); }

function showNotFound(text) {
  plainBar();
  column.show(location.hash);
  putOnShow(main, el("div", { class: "page prose" }, el("h1", {}, "Not here"), el("p", {}, text), el("p", {}, el("a", { href: "#/" }, "Back to my notebook"))));
}

// Which page about dewcode is on show, if one is.
const aboutOnShow = () => main.querySelector(":scope > [data-page]")?.dataset.page;

// A page about dewcode, in the frame they share (pages.js), at one of its
// sections if the address names one.
function renderPage(id, section, { title, lede, body, sections }) {
  if (aboutOnShow() !== id) {
    plainBar(title);
    column.show(`#/${id}`);
    document.title = `${title} · dewcode`;
    const made = body();
    leavePage = made.leave;
    putOnShow(main, frame(id, { lede, body: made.body || made, sections }));
  }
  goToSection(main, section);
}

// Each page's title is its name in PAGES. The Reference has Copy but not
// Insert: Insert lives in the panel.
const PAGE_BODIES = {
  reference: { sections: false, body: () => referenceView({ language: "python" }),
    lede: "Short notes on Python, SQL, JavaScript, HTML and CSS, each with an example. With a notebook open, press Reference at the top of the page to read the notes beside your work, and Insert to put an example into your cell." },
  teach: { body: () => words("teach"),
    lede: "For teachers, and for anyone who looks after a school's computers: how students work in dewcode, what dewcode stores, what a school's network must allow, and how notebooks go out to a class and come back." },
  about: { body: aboutPage, lede: "Who made dewcode, where your work is saved, and what happens to your information." },
};

// The notebook just left, if one waits. Otherwise the one opened or changed
// last in this browser, or the Tour when there is none: on a first visit,
// under the intro with its cell to try (intro.js).
async function newest() {
  if (waiting.length) return waiting[0].hash;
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

let opened = false;   // the first page is on show, or on its way

async function route() {
  const visit = newVisit();
  const [head, ...rest] = visit.address.replace(/^#\/?/, "").split("/");
  const arg = rest.join("/");
  if (aboutOnShow() !== head) { leavePage?.(); leavePage = null; }
  // Another file of the website on show: its tab is turned to, and the page goes on.
  if (head === "f" && open?.turnTo?.(arg)) { doPending(visit.address); return; }
  const saved = putAway({ forFile: head === "f", to: visit.address });
  window.scrollTo(0, 0);

  if (head === "settings") { await offerSettings(arg); leadTo(visit, "#/"); return; }
  if (head === "") { leadTo(visit, !opened && loadSettings().opensAt === "new" ? "#/new" : await newest()); return; }
  if (head === "new") { leadTo(visit, `#/n/${await makeNotebook()}`); return; }
  if (head === "start") {
    const example = examples.find((s) => s.file === arg);
    if (example) leadTo(visit, `#/n/${await copyExample(example)}`);
    else showNotFound("That example isn't one of dewcode's.");
    return;
  }
  opened = true;
  const page = PAGES.find((p) => p.id === head);
  if (page) { renderPage(head, arg, { title: page.name, ...PAGE_BODIES[head] }); return; }
  if (head === "f") { await showFile(arg, visit, saved); return; }
  document.body.classList.add("on-notebook");
  if (waiting.some((one) => one.hash === visit.address)) await comeBack(visit, saved);
  else await showNotebook(head, arg, visit);
}

// How many notebooks have their Python alive, the one on show among them. Each
// takes about 100 MB of memory, and nearly twice that once it has pandas.
const ALIVE = 2;

// Lets go of the notebooks that wait and are such as test() says, and of those
// left longest ago until only so many wait. Their variables are gone then.
function letGoOf(test) {
  const going = waiting.filter(test);
  waiting = waiting.filter((one) => !going.includes(one));
  for (const { page } of going) page.dispose();
}
const letGoDownTo = (most) => letGoOf((one) => waiting.indexOf(one) >= most);

// The page on show steps aside for the next. A notebook isn't over when it is
// left: it waits, so its variables and outputs are there when the student
// comes back. Losing them for a look at a file, the Reference or another
// notebook would teach students not to look. One with nothing to come back to
// waits only behind a file, which may be what its code is to be about, and is
// kept if this is the way back to it: to is the address being gone to. Gives a
// promise, once a file that was being written in is saved.
function putAway({ forFile, to = null }) {
  const leaving = open;
  open = null;
  intro.notebook(null);
  document.body.classList.remove("on-notebook");
  const saved = leaving && !leaving.rest ? leaving.dispose() : null;
  if (leaving?.rest) {
    const { name } = leaving.lent();
    leaving.rest();
    waiting.unshift({ page: leaving, hash: shownAt, id: leaving.own() ? leaving.notebook.id : null, name });
  }
  if (!forFile) letGoOf(({ page, hash }) => page.isOver() && hash !== to);
  letGoDownTo(ALIVE);
  othersChanged();
  return saved;
}

// Code goes on in a notebook that was left, which a long calculation wants and
// a loop left by mistake doesn't. So a notice says which one is running, with
// Stop, for as long as it runs. A file opened from it has its Stop already.
const saidRunning = new Map();   // a notebook's page -> takes its notice down
let looking = null;
function sayLeftRunning() {
  const hasItsStop = open && !open.notebook ? waiting[0]?.page : null;
  const running = waiting.filter(({ page }) => page.busy() && page !== hasItsStop);
  for (const [page, takeDown] of saidRunning) if (!running.some((one) => one.page === page)) { takeDown(); saidRunning.delete(page); }
  for (const { page, name } of running) {
    if (saidRunning.has(page)) continue;
    saidRunning.set(page, toast(`${name} is still running.`, { action: "Stop", onAction: () => page.lent().handlers().stop.run(), timeout: 0, still: true }));
  }
}
// In a moment, since most code is done sooner than a notice can be read.
function lookAtLeft() { clearTimeout(looking); looking = setTimeout(sayLeftRunning, 600); }

// ---------------------------------------------------------------- settings that came in a link

async function offerSettings(code) {
  const given = settingsIn(code);
  const window = given
    ? { title: "Use the settings in this link?", body: [el("p", {}, "They take the place of the settings in this browser. Your notebooks and files aren't touched.")],
      buttons: [{ label: "Use these settings", value: "use" }, { label: "Keep mine", value: "keep" }] }
    : { title: "This link isn't whole", body: [el("p", {}, "Part of it is missing, so there are no settings to take from it. Copy the link again, all of it.")], buttons: [{ label: "Close", value: "keep" }] };
  if (await ask(window) !== "use") return;
  takeSettings(given);
  toast("dewcode is set as in the link now.");
}

// ---------------------------------------------------------------- a new notebook

async function makeNotebook() {
  await work.ready().catch(() => {});
  const nb = freshNotebook(undefined, column.here(), loadSettings());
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
  letGoDownTo(ALIVE - 1);
  keepForOffline({ python: true });
  const found = Object.hasOwn(NOTEBOOK_AT, head) ? await NOTEBOOK_AT[head](arg) : "dewcode has no page at this address.";
  if (!visit.goesOn()) return;
  if (typeof found === "string") { showNotFound(found); return; }
  if (found.mode === "own") work.markOpened(arg);
  column.show(visit.address, { shared: found.mode === "shared" ? { name: found.notebook.name } : null });
  nowOnShow(openNotebook({ main, column, examples, onCopy: makeOwnCopy, onBusy: lookAtLeft, ...found }), visit);
}

// Back to a notebook that waited. What was typed in a file meanwhile is saved
// first, so that the next cell run here has it.
async function comeBack(visit, saved) {
  await saved;
  const back = waiting.find((one) => one.hash === visit.address);
  if (!visit.goesOn() || !back) return;
  waiting = waiting.filter((one) => one !== back);
  const { page, id, name } = back;
  column.show(visit.address, { shared: visit.address.startsWith("#/share/") ? { name } : null });
  if (id) work.markOpened(id);
  page.wake();
  nowOnShow(page, visit);
}

function nowOnShow(page, visit) {
  open = page;
  shownAt = visit.address;
  if (page.notebook) intro.notebook(page);
  othersChanged();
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
  const site = await siteWith(id);
  const file = site ? null : await takeUp(id);
  if (!visit.goesOn()) return;
  if (!site && !file) { showNotFound(`There's no file at this address ${installed() ? "on this computer" : "in this browser"}. Files are kept in the browser they were added in.`); return; }
  // The notebook left last is the one the file was opened from.
  const [last] = waiting;
  const from = last ? { id: last.id, hash: last.hash, ...last.page.lent() } : null;
  column.show(visit.address, { from, site: site?.page });
  const reopen = () => {
    if (location.hash !== shownAt) return;
    const again = newVisit();
    showFile(again.address.slice("#/f/".length), again, putAway({ forFile: true }));
  };
  nowOnShow(site ? openSite({ main, id, site, column, notebook: from, reopen, onTurn: nowAt })
    : openFile({ main, item: work.tree.get(id), ...file, column, notebook: from, reopen }), visit);
}

// The website on show, whose page is the file site, has turned to its file id.
function nowAt(id, site) {
  const address = `#/f/${id}`;
  if (location.hash !== address) history.replaceState(null, "", address);
  if (shownAt === address) return;
  shownAt = address;
  const [last] = waiting;
  column.show(address, { from: last ? { id: last.id, hash: last.hash, ...last.page.lent() } : null, site });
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
window.addEventListener("storage", (e) => { settingsFromElsewhere(e.key); });
await loadExamples();
column = columnView({ root: document.getElementById("column"), toggle: document.querySelector(".column-toggle"), examples });
intro = introView({ root: document.getElementById("intro"), mark: document.querySelector(".bar .wordmark"), carryOn });
bar.insertBefore(findView({ column, current: () => open, go, examples }), barPlace("panel"));
// Where there is a panel, the page itself opens Settings.
provide("no panel", { handlers: () => (open ? {} : { settings: { run: openSettings } }), control: () => settingsElsewhere });
window.addEventListener("hashchange", async () => {
  const opening = !opened;
  await route();
  lookAtLeft();
  // The button that was pressed may be gone with the page it was on. The
  // keyboard then goes to the new page, and not to the top of the window.
  // As dewcode opens it goes to its first page by itself, and Tab starts at the
  // top, even for somebody who has pressed a key meanwhile.
  if (!opening && document.activeElement === document.body) main.focus({ preventScroll: true });
});
// "#main" is a place on this page and not an address of dewcode's.
document.querySelector(".skip-link").addEventListener("click", (e) => { e.preventDefault(); main.focus(); });
// A notebook that waits was deleted, or its folder was; once its own page has
// heard, it goes. A file opened from it hears too.
work.onChange(() => queueMicrotask(() => {
  const [last] = waiting;
  letGoOf(({ id }) => id && !isLive(work.tree.get(id)));
  if (last !== waiting[0]) open?.notebookGone?.();
}));
// The folder on the computer waits for a notebook whose code is running.
lendSettings({ ...settingsFile, take: takeSettings });
onSettings(settingsChanged);
// For a Python panel: the other notebooks whose variables are still there.
lendOthers((pane) => waiting.filter(({ page }) => page.lent().pane !== pane && page.lent().pane.hasNames())
  .map((one) => ({ name: one.name, hash: one.hash, letGo: () => { letGoOf((other) => other === one); othersChanged(); } })));
lendBusy((id) => [open, ...waiting.map(({ page }) => page)].some((page) => page?.busy?.() && page.own() && page.notebook.id === id));
startFolder();
await route();
dispatchEvent(new Event("dewcode:started"));   // index.html waits to hear it
