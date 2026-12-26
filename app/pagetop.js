// The top of a notebook's page and of a file's: the title with the page's
// buttons beside it, and the bar while the page is on show.

import { el } from "./ui.js";

// The title: the folder the page's file is in; its name, in a box to change;
// what is wrong with a name typed there; and whether it is saved. Beside the
// name there is room for the ways to look at a file, if viewsLabel names them,
// and for the page's buttons (pageBar, below).
//
// problemWith(name) says why a name can't be used, or null. A name is taken up
// once, when the title is left, and not letter by letter: it is what other code
// finds the file by, and rename(name) may ask about that first. An empty name,
// one that can't be used and one that was turned down give way to the last.
export function titleBlock({ name, label, whereTip, viewsLabel = null, problemWith, rename }) {
  const where = el("code", { "data-tip": whereTip });
  // A long name goes on to a second line, so this is a box of lines; a name has no line breaks in it.
  const input = el("textarea", { class: "nb-name", rows: "1", "aria-label": label, spellcheck: "false" }, name);
  const note = el("p", { class: "name-note", role: "alert", hidden: "" });
  const saved = el("p", { class: "saved-note", "aria-live": "polite" });
  const views = viewsLabel && el("div", { class: "segmented view-switch", role: "group", "aria-label": viewsLabel });
  const typed = () => input.value.trim();
  function show(words) { input.value = words; sayProblem(null); title.onName(words); }
  function sayProblem(problem) {
    note.hidden = !problem;
    note.textContent = problem || "";
    if (problem) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  }
  input.addEventListener("input", () => {
    if (/[\r\n]/.test(input.value)) input.value = input.value.replace(/\s*[\r\n]+\s*/g, " ");
    sayProblem(problemWith(typed())); title.onName(input.value);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") show(name);
    if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); input.blur(); }
  });
  input.addEventListener("blur", async () => {
    const wanted = typed();
    if (wanted && wanted !== name && !problemWith(wanted)) await rename(wanted);
    if (document.activeElement !== input) show(name);
  });
  const tools = el("span", { class: "nb-tools" });
  const whereLine = el("p", { class: "nb-where" }, where);
  const line = el("div", { class: "nb-line" }, el("h1", {}, input), views, tools);
  const title = {
    where, whereLine, input, saved, views, tools, line,
    block: el("header", { class: "nb-head" }, whereLine, line, note, saved),
    // The page has another name now. What is being typed stays.
    setName(now) { name = now; if (document.activeElement !== input) show(now); },
    // A name being typed that could be taken up now, or null.
    beingTyped: () => (document.activeElement === input && typed() && typed() !== name && !problemWith(typed()) ? typed() : null),
    onName() {},   // the bar's, which shows the name too
  };
  return title;
}

// Puts a page on show in main, in place of the one before it. A notebook that
// waits (rest() in notebook.js) stays where it is, hidden: taken out of the
// page, its frames would lose what is in them.
export function putOnShow(main, page) {
  for (const other of [...main.children]) if (other !== page && !other.hidden) other.remove();
  if (page.parentElement !== main) main.append(page);
  page.hidden = false;
}

// The places in the bar that change with the page: "page" holds the page's
// title and buttons, and "panel" the buttons that open the panel.
export const barPlace = (name) => document.getElementById(`bar-${name}`);

// The bar while a notebook's page or a file's is on show. It takes one of
// three shapes, as the page is scrolled:
//
//   "clear"  At the top of a page on a wide window there is no bar to see: the
//            mark is over the column and the panel's buttons are over the
//            panel. The title has the page's buttons and Find beside it, and the
//            way back to a notebook, where there is one, over it.
//   "plain"  The same, but with the intro open above the page, or on a narrow
//            window: the bar shows, with Find in it.
//   "full"   The title has gone up out of sight: the bar shows, with the title,
//            the page's buttons and Find in it, starting where the title does.
//
//   const bar = pageBar({ label, title, area, panel, column });
//   bar.put({ tools: [runAll, more], says: runner.statusLine });
//   bar.take({ onHeading });   // the page is on show
//   bar.leave();               // another page is
//
// title   what titleBlock() gave
// area    what the page is in, whose width moves the title
// panel   what sidePanel() gave
// column  the column on the left, which asks things of the page on show
export function pageBar({ label, title, area, panel, column }) {
  const bar = document.querySelector(".bar");
  const find = document.querySelector(".find")   // by the title, or in the bar;
  const intro = document.getElementById("intro");
  const wide = window.matchMedia("(min-width: 64rem)");
  const tools = el("span", { class: "bar-tools", role: "toolbar", "aria-label": label });
  const titleInBar = el("button", { type: "button", class: "quiet bar-title", "data-tip": "Back to the top", onclick: () => toTop() });
  let back = null;    // the way back to the notebook a file was opened from
  let shape = null;   // as above, or null while another page is on show

  // The shape changes a little before the title is quite gone, so that the
  // title doesn't run into the panel's buttons.
  const ALMOST_GONE = 14;
  function shapeNow() {
    const gone = title.line.getBoundingClientRect().bottom - ALMOST_GONE <= bar.getBoundingClientRect().bottom;
    return gone ? "full" : wide.matches && intro.hidden ? "clear" : "plain";
  }

  function arrange(now) {
    shape = now;
    bar.classList.toggle("clear", shape === "clear");
    keepingFocus(() => {
      if (shape !== "clear") findInBar();
      title.tools.replaceChildren(...{ clear: [find, tools], plain: [tools], full: [] }[shape]);
      barPlace("page").replaceChildren(...(shape === "full" ? [back, titleInBar, tools].filter(Boolean) : []));
      if (back && shape !== "full") title.whereLine.prepend(back);
    });
    lineUp();
  }
  const follow = () => { if (shape && shapeNow() !== shape) arrange(shapeNow()); };

  // What has the keyboard keeps it as it is moved.
  function keepingFocus(move) {
    const held = document.activeElement;
    move();
    if (held !== document.activeElement && held.isConnected) held.focus({ preventScroll: true });
  }
  function findInBar() { if (find.parentElement !== bar) barPlace("panel").before(find); }

  // On a wide window what is in the bar starts where the title does: at its
  // words, and not its box, which reaches a little to their left.
  function lineUp() {
    if (!shape) return;
    const { paddingLeft, borderLeftWidth } = getComputedStyle(title.input);
    const words = title.input.getBoundingClientRect().left + parseFloat(paddingLeft) + parseFloat(borderLeftWidth);
    const place = barPlace("page");
    const shift = wide.matches ? Math.round(words - place.getBoundingClientRect().left) : 0;
    place.style.paddingLeft = shift > 0 ? `${shift}px` : "";
  }

  function toTop() {
    window.scrollTo({ top: 0 });
    follow();
    title.input.focus({ preventScroll: true });
  }

  const refit = () => { lineUp(); follow(); };
  const resized = new ResizeObserver(() => requestAnimationFrame(refit));
  resized.observe(area);
  resized.observe(intro);   // opened or folded above the page
  wide.addEventListener("change", refit);
  window.addEventListener("scroll", follow, { passive: true });
  document.fonts?.ready.then(lineUp);
  title.onName = (name) => { titleInBar.textContent = name; };
  title.onName(title.input.value);

  return {
    // The page's buttons; the line that says how Python is; and the way back.
    put({ tools: buttons, says = null, back: link = null }) {
      tools.replaceChildren(...[...buttons, says].filter(Boolean));
      back?.remove();
      back = link;
      if (shape) arrange(shape);
    },
    // The page is on show. onHeading(i) goes to a heading the column lists;
    // onDownload opens Download or share, on a page that has it.
    take({ onHeading, onDownload = null }) {
      barPlace("panel").replaceChildren(...Object.values(panel.buttons));
      Object.assign(column, { onHeading, onDownload });
      arrange(shapeNow());
    },
    // Another page is to be on show. Find stays in the bar for it, still with
    // the keyboard if it had it.
    leave() {
      if (!shape) return;
      // A dialog or menu left open would sit over the next page and block it.
      for (const dialog of document.querySelectorAll("dialog")) { dialog.close(); dialog.remove(); }
      document.querySelector(".menu")?.remove();
      shape = null;
      bar.classList.remove("clear");
      keepingFocus(findInBar);
      title.tools.replaceChildren();
      for (const name of ["page", "panel"]) barPlace(name).replaceChildren();
      barPlace("page").style.paddingLeft = "";
      Object.assign(column, { onHeading: null, onDownload: null });
    },
    dispose() {
      this.leave();
      resized.disconnect();
      wide.removeEventListener("change", refit);
      window.removeEventListener("scroll", follow);
    },
  };
}
