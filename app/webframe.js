// A page running on the page: a Web cell's, or the one an .html file makes.
// It is closed off in a sandboxed frame, so its script can't reach dewcode or
// the student's work, and it says by message (webpage.js) how tall it is,
// what it prints, what it asks for and which links are pressed.

import { el } from "./ui.js";
import { hintForJavaScript } from "./jserrors.js";
import * as work from "./work.js";
import { framePage } from "./webpage.js";
import { PAGE_MOST } from "./pagefiles.js";
import { missingOnPage } from "./missing.js";
import { appendOutput } from "./outputs.js";
import { stuckWords, watchPage } from "./stuck.js";

// output: where the page is drawn, with what it says under it.
// here(): who is looking for files (missing.js). onLink(to): a link pressed.
export function webFrame(output, { here, onLink }) {
  let frame = null;
  let page = null;

  function onMessage(e) {
    const data = e.data;
    if (!frame || e.source !== frame.contentWindow || data?.dcweb !== 1) return;
    if (data.kind === "size") {
      if (output.offsetParent) frame.style.height = `${Math.min(Math.max(Number(data.h) || 0, 80), 900)}px`;  // hidden, a page has no size
      output.style.minHeight = "";
    } else if (data.kind === "log") appendOutput(output, { type: "stream", name: data.name === "stderr" ? "stderr" : "stdout", text: String(data.text) });
    else if (data.kind === "error") appendOutput(output, { type: "error", text: String(data.text), hint: hintForJavaScript(String(data.text), true) });
    else if (data.kind === "missing") sayMissing(output, data.path, page, here());
    else if (data.kind === "link" && typeof data.to === "string") onLink(data.to);
  }
  window.addEventListener("message", onMessage);

  // filled: the page with its files in it (pagefiles.js).
  function show(filled, title) {
    // What is below stays still until the new page says how tall it is.
    output.style.minHeight = frame ? `${output.offsetHeight}px` : "";
    page = filled;
    const mine = el("iframe", { class: "web-frame", sandbox: "allow-scripts allow-modals", title });
    frame = mine;
    frame.srcdoc = framePage(page);
    output.replaceChildren(frame, ...leftOut(page, here()));
    watchPage(frame, {
      stopped(alone) {
        if (frame !== mine) return;
        frame = null;
        output.style.minHeight = "";
        appendOutput(output, stuckWords(alone, !!here().page));   // under what it had printed
      },
      redraw() { if (frame === mine) show(filled, title); },
    });
  }

  return {
    show,
    clear() { frame = null; output.style.minHeight = ""; output.replaceChildren(); },
    dispose() { window.removeEventListener("message", onMessage); },
  };
}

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
