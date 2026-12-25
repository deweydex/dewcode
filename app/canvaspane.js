// The canvas, in the panel: what Python's turtle draws, a step at a time at the
// turtle's pace, as it would in a window on a computer. The finished picture
// goes under the cell as well, where the notebook keeps it.
//
//   const canvas = canvasPane({ insert, more });
//   box.append(canvas.root);
//   canvas.take({ pieces, new: true });   // as Python sends them
//   canvas.finished(words);               // that is all of it, and what it shows
//
// An empty canvas offers an example. insert(code) puts it in the student's code,
// and gives what happened, for a screen reader; more() opens the Reference where
// there are others.
//
// Its paper is white in the dark theme too, as a chart's is: a line drawn in
// black is seen, and the colours are those the student will see elsewhere.

import { follower, newDrawing, partOf } from "./drawing.js";
import { highlightInto } from "./editor.js";
import { el, icon } from "./ui.js";

const EXAMPLE = `import turtle

turtle.color("orangered")
for point in range(36):
    turtle.forward(200)
    turtle.left(170)`;
const AROUND = 24;   // px left clear round the drawing
const FOOT = 52;     // and for the button under it

export function canvasPane({ insert, more }) {
  const canvas = el("canvas", { role: "img" });
  const button = el("button", { type: "button", class: "canvas-button", onclick: () => (atEnd() ? again() : toEnd()) });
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
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  const pen = canvas.getContext("2d");
  const done = document.createElement("canvas").getContext("2d");   // the steps already taken, so that each frame draws only what is new

  let drawing = null;
  let now = null;        // the drawing as far as it has been followed
  let at = 0;            // the step being taken,
  let spent = 0;         // and how much of its time has gone
  let whole = false;     // Python has sent all of it
  let view = null;       // { x, y, scale }, for the size and the drawing as they are; null to work it out again
  let frame = 0;
  let last = 0;
  const waiting = new Set();   // pictures under cells that show once theirs has been drawn here

  const atEnd = () => !drawing || at === drawing.pieces.length;
  const inSight = () => root.isConnected && root.checkVisibility();

  // ------------------------------------------------------------ drawing

  function outline(on, points) {
    on.beginPath();
    for (const [x, y] of points) on.lineTo(x, y);
    on.closePath();
  }

  function paint(on, piece) {
    on.fillStyle = on.strokeStyle = piece.colour;
    on.lineWidth = piece.width;
    if (piece.do === "line") {
      on.beginPath();
      on.moveTo(...piece.from);
      on.lineTo(...piece.to);
      on.stroke();
    } else if (piece.do === "dot") {
      on.beginPath();
      on.arc(...piece.at, piece.size / 2, 0, 2 * Math.PI);
      on.fill();
    } else if (piece.do === "fill") {
      outline(on, piece.points);
      on.fill();
    } else if (piece.do === "stamp") {
      outline(on, piece.points);
      on.fillStyle = piece.fill;
      on.fill();
      on.stroke();
    } else if (piece.do === "write") {
      on.save();
      on.translate(...piece.at);
      on.scale(1, -1);   // letters the right way up
      on.font = `${piece.italic ? "italic " : ""}${piece.bold ? "bold " : ""}${piece.size}px "${piece.font}", sans-serif`;
      on.textAlign = piece.align;
      on.fillText(piece.words, 0, 0);
      on.restore();
    }
  }

  // Step n, taken in full.
  function take(n) {
    const piece = drawing.pieces[n];
    now.take(piece, n);
    if (piece.do === "clear") { repaint(n); return; }
    paint(done, piece);
    // A filled shape goes under the lines drawn round it.
    if (piece.do === "fill") for (let i = piece.under; i < n; i++) if (now.canBeSeen(drawing.pieces[i], i)) paint(done, drawing.pieces[i]);
  }

  // Everything before step n that can still be seen, from nothing.
  function repaint(n) {
    if (!view) return;
    lookFrom(done);
    for (let i = 0; i < n; i++) {
      const piece = drawing.pieces[i];
      if (!now.canBeSeen(piece, i)) continue;
      paint(done, piece);
      if (piece.do === "fill") for (let j = piece.under; j < i; j++) if (now.canBeSeen(drawing.pieces[j], j)) paint(done, drawing.pieces[j]);
    }
  }

  // An empty canvas, whose places are the turtle's.
  function lookFrom(on) {
    const { width, height } = canvas;
    if (on.canvas.width !== width) on.canvas.width = width;
    if (on.canvas.height !== height) on.canvas.height = height;
    on.setTransform(1, 0, 0, 1, 0, 0);
    on.clearRect(0, 0, width, height);
    const { x, y, middle, scale } = view;
    on.setTransform(scale, 0, 0, -scale, middle[0] - x * scale, middle[1] + y * scale);
    on.lineCap = on.lineJoin = "round";
  }

  // Works out the view afresh. False while there is no room to draw in.
  function fit() {
    const { clientWidth: wide, clientHeight: high } = canvas;
    if (!wide || !high) return false;
    const px = window.devicePixelRatio || 1;
    canvas.width = Math.round(wide * px);
    canvas.height = Math.round(high * px);
    const { x, y, scale } = drawing.view(wide - 2 * AROUND, high - 2 * AROUND - FOOT);
    view = { x, y, scale: scale * px, middle: [(wide / 2) * px, ((high - FOOT) / 2) * px] };
    repaint(at);
    return true;
  }

  function show() {
    if (!view && !fit()) return;
    const { width, height } = canvas;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.fillStyle = now.paper;
    pen.fillRect(0, 0, width, height);
    pen.drawImage(done.canvas, 0, 0);
    const { x, y, middle, scale } = view;
    pen.setTransform(scale, 0, 0, -scale, middle[0] - x * scale, middle[1] + y * scale);
    pen.lineCap = pen.lineJoin = "round";
    const piece = !atEnd() && spent > 0 && partOf(drawing.pieces[at], spent / drawing.pieces[at].ms);
    if (piece) paint(pen, piece);
    for (const [who, turtle] of now.turtles) {
      if (!turtle.shown || !turtle.shape.length) continue;
      const place = piece?.who === who && piece.to ? (piece.do === "turn" ? { ...turtle, heading: piece.to } : { ...turtle, at: piece.to }) : turtle;
      pen.save();
      pen.translate(...place.at);
      pen.rotate((place.heading * Math.PI) / 180);
      outline(pen, place.shape);
      pen.fillStyle = place.fill;
      pen.strokeStyle = place.colour;
      pen.lineWidth = place.width;
      pen.fill();
      if (place.width) pen.stroke();
      pen.restore();
    }
  }

  // ------------------------------------------------------------ playing

  function go(ms) {
    while (!atEnd()) {
      const left = (drawing.pieces[at].ms || 0) - spent;
      if (left > ms) { spent += ms; return; }
      ms -= left;
      spent = 0;
      take(at++);
    }
  }

  function tick(time) {
    frame = 0;
    if (!inSight()) { toEnd(); return; }   // put away while it was drawing
    if (!view) fit();
    go(Math.min(100, time - last) * drawing.pace());
    last = time;
    show();
    if (atEnd()) rest(); else play();
  }

  function play() {
    if (frame) return;
    button.replaceChildren("Skip to the end");
    frame = requestAnimationFrame(tick);
  }

  function toEnd() {
    go(Infinity);
    show();
    rest();
  }

  // Every step there is has been taken.
  function rest() {
    if (!whole) return;
    button.replaceChildren(icon("restart"), "Draw again");
    button.hidden = !drawing.moves();
    release();
  }

  function release() {
    for (const picture of waiting) picture.classList.remove("being-drawn");
    waiting.clear();
  }

  function fromStart() {
    now = follower();
    at = 0;
    spent = 0;
    last = performance.now();
    if (view) lookFrom(done);
  }

  function again() {
    fromStart();
    play();
  }

  function begin() {
    cancelAnimationFrame(frame);
    frame = 0;
    whole = false;
    release();   // the last drawing's picture waits for nothing now
    drawing = newDrawing();
    view = null;
    fromStart();
    button.hidden = true;
    canvas.setAttribute("aria-label", "The turtle is drawing");
    if (empty.isConnected) root.replaceChildren(canvas, button);
  }

  new ResizeObserver(() => {
    if (!drawing) return;
    view = null;
    if (atEnd()) show();
  }).observe(root);

  return {
    root, inSight,
    // Pieces of a drawing. They are shown at once where nobody would see them
    // drawn, where the reader asks for less movement, and for a slider, which
    // is to be seen to answer.
    take({ pieces, new: isNew, widget }) {
      if (isNew || !drawing) begin();
      if (atEnd()) last = performance.now();
      drawing.add(pieces);
      view = null;
      if (widget != null || still.matches || !inSight()) toEnd();
      else {
        button.hidden = !drawing.moves();
        play();
      }
    },
    // All of it has come. words: what it shows, for a screen reader.
    finished(words) {
      whole = true;
      canvas.setAttribute("aria-label", words);
      if (atEnd()) rest();
    },
    // Stop was pressed: the turtle stops where the code had got to.
    skip() { if (drawing) toEnd(); },
    // The picture under the cell is seen once the turtle has drawn it here,
    // and not before.
    hold(picture) {
      if (!picture || atEnd()) return;
      picture.classList.add("being-drawn");
      waiting.add(picture);
    },
  };
}
