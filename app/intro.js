// The intro, a band above the page: the mark opens it and folds it away again,
// without leaving the notebook. On a first visit it holds some Python to try,
// with the picture that Python draws. Once there is work in My work it is one
// line of links. Who made dewcode and what it keeps is on the About page.
//
// It opens by itself on a first visit, at the plain address and the Tour. A
// first visit to one notebook (a teacher's link to an example, a share link)
// shows that notebook. After that the browser remembers whether it was last
// left open or folded. Going to another page folds it, or it would hide the
// page just chosen.

import { el, menu } from "./ui.js";
import { perform, wordOf } from "./actions.js";
import { canUseFolder, inUse } from "./folder.js";
import * as work from "./work.js";
import { firstCell } from "./firstcell.js";
import { PAGES, words } from "./pages.js";

const KEY = "dewcode:intro";

// A page about dewcode has no notebook, and so no Python for the first cell.
const onPage = () => PAGES.some((p) => location.hash.startsWith(`#/${p.id}`));

const link = (text, href) => el("a", { href }, text);
const button = (text, onclick, attrs) => el("button", { type: "button", class: "link-button", onclick, ...attrs }, text);

// Everywhere else someone might want to go, on the menu under More.
function more(anchor) {
  const page = ({ id, name }) => [name, () => { location.hash = `#/${id}`; }];
  menu(anchor, [
    ...PAGES.map(page),
    null,
    canUseFolder() && !inUse() ? [wordOf("keep-folder"), () => perform("keep-folder")] : false,
    [wordOf("feedback"), () => perform("feedback")],
  ].filter((item) => item !== false), { align: "left" });
}

// Where to go, as one line of links. A first visit has New notebook before
// these, and after it the Reference comes after them.
const ways = (tour) => [
  tour,
  button("Start from an example", () => perform("example")),
  button("Open a file", () => perform("add-files")),
];
const moreButton = () => button(["More", el("span", { "aria-hidden": "true" }, " \u25be")], (e) => more(e.currentTarget), { "aria-haspopup": "menu" });

// carryOn({ code, name, before, after }): a notebook of the student's own, starting
// with what they typed, between what the page says before a run and after it.
// onFirst(on): whether the program to try is on show, which wants the room.
export function introView({ root, toggle, carryOn, onFirst }) {
  root.replaceChildren(words("intro"));
  root.setAttribute("aria-label", "Where to go in dewcode");
  const first = root.querySelector(".intro-first");
  const back = root.querySelector(".intro-back");
  root.querySelector(".intro-fold").addEventListener("click", () => { setOpen(false); toggle.focus(); });

  const cell = firstCell({ onCarryOn: carryOn });
  first.querySelector(".first-cell").replaceWith(cell.root);

  // The Tour is the page under the intro on a first visit, but little more than
  // its name shows: an arrow points down to it, and the link goes down there.
  const tour = link("Take the Tour", "#/tour");
  tour.append(words("down-arrow"));
  tour.addEventListener("click", (e) => {
    if (!tour.classList.contains("below")) return;
    e.preventDefault();
    e.stopPropagation();   // the intro stays open above it
    onFirst(false);        // but the Tour's headings are of use now
    const main = document.getElementById("main");
    main.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    main.focus({ preventScroll: true });
  });
  first.querySelector(".ways").append(link("New notebook", "#/new"), ...ways(tour), moreButton());
  back.append(...ways(link("Take the Tour", "#/tour")), link("Look something up", "#/reference"), moreButton());

  // Choosing a page to go to folds it away, here or anywhere else, so that
  // page is what shows. The plain address only passes through on its way to a
  // notebook.
  window.addEventListener("hashchange", (e) => {
    if (!root.hidden && !/^(#\/?)?$/.test(new URL(e.oldURL).hash)) setOpen(false);
  });
  root.addEventListener("click", (e) => {
    if (e.target.closest("a[href^='#']")) setOpen(false);
  });

  // Coming back is having something in My work. Until then the cell to try is
  // there each time this opens, wherever there is a notebook, whose Python it
  // runs in.
  function choose() {
    const isFirst = !work.tree.items.size && !onPage();
    first.hidden = !isFirst;
    back.hidden = isFirst;
  }

  function setOpen(on, { remember = true } = {}) {
    if (on) choose();
    root.hidden = !on;
    toggle.setAttribute("aria-expanded", String(on));
    onFirst(on && !first.hidden);
    if (remember) { try { localStorage.setItem(KEY, on ? "open" : "folded"); } catch { /* for this page only */ } }
  }

  toggle.addEventListener("click", () => {
    const on = root.hidden;
    setOpen(on);
    // It is at the top of the page: go up to it, so pressing the mark always shows something.
    if (on) { window.scrollTo({ top: 0 }); root.querySelector(first.hidden ? ".intro-back a" : "#intro-title").focus({ preventScroll: true }); }
  });

  let last = null;
  try { last = localStorage.getItem(KEY); } catch { /* storage refused: treat as a first visit */ }
  if (last ? last === "open" : /^(#\/?(tour)?)?$/.test(location.hash)) {
    const was = toggle.getAttribute("aria-expanded");
    work.ready().catch(() => {}).then(() => { if (toggle.getAttribute("aria-expanded") === was) setOpen(true, { remember: false }); });
  }

  return {
    // The notebook on show, whose Python runs the first cell; null on a page
    // without one.
    notebook: (open) => { cell.use(open); tour.classList.toggle("below", !!open && location.hash.startsWith("#/tour")); },
  };
}
