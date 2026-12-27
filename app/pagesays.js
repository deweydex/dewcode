// What is said under a page on show (shownpage.js, webcell.js) of the files it
// names and wasn't given, and of a link pressed that can't be followed there.

import { missingOnPage } from "./missing.js";
import { PAGE_MOST } from "./pagefiles.js";
import { el } from "./ui.js";
import * as work from "./work.js";

// What a page names and couldn't be given, to go under it. A Web cell's can
// be downloaded with all of it; one that is a file is in My work already.
export function leftOut(page, here) {
  const said = page.missing.map((asked) => missingOnPage(asked, here));
  const big = page.tooBig;
  if (big.length) {
    said.push(el("p", { class: "note" }, `Left out: ${big.map((i) => i.name).join(", ")}. A page shown here can carry ${PAGE_MOST / 1024 / 1024} MB of files.${here.page ? "" : ` Download the page as separate files and ${big.length === 1 ? "it goes" : "they go"} too.`}`));
  }
  return said;
}

// A file its JavaScript asked for as it ran, said once. One too big to give
// has been named already.
export function sayMissing(under, path, page, here) {
  if (typeof path !== "string" || page.tooBig.includes(work.tree.resolve(path, here.folder))) return;
  if ([...under.querySelectorAll("[data-path]")].some((box) => box.dataset.path === path)) return;
  under.append(missingOnPage({ path, folder: here.folder }, here));
}

// Where the last link pressed goes, when it can't be followed here.
export function sayLink(under, ...words) {
  const said = el("p", { class: "note link-note" }, "That link goes to ", ...words);
  const last = under.querySelector(".link-note");
  if (last) last.replaceWith(said); else under.append(said);
}

// An address on the web is a link to open; anything else is named as it is.
export const webLink = (to) => (/^(https?:)?\/\//i.test(to) ? el("a", { href: to, target: "_blank", rel: "noopener" }, to) : to);
