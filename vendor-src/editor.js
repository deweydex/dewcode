// The cell editor: CodeMirror 6 with the languages dewcode's cells use.
// app/editor.js and app/writing.js build the editor from these parts; this
// file only gathers them.
export { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter,
         drawSelection, placeholder, Decoration, ViewPlugin, WidgetType, showTooltip } from "@codemirror/view";
export { EditorState, Compartment, Prec, StateEffect, StateField } from "@codemirror/state";
export { defaultKeymap, history, historyKeymap, indentWithTab, indentMore, indentLess } from "@codemirror/commands";
export { indentOnInput, bracketMatching, syntaxHighlighting, HighlightStyle,
         indentUnit, syntaxTree, ensureSyntaxTree } from "@codemirror/language";
export { closeBrackets, closeBracketsKeymap, autocompletion,
         completionKeymap } from "@codemirror/autocomplete";
export { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
export { tags, highlightCode } from "@lezer/highlight";
export { python } from "@codemirror/lang-python";
export { sql, SQLite } from "@codemirror/lang-sql";
export { javascript } from "@codemirror/lang-javascript";
export { html } from "@codemirror/lang-html";
export { css } from "@codemirror/lang-css";
export { markdown, markdownLanguage, insertNewlineContinueMarkupCommand } from "@codemirror/lang-markdown";
