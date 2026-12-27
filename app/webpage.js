// The page a Web cell makes, from its three parts: HTML, CSS and
// JavaScript. The same page is drawn under the cell, downloaded as one
// index.html or as separate files, and shown in the .html copy. The files in
// My work it uses come from pagefiles.js, already in the parts given here.

import { pathIn, useOf, inSet, inCss, firstScript } from "./addresses.js";

const isDocument = (html) => /<html[\s>]/i.test(html);

// Keeps a part from closing the element it is placed in.
export const inStyle = (css) => css.replace(/<\/style/gi, "<\\/style");
export const inScript = (js) => js.replace(/<\/script/gi, "<\\/script");

// A cell's HTML is usually the inside of <body>. A student who writes a
// whole page, <html> and all, gets their page with the CSS and JavaScript
// put where they belong in it. first is what must run before any script of
// the student's; it goes no earlier, so their <meta charset> stays near the
// top, where a browser looks for it.
function assemble(html, { first = "", head = "", foot = "", title = "" }) {
  if (isDocument(html)) {
    let page = html;
    const at = first ? firstScript(page) : -1;
    if (at >= 0) page = page.slice(0, at) + first + page.slice(at);
    const top = at >= 0 ? head : first + head;
    page = /<\/head>/i.test(page) ? page.replace(/<\/head>/i, () => `${top}</head>`) : page.replace(/<html[^>]*>/i, (m) => `${m}<head>${top}</head>`);
    page = /<\/body>/i.test(page) ? page.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => `${foot}</body>`) : `${page}${foot}`;
    return /^\s*<!doctype/i.test(page) ? page : `<!doctype html>\n${page}`;
  }
  const titled = title ? `\n<title>${title.replace(/[<&]/g, (c) => (c === "<" ? "&lt;" : "&amp;"))}</title>` : "";
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">${titled}\n${first}${head}\n</head>\n<body>\n${html}\n${foot}\n</body>\n</html>\n`;
}

// The page's name: its <title>, else its first heading, else the name given.
export function pageTitle(cell, fallback) {
  const m = (cell.source || "").match(/<title[^>]*>([\s\S]*?)<\/title>/i) || (cell.source || "").match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
  const text = m ? m[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() : "";
  return text || fallback;
}

const styled = (cell) => (cell.css?.trim() ? `<style>\n${inStyle(cell.css)}\n</style>` : "");
const scripted = (cell) => (cell.js?.trim() ? `<script>\n${inScript(cell.js)}\n</script>` : "");

// ------------------------------------------------------------ files for its JavaScript

// Runs inside the page, ahead of the student's code, so it is written out as
// its own source and uses nothing from outside but what it is given. A name
// JavaScript hands to fetch(), XMLHttpRequest, .src and the like, or puts in
// the page as HTML or CSS, is looked up in the files the page was given, and
// the file goes in its place. Asked again, the page still says cat.png, as it
// would on a website. tell, when given, hears of a name that isn't there;
// without it such a name is left for the browser.
function giveFiles({ pathIn, useOf, inSet, inCss }, files, list, tell) {
  const names = new Map(list);
  // The file's address, null when there is none, undefined for a web address.
  const find = (address) => {
    const written = String(address);
    const path = pathIn(written);
    if (path === null) return undefined;
    const at = names.get(written) ?? names.get(path);
    if (at === undefined) { tell?.({ kind: "missing", path }); return null; }
    return `${files[at][0]};name=${encodeURIComponent(written).replace(/'/g, "%27")}${files[at][1]}${(/#.*/.exec(written) || [""])[0]}`;
  };
  const swap = (address) => { const url = find(address); return url === null && tell ? `data:text/plain;name=${encodeURIComponent(address)},` : url || address; };
  const asWritten = (value) => {
    const m = typeof value === "string" && /^data:[^,]*;name=([^;,]*)/.exec(value.slice(0, 2000));
    return m ? decodeURIComponent(m[1]) : null;
  };

  const ask = window.fetch;
  window.fetch = (what, how) => {
    const url = typeof what === "string" ? find(what) : undefined;
    // As a website answers for a file it doesn't have.
    if (url === null && tell) return Promise.resolve(new Response("", { status: 404, statusText: "Not Found" }));
    return ask(url || what, how);
  };
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) { return open.call(this, method, find(url) || url, ...rest); };
  window.Audio = new Proxy(window.Audio, { construct: (Audio, [src, ...rest], as) => Reflect.construct(Audio, src === undefined ? [] : [swap(src), ...rest], as) });

  for (const [type, property] of [["Image", "src"], ["Media", "src"], ["Source", "src"], ["Script", "src"], ["IFrame", "src"], ["Input", "src"], ["Embed", "src"], ["Track", "src"], ["Video", "poster"], ["Object", "data"], ["Link", "href"]]) {
    const thing = window[`HTML${type}Element`]?.prototype;
    const was = thing && Object.getOwnPropertyDescriptor(thing, property);
    if (!was?.set) continue;
    Object.defineProperty(thing, property, {
      ...was,
      set(value) { was.set.call(this, swap(value)); },
      get() {
        const value = was.get.call(this);
        const written = asWritten(value);
        try { return written === null ? value : new URL(written, document.baseURI).href; } catch { return written; }
      },
    });
  }
  const set = Element.prototype.setAttribute;
  const get = Element.prototype.getAttribute;
  const right = (element, name, value) => {
    if (name === "srcset") return inSet(value, (address) => swap(address));
    if (name === "style") return inCss(value, (address) => swap(address));
    return useOf(element.localName, name, get.call(element, "rel")) === "file" ? swap(value) : value;
  };
  Element.prototype.setAttribute = function (name, value) { set.call(this, name, right(this, String(name).toLowerCase(), String(value))); };
  Element.prototype.getAttribute = function (name) { const value = get.call(this, name); return asWritten(value) ?? value; };

  // What arrives as HTML (innerHTML, insertAdjacentHTML), and what goes in a
  // style (box.style.backgroundImage).
  const HOLDS = ["src", "srcset", "href", "xlink:href", "poster", "data", "background", "style"];
  const tidy = (element) => {
    for (const name of HOLDS) {
      const value = get.call(element, name);
      const put = value && right(element, name, value);
      if (put && put !== value) set.call(element, name, put);
    }
    if (element.localName !== "style") return;
    const css = inCss(element.textContent, (address) => swap(address));
    if (css !== element.textContent) element.textContent = css;
  };
  new MutationObserver((changes) => {
    for (const { type, target, addedNodes } of changes) {
      if (type === "attributes" || target.localName === "style") tidy(target);
      else for (const node of addedNodes) if (node.nodeType === 1) for (const element of [node, ...node.querySelectorAll("*")]) tidy(element);
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] });
}

// giveFiles as text, with what it is given.
const TOOLS = `{ ${[pathIn, useOf, inSet, inCss].map((f) => `${f.name}: ${f}`).join(",\n")} }`;
const giving = (page, tell) => `(${giveFiles})(${TOOLS},\n${JSON.stringify(page.files).replace(/</g, "\\u003c")},\n${JSON.stringify(page.names).replace(/</g, "\\u003c")}, ${tell});`;

// ------------------------------------------------------------ the page as files

// One file: the CSS and JavaScript inside the page, and the files it uses.
// page: the cell with its files filled in (filledIn in pagefiles.js).
export function onePage(page, title) {
  const first = page.names?.length ? `<script>\n// The files the script below asks for, kept inside this page.\n${giving(page, "null")}\n</script>\n` : "";
  return assemble(page.source || "", { first, head: styled(page), foot: scripted(page), title });
}

// The page as the .html copy of a notebook shows it, where no script runs.
export const stillPage = (page) => assemble(page.source || "", { head: styled(page) });

// Separate files, linked the way a site keeps them: [{ name, text }]. taken:
// names, in small letters, that files the page uses have beside it, so a
// student's own style.css stays and the CSS tab's goes by style-2.css. name:
// what the page is called already, being a file with files of its own.
// A browser won't let a page opened from a folder read other files with
// fetch(), so copies of those its JavaScript names (page.files) go in a
// script, which is used only then.
export function siteFiles(page, title, taken = new Set(), name = null) {
  const free = (name) => { let n = 1; let as = name; while (taken.has(as)) as = name.replace(".", `-${++n}.`); return as; };
  const out = [{ name: name ?? free("index.html"), text: "" }];
  const add = (name, text) => {
    const as = free(name);
    if (as !== name && !text.trim()) return null;
    out.push({ name: as, text: `${text.replace(/\s+$/, "")}\n` });
    return as;
  };
  const style = name === null && add("style.css", page.css || "");
  const script = name === null && add("script.js", page.js || "");
  const copies = page.names?.length && add("files.js", `// Copies of the files this page's JavaScript reads.
// A browser won't let a page opened from a folder read other files, so then the
// page reads these. On a website it reads the files themselves, and this script
// does nothing: it can be deleted there, with its line in the page.
if (location.protocol === "file:") ${giving(page, "null")}`);
  out[0].text = assemble(page.source || "", {
    first: copies ? `<script src="${copies}"></script>\n` : "",
    head: style ? `<link rel="stylesheet" href="${style}">` : "",
    foot: script ? `<script src="${script}"></script>` : "", title,
  });
  return out;
}

// ------------------------------------------------------------ the page drawn here

// Drawn in a sandboxed frame. A small script ahead of the student's passes on
// what the page prints with console.log and any error, so they show under it. A link would take
// the frame somewhere it can't show: one to a place in the page goes there,
// and any other is said under the page.
function reports(line, own) {
  const send = (m) => parent.postMessage({ dcweb: 1, ...m }, "*");
  const show = (v) => { if (typeof v === "string") return v; try { return JSON.stringify(v) ?? String(v); } catch { return String(v); } };
  for (const level of ["log", "info", "warn", "error"]) {
    const print = console[level];
    console[level] = (...a) => { send({ kind: "log", name: level === "log" || level === "info" ? "stdout" : "stderr", text: `${a.map(show).join(" ")}\n` }); print.apply(console, a); };
  }
  // line is where the student's JavaScript starts, so an error in it is
  // counted from its own first line; one in a file is counted from the file's.
  // own is for a page that is a file: its name, and how many lines dewcode has
  // put before those that hold its scripts.
  addEventListener("error", (e) => {
    const file = /^data:[^,]*;name=([^;,]*)/.exec((e.filename || "").slice(0, 2000));
    const elsewhere = !file && /\.m?js([?#]|$)/.test(e.filename);
    const where = file ? ` (${decodeURIComponent(file[1])}, line ${e.lineno})`
      : elsewhere || !e.lineno ? ""
      : own ? ` (${own.name}, line ${e.lineno - own.before})`
      : e.lineno >= line ? ` (JavaScript, line ${e.lineno - line + 1})` : "";
    send({ kind: "error", text: String(e.message || e.error).replace(/^Uncaught /, "") + where });
  });
  addEventListener("unhandledrejection", (e) => send({ kind: "error", text: String(e.reason) }));
  addEventListener("click", (e) => {
    const link = e.target.closest?.("a[href], area[href]");
    const to = link?.getAttribute("href") ?? "";
    if (!link || e.defaultPrevented || /^(javascript|mailto|tel):/i.test(to)) return;
    e.preventDefault();
    if (!to.startsWith("#")) { send({ kind: "link", to }); return; }
    const id = decodeURIComponent(to.slice(1));
    (id && (document.getElementById(id) || document.getElementsByName(id)[0]) || document.documentElement).scrollIntoView();
  });
}

// The page's line to dewcode, for stuck.js. What a page says with
// window.postMessage waits until its script is done; what goes down this line
// arrives at once.
function linkUp() {
  const { port1: line, port2 } = new MessageChannel();
  parent.postMessage({ dcweb: 1, kind: "line" }, "*", [port2]);
  line.onmessage = () => line.postMessage("here");
  for (const name of ["alert", "confirm", "prompt", "print"]) {
    const wait = window[name];
    window[name] = (...given) => { line.postMessage("asking"); try { return wait.apply(window, given); } finally { line.postMessage("asked"); } };
  }
  addEventListener("load", () => setTimeout(() => line.postMessage("ready")));
  // The line itself goes by window.postMessage, so it has to be on its way
  // before a script of the student's can hold the page up. The browser stops
  // reading the page to fetch this empty script, and the line goes meanwhile.
  document.write(`<script src="${URL.createObjectURL(new Blob([""], { type: "text/javascript" }))}"></${"script"}>`);
}
const LINK = `<script>(${linkUp})();</script>`;

// page: the cell with its files filled in. In a tab of its own the page has
// its title, and keeps its own height. name: what the page is called, for one
// that is a file. first: a script of dewcode's own to run before all others.
// style: attributes for the <style> of a cell's CSS, which is there then with
// nothing in it too, so that it can be given some while the page runs.
export function framePage(page, title = "", { name = "", first = "", style = "" } = {}) {
  const gives = giving(page, '(m) => parent.postMessage({ dcweb: 1, ...m }, "*")');
  const js = page.js?.trim() ? inScript(page.js) : null;
  // Where the student's script starts is known once the rest is put together;
  // filling in the number adds no lines.
  const mark = (name) => `\u0000DEWCODE-${name}\u0000`;
  const before = `${LINK}${first && `<script>${first}</script>`}<script>(${reports})(${mark("LINE")}, ${mark("OWN")});\n${gives}</script>`;
  const drawn = assemble(page.source || "", {
    first: before,
    head: page.css || style ? `<style${style}>${inStyle(page.css || "")}</style>` : "",
    foot: js === null ? "" : `<script>${mark("JS")}</script>`, title,
  });
  const [top, after = ""] = drawn.split(mark("JS"));
  const line = js === null ? "Infinity" : top.split("\n").length;
  const own = name ? { name, before: linesPutBefore(page.source || "", before, drawn) } : null;
  return top.replace(mark("LINE"), line).replace(mark("OWN"), () => JSON.stringify(own).replace(/</g, "\\u003c")) + (js ?? "") + after;
}

// How many lines come before a script of the page's own that aren't its own.
function linesPutBefore(source, first, drawn) {
  const lines = (text) => text.split("\n").length - 1;
  if (!isDocument(source)) return lines(drawn.slice(0, drawn.indexOf(source)));
  return lines(first) + (/^\s*<!doctype/i.test(source) ? 0 : 1);
}
