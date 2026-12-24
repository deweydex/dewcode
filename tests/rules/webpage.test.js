// The page a Web cell makes, as one file and as separate files.
import { test } from "node:test";
import assert from "node:assert/strict";
import { onePage, siteFiles, stillPage, pageTitle } from "../../app/webpage.js";

const cell = { source: "<h1>My <em>cats</em></h1>", css: "h1 { color: teal; }", js: "document.title = '</script>';" };
const count = (text, piece) => text.split(piece).length - 1;

test("one file holds the page's HTML, CSS and JavaScript, each where it belongs", () => {
  const page = onePage(cell, "Cats & dogs");
  assert.match(page, /^<!doctype html>/);
  assert.ok(page.includes("<title>Cats &amp; dogs</title>"));
  const at = ["<style>", "</head>", "<h1>", "<script>", "</body>"].map((piece) => page.indexOf(piece));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  // What a student's own string says can't close the script it is in.
  assert.equal(count(page, "</script>"), 1);
});

test("a whole page a student wrote stays their page", () => {
  const whole = { ...cell, source: "<html lang=\"ga\">\n<head><title>Mine</title></head>\n<body class=\"x\">\n<p>Dia dhuit</p>\n</body>\n</html>" };
  const page = onePage(whole, "Other");
  assert.equal(count(page.toLowerCase(), "<html"), 1);
  assert.ok(page.includes('lang="ga"') && page.includes('class="x"') && !page.includes("Other"));
  assert.ok(page.indexOf("<style>") < page.indexOf("</head>") && page.indexOf("<script>") > page.indexOf("Dia dhuit"));
});

test("separate files are linked to each other, and there are always the three", () => {
  const files = siteFiles(cell, "Cats");
  assert.deepEqual(files.map((f) => f.name), ["index.html", "style.css", "script.js"]);
  assert.ok(files[0].text.includes('href="style.css"') && files[0].text.includes('src="script.js"'));
  assert.equal(files[2].text.trim(), cell.js);
  assert.equal(siteFiles({ source: "<p>Hi</p>" }, "Hi").length, 3);
});

test("a file of the student's own called style.css keeps its name", () => {
  const files = siteFiles(cell, "Cats", new Set(["style.css"]));
  assert.deepEqual(files.map((f) => f.name), ["index.html", "style-2.css", "script.js"]);
  assert.ok(files[0].text.includes('href="style-2.css"'));
});

test("a page to read has no script, and a page is named by its title or first heading", () => {
  assert.ok(!stillPage(cell).includes("<script"));
  assert.equal(pageTitle(cell, "Page"), "My cats");
  assert.equal(pageTitle({ source: "<title> A  b </title><h1>c</h1>" }, "Page"), "A b");
  assert.equal(pageTitle({ source: "<p>x</p>" }, "Page"), "Page");
});
