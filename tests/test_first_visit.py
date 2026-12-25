"""How dewcode opens: on a first visit, the intro with a cell to try and the
Tour under it; after that, a notebook, ready to be written in."""

import base64

from conftest import ROOT, needs_python
from helpers import PYTHON_START, add_cell, new_notebook, set_code, shown, wait_for_notebook
from mywork import add_menu, names
from playwright.sync_api import expect


def test_the_tour_is_under_the_band_until_there_is_something_in_my_work(page):
    title = page.locator("#main").get_by_role("heading", name="How dewcode works")
    for _visit in ("first", "second, having made nothing"):
        page.goto("about:blank")
        page.goto("")
        expect(page.locator("#intro").get_by_role("textbox", name="Python, a cell to try")).to_be_visible()
        expect(title).to_be_visible()
        expect(title).not_to_be_in_viewport()
        page.locator("#intro").get_by_role("link", name="Take the Tour").click()
        expect(title).to_be_in_viewport()

    page.goto("#/new")
    wait_for_notebook(page)
    add_cell(page, "python", "x = 1")
    page.goto("about:blank")
    page.goto("")
    expect(page.locator("#cells .cm-content")).to_have_text("x = 1")
    assert page.errors == []


@needs_python
def test_the_picture_beside_the_first_cell_is_the_one_its_code_draws(page):
    page.goto("")
    intro = page.locator("#intro")
    picture = intro.locator(".output img")
    expect(picture).to_be_visible()    # before Python has started
    intro.get_by_role("button", name="Run").click()
    expect(picture).to_have_attribute("src", "data:image/png;base64," + base64.b64encode((ROOT / "style" / "flower.png").read_bytes()).decode(), timeout=PYTHON_START)
    # The number to change is selected, so typing replaces it.
    page.evaluate("window.first = document.querySelector('#intro .output img').src")
    intro.locator(".cm-content").focus()
    page.keyboard.type("5")
    expect(intro.locator(".cm-content")).to_contain_text("petals = 5")
    page.keyboard.press("Shift+Enter")
    page.wait_for_function("document.querySelector('#intro .output img').src !== window.first")
    assert page.errors == []


def test_a_new_notebook_is_ready_to_write_in_with_examples_under_it_until_something_is_written(page):
    new_notebook(page)
    page.locator(".nb-name:visible").fill("Mine")
    add_menu(page, "New notebook")
    examples = page.get_by_role("region", name="Or start from an example")
    expect(examples).to_be_visible()
    expect(page.locator("#cells .cm-content")).to_be_focused()
    page.keyboard.type("x")
    expect(examples).to_have_count(0)
    page.keyboard.press("Backspace")
    expect(examples).to_be_visible()
    expect(page.locator("#cells .cm-content")).to_be_focused()
    # One of them opens in its place, and the empty notebook isn't kept.
    examples.get_by_role("link", name="A small game").click()
    expect(page.locator(".nb-name:visible")).to_have_value("A small game")
    expect(names(page)).to_have_text(["A small game", "Mine"])
    assert page.errors == []


def test_nothing_is_said_about_downloading_until_there_is_something_to_download(page):
    page.goto("")
    when = page.locator("#download-all-when")
    expect(page.get_by_role("button", name="Download all")).to_be_visible()
    expect(when).to_be_hidden()
    new_notebook(page)
    add_cell(page, "python", "x = 1")
    expect(when).to_have_text("Last downloaded: never")


@needs_python
def test_code_left_running_in_the_first_cell_stops_when_the_notebook_under_it_is_left(page):
    page.goto("")
    first = page.locator("#intro")
    set_code(page, first.get_by_role("textbox", name="Python, a cell to try"), "print('going')\nwhile True:\n    pass")
    first.get_by_role("button", name="Run").click()
    expect(first.locator(".output")).to_contain_text("going", timeout=PYTHON_START)
    page.goto("#/new")
    expect(shown(page).locator(".starters")).to_be_visible()
    page.goto("#/tour")
    cell = page.locator("#cells .cell[data-kind='python']").first
    set_code(page, cell.locator(".cm-content"), "6 * 7")
    page.keyboard.press("Shift+Enter")
    expect(cell.locator(".output")).to_have_text("42", timeout=10_000)
    assert page.errors == []
