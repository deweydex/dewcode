// The banner over a notebook that somebody shared by a link: what becomes of
// what the reader does in it, and the ways to keep it. The notebook is copied to
// My work at the first run or change (notebook.js), and the banner then says so.

import { el, icon, download } from "./ui.js";
import { notebookAlone } from "./downloads.js";
import { handInName } from "./formats.js";
import { whereKept } from "./folder.js";
import { ago } from "./words.js";
import { isLive } from "./tree.js";
import * as work from "./work.js";

// ------------------------------------------------------------------ the copy a link already has

// A class opens the same link every week. Which notebook in My work came from
// which link, so the banner can lead back to it: { a short mark of the link: id }.
const COPIES = "dewcode:shared-copies";

const copies = () => { try { return JSON.parse(localStorage.getItem(COPIES)) || {}; } catch { return {}; } };
const markOf = (code) => `${code.length}.${[...code].reduce((sum, letter) => (Math.imul(sum, 31) + letter.charCodeAt(0)) | 0, 0)}`;

export function rememberCopy(code, id) {
  const live = Object.entries(copies()).filter(([, kept]) => isLive(work.tree.get(kept)));
  try { localStorage.setItem(COPIES, JSON.stringify({ ...Object.fromEntries(live), [markOf(code)]: id })); } catch { /* the banner won't lead back to it */ }
}

export function earlierCopy(code) {
  const item = work.tree.get(copies()[markOf(code)]);
  return isLive(item) ? item : null;
}

// ------------------------------------------------------------------ the banner

// nb: the notebook on show. earlier: the copy this link already has in My work,
// or null. keep(): copies it to My work now. dismissed(): the banner has gone.
export function shareBanner({ nb, earlier, keep, dismissed }) {
  const heading = el("strong", {}, "Someone shared this notebook with you.");
  const words = el("span", {});
  const keepButton = el("button", { type: "button", class: earlier ? undefined : "primary", onclick: () => keep() }, earlier ? "Save another copy" : "Save to My work");
  const openCopy = earlier && el("a", { class: "button primary", href: `#/n/${earlier.id}` }, "Open my copy");
  const fileButton = el("button", { type: "button", "data-tip": "Download the notebook as an .ipynb file",
    onclick: () => download(notebookAlone(nb), handInName([nb.name], ".ipynb")) }, "Save as a file");
  const close = el("button", { type: "button", class: "quiet share-close", "aria-label": "Dismiss", "data-tip": "Dismiss",
    onclick: () => { root.remove(); dismissed(); } }, icon("close"));
  const root = el("section", { class: "share-banner", "aria-label": "Shared notebook" },
    el("p", { "aria-live": "polite" }, heading, " ", words),
    el("div", { class: "actions" }, openCopy || "", keepButton, fileButton), close);

  words.textContent = earlier
    ? `You already have a copy of it in My work, called ${earlier.name}, last changed ${ago(earlier.updated)}. Running or changing this one saves another copy.`
    : `When you run or change something, dewcode saves a copy of your own to My work, ${whereKept()}. Whoever shared it won't see what you do.`;

  return {
    root,
    // The copy is made. The banner stays, and as tall as it was, until it is
    // dismissed, so that the cells keep their place under somebody typing.
    kept() {
      root.style.minHeight = `${root.getBoundingClientRect().height}px`;
      heading.textContent = "This is your own copy now.";
      words.textContent = `It is in My work, ${whereKept()}, and saves itself as you go.`;
      const had = root.contains(document.activeElement) && document.activeElement !== fileButton;
      openCopy?.remove();
      keepButton.remove();
      if (had) close.focus();
    },
    failed() {
      heading.textContent = "This notebook couldn't be saved to My work.";
      words.textContent = "Save it as a file before you close the page, or what you did in it will be lost.";
    },
  };
}
