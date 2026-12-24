// The addresses a web page's code names: found, and nothing else touched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { inHtml, inCss, inJs, inSet, pathIn, firstScript, pathsOnPage } from "../../app/addresses.js";

// What was found, as address:line, and the text with NEW put in place of each.
function changed(read, text) {
  const found = [];
  const out = read(text, (address, as, line) => { if (as === "link") return null; found.push(`${address}:${line}`); return "NEW"; });
  return { found, out };
}

test("every file a page shows is found, with the line it is on", () => {
  const html = `<!-- <img src="no.png"> -->
<img alt="a > b" src='one.png' srcset="two.png, three.png 2x">
<video poster=four.png></video><div style="background: url('five.png')"></div>
<style>p { background: url(six.png) } /* url(no.png) */</style>
<script>const s = 'seven.png';</script><textarea><img src="no.png"></textarea>
<a href="page.html">p</a><link rel="stylesheet" href="eight.css"><link rel="next" href="no.html">`;
  const { found, out } = changed(inHtml, html);
  assert.deepEqual(found, ["one.png:2", "two.png:2", "three.png:2", "four.png:3", "five.png:3", "six.png:4", "seven.png:5", "eight.css:6"]);
  assert.equal(out.match(/NEW/g).length, 8);
  assert.equal(out.match(/no\.png/g).length, 3);
  assert.ok(out.includes('alt="a > b"') && out.includes('<a href="page.html">'));
});

test("code whose addresses are left alone is left as it was written, to the letter", () => {
  const odd = "<IMG SRC = 'a.png'  alt=x ><p title=\"src='b.png'\">it's 3 < 4 && 5 > 2</p><script>if (a < b) x = \"c.png\"</script><img src=";
  assert.equal(inHtml(odd, () => null), odd);
  assert.equal(inCss("a{} /* unclosed url(x.png)", () => null), "a{} /* unclosed url(x.png)");
  assert.equal(inJs("const it = `one ${'two.png'} three`; // don't", () => null), "const it = `one ${'two.png'} three`; // don't");
});

test("a stylesheet's pictures and imports are found, and its comments passed over", () => {
  const { found } = changed(inCss, '@import "more.css";\nbody { background: url( "sky.png" ), url(sea.png) }\n/* url(no.png) */\n@font-face { src: url(font.woff2) format("woff2") }');
  assert.deepEqual(found, ["more.css:1", "sky.png:2", "sea.png:2", "font.woff2:4"]);
});

test("in JavaScript, a string that could name a file is found, in HTML inside a string too", () => {
  const { found } = changed(inJs, "const cat = 'cat.png';\nbox.innerHTML = `<img src=\"dog.png\">`;\nlog('Well done. Next');");
  assert.deepEqual(found, ["dog.png:2", "cat.png:1"]);
  assert.deepEqual(changed(inSet, "a.png 1x, b.png 2x").found, ["a.png:1", "b.png:1"]);
});

test("an address is a path only when it could name a file here", () => {
  const paths = { "./a/../b.png?v=2#x": "b.png", "../my%20cat.png": "../my cat.png", "img\\cat.png": "img/cat.png", "/work/a.png": "/work/a.png", "100%.png": "100%.png" };
  for (const [address, path] of Object.entries(paths)) assert.equal(pathIn(address), path, address);
  for (const address of ["https://x.org/a.png", "//x.org/a", "data:,a", "#top", "mailto:a@b.c", "", "?page=2"]) assert.equal(pathIn(address), null, address);
});

test("a Web cell's three parts are read together, its links too", () => {
  const cell = { source: '<img src="cat.png"><a href="about.html">', css: "p { background: url(cat.png) }", js: "fetch('data/pets.json')" };
  assert.deepEqual([...pathsOnPage(cell)], ["cat.png", "about.html", "data/pets.json"]);
  assert.equal(firstScript("<!-- <script> --><p></p><script></script>"), 24);
  assert.equal(firstScript("<p>no script</p>"), -1);
});
