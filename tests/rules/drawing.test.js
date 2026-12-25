// A turtle's drawing: how much of it is in sight, how fast it goes, and what
// can still be seen of it.

import test from "node:test";
import assert from "node:assert/strict";
import { facing, follower, newDrawing, partOf, scalesOf } from "../../app/drawing.js";

const turtle = { do: "look", who: 0, at: [0, 0], heading: 0, shown: true, shape: [[0, 0], [-9, 5], [-7, 0], [-9, -5]] };
const line = (from, to, ms = 100, who = 0) => ({ do: "line", who, from, to, width: 1, colour: "black", ms });

function drawingOf(...pieces) {
  const drawing = newDrawing();
  drawing.add(pieces);
  return drawing;
}
// Where a place is in a room 600 by 400 px, from its middle, up being more.
const seenAt = ({ x, y, scale }, place) => [(place[0] - x) * scale, (place[1] - y) * scale];

test("twice as far looks twice as far, from 0, 0 in the middle, while there is room", () => {
  for (const far of [10, 100, 200, 280]) assert.deepEqual(drawingOf(turtle, line([0, 0], [far, 0])).view(600, 400), { x: 0, y: 0, scale: 1 });
  assert.deepEqual(drawingOf(turtle).view(600, 400), drawingOf().view(600, 400));
});

test("a drawing with no room for that is in sight all the same, its middle in the middle", () => {
  for (const [from, to] of [[[0, 0], [3000, 0]], [[0, 0], [-40, 900]], [[0, 0], [500, 300]]]) {
    const view = drawingOf(line(from, to)).view(600, 400);
    const [a, b] = [seenAt(view, from), seenAt(view, to)];
    for (const [x, y] of [a, b]) assert.ok(Math.abs(x) <= 300 && Math.abs(y) <= 200, `${x}, ${y}`);
    assert.ok(Math.abs(a[0] + b[0]) < 1e-9 && Math.abs(a[1] + b[1]) < 1e-9);
    assert.ok(view.scale <= 1);
  }
  assert.equal(drawingOf(line([0, 0], [500, 300])).view(600, 400).scale, 1);   // moving over is enough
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

const world = (...at) => ({ do: "world", who: null, at, size: [700, 700] });

test("the canvas goes from and to the numbers the code chose, however far the turtle went", () => {
  const graph = drawingOf(world(0, -1, 360, 1), line([0, 0], [5000, 1])).view(350, 700, world(0, -1, 360, 1));
  assert.deepEqual(graph, { x: 350, y: 0, scale: 0.5 });
  assert.deepEqual(scalesOf(world(0, -1, 360, 1)), [700 / 360, 350]);
  assert.deepEqual(scalesOf(null), [1, 1]);
  // Down can be more, as on a screen.
  assert.deepEqual(drawingOf().view(700, 700, world(0, 100, 100, 0)), { x: 350, y: -350, scale: 1 });
  const now = follower();
  now.take(world(0, 0, 9, 9), 0);
  assert.deepEqual(now.world.at, [0, 0, 9, 9]);
  now.take({ do: "world", who: null, at: null, size: [700, 700] }, 1);
  assert.equal(now.world, null);
});

test("a turtle is seen to face the way it walks, where across and up are not alike", () => {
  assert.equal(facing(370, [2, 2]), 370);
  assert.ok(Math.abs(facing(45, [1, Math.sqrt(3)]) - 60) < 1e-9);
  assert.ok(Math.abs(facing(90, [1, -1]) + 90) < 1e-9);
});

test("a drawing that is nowhere in sight is known to be", () => {
  const near = { x: 1000, y: 0, scale: 10 };   // 970 to 1030 across, and 20 up and down
  assert.ok(!drawingOf(line([0, 0], [900, 0])).isIn(near, 600, 400));
  assert.ok(!drawingOf(line([0, 90], [2000, 90])).isIn(near, 600, 400));
  assert.ok(drawingOf(line([0, 0], [1000, 0])).isIn(near, 600, 400));
  assert.ok(drawingOf().isIn(near, 600, 400));
  // The turtle only passed through.
  assert.ok(!drawingOf(turtle, { do: "move", who: 0, from: [0, 0], to: [2000, 0], ms: 1 }, line([2000, 0], [2000, 50])).isIn(near, 600, 400));
  assert.ok(drawingOf(world(0, 0, 10, 10), line([0, 0], [10, 0])).isIn({ x: 690, y: 0, scale: 10 }, 600, 400));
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
