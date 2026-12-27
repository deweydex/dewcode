// A drawing on the canvas: what is on it, how much of it is in sight, and
// playing it again.

import test from "node:test";
import assert from "node:assert/strict";
import { boxOf, newDrawing, standsAt, timesOf } from "../../app/drawing.js";

// Items as Python sends them. Down is more, so these are turned over from the turtle's own.
const line = (...at) => ({ kind: "line", at, fill: "black", width: 0 });
const turtleAt = (x, y) => ({ kind: "polygon", at: [x, y, x - 9, y - 5, x - 7, y, x - 9, y + 5], fill: "black", outline: "black", width: 1 });
const words = (anchor, ...lines) => ({ kind: "text", at: [0, 0], lines, anchor, fill: "black", font: { name: "Arial", size: 20 }, wide: 700 });

function drawingOf(...items) {
  const drawing = newDrawing();
  drawing.take({ items: items.map((item, n) => [n, 1, item]) });
  return drawing;
}
const order = (drawing) => [...drawing.items.keys()];
// Where a place of the turtle's is in a room, from its middle, up being more.
const seenAt = ({ x, y, scale }, place) => [(place[0] - x) * scale, (place[1] - y) * scale];

test("twice as far looks twice as far, from 0, 0 in the middle, while there is room", () => {
  for (const far of [10, 100, 200, 280]) assert.deepEqual(drawingOf(turtleAt(0, 0), line(0, 0, far, 0)).view(600, 400), { x: 0, y: 0, scale: 1 });
  assert.deepEqual(newDrawing().view(600, 400), { x: 0, y: 0, scale: 1 });
});

test("a drawing with no room for that is in sight all the same", () => {
  for (const [x, y] of [[3000, 0], [-40, 900], [500, 300], [-310, -20]]) {
    const view = drawingOf(line(0, 0, x, -y)).view(600, 400);
    for (const place of [[0, 0], [x, y]]) {
      const [across, up] = seenAt(view, place);
      assert.ok(Math.abs(across) <= 300 + 1e-9 && Math.abs(up) <= 200 + 1e-9, `${place}: ${across}, ${up}`);
    }
    assert.ok(view.scale <= 1);
  }
  assert.equal(drawingOf(line(0, 0, 500, 300)).view(600, 400).scale, 1);   // moving over is enough
});

test("the view moves no more than a drawing needs, so that it doesn't jump as the turtle goes", () => {
  const drawing = drawingOf(line(0, 0, 290, 0));
  let was = drawing.view(600, 400);
  for (let far = 291; far < 2000; far++) {
    drawing.take({ items: [[1, 1, line(0, 0, far, -far / 2)]] });
    const now = drawing.view(600, 400);
    assert.ok(Math.abs(now.x - was.x) <= 1 && Math.abs(now.y - was.y) <= 1 && was.scale - now.scale < 0.01, `at ${far}: ${JSON.stringify([was, now])}`);
    was = now;
  }
  // What is rubbed out leaves its room.
  drawing.take({ gone: [0, 1] });
  assert.deepEqual([drawing.view(600, 400), drawing.items.size], [was, 0]);
});

test("a drawing that is to fill the room is larger where there is room, and stays the same size as it grows", () => {
  const fill = { largest: 3, least: 400 };
  assert.deepEqual(newDrawing().view(800, 800, fill), { x: 0, y: 0, scale: 2 });
  for (const far of [10, 100, 200]) assert.deepEqual(drawingOf(line(0, 0, far, 0)).view(800, 800, fill), { x: 0, y: 0, scale: 2 });
  assert.equal(drawingOf(line(0, 0, 50, 0)).view(2000, 2000, fill).scale, 3);
  // What goes further than that is in sight all the same.
  assert.equal(drawingOf(line(-200, 0, 600, 0)).view(800, 800, fill).scale, 1);
});

test("a dot, words and a picture are in sight too, and not what can't be seen", () => {
  assert.equal(drawingOf({ ...line(0, 0, 0, 0), width: 800 }).view(600, 400).scale, 0.5);
  assert.deepEqual(["sw", "s", "se"].map((anchor) => boxOf(words(anchor, "…"))[0]), [0, -350, -700]);
  assert.deepEqual(boxOf({ kind: "image", at: [10, 0], image: { data: "", size: [40, 20] } }), [-10, -10, 30, 10]);
  for (const unseen of [{ ...line(0, 0, 900, 0), fill: "" }, { kind: "image", at: [900, 0], image: null }]) assert.equal(drawingOf(unseen).view(600, 400).x, 0);
});

test("the last line of some writing stands a little over its place, and the others above it", () => {
  const [first, last] = [0, 1].map((n) => standsAt(words("sw", "one", "two"), n));
  assert.ok(first < last && last < 0 && last > -20);
  assert.ok(boxOf(words("sw", "one", "two"))[1] < first - 14, "with room for the letters");
});

test("a picture fills the room, whole and in the middle, but is not blown up out of all proportion", () => {
  const picture = (size) => {
    const drawing = newDrawing();
    drawing.take({ picture: true, size, items: [[1, 0, { kind: "image", at: [0, 0], image: { data: "", size } }]] });
    return drawing;
  };
  assert.deepEqual(picture([640, 480]).view(1280, 1200), { x: 0, y: 0, scale: 2 });
  assert.deepEqual(picture([640, 480]).view(320, 1200), { x: 0, y: 0, scale: 0.5 });
  assert.equal(picture([20, 20]).view(1000, 1000).scale, 3);
});

test("a size the code asked for is kept to, the middle in the middle", () => {
  const drawing = drawingOf(line(0, 0, 3000, 0));
  drawing.take({ size: [600, 400] });
  assert.deepEqual(drawing.view(600, 400), { x: 0, y: 0, scale: 1 });
});

test("the canvas goes from and to the numbers the code chose, however far the turtle went", () => {
  const drawing = drawingOf(line(0, 0, 5000, -1));
  drawing.take({ world: [0, -340, 680, 340], steps: [680 / 360, 340] });
  assert.deepEqual(drawing.view(340, 700), { x: 340, y: 0, scale: 0.5 });
  drawing.take({ world: null, steps: [1, 1] });
  assert.ok(drawing.view(340, 700).x > 2000);
});

test("what has changed goes where it was, on top or underneath", () => {
  const drawing = drawingOf(line(0, 0, 1, 0), line(0, 0, 2, 0), turtleAt(0, 0));
  drawing.take({ items: [[1, 0, line(0, 0, 5, 0)]] });
  assert.deepEqual([order(drawing), drawing.items.get(1).at[2]], [[0, 1, 2], 5]);
  drawing.take({ items: [[0, 1, line(0, 0, 9, 0)], [3, 1, turtleAt(9, 9)], [4, -1, turtleAt(0, 0)]], gone: [2] });
  assert.deepEqual(order(drawing), [4, 1, 0, 3]);
  // And what Python says of the canvas stays until it says otherwise.
  drawing.take({ paper: "navy" });
  drawing.take({ waits: true });
  assert.deepEqual([drawing.paper, drawing.waits, drawing.hears], ["navy", true, null]);
});

test("a drawing that is nowhere in sight is known to be", () => {
  const near = { x: 1000, y: 0, scale: 10 };   // 970 to 1030 across, and 20 up and down
  assert.ok(!drawingOf(line(0, 0, 900, 0)).isIn(near, 600, 400));
  assert.ok(!drawingOf(line(0, -90, 2000, -90)).isIn(near, 600, 400));
  assert.ok(drawingOf(line(0, 0, 1000, 0)).isIn(near, 600, 400));
  assert.ok(drawingOf(line(1000, -15, 1000, -90)).isIn(near, 600, 400), "15 up");
  assert.ok(newDrawing().isIn(near, 600, 400), "with nothing on it, there is nowhere better to look");
});

test("a drawing is played again at its own pace, but for its long waits", () => {
  const frames = [500, 510, 530, 90_000, 90_010].map((at) => ({ at }));
  assert.deepEqual(timesOf(frames), [0, 10, 30, 2030, 2040]);
  assert.deepEqual(timesOf([]), []);
});
