"""A file in My work opens in the page: its text to edit, a table as a table,
a picture as a picture. Nothing is lost on the way: not a file's bytes, not
what was typed, not the names Python holds for the notebook left behind."""

from helpers import wait_for_notebook
from playwright.sync_api import expect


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
    item(page, name).locator(":scope > .tree-row .library-more").click()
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
    item(page, "notes.txt").locator(":scope > .tree-row .library-more").click()
    expect(page.get_by_role("menuitem", name="Rename")).to_be_visible()
    expect(page.get_by_role("menuitem", name="Open as a notebook")).to_have_count(0)
    assert page.errors == []
