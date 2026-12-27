// How dewcode is coloured. A look is a page colour, the ink on it, an accent
// for what can be pressed, and four colours for code. A reader may have any
// page and accent colour on top of a look, so nothing here trusts a colour to
// be readable: each is darkened or lightened until it is, on the page it is on.
//
// Dew and Night are the stylesheet's own colours, and Auto is whichever of the
// two the computer asks for: they are worked out here only once the reader has
// a colour of their own on them.

import { contrast, rgb, toHex } from "./colours.js";

export const LOOKS = [
  { id: "dew", name: "Dew", page: "#fbfcfe", ink: "#1b2440", accent: "#2747b5", code: ["#7b2fa8", "#1f7a4d", "#aa4f0e", "#0f6c8a"] },
  { id: "night", name: "Night", page: "#131a29", ink: "#e4e9f5", accent: "#93a9ff", code: ["#d4a3ff", "#8fdcaf", "#ffb37a", "#7fd0ea"] },
  { id: "paperback", name: "Paperback", page: "#f6ecd6", ink: "#3a2a1c", accent: "#8a3b12", code: ["#8c2f5f", "#4d6a1c", "#9a4a00", "#22647a"] },
  { id: "chalkboard", name: "Chalkboard", page: "#1f3a34", ink: "#f2f4e8", accent: "#ffd36b", code: ["#ffb3c1", "#c9f0a4", "#ffd08a", "#a7e3f5"] },
  { id: "orchard", name: "Orchard", page: "#eef6e6", ink: "#1d3320", accent: "#2f6b2f", code: ["#7a3480", "#2b6e2f", "#a0480c", "#1b6880"] },
  { id: "plum", name: "Plum", page: "#2a1b33", ink: "#f3e8f7", accent: "#ff9ec4", code: ["#ffa3d0", "#b5e8a9", "#ffc48a", "#a6d4ff"] },
  { id: "blush", name: "Blush", page: "#fdeeee", ink: "#402030", accent: "#b0305c", code: ["#8a2f9c", "#2d6f4a", "#a8480f", "#1f6690"] },
  { id: "seaside", name: "Seaside", page: "#e4f3f7", ink: "#10323f", accent: "#0b6b72", code: ["#6a3aa5", "#1c7250", "#a44a10", "#0d5f94"] },
  { id: "plain", name: "Plain", page: "#ffffff", ink: "#000000", accent: "#1a33a0", code: ["#5c1690", "#0b5a30", "#803600", "#004f6b"] },
];

const [DEW, NIGHT] = LOOKS;
const BLACK = "#000000";
const WHITE = "#ffffff";

// What a light page and a dark one have besides, the same in every look: the
// drop's rust, the same dark enough for words, an error's red, and what is right.
const LIGHT_SIGNS = { mark: "#c96d2c", "mark-ink": "#a5531c", error: "#c32e38", good: "#1f7a4d" };
const DARK_SIGNS = { mark: "#e08a4c", "mark-ink": "#f0a36c", error: "#f0888f", good: "#7fd1a6" };

// b into a, by a share of 0 to 1.
export function mix(a, b, share) {
  const to = rgb(b);
  return `#${rgb(a).map((v, i) => Math.round(v + (to[i] - v) * share).toString(16).padStart(2, "0")).join("")}`;
}

export const isDarkPage = (page) => contrast(page, WHITE) > contrast(page, BLACK);

// The colour, moved towards black or white only as far as it must be to stand
// out by this much (WCAG's contrast) from every one of these.
export function readable(colour, on, least) {
  const lost = (one) => on.some((behind) => contrast(one, behind) < least);
  const to = isDarkPage(on[0]) ? WHITE : BLACK;
  for (let share = 0; share < 1; share += 0.05) {
    const now = mix(colour, to, share);
    if (!lost(now)) return now;
  }
  return to;
}

// Words are in the accent on the page, and on the page with some of the accent in it.
const washOf = (page, accent) => mix(page, accent, isDarkPage(page) ? 0.2 : 0.11);
const accentOn = (page, accent, least) => readable(accent, [page, washOf(page, accent)], least);
const wordsOn = (accent) => (contrast(accent, WHITE) >= contrast(accent, BLACK) ? WHITE : BLACK);

// The look the settings name: one of dewcode's, or of the reader's own, which
// has its ink and code colours from the one it was made from. Null for Auto.
function lookOf({ look, myLooks }) {
  const own = myLooks.find(({ id }) => id === look);
  return own ? { ...(LOOKS.find(({ id }) => id === own.from) || DEW), ...own } : LOOKS.find(({ id }) => id === look) || null;
}

// The look as it was chosen, before anything is made readable, with the
// reader's own page and accent in it. dark: whether the computer asks for that.
export function chosenLook(s, dark = false) {
  const look = lookOf(s) || (dark ? NIGHT : DEW);
  return { ...look, page: s.page || look.page, accent: s.accent || look.accent };
}

const COLOURS = ["paper", "paper-sunk", "ink", "pencil", "rule", "rule-strong", "accent", "accent-ink", "mark", "mark-ink", "error", "error-wash", "good",
  "code-keyword", "code-string", "code-number", "code-builtin"];

// What the settings put on <html>: whether the page is a light one or a dark
// one, for all that comes in those two, and the colours. Null takes one off,
// which leaves the stylesheet's.
export function coloursOf(s) {
  const none = { "data-page": null, ...Object.fromEntries(COLOURS.map((name) => [`--${name}`, null])) };
  const high = s.contrast === "high";
  const least = high ? 7.1 : 4.6;
  const look = lookOf(s);
  if (!s.page && (!look || look === DEW || look === NIGHT)) {
    const theme = { "data-theme": look && (look === DEW ? "light" : "dark"), ...none };
    if (!s.accent) return theme;
    const [day, dusk] = [DEW, NIGHT].map(({ page }) => accentOn(page, s.accent, least));
    const either = (light, dark) => (look ? (look === DEW ? light : dark) : `light-dark(${light}, ${dark})`);
    return { ...theme, "--accent": either(day, dusk), "--accent-ink": either(wordsOn(day), wordsOn(dusk)) };
  }

  const { page, accent: wanted, ink: usual, code } = chosenLook(s, !!s.page && isDarkPage(s.page));
  const dark = isDarkPage(page);
  // An ink meant for a page of the other kind is no beginning.
  const ink = readable(contrast(usual, page) < 3 ? (dark ? "#f5f5f5" : "#111111") : usual, [page], high ? 12 : 8);
  const sunk = mix(page, ink, 0.05);
  const accent = accentOn(page, wanted, least);
  const wash = washOf(page, accent);
  const written = (colour) => readable(colour, [sunk, mix(sunk, wash, 0.55)], least);
  const strong = mix(page, ink, high ? 0.6 : 0.36);
  const signs = dark ? DARK_SIGNS : LIGHT_SIGNS;
  const [keyword, string, number, builtin] = code.map(written);
  const all = {
    paper: page, "paper-sunk": sunk, ink,
    pencil: high ? ink : readable(mix(page, ink, 0.72), [sunk, wash], least),
    rule: high ? strong : mix(page, ink, 0.16), "rule-strong": strong,
    accent, "accent-ink": wordsOn(accent),
    mark: signs.mark, "mark-ink": readable(signs["mark-ink"], [page], least),
    error: readable(signs.error, [page, mix(page, signs.error, 0.12)], least), "error-wash": mix(page, signs.error, 0.12),
    good: readable(signs.good, [page], least),
    "code-keyword": keyword, "code-string": string, "code-number": number, "code-builtin": builtin,
  };
  return { "data-theme": dark ? "dark" : "light", "data-page": "own", ...Object.fromEntries(COLOURS.map((name) => [`--${name}`, all[name]])) };
}

// Colours from somewhere else, such as a link, are only taken if they are colours.
export const isColour = (text) => typeof text === "string" && toHex(text) === text;
