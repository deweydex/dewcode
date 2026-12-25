// Three examples to start from, each with a drawing of what it makes. They are
// under a notebook with nothing in it yet, and go once something is written.
// The + by My work has the rest.

import { el } from "./ui.js";
import { perform } from "./actions.js";

const DROP = "M256 76c-67 68-111 132-111 210 0 75 50 136 111 136s111-61 111-136c0-78-44-142-111-210Z";
const drop = (x, y, size) => `<path class="warm" transform="translate(${x} ${y}) scale(${size}) translate(-256 -250)" d="${DROP}"/>`;

// The drawings, by the example's file. "warm" and "cool" are the two colours of
// a drawing, "faint" its words and lines: style/dewcode.css gives each theme its own.
const DRAWINGS = {
  "chart-from-a-table.ipynb": [62, 100, 74, 46, 84].map((height, i) => `<rect class="${i === 1 ? "warm" : "cool"}" x="${57 + i * 44}" y="${122 - height}" width="30" height="${height}" rx="3"/>`).join(""),
  "a-small-game.ipynb": `${drop(98, 38, 0.07)}${drop(160, 74, 0.09)}${drop(226, 30, 0.06)}<path class="cool" d="M128 104h66l-9 20h-48z"/>`,
  "ask-a-table.ipynb": [0, 1, 2, 3, 4].map((row) => (
    `<rect class="faint" x="60" y="${20 + row * 22}" width="200" height="1.5"/>${
      [44, 30, 38].map((width, i) => `<rect class="${row === 2 ? "warm" : row ? "faint" : "strong"}" x="${66 + i * 70}" y="${28 + row * 22}" width="${width}" height="7" rx="3"/>`).join("")}`)).join(""),
};

// examples: what examples/index.json lists.
export function starters(examples) {
  const drawn = Object.keys(DRAWINGS).map((file) => examples.find((example) => example.file === file)).filter(Boolean);
  return el("section", { class: "starters", "aria-labelledby": "starters-title" },
    el("h2", { id: "starters-title" }, "Or start from an example"),
    el("ul", {}, ...drawn.map(({ file, title, description }) => {
      const drawing = el("span", { class: "starter-drawing", "aria-hidden": "true" });
      drawing.innerHTML = `<svg viewBox="0 0 320 145">${DRAWINGS[file]}</svg>`;
      return el("li", {}, el("a", { href: `#/start/${file}` }, drawing, el("span", { class: "starter-title" }, title)), el("span", { class: "starter-about" }, description));
    })),
    el("button", { type: "button", class: "link-button", onclick: () => perform("example") }, "See every example"));
}
