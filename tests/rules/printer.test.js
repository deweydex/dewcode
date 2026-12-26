// What code prints on its way to the page: all of it, up to a limit, and then
// the end of it.

import assert from "node:assert/strict";
import { test } from "node:test";
import { printer } from "../../app/printer.js";

function listen() {
  const said = [];
  return { said, words: () => said.map((o) => o.text).join(""), ...printer((o) => said.push(o)) };
}

test("what is printed is passed on as it is printed", () => {
  const { said, print, showEnd } = listen();
  assert.equal(print("stdout", "one\n"), true);
  print("stderr", "two\n");
  showEnd();
  assert.deepEqual(said, [{ type: "stream", name: "stdout", text: "one\n" }, { type: "stream", name: "stderr", text: "two\n" }]);
});

test("past the limit one note says so, and the end comes when it is asked for", () => {
  const { said, print, showEnd } = listen();
  for (let n = 1; n <= 500_000; n++) print("stdout", `line ${n}\n`);
  assert.equal(said.filter((o) => o.type === "note").length, 1);
  const note = said.findIndex((o) => o.type === "note");
  assert.match(said[note - 1].text, /^line \d+\n$/);   // whole, though the limit falls inside it
  assert.ok(said.slice(note + 1).every((o) => o.end === "moving"));
  assert.equal(print("stdout", "last\n"), false);
  showEnd();
  assert.equal(said.at(-1).end, "done");
  assert.match(said.at(-1).text, /^line \d+\n[^]*line 500000\nlast\n$/);
  assert.ok(said.at(-1).text.length <= 10_000);
  const before = said.length;
  showEnd();   // once only
  assert.equal(said.length, before);
});

test("one very long piece is cut, and nothing is lost where the end begins at the cut", () => {
  const { said, words, print, showEnd } = listen();
  print("stdout", "x".repeat(100_000) + "the end");
  showEnd();
  assert.deepEqual(said.map((o) => [o.type, o.end]), [["stream", undefined], ["note", undefined], ["stream", "moving"], ["stream", "done"]]);
  assert.ok(words().endsWith("the end"));
  assert.equal(said[0].text.length + said.at(-1).text.length, 100_007);
});

test("the next run begins with all of its room", () => {
  const { said, print, begin } = listen();
  print("stdout", "x".repeat(200_000));
  begin();
  said.length = 0;
  print("stdout", "y");
  assert.deepEqual(said, [{ type: "stream", name: "stdout", text: "y" }]);
});

test("the reader can choose to have no more of it shown, or the code stopped", () => {
  for (const [choice, after] of [["beginning", ["note"]], ["stop", ["note", "stop"]]]) {
    const { said, print, begin, showEnd } = listen();
    begin(choice);
    for (let n = 1; n <= 200_000; n++) print("stdout", "again\n");
    showEnd();
    assert.deepEqual(said.filter((o) => o.type !== "stream").map((o) => o.type), after);
    assert.equal(said.findLast((o) => o.type === "stream").end, undefined);
  }
});
