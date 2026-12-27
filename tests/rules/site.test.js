// Which files make a website, and which website a file belongs to.

import { test } from "node:test";
import assert from "node:assert/strict";

import { looseNames, readCode } from "../../app/pagecode.js";
import { barePage, filesOfPage, lineFor, NEW_SITE, pageFor, SMALL_PAGE, wholeSite } from "../../app/site.js";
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

test("a new website's files open together before a line joins them, and other pages keep theirs", async () => {
  const blank = madeOf(Object.fromEntries(NEW_SITE.map((name) => [`My website/${name}`, ""])));
  const { files, unused } = await wholeSite(blank.tree, blank.read, blank.id("My website/index.html"));
  assert.deepEqual(files.map(({ name }) => name), NEW_SITE);
  assert.deepEqual([...unused].sort(), files.slice(1).map((item) => item.id).sort());
  assert.equal(await pageFor(blank.tree, blank.read, blank.id("My website/script.js")), files[0].id);

  const two = madeOf({ "index.html": '<link rel="stylesheet" href="one.css">', "one.css": "", "new.js": "", "other.html": '<link rel="stylesheet" href="other.css">', "other.css": "" });
  const names = async (page) => (await wholeSite(two.tree, two.read, two.id(page))).files.map(({ name }) => name);
  assert.deepEqual(await names("index.html"), ["index.html", "one.css", "new.js"]);
  assert.deepEqual(await names("other.html"), ["other.html", "other.css"]);
  // A folder full of scripts is no website of its one page.
  const many = madeOf({ "report.html": "", ...Object.fromEntries("abcdef".split("").map((name) => [`${name}.js`, ""])) });
  assert.equal(await pageFor(many.tree, many.read, many.id("a.js")), null);
});

test("the small page to start from is three files that find each other, with no name left loose", async () => {
  const { tree, id, read } = madeOf(SMALL_PAGE);
  assert.deepEqual((await filesOfPage(tree, read, id("index.html"))).map(({ name }) => name), NEW_SITE);
  const parts = NEW_SITE.map((name, i) => ({ id: name, text: SMALL_PAGE[name], read: readCode(["html", "css", "javascript"][i], SMALL_PAGE[name]) }));
  assert.deepEqual(looseNames([parts[0].read], parts), []);
});

test("the line that uses a file goes where such a line belongs", () => {
  const added = (text, path) => { const { from, insert } = lineFor(path, text, readCode("html", text).things); return text.slice(0, from) + insert + text.slice(from); };
  assert.equal(added(added(barePage([], []), "style.css"), "script.js"), barePage(["style.css"], ["script.js"]));
  const [style, script] = ['<link rel="stylesheet" href="look.css">', '<script src="go.js"></script>'];
  assert.equal(added("<h1>Hi</h1>", "look.css"), `${style}\n<h1>Hi</h1>`);
  assert.equal(added("", "100% me & you #1.css"), '<link rel="stylesheet" href="100%25 me &amp; you %231.css">\n');
  assert.equal(added("<h1>Hi</h1>", "go.js"), `<h1>Hi</h1>\n${script}\n`);
  assert.equal(added("<!doctype html>\n<p>Hi</p>\n", "look.css"), `<!doctype html>\n${style}\n<p>Hi</p>\n`);
  assert.equal(added("<head><title>x</title></head><body><p>Hi</p></body>", "look.css"), `<head><title>x</title>${style}</head><body><p>Hi</p></body>`);
});
