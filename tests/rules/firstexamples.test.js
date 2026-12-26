// What there is to try on a first visit (app/firstexamples.js).

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { EXAMPLES, TURTLE } from "../../app/firstexamples.js";

test("each thing to try has its picture on light paper and on dark, and one number to change near its top", () => {
  for (const { id, change, code } of EXAMPLES) {
    for (const paper of ["", "-dark"]) assert.ok(existsSync(new URL(`../../style/first/${id}${paper}.png`, import.meta.url)), id + paper);
    const lines = code.split("\n");
    const at = lines.findIndex((line) => line.endsWith(` = ${change}`));
    assert.ok(at > 0 && at < 6, id);
  }
});

test("each says what this is, asks for a guess, and after a run says what happened and what to change", () => {
  for (const { id, title, about, guess, after, ask, answer, change, to, code } of EXAMPLES) {
    assert.ok(title && about.length > 200 && about.length <= 320, `${id}: ${about.length} letters, where there is room for 320 beside the picture`);
    for (const question of [guess, ask]) assert.ok(question.includes("?"), `${id}: ${question}`);
    for (const words of [after, answer]) assert.ok(words.length > 100 && words.length <= 350, `${id}: ${words.length} letters in “${words}”`);
    assert.notEqual(Number(to), Number(change), id);
    const lines = code.split("\n");
    assert.ok(lines.filter((line) => line.includes("#")).length > lines.length / 9, `${id}: comments that go on from there`);
    assert.ok(code.includes("import turtle"), `${id} is said to draw with a turtle: ${TURTLE}`);
  }
});

test("a comment is one line, however long, so that no # stands in the middle of a sentence", () => {
  for (const { id, code } of EXAMPLES) {
    const comments = code.split("\n").map((line) => /^ *# /.test(line));
    comments.forEach((is, at) => assert.ok(!is || !comments[at + 1], `${id}, line ${at + 1}`));
  }
});

test("their code fits beside the picture, and no name is a single letter", () => {
  for (const { id, code } of EXAMPLES) {
    for (const line of code.split("\n").filter((one) => !/^ *# /.test(one))) assert.ok(line.length <= 50, `${id}: ${line}`);
    const bare = code.replace(/#.*|f?"[^"]*"/g, "");
    assert.deepEqual(bare.match(/\b[a-zA-Z]\b/g), null, id);
  }
});

// The drawing stands on the page itself, whose paper is light or dark. Black
// is the page's own ink there (easel.js), and white only stands on a colour.
test("what they draw can be seen on light paper and on dark", () => {
  const COLOURS = { royalblue: "4169e1", chocolate: "d2691e", teal: "008080", mediumorchid: "ba55d3", gray: "808080", sienna: "a0522d", darkgoldenrod: "b8860b" };
  const css = readFileSync(new URL("../../style/dewcode.css", import.meta.url), "utf8");
  const papers = [...css.matchAll(/--paper: #([0-9a-f]{6})/g)].map((found) => found[1]);
  assert.ok(new Set(papers).size > 1);
  const light = (hex) => {
    const [red, green, blue] = hex.match(/../g).map((two) => parseInt(two, 16) / 255).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const contrast = (one, other) => { const [more, less] = [light(one), light(other)].sort((a, b) => b - a); return (more + 0.05) / (less + 0.05); };
  for (const [name, hex] of Object.entries(COLOURS)) {
    for (const paper of papers) assert.ok(contrast(hex, paper) >= 3, `${name} on ${paper}: ${contrast(hex, paper)}`);
  }
  const NAMED = /"([a-z]+)"/g, OTHERS = ["black", "white", "center", "right", "bold", "normal", "circle", "turtle", "heads", "tails", "even", "odd"];
  for (const { id, code, ...said } of EXAMPLES) {
    for (const [, word] of code.matchAll(NAMED)) assert.ok(word in COLOURS || OTHERS.includes(word), `${id}: ${word}`);
    for (const words of Object.values(said)) assert.doesNotMatch(words, /\b(black|white|dark)\b/, `${id}: which is another colour on the other paper`);
  }
});

test("what a teacher is told to check a computer with is there: Python first, and then a library", () => {
  const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
  const [, name, section] = read("index.html").match(/Python to try\. Choose <b>(.+?)<\/b> and press .*?go down to <b>(.+?)<\/b>/);
  assert.match(EXAMPLES.find((one) => one.name === name).code, /\u{1F410}|goat/iu);
  const { cells } = JSON.parse(read("notebooks/tour.ipynb"));
  const at = cells.findIndex(({ source }) => source.join("").startsWith(`## ${section}\n`));
  assert.match(cells[at + 1].source.join(""), /import matplotlib/);
});
