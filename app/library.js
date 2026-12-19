// The column on the left, on every page: the student's notebooks, newest
// first, then their files, and at its foot the Tour and Give feedback, the two
// ways out of the notebook. The notebook being shown unfolds to its headings,
// and the heading being read is marked.
//
// main.js makes it once and tells it which page is showing. notebook.js fills
// in the headings, marks the one being read, is told when one is chosen, and
// lends it Python while a notebook is open, so the files it adds or deletes
// are the ones Python sees.
//
// On a wide window it sits beside the page and can be folded away with the
// button at the left of the bar. On a narrower one it is folded until that
// button opens it over the page.

import { installRow } from "./install.js";
import { el, icon, menu, download, toast, when } from "./ui.js";
import { listNotebooks, getNotebook, saveNotebook, deleteNotebook, newId } from "./store.js";
import { toIpynb } from "./formats.js";
import { storedFiles, readStored, writeStored, removeStored } from "./files.js";
import { slug } from "./ui.js";
import { LINKS } from "./config.js";

const WIDE = "(min-width: 64rem)";
const FOLDED = "dewcode:rail";

export function libraryView({ root, toggle, openFile }) {
  const wide = matchMedia(WIDE);
  const list = el("ul", { class: "library-list" });
  const outline = el("ol", { class: "rail-outline" });
  const fileList = el("ul", { class: "file-rows" });
  const upload = el("input", { type: "file", multiple: "", hidden: "", "aria-label": "Add files" });
  const opener = el("input", { type: "file", id: "open-file", accept: ".ipynb,.py,application/x-ipynb+json,text/x-python", hidden: "", "aria-label": "Open a notebook file" });
  const addNotebook = el("button", { type: "button", class: "quiet library-add", "aria-label": "New notebook or open a file", "data-tip": "New notebook, or open a file",
    "aria-haspopup": "menu", onclick: () => menu(addNotebook, [["New notebook", () => { location.hash = "#/new"; }], ["Open a file…", () => opener.click()]]) }, icon("new"));
  const addFile = el("button", { type: "button", class: "quiet library-add", "aria-label": "Add files", "data-tip": "Add files your code can open", onclick: () => upload.click() }, icon("new"));

  const tourLink = el("a", { href: "#/tour", class: "library-foot-row", "data-tip": "How dewcode works, as a notebook to run" }, icon("tour"), el("span", {}, "Tour"));
  const feedbackButton = el("button", { type: "button", class: "quiet library-foot-row", "aria-haspopup": "dialog", "aria-expanded": "false",
    onclick: () => feedback(feedbackButton) }, icon("flag"), el("span", {}, "Give feedback"));

  root.replaceChildren(
    el("div", { class: "library-head" }, el("h2", { id: "notebooks-title" }, "Notebooks"), addNotebook, opener),
    list,
    el("div", { class: "library-head files-head" }, el("h2", { id: "files-title" }, "Files"), addFile, upload),
    el("p", { class: "library-note" }, "What your code can open, by name."),
    fileList,
    el("div", { class: "library-foot" }, installRow(), tourLink, feedbackButton));
  root.setAttribute("aria-label", "Notebooks and files");

  let route = "";
  let shown = null;       // { name } of a shared notebook, which has no record of its own
  let name = "";
  let headings = [];
  let marked = -1;
  let python = null;      // the open notebook's engine, while there is one
  let drawn = 0;

  opener.addEventListener("change", () => { if (opener.files[0]) openFile(opener.files[0]); opener.value = ""; });
  upload.addEventListener("change", async () => {
    try {
      for (const file of upload.files) {
        const bytes = await file.arrayBuffer();
        if (python) await python.writeFile(file.name, bytes); else await writeStored(file.name, bytes);
      }
    } catch (err) { toast(`That file couldn't be added: ${err.message}`, { timeout: 0 }); }
    upload.value = "";
    renderFiles();
  });

  // ---------------------------------------------------------------- folding

  const folded = () => (wide.matches ? localStorage.getItem(FOLDED) === "folded" : !root.classList.contains("open"));
  function showFolded() {
    const off = folded();
    root.hidden = off;
    document.body.classList.toggle("library-folded", off);
    toggle.setAttribute("aria-expanded", String(!off));
    const words = off ? "Show your notebooks and files" : "Hide your notebooks and files";
    toggle.setAttribute("aria-label", words);
    toggle.dataset.tip = words;
  }
  toggle.addEventListener("click", () => {
    if (wide.matches) {
      try { if (folded()) localStorage.removeItem(FOLDED); else localStorage.setItem(FOLDED, "folded"); } catch { /* kept for this page only */ }
    } else {
      root.classList.toggle("open");
    }
    showFolded();
    if (!root.hidden) (list.querySelector("[aria-current]") || list.querySelector("a"))?.focus();
  });
  wide.addEventListener("change", () => { root.classList.remove("open"); showFolded(); });
  // Over the page on a narrow window: Escape, or choosing something, closes it.
  root.addEventListener("keydown", (e) => { if (e.key === "Escape" && !wide.matches && !root.hidden) { root.classList.remove("open"); showFolded(); toggle.focus(); } });
  root.addEventListener("click", (e) => { if (!wide.matches && e.target.closest("a[href]")) { root.classList.remove("open"); showFolded(); } });
  showFolded();

  // ---------------------------------------------------------------- notebooks

  async function renderList() {
    const ticket = ++drawn;
    const mine = await listNotebooks().catch(() => null);
    if (ticket !== drawn) return;  // a newer drawing has started
    const rows = [];
    if (shown) rows.push(row({ route, name: name || shown.name, note: "shared with you" }));
    if (mine === null) {
      rows.push(el("li", { class: "library-empty" }, "This browser won't keep notebooks (a private window can do this). You can still work, then download a copy."));
    } else {
      for (const item of mine) rows.push(row({ route: `#/n/${item.id}`, name: item.name, title: `${item.count} cell${item.count === 1 ? "" : "s"}, changed ${when(item.updated)}`, item }));
    }
    // The Tour, while it is on show, heads the list, so its headings unfold.
    if (route === "#/tour") rows.unshift(row({ route, name: "Tour", tour: true }));
    list.replaceChildren(...rows);
  }

  function row({ route: to, name: label, note, title, item, tour }) {
    const here = to === route;
    const shownName = here && name ? name : label;
    const link = el("a", { href: to, "aria-current": here ? "page" : undefined, "data-tip": title }, tour ? icon("tour") : null, el("span", {}, shownName || "Untitled notebook"));
    if (note) link.append(el("span", { class: "library-sub" }, note));
    const line = el("div", { class: "library-row" }, link);
    // The notebook on show keeps a copy from here: .ipynb, .py, a link, .html or print.
    if (here) {
      line.append(el("button", { type: "button", class: "quiet library-keep", "aria-label": "Keep a copy", "data-tip": "Keep a copy: download, link or print",
        "aria-haspopup": "dialog", onclick: () => library.onKeep?.() }, icon("download")));
    }
    if (item) {
      const more = el("button", { type: "button", class: "quiet library-more", "aria-label": `More for ${shownName}`, "aria-haspopup": "menu", "data-tip": "Copy, download or delete" }, icon("more"));
      more.addEventListener("click", () => menu(more, notebookItems(item), { align: "left" }));
      line.append(more);
    }
    const li = el("li", { class: here ? "library-item current" : "library-item" }, line);
    if (here && headings.length) li.append(outline);
    return li;
  }

  function notebookItems(item) {
    return [
      ["Make a copy", async () => {
        const nb = await getNotebook(item.id);
        nb.id = newId(); nb.name = `${nb.name} (copy)`; nb.created = nb.updated = Date.now();
        await saveNotebook(nb);
        renderList();
        toast(`Made "${nb.name}".`);
      }],
      ["Download .ipynb", async () => {
        const nb = await getNotebook(item.id);
        download(new Blob([JSON.stringify(toIpynb(nb), null, 1)], { type: "application/x-ipynb+json" }), `${slug(nb.name) || "notebook"}.ipynb`);
      }],
      null,
      ["Delete", async () => {
        if (!confirm(`Delete "${item.name}"? This can't be undone. Download a copy first if you might want it.`)) return;
        library.onDelete?.(item.id);  // the open notebook mustn't save itself back
        await deleteNotebook(item.id);
        toast(`Deleted "${item.name}".`);
        // The notebook on show is gone: go to the newest one left, or a new one.
        if (route === `#/n/${item.id}`) location.hash = "#/"; else renderList();
      }, false, "danger"],
    ];
  }

  function renderOutline() {
    outline.setAttribute("aria-label", `Headings in ${name || "this notebook"}`);
    outline.replaceChildren(...headings.map((h, i) => el("li", { class: `level-${h.level}` },
      el("button", { type: "button", "aria-current": i === marked ? "location" : undefined, onclick: () => library.onHeading?.(i) }, h.text))));
    const current = list.querySelector(".library-item.current");
    if (!current) return;
    if (headings.length) { if (!current.contains(outline)) current.append(outline); } else outline.remove();
  }

  // ---------------------------------------------------------------- files

  async function renderFiles() {
    let files;
    try { files = await storedFiles(); } catch { fileList.replaceChildren(el("li", { class: "library-empty" }, "This browser won't keep files.")); return; }
    if (!files.length) {
      fileList.replaceChildren(el("li", { class: "library-empty" }, "None yet. Add one with +, or write one from a cell: open('notes.txt', 'w')."));
      return;
    }
    fileList.replaceChildren(...files.map((f) => el("li", { class: "file-row" },
      el("span", { class: "file-name" }, f.path),
      el("span", { class: "file-size" }, formatSize(f.size)),
      el("button", { type: "button", class: "quiet", "aria-label": `Download ${f.path}`, "data-tip": "Download", onclick: async () => {
        const bytes = python ? await python.readFile(f.path) : await readStored(f.path);
        download(new Blob([bytes]), f.path.split("/").pop());
      } }, icon("download")),
      el("button", { type: "button", class: "quiet", "aria-label": `Delete ${f.path}`, "data-tip": "Delete", onclick: async () => {
        if (!confirm(`Delete ${f.path}?`)) return;
        if (python) await python.removeFile(f.path); else await removeStored(f.path);
        renderFiles();
      } }, icon("delete")))));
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
    onDelete: null,
    // A new page: which address it is, and for a shared notebook its name.
    show(to, { shared = null } = {}) {
      route = to; shown = shared; name = ""; headings = []; marked = -1;
      closeFeedback();
      if (to === "#/tour") tourLink.setAttribute("aria-current", "page"); else tourLink.removeAttribute("aria-current");
      library.onHeading = null;
      outline.replaceChildren();
      renderList();
      renderFiles();
    },
    // The notebook's ⋯ menu offers the foot's two rows while the column is folded.
    isFolded: () => root.hidden,
    giveFeedback: (anchor) => feedback(anchor),
    setName(text) {
      name = text;
      const link = list.querySelector(".library-item.current a span");
      if (link) link.textContent = text || "Untitled notebook";
      const more = list.querySelector(".library-item.current .library-more");
      if (more) more.setAttribute("aria-label", `More for ${text}`);
    },
    setHeadings(next) {
      const same = next.length === headings.length && next.every((h, i) => h.level === headings[i].level && h.text === headings[i].text);
      if (same) return;
      headings = next;
      if (marked >= headings.length) marked = -1;
      renderOutline();
    },
    mark(i) {
      if (i === marked) return;
      marked = i;
      outline.querySelectorAll("button").forEach((b, j) => {
        if (j === i) b.setAttribute("aria-current", "location"); else b.removeAttribute("aria-current");
      });
    },
    // While a notebook is open its Python adds and deletes files; null when it closes.
    usePython(engine) { python = engine; },
    refreshFiles: () => renderFiles(),
    refreshList: () => renderList(),
  };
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
  for (const line of source.split("\n")) {
    const f = line.match(/^\s*(`{3,}|~{3,})/);
    if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = null; continue; }
    if (fence) continue;
    const m = line.match(/^(#{1,3})\s+(.+?)\s*#*\s*$/);
    if (m) found.push({ level: m[1].length, text: plain(m[2]) });
  }
  return found;
}

function plain(text) {
  return text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`~]/g, "").replace(/\$/g, "").trim();
}
