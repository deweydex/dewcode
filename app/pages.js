// The pages about dewcode, which are pages to read and not notebooks: they
// share one frame, with a row of links between them at the top and a list of
// their own sections. The words of About and Teach are templates in
// index.html; the Reference and its notes are app/reference.js.
//
// #/teach/network opens Teach at the section with that id, so a link can be
// to the part someone needs.

import { el } from "./ui.js";
import { LINKS, PYODIDE_URL } from "./config.js";
import { here, installed } from "./offline.js";

export const PAGES = [
  { id: "features", name: "What dewcode can do" },
  { id: "reference", name: "Reference" },
  { id: "teach", name: "Teach with dewcode" },
  { id: "about", name: "About dewcode" },
];

const bare = (address) => address.replace(/^https?:\/\//, "").replace(/\/$/, "");

// The parts of the words that depend on where they are read:
//   data-link="author"   the address, from app/config.js
//   data-host="author"   that address as words
//   data-site            where this dewcode came from; data-python, where Python does
//   data-here            "in this browser" in a tab, "on this computer" in the app
//   data-in="tab"        said only in a tab, or only in the "app"
export function fill(page) {
  for (const a of page.querySelectorAll("[data-link]")) a.href = LINKS[a.dataset.link];
  for (const words of page.querySelectorAll("[data-host]")) words.textContent = bare(LINKS[words.dataset.host]);
  for (const words of page.querySelectorAll("[data-site]")) words.textContent = location.host;
  for (const words of page.querySelectorAll("[data-python]")) words.textContent = new URL(PYODIDE_URL, location.href).host;
  for (const words of page.querySelectorAll("[data-here]")) words.textContent = here();
  for (const words of page.querySelectorAll("[data-in]")) if (words.dataset.in !== (installed() ? "app" : "tab")) words.remove();
  return page;
}

export const words = (id) => fill(document.getElementById(`${id}-template`).content.cloneNode(true));

// A page in the frame. body: a node or an array of them; its h2s with an id
// are the sections listed under the title.
export function frame(id, { lede, body, sections = true }) {
  const { name } = PAGES.find((p) => p.id === id);
  const inside = el("div", { class: "page-body" }, ...[body].flat());
  const heads = sections ? [...inside.querySelectorAll("h2[id]")] : [];
  for (const h of heads) h.tabIndex = -1;
  return el("div", { class: "about-page", "data-page": id },
    el("nav", { class: "page-nav", "aria-label": "Pages about dewcode" },
      el("a", { href: "#/", class: "page-back" }, "Back to my notebook"),
      ...PAGES.map((p) => el("a", { href: `#/${p.id}`, "aria-current": p.id === id ? "page" : undefined }, p.name))),
    el("h1", { tabindex: "-1" }, name),
    lede ? el("p", { class: "lede" }, lede) : "",
    heads.length ? el("nav", { class: "page-contents", "aria-label": "Sections" },
      el("ul", {}, heads.map((h) => el("li", {}, el("a", { href: `#/${id}/${h.id}` }, h.textContent))))) : "",
    inside);
}

// Go to a section of the page on show, or to its top.
export function goToSection(root, section) {
  const at = section && root.querySelector(`h2[id="${CSS.escape(section)}"]`);
  if (!at) return;
  at.scrollIntoView();
  at.focus({ preventScroll: true });
}
