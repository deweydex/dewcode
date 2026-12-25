// Looking closer at a drawing, moving round it, and the squares behind it.

import test from "node:test";
import assert from "node:assert/strict";
import { contrast, toHex } from "../../app/colours.js";
import { inkOn, moved, nearness, rulings } from "../../app/sight.js";

// The place that is at a point of the canvas, in px from its middle, down being more.
const placeAt = ({ x, y, scale }, [across, down]) => [x + across / scale, y - down / scale];
const near = (a, b) => a.forEach((n, i) => assert.ok(Math.abs(n - b[i]) < 1e-9, `${a} is not ${b}`));

test("looking closer keeps what is under the mouse under it", () => {
  const view = { x: 30, y: -12, scale: 0.8 };
  for (const times of [3, 1.25, 0.2]) near(placeAt(moved(view, times, [120, -70]), [120, -70]), placeAt(view, [120, -70]));
  near([moved(view, 1.25).x, moved(view, 1.25).y], [30, -12]);
});

test("dragging takes the drawing along, and two fingers zoom as they go", () => {
  const view = { x: 0, y: 0, scale: 2 };
  assert.deepEqual(moved(view, 1, [0, 0], [100, 50]), { x: -50, y: 25, scale: 2 });
  near(placeAt(moved(view, 3, [10, 10], [40, -20]), [40, -20]), placeAt(view, [10, 10]));
});

test("there is an end to how near and how far", () => {
  let view = { x: 0, y: 0, scale: 1 };
  for (let n = 0; n < 200; n++) view = moved(view, 1.25);
  assert.ok(view.scale <= 50);
  for (let n = 0; n < 400; n++) view = moved(view, 0.8);
  assert.ok(view.scale > 0 && Number.isFinite(view.x));
  assert.deepEqual([1, 0.472, 2.5, 0.004, 0.001].map(nearness), ["100%", "47%", "250%", "0.4%", "0.1%"]);
});

test("the squares are 1, 2 or 5 of something, with room for their numbers", () => {
  assert.deepEqual(rulings(-120, 120, 1), [-100, -50, 0, 50, 100]);
  assert.deepEqual(rulings(-1, 1, 350), [-1, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 1]);
  assert.deepEqual(rulings(3, 0, 100), [0, 0.5, 1, 1.5, 2, 2.5, 3]);
  for (const px of [0.0007, 0.03, 0.9, 7, 50, 4000]) {
    const lines = rulings(-300 / px, 420 / px, px);
    const apart = (lines[1] - lines[0]) * px;
    assert.ok(lines.includes(0) && lines.length > 3, `${px}: ${lines}`);
    assert.ok(apart >= 45 && apart > 6 * Math.max(...lines.map((n) => String(n).length)), `${px}: ${lines}`);
    assert.match(String(lines[1] - lines[0] < 1 ? (lines[1] - lines[0]).toPrecision(1) : lines[1] - lines[0]), /^[0.]*[125]0*$/);
  }
});

test("the numbers can be read on any colour of paper", () => {
  for (const paper of ["white", "midnightblue", "black", "skyblue", "gray", "tomato", "gold", "#777777"]) assert.ok(contrast(inkOn(paper), toHex(paper)) >= 4.5, paper);
});
