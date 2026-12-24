// A .zip dewcode makes opens again here, and a broken one is explained.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { zip, unzip } from "../../app/zip.js";

const files = [
  { name: "Week 3/", bytes: new Uint8Array() },
  { name: "Week 3/marks.csv", text: "name,mark\n".repeat(400) },                  // smaller packed
  { name: "Week 3/Zoë's cat.png", bytes: Uint8Array.from({ length: 300 }, (_, i) => Math.sin(i + 1) * 1e6) },   // larger packed, so stored
  { name: "Week 3/empty.txt", text: "" },
];
const made = async () => new Uint8Array(await (await zip(files)).arrayBuffer());

test("what goes into a .zip comes out of it", async () => {
  const out = await unzip(await made());
  assert.deepEqual(out.map((f) => f.path), files.map((f) => f.name));
  assert.equal(out[0].dir, true);
  assert.equal(new TextDecoder().decode(out[1].bytes), files[1].text);
  assert.deepEqual(out[2].bytes, files[2].bytes);
  assert.equal(out[3].bytes.length, 0);
});

test("another program opens a .zip made here, and one it made opens here", async () => {
  const at = mkdtempSync(join(tmpdir(), "dewcode-"));
  try {
    writeFileSync(join(at, "ours.zip"), await made());
    // Python reads every part of the format that dewcode writes, checks each
    // file against its sum, then writes a .zip of its own.
    const read = execFileSync("python3", ["-I", "-c", `
import sys, zipfile
at = sys.argv[1]
with zipfile.ZipFile(at + "/ours.zip") as z, zipfile.ZipFile(at + "/theirs.zip", "w", zipfile.ZIP_DEFLATED) as out:
    assert z.testzip() is None
    for i in z.infolist():
        print(i.filename, i.file_size, i.is_dir(), i.compress_type, i.date_time[0] >= 2025)
        out.writestr(i.filename, z.read(i))
`, at], { encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } });
    assert.deepEqual(read.trim().split("\n"), ["Week 3/ 0 True 0 True", "Week 3/marks.csv 4000 False 8 True", "Week 3/Zoë's cat.png 300 False 0 True", "Week 3/empty.txt 0 False 0 True"]);
    const theirs = await unzip(new Uint8Array(readFileSync(join(at, "theirs.zip"))));
    assert.equal(new TextDecoder().decode(theirs[1].bytes), files[1].text);
    assert.deepEqual(theirs[2].bytes, files[2].bytes);
  } finally { rmSync(at, { recursive: true }); }
});

test("a .zip cut short, damaged, or locked says so", async () => {
  const whole = await made();
  await assert.rejects(unzip(whole.slice(0, whole.length - 40)), /cut short/);
  await assert.rejects(unzip(new TextEncoder().encode("not a zip at all, only words in a file")), /isn't a \.zip/);
  const view = new DataView(whole.buffer);
  const central = view.getUint32(whole.length - 6, true);
  const locked = whole.slice();
  new DataView(locked.buffer).setUint16(new DataView(locked.buffer).getUint32(whole.length - 6, true) + 46 + 7 + 8, 1, true);
  const at = central + 46 + 7;   // the second entry
  assert.equal(view.getUint32(at, true), 0x02014b50);
  await assert.rejects(unzip(locked), /password/);
  const torn = whole.slice();
  torn[at] = 0;
  await assert.rejects(unzip(torn), /damaged/);
});
