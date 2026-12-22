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
  font: "serif",          // serif (Literata) | atkinson | lexend | dyslexic | system | mono
  contrast: "normal",     // normal | high
  textSize: 18,           // px, 16-24
  columns: 80,            // a line of code, in characters; prose follows at seven eighths
  codeScale: 0.85,        // code size as a share of the text size, 0.7-1.1
  spacing: "cozy",        // compact | cozy | relaxed
  cursor: "thin",         // thin | medium | thick
  lineNumbers: false,
  activeLine: true,
  runTimes: true,        // beside Run: how long the cell took
  runNumber: true,       // beside Run: the order it ran in, [3]
  runWhen: false,        // beside Run: the time it ran
  runWord: false,        // the word Run on every cell, not only the current one
  cornerLabels: true,    // each cell's kind at its top right, not only the current cell's
  borders: "faint",      // round code: none | faint | clear | strong | highest
  kindColours: "standard", // standard | safe (colour-blind safe) | one | off
  webView: "tabs",       // a Web cell's three parts: tabs | split (side by side)
  sidebarWidth: null,     // px, once dragged by the sidebar's edge; until then 20rem (style/dewcode.css)
  yourName: "",           // put at the front of files handed in: Sam Okafor - Week 3 - Lab.zip
  handInForm: null,       // the form last chosen in Download or share, chosen first next time
};

// The accent colours, with the light value each swatch is drawn in.
export const ACCENTS = [
  ["ink", "Ink blue", "#2747b5"], ["sea", "Sea", "#0b6b72"], ["moss", "Moss", "#2f6b2f"],
  ["heather", "Heather", "#7a3e9d"], ["rust", "Rust", "#a24a14"], ["slate", "Slate", "#44546f"],
];

const listeners = new Set();

// Only what differs from the defaults is kept, marked with this version, so a
// changed default reaches everyone who didn't choose otherwise. Older kept
// settings are brought forward (index.html does the same before the page draws):
// - Before version 2 every setting was kept, so a kept "atkinson" was the old
//   default, not a choice: it is let go.
// - Before version 3 the code size was in pixels and the line width in rem.
//   The code size becomes its share of the text size, so it grows with the
//   text; the line width is let go, as the line is now set in characters.
const VERSION = 3;

export function migrate(s) {
  const version = s.version || 1;
  if (version < 2 && s.font === "atkinson") delete s.font;
  if (version < 3) {
    if (s.codeSize) s.codeScale = Math.min(1.1, Math.max(0.7, Math.round(s.codeSize / (s.textSize || 18) * 20) / 20));
    delete s.codeSize;
    delete s.width;
  }
  delete s.version;
  return s;
}

function kept() {
  return migrate(JSON.parse(localStorage.getItem(KEY) || "{}"));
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
  set("borders", s.borders, "faint");
  set("kinds", s.kindColours, "standard");
  set("web-view", s.webView, "tabs");
  set("run-word", s.runWord ? "on" : "off", "off");
  set("corner-labels", s.cornerLabels ? "all" : "current", "all");
  set("run-number", s.runNumber ? "on" : "off", "on");
  root.style.setProperty("--text-size", `${s.textSize}px`);
  root.style.setProperty("--code-scale", String(s.codeScale));
  root.style.setProperty("--columns", String(s.columns));
  if (s.sidebarWidth) root.style.setProperty("--sidebar-width", `${s.sidebarWidth}px`);
  else root.style.removeProperty("--sidebar-width");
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
