// Give feedback: a small box beside what opened it, with three doors to
// GitHub. It holds a few lines and is read once, so it is not a panel.

import { LINKS } from "./config.js";
import { el } from "./ui.js";

let box = null;
let opener = null;

export function closeFeedback() {
  box?.remove();
  box = null;
  opener?.setAttribute("aria-expanded", "false");
  document.removeEventListener("pointerdown", outside, true);
}

function outside(e) { if (!box.contains(e.target) && !opener.contains(e.target)) closeFeedback(); }

// Opens beside the button given, on whichever side there is room; pressed
// again, it closes.
export function giveFeedback(button) {
  const again = box && opener === button;
  closeFeedback();
  if (again) return;
  const door = (href, words, hint) => el("li", {}, el("a", { href, target: "_blank", rel: "noopener" }, words), el("span", {}, hint));
  opener = button;
  box = el("div", { class: "feedback", role: "dialog", "aria-labelledby": "feedback-title" },
    el("h2", { id: "feedback-title" }, "Give feedback"),
    el("ul", {},
      door(LINKS.question, "I have a question", "Ask it in the discussions, where others can answer too."),
      door(LINKS.reportError, "Something gives an error", "Tell us what you ran and what it said."),
      door(LINKS.reportPage, "The page is wrong, or I could not follow it", "Say which part, and what you expected.")),
    el("p", {}, "These open GitHub, which asks you to sign in."));
  const at = button.getBoundingClientRect();
  if (at.left < innerWidth / 2) Object.assign(box.style, { left: `${at.right + 8}px`, bottom: `${Math.max(8, innerHeight - at.bottom)}px` });
  else Object.assign(box.style, { right: `${Math.max(8, innerWidth - at.right)}px`, top: `${at.bottom + 6}px` });
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); closeFeedback(); button.focus(); } });
  document.body.append(box);
  button.setAttribute("aria-expanded", "true");
  document.addEventListener("pointerdown", outside, true);
  box.querySelector("a").focus();
}
