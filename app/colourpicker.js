// The colour picker in the Reference: one colour, shown as a hex code, rgb(),
// hsl() and the nearest of CSS's named colours, with whether black or white
// text reads better on it.

import { copyText, el } from "./ui.js";
import { contrast, hsl, nearestName, rgb, toHex } from "./colours.js";

// The picker. insert(form) is given "hex" or "name" when Insert is pressed;
// without it there is no Insert button (the Reference page has nowhere to insert).
export function colourPicker({ start = "#2a7f62", insert = null, insertHint = "" } = {}) {
  const swatch = el("input", { type: "color", value: start, "aria-label": "Pick a colour" });
  const typed = el("input", { type: "text", value: start, class: "colour-typed", "aria-label": "Colour as a hex code or a name", spellcheck: "false", autocomplete: "off" });
  const rows = el("dl", { class: "colour-forms" });
  const sample = el("div", { class: "colour-sample" });
  const root = el("div", { class: "colour-picker" }, el("div", { class: "colour-inputs" }, swatch, typed), sample, rows);
  let hex = start;

  function show() {
    const [r, g, b] = rgb(hex);
    const [h, s, l] = hsl(hex);
    const near = nearestName(hex);
    const onWhite = contrast(hex, "#ffffff");
    const onBlack = contrast(hex, "#000000");
    const text = onWhite >= onBlack ? "#ffffff" : "#000000";
    sample.style.background = hex;
    sample.style.color = text;
    sample.textContent = `${text === "#ffffff" ? "White" : "Black"} text reads best on it (contrast ${Math.max(onWhite, onBlack).toFixed(1)} to 1)`;
    const forms = [
      ["Hex", hex, "the hex code"],
      ["RGB", `rgb(${r}, ${g}, ${b})`, "the rgb() form"],
      ["HSL", `hsl(${h}, ${s}%, ${l}%)`, "the hsl() form"],
      [near.exact ? "Name" : "Nearest name", near.name, "the name"],
    ];
    rows.replaceChildren(...forms.flatMap(([label, value, what]) => [
      el("dt", {}, label),
      el("dd", {}, el("code", {}, value), el("button", { type: "button", class: "quiet small", "aria-label": `Copy ${what}`, onclick: () => copyText(value) }, "Copy"),
        insert && (label === "Hex" || label === "Name")
          ? el("button", { type: "button", class: "quiet small", "data-tip": insertHint, "aria-label": `Insert ${what}`, onclick: () => insert(label === "Hex" ? hex : near.name) }, "Insert")
          : null),
    ]));
  }

  swatch.addEventListener("input", () => { hex = swatch.value; typed.value = hex; typed.removeAttribute("aria-invalid"); show(); });
  typed.addEventListener("input", () => {
    const found = toHex(typed.value);
    if (!found) { typed.setAttribute("aria-invalid", "true"); return; }
    typed.removeAttribute("aria-invalid");
    hex = found;
    swatch.value = hex;
    show();
  });
  show();
  return root;
}
