// What code prints, on its way from a worker to the page. A loop that never ends
// prints faster than a page can draw, and then Stop can't be pressed. So past so
// many characters, or lines, only the end is kept, for when the code is done,
// waits for input() or fails.
//
//   const printed = printer(post);   // post({ type: "stream" or "note", … })
//   printed.begin();                 // before each run
//   printed.print("stdout", text);
//   printed.showEnd();               // before anything that has to come after it
//
// Python's worker imports this. A JavaScript cell's worker can't import, and is
// given the function as text (app/javascript.js), so all it needs is inside it.

export function printer(post) {
  const MOST = { characters: 100_000, lines: 10_000 };
  const KEPT = 10_000;
  let characters, lines, cut, end;

  function begin() {
    characters = lines = 0;
    cut = false;
    end = { name: "stdout", text: "" };
  }

  // Gives whether all of it was shown.
  function print(name, text) {
    let rest = text;
    if (characters < MOST.characters && lines < MOST.lines) {
      const shown = text.slice(0, Math.max(MOST.characters - characters, 1000));   // a line isn't cut for a few letters
      rest = text.slice(shown.length);
      if (shown) post({ type: "stream", name, text: shown });
      characters += shown.length;
      lines += shown.split("\n").length - 1;
    }
    if (!rest) return true;
    if (!cut) {
      cut = true;
      post({ type: "note", text: "This code has printed a great deal. From here on only the end is kept, and shown when the code is done. If it isn't meant to go on, press Stop." });
    }
    end = { name, text: end.text + rest };
    if (end.text.length > 2 * KEPT) end.text = lastOf(end.text);
    return false;
  }

  // The last of it, from the beginning of a line if it has lines.
  function lastOf(text) {
    if (text.length <= KEPT) return text;
    const last = text.slice(-KEPT);
    return last.slice(last.indexOf("\n") + 1);
  }

  function showEnd() {
    if (end.text) post({ type: "stream", name: end.name, text: lastOf(end.text) });
    end.text = "";
  }

  begin();
  return { begin, print, showEnd };
}
