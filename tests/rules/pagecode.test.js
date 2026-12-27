// Reading a website's files: what is where in its HTML, CSS and JavaScript, and
// what a slider can change.

import { test } from "node:test";
import assert from "node:assert/strict";

import { betweenQuotes, colourLike, hexOf, knobs, looseNames, nearest, numberLike, rangeOf, readCode, rewritten, stamped, thingAt } from "../../app/pagecode.js";

const PAGE = `<!doctype html>
<html>
<head><title>Sky</title><link rel="stylesheet" href="style.css"></head>
<body>
  <h1 id="top" class="big red">Hi &amp; hello</h1>
  <p>Some <b>bold</b> words</p>
  <div class='card'></div>
</body>
</html>`;
const cut = (text, { from, to }) => text.slice(from, to);

test("each thing in the HTML is known by its number, its names and where it is written", () => {
  const { things } = readCode("html", PAGE);
  assert.deepEqual(things.map((thing) => thing.tag), ["html", "head", "title", "link", "body", "h1", "p", "b", "div"]);
  const [heading, paragraph, bold, card] = things.slice(5);
  assert.deepEqual([heading.id, heading.classes, card.classes], ["top", ["big", "red"], ["card"]]);
  assert.equal(cut(PAGE, heading.words), "Hi &amp; hello");
  assert.equal(cut(PAGE, paragraph.words), "Some <b>bold</b> words");
  assert.equal(things[4].words, null);   // <body> holds more than words
  assert.equal(things[bold.parent], paragraph);
  assert.equal(thingAt(things, PAGE.indexOf("bold")), bold);
});

test("words typed over on the page go into the HTML among the tags as they were written", () => {
  const html = `<p>Fish &amp; chips, <a  href='menu.html'>our <b>whole</b>\n   menu</a><br>caf&#233; <!-- open late --> here</p><p>Next</p>`;
  const { things } = readCode("html", html);
  const inside = (...now) => rewritten(html, things, 0, now);
  const menu = (...now) => ({ n: 1, now });
  const same = ["Fish & chips, ", menu("our ", { n: 2, now: ["whole"] }, "\n   menu"), { n: 3, now: [] }];
  assert.equal(inside(...same, "café ", { note: " open late " }, " here"), cut(html, things[0].words));
  assert.equal(inside("Soup < ", menu("our menu")), "Soup &lt; <a  href='menu.html'>our menu</a>");
  assert.equal(things[4].from, html.indexOf("<p>Next"));
});

test("a string in the JavaScript is known whole, or as the pieces around the values in it", () => {
  const js = 'const night = 4;\nsay("Look up", `Night ${night} of 30`, `Moon`, "a\\"b");';
  const { quoted } = readCode("javascript", js);
  assert.deepEqual(quoted.map(({ words, whole }) => [words, whole]), [["Look up", true], ["Night ", false], [" of 30", false], ["Moon", true], ['a"b', true]]);
  for (const one of quoted) assert.equal(cut(js, one), one.written);
  assert.equal(betweenQuotes('say "hi" \\ now', '"'), 'say \\"hi\\" \\\\ now');
  assert.equal(betweenQuotes("${night}", "`"), "\\${night}");
});

test("numbers go into the page that is drawn, and nothing else in it moves", () => {
  const { things } = readCode("html", PAGE);
  const out = stamped(PAGE, things);
  assert.match(out, /<h1 data-dew="5" id="top"/);
  assert.equal(out.replace(/ data-dew="\d+"/g, ""), PAGE);
});

test("rules are found with the @media around them, in a stylesheet and in a <style>", () => {
  const css = ".card { color: red }\n@media (max-width: 700px) and (min-width: 20em) { .card, h2 { color: blue } }\n@keyframes go { from { top: 0 } }\n.box { & b, i { top: 1px } }";
  const { rules, media } = readCode("css", css);
  assert.deepEqual(rules.map((rule) => [rule.selector, rule.when]), [[".card", []], [".card, h2", ["(max-width: 700px) and (min-width: 20em)"]], [".box", []], [":is(.box) b, :is(.box) i", []]]);
  assert.deepEqual(media.map(({ widths }) => widths), [[700, 320]]);
  const inPage = `<p>x</p><style>${css}</style>`;
  assert.deepEqual(readCode("html", inPage).rules.map((rule) => cut(inPage, rule)), rules.map((rule) => cut(css, rule)));
});

test("what the JavaScript asks for comes with every statement that uses the answer", () => {
  const js = `const moon = document.querySelector("#moon");
const next = document.getElementById("next");
next.addEventListener("click", () => {
  const light = 20;
  moon.style.width = light + "px";
});`;
  const { asks, whole } = readCode("javascript", js);
  assert.deepEqual(asks.map((ask) => ask.selector), ["#moon", "#next"]);
  assert.deepEqual(asks[0].spans.map((span) => cut(js, span)), ['const moon = document.querySelector("#moon");', 'moon.style.width = light + "px";', "const light = 20;"]);
  assert.equal(whole, true);
  assert.equal(readCode("javascript", js.slice(0, -3)).whole, false);
  assert.deepEqual(readCode("html", `<p>x</p><script>${js}</script>`).asks.map((ask) => ask.selector), ["#moon", "#next"]);
});

const file = (id, language, text) => ({ id, text, read: readCode(language, text) });
const loose = (html, ...files) => looseNames([readCode("html", html)], files).map((one) => [one.file, `${one.mark}${one.name}`, one.near]);

test("a name nothing on the page has is said, with the one it is most like", () => {
  const html = '<h1 id="title">x</h1><button id="next" class="card">x</button>';
  const script = file("js", "javascript", 'const next = document.querySelector("#nxt");\ndocument.getElementById("Title");\ndocument.querySelector("#clouds");\nnext.x();');
  assert.deepEqual(loose(html, script), [["js", "#nxt", "next"], ["js", "#Title", "title"], ["js", "#clouds", null]]);
  const [first, second] = looseNames([readCode("html", html)], [script]);
  assert.deepEqual([cut(script.text, first), cut(script.text, second)], ["nxt", "Title"]);
});

test("in CSS only a slip is said, and a name the script makes is left alone", () => {
  const html = '<p class="card">x</p>';
  const css = ".crad { top: 0 }\n.footer { top: 0 }\n.carb { top: 0 }\n#fff { color: #abc }";
  assert.deepEqual(loose(html, file("css", "css", css), file("js", "javascript", 'el.classList.add("carb");')), [["css", ".crad", "card"]]);
  assert.deepEqual(loose(html, file("js", "javascript", 'box.innerHTML = `<b id="total"></b>`;\ndocument.querySelector("#total");')), []);
});

test("a slip is a letter or two, and a short name must be nearly right", () => {
  assert.equal(nearest("buton", ["button", "box"]), "button");
  assert.equal(nearest("Moon", ["moon"]), "moon");
  assert.equal(nearest("box", ["fig"]), null);
  assert.equal(nearest("a", ["b"]), null);
});

const CSS = "h1 { margin: 0 -4px; color: teal; background: rgb(1, 2, 3); border: 2px solid #fff; grid-template-columns: repeat(3, 1fr); font-family: Tan }\n@media (max-width: 700px) { p { color: hsl(200, 50%, 40%); --big: 1.5em } }";

test("a slider is offered for every number and colour, and says what it is of", () => {
  const found = knobs("css", CSS);
  assert.deepEqual(found.map((knob) => cut(CSS, knob)), ["0", "-4px", "teal", "rgb(1, 2, 3)", "2px", "#fff", "3", "1fr", "700px", "200", "50%", "40%", "1.5em"]);
  assert.deepEqual([found[1].property, found[1].of], ["margin", "h1"]);
  assert.deepEqual(found[2].colour.rgb, [0, 128, 128]);
  assert.deepEqual(found.at(-1).property, "--big");
  // Only what is between the two places, for a long file.
  assert.equal(knobs("css", CSS, 0, 25).length, 2);
});

test("a slider works in a <style> and a style in HTML too, and not on what only looks like CSS", () => {
  const html = '<p style="color: red; padding: 4px" title="width: 9px">12px</p><style>b { top: 3px }</style>';
  assert.deepEqual(knobs("html", html).map((knob) => cut(html, knob)), ["red", "4px", "3px"]);
  assert.deepEqual(knobs("javascript", "const x = 3;"), []);
});

test("a slider writes a number and a colour the way they were written", () => {
  const [zero, below, , , border] = knobs("css", CSS);
  assert.equal(numberLike(zero, 12, 1), "12px");
  assert.equal(numberLike(zero, 0, 1), "0");
  assert.equal(numberLike(below, -6, 1), "-6px");
  assert.equal(numberLike(border, 3, 1), "3px");
  assert.equal(numberLike({ value: 1.5, unit: "", property: "line-height" }, 1.7000000000000002, 0.05), "1.7");
  assert.equal(colourLike("teal", { rgb: [255, 0, 10], alpha: null }), "#ff000a");
  assert.equal(colourLike("rgba(1, 2, 3, 0.5)", { rgb: [4, 5, 6], alpha: "0.5" }), "rgba(4, 5, 6, 0.5)");
  assert.equal(hexOf([0, 128, 128]), "#008080");
});

test("a slider starts where the number is, whatever it is of", () => {
  for (const knob of knobs("css", `a { opacity: 0.4; font-weight: 700; line-height: 1.5; width: 960px; margin: -30px; rotate: 45deg; width: 150%; order: -2; z-index: 30; top: 9999px; letter-spacing: -0.02em; color: hsl(359, 100%, 50%) } ${CSS}`)) {
    if (knob.kind !== "number") continue;
    const [least, most, step] = rangeOf(knob);
    assert.ok(least <= knob.value && knob.value <= most && step > 0, `${knob.property}: ${knob.value}${knob.unit} in ${least} to ${most}`);
  }
});
