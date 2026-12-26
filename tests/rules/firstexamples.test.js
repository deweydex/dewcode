// What there is to try on a first visit (app/firstexamples.js).

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { EXAMPLES } from "../../app/firstexamples.js";

test("each thing to try has its picture, and one number to change near its top", () => {
  for (const { id, change, code } of EXAMPLES) {
    assert.ok(existsSync(new URL(`../../style/first/${id}.png`, import.meta.url)), id);
    const lines = code.split("\n");
    const at = lines.findIndex((line) => line.endsWith(` = ${change}`));
    assert.ok(at > 0 && at < 6, id);
  }
});

test("each says what there is to know first, briefly, and what to change its number to", () => {
  for (const { id, about, ask, change, to, code } of EXAMPLES) {
    assert.ok(about.length > 120 && about.length <= 300, `${id}: ${about.length} letters, where three lines hold 300`);
    assert.ok(ask.endsWith("?") && Number(to) !== Number(change), id);
    assert.ok((code.match(/#/g) || []).length > 5, `${id}: comments that go on from there`);
  }
});

test("their lines fit beside the picture, and no name is a single letter", () => {
  for (const { id, code } of EXAMPLES) {
    for (const line of code.split("\n")) assert.ok(line.length <= 49, `${id}: ${line}`);
    const bare = code.replace(/#.*|f?"[^"]*"/g, "");
    assert.deepEqual(bare.match(/\b[a-zA-Z]\b/g), null, id);
  }
});

test("the one a teacher is told to check a computer with is there, and needs a library", () => {
  const page = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  const [, name] = page.match(/Python to try\. Choose <b>(.+?)<\/b> and press/);
  assert.match(EXAMPLES.find((one) => one.name === name).code, /import matplotlib/);
});
