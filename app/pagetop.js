// The top of a notebook's page and of a file's: the title, and the bar while
// the page is on show.

import { installBarButton } from "./install.js";
import { el } from "./ui.js";

// The title: the folder the page's file is in, its name in a box to change,
// what is wrong with a name typed there, whether it is saved, and room for
// the ways to look at it. When a name typed is taken up is the page's to say.
export function titleBlock({ name, label, whereTip, viewsLabel }) {
  const where = el("code", { "data-tip": whereTip });
  const input = el("input", { class: "nb-name", value: name, "aria-label": label, spellcheck: "false" });
  const note = el("p", { class: "name-note", role: "alert", hidden: "" });
  const saved = el("p", { class: "saved-note", "aria-live": "polite" });
  const views = el("div", { class: "segmented view-switch", role: "group", "aria-label": viewsLabel });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });
  return {
    where, input, saved, views,
    block: el("header", { class: "nb-head" }, el("div", { class: "nb-title" }, el("p", { class: "nb-where" }, where), el("h1", {}, input), note, saved), views),
    // Why what is typed can't be the name, said under it; null once it can.
    sayProblem(problem) {
      note.hidden = !problem;
      note.textContent = problem || "";
      if (problem) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
    },
  };
}

// The bar: the page's own buttons and Python's status on the left, the
// panel's buttons on the right, and what the column asks of the page. On a
// wide window the page's buttons start where its title does, over what they
// act on, and follow it as the column and the panel open and shut.
//
// onResize: told each time the page has changed its width.
export function pageBar({ library, label, title, area, panel, onResize = () => {} }) {
  const tools = el("span", { class: "bar-tools", role: "toolbar", "aria-label": label });
  // The bar's places, in order. Install is outside the panel's width.
  const [slot, install, end] = ["slot", "install", "end"].map((place) => document.getElementById(`masthead-${place}`));
  let taken = false;

  function measure() {
    if (!taken) return;
    // The title's words, not its box, which reaches a little to their left.
    const style = getComputedStyle(title.input);
    const edge = title.input.getBoundingClientRect().left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
    const shift = wide.matches ? edge - slot.getBoundingClientRect().left : 0;
    tools.style.marginLeft = shift > 1 ? `${Math.round(shift)}px` : "";
    onResize();
  }
  const wide = window.matchMedia("(min-width: 64rem)");
  wide.addEventListener("change", measure);
  const resized = new ResizeObserver(() => requestAnimationFrame(measure));
  resized.observe(area);
  document.fonts?.ready.then(measure);

  const bar = {
    // The page's buttons, and the line that says how Python is.
    put(buttons, status = null) {
      tools.replaceChildren(...buttons);
      slot.replaceChildren(...[tools, status].filter(Boolean));
    },
    // The page is on show. onHeading(i) goes to a heading the column lists;
    // onKeep opens Download or share, on a page that has it.
    take({ onHeading, onKeep = null }) {
      taken = true;
      install.replaceChildren(installBarButton());
      end.replaceChildren(...Object.values(panel.buttons));
      Object.assign(library, { onHeading, onKeep, onSettings: () => panel.openHere("settings") });
      measure();
    },
    leave() {
      if (!taken) return;
      taken = false;
      // A dialog or menu left open would sit over the next page and block it.
      for (const dialog of document.querySelectorAll("dialog")) { dialog.close(); dialog.remove(); }
      document.querySelector(".menu")?.remove();
      tools.style.marginLeft = "";
      Object.assign(library, { onHeading: null, onKeep: null, onSettings: null });
      library.settingsShown(false);
      end.replaceChildren();
      install.replaceChildren();
    },
    dispose() {
      bar.leave();
      resized.disconnect();
      wide.removeEventListener("change", measure);
    },
  };
  return bar;
}
