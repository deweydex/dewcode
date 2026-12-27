// Which files make a website, and which website a file belongs to.

import { test } from "node:test";
import assert from "node:assert/strict";

import { looseNames, readCode } from "../../app/pagecode.js";
import { filesOfPage, NEW_SITE, pageFor } from "../../app/site.js";
import { joinPlans, Tree } from "../../app/tree.js";

// My work from paths: { "Site/css/style.css": "words" }.
function madeOf(given) {
  let tree = new Tree();
  const bodies = new Map();
  for (const [path, words] of Object.entries(given)) {
    const parts = path.split("/");
    const name = parts.pop();
    let folder = null;
    for (const part of parts) {
      let there = tree.childNamed(folder, part);
      if (!there) { const plan = tree.planNewFolder(folder, part); tree = tree.after(plan); there = plan.item; }
      folder = there.id;
    }
    const plan = tree.planNewFile(folder, name, new TextEncoder().encode(words));
    tree = tree.after(joinPlans(plan));
    bodies.set(plan.item.id, new TextEncoder().encode(words));
  }
  const id = (path) => tree.resolve(path, null).id;
  return { tree, id, read: async (ids) => new Map(ids.map((one) => [one, bodies.get(one)])) };
}

const SITE = {
  "Site/about.html": '<link rel="stylesheet" href="css/style.css"><script src="js/about.js"></script>',
  "Site/index.html": '<script src="js/app.js"></script><link rel="stylesheet" href="css/style.css"><img src="cat.png"><a href="about.html">About</a>',
  "Site/css/style.css": "h1 { color: teal; }",
  "Site/css/unused.css": "h1 { color: red; }",
  "Site/js/app.js": "1",
  "Site/js/about.js": "2",
  "Site/cat.png": "",
  "notes.txt": "",
};

test("a page's stylesheets and scripts go with it, and its pictures and links don't", async () => {
  const { tree, id, read } = madeOf(SITE);
  const names = (await filesOfPage(tree, read, id("Site/index.html"))).map(({ name }) => name);
  assert.deepEqual(names, ["index.html", "style.css", "app.js"]);
});

test("a stylesheet or a script opens with the page that uses it, index.html before others", async () => {
  const { tree, id, read } = madeOf(SITE);
  assert.equal(await pageFor(tree, read, id("Site/css/style.css")), id("Site/index.html"));
  assert.equal(await pageFor(tree, read, id("Site/js/about.js")), id("Site/about.html"));
  assert.equal(await pageFor(tree, read, id("Site/about.html")), id("Site/about.html"));
  // Nothing uses these, so they open alone.
  for (const alone of ["Site/css/unused.css", "Site/cat.png", "notes.txt"]) assert.equal(await pageFor(tree, read, id(alone)), null, alone);
});

test("a new website is three files that find each other, with no name left loose", async () => {
  const { tree, id, read } = madeOf(Object.fromEntries(NEW_SITE.map(([name, text]) => [`My website/${name}`, text])));
  const files = await filesOfPage(tree, read, id("My website/index.html"));
  assert.deepEqual(files.map(({ name }) => name), NEW_SITE.map(([name]) => name));
  const parts = NEW_SITE.map(([name, text], i) => ({ id: name, text, read: readCode(["html", "css", "javascript"][i], text) }));
  assert.deepEqual(looseNames([parts[0].read], parts), []);
});
