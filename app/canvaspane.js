// The canvas, in the panel: what Python's turtle draws, a step at a time at the
// turtle's pace, as it would in a window on a computer. The finished picture
// goes under the cell as well, where the notebook keeps it.
//
//   const canvas = canvasPane({ insert, more });
//   box.append(canvas.root);
//   canvas.take({ pieces, new: true }, cell);   // as Python sends them
//   canvas.finished(words);               // that is all of it, and what it shows
//
// An empty canvas offers an example. insert(code) puts it in the student's code,
// and gives what happened, for a screen reader; more() opens the Reference where
// there are others.
//
// Its paper is white in the dark theme too, as a chart's is: a line drawn in
// black is seen, and the colours are those the student will see elsewhere.
//
// The mouse's wheel scrolls the page over the canvas, as it does everywhere:
// with Ctrl it looks closer, as two fingers on a trackpad do. Dragging moves
// round the drawing. The view a reader has chosen is kept while they change
// and run the same cell, and let go for another's drawing.

import { facing, follower, newDrawing, partOf, scalesOf } from "./drawing.js";
import { highlightInto } from "./editor.js";
import { loadSettings, onSettings, updateSettings } from "./settings.js";
import { inkOn, moved, nearness, rulings } from "./sight.js";
import { el, icon } from "./ui.js";

const EXAMPLE = `import turtle

turtle.color("orangered")
for point in range(36):
    turtle.forward(200)
    turtle.left(170)`;
const AROUND = 24;   // px left clear round the drawing
const CLOSER = 1.25;  // how much one press of + does
const MOVE = 60;     // px, and one press of an arrow

export function canvasPane({ insert, more }) {
  const canvas = el("canvas", { role: "img" });
  const button = el("button", { type: "button", class: "canvas-button", onclick: () => (atEnd() ? again() : toEnd()) });
  const tool = (label, tip, act, ...inside) => el("button", { type: "button", class: "quiet", "aria-label": label, "data-tip": tip, onclick: act }, ...inside);
  const squares = tool("Squares", "Squares, to count the turtle's steps", () => updateSettings({ squares: !hasSquares }), icon("squares"));
  const near = tool("", "Show the whole drawing", () => look(null));
  const around = el("div", { class: "canvas-around", tabindex: "0", role: "group", "aria-label": "The drawing. The arrow keys move round it, and plus and minus zoom" }, canvas);
  const foot = el("div", { class: "canvas-foot" }, button,
    el("div", { class: "canvas-tools" }, squares,
      tool("Zoom out", "Zoom out", () => look(moved(seen, 1 / CLOSER)), icon("minus")), near,
      tool("Zoom in", "Zoom in", () => look(moved(seen, CLOSER)), icon("new"))));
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
  let source = null;     // the cell it is from
  let held = null;       // the view the reader has chosen, once they have (sight.js),
  let seen = null;       // and the one there is
  let view = null;       // the same in the screen's own dots, for the size and the drawing as they are; null to work it out again
  let hasSquares = null;
  let frame = 0;
  let last = 0;
  const waiting = new Set();   // pictures under cells that show once theirs has been drawn here

  const atEnd = () => !drawing || at === drawing.pieces.length;
  const inSight = () => root.isConnected && root.checkVisibility();

  // ------------------------------------------------------------ drawing

  // Where a place of the turtle's is, in the canvas's steps.
  let scales = [1, 1];
  const put = ([x, y]) => [x * scales[0], y * scales[1]];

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
      on.moveTo(...put(piece.from));
      on.lineTo(...put(piece.to));
      on.stroke();
    } else if (piece.do === "dot") {
      on.beginPath();
      on.arc(...put(piece.at), piece.size / 2, 0, 2 * Math.PI);
      on.fill();
    } else if (piece.do === "fill") {
      outline(on, piece.points.map(put));
      on.fill();
    } else if (piece.do === "stamp") {
      outline(on, piece.points.map(put));
      on.fillStyle = piece.fill;
      on.fill();
      on.stroke();
    } else if (piece.do === "write") {
      on.save();
      on.translate(...put(piece.at));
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
    if (piece.do === "world") { scales = scalesOf(now.world); view = null; return; }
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
    seen = held || drawing.view(wide - 2 * AROUND, high - 2 * AROUND, now.world);
    // A line one px wide is sharp with its middle in the middle of a dot.
    const middle = [canvas.width, canvas.height].map((dots) => Math.floor(dots / 2) + (px % 2) / 2);
    view = { ...seen, scale: seen.scale * px, middle };
    near.textContent = nearness(seen.scale);
    near.setAttribute("aria-label", `${near.textContent}. Show the whole drawing`);
    repaint(at);
    return true;
  }

  function show() {
    if (!view && !fit()) return;
    const { width, height } = canvas;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.fillStyle = now.paper;
    pen.fillRect(0, 0, width, height);
    const ruled = hasSquares && rule(width, height);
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
      pen.translate(...put(place.at));
      pen.rotate((facing(place.heading, scales) * Math.PI) / 180);
      outline(pen, place.shape);
      pen.fillStyle = place.fill;
      pen.strokeStyle = place.colour;
      pen.lineWidth = place.width;
      pen.fill();
      if (place.width) pen.stroke();
      pen.restore();
    }
    if (ruled) number(ruled, height);
  }

  // The squares, in the turtle's own numbers. Gives what number() puts over
  // the drawing: [the number, how far across, how far down] for each line.
  function rule(width, height) {
    const { x, y, middle, scale } = view;
    const px = window.devicePixelRatio || 1;
    const [across, up] = scales;
    const [left, bottom] = [(x - middle[0] / scale) / across, (y - middle[1] / scale) / up];
    const [right, top] = [(x + middle[0] / scale) / across, (y + middle[1] / scale) / up];
    const upright = rulings(left, right, (Math.abs(across) * scale) / px).map((n) => [n, Math.round(middle[0] + (n * across - x) * scale - px / 2), height]);
    const level = rulings(bottom, top, (Math.abs(up) * scale) / px).map((n) => [n, 0, Math.round(middle[1] - (n * up - y) * scale - px / 2)]);
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.fillStyle = inkOn(now.paper);
    const line = (n, ...where) => { pen.globalAlpha = n === 0 ? 0.32 : 0.1; pen.fillRect(...where); };
    for (const [n, at] of upright) line(n, at, 0, px, height);
    for (const [n, , at] of level) line(n, 0, at, width, px);
    pen.globalAlpha = 1;
    return { upright, level };
  }

  // The numbers go along the edges, with a little of the paper round each, so
  // that a drawing under them doesn't hide them.
  function number({ upright, level }, height) {
    const px = window.devicePixelRatio || 1;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.font = `${11 * px}px sans-serif`;
    pen.lineWidth = 4 * px;
    pen.lineJoin = "round";
    pen.strokeStyle = now.paper;
    pen.fillStyle = inkOn(now.paper);
    const say = (n, x, y) => { pen.strokeText(String(n), x, y); pen.fillText(String(n), x, y); };
    pen.textAlign = "center";
    for (const [n, x] of upright) if (x > 40 * px) say(n, x, height - 7 * px);
    pen.textAlign = "left";
    for (const [n, , y] of level) if (y > 16 * px && y < height - 24 * px) say(n, 6 * px, y + 4 * px);
  }

  // ------------------------------------------------------------ looking closer

  // From here, or from where all of it can be seen.
  let due = 0;
  function look(from) {
    held = from;
    seen = from || seen;
    due ||= requestAnimationFrame(() => { due = 0; view = null; if (drawing) show(); });
  }

  const fromMiddle = (e) => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    return [e.clientX - left - width / 2, e.clientY - top - height / 2];
  };
  canvas.addEventListener("wheel", (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const turned = e.deltaY * (e.deltaMode ? 16 : 1);
    look(moved(seen, Math.exp(-Math.max(-30, Math.min(30, turned)) / 100), fromMiddle(e)));
  }, { passive: false });

  // One finger, or the mouse, moves it. Two move it and zoom.
  const fingers = new Map();
  const middleOf = (points) => [0, 1].map((i) => points.reduce((sum, point) => sum + point[i], 0) / points.length);
  const apart = ([a, b]) => (b ? Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])) : 1);
  canvas.addEventListener("mousedown", (e) => e.preventDefault());   // the keyboard stays with the student's code
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button || fingers.size === 2) return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, fromMiddle(e));
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!fingers.has(e.pointerId)) return;
    const before = [...fingers.values()];
    fingers.set(e.pointerId, fromMiddle(e));
    const after = [...fingers.values()];
    look(moved(seen, apart(after) / apart(before), middleOf(before), middleOf(after)));
  });
  canvas.addEventListener("lostpointercapture", (e) => fingers.delete(e.pointerId));

  around.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const go = { ArrowLeft: [MOVE, 0], ArrowRight: [-MOVE, 0], ArrowUp: [0, MOVE], ArrowDown: [0, -MOVE] }[e.key];
    const times = { "+": CLOSER, "=": CLOSER, "-": 1 / CLOSER }[e.key];
    if (go) look(moved(seen, 1, [0, 0], go));
    else if (times) look(moved(seen, times));
    else if (e.key === "0") look(null);
    else return;
    e.preventDefault();
  });

  function showSquares({ squares: on }) {
    if (on === hasSquares) return;
    hasSquares = on;
    squares.setAttribute("aria-pressed", String(on));
    if (drawing && !frame && inSight()) show();
  }
  showSquares(loadSettings());
  const letGo = onSettings(showSquares);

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
    scales = [1, 1];
    at = 0;
    spent = 0;
    last = performance.now();
    if (view) fit();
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
    if (empty.isConnected) root.replaceChildren(around, foot);
  }

  new ResizeObserver(() => {
    if (!drawing) return;
    view = null;
    if (atEnd()) show();
  }).observe(around);

  return {
    root, inSight,
    // Pieces of a drawing. They are shown at once where nobody would see them
    // drawn, where the reader asks for less movement, and for a slider, which
    // is to be seen to answer.
    take({ pieces, new: isNew, widget }, cell) {
      if (isNew || !drawing) begin();
      if (cell !== source) held = null;
      source = cell;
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
      // Their code has changed, and what it draws now is somewhere else.
      if (held && !drawing.isIn(held, canvas.clientWidth, canvas.clientHeight)) look(null);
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
    dispose: letGo,
  };
}
