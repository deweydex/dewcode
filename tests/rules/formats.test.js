// A notebook leaves dewcode as .ipynb, .py or a link, and comes back the same.
import { test } from "node:test";
import assert from "node:assert/strict";
import { toIpynb, fromIpynb, toPackedIpynb, toPy, fromPy, toShareCode, fromShareCode, INTERACT } from "../../app/formats.js";
import { blankNotebook, newCell } from "../../app/cells.js";

// Every kind of cell, with what is hardest to carry in each.
const everything = () => blankNotebook("Week 3 café", [
  newCell("text", "# Marks\n\nThe `mean` is *not* the median.\n%% is not a cell\n\n- one\n- two"),
  newCell("python", "import csv\n\ndef mean(marks):\n    return sum(marks) / len(marks)\n\nmean([1, 2])", {
    count: 4,
    outputs: [
      { type: "stream", name: "stdout", text: "one\ntwo\n" },
      { type: "display", data: { "text/plain": "1.5", "text/html": "<b>1.5</b>" } },
      { type: "error", ename: "ValueError", evalue: "no", text: "ValueError: no", hint: "" },
    ],
  }),
  newCell("sql", "SELECT name, '```' AS ticks\nFROM pets;"),
  newCell("javascript", "const a = `one ${1 + 1}`;\na"),
  newCell("web", "<h1>Hello</h1>", { css: "h1 { color: teal; }", js: "document.title = 'x';" }),
]);
const heart = ({ kind, source, css, js }) => ({ kind, source, ...(kind === "web" ? { css, js } : {}) });
const hearts = (nb) => nb.cells.map(heart);

test("a notebook saved as .ipynb comes back whole, outputs too", () => {
  const nb = everything();
  const { notebook: back, notes } = fromIpynb(JSON.stringify(toIpynb(nb)));
  assert.equal(back.name, nb.name);
  assert.deepEqual(hearts(back), hearts(nb));
  assert.deepEqual(back.cells[1].outputs, nb.cells[1].outputs);
  assert.equal(back.cells[1].count, 4);
  assert.deepEqual(notes, []);
});

test("a cell is known for the same cell when its notebook comes back", () => {
  const nb = everything();
  assert.deepEqual(fromIpynb(toIpynb(nb)).notebook.cells.map((c) => c.id), nb.cells.map((c) => c.id));
  // But never two cells by one id, or by one that isn't an id.
  const odd = { cells: ["same", "same", "not an id", undefined].map((id) => ({ id, cell_type: "code", source: "" })) };
  const ids = fromIpynb(odd).notebook.cells.map((c) => c.id);
  assert.equal(ids[0], "same");
  assert.equal(new Set(ids).size, 4);
  for (const id of ids) assert.match(id, /^[\w-]{1,64}$/);
});

test("the controls interact() made come back with the outputs that are theirs", () => {
  const controls = { type: "display", data: { "text/plain": "interactive(f, x=2)", [INTERACT]: { fn: "f", controls: [{ name: "x", value: 2 }] } }, widgetOutputs: [{ type: "stream", name: "stdout", text: "4\n" }] };
  const after = { type: "stream", name: "stdout", text: "done\n" };
  const nb = blankNotebook("Lab", [newCell("python", "interact(f, x=2)", { count: 1, outputs: [controls, after] })]);
  assert.deepEqual(fromIpynb(toIpynb(nb)).notebook.cells[0].outputs, [controls, after]);
});

test("what is hidden stays hidden, and pictures whose words were deleted are left out", () => {
  const nb = blankNotebook("Lab", [
    newCell("python", "x", { hideCode: true, hideOutput: true }),
    newCell("text", "![cat](attachment:cat.png)", { attachments: { "cat.png": { "image/png": "AAAA" }, "gone.png": { "image/png": "BBBB" } } }),
  ]);
  const [code, words] = fromIpynb(toIpynb(nb)).notebook.cells;
  assert.ok(code.hideCode && code.hideOutput);
  assert.deepEqual(Object.keys(words.attachments), ["cat.png"]);
});

test("where a cell's output is shown, and how large its picture, come back too", () => {
  const picture = { type: "display", data: { "image/png": "iVBORw0KGgo=", "text/plain": "<Figure>" }, metadata: { "image/png": { width: 640, height: 480 } } };
  const nb = blankNotebook("Charts", [
    newCell("python", "plot()", { onCanvas: true, outputs: [picture] }),
    newCell("sql", "SELECT 1", { onCanvas: true }),
    newCell("python", "plot()", { outputs: [picture] }),
  ]);
  const file = toIpynb(nb);
  assert.deepEqual(file.cells[0].outputs[0].metadata, picture.metadata);   // where Jupyter keeps it
  const { cells } = fromIpynb(file).notebook;
  assert.deepEqual(cells.map((c) => [c.kind, !!c.onCanvas]), [["python", true], ["sql", true], ["python", false]]);
  assert.deepEqual(cells[0].outputs, [picture]);
  // A size that is no size is left out, whoever wrote it.
  file.cells[0].outputs[0].metadata = { "image/png": { width: "100%", height: null } };
  assert.equal(fromIpynb(file).notebook.cells[0].outputs[0].metadata, undefined);
});

test("a notebook from Jupyter opens, and says what won't run here", () => {
  const { notebook, notes } = fromIpynb({ cells: [
    { cell_type: "markdown", source: ["# Hello\n", "there"] },
    { cell_type: "code", source: "%%sql\nSELECT 1", outputs: [] },
    { cell_type: "code", source: ["%%html --isolated\n", "<h1>Hi</h1>"], outputs: [] },
    { cell_type: "code", source: "%%javascript\nlet x = 1", outputs: [] },
    { cell_type: "code", source: "!pip install numpy\n%matplotlib inline\nx = (7\n  % 3)", execution_count: 7,
      outputs: [{ output_type: "error", ename: "E", evalue: "", traceback: ["\u001b[31mred\u001b[0m"] }, { output_type: "execute_result", data: { "text/plain": ["a\n", "b"] } }] },
  ] }, "from-jupyter");
  assert.equal(notebook.name, "from-jupyter");
  assert.deepEqual(hearts(notebook), [{ kind: "text", source: "# Hello\nthere" }, { kind: "sql", source: "SELECT 1" },
    { kind: "web", source: "<h1>Hi</h1>", css: "", js: "" }, { kind: "javascript", source: "let x = 1" }, { kind: "python", source: "!pip install numpy\n%matplotlib inline\nx = (7\n  % 3)" }]);
  assert.equal(notebook.cells[4].outputs[0].text, "red");
  assert.equal(notebook.cells[4].outputs[1].data["text/plain"], "a\nb");
  assert.deepEqual(notes, []);
  for (const source of ["%%time\nf()", "x = 1\n!ls", "%timeit f()"]) assert.equal(fromIpynb({ cells: [{ cell_type: "code", source }] }).notes.length, 1, source);
});

test("a file that isn't a notebook is refused in words", () => {
  for (const not of ["{\"a\": 1}", "null", "[]"]) assert.throws(() => fromIpynb(not), /isn't a Jupyter notebook/);
  assert.throws(() => fromIpynb("half a fi"), SyntaxError);
});

test("files packed inside a notebook come out byte for byte, and their cell goes", () => {
  const files = [
    { path: "marks.csv", bytes: new TextEncoder().encode("name,mark\nZoë,7\n") },
    { path: "images/cat.png", bytes: Uint8Array.from({ length: 70_000 }, (_, i) => i * 7) },
    { path: "map.svg", bytes: new TextEncoder().encode("<svg/>") },
  ];
  const nb = everything();
  const { notebook, files: out } = fromIpynb(JSON.stringify(toPackedIpynb(nb, files)));
  assert.deepEqual(hearts(notebook), hearts(nb));
  assert.deepEqual(out.map((f) => [f.path, Buffer.from(f.bytes).toString("base64")]), files.map((f) => [f.path, Buffer.from(f.bytes).toString("base64")]));
});

test("a notebook saved as .py comes back with the same cells", () => {
  const nb = everything();
  const { notebook } = fromPy(toPy(nb));
  assert.equal(notebook.name, nb.name);
  assert.deepEqual(hearts(notebook), hearts(nb));
  // As Windows ends its lines, too.
  assert.deepEqual(hearts(fromPy(toPy(nb).replace(/\n/g, "\r\n")).notebook), hearts(nb));
});

test("any .py is a notebook: one cell, or one for each # %%", () => {
  assert.deepEqual(hearts(fromPy("import os\n\nprint(1)\n").notebook), [{ kind: "python", source: "import os\n\nprint(1)" }]);
  assert.deepEqual(hearts(fromPy("# %%\na = 1\n# %% [markdown]\n# Words\n# %%\nb = 2").notebook),
    [{ kind: "python", source: "a = 1" }, { kind: "text", source: "Words" }, { kind: "python", source: "b = 2" }]);
});

test("a link carries the cells, with no outputs, in letters an address can hold", async () => {
  const nb = everything();
  const code = await toShareCode(nb);
  assert.match(code, /^[\w-]+$/);
  const back = await fromShareCode(code);
  assert.equal(back.name, nb.name);
  assert.deepEqual(hearts(back), hearts(nb));
  assert.deepEqual(back.cells[1].outputs, []);
  await assert.rejects(fromShareCode(code.slice(0, -20)));
});
