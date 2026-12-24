// What a file is, and its words read so that they can be written back unharmed.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
<<<<<<< HEAD
  isUsed, kindOf, languageOf, readWords, writeWords, withEndings, differenceOf, separatorOf, readTable, isNumber, codeToRead, indentOf, hasLineOf,
=======
  kindOf, languageOf, readWords, writeWords, withEndings, differenceOf, separatorOf, readTable, isNumber, codeToRead, indentOf, hasLineOf,
>>>>>>> origin/main
} from "../../app/textfile.js";

const bytes = (text) => new TextEncoder().encode(text);
// As the file's page does: read, typed into with \n alone, written back.
function retyped(held, change = (text) => text) {
  const words = readWords(held);
  return writeWords(withEndings(words.text, change(words.text.replace(/\r\n?/g, "\n"))), words.encoding);
}

test("a file opened and written back is the same, byte for byte", () => {
  for (const text of ["", "one", "one\ntwo\n", "one\r\ntwo\r\n", "one\rtwo", "\ufeffone\r\ntwo", "a\r\nb\nc\rd\r\n", "naïve ☂\n"]) {
    assert.deepEqual(retyped(bytes(text)), bytes(text), JSON.stringify(text));
  }
});

test("a change to one line leaves every other line's ending as it was", () => {
  const mixed = "a\r\nb\nc\r\nd\ne\r\n";
  const changed = retyped(bytes(mixed), (text) => text.replace("c", "sea"));
  assert.equal(new TextDecoder().decode(changed), "a\r\nb\nsea\r\nd\ne\r\n");
  // Whatever the change and the file, the lines around it are untouched.
  const ends = ["\n", "\r\n", "\r"];
  for (let n = 0; n < 500; n++) {
    const file = Array.from({ length: n % 9 }, (_, i) => `line ${i}${ends[(n * 7 + i * i * 3) % 3]}`);
    const at = (n * 5) % (file.length + 1);
    const cut = Math.min((n * 3) % 3, file.length - at);
    const put = ["new", "two\nnew"].slice(0, n % 3);
    const rows = (all) => all.map((row) => `${row.replace(/[\r\n]+$/, "")}\n`);
    const after = new TextDecoder().decode(writeWords(withEndings(file.join(""), rows([...file.slice(0, at), ...put, ...file.slice(at + cut)]).join("")), "utf-8"));
    assert.ok(after.startsWith(file.slice(0, at).join("")), `before the change, ${n}`);
    assert.ok(after.endsWith(file.slice(at + cut).join("")), `after the change, ${n}`);
  }
  // New lines take the ending the file uses most.
  assert.equal(new TextDecoder().decode(retyped(bytes("a\r\nb\r\n"), (text) => `${text}c\nd`)), "a\r\nb\r\nc\r\nd");
});

test("an older encoding is read, and never offered for writing", () => {
  const windows = Uint8Array.from([0x5a, 0x6f, 0xeb]);   // Zoë, in Windows-1252
  assert.deepEqual(readWords(windows), { text: "Zoë", encoding: "cp1252", safe: false });
  assert.deepEqual(readWords(Uint8Array.from([0xff, 0xfe, 0x41, 0])), { text: "A", encoding: "utf-16", safe: false });
  assert.equal(readWords(Uint8Array.from([0xfe, 0xff, 0, 0x41])).text, "A");
  // Some program's own format has no words, with an empty byte in it or not.
  assert.equal(readWords(Uint8Array.from([0x50, 0x4b, 3, 4, 0, 0])), null);
  assert.equal(readWords(Uint8Array.from([0x50, 0x4b, 3, 4, 1, 2, 0xff])), null);
  assert.equal(readWords(Uint8Array.from([0x50, 0x4b, 3, 4, 1, 2])), null);
});

test("a change from elsewhere is only what differs, so the cursor can stay", () => {
  assert.equal(differenceOf("same", "same"), null);
  for (const [was, now] of [["one two three", "one 2 three"], ["aaa", "aa"], ["", "x"], ["ab", "abab"], ["xyx", "x"]]) {
    const { from, to, insert } = differenceOf(was, now);
    assert.equal(was.slice(0, from) + insert + was.slice(to), now);
  }
  assert.deepEqual(differenceOf("one two three", "one 2 three"), { from: 4, to: 7, insert: "2" });
});

test("a .csv is read as Python's csv reads it", () => {
  const text = 'name,note\r\n"Byrne, Ada","said ""hi""\nand left"\n\nLee,\n"",x';
  const table = readTable(text, ",");
  assert.deepEqual(table.headings, ["name", "note"]);
  assert.deepEqual(table.rows, [["Byrne, Ada", 'said "hi"\nand left'], ["Lee", ""], ["", "x"]]);
  assert.equal(table.unclosed, null);
});

test("a long table is counted to its end and drawn only from its start", () => {
  const { rows, total } = readTable(`n\n${Array.from({ length: 5000 }, (_, i) => i).join("\n")}\n`, ",", 300);
  assert.equal(total, 5000);
  assert.equal(rows.length, 300);
  assert.equal(rows[299][0], "299");
  assert.equal(readTable("n\n1\n2").total, 2);
  assert.equal(readTable("").total, 0);
});

test("a quotation mark never closed is named by its line", () => {
  assert.equal(readTable('a,b\n1,2\n3,"four\n5,6\n').unclosed, 3);
  assert.equal(readTable('a,b\r\n"1\r\n",2\r\n3,"four').unclosed, 4);
});

test("what separates a table's cells is found, whatever the spreadsheet used", () => {
  assert.equal(separatorOf("name;mark\nAda;3,5\nLee;4,5\n"), ";");
  assert.equal(separatorOf("name\tmark\nAda\t3\n"), "\t");
  assert.equal(separatorOf('name,note\n"a;b;c",d\n'), ",");
  assert.equal(separatorOf("a,b", "marks.tsv"), "\t");
});

test("a file is shown by what it is, by its ending", () => {
  assert.equal(kindOf("marks.CSV").view, "table");
  assert.equal(kindOf("notes.md").view, "words");
  for (const [name, view, mime] of [["cat.png", "picture", "image/png"], ["song.mp3", "sound", "audio/mpeg"], ["film.mp4", "film", "video/mp4"]]) {
    assert.deepEqual([kindOf(name).view, kindOf(name).mime, kindOf(name).text], [view, mime, false], name);
  }
  assert.equal(kindOf("map.svg").text, true);   // a picture written in words
  assert.match(kindOf("pets.db").other, /SQLite/);
  assert.equal(kindOf("helper.py").text, true);
  assert.equal(kindOf("pets.db").text, false);
  assert.equal(kindOf("README").text, true);
  assert.equal(languageOf("helper.py"), "python");
  assert.equal(languageOf("notes.txt"), "plain");
});

test("the code offered to read a file names it well, and is code", () => {
  assert.equal(codeToRead("Week 3 marks.csv", "../Week 3 marks.csv"), 'import pandas as pd\nweek_3_marks = pd.read_csv("../Week 3 marks.csv")\nweek_3_marks.head()');
  assert.match(codeToRead("3.csv", "3.csv", { separator: ";", encoding: "cp1252" }), /^import pandas as pd\ntable = pd.read_csv\("3.csv", sep=";", encoding="cp1252"\)/);
  assert.equal(codeToRead("pets.json", "pets.json"), 'import json\npets = json.load(open("pets.json"))\npets');
  assert.equal(codeToRead("class.txt", "class.txt"), 'words = open("class.txt").read()\nprint(words)');   // class is Python's word
  assert.equal(codeToRead("cat.png", "cat.png"), 'from PIL import Image\ncat = Image.open("cat.png")\ncat');
  assert.match(codeToRead("marks.npy", "marks.npy"), /marks = np\.load/);
  assert.equal(codeToRead("notes.docx", "notes.docx"), null);
  assert.equal(codeToRead("shapes.py", "shapes.py"), "import shapes");
  assert.equal(codeToRead("shapes.py", "tools/shapes.py"), "from tools import shapes");
  assert.equal(codeToRead("my shapes.py", "my shapes.py"), null);   // import can't name it
  assert.equal(codeToRead("shapes.py", "../shapes.py"), null);      // or reach it
});

test("a line too long to edit is noticed, wherever it is", () => {
  for (const text of ["12345", "1\n12345", "12345\n1"]) assert.equal(hasLineOf(5, text), true, text);
  assert.equal(hasLineOf(5, "1234\n1234\n"), false);
});

test("numbers and indents as a person would call them", () => {
  for (const cell of ["3", "-3.5", "1,000", "12%", " .5 ", "1e6"]) assert.ok(isNumber(cell), cell);
  for (const cell of ["", "3 apples", "1.2.3", "n/a"]) assert.ok(!isNumber(cell), cell);
  assert.equal(indentOf("if x:\n  y\n"), "  ");
  assert.equal(indentOf("if x:\n\ty\n"), "\t");
  assert.equal(indentOf("flat"), "    ");
<<<<<<< HEAD
});

test("My work shows every kind of file dewcode can open, and not a document only another program can", () => {
  for (const name of ["Lab.ipynb", "marks.csv", "notes.markdown", "photo.AVIF", "clip.mov", "song.flac", "sums.ods", "settings.toml", "LICENSE"]) assert.ok(isUsed(name), name);
  for (const name of ["essay.docx", "talk.pptx", "handout.pdf", "setup.exe"]) assert.ok(!isUsed(name), name);
=======
>>>>>>> origin/main
});
