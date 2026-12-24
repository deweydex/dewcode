"""My work in a folder on the computer.

The browser's own window can't be driven from a test, so showDirectoryPicker is
replaced by one that hands over a folder in the browser's private file system.
It is the same kind of folder to dewcode: the same calls read, write, watch and
delete in it. What no test here can do is press the buttons in the browser's own
window, or stand in for OneDrive.
"""

import json
import time

import pytest
from conftest import needs_python
from helpers import add_cell, new_notebook, output, run, set_code, until, wait_for_notebook
from playwright.sync_api import expect
from test_folders import item, named_notebook, new_folder, open_row, row_menu

STAND_IN = """
window.pickable = 'dewcode';
window.showDirectoryPicker = async () => {
  if (window.pickable === null) throw new DOMException('closed', 'AbortError');
  return (await navigator.storage.getDirectory()).getDirectoryHandle(window.pickable, { create: true });
};
const ask = FileSystemHandle.prototype.queryPermission;
FileSystemHandle.prototype.queryPermission = async function (how) { return localStorage.getItem('test-lapsed') ? 'prompt' : ask.call(this, how); };
FileSystemHandle.prototype.requestPermission = async function () { localStorage.removeItem('test-lapsed'); return 'granted'; };
const { move } = FileSystemFileHandle.prototype;
// dewcode may move or write a file while a test is looking at it: look again.
const still = async (look) => { for (;;) try { return await look(); } catch (e) { if (!['NotFoundError', 'NotReadableError'].includes(e.name)) throw e; } };
window.disk = {
  async dir(path, root = 'dewcode') {
    let d = await (await navigator.storage.getDirectory()).getDirectoryHandle(root, { create: true });
    for (const p of path.split('/').slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
    return d;
  },
  async write(path, text, root) {
    const f = await (await this.dir(path, root)).getFileHandle(path.split('/').pop(), { create: true });
    const w = await f.createWritable(); await w.write(text); await w.close();
  },
  async read(path, root) { return (await (await (await this.dir(path, root)).getFileHandle(path.split('/').pop())).getFile()).text(); },
  async remove(path, root) { await (await this.dir(path, root)).removeEntry(path.split('/').pop(), { recursive: true }); },
  // In one step, as File Explorer and Finder do: never two files, or none.
  async rename(from, to) { await move.call(await (await this.dir(from)).getFileHandle(from.split('/').pop()), await this.dir(to), to.split('/').pop()); },
  async list(root = 'dewcode') {
    let out;
    const walk = async (d, at) => { for await (const [n, h] of d.entries()) { if (h.kind === 'directory') { out.push(at + n + '/'); await walk(h, at + n + '/'); } else out.push(at + n); } };
    return still(async () => { out = []; await walk(await this.dir('x', root), ''); return out.sort(); });
  },
  async texts() { return still(async () => Promise.all((await this.list()).filter((p) => !p.endsWith('/')).map((p) => this.read(p)))); },
};
// What My work holds, asked of the code in this one place, and changes made
// to it at a moment a click can't be timed for.
window.mine = {
  async all() { return (await import('/app/work.js')).tree.inside(null); },
  async named(name) { return (await this.all()).find((item) => item.name === name); },
  async text(name) {
    const item = await this.named(name);
    return item && new TextDecoder().decode(await (await import('/app/store.js')).getContent(item.id));
  },
  // change is planRename, planMove or planDelete of app/tree.js.
  async change(change, name, ...how) {
    const work = await import('/app/work.js');
    const { id } = await this.named(name);
    await work.run(() => work.tree[change](id, ...how));
  },
};
"""


def ipynb(*sources, name=None):
    return json.dumps({"nbformat": 4, "nbformat_minor": 5, "metadata": {"dewcode": {"name": name}} if name else {}, "cells": [
        {"cell_type": "code", "execution_count": None, "metadata": {}, "outputs": [], "source": [s]} for s in sources]})


@pytest.fixture
def folder(page):
    page.add_init_script(STAND_IN)
    return page


def write(page, path, text, root="dewcode"):
    page.evaluate("([p, t, r]) => disk.write(p, t, r)", [path, text, root])


def files(page, root="dewcode"):
    return page.evaluate("r => disk.list(r)", root)


def wait_files(page, *expected, root="dewcode"):
    end = time.monotonic() + 10
    while (now := files(page, root)) != sorted(expected) and time.monotonic() < end:
        page.wait_for_timeout(50)
    assert now == sorted(expected)


def wait_text(page, path, text):
    until(page, "async ([p, t]) => { try { return (await disk.read(p)).includes(t); } catch { return false; } }", [path, text])


def look(page):
    """What coming back to the page does, for a browser that can't watch a folder."""
    page.evaluate("window.dispatchEvent(new Event('focus'))")


def window(page):
    return page.locator("dialog.keep")


def keep_in_folder(page):
    page.locator(".column-foot").get_by_role("button", name="Keep in a folder…").click()
    window(page).get_by_role("button", name="Choose a folder").click()


def saved(page):
    expect(page.locator(".saved-note")).to_have_text("Saved in your dewcode folder", timeout=10_000)


def start(page, name="Lab"):
    """One notebook, kept in an empty folder."""
    named_notebook(page, name)
    keep_in_folder(page)
    expect(window(page)).to_contain_text("Your work is in your dewcode folder")
    window(page).get_by_role("button", name="Done").click()
    saved(page)


def test_the_guide_the_copy_and_every_change_after_it(folder):
    page = folder
    named_notebook(page, "Lab")
    add_cell(page, "python", "x = 1")
    page.locator(".column-foot").get_by_role("button", name="Keep in a folder…").click()
    expect(window(page)).to_contain_text("OneDrive, or another place that saves your files")
    # Closing the browser's window changes nothing, and says so.
    page.evaluate("window.pickable = null")
    window(page).get_by_role("button", name="Choose a folder").click()
    expect(window(page)).to_contain_text("No folder was chosen, so nothing has changed.")
    page.evaluate("window.pickable = 'dewcode'")
    window(page).get_by_role("button", name="Choose a folder").click()
    expect(window(page)).to_contain_text("Your work is in your dewcode folder")
    expect(window(page)).to_contain_text("1 notebook.")
    window(page).get_by_role("button", name="Done").click()
    expect(page.locator(".work-folder")).to_have_text("In your dewcode folder")
    expect(page.locator("#work-title")).to_have_text("My work")
    wait_text(page, "Lab.ipynb", "x = 1")
    # A cell, a folder, a move, a new name and a deletion each reach the folder.
    add_cell(page, "python", "y = 2")
    wait_text(page, "Lab.ipynb", "y = 2")
    saved(page)
    new_folder(page, "Week 3")
    wait_files(page, "Lab.ipynb", "Week 3/")
    item(page, "Lab").locator(".tree-row").first.drag_to(item(page, "Week 3").locator(".tree-row").first)
    wait_files(page, "Week 3/", "Week 3/Lab.ipynb")
    page.get_by_label("Notebook name").fill("What is 2?")
    wait_files(page, "Week 3/", "Week 3/What is 2-.ipynb")
    expect(item(page, "What is 2?")).to_be_visible()
    row_menu(page, "Week 3", "Delete")
    wait_files(page)
    # Nothing is left, so the Tour shows: no notebook is made to fill the gap.
    expect(page.locator(".nb-name")).to_have_value("Tour")
    assert files(page) == []
    page.get_by_role("button", name="Undo").click()
    wait_files(page, "Week 3/", "Week 3/What is 2-.ipynb")
    assert page.errors == []


def test_a_folder_with_work_in_it_comes_in_and_nothing_is_replaced(folder):
    page = folder
    named_notebook(page, "Lab")
    add_cell(page, "python", "mine = 1")
    write(page, "Lab.ipynb", ipynb("theirs = 1"))
    write(page, "Week 3/marks.csv", "name,mark\n")
    write(page, "Week 3/essay.docx", "words")
    write(page, "Slides/talk.pptx", "slides")
    write(page, "Week 3/.DS_Store", "x")
    keep_in_folder(page)
    expect(window(page)).to_contain_text("The dewcode folder already has notebooks in it")
    expect(window(page)).to_contain_text("1 notebook and 1 file")
    window(page).get_by_role("button", name="Use this folder").click()
    expect(window(page)).to_contain_text("One name was in both places")
    window(page).get_by_role("button", name="Done").click()
    wait_files(page, "Lab.ipynb", "Lab (other copy).ipynb", "Slides/", "Slides/talk.pptx", "Week 3/", "Week 3/.DS_Store", "Week 3/essay.docx", "Week 3/marks.csv")
    wait_text(page, "Lab.ipynb", "theirs = 1")
    wait_text(page, "Lab (other copy).ipynb", "mine = 1")
    open_row(page, "Week 3")
    expect(item(page, "marks.csv")).to_be_visible()
    # What dewcode has no use for is counted and named, not listed; a folder
    # of nothing else isn't listed either.
    expect(item(page, "essay.docx")).to_have_count(0)
    expect(item(page, "Slides")).to_have_count(0)
    page.get_by_role("button", name="2 files not shown").click()
    expect(window(page)).to_contain_text("Week 3/essay.docx")
    window(page).get_by_role("button", name="Close").click()
    # Deleting the folder leaves the essay where it is.
    row_menu(page, "Week 3", "Delete")
    wait_files(page, "Lab.ipynb", "Lab (other copy).ipynb", "Slides/", "Slides/talk.pptx", "Week 3/", "Week 3/.DS_Store", "Week 3/essay.docx")
    look(page)
    page.wait_for_timeout(500)
    expect(item(page, "Week 3")).to_have_count(0)
    assert page.errors == []


def test_a_folder_that_holds_other_things_loses_none_of_them(folder):
    page = folder
    named_notebook(page, "Lab")
    page.locator("input[aria-label='Add files']").set_input_files([{"name": "marks.csv", "mimeType": "text/csv", "buffer": b"mine"}])
    expect(item(page, "marks.csv")).to_be_visible()
    for path in ("essay.docx", "marks.csv", "Photos/me.png"):
        write(page, path, f"their {path}")
    keep_in_folder(page)
    expect(window(page)).to_contain_text("The dewcode folder has other things in it")
    expect(window(page)).to_contain_text("It holds 3 files and no notebooks.")
    window(page).get_by_role("button", name="Use it anyway").click()
    expect(window(page)).to_contain_text("One name was in both places, so both are kept.")
    window(page).get_by_role("button", name="Done").click()
    saved(page)
    wait_files(page, "Lab.ipynb", "Photos/", "Photos/me.png", "essay.docx", "marks (other copy).csv", "marks.csv")
    for path, text in {"essay.docx": "their essay.docx", "marks.csv": "their marks.csv", "Photos/me.png": "their Photos/me.png", "marks (other copy).csv": "mine"}.items():
        assert page.evaluate("p => disk.read(p)", path) == text


def test_a_renamed_folder_takes_along_what_is_not_shown(folder):
    page = folder
    start(page)
    write(page, "Week 3/marks.csv", "name,mark\n")
    write(page, "Week 3/data/essay.docx", "words")
    look(page)
    row_menu(page, "Week 3", "Rename")
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type("Week 03")
    page.keyboard.press("Enter")
    wait_files(page, "Lab.ipynb", "Week 03/", "Week 03/data/", "Week 03/data/essay.docx", "Week 03/marks.csv")
    # A file changed on the computer a moment before, and not yet read, isn't missed.
    page.evaluate("""async () => {
      await disk.write('Week 03/marks.csv', 'mark,name\\n');
      await mine.change('planRename', 'Week 03', 'Week 3a');
    }""")
    until(page, "async () => (await mine.text('marks.csv')).startsWith('mark,name') && (await disk.list()).includes('Week 3a/marks.csv')")
    row_menu(page, "Week 3a", "Rename")
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type("Week 03")
    page.keyboard.press("Enter")
    wait_files(page, "Lab.ipynb", "Week 03/", "Week 03/data/", "Week 03/data/essay.docx", "Week 03/marks.csv")
    # A new folder can have the old name again, and changing capitals alone is safe.
    new_folder(page, "Week 3")
    row_menu(page, "Week 03", "Rename")
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type("week 03")
    page.keyboard.press("Enter")
    wait_files(page, "Lab.ipynb", "Week 3/", "week 03/", "week 03/data/", "week 03/data/essay.docx", "week 03/marks.csv")
    assert page.errors == []


def test_a_folder_arriving_as_another_takes_its_name_leaves_one_of_each(folder):
    page = folder
    start(page)
    new_folder(page, "Draft")
    wait_files(page, "Draft/", "Lab.ipynb")
    # The rename happens here while the new folder is being read.
    page.evaluate("""async () => {
      const read = FileSystemFileHandle.prototype.getFile;
      FileSystemFileHandle.prototype.getFile = async function () {
        if (this.name === 'marks.csv' && !window.renamed) { window.renamed = true; await mine.change('planRename', 'Draft', 'Week 9'); }
        return read.call(this);
      };
      await disk.write('Week 9/marks.csv', 'name,mark');
    }""")
    look(page)
    wait_files(page, "Lab.ipynb", "Week 9 (other copy)/", "Week 9 (other copy)/marks.csv", "Week 9/")
    names = until(page, """async () => {
      const names = (await mine.all()).filter((i) => i.kind === 'folder').map((i) => i.name);
      return names.length === 2 && names;
    }""")
    assert len(set(names)) == 2, names
    assert page.errors == []


# Another program has these files open, as Word and Excel do on Windows: they
# can be read there, and not written, moved or deleted. window.letGo() closes them.
HELD_OPEN = """async (paths) => {
  let held = await Promise.all(paths.map(async (p) => (await disk.dir(p)).getFileHandle(p.split('/').pop())));
  window.letGo = () => { held = []; };
  const refuse = async (handle) => { for (const h of held) if (handle && await h.isSameEntry(handle)) throw new DOMException('in use', 'NoModificationAllowedError'); };
  const { move, createWritable } = FileSystemFileHandle.prototype;
  const { removeEntry } = FileSystemDirectoryHandle.prototype;
  FileSystemFileHandle.prototype.move = async function (...a) { await refuse(this); return move.apply(this, a); };
  FileSystemFileHandle.prototype.createWritable = async function (...a) { await refuse(this); return createWritable.apply(this, a); };
  FileSystemDirectoryHandle.prototype.removeEntry = async function (name, ...a) { await refuse(await this.getFileHandle(name).catch(() => null)); return removeEntry.call(this, name, ...a); };
}"""


def test_a_folder_with_a_file_open_elsewhere_is_renamed_once_it_is_closed(folder):
    page = folder
    start(page)
    write(page, "Week 3/essay.docx", "words")
    write(page, "Week 3/a first.csv", "a")
    write(page, "Week 3/marks.csv", "name,mark")
    look(page)
    expect(item(page, "Week 3")).to_be_visible()
    before = files(page)
    page.evaluate(HELD_OPEN, ["Week 3/essay.docx"])
    row_menu(page, "Week 3", "Rename")
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type("Week 03")
    page.keyboard.press("Enter")
    line = page.locator(".work-folder")
    expect(line).to_contain_text("Week 03 is still called Week 3", timeout=10_000)
    # Nothing is left half done, however often it tries, and it says so once.
    page.evaluate("""() => { window.said = 0; new MutationObserver(() => { window.said++; }).observe(document.querySelector('.work-folder'), { childList: true, subtree: true, characterData: true }); }""")
    for _ in range(4):
        look(page)
        page.wait_for_timeout(600)
    wait_files(page, *before)  # each try moves what it can, then puts it back
    assert page.evaluate("window.said") == 0
    expect(page.locator(".toast")).to_have_count(0)
    expect(page.locator(".tree-row .tree-name", has_text="Week")).to_have_text(["Week 03"])
    # What can go meanwhile, goes.
    add_cell(page, "python", "x = 1")
    wait_text(page, "Lab.ipynb", "x = 1")
    saved(page)
    # Closed there, the folder takes its name, with everything in it.
    page.evaluate("letGo()")
    look(page)
    wait_files(page, "Lab.ipynb", "Week 03/", "Week 03/a first.csv", "Week 03/essay.docx", "Week 03/marks.csv")
    expect(line).to_have_text("In your dewcode folder")
    assert page.errors == []


def test_a_file_open_elsewhere_is_written_and_deleted_once_it_is_closed(folder):
    page = folder
    start(page)
    add_cell(page, "python", "x = 1")
    write(page, "marks.csv", "name,mark")
    look(page)
    expect(item(page, "marks.csv")).to_be_visible()
    wait_text(page, "Lab.ipynb", "x = 1")
    saved(page)
    page.evaluate(HELD_OPEN, ["Lab.ipynb", "marks.csv"])
    row_menu(page, "marks.csv", "Delete")
    line = page.locator(".work-folder")
    expect(line).to_contain_text("marks.csv is still in your dewcode folder", timeout=10_000)
    set_code(page, page.locator("#cells .cm-content").first, "x = 2")
    # Saved, and not said to be in the folder until it is.
    expect(page.locator(".saved-note")).to_have_text("Saved in this browser, not yet in your dewcode folder", timeout=10_000)
    expect(line).to_contain_text("So too for 1 more")
    assert files(page) == ["Lab.ipynb", "marks.csv"]
    page.evaluate("letGo()")
    look(page)
    wait_files(page, "Lab.ipynb")
    wait_text(page, "Lab.ipynb", "x = 2")
    saved(page)
    expect(item(page, "marks.csv")).to_have_count(0)
    assert page.errors == []


def test_a_file_saved_elsewhere_as_dewcode_writes_it_is_kept_too(folder):
    page = folder
    start(page)
    add_cell(page, "python", "x = 1")
    wait_text(page, "Lab.ipynb", "x = 1")
    saved(page)
    # Once, as dewcode is about to finish writing, another program saves the
    # same file first: over one that was there, then in the place of a new one.
    page.evaluate("""() => {
      const { write } = FileSystemWritableFileStream.prototype;
      window.first = null;
      FileSystemWritableFileStream.prototype.write = async function (...a) {
        const theirs = window.first;
        window.first = null;
        if (theirs) await disk.write(...theirs);
        return write.apply(this, a);
      };
    }""")
    page.evaluate("t => { window.first = ['Lab.ipynb', t]; }", ipynb("x = 'there'"))
    set_code(page, page.locator("#cells .cm-content").first, "x = 'here'")
    wait_files(page, "Lab.ipynb", "Lab (other copy).ipynb")
    wait_text(page, "Lab.ipynb", "'here'")
    wait_text(page, "Lab (other copy).ipynb", "'there'")
    page.evaluate("t => { window.first = ['Next.ipynb', t]; }", ipynb("y = 'there'"))
    named_notebook(page, "Next")
    add_cell(page, "python", "y = 'here'")
    until(page, """async () => {
      const all = await disk.texts();
      return ["y = 'here'", "y = 'there'"].every((words) => all.some((text) => text.includes(words)));
    }""")
    assert page.errors == []


@pytest.mark.parametrize("how", ["moved", "copied"])
@pytest.mark.parametrize("old, new", [("marks.txt", "scores.txt"), ("Week 3", "Week 03"), ("Week 3", "week 3")])
def test_a_file_saved_elsewhere_as_dewcode_renames_it_is_read(folder, old, new, how):
    page = folder
    start(page)
    path = "marks.txt" if old == "marks.txt" else f"{old}/marks.txt"
    write(page, path, "one")
    look(page)
    expect(item(page, old)).to_be_visible()
    # Another program saves the file as it is about to move or, where a file
    # can't be moved and is copied, as the copy is made.
    page.evaluate("""([path, how]) => {
      const { move } = FileSystemFileHandle.prototype;
      const { write } = FileSystemWritableFileStream.prototype;
      let first = true;
      const theirs = async () => { if (first) { first = false; await disk.write(path, 'one and two'); } };
      FileSystemFileHandle.prototype.move = async function (...a) {
        if (how === 'copied') throw new DOMException('no', 'NotSupportedError');
        await theirs();
        return move.apply(this, a);
      };
      FileSystemWritableFileStream.prototype.write = async function (...a) { if (how === 'copied') await theirs(); return write.apply(this, a); };
    }""", [path, how])
    row_menu(page, old, "Rename")
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type(new)
    page.keyboard.press("Enter")
    wait_files(page, *sorted({"Lab.ipynb", new if old == "marks.txt" else f"{new}/", new if old == "marks.txt" else f"{new}/marks.txt"}))
    until(page, "async (name) => (await mine.text(name)) === 'one and two'", new if old == "marks.txt" else "marks.txt")
    assert page.errors == []


def test_a_folder_moves_whole_though_a_file_in_it_goes_meanwhile(folder):
    page = folder
    start(page)
    write(page, "Week 3/a.txt", "a")
    write(page, "Week 3/b.txt", "b")
    write(page, "Week 3/Notes/c.txt", "c")
    look(page)
    expect(item(page, "Week 3")).to_be_visible()
    # As the first of them is moved, another program deletes the next.
    page.evaluate("""() => {
      const { move } = FileSystemFileHandle.prototype;
      let first = true;
      FileSystemFileHandle.prototype.move = async function (...a) {
        if (first) {
          first = false;
          const week = await disk.dir('Week 3/x');
          await week.removeEntry(this.name === 'a.txt' ? 'b.txt' : 'a.txt');
        }
        return move.apply(this, a);
      };
    }""")
    row_menu(page, "Week 3", "Rename")
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type("Week 03")
    page.keyboard.press("Enter")
    until(page, """async () => {
      const all = await disk.list();
      return all.length === 5 && all.includes('Week 03/Notes/c.txt') && all.every((p) => !p.startsWith('Week 3/'));
    }""")
    page.wait_for_timeout(1500)  # and stays so
    assert len(page.evaluate("disk.list()")) == 5, page.evaluate("disk.list()")
    assert page.errors == []


# Change My work at the moment dewcode reads a file of this name in the folder.
AS_IT_IS_READ = """([name, ...change]) => {
  const read = FileSystemFileHandle.prototype.getFile;
  FileSystemFileHandle.prototype.getFile = async function () {
    if (this.name === name) {
      FileSystemFileHandle.prototype.getFile = read;
      await mine.change(...change);
    }
    return read.call(this);
  };
}"""


def test_a_file_that_arrives_as_its_folder_goes_is_still_in_my_work(folder):
    page = folder
    start(page)
    new_folder(page, "Week 1")
    wait_files(page, "Lab.ipynb", "Week 1/")
    write(page, "Week 1/marks.csv", "name,mark")
    page.evaluate(AS_IT_IS_READ, ["marks.csv", "planDelete", "Week 1"])
    look(page)
    until(page, "async () => !!(await mine.named('marks.csv'))")
    open_row(page, "Week 1")
    expect(item(page, "marks.csv")).to_be_visible()
    assert files(page) == ["Lab.ipynb", "Week 1/", "Week 1/marks.csv"]
    # Changed on the computer as it is moved here: the change and the move both hold.
    write(page, "Week 1/marks.csv", "name,mark\nAoife,71")
    page.evaluate(AS_IT_IS_READ, ["marks.csv", "planMove", "marks.csv", None])
    look(page)
    wait_files(page, "Lab.ipynb", "Week 1/", "marks.csv")
    wait_text(page, "marks.csv", "Aoife")
    expect(item(page, "marks.csv")).to_have_attribute("aria-level", "1")
    assert page.errors == []


@needs_python
def test_code_reads_and_writes_the_folder(folder):
    page = folder
    start(page)
    cell = add_cell(page, "python", "open('out.txt', 'w').write('from code')\nimport os; os.makedirs('data', exist_ok=True)")
    run(page, cell)
    wait_text(page, "out.txt", "from code")
    wait_files(page, "Lab.ipynb", "data/", "out.txt")
    write(page, "data/marks.csv", "changed outside")
    look(page)
    open_row(page, "data")
    expect(item(page, "marks.csv")).to_be_visible()
    reader = add_cell(page, "python", "print(open('data/marks.csv').read())")
    run(page, reader)
    assert "changed outside" in output(reader)
    assert page.errors == []


def test_a_change_in_the_folder_shows_here(folder):
    page = folder
    start(page)
    add_cell(page, "python", "x = 1")
    wait_text(page, "Lab.ipynb", "x = 1")
    saved(page)
    address = page.evaluate("location.hash")
    # Changed by another program: the notebook on show follows, where it is.
    write(page, "Lab.ipynb", ipynb("x = 'from another computer'"))
    look(page)
    expect(page.locator("#cells .cm-content").first).to_contain_text("from another computer")
    # Files and folders appear, and a renamed notebook is still that notebook.
    write(page, "Week 4/data.csv", "a,b\n")
    page.evaluate("disk.rename('Lab.ipynb', 'Week 4/Lab one.ipynb')")
    look(page)
    open_row(page, "Week 4")
    expect(item(page, "data.csv")).to_be_visible()
    expect(item(page, "Lab one")).to_be_visible()
    expect(page.get_by_label("Notebook name")).to_have_value("Lab one")
    assert page.evaluate("location.hash") == address
    # The line that says why it changed outlasts the folder's own "Saved in…".
    expect(page.locator("#main .saved-note")).to_contain_text("Changed somewhere else just now")
    # Deleted there: in Recently deleted here, and back in the folder with Put back.
    page.evaluate("disk.remove('Week 4/data.csv')")
    look(page)
    expect(page.locator(".toast")).to_contain_text("removed from your dewcode folder")
    expect(item(page, "data.csv")).to_have_count(0)
    open_row(page, "Recently deleted")
    page.get_by_role("button", name="Put back data.csv").click()
    wait_files(page, "Week 4/", "Week 4/Lab one.ipynb", "Week 4/data.csv")
    assert page.errors == []


def test_a_notebook_seen_half_copied_is_the_notebook_once_it_arrives(folder):
    page = folder
    start(page)
    write(page, "Late.ipynb", "")
    look(page)
    expect(item(page, "Late.ipynb")).to_be_visible()
    write(page, "Late.ipynb", ipynb("late = 1"))
    look(page)
    expect(item(page, "Late")).to_be_visible()
    expect(item(page, "Late.ipynb")).to_have_count(0)
    page.wait_for_timeout(800)
    assert "late = 1" in page.evaluate("disk.read('Late.ipynb')")
    # Broken by another program: ours is written again, and the broken one kept.
    saved(page)
    write(page, "Late.ipynb", '{"cells": [')
    look(page)
    wait_files(page, "Lab.ipynb", "Late.ipynb", "Late (other copy).ipynb")
    wait_text(page, "Late.ipynb", "late = 1")
    assert page.errors == []


def test_out_of_reach_the_work_goes_on_and_both_changes_are_kept(folder):
    page = folder
    start(page)
    add_cell(page, "python", "x = 1")
    wait_text(page, "Lab.ipynb", "x = 1")
    saved(page)
    # The next day, in a tab: the browser wants a press first.
    page.evaluate("localStorage.setItem('test-lapsed', '1')")
    page.reload()
    wait_for_notebook(page)
    expect(page.locator(".saved-note")).to_have_text("Saved in this browser, not yet in your dewcode folder")
    set_code(page, page.locator("#cells .cm-content").first, "x = 'here'")
    page.wait_for_timeout(900)
    assert "here" not in page.evaluate("disk.read('Lab.ipynb')")
    write(page, "Lab.ipynb", ipynb("x = 'there'"))
    page.get_by_role("button", name="Reconnect your dewcode folder").click()
    wait_files(page, "Lab.ipynb", "Lab (other copy).ipynb")
    wait_text(page, "Lab.ipynb", "'here'")
    wait_text(page, "Lab (other copy).ipynb", "'there'")
    expect(page.locator(".toast")).to_contain_text("Both are kept: Lab.ipynb is the one from here")
    saved(page)
    assert page.errors == []


def test_changing_and_stopping_leave_the_files_alone(folder):
    page = folder
    start(page)
    page.locator(".column-foot").get_by_role("button", name="Your folder…").click()
    page.evaluate("window.pickable = 'second'")
    window(page).get_by_role("button", name="Choose another…").click()
    expect(window(page)).to_contain_text("Your dewcode folder keeps the files it had.")
    window(page).get_by_role("button", name="Done").click()
    wait_files(page, "Lab.ipynb", root="second")
    assert files(page) == ["Lab.ipynb"]
    page.locator(".column-foot").get_by_role("button", name="Your folder…").click()
    window(page).get_by_role("button", name="Stop using it").click()
    window(page).get_by_role("button", name="Stop using it").click()
    expect(page.locator(".saved-note")).to_have_text("Saved in this browser")
    named_notebook(page, "After")
    page.wait_for_timeout(700)
    assert files(page, "second") == ["Lab.ipynb"]
    expect(item(page, "Lab")).to_be_visible()
    assert page.errors == []


def test_two_tabs_share_the_folder(folder):
    page = folder
    start(page)
    other = page.context.new_page()
    other.add_init_script(STAND_IN)
    other.goto("#/")
    wait_for_notebook(other)
    expect(other.locator(".work-folder")).to_have_text("In your dewcode folder")
    named_notebook(other, "Second")
    wait_files(page, "Lab.ipynb", "Second.ipynb")
    expect(item(page, "Second")).to_be_visible()
    new_folder(page, "Week 1")
    wait_files(page, "Lab.ipynb", "Second.ipynb", "Week 1/")
    expect(item(other, "Week 1")).to_be_visible()
    look(other)
    look(page)
    page.wait_for_timeout(800)
    assert files(page) == ["Lab.ipynb", "Second.ipynb", "Week 1/"]
    assert page.errors == []


def test_a_first_save_offers_a_folder_once(folder):
    page = folder
    page.goto("#/tour")
    page.evaluate("localStorage.removeItem('dewcode:install-asked')")
    page.add_init_script("localStorage.removeItem('dewcode:install-asked')")
    new_notebook(page)
    add_cell(page, "python", "x = 1")
    notice = page.get_by_role("dialog", name="Keep your work in a folder?")
    notice.get_by_role("button", name="Show me how").click()
    expect(window(page)).to_contain_text("Where to put the folder")


def test_a_browser_without_folders_offers_none(page):
    page.add_init_script("delete window.showDirectoryPicker;")
    named_notebook(page, "Lab")
    expect(page.locator(".column-foot").get_by_role("button", name="Keep in a folder…")).to_be_hidden()
    expect(page.locator(".saved-note")).to_have_text("Saved in this browser")
