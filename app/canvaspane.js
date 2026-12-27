// The canvas, in the panel: what a cell shows, beside the code instead of under
// it. A turtle's drawing and a chart that changes are here as they are drawn,
// and a picture under a cell can be brought here to be looked at (easel.js).
// A cell can also have all it shows here, the text and tables with the rest,
// and then what is long scrolls.
//
//   const canvas = canvasPane({ insert, more, tell, hurry, goTo, changed });
//   box.append(canvas.root);
//   canvas.take(frame, cell);     // what has changed on the drawing, as Python sends it
//   canvas.pictured(words);       // the picture of it is made, and this is what it shows
//   canvas.ended();               // the code has finished, or was stopped
//   canvas.look(cell, n, picture) // the nth picture under a cell, { data, size, words }
//   canvas.frames(cell)           // those of its drawing, if they are all there, to step through:
//   canvas.stepTo(cell, frames, n) // the drawing as it was after n of them, or with no n all of it
//   canvas.outputOf(cell)         // where that cell's output goes, for one whose output is here
//   canvas.begin(cell);           // its code is about to run. Before that is emptied, or the
//                                 // browser puts the new text where the old was scrolled to
//   canvas.bring(cell);           // that cell's things are what is seen, or there is more of them
//   canvas.undraw(cell);          // what is drawn there is no longer that cell's
//   canvas.house(cell, root)      // that Web cell's page is here from now on, and
//   canvas.houses(cell)           // whether it is
//   canvas.leave(cell);           // the cell shows nothing now
//
// It has one cell's things at a time, the last that brought any: front() gives
// which, and shows(cell) whether they can be seen now, with the panel open.
// Another's output is kept as it was, for when it is brought back.
//
// An empty canvas offers an example. insert(code) puts it in the student's code,
// and gives what happened, for a screen reader; more() opens the Reference where
// there are others. tell and hurry are the easel's. goTo(cell) takes the reader
// to the cell what is here is from, or is null where there is only one.
// changed() hears that one of these, or drawn(), which is what the easel has, may
// have a new answer.

import { easelView } from "./easel.js";
import { highlightInto } from "./editor.js";
import { el, moveInto } from "./ui.js";

const EXAMPLE = `import turtle

turtle.speed(10)
turtle.color("orangered")
for point in range(36):
    turtle.forward(200)
    turtle.left(170)`;
const NEAR = 8;       // px from the end that still counts as being at the end
const SOON = 400;     // ms from the first of it: what is all there by then is read from its beginning

export function canvasPane({ insert, more, tell, hurry, goTo = null, changed }) {
  const easel = easelView({ tell, hurry });
  const from = el("button", { type: "button", class: "link-button canvas-from", "data-tip": "Go to the cell this is from", onclick: () => goTo(front) });
  const foot = el("div", { class: "canvas-foot" }, easel.button, from, easel.says, easel.tools);
  const code = el("code", {});
  highlightInto(code, EXAMPLE, "python");
  const said = el("p", { class: "visually-hidden", "aria-live": "polite" });
  const empty = el("div", { class: "canvas-empty" },
    el("h2", { class: "pane-title" }, "What could a turtle draw?"),
    el("p", {}, "A turtle walks where your code tells it to, and its pen leaves a line behind. Would you like to try this one?"),
    el("pre", { class: "ref-code", tabindex: "0" }, code),
    el("div", { class: "canvas-try" },
      el("button", { type: "button", onclick: () => { said.textContent = insert(EXAMPLE); } }, "Insert"),
      el("span", {}, "Then press Run, and change a number.")),
    el("p", {}, el("button", { type: "button", class: "link-button", onclick: more }, "More to draw, in the Reference")),
    said);
  const root = el("div", { class: "canvas-pane" }, empty);

  let front = null;   // the cell that what is here is from
  let drawn = null;   // what is on the easel: { cell, n }, the nth picture under that cell, or null for what its code draws
  let following = 0;  // the next picture of the screen, if its end is to be in sight by then
  let guest = null;   // what shares its place for a while (app/stepping.js), before the drawing
  const outputs = new WeakMap();   // a cell whose output is here -> { box, at, atEnd, began }
  const pages = new Map();         // a Web cell whose page is here -> it. All of them stay, hidden but for one, as a page taken out begins again

  // What is seen: the front cell's drawing, if the easel has it, and its output
  // if that is here. What stays isn't touched, or it would lose the keyboard.
  function arrange() {
    const page = pages.get(front);
    const drawing = !page && !!front && drawn?.cell === front;
    const place = front && outputs.get(front);
    const box = place?.box;
    // The picture of a drawing is for when the drawing itself has gone.
    const written = !!box && [...box.children].some((shown) => !(drawing && shown.matches(".of-drawing")));
    const parts = page ? [] : drawing || written ? [...(drawing ? [easel.around] : []), ...(written && !guest ? [box] : []), foot] : [empty];
    if (guest) parts.unshift(guest);
    const back = parts.includes(box) && box.parentNode !== root;
    const housed = [...pages.values()];
    for (const part of [...root.children]) if (!parts.includes(part) && !housed.includes(part)) part.remove();
    for (const one of housed) one.classList.toggle("behind", one !== page);
    parts.forEach((part, i) => { if (root.children[i] !== part) root.insertBefore(part, root.children[i] || null); });
    if (back) box.scrollTop = place.at;   // as it was left
    root.classList.toggle("drawn", drawing);
    from.hidden = !goTo || !front?.count;   // nor has a line of the shell a number
    from.replaceChildren(el("span", { class: "canvas-from-words" }, "From cell "), `[${front?.count}]`);
    changed();
  }

  // The panel can be shut, or show another of its parts.
  new ResizeObserver(() => changed()).observe(root);

  function newOutput() {
    const place = { box: el("div", { class: "output canvas-output", tabindex: "0", role: "group", "aria-label": "What the cell shows", "aria-live": "polite" }), at: 0, atEnd: true, began: 0 };
    // This is told late, when there may be more text already. So only going up
    // is leaving the end.
    place.box.addEventListener("scroll", () => {
      const { scrollTop, clientHeight, scrollHeight } = place.box;
      if (scrollTop < place.at) place.atEnd = false;
      else if (scrollTop + clientHeight >= scrollHeight - NEAR) place.atEnd = true;
      place.at = scrollTop;
    });
    return place;
  }

  return {
    root, arrange,
    lodge(other) { guest = other; arrange(); },
    inSight: () => easel.inSight(),
    front: () => front,
    shows: (cell) => front === cell && root.isConnected && root.checkVisibility(),
    drawn: () => drawn,
    take(frame, cell) {
      const same = drawn?.cell === cell && drawn.n === null;
      if (frame.new || !drawn) {
        drawn = { cell, n: null };
        front = cell;
        arrange();
      }
      easel.take(frame, same);
    },
    pictured: easel.pictured,
    ended() {
      easel.ended();
      arrange();
    },
    look(cell, n, picture) {
      const same = drawn?.cell === cell && drawn.n === n;
      drawn = { cell, n };
      front = cell;
      arrange();
      easel.look(picture, same);
    },
    frames: (cell) => (drawn?.cell === cell && drawn.n === null ? easel.whole() : null),
    stepTo(cell, frames, n) {
      if (front !== cell || drawn?.cell !== cell || drawn.n !== null) {
        drawn = { cell, n: null };
        front = cell;
        arrange();
      }
      easel.stepTo(frames, n);
    },
    outputOf(cell) {
      if (!outputs.has(cell)) outputs.set(cell, newOutput());
      return outputs.get(cell).box;
    },
    begin(cell) {
      const place = outputs.get(cell);
      if (!place) return;
      Object.assign(place, { at: 0, atEnd: true, began: 0 });
      place.box.scrollTop = 0;
    },
    // running: more is still to come. The end is then kept in sight, as in a
    // terminal, unless the reader has gone back to read. This is asked for each
    // line of print(), so it does no more than there is need for.
    bring(cell, running = false) {
      const place = outputs.get(cell);
      if (front !== cell || !place?.box.isConnected) {
        front = cell;
        arrange();
      }
      if (place) place.began ||= performance.now();
      if (place && running && performance.now() - place.began > SOON) following ||= requestAnimationFrame(() => {
        following = 0;
        if (place.atEnd) place.box.scrollTop = place.box.scrollHeight;
      });
    },
    undraw(cell) {
      if (drawn?.cell === cell) drawn = null;
    },
    leave(cell) {
      if (drawn?.cell === cell) drawn = null;
      if (pages.get(cell)?.parentNode === root) pages.get(cell).remove();
      pages.delete(cell);
      if (front === cell) front = drawn?.cell ?? [...pages.keys()].at(-1) ?? null;
      arrange();
    },
    house(cell, page) {
      if (pages.get(cell) === page && page.parentNode === root) return;
      pages.set(cell, page);
      moveInto(root, page);
      front ??= cell;
      arrange();
    },
    houses: (cell) => pages.has(cell),
    dispose: () => easel.dispose(),
  };
}
