// dewcode's start: reads the address and shows the page it names.
//
//   #/              the home list
//   #/new           a new notebook
//   #/n/<id>        one of the student's notebooks
//   #/start/<file>  a copy of an example, then that copy
//   #/help          the Help notebook (changes not kept)
//   #/share/<code>  a notebook someone shared (changes not kept)
//   #/reference     the Reference, on its own page
//   #/about         about dewcode
//
// Everything after # stays in the browser, so the site is a set of static
// files and a share link is never sent to any server.

import { renderHome } from "./home.js";
import { referenceView } from "./reference.js";
import { openNotebook } from "./notebook.js";
import { getNotebook, saveNotebook, blankNotebook, newId } from "./store.js";
import { fromIpynb, fromPy, fromShareCode } from "./formats.js";
import { LINKS } from "./config.js";
import { el, toast } from "./ui.js";
import { applySettings, loadSettings } from "./settings.js";
import { startOffline, keepForOffline, installOffer, install, onOfflineChange, offlineSummary, installed } from "./offline.js";

const main = document.getElementById("main");
const masthead = document.getElementById("masthead-slot");
let open = null;
let starters = [];

const base = new URL("..", import.meta.url);

async function loadStarters() {
  try { starters = await (await fetch(new URL("starters/index.json", base))).json(); } catch { starters = []; }
}

async function fetchNotebook(path) {
  const response = await fetch(new URL(path, base));
  if (!response.ok) throw new Error(`${path} could not be loaded`);
  return fromIpynb(await response.text()).notebook;
}

async function openFile(file) {
  try {
    const text = await file.text();
    const name = file.name.replace(/\.(ipynb|py)$/i, "");
    const { notebook, notes } = file.name.toLowerCase().endsWith(".py") ? fromPy(text, name) : fromIpynb(text, name);
    await saveNotebook(notebook);
    location.hash = `#/n/${notebook.id}`;
    if (notes.length) setTimeout(() => toast(notes.join(" "), { timeout: 10000 }), 300);
  } catch (err) {
    toast(`That file couldn't be opened: ${err.message}`, { timeout: 0 });
  }
}

async function makeOwnCopy(notebook) {
  const copy = structuredClone(notebook);
  copy.id = newId();
  copy.created = copy.updated = Date.now();
  await saveNotebook(copy);
  location.hash = `#/n/${copy.id}`;
  toast("This is your own copy now. It saves itself in this browser.");
}

function setCurrentNav(route) {
  for (const a of document.querySelectorAll(".masthead nav a")) {
    if (a.getAttribute("href") === `#/${route}`) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
}

function showNotFound(text) {
  masthead.replaceChildren();
  main.replaceChildren(el("div", { class: "page prose" }, el("h1", {}, "Not here"), el("p", {}, text), el("p", {}, el("a", { href: "#/" }, "Back to your notebooks"))));
}

function renderAbout() {
  masthead.replaceChildren();
  document.title = "About dewcode";
  const page = document.getElementById("about-template").content.cloneNode(true);
  for (const a of page.querySelectorAll("[data-link]")) a.href = LINKS[a.dataset.link];
  // An address shown as words, without https:// or a closing slash.
  for (const span of page.querySelectorAll("[data-host]")) span.textContent = LINKS[span.dataset.host].replace(/^https?:\/\//, "").replace(/\/$/, "");
  main.replaceChildren(el("div", { class: "page prose" }, page));
  const slot = main.querySelector("#offline-slot");
  const show = () => {
    if (!slot.isConnected) { off(); return; }
    const offer = installOffer();
    slot.replaceChildren(el("p", { class: "offline-state" }, offlineSummary()),
      installed() ? el("p", {}, "You're using dewcode as an installed app.")
        : offer ? el("p", {}, el("button", { type: "button", class: "primary", onclick: () => install() }, "Install dewcode"))
        : el("p", {}, "To install: in Chrome or Edge, the install button in the address bar. In Safari on a Mac, File, then Add to Dock. On an iPad, Share, then Add to Home Screen. Firefox can't install apps, but still keeps dewcode for offline use."));
  };
  const off = onOfflineChange(show);
  show();
}

// The Reference on a page of its own, for reading beside another window. It
// has Copy but not Insert: Insert lives in a notebook's sidebar.
function renderReference() {
  masthead.replaceChildren();
  document.title = "Reference · dewcode";
  main.replaceChildren(el("div", { class: "reference-page" },
    el("h1", {}, "Reference"),
    el("p", { class: "ref-intro" }, "Short notes on Python, SQL, JavaScript, and HTML and CSS, each with an example. In a notebook the same notes are in the sidebar, where Insert puts an example straight into a cell."),
    referenceView({ language: "python" })));
}

async function route() {
  open?.dispose();
  open = null;
  document.body.classList.remove("on-notebook");
  const hash = location.hash.replace(/^#\/?/, "");
  const [head, ...rest] = hash.split("/");
  const arg = rest.join("/");
  setCurrentNav(head);
  window.scrollTo(0, 0);

  if (head === "" ) { await renderHome({ main, masthead, openFile, starters }); return; }
  if (head === "about") { renderAbout(); return; }
  if (head === "reference") { renderReference(); return; }
  if (head === "new") {
    const nb = blankNotebook();
    await saveNotebook(nb).catch(() => {});
    location.replace(`#/n/${nb.id}`);
    return;
  }
  if (head === "start") {
    const entry = starters.find((s) => s.file === arg);
    if (!entry) { showNotFound("That example isn't one of dewcode's."); return; }
    const nb = await fetchNotebook(`starters/${entry.file}`);
    nb.name = entry.title;
    await saveNotebook(nb);
    location.replace(`#/n/${nb.id}`);
    return;
  }
  document.body.classList.add("on-notebook");
  keepForOffline({ python: true });
  if (head === "n") {
    const nb = await getNotebook(arg).catch(() => null);
    if (!nb) { showNotFound("There's no notebook at this address in this browser. Notebooks are kept in the browser they were made in."); return; }
    open = openNotebook({ main, masthead, notebook: nb, mode: "own" });
    return;
  }
  if (head === "help") {
    const nb = await fetchNotebook("notebooks/help.ipynb");
    nb.name = "Help";
    open = openNotebook({ main, masthead, notebook: nb, mode: "help", onCopy: makeOwnCopy });
    return;
  }
  if (head === "share") {
    let nb;
    try { nb = await fromShareCode(arg); } catch { showNotFound("This share link is damaged or cut short. Ask for the link again, or for the .ipynb file."); return; }
    open = openNotebook({ main, masthead, notebook: nb, mode: "shared", onCopy: makeOwnCopy });
    return;
  }
  showNotFound("dewcode has no page at this address.");
}

// dewcode is laid out for a laptop or larger. A phone gets a plain word about
// that, once per visit, rather than a cramped page with no explanation.
function smallScreenNote() {
  const narrow = matchMedia("(max-width: 40rem)");
  const note = el("div", { class: "small-screen-note", role: "note", hidden: "" },
    el("p", {}, "dewcode works best on a bigger screen: a laptop, a desktop, or a tablet turned sideways. You can look around here, but the cells will be cramped."),
    el("button", { type: "button", onclick: () => { sessionStorage.setItem("dewcode:small-screen-note", "closed"); note.hidden = true; } }, "Close"));
  const show = () => { note.hidden = !narrow.matches || sessionStorage.getItem("dewcode:small-screen-note") === "closed"; };
  narrow.addEventListener("change", show);
  document.querySelector(".masthead").after(note);
  show();
}

smallScreenNote();
startOffline();
for (const a of document.querySelectorAll("[data-link]")) a.href = LINKS[a.dataset.link];
applySettings(loadSettings());
// A setting changed in another dewcode tab applies here too.
window.addEventListener("storage", (e) => { if (e.key === "dewcode:settings") applySettings(loadSettings()); });
await loadStarters();
window.addEventListener("hashchange", route);
route();
