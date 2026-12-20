// The Reference: short, searchable notes on Python, SQL, JavaScript, and HTML
// and CSS, each with an example coloured the way a cell colours it.
//
// The notes are Markdown files in reference/, so a teacher can change them
// without touching code. Their shape:
//
//   # Title
//   An introduction, up to the first section.
//   ## A section
//   ### An entry
//   What it does, in a sentence or two of Markdown.
//   ```python            one example per entry (in HTML & CSS, an html example
//                        may be followed by the javascript that drives it);
//                        "norun" after the language
//   print("hello")       marks one the tests should not run (input(), say)
//   ```
//   ::colour-picker      a tool in place of an example
//
// In a notebook's sidebar each example has Insert, which the notebook handles:
// into the current cell when it is the right kind, or into a new cell below.

import { el, icon } from "./ui.js";
import { renderMarkdown } from "./markdown.js";
import { highlightInto } from "./editor.js";
import { colourPicker } from "./colour.js";

export const REFERENCES = [
  { id: "python", label: "Python", file: "python.md" },
  { id: "sql", label: "SQL", file: "sql.md" },
  { id: "javascript", label: "JavaScript", file: "javascript.md" },
  { id: "web", label: "HTML & CSS", file: "web.md" },
];

// What kind of cell an example belongs in, by its fence's language.
export const KIND_FOR = { python: "python", sql: "sql", javascript: "javascript", html: "web", css: "web" };

const loaded = new Map();

export function loadReference(id) {
  if (!loaded.has(id)) {
    const ref = REFERENCES.find((r) => r.id === id);
    const url = new URL(`../reference/${ref.file}`, import.meta.url);
    loaded.set(id, fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${ref.file}: ${r.status}`);
      return r.text();
    }).then(parseReference).catch((error) => { loaded.delete(id); throw error; }));
  }
  return loaded.get(id);
}

export function parseReference(text) {
  const doc = { title: "", intro: "", sections: [] };
  let section = null;
  let entry = null;
  let fence = null;
  let prose = [];
  const flush = () => {
    const words = prose.join("\n").trim();
    prose = [];
    if (entry) entry.text = words;
    else if (section) section.intro = words;
    else doc.intro = words;
  };
  for (const line of text.split("\n")) {
    if (fence) {
      if (/^```\s*$/.test(line)) { entry.examples.push(fence); fence = null; } else fence.lines.push(line);
      continue;
    }
    const open = line.match(/^```(\w+)\s*(.*)$/);
    if (open && entry) { fence = { lang: open[1], flags: open[2].split(/\s+/).filter(Boolean), lines: [] }; continue; }
    if (line.startsWith("# ")) { doc.title = line.slice(2).trim(); continue; }
    if (line.startsWith("## ")) { flush(); entry = null; section = { title: line.slice(3).trim(), intro: "", entries: [] }; doc.sections.push(section); continue; }
    if (line.startsWith("### ")) { flush(); entry = { title: line.slice(4).trim(), text: "", examples: [], tool: null }; section.entries.push(entry); continue; }
    const tool = line.match(/^::([\w-]+)\s*$/);
    if (tool && entry) { entry.tool = tool[1]; continue; }
    if (!entry || !entry.examples.length) prose.push(line);
  }
  flush();
  for (const s of doc.sections) {
    for (const e of s.entries) {
      e.examples = e.examples.map((x) => ({ lang: x.lang, flags: x.flags, code: x.lines.join("\n").replace(/\n+$/, "") }));
    }
  }
  return doc;
}

// The whole view: a language chooser, a search box and the sections.
//   language     which reference to show first
//   onLanguage   told when the reader picks another
//   insert       ({ code, lang, block }) => a sentence saying where it went;
//                left out on the stand-alone page, which has only Copy
export function referenceView({ language = "python", onLanguage = () => {}, insert = null } = {}) {
  const chooser = el("div", { class: "segmented ref-languages", role: "group", "aria-label": "Language" });
  const search = el("input", { type: "search", class: "ref-search", autocomplete: "off", spellcheck: "false" });
  const body = el("div", { class: "ref-body" });
  const said = el("p", { class: "visually-hidden", "aria-live": "polite" });
  const root = el("div", { class: "reference" }, chooser, el("div", { class: "ref-find" }, icon("search"), search), said, body);
  let current = language;
  let shown = null;
  let showing = null;     // the language being drawn, as a promise

  for (const ref of REFERENCES) {
    chooser.append(el("button", { type: "button", "data-id": ref.id, "aria-pressed": String(ref.id === current),
      onclick: () => { if (ref.id !== current) { current = ref.id; onLanguage(ref.id); showing = show(); } } }, ref.label));
  }
  search.addEventListener("input", () => filter());
  search.addEventListener("keydown", (e) => { if (e.key === "Escape" && search.value) { e.stopPropagation(); search.value = ""; filter(); } });

  function tell(text) { said.textContent = ""; requestAnimationFrame(() => { said.textContent = text; }); }

  async function show() {
    const ref = REFERENCES.find((r) => r.id === current);
    for (const b of chooser.children) b.setAttribute("aria-pressed", String(b.dataset.id === current));
    search.placeholder = `Find in ${ref.label}`;
    search.setAttribute("aria-label", `Find in the ${ref.label} reference`);
    body.replaceChildren(el("p", { class: "panel-note" }, "Loading…"));
    let doc;
    try { doc = await loadReference(current); } catch {
      body.replaceChildren(el("p", { class: "panel-note" }, `The ${ref.label} reference didn't load. Check the connection and choose it again.`));
      return;
    }
    if (ref.id !== current) return;
    shown = doc;
    body.replaceChildren(
      intro(doc.intro),
      ...doc.sections.map((s) => sectionView(s, current)),
      el("p", { class: "panel-note ref-none", hidden: "" }, "Nothing here matches. Try a shorter word."));
    filter();
  }

  // Where there is no Insert button, a sentence telling the reader to press
  // it is left out.
  function words(text) {
    if (insert || !text.includes("**Insert**")) return text;
    return text.split(/(?<=[.!?]) +/).filter((s) => !s.includes("**Insert**")).join(" ");
  }

  function intro(text) {
    const p = el("div", { class: "ref-intro prose-small" });
    p.innerHTML = renderMarkdown(words(text));
    return p;
  }

  function sectionView(section, refId) {
    const details = el("details", { class: "ref-section" },
      el("summary", {}, el("h3", {}, section.title)));
    if (section.intro) { const p = el("div", { class: "prose-small" }); p.innerHTML = renderMarkdown(words(section.intro)); details.append(p); }
    for (const entry of section.entries) details.append(entryView(entry, refId));
    return details;
  }

  function entryView(entry, refId) {
    const text = el("div", { class: "ref-text prose-small" });
    text.innerHTML = renderMarkdown(words(entry.text));
    const article = el("article", { class: "ref-entry" }, el("h4", {}, entry.title), text);
    article.dataset.find = [entry.title, entry.text, ...entry.examples.map((x) => x.code)].join("\n").toLowerCase();
    for (const example of entry.examples) article.append(exampleView(example, refId));
    if (entry.tool === "colour-picker") {
      const lang = refId === "web" ? "css" : refId;
      const quote = lang === "python" || lang === "javascript";
      article.append(colourPicker({
        insert: insert && ((value) => tell(insert({ code: quote ? `"${value}"` : value, lang, block: false }))),
        insertHint: lang === "css" ? "Put it in your CSS at the cursor" : "Put it in your code at the cursor, in quote marks",
      }));
      article.dataset.find += "\ncolour color hex rgb hsl picker";
    }
    return article;
  }

  function exampleView(example, refId) {
    const code = el("code", {});
    highlightInto(code, example.code, example.lang);
    const kindLabel = { python: "Python", sql: "SQL", javascript: "JavaScript", html: "HTML", css: "CSS" }[example.lang] || example.lang;
    const copy = el("button", { type: "button", class: "quiet small", "aria-label": "Copy this example", onclick: async () => {
      try { await navigator.clipboard.writeText(example.code); tell("Copied."); copy.textContent = "Copied"; } catch { copy.textContent = "Select and copy"; }
      setTimeout(() => { copy.textContent = "Copy"; }, 1600);
    } }, "Copy");
    const tools = el("div", { class: "ref-tools" }, el("span", { class: "ref-lang" }, kindLabel));
    if (insert) {
      tools.append(el("button", { type: "button", class: "quiet small", "aria-label": "Insert this example",
        "data-tip": !KIND_FOR[example.lang] ? ""
          : refId === "web" && example.lang === "javascript" ? "Put it in your Web cell's JavaScript"
          : `Put it in your ${example.lang === "css" || example.lang === "html" ? "Web" : kindLabel} cell`,
        onclick: () => tell(insert({ code: example.code, lang: example.lang, block: true })) }, "Insert"));
    }
    tools.append(copy);
    return el("figure", { class: "ref-example" }, el("pre", { class: "ref-code", tabindex: "0" }, code), tools);
  }

  function filter() {
    if (!shown) return;
    const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let any = false;
    for (const details of body.querySelectorAll(".ref-section")) {
      let count = 0;
      for (const entry of details.querySelectorAll(".ref-entry")) {
        const hit = words.every((w) => entry.dataset.find.includes(w));
        entry.hidden = !hit;
        if (hit) count++;
      }
      const title = details.querySelector("h3").textContent.toLowerCase();
      if (words.length && !count && words.every((w) => title.includes(w))) {
        for (const entry of details.querySelectorAll(".ref-entry")) entry.hidden = false;
        count = 1;
      }
      details.hidden = count === 0;
      if (words.length) details.open = count > 0;
      any ||= count > 0;
    }
    body.querySelector(".ref-intro").hidden = words.length > 0;
    body.querySelector(".ref-none").hidden = any;
  }

  root.setLanguage = (id) => { if (id !== current && REFERENCES.some((r) => r.id === id)) { current = id; showing = show(); } return showing; };
  root.focusSearch = () => search.focus();
  // Open at a topic, from Find: its section unfolded, the entry in view and
  // its heading focused, so reading goes on from there.
  root.showEntry = async (id, entry, section) => {
    await root.setLanguage(id);
    await showing;
    if (search.value) { search.value = ""; filter(); }
    const details = [...body.querySelectorAll(".ref-section")].find((d) => d.querySelector("h3").textContent === section);
    if (!details) return;
    details.open = true;
    const target = (entry && [...details.querySelectorAll(".ref-entry h4")].find((h) => h.textContent === entry)) || details.querySelector("h3");
    target.tabIndex = -1;
    target.scrollIntoView({ block: "start" });
    target.focus({ preventScroll: true });
  };
  showing = show();
  return root;
}
