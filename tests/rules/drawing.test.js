// A turtle's drawing: how much of it is in sight, how fast it goes, and what
// can still be seen of it.

import test from "node:test";
import assert from "node:assert/strict";
import { follower, newDrawing, partOf } from "../../app/drawing.js";

const turtle = { do: "look", who: 0, at: [0, 0], heading: 0, shown: true, shape: [[0, 0], [-9, 5], [-7, 0], [-9, -5]] };
const line = (from, to, ms = 100, who = 0) => ({ do: "line", who, from, to, width: 1, colour: "black", ms });

function drawingOf(...pieces) {
  const drawing = newDrawing();
  drawing.add(pieces);
  return drawing;
}
// Where a place is in a room 600 by 400 px, from its middle, up being more.
const seenAt = ({ x, y, scale }, place) => [(place[0] - x) * scale, (place[1] - y) * scale];

test("a whole drawing fits in the room there is, its middle in the middle", () => {
  for (const [from, to] of [[[0, 0], [3000, 0]], [[0, 0], [-40, 900]], [[-5, -5], [5, 5]], [[0, 0], [0, 0]]]) {
    const view = drawingOf(line(from, to)).view(600, 400);
    const [a, b] = [seenAt(view, from), seenAt(view, to)];
    for (const [x, y] of [a, b]) assert.ok(Math.abs(x) <= 300 && Math.abs(y) <= 200, `${x}, ${y}`);
    assert.ok(Math.abs(a[0] + b[0]) < 1e-9 && Math.abs(a[1] + b[1]) < 1e-9);
  }
});

test("a small drawing is not blown up to fill the room", () => {
  const small = drawingOf(turtle, line([0, 0], [10, 0])).view(600, 400).scale;
  assert.ok(small <= 2 && small === drawingOf(turtle).view(600, 400).scale);
  assert.ok(drawingOf(turtle).view(9000, 9000).scale < 3);
});

test("a dot, a stamp and words are in sight too, and a turtle while it is shown", () => {
  const dot = { do: "dot", who: 0, at: [0, 0], size: 800, colour: "red" };
  const words = { do: "write", who: 0, at: [0, 0], words: "…", wide: 700, size: 20, align: "right" };
  assert.equal(drawingOf(dot).view(600, 400).scale, 0.5);
  assert.equal(drawingOf(words).view(700, 400).x, -350);
  const away = { do: "move", who: 0, from: [0, 0], to: [900, 0], ms: 1 };
  assert.ok(drawingOf(turtle, away).view(600, 400).x > 400);
  assert.equal(drawingOf({ ...turtle, shown: false }, away).view(600, 400).x, 0);
});

test("a size the code asked for is kept to, the middle in the middle", () => {
  const view = drawingOf({ do: "window", who: null, size: [600, 400] }, line([0, 0], [3000, 0])).view(600, 400);
  assert.deepEqual(view, { x: 0, y: 0, scale: 1 });
});

test("a long drawing takes a few seconds, unless the code sets its pace", () => {
  const steps = Array.from({ length: 1000 }, () => line([0, 0], [1, 1], 500));
  assert.equal(500_000 / drawingOf(...steps).pace(), 6000);
  assert.equal(drawingOf(steps[0]).pace(), 1);
  assert.equal(drawingOf({ do: "pace", who: null }, ...steps).pace(), 1);
  assert.deepEqual([drawingOf(line([0, 0], [1, 1], 0)).moves(), drawingOf(steps[0]).moves()], [false, true]);
});

test("rubbing out takes one turtle's lines, or everyone's", () => {
  const pieces = [turtle, { ...turtle, who: 1 }, line([0, 0], [9, 0]), line([0, 0], [0, 9], 1, 1), { do: "clear", who: 0 }, line([9, 0], [9, 9])];
  const now = follower();
  pieces.forEach((piece, n) => now.take(piece, n));
  assert.deepEqual([2, 3, 5].map((n) => now.canBeSeen(pieces[n], n)), [false, true, true]);
  assert.deepEqual([now.turtles.get(0).at, now.turtles.get(1).at], [[9, 9], [0, 9]]);
  now.take({ do: "clear", who: null }, 6);
  assert.deepEqual([3, 5].map((n) => now.canBeSeen(pieces[n], n)), [false, false]);
  assert.equal(now.turtles.size, 0);
});

test("half way through a step, the turtle is half way there", () => {
  assert.deepEqual(partOf(line([0, 0], [10, -20]), 0.5).to, [5, -10]);
  assert.equal(partOf({ do: "turn", who: 0, from: 350, to: 440 }, 0.5).to, 395);
});
