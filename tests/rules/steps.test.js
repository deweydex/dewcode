// Going through a run a step at a time: what there is to see at each. What is
// kept of a run is checked in tests/test_steps.py, and these are made as it makes them.

import test from "node:test";
import assert from "node:assert/strict";
import { outputAt, stepsOf } from "../../app/steps.js";

const code = (title, last = {}) => ({ title, source: "", last });
const run = (steps, { before = {}, codes = [code("cell 1")] } = {}) => stepsOf(JSON.stringify({ codes, before, steps }));
// A step's tables, as { title: { name: value } }, the cell's own under "".
const seen = ({ tables }) => tables.map(({ title, rows }) => [title || "", Object.fromEntries(rows.map(({ name, value }) => [name, value]))]);

const CALL = [
  { line: 5, names: [[0, "size", "2"]] },
  { line: 1, into: "double", code: 0, from: 6, names: [[1, "n", "2"]] },
  { line: 2, names: [[1, "n", "4"]] },
  { line: 3, back: "4" },
  { line: 6, names: [[0, "size", "4"]] },
];

test("a function's names are there while it runs, over the cell's, and gone after", () => {
  const { at } = run(CALL, { before: { old: "1" } });
  assert.deepEqual(seen(at(0)), [["", { old: "1", size: "2" }]]);
  assert.deepEqual(seen(at(2)), [["", { old: "1", size: "2" }], ["double", { n: "4" }]]);
  assert.equal(at(3).tables[1].back, "4");
  assert.deepEqual(at(3).waiting, [[6, 6]]);
  assert.deepEqual(seen(at(4)), [["", { old: "1", size: "4" }]]);
});

test("a step is the same whichever way it is come to", () => {
  const one = run(CALL);
  const forward = [0, 1, 2, 3, 4].map((n) => JSON.stringify(one.at(n)));
  const back = [4, 3, 2, 1, 0].map((n) => JSON.stringify(one.at(n))).reverse();
  assert.deepEqual(back, forward);
});

test("what a step changed is marked, with what it was", () => {
  const [size] = run(CALL).at(4).tables[0].rows;
  assert.deepEqual([size.changed, size.was], [true, "2"]);
  const [still] = run(CALL).at(2).tables[0].rows;
  assert.deepEqual([still.changed, still.was], [false, null]);
});

test("a function that calls itself shows the last few calls, and how many there are between", () => {
  const steps = Array.from({ length: 10 }, (_, n) => ({ line: 2, into: "deep", code: 0, from: n ? 3 : 5, names: [[n + 1, "n", String(n)]] }));
  const { tables, between, waiting } = run([{ line: 1 }, ...steps]).at(10);
  assert.deepEqual(tables.map(({ rows }) => rows[0]?.value), [undefined, "7", "8", "9"]);
  assert.equal(between, 7);
  assert.deepEqual(waiting, [[3, 3], [5, 5]]);   // a line that waits many times over is one line
});

test("a statement over several lines is marked whole, and another cell's code is shown", () => {
  const codes = [code("cell 2", { 1: 3 }), code("cell 1")];
  const { at } = run([{ line: 1 }, { line: 7, into: "far", code: 1, from: 1 }], { codes });
  assert.deepEqual(at(0).lines, [1, 3]);
  assert.deepEqual([at(1).lines, at(1).elsewhere.title, at(1).waiting], [[7, 7], "cell 1", [[1, 3]]]);
});

test("what was printed by a step is there, and what that step printed is new", () => {
  const outputs = [{ type: "stream", text: "one\ntwo\n" }, { type: "display", data: {} }, { type: "stream", text: "three\n" }, { type: "result", data: {} }];
  const { at } = run([{ line: 1, out: 4 }, { line: 2, out: 8 }, { line: 3, shown: 1 }, { line: 4, out: 14 }]);
  const words = (n) => outputAt(outputs, at(n), n ? at(n - 1) : undefined).map((part) => (part.output.type === "stream" ? [part.old, part.new, part.later] : part.isLater ? "later" : part.isNew));
  assert.deepEqual(words(0), [["", "one\n", "two\n"], "later", ["", "", "three\n"], "later"]);
  assert.deepEqual(words(1), [["one\n", "two\n", ""], "later", ["", "", "three\n"], "later"]);
  assert.deepEqual(words(2), [["one\ntwo\n", "", ""], true, ["", "", "three\n"], "later"]);
  assert.deepEqual(words(3), [["one\ntwo\n", "", ""], false, ["", "three\n", ""], true]);   // the last step has the last value too
});

test("a name has every value of the run, and those of a function are that call's own", () => {
  const twice = [...CALL, { line: 1, into: "double", code: 0, from: 7, names: [[1, "n", "9"]] }, { line: 3, back: "9" }, { line: 7, names: [[0, "size", "9"]] }];
  const { at } = run(twice, { before: { old: "1" } });
  const [old, size] = at(4).tables[0].rows;
  assert.deepEqual([old.values, old.now], [[[-1, "1"]], 0]);
  assert.deepEqual([size.values, size.now], [[[0, "2"], [4, "4"], [7, "9"]], 1]);
  assert.deepEqual(at(1).tables[1].rows[0].values, [[1, "2"], [2, "4"]]);
  assert.deepEqual(at(5).tables[1].rows[0].values, [[5, "9"]]);
  assert.deepEqual([at(1).tables[1].done, at(5).tables[1].done], [4, 7]);
});

test("a step in a loop says which turn it is, of how many", () => {
  const loops = { 1: 4, 3: 4 };
  const lines = [1, 2, 3, 4, 3, 4, 3, 1, 2, 3, 4, 3, 1, 5];
  const { at, turns } = run(lines.map((line) => ({ line })), { codes: [{ ...code("cell 1"), loops }] });
  assert.deepEqual(lines.map((_, n) => { const { turn } = at(n); return turn && `${turn.n}/${turn.of}`; }),
    ["1/2", "1/2", "1/2", "1/2", "2/2", "2/2", null, "2/2", "2/2", "1/1", "1/1", null, null, null]);
  assert.deepEqual(turns, [0, 7]);
});
