// The reader's settings: how the page looks and how the editor behaves.
//
// They are kept in localStorage, only those that differ from the defaults, so
// a changed default reaches everyone who didn't choose otherwise. The page's
// look is made from them as attributes and values on <html>, which the
// stylesheet reads. The look is kept too, and index.html puts it on again
// before the page draws, so a reader who chose the dark theme never sees a
// white flash.

const KEY = "dewcode:settings";
const LOOK = "dewcode:look";

const DEFAULTS = {
  theme: "auto",          // auto | light | dark
  accent: "ink",          // ink | sea | moss | heather | rust | slate (style/dewcode.css)
  font: "serif",          // serif (Literata) | atkinson | lexend | dyslexic | system | mono
  contrast: "normal",     // normal | high
  textSize: 19,           // px, 16-24
  columns: 76,            // how wide a cell is, in characters of code, 60-100; prose follows at seven eighths
  codeScale: 0.85,        // code size as a share of the text size, 0.7-1.1
  lineSpacing: 1.5,       // between lines of code, 1.2-2
  cursor: "thin",         // thin | medium | thick
  lineNumbers: true,
  activeLine: true,
  runTimes: true,        // beside Run: how long the cell took
  runNumber: true,       // beside Run: the order it ran in, [3]
  runWhen: true,         // beside Run: the time it ran
  runWord: true,         // the word Run on every cell, not only the current one
  cornerLabels: true,    // each cell's kind at its top right, not only the current cell's
  borders: "faint",      // around code: none | faint | clear | strong | highest
  kindColours: "standard", // standard | safe (colour-blind safe) | one | off
  marks: "cursor",       // the marks in a text cell being written: cursor (those by the cursor) | always
  webView: "tabs",       // a Web cell's three parts: tabs | split (side by side)
  columnWidth: null,    // px, once the column's edge is dragged (app/edge.js); until then the stylesheet's
  panelWidth: null,    // and the panel's
  canvasWidth: null,   // and the panel's while it shows the canvas, which wants more room
  squares: true,       // whether the canvas has numbered squares behind the drawing
  shellHeight: null,   // and the shell's height in it
  stepThrough: true,   // whether a run is recorded, to go through afterwards (app/stepping.js)
  stepPace: 25,         // how fast Play goes through a cell's steps, 0 to 100 (app/stepping.js)
  yourName: "",           // put at the front of files handed in: Sam Okafor - Week 3 - Lab.zip
  downloadForm: null,       // the form last chosen in Download or share, chosen first next time
};

// The accent colours, with the light value each swatch is drawn in.
export const ACCENTS = [
  ["ink", "Ink blue", "#2747b5"], ["sea", "Sea", "#0b6b72"], ["moss", "Moss", "#2f6b2f"],
  ["heather", "Heather", "#7a3e9d"], ["rust", "Rust", "#a24a14"], ["slate", "Slate", "#44546f"],
];

const listeners = new Set();

export function loadSettings() {
  let kept = {};
  try { kept = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* nothing kept can be read */ }
  return Object.fromEntries(Object.entries(DEFAULTS).map(([key, usual]) => [key, kept[key] ?? usual]));
}

// An attribute is there only where the choice isn't the usual one: null
// takes it off.
function lookOf(s) {
  const chosen = (key) => (s[key] === DEFAULTS[key] ? null : s[key]);
  return {
    "data-theme": chosen("theme"),
    "data-accent": chosen("accent"),
    "data-font": chosen("font"),
    "data-contrast": chosen("contrast"),
    "data-cursor": chosen("cursor"),
    "data-borders": chosen("borders"),
    "data-kinds": chosen("kindColours"),
    "data-line-numbers": s.lineNumbers ? null : "off",
    "data-web-view": chosen("webView"),
    "data-run-word": s.runWord ? null : "off",
    "data-corner-labels": s.cornerLabels ? null : "current",
    "data-run-number": s.runNumber ? null : "off",
    "data-step-through": s.stepThrough ? null : "off",
    "--text-size": `${s.textSize}px`,
    "--code-scale": String(s.codeScale),
    "--code-line": String(s.lineSpacing),
    "--columns": String(s.columns),
    "--column-width": s.columnWidth ? `${s.columnWidth}px` : null,
    "--panel-width": s.panelWidth ? `${s.panelWidth}px` : null,
    "--canvas-width": s.canvasWidth ? `${s.canvasWidth}px` : null,
    "--shell-height": s.shellHeight ? `${s.shellHeight}px` : null,
  };
}

export function applySettings(s) {
  const root = document.documentElement;
  const look = lookOf(s);
  for (const [name, value] of Object.entries(look)) {
    if (name.startsWith("--")) root.style.setProperty(name, value ?? "");
    else if (value === null) root.removeAttribute(name);
    else root.setAttribute(name, value);
  }
  try { localStorage.setItem(LOOK, JSON.stringify(look)); } catch { /* private window: still applies */ }
}

export function updateSettings(change) {
  const next = { ...loadSettings(), ...change };
  const differs = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== DEFAULTS[k]));
  try { localStorage.setItem(KEY, JSON.stringify(differs)); } catch { /* private window: still applies */ }
  applySettings(next);
  for (const fn of listeners) fn(next);
  return next;
}

export function resetSettings() {
  try { localStorage.removeItem(KEY); } catch { /* nothing kept */ }
  applySettings(DEFAULTS);
  for (const fn of listeners) fn({ ...DEFAULTS });
}

// Whether the page is dark now, chosen here or by the computer: the style sheet
// says so either way. And hearing of a change.
export const isDark = () => getComputedStyle(document.documentElement).colorScheme === "dark";
export function onDark(fn) {
  const query = matchMedia("(prefers-color-scheme: dark)");
  let was = isDark();
  const look = () => { if (isDark() !== was) { was = !was; fn(was); } };
  query.addEventListener("change", look);
  const letGo = onSettings(look);
  return () => { query.removeEventListener("change", look); letGo(); };
}

export function onSettings(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
