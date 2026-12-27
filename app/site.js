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

// The page to open a file with: itself, for a page; for a stylesheet or a
// script the nearest that uses it, index.html before the others, from the
// file's own folder and then each one around that. Its id, or null for a file
// that is opened alone.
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
    if (folder === null) return null;
  }
}

// The pages in a folder, index.html first.
export function pagesIn(tree, folder) {
  const pages = tree.childrenOf(folder).filter((item) => item.kind === "file" && isPage(item.name) && (item.size || 0) <= SITE_MOST);
  const index = pages.filter((page) => /^index\./i.test(page.name));
  return [...index, ...pages.filter((page) => !index.includes(page))];
}

// ------------------------------------------------------------------ a new one

// Three files, joined and working, for a website that starts here.
export const NEW_SITE = [
  ["index.html", `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>My website</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <h1>Hello!</h1>
  <p>This is my first website. What would you like to say here?</p>

  <button id="wave">Wave</button>
  <p id="answer"></p>

  <script src="script.js"></script>
</body>
</html>
`],
  ["style.css", `/* How the page looks. Press a number or a colour to change it with a slider. */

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
`],
  ["script.js", `// What the page does. This finds the button and the empty paragraph in index.html.
const button = document.querySelector("#wave");
const answer = document.querySelector("#answer");

let waves = 0;

// Each press of the button runs the lines between { and }.
button.addEventListener("click", () => {
  waves = waves + 1;
  answer.textContent = "Waves so far: " + waves;
});
`],
];
