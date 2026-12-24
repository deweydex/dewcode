// The Reference's notes: what a file of them says, and what a search finds.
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

// A word is found where a word in the text starts with it: "list" finds
// "lists" and "listdir" but not "enlist".
function has(text, word) {
  if (!/^\w/.test(word)) return text.includes(word);
  return new RegExp(`(^|[^\\w])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(text);
}

// What a search for these words, in small letters, gives: named, every section
// whose name holds them, whole; then others, the topics elsewhere that hold
// them: those named by them, then those that say them, then those whose
// example has them. sections: [{ title, entries: [{ title, text, code }] }],
// the entries in small letters.
export function findTopics(sections, words) {
  const all = (text) => words.every((w) => has(text, w));
  const named = sections.filter((s) => all(s.title.toLowerCase()));
  const found = [];
  for (const { entries } of sections.filter((s) => !named.includes(s))) {
    for (const e of entries) {
      const rank = [e.title, `${e.title}\n${e.text}`, `${e.title}\n${e.text}\n${e.code}`].findIndex(all);
      if (rank >= 0) found.push({ e, rank });
    }
  }
  found.sort((a, b) => a.rank - b.rank);
  // An example's code counts only when nothing else is found: nearly every
  // Python example says print(), and a search for "print" wants print().
  const byName = found.filter((o) => o.rank < 2);
  const others = named.length || byName.length ? byName : found;
  return { named, others: others.map((o) => o.e) };
}
