// The editor inside a cell: CodeMirror 6, set up once for every kind of cell.

import {
  EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, placeholder,
  EditorState, Compartment, Prec, defaultKeymap, history, historyKeymap, indentWithTab,
  indentOnInput, bracketMatching, syntaxHighlighting, HighlightStyle, indentUnit,
  closeBrackets, closeBracketsKeymap, autocompletion, completionKeymap, searchKeymap, highlightSelectionMatches,
  tags, python, sql, SQLite, javascript, html, css, markdown,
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
  text: () => markdown(),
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

// language: one of LANGUAGES. keys: { run, runAndNext, escape } handlers.
// complete: async (code, line, column) => [{label, type}] for Python, or null.
export function createEditor({ parent, doc, language, keys = {}, onChange, onFocus, hint, complete }) {
  const s = loadSettings();
  const runKeys = Prec.highest(keymap.of([
    { key: "Shift-Enter", run: () => { keys.runAndNext?.(); return true; } },
    { key: "Mod-Enter", run: () => { keys.run?.(); return true; } },
    { key: "Escape", run: () => { if (keys.escape) { keys.escape(); return true; } return false; } },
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
    indentUnit.of("    "),
    EditorState.tabSize.of(4),
    gutters.of(gutterExtension(s)),
    activeLine.of(activeExtension(s)),
    LANGUAGES[language](),
    EditorView.lineWrapping,
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...completionKeymap, indentWithTab]),
    EditorView.contentAttributes.of({ "aria-label": `${language === "text" ? "Text" : language} editor` }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) onChange?.(update.state.doc.toString());
      if (update.focusChanged && update.view.hasFocus) onFocus?.();
    }),
  ];
  if (hint) extensions.push(placeholder(hint));
  if (complete) {
    extensions.push(autocompletion({
      override: [async (context) => {
        const word = context.matchBefore(/[\w.]*/);
        if (!word || (word.from === word.to && !context.explicit)) return null;
        const text = context.state.doc.toString();
        const line = context.state.doc.lineAt(context.pos);
        let options = [];
        try { options = await complete(text, line.number, context.pos - line.from); } catch { return null; }
        const dot = word.text.lastIndexOf(".");
        return { from: dot >= 0 ? word.from + dot + 1 : word.from, options: options.map((o) => ({ label: o.label, type: o.type })), validFor: /^\w*$/ };
      }],
    }));
  } else {
    extensions.push(autocompletion({ override: [] }));
  }
  const view = new EditorView({ parent, state: EditorState.create({ doc, extensions }) });
  editors.add(view);
  const destroy = view.destroy.bind(view);
  view.destroy = () => { editors.delete(view); destroy(); };
  return view;
}
