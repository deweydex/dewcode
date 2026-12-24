// Saving what is typed: half a second after the last change, and again until it works.

import { test, mock } from "node:test";
import assert from "node:assert/strict";

import { saver, isWaiting } from "../../app/saver.js";
import { lendNotice } from "../../app/telling.js";

mock.timers.enable({ apis: ["setTimeout"] });
const after = async (ms) => { mock.timers.tick(ms); for (let n = 0; n < 20; n++) await null; };

// A page that types, a store that may have no room, and the notices up.
function page(id) {
  const now = { typed: "", stored: null, noRoom: false, line: "", notices: [], writes: 0 };
  lendNotice((words, how) => { const one = { words, ...how }; now.notices.push(one); return () => { now.notices = now.notices.filter((x) => x !== one); }; });
  const saving = saver({
    id, name: () => "Lab", body: () => now.typed, holds: () => now.typed, atOnce: async () => {}, done: () => {},
    write: async (body) => { now.writes++; if (now.noRoom) throw new DOMException("full", "QuotaExceededError"); now.stored = body; },
    say: (words) => { now.line = words; }, saved: () => "Saved",
  });
  return { now, saving, type: (words) => { now.typed = words; saving.changed(); } };
}

test("what is typed is saved once, half a second after the last change", async () => {
  const { now, type } = page("one");
  type("a");
  await after(400);
  type("ab");
  await after(400);
  assert.deepEqual([now.stored, now.line, isWaiting("one")], [null, "Saving…", true]);
  await after(100);
  assert.deepEqual([now.stored, now.line, now.writes, isWaiting("one")], ["ab", "Saved", 1, false]);
});

test("a save that fails is said once, for as long as it is so, and tried again until it works", async () => {
  const { now, type } = page("two");
  now.noRoom = true;
  type("a");
  await after(500);
  await after(5000);
  assert.equal(now.notices.length, 1);
  assert.match(now.notices[0].words, /^Lab couldn't be saved: there is no room left/);
  assert.deepEqual([now.notices[0].still, now.line], [true, "Not saved"]);
  now.noRoom = false;
  await after(5000);
  assert.deepEqual([now.stored, now.line, now.notices], ["a", "Saved", []]);
});
