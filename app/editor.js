// The editor inside a cell: CodeMirror 6, set up once for every kind of cell.

import {
  EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, placeholder, Decoration, ViewPlugin,
  EditorState, Compartment, Prec, defaultKeymap, history, historyKeymap, indentWithTab,
  indentOnInput, bracketMatching, syntaxHighlighting, HighlightStyle, indentUnit, syntaxTree,
  closeBrackets, closeBracketsKeymap, autocompletion, completionKeymap, searchKeymap, highlightSelectionMatches,
  tags, highlightCode, python, sql, SQLite, javascript, html, css, markdown,
} from "../vendor/editor.js";
import { loadSettings, onSettings } from "./settings.js";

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
const editors = new Set();

function gutterExtension(s) { return s.lineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : []; }
function activeExtension(s) { return s.activeLine ? highlightActiveLine() : []; }

onSettings((s) => {
  for (const view of editors) {
    view.dispatch({ effects: [gutters.reconfigure(gutterExtension(s)), activeLine.reconfigure(activeExtension(s))] });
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
// sections: a pattern for the lines that start a part of the file (File view's
// # %% lines), which are drawn with a rule over them. label: what a screen
// reader calls the editor. indent: what one step in is, where it isn't four
// spaces. readOnly: words to select and copy, not to change.
export function createEditor({ parent, doc, language, keys = {}, onChange, onFocus, hint, complete, paths, pictures, sections, label, indent = "    ", readOnly = false }) {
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
    history(),
    drawSelection(),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    highlightSelectionMatches(),
    syntaxHighlighting(highlight),
    indentUnit.of(indent),
    EditorState.readOnly.of(readOnly),
    EditorState.tabSize.of(4),
    gutters.of(gutterExtension(s)),
    activeLine.of(activeExtension(s)),
    LANGUAGES[language](),
    EditorView.lineWrapping,
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...completionKeymap, indentWithTab]),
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
  if (sections) extensions.push(sectionLines(sections));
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
  extensions.push(autocompletion({ override: sources }));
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
  editors.add(view);
  const destroy = view.destroy.bind(view);
  view.destroy = () => { editors.delete(view); destroy(); };
  return view;
}

function sectionLines(pattern) {
  const mark = Decoration.line({ class: "cm-section" });
  const draw = (view) => {
    const found = [];
    for (const { from, to } of view.visibleRanges) {
      for (let at = from; at <= to;) {
        const line = view.state.doc.lineAt(at);
        if (pattern.test(line.text)) found.push(mark.range(line.from));
        at = line.to + 1;
      }
    }
    return Decoration.set(found);
  };
  return ViewPlugin.fromClass(class {
    constructor(view) { this.decorations = draw(view); }
    update(u) { if (u.docChanged || u.viewportChanged) this.decorations = draw(u.view); }
  }, { decorations: (plugin) => plugin.decorations });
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
