// A colour in each of its forms, and how well one reads on another.

import test from "node:test";
import assert from "node:assert/strict";
import { contrast, hsl, nearestName, rgb, toHex } from "../../app/colours.js";

test("a colour typed as a hex code or a name is understood, and anything else isn't", () => {
  for (const [typed, hex] of [["#2A7F62", "#2a7f62"], ["2a7f62", "#2a7f62"], ["#abc", "#aabbcc"], [" Teal ", "#008080"], ["rebeccapurple", "#663399"], ["not a colour", null], ["#12345", null], ["", null]]) assert.equal(toHex(typed), hex, typed);
});

test("a colour has its rgb(), its hsl() and the nearest of CSS's names", () => {
  assert.deepEqual(rgb("#2a7f62"), [42, 127, 98]);
  for (const [hex, form] of [["#2a7f62", [160, 50, 33]], ["#ff0000", [0, 100, 50]], ["#0000ff", [240, 100, 50]], ["#808080", [0, 0, 50]], ["#ffffff", [0, 0, 100]]]) assert.deepEqual(hsl(hex), form, hex);
  assert.deepEqual([nearestName("#008080").name, nearestName("#008080").exact], ["teal", true]);
  assert.deepEqual([nearestName("#2a7f62").name, nearestName("#2a7f62").exact], ["seagreen", false]);
});

test("how well one colour reads on another", () => {
  assert.equal(contrast("#000000", "#ffffff"), 21);
  assert.equal(contrast("#ffffff", "#ffffff"), 1);
  assert.equal(contrast("#767676", "#ffffff").toFixed(2), "4.54");
});
