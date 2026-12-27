"""Steps the browser tests share: folders and files in My work, the pages files
open as, and Find."""

import struct
import zlib

from helpers import new_notebook, rename_here, wait_for_notebook
from playwright.sync_api import expect


def see_my_work(page):
    """My work folds away while the Canvas is open. A press on its button brings it back."""
    if not page.locator("#column").is_visible():
        page.locator(".column-toggle").click()


def tree(page):
    return page.get_by_role("tree", name="My work")


def names(page):
    """The notebooks in My work, as the tree shows them."""
    return tree(page).locator("[data-kind=notebook] > .tree-row .tree-name")


def item(page, name):
    return tree(page).get_by_role("treeitem", name=name, exact=True)


def add_menu(page, choice):
    see_my_work(page)
    page.get_by_role("button", name="New notebook, folder or files").click()
    page.get_by_role("menuitem", name=choice).click()


def row_menu(page, name, choice):
    see_my_work(page)
    item(page, name).locator(":scope > .tree-row .column-more").click()
    page.get_by_role("menuitem", name=choice, exact=True).click()


def named_notebook(page, name):
    new_notebook(page)
    rename_here(page, name)
    expect(item(page, name)).to_be_visible()
    page.wait_for_selector(".saved-note:visible:text('Saved in ')")


def new_folder(page, name, inside=None):
    if inside:
        row_menu(page, inside, "New folder here")
    else:
        add_menu(page, "New folder")
    box = page.locator(".tree-rename")
    expect(box).to_be_focused()
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.type(name)
    page.keyboard.press("Enter")
    expect(item(page, name)).to_be_visible()


def notebook_here(page, folder, name):
    before = page.evaluate("location.hash")
    row_menu(page, folder, "New notebook here")
    page.wait_for_function("h => location.hash !== h && location.hash.startsWith('#/n/')", arg=before)
    wait_for_notebook(page)
    rename_here(page, name)
    expect(tree(page).locator("[aria-current=page] > .tree-row .tree-name")).to_have_text(name)
    page.wait_for_selector(".saved-note:visible:text('Saved in ')")


def add_files(page, files, folder=None):
    """Files on the disk, by path, through Add files and the browser's own window."""
    with page.expect_file_chooser() as chooser:
        if folder:
            row_menu(page, folder, "Add files here…")
        else:
            add_menu(page, "Add files…")
    chooser.value.set_files(files)


def open_row(page, name):
    see_my_work(page)
    row = item(page, name)
    if row.get_attribute("aria-expanded") != "true":
        row.locator(":scope > .tree-row").click()
    expect(row).to_have_attribute("aria-expanded", "true")
    return row


def move_to(page, name, folder, anyway=False):
    row_menu(page, name, "Move to…")
    page.get_by_role("dialog").get_by_label(folder).check()
    page.get_by_role("dialog").get_by_role("button", name="Move").click()
    if anyway:
        page.get_by_role("dialog", name="This will break a path in your code").get_by_role("button", name="Move anyway").click()
    expect(page.get_by_role("dialog")).to_have_count(0)


def expect_inside(page, folder, names):
    """The names directly inside a folder, as the tree shows them, in order."""
    see_my_work(page)
    expect(item(page, folder).locator(":scope > [role=group] > [role=treeitem] > .tree-row .tree-name")).to_have_text(names)


def give_files(page, *files):
    """Files made up here, as (name, bytes), into the folder of what is on show."""
    page.locator("input[aria-label='Add files']").set_input_files(
        [{"name": name, "mimeType": "application/octet-stream", "buffer": body} for name, body in files])
    see_my_work(page)
    for name, _ in files:
        expect(item(page, name)).to_be_visible()


def lab(page, *files):
    """A notebook called Lab, with these files beside it."""
    new_notebook(page)
    rename_here(page, "Lab")
    expect(item(page, "Lab")).to_be_visible()
    if files:
        give_files(page, *files)


def open_file(page, name):
    see_my_work(page)
    item(page, name).locator(":scope > .tree-row .tree-name").click()
    expect(title(page)).to_have_value(name)


def title(page):
    return page.get_by_role("textbox", name="File's name")


def words(page, name):
    """The editor holding a file's text."""
    return page.get_by_role("textbox", name=f"{name}, its text")


def view(page, name):
    page.get_by_role("group", name="Show the file as").get_by_role("button", name=name).click()


def held(page, name):
    """What My work holds for a file: the bytes its Download gives."""
    with page.expect_download() as info:
        row_menu(page, name, "Download")
    assert info.value.suggested_filename == name
    with open(info.value.path(), "rb") as f:
        return f.read()


# The page is drawn again out of sight, and takes the place of the one on show
# when it is ready.
SHOWN = ".workbench:not([hidden]) #panel .site-canvas:not(.behind) iframe:not(.coming)"


def made(page):
    """The page on the Canvas."""
    return page.frame_locator(SHOWN)


def run_site(page):
    """Run, on the Canvas, for a website that came from outside dewcode."""
    page.locator(".site-canvas").get_by_role("button", name="Run", exact=True).click()
    expect(page.locator(SHOWN)).to_be_visible()


def picture(width, height):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    rows = b"".join(b"\0" + b"\x30\x60\xa0" * width for _ in range(height))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")


def lab_beside_week_2(page, tmp_path):
    """Week 2 holds marks.csv; Week 3 holds the notebook Lab, which is on show."""
    named_notebook(page, "Start")
    new_folder(page, "Week 2")
    new_folder(page, "Week 3")
    marks = tmp_path / "marks.csv"
    marks.write_text("name,mark\nAoife,71\n")
    add_files(page, [str(marks)], folder="Week 2")
    notebook_here(page, "Week 3", "Lab")
    open_row(page, "Week 2")
    expect(item(page, "marks.csv")).to_be_visible()


def find(page, typed):
    """Open Find with the keyboard, type, and return the results box."""
    page.keyboard.press("Control+k")
    field = page.get_by_role("combobox", name="Find a notebook, file, heading or setting")
    expect(field).to_be_focused()
    field.fill(typed)
    return page.get_by_label("Results", exact=True)  # a list to choose from, or a line that says there is none


def option(results, label):
    return results.get_by_role("option").filter(has=results.page.locator(".find-label", has_text=label)).first
