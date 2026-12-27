// Bringing work in from the computer: files, folders and .zips, chosen or
// dropped. They are read here, what they become is worked out in adding.js, and
// one notice says what was added, and where.

import * as work from "./work.js";
import { sameBytes } from "./tree.js";
import { JUNK, thingsIn, readThing, planAdd, addedWords } from "./adding.js";
import { unzip } from "./zip.js";
import { contentOf } from "./saver.js";
import { askSameName } from "./things.js";
import { toast } from "./ui.js";

// ------------------------------------------------------------------ reading it

const bytesOf = async (file) => new Uint8Array(await file.arrayBuffer());

// Each is { name, loose } for a file on its own, or { name, contents } for a
// folder or a .zip, name being what a folder made of it is called: a function
// that reads it, giving what thingsIn takes (adding.js).
const aFile = (file) => (/\.zip$/i.test(file.name)
  ? { name: file.name, folder: file.name.slice(0, -4), contents: () => unzip(file) }
  : { name: file.name, loose: () => bytesOf(file) });

export const chosenFiles = (files) => [...files].map(aFile);

// A folder chosen in the browser's own window comes as a list of its files.
// What the computer made for itself is named, to be counted, and not read: a
// .git can be larger than the work.
export function chosenFolder(files) {
  const pathOf = (file) => file.webkitRelativePath || file.name;
  const name = pathOf(files[0]).split("/")[0];
  return { name, folder: name, contents: () => Promise.all([...files].map(async (file) => (pathOf(file).split("/").some(JUNK) ? { path: pathOf(file) } : { path: pathOf(file), bytes: await bytesOf(file) }))) };
}

// What was dropped, taken at once: the browser forgets it when the event ends.
export const dropped = (data) => [...data.items].filter((item) => item.kind === "file").map((item) => {
  const entry = item.webkitGetAsEntry?.();
  return entry?.isDirectory ? { name: entry.name, folder: entry.name, contents: () => readFolder(entry) } : aFile(item.getAsFile());
});

async function readFolder(folder, path = folder.name) {
  const out = [{ path, dir: true }];
  const reader = folder.createReader();
  for (;;) {
    // It gives a hundred or so at a time, and none when there are no more.
    const some = await new Promise((done, fail) => reader.readEntries(done, fail));
    if (!some.length) return out;
    for (const entry of some) {
      const inside = `${path}/${entry.name}`;
      if (JUNK(entry.name)) out.push({ path: inside });
      else if (entry.isDirectory) out.push(...await readFolder(entry, inside));
      else out.push({ path: inside, bytes: await bytesOf(await new Promise((done, fail) => entry.file(done, fail))) });
    }
  }
}

// ------------------------------------------------------------------ adding it

// given: from one of the three above. A .zip or a folder becomes a folder of
// its own in `apart`; the rest go in `folder`. Gives what planAdd says of each
// thing added, and alone: whether it was one file, added by itself.
export async function bringIn(given, folder, apart) {
  const said = [];
  const notes = [];
  const added = [];
  const loose = [];
  let failed = false;
  const couldNot = (name, err) => { failed = true; said.push(`${name} couldn't be added: ${err.message.replace(/\.$/, "")}.`); };
  const alone = given.length === 1 && !!given[0].loose;

  for (const one of given) {
    try {
      if (one.loose) { loose.push(readThing({ name: one.name, bytes: await one.loose() }, { alone })); continue; }
      const { things, left } = thingsIn(await one.contents(), one.folder);
      if (!things.length) { said.push(`${one.name} has no files in it to add.`); continue; }
      const made = await addEach(things.map((thing) => readThing(thing)), apart);
      if (made.length) said.push(addedWords(made, work.tree.folderName(apart)), left ? `Left out ${left === 1 ? "1 hidden file" : `${left} hidden files`} the computer made for itself.` : "");
      added.push(...made);
    } catch (err) { couldNot(one.name, err); }
  }
  try {
    const made = await addEach(loose, folder);
    const [first] = made;
    if (alone && first?.item.kind === "notebook") {
      const count = first.packed.length;
      if (count) said.push(`${first.item.name} came with ${count === 1 ? "1 file" : `${count} files`} packed inside, now back where its code looks for ${count === 1 ? "it" : "them"}.`);
    } else if (first) said.push(addedWords(made, work.tree.folderName(folder)));
    added.push(...made);
  } catch (err) { couldNot(loose.length === 1 ? loose[0].name : "Some of those", err); }

  notes.push(...added.flatMap((made) => made.notes));
  const words = [...said, ...notes].filter(Boolean).join(" ");
  // A file added by itself can be looked at, or its page can say how code reads it.
  const file = alone && added[0]?.item.kind === "file" && !failed ? added[0].item : null;
  if (words) toast(words, { timeout: failed ? 0 : notes.length ? 10000 : undefined, ...(file && { action: "Open", onAction: () => { location.hash = `#/f/${file.id}`; } }) });
  return { added, alone };
}

// Adds things, as readThing gives them, to a folder, asking about a name that
// is there already. Gives what planAdd says of each one added.
async function addEach(things, folder) {
  const queue = things.map((thing) => ({ thing, to: folder }));
  const added = [];
  let always = null;
  for (let i = 0; i < queue.length; i++) {
    const { thing, to, inside } = queue[i];
    const other = work.tree.clash(thing.name, thing.kind, to);
    // A file packed inside a notebook, and the same file is there already.
    if (inside && other?.kind === "file" && sameBytes(await contentOf(other.id), thing.bytes)) continue;
    let choice = other && always;
    if (other && !choice) {
      const answer = await askSameName({ other, folder: to, verb: "add", rest: queue.length - i - 1 });
      choice = answer.choice;
      if (answer.all) always = choice;
    }
    if (choice === "cancel") continue;
    const made = await work.run(() => planAdd(work.tree, thing, to, choice === "replace" ? other.id : null));
    if (inside) inside.packed.push(made.item); else added.push(made);
    queue.push(...made.taken.map(({ folder: at, ...file }) => ({ thing: readThing(file), to: at, inside: made })));
  }
  return added;
}
