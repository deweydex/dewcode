// The folder on the computer and My work, kept the same whatever happens on
// either side (app/disk.js, app/agree.js), with both only in memory.

import { test } from "node:test";
import assert from "node:assert/strict";

import { pull, push } from "../../app/disk.js";
import { toPackedIpynb } from "../../app/formats.js";
import { fakeFolder, fakeWork, ipynb } from "./fakefolder.js";

// The waits before something is tried again take no time here.
globalThis.setTimeout = (fn) => setImmediate(fn);

// Looks, and sends, until nothing is left to do: { seen: [what each pull gave], held }.
async function settle(folder, mine, busy = () => false) {
  const seen = [];
  for (let tries = 0; tries < 8; tries++) {
    try { seen.push(await pull(folder.handle, { ...mine, held: busy })); } catch (err) { if (err.name !== "Changed") throw err; continue; }
    const sent = await push(folder.handle, { store: mine.store, looked: true });
    if (!sent.again && !seen.at(-1).again) return { seen, held: sent.held };
  }
  throw new Error(`never settles: ${JSON.stringify([folder.holds(), mine.holds()])}`);
}
const same = (folder, mine, expected) => { assert.deepEqual(folder.holds(), expected); assert.deepEqual(mine.holds(), expected); };

// Both hold what is in the folder to begin with.
async function begin(files = {}) {
  const [folder, mine] = [fakeFolder(), fakeWork()];
  for (const [path, words] of Object.entries(files)) if (path.endsWith("/")) folder.makeDir(path); else folder.write(path, path.endsWith(".ipynb") && words ? ipynb(words) : words);
  await settle(folder, mine);
  same(folder, mine, files);
  return [folder, mine];
}

// What the two hold, what happens in the folder, what happens here before
// dewcode has looked, and what both hold after.
const CASES = [
  // one thing, on one side or both
  ["changed there", { "a.txt": "1" }, (f) => f.write("a.txt", "22"), null, { "a.txt": "22" }],
  ["changed here", { "a.txt": "1" }, null, (m) => m.edit("a.txt", "22"), { "a.txt": "22" }],
  ["changed in both", { "a.txt": "1" }, (f) => f.write("a.txt", "22"), (m) => m.edit("a.txt", "333"), { "a.txt": "333", "a (other copy).txt": "22" }],
  ["a notebook changed in both", { "L.ipynb": "1" }, (f) => f.write("L.ipynb", ipynb("22")), (m) => m.edit("L.ipynb", "333"), { "L.ipynb": "333", "L (other copy).ipynb": "22" }],
  ["the same change in both", { "a.txt": "1" }, (f) => f.write("a.txt", "22"), (m) => m.edit("a.txt", "22"), { "a.txt": "22" }],
  ["saved there as it was, changed here", { "a.txt": "1" }, (f) => f.write("a.txt", "1"), (m) => m.edit("a.txt", "22"), { "a.txt": "22" }],
  ["deleted there", { "a.txt": "1" }, (f) => f.remove("a.txt"), null, {}],
  ["deleted here", { "a.txt": "1" }, null, (m) => m.remove("a.txt"), {}],
  ["deleted there, changed here", { "a.txt": "1" }, (f) => f.remove("a.txt"), (m) => m.edit("a.txt", "22"), { "a.txt": "22" }],
  ["deleted here, changed there", { "a.txt": "1" }, (f) => f.write("a.txt", "22"), (m) => m.remove("a.txt"), { "a.txt": "22" }],
  // names and places
  ["renamed and moved there", { "L.ipynb": "1", "W/": "" }, (f) => f.move("L.ipynb", "W/M.ipynb"), null, { "W/": "", "W/M.ipynb": "1" }],
  ["renamed here", { "L.ipynb": "1" }, null, (m) => m.rename("L.ipynb", "M"), { "M.ipynb": "1" }],
  ["moved there, changed here", { "a.txt": "1" }, (f) => f.move("a.txt", "b.txt"), (m) => m.edit("a.txt", "22"), { "b.txt": "22" }],
  ["moved in both", { "a.txt": "1" }, (f) => f.move("a.txt", "b.txt"), (m) => m.rename("a.txt", "c.txt"), { "c.txt": "1" }],
  ["changed there, moved here", { "W/a.txt": "1", "W/": "" }, (f) => f.write("W/a.txt", "22"), (m) => m.move("W/a.txt", null), { "W/": "", "a.txt": "22" }],
  ["changed there, renamed here", { "L.ipynb": "1" }, (f) => f.write("L.ipynb", ipynb("22")), (m) => m.rename("L.ipynb", "M"), { "M.ipynb": "22" }],
  ["capitals changed and edited there", { "a.txt": "1" }, (f) => { f.remove("a.txt"); f.write("A.txt", "22"); }, null, { "A.txt": "22" }],
  ["two swap names here", { "a.txt": "1", "b.txt": "2" }, null, async (m) => { await m.rename("a.txt", "c.txt"); await m.rename("b.txt", "a.txt"); await m.rename("c.txt", "b.txt"); }, { "a.txt": "2", "b.txt": "1" }],
  ["renamed here, and a new one given its old name", { "L.ipynb": "1" }, null, async (m) => { await m.rename("L.ipynb", "M"); await m.add("L.ipynb", "2"); }, { "M.ipynb": "1", "L.ipynb": "2" }],
  // folders
  ["a folder renamed there, with a folder in it", { "W/": "", "W/in/": "", "W/in/a.txt": "1" }, (f) => f.move("W", "V"), null, { "V/": "", "V/in/": "", "V/in/a.txt": "1" }],
  ["a folder renamed here", { "W/": "", "W/in/": "", "W/in/a.txt": "1" }, null, (m) => m.rename("W", "V"), { "V/": "", "V/in/": "", "V/in/a.txt": "1" }],
  ["a folder's capitals changed here", { "W/": "", "W/a.txt": "1" }, null, (m) => m.rename("W", "w"), { "w/": "", "w/a.txt": "1" }],
  ["a folder deleted there", { "W/": "", "W/a.txt": "1", "W/b.txt": "2" }, (f) => f.remove("W"), null, {}],
  ["a folder deleted there, a file in it changed here", { "W/": "", "W/a.txt": "1", "W/b.txt": "2" }, (f) => f.remove("W"), (m) => m.edit("W/a.txt", "22"), { "W/": "", "W/a.txt": "22" }],
  ["a folder deleted here, a file new in it there", { "W/": "", "W/a.txt": "1" }, (f) => f.write("W/b.txt", "2"), (m) => m.remove("W"), { "W/": "", "W/b.txt": "2" }],
  ["a folder given the name of one deleted here", { "W/": "", "W/a.txt": "1", "V/": "", "V/b.txt": "2" }, null, async (m) => { await m.remove("W"); await m.rename("V", "W"); }, { "W/": "", "W/b.txt": "2" }],
  ["two folders each put into the other", { "A/": "", "A/a.txt": "1", "B/": "", "B/b.txt": "2" }, (f) => f.move("A", "B/A"), (m) => m.move("B", "A"), { "A/": "", "A/a.txt": "1", "A/B/": "", "A/B/b.txt": "2" }],
  // seen for the first time
  ["new there, in a folder that is new", {}, (f) => f.write("W/a.txt", "1"), null, { "W/": "", "W/a.txt": "1" }],
  ["new here, in a folder that is new", {}, null, async (m) => { await m.add("W/"); await m.add("W/a.txt", "1"); }, { "W/": "", "W/a.txt": "1" }],
  ["the same thing in both", {}, (f) => f.write("W/L.ipynb", ipynb("1")), async (m) => { await m.add("W/"); await m.add("W/L.ipynb", "1"); }, { "W/": "", "W/L.ipynb": "1" }],
  ["two things of one name", {}, (f) => f.write("L.ipynb", ipynb("1")), (m) => m.add("L.ipynb", "22"), { "L.ipynb": "1", "L (other copy).ipynb": "22" }],
  ["a file only begun when dewcode was closed", {}, (f) => f.write("L.ipynb", ""), (m) => m.add("L.ipynb", "1"), { "L.ipynb": "1" }],
  // a notebook's file that isn't one
  ["a notebook seen half copied", { "L.ipynb": "" }, (f) => f.write("L.ipynb", ipynb("1")), null, { "L.ipynb": "1" }],
  ["a notebook broken there", { "L.ipynb": "1" }, (f) => f.write("L.ipynb", '{"cells": ['), null, { "L.ipynb": "1", "L (other copy).ipynb": '{"cells": [' }],
  ["a notebook emptied there", { "L.ipynb": "1" }, (f) => f.write("L.ipynb", ""), null, { "L.ipynb": "1" }],
];
for (const [name, before, there, here, after] of CASES) {
  test(name, async () => {
    const [folder, mine] = await begin(before);
    await there?.(folder);
    await here?.(mine);
    await settle(folder, mine);
    same(folder, mine, after);
  });
}

test("a file that has moved there is still the same one, and what was put with it goes along", async () => {
  const [folder, mine] = await begin({ "W/": "", "W/L.ipynb": "1", "W/a.txt": "2" });
  const ids = [mine.id("W"), mine.id("W/L.ipynb"), mine.id("W/a.txt")];
  folder.move("W", "V");
  await settle(folder, mine);
  assert.deepEqual([mine.id("V"), mine.id("V/L.ipynb"), mine.id("V/a.txt")], ids);
});

test("what went from the folder is in Recently deleted, a folder as one thing", async () => {
  const [folder, mine] = await begin({ "W/": "", "W/in/": "", "W/in/a.txt": "1", "W/b.txt": "2", "c.txt": "3" });
  folder.remove("W");
  folder.remove("c.txt");
  const { seen } = await settle(folder, mine);
  assert.equal(seen[0].removed, 2);
  assert.deepEqual(mine.recentlyDeleted().sort(), [["W", 3], ["c.txt", 0]]);
});

test("what is kept twice is said by name, whichever side was there first", async () => {
  const [folder, mine] = await begin({ "a.txt": "1", "L.ipynb": "1" });
  folder.write("a.txt", "there");
  await mine.edit("a.txt", "here");
  folder.write("M.ipynb", ipynb("there"));
  await mine.add("M.ipynb", "here");
  const { seen } = await settle(folder, mine);
  assert.deepEqual(seen[0].both, [{ kept: "a.txt", other: "a (other copy).txt" }]);
  assert.deepEqual(seen[0].met, [{ kept: "M", other: "M (other copy)" }]);
});

test("files packed inside a notebook go where its code looks for them, unless the folder has them", async () => {
  const pack = (source, ...paths) => JSON.stringify(toPackedIpynb({ name: "L", cells: [{ id: "a", kind: "python", source }] }, paths.map((path) => ({ path, bytes: new TextEncoder().encode("packed") }))));
  const folder = fakeFolder();
  const mine = fakeWork();
  folder.write("W/L.ipynb", pack("1", "data/marks.csv", "b.txt"));
  folder.write("W/b.txt", "its own");
  await settle(folder, mine);
  const holds = { "W/": "", "W/L.ipynb": "1", "W/b.txt": "its own", "W/data/": "", "W/data/marks.csv": "packed" };
  same(folder, mine, holds);
  // So too when a new version of the notebook takes its place.
  folder.write("W/L.ipynb", pack("2", "more.csv"));
  await settle(folder, mine);
  same(folder, mine, { ...holds, "W/L.ipynb": "2", "W/more.csv": "packed" });
});

test("a notebook has a file its computer allows, and keeps its own name", async () => {
  const [folder, mine] = await begin();
  await mine.add("What is 2?.ipynb", "1");
  await settle(folder, mine);
  assert.deepEqual([folder.holds(), mine.holds()], [{ "What is 2-.ipynb": "1" }, { "What is 2?.ipynb": "1" }]);
  // On another computer that shares the folder, too.
  const other = fakeWork();
  await settle(folder, other);
  assert.deepEqual(other.holds(), { "What is 2?.ipynb": "1" });
});

test("what dewcode has no use for stays where it is, is counted, and moves with its folder", async () => {
  const folder = fakeFolder();
  const mine = fakeWork();
  for (const path of ["W/essay.docx", "Slides/talk.pptx", "W/.DS_Store", "W/a.txt", "W/film.mov"]) folder.write(path, "x");
  const { seen } = await settle(folder, mine);
  assert.deepEqual(seen[0].left, [{ path: "Slides/talk.pptx", why: "type" }, { path: "W/essay.docx", why: "type" }]);
  assert.deepEqual(Object.keys(mine.holds()), ["W/", "W/a.txt", "W/film.mov"]);
  await mine.rename("W", "V");
  await settle(folder, mine);
  assert.deepEqual(Object.keys(folder.holds()).sort(), ["Slides/", "Slides/talk.pptx", "V/", "V/.DS_Store", "V/a.txt", "V/essay.docx", "V/film.mov"]);
  await mine.remove("V");
  await settle(folder, mine);
  assert.deepEqual(Object.keys(folder.holds()).sort(), ["Slides/", "Slides/talk.pptx", "V/", "V/.DS_Store", "V/essay.docx"]);
  assert.deepEqual(mine.holds(), {});
});

// ------------------------------------------------------------------ in the way

test("a notebook that is running or being typed in waits, and is taken in after", async () => {
  const [folder, mine] = await begin({ "L.ipynb": "1", "M.ipynb": "1" });
  folder.write("L.ipynb", ipynb("22"));
  folder.remove("M.ipynb");
  const busy = () => true;
  const seen = await pull(folder.handle, { ...mine, held: busy });
  assert.equal(seen.again, true);
  assert.deepEqual(mine.holds(), { "L.ipynb": "1", "M.ipynb": "1" });
  await settle(folder, mine);
  same(folder, mine, { "L.ipynb": "22", "M.ipynb": "1" });
});

test("a file open in another program is written, moved and deleted once it is closed, and the rest goes", async () => {
  const [folder, mine] = await begin({ "a.txt": "1", "b.txt": "2", "c.txt": "3", "d.txt": "4" });
  for (const path of ["a.txt", "b.txt", "c.txt"]) folder.hold(path);
  await mine.edit("a.txt", "11");
  await mine.rename("b.txt", "bb.txt");
  await mine.remove("c.txt");
  await mine.edit("d.txt", "44");
  const { held } = await settle(folder, mine);
  assert.deepEqual(held.map(({ what, was }) => `${what} ${was}`).sort(), ["delete c.txt", "move b.txt", "save a.txt"]);
  assert.deepEqual(folder.holds(), { "a.txt": "1", "b.txt": "2", "c.txt": "3", "d.txt": "44" });
  for (const path of ["a.txt", "b.txt", "c.txt"]) folder.letGo(path);
  assert.deepEqual((await settle(folder, mine)).held, []);
  same(folder, mine, { "a.txt": "11", "bb.txt": "2", "d.txt": "44" });
});

test("a folder with a file open in another program moves whole or not at all", async () => {
  const [folder, mine] = await begin({ "W/": "", "W/a.txt": "1", "W/b.txt": "2" });
  folder.write("W/essay.docx", "words");
  folder.hold("W/essay.docx");
  const before = folder.holds();
  await mine.rename("W", "V");
  for (let n = 0; n < 3; n++) {
    const { held } = await settle(folder, mine);
    assert.deepEqual(held, [{ what: "move", was: "W", to: "V", dir: true }]);
    assert.deepEqual(folder.holds(), before);
    assert.deepEqual(Object.keys(mine.holds()), ["V/", "V/a.txt", "V/b.txt"]);
  }
  folder.letGo("W/essay.docx");
  await settle(folder, mine);
  assert.deepEqual(folder.holds(), { "V/": "", "V/a.txt": "1", "V/b.txt": "2", "V/essay.docx": "words" });
});

// ------------------------------------------------------------------ meanwhile

test("a file another program saves just as dewcode writes it is kept too", async () => {
  const [folder, mine] = await begin({ "L.ipynb": "1" });
  folder.meanwhile("write", () => folder.write("L.ipynb", ipynb("there")));
  await mine.edit("L.ipynb", "here");
  await settle(folder, mine);
  same(folder, mine, { "L.ipynb": "here", "L (other copy).ipynb": "there" });
  // So too in the place of a new one.
  folder.meanwhile("write", () => folder.write("N.ipynb", ipynb("n there")));
  await mine.add("N.ipynb", "n here");
  await settle(folder, mine);
  assert.deepEqual(folder.holds(), mine.holds());
  assert.deepEqual(Object.values(folder.holds()).sort(), ["here", "n here", "n there", "there"]);
});

for (const [name, from, to] of [["a file", "a.txt", "b.txt"], ["a folder", "W", "V"], ["a folder's capitals", "W", "w"]]) {
  for (const cantMove of [false, true]) {
    test(`a file saved there just as ${name} is renamed here${cantMove ? ", where files can only be copied," : ""} is read`, async () => {
      const inside = (path) => (path.endsWith(".txt") ? path : `${path}/a.txt`);
      const [folder, mine] = await begin(from === "W" ? { "W/": "", "W/a.txt": "1" } : { "a.txt": "1" });
      folder.cantMove = cantMove;
      folder.meanwhile(cantMove ? "write" : "move", () => folder.write(inside(from), "1 and 2"));
      await mine.rename(from, to);
      await settle(folder, mine);
      same(folder, mine, { ...(from === "W" ? { [`${to}/`]: "" } : {}), [inside(to)]: "1 and 2" });
    });
  }
}

test("a folder moves whole though a file in it goes meanwhile", async () => {
  const [folder, mine] = await begin({ "W/": "", "W/a.txt": "1", "W/b.txt": "2", "W/in/": "", "W/in/c.txt": "3" });
  folder.meanwhile("move", () => folder.remove("W/b.txt"));
  await mine.rename("W", "V");
  await settle(folder, mine);
  same(folder, mine, { "V/": "", "V/a.txt": "1", "V/in/": "", "V/in/c.txt": "3" });
});

test("what is done here as the folder is read is not undone", async () => {
  // The folder a file arrives in is deleted.
  let [folder, mine] = await begin({ "W/": "" });
  folder.write("W/a.txt", "1");
  folder.meanwhile("read", () => mine.remove("W"));
  await settle(folder, mine);
  same(folder, mine, { "W/": "", "W/a.txt": "1" });
  // A file is moved as the change to it there comes in.
  folder.write("W/a.txt", "22");
  folder.meanwhile("read", () => mine.move("W/a.txt", null));
  await settle(folder, mine);
  same(folder, mine, { "W/": "", "a.txt": "22" });
  // Another folder is given the name of one that arrives.
  [folder, mine] = await begin({ "Draft/": "" });
  folder.write("W/a.txt", "1");
  folder.meanwhile("read", () => mine.rename("Draft", "W"));
  await settle(folder, mine);
  same(folder, mine, { "W/": "", "W (other copy)/": "", "W (other copy)/a.txt": "1" });
});

// Whatever anyone does, in any order: what was written on either side since
// the two last agreed is still somewhere once they agree again.
test("nothing written is lost, in 400 made-up weeks", async () => {
  let seed = 1;
  const upTo = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const pick = (list) => list[upTo(list.length)];
  const PLACES = ["", "W/", "V/", "W/in/"];
  const NAMES = ["a.txt", "A.txt", "b.txt", "L.ipynb", "M.ipynb"];
  // a.txt and A.txt are one name on most computers, so each side may keep its own capitals.
  const asNamed = (holds) => Object.fromEntries(Object.entries(holds).map(([path, text]) => [path.toLowerCase(), text]));
  let words = 0;
  for (let week = 0; week < 400; week++) {
    const log = [];
    const [folder, mine] = await begin({ "W/": "", "W/a.txt": "one", "L.ipynb": "two" });
    for (let day = 0; day < 3; day++) {
      const written = new Set();
      for (let step = 0; step < 4; step++) {
        const [there, here] = [upTo(2) === 0, String(++words)];
        const side = there ? folder : mine;
        const held = Object.keys(side.holds());
        const files = held.filter((path) => !path.endsWith("/"));
        const place = pick(PLACES.filter((path) => !path || held.includes(path)));
        const to = place + pick(NAMES);
        const one = pick(files.length ? files : [null]);
        const isFree = !held.some((path) => path.toLowerCase() === to.toLowerCase());
        const does = pick(["write", "write", "add", "add", "move", "remove", "remove a folder"]);
        log.push([there ? "there" : "here", does, one, to]);
        if (does === "write" && one) { written.add(here); await (there ? folder.write(one, one.endsWith(".ipynb") ? ipynb(here) : here) : mine.edit(one, here)); }
        else if (does === "add" && isFree) { written.add(here); await (there ? folder.write(to, to.endsWith(".ipynb") ? ipynb(here) : here) : mine.add(to, here)); }
        else if (does === "move" && one && isFree && one.split(".")[1] === to.split(".")[1]) {
          if (there) folder.move(one, to);
          else if (place + one.split("/").pop() === to) await mine.move(one, place.slice(0, -1) || null);
        } else if (does === "remove" && one) await side.remove(one);
        else if (does === "remove a folder" && place) await side.remove(place.slice(0, -1));
      }
      // Not what whoever wrote it took away again themselves.
      const there = new Set([...Object.values(folder.holds()), ...Object.values(mine.holds())]);
      const owed = [...written].filter((text) => there.has(text));
      await settle(folder, mine);
      const kept = new Set([...Object.values(folder.holds()), ...mine.allWords()]);
      assert.deepEqual(owed.filter((text) => !kept.has(text)), [], `week ${week}: ${JSON.stringify(log)}`);
      assert.deepEqual(asNamed(folder.holds()), asNamed(mine.holds()), `week ${week}: ${JSON.stringify(log)}`);
    }
  }
});
