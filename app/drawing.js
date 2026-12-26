// A drawing, as Python sends it (python/dewcode_window.py), a frame at a time:
// what has changed since the last one. The items on it, the lowest first, and
// what follows from them: how much room they need, and where to look from.
//
// Places are in px, or in what a window of Python's would call px: 0, 0 is the
// middle, across goes right and down goes down. A view (sight.js) has up as
// more, as the turtle does.

const TALL = 1.15;    // how high a line of writing is, and
const LARGER = 3;     // how many times its size a picture is shown, at most
const BELOW = 0.22;   // how much of that is under the letters, for a letter of 1 (as in python/dewcode_window.py)
export const LEFT_OF = { sw: 0, s: 0.5, se: 1 };   // how much of some writing is left of its place

// How far down from a piece of writing's place its nth line stands.
export const standsAt = ({ lines, font }, n) => -font.size * (BELOW + TALL * (lines.length - 1 - n));

// How far an item goes: [left, top, right, bottom]. Null for one that can't be seen.
export function boxOf(item) {
  const { kind, at } = item;
  if (kind === "text") {
    const left = at[0] - item.wide * LEFT_OF[item.anchor];
    return [left, at[1] - item.lines.length * TALL * item.font.size, left + item.wide, at[1]];
  }
  if (kind === "image") {
    if (!item.image) return null;
    const [wide, high] = item.image.size;
    return [at[0] - wide / 2, at[1] - high / 2, at[0] + wide / 2, at[1] + high / 2];
  }
  if (!item.fill && !item.outline) return null;
  const round = kind === "line" || item.outline ? item.width / 2 : 0;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < at.length; i += 2) {
    box[0] = Math.min(box[0], at[i] - round);
    box[1] = Math.min(box[1], at[i + 1] - round);
    box[2] = Math.max(box[2], at[i] + round);
    box[3] = Math.max(box[3], at[i + 1] + round);
  }
  return box;
}

export function newDrawing() {
  let items = new Map();
  let far = null;   // how far anything has gone since it began: what is rubbed out leaves its room
  const drawing = {
    // What Python says of the canvas itself:
    paper: "white",
    picture: false,   // whether it is one picture, a chart, that fills the room there is
    size: null,       // [wide, high], where setup() has asked for one
    world: null,      // [left, top, right, bottom], where setworldcoordinates() has
    steps: [1, 1],    // how many px one of the turtle's steps is, across and up
    hears: null,      // { keys, buttons } the code is to be told of: no keys, some, or "any"
    listens: 0,       // how often it has asked for the keyboard
    waits: false,     // whether it now does nothing but wait for them
    get items() { return items; },
    take({ items: changed = [], gone = [], ...about }) {
      for (const n of gone) items.delete(n);
      for (const [n, to, item] of changed) {
        if (to) items.delete(n);
        if (to < 0) items = new Map([[n, item], ...items]); else items.set(n, item);
        const box = boxOf(item);
        if (box) far = far ? far.map((side, i) => (i < 2 ? Math.min : Math.max)(side, box[i])) : box;
      }
      for (const name of ["paper", "size", "world", "steps", "hears", "listens", "waits", "picture"]) if (name in about) drawing[name] = about[name];
    },
    // Where to look from, in a room of this many px: the place in the middle,
    // and how many px a step takes. A step is one px, as in a window of
    // Python's, so that twice as far looks twice as far, and 0, 0 is in the
    // middle. The view moves only as far from there as a drawing needs, and
    // no further off than it needs: it changes while the turtle draws.
    //
    // Where a drawing is to fill the room instead: least, how many steps across
    // and up are always in sight, so that the view keeps still while a drawing
    // grows in them, and largest, the most px a step may take.
    view(width, height, { largest = 1, least } = {}) {
      const [wide, high] = drawing.size || [];
      const about = least && [-least / 2, -least / 2, least / 2, least / 2];
      const all = far && about ? about.map((side, i) => (i < 2 ? Math.min : Math.max)(side, far[i])) : far || about || [0, 0, 0, 0];
      const [left, top, right, bottom] = drawing.world || (wide ? [-wide / 2, -high / 2, wide / 2, high / 2] : all);
      const scale = Math.min(drawing.picture ? LARGER : largest, width / (right - left), height / (bottom - top));
      if (drawing.world || wide) return { x: (left + right) / 2, y: 0 - (top + bottom) / 2, scale };
      const near = (from, to, room) => Math.max(to - room, Math.min(from + room, 0));
      return { x: near(left, right, width / 2 / scale), y: 0 - near(top, bottom, height / 2 / scale), scale };
    },
    // Whether anything there is in a room of this many px, looked at from there.
    isIn({ x, y, scale }, width, height) {
      const boxes = [...items.values()].map(boxOf).filter(Boolean);
      return !boxes.length || boxes.some(([left, top, right, bottom]) =>
        right >= x - width / 2 / scale && left <= x + width / 2 / scale && bottom >= -y - height / 2 / scale && top <= -y + height / 2 / scale);
    },
  };
  return drawing;
}

// When to show each of these frames again, in ms from the first. A wait for the
// reader, or a long one of the code's, isn't sat through twice.
export function timesOf(frames, longest = 2000) {
  let when = 0;
  return frames.map(({ at }, i) => (when += i ? Math.min(longest, at - frames[i - 1].at) : 0));
}
