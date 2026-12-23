// What dewcode is, folded into the top of the page. The mark in the bar opens
// it and folds it away again, without leaving the notebook: a band under the
// bar with the description, how notebooks work, the examples to start from,
// and who made it, with everything else (installing, offline, the licence)
// in a fold of its own.
//
// It opens by itself on a first visit, at the plain address and the Tour. A
// first visit to one notebook (a teacher's link to an example, a share link)
// shows that notebook. After that the browser remembers whether it was last
// left open or folded. Going to another page folds it, or it would hide the
// page just chosen.

import { el, icon } from "./ui.js";
import { LINKS } from "./config.js";
import { perform } from "./actions.js";
import { installOffer, install, onOfflineChange, offlineSummary, installed, hasApp, here } from "./offline.js";
import { howToInstall } from "./install.js";

const KEY = "dewcode:intro";

export function introView({ root, toggle, starters }) {
  const page = document.getElementById("intro-template").content.cloneNode(true);
  for (const a of page.querySelectorAll("[data-link]")) a.href = LINKS[a.dataset.link];
  // An address shown as words, without https:// or a closing slash.
  for (const span of page.querySelectorAll("[data-host]")) span.textContent = LINKS[span.dataset.host].replace(/^https?:\/\//, "").replace(/\/$/, "");
  page.querySelector(".intro-title").append(drop());

  const examples = page.querySelector(".intro-examples");
  for (const s of starters) {
    examples.append(el("li", {}, el("a", { class: "title", href: `#/start/${s.file}` }, s.title), el("span", { class: "desc" }, s.description)));
  }
  page.querySelector(".intro-open-file").addEventListener("click", () => perform("add-files"));
  const installButton = page.querySelector(".install-button");
  installButton.prepend(icon("download"));
  installButton.addEventListener("click", () => install());
  // In the installed app, the About lines say "this computer", not "this browser".
  if (installed()) {
    page.querySelector("#about-where").textContent = `Your work stays ${here()} until you download or share it.`;
    page.querySelector("#about-clearing").textContent = "Removing dewcode from this computer may remove your notebooks too, so download anything you want to keep.";
  }
  const more = page.querySelector(".intro-more");
  const slot = page.querySelector(".offline-slot");
  const fold = el("button", { type: "button", class: "quiet intro-fold", "aria-label": "Fold this away", "data-tip": "Fold this away", "aria-controls": "intro",
    onclick: () => { setOpen(false); toggle.focus(); } }, icon("close"));
  root.replaceChildren(fold, page);
  // Choosing a page to go to folds it away, here or anywhere else, so that
  // page is what shows. The plain address and About only pass through on
  // their way to a notebook.
  window.addEventListener("hashchange", (e) => {
    if (!root.hidden && !/^(#\/?(help|about)?)?$/.test(new URL(e.oldURL).hash)) setOpen(false);
  });
  root.addEventListener("click", (e) => {
    if (e.target.closest(".intro-actions a, .intro-examples a, .intro-open-file")) setOpen(false);
  });
  root.setAttribute("aria-labelledby", "intro-title");

  function showOffline() {
    const offer = installOffer();
    installButton.hidden = !offer || hasApp();
    slot.replaceChildren(el("p", { class: "offline-state" }, offlineSummary()),
      installed() ? el("p", {}, "You're using dewcode as an installed app.")
        : hasApp() ? el("p", {}, "dewcode is installed on this computer: open it from your apps to work in a window of its own.")
        : offer ? el("p", {}, "Install dewcode with the button above, and it opens in a window of its own.")
        : el("p", {}, howToInstall().can ? `To install: ${howToInstall().steps}` : howToInstall().steps));
  }
  onOfflineChange(showOffline);
  showOffline();

  function setOpen(on, { remember = true } = {}) {
    root.hidden = !on;
    toggle.setAttribute("aria-expanded", String(on));
    if (remember) { try { localStorage.setItem(KEY, on ? "open" : "folded"); } catch { /* for this page only */ } }
  }

  toggle.addEventListener("click", () => {
    const on = root.hidden;
    setOpen(on);
    // It is at the top of the page: go up to it, so pressing the mark always shows something.
    if (on) { window.scrollTo({ top: 0 }); root.querySelector(".intro-title").focus({ preventScroll: true }); }
  });

  let last = null;
  try { last = localStorage.getItem(KEY); } catch { /* storage refused: treat as a first visit */ }
  setOpen(last ? last === "open" : /^(#\/?(tour|help)?)?$/.test(location.hash), { remember: false });

  return {
    // An About address: open it with the More fold open too.
    openAll() {
      setOpen(true);
      more.open = true;
      window.scrollTo({ top: 0 });
      more.querySelector("summary").focus({ preventScroll: true });
    },
    isOpen: () => !root.hidden,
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
