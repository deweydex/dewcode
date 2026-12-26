// What code prints on its way to the page: all of it, and a note once there is
// a great deal.

import assert from "node:assert/strict";
import { test } from "node:test";
import { printer } from "../../app/printer.js";

function listen() {
  const said = [];
  return { said, ...printer((o) => said.push(o)) };
}

test("what is printed is passed on as it is printed", () => {
  const { said, print } = listen();
  print("stdout", "one\n");
  print("stderr", "two\n");
  assert.deepEqual(said, [{ type: "stream", name: "stdout", text: "one\n" }, { type: "stream", name: "stderr", text: "two\n" }]);
});

test("a great deal is all passed on, in fewer pieces, with one note", () => {
  const { said, print, flush } = listen();
  let all = "";
  for (let n = 1; n <= 200_000; n++) { all += `line ${n}\n`; print("stdout", `line ${n}\n`); }
  flush();
  const streams = said.filter((o) => o.type === "stream");
  assert.equal(streams.map((o) => o.text).join(""), all);
  assert.ok(streams.length < 15_000);
  assert.equal(said.filter((o) => o.type === "note").length, 1);
});
