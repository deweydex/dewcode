// The welcome page: what dewcode is, five ways to start, and some Python to try
// with the picture it draws. It is over the bar and everything else, as wide and
// as high as the window. The mark in the bar opens it, and the mark in its own
// corner, in the same place, leaves it again.
//
// It opens by itself until there is something in My work, at the plain address
// and the Tour. A first visit to one notebook (a teacher's link to an example, a
// share link) shows that notebook. Going to another page closes it, or it would
// hide the page just chosen.

import { el } from "./ui.js";
import { perform } from "./actions.js";
import * as work from "./work.js";
import { firstCell } from "./firstcell.js";
import { words } from "./pages.js";
import { gliding, loadSettings } from "./settings.js";

const KEY = "dewcode:intro";   // whether it was last left open or folded
const isPlain = (address) => /^(#\/?)?$/.test(new URL(address).hash);

// A way to start: its name, and a line on what is behind it.
const link = (name, href, says) => el("a", { class: "door", href }, el("b", {}, name), el("span", {}, says));
const button = (name, action, says) => el("button", { type: "button", class: "door", onclick: () => perform(action) }, el("b", {}, name), el("span", {}, says));

// mark: the one in the bar. carryOn({ code, name, before, after }): a
// notebook of the student's own, starting with what they typed.
export function introView({ root, mark, carryOn }) {
  root.replaceChildren(words("intro"));
  root.setAttribute("aria-labelledby", "intro-title");
  const cell = firstCell({ onCarryOn: carryOn });
  root.querySelector(".first-cell").replaceWith(cell.root);

  // On a first visit the Tour is the page under this one: an arrow points down
  // to it, and the link goes down there.
  const tour = link("Take the Tour", "#/tour", "How dewcode works, step by step");
  tour.firstChild.append(words("down-arrow"));
  tour.addEventListener("click", (e) => {
    if (!tour.classList.contains("below")) return;
    e.preventDefault();
    e.stopPropagation();   // this stays open above it
    const main = document.getElementById("main");
    main.scrollIntoView({ behavior: gliding() });
    main.focus({ preventScroll: true });
  });
  root.querySelector(".doors").append(
    link("New notebook", "#/new", "An empty page for your own code"),
    button("Open a file", "add-files", "A notebook, or any file from your computer"),
    tour,
    button("Start from an example", "example", "Finished notebooks, for you to change"),
    link("About dewcode", "#/about", "Who made dewcode, and what happens to your work"),
  );

  let under = null;   // the notebook under this page, whose Python runs the cell
  let left = null;    // where the reader was when they opened this

  function setOpen(on, { remember = true } = {}) {
    root.hidden = !on;
    if (!on) left = null;
    if (remember) { try { localStorage.setItem(KEY, on ? "open" : "folded"); } catch { /* for this page only */ } }
  }

  mark.addEventListener("click", () => {
    if (root.hidden) {
      left = { hash: location.hash, top: window.scrollY };
      setOpen(true);
      // A page without a notebook has no Python for the cell: the last notebook goes under it.
      if (!under) location.hash = "#/";
    }
    window.scrollTo({ top: 0 });
    document.getElementById("intro-title").focus({ preventScroll: true });
  });

  // Back to where the reader was.
  function leave() {
    const { hash = location.hash, top = 0 } = left || {};
    setOpen(false);
    if (hash !== location.hash) location.hash = hash;
    window.scrollTo({ top });
    mark.focus({ preventScroll: true });
  }
  for (const way of root.querySelectorAll(".wordmark, .intro-close")) way.addEventListener("click", leave);

  // Choosing a page to go to closes this, here or anywhere else. The plain
  // address only passes through on its way to a notebook.
  window.addEventListener("hashchange", (e) => {
    if (!root.hidden && !isPlain(e.oldURL) && !isPlain(e.newURL)) setOpen(false);
  });
  root.addEventListener("click", (e) => {
    if (e.target.closest("a[href^='#']")) setOpen(false);
  });

  let last = null;
  try { last = localStorage.getItem(KEY); } catch { /* storage refused: treat as a first visit */ }
  // A reader may have asked for this page each time dewcode opens.
  if (loadSettings().opensAt === "welcome" && isPlain(location.href)) setOpen(true, { remember: false });
  else if (last ? last === "open" : /^(#\/?(tour)?)?$/.test(location.hash)) {
    work.ready().catch(() => {}).then(() => { if (!work.tree.items.size) setOpen(true, { remember: false }); });
  }

  return {
    // The notebook on show, or null on a page without one.
    notebook(open) {
      under = open;
      cell.use(open);
      tour.classList.toggle("below", !!open && location.hash.startsWith("#/tour"));
    },
  };
}
