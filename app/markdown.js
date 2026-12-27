// Text cells: Markdown to clean HTML, with maths and pasted pictures.
//
// Maths is written as Jupyter writes it: $x^2$ inside a line, and $$...$$ for
// a line of its own. The Markdown step only marks it, keeping the TeX as
// plain text; typeset() then draws it with KaTeX, which is loaded the first
// time a page has maths on it, so a notebook without maths never waits for it.
//
// A pasted picture is kept on its cell, as Jupyter keeps it: an attachment
// named in the words as ![what it shows](attachment:picture.png).
import { marked } from "../vendor/markdown.js";
import { sanitize } from "./sanitize.js";

const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// $...$ opens on a character that isn't a space and closes after one, and
// the closing $ is not followed by a digit, so "$5 and $10" stays money.
// A dollar sign that should stay one is written \$.
const INLINE = /^\$(?![\s$])((?:\\[\s\S]|[^\\$\n]|\n(?![ \t]*\n))*?[^\s\\$])\$(?!\d)/;
const INLINE_DISPLAY = /^\$\$((?:\\[\s\S]|[^\\$])+?)\$\$/;
const BLOCK = /^ {0,3}\$\$([\s\S]+?)\$\$[ \t]*(?:\n+|$)/;
// The same forms, for the editor (writing.js).
export const INLINE_MATHS = [INLINE_DISPLAY, INLINE];
export const MATHS_BLOCKS = /^ {0,3}\$\$[\s\S]+?\$\$[ \t]*$/gm;

const mathBlock = {
  name: "mathBlock",
  level: "block",
  start: (src) => src.match(/^ {0,3}\$\$/m)?.index,
  tokenizer(src) {
    const m = BLOCK.exec(src);
    if (m) return { type: "mathBlock", raw: m[0], text: m[1].trim() };
  },
  renderer: (token) => `<div class="math" data-display="">${escape(token.text)}</div>\n`,
};

const mathInline = {
  name: "math",
  level: "inline",
  start(src) {
    const i = src.indexOf("$");
    return i < 0 ? undefined : i;
  },
  tokenizer(src) {
    let m = INLINE_DISPLAY.exec(src);
    if (m) return { type: "math", raw: m[0], text: m[1].trim(), display: true };
    m = INLINE.exec(src);
    if (m) return { type: "math", raw: m[0], text: m[1], display: false };
  },
  renderer: (token) => `<span class="math"${token.display ? ' data-display=""' : ""}>${escape(token.text)}</span>`,
};

// The cell's attachments while one cell is being turned into HTML.
let pictures = null;

function pictureUrl(name) {
  let bundle;
  try { bundle = pictures?.[decodeURIComponent(name)] ?? pictures?.[name]; } catch { bundle = pictures?.[name]; }
  const [mime, value] = Object.entries(bundle || {}).find(([kind]) => kind.startsWith("image/")) || [];
  if (!mime) return null;
  return `data:${mime};base64,${(Array.isArray(value) ? value.join("") : String(value)).replace(/\s+/g, "")}`;
}

marked.setOptions({ gfm: true, breaks: false });
marked.use({
  extensions: [mathBlock, mathInline],
  walkTokens(token) {
    if (token.type === "image" && /^attachment:/i.test(token.href || "")) {
      token.href = pictureUrl(token.href.slice("attachment:".length)) || "";
      token.missing = !token.href;
    }
  },
  renderer: {
    image(token) {
      if (!token.missing) return false;
      return `<span class="missing-picture">${escape(token.text ? `A picture (${token.text}) that isn't in this cell` : "A picture that isn't in this cell")}</span>`;
    },
  },
});

// The words as elements, cleaned (sanitize.js). source: the cell's Markdown.
// attachments: its pictures, as Jupyter keeps them,
// { "picture.png": { "image/png": "<base64>" } }.
export function renderMarkdown(source, attachments = null) {
  pictures = attachments;
  try { return sanitize(marked.parse(source || "")); } finally { pictures = null; }
}

// TeX shown by Python (sympy, IPython's Math and Latex): as written when it
// marks its own maths with $, else as one formula on a line of its own.
export const latexAsMarkdown = (tex) => (/\$/.test(tex) ? tex : `$$\n${tex.trim()}\n$$`);

// Whether a piece of Markdown may hold maths, so a caller can load KaTeX first.
export const hasMaths = (source) => /\$/.test(source || "");

let loading = null;
let loaded = null;
// KaTeX, loaded once. With styles: true its styles and fonts join the page too.
export function loadKatex({ styles = true } = {}) {
  if (styles && !document.querySelector("link[data-katex]")) {
    document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: "vendor/katex/katex.css" }));
    document.head.lastElementChild.dataset.katex = "";
  }
  loading ||= import("../vendor/katex.js").then((m) => (loaded = m.katex)).catch((err) => { loading = null; throw err; });
  return loading;
}

const OPTIONS = { throwOnError: false, trust: false, strict: "ignore", errorColor: "var(--error, #b3261e)" };

const undrawn = (root) => root.querySelectorAll(".math:not([data-typeset])");

// Draw the maths marked inside root: at once if KaTeX is here, so that nothing
// under it moves. Resolves once it is drawn.
export async function typeset(root) {
  if (!undrawn(root).length) return;
  let katex = document.querySelector("link[data-katex]") && loaded;
  try { katex ||= await loadKatex(); } catch { return; }
  for (const mark of undrawn(root)) drawMaths(katex, mark, "htmlAndMathml");
}

// The same for a page kept outside dewcode, with KaTeX already in hand: as
// MathML, which needs no styles or fonts.
export function typesetWith(katex, root) {
  for (const mark of undrawn(root)) drawMaths(katex, mark, "mathml");
}

function drawMaths(katex, mark, output) {
  const tex = mark.textContent;
  try {
    katex.render(tex, mark, { ...OPTIONS, output, displayMode: mark.hasAttribute("data-display") });
  } catch {
    mark.textContent = tex;
  }
  mark.dataset.typeset = "";
  mark.setAttribute("data-tex", tex);
}

// The headings in a text cell's Markdown, outside code blocks: # to ###, as
// plain text without the * and ` marks.
export function headingsIn(source) {
  const found = [];
  let fence = null;
  for (const [at, line] of source.split("\n").entries()) {
    const f = line.match(/^\s*(`{3,}|~{3,})/);
    if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = null; continue; }
    if (fence) continue;
    const m = line.match(/^(#{1,3})\s+(.+?)\s*#*\s*$/);
    if (m) found.push({ level: m[1].length, text: plain(m[2]), line: at });
  }
  return found;
}

function plain(text) {
  return text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`~]/g, "").replace(/\$/g, "").trim();
}
