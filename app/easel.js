// The easel, where a drawing stands to be looked at: what Python's turtle draws,
// or a chart that changes, as it is drawn, or a picture the reader wants larger.
// The code waits for a drawing, as for a window on a computer, so what it prints
// and asks comes in step. The canvas (canvaspane.js) has it, with what else a
// cell shows.
//
//   const easel = easelView({ tell, hurry, squares, fill });
//   root.append(easel.around, …easel.button, easel.says, easel.tools…);
//   easel.take(frame, same);    // what has changed on it, as Python sends it (drawing.js)
//   easel.pictured(words);      // the picture is made, and this is what it shows
//   easel.ended();              // the code has finished, or was stopped
//   easel.look(picture, same);  // a picture, { data, size, words }
//   easel.whole()               // all the frames of what the code drew, or null if they aren't there
//   easel.stepTo(frames, n);    // the drawing as it was after n of them, for a reader who steps
//                               // through the code (stepping.js). With no n, all of it as it was
//   easel.inSight()             // whether what the code draws can be seen there now
//
// fill: the drawing is part of the page, and this is how it fills the room
// (drawing.js's view). Without it a step is one px, as on a computer.
//
// same: whether this is from where the last was, so that the reader still looks
// from the place they chose.
//
// tell([what, x, y, which]) tells the code of a key or a click that it has
// asked to hear of (engine.js). Those are the code's, and everything else is
// the reader's, for looking round the drawing. hurry(on) has the turtle walk
// without waiting, for a reader who skips ahead and where nobody would see it,
// and gives whether it can.
//
// Its paper is white in the dark theme too, as a chart's is: a line drawn in
// black is seen, and the colours are those the student will see elsewhere. As
// part of the page it has the page's own paper instead, and black is the page's
// ink, until the code chooses a colour for its paper.
//
// The mouse's wheel scrolls the page over the canvas, as it does everywhere:
// with Ctrl it looks closer, as two fingers on a trackpad do. Dragging moves
// round the drawing. The view a reader has chosen is kept while they change
// and run the same cell, and let go for another's drawing.

import { boxOf, LEFT_OF, newDrawing, standsAt, timesOf } from "./drawing.js";
import { isStill, loadSettings, onDark, onSettings, updateSettings } from "./settings.js";
import { inkOn, moved, nearness, placeAt, rulings } from "./sight.js";
import { el, icon } from "./ui.js";

const AROUND = 24;   // px left clear round a drawing, and
const BESIDE = 6;    // round a picture, which has some of its own, or a drawing that is to fill the room
const CLOSER = 1.25;  // how much one press of + does
const MOVE = 60;     // px, and one press of an arrow
const MOST = 20_000;   // frames kept, to play a drawing again, and
const HEAVIEST = 50e6; // letters in the pictures among them
const READY = 40;     // pictures kept ready to paint
const STILL = 5;     // turns of painting an item has kept still for before it is ink
const BRIEF = 500;   // ms: a drawing over sooner has nothing to skip, or to see again
const SELDOM = 400;  // ms from one picture to the next, for a reader who asks for less movement
const LOOK_ROUND = "The arrow keys move round it, and plus and minus zoom";

export function easelView({ tell, hurry, squares: canHaveSquares = true, fill }) {
  const canvas = el("canvas", { role: "img" });
  const button = el("button", { type: "button", class: "canvas-button", onclick: () => (replay ? toEnd() : running ? skip() : again()) });
  const says = el("span", { class: "canvas-says", role: "status" });
  const tool = (label, tip, act, ...inside) => el("button", { type: "button", class: "quiet", "aria-label": label, "data-tip": tip, onclick: act }, ...inside);
  const squares = tool("Squares", "Squares, to count the turtle's steps", () => updateSettings({ squares: !hasSquares }), icon("squares"));
  const near = tool("", "Show the whole drawing", () => look(null));
  const around = el("div", { class: "canvas-around", tabindex: "0", role: "group", "aria-label": `The drawing. ${LOOK_ROUND}` }, canvas);
  const tools = el("div", { class: "canvas-tools" }, squares,
    tool("Zoom out", "Zoom out", () => look(moved(seen, 1 / CLOSER)), icon("minus")), near,
    tool("Zoom in", "Zoom in", () => look(moved(seen, CLOSER)), icon("new")));

  const pen = canvas.getContext("2d");
  let still = isStill();
  const ink = document.createElement("canvas").getContext("2d");   // the items that keep still, so that each picture paints only what moves

  let drawing = null;
  let frames = [];       // all of it, to play again; none once there are too many
  let whole = true;      // whether they are all there
  let weight = 0;        // of the pictures among them
  let looking = false;   // it is a picture the reader asked for, and not the code's
  let ms = 0;            // how long it has taken to draw
  let running = false;   // the code is running that draws it
  let skipped = false;   // and is not to wait for the turtle, since the reader has skipped ahead
  let waiting = false;   // it does wait for it, so there is something to skip
  let replay = null;     // { times, next, from } while it is played again
  let stepped = null;    // { frames, n, before } while it is as it was at a step. before: the view the reader had
  let words = "";        // what it shows, for a screen reader
  let held = null;       // the view the reader has chosen, once they have (sight.js),
  let seen = null;       // and the one there is
  let view = null;       // the same in the screen's own dots,
  let fitted = false;    // and whether it is right for the size and the drawing as they are
  let hasSquares = null;
  let turn = 0;          // how many pictures have been painted,
  let since = new WeakMap();   // the one an item was new in,
  let inked = [];        // and those that are ink now, the lowest first
  let due = 0;           // the next picture, once it is asked for
  let painted = 0;       // when the last was
  let pageInk = null;    // the page's colour for words, where its paper is the drawing's

  const inSight = () => around.isConnected && around.checkVisibility();

  // ------------------------------------------------------------ painting

  const pictures = new Map();   // an image's data -> the image, the oldest first
  let latest = null;            // of a chart's, the last to be ready
  function pictureOf({ data }) {
    if (!pictures.has(data)) {
      const picture = new Image();
      picture.onload = () => { latest = picture; inked = []; paintSoon(); };
      picture.src = data;
      pictures.set(data, picture);
      if (drawing.picture && pictures.size > READY) pictures.delete(pictures.keys().next().value);
    }
    const picture = pictures.get(data);
    if (picture.complete && picture.naturalWidth) return picture;
    return drawing.picture ? latest : null;   // a chart stays as it was until the next is ready, and doesn't blink
  }

  const isPage = () => fill && drawing.paper === "white";
  const inkFor = (colour) => (pageInk && /^(black|#000000)$/i.test(colour) ? pageInk : colour);

  function paint(on, item) {
    const { kind, at, fill, outline, width } = item;
    const box = boxOf(item);
    if (!box) return;
    if (kind === "image") {
      const picture = pictureOf(item.image);
      on.imageSmoothingQuality = "high";
      if (picture) on.drawImage(picture, box[0], box[1], box[2] - box[0], box[3] - box[1]);
      return;
    }
    on.fillStyle = inkFor(fill);
    if (kind === "text") {
      const { font, lines, anchor } = item;
      const one = lines.length === 1;
      on.font = `${font.italic ? "italic " : ""}${font.bold ? "bold " : ""}${font.size}px "${font.name}", sans-serif`;
      on.textAlign = one ? { sw: "left", s: "center", se: "right" }[anchor] : "left";
      lines.forEach((line, n) => on.fillText(line, one ? at[0] : at[0] - item.wide * LEFT_OF[anchor], at[1] + standsAt(item, n)));
      return;
    }
    on.beginPath();
    if (kind === "line" && at.every((place, i) => place === at[i % 2])) {   // a dot: a line that goes nowhere, with round ends
      on.arc(at[0], at[1], width / 2, 0, 2 * Math.PI);
      on.fill();
      return;
    }
    for (let i = 0; i < at.length; i += 2) on.lineTo(at[i], at[i + 1]);
    on.lineWidth = width;
    if (kind === "line") {
      on.strokeStyle = inkFor(fill);
      on.stroke();
      return;
    }
    on.closePath();
    if (fill) on.fill("evenodd");
    if (outline && width) { on.strokeStyle = inkFor(outline); on.stroke(); }
  }

  // The canvas as it is looked at, for what is painted on it next.
  function lookFrom(on) {
    const { x, y, middle, scale } = view;
    on.setTransform(scale, 0, 0, scale, middle[0] - x * scale, middle[1] + y * scale);
    on.lineCap = on.lineJoin = "round";
  }

  // Works out the view afresh. False while there is no room to draw in.
  function fit() {
    const { clientWidth: wide, clientHeight: high } = canvas;
    if (!wide || !high) return false;
    const px = window.devicePixelRatio || 1;
    const dots = [Math.round(wide * px), Math.round(high * px)];
    const clear = 2 * (drawing.picture || fill ? BESIDE : AROUND);
    seen = held || drawing.view(wide - clear, high - clear, fill);
    // A line one px wide is sharp with its middle in the middle of a dot.
    const middle = dots.map((n) => Math.floor(n / 2) + (px % 2) / 2);
    const now = { ...seen, scale: seen.scale * px, middle };
    const same = canvas.width === dots[0] && canvas.height === dots[1] && view && ["x", "y", "scale"].every((name) => view[name] === now[name]);
    view = now;
    fitted = true;
    near.textContent = drawing.picture && !held ? "Fit" : nearness(seen.scale);
    near.setAttribute("aria-label", `${near.textContent}. Show the whole ${drawing.picture ? "picture" : "drawing"}`);
    if (same) return true;
    [canvas.width, canvas.height] = [ink.canvas.width, ink.canvas.height] = dots;
    inked = [];
    return true;
  }

  // Puts on the ink what has come to rest, and gives what hasn't, all of it
  // above the ink. turtle.py keeps what moves on top, so that is little.
  function settle() {
    const all = [...drawing.items.values()];
    if (!inked.length || inked.some((item, i) => item !== all[i])) {
      ink.setTransform(1, 0, 0, 1, 0, 0);
      ink.clearRect(0, 0, canvas.width, canvas.height);
      inked = [];
    }
    lookFrom(ink);
    let n = inked.length;
    for (; n < all.length && turn - since.get(all[n]) > STILL; n++) { paint(ink, all[n]); inked.push(all[n]); }
    return all.slice(n);
  }

  function show() {
    cancelAnimationFrame(due);
    due = 0;
    if (!fitted && !fit()) return;
    turn++;
    painted = performance.now();
    const { width, height } = canvas;
    const now = isPage() ? getComputedStyle(canvas).color : null;
    if (now !== pageInk) { pageInk = now; inked = []; }
    const moving = settle();
    pen.setTransform(1, 0, 0, 1, 0, 0);
    if (isPage()) pen.clearRect(0, 0, width, height);
    else { pen.fillStyle = drawing.paper; pen.fillRect(0, 0, width, height); }
    const ruled = hasSquares && !drawing.picture && rule(width, height);
    pen.drawImage(ink.canvas, 0, 0);
    lookFrom(pen);
    for (const item of moving) paint(pen, item);
    if (ruled) number(ruled, height);
  }

  // Once for all that comes before the screen is next drawn.
  function paintSoon() {
    due ||= requestAnimationFrame(() => {
      due = 0;
      if (!drawing || !inSight()) return;
      if (replay) play();
      else if (still && running && !drawing.waits && performance.now() - painted < SELDOM) { paintSoon(); return; }
      show();
      if (replay) paintSoon();
    });
  }

  // The squares, in the turtle's own numbers. Gives what number() puts over
  // the drawing: [the number, how far across, how far down] for each line.
  function rule(width, height) {
    const { x, y, middle, scale } = view;
    const px = window.devicePixelRatio || 1;
    const [across, up] = drawing.steps;
    const [left, bottom] = [(x - middle[0] / scale) / across, (y - middle[1] / scale) / up];
    const [right, top] = [(x + middle[0] / scale) / across, (y + middle[1] / scale) / up];
    const upright = rulings(left, right, (Math.abs(across) * scale) / px).map((n) => [n, Math.round(middle[0] + (n * across - x) * scale - px / 2), height]);
    const level = rulings(bottom, top, (Math.abs(up) * scale) / px).map((n) => [n, 0, Math.round(middle[1] - (n * up - y) * scale - px / 2)]);
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.fillStyle = inkOn(drawing.paper);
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
    pen.strokeStyle = drawing.paper;
    pen.fillStyle = inkOn(drawing.paper);
    const say = (n, x, y) => { pen.strokeText(String(n), x, y); pen.fillText(String(n), x, y); };
    pen.textAlign = "center";
    for (const [n, x] of upright) if (x > 40 * px) say(n, x, height - 7 * px);
    pen.textAlign = "left";
    for (const [n, , y] of level) if (y > 16 * px && y < height - 24 * px) say(n, 6 * px, y + 4 * px);
  }

  // ------------------------------------------------------------ looking closer

  // From here, or from where all of it can be seen.
  function look(from) {
    held = from;
    seen = from || seen;
    fitted = false;
    paintSoon();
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

  // ------------------------------------------------------------ what the code hears

  // The keys and clicks it has asked for, while it runs: { keys, buttons }.
  const hears = () => (running && !replay && drawing?.hears) || { keys: [], buttons: [] };
  const wantsKeys = () => hears().keys.length > 0;
  let borrowed = null;   // { from, asked } once the canvas has taken the keyboard for the code: where it was, and at which asking

  function sayWhatItHears() {
    const [keys, clicks] = [wantsKeys(), hears().buttons.length > 0];
    const has = document.activeElement === around;
    const text = keys && !has ? "Click the drawing to use the keys"
      : keys || clicks ? `Listening for ${[keys && "keys", clicks && "clicks"].filter(Boolean).join(" and ")}` : "";
    if (says.textContent !== text) says.textContent = text;
    canvas.classList.toggle("hears-clicks", clicks);
    around.setAttribute("aria-label", `The drawing. ${keys ? "Your code hears the keys it has asked for. Tab leaves the drawing" : LOOK_ROUND}`);
  }

  // listen() asks for the keyboard, as it does for a window's on a computer.
  // It is taken once for each asking, and goes back when the code has ended.
  function lendKeyboard() {
    if (!wantsKeys() || borrowed?.asked === drawing.listens || !inSight()) return;
    borrowed = { from: borrowed?.from || document.activeElement, asked: drawing.listens };
    around.focus({ preventScroll: true });
  }
  function giveBack() {
    const from = borrowed?.from;
    borrowed = null;
    if (from && document.activeElement === around && from.isConnected && from.checkVisibility()) from.focus({ preventScroll: true });
  }
  around.addEventListener("focus", sayWhatItHears);

  const pressed = new Map();   // the keys that are down and the code has been told of: where each is on the keyboard -> what it was
  function letGoOf(code) {
    if (!pressed.has(code)) return;
    tell(["keyup", 0, 0, pressed.get(code)]);
    pressed.delete(code);
  }
  around.addEventListener("keyup", (e) => letGoOf(e.code));
  around.addEventListener("blur", () => {
    for (const code of [...pressed.keys()]) letGoOf(code);
    sayWhatItHears();
  });

  // Where the mouse is, in the numbers the items have.
  const tellOf = (what, e, button) => {
    const [x, y] = placeAt(seen, fromMiddle(e));
    tell([what, Math.round(x * 100) / 100, Math.round(-y * 100) / 100, button]);
  };
  const buttons = new Map();   // pointers the code has been told of -> which button
  canvas.addEventListener("contextmenu", (e) => { if (hears().buttons.includes(3)) e.preventDefault(); });

  // One finger, or the mouse, moves the drawing. Two move it and zoom.
  const fingers = new Map();
  const middleOf = (points) => [0, 1].map((i) => points.reduce((sum, point) => sum + point[i], 0) / points.length);
  const apart = ([a, b]) => (b ? Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])) : 1);
  canvas.addEventListener("mousedown", (e) => e.preventDefault());   // the keyboard stays with the student's code
  canvas.addEventListener("pointerdown", (e) => {
    if (wantsKeys()) around.focus({ preventScroll: true });
    if (hears().buttons.includes(e.button + 1)) {
      canvas.setPointerCapture(e.pointerId);
      buttons.set(e.pointerId, e.button + 1);
      tellOf("down", e, e.button + 1);
      return;
    }
    if (e.button || fingers.size === 2) return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, fromMiddle(e));
  });
  canvas.addEventListener("pointermove", (e) => {
    if (buttons.has(e.pointerId)) { tellOf("drag", e, buttons.get(e.pointerId)); return; }
    if (!fingers.has(e.pointerId)) return;
    const before = [...fingers.values()];
    fingers.set(e.pointerId, fromMiddle(e));
    const after = [...fingers.values()];
    look(moved(seen, apart(after) / apart(before), middleOf(before), middleOf(after)));
  });
  canvas.addEventListener("lostpointercapture", (e) => {
    if (buttons.has(e.pointerId)) tellOf("up", e, buttons.get(e.pointerId));
    buttons.delete(e.pointerId);
    fingers.delete(e.pointerId);
  });

  around.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const { keys } = hears();
    // Tab always leaves the drawing, so that nobody is shut in.
    if (e.key !== "Tab" && (keys === "any" || keys.includes(e.key))) {
      pressed.set(e.code, e.key);
      tell(["key", 0, 0, e.key]);
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const go = { ArrowLeft: [MOVE, 0], ArrowRight: [-MOVE, 0], ArrowUp: [0, MOVE], ArrowDown: [0, -MOVE] }[e.key];
    const times = { "+": CLOSER, "=": CLOSER, "-": 1 / CLOSER }[e.key];
    if (go) look(moved(seen, 1, [0, 0], go));
    else if (times) look(moved(seen, times));
    else if (e.key === "0") look(null);
    else return;
    e.preventDefault();
  });

  function showSquares({ squares: wanted }) {
    still = isStill();
    const on = wanted && canHaveSquares;
    if (on === hasSquares) return;
    hasSquares = on;
    squares.setAttribute("aria-pressed", String(on));
    if (drawing) paintSoon();
  }
  showSquares(loadSettings());
  const letGo = onSettings(showSquares);
  const inkChanged = () => { if (drawing) paintSoon(); };
  const letInk = fill && [onDark(inkChanged), onSettings(inkChanged)];

  // ------------------------------------------------------------ playing

  function showButton() {
    const long = ms > BRIEF;
    const label = stepped ? null : replay ? "skip" : running ? long && (waiting || skipped) && !drawing.waits && "skip" : long && whole && "again";
    if (!label && document.activeElement === button) around.focus({ preventScroll: true });   // so that the keyboard isn't dropped
    button.hidden = !label;
    if (label && button.dataset.does !== label) button.replaceChildren(...(label === "skip" ? ["Skip to the end"] : [icon("restart"), "Draw again"]));
    button.dataset.does = label || "";
  }

  // What has changed goes on the drawing.
  function put(frame) {
    drawing.take(frame);
    for (const [, , item] of frame.items || []) since.set(item, turn);
    if (!held) fitted = false;
  }

  // Skipping ahead, the code runs on without waiting for the turtle.
  function skip() {
    skipped = true;
    hurry(true);
  }

  function again() {
    replay = { times: timesOf(frames), next: 0, from: performance.now() };
    fromNothing();
    showButton();
    paintSoon();
  }

  // As much of it as there was by this time.
  function play(ms = performance.now() - replay.from) {
    while (replay.next < frames.length && replay.times[replay.next] <= ms) put(frames[replay.next++]);
    if (replay.next === frames.length) { replay = null; showButton(); }
  }

  function toEnd() {
    if (replay) play(Infinity);
    paintSoon();
  }

  function fromNothing() {
    drawing = newDrawing();
    since = new WeakMap();
    inked = [];
    fitted = false;
  }

  function begin(picture, same) {
    if (!same || !picture) latest = null;
    if (picture) pictures.clear();
    if (!same) held = null;
    fromNothing();
    frames = [];
    whole = true;
    weight = 0;
    replay = stepped = null;
    skipped = looking = false;
    words = "";
    squares.hidden = !!picture;   // which count a turtle's steps
    canvas.setAttribute("aria-label", picture ? "The chart is being drawn" : "The turtle is drawing");
  }

  // Keeps a frame to play again, while there is room.
  function keep(frame) {
    if (!whole) return;
    frames.push(frame);
    if (frame.picture) for (const [, , { image }] of frame.items) weight += image.data.length;
    if (frame.hurried || frames.length > MOST || weight > HEAVIEST) { frames = []; whole = false; }
  }

  new ResizeObserver(() => {
    if (!drawing) return;
    fitted = false;
    show();
    if (replay) paintSoon();
  }).observe(around);

  return {
    around, button, says, tools,
    inSight: () => inSight() && !looking,
    take(frame, same) {
      if (frame.new || !drawing) begin(frame.picture, same);
      // Something else has the easel now: another drawing of the code's, or a
      // picture the reader has asked for.
      else if (looking || !!frame.picture !== drawing.picture) { hurry(true); return; }
      if (replay) toEnd();
      running = true;
      ms = frame.at;
      keep(frame);
      put(frame);
      // Nobody waits for a turtle that nobody sees.
      const watched = !skipped && !still && inSight();
      waiting = hurry(!watched) && watched;
      lendKeyboard();
      sayWhatItHears();
      showButton();
      paintSoon();
    },
    look({ data, size, words: what }, same) {
      begin(true, same);
      looking = true;
      ms = 0;
      put({ picture: true, size, items: [[1, 0, { kind: "image", at: [0, 0], image: { data, size } }]] });
      words = what;
      canvas.setAttribute("aria-label", what);
      sayWhatItHears();
      showButton();
      paintSoon();
    },
    pictured(what) { if (!looking) words = what; },
    whole: () => (whole && frames.length && !looking ? frames : null),
    stepTo(all, n = null) {
      if (stepped?.frames !== all) {
        // The place the whole of it is seen from, so that it keeps still.
        const [before, about] = [held, words];
        begin(!!all[0].picture, true);
        words = about;
        for (const frame of all) put(frame);
        frames = all;
        if (!held && fit()) held = seen;
        stepped = { frames: all, n: all.length, before };
      }
      const to = n === null ? all.length : Math.max(0, Math.min(all.length, n));
      if (to < stepped.n) { fromNothing(); stepped.n = 0; }
      while (stepped.n < to) put(all[stepped.n++]);
      if (n === null) { held = stepped.before; stepped = null; }
      fitted = false;
      canvas.setAttribute("aria-label", stepped ? "The drawing as it was at this step" : words || "Nothing is drawn yet");
      showButton();
      paintSoon();
    },
    ended() {
      if (!running) return;
      running = false;
      canvas.setAttribute("aria-label", words || "Nothing is drawn yet");
      giveBack();
      sayWhatItHears();
      showButton();
      // Their code has changed, and what it draws now is somewhere else.
      if (held && !drawing.isIn(held, canvas.clientWidth, canvas.clientHeight)) look(null);
      else paintSoon();
    },
    dispose() { letGo(); if (letInk) for (const go of letInk) go(); },
  };
}
