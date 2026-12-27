// Writing in a text cell. What is kept is Markdown, exactly as typed; what is
// seen is the words as they will be read. The marks (**, ##, the brackets of a
// link) are out of sight, and those round the words the cursor is in come back
// so they can be changed. A table, a formula, a picture or a block of code is
// drawn by the same renderer as the finished cell (markdown.js), until the
// cursor goes into it.
//
//   ...writing({ attachments })   what the editor is given (editor.js)
//   openWriting(view, yes)        before the editor is shown, so that nothing is seen undrawn
//   redrawWriting(view)           a setting has changed
//
// It goes in four steps. blocksIn() reads the paragraphs, headings, list items
// and the rest from the parsed Markdown; draw() turns them into CodeMirror's
// decorations, which change how a piece of text looks and never the text;
// `state` keeps those up to date; and under it are what the keys and the small
// bar over a selection do.

import {
  EditorView, keymap, Decoration, WidgetType, showTooltip, Prec, StateEffect, StateField, ensureSyntaxTree, syntaxTree,
  indentMore, indentLess, markdown, markdownLanguage, insertNewlineContinueMarkupCommand,
} from "../vendor/editor.js";
import { renderMarkdown, typeset, INLINE_MATHS, MATHS_BLOCKS } from "./markdown.js";
import { loadSettings } from "./settings.js";
import { el, icon, onceReleased } from "./ui.js";

// ------------------------------------------------------------ the parser

// $x^2$ is one thing to the parser too, by the same rule as when it is drawn.
const maths = {
  defineNodes: ["Maths"],
  parseInline: [{
    name: "Maths",
    parse(cx, next, pos) {
      if (next !== 36) return -1;   // a dollar sign
      const rest = cx.slice(pos, cx.end);
      for (const form of INLINE_MATHS) {
        const m = form.exec(rest);
        if (m) return cx.addElement(cx.elt("Maths", pos, pos + m[0].length));
      }
      return -1;
    },
  }],
};

// ------------------------------------------------------------ the blocks

// The space over and under each kind of block, in the page's own ems: the
// margins .cell-prose gives them in the stylesheet, so that a cell keeps its
// height when it is opened.
const SPACE = { p: [0, 0.8], h1: [0.57, 0.76], h2: [1.08, 0.47], h3: [0.88, 0.33], h4: [1.33, 1.33], h5: [1.4, 1.4], h6: [1.6, 1.6], list: [1, 1], table: [0, 0.8], drawn: [0, 0], code: [0.88, 0.88], maths: [0, 0] };
const DRAWN = { FencedCode: "code", CodeBlock: "code", Table: "table", HTMLBlock: "drawn", HorizontalRule: "drawn" };

// Every block, in order, those in lists and quotes too: { kind, from, to, node,
// depth (how many lists it is in), list (where the outermost starts), quoted }.
// Also each list item's mark, and each quote's lines.
function blocksIn(state) {
  const { doc } = state;
  const tree = ensureSyntaxTree(state, doc.length, 100) || syntaxTree(state);
  const found = { blocks: [], items: [], quotes: [] };
  const formulas = [...doc.toString().matchAll(MATHS_BLOCKS)]
    .map((m) => ({ from: m.index, to: m.index + m[0].length }))
    .filter((f) => tree.resolveInner(f.from, 1).name !== "CodeText");
  let next = 0;

  // A formula on lines of its own: Markdown would see a paragraph, or a list
  // where a line of it starts with a minus.
  function formulasBefore(pos) {
    for (; next < formulas.length && formulas[next].from < pos; next++) found.blocks.push({ kind: "maths", ...formulas[next], depth: 0 });
  }
  const inFormula = (node) => formulas.some((f) => f.from <= node.from && f.to >= node.from);

  function walk(parent, place) {
    for (let node = parent.firstChild; node; node = node.nextSibling) {
      const { name, from, to } = node;
      formulasBefore(from + 1);
      const heading = /^(?:ATX|Setext)Heading(\d)$/.exec(name);
      if (name === "BulletList" || name === "OrderedList") {
        const list = place.list ?? from;
        let number = null;   // counted on from the first, as they are when read
        for (let item = node.firstChild; item; item = item.nextSibling) {
          if (item.name !== "ListItem" || inFormula(item)) continue;
          const mark = item.firstChild;
          number = number === null ? Number.parseInt(doc.sliceString(mark.from, mark.to), 10) : number + 1;
          found.items.push({ mark: { from: mark.from, to: mark.to }, depth: place.depth + 1, number: name === "OrderedList" ? number : null });
          if (!mark.nextSibling) found.blocks.push({ kind: "p", from: mark.to, to: mark.to, depth: place.depth + 1, list });
          walk(item, { depth: place.depth + 1, list, quoted: place.quoted });
        }
      } else if (name === "Blockquote") {
        found.quotes.push({ from, to });
        walk(node, { ...place, quoted: true });
      } else if (inFormula(node) || name === "ListMark" || name === "QuoteMark") {
        continue;
      } else if (heading || name === "Paragraph" || name === "Task") {
        const cut = formulas[next]?.from < to ? formulas[next].from - 1 : to;   // the words before a formula
        found.blocks.push({ kind: heading ? `h${heading[1]}` : "p", from, to: cut, node, ...place });
      } else {
        // One in a list or a quote isn't on lines of its own, and stays as typed.
        found.blocks.push({ kind: DRAWN[name] || "source", from, to, ...place });
      }
    }
  }
  walk(tree.topNode, { depth: 0 });
  formulasBefore(Infinity);
  return found;
}

// ------------------------------------------------------------ what is drawn

class Drawn extends WidgetType {
  constructor(source, attachments, block) { super(); Object.assign(this, { source, attachments, block }); }
  eq(other) { return other.source === this.source && other.attachments === this.attachments; }
  toDOM(view) {
    const root = el(this.block ? "div" : "span", { class: this.block ? "drawn block" : "drawn" });
    const words = renderMarkdown(this.source, this.attachments);
    if (this.block) root.append(words); else root.append(...words.querySelector("p").childNodes);
    typeset(root).then(() => view.requestMeasure());
    for (const picture of root.querySelectorAll("img")) picture.addEventListener("load", () => view.requestMeasure());
    // Pressed, it opens: the cursor goes in at its start.
    root.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      view.dispatch({ selection: { anchor: view.posAtDOM(root) }, effects: changed.of({ focused: true }) });
      view.focus();
    });
    return root;
  }
}

class ItemMark extends WidgetType {
  constructor(text) { super(); this.text = text; }
  eq(other) { return other.text === this.text; }
  toDOM() { return el("span", { class: "item-mark" }, this.text); }
}
const BULLETS = ["\u2022", "\u25e6", "\u25aa"];

const hidden = Decoration.replace({});
const shownMark = Decoration.mark({ class: "mark-shown" });
// HTML the parser gives as separate tags, for which the words between are
// drawn as that element: <dfn> in a tutorial, and a few others.
const TAGS = /^(?:dfn|b|i|em|strong|u|s|sub|sup|kbd|mark|small|code)$/;
const ELEMENT = { InlineCode: "code", Strikethrough: "del", StrongEmphasis: "strong", Emphasis: "em" };

// The decorations for the text as it is, and the ranges the cursor steps over.
// open(from, to): whether that piece is to show its Markdown.
function draw(state, open, attachments) {
  const { doc } = state;
  const { blocks, items, quotes } = blocksIn(state);
  const marks = [];
  const steps = [];
  const add = (decoration, from, to) => { if (to > from) marks.push(decoration.range(from, to)); };
  const line = (at, attributes) => marks.push(Decoration.line({ attributes }).range(at));
  const eachLine = (from, to, act) => { for (let l = doc.lineAt(from); ; l = doc.line(l.number + 1)) { act(l); if (l.to >= to || l.number === doc.lines) return; } };
  const always = open(-1, -1);

  // A mark: seen while its words are open, otherwise not there.
  const mark = (from, to, isOpen) => add(isOpen ? shownMark : hidden, from, to);

  function inline(top) {
    const tags = [];
    top.cursor().iterate((node) => {
      const { name, from, to } = node;
      if (name === "Maths" || name === "Image") {
        if (!open(from, to)) add(Decoration.replace({ widget: new Drawn(doc.sliceString(from, to), attachments(), false) }), from, to);
        return false;
      }
      if (name === "Link") {
        const url = node.node.getChild("URL");
        if (!url) return;                                  // words in brackets, and no more
        const [first, second] = node.node.getChildren("LinkMark");
        const isOpen = open(from, to);
        add(Decoration.mark({ class: "link" }), first.to, second.from);
        mark(first.from, first.to, isOpen);
        mark(second.from, to, isOpen);
        return;
      }
      if (name === "URL" && node.node.parent.name !== "Link") add(Decoration.mark({ class: "link" }), from, to);
      if (name === "Escape") mark(from, from + 1, open(from, to));
      if (ELEMENT[name]) {
        const isOpen = open(from, to);
        const { firstChild, lastChild } = node.node;
        add(Decoration.mark({ tagName: ELEMENT[name] }), firstChild.to, lastChild.from);
        mark(firstChild.from, firstChild.to, isOpen);
        mark(lastChild.from, lastChild.to, isOpen);
      }
      if (name === "HTMLTag") {
        const [, end, tag] = /^<(\/?)(\w+)/.exec(doc.sliceString(from, to)) || [];
        if (!TAGS.test(tag)) return;
        if (!end) { tags.push({ tag, from, to }); return; }
        const start = tags.findLastIndex((t) => t.tag === tag);
        if (start < 0) return;
        const [first] = tags.splice(start);
        const isOpen = open(first.from, to);
        add(Decoration.mark({ tagName: tag }), first.to, from);
        mark(first.from, first.to, isOpen);
        mark(from, to, isOpen);
      }
    });
  }

  for (const { from, to } of quotes) {
    eachLine(from, to, (l) => {
      line(l.from, { class: "quoted" });
      const typed = /^[ >]*>[ ]?/.exec(l.text)?.[0].length;
      if (!typed || always) return;
      add(hidden, l.from, l.from + typed);
      steps.push(hidden.range(l.from, l.from + typed));
    });
  }

  for (const { mark: at, depth, number } of items) {
    const l = doc.lineAt(at.from);
    line(l.from, { class: "item" });
    if (always) continue;
    const before = doc.sliceString(l.from, at.from);
    const from = before.trim() ? at.from : l.from;         // not over a quote's mark, or an item's in the same line
    const to = Math.min(at.to + 1, l.to);
    const text = number === null ? BULLETS[Math.min(depth, 3) - 1] : `${number}.`;
    add(Decoration.replace({ widget: new ItemMark(text) }), from, to);
    steps.push(hidden.range(from, to));
  }

  blocks.forEach((block, i) => {
    const { kind, from, to, node, depth } = block;
    const first = doc.lineAt(from);
    const last = doc.lineAt(to);
    const drawn = SPACE[kind] && !node && kind !== "p";
    if (drawn && !depth && !block.quoted && !open(first.from, last.to)) {
      marks.push(Decoration.replace({ widget: new Drawn(doc.sliceString(first.from, last.to), attachments(), true), block: true }).range(first.from, last.to));
    } else {
      eachLine(from, to, (l) => {
        line(l.from, { class: drawn || kind === "source" ? "source" : kind, ...(depth && { style: `--depth: ${depth}` }) });
        // The spaces that keep a second line in its item.
        const spaces = node && depth && l !== first && l.number !== first.number ? /^ */.exec(l.text)[0].length : 0;
        if (!always) add(hidden, l.from, l.from + spaces);
      });
      if (node && kind[0] === "h") {
        for (const at of node.getChildren("HeaderMark")) mark(at.from, Math.min(at.from === from ? at.to + 1 : at.to, to), open(first.from, last.to));
      }
      if (node) inline(node);
    }

    // The space between this block and the last. Where there is an empty line,
    // that is the space, and the cursor goes over it: Backspace at the start of
    // a paragraph joins it to the one before.
    const above = blocks[i - 1];
    if (!above) return;
    const end = doc.lineAt(above.to);
    const empty = first.number - end.number - 1;
    const together = above.list !== undefined && above.list === block.list;
    const edge = (b, side) => SPACE[b.list !== undefined ? "list" : b.kind]?.[side] ?? 0.8;
    const space = together ? (empty ? 0.8 : 0) : Math.max(edge(above, 1), edge(block, 0));
    if (empty <= 0) { if (space && empty === 0) line(first.from, { class: "spaced", style: `--space: ${space}rem` }); return; }
    const gaps = empty > 2 ? [end.number + 1, first.number - 1] : [end.number + 1];
    for (const n of gaps) {
      const gap = doc.line(n);
      if (gap.length) continue;
      line(gap.from, { class: "gap", style: `--space: ${space}rem` });
      steps.push(hidden.range(gap.from - 1, gap.to + 1));
    }
  });
  return { marks: Decoration.set(marks, true), steps: Decoration.set(steps, true) };
}

// ------------------------------------------------------------ kept up to date

// drawing: the cell has been opened, so there is something to draw for.
// focused: the keyboard is in the editor or its bar. held: the mouse button is
// down; marks that came and went would move the words from under it.
const changed = StateEffect.define();
const CLOSED = { drawing: false, focused: false, held: false, marks: Decoration.none, steps: Decoration.none, bar: null };

const stateFor = (attachments) => StateField.define({
  create: () => CLOSED,
  update(was, tr) {
    const now = { ...was };
    for (const effect of tr.effects) if (effect.is(changed)) Object.assign(now, effect.value);
    if (!now.drawing) return now;
    const words = tr.docChanged || syntaxTree(tr.startState) !== syntaxTree(tr.state);
    if (words || !now.held && (tr.selection || tr.effects.length)) {
      const { ranges } = tr.state.selection;
      const always = loadSettings().marks === "always";
      const open = (from, to) => always || (now.focused && ranges.some((r) => r.from >= from && r.to <= to));
      Object.assign(now, draw(tr.state, open, attachments));
    }
    const { main } = tr.state.selection;
    now.bar = now.focused && !now.held && !main.empty ? (was.bar?.pos === main.from ? was.bar : { pos: main.from, above: true, create: formattingBar }) : null;
    return now;
  },
  provide: (field) => [
    EditorView.decorations.from(field, (now) => now.marks),
    EditorView.atomicRanges.of((view) => view.state.field(field).steps),
    showTooltip.from(field, (now) => now.bar),
  ],
});

export const openWriting = (view, focused) => view.dispatch({ effects: changed.of({ drawing: true, focused }) });
export const redrawWriting = (view) => view.dispatch({ effects: changed.of({}) });

// CodeMirror may be in the middle of a change when the keyboard comes or goes.
const setFocused = (view, focused) => queueMicrotask(() => { if (view.dom.isConnected) view.dispatch({ effects: changed.of({ focused }) }); });
const left = (view) => onceReleased(() => { if (!view.dom.contains(document.activeElement)) setFocused(view, false); });

const events = EditorView.domEventHandlers({
  focus: (e, view) => { setFocused(view, true); },
  blur: (e, view) => { if (!view.dom.contains(e.relatedTarget)) left(view); },
  mousedown(e, view) {
    if (e.button !== 0) return;
    view.dispatch({ effects: changed.of({ held: true, focused: true }) });
    document.addEventListener("mouseup", () => { if (view.dom.isConnected) view.dispatch({ effects: changed.of({ held: false }) }); }, { once: true });
  },
  // Copied words keep their look in Word or an email, and are Markdown in
  // another cell.
  copy(e, view) {
    const { from, to, empty } = view.state.selection.main;
    if (empty) return false;
    const words = view.state.sliceDoc(from, to);
    e.clipboardData.setData("text/plain", words);
    e.clipboardData.setData("text/html", el("div", {}, renderMarkdown(words)).innerHTML);
    e.preventDefault();
    return true;
  },
});

// ------------------------------------------------------------ the keys

const around = (state, from, to, name) => {
  for (let node = syntaxTree(state).resolveInner(from, 1); node; node = node.parent) if (node.name === name && node.to >= to) return node;
  return null;
};
// The list item a line belongs to, whatever part of the line the cursor is in.
const itemOf = (state, line) => around(state, line.from + /^[ >]*/.exec(line.text)[0].length, line.from, "ListItem");

const goOn = insertNewlineContinueMarkupCommand({ nonTightLists: false });

// Enter starts a new paragraph, which in Markdown takes an empty line: one
// line break alone would be drawn as a space. In a list it starts the next
// item, or from an empty item leaves the list. In a table or in code, it is
// only a new line.
function enter(view) {
  const { state } = view;
  const { from, to } = state.selection.main;
  const line = state.doc.lineAt(from);
  const insert = (text, at = from) => { view.dispatch({ changes: { from: at, to, insert: text }, selection: { anchor: at + text.length }, scrollIntoView: true, userEvent: "input" }); return true; };
  if (itemOf(state, line) && !/^\s*$/.test(line.text)) {
    if (!/^\s*(?:[-*+]|\d+[.)])\s*$/.test(line.text)) return goOn(view);
    return /^\s/.test(line.text) ? indentLess(view) : insert("\n", line.from);
  }
  const block = blocksIn(state).blocks.find((b) => b.from <= from && b.to >= from);
  if (block && !block.node) return false;
  if (block?.quoted) return goOn(view);
  return insert(line.text.trim() ? "\n\n" : "\n");
}

// Tab puts an item inside the one above it, and Shift+Tab takes it out.
// Anywhere else it goes on to the next button, as on any page: spaces at the
// start of a paragraph would make it code.
const tab = (by) => (view) => {
  const { state } = view;
  const item = itemOf(state, state.doc.lineAt(state.selection.main.from));
  if (!item) return false;
  if (by > 0 && item.prevSibling?.name !== "ListItem") return true;
  (by > 0 ? indentMore : indentLess)(view);
  numbered(view);
  return true;
};

// An item that has moved in or out takes its number from the list it is now in.
function numbered(view) {
  const { state } = view;
  ensureSyntaxTree(state, state.doc.length, 100);
  const item = itemOf(state, state.doc.lineAt(state.selection.main.from));
  if (item?.parent.name !== "OrderedList") return;
  const numberOf = (one) => Number.parseInt(state.sliceDoc(one.firstChild.from, one.firstChild.to), 10);
  const before = item.prevSibling?.name === "ListItem" ? numberOf(item.prevSibling) : 0;
  const { from, to } = item.firstChild;
  if (numberOf(item) !== before + 1) view.dispatch({ changes: { from, to: to - 1, insert: String(before + 1) }, userEvent: "input" });
}

// ------------------------------------------------------------ formatting

const LINE_START = /^\s*(?:(#{1,6}|[-*+]|\d+[.)])\s+)?/;

// The marks round the selected words, or round the word the cursor is in; or
// taken off, if they are there.
function wrap(view, name, mark) {
  const { state } = view;
  let { from, to, empty } = state.selection.main;
  if (empty) ({ from, to } = state.wordAt(from) || { from, to });
  if (from === to) { view.dispatch({ changes: { from, insert: mark + mark }, selection: { anchor: from + mark.length } }); return true; }
  const changes = [];
  const whole = around(state, from, to, name);
  if (whole) {
    for (const { from: a, to: b } of [whole.firstChild, whole.lastChild]) changes.push({ from: a, to: b });
  } else {
    // Each line of its own, since marks don't reach from one paragraph to the next.
    for (let n = state.doc.lineAt(from).number; n <= state.doc.lineAt(to).number; n++) {
      const line = state.doc.line(n);
      const start = Math.max(from, line.from + LINE_START.exec(line.text)[0].length);
      const words = state.sliceDoc(start, Math.max(start, Math.min(to, line.to)));
      if (!words.trim()) continue;
      const a = start + words.length - words.trimStart().length;
      changes.push({ from: a, insert: mark }, { from: a + words.trim().length, insert: mark });
    }
    syntaxTree(state).iterate({ from, to, enter: ({ name: inside, node }) => {
      if (inside === name && node.from >= from && node.to <= to) for (const m of [node.firstChild, node.lastChild]) changes.push({ from: m.from, to: m.to });
    } });
  }
  const set = state.changes(changes);
  view.dispatch({ changes: set, selection: { anchor: set.mapPos(from, 1), head: set.mapPos(to, -1) }, userEvent: "input" });
  return true;
}

const linesOf = ({ doc, selection: { main } }) => {
  const lines = [];
  for (let n = doc.lineAt(main.from).number; n <= doc.lineAt(main.to).number; n++) if (doc.line(n).text.trim()) lines.push(doc.line(n));
  return lines;
};
const startsWith = (kind) => (line) => kind.test(LINE_START.exec(line.text)[1] || "");

function heading(view, marks) {
  const lines = linesOf(view.state);
  const off = lines.every(startsWith(new RegExp(`^${marks}$`)));
  view.dispatch({ changes: lines.map((l) => ({ from: l.from, to: l.from + LINE_START.exec(l.text)[0].length, insert: off ? "" : `${marks} ` })), userEvent: "input" });
}

const BULLETED = /^[-*+]$/;
const NUMBERED = /^\d/;
// Paragraphs are made items one under another, and items paragraphs again,
// with an empty line between them and whatever is beside them.
function list(view, kind) {
  const { state } = view;
  const { doc } = state;
  const lines = linesOf(state);
  if (!lines.length) return;
  const off = lines.every(startsWith(kind));
  const from = lines[0].from;
  const to = lines.at(-1).to;
  const words = lines.map((l, i) => (off ? "" : kind === NUMBERED ? `${i + 1}. ` : "- ") + l.text.slice(LINE_START.exec(l.text)[0].length)).join(off ? "\n\n" : "\n");
  const beside = (n) => n >= 1 && n <= doc.lines && doc.line(n).text.trim() && (off || !startsWith(kind)(doc.line(n)));
  const before = beside(lines[0].number - 1) ? "\n" : "";
  const after = beside(lines.at(-1).number + 1) ? "\n" : "";
  view.dispatch({ changes: { from, to, insert: before + words + after }, selection: { anchor: from + before.length, head: from + before.length + words.length }, userEvent: "input" });
}

function link(view) {
  const { state } = view;
  const { from, to } = state.selection.main;
  const there = around(state, from, to, "Link");
  if (there?.getChild("URL")) {
    const [first, second] = there.getChildren("LinkMark");
    view.dispatch({ changes: [{ from: first.from, to: first.to }, { from: second.from, to: there.to }], userEvent: "input" });
    return;
  }
  // The address is selected, to be written or pasted over.
  const at = to + 3;
  view.dispatch({ changes: [{ from, insert: "[" }, { from: to, insert: "](https://)" }], selection: { anchor: at, head: at + 8 }, userEvent: "input" });
}

// [what it is called, what is on the button, what it does, whether it is on, its key]
const FORMATS = [
  ["Bold", el("b", {}, "B"), (view) => wrap(view, "StrongEmphasis", "**"), "StrongEmphasis", "Ctrl+B"],
  ["Italic", el("i", {}, "I"), (view) => wrap(view, "Emphasis", "*"), "Emphasis", "Ctrl+I"],
  ["Code", el("code", {}, "code"), (view) => wrap(view, "InlineCode", "`"), "InlineCode"],
  ["Heading", el("span", { class: "large" }, "H"), (view) => heading(view, "##"), startsWith(/^##$/)],
  ["Smaller heading", "H", (view) => heading(view, "###"), startsWith(/^###$/)],
  ["List", icon("list"), (view) => list(view, BULLETED), startsWith(BULLETED)],
  ["Numbered list", icon("numbers"), (view) => list(view, NUMBERED), startsWith(NUMBERED)],
  ["Link", icon("link"), link, "Link"],
];

function formattingBar(view) {
  const buttons = FORMATS.map(([name, face, act, , key]) => el("button", { type: "button", "aria-label": name, "data-tip": name, "data-key": key,
    onclick: () => { act(view); view.focus(); } }, typeof face === "string" ? face : face.cloneNode(true)));
  const dom = el("div", { class: "formatting", role: "toolbar", "aria-label": "Formatting",
    onmousedown: (e) => e.preventDefault(),              // the words stay selected
    onkeydown: (e) => { if (e.key === "Escape") { e.stopPropagation(); view.focus(); } },
    onfocusout: (e) => { if (e.relatedTarget && !view.dom.contains(e.relatedTarget)) left(view); } }, buttons);
  const show = ({ state }) => {
    const { from, to } = state.selection.main;
    const lines = linesOf(state);
    FORMATS.forEach(([, , , on], i) => buttons[i].setAttribute("aria-pressed", String(typeof on === "string" ? !!around(state, from, to, on) : lines.length > 0 && lines.every(on))));
  };
  show(view);
  return { dom, update: show };
}

// attachments(): the pictures kept on the cell, as they now are.
export function writing({ attachments }) {
  return [
    markdown({ base: markdownLanguage, extensions: maths, addKeymap: false }),
    stateFor(attachments),
    events,
    EditorView.editorAttributes.of({ class: "writing" }),
    EditorView.contentAttributes.of({ spellcheck: "true" }),
    Prec.high(keymap.of([
      { key: "Enter", run: enter },
      { key: "Tab", run: tab(1), shift: tab(-1) },
      { key: "Mod-b", run: (view) => wrap(view, "StrongEmphasis", "**") },
      { key: "Mod-i", run: (view) => wrap(view, "Emphasis", "*") },
    ])),
  ];
}
