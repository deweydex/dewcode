// The lines of code that a thing on the page comes from, shown together: they
// are marked in a website's editors (sitepage.js), and the lines between them
// folded away. A fold says how many lines it holds, and a press on it opens it.
// One line on its own is left as it is: a fold would take as much room.

import { Decoration, EditorView, StateEffect, StateField, WidgetType } from "../vendor/editor.js";
import { el } from "./ui.js";
import { count } from "./words.js";

const gather = StateEffect.define();
const unfold = StateEffect.define();

class Fold extends WidgetType {
  constructor(lines) { super(); this.lines = lines; }
  eq(other) { return other.lines === this.lines; }
  toDOM(view) {
    const button = el("button", { type: "button", class: "fold", "data-tip": "Show these lines", onclick: () => view.dispatch({ effects: unfold.of(view.posAtDOM(button)) }) },
      `\u22ef ${count(this.lines, "other line")}`);
    return button;
  }
  ignoreEvent() { return true; }
}

function marksOf(doc, { mine, off, folded }, before) {
  const marks = [];
  if (folded === null) before.between(0, doc.length, (from, to, mark) => { if (mark.spec.widget) marks.push(mark.range(from, to)); });
  let start = 0;   // of the lines being folded
  for (let n = 1; n <= doc.lines + 1; n++) {
    const line = n <= doc.lines ? doc.line(n) : null;
    const own = !!line && mine.has(n);
    if (own) marks.push(Decoration.line({ class: `gathered${off.has(n) ? " off" : ""}` }).range(line.from));
    if (!folded) continue;
    if (line && !own) start ||= n;
    else if (start) {
      if (n - start > 1) marks.push(Decoration.replace({ widget: new Fold(n - start), block: true }).range(doc.line(start).from, doc.line(n - 1).to));
      start = 0;
    }
  }
  return Decoration.set(marks, true);
}

export const gathering = StateField.define({
  create: () => Decoration.none,
  update(marks, change) {
    marks = marks.map(change.changes);
    for (const effect of change.effects) {
      if (effect.is(unfold)) marks = marks.update({ filter: (from, to, { spec }) => !(spec.widget && from <= effect.value && effect.value <= to) });
      if (effect.is(gather)) marks = marksOf(change.state.doc, effect.value, marks);
    }
    return marks;
  },
  provide: (field) => EditorView.decorations.from(field),
});

// mine: the numbers of the lines, counted from 1. off: those of them that say
// nothing now, being for a screen of another width. folded: only they are
// shown; or null, for what is folded to stay as it is.
export function gatherLines(view, { mine, off = new Set(), folded = false }) {
  view.dispatch({ effects: gather.of({ mine, off, folded }) });
}
