// A file's page: any file in My work that isn't a notebook, open in the page
// under its own name. Words are edited where they stand, in the cells' own
// editor, and save themselves; a table shows as a table and a picture as a
// picture, each with the code that reads it. app/textfile.js holds the rules
// (what a file is, its encoding, its rows); this draws them.
//
// The notebook the file was opened from waits behind this page with its
// Python alive (rest() and wake() in notebook.js). Its Stop and its Python's
// chip are lent to this page's bar, and what is typed here goes to its Python
// at each save (work.saveFile), so the next cell run there sees it.
//
// What is typed is never lost silently, and a file is never changed by being
// looked at: it is written only once something was typed; a file that isn't
// UTF-8, which can't be written back as it was, is only for reading; and when
// code, the folder on the computer or another tab writes it too, both are kept.

import { createEditor, insertAtCursor, highlightInto } from "./editor.js";
import { referenceView } from "./reference.js";
import { renderMarkdown, typeset } from "./markdown.js";
import { getContent } from "./store.js";
import * as work from "./work.js";
import { settingsPanel, sidebarHandle } from "./notebook.js";
import { el, icon, menu, toast } from "./ui.js";
import { headingsIn } from "./library.js";
import { installBarButton } from "./install.js";
import { savedWords, onFolderChange } from "./folder.js";
import { pageView, isPage } from "./pageview.js";
import { menuFrom, provide, wordOf } from "./actions.js";
import {
  kindOf, languageOf, endingOf, readWords, writeWords, withEndings, differenceOf, indentOf,
  hasLineOf, separatorOf, SEPARATORS, readTable, isNumber, codeToRead, sizeWords,
} from "./textfile.js";

// Past these the page would be slow under the student's hands, so the start of
// the file is shown to be read, and nothing can be typed.
const TEXT_MOST = 2 * 1024 * 1024;
const LINE_MOST = 100_000;
const START = 200_000;           // how much of a long file is shown
const TABLE_MOST = 40_000_000;   // the most read through to count a table's rows
const ROWS = 300;
const COLUMNS = 100;

const number = (n) => n.toLocaleString("en");
const count = (n, one, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;
const same = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);

// The ways a file is seen, by kindOf()'s view: the word on the switch, and its tip.
const VIEWS = {
  table: ["Table", "The rows and columns the file holds"],
  words: ["Read", "The words as they read, not as they are written"],
  picture: ["Picture", "The picture the file draws"],
};

const HINTS = {
  py: "Write Python here. A notebook in the same folder can import what you define.",
  csv: "Write the headings on the first line, then a row on each line: name,mark",
  tsv: "Write the headings on the first line, then a row on each line, with a tab between cells.",
  json: "Write JSON here: {\"name\": \"Aoife\", \"mark\": 71}",
  html: "Write HTML here.", css: "Write CSS here.", js: "Write JavaScript here.",
};
// Which notes open first in the Reference, and which examples can go into the file.
const REFERENCE_FOR = { py: "python", sql: "sql", js: "javascript", html: "web", htm: "web", css: "web" };
const TAKES = { python: ["python"], sql: ["sql"], javascript: ["javascript"], html: ["html"], css: ["css"] };

// item: the file's record. bytes: what it holds. notebook: what the notebook
// it was opened from lends (lent() in notebook.js) with its address as hash,
// or null.
export function openFile({ main, masthead, mastheadEnd, item, bytes, library, notebook = null }) {
  const id = item.id;
  let name = item.name;
  let from = notebook;
  let base = bytes;              // what the store holds, as far as this page knows
  let seen = item.updated;       // and when that was written
  let kind = kindOf(name);
  let words = null;              // { text, encoding, safe }, or null when the file isn't words
  let text = "";                 // the words as the editor has them, a new line as \n
  let looking = false;           // too long, or in an encoding that can't be written back: for reading only
  let view = null;               // "text", or kindOf()'s view
  let editor = null;
  let made = null;               // the page an .html file makes, under its text
  const urls = [];
  let unsaved = false;
  let saving = null;             // the save on its way, as a promise
  let saveTimer = null;
  let changedHere = false;       // something was typed on this visit
  let byUs = false;              // the editor is being changed by the page, not the student
  let disposed = false;

  // ------------------------------------------------------------ the title

  const whereLine = el("p", { class: "nb-where" }, el("code", { "data-tip": "The folder this file is in" }));
  const nameInput = el("input", { class: "nb-name", value: name, "aria-label": "File's name", spellcheck: "false" });
  const nameNote = el("p", { class: "name-note", role: "alert", hidden: "" });
  const savedNote = el("p", { class: "saved-note", "aria-live": "polite" });
  const viewSwitch = el("div", { class: "segmented view-switch", role: "group", "aria-label": "Show the file as" });
  const problemWith = (wanted) => work.nameProblem(wanted, { parent: work.get(id)?.parent ?? null, kind: "file", except: id });
  const sayProblem = (problem) => {
    nameNote.hidden = !problem;
    nameNote.textContent = problem || "";
    if (problem) nameInput.setAttribute("aria-invalid", "true"); else nameInput.removeAttribute("aria-invalid");
  };
  nameInput.addEventListener("input", () => sayProblem(problemWith(nameInput.value)));
  nameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") nameInput.blur();
    if (e.key === "Escape") { nameInput.value = name; sayProblem(null); nameInput.blur(); }
  });
  // A file is renamed once, when its title is left, not letter by letter: its
  // name is what other code finds it by, and that is asked about first.
  nameInput.addEventListener("blur", async () => {
    const wanted = nameInput.value.trim();
    if (disposed) return;
    if (wanted !== name && !problemWith(wanted)) await library.rename(id, wanted);
    if (disposed) return;
    nameInput.value = name;
    sayProblem(null);
  });

  // ------------------------------------------------------------ the bar

  const moreButton = el("button", { type: "button", class: "quiet", "aria-label": "More for this file", "data-tip": "More for this file", "aria-haspopup": "menu", onclick: (e) => fileMenu(e.currentTarget) }, icon("more"));
  const barTools = el("span", { class: "bar-tools", role: "toolbar", "aria-label": "This file" });
  let backLink = null;
  function drawBar() {
    backLink = from && el("a", { class: "bar-back", href: from.hash, "data-tip": `Back to ${from.name}, as you left it` }, el("span", { "aria-hidden": "true" }, "\u2039"), el("span", { class: "bar-back-name" }, from.name));
    barTools.replaceChildren(...[backLink, ...(from?.tools || []), moreButton].filter(Boolean));
    masthead.replaceChildren(...[barTools, from?.status].filter(Boolean));
  }
  const panelButton = el("button", { type: "button", class: "quiet panel-button", "aria-expanded": "false", "aria-controls": "sidebar", "data-panel": "reference", "data-word-tip": "", onclick: () => togglePanel("reference") },
    icon("book"), el("span", { class: "bar-word" }, wordOf("reference")));
  const installSlot = document.getElementById("masthead-install");

  function fileMenu(anchor) {
    const own = library.fileHandlers(id);
    const items = menuFrom("file", { ...own, "file-rename": { run: () => rename() }, "file-delete": { run: own["file-delete"].run } });
    if (library.isFolded()) items.push(null, ...library.footItems(anchor));
    menu(anchor, items);
  }
  function rename() {
    nameInput.focus();
    const dot = name.lastIndexOf(".");
    nameInput.setSelectionRange(0, dot > 0 ? dot : name.length);
  }

  // ------------------------------------------------------------ the page

  const reading = el("div", { class: "file-reading", hidden: "" });
  const body = el("div", { class: "file-body" });
  const page = el("div", { class: "notebook file-page" },
    el("header", { class: "nb-head" }, el("div", { class: "nb-title" }, whereLine, nameInput, nameNote, savedNote), viewSwitch), reading, body);
  const area = el("div", { class: "notebook-area" }, page);
  const sidebar = el("aside", { class: "sidebar", id: "sidebar", hidden: "", "aria-label": "Sidebar" });
  const handle = sidebarHandle(sidebar);
  const workbench = el("div", { class: "workbench", "data-file": id }, area, handle, sidebar);
  // The notebook this was opened from stays where it is, hidden: taken out of
  // the page, its frames would lose what is in them.
  for (const other of [...main.children]) if (!other.hidden) other.remove();
  main.append(workbench);

  function draw() {
    editor?.destroy();
    editor = null;
    kind = kindOf(name);
    words = kind.text ? readWords(base) : null;
    text = words ? words.text.replace(/\r\n?/g, "\n") : "";
    looking = !!words && (!words.safe || base.byteLength > TEXT_MOST || hasLineOf(LINE_MOST, text));
    const ways = words ? [...(kind.view ? [kind.view] : []), "text"] : [];
    if (!ways.includes(view)) view = ways[0] || null;
    if (!text.trim() && ways.includes("text")) view = "text";  // nothing to look at yet, so it opens to be written in
    sayHeadings();
    show();
  }

  function show() {
    const ways = words && kind.view ? [kind.view, "text"] : [];
    viewSwitch.hidden = ways.length < 2;
    viewSwitch.replaceChildren(...ways.map((way) => el("button", { type: "button", "aria-pressed": String(way === view), "data-tip": VIEWS[way]?.[1] || "The file as it is written, to change",
      onclick: () => setView(way) }, VIEWS[way]?.[0] || "Text")));
    showReading();
    letUrlsGo();
    made?.dispose();
    made = null;
    if (view === "text") showText();
    else if (view === "table") body.replaceChildren(...tableView());
    else if (view === "words") body.replaceChildren(wordsView());
    else if (kind.view === "picture") body.replaceChildren(...pictureView());
    else if (kind.view === "sound" || kind.view === "film") body.replaceChildren(playView());
    else body.replaceChildren(...otherView());
    saySaved();
  }

  function setView(way, { focus = false } = {}) {
    if (way !== view) {
      editor?.destroy();
      editor = null;
      view = way;
      show();
      viewSwitch.querySelector("[aria-pressed=true]")?.focus();
    }
    if (focus) editor?.focus();
  }

  // ------------------------------------------------------------ words

  // A page finds its files from its own folder; a module's code, from the
  // folder of the notebook that runs it.
  const pathsFrom = () => library.runsIn().folder;
  const paths = {
    choices: (typed) => work.pathChoices(typed, pathsFrom()),
    dropped: (other) => (work.isLive(work.get(other)) ? work.relativePath(other, pathsFrom()) : null),
  };

  function showText() {
    const language = languageOf(name);
    const ending = endingOf(name);
    const start = looking && text.length > START ? text.slice(0, Math.max(text.lastIndexOf("\n", START), START - LINE_MOST)) : text;
    const host = el("div", { class: "cell-editor" });
    const why = !looking ? null
      : !words.safe ? `This file is written in ${words.encoding === "utf-16" ? "UTF-16" : "an older encoding, most likely Windows-1252"}, not the UTF-8 that dewcode and Python write, so it can be read here but not changed: saving it could damage its letters.`
      : `This file is too long to change here (${sizeWords(base.byteLength)}). ${start.length < text.length ? "This is its beginning." : "It can be read and copied."}`;
    body.replaceChildren(...[why && el("p", { class: "file-note" }, why, " ", downloadButton()), host].filter(Boolean));
    editor = createEditor({
      parent: host, doc: start, language: looking && start.length < text.length ? "plain" : language, label: `${name}, its text`, readOnly: looking,
      indent: indentOf(text, ending === "tsv" ? "\t" : /^(html?|css|js|json|xml|svg)$/.test(ending) ? "  " : "    "),
      hint: HINTS[ending] || "Write here. It saves as you type.",
      paths: ["python", "javascript", "html", "css"].includes(language) ? paths : null,
      onChange: (now) => { if (byUs) return; text = now; edited(); },
    });
    page.classList.toggle("makes-page", isPage(name));
    if (!isPage(name) || base.byteLength > TEXT_MOST) return;
    made = pageView({ id, text: () => text });
    body.append(made.node);
  }

  function edited() {
    changedHere = true;
    unsaved = true;
    savedNote.textContent = "Saving…";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => save(), 500);
    if (kind.view === "words") sayHeadings();
  }

  const typed = () => withEndings(words.text, text);   // with the file's own line endings

  // Saves are made one at a time, each of all that is typed by then.
  async function save() {
    clearTimeout(saveTimer);
    if (saving) { await saving; if (!unsaved) return; }
    if (!unsaved || looking) return;
    unsaved = false;
    const holds = typed();
    const now = writeWords(holds, words.encoding);
    let failed = false;
    saving = (async () => {
      try {
        const when = await work.saveFile(id, now, base);
        if (when === null) return;   // deleted meanwhile
        base = now;
        words = { ...words, text: holds };
        seen = when;
      } catch (err) {
        failed = true;
        unsaved = true;
        savedNote.textContent = "Not saved";
        toast(`${name} couldn't be saved (${err.message}). Copy what you've written, or press Download in its ⋯ menu.`, { timeout: 0 });
      } finally {
        saving = null;
      }
    })();
    await saving;
    if (disposed || failed) return;
    made?.draw();
    showReading();
    saySaved();
    look();
  }

  function saySaved(words = null) {
    if (words) { savedNote.textContent = words; return; }
    if (unsaved || saving) return;
    if (savedWords(id)) savedNote.textContent = savedWords(id);
  }

  // ------------------------------------------------------------ changed from elsewhere

  // The tree changed: this file's name, its folder, or what it holds, by code,
  // in the folder on the computer, or in another tab.
  const offWork = work.onChange(() => {
    const now = work.get(id);
    if (!work.isLive(now)) return;   // the column goes elsewhere
    if (from?.id && work.isLive(work.get(from.id)) && work.get(from.id).name !== from.name) { from.name = work.get(from.id).name; drawBar(); }
    showWhere();
    if (now.name !== name) {
      const [was, before] = [languageOf(name), kindOf(name)];
      name = now.name;
      if (document.activeElement !== nameInput) nameInput.value = name;
      document.title = `${name} · dewcode`;
      if (languageOf(name) !== was || kindOf(name).view !== before.view || kindOf(name).text !== before.text) { flush().then(() => { if (!disposed) { view = null; reference = null; draw(); renderSidebar(); } }); }
    }
    showReading();
    look();
  });
  const offBoth = work.onBothKept(({ id: which, name: kept, other }) => {
    if (which !== id) return;
    toast(`${kept} was changed somewhere else while you were writing in it. Both are kept: ${kept} is yours, and ${other} is the other one.`, { timeout: 0 });
  });

  async function look() {
    const now = work.get(id);
    // Something typed and not yet saved: saving it finds the change, and keeps both.
    if (disposed || !work.isLive(now) || now.updated === seen || unsaved || saving) return;
    seen = now.updated;
    const there = await getContent(id).catch(() => null);
    if (disposed || !there || unsaved || saving || same(there, base)) return;
    const was = { ways: !!words, looking };
    base = there;
    const read = kind.text ? readWords(base) : null;
    // The same words but for what changed, so the page and the cursor stay
    // where they are, and undo goes back to how it was.
    if (editor && read?.safe && was.ways && !was.looking && base.byteLength <= TEXT_MOST) {
      words = read;
      text = read.text.replace(/\r\n?/g, "\n");
      const change = differenceOf(editor.state.doc.toString(), text);
      byUs = true;
      if (change) editor.dispatch({ changes: change });
      byUs = false;
      sayHeadings();
      showReading();
      made?.draw();
    } else draw();
    saySaved(changedHere ? "Changed somewhere else just now, and shown as it is. Undo brings back what was here." : "Changed somewhere else just now, and shown as it is.");
  }

  // ------------------------------------------------------------ a table

  function tableView() {
    const whole = text.length <= TABLE_MOST;
    const mark = separatorOf(text, name);
    const table = readTable(whole ? text : text.slice(0, 5_000_000), mark, ROWS);
    const { headings, rows, total, unclosed } = table;
    const columns = Math.min(table.columns, COLUMNS);
    const right = Array.from({ length: columns }, (_, i) => { const cells = rows.map((r) => r[i] ?? "").filter((c) => c.trim()); return cells.length > 0 && cells.every(isNumber); });
    const cells = (row, tag) => Array.from({ length: columns }, (_, i) => el(tag, { class: right[i] ? "number" : undefined, scope: tag === "th" ? "col" : undefined }, row[i] ?? ""));
    const size = !whole ? `The first ${number(rows.length)} rows. The file is ${sizeWords(base.byteLength)}, too long to count the rest here.`
      : `${count(total, "row")} and ${count(table.columns, "column")}${total > rows.length ? `. The first ${number(rows.length)} rows are shown` : ""}${table.columns > columns ? `, and the first ${columns} columns` : ""}.`;
    const extra = [mark !== "," ? `Its cells are separated by ${SEPARATORS[mark]}.` : "",
      unclosed ? `A quotation mark on line ${number(unclosed)} is never closed, so everything after it is one cell.` : ""].filter(Boolean).join(" ");
    return [el("p", { class: "file-size" }, size, extra ? ` ${extra}` : ""),
      el("div", { class: "file-table", tabindex: "0", role: "region", "aria-label": `${name} as a table` },
        el("table", {}, el("thead", {}, el("tr", {}, ...cells(headings, "th"))), el("tbody", {}, ...rows.map((row) => el("tr", {}, ...cells(row, "td"))))))];
  }

  // ------------------------------------------------------------ words to read, pictures, and the rest

  // Markdown as it reads. A picture or a link that names something in My work,
  // by its path from this file, finds it.
  function wordsView() {
    const prose = el("div", { class: "cell-prose" });
    const made = document.createElement("template");
    made.innerHTML = renderMarkdown(text);
    const named = (address) => {
      if (!address || /^([a-z][a-z\d+.-]*:|\/\/|#)/i.test(address)) return null;
      let path = address.replace(/[?#].*$/, "");
      try { path = decodeURIComponent(path); } catch { /* as it is written */ }
      return work.resolve(path, work.get(id)?.parent ?? null);
    };
    for (const picture of made.content.querySelectorAll("img[src]")) {
      const found = named(picture.getAttribute("src"));
      if (!found || !kindOf(found.name).mime) continue;
      picture.removeAttribute("src");
      getContent(found.id).then((held) => { if (!disposed && held) picture.src = urlOf(held, kindOf(found.name).mime); }).catch(() => {});
    }
    for (const link of made.content.querySelectorAll("a[href]")) {
      const found = named(link.getAttribute("href"));
      if (!found || found.kind === "folder") continue;
      link.setAttribute("href", `#/${found.kind === "notebook" ? "n" : "f"}/${found.id}`);
      link.removeAttribute("target");
    }
    prose.append(made.content);
    typeset(prose);
    return prose;
  }

  // Addresses for bytes, let go when the page is drawn again or left.
  function urlOf(held, type) {
    const url = URL.createObjectURL(new Blob([held], { type }));
    urls.push(url);
    return url;
  }
  function letUrlsGo() { while (urls.length) URL.revokeObjectURL(urls.pop()); }

  function pictureView() {
    const size = el("p", { class: "file-size" }, sizeWords(base.byteLength));
    const picture = el("img", { alt: name });
    picture.addEventListener("load", () => {
      if (picture.naturalWidth) size.textContent = `${number(picture.naturalWidth)} × ${number(picture.naturalHeight)} pixels, ${sizeWords(base.byteLength)}`;
    });
    picture.addEventListener("error", () => { frame.replaceWith(el("p", { class: "file-note" }, `${name} can't be shown: what is in it isn't a picture this browser can read. `, downloadButton())); });
    picture.src = urlOf(base, kind.mime);
    const frame = el("div", { class: "file-picture" }, picture);
    return [size, frame];
  }

  function playView() {
    const player = el(kind.view === "sound" ? "audio" : "video", { controls: "", "aria-label": name, src: urlOf(base, kind.mime) });
    return el("div", { class: "file-play" }, el("p", { class: "file-size" }, sizeWords(base.byteLength)), player);
  }

  function otherView() {
    const what = kind.other ? `${kind.other}, ${sizeWords(base.byteLength)}. dewcode can't show what is inside it${codeHere() ? ", but code can read it" : ""}.`
      : `This file isn't text (${sizeWords(base.byteLength)}), so there is nothing to read here.`;
    return [el("p", { class: "file-note" }, what, " ", downloadButton())];
  }

  const downloadButton = () => el("button", { type: "button", onclick: () => library.fileHandlers(id)["file-download"].run() }, icon("download"), "Download");

  // ------------------------------------------------------------ the code that reads it

  function codeHere() {
    if (!base.byteLength || endingOf(name) === "md") return null;
    const { folder } = library.runsIn();
    return codeToRead(name, work.relativePath(id, folder), { encoding: words?.encoding, separator: kind.view === "table" ? separatorOf(text, name) : "," });
  }

  function showReading() {
    const code = codeHere();
    reading.hidden = !code;
    if (!code || reading.dataset.code === `${from?.name} ${code}`) return;
    reading.dataset.code = `${from?.name} ${code}`;
    const block = el("code", {});
    highlightInto(block, code, "python");
    const copy = el("button", { type: "button", class: "quiet small", "aria-label": "Copy this code", onclick: async () => {
      try { await navigator.clipboard.writeText(code); toast("Code copied."); } catch { toast("Copying didn't work. Select the code and copy it instead."); }
    } }, "Copy");
    reading.replaceChildren(el("div", { class: "file-reading-head" }, el("span", {}, from ? `To use it in ${from.name}` : "To use it in a notebook in the same folder"), copy),
      el("pre", { tabindex: "0", "aria-label": "Code that reads this file" }, block));
  }

  // ------------------------------------------------------------ headings, for the column

  let outline = [];
  function sayHeadings() {
    outline = kind.view === "words" ? headingsIn(text) : [];
    library.setHeadings(outline.map(({ level, text: heading }) => ({ level, text: heading })));
  }
  function goToHeading(i) {
    const heading = outline[i];
    if (!heading) return;
    if (editor) { goToLine(heading.line); return; }
    const place = body.querySelectorAll("h1, h2, h3")[i];
    place?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    library.mark(i);
  }
  function goToLine(line) {
    const { doc } = editor.state;
    const at = doc.line(Math.min(Math.max(line + 1, 1), doc.lines));
    editor.dispatch({ selection: { anchor: at.from } });
    const place = editor.coordsAtPos(at.from);
    if (place) window.scrollBy(0, place.top - masthead.closest(".masthead").getBoundingClientRect().bottom - 32);
    editor.focus();
  }

  // ------------------------------------------------------------ the panel: the Reference and Settings

  let activeTab = "reference";
  let reference = null;
  function toggleSidebar(on) {
    sidebar.hidden = !on;
    handle.hidden = !on;
    showPressed();
    renderSidebar();
  }
  function togglePanel(tab) {
    const shut = !sidebar.hidden && activeTab === tab;
    activeTab = tab;
    toggleSidebar(!shut);
  }
  function openPanel(tab) { activeTab = tab; toggleSidebar(true); }
  function showPressed() {
    panelButton.setAttribute("aria-expanded", String(!sidebar.hidden && activeTab === "reference"));
    library.settingsShown(!sidebar.hidden && activeTab === "settings");
  }
  function renderSidebar() {
    if (sidebar.hidden) return;
    const tabs = el("div", { role: "tablist", "aria-label": "Sidebar" },
      ...[["reference", wordOf("reference")], ["settings", wordOf("settings")]].map(([tab, label]) => el("button", { type: "button", role: "tab", id: `tab-${tab}`, "aria-selected": String(tab === activeTab), "aria-controls": "sidebar-panel",
        onclick: () => { activeTab = tab; showPressed(); renderSidebar(); } }, label)),
      el("button", { type: "button", class: "quiet close", "aria-label": "Close the sidebar", onclick: () => toggleSidebar(false) }, icon("close")));
    const panel = el("div", { role: "tabpanel", id: "sidebar-panel", "aria-labelledby": `tab-${activeTab}` });
    sidebar.replaceChildren(tabs, panel);
    if (activeTab === "settings") { panel.append(settingsPanel(() => renderSidebar())); return; }
    const takes = words && !looking && TAKES[languageOf(name)];
    reference ||= referenceView({ language: REFERENCE_FOR[endingOf(name)] || "python", insert: takes ? insertExample : null });
    panel.classList.add("reference-panel");
    panel.append(reference);
  }
  function insertExample({ code, lang, block }) {
    if (!TAKES[languageOf(name)]?.includes(lang)) return `That doesn't go in a .${endingOf(name)} file. Copy it instead.`;
    if (!editor) setView("text");
    insertAtCursor(editor, code, { block });
    return "Put in the file.";
  }

  // ------------------------------------------------------------ start

  const wide = window.matchMedia("(min-width: 64rem)");
  const alignBar = () => {
    const style = getComputedStyle(nameInput);
    const edge = nameInput.getBoundingClientRect().left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
    const shift = wide.matches && nameInput.isConnected ? edge - masthead.getBoundingClientRect().left : 0;
    barTools.style.marginLeft = shift > 1 ? `${Math.round(shift)}px` : "";
  };
  const showWhere = () => { whereLine.firstChild.textContent = `${work.folderPath(work.get(id)?.parent ?? null)}/`; };
  const offFolder = onFolderChange(() => saySaved());
  const resized = new ResizeObserver(() => requestAnimationFrame(alignBar));
  document.title = `${name} · dewcode`;
  installSlot?.replaceChildren(installBarButton());
  mastheadEnd.replaceChildren(panelButton);
  library.onHeading = goToHeading;
  library.onSettings = () => openPanel("settings");
  library.flushFile = () => flush();
  showWhere();
  drawBar();
  draw();
  resized.observe(area);
  alignBar();
  const asked = library.takePending(id);
  if (asked === "write") editor?.focus();
  else if (asked === "settings") openPanel("settings");

  const unprovide = provide("page", {
    handlers: () => {
      const own = library.fileHandlers(id);
      const other = view === "text" ? kind.view : "text";
      return {
        ...own, "file-rename": { run: () => rename() }, ...(from?.handlers() || {}),
        "back-to-notebook": from ? { run: () => { location.hash = from.hash; }, word: () => `Back to ${from.name}` } : null,
        "file-as": !viewSwitch.hidden ? { run: () => setView(other), word: () => (other === "text" ? "Show its text" : `Show as a ${other === "words" ? "page to read" : other}`) } : null,
        reference: { run: () => openPanel("reference") },
      };
    },
    openMenu(which) {
      if (which === "file") { fileMenu(moreButton); return true; }
      return which === "python" && from ? from.openMenu() : false;
    },
    control: (which) => ({ "back-to-notebook": backLink, "file-as": viewSwitch.querySelector("[aria-pressed=false]"), reference: panelButton, stop: from?.stop })[which] || null,
  });

  // Leaving dewcode: what is typed is written at once, as a notebook is.
  const leaving = () => {
    if (!unsaved && !saving) return;
    clearTimeout(saveTimer);
    unsaved = false;
    if (!looking) work.saveFileAtOnce(id, writeWords(typed(), words.encoding)).catch(() => {});
  };
  window.addEventListener("beforeunload", leaving);
  window.addEventListener("pagehide", leaving);

  async function flush() {
    if (unsaved) await save();
    else if (saving) await saving;
  }

  return {
    file: { id },
    openSetting(label) {
      openPanel("settings");
      const control = [...sidebar.querySelectorAll(".setting [aria-label]")].find((c) => c.getAttribute("aria-label") === label);
      const target = control?.matches("input, select, button") ? control : control?.querySelector("button, input, select");
      target?.scrollIntoView({ block: "nearest" });
      target?.focus();
    },
    openReference(language, entry, section) {
      openPanel("reference");
      return reference.showEntry(language, entry, section);
    },
    goTo() {},
    // The notebook behind this page has gone (deleted, or changed in the
    // folder on the computer): its Python with it.
    notebookGone({ again = false } = {}) {
      from = again && from ? { id: from.id, name: from.name, hash: from.hash, handlers: () => ({}), openMenu: () => false } : null;
      if (!from) library.forgetFrom();
      drawBar();
      reading.dataset.code = "";
      showReading();
    },
    unsaved: () => unsaved || !!saving,
    flush,
    // Gives a promise: the file is saved, and Python has been told.
    dispose() {
      if (disposed) return Promise.resolve();
      const saved = flush().catch(() => {});
      disposed = true;
      for (const dialog of document.querySelectorAll("dialog")) { dialog.close(); dialog.remove(); }
      document.querySelector(".menu")?.remove();
      barTools.style.marginLeft = "";
      resized.disconnect();
      offWork();
      offBoth();
      offFolder();
      unprovide();
      window.removeEventListener("beforeunload", leaving);
      window.removeEventListener("pagehide", leaving);
      library.onHeading = null;
      library.onSettings = null;
      library.flushFile = null;
      library.settingsShown(false);
      mastheadEnd.replaceChildren();
      installSlot?.replaceChildren();
      letUrlsGo();
      made?.dispose();
      editor?.destroy();
      return saved;
    },
  };
}
