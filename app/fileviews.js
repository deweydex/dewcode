// A file as it is looked at, and not as it is written: a table's rows and
// columns, the words of a Markdown file, a picture, a sound or a film, and
// what is said of a file that can't be shown. filepage.js puts one of them on
// its page; app/files.js says which a file has.
//
//   const views = fileViews({ id, downloadButton });
//   body.replaceChildren(...views.show({ name, kind, bytes, text }));
//   views.letGo();   // the page is drawn again, or left
//
// id              the file
// downloadButton  makes a button that downloads it
// name, bytes     what it is called and holds now
// kind            what kindOf() in files.js says of it
// text            its words, or null for a file that isn't words
// codeReads       whether code can read it, for one that can't be shown

import { getContent } from "./store.js";
import { renderMarkdown, typeset } from "./markdown.js";
import * as work from "./work.js";
import { bytesToBase64 } from "./formats.js";
import { SEPARATORS, isNumber, kindOf, readTable, separatorOf } from "./files.js";
import { count, number, sizeWords } from "./words.js";
import { el } from "./ui.js";

const TABLE_MOST = 40_000_000;   // the most read through to count a table's rows
const TABLE_START = 5_000_000;   // how much of a longer one is read
const ROWS = 300;
const COLUMNS = 100;

export function fileViews({ id, downloadButton }) {
  // Addresses for bytes, let go when the page is drawn again or left. A drawing
  // is its own address: at one of dewcode's, opened in a tab, a script in it
  // could read My work.
  const urls = [];
  let drawing = 0;   // which drawing of the page this is, for what arrives late
  function urlOf(bytes, type) {
    if (type === "image/svg+xml") return `data:${type};base64,${bytesToBase64(bytes)}`;
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    urls.push(url);
    return url;
  }
  function letGo() {
    drawing++;
    while (urls.length) URL.revokeObjectURL(urls.pop());
  }

  const VIEWS = { table, words, picture, sound: player("audio"), film: player("video") };
  function show(file) {
    const { view } = file.kind;
    const unreadable = file.text === null && (view === "table" || view === "words");   // a .csv that isn't text
    return (!unreadable && VIEWS[view] || nothingToSee)(file);
  }

  function table({ name, bytes, text }) {
    const whole = text.length <= TABLE_MOST;
    const separator = separatorOf(text, name);
    const { headings, rows, total, unclosed, columns: all } = readTable(whole ? text : text.slice(0, TABLE_START), separator, ROWS);
    const columns = Math.min(all, COLUMNS);
    const right = Array.from({ length: columns }, (_, i) => { const cells = rows.map((r) => r[i] ?? "").filter((c) => c.trim()); return cells.length > 0 && cells.every(isNumber); });
    const cells = (row, tag) => Array.from({ length: columns }, (_, i) => el(tag, { class: right[i] ? "number" : undefined, scope: tag === "th" ? "col" : undefined }, row[i] ?? ""));
    const size = !whole ? `The first ${number(rows.length)} rows. The file is ${sizeWords(bytes.byteLength)}, too long to count the rest here.`
      : `${count(total, "row")} and ${count(all, "column")}${total > rows.length ? `. The first ${number(rows.length)} rows are shown` : ""}${all > columns ? `, and the first ${columns} columns` : ""}.`;
    const extra = [separator !== "," ? `Its cells are separated by ${SEPARATORS[separator]}.` : "",
      unclosed ? `A quotation mark on line ${number(unclosed)} is never closed, so everything after it is one cell.` : ""].filter(Boolean).join(" ");
    return [el("p", { class: "file-size" }, size, extra ? ` ${extra}` : ""),
      el("div", { class: "file-table", tabindex: "0", role: "region", "aria-label": `${name} as a table` },
        el("table", {}, el("thead", {}, el("tr", {}, ...cells(headings, "th"))), el("tbody", {}, ...rows.map((row) => el("tr", {}, ...cells(row, "td"))))))];
  }

  // Markdown as it reads. A picture or a link that names something in My work,
  // by its path from this file, finds it.
  function words({ text }) {
    const mine = drawing;
    const written = renderMarkdown(text);
    const named = (address) => {
      if (!address || /^([a-z][a-z\d+.-]*:|\/\/|#)/i.test(address)) return null;
      let path = address.replace(/[?#].*$/, "");
      try { path = decodeURIComponent(path); } catch { /* as it is written */ }
      return work.tree.resolve(path, work.tree.get(id)?.parent ?? null);
    };
    for (const image of written.querySelectorAll("img[src]")) {
      const found = named(image.getAttribute("src"));
      if (!found || !kindOf(found.name).mime) continue;
      image.removeAttribute("src");
      getContent(found.id).then((bytes) => { if (bytes && mine === drawing) image.src = urlOf(bytes, kindOf(found.name).mime); }).catch(() => {});
    }
    for (const link of written.querySelectorAll("a[href]")) {
      const found = named(link.getAttribute("href"));
      if (!found || found.kind === "folder") continue;
      link.setAttribute("href", `#/${found.kind === "notebook" ? "n" : "f"}/${found.id}`);
      link.removeAttribute("target");
    }
    const prose = el("div", { class: "cell-prose" }, written);
    typeset(prose);
    return [prose];
  }

  function picture({ name, kind, bytes }) {
    const size = el("p", { class: "file-size" }, sizeWords(bytes.byteLength));
    const image = el("img", { alt: name });
    const frame = el("div", { class: "file-picture" }, image);
    image.addEventListener("load", () => {
      if (image.naturalWidth) size.textContent = `${number(image.naturalWidth)} × ${number(image.naturalHeight)} pixels, ${sizeWords(bytes.byteLength)}`;
    });
    image.addEventListener("error", () => { frame.replaceWith(el("p", { class: "file-note" }, `${name} can't be shown: what is in it isn't a picture this browser can read. `, downloadButton())); });
    image.src = urlOf(bytes, kind.mime);
    return [size, frame];
  }

  function player(tag) {
    return ({ name, kind, bytes }) => [el("div", { class: "file-play" }, el("p", { class: "file-size" }, sizeWords(bytes.byteLength)),
      el(tag, { controls: "", "aria-label": name, src: urlOf(bytes, kind.mime) }))];
  }

  function nothingToSee({ kind, bytes, codeReads }) {
    const what = kind.other ? `${kind.other}, ${sizeWords(bytes.byteLength)}. dewcode can't show what is inside it${codeReads ? ", but code can read it" : ""}.`
      : `This file isn't text (${sizeWords(bytes.byteLength)}), so there is nothing to read here.`;
    return [el("p", { class: "file-note" }, what, " ", downloadButton())];
  }

  return { show, letGo };
}
