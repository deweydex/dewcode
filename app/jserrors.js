// What dewcode says under a JavaScript error, for the ones beginners meet
// most, as python/dewcode_hints.py does for Python's. The browser's own message
// stays above it. An error with nothing useful to add gets "".
//
// inPage: the code is a page's, and not a JavaScript cell's, which has no page.

const PAGE = "A JavaScript cell has no page to change. Code that changes a page goes in the JavaScript tab of a Web cell.";
const SAYS = [
  [/properties of null/, () => "querySelector() and getElementById() give null when nothing on the page matches. Check the name against the HTML. In querySelector(), a # goes before an id and a . before a class."],
  [/properties of undefined/, () => "What is before the dot, or the square bracket, is undefined: it has no value yet. Check the spelling, or print it with console.log() to see."],
  [/(\S+) is not defined/, (name) => `JavaScript doesn't know the name ${name}. Check the spelling, capitals included. Words that are text go in quote marks.`],
  [/(\S+) is not a function/, (name) => `There is no function called ${name}. Check the spelling, capitals included.`],
  [/Assignment to constant variable/, () => "A name made with const keeps its first value. Make it with let if it is to change."],
  [/Invalid or unexpected token|Unexpected|missing \S+ (?:after|in|before)/, () => "JavaScript couldn't read the code. A bracket, a brace or a quote mark is often missing, on this line or just before it."],
];

export function hintForJavaScript(message, inPage) {
  if (!inPage && /\bdocument is not defined/.test(message)) return PAGE;
  for (const [pattern, say] of SAYS) {
    const found = pattern.exec(message);
    if (found) return say(found[1]);
  }
  return "";
}
