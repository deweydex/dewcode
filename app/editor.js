// The editor inside a cell: CodeMirror 6, set up once for every kind of cell.

import {
  EditorView, ViewPlugin, Decoration, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, placeholder,
  EditorState, Compartment, Prec, defaultKeymap, history, historyKeymap, indentWithTab,
  indentOnInput, bracketMatching, syntaxHighlighting, HighlightStyle, indentUnit, syntaxTree,
  closeBrackets, closeBracketsKeymap, autocompletion, completionKeymap, searchKeymap, highlightSelectionMatches,
  tags, highlightCode, python, sql, SQLite, javascript, html, css, markdown,
} from "../vendor/editor.js";
import { loadSettings, onSettings } from "./settings.js";
import { redrawWriting } from "./writing.js";

// Colours come from the stylesheet's .tok-* classes, so they follow the theme.
const highlight = HighlightStyle.define([
  { tag: tags.keyword, class: "tok-keyword" },
  { tag: [tags.string, tags.special(tags.string)], class: "tok-string" },
  { tag: [tags.number, tags.bool, tags.null], class: "tok-number" },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], class: "tok-comment" },
  { tag: [tags.definition(tags.variableName), tags.function(tags.definition(tags.variableName)), tags.definition(tags.className)], class: "tok-def" },
  { tag: [tags.standard(tags.variableName), tags.self], class: "tok-builtin" },
  { tag: [tags.heading], class: "tok-heading" },
  { tag: [tags.tagName], class: "tok-tag" },
  { tag: [tags.attributeName, tags.propertyName], class: "tok-attr" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strong, fontWeight: "700" },
]);

const LANGUAGES = {
  python: () => python(),
  sql: () => sql({ dialect: SQLite }),
  javascript: () => javascript(),
  html: () => html(),
  css: () => css(),
  json: () => javascript(),
  text: () => markdown(),
  plain: () => [],
};

const gutters = new Compartment();
const activeLine = new Compartment();
const marked = new Compartment();
const typing = new Compartment();
const editors = new Map();   // each editor on the page: { language, writes (it is a text cell's), sources (of names to suggest), from (its first line's number) }

// Lines of code are numbered, not lines of a note.
function gutterExtension(s, language, from = 1) { return s.lineNumbers && language !== "text" ? [lineNumbers({ formatNumber: (n) => String(n + from - 1) }), highlightActiveLineGutter()] : []; }
// A line of code is marked, not a whole paragraph.
function activeExtension(s, writes) { return s.activeLine && !writes ? highlightActiveLine() : []; }

// Where a line is folded, the rest of it begins under its first word: code keeps
// its indent, which in Python says what belongs to what, and the words of a
// comment stand clear of its #. The stylesheet does the moving (.cm-line).
const underFirstWord = ViewPlugin.define((view) => ({
  lines: firstWords(view),
  update(change) { if (change.docChanged || change.viewportChanged) this.lines = firstWords(change.view); },
}), { decorations: (plugin) => plugin.lines });

function firstWords(view) {
  const lines = [];
  for (const { from, to } of view.visibleRanges) {
    for (let at = from; at <= to;) {
      const line = view.state.doc.lineAt(at);
      const columns = line.text.match(/^ *((#+|\/\/|--) *)?/)[0].length;
      if (columns) lines.push(Decoration.line({ attributes: { style: `--under: ${columns}` } }).range(line.from));
      at = line.to + 1;
    }
  }
  return Decoration.set(lines);
}

// The help with typing the reader has chosen: a closing bracket that comes with
// the opening one, names suggested, and long lines folded.
const TAKE = completionKeymap.find(({ key }) => key === "Enter").run;
const COMPLETE = completionKeymap.find(({ key }) => key === "Ctrl-Space").run;
const afterWord = ({ state }) => state.selection.main.empty && /[\w.]$/.test(state.sliceDoc(state.doc.lineAt(state.selection.main.head).from, state.selection.main.head));
function typingExtension(s, sources, writes) {
  return [
    s.closeBrackets ? closeBrackets() : [],
    s.wrapLines || writes ? EditorView.lineWrapping : [],
    s.suggest === "off" || !sources.length ? [] : autocompletion({ override: sources, activateOnTyping: s.suggest === "typing" }),
    // Tab after a word asks for names, and takes the one that is lit. Anywhere else it indents.
    s.suggest === "tab" && sources.length ? Prec.highest(keymap.of([{ key: "Tab", run: (view) => TAKE(view) || (afterWord(view) && COMPLETE(view)) }])) : [],
  ];
}

onSettings((s) => {
  for (const [view, { language, writes, sources, from }] of editors) {
    view.dispatch({ effects: [gutters.reconfigure(gutterExtension(s, language, from)), activeLine.reconfigure(activeExtension(s, writes)), typing.reconfigure(typingExtension(s, sources, writes))] });
    if (writes) redrawWriting(view);
  }
});

// language: one of LANGUAGES. keys: { run, runAndNext, escape } handlers;
// escape gives true if it did something, and so do enter, up and down.
// complete: async (code, line, column) => [{label, type}] for Python, or null.
// paths: { choices(typed) => [{label, kind}], dropped(id) => path or null }, so
// that a string offers the files reachable from the notebook's folder, and a
// row dragged in from the column types its path.
// pictures: async (file) => its name, or null, for a text cell: a picture
// pasted or dropped in is kept on the cell and named in the words.
// words: for a text cell, what makes its Markdown look written out (writing.js),
// in place of the language.
// label: what a screen reader calls the editor. indent: what one step in is,
// where it isn't four spaces. readOnly: words to select and copy, not to change.
// matches: whether a word that is selected is marked wherever else it stands.
// from: the number of its first line, where it is a part of longer code.
// more: extensions of the page's own (sitepage.js).
export function createEditor({ parent, doc, language, keys = {}, onChange, onFocus, hint, complete, paths, pictures, words, label, indent = "    ", readOnly = false, matches = true, from = 1, more = [] }) {
  const s = loadSettings();
  // Where nothing runs (a file), these keys are left to make a new line.
  const runKeys = Prec.highest(keymap.of([
    { key: "Shift-Enter", run: () => { if (!keys.runAndNext) return false; keys.runAndNext(); return true; } },
    { key: "Mod-Enter", run: () => { if (!keys.run) return false; keys.run(); return true; } },
    // In the shell. A list of names that is open has these keys first.
    ...[["Enter", "enter"], ["ArrowUp", "up"], ["ArrowDown", "down"]].filter(([, name]) => keys[name]).map(([key, name]) => (
      { key, run: (view) => !view.dom.querySelector(".cm-tooltip-autocomplete") && keys[name]() })),
    // Tab indents, so the way out of code by keyboard is Escape, then Tab. An
    // Escape that closes a list of names or the search is only that.
    { key: "Escape", run: (view) => {
      if (keys.escape?.()) return true;
      if (!view.dom.querySelector(".cm-tooltip-autocomplete, .cm-panel")) view.setTabFocusMode(true);
      return false;
    } },
  ]));
  const extensions = [
    runKeys,
    more,
    history(),
    drawSelection(),
    indentOnInput(),
    bracketMatching(),
    ...(matches ? [highlightSelectionMatches({ wholeWords: true })] : []),
    syntaxHighlighting(highlight),
    indentUnit.of(indent),
    EditorState.readOnly.of(readOnly),
    EditorState.tabSize.of(4),
    gutters.of(gutterExtension(s, language, from)),
    activeLine.of(activeExtension(s, !!words)),
    marked.of([]),
    words || LANGUAGES[language](),
    ...(language === "text" ? [] : [underFirstWord]),
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...completionKeymap, ...(words ? [] : [indentWithTab])]),
    EditorView.contentAttributes.of({ "aria-label": label || `${language === "text" ? "Text" : language} editor`, "aria-description": "Escape, then Tab, goes on to the next button" }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) onChange?.(update.state.doc.toString());
      if (update.focusChanged && update.view.hasFocus) onFocus?.();
      if (update.docChanged || update.selectionSet || update.focusChanged) update.view.setTabFocusMode(false);  // Tab indents again
    }),
  ];
  // In a table with tabs between its cells, Tab types one.
  if (language === "plain" && indent === "\t") extensions.push(Prec.high(keymap.of([{ key: "Tab", run: (view) => { view.dispatch(view.state.replaceSelection("\t"), { scrollIntoView: true, userEvent: "input.type" }); return true; } }])));
  if (hint) extensions.push(placeholder(hint));
  const sources = [];
  if (paths) {
    sources.push((context) => {
      const node = stringAt(context.state, context.pos);
      if (!node) return null;
      const before = context.state.sliceDoc(node.from, context.pos);
      const typed = before.replace(/^[rbuf]*("""|'''|["'`])/i, "");
      if (typed === before && language !== "html") return null;
      if (/[\n"'`]/.test(typed) || (!typed && !context.explicit)) return null;
      const options = paths.choices(typed);
      if (!options.length) return null;
      const from = context.pos - (typed.length - typed.lastIndexOf("/") - 1);
      return { from, filter: false, options: options.map((o) => ({ label: o.label, type: PATH_TYPES[o.kind], detail: o.kind === "up" ? "the folder above" : undefined })) };
    });
  }
  if (complete) {
    sources.push(async (context) => {
      if (paths && stringAt(context.state, context.pos)) return null;
      const word = context.matchBefore(/[\w.]*/);
      if (!word || (word.from === word.to && !context.explicit)) return null;
      const text = context.state.doc.toString();
      const line = context.state.doc.lineAt(context.pos);
      let options = [];
      try { options = await complete(text, line.number, context.pos - line.from); } catch { return null; }
      // Python may answer late, after a wait for it to start: a list then
      // would open over whatever the reader has gone on to.
      if (!view.hasFocus) return null;
      // A name typed in full needs no list, which would take the next Enter.
      const whole = (typed) => options.some((o) => o.label === typed);
      const stem = word.text.slice(word.text.lastIndexOf(".") + 1);
      if (whole(stem) && !context.explicit) return null;
      return { from: word.to - stem.length, options: options.map((o) => ({ label: o.label, type: o.type })), validFor: (typed) => /^\w*$/.test(typed) && !whole(typed) };
    });
  }
  extensions.push(typing.of(typingExtension(s, sources, !!words)));
  if (paths) {
    extensions.push(EditorView.domEventHandlers({
      dragover(e) {
        if (!e.dataTransfer.types.includes(ROW)) return false;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        return true;
      },
      drop(e, view) {
        if (!e.dataTransfer.types.includes(ROW)) return false;
        e.preventDefault();
        const path = paths.dropped(e.dataTransfer.getData(ROW));
        if (!path) return true;
        const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }) ?? view.state.selection.main.head;
        // In Python or JavaScript a path is a string, so it comes in quotes,
        // unless it was dropped into one; in HTML and CSS it goes in bare.
        const quote = (language === "python" || language === "javascript") && !stringAt(view.state, pos) ? '"' : "";
        const text = quote + path + quote;
        view.dispatch({ changes: { from: pos, insert: text }, selection: { anchor: pos + text.length }, userEvent: "input.drop" });
        view.focus();
        return true;
      },
    }));
  }
  if (pictures) {
    const images = (list) => Array.from(list || []).filter((f) => f.type.startsWith("image/"));
    const take = async (view, files, pos) => {
      let at = pos;
      for (const file of files) {
        const name = await pictures(file);
        if (!name) continue;
        // The words in the brackets are what a screen reader says, and what
        // shows if the picture can't: they start selected, to be written over.
        const words = "Describe the picture";
        const text = `![${words}](attachment:${encodeURI(name)})`;
        const lineText = view.state.doc.lineAt(Math.min(at, view.state.doc.length)).text;
        const before = lineText.trim() && at > view.state.doc.lineAt(at).from ? "\n\n" : "";
        view.dispatch({ changes: { from: at, insert: before + text }, selection: { anchor: at + before.length + 2, head: at + before.length + 2 + words.length }, userEvent: "input.paste", scrollIntoView: true });
        at += before.length + text.length;
      }
      view.focus();
    };
    extensions.push(EditorView.domEventHandlers({
      paste(e, view) {
        const files = images(e.clipboardData?.files);
        if (!files.length) return false;
        e.preventDefault();
        const range = view.state.selection.main;
        if (!range.empty) view.dispatch({ changes: { from: range.from, to: range.to } });
        take(view, files, range.from);
        return true;
      },
      dragover(e) {
        if (!Array.from(e.dataTransfer.items || []).some((i) => i.kind === "file" && i.type.startsWith("image/"))) return false;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        return true;
      },
      drop(e, view) {
        const files = images(e.dataTransfer?.files);
        if (!files.length) return false;
        e.preventDefault();
        e.stopPropagation();
        take(view, files, view.posAtCoords({ x: e.clientX, y: e.clientY }) ?? view.state.selection.main.head);
        return true;
      },
    }));
  }
  const view = new EditorView({ parent, state: EditorState.create({ doc, extensions }) });
  editors.set(view, { language, writes: !!words, sources, from });
  const destroy = view.destroy.bind(view);
  view.destroy = () => { editors.delete(view); destroy(); };
  return view;
}

// Marks whole lines: [[first, last, the class for them, words to go beside the
// last], …], counted from 1. An empty list takes the marks off.
export function markLines(view, marks) {
  const { doc } = view.state;
  const lines = marks.flatMap(([first, last, name, beside]) => Array.from({ length: Math.min(last, doc.lines) - first + 1 }, (_, i) => Decoration.line({ class: name, attributes: beside && first + i === last ? { "data-beside": beside } : {} }).range(doc.line(first + i).from)));
  view.dispatch({ effects: marked.reconfigure(lines.length ? EditorView.decorations.of(Decoration.set(lines, true)) : []) });
}

// What a row dragged from the column carries (dropping.js): its id.
export const ROW = "application/x-dewcode-item";
const PATH_TYPES = { folder: "namespace", notebook: "text", file: "text", up: "keyword" };
// The string the position is in, in any of the cells' languages, or null.
function stringAt(state, pos) {
  for (let node = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent) {
    if (/^(String|FormatString|TemplateString|AttributeValue)$/.test(node.name)) return pos > node.from ? node : null;
  }
  return null;
}

// Code to read, not edit (the Reference's examples), coloured exactly as a
// cell would colour it, without the weight of an editor for each one.
export function highlightInto(element, code, language) {
  const support = LANGUAGES[language]?.();
  if (!support?.language) { element.textContent = code; return element; }
  const tree = support.language.parser.parse(code);
  highlightCode(code, tree, highlight, (text, classes) => {
    if (!classes) { element.append(text); return; }
    const span = document.createElement("span");
    span.className = classes;
    span.textContent = text;
    element.append(span);
  }, () => element.append("\n"));
  return element;
}

// Put text where the cursor is in an editor (or over what is selected), and go
// there. A block (a whole example) goes on lines of its own: if the cursor's
// line already has writing on it, the block starts on the line below.
export function insertAtCursor(view, text, { block = false } = {}) {
  const { state } = view;
  const range = state.selection.main;
  if (block && range.empty) {
    const line = state.doc.lineAt(range.head);
    if (line.text.trim()) {
      const insert = "\n" + text;
      view.dispatch({ changes: { from: line.to, insert }, selection: { anchor: line.to + insert.length }, scrollIntoView: true });
      view.focus();
      return;
    }
  }
  view.dispatch(state.replaceSelection(text), { scrollIntoView: true });
  view.focus();
}
