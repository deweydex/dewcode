// dewcode's own tooltips, in place of the browser's. Any element with
// data-tip shows it after a short pause under the mouse, and at once when the
// keyboard reaches it; data-key adds the key that does the same thing.
// Escape, a click, scrolling or moving away hides it.
//
// The tip is a popover, so it shows above an open dialog too.

import { el } from "./ui.js";

const PAUSE = 450;
let tip = null;
let owner = null;
let timer = 0;

export function startTips() {
  tip = el("div", { class: "tip", id: "dewcode-tip", role: "tooltip", popover: "manual" });
  document.body.append(tip);
  document.addEventListener("pointerover", (e) => {
    const target = e.target.closest?.("[data-tip]");
    if (target === owner) return;
    hide();
    if (target && e.pointerType === "mouse") timer = setTimeout(() => show(target), PAUSE);
  });
  document.addEventListener("focusin", (e) => {
    const target = e.target.closest?.("[data-tip]");
    hide();
    if (target && target === e.target && target.matches(":focus-visible")) show(target);
  });
  document.addEventListener("focusout", hide);
  document.addEventListener("pointerdown", hide);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && owner) hide(); });
  document.addEventListener("scroll", hide, { capture: true, passive: true });
  document.documentElement.addEventListener("pointerleave", hide);
}

function show(target) {
  if (!target.isConnected || !target.dataset.tip) return;
  owner = target;
  tip.replaceChildren(target.dataset.tip, target.dataset.key ? el("kbd", {}, target.dataset.key) : "");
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
