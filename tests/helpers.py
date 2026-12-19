"""Steps the browser tests share: opening a notebook, adding a cell, running it."""

from __future__ import annotations

PYTHON_START = 180_000  # ms: Pyodide and pandas take a while on a cold machine


def new_notebook(page):
    page.goto("#/new")
    page.wait_for_selector(".empty-notebook")
    # A first visit opens what dewcode is above the notebook. Fold it, so the
    # cells start at the top of the page (the browser remembers it folded).
    if page.locator("#intro").is_visible():
        page.get_by_role("button", name="About dewcode").click()


def add_cell(page, kind: str, code: str, css: str | None = None, js: str | None = None):
    """Add a cell of this kind at the end, type code into it, and return it."""
    label = {"python": "+ Python", "text": "+ Text", "sql": "+ SQL", "javascript": "+ JavaScript", "web": "+ HTML/CSS"}[kind]
    page.wait_for_selector(".empty-notebook, .seam.always .add")  # the notebook has drawn
    if page.locator(".empty-notebook").count():
        page.locator(".empty-notebook button", has_text=label).click()
    else:
        page.locator(".seam.always .add", has_text=label).click()
    cell_id = page.locator(".cell").last.get_attribute("data-id")
    cell = page.locator(f".cell[data-id='{cell_id}']")
    editors = cell.locator(".cm-content")
    set_code(page, editors.nth(0), code)
    if css is not None:
        set_code(page, editors.nth(1), css)
    if js is not None:
        cell.locator(".web-add-js").click()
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
    return cell.locator(".output").inner_text()
