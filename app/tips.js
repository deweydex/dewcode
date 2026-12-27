// dewcode's own tooltips, in place of the browser's. Any element with
// data-tip shows it after a short pause under the mouse, and at once when the
// keyboard reaches it; data-key adds the key that does the same thing.
// A button with data-word-tip shows its own word as its tip, but only while
// that word is hidden, as it is on a narrow window.
// Escape, a click, scrolling or moving away hides it.
//
// The tip is a popover, so it shows above an open dialog too.

import { el } from "./ui.js";

const PAUSE = 450;
let tip = null;
let owner = null;
let timer = 0;
let pressed = null;   // says no more until the pointer has been elsewhere: what it does is on show

export function startTips() {
  tip = el("div", { class: "tip", id: "dewcode-tip", role: "tooltip", popover: "manual" });
  document.body.append(tip);
  const over = (e) => e.target.closest?.("[data-tip], [data-word-tip]");
  document.addEventListener("pointerover", (e) => {
    const target = over(e);
    if (target !== pressed) pressed = null;
    if (target === owner) return;
    hide();
    if (target && !pressed && e.pointerType === "mouse") timer = setTimeout(() => show(target), PAUSE);
  });
  document.addEventListener("focusin", (e) => {
    const target = e.target.closest?.("[data-tip], [data-word-tip]");
    hide();
    if (target && target === e.target && target.matches(":focus-visible")) show(target);
  });
  document.addEventListener("focusout", hide);
  document.addEventListener("pointerdown", (e) => { hide(); pressed = over(e); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && owner) hide(); });
  document.addEventListener("scroll", hide, { capture: true, passive: true });
  document.documentElement.addEventListener("pointerleave", hide);
}

function wordTip(target) {
  const word = target.querySelector(".bar-word");
  return word && word.getBoundingClientRect().width < 2 ? word.textContent : "";
}

function show(target) {
  const text = target.dataset.tip || wordTip(target);
  if (!target.isConnected || !text) return;
  owner = target;
  tip.replaceChildren(text, target.dataset.key ? el("kbd", {}, target.dataset.key) : "");
  try { tip.showPopover(); } catch { return; }
  target.setAttribute("aria-describedby", tip.id);
  // Below the element, centred on it, or above when there is no room below.
  const box = target.getBoundingClientRect();
  const size = tip.getBoundingClientRect();
  let top = box.bottom + 6;
  if (top + size.height > window.innerHeight - 4) top = box.top - size.height - 6;
  const left = Math.min(Math.max(4, box.left + box.width / 2 - size.width / 2), window.innerWidth - size.width - 4);
  tip.style.top = `${Math.round(top)}px`;
  tip.style.left = `${Math.round(left)}px`;
}

function hide() {
  clearTimeout(timer);
  if (!owner) return;
  owner.removeAttribute("aria-describedby");
  owner = null;
  try { tip.hidePopover(); } catch { /* already hidden */ }
}
