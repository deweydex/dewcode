// File view: a notebook's cells as one Python file, and an edited file as cells.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CellsInFile, fileText } from "../../app/fileview.js";
import { fromPy } from "../../app/formats.js";
import { newCell } from "../../app/store.js";

const start = (kinds = ["text", "python", "sql", "web"]) => {
  const cells = [
    newCell("text", "# Marks"),
    newCell("python", "a = 1\nprint(a)", { count: 1, outputs: [{ type: "stream", name: "stdout", text: "1\n" }] }),
    newCell("sql", "SELECT 1;"),
    newCell("web", "<p>Hi</p>", { css: "p { color: teal; }", js: "" }),
    newCell("python", "b = 2", { count: 2 }),
  ].filter((cell) => kinds.includes(cell.kind));
  return { cells, file: new CellsInFile(cells), text: fileText(cells) };
};
const ids = (cells) => cells.map((cell) => cell.id);

test("a file looked at and left alone gives back the very same cells", () => {
  const { cells, file, text } = start();
  const back = file.read(text);
  back.forEach((cell, i) => assert.equal(cell, cells[i]));
  assert.ok(back.every((cell) => !cell.stale));
});

test("an edited cell keeps its output, marked as changed, and the others are untouched", () => {
  const { cells, file, text } = start();
  const back = file.read(text.replace("a = 1", "a = 10"));
  assert.deepEqual(ids(back), ids(cells));
  assert.equal(back[1].source, "a = 10\nprint(a)");
  assert.equal(back[1].stale, true);
  assert.equal(back[1].outputs.length, 1);
  assert.ok(!back[4].stale);
  // Undone in the file, the cell is as it was.
  file.read(text);
  assert.ok(cells[1].source === "a = 1\nprint(a)" && !cells[1].stale);
});

test("a cell cut and pasted elsewhere in the file is moved, with its output", () => {
  const { cells, file } = start();
  const moved = [cells[1], cells[0], cells[2], cells[3], cells[4]];
  const back = file.read(fileText(moved));
  assert.deepEqual(ids(back), ids(moved));
  assert.ok(back.every((cell) => !cell.stale));
});

test("a new # %% makes a new cell, and it stays the same one as it is typed", () => {
  const { cells, file, text } = start();
  const first = file.read(`${text}\n\n# %%\nc`);
  assert.equal(first.length, cells.length + 1);
  const later = file.read(`${text}\n\n# %%\nc = 3`);
  assert.equal(later.at(-1), first.at(-1));
  assert.equal(later.at(-1).source, "c = 3");
  assert.deepEqual(ids(later.slice(0, -1)), ids(cells));
});

test("a cell deleted from the file goes, and no other changes", () => {
  const { cells, file } = start();
  const left = cells.filter((_, i) => i !== 2);
  assert.deepEqual(ids(file.read(fileText(left))), ids(left));
});

test("the line the cursor is on says which cell it is in", () => {
  const { cells, file, text } = start();
  const line = text.split("\n").indexOf("print(a)");
  assert.equal(file.at(line).cell, cells[1]);
  assert.equal(file.placeOf(cells[1]).body, line - 1);
});

test("whatever is done to the file, the cells say what it says, and none is there twice", () => {
  // An empty Python cell is left out: here it is a cell about to be written,
  // and in a .py opened from elsewhere it is nothing.
  // A few hundred edits by number: lines cut, moved, doubled and typed.
  for (let n = 1; n <= 400; n++) {
    const pick = (most, salt) => Math.floor(Math.abs(Math.sin(n * 12.9898 + salt)) * 1e4) % most;
    const { file, text } = start(["text", "python", "sql"]);
    let rows = text.split("\n");
    for (let step = 0; step < 3; step++) {
      const at = pick(rows.length, step);
      const some = rows.slice(at, at + 1 + pick(4, step + 10));
      const to = pick(rows.length, step + 20);
      const how = pick(4, step + 30);
      if (how === 0) rows.splice(at, some.length);
      else if (how === 1) { rows.splice(at, some.length); rows.splice(to, 0, ...some); }
      else if (how === 2) rows.splice(to, 0, ...some);
      else rows.splice(to, 0, ["# %%", "# %% [markdown]", "x = 1", ""][pick(4, step + 40)]);
      if (!rows.length) rows = [""];
      const cells = file.read(rows.join("\n"));
      const says = (all) => fileText(all.filter((cell) => cell.kind !== "python" || cell.source.trim()));
      assert.equal(says(cells), says(fromPy(rows.join("\n")).notebook.cells), `edit ${n}, step ${step}:\n${rows.join("\n")}`);
      assert.equal(new Set(ids(cells)).size, cells.length);
    }
  }
});
