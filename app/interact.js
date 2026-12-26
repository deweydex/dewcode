// The controls Python's interact() asks for (python/dewcode_widgets.py): a
// slider, a menu, a tick box or a text box for each of a function's
// arguments, and under them what the function last showed. Moving one calls
// the function again.

import { el, icon } from "./ui.js";
import { INTERACT } from "./formats.js";
import { keepOutput } from "./outputs.js";

// call(id, values, cell, onOutput): calls the function in Python.
// draw(container, output, cell): draws one output.
// changed(): a control has moved, or what is under them is different.
// onBusy(): busy() may have a new answer.
export function interactControls({ call, draw, changed, onBusy }) {
  const live = new Map();   // those whose function Python still has: id -> { cell, receive, disable }
  let calls = 0;

  // o: the output that asked for them. cell: the one it is under. usable: false
  // for outputs from a saved notebook, whose function is gone: they are shown,
  // but can't be used.
  function view(o, cell, usable) {
    const spec = o.data[INTERACT];
    o.widgetOutputs ||= [];
    const out = el("div", { class: "widget-output" });
    for (const x of o.widgetOutputs) draw(out, x, cell);
    const row = el("div", { class: "widget-controls" });
    const uid = `w${Math.random().toString(36).slice(2, 8)}`;
    const fields = spec.controls.map((c, i) => {
      const { node, field } = control(c, `${uid}-${i}`, moved);
      if (c.kind === "text" && spec.manual) field.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); update(); } });
      row.append(node);
      return field;
    });
    if (spec.manual) {
      // The cell has its own Run button, so this one says whose it is to a screen reader.
      const name = spec.manual_name || "Run";
      const button = el("button", { type: "button", class: "primary", "aria-label": name === "Run" ? `Run ${spec.function}` : name, onclick: () => update() }, icon("run"), name);
      row.append(el("div", { class: "control" }, button));
      fields.push(button);
    }
    const note = el("p", { class: "note widget-note", hidden: "" }, "Run the cell to use these controls.");
    const root = el("div", { class: "widget", role: "group", "aria-label": `Controls for ${spec.function}` }, row, note, out);

    let busy = false;
    let again = false;
    let fresh = false;   // the last call's output is still shown, until the new one starts

    function moved() { changed(); if (!spec.manual) update(); }
    function clearIfFresh() { if (fresh) { out.replaceChildren(); o.widgetOutputs = []; fresh = false; } }
    function receive(x) {
      clearIfFresh();
      draw(out, keepOutput(o.widgetOutputs, x), cell);
    }

    // A slider dragged quickly changes many times a second. One call runs at a
    // time; changes made meanwhile are gathered into one more call at the end.
    async function update() {
      if (!usable) return;
      if (busy) { again = true; return; }
      busy = true;
      fresh = true;
      calls++;
      onBusy();
      root.setAttribute("aria-busy", "true");
      try {
        await call(spec.id, Object.fromEntries(spec.controls.map((c) => [c.name, c.value])), cell, receive);
      } finally {
        busy = false;
        calls--;
        onBusy();
        root.removeAttribute("aria-busy");
      }
      clearIfFresh();
      changed();
      if (again) { again = false; update(); }
    }

    function disable() {
      usable = false;
      again = false;
      for (const field of fields) field.disabled = true;
      note.hidden = false;
      root.classList.add("stale");
    }

    if (usable) live.set(spec.id, { cell, receive, disable });
    else disable();
    return root;
  }

  return {
    view,
    // Whether an output came from one of these functions, and is drawn there.
    receive(o) {
      const at = o.widget != null && live.get(o.widget);
      if (at) at.receive(o);
      return !!at;
    },
    // Python no longer has the functions: it restarted, or their cell ran
    // again, was cleared or was deleted. No cell: all of them.
    forget(cell = null) {
      for (const [id, at] of live) if (!cell || at.cell === cell) { at.disable(); live.delete(id); }
    },
    busy: () => calls > 0,
  };
}

// One control, which writes its value into c as it moves.
function control(c, id, moved) {
  const label = el("label", { for: id }, c.label);
  const row = (...parts) => el("div", { class: "control" }, ...parts);
  if (c.kind === "int" || c.kind === "float") {
    const places = c.kind === "float" ? decimals(c.step) : 0;
    const field = el("input", { type: "range", id, min: c.min, max: c.max, step: c.step, value: c.value });
    const shown = el("output", { for: id }, Number(c.value).toFixed(places));
    field.addEventListener("input", () => { c.value = field.valueAsNumber; shown.textContent = c.value.toFixed(places); moved(); });
    return { field, node: row(label, field, shown) };
  }
  if (c.kind === "select") {
    const field = el("select", { id }, ...c.options.map((option, n) => el("option", { value: String(n) }, option)));
    field.value = String(c.value);
    field.addEventListener("change", () => { c.value = Number(field.value); moved(); });
    return { field, node: row(label, field) };
  }
  if (c.kind === "check") {
    const field = el("input", { type: "checkbox", id });
    field.checked = !!c.value;
    field.addEventListener("change", () => { c.value = field.checked; moved(); });
    return { field, node: el("div", { class: "control check" }, field, label) };
  }
  const field = el("input", { type: "text", id, value: c.value, placeholder: c.placeholder || "", autocomplete: "off", spellcheck: "false" });
  field.addEventListener("input", () => { c.value = field.value; moved(); });
  return { field, node: row(label, field) };
}

// How many places a slider's number is shown to: 0.05 has two.
function decimals(step) {
  const text = String(step);
  if (text.includes("e-")) return Number(text.split("e-")[1]);
  return text.split(".")[1]?.length ?? 0;
}
