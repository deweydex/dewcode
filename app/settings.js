// The reader's settings: how the page looks and how the editor behaves.
//
// They are kept in localStorage under one key and applied as attributes and
// values on <html>, which the stylesheet reads. index.html applies them in a
// small inline script before the page draws, so a reader who chose the dark
// theme never sees a white flash; this module applies them again on change.

const KEY = "dewcode:settings";

export const DEFAULTS = {
  theme: "auto",          // auto | light | dark
  accent: "ink",          // ink | sea | moss | heather | rust | slate (style/dewcode.css)
  font: "serif",          // serif (Literata) | atkinson | system | mono
  contrast: "normal",     // normal | high
  textSize: 18,           // px, 16-24
  width: 46,              // rem, 34-60
  codeSize: 15,           // px, 12-22
  spacing: "cozy",        // compact | cozy | relaxed
  cursor: "thin",         // thin | medium | thick
  lineNumbers: false,
  activeLine: true,
  runTimes: true,
  sidebarWidth: 352,      // px; dragged by the sidebar's edge
};

// The accent colours, with the light value each swatch is drawn in.
export const ACCENTS = [
  ["ink", "Ink blue", "#2747b5"], ["sea", "Sea", "#0b6b72"], ["moss", "Moss", "#2f6b2f"],
  ["heather", "Heather", "#7a3e9d"], ["rust", "Rust", "#a24a14"], ["slate", "Slate", "#44546f"],
];

const listeners = new Set();

// Only what differs from the defaults is kept, marked with this version, so a
// changed default reaches everyone who didn't choose otherwise. Before version
// 2 every setting was kept, so a kept "atkinson" was the old default, not a
// choice: it is let go. (index.html does the same before the page draws.)
const VERSION = 2;

function kept() {
  const s = JSON.parse(localStorage.getItem(KEY) || "{}");
  if (s.version !== VERSION && s.font === "atkinson") delete s.font;
  delete s.version;
  return s;
}

export function loadSettings() {
  try {
    return { ...DEFAULTS, ...kept() };
  } catch {
    return { ...DEFAULTS };
  }
}

export function applySettings(s, root = document.documentElement) {
  const set = (name, value, fallback) => {
    if (value === fallback) root.removeAttribute(`data-${name}`);
    else root.setAttribute(`data-${name}`, value);
  };
  set("theme", s.theme, "auto");
  set("accent", s.accent, "ink");
  set("font", s.font, "serif");
  set("contrast", s.contrast, "normal");
  set("spacing", s.spacing, "cozy");
  set("cursor", s.cursor, "thin");
  root.style.setProperty("--text-size", `${s.textSize}px`);
  root.style.setProperty("--code-size", `${s.codeSize}px`);
  root.style.setProperty("--measure", `${s.width}rem`);
  root.style.setProperty("--sidebar-width", `${s.sidebarWidth}px`);
}

export function updateSettings(change) {
  const next = { ...loadSettings(), ...change };
  const differs = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== DEFAULTS[k]));
  try { localStorage.setItem(KEY, JSON.stringify({ ...differs, version: VERSION })); } catch { /* private window: still applies */ }
  applySettings(next);
  for (const fn of listeners) fn(next);
  return next;
}

export function resetSettings() {
  try { localStorage.removeItem(KEY); } catch { /* nothing kept */ }
  applySettings(DEFAULTS);
  for (const fn of listeners) fn({ ...DEFAULTS });
}

export function onSettings(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
