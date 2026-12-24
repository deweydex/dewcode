"""A first visit: the intro that opens by itself, with a cell to try, and the
Tour under it."""

from helpers import add_cell, wait_for_notebook
from playwright.sync_api import expect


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
