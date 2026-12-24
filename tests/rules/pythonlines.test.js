// When Enter in the shell runs what is typed, and when it starts another line.

import test from "node:test";
import assert from "node:assert/strict";
import { goesOn } from "../../app/pythonlines.js";

test("a whole line runs", () => {
  for (const code of ["", "total", "x = 1", "names[1:3]", "print('a: b')", "for n in names: print(n)", "'it\\'s (fine'", "x = 1  # then:", "d = {'a': 1}"]) assert.equal(goesOn(code), false, code);
});

test("a line that leads on to another waits for it", () => {
  for (const code of ["for n in names:", "if x > 1:   # big", "print(1,", "marks = [1,\n 2,", "words = \"\"\"one", "x = 1 + \\", "@cache"]) assert.equal(goesOn(code), true, code);
});

test("a block goes on until a blank line", () => {
  assert.equal(goesOn("for n in names:\n    print(n)"), true);
  assert.equal(goesOn("for n in names:\n    print(n)\n    "), false);
  assert.equal(goesOn("@cache\ndef f():\n    return 1\n"), false);
});

test("lines that are whole run together, and so does what is only wrong", () => {
  for (const code of ["x = 1\ny = 2", "marks = [1,\n 2]", "print(1))", "print('one"]) assert.equal(goesOn(code), false, code);
});
