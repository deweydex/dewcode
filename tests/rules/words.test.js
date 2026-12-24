// Numbers as a reader meets them.

import test from "node:test";
import assert from "node:assert/strict";
import { DAY, ago, count, sizeWords } from "../../app/words.js";

test("one is not many, and a long number is easy to read", () => {
  assert.deepEqual([count(0, "file"), count(1, "file"), count(2, "file"), count(1204, "row")], ["0 files", "1 file", "2 files", "1,204 rows"]);
  assert.equal(count(2, "copy", "copies"), "2 copies");
});

test("a size is said in the unit that suits it", () => {
  assert.deepEqual([1, 900, 1024, 20 * 1024, 3 * 1024 * 1024].map(sizeWords), ["1 byte", "900 bytes", "1.0 KB", "20 KB", "3.0 MB"]);
});

test("days ago", () => {
  assert.deepEqual([0, 1.5, 12].map((days) => ago(Date.now() - days * DAY)), ["today", "yesterday", "12 days ago"]);
  assert.equal(ago(undefined), "never");
});
