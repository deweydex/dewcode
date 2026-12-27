// Which files a notebook's code uses, found by reading it: what a download
// holds and lists as missing, and what a move or a new name would break.

import { test } from "node:test";
import assert from "node:assert/strict";

import { brokenBy, filesOnPage, filesUsed, followed } from "../../app/filesused.js";
import { Tree } from "../../app/tree.js";

// My work from paths: { "Week 3/marks.csv": "words", "Week 3/Lab": [cells] }.
function madeOf(given) {
  let tree = new Tree();
  const bodies = new Map();
  const folderAt = (parts) => parts.reduce((at, name) => {
    const there = tree.childNamed(at, name);
    if (there) return there.id;
    const plan = tree.planNewFolder(at, name);
    tree = tree.after(plan);
    return plan.item.id;
  }, null);
  for (const [path, body] of Object.entries(given)) {
    const parts = path.split("/");
    const name = parts.pop();
    const at = folderAt(parts);
    const plan = typeof body === "string" ? tree.planNewFile(at, name, new TextEncoder().encode(body)) : tree.planNewNotebook({ name, parent: at, cells: body });
    tree = tree.after(plan);
    bodies.set(plan.item.id, typeof body === "string" ? new TextEncoder().encode(body) : body);
  }
  const at = (path) => tree.resolve(path, null);
  return { tree, at, read: async (ids) => new Map(ids.map((id) => [id, bodies.get(id)])), cellsOf: (id) => bodies.get(id) };
}
const python = (source) => ({ kind: "python", source });
const web = (source, css = "", js = "") => ({ kind: "web", source, css, js });

async function usedBy(given, folder, ...cells) {
  const { tree, at, read } = madeOf(given);
  const { used, missing } = await filesUsed(tree, read, cells, folder ? at(folder).id : null);
  return { used: used.map(({ item, how, cell }) => `${tree.pathOf(item.id).slice(6)} ${how} in ${cell}`), missing: missing.map(({ path, cell }) => `${path} in ${cell}`) };
}

test("files are found from the notebook's folder, once each, and with what is done to them", async () => {
  const { used, missing } = await usedBy({ "Week 3/marks.csv": "", "Week 3/data/a.csv": "", "shared.csv": "", "Week 3/out.csv": "", "marks.csv": "" }, "Week 3",
    python("import pandas as pd\ndf = pd.read_csv('marks.csv')\npd.read_csv(\"data/a.csv\")"),
    python("pd.read_csv('../shared.csv'); pd.read_csv('marks.csv')\ndf.to_csv('out.csv')"));
  assert.deepEqual(used, ["Week 3/marks.csv read in 1", "Week 3/data/a.csv read in 1", "shared.csv read in 2", "Week 3/out.csv written in 2"]);
  assert.deepEqual(missing, []);
});

test("what looks like a file and isn't there is listed, unless the code makes it", async () => {
  const { missing } = await usedBy({}, null,
    python("pd.read_csv('marks.csv')\nprint('Hello there. All done')\nopen('new.txt', 'w')\npd.read_csv('https://x.ie/a.csv')\nplt.savefig('plot.png')"),
    python("open('notes.txt')\nopen('marks.csv')"));
  assert.deepEqual(missing, ["marks.csv in 1", "notes.txt in 2"]);
});

test("the code is read as Python reads it", async () => {
  const { used, missing } = await usedBy({ "a.py": "", "b.py": "", "in.csv": "" }, null,
    python("import a; import b\ndf = pd.read_csv('in.csv'); df.to_csv(\n    'out.csv',\n    index=False)\nfor year in range(3):\n    open(f'data/{year}.csv')\n# the file is 'old.csv'\n\"\"\"Words.\nimport c\n\"\"\""));
  assert.deepEqual(used, ["a.py imported in 1", "b.py imported in 1", "in.csv read in 1"]);
  assert.deepEqual(missing, []);
});

test("an imported module comes with what it imports and reads", async () => {
  const { used } = await usedBy({ "W/helper.py": "import other\nTABLE = open('table.csv')", "W/other.py": "import helper", "W/table.csv": "", "W/spare.py": "" }, "W", python("from helper import TABLE"));
  assert.deepEqual(used, ["W/helper.py imported in 1", "W/other.py imported in 1", "W/table.csv read in 1"]);
});

test("a folder imported as a package comes whole", async () => {
  const { used } = await usedBy({ "W/shapes/__init__.py": "from .area import area", "W/shapes/area.py": "", "W/shapes/sub/deep.py": "", "W/other.py": "" }, "W", python("import math, shapes.area as area"));
  assert.deepEqual(used.sort(), ["W/shapes/__init__.py imported in 1", "W/shapes/area.py imported in 1", "W/shapes/sub/deep.py imported in 1"]);
});

test("a Web cell's page is followed through its stylesheets, from where each one is", async () => {
  const { used, missing } = await usedBy({ "Site/css/style.css": "body { background: url(../img/sky.png) } i { background: url(gone.png) }", "Site/img/sky.png": "", "Site/next.html": "<img src=img/sky.png>", "Site/app.js": "fetch('data.json')", "Site/data.json": "" }, "Site",
    web('<link rel="stylesheet" href="css/style.css"><a href="next.html">Next</a><img src="cat.png">', "", "import('app.js')"));
  assert.deepEqual(used.sort(), ["Site/app.js used in 1", "Site/css/style.css used in 1", "Site/data.json used in 1", "Site/img/sky.png used in 1", "Site/next.html linked in 1"]);
  assert.deepEqual(missing.sort(), ["cat.png in 1", "gone.png in 1"]);
});

test("what a page only links to isn't part of the page, unless the page uses it too", async () => {
  const { tree, read } = madeOf({ "next.html": "<img src=sky.png><img src=gone.png><script>fetch('more.json')</script>", "sky.png": "", "more.json": "", "own.json": "" });
  const on = async (...parts) => {
    const { found, missing, names } = await filesOnPage(tree, read, web(...parts), null);
    return { found: found.map(({ item, how }) => `${item.name} ${how}`).sort(), missing: missing.map(({ path }) => path), names: [...names.keys()] };
  };
  assert.deepEqual(await on('<a href="next.html">Next</a>', "", "fetch('own.json'); say('not.there')"),
    { found: ["more.json linked", "next.html linked", "own.json used", "sky.png linked"], missing: [], names: ["own.json"] });
  assert.deepEqual((await on('<a href="next.html">Next</a><img src="sky.png">')).found, ["more.json linked", "next.html linked", "sky.png used"]);
  assert.deepEqual((await on('<a href="next.html">Next</a><iframe src="next.html"></iframe>')).found, ["more.json used", "next.html used", "sky.png used"]);
});

test("what a page can't find is said with the file and the line that name it", async () => {
  const { tree, read } = madeOf({ "style.css": "p { color: red }\nbody { background: url(sky.png) }" });
  const { missing } = await filesOnPage(tree, read, web('<link rel="stylesheet" href="style.css">\n<p>\n<img src="cat.png">'), null);
  assert.deepEqual(missing.map(({ path, part, line }) => [path, part, line]), [["cat.png", "HTML", 3], ["sky.png", "style.css", 2]]);
});

test("a move says which paths it breaks, in which notebook, and nothing when all are still found", () => {
  const { tree, at, cellsOf } = madeOf({
    "W/Lab": [python("import helper\npd.read_csv('marks.csv')"), web("<img src='cat.png'><a href='next.html'>", "p { background: url(cat.png) }", "fetch('pets.json')"), { kind: "text", source: "'marks.csv'" }],
    "W/marks.csv": "", "W/helper.py": "", "W/cat.png": "", "W/next.html": "", "W/pets.json": "", "Else": [python("open('/work/W/marks.csv')")], "Other/x.csv": "",
  });
  const broken = (plan) => brokenBy(tree, tree.after(plan), cellsOf).map(({ notebook, path, name }) => `${notebook}: ${path} (${name})`).sort();
  assert.deepEqual(broken(tree.planMove(at("W/marks.csv").id, at("Other").id)), ["Else: /work/W/marks.csv (marks.csv)", "Lab: marks.csv (marks.csv)"]);
  assert.deepEqual(broken(tree.planRename(at("W/helper.py").id, "tools.py")), ["Lab: helper.py (helper.py)"]);
  assert.deepEqual(broken(tree.planRename(at("W/cat.png").id, "dog.png")), ["Lab: cat.png (cat.png)"]);
  assert.deepEqual(broken(tree.planMove(at("W/Lab.ipynb").id, null)), ["cat.png", "helper.py", "marks.csv", "next.html", "pets.json"].map((name) => `Lab: ${name} (${name})`));
  assert.deepEqual(broken(tree.planMove(at("Other/x.csv").id, null)), []);
  // The folder goes with everything in it: only the full path breaks.
  assert.deepEqual(broken(tree.planRename(at("W").id, "Week 3")), ["Else: /work/W/marks.csv (marks.csv)"]);
});

test("a new name or place goes into the code of the pages, stylesheets and scripts that use it", async () => {
  const { tree, at, read } = madeOf({
    "Site/index.html": '<link rel="stylesheet" href="css/style.css?v=2"><script src="app.js"></script><img src="cat.png"><a href=about.html#top>About</a>',
    "Site/about.html": "<p>No files here, but style.css is a word.</p>",
    "Site/css/style.css": "body { background: url(../cat.png) }",
    "Site/app.js": 'const picture = "cat.png"; const other = "dog.png";',
    "Site/notes.txt": "cat.png",
    "Site/cat.png": "a picture",
    "elsewhere.html": '<img src="Site/cat.png">',
  });
  const now = async (plan) => new Map((await followed(tree, tree.after(plan), read)).map(({ id, bytes }) => [tree.get(id).name, new TextDecoder().decode(bytes)]));

  const cat = await now(tree.planRename(at("Site/cat.png").id, "big cat.png"));
  assert.deepEqual([...cat.keys()].sort(), ["app.js", "elsewhere.html", "index.html", "style.css"]);
  assert.match(cat.get("index.html"), /<img src="big cat.png">/);
  assert.equal(cat.get("style.css"), 'body { background: url("../big cat.png") }');
  assert.equal(cat.get("app.js"), 'const picture = "big cat.png"; const other = "dog.png";');

  assert.match((await now(tree.planRename(at("Site/css").id, "looks"))).get("index.html"), /href="looks\/style.css\?v=2"/);
  assert.match((await now(tree.planRename(at("Site/about.html").id, "us.html"))).get("index.html"), /<a href="us.html#top">/);
  // A stylesheet that moves goes on finding the picture, and its page goes on finding it.
  const moved = await now(tree.planMove(at("Site/css/style.css").id, null));
  assert.match(moved.get("index.html"), /href="\.\.\/style.css\?v=2"/);
  assert.equal(moved.get("style.css"), 'body { background: url("Site/cat.png") }');
  // A name that would end the string it stands in is left for the student.
  assert.equal((await now(tree.planRename(at("Site/cat.png").id, "the cat's.png"))).has("app.js"), false);
  // The whole website somewhere else: only what is outside it looks for it anew.
  assert.deepEqual([...(await now(tree.planRename(at("Site").id, "Web"))).keys()], ["elsewhere.html"]);
});
