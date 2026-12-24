// Installing dewcode as an app, offered in three places: a row at the foot
// of the column (until it's installed), a button in the bar (while the
// browser offers to install), and, where the browser can't keep work in a
// folder (app/folderwindow.js), one notice after a student's first notebook saves.
// Where the browser makes no offer (Safari, or Chrome that hasn't decided
// yet), Install shows the steps for this browser instead.

import { el, icon } from "./ui.js";
import { hasApp, installOffer, install, onOfflineChange } from "./offline.js";

const ASKED = "dewcode:install-asked";

// What installing takes in this browser, whether it can at all, and whether
// the app shares this page's notebooks. Chrome and Edge give the app the
// page's storage; Safari gives an app on the Dock or Home Screen its own.
export function howToInstall() {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios) return { can: true, shares: false, steps: "In Safari, press Share, then Add to Home Screen." };
  if (/Firefox\//.test(ua)) return { can: false, steps: "Firefox can't install apps. Firefox can still keep dewcode for use without the internet, after you open a notebook once. To install dewcode, open dewcode in Chrome, Edge or Safari." };
  if (/Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua)) return { can: true, shares: false, steps: "In Safari, choose File, then Add to Dock." };
  return { can: true, shares: true, steps: "Press the install button at the right of the address bar. If you can't see an install button, open the browser's menu and choose Install." };
}

// Not once dewcode is installed on this computer, from the app or from a tab.
export const worthOffering = () => !hasApp() && (installOffer() || howToInstall().can);

// The browser's own install prompt when it has one; otherwise the steps.
export function startInstall(anchor) {
  if (installOffer()) { install(); return; }
  showSteps(anchor);
}

let box = null;
function closeSteps() {
  if (!box) return;
  box.remove();
  box = null;
  document.removeEventListener("pointerdown", outside, true);
}
function outside(e) { if (box && !box.contains(e.target) && e.target !== box.anchor && !box.anchor.contains(e.target)) closeSteps(); }

function showSteps(anchor) {
  if (box) { const was = box.anchor; closeSteps(); if (was === anchor) return; }
  const close = el("button", { type: "button", onclick: () => { closeSteps(); anchor.focus(); } }, "Close");
  box = el("div", { class: "feedback", role: "dialog", "aria-labelledby": "install-title" },
    el("h2", { id: "install-title" }, "Install dewcode"),
    el("p", { class: "install-steps" }, howToInstall().steps),
    el("p", {}, "The installed dewcode opens in a separate window and works without the internet. " + (howToInstall().shares
      ? "You will find the same notebooks in the installed dewcode and in the browser."
      : "The installed dewcode starts with no notebooks. To move your notebooks, press Download all in the browser, then add the .zip file with Add files… in the installed dewcode.")),
    el("div", { class: "dialog-actions" }, close));
  box.anchor = anchor;
  const r = anchor.getBoundingClientRect();
  if (r.left < innerWidth / 2) Object.assign(box.style, { left: `${r.right + 8}px`, bottom: `${Math.max(8, innerHeight - r.bottom)}px` });
  else Object.assign(box.style, { right: `${Math.max(8, innerWidth - r.right)}px`, top: `${r.bottom + 6}px` });
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); closeSteps(); anchor.focus(); } });
  document.body.append(box);
  document.addEventListener("pointerdown", outside, true);
  close.focus();
}

// The row at the foot of the column, gone once dewcode is installed.
export function installRow() {
  const row = el("button", { type: "button", class: "quiet column-foot-row column-install", "data-tip": "Its own window, and it works offline" },
    icon("install"), el("span", {}, "Install dewcode"));
  row.addEventListener("click", () => startInstall(row));
  const show = () => { row.hidden = !worthOffering(); };
  onOfflineChange(show);
  show();
  return row;
}

// The button in the bar, only while the browser offers to install: one, which
// each page puts in its bar.
let barButton = null;
export const installBarButton = () => (barButton ||= makeBarButton());
function makeBarButton() {
  const button = el("button", { type: "button", class: "quiet panel-button install-bar", "data-tip": "Install dewcode as an app" },
    icon("install"), "Install");
  button.addEventListener("click", () => startInstall(button));
  const show = () => { button.hidden = hasApp() || !installOffer(); };
  onOfflineChange(show);
  show();
  return button;
}

// A question asked once, at the foot of the column, where the button for the
// same thing is. With the column closed it stands over the page's corner.
export function askOnce(notice) {
  (document.querySelector("#column:not([hidden]) .column-foot") || document.body).prepend(notice);
}

// Once, after a student's first notebook saves: where their work lives, and
// what installing does about it.
export function offerInstallOnce() {
  try { if (localStorage.getItem(ASKED)) return; localStorage.setItem(ASKED, "1"); } catch { return; }
  if (!worthOffering()) return;
  const notice = el("div", { class: "feedback install-notice", role: "dialog", "aria-labelledby": "install-notice-title" });
  const install = el("button", { type: "button", class: "primary" }, icon("install"), "Install dewcode");
  const later = el("button", { type: "button", onclick: () => notice.remove() }, "Not now");
  install.addEventListener("click", () => {
    if (installOffer()) { notice.remove(); startInstall(install); return; }
    notice.replaceChildren(el("h2", { id: "install-notice-title" }, "Install dewcode"), el("p", { class: "install-steps" }, howToInstall().steps),
      el("div", { class: "dialog-actions" }, el("button", { type: "button", onclick: () => notice.remove() }, "Close")));
  });
  notice.append(
    el("h2", { id: "install-notice-title" }, "Your notebooks live in this browser"),
    el("p", {}, "The installed dewcode opens in a separate window, works without the internet, and asks the browser to keep your notebooks."),
    el("div", { class: "dialog-actions" }, later, install));
  askOnce(notice);
}
