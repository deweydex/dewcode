// Working without the internet, from the page's side. The service worker
// (sw.js) does the keeping; this file asks it to, remembers what it said, and
// holds the browser's offer to install dewcode as an app.
//
// dewcode's own files are small, so they are kept on every visit. Python is
// about 30 MB, so it is kept only once a notebook has started it, or when
// dewcode runs as an installed app: someone who only reads the pages about
// dewcode doesn't download it.

import { PYODIDE_URL, PRELOADED, KEPT } from "./config.js";

const STATE = "dewcode:offline";
const listeners = new Set();
let offer = null;

function offlineState() {
  try { return JSON.parse(localStorage.getItem(STATE) || "null"); } catch { return null; }
}

// This page is the installed app, in a window of its own.
export function installed() {
  return window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
}

// dewcode is installed on this computer, whether or not this page is the app:
// this page is the app, the browser said it installed it ("event"), or the
// browser's list of installed apps holds it ("list", in Chrome and Edge,
// which keep one). Only the list can say it has since been removed, so a
// "no" from the list clears only what the list had said.
const INSTALLED = "dewcode:installed";
let installedSaid = (() => { try { return localStorage.getItem(INSTALLED); } catch { return null; } })();
function rememberInstalled(said) {
  if (said === installedSaid) return;
  installedSaid = said;
  try { if (said) localStorage.setItem(INSTALLED, said); else localStorage.removeItem(INSTALLED); } catch { /* for this page only */ }
  changed();
}
export function hasApp() { return installed() || Boolean(installedSaid); }

// Where the work is kept, in words a student can follow: "in this browser" in
// a tab, "on this computer" in the installed app, where nothing says it is a
// browser at all.
export function here() { return installed() ? "on this computer" : "in this browser"; }

// Told when the install offer or the kept state changes.
export function onOfflineChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const changed = () => { for (const fn of listeners) fn(); };

export function installOffer() { return offer; }

export async function install() {
  if (!offer) return false;
  const prompt = offer;
  offer = null;
  prompt.prompt();
  const choice = await prompt.userChoice.catch(() => null);
  changed();
  return choice?.outcome === "accepted";
}

// Notebooks live in the browser's storage, which a browser may clear when
// the disk runs short (and Safari, for a site used only in a tab, after
// seven days away). An installed dewcode asks to keep it; Chrome and Edge
// say yes without asking the reader. In a tab it doesn't ask, because
// Firefox would put the question to the reader before they've done anything.
function keepStorage() {
  navigator.storage?.persist?.().catch(() => {});
}

let asked = null;
export function keepForOffline({ python = false } = {}) {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  const wantPython = python || installed();
  const key = wantPython ? "python" : "site";
  if (asked === "python" || asked === key) return;
  asked = key;
  const send = () => sw.controller?.postMessage({ type: "keep", base: PYODIDE_URL, packages: wantPython ? [...PRELOADED, ...KEPT] : [], python: wantPython });
  if (sw.controller) send(); else sw.addEventListener("controllerchange", send, { once: true });
}

export function startOffline() {
  const sw = navigator.serviceWorker;
  sw?.addEventListener("message", (event) => {
    const msg = event.data || {};
    if (msg.type === "kept") {
      const before = offlineState() || {};
      const python = msg.python ? msg.base : before.python || null;
      localStorage.setItem(STATE, JSON.stringify({ site: Date.now(), python }));
      changed();
    } else if (msg.type === "not-kept") {
      console.warn("dewcode could not keep everything for offline use:", msg.error);
    }
  });
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    offer = event;
    changed();
  });
  window.addEventListener("appinstalled", () => { offer = null; keepStorage(); rememberInstalled("event"); changed(); });
  if (installed()) { keepStorage(); if (!installedSaid) rememberInstalled("event"); }
  // The browser's own list, in Chrome and Edge, which has dewcode in it because
  // the manifest names itself under related_applications. Nothing else can say
  // that the app was removed.
  navigator.getInstalledRelatedApps?.().then((apps) => {
    if (apps.length) rememberInstalled("list");
    else if (installedSaid === "list") rememberInstalled(null);
  }).catch(() => {});
  if (document.readyState === "complete") keepForOffline();
  else window.addEventListener("load", () => keepForOffline(), { once: true });
}

// A sentence for the About page on where things stand in this browser.
export function offlineSummary() {
  const state = offlineState();
  const kept = installed() ? "on the computer" : "in the browser";
  if (!navigator.serviceWorker) return "Your browser can't keep a copy of dewcode, so you need the internet to use dewcode. Private windows often can't keep a copy.";
  if (state?.python === PYODIDE_URL) return `You can use dewcode without the internet now. dewcode and Python are saved ${kept}.`;
  if (state?.site) return `The pages of dewcode are saved ${kept}. Open a notebook once while you have the internet, and Python will be saved too.`;
  return `dewcode is not saved ${kept} yet. Please keep the page open for a moment while the browser saves a copy.`;
}
