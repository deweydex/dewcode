// Which files make a website: a page, the stylesheets that say how it looks and
// the scripts that say what it does. dewcode opens them together (sitepage.js),
// whichever of them was pressed.
//
// tree is My work (tree.js), and bytesFor(ids) gives what files hold.

import { endingOf, typeOf } from "./files.js";
import { filesOnPage } from "./filesused.js";

export const isPage = (name) => /^html?$/.test(endingOf(name));
const isStyle = (item) => typeOf(item.name) === "text/css";
const isScript = (item) => typeOf(item.name) === "text/javascript";

// Past this a page is opened as a file of words, with nothing drawn beside it.
export const SITE_MOST = 2 * 1024 * 1024;
const PAGES_MOST = 40;   // how many pages are read to find the one that uses a file

// The files a page is made of, as items: itself, its stylesheets, then its
// scripts, each in the order the page names them.
export async function filesOfPage(tree, bytesFor, id) {
  const page = tree.get(id);
  const source = new TextDecoder().decode((await bytesFor([id])).get(id));
  const { found } = await filesOnPage(tree, bytesFor, { source }, page.parent);
  const used = found.filter(({ item, how }) => how === "used" && item.id !== id).map(({ item }) => item);
  return [page, ...used.filter(isStyle), ...used.filter(isScript)];
}

// All that opens with a page: those, and the stylesheets and scripts beside it
// that no page uses yet, so that the student can write the line that joins them.
// A folder's index.html takes these, or its only page; many of them are no
// website of one page. Gives { files, unused }, unused being a set of their ids.
const FEW = 4;
export async function wholeSite(tree, bytesFor, id) {
  const [page, ...used] = await filesOfPage(tree, bytesFor, id);
  const pages = pagesIn(tree, page.parent);
  let unused = [];
  if (pages[0]?.id === id && (pages.length === 1 || isIndex(page))) {
    const without = (taken) => (item) => !taken.some((one) => one.id === item.id);
    unused = tree.childrenOf(page.parent).filter((item) => item.kind === "file" && (isStyle(item) || isScript(item)) && (item.size || 0) <= SITE_MOST).filter(without(used));
    for (const other of unused.length ? pages.slice(1, PAGES_MOST) : []) unused = unused.filter(without(await filesOfPage(tree, bytesFor, other.id)));
    if (unused.length > FEW) unused = [];
  }
  const all = [...used, ...unused];
  return { files: [page, ...all.filter(isStyle), ...all.filter(isScript)], unused: new Set(unused.map((item) => item.id)) };
}

// The page to open a file with: itself, for a page; for a stylesheet or a
// script the nearest that uses it, index.html before the others, from the
// file's own folder and then each one around that, or else the page it is
// beside, as above. Its id, or null for a file that is opened alone.
export async function pageFor(tree, bytesFor, id) {
  const item = tree.get(id);
  if (item?.kind !== "file") return null;
  if (isPage(item.name)) return (item.size || 0) <= SITE_MOST ? id : null;
  if (!isStyle(item) && !isScript(item)) return null;
  let looked = 0;
  for (let folder = item.parent; ; folder = tree.get(folder)?.parent ?? null) {
    for (const page of pagesIn(tree, folder)) {
      if (++looked > PAGES_MOST) return null;
      if ((await filesOfPage(tree, bytesFor, page.id)).some((one) => one.id === id)) return page.id;
    }
    if (folder === null) break;
  }
  const [beside] = pagesIn(tree, item.parent);
  return beside && (await wholeSite(tree, bytesFor, beside.id)).files.some((one) => one.id === id) ? beside.id : null;
}

const isIndex = (page) => /^index\./i.test(page.name);

// The pages in a folder, index.html first.
export function pagesIn(tree, folder) {
  const pages = tree.childrenOf(folder).filter((item) => item.kind === "file" && isPage(item.name) && (item.size || 0) <= SITE_MOST);
  const index = pages.filter(isIndex);
  return [...index, ...pages.filter((page) => !index.includes(page))];
}

// ------------------------------------------------------------------ a new one

// What a new website has, with nothing in them.
export const NEW_SITE = ["index.html", "style.css", "script.js"];

const inAttribute = (path) => path.replace(/[%?#"]/g, encodeURIComponent).replaceAll("&", "&amp;");
const styleLine = (path) => `<link rel="stylesheet" href="${inAttribute(path)}">`;
const scriptLine = (path) => `<script src="${inAttribute(path)}"></script>`;

// The lines that every page starts with, using these files.
export const barePage = (styles, scripts, inside = "  ") => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>My website</title>
${styles.map((path) => `  ${styleLine(path)}\n`).join("")}</head>
<body>
${inside}

${scripts.map((path) => `  ${scriptLine(path)}\n`).join("")}</body>
</html>
`;

// Where the line that uses a stylesheet or a script goes in a page, and the
// line: { from, insert }. things are what readCode found in the page.
export function lineFor(path, text, things) {
  const forScript = isScript({ name: path });
  const line = forScript ? scriptLine(path) : styleLine(path);
  const holder = things.find(({ tag }) => tag === (forScript ? "body" : "head"));
  if (holder && holder.close < holder.to) {
    const start = text.lastIndexOf("\n", holder.close - 1) + 1;
    const before = text.slice(start, holder.close);
    return start < holder.head || before.trim() ? { from: holder.close, insert: line } : { from: start, insert: `${before}  ${line}\n` };
  }
  if (forScript) return { from: text.length, insert: `${!text || text.endsWith("\n") ? "" : "\n"}${line}\n` };
  const [{ length }] = /^(\s*<!doctype[^>]*>[ \t]*\n?)?(\s*<html[^>]*>[ \t]*\n?)?/i.exec(text);
  return { from: length, insert: `${length && text[length - 1] !== "\n" ? "\n" : ""}${line}\n` };
}

// A small page that works, to be changed into the student's own: what goes in
// each of the three files.
export const SMALL_PAGE = {
  "index.html": barePage(["style.css"], ["script.js"], `  <h1>Hello!</h1>
  <p>This is my first website. What would you like to say here?</p>

  <button id="wave">Wave</button>
  <p id="answer"></p>`),
  "style.css": `/* How the page looks. Press a number or a colour to change it with a slider. */

body {
  max-width: 600px;
  margin: 40px auto;
  padding: 0 20px;
  font-family: Georgia, serif;
  font-size: 20px;
  color: #1b2440;
  background: #fdf6e3;
}

h1 {
  font-size: 60px;
  color: teal;
}

button {
  padding: 12px 24px;
  font-size: 20px;
  color: white;
  background: teal;
  border: none;
  border-radius: 8px;
}
`,
  "script.js": `// What the page does. This finds the button and the empty paragraph in index.html.
const button = document.querySelector("#wave");
const answer = document.querySelector("#answer");

let waves = 0;

// Each press of the button runs the lines between { and }.
button.addEventListener("click", () => {
  waves = waves + 1;
  answer.textContent = "Waves so far: " + waves;
});
`,
};
