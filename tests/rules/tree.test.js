// My work as a tree: names, paths, and what each change does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Tree, joinPath, joinPlans, otherCopy, bytesOf } from "../../app/tree.js";

// The tree the tests start from. Ids are what the things are, for reading.
const folder = (id, parent, name) => ({ id, parent, name, kind: "folder", updated: 1 });
const notebook = (id, parent, name) => ({ id, parent, name, kind: "notebook", updated: 1 });
const file = (id, parent, name) => ({ id, parent, name, kind: "file", updated: 1, size: 1 });
const myWork = (...more) => new Tree([
  folder("week3", null, "Week 3"), folder("images", "week3", "images"), folder("data", null, "data"),
  notebook("lab", "week3", "Lab"), notebook("notes", null, "Notes"),
  file("cat", "images", "cat.png"), file("marks", "data", "marks.csv"), file("helper", "week3", "helper.py"), ...more,
]);
const words = (text) => new TextEncoder().encode(text);
// Every live path, as Python would list them.
const paths = (tree) => tree.inside(null).map((item) => tree.pathOf(item.id).slice(6)).sort();

test("a folder lists folders, then notebooks, then files, each by name with numbers in order", () => {
  const tree = new Tree([file("a", null, "b.txt"), file("b", null, "a10.txt"), file("c", null, "a9.txt"), notebook("d", null, "Zoo"), folder("e", null, "week 10"), folder("f", null, "Week 2")]);
  assert.deepEqual(tree.childrenOf(null).map((i) => i.name), ["Week 2", "week 10", "Zoo", "a9.txt", "a10.txt", "b.txt"]);
});

test("things are found by name anywhere, nearest the top first, and by when they were opened", () => {
  const tree = myWork(file("top", null, "Helper.py"), file("gone", null, "helper.py"), { ...notebook("last", "data", "Last"), opened: 9 }, { ...notebook("first", null, "First"), opened: 3 });
  const without = tree.after(tree.planDelete("gone"));
  assert.deepEqual(without.named("HELPER.py").map((i) => i.id), ["top", "helper"]);
  assert.deepEqual(without.named("lab.ipynb").map((i) => i.id), ["lab"]);
  assert.deepEqual(tree.recent(3).map((i) => i.id), ["last", "first"]);
  assert.deepEqual(tree.recent(1).map((i) => i.id), ["last"]);
  assert.ok(tree.isInside("cat", "week3") && tree.isInside("images", "week3"));
  assert.ok(!tree.isInside("week3", "week3") && !tree.isInside("marks", "week3") && !tree.isInside(null, "week3"));
});

test("a file holds its own bytes, and a notebook's holds its .ipynb", () => {
  const bytes = words("a,b");
  assert.equal(bytesOf({ kind: "file", name: "x.csv" }, bytes), bytes);
  assert.equal(bytesOf({ kind: "file", name: "x.csv" }, undefined).length, 0);
  assert.equal(JSON.parse(new TextDecoder().decode(bytesOf({ kind: "notebook", name: "Lab" }, { cells: [] }))).metadata.dewcode.name, "Lab");
});

test("a path in code finds the thing it names, from the folder the code runs in", () => {
  const tree = myWork();
  const cases = [
    ["helper.py", "week3", "helper"], ["./images/cat.png", "week3", "cat"], ["../data/marks.csv", "week3", "marks"],
    ["/work/Week 3/Lab.ipynb", null, "lab"], ["images/../helper.py", "week3", "helper"], ["images/", "week3", "images"], ["..//data", "week3", "data"],
    ["Helper.py", "week3", null], ["../../data", "week3", null], ["/tmp/x", null, null], ["/workshop", null, null], ["helper.py/x", "week3", null],
    ["helper.py/..", "week3", null], ["..", "images", null], [".", "week3", null], ["", null, null], ["/work", null, null], ["Lab", "week3", null],
  ];
  for (const [path, from, id] of cases) assert.equal(tree.resolve(path, from)?.id ?? null, id, `${path} from ${from}`);
  for (const [path, from, id] of [["", "week3", "week3"], ["../", "week3", null], ["/work/", "week3", null], ["..", "images", "week3"], ["helper.py", "week3", undefined], ["../..", "week3", undefined]]) {
    assert.equal(tree.folderAt(path, from), id, `folder ${path} from ${from}`);
  }
});

test("the path offered for a thing leads back to it, from everywhere", () => {
  const tree = myWork();
  for (const from of [null, "week3", "images", "data"]) {
    for (const item of tree.items.values()) {
      const path = tree.relativePath(item.id, from);
      if (/^[./]+$/.test(path)) assert.equal(tree.folderAt(path, from), item.id);
      else assert.equal(tree.resolve(path, from), item, `${path} from ${from}`);
      assert.equal(tree.resolve(tree.pathOf(item.id), from), item);
    }
  }
  assert.equal(tree.relativePath("marks", "images"), "../../data/marks.csv");
  assert.equal(joinPath("/work/Week 3", "../data/"), "/work/data/");
  assert.equal(joinPath("/work", "/tmp/./x"), "/tmp/x");
});

test("a path being typed is offered what could come next", () => {
  const tree = myWork();
  const offered = (typed, from) => tree.pathChoices(typed, from).map((c) => c.label);
  assert.deepEqual(offered("", "week3"), ["images/", "Lab.ipynb", "helper.py", "../"]);
  assert.deepEqual(offered("HE", "week3"), ["helper.py"]);
  assert.deepEqual(offered("../d", "week3"), ["data/"]);
  assert.deepEqual(offered("images/", "week3"), ["cat.png"]);
  assert.deepEqual(offered("nowhere/", "week3"), []);
});

test("no name is used twice in a folder, whatever its capitals, and nothing is replaced", () => {
  const tree = myWork(file("d1", "data", "data.csv"), file("d2", "data", "data 2.csv"), folder("w", null, "Lab 2"));
  assert.equal(tree.clash("MARKS.csv", "file", "data").id, "marks");
  assert.equal(tree.clash("marks.csv", "file", "data", "marks"), null);
  assert.equal(new Tree([file("s", null, "Se\u00e1n.csv")]).clash("Sea\u0301n.csv", "file", null).id, "s");   // as a Mac may write it
  assert.equal(tree.clash("Lab.ipynb", "file", "week3").id, "lab");   // a notebook is its .ipynb
  const free = [["data.csv", "file", "data", "data 3.csv"], ["data 2.csv", "file", "data", "data 3.csv"], ["new.csv", "file", "data", "new.csv"],
    ["Week 3", "folder", null, "Week 3 2"], ["Lab", "notebook", "week3", "Lab 2"], [".env", "file", null, ".env"]];
  for (const [name, kind, at, gives] of free) assert.equal(tree.freeName(name, kind, at), gives, name);
  assert.equal(tree.planNewFolder(null, "data").item.name, "data 2");
  assert.equal(otherCopy("marks.csv", "file"), "marks (other copy).csv");
  assert.equal(tree.after(tree.planNewFile("data", "marks (other copy).csv", words(""))).freeCopy("marks.csv", "file", "data"), "marks (other copy 2).csv");
});

test("a name that can't be used is explained", () => {
  const tree = myWork();
  for (const name of ["", "  ", "a/b", "..", "MARKS.csv "]) assert.ok(tree.nameProblem(name, "file", "data"), name);
  assert.match(tree.nameProblem("marks.csv", "file", "data"), /data already has a file called marks\.csv/);
  assert.equal(tree.nameProblem("marks.csv", "file", "data", "marks"), null);
  assert.equal(tree.nameProblem("marks.csv", "file", null), null);
});

test("what is deleted goes with all it holds, and comes back where it was", () => {
  const tree = myWork(file("old", "week3", "old.txt"));
  const once = tree.after(tree.planDelete("old"));
  const plan = once.planDelete("week3");
  assert.equal(plan.count, 4);
  const gone = once.after(plan);
  assert.deepEqual(paths(gone), ["Notes.ipynb", "data", "data/marks.csv"]);
  assert.deepEqual(gone.recentlyDeleted().map((d) => [d.item.id, d.count]).sort(), [["old", 0], ["week3", 4]]);
  // Put back: what was deleted before it stays deleted.
  assert.deepEqual(paths(gone.after(gone.planPutBack("week3"))), paths(once));
  // The name taken meanwhile gets a number, and a thing whose folder has gone goes to the top.
  const taken = gone.after(gone.planNewFolder(null, "Week 3"));
  assert.ok(paths(taken.after(taken.planPutBack("week3"))).includes("Week 3 2/Lab.ipynb"));
  assert.ok(paths(gone.after(gone.planPutBack("old"))).includes("old.txt"));
  // Deleted for good, it is gone.
  assert.equal(gone.after(gone.planDeleteNow("week3")).get("lab"), undefined);
});

test("what was deleted long ago is gone for good, and nothing else is", () => {
  const ago = (days) => Date.now() - days * 86400000;
  const tree = myWork(
    { ...folder("old", null, "Old"), deleted: ago(31), deletedRoot: "old" }, { ...file("inOld", "old", "in.txt"), deleted: ago(31), deletedRoot: "old" },
    { ...file("late", "old", "late.txt"), deleted: ago(29), deletedRoot: "late" }, file("saved", "old", "saved.txt"));
  const plan = tree.planForget(ago(30));
  assert.deepEqual(plan.drop, ["old", "inOld"]);
  const after = tree.after(plan);
  assert.deepEqual(after.recentlyDeleted().map((d) => d.item.id), ["late"]);
  // Their folder is gone, so they are at the top, or go there when put back.
  assert.deepEqual(paths(after), [...paths(tree).filter((path) => path !== "Old/saved.txt"), "saved.txt"].sort());
  assert.ok(paths(after.after(after.planPutBack("late"))).includes("late.txt"));
});

test("a thing moved over another of its name replaces only that one, even the folder it was in", () => {
  const tree = myWork(folder("inner", "week3", "Week 3"), file("deep", "inner", "deep.txt"), file("marks2", null, "marks.csv"));
  const up = tree.after(tree.planMove("inner", null, "week3"));
  assert.deepEqual(paths(up), ["Notes.ipynb", "Week 3", "Week 3/deep.txt", "data", "data/marks.csv", "marks.csv"]);
  assert.deepEqual(up.recentlyDeleted().map((d) => d.item.id), ["week3"]);
  const over = tree.after(tree.planMove("marks2", "data", "marks"));
  assert.equal(over.resolve("data/marks.csv", null).id, "marks2");
  assert.deepEqual(over.recentlyDeleted().map((d) => d.item.id), ["marks"]);
});

test("a change to something that has gone since changes nothing", () => {
  const tree = myWork();
  const plan = tree.planRename("marks", "results.csv");
  const without = tree.after({ drop: ["marks"] });
  assert.deepEqual(paths(without.after(plan)), paths(without));
});

// ------------------------------------------------------------------ Python's copy

// Python's copy, as a list of paths, after it takes the steps.
function take(steps, all) {
  let now = [...all];
  const isAt = (path, place) => path === place || path.startsWith(`${place}/`);
  for (const step of steps) {
    if (step.op === "remove") { assert.ok(now.includes(step.path), `nothing at ${step.path} to remove`); now = now.filter((p) => !isAt(p, step.path)); }
    if (step.op === "move") { assert.ok(now.includes(step.from) && !now.includes(step.to), `${step.from} to ${step.to}`); now = now.map((p) => (isAt(p, step.from) ? step.to + p.slice(step.from.length) : p)); }
    if (step.op === "mkdir" || step.op === "write") { const up = step.path.slice(0, step.path.lastIndexOf("/")); assert.ok(up === "/work" || now.includes(up), `no folder for ${step.path}`); if (!now.includes(step.path)) now.push(step.path); }
  }
  return now.map((p) => p.slice(6)).sort();
}

test("Python's copy follows every change to the tree, step by step", () => {
  const start = myWork();
  const plans = [
    (t) => t.planMove("lab", "data"), (t) => t.planRename("week3", "Week three"), (t) => t.planDelete("images"), (t) => t.planDelete("week3"),
    (t) => t.planNewFolder("images", "small"), (t) => t.planNewFile("week3", t.freeName("new.txt", "file", "week3"), words("x")), (t) => t.planMove("data", "week3"),
    (t) => { const f = t.planNewFolder("data"); return joinPlans(f, t.planNewFile(f.item.id, "in.txt", words("x")), t.planMove("cat", f.item.id)); },
    (t) => joinPlans(t.planDelete("helper"), t.planNewFile("week3", "helper.py", words("y"))),
    (t) => t.planMove("images", null, "week3"),
  ];
  // Every two of them, one after the other, both on their own and as one step.
  for (const first of plans) for (const second of plans) {
    const one = start.after(first(start));
    if (![..."week3 images data lab cat helper".split(" ")].every((id) => one.get(id) && !one.get(id).deleted)) continue;
    const two = one.after(second(one));
    assert.deepEqual(take(start.stepsTo(one), start.inside(null).map((i) => start.pathOf(i.id))), paths(one));
    assert.deepEqual(take(start.stepsTo(two), start.inside(null).map((i) => start.pathOf(i.id))), paths(two));
  }
  // A file whose contents changed is written again; nothing else is.
  assert.deepEqual(start.stepsTo(start, ["marks", "gone"]).map((s) => [s.op, s.path]), [["write", "/work/data/marks.csv"]]);
});

const none = { removed: [], dirs: [], files: [] };
const wrote = (path, text = "x") => ({ path, bytes: words(text) });

test("what code writes and deletes shows in the tree", () => {
  const tree = myWork();
  const { plan } = tree.planFromCode({ removed: ["data/marks.csv", "Week 3/images"], dirs: ["out", "Week 3/a/b"], files: [wrote("out/plots/one.png"), wrote("Week 3/helper.py", "new")] });
  const after = tree.after(plan);
  assert.deepEqual(paths(after), ["Notes.ipynb", "Week 3", "Week 3/Lab.ipynb", "Week 3/a", "Week 3/a/b", "Week 3/helper.py", "data", "out", "out/plots", "out/plots/one.png"]);
  assert.deepEqual(after.recentlyDeleted().map((d) => d.item.id).sort(), ["images", "marks"]);
  assert.equal(after.get("helper").size, 3);
  // A folder that is now a file, and a file that is now a folder.
  const swapped = tree.after(tree.planFromCode({ removed: ["Week 3/images", "Week 3/helper.py"], dirs: ["Week 3/helper.py"], files: [wrote("Week 3/images")] }).plan);
  assert.equal(swapped.resolve("Week 3/images", null).kind, "file");
  assert.equal(swapped.resolve("Week 3/helper.py", null).kind, "folder");
});

test("a notebook that code writes is a notebook, if it reads as one", () => {
  const tree = myWork();
  const cells = [{ id: "one", kind: "python", source: "1", outputs: [] }];
  const bytes = bytesOf({ kind: "notebook", name: "Made" }, { cells });
  const made = tree.planFromCode({ ...none, files: [{ path: "Made.ipynb", bytes }, wrote("broken.ipynb"), wrote("Notes.ipynb"), { path: "Week 3/Lab.ipynb", bytes }] }, { own: "lab" });
  const after = tree.after(made.plan);
  assert.equal(after.resolve("Made.ipynb", null).kind, "notebook");
  assert.equal(after.resolve("broken.ipynb", null).kind, "file");
  assert.deepEqual(made.plan.contents.map((c) => after.get(c.id).name), ["Made", "broken.ipynb"]);   // Notes is as it was, and so is the open notebook
});

test("the open notebook's own file, deleted by its code, is not lost", () => {
  const tree = myWork();
  const { plan, ownLost } = tree.planFromCode({ ...none, removed: ["Week 3/Lab.ipynb"] }, { own: "lab" });
  assert.equal(ownLost, true);
  assert.deepEqual(paths(tree.after(plan)), paths(tree));
});

test("what code changed is found where the student has moved it meanwhile", () => {
  const before = myWork();
  const steps = [{ op: "move", from: "/work/Week 3", to: "/work/Week three" }, { op: "remove", path: "/work/data" }];
  const tree = before.after(joinPlans(before.planRename("week3", "Week three"), before.planDelete("data")));
  const { plan } = tree.planFromCode({ ...none, files: [wrote("Week 3/out.txt"), wrote("data/new.csv")] }, { steps });
  assert.deepEqual(paths(tree.after(plan)).filter((p) => /out|new/.test(p)), ["Week three/out.txt"]);
});

test("a file changed by the student and by code at once is kept twice", () => {
  const tree = myWork();
  const steps = [{ op: "move", from: "/work/data", to: "/work/numbers" }, { op: "write", path: "/work/numbers/marks.csv" }];
  const now = tree.after(tree.planRename("data", "numbers"));
  const { plan, both } = now.planFromCode({ ...none, files: [wrote("data/marks.csv", "code's")] }, { steps });
  assert.deepEqual(both.map((b) => [b.id, b.name, b.other, b.path]), [["marks", "marks.csv", "marks (other copy).csv", "/work/numbers/marks (other copy).csv"]]);
  assert.ok(!plan.contents.some((c) => c.id === "marks"));
  assert.ok(paths(now.after(plan)).includes("numbers/marks (other copy).csv"));
});
