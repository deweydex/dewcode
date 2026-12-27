// A file while a page has its words to be changed: what it holds, what is typed,
// and its keeping. filepage.js has one, and sitepage.js one for each file of a
// website.
//
// What is typed is never lost silently, and a file is never changed by being
// looked at: it is written only once something was typed; a file that isn't
// UTF-8, which can't be written back as it was, is only for reading; and when
// code, the folder on the computer or another tab writes it too, both are kept.

import { newId } from "./cells.js";
import { differenceOf, hasLineOf, readWords, withEndings, writeWords } from "./files.js";
import { savedWords } from "./folder.js";
import { left, saver } from "./saver.js";
import { getContent } from "./store.js";
import { isLive, sameBytes } from "./tree.js";
import { sizeWords } from "./words.js";
import * as work from "./work.js";

// Past these the page would be slow under the student's hands, so the start of
// the file is shown to be read, and nothing can be typed.
export const TEXT_MOST = 2 * 1024 * 1024;
const LINE_MOST = 100_000;
const START = 200_000;           // how much of a long file is shown

// What a page needs to open a file: { id, bytes, written, unsaved }, or null when
// there is no such file. unsaved: another page left it so and couldn't save it,
// which the next goes on trying to do.
export async function takeUp(id) {
  const unsaved = await left(id);
  const item = work.tree.get(id);
  const bytes = unsaved?.bytes || (isLive(item) ? await getContent(id).catch(() => null) : null);
  return bytes && { id, bytes, written: unsaved ? unsaved.written : item.written, unsaved: !!unsaved };
}

// bytes: what the file holds, and written the name of that writing (work.js).
// name(): what it is called now. isText(): whether it is a kind that has words.
// say(words): the line under the title. onSaved(): what was typed is in the store.
// onOther(goesOn): something else wrote the file, and what is here is what it
// holds now. goesOn: an editor that has the words can go on with the new ones.
export function heldFile({ id, bytes, written, name, isText = () => true, say, onSaved, onOther }) {
  let base = bytes;              // what the file held when it was last read or saved
  let words = null;              // { text, encoding, safe }, or null when the file isn't words
  let text = "";                 // the words as the editor has them, a new line as \n
  let looking = false;           // too long, or in an encoding that can't be written back: for reading only
  let changedHere = false;       // something was typed on this visit
  let over = false;

  function read(from = isText() ? readWords(base) : null) {
    words = from;
    text = words ? words.text.replace(/\r\n?/g, "\n") : "";
    looking = !!words && (!words.safe || base.byteLength > TEXT_MOST || hasLineOf(LINE_MOST, text));
  }

  // What is typed, as the file's bytes: its own line endings and encoding.
  const typed = () => writeWords(withEndings(words.text, text), words.encoding);
  const kept = (now) => { base = now; words = readWords(now) || words; };
  const mark = newId();
  const keeper = saver({
    id, name, body: typed, holds: () => ({ bytes: typed(), written }), say, saved: () => savedWords(id),
    write: async (now) => { written = await work.save(id, now, { known: written, by: mark }); kept(now); },
    atOnce: async (now) => { written = await work.saveAtOnce(id, now, { by: mark }); kept(now); },
    done: () => { if (over) return; onSaved(); look(); },
  });

  // Whether what the store has is newer than what is here.
  async function look() {
    // Something typed and not yet saved: saving it finds the change, and keeps both.
    const behind = () => !over && !keeper.pending() && isLive(work.tree.get(id)) && work.tree.get(id).written !== written;
    if (!behind()) return;
    const now = work.tree.get(id).written;
    const there = await getContent(id).catch(() => null);
    if (!there || !behind()) return;
    written = now;
    if (sameBytes(there, base)) return;
    const couldGoOn = !!words && !looking;
    base = there;
    read();
    onOther(couldGoOn && !!words && !looking);
    if (!work.hasFollowed(id)) keeper.sayNews(`Changed somewhere else just now, and shown as it is.${changedHere ? " Undo brings back what was here." : ""}`);
  }

  read();
  return {
    id, keeper, look, read,
    get bytes() { return base; },
    get words() { return words; },
    get text() { return text; },
    get looking() { return looking; },
    // Typed by the student, or changed by a slider or on the page itself.
    type(now) { text = now; this.touched(); },
    touched() { changedHere = true; keeper.changed(); },
    // Puts the words as they are now in an editor that has the old ones: only
    // what changed, so the cursor stays where it is, and undo goes back to how
    // it was.
    putIn(editor) {
      const change = differenceOf(editor.state.doc.toString(), text);
      if (change) editor.dispatch({ changes: change });
    },
    // What is typed counts as what the file holds, before it is read some other way.
    settle() { if (keeper.pending()) base = typed(); },
    // As much of the words as is shown, and why they can't be changed, or null.
    shown: () => (looking && text.length > START ? text.slice(0, Math.max(text.lastIndexOf("\n", START), START - LINE_MOST)) : text),
    whyNot() {
      if (!looking) return null;
      if (!words.safe) return `This file is written in ${words.encoding === "utf-16" ? "UTF-16" : "an older encoding, most likely Windows-1252"}, not the UTF-8 that dewcode and Python write, so it can be read here but not changed: saving it could damage its letters.`;
      return `This file is too long to change here (${sizeWords(base.byteLength)}). ${this.shown().length < text.length ? "This is its beginning." : "It can be read and copied."}`;
    },
    // Gives a promise: what was typed is saved.
    dispose() {
      const saved = keeper.flush();
      over = true;
      return saved;
    },
  };
}
