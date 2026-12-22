// The .html copy in Download or share: one web page of the notebook as it stands,
// its writing, its code in colour and its outputs, for handing in, emailing or
// putting on a course page. It holds no script and runs nothing, so it opens
// anywhere, offline, and can do no harm where it is opened. Its Open in
// dewcode link carries the notebook in a share link, for a reader who wants
// to run it.

import { renderMarkdown, latexAsMarkdown, typesetWith } from "./markdown.js";
import { sanitize } from "./sanitize.js";
import { highlightInto } from "./editor.js";
import { INTERACT } from "./formats.js";
import { stillPage } from "./webpage.js";
import { APP_NAME } from "./config.js";

const KIND_LABEL = { python: "Python", text: "Text", sql: "SQL", javascript: "JavaScript", web: "Web" };

// What the page may load: what is already inside it, and pictures a text
// cell links to on the web. No script, no fonts or styles from elsewhere.
const POLICY = "default-src 'none'; img-src data: https:; media-src data:; font-src data:; style-src 'unsafe-inline' data:; frame-src 'self' about: data:";

// The page's own look (style/dewcode.css), in its own colours, light and
// dark: the kind at a cell's top right, code in a tinted block with a faint
// border, the number it ran in under it. Rust is for the drop alone. Code
// and writing go round the kind, since no script here can fade them out.
const STYLE = `
:root { color-scheme: light dark; --paper: #fbfcfe; --sunk: #f1f4f9; --ink: #1b2440; --pencil: #5d6579; --rule: #d3ddec;
  --accent: #2747b5; --mark: #c96d2c; --error: #d2414b; --error-wash: #fcecee;
  --k-python: #2f55c8; --k-text: #5d6579; --k-sql: #17786a; --k-javascript: #8a5e05; --k-web: #8b3f96; }
@media (prefers-color-scheme: dark) { :root { --paper: #131a29; --sunk: #1b2335; --ink: #e4e9f5; --pencil: #a4adc2; --rule: #2c3750;
  --accent: #93a9ff; --mark: #e08a4c; --error: #ee7a82; --error-wash: #3a2330;
  --k-python: #8fa8ff; --k-text: #a4adc2; --k-sql: #6fd0bd; --k-javascript: #e0b75a; --k-web: #d49ae0; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--paper); color: var(--ink); font: 18px/1.65 Literata, Georgia, "Times New Roman", serif; }
main { max-width: 52.5rem; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.5rem 1.25rem; border-bottom: 1px solid var(--rule); padding-bottom: 1rem; margin-bottom: 1.5rem; }
header h1 { font-size: 1.9rem; letter-spacing: -0.02em; line-height: 1.25; margin: 0; flex: 1 1 auto; }
header p { margin: 0; color: var(--pencil); font-size: 0.85rem; }
.open { display: inline-block; font-weight: 700; color: var(--paper); background: var(--accent); border-radius: 6px; padding: 0.35em 0.9em; text-decoration: none; font-size: 0.95rem; }
.wordmark { font-size: 1.15rem; font-weight: 700; letter-spacing: -0.02em; color: var(--ink); }
.drop { width: 0.42em; height: 0.52em; color: var(--mark); margin-left: 0.06em; vertical-align: 0.42em; }
.cell { position: relative; margin: 0 0 1.4rem; min-width: 0; }
.kind { position: absolute; top: 0.4rem; right: 0.6rem; font-size: 0.75rem; line-height: 1.3; font-weight: 700; color: var(--k-python); }
.cell[data-kind="text"] .kind { color: var(--k-text); } .cell[data-kind="sql"] .kind { color: var(--k-sql); }
.cell[data-kind="javascript"] .kind { color: var(--k-javascript); } .cell[data-kind="web"] .kind { color: var(--k-web); top: 0.25rem; }
.cell > .prose::before, .cell:not([data-kind="web"]) > pre.code::before { content: ""; float: right; width: 5.5rem; height: 1.5em; }
.cell > .prose { padding-top: 0.2rem; }
.prose h1 { font-size: 1.9rem; letter-spacing: -0.02em; margin: 0.3em 0 0.4em; }
.prose h2 { font-size: 1.35rem; margin: 0.8em 0 0.35em; }
.prose h3 { font-size: 1.1rem; margin: 0.8em 0 0.3em; }
.prose :is(h1, h2, h3) { line-height: 1.25; }
.prose > :first-child { margin-top: 0; }
.prose p, .prose li, .prose blockquote { max-width: 34em; }
.prose img { max-width: 100%; }
.prose blockquote { margin-left: 0; padding-left: 1rem; border-left: 3px solid var(--rule); color: var(--pencil); }
.prose table { border-collapse: collapse; font-size: 0.85rem; }
.prose th, .prose td { border-bottom: 1px solid var(--rule); padding: 0.25rem 0.7rem 0.25rem 0; text-align: left; }
.prose pre { background: var(--sunk); border-radius: 6px; padding: 0.6rem 0.8rem; overflow-x: auto; }
.prose code { background: var(--sunk); padding: 0.05em 0.3em; border-radius: 4px; }
.prose pre code { background: none; padding: 0; font-size: 1em; }
pre, code { font-family: "Atkinson Mono", ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace; font-size: 0.85em; }
pre.code { background: var(--sunk); border: 1px solid color-mix(in srgb, var(--rule) 55%, var(--paper)); border-radius: 6px; padding: 0.55rem 0.75rem; margin: 0; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.ran { font-family: ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace; font-size: 0.72rem; color: var(--pencil); margin: 0.3rem 0 0; }
.label { font-size: 0.8rem; color: var(--pencil); margin: 0.5rem 0 0.15rem; }
.label:first-of-type { margin-top: 0; padding-top: 0.25rem; }
.output { margin-top: 0.4rem; font-size: 0.92em; overflow-x: auto; }
.output pre { white-space: pre-wrap; word-break: break-word; margin: 0 0 0.3rem; line-height: 1.5; }
.output img { max-width: 100%; background: #fff; border-radius: 4px; }
.output table { border-collapse: collapse; font-size: 0.85rem; }
.output th, .output td { border-bottom: 1px solid var(--rule); padding: 0.25rem 0.7rem 0.25rem 0; text-align: left; }
.error { background: var(--error-wash); border-left: 3px solid var(--error); padding: 0.4rem 0.7rem; border-radius: 4px; }
.note, .hidden { color: var(--pencil); font-size: 0.85rem; font-style: italic; }
.hidden { margin: 0; padding: 0.2rem 0; }
/* With no script, the frame can't fit its page: it starts short and can be dragged taller. */
iframe { width: 100%; height: 10rem; border: 1px solid var(--rule); border-radius: 6px; background: #fff; resize: vertical; }
footer { border-top: 1px solid var(--rule); margin-top: 2rem; padding-top: 0.75rem; color: var(--pencil); font-size: 0.8rem; }
.tok-keyword, .tok-tag { color: #7b2fa8; } .tok-string { color: #1f7a4d; } .tok-number, .tok-attr { color: #b3530f; }
.tok-comment { color: var(--pencil); font-style: italic; } .tok-def { color: var(--accent); font-weight: 700; } .tok-builtin { color: #0f6c8a; }
@media (prefers-color-scheme: dark) { .tok-keyword, .tok-tag { color: #d4a3ff; } .tok-string { color: #8fdcaf; }
  .tok-number, .tok-attr { color: #ffb37a; } .tok-builtin { color: #7fd0ea; } }
@media print { .open { display: none; } .cell { break-inside: avoid; } iframe { resize: none; } }
`;

const make = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) node.setAttribute(k, v);
  node.append(...children.filter((c) => c != null));
  return node;
};

// dewcode's name with its drop, as in the bar.
function wordmark() {
  const span = make("span", { class: "wordmark" }, APP_NAME);
  span.insertAdjacentHTML("beforeend", '<svg class="drop" viewBox="140 70 232 358" aria-hidden="true"><path d="M256 76c-67 68-111 132-111 210 0 75 50 136 111 136s111-61 111-136c0-78-44-142-111-210Z" fill="currentColor"/></svg>');
  return span;
}

function code(source, language) {
  return highlightInto(make("pre", { class: "code" }), source || "", language);
}

function display(data) {
  if (data["text/html"]) { const d = make("div", { class: "rich" }); d.innerHTML = sanitize(data["text/html"]); return d; }
  for (const mime of ["image/png", "image/jpeg"]) {
    if (data[mime]) return make("img", { src: `data:${mime};base64,${data[mime].replace(/\s/g, "")}`, alt: data["text/plain"] ? `Picture: ${data["text/plain"].slice(0, 80)}` : "A picture from the cell" });
  }
  if (data["image/svg+xml"]) return make("img", { src: `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(data["image/svg+xml"])))}`, alt: "A drawing from the cell" });
  if (data["text/markdown"]) { const d = make("div", { class: "rich prose" }); d.innerHTML = renderMarkdown(data["text/markdown"]); return d; }
  if (data["text/latex"]) { const d = make("div", { class: "rich prose" }); d.innerHTML = renderMarkdown(latexAsMarkdown(data["text/latex"])); return d; }
  return make("pre", {}, data["text/plain"] ?? "");
}

function outputs(list) {
  const box = make("div", { class: "output" });
  for (const o of list || []) {
    if (o.type === "stream") box.append(make("pre", {}, o.text));
    else if (o.type === "note") box.append(make("p", { class: "note" }, o.text));
    else if (o.type === "error") box.append(make("div", { class: "error" }, make("pre", {}, o.text), o.hint ? make("p", {}, o.hint) : null));
    else if (o.type === "display" && o.data?.[INTERACT]) {
      // A slider's controls can't move here: show what they last drew.
      box.append(make("p", { class: "note" }, "Controls from interact() work when the notebook is opened in dewcode. What they last showed:"));
      box.append(...outputs(o.widgetOutputs).childNodes);
    } else if (o.type === "display") box.append(display(o.data || {}));
  }
  return box;
}

function cellNode(cell, page) {
  const body = make("section", { class: "cell", "data-kind": cell.kind }, make("div", { class: "kind" }, KIND_LABEL[cell.kind] || cell.kind));
  if (cell.kind === "text") {
    const prose = make("div", { class: "prose" });
    prose.innerHTML = renderMarkdown(cell.source, cell.attachments);
    body.append(prose);
  } else if (cell.hideCode) {
    body.append(make("p", { class: "hidden" }, "Code hidden"));
  } else if (cell.kind === "web") {
    body.append(make("div", { class: "label" }, "HTML"), code(cell.source, "html"));
    if (cell.css?.trim()) body.append(make("div", { class: "label" }, "CSS"), code(cell.css, "css"));
    if (cell.js?.trim()) body.append(make("div", { class: "label" }, "JavaScript"), code(cell.js, "javascript"));
  } else {
    body.append(code(cell.source, cell.kind));
  }
  if (cell.kind !== "text" && cell.count) body.append(make("div", { class: "ran" }, `[${cell.count}]`));
  if (cell.kind === "web" && !cell.hideOutput) {
    // The page the cell makes, drawn as it would be, with no script to run:
    // the frame's empty sandbox and the copy's policy both stop it.
    const frame = make("iframe", { sandbox: "", title: "The page this Web cell makes", loading: "lazy" });
    frame.setAttribute("srcdoc", stillPage(page));
    body.append(make("div", { class: "output" }, frame));
  } else if (cell.kind !== "text") {
    if (cell.hideOutput) body.append(make("p", { class: "hidden" }, "Output hidden"));
    else if (cell.outputs?.length) body.append(outputs(cell.outputs));
  }
  return body;
}

// The notebook as one page. openUrl, when given, is a share link that opens it in dewcode.
// katex, when given, draws its maths, as MathML, which browsers draw without
// KaTeX's styles or fonts; loadKatex() in markdown.js gives it. pages holds
// each Web cell with the files it uses filled in, by the cell's id
// (stillPages in pagefiles.js).
export function toHtml(nb, { openUrl = null, when = new Date(), katex = null, pages = new Map() } = {}) {
  const name = nb.name || "Untitled notebook";
  const day = when.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  const main = make("main", {},
    make("header", {},
      make("h1", {}, name),
      openUrl ? make("a", { class: "open", href: openUrl }, `Open in ${APP_NAME} to run it`) : null,
      make("p", {}, `Downloaded from ${APP_NAME} on ${day}. This page shows the notebook as it was; nothing in it runs.`)),
    ...nb.cells.map((cell) => cellNode(cell, pages.get(cell.id) || cell)),
    make("footer", {}, wordmark(), ` is a notebook for Python, SQL, JavaScript, HTML and CSS that runs in the browser.`));
  if (katex) typesetWith(katex, main);
  const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${POLICY}">
<meta name="generator" content="${APP_NAME}">
<title>${escape(name)}</title>
<style>${STYLE}</style>
</head>
<body>
${main.outerHTML}
</body>
</html>
`;
}
