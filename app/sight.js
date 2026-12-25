// Looking closer at a drawing, and round it, and the squares its paper can have.
//
// A view is { x, y, scale }: the place in the middle of the canvas, and how many
// px one step takes. Up is more. Points on the canvas are in px from its
// middle, and down is more, as a mouse gives them.

import { contrast, toHex } from "./colours.js";

const NEAREST = 50;
const FURTHEST = 0.001;
const APART = 45;    // px from one line of the squares to the next, at least
const LETTER = 7;    // px, about how wide a figure is where the lines are numbered

// A view this many times nearer, where the place that was at one point of the
// canvas is now at another. With no second point, it stays where it was.
export function moved({ x, y, scale }, times, from = [0, 0], to = from) {
  const next = Math.min(NEAREST, Math.max(FURTHEST, scale * times));
  return { x: x + from[0] / scale - to[0] / next, y: y - from[1] / scale + to[1] / next, scale: next };
}

// The place that is at a point of the canvas.
export const placeAt = ({ x, y, scale }, [across, down]) => [x + across / scale, y - down / scale];

// How near a view is, in words. 100% is a step to a px.
export function nearness(scale) {
  const percent = scale * 100;
  return `${percent < 1 ? Number(percent.toPrecision(1)) : Math.round(percent)}%`;
}

// The numbers to rule a line at, from one to another, where each is this many
// px from the next: 1, 2 or 5 apart, or ten or a hundred times that, or a tenth.
export function rulings(from, to, px) {
  const [least, most] = [Math.min(from, to), Math.max(from, to)];
  let every = roundUp(APART / px);
  const longest = Math.max(...[least, most].map((n) => String(tidy(Math.round(n / every) * every)).length));
  every = roundUp(Math.max(APART, (longest + 1) * LETTER) / px);
  const lines = [];
  for (let n = Math.ceil(least / every); n * every <= most; n++) lines.push(tidy(n * every));
  return lines;
}

function roundUp(n) {
  const ten = 10 ** Math.floor(Math.log10(n));
  return tidy(ten * [1, 2, 5, 10].find((times) => ten * times >= n * (1 - 1e-9)));
}

// What to rule the squares and write their numbers in, so that they can be read
// on this colour of paper.
const INKS = ["#4a5672", "#e3e8f2", "#000000", "#ffffff"];
export function inkOn(paper) {
  const hex = toHex(paper) || "#ffffff";
  return INKS.find((ink) => contrast(ink, hex) >= 4.5);
}

// 0.1 + 0.2 is 0.3 to a reader.
const tidy = (n) => Number(n.toPrecision(12)) + 0;
