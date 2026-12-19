// Working without the internet, from the page's side. The service worker
// (sw.js) does the keeping; this file asks it to, remembers what it said, and
// holds the browser's offer to install dewcode as an app.
//
// dewcode's own files are small, so they are kept on every visit. Python is
// about 40 MB, so it is kept only once a notebook has started it, or when
// dewcode runs as an installed app: someone who only reads the home page
// doesn't download it.

import { PYODIDE_URL, PRELOADED } from "./config.js";

const STATE = "dewcode:offline";
const listeners = new Set();
let offer = null;

export function offlineState() {
  try { return JSON.parse(localStorage.getItem(STATE) || "null"); } catch { return null; }
}

export function installed() {
  return window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
}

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
  const send = () => sw.controller?.postMessage({ type: "keep", base: PYODIDE_URL, packages: wantPython ? PRELOADED : [], python: wantPython });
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
  window.addEventListener("appinstalled", () => { offer = null; keepStorage(); changed(); });
  if (installed()) keepStorage();
  if (document.readyState === "complete") keepForOffline();
  else window.addEventListener("load", () => keepForOffline(), { once: true });
}

// A sentence for the About page on where things stand in this browser.
export function offlineSummary() {
  const state = offlineState();
  if (!navigator.serviceWorker) return "This browser can't keep dewcode for use offline (a private window often can't).";
  if (state?.python === PYODIDE_URL) return "Ready offline: dewcode and Python are kept in this browser.";
  if (state?.site) return "dewcode's pages are kept in this browser. Open a notebook to keep Python too.";
  return "Not kept yet. Stay on the page a moment while it saves a copy.";
}
