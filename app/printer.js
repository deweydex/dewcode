// What code prints, on its way from a worker to the page. A loop that never ends
// prints faster than a page can draw, and then Stop can't be pressed. So what is
// printed past so many characters, or lines, isn't all sent: a line says so, and
// what comes after it is the reader's choice, in Settings:
//
//   newest      the last of it, sent again a few times a second while it changes
//   beginning   nothing
//   stop        nothing, and the page is asked to stop the code
//
//   const printed = printer(post);   // post({ type: "stream", "note" or "stop", … })
//   printed.begin("newest");         // before each run
//   printed.print("stdout", text);
//   printed.showEnd();               // before anything that has to come after it
//
// The last of it is a stream with end: "moving", which takes the place of the
// one before it (app/outputs.js), and then "done".
//
// Python's worker imports this. A JavaScript cell's worker can't import, and is
// given the function as text (app/javascript.js), so all it needs is inside it.

export function printer(post) {
  const MOST = { characters: 100_000, lines: 10_000 };
  const KEPT = 10_000;
  const EVERY = 100;   // ms, between one showing of the newest lines and the next
  const SAYS = {
    newest: "This code has printed a great deal. From here on, only the newest lines are kept. If it isn't meant to go on, press Stop.",
    beginning: "This code has printed a great deal. The rest isn't shown. If it isn't meant to go on, press Stop.",
    stop: "This code printed a great deal, so dewcode stopped it. Settings has the other choices, under Endless printing.",
  };
  let after, characters, lines, cut, end, shownAt;

  function begin(choice) {
    after = SAYS[choice] ? choice : "newest";
    characters = lines = shownAt = 0;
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
      post({ type: "note", text: SAYS[after], long: true });
      if (after === "stop") post({ type: "stop" });
    }
    if (after !== "newest") return false;
    end = { name, text: end.text + rest };
    if (end.text.length > 2 * KEPT) end.text = lastOf(end.text);
    const now = performance.now();
    if (now - shownAt >= EVERY) {
      shownAt = now;
      showEnd("moving");
    }
    return false;
  }

  // The last of it, from the beginning of a line if it has lines.
  function lastOf(text) {
    if (text.length <= KEPT) return text;
    const last = text.slice(-KEPT);
    return last.slice(last.indexOf("\n") + 1);
  }

  function showEnd(state = "done") {
    if (!end.text) return;
    post({ type: "stream", name: end.name, text: lastOf(end.text), end: state });
    if (state === "done") end.text = "";
  }

  begin();
  return { begin, print, showEnd };
}
