// A colour in each of its forms, and the accents in the stylesheet, which
// must be read easily on the page and with text on them (WCAG AA: 4.5 to 1).

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

// Each rule in the stylesheet with an accent or a paper in it: { selector: { name: hex } }.
const css = readFileSync(new URL("../../style/dewcode.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = {};
for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  for (const [, name, hex] of body.matchAll(/--(accent|accent-ink|paper):\s*(#[0-9a-f]+)/g)) (rules[selector.trim()] ||= {})[name] ||= toHex(hex);
}

test("every accent reads on the page, and text reads on it, in the light and the dark", () => {
  const accents = [...new Set(Object.keys(rules).flatMap((s) => s.match(/data-accent="(\w+)"/)?.[1] ?? []))];
  assert.deepEqual(accents.sort(), ["heather", "moss", "rust", "sea", "slate"]);
  const [light, dark] = [rules[":root"], rules[':root[data-theme="dark"]']];
  // A computer set to dark gives what choosing Dark does.
  const systemDark = ':root:not([data-theme="light"])';
  assert.deepEqual(rules[systemDark], dark);
  for (const accent of ["", ...accents]) {
    const chosen = accent && `[data-accent="${accent}"]`;
    const inDark = `:root${chosen}[data-theme="dark"]`;
    if (accent) assert.deepEqual(rules[`:root${chosen}:not([data-theme="light"])`], rules[inDark], accent);
    for (const [theme, look] of [["light", { ...light, ...rules[`:root${chosen}`] }], ["dark", { ...dark, ...rules[inDark] }]]) {
      assert.ok(contrast(look.accent, look.paper) >= 4.5, `${accent || "ink"} on the ${theme} page`);
      assert.ok(contrast(look.accent, look["accent-ink"]) >= 4.5, `text on ${accent || "ink"} in the ${theme}`);
    }
  }
});
