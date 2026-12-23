// The band under the bar: the mark opens it and folds it away again, without
// leaving the notebook. On a first visit it holds a cell to try, with the list
// of what someone might want to do beside it; once there is work in My work it
// is that list alone. Who made dewcode and what it keeps is on the About page.
//
// It opens by itself on a first visit, at the plain address and the Tour. A
// first visit to one notebook (a teacher's link to an example, a share link)
// shows that notebook. After that the browser remembers whether it was last
// left open or folded. Going to another page folds it, or it would hide the
// page just chosen.

import { el } from "./ui.js";
import { perform } from "./actions.js";
import { onOfflineChange } from "./offline.js";
import { startInstall, worthOffering } from "./install.js";
import { canUseFolder, inUse, onFolderChange } from "./folder.js";
import { ready as workReady, all as allWork } from "./work.js";
import { firstCell } from "./firstcell.js";
import { PAGES, words } from "./pages.js";

const KEY = "dewcode:intro";

// What someone might want, in their words: a page to go to, or an action from
// app/actions.js. when: only while it applies.
const WANTS = [
  { words: "write some code", to: "#/new" },
  { words: "learn how dewcode works", to: "#/tour" },
  { words: "open work from my teacher", does: "add-files" },
  { words: "start from an example", does: "example" },
  { words: "look something up", to: "#/reference" },
  { words: "see what dewcode can do", to: "#/features" },
  { words: "keep my work in a folder", does: "keep-folder", when: () => canUseFolder() && !inUse() },
  { words: "teach with dewcode", to: "#/teach" },
];

// A page about dewcode has no notebook, and so no Python for the first cell.
const onPage = () => PAGES.some((p) => location.hash.startsWith(`#/${p.id}`));

// carryOn(code): a notebook of the student's own, starting with what they typed.
export function introView({ root, toggle, carryOn }) {
  const page = words("intro");
  page.querySelector(".intro-title").append(drop());
  root.replaceChildren(page);
  root.setAttribute("aria-label", "Where to go in dewcode");
  const first = root.querySelector(".intro-first");
  const back = root.querySelector(".intro-back");
  const fold = root.querySelector(".intro-fold");
  fold.addEventListener("click", () => { setOpen(false); toggle.focus(); });

  const cell = firstCell({ onCarryOn: carryOn });
  first.querySelector(".first-cell").replaceWith(cell.root);

  for (const list of root.querySelectorAll(".wants ul")) {
    list.append(...WANTS.map(({ words: text, to, does, when }) => {
      const link = to ? el("a", { href: to }, text) : el("button", { type: "button", class: "link-button", onclick: () => perform(does) }, text);
      const row = el("li", {}, link);
      const show = () => { row.hidden = when ? !when() : false; };
      if (when) onFolderChange(show);
      show();
      return row;
    }));
  }
  // The Tour is the page under the band on a first visit, but little more than
  // its name shows: an arrow points down to it, and goes there when pressed.
  const down = root.querySelector(".intro-down");
  down.addEventListener("click", () => {
    const main = document.getElementById("main");
    main.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    main.focus({ preventScroll: true });
  });

  const installButton = root.querySelector(".intro-install");
  installButton.addEventListener("click", () => startInstall(installButton));
  const showInstall = () => { installButton.hidden = !worthOffering(); };
  onOfflineChange(showInstall);
  showInstall();
  root.querySelector(".intro-feedback").addEventListener("click", () => perform("feedback"));

  // Choosing a page to go to folds it away, here or anywhere else, so that
  // page is what shows. The plain address only passes through on its way to a
  // notebook.
  window.addEventListener("hashchange", (e) => {
    if (!root.hidden && !/^(#\/?(help)?)?$/.test(new URL(e.oldURL).hash)) setOpen(false);
  });
  root.addEventListener("click", (e) => {
    if (e.target.closest("a[href^='#']")) setOpen(false);
  });

  // Coming back is having something in My work. Until then the cell to try is
  // there each time this opens, wherever there is a notebook, whose Python it
  // runs in.
  function choose() {
    const isFirst = !allWork().size && !onPage();
    first.hidden = !isFirst;
    back.hidden = isFirst;
  }

  function setOpen(on, { remember = true } = {}) {
    if (on) choose();
    root.hidden = !on;
    toggle.setAttribute("aria-expanded", String(on));
    if (remember) { try { localStorage.setItem(KEY, on ? "open" : "folded"); } catch { /* for this page only */ } }
  }

  toggle.addEventListener("click", () => {
    const on = root.hidden;
    setOpen(on);
    // It is at the top of the page: go up to it, so pressing the mark always shows something.
    if (on) { window.scrollTo({ top: 0 }); root.querySelector(first.hidden ? "#wants-title" : "#intro-title").focus({ preventScroll: true }); }
  });

  let last = null;
  try { last = localStorage.getItem(KEY); } catch { /* storage refused: treat as a first visit */ }
  if (last ? last === "open" : /^(#\/?(tour|help)?)?$/.test(location.hash)) {
    const was = toggle.getAttribute("aria-expanded");
    workReady().catch(() => {}).then(() => { if (toggle.getAttribute("aria-expanded") === was) setOpen(true, { remember: false }); });
  }

  return {
    // The notebook on show, whose Python runs the first cell; null on a page
    // without one.
    notebook: (open) => { cell.use(open); down.hidden = !open || !location.hash.startsWith("#/tour"); },
  };
}

// The dewcode drop (dewnote's drop, so the two belong together), with the
// curly braces of code cut out of it. The braces are the page showing through.
export function drop() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "140 70 232 358");
  svg.setAttribute("class", "drop-mark braces");
  svg.setAttribute("aria-hidden", "true");
  const shape = document.createElementNS(ns, "path");
  shape.setAttribute("d", "M256 76c-67 68-111 132-111 210 0 75 50 136 111 136s111-61 111-136c0-78-44-142-111-210Z");
  shape.setAttribute("fill", "currentColor");
  const braces = document.createElementNS(ns, "path");
  braces.setAttribute("d", "M225.2 227.8c-19.8 0 -27.5 8.8 -27.5 27.5v13.2c0 15.4 -7.7 27.5 -24.2 27.5 16.5 0 24.2 12.1 24.2 27.5v13.2c0 18.7 7.7 27.5 27.5 27.5M286.8 227.8c19.8 0 27.5 8.8 27.5 27.5v13.2c0 15.4 7.7 27.5 24.2 27.5 -16.5 0 -24.2 12.1 -24.2 27.5v13.2c0 18.7 -7.7 27.5 -27.5 27.5");
  braces.setAttribute("fill", "none");
  braces.setAttribute("stroke-width", "24");
  braces.setAttribute("stroke-linecap", "round");
  braces.setAttribute("stroke-linejoin", "round");
  braces.style.stroke = "var(--paper)";
  svg.append(shape, braces);
  return svg;
}
