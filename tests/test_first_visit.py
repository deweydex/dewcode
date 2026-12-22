"""The cell to try, in the band that opens by itself on a first visit."""

from helpers import PYTHON_START, set_code, wait_for_notebook
from playwright.sync_api import expect


def test_the_cell_on_a_first_visit_runs_and_carries_on_in_a_notebook(page):
    # Run is pressed before Python has started, and waits for it.
    page.goto("")
    intro = page.locator("#intro")
    editor = intro.get_by_role("textbox", name="Python, a cell to try")
    output = intro.locator(".output")
    intro.get_by_role("button", name="Run").click()
    expect(output).to_have_text("Hello, Sam", timeout=PYTHON_START)
    set_code(page, editor, 'name = "Aoife"\nprint("Hello,", name)')
    page.keyboard.press("Shift+Enter")
    expect(output).to_have_text("Hello, Aoife")

    # The notebook under it, whose Python ran that, has none of its names.
    cell = page.locator("#cells .cell[data-kind='python']").first
    set_code(page, cell.locator(".cm-content"), '"name" in globals()')
    page.keyboard.press("Shift+Enter")
    expect(cell.locator(".output")).to_have_text("False")

    # What was typed goes along, and it is no longer a first visit.
    intro.get_by_role("button", name="Carry on in a notebook of my own").click()
    wait_for_notebook(page)
    expect(page.locator("#cells .cell")).to_have_count(1)
    expect(page.locator("#cells .cell .cm-content")).to_contain_text('name = "Aoife"')
    expect(intro).to_be_hidden()
    page.get_by_role("button", name="Where to go in dewcode").click()
    expect(intro.get_by_role("link", name="learn how this works")).to_be_visible()
    expect(editor).to_be_hidden()
    assert page.errors == []
