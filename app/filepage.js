// A file's page: any file in My work that isn't a notebook, open in the page
// under its own name; but a website's files have a page together (sitepage.js).
// Words are edited where they stand, in the cells' own editor, and save
// themselves; a table shows as a table and a picture as a picture, each with
// the code that reads it. app/files.js holds the rules (what a file is, its
// encoding, its rows), and fileviews.js draws one that is looked at and not
// written.
//
// A .py file runs here too, in a Python of its own (program.js).
//
// The notebook the file was opened from waits behind this page with its
// Python alive (rest() and wake() in notebook.js). What is typed here goes to
// that Python at each save (work.save), so the next cell run there sees it. Its
// Stop and its Python are lent to this page's bar, but not to a .py
// file's, which has its own.
//
// heldfile.js keeps what is typed.

import { createEditor, insertAtCursor, highlightInto } from "./editor.js";
import { headingsIn } from "./markdown.js";
import { isLive } from "./tree.js";
import * as work from "./work.js";
import { sidePanel } from "./panel.js";
import { copyText, el, icon, menu } from "./ui.js";
import { pageBar, putOnShow, titleBlock } from "./pagetop.js";
import { gliding } from "./settings.js";
import { onFolderChange } from "./folder.js";
import { heldFile } from "./heldfile.js";
import { fileViews } from "./fileviews.js";
import { REFERENCE_FOR, TAKES } from "./reference.js";
import { pageFor } from "./site.js";
import { programView } from "./program.js";
import { menuFrom, provide } from "./actions.js";
import { kindOf, languageOf, endingOf, indentOf, separatorOf, codeToRead } from "./files.js";

// The ways a file is seen, by kindOf()'s view: the word on the switch, and its tip.
const VIEWS = {
  table: ["Table", "The rows and columns the file holds"],
  words: ["Read", "The words as they read, not as they are written"],
  picture: ["Picture", "The picture the file draws"],
};

const HINTS = {
  py: "Write Python here.",
  csv: "Write the headings on the first line, then a row on each line: name,mark",
  tsv: "Write the headings on the first line, then a row on each line, with a tab between cells.",
  json: "Write JSON here: {\"name\": \"Aoife\", \"mark\": 71}",
  html: "Write HTML here.", css: "Write CSS here.", js: "Write JavaScript here.",
};

// item: the file's record. bytes: what it holds, and written the name of that
// writing (app/work.js). unsaved: another page left them so and couldn't save
// them, which this page goes on trying to do. notebook: what the notebook it
// was opened from lends (lent() in notebook.js) with its address as hash, or null.
// reopen(): opens this page afresh, for a file that has become a .py file or is
// no longer one.
export function openFile({ main, item, bytes, written = item.written, unsaved = false, column, notebook = null, reopen }) {
  const id = item.id;
  let name = item.name;
  let from = notebook;
  let kind = kindOf(name);
  let view = null;               // "text", or kindOf()'s view
  let editor = null;
  let byUs = false;              // the editor is being changed by the page, not the student
  let disposed = false;

  // ------------------------------------------------------------ the title

  const title = titleBlock({ name, label: "File's name", whereTip: "The folder this file is in", viewsLabel: "Show the file as",
    problemWith: (wanted) => work.tree.nameProblem(wanted, "file", work.tree.get(id)?.parent ?? null, id),
    rename: async (wanted) => { if (!disposed) await column.rename(id, wanted); } });

  // ------------------------------------------------------------ the bar

  const moreButton = el("button", { type: "button", class: "quiet", "aria-label": "More for this file", "data-tip": "More for this file", "aria-haspopup": "menu", onclick: (e) => fileMenu(e.currentTarget) }, icon("more"));
  let backLink = null;
  function drawBar() {
    backLink = from && el("a", { class: "bar-back", href: from.hash, "data-tip": `Back to ${from.name}, as you left it` }, el("span", { "aria-hidden": "true" }, "\u2039"), el("span", { class: "bar-back-name" }, from.name));
    const { runner } = program || {};
    bar.put({ back: backLink, tools: [program?.barButton, runner?.stopButton || from?.stop, downloadButton({ class: "quiet" }), moreButton], says: runner?.statusLine || from?.says });
  }

  function fileMenu(anchor) {
    const own = column.fileHandlers(id);
    const items = menuFrom("file", { ...own, "file-rename": { run: () => rename() } });
    if (column.isFolded()) items.push(null, ...column.footItems(anchor));
    menu(anchor, items);
  }
  function rename() {
    title.input.focus();
    const dot = name.lastIndexOf(".");
    title.input.setSelectionRange(0, dot > 0 ? dot : name.length);
  }

  // Made before a program, which reads its text to say what is in it.
  const held = heldFile({ id, bytes, written, name: () => name, isText: () => kind.text,
    say: (now) => { title.saved.textContent = now; },
    onSaved: () => showReading(),
    onOther(goesOn) {
      if (!editor || !goesOn) draw();
      else {
        byUs = true;
        held.putIn(editor);
        byUs = false;
        sayHeadings();
        showReading();
      }
      program?.edited();
    },
  });

  // ------------------------------------------------------------ the page

  const reading = el("div", { class: "file-reading", hidden: "" });
  const body = el("div", { class: "file-body" });
  const page = el("div", { class: "notebook file-page" }, title.block, reading, body);
  const area = el("div", { class: "notebook-area" }, page);
  const isProgram = (called) => languageOf(called) === "python";
  const program = !isProgram(name) ? null : programView({
    id, name: () => name, text: () => held.text, save: () => held.keeper.flush(), move: column.move,
    goToLine: (n, select) => { if (!editor) setView("text"); goToLine(n, select); },
    editor: () => editor, panel: () => panel, insertExample,
  });
  // The file's own Python, or that of the notebook it was opened from.
  const python = program ? { root: program.runner.pane.root, sign: program.runner.newSign() } : from?.python;
  const panel = sidePanel({ own: { ...(program && { canvas: { root: program.runner.canvas.root } }), ...(python && { python }) }, language: () => REFERENCE_FOR[endingOf(name)] || "python", insert: () => (held.words && !held.looking && TAKES[languageOf(name)] ? insertExample : null) });
  const workbench = el("div", { class: "workbench", "data-file": id }, area, panel.handle, panel.aside);
  const views = fileViews({ id, downloadButton: () => downloadButton() });
  const bar = pageBar({ label: "This file", title, area, panel, column });
  putOnShow(main, workbench);

  function draw() {
    editor?.destroy();
    editor = null;
    kind = kindOf(name);
    held.read();
    const ways = held.words ? [...(kind.view ? [kind.view] : []), "text"] : [];
    if (!ways.includes(view)) view = ways[0] || null;
    if (!held.text.trim() && ways.includes("text")) view = "text";  // nothing to look at yet, so it opens to be written in
    sayHeadings();
    show();
  }

  function show() {
    const ways = held.words && kind.view ? [kind.view, "text"] : [];
    title.views.hidden = ways.length < 2;
    title.views.replaceChildren(...ways.map((way) => el("button", { type: "button", "aria-pressed": String(way === view), "data-tip": VIEWS[way]?.[1] || "The file as it is written, to change",
      onclick: () => setView(way) }, VIEWS[way]?.[0] || "Text")));
    showReading();
    views.letGo();
    if (view === "text") showText();
    else body.replaceChildren(...views.show({ name, kind, bytes: held.bytes, text: held.words && held.text, codeReads: !!codeHere() }));
    held.keeper.saySaved();
  }

  function setView(way, { focus = false } = {}) {
    if (way !== view) {
      editor?.destroy();
      editor = null;
      view = way;
      show();
      title.views.querySelector("[aria-pressed=true]")?.focus();
    }
    if (focus) editor?.focus();
  }

  // ------------------------------------------------------------ words

  // A page finds its files from its own folder; a module's code, from the
  // folder of the notebook that runs it.
  const paths = work.pathsFrom(() => column.runsIn().folder);

  function showText() {
    const language = languageOf(name);
    const ending = endingOf(name);
    const start = held.shown();
    const why = held.whyNot();
    const host = el("div", { class: "cell-editor" });
    program?.host.replaceChildren(host);
    body.replaceChildren(...[why && el("p", { class: "file-note" }, why, " ", downloadButton()), program?.root || host].filter(Boolean));
    editor = createEditor({
      parent: host, doc: start, language: start.length < held.text.length ? "plain" : language, label: `${name}, its text`, readOnly: held.looking,
      indent: indentOf(held.text, ending === "tsv" ? "\t" : /^(html?|css|js|json|xml|svg)$/.test(ending) ? "  " : "    "),
      hint: HINTS[ending] || "Write here. It saves as you type.",
      paths: program?.paths || (["javascript", "html", "css"].includes(language) ? paths : null),
      ...(program && { complete: program.runner.complete, onFocus: () => program.start(), keys: { run: program.run, runAndNext: program.run } }),
      onChange: (now) => { if (!byUs) { held.type(now); edited(); } },
    });
  }

  function edited() {
    program?.edited();
    if (kind.view === "words") sayHeadings();
  }

  // ------------------------------------------------------------ changed from elsewhere

  // The tree changed: this file's name, its folder, or what it holds, by code,
  // in the folder on the computer, or in another tab.
  const offWork = work.onChange(() => {
    const now = work.tree.get(id);
    if (!isLive(now)) return;   // the column goes elsewhere
    if (from?.id && isLive(work.tree.get(from.id)) && work.tree.get(from.id).name !== from.name) { from.name = work.tree.get(from.id).name; drawBar(); }
    showWhere();
    if (now.name !== name) {
      const [was, before] = [languageOf(name), kindOf(name)];
      name = now.name;
      if (isProgram(name) !== !!program) { reopen(); return; }
      // It may be part of a website by its new name, and have a page with the rest of it.
      if (languageOf(name) !== was) pageFor(work.tree, work.bytesFor, id).then((page) => { if (page && !disposed) reopen(); }, () => {});
      title.setName(name);
      document.title = `${name} · dewcode`;
      if (languageOf(name) !== was || kindOf(name).view !== before.view || kindOf(name).text !== before.text) {
        held.settle();
        view = null;
        draw();
        panel.newReference();
      }
    }
    showReading();
    held.look();
  });

  // A file it can't show or change can still be had.
  const downloadButton = (more = {}) => el("button", { type: "button", ...more, onclick: () => column.fileHandlers(id)["file-download"].run() }, icon("download"), "Download");

  // ------------------------------------------------------------ the code that reads it

  function codeHere() {
    // A .py file opened by itself is most likely a program, and not to be imported.
    if (!held.bytes.byteLength || endingOf(name) === "md" || (program && !from)) return null;
    const { folder } = column.runsIn();
    return codeToRead(name, work.tree.relativePath(id, folder), { encoding: held.words?.encoding, separator: kind.view === "table" ? separatorOf(held.text, name) : "," });
  }

  function showReading() {
    const code = codeHere();
    reading.hidden = !code;
    if (!code || reading.dataset.code === `${from?.name} ${code}`) return;
    reading.dataset.code = `${from?.name} ${code}`;
    const block = el("code", {});
    highlightInto(block, code, "python");
    const put = from?.id && el("button", { type: "button", class: "quiet small", onclick: () => column.putIn(from.id, code) }, "Put in a cell");
    const copy = el("button", { type: "button", class: "quiet small", "aria-label": "Copy this code", onclick: () => copyText(code, { code: true }) }, "Copy");
    reading.replaceChildren(el("div", { class: "file-reading-head" }, el("span", {}, from ? `To use it in ${from.name}` : "To use it in a notebook in the same folder"), el("span", {}, ...[put, copy].filter(Boolean))),
      el("pre", { tabindex: "0", role: "group", "aria-label": "Code that reads this file" }, block));
  }

  // ------------------------------------------------------------ headings, for the column

  let outline = [];
  function sayHeadings() {
    outline = kind.view === "words" ? headingsIn(held.text) : [];
    column.setHeadings(outline.map(({ level, text: heading }) => ({ level, text: heading })));
  }
  function goToHeading(i) {
    const heading = outline[i];
    if (!heading) return;
    if (editor) { goToLine(heading.line); return; }
    const place = body.querySelectorAll("h1, h2, h3")[i];
    place?.scrollIntoView({ block: "start", behavior: gliding() });
    column.mark(i);
  }
  // Line n, from 0, a little under the bar, with the cursor on it or all of it
  // selected. A line far off is only roughly measured until it is on the page,
  // so it is placed again once it is.
  function goToLine(n, select = false) {
    const { doc } = editor.state;
    const { from: start, to: end } = doc.line(Math.min(Math.max(n + 1, 1), doc.lines));
    editor.dispatch({ selection: select ? { anchor: start, head: end } : { anchor: start } });
    editor.focus();
    const place = () => { if (editor) window.scrollBy(0, editor.documentTop + editor.lineBlockAt(start).top - document.querySelector(".bar").getBoundingClientRect().bottom - 32); };
    place();
    requestAnimationFrame(() => requestAnimationFrame(place));
  }

  // An example from the Reference goes in at the cursor, if it is in the file's language.
  function insertExample({ code, lang, block }) {
    if (!TAKES[languageOf(name)]?.includes(lang)) return `That doesn't go in a .${endingOf(name)} file. Copy it instead.`;
    if (!editor) setView("text");
    insertAtCursor(editor, code, { block });
    return "Put in the file.";
  }

  // ------------------------------------------------------------ start

  const showWhere = () => { title.where.textContent = `${work.tree.pathOf(work.tree.get(id)?.parent ?? null)}/`; };
  const offFolder = onFolderChange(() => held.keeper.saySaved());
  document.title = `${name} · dewcode`;
  showWhere();
  drawBar();
  draw();
  bar.take({ onHeading: goToHeading });
  if (column.takeAsked(id) === "write") editor?.focus();

  const doings = {
    handlers: () => {
      const own = column.fileHandlers(id);
      const other = view === "text" ? kind.view : "text";
      return {
        ...own, "file-rename": { run: () => rename() }, ...(from?.handlers() || {}),
        "back-to-notebook": from ? { run: () => { location.hash = from.hash; }, word: () => `Back to ${from.name}` } : null,
        "file-as": !title.views.hidden ? { run: () => setView(other), word: () => (other === "text" ? "Show its text" : `Show as a ${other === "words" ? "page to read" : other}`) } : null,
        reference: { run: () => panel.open("reference") },
        settings: { run: () => panel.open("settings") },
        ...(panel.buttons.python && { python: { run: () => panel.open("python") } }),
        ...(program && {
          "run-file": { run: program.run, when: () => !program.runner.busy() },
          stop: { run: program.runner.stop, when: program.runner.busy },
          restart: { run: () => program.runner.restart() },
          shell: { run: () => program.runner.shell.focus() },
        }),
      };
    },
    openMenu(which) {
      if (which === "file") { fileMenu(moreButton); return true; }
      return false;
    },
    control: (which) => {
      if (which === "restart") panel.open("python");
      return ({ "back-to-notebook": backLink, "file-as": title.views.querySelector("[aria-pressed=false]"), ...panel.buttons,
      stop: program?.runner.stopButton || from?.stop, restart: (program?.runner.pane || from?.pane)?.restartButton, "run-file": program?.barButton, shell: program?.runner.shell.root.querySelector(".cm-content") })[which] || null;
    },
  };
  const unprovide = provide("page", doings);

  if (unsaved) { held.touched(); edited(); } else held.look();
  return {
    file: { id },
    openPanel: panel.open,
    openSetting: panel.openSetting,
    openReference: panel.openReference,
    goTo() {},
    // The notebook behind this page was deleted, and its Python went with it.
    notebookGone() {
      from = null;
      column.forgetFrom();
      if (!program) panel.drop("python");
      drawBar();
      reading.dataset.code = "";
      showReading();
    },
    // Gives a promise: the file is saved, and Python has been told.
    dispose() {
      if (disposed) return Promise.resolve();
      const saved = held.dispose();
      disposed = true;
      bar.dispose();
      offWork();
      offFolder();
      unprovide();
      views.letGo();
      program?.dispose();
      editor?.destroy();
      return saved;
    },
  };
}
