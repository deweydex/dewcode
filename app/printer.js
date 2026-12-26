// What code prints, on its way from a worker to the page. All of it is sent.
// But a loop that never ends prints faster than a page can take in one line at
// a time, and then Stop can't be pressed. So once a run has printed a great
// deal, what it prints goes a batch at a time, and a note says what to do if it
// isn't meant to go on.
//
//   const printed = printer(post);   // post({ type: "stream" or "note", … })
//   printed.begin();                 // before each run
//   printed.print("stdout", text);
//   printed.shows();                 // something else is shown: a value, a table
//   printed.flush();                 // before anything that has to come after it
//
// long: true marks the note and the batches (app/outputs.js).
//
// Python's worker imports this. A JavaScript cell's worker can't import, and is
// given the function as text (app/javascript.js), so all it needs is inside it.

export function printer(post) {
  const MUCH = { characters: 100_000, lines: 10_000, shown: 500 };
  const EVERY = 100;   // ms, between one batch and the next
  const MOST = { characters: 300_000, lines: 20_000 };   // in a batch; code that has printed more waits, so that the page can keep up
  const NOTE = "This code has shown a great deal. If it isn't meant to go on, press Stop. If the page stops answering, refresh it: what you typed in your cells will still be there.";
  let characters, lines, shown, noted, batch, sentAt;

  function begin() {
    characters = lines = shown = sentAt = 0;
    noted = false;
    batch = { name: "stdout", text: "", lines: 0 };
  }

  function noteIfMuch() {
    if (noted || (characters < MUCH.characters && lines < MUCH.lines && shown < MUCH.shown)) return;
    noted = true;
    post({ type: "note", text: NOTE, long: true });
  }

  // Gives whether it was sent at once. A batch is of one name, the newest.
  function print(name, text) {
    if (!text) return true;
    if (!noted) {
      post({ type: "stream", name, text });
      characters += text.length;
      lines += text.split("\n").length - 1;
      noteIfMuch();
      return true;
    }
    batch = { name, text: batch.text + text, lines: batch.lines + 1 };
    if (batch.text.length > MOST.characters || batch.lines > MOST.lines) while (performance.now() - sentAt < EVERY);
    if (performance.now() - sentAt >= EVERY && (text.endsWith("\n") || !batch.text.includes("\n"))) flush();   // a line isn't cut in two
    return false;
  }

  function shows() {
    shown++;
    noteIfMuch();
  }

  function flush() {
    if (!batch.text) return;
    post({ type: "stream", name: batch.name, text: batch.text, long: true });
    batch = { ...batch, text: "", lines: 0 };
    sentAt = performance.now();
  }

  begin();
  return { begin, print, shows, flush };
}
