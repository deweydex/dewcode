// The sliders for the numbers and colours in a website's code (sitepage.js). Each
// is underlined, and a colour has a small square of itself before it. A press on
// one, or Alt+Enter with the cursor in it, opens a slider under it, which
// changes what is written there: the code stays the one place a size is kept.
//
//   const { extension, open, close } = sliders({ language, measure });
//
// language: "css" or "html", whose <style> and style="" have them too.
// measure(what): a slider is open for { selector, property }, or for nothing, {}.

import { Decoration, EditorView, StateEffect, StateField, ViewPlugin, WidgetType, keymap, showTooltip } from "../vendor/editor.js";
import { colourLike, hexOf, knobs, numberLike, rangeOf } from "./pagecode.js";
import { nearestName } from "./colours.js";
import { el } from "./ui.js";

// Past this many letters, reading the file again at each of them would be felt.
const MOST = 200_000;

class Square extends WidgetType {
  constructor(colour) { super(); this.colour = colour; }
  eq(other) { return other.colour === this.colour; }
  toDOM() { return el("span", { class: "knob-colour", style: `background: ${this.colour}`, "aria-hidden": "true" }); }
  ignoreEvent() { return false; }
}

export function sliders({ language, measure }) {
  const found = (state, from, to) => (state.doc.length > MOST || state.readOnly ? [] : knobs(language, state.doc.toString(), from, to));

  // ---------------------------------------------------------------- the one that is open

  const turn = StateEffect.define();
  const opened = StateField.define({
    create: () => null,
    update(now, change) {
      for (const effect of change.effects) if (effect.is(turn)) return effect.value;
      return now && change.docChanged ? { ...now, from: change.changes.mapPos(now.from, -1), to: change.changes.mapPos(now.to, 1) } : now;
    },
    provide: (field) => showTooltip.from(field, (now) => (now ? { pos: now.from, above: false, create: now.create } : null)),
  });

  function close(view, focus = false) {
    if (!view.state.field(opened)) return;
    view.dispatch({ effects: turn.of(null) });
    measure({});
    if (focus) view.focus();
  }

  // Opens the slider for what is at a place in the text, and says whether there
  // was one. near: the nearest on the line will do.
  function open(view, at, { focus = false, near = false } = {}) {
    const line = view.state.doc.lineAt(at);
    const apart = ({ from, to }) => Math.max(from - at, at - to, 0);
    const [knob] = found(view.state, line.from, line.to).filter((one) => one.from >= line.from && one.to <= line.to && (near || !apart(one))).sort((a, b) => apart(a) - apart(b));
    if (!knob) return false;
    const was = view.state.sliceDoc(knob.from, knob.to);
    const put = (words) => {
      const { from, to } = view.state.field(opened);
      // With no userEvent, so that a whole drag is undone in one step.
      if (view.state.sliceDoc(from, to) !== words) view.dispatch({ changes: { from, to, insert: words } });
    };
    const shut = () => close(view, true);
    const box = el("div", { class: `knob-box ${knob.kind}`, role: "dialog", "aria-label": `Change ${knob.property}`,
      onkeydown: (e) => { if (e.key !== "Escape") return; e.stopPropagation(); shut(); } },
      el("p", { class: "knob-title" }, el("code", {}, knob.property), knob.of ? el("span", {}, " of ", el("code", {}, knob.of)) : null,
        el("button", { type: "button", class: "link-button", onclick: shut }, "Close")),
      ...(knob.kind === "number" ? number(knob, was, put) : colour(knob, was, put)));
    view.dispatch({ effects: turn.of({ from: knob.from, to: knob.to, create: () => ({ dom: box }) }) });
    measure(knob.of ? { selector: knob.of, property: knob.property } : {});
    if (focus) requestAnimationFrame(() => box.querySelector("input")?.focus());
    return true;
  }

  // ---------------------------------------------------------------- what is in it

  function number(knob, was, put) {
    const [least, most, step] = rangeOf(knob);
    const said = el("output", {}, was);
    const slider = el("input", { type: "range", min: least, max: most, step, "aria-label": knob.property, oninput: () => {
      const words = numberLike(knob, Number(slider.value), step);
      said.textContent = words;
      put(words);
    } });
    slider.value = knob.value;
    return [el("div", { class: "knob-line" }, slider, said)];
  }

  // Red, green and blue, each with its two figures of the hex code.
  function colour(knob, was, put) {
    let { rgb } = knob.colour;
    const chip = el("i", {});
    const names = ["red", "green", "blue"];
    const figures = names.map((name) => el("span", { class: name }));
    const about = el("p", { class: "knob-about" });
    const lines = names.map((name, i) => {
      const said = el("output", { class: name });
      const slider = el("input", { type: "range", min: 0, max: 255, "aria-label": `${name[0].toUpperCase()}${name.slice(1)}`, oninput: () => {
        rgb = rgb.map((one, j) => (j === i ? Number(slider.value) : one));
        show();
        put(colourLike(was, { ...knob.colour, rgb }));
      } });
      slider.value = rgb[i];
      return { said, slider, line: el("div", { class: "knob-line" }, el("span", { class: name }, `${name[0].toUpperCase()}${name.slice(1)}`), slider, said) };
    });
    function show() {
      const hex = hexOf(rgb);
      chip.style.background = hex;
      figures.forEach((figure, i) => { figure.textContent = hex.slice(1 + i * 2, 3 + i * 2); });
      lines.forEach(({ said, slider }, i) => {
        const at = (much) => hexOf(rgb.map((one, j) => (j === i ? much : one)));
        slider.style.setProperty("--track", `linear-gradient(90deg, ${at(0)}, ${at(255)})`);
        said.textContent = rgb[i];
      });
      const near = nearestName(hex);
      about.textContent = near.exact ? `CSS calls this colour ${near.name}.` : `The nearest colour with a name is ${near.name}.`;
    }
    show();
    return [el("p", { class: "knob-code" }, chip, "#", ...figures), ...lines.map(({ line }) => line), about];
  }

  // ---------------------------------------------------------------- the marks

  const marks = ViewPlugin.define((view) => {
    const plugin = { marks: null, look(now) {
      const at = now.state.field(opened)?.from;
      const out = [];
      for (const { from, to } of now.visibleRanges) for (const knob of found(now.state, from, to)) {
        if (knob.from < from || knob.to > to) continue;
        if (knob.kind === "colour") out.push(Decoration.widget({ widget: new Square(hexOf(knob.colour.rgb)), side: 1 }).range(knob.from));
        out.push(Decoration.mark({ class: `knob${knob.from === at ? " open" : ""}` }).range(knob.from, knob.to));
      }
      this.marks = Decoration.set(out, true);
    }, update(change) { if (change.docChanged || change.viewportChanged || change.startState.field(opened) !== change.state.field(opened)) this.look(change.view); } };
    plugin.look(view);
    return plugin;
  }, { decorations: (plugin) => plugin.marks });

  return {
    open, close,
    extension: [opened, marks,
      keymap.of([
        { key: "Alt-Enter", run: (view) => open(view, view.state.selection.main.head, { focus: true, near: true }) },
        // The slider first; a second Escape leaves the code, as it always does.
        { key: "Escape", run: (view) => { if (!view.state.field(opened)) return false; close(view); return true; } },
      ]),
      EditorView.domEventHandlers({
        click(e, view) {
          const mark = e.target.closest?.(".knob, .knob-colour");
          if (!mark) close(view);
          else if (view.state.selection.main.empty) open(view, view.posAtDOM(mark.matches(".knob") ? mark : mark.nextSibling ?? mark));
        },
      })],
  };
}
