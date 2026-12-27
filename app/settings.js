// The reader's settings: how the page looks and how the editor behaves.
//
// They are kept in localStorage, only those that differ from the defaults, so
// a changed default reaches everyone who didn't choose otherwise. The page's
// look is made from them as attributes and values on <html>, which the
// stylesheet reads. The look is kept too, and index.html puts it on again
// before the page draws, so a reader who chose a dark page never sees a
// white flash.
//
// They go with the reader to another computer in two ways: in a link, and in a
// file in the folder their work is kept in (app/folder.js). What comes back
// may have been written by anybody, so only what a setting can be is taken.

import { KINDS } from "./cells.js";
import { base64ToBytes, bytesToBase64 } from "./formats.js";
import { LOOKS, coloursOf, isColour } from "./looks.js";

const KEY = "dewcode:settings";
const LOOK = "dewcode:look";
const CHANGED = "dewcode:settings-changed";   // when the reader last changed one

const DEFAULTS = {
  look: "auto",           // auto (Dew, or Night when the computer is dark) | a look's id (app/looks.js), or one of myLooks
  page: null,             // a page colour of the reader's own on that look, #rrggbb,
  accent: null,           // and an accent
  myLooks: [],            // looks the reader has kept: { id, name, from (the look it was made on), page, accent }
  font: "serif",
  contrast: "normal",
  motion: "auto",         // auto is slow, or none where the computer is set to less movement
  textSize: 19,           // px, 16-24
  columns: 76,            // how wide a cell is, in characters of code, 60-100; prose follows at seven eighths
  codeFont: "atkinson",
  codeScale: 0.85,        // code size as a share of the text size, 0.7-1.1
  lineSpacing: 1.5,       // between lines of code, 1.2-2
  wrapLines: true,        // a long line of code goes on underneath, and not out of sight
  cursor: "thin",
  lineNumbers: true,
  activeLine: true,
  suggest: "typing",      // when names are suggested
  closeBrackets: true,    // the closing bracket or quote comes with the opening one
  runTimes: true,        // beside Run: how long the cell took
  runNumber: true,       // beside Run: the order it ran in, [3]
  runWhen: true,         // beside Run: the time it ran
  runWord: true,         // the word Run on every cell, not only the current one
  cornerLabels: true,    // each cell's kind at its top right, not only the current cell's
  borders: "faint",      // around code
  kindColours: "standard",
  marks: "cursor",       // the marks in a text cell being written
  webView: "tabs",       // a Web cell's three parts
  columnWidth: null,    // px, once the column's edge is dragged (app/edge.js); until then the stylesheet's
  panelWidth: null,    // and the panel's
  canvasWidth: null,   // and the panel's while it shows the canvas, which wants more room
  squares: true,       // whether the canvas has numbered squares behind the drawing
  shellHeight: null,   // and the shell's height in it
  stepThrough: true,   // whether a run is recorded, to go through afterwards (app/stepping.js)
  stepPace: 25,         // how fast Play goes through a cell's steps, 0 to 100 (stepTime)
  paneFiles: false,      // in the Python panel: the files code has written,
  panePackages: false,   // the libraries it has loaded,
  paneOthers: false,     // and the other notebooks whose variables are still there
  opensAt: "last",
  newStarts: "cell",     // what is in a new notebook
  myCells: [],           // and the cells it has if they are the reader's own: { kind, source, css, js }
  yourName: "",           // put at the front of files handed in: Sam Okafor - Week 3 - Lab.zip
  downloadForm: null,       // the form last chosen in Download or share, chosen first next time
};

// What a setting with a few choices can be, in the words the panel has for it.
export const CHOICES = {
  font: [["serif", "Literata"], ["atkinson", "Atkinson Hyperlegible"], ["lexend", "Lexend"], ["dyslexic", "OpenDyslexic"], ["system", "This computer's"], ["mono", "The code's font"]],
  contrast: [["normal", "Normal"], ["high", "High"]],
  motion: [["auto", "As this computer is set"], ["slow", "Slow and smooth"], ["quick", "Quick"], ["none", "None"]],
  codeFont: [["atkinson", "Atkinson Mono"], ["jetbrains", "JetBrains Mono"], ["comic", "Comic Mono"], ["system", "This computer's"]],
  cursor: [["thin", "Thin"], ["medium", "Medium"], ["thick", "Thick"]],
  suggest: [["typing", "As you type"], ["tab", "On Tab"], ["off", "Off"]],
  borders: [["none", "None"], ["faint", "Faint"], ["clear", "Clear"], ["strong", "Strong"], ["highest", "Strongest"]],
  kindColours: [["standard", "One for each type"], ["safe", "Colour-blind safe"], ["one", "The same for all"], ["off", "None"]],
  marks: [["cursor", "By the cursor"], ["always", "Always"]],
  webView: [["tabs", "Tabs"], ["split", "Side by side"]],
  opensAt: [["last", "Your last notebook"], ["welcome", "The welcome page"], ["new", "A new notebook"]],
  newStarts: [["cell", "A Python cell"], ["title", "A title and a Python cell"], ["mine", "Cells of your own"]],
};

// The least and the most a number can be.
export const LIMITS = {
  textSize: [16, 24], columns: [60, 100], codeScale: [0.7, 1.1], lineSpacing: [1.2, 2], stepPace: [0, 100],
};

// These belong to one screen, or one visit, and stay behind.
const STAY = ["columnWidth", "panelWidth", "canvasWidth", "shellHeight", "downloadForm"];

const listeners = new Set();

export function loadSettings() {
  let kept = {};
  try { kept = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* nothing kept can be read */ }
  return Object.fromEntries(Object.entries(DEFAULTS).map(([key, usual]) => [key, kept[key] ?? usual]));
}

// Whether a setting is as it was before the reader touched it.
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
export const isUsual = (key, value) => same(value, DEFAULTS[key]);
export const usual = (key) => DEFAULTS[key];

// An attribute is there only where the choice isn't the usual one: null
// takes it off.
function lookOf(s) {
  const chosen = (key) => (s[key] === DEFAULTS[key] ? null : s[key]);
  return {
    ...coloursOf(s),
    "data-font": chosen("font"),
    "data-code-font": chosen("codeFont"),
    "data-contrast": chosen("contrast"),
    "data-motion": chosen("motion"),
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
  // The colour of an installed dewcode's title bar, one for each of the computer's two.
  for (const meta of document.querySelectorAll("meta[name=theme-color]")) {
    meta.dataset.usual ||= meta.content;
    meta.content = look["--paper"] || { light: LOOKS[0].page, dark: LOOKS[1].page }[look["data-theme"]] || meta.dataset.usual;
  }
  try { localStorage.setItem(LOOK, JSON.stringify(look)); } catch { /* private window: still applies */ }
}

function put(next, changed) {
  const differs = Object.fromEntries(Object.entries(next).filter(([key, value]) => !isUsual(key, value)));
  try {
    localStorage.setItem(KEY, JSON.stringify(differs));
    localStorage.setItem(CHANGED, String(changed));
  } catch { /* private window: still applies */ }
  tell(next);
  return next;
}

function tell(s) {
  applySettings(s);
  for (const fn of listeners) fn(s);
}

export const updateSettings = (change) => put({ ...loadSettings(), ...change }, Object.keys(change).every((key) => STAY.includes(key)) ? settingsFile.changed() : Date.now());

// The looks the reader has kept stay: they are things made, not a way things are set.
export const resetSettings = () => put({ ...DEFAULTS, myLooks: loadSettings().myLooks }, Date.now());

// Another tab has changed one.
export const settingsFromElsewhere = (key) => { if (key === KEY) tell(loadSettings()); };

// ------------------------------------------------------------ to another computer

const isText = (value, most) => typeof value === "string" && value.length <= most;

// Of what was given, what each setting can be.
export function cleaned(given) {
  const looks = Array.isArray(given?.myLooks) ? given.myLooks.filter((one) => one && isText(one.id, 40) && isText(one.name, 60) && isText(one.from, 40) && isColour(one.page) && isColour(one.accent)) : [];
  const cells = Array.isArray(given?.myCells) ? given.myCells.filter((one) => one && Object.hasOwn(KINDS, one.kind) && [one.source, one.css ?? "", one.js ?? ""].every((part) => isText(part, 1e5))) : [];
  const right = (key, value) => {
    if (key in CHOICES) return CHOICES[key].some(([one]) => one === value);
    if (key in LIMITS) return Number.isFinite(value) && value >= LIMITS[key][0] && value <= LIMITS[key][1];
    if (key === "page" || key === "accent") return isColour(value);
    if (typeof DEFAULTS[key] === "boolean") return typeof value === "boolean";
    return ["look", "yourName"].includes(key) && isText(value, 200);
  };
  const out = Object.fromEntries(Object.entries(given || {}).filter(([key, value]) => Object.hasOwn(DEFAULTS, key) && right(key, value)));
  if (looks.length) out.myLooks = looks.map(({ id, name, from, page, accent }) => ({ id, name, from, page, accent }));
  if (cells.length) out.myCells = cells.map(({ kind, source, css, js }) => ({ kind, source, ...(css && { css }), ...(js && { js }) }));
  return out;
}

const carried = (but = []) => Object.fromEntries(Object.entries(loadSettings()).filter(([key, value]) => ![...STAY, ...but].includes(key) && !isUsual(key, value)));

// changed: when they were, on the computer they came from.
export function takeSettings(given, changed = Date.now()) {
  const now = loadSettings();
  return put({ ...DEFAULTS, ...Object.fromEntries(STAY.map((key) => [key, now[key]])), yourName: now.yourName, ...cleaned(given) }, changed);
}

// A link to these settings. It may be given to a friend, so it hasn't the
// reader's name in it.
export function settingsLink() {
  const code = bytesToBase64(new TextEncoder().encode(JSON.stringify(carried(["yourName"]))));
  return `${location.origin}${location.pathname}#/settings/${code.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

// What such a link holds, or null if it isn't whole.
export function settingsIn(code) {
  try {
    return cleaned(JSON.parse(new TextDecoder().decode(base64ToBytes(code.replace(/-/g, "+").replace(/_/g, "/")))));
  } catch { return null; }
}

// The file in the reader's folder: when the settings were changed, and the settings.
export const settingsFile = {
  changed: () => { try { return Number(localStorage.getItem(CHANGED)) || 0; } catch { return 0; } },
  write: () => JSON.stringify({ about: "The settings of dewcode, for work kept in this folder.", changed: settingsFile.changed(), settings: carried() }, null, 2),
  // Gives { changed, settings }, or null for a file that isn't one.
  read(text) {
    try {
      const { changed, settings } = JSON.parse(text);
      return Number.isFinite(changed) && settings && typeof settings === "object" ? { changed, settings } : null;
    } catch { return null; }
  },
};

// ------------------------------------------------------------ what follows them

// Whether things keep still, and how the page goes to a place on it: gliding
// there, or at once.
export function isStill() {
  const { motion } = loadSettings();
  return motion === "none" || (motion === "auto" && matchMedia("(prefers-reduced-motion: reduce)").matches);
}
export const gliding = () => (isStill() || loadSettings().motion === "quick" ? "auto" : "smooth");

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

// How long Play stays at each step, in ms, at a pace from 0 to 100: each part
// of the way is as many times faster.
export const stepTime = (pace) => 3000 * 0.01 ** (pace / 100);
