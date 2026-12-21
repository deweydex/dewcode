// KaTeX's styles and fonts, for ../vendor/katex/. Browsers dewcode supports
// all read WOFF2, so only those fonts are kept, and the styles name only them.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const from = "node_modules/katex/dist";
const to = "../vendor/katex";
mkdirSync(`${to}/fonts`, { recursive: true });
for (const name of readdirSync(`${from}/fonts`)) {
  if (name.endsWith(".woff2")) copyFileSync(`${from}/fonts/${name}`, `${to}/fonts/${name}`);
}
const css = readFileSync(`${from}/katex.min.css`, "utf8")
  .replace(/,url\(fonts\/[^)]+\.woff\) format\("woff"\),url\(fonts\/[^)]+\.ttf\) format\("truetype"\)/g, "");
if (/\.woff\)|\.ttf\)/.test(css)) throw new Error("katex.min.css names fonts other than WOFF2: update katex-assets.mjs");
writeFileSync(`${to}/katex.css`, css);
