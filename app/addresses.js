// The addresses a web page's code names, in its HTML, its CSS and its
// JavaScript: found, and changed where they stand, with the rest of the text
// left as it was written. Text in, text out: pagefiles.js says which of them
// are files in My work.
//
// Each function calls visit(address, as, line) for every address: what is
// written, what it is used as, and the line it is on, counted from 1. What
// visit gives back goes in the address's place; nothing leaves it alone. As:
//   file  shown or loaded by the page: a picture, a stylesheet, a script
//   link  somewhere to go when it is pressed
//   name  a string in JavaScript, which may be a file's name or anything else
//
// pathIn, useOf, inSet and inCss are also handed to the page itself, as their
// own source (webpage.js), so they use nothing from outside themselves.

// The path in an address, tidied: css/../cat.png?v=2 is cat.png. Null for an
// address that names no file: https:, data:, mailto:, #top, //site. C:\Pictures
// is a path, though one that no page can use.
export function pathIn(address) {
  const written = String(address).trim();
  if (!written || /^(?:[a-z][a-z0-9+.-]+:|\/\/|[#?])/i.test(written)) return null;
  let path = written.replace(/[?#][\s\S]*$/, "").replace(/\\/g, "/");
  try { path = decodeURIComponent(path); } catch { /* a % that is only a % */ }
  const parts = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === ".." && parts.length && parts[parts.length - 1] !== "..") parts.pop(); else parts.push(part);
  }
  return `${path.startsWith("/") ? "/" : ""}${parts.join("/")}` || ".";
}

// What an attribute that holds an address uses it as, or null when it holds none.
export function useOf(tag, attribute, rel) {
  if (tag === "a" || tag === "area") return attribute === "href" ? "link" : null;
  if (tag === "link") return attribute === "href" && /\b(stylesheet|icon|apple-touch-icon)\b/i.test(rel || "") ? "file" : null;
  if (tag === "image" || tag === "feimage") return attribute === "href" || attribute === "xlink:href" ? "file" : null;
  if (tag === "object") return attribute === "data" ? "file" : null;
  return attribute === "src" || attribute === "poster" || attribute === "background" ? "file" : null;
}

// srcset: several addresses, each with its width or density after it.
export function inSet(set, visit) {
  return set.replace(/([^\s,](?:\S*[^\s,])?)(\s+[\d.]+[wx])?(?=\s*(?:,|$))/g, (all, address, size = "") => (visit(address, "file", 1) ?? address) + size);
}

// url(cat.png) and @import "more.css", but not in a comment.
export function inCss(css, visit) {
  return css.replace(/\/\*[\s\S]*?(?:\*\/|$)|(@import\s+(?:url\(\s*)?|\burl\(\s*)("[^"\n]*"|'[^'\n]*'|[^\s"'();]+)/gi, (all, lead, value, at) => {
    if (!lead) return all;
    const put = visit(/^["']/.test(value) ? value.slice(1, -1) : value, "file", css.slice(0, at).split("\n").length);
    return put == null ? all : `${lead}"${put}"`;
  });
}

const FILE_NAME = /^[^<>|*\n]{1,200}\.[A-Za-z0-9]{1,8}(?:[?#][^\n]*)?$/;

// Strings that could name a file. A string can hold another ('<img
// src="cat.png">'), so the text is read once for each kind of quote, and
// every piece between two of them is tried; then what stands without quotes
// inside a string of HTML or CSS.
export function inJs(js, visit) {
  let out = js;
  const names = (piece, line) => (FILE_NAME.test(piece) ? visit(piece, "name", line) : null);
  for (const quote of ['"', "'", "`"]) {
    let line = 1;
    const pieces = out.split(quote);
    out = pieces.map((piece, i) => {
      const put = i > 0 && i < pieces.length - 1 ? names(piece, line) : null;
      line += piece.split("\n").length - 1;
      return put ?? piece;
    }).join(quote);
  }
  return out.replace(/(\b(?:src|href|poster)=|\burl\(\s*)([^\s"'`<>()]+)/g, (all, lead, piece, at) => {
    const put = names(piece, out.slice(0, at).split("\n").length);
    return put == null ? all : lead + put;
  });
}

// A comment, or a tag: its name and its attributes.
const TAG = /<!--[\s\S]*?(?:-->|$)|<([a-z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
const ATTRIBUTE = /([^\s"'<>/=]+)(\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+)/g;
const TEXT_ONLY = new Set(["script", "style", "textarea", "title"]);   // elements whose insides are not HTML

const plain = (text) => (text.includes("&") ? new DOMParser().parseFromString(text.replace(/</g, "&lt;"), "text/html").documentElement.textContent : text);
const attribute = (text) => `"${text.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"`;

function inAttributes(tag, text, visit) {
  const rel = tag === "link" ? /\brel\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+)/i.exec(text)?.[1] : "";
  return text.replace(ATTRIBUTE, (all, name, equals, value, at) => {
    const key = name.toLowerCase();
    const was = plain(/^["']/.test(value) ? value.slice(1, -1) : value);
    const here = (address, as, line) => visit(address, as, line + text.slice(0, at).split("\n").length - 1);
    let put;
    if (key === "srcset") put = inSet(was, here);
    else if (key === "style") put = inCss(was, here);
    else if (/^on/.test(key)) put = inJs(was, here);
    else { const as = useOf(tag, key, rel); put = as ? here(was, as, 1) : null; }
    return put == null || put === was ? all : `${name}${equals}${attribute(put)}`;
  });
}

export function inHtml(html, visit) {
  let out = "";
  let done = 0;
  const from = (at) => { const line = html.slice(0, at).split("\n").length - 1; return (address, as, n) => visit(address, as, line + n); };
  const tags = new RegExp(TAG);
  for (let m = tags.exec(html); m; m = tags.exec(html)) {
    if (!m[1]) continue;
    const tag = m[1].toLowerCase();
    const at = m.index + 1 + m[1].length;
    if (m[2].trim()) { out += html.slice(done, at) + inAttributes(tag, m[2], from(at)); done = at + m[2].length; }
    if (!TEXT_ONLY.has(tag)) continue;
    const start = tags.lastIndex;
    const close = html.slice(start).search(new RegExp(`</${tag}[\\s/>]`, "i"));
    const end = close < 0 ? html.length : start + close;
    if (tag === "script" || tag === "style") {
      out += html.slice(done, start) + (tag === "style" ? inCss : inJs)(html.slice(start, end), from(start));
      done = end;
    }
    tags.lastIndex = end;
  }
  return out + html.slice(done);
}

// Where the first script in the HTML starts, or -1.
export function firstScript(html) {
  const tags = new RegExp(TAG);
  for (let m = tags.exec(html); m; m = tags.exec(html)) if (m[1]?.toLowerCase() === "script") return m.index;
  return -1;
}

// Every path the parts of a Web cell name, links included: for the warnings
// about moves (work.js).
export function pathsOnPage(cell) {
  const found = new Set();
  const visit = (address) => { const path = pathIn(address); if (path) found.add(path); };
  inHtml(cell.source || "", visit);
  inCss(cell.css || "", visit);
  inJs(cell.js || "", visit);
  return found;
}
