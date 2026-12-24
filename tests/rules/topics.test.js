// What a search of the Reference finds, and in what order, in the notes as
// they are: a teacher who changes them may have to change a name here.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findTopics, parseReference } from "../../app/topics.js";

const small = (e) => ({ title: e.title.toLowerCase(), text: e.text.toLowerCase(), code: e.examples.map((x) => x.code).join("\n").toLowerCase() });
const notes = parseReference(readFileSync(new URL("../../reference/python.md", import.meta.url), "utf8"));
const sections = notes.sections.map((s) => ({ title: s.title, entries: s.entries.map(small) }));
const find = (typed) => { const { named, others } = findTopics(sections, typed.split(" ")); return { named: named.map((s) => s.title), others: others.map((e) => e.title), found: others }; };

test("a section named for what is typed comes whole, then the topics elsewhere, named for it first", () => {
  const { named, others, found } = find("list");
  assert.deepEqual(named, ["Lists"]);
  assert.equal(others[0], "for over a list");
  const inLists = sections.find((s) => s.title === "Lists").entries.map((e) => e.title);
  assert.ok(!others.some((title) => inLists.includes(title)));
  const lastNamed = found.findLastIndex((e) => /\blist/.test(e.title));
  const firstSaid = found.findIndex((e) => !/\blist/.test(e.title));
  assert.ok(firstSaid > lastNamed);
});

test("an example's code counts only when nothing else is found", () => {
  const { others, found } = find("print");
  assert.equal(others[0], "print()");
  assert.ok(found.every((e) => /\bprint/.test(`${e.title}\n${e.text}`)));
  const only = findTopics([{ title: "S", entries: [{ title: "a", text: "b", code: "sorted(marks)" }] }], ["marks"]);
  assert.deepEqual(only.others.map((e) => e.title), ["a"]);
});

test("a word is found where a word starts, and every word typed has to be there", () => {
  const S = [{ title: "S", entries: [{ title: "enlist", text: "", code: "" }, { title: "lists of names", text: "", code: "" }, { title: "f(x)", text: "", code: "" }] }];
  const titles = (...words) => findTopics(S, words).others.map((e) => e.title);
  assert.deepEqual(titles("list"), ["lists of names"]);
  assert.deepEqual(titles("list", "name"), ["lists of names"]);
  assert.deepEqual(titles("list", "marks"), []);
  assert.deepEqual(titles("(x"), ["f(x)"]);
});
