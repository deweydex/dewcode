"""Steps the browser tests share: opening a notebook, adding a cell, running it."""

from __future__ import annotations

import time

from playwright.sync_api import expect

PYTHON_START = 180_000  # ms: Pyodide and pandas take a while on a cold machine


def new_notebook(page):
    before = page.evaluate("location.hash")
    page.goto("#/new")
    # Wait for the new notebook's own address: the page before may have been
    # an empty notebook too.
    page.wait_for_function("h => location.hash.startsWith('#/n/') && location.hash !== h", arg=before)
    wait_for_notebook(page)
    # A first visit opens the welcome page over the notebook. Close it, so the
    # cells start at the top of the page (the browser remembers it folded).
    if page.locator("#intro").is_visible():
        page.locator("#intro").get_by_role("button", name="Close").click()


def wait_for_notebook(page):
    """Until the notebook at the address is the one on the page."""
    page.wait_for_function("() => { const id = location.hash.slice(4); return document.querySelector(`.workbench[data-notebook='${id}']`); }")


def name_here(page):
    """The title of the notebook or file on show, a box to change it in."""
    return page.locator(".nb-name:visible")


def rename_here(page, name):
    """Give the notebook or file on show another name, from its title."""
    title = name_here(page)
    title.fill(name)
    title.press("Enter")


def shown(page):
    """The page on show. A notebook left for it can be waiting behind, hidden."""
    return page.locator(".workbench:not([hidden])")


def add_cell(page, kind: str, code: str, css: str | None = None, js: str | None = None):
    """Add a cell of this kind at the end, type code into it, and return it."""
    label = {"python": "+ Python", "text": "+ Text", "sql": "+ SQL", "javascript": "+ JavaScript", "web": "+ Web"}[kind]
    notebook = shown(page)
    notebook.locator(".empty-notebook, .seam.always .add").first.wait_for()  # the notebook has drawn
    if notebook.locator(".starters").count():
        # A new notebook begins with an empty Python cell: that is the one to use.
        if kind != "python":
            notebook.locator(".cell .cell-kind").click()
            page.get_by_role("menuitem", name=label[2:], exact=True).click()
    elif notebook.locator(".empty-notebook").count():
        notebook.locator(".empty-notebook button", has_text=label).click()
    elif notebook.locator(".seam.always .add", has_text=label).count():
        notebook.locator(".seam.always .add", has_text=label).click()
    else:  # a kind the seam keeps under + more
        notebook.locator(".seam.always .add-more").click()
        page.get_by_role("menuitem", name=label[2:], exact=True).click()
    cell_id = notebook.locator(".cell").last.get_attribute("data-id")
    cell = shown(page).locator(f".cell[data-id='{cell_id}']")
    editors = cell.locator(".cm-content")
    set_code(page, editors.nth(0), code)
    # A Web cell shows one part at a time: open each part's tab first.
    if css is not None:
        cell.get_by_role("tab", name="CSS").click()
        set_code(page, editors.nth(1), css)
    if js is not None:
        cell.get_by_role("tab", name="JavaScript").click()
        set_code(page, editors.nth(2), js)
    return cell


def set_code(page, editor, code: str):
    editor.click()
    page.keyboard.press("ControlOrMeta+a")
    page.keyboard.press("Delete")
    # insertText keeps the code exactly as written; typing would auto-indent it.
    page.keyboard.insert_text(code)


def run(page, cell, timeout: int = PYTHON_START):
    """Run a cell and wait until it has finished."""
    before = cell.locator(".cell-count").inner_text()
    cell.locator(".run-button").click()
    page.wait_for_function(
        "([el, before]) => { const t = el.querySelector('.cell-count').textContent; return t && t !== before; }",
        arg=[cell.element_handle(), before], timeout=timeout)
    return cell


def output(cell) -> str:
    """What is under a cell, without the lines that name the files its code wrote."""
    shown = cell.locator(".output").inner_text()
    wrote = cell.locator(".output .wrote")
    return shown.replace(wrote.inner_text(), "").rstrip("\n") if wrote.count() else shown


def restart_python(page):
    """Restart Python from its part of the panel, which is left as it was."""
    button = page.locator(".bar-panel").get_by_role("button", name="Python", exact=True)
    shut = button.get_attribute("aria-expanded") == "false"
    if shut:
        button.click()
    page.get_by_role("button", name="Restart Python").click()
    if shut:
        button.click()


def settings_button(page):
    """Settings, at the bar's right end."""
    return page.locator(".bar-panel").get_by_role("button", name="Settings")


def open_settings(page):
    settings_button(page).click()
    expect(panel(page, "Settings")).to_be_visible()


def panel(page, part):
    """The panel on the right, while it shows this part."""
    return page.get_by_role("complementary", name=part, exact=True)


def see_my_work(page):
    """My work folds away while the Canvas is open. A press on its button brings it back."""
    if not page.locator("#column").is_visible():
        page.locator(".column-toggle").click()


def download_as(page, form, file_name=None):
    """Download the notebook on show in one of Download or share's forms:
    form is part of the choice's name, such as "alone (.ipynb)". Returns the
    download; the window closes behind it."""
    dialog = page.get_by_role("dialog", name="Download or share")
    if not dialog.is_visible():
        see_my_work(page)
        page.get_by_role("button", name="Download or share").click()
    dialog.get_by_role("radio", name=form).check()
    if file_name is not None:
        dialog.get_by_label("File name").fill(file_name)
    with page.expect_download() as info:
        dialog.get_by_role("button", name="Download", exact=True).click()
    expect(dialog).to_be_hidden()
    return info.value


def press_in_page(target):
    """Click something in the page a Web cell or an .html file makes. Such a page
    is a frame of its own, and for a moment after it shows, the browser doesn't
    yet send it what the mouse does. Nobody is that quick, but a test is. So, as
    a person would, this points until the page answers, and then clicks."""
    for _ in range(50):
        target.hover()
        if target.evaluate("(it) => it.matches(':hover')"):
            break
        target.page.wait_for_timeout(100)
    target.click()


def went_wrong_as_meant(page, *words):
    """The page logged errors, each with some of these words in it, because the
    test made it. Without this, an error on the page fails the test (conftest.py)."""
    assert page.errors and all(any(one in error for one in words) for error in page.errors), page.errors
    page.errors.clear()


def until(page, script, arg=None, timeout=10_000):
    """Wait until an async function in the page gives something true.

    page.wait_for_function asks an async function only once: it waits for that
    one promise and then ends, whatever it gave, so conftest.py refuses them.
    """
    end = time.monotonic() + timeout / 1000
    while not (last := page.evaluate(script, arg)):
        assert time.monotonic() < end, f"waited {timeout / 1000:g} s for {script} with {arg}, and the last answer was {last!r}"
        page.wait_for_timeout(50)
    return last
