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
  // A slider over choices that go from least to most, each with a name.
  const steps = (key, options, label) => {
    const at = options.findIndex(([value]) => value === s[key]);
    const input = el("input", { type: "range", min: 0, max: options.length - 1, step: 1, value: at, "aria-label": label, "aria-valuetext": options[at][1] });
    const out = el("output", {}, options[at][1]);
    input.addEventListener("input", () => {
      const [value, name] = options[input.value];
      out.textContent = name;
      input.setAttribute("aria-valuetext", name);
      updateSettings({ [key]: value });
    });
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
    select("font", [["serif", "Literata"], ["atkinson", "Atkinson Hyperlegible"], ["lexend", "Lexend"], ["dyslexic", "OpenDyslexic"], ["system", "This computer's"], ["mono", "Monospace"]], "Font"),
    segmented("contrast", [["normal", "Normal"], ["high", "High"]], "Contrast"),
    range("textSize", 16, 24, 1, "Text size", "px"),
    el("h3", {}, "Code"),
    codeScale(),
    range("lineSpacing", 1.2, 2, 0.1, "Line spacing", ""),
    segmented("cursor", [["thin", "Thin"], ["medium", "Medium"], ["thick", "Thick"]], "Cursor"),
    toggle("lineNumbers", "Line numbers"),
    toggle("activeLine", "Highlight current line"),
    select("printing", [["newest", "Show the newest lines"], ["beginning", "Show only the beginning"], ["stop", "Stop the code"]], "Endless printing"),
    el("p", { class: "setting-note" }, "What happens once code has printed about 5,000 lines. Unless you choose to stop the code, it runs until it is done or you press Stop."),
    el("h3", {}, "Cells"),
    range("columns", 60, 100, 4, "Cell width", ""),
    steps("borders", [["none", "None"], ["faint", "Faint"], ["clear", "Clear"], ["strong", "Strong"], ["highest", "Strongest"]], "Borders around code"),
    select("kindColours", [["standard", "One for each type"], ["safe", "Colour-blind safe"], ["one", "The same for all"], ["off", "None"]], "Cell colours"),
    toggle("cornerLabels", "Cell type labels"),
    toggle("runWord", "Run labels"),
    toggle("runNumber", "Cell run order"),
    toggle("runTimes", "Cell run time"),
    toggle("runWhen", "Time of last run"),
    segmented("webView", [["tabs", "Tabs"], ["split", "Side by side"]], "Web cells"),
    el("h3", {}, "Handing in"),
    text("yourName", "Your name"),
    el("p", { class: "setting-note" }, "Goes first in the name of each file you download: Sam Okafor - Week 3 - Lab.zip."),
    el("div", { class: "panel-actions" }, el("button", { type: "button", onclick: () => { resetSettings(); rerender(); } }, "Reset all settings")));
  return wrap;
}
