// What is said under a JavaScript error.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hintForJavaScript } from "../../app/jserrors.js";

test("each common JavaScript error has its own advice, and an unknown one has none", () => {
  const says = (message, words, inPage = true) => assert.ok(hintForJavaScript(message, inPage).includes(words), message);
  says("TypeError: Cannot set properties of null (setting 'textContent') (JavaScript, line 1)", "nothing on the page matches");
  says("ReferenceError: totl is not defined", "the name totl.");
  says("TypeError: list.psuh is not a function", "called list.psuh.");
  says("TypeError: Assignment to constant variable.", "let");
  says("SyntaxError: missing ) after argument list", "bracket");
  says("ReferenceError: document is not defined", "tab of a Web cell", false);
  assert.equal(hintForJavaScript("Error: no more books", true), "");
});
