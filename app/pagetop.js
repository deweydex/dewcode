// The top of a notebook's page and of a file's: the title with the page's
// buttons beside it, and the bar while the page is on show.

import { installBarButton } from "./install.js";
import { el } from "./ui.js";

// The title: the folder the page's file is in, its name in a box to change,
// what is wrong with a name typed there, whether it is saved, room for the
// ways to look at it, if viewsLabel names them, and for the page's buttons. When a name typed is taken
// up is the page's to say.
export function titleBlock({ name, label, whereTip, viewsLabel = null }) {
  const where = el("code", { "data-tip": whereTip });
  const input = el("input", { class: "nb-name", value: name, "aria-label": label, spellcheck: "false" });
  const note = el("p", { class: "name-note", role: "alert", hidden: "" });
  const saved = el("p", { class: "saved-note", "aria-live": "polite" });
  const views = viewsLabel && el("div", { class: "segmented view-switch", role: "group", "aria-label": viewsLabel });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });
  const tools = el("span", { class: "nb-tools" });
  const line = el("div", { class: "nb-line" }, el("h1", {}, input), views, tools);
  const title = {
    where, input, saved, views, tools, line,
    block: el("header", { class: "nb-head" }, el("p", { class: "nb-where" }, where), line, note, saved),
    // The page has another name now. onName is the bar's, to show it too.
    onName: null,
    setName(name) { input.value = name; title.onName?.(name); },
    // Why what is typed can't be the name, said under it; null once it can.
    sayProblem(problem) {
      note.hidden = !problem;
      note.textContent = problem || "";
      if (problem) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
    },
  };
  return title;
}

// The page's buttons and how Python is, beside the title; and the bar, with
// the panel's buttons on its right and what the column asks of the page. Once
// the title has gone up under the bar, the bar takes the title and the buttons
// with it, starting where the title does, and gives them back on the way down.
export function pageBar({ column, label, title, area, panel }) {
  const tools = el("span", { class: "bar-tools", role: "toolbar", "aria-label": label });
  const name = el("button", { type: "button", class: "quiet bar-title", "data-tip": "Back to the top", onclick: () => toTop() });
  // The bar's places, in order. Install is outside the panel's width.
  const [slot, install, end] = ["slot", "install", "end"].map((place) => document.getElementById(`bar-${place}`));
  const barRoot = slot.closest(".bar");
  let back = null;      // the way back to the notebook a file was opened from
  let taken = false;
  let inBar = false;    // the title and the buttons are in the bar

  function place(up) {
    inBar = up;
    name.textContent = title.input.value;
    const at = document.activeElement;
    title.tools.replaceChildren(...(up ? [] : [tools]));
    slot.replaceChildren(...[back, ...(up ? [name, tools] : [])].filter(Boolean));
    // A button moved with the keyboard on it keeps it.
    if (tools.contains(at)) at.focus({ preventScroll: true });
    measure();
  }
  const look = () => {
    if (!taken) return;
    const up = title.line.getBoundingClientRect().bottom <= barRoot.getBoundingClientRect().bottom;
    if (up !== inBar) place(up);
  };
  function toTop() {
    window.scrollTo({ top: 0 });
    place(false);
    title.input.focus({ preventScroll: true });
  }

  // On a wide window what is in the bar starts where the title does.
  function measure() {
    if (!taken) return;
    // The title's words, not its box, which reaches a little to their left.
    const style = getComputedStyle(title.input);
    const edge = title.input.getBoundingClientRect().left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
    const shift = wide.matches ? edge - slot.getBoundingClientRect().left : 0;
    slot.style.paddingLeft = shift > 1 ? `${Math.round(shift)}px` : "";
  }
  const wide = window.matchMedia("(min-width: 64rem)");
  wide.addEventListener("change", measure);
  const resized = new ResizeObserver(() => requestAnimationFrame(() => { measure(); look(); }));
  resized.observe(area);
  document.fonts?.ready.then(measure);
  window.addEventListener("scroll", look, { passive: true });
  title.input.addEventListener("input", () => { name.textContent = title.input.value; });
  title.onName = (now) => { name.textContent = now; };

  const showPanelButtons = () => end.replaceChildren(...Object.values(panel.buttons));

  const bar = {
    // The page's buttons; the line that says how Python is; and the way back.
    put({ tools: buttons, says = null, back: link = null }) {
      tools.replaceChildren(...[...buttons, says].filter(Boolean));
      back = link;
      if (taken) place(inBar);
    },
    // The page is on show. onHeading(i) goes to a heading the column lists;
    // onDownload opens Download or share, on a page that has it.
    take({ onHeading, onDownload = null }) {
      taken = true;
      install.replaceChildren(installBarButton());
      showPanelButtons();
      Object.assign(column, { onHeading, onDownload, onSettings: (how) => panel[how]("settings") });
      place(false);
      look();
    },
    panelChanged: showPanelButtons,
    leave() {
      if (!taken) return;
      // A dialog or menu left open would sit over the next page and block it.
      for (const dialog of document.querySelectorAll("dialog")) { dialog.close(); dialog.remove(); }
      document.querySelector(".menu")?.remove();
      taken = false;
      inBar = false;
      title.tools.replaceChildren();
      slot.replaceChildren();
      slot.style.paddingLeft = "";
      Object.assign(column, { onHeading: null, onDownload: null, onSettings: null });
      column.settingsShown(false);
      end.replaceChildren();
      install.replaceChildren();
    },
    dispose() {
      bar.leave();
      resized.disconnect();
      wide.removeEventListener("change", measure);
      window.removeEventListener("scroll", look);
    },
  };
  return bar;
}
