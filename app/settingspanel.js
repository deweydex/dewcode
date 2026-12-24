// Every setting, as the panel shows them. app/settings.js keeps them and puts
// them on the page; app/find.js finds each by the name it has here.

import { ACCENTS, loadSettings, updateSettings, resetSettings } from "./settings.js";
import { el } from "./ui.js";

// rerender: draws the panel again, for a control that shows which choice is on.
export function settingsPanel(rerender) {
  const s = loadSettings();
  const wrap = el("div", {}, el("h2", { class: "visually-hidden" }, "Settings"));
  const segmented = (key, options, label) => {
    const group = el("div", { class: "segmented", role: "group", "aria-label": label });
    for (const [value, text] of options) {
      group.append(el("button", { type: "button", "aria-pressed": String(s[key] === value), onclick: () => { updateSettings({ [key]: value }); rerender(); } }, text));
    }
    return el("div", { class: "setting" }, el("span", {}, label), group);
  };
  const range = (key, min, max, step, label, unit) => {
    const input = el("input", { type: "range", min, max, step, value: s[key], "aria-label": label });
    const out = el("output", {}, `${s[key]}${unit}`);
    input.addEventListener("input", () => { out.textContent = `${input.value}${unit}`; updateSettings({ [key]: Number(input.value) }); });
    return el("div", { class: "setting" }, el("span", {}, label, " ", out), input);
  };
  const toggle = (key, label) => {
    const input = el("input", { type: "checkbox", "aria-label": label });
    input.checked = !!s[key];
    input.addEventListener("change", () => updateSettings({ [key]: input.checked }));
    return el("label", { class: "setting" }, el("span", {}, label), input);
  };
  const select = (key, options, label) => {
    const sel = el("select", { "aria-label": label });
    for (const [value, text] of options) sel.append(el("option", { value, ...(s[key] === value ? { selected: "" } : {}) }, text));
    sel.addEventListener("change", () => updateSettings({ [key]: typeof s[key] === "number" ? Number(sel.value) : sel.value }));
    return el("div", { class: "setting" }, el("span", {}, label), sel);
  };
  const text = (key, label) => {
    const input = el("input", { type: "text", value: s[key] || "", "aria-label": label, autocomplete: "name", spellcheck: "false" });
    input.addEventListener("change", () => updateSettings({ [key]: input.value.trim() }));
    return el("label", { class: "setting setting-text" }, el("span", {}, label), input);
  };
  // Code is set at a share of the text size, so it grows with it. The
  // control moves the share, and shows what it comes to in pixels.
  const codeScale = () => {
    const input = el("input", { type: "range", min: 0.7, max: 1.1, step: 0.05, value: s.codeScale, "aria-label": "Code size, beside the text" });
    const out = el("output", {});
    const show = () => { out.textContent = `${Math.round(loadSettings().textSize * Number(input.value))}px`; };
    input.addEventListener("input", () => { updateSettings({ codeScale: Number(input.value) }); show(); });
    wrap.addEventListener("input", (e) => { if (e.target.getAttribute("aria-label") === "Text size") show(); });
    show();
    return el("div", { class: "setting" }, el("span", {}, "Code size ", out), input);
  };
  const swatches = () => {
    const group = el("div", { class: "swatches", role: "group", "aria-label": "Accent colour" });
    for (const [value, name, colour] of ACCENTS) {
      group.append(el("button", { type: "button", class: "swatch", style: `background: ${colour}`, "data-tip": name, "aria-label": name,
        "aria-pressed": String(s.accent === value), onclick: () => { updateSettings({ accent: value }); rerender(); } }));
    }
    return el("div", { class: "setting" }, el("span", {}, "Accent colour"), group);
  };
  wrap.append(
    el("h3", {}, "Page"),
    segmented("theme", [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]], "Theme"),
    swatches(),
    select("font", [["serif", "Literata, a serif (default)"], ["atkinson", "Atkinson Hyperlegible"], ["lexend", "Lexend"], ["dyslexic", "OpenDyslexic"], ["system", "This computer's"], ["mono", "Monospace"]], "Font"),
    segmented("contrast", [["normal", "Normal"], ["high", "High"]], "Contrast"),
    range("textSize", 16, 24, 1, "Text size", "px"),
    select("columns", [[60, "60 characters"], [72, "72 characters"], [80, "80 characters (default)"], [88, "88 characters"], [100, "100 characters"]], "Line length"),
    el("p", { class: "setting-note" }, "The longest line of code before it wraps. Paragraphs of writing stop at about seven eighths of it."),
    el("h3", {}, "Editor"),
    codeScale(),
    segmented("spacing", [["compact", "Compact"], ["cozy", "Cozy"], ["relaxed", "Relaxed"]], "Spacing"),
    segmented("cursor", [["thin", "Thin"], ["medium", "Medium"], ["thick", "Thick"]], "Cursor"),
    toggle("lineNumbers", "Line numbers"),
    toggle("activeLine", "Highlight the current line"),
    el("h3", {}, "Cells"),
    select("borders", [["none", "None"], ["faint", "Faint (default)"], ["clear", "Clear"], ["strong", "Strong"], ["highest", "Highest contrast"]], "Borders round code"),
    select("kindColours", [["standard", "A colour for each (default)"], ["safe", "Colour-blind safe"], ["one", "One colour"], ["off", "No colour"]], "Kinds of cell"),
    el("p", { class: "setting-note" }, "Each kind of cell is named at its top right; the colour is a second sign. Colour-blind safe uses colours told apart with any colour vision."),
    toggle("cornerLabels", "Name the kind on every cell, not only the one you're in"),
    toggle("runWord", "The word Run on every cell, not only the one you're in"),
    toggle("runNumber", "Beside Run: the order each cell ran in"),
    toggle("runTimes", "Beside Run: how long it took"),
    toggle("runWhen", "Beside Run: the time it ran"),
    segmented("webView", [["tabs", "Tabs"], ["split", "Side by side"]], "A Web cell's parts"),
    el("h3", {}, "Handing in"),
    text("yourName", "Your name, for files you hand in"),
    el("p", { class: "setting-note" }, "Put at the front of a download's name, so a teacher's pile reads Sam Okafor - Week 3 - Lab.zip."),
    el("div", { class: "panel-actions" }, el("button", { type: "button", onclick: () => { resetSettings(); rerender(); } }, "Reset all settings")));
  return wrap;
}
