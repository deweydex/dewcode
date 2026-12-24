"""A file in My work opens in the page: its text to edit, a table as a table,
a picture as a picture. Nothing is lost on the way: not a file's bytes, not
what was typed, not the names Python holds for the notebook left behind."""

import re
import struct
import zlib

from conftest import needs_python
from helpers import add_cell, new_notebook, output, press_in_page, run, set_code, wait_for_notebook
from playwright.sync_api import expect
from test_real_folder import STAND_IN, ipynb, look, start, wait_text, write


def tree(page):
    return page.get_by_role("tree", name="My work")


def item(page, name):
    return tree(page).get_by_role("treeitem", name=name, exact=True)


def add_files(page, *files):
    """Files, as (name, bytes), into the folder of what is on show."""
    page.locator("input[aria-label='Add files']").set_input_files(
        [{"name": name, "mimeType": "application/octet-stream", "buffer": body} for name, body in files])
    for name, _ in files:
        expect(item(page, name)).to_be_visible()


def row_menu(page, name, choice):
    item(page, name).locator(":scope > .tree-row .column-more").click()
    page.get_by_role("menuitem", name=choice, exact=True).click()


def test_a_py_file_opens_as_a_notebook_beside_it_and_stays_as_it_is(page):
    page.goto("#/new")
    page.wait_for_selector(".empty-notebook")
    add_files(page, ("lab.py", b"# %%\nx = 1\n\n# %% [markdown]\n# ## Notes\n"), ("notes.txt", b"hello"))
    before = page.evaluate("location.hash")
    row_menu(page, "lab.py", "Open as a notebook")
    page.wait_for_function("h => location.hash !== h", arg=before)
    wait_for_notebook(page)
    expect(page.locator(".nb-name")).to_have_value("lab")
    expect(page.locator(".cell[data-kind=python] .cm-content")).to_have_text("x = 1")
    expect(page.locator(".cell[data-kind=text]")).to_contain_text("Notes")
    expect(item(page, "lab.py")).to_be_visible()
    # Only a .py is offered it.
    item(page, "notes.txt").locator(":scope > .tree-row .column-more").click()
    expect(page.get_by_role("menuitem", name="Rename")).to_be_visible()
    expect(page.get_by_role("menuitem", name="Open as a notebook")).to_have_count(0)
    assert page.errors == []


def title(page):
    return page.get_by_role("textbox", name="File's name")


def words(page, name):
    """The editor holding a file's text."""
    return page.get_by_role("textbox", name=f"{name}, its text")


def open_file(page, name):
    item(page, name).locator(":scope > .tree-row .tree-name").click()
    expect(title(page)).to_have_value(name)


def lab(page, *files):
    """A notebook called Lab, with these files beside it."""
    new_notebook(page)
    page.locator(".nb-name").fill("Lab")
    expect(item(page, "Lab")).to_be_visible()
    if files:
        add_files(page, *files)


def view(page, name):
    page.get_by_role("group", name="Show the file as").get_by_role("button", name=name).click()


def saved(page):
    page.locator(".file-page .saved-note", has_text="Saved in this browser").wait_for()


def held(page, name):
    """What My work holds for a file: the bytes its Download gives."""
    with page.expect_download() as info:
        row_menu(page, name, "Download")
    assert info.value.suggested_filename == name
    with open(info.value.path(), "rb") as f:
        return f.read()


def back(page, name="Lab"):
    page.get_by_role("link", name=name).and_(page.locator(".bar-back")).click()
    wait_for_notebook(page)
    expect(page.locator(".nb-name:visible")).to_have_value(name)


def picture(width, height):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    rows = b"".join(b"\0" + b"\x30\x60\xa0" * width for _ in range(height))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")


def test_a_file_opens_at_an_address_of_its_own_and_saves_as_it_is_written(page):
    lab(page, ("notes.txt", b"first\n"))
    open_file(page, "notes.txt")
    assert page.evaluate("location.hash").startswith("#/f/")
    expect(item(page, "notes.txt")).to_have_attribute("aria-current", "page")
    set_code(page, words(page, "notes.txt"), "first\nsecond\n")
    saved(page)
    page.reload()
    expect(title(page)).to_have_value("notes.txt")
    expect(words(page, "notes.txt")).to_contain_text("second")
    # Typed and left at once: the browser going elsewhere doesn't lose it.
    words(page, "notes.txt").click()
    page.keyboard.press("ControlOrMeta+End")
    page.keyboard.type("third")
    page.reload()
    expect(words(page, "notes.txt")).to_contain_text("third")
    assert held(page, "notes.txt") == b"first\nsecond\nthird"
    # Undo and Back do what they do anywhere.
    page.go_back()
    expect(page.locator(".nb-name:visible")).to_have_value("Lab")
    page.go_forward()
    expect(title(page)).to_have_value("notes.txt")
    assert page.errors == []


@needs_python
def test_the_notebook_left_for_a_file_keeps_its_python_and_sees_the_edit_at_once(page):
    lab(page, ("tools.py", b"def double(n):\n    return n + n\n"), ("notes.txt", b"old"))
    cell = add_cell(page, "python", "kept = 41\nopen('notes.txt').read()")
    run(page, cell)
    assert "old" in output(cell)
    open_file(page, "notes.txt")
    set_code(page, words(page, "notes.txt"), "new words")
    back(page)  # at once, before the half second a save waits
    # The outputs are there, nothing has started again, and the name is kept.
    assert "old" in output(cell)
    cell = add_cell(page, "python", "print(kept + 1, open('notes.txt').read())")
    run(page, cell)
    assert "42 new words" in output(cell)
    # From one file to another, and back: still the same Python.
    open_file(page, "notes.txt")
    open_file(page, "tools.py")
    back(page)
    cell = add_cell(page, "python", "import tools\nprint(tools.double(kept))")
    run(page, cell)
    assert "82" in output(cell)
    # Another notebook is another Python: this one is over.
    page.goto("#/new")
    page.wait_for_selector(".empty-notebook")
    expect(page.locator(".workbench")).to_have_count(1)
    assert page.errors == []


@needs_python
def test_running_code_can_be_stopped_from_a_files_page(page):
    lab(page, ("notes.txt", b"words"))
    cell = add_cell(page, "python", "n = 5\nprint('going')\nwhile True:\n    pass")
    page.locator(".python-chip", has_text=re.compile("^Python")).wait_for(timeout=180_000)
    cell.locator(".run-button").click()
    expect(cell.locator(".output")).to_contain_text("going")  # n has its value by now
    open_file(page, "notes.txt")
    page.get_by_role("button", name="Stop").click()
    expect(page.get_by_role("button", name="Stop")).to_be_hidden()
    back(page)
    expect(cell.locator(".output")).to_contain_text("Stopped")
    cell = add_cell(page, "python", "print(n)")
    run(page, cell)
    assert "5" in output(cell)
    assert page.errors == []


def test_a_csv_shows_as_a_table_and_as_its_text(page):
    lab(page, ("marks.csv", b'name,mark,note\r\n"Byrne, Aoife",71,"two\r\nlines"\r\nSam,64,"said ""yes"""\r\n\r\n'))
    open_file(page, "marks.csv")
    table = page.get_by_role("region", name="marks.csv as a table")
    expect(table.get_by_role("columnheader")).to_have_text(["name", "mark", "note"])
    expect(table.get_by_role("row")).to_have_count(3)
    cells = table.get_by_role("cell")
    expect(cells.nth(0)).to_have_text("Byrne, Aoife")
    assert cells.nth(2).inner_text() == "two\nlines"
    expect(cells.nth(5)).to_have_text('said "yes"')
    expect(page.locator(".file-page")).to_contain_text("2 rows and 3 columns")
    # The text is what is edited, and the table follows it.
    view(page, "Text")
    words(page, "marks.csv").click()
    page.keyboard.press("ControlOrMeta+End")
    page.keyboard.type("Mia,80,new")
    view(page, "Table")
    expect(table.get_by_role("row")).to_have_count(4)
    saved(page)
    # Looking at it changed nothing; the line typed ends as the others do.
    assert held(page, "marks.csv") == b'name,mark,note\r\n"Byrne, Aoife",71,"two\r\nlines"\r\nSam,64,"said ""yes"""\r\n\r\nMia,80,new'
    assert page.errors == []


def test_a_long_table_says_how_many_rows_it_has(page):
    rows = "".join(f"{i},{i * 2}\n" for i in range(5000))
    lab(page, ("long.csv", f"a,b\n{rows}".encode()))
    open_file(page, "long.csv")
    expect(page.locator(".file-page")).to_contain_text("5,000 rows and 2 columns. The first 300 rows are shown.")
    expect(page.get_by_role("region", name="long.csv as a table").get_by_role("row")).to_have_count(301)


@needs_python
def test_the_code_a_files_page_offers_reads_it_from_the_notebook(page):
    lab(page, ("prices.csv", "item;price\nCafé;3\n".encode("cp1252")), ("circle.png", picture(12, 7)), ("info.json", b'\xef\xbb\xbf{"tries": 3}'))
    # The files are a folder away, so the path must be from the notebook's folder.
    page.get_by_role("button", name="New notebook, folder or files").click()
    page.get_by_role("menuitem", name="New folder").click()
    page.locator(".tree-rename").fill("data 1")
    page.keyboard.press("Enter")
    for name in ("prices.csv", "circle.png", "info.json"):
        row_menu(page, name, "Move to…")
        page.get_by_role("dialog").get_by_label("data 1").check()
        page.get_by_role("dialog").get_by_role("button", name="Move").click()
        expect(item(page, name)).to_have_attribute("aria-level", "2")
    for name, shows in (("prices.csv", "Café"), ("info.json", "3"), ("circle.png", None)):
        open_file(page, name)
        if name == "circle.png":
            expect(page.locator(".file-page")).to_contain_text("12 × 7 pixels")
            expect(page.get_by_role("img", name="circle.png")).to_be_visible()
        page.get_by_role("button", name="Copy this code").click()
        code = page.evaluate("navigator.clipboard.readText()")
        assert f"data 1/{name}" in code
        back(page)
        cell = add_cell(page, "python", code)
        run(page, cell)
        if shows:
            assert shows in output(cell)
        else:
            expect(cell.locator(".output img")).to_be_visible()
    assert page.errors == []


def test_a_file_is_never_damaged_by_being_opened(page):
    """Windows' line endings and the mark at the start stay; an encoding that
    dewcode can't write back is for reading only; a file that isn't text says
    what it is."""
    windows = b"\xef\xbb\xbfone\r\ntwo\r\nthree\r\n"
    old = "Zoé\r\nMontréal\r\n".encode("cp1252")
    database = b"SQLite format 3\0" + bytes(range(256)) * 4
    lab(page, ("windows.txt", windows), ("old.txt", old), ("school.db", database), ("strange.dat", bytes(range(256))))
    open_file(page, "windows.txt")
    set_code(page, words(page, "windows.txt"), "one\n2\nthree\n")
    saved(page)
    assert held(page, "windows.txt") == b"\xef\xbb\xbfone\r\n2\r\nthree\r\n"

    open_file(page, "old.txt")
    expect(words(page, "old.txt")).to_contain_text("Montréal")
    expect(page.locator(".file-note")).to_contain_text("can be read here but not changed")
    words(page, "old.txt").click()
    page.keyboard.type("typed")
    expect(words(page, "old.txt")).not_to_contain_text("typed")
    assert held(page, "old.txt") == old

    open_file(page, "school.db")
    expect(page.locator(".file-note")).to_contain_text("An SQLite database")
    with page.expect_download() as info:
        page.locator(".file-note").get_by_role("button", name="Download").click()
    with open(info.value.path(), "rb") as f:
        assert f.read() == database
    open_file(page, "strange.dat")
    expect(page.locator(".file-note")).to_contain_text("isn't text")
    assert page.errors == []


def test_a_very_long_file_shows_its_beginning_and_says_so(page):
    long = b"a line of a long log\n" * 150_000
    lab(page, ("log.txt", long), ("one-line.json", b'{"a": "' + b"x" * 300_000 + b'"}'),
        ("just-under.txt", (b"y" * 99_000 + b"\n") * 20))
    for name, begins in (("log.txt", "a line of a long log"), ("one-line.json", '{"a": "xxx')):
        open_file(page, name)
        expect(page.locator(".file-note")).to_contain_text("too long to change here")
        expect(words(page, name)).to_contain_text(begins)
        words(page, name).click()
        page.keyboard.type("typed")
        expect(words(page, name)).not_to_contain_text("typed")
    # Lines just short of too long still open at once.
    open_file(page, "just-under.txt")
    expect(words(page, "just-under.txt")).to_be_visible()
    assert held(page, "log.txt") == long
    assert page.errors == []


@needs_python
def test_a_file_code_writes_while_it_is_open_shows_the_new_contents_and_typing_is_kept(page):
    lab(page, ("log.txt", b"start\n"))
    cell = add_cell(page, "python", "import time\nopen('log.txt', 'w').write('from code\\n')\ntime.sleep(3)")
    page.locator(".python-chip", has_text=re.compile("^Python")).wait_for(timeout=180_000)
    cell.locator(".run-button").click()
    open_file(page, "log.txt")
    expect(words(page, "log.txt")).to_contain_text("start")
    expect(words(page, "log.txt")).to_contain_text("from code", timeout=30_000)
    # Undo brings back what was there.
    words(page, "log.txt").click()
    page.keyboard.press("ControlOrMeta+z")
    expect(words(page, "log.txt")).to_contain_text("start")
    saved(page)
    # Written by both at once: both are kept, and Python has what the page has.
    back(page)
    cell.locator(".run-button").click()
    open_file(page, "log.txt")
    set_code(page, words(page, "log.txt"), "typed here\n")
    expect(page.locator(".toast")).to_contain_text("Both are kept", timeout=30_000)
    assert held(page, "log.txt") == b"typed here\n"
    assert held(page, "log (other copy).txt") == b"from code\n"
    back(page)
    cell = add_cell(page, "python", "print(open('log.txt').read(), open('log (other copy).txt').read())")
    run(page, cell)
    assert "typed here" in output(cell)
    assert "from code" in output(cell)
    assert page.errors == []


def test_a_change_in_the_folder_on_the_computer_shows_in_the_open_file(page):
    page.add_init_script(STAND_IN)
    start(page)
    add_cell(page, "python", "x = 1")
    write(page, "notes.txt", "from the folder\r\n")
    look(page)
    open_file(page, "notes.txt")
    expect(words(page, "notes.txt")).to_contain_text("from the folder")
    set_code(page, words(page, "notes.txt"), "from the page\n")
    wait_text(page, "notes.txt", "from the page")
    expect(page.locator(".file-page .saved-note")).to_have_text("Saved in your dewcode folder")
    write(page, "notes.txt", "the folder again\r\n")
    look(page)
    expect(words(page, "notes.txt")).to_contain_text("the folder again")
    expect(page.locator(".file-page .saved-note")).to_contain_text("Changed somewhere else just now")
    # The notebook waiting behind the file changed there too: the file stays,
    # and going back shows the notebook as it is now.
    wait_text(page, "Lab.ipynb", "x = 1")
    write(page, "Lab.ipynb", ipynb("x = 2"))
    look(page)
    expect(title(page)).to_have_value("notes.txt")
    back(page)
    expect(page.locator(".cell .cm-content")).to_have_text("x = 2")
    assert page.errors == []


def test_two_tabs_with_one_file_keep_what_each_wrote(page):
    lab(page, ("notes.txt", b"start"))
    open_file(page, "notes.txt")
    other = page.context.new_page()
    other.goto(page.url)
    expect(words(other, "notes.txt")).to_contain_text("start")
    set_code(page, words(page, "notes.txt"), "from the first")
    expect(words(other, "notes.txt")).to_have_text("from the first")
    # Typed in both before either has saved.
    set_code(page, words(page, "notes.txt"), "first again")
    set_code(other, words(other, "notes.txt"), "second again")
    expect(item(page, "notes (other copy).txt")).to_be_visible()
    kept = {held(page, "notes.txt"), held(page, "notes (other copy).txt")}
    assert kept == {b"first again", b"second again"}


def test_new_file_asks_for_a_name_with_its_ending_and_opens_ready_to_write(page):
    lab(page, ("notes.txt", b"words"))
    page.get_by_role("button", name="New notebook, folder or files").click()
    page.get_by_role("menuitem", name="New file…").click()
    dialog = page.get_by_role("dialog", name="New file")
    box = dialog.get_by_role("textbox")
    expect(box).to_be_focused()
    for wrong, why in (("", "can't be empty"), ("helper", "an ending"), ("Notes.txt", "already has a file"), ("cat.png", "Add files")):
        box.fill(wrong)
        page.keyboard.press("Enter")
        expect(dialog.get_by_role("alert")).to_contain_text(why)
    box.fill("helper.py")
    dialog.get_by_role("button", name="Make it").click()
    expect(title(page)).to_have_value("helper.py")
    expect(words(page, "helper.py")).to_be_focused()
    page.keyboard.type("x = 1")
    saved(page)
    assert held(page, "helper.py") == b"x = 1"
    # A .ipynb is always a notebook.
    page.get_by_role("button", name="New notebook, folder or files").click()
    page.get_by_role("menuitem", name="New file…").click()
    box.fill("Lab 2.ipynb")
    page.keyboard.press("Enter")
    wait_for_notebook(page)
    expect(page.locator(".nb-name:visible")).to_have_value("Lab 2")
    assert page.errors == []


def test_a_files_title_renames_it_and_its_ending_says_what_it_is(page):
    lab(page, ("notes.txt", b"name,mark\nSam,64\n"), ("other.txt", b"x"))
    add_cell(page, "python", "open('notes.txt')")
    open_file(page, "notes.txt")
    title(page).fill("other.txt")
    expect(page.locator(".name-note:visible")).to_contain_text("already has a file")
    page.keyboard.press("Enter")
    expect(title(page)).to_have_value("notes.txt")
    # Lab's code names it, so that is asked first.
    title(page).fill("marks.csv")
    page.keyboard.press("Enter")
    question = page.get_by_role("dialog", name="This will break a path in your code")
    question.get_by_role("button", name="Cancel").click()
    expect(title(page)).to_have_value("notes.txt")
    title(page).fill("marks.csv")
    page.keyboard.press("Enter")
    question.get_by_role("button", name="Rename anyway").click()
    expect(item(page, "marks.csv")).to_be_visible()
    expect(page.get_by_role("region", name="marks.csv as a table")).to_be_visible()
    expect(page).to_have_title(re.compile("^marks.csv"))
    assert page.errors == []


def test_the_keyboard_the_column_and_find_open_a_file(page):
    lab(page, ("guide.md", b"# Week 3\n\nWhat to do.\n\n## Before class\n\nRead [the marks](marks.csv).\n"), ("marks.csv", b"a,b\n1,2\n"))
    item(page, "guide.md").focus()
    page.keyboard.press("Enter")
    expect(title(page)).to_have_value("guide.md")
    # Its headings unfold in the column, as a notebook's do.
    heading = tree(page).get_by_role("treeitem", name="Before class")
    heading.click()
    expect(page.locator(".file-body").get_by_role("heading", name="Before class")).to_be_in_viewport()
    # A link to a file in My work opens it.
    page.locator(".file-body").get_by_role("link", name="the marks").click()
    expect(title(page)).to_have_value("marks.csv")
    # Find opens a file, or shows it in the column.
    page.keyboard.press("ControlOrMeta+k")
    page.keyboard.type("guide")
    expect(page.locator(".find-option[aria-selected=true]")).to_contain_text("guide.md")
    page.keyboard.press("Enter")
    expect(title(page)).to_have_value("guide.md")
    page.keyboard.press("ControlOrMeta+k")
    page.keyboard.type("marks")
    expect(page.locator(".find-option[aria-selected=true]")).to_contain_text("marks.csv")
    page.keyboard.press("Shift+Enter")
    expect(item(page, "marks.csv")).to_be_focused()
    expect(title(page)).to_have_value("guide.md")
    assert page.errors == []


def test_deleting_the_open_file_goes_back_to_its_notebook(page):
    lab(page, ("a.txt", b"a"), ("b.txt", b"b"))
    add_cell(page, "python", "x = 1")
    page.wait_for_selector(".saved-note:text('Saved in this browser')")
    open_file(page, "a.txt")
    page.get_by_role("button", name="More for this file").click()
    page.get_by_role("menuitem", name="Delete").click()
    expect(page.locator(".nb-name:visible")).to_have_value("Lab")
    expect(page.locator(".cell")).to_have_count(1)
    # The notebook deleted while a file is open: the file stays, on its own.
    open_file(page, "b.txt")
    row_menu(page, "Lab", "Delete")
    expect(item(page, "Lab")).to_have_count(0)
    expect(title(page)).to_have_value("b.txt")
    expect(page.locator(".bar-back")).to_have_count(0)
    expect(page.locator(".python-chip")).to_have_count(0)
    page.get_by_role("button", name="Undo").click()
    item(page, "Lab").locator("a").click()
    expect(page.locator(".nb-name:visible")).to_have_value("Lab")
    expect(page.locator(".cell")).to_have_count(1)
    assert page.errors == []


def test_the_reference_puts_an_example_in_the_file(page):
    lab(page, ("tools.py", b"x = 1\n"), ("notes.txt", b"words"))
    open_file(page, "tools.py")
    page.get_by_role("button", name="Reference").click()
    panel = page.get_by_role("tabpanel")
    panel.locator("summary", has_text="f-strings").first.click()
    panel.get_by_role("button", name="Insert this example").locator("visible=true").first.click()
    expect(words(page, "tools.py")).to_contain_text('f"')
    # Words take no example, so none is offered.
    open_file(page, "notes.txt")
    page.get_by_role("button", name="Reference").click()
    panel.locator("summary", has_text="f-strings").first.click()
    expect(panel.get_by_role("button", name="Copy this example").locator("visible=true").first).to_be_visible()
    expect(panel.get_by_role("button", name="Insert this example")).to_have_count(0)
    assert page.errors == []


def made(page):
    """The page an .html file makes, as it is drawn."""
    return page.frame_locator(".file-made iframe")


def test_an_html_file_shows_the_page_it_makes_and_links_go_between_pages(page):
    lab(page, ("index.html", b'<!doctype html>\n<html>\n<head><link rel="stylesheet" href="style.css"></head>\n<body><h1>Home</h1>\n<img src="cat.png" alt="A cat">\n<a href="about.html#us">About</a> <a href="gone.html">Gone</a>\n</body>\n</html>\n'),
        ("about.html", b'<h1>About us</h1><script>console.log("about ran")</script><a href="index.html">Home</a>'),
        ("style.css", b"h1 { color: rgb(1, 2, 3); }\n"), ("cat.png", picture(12, 7)))
    open_file(page, "index.html")
    heading = made(page).get_by_role("heading")
    expect(heading).to_have_text("Home")
    expect(heading).to_have_css("color", "rgb(1, 2, 3)")
    assert made(page).get_by_role("img", name="A cat").evaluate("(i) => i.decode().then(() => i.naturalWidth)") == 12
    # What is typed shows.
    set_code(page, words(page, "index.html"), '<link rel="stylesheet" href="style.css"><h1>Start</h1><a href="about.html#us">About</a> <a href="gone.html">Gone</a>')
    expect(heading).to_have_text("Start")
    # A link shows the other page in its place, and there is a way back.
    press_in_page(made(page).get_by_role("link", name="About"))
    expect(heading).to_have_text("About us")
    expect(page.locator(".file-made .stream")).to_have_text("about ran\n")
    expect(title(page)).to_have_value("index.html")
    press_in_page(made(page).get_by_role("link", name="Home"))
    expect(heading).to_have_text("Start")
    press_in_page(made(page).get_by_role("link", name="Gone"))
    expect(page.locator(".file-made .link-note")).to_contain_text("there is no page there")
    expect(heading).to_have_text("Start")
    press_in_page(made(page).get_by_role("link", name="About"))
    expect(heading).to_have_text("About us")
    page.get_by_role("link", name="Change about.html").click()
    expect(title(page)).to_have_value("about.html")
    # The page stays closed off: its script can't reach dewcode or My work.
    assert "allow-same-origin" not in page.locator(".file-made iframe").get_attribute("sandbox")
    assert page.errors == []


def test_a_page_says_which_file_it_could_not_find(page):
    lab(page, ("index.html", b'<h1>Home</h1>\n<img src="pictures/cat.png">\n<img src="dog.png">\n'), ("cat.png", picture(12, 7)))
    open_file(page, "index.html")
    cat = page.locator(".file-made .error", has_text="cat.png")
    expect(cat).to_contain_text("/work/pictures")
    expect(cat).to_contain_text('its path is "cat.png"')
    expect(cat).to_contain_text("line 2")
    expect(page.locator(".file-made .error", has_text="dog.png")).to_contain_text("nothing called dog.png in My work")
    assert page.errors == []


def test_a_web_cell_becomes_a_folder_of_real_files(page):
    lab(page, ("cat.png", picture(12, 7)), ("info.json", b'{"name": "Tom"}'))
    cell = add_cell(page, "web", '<title>My cat: a page</title>\n<h1>Cat</h1>\n<img src="cat.png" alt="A cat">\n<p id="who"></p>',
                    css="h1 { color: rgb(1, 2, 3); }", js="fetch('info.json').then((r) => r.json()).then((d) => { document.getElementById('who').textContent = d.name; });")
    cell.get_by_role("button", name="More for this cell").click()
    page.get_by_role("menuitem", name="Make a project of it").click()
    # A folder named after the page, with index.html open.
    expect(title(page)).to_have_value("index.html")
    folder = item(page, "My cat a page")
    for name in ("index.html", "style.css", "script.js"):
        expect(folder.get_by_role("treeitem", name=name, exact=True).or_(tree(page).locator("[aria-level='2']", has_text=name)).first).to_be_visible()
    # It works as it did in the cell, the picture and the data where they were.
    expect(made(page).get_by_role("heading")).to_have_css("color", "rgb(1, 2, 3)")
    expect(made(page).locator("#who")).to_have_text("Tom")
    assert made(page).get_by_role("img", name="A cat").evaluate("(i) => i.decode().then(() => i.naturalWidth)") == 12
    text = held(page, "index.html").decode()
    assert 'src="../cat.png"' in text
    assert 'href="style.css"' in text
    assert text.count("<title>") == 1
    # The stylesheet is a file like any other, and the page follows it.
    open_file(page, "style.css")
    set_code(page, words(page, "style.css"), "h1 { color: rgb(4, 5, 6); }")
    open_file(page, "index.html")
    expect(made(page).get_by_role("heading")).to_have_css("color", "rgb(4, 5, 6)")
    # The notebook and its cell are as they were.
    back(page)
    expect(page.locator(".cell:visible")).to_have_attribute("data-kind", "web")
    assert page.errors == []
