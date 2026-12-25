// The words marked in the Tour and the examples, as <dfn>loop</dfn>. A marked
// word promises a note in the Reference, so each has to lead to one.

import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { findTopics, parseReference } from "../../app/topics.js";

const at = (path) => new URL(`../../${path}`, import.meta.url);
const sections = readdirSync(at("reference")).filter((f) => f.endsWith(".md")).flatMap((f) => parseReference(readFileSync(at(`reference/${f}`), "utf8")).sections)
  .map((s) => ({ title: s.title, entries: s.entries.map((e) => ({ title: e.title.toLowerCase(), text: e.text.toLowerCase(), code: "" })) }));

for (const path of ["notebooks/tour.ipynb", ...readdirSync(at("examples")).filter((f) => f.endsWith(".ipynb")).map((f) => `examples/${f}`)]) {
  test(`every word marked in ${path} has a note in the Reference`, () => {
    const words = JSON.parse(readFileSync(at(path), "utf8")).cells.filter((c) => c.cell_type === "markdown").map((c) => [c.source].flat().join("")).join("\n");
    const marked = [...words.matchAll(/<dfn>(.+?)<\/dfn>/g)].map((m) => m[1].replaceAll("`", ""));
    assert.ok(marked.length, "nothing is marked");
    const missing = marked.filter((word) => {
      const { named, others } = findTopics(sections, word.toLowerCase().split(" "));
      return !named.length && !others.length;
    });
    assert.deepEqual(missing, []);
  });
}
