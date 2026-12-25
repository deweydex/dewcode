"""My work in a folder on the computer.

The browser's own window can't be driven from a test, so showDirectoryPicker is
replaced by one that hands over a folder in the browser's private file system.
It is the same kind of folder to dewcode: the same calls read, write, watch and
delete in it. What no test here can do is press the buttons in the browser's own
window, or stand in for OneDrive.
"""


import pytest
from conftest import needs_python
from helpers import add_cell, new_notebook, output, run, set_code, shown, wait_for_notebook
from mywork import item, named_notebook, new_folder, open_row, row_menu
from playwright.sync_api import expect
from realfolder import STAND_IN, files, ipynb, keep_in_folder, look, saved, start, wait_files, wait_text, window, write


@pytest.fixture
def folder(page):
    page.add_init_script(STAND_IN)
    return page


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
    page.get_by_role("textbox", name="Notebook name").fill("What is 2?")
    wait_files(page, "Week 3/", "Week 3/What is 2-.ipynb")
    expect(item(page, "What is 2?")).to_be_visible()
    row_menu(page, "Week 3", "Delete")
    wait_files(page)
    # Nothing is left, so the Tour shows: no notebook is made to fill the gap.
    expect(page.locator(".nb-name:visible")).to_have_value("Tour")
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


def test_a_file_open_elsewhere_is_written_deleted_or_moved_once_it_is_closed(folder):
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
    expect(page.locator(".saved-note:visible")).to_have_text("Saved in this browser, not yet in your dewcode folder", timeout=10_000)
    expect(line).to_contain_text("So too for 1 more")
    assert files(page) == ["Lab.ipynb", "marks.csv"]
    page.evaluate("letGo()")
    look(page)
    wait_files(page, "Lab.ipynb")
    wait_text(page, "Lab.ipynb", "x = 2")
    saved(page)
    expect(item(page, "marks.csv")).to_have_count(0)
    # A folder can't take its new name while a file in it is open. The line
    # says so once, however often dewcode tries again.
    write(page, "Week 3/essay.docx", "words")
    write(page, "Week 3/data.csv", "a,b")
    look(page)
    page.evaluate(HELD_OPEN, ["Week 3/essay.docx"])
    row_menu(page, "Week 3", "Rename")
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type("Week 03")
    page.keyboard.press("Enter")
    expect(line).to_contain_text("Week 03 is still called Week 3", timeout=10_000)
    line.evaluate("(line) => { window.said = 0; new MutationObserver(() => { window.said++; }).observe(line, { childList: true, subtree: true, characterData: true }); }")
    for _ in range(2):
        look(page)
        page.wait_for_timeout(600)
    assert page.evaluate("window.said") == 0
    page.evaluate("letGo()")
    look(page)
    wait_files(page, "Lab.ipynb", "Week 03/", "Week 03/data.csv", "Week 03/essay.docx")
    expect(line).to_have_text("In your dewcode folder")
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
    expect(page.get_by_role("textbox", name="Notebook name")).to_have_value("Lab one")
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
    expect(page.locator(".saved-note:visible")).to_have_text("Saved in this browser, not yet in your dewcode folder")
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
    expect(page.locator(".saved-note:visible")).to_have_text("Saved in this browser")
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
    # It covers neither the cells nor the button it is about.
    page.set_viewport_size({"width": 1536, "height": 730})   # an HD laptop, as Windows sets it up
    box = notice.bounding_box()
    assert box["x"] + box["width"] < shown(page).locator(".cell").bounding_box()["x"]
    assert box["y"] + box["height"] <= page.locator(".column-foot").get_by_role("button", name="Keep in a folder…").bounding_box()["y"]
    notice.get_by_role("button", name="Show me how").click()
    expect(window(page)).to_contain_text("Where to put the folder")
