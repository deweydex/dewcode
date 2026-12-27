// Every setting, as the panel shows them: one list, with a box to find one in
// it. A setting that has been changed has a way to put it back beside its name.
// app/settings.js keeps them and puts them on the page; app/finding.js finds
// each by the name it has here.
//
//   box.append(settingsPanel({ cells }));
//
// cells    () => the cells of the notebook on show, for a new notebook to start
//          with, or null where there is none

import { state as folderState } from "./folder.js";
import { LOOKS, chosenLook, coloursOf, isDarkPage } from "./looks.js";
import { CHOICES, LIMITS, isDark, isUsual, loadSettings, resetSettings, settingsLink, updateSettings, usual, stepTime } from "./settings.js";
import { copyText, el, icon } from "./ui.js";
import { count } from "./words.js";

// Accents to choose from without choosing a colour.
const ACCENTS = [["Ink blue", "#2747b5"], ["Sea", "#0b6b72"], ["Moss", "#2f6b2f"], ["Heather", "#7a3e9d"], ["Rust", "#a24a14"], ["Slate", "#44546f"]];

export function settingsPanel({ cells = () => null } = {}) {
  const wrap = el("div", { class: "settings" });
  let s;
  let wanted = "";
  let marks = [];   // each says again whether its setting has been changed

  function change(what) {
    s = updateSettings(what);
    for (const look of marks) look();
  }
  // For a control that shows which choice is on: the list is drawn again, and
  // the keyboard stays on what was pressed.
  function choose(what) { change(what); redraw(); }
  function redraw() {
    const controls = () => [...wrap.querySelectorAll("button, input, select")].filter((one) => !one.classList.contains("put-back"));
    const at = controls().indexOf(document.activeElement);
    draw();
    if (at >= 0) controls()[at]?.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------ the kinds of control

  // A setting: its name, its control, and the way back to how it was. said: a
  // word after its name that the control changes.
  function setting(key, label, control, { said = null, className = "", id = null } = {}) {
    const back = el("button", { type: "button", class: "quiet put-back", "aria-label": `Put back ${label}`, "data-tip": "Put back as it was", onclick: () => choose({ [key]: usual(key) }) }, icon("put-back"));
    const name = el("span", {}, el(id ? "label" : "span", { for: id }, label), said && " ", said);
    const mark = () => { if (isUsual(key, s[key])) back.remove(); else name.append(back); };
    marks.push(mark);
    mark();
    if (id) control.id = id;
    return el("div", { class: `setting ${className}`.trim(), "data-name": label }, name, control);
  }
  const idOf = (key) => `setting-${key}`;
  const segmented = (key, label) => setting(key, label, el("div", { class: "segmented", role: "group", "aria-label": label }, ...CHOICES[key].map(([value, text]) => (
    el("button", { type: "button", "aria-pressed": String(s[key] === value), onclick: () => choose({ [key]: value }) }, text)))));
  // words: what a value is called, where that isn't its number.
  const range = (key, step, label, words = String) => {
    const [min, max] = LIMITS[key];
    const input = el("input", { type: "range", min, max, step, value: s[key], "aria-label": label });
    const said = el("output", {}, words(s[key]));
    input.addEventListener("input", () => { said.textContent = words(Number(input.value)); change({ [key]: Number(input.value) }); });
    return setting(key, label, input, { said, id: idOf(key) });
  };
  // A slider over choices that go from least to most, each with a name.
  const steps = (key, label) => {
    const options = CHOICES[key];
    const at = options.findIndex(([value]) => value === s[key]);
    const input = el("input", { type: "range", min: 0, max: options.length - 1, step: 1, value: at, "aria-label": label, "aria-valuetext": options[at][1] });
    const said = el("output", {}, options[at][1]);
    input.addEventListener("input", () => {
      const [value, name] = options[input.value];
      said.textContent = name;
      input.setAttribute("aria-valuetext", name);
      change({ [key]: value });
    });
    return setting(key, label, input, { said, id: idOf(key) });
  };
  const toggle = (key, label) => {
    const input = el("input", { type: "checkbox", "aria-label": label });
    input.checked = !!s[key];
    input.addEventListener("change", () => change({ [key]: input.checked }));
    return setting(key, label, input, { id: idOf(key) });
  };
  const select = (key, label) => {
    const list = el("select", { "aria-label": label }, ...CHOICES[key].map(([value, text]) => el("option", { value, selected: s[key] === value }, text)));
    list.addEventListener("change", () => choose({ [key]: list.value }));
    return setting(key, label, list, { id: idOf(key) });
  };
  const text = (key, label) => {
    const input = el("input", { type: "text", value: s[key] || "", "aria-label": label, autocomplete: "name", spellcheck: "false" });
    input.addEventListener("change", () => change({ [key]: input.value.trim() }));
    return setting(key, label, input, { className: "setting-text", id: idOf(key) });
  };
  const note = (words) => el("p", { class: "setting-note" }, words);
  const button = (words, onclick) => el("button", { type: "button", onclick }, words);

  // ------------------------------------------------------------ the look

  // Each look is a small page in its own colours.
  function looks() {
    const tile = (id, name, shown, chosen) => {
      const [a, b] = shown.map((look) => coloursOf({ look: "auto", page: look.page, accent: look.accent, myLooks: [], contrast: s.contrast, ...(look.id && { look: look.id, myLooks: s.myLooks }) }));
      const half = b ? `linear-gradient(115deg, ${a["--paper"]} 50%, ${b["--paper"]} 50.5%)` : a["--paper"];
      return el("button", { type: "button", class: "look", "aria-pressed": String(chosen), onclick: () => choose({ look: id, page: null, accent: null }) },
        el("span", { class: "look-page", "aria-hidden": "true", style: `background: ${half}; color: ${a["--ink"]}; border-color: ${a["--rule-strong"]}` },
          el("b", {}, "Aa"),
          el("i", { style: `background: ${(b || a)["--accent"]}` })),
        el("span", { class: "look-name" }, name));
    };
    const [dew, night] = LOOKS;
    const fits = s.look !== "auto" && [...LOOKS, ...s.myLooks].some(({ id }) => id === s.look);
    return el("div", { class: "setting looks", "data-name": "Look", role: "group", "aria-label": "Look" },
      tile("auto", "Auto", [dew, night], !fits),
      ...[...LOOKS, ...s.myLooks].map((look) => tile(look.id, look.name, [look], s.look === look.id)));
  }

  // A colour of the reader's own on the look. While it is being chosen the
  // page follows; the list is drawn again once it is.
  function colour(key, label, ...before) {
    const shown = chosenLook(s, isDark())[key];
    const input = el("input", { type: "color", value: shown, "aria-label": label });
    // Auto is two pages: with a page of the reader's own it is the one nearer to that.
    const what = () => ({ [key]: input.value, ...(key === "page" && s.look === "auto" ? { look: isDarkPage(input.value) ? "night" : "dew" } : {}) });
    input.addEventListener("input", () => change(what()));
    input.addEventListener("change", () => choose(what()));
    return setting(key, label, el("div", { class: "swatches" }, ...before, input));
  }

  function ownColours() {
    const out = [
      colour("page", "Page colour"),
      colour("accent", "Accent colour", ...ACCENTS.map(([name, value]) => el("button", { type: "button", class: "swatch", style: `background: ${value}`, "data-tip": name, "aria-label": name,
        "aria-pressed": String(s.accent === value), onclick: () => choose({ accent: value }) }))),
    ];
    const own = s.myLooks.find(({ id }) => id === s.look);
    if (s.page || s.accent) {
      const { from, id, page, accent } = chosenLook(s, isDark());
      const name = el("input", { type: "text", value: `My look${s.myLooks.length ? ` ${s.myLooks.length + 1}` : ""}`, "aria-label": "A name for your look", maxlength: 40, spellcheck: "false" });
      const keep = () => {
        const look = { id: `mine-${Date.now().toString(36)}`, name: name.value.trim() || "My look", from: from || id, page, accent };
        choose({ myLooks: [...s.myLooks, look], look: look.id, page: null, accent: null });
      };
      name.addEventListener("keydown", (e) => { if (e.key === "Enter") keep(); });
      out.push(note("Words and code are made darker or lighter where a colour would make them hard to read."),
        el("div", { class: "keep-look" }, name, button("Keep this look", keep)));
    } else if (own) {
      out.push(el("div", { class: "keep-look" }, button(`Remove ${own.name}`, () => choose({ myLooks: s.myLooks.filter((one) => one !== own), look: usual("look") }))));
    }
    return out;
  }

  // ------------------------------------------------------------ a new notebook, and another computer

  function start() {
    const out = [select("opensAt", "Opens at"), select("newStarts", "New notebook")];
    if (s.newStarts !== "mine") return out;
    const here = cells();
    out.push(note(s.myCells.length ? `Yours has ${count(s.myCells.length, "cell")}.` : "Make a notebook that starts the way you like, then take its cells. Until then a new notebook has a Python cell."));
    if (here?.length) out.push(el("div", { class: "panel-actions" }, button("Take the cells of this notebook", () => choose({ myCells: here.map(({ kind, source, css, js }) => ({ kind, source, ...(css && { css }), ...(js && { js }) })) }))));
    return out;
  }

  function elsewhere() {
    const { kind, name } = folderState();
    return [
      note("Open the link in another browser and dewcode there is set as it is here. Your name isn't in the link."),
      el("div", { class: "panel-actions" }, button("Copy a link to these settings", () => copyText(settingsLink()))),
      note(kind === "none"
        ? "If you keep your work in a folder, your settings are kept there too, and come back by themselves."
        : `Your settings are kept in your ${name} folder too, with your work, and come back by themselves.`),
    ];
  }

  // ------------------------------------------------------------ the list

  function draw() {
    s = loadSettings();
    marks = [];
    const code = (value) => `${Math.round(s.textSize * value)}px`;
    const parts = {
      Look: [looks(), ...ownColours(), segmented("contrast", "Contrast"), select("motion", "Movement")],
      Reading: [select("font", "Font"), range("textSize", 1, "Text size", (n) => `${n}px`)],
      Code: [
        select("codeFont", "Code font"),
        range("codeScale", 0.05, "Code size, beside the text", code),
        range("lineSpacing", 0.1, "Line spacing"), segmented("cursor", "Cursor"),
        toggle("lineNumbers", "Line numbers"), toggle("activeLine", "Highlight current line"), toggle("wrapLines", "Fold long lines"),
      ],
      Typing: [segmented("suggest", "Suggest names"), toggle("closeBrackets", "Close brackets and quotes")],
      Cells: [
        range("columns", 4, "Cell width"), steps("borders", "Borders around code"), select("kindColours", "Cell colours"),
        toggle("cornerLabels", "Cell type labels"), toggle("runWord", "Run labels"), toggle("runNumber", "Cell run order"), toggle("runTimes", "Cell run time"),
        toggle("runWhen", "Time of last run"), toggle("stepThrough", "Step through"),
        range("stepPace", 5, "Speed of Play", (pace) => `${Number((stepTime(pace) / 1000).toPrecision(1))} s a step`), segmented("marks", "Formatting marks in text"), segmented("webView", "Web cells"),
      ],
      "More in the Python panel": [toggle("paneFiles", "Files your code wrote"), toggle("panePackages", "Libraries in use"), toggle("paneOthers", "Other notebooks with variables")],
      Starting: start(),
      "Handing in": [text("yourName", "Your name"), note("Goes first in the name of each file you download: Sam Okafor - Week 3 - Lab.zip.")],
      "On another computer": elsewhere(),
    };
    const sections = Object.entries(parts).map(([title, inside]) => el("section", {}, el("h3", {}, title), ...inside));
    const nothing = el("p", { class: "panel-note", role: "status" });
    // Only what has every word typed, in its name, its choices or its heading.
    const show = () => {
      const typed = wanted.toLowerCase().split(/\s+/).filter(Boolean);
      const has = (words) => typed.every((word) => words.toLowerCase().includes(word));
      let some = false;
      for (const section of sections) {
        const title = section.firstChild.textContent;
        const whole = has(title);
        for (const part of [...section.children].slice(1)) part.hidden = !(whole || (part.classList.contains("setting") && has(`${title} ${part.textContent} ${part.dataset.name || ""}`)));
        section.hidden = [...section.children].slice(1).every((part) => part.hidden);
        some ||= !section.hidden;
      }
      nothing.textContent = some ? "" : "No setting has those words.";
    };
    const find = el("input", { type: "search", class: "setting-find", placeholder: "Find a setting", "aria-label": "Find a setting", value: wanted, autocomplete: "off", spellcheck: "false" });
    find.addEventListener("input", () => { wanted = find.value; show(); });
    wrap.replaceChildren(el("h2", { class: "visually-hidden" }, "Settings"), find, nothing, ...sections,
      el("div", { class: "panel-actions" }, button("Reset all settings", () => { resetSettings(); wanted = ""; redraw(); })));
    show();
  }
  draw();
  return wrap;
}
