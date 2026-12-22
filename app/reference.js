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

// The whole view: a language chooser, a search box, and an index of every
// topic under its section's name, each topic opening in place.
//   language     which reference to show first
//   onLanguage   told when the reader picks another
//   insert       ({ code, lang, block }) => a sentence saying where it went;
//                left out on the stand-alone page, which has only Copy
export function referenceView({ language = "python", onLanguage = () => {}, insert = null } = {}) {
  const chooser = el("div", { class: "segmented ref-languages", role: "group", "aria-label": "Language" });
  const search = el("input", { type: "search", class: "ref-search", autocomplete: "off", spellcheck: "false" });
  const body = el("div", { class: "ref-body" });
  const said = el("p", { class: "visually-hidden", "aria-live": "polite" });
  const root = el("div", { class: "reference" }, el("h2", { class: "visually-hidden" }, "Topics"), chooser, el("div", { class: "ref-find" }, icon("search"), search), said, body);
  let current = language;
  let shown = null;
  let showing = null;     // the language being drawn, as a promise
  let sections = [];      // { node, title, entries: [{ node, ... }] } of the language shown

  for (const ref of REFERENCES) {
    chooser.append(el("button", { type: "button", "data-id": ref.id, "aria-pressed": String(ref.id === current),
      onclick: () => { if (ref.id !== current) { current = ref.id; onLanguage(ref.id); showing = show(); } } }, ref.label));
  }
  search.addEventListener("input", () => filter());
  search.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && search.value) { e.stopPropagation(); search.value = ""; filter(); }
    // Enter opens the first topic found, and goes to it.
    if (e.key === "Enter" && search.value) {
      const first = body.querySelector(".ref-results .ref-entry");
      if (first) { e.preventDefault(); first.open = true; first.querySelector("summary").focus(); }
    }
  });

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
    sections = doc.sections.map((s) => sectionView(s, current));
    body.replaceChildren(
      intro(doc.intro),
      el("div", { class: "ref-index" }, ...sections.map((s) => s.node)),
      el("div", { class: "ref-results", hidden: "" }),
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

  // A section is a plain heading over its topics' names; it doesn't fold, so
  // every topic can be seen at a glance.
  function sectionView(section, refId) {
    const node = el("section", { class: "ref-section" }, el("h3", {}, section.title));
    if (section.intro) { const p = el("div", { class: "prose-small ref-section-intro" }); p.innerHTML = renderMarkdown(words(section.intro)); node.append(p); }
    const entries = section.entries.map((entry) => entryView(entry, section.title, refId));
    node.append(...entries.map((e) => e.node));
    return { node, title: section.title, entries };
  }

  // A topic is one line, its name, which opens to its words and example.
  function entryView(entry, sectionTitle, refId) {
    const text = el("div", { class: "ref-text prose-small" });
    text.innerHTML = renderMarkdown(words(entry.text));
    const inside = el("div", { class: "ref-entry-body" }, text);
    const node = el("details", { class: "ref-entry" },
      el("summary", {}, el("h4", {}, entry.title), el("span", { class: "ref-where" }, sectionTitle)), inside);
    const found = { node, title: entry.title.toLowerCase(), text: entry.text.toLowerCase(),
      code: entry.examples.map((x) => x.code).join("\n").toLowerCase() };
    for (const example of entry.examples) inside.append(exampleView(example, refId));
    if (entry.tool === "colour-picker") {
      const lang = refId === "web" ? "css" : refId;
      const quote = lang === "python" || lang === "javascript";
      inside.append(colourPicker({
        insert: insert && ((value) => tell(insert({ code: quote ? `"${value}"` : value, lang, block: false }))),
        insertHint: lang === "css" ? "Put it in your CSS at the cursor" : "Put it in your code at the cursor, in quote marks",
      }));
      found.text += "\ncolour color hex rgb hsl picker";
    }
    return found;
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

  // A word is found where a word in the text starts with it: "list" finds
  // "lists" and "listdir" but not "enlist".
  function has(text, word) {
    if (!/^\w/.test(word)) return text.includes(word);
    return new RegExp(`(^|[^\\w])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(text);
  }

  // Searching shows, first, every section whose name holds the words, whole;
  // then the other topics that hold them, those named by them first, then
  // those that say them, then those whose example has them, each with its
  // section's name. Topics are moved, not copied, so one opened stays open.
  // A topic found only in its example's code shows only when nothing else is.
  function filter() {
    if (!shown) return;
    const typed = search.value.trim().toLowerCase();
    const words = typed.split(/\s+/).filter(Boolean);
    const index = body.querySelector(".ref-index");
    const results = body.querySelector(".ref-results");
    if (!words.length) {
      for (const s of sections) s.node.append(...s.entries.map((e) => e.node));
      index.hidden = false;
      results.hidden = true;
      results.replaceChildren();
      body.querySelector(".ref-intro").hidden = false;
      body.querySelector(".ref-none").hidden = true;
      return;
    }
    const all = (text) => words.every((w) => has(text, w));
    const named = sections.filter((s) => all(s.title.toLowerCase()));
    const others = [];
    for (const s of sections) {
      if (named.includes(s)) continue;
      for (const e of s.entries) {
        const rank = all(e.title) ? 0 : all(`${e.title}\n${e.text}`) ? 1 : all(`${e.title}\n${e.text}\n${e.code}`) ? 2 : -1;
        if (rank >= 0) others.push({ e, rank });
      }
    }
    others.sort((a, b) => a.rank - b.rank);
    // An example's code counts only when nothing else is found: nearly every
    // Python example says print(), and a search for "print" wants print().
    const codeOnly = others.findIndex((o) => o.rank === 2);
    if (codeOnly >= 0 && (named.length || codeOnly > 0)) others.length = codeOnly;
    const groups = named.map((s) => el("section", { class: "ref-section ref-named" }, el("h3", {}, s.title), ...s.entries.map((e) => e.node)));
    if (others.length) {
      groups.push(el("section", { class: "ref-section ref-also" },
        named.length ? el("h3", {}, `Also with \u201c${typed}\u201d`) : null, ...others.map((o) => o.e.node)));
    }
    results.replaceChildren(...groups);
    index.hidden = true;
    results.hidden = false;
    body.querySelector(".ref-intro").hidden = true;
    body.querySelector(".ref-none").hidden = groups.length > 0;
  }

  root.setLanguage = (id) => { if (id !== current && REFERENCES.some((r) => r.id === id)) { current = id; showing = show(); } return showing; };
  root.focusSearch = () => search.focus();
  // Open at a topic, from Find: the topic opened, in view and focused, so
  // reading goes on from there.
  root.showEntry = async (id, entry, section) => {
    await root.setLanguage(id);
    await showing;
    if (search.value) { search.value = ""; filter(); }
    const s = sections.find((x) => x.title === section);
    if (!s) return;
    const topic = entry && s.entries.find((e) => e.node.querySelector("h4").textContent === entry);
    let target;
    if (topic) { topic.node.open = true; target = topic.node.querySelector("summary"); } else {
      target = s.node.querySelector("h3");
      target.tabIndex = -1;
    }
    target.scrollIntoView({ block: "start" });
    target.focus({ preventScroll: true });
  };
  showing = show();
  return root;
}
