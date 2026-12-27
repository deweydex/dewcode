// How dewcode is coloured: every word must be easy to read (WCAG AA: 4.5 to 1),
// whatever page and accent a reader puts together.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contrast } from "../../app/colours.js";
import { LOOKS, coloursOf, mix } from "../../app/looks.js";

const usual = { look: "auto", page: null, accent: null, myLooks: [], contrast: "normal" };
const WORDS = ["ink", "pencil", "accent", "mark-ink", "error", "good"];
const CODE = ["code-keyword", "code-string", "code-number", "code-builtin", "pencil", "ink"];

function readsWell(s, least, called) {
  const c = coloursOf({ ...usual, ...s });
  for (const name of WORDS) assert.ok(contrast(c[`--${name}`], c["--paper"]) >= least, `${name} on ${called}`);
  for (const name of CODE) assert.ok(contrast(c[`--${name}`], c["--paper-sunk"]) >= least, `${name} in code on ${called}`);
  assert.ok(contrast(c["--accent-ink"], c["--accent"]) >= 4.5, `words on the accent of ${called}`);
}

test("every look reads well, in high contrast too", () => {
  for (const { id, page } of LOOKS) {
    readsWell({ look: id, page }, 4.5, id);
    readsWell({ look: id, page, contrast: "high" }, 7, `${id}, high`);
  }
});

test("so does any page with any accent", () => {
  const pages = ["#ffff00", "#ff69b4", "#0000ff", "#000000", "#00ff7f", "#8b0000", "#c0c0c0"];
  for (const page of pages) for (const accent of ["#ffff00", "#ffffff", "#000000", "#ff0000", page]) for (const look of ["auto", "plum"]) readsWell({ look, page, accent }, 4.5, `${page} with ${accent} from ${look}`);
});

test("Auto follows the computer, with an accent for each of its two pages", () => {
  assert.equal(coloursOf(usual)["data-theme"], null);
  assert.equal(coloursOf(usual)["--accent"], null);
  const [, light, dark] = /^light-dark\((#\w+), (#\w+)\)$/.exec(coloursOf({ ...usual, accent: "#7a3e9d" })["--accent"]);
  assert.equal(light, "#7a3e9d");
  assert.ok(contrast(dark, LOOKS[1].page) >= 4.5);
});

test("a look of the reader's own has the code colours of the one it was made from", () => {
  const mine = { id: "mine-1", name: "Mine", from: "plum", page: "#2a1b33", accent: "#ff9ec4" };
  assert.deepEqual(coloursOf({ ...usual, look: "mine-1", myLooks: [mine] }), coloursOf({ ...usual, look: "plum" }));
});

test("Dew and Night are the stylesheet's own colours", () => {
  const css = readFileSync(new URL("../../style/dewcode.css", import.meta.url), "utf8");
  for (const [{ page, ink, accent }, from] of [[LOOKS[0], ":root {"], [LOOKS[1], ':root[data-theme="dark"] {']]) {
    const rule = css.slice(css.indexOf(from), css.indexOf("}", css.indexOf(from)));
    for (const [name, colour] of Object.entries({ paper: page, ink, accent })) assert.ok(rule.includes(`--${name}: ${colour}`), `${name} in ${from}`);
  }
  assert.equal(mix("#000000", "#ffffff", 0.5), "#808080");
});
