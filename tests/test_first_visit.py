"""A first visit: the intro that opens by itself, with a cell to try, and the
Tour under it."""

from helpers import PYTHON_START, add_cell, set_code, wait_for_notebook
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
    intro.get_by_role("button", name="Carry on in my own notebook").click()
    wait_for_notebook(page)
    expect(page.locator("#cells .cell")).to_have_count(1)
    expect(page.locator("#cells .cell .cm-content")).to_contain_text('name = "Aoife"')
    expect(intro).to_be_hidden()
    page.get_by_role("button", name="Where to go in dewcode").click()
    expect(intro.get_by_role("link", name="learn how dewcode works")).to_be_visible()
    expect(editor).to_be_hidden()
    assert page.errors == []


def test_the_tour_is_under_the_band_until_there_is_something_in_my_work(page):
    title = page.locator("#main").get_by_role("heading", name="How dewcode works")
    for _visit in ("first", "second, having made nothing"):
        page.goto("about:blank")
        page.goto("")
        expect(page.locator("#intro").get_by_role("textbox", name="Python, a cell to try")).to_be_visible()
        expect(title).to_be_visible()
        expect(title).not_to_be_in_viewport()
        page.get_by_role("button", name="Scroll down").click()
        expect(title).to_be_in_viewport()

    page.goto("#/new")
    wait_for_notebook(page)
    add_cell(page, "python", "x = 1")
    page.goto("about:blank")
    page.goto("")
    expect(page.locator("#cells .cm-content")).to_have_text("x = 1")
    assert page.errors == []
