// What is added from the computer: which folders and files a .zip or a folder
// becomes, when an .ipynb is a notebook and what it is called, and where the
// files packed inside one go.

import { test } from "node:test";
import assert from "node:assert/strict";

import { JUNK, thingsIn, readThing, planAdd, planExample, addedWords } from "../../app/adding.js";
import { toPackedIpynb } from "../../app/formats.js";
import { Tree } from "../../app/tree.js";

const bytes = (text) => new TextEncoder().encode(text);
const words = (body) => new TextDecoder().decode(body);
const file = (path, text = "x") => ({ path, bytes: bytes(text) });
const notebook = (name, packed = {}) => bytes(JSON.stringify(toPackedIpynb(
  { name, cells: [{ id: "a", kind: "python", source: "print(1)" }] },
  Object.entries(packed).map(([path, text]) => ({ path, bytes: bytes(text) })),
)));

// Every path a tree holds, a folder's with a / at the end.
const paths = (tree) => tree.inside(null).map((item) => tree.pathOf(item.id).slice(6) + (item.kind === "folder" ? "/" : "")).sort();
const add = (tree, thing, folder = null, over = null) => tree.after(planAdd(tree, readThing(thing), folder, over));
const shape = (things) => things.map((thing) => (thing.entries ? [thing.name, thing.entries.map((entry) => entry.parts.join("/"))] : thing.name));

test("what a computer makes for itself is told from someone's work", () => {
  for (const name of [".git", ".DS_Store", "~$essay.docx", "__MACOSX", "__pycache__", "node_modules", "Thumbs.db", "desktop.ini", "Lab.ipynb.crswap", "half.crdownload", "x.tmp"]) assert.ok(JUNK(name), name);
  for (const name of ["Lab.ipynb", "marks.csv", "tmp", "thumbs", "my.node_modules", "a~$b.txt"]) assert.ok(!JUNK(name), name);
});

test("a .zip or a folder gives the one folder it holds, without what the computer made for itself", () => {
  const { things, left } = thingsIn([
    { path: "Week 3/", dir: true }, file("Week 3/Lab.ipynb"), file("Week 3/data/marks.csv"),
    file("Week 3/.DS_Store"), file("__MACOSX/Week 3/._Lab.ipynb"), { path: "Week 3/.git/HEAD" },
  ], "handout");
  assert.deepEqual(shape(things), [["Week 3", ["Lab.ipynb", "data/marks.csv"]]]);
  assert.equal(left, 3);
});

test("a .zip of loose files, or of several folders, becomes a folder with the .zip's name", () => {
  assert.deepEqual(shape(thingsIn([file("a.csv"), file("b.csv")], "data pack").things), [["data pack", ["a.csv", "b.csv"]]]);
  assert.deepEqual(shape(thingsIn([file("only.csv")], "data pack").things), [["data pack", ["only.csv"]]]);
  assert.deepEqual(shape(thingsIn([file("One/a.csv"), file("Two/b.csv")], "both").things), [["both", ["One/a.csv", "Two/b.csv"]]]);
});

test("a .zip handed in keeps the name it has in the pile, whatever its folder is called", () => {
  const named = (zip, folder) => thingsIn([file(`${folder}/Lab.ipynb`), file(`${folder}/data/marks.csv`)], zip).things.map((t) => t.name);
  assert.deepEqual(named("Sam Okafor - Week 3 - Lab", "Week 3"), ["Sam Okafor - Week 3 - Lab"]);
  assert.deepEqual(named("Sam Okafor - Week 3 - Lab (2)", "Week 3"), ["Sam Okafor - Week 3 - Lab"]);
  // Its files were in two folders of My work, so it holds those.
  assert.deepEqual(named("Week 3 - Lab", "My work"), ["Week 3 - Lab"]);
  // A teacher's own .zip, or a folder's, is its folder.
  assert.deepEqual(named("handout", "Week 3"), ["Week 3"]);
  assert.deepEqual(named("Week 3 (1)", "Week 3"), ["Week 3"]);
});

test("a .zip from Download all gives each thing in My work, not a folder called My work", () => {
  const { things } = thingsIn([{ path: "My work/Empty/", dir: true }, file("My work/Start.ipynb"), file("My work/Week 3/Lab.ipynb")], "My work - 2026-12-24");
  assert.deepEqual(shape(things), [["Empty", []], "Start.ipynb", ["Week 3", ["Lab.ipynb"]]]);
});

test("a .zip can't put anything outside the folder it is added to", () => {
  const { things } = thingsIn([file("../../up.csv"), file("/work/rooted.csv")], "odd");
  assert.deepEqual(shape(things), [["odd", ["up.csv", "work/rooted.csv"]]]);
});

test("nothing to add: an empty .zip, only empty folders, or only hidden files", () => {
  assert.deepEqual(thingsIn([], "x").things, []);
  assert.deepEqual(thingsIn([{ path: "Week 3/", dir: true }], "x").things, []);
  assert.deepEqual(thingsIn([file("Week 3/.DS_Store")], "x").things, []);
});

test("an .ipynb is a notebook if it reads as one, and a file if it doesn't", () => {
  const lab = readThing({ name: "Lab.ipynb", bytes: notebook("Lab") });
  assert.deepEqual([lab.kind, lab.name, lab.notebook.cells[0].source], ["notebook", "Lab", "print(1)"]);
  const page = readThing({ name: "Lab.ipynb", bytes: bytes("<html>Please sign in</html>") });
  assert.deepEqual([page.kind, page.name], ["file", "Lab.ipynb"]);
  assert.match(page.notes[0], /^Lab\.ipynb can't be read as a notebook/);
  assert.equal(readThing({ name: "tools.py", bytes: bytes("# %%\nx = 1") }).kind, "file");
});

test("a notebook added on its own drops a hand-in's file name and a browser's number, and keeps a new name", () => {
  const named = (fileName, inside, alone = true) => readThing({ name: fileName, bytes: notebook(inside) }, { alone }).name;
  assert.equal(named("Sam Okafor - Week 3 - Lab (1).ipynb", "Lab"), "Lab");
  assert.equal(named("Lab (2).ipynb", "Lab"), "Lab");
  assert.equal(named("What is 2-.ipynb", "What is 2?"), "What is 2?");
  assert.equal(named("Lab final.ipynb", "Lab"), "Lab final");
  assert.equal(named("Lab (1).ipynb", "Lab", false), "Lab (1)");   // one of many: a teacher's pile keeps its names
});

test("files packed inside a notebook go where its code looks for them", () => {
  const tree = add(new Tree(), { name: "Term 1", entries: [] });
  const [term] = tree.childrenOf(null);
  const lab = { name: "Lab.ipynb", bytes: notebook("Lab", { "marks.csv": "1", "data/a.csv": "2", "../shared/b.csv": "3", "../../../far.csv": "4" }) };
  assert.deepEqual(paths(add(tree, lab, term.id)), ["Term 1/", "Term 1/Lab.ipynb", "Term 1/data/", "Term 1/data/a.csv", "Term 1/marks.csv", "far.csv", "shared/", "shared/b.csv"]);
});

test("a packed file whose place is taken is given back, to be asked about", () => {
  const tree = add(new Tree(), { name: "marks.csv", bytes: bytes("mine") });
  const { taken, packed } = planAdd(tree, readThing({ name: "Lab.ipynb", bytes: notebook("Lab", { "marks.csv": "theirs" }) }), null);
  assert.deepEqual(taken.map((one) => [one.name, words(one.bytes), one.folder]), [["marks.csv", "theirs", null]]);
  assert.deepEqual(packed, []);
});

test("a folder that holds a notebook and the files packed inside it gets each file once", () => {
  const lab = notebook("Lab", { "marks.csv": "packed" });
  for (const entries of [[file("W/marks.csv", "beside"), { path: "W/Lab.ipynb", bytes: lab }], [{ path: "W/Lab.ipynb", bytes: lab }, file("W/marks.csv", "beside")]]) {
    const { things: [folder] } = thingsIn(entries, "W");
    const plan = planAdd(new Tree(), readThing(folder), null);
    assert.deepEqual(paths(new Tree().after(plan)), ["W/", "W/Lab.ipynb", "W/marks.csv"]);
    assert.equal(words(plan.contents.find((c) => c.id === plan.came.find((item) => item.name === "marks.csv").id).body), "beside");
    assert.deepEqual(plan.taken, []);
  }
});

test("a name that is taken gets a number, or takes the other's place", () => {
  const week = { name: "Week 3", entries: thingsIn([file("Week 3/a.csv")], "").things[0].entries };
  const tree = add(new Tree(), week);
  const [old] = tree.childrenOf(null);
  assert.deepEqual(paths(add(tree, week)), ["Week 3 2/", "Week 3 2/a.csv", "Week 3/", "Week 3/a.csv"]);
  const replaced = add(tree, week, null, old.id);
  assert.deepEqual(paths(replaced), ["Week 3/", "Week 3/a.csv"]);
  assert.deepEqual(replaced.recentlyDeleted().map(({ item }) => item.id), [old.id]);
});

test("a folder keeps its empty folders, and two files whose names differ only in case", () => {
  const { things: [week] } = thingsIn([{ path: "W/empty/", dir: true }, file("W/Marks.csv", "1"), file("W/marks.csv", "2")], "W");
  assert.deepEqual(paths(add(new Tree(), week)), ["W/", "W/Marks.csv", "W/empty/", "W/marks 2.csv"].sort());
});

test("an example with files gets a folder of its own, and a second one when it is started again", () => {
  const example = () => { const { notebook: nb, files } = readThing({ name: "Files.ipynb", bytes: notebook("Files", { "data/marks.csv": "1" }) }); return [nb, files]; };
  const once = new Tree().after(planExample(new Tree(), ...example()));
  assert.deepEqual(paths(once), ["Files/", "Files/Files.ipynb", "Files/data/", "Files/data/marks.csv"]);
  assert.deepEqual(paths(once.after(planExample(once, ...example()))).filter((path) => path.startsWith("Files 2")), ["Files 2/", "Files 2/Files.ipynb", "Files 2/data/", "Files 2/data/marks.csv"]);
});

test("the notice counts what came", () => {
  const plan = (thing) => planAdd(new Tree(), readThing(thing), null);
  const week = plan(thingsIn([file("Week 3/a.csv"), { path: "Week 3/Lab.ipynb", bytes: notebook("Lab", { "b.csv": "1" }) }], "").things[0]);
  assert.equal(addedWords([week], "My work"), "Added Week 3 to My work: 1 notebook and 2 files.");
  const marks = plan({ name: "marks.csv", bytes: bytes("x") });
  assert.equal(addedWords([marks], "Term 1"), "Added marks.csv to Term 1.");
  assert.equal(addedWords([marks, week], "My work"), "Added 1 notebook and 3 files to My work.");
});
